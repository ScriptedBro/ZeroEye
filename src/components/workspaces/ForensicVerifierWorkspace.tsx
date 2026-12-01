"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ZeroEyeDossier } from "@/types/zeroeye";
import {
  sha256Hex,
  verifyDossierLeafPreimages,
  verifyMerkleSealIntegrity,
} from "@/lib/crypto/merkle-seal";
import { verifyZkLocationProof } from "@/lib/zk/zk-prover";
import {
  FileCheck2,
  FolderUp,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";

const dateTimeFormatter = new Intl.DateTimeFormat("en-NG", {
  dateStyle: "medium",
  timeStyle: "short",
});

export interface VerifierResultState {
  checkedAt: string;
  zkValid: boolean;
  zkPollingUnitBound: boolean;
  zkTimeMs: number;
  merkleValid: boolean;
  ecdsaValid: boolean;
  leafPreimagesValid: boolean;
  recomputedRoot: string;
  claimedRoot: string;
  nullifier: string;
  overallPass: boolean;
  reason?: string;
}

interface ForensicVerifierWorkspaceProps {
  initialJson: string;
  requireStaffAuth: boolean;
  isAuthenticated: boolean;
  onGoToStaffLogin: () => void;
}

export function ForensicVerifierWorkspace({
  initialJson,
  requireStaffAuth,
  isAuthenticated,
  onGoToStaffLogin,
}: ForensicVerifierWorkspaceProps) {
  const [verifierJsonInput, setVerifierJsonInput] = useState<string>(initialJson);
  const [originalVerifierJson, setOriginalVerifierJson] =
    useState<string>(initialJson);
  const [selectedLeafIndex, setSelectedLeafIndex] = useState<number>(0);
  const [mutatedLeafIndices, setMutatedLeafIndices] = useState<number[]>([]);
  const [verifierResult, setVerifierResult] =
    useState<VerifierResultState | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [isLoadingSample, setIsLoadingSample] = useState<boolean>(false);

  const handleLoadSampleDossier = async () => {
    setIsLoadingSample(true);
    setParseError(null);
    try {
      const res = await fetch("/api/sample-dossier", { cache: "no-store" });
      const rawText = await res.text();
      let data: { dossier?: ZeroEyeDossier; error?: string } | null = null;
      try {
        data = JSON.parse(rawText);
      } catch {
        data = null;
      }
      if (!res.ok || !data?.dossier) {
        setParseError(
          data?.error ||
            `Could not load sample dossier (HTTP ${res.status}).`
        );
        return;
      }
      const jsonStr = JSON.stringify(data.dossier, null, 2);
      setVerifierJsonInput(jsonStr);
      setOriginalVerifierJson(jsonStr);
      setMutatedLeafIndices([]);
    } catch (err) {
      setParseError(
        err instanceof Error
          ? `Unable to reach sample dossier service: ${err.message}`
          : "Unable to reach sample dossier service."
      );
    } finally {
      setIsLoadingSample(false);
    }
  };

  useEffect(() => {
    if (initialJson && !verifierJsonInput.trim()) {
      setVerifierJsonInput(initialJson);
      setOriginalVerifierJson(initialJson);
    }
  }, [initialJson, verifierJsonInput]);

  const runVerificationOnJsonString = useCallback(async (jsonStr: string) => {
    if (!jsonStr.trim()) return;
    let parsed: ZeroEyeDossier;
    try {
      parsed = JSON.parse(jsonStr) as ZeroEyeDossier;
    } catch (err) {
      setParseError(
        err instanceof Error
          ? `Invalid JSON manifest syntax: ${err.message}`
          : "Invalid JSON manifest syntax."
      );
      return;
    }

    setParseError(null);
    if (!parsed.zkLocation || !parsed.merkleSeal) {
      setParseError(
        "JSON manifest is missing required zkLocation or merkleSeal fields."
      );
      return;
    }

    if (typeof globalThis === "undefined" || !globalThis.crypto?.subtle) {
      setParseError(
        "Browser WebCrypto (crypto.subtle) requires HTTPS or localhost. Open ZeroEye over HTTPS (or localhost) to run offline cryptographic verification."
      );
      return;
    }

    try {
      const merkleCheck = await verifyMerkleSealIntegrity(parsed.merkleSeal);
      const leafCheck = await verifyDossierLeafPreimages(parsed);
      let zkValid = false;
      let zkPollingUnitBound = false;
      let zkTimeMs = 0;
      let zkReason: string | undefined;

      try {
        const zkCheck = await verifyZkLocationProof(
          parsed.zkLocation,
          parsed.pollingUnit
        );
        zkValid = zkCheck.valid;
        zkPollingUnitBound = zkCheck.pollingUnitBound;
        zkTimeMs = zkCheck.verifyTimeMs;
        zkReason = zkCheck.reason;
      } catch {
        zkValid = false;
      }

      setVerifierResult({
        checkedAt: new Date().toISOString(),
        zkValid,
        zkPollingUnitBound,
        zkTimeMs,
        merkleValid: merkleCheck.merkleRootValid,
        ecdsaValid: merkleCheck.ecdsaSignatureValid,
        leafPreimagesValid: leafCheck.valid,
        recomputedRoot: merkleCheck.recomputedRoot,
        claimedRoot: parsed.merkleSeal.merkleRoot,
        nullifier: parsed.zkLocation.anonymousNullifier,
        overallPass:
          zkValid &&
          zkPollingUnitBound &&
          merkleCheck.merkleRootValid &&
          merkleCheck.ecdsaSignatureValid &&
          leafCheck.valid,
        reason: leafCheck.failureReason || zkReason,
      });
    } catch (err) {
      setParseError(
        err instanceof Error
          ? `Verification error: ${err.message}`
          : "Cryptographic verification failed unexpectedly."
      );
    }
  }, []);

  useEffect(() => {
    if (verifierJsonInput.trim()) {
      runVerificationOnJsonString(verifierJsonInput);
    }
  }, [verifierJsonInput, runVerificationOnJsonString]);

  const handleIntroduceLeafMutation = async (leafIdx = selectedLeafIndex) => {
    if (!verifierJsonInput.trim()) return;
    try {
      const parsed = JSON.parse(verifierJsonInput) as ZeroEyeDossier;
      const targetLeaf = parsed.merkleSeal?.leaves?.[leafIdx];
      if (!targetLeaf) return;

      if (targetLeaf.key || targetLeaf.preimage) {
        const key = targetLeaf.key || `leaf_${leafIdx}`;
        const currentPreimage = targetLeaf.preimage || "00";
        const mutatedPreimage = await sha256Hex(
          `${currentPreimage}:1PX_MODIFIED_${Date.now()}`
        );
        targetLeaf.preimage = mutatedPreimage;
        const leafHash = await sha256Hex(
          `LEAF_${leafIdx}_${key}:${mutatedPreimage}`
        );
        targetLeaf.leafHash = leafHash;
        targetLeaf.leafHashHex = leafHash;
      } else {
        const mutatedFrameHash = await sha256Hex(
          `${targetLeaf.frameHashHex}:1PX_MODIFIED_${Date.now()}`
        );
        targetLeaf.frameHashHex = mutatedFrameHash;
        targetLeaf.leafHashHex = await sha256Hex(
          `${mutatedFrameHash}||${targetLeaf.audioHashHex}||${targetLeaf.imuVectorHashHex}||${targetLeaf.timestampMs}`
        );
      }

      const nextJson = JSON.stringify(parsed, null, 2);
      setVerifierJsonInput(nextJson);
      setMutatedLeafIndices((prev) =>
        prev.includes(leafIdx) ? prev : [...prev, leafIdx]
      );
    } catch {
      // Ignore invalid JSON
    }
  };

  const handleRestoreOriginalManifest = () => {
    if (!originalVerifierJson) return;
    setVerifierJsonInput(originalVerifierJson);
    setMutatedLeafIndices([]);
    runVerificationOnJsonString(originalVerifierJson);
  };

  if (requireStaffAuth && !isAuthenticated) {
    return (
      <div className="artifact-sheet mx-auto my-8 max-w-md p-6 text-center sm:p-8">
        <div className="mx-auto flex h-12 w-12 items-center justify-center border-2 border-[#16241d] bg-[#16241d] text-[#f1cf4a]">
          <FileCheck2 className="h-6 w-6" aria-hidden="true" />
        </div>
        <h2 className="font-editorial mt-4 text-xl font-bold text-[#16241d]">
          Staff Sign-In Required
        </h2>
        <p className="mt-2 text-xs leading-relaxed text-[#4a5b52]">
          Sign in on the Situation Room tab to audit live dossiers, or use the
          public standalone verifier to inspect an exported{" "}
          <code className="tabular-mono bg-[#f3eee2] px-1">.zeroeye.json</code>{" "}
          file.
        </p>
        <button
          type="button"
          onClick={onGoToStaffLogin}
          className="btn-tactile-primary mt-5 min-h-12 w-full px-4 py-2.5 text-sm"
        >
          Go to Staff Sign-In
        </button>
      </div>
    );
  }

  let parsedVerifierDossier: ZeroEyeDossier | null = null;
  try {
    if (verifierJsonInput.trim()) {
      parsedVerifierDossier = JSON.parse(verifierJsonInput) as ZeroEyeDossier;
    }
  } catch {
    parsedVerifierDossier = null;
  }

  return (
    <div className="grid min-w-0 gap-5 lg:grid-cols-12">
      {/* Left 6 Columns: Interactive 8-Leaf SHA-256 Merkle Tree & JSON Manifest */}
      <section
        aria-labelledby="verifier-heading"
        className="artifact-sheet flex min-w-0 flex-col gap-4 p-4 sm:p-5 lg:col-span-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-[#16241d] pb-3.5">
          <div className="min-w-0">
            <p className="tabular-mono text-[11px] font-bold tracking-wider text-[#4a5b52] uppercase">
              Public Audit Desk · Offline Browser Check
            </p>
            <h1
              id="verifier-heading"
              className="font-editorial text-xl font-bold text-[#16241d]"
            >
              Interactive Merkle Tree &amp; Manifest Explorer
            </h1>
            <p className="text-xs text-[#4a5b52]">
              Inspect all 8 SHA-256 leaves, test 1-byte tamper detection, and
              verify Groth16 Polling Unit bounds locally in your browser.
            </p>
          </div>

          <div className="grid w-full grid-cols-1 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
            <button
              type="button"
              onClick={handleLoadSampleDossier}
              disabled={isLoadingSample}
              className="btn-tactile-primary flex min-h-11 items-center justify-center gap-1.5 px-3.5 py-2 text-xs disabled:opacity-50"
            >
              <FileCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {isLoadingSample ? "Loading Sample…" : "Load Sample Dossier"}
              </span>
            </button>
            {mutatedLeafIndices.length > 0 && (
              <button
                type="button"
                onClick={handleRestoreOriginalManifest}
                className="btn-tactile-paper flex min-h-11 items-center justify-center gap-1.5 px-3 py-2 text-xs"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Restore Original</span>
              </button>
            )}
            <label className="btn-tactile-paper flex min-h-11 cursor-pointer items-center justify-center gap-1.5 px-3 py-2 text-xs">
              <FolderUp className="h-3.5 w-3.5 text-[#116a43]" aria-hidden="true" />
              <span>Load .zeroeye.json</span>
              <input
                type="file"
                accept="application/json,.json"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const reader = new FileReader();
                  reader.onload = () => {
                    if (typeof reader.result === "string") {
                      setVerifierJsonInput(reader.result);
                      setOriginalVerifierJson(reader.result);
                      setMutatedLeafIndices([]);
                      runVerificationOnJsonString(reader.result);
                    }
                  };
                  reader.readAsText(file);
                }}
                className="sr-only"
              />
            </label>
          </div>
        </div>

        {/* Interactive 8-Leaf SHA-256 Merkle Tree Visual Diagram */}
        {parsedVerifierDossier?.merkleSeal?.leaves && (
          <div className="border-2 border-[#16241d] bg-[#141918] p-4 text-[#fbf9f3]">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-[#fbf9f3]">
                8-Leaf Binary SHA-256 Merkle Tree Hierarchy
              </span>
              <span
                className={`tabular-mono border px-2 py-0.5 text-[11px] font-bold ${
                  verifierResult?.merkleValid !== false
                    ? "border-[#34D399] bg-[#116a43]/40 text-[#6EE7B7]"
                    : "border-[#F87171] bg-[#b82522]/40 text-[#FCA5A5]"
                }`}
              >
                {verifierResult?.merkleValid !== false
                  ? "ROOT SEAL INTACT"
                  : "MERKLE ROOT MISMATCH"}
              </span>
            </div>

            <div
              className={`mb-3 border-2 p-2.5 text-center ${
                verifierResult?.merkleValid !== false
                  ? "border-[#34D399]/60 bg-[#116a43]/20"
                  : "border-[#F87171] bg-[#b82522]/25"
              }`}
            >
              <div className="tabular-mono text-[10px] font-bold tracking-wider text-[#d7d2c4] uppercase">
                ECDSA P-256 Signed Merkle Root
              </div>
              <div
                translate="no"
                className="tabular-mono mt-0.5 truncate text-xs font-bold text-[#fbf9f3]"
              >
                {verifierResult?.recomputedRoot ??
                  parsedVerifierDossier.merkleSeal.merkleRoot}
              </div>
            </div>

            <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
              {parsedVerifierDossier.merkleSeal.leaves.map((leaf) => {
                const isSelected = selectedLeafIndex === leaf.index;
                const isMutated = mutatedLeafIndices.includes(leaf.index);
                return (
                  <button
                    key={leaf.index}
                    type="button"
                    onClick={() => setSelectedLeafIndex(leaf.index)}
                    className={`flex min-h-11 min-w-[44px] flex-col items-center justify-center border-2 p-2 text-center transition-colors ${
                      isMutated
                        ? "border-[#F87171] bg-[#b82522]/40 text-red-100"
                        : isSelected
                        ? "border-[#f1cf4a] bg-[#f1cf4a] text-[#16241d]"
                        : "border-[#fbf9f3]/20 bg-[#1e2624] text-[#d7d2c4] hover:border-[#f1cf4a]/70"
                    }`}
                  >
                    <span className="tabular-mono text-xs font-bold">
                      L{leaf.index}
                    </span>
                    <span
                      translate="no"
                      className="tabular-mono mt-0.5 text-[10px] opacity-85"
                    >
                      {leaf.leafHashHex.slice(0, 4)}
                    </span>
                  </button>
                );
              })}
            </div>

            {parsedVerifierDossier.merkleSeal.leaves[selectedLeafIndex] && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border border-[#fbf9f3]/15 bg-[#0d1110] p-3 text-[11px]">
                <div className="min-w-0 space-y-0.5">
                  <div className="font-bold text-[#fbf9f3]">
                    Leaf L{selectedLeafIndex} Digest:
                  </div>
                  <div
                    translate="no"
                    className="tabular-mono break-all text-[#d7d2c4]"
                  >
                    {parsedVerifierDossier.merkleSeal.leaves[selectedLeafIndex]
                      ?.key
                      ? `${parsedVerifierDossier.merkleSeal.leaves[selectedLeafIndex].key}: ${(
                          parsedVerifierDossier.merkleSeal.leaves[
                            selectedLeafIndex
                          ].preimage || ""
                        ).slice(0, 18)}…`
                      : `0x${parsedVerifierDossier.merkleSeal.leaves[selectedLeafIndex].leafHashHex.slice(0, 24)}…`}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleIntroduceLeafMutation(selectedLeafIndex)}
                  className="flex min-h-11 min-w-[44px] items-center justify-center border-2 border-[#FCA5A5] bg-[#b82522] px-3 py-2 text-xs font-bold text-white transition-colors hover:bg-red-800"
                >
                  Tamper 1 Byte in Leaf L{selectedLeafIndex}
                </button>
              </div>
            )}
          </div>
        )}

        <div className="flex items-center justify-between">
          <label
            htmlFor="manifest-json-editor"
            className="text-xs font-bold text-[#16241d]"
          >
            Raw Cryptographic Dossier JSON Manifest
          </label>
          <button
            type="button"
            onClick={() => runVerificationOnJsonString(verifierJsonInput)}
            disabled={!verifierJsonInput.trim()}
            className="btn-tactile-ink min-h-10 min-w-[44px] px-4 py-2 text-xs disabled:opacity-40"
          >
            Re-Verify Manifest
          </button>
        </div>

        {parseError && (
          <p
            role="alert"
            className="border-2 border-[#b82522] bg-[#fdeceb] px-3 py-2 text-xs font-semibold text-[#b82522]"
          >
            {parseError}
          </p>
        )}

        <textarea
          id="manifest-json-editor"
          name="manifestJson"
          rows={10}
          value={verifierJsonInput}
          onChange={(e) => {
            setVerifierJsonInput(e.target.value);
          }}
          spellCheck={false}
          placeholder="Paste or load a ZeroEye cryptographic dossier JSON manifest…"
          className="tabular-mono w-full flex-1 border-2 border-[#16241d] bg-[#f3eee2] p-3 text-xs leading-relaxed text-[#16241d] placeholder-[#4a5b52]"
        />
      </section>

      {/* Right 6 Columns: Live Forensic Audit Inspection Slip */}
      <section
        aria-labelledby="audit-report-heading"
        className="artifact-slip min-w-0 p-5 lg:col-span-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#16241d] pb-3.5">
          <div>
            <p className="tabular-mono text-[11px] font-bold tracking-wider text-[#4a5b52] uppercase">
              Form ZE-AUDIT · Inspection Tag
            </p>
            <h2
              id="audit-report-heading"
              className="font-editorial text-xl font-bold text-[#16241d]"
            >
              Independent Forensic Audit Report
            </h2>
          </div>
          <span className="tabular-mono border border-[#16241d]/30 bg-[#f3eee2] px-2 py-0.5 text-[11px] font-semibold text-[#16241d]">
            snarkjs.groth16.verify + WebCrypto
          </span>
        </div>

        {verifierResult ? (
          <div className="mt-4 space-y-4 text-xs">
            <div
              role="status"
              aria-live="polite"
              className={`flex flex-wrap items-start justify-between gap-3 border-2 p-4 ${
                verifierResult.overallPass
                  ? "border-[#116a43] bg-[#e7f4ec] text-[#116a43]"
                  : "border-[#b82522] bg-[#fdeceb] text-[#b82522]"
              }`}
            >
              <div className="flex min-w-0 flex-1 items-start gap-3">
                {verifierResult.overallPass ? (
                  <ShieldCheck
                    className="mt-0.5 h-5 w-5 shrink-0"
                    aria-hidden="true"
                  />
                ) : (
                  <ShieldAlert
                    className="mt-0.5 h-5 w-5 shrink-0"
                    aria-hidden="true"
                  />
                )}
                <div>
                  <div className="text-sm font-bold">
                    {verifierResult.overallPass
                      ? "All 4 Cryptographic Checks Mathematically Verified"
                      : "Cryptographic Verification Failed — Evidence Rejected"}
                  </div>
                  <div className="tabular-mono mt-1 text-[11px]">
                    {verifierResult.overallPass
                      ? `Verified at ${dateTimeFormatter.format(
                          new Date(verifierResult.checkedAt)
                        )}`
                      : verifierResult.reason ||
                        `Mutated Leaf Indices: [${mutatedLeafIndices
                          .map((i) => `L${i}`)
                          .join(", ")}] broke the signed SHA-256 Merkle root.`}
                  </div>
                </div>
              </div>

              <span
                className={`rubber-stamp shrink-0 text-xs ${
                  verifierResult.overallPass
                    ? "rubber-stamp-verified"
                    : "rubber-stamp-crimson"
                }`}
              >
                {verifierResult.overallPass ? "VERIFIED" : "REJECTED"}
              </span>
            </div>

            <dl className="tabular-mono divide-y divide-dashed divide-[#16241d]/25 border-2 border-[#16241d] bg-[#fbf9f3] text-xs">
              <div className="flex items-center justify-between px-4 py-3">
                <dt className="font-sans font-bold text-[#16241d]">
                  1. Circom Groth16 Proof (bn128 Pairing)
                </dt>
                <dd
                  className={`border px-2 py-0.5 font-bold ${
                    verifierResult.zkValid
                      ? "border-[#116a43] bg-[#e7f4ec] text-[#116a43]"
                      : "border-[#b82522] bg-[#fdeceb] text-[#b82522]"
                  }`}
                >
                  {verifierResult.zkValid
                    ? `PASS (${verifierResult.zkTimeMs} ms)`
                    : "FAIL"}
                </dd>
              </div>
              <div className="flex items-center justify-between px-4 py-3">
                <dt className="font-sans font-bold text-[#16241d]">
                  2. Registered Polling Unit Bounds Binding
                </dt>
                <dd
                  className={`border px-2 py-0.5 font-bold ${
                    verifierResult.zkPollingUnitBound
                      ? "border-[#116a43] bg-[#e7f4ec] text-[#116a43]"
                      : "border-[#b82522] bg-[#fdeceb] text-[#b82522]"
                  }`}
                >
                  {verifierResult.zkPollingUnitBound ? "MATCHED" : "MISMATCH"}
                </dd>
              </div>
              <div className="flex items-center justify-between px-4 py-3">
                <dt className="font-sans font-bold text-[#16241d]">
                  3. 8-Leaf SHA-256 Merkle Root &amp; Preimages
                </dt>
                <dd
                  className={`border px-2 py-0.5 font-bold ${
                    verifierResult.merkleValid &&
                    verifierResult.leafPreimagesValid
                      ? "border-[#116a43] bg-[#e7f4ec] text-[#116a43]"
                      : "border-[#b82522] bg-[#fdeceb] text-[#b82522]"
                  }`}
                >
                  {verifierResult.merkleValid &&
                  verifierResult.leafPreimagesValid
                    ? "PASS"
                    : "TAMPER DETECTED"}
                </dd>
              </div>
              <div className="flex items-center justify-between px-4 py-3">
                <dt className="font-sans font-bold text-[#16241d]">
                  4. WebCrypto ECDSA P-256 Signature
                </dt>
                <dd
                  className={`border px-2 py-0.5 font-bold ${
                    verifierResult.ecdsaValid
                      ? "border-[#116a43] bg-[#e7f4ec] text-[#116a43]"
                      : "border-[#b82522] bg-[#fdeceb] text-[#b82522]"
                  }`}
                >
                  {verifierResult.ecdsaValid ? "PASS" : "INVALID"}
                </dd>
              </div>
            </dl>

            <dl className="tabular-mono space-y-3 border-2 border-[#16241d] bg-[#f3eee2] p-4 text-[11px]">
              <div>
                <dt className="font-sans font-bold text-[#4a5b52]">
                  ECDSA Signed Capture Merkle Root
                </dt>
                <dd translate="no" className="mt-0.5 break-all text-[#16241d]">
                  {verifierResult.claimedRoot}
                </dd>
              </div>
              <div>
                <dt className="font-sans font-bold text-[#4a5b52]">
                  Independently Recomputed Leaf Merkle Root
                </dt>
                <dd
                  translate="no"
                  className={`mt-0.5 break-all font-bold ${
                    verifierResult.merkleValid
                      ? "text-[#116a43]"
                      : "text-[#b82522]"
                  }`}
                >
                  {verifierResult.recomputedRoot}
                </dd>
              </div>
              <div>
                <dt className="font-sans font-bold text-[#4a5b52]">
                  Poseidon(4) Sybil-Resistant Nullifier (Signal[1])
                </dt>
                <dd translate="no" className="mt-0.5 break-all text-[#16241d]">
                  {verifierResult.nullifier}
                </dd>
              </div>
            </dl>
          </div>
        ) : (
          <div className="ruled-paper mt-5 flex min-h-56 flex-col items-center justify-center gap-4 border-2 border-dashed border-[#16241d]/35 p-6 text-center text-sm text-[#4a5b52]">
            <p className="max-w-md leading-relaxed">
              Load a{" "}
              <code className="tabular-mono border border-[#16241d]/30 bg-white px-1.5 py-0.5 text-xs text-[#16241d]">
                .zeroeye.json
              </code>{" "}
              dossier manifest—or click below to load a live synthetic sample—to
              run independent in-browser Groth16 and SHA-256 Merkle verification.
            </p>
            <button
              type="button"
              onClick={handleLoadSampleDossier}
              disabled={isLoadingSample}
              className="btn-tactile-primary min-h-12 px-5 py-2.5 text-sm disabled:opacity-50"
            >
              {isLoadingSample
                ? "Loading Sample…"
                : "Load Sample Verified Dossier"}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
