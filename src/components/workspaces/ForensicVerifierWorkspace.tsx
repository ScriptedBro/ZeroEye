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
      const res = await fetch("/api/sample-dossier");
      const data = await res.json();
      if (!res.ok || !data?.dossier) {
        setParseError(data?.error || "Could not load sample dossier.");
        return;
      }
      const jsonStr = JSON.stringify(data.dossier, null, 2);
      setVerifierJsonInput(jsonStr);
      setOriginalVerifierJson(jsonStr);
      setMutatedLeafIndices([]);
    } catch {
      setParseError("Unable to reach sample dossier service.");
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
    try {
      const parsed = JSON.parse(jsonStr) as ZeroEyeDossier;
      setParseError(null);
      if (!parsed.zkLocation || !parsed.merkleSeal) return;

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
        err instanceof Error ? err.message : "Invalid JSON manifest syntax."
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
      <div className="mx-auto my-8 max-w-md rounded-xl border border-[#DCE3EE] bg-white p-6 text-center shadow-sm sm:p-8">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#EFF6FF] text-[#1E40AF]">
          <FileCheck2 className="h-6 w-6" aria-hidden="true" />
        </div>
        <h2 className="mt-4 text-base font-bold text-[#0F172A]">
          Staff Sign-In Required
        </h2>
        <p className="mt-2 text-xs leading-relaxed text-[#526077]">
          Sign in on the Situation Room tab to audit live dossiers, or use the
          public standalone verifier to inspect an exported{" "}
          <code className="tabular-mono">.zeroeye.json</code> file.
        </p>
        <button
          type="button"
          onClick={onGoToStaffLogin}
          className="mt-5 min-h-11 w-full rounded-md bg-[#1E40AF] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#1E3A8A]"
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
    <div className="grid gap-5 lg:grid-cols-12">
      {/* Left 6 Columns: Interactive 8-Leaf SHA-256 Merkle Tree & JSON Manifest */}
      <section
        aria-labelledby="verifier-heading"
        className="ledger-panel min-w-0 flex flex-col gap-4 rounded-lg border border-[#DCE3EE] bg-white p-5 shadow-2xs lg:col-span-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCE3EE] pb-3.5">
          <div>
            <h1
              id="verifier-heading"
              className="font-editorial text-lg font-semibold text-[#0F172A]"
            >
              Interactive Merkle Tree &amp; Manifest Explorer
            </h1>
            <p className="text-xs text-[#526077]">
              Inspect all 8 SHA-256 leaves, test 1-byte tamper detection, and
              verify Groth16 Polling Unit bounds locally in your browser.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleLoadSampleDossier}
              disabled={isLoadingSample}
              className="flex min-h-11 items-center gap-1.5 rounded-md bg-[#1E40AF] px-3 py-2 text-xs font-semibold text-white hover:bg-[#1E3A8A] disabled:opacity-50"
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
                className="flex min-h-11 items-center gap-1.5 rounded-md border border-[#8A99AD] bg-white px-3 py-2 text-xs font-semibold text-[#0F172A] hover:bg-[#EDF1F7]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Restore Original</span>
              </button>
            )}
            <label className="flex min-h-11 cursor-pointer items-center gap-1.5 rounded-md border border-[#1E40AF] bg-[#EFF6FF] px-3 py-2 text-xs font-semibold text-[#1E40AF] hover:bg-[#DBEAFE]">
              <FolderUp className="h-3.5 w-3.5" aria-hidden="true" />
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
          <div className="rounded-lg border border-[#DCE3EE] bg-[#11151C] p-4 text-white">
            <div className="mb-3 flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-200">
                8-Leaf Binary SHA-256 Merkle Tree Hierarchy
              </span>
              <span
                className={`tabular-mono rounded px-2 py-0.5 text-[11px] font-semibold ${
                  verifierResult?.merkleValid !== false
                    ? "bg-[#0F6E4B]/30 text-[#6EE7B7]"
                    : "bg-[#B91C1C]/40 text-[#FCA5A5]"
                }`}
              >
                {verifierResult?.merkleValid !== false
                  ? "ROOT SEAL INTACT"
                  : "MERKLE ROOT MISMATCH"}
              </span>
            </div>

            <div
              className={`mb-3 rounded-md border p-2.5 text-center ${
                verifierResult?.merkleValid !== false
                  ? "border-[#34D399]/50 bg-[#0F6E4B]/20"
                  : "border-[#F87171] bg-[#B91C1C]/25"
              }`}
            >
              <div className="text-[10px] font-semibold tracking-wider text-slate-300 uppercase">
                ECDSA P-256 Signed Merkle Root
              </div>
              <div
                translate="no"
                className="tabular-mono mt-0.5 truncate text-xs font-semibold text-white"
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
                    className={`flex min-h-11 min-w-[44px] flex-col items-center justify-center rounded-md border p-2 text-center transition-all ${
                      isMutated
                        ? "border-[#F87171] bg-[#B91C1C]/30 text-red-200"
                        : isSelected
                        ? "border-[#60A5FA] bg-[#1E40AF] text-white"
                        : "border-white/15 bg-white/5 text-slate-300 hover:bg-white/10"
                    }`}
                  >
                    <span className="tabular-mono text-xs font-bold">
                      L{leaf.index}
                    </span>
                    <span
                      translate="no"
                      className="tabular-mono mt-0.5 text-[10px] opacity-80"
                    >
                      {leaf.leafHashHex.slice(0, 4)}
                    </span>
                  </button>
                );
              })}
            </div>

            {parsedVerifierDossier.merkleSeal.leaves[selectedLeafIndex] && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-white/10 bg-black/40 p-2.5 text-[11px]">
                <div className="min-w-0 space-y-0.5">
                  <div className="font-semibold text-white">
                    Leaf L{selectedLeafIndex} Digest:
                  </div>
                  <div
                    translate="no"
                    className="tabular-mono break-all text-slate-300"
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
                  className="flex min-h-11 min-w-[44px] items-center justify-center rounded-md border border-[#F87171]/60 bg-[#B91C1C] px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-700"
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
            className="text-xs font-semibold text-[#0F172A]"
          >
            Raw Cryptographic Dossier JSON Manifest
          </label>
          <button
            type="button"
            onClick={() => runVerificationOnJsonString(verifierJsonInput)}
            disabled={!verifierJsonInput.trim()}
            className="min-h-11 min-w-[44px] rounded-md bg-[#1E40AF] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1E3A8A] disabled:opacity-40"
          >
            Re-Verify Manifest
          </button>
        </div>

        {parseError && (
          <p
            role="alert"
            className="rounded-md border border-[#FCA5A5] bg-[#FEF2F2] px-3 py-2 text-xs font-medium text-[#B91C1C]"
          >
            JSON syntax error: {parseError}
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
          className="tabular-mono w-full flex-1 rounded-md border border-[#8A99AD] bg-[#F5F7FA] p-3 text-xs leading-relaxed text-[#0F172A]"
        />
      </section>

      {/* Right 6 Columns: Live Forensic Audit Output */}
      <section
        aria-labelledby="audit-report-heading"
        className="ledger-panel min-w-0 rounded-lg border border-[#DCE3EE] bg-white p-5 shadow-2xs lg:col-span-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCE3EE] pb-3.5">
          <h2
            id="audit-report-heading"
            className="font-editorial text-lg font-semibold text-[#0F172A]"
          >
            Independent Forensic Audit Report
          </h2>
          <span className="tabular-mono rounded border border-[#DCE3EE] bg-[#F5F7FA] px-2 py-0.5 text-[11px] font-medium text-[#334155]">
            snarkjs.groth16.verify + WebCrypto
          </span>
        </div>

        {verifierResult ? (
          <div className="mt-4 space-y-4 text-xs">
            <div
              role="status"
              aria-live="polite"
              className={`flex items-start gap-3 rounded-lg border p-4 ${
                verifierResult.overallPass
                  ? "border-[#6EE7B7] bg-[#ECFDF5] text-[#0F6E4B]"
                  : "border-[#FCA5A5] bg-[#FEF2F2] text-[#B91C1C]"
              }`}
            >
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
                <div className="text-sm font-semibold">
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

            <dl className="divide-y divide-[#DCE3EE] overflow-hidden rounded-lg border border-[#DCE3EE] bg-[#F5F7FA] tabular-mono text-xs">
              <div className="flex items-center justify-between px-4 py-3">
                <dt className="font-sans font-medium text-[#334155]">
                  1. Circom Groth16 Proof (bn128 Pairing)
                </dt>
                <dd
                  className={`rounded px-2 py-0.5 font-semibold ${
                    verifierResult.zkValid
                      ? "bg-[#ECFDF5] text-[#0F6E4B]"
                      : "bg-[#FEF2F2] text-[#B91C1C]"
                  }`}
                >
                  {verifierResult.zkValid
                    ? `PASS (${verifierResult.zkTimeMs} ms)`
                    : "FAIL"}
                </dd>
              </div>
              <div className="flex items-center justify-between px-4 py-3">
                <dt className="font-sans font-medium text-[#334155]">
                  2. Registered Polling Unit Bounds Binding
                </dt>
                <dd
                  className={`rounded px-2 py-0.5 font-semibold ${
                    verifierResult.zkPollingUnitBound
                      ? "bg-[#ECFDF5] text-[#0F6E4B]"
                      : "bg-[#FEF2F2] text-[#B91C1C]"
                  }`}
                >
                  {verifierResult.zkPollingUnitBound ? "MATCHED" : "MISMATCH"}
                </dd>
              </div>
              <div className="flex items-center justify-between px-4 py-3">
                <dt className="font-sans font-medium text-[#334155]">
                  3. 8-Leaf SHA-256 Merkle Root &amp; Preimages
                </dt>
                <dd
                  className={`rounded px-2 py-0.5 font-semibold ${
                    verifierResult.merkleValid &&
                    verifierResult.leafPreimagesValid
                      ? "bg-[#ECFDF5] text-[#0F6E4B]"
                      : "bg-[#FEF2F2] text-[#B91C1C]"
                  }`}
                >
                  {verifierResult.merkleValid &&
                  verifierResult.leafPreimagesValid
                    ? "PASS"
                    : "TAMPER DETECTED"}
                </dd>
              </div>
              <div className="flex items-center justify-between px-4 py-3">
                <dt className="font-sans font-medium text-[#334155]">
                  4. WebCrypto ECDSA P-256 Signature
                </dt>
                <dd
                  className={`rounded px-2 py-0.5 font-semibold ${
                    verifierResult.ecdsaValid
                      ? "bg-[#ECFDF5] text-[#0F6E4B]"
                      : "bg-[#FEF2F2] text-[#B91C1C]"
                  }`}
                >
                  {verifierResult.ecdsaValid ? "PASS" : "INVALID"}
                </dd>
              </div>
            </dl>

            <dl className="space-y-3 rounded-lg border border-[#DCE3EE] bg-[#F5F7FA] p-4 tabular-mono text-[11px]">
              <div>
                <dt className="font-sans font-semibold text-[#526077]">
                  ECDSA Signed Capture Merkle Root
                </dt>
                <dd translate="no" className="mt-0.5 break-all text-[#0F172A]">
                  {verifierResult.claimedRoot}
                </dd>
              </div>
              <div>
                <dt className="font-sans font-semibold text-[#526077]">
                  Independently Recomputed Leaf Merkle Root
                </dt>
                <dd
                  translate="no"
                  className={`mt-0.5 break-all font-semibold ${
                    verifierResult.merkleValid
                      ? "text-[#0F6E4B]"
                      : "text-[#B91C1C]"
                  }`}
                >
                  {verifierResult.recomputedRoot}
                </dd>
              </div>
              <div>
                <dt className="font-sans font-semibold text-[#526077]">
                  Poseidon(4) Sybil-Resistant Nullifier (Signal[1])
                </dt>
                <dd translate="no" className="mt-0.5 break-all text-[#334155]">
                  {verifierResult.nullifier}
                </dd>
              </div>
            </dl>
          </div>
        ) : (
          <div className="mt-5 flex min-h-52 flex-col items-center justify-center gap-3 rounded-lg border border-[#DCE3EE] bg-[#F5F7FA] p-6 text-center text-sm text-[#526077]">
            <p className="max-w-md leading-relaxed">
              Load a{" "}
              <code className="tabular-mono rounded bg-white px-1.5 py-0.5 text-xs text-[#0F172A]">
                .zeroeye.json
              </code>{" "}
              dossier manifest—or click below to load a live synthetic sample—to
              run independent in-browser Groth16 and SHA-256 Merkle verification.
            </p>
            <button
              type="button"
              onClick={handleLoadSampleDossier}
              disabled={isLoadingSample}
              className="min-h-11 rounded-md bg-[#1E40AF] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E3A8A] disabled:opacity-50"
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
