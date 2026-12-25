const ValidationError = require('../error/validation.error');
const NotFoundError = require('../error/not-found.error');
const CopyableFieldsConflictError = require('../error/copyable-fields-conflict.error');
const {
  normalizeCopyableFields,
  isSameCopyableFieldsInAnyOrder,
} = require('./validation/copyable-fields');

const toPairs = (fields = []) =>
  fields.map(({ label, value }) => ({ label, value }));

/**
 * Saves a new order of an entry's copyable fields and nothing else.
 *
 * The submitted fields must be exactly the stored ones in some order;
 * otherwise a CopyableFieldsConflictError (409) is thrown. The stored array is
 * part of the update filter, so a change between reading and writing is also
 * reported as a conflict instead of being overwritten.
 */
async function saveCopyableFieldsOrder(Model, entryName, userId, entryId, submittedFields) {
  if (!Array.isArray(submittedFields)) {
    throw new ValidationError('Copyable fields are not valid', [
      'copyableFields must be an array with the fields in their new order',
    ]);
  }
  const submitted = normalizeCopyableFields(submittedFields);

  const entry = await Model.findOne({ _id: entryId, userId }).lean();
  if (!entry) {
    throw new NotFoundError(`${entryName} NOT_FOUND the userId: ${userId} AND id: ${entryId}`);
  }

  const stored = toPairs(entry.copyableFields);
  if (!isSameCopyableFieldsInAnyOrder(stored, submitted)) {
    throw new CopyableFieldsConflictError(
      `The copyable fields of the ${entryName.toLowerCase()} have changed; reload it and try again`
    );
  }
  if (stored.length === 0) {
    return Model.findOne({ _id: entryId, userId });
  }

  const updated = await Model.findOneAndUpdate(
    { _id: entryId, userId, copyableFields: stored },
    { $set: { copyableFields: submitted } },
    { returnDocument: 'after', runValidators: true }
  );
  if (!updated) {
    throw new CopyableFieldsConflictError(
      `The copyable fields of the ${entryName.toLowerCase()} have changed; reload it and try again`
    );
  }
  return updated;
}

module.exports = { saveCopyableFieldsOrder };
