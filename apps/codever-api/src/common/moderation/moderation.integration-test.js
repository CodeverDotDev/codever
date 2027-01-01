const mongoose = require('mongoose');
const Case = require('../../model/moderation-case');
const Report = require('../../model/moderation-report');
const lifecycle = require('./lifecycle.service');
const Note = require('../../model/note');
const RateWindow = require('../../model/rate-window');
const { hit } = require('../rate-window.service');
const { submit } = require('./report.service');
const reviews = require('./review.service');
const Bookmark = require('../../model/bookmark');
const notes = require('../../routes/users/notes/personal-notes.service');
const bookmarks = require('../../routes/users/bookmarks/personal-bookmarks.service');
const admin = require('../../routes/admin/admin-moderation.service');
const legacy = require('../../routes/admin/admin.service');
const Audit = require('../../model/admin-audit-entry');
const User = require('../../model/user');
const decisions = require('./decision.service');
const notices = require('./notice.service');
const { target } = require('./target');
const Snapshot = require('../../model/admin-deleted-snapshot');
const sharing = require('../../routes/users/share-link.service');
const ModerationConflictError = require('../../error/moderation-conflict.error');
const EntryNotPublicError = require('../../error/entry-not-public.error');
const NotFoundError = require('../../error/not-found.error');

const id = () => new mongoose.Types.ObjectId();
beforeAll(async () => {
  await mongoose.connect(
    process.env.COPYABLE_TEST_MONGO_URI ||
      'mongodb://mongoadmin:secret@127.0.0.1:27017/?authSource=admin',
    {
      dbName: `moderation_test_${process.pid}_${Date.now()}`,
      serverSelectionTimeoutMS: 5000,
    }
  );
  await Promise.all([Case.init(), Report.init(), RateWindow.init()]);
}, 20000);
afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('concurrent reports are per reader and content revision, not per click', async () => {
  const note = await Note.create({ title: 'Before', public: true });
  const body = { type: 'note', id: note.id, reason: 'spam' };
  await Promise.all(['a', 'a', 'b'].map((user) => submit(user, body)));
  await submit('a', { ...body, reason: 'other' });
  const cases = await Case.find({ targetId: note._id });
  expect(cases).toHaveLength(1);
  const filter = { caseId: cases[0]._id };
  expect(await Report.countDocuments({ ...filter, reason: 'spam' })).toBe(2);
  await Note.updateOne({ _id: note._id }, { title: 'After' });
  await submit('a', body);
  expect(await Report.countDocuments(filter)).toBe(3);
});

test('report concurrent with closure is retried against a fresh case', async () => {
  const note = await Note.create({ title: 'Race', public: true });
  const exists = Case.exists.bind(Case);
  jest.spyOn(Case, 'exists').mockImplementationOnce(async (filter) => {
    await lifecycle.closeOpen({ _id: filter._id }, 'handled_elsewhere');
    return exists(filter);
  });
  await submit('reader', { type: 'note', id: note.id, reason: 'spam' });
  jest.restoreAllMocks();
  const active = await Case.findOne({ targetId: note._id, state: 'open' });
  expect(await Report.countDocuments({ caseId: active._id })).toBe(1);
  const abandoned = await Case.create({
    type: 'note',
    targetId: id(),
    firstRevision: 'a',
    openedAt: new Date(0),
  });
  await lifecycle.reconcileReports();
  expect((await Case.findById(abandoned._id)).state).toBe('unavailable');
});

test('atomic rate window is shared between workers and resets at the minute', async () => {
  const now = Date.now() - (Date.now() % 60000) + 58500;
  const results = await Promise.all(
    Array.from({ length: 12 }, () => hit('test', 'a', 10, now))
  );
  expect(results.filter((result) => result.allowed)).toHaveLength(10);
  expect(results[0].retryAfterSeconds).toBe(2);
  expect((await hit('test', 'b', 10, now)).allowed).toBe(true);
  expect((await hit('test', 'a', 10, now + 1500)).allowed).toBe(true);
});

test('only one active case and one contribution per subject and revision', async () => {
  const target = { type: 'note', targetId: id(), firstRevision: 'v1' };
  const race = async (model, data) => {
    const results = await Promise.allSettled([
      model.create(data),
      model.create(data),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.find((r) => r.status === 'rejected').reason.code).toBe(
      11000
    );
    return results.find((r) => r.status === 'fulfilled').value;
  };
  const item = await race(Case, target);
  const report = await race(Report, {
    caseId: item._id,
    reason: 'spam',
    subject: 'reader',
    revision: 'v1',
  });
  expect(report.expiresAt).toBeUndefined();
  await expect(
    Case.create({ ...target, state: 'resolving' })
  ).rejects.toMatchObject({ code: 11000 });
  await lifecycle.closeOpen({ _id: item._id }, 'unavailable');
  const closed = await Case.findById(item._id);
  expect(closed.expiresAt - closed.closedAt).toBe(90 * 86400000);
  expect((await Report.findById(report._id)).expiresAt).toEqual(
    closed.expiresAt
  );
  expect((await Case.create(target)).state).toBe('open');
});

describe('case lifecycle', () => {
  let note, bookmark;
  const actor = { id: 'moderator', name: 'Admin' };
  const owner = 'owner';
  const report = (entry) =>
    submit(String(id()), { type: entry.type, id: entry.id, reason: 'spam' });
  const current = (entry) =>
    Case.findOne({ targetId: entry._id, state: 'open' });
  beforeEach(async () => {
    await Promise.all([
      Case.deleteMany({}),
      Report.deleteMany({}),
      Bookmark.deleteMany({}),
      Note.deleteMany({}),
      User.deleteMany({}),
      Audit.deleteMany({}),
    ]);
    await User.create({ userId: owner });
    note = await Note.create({
      userId: owner,
      title: 'A',
      content: 'Note',
      public: true,
    });
    bookmark = await Bookmark.create({
      userId: owner,
      name: 'B',
      public: true,
      location: 'https://example.org/',
    });
    await report(note);
    await report(bookmark);
  });

  test('counts only public supported cases before paging, oldest first', async () => {
    const first = await reviews.list({ page: 1, limit: 1 });
    expect(first).toMatchObject({
      total: 2,
      items: [{ id: note.id, title: 'A' }],
    });
    expect((await reviews.list({ page: 2, limit: 1 })).items[0].id).toBe(
      bookmark.id
    );
    await Note.updateOne({ _id: note._id }, { public: false });
    expect(await reviews.list({ page: 1, limit: 1 })).toMatchObject({
      total: 1,
      items: [{ id: bookmark.id, countsByReason: { spam: 1 } }],
    });
  });

  test('partial and full owner edits, deletion and fresh publication', async () => {
    const before = await current(note);
    await notes.updateNotePartially(owner, note.id, { public: false });
    expect((await Case.findById(before._id)).state).toBe('unavailable');
    await notes.updateNotePartially(owner, note.id, { public: true });
    await report(note);
    expect((await current(note)).id).not.toBe(before.id);
    await notes.updateNote(owner, note.id, {
      userId: owner,
      title: 'A',
      content: 'Body',
      public: false,
      tags: ['a'],
    });
    expect(await current(note)).toBeNull();
    await bookmarks.deleteBookmarkById(owner, bookmark.id);
    expect(await current(bookmark)).toBeNull();
    expect((await reviews.list({ page: 1, limit: 1 })).total).toBe(0);
  });

  test('bulk and legacy admin paths do not classify entries; restore does not reopen', async () => {
    const item = await current(note);
    const result = await admin.bulkModerate(
      'delete',
      [
        { type: 'note', id: note.id },
        { type: 'note', id: String(id()) },
      ],
      actor
    );
    expect(result.failed).toHaveLength(1);
    const closed = await Case.findById(item._id);
    expect(closed.state).toBe('handled_elsewhere');
    expect(closed.decision).toBeUndefined();
    expect(await current(bookmark)).not.toBeNull();
    await admin.restoreEntry(
      (
        await Audit.findOne({ action: 'delete' })
      ).id,
      actor
    );
    expect(await current(note)).toBeNull();
    await legacy.deleteBookmarksByLocation(bookmark.location);
    expect(await current(bookmark)).toBeNull();
  });

  const decision = (revision) => ({
    action: 'unpublish',
    classification: 'spam',
    revision,
    rationale: 'Internal only',
    ownerMessage: ' Please fix ',
  });
  const load = async (entry) =>
    (await reviews.byEntry(target(entry.type, entry.id))).review;
  afterEach(() => jest.restoreAllMocks());

  test('only one concurrent decision succeeds and private edits preserve notice eligibility', async () => {
    const { caseId, revision } = await load(note);
    const link = await sharing.createShareLink(owner, 'note', note.id);
    const run = () => decisions.decide({ caseId }, decision(revision), actor);
    const results = await Promise.allSettled([run(), run()]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await Audit.countDocuments()).toBe(1);
    const audit = await Audit.findOne().select('+operationId').lean();
    expect(audit.operationId).toBeDefined();
    expect(JSON.stringify(audit)).not.toMatch(/Internal only|Please fix/);
    expect(
      (await sharing.getShareLinkStatus(owner, 'note', note.id)).token
    ).toBe(link.token);
    const notice = () => notices.notice(owner, 'note', note.id);
    await notes.updateNotePartially(owner, note.id, { title: 'Private edit' });
    expect(await notice()).toEqual({
      reason: 'spam',
      ownerMessage: 'Please fix',
    });
    await notes.updateNotePartially(owner, note.id, { public: true });
    await notes.updateNotePartially(owner, note.id, { public: false });
    expect(await notice()).toBeNull();
  });

  test.each(['note', 'bookmark'])('an acknowledged %s notice stays for editing only, until the next decision', async (type) => {
    const entry = type === 'note' ? note : bookmark;
    const ref = { type, id: entry.id };
    const notice = () => notices.notice(owner, type, entry.id);
    const badges = async () =>
      (await notices.badges(owner, { entries: [ref] })).entries;
    const acknowledge = () => notices.acknowledge(owner, type, entry.id);
    const acknowledgedAt = async (caseId) =>
      (await Case.findById(caseId).lean()).noticeAcknowledgedAt;

    // without a notice there is nothing to record
    const { caseId, revision } = await load(entry);
    await acknowledge();
    expect(await acknowledgedAt(caseId)).toBeUndefined();

    await decisions.decide({ caseId }, decision(revision), actor);
    expect(await notice()).toEqual({ reason: 'spam', ownerMessage: 'Please fix' });
    expect(await badges()).toEqual([ref]);
    await expect(
      notices.acknowledge('someone-else', type, entry.id)
    ).rejects.toThrow(NotFoundError);
    expect(await badges()).toEqual([ref]);

    await acknowledge();
    const first = await acknowledgedAt(caseId);
    await acknowledge();
    expect(await acknowledgedAt(caseId)).toEqual(first);
    expect(await notice()).toEqual({
      reason: 'spam',
      ownerMessage: 'Please fix',
      acknowledged: true,
    });
    expect(await badges()).toEqual([]);
    const Model = type === 'note' ? Note : Bookmark;
    expect((await Model.findById(entry._id)).public).toBe(false);

    // a new decision after republication is a new notice
    await Model.updateOne({ _id: entry._id }, { public: true });
    await lifecycle.visibilityChanged(type, { _id: entry._id, public: true });
    const next = await load(entry);
    await decisions.decide(
      { ref: target(type, entry.id) },
      { ...decision(next.revision), caseId: null },
      actor
    );
    expect(await notice()).toEqual({ reason: 'spam', ownerMessage: 'Please fix' });
    expect(await badges()).toEqual([ref]);
  });

  test('a report received between validation and claiming forces fresh review', async () => {
    const { caseId, revision } = await load(note);
    const claim = Case.findOneAndUpdate.bind(Case);
    jest.spyOn(Case, 'findOneAndUpdate').mockImplementationOnce((...args) => ({
      lean: async () => {
        await report(note);
        return claim(...args).lean();
      },
    }));
    await expect(
      decisions.decide({ caseId }, decision(revision), actor)
    ).rejects.toThrow(ModerationConflictError);
    expect((await load(note)).reportCount).toBe(2);
    expect(await Audit.countDocuments()).toBe(0);
  });

  test('conditional delete loses to an edit and discards the unused snapshot', async () => {
    const { caseId, revision } = await load(bookmark);
    const create = Snapshot.create.bind(Snapshot);
    jest.spyOn(Snapshot, 'create').mockImplementationOnce(async (data) => {
      const snapshot = await create(data);
      await Bookmark.updateOne({ _id: bookmark._id }, { name: 'New title' });
      return snapshot;
    });
    const data = {
      revision,
      action: 'delete',
      classification: 'spam',
      rationale: 'Ad',
    };
    await expect(decisions.decide({ caseId }, data, actor)).rejects.toThrow(
      ModerationConflictError
    );
    expect(
      await Snapshot.countDocuments({ 'document._id': bookmark._id })
    ).toBe(0);
    expect((await load(bookmark)).title).toBe('New title');
    expect(await Audit.countDocuments()).toBe(0);
    const fresh = await load(bookmark);
    await decisions.decide(
      { caseId },
      { ...data, revision: fresh.revision },
      actor
    );
    const audit = await Audit.findOne({ action: 'delete' });
    await admin.restoreEntry(audit.id, actor);
    expect((await load(bookmark)).caseId).toBeNull();
    expect(await notices.notice(owner, 'bookmark', bookmark.id)).toBeNull();
  });

  test('release a failed pre-write claim, then reconcile a committed audit without replay', async () => {
    const { caseId, revision } = await load(note);
    const run = () => decisions.decide({ caseId }, decision(revision), actor);
    jest
      .spyOn(admin, 'unpublishEntry')
      .mockRejectedValueOnce(new Error('before write'));
    await expect(run()).rejects.toThrow('before write');
    expect((await current(note)).id).toBe(caseId);
    const record = Audit.create.bind(Audit);
    jest.spyOn(Audit, 'create').mockImplementationOnce(async (data) => {
      await record(data);
      throw new Error('lost acknowledgement');
    });
    await expect(run()).rejects.toThrow('lost acknowledgement');
    expect((await Case.findById(caseId)).state).toBe('resolving');
    await decisions.recover();
    await decisions.recover();
    const closed = await Case.findById(caseId);
    expect(closed.state).toBe('decided');
    expect(await Audit.countDocuments()).toBe(1);
    expect(await notices.notice(owner, 'note', note.id)).toBeTruthy();
    await Case.updateOne({ _id: caseId }, { expiresAt: new Date(0) });
    expect(await notices.notice(owner, 'note', note.id)).toBeNull();
    expect(await Audit.countDocuments()).toBe(1);
  });

  describe('interrupted decisions', () => {
    const interrupt = async (entry, input) => {
      const { caseId, revision } = await load(entry);
      const write = Case.findOneAndUpdate.bind(Case);
      let writes = 0;
      // the claim is written, closing the case fails
      jest.spyOn(Case, 'findOneAndUpdate').mockImplementation((...args) => {
        if (++writes === 2) throw new Error('lost connection');
        return write(...args);
      });
      await expect(
        decisions.decide({ caseId }, { ...input, revision }, actor)
      ).rejects.toThrow('lost connection');
      jest.restoreAllMocks();
      return caseId;
    };
    const keep = {
      action: 'keep',
      classification: 'legitimate',
      rationale: 'Useful',
    };
    const state = async (caseId) => (await Case.findById(caseId)).state;
    const age = (caseId) =>
      Case.updateOne(
        { _id: caseId },
        { 'decision.decidedAt': new Date(Date.now() - 6 * 60 * 1000) }
      );

    test('an abandoned keep returns to the queue, a recent claim is left alone', async () => {
      const caseId = await interrupt(note, keep);
      await decisions.recover();
      expect(await state(caseId)).toBe('resolving');

      await age(caseId);
      await decisions.recover();
      expect(await state(caseId)).toBe('open');
      await report(note);
      expect(await load(note)).toMatchObject({ caseId, reportCount: 2 });
    });

    test('an abandoned keep closes when the owner has withdrawn the entry', async () => {
      const caseId = await interrupt(note, keep);
      await Note.updateOne({ _id: note._id }, { public: false });
      await age(caseId);
      await decisions.recover();
      expect(await state(caseId)).toBe('unavailable');
    });

    test('an unproven unpublish waits until the entry is public again', async () => {
      const { caseId, revision } = await load(note);
      jest.spyOn(Audit, 'create').mockRejectedValueOnce(new Error('no audit'));
      const log = jest.spyOn(console, 'error').mockImplementation(() => {});
      await expect(
        decisions.decide({ caseId }, decision(revision), actor)
      ).rejects.toThrow('no audit');
      await age(caseId);
      await decisions.recover();
      await decisions.recover();
      expect(await state(caseId)).toBe('resolving');
      expect(log).toHaveBeenCalledTimes(1);

      await notes.updateNotePartially(owner, note.id, { public: true });
      await decisions.recover();
      expect(await state(caseId)).toBe('open');
      await report(note);
      expect((await load(note)).reportCount).toBe(2);
      expect(await Audit.countDocuments()).toBe(0);
    });
  });

  test.each([
    ['note', notes.updateNote, { title: 'A', content: 'Edited' }],
    [
      'bookmark',
      bookmarks.updateBookmark,
      { name: 'Edited', location: 'https://example.org/' },
    ],
  ])('a stale %s editor cannot republish a moderated entry', async (type, update, content) => {
    const entry = type === 'note' ? note : bookmark;
    const data = () => ({ ...content, userId: owner, public: true, tags: ['a'] });
    const { caseId, revision } = await load(entry);
    await decisions.decide({ caseId }, decision(revision), actor);

    await expect(
      update(owner, entry.id, data(), { ifPublic: true })
    ).rejects.toThrow(EntryNotPublicError);
    const notice = () => notices.notice(owner, type, entry.id);
    expect(await notice()).toMatchObject({ reason: 'spam' });
    await expect(
      update(owner, String(id()), data(), { ifPublic: true })
    ).rejects.toThrow(NotFoundError);

    // after seeing the notice, the owner may still publish on purpose
    expect((await update(owner, entry.id, data())).public).toBe(true);
    expect(await notice()).toBeNull();
    await update(owner, entry.id, data(), { ifPublic: true });
  });

  test('direct review cannot silently adopt a new case or repeat an earlier keep', async () => {
    const entry = await Note.create({
      title: 'New',
      public: true,
      userId: owner,
    });
    const ref = target('note', entry.id);
    const { revision } = await load(entry);
    const data = {
      revision,
      caseId: null,
      action: 'keep',
      classification: 'legitimate',
      rationale: 'Useful',
    };
    await decisions.decide({ ref }, data, actor);
    await expect(decisions.decide({ ref }, data, actor)).rejects.toThrow(
      ModerationConflictError
    );
    const fresh = await load(entry);
    await report(entry);
    await expect(
      decisions.decide({ ref }, { ...data, revision: fresh.revision }, actor)
    ).rejects.toThrow(ModerationConflictError);
    expect(await Audit.countDocuments()).toBe(0);
  });

  test('interrupted expiry is repaired independently of the permanent audit', async () => {
    const item = await current(note);
    await admin.unpublishEntry('note', note.id, actor);
    await Case.updateOne(
      { _id: item._id },
      { $unset: { reportsExpiredAt: 1 } }
    );
    await Report.updateOne({ caseId: item._id }, { $unset: { expiresAt: 1 } });
    await lifecycle.reconcileReports();
    expect((await Report.findOne({ caseId: item._id })).expiresAt).toEqual(
      (await Case.findById(item._id)).expiresAt
    );
    expect(await Audit.countDocuments({ action: 'unpublish' })).toBe(1);
    expect((await notes.getAllMyNotes(owner))[0].toObject()).not.toHaveProperty(
      'reports'
    );
  });
});
