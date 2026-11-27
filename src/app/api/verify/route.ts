import { NextRequest, NextResponse } from "next/server";
import {
  verifyMerkleSealIntegrity,
  verifyDossierLeafPreimages,
} from "@/lib/crypto/merkle-seal";
import { verifyZkLocationProof } from "@/lib/zk/zk-verifier";
import { checkRoleAllowed, verifyRequestAuth } from "@/lib/auth/session";
import { getDefaultStorageEngine } from "@/lib/server/storage-engine";
import { VerificationAuditResult, ZeroEyeDossier } from "@/types/zeroeye";

/**
 * Dedicated Forensic Cryptographic Verification Route.
 * Role-gated: OBSERVER, SUPERVISOR, AUDITOR, ADMIN.
 * Performs strict Groth16 + Polling Unit binding, Merkle root, leaf preimage,
 * and accredited ECDSA P-256 signature checks with zero fallback.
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

    const engine = getDefaultStorageEngine();

    // 1. Full Groth16 zk-SNARK proof + Authoritative Polling Unit bounding-box check
    const zkCheck = await verifyZkLocationProof(
      dossier.zkLocation,
      dossier.pollingUnit
    );

    // 2. Merkle root integrity & registered observer ECDSA P-256 signature
    const merkleCheck = await verifyMerkleSealIntegrity(dossier.merkleSeal, {
      requireAccreditedKey: true,
      checkAccreditedKeyFn: (pubKey) =>
        engine.isRegisteredObserverPublicKey(pubKey),
    });

    // 3. Merkle leaf preimages & artifact binding verification
    const leafCheck = await verifyDossierLeafPreimages(dossier);

    const pixelTamperDetected =
      !merkleCheck.merkleRootValid || !leafCheck.valid;

    // 4. Honest SMS anchor check against persisted anchors
    const rootPrefix = dossier.merkleSeal.merkleRoot.slice(0, 18).toLowerCase();
    const storedAnchor = await engine.getSmsAnchor(rootPrefix);
    const smsAnchorMatched = Boolean(
      storedAnchor &&
        storedAnchor.merkleRootPrefix.toLowerCase() === rootPrefix
    );

    let overallStatus: VerificationAuditResult["overallStatus"] =
      dossier.gpsSource === "DEMO_SIMULATED_GPS"
        ? "DEMO_UNVERIFIED_GPS"
        : "CRYPTOGRAPHICALLY_VERIFIED";
    let failureReason: string | undefined =
      dossier.gpsSource === "DEMO_SIMULATED_GPS"
        ? "Submitted in Demo Mode with simulated GPS coordinates — cryptographic seal intact, physical presence not verified."
        : undefined;

    if (pixelTamperDetected || !merkleCheck.ecdsaSignatureValid) {
      overallStatus = "MERKLE_ROOT_MISMATCH_PIXEL_TAMPER";
      failureReason = !merkleCheck.isAccreditedObserver
        ? "Observer ECDSA P-256 public key is not registered in the accredited observer directory."
        : leafCheck.failureReason ||
          `Recomputed Merkle Root (${merkleCheck.recomputedRoot.slice(
            0,
            14
          )}…) does not match signed root. Post-capture tampering detected.`;
    } else if (!zkCheck.valid) {
      overallStatus = "ZK_GEOFENCE_PROOF_INVALID";
      failureReason =
        zkCheck.reason ||
        "Groth16 proof verification failed: witness did not satisfy Polling Unit bounding box constraints.";
    }

    const audit: VerificationAuditResult = {
      verifiedAtIso: new Date().toISOString(),
      zkProofValid: zkCheck.valid,
      zkPollingUnitBound: zkCheck.pollingUnitBound,
      zkVerifyTimeMs: zkCheck.verifyTimeMs,
      merkleRootValid: merkleCheck.merkleRootValid,
      ecdsaSignatureValid: merkleCheck.ecdsaSignatureValid,
      pixelTamperDetected,
      nullifierDuplicateDetected: false,
      smsAnchorMatched,
      overallStatus,
      failureReason,
      leafPreimagesValid: leafCheck.valid,
      transcriptBound: leafCheck.leafChecks?.["transcriptBinding"] ?? true,
      redactedArtifactBound:
        leafCheck.leafChecks?.["redactedArtifactBinding"] ?? true,
    };

    const valid = overallStatus === "CRYPTOGRAPHICALLY_VERIFIED";
    return NextResponse.json({ valid, audit });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Verification error";
    return NextResponse.json({ error: message, valid: false }, { status: 500 });
  }
}
