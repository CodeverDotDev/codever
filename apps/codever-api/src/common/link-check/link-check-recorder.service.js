const Bookmark = require('../../model/bookmark');
const LinkCheckResult = require('../../model/link-check-result');
const LinkCheckRun = require('../../model/link-check-run');
const AdminAuditService = require('../../routes/admin/admin-audit.service');
const { RESULTS } = require('./link-rules');
const { applyFailures } = require('./link-failures');
const { FORGET_FINDINGS, isExcluded } = require('./link-exclusions.service');
const { findClash, updateLink } = require('./link-update.service');

// the link wasn't opened, so it stays among the first of the next check
const LEFT_OUT = ['domain-limit', 'domain-paused'];

const isMoved = (result) =>
  result === RESULTS.MOVED_SAME || result === RESULTS.MOVED_DIFFERENT;

// The unique bookmarkId index makes a conditional upsert a claim: a stale
// check cannot overwrite another run's prepared or completed repair.
const writeResult = async (run, bookmark, update) => {
  try {
    await LinkCheckResult.updateOne(
      {
        bookmarkId: bookmark._id,
        excluded: { $ne: true },
        $or: [{ location: bookmark.location }, { repairRunId: run._id }],
      },
      update,
      { upsert: true }
    );
    return true;
  } catch (error) {
    if (error.code === 11000 && error.keyPattern?.bookmarkId) {
      return false;
    }
    throw error;
  }
};

/**
 * Updates the link of a bookmark. What is needed for undo and the audit log is
 * stored first, so a crash in between can't leave an update without a trace.
 */
const repairLink = async (run, bookmark, newLocation) => {
  const clash = await findClash(bookmark, newLocation);
  if (clash) {
    return { clash };
  }
  // until the bookmark has this link too, the result counts as not checked
  const prepared = {
    bookmarkId: bookmark._id,
    location: newLocation,
    previousLocation: bookmark.location,
    repairRunId: run._id,
  };
  const claimed = await writeResult(run, bookmark, {
    $set: { ...prepared, userId: bookmark.userId },
    $unset: {
      result: 1,
      reason: 1,
      newLocation: 1,
      clash: 1,
      failures: 1,
      checkedAt: 1,
    },
  });
  if (!claimed) {
    return { changed: true };
  }
  const auditEntry =
    run.scope === 'all' &&
    (await AdminAuditService.recordAction({
      action: 'update-link',
      targetType: 'bookmark',
      document: { ...bookmark, location: newLocation },
      previousLocation: bookmark.location,
      admin: run.startedBy,
    }));

  const outcome = await updateLink(bookmark, newLocation);
  if (!outcome.updated && auditEntry) {
    await auditEntry.deleteOne();
  }
  if (outcome.changed) {
    await LinkCheckResult.deleteOne(prepared);
  }
  return outcome;
};

/**
 * What to do about a moved link: update the bookmark, suggest the new link,
 * or nothing when the owner rejected it before.
 */
const handleMove = async (run, bookmark, outcome, rejectedLocations) => {
  const { result, newLocation } = outcome;
  if (rejectedLocations.includes(newLocation)) {
    return {};
  }
  if (result === RESULTS.MOVED_SAME && !run.reportOnly) {
    const { updated, clash, changed } = await repairLink(
      run,
      bookmark,
      newLocation
    );
    if (updated) {
      return { location: newLocation, previousLocation: bookmark.location };
    }
    return changed ? { changed } : { newLocation, clash };
  }
  return { newLocation, clash: await findClash(bookmark, newLocation) };
};

/**
 * Stores the outcome for one bookmark, repairs its link when that is safe and
 * sets or removes the badge. Records nothing when the bookmark was deleted,
 * changed, unpublished or excluded during the check.
 *
 * @param bookmark the bookmark as it was when its link was opened
 * @param outcome see judge-link.js
 * @returns {Promise<string | undefined>} the recorded result
 */
const recordOutcome = async (run, bookmark, outcome, now = new Date()) => {
  const current = { _id: bookmark._id, location: bookmark.location, public: true };
  const stored = await LinkCheckResult.findOne({
    bookmarkId: bookmark._id,
  }).lean();
  // a result about another link says nothing about this one
  const previous = stored?.location === bookmark.location ? stored : undefined;
  if (
    !(await Bookmark.exists(current)) ||
    (await isExcluded(bookmark, previous))
  ) {
    return undefined;
  }

  // A leftover about another link, from an edit during a check or a repair that
  // was stopped, would refuse the new result. Only a repair by an active run
  // is left alone.
  if (
    stored &&
    !previous &&
    !(
      stored.repairRunId &&
      (await LinkCheckRun.exists({ _id: stored.repairRunId, active: true }))
    ) &&
    (await Bookmark.exists(current))
  ) {
    await LinkCheckResult.updateOne(
      {
        _id: stored._id,
        repairRunId: stored.repairRunId || null,
        location: stored.location,
      },
      {
        $set: { location: bookmark.location },
        $unset: {
          ...FORGET_FINDINGS.$unset,
          repairRunId: 1,
          previousLocation: 1,
          excluded: 1,
        },
      }
    );
  }

  const { result, failures } = applyFailures(
    outcome.result,
    previous?.failures || [],
    now
  );
  const move = isMoved(result)
    ? await handleMove(
        run,
        bookmark,
        outcome,
        stored?.rejectedLocations || []
      )
    : {};
  if (move.changed) {
    return undefined;
  }

  const location = move.location || bookmark.location;
  const previousLocation = move.previousLocation || previous?.previousLocation;
  const shared = {
    location,
    result,
    reason: outcome.reason,
    newLocation: move.newLocation,
    checkedAt: now,
  };
  const fields = {
    ...shared,
    userId: bookmark.userId,
    clash: move.clash,
    failures: failures.length > 0 ? failures : undefined,
    runId: run._id,
    previousLocation,
    ...(!LEFT_OUT.includes(outcome.reason) && { openedAt: now }),
    ...(run.scope === 'all' && {
      admin: {
        ...shared,
        runId: run._id,
        clash: Boolean(move.clash),
        previousLocation: move.previousLocation,
      },
    }),
  };
  const missing = Object.keys(fields).filter((key) => fields[key] === undefined);
  missing.forEach((key) => delete fields[key]);
  const recorded = await writeResult(run, bookmark, {
    $set: fields,
    $unset: {
      repairRunId: 1,
      ...Object.fromEntries(missing.map((key) => [key, 1])),
    },
  });
  if (!recorded) {
    return undefined;
  }

  if (!run.reportOnly) {
    await Bookmark.updateOne(
      { ...current, location },
      result === RESULTS.DEAD
        ? { $set: { linkMayBeDead: true } }
        : { $unset: { linkMayBeDead: 1 } },
      { timestamps: false }
    );
  }
  await LinkCheckRun.updateOne(
    { _id: run._id },
    { $inc: { done: 1, [`counts.${result}`]: 1 } }
  );
  return result;
};

module.exports = { recordOutcome };
