"use client";

import React, { useMemo, useState } from "react";
import { PollingUnit } from "@/types/zeroeye";
import {
  filterPollingUnits,
  findNearestPollingUnits,
  getLgasForState,
  NearestPollingUnitMatch,
  NIGERIAN_STATES,
} from "@/lib/data/polling-units";
import { LocateFixed, MapPin, Search } from "lucide-react";

interface PollingUnitSelectorProps {
  selectedPu: PollingUnit;
  onSelectPu: (pu: PollingUnit) => void;
  onGpsDetected?: (coords: {
    lat: number;
    lon: number;
    accuracy: number;
    pu: PollingUnit;
  }) => void;
  idPrefix?: string;
  compact?: boolean;
}

export function PollingUnitSelector({
  selectedPu,
  onSelectPu,
  onGpsDetected,
  idPrefix = "pu",
  compact = false,
}: PollingUnitSelectorProps) {
  const [selectedState, setSelectedState] = useState<string>(selectedPu.state);
  const [selectedLga, setSelectedLga] = useState<string>("ALL");
  const [searchText, setSearchText] = useState<string>("");
  const [isDetecting, setIsDetecting] = useState<boolean>(false);
  const [detectError, setDetectError] = useState<string | null>(null);
  const [nearestMatches, setNearestMatches] = useState<
    NearestPollingUnitMatch[]
  >([]);

  // Sync state dropdown if parent updates selectedPu externally
  React.useEffect(() => {
    setSelectedState(selectedPu.state);
  }, [selectedPu.state]);

  const lgas = useMemo(
    () => (selectedState === "ALL" ? [] : getLgasForState(selectedState)),
    [selectedState]
  );

  const matchingUnits = useMemo(
    () =>
      filterPollingUnits({
        state: selectedState,
        lga: selectedLga,
        query: searchText,
      }),
    [selectedState, selectedLga, searchText]
  );

  const handleStateChange = (nextState: string) => {
    setSelectedState(nextState);
    setSelectedLga("ALL");
    const units = filterPollingUnits({ state: nextState, query: searchText });
    if (units.length > 0 && units[0].id !== selectedPu.id) {
      onSelectPu(units[0]);
    }
  };

  const handleLgaChange = (nextLga: string) => {
    setSelectedLga(nextLga);
    const units = filterPollingUnits({
      state: selectedState,
      lga: nextLga,
      query: searchText,
    });
    if (units.length > 0 && units[0].id !== selectedPu.id) {
      onSelectPu(units[0]);
    }
  };

  const handleDetectNearest = () => {
    setDetectError(null);
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setDetectError(
        "GPS is not supported in this browser. Choose your State and Polling Unit below."
      );
      return;
    }
    setIsDetecting(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude, accuracy } = pos.coords;
        const matches = findNearestPollingUnits(latitude, longitude, 3);
        setNearestMatches(matches);
        if (matches.length > 0) {
          const top = matches[0].pollingUnit;
          setSelectedState(top.state);
          setSelectedLga(top.lga);
          setSearchText("");
          onSelectPu(top);
          onGpsDetected?.({
            lat: latitude,
            lon: longitude,
            accuracy: Math.round(accuracy),
            pu: top,
          });
        }
        setIsDetecting(false);
      },
      () => {
        setIsDetecting(false);
        setDetectError(
          "Could not get GPS lock. Allow location access or select your State manually below."
        );
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const formatDistance = (meters: number) =>
    meters >= 1000 ? `${(meters / 1000).toFixed(1)} km away` : `${meters} m away`;

  return (
    <div className="space-y-2.5">
      {/* One-tap GPS Nearest Polling Unit Auto-Detect */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[#0F172A]">
          Polling Unit Directory (36 States + FCT)
        </span>
        <button
          type="button"
          onClick={handleDetectNearest}
          disabled={isDetecting}
          className="flex min-h-11 items-center gap-1.5 rounded-md border border-[#1E40AF] bg-[#EFF6FF] px-3 py-1.5 text-xs font-semibold text-[#1E40AF] transition-colors hover:bg-[#DBEAFE] disabled:opacity-60"
        >
          <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />
          <span>
            {isDetecting ? "Detecting Nearest PU…" : "Detect Nearest PU (GPS)"}
          </span>
        </button>
      </div>

      {detectError && (
        <p className="rounded-md border border-[#FCD34D] bg-[#FFFBEB] px-3 py-2 text-[11px] text-[#9A4B06]">
          {detectError}
        </p>
      )}

      {/* Top 3 Nearest Matches from GPS */}
      {nearestMatches.length > 0 && (
        <div className="rounded-md border border-[#DCE3EE] bg-[#F5F7FA] p-2.5">
          <div className="mb-1.5 text-[11px] font-semibold text-[#334155]">
            Nearest Registered Polling Units to Your GPS
          </div>
          <div className="space-y-1.5">
            {nearestMatches.map((m) => {
              const active = m.pollingUnit.id === selectedPu.id;
              return (
                <button
                  key={m.pollingUnit.id}
                  type="button"
                  onClick={() => {
                    setSelectedState(m.pollingUnit.state);
                    setSelectedLga(m.pollingUnit.lga);
                    onSelectPu(m.pollingUnit);
                  }}
                  className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-md border px-3 py-2 text-left text-xs transition-colors ${
                    active
                      ? "border-[#1E40AF] bg-[#EFF6FF] text-[#1E40AF]"
                      : "border-[#DCE3EE] bg-white text-[#0F172A] hover:bg-[#EDF1F7]"
                  }`}
                >
                  <span className="min-w-0 truncate">
                    <span className="tabular-mono font-semibold">
                      {m.pollingUnit.code}
                    </span>{" "}
                    — {m.pollingUnit.name} ({m.pollingUnit.state})
                  </span>
                  <span
                    className={`tabular-mono shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                      m.isInside
                        ? "bg-[#ECFDF5] text-[#0F6E4B]"
                        : "bg-[#EDF1F7] text-[#526077]"
                    }`}
                  >
                    {m.isInside ? "Inside 150m" : formatDistance(m.distanceMeters)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Cascading State -> LGA Row */}
      <div className={`grid gap-2 ${compact ? "grid-cols-2" : "sm:grid-cols-2"}`}>
        <div>
          <label
            htmlFor={`${idPrefix}-state-select`}
            className="mb-1 block text-[11px] font-semibold text-[#526077]"
          >
            State ({NIGERIAN_STATES.length} States + FCT)
          </label>
          <select
            id={`${idPrefix}-state-select`}
            value={selectedState}
            onChange={(e) => handleStateChange(e.target.value)}
            className="min-h-11 w-full rounded-md border border-[#8A99AD] bg-white px-3 py-2 text-xs font-medium text-[#0F172A]"
          >
            <option value="ALL">All States (Nationwide)</option>
            {NIGERIAN_STATES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor={`${idPrefix}-lga-select`}
            className="mb-1 block text-[11px] font-semibold text-[#526077]"
          >
            Local Government Area (LGA)
          </label>
          <select
            id={`${idPrefix}-lga-select`}
            value={selectedLga}
            onChange={(e) => handleLgaChange(e.target.value)}
            disabled={selectedState === "ALL"}
            className="min-h-11 w-full rounded-md border border-[#8A99AD] bg-white px-3 py-2 text-xs font-medium text-[#0F172A] disabled:bg-[#F5F7FA] disabled:text-[#526077]"
          >
            <option value="ALL">
              {selectedState === "ALL"
                ? "Select a state first"
                : `All LGAs in ${selectedState} (${lgas.length})`}
            </option>
            {lgas.map((lga) => (
              <option key={lga} value={lga}>
                {lga}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Optional Quick Search */}
      <div className="relative">
        <Search
          className="pointer-events-none absolute top-3.5 left-3 h-3.5 w-3.5 text-[#526077]"
          aria-hidden="true"
        />
        <label htmlFor={`${idPrefix}-search`} className="sr-only">
          Search polling unit by code, school name, or ward
        </label>
        <input
          id={`${idPrefix}-search`}
          type="search"
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
          placeholder="Search polling unit code, school, or ward…"
          className="min-h-11 w-full rounded-md border border-[#8A99AD] bg-white py-2 pr-3 pl-8 text-xs text-[#0F172A] placeholder-[#526077]"
        />
      </div>

      {/* Filtered Polling Unit Dropdown */}
      <div>
        <label
          htmlFor={`${idPrefix}-registry-select`}
          className="mb-1 flex items-center justify-between text-[11px] font-semibold text-[#526077]"
        >
          <span>Polling Unit</span>
          <span className="tabular-mono">
            {matchingUnits.length} unit{matchingUnits.length === 1 ? "" : "s"}
          </span>
        </label>
        <select
          id={`${idPrefix}-registry-select`}
          name="pollingUnitId"
          value={
            matchingUnits.some((u) => u.id === selectedPu.id)
              ? selectedPu.id
              : matchingUnits[0]?.id ?? selectedPu.id
          }
          onChange={(e) => {
            const found = matchingUnits.find((p) => p.id === e.target.value);
            if (found) onSelectPu(found);
          }}
          className="min-h-11 w-full rounded-md border border-[#8A99AD] bg-white px-3 py-2 text-xs font-medium text-[#0F172A]"
        >
          {matchingUnits.length === 0 ? (
            <option value={selectedPu.id}>
              No polling units match &ldquo;{searchText}&rdquo;
            </option>
          ) : (
            matchingUnits.map((pu) => (
              <option key={pu.id} value={pu.id}>
                {pu.code} — {pu.name} ({pu.lga}, {pu.state})
              </option>
            ))
          )}
        </select>
      </div>

      {/* Active Selection Summary */}
      <div className="flex items-center gap-2 rounded-md border border-[#DCE3EE] bg-[#F5F7FA] px-3 py-2 text-[11px] text-[#334155]">
        <MapPin className="h-3.5 w-3.5 shrink-0 text-[#1E40AF]" aria-hidden="true" />
        <span className="truncate">
          <strong className="text-[#0F172A]">{selectedPu.name}</strong> •{" "}
          {selectedPu.ward}, {selectedPu.lga}, {selectedPu.state}
        </span>
      </div>
    </div>
  );
}
