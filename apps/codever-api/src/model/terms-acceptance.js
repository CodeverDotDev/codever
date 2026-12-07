const mongoose = require('mongoose');
const Schema = mongoose.Schema;

/**
 * A permanent record that a user accepted a version of the Terms of Service.
 * Records are only ever inserted (POST .../terms-acceptance); the API offers
 * no way to change or delete them, also not when the user data is deleted.
 */
const termsAcceptanceSchema = new Schema({
  userId: { type: String, required: true },
  version: { type: String, required: true },
  acceptedAt: { type: Date, required: true },
  kind: { type: String, enum: ['first', 'update'], required: true },
});

termsAcceptanceSchema.index({ userId: 1, version: 1 }, { unique: true });

module.exports = mongoose.model(
  'TermsAcceptance',
  termsAcceptanceSchema,
  'termsacceptances'
);
