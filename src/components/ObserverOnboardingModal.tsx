"use client";

import React, { useEffect, useRef, useState } from "react";
import { AuthSession, PollingUnit } from "@/types/zeroeye";
import { PUBLIC_POLLING_UNITS } from "@/lib/data/polling-units";
import {
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Compass,
  MapPin,
  Radio,
  ShieldCheck,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";

interface ObserverOnboardingModalProps {
  isOpen: boolean;
  onClose: () => void;
  onComplete: () => void;
  authSession: AuthSession | null;
  selectedPu: PollingUnit;
  onSelectPu: (pu: PollingUnit) => void;
  cameraActive: boolean;
  onStartCamera: () => Promise<void>;
  gpsStatus: string;
  gpsVerifiedInside: boolean;
  onVerifyGps: () => void;
  onRequestMotion: () => Promise<void>;
  isOnline: boolean;
}

export function ObserverOnboardingModal({
  isOpen,
  onClose,
  onComplete,
  authSession,
  selectedPu,
  onSelectPu,
  cameraActive,
  onStartCamera,
  gpsStatus,
  gpsVerifiedInside,
  onVerifyGps,
  onRequestMotion,
  isOnline,
}: ObserverOnboardingModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [motionChecked, setMotionChecked] = useState<boolean>(false);
  const [swReady, setSwReady] = useState<boolean>(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) {
      setStep(1);
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = "";
      onClose();
    };
    dialog.addEventListener("close", handleClose);
    return () => dialog.removeEventListener("close", handleClose);
  }, [onClose]);

  useEffect(() => {
    if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
      navigator.serviceWorker
        .getRegistration()
        .then((reg) => setSwReady(Boolean(reg)))
        .catch(() => setSwReady(false));
    }
  }, [isOpen]);

  const handleMotionCheck = async () => {
    await onRequestMotion();
    setMotionChecked(true);
  };

  return (
    <dialog
      ref={dialogRef}
      id="observer-onboarding-dialog"
      aria-labelledby="onboarding-dialog-title"
      className="m-auto w-full max-w-xl rounded-lg border border-[#DCE3EE] bg-white p-0 text-[#0F172A] shadow-xl"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-3 border-b border-[#DCE3EE] bg-[#F5F7FA] px-5 py-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="tabular-mono rounded border border-[#1E40AF]/25 bg-[#EFF6FF] px-2 py-0.5 text-[11px] font-semibold text-[#1E40AF]">
              Step {step} of 3
            </span>
            <span className="text-xs font-medium text-[#526077]">
              Observer Pre-Flight Check
            </span>
          </div>
          <h2
            id="onboarding-dialog-title"
            className="font-editorial mt-1 text-lg font-semibold text-[#0F172A]"
          >
            {step === 1 && "Confirm Accreditation & Polling Unit"}
            {step === 2 && "Check Camera, Location & Sensors"}
            {step === 3 && "Offline & Privacy Readiness"}
          </h2>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Skip pre-flight check"
          className="flex min-h-11 min-w-11 items-center justify-center rounded-md border border-[#DCE3EE] bg-white text-[#334155] transition-colors hover:bg-[#EDF1F7] hover:text-[#0F172A]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Step progress bar */}
      <div className="grid grid-cols-3 gap-1 bg-[#EDF1F7] px-5 py-2">
        {[1, 2, 3].map((s) => (
          <div
            key={s}
            className={`h-1.5 rounded-full transition-colors ${
              s <= step ? "bg-[#1E40AF]" : "bg-[#DCE3EE]"
            }`}
          />
        ))}
      </div>

      {/* Body */}
      <div className="max-h-[65dvh] overflow-y-auto p-5 text-xs">
        {step === 1 && (
          <div className="space-y-4">
            <div className="rounded-md border border-[#DCE3EE] bg-[#F5F7FA] p-4">
              <div className="text-[11px] font-semibold text-[#526077]">
                Accredited Observer Credential
              </div>
              <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold text-[#0F172A]">
                    {authSession?.name ?? "Field Observer"}
                  </div>
                  <div className="text-xs text-[#526077]">
                    {authSession?.organization ?? "Independent Civic Observer"}
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 rounded border border-[#6EE7B7] bg-[#ECFDF5] px-2.5 py-1 text-[11px] font-semibold text-[#0F6E4B]">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Accredited
                </span>
              </div>
            </div>

            <div>
              <label
                htmlFor="onboarding-pu-select"
                className="mb-1.5 block text-xs font-semibold text-[#0F172A]"
              >
                Select Your Assigned Polling Unit
              </label>
              <select
                id="onboarding-pu-select"
                value={selectedPu.id}
                onChange={(e) => {
                  const found = PUBLIC_POLLING_UNITS.find(
                    (p) => p.id === e.target.value
                  );
                  if (found) onSelectPu(found);
                }}
                className="min-h-11 w-full rounded-md border border-[#8A99AD] bg-white px-3 py-2 text-xs font-medium text-[#0F172A]"
              >
                {PUBLIC_POLLING_UNITS.map((pu) => (
                  <option key={pu.id} value={pu.id}>
                    {pu.code} — {pu.name} ({pu.state})
                  </option>
                ))}
              </select>
              <p className="mt-1.5 text-[11px] leading-relaxed text-[#526077]">
                Your exact GPS coordinates stay on this phone. ZeroEye only
                confirms you are inside the 150m perimeter of{" "}
                <span className="font-semibold text-[#0F172A]">
                  {selectedPu.name}
                </span>
                .
              </p>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-3">
            <p className="text-xs leading-relaxed text-[#334155]">
              Grant permissions once before polls open so you can capture and
              seal observations without delays.
            </p>

            {/* Camera check */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#DCE3EE] bg-white p-3.5">
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-[#EFF6FF] text-[#1E40AF]">
                  <Camera className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <div className="font-semibold text-[#0F172A]">
                    Camera Access
                  </div>
                  <div className="text-[11px] text-[#526077]">
                    {cameraActive
                      ? "Live camera active and ready to snap photos."
                      : "Test your rear camera (or load photos later)."}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={onStartCamera}
                className={`min-h-11 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors ${
                  cameraActive
                    ? "border border-[#6EE7B7] bg-[#ECFDF5] text-[#0F6E4B]"
                    : "bg-[#1E40AF] text-white hover:bg-[#1E3A8A]"
                }`}
              >
                {cameraActive ? "Camera Ready" : "Enable Camera"}
              </button>
            </div>

            {/* GPS check */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#DCE3EE] bg-white p-3.5">
              <div className="flex items-start gap-3 min-w-0 flex-1">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-[#EFF6FF] text-[#1E40AF]">
                  <MapPin className="h-4 w-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className="font-semibold text-[#0F172A]">
                    Polling Unit Location Check
                  </div>
                  <div className="truncate text-[11px] text-[#526077]">
                    {gpsStatus}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={onVerifyGps}
                className={`min-h-11 shrink-0 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors ${
                  gpsVerifiedInside
                    ? "border border-[#6EE7B7] bg-[#ECFDF5] text-[#0F6E4B]"
                    : "border border-[#8A99AD] bg-white text-[#0F172A] hover:bg-[#EDF1F7]"
                }`}
              >
                {gpsVerifiedInside ? "Location Verified" : "Check Location"}
              </button>
            </div>

            {/* Motion sensor check */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#DCE3EE] bg-white p-3.5">
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-[#EFF6FF] text-[#1E40AF]">
                  <Compass className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <div className="font-semibold text-[#0F172A]">
                    Anti-Recapture Motion Sensor
                  </div>
                  <div className="text-[11px] text-[#526077]">
                    {motionChecked
                      ? "Device motion liveness enabled."
                      : "Confirms handheld capture (required on iOS Safari)."}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={handleMotionCheck}
                className={`min-h-11 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors ${
                  motionChecked
                    ? "border border-[#6EE7B7] bg-[#ECFDF5] text-[#0F6E4B]"
                    : "border border-[#8A99AD] bg-white text-[#0F172A] hover:bg-[#EDF1F7]"
                }`}
              >
                {motionChecked ? "Sensor Enabled" : "Enable Sensor"}
              </button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-3.5">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-md border border-[#DCE3EE] bg-[#F5F7FA] p-3.5">
                <div className="flex items-center gap-2 font-semibold text-[#0F172A]">
                  {isOnline ? (
                    <Wifi className="h-4 w-4 text-[#0F6E4B]" aria-hidden="true" />
                  ) : (
                    <WifiOff className="h-4 w-4 text-[#9A4B06]" aria-hidden="true" />
                  )}
                  <span>{isOnline ? "Online Now" : "Offline Mode Active"}</span>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-[#526077]">
                  {swReady
                    ? "Offline cache is active. You can reload and record reports without internet."
                    : "Reports are saved securely on this device even if signal drops."}
                </p>
              </div>

              <div className="rounded-md border border-[#DCE3EE] bg-[#F5F7FA] p-3.5">
                <div className="flex items-center gap-2 font-semibold text-[#0F172A]">
                  <Radio className="h-4 w-4 text-[#1E40AF]" aria-hidden="true" />
                  <span>160-Char SMS Backup</span>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-[#526077]">
                  If mobile data is unavailable, send the 160-character SMS
                  timestamp from Saved Reports and sync photos later.
                </p>
              </div>
            </div>

            <div className="rounded-md border border-[#6EE7B7] bg-[#ECFDF5] p-3.5 text-[#0F6E4B]">
              <div className="font-semibold">
                Field Capture Workflow (Snap → Mask → Submit)
              </div>
              <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-[11px]">
                <li>
                  Tap <strong>Live Camera</strong>, then{" "}
                  <strong>Snap Photo to Mask</strong> to freeze the frame.
                </li>
                <li>
                  Drag privacy boxes over any bystander faces or voter cards.
                </li>
                <li>
                  Choose the Electoral Act category, dictate or type notes, and
                  tap <strong>Submit Secured Observation</strong>.
                </li>
              </ol>
            </div>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#DCE3EE] bg-[#F5F7FA] px-5 py-3.5">
        <button
          type="button"
          onClick={onClose}
          className="min-h-11 rounded-md px-3 py-2 text-xs font-medium text-[#526077] transition-colors hover:text-[#0F172A]"
        >
          Skip Pre-Flight
        </button>

        <div className="flex items-center gap-2">
          {step > 1 && (
            <button
              type="button"
              onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
              className="flex min-h-11 items-center gap-1 rounded-md border border-[#8A99AD] bg-white px-3.5 py-2 text-xs font-semibold text-[#0F172A] transition-colors hover:bg-[#EDF1F7]"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              <span>Back</span>
            </button>
          )}

          {step < 3 ? (
            <button
              type="button"
              onClick={() => setStep((s) => (s === 1 ? 2 : 3))}
              className="flex min-h-11 items-center gap-1 rounded-md bg-[#1E40AF] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1E3A8A]"
            >
              <span>Continue</span>
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onComplete}
              className="flex min-h-11 items-center gap-1.5 rounded-md bg-[#0F6E4B] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#0B5A3D]"
            >
              <Check className="h-4 w-4" aria-hidden="true" />
              <span>Enter Field Capture</span>
            </button>
          )}
        </div>
      </div>
    </dialog>
  );
}
