import {
  Groth16Proof,
  PollingUnit,
  ZkLocationProofPackage,
} from "@/types/zeroeye";
import { PUBLIC_POLLING_UNITS } from "@/lib/data/polling-units";
import verificationKey from "./verification_key.json";

/**
 * Verifies that Groth16 public signals [2..5] strictly match BOTH the claimed
 * PollingUnit object AND an authoritative entry in PUBLIC_POLLING_UNITS.
 * Prevents an attacker from generating a valid proof inside an arbitrary bounding box
 * and attaching a different polling unit's metadata.
 */
export function verifyZkPollingUnitBinding(
  publicSignals: string[],
  claimedPu: PollingUnit | null | undefined
): { bound: boolean; reason?: string } {
  if (!claimedPu || !Array.isArray(publicSignals) || publicSignals.length < 7) {
    return { bound: false, reason: "Missing polling unit or public signals." };
  }

  const registered = PUBLIC_POLLING_UNITS.find(
    (pu) => pu.id === claimedPu.id && pu.code === claimedPu.code
  );
  if (!registered) {
    return {
      bound: false,
      reason: `Claimed polling unit (${claimedPu.code}) is not in the authoritative public registry.`,
    };
  }

  const matchesClaimed =
    String(publicSignals[2]) === String(claimedPu.latMinScaled) &&
    String(publicSignals[3]) === String(claimedPu.latMaxScaled) &&
    String(publicSignals[4]) === String(claimedPu.lonMinScaled) &&
    String(publicSignals[5]) === String(claimedPu.lonMaxScaled);

  const matchesRegistered =
    String(publicSignals[2]) === String(registered.latMinScaled) &&
    String(publicSignals[3]) === String(registered.latMaxScaled) &&
    String(publicSignals[4]) === String(registered.lonMinScaled) &&
    String(publicSignals[5]) === String(registered.lonMaxScaled);

  if (!matchesClaimed || !matchesRegistered) {
    return {
      bound: false,
      reason: `Groth16 bounding box public signals [${publicSignals.slice(2, 6).join(", ")}] do not match registered polling unit ${registered.code}.`,
    };
  }

  return { bound: true };
}

/**
 * Strict Groth16 Proof Verifier for ZeroEye.
 * - Mathematical Groth16 pairing verification via snarkjs over BN128 curve.
 * - Public signal bounds and structural checking.
 * - Zero fallback on corrupted keys, tampered curve points, or altered public signals.
 */
export async function verifyGroth16Proof(
  publicSignals: string[],
  proof: Groth16Proof,
  customVKey?: unknown
): Promise<boolean> {
  if (!proof || typeof proof !== "object") {
    return false;
  }

  if (
    !Array.isArray(proof.pi_a) ||
    !Array.isArray(proof.pi_b) ||
    !Array.isArray(proof.pi_c)
  ) {
    return false;
  }

  if (!Array.isArray(publicSignals) || publicSignals.length < 7) {
    return false;
  }

  // Signal [0]: is_inside_geofence must equal "1"
  if (String(publicSignals[0]) !== "1") {
    return false;
  }

  // Signal [1]: anonymous_nullifier must be non-empty
  if (
    !publicSignals[1] ||
    typeof publicSignals[1] !== "string" ||
    publicSignals[1].trim() === ""
  ) {
    return false;
  }

  // Signals [2..5]: Polling unit bounding box coordinates must be valid non-NaN numbers
  for (let i = 2; i <= 5; i++) {
    const val = publicSignals[i];
    if (val === undefined || val === null || val === "" || isNaN(Number(val))) {
      return false;
    }
  }

  // Signal [6]: event_epoch_id must be valid non-NaN number
  if (
    publicSignals[6] === undefined ||
    publicSignals[6] === null ||
    publicSignals[6] === "" ||
    isNaN(Number(publicSignals[6]))
  ) {
    return false;
  }

  try {
    const snarkjs = await import("snarkjs");
    const vKey = (customVKey ?? verificationKey) as unknown;
    const isValid = await snarkjs.groth16.verify(vKey as never, publicSignals, proof);
    return Boolean(isValid);
  } catch {
    return false;
  }
}

/**
 * Verifies a complete ZkLocationProofPackage against circuit constraints
 * and (when claimedPu is provided) strict authoritative polling-unit bounds.
 */
export async function verifyZkLocationProof(
  zkPkg: ZkLocationProofPackage,
  claimedPu?: PollingUnit | null
): Promise<{
  valid: boolean;
  pollingUnitBound: boolean;
  reason?: string;
  verifyTimeMs: number;
}> {
  const t0 = performance.now();
  if (!zkPkg?.publicSignals || !zkPkg?.proof) {
    return {
      valid: false,
      pollingUnitBound: false,
      reason: "Missing ZK proof or public signals.",
      verifyTimeMs: 0,
    };
  }

  try {
    let pollingUnitBound = true;
    let bindingReason: string | undefined;

    if (claimedPu) {
      const binding = verifyZkPollingUnitBinding(zkPkg.publicSignals, claimedPu);
      pollingUnitBound = binding.bound;
      bindingReason = binding.reason;
    }

    const proofValid = await verifyGroth16Proof(zkPkg.publicSignals, zkPkg.proof);
    const nullifierMatch =
      !zkPkg.anonymousNullifier ||
      String(zkPkg.anonymousNullifier) === String(zkPkg.publicSignals[1]);
    const epochMatch =
      !zkPkg.eventEpochId ||
      String(zkPkg.eventEpochId) === String(zkPkg.publicSignals[6]);

    const valid = Boolean(
      proofValid && nullifierMatch && epochMatch && pollingUnitBound
    );
    const verifyTimeMs = Number((performance.now() - t0).toFixed(2));
    return {
      valid,
      pollingUnitBound,
      reason: !pollingUnitBound
        ? bindingReason
        : !proofValid
        ? "Groth16 pairing check failed."
        : !nullifierMatch
        ? "Nullifier mismatch against Signal[1]."
        : !epochMatch
        ? "Epoch mismatch against Signal[6]."
        : undefined,
      verifyTimeMs,
    };
  } catch {
    return {
      valid: false,
      pollingUnitBound: false,
      reason: "Unexpected Groth16 verification exception.",
      verifyTimeMs: Number((performance.now() - t0).toFixed(2)),
    };
  }
}
