jest.mock('keycloak-connect', () =>
  class {
    middleware() {
      return (request, response, next) => next();
    }

    protect() {
      return (request, response, next) => {
        const subject = request.headers.authorization?.replace(/^Bearer /, '');
        if (!subject) return response.sendStatus(401);
        request.kauth = {
          grant: { access_token: { content: { sub: subject } } },
        };
        next();
      };
    }
  }
);
jest.mock('../../../common/config', () => ({
  config: () => ({ keycloak: {} }),
}));
// these tests are about other checks: the users accepted the Terms
jest.mock('../terms-acceptance.service', () => ({
  hasAcceptedCurrent: jest.fn().mockResolvedValue(true),
}));

require('express-async-errors');
const express = require('express');
const request = require('supertest');
const mongoose = require('mongoose');
const Note = require('../../../model/note');
const ShareLink = require('../../../model/share-link');
const ValidationError = require('../../../error/validation.error');
const NotFoundError = require('../../../error/not-found.error');
const UserIdError = require('../userid-validation.error');

const app = express();
app.use(express.json());
app.use(
  '/api/personal/users/:userId/share-links',
  require('../share-links.router')
);
app.use(
  '/api/personal/users/:userId/notes',
  require('./personal-notes.router')
);
app.use('/api/public/notes', require('../../public/public-notes.router'));
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  const status =
    error instanceof ValidationError
      ? 400
      : error instanceof UserIdError
        ? 401
        : error instanceof NotFoundError
          ? 404
          : 500;
  res.status(status).json({ message: error.message });
});

const databaseName = `note_source_file_test_${process.pid}_${Date.now()}`;
const USER_ID = 'owner';
const notesPath = `/api/personal/users/${USER_ID}/notes`;
const auth = `Bearer ${USER_ID}`;
const noteBody = (extra = {}) => ({
  userId: USER_ID,
  title: 'Readme',
  content: '---\ntitle: Readme\n---\n# Readme',
  public: true,
  ...extra,
});

const createNote = (body) =>
  request(app).post(notesPath).set('Authorization', auth).send(body);
const updateNote = (id, body) =>
  request(app).put(`${notesPath}/${id}`).set('Authorization', auth).send(body);
const getNote = (id) =>
  request(app).get(`${notesPath}/${id}`).set('Authorization', auth);

beforeAll(async () => {
  await mongoose.connect(
    process.env.COPYABLE_TEST_MONGO_URI ||
      'mongodb://mongoadmin:secret@127.0.0.1:27017/?authSource=admin',
    { dbName: databaseName, serverSelectionTimeoutMS: 5000 }
  );
  await Promise.all([Note.createCollection(), ShareLink.createCollection()]);
  await ShareLink.createIndexes();
}, 20000);

beforeEach(async () => {
  await Promise.all([Note.deleteMany({}), ShareLink.deleteMany({})]);
});

afterAll(async () => {
  if (mongoose.connection.name === databaseName) {
    await mongoose.connection.dropDatabase();
  }
  await mongoose.disconnect();
});

test('returns the source file name from personal, public, export and shared reads', async () => {
  const created = await createNote(noteBody({ sourceFileName: 'README.md' }));
  expect(created.status).toBe(201);
  expect(created.body.sourceFileName).toBe('README.md');
  const id = created.body._id;

  const personal = await getNote(id);
  expect(personal.body.sourceFileName).toBe('README.md');

  const publicRead = await request(app).get(`/api/public/notes/${id}`);
  expect(publicRead.status).toBe(200);
  expect(publicRead.body.sourceFileName).toBe('README.md');

  const exported = await request(app)
    .get(`${notesPath}/export`)
    .set('Authorization', auth);
  expect(exported.status).toBe(200);
  expect(exported.body[0].sourceFileName).toBe('README.md');

  const link = await request(app)
    .post(`/api/personal/users/${USER_ID}/share-links/note/${id}`)
    .set('Authorization', auth);
  const shared = await request(app).get(
    `/api/public/notes/shared/${link.body.token}`
  );
  expect(shared.status).toBe(200);
  expect(shared.body.sourceFileName).toBe('README.md');
});

test('keeps the source file name on content edits and clears it on request', async () => {
  const { body: note } = await createNote(
    noteBody({ sourceFileName: 'README.md' })
  );

  const edited = await updateNote(
    note._id,
    noteBody({ content: '# Changed', sourceFileName: 'README.md' })
  );
  expect(edited.status).toBe(200);
  expect(edited.body.sourceFileName).toBe('README.md');

  const cleared = await updateNote(
    note._id,
    noteBody({ content: '# Changed', sourceFileName: null })
  );
  expect(cleared.status).toBe(200);
  expect(cleared.body).not.toHaveProperty('sourceFileName');
  expect(cleared.body.content).toBe('# Changed');

  const stored = await Note.findById(note._id).lean();
  expect(stored).not.toHaveProperty('sourceFileName');
});

test('returns notes without a source file name unchanged', async () => {
  const { body: note } = await createNote(noteBody());

  const personal = await getNote(note._id);
  expect(personal.status).toBe(200);
  expect(personal.body).not.toHaveProperty('sourceFileName');
});

test('rejects an invalid source file name with 400 and writes nothing', async () => {
  const tooLong = await createNote(
    noteBody({ sourceFileName: `${'x'.repeat(253)}.md` })
  );
  expect(tooLong.status).toBe(400);
  expect(await Note.countDocuments()).toBe(0);

  const { body: note } = await createNote(
    noteBody({ sourceFileName: 'README.md' })
  );
  const notString = await updateNote(
    note._id,
    noteBody({ content: '# Changed', sourceFileName: 42 })
  );
  expect(notString.status).toBe(400);
  const stored = await Note.findById(note._id).lean();
  expect(stored.sourceFileName).toBe('README.md');
  expect(stored.content).toBe(noteBody().content);
});
