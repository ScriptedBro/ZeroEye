/**
 * Milestone 2 Empirical Challenge Suite — Challenger 2
 *
 * Exhaustive code-level stress testing and empirical validation verifying:
 * 1. Cryptographic signature tampering (byte flips, canonical payload alteration, key swaps)
 * 2. Dossier ID collision protection (409 Conflict)
 * 3. Live API Role-Based Access Control (RBAC) & Endpoint Gating
 * 4. UI workbench auth gating behavior (Situation Room & Verifier gating)
 * 5. Dual-supervisor HITL workflow end-to-end execution
 *
 * Tests execute directly against the live server (http://localhost:3088)
 * and perform deep static/state verification of UI components.
 */

import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import {
  USER_ROLES,
  createMockSession,
  sessionToAuthHeader,
  createCryptographicSupervisorSignOff,
} from "../e2e/helpers/auth-test-utils.mjs";
import {
  generateEcdsaP256KeyPair,
  signWithEcdsa,
  verifyEcdsaSignature,
  sha256Hex,
} from "../e2e/helpers/crypto-test-utils.mjs";
import { getWorkbenchSource } from "../e2e/helpers/dom-viewport-utils.mjs";

const BASE_URL = process.env.ZEROEYE_TEST_URL || "http://localhost:3088";

// Helper for live API calls
async function apiCall(endpoint, { method = "GET", headers = {}, body = null } = {}) {
  const opts = {
    method,
    headers: { ...headers },
  };
  if (body) {
    opts.headers["Content-Type"] = "application/json";
    opts.body = JSON.stringify(body);
  }
  const res = await fetch(`${BASE_URL}${endpoint}`, opts);
  let json = null;
  try {
    json = await res.json();
  } catch {}
  return { status: res.status, ok: res.ok, body: json };
}

// Ensure server is reachable before running tests
let sampleTemplateDossier = null;
let spawnedServer = null;

describe("Challenger 2 — Milestone 2 Empirical Stress Test Suite", () => {
  before(async () => {
    // 1. Check if server is already reachable
    let serverReady = false;
    try {
      const probe = await fetch(`${BASE_URL}/api/auth`);
      if (probe.ok || probe.status === 401 || probe.status === 200) {
        serverReady = true;
      }
    } catch {}

    if (!serverReady) {
      spawnedServer = spawn("npx", ["next", "start", "-p", "3088"], {
        stdio: "ignore",
        detached: false,
      });

      const start = Date.now();
      while (Date.now() - start < 20000) {
        try {
          const probe = await fetch(`${BASE_URL}/api/auth`);
          if (probe.ok || probe.status === 401 || probe.status === 200) {
            serverReady = true;
            break;
          }
        } catch {}
        await new Promise((r) => setTimeout(r, 300));
      }
    }
    assert.ok(serverReady, "Next.js server on port 3088 must be ready");

    const adminSession = createMockSession({ role: "ADMIN" });
    const header = sessionToAuthHeader(adminSession);
    const res = await apiCall("/api/dossiers", {
      headers: { Authorization: header },
    });
    assert.equal(res.status, 200, "Server must be reachable and return 200 for ADMIN");
    assert.ok(res.body.dossiers.length > 0, "Server must contain seeded dossiers");
    sampleTemplateDossier = JSON.parse(JSON.stringify(res.body.dossiers[0]));
  });

  after(() => {
    if (spawnedServer) {
      try {
        spawnedServer.kill("SIGTERM");
      } catch {}
    }
  });

  // Helper to create a fresh test dossier
  async function createFreshDossier(dossierId) {
    const obsSession = createMockSession({ role: "OBSERVER" });
    const payload = JSON.parse(JSON.stringify(sampleTemplateDossier));
    payload.id = dossierId;
    payload.zkLocation.anonymousNullifier = `nullifier-${dossierId}-${Date.now()}`;
    const res = await apiCall("/api/dossiers", {
      method: "POST",
      headers: { Authorization: sessionToAuthHeader(obsSession) },
      body: { dossier: payload },
    });
    assert.equal(res.status, 200, `Failed to setup test dossier ${dossierId}`);
    return payload.merkleSeal.merkleRoot;
  }

  // =========================================================================
  // SECTION 1: Cryptographic Signature Tampering Stress Tests
  // =========================================================================
  describe("Section 1: Cryptographic Signature Tampering Stress Tests", () => {
    test("S1.01: Single-byte flip at beginning of signatureHex (byte 0) is rejected with 400", async () => {
      const dossierId = `ZE-STRESS-SIG-01-${Date.now()}`;
      const merkleRoot = await createFreshDossier(dossierId);
      const supSession = createMockSession({ role: "SUPERVISOR", userId: "SUP-YIAGA-104" });
      const { signOff } = await createCryptographicSupervisorSignOff({
        supervisorId: "SUP-YIAGA-104",
        dossierId,
        merkleRoot,
      });

      // Flip byte 0
      const rawHex = signOff.signatureHex.startsWith("0x") ? signOff.signatureHex.slice(2) : signOff.signatureHex;
      const flippedChar = rawHex[0] === "a" ? "b" : "a";
      const tamperedHex = `0x${flippedChar}${rawHex.slice(1)}`;

      const res = await apiCall("/api/signoff", {
        method: "POST",
        headers: { Authorization: sessionToAuthHeader(supSession) },
        body: {
          dossierId,
          signOff: { ...signOff, signatureHex: tamperedHex },
        },
      });

      assert.equal(res.status, 400, "Server must reject tampered signature with 400 Bad Request");
      assert.ok(
        res.body?.error?.toLowerCase().includes("signature") ||
        res.body?.error?.toLowerCase().includes("failed"),
        "Error message must specify cryptographic signature verification failure"
      );
    });

    test("S1.02: Single-byte flip in middle of signatureHex (byte 32) is rejected with 400", async () => {
      const dossierId = `ZE-STRESS-SIG-02-${Date.now()}`;
      const merkleRoot = await createFreshDossier(dossierId);
      const supSession = createMockSession({ role: "SUPERVISOR", userId: "SUP-YIAGA-104" });
      const { signOff } = await createCryptographicSupervisorSignOff({
        supervisorId: "SUP-YIAGA-104",
        dossierId,
        merkleRoot,
      });

      const rawHex = signOff.signatureHex.startsWith("0x") ? signOff.signatureHex.slice(2) : signOff.signatureHex;
      const mid = 32;
      const flippedChar = rawHex[mid] === "0" ? "1" : "0";
      const tamperedHex = `0x${rawHex.slice(0, mid)}${flippedChar}${rawHex.slice(mid + 1)}`;

      const res = await apiCall("/api/signoff", {
        method: "POST",
        headers: { Authorization: sessionToAuthHeader(supSession) },
        body: {
          dossierId,
          signOff: { ...signOff, signatureHex: tamperedHex },
        },
      });

      assert.equal(res.status, 400);
      assert.ok(res.body?.error?.includes("verification") || res.body?.error?.includes("signature"));
    });

    test("S1.03: Single-byte flip at end of signatureHex (byte 63) is rejected with 400", async () => {
      const dossierId = `ZE-STRESS-SIG-03-${Date.now()}`;
      const merkleRoot = await createFreshDossier(dossierId);
      const supSession = createMockSession({ role: "SUPERVISOR", userId: "SUP-YIAGA-104" });
      const { signOff } = await createCryptographicSupervisorSignOff({
        supervisorId: "SUP-YIAGA-104",
        dossierId,
        merkleRoot,
      });

      const rawHex = signOff.signatureHex.startsWith("0x") ? signOff.signatureHex.slice(2) : signOff.signatureHex;
      const lastChar = rawHex[rawHex.length - 1];
      const flippedChar = lastChar === "f" ? "e" : "f";
      const tamperedHex = `0x${rawHex.slice(0, -1)}${flippedChar}`;

      const res = await apiCall("/api/signoff", {
        method: "POST",
        headers: { Authorization: sessionToAuthHeader(supSession) },
        body: {
          dossierId,
          signOff: { ...signOff, signatureHex: tamperedHex },
        },
      });

      assert.equal(res.status, 400);
    });

    test("S1.04: Truncated or odd-length signature string is rejected with 400", async () => {
      const dossierId = `ZE-STRESS-SIG-04-${Date.now()}`;
      const merkleRoot = await createFreshDossier(dossierId);
      const supSession = createMockSession({ role: "SUPERVISOR", userId: "SUP-YIAGA-104" });
      const { signOff } = await createCryptographicSupervisorSignOff({
        supervisorId: "SUP-YIAGA-104",
        dossierId,
        merkleRoot,
      });

      const oddSignature = signOff.signatureHex.slice(0, -5);

      const res = await apiCall("/api/signoff", {
        method: "POST",
        headers: { Authorization: sessionToAuthHeader(supSession) },
        body: {
          dossierId,
          signOff: { ...signOff, signatureHex: oddSignature },
        },
      });

      assert.equal(res.status, 400);
    });

    test("S1.05: Non-hex characters in signature hex string are rejected with 400", async () => {
      const dossierId = `ZE-STRESS-SIG-05-${Date.now()}`;
      const merkleRoot = await createFreshDossier(dossierId);
      const supSession = createMockSession({ role: "SUPERVISOR", userId: "SUP-YIAGA-104" });
      const { signOff } = await createCryptographicSupervisorSignOff({
        supervisorId: "SUP-YIAGA-104",
        dossierId,
        merkleRoot,
      });

      const corrupted = `0xZZZZ${signOff.signatureHex.slice(6)}`;

      const res = await apiCall("/api/signoff", {
        method: "POST",
        headers: { Authorization: sessionToAuthHeader(supSession) },
        body: {
          dossierId,
          signOff: { ...signOff, signatureHex: corrupted },
        },
      });

      assert.equal(res.status, 400);
    });

    test("S1.06: Canonical payload alteration: signature for different dossier ID is rejected with 400", async () => {
      const dossierId = `ZE-STRESS-SIG-06-${Date.now()}`;
      const merkleRoot = await createFreshDossier(dossierId);
      const supSession = createMockSession({ role: "SUPERVISOR", userId: "SUP-YIAGA-104" });

      // Create signature for a DIFFERENT dossier ID
      const { signOff } = await createCryptographicSupervisorSignOff({
        supervisorId: "SUP-YIAGA-104",
        dossierId: "ZE-SPOOFED-DOSSIER-DIFFERENT-ID",
        merkleRoot,
      });

      const res = await apiCall("/api/signoff", {
        method: "POST",
        headers: { Authorization: sessionToAuthHeader(supSession) },
        body: {
          dossierId,
          signOff,
        },
      });

      assert.equal(res.status, 400, "Signature for mismatched dossier ID must be rejected");
    });

    test("S1.07: Canonical payload alteration: signature over altered Merkle root (1 hex char) is rejected with 400", async () => {
      const dossierId = `ZE-STRESS-SIG-07-${Date.now()}`;
      const merkleRoot = await createFreshDossier(dossierId);
      const supSession = createMockSession({ role: "SUPERVISOR", userId: "SUP-YIAGA-104" });
      const fakeMerkleRoot = `0x${merkleRoot.slice(2, -1)}${merkleRoot.endsWith("0") ? "1" : "0"}`;

      const { signOff } = await createCryptographicSupervisorSignOff({
        supervisorId: "SUP-YIAGA-104",
        dossierId,
        merkleRoot: fakeMerkleRoot,
      });

      const res = await apiCall("/api/signoff", {
        method: "POST",
        headers: { Authorization: sessionToAuthHeader(supSession) },
        body: {
          dossierId,
          signOff,
        },
      });

      assert.equal(res.status, 400, "Signature over mismatched Merkle root must be rejected");
    });

    test("S1.08: Canonical payload alteration: altered canonical payload content is rejected with 400", async () => {
      const dossierId = `ZE-STRESS-SIG-08-${Date.now()}`;
      const merkleRoot = await createFreshDossier(dossierId);
      const supSession = createMockSession({ role: "SUPERVISOR", userId: "SUP-YIAGA-104" });
      const { signOff } = await createCryptographicSupervisorSignOff({
        supervisorId: "SUP-YIAGA-104",
        dossierId,
        merkleRoot,
      });

      // Submit an altered payload where canonicalPayload and signedAtIso are changed together
      const alteredTime = new Date(Date.now() - 7200000).toISOString();
      const res = await apiCall("/api/signoff", {
        method: "POST",
        headers: { Authorization: sessionToAuthHeader(supSession) },
        body: {
          dossierId,
          signOff: {
            ...signOff,
            signedAtIso: alteredTime,
            canonicalPayload: `${dossierId}||${merkleRoot}||SUP-YIAGA-104||${alteredTime}`,
          },
        },
      });

      assert.equal(res.status, 400, "Signature over altered canonical payload must be rejected");
    });

    test("S1.09: Future timestamp (> 24 hours ahead) is rejected with 400", async () => {
      const dossierId = `ZE-STRESS-SIG-09-${Date.now()}`;
      const merkleRoot = await createFreshDossier(dossierId);
      const supSession = createMockSession({ role: "SUPERVISOR", userId: "SUP-YIAGA-104" });
      const futureTime = new Date(Date.now() + 48 * 3600 * 1000).toISOString();

      const { signOff } = await createCryptographicSupervisorSignOff({
        supervisorId: "SUP-YIAGA-104",
        dossierId,
        merkleRoot,
      });

      const res = await apiCall("/api/signoff", {
        method: "POST",
        headers: { Authorization: sessionToAuthHeader(supSession) },
        body: {
          dossierId,
          signOff: {
            ...signOff,
            signedAtIso: futureTime,
          },
        },
      });

      assert.equal(res.status, 400, "Future timestamp > 24 hours must be rejected");
    });

    test("S1.10: Unparseable/garbage timestamp in signedAtIso is rejected with 400", async () => {
      const dossierId = `ZE-STRESS-SIG-10-${Date.now()}`;
      const merkleRoot = await createFreshDossier(dossierId);
      const supSession = createMockSession({ role: "SUPERVISOR", userId: "SUP-YIAGA-104" });

      const { signOff } = await createCryptographicSupervisorSignOff({
        supervisorId: "SUP-YIAGA-104",
        dossierId,
        merkleRoot,
      });

      const res = await apiCall("/api/signoff", {
        method: "POST",
        headers: { Authorization: sessionToAuthHeader(supSession) },
        body: {
          dossierId,
          signOff: {
            ...signOff,
            signedAtIso: "INVALID_DATE_STRING_NOT_ISO",
          },
        },
      });

      assert.equal(res.status, 400, "Invalid timestamp must be rejected");
    });

    test("S1.11: Key swap: Valid signature paired with another supervisor's public key is rejected with 400", async () => {
      const dossierId = `ZE-STRESS-SIG-11-${Date.now()}`;
      const merkleRoot = await createFreshDossier(dossierId);
      const supSession = createMockSession({ role: "SUPERVISOR", userId: "SUP-YIAGA-104" });

      // Supervisor 1 signs
      const { signOff: sup1SignOff } = await createCryptographicSupervisorSignOff({
        supervisorId: "SUP-YIAGA-104",
        dossierId,
        merkleRoot,
      });
      // Supervisor 2 generates keypair
      const { publicKeyJwk: sup2PubKey } = await generateEcdsaP256KeyPair();

      // Swap public key
      const keySwappedSignOff = {
        ...sup1SignOff,
        publicKeyJwk: sup2PubKey, // Swapped!
      };

      const res = await apiCall("/api/signoff", {
        method: "POST",
        headers: { Authorization: sessionToAuthHeader(supSession) },
        body: {
          dossierId,
          signOff: keySwappedSignOff,
        },
      });

      assert.equal(res.status, 400, "Key-swapped signoff must be rejected with 400 Bad Request");
    });

    test("S1.12: Mutated public key: corrupted coordinate in JWK is rejected with 400", async () => {
      const dossierId = `ZE-STRESS-SIG-12-${Date.now()}`;
      const merkleRoot = await createFreshDossier(dossierId);
      const supSession = createMockSession({ role: "SUPERVISOR", userId: "SUP-YIAGA-104" });
      const { signOff } = await createCryptographicSupervisorSignOff({
        supervisorId: "SUP-YIAGA-104",
        dossierId,
        merkleRoot,
      });

      const corruptedJwk = {
        ...signOff.publicKeyJwk,
        x: "CORRUPTED_COORDINATE_BASE64_NOT_ON_CURVE",
      };

      const res = await apiCall("/api/signoff", {
        method: "POST",
        headers: { Authorization: sessionToAuthHeader(supSession) },
        body: {
          dossierId,
          signOff: { ...signOff, publicKeyJwk: corruptedJwk },
        },
      });

      assert.equal(res.status, 400, "Corrupted JWK coordinate must fail key import or verification");
    });

    test("S1.13: Mutated public key: wrong curve (P-384 instead of P-256) is rejected with 400", async () => {
      const dossierId = `ZE-STRESS-SIG-13-${Date.now()}`;
      const merkleRoot = await createFreshDossier(dossierId);
      const supSession = createMockSession({ role: "SUPERVISOR", userId: "SUP-YIAGA-104" });
      const { signOff } = await createCryptographicSupervisorSignOff({
        supervisorId: "SUP-YIAGA-104",
        dossierId,
        merkleRoot,
      });

      const wrongCurveJwk = {
        ...signOff.publicKeyJwk,
        crv: "P-384",
      };

      const res = await apiCall("/api/signoff", {
        method: "POST",
        headers: { Authorization: sessionToAuthHeader(supSession) },
        body: {
          dossierId,
          signOff: { ...signOff, publicKeyJwk: wrongCurveJwk },
        },
      });

      assert.equal(res.status, 400, "Wrong curve in JWK must be rejected");
    });

    test("S1.14: Missing publicKeyJwk or signatureHex in request body is rejected with 400", async () => {
      const dossierId = `ZE-STRESS-SIG-14-${Date.now()}`;
      const merkleRoot = await createFreshDossier(dossierId);
      const supSession = createMockSession({ role: "SUPERVISOR", userId: "SUP-YIAGA-104" });
      const { signOff } = await createCryptographicSupervisorSignOff({
        supervisorId: "SUP-YIAGA-104",
        dossierId,
        merkleRoot,
      });

      // Omit signatureHex
      const noSigSignOff = { ...signOff };
      delete noSigSignOff.signatureHex;

      const res = await apiCall("/api/signoff", {
        method: "POST",
        headers: { Authorization: sessionToAuthHeader(supSession) },
        body: {
          dossierId,
          signOff: noSigSignOff,
        },
      });

      assert.equal(res.status, 400, "Missing signatureHex must return 400 Bad Request");
    });
  });

  // =========================================================================
  // SECTION 2: Dossier ID Collision Protection (409 Conflict) & Anti-Injection
  // =========================================================================
  describe("Section 2: Dossier ID Collision Protection (409 Conflict) & Anti-Injection", () => {
    test("S2.01: Submitting existing seeded dossier ID returns 409 Conflict", async () => {
      const existingId = sampleTemplateDossier.id;
      const obsSession = createMockSession({ role: "OBSERVER" });
      const duplicatePayload = JSON.parse(JSON.stringify(sampleTemplateDossier));
      duplicatePayload.id = existingId;

      const res = await apiCall("/api/dossiers", {
        method: "POST",
        headers: { Authorization: sessionToAuthHeader(obsSession) },
        body: { dossier: duplicatePayload },
      });

      assert.equal(res.status, 409, "Must return HTTP 409 Conflict on existing dossier ID");
      assert.ok(
        res.body?.error?.includes("Conflict") && res.body?.error?.includes(existingId),
        `Error body must specify conflict for dossier ID ${existingId}`
      );
    });

    test("S2.02: Trailing whitespace or slash variant of existing ID returns 409 Conflict", async () => {
      const existingId = sampleTemplateDossier.id;
      const obsSession = createMockSession({ role: "OBSERVER" });
      const duplicatePayload = JSON.parse(JSON.stringify(sampleTemplateDossier));
      // Trailing space and slash that get sanitized
      duplicatePayload.id = `${existingId}/  `;

      const res = await apiCall("/api/dossiers", {
        method: "POST",
        headers: { Authorization: sessionToAuthHeader(obsSession) },
        body: { dossier: duplicatePayload },
      });

      assert.equal(res.status, 409, "Sanitized ID variant of existing dossier must return 409 Conflict");
    });

    test("S2.03: Fresh dossier submission succeeds with 200 OK", async () => {
      const obsSession = createMockSession({ role: "OBSERVER" });
      const freshId = `ZE-COLLISION-TEST-${Date.now()}`;
      const payload = JSON.parse(JSON.stringify(sampleTemplateDossier));
      payload.id = freshId;
      payload.zkLocation.anonymousNullifier = `nullifier-fresh-${Date.now()}`;

      const res = await apiCall("/api/dossiers", {
        method: "POST",
        headers: { Authorization: sessionToAuthHeader(obsSession) },
        body: { dossier: payload },
      });

      assert.equal(res.status, 200, "Fresh submission must return 200 OK");
      assert.equal(res.body.dossier.id, freshId);
      assert.equal(res.body.dossier.hitlStatus, "PENDING_SUPERVISOR_REVIEW");
    });

    test("S2.04: Immediate secondary submission of identical fresh ID returns 409 Conflict", async () => {
      const obsSession = createMockSession({ role: "OBSERVER" });
      const freshId = `ZE-COLLISION-REPLAY-${Date.now()}`;
      const payload = JSON.parse(JSON.stringify(sampleTemplateDossier));
      payload.id = freshId;
      payload.zkLocation.anonymousNullifier = `nullifier-replay-${Date.now()}`;

      // First call -> 200
      const firstRes = await apiCall("/api/dossiers", {
        method: "POST",
        headers: { Authorization: sessionToAuthHeader(obsSession) },
        body: { dossier: payload },
      });
      assert.equal(firstRes.status, 200);

      // Second call -> 409
      const secondRes = await apiCall("/api/dossiers", {
        method: "POST",
        headers: { Authorization: sessionToAuthHeader(obsSession) },
        body: { dossier: payload },
      });
      assert.equal(secondRes.status, 409, "Immediate second submission with identical ID must return 409 Conflict");
    });

    test("S2.05: State Invariance: Duplicate submission attempt does NOT alter existing stored record", async () => {
      const supSession = createMockSession({ role: "SUPERVISOR", userId: "SUP-YIAGA-104" });
      const obsSession = createMockSession({ role: "OBSERVER" });

      const invariantId = `ZE-COLLISION-INVARIANT-${Date.now()}`;
      const payload = JSON.parse(JSON.stringify(sampleTemplateDossier));
      payload.id = invariantId;
      payload.zkLocation.anonymousNullifier = `nullifier-inv-${Date.now()}`;
      payload.edgeAiTriage.voice_transcript = "ORIGINAL_UNTOUCHED_TRANSCRIPT";

      // Store initial record
      await apiCall("/api/dossiers", {
        method: "POST",
        headers: { Authorization: sessionToAuthHeader(obsSession) },
        body: { dossier: payload },
      });

      // Attempt malicious overwrite with altered data
      const maliciousPayload = JSON.parse(JSON.stringify(payload));
      maliciousPayload.edgeAiTriage.voice_transcript = "MALICIOUS_OVERWRITTEN_TRANSCRIPT";

      const conflictRes = await apiCall("/api/dossiers", {
        method: "POST",
        headers: { Authorization: sessionToAuthHeader(obsSession) },
        body: { dossier: maliciousPayload },
      });
      assert.equal(conflictRes.status, 409);

      // Verify stored record remains original
      const getRes = await apiCall("/api/dossiers", {
        headers: { Authorization: sessionToAuthHeader(supSession) },
      });
      const stored = getRes.body.dossiers.find((d) => d.id === invariantId);
      assert.ok(stored);
      assert.equal(
        stored.edgeAiTriage.voice_transcript,
        "ORIGINAL_UNTOUCHED_TRANSCRIPT",
        "Dossier fields must remain completely unchanged after rejected collision attempt"
      );
    });

    test("S2.06: Missing or non-string dossier ID returns 400 Bad Request", async () => {
      const obsSession = createMockSession({ role: "OBSERVER" });

      const res = await apiCall("/api/dossiers", {
        method: "POST",
        headers: { Authorization: sessionToAuthHeader(obsSession) },
        body: { dossier: { ...sampleTemplateDossier, id: "" } },
      });

      assert.equal(res.status, 400, "Empty ID must return 400 Bad Request");
    });

    test("S2.07: Non-sanitizable dossier ID (symbols only) returns 400 Bad Request", async () => {
      const obsSession = createMockSession({ role: "OBSERVER" });

      const res = await apiCall("/api/dossiers", {
        method: "POST",
        headers: { Authorization: sessionToAuthHeader(obsSession) },
        body: { dossier: { ...sampleTemplateDossier, id: "@#$%^&*()++==??" } },
      });

      assert.equal(res.status, 400, "Symbol-only ID must return 400 Bad Request");
    });

    test("S2.08: Injection Bypass Elimination: Pre-populated supervisorSignOffs array is purged to empty array", async () => {
      const obsSession = createMockSession({ role: "OBSERVER" });
      const supSession = createMockSession({ role: "SUPERVISOR", userId: "SUP-YIAGA-104" });

      const injectId = `ZE-INJECT-BYPASS-${Date.now()}`;
      const payload = JSON.parse(JSON.stringify(sampleTemplateDossier));
      payload.id = injectId;
      payload.zkLocation.anonymousNullifier = `nullifier-inject-${Date.now()}`;

      // Malicious attempt to pre-fill 2 fake supervisor sign-offs
      payload.supervisorSignOffs = [
        { supervisorId: "SUP-FAKE-1", supervisorName: "Fake Supervisor 1" },
        { supervisorId: "SUP-FAKE-2", supervisorName: "Fake Supervisor 2" },
      ];
      payload.hitlStatus = "PUBLISHED_TO_OBSERVATORY";

      const res = await apiCall("/api/dossiers", {
        method: "POST",
        headers: { Authorization: sessionToAuthHeader(obsSession) },
        body: { dossier: payload },
      });

      assert.equal(res.status, 200);
      assert.deepEqual(
        res.body.dossier.supervisorSignOffs,
        [],
        "Incoming supervisorSignOffs must be purged to empty array"
      );
      assert.equal(
        res.body.dossier.hitlStatus,
        "PENDING_SUPERVISOR_REVIEW",
        "hitlStatus must be reset to PENDING_SUPERVISOR_REVIEW"
      );
    });

    test("S2.09: Duplicate supervisor sign-off collision: Same supervisor ID signing twice returns 409 Conflict", async () => {
      const targetId = `ZE-COLLISION-SUP-DUP-${Date.now()}`;
      const merkleRoot = await createFreshDossier(targetId);
      const supSession = createMockSession({ role: "SUPERVISOR", userId: "SUP-YIAGA-104" });

      const { signOff } = await createCryptographicSupervisorSignOff({
        supervisorId: "SUP-YIAGA-104",
        dossierId: targetId,
        merkleRoot,
      });

      // First sign-off succeeds -> 200
      const firstRes = await apiCall("/api/signoff", {
        method: "POST",
        headers: { Authorization: sessionToAuthHeader(supSession) },
        body: {
          dossierId: targetId,
          signOff,
        },
      });
      assert.equal(firstRes.status, 200);

      // Second sign-off by same supervisor ID fails -> 409
      const secondRes = await apiCall("/api/signoff", {
        method: "POST",
        headers: { Authorization: sessionToAuthHeader(supSession) },
        body: {
          dossierId: targetId,
          signOff,
        },
      });

      assert.equal(secondRes.status, 409, "Duplicate supervisor signing must return 409 Conflict");
      assert.ok(
        secondRes.body?.error?.toLowerCase().includes("duplicate"),
        "Error message must specify duplicate supervisor sign-off"
      );
    });

    test("S2.10: Duplicate public key collision: Spoofed supervisor ID using same public key returns 409 Conflict", async () => {
      const targetId = `ZE-COLLISION-KEY-DUP-${Date.now()}`;
      const merkleRoot = await createFreshDossier(targetId);
      const supSession = createMockSession({ role: "SUPERVISOR", userId: "SUP-YIAGA-104" });

      const { signOff: sup1SignOff } = await createCryptographicSupervisorSignOff({
        supervisorId: "SUP-YIAGA-104",
        dossierId: targetId,
        merkleRoot,
      });

      // Supervisor 1 signs first -> 200
      const firstRes = await apiCall("/api/signoff", {
        method: "POST",
        headers: { Authorization: sessionToAuthHeader(supSession) },
        body: {
          dossierId: targetId,
          signOff: sup1SignOff,
        },
      });
      assert.equal(firstRes.status, 200);

      // Spoofed supervisor trying to sign with same public key
      const spoofedSignOff = {
        supervisorId: "SUP-SPOOFED-DIFFERENT-ID-999",
        supervisorName: "Attacker Spoof",
        organization: "Malicious CSO",
        signedAtIso: new Date().toISOString(),
        notes: "Trying to bypass with same public key",
        publicKeyJwk: sup1SignOff.publicKeyJwk,
        signatureHex: sup1SignOff.signatureHex,
        canonicalPayload: sup1SignOff.canonicalPayload,
      };

      const secondRes = await apiCall("/api/signoff", {
        method: "POST",
        headers: { Authorization: sessionToAuthHeader(supSession) },
        body: {
          dossierId: targetId,
          signOff: spoofedSignOff,
        },
      });

      assert.equal(secondRes.status, 409, "Duplicate public key must be detected and return 409 Conflict");
      assert.ok(
        secondRes.body?.error?.toLowerCase().includes("duplicate"),
        "Error message must indicate duplicate supervisor"
      );
    });
  });

  // =========================================================================
  // SECTION 3: Live API Role-Based Access Control (RBAC) & Endpoint Gating
  // =========================================================================
  describe("Section 3: Live API Role-Based Access Control (RBAC) & Endpoint Gating", () => {
    test("S3.01: GET /api/dossiers without authentication returns 401 Unauthorized", async () => {
      const res = await apiCall("/api/dossiers");
      assert.equal(res.status, 401);
      assert.ok(res.body?.error?.includes("Unauthenticated") || res.body?.error?.includes("token"));
    });

    test("S3.02: GET /api/dossiers with OBSERVER role returns 403 Forbidden", async () => {
      const obsSession = createMockSession({ role: "OBSERVER" });
      const res = await apiCall("/api/dossiers", {
        headers: { Authorization: sessionToAuthHeader(obsSession) },
      });
      assert.equal(res.status, 403);
      assert.ok(res.body?.error?.includes("Forbidden") || res.body?.error?.includes("OBSERVER"));
    });

    test("S3.03: GET /api/dossiers with AUDITOR role returns 200 OK", async () => {
      const auditorSession = createMockSession({ role: "AUDITOR", userId: "AUDITOR-EU-401" });
      const res = await apiCall("/api/dossiers", {
        headers: { Authorization: sessionToAuthHeader(auditorSession) },
      });
      assert.equal(res.status, 200);
      assert.ok(Array.isArray(res.body?.dossiers));
    });

    test("S3.04: GET /api/dossiers with SUPERVISOR role returns 200 OK", async () => {
      const supSession = createMockSession({ role: "SUPERVISOR", userId: "SUP-YIAGA-104" });
      const res = await apiCall("/api/dossiers", {
        headers: { Authorization: sessionToAuthHeader(supSession) },
      });
      assert.equal(res.status, 200);
      assert.ok(Array.isArray(res.body?.dossiers));
    });

    test("S3.05: GET /api/dossiers with ADMIN role returns 200 OK", async () => {
      const adminSession = createMockSession({ role: "ADMIN", userId: "ADMIN-SYS-001" });
      const res = await apiCall("/api/dossiers", {
        headers: { Authorization: sessionToAuthHeader(adminSession) },
      });
      assert.equal(res.status, 200);
      assert.ok(Array.isArray(res.body?.dossiers));
    });

    test("S3.06: POST /api/dossiers without authentication returns 401 Unauthorized", async () => {
      const res = await apiCall("/api/dossiers", {
        method: "POST",
        body: { dossier: sampleTemplateDossier },
      });
      assert.equal(res.status, 401);
    });

    test("S3.07: POST /api/dossiers with AUDITOR role returns 403 Forbidden", async () => {
      const auditorSession = createMockSession({ role: "AUDITOR" });
      const res = await apiCall("/api/dossiers", {
        method: "POST",
        headers: { Authorization: sessionToAuthHeader(auditorSession) },
        body: { dossier: sampleTemplateDossier },
      });
      assert.equal(res.status, 403, "Auditor role must not have permission to submit dossiers");
    });

    test("S3.08: POST /api/signoff without authentication returns 401 Unauthorized", async () => {
      const res = await apiCall("/api/signoff", {
        method: "POST",
        body: { dossierId: "some-id", signOff: { supervisorId: "SUP-1" } },
      });
      assert.equal(res.status, 401);
    });

    test("S3.09: POST /api/signoff with OBSERVER role returns 403 Forbidden", async () => {
      const obsSession = createMockSession({ role: "OBSERVER" });
      const res = await apiCall("/api/signoff", {
        method: "POST",
        headers: { Authorization: sessionToAuthHeader(obsSession) },
        body: { dossierId: "some-id", signOff: { supervisorId: "obs-1" } },
      });
      assert.equal(res.status, 403, "Field Observer cannot execute supervisor sign-offs");
    });

    test("S3.10: POST /api/signoff with AUDITOR role returns 403 Forbidden", async () => {
      const auditorSession = createMockSession({ role: "AUDITOR" });
      const res = await apiCall("/api/signoff", {
        method: "POST",
        headers: { Authorization: sessionToAuthHeader(auditorSession) },
        body: { dossierId: "some-id", signOff: { supervisorId: "aud-1" } },
      });
      assert.equal(res.status, 403, "Forensic Auditor is read-only and cannot execute sign-offs");
    });

    test("S3.11: Custom header 'x-zeroeye-auth-token' is supported as alternative transport", async () => {
      const supSession = createMockSession({ role: "SUPERVISOR", userId: "SUP-YIAGA-104" });
      const res = await apiCall("/api/dossiers", {
        headers: { "x-zeroeye-auth-token": supSession.token },
      });
      assert.equal(res.status, 200, "Must authenticate via x-zeroeye-auth-token");
      assert.ok(Array.isArray(res.body?.dossiers));
    });

    test("S3.12: Malformed token payload fails authentication with 401", async () => {
      const res = await apiCall("/api/dossiers", {
        headers: { Authorization: "Bearer zeroeye_jwt_!!!NOT_BASE64_CORRUPTED!!!" },
      });
      assert.equal(res.status, 401);
    });

    test("S3.13: Expired session token fails authentication with 401", async () => {
      const expiredSession = createMockSession({
        role: "SUPERVISOR",
        expiresInSeconds: -100, // expired 100 seconds ago
      });
      const res = await apiCall("/api/dossiers", {
        headers: { Authorization: sessionToAuthHeader(expiredSession) },
      });
      assert.equal(res.status, 401);
    });
  });

  // =========================================================================
  // SECTION 4: UI Workbench Auth Gating Behavior (Source & State Verification)
  // =========================================================================
  describe("Section 4: UI Workbench Auth Gating Behavior", () => {
    const src = getWorkbenchSource();

    test("S4.01: Situation Room triage ledger is gated behind authentication on UI", () => {
      // Must check !authSession or role
      assert.ok(
        src.includes("Situation Room Access Restricted"),
        "UI must render Access Restricted screen for unauthenticated Situation Room access"
      );
      assert.ok(
        src.includes("activeTab === \"triage\""),
        "UI must bind triage tab state"
      );
      assert.ok(
        src.includes("!authSession"),
        "UI must evaluate unauthenticated authSession state"
      );
    });

    test("S4.02: Forensic Verifier diagnostics workspace is gated behind authentication on UI", () => {
      assert.ok(
        src.includes("Forensic Verifier Access Restricted"),
        "UI must render Access Restricted screen for unauthenticated Verifier access"
      );
      assert.ok(
        src.includes("activeTab === \"verifier\""),
        "UI must bind verifier tab state"
      );
    });

    test("S4.03: Observer role accessing Situation Room displays 403 Forbidden alert screen", () => {
      assert.ok(
        src.includes("authSession.role === \"OBSERVER\""),
        "UI must specifically branch on OBSERVER role for Situation Room"
      );
      assert.ok(
        src.includes("Access Forbidden (403): Observer Role Restricted"),
        "UI must display explicit 403 Forbidden alert screen to Field Observers"
      );
      assert.ok(
        src.replace(/\s+/g, " ").includes("Field observers do not have authorization to view the Situation Room"),
        "UI must explain observer restrictions clearly"
      );
    });

    test("S4.04: Plaintext editable supervisor textboxes are replaced with bound session attributes", () => {
      // Must NOT allow arbitrary user typing of supervisor name or org
      const hasArbitrarySupervisorNameInput =
        src.includes('placeholder="Enter accredited supervisor name"') &&
        !src.includes("disabled") &&
        !src.includes("readOnly");
      assert.equal(
        hasArbitrarySupervisorNameInput,
        false,
        "Supervisor name input must not be an unauthenticated editable field"
      );
      assert.ok(
        src.includes("value={authSession.name}") || src.includes("authSession.name"),
        "Supervisor name must be bound directly to authenticated session"
      );
      assert.ok(
        src.includes("value={authSession.organization}") || src.includes("authSession.organization"),
        "Supervisor organization must be bound directly to authenticated session"
      );
    });

    test("S4.05: Supervisor sign-off form displays bound ECDSA P-256 key indicator", () => {
      assert.ok(
        src.includes("ECDSA P-256 Key Bound"),
        "UI must render visual confirmation of bound ECDSA P-256 key for accredited supervisor"
      );
    });

    test("S4.06: UI prevents re-signing: Displays warning when current supervisor already signed", () => {
      assert.ok(
        src.includes("have already cryptographically signed this dossier"),
        "UI must render dedicated banner when authenticated supervisor has already signed"
      );
      assert.ok(
        src.includes("A distinct second supervisor must sign to publish"),
        "UI must instruct that a distinct second supervisor is required"
      );
    });

    test("S4.07: Role switcher allows switching between accredited identities and guest", () => {
      assert.ok(
        src.includes("handleSwitchRole"),
        "Workbench must implement role switcher handler"
      );
      assert.ok(
        src.includes("SUP-YIAGA-104"),
        "Role switcher must include accredited Supervisor 1 (Dr. Amina Bello)"
      );
      assert.ok(
        src.includes("SUP-SITROOM-209"),
        "Role switcher must include accredited Supervisor 2 (Barr. Chidi Nwosu)"
      );
      assert.ok(
        src.includes("AUDITOR-EU-401"),
        "Role switcher must include accredited Auditor (Elena Vance)"
      );
    });
  });

  // =========================================================================
  // SECTION 5: Dual-Supervisor HITL Cryptographic Workflow End-to-End
  // =========================================================================
  describe("Section 5: Dual-Supervisor HITL Cryptographic Workflow End-to-End", () => {
    let hitlDossierId = `ZE-HITL-E2E-${Date.now()}`;
    let hitlMerkleRoot = "";

    before(async () => {
      const obsSession = createMockSession({ role: "OBSERVER" });
      const payload = JSON.parse(JSON.stringify(sampleTemplateDossier));
      payload.id = hitlDossierId;
      payload.zkLocation.anonymousNullifier = `nullifier-hitl-${Date.now()}`;
      hitlMerkleRoot = payload.merkleSeal.merkleRoot;

      const res = await apiCall("/api/dossiers", {
        method: "POST",
        headers: { Authorization: sessionToAuthHeader(obsSession) },
        body: { dossier: payload },
      });
      assert.equal(res.status, 200);
      assert.equal(res.body.dossier.hitlStatus, "PENDING_SUPERVISOR_REVIEW");
      assert.equal(res.body.dossier.supervisorSignOffs.length, 0);
    });

    test("S5.01: Supervisor 1 signs cryptographically -> Advances to SUPERVISOR_1_SIGNED", async () => {
      const sup1Session = createMockSession({ role: "SUPERVISOR", userId: "SUP-YIAGA-104" });
      const { signOff } = await createCryptographicSupervisorSignOff({
        supervisorId: "SUP-YIAGA-104",
        supervisorName: "Dr. Amina Bello",
        organization: "Yiaga Africa",
        dossierId: hitlDossierId,
        merkleRoot: hitlMerkleRoot,
        notes: "Supervisor 1 audit completed; BVAS collation tallies confirmed.",
      });

      const res = await apiCall("/api/signoff", {
        method: "POST",
        headers: { Authorization: sessionToAuthHeader(sup1Session) },
        body: {
          dossierId: hitlDossierId,
          signOff,
        },
      });

      assert.equal(res.status, 200);
      assert.equal(res.body.dossier.hitlStatus, "SUPERVISOR_1_SIGNED");
      assert.equal(res.body.dossier.supervisorSignOffs.length, 1);
      assert.equal(res.body.dossier.supervisorSignOffs[0].supervisorId, "SUP-YIAGA-104");
    });

    test("S5.02: Supervisor 1 attempting to sign again is rejected with 409 Conflict", async () => {
      const sup1Session = createMockSession({ role: "SUPERVISOR", userId: "SUP-YIAGA-104" });
      const { signOff } = await createCryptographicSupervisorSignOff({
        supervisorId: "SUP-YIAGA-104",
        dossierId: hitlDossierId,
        merkleRoot: hitlMerkleRoot,
      });

      const res = await apiCall("/api/signoff", {
        method: "POST",
        headers: { Authorization: sessionToAuthHeader(sup1Session) },
        body: {
          dossierId: hitlDossierId,
          signOff,
        },
      });

      assert.equal(res.status, 409, "Must return 409 Conflict on duplicate supervisor sign-off");
    });

    test("S5.03: Distinct Supervisor 2 signs cryptographically -> Advances to PUBLISHED_TO_OBSERVATORY", async () => {
      const sup2Session = createMockSession({ role: "SUPERVISOR", userId: "SUP-SITROOM-209" });
      const { signOff } = await createCryptographicSupervisorSignOff({
        supervisorId: "SUP-SITROOM-209",
        supervisorName: "Barr. Chidi Nwosu",
        organization: "CSO Situation Room",
        dossierId: hitlDossierId,
        merkleRoot: hitlMerkleRoot,
        notes: "Supervisor 2 dual-signoff verified; Form EC8A cryptographic seal verified.",
      });

      const res = await apiCall("/api/signoff", {
        method: "POST",
        headers: { Authorization: sessionToAuthHeader(sup2Session) },
        body: {
          dossierId: hitlDossierId,
          signOff,
        },
      });

      assert.equal(res.status, 200);
      assert.equal(
        res.body.dossier.hitlStatus,
        "PUBLISHED_TO_OBSERVATORY",
        "Dual supervisor threshold must advance status to PUBLISHED_TO_OBSERVATORY"
      );
      assert.equal(res.body.dossier.supervisorSignOffs.length, 2);
    });

    test("S5.04: Final dossier record contains two distinct cryptographically valid ECDSA P-256 signatures", async () => {
      const auditorSession = createMockSession({ role: "AUDITOR", userId: "AUDITOR-EU-401" });
      const res = await apiCall("/api/dossiers", {
        headers: { Authorization: sessionToAuthHeader(auditorSession) },
      });

      const dossier = res.body.dossiers.find((d) => d.id === hitlDossierId);
      assert.ok(dossier, "Dossier must exist in Situation Room store");
      assert.equal(dossier.hitlStatus, "PUBLISHED_TO_OBSERVATORY");
      assert.equal(dossier.supervisorSignOffs.length, 2);

      const [s1, s2] = dossier.supervisorSignOffs;
      assert.notEqual(s1.supervisorId, s2.supervisorId, "Supervisors must have distinct IDs");
      assert.notEqual(s1.publicKeyJwk.x, s2.publicKeyJwk.x, "Supervisors must have distinct P-256 public keys");

      // Verify signature 1 cryptographically
      const isSig1Valid = await verifyEcdsaSignature(
        s1.publicKeyJwk,
        s1.signatureHex,
        s1.canonicalPayload
      );
      assert.equal(isSig1Valid, true, "Supervisor 1 signature must verify cryptographically");

      // Verify signature 2 cryptographically
      const isSig2Valid = await verifyEcdsaSignature(
        s2.publicKeyJwk,
        s2.signatureHex,
        s2.canonicalPayload
      );
      assert.equal(isSig2Valid, true, "Supervisor 2 signature must verify cryptographically");
    });
  });
});
