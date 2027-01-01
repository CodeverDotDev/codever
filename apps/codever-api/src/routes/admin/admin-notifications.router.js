const express = require('express');
const Keycloak = require('keycloak-connect');
const HttpStatus = require('http-status-codes/index');

const common = require('../../common/config');
const config = common.config();
const AdminNotificationsService = require('./admin-notifications.service');
const { getAdmin, getPageAndLimit } = require('./admin-request');

const router = express.Router();
const keycloak = new Keycloak({ scope: 'openid' }, config.keycloak);

router.use(keycloak.middleware());

// Used per route: router.use() would also reject the browser's CORS preflight
// requests (OPTIONS), which carry no token.
const requireAdmin = keycloak.protect('realm:ROLE_ADMIN');

/* GET all notifications, newest first */
router.get('/', requireAdmin, async (request, response) => {
  const result = await AdminNotificationsService.list(getPageAndLimit(request));
  return response.status(HttpStatus.OK).json(result);
});

/* POST create a draft */
router.post('/', requireAdmin, async (request, response) => {
  const draft = await AdminNotificationsService.create(request.body);
  return response.status(HttpStatus.CREATED).json(draft);
});

/* PUT change a draft or correct a published notification */
router.put('/:id', requireAdmin, async (request, response) => {
  const notification = await AdminNotificationsService.update(
    request.params.id,
    request.body,
    getAdmin(request)
  );
  return response.status(HttpStatus.OK).json(notification);
});

/* DELETE a draft */
router.delete('/:id', requireAdmin, async (request, response) => {
  await AdminNotificationsService.remove(request.params.id);
  return response.status(HttpStatus.NO_CONTENT).send();
});

/* POST publish a draft */
router.post('/:id/publish', requireAdmin, async (request, response) => {
  const notification = await AdminNotificationsService.publish(
    request.params.id,
    getAdmin(request)
  );
  return response.status(HttpStatus.OK).json(notification);
});

/* POST withdraw a published notification */
router.post('/:id/withdraw', requireAdmin, async (request, response) => {
  const notification = await AdminNotificationsService.withdraw(
    request.params.id,
    getAdmin(request)
  );
  return response.status(HttpStatus.OK).json(notification);
});

module.exports = router;
