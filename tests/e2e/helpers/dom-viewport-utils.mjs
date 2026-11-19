/**
 * DOM and Viewport inspection utilities for ZeroEye E2E tests.
 * Validates R1 requirements (Features 1-10):
 * - Mobile viewport layout (360px–430px, overflow prevention)
 * - >=44px interactive touch target rules
 * - Elimination of raw crypto jargon on observer-facing UI
 * - Removal of simulated optical presets
 * - Pointer-draggable redaction mask coordinate alignment
 * - Transcript text preservation
 * - iOS DeviceMotionEvent permission
 * - Multilingual speech recognition mapping
 * - GNSS polling unit binding
 * - Service Worker & Manifest offline caching
 */

import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
export const WORKBENCH_PATH = path.join(ROOT, "src", "components", "ZeroEyeWorkbench.tsx");
export const SW_PATH = path.join(ROOT, "public", "sw.js");
export const MANIFEST_PATH = path.join(ROOT, "public", "manifest.json");
export const SENSOR_LIVENESS_PATH = path.join(ROOT, "src", "lib", "crypto", "sensor-liveness.ts");
export const POLLING_UNITS_PATH = path.join(ROOT, "src", "lib", "data", "polling-units.ts");

/**
 * Forbidden crypto jargon terms in observer-facing UI.
 * Authoritative source: ORIGINAL_REQUEST.md § R1 & PROJECT.md § Feature 3.
 */
export const FORBIDDEN_OBSERVER_JARGON = [
  /\bCircom\b/i,
  /\bGroth16\b/i,
  /\bPoseidon\s+Nullifier\b/i,
  /\bTensor\s+SHA-256\b/i,
  /\bMerkle\s+Leaf\b/i,
  /\bElliptic\s+Curve\b/i,
  /×10⁶/,
  /10\^6/,
  /\bWitness\s+Token\b/i,
];

/**
 * Prohibited simulated optical presets in live capture flow.
 * Authoritative source: ORIGINAL_REQUEST.md § R1 & PROJECT.md § Feature 4.
 */
export const PROHIBITED_OPTICAL_PRESETS = [
  "Form EC8A",
  "BVAS Unit",
  "Ballot Seal",
  "ec8a_sheet",
  "bvas_terminal",
  "ballot_seal",
];

/**
 * Reads source code of ZeroEyeWorkbench component.
 */
export function getWorkbenchSource() {
  return fs.readFileSync(WORKBENCH_PATH, "utf-8");
}

/**
 * Scans a given text or source snippet for forbidden cryptographic jargon.
 * Returns array of matches.
 */
export function scanForForbiddenJargon(sourceText, allowInsideDetails = true) {
  let textToScan = sourceText;
  if (allowInsideDetails) {
    // Strip content inside <details>...</details> or technical receipt sections
    textToScan = textToScan.replace(/<details[\s\S]*?<\/details>/gi, "");
  }

  const findings = [];
  for (const pattern of FORBIDDEN_OBSERVER_JARGON) {
    const match = textToScan.match(pattern);
    if (match) {
      findings.push({ pattern: pattern.toString(), match: match[0] });
    }
  }
  return findings;
}

/**
 * Validates BCP-47 speech recognition language mapping for supported languages.
 */
export const EXPECTED_SPEECH_MAPPINGS = {
  English: "en-NG",
  "Nigerian Pidgin": "pcm-NG",
  Hausa: "ha-NG",
  Yoruba: "yo-NG",
  Igbo: "ig-NG",
};

/**
 * Inspects public/sw.js to verify offline caching rules for static Next.js assets,
 * /zk/* assets, and offline shell navigation.
 */
export function verifyServiceWorkerOfflineRules() {
  const swCode = fs.readFileSync(SW_PATH, "utf-8");
  return {
    cachesNextStatic: swCode.includes("_next/static") || swCode.includes("/_next/"),
    cachesZkAssets: swCode.includes("/zk/"),
    handlesNavigation: swCode.includes("navigate") || swCode.includes("mode === 'navigate'") || swCode.includes("index.html") || swCode.includes("respondWith"),
    hasInstallPrecache: swCode.includes("addEventListener('install'") || swCode.includes('addEventListener("install"'),
  };
}

/**
 * Inspects public/manifest.json for compliance with design tokens and plain language.
 */
export function verifyWebManifest() {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf-8"));
  return {
    manifest,
    hasPlainDescription: !/Circom|Groth16|Merkle/i.test(manifest.description || ""),
    hasValidThemeColor: Boolean(manifest.theme_color),
    hasValidDisplay: manifest.display === "standalone",
    hasIcons: Array.isArray(manifest.icons) && manifest.icons.length > 0,
  };
}
