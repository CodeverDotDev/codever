const constants = require('./constants');

/**
 * Reads `page` and `limit` from the query. `limit` is always between 1 and
 * `maxLimit`: larger values are reduced to it, and missing or invalid ones get
 * the default. Zero must not pass, because MongoDB reads it as "no limit".
 */
let getPageAndLimit = function (request, maxLimit = constants.MAX_PAGE_SIZE) {
  let page = request.query.page;
  const limit = parseInt(request.query.limit, 10);

  return {
    page: page ? parseInt(page) : 1,
    limit: Math.min(limit > 0 ? limit : constants.DEFAULT_PAGE_SIZE, maxLimit),
  };
};

module.exports = {
  getPageAndLimit: getPageAndLimit,
};
