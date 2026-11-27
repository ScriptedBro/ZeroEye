"use client";

import React, { useEffect, useRef } from "react";
import { X } from "lucide-react";

interface LimitationsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function LimitationsModal({ isOpen, onClose }: LimitationsModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      const _choice = dialog.returnValue;
      dialog.returnValue = "";
      onClose();
    };

    dialog.addEventListener("close", handleClose);

    let cleanupLightDismiss: (() => void) | undefined;
    if (!("closedBy" in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const isOutside = (e: PointerEvent) => {
        const r = dialog.getBoundingClientRect();
        return (
          e.clientX < r.left ||
          e.clientX > r.right ||
          e.clientY < r.top ||
          e.clientY > r.bottom
        );
      };
      const onPointerDown = (e: PointerEvent) => {
        pressedOutside = isOutside(e);
      };
      const onPointerUp = (e: PointerEvent) => {
        if (pressedOutside && isOutside(e)) {
          dialog.close();
        }
      };
      dialog.addEventListener("pointerdown", onPointerDown);
      dialog.addEventListener("pointerup", onPointerUp);
      cleanupLightDismiss = () => {
        dialog.removeEventListener("pointerdown", onPointerDown);
        dialog.removeEventListener("pointerup", onPointerUp);
      };
    }

    return () => {
      dialog.removeEventListener("close", handleClose);
      cleanupLightDismiss?.();
    };
  }, [onClose]);

  return (
    <dialog
      ref={dialogRef}
      id="limitations-dialog"
      aria-labelledby="limitations-dialog-title"
      {...({ closedby: "any" } as React.DialogHTMLAttributes<HTMLDialogElement>)}
      className="m-auto w-full max-w-3xl border border-[#DCE3EE] bg-white p-0 text-[#0F172A] shadow-xl"
    >
      <div className="flex items-center justify-between border-b border-[#DCE3EE] bg-[#F5F7FA] px-6 py-4">
        <div>
          <h2
            id="limitations-dialog-title"
            className="font-editorial text-xl font-semibold text-[#0F172A]"
          >
            System Boundaries, Failure Modes &amp; Responsible AI Safeguards
          </h2>
          <p className="mt-0.5 text-sm text-[#526077]">
            Operational constraints disclosed for accredited election observation teams
          </p>
        </div>
        <form method="dialog">
          <button
            value="close"
            aria-label="Close system boundaries dialog"
            className="flex min-h-11 min-w-11 items-center justify-center border border-[#DCE3EE] bg-white text-[#334155] transition-colors hover:bg-[#EDF1F7] hover:text-[#0F172A]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </form>
      </div>

      <div className="max-h-[76dvh] divide-y divide-[#DCE3EE] overflow-y-auto text-sm">
        <div className="grid divide-y divide-[#DCE3EE] sm:grid-cols-2 sm:divide-x sm:divide-y-0">
          <div className="p-6">
            <h3 className="font-semibold text-[#0F172A]">
              GNSS Spoofing on Rooted Endpoints
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#334155]">
              Rooted handsets can inject mock coordinates into browser geolocation APIs
              before the Groth16 witness is computed.
            </p>
            <p className="mt-3 border-t border-[#DCE3EE] pt-2.5 text-xs text-[#0F6E4B]">
              <strong>Mitigation:</strong> Peer-to-peer observer witness tokens and GNSS
              dilution-of-precision bounds.
            </p>
          </div>

          <div className="p-6">
            <h3 className="font-semibold text-[#0F172A]">
              Optical Screen Recapture
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#334155]">
              Pointing a physical camera at an external monitor playing edited media
              bypasses file-upload blocks.
            </p>
            <p className="mt-3 border-t border-[#DCE3EE] pt-2.5 text-xs text-[#0F6E4B]">
              <strong>Mitigation:</strong> 60&nbsp;Hz accelerometer variance checks paired
              with spatial sub-pixel Moiré frequency detection.
            </p>
          </div>
        </div>

        <div className="grid divide-y divide-[#DCE3EE] sm:grid-cols-2 sm:divide-x sm:divide-y-0">
          <div className="p-6">
            <h3 className="font-semibold text-[#0F172A]">
              Low-Luminance Optical Degradation
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#334155]">
              Evening ballot counting in unlit polling units reduces automated optical
              classification precision.
            </p>
            <p className="mt-3 border-t border-[#DCE3EE] pt-2.5 text-xs text-[#0F6E4B]">
              <strong>Mitigation:</strong> When ONNX triage confidence drops below
              65% (or frame luminance is severely degraded), automated tagging
              abstains and routes the dossier to mandatory human supervisor review.
            </p>
          </div>

          <div className="p-6">
            <h3 className="font-semibold text-[#0F172A]">
              Constrained Handset Memory (&lt;&nbsp;2&nbsp;GB RAM)
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#334155]">
              Entry-level devices cannot hold large vision weights in browser memory
              without background tab eviction.
            </p>
            <p className="mt-3 border-t border-[#DCE3EE] pt-2.5 text-xs text-[#0F6E4B]">
              <strong>Mitigation:</strong> Hardware memory introspection runs only the
              4&nbsp;MB WebCrypto and Circom prover locally on constrained devices.
            </p>
          </div>
        </div>

        <div className="bg-[#F5F7FA] p-6">
          <h3 className="font-semibold text-[#0F172A]">
            Non-Adjudication &amp; Data Protection Mandate
          </h3>
          <ul className="mt-2.5 grid gap-2 text-xs text-[#334155] sm:grid-cols-2">
            <li>
              <strong>Neutral Observational Taxonomy:</strong> Classifications cite
              Electoral Act 2022 procedural sections and never declare election results.
            </li>
            <li>
              <strong>Two-Supervisor Verification Gate:</strong> No field report is
              published to the observatory until two accredited supervisors sign off.
            </li>
            <li>
              <strong>Zero-PII Persistence:</strong> The server stores only Groth16
              proofs, public Polling Unit bounds, and Poseidon nullifiers.
            </li>
            <li>
              <strong>Independent Civic Infrastructure:</strong> Operates strictly on
              public boundary datasets with zero connection to live electoral servers.
            </li>
          </ul>
        </div>
      </div>
    </dialog>
  );
}
