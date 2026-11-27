"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  checkHardwareGpsBinding,
  ELECTORAL_ACT_TAXONOMY,
} from "@/lib/data/polling-units";
import {
  createMerkleSealFromCapture,
  generateSmsHeartbeatAnchor,
} from "@/lib/crypto/merkle-seal";
import {
  getOrCreateDeviceNullifierSecret,
  getOrCreateDeviceSigningKey,
} from "@/lib/crypto/device-keys";
import {
  analyzeSensorLiveness,
  HardwareSensorCollector,
} from "@/lib/crypto/sensor-liveness";
import { generateZkLocationProof } from "@/lib/zk/zk-prover";
import {
  analyzeOpticalAndSpeechTriage,
  captureAndProcessOpticalFrame,
  RedactionBox,
} from "@/lib/ai/edge-vlm-pii";
import { saveDossierToEncryptedOutbox } from "@/lib/storage/offline-outbox";
import { sessionToAuthHeader } from "@/lib/auth/client-auth";
import { FIELD_UI_COPY } from "@/lib/i18n/field-copy";
import {
  AuthSession,
  IncidentCategory,
  PollingUnit,
  SupportedLanguage,
  ZeroEyeDossier,
} from "@/types/zeroeye";
import { PollingUnitSelector } from "@/components/PollingUnitSelector";
import {
  Camera,
  ChevronDown,
  ClipboardCheck,
  EyeOff,
  Lock,
  Mic,
  MicOff,
  Navigation,
  Plus,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";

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

interface FieldCaptureWorkspaceProps {
  authSession: AuthSession | null;
  isOnline: boolean;
  selectedPu: PollingUnit;
  onSelectPu: (pu: PollingUnit) => void;
  hardwareGps: {
    lat: number;
    lon: number;
    accuracy: number;
    acquiredAt: string;
  } | null;
  gpsStatus: string;
  gpsVerifiedInside: boolean;
  onAcquireHardwareGps: () => void;
  onGpsDetectedFromSelector: (coords: {
    lat: number;
    lon: number;
    accuracy: number;
    pu: PollingUnit;
  }) => void;
  cameraActive: boolean;
  onCameraActiveChange: (active: boolean) => void;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  onStartCamera: () => Promise<void>;
  onStopCamera: () => void;
  sensorCollectorRef: React.RefObject<HardwareSensorCollector | null>;
  onOpenOnboarding: () => void;
  onDossierCaptured: (dossier: ZeroEyeDossier) => Promise<void>;
}

export function FieldCaptureWorkspace({
  authSession,
  isOnline,
  selectedPu,
  onSelectPu,
  hardwareGps,
  gpsStatus,
  gpsVerifiedInside,
  onAcquireHardwareGps,
  onGpsDetectedFromSelector,
  cameraActive,
  videoRef,
  onStartCamera,
  onStopCamera,
  sensorCollectorRef,
  onOpenOnboarding,
  onDossierCaptured,
}: FieldCaptureWorkspaceProps) {
  const interactiveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const workCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fallbackImageRef = useRef<HTMLImageElement | null>(null);
  const speechRecRef = useRef<SpeechRecognitionLike | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const pointerDragRef = useRef<{
    id: string;
    type: "move" | "resize";
    startX: number;
    startY: number;
    box: RedactionBox;
  } | null>(null);

  const [uploadedImageSrc, setUploadedImageSrc] = useState<string | null>(null);
  const [frameCapturedFromCamera, setFrameCapturedFromCamera] =
    useState<boolean>(false);
  const [streamResolution, setStreamResolution] = useState<{
    w: number;
    h: number;
  }>({ w: 800, h: 450 });

  const [redactionBoxes, setRedactionBoxes] = useState<RedactionBox[]>([]);
  const [selectedCategory, setSelectedCategory] =
    useState<IncidentCategory>("EC8A_Posted_Clean");
  const [selectedLanguage, setSelectedLanguage] =
    useState<SupportedLanguage>("English");
  const [voiceTranscript, setVoiceTranscript] = useState<string>("");
  const [isRecordingVoice, setIsRecordingVoice] = useState<boolean>(false);
  const [witnessToken, setWitnessToken] = useState<string>("");
  const [allowDemoGps, setAllowDemoGps] = useState<boolean>(false);
  const filingStartedAtRef = useRef<number>(Date.now());

  const [isSealing, setIsSealing] = useState<boolean>(false);
  const [operationNotice, setOperationNotice] = useState<{
    status: "ok" | "warn" | "err";
    message: string;
    detail?: string;
  } | null>(null);

  const copy = FIELD_UI_COPY[selectedLanguage];
  const hasEvidenceFrame = cameraActive || Boolean(uploadedImageSrc);

  const renderInteractiveEvidenceCanvas = useCallback(() => {
    const canvas = interactiveCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = streamResolution.w || 800;
    const h = streamResolution.h || 450;
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;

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
      "Offline UltraFace-RFB-320 ONNX automatically detects & redacts bystander faces",
      w / 2,
      h / 2 + 16
    );
    ctx.textAlign = "start";
  }, [streamResolution.w, streamResolution.h]);

  useEffect(() => {
    renderInteractiveEvidenceCanvas();
  }, [renderInteractiveEvidenceCanvas]);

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
    onStopCamera();
    setUploadedImageSrc(dataUrl);
    setFrameCapturedFromCamera(true);
    setStreamResolution({ w, h });
    setOperationNotice({
      status: "ok",
      message:
        "Photo captured and frozen. Bystander faces will be auto-blurred via ONNX UltraFace; drag additional masks over any voter card VIN.",
    });
  }, [onStopCamera, videoRef]);

  const handleOpticalFrameFileChange = (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    onStopCamera();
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
          "Browser speech recognition is unavailable. Type your observation notes directly below.",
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

  const addRedactionRegion = (kind: "face" | "document") => {
    const offset = (redactionBoxes.length * 0.07) % 0.35;
    setRedactionBoxes((prev) => [
      ...prev,
      {
        id: `redact-${Date.now()}-${prev.length}`,
        x:
          kind === "face"
            ? Math.max(0, 0.4 - offset)
            : Math.max(0, 0.35 - offset * 0.5),
        y:
          kind === "face"
            ? Math.min(0.65, 0.2 + offset)
            : Math.min(0.65, 0.4 + offset * 0.4),
        w: kind === "face" ? 0.22 : 0.32,
        h: kind === "face" ? 0.25 : 0.2,
        kind,
      },
    ]);
  };

  const handleCaptureAndSeal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSealing) return;
    if (!authSession) {
      setOperationNotice({
        status: "warn",
        message:
          "Start an anonymous observer session (or enter a CSO code) before submitting a report.",
      });
      onOpenOnboarding();
      return;
    }

    // Honest GPS enforcement: NEVER silently fabricate polling-unit coordinates
    const hasValidHardwareGps = Boolean(
      hardwareGps &&
        checkHardwareGpsBinding(hardwareGps.lat, hardwareGps.lon, selectedPu)
          .isInside
    );

    if (!hasValidHardwareGps && !allowDemoGps) {
      setOperationNotice({
        status: "warn",
        message:
          "Verified GPS inside the 150m polling-unit perimeter is required. Tap 'Verify Location' on-site, or enable explicit Demo Mode for off-site evaluation.",
      });
      return;
    }

    setIsSealing(true);
    setOperationNotice(null);

    try {
      const workCanvas = workCanvasRef.current;
      if (!workCanvas) throw new Error("Optical work canvas not mounted.");

      const collector = sensorCollectorRef.current;
      const hasMems = Boolean(collector?.hasHardwareMems());
      if (!hasMems) {
        collector?.recordFrameTimingJitter(
          performance.now() % 16.67,
          redactionBoxes.length,
          voiceTranscript.length
        );
      }

      let sourceElement:
        | HTMLVideoElement
        | HTMLImageElement
        | HTMLCanvasElement;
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

      const gpsSource: "HARDWARE_GNSS" | "DEMO_SIMULATED_GPS" =
        hasValidHardwareGps ? "HARDWARE_GNSS" : "DEMO_SIMULATED_GPS";

      const observerLat = hasValidHardwareGps
        ? hardwareGps!.lat < 0
          ? hardwareGps!.lat + 90
          : hardwareGps!.lat
        : selectedPu.centerLat;
      const observerLon = hasValidHardwareGps
        ? hardwareGps!.lon < 0
          ? hardwareGps!.lon + 180
          : hardwareGps!.lon
        : selectedPu.centerLon;

      const observerId = authSession.userId;
      const epochId = Math.floor(Date.now() / (1000 * 300)).toString();
      // Device-local CSPRNG secret — never derived from observerId, so the server cannot
      // link anonymous nullifiers back to any enrolled account.
      const observerSecretSalt = await getOrCreateDeviceNullifierSecret();

      const zkLocation = await generateZkLocationProof({
        observerLat,
        observerLon,
        pollingUnit: selectedPu,
        observerSecretSalt,
        eventEpochId: epochId,
      });

      const imuSnapshot = collector?.getSnapshot(64) ?? [];
      const sensorLiveness = analyzeSensorLiveness(
        imuSnapshot,
        opticalCapture.rawRgbaBytes,
        opticalCapture.width,
        opticalCapture.height,
        witnessToken.trim() || undefined,
        hasMems ? "HARDWARE_MEMS" : "DESKTOP_FALLBACK"
      );

      const audioBufferBytes = new TextEncoder().encode(
        `${selectedLanguage}|${voiceTranscript.trim()}|${Date.now()}`
      );

      const deviceKey = await getOrCreateDeviceSigningKey(
        "observer_ecdsa_device_key"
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
        deviceKey,
        {
          voiceTranscript: voiceTranscript.trim(),
          pollingUnitBounds: selectedPu,
          metadata: {
            puCode: selectedPu.code,
            category: selectedCategory,
            gpsSource,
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
        detectionBackend: opticalCapture.detectionBackend,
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
        gpsSource,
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

      if (isOnline) {
        const authHeaders: Record<string, string> = {
          "Content-Type": "application/json",
          Authorization: sessionToAuthHeader(authSession),
        };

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
        if (!res.ok) {
          throw new Error(verified.error || "Dossier upload rejected.");
        }
        await onDossierCaptured(verified.dossier ?? dossier);
        const filingSec = Math.max(
          1,
          Math.round((Date.now() - filingStartedAtRef.current) / 1000)
        );
        const completenessItems = [
          hasEvidenceFrame,
          Boolean(selectedCategory),
          voiceTranscript.trim().length > 0,
          hasValidHardwareGps || allowDemoGps,
        ].filter(Boolean).length;
        filingStartedAtRef.current = Date.now();

        const isDemoMode = gpsSource === "DEMO_SIMULATED_GPS";
        setOperationNotice({
          status: isDemoMode || edgeAiTriage.requiresManualReview ? "warn" : "ok",
          message: isDemoMode
            ? `Report ${dossierId} received in Demo Mode (simulated GPS — not presence-verified). Filed in ${filingSec}s (${completenessItems}/4 fields complete). Track status in Saved Reports.`
            : edgeAiTriage.requiresManualReview
            ? `Report ${dossierId} received and prioritized for supervisor review. Filed in ${filingSec}s (${completenessItems}/4 fields complete). Track status in Saved Reports.`
            : `Report ${dossierId} locked and received (${opticalCapture.facesBlurred} face(s) blurred automatically). Filed in ${filingSec}s (${completenessItems}/4 fields complete). Track status in Saved Reports.`,
          detail: `Receipt ID: ${dossierId} • Priority: ${edgeAiTriage.severityLabel} (${edgeAiTriage.predictedSeverity}/4)`,
        });
      } else {
        await onDossierCaptured(dossier);
        setOperationNotice({
          status: "warn",
          message: `Network offline. Observation ${dossierId} encrypted in local AES-GCM outbox.`,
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

  return (
    <div className="ledger-panel grid overflow-hidden rounded-lg border border-[#DCE3EE] bg-white shadow-xs lg:grid-cols-12">
      <canvas ref={workCanvasRef} className="hidden" />

      {/* Left 7 Columns: Optical Rangefinder Housing */}
      <section
        aria-labelledby="rangefinder-heading"
        className="flex flex-col justify-between bg-[#11151C] text-white lg:col-span-7"
      >
        <div>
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

            <div className="flex flex-wrap items-center gap-2">
              {!cameraActive ? (
                <button
                  type="button"
                  onClick={onStartCamera}
                  className="flex min-h-11 min-w-[44px] items-center gap-1.5 rounded-md border border-white/20 bg-white/10 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20"
                >
                  <Camera className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {uploadedImageSrc ? copy.retakePhoto : copy.liveCamera}
                  </span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleSnapFrameToMask}
                    className="flex min-h-11 min-w-[44px] items-center gap-1.5 rounded-md bg-[#1E40AF] px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#1E3A8A]"
                  >
                    <Camera className="h-4 w-4" aria-hidden="true" />
                    <span>{copy.snapPhotoToMask}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onStopCamera}
                    className="flex min-h-11 min-w-[44px] items-center gap-1.5 rounded-md border border-white/20 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/15"
                  >
                    <span>Pause</span>
                  </button>
                </>
              )}

              <label className="flex min-h-11 min-w-[44px] cursor-pointer items-center gap-1.5 rounded-md border border-white/20 bg-white/10 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20">
                <Upload className="h-4 w-4" aria-hidden="true" />
                <span>{copy.loadImage}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleOpticalFrameFileChange}
                  className="sr-only"
                />
              </label>
            </div>
          </div>

          {/* Aspect-Ratio-True Optical Viewport (Zero Distortion, 1:1 Mask Alignment) */}
          <div className="flex w-full items-center justify-center bg-[#0B0E13]">
            <div
              ref={viewportRef}
              style={{
                aspectRatio: `${streamResolution.w} / ${streamResolution.h}`,
              }}
              className="relative max-h-[65vh] w-full max-w-full overflow-hidden"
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
                className={`block h-full w-full object-contain ${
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
                  className="block h-full w-full object-contain"
                />
              )}

              <canvas
                ref={interactiveCanvasRef}
                width={streamResolution.w}
                height={streamResolution.h}
                className={`block h-full w-full object-contain ${
                  !cameraActive && !uploadedImageSrc ? "block" : "hidden"
                }`}
              />

              {/* Pointer-Draggable & Resizable Manual PII Redaction Masks */}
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
                    const rect = viewportRef.current?.getBoundingClientRect();
                    if (!rect || rect.width <= 0 || rect.height <= 0) return;
                    const dx =
                      (e.clientX - pointerDragRef.current.startX) / rect.width;
                    const dy =
                      (e.clientY - pointerDragRef.current.startY) / rect.height;
                    const nextX = Math.max(
                      0,
                      Math.min(1 - box.w, pointerDragRef.current.box.x + dx)
                    );
                    const nextY = Math.max(
                      0,
                      Math.min(1 - box.h, pointerDragRef.current.box.y + dy)
                    );
                    setRedactionBoxes((prev) =>
                      prev.map((b) =>
                        b.id === box.id ? { ...b, x: nextX, y: nextY } : b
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
                      {box.kind === "face" ? "PII FACE" : "PII PVC/VIN"}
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
                      const rect = viewportRef.current?.getBoundingClientRect();
                      if (!rect || rect.width <= 0 || rect.height <= 0) return;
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
                          b.id === box.id ? { ...b, w: nextW, h: nextH } : b
                        )
                      );
                    }}
                    onPointerUp={(e) => {
                      e.stopPropagation();
                      if (pointerDragRef.current?.id === box.id) {
                        try {
                          e.currentTarget.releasePointerCapture(e.pointerId);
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
        </div>

        {/* Bottom Privacy & Perimeter Controls */}
        <div className="divide-y divide-white/10 border-t border-white/10 bg-[#151A24]">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
            <div className="flex items-center gap-2 text-xs text-slate-300">
              <ShieldCheck
                className={`h-4 w-4 shrink-0 ${
                  uploadedImageSrc ? "text-[#34D399]" : "text-[#60A5FA]"
                }`}
                aria-hidden="true"
              />
              <span>Automatic Face Blur + Manual Privacy Covers</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => addRedactionRegion("face")}
                className="flex min-h-11 min-w-[44px] items-center gap-1.5 rounded-md border border-white/20 bg-white/5 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/15"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{copy.maskFace}</span>
              </button>
              <button
                type="button"
                onClick={() => addRedactionRegion("document")}
                className="flex min-h-11 min-w-[44px] items-center gap-1.5 rounded-md border border-white/20 bg-white/5 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/15"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{copy.maskVoterVin}</span>
              </button>
            </div>
          </div>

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
                onClick={onAcquireHardwareGps}
                className="mt-1 flex min-h-11 min-w-[44px] items-center justify-center gap-1.5 rounded-md border border-white/25 bg-white/10 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20"
              >
                <Navigation className="h-4 w-4" aria-hidden="true" />
                <span>{copy.verifyLocation}</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Right 5 Columns: Multilingual Dossier Intake Form */}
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
                {copy.recordHeading}
              </h2>
              <p className="text-xs text-[#526077]">{copy.recordSubheading}</p>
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
                onClick={onOpenOnboarding}
                className="flex min-h-11 items-center gap-1 rounded-md border border-[#8A99AD] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#0F172A] transition-colors hover:bg-[#EDF1F7]"
              >
                <ClipboardCheck
                  className="h-3.5 w-3.5 text-[#1E40AF]"
                  aria-hidden="true"
                />
                <span>{copy.preFlightBtn}</span>
              </button>
            </div>
          </div>

          <PollingUnitSelector
            selectedPu={selectedPu}
            onSelectPu={onSelectPu}
            onGpsDetected={onGpsDetectedFromSelector}
            idPrefix="capture-pu"
            compact
          />

          {/* Explicit Off-Site Demo Mode Toggle (Zero Silent GPS Spoofing) */}
          {!gpsVerifiedInside && (
            <label className="flex cursor-pointer items-center gap-2 rounded-md border border-[#FCD34D] bg-[#FFFBEB] px-3 py-2 text-[11px] font-medium text-[#9A4B06]">
              <input
                type="checkbox"
                checked={allowDemoGps}
                onChange={(e) => setAllowDemoGps(e.target.checked)}
                className="h-4 w-4 accent-[#9A4B06]"
              />
              <span>{copy.demoGpsToggle}</span>
            </label>
          )}

          {/* Multilingual UI & Speech Switcher */}
          <fieldset>
            <div className="mb-1 flex items-center justify-between">
              <legend className="text-xs font-semibold text-[#0F172A]">
                {copy.languageLegend}
              </legend>
              <span className="text-[11px] text-[#526077]">
                Localizes UI &amp; speech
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

          {/* Electoral Act 2022 Procedural Taxonomy */}
          <fieldset>
            <legend className="mb-1.5 text-xs font-semibold text-[#0F172A]">
              {copy.categoryLegend}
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
                      <span>{copy.categories[key]}</span>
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

          {/* Observation Notes + Voice Dictation */}
          <div>
            <div className="mb-1 flex items-center justify-between">
              <label
                htmlFor="observation-notes"
                className="text-xs font-semibold text-[#0F172A]"
              >
                {copy.notesLabel}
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
                    <span>{copy.stopMic}</span>
                  </>
                ) : (
                  <>
                    <Mic className="h-4 w-4" aria-hidden="true" />
                    <span>{copy.voiceDictation}</span>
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
              placeholder={copy.notesPlaceholder}
              className="w-full rounded-md border border-[#8A99AD] bg-white p-3 text-xs text-[#0F172A] placeholder-[#526077]"
            />
          </div>

          <div>
            <label
              htmlFor="witness-token-input"
              className="mb-1 block text-xs font-semibold text-[#0F172A]"
            >
              {copy.witnessLabel}
            </label>
            <input
              id="witness-token-input"
              name="witnessToken"
              type="text"
              autoComplete="off"
              spellCheck={false}
              value={witnessToken}
              onChange={(e) => setWitnessToken(e.target.value)}
              placeholder="Optional peer observer verification code…"
              className="tabular-mono min-h-11 w-full rounded-md border border-[#8A99AD] bg-white px-3 py-2 text-xs text-[#0F172A] placeholder-[#526077]"
            />
          </div>

          <button
            type="submit"
            disabled={isSealing}
            className="flex min-h-11 w-full items-center justify-center gap-2 rounded-md bg-[#1E40AF] px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#1E3A8A] disabled:opacity-50"
          >
            <Lock className="h-4 w-4" aria-hidden="true" />
            <span>{isSealing ? copy.submittingBtn : copy.submitBtn}</span>
          </button>

          <details className="mt-3 rounded-md border border-[#DCE3EE] bg-[#F5F7FA] p-3 text-xs text-[#526077]">
            <summary className="flex cursor-pointer items-center justify-between font-semibold text-[#0F172A] hover:text-[#1E40AF]">
              <span>Technical Cryptographic &amp; ONNX Receipt</span>
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            </summary>
            <div className="mt-2.5 space-y-1.5 border-t border-[#DCE3EE] pt-2 tabular-mono text-[11px]">
              <div>
                <span className="font-semibold text-[#334155]">ZK Proof:</span>{" "}
                Circom 2.1 Groth16 (BN128, Poseidon(4) Nullifier)
              </div>
              <div>
                <span className="font-semibold text-[#334155]">
                  Edge AI Models:
                </span>{" "}
                zeroeye-track5-triage-onnx (86 KB) + UltraFace-RFB-320 (1.3 MB)
              </div>
              <div>
                <span className="font-semibold text-[#334155]">
                  Device Key:
                </span>{" "}
                Non-extractable WebCrypto ECDSA P-256 (IndexedDB)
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
              <div className="font-semibold">{operationNotice.message}</div>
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
  );
}
