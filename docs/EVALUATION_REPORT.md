# Evaluation Report: ZeroEye (Track 5)

## 1. Objective and Success Criteria
Aligned with `docs/01_technical_briefs/track5_election_observation_accountability.md`:
- **Triage Accuracy & Calibration:** Accurately classify multilingual field incident reports into Electoral Act 2022 categories and predict severity (`0–4`) while safely abstaining on ambiguous inputs.
- **Reporter Safety & Evidence Hygiene:** Zero reporter identity collected by default (anonymous on-device key enrollment; zero voter-card/VIN collection), device-local CSPRNG nullifier secret (server-unlinkable), irreversible on-device face redaction (UltraFace-RFB-320 ONNX), and selective delete / emergency vault wipe.
- **Citizen Feedback Loop (5E):** Non-PII report receipt & handling-status tracker (`GET /api/dossiers/status?id=...`).
- **Offline Reliability & Usability:** Full PWA + IndexedDB AES-GCM outbox + 160-character GSM SMS anchor + client-side time-to-file / completeness instrumentation.

---

## 2. Test Data, Split & Leakage Checks
- **Official Track 5 Starter Dataset (`ml/data/incident_reports_synthetic.csv`):** 400 synthetic English reports across 7 categories with `severity_0_4` labels (5-fold Stratified CV).
- **Multilingual Civic Corpus (`ml/data/multilingual_election_corpus.csv`):** 210 synthetic reports across English, Nigerian Pidgin, Hausa, Yoruba, Igbo, and Code-Switched text, strictly separated into:
  - **Train split:** 110 rows (combined with the 400 official Track 5 rows = 510 unique training rows).
  - **Held-out OOD Test split:** **100 unseen rows** (20 per Electoral Act category on average, spanning all 6 language slices, including indirect/colloquial cases without obvious keywords).
- **Leakage & Parity Guarantees:**
  - `ml/train_triage_model.py` asserts exact normalized text overlap between train and held-out test sets equals **`0`** (`leakage_overlap_count: 0`).
  - **Exact CV/Model Parity:** Benchmark B 5-fold CV uses the **exact same hyperparameters** (`C = 6.0`, `class_weight = "balanced"`, `Ridge(alpha = 0.8)`) and applies 4× multilingual upweighting **strictly inside each training fold** so validation folds remain 100% deduplicated and leak-free.

---

## 3. Baselines
1. **Keyword Rule Baseline (`keyword_baseline_predict`):** Domain substring matcher across all 5 languages.
2. **Track 5 Starter Notebook Baseline (`notebooks/04`):** `TfidfVectorizer` + `LogisticRegression` (7-class CV on `incident_reports_synthetic.csv`) and `GradientBoostingRegressor` on `logistics_deliveries_synthetic.csv`.

---

## 4. Quantitative Results

### A. Triage Classification & Severity Regression (with 95% Bootstrap CIs, 1,000 resamples)

| Benchmark | Split / Method | n | Accuracy (95% CI) | Macro-F1 (95% CI) | Severity MAE (0–4) |
|---|---|---:|---|---|---:|
| **Official Track 5 (7 raw classes)** | 5-fold Stratified CV | 400 | `1.000` | `1.000` | `0.526` ($R^2 = 0.746$) |
| **Combined ZeroEye (5 classes)** | Exact-Parity 5-fold CV | 510 | `0.929` | `0.928` | `0.592` |
| **Held-Out OOD Multilingual** | Keyword Rule Baseline | 100 | `0.710` (`71/100`, `[0.620, 0.790]`) | `0.733` (`[0.647, 0.808]`) | — |
| **Held-Out OOD Multilingual** | **ZeroEye ONNX Model** | 100 | **`0.910`** (`91/100`, `[0.850, 0.960]`) | **`0.909`** (`[0.841, 0.958]`) | **`0.540`** |

- **Paired McNemar Exact Test (ONNX vs. Keyword Baseline on $n = 100$):** ONNX correct / Keyword wrong = **`23`**, Keyword correct / ONNX wrong = **`3`**, two-sided exact **$p = 0.0001$**.

### B. Per-Class Performance (Held-Out OOD Multilingual, $n = 100$)

| Electoral Act Category | Precision | Recall | F1 | Support |
|---|---:|---:|---:|---:|
| `EC8A_Posted_Clean` | 0.957 | 0.957 | 0.957 | 23 |
| `BVAS_Technical_Issue` | 1.000 | 0.895 | 0.944 | 19 |
| `Accessibility_Barrier` | 0.826 | 1.000 | 0.905 | 19 |
| `Logistics_Delay` | 0.944 | 0.850 | 0.895 | 20 |
| `Crowd_Disruption` | 0.842 | 0.842 | 0.842 | 19 |

### C. Confusion Matrix (Rows = True, Cols = Predicted; Held-Out OOD, $n = 100$)

| True \ Predicted | EC8A | Logistics | BVAS | Crowd | Accessibility |
|---|---:|---:|---:|---:|---:|
| **EC8A_Posted_Clean** | **22** | 1 | 0 | 0 | 0 |
| **Logistics_Delay** | 0 | **17** | 0 | 2 | 1 |
| **BVAS_Technical_Issue** | 0 | 0 | **17** | 1 | 1 |
| **Crowd_Disruption** | 1 | 0 | 0 | **16** | 2 |
| **Accessibility_Barrier** | 0 | 0 | 0 | 0 | **19** |

### D. Track 5 Logistics & Polling Unit Analytics (`ml/generate_track5_insights.py`)
- **Logistics Delay Model (`GradientBoostingRegressor`, $n = 300$, 5-fold CV):** $R^2 = 0.705$, MAE $= 0.754$ hours.
- **Connectivity & Inclusion Gaps (`polling_units_synthetic.csv`, $n = 900$):** `41.8%` (`376/900`) lack 3G/4G (`none` or `2G`), `55.6%` (`500/900`) lack accessible venues, and `47.3%` lack grid power.

---

## 5. Human-in-the-Loop Impact & Selective Calibration
- At the `0.65` confidence threshold on the $n = 100$ OOD split:
  - **Coverage (auto-triaged without low-confidence flag):** `66/100` (`66%`), with `66/66` correct on this synthetic benchmark.
  - **Abstention (routed to mandatory manual supervisor review):** `34/100` (`34%`), catching **`9/9` misclassifications**.
  - *Caveat:* Because this evaluation uses synthetic author-written test examples rather than live field transcripts, real-world field corpora should be expected to show non-zero selective error above `0.65`, which is why **2-of-2 human supervisor sign-off remains mandatory for every dossier regardless of AI confidence**.

---

## 6. Robustness & Cryptographic Audit
Verified via `npm run test:zk` and `npm run test:dod`:
- **Groth16 zk-Location (`Poseidon(4)` nullifier):** Prove `~720–880 ms`, Verify `~37–44 ms`; GPS-jitter-invariant within the same polling unit & epoch; non-additive `(salt - 1, epoch + 1)` collision resistance verified.
- **Server-Side Security Gates:** Unauthenticated `POST /api/auth` blocked (`405`); forged unsigned and tampered HMAC tokens rejected (`401`); private-key transmission rejected (`400`); deprecated VIN enrollment rejected (`400`); wrong-PU Groth16 bounds rejected; `DEMO_SIMULATED_GPS` flagged as `DEMO_UNVERIFIED_GPS` rather than verified presence; supervisor impersonation (`403`) and duplicate signing (`409`) blocked.

---

## 7. Usability, Accessibility & Time-to-File Protocol
- **Measured System Latency (Scripted Benchmark):** End-to-end cryptographic sealing + ONNX triage (`< 5 ms`) + UltraFace-RFB-320 face redaction (`< 120 ms` WASM) + Groth16 witness proving (`~0.8 s`) + API audit completes in **under 2 seconds** of compute time once an observer taps **Lock & Send Observation**.
- **Built-In Time-to-File & Completeness Telemetry:** `FieldCaptureWorkspace` includes a local-only timer (`filingSec`) and 4-point completeness indicator (photo, category, notes, location) displayed on the filing receipt to support structured usability trials without collecting user PII.
- **Honest Gap (Not Yet Conducted):** Formal moderated usability testing with external consented human observers (including low-literacy and PWD participants) has **not** yet been conducted and is a required pre-pilot gate before real-world use. We deliberately do not report fabricated participant timings.

---

## 8. Documented Failure Cases (All 9 Misclassifications on $n = 100$ OOD)

| ID | Language | Input Excerpt | True | Predicted | Conf | Caught by `< 0.65` Gate? |
|---|---|---|---|---|---:|---|
| `ML-202` | English | *"Voting did not start at 8:30 AM because ballot booklets were still at the ward collation center."* | `Logistics_Delay` | `Accessibility_Barrier` | `0.384` | Yes |
| `ML-207` | Pidgin | *"Half past nine don pass, INEC people never carry ballot box come this ward."* | `Logistics_Delay` | `Crowd_Disruption` | `0.386` | Yes |
| `ML-231` | English | *"The sun is very hot and nothing has happened yet since morning."* | `Logistics_Delay` | `Crowd_Disruption` | `0.322` | Yes |
| `ML-233` | Pidgin | *"Dis small tablet wey dem hold no dey respond when person put hand."* | `BVAS_Technical_Issue` | `Accessibility_Barrier` | `0.298` | Yes |
| `ML-234` | Hausa | *"Murya ta yi zafi a layi tsakanin matasa amma ba a kai ga duka ba."* | `Crowd_Disruption` | `Accessibility_Barrier` | `0.284` | Yes |
| `ML-237` | English | *"Accreditation and casting ran uninterrupted from morning until close with result sheets displayed publicly."* | `EC8A_Posted_Clean` | `Logistics_Delay` | `0.393` | Yes |
| `ML-243` | English | *"Both accreditation devices lost charge before noon with no generator or backup battery on site."* | `BVAS_Technical_Issue` | `Crowd_Disruption` | `0.526` | Yes |
| `ML-269` | Hausa | *"Wasu matasa dauke da makamai sun shiga rumfar zabe suna barazana ga masu kada kuri'a."* | `Crowd_Disruption` | `Accessibility_Barrier` | `0.340` | Yes |
| `ML-280` | Yoruba | *"Awon janduku wo ibudo idibo lati tu apoti ibo ka ki awon olopaa to le won lo."* | `Crowd_Disruption` | `EC8A_Posted_Clean` | `0.303` | Yes |

---

## 9. Reproducibility
```bash
.venv/bin/python ml/train_triage_model.py
.venv/bin/python ml/generate_track5_insights.py
npm run test:zk
npx tsc --noEmit && npm run build
npm run test:dod
```
