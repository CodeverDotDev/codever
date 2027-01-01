const { Types } = require('mongoose');

const Notification = require('../../model/notification');
const AdminAuditService = require('./admin-audit.service');
const NotFoundError = require('../../error/not-found.error');
const NotificationConflictError = require('../../error/notification-conflict.error');
const ValidationError = require('../../error/validation.error');

const { AUDIENCES, getStatus, publishedFilter } = Notification;

const MAX_TITLE_LENGTH = 120;
const MAX_TEXT_LENGTH = 2000;
const FIELDS = ['title', 'text', 'audience', 'endsAt'];
const OBJECT_ID = /^[0-9a-f]{24}$/i;

const toResponse = (notification) => ({
  id: String(notification._id),
  title: notification.title,
  text: notification.text,
  audience: notification.audience,
  status: getStatus(notification),
  endsAt: notification.endsAt || null,
  publishedAt: notification.publishedAt || null,
  withdrawnAt: notification.withdrawnAt || null,
  createdAt: notification.createdAt,
  updatedAt: notification.updatedAt,
});

const validateLength = (name, value, max, errors) => {
  const length = typeof value === 'string' ? value.trim().length : 0;
  if (length < 1 || length > max) {
    errors.push(`${name} must have 1 to ${max} characters`);
  }
};

/** Checks the input and returns it trimmed. The audience may be undefined. */
const validate = (input) => {
  const { title, text, audience, endsAt } = input || {};
  const errors = [];

  const unknown = Object.keys(input || {}).filter((key) => !FIELDS.includes(key));
  if (unknown.length) {
    errors.push(`unknown fields: ${unknown.join(', ')}`);
  }
  validateLength('title', title, MAX_TITLE_LENGTH, errors);
  validateLength('text', text, MAX_TEXT_LENGTH, errors);
  if (audience !== undefined && !AUDIENCES.includes(audience)) {
    errors.push(`audience must be one of: ${AUDIENCES.join(', ')}`);
  }
  const hasEnd = endsAt !== undefined && endsAt !== null;
  const end = hasEnd && typeof endsAt === 'string' ? new Date(endsAt) : null;
  if (hasEnd && (!end || Number.isNaN(end.getTime()))) {
    errors.push('endsAt must be a date');
  }

  if (errors.length) {
    throw new ValidationError('The notification is not valid', errors);
  }
  return { title: title.trim(), text: text.trim(), audience, endsAt: end };
};

const endInPast = () =>
  new ValidationError('The notification is not valid', [
    'endsAt must be in the future',
  ]);

const conflict = (status, change) =>
  new NotificationConflictError(
    `The notification is ${status} and can't be ${change}`
  );

const find = async (id) => {
  const notification = OBJECT_ID.test(id)
    ? await Notification.findById(id).lean().exec()
    : null;
  if (!notification) {
    throw new NotFoundError(`Notification NOT_FOUND for id: ${id}`);
  }
  return notification;
};

/**
 * Changes the notification only if it still matches the filter, so that two
 * administrators can't both succeed. Returns null otherwise.
 */
const changeIf = (id, filter, update) =>
  Notification.findOneAndUpdate(
    { _id: new Types.ObjectId(id), ...filter },
    update,
    { returnDocument: 'after' }
  )
    .lean()
    .exec();

const record = (action, notification, admin) =>
  AdminAuditService.recordAction({
    action,
    targetType: 'notification',
    document: notification,
    admin,
  });

const list = async ({ page, limit }) => {
  const [items, total] = await Promise.all([
    Notification.find()
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean()
      .exec(),
    Notification.countDocuments(),
  ]);
  return { items: items.map(toResponse), page, limit, total };
};

const create = async (input) => {
  const fields = validate(input);
  const notification = await Notification.create({
    ...fields,
    audience: fields.audience || 'existing',
  });
  return toResponse(notification);
};

/**
 * Changes a draft, or corrects a published notification. Users who dismissed
 * a corrected notification don't see it again. Without an audience, the
 * stored one is kept.
 */
const update = async (id, input, admin) => {
  const current = await find(id);
  const { title, text, audience, endsAt } = validate(input);
  const status = getStatus(current);

  if (status === 'draft') {
    const changed = await changeIf(
      id,
      { publishedAt: null },
      { $set: { title, text, endsAt, audience: audience || current.audience } }
    );
    if (!changed) {
      throw conflict(getStatus(await find(id)), 'changed as a draft');
    }
    return toResponse(changed);
  }

  if (status !== 'published') {
    throw conflict(status, 'changed');
  }
  if (audience !== undefined && audience !== current.audience) {
    throw new NotificationConflictError(
      "The audience can't be changed after publication"
    );
  }
  if (endsAt && endsAt <= new Date()) {
    throw endInPast();
  }
  const corrected = await changeIf(id, publishedFilter(), {
    $set: { title, text, endsAt },
  });
  if (!corrected) {
    throw conflict(getStatus(await find(id)), 'changed');
  }
  await record('update-notification', corrected, admin);
  return toResponse(corrected);
};

const remove = async (id) => {
  await find(id);
  const { deletedCount } = await Notification.deleteOne({
    _id: id,
    publishedAt: null,
  });
  if (!deletedCount) {
    throw conflict(getStatus(await find(id)), 'deleted');
  }
};

const publish = async (id, admin) => {
  const current = await find(id);
  const now = new Date();
  if (getStatus(current, now) === 'draft' && current.endsAt && current.endsAt <= now) {
    throw endInPast();
  }
  const published = await changeIf(
    id,
    { publishedAt: null, $or: [{ endsAt: null }, { endsAt: { $gt: now } }] },
    { $set: { publishedAt: now } }
  );
  if (!published) {
    throw conflict(getStatus(await find(id)), 'published');
  }
  await record('publish-notification', published, admin);
  return toResponse(published);
};

const withdraw = async (id, admin) => {
  await find(id);
  const now = new Date();
  const withdrawn = await changeIf(id, publishedFilter(now), {
    $set: { withdrawnAt: now },
  });
  if (!withdrawn) {
    throw conflict(getStatus(await find(id)), 'withdrawn');
  }
  await record('withdraw-notification', withdrawn, admin);
  return toResponse(withdrawn);
};

module.exports = { list, create, update, remove, publish, withdraw, validate };
