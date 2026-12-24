const LinkCheckResult = require('../../model/link-check-result');
const ValidationError = require('../../error/validation.error');

const { RESULT_VALUES } = LinkCheckResult;

const validateOneOf = (name, value, allowed) => {
  if (value !== undefined && value !== '' && !allowed.includes(value)) {
    throw new ValidationError(`Invalid ${name} filter`, [
      `${name} must be one of: ${allowed.join(', ')}`,
    ]);
  }
};

const validateResultFilter = (result) =>
  validateOneOf('result', result, RESULT_VALUES);

/**
 * Lists check results together with their bookmarks. Results whose bookmark
 * is private now, was deleted or has another link are left out.
 *
 * @param {object} match filter on the stored results
 * @param {string} locationField field with the link the result is about
 * @param {object} projection may use fields of `bookmark`
 */
const listWithBookmarks = async ({
  match,
  locationField,
  projection,
  page,
  limit,
}) => {
  const [{ results, count }] = await LinkCheckResult.aggregate([
    { $match: { ...match, excluded: { $ne: true } } },
    {
      $lookup: {
        from: 'bookmarks',
        let: { id: '$bookmarkId', location: `$${locationField}` },
        pipeline: [
          {
            $match: {
              public: true,
              $expr: {
                $and: [
                  { $eq: ['$_id', '$$id'] },
                  { $eq: ['$location', '$$location'] },
                ],
              },
            },
          },
          { $project: { name: 1, userId: 1, userDisplayName: 1 } },
        ],
        as: 'bookmark',
      },
    },
    { $unwind: '$bookmark' },
    { $sort: { 'bookmark.name': 1, _id: 1 } },
    {
      $facet: {
        results: [
          { $skip: (page - 1) * limit },
          { $limit: limit },
          { $project: { _id: 0, ...projection } },
        ],
        count: [{ $count: 'total' }],
      },
    },
  ]);
  return { results, total: count.length > 0 ? count[0].total : 0 };
};

module.exports = { listWithBookmarks, validateOneOf, validateResultFilter };
