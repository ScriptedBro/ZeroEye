import crypto from "crypto";
import { AuthSession, UserRole } from "@/types/zeroeye";
import {
  ACCREDITED_IDENTITIES,
  getSupervisorCanonicalPayload,
  isValidPublicEcdsaP256Jwk,
  sessionToAuthHeader,
  USER_ROLES,
  verifyEcdsaSignature,
  verifySupervisorSignOff,
} from "./client-auth";

export {
  ACCREDITED_IDENTITIES,
  getSupervisorCanonicalPayload,
  isValidPublicEcdsaP256Jwk,
  sessionToAuthHeader,
  USER_ROLES,
  verifyEcdsaSignature,
  verifySupervisorSignOff,
};
export type { AccreditedIdentity } from "./client-auth";

// ----------------------------------------------------------------------------
// Server-Side HMAC-SHA256 Signed Session Tokens (Zero Unsigned Base64 Tokens)
// ----------------------------------------------------------------------------

const globalForSecret = globalThis as unknown as {
  __zeroEyeSessionSecret?: string;
};

function getServerSessionSecret(): string {
  if (process.env.ZEROEYE_SESSION_SECRET) {
    return process.env.ZEROEYE_SESSION_SECRET;
  }
  if (!globalForSecret.__zeroEyeSessionSecret) {
    // Cryptographically random 256-bit ephemeral secret — never derived from guessable
    // filesystem paths or NODE_ENV strings on hosted platforms like Vercel/Docker.
    globalForSecret.__zeroEyeSessionSecret = crypto.randomBytes(32).toString("hex");
    if (process.env.NODE_ENV === "production") {
      console.warn(
        "[ZeroEye Security] ZEROEYE_SESSION_SECRET is not set; using a CSPRNG ephemeral secret. Set ZEROEYE_SESSION_SECRET in production for session continuity across restarts."
      );
    }
  }
  return globalForSecret.__zeroEyeSessionSecret;
}

function signPayloadHmac(payloadB64Url: string): string {
  return crypto
    .createHmac("sha256", getServerSessionSecret())
    .update(payloadB64Url)
    .digest("base64url");
}

function verifyPayloadHmac(payloadB64Url: string, signature: string): boolean {
  if (!signature) return false;
  const expected = signPayloadHmac(payloadB64Url);
  const sigBuf = Buffer.from(signature, "utf-8");
  const expBuf = Buffer.from(expected, "utf-8");
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

/**
 * Mints an HMAC-SHA256 signed session token (server-side only).
 * Format: `zeroeye_v2.<base64url(payload)>.<base64url(hmacSha256)>`
 */
export function createSessionToken({
  userId = "obs-ikeja-024",
  name = "Folashade Adeyemi",
  organization = "CLEEN Foundation",
  role = "OBSERVER",
  expiresInSeconds = 3600,
  publicKeyJwk,
}: {
  userId?: string;
  name?: string;
  organization?: string;
  role?: UserRole;
  expiresInSeconds?: number;
  publicKeyJwk?: JsonWebKey;
} = {}): AuthSession {
  const expiresAt = new Date(Date.now() + expiresInSeconds * 1000).toISOString();
  const payload = {
    userId,
    name,
    organization,
    role,
    expiresAt,
    ...(publicKeyJwk && isValidPublicEcdsaP256Jwk(publicKeyJwk)
      ? { publicKeyJwk }
      : {}),
  };
  const payloadB64Url = Buffer.from(JSON.stringify(payload), "utf-8").toString(
    "base64url"
  );
  const hmac = signPayloadHmac(payloadB64Url);
  const token = `zeroeye_v2.${payloadB64Url}.${hmac}`;
  return {
    ...payload,
    token,
  };
}

export const createMockSession = createSessionToken;

export function parseAuthHeader(
  headerValue: string | null | undefined
): AuthSession | null {
  if (!headerValue || typeof headerValue !== "string") {
    return null;
  }
  if (!headerValue.startsWith("Bearer ")) {
    return null;
  }
  const token = headerValue.slice(7).trim();
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "zeroeye_v2") {
    return null;
  }

  const [, payloadB64Url, signature] = parts;
  if (!payloadB64Url || !signature) {
    return null;
  }

  if (!verifyPayloadHmac(payloadB64Url, signature)) {
    return null;
  }

  try {
    const raw = Buffer.from(payloadB64Url, "base64url").toString("utf-8");
    const session = JSON.parse(raw);
    if (!session.userId || !session.role || !session.expiresAt) {
      return null;
    }
    if (!USER_ROLES.includes(session.role)) {
      return null;
    }
    if (new Date(session.expiresAt).getTime() < Date.now()) {
      return null;
    }
    return { ...session, token };
  } catch {
    return null;
  }
}

export const verifyAuthHeader = parseAuthHeader;

export function verifyRequestAuth(
  req: Request | { headers: Headers } | Headers | null | undefined
): AuthSession | null {
  if (!req) return null;
  let headers: Headers;
  if ("headers" in req) {
    headers = req.headers as Headers;
  } else if (typeof (req as Headers).get === "function") {
    headers = req as Headers;
  } else {
    return null;
  }

  const authHeader =
    headers.get("authorization") || headers.get("Authorization");
  if (authHeader) {
    const session = parseAuthHeader(authHeader);
    if (session) return session;
  }

  const customToken = headers.get("x-zeroeye-auth-token");
  if (customToken) {
    const formatted = customToken.startsWith("Bearer ")
      ? customToken
      : `Bearer ${customToken}`;
    const session = parseAuthHeader(formatted);
    if (session) return session;
  }

  return null;
}

export interface RoleCheckResult {
  allowed: boolean;
  status: number;
  error?: string;
}

export function checkRoleAllowed(
  session: AuthSession | null | undefined,
  allowedRoles: UserRole[]
): RoleCheckResult {
  if (!session) {
    return {
      allowed: false,
      status: 401,
      error: "Unauthenticated: Missing, expired, or invalid HMAC-signed token",
    };
  }
  if (!USER_ROLES.includes(session.role as UserRole)) {
    return {
      allowed: false,
      status: 403,
      error: `Forbidden: Unknown role ${session.role}`,
    };
  }
  if (!allowedRoles.includes(session.role)) {
    return {
      allowed: false,
      status: 403,
      error: `Forbidden: Role ${session.role} not permitted`,
    };
  }
  return { allowed: true, status: 200 };
}

export class AuthError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
    this.name = "AuthError";
  }
}

export function requireRole(
  session: AuthSession | null | undefined,
  allowedRoles: UserRole[]
): AuthSession {
  const check = checkRoleAllowed(session, allowedRoles);
  if (!check.allowed) {
    throw new AuthError(check.status, check.error ?? "Unauthorized");
  }
  return session!;
}
