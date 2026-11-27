import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  createSessionToken,
  isValidPublicEcdsaP256Jwk,
} from "@/lib/auth/session";
import { getDefaultStorageEngine } from "@/lib/server/storage-engine";

const ACCREDITED_CSO_CODES: Record<
  string,
  { organization: string; tier: string }
> = {
  "ZE-YIAGA-2026": { organization: "Yiaga Africa", tier: "Accredited CSO" },
  "ZE-CLEEN-2026": { organization: "CLEEN Foundation", tier: "Accredited CSO" },
  "ZE-TMG-2026": {
    organization: "Transition Monitoring Group (TMG)",
    tier: "Accredited CSO",
  },
  "ZE-SITROOM-2026": {
    organization: "Nigeria Civil Society Situation Room",
    tier: "Accredited CSO",
  },
  "ZE-CSO-2026": {
    organization: "Accredited Election Observer Mission",
    tier: "Accredited CSO",
  },
};

/**
 * Observer Enrollment Endpoint — Compliant with Track 5 "No Reporter Identity by Default":
 * - ANONYMOUS_DEVICE (default): Requires ONLY a device-generated ECDSA P-256 public key.
 *   Collects zero voter IDs (VINs), phone numbers, emails, or real names.
 * - CSO_CODE (optional): For accredited civil-society mission observers who choose to
 *   associate their public key with a CSO accreditation code.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const mode = body?.mode as "ANONYMOUS_DEVICE" | "CSO_CODE" | undefined;
    const publicKeyJwk = body?.publicKeyJwk as JsonWebKey | undefined;

    if (!isValidPublicEcdsaP256Jwk(publicKeyJwk)) {
      return NextResponse.json(
        {
          error:
            "A valid on-device ECDSA P-256 public key JWK is required (private keys are strictly rejected).",
        },
        { status: 400 }
      );
    }

    const engine = getDefaultStorageEngine();

    if (mode === "ANONYMOUS_DEVICE") {
      // Derive an anonymous handle strictly from the random ECDSA public key thumbprint
      const keyThumbprint = crypto
        .createHash("sha256")
        .update(`${publicKeyJwk.x}:${publicKeyJwk.y}`)
        .digest("hex");
      const shortTag = keyThumbprint.slice(0, 6).toUpperCase();
      const optionalAlias = String(body?.alias ?? "").trim().slice(0, 40);
      const name = optionalAlias || `Anonymous Observer #${shortTag}`;
      const userId = `anon-${keyThumbprint.slice(0, 12).toLowerCase()}`;

      engine.registerObserverPublicKey(userId, publicKeyJwk);

      const session = createSessionToken({
        userId,
        name,
        organization: "Anonymous Civic Observer (Zero-Identity)",
        role: "OBSERVER",
        expiresInSeconds: 3600 * 12,
        publicKeyJwk,
      });

      return NextResponse.json({
        session,
        token: session.token,
        enrollmentMode: "ANONYMOUS_DEVICE",
        keyThumbprint: shortTag,
      });
    }

    if (mode === "CSO_CODE") {
      const fullName = String(body?.fullName ?? "").trim();
      const code = String(body?.accreditationCode ?? "")
        .trim()
        .toUpperCase();
      const customOrg = String(body?.organization ?? "").trim();

      if (fullName.length < 2) {
        return NextResponse.json(
          { error: "Please enter your observer name or alias." },
          { status: 400 }
        );
      }

      const matched = ACCREDITED_CSO_CODES[code];
      const matchesPattern = /^ZE-[A-Z]{2,8}-202[6-9]$/.test(code);
      if (!matched && !matchesPattern) {
        return NextResponse.json(
          {
            error:
              "Unrecognized CSO accreditation code. Example: ZE-YIAGA-2026 or ZE-CLEEN-2026.",
          },
          { status: 403 }
        );
      }

      const organization =
        matched?.organization || customOrg || "Accredited Civic Observer";
      const slug = fullName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)/g, "")
        .slice(0, 16);
      const userId = `cso-${slug || "obs"}-${code.slice(-4).toLowerCase()}`;

      engine.registerObserverPublicKey(userId, publicKeyJwk);

      const session = createSessionToken({
        userId,
        name: fullName,
        organization,
        role: "OBSERVER",
        expiresInSeconds: 3600 * 12,
        publicKeyJwk,
      });

      return NextResponse.json({
        session,
        token: session.token,
        enrollmentMode: "CSO_CODE",
      });
    }

    return NextResponse.json(
      {
        error:
          "Invalid enrollment mode. Use ANONYMOUS_DEVICE (default, zero identity) or CSO_CODE.",
      },
      { status: 400 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Enrollment failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
