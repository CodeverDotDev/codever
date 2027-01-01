const express = require('express');
const helmet = require('helmet');
require('express-async-errors');
const logger = require('morgan');
const bodyParser = require('body-parser');
const mongoose = require('mongoose');

const apiBasePathRouter = require('./routes');
const versionRouter = require('./routes/version/version');
const userRouter = require('./routes/users/user.router');
const webPageInfoRouter = require('./routes/webpage-info/webpage-info.router');
const featureToggleRouter = require('./routes/feature-toggle/feature-toggle.router');
const adminRouter = require('./routes/admin/admin.router');
const mcpRouter = require('./mcp/mcp.server');
const publicBookmarksRouter = require('./routes/public/public-bookmarks.router');
const feedbackRouter = require('./routes/public/feedback/feedback.router');
const publicNotesRouter = require('./routes/public/public-notes.router');
const publicSearchRouter = require('./routes/public/public-search.router');
const publicUsersRouter = require('./routes/public/public-users.router');
const linkPreviewsRouter = require('./routes/public/link-previews.router');
const publicTermsRouter = require('./routes/public/public-terms.router');
const publicNotificationsRouter = require('./routes/public/public-notifications.router');
const cspReportsRouter = require('./routes/public/csp-reports.router');
const { MongoError } = require('mongodb');
const ValidationError = require('./error/validation.error');
const NotFoundError = require('./error/not-found.error');
const ShareLinkConflictError = require('./error/share-link-conflict.error');
const PublicBookmarkExistingError = require('./error/public-bookmark-existent.error');
const AdminRestoreConflictError = require('./error/admin-restore-conflict.error');
const ModerationConflictError = require('./error/moderation-conflict.error');
const EntryNotPublicError = require('./error/entry-not-public.error');
const ReportRateLimitError = require('./error/report-rate-limit.error');
const LinkCheckConflictError = require('./error/link-check-conflict.error');
const NotificationConflictError = require('./error/notification-conflict.error');
const CopyableFieldsConflictError = require('./error/copyable-fields-conflict.error');
const handleTermsNotAcceptedError = require('./error/terms-not-accepted.handler');
const UseridValidationError = require('./routes/users/userid-validation.error');

const fs = require('fs-extra');
const rfs = require('rotating-file-stream/index');
const { TRUSTED_PROXIES } = require('./common/trusted-proxies');
const redactShareCredentials = require('./common/share-credential-redactor');

const HttpStatus = require('http-status-codes/index');

const swaggerUi = require('swagger-ui-express');
const YAML = require('yamljs');
const swaggerDocument = YAML.load('./docs/openapi/openapi.yaml');

const app = express();

logger.token('safe-url', (request) =>
  redactShareCredentials(request.originalUrl)
);
logger.token('safe-referrer', (request) =>
  redactShareCredentials(request.headers.referer || '-')
);

// Sets "Strict-Transport-Security: max-age=5184000; includeSubDomains".
const sixtyDaysInSeconds = 5184000;
app.use(
  helmet.hsts({
    maxAge: sixtyDaysInSeconds,
  })
);
app.disable('x-powered-by');

const mongoUserName = process.env.MONGODB_BOOKMARKS_USERNAME || 'bookmarks';
const mongoUserPwd = process.env.MONGODB_BOOKMARKS_PASSWORD || 'secret';
const mongoBookmarksCollectionName =
  process.env.MONGODB_BOOKMARKS_COLLECTION || 'dev-bookmarks';
const mongoHost = process.env.MONGODB_HOST || 'localhost';
const mongoPort = process.env.MONGODB_PORT || '27017';

const mongoUrl = `mongodb://${mongoUserName}:${mongoUserPwd}@${mongoHost}:${mongoPort}/${mongoBookmarksCollectionName}`;
mongoose.set('strictQuery', true); // Preserve Mongoose 6 behavior: Mongoose 7 defaults strictQuery to false.
mongoose.connect(mongoUrl);

// sets port 3000 to default or unless otherwise specified in the environment
app.set('port', process.env.PORT || 3000);

const ACCESS_LOG_RETENTION_DAYS = 30;

let setUpLogging = function () {
  const logDirectory = (process.env.CONTAINER_HOME || '.') + '/log';
  // ensure log directory exists
  fs.existsSync(logDirectory) || fs.mkdirSync(logDirectory);
  // create a rotating write stream
  // Access logs hold client IP addresses; the Privacy Policy keeps them for
  // 30 days, so only the last 30 daily files are kept.
  let accessLogStream = rfs('access.log', {
    interval: '1d', // rotate daily
    maxFiles: ACCESS_LOG_RETENTION_DAYS,
    path: logDirectory,
  });
  const accessLogFormat =
    ':remote-addr - :remote-user [:date[clf]] ":method :safe-url HTTP/:http-version" :status :res[content-length] ":safe-referrer" ":user-agent"';
  app.use(logger(accessLogFormat, { stream: accessLogStream }));
  app.use(
    logger(':method :safe-url :status :response-time ms - :res[content-length]')
  );
};

setUpLogging();

app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument)); //swagger docs are not protected

app.use([
  '/api/personal/users/:userId/content-reports',
  '/api/personal/users/:userId/moderation-notices',
  '/api/admin/moderation/cases',
  '/api/admin/moderation/entries',
], (req, res, next) => {
  res.locals.moderation = true;
  res.set('Cache-Control', 'no-store');
  next();
});

// Raised from the default 100kb to support Jupyter notebook uploads (up to 5 MB).
// IMPORTANT: if a reverse proxy (e.g. nginx) sits in front of this server, its own
// body-size limit must also be raised.  For nginx add to server/location block:
//   client_max_body_size 6m;
app.use(bodyParser.json({ limit: '6mb' }));
app.use(bodyParser.urlencoded({ limit: '6mb', extended: false }));

app.set('trust proxy', TRUSTED_PROXIES);

//add CORS support
app.use(function (req, res, next) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader(
    'Access-Control-Allow-Methods',
    'POST, GET, PUT, PATCH, DELETE, OPTIONS'
  );
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, Location'
  );
  res.setHeader(
    'Access-Control-Expose-Headers',
    'Content-Type, Authorization, Location, Retry-After'
  );
  next();
});

app.use('/api', apiBasePathRouter);
app.use('/api/version', versionRouter);
app.use('/api/public/users', publicUsersRouter);
app.use('/api/public/bookmarks', publicBookmarksRouter);
app.use('/api/public/feedback', feedbackRouter);
app.use('/api/public/notes', publicNotesRouter);
app.use('/api/public/search-results', publicSearchRouter);
app.use('/api/public/link-previews', linkPreviewsRouter);
app.use('/api/public/terms', publicTermsRouter);
app.use('/api/public/notifications', publicNotificationsRouter);
app.use('/api/public/csp-reports', cspReportsRouter);
app.use('/api/personal/users', userRouter);
app.use('/api/webpage-info', webPageInfoRouter);
app.use('/api/feature-toggle', featureToggleRouter);
app.use('/api/admin', adminRouter);
app.get('/.well-known/oauth-protected-resource', (request, response) => {
  response.json(mcpRouter.getProtectedResourceMetadata());
});
app.get('/.well-known/oauth-protected-resource/api/mcp', (request, response) => {
  response.json(mcpRouter.getProtectedResourceMetadata());
});
app.use('/api/mcp', mcpRouter);

// catch 404 and forward to error handler
app.use(function (req, res, next) {
  const err = new Error('Not Found');
  err.status = HttpStatus.NOT_FOUND;
  next(err);
});

// error handlers
app.use(function handleNotFoundError(error, req, res, next) {
  if (error instanceof NotFoundError) {
    return res.status(HttpStatus.NOT_FOUND).send({
      httpStatus: HttpStatus.NOT_FOUND,
      message: error.message,
      stack: app.get('env') === 'development' ? error.stack : {},
    });
  }
  next(error);
});

app.use(function handlePublicBookmarkExistingError(error, req, res, next) {
  if (error instanceof PublicBookmarkExistingError) {
    return res.status(HttpStatus.CONFLICT).send({
      httpStatus: HttpStatus.CONFLICT,
      message: error.message,
      stack: app.get('env') === 'development' ? error.stack : {},
    });
  }
  next(error);
});

app.use(function handleModerationErrors(error, req, res, next) {
  if (error instanceof ReportRateLimitError) {
    res.set('Retry-After', String(error.retryAfterSeconds));
    return res.status(429).json({ httpStatus: 429, message: error.message });
  }
  if (error instanceof EntryNotPublicError) {
    // The type tells editors apart from the "URL already public" conflict.
    return res.status(HttpStatus.CONFLICT).json({
      httpStatus: HttpStatus.CONFLICT,
      type: error.name,
      message: error.message,
    });
  }
  if (error instanceof AdminRestoreConflictError || error instanceof ModerationConflictError) {
    return res.status(HttpStatus.CONFLICT).json({
      httpStatus: HttpStatus.CONFLICT,
      message: error.message,
    });
  }
  next(error);
});

app.use(function handleCopyableFieldsConflictError(error, req, res, next) {
  if (error instanceof CopyableFieldsConflictError) {
    return res.status(HttpStatus.CONFLICT).json({
      httpStatus: HttpStatus.CONFLICT,
      message: error.message,
    });
  }
  next(error);
});

app.use(function handleShareLinkConflictError(error, req, res, next) {
  if (error instanceof ShareLinkConflictError) {
    return res.status(HttpStatus.CONFLICT).json({
      httpStatus: HttpStatus.CONFLICT,
      message: error.message,
    });
  }
  next(error);
});

app.use(function handleLinkCheckConflictError(error, req, res, next) {
  if (error instanceof LinkCheckConflictError) {
    return res.status(HttpStatus.CONFLICT).json({
      httpStatus: HttpStatus.CONFLICT,
      message: error.message,
    });
  }
  next(error);
});

app.use(function handleNotificationConflictError(error, req, res, next) {
  if (error instanceof NotificationConflictError) {
    return res.status(HttpStatus.CONFLICT).json({
      httpStatus: HttpStatus.CONFLICT,
      message: error.message,
    });
  }
  next(error);
});

app.use(handleTermsNotAcceptedError);

app.use(function handleUserIdValidationError(error, req, res, next) {
  if (error instanceof UseridValidationError) {
    res.status(HttpStatus.UNAUTHORIZED);
    return res.send({
      httpStatus: HttpStatus.UNAUTHORIZED,
      message: error.message,
      stack: app.get('env') === 'development' ? error.stack : {},
    });
  }
  next(error);
});

app.use(function handleValidationError(error, request, response, next) {
  if (error instanceof ValidationError) {
    return response.status(HttpStatus.BAD_REQUEST).json({
      httpStatus: HttpStatus.BAD_REQUEST,
      message: error.message,
      validationErrors: error.validationErrors,
      stack: app.get('env') === 'development' ? error.stack : {},
    });
  }
  next(error);
});

app.use(function handleDatabaseError(error, request, response, next) {
  if (response.locals.moderation && !error.status) {
    const status = error instanceof MongoError || error instanceof mongoose.mongo.MongoError ||
      error instanceof mongoose.Error ? 503 : 500;
    console.error('Moderation operation failed:', error.name, error.code);
    return response.status(status).json({ httpStatus: status, message: 'Moderation service unavailable' });
  }
  if (error instanceof MongoError) {
    if (error.code === 11000) {
      return response.status(HttpStatus.CONFLICT).json({
        httpStatus: HttpStatus.CONFLICT,
        type: 'MongoError',
        message: error.message,
        stack: app.get('env') === 'development' ? error.stack : {},
      });
    } else {
      return response.status(503).json({
        httpStatus: HttpStatus.SERVICE_UNAVAILABLE,
        type: 'MongoError',
        message: error.message,
        stack: app.get('env') === 'development' ? error.stack : {},
      });
    }
  }
  next(error);
});

// production error handler
// no stacktraces leaked to user
app.use(function (error, req, res, next) {
  if (res.headersSent) {
    return next(error);
  } else if (error.code === 'LIMIT_FILE_SIZE') {
    // Multer error - see https://github.com/expressjs/multer/blob/master/lib/multer-error.js && https://github.com/expressjs/multer#error-handling
    return res.status(HttpStatus.BAD_REQUEST).json({
      httpStatus: HttpStatus.BAD_REQUEST,
      message: error.code + ' ' + error.message,
      stack: app.get('env') === 'development' ? error.stack : {},
    });
  } else {
    res.status(error.status || HttpStatus.INTERNAL_SERVER_ERROR);
    res.send({
      message: error.message,
      stack: app.get('env') === 'development' ? error.stack : {},
    });
  }
});

module.exports = app;
