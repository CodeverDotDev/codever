const ANSWER_WITHIN_MS = 1000;

/**
 * "failed" means that the page still has changes that are saved nowhere. With
 * "no-answer", nobody knows: perhaps the disk is only slow.
 */
export type DraftAnswer = 'saved' | 'failed' | 'no-answer';

/**
 * Asks the page to save its unsaved changes, and waits for the answer.
 *
 * The page saves a draft regularly by itself. This is for what was typed in
 * the last seconds before the vault locks. Locking must not depend on the
 * page, so it goes on after a second even without an answer.
 */
export class DraftRequest {
  private waiting?: Promise<DraftAnswer>;
  private finish?: (answer: DraftAnswer) => void;

  /** `ask` sends the message, and returns false if there is no page. */
  constructor(private readonly ask: () => boolean) {}

  /** Sleep and screen lock often come together. They share one request. */
  send(): Promise<DraftAnswer> {
    this.waiting ??= new Promise<DraftAnswer>((done) => {
      const timer = setTimeout(
        () => this.finish?.('no-answer'),
        ANSWER_WITHIN_MS
      );
      this.finish = (answer) => {
        clearTimeout(timer);
        this.waiting = undefined;
        this.finish = undefined;
        done(answer);
      };
      if (!this.ask()) {
        // Without a page, there are no changes that could be lost. Not directly,
        // because "waiting" is assigned only after this function.
        queueMicrotask(() => this.finish?.('saved'));
      }
    });
    return this.waiting;
  }

  /** The page has answered. */
  answered(saved: boolean): void {
    this.finish?.(saved ? 'saved' : 'failed');
  }
}
