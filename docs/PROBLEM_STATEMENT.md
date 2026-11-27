# Problem Statement — ZeroEye

**Hackathon:** #AI4Elections Hackathon (2026–2027)  
**Track:** Track 5 — Election Observation and Citizen Accountability  
**Target Briefs:** 5A (Offline-First Multilingual Observer App), 5B (AI Incident Triage), 5C (Verifiable Evidence Hygiene Without Exposing Identities)

---

## Who Is Affected
1. **Accredited Civil Society (CSO) Field Observers & Citizen Witnesses** deployed across polling units in Nigeria, often operating on entry-level Android phones under poor connectivity, high physical scrutiny, and multilingual field conditions.
2. **CSO Situation Room Supervisors & Independent Auditors** who must rapidly triage hundreds of incoming field reports, separate high-severity procedural disruptions from routine observations, and verify authenticity without exposing reporters to retaliation.

## What Breaks Today
1. **Connectivity Blackouts:** Analysis of the official `#AI4Elections` synthetic polling unit dataset (`polling_units_synthetic.csv`, $n = 900$) shows **41.8% (376/900)** of polling units have **`none` or `2G` network coverage**, and **55.6% (500/900)** lack step-free accessibility. Cloud-only reporting apps stall in the field and lose contemporaneous timestamps.
2. **Reporter Safety vs. Verifiability Tradeoff:** Traditional reporting platforms either collect raw GPS coordinates, phone numbers, and unredacted bystander photos (endangering observers and voters under Nigeria's NDPA 2023 and Electoral Act 2022 § 50) or accept anonymous uploads that are trivially spoofed from outside the polling unit.
3. **Unstructured Triage & Language Friction:** Incident reports arrive in English, Nigerian Pidgin, Hausa, Yoruba, Igbo, and code-switched speech, overwhelming human reviewers when unranked and untranslated—yet black-box AI models that silently auto-publish unverified accusations violate electoral integrity red lines.

## ZeroEye's Solution (Strictly Decision-Support)
ZeroEye is an **offline-first PWA** and **CSO Situation Room Ledger** that combines:
- **On-Device AI PII Redaction & Triage:** Offline **UltraFace-RFB-320 ONNX** (1.3 MB) automatically detects and irreversibly pixelates bystander faces before export, while a trained **Track 5 ONNX Classifier + Severity Regressor** (86 KB) classifies multilingual reports across Electoral Act 2022 categories and ranks severity (`0–4`) with mandatory human abstention below 65% confidence.
- **Zero-Knowledge Location Proofs & Tamper-Evident Sealing:** A browser-side **Circom Groth16** circuit with a **Poseidon(4) nullifier** proves presence inside a registered 150m polling-unit perimeter without ever exporting GPS coordinates, paired with an 8-leaf SHA-256 Merkle seal signed by a **non-extractable WebCrypto ECDSA P-256** device key.
- **Offline Encryption, 160-Char SMS Anchoring & Vault Wipe:** Reports are encrypted locally via **AES-GCM-256** in IndexedDB, anchored out-of-band via 160-character GSM SMS when broadband fails, and can be selectively deleted or emergency-wiped for observer safety.
- **Mandatory Dual-Supervisor Gate:** Zero reports publish automatically; two distinct accredited CSO supervisors must cryptographically co-sign every dossier.
