import Dexie, { type Table } from "dexie";
import { bytesToHex, hexToBytes } from "@/lib/crypto/merkle-seal";
import { ZeroEyeDossier } from "@/types/zeroeye";

export interface EncryptedOutboxRecord {
  id: string;
  puCode: string;
  createdAtIso: string;
  ivHex: string;
  ciphertextHex: string;
  smsPayload160: string;
  syncStatus:
    | "ENCRYPTED_INDEXEDDB_OUTBOX"
    | "SMS_HEARTBEAT_ANCHORED"
    | "SYNCED_SITUATION_ROOM";
}

export interface DeviceKeyRecord {
  id: string;
  key: CryptoKey;
  createdAtIso: string;
}

export interface DeviceSigningKeyRecord {
  id: string;
  privateKey: CryptoKey;
  publicKey: CryptoKey;
  publicKeyJwk: JsonWebKey;
  createdAtIso: string;
}

export interface DeviceSecretRecord {
  id: string;
  value: string;
  createdAtIso: string;
}

class ZeroEyeOfflineDB extends Dexie {
  outbox!: Table<EncryptedOutboxRecord, string>;
  keys!: Table<DeviceKeyRecord, string>;
  signingKeys!: Table<DeviceSigningKeyRecord, string>;
  secrets!: Table<DeviceSecretRecord, string>;

  constructor() {
    super("ZeroEyeEncryptedOutboxDB");
    this.version(2).stores({
      outbox: "id, puCode, createdAtIso, syncStatus",
      keys: "id",
    });
    this.version(3).stores({
      outbox: "id, puCode, createdAtIso, syncStatus",
      keys: "id",
      signingKeys: "id",
    });
    this.version(4).stores({
      outbox: "id, puCode, createdAtIso, syncStatus",
      keys: "id",
      signingKeys: "id",
      secrets: "id",
    });
  }
}

let dbInstance: ZeroEyeOfflineDB | null = null;
let cachedAesKey: CryptoKey | null = null;

export function getOfflineDb(): ZeroEyeOfflineDB {
  if (!dbInstance) {
    dbInstance = new ZeroEyeOfflineDB();
  }
  return dbInstance;
}

async function getOrCreateDeviceAesKey(): Promise<CryptoKey> {
  if (cachedAesKey) return cachedAesKey;
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error("WebCrypto SubtleCrypto is required for encrypted outbox");
  }

  // 1. Check IndexedDB for existing non-extractable key
  if (typeof window !== "undefined" && "indexedDB" in window) {
    try {
      const db = getOfflineDb();
      const existing = await db.keys.get("device_outbox_aes_key");
      if (existing?.key) {
        cachedAesKey = existing.key;
        return cachedAesKey;
      }
    } catch {
      // Fall through to key generation
    }
  }

  // 2. Generate non-extractable AES-GCM 256-bit CryptoKey directly
  // extractable: false guarantees the raw symmetric key cannot be exported or leaked
  const key = await subtle.generateKey(
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );

  // 3. Store non-extractable CryptoKey in IndexedDB (structured clone)
  if (typeof window !== "undefined" && "indexedDB" in window) {
    try {
      const db = getOfflineDb();
      await db.keys.put({
        id: "device_outbox_aes_key",
        key,
        createdAtIso: new Date().toISOString(),
      });
    } catch {
      // Continue with in-memory cached key if IndexedDB write fails
    }
  }

  cachedAesKey = key;
  return key;
}

export async function saveDossierToEncryptedOutbox(
  dossier: ZeroEyeDossier
): Promise<EncryptedOutboxRecord> {
  const key = await getOrCreateDeviceAesKey();
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(JSON.stringify(dossier));

  const ciphertextBuffer = await globalThis.crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    encoded
  );

  const record: EncryptedOutboxRecord = {
    id: dossier.id,
    puCode: dossier.pollingUnit.code,
    createdAtIso: dossier.merkleSeal.capturedAtIso,
    ivHex: bytesToHex(iv),
    ciphertextHex: bytesToHex(new Uint8Array(ciphertextBuffer)),
    smsPayload160: dossier.smsAnchor.smsPayload160,
    syncStatus: dossier.syncStatus,
  };

  if (typeof window !== "undefined" && "indexedDB" in window) {
    const db = getOfflineDb();
    await db.outbox.put(record);
  }
  return record;
}

export async function loadAllDossiersFromEncryptedOutbox(): Promise<{
  records: EncryptedOutboxRecord[];
  dossiers: ZeroEyeDossier[];
}> {
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    return { records: [], dossiers: [] };
  }
  const db = getOfflineDb();
  const records = await db.outbox.orderBy("createdAtIso").reverse().toArray();
  const key = await getOrCreateDeviceAesKey();
  const dossiers: ZeroEyeDossier[] = [];

  for (const rec of records) {
    try {
      const iv = hexToBytes(rec.ivHex);
      const cipherBytes = hexToBytes(rec.ciphertextHex);
      const decryptedBuffer = await globalThis.crypto.subtle.decrypt(
        { name: "AES-GCM", iv: iv.buffer as ArrayBuffer },
        key,
        cipherBytes.buffer as ArrayBuffer
      );
      const jsonStr = new TextDecoder().decode(decryptedBuffer);
      const parsed = JSON.parse(jsonStr) as ZeroEyeDossier;
      parsed.syncStatus = rec.syncStatus;
      dossiers.push(parsed);
    } catch {
      // Skip records from rotated or wiped keys
    }
  }

  return { records, dossiers };
}

export async function updateOutboxSyncStatus(
  id: string,
  syncStatus: EncryptedOutboxRecord["syncStatus"]
): Promise<void> {
  if (typeof window === "undefined" || !("indexedDB" in window)) return;
  const db = getOfflineDb();
  await db.outbox.update(id, { syncStatus });
}

/**
 * Deletes a single dossier record from the local encrypted outbox.
 * Supports Track 5 reporter-safety data minimisation and selective deletion.
 */
export async function deleteDossierFromEncryptedOutbox(id: string): Promise<void> {
  if (typeof window === "undefined" || !("indexedDB" in window)) return;
  const db = getOfflineDb();
  await db.outbox.delete(id);
}

/**
 * Emergency Vault Wipe: cryptographically shreds all locally saved reports,
 * deletes the non-extractable AES-GCM encryption key and ECDSA signing keys,
 * and clears session storage so a confiscated handset reveals zero observation history.
 */
export async function wipeLocalDeviceVault(): Promise<void> {
  cachedAesKey = null;
  if (typeof window !== "undefined") {
    try {
      if ("indexedDB" in window) {
        const db = getOfflineDb();
        await db.outbox.clear();
        await db.keys.clear();
        await db.signingKeys.clear();
        await db.secrets.clear();
      }
    } catch {
      // Best-effort clear even if DB is locked
    }
    try {
      window.localStorage.removeItem("zeroeye_auth_session");
      window.sessionStorage.removeItem("zeroeye_auth_session");
      window.sessionStorage.removeItem("zeroeye_onboarding_done");
    } catch {
      // Ignore storage errors
    }
  }
}
