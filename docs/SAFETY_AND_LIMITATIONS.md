# Safety, Privacy and Limitations Statement — ZeroEye

## 1. Compliance with Hackathon Rules
- [x] **No live/institutional system accessed or tested:** Zero connections to INEC servers, IReV, or BVAS hardware. Operates exclusively on synthetic starter datasets and public polling-unit boundary approximations.
- [x] **Only synthetic, public, or authorised data:** Uses the official `#AI4Elections` CC BY 4.0 synthetic starter pack, our synthetic multilingual corpus (`ml/data/multilingual_election_corpus.csv`), and public geo-boundaries. Zero personal data scraped or stored.
- [x] **Nonpartisan:** Strictly neutral procedural observation taxonomy aligned with Electoral Act 2022 sections; zero campaign, persuasion, or partisan targeting logic.
- [x] **Human oversight for consequential decisions:** AI models only assist with face redaction and triage priority. Zero reports publish without **two distinct accredited CSO supervisors** cryptographically co-signing.

---

## 2. Risk Register

| Risk | Who Could Be Harmed | Likelihood | Impact | Mitigation Implemented | Residual Risk |
|---|---|---|---|---|---|
| **False positive** (routine event flagged high-severity disruption) | Polling officials, voters, public trust | Medium | High | Strict non-publication gate (2-of-2 CSO supervisor signatures); neutral procedural wording (never accuses individuals). | Moderate — depends on supervisor diligence during high volume. |
| **False negative** (critical incident misclassified as routine or low severity) | Voters, observers needing escalation | Medium | High | Calibrated `< 0.65` abstention gate intercepted **100% (5/5)** of OOD misclassifications into the "Needs Manual Review" queue. | Moderate on unseen dialects or indirect phrasing without cues. |
| **Language / dialect bias** | Non-English observers (Pidgin, Hausa, Yoruba, Igbo, minority languages) | High | Medium | Subword `char_wb (3,5)` features, 4× multilingual balancing, localized UI copy in 5 languages, manual review fallback. | High for Nigerian languages outside the 5 supported languages (e.g., Fulfulde, Kanuri, Tiv, Ijaw). |
| **Privacy breach / re-identification** | Field observers & bystander voters | Medium | Critical | Zero raw GPS exported (Groth16 proof inside 150m box); offline UltraFace-RFB-320 auto face pixelation + manual PVC VIN masks; on-device SHA-256 VIN commitment; non-extractable AES-GCM-256 local vault + Emergency Wipe button; `k >= 5` aggregation threshold in analytics. | Low-to-moderate: extreme photo angles or occluded faces could evade UltraFace if observer omits manual mask check. |
| **Device confiscation / coercion** | Field observers at checkpoints | Medium | Critical | Encrypted IndexedDB outbox (non-extractable AES-GCM key), selective delete, and 2-tap **Emergency Wipe Vault** shredding reports, keys, and session tokens. | Physical coercion before wiping remains outside software control. |
| **Adversarial manipulation** (fake GPS, re-filming monitor, replay spam) | Situation Room integrity | Medium | High | Server-side PU bounding-box check (`publicSignals[2..5]`), GPS-jitter-invariant `Poseidon(4)` Sybil nullifier, 8-leaf SHA-256 Merkle preimage verification, HMAC-SHA256 session tokens, non-extractable ECDSA P-256 keys, spatial Moiré scanline check. | Rooted phones injecting OS-level mock GPS before browser Geolocation API remain a known mobile platform limitation. |
| **Over-reliance on AI labels** | Situation Room reviewers | Medium | Medium | Confidence percentages, execution tier (`ONNX_WASM`/`Manual_Review_Fallback`), GPS provenance (`HARDWARE_GNSS` vs `DEMO_SIMULATED_GPS`), and IMU source (`HARDWARE_MEMS` vs `DESKTOP_FALLBACK`) are displayed explicitly. | Reviewers under election-day fatigue may still anchor on AI suggestions without operational training. |

---

## 3. Privacy and Data Protection (NDPA 2023 Alignment)
- **Data Minimisation:** No raw GPS coordinates, phone numbers, email addresses, or raw PVC VINs are ever transmitted to or persisted on the server. Citizen VIN enrollment hashes the 19-character VIN locally via SHA-256 (`ZEROEYE_VIN_V1:<vin>`) and clears the input immediately.
- **On-Device Redaction:** Bystander faces are auto-detected locally via UltraFace-RFB-320 ONNX and irreversibly pixelated into the exported JPEG before upload.
- **Cryptographic Key Custody:** Observer and supervisor ECDSA P-256 private keys are generated on-device with `extractable: false` in WebCrypto and never leave the browser. Only public JWKs are registered on the server.
- **Retention & Deletion:** Observers can delete individual local reports or execute an **Emergency Wipe Vault** clearing all IndexedDB tables (`outbox`, `keys`, `signingKeys`) and storage tokens.
- **Aggregation Safeguards:** The Track 5 analytics dashboard enforces a privacy suppression threshold of `k >= 5` reports per state/category bucket.

---

## 4. Known Limitations
1. **Small Multilingual Training Corpus:** Our multilingual training split contains 110 synthetic rows across 5 languages + code-switching; performance on colloquial Nigerian Pidgin (`0.667` OOD) and unseen idioms (`ML-231`–`ML-234`) is limited and relies heavily on the `< 0.65` manual-review abstention gate.
2. **No Automatic PVC/VIN OCR Redaction:** UltraFace-RFB-320 automatically detects faces, **not** Voter Identification Numbers on PVC cards; observers must still place manual PVC masks over voter cards.
3. **Speech Recognition Online Dependency:** Browser `webkitSpeechRecognition` requires internet connectivity and has uneven support for Hausa/Yoruba/Igbo/Pidgin; offline observers must type notes or wait for future on-device Whisper-tiny integration.
4. **Rooted Device GNSS Spoofing & Desktop Sensors:** Browser Geolocation API cannot cryptographically attest against OS-level GPS spoofing on rooted Android devices; desktop browsers lack physical MEMS accelerometers (explicitly flagged as `DESKTOP_FALLBACK`).
5. **Single-Node File Storage:** The prototype uses atomic JSON file persistence (`FileBackedDurableStorageEngine`), suitable for single-instance demo deployment but requiring PostgreSQL/SQLite with row-level locking for multi-worker production scale.

---

## 5. Conditions for Further Testing
Before any pilot beyond hackathon demonstration:
1. Independent cryptographic audit of `circuits/zk_location.circom`, trusted setup ceremony (multi-party Powers of Tau), and session/key management.
2. Consented data collection and annotation with accredited Nigerian CSO partners (e.g., Yiaga Africa, CLEEN, CDD, TMG) across all 6 geopolitical zones and minority languages.
3. Moderated field usability and accessibility testing with low-literacy observers, women, and Persons with Disabilities (PWD) on sub-$100 Android handsets.
4. Legal compliance review under Nigeria's NDPA 2023 and Electoral Act 2022.

---

## 6. Statement
**"This prototype is not approved for operational electoral deployment."**  
Signed: ZeroEye Team — Track 5 (`#AI4Elections` Hackathon), 27 November 2026
