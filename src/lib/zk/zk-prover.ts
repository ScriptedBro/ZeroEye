import {
  Groth16Proof,
  PollingUnit,
  ZkLocationProofPackage,
} from "@/types/zeroeye";

export interface GenerateZkLocationParams {
  observerLat: number;
  observerLon: number;
  observerSecretSalt?: string;
  pollingUnit: PollingUnit;
  eventEpochId?: string;
  observerId?: string;
}

/**
 * Derives a deterministic observer salt per observer identity and epoch ID.
 * Authoritative specification: PROJECT.md § Architecture / R3.
 * Uses SHA-256 modulo BN128 scalar field to prevent Sybil submissions.
 */
export async function deriveDeterministicSalt(
  observerId: string,
  epochId: string | number,
  secretKey = "zeroeye-master-salt-secret"
): Promise<string> {
  const normObserver = String(observerId ?? "");
  const normEpoch = String(epochId ?? "");
  const input = `${normObserver}:${normEpoch}:${secretKey}`;
  const bytes = new TextEncoder().encode(input);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  const hex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  const bigIntVal = BigInt(`0x${hex.slice(0, 15)}`);
  return bigIntVal.toString();
}

export async function generateZkLocationProof(
  params: GenerateZkLocationParams
): Promise<ZkLocationProofPackage> {
  const snarkjs = await import("snarkjs");

  const obsLatScaled = Math.round(params.observerLat * 1_000_000);
  const obsLonScaled = Math.round(params.observerLon * 1_000_000);

  const epochStr =
    params.eventEpochId != null
      ? String(params.eventEpochId)
      : Math.floor(Date.now() / (1000 * 300)).toString(); // 5-minute anti-spam window

  let saltStr = params.observerSecretSalt;
  if (!saltStr) {
    const observerId = params.observerId ?? "obs-ikeja-024";
    saltStr = await deriveDeterministicSalt(observerId, epochStr);
  }

  const circuitInputs = {
    obs_lat: obsLatScaled.toString(),
    obs_lon: obsLonScaled.toString(),
    observer_secret_salt: saltStr,
    pu_lat_min: params.pollingUnit.latMinScaled.toString(),
    pu_lat_max: params.pollingUnit.latMaxScaled.toString(),
    pu_lon_min: params.pollingUnit.lonMinScaled.toString(),
    pu_lon_max: params.pollingUnit.lonMaxScaled.toString(),
    event_epoch_id: epochStr,
  };

  const t0 = performance.now();
  const isBrowser = typeof window !== "undefined";
  let wasmFile = "/zk/zk_location.wasm";
  let zkeyFile = "/zk/zk_location_final.zkey";

  if (!isBrowser) {
    wasmFile = `${process.cwd()}/public/zk/zk_location.wasm`;
    zkeyFile = `${process.cwd()}/public/zk/zk_location_final.zkey`;
  }

  const { proof, publicSignals } = await snarkjs.groth16.fullProve(
    circuitInputs,
    wasmFile,
    zkeyFile
  );
  const proveTimeMs = Number((performance.now() - t0).toFixed(1));

  // Public signals order from Circom:
  // [0]: is_inside_geofence ("1")
  // [1]: anonymous_nullifier (Poseidon hash)
  // [2]: pu_lat_min
  // [3]: pu_lat_max
  // [4]: pu_lon_min
  // [5]: pu_lon_max
  // [6]: event_epoch_id
  return {
    proof: proof as Groth16Proof,
    publicSignals: publicSignals as string[],
    isInsideGeofence: publicSignals[0] === "1",
    anonymousNullifier: String(publicSignals[1]),
    eventEpochId: String(publicSignals[6]),
    puBoundingBoxScaled: {
      latMin: String(publicSignals[2]),
      latMax: String(publicSignals[3]),
      lonMin: String(publicSignals[4]),
      lonMax: String(publicSignals[5]),
    },
    proveTimeMs,
    circuitType: "Groth16-bn128-Circom-2.2",
  };
}

export {
  verifyGroth16Proof,
  verifyZkLocationProof,
} from "./zk-verifier";
