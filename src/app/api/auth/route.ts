import { NextRequest, NextResponse } from "next/server";
import { verifyRequestAuth } from "@/lib/auth/session";

/**
 * Session introspection endpoint.
 * SECURITY: Unauthenticated role/token minting via POST is permanently disabled.
 * Use POST /api/auth/enroll (observers) or POST /api/auth/login (accredited staff).
 */
export async function GET(req: NextRequest) {
  const session = verifyRequestAuth(req);
  if (!session) {
    return NextResponse.json({
      authenticated: false,
      session: null,
    });
  }
  return NextResponse.json({
    authenticated: true,
    session: {
      userId: session.userId,
      name: session.name,
      organization: session.organization,
      role: session.role,
      expiresAt: session.expiresAt,
    },
  });
}

export async function POST() {
  return NextResponse.json(
    {
      error:
        "Direct token minting is disabled. Authenticate via /api/auth/login (staff) or /api/auth/enroll (observers).",
    },
    { status: 405 }
  );
}
