# Evaluation Report: ZeroEye (Track 5)

## 1. Objective and Success Criteria
Aligned with `docs/01_technical_briefs/track5_election_observation_accountability.md`:
- **Triage Accuracy & Calibration:** Accurately classify multilingual field incident reports into Electoral Act 2022 categories and predict severity (`0–4`) while safely abstaining on ambiguous inputs.
- **Reporter Safety & Evidence Hygiene:** Zero GPS coordinate leakage (verified via Circom Groth16 + Poseidon(4) nullifier), irreversible on-device face redaction (UltraFace-RFB-320 ONNX), non-extractable ECDSA P-256 device keys, and selective delete / emergency vault wipe.
- **Offline Reliability:** Full PWA + IndexedDB AES-GCM outbox + 160-character GSM SMS anchor, validated against the 41.8% offline/2G polling-unit rate in `polling_units_synthetic.csv`.

---

## 2. Test Data, Split & Leakage Checks
- **Official Track 5 Starter Dataset (`ml/data/incident_reports_synthetic.csv`):** 400 synthetic English reports across 7 categories (`logistics_delay`, `positive_practice`, `intimidation`, `accessibility_barrier`, `information_gap`, `equipment_failure`, `queue_management`) with `severity_0_4` labels. Evaluated via **5-fold Stratified Cross-Validation**.
- **Multilingual Civic Corpus (`ml/data/multilingual_election_corpus.csv`):** 145 synthetic reports across English, Nigerian Pidgin, Hausa, Yoruba, Igbo, and Code-Switched text, strictly separated into:
  - **Train split:** 110 rows (combined with the 400 official Track 5 rows = 510 unique training rows).
  - **Held-out OOD Test split:** 35 rows, including **5 deliberately indirect/ambiguous cases** (`ML-231`–`ML-235`) that avoid obvious domain keywords.
- **Leakage Check:** `ml/train_triage_model.py` asserts exact normalized text overlap between train and held-out test sets equals **`0`** (`leakage_overlap_count: 0`).

---

## 3. Baselines
1. **Keyword Rule Baseline (`keyword_baseline_predict`):** Domain regex/substring matcher across all 5 languages (representing ZeroEye's pre-refactor heuristic).
2. **Track 5 Starter Notebook Baseline (`notebooks/04`):** `TfidfVectorizer` + `LogisticRegression` (7-class CV on `incident_reports_synthetic.csv`) and `GradientBoostingRegressor` on `logistics_deliveries_synthetic.csv`.

---

## 4. Quantitative Results

### A. Triage Classification & Severity Regression

| Benchmark | Split / Method | n | Accuracy | Macro-F1 | Severity MAE (0–4) |
|---|---|---:|---:|---:|---:|
| **Official Track 5 (7 raw classes)** | 5-fold Stratified CV | 400 | 1.000 | 1.000 | 0.526 ($R^2 = 0.748$) |
| **Combined ZeroEye (5 classes)** | 5-fold Stratified CV | 510 | 0.929 | 0.928 | — |
| **Held-Out OOD Multilingual** | Keyword Rule Baseline | 35 | 0.800 | 0.815 | — |
| **Held-Out OOD Multilingual** | **ZeroEye ONNX Model (All)** | 35 | **0.857** | **0.855** | **0.509** |
| **Held-Out OOD Multilingual** | **ZeroEye ONNX (Conf ≥ 0.65)** | 22 | **1.000** | **1.000** | — |

### B. Per-Class Performance (Held-Out OOD Multilingual, $n = 35$)

| Electoral Act Category | Precision | Recall | F1 | Support |
|---|---:|---:|---:|---:|
| `EC8A_Posted_Clean` | 1.000 | 1.000 | 1.000 | 7 |
| `BVAS_Technical_Issue` | 1.000 | 0.857 | 0.923 | 7 |
| `Accessibility_Barrier` | 0.700 | 1.000 | 0.824 | 7 |
| `Crowd_Disruption` | 0.750 | 0.857 | 0.800 | 7 |
| `Logistics_Delay` | 1.000 | 0.571 | 0.727 | 7 |

### C. Confusion Matrix (Rows = True, Cols = Predicted; Held-Out OOD, $n = 35$)

| True \ Predicted | EC8A | Logistics | BVAS | Crowd | Accessibility |
|---|---:|---:|---:|---:|---:|
| **EC8A_Posted_Clean** | **7** | 0 | 0 | 0 | 0 |
| **Logistics_Delay** | 0 | **4** | 0 | 2 | 1 |
| **BVAS_Technical_Issue** | 0 | 0 | **6** | 0 | 1 |
| **Crowd_Disruption** | 0 | 0 | 0 | **6** | 1 |
| **Accessibility_Barrier** | 0 | 0 | 0 | 0 | **7** |

### D. Track 5 Logistics & Polling Unit Analytics (`ml/generate_track5_insights.py`)
- **Logistics Delay Model (`GradientBoostingRegressor`, $n = 300$, 5-fold CV):** $R^2 = 0.705$, MAE $= 0.754$ hours.
- **Connectivity Risk (`polling_units_synthetic.csv`, $n = 900$):** `41.8%` (`376/900`) have `none` or `2G` coverage; `55.6%` (`500/900`) lack accessible venues; `47.3%` lack grid power.

### E. Cryptographic & Edge Runtime Benchmarks
- **Groth16 zk-Location (`Poseidon(4)` nullifier, 563 non-linear constraints):** Prove `~724 ms`, Verify `~37 ms` (Node/WASM).
- **ONNX Triage Inference (`zeroeye-classifier.onnx`, 86 KB):** `< 5 ms` via `onnxruntime-web` WASM.
- **ONNX Face Detection (`ultraface-rfb-320.onnx`, 1.3 MB):** Runs natively via `onnxruntime-web` across Chrome/Firefox/Safari without browser flags; gated off on `< 2 GB RAM` devices.

---

## 5. Human-in-the-Loop Impact
- At the `0.65` confidence threshold on the challenging OOD test set, **37.1% (`13/35`)** of observations are flagged for mandatory human review, while **62.9% (`22/35`)** pass with **100% accuracy (`22/22`)**.
- Crucially, **100% (`5/5`) of misclassifications** had confidence `< 0.40` and were intercepted before reaching standard triage confidence—demonstrating well-calibrated abstention.

---

## 6. Robustness
- **Typos, Diacritics & Code-Switching:** Unicode NFKD folding + `char_wb (3,5)` subword n-grams achieved `1.000` accuracy on held-out code-switched samples (e.g., *"Na'urar BVAS battery don die"*).
- **Cryptographic Tamper & Replay Stress:** Verified via `npm run test:zk` and security integration tests:
  - 1-byte Merkle leaf mutation → rejected.
  - Forged/unsigned session token → `401 Unauthorized`.
  - Valid Groth16 proof bound to wrong polling unit bounds → rejected.
  - Same observer moving ~15m within the same polling unit/epoch → emits identical `Poseidon(4)` nullifier (Sybil replay caught).

---

## 7. Usability & Accessibility
- **WCAG Contrast & Touch:** Light Swiss archival palette (`16.8:1` primary text contrast, `6.1:1` muted text), `44×44px` minimum touch targets, `:focus-visible` outlines, `prefers-reduced-motion`, native `<dialog>` modals.
- **Multilingual Field UI:** Selecting English, Nigerian Pidgin, Hausa, Yoruba, or Igbo localizes Field Capture headings, categories, and primary buttons.

---

## 8. Documented Failure Cases (From `ml/evaluation_metrics.json`)

| ID | Language | Input Text | True | Predicted | Conf | Handled by Gate? | Root Cause & Next Fix |
|---|---|---|---|---|---:|---|---|
| `ML-202` | English | *"Voting did not start at 8:30 AM because ballot booklets were still at the ward collation center."* | `Logistics_Delay` | `Accessibility_Barrier` | `0.384` | **Yes (< 0.65)** | No explicit word `"late"`/`"delay"`; add temporal-delay phrasing to training data. |
| `ML-207` | Pidgin | *"Half past nine don pass, INEC people never carry ballot box come this ward."* | `Logistics_Delay` | `Crowd_Disruption` | `0.386` | **Yes (< 0.65)** | Phrase `"carry ballot box"` overlaps with ballot-snatching training samples; needs negation/context features. |
| `ML-231` | English | *"The sun is very hot and nothing has happened yet since morning."* | `Logistics_Delay` | `Crowd_Disruption` | `0.322` | **Yes (< 0.65)** | Implicit observation with zero lexical cues; fundamentally requires human review or structured checklist context. |
| `ML-233` | Pidgin | *"Dis small tablet wey dem hold no dey respond when person put hand."* | `BVAS_Technical_Issue` | `Accessibility_Barrier` | `0.298` | **Yes (< 0.65)** | Colloquial paraphrase (`"small tablet"`) without `"BVAS"`; add colloquial hardware synonyms. |
| `ML-234` | Hausa | *"Murya ta yi zafi a layi tsakanin matasa amma ba a kai ga duka ba."* | `Crowd_Disruption` | `Accessibility_Barrier` | `0.284` | **Yes (< 0.65)** | Idiomatic Hausa (*"voices grew heated"*) unseen in small 110-row multilingual train split. |

---

## 9. Reproducibility
```bash
# 1. Reproduce ONNX model & evaluation metrics (seed=42)
.venv/bin/python ml/train_triage_model.py
.venv/bin/python ml/generate_track5_insights.py

# 2. Reproduce Circom Groth16 verification & Sybil/jitter checks
npm run test:zk

# 3. Reproduce full security + AI + TypeScript + build checks
npx tsc --noEmit && npm run build
```

---

## 10. Conclusion & Next Steps
ZeroEye meets Track 5 prototype criteria with genuine offline ONNX models, calibrated abstention, and sound cryptographic privacy. Before any real-world pilot, it requires: (1) human-annotated multilingual corpora collected with consented CSO observers across all 6 geopolitical zones, (2) independent cryptographic & mobile security audit, and (3) moderated field usability testing with low-literacy and PWD participants.
