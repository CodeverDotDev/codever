const ANSWER_WITHIN_MS = 1000;

/**
 * Asks the page to save its unsaved changes, and waits for the answer.
 *
 * The page saves a draft regularly by itself. This is for what was typed in
 * the last seconds before the vault locks. Locking must not depend on the
 * page, so it goes on after a second even without an answer.
 */
export class DraftRequest {
  private waiting?: Promise<void>;
  private finish?: () => void;

  /** `ask` sends the message, and returns false if there is no page. */
  constructor(private readonly ask: () => boolean) {}

  /** Sleep and screen lock often come together. They share one request. */
  send(): Promise<void> {
    this.waiting ??= new Promise<void>((done) => {
      const timer = setTimeout(() => this.finish?.(), ANSWER_WITHIN_MS);
      this.finish = () => {
        clearTimeout(timer);
        this.waiting = undefined;
        this.finish = undefined;
        done();
      };
      if (!this.ask()) {
        // Not directly, because "waiting" is assigned only after this function.
        queueMicrotask(() => this.finish?.());
      }
    });
    return this.waiting;
  }

  /** The page has answered. */
  answered(): void {
    this.finish?.();
  }
}
