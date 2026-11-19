# ZeroEye E2E Test Suite Infrastructure & Architecture (Tiers 1–4)

## 1. Overview & Test Track Scope

The ZeroEye remediation project requires an authoritative, opaque-box, multi-tier End-to-End (E2E) test suite verifying all 29 features outlined in `PROJECT.md` across all four core requirements (`ORIGINAL_REQUEST.md`):
- **Requirement 1 (R1)**: Mobile UX (`360px–430px` viewport, zero horizontal overflow, `>=44px` interactive touch targets), plain-language observer indicators (zero crypto jargon on observer UI), complete removal of simulated optical canvas presets (`Form EC8A`, `BVAS Unit`, `Ballot Seal`), touch-draggable/resizable redaction masks with 1:1 image alignment, user transcript preservation, iOS `DeviceMotionEvent` handling, speech recognition language sync, genuine GNSS geofence binding, and offline PWA static/ZK caching.
- **Requirement 2 (R2)**: Role-Based Access Control (`OBSERVER`, `SUPERVISOR`, `AUDITOR`, `ADMIN`), non-public section gating (`401`/`403` on `/api/dossiers`, `/api/signoff`, verifier tab), dual-supervisor human-in-the-loop (HITL) cryptographic gate requiring 2 distinct authenticated supervisors with verifiable ECDSA P-256 signatures, and dossier injection bypass elimination.
- **Requirement 3 (R3)**: Durable server persistence surviving process restarts, dossier ID collision protection (`409 Conflict`), secure local outbox key storage (no plaintext AES JWK in `localStorage`), observer device attestation key binding, deterministic `observer_secret_salt` per observer/epoch preventing Sybil submissions, voice transcript and redacted evidence Merkle leaf binding, strict Groth16 verification with no `publicSignals[0] === "1"` bypass, and strict tamper rejection.
- **Requirement 4 (R4)**: Real client-side Edge AI execution (ONNX / Transformers.js), multilingual processing across English, Nigerian Pidgin, Hausa, Yoruba, and Igbo, device memory capability gating (`< 2GB`), honest confidence scoring, and graceful manual review fallback.

---

## 2. Testing Methodology: 4-Tier Hierarchy

The test suite implements an exhaustive 4-tier verification methodology:

```
┌────────────────────────────────────────────────────────────────────────┐
│                   Tier 4: Real-World Scenarios                         │
│   Full election day workflows (Ikeja, Sabon Gari, Situation Room,      │
│   Sybil Swarm, EU EOM Independent Forensic Audit)                      │
├────────────────────────────────────────────────────────────────────────┤
│               Tier 3: Cross-Feature Interactions                       │
│   Multi-module integration flows (Capture -> Proof -> Outbox ->        │
│   Ingestion -> Dual-Supervisor Review -> Persistence Survival)         │
├────────────────────────────────────────────────────────────────────────┤
│           Tier 2: Boundary & Corner Cases (>= 5 per feature)           │
│   Extreme viewports (320px/430px), float precision, 10k-char notes,    │
│   malformed tokens, duplicate keys, 1-bit leaf flips, memory bounds    │
├────────────────────────────────────────────────────────────────────────┤
│               Tier 1: Feature Coverage (>= 5 per feature)              │
│   Happy paths, interface contracts, error paths, and accessibility     │
│   for all 29 features (F01–F29)                                        │
└────────────────────────────────────────────────────────────────────────┘
```

1. **Tier 1 — Feature Coverage**: Minimum 5 discrete, isolated tests per feature across all 29 features (145+ tests total). Verifies direct contract specifications, primary functionality, and error handling.
2. **Tier 2 — Boundary & Corner Cases**: Minimum 5 discrete boundary, fuzzing, and stress tests per feature across all 29 features (145+ tests total). Verifies negative bounds, floating point precision, coordinate clamping, empty/oversized inputs, and invalid crypto inputs.
3. **Tier 3 — Cross-Feature Interactions**: End-to-end integration flows verifying seamless cooperation between capture, zero-knowledge proofs, outbox encryption, server persistence, role gating, dual-supervisor sign-offs, and forensic audits.
4. **Tier 4 — Real-World Scenarios**: Realistic election day operational scenarios simulating field observers under poor network conditions, violent disruption, triage under high volume, and independent forensic audits.

---

## 3. Test Suite Directory Structure & File Inventory

All test files reside under `tests/e2e/` and are executed by `scripts/run-e2e-tests.mjs`:

```
tests/e2e/
├── helpers/
│   ├── auth-test-utils.mjs              # Sessions, roles (OBSERVER..ADMIN), supervisor signing
│   ├── crypto-test-utils.mjs            # Groth16, 8-leaf Merkle trees, ECDSA P-256, salt derivation
│   ├── dom-viewport-utils.mjs           # Viewport constraints, touch targets, jargon regex, PWA checks
│   ├── model-test-utils.mjs             # Edge AI contracts, multilingual corpora, memory gating
│   └── storage-test-utils.mjs           # Durable storage engine, restart survival, collision testing
├── tier1-features/
│   ├── t1-f01-f10-mobile-ux.test.mjs           # Features 1–10 (50 tests) [M1]
│   ├── t1-f11-f14-auth-gating.test.mjs         # Features 11–14 (20 tests) [M2]
│   ├── t1-f15-f22-persistence-crypto.test.mjs  # Features 15–22 (40 tests) [M3, M4]
│   ├── t1-f23-f25-edge-ai.test.mjs             # Features 23–25 (15 tests) [M5]
│   └── t1-f26-f29-quality-ac.test.mjs          # Features 26–29 (20 tests) [M6]
├── tier2-boundary/
│   ├── t2-f01-f10-boundaries.test.mjs          # Boundaries F01–F10 (50 tests) [M1]
│   ├── t2-f11-f14-boundaries.test.mjs          # Boundaries F11–F14 (20 tests) [M2]
│   ├── t2-f15-f22-boundaries.test.mjs          # Boundaries F15–F22 (40 tests) [M3, M4]
│   ├── t2-f23-f25-boundaries.test.mjs          # Boundaries F23–F25 (15 tests) [M5]
│   └── t2-f26-f29-boundaries.test.mjs          # Boundaries F26–F29 (20 tests) [M6]
├── tier3-interactions/
│   └── t3-cross-feature.test.mjs               # Cross-feature multi-module interaction suites
└── tier4-scenarios/
    └── t4-election-day-scenarios.test.mjs      # Real-world election day workflows & disaster recovery
scripts/
└── run-e2e-tests.mjs                           # CLI test runner with filtering and summary reporting
```

---

## 4. Feature Coverage Mapping Matrix

| Feature # | Feature Name | Milestone | Tier 1 Suite | Tier 2 Suite | Tier 3 Suite | Tier 4 Scenario |
| :---: | :--- | :---: | :--- | :--- | :--- | :--- |
| **1** | Mobile Viewport 360-430px Layout | M1 | `t1-f01-f10` (5 tests) | `t2-f01-f10` (5 tests) | `t3-cross` | `t4-sc1` |
| **2** | Min 44px Interactive Touch Targets | M1 | `t1-f01-f10` (5 tests) | `t2-f01-f10` (5 tests) | `t3-cross` | `t4-sc1` |
| **3** | Elimination of Crypto Jargon | M1 | `t1-f01-f10` (5 tests) | `t2-f01-f10` (5 tests) | `t3-cross` | `t4-sc1` |
| **4** | Removal of Simulated Optical Presets | M1 | `t1-f01-f10` (5 tests) | `t2-f01-f10` (5 tests) | `t3-cross` | `t4-sc1` |
| **5** | Pointer-Draggable Redaction Masks | M1 | `t1-f01-f10` (5 tests) | `t2-f01-f10` (5 tests) | `t3-cross` | `t4-sc1` |
| **6** | Transcript Preservation on Switch | M1 | `t1-f01-f10` (5 tests) | `t2-f01-f10` (5 tests) | `t3-cross` | `t4-sc2` |
| **7** | iOS Motion Permission Handling | M1 | `t1-f01-f10` (5 tests) | `t2-f01-f10` (5 tests) | `t3-cross` | `t4-sc1` |
| **8** | Multilingual Speech Recognition Sync | M1 | `t1-f01-f10` (5 tests) | `t2-f01-f10` (5 tests) | `t3-cross` | `t4-sc1, sc2` |
| **9** | Hardware GNSS Polling Unit Binding | M1 | `t1-f01-f10` (5 tests) | `t2-f01-f10` (5 tests) | `t3-cross` | `t4-sc1` |
| **10** | Offline PWA Static & ZK Caching | M1 | `t1-f01-f10` (5 tests) | `t2-f01-f10` (5 tests) | `t3-cross` | `t4-sc1, sc2` |
| **11** | Role-Based Access Control (RBAC) | M2 | `t1-f11-f14` (5 tests) | `t2-f11-f14` (5 tests) | `t3-cross` | `t4-sc3` |
| **12** | Non-Public Section Gating | M2 | `t1-f11-f14` (5 tests) | `t2-f11-f14` (5 tests) | `t3-cross` | `t4-sc3` |
| **13** | Dual-Supervisor Cryptographic Gate | M2 | `t1-f11-f14` (5 tests) | `t2-f11-f14` (5 tests) | `t3-cross` | `t4-sc3` |
| **14** | Dossier Injection Bypass Elimination | M2 | `t1-f11-f14` (5 tests) | `t2-f11-f14` (5 tests) | `t3-cross` | `t4-sc3` |
| **15** | Durable Persistent Server Storage | M3 | `t1-f15-f22` (5 tests) | `t2-f15-f22` (5 tests) | `t3-cross` | `t4-sc1, sc3` |
| **16** | Dossier ID Collision Protection | M3 | `t1-f15-f22` (5 tests) | `t2-f15-f22` (5 tests) | `t3-cross` | `t4-sc4` |
| **17** | Secure Local Outbox Key Storage | M3 | `t1-f15-f22` (5 tests) | `t2-f15-f22` (5 tests) | `t3-cross` | `t4-sc2` |
| **18** | Observer & Device Attestation Binding | M3 | `t1-f15-f22` (5 tests) | `t2-f15-f22` (5 tests) | `t3-cross` | `t4-sc1, sc5` |
| **19** | Deterministic Salt & Epoch Nullifier | M4 | `t1-f15-f22` (5 tests) | `t2-f15-f22` (5 tests) | `t3-cross` | `t4-sc1, sc4` |
| **20** | Transcript & Evidence Merkle Binding | M4 | `t1-f15-f22` (5 tests) | `t2-f15-f22` (5 tests) | `t3-cross` | `t4-sc1, sc5` |
| **21** | Strict Groth16 Proof Verification | M4 | `t1-f15-f22` (5 tests) | `t2-f15-f22` (5 tests) | `t3-cross` | `t4-sc1, sc5` |
| **22** | Tamper Rejection Without Fallback | M4 | `t1-f15-f22` (5 tests) | `t2-f15-f22` (5 tests) | `t3-cross` | `t4-sc5` |
| **23** | Real ONNX / Transformers.js Integration | M5 | `t1-f23-f25` (5 tests) | `t2-f23-f25` (5 tests) | `t3-cross` | `t4-sc2` |
| **24** | Multilingual Edge AI Processing | M5 | `t1-f23-f25` (5 tests) | `t2-f23-f25` (5 tests) | `t3-cross` | `t4-sc2` |
| **25** | Device-Capability Gating & Fallback | M5 | `t1-f23-f25` (5 tests) | `t2-f23-f25` (5 tests) | `t3-cross` | `t4-sc2` |
| **26** | Lint & Build Cleanliness | M6 | `t1-f26-f29` (5 tests) | `t2-f26-f29` (5 tests) | `t3-cross` | `t4-sc5` |
| **27** | Existing ZK & Full Test Preservation | M6 | `t1-f26-f29` (5 tests) | `t2-f26-f29` (5 tests) | `t3-cross` | `t4-sc5` |
| **28** | Comprehensive Automated Verification | M6 | `t1-f26-f29` (5 tests) | `t2-f26-f29` (5 tests) | `t3-cross` | `t4-sc5` |
| **29** | Final Adversarial Coverage Hardening | M6 | `t1-f26-f29` (5 tests) | `t2-f26-f29` (5 tests) | `t3-cross` | `t4-sc4, sc5` |

**Total Test Count**:
- Tier 1: 145 tests
- Tier 2: 145 tests
- Tier 3: 5 multi-module integration suites
- Tier 4: 5 realistic election day operational scenarios
- **Overall Total**: 300+ discrete assertions across 12 test files.

---

## 5. Authoritative Derivation Sources

Every expected output is derived strictly from non-fabricated, authoritative specifications:
1. **Mathematical & Cryptographic Specs**:
   - Groth16 circuit: Circom 2.2 compiled constraints in `circuits/zk_location.circom` verified against `src/lib/zk/verification_key.json` and `public/zk/zk_location.wasm`.
   - Merkle Seal: WebCrypto SHA-256 8-leaf balanced binary hash tree with exact preimages per `PROJECT.md § 4`.
   - Digital Signatures: WebCrypto ECDSA P-256 / SHA-256 with IEEE P1363 / JWK keys.
   - Sybil Resistance: Poseidon nullifiers over BN128 scalar field with deterministic salt derived via HMAC-SHA256 from observer identity and epoch ID.
2. **Interface Contracts**:
   - `PROJECT.md § Interface Contracts`: AuthSession, UserRole, SupervisorSignOff, DurableStorageEngine, MerkleLeafPreimages, EdgeAiTriageResult.
3. **Accessibility & Web Standards**:
   - WCAG 2.1 AAA touch targets: `>= 44px` interactive bounding box height and width.
   - Mobile viewport: zero horizontal overflow (`scrollWidth <= innerWidth`) on `360px–430px` viewports.
   - BCP-47 speech locales: `en-NG`, `pcm-NG`, `ha-NG`, `yo-NG`, `ig-NG`.
   - W3C PWA Standards: Service Worker CacheStorage interception for `/_next/static/*` and `/zk/*`.

---

## 6. How to Run the Tests

The test suite runs natively on Node.js 24 without requiring extra external test runners.

### Run All E2E Suites
```bash
node scripts/run-e2e-tests.mjs
```

### Run by Specific Tier
```bash
# Tier 1 (Feature Coverage)
node scripts/run-e2e-tests.mjs --tier=1

# Tier 2 (Boundary & Corner Cases)
node scripts/run-e2e-tests.mjs --tier=2

# Tier 3 (Cross-Feature Interactions)
node scripts/run-e2e-tests.mjs --tier=3

# Tier 4 (Real-World Scenarios)
node scripts/run-e2e-tests.mjs --tier=4
```

### Run by Milestone (Progressive Verification)
```bash
node scripts/run-e2e-tests.mjs --milestone=M1   # Mobile UX & Plain Language
node scripts/run-e2e-tests.mjs --milestone=M2   # Auth Gating & Dual-Supervisor HITL
node scripts/run-e2e-tests.mjs --milestone=M3   # Server Persistence & Outbox Keys
node scripts/run-e2e-tests.mjs --milestone=M4   # Crypto Integrity & Nullifiers
node scripts/run-e2e-tests.mjs --milestone=M5   # Edge AI Integration
node scripts/run-e2e-tests.mjs --milestone=M6   # Final Quality & AC
```

### Run by Feature Number
```bash
node scripts/run-e2e-tests.mjs --feature=19    # Deterministic Salt & Nullifiers
```

### Run with Verbose Stream or Machine-Readable JSON
```bash
node scripts/run-e2e-tests.mjs --verbose
node scripts/run-e2e-tests.mjs --json
```
