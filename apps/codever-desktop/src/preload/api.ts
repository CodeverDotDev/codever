/** What the main process offers to the vault screens as `window.vault`. */
export interface VaultApi {
  getStatus(): Promise<VaultStatus>;
}

export interface VaultStatus {
  /** Encryption works on this computer. */
  encryption: boolean;
  /** The system's key store can protect the vault key. */
  keyStore: boolean;
}
