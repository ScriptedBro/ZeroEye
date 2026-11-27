import fs from "node:fs";
import path from "node:path";
import * as snarkjs from "snarkjs";

const ROOT = process.cwd();
const WASM_PATH = path.join(ROOT, "public", "zk", "zk_location.wasm");
const ZKEY_PATH = path.join(ROOT, "public", "zk", "zk_location_final.zkey");
const VKEY_PATH = path.join(ROOT, "src", "lib", "zk", "verification_key.json");

async function testProof() {
  console.log("Testing Groth16 zk-Location Proof (Poseidon(4) Nullifier) for PU 024, Ikeja Ward, Lagos...");
  // Polling Unit 024 Ikeja bounding box (scaled by 1e6):
  // Lat: 6.595000 to 6.596500 -> [6595000, 6596500]
  // Lon: 3.341000 to 3.342500 -> [3341000, 3342500]
  const validInput = {
    obs_lat: "6595820",
    obs_lon: "3341790",
    observer_secret_salt: "9876543210123456789",
    pu_lat_min: "6595000",
    pu_lat_max: "6596500",
    pu_lon_min: "3341000",
    pu_lon_max: "3342500",
    event_epoch_id: "2026110601",
  };

  const t0 = performance.now();
  const { proof, publicSignals } = await snarkjs.groth16.fullProve(
    validInput,
    WASM_PATH,
    ZKEY_PATH
  );
  const proveMs = (performance.now() - t0).toFixed(1);
  console.log(`✅ Proof generated in ${proveMs}ms`);
  console.log("Public Signals:", publicSignals);

  const vKey = JSON.parse(fs.readFileSync(VKEY_PATH, "utf-8"));
  const t1 = performance.now();
  const isValid = await snarkjs.groth16.verify(vKey, publicSignals, proof);
  const verifyMs = (performance.now() - t1).toFixed(2);
  console.log(`✅ Verification result: ${isValid} (in ${verifyMs}ms)`);

  if (!isValid || publicSignals[0] !== "1") {
    throw new Error("Expected valid proof inside geofence!");
  }

  // 2. Test tampered public signals (e.g., attacker alters polling unit bounds after proving)
  const tamperedSignals = [...publicSignals];
  tamperedSignals[2] = "6695000"; // altered pu_lat_min
  const isTamperedValid = await snarkjs.groth16.verify(vKey, tamperedSignals, proof);
  console.log(`✅ Tampered public signal rejected: ${!isTamperedValid}`);
  if (isTamperedValid) {
    throw new Error("Tampered signals should NOT verify!");
  }

  // 3. Test GPS-jitter-invariant Sybil nullifier:
  // Same observer moving slightly (~15m) inside the same PU & epoch MUST emit the EXACT same nullifier
  const movedInsideSamePu = await snarkjs.groth16.fullProve(
    {
      ...validInput,
      obs_lat: "6595950",
      obs_lon: "3341910",
    },
    WASM_PATH,
    ZKEY_PATH
  );
  const sameNullifierOnJitter =
    movedInsideSamePu.publicSignals[1] === publicSignals[1];
  console.log(
    `✅ Same-observer GPS jitter produces identical Poseidon(4) nullifier (Sybil-resistant): ${sameNullifierOnJitter}`
  );
  if (!sameNullifierOnJitter) {
    throw new Error(
      "Nullifier changed under sub-meter GPS movement! Sybil resistance broken."
    );
  }

  // 4. Test non-additive salt/epoch collision resistance:
  // (salt - 1, epoch + 1) MUST produce a different nullifier
  const additiveCollisionAttempt = await snarkjs.groth16.fullProve(
    {
      ...validInput,
      observer_secret_salt: "9876543210123456788",
      event_epoch_id: "2026110602",
    },
    WASM_PATH,
    ZKEY_PATH
  );
  const nonAdditiveSafe =
    additiveCollisionAttempt.publicSignals[1] !== publicSignals[1];
  console.log(
    `✅ Non-additive (salt-1, epoch+1) collision prevented: ${nonAdditiveSafe}`
  );
  if (!nonAdditiveSafe) {
    throw new Error("Additive salt+epoch collision vulnerability detected!");
  }

  // 5. Test out-of-bounds observer location (must fail circuit constraint is_inside_geofence === 1)
  let outOfBoundsFailed = false;
  try {
    await snarkjs.groth16.fullProve(
      {
        ...validInput,
        obs_lat: "6500000", // Outside PU 024 geofence
      },
      WASM_PATH,
      ZKEY_PATH
    );
  } catch {
    outOfBoundsFailed = true;
  }
  console.log(
    `✅ Out-of-geofence witness rejected by Circom circuit constraint: ${outOfBoundsFailed}`
  );
  if (!outOfBoundsFailed) {
    throw new Error("Out-of-bounds witness should fail circuit constraint!");
  }

  process.exit(0);
}

testProof().catch((e) => {
  console.error(e);
  process.exit(1);
});
