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
    <div className="min-w-0 space-y-2.5">
      {/* One-tap GPS Nearest Polling Unit Auto-Detect */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-bold text-[#16241d]">
          Polling Unit Directory (36 States + FCT)
        </span>
        <button
          type="button"
          onClick={handleDetectNearest}
          disabled={isDetecting}
          className="btn-tactile-paper flex min-h-10 w-full items-center justify-center gap-1.5 px-3 py-1.5 text-xs disabled:opacity-60 sm:w-auto"
        >
          <LocateFixed className="h-3.5 w-3.5 text-[#116a43]" aria-hidden="true" />
          <span>
            {isDetecting ? "Detecting Nearest PU…" : "Detect Nearest PU (GPS)"}
          </span>
        </button>
      </div>

      {detectError && (
        <p className="border-2 border-[#965307] bg-[#fdf4db] px-3 py-2 text-xs font-medium text-[#965307]">
          {detectError}
        </p>
      )}

      {/* Top 3 Nearest Matches from GPS */}
      {nearestMatches.length > 0 && (
        <div className="border-2 border-[#16241d] bg-[#f3eee2] p-2.5">
          <div className="mb-1.5 text-[11px] font-bold text-[#16241d]">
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
                  className={`flex min-h-11 w-full items-center justify-between gap-2 border-2 px-3 py-2 text-left text-xs transition-colors ${
                    active
                      ? "border-[#16241d] bg-[#f1cf4a] font-bold text-[#16241d]"
                      : "border-[#16241d]/30 bg-white text-[#16241d] hover:border-[#16241d]"
                  }`}
                >
                  <span className="min-w-0 truncate">
                    <span className="tabular-mono font-bold">
                      {m.pollingUnit.code}
                    </span>{" "}
                    — {m.pollingUnit.name} ({m.pollingUnit.state})
                  </span>
                  <span
                    className={`tabular-mono shrink-0 border px-1.5 py-0.5 text-[10px] font-bold ${
                      m.isInside
                        ? "border-[#116a43] bg-[#e7f4ec] text-[#116a43]"
                        : "border-[#16241d]/25 bg-[#f3eee2] text-[#4a5b52]"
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
      <div className={`grid min-w-0 gap-2 ${compact ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1 sm:grid-cols-2"}`}>
        <div className="min-w-0">
          <label
            htmlFor={`${idPrefix}-state-select`}
            className="mb-1 block text-xs font-bold text-[#4a5b52]"
          >
            State (36 States + FCT)
          </label>
          <select
            id={`${idPrefix}-state-select`}
            value={selectedState}
            onChange={(e) => handleStateChange(e.target.value)}
            className="min-h-11 w-full min-w-0 max-w-full border-2 border-[#16241d] bg-white px-3 py-2 text-xs font-semibold text-[#16241d]"
          >
            <option value="ALL">All States (Nationwide)</option>
            {NIGERIAN_STATES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>

        <div className="min-w-0">
          <label
            htmlFor={`${idPrefix}-lga-select`}
            className="mb-1 block text-xs font-bold text-[#4a5b52]"
          >
            Local Government Area (LGA)
          </label>
          <select
            id={`${idPrefix}-lga-select`}
            value={selectedLga}
            onChange={(e) => handleLgaChange(e.target.value)}
            disabled={selectedState === "ALL"}
            className="min-h-11 w-full min-w-0 max-w-full border-2 border-[#16241d] bg-white px-3 py-2 text-xs font-semibold text-[#16241d] disabled:bg-[#f3eee2] disabled:text-[#4a5b52]"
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
      <div className="relative min-w-0">
        <Search
          className="pointer-events-none absolute top-3.5 left-3 h-3.5 w-3.5 text-[#4a5b52]"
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
          className="min-h-11 w-full min-w-0 border-2 border-[#16241d] bg-white py-2 pr-3 pl-8 text-xs text-[#16241d] placeholder-[#4a5b52]"
        />
      </div>

      {/* Filtered Polling Unit Dropdown */}
      <div className="min-w-0">
        <label
          htmlFor={`${idPrefix}-registry-select`}
          className="mb-1 flex items-center justify-between text-xs font-bold text-[#4a5b52]"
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
          className="min-h-11 w-full min-w-0 max-w-full border-2 border-[#16241d] bg-white px-3 py-2 text-xs font-semibold text-[#16241d]"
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
      <div className="flex items-center gap-2 border-2 border-[#16241d]/30 bg-[#f3eee2] px-3 py-2 text-xs text-[#4a5b52]">
        <MapPin className="h-3.5 w-3.5 shrink-0 text-[#116a43]" aria-hidden="true" />
        <span className="truncate">
          <strong className="text-[#16241d]">{selectedPu.name}</strong> •{" "}
          {selectedPu.ward}, {selectedPu.lga}, {selectedPu.state}
        </span>
      </div>
    </div>
  );
}
