/**
 * Local (browser) persistence of the encrypted seed backup, keyed by wallet id.
 *
 * The blob is the same opaque ciphertext the server stores and is useless without the user's
 * password. Storage is an optional cache because browser policy can make localStorage fail.
 *
 * Each cached copy is stamped with a `version` — the server-authoritative `encrypted_backup`
 * string it was copied from. On unlock, if the local version differs from the server's, the
 * cache is stale (e.g. the password was changed on another device) and is refreshed before
 * decryption so the user's current password keeps working across devices.
 */
import { parseBackup, serializeBackup, type EncryptedBackup } from "./crypto";

const PREFIX = "octo_wallet_backup_";

function notifyStorageFailure() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent("octo-storage-warning", {
      detail:
        "This browser could not cache your encrypted wallet backup. You can continue, but the backup will be fetched from Octo when needed.",
    }),
  );
}

/** Where a cached backup came from: the server, or a file the user imported. */
export type BackupSource = "server" | "import";

/** A cached copy of the server's encrypted backup, stamped with its content version. */
export interface CachedBackup {
  backup: EncryptedBackup;
  /** The `encrypted_backup` string this copy was taken from; empty when unknown. */
  version: string;
  /** Provenance of this copy; imported backups exist nowhere else. */
  source: BackupSource;
}

/**
 * The single rule for a backup's version: the server's `backup_version` when it provides one,
 * otherwise the serialized blob string. `unlockWallet` compares against this value.
 */
export function versionOf(remote: {
  backup_version?: string | null;
  encrypted_backup?: string | null;
}): string {
  return remote.backup_version ?? remote.encrypted_backup ?? "";
}

/**
 * Import policy: a backup imported from a file is local-only (it is not uploaded) and is stamped
 * with its own serialized form as the version. Callers that know the server's version pass it
 * explicitly; the default never produces an empty version.
 */
export function saveLocalBackup(
  walletId: string,
  backup: EncryptedBackup,
  version: string = serializeBackup(backup),
  source: BackupSource = "server",
): boolean {
  if (typeof window === "undefined") return false;
  try {
    localStorage.setItem(PREFIX + walletId, JSON.stringify({ backup, version, source }));
    return true;
  } catch {
    notifyStorageFailure();
    return false;
  }
}

export function loadLocalBackup(walletId: string): CachedBackup | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(PREFIX + walletId);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { backup?: unknown; version?: unknown; source?: unknown };
    if (!parsed || typeof parsed.backup !== "object") return null;
    return {
      backup: parseBackup(JSON.stringify(parsed.backup)),
      version: typeof parsed.version === "string" ? parsed.version : "",
      source: parsed.source === "import" ? "import" : "server",
    };
  } catch {
    return null;
  }
}

/** Removes every cached backup, including local-only imported copies. */
export function clearLocalBackups() {
  if (typeof window === "undefined") return;
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key !== null && key.startsWith(PREFIX)) keys.push(key);
    }
    for (const key of keys) localStorage.removeItem(key);
  } catch {
    notifyStorageFailure();
  }
}

/**
 * Removes only server-derived cached backups. Imported backups are local-only and are kept so
 * the user does not lose the only copy in the browser.
 */
export function clearServerLocalBackups() {
  if (typeof window === "undefined") return;
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key !== null && key.startsWith(PREFIX)) keys.push(key);
    }
    for (const key of keys) {
      const walletId = key.slice(PREFIX.length);
      if (loadLocalBackup(walletId)?.source !== "import") localStorage.removeItem(key);
    }
  } catch {
    notifyStorageFailure();
  }
}

/** Returns the ids of wallets whose cached backup exists only locally (imported from a file). */
export function listLocalOnlyBackupWalletIds(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const ids: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key !== null && key.startsWith(PREFIX)) {
        const walletId = key.slice(PREFIX.length);
        if (loadLocalBackup(walletId)?.source === "import") ids.push(walletId);
      }
    }
    return ids;
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// Phrase-confirmation tracking
//
// When a wallet is created, the user must confirm they saved the recovery
// phrase. We record wallets that have not yet been confirmed in localStorage
// so the UI can show a persistent warning until the user completes the step.
// ---------------------------------------------------------------------------

const PHRASE_UNCONFIRMED_PREFIX = "octo_phrase_unconfirmed_";

/** Mark a wallet as having an unconfirmed recovery phrase. */
export function markPhraseUnconfirmed(walletId: string): void {
  if (typeof window === "undefined") return;
  try { localStorage.setItem(PHRASE_UNCONFIRMED_PREFIX + walletId, "1"); } catch { /* storage unavailable; best-effort */ }
}

/** Mark the recovery phrase as confirmed (clear the flag). */
export function markPhraseConfirmed(walletId: string): void {
  if (typeof window === "undefined") return;
  try { localStorage.removeItem(PHRASE_UNCONFIRMED_PREFIX + walletId); } catch { /* ignore */ }
}

/** Returns true when the wallet's recovery phrase has not yet been confirmed in this browser. */
export function isPhraseUnconfirmed(walletId: string): boolean {
  if (typeof window === "undefined") return false;
  try { return localStorage.getItem(PHRASE_UNCONFIRMED_PREFIX + walletId) === "1"; } catch { return false; }
}

/** Returns the ids of all wallets whose phrase has not been confirmed in this browser. */
export function listUnconfirmedPhraseWalletIds(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const ids: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith(PHRASE_UNCONFIRMED_PREFIX)) {
        ids.push(key.slice(PHRASE_UNCONFIRMED_PREFIX.length));
      }
    }
    return ids;
  } catch { return []; }
}
