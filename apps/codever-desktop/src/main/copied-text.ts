const CLEAR_AFTER_MS = 60_000;

/** The parts of Electron's clipboard that are needed here. */
export interface Clipboard {
  readText(): Promise<string>;
  writeText(text: string): Promise<void>;
  clear(): void;
}

/**
 * Copies text and removes it again. Every program can read the clipboard, and
 * a password would otherwise stay there until something else is copied.
 *
 * It cannot take back what others have already read, such as a clipboard
 * manager that keeps a history.
 */
export class CopiedText {
  private text?: string;
  private timer?: ReturnType<typeof setTimeout>;
  /** Ends when the last copy is in the clipboard, or has failed. */
  private written: Promise<unknown> = Promise.resolve();

  constructor(private readonly clipboard: Clipboard) {}

  async copy(text: string): Promise<void> {
    clearTimeout(this.timer);
    this.text = text;
    this.timer = setTimeout(() => void this.clear(), CLEAR_AFTER_MS);
    // One after the other, so that the last copy is the one that stays.
    const writing = this.written.then(() => this.clipboard.writeText(text));
    this.written = writing.catch(() => undefined);
    await writing;
  }

  /** After 60 seconds, and when the vault locks or the app quits. */
  async clear(): Promise<void> {
    clearTimeout(this.timer);
    const { text } = this;
    this.text = undefined;
    if (text === undefined) {
      return;
    }
    // The vault can lock right after a click on "Copy". Without waiting, the text
    // would arrive in the clipboard after it was cleared.
    await this.written;
    // The user may have copied something else since. That is not ours. If the
    // clipboard cannot be read, nobody knows, so it stays as it is.
    const current = await this.clipboard.readText().catch(() => undefined);
    // A new copy() may have started while waiting for the clipboard.
    if (current === text && this.text === undefined) {
      this.clipboard.clear();
    }
  }
}
