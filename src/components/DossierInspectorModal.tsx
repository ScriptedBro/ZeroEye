"use client";

import React, { useEffect, useRef } from "react";
import { ZeroEyeDossier } from "@/types/zeroeye";
import { Download, X } from "lucide-react";

interface DossierInspectorModalProps {
  dossier: ZeroEyeDossier | null;
  onClose: () => void;
}

const dateFormatter = new Intl.DateTimeFormat("en-NG", {
  dateStyle: "medium",
  timeStyle: "medium",
});

export function DossierInspectorModal({
  dossier,
  onClose,
}: DossierInspectorModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (dossier && !dialog.open) {
      dialog.showModal();
    } else if (!dossier && dialog.open) {
      dialog.close();
    }
  }, [dossier]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      const _choice = dialog.returnValue;
      dialog.returnValue = "";
      onClose();
    };
    dialog.addEventListener("close", handleClose);
    return () => dialog.removeEventListener("close", handleClose);
  }, [onClose]);

  const handleExportManifest = () => {
    if (!dossier) return;
    const blob = new Blob([JSON.stringify(dossier, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${dossier.id}.zeroeye.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <dialog
      ref={dialogRef}
      id="dossier-inspector-dialog"
      aria-labelledby="inspector-dialog-title"
      {...({ closedby: "any" } as React.DialogHTMLAttributes<HTMLDialogElement>)}
      className="m-auto w-full max-w-4xl border border-[#DCE3EE] bg-white p-0 text-[#0F172A] shadow-xl"
    >
      {dossier && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DCE3EE] bg-[#F5F7FA] px-6 py-4">
            <div>
              <h2
                id="inspector-dialog-title"
                translate="no"
                className="tabular-mono text-base font-semibold text-[#0F172A]"
              >
                {dossier.id}
              </h2>
              <p className="text-xs text-[#526077]">
                <span translate="no">{dossier.pollingUnit.code}</span> in{" "}
                {dossier.pollingUnit.ward}, {dossier.pollingUnit.state}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleExportManifest}
                className="flex min-h-11 items-center gap-2 border border-[#8A99AD] bg-white px-3.5 py-2 text-xs font-semibold text-[#0F172A] transition-colors hover:bg-[#EDF1F7]"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Export JSON Manifest
              </button>
              <form method="dialog">
                <button
                  value="close"
                  aria-label="Close cryptographic manifest inspector"
                  className="flex min-h-11 min-w-11 items-center justify-center border border-[#DCE3EE] bg-white text-[#334155] transition-colors hover:bg-[#EDF1F7] hover:text-[#0F172A]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </form>
            </div>
          </div>

          <div className="max-h-[76dvh] grid divide-y divide-[#DCE3EE] overflow-y-auto text-xs lg:grid-cols-12 lg:divide-x lg:divide-y-0">
            {/* Left 5 columns: Evidence Frame & Provenance Steps */}
            <div className="space-y-5 p-6 lg:col-span-5">
              <div className="border border-[#DCE3EE] bg-[#11151C]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={dossier.merkleSeal.redactedImageDataUrl}
                  alt={`Redacted observation frame for ${dossier.pollingUnit.code}`}
                  width={dossier.merkleSeal.pixelDimension.width || 800}
                  height={dossier.merkleSeal.pixelDimension.height || 450}
                  className="block aspect-video w-full object-cover"
                />
                <div className="flex items-center justify-between border-t border-white/10 px-3.5 py-2 text-[11px] text-slate-300">
                  <span>Frame dimensions</span>
                  <span className="tabular-mono">
                    {dossier.merkleSeal.pixelDimension.width} ×{" "}
                    {dossier.merkleSeal.pixelDimension.height} px
                  </span>
                </div>
              </div>

              <div>
                <h3 className="mb-3 text-sm font-semibold text-[#0F172A]">
                  Provenance Sequence
                </h3>
                <ol className="space-y-3 border-s-2 border-[#DCE3EE] ms-2 ps-4">
                  <li>
                    <div className="font-semibold text-[#0F172A]">
                      1. Optical &amp; IMU Sensor Capture
                    </div>
                    <div className="tabular-mono mt-0.5 text-[11px] text-[#526077]">
                      {dateFormatter.format(new Date(dossier.merkleSeal.capturedAtIso))}
                    </div>
                  </li>
                  <li>
                    <div className="font-semibold text-[#0F172A]">
                      2. Browser Groth16 Witness Generation
                    </div>
                    <div className="tabular-mono mt-0.5 text-[11px] text-[#526077]">
                      Completed in {dossier.zkLocation.proveTimeMs}&nbsp;ms with zero GPS
                      export
                    </div>
                  </li>
                  <li>
                    <div className="font-semibold text-[#0F172A]">
                      3. Situation Room Cryptographic Audit
                    </div>
                    <div className="tabular-mono mt-0.5 text-[11px] text-[#526077]">
                      {dossier.verification?.overallStatus === "CRYPTOGRAPHICALLY_VERIFIED"
                        ? `Verified in ${dossier.verification.zkVerifyTimeMs} ms`
                        : dossier.verification?.overallStatus ?? "Pending audit"}
                    </div>
                  </li>
                </ol>
              </div>
            </div>

            {/* Right 7 columns: Groth16 Signals & 8-Leaf SHA-256 Merkle Tree */}
            <div className="space-y-5 p-6 lg:col-span-7">
              <div className="border border-[#DCE3EE] bg-[#F5F7FA] p-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-[#0F172A]">
                    Groth16 Zero-Knowledge Geofence Proof
                  </h3>
                  <span className="tabular-mono rounded border border-[#6EE7B7] bg-[#ECFDF5] px-2 py-0.5 text-[11px] font-medium text-[#0F6E4B]">
                    Signal[0] = {dossier.zkLocation.publicSignals[0]}
                  </span>
                </div>

                <dl className="mt-3 space-y-2 tabular-mono text-[11px]">
                  <div>
                    <dt className="text-[#526077]">Poseidon Nullifier (Signal[1])</dt>
                    <dd translate="no" className="mt-0.5 break-all text-[#0F172A]">
                      {dossier.zkLocation.anonymousNullifier}
                    </dd>
                  </div>
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <div className="border border-[#DCE3EE] bg-white p-2.5">
                      <dt className="text-[#526077]">Latitude Bounds (×10⁶)</dt>
                      <dd translate="no" className="mt-0.5 font-medium text-[#0F172A]">
                        [{dossier.zkLocation.puBoundingBoxScaled.latMin},{" "}
                        {dossier.zkLocation.puBoundingBoxScaled.latMax}]
                      </dd>
                    </div>
                    <div className="border border-[#DCE3EE] bg-white p-2.5">
                      <dt className="text-[#526077]">Longitude Bounds (×10⁶)</dt>
                      <dd translate="no" className="mt-0.5 font-medium text-[#0F172A]">
                        [{dossier.zkLocation.puBoundingBoxScaled.lonMin},{" "}
                        {dossier.zkLocation.puBoundingBoxScaled.lonMax}]
                      </dd>
                    </div>
                  </div>
                </dl>
              </div>

              <div className="border border-[#DCE3EE] bg-[#F5F7FA] p-4">
                <h3 className="text-sm font-semibold text-[#0F172A]">
                  SHA-256 Merkle Seal &amp; GSM Anchor
                </h3>
                <dl className="mt-3 space-y-2 tabular-mono text-[11px]">
                  <div>
                    <dt className="text-[#526077]">ECDSA P-256 Signed Merkle Root</dt>
                    <dd translate="no" className="mt-0.5 break-all font-medium text-[#0F172A]">
                      {dossier.merkleSeal.merkleRoot}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#526077]">Unredacted Tensor SHA-256 Digest</dt>
                    <dd translate="no" className="mt-0.5 break-all text-[#334155]">
                      {dossier.merkleSeal.rawPixelTensorHash}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#526077]">160-Character Base64 GSM SMS Anchor</dt>
                    <dd
                      translate="no"
                      className="mt-0.5 break-all border border-[#DCE3EE] bg-white p-2 text-[#0F172A]"
                    >
                      {dossier.smsAnchor.smsPayload160}
                    </dd>
                  </div>
                </dl>

                <div className="mt-3 max-h-40 space-y-1 overflow-y-auto border-t border-[#DCE3EE] pt-2.5 tabular-mono text-[11px]">
                  {dossier.merkleSeal.leaves.map((leaf) => (
                    <div
                      key={leaf.index}
                      className="flex items-center justify-between border border-[#DCE3EE] bg-white px-2.5 py-1.5"
                    >
                      <span className="font-medium text-[#0F172A]">
                        Leaf {leaf.index}
                      </span>
                      <span translate="no" className="max-w-[320px] truncate text-[#334155]">
                        0x{leaf.leafHashHex}
                      </span>
                      <span className="text-[#526077]">{leaf.timestampMs}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </dialog>
  );
}
