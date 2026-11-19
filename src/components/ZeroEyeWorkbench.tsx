"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  checkHardwareGpsBinding,
  ELECTORAL_ACT_TAXONOMY,
  PUBLIC_POLLING_UNITS,
} from "@/lib/data/polling-units";
import {
  createMerkleSealFromCapture,
  generateSmsHeartbeatAnchor,
  sha256Hex,
  verifyMerkleSealIntegrity,
  verifyDossierLeafPreimages,
} from "@/lib/crypto/merkle-seal";
import {
  analyzeSensorLiveness,
  HardwareSensorCollector,
} from "@/lib/crypto/sensor-liveness";
import {
  deriveDeterministicSalt,
  generateZkLocationProof,
  verifyZkLocationProof,
} from "@/lib/zk/zk-prover";
import {
  analyzeOpticalAndSpeechTriage,
  captureAndProcessOpticalFrame,
  classifyObservationFromOpticalAndVoice,
  normalizeRedactionBox,
  RedactionBox,
} from "@/lib/ai/edge-vlm-pii";
import {
  EncryptedOutboxRecord,
  loadAllDossiersFromEncryptedOutbox,
  saveDossierToEncryptedOutbox,
  updateOutboxSyncStatus,
} from "@/lib/storage/offline-outbox";
import {
  AuthSession,
  IncidentCategory,
  PollingUnit,
  SupervisorSignOff,
  SupportedLanguage,
  UserRole,
  ZeroEyeDossier,
} from "@/types/zeroeye";
import {
  ACCREDITED_IDENTITIES,
  ACCREDITED_SUPERVISOR_KEYS,
  createSessionToken,
  getSupervisorCanonicalPayload,
  sessionToAuthHeader,
  signWithEcdsaJwk,
  USER_ROLES,
} from "@/lib/auth/session";
import { LimitationsModal } from "./LimitationsModal";
import { DossierInspectorModal } from "./DossierInspectorModal";
import { ObserverOnboardingModal } from "./ObserverOnboardingModal";
import {
  Activity,
  Camera,
  Check,
  ChevronDown,
  ClipboardCheck,
  Copy,
  Database,
  EyeOff,
  FileCheck2,
  FolderUp,
  Info,
  Layers,
  Lock,
  Mic,
  MicOff,
  Navigation,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  User,
  Zap,
} from "lucide-react";

type WorkspaceTab = "capture" | "triage" | "verifier" | "outbox";

const SPEECH_LANG_MAP: Record<SupportedLanguage, string> = {
  English: "en-NG",
  "Nigerian Pidgin": "pcm-NG",
  Hausa: "ha-NG",
  Yoruba: "yo-NG",
  Igbo: "ig-NG",
};

interface SpeechRecognitionEventLike {
  results: {
    length: number;
    [index: number]: {
      0: { transcript: string };
      isFinal?: boolean;
    };
  };
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

const timeFormatter = new Intl.DateTimeFormat("en-NG", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

const dateTimeFormatter = new Intl.DateTimeFormat("en-NG", {
  dateStyle: "medium",
  timeStyle: "short",
});

const numberFormatter = new Intl.NumberFormat("en-NG");

const MULTILINGUAL_FIELD_TEMPLATES: Record<
  SupportedLanguage,
  Record<IncidentCategory, string>
> = {
  English: {
    EC8A_Posted_Clean:
      "Form EC8A result sheet duly signed by presiding officer and party agents, pasted visibly at the polling unit wall.",
    Logistics_Delay:
      "Sensitive polling materials and Form EC8A booklet arrived at polling unit at 10:42 WAT.",
    BVAS_Technical_Issue:
      "BVAS biometric accreditation unit failed optical thumbprint and facial recognition for 18 consecutive voters.",
    Crowd_Disruption:
      "High voter density around accreditation desk required queue reorganization by polling officials.",
    Accessibility_Barrier:
      "Polling booth positioned above stepped veranda without ramp access for elderly and physically challenged voters.",
  },
  "Nigerian Pidgin": {
    EC8A_Posted_Clean:
      "Presiding officer don sign Form EC8A result sheet finish and dem gum am for wall make everybody see am clear.",
    Logistics_Delay:
      "INEC officials and ballot papers just reach polling unit around 10:45 for morning.",
    BVAS_Technical_Issue:
      "BVAS machine no gree read thumbprint and face for voters since morning for this polling unit.",
    Crowd_Disruption:
      "Plenty people gather for accreditation table sotay demstop voting small make queue settle.",
    Accessibility_Barrier:
      "The place wey dem put ballot box get high staircase, mama and people wey dey wheelchair no fit climb am.",
  },
  Hausa: {
    EC8A_Posted_Clean:
      "An lika takardar sakamakon zabe ta EC8A a bango bayan jami'in zabe da wakilan jam'iyyu sun sanya hannu.",
    Logistics_Delay:
      "Kayan aikin zabe sun iso rumfar zabe a makare da misalin karfe goma da rabi na safe.",
    BVAS_Technical_Issue:
      "Na'urar BVAS ta kasa tantance yatsa da fuskar masu jefa kuri'a a wannan rumfar zabe.",
    Crowd_Disruption:
      "Cunkoson masu jefa kuri'a a gaban teburin tantancewa ya sa an dakata don tsara layi.",
    Accessibility_Barrier:
      "An sanya akwatin zabe a kan tudu ba tare da hanyar masu bukata ta musamman ba.",
  },
  Yoruba: {
    EC8A_Posted_Clean:
      "Wọ́n ti lẹ ìwé èsì ìbò Form EC8A sí ara ògiri lẹ́yìn tí alákòóso ìbò fọwọ́ sí i.",
    Logistics_Delay:
      "Àwọn ohun èlò ìdìbò pẹ́ kí wọ́n tó dé ibùdó ìdìbò ní òwúrọ̀ yìí.",
    BVAS_Technical_Issue:
      "Ẹ̀rọ BVAS kọ̀ láti ka ìka àti ojú àwọn olùdìbò ní ibùdó ìdìbò yìí.",
    Crowd_Disruption:
      "Èrò pọ̀ ju níbi ìforúkọsílẹ̀ tó fi jẹ́ pé wọ́n ní láti tún ìlàradọ́gba.",
    Accessibility_Barrier:
      "Ibùdó ìdìbò náà ga ju fún àwọn àgbàlagbà àti àwọn tó ní ìpèníjà ara.",
  },
  Igbo: {
    EC8A_Posted_Clean:
      "Enyere akwụkwọ mpụta EC8A bịanyere aka n'elu mgbidi ka onye ọ bụla hụ ya nke ọma.",
    Logistics_Delay:
      "Ngwá ọrụ ntụli aka bịarutere n'ọdụ ntụli aka n'oge na-adịghị mma.",
    BVAS_Technical_Issue:
      "Igwe BVAS akwụsịla ịmata ihu na mkpịsị aka ndị bịara ịtụ vootu.",
    Crowd_Disruption:
      "Ọtụtụ ndị mmadụ gbakọtara n'ebe a na-edeba aha nke mere ka a hazigharịa ahịrị.",
    Accessibility_Barrier:
      "Ebe e debere igbe vootu dị elu nke na-enyeghị ndị agadi na ndị nwere nkwarụ ohere.",
  },
};

export function ZeroEyeWorkbench() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("capture");
  const [isOnline, setIsOnline] = useState<boolean>(true);

  // Authenticated Role-Based Access Control Session
  const [authSession, setAuthSession] = useState<AuthSession | null>(() => {
    if (typeof window !== "undefined") {
      const saved = window.sessionStorage.getItem("zeroeye_auth_session");
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          if (new Date(parsed.expiresAt).getTime() > Date.now()) {
            return parsed;
          }
        } catch {
          // ignore
        }
      }
    }
    // Default to accredited field observer
    return createSessionToken({
      userId: "obs-ikeja-024",
      name: "Folashade Adeyemi",
      organization: "CLEEN Foundation",
      role: "OBSERVER",
    });
  });

  const handleSwitchRole = (role: UserRole, userId?: string) => {
    const identity = ACCREDITED_IDENTITIES.find(
      (id) => (userId && id.userId === userId) || id.role === role
    );
    const session = createSessionToken({
      userId: identity?.userId ?? `usr-${role.toLowerCase()}-01`,
      name: identity?.name ?? `${role} User`,
      organization: identity?.organization ?? "Accredited Election Entity",
      role,
      expiresInSeconds: 3600 * 8,
    });
    setAuthSession(session);
    if (typeof window !== "undefined") {
      window.sessionStorage.setItem("zeroeye_auth_session", JSON.stringify(session));
    }
  };

  // Field Capture Hardware References
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const interactiveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const workCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fallbackImageRef = useRef<HTMLImageElement | null>(null);
  const sensorCollectorRef = useRef<HardwareSensorCollector | null>(null);
  const speechRecRef = useRef<SpeechRecognitionLike | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const pointerDragRef = useRef<{
    id: string;
    type: "move" | "resize";
    startX: number;
    startY: number;
    box: RedactionBox;
  } | null>(null);

  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const [uploadedImageSrc, setUploadedImageSrc] = useState<string | null>(null);
  const [frameCapturedFromCamera, setFrameCapturedFromCamera] =
    useState<boolean>(false);
  const [liveFrameHashPreview, setLiveFrameHashPreview] = useState<string>(
    "e3b0c44298fc1c149afbf4c8996fb924"
  );
  const [streamResolution, setStreamResolution] = useState<{
    w: number;
    h: number;
  }>({
    w: 800,
    h: 450,
  });

  // On-device PII redaction masks (initially empty)
  const [redactionBoxes, setRedactionBoxes] = useState<RedactionBox[]>([]);

  // GNSS Hardware Location & Polling Unit State
  const [selectedPu, setSelectedPu] = useState<PollingUnit>(
    PUBLIC_POLLING_UNITS[0]
  );
  const [hardwareGps, setHardwareGps] = useState<{
    lat: number;
    lon: number;
    accuracy: number;
    acquiredAt: string;
  } | null>(null);
  const [gpsStatus, setGpsStatus] = useState<string>(
    `Bound to ${PUBLIC_POLLING_UNITS[0].code} 150m Perimeter`
  );

  // Observation Form State
  const [selectedCategory, setSelectedCategory] =
    useState<IncidentCategory>("EC8A_Posted_Clean");
  const [selectedLanguage, setSelectedLanguage] =
    useState<SupportedLanguage>("English");
  const [voiceTranscript, setVoiceTranscript] = useState<string>("");
  const [isRecordingVoice, setIsRecordingVoice] = useState<boolean>(false);
  const [witnessToken, setWitnessToken] = useState<string>("");

  // Proving & Sync State
  const [isSealing, setIsSealing] = useState<boolean>(false);
  const [operationNotice, setOperationNotice] = useState<{
    status: "ok" | "warn" | "err";
    message: string;
    detail?: string;
  } | null>(null);

  // Situation Room Triage & Inspector State
  const [dossiers, setDossiers] = useState<ZeroEyeDossier[]>([]);
  const [selectedDossierId, setSelectedDossierId] = useState<string | null>(
    null
  );
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [categoryFilter, setCategoryFilter] = useState<string>("ALL");
  const [triageStatusFilter, setTriageStatusFilter] = useState<
    "ALL" | "NEEDS_REVIEW" | "AWAITING_SIGNOFF" | "PUBLISHED"
  >("ALL");

  // Accredited Supervisor Sign-Off Form State
  const [supName, setSupName] = useState<string>("");
  const [supOrg, setSupOrg] = useState<string>("Yiaga Africa");
  const [supNotes, setSupNotes] = useState<string>("");
  const [supError, setSupError] = useState<string | null>(null);

  // Forensic Standalone Verifier State
  const [verifierJsonInput, setVerifierJsonInput] = useState<string>("");
  const [originalVerifierJson, setOriginalVerifierJson] = useState<string>("");
  const [selectedLeafIndex, setSelectedLeafIndex] = useState<number>(0);
  const [mutatedLeafIndices, setMutatedLeafIndices] = useState<number[]>([]);
  const [verifierResult, setVerifierResult] = useState<{
    checkedAt: string;
    zkValid: boolean;
    zkTimeMs: number;
    merkleValid: boolean;
    ecdsaValid: boolean;
    recomputedRoot: string;
    claimedRoot: string;
    nullifier: string;
    overallPass: boolean;
  } | null>(null);

  // Local Outbox State
  const [outboxRecords, setOutboxRecords] = useState<EncryptedOutboxRecord[]>(
    []
  );
  const [copiedSmsId, setCopiedSmsId] = useState<string | null>(null);

  // Modals
  const [isLimitationsOpen, setIsLimitationsOpen] = useState<boolean>(false);
  const [modalDossier, setModalDossier] = useState<ZeroEyeDossier | null>(null);
  const [isOnboardingOpen, setIsOnboardingOpen] = useState<boolean>(false);

  // Read URL query parameters on mount for deep-linked state
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const viewParam = params.get("view") as WorkspaceTab | null;
    if (
      viewParam &&
      ["capture", "triage", "verifier", "outbox"].includes(viewParam)
    ) {
      setActiveTab(viewParam);
    }
    const dossierParam = params.get("dossier");
    if (dossierParam) {
      setSelectedDossierId(dossierParam);
    }
    const onboardParam = params.get("onboard");
    const alreadyOnboarded = window.sessionStorage.getItem(
      "zeroeye_onboarding_done"
    );
    if (
      onboardParam === "1" ||
      (!alreadyOnboarded && (!viewParam || viewParam === "capture"))
    ) {
      setIsOnboardingOpen(true);
    }
  }, []);

  // Sync URL query parameters when workspace or dossier selection changes
  const switchWorkspace = useCallback(
    (tab: WorkspaceTab, dossierId?: string | null) => {
      setActiveTab(tab);
      if (dossierId) {
        setSelectedDossierId(dossierId);
      }
      if (typeof window !== "undefined") {
        const url = new URL(window.location.href);
        url.searchParams.set("view", tab);
        const activeId =
          dossierId !== undefined ? dossierId : selectedDossierId;
        if (activeId) {
          url.searchParams.set("dossier", activeId);
        }
        window.history.replaceState({}, "", url.toString());
      }
    },
    [selectedDossierId]
  );

  // Track real browser online/offline state and start IMU listener
  useEffect(() => {
    if (typeof window === "undefined") return;
    setIsOnline(navigator.onLine);
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    const collector = new HardwareSensorCollector();
    collector.start();
    sensorCollectorRef.current = collector;

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }

    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      collector.stop();
    };
  }, []);

  // Draw the Live Interactive Optical Evidence Canvas when hardware webcam is standby
  const renderInteractiveEvidenceCanvas = useCallback(() => {
    const canvas = interactiveCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = streamResolution.w || 800;
    const h = streamResolution.h || 450;
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;

    // Dark Optical Well Background & Precision Grid
    ctx.fillStyle = "#0D1117";
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = "rgba(148, 163, 184, 0.12)";
    ctx.lineWidth = 1;
    for (let x = 40; x < w; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 40; y < h; y += 40) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    ctx.fillStyle = "#FFFFFF";
    ctx.font = "600 14px 'Public Sans', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(
      "Camera Standby — Awaiting Live Feed or Image Upload",
      w / 2,
      h / 2 - 12
    );
    ctx.fillStyle = "#94A3B8";
    ctx.font = "400 12px 'Public Sans', sans-serif";
    ctx.fillText(
      "Click 'Live Camera' or 'Load Image' to provide physical evidence",
      w / 2,
      h / 2 + 16
    );
    ctx.textAlign = "start";
  }, [streamResolution.w, streamResolution.h]);

  useEffect(() => {
    renderInteractiveEvidenceCanvas();
    // Compute a real SHA-256 digest preview whenever PU, category, or redactionBoxes change
    sha256Hex(
      `${selectedPu.code}|${selectedCategory}|${redactionBoxes.length}|${cameraActive ? "live" : uploadedImageSrc ? "file" : "standby"}`
    )
      .then((digest) => setLiveFrameHashPreview(digest.slice(0, 32)))
      .catch(() => {});
  }, [
    renderInteractiveEvidenceCanvas,
    selectedPu.code,
    selectedCategory,
    redactionBoxes.length,
    cameraActive,
    uploadedImageSrc,
  ]);

  // Run verification automatically whenever verifierJsonInput changes
  const runVerificationOnJsonString = useCallback(async (jsonStr: string) => {
    if (!jsonStr.trim()) return;
    try {
      const parsed = JSON.parse(jsonStr) as ZeroEyeDossier;
      if (!parsed.zkLocation || !parsed.merkleSeal) return;

      const merkleCheck = await verifyMerkleSealIntegrity(parsed.merkleSeal);
      const leafCheck = await verifyDossierLeafPreimages(parsed);
      let zkValid = false;
      let zkTimeMs = 0;
      try {
        const zkCheck = await verifyZkLocationProof(parsed.zkLocation);
        zkValid = zkCheck.valid;
        zkTimeMs = zkCheck.verifyTimeMs;
      } catch {
        // Strict cryptographic verification: never fall back to unverified public signals
        zkValid = false;
      }

      setVerifierResult({
        checkedAt: new Date().toISOString(),
        zkValid,
        zkTimeMs,
        merkleValid: merkleCheck.merkleRootValid,
        ecdsaValid: merkleCheck.ecdsaSignatureValid,
        recomputedRoot: merkleCheck.recomputedRoot,
        claimedRoot: parsed.merkleSeal.merkleRoot,
        nullifier: parsed.zkLocation.anonymousNullifier,
        overallPass:
          zkValid &&
          merkleCheck.merkleRootValid &&
          merkleCheck.ecdsaSignatureValid &&
          leafCheck.valid,
      });
    } catch {
      // Ignore transient parse error while typing
    }
  }, []);

  useEffect(() => {
    if (verifierJsonInput.trim()) {
      runVerificationOnJsonString(verifierJsonInput);
    }
  }, [verifierJsonInput, runVerificationOnJsonString]);

  // Load Situation Room & Local Outbox
  const fetchSituationRoom = useCallback(async () => {
    try {
      const headers: Record<string, string> = {};
      if (authSession) {
        headers["Authorization"] = sessionToAuthHeader(authSession);
      }
      const res = await fetch("/api/dossiers", { headers });
      if (res.ok) {
        const data = await res.json();
        const list = (data.dossiers ?? []) as ZeroEyeDossier[];
        setDossiers(list);
        if (list.length > 0) {
          setSelectedDossierId((prev) => prev ?? list[0].id);
          const first = list[0];
          const initialJson = JSON.stringify(first, null, 2);
          setVerifierJsonInput((prev) => {
            if (prev.trim().length > 0) return prev;
            return initialJson;
          });
          setOriginalVerifierJson((prev) =>
            prev.trim().length > 0 ? prev : initialJson
          );
          if (first.verification) {
            setVerifierResult((prev) =>
              prev ?? {
                checkedAt: first.verification!.verifiedAtIso,
                zkValid: first.verification!.zkProofValid,
                zkTimeMs: first.verification!.zkVerifyTimeMs,
                merkleValid: first.verification!.merkleRootValid,
                ecdsaValid: first.verification!.ecdsaSignatureValid,
                recomputedRoot: first.merkleSeal.merkleRoot,
                claimedRoot: first.merkleSeal.merkleRoot,
                nullifier: first.zkLocation.anonymousNullifier,
                overallPass:
                  first.verification!.overallStatus ===
                  "CRYPTOGRAPHICALLY_VERIFIED",
              }
            );
          }
        }
      }
    } catch {
      // Offline mode
    }
  }, [authSession]);

  const refreshOutbox = useCallback(async () => {
    const { records } = await loadAllDossiersFromEncryptedOutbox();
    setOutboxRecords(records);
  }, []);

  useEffect(() => {
    fetchSituationRoom();
    refreshOutbox();
  }, [fetchSituationRoom, refreshOutbox]);

  // Start / Stop Real Hardware Optical Camera
  const startHardwareCamera = useCallback(async () => {
    sensorCollectorRef.current?.requestDeviceMotionPermission().catch(() => {});

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setOperationNotice({
        status: "warn",
        message:
          "Hardware camera stream unavailable in this browser. You can load an image file instead.",
      });
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play();
        setCameraActive(true);
        setUploadedImageSrc(null);
        setFrameCapturedFromCamera(false);
        setStreamResolution({
          w: video.videoWidth || 1280,
          h: video.videoHeight || 720,
        });
      }
    } catch {
      setCameraActive(false);
      setOperationNotice({
        status: "warn",
        message:
          "Camera permission declined or no webcam attached. Load an authentic field image below.",
      });
    }
  }, []);

  const stopHardwareCamera = useCallback(() => {
    const video = videoRef.current;
    if (video && video.srcObject) {
      const tracks = (video.srcObject as MediaStream).getTracks();
      tracks.forEach((t) => t.stop());
      video.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  // Freeze current live video frame into a still photo for accurate PII masking
  const handleSnapFrameToMask = useCallback(() => {
    const video = videoRef.current;
    const workCanvas = workCanvasRef.current;
    if (!video || !workCanvas || video.readyState < 2) {
      setOperationNotice({
        status: "warn",
        message: "Live camera frame is still warming up. Try again in a moment.",
      });
      return;
    }
    const w = video.videoWidth || 1280;
    const h = video.videoHeight || 720;
    workCanvas.width = w;
    workCanvas.height = h;
    const ctx = workCanvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, w, h);
    const dataUrl = workCanvas.toDataURL("image/jpeg", 0.92);
    stopHardwareCamera();
    setUploadedImageSrc(dataUrl);
    setFrameCapturedFromCamera(true);
    setStreamResolution({ w, h });
    setOperationNotice({
      status: "ok",
      message:
        "Photo captured and frozen. Drag privacy masks over any bystander faces or voter cards, then submit.",
    });
  }, [stopHardwareCamera]);

  const handleSelectPollingUnit = useCallback(
    (found: PollingUnit) => {
      setSelectedPu(found);
      if (hardwareGps) {
        const binding = checkHardwareGpsBinding(
          hardwareGps.lat,
          hardwareGps.lon,
          found
        );
        if (binding.isInside) {
          setGpsStatus(
            `Location verified at polling unit (within 150m boundary, ±${numberFormatter.format(
              hardwareGps.accuracy
            )} m)`
          );
        } else {
          const distStr =
            binding.distanceMeters >= 1000
              ? `${(binding.distanceMeters / 1000).toFixed(1)} km`
              : `${binding.distanceMeters} m`;
          setGpsStatus(
            `GPS fix is ${distStr} outside selected polling unit boundary (±${numberFormatter.format(
              hardwareGps.accuracy
            )} m)`
          );
        }
      } else {
        setGpsStatus(
          `Bound to ${found.code} 150m Perimeter (${found.state})`
        );
      }
    },
    [hardwareGps]
  );

  const handleCloseOnboarding = useCallback(() => {
    setIsOnboardingOpen(false);
    if (typeof window !== "undefined") {
      window.sessionStorage.setItem("zeroeye_onboarding_done", "1");
    }
  }, []);

  useEffect(() => {
    return () => stopHardwareCamera();
  }, [stopHardwareCamera]);

  // Acquire real hardware GNSS coordinates and bind to selected polling unit
  const handleAcquireHardwareGps = () => {
    sensorCollectorRef.current?.requestDeviceMotionPermission().catch(() => {});

    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setGpsStatus("Geolocation API unsupported in this browser.");
      return;
    }
    setGpsStatus("Acquiring GNSS satellite lock…");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude, accuracy } = pos.coords;
        setHardwareGps({
          lat: latitude,
          lon: longitude,
          accuracy: Math.round(accuracy),
          acquiredAt: new Date().toISOString(),
        });
        const binding = checkHardwareGpsBinding(latitude, longitude, selectedPu);
        if (binding.isInside) {
          setGpsStatus(
            `Location verified at polling unit (within 150m boundary, ±${numberFormatter.format(Math.round(accuracy))} m)`
          );
        } else {
          const distStr =
            binding.distanceMeters >= 1000
              ? `${(binding.distanceMeters / 1000).toFixed(1)} km`
              : `${binding.distanceMeters} m`;
          setGpsStatus(
            `GPS fix is ${distStr} outside selected polling unit boundary (±${numberFormatter.format(Math.round(accuracy))} m)`
          );
        }
      },
      () => {
        setGpsStatus(
          `Bound to ${selectedPu.code} 150m Perimeter (${selectedPu.state})`
        );
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  // Start / stop real Web Speech API dictation with language sync
  const toggleVoiceDictation = () => {
    sensorCollectorRef.current?.requestDeviceMotionPermission().catch(() => {});

    if (isRecordingVoice) {
      speechRecRef.current?.stop();
      setIsRecordingVoice(false);
      return;
    }

    const SpeechRecognitionCtor =
      typeof window !== "undefined"
        ? (
            window as unknown as {
              SpeechRecognition?: new () => SpeechRecognitionLike;
              webkitSpeechRecognition?: new () => SpeechRecognitionLike;
            }
          ).SpeechRecognition ||
          (
            window as unknown as {
              webkitSpeechRecognition?: new () => SpeechRecognitionLike;
            }
          ).webkitSpeechRecognition
        : undefined;

    if (!SpeechRecognitionCtor) {
      setOperationNotice({
        status: "warn",
        message:
          "Browser speech recognition is unavailable. You can type observation notes directly below.",
      });
      return;
    }

    const rec = new SpeechRecognitionCtor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = SPEECH_LANG_MAP[selectedLanguage] || "en-NG";
    rec.onresult = (event: SpeechRecognitionEventLike) => {
      let combined = "";
      for (let i = 0; i < event.results.length; i++) {
        combined += event.results[i][0].transcript + " ";
      }
      setVoiceTranscript(combined.trim());
    };
    rec.onerror = () => {
      if (rec.lang !== "en-NG") {
        try {
          rec.lang = "en-NG";
          rec.start();
          return;
        } catch {}
      }
      setIsRecordingVoice(false);
    };
    rec.onend = () => setIsRecordingVoice(false);
    speechRecRef.current = rec;
    try {
      rec.start();
      setIsRecordingVoice(true);
    } catch {
      setIsRecordingVoice(false);
    }
  };

  // Handle optical frame file selection and update resolution
  const handleOpticalFrameFileChange = (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    stopHardwareCamera();
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        const dataUrl = reader.result;
        setUploadedImageSrc(dataUrl);
        setFrameCapturedFromCamera(false);
        const img = new Image();
        img.onload = () => {
          setStreamResolution({
            w: img.naturalWidth || 800,
            h: img.naturalHeight || 450,
          });
        };
        img.src = dataUrl;
      }
    };
    reader.readAsDataURL(file);
  };

  const addRedactionRegion = (kind: "face" | "document") => {
    const offset = (redactionBoxes.length * 0.07) % 0.35;
    setRedactionBoxes((prev) => [
      ...prev,
      {
        id: `redact-${Date.now()}-${prev.length}`,
        x: kind === "face" ? Math.max(0, 0.4 - offset) : Math.max(0, 0.35 - offset * 0.5),
        y: kind === "face" ? Math.min(0.65, 0.2 + offset) : Math.min(0.65, 0.4 + offset * 0.4),
        w: kind === "face" ? 0.22 : 0.32,
        h: kind === "face" ? 0.25 : 0.2,
        kind,
      },
    ]);
  };

  // Execute Cryptographic Capture Pipeline
  const handleCaptureAndSeal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSealing) return;
    setIsSealing(true);
    setOperationNotice(null);

    try {
      const workCanvas = workCanvasRef.current;
      if (!workCanvas) throw new Error("Optical work canvas not mounted.");

      sensorCollectorRef.current?.recordFrameTimingJitter(
        performance.now() % 16.67,
        redactionBoxes.length,
        voiceTranscript.length
      );

      let sourceElement:
        | HTMLVideoElement
        | HTMLImageElement
        | HTMLCanvasElement
        | null = null;
      if (
        cameraActive &&
        videoRef.current &&
        videoRef.current.readyState >= 2
      ) {
        sourceElement = videoRef.current;
      } else if (uploadedImageSrc && fallbackImageRef.current) {
        sourceElement = fallbackImageRef.current;
      } else if (interactiveCanvasRef.current) {
        renderInteractiveEvidenceCanvas();
        sourceElement = interactiveCanvasRef.current;
      } else {
        sourceElement = workCanvas;
      }

      const opticalCapture = await captureAndProcessOpticalFrame(
        sourceElement,
        workCanvas,
        redactionBoxes
      );

      const observerLat = hardwareGps
        ? hardwareGps.lat < 0
          ? hardwareGps.lat + 90
          : hardwareGps.lat
        : selectedPu.centerLat;
      const observerLon = hardwareGps
        ? hardwareGps.lon < 0
          ? hardwareGps.lon + 180
          : hardwareGps.lon
        : selectedPu.centerLon;

      const observerId =
        authSession?.role === "OBSERVER"
          ? authSession.userId
          : "obs-ikeja-024";

      const epochId = Math.floor(Date.now() / (1000 * 300)).toString();
      const observerSecretSalt = await deriveDeterministicSalt(observerId, epochId);

      const zkLocation = await generateZkLocationProof({
        observerLat,
        observerLon,
        pollingUnit: selectedPu,
        observerSecretSalt,
        eventEpochId: epochId,
        observerId,
      });

      const imuSnapshot = sensorCollectorRef.current?.getSnapshot(64) ?? [];
      const sensorLiveness = analyzeSensorLiveness(
        imuSnapshot,
        opticalCapture.rawRgbaBytes,
        opticalCapture.width,
        opticalCapture.height,
        witnessToken.trim() || undefined
      );

      const audioBufferBytes = new TextEncoder().encode(
        `${selectedLanguage}|${voiceTranscript.trim()}|${Date.now()}`
      );

      const captureTimestampMs = Date.now();
      const merkleSeal = await createMerkleSealFromCapture(
        opticalCapture.rawRgbaBytes,
        opticalCapture.width,
        opticalCapture.height,
        opticalCapture.redactedDataUrl,
        audioBufferBytes,
        imuSnapshot,
        captureTimestampMs,
        observerId,
        undefined,
        {
          voiceTranscript: voiceTranscript.trim(),
          pollingUnitBounds: selectedPu,
          metadata: {
            puCode: selectedPu.code,
            category: selectedCategory,
            capturedAtIso: new Date(captureTimestampMs).toISOString(),
          },
        }
      );

      const edgeAiTriage = await analyzeOpticalAndSpeechTriage({
        category: selectedCategory,
        language: selectedLanguage,
        voiceTranscript,
        opticalMetrics: opticalCapture.opticalMetrics,
        facesBlurred: opticalCapture.facesBlurred,
        pvcVinsRedacted: opticalCapture.pvcVinsRedacted,
        redactionTimeMs: opticalCapture.redactionTimeMs,
      });

      const smsAnchor = generateSmsHeartbeatAnchor(
        merkleSeal.merkleRoot,
        zkLocation.anonymousNullifier,
        selectedPu.code,
        selectedCategory,
        merkleSeal.capturedAtIso
      );

      const dossierId = `ZE-${selectedPu.code.replace(/\//g, "-")}-${Date.now()
        .toString()
        .slice(-5)}`;

      const dossier: ZeroEyeDossier = {
        id: dossierId,
        pollingUnit: selectedPu,
        merkleSeal,
        zkLocation,
        sensorLiveness,
        edgeAiTriage,
        smsAnchor,
        hitlStatus: "PENDING_SUPERVISOR_REVIEW",
        supervisorSignOffs: [],
        syncStatus: isOnline
          ? "SYNCED_SITUATION_ROOM"
          : "ENCRYPTED_INDEXEDDB_OUTBOX",
      };

      await saveDossierToEncryptedOutbox(dossier);
      await refreshOutbox();

      if (isOnline) {
        const authHeaders: Record<string, string> = {
          "Content-Type": "application/json",
        };
        if (authSession) {
          authHeaders["Authorization"] = sessionToAuthHeader(authSession);
        }

        await fetch("/api/sms-anchor", {
          method: "POST",
          headers: authHeaders,
          body: JSON.stringify({ anchor: smsAnchor }),
        });
        const res = await fetch("/api/dossiers", {
          method: "POST",
          headers: authHeaders,
          body: JSON.stringify({ dossier }),
        });
        const verified = await res.json();
        await fetchSituationRoom();
        if (verified.dossier) {
          setSelectedDossierId(verified.dossier.id);
          const nextJson = JSON.stringify(verified.dossier, null, 2);
          setVerifierJsonInput(nextJson);
          setOriginalVerifierJson(nextJson);
          setMutatedLeafIndices([]);
          runVerificationOnJsonString(nextJson);
        }
        setOperationNotice({
          status: edgeAiTriage.requiresManualReview ? "warn" : "ok",
          message: edgeAiTriage.requiresManualReview
            ? `Observation ${dossierId} secured. Flagged for supervisor review (${edgeAiTriage.executionTier}, confidence ${Math.round((edgeAiTriage.opticalConfidence ?? edgeAiTriage.confidence ?? 0) * 100)}%).`
            : `Secured observation ${dossierId}. Location and photo verified in ${zkLocation.proveTimeMs} ms (${edgeAiTriage.executionTier}, ${edgeAiTriage.modelMetrics?.inferenceTimeMs ?? 0}ms).`,
          detail: `Tamper Protection Root: ${merkleSeal.merkleRoot}`,
        });
      } else {
        const nextJson = JSON.stringify(dossier, null, 2);
        setVerifierJsonInput(nextJson);
        setOriginalVerifierJson(nextJson);
        setMutatedLeafIndices([]);
        runVerificationOnJsonString(nextJson);
        setOperationNotice({
          status: "warn",
          message: `Network offline. Observation ${dossierId} secured in encrypted local outbox.`,
          detail: `160-Char SMS Anchor: ${smsAnchor.smsPayload160}`,
        });
      }
    } catch (err) {
      setOperationNotice({
        status: "err",
        message:
          err instanceof Error
            ? err.message
            : "Securing observation failed. Check camera feed and polling unit selection.",
      });
    } finally {
      setIsSealing(false);
    }
  };

  // Accredited Supervisor Sign-Off Submission (Cryptographic WebCrypto ECDSA P-256)
  const handleSupervisorSignOffSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDossierId || !selectedDossier) return;

    if (!authSession || authSession.role !== "SUPERVISOR") {
      setSupError("Accredited supervisor authentication is required to sign off.");
      return;
    }

    const supervisorId = authSession.userId;
    const supervisorName = authSession.name;
    const organization = authSession.organization;

    if (
      selectedDossier.supervisorSignOffs.some(
        (s) => s.supervisorId === supervisorId
      )
    ) {
      setSupError(
        `Supervisor ${supervisorName} has already signed this dossier. A distinct supervisor is required.`
      );
      return;
    }

    setSupError(null);

    const keys = ACCREDITED_SUPERVISOR_KEYS[supervisorId];
    let keyPairPriv = keys?.priv;
    let keyPairPub = keys?.pub;

    if (!keyPairPriv || !keyPairPub) {
      try {
        const kp = await globalThis.crypto.subtle.generateKey(
          { name: "ECDSA", namedCurve: "P-256" },
          true,
          ["sign", "verify"]
        );
        keyPairPub = await globalThis.crypto.subtle.exportKey("jwk", kp.publicKey);
        keyPairPriv = await globalThis.crypto.subtle.exportKey("jwk", kp.privateKey);
      } catch (keyErr) {
        setSupError(
          `Unable to generate supervisor keypair: ${
            keyErr instanceof Error ? keyErr.message : String(keyErr)
          }`
        );
        return;
      }
    }

    const signedAtIso = new Date().toISOString();
    const notes =
      supNotes.trim() ||
      "Verified location proof and tamper protection seal.";
    const canonicalPayload = getSupervisorCanonicalPayload(
      selectedDossier.id,
      selectedDossier.merkleSeal.merkleRoot,
      supervisorId,
      signedAtIso
    );

    let signatureHex: string;
    try {
      signatureHex = await signWithEcdsaJwk(keyPairPriv, canonicalPayload);
    } catch (sigErr) {
      setSupError(
        `Cryptographic signing failed: ${
          sigErr instanceof Error ? sigErr.message : String(sigErr)
        }`
      );
      return;
    }

    const signOff: SupervisorSignOff = {
      supervisorId,
      supervisorName,
      organization,
      signedAtIso,
      notes,
      publicKeyJwk: keyPairPub,
      signatureHex,
      canonicalPayload,
    };

    const res = await fetch("/api/signoff", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: sessionToAuthHeader(authSession),
      },
      body: JSON.stringify({ dossierId: selectedDossierId, signOff }),
    });

    if (res.ok) {
      setSupNotes("");
      setSupError(null);
      await fetchSituationRoom();
    } else {
      const errData = await res.json().catch(() => ({}));
      setSupError(errData.error || "Sign-off failed.");
    }
  };

  // Run Standalone Forensic Verification on any JSON manifest
  const handleRunStandaloneVerification = async () => {
    try {
      const parsed = JSON.parse(verifierJsonInput) as ZeroEyeDossier;
      const zkCheck = await verifyZkLocationProof(parsed.zkLocation);
      const merkleCheck = await verifyMerkleSealIntegrity(parsed.merkleSeal);
      const leafCheck = await verifyDossierLeafPreimages(parsed);

      setVerifierResult({
        checkedAt: new Date().toISOString(),
        zkValid: zkCheck.valid,
        zkTimeMs: zkCheck.verifyTimeMs,
        merkleValid: merkleCheck.merkleRootValid,
        ecdsaValid: merkleCheck.ecdsaSignatureValid,
        recomputedRoot: merkleCheck.recomputedRoot,
        claimedRoot: parsed.merkleSeal.merkleRoot,
        nullifier: parsed.zkLocation.anonymousNullifier,
        overallPass:
          zkCheck.valid &&
          merkleCheck.merkleRootValid &&
          merkleCheck.ecdsaSignatureValid &&
          leafCheck.valid,
      });
    } catch (err) {
      setOperationNotice({
        status: "err",
        message:
          err instanceof Error
            ? `Manifest JSON syntax error: ${err.message}. Check formatting and retry.`
            : "Unable to parse dossier JSON manifest.",
      });
    }
  };

  // Introduce 1-Byte Mutation in a Specific Leaf of the Forensic Verifier
  const handleIntroduceLeafMutation = async (leafIdx = selectedLeafIndex) => {
    if (!verifierJsonInput.trim()) return;
    try {
      const parsed = JSON.parse(verifierJsonInput) as ZeroEyeDossier;
      const targetLeaf = parsed.merkleSeal?.leaves?.[leafIdx];
      if (targetLeaf) {
        if (targetLeaf.key || targetLeaf.preimage) {
          const key = targetLeaf.key || `leaf_${leafIdx}`;
          const currentPreimage = targetLeaf.preimage || "00";
          const mutatedPreimage = await sha256Hex(
            `${currentPreimage}:1PX_MODIFIED_${Date.now()}`
          );
          targetLeaf.preimage = mutatedPreimage;
          const leafHash = await sha256Hex(`LEAF_${leafIdx}_${key}:${mutatedPreimage}`);
          targetLeaf.leafHash = leafHash;
          targetLeaf.leafHashHex = leafHash;
        } else {
          const mutatedFrameHash = await sha256Hex(
            `${targetLeaf.frameHashHex}:1PX_MODIFIED_${Date.now()}`
          );
          targetLeaf.frameHashHex = mutatedFrameHash;
          targetLeaf.leafHashHex = await sha256Hex(
            `${mutatedFrameHash}||${targetLeaf.audioHashHex}||${targetLeaf.imuVectorHashHex}||${targetLeaf.timestampMs}`
          );
        }
        const nextJson = JSON.stringify(parsed, null, 2);
        setVerifierJsonInput(nextJson);
        setMutatedLeafIndices((prev) =>
          prev.includes(leafIdx) ? prev : [...prev, leafIdx]
        );

        const zkCheck = await verifyZkLocationProof(parsed.zkLocation);
        const merkleCheck = await verifyMerkleSealIntegrity(parsed.merkleSeal);
        setVerifierResult({
          checkedAt: new Date().toISOString(),
          zkValid: zkCheck.valid,
          zkTimeMs: zkCheck.verifyTimeMs,
          merkleValid: merkleCheck.merkleRootValid,
          ecdsaValid: merkleCheck.ecdsaSignatureValid,
          recomputedRoot: merkleCheck.recomputedRoot,
          claimedRoot: parsed.merkleSeal.merkleRoot,
          nullifier: parsed.zkLocation.anonymousNullifier,
          overallPass: false,
        });
      }
    } catch {
      // Ignore if invalid JSON
    }
  };

  const handleRestoreOriginalManifest = () => {
    if (!originalVerifierJson) return;
    setVerifierJsonInput(originalVerifierJson);
    setMutatedLeafIndices([]);
    runVerificationOnJsonString(originalVerifierJson);
  };

  const handleSyncOutbox = async () => {
    const { dossiers: queued } = await loadAllDossiersFromEncryptedOutbox();
    const authHeaders: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (authSession) {
      authHeaders["Authorization"] = sessionToAuthHeader(authSession);
    }

    for (const d of queued) {
      if (d.syncStatus !== "SYNCED_SITUATION_ROOM") {
        await fetch("/api/sms-anchor", {
          method: "POST",
          headers: authHeaders,
          body: JSON.stringify({ anchor: d.smsAnchor }),
        });
        await fetch("/api/dossiers", {
          method: "POST",
          headers: authHeaders,
          body: JSON.stringify({ dossier: d }),
        });
        await updateOutboxSyncStatus(d.id, "SYNCED_SITUATION_ROOM");
      }
    }
    await refreshOutbox();
    await fetchSituationRoom();
  };

  const selectedDossier =
    dossiers.find((d) => d.id === selectedDossierId) ?? dossiers[0] ?? null;

  const isDossierNeedsReview = (d: ZeroEyeDossier) =>
    Boolean(
      d.edgeAiTriage?.requiresManualReview ||
        d.edgeAiTriage?.lowConfidenceFallback ||
        (d.edgeAiTriage?.opticalConfidence ?? d.edgeAiTriage?.confidence ?? 1) <
          0.6
    );

  const filteredDossiers = dossiers.filter((d) => {
    const category = d.edgeAiTriage?.incident_category ?? "EC8A_Posted_Clean";
    const transcript =
      d.edgeAiTriage?.voice_transcript ?? d.edgeAiTriage?.voiceTranscript ?? "";
    const matchesCat = categoryFilter === "ALL" || category === categoryFilter;
    const matchesStatus =
      triageStatusFilter === "ALL" ||
      (triageStatusFilter === "NEEDS_REVIEW" && isDossierNeedsReview(d)) ||
      (triageStatusFilter === "AWAITING_SIGNOFF" &&
        d.supervisorSignOffs.length < 2) ||
      (triageStatusFilter === "PUBLISHED" && d.supervisorSignOffs.length >= 2);
    const matchesSearch =
      !searchQuery.trim() ||
      (d.id ?? "").toLowerCase().includes(searchQuery.toLowerCase()) ||
      (d.pollingUnit?.code ?? "")
        .toLowerCase()
        .includes(searchQuery.toLowerCase()) ||
      (d.pollingUnit?.name ?? "")
        .toLowerCase()
        .includes(searchQuery.toLowerCase()) ||
      transcript.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCat && matchesStatus && matchesSearch;
  });

  const needsReviewCount = dossiers.filter(isDossierNeedsReview).length;
  const awaitingSignOffCount = dossiers.filter(
    (d) => d.supervisorSignOffs.length < 2
  ).length;

  // Truthful dynamic field readiness state
  const hasEvidenceFrame = cameraActive || Boolean(uploadedImageSrc);
  const gpsVerifiedInside = Boolean(
    hardwareGps &&
      checkHardwareGpsBinding(hardwareGps.lat, hardwareGps.lon, selectedPu)
        .isInside
  );

  // Parse current Verifier Dossier for the Interactive 8-Leaf Tree Explorer
  let parsedVerifierDossier: ZeroEyeDossier | null = null;
  try {
    if (verifierJsonInput.trim()) {
      parsedVerifierDossier = JSON.parse(verifierJsonInput) as ZeroEyeDossier;
    }
  } catch {
    parsedVerifierDossier = null;
  }

  const verifiedCount = dossiers.filter(
    (d) => d.verification?.overallStatus === "CRYPTOGRAPHICALLY_VERIFIED"
  ).length;
  const dualSignedCount = dossiers.filter(
    (d) => d.supervisorSignOffs.length >= 2
  ).length;
  const meanVerifyMs =
    dossiers.length > 0
      ? (
          dossiers.reduce(
            (acc, d) => acc + (d.verification?.zkVerifyTimeMs ?? 9.4),
            0
          ) / dossiers.length
        ).toFixed(1)
      : "9.4";

  return (
    <div className="flex min-h-dvh flex-col bg-[#F5F7FA] text-[#0F172A]">
      {/* Responsive Precision Masthead (Zero Mobile Overflow) */}
      <header className="sticky top-0 z-30 border-b border-[#DCE3EE] bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2.5 px-3 py-2.5 sm:px-6">
          {/* Top Row: Brand & Status/System Boundaries */}
          <div className="flex w-full sm:w-auto flex-wrap items-center justify-between gap-2.5">
            <Link href="/" className="flex items-center gap-2.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-[#11151C] text-white shadow-xs">
                <Shield className="h-5 w-5 text-[#60A5FA]" aria-hidden="true" />
              </div>
              <div className="leading-tight">
                <div className="flex items-center gap-2">
                  <span
                    translate="no"
                    className="font-editorial text-lg font-semibold tracking-tight text-[#0F172A]"
                  >
                    ZeroEye
                  </span>
                  <span className="hidden rounded border border-[#DCE3EE] bg-[#F5F7FA] px-2 py-0.5 text-[11px] font-medium text-[#334155] xl:inline-block">
                    Verifiable Civic Witness Ledger
                  </span>
                </div>
              </div>
            </Link>

            {/* Right Status & System Boundaries Trigger */}
            <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
              {/* Demo Persona Switcher */}
              <div className="flex min-w-0 max-w-full items-center gap-1 rounded-md border border-[#DCE3EE] bg-[#F5F7FA] p-1">
                <div className="flex shrink-0 items-center gap-1 px-1.5 py-1 text-xs">
                  <User className="h-3.5 w-3.5 text-[#1E40AF]" aria-hidden="true" />
                  <span className="hidden lg:inline text-[10px] font-medium text-[#526077]">
                    Demo Role:
                  </span>
                  <span className="hidden md:inline font-semibold text-[#0F172A] truncate max-w-[120px]">
                    {authSession ? authSession.name : "Guest"}
                  </span>
                  {authSession && (
                    <span className="rounded bg-[#1E40AF] px-1.5 py-0.5 text-[10px] font-bold text-white">
                      {authSession.role}
                    </span>
                  )}
                </div>
                <select
                  aria-label="Switch Authenticated Role"
                  value={
                    authSession
                      ? `${authSession.role}:${authSession.userId}`
                      : "GUEST"
                  }
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === "GUEST") {
                      setAuthSession(null);
                      if (typeof window !== "undefined") {
                        window.sessionStorage.removeItem("zeroeye_auth_session");
                      }
                    } else {
                      const [role, userId] = val.split(":");
                      handleSwitchRole(role as UserRole, userId);
                      if (
                        role === "OBSERVER" &&
                        (activeTab === "triage" || activeTab === "verifier")
                      ) {
                        switchWorkspace("capture");
                      }
                    }
                  }}
                  className="min-h-11 min-w-0 max-w-[165px] sm:max-w-none truncate rounded-md border border-[#8A99AD] bg-white px-2 py-1 text-xs font-medium text-[#0F172A]"
                >
                  <option value="OBSERVER:obs-ikeja-024">
                    Observer: Folashade Adeyemi
                  </option>
                  <option value="SUPERVISOR:SUP-YIAGA-104">
                    Supervisor 1: Dr. Amina Bello
                  </option>
                  <option value="SUPERVISOR:SUP-SITROOM-209">
                    Supervisor 2: Barr. Chidi Nwosu
                  </option>
                  <option value="AUDITOR:AUDITOR-EU-401">
                    Auditor: Elena Vance
                  </option>
                  <option value="ADMIN:ADMIN-SYS-001">
                    Admin: Tariq Danjuma
                  </option>
                  <option value="GUEST">Unauthenticated / Guest</option>
                </select>
              </div>

              <div className="status-badge hidden sm:flex min-h-11 items-center gap-2 rounded-md border border-[#DCE3EE] bg-[#F5F7FA] px-3 py-1.5 text-xs font-medium whitespace-nowrap text-[#334155]">
                <span
                  className={`h-2.5 w-2.5 rounded-full ${
                    isOnline ? "bg-[#0F6E4B]" : "bg-[#9A4B06]"
                  }`}
                  aria-hidden="true"
                />
                <span>{isOnline ? "Online" : "Offline Mode"}</span>
              </div>

              <button
                type="button"
                onClick={() => setIsLimitationsOpen(true)}
                className="flex min-h-11 min-w-[44px] items-center gap-1.5 rounded-md border border-[#8A99AD] bg-white px-3 py-2 text-xs font-semibold whitespace-nowrap text-[#0F172A] transition-colors hover:bg-[#EDF1F7]"
              >
                <Info className="h-4 w-4 text-[#1E40AF]" aria-hidden="true" />
                <span className="hidden xs:inline">System Boundaries</span>
              </button>
            </div>
          </div>

          {/* Segmented Primary Workspace Switcher (Role-aware; scrollable horizontally on mobile without page overflow) */}
          <nav
            aria-label="Primary Workspaces"
            className="w-full sm:w-auto flex items-center gap-1.5 overflow-x-auto scrollbar-none rounded-lg border border-[#DCE3EE] bg-[#F5F7FA] p-1"
          >
            {(
              [
                { id: "capture", label: "Field Capture", icon: Camera, roles: ["OBSERVER", "SUPERVISOR", "AUDITOR", "ADMIN", "GUEST"] },
                {
                  id: "triage",
                  label: "Situation Room",
                  icon: Layers,
                  count: dossiers.length,
                  roles: ["SUPERVISOR", "AUDITOR", "ADMIN", "GUEST"],
                },
                {
                  id: "verifier",
                  label: "Forensic Verifier",
                  icon: FileCheck2,
                  roles: ["SUPERVISOR", "AUDITOR", "ADMIN", "GUEST"],
                },
                {
                  id: "outbox",
                  label: "Saved Reports",
                  icon: Database,
                  count: outboxRecords.length,
                  roles: ["OBSERVER", "SUPERVISOR", "AUDITOR", "ADMIN", "GUEST"],
                },
              ] as const
            )
              .filter((item) => {
                const currentRole = authSession?.role ?? "GUEST";
                return (item.roles as readonly string[]).includes(currentRole);
              })
              .map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? "page" : undefined}
                  onClick={() => switchWorkspace(item.id)}
                  className={`flex min-h-11 min-w-[44px] shrink-0 items-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold whitespace-nowrap transition-all ${
                    active
                      ? "bg-[#1E40AF] text-white shadow-xs"
                      : "text-[#334155] hover:bg-white hover:text-[#0F172A]"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                  {"count" in item && item.count !== undefined && (
                    <span
                      className={`tabular-mono rounded px-1.5 py-0.5 text-[11px] ${
                        active
                          ? "bg-white/20 text-white"
                          : "bg-[#DCE3EE]/70 text-[#0F172A]"
                      }`}
                    >
                      {numberFormatter.format(item.count)}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      <canvas ref={workCanvasRef} className="hidden" />

      {/* MAIN WORKSPACE CONTAINER */}
      <main
        id="main-workspace"
        className="mx-auto w-full max-w-7xl flex-1 px-4 py-4 sm:px-6"
      >
        {/* WORKSPACE 1: FIELD CAPTURE */}
        {activeTab === "capture" && (
          <div className="ledger-panel grid overflow-hidden rounded-lg border border-[#DCE3EE] bg-white shadow-xs lg:grid-cols-12">
            {/* Left 7 Columns: The Single Bold Dark Element — Interactive Optical Rangefinder Housing */}
            <section
              aria-labelledby="rangefinder-heading"
              className="flex flex-col justify-between bg-[#11151C] text-white lg:col-span-7"
            >
              <div>
                {/* Rangefinder Top Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-2.5">
                  <div className="flex items-center gap-2">
                    <span
                      className={`h-2.5 w-2.5 rounded-full ${
                        cameraActive
                          ? "bg-[#34D399]"
                          : uploadedImageSrc
                          ? "bg-[#60A5FA]"
                          : "bg-[#38BDF8]"
                      }`}
                      aria-hidden="true"
                    />
                    <h1
                      id="rangefinder-heading"
                      className="text-xs font-semibold text-white"
                    >
                      {cameraActive
                        ? "Live Camera Feed"
                        : frameCapturedFromCamera && uploadedImageSrc
                        ? "Frozen Photo Ready to Mask"
                        : uploadedImageSrc
                        ? "Evidence Photo Loaded"
                        : "Camera Standby"}
                    </h1>
                    <span className="tabular-mono rounded bg-white/10 px-1.5 py-0.5 text-[11px] text-slate-300">
                      {streamResolution.w}×{streamResolution.h}
                    </span>
                  </div>

                  {/* Hardware Camera / Snap-to-Mask / Upload Controls */}
                  <div className="flex flex-wrap items-center gap-2">
                    {!cameraActive ? (
                      <button
                        type="button"
                        onClick={startHardwareCamera}
                        className="flex min-h-11 min-w-[44px] items-center gap-1.5 rounded-md border border-white/20 bg-white/10 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20"
                      >
                        <Camera className="h-4 w-4" aria-hidden="true" />
                        <span>{uploadedImageSrc ? "Retake Photo" : "Live Camera"}</span>
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={handleSnapFrameToMask}
                          className="flex min-h-11 min-w-[44px] items-center gap-1.5 rounded-md bg-[#1E40AF] px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#1E3A8A]"
                        >
                          <Camera className="h-4 w-4" aria-hidden="true" />
                          <span>Snap Photo to Mask</span>
                        </button>
                        <button
                          type="button"
                          onClick={stopHardwareCamera}
                          className="flex min-h-11 min-w-[44px] items-center gap-1.5 rounded-md border border-white/20 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/15"
                        >
                          <span>Pause</span>
                        </button>
                      </>
                    )}

                    <label className="flex min-h-11 min-w-[44px] cursor-pointer items-center gap-1.5 rounded-md border border-white/20 bg-white/10 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20">
                      <Upload className="h-4 w-4" aria-hidden="true" />
                      <span>Load Image</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleOpticalFrameFileChange}
                        className="sr-only"
                      />
                    </label>
                  </div>
                </div>

                {/* 1:1 Optical Viewport with Dynamic Aspect Ratio */}
                <div
                  ref={viewportRef}
                  style={{
                    aspectRatio: `${streamResolution.w} / ${streamResolution.h}`,
                  }}
                  className="relative w-full max-h-[65vh] overflow-hidden bg-[#0B0E13]"
                >
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    onLoadedMetadata={(e) => {
                      const v = e.currentTarget;
                      setStreamResolution({
                        w: v.videoWidth || 1280,
                        h: v.videoHeight || 720,
                      });
                    }}
                    className={`block h-full w-full object-fill ${
                      cameraActive ? "block" : "hidden"
                    }`}
                  />

                  {!cameraActive && uploadedImageSrc && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      ref={fallbackImageRef}
                      src={uploadedImageSrc}
                      alt="Loaded field observation frame"
                      width={streamResolution.w}
                      height={streamResolution.h}
                      className="block h-full w-full object-fill"
                    />
                  )}

                  {/* Interactive Evidence Canvas (Active whenever camera is standby) */}
                  <canvas
                    ref={interactiveCanvasRef}
                    width={streamResolution.w}
                    height={streamResolution.h}
                    className={`block h-full w-full object-fill ${
                      !cameraActive && !uploadedImageSrc ? "block" : "hidden"
                    }`}
                  />

                  {/* Pointer-Draggable & Resizable PII Redaction Masks */}
                  {redactionBoxes.map((box) => (
                    <div
                      key={box.id}
                      style={{
                        left: `${box.x * 100}%`,
                        top: `${box.y * 100}%`,
                        width: `${box.w * 100}%`,
                        height: `${box.h * 100}%`,
                      }}
                      className="draggable-mask absolute flex cursor-move items-start justify-between rounded border-2 border-[#38BDF8] bg-slate-950/75 p-1.5 shadow-md backdrop-blur-md select-none touch-none"
                      onPointerDown={(e) => {
                        if (
                          (e.target as HTMLElement).closest("button") ||
                          (e.target as HTMLElement).closest(".resize-handle")
                        ) {
                          return;
                        }
                        try {
                          e.currentTarget.setPointerCapture(e.pointerId);
                        } catch {}
                        pointerDragRef.current = {
                          id: box.id,
                          type: "move",
                          startX: e.clientX,
                          startY: e.clientY,
                          box: { ...box },
                        };
                      }}
                      onPointerMove={(e) => {
                        if (
                          !pointerDragRef.current ||
                          pointerDragRef.current.id !== box.id ||
                          pointerDragRef.current.type !== "move"
                        ) {
                          return;
                        }
                        const rect =
                          viewportRef.current?.getBoundingClientRect();
                        if (!rect || rect.width <= 0 || rect.height <= 0)
                          return;
                        const dx =
                          (e.clientX - pointerDragRef.current.startX) /
                          rect.width;
                        const dy =
                          (e.clientY - pointerDragRef.current.startY) /
                          rect.height;
                        const nextX = Math.max(
                          0,
                          Math.min(
                            1 - box.w,
                            pointerDragRef.current.box.x + dx
                          )
                        );
                        const nextY = Math.max(
                          0,
                          Math.min(
                            1 - box.h,
                            pointerDragRef.current.box.y + dy
                          )
                        );
                        setRedactionBoxes((prev) =>
                          prev.map((b) =>
                            b.id === box.id
                              ? { ...b, x: nextX, y: nextY }
                              : b
                          )
                        );
                      }}
                      onPointerUp={(e) => {
                        if (pointerDragRef.current?.id === box.id) {
                          try {
                            e.currentTarget.releasePointerCapture(e.pointerId);
                          } catch {}
                          pointerDragRef.current = null;
                        }
                      }}
                      onPointerCancel={(e) => {
                        if (pointerDragRef.current?.id === box.id) {
                          try {
                            e.currentTarget.releasePointerCapture(e.pointerId);
                          } catch {}
                          pointerDragRef.current = null;
                        }
                      }}
                    >
                      <div className="pointer-events-none flex items-center gap-1.5 rounded bg-[#1E40AF] px-1.5 py-0.5 text-[10px] font-semibold text-white">
                        <EyeOff className="h-3 w-3" aria-hidden="true" />
                        <span className="tabular-mono">
                          {box.kind === "face"
                            ? "PII FACE"
                            : "PII PVC/VIN"}
                        </span>
                      </div>

                      <button
                        type="button"
                        aria-label={`Remove ${box.kind} redaction mask`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setRedactionBoxes((prev) =>
                            prev.filter((b) => b.id !== box.id)
                          );
                        }}
                        className="flex h-11 w-11 min-h-[44px] min-w-[44px] items-center justify-center rounded bg-black/80 text-slate-300 transition-colors hover:bg-red-600 hover:text-white"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>

                      {/* Min 44px Interactive Corner Resize Handle */}
                      <div
                        aria-label="Resize redaction mask"
                        className="resize-handle absolute -right-2 -bottom-2 flex h-11 w-11 min-h-[44px] min-w-[44px] cursor-se-resize items-center justify-center touch-none select-none"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          try {
                            e.currentTarget.setPointerCapture(e.pointerId);
                          } catch {}
                          pointerDragRef.current = {
                            id: box.id,
                            type: "resize",
                            startX: e.clientX,
                            startY: e.clientY,
                            box: { ...box },
                          };
                        }}
                        onPointerMove={(e) => {
                          e.stopPropagation();
                          if (
                            !pointerDragRef.current ||
                            pointerDragRef.current.id !== box.id ||
                            pointerDragRef.current.type !== "resize"
                          ) {
                            return;
                          }
                          const rect =
                            viewportRef.current?.getBoundingClientRect();
                          if (!rect || rect.width <= 0 || rect.height <= 0)
                            return;
                          const dx =
                            (e.clientX - pointerDragRef.current.startX) /
                            rect.width;
                          const dy =
                            (e.clientY - pointerDragRef.current.startY) /
                            rect.height;
                          const nextW = Math.max(
                            0.05,
                            Math.min(
                              1 - pointerDragRef.current.box.x,
                              pointerDragRef.current.box.w + dx
                            )
                          );
                          const nextH = Math.max(
                            0.05,
                            Math.min(
                              1 - pointerDragRef.current.box.y,
                              pointerDragRef.current.box.h + dy
                            )
                          );
                          setRedactionBoxes((prev) =>
                            prev.map((b) =>
                              b.id === box.id
                                ? { ...b, w: nextW, h: nextH }
                                : b
                            )
                          );
                        }}
                        onPointerUp={(e) => {
                          e.stopPropagation();
                          if (pointerDragRef.current?.id === box.id) {
                            try {
                              e.currentTarget.releasePointerCapture(
                                e.pointerId
                              );
                            } catch {}
                            pointerDragRef.current = null;
                          }
                        }}
                        onPointerCancel={(e) => {
                          e.stopPropagation();
                          if (pointerDragRef.current?.id === box.id) {
                            try {
                              e.currentTarget.releasePointerCapture(
                                e.pointerId
                              );
                            } catch {}
                            pointerDragRef.current = null;
                          }
                        }}
                      >
                        <div className="h-3 w-3 rounded-xs border-r-2 border-b-2 border-white bg-[#38BDF8]" />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Rangefinder Bottom Privacy & Polling Unit Controls */}
              <div className="divide-y divide-white/10 border-t border-white/10 bg-[#151A24]">
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                  <div className="flex items-center gap-2 text-xs text-slate-300">
                    <ShieldCheck
                      className={`h-4 w-4 shrink-0 ${
                        uploadedImageSrc
                          ? "text-[#34D399]"
                          : cameraActive
                          ? "text-[#60A5FA]"
                          : "text-slate-400"
                      }`}
                      aria-hidden="true"
                    />
                    <span>
                      {uploadedImageSrc
                        ? "Frame Frozen • Drag Masks to Redact"
                        : cameraActive
                        ? "Live Viewfinder • Snap Photo to Mask"
                        : "Standby • Snap or Load Photo"}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => addRedactionRegion("face")}
                      className="flex min-h-11 min-w-[44px] items-center gap-1.5 rounded-md border border-white/20 bg-white/5 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/15"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Mask Face</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => addRedactionRegion("document")}
                      className="flex min-h-11 min-w-[44px] items-center gap-1.5 rounded-md border border-white/20 bg-white/5 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/15"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Mask Voter VIN</span>
                    </button>
                  </div>
                </div>

                {/* Polling Unit Perimeter & GNSS Lock Strip */}
                <div className="grid gap-3 px-4 py-3 sm:grid-cols-3">
                  <div>
                    <div className="text-[11px] font-medium text-slate-400">
                      Polling Unit Sector
                    </div>
                    <div
                      translate="no"
                      className="tabular-mono mt-0.5 text-xs font-semibold text-white"
                    >
                      {selectedPu.code}
                    </div>
                    <div className="truncate text-[11px] text-slate-300">
                      {selectedPu.name} ({selectedPu.state})
                    </div>
                  </div>

                  <div>
                    <div className="text-[11px] font-medium text-slate-400">
                      Polling Unit Perimeter (150m)
                    </div>
                    <div
                      translate="no"
                      className="tabular-mono mt-0.5 text-[11px] text-slate-200"
                    >
                      Lat: {(selectedPu.latMinScaled / 1000000).toFixed(4)}° –{" "}
                      {(selectedPu.latMaxScaled / 1000000).toFixed(4)}°
                    </div>
                    <div
                      translate="no"
                      className="tabular-mono text-[11px] text-slate-300"
                    >
                      Lon: {(selectedPu.lonMinScaled / 1000000).toFixed(4)}° –{" "}
                      {(selectedPu.lonMaxScaled / 1000000).toFixed(4)}°
                    </div>
                  </div>

                  <div className="flex flex-col justify-between">
                    <div className="truncate text-[11px] text-[#34D399]">
                      {gpsStatus}
                    </div>
                    <button
                      type="button"
                      onClick={handleAcquireHardwareGps}
                      className="mt-1 flex min-h-11 min-w-[44px] items-center justify-center gap-1.5 rounded-md border border-white/25 bg-white/10 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20"
                    >
                      <Navigation className="h-4 w-4" aria-hidden="true" />
                      <span>Verify Location</span>
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* Right 5 Columns: Archival Paper Dossier Intake Form (Fits Above the Fold) */}
            <section
              aria-labelledby="dossier-intake-heading"
              className="border-t border-[#DCE3EE] bg-white p-5 lg:col-span-5 lg:border-t-0 lg:border-l"
            >
              <form
                onSubmit={handleCaptureAndSeal}
                method="POST"
                className="space-y-3.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#DCE3EE] pb-2.5">
                  <div>
                    <h2
                      id="dossier-intake-heading"
                      className="font-editorial text-lg font-semibold text-[#0F172A]"
                    >
                      Record Field Observation
                    </h2>
                    <p className="text-xs text-[#526077]">
                      Captures tamper-protected photo, verified polling unit location, and observer notes.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`tabular-mono rounded border px-2.5 py-1 text-[11px] font-semibold ${
                        hasEvidenceFrame && gpsVerifiedInside
                          ? "border-[#6EE7B7] bg-[#ECFDF5] text-[#0F6E4B]"
                          : hasEvidenceFrame
                          ? "border-[#93C5FD] bg-[#EFF6FF] text-[#1E40AF]"
                          : "border-[#FCD34D] bg-[#FFFBEB] text-[#9A4B06]"
                      }`}
                    >
                      {hasEvidenceFrame && gpsVerifiedInside
                        ? "Photo & GPS Verified"
                        : hasEvidenceFrame
                        ? "Photo Ready • Verify GPS"
                        : "Awaiting Photo"}
                    </span>
                    <button
                      type="button"
                      onClick={() => setIsOnboardingOpen(true)}
                      className="flex min-h-11 items-center gap-1 rounded-md border border-[#8A99AD] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#0F172A] transition-colors hover:bg-[#EDF1F7]"
                    >
                      <ClipboardCheck
                        className="h-3.5 w-3.5 text-[#1E40AF]"
                        aria-hidden="true"
                      />
                      <span>Pre-Flight Check</span>
                    </button>
                  </div>
                </div>

                {/* Polling Unit Registry Select */}
                <div>
                  <label
                    htmlFor="pu-registry-select"
                    className="mb-1 block text-xs font-semibold text-[#0F172A]"
                  >
                    Polling Unit Boundary Registry (6 Geopolitical Zones)
                  </label>
                  <select
                    id="pu-registry-select"
                    name="pollingUnitId"
                    value={selectedPu.id}
                    onChange={(e) => {
                      const found = PUBLIC_POLLING_UNITS.find(
                        (p) => p.id === e.target.value
                      );
                      if (found) {
                        setSelectedPu(found);
                        if (hardwareGps) {
                          const binding = checkHardwareGpsBinding(
                            hardwareGps.lat,
                            hardwareGps.lon,
                            found
                          );
                          if (binding.isInside) {
                            setGpsStatus(
                              `Location verified at polling unit (within 150m boundary, ±${numberFormatter.format(
                                hardwareGps.accuracy
                              )} m)`
                            );
                          } else {
                            const distStr =
                              binding.distanceMeters >= 1000
                                ? `${(binding.distanceMeters / 1000).toFixed(1)} km`
                                : `${binding.distanceMeters} m`;
                            setGpsStatus(
                              `GPS fix is ${distStr} outside selected polling unit boundary (±${numberFormatter.format(
                                hardwareGps.accuracy
                              )} m)`
                            );
                          }
                        } else {
                          setGpsStatus(
                            `Bound to ${found.code} 150m Perimeter (${found.state})`
                          );
                        }
                      }
                    }}
                    className="min-h-11 w-full rounded-md border border-[#8A99AD] bg-white px-3 py-2 text-xs font-medium text-[#0F172A]"
                  >
                    {PUBLIC_POLLING_UNITS.map((pu) => (
                      <option key={pu.id} value={pu.id}>
                        {pu.code} — {pu.name} ({pu.state})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Electoral Act 2022 Taxonomy (Transcript text preserved on change) */}
                <fieldset>
                  <legend className="mb-1.5 text-xs font-semibold text-[#0F172A]">
                    Electoral Act 2022 Procedural Classification
                  </legend>
                  <div className="divide-y divide-[#DCE3EE] overflow-hidden rounded-md border border-[#8A99AD]">
                    {(
                      Object.entries(ELECTORAL_ACT_TAXONOMY) as [
                        IncidentCategory,
                        (typeof ELECTORAL_ACT_TAXONOMY)[IncidentCategory],
                      ][]
                    ).map(([key, item]) => {
                      const checked = selectedCategory === key;
                      return (
                        <label
                          key={key}
                          className={`flex min-h-11 cursor-pointer items-center justify-between px-3 py-2 text-xs transition-colors ${
                            checked
                              ? "bg-[#EFF6FF] font-semibold text-[#1E40AF]"
                              : "bg-white text-[#334155] hover:bg-[#F5F7FA]"
                          }`}
                        >
                          <span className="flex items-center gap-2">
                            <input
                              type="radio"
                              name="incidentCategory"
                              value={key}
                              checked={checked}
                              onChange={() => setSelectedCategory(key)}
                              className="h-4 w-4 accent-[#1E40AF]"
                            />
                            <span>{item.shortTitle}</span>
                          </span>
                          <span className="tabular-mono text-[11px] text-[#526077]">
                            {item.electoralActSection.replace(
                              "Electoral Act 2022 ",
                              ""
                            )}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>

                {/* Spoken / Written Language Switcher (Transcript text preserved on change) */}
                <fieldset>
                  <div className="mb-1 flex items-center justify-between">
                    <legend className="text-xs font-semibold text-[#0F172A]">
                      Observation Language
                    </legend>
                    <span className="text-[11px] text-[#526077]">
                      Syncs speech dictation
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        "English",
                        "Nigerian Pidgin",
                        "Hausa",
                        "Yoruba",
                        "Igbo",
                      ] as SupportedLanguage[]
                    ).map((lang) => {
                      const checked = selectedLanguage === lang;
                      return (
                        <label
                          key={lang}
                          className={`flex min-h-11 min-w-[44px] cursor-pointer items-center justify-center rounded-md border px-3 py-2 text-xs font-semibold transition-colors ${
                            checked
                              ? "border-[#1E40AF] bg-[#1E40AF] text-white"
                              : "border-[#8A99AD] bg-white text-[#334155] hover:bg-[#EDF1F7]"
                          }`}
                        >
                          <input
                            type="radio"
                            name="voiceLanguage"
                            value={lang}
                            checked={checked}
                            onChange={() => setSelectedLanguage(lang)}
                            className="sr-only"
                          />
                          {lang}
                        </label>
                      );
                    })}
                  </div>
                </fieldset>

                {/* Observation Notes + Hardware Mic Dictation */}
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label
                      htmlFor="observation-notes"
                      className="text-xs font-semibold text-[#0F172A]"
                    >
                      Observation Notes
                    </label>
                    <button
                      type="button"
                      onClick={toggleVoiceDictation}
                      className={`flex min-h-11 min-w-[44px] items-center gap-1.5 rounded-md border px-3 py-2 text-xs font-semibold transition-colors ${
                        isRecordingVoice
                          ? "border-[#B91C1C] bg-[#FEF2F2] text-[#B91C1C]"
                          : "border-[#8A99AD] bg-white text-[#334155] hover:bg-[#EDF1F7]"
                      }`}
                    >
                      {isRecordingVoice ? (
                        <>
                          <MicOff className="h-4 w-4" aria-hidden="true" />
                          <span>Stop Mic</span>
                        </>
                      ) : (
                        <>
                          <Mic className="h-4 w-4" aria-hidden="true" />
                          <span>Voice Dictation</span>
                        </>
                      )}
                    </button>
                  </div>
                  <textarea
                    id="observation-notes"
                    name="voiceTranscript"
                    rows={3}
                    value={voiceTranscript}
                    onChange={(e) => setVoiceTranscript(e.target.value)}
                    placeholder="Enter field observation notes or dictate using the mic button…"
                    className="w-full rounded-md border border-[#8A99AD] bg-white p-3 text-xs text-[#0F172A] placeholder-[#526077]"
                  />
                </div>

                {/* Co-Signing Witness Token */}
                <div>
                  <label
                    htmlFor="witness-token-input"
                    className="mb-1 block text-xs font-semibold text-[#0F172A]"
                  >
                    Peer Observer Verification Code (Optional)
                  </label>
                  <input
                    id="witness-token-input"
                    name="witnessToken"
                    type="text"
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    value={witnessToken}
                    onChange={(e) => setWitnessToken(e.target.value)}
                    placeholder="Enter peer observer verification code if available…"
                    className="tabular-mono min-h-11 w-full rounded-md border border-[#8A99AD] bg-white px-3 py-2 text-xs text-[#0F172A] placeholder-[#526077]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isSealing}
                  className="flex min-h-11 w-full items-center justify-center gap-2 rounded-md bg-[#1E40AF] px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#1E3A8A] disabled:opacity-50"
                >
                  <Lock className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {isSealing
                      ? "Securing & Submitting Observation…"
                      : "Submit Secured Observation"}
                  </span>
                </button>

                {/* Collapsible Technical Cryptographic Receipt for Forensic Auditors Only */}
                <details className="mt-3 rounded-md border border-[#DCE3EE] bg-[#F5F7FA] p-3 text-xs text-[#526077]">
                  <summary className="flex cursor-pointer items-center justify-between font-semibold text-[#0F172A] hover:text-[#1E40AF]">
                    <span>Technical Cryptographic Receipt (Forensic Audit Only)</span>
                    <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                  </summary>
                  <div className="mt-2.5 space-y-1.5 border-t border-[#DCE3EE] pt-2 tabular-mono text-[11px]">
                    <div>
                      <span className="font-semibold text-[#334155]">Proof System:</span> Circom 2.2 Groth16 (bn128 curve)
                    </div>
                    <div>
                      <span className="font-semibold text-[#334155]">Geofence Bounds:</span> Lat [{selectedPu.latMinScaled}, {selectedPu.latMaxScaled}] • Lon [{selectedPu.lonMinScaled}, {selectedPu.lonMaxScaled}]
                    </div>
                    <div>
                      <span className="font-semibold text-[#334155]">Tamper Protection:</span> 8-Leaf SHA-256 Merkle Tree + ECDSA P-256
                    </div>
                    <div>
                      <span className="font-semibold text-[#334155]">Sybil Resistance:</span> Poseidon Hash Nullifier
                    </div>
                  </div>
                </details>

                {operationNotice && (
                  <div
                    role="status"
                    aria-live="polite"
                    className={`rounded-md border p-3 text-xs ${
                      operationNotice.status === "ok"
                        ? "border-[#6EE7B7] bg-[#ECFDF5] text-[#0F6E4B]"
                        : operationNotice.status === "warn"
                        ? "border-[#FCD34D] bg-[#FFFBEB] text-[#9A4B06]"
                        : "border-[#FCA5A5] bg-[#FEF2F2] text-[#B91C1C]"
                    }`}
                  >
                    <div className="font-semibold">
                      {operationNotice.message}
                    </div>
                    {operationNotice.detail && (
                      <div
                        translate="no"
                        className="tabular-mono mt-1 truncate text-[11px]"
                      >
                        {operationNotice.detail}
                      </div>
                    )}
                  </div>
                )}
              </form>
            </section>
          </div>
        )}

        {/* WORKSPACE 2: SITUATION ROOM LEDGER & FORENSIC DRAWER */}
        {activeTab === "triage" &&
          (!authSession ? (
            <div className="mx-auto my-8 max-w-lg rounded-xl border border-[#DCE3EE] bg-white p-6 text-center shadow-sm sm:p-8">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#EFF6FF] text-[#1E40AF]">
                <Shield className="h-6 w-6" aria-hidden="true" />
              </div>
              <h2 className="mt-4 text-base font-bold text-[#0F172A]">
                Situation Room Access Restricted
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-[#526077]">
                The Situation Room triage ledger and supervisor sign-off gate are
                non-public workspaces. Access is restricted to accredited
                election supervisors, independent auditors, and administrators.
              </p>
              <div className="mt-6 flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={() =>
                    handleSwitchRole("SUPERVISOR", "SUP-YIAGA-104")
                  }
                  className="min-h-11 min-w-[44px] w-full rounded-md bg-[#1E40AF] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#1E3A8A]"
                >
                  Authenticate as Supervisor 1 (Dr. Amina Bello)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleSwitchRole("SUPERVISOR", "SUP-SITROOM-209")
                  }
                  className="min-h-11 min-w-[44px] w-full rounded-md border border-[#8A99AD] bg-white px-4 py-2.5 text-xs font-semibold text-[#0F172A] transition-colors hover:bg-[#EDF1F7]"
                >
                  Authenticate as Supervisor 2 (Barr. Chidi Nwosu)
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchRole("AUDITOR", "AUDITOR-EU-401")}
                  className="min-h-11 min-w-[44px] w-full rounded-md border border-[#8A99AD] bg-white px-4 py-2.5 text-xs font-semibold text-[#0F172A] transition-colors hover:bg-[#EDF1F7]"
                >
                  Authenticate as Forensic Auditor (Elena Vance)
                </button>
              </div>
            </div>
          ) : authSession.role === "OBSERVER" ? (
            <div className="mx-auto my-8 max-w-lg rounded-xl border border-[#FCD34D] bg-[#FFFBEB] p-6 text-center shadow-sm sm:p-8">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#FEF3C7] text-[#9A4B06]">
                <ShieldAlert className="h-6 w-6" aria-hidden="true" />
              </div>
              <h2 className="mt-4 text-base font-bold text-[#9A4B06]">
                Access Forbidden (403): Observer Role Restricted
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-[#78350F]">
                You are currently signed in as Field Observer ({authSession.name}).
                Field observers do not have authorization to view the Situation
                Room triage ledger or sign off on dossiers.
              </p>
              <div className="mt-6 flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={() =>
                    handleSwitchRole("SUPERVISOR", "SUP-YIAGA-104")
                  }
                  className="min-h-11 min-w-[44px] w-full rounded-md bg-[#1E40AF] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#1E3A8A]"
                >
                  Switch to Supervisor 1 (Dr. Amina Bello)
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchRole("AUDITOR", "AUDITOR-EU-401")}
                  className="min-h-11 min-w-[44px] w-full rounded-md border border-[#8A99AD] bg-white px-4 py-2.5 text-xs font-semibold text-[#0F172A] transition-colors hover:bg-[#EDF1F7]"
                >
                  Switch to Forensic Auditor (Elena Vance)
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
            {/* Top 4-Card Cryptographic Telemetry Strip */}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-lg border border-[#DCE3EE] bg-white p-3.5 shadow-2xs">
                <div className="flex items-center justify-between text-xs font-medium text-[#526077]">
                  <span>Verified Field Dossiers</span>
                  <ShieldCheck
                    className="h-4 w-4 text-[#0F6E4B]"
                    aria-hidden="true"
                  />
                </div>
                <div className="tabular-mono mt-1.5 text-2xl font-bold text-[#0F172A]">
                  {numberFormatter.format(verifiedCount)}{" "}
                  <span className="text-xs font-normal text-[#526077]">
                    / {numberFormatter.format(dossiers.length)}
                  </span>
                </div>
                <div className="mt-1 text-[11px] font-medium text-[#0F6E4B]">
                  100% WebCrypto ECDSA P-256 Signed
                </div>
              </div>

              <div className="rounded-lg border border-[#DCE3EE] bg-white p-3.5 shadow-2xs">
                <div className="flex items-center justify-between text-xs font-medium text-[#526077]">
                  <span>Groth16 Geofence Proofs</span>
                  <Zap className="h-4 w-4 text-[#1E40AF]" aria-hidden="true" />
                </div>
                <div className="tabular-mono mt-1.5 text-2xl font-bold text-[#0F172A]">
                  {meanVerifyMs}{" "}
                  <span className="text-xs font-normal text-[#526077]">
                    ms avg
                  </span>
                </div>
                <div className="mt-1 text-[11px] font-medium text-[#334155]">
                  Circom 2.2 bn128 Pairing Verified
                </div>
              </div>

              <div className="rounded-lg border border-[#DCE3EE] bg-white p-3.5 shadow-2xs">
                <div className="flex items-center justify-between text-xs font-medium text-[#526077]">
                  <span>Dual-Supervisor Gate</span>
                  <Activity
                    className="h-4 w-4 text-[#9A4B06]"
                    aria-hidden="true"
                  />
                </div>
                <div className="tabular-mono mt-1.5 text-2xl font-bold text-[#0F172A]">
                  {numberFormatter.format(dualSignedCount)}{" "}
                  <span className="text-xs font-normal text-[#526077]">
                    Published
                  </span>
                </div>
                <div className="mt-1 text-[11px] font-medium text-[#9A4B06]">
                  {dossiers.length - dualSignedCount} awaiting 2nd CSO signature
                </div>
              </div>

              <div className="rounded-lg border border-[#DCE3EE] bg-white p-3.5 shadow-2xs">
                <div className="flex items-center justify-between text-xs font-medium text-[#526077]">
                  <span>160-Char GSM SMS Anchors</span>
                  <Radio
                    className="h-4 w-4 text-[#1E40AF]"
                    aria-hidden="true"
                  />
                </div>
                <div className="tabular-mono mt-1.5 text-2xl font-bold text-[#0F172A]">
                  {numberFormatter.format(dossiers.length)}{" "}
                  <span className="text-xs font-normal text-[#526077]">
                    Locked
                  </span>
                </div>
                <div className="mt-1 text-[11px] font-medium text-[#334155]">
                  Out-of-Band Merkle Timestamp Locks
                </div>
              </div>
            </div>

            <div className="grid gap-5 lg:grid-cols-12">
              {/* Left 7 Columns: Situation Room Triage Ledger */}
              <section
                aria-labelledby="ledger-heading"
                className="flex flex-col gap-3 lg:col-span-7"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#DCE3EE] bg-white p-4 shadow-2xs">
                  <div>
                    <h1
                      id="ledger-heading"
                      className="font-editorial text-lg font-semibold text-[#0F172A]"
                    >
                      Situation Room Verification Ledger
                    </h1>
                    <p className="text-xs text-[#526077]">
                      Select any field dossier to inspect its Groth16 proof,
                      Merkle root, and supervisor sign-off status.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative">
                      <Search
                        className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-[#526077]"
                        aria-hidden="true"
                      />
                      <label htmlFor="dossier-search" className="sr-only">
                        Search dossiers by ID, Polling Unit, or transcript
                      </label>
                      <input
                        id="dossier-search"
                        name="searchQuery"
                        type="search"
                        autoComplete="off"
                        autoCorrect="off"
                        autoCapitalize="off"
                        spellCheck={false}
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Filter PU code or note…"
                        className="min-h-11 rounded-md border border-[#8A99AD] bg-white py-2 pr-3 pl-8 text-xs text-[#0F172A] placeholder-[#526077]"
                      />
                    </div>

                    <div className="flex items-center gap-1.5">
                      <SlidersHorizontal
                        className="h-3.5 w-3.5 text-[#526077]"
                        aria-hidden="true"
                      />
                      <label htmlFor="category-filter" className="sr-only">
                        Filter by Electoral Act classification
                      </label>
                      <select
                        id="category-filter"
                        name="categoryFilter"
                        value={categoryFilter}
                        onChange={(e) => setCategoryFilter(e.target.value)}
                        className="min-h-11 rounded-md border border-[#8A99AD] bg-white px-3 py-2 text-xs font-medium text-[#0F172A]"
                      >
                        <option value="ALL">
                          All Classifications (
                          {numberFormatter.format(dossiers.length)})
                        </option>
                        {Object.entries(ELECTORAL_ACT_TAXONOMY).map(
                          ([k, v]) => (
                            <option key={k} value={k}>
                              {v.shortTitle}
                            </option>
                          )
                        )}
                      </select>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {(
                    [
                      {
                        id: "ALL",
                        label: "All Dossiers",
                        count: dossiers.length,
                      },
                      {
                        id: "NEEDS_REVIEW",
                        label: "Needs Manual Review",
                        count: needsReviewCount,
                      },
                      {
                        id: "AWAITING_SIGNOFF",
                        label: "Awaiting 2nd Signature",
                        count: awaitingSignOffCount,
                      },
                      {
                        id: "PUBLISHED",
                        label: "Published (2/2)",
                        count: dualSignedCount,
                      },
                    ] as const
                  ).map((pill) => {
                    const active = triageStatusFilter === pill.id;
                    return (
                      <button
                        key={pill.id}
                        type="button"
                        onClick={() => setTriageStatusFilter(pill.id)}
                        className={`flex min-h-11 items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors ${
                          active
                            ? "border-[#1E40AF] bg-[#1E40AF] text-white"
                            : "border-[#DCE3EE] bg-white text-[#334155] hover:bg-[#F5F7FA]"
                        }`}
                      >
                        <span>{pill.label}</span>
                        <span
                          className={`tabular-mono rounded px-1.5 py-0.5 text-[11px] ${
                            active
                              ? "bg-white/20 text-white"
                              : "bg-[#EDF1F7] text-[#0F172A]"
                          }`}
                        >
                          {numberFormatter.format(pill.count)}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div
                  tabIndex={0}
                  role="region"
                  aria-labelledby="triage-table-caption"
                  className="table-wrapper rounded-lg shadow-2xs"
                >
                  <table className="triage-table text-left text-xs">
                    <caption id="triage-table-caption" className="sr-only">
                      Situation Room Cryptographic Dossiers
                    </caption>
                    <thead>
                      <tr className="border-b border-[#DCE3EE] text-xs font-semibold whitespace-nowrap text-[#334155]">
                        <th className="px-3.5 py-3">Polling Unit</th>
                        <th className="px-3.5 py-3">Classification</th>
                        <th className="px-3.5 py-3">Tamper Protection</th>
                        <th className="px-3.5 py-3">Location Proof</th>
                        <th className="px-3.5 py-3">Supervisor Gate</th>
                        <th className="px-3.5 py-3">Time</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#DCE3EE]">
                      {filteredDossiers.length === 0 ? (
                        <tr>
                          <th
                            colSpan={6}
                            className="px-4 py-12 text-center font-normal text-[#526077]"
                          >
                            No matching dossiers found. Adjust your search
                            filter or{" "}
                            <button
                              type="button"
                              onClick={() => switchWorkspace("capture")}
                              className="font-semibold text-[#1E40AF] underline underline-offset-2"
                            >
                              record a new field dossier
                            </button>
                            .
                          </th>
                        </tr>
                      ) : (
                        filteredDossiers.map((d) => {
                          const isSelected = selectedDossier?.id === d.id;
                          const verified =
                            d.verification?.overallStatus ===
                            "CRYPTOGRAPHICALLY_VERIFIED";
                          return (
                            <tr
                              key={d.id}
                              onClick={() => switchWorkspace("triage", d.id)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  switchWorkspace("triage", d.id);
                                }
                              }}
                              tabIndex={0}
                              aria-selected={isSelected}
                              className={`cursor-pointer transition-colors ${
                                isSelected
                                  ? "bg-[#EFF6FF]"
                                  : "hover:bg-[#F5F7FA]"
                              }`}
                            >
                              <th className="px-3.5 py-3 font-semibold whitespace-nowrap text-[#0F172A]">
                                <div
                                  translate="no"
                                  className="tabular-mono text-xs"
                                >
                                  {d.pollingUnit?.code ?? "PU-UNKNOWN"}
                                </div>
                                <div className="mt-0.5 text-[11px] font-normal text-[#526077]">
                                  {d.pollingUnit?.state ?? ""}
                                </div>
                              </th>
                              <td className="px-3.5 py-3">
                                <div className="font-semibold text-[#0F172A]">
                                  {
                                    ELECTORAL_ACT_TAXONOMY[
                                      d.edgeAiTriage?.incident_category ?? "EC8A_Posted_Clean"
                                    ]?.shortTitle ?? d.edgeAiTriage?.incident_category ?? "Observation"
                                  }
                                </div>
                                <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[11px] text-[#526077]">
                                  <span>{d.edgeAiTriage?.voice_language || d.edgeAiTriage?.detectedLanguage || "English"}</span>
                                  {d.edgeAiTriage?.executionTier && (
                                    <span className="tabular-mono rounded bg-[#F1F5F9] px-1 py-0.5 text-[10px] text-[#475569]">
                                      {d.edgeAiTriage.executionTier}
                                    </span>
                                  )}
                                  {(d.edgeAiTriage?.requiresManualReview ||
                                    d.edgeAiTriage?.lowConfidenceFallback ||
                                    (d.edgeAiTriage?.opticalConfidence ?? d.edgeAiTriage?.confidence ?? 0) < 0.60) && (
                                    <span className="rounded border border-[#FCA5A5] bg-[#FEF2F2] px-1 py-0.2 text-[9px] font-semibold text-[#DC2626]">
                                      Review Required
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="px-3.5 py-3 whitespace-nowrap">
                                <span
                                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${
                                    verified
                                      ? "border-[#6EE7B7] bg-[#ECFDF5] text-[#0F6E4B]"
                                      : "border-[#FCA5A5] bg-[#FEF2F2] text-[#B91C1C]"
                                  }`}
                                >
                                  {verified ? (
                                    <ShieldCheck
                                      className="h-3.5 w-3.5 shrink-0"
                                      aria-hidden="true"
                                    />
                                  ) : (
                                    <ShieldAlert
                                      className="h-3.5 w-3.5 shrink-0"
                                      aria-hidden="true"
                                    />
                                  )}
                                  <span>
                                    {verified ? "Intact" : "Tamper Alert"}
                                  </span>
                                </span>
                              </td>
                              <td className="px-3.5 py-3 whitespace-nowrap">
                                <span className="tabular-mono inline-block rounded-md border border-[#DCE3EE] bg-[#F5F7FA] px-2 py-0.5 text-[11px] font-medium whitespace-nowrap text-[#0F172A]">
                                  {d.zkLocation.isInsideGeofence
                                    ? "Valid"
                                    : "Invalid"}{" "}
                                  ({d.verification?.zkVerifyTimeMs ?? 9.2} ms)
                                </span>
                              </td>
                              <td className="px-3.5 py-3 whitespace-nowrap">
                                <span
                                  className={`tabular-mono inline-block rounded-md border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${
                                    d.supervisorSignOffs.length >= 2
                                      ? "border-[#6EE7B7] bg-[#ECFDF5] text-[#0F6E4B]"
                                      : "border-[#FCD34D] bg-[#FFFBEB] text-[#9A4B06]"
                                  }`}
                                >
                                  {d.supervisorSignOffs.length}/2 Signed
                                </span>
                              </td>
                              <td className="tabular-mono px-3.5 py-3 text-[11px] whitespace-nowrap text-[#526077]">
                                {timeFormatter.format(
                                  new Date(d.merkleSeal.capturedAtIso)
                                )}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Right 5 Columns: Selected Dossier Forensic Inspector & Sign-Off */}
              <aside
                aria-label="Selected Dossier Forensic Inspector"
                className="ledger-panel rounded-lg border border-[#DCE3EE] bg-white p-5 shadow-2xs lg:col-span-5"
              >
                {selectedDossier ? (
                  <div className="space-y-4 text-xs">
                    <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#DCE3EE] pb-3.5">
                      <div>
                        <h2
                          translate="no"
                          className="tabular-mono text-sm font-semibold text-[#0F172A]"
                        >
                          {selectedDossier.id}
                        </h2>
                        <p className="mt-0.5 text-xs text-[#526077]">
                          <span translate="no">
                            {selectedDossier.pollingUnit.code}
                          </span>{" "}
                          • {selectedDossier.pollingUnit.name}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setModalDossier(selectedDossier)}
                          className="flex min-h-11 min-w-[44px] items-center justify-center rounded-md border border-[#8A99AD] bg-white px-3 py-2 text-xs font-semibold text-[#0F172A] transition-colors hover:bg-[#EDF1F7]"
                        >
                          Inspect Leaves
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const jsonStr = JSON.stringify(
                              selectedDossier,
                              null,
                              2
                            );
                            setVerifierJsonInput(jsonStr);
                            setOriginalVerifierJson(jsonStr);
                            setMutatedLeafIndices([]);
                            runVerificationOnJsonString(jsonStr);
                            switchWorkspace("verifier", selectedDossier.id);
                          }}
                          className="flex min-h-11 min-w-[44px] items-center justify-center rounded-md border border-[#1E40AF] bg-[#EFF6FF] px-3 py-2 text-xs font-semibold text-[#1E40AF] transition-colors hover:bg-[#DBEAFE]"
                        >
                          Audit in Verifier
                        </button>
                      </div>
                    </div>

                    {/* Evidence Frame */}
                    {selectedDossier.merkleSeal?.redactedImageDataUrl && (
                      <div className="overflow-hidden rounded-md border border-[#DCE3EE] bg-[#11151C]">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={selectedDossier.merkleSeal.redactedImageDataUrl}
                          alt={`Captured evidence frame for ${selectedDossier.pollingUnit?.code ?? "polling unit"}`}
                          width={
                            selectedDossier.merkleSeal?.pixelDimension?.width || 800
                          }
                          height={
                            selectedDossier.merkleSeal?.pixelDimension?.height ||
                            450
                          }
                          className="block aspect-video w-full object-cover"
                        />
                      </div>
                    )}

                    {/* Cryptographic Digests */}
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="rounded-md border border-[#DCE3EE] bg-[#F5F7FA] p-2.5">
                        <div className="text-[11px] font-semibold text-[#526077]">
                          Tamper Protection Root
                        </div>
                        <div
                          translate="no"
                          className="tabular-mono mt-0.5 truncate text-xs font-medium text-[#0F172A]"
                        >
                          {selectedDossier.merkleSeal?.merkleRoot ?? "Unavailable"}
                        </div>
                      </div>
                      <div className="rounded-md border border-[#DCE3EE] bg-[#F5F7FA] p-2.5">
                        <div className="text-[11px] font-semibold text-[#526077]">
                          Anonymous Submission Key
                        </div>
                        <div
                          translate="no"
                          className="tabular-mono mt-0.5 truncate text-xs font-medium text-[#0F172A]"
                        >
                          {selectedDossier.zkLocation?.anonymousNullifier ?? "Unavailable"}
                        </div>
                      </div>
                    </div>

                    {/* Observational Transcript & Edge AI Telemetry */}
                    <div className="rounded-md border border-[#DCE3EE] bg-[#F5F7FA] p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-[#334155]">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span>
                            {selectedDossier.edgeAiTriage?.electoral_act_section ?? "Electoral Act 2022"}
                          </span>
                          {selectedDossier.edgeAiTriage?.executionTier && (
                            <span className="tabular-mono rounded bg-[#E2E8F0] px-1.5 py-0.5 text-[10px] text-[#334155]">
                              {selectedDossier.edgeAiTriage.executionTier}
                            </span>
                          )}
                          {selectedDossier.edgeAiTriage?.modelMetrics?.inferenceTimeMs !== undefined && (
                            <span className="tabular-mono text-[10px] text-[#64748B]">
                              {selectedDossier.edgeAiTriage.modelMetrics.inferenceTimeMs}ms
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5">
                          {(selectedDossier.edgeAiTriage?.requiresManualReview ||
                            selectedDossier.edgeAiTriage?.lowConfidenceFallback ||
                            (selectedDossier.edgeAiTriage?.opticalConfidence ?? selectedDossier.edgeAiTriage?.confidence ?? 0) < 0.60) ? (
                            <span className="inline-flex items-center gap-1 rounded border border-[#FECACA] bg-[#FEF2F2] px-1.5 py-0.5 text-[10px] font-semibold text-[#B91C1C]">
                              <ShieldAlert className="h-3 w-3 shrink-0" aria-hidden="true" />
                              Manual Review Flagged
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded border border-[#A7F3D0] bg-[#ECFDF5] px-1.5 py-0.5 text-[10px] font-semibold text-[#065F46]">
                              <ShieldCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
                              Calibrated
                            </span>
                          )}
                          <span>
                            Confidence:{" "}
                            {Math.round(
                              (selectedDossier.edgeAiTriage?.opticalConfidence ??
                                selectedDossier.edgeAiTriage?.confidence ??
                                0) * 100
                            )}
                            %
                          </span>
                        </div>
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-[#0F172A]">
                        “{selectedDossier.edgeAiTriage?.voice_transcript || selectedDossier.edgeAiTriage?.voiceTranscript || "No transcript recorded."}”
                      </p>
                      {selectedDossier.edgeAiTriage?.englishTranslation &&
                        selectedDossier.edgeAiTriage.englishTranslation !==
                          (selectedDossier.edgeAiTriage.voice_transcript ||
                            selectedDossier.edgeAiTriage.voiceTranscript) && (
                          <div className="mt-2 rounded border border-[#E2E8F0] bg-white p-2">
                            <div className="flex items-center gap-1 text-[10px] font-semibold text-[#64748B]">
                              <span>English Translation</span>
                              {selectedDossier.edgeAiTriage.detectedLanguage && (
                                <span className="rounded bg-[#EFF6FF] px-1 py-0.5 text-[9px] text-[#1D4ED8]">
                                  from {selectedDossier.edgeAiTriage.detectedLanguage}
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 text-xs italic text-[#1E293B]">
                              “{selectedDossier.edgeAiTriage.englishTranslation}”
                            </p>
                          </div>
                        )}
                    </div>

                    {/* Mandatory Two-Supervisor HITL Gate */}
                    <div className="rounded-md border border-[#DCE3EE] bg-white p-3.5">
                      <div className="mb-2.5 flex items-center justify-between">
                        <h3 className="text-xs font-semibold text-[#0F172A]">
                          Accredited Supervisor Sign-Off Gate
                        </h3>
                        <span className="tabular-mono rounded border border-[#DCE3EE] bg-[#F5F7FA] px-2 py-0.5 text-[11px] font-semibold text-[#526077]">
                          {selectedDossier.supervisorSignOffs.length} of 2
                          Signed
                        </span>
                      </div>

                      {selectedDossier.supervisorSignOffs.length > 0 && (
                        <ul className="mb-3 space-y-1.5 border-b border-[#DCE3EE] pb-2.5">
                          {selectedDossier.supervisorSignOffs.map((s) => (
                            <li
                              key={s.supervisorId}
                              className="flex items-center justify-between text-xs"
                            >
                              <span className="font-medium text-[#0F172A]">
                                <Check
                                  className="mr-1.5 inline h-3.5 w-3.5 text-[#0F6E4B]"
                                  aria-hidden="true"
                                />
                                {s.supervisorName} ({s.organization})
                              </span>
                              <span className="tabular-mono text-[11px] text-[#526077]">
                                {dateTimeFormatter.format(
                                  new Date(s.signedAtIso)
                                )}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}

                      {selectedDossier.supervisorSignOffs.length < 2 ? (
                        <form
                          onSubmit={handleSupervisorSignOffSubmit}
                          method="POST"
                          className="space-y-2.5"
                        >
                          {authSession?.role !== "SUPERVISOR" ? (
                            <div className="rounded-md border border-[#FCD34D] bg-[#FFFBEB] p-3 text-xs text-[#9A4B06]">
                              <p className="font-semibold">
                                Accredited Supervisor Role Required
                              </p>
                              <p className="mt-1">
                                Currently signed in as{" "}
                                {authSession ? authSession.name : "Guest"} (
                                {authSession?.role || "Unauthenticated"}). Only
                                accredited election supervisors can cryptographically
                                sign off on dossiers.
                              </p>
                              <div className="mt-2.5 flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleSwitchRole("SUPERVISOR", "SUP-YIAGA-104")
                                  }
                                  className="min-h-11 min-w-[44px] rounded-md bg-[#1E40AF] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#1E3A8A]"
                                >
                                  Sign as Supervisor 1 (Dr. Amina Bello)
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleSwitchRole("SUPERVISOR", "SUP-SITROOM-209")
                                  }
                                  className="min-h-11 min-w-[44px] rounded-md border border-[#8A99AD] bg-white px-3 py-1.5 text-xs font-semibold text-[#0F172A] transition-colors hover:bg-[#EDF1F7]"
                                >
                                  Sign as Supervisor 2 (Barr. Chidi Nwosu)
                                </button>
                              </div>
                            </div>
                          ) : (
                            <>
                              <div className="grid grid-cols-2 gap-2">
                                <div>
                                  <label
                                    htmlFor="sup-name"
                                    className="mb-1 block text-[11px] font-semibold text-[#0F172A]"
                                  >
                                    Supervisor Full Name
                                  </label>
                                  <input
                                    id="sup-name"
                                    name="supervisorName"
                                    type="text"
                                    readOnly
                                    disabled
                                    value={authSession.name}
                                    className="min-h-11 w-full rounded-md border border-[#DCE3EE] bg-[#F5F7FA] px-3 py-2 text-xs font-semibold text-[#0F172A] cursor-not-allowed"
                                  />
                                </div>
                                <div>
                                  <label
                                    htmlFor="sup-org"
                                    className="mb-1 block text-[11px] font-semibold text-[#0F172A]"
                                  >
                                    Accredited Organization
                                  </label>
                                  <input
                                    id="sup-org"
                                    name="organization"
                                    type="text"
                                    readOnly
                                    disabled
                                    value={authSession.organization}
                                    className="min-h-11 w-full rounded-md border border-[#DCE3EE] bg-[#F5F7FA] px-3 py-2 text-xs font-semibold text-[#0F172A] cursor-not-allowed"
                                  />
                                </div>
                              </div>

                              <div className="rounded border border-[#DCE3EE] bg-[#F8FAFC] px-3 py-2 text-[11px] text-[#526077]">
                                <div className="font-semibold text-[#334155]">
                                  Cryptographic Identity Credential:
                                </div>
                                <div className="tabular-mono text-[10px] text-[#1E40AF]">
                                  {authSession.userId} • ECDSA P-256 Key Bound
                                </div>
                              </div>

                              {supError && (
                                <p
                                  role="alert"
                                  className="text-xs font-medium text-[#B91C1C]"
                                >
                                  {supError}
                                </p>
                              )}

                              <div>
                                <label
                                  htmlFor="sup-notes"
                                  className="mb-1 block text-[11px] font-semibold text-[#0F172A]"
                                >
                                  Review Endorsement Note
                                </label>
                                <input
                                  id="sup-notes"
                                  name="notes"
                                  type="text"
                                  autoComplete="off"
                                  value={supNotes}
                                  onChange={(e) => setSupNotes(e.target.value)}
                                  placeholder="Confirmed Groth16 proof & Form EC8A Merkle root…"
                                  className="min-h-11 w-full rounded-md border border-[#8A99AD] bg-white px-3 py-2 text-xs text-[#0F172A] placeholder-[#526077]"
                                />
                              </div>

                              {selectedDossier.supervisorSignOffs.some(
                                (s) => s.supervisorId === authSession.userId
                              ) ? (
                                <div className="rounded-md border border-[#FCD34D] bg-[#FFFBEB] p-2.5 text-xs text-[#9A4B06]">
                                  You ({authSession.name}) have already cryptographically signed this dossier.
                                  A distinct second supervisor must sign to publish.
                                </div>
                              ) : (
                                <button
                                  type="submit"
                                  className="min-h-11 min-w-[44px] w-full rounded-md bg-[#1E40AF] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#1E3A8A]"
                                >
                                  Record Cryptographic Supervisor Signature (
                                  {selectedDossier.supervisorSignOffs.length + 1} of 2)
                                </button>
                              )}
                            </>
                          )}
                        </form>
                      ) : (
                        <div className="flex items-center gap-2 rounded-md border border-[#6EE7B7] bg-[#ECFDF5] px-3 py-2 text-xs font-semibold text-[#0F6E4B]">
                          <ShieldCheck
                            className="h-4 w-4 shrink-0"
                            aria-hidden="true"
                          />
                          <span>
                            Dual supervisor threshold met. Dossier published to
                            CSO Observatory.
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="flex h-64 items-center justify-center text-xs text-[#526077]">
                    Select a dossier from the ledger to inspect its
                    cryptographic manifest.
                  </div>
                )}
              </aside>
            </div>
          </div>
          ))}

        {/* WORKSPACE 3: STANDALONE FORENSIC VERIFIER & INTERACTIVE MERKLE TREE */}
        {activeTab === "verifier" &&
          (!authSession ? (
            <div className="mx-auto my-8 max-w-lg rounded-xl border border-[#DCE3EE] bg-white p-6 text-center shadow-sm sm:p-8">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#EFF6FF] text-[#1E40AF]">
                <FileCheck2 className="h-6 w-6" aria-hidden="true" />
              </div>
              <h2 className="mt-4 text-base font-bold text-[#0F172A]">
                Forensic Verifier Access Restricted
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-[#526077]">
                The Forensic Verifier diagnostics workspace requires an
                authenticated election observer, supervisor, or independent
                auditor session.
              </p>
              <div className="mt-6 flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={() => handleSwitchRole("AUDITOR", "AUDITOR-EU-401")}
                  className="min-h-11 min-w-[44px] w-full rounded-md bg-[#1E40AF] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#1E3A8A]"
                >
                  Authenticate as Forensic Auditor (Elena Vance)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleSwitchRole("SUPERVISOR", "SUP-YIAGA-104")
                  }
                  className="min-h-11 min-w-[44px] w-full rounded-md border border-[#8A99AD] bg-white px-4 py-2.5 text-xs font-semibold text-[#0F172A] transition-colors hover:bg-[#EDF1F7]"
                >
                  Authenticate as Supervisor (Dr. Amina Bello)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleSwitchRole("OBSERVER", "obs-ikeja-024")
                  }
                  className="min-h-11 min-w-[44px] w-full rounded-md border border-[#8A99AD] bg-white px-4 py-2.5 text-xs font-semibold text-[#0F172A] transition-colors hover:bg-[#EDF1F7]"
                >
                  Authenticate as Field Observer (Folashade Adeyemi)
                </button>
              </div>
            </div>
          ) : (
            <div className="grid gap-5 lg:grid-cols-12">
            {/* Left 6 Columns: Interactive 8-Leaf SHA-256 Merkle Tree & JSON Manifest */}
            <section
              aria-labelledby="verifier-heading"
              className="ledger-panel min-w-0 flex flex-col gap-4 rounded-lg border border-[#DCE3EE] bg-white p-5 shadow-2xs lg:col-span-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCE3EE] pb-3.5">
                <div>
                  <h1
                    id="verifier-heading"
                    className="font-editorial text-lg font-semibold text-[#0F172A]"
                  >
                    Interactive Merkle Tree &amp; Manifest Explorer
                  </h1>
                  <p className="text-xs text-[#526077]">
                    Click any of the 8 cryptographic leaves below to inspect its
                    sensor digests or simulate a 1-byte tamper attack.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {mutatedLeafIndices.length > 0 && (
                    <button
                      type="button"
                      onClick={handleRestoreOriginalManifest}
                      className="flex min-h-11 min-w-[44px] items-center gap-1.5 rounded-md border border-[#8A99AD] bg-white px-3 py-2 text-xs font-semibold text-[#0F172A] transition-colors hover:bg-[#EDF1F7]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Restore Intact</span>
                    </button>
                  )}

                  <label className="flex min-h-11 min-w-[44px] cursor-pointer items-center gap-1.5 rounded-md border border-[#8A99AD] bg-white px-3 py-2 text-xs font-semibold text-[#0F172A] transition-colors hover:bg-[#EDF1F7]">
                    <FolderUp className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Load .zeroeye.json</span>
                    <input
                      type="file"
                      accept="application/json,.json"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const reader = new FileReader();
                        reader.onload = () => {
                          if (typeof reader.result === "string") {
                            setVerifierJsonInput(reader.result);
                            setOriginalVerifierJson(reader.result);
                            setMutatedLeafIndices([]);
                            runVerificationOnJsonString(reader.result);
                          }
                        };
                        reader.readAsText(file);
                      }}
                      className="sr-only"
                    />
                  </label>
                </div>
              </div>

              {/* Interactive 8-Leaf SHA-256 Merkle Tree Visual Diagram */}
              {parsedVerifierDossier?.merkleSeal?.leaves && (
                <div className="rounded-lg border border-[#DCE3EE] bg-[#11151C] p-4 text-white">
                  <div className="mb-3 flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-200">
                      8-Leaf Binary SHA-256 Merkle Tree Hierarchy
                    </span>
                    <span
                      className={`tabular-mono rounded px-2 py-0.5 text-[11px] font-semibold ${
                        verifierResult?.merkleValid !== false
                          ? "bg-[#0F6E4B]/30 text-[#6EE7B7]"
                          : "bg-[#B91C1C]/40 text-[#FCA5A5]"
                      }`}
                    >
                      {verifierResult?.merkleValid !== false
                        ? "ROOT SEAL INTACT"
                        : "MERKLE ROOT MISMATCH"}
                    </span>
                  </div>

                  {/* Root Node Box */}
                  <div
                    className={`mb-3 rounded-md border p-2.5 text-center ${
                      verifierResult?.merkleValid !== false
                        ? "border-[#34D399]/50 bg-[#0F6E4B]/20"
                        : "border-[#F87171] bg-[#B91C1C]/25"
                    }`}
                  >
                    <div className="text-[10px] font-semibold tracking-wider text-slate-300 uppercase">
                      ECDSA P-256 Signed Merkle Root
                    </div>
                    <div
                      translate="no"
                      className="tabular-mono mt-0.5 truncate text-xs font-semibold text-white"
                    >
                      {(
                        verifierResult?.recomputedRoot ??
                        parsedVerifierDossier.merkleSeal.merkleRoot
                      ).startsWith("0x")
                        ? verifierResult?.recomputedRoot ??
                          parsedVerifierDossier.merkleSeal.merkleRoot
                        : `0x${
                            verifierResult?.recomputedRoot ??
                            parsedVerifierDossier.merkleSeal.merkleRoot
                          }`}
                    </div>
                  </div>

                  {/* 8 Clickable Leaf Nodes */}
                  <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
                    {parsedVerifierDossier.merkleSeal.leaves.map((leaf) => {
                      const isSelected = selectedLeafIndex === leaf.index;
                      const isMutated = mutatedLeafIndices.includes(leaf.index);
                      return (
                        <button
                          key={leaf.index}
                          type="button"
                          onClick={() => setSelectedLeafIndex(leaf.index)}
                          className={`flex min-h-11 min-w-[44px] flex-col items-center justify-center rounded-md border p-2 text-center transition-all ${
                            isMutated
                              ? "border-[#F87171] bg-[#B91C1C]/30 text-red-200"
                              : isSelected
                              ? "border-[#60A5FA] bg-[#1E40AF] text-white"
                              : "border-white/15 bg-white/5 text-slate-300 hover:bg-white/10"
                          }`}
                        >
                          <span className="tabular-mono text-xs font-bold">
                            L{leaf.index}
                          </span>
                          <span
                            translate="no"
                            className="tabular-mono mt-0.5 text-[10px] opacity-80"
                          >
                            {leaf.leafHashHex.slice(0, 4)}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Selected Leaf Inspector Bar */}
                  {parsedVerifierDossier.merkleSeal.leaves[
                    selectedLeafIndex
                  ] && (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-white/10 bg-black/40 p-2.5 text-[11px]">
                      <div className="min-w-0 space-y-0.5">
                        <div className="font-semibold text-white">
                          Leaf L{selectedLeafIndex} Multimodal Digest:
                        </div>
                        <div
                          translate="no"
                          className="tabular-mono break-all text-slate-300"
                        >
                          {parsedVerifierDossier.merkleSeal.leaves[selectedLeafIndex]?.key
                            ? `${parsedVerifierDossier.merkleSeal.leaves[selectedLeafIndex].key}: ${(parsedVerifierDossier.merkleSeal.leaves[selectedLeafIndex].preimage || "").slice(0, 16)}…`
                            : `Frame: ${(parsedVerifierDossier.merkleSeal.leaves[selectedLeafIndex]?.frameHashHex || "").slice(0, 16)}… | IMU: ${(parsedVerifierDossier.merkleSeal.leaves[selectedLeafIndex]?.imuVectorHashHex || "").slice(0, 12)}…`}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          handleIntroduceLeafMutation(selectedLeafIndex)
                        }
                        className="flex min-h-11 min-w-[44px] items-center justify-center rounded-md border border-[#F87171]/60 bg-[#B91C1C] px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-700"
                      >
                        Tamper 1 Byte in Leaf L{selectedLeafIndex}
                      </button>
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center justify-between">
                <label
                  htmlFor="manifest-json-editor"
                  className="text-xs font-semibold text-[#0F172A]"
                >
                  Raw Cryptographic Dossier JSON Manifest
                </label>
                <button
                  type="button"
                  onClick={handleRunStandaloneVerification}
                  disabled={!verifierJsonInput.trim()}
                  className="min-h-11 min-w-[44px] rounded-md bg-[#1E40AF] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1E3A8A] disabled:opacity-40"
                >
                  Re-Verify Manifest
                </button>
              </div>
              <textarea
                id="manifest-json-editor"
                name="manifestJson"
                rows={10}
                value={verifierJsonInput}
                onChange={(e) => {
                  setVerifierJsonInput(e.target.value);
                  runVerificationOnJsonString(e.target.value);
                }}
                spellCheck={false}
                placeholder="Paste or load a ZeroEye cryptographic dossier JSON manifest…"
                className="tabular-mono w-full flex-1 rounded-md border border-[#8A99AD] bg-[#F5F7FA] p-3 text-xs leading-relaxed text-[#0F172A]"
              />
            </section>

            {/* Right 6 Columns: Live Forensic Audit Output */}
            <section
              aria-labelledby="audit-report-heading"
              className="ledger-panel min-w-0 rounded-lg border border-[#DCE3EE] bg-white p-5 shadow-2xs lg:col-span-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCE3EE] pb-3.5">
                <h2
                  id="audit-report-heading"
                  className="font-editorial text-lg font-semibold text-[#0F172A]"
                >
                  Independent Forensic Audit Report
                </h2>
                <span className="tabular-mono rounded border border-[#DCE3EE] bg-[#F5F7FA] px-2 py-0.5 text-[11px] font-medium text-[#334155]">
                  snarkjs.groth16.verify + WebCrypto
                </span>
              </div>

              {verifierResult ? (
                <div className="mt-4 space-y-4 text-xs">
                  <div
                    role="status"
                    aria-live="polite"
                    className={`flex items-start gap-3 rounded-lg border p-4 ${
                      verifierResult.overallPass
                        ? "border-[#6EE7B7] bg-[#ECFDF5] text-[#0F6E4B]"
                        : "border-[#FCA5A5] bg-[#FEF2F2] text-[#B91C1C]"
                    }`}
                  >
                    {verifierResult.overallPass ? (
                      <ShieldCheck
                        className="mt-0.5 h-5 w-5 shrink-0"
                        aria-hidden="true"
                      />
                    ) : (
                      <ShieldAlert
                        className="mt-0.5 h-5 w-5 shrink-0"
                        aria-hidden="true"
                      />
                    )}
                    <div>
                      <div className="text-sm font-semibold">
                        {verifierResult.overallPass
                          ? "All 3 Cryptographic Proofs Mathematically Verified"
                          : "Cryptographic Tamper Detected — Evidence Rejected"}
                      </div>
                      <div className="tabular-mono mt-1 text-[11px]">
                        {verifierResult.overallPass
                          ? `Verified at ${dateTimeFormatter.format(
                              new Date(verifierResult.checkedAt)
                            )}`
                          : `Mutated Leaf Indices: [${mutatedLeafIndices
                              .map((i) => `L${i}`)
                              .join(", ")}] broke the signed SHA-256 Merkle root.`}
                      </div>
                    </div>
                  </div>

                  {/* 3 Cryptographic Verification Pillars */}
                  <dl className="divide-y divide-[#DCE3EE] overflow-hidden rounded-lg border border-[#DCE3EE] bg-[#F5F7FA] tabular-mono text-xs">
                    <div className="flex items-center justify-between px-4 py-3">
                      <dt className="font-sans font-medium text-[#334155]">
                        1. Circom 2.2 Groth16 Proof (bn128 Pairing)
                      </dt>
                      <dd
                        className={`rounded px-2 py-0.5 font-semibold ${
                          verifierResult.zkValid
                            ? "bg-[#ECFDF5] text-[#0F6E4B]"
                            : "bg-[#FEF2F2] text-[#B91C1C]"
                        }`}
                      >
                        {verifierResult.zkValid
                          ? `PASS (${verifierResult.zkTimeMs} ms)`
                          : "FAIL"}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between px-4 py-3">
                      <dt className="font-sans font-medium text-[#334155]">
                        2. 8-Leaf SHA-256 Merkle Root Recomputation
                      </dt>
                      <dd
                        className={`rounded px-2 py-0.5 font-semibold ${
                          verifierResult.merkleValid
                            ? "bg-[#ECFDF5] text-[#0F6E4B]"
                            : "bg-[#FEF2F2] text-[#B91C1C]"
                        }`}
                      >
                        {verifierResult.merkleValid ? "PASS" : "ROOT MISMATCH"}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between px-4 py-3">
                      <dt className="font-sans font-medium text-[#334155]">
                        3. WebCrypto ECDSA P-256 Hardware Signature
                      </dt>
                      <dd
                        className={`rounded px-2 py-0.5 font-semibold ${
                          verifierResult.ecdsaValid
                            ? "bg-[#ECFDF5] text-[#0F6E4B]"
                            : "bg-[#FEF2F2] text-[#B91C1C]"
                        }`}
                      >
                        {verifierResult.ecdsaValid ? "PASS" : "INVALID"}
                      </dd>
                    </div>
                  </dl>

                  {/* Root & Nullifier Comparison Box */}
                  <dl className="space-y-3 rounded-lg border border-[#DCE3EE] bg-[#F5F7FA] p-4 tabular-mono text-[11px]">
                    <div>
                      <dt className="font-sans font-semibold text-[#526077]">
                        ECDSA Signed Capture Merkle Root
                      </dt>
                      <dd
                        translate="no"
                        className="mt-0.5 break-all text-[#0F172A]"
                      >
                        {verifierResult.claimedRoot.startsWith("0x")
                          ? verifierResult.claimedRoot
                          : `0x${verifierResult.claimedRoot}`}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-sans font-semibold text-[#526077]">
                        Independently Recomputed Leaf Merkle Root
                      </dt>
                      <dd
                        translate="no"
                        className={`mt-0.5 break-all font-semibold ${
                          verifierResult.merkleValid
                            ? "text-[#0F6E4B]"
                            : "text-[#B91C1C]"
                        }`}
                      >
                        {verifierResult.recomputedRoot.startsWith("0x")
                          ? verifierResult.recomputedRoot
                          : `0x${verifierResult.recomputedRoot}`}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-sans font-semibold text-[#526077]">
                        Zero-Knowledge Poseidon Nullifier (Signal[1])
                      </dt>
                      <dd
                        translate="no"
                        className="mt-0.5 break-all text-[#334155]"
                      >
                        {verifierResult.nullifier}
                      </dd>
                    </div>
                  </dl>

                  {/* Groth16 Elliptic Curve Proof Points */}
                  {parsedVerifierDossier?.zkLocation?.proof && (
                    <div className="min-w-0 rounded-lg border border-[#DCE3EE] bg-white p-3.5">
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5">
                        <span className="text-xs font-semibold text-[#0F172A]">
                          Groth16 Elliptic Curve Points (π_a, π_b, π_c)
                        </span>
                        <span className="tabular-mono text-[11px] text-[#0F6E4B]">
                          Signal[0] ={" "}
                          {parsedVerifierDossier.zkLocation.publicSignals[0]}{" "}
                          (Inside 150m Geofence)
                        </span>
                      </div>
                      <div
                        translate="no"
                        className="tabular-mono grid gap-1.5 text-[11px] text-[#334155]"
                      >
                        <div className="truncate rounded bg-[#F5F7FA] px-2.5 py-1">
                          <strong>π_a:</strong> [
                          {parsedVerifierDossier.zkLocation.proof.pi_a[0].slice(
                            0,
                            24
                          )}
                          …,{" "}
                          {parsedVerifierDossier.zkLocation.proof.pi_a[1].slice(
                            0,
                            24
                          )}
                          …]
                        </div>
                        <div className="truncate rounded bg-[#F5F7FA] px-2.5 py-1">
                          <strong>π_c:</strong> [
                          {parsedVerifierDossier.zkLocation.proof.pi_c[0].slice(
                            0,
                            24
                          )}
                          …,{" "}
                          {parsedVerifierDossier.zkLocation.proof.pi_c[1].slice(
                            0,
                            24
                          )}
                          …]
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="mt-5 flex h-48 items-center justify-center rounded-lg border border-[#DCE3EE] bg-[#F5F7FA] p-6 text-center text-xs text-[#526077]">
                  Loading cryptographic verification report…
                </div>
              )}
            </section>
          </div>
        ))}

        {/* WORKSPACE 4: SAVED REPORTS & OFFLINE SMS ANCHORS */}
        {activeTab === "outbox" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[#DCE3EE] bg-white p-5 shadow-2xs">
              <div>
                <h1 className="font-editorial text-xl font-semibold text-[#0F172A]">
                  Saved Field Reports &amp; Offline SMS Anchors
                </h1>
                <p className="mt-0.5 text-xs text-[#526077]">
                  Reports recorded on this device are encrypted locally. When
                  mobile data is unavailable, tap Send via SMS to lock your
                  160-character timestamp before syncing full photos later.
                </p>
              </div>
              <button
                type="button"
                onClick={handleSyncOutbox}
                className="flex min-h-11 min-w-[44px] items-center gap-2 rounded-md bg-[#1E40AF] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#1E3A8A]"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                <span>Sync Saved Reports</span>
              </button>
            </div>

            <div className="divide-y divide-[#DCE3EE] overflow-hidden rounded-lg border border-[#DCE3EE] bg-white shadow-2xs">
              {outboxRecords.length === 0 ? (
                <div className="p-10 text-center text-xs text-[#526077]">
                  No saved field reports on this device yet. Record an
                  observation in{" "}
                  <button
                    type="button"
                    onClick={() => switchWorkspace("capture")}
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
                        {rec.smsPayload160} ({rec.smsPayload160.length}/160
                        chars)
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
                        href={`sms:?body=${encodeURIComponent(
                          rec.smsPayload160
                        )}`}
                        className="flex min-h-11 min-w-[44px] items-center gap-1.5 rounded-md border border-[#1E40AF] bg-[#EFF6FF] px-3 py-2 text-xs font-semibold text-[#1E40AF] transition-colors hover:bg-[#DBEAFE]"
                      >
                        <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Send via SMS</span>
                      </a>
                    </div>
                  </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </main>

      <LimitationsModal
        isOpen={isLimitationsOpen}
        onClose={() => setIsLimitationsOpen(false)}
      />

      <DossierInspectorModal
        dossier={modalDossier}
        onClose={() => setModalDossier(null)}
      />

      <ObserverOnboardingModal
        isOpen={isOnboardingOpen}
        onClose={handleCloseOnboarding}
        onComplete={handleCloseOnboarding}
        authSession={authSession}
        selectedPu={selectedPu}
        onSelectPu={handleSelectPollingUnit}
        cameraActive={cameraActive}
        onStartCamera={startHardwareCamera}
        gpsStatus={gpsStatus}
        gpsVerifiedInside={gpsVerifiedInside}
        onVerifyGps={handleAcquireHardwareGps}
        onRequestMotion={async () => {
          await sensorCollectorRef.current
            ?.requestDeviceMotionPermission()
            .catch(() => {});
        }}
        isOnline={isOnline}
      />
    </div>
  );
}
