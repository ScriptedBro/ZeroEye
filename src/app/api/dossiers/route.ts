import { NextRequest, NextResponse } from "next/server";
import {
  auditAndStoreDossier,
  hasDossier,
  listSituationRoomDossiers,
  listSmsAnchors,
} from "@/lib/server/situation-room-store";
import { checkRoleAllowed, verifyRequestAuth } from "@/lib/auth/session";
import { ZeroEyeDossier } from "@/types/zeroeye";

export async function GET(req: NextRequest) {
  const session = verifyRequestAuth(req);
  const check = checkRoleAllowed(session, ["SUPERVISOR", "AUDITOR", "ADMIN"]);
  if (!check.allowed) {
    return NextResponse.json(
      { error: check.error },
      { status: check.status }
    );
  }

  const dossiers = await listSituationRoomDossiers();
  const smsAnchors = listSmsAnchors();
  return NextResponse.json({
    dossiers,
    smsAnchors,
    serverTimestampIso: new Date().toISOString(),
  });
}

export async function POST(req: NextRequest) {
  try {
    const session = verifyRequestAuth(req);
    const check = checkRoleAllowed(session, ["OBSERVER", "SUPERVISOR", "ADMIN"]);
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

    // Sanitize dossier ID
    const rawId = body.dossier.id;
    if (!rawId || typeof rawId !== "string") {
      return NextResponse.json(
        { error: "Missing valid dossier ID" },
        { status: 400 }
      );
    }
    const cleanId = rawId.replace(/[^a-zA-Z0-9_-]/g, "");
    if (!cleanId) {
      return NextResponse.json(
        { error: "Invalid dossier ID characters" },
        { status: 400 }
      );
    }
    body.dossier.id = cleanId;

    // Check collision protection
    if (hasDossier(cleanId)) {
      return NextResponse.json(
        { error: `Conflict: Dossier ${cleanId} already exists` },
        { status: 409 }
      );
    }

    // Eliminate Dossier Injection Bypass:
    // Strip client-supplied signoffs and reset hitlStatus to initial
    body.dossier.supervisorSignOffs = [];
    body.dossier.hitlStatus = "PENDING_SUPERVISOR_REVIEW";

    const result = await auditAndStoreDossier(body.dossier, {
      allowPreExistingSignOffs: false,
    });
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Verification error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
