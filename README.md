# ZeroEye: Zero-Knowledge, Cryptographically Signed Edge Dossier for Election Observers

**Hackathon:** #AI4Elections Hackathon (2026–2027) — Track 5 (Election Observation & Citizen Accountability)  
**Compliance:** 100% Synthetic & Public Geo-Boundary Dataset | Strictly Decision-Support | Zero Live INEC Infrastructure Touchpoints

---

## Quick Start

```bash
# 1. Install dependencies
npm install

# 2. (Already pre-compiled) Compile Circom 2.2 circuit & run Groth16 Powers of Tau ceremony
npm run zk:setup

# 3. Run automated Groth16 zk-Location & tamper tests
npm run test:zk

# 4. Start the Next.js 15 PWA & Situation Room Verifier Hub
npm run dev
```

Optional Python FastAPI Confidential Verifier Microservice (`backend/main.py`):
```bash
uvicorn backend.main:app --reload --port 8000
```

---

## Core Modules Implemented

1. **Module A — Cryptographic Capture & Anti-Spoofing (`src/lib/crypto/merkle-seal.ts`, `src/lib/crypto/sensor-liveness.ts`):**
   - Samples 60Hz 3-axis gyroscope and accelerometer micro-tremor variance ($\sigma^2 \ge 0.08$) and 1D spatial FFT Moiré frequency periodicity to detect static screen re-filming attacks.
   - Computes 8 SHA-256 leaves $H_i = \text{SHA256}(F_i \parallel A_i \parallel T_i \parallel \text{Timestamp}_i)$ over the raw RGBA pixel tensor, audio buffer, and IMU vector, builds the full binary Merkle Tree, and signs the Merkle Root with an ephemeral WebCrypto **ECDSA P-256** keypair.
2. **Module B — Browser-Side Groth16 Zero-Knowledge Proof of Location (`circuits/zk_location.circom`, `src/lib/zk/zk-prover.ts`):**
   - Compiled with Circom into `/public/zk/zk_location.wasm` and `/public/zk/zk_location_final.zkey` (527 non-linear constraints, 890 wires).
   - Mathematically proves `obs_lat` $\in [\text{pu\_lat\_min}, \text{pu\_lat\_max}]$ and `obs_lon` $\in [\text{pu\_lon\_min}, \text{pu\_lon\_max}]$ and emits a **Poseidon(3) Nullifier** without ever revealing the observer's GPS coordinates.
3. **Module C — Client-Side PII Redaction & Multilingual Edge VLM (`src/lib/ai/edge-vlm-pii.ts`):**
   - Automatically pixelates bystander faces and Permanent Voter Card (PVC) VINs on-device before image export while preserving the raw unredacted tensor SHA-256 hash inside the Merkle tree.
   - Supports **Nigerian Pidgin, English, Hausa, Yoruba, and Igbo** voice transcripts mapped to **Electoral Act 2022** sections, with `< 0.75` low-light confidence fallback and `navigator.deviceMemory` adaptive execution.
4. **Module D — AES-GCM Encrypted IndexedDB Outbox & 160-Char SMS Heartbeat Anchor (`src/lib/storage/offline-outbox.ts`):**
   - Encrypts offline dossiers using 256-bit **AES-GCM** in `IndexedDB` (`Dexie.js`) and generates a **160-character Base64 SMS Heartbeat Anchor** (`ZE:...`) to establish an immutable morning timestamp before evening media sync.
