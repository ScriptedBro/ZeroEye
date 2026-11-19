import { NextRequest, NextResponse } from "next/server";
import { ACCREDITED_IDENTITIES, createSessionToken } from "@/lib/auth/session";

/**
 * Internal Situation Room & Auditor authentication endpoint.
 * In production, passcodes are configured via environment variables
 * (ZEROEYE_STAFF_PASSCODE_* or a backing IdP / database).
 */
const STAFF_PASSCODES: Record<string, string> = {
  "SUP-YIAGA-104":
    process.env.ZEROEYE_PASSCODE_SUP1 || "ZeroEye-Sup1-2026!",
  "SUP-SITROOM-209":
    process.env.ZEROEYE_PASSCODE_SUP2 || "ZeroEye-Sup2-2026!",
  "AUDITOR-EU-401":
    process.env.ZEROEYE_PASSCODE_AUDITOR || "ZeroEye-Audit-2026!",
  "ADMIN-SYS-001":
    process.env.ZEROEYE_PASSCODE_ADMIN || "ZeroEye-Admin-2026!",
};

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const credentialId = String(body?.credentialId ?? "").trim();
    const passcode = String(body?.passcode ?? "");

    if (!credentialId || !passcode) {
      return NextResponse.json(
        { error: "Credential ID and passcode are required." },
        { status: 400 }
      );
    }

    const identity = ACCREDITED_IDENTITIES.find(
      (id) =>
        id.userId.toLowerCase() === credentialId.toLowerCase() &&
        id.role !== "OBSERVER"
    );

    if (!identity) {
      return NextResponse.json(
        { error: "Invalid credentials." },
        { status: 401 }
      );
    }

    const expectedPasscode = STAFF_PASSCODES[identity.userId];
    if (!expectedPasscode || passcode !== expectedPasscode) {
      return NextResponse.json(
        { error: "Invalid credentials." },
        { status: 401 }
      );
    }

    const session = createSessionToken({
      userId: identity.userId,
      name: identity.name,
      organization: identity.organization,
      role: identity.role,
      expiresInSeconds: 3600 * 8,
    });

    return NextResponse.json({
      session,
      token: session.token,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Authentication error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
