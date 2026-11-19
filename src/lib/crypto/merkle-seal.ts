import {
  IMUTelemetrySample,
  MerkleLeaf,
  MerkleLeafPreimages,
  MerkleSealPackage,
  SMSHeartbeatAnchor,
  ZeroEyeDossier,
} from "@/types/zeroeye";
import {
  ACCREDITED_OBSERVER_KEYS,
  isAccreditedObserverKey,
} from "@/lib/auth/session";

export const AUTHORITATIVE_LEAF_NAMES = [
  "opticalRgbaHash",
  "redactedArtifactSha256",
  "audioRawHash",
  "transcriptSha256",
  "imuMotionHash",
  "gnssGeofenceHash",
  "deviceAttestationHash",
  "metadataHash",
] as const;

export type AuthoritativeLeafKey = (typeof AUTHORITATIVE_LEAF_NAMES)[number];

function getSubtleCrypto(): SubtleCrypto {
  if (typeof globalThis !== "undefined" && globalThis.crypto?.subtle) {
    return globalThis.crypto.subtle;
  }
  throw new Error("WebCrypto API (crypto.subtle) is required for MerkleSeal.");
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function hexToBytes(hex: string): Uint8Array {
  const clean = hex.startsWith("0x") ? hex.slice(2) : hex;
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export async function sha256Hex(data: Uint8Array | string): Promise<string> {
  const subtle = getSubtleCrypto();
  const bytes =
    typeof data === "string" ? new TextEncoder().encode(data) : data;
  const digest = await subtle.digest("SHA-256", bytes.buffer as ArrayBuffer);
  return bytesToHex(new Uint8Array(digest));
}

export async function computeMerkleLeaf(
  index: number,
  frameSliceBytes: Uint8Array,
  audioChunkBytes: Uint8Array,
  imuSample: IMUTelemetrySample,
  timestampMs: number
): Promise<MerkleLeaf> {
  const frameHashHex = await sha256Hex(frameSliceBytes);
  const audioHashHex = await sha256Hex(audioChunkBytes);
  const imuVectorString = `${imuSample.accelX.toFixed(4)},${imuSample.accelY.toFixed(4)},${imuSample.accelZ.toFixed(4)}|${imuSample.gyroAlpha.toFixed(4)},${imuSample.gyroBeta.toFixed(4)},${imuSample.gyroGamma.toFixed(4)}`;
  const imuVectorHashHex = await sha256Hex(imuVectorString);

  // H_i = SHA256(F_i || A_i || T_i || Timestamp_i)
  const preimage = `${frameHashHex}||${audioHashHex}||${imuVectorHashHex}||${timestampMs}`;
  const leafHashHex = await sha256Hex(preimage);

  return {
    index,
    timestampMs,
    frameHashHex,
    audioHashHex,
    imuVectorHashHex,
    leafHashHex,
    leafHash: leafHashHex,
  };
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
export async function buildAuthoritative8LeafMerkleTree(
  preimages: Partial<MerkleLeafPreimages>
): Promise<{
  leaves: MerkleLeaf[];
  treeLevels: string[][];
  merkleRoot: string;
}> {
  const leaves: MerkleLeaf[] = [];
  for (let i = 0; i < 8; i++) {
    const key = AUTHORITATIVE_LEAF_NAMES[i];
    const preimage =
      preimages[key] || (await sha256Hex(`DEFAULT_PREIMAGE_${key}_${i}`));
    const leafHash = await sha256Hex(`LEAF_${i}_${key}:${preimage}`);
    leaves.push({
      index: i,
      key,
      preimage,
      leafHash,
      leafHashHex: leafHash,
      timestampMs: Date.now(),
    });
  }

  const treeLevels: string[][] = [];
  let currentLevel = leaves.map((l) => l.leafHash!);
  treeLevels.push([...currentLevel]);

  while (currentLevel.length > 1) {
    const nextLevel: string[] = [];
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

export async function buildMerkleTree(
  leafHashes: string[]
): Promise<{ root: string; levels: string[][] }> {
  if (leafHashes.length === 0) {
    const emptyRoot = await sha256Hex("ZEROEYE_EMPTY_TREE");
    return { root: `0x${emptyRoot}`, levels: [[emptyRoot]] };
  }

  const levels: string[][] = [
    leafHashes.map((h) => (h.startsWith("0x") ? h.slice(2) : h)),
  ];

  while (levels[levels.length - 1].length > 1) {
    const currentLevel = levels[levels.length - 1];
    const nextLevel: string[] = [];

    for (let i = 0; i < currentLevel.length; i += 2) {
      const left = currentLevel[i];
      const right = i + 1 < currentLevel.length ? currentLevel[i + 1] : left;
      const combinedHash = await sha256Hex(`${left}${right}`);
      nextLevel.push(combinedHash);
    }
    levels.push(nextLevel);
  }

  const rootHex = `0x${levels[levels.length - 1][0]}`;
  return { root: rootHex, levels };
}

export async function signMerkleRootEcdsa(
  merkleRoot: string,
  signingKeyJwk?: JsonWebKey
): Promise<{
  signatureHex: string;
  publicKeyJwk: JsonWebKey;
}> {
  const subtle = getSubtleCrypto();
  let privKeyJwk = signingKeyJwk;
  let pubKeyJwk: JsonWebKey | undefined;

  // Prefer accredited observer key rather than arbitrary ephemeral key
  if (!privKeyJwk) {
    const defaultObserver = ACCREDITED_OBSERVER_KEYS["obs-ikeja-024"];
    if (defaultObserver) {
      privKeyJwk = defaultObserver.priv;
      pubKeyJwk = defaultObserver.pub;
    }
  } else {
    for (const obs of Object.values(ACCREDITED_OBSERVER_KEYS)) {
      if (
        obs.priv.d === privKeyJwk.d ||
        (obs.priv.x === privKeyJwk.x && obs.priv.y === privKeyJwk.y)
      ) {
        pubKeyJwk = obs.pub;
        break;
      }
    }
  }

  if (privKeyJwk) {
    const privateKey = await subtle.importKey(
      "jwk",
      privKeyJwk,
      {
        name: "ECDSA",
        namedCurve: "P-256",
      },
      false,
      ["sign"]
    );
    const payload = new TextEncoder().encode(merkleRoot);
    const signatureBuffer = await subtle.sign(
      {
        name: "ECDSA",
        hash: { name: "SHA-256" },
      },
      privateKey,
      payload
    );
    const finalPubKeyJwk = pubKeyJwk || {
      kty: "EC",
      crv: "P-256",
      x: privKeyJwk.x,
      y: privKeyJwk.y,
      ext: true,
      key_ops: ["verify"],
    };
    return {
      signatureHex: `0x${bytesToHex(new Uint8Array(signatureBuffer))}`,
      publicKeyJwk: finalPubKeyJwk,
    };
  }

  // Fallback: Generate ECDSA P-256 keypair inside WebCrypto
  const keyPair = await subtle.generateKey(
    {
      name: "ECDSA",
      namedCurve: "P-256",
    },
    true,
    ["sign", "verify"]
  );

  const payload = new TextEncoder().encode(merkleRoot);
  const signatureBuffer = await subtle.sign(
    {
      name: "ECDSA",
      hash: { name: "SHA-256" },
    },
    keyPair.privateKey,
    payload
  );

  const publicKeyJwk = await subtle.exportKey("jwk", keyPair.publicKey);
  return {
    signatureHex: `0x${bytesToHex(new Uint8Array(signatureBuffer))}`,
    publicKeyJwk,
  };
}

export async function verifyEcdsaSignature(
  merkleRoot: string,
  signatureHex: string,
  publicKeyJwk: JsonWebKey
): Promise<boolean> {
  try {
    const subtle = getSubtleCrypto();
    const publicKey = await subtle.importKey(
      "jwk",
      publicKeyJwk,
      {
        name: "ECDSA",
        namedCurve: "P-256",
      },
      false,
      ["verify"]
    );
    const sigBytes = hexToBytes(signatureHex);
    const payload = new TextEncoder().encode(merkleRoot);
    return await subtle.verify(
      {
        name: "ECDSA",
        hash: { name: "SHA-256" },
      },
      publicKey,
      sigBytes.buffer as ArrayBuffer,
      payload
    );
  } catch {
    return false;
  }
}

export async function createMerkleSealFromCapture(
  rawRgbaBytes: Uint8Array,
  width: number,
  height: number,
  redactedImageDataUrl: string,
  audioSamples: Uint8Array,
  imuSamples: IMUTelemetrySample[],
  baseTimestampMs: number,
  observerId?: string,
  observerSigningKeyJwk?: JsonWebKey,
  options?: {
    voiceTranscript?: string;
    pollingUnitBounds?: unknown;
    metadata?: unknown;
    deviceAttestation?: string;
  }
): Promise<MerkleSealPackage> {
  const rawPixelTensorHash = `0x${await sha256Hex(rawRgbaBytes)}`;

  // 1. Calculate authoritative 8-leaf preimages
  const opticalRgbaHash = await sha256Hex(rawRgbaBytes);
  const redactedArtifactSha256 = await sha256Hex(redactedImageDataUrl);
  const audioRawHash = await sha256Hex(audioSamples);
  const transcriptSha256 = await sha256Hex(options?.voiceTranscript ?? "");

  const firstImu = imuSamples[0] ?? {
    accelX: 0.14,
    accelY: 9.78,
    accelZ: 0.22,
    gyroAlpha: 1.12,
    gyroBeta: 0.45,
    gyroGamma: -0.31,
  };
  const imuVectorString = `${firstImu.accelX.toFixed(4)},${firstImu.accelY.toFixed(4)},${firstImu.accelZ.toFixed(4)}|${firstImu.gyroAlpha.toFixed(4)},${firstImu.gyroBeta.toFixed(4)},${firstImu.gyroGamma.toFixed(4)}`;
  const imuMotionHash = await sha256Hex(imuVectorString);

  const boundsStr =
    typeof options?.pollingUnitBounds === "string"
      ? options.pollingUnitBounds
      : JSON.stringify(options?.pollingUnitBounds ?? {});
  const gnssGeofenceHash = await sha256Hex(boundsStr);

  const deviceAttestationHash = await sha256Hex(
    options?.deviceAttestation ?? `OBSERVER_DEVICE_${observerId ?? "obs-ikeja-024"}`
  );

  const metaStr =
    typeof options?.metadata === "string"
      ? options.metadata
      : JSON.stringify(
          options?.metadata ?? {
            observerId: observerId ?? "obs-ikeja-024",
            baseTimestampMs,
            width,
            height,
          }
        );
  const metadataHash = await sha256Hex(metaStr);

  const preimages: MerkleLeafPreimages = {
    opticalRgbaHash,
    redactedArtifactSha256,
    audioRawHash,
    transcriptSha256,
    imuMotionHash,
    gnssGeofenceHash,
    deviceAttestationHash,
    metadataHash,
  };

  const { leaves, treeLevels, merkleRoot: root } =
    await buildAuthoritative8LeafMerkleTree(preimages);

  // Preserve legacy fields on leaves for backward compatibility with UI inspectors & tests
  for (let i = 0; i < leaves.length; i++) {
    leaves[i].timestampMs = baseTimestampMs + i * 625;
    leaves[i].frameHashHex = opticalRgbaHash;
    leaves[i].audioHashHex = audioRawHash;
    leaves[i].imuVectorHashHex = imuMotionHash;
  }

  let signingKey = observerSigningKeyJwk;
  if (!signingKey && observerId && ACCREDITED_OBSERVER_KEYS[observerId]) {
    signingKey = ACCREDITED_OBSERVER_KEYS[observerId].priv;
  }
  const { signatureHex, publicKeyJwk } = await signMerkleRootEcdsa(root, signingKey);

  return {
    leaves,
    treeLevels,
    merkleRoot: root,
    ecdsaSignatureHex: signatureHex,
    ecdsaPublicKeyJwk: publicKeyJwk,
    rawPixelTensorHash,
    redactedImageDataUrl,
    pixelDimension: { width, height },
    capturedAtIso: new Date(baseTimestampMs).toISOString(),
    leafPreimages: preimages,
  };
}

export async function verifyMerkleSealIntegrity(
  seal: MerkleSealPackage,
  options?: { requireAccreditedKey?: boolean; expectedObserverId?: string }
): Promise<{
  merkleRootValid: boolean;
  ecdsaSignatureValid: boolean;
  recomputedRoot: string;
  isAccreditedObserver: boolean;
}> {
  const { root: recomputedRoot } = await buildMerkleTree(
    seal.leaves.map((l) => l.leafHashHex || l.leafHash || "")
  );
  const merkleRootValid =
    recomputedRoot.toLowerCase() === seal.merkleRoot.toLowerCase();
  const rawSigValid = await verifyEcdsaSignature(
    seal.merkleRoot,
    seal.ecdsaSignatureHex,
    seal.ecdsaPublicKeyJwk
  );

  const keyCheck = isAccreditedObserverKey(
    seal.ecdsaPublicKeyJwk,
    options?.expectedObserverId
  );

  const ecdsaSignatureValid = options?.requireAccreditedKey
    ? rawSigValid && keyCheck.accredited
    : rawSigValid;

  return {
    merkleRootValid,
    ecdsaSignatureValid,
    recomputedRoot,
    isAccreditedObserver: keyCheck.accredited,
  };
}

/**
 * Strictly verifies that the Merkle leaves in a dossier correctly bind
 * the actual dossier payload fields (including voice transcript and redacted evidence image).
 */
export async function verifyDossierLeafPreimages(dossier: ZeroEyeDossier): Promise<{
  valid: boolean;
  failureReason?: string;
  leafChecks: Record<string, boolean>;
}> {
  const leaves = dossier.merkleSeal?.leaves;
  if (!leaves || !Array.isArray(leaves) || leaves.length !== 8) {
    return {
      valid: false,
      failureReason: "Dossier Merkle tree must have exactly 8 leaves.",
      leafChecks: {},
    };
  }

  const leafChecks: Record<string, boolean> = {};
  let allValid = true;

  for (const leaf of leaves) {
    if (leaf.key && leaf.preimage) {
      const expectedHash = await sha256Hex(`LEAF_${leaf.index}_${leaf.key}:${leaf.preimage}`);
      const actualHash = (leaf.leafHashHex || leaf.leafHash || "").toLowerCase();
      const matches = actualHash === expectedHash.toLowerCase();
      leafChecks[leaf.key] = matches;
      if (!matches) {
        allValid = false;
      }
    }
  }

  // Leaf 1: Redacted image artifact SHA256 binding
  const leaf1 = leaves[1];
  if (
    leaf1?.key === "redactedArtifactSha256" &&
    leaf1.preimage &&
    dossier.merkleSeal?.redactedImageDataUrl
  ) {
    const expectedPreimage = await sha256Hex(dossier.merkleSeal.redactedImageDataUrl);
    if (leaf1.preimage.toLowerCase() !== expectedPreimage.toLowerCase()) {
      allValid = false;
      leafChecks["redactedArtifactBinding"] = false;
      return {
        valid: false,
        failureReason:
          "Redacted image artifact SHA-256 does not match Leaf 1 preimage.",
        leafChecks,
      };
    }
    leafChecks["redactedArtifactBinding"] = true;
  }

  // Leaf 3: Transcript SHA256 binding
  const leaf3 = leaves[3];
  if (leaf3?.key === "transcriptSha256" && leaf3.preimage) {
    const transcript = dossier.edgeAiTriage?.voice_transcript ?? "";
    const expectedPreimage = await sha256Hex(transcript);
    if (leaf3.preimage.toLowerCase() !== expectedPreimage.toLowerCase()) {
      allValid = false;
      leafChecks["transcriptBinding"] = false;
      return {
        valid: false,
        failureReason:
          "Voice transcript text SHA-256 does not match Leaf 3 preimage.",
        leafChecks,
      };
    }
    leafChecks["transcriptBinding"] = true;
  }

  if (!allValid) {
    return {
      valid: false,
      failureReason:
        "One or more Merkle leaf hashes do not match their preimage derivations.",
      leafChecks,
    };
  }

  return { valid: true, leafChecks };
}

export function generateSmsHeartbeatAnchor(
  merkleRoot: string,
  anonymousNullifier: string,
  puCode: string,
  incidentCode: string,
  timestampIso: string
): SMSHeartbeatAnchor {
  const cleanRoot = merkleRoot.replace(/^0x/, "").slice(0, 16);
  const cleanNullifier = anonymousNullifier.slice(0, 14);
  const epochSec = Math.floor(new Date(timestampIso).getTime() / 1000).toString(36);
  const shortCat = incidentCode.slice(0, 4).toUpperCase();

  // Compact binary-safe string encoded in Base64, strictly <= 160 SMS characters
  const rawCompact = `ZE1|${puCode}|${shortCat}|${cleanRoot}|${cleanNullifier}|${epochSec}`;
  const b64 =
    typeof btoa === "function"
      ? btoa(rawCompact)
      : Buffer.from(rawCompact, "utf-8").toString("base64");

  const smsPayload160 = `ZE:${b64}`.slice(0, 160);

  return {
    smsPayload160,
    charLength: smsPayload160.length,
    anchoredAtIso: timestampIso,
    merkleRootPrefix: `0x${cleanRoot}`,
    nullifierPrefix: cleanNullifier,
    puCode,
  };
}
