"use client";

import React, { useEffect, useRef, useState } from "react";
import { AuthSession, PollingUnit } from "@/types/zeroeye";
import {
  getOrCreateDeviceNullifierSecret,
  getOrCreateDeviceSigningKey,
} from "@/lib/crypto/device-keys";
import { PollingUnitSelector } from "./PollingUnitSelector";
import {
  BadgeCheck,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Compass,
  Lock,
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
  onEnrollSession: (session: AuthSession) => void;
  selectedPu: PollingUnit;
  onSelectPu: (pu: PollingUnit) => void;
  onGpsDetected?: (coords: {
    lat: number;
    lon: number;
    accuracy: number;
    pu: PollingUnit;
  }) => void;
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
  onEnrollSession,
  selectedPu,
  onSelectPu,
  onGpsDetected,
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

  const isEnrolled = Boolean(
    authSession &&
      (authSession.userId.startsWith("anon-") ||
        authSession.userId.startsWith("cso-"))
  );
  const [showEnrollForm, setShowEnrollForm] = useState<boolean>(!isEnrolled);
  const [enrollTab, setEnrollTab] = useState<"ANONYMOUS_DEVICE" | "CSO_CODE">(
    "ANONYMOUS_DEVICE"
  );

  // Anonymous observer (default — zero identity collected)
  const [optionalAlias, setOptionalAlias] = useState<string>("");

  // Optional CSO Accreditation Code fields
  const [csoFullName, setCsoFullName] = useState<string>("");
  const [csoOrg, setCsoOrg] = useState<string>("");
  const [csoCode, setCsoCode] = useState<string>("");

  const [isEnrolling, setIsEnrolling] = useState<boolean>(false);
  const [enrollError, setEnrollError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) {
      setStep(1);
      setShowEnrollForm(!isEnrolled);
      setEnrollError(null);
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen, isEnrolled]);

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

  const handleEnrollAnonymous = async () => {
    setEnrollError(null);
    setIsEnrolling(true);
    try {
      // Generate non-extractable ECDSA device key + local-only CSPRNG nullifier secret.
      // Zero voter card numbers, phone numbers, or personal identity collected.
      const [deviceKey] = await Promise.all([
        getOrCreateDeviceSigningKey("observer_ecdsa_device_key"),
        getOrCreateDeviceNullifierSecret(),
      ]);

      const res = await fetch("/api/auth/enroll", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "ANONYMOUS_DEVICE",
          alias: optionalAlias.trim(),
          publicKeyJwk: deviceKey.publicKeyJwk,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setEnrollError(data.error || "Could not create anonymous observer session.");
        return;
      }
      onEnrollSession(data.session);
      setShowEnrollForm(false);
    } catch {
      setEnrollError("Network error during setup. Check your connection.");
    } finally {
      setIsEnrolling(false);
    }
  };

  const handleEnrollCsoCode = async () => {
    setEnrollError(null);
    if (csoFullName.trim().length < 2) {
      setEnrollError("Please enter your observer name or alias.");
      return;
    }
    if (!csoCode.trim()) {
      setEnrollError(
        "Enter your CSO Accreditation Code (e.g., ZE-YIAGA-2026 or ZE-CLEEN-2026)."
      );
      return;
    }

    setIsEnrolling(true);
    try {
      const [deviceKey] = await Promise.all([
        getOrCreateDeviceSigningKey("observer_ecdsa_device_key"),
        getOrCreateDeviceNullifierSecret(),
      ]);

      const res = await fetch("/api/auth/enroll", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "CSO_CODE",
          fullName: csoFullName.trim(),
          organization: csoOrg.trim(),
          accreditationCode: csoCode.trim(),
          publicKeyJwk: deviceKey.publicKeyJwk,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setEnrollError(data.error || "Invalid CSO accreditation code.");
        return;
      }
      onEnrollSession(data.session);
      setShowEnrollForm(false);
    } catch {
      setEnrollError("Network error during accreditation check.");
    } finally {
      setIsEnrolling(false);
    }
  };

  const handleMotionCheck = async () => {
    await onRequestMotion();
    setMotionChecked(true);
  };

  return (
    <dialog
      ref={dialogRef}
      id="observer-onboarding-dialog"
      aria-labelledby="onboarding-dialog-title"
      className="m-auto w-full max-w-2xl rounded-lg border border-[#DCE3EE] bg-white p-0 text-[#0F172A] shadow-xl"
    >
      <div className="flex items-center justify-between gap-3 border-b border-[#DCE3EE] bg-[#F5F7FA] px-5 py-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="tabular-mono rounded border border-[#1E40AF]/25 bg-[#EFF6FF] px-2 py-0.5 text-xs font-semibold text-[#1E40AF]">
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
            {step === 1 && "Start Anonymously & Choose Polling Unit"}
            {step === 2 && "Check Camera, Location & Sensors"}
            {step === 3 && "Offline Backup & Privacy Readiness"}
          </h2>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close pre-flight check"
          className="flex min-h-11 min-w-11 items-center justify-center rounded-md border border-[#DCE3EE] bg-white text-[#334155] transition-colors hover:bg-[#EDF1F7] hover:text-[#0F172A]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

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

      <div className="max-h-[68dvh] overflow-y-auto p-5 text-sm">
        {step === 1 && (
          <div className="space-y-5">
            {!showEnrollForm && authSession ? (
              <div className="rounded-md border border-[#6EE7B7] bg-[#ECFDF5] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0F6E4B]">
                      <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                      <span>Active Observer Session</span>
                    </div>
                    <div className="mt-1 text-sm font-semibold text-[#0F172A]">
                      {authSession.name}
                    </div>
                    <div className="text-xs text-[#334155]">
                      {authSession.organization}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowEnrollForm(true)}
                    className="min-h-11 rounded-md border border-[#0F6E4B]/30 bg-white px-3 py-1.5 text-xs font-semibold text-[#0F6E4B] hover:bg-[#F5F7FA]"
                  >
                    Switch Mode
                  </button>
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-[#DCE3EE] bg-[#F5F7FA] p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-semibold text-[#0F172A]">
                    Choose Observer Mode
                  </div>
                  <div className="inline-flex rounded-md border border-[#DCE3EE] bg-white p-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setEnrollTab("ANONYMOUS_DEVICE");
                        setEnrollError(null);
                      }}
                      className={`min-h-11 rounded px-3 py-1.5 text-xs font-semibold transition-colors ${
                        enrollTab === "ANONYMOUS_DEVICE"
                          ? "bg-[#1E40AF] text-white"
                          : "text-[#334155] hover:bg-[#F5F7FA]"
                      }`}
                    >
                      Anonymous (Default)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEnrollTab("CSO_CODE");
                        setEnrollError(null);
                      }}
                      className={`min-h-11 rounded px-3 py-1.5 text-xs font-semibold transition-colors ${
                        enrollTab === "CSO_CODE"
                          ? "bg-[#1E40AF] text-white"
                          : "text-[#334155] hover:bg-[#F5F7FA]"
                      }`}
                    >
                      CSO Code (Optional)
                    </button>
                  </div>
                </div>

                {enrollTab === "ANONYMOUS_DEVICE" ? (
                  <div className="space-y-3">
                    <div className="flex items-start gap-2 rounded-md border border-[#93C5FD] bg-[#EFF6FF] p-3 text-xs leading-relaxed text-[#1E3A8A]">
                      <Lock
                        className="mt-0.5 h-4 w-4 shrink-0"
                        aria-hidden="true"
                      />
                      <span>
                        <strong>No Personal Identity Collected:</strong> ZeroEye
                        never asks for your voter card (VIN), phone number, or
                        real name. Your phone creates a private random signing
                        key locally so you can submit reports anonymously.
                      </span>
                    </div>

                    <div>
                      <label
                        htmlFor="anon-alias-input"
                        className="mb-1 block text-xs font-semibold text-[#0F172A]"
                      >
                        Optional Nickname (Leave blank to stay fully anonymous)
                      </label>
                      <input
                        id="anon-alias-input"
                        type="text"
                        autoComplete="off"
                        value={optionalAlias}
                        onChange={(e) => setOptionalAlias(e.target.value)}
                        placeholder="Leave blank for Anonymous Observer"
                        className="min-h-11 w-full rounded-md border border-[#8A99AD] bg-white px-3 py-2 text-sm text-[#0F172A] placeholder-[#526077]"
                      />
                    </div>

                    {enrollError && (
                      <p
                        role="alert"
                        className="rounded-md border border-[#FCA5A5] bg-[#FEF2F2] px-3 py-2 text-xs font-medium text-[#B91C1C]"
                      >
                        {enrollError}
                      </p>
                    )}

                    <button
                      type="button"
                      onClick={handleEnrollAnonymous}
                      disabled={isEnrolling}
                      className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-md bg-[#1E40AF] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1E3A8A] disabled:opacity-50"
                    >
                      <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {isEnrolling
                          ? "Creating Anonymous Device Key…"
                          : "Start Anonymously on This Device"}
                      </span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="cso-name-input"
                          className="mb-1 block text-xs font-semibold text-[#0F172A]"
                        >
                          Observer Name or Alias
                        </label>
                        <input
                          id="cso-name-input"
                          type="text"
                          value={csoFullName}
                          onChange={(e) => setCsoFullName(e.target.value)}
                          placeholder="e.g. Aisha Mohammed"
                          className="min-h-11 w-full rounded-md border border-[#8A99AD] bg-white px-3 py-2 text-sm text-[#0F172A] placeholder-[#526077]"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="cso-code-input"
                          className="mb-1 block text-xs font-semibold text-[#0F172A]"
                        >
                          CSO Accreditation Code
                        </label>
                        <input
                          id="cso-code-input"
                          type="text"
                          autoComplete="off"
                          spellCheck={false}
                          value={csoCode}
                          onChange={(e) => setCsoCode(e.target.value)}
                          placeholder="e.g. ZE-YIAGA-2026"
                          className="tabular-mono min-h-11 w-full rounded-md border border-[#8A99AD] bg-white px-3 py-2 text-sm text-[#0F172A] placeholder-[#526077]"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="cso-org-input"
                        className="mb-1 block text-xs font-semibold text-[#0F172A]"
                      >
                        CSO / Observer Mission (Optional)
                      </label>
                      <input
                        id="cso-org-input"
                        type="text"
                        value={csoOrg}
                        onChange={(e) => setCsoOrg(e.target.value)}
                        placeholder="Yiaga Africa, CLEEN Foundation, TMG…"
                        className="min-h-11 w-full rounded-md border border-[#8A99AD] bg-white px-3 py-2 text-sm text-[#0F172A] placeholder-[#526077]"
                      />
                    </div>

                    {enrollError && (
                      <p
                        role="alert"
                        className="rounded-md border border-[#FCA5A5] bg-[#FEF2F2] px-3 py-2 text-xs font-medium text-[#B91C1C]"
                      >
                        {enrollError}
                      </p>
                    )}

                    <button
                      type="button"
                      onClick={handleEnrollCsoCode}
                      disabled={isEnrolling}
                      className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-md bg-[#1E40AF] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1E3A8A] disabled:opacity-50"
                    >
                      <BadgeCheck className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {isEnrolling
                          ? "Checking CSO Code…"
                          : "Activate CSO Observer Session"}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="border-t border-[#DCE3EE] pt-4">
              <PollingUnitSelector
                selectedPu={selectedPu}
                onSelectPu={onSelectPu}
                onGpsDetected={onGpsDetected}
                idPrefix="onboarding-pu"
              />
              <p className="mt-2 text-xs leading-relaxed text-[#526077]">
                Your exact GPS location stays on this phone. ZeroEye checks
                whether you are within the 150m perimeter of{" "}
                <span className="font-semibold text-[#0F172A]">
                  {selectedPu.name}
                </span>{" "}
                without uploading your coordinates.
              </p>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-3">
            <p className="text-sm leading-relaxed text-[#334155]">
              Grant permissions once before polls open so you can capture and
              send observations smoothly.
            </p>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#DCE3EE] bg-white p-3.5">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-[#EFF6FF] text-[#1E40AF]">
                  <Camera className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <div className="font-semibold text-[#0F172A]">
                    Camera Access
                  </div>
                  <div className="text-xs text-[#526077]">
                    {cameraActive
                      ? "Live camera active and ready to snap photos."
                      : "Test your rear camera (or pick photos later)."}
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

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#DCE3EE] bg-white p-3.5">
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-[#EFF6FF] text-[#1E40AF]">
                  <MapPin className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className="font-semibold text-[#0F172A]">
                    Polling Unit Location Check
                  </div>
                  <div className="truncate text-xs text-[#526077]">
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
                {gpsVerifiedInside ? "Location Ready" : "Check Location"}
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#DCE3EE] bg-white p-3.5">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-[#EFF6FF] text-[#1E40AF]">
                  <Compass className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <div className="font-semibold text-[#0F172A]">
                    Motion Sensor Check
                  </div>
                  <div className="text-xs text-[#526077]">
                    {motionChecked
                      ? "Device motion check enabled."
                      : "Optional handheld motion check (required on iOS Safari)."}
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
                <p className="mt-1 text-xs leading-relaxed text-[#526077]">
                  {swReady
                    ? "Offline cache is active. You can record and lock reports even without internet."
                    : "Reports are encrypted and saved on this phone if mobile signal drops."}
                </p>
              </div>

              <div className="rounded-md border border-[#DCE3EE] bg-[#F5F7FA] p-3.5">
                <div className="flex items-center gap-2 font-semibold text-[#0F172A]">
                  <Radio className="h-4 w-4 text-[#1E40AF]" aria-hidden="true" />
                  <span>SMS Backup &amp; Status Tracking</span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[#526077]">
                  Send a 160-character SMS code when data fails, and track
                  whether the Situation Room received and reviewed your report
                  in Saved Reports.
                </p>
              </div>
            </div>

            <div className="rounded-md border border-[#6EE7B7] bg-[#ECFDF5] p-3.5 text-[#0F6E4B]">
              <div className="font-semibold">
                3-Step Field Workflow (Snap → Blur Faces → Send)
              </div>
              <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-xs">
                <li>
                  Tap <strong>Live Camera</strong>, then{" "}
                  <strong>Snap Photo to Mask</strong> (or load an image).
                </li>
                <li>
                  Faces are blurred automatically on your phone; drag extra
                  masks over any voter card.
                </li>
                <li>
                  Pick what happened, type or speak your note in your language,
                  and tap <strong>Lock &amp; Send Report</strong>.
                </li>
              </ol>
            </div>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#DCE3EE] bg-[#F5F7FA] px-5 py-3.5">
        <button
          type="button"
          onClick={onClose}
          className="min-h-11 rounded-md px-3 py-2 text-xs font-medium text-[#526077] hover:text-[#0F172A]"
        >
          Skip Pre-Flight
        </button>

        <div className="flex items-center gap-2">
          {step > 1 && (
            <button
              type="button"
              onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
              className="flex min-h-11 items-center gap-1 rounded-md border border-[#8A99AD] bg-white px-3.5 py-2 text-xs font-semibold text-[#0F172A] hover:bg-[#EDF1F7]"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              <span>Back</span>
            </button>
          )}

          {step < 3 ? (
            <button
              type="button"
              onClick={() => setStep((s) => (s === 1 ? 2 : 3))}
              className="flex min-h-11 items-center gap-1 rounded-md bg-[#1E40AF] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E3A8A]"
            >
              <span>Continue</span>
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onComplete}
              className="flex min-h-11 items-center gap-1.5 rounded-md bg-[#0F6E4B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B5A3D]"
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
