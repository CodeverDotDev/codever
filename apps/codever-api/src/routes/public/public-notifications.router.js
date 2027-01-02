const express = require('express');
const router = express.Router();

const PublicNotificationsService = require('./public-notifications.service');

/** Notifications for visitors. The answer is the same for everybody. */
router.get('/', async (request, response) => {
  const items = await PublicNotificationsService.getNotifications();
  response.set('Cache-Control', 'public, max-age=60').json({ items });
});

module.exports = router;
