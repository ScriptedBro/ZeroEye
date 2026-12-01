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
    <div className="min-w-0 space-y-5">
      <div className="artifact-sheet flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5">
        <div className="min-w-0">
          <p className="tabular-mono text-[11px] font-bold tracking-wider text-[#4a5b52] uppercase">
            Handset AES-GCM Vault · Track 5E Feedback Loop
          </p>
          <h1 className="font-editorial text-xl font-bold text-[#16241d] sm:text-2xl">
            Saved Reports, SMS Backup &amp; Handling Status
          </h1>
          <p className="mt-1 text-xs text-[#4a5b52] sm:text-sm">
            Reports are encrypted on this phone. Send the 160-character SMS code
            when data fails, check whether the Situation Room received and
            reviewed your report, or wipe this device vault for safety.
          </p>
        </div>

        <div className="grid w-full grid-cols-1 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center sm:gap-2.5">
          <button
            type="button"
            onClick={handleSync}
            disabled={isSyncing}
            className="btn-tactile-primary flex min-h-11 min-w-[44px] items-center justify-center gap-2 px-4 py-2.5 text-xs disabled:opacity-50"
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
              className="flex min-h-11 min-w-[44px] items-center justify-center gap-1.5 border-2 border-[#b82522] bg-[#fdeceb] px-3.5 py-2.5 text-xs font-bold text-[#b82522] transition-colors hover:bg-[#b82522] hover:text-white"
            >
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              <span>Emergency Wipe Vault</span>
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-2 border-2 border-[#b82522] bg-[#fdeceb] px-3 py-1.5 text-xs">
              <span className="font-bold text-[#b82522]">
                Delete all local reports &amp; keys?
              </span>
              <button
                type="button"
                onClick={handleConfirmWipe}
                className="min-h-10 bg-[#b82522] px-3 py-1.5 font-bold text-white hover:bg-red-800"
              >
                Confirm Wipe
              </button>
              <button
                type="button"
                onClick={() => setConfirmWipe(false)}
                className="btn-tactile-paper min-h-10 px-2.5 py-1.5"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Track 5E Feedback Loop: Anonymous Receipt ID Status Tracker */}
      <section className="artifact-sheet-flat p-5">
        <h2 className="font-editorial text-lg font-bold text-[#16241d]">
          Track Report Receipt &amp; Handling Status (Anonymous Feedback Loop)
        </h2>
        <p className="mt-0.5 text-xs text-[#4a5b52]">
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
              className="pointer-events-none absolute top-3.5 left-3 h-4 w-4 text-[#4a5b52]"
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
              className="tabular-mono min-h-11 w-full border-2 border-[#16241d] bg-white py-2 pr-3 pl-9 text-xs text-[#16241d] placeholder-[#4a5b52]"
            />
          </div>
          <button
            type="submit"
            disabled={!receiptLookupId.trim() || Boolean(loadingStatusId)}
            className="btn-tactile-ink min-h-11 px-4 py-2 text-xs disabled:opacity-50"
          >
            Check Status
          </button>
        </form>

        {standaloneLookupResult && (
          <div className="mt-4 border-2 border-[#16241d] bg-[#f3eee2] p-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="tabular-mono font-bold text-[#16241d]">
                {standaloneLookupResult.id}
              </span>
              <span
                className={`rubber-stamp text-[10px] ${
                  standaloneLookupResult.found
                    ? "rubber-stamp-verified"
                    : "rubber-stamp-amber"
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
                    className={`border-2 p-2.5 ${
                      item.completed
                        ? "border-[#116a43] bg-[#fbf9f3] text-[#16241d]"
                        : "border-[#16241d]/25 bg-[#f3eee2] text-[#4a5b52]"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-bold">
                      {item.completed ? (
                        <CheckCircle2
                          className="h-3.5 w-3.5 shrink-0 text-[#116a43]"
                          aria-hidden="true"
                        />
                      ) : (
                        <Clock
                          className="h-3.5 w-3.5 shrink-0 text-[#965307]"
                          aria-hidden="true"
                        />
                      )}
                      <span>{item.step}</span>
                    </div>
                    <p className="mt-1 text-xs text-[#4a5b52]">{item.detail}</p>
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
          className="border-2 border-[#116a43] bg-[#e7f4ec] px-4 py-3 text-sm font-bold text-[#116a43]"
        >
          {wipeFeedback}
        </div>
      )}

      <div className="space-y-4">
        {outboxRecords.length === 0 ? (
          <div className="artifact-sheet-flat ruled-paper p-10 text-center text-sm text-[#4a5b52]">
            No saved field reports on this device yet. Record an observation in{" "}
            <button
              type="button"
              onClick={onGoToCapture}
              className="font-bold text-[#116a43] underline underline-offset-4"
            >
              Field Capture
            </button>{" "}
            to save it securely here.
          </div>
        ) : (
          outboxRecords.map((rec) => {
            const statusLabel =
              rec.syncStatus === "SYNCED_SITUATION_ROOM"
                ? "SENT TO SITUATION ROOM"
                : rec.syncStatus === "SMS_HEARTBEAT_ANCHORED"
                ? "SMS BACKUP SENT"
                : "SAVED ON PHONE";
            const liveStatus = statusById[rec.id];
            return (
              <div key={rec.id} className="artifact-slip space-y-3 p-5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-4 min-w-0 max-w-full">
                  <div className="min-w-0 max-w-full space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span
                        translate="no"
                        className="tabular-mono text-sm font-bold text-[#16241d] break-all"
                      >
                        {rec.id}
                      </span>
                      <span
                        className={`rubber-stamp text-[10px] ${
                          rec.syncStatus === "SYNCED_SITUATION_ROOM"
                            ? "rubber-stamp-verified"
                            : "rubber-stamp-amber"
                        }`}
                      >
                        {statusLabel}
                      </span>
                    </div>
                    <details className="text-xs text-[#4a5b52]">
                      <summary className="cursor-pointer font-bold text-[#16241d] hover:text-[#116a43]">
                        Technical Encryption Details (AES-GCM-256)
                      </summary>
                      <div
                        translate="no"
                        className="tabular-mono mt-1 break-all text-xs text-[#4a5b52]"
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
                      className="flex min-h-11 min-w-[44px] items-center gap-1.5 border-2 border-[#116a43] bg-[#e7f4ec] px-3 py-2 text-xs font-bold text-[#116a43] hover:bg-[#116a43] hover:text-white"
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
                      className="btn-tactile-paper flex min-h-11 min-w-[44px] items-center gap-1.5 px-3 py-2 text-xs"
                    >
                      {copiedSmsId === rec.id ? (
                        <>
                          <Check
                            className="h-3.5 w-3.5 text-[#116a43]"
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
                      className="btn-tactile-primary flex min-h-11 min-w-[44px] items-center gap-1.5 px-3 py-2 text-xs"
                    >
                      <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Send via SMS</span>
                    </a>

                    <button
                      type="button"
                      aria-label={`Delete report ${rec.id} from local outbox`}
                      onClick={() => onDeleteRecord(rec.id)}
                      className="flex min-h-11 min-w-[44px] items-center gap-1.5 border-2 border-[#b82522] bg-[#fbf9f3] px-3 py-2 text-xs font-bold text-[#b82522] hover:bg-[#fdeceb]"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>

                {liveStatus && (
                  <div className="border-2 border-[#16241d] bg-[#f3eee2] p-3.5">
                    <div className="font-bold text-[#16241d]">
                      Situation Room Status: {liveStatus.stageLabel}
                    </div>
                    {liveStatus.timeline && (
                      <ol className="mt-2.5 grid gap-2 sm:grid-cols-4">
                        {liveStatus.timeline.map((item) => (
                          <li
                            key={item.step}
                            className={`border-2 p-2.5 ${
                              item.completed
                                ? "border-[#116a43] bg-[#fbf9f3] text-[#16241d]"
                                : "border-[#16241d]/25 bg-[#f3eee2] text-[#4a5b52]"
                            }`}
                          >
                            <div className="flex items-center gap-1 font-bold">
                              {item.completed ? (
                                <CheckCircle2
                                  className="h-3.5 w-3.5 text-[#116a43]"
                                  aria-hidden="true"
                                />
                              ) : (
                                <Clock
                                  className="h-3.5 w-3.5 text-[#965307]"
                                  aria-hidden="true"
                                />
                              )}
                              <span>{item.step}</span>
                            </div>
                            <div className="mt-0.5 text-xs text-[#4a5b52]">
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
