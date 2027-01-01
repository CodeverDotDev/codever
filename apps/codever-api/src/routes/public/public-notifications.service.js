const Notification = require('../../model/notification');

/** The published notifications for people who are not signed in, oldest first. */
const getNotifications = async () => {
  const published = await Notification.find({
    ...Notification.publishedFilter(),
    audience: 'visitors',
  })
    .sort({ publishedAt: 1, _id: 1 })
    .lean()
    .exec();
  return published.map(({ _id, title, text }) => ({ id: String(_id), title, text }));
};

module.exports = { getNotifications };
