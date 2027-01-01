const PaginationQueryParamsHelper = require('../../common/pagination-query-params-helper');

const MAX_ADMIN_PAGE_SIZE = 100;

/**
 * The administrator doing the request, as recorded in the audit log.
 */
const getAdmin = (request) => {
  const token = request.kauth.grant.access_token.content;
  return {
    id: token.sub,
    name: token.name || token.preferred_username || token.sub,
  };
};

const getPageAndLimit = (request) => {
  const { page, limit } = PaginationQueryParamsHelper.getPageAndLimit(request);
  return {
    page: Number.isInteger(page) && page > 0 ? page : 1,
    limit:
      Number.isInteger(limit) && limit > 0
        ? Math.min(limit, MAX_ADMIN_PAGE_SIZE)
        : MAX_ADMIN_PAGE_SIZE,
  };
};

module.exports = { getAdmin, getPageAndLimit };
