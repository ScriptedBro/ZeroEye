import fs from "node:fs";
import path from "node:path";
import * as snarkjs from "snarkjs";

const ROOT = process.cwd();
const WASM_PATH = path.join(ROOT, "public", "zk", "zk_location.wasm");
const ZKEY_PATH = path.join(ROOT, "public", "zk", "zk_location_final.zkey");
const VKEY_PATH = path.join(ROOT, "src", "lib", "zk", "verification_key.json");

function bytesToHex(bytes) {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function sha256Hex(input) {
  const bytes =
    typeof input === "string" ? new TextEncoder().encode(input) : input;
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return bytesToHex(new Uint8Array(digest));
}

async function runFullDossierTest() {
  console.log("=== ZeroEye End-to-End Cryptographic Dossier Verification Suite ===");

  // 1. Test WebCrypto SHA-256 8-leaf Merkle Tree + ECDSA P-256 Signing
  const leaves = [];
  for (let i = 0; i < 8; i++) {
    const fHash = await sha256Hex(`FRAME_SLICE_${i}_EC8A_162_VOTES`);
    const aHash = await sha256Hex(`AUDIO_PIDGIN_CHUNK_${i}`);
    const tHash = await sha256Hex(`IMU_60HZ_${i}_0.18_9.79_0.31`);
    const leafHash = await sha256Hex(`${fHash}||${aHash}||${tHash}||${1762450000000 + i * 625}`);
    leaves.push({ i, fHash, aHash, tHash, leafHash });
  }

  let level = leaves.map((l) => l.leafHash);
  while (level.length > 1) {
    const next = [];
    for (let i = 0; i < level.length; i += 2) {
      next.push(await sha256Hex(`${level[i]}${level[i + 1] ?? level[i]}`));
    }
    level = next;
  }
  const merkleRoot = `0x${level[0]}`;

  const keyPair = await globalThis.crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"]
  );
  const sig = await globalThis.crypto.subtle.sign(
    { name: "ECDSA", hash: { name: "SHA-256" } },
    keyPair.privateKey,
    new TextEncoder().encode(merkleRoot)
  );
  const sigValid = await globalThis.crypto.subtle.verify(
    { name: "ECDSA", hash: { name: "SHA-256" } },
    keyPair.publicKey,
    sig,
    new TextEncoder().encode(merkleRoot)
  );
  console.log(`✅ Module A (MerkleSeal + ECDSA P-256): Root=${merkleRoot.slice(0, 22)}... | SigValid=${sigValid}`);
  if (!sigValid) throw new Error("ECDSA P-256 signature verification failed");

  // 2. Test 1-Pixel Tamper Detection on Leaf #2
  const tamperedLeaves = leaves.map((l, idx) =>
    idx === 2 ? `${l.leafHash.slice(0, -2)}ff` : l.leafHash
  );
  let tLevel = tamperedLeaves;
  while (tLevel.length > 1) {
    const next = [];
    for (let i = 0; i < tLevel.length; i += 2) {
      next.push(await sha256Hex(`${tLevel[i]}${tLevel[i + 1] ?? tLevel[i]}`));
    }
    tLevel = next;
  }
  const tamperedRoot = `0x${tLevel[0]}`;
  const tamperDetected = tamperedRoot !== merkleRoot;
  console.log(`✅ Module A (1-Pixel Tamper Detection): TamperDetected=${tamperDetected}`);
  if (!tamperDetected) throw new Error("1-pixel tamper was not detected!");

  // 3. Test Module B (Groth16 zk-Location Proof + Poseidon Nullifier)
  const { proof, publicSignals } = await snarkjs.groth16.fullProve(
    {
      obs_lat: "6595750",
      obs_lon: "3341750",
      observer_secret_salt: "123456789987654321",
      pu_lat_min: "6595000",
      pu_lat_max: "6596500",
      pu_lon_min: "3341000",
      pu_lon_max: "3342500",
      event_epoch_id: "2026110602",
    },
    WASM_PATH,
    ZKEY_PATH
  );
  const vKey = JSON.parse(fs.readFileSync(VKEY_PATH, "utf-8"));
  const zkValid = await snarkjs.groth16.verify(vKey, publicSignals, proof);
  console.log(`✅ Module B (Groth16 zk-Location): Valid=${zkValid} | Nullifier=${publicSignals[1].slice(0, 20)}...`);
  if (!zkValid) throw new Error("Groth16 zk-Location proof failed verification!");

  // 4. Test Module D (160-Char Base64 SMS Heartbeat Anchor)
  const rawCompact = `ZE1|LA/011/08/024|EC8A|${merkleRoot.slice(2, 18)}|${publicSignals[1].slice(0, 14)}|m38x9a`;
  const smsPayload = `ZE:${Buffer.from(rawCompact, "utf-8").toString("base64")}`;
  console.log(`✅ Module D (SMS Heartbeat Anchor): "${smsPayload}" (${smsPayload.length}/160 chars)`);
  if (smsPayload.length > 160) throw new Error("SMS payload exceeded 160 chars!");

  console.log("🎉 All ZeroEye modules verified with zero errors!");
  process.exit(0);
}

runFullDossierTest().catch((err) => {
  console.error(err);
  process.exit(1);
});
