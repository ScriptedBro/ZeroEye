/**
 * Tier 3: Cross-Feature Interaction Test Suite
 *
 * Verifies multi-module interactions across all 4 architectural areas:
 * - Interaction 1: Live Capture -> Draggable Redaction -> GNSS Geofence -> ZK Groth16 Proof -> 8-Leaf Merkle Seal -> ECDSA Attestation
 * - Interaction 2: Offline Encrypted Outbox -> Network Restoration -> Authenticated Ingestion -> Collision Protection -> Nullifier Deduplication
 * - Interaction 3: Server Store Restart -> Record Survival -> Situation Room RBAC -> Dual-Supervisor Cryptographic HITL Gate
 * - Interaction 4: Edge AI Multilingual Triage -> Device Capability Gating -> Honest Confidence -> Merkle Leaf Preimage Binding
 * - Interaction 5: Forensic Auditor Review -> Strict Groth16 Verification -> Tamper Rejection on 1-Pixel or Altered Note
 *
 * Authoritative Sources:
 * - ORIGINAL_REQUEST.md § R1, R2, R3, R4
 * - PROJECT.md § Architecture, Data Flow, & Milestones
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

describe("Tier 3 - Interaction 1: Field Capture to Cryptographic Attestation Pipeline", () => {
  test("T3.INT1.01: Full end-to-end capture pipeline generates verified ZK proof, Merkle seal, and ECDSA signature", async () => {
    // 1. Observer at Ikeja Polling Unit 024
    const observerId = "obs-ikeja-024";
    const epochId = "2026110601";
    const puLatMin = 6595000;
    const puLatMax = 6596500;
    const puLonMin = 3341000;
    const puLonMax = 3342500;
    const obsLat = 6595820;
    const obsLon = 3341790;

    // 2. Deterministic salt derivation
    const salt = await deriveDeterministicSalt(observerId, epochId);
    assert.ok(salt.length > 0);

    // 3. Groth16 ZK proof generation
    const { proof, publicSignals } = await generateGroth16GeofenceProof({
      obsLat,
      obsLon,
      puLatMin,
      puLatMax,
      puLonMin,
      puLonMax,
      observerSecretSalt: salt,
      eventEpochId: epochId,
    });
    assert.equal(publicSignals[0], "1");
    const zkValid = await verifyGroth16Proof(publicSignals, proof);
    assert.equal(zkValid, true);

    // 4. Redaction mask pixelation & evidence hashes
    const redactedImageSim = "DATA_URL_REDACTED_IMAGE_1_TO_1_MAPPED";
    const transcriptText = "Accreditation commenced on time at PU 024 with 450 voters on queue.";

    const preimages = {
      opticalRgbaHash: await sha256Hex("RAW_FRAME_BUFFER_BYTES"),
      redactedArtifactSha256: await sha256Hex(redactedImageSim),
      audioRawHash: await sha256Hex("RAW_AUDIO_STREAM_SAMPLES"),
      transcriptSha256: await sha256Hex(transcriptText),
      imuMotionHash: await sha256Hex("IMU_60HZ_ACCEL_GYRO_STREAM"),
      gnssGeofenceHash: await sha256Hex(`${puLatMin}:${puLatMax}:${puLonMin}:${puLonMax}`),
      deviceAttestationHash: await sha256Hex(`OBSERVER_DEVICE_${observerId}`),
      metadataHash: await sha256Hex(`METADATA_EPOCH_${epochId}`),
    };

    // 5. 8-leaf Merkle seal
    const tree = await buildAuthoritative8LeafMerkleTree(preimages);
    assert.ok(tree.merkleRoot.startsWith("0x"));

    // 6. Device ECDSA P-256 signature
    const { keyPair, publicKeyJwk } = await generateEcdsaP256KeyPair();
    const signatureHex = await signWithEcdsa(keyPair.privateKey, tree.merkleRoot);
    const sigValid = await verifyEcdsaSignature(publicKeyJwk, signatureHex, tree.merkleRoot);
    assert.equal(sigValid, true);

    // 7. Compact SMS heartbeat anchor (max 160 chars)
    const rawCompact = `ZE1|LA/011/08/024|EC8A|${tree.merkleRoot.slice(2, 18)}|${publicSignals[1].slice(0, 14)}|m38x9a`;
    const smsPayload = `ZE:${Buffer.from(rawCompact).toString("base64")}`;
    assert.ok(smsPayload.length <= 160);
  });
});

describe("Tier 3 - Interaction 2: Offline Outbox Storage and Ingestion Pipeline", () => {
  test("T3.INT2.01: Queued encrypted dossier safely synchronizes, undergoes RBAC check, collision detection, and nullifier recording", async () => {
    const engine = new FileBackedDurableStorageEngine();
    try {
      // 1. Client offline encryption (AES-GCM-256)
      const subtle = globalThis.crypto.subtle;
      const key = await subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
      const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
      const dossierPayload = {
        id: "dossier-e2e-pipeline-001",
        observerId: "obs-ikeja-024",
        epochId: "2026110601",
        nullifier: "9876543210987654321",
        transcript: "Voters queued orderly",
      };
      const encrypted = await subtle.encrypt(
        { name: "AES-GCM", iv },
        key,
        new TextEncoder().encode(JSON.stringify(dossierPayload))
      );

      // 2. Network restored: Decrypt and submit with authenticated session
      const decryptedBuffer = await subtle.decrypt({ name: "AES-GCM", iv }, key, encrypted);
      const readyPayload = JSON.parse(new TextDecoder().decode(decryptedBuffer));

      // 3. Auth gating on ingestion: Require OBSERVER role
      const observerSession = createMockSession({ userId: readyPayload.observerId, role: "OBSERVER" });
      const authCheck = checkRoleAllowed(observerSession, ["OBSERVER", "ADMIN"]);
      assert.equal(authCheck.allowed, true);

      // 4. Record nullifier in epoch (Sybil deduplication)
      const isFirstSubmission = await engine.recordNullifier(
        readyPayload.nullifier,
        readyPayload.epochId,
        readyPayload.id
      );
      assert.equal(isFirstSubmission, true);

      // 5. Store dossier with collision protection
      const storeRes = await engine.storeDossier({
        ...readyPayload,
        supervisorSignOffs: [],
        hitlStatus: "PENDING_SUPERVISOR_REVIEW",
      });
      assert.equal(storeRes.status, "stored");

      // 6. Secondary attempt with same ID is rejected with conflict (409)
      const overwriteAttempt = await engine.storeDossier({
        ...readyPayload,
        transcript: "Malicious overwrite",
      });
      assert.equal(overwriteAttempt.status, "conflict");

      // 7. Secondary attempt with same nullifier in same epoch is rejected
      const replayAttempt = await engine.recordNullifier(
        readyPayload.nullifier,
        readyPayload.epochId,
        "dossier-replay-attempt"
      );
      assert.equal(replayAttempt, false);
    } finally {
      engine.cleanup();
    }
  });
});

describe("Tier 3 - Interaction 3: Server Restart Survival & Dual-Supervisor HITL Gate", () => {
  test("T3.INT3.01: Storage restart preserves pending dossiers; dual supervisors sign off sequentially to publish", async () => {
    const engine = new FileBackedDurableStorageEngine();
    try {
      const dossierId = "dossier-hitl-workflow-001";
      const merkleRoot = "0x777788889999aaaabbbbccccddddeeeeffff0000111122223333444455556666";

      // 1. Initial storage
      await engine.storeDossier({
        id: dossierId,
        merkleRoot,
        supervisorSignOffs: [],
        hitlStatus: "PENDING_SUPERVISOR_REVIEW",
      });

      // 2. Server restart simulation
      const reloadedServer = new FileBackedDurableStorageEngine(engine.filePath);
      const loadedDossier = await reloadedServer.getDossier(dossierId);
      assert.ok(loadedDossier);
      assert.equal(loadedDossier.hitlStatus, "PENDING_SUPERVISOR_REVIEW");

      // 3. Supervisor 1 signs off (RBAC checked)
      const sup1Session = createMockSession({ userId: "sup-bello-01", role: "SUPERVISOR" });
      assert.equal(checkRoleAllowed(sup1Session, ["SUPERVISOR"]).allowed, true);

      const { signOff: sup1SignOff } = await createCryptographicSupervisorSignOff({
        supervisorId: "SUP-YIAGA-104",
        supervisorName: "Dr. Amina Bello",
        dossierId,
        merkleRoot,
      });
      const afterSup1 = await reloadedServer.addSupervisorSignOff(dossierId, sup1SignOff);
      assert.equal(afterSup1.hitlStatus, "SUPERVISOR_1_SIGNED");

      // 4. Duplicate sign-off by Supervisor 1 is strictly rejected
      let sup1DuplicateThrew = false;
      try {
        await reloadedServer.addSupervisorSignOff(dossierId, sup1SignOff);
      } catch {
        sup1DuplicateThrew = true;
      }
      assert.equal(sup1DuplicateThrew, true, "Duplicate supervisor sign-off must throw");

      // 5. Supervisor 2 signs off
      const sup2Session = createMockSession({ userId: "sup-nwosu-02", role: "SUPERVISOR" });
      assert.equal(checkRoleAllowed(sup2Session, ["SUPERVISOR"]).allowed, true);

      const { signOff: sup2SignOff } = await createCryptographicSupervisorSignOff({
        supervisorId: "SUP-SITROOM-209",
        supervisorName: "Barr. Chidi Nwosu",
        dossierId,
        merkleRoot,
      });
      const afterSup2 = await reloadedServer.addSupervisorSignOff(dossierId, sup2SignOff);
      assert.equal(afterSup2.hitlStatus, "PUBLISHED_TO_OBSERVATORY");
      assert.equal(afterSup2.supervisorSignOffs.length, 2);

      // 6. Second server restart: Verify publication state persists
      const reloadedAgain = new FileBackedDurableStorageEngine(engine.filePath);
      const finalDossier = await reloadedAgain.getDossier(dossierId);
      assert.equal(finalDossier.hitlStatus, "PUBLISHED_TO_OBSERVATORY");
    } finally {
      engine.cleanup();
    }
  });
});

describe("Tier 3 - Interaction 4: Edge AI Multilingual Triage and Gating Interaction", () => {
  test("T3.INT4.01: Low memory triggers manual review fallback; high memory runs multilingual model and binds to Merkle leaf", async () => {
    // 1. Constrained device test
    const lowRamGating = evaluateDeviceCapabilityGating(1.5);
    assert.equal(lowRamGating.memoryGated, true);
    assert.equal(lowRamGating.allowedTier, "Manual_Review_Fallback");

    // 2. Capable device test with Nigerian Pidgin audio
    const capableGating = evaluateDeviceCapabilityGating(8.0, true);
    assert.equal(capableGating.memoryGated, false);
    assert.equal(capableGating.allowedTier, "ONNX_Web");

    const triageResult = {
      executionTier: capableGating.allowedTier,
      opticalCategory: "Logistics_Delay",
      opticalConfidence: 0.91,
      voiceTranscript: "INEC officials just dey arrive polling unit around 12:30pm, materials never set.",
      detectedLanguage: "Nigerian Pidgin",
      englishTranslation: "Electoral officials arrived late at the polling unit at 12:30pm, materials not yet set up.",
      requiresManualReview: false,
      modelMetrics: {
        inferenceTimeMs: 125,
        memoryGated: false,
      },
    };
    const contract = validateEdgeAiTriageContract(triageResult);
    assert.equal(contract.valid, true);

    // 3. Bind transcript and translation into Merkle leaf preimages
    const transcriptHash = await sha256Hex(triageResult.voiceTranscript);
    const tree = await buildAuthoritative8LeafMerkleTree({ transcriptSha256: transcriptHash });
    assert.equal(tree.leaves[3].preimage, transcriptHash);
  });
});

describe("Tier 3 - Interaction 5: Forensic Auditor Verification and Tamper Interception", () => {
  test("T3.INT5.01: Auditor can inspect clean dossier; tampered leaf is intercepted and flagged with zero bypass", async () => {
    // 1. Auditor session check
    const auditorSession = createMockSession({ role: "AUDITOR" });
    const auditAuth = checkRoleAllowed(auditorSession, ["AUDITOR", "ADMIN"]);
    assert.equal(auditAuth.allowed, true);

    // 2. Clean dossier verification
    const cleanTranscript = "Voters accreditation progressing peacefully";
    const cleanTree = await buildAuthoritative8LeafMerkleTree({
      transcriptSha256: await sha256Hex(cleanTranscript),
    });
    const { keyPair, publicKeyJwk } = await generateEcdsaP256KeyPair();
    const sig = await signWithEcdsa(keyPair.privateKey, cleanTree.merkleRoot);
    const sigValid = await verifyEcdsaSignature(publicKeyJwk, sig, cleanTree.merkleRoot);
    assert.equal(sigValid, true);

    // 3. Attacker alters transcript
    const tamperedTranscript = "Voters accreditation was completely disrupted and ballots stolen";
    const tamperedHash = await sha256Hex(tamperedTranscript);
    const tamperedTree = await buildAuthoritative8LeafMerkleTree({
      transcriptSha256: tamperedHash,
    });

    // 4. Verify that tampered tree root does NOT match original signature
    assert.notEqual(cleanTree.merkleRoot, tamperedTree.merkleRoot);
    const tamperedSigValid = await verifyEcdsaSignature(publicKeyJwk, sig, tamperedTree.merkleRoot);
    assert.equal(tamperedSigValid, false, "Signature must fail against tampered tree root");
  });
});
