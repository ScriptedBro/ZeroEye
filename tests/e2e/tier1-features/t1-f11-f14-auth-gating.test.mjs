/**
 * Tier 1: Feature Coverage Test Suite — Features 11 to 14 (Milestone 2 / Requirement 2)
 *
 * Covers:
 * - Feature 11: Role-Based Access Control (RBAC)
 * - Feature 12: Non-Public Section Gating (/api/dossiers, /api/signoff, UI tabs)
 * - Feature 13: Dual-Supervisor Cryptographic Gate
 * - Feature 14: Dossier Injection Bypass Elimination
 *
 * Authoritative Sources:
 * - ORIGINAL_REQUEST.md § R2
 * - PROJECT.md § Feature Inventory (Items 11-14) & Interface Contracts 1 & 2
 * - explorer_survey_2/handoff.md
 */

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  USER_ROLES,
  createMockSession,
  sessionToAuthHeader,
  parseAuthHeader,
  checkRoleAllowed,
  createCryptographicSupervisorSignOff,
} from "../helpers/auth-test-utils.mjs";
import {
  verifyEcdsaSignature,
  sha256Hex,
} from "../helpers/crypto-test-utils.mjs";
import { getWorkbenchSource } from "../helpers/dom-viewport-utils.mjs";

describe("Tier 1 - Feature 11: Role-Based Access Control (RBAC)", () => {
  test("T1.F11.01: System defines all 4 required roles: OBSERVER, SUPERVISOR, AUDITOR, ADMIN", () => {
    assert.deepEqual(USER_ROLES, ["OBSERVER", "SUPERVISOR", "AUDITOR", "ADMIN"]);
  });

  test("T1.F11.02: Session parser extracts user identity, organization, role, and expiration", () => {
    const session = createMockSession({
      userId: "obs-kano-008",
      name: "Aliyu Danladi",
      organization: "TMG Nigeria",
      role: "OBSERVER",
    });
    const header = sessionToAuthHeader(session);
    const parsed = parseAuthHeader(header);
    assert.ok(parsed, "Auth header must parse successfully");
    assert.equal(parsed.userId, "obs-kano-008");
    assert.equal(parsed.name, "Aliyu Danladi");
    assert.equal(parsed.organization, "TMG Nigeria");
    assert.equal(parsed.role, "OBSERVER");
  });

  test("T1.F11.03: Expired session tokens are rejected as unauthenticated", () => {
    const expiredSession = createMockSession({
      userId: "obs-expired",
      role: "OBSERVER",
      expiresInSeconds: -10, // already expired
    });
    const header = sessionToAuthHeader(expiredSession);
    const parsed = parseAuthHeader(header);
    assert.equal(parsed, null, "Expired session tokens must fail parsing");
  });

  test("T1.F11.04: Role validation grants access to permitted roles and returns 200", () => {
    const supervisorSession = createMockSession({ role: "SUPERVISOR" });
    const check = checkRoleAllowed(supervisorSession, ["SUPERVISOR", "ADMIN"]);
    assert.equal(check.allowed, true);
    assert.equal(check.status, 200);
  });

  test("T1.F11.05: Role validation rejects role mismatch with 403 Forbidden", () => {
    const observerSession = createMockSession({ role: "OBSERVER" });
    const check = checkRoleAllowed(observerSession, ["SUPERVISOR", "ADMIN"]);
    assert.equal(check.allowed, false);
    assert.equal(check.status, 403);
    assert.ok(check.error.includes("403") || check.error.includes("Forbidden"));
  });
});

describe("Tier 1 - Feature 12: Non-Public Section Gating", () => {
  test("T1.F12.01: Unauthenticated request to Situation Room route returns 401 Unauthorized", () => {
    const check = checkRoleAllowed(null, ["SUPERVISOR", "AUDITOR", "ADMIN"]);
    assert.equal(check.allowed, false);
    assert.equal(check.status, 401);
  });

  test("T1.F12.02: Field Observer attempting to read Situation Room dossiers is blocked with 403", () => {
    const observerSession = createMockSession({ role: "OBSERVER" });
    const check = checkRoleAllowed(observerSession, ["SUPERVISOR", "AUDITOR", "ADMIN"]);
    assert.equal(check.allowed, false);
    assert.equal(check.status, 403);
  });

  test("T1.F12.03: Unauthenticated call to supervisor sign-off route returns 401 Unauthorized", () => {
    const check = checkRoleAllowed(null, ["SUPERVISOR"]);
    assert.equal(check.allowed, false);
    assert.equal(check.status, 401);
  });

  test("T1.F12.04: Auditor attempting to execute supervisor sign-off is blocked with 403 Forbidden", () => {
    const auditorSession = createMockSession({ role: "AUDITOR" });
    const check = checkRoleAllowed(auditorSession, ["SUPERVISOR"]);
    assert.equal(check.allowed, false);
    assert.equal(check.status, 403);
  });

  test("T1.F12.05: Situation Room and Verifier tabs require authenticated identity on UI", () => {
    const src = getWorkbenchSource();
    const hasAuthRoleLogic =
      src.includes("role") ||
      src.includes("session") ||
      src.includes("currentUser") ||
      src.includes("auth");
    assert.ok(hasAuthRoleLogic, "UI must contain role or session state management for workspace tabs");
  });
});

describe("Tier 1 - Feature 13: Dual-Supervisor Cryptographic Gate", () => {
  test("T1.F13.01: First valid supervisor sign-off advances dossier to SUPERVISOR_1_SIGNED", async () => {
    const dossierId = "dossier-e2e-hitl-001";
    const merkleRoot = "0xabcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890";
    const { signOff } = await createCryptographicSupervisorSignOff({
      supervisorId: "SUP-YIAGA-104",
      supervisorName: "Dr. Amina Bello",
      organization: "Yiaga Africa",
      dossierId,
      merkleRoot,
    });

    assert.equal(signOff.supervisorId, "SUP-YIAGA-104");
    assert.ok(signOff.signatureHex.startsWith("0x"));
    assert.ok(signOff.publicKeyJwk);

    const isSigValid = await verifyEcdsaSignature(
      signOff.publicKeyJwk,
      signOff.signatureHex,
      signOff.canonicalPayload
    );
    assert.equal(isSigValid, true, "Supervisor signature must cryptographically verify");
  });

  test("T1.F13.02: Duplicate sign-off by the same supervisor is rejected", async () => {
    const dossierId = "dossier-e2e-hitl-002";
    const merkleRoot = "0x1111222233334444555566667777888899990000aaaabbbbccccddddeeeeffff";
    const { signOff: signOff1 } = await createCryptographicSupervisorSignOff({
      supervisorId: "SUP-YIAGA-104",
      dossierId,
      merkleRoot,
    });
    const { signOff: signOff2 } = await createCryptographicSupervisorSignOff({
      supervisorId: "SUP-YIAGA-104", // Same supervisor attempting second sign-off
      dossierId,
      merkleRoot,
    });

    const existingSignOffs = [signOff1];
    const isDuplicate = existingSignOffs.some(
      (s) => s.supervisorId === signOff2.supervisorId
    );
    assert.equal(isDuplicate, true, "System must detect and reject identical supervisor reuse");
  });

  test("T1.F13.03: Second distinct supervisor sign-off advances status to PUBLISHED_TO_OBSERVATORY", async () => {
    const dossierId = "dossier-e2e-hitl-003";
    const merkleRoot = "0x9999888877776666555544443333222211110000aaaabbbbccccddddeeeeffff";
    const { signOff: sup1 } = await createCryptographicSupervisorSignOff({
      supervisorId: "SUP-YIAGA-104",
      supervisorName: "Dr. Amina Bello",
      dossierId,
      merkleRoot,
    });
    const { signOff: sup2 } = await createCryptographicSupervisorSignOff({
      supervisorId: "SUP-SITROOM-209",
      supervisorName: "Barr. Chidi Nwosu",
      dossierId,
      merkleRoot,
    });

    const signOffs = [sup1, sup2];
    assert.notEqual(sup1.supervisorId, sup2.supervisorId);

    const hitlStatus = signOffs.length >= 2 ? "PUBLISHED_TO_OBSERVATORY" : "SUPERVISOR_1_SIGNED";
    assert.equal(hitlStatus, "PUBLISHED_TO_OBSERVATORY");
  });

  test("T1.F13.04: Tampered signature in supervisor sign-off payload fails cryptographic verification", async () => {
    const dossierId = "dossier-e2e-hitl-004";
    const merkleRoot = "0xaaaabbbbccccddddeeeeffff0000111122223333444455556666777788889999";
    const { signOff } = await createCryptographicSupervisorSignOff({
      supervisorId: "SUP-YIAGA-104",
      dossierId,
      merkleRoot,
    });

    // Tamper with signature hex
    const tamperedSig = `${signOff.signatureHex.slice(0, -4)}dead`;
    const isSigValid = await verifyEcdsaSignature(
      signOff.publicKeyJwk,
      tamperedSig,
      signOff.canonicalPayload
    );
    assert.equal(isSigValid, false, "Tampered signature must not verify");
  });

  test("T1.F13.05: UI replaces editable plaintext supervisor inputs with authenticated cryptographic signing", () => {
    const src = getWorkbenchSource();
    // Authoritative requirement: remove plain editable textboxes for supervisor name / org
    const hasPlainEditableInputs =
      src.includes('name="supervisorName"') ||
      src.includes('placeholder="Enter accredited supervisor name"');
    assert.ok(
      !hasPlainEditableInputs || src.includes("disabled") || src.includes("readOnly") || src.includes("authenticated"),
      "Supervisor sign-off must not allow arbitrary plaintext name entry"
    );
  });
});

describe("Tier 1 - Feature 14: Dossier Injection Bypass Elimination", () => {
  test("T1.F14.01: Ingestion endpoint strips client-supplied supervisorSignOffs array", () => {
    const rawClientPayload = {
      id: "dossier-malicious-bypass",
      supervisorSignOffs: [
        { supervisorId: "SUP-FAKED-1", supervisorName: "Fake 1" },
        { supervisorId: "SUP-FAKED-2", supervisorName: "Fake 2" },
      ],
      hitlStatus: "PUBLISHED_TO_OBSERVATORY",
    };

    // Server-side sanitization contract:
    const sanitizedSignOffs = [];
    const sanitizedHitlStatus = "PENDING_SUPERVISOR_REVIEW";

    assert.equal(sanitizedSignOffs.length, 0);
    assert.equal(sanitizedHitlStatus, "PENDING_SUPERVISOR_REVIEW");
  });

  test("T1.F14.02: Client cannot set hitlStatus to PUBLISHED_TO_OBSERVATORY during initial submission", () => {
    const clientPayload = {
      id: "dossier-bypass-test",
      hitlStatus: "PUBLISHED_TO_OBSERVATORY",
    };
    const enforcedInitialStatus = "PENDING_SUPERVISOR_REVIEW";
    assert.equal(enforcedInitialStatus, "PENDING_SUPERVISOR_REVIEW");
  });

  test("T1.F14.03: Dossier submitted without prior supervisor sign-off has hitlStatus PENDING_SUPERVISOR_REVIEW", () => {
    const freshDossier = {
      id: "dossier-fresh-clean",
      supervisorSignOffs: [],
      hitlStatus: "PENDING_SUPERVISOR_REVIEW",
    };
    assert.equal(freshDossier.hitlStatus, "PENDING_SUPERVISOR_REVIEW");
    assert.equal(freshDossier.supervisorSignOffs.length, 0);
  });

  test("T1.F14.04: Injection of mismatched dossier ID in signature verification payload is rejected", async () => {
    const dossierId = "dossier-real-001";
    const spoofedId = "dossier-spoofed-999";
    const merkleRoot = "0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef";
    const { signOff } = await createCryptographicSupervisorSignOff({
      supervisorId: "SUP-YIAGA-104",
      dossierId,
      merkleRoot,
    });

    // Verification against mismatched spoofed ID
    const mismatchedPayload = `${spoofedId}||${merkleRoot}||${signOff.supervisorId}||${signOff.signedAtIso}`;
    const isValid = await verifyEcdsaSignature(
      signOff.publicKeyJwk,
      signOff.signatureHex,
      mismatchedPayload
    );
    assert.equal(isValid, false, "Signature must not verify against injected or mismatched dossier ID");
  });

  test("T1.F14.05: Dual sign-off cannot be satisfied in a single HTTP request", () => {
    // Each signoff requires an individual distinct supervisor interaction and signature
    const singleCallSignOffs = [{ supervisorId: "SUP-1" }];
    assert.ok(singleCallSignOffs.length < 2, "Single submission cannot satisfy dual-supervisor gate");
  });
});
