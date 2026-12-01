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
      className="m-auto w-[calc(100vw-1.5rem)] max-w-4xl max-h-[90dvh] border-2 border-[#16241d] bg-[#fbf9f3] p-0 text-[#16241d] shadow-[6px_6px_0_#16241d]"
    >
      {dossier && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-[#16241d] bg-[#f3eee2] px-6 py-4">
            <div>
              <p className="tabular-mono text-[10px] font-bold tracking-wider text-[#4a5b52] uppercase">
                Archival Cryptographic Manifest
              </p>
              <h2
                id="inspector-dialog-title"
                translate="no"
                className="tabular-mono text-base font-bold text-[#16241d]"
              >
                {dossier.id}
              </h2>
              <p className="text-xs text-[#4a5b52]">
                <span translate="no" className="font-semibold text-[#16241d]">
                  {dossier.pollingUnit.code}
                </span>{" "}
                in {dossier.pollingUnit.ward}, {dossier.pollingUnit.state}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleExportManifest}
                className="btn-tactile-primary flex min-h-11 items-center gap-2 px-3.5 py-2 text-xs"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Export JSON Manifest
              </button>
              <form method="dialog">
                <button
                  value="close"
                  aria-label="Close cryptographic manifest inspector"
                  className="btn-tactile-paper flex min-h-11 min-w-11 items-center justify-center"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </form>
            </div>
          </div>

          <div className="max-h-[76dvh] grid divide-y-2 divide-[#16241d] overflow-y-auto text-xs lg:grid-cols-12 lg:divide-x-2 lg:divide-y-0">
            {/* Left 5 columns: Evidence Frame & Provenance Steps */}
            <div className="space-y-5 p-6 lg:col-span-5">
              <div className="border-2 border-[#16241d] bg-[#141918]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={dossier.merkleSeal.redactedImageDataUrl}
                  alt={`Redacted observation frame for ${dossier.pollingUnit.code}`}
                  width={dossier.merkleSeal.pixelDimension.width || 800}
                  height={dossier.merkleSeal.pixelDimension.height || 450}
                  className="block aspect-video w-full object-cover"
                />
                <div className="flex items-center justify-between border-t border-[#fbf9f3]/15 px-3.5 py-2 text-[11px] text-[#d7d2c4]">
                  <span>Frame dimensions</span>
                  <span className="tabular-mono">
                    {dossier.merkleSeal.pixelDimension.width} ×{" "}
                    {dossier.merkleSeal.pixelDimension.height} px
                  </span>
                </div>
              </div>

              <div>
                <h3 className="font-editorial mb-3 text-base font-bold text-[#16241d]">
                  Provenance Sequence
                </h3>
                <ol className="ms-2 space-y-3 border-s-2 border-[#16241d] ps-4">
                  <li>
                    <div className="font-bold text-[#16241d]">
                      1. Optical &amp; IMU Sensor Capture
                    </div>
                    <div className="tabular-mono mt-0.5 text-[11px] text-[#4a5b52]">
                      {dateFormatter.format(
                        new Date(dossier.merkleSeal.capturedAtIso)
                      )}
                    </div>
                  </li>
                  <li>
                    <div className="font-bold text-[#16241d]">
                      2. Browser Groth16 Witness Generation
                    </div>
                    <div className="tabular-mono mt-0.5 text-[11px] text-[#4a5b52]">
                      Completed in {dossier.zkLocation.proveTimeMs}&nbsp;ms with
                      zero GPS export
                    </div>
                  </li>
                  <li>
                    <div className="font-bold text-[#16241d]">
                      3. Situation Room Cryptographic Audit
                    </div>
                    <div className="tabular-mono mt-0.5 text-[11px] text-[#4a5b52]">
                      {dossier.verification?.overallStatus ===
                      "CRYPTOGRAPHICALLY_VERIFIED"
                        ? `Verified in ${dossier.verification.zkVerifyTimeMs} ms`
                        : dossier.verification?.overallStatus ?? "Pending audit"}
                    </div>
                  </li>
                </ol>
              </div>
            </div>

            {/* Right 7 columns: Groth16 Signals & 8-Leaf SHA-256 Merkle Tree */}
            <div className="space-y-5 p-6 lg:col-span-7">
              <div className="border-2 border-[#16241d] bg-[#f3eee2] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-editorial text-base font-bold text-[#16241d]">
                    Groth16 Zero-Knowledge Geofence Proof
                  </h3>
                  <span className="tabular-mono border border-[#116a43] bg-[#e7f4ec] px-2 py-0.5 text-[11px] font-bold text-[#116a43]">
                    Signal[0] = {dossier.zkLocation.publicSignals[0]}
                  </span>
                </div>

                <dl className="tabular-mono mt-3 space-y-2 text-[11px]">
                  <div>
                    <dt className="text-[#4a5b52]">
                      Poseidon Nullifier (Signal[1])
                    </dt>
                    <dd
                      translate="no"
                      className="mt-0.5 break-all text-[#16241d]"
                    >
                      {dossier.zkLocation.anonymousNullifier}
                    </dd>
                  </div>
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <div className="border-2 border-[#16241d]/30 bg-[#fbf9f3] p-2.5">
                      <dt className="text-[#4a5b52]">Latitude Bounds (×10⁶)</dt>
                      <dd
                        translate="no"
                        className="mt-0.5 font-bold text-[#16241d]"
                      >
                        [{dossier.zkLocation.puBoundingBoxScaled.latMin},{" "}
                        {dossier.zkLocation.puBoundingBoxScaled.latMax}]
                      </dd>
                    </div>
                    <div className="border-2 border-[#16241d]/30 bg-[#fbf9f3] p-2.5">
                      <dt className="text-[#4a5b52]">Longitude Bounds (×10⁶)</dt>
                      <dd
                        translate="no"
                        className="mt-0.5 font-bold text-[#16241d]"
                      >
                        [{dossier.zkLocation.puBoundingBoxScaled.lonMin},{" "}
                        {dossier.zkLocation.puBoundingBoxScaled.lonMax}]
                      </dd>
                    </div>
                  </div>
                </dl>
              </div>

              <div className="border-2 border-[#16241d] bg-[#f3eee2] p-4">
                <h3 className="font-editorial text-base font-bold text-[#16241d]">
                  SHA-256 Merkle Seal &amp; GSM Anchor
                </h3>
                <dl className="tabular-mono mt-3 space-y-2 text-[11px]">
                  <div>
                    <dt className="text-[#4a5b52]">
                      ECDSA P-256 Signed Merkle Root
                    </dt>
                    <dd
                      translate="no"
                      className="mt-0.5 break-all font-bold text-[#16241d]"
                    >
                      {dossier.merkleSeal.merkleRoot}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#4a5b52]">
                      Unredacted Tensor SHA-256 Digest
                    </dt>
                    <dd
                      translate="no"
                      className="mt-0.5 break-all text-[#16241d]"
                    >
                      {dossier.merkleSeal.rawPixelTensorHash}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#4a5b52]">
                      160-Character Base64 GSM SMS Anchor
                    </dt>
                    <dd
                      translate="no"
                      className="mt-0.5 break-all border-2 border-[#16241d]/30 bg-[#fbf9f3] p-2 text-[#16241d]"
                    >
                      {dossier.smsAnchor.smsPayload160}
                    </dd>
                  </div>
                </dl>

                <div className="tabular-mono mt-3 max-h-40 space-y-1.5 overflow-y-auto border-t-2 border-dashed border-[#16241d]/25 pt-2.5 text-[11px]">
                  {dossier.merkleSeal.leaves.map((leaf) => (
                    <div
                      key={leaf.index}
                      className="flex items-center justify-between border border-[#16241d]/25 bg-[#fbf9f3] px-2.5 py-1.5"
                    >
                      <span className="font-bold text-[#16241d]">
                        Leaf {leaf.index}
                      </span>
                      <span
                        translate="no"
                        className="max-w-[320px] truncate text-[#4a5b52]"
                      >
                        0x{leaf.leafHashHex}
                      </span>
                      <span className="text-[#4a5b52]">{leaf.timestampMs}</span>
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
