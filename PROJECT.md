# Project: ZeroEye Election Observer Application Remediation

## Architecture
ZeroEye is an offline-first election observer verification application combining client-side zero-knowledge proofs (Circom Groth16 geofencing), cryptographic Merkle seals with ECDSA hardware/device attestations, SMS heartbeat telemetry anchors, client-side Edge AI (ONNX/Transformers.js for optical and multilingual audio triage), authenticated situation room review with a dual-supervisor human-in-the-loop (HITL) cryptographic sign-off gate, and persistent server storage.

### Data Flow
1. **Field Capture & Attestation**:
   - Observer captures live camera feed at polling unit (no artificial canvas presets).
   - Touch-draggable redaction masks pixelate PII with exact 1:1 coordinate mapping.
   - Genuine hardware GNSS coordinates are bound and verified against the designated polling unit geofence.
   - Deterministic salt per observer & epoch generates an anonymous Poseidon nullifier for Sybil resistance.
   - Client-side Edge AI runs ONNX/Transformers.js models for optical classification and multilingual audio triage (with device memory gating & graceful manual review fallback).
   - Audio transcript and redacted evidence image are hashed into the 8-leaf Merkle tree.
   - Observer attestation key signs the Merkle root.
   - Encrypted local outbox securely stores records (without plaintext AES keys in `localStorage`) and handles offline PWA caching.
2. **Server Ingestion & Verification**:
   - Authenticated ingestion endpoint validates role, checks observer attestation, rejects duplicate nullifiers per epoch, verifies full Groth16 proof (no `publicSignals[0] === "1"` bypass), validates Merkle tree leaf preimages (including transcript and redacted artifact), and verifies ECDSA signature.
   - Dossier ID collision protection prevents arbitrary overwrites.
   - Durable persistent storage ensures dossiers, nullifiers, SMS anchors, and sign-offs survive server restarts.
3. **Situation Room Triage & Dual-Supervisor HITL Gate**:
   - Situation room and forensic verifier diagnostics are gated behind authenticated role-based access control (RBAC).
   - Dual-supervisor gate requires two distinct authenticated supervisors with verifiable cryptographic signatures. Single-operator duplicate sign-offs and submission-time injection bypasses are strictly prevented.

---

## Feature Inventory
Every feature identified from the survey and authoritative user request is assigned to a milestone:

| # | Feature | Description | Milestone | Source |
|---|---------|-------------|-----------|--------|
| 1 | Mobile Viewport 360-430px Layout | Eliminate horizontal overflow across all views; wrap masthead flex and break long SMS Base64 strings | M1 | Survey / R1 |
| 2 | Min 44px Interactive Touch Targets | Enforce >= 44px interactive touch targets across all buttons, selects, inputs, and tabs | M1 | Survey / R1 |
| 3 | Elimination of Crypto Jargon | Replace Circom/Groth16/Merkle/Poseidon/Tensor jargon on observer UI with plain language status indicators | M1 | Survey / R1 |
| 4 | Removal of Simulated Optical Presets | Remove Form EC8A, BVAS, Ballot Seal canvas mocks, pre-filled transcripts, and dummy witness tokens | M1 | Survey / R1 |
| 5 | Pointer-Draggable Redaction Masks | Draggable and resizable PII redaction masks with 1:1 aspect ratio coordinate alignment on exported media | M1 | Survey / R1 |
| 6 | Transcript Preservation on Switch | Preserve user-edited transcripts when changing incident category or observation language | M1 | Survey / R1 |
| 7 | iOS Motion Permission Handling | Support `DeviceMotionEvent.requestPermission()` properly on user interaction for sensor liveness | M1 | Survey / R1 |
| 8 | Multilingual Speech Recognition Sync | Align speech recognition locale (`rec.lang`) with selected language (English, Pidgin, Hausa, Yoruba, Igbo) | M1 | Survey / R1 |
| 9 | Hardware GNSS Polling Unit Binding | Verify genuine GPS against selected polling unit; eliminate synthetic always-passing polling unit generation | M1 | Survey / R1 |
| 10 | Offline PWA Static & ZK Caching | Cache `/_next/static/*`, `/zk/*`, and offline shell in Service Worker for full offline PWA reload | M1 | Survey / R1 |
| 11 | Role-Based Access Control (RBAC) | Authenticated session tokens and role gating (`OBSERVER`, `SUPERVISOR`, `AUDITOR`, `ADMIN`) on APIs & UI | M2 | Survey / R2 |
| 12 | Non-Public Section Gating | Gate Situation Room (`/api/dossiers`), supervisor actions (`/api/signoff`), and forensic verifier behind RBAC | M2 | Survey / R2 |
| 13 | Dual-Supervisor Cryptographic Gate | Require 2 distinct authenticated supervisors with cryptographic ECDSA signatures; reject same-supervisor reuse | M2 | Survey / R2 |
| 14 | Dossier Injection Bypass Elimination | Prevent client submission from pre-filling supervisor sign-offs to bypass HITL gate | M2 | Survey / R2 |
| 15 | Durable Persistent Server Storage | Persist dossiers, SMS anchors, sign-offs, and nullifiers to durable disk storage surviving process restarts | M3 | Survey / R3 |
| 16 | Dossier ID Collision Protection | Return `409 Conflict` on duplicate dossier ID; prevent arbitrary record overwriting | M3 | Survey / R3 |
| 17 | Secure Local Outbox Key Storage | Store AES-256 keys securely in IndexedDB as non-extractable CryptoKeys; remove plaintext JWK from `localStorage` | M3 | Survey / R3 |
| 18 | Observer & Device Attestation Binding | Bind device/observer attestation keys rather than accepting unauthenticated ephemeral self-signed keys | M3 | Survey / R3 |
| 19 | Deterministic Salt & Epoch Nullifier | Derive `observer_secret_salt` deterministically per observer/epoch; reject duplicate nullifiers in same epoch | M4 | Survey / R3 |
| 20 | Transcript & Evidence Merkle Binding | Hash voice transcript and redacted evidence image artifact into Merkle leaf preimages and verify during audit | M4 | Survey / R3 |
| 21 | Strict Groth16 Proof Verification | Remove `publicSignals[0] === "1"` bypass; execute full snarkjs Groth16 verification on Next.js & Python backend | M4 | Survey / R3 |
| 22 | Tamper Rejection Without Fallback | Strictly reject tampered proofs, Merkle leaves, transcripts, images, or signatures across all active endpoints | M4 | Survey / R3 |
| 23 | Real ONNX / Transformers.js Integration | Replace luminance/edge-density heuristic mocks with real client-side ONNX / Transformers.js models | M5 | Survey / R4 |
| 24 | Multilingual Edge AI Processing | Support English, Nigerian Pidgin, Hausa, Yoruba, and Igbo in speech/text processing | M5 | Survey / R4 |
| 25 | Device-Capability Gating & Fallback | Device memory & hardware capability gating; honest confidence reporting; fallback to manual review | M5 | Survey / R4 |
| 26 | Lint & Build Cleanliness | Configure ESLint and Next.js build to pass cleanly with zero errors (`npm run lint`, `npm run build`) | M6 | Survey / AC |
| 27 | Existing ZK & Full Test Preservation | Ensure `npm run test:zk` and `npm run test:full` continue passing with full cryptographic integrity | M6 | Survey / AC |
| 28 | Comprehensive Automated Verification | Automated tests for Auth/RBAC, Persistence across restart, Mobile UX/jargon/PWA, and Edge AI | M6 | Survey / AC |
| 29 | Final Adversarial Coverage Hardening | White-box stress testing and adversarial edge-case verification via Challenger | M6 | Survey / Final |

---

## Milestones

| # | Name | Scope | Dependencies | Status |
|---|------|-------|-------------|--------|
| M1 | Mobile UX, Plain Language & Offline PWA | Features 1–10: Viewport 360-430px, >=44px touch targets, plain language UI, preset removal, draggable masks, transcript preservation, iOS motion, speech lang sync, GNSS binding, offline PWA | None | DONE |
| M2 | Auth Gating, RBAC & Dual-Supervisor HITL | Features 11–14: Role-based auth on APIs & UI, Situation Room gating, cryptographic dual-supervisor sign-offs, injection bypass elimination | None | DONE |
| M3 | Server Persistence, Outbox & Attestation | Features 15–18: Durable storage engine surviving restarts, dossier collision protection, secure outbox keys in IndexedDB, observer attestation binding | M2 | DONE |
| M4 | Cryptographic Verification Integrity | Features 19–22: Deterministic salt, epoch-based nullifier deduplication, transcript & artifact Merkle leaf binding, strict Groth16 verifier without bypass | M3 | DONE |
| M5 | Real Client-Side Edge AI Integration | Features 23–25: Real ONNX/Transformers.js models, multilingual text/audio, device-capability gating, manual review fallback | M1 | DONE |
| M6 | Final E2E Test Suite Pass & Adversarial Hardening | Features 26–29: 100% pass of E2E test suite (Tiers 1-4) published by E2E Testing Track, followed by Tier 5 adversarial coverage hardening | M1, M2, M3, M4, M5 | DONE |

---

## Interface Contracts

### 1. Auth & Session Management (`src/lib/auth/session.ts`)
```typescript
export type UserRole = "OBSERVER" | "SUPERVISOR" | "AUDITOR" | "ADMIN";

export interface AuthSession {
  userId: string;
  name: string;
  organization: string;
  role: UserRole;
  token: string;
  expiresAt: string;
}

export function verifyAuthHeader(headerValue: string | null): AuthSession | null;
export function requireRole(session: AuthSession | null, allowedRoles: UserRole[]): void;
```

### 2. Dual-Supervisor Sign-Off (`src/types/zeroeye.ts` & `src/lib/server/`)
```typescript
export interface SupervisorSignOff {
  supervisorId: string;
  supervisorName: string;
  organization: string;
  signedAtIso: string;
  notes: string;
  publicKeyJwk: JsonWebKey;
  signatureHex: string; // ECDSA P-256 signature over dossier.id + dossier.merkleSeal.merkleRoot
}
```

### 3. Server Durable Storage Engine (`src/lib/server/storage-engine.ts`)
```typescript
export interface DurableStorageEngine {
  getDossier(id: string): Promise<ZeroEyeDossier | null>;
  listDossiers(): Promise<ZeroEyeDossier[]>;
  storeDossier(dossier: ZeroEyeDossier): Promise<{ status: "stored" | "conflict"; message?: string }>;
  getSmsAnchor(prefix: string): Promise<SMSHeartbeatAnchor | null>;
  storeSmsAnchor(anchor: SMSHeartbeatAnchor): Promise<void>;
  hasNullifier(nullifier: string, epochId: string): Promise<boolean>;
  recordNullifier(nullifier: string, epochId: string, dossierId: string): Promise<boolean>;
  addSupervisorSignOff(dossierId: string, signOff: SupervisorSignOff): Promise<ZeroEyeDossier>;
}
```

### 4. Merkle Leaf Preimages & Artifact Binding (`src/lib/crypto/merkle-seal.ts`)
```typescript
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
```

### 5. Edge AI Optical & Multilingual Triage (`src/lib/ai/edge-vlm-pii.ts`)
```typescript
export interface EdgeAiTriageResult {
  executionTier: "ONNX_Web" | "Transformers_JS" | "Manual_Review_Fallback";
  opticalCategory: IncidentCategory;
  opticalConfidence: number;
  voiceTranscript: string;
  detectedLanguage: string;
  englishTranslation: string;
  requiresManualReview: boolean;
  modelMetrics: {
    inferenceTimeMs: number;
    memoryGated: boolean;
  };
}
```

---

## Code Layout
- `src/app/api/`: Next.js REST API routes (`dossiers`, `signoff`, `sms-anchor`, `auth`)
- `src/components/`: Client UI components (`ZeroEyeWorkbench.tsx`, auth modals, redaction overlay)
- `src/lib/ai/`: Edge AI inference (`edge-vlm-pii.ts`, ONNX / Transformers.js loaders)
- `src/lib/auth/`: Role-based authentication & session tokens (`session.ts`)
- `src/lib/crypto/`: Cryptographic primitives (`merkle-seal.ts`, `sensor-liveness.ts`)
- `src/lib/server/`: Server storage and verification (`situation-room-store.ts`, `storage-engine.ts`)
- `src/lib/storage/`: Client offline storage (`offline-outbox.ts`)
- `src/lib/zk/`: Circom zero-knowledge provers & verifiers (`zk-prover.ts`, `zk-verifier.ts`)
- `circuits/`: Circom circuit definitions (`zk_location.circom`)
- `backend/`: Python FastAPI service (`main.py`)
- `public/`: Web manifest and service worker (`sw.js`, `manifest.json`, `/zk/*`)
- `scripts/`: ZK compilation, testing, and verification scripts
- `tests/e2e/`: Requirement-driven opaque-box test suites (Tiers 1-4)
