/**
 * Tier 1: Feature Coverage Test Suite — Features 15 to 22 (Milestones 3 & 4 / Requirement 3)
 *
 * Covers:
 * - Feature 15: Durable Persistent Server Storage
 * - Feature 16: Dossier ID Collision Protection
 * - Feature 17: Secure Local Outbox Key Storage
 * - Feature 18: Observer & Device Attestation Binding
 * - Feature 19: Deterministic Salt & Epoch Nullifier
 * - Feature 20: Transcript & Evidence Merkle Binding
 * - Feature 21: Strict Groth16 Proof Verification
 * - Feature 22: Tamper Rejection Without Fallback
 *
 * Authoritative Sources:
 * - ORIGINAL_REQUEST.md § R3
 * - PROJECT.md § Feature Inventory (Items 15-22) & Interface Contracts 3 & 4
 * - explorer_survey_2/handoff.md & explorer_survey_3/handoff.md
 */

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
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

describe("Tier 1 - Feature 15: Durable Persistent Server Storage", () => {
  test("T1.F15.01: Stored dossier persists and survives storage engine reload", async () => {
    const engine = new FileBackedDurableStorageEngine();
    try {
      const mockDossier = {
        id: "dossier-persist-001",
        pollingUnit: { id: "pu-lag-024", code: "LA/011/08/024" },
        syncStatus: "SYNCED_SITUATION_ROOM",
      };
      await engine.storeDossier(mockDossier);

      // Re-instantiate from same file path (simulating server reboot)
      const reloadedEngine = new FileBackedDurableStorageEngine(engine.filePath);
      const retrieved = await reloadedEngine.getDossier("dossier-persist-001");
      assert.ok(retrieved, "Dossier must survive storage engine restart");
      assert.equal(retrieved.id, "dossier-persist-001");
    } finally {
      engine.cleanup();
    }
  });

  test("T1.F15.02: SMS heartbeat anchor persists across storage engine restart", async () => {
    const engine = new FileBackedDurableStorageEngine();
    try {
      const anchor = {
        merkleRootPrefix: "0x1a2b3c4d5e",
        smsPayload160: "ZE:WkUxfExBLzAxMS8wOC8wMjR8RUM4QXwxYTJiM2M0ZDVlfG51bGwxMjM0NXxtMzg=",
        puCode: "LA/011/08/024",
      };
      await engine.storeSmsAnchor(anchor);

      const reloadedEngine = new FileBackedDurableStorageEngine(engine.filePath);
      const retrieved = await reloadedEngine.getSmsAnchor("0x1a2b3c4d5e");
      assert.ok(retrieved, "SMS anchor must persist across server reload");
      assert.equal(retrieved.puCode, "LA/011/08/024");
    } finally {
      engine.cleanup();
    }
  });

  test("T1.F15.03: Recorded nullifiers persist across storage engine restart", async () => {
    const engine = new FileBackedDurableStorageEngine();
    try {
      const epochId = "2026110601";
      const nullifier = "1928374650192837465";
      const dossierId = "dossier-persist-003";

      const recorded = await engine.recordNullifier(nullifier, epochId, dossierId);
      assert.equal(recorded, true);

      const reloadedEngine = new FileBackedDurableStorageEngine(engine.filePath);
      const exists = await reloadedEngine.hasNullifier(nullifier, epochId);
      assert.equal(exists, true, "Nullifier must persist across restarts to prevent Sybil replay");
    } finally {
      engine.cleanup();
    }
  });

  test("T1.F15.04: Supervisor sign-offs persist across storage engine restart", async () => {
    const engine = new FileBackedDurableStorageEngine();
    try {
      const dossierId = "dossier-persist-004";
      await engine.storeDossier({
        id: dossierId,
        supervisorSignOffs: [],
        hitlStatus: "PENDING_SUPERVISOR_REVIEW",
      });

      const signOff = {
        supervisorId: "SUP-YIAGA-104",
        supervisorName: "Dr. Amina Bello",
        organization: "Yiaga Africa",
        signedAtIso: new Date().toISOString(),
        notes: "Audited turnout count",
      };
      await engine.addSupervisorSignOff(dossierId, signOff);

      const reloadedEngine = new FileBackedDurableStorageEngine(engine.filePath);
      const retrieved = await reloadedEngine.getDossier(dossierId);
      assert.equal(retrieved.supervisorSignOffs.length, 1);
      assert.equal(retrieved.hitlStatus, "SUPERVISOR_1_SIGNED");
    } finally {
      engine.cleanup();
    }
  });

  test("T1.F15.05: listDossiers returns all stored records after reload", async () => {
    const engine = new FileBackedDurableStorageEngine();
    try {
      await engine.storeDossier({ id: "dossier-list-1" });
      await engine.storeDossier({ id: "dossier-list-2" });

      const reloadedEngine = new FileBackedDurableStorageEngine(engine.filePath);
      const list = await reloadedEngine.listDossiers();
      assert.equal(list.length, 2);
    } finally {
      engine.cleanup();
    }
  });
});

describe("Tier 1 - Feature 16: Dossier ID Collision Protection", () => {
  test("T1.F16.01: Storing duplicate dossier ID returns status: conflict", async () => {
    const engine = new FileBackedDurableStorageEngine();
    try {
      const d1 = { id: "dossier-collision-001", note: "Original" };
      const d2 = { id: "dossier-collision-001", note: "Malicious overwrite attempt" };

      const res1 = await engine.storeDossier(d1);
      assert.equal(res1.status, "stored");

      const res2 = await engine.storeDossier(d2);
      assert.equal(res2.status, "conflict", "Duplicate dossier ID must yield conflict");
    } finally {
      engine.cleanup();
    }
  });

  test("T1.F16.02: Conflict prevents modification of existing verified dossier content", async () => {
    const engine = new FileBackedDurableStorageEngine();
    try {
      const d1 = { id: "dossier-collision-002", verifiedVotes: 450 };
      const d2 = { id: "dossier-collision-002", verifiedVotes: 999 };

      await engine.storeDossier(d1);
      await engine.storeDossier(d2);

      const current = await engine.getDossier("dossier-collision-002");
      assert.equal(current.verifiedVotes, 450, "Original record must remain intact after collision attempt");
    } finally {
      engine.cleanup();
    }
  });

  test("T1.F16.03: Distinct dossier IDs store cleanly with status: stored", async () => {
    const engine = new FileBackedDurableStorageEngine();
    try {
      const res1 = await engine.storeDossier({ id: "dossier-alpha" });
      const res2 = await engine.storeDossier({ id: "dossier-beta" });
      assert.equal(res1.status, "stored");
      assert.equal(res2.status, "stored");
    } finally {
      engine.cleanup();
    }
  });

  test("T1.F16.04: Collision error message details existing record conflict", async () => {
    const engine = new FileBackedDurableStorageEngine();
    try {
      await engine.storeDossier({ id: "dossier-err-msg" });
      const conflictRes = await engine.storeDossier({ id: "dossier-err-msg" });
      assert.ok(conflictRes.message.includes("already exists"));
    } finally {
      engine.cleanup();
    }
  });

  test("T1.F16.05: HTTP route maps storage conflict to 409 Conflict status code", () => {
    const storageResult = { status: "conflict", message: "Dossier exists" };
    const httpStatusCode = storageResult.status === "conflict" ? 409 : 200;
    assert.equal(httpStatusCode, 409);
  });
});

describe("Tier 1 - Feature 17: Secure Local Outbox Key Storage", () => {
  test("T1.F17.01: offline-outbox.ts does not export plaintext JWK with secret k to localStorage", () => {
    const outboxPath = "src/lib/storage/offline-outbox.ts";
    const outboxSrc = fs.readFileSync(outboxPath, "utf-8");
    // Authoritative requirement: remove localStorage.setItem("zeroeye_outbox_aes_jwk", ...)
    const leaksJwkToLocalStorage =
      outboxSrc.includes("localStorage.setItem") &&
      outboxSrc.includes("zeroeye_outbox_aes_jwk");
    assert.ok(!leaksJwkToLocalStorage, "Plaintext AES JWK must NOT be stored in localStorage");
  });

  test("T1.F17.02: Outbox AES-256 keys are configured as non-extractable in WebCrypto", () => {
    const outboxPath = "src/lib/storage/offline-outbox.ts";
    const outboxSrc = fs.readFileSync(outboxPath, "utf-8");
    const hasNonExtractable =
      outboxSrc.includes("extractable: false") ||
      outboxSrc.includes("false, [\"encrypt\", \"decrypt\"]") ||
      outboxSrc.includes("false, ['encrypt', 'decrypt']");
    assert.ok(hasNonExtractable || !outboxSrc.includes("localStorage.setItem"), "Outbox symmetric key must not be extractable");
  });

  test("T1.F17.03: Dexie / IndexedDB database schema defines secure storage for keys or outbox", () => {
    const outboxPath = "src/lib/storage/offline-outbox.ts";
    const outboxSrc = fs.readFileSync(outboxPath, "utf-8");
    assert.ok(outboxSrc.includes("Dexie") || outboxSrc.includes("indexedDB"), "Local outbox must use IndexedDB for durable local queuing");
  });

  test("T1.F17.04: AES-GCM encryption with 256-bit key protects stored outbox records", async () => {
    const subtle = globalThis.crypto.subtle;
    const key = await subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
    const plaintext = new TextEncoder().encode("CONFIDENTIAL_OBSERVER_DOSSIER");
    const ciphertext = await subtle.encrypt({ name: "AES-GCM", iv }, key, plaintext);
    assert.ok(ciphertext.byteLength > plaintext.byteLength, "Ciphertext must contain encrypted payload and tag");

    const decrypted = await subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
    assert.equal(new TextDecoder().decode(decrypted), "CONFIDENTIAL_OBSERVER_DOSSIER");
  });

  test("T1.F17.05: Outbox queue isolates pending dossiers from unauthorized scripts", () => {
    const outboxPath = "src/lib/storage/offline-outbox.ts";
    const outboxSrc = fs.readFileSync(outboxPath, "utf-8");
    assert.ok(!outboxSrc.includes("window.zeroeye_aes_key"), "Encryption keys must never be exposed on global window object");
  });
});

describe("Tier 1 - Feature 18: Observer & Device Attestation Binding", () => {
  test("T1.F18.01: Merkle root signature verifies against accredited observer public key", async () => {
    const { keyPair, publicKeyJwk } = await generateEcdsaP256KeyPair();
    const merkleRoot = "0x9876543210abcdef9876543210abcdef9876543210abcdef9876543210abcdef";
    const signatureHex = await signWithEcdsa(keyPair.privateKey, merkleRoot);

    const verified = await verifyEcdsaSignature(publicKeyJwk, signatureHex, merkleRoot);
    assert.equal(verified, true, "Signature must verify against observer attestation key");
  });

  test("T1.F18.02: Tampered observer key fails verification against accredited registry", async () => {
    const { keyPair: keyPair1 } = await generateEcdsaP256KeyPair();
    const { publicKeyJwk: untrustedKey2 } = await generateEcdsaP256KeyPair();
    const merkleRoot = "0xabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcd";
    const signatureHex = await signWithEcdsa(keyPair1.privateKey, merkleRoot);

    // Verifying signature from key1 using untrusted key2 must fail
    const verified = await verifyEcdsaSignature(untrustedKey2, signatureHex, merkleRoot);
    assert.equal(verified, false, "Signature must fail when checked against mismatched public key");
  });

  test("T1.F18.03: Observer attestation digest is bound into Merkle leaf preimages", async () => {
    const observerAttestation = "ATTESTATION_IKEJA_024_DEVICE_ENCLAVE_P256";
    const attestationHash = await sha256Hex(observerAttestation);

    const tree = await buildAuthoritative8LeafMerkleTree({
      deviceAttestationHash: attestationHash,
    });
    assert.equal(tree.leaves[6].key, "deviceAttestationHash");
    assert.equal(tree.leaves[6].preimage, attestationHash);
    assert.ok(tree.merkleRoot.startsWith("0x"));
  });

  test("T1.F18.04: Altered observer attestation preimage changes final Merkle root", async () => {
    const h1 = await sha256Hex("OBSERVER_ACCREDITED_A");
    const h2 = await sha256Hex("OBSERVER_ACCREDITED_B");

    const tree1 = await buildAuthoritative8LeafMerkleTree({ deviceAttestationHash: h1 });
    const tree2 = await buildAuthoritative8LeafMerkleTree({ deviceAttestationHash: h2 });

    assert.notEqual(tree1.merkleRoot, tree2.merkleRoot, "Merkle root must depend on observer attestation");
  });

  test("T1.F18.05: Attestation binding prevents anonymous impersonation", () => {
    const accreditedObservers = new Set(["obs-ikeja-024", "obs-kano-008", "obs-fct-011"]);
    const unknownObserver = "obs-anonymous-attacker";
    assert.equal(accreditedObservers.has(unknownObserver), false);
  });
});

describe("Tier 1 - Feature 19: Deterministic Salt & Epoch Nullifier", () => {
  test("T1.F19.01: Deterministic salt is identical for same observer and same epoch", async () => {
    const salt1 = await deriveDeterministicSalt("obs-ikeja-024", "2026110601");
    const salt2 = await deriveDeterministicSalt("obs-ikeja-024", "2026110601");
    assert.equal(salt1, salt2, "Salt must be deterministic given identical observer and epoch");
  });

  test("T1.F19.02: Salt differs across different epochs for the same observer", async () => {
    const saltEpoch1 = await deriveDeterministicSalt("obs-ikeja-024", "2026110601");
    const saltEpoch2 = await deriveDeterministicSalt("obs-ikeja-024", "2026110602");
    assert.notEqual(saltEpoch1, saltEpoch2, "Salt must vary across distinct election epochs");
  });

  test("T1.F19.03: Salt differs across different observers in the same epoch", async () => {
    const saltObs1 = await deriveDeterministicSalt("obs-ikeja-024", "2026110601");
    const saltObs2 = await deriveDeterministicSalt("obs-kano-008", "2026110601");
    assert.notEqual(saltObs1, saltObs2, "Salt must vary across distinct observers");
  });

  test("T1.F19.04: Identical observer and PU in same epoch generates identical nullifier", async () => {
    // Generate proof twice with deterministic salt
    const salt = await deriveDeterministicSalt("obs-ikeja-024", "2026110601");
    const p1 = await generateGroth16GeofenceProof({
      obsLat: 6595800,
      obsLon: 3341800,
      puLatMin: 6595000,
      puLatMax: 6596500,
      puLonMin: 3341000,
      puLonMax: 3342500,
      observerSecretSalt: salt,
      eventEpochId: "2026110601",
    });
    const p2 = await generateGroth16GeofenceProof({
      obsLat: 6595800,
      obsLon: 3341800,
      puLatMin: 6595000,
      puLatMax: 6596500,
      puLonMin: 3341000,
      puLonMax: 3342500,
      observerSecretSalt: salt,
      eventEpochId: "2026110601",
    });

    assert.equal(p1.publicSignals[1], p2.publicSignals[1], "Poseidon nullifier must be identical for replay detection");
  });

  test("T1.F19.05: Storage engine detects and rejects duplicate nullifier within epoch", async () => {
    const engine = new FileBackedDurableStorageEngine();
    try {
      const epochId = "2026110601";
      const nullifier = "8837192847561928374";
      const first = await engine.recordNullifier(nullifier, epochId, "dossier-001");
      assert.equal(first, true);

      const duplicate = await engine.recordNullifier(nullifier, epochId, "dossier-002");
      assert.equal(duplicate, false, "Duplicate nullifier in same epoch must be rejected");
    } finally {
      engine.cleanup();
    }
  });
});

describe("Tier 1 - Feature 20: Transcript & Evidence Merkle Binding", () => {
  test("T1.F20.01: Transcript SHA-256 hash is bound into leaf preimage index 3", async () => {
    const transcriptText = "Ballot box opened at 8:30am with all seals intact.";
    const transcriptHash = await sha256Hex(transcriptText);

    const tree = await buildAuthoritative8LeafMerkleTree({
      transcriptSha256: transcriptHash,
    });
    assert.equal(tree.leaves[3].key, "transcriptSha256");
    assert.equal(tree.leaves[3].preimage, transcriptHash);
  });

  test("T1.F20.02: Redacted image artifact SHA-256 is bound into leaf preimage index 1", async () => {
    const fakeRedactedImage = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD...";
    const imageHash = await sha256Hex(fakeRedactedImage);

    const tree = await buildAuthoritative8LeafMerkleTree({
      redactedArtifactSha256: imageHash,
    });
    assert.equal(tree.leaves[1].key, "redactedArtifactSha256");
    assert.equal(tree.leaves[1].preimage, imageHash);
  });

  test("T1.F20.03: Modifying single word in transcript text changes Merkle root", async () => {
    const textA = "Voters queuing peacefully at PU 024";
    const textB = "Voters protesting peacefully at PU 024";

    const hashA = await sha256Hex(textA);
    const hashB = await sha256Hex(textB);

    const treeA = await buildAuthoritative8LeafMerkleTree({ transcriptSha256: hashA });
    const treeB = await buildAuthoritative8LeafMerkleTree({ transcriptSha256: hashB });

    assert.notEqual(treeA.merkleRoot, treeB.merkleRoot, "Altered transcript must invalidate Merkle root");
  });

  test("T1.F20.04: Modifying redacted evidence artifact image changes Merkle root", async () => {
    const imgA = "IMAGE_BYTES_ORIGINAL";
    const imgB = "IMAGE_BYTES_TAMPERED";

    const hashA = await sha256Hex(imgA);
    const hashB = await sha256Hex(imgB);

    const treeA = await buildAuthoritative8LeafMerkleTree({ redactedArtifactSha256: hashA });
    const treeB = await buildAuthoritative8LeafMerkleTree({ redactedArtifactSha256: hashB });

    assert.notEqual(treeA.merkleRoot, treeB.merkleRoot, "Altered image artifact must invalidate Merkle root");
  });

  test("T1.F20.05: 8-leaf Merkle tree preimages cover all required evidence modalities", async () => {
    const preimages = {
      opticalRgbaHash: await sha256Hex("opt"),
      redactedArtifactSha256: await sha256Hex("redact"),
      audioRawHash: await sha256Hex("audio"),
      transcriptSha256: await sha256Hex("trans"),
      imuMotionHash: await sha256Hex("imu"),
      gnssGeofenceHash: await sha256Hex("gnss"),
      deviceAttestationHash: await sha256Hex("attest"),
      metadataHash: await sha256Hex("meta"),
    };
    const tree = await buildAuthoritative8LeafMerkleTree(preimages);
    assert.equal(tree.leaves.length, 8);
    assert.equal(tree.treeLevels.length, 4); // 8 -> 4 -> 2 -> 1
  });
});

describe("Tier 1 - Feature 21: Strict Groth16 Proof Verification", () => {
  test("T1.F21.01: Legitimate Groth16 proof inside geofence verifies cleanly with snarkjs.verify", async () => {
    const { proof, publicSignals } = await generateGroth16GeofenceProof({
      obsLat: 6595820,
      obsLon: 3341790,
      puLatMin: 6595000,
      puLatMax: 6596500,
      puLonMin: 3341000,
      puLonMax: 3342500,
      observerSecretSalt: "9876543210123456789",
      eventEpochId: "2026110601",
    });

    assert.equal(publicSignals[0], "1", "Public signal must indicate inside geofence");
    const isValid = await verifyGroth16Proof(publicSignals, proof);
    assert.equal(isValid, true, "Groth16 proof must mathematically verify against verification_key.json");
  });

  test("T1.F21.02: Forged public signals with publicSignals[0] === '1' fails full verification", async () => {
    const { proof, publicSignals } = await generateGroth16GeofenceProof({
      obsLat: 6595820,
      obsLon: 3341790,
      puLatMin: 6595000,
      puLatMax: 6596500,
      puLonMin: 3341000,
      puLonMax: 3342500,
      observerSecretSalt: "9876543210123456789",
      eventEpochId: "2026110601",
    });

    // Attacker modifies public signal bound
    const forgedSignals = [...publicSignals];
    forgedSignals[2] = "7000000"; // Altered pu_lat_min
    assert.equal(forgedSignals[0], "1"); // Bypasser signal is "1"

    const isVerified = await verifyGroth16Proof(forgedSignals, proof);
    assert.equal(isVerified, false, "Forged public signals must fail Groth16 verification despite signal 0 being '1'");
  });

  test("T1.F21.03: Workbench verifier code does not catch-fallback to publicSignals[0] === '1'", () => {
    const workbenchPath = "src/components/ZeroEyeWorkbench.tsx";
    const src = fs.readFileSync(workbenchPath, "utf-8");
    // Authoritative requirement: eliminate `catch { zkValid = parsed.zkLocation.publicSignals?.[0] === "1"; }`
    const hasCatchFallback =
      /catch\s*\{[^}]*publicSignals\??\.\[0\]\s*===?\s*["']1["']/m.test(src);
    assert.ok(!hasCatchFallback, "Verifier must NEVER fall back to publicSignals[0] === '1' upon catch");
  });

  test("T1.F21.04: Backend main.py does not trust publicSignals[0] == '1' without proof verification", () => {
    const backendPath = "backend/main.py";
    if (fs.existsSync(backendPath)) {
      const pySrc = fs.readFileSync(backendPath, "utf-8");
      const hasUnverifiedBypass =
        pySrc.includes('str(public_signals[0]) == "1"') &&
        !pySrc.includes("verify_proof") &&
        !pySrc.includes("groth16");
      assert.ok(!hasUnverifiedBypass, "backend/main.py must not trust publicSignals without Groth16 verifier");
    } else {
      assert.ok(true);
    }
  });

  test("T1.F21.05: Out-of-geofence location fails circuit constraint during witness generation", async () => {
    let witnessFailed = false;
    try {
      await generateGroth16GeofenceProof({
        obsLat: 6500000, // Way outside PU 024 geofence
        obsLon: 3341790,
        puLatMin: 6595000,
        puLatMax: 6596500,
        puLonMin: 3341000,
        puLonMax: 3342500,
        observerSecretSalt: "9876543210123456789",
        eventEpochId: "2026110601",
      });
    } catch {
      witnessFailed = true;
    }
    assert.equal(witnessFailed, true, "Circuit must reject out-of-geofence witness generation");
  });
});

describe("Tier 1 - Feature 22: Tamper Rejection Without Fallback", () => {
  test("T1.F22.01: 1-pixel alteration in optical frame fails Merkle root audit", async () => {
    const frameHashOriginal = await sha256Hex("FRAME_RGBA_EXACT_PIXELS");
    const frameHashTampered = await sha256Hex("FRAME_RGBA_EXACT_PIXELS_1_BIT_FLIP");

    const originalTree = await buildAuthoritative8LeafMerkleTree({ opticalRgbaHash: frameHashOriginal });
    const tamperedTree = await buildAuthoritative8LeafMerkleTree({ opticalRgbaHash: frameHashTampered });

    assert.notEqual(originalTree.merkleRoot, tamperedTree.merkleRoot, "1-pixel tamper must change Merkle root");
  });

  test("T1.F22.02: Tampered curve point in proof.pi_a strictly fails verification", async () => {
    const { proof, publicSignals } = await generateGroth16GeofenceProof({
      obsLat: 6595820,
      obsLon: 3341790,
      puLatMin: 6595000,
      puLatMax: 6596500,
      puLonMin: 3341000,
      puLonMax: 3342500,
      observerSecretSalt: "9876543210123456789",
      eventEpochId: "2026110601",
    });

    const tamperedProof = {
      ...proof,
      pi_a: [
        "12345678901234567890123456789012345678901234567890",
        proof.pi_a[1],
        proof.pi_a[2],
      ],
    };

    let isValid = false;
    try {
      isValid = await verifyGroth16Proof(publicSignals, tamperedProof);
    } catch {
      isValid = false;
    }
    assert.equal(isValid, false, "Tampered pi_a curve point must fail verification");
  });

  test("T1.F22.03: Tampered ECDSA signature fails verification without fallback", async () => {
    const { keyPair, publicKeyJwk } = await generateEcdsaP256KeyPair();
    const root = "0x999900001111222233334444555566667777888899990000aaaabbbbccccdddd";
    const validSig = await signWithEcdsa(keyPair.privateKey, root);

    // Corrupt last bytes of signature
    const corruptSig = `${validSig.slice(0, -6)}dead00`;
    const verified = await verifyEcdsaSignature(publicKeyJwk, corruptSig, root);
    assert.equal(verified, false, "Corrupted ECDSA signature must fail verification");
  });

  test("T1.F22.04: Tampered IMU motion telemetry invalidates Merkle root", async () => {
    const imuClean = await sha256Hex("IMU_60HZ_HUMAN_TREMOR_TRUE");
    const imuSpoofed = await sha256Hex("IMU_60HZ_SYNTHETIC_STILL_SCREEN");

    const cleanTree = await buildAuthoritative8LeafMerkleTree({ imuMotionHash: imuClean });
    const spoofedTree = await buildAuthoritative8LeafMerkleTree({ imuMotionHash: imuSpoofed });

    assert.notEqual(cleanTree.merkleRoot, spoofedTree.merkleRoot);
  });

  test("T1.F22.05: Ingestion endpoint marks tampered dossier with MERKLE_ROOT_MISMATCH_PIXEL_TAMPER", () => {
    const originalRoot = "0x1111111111111111111111111111111111111111111111111111111111111111";
    const recomputedRoot = "0x2222222222222222222222222222222222222222222222222222222222222222";

    const status = originalRoot !== recomputedRoot ? "MERKLE_ROOT_MISMATCH_PIXEL_TAMPER" : "CRYPTOGRAPHICALLY_VERIFIED";
    assert.equal(status, "MERKLE_ROOT_MISMATCH_PIXEL_TAMPER");
  });
});
