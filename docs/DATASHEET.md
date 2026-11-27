# Datasheet: ZeroEye Track 5 Datasets

## 1. Motivation
ZeroEye uses synthetic and public datasets to train, evaluate, and demonstrate privacy-preserving election observation triage, logistics delay modeling, and zero-knowledge polling-unit geofencing for Track 5 of the **#AI4Elections Hackathon** (organised by Rise Networks, 2026–2027).

---

## 2. Composition

| Dataset File | Records | Source / Type | Personal / Sensitive Data? | Purpose in ZeroEye |
|---|---:|---|---|---|
| `ml/data/incident_reports_synthetic.csv` | 400 | Official `#AI4Elections` Track 5 Starter Data Pack (**100% synthetic**) | **No** — fictional dates (`2030-01-15`), invented `SIM-#####` IDs, simulated descriptions | Primary training & 5-fold CV benchmark (7 raw categories + `severity_0_4`) + Situation Room analytics |
| `ml/data/polling_units_synthetic.csv` | 900 | Official `#AI4Elections` Track 5 Starter Data Pack (**100% synthetic**) | **No** — synthetic unit attributes (`accessible_venue`, `has_grid_power`, `network_coverage`, `distance_to_lga_hq_km`) | Joined with incidents for state-level accessibility & connectivity gap analysis (`k >= 5` suppressed) |
| `ml/data/logistics_deliveries_synthetic.csv` | 300 | Official `#AI4Elections` Track 5 Starter Data Pack (**100% synthetic**) | **No** — synthetic delivery records (`distance_km`, `settlement`, `vehicle`, `dispatch_hour`, `transit_hours`, `materials_complete`) | Trains Track 5 `GradientBoostingRegressor` transit delay driver model |
| `ml/data/multilingual_election_corpus.csv` | 210 (110 train / 100 held-out test) | Authored by ZeroEye Team (**100% synthetic**) | **No** — zero real individuals, parties, or live polling incidents | Multilingual generalization across English, Nigerian Pidgin, Hausa, Yoruba, Igbo, and Code-Switched text + statistically powered OOD evaluation |
| `src/lib/data/polling-units.ts` | 75 | Public Nigerian state/LGA coordinate approximations (**public reference**) | **No** — public school/civic center geo-bounding boxes (~150m × 150m) | Demonstration geofence boxes for Circom Groth16 proving across 36 states + FCT |

### Category Mapping (`incident_reports_synthetic.csv` → Electoral Act 2022 Taxonomy)
- `positive_practice` ($n = 60$) → `EC8A_Posted_Clean` (§ 60(4)–(5))
- `logistics_delay` ($n = 69$) → `Logistics_Delay` (§ 41(1))
- `equipment_failure` ($n = 54$) → `BVAS_Technical_Issue` (§ 47(2)–(3))
- `intimidation` ($n = 56$) + `queue_management` ($n = 49$) → `Crowd_Disruption` (§ 126(1))
- `accessibility_barrier` ($n = 56$) + `information_gap` ($n = 56$) → `Accessibility_Barrier` (§ 54(1)–(2))

---

## 3. Collection Process & Licences
- **Official Starter Pack:** Downloaded directly from `github.com/Rise-Networks-AI-Labs/-AI4Elections-Hackathon` (`data/synthetic/`), licensed under **CC BY 4.0**.
- **Multilingual Corpus:** Authored specifically for Track 5 prototype testing in November 2026 under **CC BY 4.0**; strictly separated into `split=train` (110 rows) and `split=test` (35 rows, including 5 ambiguous/indirect stress samples `ML-231`–`ML-235`).

---

## 4. Preprocessing & Privacy Safeguards
- **Text Normalization:** Deterministic Unicode NFKD diacritic folding, lowercasing, and removal of synthetic ward identifiers (`\bl\d+-w\d+\b`) so TF-IDF learns event semantics rather than ward codes.
- **Leakage Verification:** Automated assertion in `ml/train_triage_model.py` verifies `0` overlapping normalized texts between training and held-out test splits.
- **Privacy Suppression:** `ml/generate_track5_insights.py` drops any state or category aggregate with fewer than `k = 5` records before writing `src/lib/data/track5-insights.json`.

---

## 5. Intended and Prohibited Uses
- **Intended:** Benchmarking offline Track 5 triage models, evaluating multilingual abstention thresholds, and demonstrating privacy-preserving civic observation workflows.
- **Prohibited:** Drawing statistical inferences about real Nigerian elections, real polling units, or real political actors; deploying directly in live elections without real-world validation.

---

## 6. Distribution & Maintenance
- All CSVs and training scripts (`ml/train_triage_model.py`, `ml/generate_track5_insights.py`) are version-controlled in this repository under **CC BY 4.0** (data/docs) and **MIT** (code).
- Errors or linguistic corrections can be submitted via GitHub Pull Requests to `ml/data/multilingual_election_corpus.csv`.

---

## 7. Known Limitations and Biases
- **Templated Synthetic Artefacts:** `incident_reports_synthetic.csv` repeats a small set of English templates across wards, causing inflated single-dataset CV accuracy (`1.000`). We mitigate this by evaluating on a strictly held-out OOD multilingual test split (`0.857` accuracy) and reporting real misclassifications.
- **Dialect & Regional Coverage:** Written orthography varies significantly across Northern/Southern dialects of Hausa, Yoruba, Igbo, and Pidgin; speech-to-text transcripts introduce phonetic spelling noise not yet fully represented in synthetic text.
- **Geographic Simplification:** The 75 reference polling units in `polling-units.ts` are representative demonstration sectors across 36 states + FCT, not the full ~176,846 INEC polling-unit registry.
