"use client";

import React, { useState } from "react";
import { EncryptedOutboxRecord } from "@/lib/storage/offline-outbox";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from "lucide-react";

const numberFormatter = new Intl.NumberFormat("en-NG");

interface ReceiptStatusResponse {
  found: boolean;
  id: string;
  puCode?: string;
  receivedAtIso?: string;
  verificationStatus?: string;
  hitlStatus?: string;
  supervisorSignOffCount?: number;
  requiredSignOffs?: number;
  smsAnchorMatched?: boolean;
  stageLabel: string;
  timeline?: Array<{
    step: string;
    completed: boolean;
    atIso?: string;
    detail: string;
  }>;
}

interface EncryptedOutboxWorkspaceProps {
  outboxRecords: EncryptedOutboxRecord[];
  onSyncOutbox: () => Promise<void>;
  onDeleteRecord: (id: string) => Promise<void>;
  onWipeVault: () => Promise<void>;
  onGoToCapture: () => void;
}

export function EncryptedOutboxWorkspace({
  outboxRecords,
  onSyncOutbox,
  onDeleteRecord,
  onWipeVault,
  onGoToCapture,
}: EncryptedOutboxWorkspaceProps) {
  const [copiedSmsId, setCopiedSmsId] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [wipeFeedback, setWipeFeedback] = useState<string | null>(null);

  // Track 5E Citizen / Observer Feedback Loop state
  const [receiptLookupId, setReceiptLookupId] = useState<string>("");
  const [statusById, setStatusById] = useState<
    Record<string, ReceiptStatusResponse>
  >({});
  const [loadingStatusId, setLoadingStatusId] = useState<string | null>(null);
  const [standaloneLookupResult, setStandaloneLookupResult] =
    useState<ReceiptStatusResponse | null>(null);

  const checkReportStatus = async (id: string, standalone = false) => {
    const cleanId = id.trim();
    if (!cleanId) return;
    setLoadingStatusId(cleanId);
    try {
      const res = await fetch(
        `/api/dossiers/status?id=${encodeURIComponent(cleanId)}`
      );
      if (res.ok) {
        const data = (await res.json()) as ReceiptStatusResponse;
        if (standalone) {
          setStandaloneLookupResult(data);
        } else {
          setStatusById((prev) => ({ ...prev, [cleanId]: data }));
        }
      }
    } finally {
      setLoadingStatusId(null);
    }
  };

  const handleSync = async () => {
    setIsSyncing(true);
    try {
      await onSyncOutbox();
    } finally {
      setIsSyncing(false);
    }
  };

  const handleConfirmWipe = async () => {
    await onWipeVault();
    setConfirmWipe(false);
    setStatusById({});
    setStandaloneLookupResult(null);
    setWipeFeedback(
      "All local reports, device encryption keys, signing keys, and session tokens have been permanently wiped from this phone."
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[#DCE3EE] bg-white p-5 shadow-2xs">
        <div>
          <h1 className="font-editorial text-xl font-semibold text-[#0F172A]">
            Saved Reports, SMS Backup &amp; Handling Status
          </h1>
          <p className="mt-1 text-sm text-[#526077]">
            Reports are encrypted on this phone. Send the 160-character SMS code
            when data fails, check whether the Situation Room received and
            reviewed your report, or wipe this device vault for safety.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleSync}
            disabled={isSyncing}
            className="flex min-h-11 min-w-[44px] items-center gap-2 rounded-md bg-[#1E40AF] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#1E3A8A] disabled:opacity-50"
          >
            <RefreshCw
              className={`h-4 w-4 ${isSyncing ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            <span>{isSyncing ? "Syncing…" : "Sync Saved Reports"}</span>
          </button>

          {!confirmWipe ? (
            <button
              type="button"
              onClick={() => {
                setConfirmWipe(true);
                setWipeFeedback(null);
              }}
              className="flex min-h-11 min-w-[44px] items-center gap-1.5 rounded-md border border-[#FCA5A5] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-semibold text-[#B91C1C] transition-colors hover:bg-[#FEE2E2]"
            >
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              <span>Emergency Wipe Vault</span>
            </button>
          ) : (
            <div className="flex items-center gap-2 rounded-md border border-[#B91C1C] bg-[#FEF2F2] px-3 py-1.5 text-xs">
              <span className="font-semibold text-[#B91C1C]">
                Delete all local reports &amp; keys?
              </span>
              <button
                type="button"
                onClick={handleConfirmWipe}
                className="min-h-11 rounded bg-[#B91C1C] px-3 py-1.5 font-semibold text-white hover:bg-red-800"
              >
                Confirm Wipe
              </button>
              <button
                type="button"
                onClick={() => setConfirmWipe(false)}
                className="min-h-11 rounded border border-[#8A99AD] bg-white px-2.5 py-1.5 font-semibold text-[#0F172A]"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Track 5E Feedback Loop: Anonymous Receipt ID Status Tracker */}
      <section className="rounded-lg border border-[#DCE3EE] bg-white p-5 shadow-2xs">
        <h2 className="text-sm font-semibold text-[#0F172A]">
          Track Report Receipt &amp; Handling Status (Anonymous Feedback Loop)
        </h2>
        <p className="mt-0.5 text-xs text-[#526077]">
          Enter any report receipt ID to check whether it was received by the
          Situation Room and how supervisors handled it—without logging in or
          revealing your identity.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            checkReportStatus(receiptLookupId, true);
          }}
          className="mt-3 flex flex-wrap gap-2"
        >
          <div className="relative min-w-[220px] flex-1">
            <Search
              className="pointer-events-none absolute top-3.5 left-3 h-4 w-4 text-[#526077]"
              aria-hidden="true"
            />
            <label htmlFor="receipt-lookup-input" className="sr-only">
              Report receipt ID
            </label>
            <input
              id="receipt-lookup-input"
              type="text"
              value={receiptLookupId}
              onChange={(e) => setReceiptLookupId(e.target.value)}
              placeholder="Enter report receipt ID (e.g. ZE-LA-011-08-024-…)"
              className="tabular-mono min-h-11 w-full rounded-md border border-[#8A99AD] bg-white py-2 pr-3 pl-9 text-xs text-[#0F172A] placeholder-[#526077]"
            />
          </div>
          <button
            type="submit"
            disabled={!receiptLookupId.trim() || Boolean(loadingStatusId)}
            className="min-h-11 rounded-md border border-[#1E40AF] bg-[#EFF6FF] px-4 py-2 text-xs font-semibold text-[#1E40AF] hover:bg-[#DBEAFE] disabled:opacity-50"
          >
            Check Status
          </button>
        </form>

        {standaloneLookupResult && (
          <div className="mt-3 rounded-md border border-[#DCE3EE] bg-[#F5F7FA] p-3.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="tabular-mono font-semibold text-[#0F172A]">
                {standaloneLookupResult.id}
              </span>
              <span
                className={`rounded border px-2 py-0.5 font-semibold ${
                  standaloneLookupResult.found
                    ? "border-[#6EE7B7] bg-[#ECFDF5] text-[#0F6E4B]"
                    : "border-[#FCD34D] bg-[#FFFBEB] text-[#9A4B06]"
                }`}
              >
                {standaloneLookupResult.stageLabel}
              </span>
            </div>
            {standaloneLookupResult.timeline && (
              <ol className="mt-3 grid gap-2 sm:grid-cols-4">
                {standaloneLookupResult.timeline.map((item) => (
                  <li
                    key={item.step}
                    className={`rounded border p-2.5 ${
                      item.completed
                        ? "border-[#6EE7B7] bg-white text-[#0F172A]"
                        : "border-[#DCE3EE] bg-[#F8FAFC] text-[#526077]"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-semibold">
                      {item.completed ? (
                        <CheckCircle2
                          className="h-3.5 w-3.5 shrink-0 text-[#0F6E4B]"
                          aria-hidden="true"
                        />
                      ) : (
                        <Clock
                          className="h-3.5 w-3.5 shrink-0 text-[#9A4B06]"
                          aria-hidden="true"
                        />
                      )}
                      <span>{item.step}</span>
                    </div>
                    <p className="mt-1 text-xs text-[#526077]">{item.detail}</p>
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}
      </section>

      {wipeFeedback && (
        <div
          role="status"
          className="rounded-md border border-[#6EE7B7] bg-[#ECFDF5] px-4 py-3 text-sm font-medium text-[#0F6E4B]"
        >
          {wipeFeedback}
        </div>
      )}

      <div className="divide-y divide-[#DCE3EE] overflow-hidden rounded-lg border border-[#DCE3EE] bg-white shadow-2xs">
        {outboxRecords.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#526077]">
            No saved field reports on this device yet. Record an observation in{" "}
            <button
              type="button"
              onClick={onGoToCapture}
              className="font-semibold text-[#1E40AF] underline underline-offset-2"
            >
              Field Capture
            </button>{" "}
            to save it securely here.
          </div>
        ) : (
          outboxRecords.map((rec) => {
            const statusLabel =
              rec.syncStatus === "SYNCED_SITUATION_ROOM"
                ? "Sent to Situation Room"
                : rec.syncStatus === "SMS_HEARTBEAT_ANCHORED"
                ? "SMS Backup Sent"
                : "Saved Encrypted on Phone";
            const liveStatus = statusById[rec.id];
            return (
              <div key={rec.id} className="space-y-3 p-5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-4 min-w-0 max-w-full">
                  <div className="min-w-0 max-w-full space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span
                        translate="no"
                        className="tabular-mono text-sm font-semibold text-[#0F172A] break-all"
                      >
                        {rec.id}
                      </span>
                      <span
                        className={`rounded border px-2 py-0.5 text-xs font-semibold ${
                          rec.syncStatus === "SYNCED_SITUATION_ROOM"
                            ? "border-[#6EE7B7] bg-[#ECFDF5] text-[#0F6E4B]"
                            : "border-[#FCD34D] bg-[#FFFBEB] text-[#9A4B06]"
                        }`}
                      >
                        {statusLabel}
                      </span>
                    </div>
                    <details className="text-xs text-[#526077]">
                      <summary className="cursor-pointer font-medium text-[#334155] hover:text-[#1E40AF]">
                        Technical Encryption Details (AES-GCM-256)
                      </summary>
                      <div
                        translate="no"
                        className="tabular-mono mt-1 break-all text-xs text-[#526077]"
                      >
                        IV: {rec.ivHex} | Ciphertext:{" "}
                        {rec.ciphertextHex.slice(0, 28)}… (
                        {numberFormatter.format(rec.ciphertextHex.length / 2)}{" "}
                        bytes)
                      </div>
                    </details>
                  </div>

                  <div className="flex flex-1 flex-wrap items-center justify-end gap-2 min-w-0 max-w-full">
                    <button
                      type="button"
                      onClick={() => checkReportStatus(rec.id, false)}
                      disabled={loadingStatusId === rec.id}
                      className="flex min-h-11 min-w-[44px] items-center gap-1.5 rounded-md border border-[#0F6E4B] bg-[#ECFDF5] px-3 py-2 text-xs font-semibold text-[#0F6E4B] hover:bg-[#D1FAE5]"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {loadingStatusId === rec.id
                          ? "Checking…"
                          : "Check Handling Status"}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(rec.smsPayload160);
                        setCopiedSmsId(rec.id);
                        setTimeout(() => setCopiedSmsId(null), 2000);
                      }}
                      className="flex min-h-11 min-w-[44px] items-center gap-1.5 rounded-md border border-[#8A99AD] bg-white px-3 py-2 text-xs font-semibold text-[#0F172A] hover:bg-[#EDF1F7]"
                    >
                      {copiedSmsId === rec.id ? (
                        <>
                          <Check
                            className="h-3.5 w-3.5 text-[#0F6E4B]"
                            aria-hidden="true"
                          />
                          <span>Copied SMS</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Copy SMS ({rec.smsPayload160.length}/160)</span>
                        </>
                      )}
                    </button>

                    <a
                      href={`sms:?body=${encodeURIComponent(rec.smsPayload160)}`}
                      className="flex min-h-11 min-w-[44px] items-center gap-1.5 rounded-md border border-[#1E40AF] bg-[#EFF6FF] px-3 py-2 text-xs font-semibold text-[#1E40AF] hover:bg-[#DBEAFE]"
                    >
                      <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Send via SMS</span>
                    </a>

                    <button
                      type="button"
                      aria-label={`Delete report ${rec.id} from local outbox`}
                      onClick={() => onDeleteRecord(rec.id)}
                      className="flex min-h-11 min-w-[44px] items-center gap-1.5 rounded-md border border-[#FCA5A5] bg-white px-3 py-2 text-xs font-semibold text-[#B91C1C] hover:bg-[#FEF2F2]"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>

                {liveStatus && (
                  <div className="rounded-md border border-[#DCE3EE] bg-[#F5F7FA] p-3">
                    <div className="font-semibold text-[#0F172A]">
                      Situation Room Status: {liveStatus.stageLabel}
                    </div>
                    {liveStatus.timeline && (
                      <ol className="mt-2 grid gap-2 sm:grid-cols-4">
                        {liveStatus.timeline.map((item) => (
                          <li
                            key={item.step}
                            className={`rounded border p-2 ${
                              item.completed
                                ? "border-[#6EE7B7] bg-white text-[#0F172A]"
                                : "border-[#DCE3EE] bg-[#F8FAFC] text-[#526077]"
                            }`}
                          >
                            <div className="flex items-center gap-1 font-semibold">
                              {item.completed ? (
                                <CheckCircle2
                                  className="h-3.5 w-3.5 text-[#0F6E4B]"
                                  aria-hidden="true"
                                />
                              ) : (
                                <Clock
                                  className="h-3.5 w-3.5 text-[#9A4B06]"
                                  aria-hidden="true"
                                />
                              )}
                              <span>{item.step}</span>
                            </div>
                            <div className="mt-0.5 text-xs text-[#526077]">
                              {item.detail}
                            </div>
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
