import { Groth16Proof, ZkLocationProofPackage } from "@/types/zeroeye";
import verificationKey from "./verification_key.json";

/**
 * Strict Groth16 Proof Verifier for ZeroEye.
 * Complies with Feature 21 & Feature 22:
 * - Mathematical Groth16 verification via snarkjs over BN128 curve.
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
  if (!publicSignals[1] || typeof publicSignals[1] !== "string" || publicSignals[1].trim() === "") {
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
    const vKey = (customVKey ?? verificationKey) as any;
    const isValid = await snarkjs.groth16.verify(vKey, publicSignals, proof);
    return Boolean(isValid);
  } catch {
    return false;
  }
}

/**
 * Verifies a complete ZkLocationProofPackage against circuit constraints.
 */
export async function verifyZkLocationProof(
  zkPkg: ZkLocationProofPackage
): Promise<{ valid: boolean; verifyTimeMs: number }> {
  const t0 = performance.now();
  if (!zkPkg?.publicSignals || !zkPkg?.proof) {
    return { valid: false, verifyTimeMs: 0 };
  }

  try {
    const proofValid = await verifyGroth16Proof(zkPkg.publicSignals, zkPkg.proof);
    const nullifierMatch =
      !zkPkg.anonymousNullifier ||
      String(zkPkg.anonymousNullifier) === String(zkPkg.publicSignals[1]);
    const epochMatch =
      !zkPkg.eventEpochId ||
      String(zkPkg.eventEpochId) === String(zkPkg.publicSignals[6]);

    const valid = Boolean(proofValid && nullifierMatch && epochMatch);
    const verifyTimeMs = Number((performance.now() - t0).toFixed(2));
    return { valid, verifyTimeMs };
  } catch {
    return {
      valid: false,
      verifyTimeMs: Number((performance.now() - t0).toFixed(2)),
    };
  }
}
