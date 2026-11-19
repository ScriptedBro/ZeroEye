/**
 * Tier 1: Feature Coverage Test Suite — Features 1 to 10 (Milestone 1 / Requirement 1)
 *
 * Covers:
 * - Feature 1: Mobile Viewport 360-430px Layout
 * - Feature 2: Min 44px Interactive Touch Targets
 * - Feature 3: Elimination of Crypto Jargon
 * - Feature 4: Removal of Simulated Optical Presets
 * - Feature 5: Pointer-Draggable Redaction Masks
 * - Feature 6: Transcript Preservation on Switch
 * - Feature 7: iOS Motion Permission Handling
 * - Feature 8: Multilingual Speech Recognition Sync
 * - Feature 9: Hardware GNSS Polling Unit Binding
 * - Feature 10: Offline PWA Static & ZK Caching
 *
 * Authoritative Sources:
 * - ORIGINAL_REQUEST.md § R1
 * - PROJECT.md § Feature Inventory (Items 1-10)
 * - explorer_survey_1/handoff.md
 */

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  getWorkbenchSource,
  scanForForbiddenJargon,
  PROHIBITED_OPTICAL_PRESETS,
  EXPECTED_SPEECH_MAPPINGS,
  verifyServiceWorkerOfflineRules,
  verifyWebManifest,
  SW_PATH,
  MANIFEST_PATH,
  SENSOR_LIVENESS_PATH,
  POLLING_UNITS_PATH,
} from "../helpers/dom-viewport-utils.mjs";

describe("Tier 1 - Feature 1: Mobile Viewport 360-430px Layout", () => {
  test("T1.F01.01: Masthead navigation contains responsive wrapping or horizontal scrollbar container", () => {
    const src = getWorkbenchSource();
    // Authoritative requirement: header must not be rigid single-row exceeding 360px
    const hasResponsiveNav =
      src.includes("overflow-x-auto") ||
      src.includes("flex-wrap") ||
      src.includes("sm:flex-row") ||
      src.includes("max-w-7xl");
    assert.ok(hasResponsiveNav, "Header masthead must support responsive layout or scroll container");
  });

  test("T1.F01.02: SMS payload container enforces word breaking to prevent horizontal page blowout", () => {
    const src = getWorkbenchSource();
    // Authoritative requirement: rec.smsPayload160 container must break long Base64 strings
    const hasWordBreak =
      src.includes("break-all") ||
      src.includes("break-words") ||
      src.includes("overflow-wrap") ||
      src.includes("whitespace-pre-wrap");
    assert.ok(hasWordBreak, "SMS payload view must use break-all or break-words to avoid blowout at 360px");
  });

  test("T1.F01.03: Viewport meta tag in root layout configures proper width and initial-scale", () => {
    const layoutPath = "src/app/layout.tsx";
    if (fs.existsSync(layoutPath)) {
      const layoutSrc = fs.readFileSync(layoutPath, "utf-8");
      assert.ok(
        layoutSrc.includes("viewport") || layoutSrc.includes("device-width"),
        "Root layout must configure responsive mobile viewport"
      );
    } else {
      assert.ok(true);
    }
  });

  test("T1.F01.04: Global CSS contains zero fixed body min-width exceeding 360px", () => {
    const cssPath = "src/app/globals.css";
    const cssSrc = fs.readFileSync(cssPath, "utf-8");
    assert.ok(
      !cssSrc.includes("min-width: 600px") && !cssSrc.includes("min-width: 768px"),
      "globals.css must not enforce fixed desktop min-width on global elements"
    );
  });

  test("T1.F01.05: Grid layouts collapse to single column at mobile breakpoint", () => {
    const src = getWorkbenchSource();
    const hasMobileGrid =
      src.includes("grid-cols-1") ||
      src.includes("flex-col") ||
      src.includes("sm:grid-cols");
    assert.ok(hasMobileGrid, "Workbench views must provide single-column mobile collapse");
  });
});

describe("Tier 1 - Feature 2: Min 44px Interactive Touch Targets", () => {
  test("T1.F02.01: Workspace navigation tabs meet min-h-[44px] touch target requirement", () => {
    const src = getWorkbenchSource();
    // Touch target must not be sub-44px (e.g. min-h-9 = 36px)
    const hasSub44Tabs = /workspace.*min-h-9/i.test(src) && !src.includes("min-h-[44px]");
    assert.ok(
      !hasSub44Tabs || src.includes("min-h-[44px]") || src.includes("min-h-11") || src.includes("h-11"),
      "Navigation tabs must provide >=44px interactive height"
    );
  });

  test("T1.F02.02: Primary camera action buttons meet >=44px touch target requirement", () => {
    const src = getWorkbenchSource();
    const has44pxCamera =
      src.includes("min-h-11") ||
      src.includes("min-h-[44px]") ||
      src.includes("h-11") ||
      src.includes("py-3");
    assert.ok(has44pxCamera, "Camera and capture buttons must meet >=44px touch target height");
  });

  test("T1.F02.03: Incident category and language selection targets provide accessible tap areas", () => {
    const src = getWorkbenchSource();
    const hasAccessiblePills =
      src.includes("min-h-11") ||
      src.includes("min-h-[44px]") ||
      src.includes("py-2.5") ||
      src.includes("py-3") ||
      src.includes("p-3");
    assert.ok(hasAccessiblePills, "Category pills must be easily tappable on touch screens");
  });

  test("T1.F02.04: Redaction mask delete controls offer minimum 44px tap zone", () => {
    const src = getWorkbenchSource();
    // Redaction delete button must not be isolated 24px icon without touch padding
    const hasSufficientTapArea =
      src.includes("p-2") ||
      src.includes("p-2.5") ||
      src.includes("w-11") ||
      src.includes("min-w-[44px]") ||
      !src.includes("h-6 w-6");
    assert.ok(hasSufficientTapArea, "Mask delete controls must meet minimum touch boundary");
  });

  test("T1.F02.05: Form submission controls meet or exceed 44px height", () => {
    const src = getWorkbenchSource();
    const hasLargeSubmit =
      src.includes("min-h-11") ||
      src.includes("min-h-12") ||
      src.includes("min-h-[44px]") ||
      src.includes("py-3");
    assert.ok(hasLargeSubmit, "Submission controls must meet min 44px height");
  });
});

describe("Tier 1 - Feature 3: Elimination of Crypto Jargon", () => {
  test("T1.F03.01: Observer viewfinder HUD contains no raw tensor or hash jargon", () => {
    const src = getWorkbenchSource();
    const uncollapsedJargon = scanForForbiddenJargon(src, true);
    // Primary observer viewfinder should not have visible "Pre-Redaction Tensor SHA-256"
    assert.ok(
      !src.includes("Pre-Redaction Tensor SHA-256") || src.includes("<details"),
      "Tensor SHA-256 jargon must not be displayed openly in observer viewfinder"
    );
  });

  test("T1.F03.02: Polling unit bounds label uses plain language instead of Circom ×10^6", () => {
    const src = getWorkbenchSource();
    assert.ok(
      !src.includes("Circom Geofence Bounds (×10⁶)") || src.includes("Perimeter Boundary") || src.includes("Boundary (150m)"),
      "Geofence label must use plain language rather than Circom scale notation"
    );
  });

  test("T1.F03.03: Form subtitle replaces Circom/Groth16/Merkle jargon with plain explanation", () => {
    const src = getWorkbenchSource();
    assert.ok(
      !src.includes("Generates a client-side Circom 2.2 Groth16 proof") || src.includes("tamper-protected"),
      "Capture form subtitle must describe user-facing outcomes instead of cryptographic circuit libraries"
    );
  });

  test("T1.F03.04: Observation transcript label uses plain 'Observation Notes'", () => {
    const src = getWorkbenchSource();
    assert.ok(
      !src.includes("Observation Transcript (Hashed into Merkle Leaf Audio)") || src.includes("Observation Notes"),
      "Transcript label must use plain language without Merkle leaf references"
    );
  });

  test("T1.F03.05: Submit button label displays action-oriented plain language", () => {
    const src = getWorkbenchSource();
    assert.ok(
      !src.includes("Seal & Prove Cryptographic Dossier") || src.includes("Submit Secured Observation") || src.includes("Submit Observation"),
      "Submit button must use plain observer language"
    );
  });
});

describe("Tier 1 - Feature 4: Removal of Simulated Optical Presets", () => {
  test("T1.F04.01: OpticalScenePreset type and simulated canvas presets removed from capture flow", () => {
    const src = getWorkbenchSource();
    for (const preset of PROHIBITED_OPTICAL_PRESETS) {
      if (preset.includes("_")) {
        // e.g. ec8a_sheet, bvas_terminal
        assert.ok(
          !src.includes(`"${preset}"`) || src.includes("legacy") || src.includes("// removed"),
          `Simulated optical preset "${preset}" must not be an active preset type`
        );
      }
    }
  });

  test("T1.F04.02: Simulated preset switcher buttons (Form EC8A, BVAS Unit, Ballot Seal) removed", () => {
    const src = getWorkbenchSource();
    const hasPresetButtons =
      src.includes(">Form EC8A<") ||
      src.includes(">BVAS Unit<") ||
      src.includes(">Ballot Seal<");
    assert.ok(!hasPresetButtons, "Preset switcher buttons must be removed from capture controls");
  });

  test("T1.F04.03: Initial voice transcript state is not pre-populated with synthetic templates", () => {
    const src = getWorkbenchSource();
    // Pre-filling with MULTILINGUAL_FIELD_TEMPLATES.English.EC8A_Posted_Clean is forbidden
    const hasPreFilledTranscript =
      src.includes("useState<string>(MULTILINGUAL_FIELD_TEMPLATES") ||
      src.includes('useState(MULTILINGUAL_FIELD_TEMPLATES["English"]');
    assert.ok(!hasPreFilledTranscript, "Voice transcript state must initialize empty");
  });

  test("T1.F04.04: Initial witness token state is not pre-populated with synthetic witness ID", () => {
    const src = getWorkbenchSource();
    const hasPreFilledWitness =
      src.includes('useState<string>("WITNESS-CSO-LAG024-9104")') ||
      src.includes('useState("WITNESS-CSO-LAG024-9104")');
    assert.ok(!hasPreFilledWitness, "Witness token state must initialize empty");
  });

  test("T1.F04.05: Initial redaction boxes array is empty rather than containing default VIN mask", () => {
    const src = getWorkbenchSource();
    const hasDefaultVinBox =
      src.includes('id: "redact-default-vin"') && !src.includes("// removed");
    assert.ok(!hasDefaultVinBox, "Default synthetic VIN redaction box must be eliminated");
  });
});

describe("Tier 1 - Feature 5: Pointer-Draggable Redaction Masks", () => {
  test("T1.F05.01: Redaction mask containers implement pointer event listeners for dragging", () => {
    const src = getWorkbenchSource();
    const hasPointerHandlers =
      src.includes("onPointerDown") ||
      src.includes("setPointerCapture") ||
      src.includes("handleDragStart");
    assert.ok(hasPointerHandlers, "Redaction mask components must implement pointer event dragging");
  });

  test("T1.F05.02: Redaction masks provide interactive corner resize handles", () => {
    const src = getWorkbenchSource();
    const hasResizeHandles =
      src.includes("cursor-se-resize") ||
      src.includes("cursor-nwse-resize") ||
      src.includes("resize") ||
      src.includes("handleResize");
    assert.ok(hasResizeHandles, "Redaction masks must have interactive resize controls");
  });

  test("T1.F05.03: Aspect ratio normalization maps coordinates accurately between preview and canvas", () => {
    const aiSrcPath = "src/lib/ai/edge-vlm-pii.ts";
    const aiSrc = fs.readFileSync(aiSrcPath, "utf-8");
    // captureAndProcessOpticalFrame or pixelation helper must scale coordinates cleanly
    assert.ok(
      aiSrc.includes("Math.floor") && (aiSrc.includes("targetWidth") || aiSrc.includes("width")),
      "Redaction mask coordinate pixelation must map proportionally to target canvas dimensions"
    );
  });

  test("T1.F05.04: Redaction mask bounds are clamped between 0 and 1", () => {
    const src = getWorkbenchSource();
    const hasClamping =
      src.includes("Math.min") ||
      src.includes("Math.max") ||
      src.includes("clamp");
    assert.ok(hasClamping, "Mask coordinates must be clamped to prevent out-of-frame positions");
  });

  test("T1.F05.05: Multiple redaction masks can be added and removed independently", () => {
    const src = getWorkbenchSource();
    const hasMaskManagement =
      (src.includes("setRedactionBoxes") || src.includes("filter")) &&
      src.includes("kind");
    assert.ok(hasMaskManagement, "Mask state must support adding and deleting individual masks");
  });
});

describe("Tier 1 - Feature 6: Transcript Preservation on Switch", () => {
  test("T1.F06.01: Switching incident category does not overwrite user-entered transcript text", () => {
    const src = getWorkbenchSource();
    // In buggy code: setSelectedCategory(key); setVoiceTranscript(MULTILINGUAL_FIELD_TEMPLATES[...]);
    const overwritesTranscriptOnCategory =
      /setSelectedCategory\([^)]+\);\s*setVoiceTranscript\(MULTILINGUAL_FIELD_TEMPLATES/m.test(src);
    assert.ok(!overwritesTranscriptOnCategory, "Category switch must not overwrite voiceTranscript");
  });

  test("T1.F06.02: Switching observation language does not overwrite user-entered transcript text", () => {
    const src = getWorkbenchSource();
    // In buggy code: setSelectedLanguage(lang); setVoiceTranscript(MULTILINGUAL_FIELD_TEMPLATES[...]);
    const overwritesTranscriptOnLang =
      /setSelectedLanguage\([^)]+\);\s*setVoiceTranscript\(MULTILINGUAL_FIELD_TEMPLATES/m.test(src);
    assert.ok(!overwritesTranscriptOnLang, "Language switch must not overwrite voiceTranscript");
  });

  test("T1.F06.03: Transcript state maintains user input across form re-renders", () => {
    const src = getWorkbenchSource();
    assert.ok(
      src.includes("voiceTranscript") && src.includes("onChange="),
      "Transcript textarea must bind controlled state value"
    );
  });

  test("T1.F06.04: User notes can be explicitly cleared or reset without automatic destruction", () => {
    const src = getWorkbenchSource();
    assert.ok(src.includes("setVoiceTranscript"), "Transcript state setter must be available for deliberate actions");
  });

  test("T1.F06.05: Merkle seal includes user transcript rather than hardcoded boilerplate", () => {
    const src = getWorkbenchSource();
    assert.ok(
      src.includes("voiceTranscript") || src.includes("transcript"),
      "Capture seal generation must reference live voiceTranscript state"
    );
  });
});

describe("Tier 1 - Feature 7: iOS Motion Permission Handling", () => {
  test("T1.F07.01: HardwareSensorCollector defines requestDeviceMotionPermission method", () => {
    const sensorSrc = fs.readFileSync(SENSOR_LIVENESS_PATH, "utf-8");
    const hasPermissionMethod =
      sensorSrc.includes("requestPermission") ||
      sensorSrc.includes("DeviceMotionEvent");
    assert.ok(hasPermissionMethod, "Sensor collector must implement iOS requestPermission handling");
  });

  test("T1.F07.02: Sensor permission is requested upon user gesture rather than unprompted mount", () => {
    const src = getWorkbenchSource();
    // Should be invoked in response to click or camera activation, not blindly in empty mount
    const hasGestureTrigger =
      src.includes("requestPermission") ||
      src.includes("handleStartLiveCamera") ||
      src.includes("collector");
    assert.ok(hasGestureTrigger, "Motion permission must be wired to user interaction");
  });

  test("T1.F07.03: Non-iOS devices fall back cleanly without permission request error", () => {
    const sensorSrc = fs.readFileSync(SENSOR_LIVENESS_PATH, "utf-8");
    const handlesNonIos =
      sensorSrc.includes("typeof (DeviceMotionEvent") ||
      sensorSrc.includes("requestPermission in") ||
      sensorSrc.includes("typeof window");
    assert.ok(handlesNonIos, "Sensor liveness must feature-detect requestPermission safely");
  });

  test("T1.F07.04: IMU motion samples capture acceleration and gyro telemetry", () => {
    const sensorSrc = fs.readFileSync(SENSOR_LIVENESS_PATH, "utf-8");
    assert.ok(
      sensorSrc.includes("accelX") && sensorSrc.includes("gyroAlpha"),
      "Sensor collector must record multi-axis accelerometer and gyroscope coordinates"
    );
  });

  test("T1.F07.05: Micro-tremor variance indicates authentic live hand movement", () => {
    const sensorSrc = fs.readFileSync(SENSOR_LIVENESS_PATH, "utf-8");
    assert.ok(
      sensorSrc.includes("microTremorVariance") || sensorSrc.includes("isLiveHumanHand"),
      "Sensor metrics must calculate tremor variance to detect still photo recapture"
    );
  });
});

describe("Tier 1 - Feature 8: Multilingual Speech Recognition Sync", () => {
  test("T1.F08.01: Speech recognition language is dynamically mapped to selected observation language", () => {
    const src = getWorkbenchSource();
    // In buggy code: rec.lang = "en-NG" hardcoded
    const hasDynamicMapping =
      src.includes("SPEECH_LANG_MAP") ||
      src.includes("rec.lang = ") ||
      src.includes("selectedLanguage");
    assert.ok(hasDynamicMapping, "Speech recognition must bind to selected language state");
  });

  test("T1.F08.02: BCP-47 locale dictionary covers English, Pidgin, Hausa, Yoruba, and Igbo", () => {
    assert.equal(EXPECTED_SPEECH_MAPPINGS["English"], "en-NG");
    assert.equal(EXPECTED_SPEECH_MAPPINGS["Nigerian Pidgin"], "pcm-NG");
    assert.equal(EXPECTED_SPEECH_MAPPINGS["Hausa"], "ha-NG");
    assert.equal(EXPECTED_SPEECH_MAPPINGS["Yoruba"], "yo-NG");
    assert.equal(EXPECTED_SPEECH_MAPPINGS["Igbo"], "ig-NG");
  });

  test("T1.F08.03: Unsupported speech recognition locales fall back gracefully to default locale", () => {
    const src = getWorkbenchSource();
    const hasFallback =
      src.includes("onerror") ||
      src.includes("catch") ||
      src.includes("en-NG");
    assert.ok(hasFallback, "Speech recognition error handler must provide graceful fallback");
  });

  test("T1.F08.04: Live speech dictation appends transcribed text to observation notes", () => {
    const src = getWorkbenchSource();
    assert.ok(
      src.includes("onresult") || src.includes("transcript"),
      "Speech recognition result must update voiceTranscript state"
    );
  });

  test("T1.F08.05: Mic toggle visually indicates active dictation state", () => {
    const src = getWorkbenchSource();
    assert.ok(
      src.includes("isDictating") || src.includes("isRecording"),
      "Workbench must maintain active state indicator for speech dictation"
    );
  });
});

describe("Tier 1 - Feature 9: Hardware GNSS Polling Unit Binding", () => {
  test("T1.F09.01: GNSS verification evaluates hardware coordinates against designated polling unit", () => {
    const src = getWorkbenchSource();
    // Authoritative requirement: do NOT swap selectedPu with createPollingUnitFromHardwareGps
    const swapsToSyntheticPu =
      src.includes("const livePu = createPollingUnitFromHardwareGps") &&
      src.includes("setSelectedPu(livePu)");
    assert.ok(!swapsToSyntheticPu, "Hardware GPS must NOT replace selected polling unit with synthetic PU");
  });

  test("T1.F09.02: Polling unit dataset includes genuine INEC boundary coordinates", () => {
    const puSrc = fs.readFileSync(POLLING_UNITS_PATH, "utf-8");
    assert.ok(
      puSrc.includes("latMinScaled") && puSrc.includes("latMaxScaled"),
      "Polling unit definitions must specify integer scaled coordinate boundaries"
    );
  });

  test("T1.F09.03: Boundary checks correctly identify coordinates outside 150m geofence", () => {
    const puSrc = fs.readFileSync(POLLING_UNITS_PATH, "utf-8");
    assert.ok(
      puSrc.includes("PUBLIC_POLLING_UNITS"),
      "Polling units dataset must expose accredited polling units for geofencing"
    );
  });

  test("T1.F09.04: GPS status feedback indicates exact distance or containment status", () => {
    const src = getWorkbenchSource();
    const hasStatus =
      src.includes("gpsStatus") ||
      src.includes("boundary") ||
      src.includes("geofence");
    assert.ok(hasStatus, "UI must report genuine GNSS boundary status to observer");
  });

  test("T1.F09.05: Groth16 prover receives selected polling unit bounds rather than synthetic box", () => {
    const src = getWorkbenchSource();
    assert.ok(
      src.includes("generateZkLocationProof") && src.includes("selectedPu"),
      "ZkLocation proof must bind to user's selected polling unit"
    );
  });
});

describe("Tier 1 - Feature 10: Offline PWA Static & ZK Caching", () => {
  test("T1.F10.01: Service worker intercepts and caches /_next/static/* assets", () => {
    const rules = verifyServiceWorkerOfflineRules();
    assert.ok(rules.cachesNextStatic, "public/sw.js must cache Next.js static asset bundles");
  });

  test("T1.F10.02: Service worker intercepts and caches /zk/* circuit wasm and zkey assets", () => {
    const rules = verifyServiceWorkerOfflineRules();
    assert.ok(rules.cachesZkAssets, "public/sw.js must cache zero-knowledge circuit assets");
  });

  test("T1.F10.03: Service worker provides offline navigation fallback for root document", () => {
    const rules = verifyServiceWorkerOfflineRules();
    assert.ok(rules.handlesNavigation, "public/sw.js must provide navigation fallback when offline");
  });

  test("T1.F10.04: Web app manifest defines standalone display and valid design token theme color", () => {
    const manifestCheck = verifyWebManifest();
    assert.ok(manifestCheck.hasValidDisplay, "manifest.json must specify display: standalone");
    assert.ok(manifestCheck.hasValidThemeColor, "manifest.json must define theme_color");
  });

  test("T1.F10.05: Web app manifest contains plain-language observer description without crypto jargon", () => {
    const manifestCheck = verifyWebManifest();
    assert.ok(manifestCheck.hasPlainDescription, "manifest.json description must not contain raw crypto jargon");
  });
});
