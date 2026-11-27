import { getOfflineDb } from "@/lib/storage/offline-outbox";
import { bytesToHex } from "@/lib/crypto/merkle-seal";

export interface DeviceSigningIdentity {
  keyId: string;
  privateKey: CryptoKey;
  publicKey: CryptoKey;
  publicKeyJwk: JsonWebKey;
}

const memorySigningKeyCache = new Map<string, DeviceSigningIdentity>();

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

  // Non-extractable private key (extractable = false) prevents private key exfiltration
  const keyPair = await subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign", "verify"]
  );

  const exportedPub = await subtle.exportKey("jwk", keyPair.publicKey);
  // Strip any unexpected fields; retain strictly public ECDSA P-256 JWK fields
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
}
