"use client";

import React, { useEffect, useRef, useState } from "react";
import { AuthSession, PollingUnit } from "@/types/zeroeye";
import { sha256Hex } from "@/lib/crypto/merkle-seal";
import { getOrCreateDeviceSigningKey } from "@/lib/crypto/device-keys";
import { PollingUnitSelector } from "./PollingUnitSelector";
import {
  BadgeCheck,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Compass,
  CreditCard,
  Lock,
  MapPin,
  Radio,
  ShieldCheck,
  Upload,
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

function normalizeVin(input: string): string {
  return input.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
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

  // Enrollment state
  const isCustomEnrolled = Boolean(
    authSession &&
      (authSession.userId.startsWith("cit-") ||
        authSession.userId.startsWith("cso-"))
  );
  const [showEnrollForm, setShowEnrollForm] =
    useState<boolean>(!isCustomEnrolled);
  const [enrollTab, setEnrollTab] = useState<"CITIZEN_VIN" | "CSO_CODE">(
    "CITIZEN_VIN"
  );

  // Citizen VIN fields (local-only, zero-PII)
  const [vinInput, setVinInput] = useState<string>("");
  const [citizenName, setCitizenName] = useState<string>("");
  const [stayPseudonymous, setStayPseudonymous] = useState<boolean>(false);
  const [localPvcPreview, setLocalPvcPreview] = useState<string | null>(null);

  // CSO Accreditation Code fields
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
      setShowEnrollForm(!isCustomEnrolled);
      setEnrollError(null);
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen, isCustomEnrolled]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = "";
      setLocalPvcPreview(null);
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

  const handleLocalPvcFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setLocalPvcPreview(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleEnrollCitizenVin = async () => {
    setEnrollError(null);
    const cleaned = normalizeVin(vinInput);
    if (cleaned.length !== 19) {
      setEnrollError(
        `A Nigerian PVC Voter Identification Number (VIN) must be 19 alphanumeric characters (currently ${cleaned.length}/19).`
      );
      return;
    }
    if (!stayPseudonymous && citizenName.trim().length < 2) {
      setEnrollError(
        "Enter your display name or check 'Stay pseudonymous' to enroll anonymously."
      );
      return;
    }

    setIsEnrolling(true);
    try {
      // Hash VIN strictly on-device — raw VIN & PVC image NEVER leave this browser
      const vinCommitmentHash = await sha256Hex(`ZEROEYE_VIN_V1:${cleaned}`);
      // Generate non-extractable WebCrypto ECDSA P-256 device keypair; send ONLY public JWK
      const deviceKey = await getOrCreateDeviceSigningKey("observer_ecdsa_device_key");
      const res = await fetch("/api/auth/enroll", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "CITIZEN_VIN",
          vinCommitmentHash,
          displayName: citizenName.trim(),
          stayPseudonymous,
          publicKeyJwk: deviceKey.publicKeyJwk,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setEnrollError(data.error || "Could not complete VIN enrollment.");
        return;
      }
      // Immediately clear raw VIN and local PVC preview from memory
      setVinInput("");
      setLocalPvcPreview(null);
      onEnrollSession(data.session);
      setShowEnrollForm(false);
    } catch {
      setEnrollError("Network error during enrollment. Check connection.");
    } finally {
      setIsEnrolling(false);
    }
  };

  const handleEnrollCsoCode = async () => {
    setEnrollError(null);
    if (csoFullName.trim().length < 2) {
      setEnrollError("Please enter your full name.");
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
      const deviceKey = await getOrCreateDeviceSigningKey("observer_ecdsa_device_key");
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
            {step === 1 && "Verify Identity & Choose Your Polling Unit"}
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
      <div className="max-h-[68dvh] overflow-y-auto p-5 text-xs">
        {step === 1 && (
          <div className="space-y-5">
            {/* Section A: Observer Identity / Accreditation */}
            {!showEnrollForm && authSession ? (
              <div className="rounded-md border border-[#6EE7B7] bg-[#ECFDF5] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#0F6E4B]">
                      <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                      <span>Active Observer Credential</span>
                    </div>
                    <div className="mt-1 text-sm font-semibold text-[#0F172A]">
                      {authSession.name}
                    </div>
                    <div className="text-xs text-[#334155]">
                      {authSession.organization} •{" "}
                      <span className="tabular-mono text-[11px]">
                        {authSession.userId}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowEnrollForm(true)}
                    className="min-h-11 rounded-md border border-[#0F6E4B]/30 bg-white px-3 py-1.5 text-xs font-semibold text-[#0F6E4B] transition-colors hover:bg-[#F5F7FA]"
                  >
                    Change Identity
                  </button>
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-[#DCE3EE] bg-[#F5F7FA] p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-[#0F172A]">
                    Verify Your Observer Identity
                  </div>
                  <div className="inline-flex rounded-md border border-[#DCE3EE] bg-white p-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setEnrollTab("CITIZEN_VIN");
                        setEnrollError(null);
                      }}
                      className={`min-h-11 rounded px-3 py-1.5 text-xs font-semibold transition-colors ${
                        enrollTab === "CITIZEN_VIN"
                          ? "bg-[#1E40AF] text-white"
                          : "text-[#334155] hover:bg-[#F5F7FA]"
                      }`}
                    >
                      Citizen (PVC / VIN)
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
                      CSO Accreditation Code
                    </button>
                  </div>
                </div>

                {enrollTab === "CITIZEN_VIN" ? (
                  <div className="space-y-3">
                    <div className="flex items-start gap-2 rounded-md border border-[#93C5FD] bg-[#EFF6FF] p-2.5 text-[11px] leading-relaxed text-[#1E3A8A]">
                      <Lock
                        className="mt-0.5 h-3.5 w-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span>
                        <strong>Zero-PII Guarantee:</strong> ZeroEye never
                        connects to INEC servers and never uploads your VIN or
                        PVC photo. Your 19-character VIN is hashed locally on
                        this phone into an anonymous witness commitment.
                      </span>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="citizen-vin-input"
                          className="mb-1 block text-[11px] font-semibold text-[#0F172A]"
                        >
                          19-Character PVC VIN
                        </label>
                        <input
                          id="citizen-vin-input"
                          type="text"
                          autoComplete="off"
                          spellCheck={false}
                          value={vinInput}
                          onChange={(e) => setVinInput(e.target.value)}
                          placeholder="e.g. 90F5 B123 4567 8901 234"
                          className="tabular-mono min-h-11 w-full rounded-md border border-[#8A99AD] bg-white px-3 py-2 text-xs text-[#0F172A] placeholder-[#526077]"
                        />
                        <div className="mt-1 text-[10px] text-[#526077]">
                          {normalizeVin(vinInput).length}/19 characters (stays
                          on device)
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="citizen-name-input"
                          className="mb-1 block text-[11px] font-semibold text-[#0F172A]"
                        >
                          Your Display Name
                        </label>
                        <input
                          id="citizen-name-input"
                          type="text"
                          disabled={stayPseudonymous}
                          value={citizenName}
                          onChange={(e) => setCitizenName(e.target.value)}
                          placeholder="e.g. Chinedu Okafor"
                          className="min-h-11 w-full rounded-md border border-[#8A99AD] bg-white px-3 py-2 text-xs text-[#0F172A] placeholder-[#526077] disabled:bg-[#EDF1F7]"
                        />
                        <label className="mt-1.5 flex cursor-pointer items-center gap-1.5 text-[11px] text-[#334155]">
                          <input
                            type="checkbox"
                            checked={stayPseudonymous}
                            onChange={(e) =>
                              setStayPseudonymous(e.target.checked)
                            }
                            className="h-4 w-4 accent-[#1E40AF]"
                          />
                          <span>Stay pseudonymous (hide my name)</span>
                        </label>
                      </div>
                    </div>

                    {/* Optional Local-Only PVC Reference Photo */}
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-dashed border-[#8A99AD] bg-white px-3 py-2">
                      <div className="flex items-center gap-2 text-[11px] text-[#526077]">
                        <CreditCard
                          className="h-4 w-4 text-[#1E40AF]"
                          aria-hidden="true"
                        />
                        <span>
                          Optional: view your PVC locally to read off your VIN
                          (never uploaded)
                        </span>
                      </div>
                      <label className="flex min-h-11 cursor-pointer items-center gap-1.5 rounded-md border border-[#8A99AD] bg-[#F5F7FA] px-3 py-1.5 text-[11px] font-semibold text-[#0F172A] hover:bg-[#EDF1F7]">
                        <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>View PVC Locally</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleLocalPvcFile}
                          className="sr-only"
                        />
                      </label>
                    </div>

                    {localPvcPreview && (
                      <div className="overflow-hidden rounded-md border border-[#DCE3EE] bg-white p-2">
                        <div className="mb-1 flex items-center justify-between text-[10px] font-semibold text-[#0F6E4B]">
                          <span>
                            Local-only preview (discarded immediately on enroll)
                          </span>
                          <button
                            type="button"
                            onClick={() => setLocalPvcPreview(null)}
                            className="text-[#B91C1C] underline"
                          >
                            Clear
                          </button>
                        </div>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={localPvcPreview}
                          alt="Local PVC card reference"
                          className="max-h-36 w-full rounded object-contain bg-[#11151C]"
                        />
                      </div>
                    )}

                    {enrollError && (
                      <p
                        role="alert"
                        className="rounded-md border border-[#FCA5A5] bg-[#FEF2F2] px-3 py-2 text-[11px] font-medium text-[#B91C1C]"
                      >
                        {enrollError}
                      </p>
                    )}

                    <button
                      type="button"
                      onClick={handleEnrollCitizenVin}
                      disabled={isEnrolling}
                      className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-md bg-[#1E40AF] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1E3A8A] disabled:opacity-50"
                    >
                      <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {isEnrolling
                          ? "Creating On-Device Credential…"
                          : "Verify VIN & Enroll On-Device"}
                      </span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="cso-name-input"
                          className="mb-1 block text-[11px] font-semibold text-[#0F172A]"
                        >
                          Observer Full Name
                        </label>
                        <input
                          id="cso-name-input"
                          type="text"
                          value={csoFullName}
                          onChange={(e) => setCsoFullName(e.target.value)}
                          placeholder="e.g. Aisha Mohammed"
                          className="min-h-11 w-full rounded-md border border-[#8A99AD] bg-white px-3 py-2 text-xs text-[#0F172A] placeholder-[#526077]"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="cso-code-input"
                          className="mb-1 block text-[11px] font-semibold text-[#0F172A]"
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
                          className="tabular-mono min-h-11 w-full rounded-md border border-[#8A99AD] bg-white px-3 py-2 text-xs text-[#0F172A] placeholder-[#526077]"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="cso-org-input"
                        className="mb-1 block text-[11px] font-semibold text-[#0F172A]"
                      >
                        CSO / Observer Mission (Optional — auto-filled for known
                        codes)
                      </label>
                      <input
                        id="cso-org-input"
                        type="text"
                        value={csoOrg}
                        onChange={(e) => setCsoOrg(e.target.value)}
                        placeholder="Yiaga Africa, CLEEN Foundation, TMG…"
                        className="min-h-11 w-full rounded-md border border-[#8A99AD] bg-white px-3 py-2 text-xs text-[#0F172A] placeholder-[#526077]"
                      />
                    </div>

                    {enrollError && (
                      <p
                        role="alert"
                        className="rounded-md border border-[#FCA5A5] bg-[#FEF2F2] px-3 py-2 text-[11px] font-medium text-[#B91C1C]"
                      >
                        {enrollError}
                      </p>
                    )}

                    <button
                      type="button"
                      onClick={handleEnrollCsoCode}
                      disabled={isEnrolling}
                      className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-md bg-[#1E40AF] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1E3A8A] disabled:opacity-50"
                    >
                      <BadgeCheck className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {isEnrolling
                          ? "Verifying Accreditation…"
                          : "Verify CSO Accreditation"}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Section B: Nationwide Polling Unit Selector (36 States + FCT + GPS Auto-Detect) */}
            <div className="border-t border-[#DCE3EE] pt-4">
              <PollingUnitSelector
                selectedPu={selectedPu}
                onSelectPu={onSelectPu}
                onGpsDetected={onGpsDetected}
                idPrefix="onboarding-pu"
              />
              <p className="mt-2 text-[11px] leading-relaxed text-[#526077]">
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
              <div className="flex min-w-0 flex-1 items-start gap-3">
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
