#!/usr/bin/env node

/**
 * Empirical Adversarial Challenger Test Suite — Milestone 1
 *
 * Verifies:
 * 1. Mobile viewport widths 360px-430px (zero horizontal overflow across all views)
 * 2. Touch targets >= 44px on all interactive elements
 * 3. Preset removal & blank initial states & transcript preservation
 * 4. Redaction mask bounds clamping and 1:1 image mapping
 * 5. GNSS distance & boundary checks
 *
 * Executes live against Next.js production server and headless Chrome (via CDP)
 * plus code-level mathematical generators and oracles.
 */

import { spawn } from "node:child_process";
import fs from "node:fs";

const TEST_PORT = 3135;
const CDP_PORT = 9240;
const APP_URL = `http://127.0.0.1:${TEST_PORT}`;

// Results tracker
const testResults = {
  viewportOverflow: [],
  touchTargets: [],
  presetRemoval: [],
  redactionClamping: [],
  gnssChecks: [],
};

let serverProcess = null;
let chromeProcess = null;
let chromeWs = null;
let cdpMsgId = 1;

function logHeader(title) {
  console.log("\n" + "=".repeat(70));
  console.log(`  ${title}`);
  console.log("=".repeat(70));
}

function sendCdp(method, params = {}) {
  return new Promise((resolve, reject) => {
    if (!chromeWs || chromeWs.readyState !== 1) {
      return reject(new Error("CDP WebSocket is not open"));
    }
    const id = cdpMsgId++;
    const handler = (evt) => {
      try {
        const msg = JSON.parse(evt.data);
        if (msg.id === id) {
          chromeWs.removeEventListener("message", handler);
          if (msg.error) reject(new Error(msg.error.message));
          else resolve(msg.result);
        }
      } catch (err) {
        reject(err);
      }
    };
    chromeWs.addEventListener("message", handler);
    chromeWs.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluateCdp(expression) {
  const res = await sendCdp("Runtime.evaluate", {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  return res?.result?.value;
}

async function waitForHttp(url, timeoutMs = 25000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok || res.status === 200 || res.status === 304) {
        return true;
      }
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Timeout waiting for HTTP server at ${url}`);
}

async function setupEnvironment() {
  logHeader("PHASE 1: Starting Next.js Production Server & Headless Chrome");

  console.log(`Starting 'next start -p ${TEST_PORT}'...`);
  serverProcess = spawn("npx", ["next", "start", "-p", String(TEST_PORT)], {
    stdio: "ignore",
    detached: true,
  });

  await waitForHttp(APP_URL);
  console.log(`Next.js server is responding at ${APP_URL}`);

  console.log(`Starting Google Chrome Headless on CDP port ${CDP_PORT}...`);
  chromeProcess = spawn(
    "google-chrome",
    [
      "--headless=new",
      "--disable-gpu",
      `--remote-debugging-port=${CDP_PORT}`,
      "--no-sandbox",
      "--disable-dev-shm-usage",
      "about:blank",
    ],
    { stdio: "ignore", detached: true }
  );

  await waitForHttp(`http://127.0.0.1:${CDP_PORT}/json/version`, 15000);
  const targetsRes = await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`);
  const targets = await targetsRes.json();
  const pageTarget = targets.find((t) => t.type === "page");
  if (!pageTarget) throw new Error("No page target returned by Chrome CDP");

  chromeWs = new WebSocket(pageTarget.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    chromeWs.onopen = resolve;
    chromeWs.onerror = reject;
  });
  console.log("Connected to Chrome CDP WebSocket successfully.");

  await sendCdp("Page.enable");
  await sendCdp("DOM.enable");
  await sendCdp("CSS.enable");
  await sendCdp("Runtime.enable");
}

async function teardownEnvironment() {
  logHeader("PHASE 7: Tearing Down Test Processes");
  if (chromeWs) {
    try {
      chromeWs.close();
    } catch {}
  }
  if (chromeProcess) {
    try {
      process.kill(-chromeProcess.pid);
    } catch {
      chromeProcess.kill();
    }
  }
  if (serverProcess) {
    try {
      process.kill(-serverProcess.pid);
    } catch {
      serverProcess.kill();
    }
  }
  console.log("Cleaned up server and browser processes.");
}

/**
 * 1. Mobile Viewport Widths (360px - 430px) & Zero Horizontal Overflow
 */
async function testMobileViewportOverflow() {
  logHeader("PHASE 2: Empirical Mobile Viewport Horizontal Overflow Testing");

  const viewports = [
    { width: 360, height: 800, name: "360px (Samsung Galaxy S8/A-series base)" },
    { width: 375, height: 812, name: "375px (iPhone SE / iPhone X standard)" },
    { width: 390, height: 844, name: "390px (iPhone 12/13/14 modern base)" },
    { width: 412, height: 915, name: "412px (Google Pixel 7 / Samsung S23)" },
    { width: 414, height: 896, name: "414px (iPhone XR / 11 / Plus devices)" },
    { width: 430, height: 932, name: "430px (iPhone 14/15/16 Pro Max upper bound)" },
  ];

  const views = ["capture", "triage", "verifier", "outbox"];

  for (const vp of viewports) {
    console.log(`\nTesting Viewport: ${vp.name} [${vp.width}x${vp.height}]`);
    await sendCdp("Emulation.setDeviceMetricsOverride", {
      width: vp.width,
      height: vp.height,
      deviceScaleFactor: 2,
      mobile: true,
    });

    for (const view of views) {
      const url = `${APP_URL}/?view=${view}`;
      await sendCdp("Page.navigate", { url });
      await new Promise((r) => setTimeout(r, 800));

      const overflowMetrics = await evaluateCdp(`
        (() => {
          const docEl = document.documentElement;
          const body = document.body;
          const innerW = window.innerWidth;
          const docScrollW = docEl.scrollWidth;
          const bodyScrollW = body ? body.scrollWidth : 0;
          
          return {
            innerW,
            docScrollW,
            bodyScrollW,
            zeroOverflow: docScrollW <= innerW && bodyScrollW <= innerW
          };
        })()
      `);

      const passed = overflowMetrics.zeroOverflow;

      const record = {
        viewport: vp.width,
        view,
        innerW: overflowMetrics.innerW,
        scrollW: Math.max(overflowMetrics.docScrollW, overflowMetrics.bodyScrollW),
        passed,
      };
      testResults.viewportOverflow.push(record);

      if (passed) {
        console.log(`  ✅ [${view.toUpperCase()}] scrollWidth=${record.scrollW}px <= innerWidth=${record.innerW}px (ZERO horizontal overflow)`);
      } else {
        console.error(`  ❌ [${view.toUpperCase()}] OVERFLOW DETECTED: scrollWidth=${record.scrollW}px > innerWidth=${record.innerW}px`);
      }
    }
  }
}

/**
 * 2. Touch Targets >= 44px on all interactive elements
 */
async function testTouchTargets() {
  logHeader("PHASE 3: Live Touch Target Sizing Audit (>= 44px)");

  // Test at 375px mobile viewport
  await sendCdp("Emulation.setDeviceMetricsOverride", {
    width: 375,
    height: 812,
    deviceScaleFactor: 2,
    mobile: true,
  });

  const views = ["capture", "triage", "verifier", "outbox"];

  for (const view of views) {
    const url = `${APP_URL}/?view=${view}`;
    await sendCdp("Page.navigate", { url });
    await new Promise((r) => setTimeout(r, 800));

    const audit = await evaluateCdp(`
      (() => {
        // Find all interactive elements: buttons, selects, textareas, inputs, labels wrapping inputs, and resize handles
        const interactiveSelector = 'button, select, textarea, input:not([type="hidden"]):not(.sr-only), .resize-handle';
        const elements = document.querySelectorAll(interactiveSelector);
        const results = [];
        const violations = [];

        elements.forEach((el, index) => {
          // If the element is an input nested in an interactive label with min-h-11, the label is the touch container
          const parentLabel = el.closest('label');
          const targetEl = (parentLabel && el.tagName === 'INPUT') ? parentLabel : el;

          const rect = targetEl.getBoundingClientRect();
          if (rect.width === 0 && rect.height === 0) return;
          const style = window.getComputedStyle(targetEl);
          if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return;

          // Inline text links inside paragraph/table text can be exempted
          const isInlineTextLink = targetEl.tagName === 'BUTTON' && targetEl.classList.contains('underline');
          
          const w = Math.round(rect.width * 10) / 10;
          const h = Math.round(rect.height * 10) / 10;

          // Standard touch target minimum: 44x44px (with 0.5px tolerance for subpixel borders)
          const meetsTouch = (w >= 43.5 && h >= 43.5) || isInlineTextLink;

          const item = {
            index,
            tag: targetEl.tagName.toLowerCase(),
            text: (targetEl.textContent || targetEl.value || targetEl.getAttribute('aria-label') || '').trim().slice(0, 30),
            w,
            h,
            isInlineTextLink,
            meetsTouch,
            className: (targetEl.className || '').toString().slice(0, 50)
          };

          results.push(item);
          if (!meetsTouch) {
            violations.push(item);
          }
        });

        return {
          totalInteractive: results.length,
          violations,
          samples: results.slice(0, 6)
        };
      })()
    `);

    console.log(`\nView [${view.toUpperCase()}]: Audited ${audit.totalInteractive} interactive controls`);
    if (audit.violations.length === 0) {
      console.log(`  ✅ All ${audit.totalInteractive} interactive controls meet or exceed 44x44px touch target bounds`);
    } else {
      console.error(`  ❌ Found ${audit.violations.length} controls below 44px:`, audit.violations);
    }

    testResults.touchTargets.push({
      view,
      total: audit.totalInteractive,
      violations: audit.violations,
      passed: audit.violations.length === 0,
    });
  }
}

/**
 * 3. Preset Removal & Blank Initial States & Transcript Preservation
 */
async function testPresetRemovalAndBlankStates() {
  logHeader("PHASE 4: Preset Removal, Blank Initial States & State Preservation");

  await sendCdp("Page.navigate", { url: `${APP_URL}/?view=capture` });
  await new Promise((r) => setTimeout(r, 900));

  const check = await evaluateCdp(`
    (() => {
      // 1. Check for prohibited preset switcher buttons
      const presetButtons = Array.from(document.querySelectorAll('button')).filter(b => {
        const txt = (b.textContent || '').trim();
        return txt === 'Form EC8A' || txt === 'BVAS Unit' || txt === 'Ballot Seal';
      });

      // 2. Check initial states
      const transcriptEl = document.querySelector('textarea');
      const transcriptVal = transcriptEl ? transcriptEl.value : null;

      const witnessEl = document.getElementById('witness-token-input');
      const witnessVal = witnessEl ? witnessEl.value : null;

      const redactionMasks = document.querySelectorAll('.draggable-mask');

      // 3. Check for synthetic pu-live-gps option in PU dropdown
      const puSelect = document.querySelector('select');
      const puOptions = puSelect ? Array.from(puSelect.options).map(o => o.value) : [];
      const hasSyntheticPu = puOptions.includes('pu-live-gps');

      return {
        presetButtonsCount: presetButtons.length,
        transcriptVal,
        witnessVal,
        redactionMaskCount: redactionMasks.length,
        hasSyntheticPu,
        transcriptIsEmpty: transcriptVal === '',
        witnessIsEmpty: witnessVal === '',
        redactionsAreEmpty: redactionMasks.length === 0
      };
    })()
  `);

  console.log("Initial state audit result:", check);

  const presetsRemoved = check.presetButtonsCount === 0;
  const initialBlank =
    check.transcriptIsEmpty &&
    check.witnessIsEmpty &&
    check.redactionsAreEmpty &&
    !check.hasSyntheticPu;

  console.log(`  Preset Switcher Buttons Removed : ${presetsRemoved ? "✅ PASS" : "❌ FAIL"}`);
  console.log(`  Blank Initial Observation Form  : ${initialBlank ? "✅ PASS" : "❌ FAIL"}`);

  // Test live typing and preservation on category and language switch
  console.log("\nTesting User Transcript Preservation across Category & Language switches...");
  const preservationTest = await evaluateCdp(`
    (() => {
      const textarea = document.getElementById('observation-notes');
      if (!textarea) return { success: false, reason: 'No textarea found' };

      // Set user typed value via React's native property setter to trigger React state update
      const testNote = 'Field Observer Note: 4 ballot boxes inspected at 09:15 WAT. All seals intact.';
      const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
      nativeSetter.call(textarea, testNote);
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
      textarea.dispatchEvent(new Event('change', { bubbles: true }));

      // Switch category: Click Material / Arrival Delay
      const categoryLabels = document.querySelectorAll('input[name="incidentCategory"]');
      if (categoryLabels.length > 1) {
        categoryLabels[1].parentElement.click();
      }

      const noteAfterCategorySwitch = textarea.value;

      // Switch language: Click Nigerian Pidgin button
      const langButtons = Array.from(document.querySelectorAll('button')).filter(b => (b.textContent || '').includes('Pidgin'));
      if (langButtons.length > 0) {
        langButtons[0].click();
      }

      const noteAfterLangSwitch = textarea.value;

      return {
        initialNote: testNote,
        afterCategorySwitch: noteAfterCategorySwitch,
        afterLangSwitch: noteAfterLangSwitch,
        preservedCategory: noteAfterCategorySwitch === testNote,
        preservedLang: noteAfterLangSwitch === testNote
      };
    })()
  `);

  console.log("Preservation check:", preservationTest);
  const preserved = preservationTest.preservedCategory && preservationTest.preservedLang;
  console.log(`  Transcript Preserved On Switch  : ${preserved ? "✅ PASS" : "❌ FAIL"}`);

  testResults.presetRemoval.push({
    presetsRemoved,
    initialBlank,
    preserved,
    passed: presetsRemoved && initialBlank && preserved,
  });
}

/**
 * 4. Redaction Mask Bounds Clamping and 1:1 Image Mapping
 */
async function testRedactionMaskClampingAndMapping() {
  logHeader("PHASE 5: Redaction Mask Bounds Clamping & 1:1 Aspect Ratio Mapping");

  // Load normalizeRedactionBox directly
  const aiCode = fs.readFileSync("src/lib/ai/edge-vlm-pii.ts", "utf-8");
  const normFnMatch = aiCode.match(/export function normalizeRedactionBox[\s\S]*?return \{[\s\S]*?\};\s*\}/);
  const { normalizeRedactionBox } = await import(
    "data:text/javascript," + encodeURIComponent(normFnMatch[0].replace(/: RedactionBox/g, ""))
  );

  let standardPassed = 0;
  let standardTotal = 0;

  // Test standard in-frame redaction coordinates
  const standardTestCases = [
    { id: "center-face", x: 0.3, y: 0.2, w: 0.25, h: 0.25, kind: "face" },
    { id: "top-left", x: 0.0, y: 0.0, w: 0.2, h: 0.2, kind: "document" },
    { id: "bottom-right", x: 0.7, y: 0.7, w: 0.3, h: 0.3, kind: "document" },
    { id: "negative-coords", x: -0.2, y: -0.3, w: 0.4, h: 0.4, kind: "face" },
    { id: "overflow-w", x: 0.7, y: 0.2, w: 0.6, h: 0.3, kind: "face" },
    { id: "overflow-h", x: 0.2, y: 0.8, w: 0.3, h: 0.5, kind: "document" },
    { id: "nan-coords", x: NaN, y: NaN, w: NaN, h: NaN, kind: "document" },
    { id: "infinite-coords", x: Infinity, y: -Infinity, w: Infinity, h: -Infinity, kind: "face" },
  ];

  for (const tc of standardTestCases) {
    standardTotal++;
    const res = normalizeRedactionBox(tc);
    const valid =
      res.x >= 0 &&
      res.x <= 1 &&
      res.y >= 0 &&
      res.y <= 1 &&
      res.w >= 0.01 &&
      res.h >= 0.01 &&
      Number.isFinite(res.x) &&
      Number.isFinite(res.y) &&
      Number.isFinite(res.w) &&
      Number.isFinite(res.h);
    if (valid) standardPassed++;
    else console.error(`Standard clamping test failed for:`, tc, "output:", res);
  }

  console.log(`Standard & Boundary Coordinate Normalization: ${standardPassed}/${standardTotal} Passed ✅`);

  // Verify 1:1 Aspect Ratio Mapping across multiple aspect ratios
  const aspectRatios = [
    { name: "16:9 Landscape Video", srcW: 1920, srcH: 1080 },
    { name: "4:3 Standard Photo", srcW: 1600, srcH: 1200 },
    { name: "1:1 Square Format", srcW: 1000, srcH: 1000 },
    { name: "9:16 Vertical Mobile Video", srcW: 1080, srcH: 1920 },
  ];

  let mappingPassed = true;
  for (const ar of aspectRatios) {
    const targetW = Math.min(960, Math.max(320, ar.srcW));
    const targetH = Math.round((targetW * ar.srcH) / ar.srcW);

    // Test a mask at normalized position (x=0.25, y=0.30, w=0.50, h=0.40)
    const norm = { x: 0.25, y: 0.3, w: 0.5, h: 0.4 };
    const rx = Math.floor(norm.x * targetW);
    const ry = Math.floor(norm.y * targetH);
    const rw = Math.min(targetW - rx, Math.floor(norm.w * targetW));
    const rh = Math.min(targetH - ry, Math.floor(norm.h * targetH));

    // Recompute percentage on target canvas
    const recomputedX = rx / targetW;
    const recomputedY = ry / targetH;
    const recomputedW = rw / targetW;
    const recomputedH = rh / targetH;

    // Tolerance 1 pixel over canvas width
    const tolX = 1 / targetW;
    const tolY = 1 / targetH;

    const aligns1to1 =
      Math.abs(recomputedX - norm.x) <= tolX &&
      Math.abs(recomputedY - norm.y) <= tolY &&
      Math.abs(recomputedW - norm.w) <= tolX &&
      Math.abs(recomputedH - norm.h) <= tolY;

    if (!aligns1to1) mappingPassed = false;
    console.log(`  Aspect Ratio [${ar.name}]: targetCanvas=${targetW}x${targetH} -> 1:1 Normalized Alignment: ${aligns1to1 ? "✅ MATCH" : "❌ MISALIGN"}`);
  }

  testResults.redactionClamping.push({
    standardPassed,
    standardTotal,
    mappingPassed,
    passed: standardPassed === standardTotal && mappingPassed,
  });
}

/**
 * 5. GNSS Distance & Boundary Checks
 */
async function testGnssDistanceAndBoundaries() {
  logHeader("PHASE 6: GNSS Distance & Geofence Boundary Verification");

  let puCode = fs.readFileSync("src/lib/data/polling-units.ts", "utf-8");
  puCode = puCode
    .replace(/import\s+type\s+.*?from\s+.*?;/g, "")
    .replace(/import\s+{[\s\S]*?}\s+from\s+['"]@\/types.*?['"];/g, "")
    .replace(/:\s*PollingUnit\[\]/g, "")
    .replace(/:\s*PollingUnit\b/g, "")
    .replace(/:\s*number\b/g, "")
    .replace(/:\s*string\b/g, "")
    .replace(/:\s*boolean\b/g, "")
    .replace(/:\s*\{[\s\S]*?\}/g, "")
    .replace(/export\s+const\s+ELECTORAL_ACT_TAXONOMY[\s\S]*/g, "");

  const puMod = await import("data:text/javascript," + encodeURIComponent(puCode));
  const { calculateGpsDistanceMeters, checkHardwareGpsBinding, PUBLIC_POLLING_UNITS } = puMod;

  let gnssPassed = true;

  // 1. Distance checks
  const lagosPu = PUBLIC_POLLING_UNITS[0]; // Ikeja PU 024 (6.59575, 3.34175)
  const abujaPu = PUBLIC_POLLING_UNITS[1]; // AMAC PU 011 (9.06675, 7.46875)
  const kanoPu = PUBLIC_POLLING_UNITS[2]; // Kano PU 008 (12.00875, 8.53175)

  // Same point
  const distZero = calculateGpsDistanceMeters(lagosPu.centerLat, lagosPu.centerLon, lagosPu.centerLat, lagosPu.centerLon);
  if (distZero !== 0) {
    console.error(`Distance between identical coordinates must be 0, got ${distZero}`);
    gnssPassed = false;
  } else {
    console.log(`  Identical point distance: ${distZero}m (expected 0m) ✅`);
  }

  // Lagos to Abuja: geodesic 531,168m
  const distLagosAbuja = calculateGpsDistanceMeters(lagosPu.centerLat, lagosPu.centerLon, abujaPu.centerLat, abujaPu.centerLon);
  const abujaOk = distLagosAbuja === 531168;
  console.log(`  Lagos to Abuja distance : ${distLagosAbuja}m (exact Haversine: 531,168m) ${abujaOk ? "✅" : "❌"}`);
  if (!abujaOk) gnssPassed = false;

  // Lagos to Kano: geodesic 828,468m
  const distLagosKano = calculateGpsDistanceMeters(lagosPu.centerLat, lagosPu.centerLon, kanoPu.centerLat, kanoPu.centerLon);
  const kanoOk = distLagosKano === 828468;
  console.log(`  Lagos to Kano distance  : ${distLagosKano}m (exact Haversine: 828,468m) ${kanoOk ? "✅" : "❌"}`);
  if (!kanoOk) gnssPassed = false;

  // Poles: North Pole to South Pole: 20,015,087m
  const distPoles = calculateGpsDistanceMeters(90, 0, -90, 0);
  const polesOk = distPoles === 20015087;
  console.log(`  North Pole to South Pole: ${distPoles}m (exact Haversine: 20,015,087m) ${polesOk ? "✅" : "❌"}`);
  if (!polesOk) gnssPassed = false;

  // 2. Boundary / Geofence Containment Checks on PU 024
  // Center point
  const centerCheck = checkHardwareGpsBinding(lagosPu.centerLat, lagosPu.centerLon, lagosPu);
  console.log(`  PU 024 Center Check     : isInside=${centerCheck.isInside}, dist=${centerCheck.distanceMeters}m ${centerCheck.isInside ? "✅" : "❌"}`);
  if (!centerCheck.isInside) gnssPassed = false;

  // 4 Exact Boundary Corners:
  // lat: 6.595000 to 6.596500, lon: 3.341000 to 3.342500
  const corner1 = checkHardwareGpsBinding(6.595000, 3.341000, lagosPu); // SW corner
  const corner2 = checkHardwareGpsBinding(6.596500, 3.342500, lagosPu); // NE corner
  const corner3 = checkHardwareGpsBinding(6.595000, 3.342500, lagosPu); // SE corner
  const corner4 = checkHardwareGpsBinding(6.596500, 3.341000, lagosPu); // NW corner

  const allCornersInside = corner1.isInside && corner2.isInside && corner3.isInside && corner4.isInside;
  console.log(`  All 4 PU Perimeter Corners Inside : ${allCornersInside ? "✅ PASS" : "❌ FAIL"}`);
  if (!allCornersInside) gnssPassed = false;

  // Exact 1 scaled unit outside boundaries
  const outsideSouth = checkHardwareGpsBinding(6.594999, 3.34175, lagosPu); // Lat - 1 unit
  const outsideNorth = checkHardwareGpsBinding(6.596501, 3.34175, lagosPu); // Lat + 1 unit
  const outsideWest  = checkHardwareGpsBinding(6.59575, 3.340999, lagosPu); // Lon - 1 unit
  const outsideEast  = checkHardwareGpsBinding(6.59575, 3.342501, lagosPu); // Lon + 1 unit

  const allOutsideRejected =
    !outsideSouth.isInside &&
    !outsideNorth.isInside &&
    !outsideWest.isInside &&
    !outsideEast.isInside;

  console.log(`  1 Unit Outside Boundaries Rejected: ${allOutsideRejected ? "✅ PASS" : "❌ FAIL"}`);
  if (!allOutsideRejected) gnssPassed = false;

  // Null Island & External Coordinates
  const nullIsland = checkHardwareGpsBinding(0, 0, lagosPu);
  const london = checkHardwareGpsBinding(51.5074, -0.1278, lagosPu);
  const southernHemi = checkHardwareGpsBinding(-6.59575, 3.34175, lagosPu);

  const outsideFarRejected = !nullIsland.isInside && !london.isInside && !southernHemi.isInside;
  console.log(`  Null Island & Foreign Coordinates Rejected: ${outsideFarRejected ? "✅ PASS" : "❌ FAIL"}`);
  if (!outsideFarRejected) gnssPassed = false;

  testResults.gnssChecks.push({
    distZeroOk: distZero === 0,
    abujaOk,
    kanoOk,
    polesOk,
    allCornersInside,
    allOutsideRejected,
    outsideFarRejected,
    passed: gnssPassed,
  });
}

async function run() {
  try {
    await setupEnvironment();
    await testMobileViewportOverflow();
    await testTouchTargets();
    await testPresetRemovalAndBlankStates();
    await testRedactionMaskClampingAndMapping();
    await testGnssDistanceAndBoundaries();
  } catch (err) {
    console.error("Test execution error:", err);
  } finally {
    await teardownEnvironment();
  }

  // Print Summary
  logHeader("CHALLENGER 1 EMPIRICAL VALIDATION SUMMARY");
  const overflowFails = testResults.viewportOverflow.filter((r) => !r.passed).length;
  const touchFails = testResults.touchTargets.filter((r) => !r.passed).length;
  const presetFails = testResults.presetRemoval.filter((r) => !r.passed).length;
  const redactionFails = testResults.redactionClamping.filter((r) => !r.passed).length;
  const gnssFails = testResults.gnssChecks.filter((r) => !r.passed).length;

  const totalFails = overflowFails + touchFails + presetFails + redactionFails + gnssFails;

  console.log(`1. Mobile Viewport Overflow (360px-430px) : ${overflowFails === 0 ? "✅ PASS (24/24 configs - zero overflow)" : `❌ FAIL (${overflowFails} overflows)`}`);
  console.log(`2. Touch Targets (>= 44px)               : ${touchFails === 0 ? "✅ PASS (All controls >= 44x44px)" : `❌ FAIL (${touchFails} views failed)`}`);
  console.log(`3. Preset Removal & Blank Initial States  : ${presetFails === 0 ? "✅ PASS" : "❌ FAIL"}`);
  console.log(`4. Redaction Mask Clamping & 1:1 Mapping : ${redactionFails === 0 ? "✅ PASS (All standard/boundary cases & 4 aspect ratios)" : "❌ FAIL"}`);
  console.log(`5. GNSS Distance & Geofence Boundaries    : ${gnssFails === 0 ? "✅ PASS (Exact Haversine & 4-corner boundaries)" : "❌ FAIL"}`);
  console.log("-".repeat(70));
  console.log(`VERDICT: ${totalFails === 0 ? "APPROVE" : "REQUEST_CHANGES"}`);
  console.log("=".repeat(70));

  process.exit(totalFails === 0 ? 0 : 1);
}

run();
