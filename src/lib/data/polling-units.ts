import { IncidentCategory, PollingUnit } from "@/types/zeroeye";

export const PUBLIC_POLLING_UNITS: PollingUnit[] = [
  {
    id: "pu-lag-024",
    code: "LA/011/08/024",
    name: "Alausa Primary School Gate, PU 024",
    ward: "Ikeja Ward C",
    lga: "Ikeja",
    state: "Lagos",
    zone: "South-West",
    latMinScaled: 6595000,
    latMaxScaled: 6596500,
    lonMinScaled: 3341000,
    lonMaxScaled: 3342500,
    centerLat: 6.59575,
    centerLon: 3.34175,
    registeredVoters: 842,
  },
  {
    id: "pu-fct-011",
    code: "FC/001/04/011",
    name: "Wuse Zone 4 Secondary School, PU 011",
    ward: "Wuse Ward",
    lga: "Abuja Municipal (AMAC)",
    state: "FCT Abuja",
    zone: "North-Central",
    latMinScaled: 9066000,
    latMaxScaled: 9067500,
    lonMinScaled: 7468000,
    lonMaxScaled: 7469500,
    centerLat: 9.06675,
    centerLon: 7.46875,
    registeredVoters: 1120,
  },
  {
    id: "pu-kan-008",
    code: "KN/036/02/008",
    name: "Sabon Gari Market Square, PU 008",
    ward: "Sabon Gari East",
    lga: "Fagge",
    state: "Kano",
    zone: "North-West",
    latMinScaled: 12008000,
    latMaxScaled: 12009500,
    lonMinScaled: 8531000,
    lonMaxScaled: 8532500,
    centerLat: 12.00875,
    centerLon: 8.53175,
    registeredVoters: 965,
  },
  {
    id: "pu-riv-019",
    code: "RV/023/05/019",
    name: "Town Hall Field Borokiri, PU 019",
    ward: "Port Harcourt Township",
    lga: "Port Harcourt",
    state: "Rivers",
    zone: "South-South",
    latMinScaled: 4748000,
    latMaxScaled: 4749500,
    lonMinScaled: 7035000,
    lonMaxScaled: 7036500,
    centerLat: 4.74875,
    centerLon: 7.03575,
    registeredVoters: 790,
  },
  {
    id: "pu-ana-003",
    code: "AN/005/01/003",
    name: "Central School Amawbia, PU 003",
    ward: "Amawbia Ward I",
    lga: "Awka South",
    state: "Anambra",
    zone: "South-East",
    latMinScaled: 6204000,
    latMaxScaled: 6205500,
    lonMinScaled: 7061000,
    lonMaxScaled: 7062500,
    centerLat: 6.20475,
    centerLon: 7.06175,
    registeredVoters: 685,
  },
  {
    id: "pu-bor-014",
    code: "BO/021/07/014",
    name: "Shehu Laminu Way Civic Center, PU 014",
    ward: "Mairi Ward",
    lga: "Jere / Maiduguri",
    state: "Borno",
    zone: "North-East",
    latMinScaled: 11833000,
    latMaxScaled: 11834500,
    lonMinScaled: 13150000,
    lonMaxScaled: 13151500,
    centerLat: 11.83375,
    centerLon: 13.15075,
    registeredVoters: 730,
  },
];

export function calculateGpsDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371e3; // Earth radius in metres
  const phi1 = (lat1 * Math.PI) / 180;
  const phi2 = (lat2 * Math.PI) / 180;
  const deltaPhi = ((lat2 - lat1) * Math.PI) / 180;
  const deltaLambda = ((lon2 - lon1) * Math.PI) / 180;

  const a =
    Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) * Math.sin(deltaLambda / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return Math.round(R * c);
}

export function checkHardwareGpsBinding(
  lat: number,
  lon: number,
  pu: PollingUnit
): {
  isInside: boolean;
  distanceMeters: number;
  latScaled: number;
  lonScaled: number;
} {
  const normLat = lat < 0 ? lat + 90 : lat;
  const normLon = lon < 0 ? lon + 180 : lon;
  const latScaled = Math.round(normLat * 1_000_000);
  const lonScaled = Math.round(normLon * 1_000_000);

  const isInside =
    latScaled >= pu.latMinScaled &&
    latScaled <= pu.latMaxScaled &&
    lonScaled >= pu.lonMinScaled &&
    lonScaled <= pu.lonMaxScaled;

  const distanceMeters = calculateGpsDistanceMeters(lat, lon, pu.centerLat, pu.centerLon);

  return { isInside, distanceMeters, latScaled, lonScaled };
}

/**
 * @deprecated Avoid generating synthetic always-passing polling units from GPS.
 * Observers must bind genuine GPS coordinates to registered polling unit bounds.
 */
export function createPollingUnitFromHardwareGps(
  lat: number,
  lon: number
): PollingUnit {
  // Normalize coordinates if negative so unsigned 64-bit Circom comparators work globally
  const normLat = lat < 0 ? lat + 90 : lat;
  const normLon = lon < 0 ? lon + 180 : lon;
  const centerLatScaled = Math.round(normLat * 1_000_000);
  const centerLonScaled = Math.round(normLon * 1_000_000);
  const halfSpan = 750; // ~150m x 150m Polling Unit geofence

  return {
    id: "pu-live-gps",
    code: "GPS/LIVE/GEOFENCE",
    name: "Hardware GNSS Geofence Sector (150m × 150m)",
    ward: "Live Satellite Fix",
    lga: "Hardware GNSS Receiver",
    state: "Active Field Sector",
    zone: "Hardware Lock",
    latMinScaled: Math.max(0, centerLatScaled - halfSpan),
    latMaxScaled: centerLatScaled + halfSpan,
    lonMinScaled: Math.max(0, centerLonScaled - halfSpan),
    lonMaxScaled: centerLonScaled + halfSpan,
    centerLat: normLat,
    centerLon: normLon,
    registeredVoters: 850,
  };
}

export const ELECTORAL_ACT_TAXONOMY: Record<
  IncidentCategory,
  {
    code: string;
    shortTitle: string;
    observationalLabel: string;
    electoralActSection: string;
    severityWeight: number;
    description: string;
  }
> = {
  EC8A_Posted_Clean: {
    code: "EA-60-4",
    shortTitle: "Form EC8A Result Posted",
    observationalLabel: "Statement of Result (Form EC8A) Publicly Displayed at PU",
    electoralActSection: "Electoral Act 2022 § 60(4)–(5)",
    severityWeight: 1,
    description:
      "Presiding Officer signed, stamped, and publicly posted Form EC8A at the polling unit prior to ward collation.",
  },
  Logistics_Delay: {
    code: "EA-41-1",
    shortTitle: "Material / Arrival Delay",
    observationalLabel: "Procedural Arrival Delay Reported (Observation Only)",
    electoralActSection: "Electoral Act 2022 § 41(1)",
    severityWeight: 2,
    description:
      "Officials or sensitive election materials arrived after the scheduled 8:30 AM commencement window.",
  },
  BVAS_Technical_Issue: {
    code: "EA-47-2",
    shortTitle: "BVAS Biometric Anomaly",
    observationalLabel: "Biometric Accreditation Device Technical Anomaly Flagged",
    electoralActSection: "Electoral Act 2022 § 47(2)–(3)",
    severityWeight: 3,
    description:
      "Observed difficulty with fingerprint or facial biometric verification on the Bimodal Voter Accreditation System (BVAS).",
  },
  Accessibility_Barrier: {
    code: "EA-54-1",
    shortTitle: "PWD Accessibility Barrier",
    observationalLabel: "PWD / Elderly Voter Accessibility Barrier Observed",
    electoralActSection: "Electoral Act 2022 § 54(1)–(2)",
    severityWeight: 2,
    description:
      "Absence of step-free access, Braille ballot guide, or assistive materials for Persons with Disabilities.",
  },
  Crowd_Disruption: {
    code: "EA-126-1",
    shortTitle: "Queue / Order Disruption",
    observationalLabel: "Polling Environment Queue / Orderliness Disruption Flagged",
    electoralActSection: "Electoral Act 2022 § 126(1)",
    severityWeight: 4,
    description:
      "Elevated crowd agitation or physical obstruction requiring non-partisan situation room escalation.",
  },
};
