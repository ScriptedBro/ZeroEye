import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  ACCREDITED_IDENTITIES,
  createSessionToken,
  isValidPublicEcdsaP256Jwk,
} from "@/lib/auth/session";
import { getDefaultStorageEngine } from "@/lib/server/storage-engine";

/**
 * Internal Situation Room & Auditor authentication endpoint.
 * Uses constant-time passcode comparison and binds the supervisor's
 * client-generated non-extractable ECDSA P-256 public key on login.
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

function constantTimeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf-8");
  const bufB = Buffer.from(b, "utf-8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const credentialId = String(body?.credentialId ?? "").trim();
    const passcode = String(body?.passcode ?? "");
    const publicKeyJwk = body?.publicKeyJwk as JsonWebKey | undefined;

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
    if (!expectedPasscode || !constantTimeStringEqual(passcode, expectedPasscode)) {
      return NextResponse.json(
        { error: "Invalid credentials." },
        { status: 401 }
      );
    }

    if (publicKeyJwk !== undefined) {
      if (!isValidPublicEcdsaP256Jwk(publicKeyJwk)) {
        return NextResponse.json(
          {
            error:
              "Invalid ECDSA P-256 public key JWK (private key material rejected).",
          },
          { status: 400 }
        );
      }
      getDefaultStorageEngine().registerSupervisorPublicKey(
        identity.userId,
        publicKeyJwk
      );
    }

    const session = createSessionToken({
      userId: identity.userId,
      name: identity.name,
      organization: identity.organization,
      role: identity.role,
      expiresInSeconds: 3600 * 8,
      publicKeyJwk,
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
