//showdown converter - https://github.com/showdownjs/showdown
const showdown = require('showdown'),
  converter = new showdown.Converter();

const Bookmark = require('../../model/bookmark');
const { normalizeTags } = require('../validation/tag-policy');
const { normalizeCopyableFields } = require('../validation/copyable-fields');
const {
  validateNoShareLinkFields,
} = require('../validation/share-link-input.validator');

module.exports = {
  toBookmark: function (req) {
    validateNoShareLinkFields(req.body);
    const tags = normalizeTags(req.body.tags);
    const descriptionHtml = req.body.descriptionHtml
      ? req.body.descriptionHtml
      : converter.makeHtml(req.body.description);
    const youtubeVideoId = req.body.youtubeVideoId;
    const stackoverflowQuestionId = req.body.stackoverflowQuestionId;
    req.body = {
      ...req.body,
      tags,
      copyableFields: normalizeCopyableFields(req.body.copyableFields),
      userId: req.body.userId || req.params.userId,
      youtubeVideoId: youtubeVideoId ? youtubeVideoId : null,
      likeCount: req.body.likeCount || 0,
      stackoverflowQuestionId: stackoverflowQuestionId
        ? stackoverflowQuestionId
        : null,
      descriptionHtml: descriptionHtml,
    };
    delete req.body.linkMayBeDead; // only link checks decide this

    const bookmark = new Bookmark(req.body);
    return bookmark;
  },
};
