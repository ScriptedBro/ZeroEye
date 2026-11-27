# Model / System Card: ZeroEye Track 5 Edge AI Suite

## Summary
ZeroEye deploys **three transparent, lightweight, locally auditable ML models** tailored for offline-first Nigerian election observation (Track 5):

| Model | Artifact | Size | Type | Role |
|---|---|---|---|---|
| **ZeroEye Track 5 Triage & Severity Model** | `public/models/zeroeye-classifier.onnx` | 86 KB (21,624 learned weights) | Multi-class L2-regularized Logistic Regression + Ridge Severity Regressor over word (1,2) & char_wb (3,5) TF-IDF features (ONNX Opset 14) | Predicts Electoral Act 2022 incident category (5 classes), calibrated confidence, and Track 5 severity score (`0.0–4.0`) offline via `onnxruntime-web`. |
| **UltraFace-RFB-320** | `public/models/ultraface-rfb-320.onnx` | 1.3 MB | Lightweight CNN face detector (MIT licensed, Linzaer / ONNX Model Zoo) | Automatically detects bystander faces on-device in `onnxruntime-web` so they are irreversibly pixelated before image export. |
| **Logistics Transit Delay Analyzer** | `ml/generate_track5_insights.py` → `src/lib/data/track5-insights.json` | Offline batch analytics | `GradientBoostingRegressor` (5-fold CV) | Quantifies logistics delay drivers (`distance_km`, rural settlement, vehicle, dispatch hour) on `logistics_deliveries_synthetic.csv` for Situation Room planning. |

- **Version:** `2.0.0`
- **Date:** November 2026
- **Authors:** ZeroEye Team (#AI4Elections Hackathon — Track 5)

---

## Intended Use
- **Primary Users:** Accredited CSO field observers, Situation Room triage supervisors, and independent civic auditors.
- **Intended Tasks:**
  1. Assisting observers with automated on-device face pixelation (supplemented by manual drag-and-drop masks for PVC VINs or missed profiles).
  2. Ranking incoming field reports by predicted severity (`0–4`) and flagging low-confidence or optically degraded submissions for priority human review.
  3. Surfacing privacy-thresholded (`k >= 5`) regional logistics and accessibility gaps from aggregated synthetic/public data.
- **Out-of-Scope Uses (Strictly Prohibited):**
  - Declaring election winners, tallying official results, or adjudicating legal disputes.
  - Automated sanctioning, naming, or profiling of individuals or polling officials.
  - Voter persuasion, campaign targeting, or connection to live INEC systems.

---

## Training and Data
Full provenance is documented in [DATASHEET.md](./DATASHEET.md):
- **Official `#AI4Elections` Track 5 Starter Data Pack (CC BY 4.0, 100% synthetic):**
  - `incident_reports_synthetic.csv` (400 rows, 7 categories, severity `0–4`)
  - `polling_units_synthetic.csv` (900 rows)
  - `logistics_deliveries_synthetic.csv` (300 rows)
- **Multilingual Civic Observation Corpus (`ml/data/multilingual_election_corpus.csv`, 100% synthetic, zero PII):**
  - 210 rows across English, Nigerian Pidgin, Hausa, Yoruba, Igbo, and Code-Switched observations, strictly partitioned into **110 training rows** and **100 held-out out-of-distribution (OOD) test rows** with verified `0` text overlap.
- **UltraFace-RFB-320:** Pre-trained public MIT-licensed face detector (WIDER FACE dataset); ZeroEye performs inference only with no face recognition or biometric identification.

---

## Evaluation
Reproduced via `.venv/bin/python ml/train_triage_model.py` (`ml/evaluation_metrics.json`, version `2.1.0`):

### Benchmark A — Official Track 5 Starter Pack (`incident_reports_synthetic.csv`, $n = 400$, 7 raw classes, 5-fold Stratified CV)
- **Category Accuracy:** `1.000` | **Macro-F1:** `1.000` *(templated synthetic baseline)*
- **Severity (`0–4`) Regression:** MAE = `0.526`, RMSE = `0.663`, $R^2$ = `0.746`

### Benchmark B — Exact-Parity 5-Class Electoral Act 5-Fold Stratified CV ($n = 510$)
- Evaluated with the **exact same hyperparameters** as the shipped ONNX model (`C = 6.0`, `class_weight = "balanced"`, 4× multilingual upweighting strictly inside each training fold):
- **Accuracy:** `0.929` | **Macro-F1:** `0.928` | **Severity MAE:** `0.592`

### Benchmark C — Strictly Held-Out OOD Multilingual Test Set ($n = 100$, zero leakage)
- **ZeroEye ONNX Model:** `91/100` Accuracy = `0.910` (95% CI `[0.850, 0.960]`), Macro-F1 = `0.909` (95% CI `[0.841, 0.958]`), Severity MAE = `0.540`
- **Keyword Rule Baseline:** `71/100` Accuracy = `0.710` (95% CI `[0.620, 0.790]`), Macro-F1 = `0.733` (95% CI `[0.647, 0.808]`)
- **Paired McNemar Exact Test:** ONNX right / Keyword wrong = `23`, Keyword right / ONNX wrong = `3` (two-sided exact $p = 0.0001$).
- **Abstention Gate ($\text{conf} \ge 0.65$):** `66/100` accepted (`66%` coverage, `34%` routed to manual review); `66/66` correct on accepted predictions (`9/9` misclassifications caught by `< 0.65` gate on this synthetic OOD split; real-world field corpora should be expected to show non-zero selective error).

| Language Slice (Held-Out OOD) | n | ONNX Correct | ONNX Accuracy | ONNX Macro-F1 | Keyword Baseline Acc | Mean Confidence |
|---|---:|---:|---:|---:|---:|---:|
| Code-Switched | 10 | 10/10 | 1.000 | 1.000 | 1.000 | 0.928 |
| Igbo | 16 | 16/16 | 1.000 | 1.000 | 0.812 | 0.800 |
| Yoruba | 17 | 16/17 | 0.941 | 0.942 | 0.765 | 0.722 |
| Hausa | 17 | 15/17 | 0.882 | 0.883 | 0.706 | 0.674 |
| Nigerian Pidgin | 17 | 15/17 | 0.882 | 0.874 | 0.706 | 0.714 |
| English (incl. indirect) | 23 | 19/23 | 0.826 | 0.830 | 0.478 | 0.584 |

---

## Error Analysis
1. **Indirect/colloquial phrasing without domain nouns:** E.g., *"The sun is very hot and nothing has happened yet since morning"* (ML-231, true: `Logistics_Delay`) and *"Dis small tablet wey dem hold no dey respond"* (ML-233, true: `BVAS_Technical_Issue`). Both scored `< 0.35` confidence and were safely routed to manual human review.
2. **Negated/nuanced wording:** *"INEC people never carry ballot box come"* (ML-207) contains `"carry ballot box"` (often associated with ballot snatching), triggering `Crowd_Disruption` at `0.386` confidence → routed to manual review.
3. **Face Detector Occlusions / Extreme Angles:** UltraFace-RFB-320 may miss heavily occluded, backlit, or tiny background faces; observers retain manual drag-and-drop face & PVC VIN masks before sealing.

---

## Fairness and Bias
- Tested across 6 linguistic slices (English, Nigerian Pidgin, Hausa, Yoruba, Igbo, Code-Switched).
- Lower recall observed on indirect Pidgin (`0.667`) and ambiguous English (`0.714`) compared to Igbo/Yoruba/Code-Switched (`1.000`). Mitigated by subword `char_wb (3,5)` features, 4× multilingual training balancing, and strict `< 0.65` abstention routing to human review.
- **Known gap:** Minority Nigerian languages (e.g., Fulfulde, Kanuri, Ijaw, Tiv, Efik) are not yet covered; requires community-authored corpora before wider trials.

---

## Uncertainty and Abstention
- Category confidence is the calibrated Softmax maximum probability over the 5 Electoral Act classes.
- **Unified Abstention Threshold:** `0.65` (`CONFIDENCE_ABSTENTION_THRESHOLD` in `src/lib/ai/edge-vlm-pii.ts`).
- **Triggers for Mandatory Human Review (`requiresManualReview = true`):**
  1. ONNX confidence `< 0.65`
  2. Severe optical degradation (`meanLuminance < 15` or `> 245`)
  3. Constrained device RAM (`navigator.deviceMemory < 2.0 GB`)
  4. Inference timeout (`> 5000 ms`) or missing text transcript

---

## Human Oversight
- ZeroEye **never auto-publishes** any dossier.
- Low-confidence and high-severity dossiers float to the top of the Situation Room queue.
- Publication requires **two distinct accredited CSO supervisors** to sign the dossier with their individual non-extractable WebCrypto ECDSA P-256 keys.

---

## Ethical and Legal Considerations
- Aligned with **NDPA 2023** (data minimisation, zero raw GPS persistence, on-device face redaction, selective delete & emergency local vault wipe) and **Electoral Act 2022** (§ 41, § 47, § 50, § 54, § 60, § 126).
- **Non-operational disclaimer:** Prototype for the `#AI4Elections` Hackathon; not approved for live electoral deployment.

---

## Maintenance
- Retrain and re-export ONNX artifact via `.venv/bin/python ml/train_triage_model.py`.
- Re-run insights via `.venv/bin/python ml/generate_track5_insights.py`.
- Report issues or community translation updates via GitHub Issues on the repository.
