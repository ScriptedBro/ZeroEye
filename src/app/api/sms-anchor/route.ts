import { NextRequest, NextResponse } from "next/server";
import {
  listSmsAnchors,
  registerSmsAnchor,
} from "@/lib/server/situation-room-store";
import { checkRoleAllowed, verifyRequestAuth } from "@/lib/auth/session";
import { SMSHeartbeatAnchor } from "@/types/zeroeye";

export async function GET(req: NextRequest) {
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

  return NextResponse.json({ smsAnchors: listSmsAnchors() });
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

    const body = (await req.json()) as { anchor: SMSHeartbeatAnchor };
    if (!body?.anchor?.smsPayload160) {
      return NextResponse.json(
        { error: "Invalid SMS heartbeat payload" },
        { status: 400 }
      );
    }
    if (body.anchor.smsPayload160.length > 160) {
      return NextResponse.json(
        { error: "SMS payload exceeds 160-character GSM limit" },
        { status: 400 }
      );
    }
    const saved = registerSmsAnchor(body.anchor);
    return NextResponse.json({ anchor: saved, status: "ANCHORED_IN_SITUATION_ROOM" });
  } catch (err) {
    const message = err instanceof Error ? err.message : "SMS Anchor error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
