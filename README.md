# ZeroEye — Verifiable Civic Witness Ledger for Election Observers

> Offline-first, privacy-preserving election observation PWA combining real on-device ONNX AI (triage, severity ranking & automatic face redaction), Circom Groth16 zero-knowledge location proofs, and dual-supervisor verification.  
> **Track:** Track 5 (Election Observation & Citizen Accountability — 5A, 5B, 5C) | **Hackathon:** #AI4Elections (2026–2027) | **Status:** Working Prototype

---

## Problem
Analysis of the official `#AI4Elections` Track 5 synthetic polling-unit dataset (`polling_units_synthetic.csv`, $n = 900$) reveals that **41.8% (376/900)** of polling units have **`none` or `2G` connectivity** and **55.6% (500/900)** lack accessible venues. Field observers face a painful tradeoff: cloud apps fail offline and leak reporter GPS/bystander identities, while anonymous uploads are easily spoofed and flood situation rooms with unranked multilingual noise. See [docs/PROBLEM_STATEMENT.md](./docs/PROBLEM_STATEMENT.md).

## What It Does (and Does NOT Do)
- **Does:**
  - Automatically detects and irreversibly pixelates bystander faces on-device using offline **UltraFace-RFB-320 ONNX** (1.3 MB) in `onnxruntime-web`, plus manual drag/resize masks for PVC VINs.
  - Classifies multilingual observations (English, Nigerian Pidgin, Hausa, Yoruba, Igbo, Code-Switched) into Electoral Act 2022 procedural categories and predicts **severity (`0–4`)** using a trained **86 KB dual-head ONNX model** (`public/models/zeroeye-classifier.onnx`) with a `< 0.65` confidence abstention gate.
  - Proves polling-unit perimeter presence (`150m × 150m`) in-browser via **Circom 2.1 Groth16** with a GPS-jitter-invariant **Poseidon(4) nullifier**—never exporting raw GPS coordinates—and validates Polling Unit bounds server-side.
  - Seals evidence in an **8-leaf SHA-256 Merkle Tree** signed by a **non-extractable WebCrypto ECDSA P-256** device key, encrypts offline reports via **AES-GCM-256** in IndexedDB, generates **160-character GSM SMS anchors**, and provides an **Emergency Wipe Vault** button.
  - Ranks Situation Room reports by AI severity + manual-review flags, surfaces **Track 5 Logistics & Accessibility Insights** (`k >= 5` privacy suppressed), and requires **2-of-2 distinct CSO supervisor ECDSA signatures** prior to publication.
- **Does NOT:**
  - Declare election outcomes, tally official results, or adjudicate disputes.
  - Connect to or test any live INEC infrastructure, IReV, or BVAS systems.
  - Store raw GPS coordinates, raw PVC VINs, or client-side hardcoded private keys.

---

## Quick Start

### Prerequisites
- Node.js `>= 20` (tested on Node `v24.7.0`)
- Python `>= 3.10` (only needed to re-run ML training/evaluation; trained `.onnx` & `.json` artifacts are already committed)
- Optional: `circom` (only needed to recompile `circuits/zk_location.circom`; compiled `.wasm`/`.zkey` are already committed)

### 1. Install & Run the Web App
```bash
npm install
npm run test:zk      # Runs Circom Groth16 + Poseidon(4) Sybil/jitter/tamper suite
npm run dev          # Starts Next.js 15 PWA at http://localhost:3000
```

### 2. Reproduce ML Training, ONNX Export & Track 5 Insights
```bash
python3 -m venv .venv
.venv/bin/pip install scikit-learn numpy pandas onnx skl2onnx
.venv/bin/python ml/train_triage_model.py
.venv/bin/python ml/generate_track5_insights.py
```

### 3. Production Type-Check & Build
```bash
npx tsc --noEmit
npm run build
```

---

## Demo Walkthrough & Portals

All three workspaces are directly accessible from the Landing Page (`/`):

1. **Field Observer App (`/workbench`)**
   - Complete the 3-step Pre-Flight onboarding using either **Citizen PVC/VIN** (any 19 alphanumeric chars, e.g. `90F5B12345678901234` — hashed strictly on-device, never transmitted) or **CSO Code** (e.g. `ZE-YIAGA-2026`).
   - Switch Observation Language (English, Pidgin, Hausa, Yoruba, Igbo) to see the localized Field Capture UI.
   - Load a photo or snap from camera, add optional PVC masks, check **Demo Mode** if testing off-site (or verify real GPS on-site), enter a multilingual note, and submit.
   - Open **Saved Reports** to view AES-GCM encryption details, copy/send the 160-char SMS anchor, delete individual reports, or test **Emergency Wipe Vault**.

2. **CSO Situation Room (`/admin/situation-room`)**
   - Sign in with accredited staff demo credentials (authenticated via server-side HMAC-SHA256 sessions + non-extractable device ECDSA P-256 keys):
     - **Supervisor 1:** ID `SUP-YIAGA-104` | Passcode `ZeroEye-Sup1-2026!`
     - **Supervisor 2:** ID `SUP-SITROOM-209` | Passcode `ZeroEye-Sup2-2026!`
     - **Auditor:** ID `AUDITOR-EU-401` | Passcode `ZeroEye-Audit-2026!`
   - Inspect the **Severity-Ranked Triage Ledger**, co-sign a dossier as Supervisor 1, sign out, and sign in as Supervisor 2 to complete the **2-of-2 publication gate**.
   - Switch to **Track 5 Logistics & Accessibility Insights** to view privacy-suppressed (`k >= 5`) state accessibility gaps and `GradientBoostingRegressor` delivery delay drivers.

3. **Independent Forensic Verifier (`/verifier`)**
   - Load any exported `.zeroeye.json` dossier manifest, click any of the 8 Merkle leaves, click **Tamper 1 Byte**, and observe immediate cryptographic tamper detection alongside real `snarkjs.groth16.verify` and Polling Unit bounds validation.

---

## Results Summary

| Benchmark | Model / Method | Metric | Value | Notes |
|---|---|---|---:|---|
| Official Track 5 (`incident_reports_synthetic.csv`, $n=400$) | Trained TF-IDF + Logistic/Ridge (5-fold CV) | Macro-F1 / Sev MAE | `1.000` / `0.526` | Templated synthetic starter pack |
| Combined 5-Class Electoral Act ($n=510$) | ZeroEye ONNX Triage (5-fold CV) | Accuracy / Macro-F1 | `0.929` / `0.928` | 400 Track 5 + 110 multilingual train |
| Held-Out OOD Multilingual ($n=35$, 0 leakage) | Keyword Rule Baseline | Accuracy / Macro-F1 | `0.800` / `0.815` | Baseline comparison |
| Held-Out OOD Multilingual ($n=35$, 0 leakage) | **ZeroEye ONNX Model (All)** | Accuracy / Macro-F1 / Sev MAE | **`0.857`** / **`0.855`** / **`0.509`** | Beats keyword baseline across 6 slices |
| Held-Out OOD Multilingual (Selective, $\text{conf} \ge 0.65$) | **ZeroEye ONNX + Abstention Gate** | Selective Accuracy | **`1.000`** (`22/22`) | **100% (`5/5`) of errors routed to human review** |
| Track 5 Logistics (`logistics_deliveries_synthetic.csv`, $n=300$) | `GradientBoostingRegressor` (5-fold CV) | $R^2$ / MAE | `0.705` / `0.754h` | Distance & rural settlement top drivers |
| Circom Groth16 + `Poseidon(4)` Nullifier | `snarkjs` BN128 | Prove / Verify | `~724 ms` / `~37 ms` | GPS-jitter-invariant, PU-bound |

---

## Mandatory Submission Documentation
- [Problem Statement (≤ 1 page)](./docs/PROBLEM_STATEMENT.md)
- [Model / System Card](./docs/MODEL_CARD.md)
- [Evaluation Report (Metrics, Confusion Matrix & Failure Cases)](./docs/EVALUATION_REPORT.md)
- [Safety, Privacy & Limitations Statement](./docs/SAFETY_AND_LIMITATIONS.md)
- [Datasheet](./docs/DATASHEET.md)
- [Architecture & STRIDE Threat Model](./docs/ARCHITECTURE.md)

---

## Licence & Acknowledgements
- **Code:** [MIT License](./LICENSE)
- **Synthetic Data & Documentation:** CC BY 4.0 (incorporating the `#AI4Elections` synthetic starter pack by Rise Networks and MIT-licensed UltraFace-RFB-320 ONNX weights).
- **Operational Disclaimer:** This prototype is strictly for civic accountability demonstration and is **not approved for operational electoral deployment**.
