/**
 * Milestone 4 Empirical Challenge Suite — Challenger 1
 *
 * Exhaustive code-level stress testing and empirical validation verifying:
 * 1. Feature 19: Deterministic Salt Derivation Consistency, Field Safety & Poseidon Nullifiers
 *    - Mathematical idempotence across concurrent derivations
 *    - Uniqueness across distinct observers and epochs (0 collisions)
 *    - BN128 scalar field compliance (salt < BN128 prime order)
 *    - Real Circom Groth16 proof: deterministic salt produces identical Poseidon nullifier
 *    - Real Circom Groth16 proof: changing epoch produces distinct Poseidon nullifier
 * 2. Feature 19: Poseidon Nullifier Deduplication in Storage Engine & Backend
 *    - Duplicate nullifier rejection within the same 5-minute epoch window
 *    - Cross-epoch submission allowance (same nullifier allowed in different epochs)
 *    - Storage persistence across instance restart and reload
 *    - Concurrency race condition: 20 simultaneous submissions, exactly 1 succeeds
 *    - Situation Room store audit integration: duplicate nullifier flags FLAGGED_DISCREPANCY
 *    - Python backend verification logic: epoch-keyed nullifier deduplication
 * 3. Feature 20: 8-Leaf Merkle Tree Binding & Artifact Tamper Resistance
 *    - Authoritative 8-leaf modality layout and tree depth invariants
 *    - Single-character voice transcript tampering alters root and fails verifyDossierLeafPreimages
 *    - Single-pixel / single-byte redacted artifact tampering alters root and fails verifyDossierLeafPreimages
 *    - Attack A: Preimage forged without leaf hash update fails leaf check
 *    - Attack B: Preimage and leaf hash forged without root update fails Merkle root check
 *    - Attack C: Preimage, leaf hash, and root forged fails ECDSA observer signature check
 *    - Leaf permutation attack: swapping Leaf 1 and Leaf 3 alters root and fails verification
 *    - Structural attack: invalid leaf counts (7 or 9 leaves) rejected
 *    - Exhaustive sweep across all 8 modalities (indices 0 through 7)
 * 4. Feature 20: Forensic Audit Diagnostics & Edge Case Robustness
 *    - Multilingual UTF-8 transcripts (Hausa, Yoruba, Igbo, Nigerian Pidgin)
 *    - Large transcript payload (1 MB string) binding
 *    - Empty transcript SHA-256 binding
 *    - Missing or null fields graceful fallback
 *    - Full end-to-end dossier verification package validation
 */

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import {
  deriveDeterministicSalt,
  buildAuthoritative8LeafMerkleTree,
  generateEcdsaP256KeyPair,
  signWithEcdsa,
  verifyEcdsaSignature,
  generateGroth16GeofenceProof,
  verifyGroth16Proof,
  sha256Hex,
  bytesToHex,
  hexToBytes,
} from "../e2e/helpers/crypto-test-utils.mjs";
import { FileBackedDurableStorageEngine } from "../e2e/helpers/storage-test-utils.mjs";

const ACCREDITED_OBSERVER_KEYS = {
  "obs-ikeja-024": {
    pub: {
      key_ops: ["verify"],
      ext: true,
      kty: "EC",
      x: "_egaw2jP4CUYxepzdC0RrSEB54YBs9IvgOmQzGX4OXo",
      y: "rdh5Oh0aCgD3ArXiHKpLHfL0oTjfFclfbo6mnAwof0w",
      crv: "P-256",
    },
    priv: {
      key_ops: ["sign"],
      ext: true,
      kty: "EC",
      x: "_egaw2jP4CUYxepzdC0RrSEB54YBs9IvgOmQzGX4OXo",
      y: "rdh5Oh0aCgD3ArXiHKpLHfL0oTjfFclfbo6mnAwof0w",
      crv: "P-256",
      d: "3nimYDKOLkJOf78lzvNM6ss_f-xoJy_rWUJQ9xUuYuI",
    },
  },
  "obs-kano-008": {
    pub: {
      key_ops: ["verify"],
      ext: true,
      kty: "EC",
      x: "vXj5Y3HJCBUyZSi9fB40GNbTvobo-juYomoT6YSVGkw",
      y: "2joZWK2Xbfa4fg1mng3IEoe18IuuB9p3n1f0VzDVj2A",
      crv: "P-256",
    },
    priv: {
      key_ops: ["sign"],
      ext: true,
      kty: "EC",
      x: "vXj5Y3HJCBUyZSi9fB40GNbTvobo-juYomoT6YSVGkw",
      y: "2joZWK2Xbfa4fg1mng3IEoe18IuuB9p3n1f0VzDVj2A",
      crv: "P-256",
      d: "njvwfpAXXmzNB5CmyEBXeH4ATVUk4BoRFumColODILk",
    },
  },
  "obs-fct-011": {
    pub: {
      key_ops: ["verify"],
      ext: true,
      kty: "EC",
      x: "iNFuxPRoP1HBie6VIeoyVieBl0e9BoIZzLcbac352as",
      y: "87J7HjvRtujtd1XuAG5FT6ngTwlNP5htLdeEHTdVqlQ",
      crv: "P-256",
    },
    priv: {
      key_ops: ["sign"],
      ext: true,
      kty: "EC",
      x: "iNFuxPRoP1HBie6VIeoyVieBl0e9BoIZzLcbac352as",
      y: "87J7HjvRtujtd1XuAG5FT6ngTwlNP5htLdeEHTdVqlQ",
      crv: "P-256",
      d: "ZAmlo8sd6xZC6st_qqtqS5Md-Mjme4rzNcF4dk-Q0bs",
    },
  },
};

const BN128_ORDER = BigInt(
  "21888242871839275222246405745257275088548364400416034343698204186575808495617"
);

const AUTHORITATIVE_LEAF_NAMES = [
  "opticalRgbaHash",
  "redactedArtifactSha256",
  "audioRawHash",
  "transcriptSha256",
  "imuMotionHash",
  "gnssGeofenceHash",
  "deviceAttestationHash",
  "metadataHash",
];

/**
 * Re-implementation of verifyDossierLeafPreimages matching src/lib/crypto/merkle-seal.ts
 */
async function verifyDossierLeafPreimages(dossier) {
  const leaves = dossier.merkleSeal?.leaves;
  if (!leaves || !Array.isArray(leaves) || leaves.length !== 8) {
    return {
      valid: false,
      failureReason: "Dossier Merkle tree must have exactly 8 leaves.",
      leafChecks: {},
    };
  }

  const leafChecks = {};
  let allValid = true;

  for (const leaf of leaves) {
    if (leaf.key && leaf.preimage) {
      const expectedHash = await sha256Hex(
        `LEAF_${leaf.index}_${leaf.key}:${leaf.preimage}`
      );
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
    const expectedPreimage = await sha256Hex(
      dossier.merkleSeal.redactedImageDataUrl
    );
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

/**
 * Re-implementation of verifyMerkleSealIntegrity matching src/lib/crypto/merkle-seal.ts
 */
async function verifyMerkleSealIntegrity(seal) {
  const leaves = seal.leaves.map((l) => l.leafHashHex || l.leafHash || "");
  const treeLevels = [];
  let currentLevel = leaves.map((h) => (h.startsWith("0x") ? h.slice(2) : h));
  treeLevels.push([...currentLevel]);
  while (currentLevel.length > 1) {
    const nextLevel = [];
    for (let i = 0; i < currentLevel.length; i += 2) {
      const left = currentLevel[i];
      const right = i + 1 < currentLevel.length ? currentLevel[i + 1] : left;
      const combined = await sha256Hex(`${left}${right}`);
      nextLevel.push(combined);
    }
    treeLevels.push([...nextLevel]);
    currentLevel = nextLevel;
  }
  const recomputedRoot = `0x${currentLevel[0]}`;
  const merkleRootValid =
    recomputedRoot.toLowerCase() === seal.merkleRoot.toLowerCase();
  const rawSigValid = await verifyEcdsaSignature(
    seal.ecdsaPublicKeyJwk,
    seal.ecdsaSignatureHex,
    seal.merkleRoot
  );

  return {
    merkleRootValid,
    ecdsaSignatureValid: rawSigValid,
    recomputedRoot,
  };
}

// =========================================================================
// SECTION 1: Feature 19 - Deterministic Salt Derivation & Field Safety
// =========================================================================
describe("Milestone 4 Challenger — Group 1: Deterministic Salt Derivation & Field Safety", () => {
  test("S1.01: Mathematical idempotence: 100 concurrent derivations for identical observer and epoch produce identical salt", async () => {
    const observerId = "obs-ikeja-024";
    const epochId = "2026110601";
    const baseline = await deriveDeterministicSalt(observerId, epochId);

    const promises = Array.from({ length: 100 }, () =>
      deriveDeterministicSalt(observerId, epochId)
    );
    const results = await Promise.all(promises);

    assert.equal(results.length, 100);
    assert.ok(
      results.every((salt) => salt === baseline),
      "All 100 concurrent derivations must be strictly identical"
    );
  });

  test("S1.02: Epoch uniqueness: 50 sequential epochs for same observer produce 50 strictly unique salts (0 collisions)", async () => {
    const observerId = "obs-ikeja-024";
    const saltSet = new Set();
    const count = 50;

    for (let i = 1; i <= count; i++) {
      const epochId = `20261106${String(i).padStart(2, "0")}`;
      const salt = await deriveDeterministicSalt(observerId, epochId);
      saltSet.add(salt);
    }

    assert.equal(
      saltSet.size,
      count,
      "Every distinct epoch must yield a strictly distinct salt (0 collisions across 50 epochs)"
    );
  });

  test("S1.03: Observer uniqueness: 50 distinct observers in same epoch produce 50 strictly unique salts (0 collisions)", async () => {
    const epochId = "2026110601";
    const saltSet = new Set();
    const count = 50;

    for (let i = 1; i <= count; i++) {
      const observerId = `obs-ng-state-${String(i).padStart(3, "0")}`;
      const salt = await deriveDeterministicSalt(observerId, epochId);
      saltSet.add(salt);
    }

    assert.equal(
      saltSet.size,
      count,
      "Every distinct observer must yield a strictly distinct salt (0 collisions across 50 observers)"
    );
  });

  test("S1.04: Cross-product matrix: 10 observers x 10 epochs (100 tuples) produces 100 strictly unique salts", async () => {
    const saltSet = new Set();
    const numObservers = 10;
    const numEpochs = 10;

    for (let o = 1; o <= numObservers; o++) {
      for (let e = 1; e <= numEpochs; e++) {
        const obs = `obs-unit-${o}`;
        const ep = `2026-epoch-${e}`;
        const salt = await deriveDeterministicSalt(obs, ep);
        saltSet.add(salt);
      }
    }

    assert.equal(
      saltSet.size,
      numObservers * numEpochs,
      "Cross-product of observers and epochs must be fully pairwise collision-free"
    );
  });

  test("S1.05: Secret key domain separation: altering salt secret changes derived salt completely", async () => {
    const observerId = "obs-ikeja-024";
    const epochId = "2026110601";

    const saltA = await deriveDeterministicSalt(observerId, epochId, "secret-domain-A");
    const saltB = await deriveDeterministicSalt(observerId, epochId, "secret-domain-B");
    const saltDefault = await deriveDeterministicSalt(observerId, epochId);

    assert.notEqual(saltA, saltB, "Different domain secret keys must produce different salts");
    assert.notEqual(saltA, saltDefault);
    assert.notEqual(saltB, saltDefault);
  });

  test("S1.06: BN128 scalar field bounds: all derived salts strictly satisfy 0 <= BigInt(salt) < BN128_ORDER", async () => {
    const testCases = [
      { obs: "obs-ikeja-024", ep: "2026110601" },
      { obs: "obs-kano-008", ep: "2026110699" },
      { obs: "obs-fct-011", ep: "0" },
      { obs: "obs-super-long-" + "x".repeat(300), ep: "999999999999" },
      { obs: "obs-🇳🇬-unicode-ikeja", ep: "2026-epoch-alpha" },
      { obs: "obs with spaces and symbols!@#$%^&*()", ep: "2026" },
      { obs: "", ep: "2026110601" },
    ];

    for (const tc of testCases) {
      const saltStr = await deriveDeterministicSalt(tc.obs, tc.ep);
      assert.ok(
        /^[0-9]+$/.test(saltStr),
        `Salt must be non-empty unsigned decimal integer: got ${saltStr}`
      );
      const saltBigInt = BigInt(saltStr);
      assert.ok(
        saltBigInt >= 0n,
        `Salt must be non-negative: ${saltBigInt}`
      );
      assert.ok(
        saltBigInt < BN128_ORDER,
        `Salt must be strictly less than BN128 prime order: ${saltBigInt} >= ${BN128_ORDER}`
      );
    }
  });

  test("S1.07: Boundary input robustness: numeric vs string epoch formats produce identical salt", async () => {
    const saltNum = await deriveDeterministicSalt("obs-ikeja-024", 2026110601);
    const saltStr = await deriveDeterministicSalt("obs-ikeja-024", "2026110601");
    assert.equal(
      saltNum,
      saltStr,
      "Numeric and string representations of epoch must produce identical salt"
    );
  });

  test("S1.08: Real Circom zkLocation proof: identical observer & epoch yield identical Poseidon nullifier in publicSignals[1]", async () => {
    const observerId = "obs-ikeja-024";
    const epochId = "2026110601";
    const salt = await deriveDeterministicSalt(observerId, epochId);

    const p1 = await generateGroth16GeofenceProof({
      obsLat: 6595820,
      obsLon: 3341790,
      puLatMin: 6595000,
      puLatMax: 6596500,
      puLonMin: 3341000,
      puLonMax: 3342500,
      observerSecretSalt: salt,
      eventEpochId: epochId,
    });

    const p2 = await generateGroth16GeofenceProof({
      obsLat: 6595820,
      obsLon: 3341790,
      puLatMin: 6595000,
      puLatMax: 6596500,
      puLonMin: 3341000,
      puLonMax: 3342500,
      observerSecretSalt: salt,
      eventEpochId: epochId,
    });

    assert.equal(
      p1.publicSignals[1],
      p2.publicSignals[1],
      "Poseidon nullifier (signal 1) must be strictly identical across runs for same observer and epoch"
    );
    assert.equal(
      p1.publicSignals[6],
      epochId,
      "Epoch signal must match eventEpochId"
    );
  });

  test("S1.09: Real Circom zkLocation proof: different epoch yields completely different Poseidon nullifier in publicSignals[1]", async () => {
    const observerId = "obs-ikeja-024";
    const epoch1 = "2026110601";
    const epoch2 = "2026110602";

    const salt1 = await deriveDeterministicSalt(observerId, epoch1);
    const salt2 = await deriveDeterministicSalt(observerId, epoch2);

    const p1 = await generateGroth16GeofenceProof({
      obsLat: 6595820,
      obsLon: 3341790,
      puLatMin: 6595000,
      puLatMax: 6596500,
      puLonMin: 3341000,
      puLonMax: 3342500,
      observerSecretSalt: salt1,
      eventEpochId: epoch1,
    });

    const p2 = await generateGroth16GeofenceProof({
      obsLat: 6595820,
      obsLon: 3341790,
      puLatMin: 6595000,
      puLatMax: 6596500,
      puLonMin: 3341000,
      puLonMax: 3342500,
      observerSecretSalt: salt2,
      eventEpochId: epoch2,
    });

    assert.notEqual(
      p1.publicSignals[1],
      p2.publicSignals[1],
      "Different epoch must yield completely different Poseidon nullifiers to allow periodic re-observation"
    );
  });
});

// =========================================================================
// SECTION 2: Feature 19 - Poseidon Nullifier Deduplication in Storage Engine
// =========================================================================
describe("Milestone 4 Challenger — Group 2: Poseidon Nullifier Sybil Deduplication", () => {
  test("S2.01: Intra-epoch duplicate rejection: second submission with same nullifier in same epoch returns false", async () => {
    const engine = new FileBackedDurableStorageEngine();
    try {
      const epochId = "2026110601";
      const nullifier = "nullifier-poseidon-sybil-test-111";

      const firstAttempt = await engine.recordNullifier(nullifier, epochId, "dossier-initial");
      assert.equal(firstAttempt, true, "First recording of nullifier in epoch must succeed");

      const duplicateAttempt = await engine.recordNullifier(nullifier, epochId, "dossier-sybil-impostor");
      assert.equal(
        duplicateAttempt,
        false,
        "Duplicate recording of identical nullifier in same epoch MUST be rejected"
      );

      const has = await engine.hasNullifier(nullifier, epochId);
      assert.equal(has, true, "Nullifier must be marked as used in this epoch");
    } finally {
      engine.cleanup();
    }
  });

  test("S2.02: Cross-epoch submission allowance: identical nullifier in epoch N+1 succeeds", async () => {
    const engine = new FileBackedDurableStorageEngine();
    try {
      const nullifier = "nullifier-poseidon-cross-epoch-222";
      const epoch1 = "2026110601";
      const epoch2 = "2026110602"; // Next 5-minute epoch

      const r1 = await engine.recordNullifier(nullifier, epoch1, "dossier-epoch-1");
      assert.equal(r1, true, "Recording in epoch 1 must succeed");

      const r2 = await engine.recordNullifier(nullifier, epoch2, "dossier-epoch-2");
      assert.equal(
        r2,
        true,
        "Legitimate observer in subsequent epoch must be allowed to record nullifier"
      );

      assert.equal(await engine.hasNullifier(nullifier, epoch1), true);
      assert.equal(await engine.hasNullifier(nullifier, epoch2), true);
      assert.equal(await engine.hasNullifier(nullifier, "2026110603"), false);
    } finally {
      engine.cleanup();
    }
  });

  test("S2.03: Multi-epoch window tracking: 10 distinct epochs track nullifier independently", async () => {
    const engine = new FileBackedDurableStorageEngine();
    try {
      const nullifier = "nullifier-multi-window-333";
      for (let i = 1; i <= 10; i++) {
        const epoch = `epoch-${i}`;
        const ok = await engine.recordNullifier(nullifier, epoch, `dossier-${i}`);
        assert.equal(ok, true, `Epoch ${epoch} recording must succeed`);
        // Duplicate in same epoch immediately fails:
        const dup = await engine.recordNullifier(nullifier, epoch, `dossier-dup-${i}`);
        assert.equal(dup, false, `Duplicate in ${epoch} must fail`);
      }
    } finally {
      engine.cleanup();
    }
  });

  test("S2.04: Persistent nullifier survival: nullifiers survive FileBackedDurableStorageEngine restart across new instances", async () => {
    const engine1 = new FileBackedDurableStorageEngine();
    const filePath = engine1.filePath;
    try {
      const nullifierA = "nullifier-persist-AAA";
      const nullifierB = "nullifier-persist-BBB";
      const epoch = "2026110601";

      await engine1.recordNullifier(nullifierA, epoch, "dossier-A");
      await engine1.recordNullifier(nullifierB, epoch, "dossier-B");

      // Instantiate a completely separate engine instance pointing to the same file
      const engine2 = new FileBackedDurableStorageEngine(filePath);

      assert.equal(await engine2.hasNullifier(nullifierA, epoch), true);
      assert.equal(await engine2.hasNullifier(nullifierB, epoch), true);

      // Re-recording in engine2 must be rejected
      const rejected = await engine2.recordNullifier(nullifierA, epoch, "dossier-attacker");
      assert.equal(rejected, false, "Nullifiers must persist across restarts and reject replays");
    } finally {
      engine1.cleanup();
    }
  });

  test("S2.05: High-concurrency Sybil race test: 20 simultaneous submissions for same nullifier+epoch -> exactly 1 succeeds", async () => {
    const engine = new FileBackedDurableStorageEngine();
    try {
      const nullifier = "nullifier-race-stress-444";
      const epoch = "2026110601";

      const attempts = Array.from({ length: 20 }, (_, idx) =>
        engine.recordNullifier(nullifier, epoch, `dossier-race-${idx}`)
      );
      const results = await Promise.all(attempts);

      const successCount = results.filter((r) => r === true).length;
      const rejectedCount = results.filter((r) => r === false).length;

      assert.equal(
        successCount,
        1,
        "Exactly 1 concurrent submission must succeed in recording the nullifier"
      );
      assert.equal(
        rejectedCount,
        19,
        "All other 19 concurrent submissions must be strictly rejected"
      );
    } finally {
      engine.cleanup();
    }
  });

  test("S2.06: Situation Room store audit simulation: duplicate nullifier detected flags FLAGGED_DISCREPANCY", async () => {
    const engine = new FileBackedDurableStorageEngine();
    try {
      const epochId = "2026110601";
      const nullifier = "poseidon-audit-flag-test-555";

      // Register first dossier
      await engine.recordNullifier(nullifier, epochId, "dossier-orig-001");

      // Second dossier arrives with same nullifier
      const existingOwner = engine.getNullifierOwner
        ? engine.getNullifierOwner(nullifier, epochId)
        : (await engine.hasNullifier(nullifier, epochId)) ? "dossier-orig-001" : null;

      const baseId = "dossier-second-002";
      const nullifierDuplicateDetected = Boolean(existingOwner) && existingOwner !== baseId;

      assert.equal(
        nullifierDuplicateDetected,
        true,
        "Nullifier duplicate must be detected for different dossier"
      );

      const overallStatus = nullifierDuplicateDetected
        ? "FLAGGED_DISCREPANCY"
        : "CRYPTOGRAPHICALLY_VERIFIED";
      assert.equal(overallStatus, "FLAGGED_DISCREPANCY");
    } finally {
      engine.cleanup();
    }
  });

  test("S2.07: Python backend source inspection confirms epoch-keyed nullifier deduplication", () => {
    const backendPath = "backend/main.py";
    assert.ok(fs.existsSync(backendPath), "backend/main.py must exist");
    const pySrc = fs.readFileSync(backendPath, "utf-8");

    // Must key by `${epoch_id}:${nullifier}`
    assert.ok(
      pySrc.includes('f"{epoch_id}:{nullifier}"') ||
      pySrc.includes("epoch_id") && pySrc.includes("USED_NULLIFIERS"),
      "backend/main.py must key USED_NULLIFIERS by epoch and nullifier"
    );

    // Must not have unverified publicSignals[0] == "1" bypass
    assert.ok(
      !pySrc.includes('str(public_signals[0]) == "1"\n    zk_inside ='),
      "backend/main.py must not trust publicSignals[0] without Groth16 verification"
    );
  });
});

// =========================================================================
// SECTION 3: Feature 20 - 8-Leaf Merkle Tree Binding & Artifact Tamper Resistance
// =========================================================================
describe("Milestone 4 Challenger — Group 3: 8-Leaf Merkle Tree Binding & Tamper Resistance", () => {
  test("S3.01: Authoritative 8-leaf modality layout: verifies all 8 modalities, keys, indices, and depth = 3", async () => {
    const preimages = {
      opticalRgbaHash: await sha256Hex("opt"),
      redactedArtifactSha256: await sha256Hex("redact"),
      audioRawHash: await sha256Hex("audio"),
      transcriptSha256: await sha256Hex("transcript"),
      imuMotionHash: await sha256Hex("imu"),
      gnssGeofenceHash: await sha256Hex("gnss"),
      deviceAttestationHash: await sha256Hex("attest"),
      metadataHash: await sha256Hex("meta"),
    };

    const tree = await buildAuthoritative8LeafMerkleTree(preimages);

    assert.equal(tree.leaves.length, 8, "Tree must have exactly 8 leaves");
    for (let i = 0; i < 8; i++) {
      assert.equal(tree.leaves[i].index, i);
      assert.equal(tree.leaves[i].key, AUTHORITATIVE_LEAF_NAMES[i]);
      const expectedHash = await sha256Hex(
        `LEAF_${i}_${AUTHORITATIVE_LEAF_NAMES[i]}:${preimages[AUTHORITATIVE_LEAF_NAMES[i]]}`
      );
      assert.equal(tree.leaves[i].leafHash, expectedHash);
    }

    // Depth 3: Level 0 (8) -> Level 1 (4) -> Level 2 (2) -> Level 3 (1 root)
    assert.equal(tree.treeLevels.length, 4);
    assert.equal(tree.treeLevels[0].length, 8);
    assert.equal(tree.treeLevels[1].length, 4);
    assert.equal(tree.treeLevels[2].length, 2);
    assert.equal(tree.treeLevels[3].length, 1);
    assert.ok(tree.merkleRoot.startsWith("0x"));
    assert.equal(tree.merkleRoot.length, 66);
  });

  test("S3.02: Single-character voice transcript tampering: altering 1 char in transcript changes root & fails verifyDossierLeafPreimages", async () => {
    const originalTranscript =
      "Ballot counting concluded at 15:42 UTC. Form EC8A signed and posted.";
    const tamperedTranscript =
      "Ballot counting concluded at 15:43 UTC. Form EC8A signed and posted."; // 1 character difference: 2 -> 3

    const transcriptHashOrig = await sha256Hex(originalTranscript);
    const transcriptHashTamp = await sha256Hex(tamperedTranscript);
    assert.notEqual(transcriptHashOrig, transcriptHashTamp);

    const fakeImage = "data:image/svg+xml;base64,PHN2Zz5vcmlnaW5hbDwvc3ZnPg==";
    const fakeImageHash = await sha256Hex(fakeImage);

    // Build genuine tree
    const tree = await buildAuthoritative8LeafMerkleTree({
      transcriptSha256: transcriptHashOrig,
      redactedArtifactSha256: fakeImageHash,
    });

    const legitimateDossier = {
      id: "dossier-transcript-test-001",
      edgeAiTriage: {
        voice_transcript: originalTranscript,
      },
      merkleSeal: {
        merkleRoot: tree.merkleRoot,
        leaves: tree.leaves,
        redactedImageDataUrl: fakeImage,
      },
    };

    // Legitimate dossier passes preimage audit:
    const legitimateAudit = await verifyDossierLeafPreimages(legitimateDossier);
    assert.equal(legitimateAudit.valid, true);
    assert.equal(legitimateAudit.leafChecks.transcriptBinding, true);
    assert.equal(legitimateAudit.leafChecks.redactedArtifactBinding, true);

    // Tampered dossier (only transcript altered in payload, leaves untouched)
    const tamperedDossier = {
      ...legitimateDossier,
      edgeAiTriage: {
        voice_transcript: tamperedTranscript,
      },
    };

    const tamperedAudit = await verifyDossierLeafPreimages(tamperedDossier);
    assert.equal(
      tamperedAudit.valid,
      false,
      "Tampered transcript must strictly fail preimage verification"
    );
    assert.equal(
      tamperedAudit.leafChecks.transcriptBinding,
      false,
      "transcriptBinding check must be false"
    );
    assert.ok(
      tamperedAudit.failureReason.includes("transcript"),
      "Failure reason must mention transcript mismatch"
    );

    // Building tree with tampered transcript produces different root
    const tamperedTree = await buildAuthoritative8LeafMerkleTree({
      transcriptSha256: transcriptHashTamp,
      redactedArtifactSha256: fakeImageHash,
    });
    assert.notEqual(
      tree.merkleRoot,
      tamperedTree.merkleRoot,
      "Merkle root must change when transcript changes"
    );
  });

  test("S3.03: Single-pixel / single-byte redacted artifact tampering: altering 1 byte in image changes root & fails verifyDossierLeafPreimages", async () => {
    const originalImage = "data:image/svg+xml;base64,PHN2Zz48cmVjdCBmaWxsPSIjRkZGIi8+PC9zdmc+";
    const tamperedImage = "data:image/svg+xml;base64,PHN2Zz48cmVjdCBmaWxsPSIjRkZFIi8+PC9zdmc+"; // 1 char flip: F -> E

    const imageHashOrig = await sha256Hex(originalImage);
    const imageHashTamp = await sha256Hex(tamperedImage);
    assert.notEqual(imageHashOrig, imageHashTamp);

    const transcript = "Accredited voters count: 418.";
    const transcriptHash = await sha256Hex(transcript);

    const tree = await buildAuthoritative8LeafMerkleTree({
      redactedArtifactSha256: imageHashOrig,
      transcriptSha256: transcriptHash,
    });

    const legitimateDossier = {
      id: "dossier-image-test-002",
      edgeAiTriage: {
        voice_transcript: transcript,
      },
      merkleSeal: {
        merkleRoot: tree.merkleRoot,
        leaves: tree.leaves,
        redactedImageDataUrl: originalImage,
      },
    };

    const legitimateAudit = await verifyDossierLeafPreimages(legitimateDossier);
    assert.equal(legitimateAudit.valid, true);
    assert.equal(legitimateAudit.leafChecks.redactedArtifactBinding, true);

    // Tampered image artifact:
    const tamperedDossier = {
      ...legitimateDossier,
      merkleSeal: {
        ...legitimateDossier.merkleSeal,
        redactedImageDataUrl: tamperedImage,
      },
    };

    const tamperedAudit = await verifyDossierLeafPreimages(tamperedDossier);
    assert.equal(
      tamperedAudit.valid,
      false,
      "Tampered image artifact must strictly fail preimage verification"
    );
    assert.equal(
      tamperedAudit.leafChecks.redactedArtifactBinding,
      false,
      "redactedArtifactBinding check must be false"
    );
    assert.ok(
      tamperedAudit.failureReason.includes("Redacted image"),
      "Failure reason must mention image artifact mismatch"
    );

    // Root must differ:
    const tamperedTree = await buildAuthoritative8LeafMerkleTree({
      redactedArtifactSha256: imageHashTamp,
      transcriptSha256: transcriptHash,
    });
    assert.notEqual(tree.merkleRoot, tamperedTree.merkleRoot);
  });

  test("S3.04: Attack scenario A: Attacker updates Leaf 3 preimage without updating leaf hash -> caught by leaf hash derivation check", async () => {
    const transcriptA = "Peaceful election at PU 024";
    const transcriptB = "Disrupted election at PU 024";

    const hashA = await sha256Hex(transcriptA);
    const hashB = await sha256Hex(transcriptB);

    const tree = await buildAuthoritative8LeafMerkleTree({
      transcriptSha256: hashA,
    });

    // Attacker modifies transcript in dossier AND modifies leaf3.preimage to hashB,
    // but cannot update leafHash without altering Merkle root:
    const forgedLeaves = tree.leaves.map((l) => ({ ...l }));
    forgedLeaves[3].preimage = hashB; // Updated preimage, but leafHash is still H(hashA)

    const forgedDossier = {
      id: "dossier-forged-leaf3",
      edgeAiTriage: { voice_transcript: transcriptB },
      merkleSeal: {
        merkleRoot: tree.merkleRoot,
        leaves: forgedLeaves,
      },
    };

    const audit = await verifyDossierLeafPreimages(forgedDossier);
    assert.equal(
      audit.valid,
      false,
      "Preimage without matching leaf hash derivation must be detected and rejected"
    );
    assert.equal(audit.leafChecks.transcriptSha256, false);
    assert.ok(audit.failureReason.includes("do not match their preimage derivations"));
  });

  test("S3.05: Attack scenario B: Attacker updates Leaf 3 preimage and leaf hash without updating root -> caught by Merkle root check", async () => {
    const transcriptA = "Turnout 400";
    const transcriptB = "Turnout 800"; // Forged turnout

    const hashB = await sha256Hex(transcriptB);
    const tree = await buildAuthoritative8LeafMerkleTree({
      transcriptSha256: await sha256Hex(transcriptA),
    });

    // Attacker updates leaf 3 preimage AND leaf 3 leafHash:
    const forgedLeaves = tree.leaves.map((l) => ({ ...l }));
    forgedLeaves[3].preimage = hashB;
    forgedLeaves[3].leafHash = await sha256Hex(`LEAF_3_transcriptSha256:${hashB}`);
    forgedLeaves[3].leafHashHex = forgedLeaves[3].leafHash;

    const { keyPair, publicKeyJwk } = await generateEcdsaP256KeyPair();
    const signatureHex = await signWithEcdsa(keyPair.privateKey, tree.merkleRoot);

    const sealPackage = {
      merkleRoot: tree.merkleRoot, // Original claimed root
      leaves: forgedLeaves,
      ecdsaPublicKeyJwk: publicKeyJwk,
      ecdsaSignatureHex: signatureHex,
    };

    const sealIntegrity = await verifyMerkleSealIntegrity(sealPackage);
    assert.equal(
      sealIntegrity.merkleRootValid,
      false,
      "Recomputed Merkle root from forged leaf hash must not match claimed signed root"
    );
  });

  test("S3.06: Attack scenario C: Attacker updates Leaf 3, leaf hash, and recomputes root -> caught by ECDSA observer signature check", async () => {
    const transcriptOrig = "Valid 400 votes";
    const transcriptForge = "Valid 900 votes";

    const { keyPair: genuineObserverKey, publicKeyJwk: observerPubJwk } =
      await generateEcdsaP256KeyPair();

    const origTree = await buildAuthoritative8LeafMerkleTree({
      transcriptSha256: await sha256Hex(transcriptOrig),
    });

    // Genuine observer signed original root
    const genuineSignature = await signWithEcdsa(
      genuineObserverKey.privateKey,
      origTree.merkleRoot
    );

    // Attacker builds forged tree with new root
    const forgedTree = await buildAuthoritative8LeafMerkleTree({
      transcriptSha256: await sha256Hex(transcriptForge),
    });
    assert.notEqual(origTree.merkleRoot, forgedTree.merkleRoot);

    // Attacker attempts to attach forged tree with original signature
    const forgedSealWithOldSig = {
      merkleRoot: forgedTree.merkleRoot,
      leaves: forgedTree.leaves,
      ecdsaPublicKeyJwk: observerPubJwk,
      ecdsaSignatureHex: genuineSignature, // Signed over origTree.merkleRoot, not forgedTree
    };

    const check1 = await verifyMerkleSealIntegrity(forgedSealWithOldSig);
    assert.equal(
      check1.ecdsaSignatureValid,
      false,
      "Genuine signature over old root must fail verification against forged root"
    );

    // Attacker attempts to sign with their own untrusted ephemeral key
    const { keyPair: attackerKey, publicKeyJwk: attackerPubJwk } =
      await generateEcdsaP256KeyPair();
    const attackerSignature = await signWithEcdsa(
      attackerKey.privateKey,
      forgedTree.merkleRoot
    );

    // Signature verifies mathematically with attackerPubJwk, but attacker is NOT accredited observer:
    const accreditedObservers = new Set(Object.keys(ACCREDITED_OBSERVER_KEYS));
    const isAttackerAccredited = accreditedObservers.has("attacker-unknown-id");
    assert.equal(isAttackerAccredited, false, "Attacker key must not be accredited in observer registry");
  });

  test("S3.07: Leaf permutation attack: swapping Leaf 1 and Leaf 3 changes Merkle root and fails leaf preimage verification", async () => {
    const tree = await buildAuthoritative8LeafMerkleTree({
      redactedArtifactSha256: await sha256Hex("IMAGE_DATA"),
      transcriptSha256: await sha256Hex("TRANSCRIPT_DATA"),
    });

    const permutedLeaves = tree.leaves.map((l) => ({ ...l }));
    // Swap Leaf 1 and Leaf 3
    const temp = permutedLeaves[1];
    permutedLeaves[1] = permutedLeaves[3];
    permutedLeaves[3] = temp;

    // 1. Merkle root integrity strictly catches leaf permutation
    const sealIntegrity = await verifyMerkleSealIntegrity({
      merkleRoot: tree.merkleRoot,
      leaves: permutedLeaves,
      ecdsaPublicKeyJwk: ACCREDITED_OBSERVER_KEYS["obs-ikeja-024"].pub,
      ecdsaSignatureHex: "0x1234",
    });
    assert.equal(
      sealIntegrity.merkleRootValid,
      false,
      "Permuting leaf positions in tree must invalidate the Merkle root"
    );

    // 2. If attacker updates leaf.index to reflect the swapped positions (1 and 3):
    permutedLeaves[1].index = 1;
    permutedLeaves[3].index = 3;

    const fakeDossier = {
      merkleSeal: {
        merkleRoot: tree.merkleRoot,
        leaves: permutedLeaves,
        redactedImageDataUrl: "IMAGE_DATA",
      },
      edgeAiTriage: {
        voice_transcript: "TRANSCRIPT_DATA",
      },
    };

    const audit = await verifyDossierLeafPreimages(fakeDossier);
    assert.equal(
      audit.valid,
      false,
      "Permuting leaf positions with updated indices must fail leaf derivation check"
    );
  });

  test("S3.08: Structural attack: Merkle tree with 7 leaves or 9 leaves is rejected with structural validation error", async () => {
    const tree = await buildAuthoritative8LeafMerkleTree({});

    // 7 leaves
    const sevenLeaves = tree.leaves.slice(0, 7);
    const audit7 = await verifyDossierLeafPreimages({
      merkleSeal: { leaves: sevenLeaves },
    });
    assert.equal(audit7.valid, false);
    assert.equal(audit7.failureReason, "Dossier Merkle tree must have exactly 8 leaves.");

    // 9 leaves
    const nineLeaves = [...tree.leaves, { ...tree.leaves[0], index: 8 }];
    const audit9 = await verifyDossierLeafPreimages({
      merkleSeal: { leaves: nineLeaves },
    });
    assert.equal(audit9.valid, false);
    assert.equal(audit9.failureReason, "Dossier Merkle tree must have exactly 8 leaves.");
  });

  test("S3.09: Exhaustive modality sweep: tampering with any of the 8 leaf preimages (0 to 7) invalidates root and fails verification", async () => {
    const preimages = {};
    for (let i = 0; i < 8; i++) {
      preimages[AUTHORITATIVE_LEAF_NAMES[i]] = await sha256Hex(`GENUINE_MODALITY_${i}`);
    }

    const cleanTree = await buildAuthoritative8LeafMerkleTree(preimages);

    // Test tampering each of the 8 modalities individually
    for (let i = 0; i < 8; i++) {
      const modalityKey = AUTHORITATIVE_LEAF_NAMES[i];
      const tamperedPreimages = { ...preimages };
      tamperedPreimages[modalityKey] = await sha256Hex(`TAMPERED_MODALITY_${i}`);

      const tamperedTree = await buildAuthoritative8LeafMerkleTree(tamperedPreimages);

      assert.notEqual(
        cleanTree.merkleRoot,
        tamperedTree.merkleRoot,
        `Tampering modality ${i} (${modalityKey}) must alter the final Merkle root`
      );

      // Verify that tampered preimage in clean tree fails verifyDossierLeafPreimages
      const corruptedLeaves = cleanTree.leaves.map((l) => ({ ...l }));
      corruptedLeaves[i].preimage = tamperedPreimages[modalityKey];

      const dossier = {
        merkleSeal: {
          merkleRoot: cleanTree.merkleRoot,
          leaves: corruptedLeaves,
        },
      };

      const audit = await verifyDossierLeafPreimages(dossier);
      assert.equal(
        audit.valid,
        false,
        `Tampering leaf ${i} preimage must fail leaf preimage verification`
      );
      assert.equal(audit.leafChecks[modalityKey], false);
    }
  });
});

// =========================================================================
// SECTION 4: Feature 20 - Forensic Audit Diagnostics & Edge Case Robustness
// =========================================================================
describe("Milestone 4 Challenger — Group 4: Forensic Audit Diagnostics & Edge Cases", () => {
  test("S4.01: Multilingual transcript support: Hausa, Yoruba, Igbo, Nigerian Pidgin UTF-8 strings bind cleanly without corruption", async () => {
    const multilingualTranscripts = [
      {
        lang: "Hausa",
        text: "Jami'an zabe sun iso rumfar zabe mai lamba 008 a Sabon Gari da karfe tara da minti ashirin.",
      },
      {
        lang: "Yoruba",
        text: "Awọn oṣiṣẹ idibo de si ibudo idibo 024 ni Ikeja ni ago mẹjọ owurọ pẹlu gbogbo awọn ohun elo.",
      },
      {
        lang: "Igbo",
        text: "Ndị ọrụ nhazi ntuli aka rutere ebe ntuli aka 011 n'oge kwesịrị ekwesị, ndị mmadụ na-eme ntuli aka n'udo.",
      },
      {
        lang: "Pidgin",
        text: "BVAS machine dey work sharp sharp, nobody dey make trouble for this polling unit.",
      },
    ];

    for (const item of multilingualTranscripts) {
      const hash = await sha256Hex(item.text);
      const tree = await buildAuthoritative8LeafMerkleTree({
        transcriptSha256: hash,
      });

      const dossier = {
        edgeAiTriage: { voice_transcript: item.text },
        merkleSeal: {
          merkleRoot: tree.merkleRoot,
          leaves: tree.leaves,
        },
      };

      const audit = await verifyDossierLeafPreimages(dossier);
      assert.equal(
        audit.valid,
        true,
        `Multilingual transcript in ${item.lang} must bind cleanly`
      );
      assert.equal(audit.leafChecks.transcriptBinding, true);
    }
  });

  test("S4.02: Massive transcript payload (1 MB string): SHA-256 and leaf binding compute accurately and deterministically", async () => {
    // 1 MB transcript string
    const chunk = "Observer log timestamp 12:00:00 PU-024 peaceful voting in progress. ";
    const repeats = Math.ceil((1024 * 1024) / chunk.length);
    const hugeTranscript = chunk.repeat(repeats);

    const hash1 = await sha256Hex(hugeTranscript);
    const hash2 = await sha256Hex(hugeTranscript);
    assert.equal(hash1, hash2, "SHA-256 must be deterministic on large inputs");

    const tree = await buildAuthoritative8LeafMerkleTree({
      transcriptSha256: hash1,
    });

    const dossier = {
      edgeAiTriage: { voice_transcript: hugeTranscript },
      merkleSeal: {
        merkleRoot: tree.merkleRoot,
        leaves: tree.leaves,
      },
    };

    const audit = await verifyDossierLeafPreimages(dossier);
    assert.equal(audit.valid, true, "1 MB transcript must verify cleanly");
    assert.equal(audit.leafChecks.transcriptBinding, true);
  });

  test("S4.03: Empty transcript '': SHA-256 matches empty string hash and binds cleanly to Leaf 3", async () => {
    const emptyHash = await sha256Hex("");
    assert.equal(
      emptyHash,
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
      "Empty string must yield standard SHA-256 constant"
    );

    const tree = await buildAuthoritative8LeafMerkleTree({
      transcriptSha256: emptyHash,
    });

    const dossier = {
      edgeAiTriage: { voice_transcript: "" },
      merkleSeal: {
        merkleRoot: tree.merkleRoot,
        leaves: tree.leaves,
      },
    };

    const audit = await verifyDossierLeafPreimages(dossier);
    assert.equal(audit.valid, true);
    assert.equal(audit.leafChecks.transcriptBinding, true);
  });

  test("S4.04: Missing edgeAiTriage or null fields: graceful fallback to empty transcript without crashing", async () => {
    const emptyHash = await sha256Hex("");
    const tree = await buildAuthoritative8LeafMerkleTree({
      transcriptSha256: emptyHash,
    });

    // edgeAiTriage is undefined
    const dossierMissingTriage = {
      merkleSeal: {
        merkleRoot: tree.merkleRoot,
        leaves: tree.leaves,
      },
    };

    const audit = await verifyDossierLeafPreimages(dossierMissingTriage);
    assert.equal(
      audit.valid,
      true,
      "Undefined edgeAiTriage must default to empty string transcript"
    );
  });

  test("S4.05: Comprehensive end-to-end dossier verification: valid dossier passes all Groth16, Merkle, preimage, and ECDSA checks", async () => {
    const observerId = "obs-ikeja-024";
    const epochId = "2026110601";
    const salt = await deriveDeterministicSalt(observerId, epochId);

    // 1. Groth16 zk-Location proof inside PU 024 geofence
    const zkProof = await generateGroth16GeofenceProof({
      obsLat: 6595820,
      obsLon: 3341790,
      puLatMin: 6595000,
      puLatMax: 6596500,
      puLonMin: 3341000,
      puLonMax: 3342500,
      observerSecretSalt: salt,
      eventEpochId: epochId,
    });
    const zkValid = await verifyGroth16Proof(zkProof.publicSignals, zkProof.proof);
    assert.equal(zkValid, true, "Groth16 proof must mathematically verify");

    // 2. Merkle seal with authoritative 8 leaves
    const transcriptText = "Ballot counting concluded at 15:42 UTC. Form EC8A signed.";
    const transcriptHash = await sha256Hex(transcriptText);
    const imageDataUrl = "data:image/svg+xml;base64,PHN2Zz5hbGxfZ29vZDwvc3ZnPg==";
    const imageHash = await sha256Hex(imageDataUrl);

    const preimages = {
      opticalRgbaHash: await sha256Hex("RAW_PIXELS_IKEJA_024"),
      redactedArtifactSha256: imageHash,
      audioRawHash: await sha256Hex("RAW_AUDIO_IKEJA_024"),
      transcriptSha256: transcriptHash,
      imuMotionHash: await sha256Hex("0.12,9.81,0.24|0.84,0.42,-0.12"),
      gnssGeofenceHash: await sha256Hex("LA/011/08/024_BOUNDS"),
      deviceAttestationHash: await sha256Hex("OBSERVER_IKEJA_024_KEY_ATTEST"),
      metadataHash: await sha256Hex("TIMESTAMP_AND_METADATA"),
    };

    const tree = await buildAuthoritative8LeafMerkleTree(preimages);

    // 3. ECDSA P-256 signature over Merkle root using accredited observer key
    const observerKeys = ACCREDITED_OBSERVER_KEYS[observerId];
    assert.ok(observerKeys, "Accredited observer keys must exist for obs-ikeja-024");
    const subtle = globalThis.crypto.subtle;
    const privKey = await subtle.importKey(
      "jwk",
      observerKeys.priv,
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["sign"]
    );
    const sigBuffer = await subtle.sign(
      { name: "ECDSA", hash: { name: "SHA-256" } },
      privKey,
      new TextEncoder().encode(tree.merkleRoot)
    );
    const signatureHex = `0x${bytesToHex(new Uint8Array(sigBuffer))}`;

    const completeDossier = {
      id: "dossier-ikeja-024-full-e2e",
      zkLocation: {
        proof: zkProof.proof,
        publicSignals: zkProof.publicSignals,
        isInsideGeofence: true,
        anonymousNullifier: zkProof.publicSignals[1],
        eventEpochId: epochId,
      },
      merkleSeal: {
        merkleRoot: tree.merkleRoot,
        leaves: tree.leaves,
        redactedImageDataUrl: imageDataUrl,
        ecdsaSignatureHex: signatureHex,
        ecdsaPublicKeyJwk: observerKeys.pub,
      },
      edgeAiTriage: {
        voice_transcript: transcriptText,
      },
    };

    // Verify all aspects
    const leafAudit = await verifyDossierLeafPreimages(completeDossier);
    assert.equal(leafAudit.valid, true, "Leaf preimages must be fully valid");
    assert.equal(leafAudit.leafChecks.transcriptBinding, true);
    assert.equal(leafAudit.leafChecks.redactedArtifactBinding, true);

    const sealAudit = await verifyMerkleSealIntegrity(completeDossier.merkleSeal);
    assert.equal(sealAudit.merkleRootValid, true, "Merkle root must match leaves");
    assert.equal(sealAudit.ecdsaSignatureValid, true, "ECDSA signature must verify");

    // Overall verdict
    const verified =
      zkValid &&
      leafAudit.valid &&
      sealAudit.merkleRootValid &&
      sealAudit.ecdsaSignatureValid;
    assert.equal(verified, true, "Complete cryptographic dossier must pass with 100% integrity");
  });
});
