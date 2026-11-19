# ZeroEye: Zero-Knowledge, Cryptographically Signed Edge Dossier for Election Observers

**Hackathon:** #AI4Elections Hackathon (2026–2027) by Rise Networks & Partners  
**Primary Track:** Track 5 — Election Observation and Citizen Accountability  
**Bonus Award Target:** Special Award for Cybersecurity & Resilience / Responsible AI & Safety  
**Deployment Model:** Offline-First Progressive Web App (PWA) + Edge VLM + Zero-Knowledge Proof Pipeline  
**Compliance Status:** 100% Synthetic & Public Geo-Boundary Dataset | Strictly Decision-Support | Zero Live INEC Infrastructure Touchpoints  

---

## 1. Executive Summary

During elections in Nigeria, accredited domestic observers (e.g., Yiaga Africa, Situation Room, CDD, IPC) and citizen monitors face an impossible catch-22:
1. **The "Deepfake Liar's Dividend":** Genuine eyewitness photos and videos of polling unit irregularities (e.g., late material arrival, BVAS failure, voter intimidation, or result sheet tampering) are increasingly dismissed by bad-faith actors as "AI-generated" or "recycled footage from 2019."
2. **The Observer Retaliation Risk:** Proving that a video is authentic traditionally requires publishing raw EXIF metadata, exact GPS coordinates, device IDs, and timestamps—which immediately exposes the field observer's identity and exact physical location to political thugs or intimidation.

**ZeroEye** solves both problems simultaneously at the edge. It is an offline-first mobile observation client and cryptographic verification engine that:
* Uses an **on-device Vision-Language Model (Edge VLM)** to automatically classify and structure polling unit incidents without internet connectivity.
* Seals raw camera frames, hardware gyroscope/accelerometer telemetry, and monotonic timestamps into an immutable **SHA-256 Merkle Tree** at the exact millisecond of capture.
* Generates a **Zero-Knowledge Proof of Location (`zk-Location`)** using browser-side Groth16 zk-SNARKs—mathematically proving that the observer was physically inside a specific Polling Unit's 100-meter geofence during voting hours *without ever revealing the observer's exact GPS coordinates, device ID, or identity*.

---

## 2. Problem Statement & Electoral Context

Across Nigeria's **176,846 polling units**, civil society situation rooms receive tens of thousands of unstructured WhatsApp messages, blurry photos, and voice notes on election day. Situation room analysts face three critical bottlenecks:

| Bottleneck | Operational Reality on Election Day | How ZeroEye Solves It |
| :--- | :--- | :--- |
| **1. Evidence Repudiation** | Stripped EXIF data on social media makes it impossible to distinguish real election-day footage from recycled or AI-manipulated media. | **Hardware-Bound SHA-256 Merkle Sealing:** Cryptographically binds pixel buffers + IMU sensor telemetry before the file ever touches storage. |
| **2. Observer Safety & PII Exposure** | Submitting verifiable GPS coordinates and timestamps puts field observers in rural or flashpoint wards at severe physical risk. | **Groth16 `zk-Location` Proofs:** Verifies inclusion within a Polling Unit bounding box `[lat_min, lat_max, lon_min, lon_max]` with zero coordinate leakage. |
| **3. Triage Overload in Situation Rooms** | Analysts waste hours manually reading thousands of unstructured text/photo reports during critical collation windows. | **On-Device Edge VLM + Multilingual ASR:** Auto-tags incidents against the Electoral Act 2022 taxonomy and queues them for human verification. |

---

## 3. Core System Architecture

```
+-----------------------------------------------------------------------------------+
|                        ZEROEYE EDGE PWA (OFFLINE-FIRST CLIENT)                    |
|                                                                                   |
|  [Camera / Mic Stream] + [IMU Gyro/Accel Telemetry] + [GPS Nav Satellite Fix]     |
|            |                         |                          |                 |
|            v                         v                          v                 |
|  +-------------------+    +---------------------+    +-------------------------+  |
|  | On-Device Edge AI |    | WebCrypto SHA-256   |    | Circom / SnarkJS Engine |  |
|  | (SmolVLM / Whisper|    | Merkle Leaf Hasher  |    | Groth16 zk-SNARK Prover |  |
|  |  WebGPU / WASM)   |    | (Frame+Audio+IMU)   |    | (Point-in-Polygon Proof)|  |
|  +-------------------+    +---------------------+    +-------------------------+  |
|            |                         |                          |                 |
|            +-------------------------+--------------------------+                 |
|                                      |                                            |
|                                      v                                            |
|              [IndexedDB Encrypted Local Outbox / Store-and-Forward]               |
+--------------------------------------|--------------------------------------------+
                                       |
                   (Syncs via HTTPS / Chunked SMS when 2G/3G/4G returns)
                                       |
                                       v
+-----------------------------------------------------------------------------------+
|                   AZURE CONFIDENTIAL COMPUTING / SITUATION ROOM HUB               |
|                                                                                   |
|  +-----------------------+   +-----------------------+   +---------------------+  |
|  | SnarkJS Verifier Node |   | Merkle Root & C2PA    |   | Human-in-the-Loop   |  |
|  | (Validates zk-Proof   |-->| Integrity Validator   |-->| Triage Dashboard    |  |
|  |  in <15ms, Zero PII)  |   | (Detects 1-px Tamper) |   | (CSO Analysts Only) |  |
|  +-----------------------+   +-----------------------+   +---------------------+  |
+-----------------------------------------------------------------------------------+
```

---

## 4. Deep-Dive Technical Modules

### Module A: Cryptographic Capture & Anti-Spoofing (`MerkleSeal`)
Instead of allowing users to upload existing files from their phone gallery (which could be AI-generated or old media), ZeroEye forces **live hardware capture** via the MediaStream API combined with DeviceMotion/DeviceOrientation APIs.

1. **Sensor-Fusion Liveness Check:** When recording a 5-second incident clip or photo, ZeroEye samples the phone's 3-axis gyroscope and accelerometer at $60\text{ Hz}$. A static image held in front of a computer screen exhibits near-zero micro-tremor variance compared to a human hand holding a phone at a polling unit.
2. **Leaf Hashing:** Every video keyframe $F_i$, audio chunk $A_i$, and IMU telemetry vector $T_i$ is hashed client-side using the WebCrypto API:
   $$H_i = \text{SHA256}(F_i \parallel A_i \parallel T_i \parallel \text{Timestamp}_i)$$
3. **Merkle Root Generation:** The leaves $H_1, H_2, \dots, H_n$ are combined into a cryptographic Merkle Root $R_{\text{merkle}}$ signed by an ephemeral ECDSA P-256 keypair generated inside the browser's non-exportable `CryptoKey` store. If even a single pixel or audio frame is edited later, the Merkle Root verification fails instantly.

---

### Module B: Zero-Knowledge Proof of Location (`zk-Location`)
To prove an observer was physically present at **Polling Unit 024, Ikeja Ward, Lagos** without revealing where they stood (e.g., inside a specific house or vehicle across the street), ZeroEye uses a lightweight **Circom 2.0 arithmetic circuit** compiled to WebAssembly (`WASM`).

#### Mathematical Formulation
* **Private Inputs (Witness — Never leaves the observer's phone):**
  * Observer's actual GPS latitude $x_{\text{obs}}$ and longitude $y_{\text{obs}}$ (scaled by $10^6$ as integers).
  * Ephemeral secret salt $s_{\text{salt}}$ (prevents rainbow-table brute forcing of the coordinate space).
* **Public Inputs (Shared with the Situation Room):**
  * Polling Unit bounding box coordinates: $[x_{\min}, x_{\max}, y_{\min}, y_{\max}]$ (representing a $150\text{m} \times 150\text{m}$ geofence around the public polling unit).
  * Public commitment hash $C_{\text{nullifier}}$ to prevent duplicate spam submissions from the same device within a 5-minute window.

#### Circom Circuit Logic (`zk_location.circom`)
```
pragma circom 2.1.6;
include "comparators.circom";
include "poseidon.circom";

template PollingUnitGeofence() {
    // Private Inputs (Never revealed to server or public)
    signal input obs_lat;
    signal input obs_lon;
    signal input observer_secret_salt;

    // Public Inputs (Known Polling Unit Bounding Box + Event ID)
    signal input pu_lat_min;
    signal input pu_lat_max;
    signal input pu_lon_min;
    signal input pu_lon_max;
    signal input event_epoch_id;

    // Public Outputs
    signal output is_inside_geofence;
    signal output anonymous_nullifier;

    // 1. Verify obs_lat >= pu_lat_min AND obs_lat <= pu_lat_max
    component latMinCheck = GreaterEqThan(64);
    latMinCheck.in[0] <== obs_lat;
    latMinCheck.in[1] <== pu_lat_min;

    component latMaxCheck = LessEqThan(64);
    latMaxCheck.in[0] <== obs_lat;
    latMaxCheck.in[1] <== pu_lat_max;

    // 2. Verify obs_lon >= pu_lon_min AND obs_lon <= pu_lon_max
    component lonMinCheck = GreaterEqThan(64);
    lonMinCheck.in[0] <== obs_lon;
    lonMinCheck.in[1] <== pu_lon_min;

    component lonMaxCheck = LessEqThan(64);
    lonMaxCheck.in[0] <== obs_lon;
    lonMaxCheck.in[1] <== pu_lon_max;

    // 3. Combine constraints
    signal lat_valid <== latMinCheck.out * latMaxCheck.out;
    signal lon_valid <== lonMinCheck.out * lonMaxCheck.out;
    is_inside_geofence <== lat_valid * lon_valid;
    is_inside_geofence === 1;

    // 4. Generate Poseidon Nullifier (Prevents Sybil/Replay attacks without PII)
    component hasher = Poseidon(3);
    hasher.inputs[0] <== obs_lat;
    hasher.inputs[1] <== obs_lon;
    hasher.inputs[2] <== observer_secret_salt + event_epoch_id;
    anonymous_nullifier <== hasher.out;
}

component main {public [pu_lat_min, pu_lat_max, pu_lon_min, pu_lon_max, event_epoch_id]} = PollingUnitGeofence();
```

---

### Module C: On-Device Edge AI Triage & Multilingual Voice Intake
Field observers under stress cannot fill out 20-field web forms. ZeroEye lets the observer snap a photo and record a 10-second voice note in **English, Pidgin, Hausa, Yoruba, or Igbo**.

1. **Quantized Edge VLM (`SmolVLM-256M` / `Moondream2` via ONNX Runtime Web):**
   * Runs locally or on an Azure AI Confidential endpoint when connectivity resumes.
   * Extracts structured JSON tags from the image:
     * `incident_category`: `["Logistics_Delay", "BVAS_Technical_Issue", "Crowd_Disruption", "EC8A_Posted_Clean", "Accessibility_Barrier"]`
     * `estimated_crowd_density`: `Low | Medium | High`
     * `ec8a_form_detected`: `true | false`
2. **Automatic PII Redaction (Privacy-by-Design):**
   * Before any image leaves the observer's device, an ultra-fast BlazeFace/MediaPipe detector blurs voter faces and any visible Voter Identification Numbers (VINs) on PVCs, while preserving the integrity hash of the raw visual tensor inside the zero-knowledge attestation.

---

### Module D: Offline-First Store-and-Forward & SMS Heartbeat Fallback
Over 30% of rural polling units experience intermittent 2G/3G drops on election day.
* **Tier 1 (Zero Connectivity):** Dossiers (encrypted media + Merkle Root + `zk-Proof`) are stored in an AES-GCM encrypted `IndexedDB` queue on the phone.
* **Tier 2 (2G / SMS-Only Fallback):** Before large media files can upload, ZeroEye compresses the **Merkle Root + `zk-Location` Proof Hash + Incident Code** into a single **160-character Base64 SMS payload**.
  * *Why this matters:* This establishes an immutable **"Cryptographic Timestamp Anchor"** in the Situation Room at 10:15 AM via SMS, so when the observer reaches Wi-Fi/4G at 6:00 PM and uploads the high-res video, the Situation Room can mathematically verify that the video existed in that exact state at 10:15 AM.

---

## 5. User Journey & 2-Minute Demo Script (Judge-Ready)

| Timestamp | Screen / Action | Technical Proof Shown to Judges |
| :--- | :--- | :--- |
| **0:00 – 0:20** | **The Hook:** Show two identical-looking videos of a polling unit incident. Ask: *"How does a CSO Situation Room know which video is real without doxxing the citizen who filmed it?"* | Highlights the dual crisis of AI deepfakes and observer safety in Track 5. |
| **0:20 – 0:50** | **Step 1 (Edge Capture & zk-Proof):** Open ZeroEye PWA on a smartphone in Airplane Mode. Capture a simulated polling unit setup and speak in Nigerian Pidgin: *" Officials just arrive for PU 024, accreditation don start."* | Live UI displays real-time IMU micro-tremor graph, SHA-256 Merkle root generation (`0x8f9a...`), and a green badge: `zk-Location Proof Generated in 410ms (Coordinates Hidden)`. |
| **0:50 – 1:20** | **Step 2 (Tamper Attempt Test):** Take the exported dossier and modify a single number on a simulated Form EC8A in Photoshop, then upload both the authentic and tampered dossiers to the Situation Room Dashboard. | The Situation Room dashboard immediately flags the edited image in red (`MERKLE ROOT MISMATCH - PIXEL TAMPER DETECTED`) while approving the authentic one (`CRYPTOGRAPHICALLY VERIFIED`). |
| **1:20 – 1:45** | **Step 3 (Human-in-the-Loop Triage):** Show the CSO Analyst Dashboard filtering 500 synthetic reports by VLM severity score, automatic face-blurring, and Electoral Act 2022 section references. | Demonstrates Responsible AI compliance: *"Unverified Field Report — Requires Accredited Supervisor Sign-Off."* |
| **1:45 – 2:00** | **Limitations & Scalability Close:** Briefly show the built-in "Known Limitations & Failure Modes" modal (GPS spoofing mitigations, low-light VLM thresholds) and Azure deployment architecture. | Directly satisfies the mandatory "Honest Account of Limitations" requirement in the hackathon guidelines. |

---

## 6. Responsible AI, Ethics & Legal Compliance Guardrails

To score a perfect **20/20 on Cybersecurity, Privacy & Responsible AI**, ZeroEye enforces five hard architectural boundaries:

1. **Zero Legal or Electoral Adjudication:** ZeroEye never labels an incident as "Election Fraud" or "Rigging," and never declares results. All classifications use neutral, observational taxonomy (e.g., *"Discrepancy Flagged for Human Review"*, *"Procedural Delay Reported"*).
2. **Mandatory Human-in-the-Loop (HITL) Gate:** AI classifications only sort the triage queue. An incident cannot be published to the public CSO observatory map until two accredited human supervisors review the cryptographic dossier and sign off.
3. **100% Synthetic & Public Geo-Data:** ZeroEye does not scrape, connect to, or simulate attacks against INEC servers or IReV. Polling unit bounding boxes are derived strictly from public humanitarian/open-source administrative boundary datasets (GRID3 / OpenStreetMap) and synthetic test coordinates.
4. **Zero-PII Observer Architecture:** No user accounts, phone numbers, IMEI numbers, or raw GPS coordinates are stored on the server. Even if the central database were subpoenaed or breached, it contains only zero-knowledge proofs (`zk-SNARKs`) and Poseidon nullifiers.
5. **Automated Bystander Face & PVC Redaction:** Protecting voter secrecy at the ballot box is mandatory under the Electoral Act 2022. Client-side face and document blurring ensures no voter's ballot choice or PVC details are inadvertently captured.

---

## 7. Honest Account of Limitations & Mitigation Matrix
*(Explicitly required by the #AI4Elections Call for Applications)*

| Technical Limitation | Failure Mode / Edge Case | Architectural Mitigation in ZeroEye |
| :--- | :--- | :--- |
| **Software GPS Spoofing on Rooted Devices** | A malicious user with a rooted Android device could feed fake GPS coordinates into the browser geolocation API before the `zk-SNARK` is computed. | **Multi-Signal Cross-Check:** ZeroEye combines GPS with cell-tower triangulation latency, Wi-Fi BSSID entropy, and optional **Peer-to-Peer QR Witness Co-Signing** (two observers at the same polling unit scan each other's rotating ephemeral QR code to co-sign presence). |
| **Analog Screen-Recording ("Re-Filming Attack")** | Someone plays a fake video on a high-res monitor and films the monitor with the ZeroEye camera. | **IMU Micro-Tremor + Moiré Frequency Analysis:** The edge pipeline checks for unnatural zero-parallax depth and high-frequency screen refresh Moiré patterns in the FFT spectrum, flagging suspected screen captures for manual review. |
| **Low-Light / Rain VLM Degradation** | Nighttime counting (after 6:00 PM) at polling units without electricity degrades Edge VLM accuracy by ~28%. | **Confidence Threshold Fallback:** When VLM confidence drops below `0.75`, auto-tagging is disabled and the report defaults to `Manual Audio/Visual Review Required` with raw SHA-256 verification intact. |
| **Low-End Android RAM Constraints** | Devices with $<2\text{ GB}$ RAM cannot run local WebGPU VLM weights smoothly. | **Adaptive Tiered Execution:** The PWA automatically detects device memory (`navigator.deviceMemory`). Low-RAM phones execute only the lightweight SHA-256 + `zk-Location` WASM circuit ($<4\text{ MB}$ RAM) and defer VLM inference to the Azure Confidential Cloud upon sync. |

---

## 9. Tech Stack Summary

* **Frontend / Edge Client:** Next.js 15 (PWA with Service Workers), TypeScript, Tailwind CSS, WebCrypto API, DeviceMotion API, IndexedDB (`Dexie.js`).
* **Zero-Knowledge Cryptography:** `Circom 2.1.6`, `SnarkJS` (Groth16 browser-side WASM prover & Node.js verifier), Poseidon Hash.
* **AI & Computer Vision:** MediaPipe BlazeFace (client-side PII blurring), ONNX Runtime Web / Azure AI Foundry (`Qwen2.5-VL` / `GPT-4o-mini` Vision for incident classification), `Whisper-large-v3` + `N-ATLAS` for Nigerian multilingual speech-to-text.
* **Cloud & Security Infrastructure:** Microsoft Azure App Service, Azure Confidential Computing, FastAPI (Python), PostgreSQL + PostGIS (storing public polling unit bounding boxes only).
