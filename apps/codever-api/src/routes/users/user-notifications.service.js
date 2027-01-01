const Notification = require('../../model/notification');
const User = require('../../model/user');

/**
 * The published notifications the user should still see, oldest first.
 *
 * Notifications for existing users are only for accounts created before the
 * publication. User data without createdAt is older than the timestamps.
 * Dismissed notifications are in acknowledgedNotifications, by their id.
 */
const getNotifications = async (userId) => {
  const user = await User.findOne({ userId })
    .select('createdAt acknowledgedNotifications')
    .lean()
    .exec();
  if (!user) {
    return [];
  }

  const published = await Notification.find({
    ...Notification.publishedFilter(),
    audience: { $in: ['existing', 'all'] },
  })
    .sort({ publishedAt: 1, _id: 1 })
    .lean()
    .exec();
  const dismissed = new Set(user.acknowledgedNotifications);

  return published
    .filter(
      ({ _id, audience, publishedAt }) =>
        !dismissed.has(String(_id)) &&
        (audience === 'all' || !user.createdAt || user.createdAt < publishedAt)
    )
    .map(({ _id, title, text }) => ({ id: String(_id), title, text }));
};

module.exports = { getNotifications };
