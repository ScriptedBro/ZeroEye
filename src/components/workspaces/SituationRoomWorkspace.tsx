"use client";

import React, { useState } from "react";
import { ELECTORAL_ACT_TAXONOMY } from "@/lib/data/polling-units";
import {
  getOrCreateDeviceSigningKey,
  signWithDeviceCryptoKey,
} from "@/lib/crypto/device-keys";
import {
  getSupervisorCanonicalPayload,
  sessionToAuthHeader,
} from "@/lib/auth/client-auth";
import { CONFIDENCE_ABSTENTION_THRESHOLD } from "@/lib/ai/edge-vlm-pii";
import {
  AuthSession,
  SupervisorSignOff,
  ZeroEyeDossier,
} from "@/types/zeroeye";
import { Track5InsightsPanel } from "./Track5InsightsPanel";
import {
  Activity,
  BarChart3,
  Check,
  Layers,
  Radio,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Zap,
} from "lucide-react";

const timeFormatter = new Intl.DateTimeFormat("en-NG", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

const dateTimeFormatter = new Intl.DateTimeFormat("en-NG", {
  dateStyle: "medium",
  timeStyle: "short",
});

const numberFormatter = new Intl.NumberFormat("en-NG");

interface SituationRoomWorkspaceProps {
  authSession: AuthSession | null;
  dossiers: ZeroEyeDossier[];
  selectedDossierId: string | null;
  onSelectDossier: (id: string) => void;
  onLoginSuccess: (session: AuthSession) => void;
  onSignOut: () => void;
  onRefreshDossiers: () => Promise<void>;
  onInspectLeaves: (dossier: ZeroEyeDossier) => void;
  onAuditInVerifier: (dossier: ZeroEyeDossier) => void;
}

export function SituationRoomWorkspace({
  authSession,
  dossiers,
  selectedDossierId,
  onSelectDossier,
  onLoginSuccess,
  onSignOut,
  onRefreshDossiers,
  onInspectLeaves,
  onAuditInVerifier,
}: SituationRoomWorkspaceProps) {
  const [subView, setSubView] = useState<"ledger" | "insights">("ledger");
  const [staffCredentialId, setStaffCredentialId] = useState<string>("");
  const [staffPasscode, setStaffPasscode] = useState<string>("");
  const [staffLoginError, setStaffLoginError] = useState<string | null>(null);
  const [isLoggingInStaff, setIsLoggingInStaff] = useState<boolean>(false);

  const [searchQuery, setSearchQuery] = useState<string>("");
  const [categoryFilter, setCategoryFilter] = useState<string>("ALL");
  const [triageStatusFilter, setTriageStatusFilter] = useState<
    "ALL" | "NEEDS_REVIEW" | "AWAITING_SIGNOFF" | "PUBLISHED"
  >("ALL");

  const [supNotes, setSupNotes] = useState<string>("");
  const [supError, setSupError] = useState<string | null>(null);

  const handleStaffLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setStaffLoginError(null);
    const credId = staffCredentialId.trim();
    if (!credId || !staffPasscode) {
      setStaffLoginError("Enter your accredited Credential ID and passcode.");
      return;
    }
    setIsLoggingInStaff(true);
    try {
      // Generate/load non-extractable WebCrypto ECDSA P-256 keypair bound to this staff ID
      const deviceKey = await getOrCreateDeviceSigningKey(
        `supervisor_ecdsa_${credId.toUpperCase()}`
      );
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          credentialId: credId,
          passcode: staffPasscode,
          publicKeyJwk: deviceKey.publicKeyJwk,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStaffLoginError(data.error || "Authentication failed.");
        return;
      }
      setStaffPasscode("");
      onLoginSuccess(data.session as AuthSession);
    } catch {
      setStaffLoginError("Unable to reach authentication service.");
    } finally {
      setIsLoggingInStaff(false);
    }
  };

  if (!authSession || authSession.role === "OBSERVER") {
    return (
      <div className="mx-auto my-8 max-w-md rounded-xl border border-[#DCE3EE] bg-white p-6 shadow-sm sm:p-8">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#EFF6FF] text-[#1E40AF]">
          <Shield className="h-6 w-6" aria-hidden="true" />
        </div>
        <h2 className="mt-4 text-center text-base font-bold text-[#0F172A]">
          Situation Room Staff Sign-In
        </h2>
        <p className="mt-1.5 text-center text-xs leading-relaxed text-[#526077]">
          Restricted to accredited CSO supervisors, independent auditors, and
          system administrators. Sessions use server-signed HMAC-SHA256 tokens
          and non-extractable device ECDSA keys.
        </p>

        {authSession?.role === "OBSERVER" && (
          <div className="mt-4 rounded-md border border-[#FCD34D] bg-[#FFFBEB] p-3 text-xs text-[#9A4B06]">
            <strong>Access Forbidden (403):</strong> Your current Field Observer
            session ({authSession.name}) cannot access Situation Room
            operations.
          </div>
        )}

        <form onSubmit={handleStaffLogin} method="POST" className="mt-5 space-y-3">
          <div>
            <label
              htmlFor="staff-credential-id"
              className="mb-1 block text-xs font-semibold text-[#0F172A]"
            >
              Staff Credential ID
            </label>
            <input
              id="staff-credential-id"
              name="credentialId"
              type="text"
              autoComplete="username"
              value={staffCredentialId}
              onChange={(e) => setStaffCredentialId(e.target.value)}
              placeholder="e.g. SUP-YIAGA-104 or SUP-SITROOM-209"
              className="tabular-mono min-h-11 w-full rounded-md border border-[#8A99AD] bg-white px-3 py-2 text-xs text-[#0F172A] placeholder-[#526077]"
            />
          </div>
          <div>
            <label
              htmlFor="staff-passcode"
              className="mb-1 block text-xs font-semibold text-[#0F172A]"
            >
              Access Passcode
            </label>
            <input
              id="staff-passcode"
              name="passcode"
              type="password"
              autoComplete="current-password"
              value={staffPasscode}
              onChange={(e) => setStaffPasscode(e.target.value)}
              placeholder="Enter staff passcode"
              className="min-h-11 w-full rounded-md border border-[#8A99AD] bg-white px-3 py-2 text-xs text-[#0F172A] placeholder-[#526077]"
            />
          </div>

          {staffLoginError && (
            <p
              role="alert"
              className="rounded-md border border-[#FCA5A5] bg-[#FEF2F2] px-3 py-2 text-xs font-medium text-[#B91C1C]"
            >
              {staffLoginError}
            </p>
          )}

          <button
            type="submit"
            disabled={isLoggingInStaff}
            className="min-h-11 w-full rounded-md bg-[#1E40AF] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#1E3A8A] disabled:opacity-50"
          >
            {isLoggingInStaff ? "Verifying Credentials…" : "Sign In"}
          </button>
        </form>

        {/* One-Click Hackathon Demo Quick-Fill (Still runs real /api/auth/login + WebCrypto ECDSA key registration) */}
        <div className="mt-5 rounded-lg border border-[#DCE3EE] bg-[#F5F7FA] p-3.5">
          <div className="text-xs font-semibold text-[#0F172A]">
            Hackathon Evaluation Quick-Fill (Demo Credentials)
          </div>
          <p className="mt-0.5 text-xs text-[#526077]">
            Pre-fills accredited demo staff credentials for testing the 2-of-2
            supervisor workflow. Override passcodes via environment variables in
            hosted deployments.
          </p>
          <div className="mt-2.5 grid gap-2">
            <button
              type="button"
              onClick={() => {
                setStaffCredentialId("SUP-YIAGA-104");
                setStaffPasscode("ZeroEye-Sup1-2026!");
                setStaffLoginError(null);
              }}
              className="min-h-11 rounded-md border border-[#8A99AD] bg-white px-3 py-2 text-left text-xs font-semibold text-[#0F172A] hover:bg-[#EDF1F7]"
            >
              Fill Supervisor 1 — Dr. Amina Bello (Yiaga Africa)
            </button>
            <button
              type="button"
              onClick={() => {
                setStaffCredentialId("SUP-SITROOM-209");
                setStaffPasscode("ZeroEye-Sup2-2026!");
                setStaffLoginError(null);
              }}
              className="min-h-11 rounded-md border border-[#8A99AD] bg-white px-3 py-2 text-left text-xs font-semibold text-[#0F172A] hover:bg-[#EDF1F7]"
            >
              Fill Supervisor 2 — Barr. Chidi Nwosu (CSO Situation Room)
            </button>
            <button
              type="button"
              onClick={() => {
                setStaffCredentialId("AUDITOR-EU-401");
                setStaffPasscode("ZeroEye-Audit-2026!");
                setStaffLoginError(null);
              }}
              className="min-h-11 rounded-md border border-[#8A99AD] bg-white px-3 py-2 text-left text-xs font-semibold text-[#0F172A] hover:bg-[#EDF1F7]"
            >
              Fill Independent Auditor — Elena Vance (Read-Only)
            </button>
          </div>
        </div>
      </div>
    );
  }

  const selectedDossier =
    dossiers.find((d) => d.id === selectedDossierId) ?? dossiers[0] ?? null;

  const isDossierNeedsReview = (d: ZeroEyeDossier) =>
    Boolean(
      d.edgeAiTriage?.requiresManualReview ||
        d.edgeAiTriage?.lowConfidenceFallback ||
        (d.edgeAiTriage?.opticalConfidence ?? d.edgeAiTriage?.confidence ?? 1) <
          CONFIDENCE_ABSTENTION_THRESHOLD
    );

  const filteredDossiers = dossiers.filter((d) => {
    const category = d.edgeAiTriage?.incident_category ?? "EC8A_Posted_Clean";
    const transcript =
      d.edgeAiTriage?.voice_transcript ?? d.edgeAiTriage?.voiceTranscript ?? "";
    const matchesCat = categoryFilter === "ALL" || category === categoryFilter;
    const matchesStatus =
      triageStatusFilter === "ALL" ||
      (triageStatusFilter === "NEEDS_REVIEW" && isDossierNeedsReview(d)) ||
      (triageStatusFilter === "AWAITING_SIGNOFF" &&
        d.supervisorSignOffs.length < 2) ||
      (triageStatusFilter === "PUBLISHED" && d.supervisorSignOffs.length >= 2);
    const matchesSearch =
      !searchQuery.trim() ||
      (d.id ?? "").toLowerCase().includes(searchQuery.toLowerCase()) ||
      (d.pollingUnit?.code ?? "")
        .toLowerCase()
        .includes(searchQuery.toLowerCase()) ||
      (d.pollingUnit?.name ?? "")
        .toLowerCase()
        .includes(searchQuery.toLowerCase()) ||
      transcript.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCat && matchesStatus && matchesSearch;
  });

  const needsReviewCount = dossiers.filter(isDossierNeedsReview).length;
  const awaitingSignOffCount = dossiers.filter(
    (d) => d.supervisorSignOffs.length < 2
  ).length;
  const verifiedCount = dossiers.filter(
    (d) => d.verification?.overallStatus === "CRYPTOGRAPHICALLY_VERIFIED"
  ).length;
  const dualSignedCount = dossiers.filter(
    (d) => d.supervisorSignOffs.length >= 2
  ).length;
  const anchoredCount = dossiers.filter(
    (d) => d.verification?.smsAnchorMatched
  ).length;
  const meanVerifyMs =
    dossiers.length > 0
      ? (
          dossiers.reduce(
            (acc, d) => acc + (d.verification?.zkVerifyTimeMs ?? 9.4),
            0
          ) / dossiers.length
        ).toFixed(1)
      : "—";

  const handleSupervisorSignOffSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDossier) return;
    if (authSession.role !== "SUPERVISOR") {
      setSupError("Only accredited SUPERVISOR sessions can cryptographically sign off.");
      return;
    }
    const supervisorId = authSession.userId;
    if (selectedDossier.supervisorSignOffs.some((s) => s.supervisorId === supervisorId)) {
      setSupError(
        `Supervisor ${authSession.name} has already signed this dossier. A distinct second supervisor is required.`
      );
      return;
    }

    setSupError(null);
    try {
      const deviceKey = await getOrCreateDeviceSigningKey(
        `supervisor_ecdsa_${supervisorId.toUpperCase()}`
      );
      const signedAtIso = new Date().toISOString();
      const notes =
        supNotes.trim() ||
        "Verified Groth16 Polling Unit proof and SHA-256 Merkle seal.";
      const canonicalPayload = getSupervisorCanonicalPayload(
        selectedDossier.id,
        selectedDossier.merkleSeal.merkleRoot,
        supervisorId,
        signedAtIso
      );
      const signatureHex = await signWithDeviceCryptoKey(
        deviceKey.privateKey,
        canonicalPayload
      );

      const signOff: SupervisorSignOff = {
        supervisorId,
        supervisorName: authSession.name,
        organization: authSession.organization,
        signedAtIso,
        notes,
        publicKeyJwk: deviceKey.publicKeyJwk,
        signatureHex,
        canonicalPayload,
      };

      const res = await fetch("/api/signoff", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: sessionToAuthHeader(authSession),
        },
        body: JSON.stringify({ dossierId: selectedDossier.id, signOff }),
      });

      if (res.ok) {
        setSupNotes("");
        setSupError(null);
        await onRefreshDossiers();
      } else {
        const errData = await res.json().catch(() => ({}));
        setSupError(errData.error || "Sign-off failed.");
      }
    } catch (err) {
      setSupError(err instanceof Error ? err.message : "Cryptographic signing failed.");
    }
  };

  return (
    <div className="space-y-4">
      {/* Situation Room Sub-Navigation: Live Ledger vs Track 5 Analytics */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-lg border border-[#DCE3EE] bg-white p-1">
          <button
            type="button"
            onClick={() => setSubView("ledger")}
            className={`flex min-h-11 items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors ${
              subView === "ledger"
                ? "bg-[#1E40AF] text-white"
                : "text-[#334155] hover:bg-[#F5F7FA]"
            }`}
          >
            <Layers className="h-4 w-4" aria-hidden="true" />
            <span>Severity-Ranked Triage Ledger ({dossiers.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubView("insights")}
            className={`flex min-h-11 items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors ${
              subView === "insights"
                ? "bg-[#1E40AF] text-white"
                : "text-[#334155] hover:bg-[#F5F7FA]"
            }`}
          >
            <BarChart3 className="h-4 w-4" aria-hidden="true" />
            <span>Track 5 Logistics &amp; Accessibility Insights</span>
          </button>
        </div>
      </div>

      {subView === "insights" ? (
        <Track5InsightsPanel />
      ) : (
        <>
          {/* Top 4-Card Telemetry Strip */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-[#DCE3EE] bg-white p-3.5 shadow-2xs">
              <div className="flex items-center justify-between text-xs font-medium text-[#526077]">
                <span>Verified Field Dossiers</span>
                <ShieldCheck className="h-4 w-4 text-[#0F6E4B]" aria-hidden="true" />
              </div>
              <div className="tabular-mono mt-1.5 text-2xl font-bold text-[#0F172A]">
                {numberFormatter.format(verifiedCount)}{" "}
                <span className="text-xs font-normal text-[#526077]">
                  / {numberFormatter.format(dossiers.length)}
                </span>
              </div>
              <div className="mt-1 text-[11px] font-medium text-[#0F6E4B]">
                Registered Device ECDSA P-256
              </div>
            </div>

            <div className="rounded-lg border border-[#DCE3EE] bg-white p-3.5 shadow-2xs">
              <div className="flex items-center justify-between text-xs font-medium text-[#526077]">
                <span>Groth16 Geofence Proofs</span>
                <Zap className="h-4 w-4 text-[#1E40AF]" aria-hidden="true" />
              </div>
              <div className="tabular-mono mt-1.5 text-2xl font-bold text-[#0F172A]">
                {meanVerifyMs}{" "}
                <span className="text-xs font-normal text-[#526077]">ms avg</span>
              </div>
              <div className="mt-1 text-[11px] font-medium text-[#334155]">
                Poseidon(4) + PU Bounds Checked
              </div>
            </div>

            <div className="rounded-lg border border-[#DCE3EE] bg-white p-3.5 shadow-2xs">
              <div className="flex items-center justify-between text-xs font-medium text-[#526077]">
                <span>Dual-Supervisor Gate</span>
                <Activity className="h-4 w-4 text-[#9A4B06]" aria-hidden="true" />
              </div>
              <div className="tabular-mono mt-1.5 text-2xl font-bold text-[#0F172A]">
                {numberFormatter.format(dualSignedCount)}{" "}
                <span className="text-xs font-normal text-[#526077]">Published</span>
              </div>
              <div className="mt-1 text-[11px] font-medium text-[#9A4B06]">
                {dossiers.length - dualSignedCount} awaiting 2nd CSO signature
              </div>
            </div>

            <div className="rounded-lg border border-[#DCE3EE] bg-white p-3.5 shadow-2xs">
              <div className="flex items-center justify-between text-xs font-medium text-[#526077]">
                <span>Matched SMS Anchors</span>
                <Radio className="h-4 w-4 text-[#1E40AF]" aria-hidden="true" />
              </div>
              <div className="tabular-mono mt-1.5 text-2xl font-bold text-[#0F172A]">
                {numberFormatter.format(anchoredCount)}{" "}
                <span className="text-xs font-normal text-[#526077]">
                  / {numberFormatter.format(dossiers.length)}
                </span>
              </div>
              <div className="mt-1 text-[11px] font-medium text-[#334155]">
                Pre-Registered Out-of-Band Locks
              </div>
            </div>
          </div>

          <div className="grid gap-5 lg:grid-cols-12">
            {/* Left 7 Columns: Severity-Ranked Ledger */}
            <section
              aria-labelledby="ledger-heading"
              className="flex flex-col gap-3 lg:col-span-7"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#DCE3EE] bg-white p-4 shadow-2xs">
                <div>
                  <h1
                    id="ledger-heading"
                    className="font-editorial text-lg font-semibold text-[#0F172A]"
                  >
                    Situation Room Triage Ledger
                  </h1>
                  <p className="text-xs text-[#526077]">
                    Sorted automatically by manual-review flags and ONNX
                    predicted severity (0–4).
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute top-3.5 left-2.5 h-3.5 w-3.5 text-[#526077]"
                      aria-hidden="true"
                    />
                    <label htmlFor="dossier-search" className="sr-only">
                      Search dossiers
                    </label>
                    <input
                      id="dossier-search"
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Filter PU code or note…"
                      className="min-h-11 rounded-md border border-[#8A99AD] bg-white py-2 pr-3 pl-8 text-xs text-[#0F172A] placeholder-[#526077]"
                    />
                  </div>
                  <div className="flex items-center gap-1.5">
                    <SlidersHorizontal
                      className="h-3.5 w-3.5 text-[#526077]"
                      aria-hidden="true"
                    />
                    <select
                      aria-label="Filter by Electoral Act classification"
                      value={categoryFilter}
                      onChange={(e) => setCategoryFilter(e.target.value)}
                      className="min-h-11 rounded-md border border-[#8A99AD] bg-white px-3 py-2 text-xs font-medium text-[#0F172A]"
                    >
                      <option value="ALL">All Classifications</option>
                      {Object.entries(ELECTORAL_ACT_TAXONOMY).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v.shortTitle}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { id: "ALL", label: "All Dossiers", count: dossiers.length },
                    {
                      id: "NEEDS_REVIEW",
                      label: "Needs Manual Review",
                      count: needsReviewCount,
                    },
                    {
                      id: "AWAITING_SIGNOFF",
                      label: "Awaiting 2nd Signature",
                      count: awaitingSignOffCount,
                    },
                    {
                      id: "PUBLISHED",
                      label: "Published (2/2)",
                      count: dualSignedCount,
                    },
                  ] as const
                ).map((pill) => {
                  const active = triageStatusFilter === pill.id;
                  return (
                    <button
                      key={pill.id}
                      type="button"
                      onClick={() => setTriageStatusFilter(pill.id)}
                      className={`flex min-h-11 items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors ${
                        active
                          ? "border-[#1E40AF] bg-[#1E40AF] text-white"
                          : "border-[#DCE3EE] bg-white text-[#334155] hover:bg-[#F5F7FA]"
                      }`}
                    >
                      <span>{pill.label}</span>
                      <span
                        className={`tabular-mono rounded px-1.5 py-0.5 text-[11px] ${
                          active
                            ? "bg-white/20 text-white"
                            : "bg-[#EDF1F7] text-[#0F172A]"
                        }`}
                      >
                        {numberFormatter.format(pill.count)}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="table-wrapper rounded-lg shadow-2xs">
                <table className="triage-table text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#DCE3EE] text-xs font-semibold whitespace-nowrap text-[#334155]">
                      <th className="px-3.5 py-3">Polling Unit</th>
                      <th className="px-3.5 py-3">ONNX Triage &amp; Severity</th>
                      <th className="px-3.5 py-3">Tamper Seal</th>
                      <th className="px-3.5 py-3">Supervisor Gate</th>
                      <th className="px-3.5 py-3">Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DCE3EE]">
                    {filteredDossiers.map((d) => {
                      const isSelected = selectedDossier?.id === d.id;
                      const verified =
                        d.verification?.overallStatus ===
                        "CRYPTOGRAPHICALLY_VERIFIED";
                      const isDemoGps =
                        d.verification?.overallStatus === "DEMO_UNVERIFIED_GPS";
                      const sev = d.edgeAiTriage?.predictedSeverity ?? 1.0;
                      return (
                        <tr
                          key={d.id}
                          onClick={() => onSelectDossier(d.id)}
                          tabIndex={0}
                          aria-selected={isSelected}
                          className={`cursor-pointer transition-colors ${
                            isSelected ? "bg-[#EFF6FF]" : "hover:bg-[#F5F7FA]"
                          }`}
                        >
                          <th className="px-3.5 py-3 font-semibold whitespace-nowrap text-[#0F172A]">
                            <div translate="no" className="tabular-mono text-xs">
                              {d.pollingUnit?.code}
                            </div>
                            <div className="mt-0.5 text-[11px] font-normal text-[#526077]">
                              {d.pollingUnit?.state}
                            </div>
                          </th>
                          <td className="px-3.5 py-3">
                            <div className="flex flex-wrap items-center gap-1.5 font-semibold text-[#0F172A]">
                              <span>
                                {ELECTORAL_ACT_TAXONOMY[
                                  d.edgeAiTriage?.incident_category ??
                                    "EC8A_Posted_Clean"
                                ]?.shortTitle}
                              </span>
                              <span
                                className={`tabular-mono rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                  sev >= 3.0
                                    ? "bg-[#FEF2F2] text-[#B91C1C]"
                                    : sev >= 2.0
                                    ? "bg-[#FFFBEB] text-[#9A4B06]"
                                    : "bg-[#ECFDF5] text-[#0F6E4B]"
                                }`}
                              >
                                Sev {sev.toFixed(1)}/4
                              </span>
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[11px] text-[#526077]">
                              <span>{d.edgeAiTriage?.voice_language}</span>
                              {d.edgeAiTriage?.executionTier && (
                                <span className="tabular-mono rounded bg-[#F1F5F9] px-1 py-0.5 text-[10px] text-[#475569]">
                                  {d.edgeAiTriage.executionTier}
                                </span>
                              )}
                              {isDossierNeedsReview(d) && (
                                <span className="rounded border border-[#FCA5A5] bg-[#FEF2F2] px-1 text-[10px] font-semibold text-[#DC2626]">
                                  Review Required
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-3.5 py-3 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                                verified
                                  ? "border-[#6EE7B7] bg-[#ECFDF5] text-[#0F6E4B]"
                                  : isDemoGps
                                  ? "border-[#FCD34D] bg-[#FFFBEB] text-[#9A4B06]"
                                  : "border-[#FCA5A5] bg-[#FEF2F2] text-[#B91C1C]"
                              }`}
                            >
                              {verified ? (
                                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                              ) : (
                                <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                              <span>
                                {verified
                                  ? "Intact"
                                  : isDemoGps
                                  ? "Demo GPS"
                                  : "Flagged"}
                              </span>
                            </span>
                          </td>
                          <td className="px-3.5 py-3 whitespace-nowrap">
                            <span
                              className={`tabular-mono inline-block rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                                d.supervisorSignOffs.length >= 2
                                  ? "border-[#6EE7B7] bg-[#ECFDF5] text-[#0F6E4B]"
                                  : "border-[#FCD34D] bg-[#FFFBEB] text-[#9A4B06]"
                              }`}
                            >
                              {d.supervisorSignOffs.length}/2 Signed
                            </span>
                          </td>
                          <td className="tabular-mono px-3.5 py-3 text-[11px] whitespace-nowrap text-[#526077]">
                            {timeFormatter.format(
                              new Date(d.merkleSeal.capturedAtIso)
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Right 5 Columns: Selected Dossier Inspector & Dual-Supervisor Sign-Off */}
            <aside
              aria-label="Selected Dossier Forensic Inspector"
              className="ledger-panel rounded-lg border border-[#DCE3EE] bg-white p-5 shadow-2xs lg:col-span-5"
            >
              {selectedDossier ? (
                <div className="space-y-4 text-xs">
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#DCE3EE] pb-3.5">
                    <div>
                      <h2
                        translate="no"
                        className="tabular-mono text-sm font-semibold text-[#0F172A]"
                      >
                        {selectedDossier.id}
                      </h2>
                      <p className="mt-0.5 text-xs text-[#526077]">
                        <span translate="no">{selectedDossier.pollingUnit.code}</span>{" "}
                        • {selectedDossier.pollingUnit.name}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onInspectLeaves(selectedDossier)}
                        className="min-h-11 rounded-md border border-[#8A99AD] bg-white px-3 py-2 text-xs font-semibold text-[#0F172A] hover:bg-[#EDF1F7]"
                      >
                        Inspect Leaves
                      </button>
                      <button
                        type="button"
                        onClick={() => onAuditInVerifier(selectedDossier)}
                        className="min-h-11 rounded-md border border-[#1E40AF] bg-[#EFF6FF] px-3 py-2 text-xs font-semibold text-[#1E40AF] hover:bg-[#DBEAFE]"
                      >
                        Audit in Verifier
                      </button>
                    </div>
                  </div>

                  {selectedDossier.merkleSeal?.redactedImageDataUrl && (
                    <div className="overflow-hidden rounded-md border border-[#DCE3EE] bg-[#11151C]">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={selectedDossier.merkleSeal.redactedImageDataUrl}
                        alt={`Redacted frame for ${selectedDossier.pollingUnit.code}`}
                        className="block aspect-video w-full object-contain"
                      />
                    </div>
                  )}

                  {/* Honest Provenance Badges */}
                  <div className="flex flex-wrap gap-1.5 text-[10px]">
                    <span className="tabular-mono rounded border border-[#DCE3EE] bg-[#F5F7FA] px-2 py-0.5 text-[#334155]">
                      GPS: {selectedDossier.gpsSource ?? "HARDWARE_GNSS"}
                    </span>
                    <span className="tabular-mono rounded border border-[#DCE3EE] bg-[#F5F7FA] px-2 py-0.5 text-[#334155]">
                      IMU: {selectedDossier.sensorLiveness?.telemetrySource ?? "HARDWARE_MEMS"}
                    </span>
                    <span className="tabular-mono rounded border border-[#DCE3EE] bg-[#F5F7FA] px-2 py-0.5 text-[#334155]">
                      PII: {selectedDossier.edgeAiTriage?.pii_redaction?.detectionBackend ?? "Manual_Only"}
                    </span>
                    <span
                      className={`tabular-mono rounded border px-2 py-0.5 font-semibold ${
                        selectedDossier.verification?.smsAnchorMatched
                          ? "border-[#6EE7B7] bg-[#ECFDF5] text-[#0F6E4B]"
                          : "border-[#FCD34D] bg-[#FFFBEB] text-[#9A4B06]"
                      }`}
                    >
                      SMS Anchor:{" "}
                      {selectedDossier.verification?.smsAnchorMatched
                        ? "Matched"
                        : "Unmatched"}
                    </span>
                  </div>

                  {/* ONNX Triage Output & Multilingual Transcript */}
                  <div className="rounded-md border border-[#DCE3EE] bg-[#F5F7FA] p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-[#334155]">
                      <span>{selectedDossier.edgeAiTriage?.electoral_act_section}</span>
                      <span className="tabular-mono">
                        Sev {(selectedDossier.edgeAiTriage?.predictedSeverity ?? 1).toFixed(1)}/4 •{" "}
                        {Math.round(
                          (selectedDossier.edgeAiTriage?.opticalConfidence ??
                            selectedDossier.edgeAiTriage?.confidence ??
                            0) * 100
                        )}
                        % conf
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#0F172A]">
                      “{selectedDossier.edgeAiTriage?.voice_transcript}”
                    </p>
                    {selectedDossier.edgeAiTriage?.english_translation &&
                      selectedDossier.edgeAiTriage.english_translation !==
                        selectedDossier.edgeAiTriage.voice_transcript && (
                        <div className="mt-2 rounded border border-[#E2E8F0] bg-white p-2">
                          <div className="text-[10px] font-semibold text-[#64748B]">
                            English Translation ({selectedDossier.edgeAiTriage.voice_language})
                          </div>
                          <p className="mt-0.5 text-xs italic text-[#1E293B]">
                            “{selectedDossier.edgeAiTriage.english_translation}”
                          </p>
                        </div>
                      )}
                  </div>

                  {/* Dual-Supervisor Gate */}
                  <div className="rounded-md border border-[#DCE3EE] bg-white p-3.5">
                    <div className="mb-2.5 flex items-center justify-between">
                      <h3 className="text-xs font-semibold text-[#0F172A]">
                        Accredited Supervisor Sign-Off Gate
                      </h3>
                      <span className="tabular-mono rounded border border-[#DCE3EE] bg-[#F5F7FA] px-2 py-0.5 text-[11px] font-semibold text-[#526077]">
                        {selectedDossier.supervisorSignOffs.length} of 2 Signed
                      </span>
                    </div>

                    {selectedDossier.supervisorSignOffs.length > 0 && (
                      <ul className="mb-3 space-y-1.5 border-b border-[#DCE3EE] pb-2.5">
                        {selectedDossier.supervisorSignOffs.map((s) => (
                          <li
                            key={s.supervisorId}
                            className="flex items-center justify-between text-xs"
                          >
                            <span className="font-medium text-[#0F172A]">
                              <Check
                                className="mr-1.5 inline h-3.5 w-3.5 text-[#0F6E4B]"
                                aria-hidden="true"
                              />
                              {s.supervisorName} ({s.organization})
                            </span>
                            <span className="tabular-mono text-[11px] text-[#526077]">
                              {dateTimeFormatter.format(new Date(s.signedAtIso))}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}

                    {selectedDossier.supervisorSignOffs.length < 2 ? (
                      authSession.role !== "SUPERVISOR" ? (
                        <div className="rounded-md border border-[#FCD34D] bg-[#FFFBEB] p-3 text-xs text-[#9A4B06]">
                          <p className="font-semibold">
                            Supervisor Role Required to Sign Off
                          </p>
                          <button
                            type="button"
                            onClick={onSignOut}
                            className="mt-2 min-h-11 rounded-md border border-[#8A99AD] bg-white px-3 py-1.5 text-xs font-semibold text-[#0F172A]"
                          >
                            Sign Out to Switch Account
                          </button>
                        </div>
                      ) : selectedDossier.supervisorSignOffs.some(
                          (s) => s.supervisorId === authSession.userId
                        ) ? (
                        <div className="rounded-md border border-[#FCD34D] bg-[#FFFBEB] p-2.5 text-xs text-[#9A4B06]">
                          You ({authSession.name}) have already signed. A
                          distinct second supervisor must co-sign to publish.
                        </div>
                      ) : (
                        <form
                          onSubmit={handleSupervisorSignOffSubmit}
                          method="POST"
                          className="space-y-2.5"
                        >
                          {supError && (
                            <p role="alert" className="text-xs font-medium text-[#B91C1C]">
                              {supError}
                            </p>
                          )}
                          <input
                            type="text"
                            value={supNotes}
                            onChange={(e) => setSupNotes(e.target.value)}
                            placeholder="Review endorsement note…"
                            className="min-h-11 w-full rounded-md border border-[#8A99AD] bg-white px-3 py-2 text-xs text-[#0F172A]"
                          />
                          <button
                            type="submit"
                            className="min-h-11 w-full rounded-md bg-[#1E40AF] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#1E3A8A]"
                          >
                            Sign with Device ECDSA Key (
                            {selectedDossier.supervisorSignOffs.length + 1} of 2)
                          </button>
                        </form>
                      )
                    ) : (
                      <div className="flex items-center gap-2 rounded-md border border-[#6EE7B7] bg-[#ECFDF5] px-3 py-2 text-xs font-semibold text-[#0F6E4B]">
                        <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>Dual supervisor threshold met. Published.</span>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex h-64 items-center justify-center text-xs text-[#526077]">
                  Select a dossier from the ledger to inspect.
                </div>
              )}
            </aside>
          </div>
        </>
      )}
    </div>
  );
}
