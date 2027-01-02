import { ModerationClassification } from '../../core/admin/moderation.model';

/** Stands for the details only the administrator knows. */
export const BLANK = '…';

/**
 * Texts to start from. Rationales are deliberately incomplete, so that the
 * actual reason is recorded. The standard notice already tells the owner about
 * the category and what to do, so the messages only add why.
 */
export const SUGGESTIONS: Record<
  ModerationClassification,
  { rationale: string; ownerMessage?: string }
> = {
  legitimate: {
    rationale: `Useful for developers because ${BLANK}`,
  },
  off_topic: {
    rationale: `Not related to software development. It is about ${BLANK}`,
    ownerMessage:
      'Your entry is about a different subject than software development. You can keep it as a private entry.',
  },
  spam: {
    rationale: `Mainly advertises ${BLANK} and offers developers nothing useful.`,
    ownerMessage:
      'This entry mainly advertises a product, service or website. Public entries should be useful to developers.',
  },
  misleading: {
    rationale: `The title, description, tags or link don't match the content: ${BLANK}`,
    ownerMessage:
      "The title, description, tags or link don't match the content. Please correct them before you publish the entry again.",
  },
  inappropriate: {
    rationale: `Breaks the acceptable use rules because ${BLANK}`,
    ownerMessage:
      "This entry contains content that our Terms of Service don't allow in public.",
  },
  other_violation: {
    rationale: `Breaks this rule: ${BLANK}`,
  },
};
