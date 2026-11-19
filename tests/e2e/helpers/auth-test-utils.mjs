/**
 * Authentication and Authorization test utilities for ZeroEye E2E tests.
 * Implements authoritative session creation, signature verification, and role gating
 * as specified in PROJECT.md § Interface Contracts.
 */

import { generateEcdsaP256KeyPair, signWithEcdsa, sha256Hex } from "./crypto-test-utils.mjs";

export const USER_ROLES = ["OBSERVER", "SUPERVISOR", "AUDITOR", "ADMIN"];

/**
 * Creates a mock authenticated session token according to PROJECT.md § 1.
 */
export function createMockSession({
  userId = "obs-ikeja-024",
  name = "Folashade Adeyemi",
  organization = "CLEEN Foundation",
  role = "OBSERVER",
  expiresInSeconds = 3600,
} = {}) {
  const expiresAt = new Date(Date.now() + expiresInSeconds * 1000).toISOString();
  const payload = {
    userId,
    name,
    organization,
    role,
    expiresAt,
  };
  const token = `zeroeye_jwt_${Buffer.from(JSON.stringify(payload)).toString("base64")}`;
  return {
    ...payload,
    token,
  };
}

/**
 * Formats a session into an HTTP Authorization header value.
 */
export function sessionToAuthHeader(session) {
  return `Bearer ${session.token}`;
}

/**
 * Parses and verifies an auth header according to PROJECT.md contract.
 */
export function parseAuthHeader(headerValue) {
  if (!headerValue || !headerValue.startsWith("Bearer ")) {
    return null;
  }
  const token = headerValue.slice(7);
  if (!token.startsWith("zeroeye_jwt_")) {
    return null;
  }
  try {
    const raw = Buffer.from(token.slice("zeroeye_jwt_".length), "base64").toString("utf-8");
    const session = JSON.parse(raw);
    if (!session.userId || !session.role || !session.expiresAt) {
      return null;
    }
    if (new Date(session.expiresAt).getTime() < Date.now()) {
      return null; // Expired
    }
    return { ...session, token };
  } catch {
    return null;
  }
}

/**
 * Evaluates role permission. Throws or returns boolean.
 */
export function checkRoleAllowed(session, allowedRoles) {
  if (!session) {
    return { allowed: false, status: 401, error: "Unauthenticated: Missing or invalid token" };
  }
  if (!allowedRoles.includes(session.role)) {
    return { allowed: false, status: 403, error: `Forbidden: Role ${session.role} not permitted` };
  }
  return { allowed: true, status: 200 };
}

/**
 * Creates an accredited supervisor cryptographic sign-off.
 * Complies with PROJECT.md § 2 (Dual-Supervisor Sign-Off).
 */
export async function createCryptographicSupervisorSignOff({
  supervisorId = "SUP-YIAGA-104",
  supervisorName = "Dr. Amina Bello",
  organization = "Yiaga Africa",
  dossierId,
  merkleRoot,
  notes = "Verified biometric voter turnout and EC8A collation tally.",
}) {
  const { keyPair, publicKeyJwk } = await generateEcdsaP256KeyPair();
  const signedAtIso = new Date().toISOString();
  // Canonical signing payload: dossierId + merkleRoot
  const canonicalPayload = `${dossierId}||${merkleRoot}||${supervisorId}||${signedAtIso}`;
  const signatureHex = await signWithEcdsa(keyPair.privateKey, canonicalPayload);

  const signOff = {
    supervisorId,
    supervisorName,
    organization,
    signedAtIso,
    notes,
    publicKeyJwk,
    signatureHex,
    canonicalPayload,
  };

  return { signOff, keyPair };
}
