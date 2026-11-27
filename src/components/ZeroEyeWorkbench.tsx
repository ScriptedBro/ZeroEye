"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  checkHardwareGpsBinding,
  PUBLIC_POLLING_UNITS,
} from "@/lib/data/polling-units";
import { HardwareSensorCollector } from "@/lib/crypto/sensor-liveness";
import { clearSigningKeyMemoryCache } from "@/lib/crypto/device-keys";
import {
  deleteDossierFromEncryptedOutbox,
  EncryptedOutboxRecord,
  loadAllDossiersFromEncryptedOutbox,
  updateOutboxSyncStatus,
  wipeLocalDeviceVault,
} from "@/lib/storage/offline-outbox";
import { sessionToAuthHeader } from "@/lib/auth/client-auth";
import { AuthSession, PollingUnit, ZeroEyeDossier } from "@/types/zeroeye";
import { LimitationsModal } from "./LimitationsModal";
import { DossierInspectorModal } from "./DossierInspectorModal";
import { ObserverOnboardingModal } from "./ObserverOnboardingModal";
import { FieldCaptureWorkspace } from "./workspaces/FieldCaptureWorkspace";
import { SituationRoomWorkspace } from "./workspaces/SituationRoomWorkspace";
import { ForensicVerifierWorkspace } from "./workspaces/ForensicVerifierWorkspace";
import { EncryptedOutboxWorkspace } from "./workspaces/EncryptedOutboxWorkspace";
import {
  Camera,
  Database,
  FileCheck2,
  Info,
  Layers,
  Shield,
  User,
} from "lucide-react";

type WorkspaceTab = "capture" | "triage" | "verifier" | "outbox";
type PortalMode = "observer" | "situation-room" | "verifier";

const numberFormatter = new Intl.NumberFormat("en-NG");

interface ZeroEyeWorkbenchProps {
  portalMode?: PortalMode;
}

export function ZeroEyeWorkbench({
  portalMode = "observer",
}: ZeroEyeWorkbenchProps) {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(
    portalMode === "situation-room"
      ? "triage"
      : portalMode === "verifier"
      ? "verifier"
      : "capture"
  );
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [authSession, setAuthSession] = useState<AuthSession | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const sensorCollectorRef = useRef<HardwareSensorCollector | null>(null);
  const [cameraActive, setCameraActive] = useState<boolean>(false);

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

  const [dossiers, setDossiers] = useState<ZeroEyeDossier[]>([]);
  const [selectedDossierId, setSelectedDossierId] = useState<string | null>(
    null
  );
  const [verifierSeedJson, setVerifierSeedJson] = useState<string>("");
  const [outboxRecords, setOutboxRecords] = useState<EncryptedOutboxRecord[]>(
    []
  );

  const [isLimitationsOpen, setIsLimitationsOpen] = useState<boolean>(false);
  const [modalDossier, setModalDossier] = useState<ZeroEyeDossier | null>(null);
  const [isOnboardingOpen, setIsOnboardingOpen] = useState<boolean>(false);

  // Restore persisted HMAC-signed session
  useEffect(() => {
    if (typeof window === "undefined") return;
    const saved =
      window.localStorage.getItem("zeroeye_auth_session") ||
      window.sessionStorage.getItem("zeroeye_auth_session");
    if (saved) {
      try {
        const parsed = JSON.parse(saved) as AuthSession;
        if (
          parsed?.token?.startsWith("zeroeye_v2.") &&
          new Date(parsed.expiresAt).getTime() > Date.now()
        ) {
          setAuthSession(parsed);
        } else {
          window.localStorage.removeItem("zeroeye_auth_session");
          window.sessionStorage.removeItem("zeroeye_auth_session");
        }
      } catch {
        // Ignore corrupted session
      }
    }
  }, []);

  // Read URL query parameters on mount
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const viewParam = params.get("view") as WorkspaceTab | null;
    const allowedTabs: WorkspaceTab[] =
      portalMode === "situation-room"
        ? ["triage", "verifier"]
        : portalMode === "verifier"
        ? ["verifier"]
        : ["capture", "outbox"];
    if (viewParam && allowedTabs.includes(viewParam)) {
      setActiveTab(viewParam);
    }
    const dossierParam = params.get("dossier");
    if (dossierParam) setSelectedDossierId(dossierParam);

    const onboardParam = params.get("onboard");
    const alreadyOnboarded = window.sessionStorage.getItem(
      "zeroeye_onboarding_done"
    );
    if (
      portalMode === "observer" &&
      (onboardParam === "1" || !alreadyOnboarded)
    ) {
      setIsOnboardingOpen(true);
    }
  }, [portalMode]);

  // Network listeners, hardware IMU collector, Service Worker registration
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

  const switchWorkspace = useCallback(
    (tab: WorkspaceTab, dossierId?: string | null) => {
      setActiveTab(tab);
      if (dossierId) setSelectedDossierId(dossierId);
      if (typeof window !== "undefined") {
        const url = new URL(window.location.href);
        url.searchParams.set("view", tab);
        const activeId =
          dossierId !== undefined ? dossierId : selectedDossierId;
        if (activeId) url.searchParams.set("dossier", activeId);
        window.history.replaceState({}, "", url.toString());
      }
    },
    [selectedDossierId]
  );

  const persistSession = useCallback((session: AuthSession) => {
    setAuthSession(session);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(
        "zeroeye_auth_session",
        JSON.stringify(session)
      );
      window.sessionStorage.setItem(
        "zeroeye_auth_session",
        JSON.stringify(session)
      );
    }
  }, []);

  const handleSignOut = useCallback(() => {
    setAuthSession(null);
    setDossiers([]);
    if (typeof window !== "undefined") {
      window.localStorage.removeItem("zeroeye_auth_session");
      window.sessionStorage.removeItem("zeroeye_auth_session");
    }
  }, []);

  const fetchSituationRoom = useCallback(async () => {
    if (!authSession || authSession.role === "OBSERVER") return;
    try {
      const res = await fetch("/api/dossiers", {
        headers: { Authorization: sessionToAuthHeader(authSession) },
      });
      if (res.ok) {
        const data = await res.json();
        const list = (data.dossiers ?? []) as ZeroEyeDossier[];
        setDossiers(list);
        if (list.length > 0) {
          setSelectedDossierId((prev) => prev ?? list[0].id);
          setVerifierSeedJson((prev) =>
            prev.trim().length > 0 ? prev : JSON.stringify(list[0], null, 2)
          );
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

  const startHardwareCamera = useCallback(async () => {
    sensorCollectorRef.current?.requestDeviceMotionPermission().catch(() => {});
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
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
      }
    } catch {
      setCameraActive(false);
    }
  }, []);

  const stopHardwareCamera = useCallback(() => {
    const video = videoRef.current;
    if (video?.srcObject) {
      (video.srcObject as MediaStream).getTracks().forEach((t) => t.stop());
      video.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => () => stopHardwareCamera(), [stopHardwareCamera]);

  const handleSelectPollingUnit = useCallback(
    (found: PollingUnit) => {
      setSelectedPu(found);
      if (hardwareGps) {
        const binding = checkHardwareGpsBinding(
          hardwareGps.lat,
          hardwareGps.lon,
          found
        );
        setGpsStatus(
          binding.isInside
            ? `Location verified at polling unit (within 150m, ±${numberFormatter.format(hardwareGps.accuracy)} m)`
            : `GPS fix is ${binding.distanceMeters} m outside selected boundary`
        );
      } else {
        setGpsStatus(`Bound to ${found.code} 150m Perimeter (${found.state})`);
      }
    },
    [hardwareGps]
  );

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
        setGpsStatus(
          binding.isInside
            ? `Location verified at polling unit (within 150m, ±${numberFormatter.format(Math.round(accuracy))} m)`
            : `GPS fix is ${binding.distanceMeters} m outside selected boundary`
        );
      },
      () => {
        setGpsStatus(`No GNSS lock acquired for ${selectedPu.code}`);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleGpsDetectedFromSelector = useCallback(
    (coords: { lat: number; lon: number; accuracy: number; pu: PollingUnit }) => {
      setHardwareGps({
        lat: coords.lat,
        lon: coords.lon,
        accuracy: coords.accuracy,
        acquiredAt: new Date().toISOString(),
      });
      setSelectedPu(coords.pu);
      const binding = checkHardwareGpsBinding(coords.lat, coords.lon, coords.pu);
      setGpsStatus(
        binding.isInside
          ? `Location verified at polling unit (within 150m, ±${coords.accuracy} m)`
          : `Nearest PU matched (${binding.distanceMeters} m from center)`
      );
    },
    []
  );

  const handleSyncOutbox = async () => {
    const { dossiers: queued } = await loadAllDossiersFromEncryptedOutbox();
    if (!authSession) return;
    const authHeaders = {
      "Content-Type": "application/json",
      Authorization: sessionToAuthHeader(authSession),
    };
    for (const d of queued) {
      if (d.syncStatus !== "SYNCED_SITUATION_ROOM") {
        await fetch("/api/sms-anchor", {
          method: "POST",
          headers: authHeaders,
          body: JSON.stringify({ anchor: d.smsAnchor }),
        });
        const res = await fetch("/api/dossiers", {
          method: "POST",
          headers: authHeaders,
          body: JSON.stringify({ dossier: d }),
        });
        if (res.ok || res.status === 409) {
          await updateOutboxSyncStatus(d.id, "SYNCED_SITUATION_ROOM");
        }
      }
    }
    await refreshOutbox();
    await fetchSituationRoom();
  };

  const handleDeleteOutboxRecord = async (id: string) => {
    await deleteDossierFromEncryptedOutbox(id);
    await refreshOutbox();
  };

  const handleWipeVault = async () => {
    await wipeLocalDeviceVault();
    clearSigningKeyMemoryCache();
    setAuthSession(null);
    setOutboxRecords([]);
    setDossiers([]);
  };

  const gpsVerifiedInside = Boolean(
    hardwareGps &&
      checkHardwareGpsBinding(hardwareGps.lat, hardwareGps.lon, selectedPu)
        .isInside
  );

  const navItems =
    portalMode === "situation-room"
      ? ([
          {
            id: "triage",
            label: "Situation Room",
            icon: Layers,
            count: dossiers.length,
          },
          { id: "verifier", label: "Forensic Verifier", icon: FileCheck2 },
        ] as const)
      : portalMode === "verifier"
      ? ([{ id: "verifier", label: "Forensic Verifier", icon: FileCheck2 }] as const)
      : ([
          { id: "capture", label: "Field Capture", icon: Camera },
          {
            id: "outbox",
            label: "Saved Reports",
            icon: Database,
            count: outboxRecords.length,
          },
        ] as const);

  return (
    <div className="flex min-h-dvh flex-col bg-[#F5F7FA] text-[#0F172A]">
      <header className="sticky top-0 z-30 border-b border-[#DCE3EE] bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2.5 px-3 py-2.5 sm:px-6">
          <div className="flex w-full flex-wrap items-center justify-between gap-2.5 sm:w-auto">
            <Link href="/" className="flex items-center gap-2.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-[#11151C] text-white shadow-xs">
                <Shield className="h-5 w-5 text-[#60A5FA]" aria-hidden="true" />
              </div>
              <div className="leading-tight">
                <span
                  translate="no"
                  className="font-editorial text-lg font-semibold tracking-tight text-[#0F172A]"
                >
                  ZeroEye
                </span>
                <span className="ml-2 hidden rounded border border-[#DCE3EE] bg-[#F5F7FA] px-2 py-0.5 text-[11px] font-medium text-[#334155] xl:inline-block">
                  Verifiable Civic Witness Ledger
                </span>
              </div>
            </Link>

            <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
              {authSession ? (
                <div className="flex min-w-0 max-w-full items-center gap-2 rounded-md border border-[#DCE3EE] bg-[#F5F7FA] px-2.5 py-1">
                  <div className="flex min-w-0 items-center gap-1.5 text-xs">
                    <User className="h-3.5 w-3.5 shrink-0 text-[#1E40AF]" aria-hidden="true" />
                    <span className="max-w-[140px] truncate font-semibold text-[#0F172A]">
                      {authSession.name}
                    </span>
                    <span className="hidden rounded bg-[#1E40AF] px-1.5 py-0.5 text-[10px] font-bold text-white sm:inline">
                      {authSession.role}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="min-h-11 rounded-md border border-[#8A99AD] bg-white px-2.5 py-1 text-xs font-semibold text-[#0F172A] hover:bg-[#EDF1F7]"
                  >
                    Sign Out
                  </button>
                </div>
              ) : portalMode === "observer" ? (
                <button
                  type="button"
                  onClick={() => setIsOnboardingOpen(true)}
                  className="flex min-h-11 items-center gap-1.5 rounded-md bg-[#1E40AF] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1E3A8A]"
                >
                  <User className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Enroll / Sign In</span>
                </button>
              ) : null}

              <div className="status-badge hidden min-h-11 items-center gap-2 rounded-md border border-[#DCE3EE] bg-[#F5F7FA] px-3 py-1.5 text-xs font-medium whitespace-nowrap text-[#334155] sm:flex">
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
                className="flex min-h-11 min-w-[44px] items-center gap-1.5 rounded-md border border-[#8A99AD] bg-white px-3 py-2 text-xs font-semibold whitespace-nowrap text-[#0F172A] hover:bg-[#EDF1F7]"
              >
                <Info className="h-4 w-4 text-[#1E40AF]" aria-hidden="true" />
                <span className="hidden sm:inline">System Boundaries</span>
              </button>
            </div>
          </div>

          <nav
            aria-label="Primary Workspaces"
            className="scrollbar-none flex w-full items-center gap-1.5 overflow-x-auto rounded-lg border border-[#DCE3EE] bg-[#F5F7FA] p-1 sm:w-auto"
          >
            {navItems.map((item) => {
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

      <main
        id="main-workspace"
        className="mx-auto w-full max-w-7xl flex-1 px-4 py-4 sm:px-6"
      >
        {activeTab === "capture" && (
          <FieldCaptureWorkspace
            authSession={authSession}
            isOnline={isOnline}
            selectedPu={selectedPu}
            onSelectPu={handleSelectPollingUnit}
            hardwareGps={hardwareGps}
            gpsStatus={gpsStatus}
            gpsVerifiedInside={gpsVerifiedInside}
            onAcquireHardwareGps={handleAcquireHardwareGps}
            onGpsDetectedFromSelector={handleGpsDetectedFromSelector}
            cameraActive={cameraActive}
            onCameraActiveChange={setCameraActive}
            videoRef={videoRef}
            onStartCamera={startHardwareCamera}
            onStopCamera={stopHardwareCamera}
            sensorCollectorRef={sensorCollectorRef}
            onOpenOnboarding={() => setIsOnboardingOpen(true)}
            onDossierCaptured={async (dossier) => {
              setSelectedDossierId(dossier.id);
              setVerifierSeedJson(JSON.stringify(dossier, null, 2));
              await refreshOutbox();
              await fetchSituationRoom();
            }}
          />
        )}

        {activeTab === "triage" && (
          <SituationRoomWorkspace
            authSession={authSession}
            dossiers={dossiers}
            selectedDossierId={selectedDossierId}
            onSelectDossier={(id) => switchWorkspace("triage", id)}
            onLoginSuccess={persistSession}
            onSignOut={handleSignOut}
            onRefreshDossiers={fetchSituationRoom}
            onInspectLeaves={(d) => setModalDossier(d)}
            onAuditInVerifier={(d) => {
              setVerifierSeedJson(JSON.stringify(d, null, 2));
              switchWorkspace("verifier", d.id);
            }}
          />
        )}

        {activeTab === "verifier" && (
          <ForensicVerifierWorkspace
            initialJson={verifierSeedJson}
            requireStaffAuth={portalMode === "situation-room"}
            isAuthenticated={Boolean(authSession && authSession.role !== "OBSERVER")}
            onGoToStaffLogin={() => switchWorkspace("triage")}
          />
        )}

        {activeTab === "outbox" && (
          <EncryptedOutboxWorkspace
            outboxRecords={outboxRecords}
            onSyncOutbox={handleSyncOutbox}
            onDeleteRecord={handleDeleteOutboxRecord}
            onWipeVault={handleWipeVault}
            onGoToCapture={() => switchWorkspace("capture")}
          />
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
        onClose={() => {
          setIsOnboardingOpen(false);
          if (typeof window !== "undefined") {
            window.sessionStorage.setItem("zeroeye_onboarding_done", "1");
          }
        }}
        onComplete={() => {
          setIsOnboardingOpen(false);
          if (typeof window !== "undefined") {
            window.sessionStorage.setItem("zeroeye_onboarding_done", "1");
          }
        }}
        authSession={authSession}
        onEnrollSession={persistSession}
        selectedPu={selectedPu}
        onSelectPu={handleSelectPollingUnit}
        onGpsDetected={handleGpsDetectedFromSelector}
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
