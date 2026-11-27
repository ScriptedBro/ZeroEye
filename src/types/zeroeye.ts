export type IncidentCategory =
  | "Logistics_Delay"
  | "BVAS_Technical_Issue"
  | "Crowd_Disruption"
  | "EC8A_Posted_Clean"
  | "Accessibility_Barrier";

export type CrowdDensity = "Low" | "Medium" | "High";

export type SupportedLanguage =
  | "Nigerian Pidgin"
  | "English"
  | "Hausa"
  | "Yoruba"
  | "Igbo";

export interface PollingUnit {
  id: string;
  code: string;
  name: string;
  ward: string;
  lga: string;
  state: string;
  zone: string;
  // Bounding box scaled by 10^6 as integers for Circom Groth16 circuit
  latMinScaled: number;
  latMaxScaled: number;
  lonMinScaled: number;
  lonMaxScaled: number;
  // Floating point center for map display only (never observer's exact location)
  centerLat: number;
  centerLon: number;
  registeredVoters: number;
}

export interface IMUTelemetrySample {
  timestampMs: number;
  accelX: number;
  accelY: number;
  accelZ: number;
  gyroAlpha: number;
  gyroBeta: number;
  gyroGamma: number;
}

export interface SensorLivenessMetrics {
  sampleCount: number;
  samplingRateHz: number;
  microTremorVariance: number;
  moireFftPeakRatio: number;
  isLiveHumanHand: boolean;
  screenRecaptureSuspected: boolean;
  telemetrySource?: "HARDWARE_MEMS" | "DESKTOP_FALLBACK" | "UNAVAILABLE";
  coSignedWitnessId?: string;
}

export interface MerkleLeafPreimages {
  opticalRgbaHash: string;
  redactedArtifactSha256: string;
  audioRawHash: string;
  transcriptSha256: string;
  imuMotionHash: string;
  gnssGeofenceHash: string;
  deviceAttestationHash: string;
  metadataHash: string;
}

export interface MerkleLeaf {
  index: number;
  key?: string;
  preimage?: string;
  leafHashHex: string;
  leafHash?: string;
  timestampMs?: number;
  frameHashHex?: string;
  audioHashHex?: string;
  imuVectorHashHex?: string;
}

export interface MerkleSealPackage {
  leaves: MerkleLeaf[];
  treeLevels: string[][];
  merkleRoot: string;
  ecdsaSignatureHex: string;
  ecdsaPublicKeyJwk: JsonWebKey;
  rawPixelTensorHash: string;
  redactedImageDataUrl: string;
  pixelDimension: { width: number; height: number };
  capturedAtIso: string;
  leafPreimages?: MerkleLeafPreimages;
}

export interface Groth16Proof {
  pi_a: string[];
  pi_b: string[][];
  pi_c: string[];
  protocol: string;
  curve: string;
}

export interface ZkLocationProofPackage {
  proof: Groth16Proof;
  publicSignals: string[];
  isInsideGeofence: boolean;
  anonymousNullifier: string;
  eventEpochId: string;
  puBoundingBoxScaled: {
    latMin: string;
    latMax: string;
    lonMin: string;
    lonMax: string;
  };
  proveTimeMs: number;
  circuitType: "Groth16-bn128-Circom-2.2";
}

export type EdgeAiExecutionTier =
  | "ONNX_WebGPU"
  | "ONNX_WASM"
  | "ONNX_Web"
  | "Manual_Review_Fallback";

export type SeverityLabel =
  | "Informational"
  | "Low"
  | "Moderate"
  | "High"
  | "Critical";

export interface EdgeAiTriageResult {
  executionTier: EdgeAiExecutionTier;
  opticalCategory: IncidentCategory;
  opticalConfidence: number;
  predictedSeverity: number; // 0-4 scale aligned with #AI4Elections Track 5 dataset
  severityLabel: SeverityLabel;
  voiceTranscript: string;
  detectedLanguage: string;
  englishTranslation: string;
  requiresManualReview: boolean;
  modelMetrics: {
    inferenceTimeMs: number;
    memoryGated: boolean;
    modelName?: string;
    usedOnnxRuntime?: boolean;
  };
  // Backward compatibility legacy properties
  incident_category?: IncidentCategory;
  observational_label?: string;
  confidence?: number;
  lowConfidenceFallback?: boolean;
  estimated_crowd_density?: CrowdDensity;
  ec8a_form_detected?: boolean;
  electoral_act_section?: string;
  voice_language?: SupportedLanguage;
  voice_transcript?: string;
  english_translation?: string;
  pii_redaction?: {
    facesBlurred: number;
    pvcVinsRedacted: number;
    redactionTimeMs: number;
    detectionBackend?: "ONNX_UltraFace_RFB320" | "Manual_Only";
  };
  deviceMemoryGb?: number;
}

export interface EdgeVLMAnalysis {
  incident_category: IncidentCategory;
  observational_label: string;
  confidence: number;
  predictedSeverity?: number;
  severityLabel?: SeverityLabel;
  lowConfidenceFallback: boolean;
  estimated_crowd_density: CrowdDensity;
  ec8a_form_detected: boolean;
  electoral_act_section: string;
  voice_language: SupportedLanguage;
  voice_transcript: string;
  english_translation: string;
  pii_redaction: {
    facesBlurred: number;
    pvcVinsRedacted: number;
    redactionTimeMs: number;
    detectionBackend?: "ONNX_UltraFace_RFB320" | "Manual_Only";
  };
  executionTier: EdgeAiExecutionTier;
  deviceMemoryGb: number;
  // EdgeAiTriageResult compatibility properties
  opticalCategory?: IncidentCategory;
  opticalConfidence?: number;
  voiceTranscript?: string;
  detectedLanguage?: string;
  englishTranslation?: string;
  requiresManualReview?: boolean;
  modelMetrics?: {
    inferenceTimeMs: number;
    memoryGated: boolean;
    modelName?: string;
    usedOnnxRuntime?: boolean;
  };
}

export interface SMSHeartbeatAnchor {
  smsPayload160: string;
  charLength: number;
  anchoredAtIso: string;
  merkleRootPrefix: string;
  nullifierPrefix: string;
  puCode: string;
}

export type UserRole = "OBSERVER" | "SUPERVISOR" | "AUDITOR" | "ADMIN";

export interface AuthSession {
  userId: string;
  name: string;
  organization: string;
  role: UserRole;
  token: string;
  expiresAt: string;
  publicKeyJwk?: JsonWebKey;
}

export interface SupervisorSignOff {
  supervisorId: string;
  supervisorName: string;
  organization: string;
  signedAtIso: string;
  notes: string;
  publicKeyJwk?: JsonWebKey;
  signatureHex?: string;
  canonicalPayload?: string;
}

export interface VerificationAuditResult {
  verifiedAtIso: string;
  zkProofValid: boolean;
  zkPollingUnitBound?: boolean;
  zkVerifyTimeMs: number;
  merkleRootValid: boolean;
  ecdsaSignatureValid: boolean;
  pixelTamperDetected: boolean;
  nullifierDuplicateDetected: boolean;
  smsAnchorMatched: boolean;
  overallStatus:
    | "CRYPTOGRAPHICALLY_VERIFIED"
    | "DEMO_UNVERIFIED_GPS"
    | "MERKLE_ROOT_MISMATCH_PIXEL_TAMPER"
    | "ZK_GEOFENCE_PROOF_INVALID"
    | "REPLAY_NULLIFIER_REJECTED";
  failureReason?: string;
  leafPreimagesValid?: boolean;
  transcriptBound?: boolean;
  redactedArtifactBound?: boolean;
}

export interface ZeroEyeDossier {
  id: string;
  pollingUnit: PollingUnit;
  gpsSource?: "HARDWARE_GNSS" | "DEMO_SIMULATED_GPS";
  merkleSeal: MerkleSealPackage;
  zkLocation: ZkLocationProofPackage;
  sensorLiveness: SensorLivenessMetrics;
  edgeAiTriage: EdgeVLMAnalysis;
  smsAnchor: SMSHeartbeatAnchor;
  verification?: VerificationAuditResult;
  hitlStatus: "PENDING_SUPERVISOR_REVIEW" | "SUPERVISOR_1_SIGNED" | "PUBLISHED_TO_OBSERVATORY" | "FLAGGED_DISCREPANCY";
  supervisorSignOffs: SupervisorSignOff[];
  syncStatus: "ENCRYPTED_INDEXEDDB_OUTBOX" | "SMS_HEARTBEAT_ANCHORED" | "SYNCED_SITUATION_ROOM";
}
