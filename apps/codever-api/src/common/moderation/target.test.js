const { snapshot, readPublic, target, models } = require('./target');
const NotFoundError = require('../../error/not-found.error');

test.each([
  ['bookmark', 'location', 'https://example.org'],
  ['bookmark', 'tags', ['news']],
  ['bookmark', 'copyableFields', [{ label: 'Example', value: 'updated' }]],
  ['note', 'content', 'New markdown'],
  ['note', 'notebookContent', '{"cells":[]}'],
])('%s changes to %s invalidate the revision', (type, key, value) => {
  expect(snapshot(type, { [key]: value }).revision).not.toBe(
    snapshot(type, {}).revision
  );
});

test('review ignores counters, origin and share metadata', () => {
  const entry = { _id: 'a', name: 'Guide' };
  expect(
    snapshot('bookmark', {
      ...entry,
      likeCount: 1,
      ownerVisitCount: 3,
      lastAccessedAt: new Date(),
      shareableId: 'hidden',
      origin: {},
      userId: 'owner',
    })
  ).toEqual(snapshot('bookmark', entry));
});

test('a private target is not available even to its owner', async () => {
  const ref = target('note', 'a'.repeat(24));
  const find = jest.spyOn(models.note, 'findOne').mockReturnValue({
    select: () => ({ lean: async () => null }),
  });
  await expect(readPublic(ref)).rejects.toThrow(NotFoundError);
  expect(find).toHaveBeenCalledWith({ _id: ref.targetId, public: true });
  find.mockRestore();
});
