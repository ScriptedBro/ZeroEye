import { NextRequest, NextResponse } from "next/server";
import {
  ACCREDITED_IDENTITIES,
  createSessionToken,
  USER_ROLES,
  verifyRequestAuth,
} from "@/lib/auth/session";
import { UserRole } from "@/types/zeroeye";

export async function GET(req: NextRequest) {
  const session = verifyRequestAuth(req);
  return NextResponse.json({
    authenticated: Boolean(session),
    session: session ?? null,
    accreditedIdentities: ACCREDITED_IDENTITIES.map((id) => ({
      userId: id.userId,
      name: id.name,
      organization: id.organization,
      role: id.role,
    })),
    roles: USER_ROLES,
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const role = body?.role as UserRole | undefined;
    const userId = body?.userId as string | undefined;

    let identity = ACCREDITED_IDENTITIES.find(
      (id) => (userId && id.userId === userId) || (role && id.role === role)
    );

    if (!identity) {
      if (role && USER_ROLES.includes(role)) {
        identity = {
          userId: `usr-${role.toLowerCase()}-${Date.now().toString().slice(-4)}`,
          name: `${role} User`,
          organization: "Accredited Election Entity",
          role,
        };
      } else {
        return NextResponse.json(
          { error: "Invalid role or userId requested" },
          { status: 400 }
        );
      }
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
