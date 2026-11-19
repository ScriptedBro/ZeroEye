/**
 * Milestone 4 Empirical Challenge Suite — Challenger 2
 *
 * Exhaustive Empirical Stress Testing for Features 21 & 22:
 * Strict Groth16 Proof Verification & Tamper Rejection Without Fallback
 *
 * Verifies:
 * 1. Valid vs Tampered Groth16 Proofs against `src/lib/zk/zk-verifier.ts`:
 *    - Mathematically valid proof passes verifyGroth16Proof & verifyZkLocationProof
 *    - Tampered curve points: pi_a[0], pi_a[1], pi_b[0][0], pi_b[1][1], pi_c[0] strictly fail
 *    - Non-BN128 / non-field curve coordinates fail closed without unhandled crash
 *    - Empty or malformed curve point arrays fail closed
 *    - Null, undefined, primitive, or empty object proof fail closed
 * 2. Public Signals Tampering & Forgery Resistance:
 *    - Forging is_inside_geofence = "1" without valid witness/proof strictly fails
 *    - Mutated pu_lat_min, pu_lat_max, pu_lon_min, pu_lon_max fail verifyGroth16Proof
 *    - Mutated anonymous_nullifier or event_epoch_id fail verifyGroth16Proof
 *    - Mismatched anonymousNullifier in ZkLocationProofPackage fails verifyZkLocationProof
 *    - Mismatched eventEpochId in ZkLocationProofPackage fails verifyZkLocationProof
 *    - Non-numeric coordinates, NaN strings, empty strings, null values fail closed
 *    - Array corruption: empty array [], truncated length (<7), non-array types fail closed
 *    - publicSignals[0] != "1" ("0", "2", "-1", "true") strictly fails
 * 3. Python Confidential Verification Backend (`backend/main.py`):
 *    - Genuine proof & signals verify True via verify_groth16_proof
 *    - Forged public_signals[0] == "1" with altered coordinates returns False
 *    - Bit-flipped pi_a, pi_b, pi_c curve points return False
 *    - Non-numeric coordinates and NaN inputs return False
 *    - Truncated or malformed signal arrays return False
 *    - verify_dossier endpoint produces "CRYPTOGRAPHICALLY_VERIFIED" for valid dossier
 *    - verify_dossier endpoint marks tampered Groth16 proof with "ZK_GEOFENCE_PROOF_INVALID"
 *    - verify_dossier detects 1-pixel image tamper (Leaf 1) -> "MERKLE_ROOT_MISMATCH_PIXEL_TAMPER"
 *    - verify_dossier detects 1-character transcript tamper (Leaf 3) -> "MERKLE_ROOT_MISMATCH_PIXEL_TAMPER"
 * 4. Dedicated Forensic Verification Route (`POST /api/verify`):
 *    - Authenticated caller receives 200 with valid: true on genuine dossier
 *    - Tampered Groth16 curve point produces valid: false, ZK_GEOFENCE_PROOF_INVALID
 *    - Forged public signals produce valid: false, ZK_GEOFENCE_PROOF_INVALID
 *    - Tampered Leaf 1 redacted artifact produces valid: false, MERKLE_ROOT_MISMATCH_PIXEL_TAMPER
 *    - Tampered Leaf 3 voice transcript produces valid: false, MERKLE_ROOT_MISMATCH_PIXEL_TAMPER
 *    - Tampered ECDSA attestation signature produces valid: false, MERKLE_ROOT_MISMATCH_PIXEL_TAMPER
 *    - Unauthenticated request is rejected with 401 Unauthorized
 *    - Incomplete dossier payload is rejected with 400 Bad Request
 * 5. Static Source Invariant Audit (Zero Fallback):
 *    - Zero catch-fallback to publicSignals[0] === "1" in zk-verifier.ts or ZeroEyeWorkbench.tsx
 *    - Zero unverified trust of public_signals[0] == "1" in backend/main.py
 */

import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import ts from "typescript";

import {
  generateGroth16GeofenceProof,
  buildAuthoritative8LeafMerkleTree,
  sha256Hex,
} from "../e2e/helpers/crypto-test-utils.mjs";
import {
  createMockSession,
  sessionToAuthHeader,
} from "../e2e/helpers/auth-test-utils.mjs";

const PORT = 3089;
const BASE_URL = `http://localhost:${PORT}`;
const PYTHON_PATH = "/tmp/zeroeye_venv/bin/python3";
const TEMP_MODULE_PATH = path.resolve(
  process.cwd(),
  "tests/stress/.temp_zk_verifier.mjs"
);

// Accredited observer keys matching src/lib/auth/session.ts
const ACCREDITED_OBSERVER_KEY = {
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
};

// Dynamically compile and load src/lib/zk/zk-verifier.ts into project directory
async function loadZkVerifier() {
  const verifierTsPath = path.resolve(process.cwd(), "src/lib/zk/zk-verifier.ts");
  const vkeyPath = path.resolve(process.cwd(), "src/lib/zk/verification_key.json");
  const tsSource = fs.readFileSync(verifierTsPath, "utf-8");
  const vkeyJson = fs.readFileSync(vkeyPath, "utf-8");

  const transpiled = ts.transpileModule(tsSource, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
  });

  const inlinedCode = transpiled.outputText.replace(
    'import verificationKey from "./verification_key.json";',
    `const verificationKey = ${vkeyJson};`
  );

  fs.writeFileSync(TEMP_MODULE_PATH, inlinedCode, "utf-8");
  return await import(TEMP_MODULE_PATH);
}

// Helper to execute Python verification code in backend/main.py via stdin
function runPythonBackend(fnName, inputData) {
  const pyScript = `
import sys, json
sys.path.insert(0, '.')
from backend.main import verify_groth16_proof, verify_dossier

fn_name = sys.argv[1]
data = json.loads(sys.stdin.read())
if fn_name == 'verify_groth16_proof':
    res = verify_groth16_proof(data['proof'], data['signals'])
    print(json.dumps({'valid': res}))
elif fn_name == 'verify_dossier':
    res = verify_dossier(data)
    print(json.dumps(res['audit']))
`;
  const proc = spawnSync(PYTHON_PATH, ["-c", pyScript, fnName], {
    input: JSON.stringify(inputData),
    cwd: process.cwd(),
    encoding: "utf-8",
    timeout: 15000,
  });

  if (proc.status !== 0) {
    throw new Error(`Python execution failed: ${proc.stderr || proc.stdout}`);
  }
  return JSON.parse(proc.stdout.trim());
}

async function fetchWithRetry(url, options = {}, retries = 2) {
  const mergedHeaders = {
    Connection: "close",
    ...(options.headers || {}),
  };
  let lastError;
  for (let i = 0; i <= retries; i++) {
    try {
      return await fetch(url, { ...options, headers: mergedHeaders });
    } catch (err) {
      lastError = err;
      if (i < retries) {
        await new Promise((r) => setTimeout(r, 250 * (i + 1)));
      }
    }
  }
  throw lastError;
}

let verifierModule = null;
let validProof = null;
let validSignals = null;
let sampleDossier = null;
let spawnedServer = null;

describe("Challenger 2 — Milestone 4: Strict Groth16 & Tamper Rejection Stress Test", () => {
  before(async () => {
    // 1. Load actual zk-verifier.ts module
    verifierModule = await loadZkVerifier();
    assert.equal(typeof verifierModule.verifyGroth16Proof, "function");
    assert.equal(typeof verifierModule.verifyZkLocationProof, "function");

    // 2. Generate authoritative inside-geofence Groth16 proof
    // PU 024 Ikeja Ward: Lat [6595000, 6596500], Lon [3341000, 3342500]
    const generated = await generateGroth16GeofenceProof({
      obsLat: 6595820,
      obsLon: 3341790,
      puLatMin: 6595000,
      puLatMax: 6596500,
      puLonMin: 3341000,
      puLonMax: 3342500,
      observerSecretSalt: "9876543210123456789",
      eventEpochId: "2026110601",
    });
    validProof = generated.proof;
    validSignals = generated.publicSignals;

    assert.equal(validSignals[0], "1", "Public signal 0 must be 1 for inside geofence");
    assert.ok(validSignals.length >= 7, "Public signals must have at least 7 items");

    // 3. Construct authoritative test dossier with 8-leaf Merkle tree & accredited key
    const rawRgbaHash = await sha256Hex("GENUINE_RAW_RGBA_FRAME_PIXELS");
    const redactedDataUrl = "data:image/jpeg;base64,GENUINE_REDACTED_EVIDENCE_IMAGE";
    const redactedArtifactSha256 = await sha256Hex(redactedDataUrl);
    const audioRawHash = await sha256Hex("GENUINE_AUDIO_RAW_PCM_SAMPLES");
    const transcriptText = "Ballot box arrived sealed under election police escort.";
    const transcriptSha256 = await sha256Hex(transcriptText);
    const imuMotionHash = await sha256Hex("GENUINE_IMU_60HZ_HUMAN_TREMOR");
    const gnssGeofenceHash = await sha256Hex("GENUINE_GNSS_PU024_POLYGON");
    const deviceAttestationHash = await sha256Hex("GENUINE_HARDWARE_KEY_ATTESTATION");
    const metadataHash = await sha256Hex("GENUINE_INCIDENT_METADATA");

    const preimages = {
      opticalRgbaHash: rawRgbaHash,
      redactedArtifactSha256,
      audioRawHash,
      transcriptSha256,
      imuMotionHash,
      gnssGeofenceHash,
      deviceAttestationHash,
      metadataHash,
    };

    const tree = await buildAuthoritative8LeafMerkleTree(preimages);

    // Sign with accredited observer private key (obs-ikeja-024)
    const subtle = globalThis.crypto.subtle;
    const accreditedPrivateKey = await subtle.importKey(
      "jwk",
      ACCREDITED_OBSERVER_KEY.priv,
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["sign"]
    );
    const sigBuf = await subtle.sign(
      { name: "ECDSA", hash: { name: "SHA-256" } },
      accreditedPrivateKey,
      new TextEncoder().encode(tree.merkleRoot)
    );
    const signatureHex =
      "0x" +
      Array.from(new Uint8Array(sigBuf))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");

    sampleDossier = {
      id: "dossier-stress-m4-001",
      observerId: "obs-ikeja-024",
      pollingUnit: {
        id: "pu-lag-024",
        code: "LA/011/08/024",
        name: "Ward 08 PU 024",
        geofenceScaled: {
          latMin: 6595000,
          latMax: 6596500,
          lonMin: 3341000,
          lonMax: 3342500,
        },
      },
      merkleSeal: {
        leaves: tree.leaves,
        treeLevels: tree.treeLevels,
        merkleRoot: tree.merkleRoot,
        ecdsaSignatureHex: signatureHex,
        ecdsaPublicKeyJwk: ACCREDITED_OBSERVER_KEY.pub,
        rawPixelTensorHash: rawRgbaHash,
        redactedImageDataUrl: redactedDataUrl,
        capturedAtIso: new Date().toISOString(),
      },
      zkLocation: {
        proof: validProof,
        publicSignals: validSignals,
        isInsideGeofence: true,
        anonymousNullifier: validSignals[1],
        eventEpochId: validSignals[6],
      },
      edgeAiTriage: {
        executionTier: "Transformers_JS",
        opticalCategory: "BALLOT_BOX_INTACT",
        opticalConfidence: 0.96,
        voice_transcript: transcriptText,
        voiceTranscript: transcriptText,
        detectedLanguage: "en",
        englishTranslation: transcriptText,
        requiresManualReview: false,
        modelMetrics: { inferenceTimeMs: 120, memoryGated: false },
      },
      smsAnchor: {
        merkleRootPrefix: tree.merkleRoot.slice(0, 10),
        smsPayload160: "ZE:WkUxfExBLzAxMS8wOC8wMjR8RUM4QXwxZTFmMTU0NjVlMDJkYzg1fDM1ODQwODQ2ODM2NjkxfG0zOHg5YQ==",
        timestampIso: new Date().toISOString(),
      },
      verification: null,
      supervisorSignOffs: [],
      syncStatus: "SYNCED_SITUATION_ROOM",
    };

    // 4. Ensure Next.js server on PORT 3089 is running
    let serverReady = false;
    try {
      const probe = await fetch(`${BASE_URL}/api/auth`);
      if (probe.ok || probe.status === 401 || probe.status === 200) {
        serverReady = true;
      }
    } catch {}

    if (!serverReady) {
      spawnedServer = spawn("npx", ["next", "start", "-p", String(PORT)], {
        stdio: "ignore",
        detached: false,
      });

      const start = Date.now();
      while (Date.now() - start < 25000) {
        try {
          const probe = await fetch(`${BASE_URL}/api/auth`);
          if (probe.ok || probe.status === 401 || probe.status === 200) {
            serverReady = true;
            break;
          }
        } catch {}
        await new Promise((r) => setTimeout(r, 400));
      }
    }
    assert.ok(serverReady, `Next.js server on port ${PORT} must be ready`);
  });

  after(() => {
    if (spawnedServer) {
      try {
        spawnedServer.kill("SIGTERM");
      } catch {}
    }
    if (fs.existsSync(TEMP_MODULE_PATH)) {
      try {
        fs.unlinkSync(TEMP_MODULE_PATH);
      } catch {}
    }
  });

  // =========================================================================
  // SUB-SUITE 1: Direct Unit & Stress Testing of src/lib/zk/zk-verifier.ts
  // =========================================================================

  describe("Sub-Suite 1: Direct zk-verifier.ts Groth16 & PublicSignals Verification", () => {
    test("S1.01: Legitimate proof inside geofence mathematically verifies true", async () => {
      const isValid = await verifierModule.verifyGroth16Proof(validSignals, validProof);
      assert.equal(isValid, true, "Valid Groth16 proof must verify true with genuine verification key");
    });

    test("S1.02: verifyZkLocationProof returns valid: true with non-zero verifyTimeMs", async () => {
      const zkPkg = {
        proof: validProof,
        publicSignals: validSignals,
        isInsideGeofence: true,
        anonymousNullifier: validSignals[1],
        eventEpochId: validSignals[6],
      };
      const result = await verifierModule.verifyZkLocationProof(zkPkg);
      assert.equal(result.valid, true, "ZkLocationProofPackage must verify true");
      assert.ok(typeof result.verifyTimeMs === "number" && result.verifyTimeMs >= 0);
    });

    test("S1.03: Forged is_inside_geofence = '1' on altered pu_lat_min fails verification", async () => {
      const forgedSignals = [...validSignals];
      forgedSignals[2] = "7000000"; // Altered PU latitude bound
      assert.equal(forgedSignals[0], "1");

      const isValid = await verifierModule.verifyGroth16Proof(forgedSignals, validProof);
      assert.equal(isValid, false, "Altered pu_lat_min must strictly fail verification");
    });

    test("S1.04: Forged is_inside_geofence = '1' on altered pu_lat_max fails verification", async () => {
      const forgedSignals = [...validSignals];
      forgedSignals[3] = "6500000"; // Lower than valid max
      const isValid = await verifierModule.verifyGroth16Proof(forgedSignals, validProof);
      assert.equal(isValid, false, "Altered pu_lat_max must strictly fail verification");
    });

    test("S1.05: Forged is_inside_geofence = '1' on altered pu_lon_min fails verification", async () => {
      const forgedSignals = [...validSignals];
      forgedSignals[4] = "3350000"; // Altered PU lon bound
      const isValid = await verifierModule.verifyGroth16Proof(forgedSignals, validProof);
      assert.equal(isValid, false, "Altered pu_lon_min must strictly fail verification");
    });

    test("S1.06: Forged is_inside_geofence = '1' on altered pu_lon_max fails verification", async () => {
      const forgedSignals = [...validSignals];
      forgedSignals[5] = "3340000"; // Altered PU lon bound
      const isValid = await verifierModule.verifyGroth16Proof(forgedSignals, validProof);
      assert.equal(isValid, false, "Altered pu_lon_max must strictly fail verification");
    });

    test("S1.07: Altered anonymous_nullifier in publicSignals fails verification", async () => {
      const forgedSignals = [...validSignals];
      forgedSignals[1] = "1111111111111111111111111111111111111111111111111111111111111111";
      const isValid = await verifierModule.verifyGroth16Proof(forgedSignals, validProof);
      assert.equal(isValid, false, "Altered nullifier in publicSignals must fail Groth16 verification");
    });

    test("S1.08: Altered event_epoch_id in publicSignals fails verification", async () => {
      const forgedSignals = [...validSignals];
      forgedSignals[6] = "2026110699"; // Altered epoch
      const isValid = await verifierModule.verifyGroth16Proof(forgedSignals, validProof);
      assert.equal(isValid, false, "Altered epoch in publicSignals must fail Groth16 verification");
    });

    test("S1.09: Mismatched anonymousNullifier in package fails verifyZkLocationProof", async () => {
      const zkPkg = {
        proof: validProof,
        publicSignals: validSignals,
        isInsideGeofence: true,
        anonymousNullifier: "mismatched-nullifier-spoof",
        eventEpochId: validSignals[6],
      };
      const result = await verifierModule.verifyZkLocationProof(zkPkg);
      assert.equal(result.valid, false, "Package nullifier mismatch must fail verifyZkLocationProof");
    });

    test("S1.10: Mismatched eventEpochId in package fails verifyZkLocationProof", async () => {
      const zkPkg = {
        proof: validProof,
        publicSignals: validSignals,
        isInsideGeofence: true,
        anonymousNullifier: validSignals[1],
        eventEpochId: "9999999999", // Mismatched epoch
      };
      const result = await verifierModule.verifyZkLocationProof(zkPkg);
      assert.equal(result.valid, false, "Package epoch mismatch must fail verifyZkLocationProof");
    });

    test("S1.11: Corrupted non-numeric coordinate fails verifyGroth16Proof without crash", async () => {
      const corruptSignals = [...validSignals];
      corruptSignals[2] = "corrupt_non_numeric_lat";
      const isValid = await verifierModule.verifyGroth16Proof(corruptSignals, validProof);
      assert.equal(isValid, false, "Non-numeric coordinate must return false");
    });

    test("S1.12: NaN string coordinate fails verifyGroth16Proof", async () => {
      const corruptSignals = [...validSignals];
      corruptSignals[3] = "NaN";
      const isValid = await verifierModule.verifyGroth16Proof(corruptSignals, validProof);
      assert.equal(isValid, false, "NaN coordinate must return false");
    });

    test("S1.13: Empty string coordinate fails verifyGroth16Proof", async () => {
      const corruptSignals = [...validSignals];
      corruptSignals[4] = "";
      const isValid = await verifierModule.verifyGroth16Proof(corruptSignals, validProof);
      assert.equal(isValid, false, "Empty string coordinate must return false");
    });

    test("S1.14: Null or undefined coordinate fails verifyGroth16Proof", async () => {
      const corruptSignals = [...validSignals];
      corruptSignals[5] = null;
      const isValid = await verifierModule.verifyGroth16Proof(corruptSignals, validProof);
      assert.equal(isValid, false, "Null coordinate must return false");
    });

    test("S1.15: Non-numeric epoch ID fails verifyGroth16Proof", async () => {
      const corruptSignals = [...validSignals];
      corruptSignals[6] = "epoch_xyz";
      const isValid = await verifierModule.verifyGroth16Proof(corruptSignals, validProof);
      assert.equal(isValid, false, "Non-numeric epoch must return false");
    });

    test("S1.16: Empty publicSignals array [] fails verifyGroth16Proof", async () => {
      const isValid = await verifierModule.verifyGroth16Proof([], validProof);
      assert.equal(isValid, false, "Empty publicSignals must return false");
    });

    test("S1.17: Truncated publicSignals (< 7 items) fails verifyGroth16Proof", async () => {
      for (const len of [1, 2, 4, 6]) {
        const truncated = validSignals.slice(0, len);
        const isValid = await verifierModule.verifyGroth16Proof(truncated, validProof);
        assert.equal(isValid, false, `publicSignals length ${len} must return false`);
      }
    });

    test("S1.18: Non-array publicSignals (null, object, number, string) fails verifyGroth16Proof", async () => {
      assert.equal(await verifierModule.verifyGroth16Proof(null, validProof), false);
      assert.equal(await verifierModule.verifyGroth16Proof(undefined, validProof), false);
      assert.equal(await verifierModule.verifyGroth16Proof("1", validProof), false);
      assert.equal(await verifierModule.verifyGroth16Proof({ 0: "1" }, validProof), false);
    });

    test("S1.19: publicSignals[0] != '1' ('0', '2', '-1', 'true') strictly fails", async () => {
      for (const badVal of ["0", "2", "-1", "true", "false", ""]) {
        const signals = [...validSignals];
        signals[0] = badVal;
        const isValid = await verifierModule.verifyGroth16Proof(signals, validProof);
        assert.equal(isValid, false, `Signal[0] = '${badVal}' must fail verification`);
      }
    });

    test("S1.20: Tampered curve point pi_a[0] strictly fails verifyGroth16Proof", async () => {
      const tampered = {
        ...validProof,
        pi_a: [
          "99999999999999999999999999999999999999999999999999",
          validProof.pi_a[1],
          validProof.pi_a[2],
        ],
      };
      const isValid = await verifierModule.verifyGroth16Proof(validSignals, tampered);
      assert.equal(isValid, false, "Tampered pi_a[0] curve point must fail verification");
    });

    test("S1.21: Tampered curve point pi_a[1] strictly fails verifyGroth16Proof", async () => {
      const tampered = {
        ...validProof,
        pi_a: [
          validProof.pi_a[0],
          "88888888888888888888888888888888888888888888888888",
          validProof.pi_a[2],
        ],
      };
      const isValid = await verifierModule.verifyGroth16Proof(validSignals, tampered);
      assert.equal(isValid, false, "Tampered pi_a[1] curve point must fail verification");
    });

    test("S1.22: Tampered G2 curve point pi_b[0][0] strictly fails verifyGroth16Proof", async () => {
      const tampered = {
        ...validProof,
        pi_b: [
          ["77777777777777777777777777777777777777777777777777", validProof.pi_b[0][1]],
          [validProof.pi_b[1][0], validProof.pi_b[1][1]],
          [validProof.pi_b[2][0], validProof.pi_b[2][1]],
        ],
      };
      const isValid = await verifierModule.verifyGroth16Proof(validSignals, tampered);
      assert.equal(isValid, false, "Tampered pi_b[0][0] curve point must fail verification");
    });

    test("S1.23: Tampered G2 curve point pi_b[1][1] strictly fails verifyGroth16Proof", async () => {
      const tampered = {
        ...validProof,
        pi_b: [
          [validProof.pi_b[0][0], validProof.pi_b[0][1]],
          [validProof.pi_b[1][0], "66666666666666666666666666666666666666666666666666"],
          [validProof.pi_b[2][0], validProof.pi_b[2][1]],
        ],
      };
      const isValid = await verifierModule.verifyGroth16Proof(validSignals, tampered);
      assert.equal(isValid, false, "Tampered pi_b[1][1] curve point must fail verification");
    });

    test("S1.24: Tampered G1 curve point pi_c[0] strictly fails verifyGroth16Proof", async () => {
      const tampered = {
        ...validProof,
        pi_c: [
          "55555555555555555555555555555555555555555555555555",
          validProof.pi_c[1],
          validProof.pi_c[2],
        ],
      };
      const isValid = await verifierModule.verifyGroth16Proof(validSignals, tampered);
      assert.equal(isValid, false, "Tampered pi_c[0] curve point must fail verification");
    });

    test("S1.25: Non-field alphanumeric string in pi_a[0] fails closed without crashing", async () => {
      const tampered = {
        ...validProof,
        pi_a: ["NOT_A_VALID_BN128_POINT", validProof.pi_a[1], validProof.pi_a[2]],
      };
      const isValid = await verifierModule.verifyGroth16Proof(validSignals, tampered);
      assert.equal(isValid, false, "Alphanumeric string in curve point must return false");
    });

    test("S1.26: Empty arrays for pi_a, pi_b, or pi_c fail verifyGroth16Proof", async () => {
      assert.equal(await verifierModule.verifyGroth16Proof(validSignals, { ...validProof, pi_a: [] }), false);
      assert.equal(await verifierModule.verifyGroth16Proof(validSignals, { ...validProof, pi_b: [] }), false);
      assert.equal(await verifierModule.verifyGroth16Proof(validSignals, { ...validProof, pi_c: [] }), false);
    });

    test("S1.27: Null, undefined, or malformed proof objects fail verifyGroth16Proof", async () => {
      assert.equal(await verifierModule.verifyGroth16Proof(validSignals, null), false);
      assert.equal(await verifierModule.verifyGroth16Proof(validSignals, undefined), false);
      assert.equal(await verifierModule.verifyGroth16Proof(validSignals, "string-proof"), false);
      assert.equal(await verifierModule.verifyGroth16Proof(validSignals, {}), false);
    });

    test("S1.28: Invalid custom verification key fails closed (false)", async () => {
      const invalidVKey = { protocol: "groth16", curve: "bn128", nPublic: 7, IC: [] };
      const isValid = await verifierModule.verifyGroth16Proof(validSignals, validProof, invalidVKey);
      assert.equal(isValid, false, "Corrupt verification key must fail closed with false");
    });
  });

  // =========================================================================
  // SUB-SUITE 2: Python Backend Groth16 & Tamper Verification (backend/main.py)
  // =========================================================================

  describe("Sub-Suite 2: Python Backend Groth16 & Tamper Verification", () => {
    test("S2.01: Python verify_groth16_proof returns True for legitimate proof", () => {
      const out = runPythonBackend("verify_groth16_proof", {
        proof: validProof,
        signals: validSignals,
      });
      assert.equal(out.valid, true, "Python backend must verify legitimate Groth16 proof as True");
    });

    test("S2.02: Python verify_groth16_proof returns False on forged pu_lat_min", () => {
      const forged = [...validSignals];
      forged[2] = "7000000";
      const out = runPythonBackend("verify_groth16_proof", {
        proof: validProof,
        signals: forged,
      });
      assert.equal(out.valid, false, "Python backend must reject altered pu_lat_min");
    });

    test("S2.03: Python verify_groth16_proof returns False on bit-flipped pi_a", () => {
      const tampered = {
        ...validProof,
        pi_a: [
          "12345678901234567890123456789012345678901234567890",
          validProof.pi_a[1],
          validProof.pi_a[2],
        ],
      };
      const out = runPythonBackend("verify_groth16_proof", {
        proof: tampered,
        signals: validSignals,
      });
      assert.equal(out.valid, false, "Python backend must reject tampered pi_a");
    });

    test("S2.04: Python verify_groth16_proof returns False on non-numeric or NaN coordinates", () => {
      const corrupt = [...validSignals];
      corrupt[3] = "corrupt_lat";
      const out = runPythonBackend("verify_groth16_proof", {
        proof: validProof,
        signals: corrupt,
      });
      assert.equal(out.valid, false, "Python backend must reject non-numeric coordinates");
    });

    test("S2.05: Python verify_groth16_proof returns False on truncated signals array", () => {
      const out = runPythonBackend("verify_groth16_proof", {
        proof: validProof,
        signals: ["1", "nullifier", "6595000"],
      });
      assert.equal(out.valid, false, "Python backend must reject truncated signals array");
    });

    test("S2.06: Python verify_dossier endpoint marks legitimate dossier CRYPTOGRAPHICALLY_VERIFIED", () => {
      const freshDossier = JSON.parse(JSON.stringify(sampleDossier));
      const out = runPythonBackend("verify_dossier", freshDossier);
      assert.equal(out.zkProofValid, true);
      assert.equal(out.merkleRootValid, true);
      assert.equal(out.overallStatus, "CRYPTOGRAPHICALLY_VERIFIED");
    });

    test("S2.07: Python verify_dossier endpoint marks tampered Groth16 proof ZK_GEOFENCE_PROOF_INVALID", () => {
      const tamperedDossier = JSON.parse(JSON.stringify(sampleDossier));
      tamperedDossier.zkLocation.proof.pi_a[0] = "99999999999999999999999999999999999999999999999999";
      tamperedDossier.id = "dossier-tampered-zk-py";

      const out = runPythonBackend("verify_dossier", tamperedDossier);
      assert.equal(out.zkProofValid, false, "Python verify_dossier must flag zkProofValid as False");
      assert.equal(out.overallStatus, "ZK_GEOFENCE_PROOF_INVALID");
    });

    test("S2.08: Python verify_dossier detects 1-pixel tampering on Leaf 1 redacted image", () => {
      const tamperedDossier = JSON.parse(JSON.stringify(sampleDossier));
      tamperedDossier.merkleSeal.redactedImageDataUrl =
        tamperedDossier.merkleSeal.redactedImageDataUrl + "_tampered_pixel";
      tamperedDossier.id = "dossier-tampered-img-py";

      const out = runPythonBackend("verify_dossier", tamperedDossier);
      assert.equal(out.merkleRootValid, false, "Merkle validation must fail on tampered Leaf 1");
      assert.equal(out.pixelTamperDetected, true);
      assert.equal(out.overallStatus, "MERKLE_ROOT_MISMATCH_PIXEL_TAMPER");
    });

    test("S2.09: Python verify_dossier detects 1-character tampering on Leaf 3 voice transcript", () => {
      const tamperedDossier = JSON.parse(JSON.stringify(sampleDossier));
      tamperedDossier.edgeAiTriage.voice_transcript =
        "Ballot box arrived UNSEALED under election police escort.";
      tamperedDossier.id = "dossier-tampered-tx-py";

      const out = runPythonBackend("verify_dossier", tamperedDossier);
      assert.equal(out.merkleRootValid, false, "Merkle validation must fail on tampered Leaf 3");
      assert.equal(out.pixelTamperDetected, true);
      assert.equal(out.overallStatus, "MERKLE_ROOT_MISMATCH_PIXEL_TAMPER");
    });
  });

  // =========================================================================
  // SUB-SUITE 3: Dedicated Next.js Forensic Verification Route (POST /api/verify)
  // =========================================================================

  describe("Sub-Suite 3: Next.js Dedicated Forensic Route (/api/verify)", () => {
    test("S3.01: Authenticated POST /api/verify with legitimate dossier returns valid: true", async () => {
      const session = createMockSession({ role: "OBSERVER" });
      const authHeader = sessionToAuthHeader(session);
      const freshDossier = JSON.parse(JSON.stringify(sampleDossier));

      const res = await fetchWithRetry(`${BASE_URL}/api/verify`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: authHeader,
        },
        body: JSON.stringify({ dossier: freshDossier }),
      });

      const text = await res.text();
      let data = null;
      try {
        data = JSON.parse(text);
      } catch {}

      assert.equal(res.status, 200);
      assert.equal(data?.valid, true);
      assert.equal(data.audit.overallStatus, "CRYPTOGRAPHICALLY_VERIFIED");
      assert.equal(data.audit.zkProofValid, true);
      assert.equal(data.audit.merkleRootValid, true);
      assert.equal(data.audit.leafPreimagesValid, true);
      assert.equal(data.audit.pixelTamperDetected, false);
    });

    test("S3.02: Authenticated POST /api/verify with bit-flipped pi_a fails strictly with ZK_GEOFENCE_PROOF_INVALID", async () => {
      const session = createMockSession({ role: "AUDITOR" });
      const authHeader = sessionToAuthHeader(session);

      const tamperedDossier = JSON.parse(JSON.stringify(sampleDossier));
      tamperedDossier.zkLocation.proof.pi_a[0] =
        "12345678901234567890123456789012345678901234567890";

      const res = await fetchWithRetry(`${BASE_URL}/api/verify`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: authHeader,
        },
        body: JSON.stringify({ dossier: tamperedDossier }),
      });

      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.valid, false, "Tampered Groth16 proof must result in valid: false");
      assert.equal(data.audit.zkProofValid, false);
      assert.equal(data.audit.overallStatus, "ZK_GEOFENCE_PROOF_INVALID");
    });

    test("S3.03: Authenticated POST /api/verify with forged publicSignals fails with ZK_GEOFENCE_PROOF_INVALID", async () => {
      const session = createMockSession({ role: "SUPERVISOR" });
      const authHeader = sessionToAuthHeader(session);

      const tamperedDossier = JSON.parse(JSON.stringify(sampleDossier));
      // Attacker changes puLatMin after proof generation
      tamperedDossier.zkLocation.publicSignals[2] = "7000000";

      const res = await fetchWithRetry(`${BASE_URL}/api/verify`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: authHeader,
        },
        body: JSON.stringify({ dossier: tamperedDossier }),
      });

      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.valid, false, "Forged publicSignals must result in valid: false");
      assert.equal(data.audit.zkProofValid, false);
      assert.equal(data.audit.overallStatus, "ZK_GEOFENCE_PROOF_INVALID");
    });

    test("S3.04: Authenticated POST /api/verify with tampered Leaf 1 redacted image fails MERKLE_ROOT_MISMATCH_PIXEL_TAMPER", async () => {
      const session = createMockSession({ role: "AUDITOR" });
      const authHeader = sessionToAuthHeader(session);

      const tamperedDossier = JSON.parse(JSON.stringify(sampleDossier));
      tamperedDossier.merkleSeal.redactedImageDataUrl =
        tamperedDossier.merkleSeal.redactedImageDataUrl + "_modified";

      const res = await fetchWithRetry(`${BASE_URL}/api/verify`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: authHeader,
        },
        body: JSON.stringify({ dossier: tamperedDossier }),
      });

      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.valid, false);
      assert.equal(data.audit.pixelTamperDetected, true);
      assert.equal(data.audit.overallStatus, "MERKLE_ROOT_MISMATCH_PIXEL_TAMPER");
    });

    test("S3.05: Authenticated POST /api/verify with tampered Leaf 3 voice transcript fails MERKLE_ROOT_MISMATCH_PIXEL_TAMPER", async () => {
      const session = createMockSession({ role: "ADMIN" });
      const authHeader = sessionToAuthHeader(session);

      const tamperedDossier = JSON.parse(JSON.stringify(sampleDossier));
      tamperedDossier.edgeAiTriage.voice_transcript =
        "Ballot box arrived UNSEALED with broken hinges.";

      const res = await fetchWithRetry(`${BASE_URL}/api/verify`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: authHeader,
        },
        body: JSON.stringify({ dossier: tamperedDossier }),
      });

      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.valid, false);
      assert.equal(data.audit.pixelTamperDetected, true);
      assert.equal(data.audit.overallStatus, "MERKLE_ROOT_MISMATCH_PIXEL_TAMPER");
    });

    test("S3.06: Authenticated POST /api/verify with tampered ECDSA signature fails MERKLE_ROOT_MISMATCH_PIXEL_TAMPER", async () => {
      const session = createMockSession({ role: "OBSERVER" });
      const authHeader = sessionToAuthHeader(session);

      const tamperedDossier = JSON.parse(JSON.stringify(sampleDossier));
      tamperedDossier.merkleSeal.ecdsaSignatureHex =
        `${tamperedDossier.merkleSeal.ecdsaSignatureHex.slice(0, -6)}dead00`;

      const res = await fetchWithRetry(`${BASE_URL}/api/verify`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: authHeader,
        },
        body: JSON.stringify({ dossier: tamperedDossier }),
      });

      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.valid, false);
      assert.equal(data.audit.ecdsaSignatureValid, false);
      assert.equal(data.audit.overallStatus, "MERKLE_ROOT_MISMATCH_PIXEL_TAMPER");
    });

    test("S3.07: Unauthenticated request to /api/verify returns 401 Unauthorized", async () => {
      const res = await fetchWithRetry(`${BASE_URL}/api/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dossier: sampleDossier }),
      });
      assert.equal(res.status, 401, "Unauthenticated POST /api/verify must be rejected with 401");
    });

    test("S3.08: Incomplete payload to /api/verify returns 400 Bad Request", async () => {
      const session = createMockSession({ role: "OBSERVER" });
      const authHeader = sessionToAuthHeader(session);

      const res = await fetchWithRetry(`${BASE_URL}/api/verify`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: authHeader,
        },
        body: JSON.stringify({}),
      });
      assert.equal(res.status, 400, "Missing dossier must be rejected with 400");
    });
  });

  // =========================================================================
  // SUB-SUITE 4: Static Source Code Invariant Audit (Zero Fallback)
  // =========================================================================

  describe("Sub-Suite 4: Zero Fallback Verification Architecture", () => {
    test("S4.01: src/lib/zk/zk-verifier.ts strictly fails closed on error (returns false, no fallback)", () => {
      const verifierPath = path.resolve(process.cwd(), "src/lib/zk/zk-verifier.ts");
      const src = fs.readFileSync(verifierPath, "utf-8");

      assert.ok(
        src.includes("snarkjs.groth16.verify"),
        "zk-verifier.ts must execute snarkjs.groth16.verify"
      );
      assert.ok(
        !src.includes("return true") ||
          /return Boolean\(isValid\)/.test(src) ||
          /return \{ valid: Boolean/.test(src),
        "zk-verifier.ts must not have unconditional true returns"
      );
      // Ensure all catch blocks return false
      const catchMatches = src.match(/catch\s*\{[^}]*\}/g) || [];
      for (const block of catchMatches) {
        assert.ok(
          block.includes("return false") || block.includes("valid: false"),
          "Every catch block in zk-verifier.ts must fail closed returning false"
        );
      }
    });

    test("S4.02: src/components/ZeroEyeWorkbench.tsx does not catch-fallback to publicSignals[0] === '1'", () => {
      const workbenchPath = path.resolve(process.cwd(), "src/components/ZeroEyeWorkbench.tsx");
      const src = fs.readFileSync(workbenchPath, "utf-8");

      const hasCatchFallback =
        /catch\s*\{[^}]*publicSignals\??\.\[0\]\s*===?\s*["']1["']/m.test(src);
      assert.ok(
        !hasCatchFallback,
        "ZeroEyeWorkbench.tsx must NEVER catch-fallback to publicSignals[0] === '1'"
      );
    });

    test("S4.03: backend/main.py does not contain unverified trust of public_signals[0] == '1'", () => {
      const backendPath = path.resolve(process.cwd(), "backend/main.py");
      const pySrc = fs.readFileSync(backendPath, "utf-8");

      const hasUnverifiedTrust =
        pySrc.includes('str(public_signals[0]) == "1"') &&
        !pySrc.includes("verify_groth16_proof");
      assert.ok(
        !hasUnverifiedTrust,
        "backend/main.py must not trust public_signals without verify_groth16_proof"
      );
    });

    test("S4.04: situation-room-store.ts strictly gates verification on verifyZkLocationProof", () => {
      const storePath = path.resolve(process.cwd(), "src/lib/server/situation-room-store.ts");
      const src = fs.readFileSync(storePath, "utf-8");

      assert.ok(
        src.includes("verifyZkLocationProof"),
        "situation-room-store.ts must invoke verifyZkLocationProof"
      );
      assert.ok(
        src.includes("ZK_GEOFENCE_PROOF_INVALID"),
        "situation-room-store.ts must set ZK_GEOFENCE_PROOF_INVALID upon ZK failure"
      );
    });
  });
});
