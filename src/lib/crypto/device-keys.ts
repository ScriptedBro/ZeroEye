import { getOfflineDb } from "@/lib/storage/offline-outbox";
import { bytesToHex } from "@/lib/crypto/merkle-seal";

export interface DeviceSigningIdentity {
  keyId: string;
  privateKey: CryptoKey;
  publicKey: CryptoKey;
  publicKeyJwk: JsonWebKey;
}

const memorySigningKeyCache = new Map<string, DeviceSigningIdentity>();
let memoryNullifierSecret: string | null = null;

/**
 * Generates or loads a 128-bit CSPRNG device-local nullifier secret stored strictly
 * in local device storage (IndexedDB).
 *
 * PRIVACY: Never derived from observerId and never uses any hardcoded repo secret,
 * so the server CANNOT recompute or link anonymous Poseidon(4) nullifiers back to
 * any enrolled observer account.
 */
export async function getOrCreateDeviceNullifierSecret(): Promise<string> {
  if (memoryNullifierSecret) return memoryNullifierSecret;

  if (typeof window !== "undefined" && "indexedDB" in window) {
    try {
      const db = getOfflineDb();
      const existing = await db.secrets.get("device_zk_nullifier_secret");
      if (existing?.value) {
        memoryNullifierSecret = existing.value;
        return existing.value;
      }
    } catch {
      // Fall through to fresh CSPRNG generation
    }
  }

  const randomBytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const secretBigInt = BigInt(`0x${bytesToHex(randomBytes)}`);
  const secretStr = secretBigInt.toString();

  if (typeof window !== "undefined" && "indexedDB" in window) {
    try {
      const db = getOfflineDb();
      await db.secrets.put({
        id: "device_zk_nullifier_secret",
        value: secretStr,
        createdAtIso: new Date().toISOString(),
      });
    } catch {
      // Continue with in-memory secret
    }
  }

  memoryNullifierSecret = secretStr;
  return secretStr;
}

/**
 * Retrieves or generates a non-extractable WebCrypto ECDSA P-256 keypair stored
 * in IndexedDB. Only the public JWK (never private scalar `d`) can be exported.
 */
export async function getOrCreateDeviceSigningKey(
  keyId: string
): Promise<DeviceSigningIdentity> {
  const cached = memorySigningKeyCache.get(keyId);
  if (cached) return cached;

  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error("WebCrypto SubtleCrypto is required for ECDSA signing.");
  }

  if (typeof window !== "undefined" && "indexedDB" in window) {
    try {
      const db = getOfflineDb();
      const existing = await db.signingKeys.get(keyId);
      if (existing?.privateKey && existing?.publicKey && existing?.publicKeyJwk) {
        const identity: DeviceSigningIdentity = {
          keyId,
          privateKey: existing.privateKey,
          publicKey: existing.publicKey,
          publicKeyJwk: existing.publicKeyJwk,
        };
        memorySigningKeyCache.set(keyId, identity);
        return identity;
      }
    } catch {
      // Fall through to fresh key generation
    }
  }

  const keyPair = await subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign", "verify"]
  );

  const exportedPub = await subtle.exportKey("jwk", keyPair.publicKey);
  const publicKeyJwk: JsonWebKey = {
    kty: "EC",
    crv: "P-256",
    x: exportedPub.x,
    y: exportedPub.y,
    ext: true,
    key_ops: ["verify"],
  };

  if (typeof window !== "undefined" && "indexedDB" in window) {
    try {
      const db = getOfflineDb();
      await db.signingKeys.put({
        id: keyId,
        privateKey: keyPair.privateKey,
        publicKey: keyPair.publicKey,
        publicKeyJwk,
        createdAtIso: new Date().toISOString(),
      });
    } catch {
      // Fall back to in-memory cache if IndexedDB is unavailable
    }
  }

  const identity: DeviceSigningIdentity = {
    keyId,
    privateKey: keyPair.privateKey,
    publicKey: keyPair.publicKey,
    publicKeyJwk,
  };
  memorySigningKeyCache.set(keyId, identity);
  return identity;
}

export async function signWithDeviceCryptoKey(
  privateKey: CryptoKey,
  dataString: string
): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error("WebCrypto SubtleCrypto is required for ECDSA signing.");
  }
  const signatureBuffer = await subtle.sign(
    { name: "ECDSA", hash: { name: "SHA-256" } },
    privateKey,
    new TextEncoder().encode(dataString)
  );
  return `0x${bytesToHex(new Uint8Array(signatureBuffer))}`;
}

export function clearSigningKeyMemoryCache(): void {
  memorySigningKeyCache.clear();
  memoryNullifierSecret = null;
}
