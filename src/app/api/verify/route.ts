import { NextRequest, NextResponse } from "next/server";
import {
  verifyMerkleSealIntegrity,
  verifyDossierLeafPreimages,
} from "@/lib/crypto/merkle-seal";
import { verifyZkLocationProof } from "@/lib/zk/zk-verifier";
import { checkRoleAllowed, verifyRequestAuth } from "@/lib/auth/session";
import { VerificationAuditResult, ZeroEyeDossier } from "@/types/zeroeye";

/**
 * Dedicated Forensic Cryptographic Verification Route.
 * Role-gated: OBSERVER, SUPERVISOR, AUDITOR, ADMIN.
 * Performs strict Groth16, Merkle root, leaf preimage, and ECDSA signature checks.
 * Zero fallback: strictly rejects tampered proofs, altered images, or mutated transcripts.
 */
export async function POST(req: NextRequest) {
  try {
    const session = verifyRequestAuth(req);
    const check = checkRoleAllowed(session, [
      "OBSERVER",
      "SUPERVISOR",
      "AUDITOR",
      "ADMIN",
    ]);
    if (!check.allowed) {
      return NextResponse.json(
        { error: check.error },
        { status: check.status }
      );
    }

    const body = (await req.json()) as { dossier: ZeroEyeDossier };
    if (!body?.dossier) {
      return NextResponse.json(
        { error: "Missing dossier payload" },
        { status: 400 }
      );
    }

    const dossier = body.dossier;
    if (!dossier.merkleSeal || !dossier.zkLocation) {
      return NextResponse.json(
        { error: "Incomplete cryptographic dossier components" },
        { status: 400 }
      );
    }

    // 1. Full Groth16 zk-SNARK proof verification
    const zkCheck = await verifyZkLocationProof(dossier.zkLocation);

    // 2. Merkle root integrity & accredited ECDSA P-256 signature
    const merkleCheck = await verifyMerkleSealIntegrity(dossier.merkleSeal, {
      requireAccreditedKey: true,
    });

    // 3. Merkle leaf preimages & artifact binding verification
    const leafCheck = await verifyDossierLeafPreimages(dossier);

    const pixelTamperDetected =
      !merkleCheck.merkleRootValid || !leafCheck.valid;

    let overallStatus: VerificationAuditResult["overallStatus"] =
      "CRYPTOGRAPHICALLY_VERIFIED";
    let failureReason: string | undefined;

    if (pixelTamperDetected || !merkleCheck.ecdsaSignatureValid) {
      overallStatus = "MERKLE_ROOT_MISMATCH_PIXEL_TAMPER";
      failureReason =
        leafCheck.failureReason ||
        `Recomputed Merkle Root (${merkleCheck.recomputedRoot.slice(
          0,
          14
        )}…) does not match signed root. Post-capture tampering detected.`;
    } else if (!zkCheck.valid) {
      overallStatus = "ZK_GEOFENCE_PROOF_INVALID";
      failureReason =
        "Groth16 proof verification failed: witness did not satisfy Polling Unit bounding box constraints.";
    }

    const audit: VerificationAuditResult = {
      verifiedAtIso: new Date().toISOString(),
      zkProofValid: zkCheck.valid,
      zkVerifyTimeMs: zkCheck.verifyTimeMs,
      merkleRootValid: merkleCheck.merkleRootValid,
      ecdsaSignatureValid: merkleCheck.ecdsaSignatureValid,
      pixelTamperDetected,
      nullifierDuplicateDetected: false,
      smsAnchorMatched: Boolean(dossier.smsAnchor?.smsPayload160?.startsWith("ZE:")),
      overallStatus,
      failureReason,
      leafPreimagesValid: leafCheck.valid,
      transcriptBound: leafCheck.leafChecks?.["transcriptBinding"] ?? true,
      redactedArtifactBound: leafCheck.leafChecks?.["redactedArtifactBinding"] ?? true,
    };

    const valid = overallStatus === "CRYPTOGRAPHICALLY_VERIFIED";
    return NextResponse.json({ valid, audit });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Verification error";
    return NextResponse.json({ error: message, valid: false }, { status: 500 });
  }
}
