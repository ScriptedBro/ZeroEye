import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import * as snarkjs from "snarkjs";

const ROOT = process.cwd();
const BUILD_DIR = path.join(ROOT, "circuits", "build");
const PUBLIC_ZK_DIR = path.join(ROOT, "public", "zk");
const LIB_ZK_DIR = path.join(ROOT, "src", "lib", "zk");

async function main() {
  fs.mkdirSync(BUILD_DIR, { recursive: true });
  fs.mkdirSync(PUBLIC_ZK_DIR, { recursive: true });
  fs.mkdirSync(LIB_ZK_DIR, { recursive: true });

  console.log("1. Compiling circuits/zk_location.circom with Circom...");
  const circomBin = fs.existsSync("/home/fredrick/.cargo/bin/circom")
    ? "/home/fredrick/.cargo/bin/circom"
    : "circom";

  execSync(
    `${circomBin} circuits/zk_location.circom --r1cs --wasm --sym -o circuits/build`,
    { stdio: "inherit" }
  );

  const r1csPath = path.join(BUILD_DIR, "zk_location.r1cs");
  const wasmPath = path.join(BUILD_DIR, "zk_location_js", "zk_location.wasm");
  const ptau0Path = path.join(BUILD_DIR, "pot12_0000.ptau");
  const ptau1Path = path.join(BUILD_DIR, "pot12_0001.ptau");
  const ptauFinalPath = path.join(BUILD_DIR, "pot12_final.ptau");
  const zkey0Path = path.join(BUILD_DIR, "zk_location_0000.zkey");
  const zkeyFinalPath = path.join(BUILD_DIR, "zk_location_final.zkey");

  console.log("2. Running Powers of Tau ceremony (BN128 curve, power 12)...");
  const curve = await snarkjs.curves.getCurveFromName("bn128");
  await snarkjs.powersOfTau.newAccumulator(curve, 12, ptau0Path);
  await snarkjs.powersOfTau.contribute(
    ptau0Path,
    ptau1Path,
    "ZeroEye Election Observer Entropy Phase 1",
    "zeroeye-hackathon-2026-entropy-seed-01"
  );
  await snarkjs.powersOfTau.preparePhase2(ptau1Path, ptauFinalPath);

  console.log("3. Generating Groth16 zkey & Phase 2 contribution...");
  await snarkjs.zKey.newZKey(r1csPath, ptauFinalPath, zkey0Path);
  await snarkjs.zKey.contribute(
    zkey0Path,
    zkeyFinalPath,
    "ZeroEye Phase 2 Contributor",
    "zeroeye-groth16-phase2-entropy-2026"
  );

  console.log("4. Exporting verification key and copying artifacts to public/zk & src/lib/zk...");
  const vKey = await snarkjs.zKey.exportVerificationKey(zkeyFinalPath);
  const vKeyJson = JSON.stringify(vKey, null, 2);

  fs.writeFileSync(path.join(PUBLIC_ZK_DIR, "verification_key.json"), vKeyJson);
  fs.writeFileSync(path.join(LIB_ZK_DIR, "verification_key.json"), vKeyJson);
  fs.copyFileSync(wasmPath, path.join(PUBLIC_ZK_DIR, "zk_location.wasm"));
  fs.copyFileSync(zkeyFinalPath, path.join(PUBLIC_ZK_DIR, "zk_location_final.zkey"));

  await curve.terminate();
  console.log("✅ ZeroEye Groth16 zk-Location circuit compiled and keys exported successfully!");
}

main().catch((err) => {
  console.error("Failed to compile ZK circuit:", err);
  process.exit(1);
});
