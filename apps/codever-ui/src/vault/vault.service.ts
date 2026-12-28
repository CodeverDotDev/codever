import { inject, Injectable, InjectionToken, signal } from '@angular/core';
// Only types come from here. They are gone after compiling, so no code of the
// main process gets into the page.
import type { VaultErrorCode } from '../../../codever-desktop/src/core/errors';
import type { NoteFilter } from '../../../codever-desktop/src/core/search';
import type {
  Reply,
  VaultApi,
  VaultState,
} from '../../../codever-desktop/src/preload/api';

/**
 * The functions that the desktop app's preload script adds to the page
 * (apps/codever-desktop/src/preload/preload.ts). Tests provide a fake.
 */
export const VAULT_API = new InjectionToken<VaultApi>('window.vault', {
  factory: () => (window as unknown as { vault: VaultApi }).vault,
});

/** An answer of the main process with an error code. */
export class VaultFailure extends Error {
  constructor(readonly code: VaultErrorCode) {
    super(code);
  }
}

/** Returns the value of a reply, or throws its error as a VaultFailure. */
export async function unwrap<T>(reply: Reply<T>): Promise<T> {
  const result = await reply;
  // Not "!result.ok": without TypeScript's strict mode, which this project
  // does not use, only the comparison tells the two cases apart.
  if (result.ok === false) {
    throw new VaultFailure(result.code);
  }
  return result.value;
}

/**
 * Knows which state the vault is in, so that the right screen is shown. The
 * vault itself, with its key, is in the main process. This page can only ask.
 */
@Injectable({ providedIn: 'root' })
export class VaultService {
  readonly api = inject(VAULT_API);

  private readonly currentState = signal<VaultState | undefined>(undefined);
  /** Undefined until the main process has answered for the first time. */
  readonly state = this.currentState.asReadonly();

  /** The current search. It is kept while a note is open. */
  readonly filter = signal<NoteFilter>({});

  /**
   * Set by the editor while it is open. Keeps its changes as a draft, and
   * returns false if that does not work.
   */
  saveChanges?: () => Promise<boolean>;

  constructor() {
    this.api.onSaveDrafts((done) => {
      void (this.saveChanges?.() ?? Promise.resolve(true)).then(done);
    });
  }

  /** For all calls that return the new state. */
  async update(reply: Reply<VaultState>): Promise<void> {
    this.currentState.set(await unwrap(reply));
  }
}
