# Architecture and Technical Design — ZeroEye

## 1. Overview
ZeroEye is an offline-first Progressive Web Application (PWA) and Civil Society Situation Room ledger designed for Track 5 of the `#AI4Elections` Hackathon. It enables field observers to capture tamper-evident, face-redacted, zero-knowledge geofenced observations on low-end smartphones—even without broadband—and routes them into a severity-ranked dual-supervisor review workflow.

```mermaid
flowchart LR
  Obs["Field Observer (PWA)"] --> Face["UltraFace-RFB-320 ONNX (Auto Face Blur)"]
  Obs --> ZK["Circom Groth16 + Poseidon(4) Nullifier"]
  Obs --> Triage["Track 5 ONNX Triage & Severity (0-4)"]
  Face --> Seal["8-Leaf SHA-256 Merkle + Non-Extractable ECDSA P-256"]
  ZK --> Seal
  Triage --> Seal
  Seal --> Vault["AES-GCM-256 IndexedDB Outbox + 160-char SMS Anchor"]
  Vault -->|"Online Sync / Out-of-Band SMS"| API["Next.js API (HMAC-SHA256 Auth + PU Bounds Check)"]
  API --> Store["Atomic File-Backed Store (Zero Raw GPS / Zero PII)"]
  Store --> SitRoom["Situation Room (Severity Queue + 2-of-2 Supervisor ECDSA Gate)"]
  Store --> Verifier["Standalone Forensic Verifier (In-Browser Audit)"]
```

---

## 2. Components

| Component | Responsibility | Technology | Key Files |
|---|---|---|---|
| **Field Capture Workspace** | Camera/image capture, snap-to-freeze, manual PII masking, multilingual UI (5 languages), explicit GPS check | Next.js 15, React 19, Tailwind CSS 4 | `src/components/workspaces/FieldCaptureWorkspace.tsx`, `src/lib/i18n/field-copy.ts` |
| **On-Device Face Redaction** | Automatic offline neural face detection & irreversible block pixelation | `onnxruntime-web`, UltraFace-RFB-320 (1.3 MB) | `src/lib/ai/face-detector-onnx.ts`, `public/models/ultraface-rfb-320.onnx` |
| **Edge Incident Triage & Severity** | Word (1,2) + Char (3,5) TF-IDF + dual-head ONNX classification & severity regression (`0–4`) + `< 0.65` abstention + `< 2GB` RAM gate | `onnxruntime-web`, scikit-learn, ONNX Opset 14 | `src/lib/ai/edge-vlm-pii.ts`, `ml/train_triage_model.py`, `public/models/zeroeye-classifier.onnx` |
| **Zero-Knowledge Geofence Prover** | Proves `obs_lat, obs_lon` inside registered 150m PU box + emits GPS-jitter-invariant `Poseidon(4)` nullifier | Circom 2.1.6, `snarkjs` Groth16 (BN128) | `circuits/zk_location.circom`, `src/lib/zk/zk-prover.ts`, `src/lib/zk/zk-verifier.ts` |
| **Cryptographic Sealing & Device Keys** | 8-leaf SHA-256 Merkle tree + non-extractable WebCrypto ECDSA P-256 signing + AES-GCM-256 encrypted outbox + Vault Wipe | WebCrypto SubtleCrypto, Dexie (IndexedDB) | `src/lib/crypto/merkle-seal.ts`, `src/lib/crypto/device-keys.ts`, `src/lib/storage/offline-outbox.ts` |
| **Authentication & RBAC** | Server-side HMAC-SHA256 signed session tokens (`zeroeye_v2.*`), constant-time login, public-key-only enrollment | Node `crypto`, Next.js App Router API | `src/lib/auth/session.ts`, `src/app/api/auth/login/route.ts`, `src/app/api/auth/enroll/route.ts` |
| **Situation Room & Track 5 Insights** | Severity-ranked triage queue, 2-of-2 supervisor ECDSA sign-off, privacy-suppressed (`k >= 5`) logistics/accessibility analytics | Next.js 15, `GradientBoostingRegressor` | `src/components/workspaces/SituationRoomWorkspace.tsx`, `src/components/workspaces/Track5InsightsPanel.tsx` |
| **Offline PWA Service Worker** | Precaches app shell, ZK `.wasm`/`.zkey`, and both `.onnx` models for zero-connectivity operation | Service Worker Cache API | `public/sw.js` |

---

## 3. Data Flow & Personal Data Boundaries
1. **Strictly On-Device (Never Transmitted):** Raw GPS coordinates (`obs_lat`, `obs_lon`), raw PVC VIN input, unredacted camera RGBA pixels, non-extractable AES-GCM vault key, and non-extractable ECDSA P-256 private keys.
2. **Transmitted to Situation Room:** Redacted JPEG evidence, 8-leaf SHA-256 Merkle hashes (including hash of unredacted tensor for forensic chain-of-custody without exposing raw pixels), Groth16 proof + public PU bounds + `Poseidon(4)` nullifier, ECDSA public JWK + signature, ONNX triage metadata, and 160-char SMS anchor.
3. **Retention & Deletion:** Observers can delete any individual outbox dossier or invoke **Emergency Wipe Vault** to purge IndexedDB (`outbox`, `keys`, `signingKeys`) and session tokens immediately.

---

## 4. Models and Guardrails
- **Triage & Severity Model (`zeroeye-classifier.onnx`):** Standard ONNX graph (`MatMul → Add → Softmax` + `MatMul → Add → Clip(0,4)`). Any prediction with confidence `< 0.65`, extreme optical degradation (`luminance < 15` or `> 245`), inference timeout (`> 5000 ms`), or `< 2 GB` device RAM automatically sets `requiresManualReview = true`.
- **Face Detector (`ultraface-rfb-320.onnx`):** Runs locally in `onnxruntime-web` with `0.65` confidence threshold and `0.35` IoU NMS, padding bounding boxes by `8%` for stronger bystander anonymity. Automatically skipped on `< 2 GB` RAM devices to prevent browser crashes.

---

## 5. Human Oversight Points
- **Point 1 (Field Observer):** Reviews frozen photo, adds manual PVC VIN or extra face masks, confirms polling unit and language before sealing.
- **Point 2 (Situation Room Supervisor 1):** Reviews severity-ranked & manual-review-flagged dossiers, inspects redacted frame, translated text, and cryptographic badges, and applies ECDSA P-256 signature #1.
- **Point 3 (Situation Room Supervisor 2):** Distinct accredited supervisor with a distinct ECDSA P-256 key independently verifies and applies signature #2 before status transitions to `PUBLISHED_TO_OBSERVATORY`.
- **If no human is available:** Dossiers remain strictly in `PENDING_SUPERVISOR_REVIEW` or `SUPERVISOR_1_SIGNED`—ZeroEye never auto-publishes.

---

## 6. Security and Privacy Design (STRIDE Summary)

| Threat | Component | Mitigation | Residual Risk |
|---|---|---|---|
| **Spoofing (Auth / Role Forgery)** | Session API & `/api/signoff` | Server-side HMAC-SHA256 signed tokens (`timingSafeEqual`), disabled `/api/auth` POST minting, `session.userId === signOff.supervisorId` binding, registered public key check. | Shared demo passcodes must be replaced with MFA/IdP in production. |
| **Spoofing (Fake Location / Wrong PU)** | ZK Prover & `/api/dossiers` | Circom Groth16 proof + server-side `verifyZkPollingUnitBinding` verifying `publicSignals[2..5]` match an authoritative entry in `PUBLIC_POLLING_UNITS`; no silent GPS fabrication. | Rooted Android OS-level mock GPS injection prior to browser API. |
| **Tampering (Post-Capture Edits)** | Dossier Payload | 8-leaf SHA-256 Merkle tree + preimage binding on redacted image (Leaf 1) & transcript (Leaf 3) + ECDSA P-256 signature. | Requires observers to trust local browser runtime at capture moment. |
| **Repudiation / Sybil Spam** | Dossier Submission | Non-extractable device ECDSA P-256 keys + GPS-jitter-invariant `Poseidon(4)(salt, pu_lat_min, pu_lon_min, epoch)` nullifier replay cache. | Multi-device Sybil attacks require physical CSO accreditation vetting. |
| **Information Disclosure** | Local Device & Server Store | Zero raw GPS persisted; UltraFace ONNX face blur; AES-GCM-256 IndexedDB encryption; Emergency Vault Wipe; `k >= 5` analytics suppression. | Manual mask discipline needed for PVC VIN cards. |
| **Denial of Service (Mobile OOM)** | Edge AI Runtime | `< 2 GB` RAM capability gating + 5,000 ms inference timeout guardrail + Service Worker offline precaching. | Very large camera resolutions downscaled to max `960px` width. |

---

## 7. Deployment & Operations
- **Single-Stack Architecture:** Next.js 15 App Router serves both the offline-first PWA frontend and the cryptographic verification API routes (legacy disconnected Python FastAPI stub removed to eliminate duplicate unauthenticated attack surface).
- **Offline Operation:** `public/sw.js` (`zeroeye-edge-v5`) precaches `/`, `/workbench`, `/verifier`, `/zk/*`, and `/models/*` so observers can capture, redact, prove, and encrypt completely offline.

---

## 8. Architectural Decision Log (ADR)

| Date | Decision | Alternatives Considered | Reason |
|---|---|---|---|
| 2026-11-27 | Use `Poseidon(4)(salt, pu_lat_min, pu_lon_min, epoch)` in `zk_location.circom` | Hashing raw `obs_lat, obs_lon` | Hashing raw GPS broke Sybil resistance under 1m GPS jitter; additive `salt + epoch` allowed collisions. |
| 2026-11-27 | Dual-head TF-IDF + Logistic/Ridge ONNX (86 KB) + UltraFace-RFB-320 ONNX (1.3 MB) | 1B+ browser VLM or cloud LLM API | Fits in `< 1.5 MB` offline cache, runs in `< 5 ms` on low-end phones, zero cloud PII exposure, fully auditable weights. |
| 2026-11-27 | Non-extractable WebCrypto ECDSA P-256 device keys + HMAC-SHA256 sessions | Hardcoded JWK keypairs / unsigned Base64 tokens | Eliminates client-bundle private key leakage and bearer token forgery. |
| 2026-11-27 | Consolidate backend into Next.js API routes (remove `backend/main.py`) | Maintaining dual FastAPI + Next.js verifiers | Eliminates divergent verification logic, `subprocess` Node shell-outs, and unauthenticated CORS `*` endpoints. |
