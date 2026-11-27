import { NextRequest, NextResponse } from "next/server";
import {
  ensureSeededSituationRoom,
  getDossier,
} from "@/lib/server/situation-room-store";

/**
 * Track 5E Citizen / Observer Feedback Loop Endpoint.
 * Returns strictly non-PII handling status for a given dossier receipt ID so observers
 * can verify that their report was received, audited, and how it was handled without
 * exposing any private evidence or identity.
 */
export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id")?.trim();
  if (!id) {
    return NextResponse.json(
      { error: "Missing dossier receipt id parameter." },
      { status: 400 }
    );
  }

  await ensureSeededSituationRoom();
  const dossier = getDossier(id);

  if (!dossier) {
    return NextResponse.json({
      found: false,
      id,
      stageLabel: "Not yet received by Situation Room (still offline or pending sync)",
    });
  }

  const signOffCount = dossier.supervisorSignOffs?.length ?? 0;
  const verificationStatus = dossier.verification?.overallStatus ?? "PENDING";

  let stageLabel = "Received — Queued for Situation Room Review";
  if (dossier.hitlStatus === "FLAGGED_DISCREPANCY") {
    stageLabel = "Flagged — Integrity Verification Discrepancy";
  } else if (dossier.hitlStatus === "PUBLISHED_TO_OBSERVATORY") {
    stageLabel = "Handled — Dual-Supervisor Verified & Published (2/2)";
  } else if (dossier.hitlStatus === "SUPERVISOR_1_SIGNED") {
    stageLabel = "In Progress — First Supervisor Reviewed (1/2 Signed)";
  } else if (dossier.edgeAiTriage?.requiresManualReview) {
    stageLabel = "Received — Prioritized for Manual Supervisor Review";
  }

  const timeline = [
    {
      step: "Report Received",
      completed: true,
      atIso: dossier.verification?.verifiedAtIso ?? dossier.merkleSeal.capturedAtIso,
      detail: `Polling unit ${dossier.pollingUnit.code} (${dossier.pollingUnit.state})`,
    },
    {
      step: "Integrity & Bounds Audit",
      completed:
        verificationStatus === "CRYPTOGRAPHICALLY_VERIFIED" ||
        verificationStatus === "DEMO_UNVERIFIED_GPS",
      atIso: dossier.verification?.verifiedAtIso,
      detail:
        verificationStatus === "DEMO_UNVERIFIED_GPS"
          ? "Seal intact (Demo Mode — simulated GPS)"
          : verificationStatus === "CRYPTOGRAPHICALLY_VERIFIED"
          ? "Seal intact & polling unit bounds verified"
          : dossier.verification?.failureReason ?? verificationStatus,
    },
    {
      step: "Supervisor 1 Review",
      completed: signOffCount >= 1,
      atIso: dossier.supervisorSignOffs?.[0]?.signedAtIso,
      detail:
        signOffCount >= 1
          ? `Reviewed by ${dossier.supervisorSignOffs[0].organization}`
          : "Awaiting first supervisor review",
    },
    {
      step: "Supervisor 2 Publication Gate",
      completed: signOffCount >= 2,
      atIso: dossier.supervisorSignOffs?.[1]?.signedAtIso,
      detail:
        signOffCount >= 2
          ? `Co-signed by ${dossier.supervisorSignOffs[1].organization} — Published`
          : "Requires distinct second supervisor before publication",
    },
  ];

  return NextResponse.json({
    found: true,
    id: dossier.id,
    puCode: dossier.pollingUnit.code,
    receivedAtIso:
      dossier.verification?.verifiedAtIso ?? dossier.merkleSeal.capturedAtIso,
    verificationStatus,
    hitlStatus: dossier.hitlStatus,
    supervisorSignOffCount: signOffCount,
    requiredSignOffs: 2,
    smsAnchorMatched: Boolean(dossier.verification?.smsAnchorMatched),
    stageLabel,
    timeline,
  });
}
