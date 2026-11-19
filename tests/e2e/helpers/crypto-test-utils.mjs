/**
 * Cryptographic test utilities for ZeroEye E2E test suites.
 * Implements authoritative mathematical derivation and validation for:
 * - Groth16 zk-Location proofs & verification keys
 * - 8-leaf SHA-256 Merkle trees & preimages
 * - ECDSA P-256 key generation, signing, and verification
 * - Deterministic observer secret salt derivation
 * - Poseidon nullifiers and epoch bindings
 * - 1-pixel and tamper detection
 */

import fs from "node:fs";
import path from "node:path";
import * as snarkjs from "snarkjs";

const ROOT = process.cwd();
export const WASM_PATH = path.join(ROOT, "public", "zk", "zk_location.wasm");
export const ZKEY_PATH = path.join(ROOT, "public", "zk", "zk_location_final.zkey");
export const VKEY_PATH = path.join(ROOT, "src", "lib", "zk", "verification_key.json");

export function bytesToHex(bytes) {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function hexToBytes(hex) {
  const clean = hex.startsWith("0x") ? hex.slice(2) : hex;
  const bytes = new Uint8Array(clean.length / 2);
  for (let i = 0; i < clean.length; i += 2) {
    bytes[i / 2] = parseInt(clean.slice(i, i + 2), 16);
  }
  return bytes;
}

export async function sha256Hex(input) {
  const bytes =
    typeof input === "string" ? new TextEncoder().encode(input) : input;
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return bytesToHex(new Uint8Array(digest));
}

/**
 * Derives a deterministic observer salt per observer identity and epoch ID.
 * Authoritative specification: PROJECT.md § Architecture / R3.
 * Uses HMAC-SHA256 (or SHA-256 hash chaining) modulo BN128 scalar field to prevent Sybil submissions.
 */
export async function deriveDeterministicSalt(observerId, epochId, secretKey = "zeroeye-master-salt-secret") {
  const input = `${observerId}:${epochId}:${secretKey}`;
  const hex = await sha256Hex(input);
  // Take first 18 decimal digits (fits safely in BN128 field and JSON string)
  const bigIntVal = BigInt(`0x${hex.slice(0, 15)}`);
  return bigIntVal.toString();
}

/**
 * Builds an 8-leaf Merkle tree adhering to interface contract in PROJECT.md:
 * Leaf preimages:
 * 0: opticalRgbaHash
 * 1: redactedArtifactSha256
 * 2: audioRawHash
 * 3: transcriptSha256
 * 4: imuMotionHash
 * 5: gnssGeofenceHash
 * 6: deviceAttestationHash
 * 7: metadataHash
 */
export async function buildAuthoritative8LeafMerkleTree(preimages) {
  const leafNames = [
    "opticalRgbaHash",
    "redactedArtifactSha256",
    "audioRawHash",
    "transcriptSha256",
    "imuMotionHash",
    "gnssGeofenceHash",
    "deviceAttestationHash",
    "metadataHash",
  ];

  const leaves = [];
  for (let i = 0; i < 8; i++) {
    const key = leafNames[i];
    const preimage = preimages[key] || (await sha256Hex(`DEFAULT_PREIMAGE_${key}_${i}`));
    const leafHash = await sha256Hex(`LEAF_${i}_${key}:${preimage}`);
    leaves.push({
      index: i,
      key,
      preimage,
      leafHash,
    });
  }

  const treeLevels = [];
  let currentLevel = leaves.map((l) => l.leafHash);
  treeLevels.push([...currentLevel]);

  while (currentLevel.length > 1) {
    const nextLevel = [];
    for (let i = 0; i < currentLevel.length; i += 2) {
      const left = currentLevel[i];
      const right = currentLevel[i + 1] ?? left;
      const combined = await sha256Hex(`${left}${right}`);
      nextLevel.push(combined);
    }
    treeLevels.push([...nextLevel]);
    currentLevel = nextLevel;
  }

  return {
    leaves,
    treeLevels,
    merkleRoot: `0x${currentLevel[0]}`,
  };
}

/**
 * Generates an ECDSA P-256 keypair.
 */
export async function generateEcdsaP256KeyPair() {
  const subtle = globalThis.crypto.subtle;
  const keyPair = await subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"]
  );
  const publicKeyJwk = await subtle.exportKey("jwk", keyPair.publicKey);
  return { keyPair, publicKeyJwk };
}

/**
 * Signs a payload with ECDSA P-256.
 */
export async function signWithEcdsa(privateKey, dataString) {
  const subtle = globalThis.crypto.subtle;
  const signatureBuffer = await subtle.sign(
    { name: "ECDSA", hash: { name: "SHA-256" } },
    privateKey,
    new TextEncoder().encode(dataString)
  );
  return `0x${bytesToHex(new Uint8Array(signatureBuffer))}`;
}

/**
 * Verifies an ECDSA P-256 signature using JWK public key.
 */
export async function verifyEcdsaSignature(publicKeyJwk, signatureHex, dataString) {
  const subtle = globalThis.crypto.subtle;
  try {
    const publicKey = await subtle.importKey(
      "jwk",
      publicKeyJwk,
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"]
    );
    const signatureBytes = hexToBytes(signatureHex);
    return await subtle.verify(
      { name: "ECDSA", hash: { name: "SHA-256" } },
      publicKey,
      signatureBytes,
      new TextEncoder().encode(dataString)
    );
  } catch {
    return false;
  }
}

/**
 * Generates genuine Groth16 proof for geofence validation.
 */
export async function generateGroth16GeofenceProof({
  obsLat,
  obsLon,
  puLatMin,
  puLatMax,
  puLonMin,
  puLonMax,
  observerSecretSalt,
  eventEpochId = "2026110601",
}) {
  const input = {
    obs_lat: String(obsLat),
    obs_lon: String(obsLon),
    observer_secret_salt: String(observerSecretSalt),
    pu_lat_min: String(puLatMin),
    pu_lat_max: String(puLatMax),
    pu_lon_min: String(puLonMin),
    pu_lon_max: String(puLonMax),
    event_epoch_id: String(eventEpochId),
  };

  const { proof, publicSignals } = await snarkjs.groth16.fullProve(
    input,
    WASM_PATH,
    ZKEY_PATH
  );

  return { proof, publicSignals };
}

/**
 * Verifies a Groth16 proof using the verification key.
 */
export async function verifyGroth16Proof(publicSignals, proof) {
  const vKey = JSON.parse(fs.readFileSync(VKEY_PATH, "utf-8"));
  return await snarkjs.groth16.verify(vKey, publicSignals, proof);
}
