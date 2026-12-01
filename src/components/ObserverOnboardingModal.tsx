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
      className="m-auto w-[calc(100vw-1.5rem)] max-w-2xl max-h-[90dvh] border-2 border-[#16241d] bg-[#fbf9f3] p-0 text-[#16241d] shadow-[6px_6px_0_#16241d]"
    >
      <div className="flex items-start justify-between gap-3 border-b-2 border-[#16241d] bg-[#f3eee2] px-4 py-3.5 sm:px-5 sm:py-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="tabular-mono shrink-0 whitespace-nowrap border-2 border-[#16241d] bg-[#f1cf4a] px-2 py-0.5 text-[11px] font-bold text-[#16241d] sm:text-xs">
              STEP {step} OF 3
            </span>
            <span className="tabular-mono text-[11px] font-semibold text-[#4a5b52] uppercase sm:text-xs">
              Observer Pre-Flight Check
            </span>
          </div>
          <h2
            id="onboarding-dialog-title"
            className="font-editorial mt-1 text-lg font-bold text-[#16241d] sm:text-xl"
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
          className="btn-tactile-paper flex min-h-11 min-w-11 items-center justify-center"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="grid grid-cols-3 gap-1.5 border-b-2 border-[#16241d] bg-[#efe9dc] px-5 py-2.5">
        {[1, 2, 3].map((s) => (
          <div
            key={s}
            className={`h-2 border border-[#16241d] transition-colors ${
              s <= step ? "bg-[#116a43]" : "bg-[#fbf9f3]"
            }`}
          />
        ))}
      </div>

      <div className="max-h-[68dvh] overflow-y-auto p-5 text-sm">
        {step === 1 && (
          <div className="space-y-5">
            {!showEnrollForm && authSession ? (
              <div className="border-2 border-[#116a43] bg-[#e7f4ec] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[#116a43]">
                      <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                      <span>Active Observer Session</span>
                    </div>
                    <div className="mt-1 text-sm font-bold text-[#16241d]">
                      {authSession.name}
                    </div>
                    <div className="text-xs text-[#4a5b52]">
                      {authSession.organization}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowEnrollForm(true)}
                    className="btn-tactile-paper min-h-10 px-3 py-1.5 text-xs"
                  >
                    Switch Mode
                  </button>
                </div>
              </div>
            ) : (
              <div className="border-2 border-[#16241d] bg-[#f3eee2] p-4">
                <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                  <div className="text-sm font-bold text-[#16241d]">
                    Choose Observer Mode
                  </div>
                  <div className="grid w-full grid-cols-2 border-2 border-[#16241d] bg-[#fbf9f3] p-0.5 sm:inline-flex sm:w-auto">
                    <button
                      type="button"
                      onClick={() => {
                        setEnrollTab("ANONYMOUS_DEVICE");
                        setEnrollError(null);
                      }}
                      className={`min-h-10 px-3 py-1.5 text-xs font-bold transition-colors ${
                        enrollTab === "ANONYMOUS_DEVICE"
                          ? "bg-[#16241d] text-[#f1cf4a]"
                          : "text-[#4a5b52] hover:text-[#16241d]"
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
                      className={`min-h-10 px-3 py-1.5 text-xs font-bold transition-colors ${
                        enrollTab === "CSO_CODE"
                          ? "bg-[#16241d] text-[#f1cf4a]"
                          : "text-[#4a5b52] hover:text-[#16241d]"
                      }`}
                    >
                      CSO Code (Optional)
                    </button>
                  </div>
                </div>

                {enrollTab === "ANONYMOUS_DEVICE" ? (
                  <div className="space-y-3">
                    <div className="flex items-start gap-2.5 border-2 border-[#116a43] bg-[#e7f4ec] p-3 text-xs leading-relaxed text-[#16241d]">
                      <Lock
                        className="mt-0.5 h-4 w-4 shrink-0 text-[#116a43]"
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
                        className="mb-1 block text-xs font-bold text-[#16241d]"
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
                        className="min-h-11 w-full border-2 border-[#16241d] bg-white px-3 py-2 text-sm text-[#16241d] placeholder-[#4a5b52]"
                      />
                    </div>

                    {enrollError && (
                      <p
                        role="alert"
                        className="border-2 border-[#b82522] bg-[#fdeceb] px-3 py-2 text-xs font-semibold text-[#b82522]"
                      >
                        {enrollError}
                      </p>
                    )}

                    <button
                      type="button"
                      onClick={handleEnrollAnonymous}
                      disabled={isEnrolling}
                      className="btn-tactile-primary flex min-h-12 w-full items-center justify-center gap-1.5 px-4 py-2.5 text-sm disabled:opacity-50"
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
                          className="mb-1 block text-xs font-bold text-[#16241d]"
                        >
                          Observer Name or Alias
                        </label>
                        <input
                          id="cso-name-input"
                          type="text"
                          value={csoFullName}
                          onChange={(e) => setCsoFullName(e.target.value)}
                          placeholder="e.g. Aisha Mohammed"
                          className="min-h-11 w-full border-2 border-[#16241d] bg-white px-3 py-2 text-sm text-[#16241d] placeholder-[#4a5b52]"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="cso-code-input"
                          className="mb-1 block text-xs font-bold text-[#16241d]"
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
                          className="tabular-mono min-h-11 w-full border-2 border-[#16241d] bg-white px-3 py-2 text-sm text-[#16241d] placeholder-[#4a5b52]"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="cso-org-input"
                        className="mb-1 block text-xs font-bold text-[#16241d]"
                      >
                        CSO / Observer Mission (Optional)
                      </label>
                      <input
                        id="cso-org-input"
                        type="text"
                        value={csoOrg}
                        onChange={(e) => setCsoOrg(e.target.value)}
                        placeholder="Yiaga Africa, CLEEN Foundation, TMG…"
                        className="min-h-11 w-full border-2 border-[#16241d] bg-white px-3 py-2 text-sm text-[#16241d] placeholder-[#4a5b52]"
                      />
                    </div>

                    {enrollError && (
                      <p
                        role="alert"
                        className="border-2 border-[#b82522] bg-[#fdeceb] px-3 py-2 text-xs font-semibold text-[#b82522]"
                      >
                        {enrollError}
                      </p>
                    )}

                    <button
                      type="button"
                      onClick={handleEnrollCsoCode}
                      disabled={isEnrolling}
                      className="btn-tactile-primary flex min-h-12 w-full items-center justify-center gap-1.5 px-4 py-2.5 text-sm disabled:opacity-50"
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

            <div className="border-t-2 border-dashed border-[#16241d]/25 pt-4">
              <PollingUnitSelector
                selectedPu={selectedPu}
                onSelectPu={onSelectPu}
                onGpsDetected={onGpsDetected}
                idPrefix="onboarding-pu"
              />
              <p className="mt-2 text-xs leading-relaxed text-[#4a5b52]">
                Your exact GPS location stays on this phone. ZeroEye checks
                whether you are within the 150m perimeter of{" "}
                <span className="font-bold text-[#16241d]">
                  {selectedPu.name}
                </span>{" "}
                without uploading your coordinates.
              </p>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-3">
            <p className="text-sm leading-relaxed text-[#4a5b52]">
              Grant permissions once before polls open so you can capture and
              send observations smoothly.
            </p>

            <div className="flex flex-wrap items-center justify-between gap-3 border-2 border-[#16241d] bg-white p-3.5">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center border-2 border-[#16241d] bg-[#f3eee2] text-[#16241d]">
                  <Camera className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <div className="font-bold text-[#16241d]">Camera Access</div>
                  <div className="text-xs text-[#4a5b52]">
                    {cameraActive
                      ? "Live camera active and ready to snap photos."
                      : "Test your rear camera (or pick photos later)."}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={onStartCamera}
                className={`min-h-11 px-3.5 py-2 text-xs font-bold transition-colors ${
                  cameraActive
                    ? "border-2 border-[#116a43] bg-[#e7f4ec] text-[#116a43]"
                    : "btn-tactile-primary"
                }`}
              >
                {cameraActive ? "Camera Ready" : "Enable Camera"}
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-2 border-[#16241d] bg-white p-3.5">
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center border-2 border-[#16241d] bg-[#f3eee2] text-[#116a43]">
                  <MapPin className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className="font-bold text-[#16241d]">
                    Polling Unit Location Check
                  </div>
                  <div className="truncate text-xs text-[#4a5b52]">
                    {gpsStatus}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={onVerifyGps}
                className={`min-h-11 shrink-0 px-3.5 py-2 text-xs font-bold transition-colors ${
                  gpsVerifiedInside
                    ? "border-2 border-[#116a43] bg-[#e7f4ec] text-[#116a43]"
                    : "btn-tactile-paper"
                }`}
              >
                {gpsVerifiedInside ? "Location Ready" : "Check Location"}
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-2 border-[#16241d] bg-white p-3.5">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center border-2 border-[#16241d] bg-[#f3eee2] text-[#16241d]">
                  <Compass className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <div className="font-bold text-[#16241d]">
                    Motion Sensor Check
                  </div>
                  <div className="text-xs text-[#4a5b52]">
                    {motionChecked
                      ? "Device motion check enabled."
                      : "Optional handheld motion check (required on iOS Safari)."}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={handleMotionCheck}
                className={`min-h-11 px-3.5 py-2 text-xs font-bold transition-colors ${
                  motionChecked
                    ? "border-2 border-[#116a43] bg-[#e7f4ec] text-[#116a43]"
                    : "btn-tactile-paper"
                }`}
              >
                {motionChecked ? "Sensor Enabled" : "Enable Sensor"}
              </button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="border-2 border-[#16241d] bg-[#f3eee2] p-3.5">
                <div className="flex items-center gap-2 font-bold text-[#16241d]">
                  {isOnline ? (
                    <Wifi className="h-4 w-4 text-[#116a43]" aria-hidden="true" />
                  ) : (
                    <WifiOff className="h-4 w-4 text-[#965307]" aria-hidden="true" />
                  )}
                  <span>{isOnline ? "Online Now" : "Offline Mode Active"}</span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[#4a5b52]">
                  {swReady
                    ? "Offline cache is active. You can record and lock reports even without internet."
                    : "Reports are encrypted and saved on this phone if mobile signal drops."}
                </p>
              </div>

              <div className="border-2 border-[#16241d] bg-[#f3eee2] p-3.5">
                <div className="flex items-center gap-2 font-bold text-[#16241d]">
                  <Radio className="h-4 w-4 text-[#116a43]" aria-hidden="true" />
                  <span>SMS Backup &amp; Status Tracking</span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[#4a5b52]">
                  Send a 160-character SMS code when data fails, and track
                  whether the Situation Room received and reviewed your report
                  in Saved Reports.
                </p>
              </div>
            </div>

            <div className="ruled-paper border-2 border-[#116a43] bg-[#e7f4ec] p-4 text-[#16241d]">
              <div className="font-editorial text-base font-bold text-[#116a43]">
                3-Step Field Workflow (Snap → Blur Faces → Send)
              </div>
              <ol className="mt-2 list-decimal space-y-1 pl-4 text-xs">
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

      <div className="flex flex-wrap items-center justify-between gap-2 border-t-2 border-[#16241d] bg-[#f3eee2] px-5 py-3.5">
        <button
          type="button"
          onClick={onClose}
          className="min-h-11 px-3 py-2 text-xs font-bold text-[#4a5b52] underline-offset-4 hover:text-[#16241d] hover:underline"
        >
          Skip Pre-Flight
        </button>

        <div className="flex items-center gap-2">
          {step > 1 && (
            <button
              type="button"
              onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
              className="btn-tactile-paper flex min-h-11 items-center gap-1 px-3.5 py-2 text-xs"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              <span>Back</span>
            </button>
          )}

          {step < 3 ? (
            <button
              type="button"
              onClick={() => setStep((s) => (s === 1 ? 2 : 3))}
              className="btn-tactile-primary flex min-h-11 items-center gap-1 px-4 py-2 text-xs"
            >
              <span>Continue</span>
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onComplete}
              className="btn-tactile-ink flex min-h-11 items-center gap-1.5 px-4 py-2 text-xs"
            >
              <Check className="h-4 w-4 text-[#f1cf4a]" aria-hidden="true" />
              <span>Enter Field Capture</span>
            </button>
          )}
        </div>
      </div>
    </dialog>
  );
}
