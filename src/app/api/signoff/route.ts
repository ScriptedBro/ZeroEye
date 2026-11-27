import { NextRequest, NextResponse } from "next/server";
import { addSupervisorSignOff } from "@/lib/server/situation-room-store";
import { checkRoleAllowed, verifyRequestAuth } from "@/lib/auth/session";
import { SupervisorSignOff } from "@/types/zeroeye";

export async function POST(req: NextRequest) {
  try {
    const session = verifyRequestAuth(req);
    const check = checkRoleAllowed(session, ["SUPERVISOR"]);
    if (!check.allowed || !session) {
      return NextResponse.json(
        { error: check.error },
        { status: check.status }
      );
    }

    const body = (await req.json()) as {
      dossierId: string;
      signOff: SupervisorSignOff;
    };
    if (!body?.dossierId || !body?.signOff?.supervisorId) {
      return NextResponse.json(
        { error: "Missing dossierId or supervisor sign-off credentials" },
        { status: 400 }
      );
    }

    // Strictly bind sign-off identity to the HMAC-authenticated supervisor session
    if (body.signOff.supervisorId !== session.userId) {
      return NextResponse.json(
        {
          error: `Identity mismatch: authenticated supervisor (${session.userId}) cannot submit a sign-off for ${body.signOff.supervisorId}.`,
        },
        { status: 403 }
      );
    }

    const signOff: SupervisorSignOff = {
      ...body.signOff,
      supervisorId: session.userId,
      supervisorName: session.name,
      organization: session.organization,
      signedAtIso: body.signOff.signedAtIso || new Date().toISOString(),
    };

    const updated = await addSupervisorSignOff(body.dossierId, signOff);
    if (!updated) {
      return NextResponse.json({ error: "Dossier not found" }, { status: 404 });
    }
    return NextResponse.json({ dossier: updated });
  } catch (err: unknown) {
    const errObj = err as { status?: number; message?: string };
    const status =
      errObj?.status ||
      (errObj?.message?.toLowerCase().includes("duplicate") ? 409 : 400);
    const message = errObj?.message || "Sign-off failed";
    return NextResponse.json({ error: message }, { status });
  }
}
