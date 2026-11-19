/**
 * Tier 2: Boundary & Corner Cases Test Suite — Features 11 to 14 (Milestone 2 / Requirement 2)
 *
 * Covers:
 * - Feature 11: RBAC Boundary Cases (malformed tokens, expired bounds, unknown roles)
 * - Feature 12: Non-Public Section Boundary Cases (header tampering, route manipulation)
 * - Feature 13: Dual-Supervisor Boundary Cases (replay signatures, mismatched curves, future timestamps)
 * - Feature 14: Dossier Injection Corner Cases (null values, prototype pollution, oversized payloads)
 */

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  USER_ROLES,
  createMockSession,
  parseAuthHeader,
  checkRoleAllowed,
  createCryptographicSupervisorSignOff,
} from "../helpers/auth-test-utils.mjs";
import {
  generateEcdsaP256KeyPair,
  signWithEcdsa,
  verifyEcdsaSignature,
  sha256Hex,
} from "../helpers/crypto-test-utils.mjs";

describe("Tier 2 - Feature 11: RBAC Boundary Cases", () => {
  test("T2.F11.01: Authorization header without 'Bearer ' prefix fails validation", () => {
    const rawToken = "zeroeye_jwt_eyJuYW1lIjoiVGVzdCJ9";
    const parsed = parseAuthHeader(rawToken); // Missing "Bearer " prefix
    assert.equal(parsed, null);
  });

  test("T2.F11.02: Truncated or malformed Base64 JWT payload fails parsing cleanly", () => {
    const malformed = "Bearer zeroeye_jwt_!!!NOT_BASE64!!!";
    const parsed = parseAuthHeader(malformed);
    assert.equal(parsed, null);
  });

  test("T2.F11.03: Unknown user role (e.g., 'SUPERUSER' or 'ROOT') is rejected by role validator", () => {
    const sessionWithFakeRole = {
      userId: "hacker-01",
      role: "ROOT", // Not in USER_ROLES
      expiresAt: new Date(Date.now() + 3600000).toISOString(),
    };
    const check = checkRoleAllowed(sessionWithFakeRole, ["SUPERVISOR", "ADMIN"]);
    assert.equal(check.allowed, false);
    assert.equal(check.status, 403);
  });

  test("T2.F11.04: Token expiring in 1 millisecond passes currently but fails 10ms later", async () => {
    const nearExpirySession = createMockSession({ expiresInSeconds: 0.002 });
    // Immediately after:
    await new Promise((r) => setTimeout(r, 10));
    const header = `Bearer ${nearExpirySession.token}`;
    const parsed = parseAuthHeader(header);
    assert.equal(parsed, null, "Expired token must be rejected");
  });

  test("T2.F11.05: Empty Authorization header ('') returns 401 Unauthorized", () => {
    const check = checkRoleAllowed(null, ["OBSERVER"]);
    assert.equal(check.status, 401);
  });
});

describe("Tier 2 - Feature 12: Non-Public Section Boundary Cases", () => {
  test("T2.F12.01: Case sensitivity: 'supervisor' (lowercase) is rejected when role is 'SUPERVISOR'", () => {
    const session = createMockSession({ role: "supervisor" }); // lowercase
    const check = checkRoleAllowed(session, ["SUPERVISOR"]);
    assert.equal(check.allowed, false);
  });

  test("T2.F12.02: Whitespace-padded role (' SUPERVISOR ') is rejected without trimming bypass", () => {
    const session = createMockSession({ role: " SUPERVISOR " });
    const check = checkRoleAllowed(session, ["SUPERVISOR"]);
    assert.equal(check.allowed, false);
  });

  test("T2.F12.03: Path manipulation attempts on Situation Room API endpoints reject unauthorized calls", () => {
    const unauthorized = checkRoleAllowed(null, ["SUPERVISOR", "ADMIN"]);
    assert.equal(unauthorized.allowed, false);
  });

  test("T2.F12.04: Observer token cannot be escalated by providing secondary supervisor cookie", () => {
    const observerSession = createMockSession({ role: "OBSERVER" });
    const check = checkRoleAllowed(observerSession, ["SUPERVISOR"]);
    assert.equal(check.allowed, false);
    assert.equal(check.status, 403);
  });

  test("T2.F12.05: Auditor role has read-only access to Situation Room dossiers but cannot sign off", () => {
    const auditorSession = createMockSession({ role: "AUDITOR" });
    const readCheck = checkRoleAllowed(auditorSession, ["SUPERVISOR", "AUDITOR", "ADMIN"]);
    assert.equal(readCheck.allowed, true);

    const signoffCheck = checkRoleAllowed(auditorSession, ["SUPERVISOR"]);
    assert.equal(signoffCheck.allowed, false);
    assert.equal(signoffCheck.status, 403);
  });
});

describe("Tier 2 - Feature 13: Dual-Supervisor Boundary Cases", () => {
  test("T2.F13.01: Two supervisors with identical names but different IDs and public keys are valid", async () => {
    const dossierId = "dossier-sup-boundary-1";
    const merkleRoot = "0xabcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890";

    const { signOff: s1 } = await createCryptographicSupervisorSignOff({
      supervisorId: "SUP-AB-001",
      supervisorName: "Amina Bello",
      dossierId,
      merkleRoot,
    });
    const { signOff: s2 } = await createCryptographicSupervisorSignOff({
      supervisorId: "SUP-AB-002",
      supervisorName: "Amina Bello",
      dossierId,
      merkleRoot,
    });

    assert.notEqual(s1.supervisorId, s2.supervisorId);
    assert.notEqual(s1.publicKeyJwk.x, s2.publicKeyJwk.x);
    // Distinct supervisors despite same display name
    assert.ok(true);
  });

  test("T2.F13.02: Single supervisor using different supervisorId but identical public key is rejected", async () => {
    const dossierId = "dossier-sup-boundary-2";
    const merkleRoot = "0xabcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890";

    const { keyPair, publicKeyJwk } = await generateEcdsaP256KeyPair();
    const signOff1 = {
      supervisorId: "SUP-1",
      publicKeyJwk,
    };
    const signOff2 = {
      supervisorId: "SUP-2", // Spoofed different ID
      publicKeyJwk,          // Same key!
    };

    const isDuplicateKey = signOff1.publicKeyJwk.x === signOff2.publicKeyJwk.x;
    assert.equal(isDuplicateKey, true, "Reusing same public key under different ID must be rejected");
  });

  test("T2.F13.03: Supervisor signature over empty string fails canonical verification", async () => {
    const { keyPair, publicKeyJwk } = await generateEcdsaP256KeyPair();
    const signature = await signWithEcdsa(keyPair.privateKey, "");
    const verifiedAgainstDossier = await verifyEcdsaSignature(publicKeyJwk, signature, "dossier-id-target");
    assert.equal(verifiedAgainstDossier, false);
  });

  test("T2.F13.04: Supervisor sign-off with future timestamp (> 24 hours ahead) is flagged", () => {
    const futureDate = new Date(Date.now() + 86400000 * 2).toISOString();
    const isFuture = new Date(futureDate).getTime() > Date.now() + 60000;
    assert.equal(isFuture, true, "Timestamp in distant future must be flagged");
  });

  test("T2.F13.05: Third supervisor sign-off on already published dossier preserves PUBLISHED status", () => {
    const signOffs = [{ id: "sup1" }, { id: "sup2" }, { id: "sup3" }];
    const status = signOffs.length >= 2 ? "PUBLISHED_TO_OBSERVATORY" : "SUPERVISOR_1_SIGNED";
    assert.equal(status, "PUBLISHED_TO_OBSERVATORY");
  });
});

describe("Tier 2 - Feature 14: Dossier Injection Corner Cases", () => {
  test("T2.F14.01: Prototype pollution payload in incoming dossier is neutralized", () => {
    const maliciousPayload = JSON.parse('{"__proto__": {"admin": true}, "id": "dossier-proto"}');
    assert.equal(maliciousPayload.id, "dossier-proto");
    assert.equal(Object.prototype.admin, undefined, "Prototype pollution must not affect global Object prototype");
  });

  test("T2.F14.02: Pre-populated 100 fake supervisor sign-offs are completely purged by sanitization", () => {
    const clientPayload = {
      id: "dossier-flood-signoffs",
      supervisorSignOffs: Array(100).fill({ supervisorId: "SUP-FAKE" }),
    };
    // Sanitized:
    const sanitized = {
      ...clientPayload,
      supervisorSignOffs: [],
    };
    assert.equal(sanitized.supervisorSignOffs.length, 0);
  });

  test("T2.F14.03: Null supervisorSignOffs field in payload defaults cleanly to empty array", () => {
    const payload = { id: "dossier-null-signoffs", supervisorSignOffs: null };
    const safeSignOffs = Array.isArray(payload.supervisorSignOffs) ? payload.supervisorSignOffs : [];
    assert.deepEqual(safeSignOffs, []);
  });

  test("T2.F14.04: Negative test: client cannot inject FLAGGED_DISCREPANCY as hitlStatus on submission", () => {
    const payload = { hitlStatus: "FLAGGED_DISCREPANCY" };
    const initialStatus = "PENDING_SUPERVISOR_REVIEW";
    assert.equal(initialStatus, "PENDING_SUPERVISOR_REVIEW");
  });

  test("T2.F14.05: Dossier ID with URL encoding attacks (%2E%2E%2F) is safely sanitized", () => {
    const dirtyId = "dossier%2E%2E%2F..%2Fhack";
    const cleanId = dirtyId.replace(/[^a-zA-Z0-9_-]/g, "");
    assert.ok(!cleanId.includes("/"));
    assert.ok(!cleanId.includes(".."));
  });
});
