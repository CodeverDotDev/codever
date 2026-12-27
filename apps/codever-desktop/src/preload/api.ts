/**
 * What the main process offers to the vault screens as `window.vault`. This is
 * the contract between both sides, and everything a page could ever call. All
 * functions return promises, because each call is a message to another process.
 */
export interface VaultApi {
  getStatus(): Promise<VaultStatus>;
}

export interface VaultStatus {
  /** Encryption works on this computer. */
  encryption: boolean;
  /** The system's key store can protect the vault key. */
  keyStore: boolean;
}
