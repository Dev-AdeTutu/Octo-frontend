// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { clearLocalBackups, clearServerLocalBackups, loadLocalBackup, saveLocalBackup, versionOf, markPhraseUnconfirmed, markPhraseConfirmed, isPhraseUnconfirmed, listUnconfirmedPhraseWalletIds } from "./store";
import { signOut } from "./auth";

const backup = {
  v: 1 as const,
  kdf: "PBKDF2-SHA256" as const,
  iter: 600_000,
  salt: "salt",
  nonce: "nonce",
  ciphertext: "ciphertext",
};

describe("wallet backup storage", () => {
  it("falls back cleanly when storage reads and writes throw", () => {
    const warning = vi.spyOn(window, "dispatchEvent");
    const blocked = () => { throw new DOMException("blocked", "SecurityError"); };
    // Simulate a browser policy that blocks storage access.
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(blocked);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(blocked);
    vi.spyOn(Storage.prototype, "key").mockImplementation(blocked);

    expect(() => saveLocalBackup("wallet-1", backup)).not.toThrow();
    expect(saveLocalBackup("wallet-1", backup)).toBe(false);
    expect(loadLocalBackup("wallet-1")).toBeNull();
    expect(() => clearLocalBackups()).not.toThrow();
    expect(warning).toHaveBeenCalled();
  });

  it("clears every backup key and leaves unrelated keys", () => {
    localStorage.setItem("unrelated", "keep");
    expect(saveLocalBackup("wallet-1", backup, "v1")).toBe(true);
    expect(saveLocalBackup("wallet-2", backup, "v2")).toBe(true);
    expect(localStorage.length).toBe(3);
    clearLocalBackups();
    expect(localStorage.getItem("octo_wallet_backup_wallet-1")).toBeNull();
    expect(localStorage.getItem("octo_wallet_backup_wallet-2")).toBeNull();
    expect(localStorage.getItem("unrelated")).toBe("keep");
  });

  it("persists backup provenance, defaulting to server", () => {
    expect(saveLocalBackup("wallet-default", backup, "v1")).toBe(true);
    expect(saveLocalBackup("wallet-import", backup, "v2", "import")).toBe(true);

    const defaultEntry = loadLocalBackup("wallet-default");
    expect(defaultEntry?.source).toBe("server");
    expect(defaultEntry?.version).toBe("v1");

    const importEntry = loadLocalBackup("wallet-import");
    expect(importEntry?.source).toBe("import");
    expect(importEntry?.version).toBe("v2");
  });

  it("clears only server-derived backups and keeps imported ones", () => {
    expect(saveLocalBackup("wallet-server", backup, "v1")).toBe(true);
    expect(saveLocalBackup("wallet-import", backup, "v2", "import")).toBe(true);

    clearServerLocalBackups();

    expect(localStorage.getItem("octo_wallet_backup_wallet-server")).toBeNull();
    expect(localStorage.getItem("octo_wallet_backup_wallet-import")).not.toBeNull();
    expect(loadLocalBackup("wallet-import")?.source).toBe("import");
  });

  it("keeps imported backups across sign-out", () => {
    localStorage.setItem("octo_token", "token");
    expect(saveLocalBackup("wallet-import", backup, "v1", "import")).toBe(true);
    expect(saveLocalBackup("wallet-server", backup, "v2")).toBe(true);

    signOut();

    expect(localStorage.getItem("octo_token")).toBeNull();
    expect(localStorage.getItem("octo_wallet_backup_wallet-import")).not.toBeNull();
    expect(loadLocalBackup("wallet-import")?.source).toBe("import");
    expect(localStorage.getItem("octo_wallet_backup_wallet-server")).toBeNull();
  });
});

describe("versionOf", () => {
  it("prefers backup_version, falls back to the blob string", () => {
    expect(versionOf({ backup_version: "v2", encrypted_backup: "blob" })).toBe("v2");
    expect(versionOf({ backup_version: null, encrypted_backup: "blob" })).toBe("blob");
    expect(versionOf({})).toBe("");
  });
});

describe("phrase confirmation tracking", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("marks, confirms, and lists unconfirmed wallets", () => {
    const storage = (() => {
      const items = new Map<string, string>();
      return {
        getItem: (k: string) => items.get(k) ?? null,
        setItem: (k: string, v: string) => { items.set(k, v); },
        removeItem: (k: string) => { items.delete(k); },
        get length() { return items.size; },
        key: (i: number) => [...items.keys()][i] ?? null,
      };
    })();
    vi.stubGlobal("localStorage", storage);
    vi.stubGlobal("window", { localStorage: storage });

    expect(isPhraseUnconfirmed("wallet-a")).toBe(false);

    markPhraseUnconfirmed("wallet-a");
    markPhraseUnconfirmed("wallet-b");
    expect(isPhraseUnconfirmed("wallet-a")).toBe(true);
    expect(listUnconfirmedPhraseWalletIds()).toContain("wallet-a");
    expect(listUnconfirmedPhraseWalletIds()).toContain("wallet-b");

    markPhraseConfirmed("wallet-a");
    expect(isPhraseUnconfirmed("wallet-a")).toBe(false);
    expect(listUnconfirmedPhraseWalletIds()).not.toContain("wallet-a");
    expect(listUnconfirmedPhraseWalletIds()).toContain("wallet-b");
  });
});
