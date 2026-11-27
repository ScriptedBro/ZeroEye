import {
  Groth16Proof,
  PollingUnit,
  ZkLocationProofPackage,
} from "@/types/zeroeye";

export interface GenerateZkLocationParams {
  observerLat: number;
  observerLon: number;
  /**
   * Device-local 128-bit CSPRNG secret stored strictly on-device.
   * Never derived from observerId or hardcoded secrets, preserving server unlinkability.
   */
  observerSecretSalt?: string;
  pollingUnit: PollingUnit;
  eventEpochId?: string;
}

/**
 * Generates a fresh 128-bit CSPRNG field element suitable for Poseidon(4) input.
 */
export function generateRandomNullifierSalt(): string {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return BigInt(`0x${hex}`).toString();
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
      : Math.floor(Date.now() / (1000 * 300)).toString(); // 5-minute epoch window

  const saltStr = params.observerSecretSalt || generateRandomNullifierSalt();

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
  verifyZkPollingUnitBinding,
} from "./zk-verifier";
