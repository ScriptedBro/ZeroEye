import {
  bytesToHex,
  createMerkleSealFromCapture,
  generateSmsHeartbeatAnchor,
  verifyMerkleSealIntegrity,
  verifyDossierLeafPreimages,
} from "@/lib/crypto/merkle-seal";
import { PUBLIC_POLLING_UNITS } from "@/lib/data/polling-units";
import {
  generateRandomNullifierSalt,
  generateZkLocationProof,
  verifyZkLocationProof,
} from "@/lib/zk/zk-prover";
import {
  IncidentCategory,
  SeverityLabel,
  SMSHeartbeatAnchor,
  SupportedLanguage,
  SupervisorSignOff,
  VerificationAuditResult,
  ZeroEyeDossier,
} from "@/types/zeroeye";
import { getSupervisorCanonicalPayload } from "@/lib/auth/session";
import { getDefaultStorageEngine } from "./storage-engine";

function severityToLabel(severity: number): SeverityLabel {
  if (severity >= 3.5) return "Critical";
  if (severity >= 2.5) return "High";
  if (severity >= 1.5) return "Moderate";
  if (severity >= 0.5) return "Low";
  return "Informational";
}

function createArchivalEvidenceSvgDataUrl(
  puCode: string,
  puName: string,
  state: string,
  categoryLabel: string,
  capturedIso: string
): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450" viewBox="0 0 800 450">
    <rect width="800" height="450" fill="#11151C"/>
    <rect x="24" y="24" width="752" height="402" fill="#161B24" stroke="#2D3748" stroke-width="1.5"/>
    <rect x="48" y="48" width="440" height="354" fill="#F8FAFC" stroke="#CBD5E1" stroke-width="1"/>
    <text x="68" y="82" fill="#0F172A" font-family="monospace" font-weight="700" font-size="15">FORM EC8A STATEMENT OF RESULT ARCHIVE</text>
    <text x="68" y="106" fill="#334155" font-family="monospace" font-size="12">Polling Unit: ${puCode} (${state})</text>
    <text x="68" y="126" fill="#475569" font-family="monospace" font-size="11">${puName}</text>
    <line x1="68" y1="142" x2="468" y2="142" stroke="#CBD5E1" stroke-width="1"/>
    <text x="68" y="168" fill="#0F172A" font-family="monospace" font-size="12">Accredited Voters (BVAS): 418</text>
    <text x="68" y="192" fill="#0F172A" font-family="monospace" font-size="12">Total Valid Votes Cast:   404</text>
    <text x="68" y="216" fill="#0F172A" font-family="monospace" font-size="12">Rejected Ballots:          14</text>
    <rect x="68" y="242" width="380" height="64" fill="#EFF6FF" stroke="#BFDBFE" stroke-width="1"/>
    <text x="82" y="268" fill="#1E40AF" font-family="monospace" font-weight="600" font-size="11">OBSERVATIONAL CLASSIFICATION</text>
    <text x="82" y="290" fill="#1E3A8A" font-family="monospace" font-size="11">${categoryLabel}</text>
    <text x="68" y="378" fill="#64748B" font-family="monospace" font-size="11">Timestamp: ${capturedIso}</text>
    <rect x="516" y="48" width="236" height="168" fill="#1E2532" stroke="#475569" stroke-dasharray="4 4"/>
    <text x="536" y="126" fill="#E2E8F0" font-family="monospace" font-weight="600" font-size="12">BYSTANDER FACE REGION</text>
    <text x="536" y="146" fill="#94A3B8" font-family="monospace" font-size="11">Redacted on device prior</text>
    <text x="536" y="164" fill="#94A3B8" font-family="monospace" font-size="11">to Situation Room sync</text>
    <rect x="516" y="234" width="236" height="168" fill="#1E2532" stroke="#475569" stroke-dasharray="4 4"/>
    <text x="536" y="312" fill="#E2E8F0" font-family="monospace" font-weight="600" font-size="12">VOTER CARD VIN MASKED</text>
    <text x="536" y="332" fill="#94A3B8" font-family="monospace" font-size="11">Electoral Act § 50 Secrecy</text>
  </svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg, "utf-8").toString("base64")}`;
}

async function generateEphemeralEcdsaKeyPair(): Promise<{
  privateKey: CryptoKey;
  publicKeyJwk: JsonWebKey;
}> {
  const subtle = globalThis.crypto.subtle;
  const kp = await subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign", "verify"]
  );
  const rawPub = await subtle.exportKey("jwk", kp.publicKey);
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

async function signCanonicalWithCryptoKey(
  privateKey: CryptoKey,
  canonical: string
): Promise<string> {
  const buf = await globalThis.crypto.subtle.sign(
    { name: "ECDSA", hash: { name: "SHA-256" } },
    privateKey,
    new TextEncoder().encode(canonical)
  );
  return `0x${bytesToHex(new Uint8Array(buf))}`;
}

let seedInFlightPromise: Promise<void> | null = null;

export async function ensureSeededSituationRoom(): Promise<void> {
  const engine = getDefaultStorageEngine();
  const existing = await engine.listDossiers();
  if (existing.length > 0) return;

  if (seedInFlightPromise) {
    await seedInFlightPromise;
    return;
  }

  seedInFlightPromise = _runSeedSituationRoom().finally(() => {
    seedInFlightPromise = null;
  });
  await seedInFlightPromise;
}

async function _runSeedSituationRoom(): Promise<void> {
  const engine = getDefaultStorageEngine();
  const existing = await engine.listDossiers();
  if (existing.length > 0) return;

  // Generate fresh ephemeral ECDSA P-256 keypairs at seed time (zero hardcoded private keys in repo)
  const seedSupKeys: Record<
    string,
    { privateKey: CryptoKey; publicKeyJwk: JsonWebKey }
  > = {
    "SUP-YIAGA-104": await generateEphemeralEcdsaKeyPair(),
    "SUP-SITROOM-209": await generateEphemeralEcdsaKeyPair(),
  };

  const seedSpecs: {
    puIndex: number;
    category: IncidentCategory;
    predictedSeverity: number;
    language: SupportedLanguage;
    transcript: string;
    translation: string;
    observationalLabel: string;
    electoralSection: string;
    offsetMs: number;
    signOffs: SupervisorSignOff[];
  }[] = [
    {
      puIndex: 0, // Lagos PU 024
      category: "EC8A_Posted_Clean",
      predictedSeverity: 0.3,
      language: "English",
      transcript:
        "Ballot counting concluded in full view of party agents at 15:42 UTC. Form EC8A signed, stamped, and posted at the classroom entrance.",
      translation:
        "Ballot counting concluded in full view of party agents at 15:42 UTC. Form EC8A signed, stamped, and posted at the classroom entrance.",
      observationalLabel: "Statement of Result (Form EC8A) Publicly Displayed at PU",
      electoralSection: "Electoral Act 2022 § 60(4)–(5)",
      offsetMs: 42 * 60 * 1000,
      signOffs: [
        {
          supervisorId: "SUP-YIAGA-104",
          supervisorName: "Dr. Amina Bello",
          organization: "Yiaga Africa",
          signedAtIso: new Date(Date.now() - 18 * 60 * 1000).toISOString(),
          notes: "Verified Groth16 geofence proof and Form EC8A Merkle root.",
        },
      ],
    },
    {
      puIndex: 1, // Abuja FCT PU 011
      category: "BVAS_Technical_Issue",
      predictedSeverity: 3.1,
      language: "Nigerian Pidgin",
      transcript:
        "BVAS biometric camera take almost twelve minutes before e fit verify three elderly voters for line, presiding officer don log technical ticket.",
      translation:
        "The BVAS camera required 12 minutes to verify three elderly voters in the queue; the presiding officer logged a technical support ticket.",
      observationalLabel: "Biometric Accreditation Device Technical Anomaly Flagged",
      electoralSection: "Electoral Act 2022 § 47(2)–(3)",
      offsetMs: 95 * 60 * 1000,
      signOffs: [],
    },
    {
      puIndex: 2, // Kano PU 008
      category: "Logistics_Delay",
      predictedSeverity: 2.0,
      language: "Hausa",
      transcript:
        "Jami'an zabe sun iso rumfar zabe mai lamba 008 a Sabon Gari da karfe tara da minti ashirin, yanzu aka fara tantance masu kada kuri'a.",
      translation:
        "Polling officials arrived at Polling Unit 008 in Sabon Gari at 09:20 AM; voter accreditation has now commenced.",
      observationalLabel: "Procedural Arrival Delay Reported (Observation Only)",
      electoralSection: "Electoral Act 2022 § 41(1)",
      offsetMs: 140 * 60 * 1000,
      signOffs: [
        {
          supervisorId: "SUP-YIAGA-104",
          supervisorName: "Dr. Amina Bello",
          organization: "Yiaga Africa",
          signedAtIso: new Date(Date.now() - 80 * 60 * 1000).toISOString(),
          notes: "Confirmed morning SMS Heartbeat Anchor matches uploaded Merkle root.",
        },
        {
          supervisorId: "SUP-SITROOM-209",
          supervisorName: "Barr. Chidi Nwosu",
          organization: "CSO Situation Room",
          signedAtIso: new Date(Date.now() - 65 * 60 * 1000).toISOString(),
          notes: "Dual supervisor verification complete.",
        },
      ],
    },
  ];

  for (const spec of seedSpecs) {
    const pu = PUBLIC_POLLING_UNITS[spec.puIndex];
    const capturedAtMs = Date.now() - spec.offsetMs;
    const capturedAtIso = new Date(capturedAtMs).toISOString();

    const observerId =
      spec.puIndex === 0
        ? "obs-ikeja-024"
        : spec.puIndex === 1
        ? "obs-fct-011"
        : "obs-kano-008";

    const obsKeyPair = await generateEphemeralEcdsaKeyPair();
    engine.registerObserverPublicKey(observerId, obsKeyPair.publicKeyJwk);

    const epochId = Math.floor(capturedAtMs / (1000 * 300)).toString();
    const salt = generateRandomNullifierSalt();

    const zkLocation = await generateZkLocationProof({
      observerLat: pu.centerLat + 0.0001,
      observerLon: pu.centerLon - 0.0001,
      pollingUnit: pu,
      observerSecretSalt: salt,
      eventEpochId: epochId,
    });

    const rawBytes = new TextEncoder().encode(
      `ZEROEYE_OPTICAL_TENSOR|${pu.code}|${spec.category}|${capturedAtIso}`
    );
    const paddedRgba = new Uint8Array(2048);
    paddedRgba.set(rawBytes.subarray(0, Math.min(rawBytes.length, 2048)));

    const audioBytes = new TextEncoder().encode(spec.transcript);
    const imuSamples = Array.from({ length: 16 }, (_, idx) => ({
      timestampMs: capturedAtMs + idx * 60,
      accelX: Number((0.12 + (idx % 3) * 0.04).toFixed(4)),
      accelY: Number((9.79 + (idx % 2) * 0.03).toFixed(4)),
      accelZ: Number((0.24 - (idx % 3) * 0.02).toFixed(4)),
      gyroAlpha: 0.84,
      gyroBeta: 0.42,
      gyroGamma: -0.19,
    }));

    const svgDataUrl = createArchivalEvidenceSvgDataUrl(
      pu.code,
      pu.name,
      pu.state,
      spec.observationalLabel,
      capturedAtIso
    );

    const merkleSeal = await createMerkleSealFromCapture(
      paddedRgba,
      800,
      450,
      svgDataUrl,
      audioBytes,
      imuSamples,
      capturedAtMs,
      observerId,
      obsKeyPair,
      {
        voiceTranscript: spec.transcript,
        pollingUnitBounds: pu,
        metadata: { puCode: pu.code, category: spec.category, capturedAtIso },
      }
    );

    const smsAnchor = generateSmsHeartbeatAnchor(
      merkleSeal.merkleRoot,
      zkLocation.anonymousNullifier,
      pu.code,
      spec.category,
      capturedAtIso
    );
    // Register SMS anchor BEFORE auditing so smsAnchorMatched genuinely matches
    registerSmsAnchor(smsAnchor);

    const actualDossierId = `ZE-${pu.code.replace(/\//g, "-")}-${String(
      capturedAtMs
    ).slice(-4)}`;

    // Cryptographically sign seeded supervisor sign-offs using the ACTUAL dossier.id
    const seedSignOffs: SupervisorSignOff[] = [];
    for (const s of spec.signOffs) {
      const supKp = seedSupKeys[s.supervisorId];
      if (supKp) {
        const canonical = getSupervisorCanonicalPayload(
          actualDossierId,
          merkleSeal.merkleRoot,
          s.supervisorId,
          s.signedAtIso
        );
        const signatureHex = await signCanonicalWithCryptoKey(
          supKp.privateKey,
          canonical
        );
        seedSignOffs.push({
          ...s,
          publicKeyJwk: supKp.publicKeyJwk,
          signatureHex,
          canonicalPayload: canonical,
        });
      }
    }

    const dossier: ZeroEyeDossier = {
      id: actualDossierId,
      pollingUnit: pu,
      gpsSource: "HARDWARE_GNSS",
      merkleSeal,
      zkLocation,
      sensorLiveness: {
        sampleCount: 300,
        samplingRateHz: 60,
        microTremorVariance: 0.142,
        moireFftPeakRatio: 0.072,
        isLiveHumanHand: true,
        screenRecaptureSuspected: false,
        telemetrySource: "HARDWARE_MEMS",
      },
      edgeAiTriage: {
        incident_category: spec.category,
        observational_label: spec.observationalLabel,
        confidence: 0.91,
        predictedSeverity: spec.predictedSeverity,
        severityLabel: severityToLabel(spec.predictedSeverity),
        lowConfidenceFallback: false,
        estimated_crowd_density: "Medium",
        ec8a_form_detected: spec.category === "EC8A_Posted_Clean",
        electoral_act_section: spec.electoralSection,
        voice_language: spec.language,
        voice_transcript: spec.transcript,
        english_translation: spec.translation,
        pii_redaction: {
          facesBlurred: 1,
          pvcVinsRedacted: 1,
          redactionTimeMs: 14.2,
          detectionBackend: "ONNX_UltraFace_RFB320",
        },
        executionTier: "ONNX_WASM",
        deviceMemoryGb: 8,
        opticalCategory: spec.category,
        opticalConfidence: 0.91,
        voiceTranscript: spec.transcript,
        detectedLanguage: spec.language,
        englishTranslation: spec.translation,
        requiresManualReview: false,
        modelMetrics: {
          inferenceTimeMs: 4.8,
          memoryGated: false,
          modelName: "zeroeye-track5-triage-onnx",
          usedOnnxRuntime: true,
        },
      },
      smsAnchor,
      hitlStatus: "PENDING_SUPERVISOR_REVIEW",
      supervisorSignOffs: seedSignOffs,
      syncStatus: "SYNCED_SITUATION_ROOM",
    };

    await auditAndStoreDossier(dossier, {
      allowPreExistingSignOffs: true,
      allowOverwrite: true,
    });
  }
  engine.setSeeded(true);
}

export function registerSmsAnchor(anchor: SMSHeartbeatAnchor): SMSHeartbeatAnchor {
  const engine = getDefaultStorageEngine();
  engine.storeSmsAnchor(anchor);
  return anchor;
}

export function listSmsAnchors(): SMSHeartbeatAnchor[] {
  return getDefaultStorageEngine().getSyncSmsAnchors();
}

export function hasDossier(id: string): boolean {
  return getDefaultStorageEngine().hasDossierSync(id);
}

export function getDossier(id: string): ZeroEyeDossier | undefined {
  return getDefaultStorageEngine().getDossierSync(id) || undefined;
}

export async function auditAndStoreDossier(
  dossier: ZeroEyeDossier,
  options?: { allowPreExistingSignOffs?: boolean; allowOverwrite?: boolean }
): Promise<{
  dossier: ZeroEyeDossier;
  audit: VerificationAuditResult;
}> {
  const engine = getDefaultStorageEngine();

  if (!options?.allowOverwrite && (await engine.hasDossier(dossier.id))) {
    const err = new Error(
      `Conflict: Dossier ${dossier.id} already exists in durable storage.`
    );
    (err as { status?: number }).status = 409;
    throw err;
  }

  // 1. Strict Groth16 + Authoritative Polling Unit Bounds verification
  const zkCheck = await verifyZkLocationProof(
    dossier.zkLocation,
    dossier.pollingUnit
  );

  // 2. Merkle root + Registered Accredited Observer ECDSA P-256 verification
  const merkleCheck = await verifyMerkleSealIntegrity(dossier.merkleSeal, {
    requireAccreditedKey: true,
    checkAccreditedKeyFn: (pubKey) =>
      engine.isRegisteredObserverPublicKey(pubKey),
  });

  // 3. Leaf preimages + artifact SHA-256 binding
  const leafPreimageCheck = await verifyDossierLeafPreimages(dossier);
  const pixelTamperDetected =
    !merkleCheck.merkleRootValid || !leafPreimageCheck.valid;

  const baseId = dossier.id.replace(/-tampered$/, "");
  const epochId = String(
    dossier.zkLocation?.publicSignals?.[6] ||
      dossier.zkLocation?.eventEpochId ||
      "2026110601"
  );
  const nullifier = String(
    dossier.zkLocation?.publicSignals?.[1] ||
      dossier.zkLocation?.anonymousNullifier ||
      ""
  );

  const existingOwner = nullifier
    ? engine.getNullifierOwner(nullifier, epochId)
    : null;
  const nullifierDuplicateDetected =
    Boolean(existingOwner) && existingOwner !== baseId && !pixelTamperDetected;

  if (nullifier && !existingOwner && zkCheck.valid && !pixelTamperDetected) {
    await engine.recordNullifier(nullifier, epochId, baseId);
  }

  // Honest SMS anchor verification: only true if an anchor with matching root prefix
  // was genuinely registered before dossier submission (never blindly trusted from payload)
  const rootPrefix = dossier.merkleSeal.merkleRoot.slice(0, 18).toLowerCase();
  const existingAnchor = await engine.getSmsAnchor(rootPrefix);
  const smsAnchorMatched = Boolean(
    existingAnchor &&
      existingAnchor.merkleRootPrefix.toLowerCase() === rootPrefix
  );

  let overallStatus: VerificationAuditResult["overallStatus"] =
    dossier.gpsSource === "DEMO_SIMULATED_GPS"
      ? "DEMO_UNVERIFIED_GPS"
      : "CRYPTOGRAPHICALLY_VERIFIED";
  let failureReason: string | undefined =
    dossier.gpsSource === "DEMO_SIMULATED_GPS"
      ? "Submitted in off-site Demo Mode with simulated polling-unit GPS. Cryptographic seal is intact, but physical presence is NOT verified."
      : undefined;

  if (pixelTamperDetected || !merkleCheck.ecdsaSignatureValid) {
    overallStatus = "MERKLE_ROOT_MISMATCH_PIXEL_TAMPER";
    failureReason = !merkleCheck.isAccreditedObserver
      ? "Observer ECDSA P-256 public key is not registered as an enrolled observer."
      : leafPreimageCheck.failureReason ||
        `Recomputed leaf Merkle Root (${merkleCheck.recomputedRoot.slice(
          0,
          14
        )}…) does not match the ECDSA-signed capture root (${dossier.merkleSeal.merkleRoot.slice(
          0,
          14
        )}…). Post-capture modification detected.`;
  } else if (!zkCheck.valid) {
    overallStatus = "ZK_GEOFENCE_PROOF_INVALID";
    failureReason =
      zkCheck.reason ||
      "Groth16 verification failed: witness did not satisfy Polling Unit bounding box constraints.";
  } else if (nullifierDuplicateDetected) {
    overallStatus = "REPLAY_NULLIFIER_REJECTED";
    failureReason =
      "Duplicate Poseidon Nullifier detected within the same 5-minute epoch window.";
  }

  const audit: VerificationAuditResult = {
    verifiedAtIso: new Date().toISOString(),
    zkProofValid: zkCheck.valid,
    zkPollingUnitBound: zkCheck.pollingUnitBound,
    zkVerifyTimeMs: zkCheck.verifyTimeMs,
    merkleRootValid: merkleCheck.merkleRootValid,
    ecdsaSignatureValid: merkleCheck.ecdsaSignatureValid,
    pixelTamperDetected,
    nullifierDuplicateDetected,
    smsAnchorMatched,
    overallStatus,
    failureReason,
    leafPreimagesValid: leafPreimageCheck.valid,
    transcriptBound: leafPreimageCheck.leafChecks?.["transcriptBinding"] ?? true,
    redactedArtifactBound:
      leafPreimageCheck.leafChecks?.["redactedArtifactBinding"] ?? true,
  };

  const allowPre = options?.allowPreExistingSignOffs === true;
  const enforcedSignOffs = allowPre
    ? Array.isArray(dossier.supervisorSignOffs)
      ? dossier.supervisorSignOffs
      : []
    : [];

  const isIntegrityIntact =
    overallStatus === "CRYPTOGRAPHICALLY_VERIFIED" ||
    overallStatus === "DEMO_UNVERIFIED_GPS";

  const initialHitlStatus =
    !isIntegrityIntact
      ? "FLAGGED_DISCREPANCY"
      : allowPre && enforcedSignOffs.length >= 2
      ? "PUBLISHED_TO_OBSERVATORY"
      : allowPre && enforcedSignOffs.length === 1
      ? "SUPERVISOR_1_SIGNED"
      : "PENDING_SUPERVISOR_REVIEW";

  const updatedDossier: ZeroEyeDossier = {
    ...dossier,
    verification: audit,
    syncStatus: "SYNCED_SITUATION_ROOM",
    supervisorSignOffs: enforcedSignOffs,
    hitlStatus: initialHitlStatus,
  };

  await engine.storeDossier(updatedDossier, {
    allowOverwrite: options?.allowOverwrite,
  });
  return { dossier: updatedDossier, audit };
}

/**
 * Lists Situation Room dossiers sorted by Track 5 AI triage priority:
 * 1) Unpublished dossiers needing manual review or high severity (0-4) first
 * 2) Higher predicted severity first
 * 3) Most recent capture timestamp
 */
export async function listSituationRoomDossiers(): Promise<ZeroEyeDossier[]> {
  await ensureSeededSituationRoom();
  const engine = getDefaultStorageEngine();
  const dossiers = await engine.listDossiers();
  return dossiers.sort((a, b) => {
    const aUnpublished = (a.supervisorSignOffs?.length ?? 0) < 2 ? 1 : 0;
    const bUnpublished = (b.supervisorSignOffs?.length ?? 0) < 2 ? 1 : 0;
    if (aUnpublished !== bUnpublished) return bUnpublished - aUnpublished;

    const aReview = a.edgeAiTriage?.requiresManualReview ? 1 : 0;
    const bReview = b.edgeAiTriage?.requiresManualReview ? 1 : 0;
    if (aReview !== bReview) return bReview - aReview;

    const aSev = a.edgeAiTriage?.predictedSeverity ?? 1;
    const bSev = b.edgeAiTriage?.predictedSeverity ?? 1;
    if (aSev !== bSev) return bSev - aSev;

    return (b.merkleSeal?.capturedAtIso || "").localeCompare(
      a.merkleSeal?.capturedAtIso || ""
    );
  });
}

export async function addSupervisorSignOff(
  dossierId: string,
  signOff: SupervisorSignOff
): Promise<ZeroEyeDossier | null> {
  await ensureSeededSituationRoom();
  const engine = getDefaultStorageEngine();
  const existing = await engine.getDossier(dossierId);
  if (!existing) return null;

  const status = existing.verification?.overallStatus;
  if (
    status !== "CRYPTOGRAPHICALLY_VERIFIED" &&
    status !== "DEMO_UNVERIFIED_GPS"
  ) {
    throw new Error(
      "Cannot sign off on a dossier that failed cryptographic verification."
    );
  }

  return await engine.addSupervisorSignOff(dossierId, signOff);
}
