const { randomUUID } = require('crypto');
const debug = require('debug')('codever:link-check');

const Bookmark = require('../../model/bookmark');
const LinkCheckResult = require('../../model/link-check-result');
const LinkCheckRun = require('../../model/link-check-run');
const { checkLink } = require('../outbound/check-link');
const { isLookupWorking } = require('./domain-lookup');
const DomainLimits = require('./domain-limits.service');
const { applyTextRules } = require('./link-rules');
const { judgeLink } = require('./judge-link');
const { recordOutcome } = require('./link-check-recorder.service');
const { verifyRequestAllowed } = require('./link-exclusions.service');
const { endedAs, events } = require('./link-check-runs.service');

const POLL_MS = 30 * 1000;
const LEASE_MS = 2 * 60 * 1000;
const RENEW_MS = 30 * 1000;
const MAX_RUNS = 20;
const BATCH_SIZE = 100;
const MAX_PARALLEL_REQUESTS = 5;
const LOOKUP_RETRY_MS = 5 * 60 * 1000;
const LOOKUP_GIVE_UP_MS = 60 * 60 * 1000;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms).unref());

/** At most `size` holders at the same time, first come first served. */
class Semaphore {
  constructor(size) {
    this.free = size;
    this.waiting = [];
  }

  async acquire() {
    if (this.free > 0) {
      this.free--;
      return;
    }
    await new Promise((resolve) => this.waiting.push(resolve));
  }

  release() {
    const next = this.waiting.shift();
    if (next) {
      next();
    } else {
      this.free++;
    }
  }
}

/** Thrown inside a check that was stopped or taken over by another process. */
class RunEndedError extends Error {}

/** Thrown for a bookmark that was changed, unpublished or excluded meanwhile. */
class ObsoleteBookmarkError extends Error {}

/**
 * Works through active checks in the background. A lease makes sure that only
 * one process works on a check, and that another one goes on after a crash.
 */
class LinkCheckWorker {
  constructor({
    open = checkLink,
    isLookupOk = isLookupWorking,
    sleep = wait,
    now = () => new Date(),
  } = {}) {
    Object.assign(this, { open, isLookupOk, sleep, now });
    this.id = randomUUID();
    this.requests = new Semaphore(MAX_PARALLEL_REQUESTS);
    this.running = new Map();
  }

  start() {
    const look = () =>
      this.claimRuns().catch((error) =>
        console.error('Link check worker:', error.message)
      );
    this.timer = setInterval(look, POLL_MS);
    this.timer.unref();
    events.on('started', look);
    look();
  }

  /** Takes over all checks nobody works on. */
  async claimRuns() {
    while (this.running.size < MAX_RUNS) {
      const now = this.now();
      const run = await LinkCheckRun.findOneAndUpdate(
        {
          active: true,
          _id: { $nin: [...this.running.keys()] },
          $or: [{ leaseUntil: null }, { leaseUntil: { $lte: now } }],
        },
        {
          $set: {
            leaseOwner: this.id,
            leaseUntil: new Date(+now + LEASE_MS),
          },
        },
        { returnDocument: 'after', sort: { startedAt: 1 } }
      )
        .select('+bookmarkIds +lookupDeadline')
        .lean();
      if (!run) {
        return;
      }
      const work = this.process(run).finally(() =>
        this.running.delete(run._id)
      );
      this.running.set(run._id, work);
    }
  }

  /** Resolves when no check is being worked on; for tests. */
  async whenIdle() {
    while (this.running.size > 0) {
      await Promise.all(this.running.values());
    }
  }

  leasedBy(run) {
    return { _id: run._id, active: true, leaseOwner: this.id };
  }

  async assertRunning(run) {
    if (!(await LinkCheckRun.exists(this.leasedBy(run)))) {
      throw new RunEndedError();
    }
  }

  async process(run) {
    const renew = setInterval(
      () =>
        LinkCheckRun.updateOne(this.leasedBy(run), {
          $set: { leaseUntil: new Date(+this.now() + LEASE_MS) },
        }).catch((error) => debug('lease not renewed: %s', error.message)),
      RENEW_MS
    );
    renew.unref();
    try {
      if (run.state === 'paused' && !(await this.waitForLookup(run))) {
        return;
      }
      for (
        let cursor = run.cursor;
        cursor < run.bookmarkIds.length;
        cursor += BATCH_SIZE
      ) {
        await this.processBatch(
          run,
          run.bookmarkIds.slice(cursor, cursor + BATCH_SIZE)
        );
        const done = Math.min(cursor + BATCH_SIZE, run.bookmarkIds.length);
        await LinkCheckRun.updateOne(this.leasedBy(run), {
          $set: { cursor: done, done },
        });
      }
      await LinkCheckRun.updateOne(
        this.leasedBy(run),
        endedAs('finished', this.now())
      );
    } catch (error) {
      if (!(error instanceof RunEndedError)) {
        // the lease expires, and the check goes on from its last batch
        console.error('Link check interrupted:', error.message);
      }
    } finally {
      clearInterval(renew);
    }
  }

  async processBatch(run, ids) {
    const alreadyChecked = await LinkCheckResult.distinct('bookmarkId', {
      bookmarkId: { $in: ids },
      [run.scope === 'all' ? 'admin.runId' : 'runId']: run._id,
    });
    const checked = new Set(alreadyChecked.map(String));
    const bookmarks = await Bookmark.find({ _id: { $in: ids }, public: true })
      .select('name location userId youtubeVideoId stackoverflowQuestionId')
      .lean();

    // links of one domain wait for each other, all others go ahead
    const queues = new Map();
    for (const id of ids) {
      const bookmark = bookmarks.find(({ _id }) => _id.equals(id));
      if (bookmark && !checked.has(String(id))) {
        const key = applyTextRules(bookmark.location).domain;
        queues.set(key, [...(queues.get(key) || []), bookmark]);
      }
    }
    const results = await Promise.allSettled(
      [...queues.values()].map(async (queue) => {
        for (const bookmark of queue) {
          await this.checkBookmark(run, bookmark);
        }
      })
    );
    const failed = results.find(({ status }) => status === 'rejected');
    if (failed) {
      throw failed.reason;
    }
  }

  async checkBookmark(run, bookmark) {
    await this.assertRunning(run);
    let isHolding = false;
    const release = () => {
      if (isHolding) {
        isHolding = false;
        this.requests.release();
      }
    };
    try {
      const chain = await this.open(bookmark.location, {
        beforeRequest: async (domain, link) => {
          for (;;) {
            await run.lookupPause;
            await this.requests.acquire();
            isHolding = true;
            if (run.lookupPause) {
              release(); // paused while waiting for a free place
              continue;
            }
            await this.assertRunning(run);
            // again after each wait, which can take minutes
            const { isObsolete, refusal } = await verifyRequestAllowed(
              bookmark,
              link
            );
            if (isObsolete) {
              throw new ObsoleteBookmarkError();
            }
            if (refusal) {
              release();
              return refusal;
            }
            const slot = await DomainLimits.reserveRequest(domain, this.now());
            if (slot.reserved) {
              if (run.lookupPause) {
                release();
                await DomainLimits.cancelRequest(domain, slot.reservedAt);
                continue;
              }
              debug('request to %s', domain);
              return undefined;
            }
            release();
            if (slot.refusal) {
              return slot.refusal;
            }
            await this.sleep(slot.waitMs);
          }
        },
        afterRequest: async (domain, answer) => {
          release();
          await DomainLimits.finishRequest(domain, answer, this.now());
          if (DomainLimits.isRefusal(answer)) {
            await LinkCheckRun.updateOne(
              { _id: run._id },
              { $addToSet: { refusedDomains: domain } }
            );
          }
        },
        waitForLookup: () => this.waitForLookup(run),
      });
      if (chain.lookupBroken) {
        throw new RunEndedError();
      }
      await this.assertRunning(run);
      await recordOutcome(
        run,
        bookmark,
        judgeLink(bookmark.location, chain),
        this.now()
      );
    } catch (error) {
      if (!(error instanceof ObsoleteBookmarkError)) {
        throw error;
      }
    } finally {
      release();
    }
  }

  /**
   * Pauses the check until the server can look up names again. After an hour
   * the check ends as failed. All links of a check share one pause, and none is
   * requested during it.
   *
   * @returns {Promise<boolean>} whether it goes on
   */
  waitForLookup(run) {
    if (!run.lookupPause) {
      run.lookupPause = this.pauseForLookup(run).finally(() => {
        run.lookupPause = undefined;
      });
    }
    return run.lookupPause;
  }

  async pauseForLookup(run) {
    const giveUpAt =
      run.lookupDeadline || new Date(+this.now() + LOOKUP_GIVE_UP_MS);
    await LinkCheckRun.updateOne(this.leasedBy(run), {
      $set: { state: 'paused', lookupDeadline: giveUpAt },
    });
    let isLastTry = false;
    while (!isLastTry) {
      // after a restart the deadline can be over, but one try is due
      const waitMs = Math.min(LOOKUP_RETRY_MS, giveUpAt - this.now());
      if (waitMs > 0) {
        await this.sleep(waitMs);
      }
      isLastTry = this.now() >= giveUpAt;
      await this.assertRunning(run);
      if (await this.isLookupOk()) {
        await LinkCheckRun.updateOne(this.leasedBy(run), {
          $set: { state: 'running' },
          $unset: { lookupDeadline: 1 },
        });
        delete run.lookupDeadline;
        return true;
      }
    }
    await LinkCheckRun.updateOne(
      this.leasedBy(run),
      endedAs('failed', this.now())
    );
    return false;
  }
}

module.exports = LinkCheckWorker;
