import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import * as snarkjs from "snarkjs";
import * as ort from "onnxruntime-web";

const ROOT = process.cwd();
const PORT = 3199;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const TEST_STORE_FILE = path.join(ROOT, "data", `.dod_verify_store_${Date.now()}.json`);

function bytesToHex(bytes) {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function sha256Hex(data) {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return bytesToHex(new Uint8Array(digest));
}

async function generateEcdsaKeyPair() {
  const kp = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign", "verify"]
  );
  const rawPub = await crypto.subtle.exportKey("jwk", kp.publicKey);
  return {
    privateKey: kp.privateKey,
    publicKeyJwk: {
      kty: "EC",
      crv: "P-256",
      x: rawPub.x,
      y: rawPub.y,
      ext: true,
      key_ops: ["verify"],
    },
  };
}

async function signData(privateKey, text) {
  const sig = await crypto.subtle.sign(
    { name: "ECDSA", hash: { name: "SHA-256" } },
    privateKey,
    new TextEncoder().encode(text)
  );
  return `0x${bytesToHex(new Uint8Array(sig))}`;
}

async function buildSignedDossier({
  id,
  pu,
  proofPu,
  obsLat,
  obsLon,
  epochId,
  salt,
  keyPair,
  transcript,
}) {
  const { proof, publicSignals } = await snarkjs.groth16.fullProve(
    {
      obs_lat: String(Math.round(obsLat * 1_000_000)),
      obs_lon: String(Math.round(obsLon * 1_000_000)),
      observer_secret_salt: salt,
      pu_lat_min: String(proofPu.latMinScaled),
      pu_lat_max: String(proofPu.latMaxScaled),
      pu_lon_min: String(proofPu.lonMinScaled),
      pu_lon_max: String(proofPu.lonMaxScaled),
      event_epoch_id: epochId,
    },
    path.join(ROOT, "public", "zk", "zk_location.wasm"),
    path.join(ROOT, "public", "zk", "zk_location_final.zkey")
  );

  const redactedDataUrl = "data:image/jpeg;base64,ZEROEYE_TEST_REDACTED_FRAME";
  const preimages = {
    opticalRgbaHash: await sha256Hex("RAW_RGBA_" + id),
    redactedArtifactSha256: await sha256Hex(redactedDataUrl),
    audioRawHash: await sha256Hex("AUDIO_" + id),
    transcriptSha256: await sha256Hex(transcript),
    imuMotionHash: await sha256Hex("IMU_" + id),
    gnssGeofenceHash: await sha256Hex(JSON.stringify(pu)),
    deviceAttestationHash: await sha256Hex("DEV_" + id),
    metadataHash: await sha256Hex("META_" + id),
  };

  const keys = Object.keys(preimages);
  const leaves = [];
  for (let i = 0; i < 8; i++) {
    const key = keys[i];
    const preimage = preimages[key];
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

  let level = leaves.map((l) => l.leafHashHex);
  const treeLevels = [[...level]];
  while (level.length > 1) {
    const next = [];
    for (let i = 0; i < level.length; i += 2) {
      next.push(await sha256Hex(`${level[i]}${level[i + 1] ?? level[i]}`));
    }
    treeLevels.push(next);
    level = next;
  }
  const merkleRoot = `0x${level[0]}`;
  const ecdsaSignatureHex = await signData(keyPair.privateKey, merkleRoot);

  const cleanRoot = merkleRoot.replace(/^0x/, "").slice(0, 16);
  const smsPayload160 = `ZE:${Buffer.from(`ZE1|${pu.code}|BVAS|${cleanRoot}|${String(publicSignals[1]).slice(0, 14)}|abc`).toString("base64")}`.slice(0, 160);

  return {
    id,
    pollingUnit: pu,
    gpsSource: "HARDWARE_GNSS",
    merkleSeal: {
      leaves,
      treeLevels,
      merkleRoot,
      ecdsaSignatureHex,
      ecdsaPublicKeyJwk: keyPair.publicKeyJwk,
      rawPixelTensorHash: `0x${preimages.opticalRgbaHash}`,
      redactedImageDataUrl: redactedDataUrl,
      pixelDimension: { width: 640, height: 480 },
      capturedAtIso: new Date().toISOString(),
      leafPreimages: preimages,
    },
    zkLocation: {
      proof,
      publicSignals,
      isInsideGeofence: publicSignals[0] === "1",
      anonymousNullifier: String(publicSignals[1]),
      eventEpochId: String(publicSignals[6]),
      puBoundingBoxScaled: {
        latMin: String(publicSignals[2]),
        latMax: String(publicSignals[3]),
        lonMin: String(publicSignals[4]),
        lonMax: String(publicSignals[5]),
      },
      proveTimeMs: 420,
      circuitType: "Groth16-bn128-Circom-2.2",
    },
    sensorLiveness: {
      sampleCount: 64,
      samplingRateHz: 60,
      microTremorVariance: 0.14,
      moireFftPeakRatio: 0.06,
      isLiveHumanHand: true,
      screenRecaptureSuspected: false,
      telemetrySource: "HARDWARE_MEMS",
    },
    edgeAiTriage: {
      incident_category: "BVAS_Technical_Issue",
      observational_label: "Biometric Accreditation Device Technical Anomaly Flagged",
      confidence: 0.89,
      predictedSeverity: 3.1,
      severityLabel: "High",
      lowConfidenceFallback: false,
      estimated_crowd_density: "Medium",
      ec8a_form_detected: false,
      electoral_act_section: "Electoral Act 2022 § 47(2)–(3)",
      voice_language: "Nigerian Pidgin",
      voice_transcript: transcript,
      english_translation: transcript,
      pii_redaction: {
        facesBlurred: 1,
        pvcVinsRedacted: 0,
        redactionTimeMs: 12.1,
        detectionBackend: "ONNX_UltraFace_RFB320",
      },
      executionTier: "ONNX_WASM",
      deviceMemoryGb: 4,
    },
    smsAnchor: {
      smsPayload160,
      charLength: smsPayload160.length,
      anchoredAtIso: new Date().toISOString(),
      merkleRootPrefix: `0x${cleanRoot}`,
      nullifierPrefix: String(publicSignals[1]).slice(0, 14),
      puCode: pu.code,
    },
    hitlStatus: "PENDING_SUPERVISOR_REVIEW",
    supervisorSignOffs: [],
    syncStatus: "SYNCED_SITUATION_ROOM",
  };
}

async function waitForServer(timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${BASE_URL}/api/auth`);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error("Next.js server failed to start within timeout.");
}

async function runOnnxChecks() {
  console.log("1. Verifying Real Trained ONNX Triage + UltraFace-RFB-320 ONNX Models...");
  const triageBytes = fs.readFileSync(path.join(ROOT, "public", "models", "zeroeye-classifier.onnx"));
  assert(triageBytes.length > 50000, "Triage ONNX should contain real learned weights (>50KB)");
  const vocab = JSON.parse(
    fs.readFileSync(path.join(ROOT, "src", "lib", "ai", "triage-vocab.json"), "utf-8")
  );
  const triageSess = await ort.InferenceSession.create(new Uint8Array(triageBytes), {
    executionProviders: ["wasm"],
  });

  // Vectorize a real Hausa BVAS incident
  const text = "na'urar bvas ta ki yin aiki domin tantance yatsun masu zabe";
  const norm = text.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9'\s-]+/g, " ").replace(/\s+/g, " ").trim();
  const vec = new Float32Array(vocab.featureDim);
  const tokens = norm.match(/[a-z0-9']{2,}/g) ?? [];
  const wCounts = new Map();
  for (let i = 0; i < tokens.length; i++) {
    if (vocab.wordVocab[tokens[i]] !== undefined) wCounts.set(vocab.wordVocab[tokens[i]], (wCounts.get(vocab.wordVocab[tokens[i]]) ?? 0) + 1);
    if (i + 1 < tokens.length && vocab.wordVocab[`${tokens[i]} ${tokens[i + 1]}`] !== undefined) {
      const bi = vocab.wordVocab[`${tokens[i]} ${tokens[i + 1]}`];
      wCounts.set(bi, (wCounts.get(bi) ?? 0) + 1);
    }
  }
  const cCounts = new Map();
  for (const w of norm.split(/\s+/)) {
    const padded = ` ${w} `;
    for (let n = 3; n <= 5; n++) {
      for (let i = 0; i <= padded.length - n; i++) {
        const idx = vocab.charVocab[padded.slice(i, i + n)];
        if (idx !== undefined) cCounts.set(idx, (cCounts.get(idx) ?? 0) + 1);
      }
    }
  }
  let sq = 0;
  wCounts.forEach((tf, idx) => { const v = (1 + Math.log(tf)) * vocab.wordIdf[idx]; vec[idx] = v; sq += v * v; });
  cCounts.forEach((tf, idx) => { const v = (1 + Math.log(tf)) * vocab.charIdf[idx]; vec[vocab.wordDim + idx] = v; sq += v * v; });
  const inv = 1 / Math.sqrt(sq);
  for (let i = 0; i < vocab.featureDim - 3; i++) vec[i] *= inv;

  const triageOut = await triageSess.run({ features: new ort.Tensor("float32", vec, [1, vocab.featureDim]) });
  const probs = Array.from(triageOut.probabilities.data);
  const topIdx = probs.indexOf(Math.max(...probs));
  const predCat = vocab.categories[topIdx];
  const predSev = triageOut.severity.data[0];
  assert.equal(predCat, "BVAS_Technical_Issue", `Expected BVAS_Technical_Issue for Hausa BVAS text, got ${predCat}`);
  assert(predSev >= 2.0 && predSev <= 4.0, `Expected high severity for BVAS failure, got ${predSev}`);
  console.log(`   ✅ Trained ONNX Triage verified (Hausa BVAS -> ${predCat}, conf=${probs[topIdx].toFixed(3)}, sev=${predSev.toFixed(2)}/4)`);

  // Verify UltraFace-RFB-320 ONNX
  const faceBytes = fs.readFileSync(path.join(ROOT, "public", "models", "ultraface-rfb-320.onnx"));
  const faceSess = await ort.InferenceSession.create(new Uint8Array(faceBytes), {
    executionProviders: ["wasm"],
  });
  const faceOut = await faceSess.run({
    input: new ort.Tensor("float32", new Float32Array(1 * 3 * 240 * 320), [1, 3, 240, 320]),
  });
  assert.deepEqual(faceOut.scores.dims, [1, 4420, 2]);
  assert.deepEqual(faceOut.boxes.dims, [1, 4420, 4]);
  console.log("   ✅ UltraFace-RFB-320 ONNX (1.3 MB) verified cleanly");
}

async function runServerSecurityAndFlowChecks() {
  console.log("2. Starting Production Next.js Server & Verifying Security/Auth/ZK/HITL Gates...");
  const server = spawn("npx", ["next", "start", "-p", String(PORT)], {
    cwd: ROOT,
    env: {
      ...process.env,
      ZEROEYE_STORAGE_FILE: TEST_STORE_FILE,
      ZEROEYE_SESSION_SECRET: "dod-verification-hmac-secret-2026",
    },
    stdio: "pipe",
  });

  try {
    await waitForServer();

    // A. POST /api/auth bypass must be permanently closed (405)
    const bypassRes = await fetch(`${BASE_URL}/api/auth`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: "ADMIN" }),
    });
    assert.equal(bypassRes.status, 405, "POST /api/auth must return 405 Method Not Allowed");
    console.log("   ✅ POST /api/auth unauthenticated minting blocked (405)");

    // B. Unsigned legacy zeroeye_jwt_ forged token must return 401
    const forgedB64 = Buffer.from(
      JSON.stringify({
        userId: "ADMIN-SYS-001",
        role: "ADMIN",
        expiresAt: new Date(Date.now() + 3600000).toISOString(),
      })
    ).toString("base64");
    const forgedRes = await fetch(`${BASE_URL}/api/dossiers`, {
      headers: { Authorization: `Bearer zeroeye_jwt_${forgedB64}` },
    });
    assert.equal(forgedRes.status, 401, "Forged unsigned Base64 token must be rejected with 401");

    // C. Tampered HMAC v2 token must return 401
    const tamperedHmacRes = await fetch(`${BASE_URL}/api/dossiers`, {
      headers: { Authorization: `Bearer zeroeye_v2.${forgedB64}.invalid_hmac_signature` },
    });
    assert.equal(tamperedHmacRes.status, 401, "Tampered HMAC token must be rejected with 401");
    console.log("   ✅ Forged unsigned & tampered HMAC tokens rejected (401)");

    // D. Anonymous-by-default enrollment (zero VIN / zero identity) + private-key rejection
    const obsKp = await generateEcdsaKeyPair();
    const privRejectRes = await fetch(`${BASE_URL}/api/auth/enroll`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "ANONYMOUS_DEVICE",
        publicKeyJwk: { ...obsKp.publicKeyJwk, d: "LEAKED_PRIVATE_SCALAR" },
      }),
    });
    assert.equal(privRejectRes.status, 400, "Private key transmission must be rejected with 400");

    // Deprecated CITIZEN_VIN mode must be rejected (zero voter IDs collected)
    const vinRejectRes = await fetch(`${BASE_URL}/api/auth/enroll`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "CITIZEN_VIN",
        vinCommitmentHash: "a".repeat(64),
        publicKeyJwk: obsKp.publicKeyJwk,
      }),
    });
    assert.equal(vinRejectRes.status, 400, "Deprecated CITIZEN_VIN mode must be rejected");

    const enrollRes = await fetch(`${BASE_URL}/api/auth/enroll`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "ANONYMOUS_DEVICE",
        publicKeyJwk: obsKp.publicKeyJwk,
      }),
    });
    assert.equal(enrollRes.status, 200);
    const { token: obsToken } = await enrollRes.json();
    assert(obsToken.startsWith("zeroeye_v2."), "Expected HMAC-signed v2 session token");
    console.log("   ✅ Anonymous zero-identity enrollment, VIN removal & private-key rejection verified");

    // Sample dossier endpoint for /verifier 1-click judge testing
    const sampleRes = await fetch(`${BASE_URL}/api/sample-dossier`);
    assert.equal(sampleRes.status, 200);
    const { dossier: sampleDossier } = await sampleRes.json();
    assert(sampleDossier?.id && sampleDossier?.zkLocation?.proof, "Sample dossier must be valid");
    console.log("   ✅ GET /api/sample-dossier verified for 1-click Forensic Verifier");

    // Fetch authoritative PUs
    const puRes = await fetch(`${BASE_URL}/api/polling-units`);
    const { pollingUnits } = await puRes.json();
    const puLagos = pollingUnits[0];
    const puAbuja = pollingUnits[1];

    // E. Wrong Polling Unit binding attack: prove Lagos PU 024, claim Abuja PU 011
    const wrongPuDossier = await buildSignedDossier({
      id: "ZE-DOD-WRONG-PU-001",
      pu: puAbuja,
      proofPu: puLagos,
      obsLat: puLagos.centerLat,
      obsLon: puLagos.centerLon,
      epochId: "2026112701",
      salt: "111222333444555",
      keyPair: obsKp,
      transcript: "BVAS machine no gree capture fingerprint for this polling unit.",
    });
    const wrongPuVerify = await fetch(`${BASE_URL}/api/verify`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${obsToken}`,
      },
      body: JSON.stringify({ dossier: wrongPuDossier }),
    });
    const wrongPuAudit = await wrongPuVerify.json();
    assert.equal(wrongPuAudit.valid, false, "Proof bound to wrong PU must fail verification");
    assert.equal(wrongPuAudit.audit.overallStatus, "ZK_GEOFENCE_PROOF_INVALID");
    assert.equal(wrongPuAudit.audit.zkPollingUnitBound, false);
    console.log("   ✅ Server-side ZK Polling Unit bounds mismatch rejected");

    // F. Valid dossier WITHOUT pre-registered SMS anchor -> smsAnchorMatched MUST be false
    const unanchoredDossier = await buildSignedDossier({
      id: "ZE-DOD-VALID-001",
      pu: puLagos,
      proofPu: puLagos,
      obsLat: puLagos.centerLat,
      obsLon: puLagos.centerLon,
      epochId: "2026112701",
      salt: "111222333444555",
      keyPair: obsKp,
      transcript: "BVAS machine no gree capture fingerprint for this polling unit.",
    });
    const uploadRes1 = await fetch(`${BASE_URL}/api/dossiers`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${obsToken}`,
      },
      body: JSON.stringify({ dossier: unanchoredDossier }),
    });
    assert.equal(uploadRes1.status, 200);
    const uploaded1 = await uploadRes1.json();
    assert.equal(uploaded1.audit.overallStatus, "CRYPTOGRAPHICALLY_VERIFIED");
    assert.equal(uploaded1.audit.smsAnchorMatched, false, "Unregistered SMS anchor must not report matched");
    console.log("   ✅ Valid dossier verified & honest smsAnchorMatched=false confirmed");

    // G. Same observer moves 15m inside same PU & same epoch -> Poseidon(4) replay MUST be rejected
    const replayDossier = await buildSignedDossier({
      id: "ZE-DOD-REPLAY-002",
      pu: puLagos,
      proofPu: puLagos,
      obsLat: puLagos.centerLat + 0.00012,
      obsLon: puLagos.centerLon - 0.00011,
      epochId: "2026112701",
      salt: "111222333444555",
      keyPair: obsKp,
      transcript: "Duplicate submission after moving 15m.",
    });
    const replayRes = await fetch(`${BASE_URL}/api/dossiers`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${obsToken}`,
      },
      body: JSON.stringify({ dossier: replayDossier }),
    });
    const replayBody = await replayRes.json();
    assert.equal(replayBody.audit.overallStatus, "REPLAY_NULLIFIER_REJECTED");
    assert.equal(replayBody.audit.nullifierDuplicateDetected, true);
    console.log("   ✅ GPS-jitter-invariant Poseidon(4) replay rejected");

    // H. Valid dossier WITH pre-registered SMS anchor -> smsAnchorMatched MUST be true
    const anchoredDossier = await buildSignedDossier({
      id: "ZE-DOD-ANCHORED-003",
      pu: puLagos,
      proofPu: puLagos,
      obsLat: puLagos.centerLat,
      obsLon: puLagos.centerLon,
      epochId: "2026112702",
      salt: "111222333444555",
      keyPair: obsKp,
      transcript: "Form EC8A signed and posted on classroom wall.",
    });
    await fetch(`${BASE_URL}/api/sms-anchor`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${obsToken}`,
      },
      body: JSON.stringify({ anchor: anchoredDossier.smsAnchor }),
    });
    const uploadRes3 = await fetch(`${BASE_URL}/api/dossiers`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${obsToken}`,
      },
      body: JSON.stringify({ dossier: anchoredDossier }),
    });
    const uploaded3 = await uploadRes3.json();
    assert.equal(uploaded3.audit.overallStatus, "CRYPTOGRAPHICALLY_VERIFIED");
    assert.equal(uploaded3.audit.smsAnchorMatched, true);
    console.log("   ✅ Pre-registered 160-char SMS anchor matched accurately");

    // H2. Demo Mode simulated GPS dossier MUST NOT be marked CRYPTOGRAPHICALLY_VERIFIED
    const demoGpsDossier = await buildSignedDossier({
      id: "ZE-DOD-DEMO-GPS-004",
      pu: puLagos,
      proofPu: puLagos,
      obsLat: puLagos.centerLat,
      obsLon: puLagos.centerLon,
      epochId: "2026112703",
      salt: "111222333444555",
      keyPair: obsKp,
      transcript: "Off-site demo observation test.",
    });
    demoGpsDossier.gpsSource = "DEMO_SIMULATED_GPS";
    const demoRes = await fetch(`${BASE_URL}/api/dossiers`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${obsToken}`,
      },
      body: JSON.stringify({ dossier: demoGpsDossier }),
    });
    const demoBody = await demoRes.json();
    assert.equal(demoBody.audit.overallStatus, "DEMO_UNVERIFIED_GPS", "Demo Mode GPS must not claim CRYPTOGRAPHICALLY_VERIFIED");
    console.log("   ✅ Demo Mode GPS honestly flagged as DEMO_UNVERIFIED_GPS");

    // H3. Track 5E Feedback Loop: public non-PII status lookup before & after sign-off
    const statusBeforeRes = await fetch(
      `${BASE_URL}/api/dossiers/status?id=${encodeURIComponent(anchoredDossier.id)}`
    );
    assert.equal(statusBeforeRes.status, 200);
    const statusBefore = await statusBeforeRes.json();
    assert.equal(statusBefore.found, true);
    assert.equal(statusBefore.supervisorSignOffCount, 0);
    console.log("   ✅ Track 5E anonymous receipt status lookup verified (pre-review)");

    // I. Dual-Supervisor ECDSA Sign-Off + Impersonation Rejection
    const sup1Kp = await generateEcdsaKeyPair();
    const sup2Kp = await generateEcdsaKeyPair();

    const sup1Login = await fetch(`${BASE_URL}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        credentialId: "SUP-YIAGA-104",
        passcode: "ZeroEye-Sup1-2026!",
        publicKeyJwk: sup1Kp.publicKeyJwk,
      }),
    });
    assert.equal(sup1Login.status, 200);
    const { token: sup1Token } = await sup1Login.json();

    const sup2Login = await fetch(`${BASE_URL}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        credentialId: "SUP-SITROOM-209",
        passcode: "ZeroEye-Sup2-2026!",
        publicKeyJwk: sup2Kp.publicKeyJwk,
      }),
    });
    assert.equal(sup2Login.status, 200);
    const { token: sup2Token } = await sup2Login.json();

    // Impersonation attempt: Sup1 tries signing as Sup2 -> 403
    const signedAt1 = new Date().toISOString();
    const imposterRes = await fetch(`${BASE_URL}/api/signoff`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${sup1Token}`,
      },
      body: JSON.stringify({
        dossierId: anchoredDossier.id,
        signOff: {
          supervisorId: "SUP-SITROOM-209",
          supervisorName: "Barr. Chidi Nwosu",
          organization: "CSO Situation Room",
          signedAtIso: signedAt1,
          notes: "Imposter attempt",
          publicKeyJwk: sup1Kp.publicKeyJwk,
          signatureHex: "0x00",
        },
      }),
    });
    assert.equal(imposterRes.status, 403, "Supervisor impersonation must be rejected with 403");

    // Legitimate Sign-Off #1
    const canon1 = `${anchoredDossier.id}||${anchoredDossier.merkleSeal.merkleRoot}||SUP-YIAGA-104||${signedAt1}`;
    const sig1 = await signData(sup1Kp.privateKey, canon1);
    const sign1Res = await fetch(`${BASE_URL}/api/signoff`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${sup1Token}`,
      },
      body: JSON.stringify({
        dossierId: anchoredDossier.id,
        signOff: {
          supervisorId: "SUP-YIAGA-104",
          supervisorName: "Dr. Amina Bello",
          organization: "Yiaga Africa",
          signedAtIso: signedAt1,
          notes: "Verified Groth16 & Merkle root",
          publicKeyJwk: sup1Kp.publicKeyJwk,
          signatureHex: sig1,
          canonicalPayload: canon1,
        },
      }),
    });
    assert.equal(sign1Res.status, 200);
    const sign1Body = await sign1Res.json();
    assert.equal(sign1Body.dossier.hitlStatus, "SUPERVISOR_1_SIGNED");

    // Duplicate Sign-Off by Sup1 -> 409
    const dupSignRes = await fetch(`${BASE_URL}/api/signoff`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${sup1Token}`,
      },
      body: JSON.stringify({
        dossierId: anchoredDossier.id,
        signOff: {
          supervisorId: "SUP-YIAGA-104",
          supervisorName: "Dr. Amina Bello",
          organization: "Yiaga Africa",
          signedAtIso: new Date().toISOString(),
          notes: "Duplicate",
          publicKeyJwk: sup1Kp.publicKeyJwk,
          signatureHex: sig1,
          canonicalPayload: canon1,
        },
      }),
    });
    assert.equal(dupSignRes.status, 409);

    // Legitimate Sign-Off #2 -> PUBLISHED_TO_OBSERVATORY
    const signedAt2 = new Date().toISOString();
    const canon2 = `${anchoredDossier.id}||${anchoredDossier.merkleSeal.merkleRoot}||SUP-SITROOM-209||${signedAt2}`;
    const sig2 = await signData(sup2Kp.privateKey, canon2);
    const sign2Res = await fetch(`${BASE_URL}/api/signoff`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${sup2Token}`,
      },
      body: JSON.stringify({
        dossierId: anchoredDossier.id,
        signOff: {
          supervisorId: "SUP-SITROOM-209",
          supervisorName: "Barr. Chidi Nwosu",
          organization: "CSO Situation Room",
          signedAtIso: signedAt2,
          notes: "Dual verification complete",
          publicKeyJwk: sup2Kp.publicKeyJwk,
          signatureHex: sig2,
          canonicalPayload: canon2,
        },
      }),
    });
    assert.equal(sign2Res.status, 200);
    const sign2Body = await sign2Res.json();
    assert.equal(sign2Body.dossier.hitlStatus, "PUBLISHED_TO_OBSERVATORY");

    // Verify Track 5E feedback loop reflects Published (2/2) status
    const statusAfterRes = await fetch(
      `${BASE_URL}/api/dossiers/status?id=${encodeURIComponent(anchoredDossier.id)}`
    );
    const statusAfter = await statusAfterRes.json();
    assert.equal(statusAfter.hitlStatus, "PUBLISHED_TO_OBSERVATORY");
    assert.equal(statusAfter.supervisorSignOffCount, 2);
    console.log("   ✅ Dual-supervisor ECDSA co-signing & 5E Published status feedback verified");
  } finally {
    server.kill("SIGTERM");
    if (fs.existsSync(TEST_STORE_FILE)) {
      fs.unlinkSync(TEST_STORE_FILE);
    }
  }
}

async function main() {
  await runOnnxChecks();
  await runServerSecurityAndFlowChecks();
  console.log("\n🎉 ALL DEFINITION OF DONE VERIFICATION CHECKS PASSED!");
  process.exit(0);
}

main().catch((err) => {
  console.error("❌ DoD verification failed:", err);
  process.exit(1);
});
