/**
 * Tier 4: Real-World Scenarios Test Suite
 *
 * Models end-to-end election day workflows:
 * - Scenario 1: Election Morning Opening at PU 024 (Ikeja, Lagos) with cellular brownout and SMS anchoring
 * - Scenario 2: Ballot Disruption at PU 008 (Sabon Gari, Kano) with Hausa audio, offline outbox queuing, and delayed sync
 * - Scenario 3: Situation Room Dual-Supervisor Triage and Publication Gate
 * - Scenario 4: Multi-Vector Sybil Swarm and Overwrite Attack Thwarted by Deterministic Nullifiers and 409 Conflict
 * - Scenario 5: International Auditor Forensic Verification with 1-Pixel Tamper Diagnostic
 *
 * Authoritative Sources:
 * - ORIGINAL_REQUEST.md § Requirements R1–R4 & Acceptance Criteria
 * - PROJECT.md § Architecture & Data Flow
 */

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  FileBackedDurableStorageEngine,
} from "../helpers/storage-test-utils.mjs";
import {
  deriveDeterministicSalt,
  buildAuthoritative8LeafMerkleTree,
  generateEcdsaP256KeyPair,
  signWithEcdsa,
  verifyEcdsaSignature,
  generateGroth16GeofenceProof,
  verifyGroth16Proof,
  sha256Hex,
} from "../helpers/crypto-test-utils.mjs";
import {
  createMockSession,
  checkRoleAllowed,
  createCryptographicSupervisorSignOff,
} from "../helpers/auth-test-utils.mjs";
import {
  validateEdgeAiTriageContract,
  evaluateDeviceCapabilityGating,
} from "../helpers/model-test-utils.mjs";

describe("Tier 4 - Scenario 1: Election Morning Opening at PU 024 (Ikeja, Lagos)", () => {
  test("T4.SC1: Observer executes live capture, geofenced proof, SMS anchor, and secure sync", async () => {
    const observer = {
      id: "obs-ikeja-024",
      name: "Folashade Adeyemi",
      org: "CLEEN Foundation",
      pu: {
        id: "pu-lag-024",
        code: "LA/011/08/024",
        latMin: 6595000,
        latMax: 6596500,
        lonMin: 3341000,
        lonMax: 3342500,
      },
      currentGps: { lat: 6595820, lon: 3341790 },
      epoch: "2026110601",
    };

    // 1. Verify GNSS coordinates fall inside selected polling unit perimeter
    const isInsidePu =
      observer.currentGps.lat >= observer.pu.latMin &&
      observer.currentGps.lat <= observer.pu.latMax &&
      observer.currentGps.lon >= observer.pu.lonMin &&
      observer.currentGps.lon <= observer.pu.lonMax;
    assert.equal(isInsidePu, true);

    // 2. Derive deterministic salt & generate Groth16 proof
    const salt = await deriveDeterministicSalt(observer.id, observer.epoch);
    const { proof, publicSignals } = await generateGroth16GeofenceProof({
      obsLat: observer.currentGps.lat,
      obsLon: observer.currentGps.lon,
      puLatMin: observer.pu.latMin,
      puLatMax: observer.pu.latMax,
      puLonMin: observer.pu.lonMin,
      puLonMax: observer.pu.lonMax,
      observerSecretSalt: salt,
      eventEpochId: observer.epoch,
    });
    assert.equal(publicSignals[0], "1");
    const nullifier = publicSignals[1];

    // 3. Observer applies redaction mask over voter register VIN
    const redactionMask = { x: 0.25, y: 0.40, w: 0.30, h: 0.15 };
    assert.ok(redactionMask.x >= 0 && redactionMask.x + redactionMask.w <= 1.0);

    // 4. Record multilingual notes in Nigerian Pidgin
    const notesPidgin = "Accreditation don start early for Alausa gate, BVAS dey work well.";
    const transcriptHash = await sha256Hex(notesPidgin);

    // 5. Seal into 8-leaf Merkle tree & sign with device attestation key
    const preimages = {
      opticalRgbaHash: await sha256Hex("PHOTO_FRAME_PU024_MORNING"),
      redactedArtifactSha256: await sha256Hex("REDACTED_IMAGE_DATA_URL"),
      audioRawHash: await sha256Hex("PIDGIN_AUDIO_VOICE_STREAM"),
      transcriptSha256: transcriptHash,
      imuMotionHash: await sha256Hex("IMU_HAND_TREMOR_LIVE"),
      gnssGeofenceHash: await sha256Hex("PU_024_BOUNDS"),
      deviceAttestationHash: await sha256Hex(`DEVICE_${observer.id}`),
      metadataHash: await sha256Hex(`META_${observer.epoch}`),
    };
    const tree = await buildAuthoritative8LeafMerkleTree(preimages);
    const { keyPair, publicKeyJwk } = await generateEcdsaP256KeyPair();
    const signatureHex = await signWithEcdsa(keyPair.privateKey, tree.merkleRoot);

    // 6. 160-character compact SMS heartbeat payload for poor network
    const compactBody = `ZE1|LA/011/08/024|EC8A|${tree.merkleRoot.slice(2, 18)}|${nullifier.slice(0, 14)}|m38x9a`;
    const smsPayload = `ZE:${Buffer.from(compactBody).toString("base64")}`;
    assert.ok(smsPayload.length <= 160);

    // 7. Deliver to server store with SMS anchor
    const engine = new FileBackedDurableStorageEngine();
    try {
      const anchor = {
        merkleRootPrefix: tree.merkleRoot.slice(0, 18),
        smsPayload160: smsPayload,
        puCode: observer.pu.code,
      };
      await engine.storeSmsAnchor(anchor);

      await engine.recordNullifier(nullifier, observer.epoch, "dossier-sc1-001");
      const storeRes = await engine.storeDossier({
        id: "dossier-sc1-001",
        pollingUnit: observer.pu,
        merkleRoot: tree.merkleRoot,
        hitlStatus: "PENDING_SUPERVISOR_REVIEW",
      });
      assert.equal(storeRes.status, "stored");

      const savedAnchor = await engine.getSmsAnchor(tree.merkleRoot.slice(0, 18));
      assert.ok(savedAnchor);
    } finally {
      engine.cleanup();
    }
  });
});

describe("Tier 4 - Scenario 2: Ballot Disruption at PU 008 (Sabon Gari, Kano)", () => {
  test("T4.SC2: Observer records Hausa transcript, offline outbox queues encrypted dossier, and syncs upon cellular restoration", async () => {
    const observerId = "obs-kano-008";
    const epochId = "2026110602";
    const hausaTranscript = "Akwatin zabe ya fadi saboda turmutsitsi, jami'an tsaro sun dawo da oda.";
    const translationEnglish = "Ballot box fell due to crowd surge, security forces restored order.";

    // 1. Edge AI classification & translation
    const triage = {
      executionTier: "ONNX_Web",
      opticalCategory: "Crowd_Disruption",
      opticalConfidence: 0.89,
      voiceTranscript: hausaTranscript,
      detectedLanguage: "Hausa",
      englishTranslation: translationEnglish,
      requiresManualReview: false,
      modelMetrics: {
        inferenceTimeMs: 140,
        memoryGated: false,
      },
    };
    const triageCheck = validateEdgeAiTriageContract(triage);
    assert.equal(triageCheck.valid, true);

    // 2. Offline outbox encryption (cellular blackout at scene)
    const subtle = globalThis.crypto.subtle;
    const outboxKey = await subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));

    const queuedDossier = {
      id: "dossier-sc2-kano-001",
      observerId,
      epochId,
      triage,
      nullifier: "554433221100998877",
    };
    const encryptedBlob = await subtle.encrypt(
      { name: "AES-GCM", iv },
      outboxKey,
      new TextEncoder().encode(JSON.stringify(queuedDossier))
    );
    assert.ok(encryptedBlob.byteLength > 0);

    // 3. Network restored 30 minutes later: Decrypt and ingest
    const decryptedBytes = await subtle.decrypt({ name: "AES-GCM", iv }, outboxKey, encryptedBlob);
    const restoredDossier = JSON.parse(new TextDecoder().decode(decryptedBytes));

    const engine = new FileBackedDurableStorageEngine();
    try {
      const recRes = await engine.recordNullifier(restoredDossier.nullifier, restoredDossier.epochId, restoredDossier.id);
      assert.equal(recRes, true);

      const storeRes = await engine.storeDossier({
        ...restoredDossier,
        hitlStatus: "PENDING_SUPERVISOR_REVIEW",
        supervisorSignOffs: [],
      });
      assert.equal(storeRes.status, "stored");
    } finally {
      engine.cleanup();
    }
  });
});

describe("Tier 4 - Scenario 3: Situation Room Dual-Supervisor Triage Gate", () => {
  test("T4.SC3: Two distinct accredited supervisors cryptographically sign off to publish dossier", async () => {
    const engine = new FileBackedDurableStorageEngine();
    try {
      const dossierId = "dossier-sc3-triage-001";
      const merkleRoot = "0x4444555566667777888899990000aaaabbbbccccddddeeeeffff111122223333";

      await engine.storeDossier({
        id: dossierId,
        merkleRoot,
        supervisorSignOffs: [],
        hitlStatus: "PENDING_SUPERVISOR_REVIEW",
      });

      // Supervisor 1: Dr. Amina Bello (Yiaga Africa)
      const { signOff: sup1 } = await createCryptographicSupervisorSignOff({
        supervisorId: "SUP-YIAGA-104",
        supervisorName: "Dr. Amina Bello",
        organization: "Yiaga Africa",
        dossierId,
        merkleRoot,
        notes: "EC8A tally sheet reconciles with accredited party agent copies.",
      });

      const afterSup1 = await engine.addSupervisorSignOff(dossierId, sup1);
      assert.equal(afterSup1.hitlStatus, "SUPERVISOR_1_SIGNED");

      // Supervisor 2: Barr. Chidi Nwosu (CSO Situation Room)
      const { signOff: sup2 } = await createCryptographicSupervisorSignOff({
        supervisorId: "SUP-SITROOM-209",
        supervisorName: "Barr. Chidi Nwosu",
        organization: "CSO Situation Room",
        dossierId,
        merkleRoot,
        notes: "Confirmed GNSS boundary lock and biometric BVAS voter count.",
      });

      const afterSup2 = await engine.addSupervisorSignOff(dossierId, sup2);
      assert.equal(afterSup2.hitlStatus, "PUBLISHED_TO_OBSERVATORY");
      assert.equal(afterSup2.supervisorSignOffs.length, 2);
    } finally {
      engine.cleanup();
    }
  });
});

describe("Tier 4 - Scenario 4: Sybil & Impersonation Attack Thwarted", () => {
  test("T4.SC4: Adversary attempting to flood fake reports and overwrite legitimate dossier is blocked", async () => {
    const engine = new FileBackedDurableStorageEngine();
    try {
      const epochId = "2026110601";
      const legitimateDossierId = "dossier-legit-024";

      // 1. Legitimate observer submits
      const legitSalt = await deriveDeterministicSalt("obs-ikeja-024", epochId);
      const legitNullifier = "771122334455667788";

      await engine.recordNullifier(legitNullifier, epochId, legitimateDossierId);
      const resLegit = await engine.storeDossier({
        id: legitimateDossierId,
        votes: { APC: 120, LP: 240, PDP: 90 },
      });
      assert.equal(resLegit.status, "stored");

      // 2. Sybil attack: same observer tries to submit 10 duplicate reports in same epoch
      for (let i = 0; i < 5; i++) {
        const duplicateAllowed = await engine.recordNullifier(legitNullifier, epochId, `dossier-sybil-${i}`);
        assert.equal(duplicateAllowed, false, "Sybil replay must be rejected");
      }

      // 3. Overwrite attack: adversary tries to submit with existing legitimate dossier ID to rewrite vote counts
      const overwriteAttempt = await engine.storeDossier({
        id: legitimateDossierId,
        votes: { APC: 999, LP: 0, PDP: 0 }, // Falsified tallies
      });
      assert.equal(overwriteAttempt.status, "conflict", "ID collision must return conflict");

      // 4. Verify original vote counts remain completely untampered
      const intact = await engine.getDossier(legitimateDossierId);
      assert.equal(intact.votes.LP, 240);
    } finally {
      engine.cleanup();
    }
  });
});

describe("Tier 4 - Scenario 5: International Auditor Forensic Verification", () => {
  test("T4.SC5: EU EOM Auditor performs full Groth16 verify, preimage checks, and 1-pixel tamper diagnostic", async () => {
    // 1. Auditor loads clean dossier package
    const obsLat = 6595820;
    const obsLon = 3341790;
    const puLatMin = 6595000;
    const puLatMax = 6596500;
    const puLonMin = 3341000;
    const puLonMax = 3342500;
    const salt = "9876543210123456789";

    const { proof, publicSignals } = await generateGroth16GeofenceProof({
      obsLat,
      obsLon,
      puLatMin,
      puLatMax,
      puLonMin,
      puLonMax,
      observerSecretSalt: salt,
      eventEpochId: "2026110601",
    });

    // Auditor checks Groth16 proof:
    const zkAudit = await verifyGroth16Proof(publicSignals, proof);
    assert.equal(zkAudit, true);

    // Auditor builds clean Merkle tree and verifies root
    const opticalHash = await sha256Hex("HIGH_RES_OPTICAL_RGBA_RAW");
    const transcriptHash = await sha256Hex("Official collation sheet signed by presiding officer");

    const cleanTree = await buildAuthoritative8LeafMerkleTree({
      opticalRgbaHash: opticalHash,
      transcriptSha256: transcriptHash,
    });
    const { keyPair, publicKeyJwk } = await generateEcdsaP256KeyPair();
    const sig = await signWithEcdsa(keyPair.privateKey, cleanTree.merkleRoot);

    const sigAudit = await verifyEcdsaSignature(publicKeyJwk, sig, cleanTree.merkleRoot);
    assert.equal(sigAudit, true);

    // 2. Diagnostic: Introduce 1-pixel alteration in optical frame
    const tamperedOpticalHash = await sha256Hex("HIGH_RES_OPTICAL_RGBA_RAW_1_PIXEL_MODIFIED");
    const tamperedTree = await buildAuthoritative8LeafMerkleTree({
      opticalRgbaHash: tamperedOpticalHash,
      transcriptSha256: transcriptHash,
    });

    // 3. Auditor diagnostic asserts tamper detection
    const pixelTamperDetected = cleanTree.merkleRoot !== tamperedTree.merkleRoot;
    assert.equal(pixelTamperDetected, true, "1-pixel modification must alter Merkle root");

    const tamperedSigValid = await verifyEcdsaSignature(publicKeyJwk, sig, tamperedTree.merkleRoot);
    assert.equal(tamperedSigValid, false, "Signature must fail on tampered tree root");
  });
});
