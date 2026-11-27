"use client";

import React, { useState } from "react";
import { EncryptedOutboxRecord } from "@/lib/storage/offline-outbox";
import {
  AlertTriangle,
  Check,
  Copy,
  RefreshCw,
  Trash2,
  Upload,
} from "lucide-react";

const numberFormatter = new Intl.NumberFormat("en-NG");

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
    setWipeFeedback(
      "Local encrypted outbox, AES-GCM vault key, ECDSA device signing key, and session tokens have been wiped from this device."
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[#DCE3EE] bg-white p-5 shadow-2xs">
        <div>
          <h1 className="font-editorial text-xl font-semibold text-[#0F172A]">
            Saved Field Reports &amp; Offline SMS Anchors
          </h1>
          <p className="mt-0.5 text-xs text-[#526077]">
            Reports recorded on this device are encrypted locally with a
            non-extractable AES-GCM-256 key. When mobile data is unavailable,
            send the 160-character SMS timestamp anchor and sync full media
            later.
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
                Shred all local reports &amp; keys?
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

      {wipeFeedback && (
        <div
          role="status"
          className="rounded-md border border-[#6EE7B7] bg-[#ECFDF5] px-4 py-3 text-xs font-medium text-[#0F6E4B]"
        >
          {wipeFeedback}
        </div>
      )}

      <div className="divide-y divide-[#DCE3EE] overflow-hidden rounded-lg border border-[#DCE3EE] bg-white shadow-2xs">
        {outboxRecords.length === 0 ? (
          <div className="p-10 text-center text-xs text-[#526077]">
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
                ? "Synced to Situation Room"
                : rec.syncStatus === "SMS_HEARTBEAT_ANCHORED"
                ? "SMS Timestamp Sent"
                : "Saved Securely on Device";
            return (
              <div
                key={rec.id}
                className="flex flex-wrap items-center justify-between gap-4 p-5 text-xs min-w-0 max-w-full"
              >
                <div className="min-w-0 max-w-full space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span
                      translate="no"
                      className="tabular-mono font-semibold text-[#0F172A] break-all"
                    >
                      {rec.id}
                    </span>
                    <span
                      className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${
                        rec.syncStatus === "SYNCED_SITUATION_ROOM"
                          ? "border-[#6EE7B7] bg-[#ECFDF5] text-[#0F6E4B]"
                          : "border-[#FCD34D] bg-[#FFFBEB] text-[#9A4B06]"
                      }`}
                    >
                      {statusLabel}
                    </span>
                  </div>
                  <details className="text-[11px] text-[#526077]">
                    <summary className="cursor-pointer font-medium text-[#334155] hover:text-[#1E40AF]">
                      Technical Encryption Details (AES-GCM-256)
                    </summary>
                    <div
                      translate="no"
                      className="tabular-mono mt-1 break-all text-[11px] text-[#526077]"
                    >
                      IV: {rec.ivHex} | Ciphertext:{" "}
                      {rec.ciphertextHex.slice(0, 28)}… (
                      {numberFormatter.format(rec.ciphertextHex.length / 2)}{" "}
                      bytes)
                    </div>
                  </details>
                </div>

                <div className="flex flex-1 flex-wrap items-center justify-end gap-2 min-w-0 max-w-full">
                  <div
                    translate="no"
                    className="tabular-mono max-w-full break-all rounded-md border border-[#DCE3EE] bg-[#F5F7FA] px-3 py-2 text-[11px] text-[#0F172A]"
                  >
                    {rec.smsPayload160} ({rec.smsPayload160.length}/160 chars)
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(rec.smsPayload160);
                      setCopiedSmsId(rec.id);
                      setTimeout(() => setCopiedSmsId(null), 2000);
                    }}
                    className="flex min-h-11 min-w-[44px] items-center gap-1.5 rounded-md border border-[#8A99AD] bg-white px-3 py-2 text-xs font-semibold text-[#0F172A] transition-colors hover:bg-[#EDF1F7]"
                  >
                    {copiedSmsId === rec.id ? (
                      <>
                        <Check
                          className="h-3.5 w-3.5 text-[#0F6E4B]"
                          aria-hidden="true"
                        />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Copy SMS Code</span>
                      </>
                    )}
                  </button>
                  <a
                    href={`sms:?body=${encodeURIComponent(rec.smsPayload160)}`}
                    className="flex min-h-11 min-w-[44px] items-center gap-1.5 rounded-md border border-[#1E40AF] bg-[#EFF6FF] px-3 py-2 text-xs font-semibold text-[#1E40AF] transition-colors hover:bg-[#DBEAFE]"
                  >
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Send via SMS</span>
                  </a>
                  <button
                    type="button"
                    aria-label={`Delete report ${rec.id} from local outbox`}
                    onClick={() => onDeleteRecord(rec.id)}
                    className="flex min-h-11 min-w-[44px] items-center gap-1.5 rounded-md border border-[#FCA5A5] bg-white px-3 py-2 text-xs font-semibold text-[#B91C1C] transition-colors hover:bg-[#FEF2F2]"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
