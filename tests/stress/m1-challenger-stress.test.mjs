/**
 * Milestone 1 Empirical Challenge Suite — Challenger 2
 *
 * Stress-testing:
 * 1. Service Worker Caching & Offline Capabilities (public/sw.js)
 * 2. Multilingual Speech Recognition Map & Transcript Retention
 * 3. Elimination of Prohibited Cryptographic Jargon in Primary Observer Paths
 * 4. Genuine GNSS Polling Unit Binding vs Distance Oracle
 * 5. Touch Target & Mobile Viewport Invariants
 */

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const ROOT = process.cwd();
const SW_PATH = path.join(ROOT, "public", "sw.js");
const WORKBENCH_PATH = path.join(ROOT, "src", "components", "ZeroEyeWorkbench.tsx");
const POLLING_UNITS_PATH = path.join(ROOT, "src", "lib", "data", "polling-units.ts");

// =========================================================================
// SECTION 1: Service Worker Caching & Offline Behavior Stress Tests
// =========================================================================
describe("Challenger 2 — Stress Test: Service Worker Caching Behavior", () => {
  class MockCache {
    constructor(name) {
      this.name = name;
      this.store = new Map();
    }
    async add(requestOrUrl) {
      const url = typeof requestOrUrl === "string" ? requestOrUrl : requestOrUrl.url;
      if (url.includes("fail-precache")) {
        throw new Error("Simulated network timeout during precache");
      }
      this.store.set(url, { status: 200, url, body: `cached-content-for-${url}` });
    }
    async put(request, response) {
      const url = typeof request === "string" ? request : request.url;
      this.store.set(url, response);
    }
    async match(request) {
      const url = typeof request === "string" ? request : request.url;
      if (this.store.has(url)) return this.store.get(url);
      try {
        const path = new URL(url, "https://zeroeye.test").pathname;
        for (const [key, val] of this.store.entries()) {
          const keyPath = new URL(key, "https://zeroeye.test").pathname;
          if (keyPath === path) return val;
        }
      } catch {}
      return null;
    }
  }

  class MockCacheStorage {
    constructor() {
      this.caches = new Map();
    }
    async open(name) {
      if (!this.caches.has(name)) {
        this.caches.set(name, new MockCache(name));
      }
      return this.caches.get(name);
    }
    async match(request) {
      const url = typeof request === "string" ? request : request.url;
      for (const cache of this.caches.values()) {
        const match = await cache.match(url);
        if (match) return match;
      }
      return null;
    }
    async keys() {
      return Array.from(this.caches.keys());
    }
    async delete(name) {
      return this.caches.delete(name);
    }
  }

  function setupSwHarness() {
    const listeners = new Map();
    const mockCaches = new MockCacheStorage();
    let skippedWaiting = false;
    let claimedClients = false;

    const mockSelf = {
      location: { origin: "https://zeroeye.test" },
      addEventListener: (evt, fn) => listeners.set(evt, fn),
      skipWaiting: async () => { skippedWaiting = true; },
      clients: {
        claim: async () => { claimedClients = true; },
      },
    };

    const swSource = fs.readFileSync(SW_PATH, "utf-8");

    const sandbox = {
      self: mockSelf,
      caches: mockCaches,
      URL,
      console,
      fetch: (...args) => globalThis.fetch(...args),
    };
    vm.createContext(sandbox);
    vm.runInContext(swSource, sandbox);

    return {
      listeners,
      mockCaches,
      getSkippedWaiting: () => skippedWaiting,
      getClaimedClients: () => claimedClients,
    };
  }

  test("SW.01: Install event precaches all core static and ZK assets without crashing on transient failures", async () => {
    const harness = setupSwHarness();
    const installHandler = harness.listeners.get("install");
    assert.ok(installHandler, "SW must register install listener");

    let waitUntilPromise = null;
    installHandler({
      waitUntil: (p) => { waitUntilPromise = p; },
    });

    await waitUntilPromise;

    const cache = await harness.mockCaches.open("zeroeye-edge-v2");
    assert.ok(await cache.match("/"), "Root app shell must be precached");
    assert.ok(await cache.match("/manifest.json"), "Web manifest must be precached");
    assert.ok(await cache.match("/icon.svg"), "Icon must be precached");
    assert.ok(await cache.match("/zk/zk_location.wasm"), "ZK WASM circuit must be precached");
    assert.ok(await cache.match("/zk/zk_location_final.zkey"), "ZK proving key must be precached");
    assert.ok(await cache.match("/zk/verification_key.json"), "ZK verification key must be precached");
    assert.ok(harness.getSkippedWaiting(), "skipWaiting must be called on install");
  });

  test("SW.02: Activate event purges obsolete cache versions and claims active clients", async () => {
    const harness = setupSwHarness();
    // Open current cache and obsolete caches
    await harness.mockCaches.open("zeroeye-edge-v2");
    await harness.mockCaches.open("zeroeye-edge-v1");
    await harness.mockCaches.open("old-nextjs-cache");

    const activateHandler = harness.listeners.get("activate");
    assert.ok(activateHandler, "SW must register activate listener");

    let waitUntilPromise = null;
    activateHandler({
      waitUntil: (p) => { waitUntilPromise = p; },
    });

    await waitUntilPromise;

    const remainingKeys = await harness.mockCaches.keys();
    assert.deepEqual(remainingKeys, ["zeroeye-edge-v2"], "Obsolete caches must be evicted upon activation");
    assert.ok(harness.getClaimedClients(), "clients.claim() must be invoked upon activation");
  });

  test("SW.03: /_next/static/* assets are handled via Cache-First with Network Fetch and Store", async () => {
    const harness = setupSwHarness();
    const fetchHandler = harness.listeners.get("fetch");

    const staticUrl = "https://zeroeye.test/_next/static/chunks/app-123.js";
    let networkFetchCount = 0;

    const mockFetch = async (req) => {
      networkFetchCount++;
      return {
        status: 200,
        clone: () => ({ status: 200, body: "chunk-content", url: staticUrl }),
      };
    };

    let respondWithPromise = null;
    const initialEvent = {
      request: {
        method: "GET",
        url: staticUrl,
        mode: "cors",
        headers: new Map(),
      },
      respondWith: (p) => { respondWithPromise = p; },
    };

    const currentFetch = globalThis.fetch;
    try {
      globalThis.fetch = mockFetch;
      fetchHandler(initialEvent);
      const res = await respondWithPromise;
      assert.equal(res.status, 200, "Should return 200 response from network");
      assert.equal(networkFetchCount, 1, "Should have fetched from network on first request");

      const cache = await harness.mockCaches.open("zeroeye-edge-v2");
      const cachedItem = await cache.match(staticUrl);
      assert.ok(cachedItem, "Static bundle must be cached into zeroeye-edge-v2");

      // 2. Offline simulation (Network throws error, Cache should return immediately)
      globalThis.fetch = async () => {
        throw new Error("Failed to fetch: device is offline");
      };

      let secondRespondWith = null;
      const secondEvent = {
        request: {
          method: "GET",
          url: staticUrl,
          mode: "cors",
          headers: new Map(),
        },
        respondWith: (p) => { secondRespondWith = p; },
      };

      fetchHandler(secondEvent);
      const offlineRes = await secondRespondWith;
      assert.ok(offlineRes, "Must serve cached chunk while offline");
      assert.equal(offlineRes.body, "chunk-content", "Must match cached chunk body");
    } finally {
      globalThis.fetch = currentFetch;
    }
  });

  test("SW.04: Non-200 responses for static chunks are NOT cached", async () => {
    const harness = setupSwHarness();
    const fetchHandler = harness.listeners.get("fetch");
    const errorUrl = "https://zeroeye.test/_next/static/chunks/missing-404.js";

    const currentFetch = globalThis.fetch;
    try {
      globalThis.fetch = async () => ({
        status: 404,
        clone: () => ({ status: 404, body: "Not found" }),
      });

      let respondWithPromise = null;
      fetchHandler({
        request: {
          method: "GET",
          url: errorUrl,
          headers: new Map(),
        },
        respondWith: (p) => { respondWithPromise = p; },
      });

      const res = await respondWithPromise;
      assert.equal(res.status, 404);

      const cache = await harness.mockCaches.open("zeroeye-edge-v2");
      const cached = await cache.match(errorUrl);
      assert.equal(cached, null, "404 responses must NOT be cached");
    } finally {
      globalThis.fetch = currentFetch;
    }
  });

  test("SW.05: /zk/* circuit assets return cached wasm/zkey offline without network calls", async () => {
    const harness = setupSwHarness();
    const fetchHandler = harness.listeners.get("fetch");
    const cache = await harness.mockCaches.open("zeroeye-edge-v2");

    await cache.put(
      { url: "https://zeroeye.test/zk/zk_location.wasm" },
      { status: 200, body: "wasm-binary-data" }
    );

    const currentFetch = globalThis.fetch;
    let networkCalled = false;
    globalThis.fetch = async () => {
      networkCalled = true;
      throw new Error("Network should not be contacted for precached ZK assets!");
    };

    try {
      let respondWithPromise = null;
      fetchHandler({
        request: {
          method: "GET",
          url: "https://zeroeye.test/zk/zk_location.wasm",
          headers: new Map(),
        },
        respondWith: (p) => { respondWithPromise = p; },
      });

      const res = await respondWithPromise;
      assert.ok(res, "Must return response for ZK asset");
      assert.equal(res.body, "wasm-binary-data");
      assert.equal(networkCalled, false, "Cache-first route must not invoke network when asset is cached");
    } finally {
      globalThis.fetch = currentFetch;
    }
  });

  test("SW.06: Non-GET requests (e.g. POST to /api/dossiers) bypass service worker caching", async () => {
    const harness = setupSwHarness();
    const fetchHandler = harness.listeners.get("fetch");

    let responded = false;
    fetchHandler({
      request: {
        method: "POST",
        url: "https://zeroeye.test/api/dossiers",
      },
      respondWith: () => { responded = true; },
    });

    assert.equal(responded, false, "POST requests must not be intercepted by cache respondWith");
  });

  test("SW.07: Offline navigation requests fall back to app shell '/' when network is down", async () => {
    const harness = setupSwHarness();
    const fetchHandler = harness.listeners.get("fetch");
    const cache = await harness.mockCaches.open("zeroeye-edge-v2");

    await cache.put(
      { url: "https://zeroeye.test/" },
      { status: 200, body: "<!DOCTYPE html><html><body>ZeroEye App Shell</body></html>" }
    );

    const currentFetch = globalThis.fetch;
    globalThis.fetch = async () => {
      throw new Error("Failed to fetch (offline)");
    };

    try {
      let respondWithPromise = null;
      fetchHandler({
        request: {
          method: "GET",
          url: "https://zeroeye.test/any-deep-route",
          mode: "navigate",
          headers: {
            get: (name) => (name.toLowerCase() === "accept" ? "text/html,application/xhtml+xml" : null),
          },
        },
        respondWith: (p) => { respondWithPromise = p; },
      });

      const res = await respondWithPromise;
      assert.ok(res, "Must return response");
      assert.ok(res.body.includes("ZeroEye App Shell"), "Must fall back to cached '/' app shell");
    } finally {
      globalThis.fetch = currentFetch;
    }
  });
});

// =========================================================================
// SECTION 2: Multilingual Speech Recognition Map & Transcript Retention
// =========================================================================
describe("Challenger 2 — Stress Test: Speech Recognition & Transcript Retention", () => {
  const workbenchSrc = fs.readFileSync(WORKBENCH_PATH, "utf-8");

  test("LANG.01: SPEECH_LANG_MAP covers all 5 Nigerian languages with valid BCP-47 tags", () => {
    const match = workbenchSrc.match(/const SPEECH_LANG_MAP:\s*Record<SupportedLanguage,\s*string>\s*=\s*({[\s\S]*?});/);
    assert.ok(match, "SPEECH_LANG_MAP must be defined in ZeroEyeWorkbench.tsx");

    const mapStr = match[1];
    const map = eval(`(${mapStr})`);

    const expected = {
      English: "en-NG",
      "Nigerian Pidgin": "pcm-NG",
      Hausa: "ha-NG",
      Yoruba: "yo-NG",
      Igbo: "ig-NG",
    };

    for (const [lang, bcp47] of Object.entries(expected)) {
      assert.equal(map[lang], bcp47, `Language '${lang}' must map to BCP-47 locale '${bcp47}'`);
    }
  });

  test("LANG.02: Speech recognition assigns mapped locale and falls back gracefully", () => {
    assert.ok(
      workbenchSrc.includes("rec.lang = SPEECH_LANG_MAP[selectedLanguage] || \"en-NG\";"),
      "rec.lang must dynamically bind to SPEECH_LANG_MAP with en-NG fallback"
    );
    assert.ok(
      workbenchSrc.includes('if (rec.lang !== "en-NG")'),
      "onerror handler must attempt fallback to en-NG if regional dialect fails"
    );
  });

  test("LANG.03: Changing incident category preserves custom user transcript without overwrite", () => {
    const categoryMatches = [...workbenchSrc.matchAll(/name="incidentCategory"[\s\S]*?onChange=\{([^}]+)\}/g)];
    assert.ok(categoryMatches.length > 0, "incidentCategory radio inputs must have onChange");

    for (const match of categoryMatches) {
      const handlerBody = match[1];
      assert.ok(
        !handlerBody.includes("setVoiceTranscript"),
        "Changing incidentCategory must NEVER call setVoiceTranscript or overwrite observer notes"
      );
    }
  });

  test("LANG.04: Changing observation language preserves custom user transcript without overwrite", () => {
    const langMatches = [...workbenchSrc.matchAll(/name="voiceLanguage"[\s\S]*?onChange=\{([^}]+)\}/g)];
    assert.ok(langMatches.length > 0, "voiceLanguage radio inputs must have onChange");

    for (const match of langMatches) {
      const handlerBody = match[1];
      assert.ok(
        !handlerBody.includes("setVoiceTranscript"),
        "Changing voiceLanguage must NEVER call setVoiceTranscript or overwrite observer notes"
      );
    }
  });

  test("LANG.05: Initial transcript state is empty string rather than hardcoded mock preset", () => {
    const initMatch = workbenchSrc.match(/const\s+\[voiceTranscript,\s*setVoiceTranscript\]\s*=\s*useState<string>\(([^)]*)\)/);
    assert.ok(initMatch, "voiceTranscript state must exist");
    assert.equal(initMatch[1].trim(), '""', "Initial voiceTranscript must be empty string");
  });
});

// =========================================================================
// SECTION 3: Plain Language Verification (No Crypto Jargon in Observer Paths)
// =========================================================================
describe("Challenger 2 — Stress Test: Prohibited Cryptographic Jargon Scan", () => {
  const workbenchSrc = fs.readFileSync(WORKBENCH_PATH, "utf-8");

  // Extract Workspace 1 (activeTab === "capture")
  const captureStart = workbenchSrc.indexOf('{activeTab === "capture"');
  assert.ok(captureStart > 0, "Workspace 1 (capture) must exist in ZeroEyeWorkbench.tsx");
  const captureEnd = workbenchSrc.indexOf('{/* WORKSPACE 2: SITUATION ROOM LEDGER');
  assert.ok(captureEnd > captureStart, "Workspace 2 boundary must exist");
  const captureSection = workbenchSrc.slice(captureStart, captureEnd);

  // Strip JSX comments {/* ... */} and regular comments // ... and /* ... */
  const cleanCaptureSection = captureSection
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*/g, "");

  // Strip collapsed <details> sections from capture tab
  const captureWithoutDetails = cleanCaptureSection.replace(/<details[\s\S]*?<\/details>/gi, "");

  const prohibitedTerms = [
    { name: "Circom", regex: /\bCircom\b/i },
    { name: "Groth16", regex: /\bGroth16\b/i },
    { name: "Poseidon Nullifier", regex: /\bPoseidon\s+Nullifier\b/i },
    { name: "Merkle Leaf", regex: /\bMerkle\s+Leaf\b/i },
    { name: "Pre-Redaction Tensor", regex: /\b(Pre-Redaction\s+)?Tensor(\s+SHA-256)?\b/i },
    { name: "Scientific Notation 10^6", regex: /(×10⁶|10\^6|10⁶)/ },
    { name: "Witness Token", regex: /\bWitness\s+Token\b/i },
  ];

  for (const term of prohibitedTerms) {
    test(`JARGON.01: Observer capture UI contains no '${term.name}' outside collapsible receipts`, () => {
      const match = captureWithoutDetails.match(term.regex);
      assert.equal(
        match,
        null,
        `Found prohibited cryptographic jargon '${term.name}' in primary observer path: "${match?.[0]}"`
      );
    });
  }

  test("JARGON.02: Forensic technical receipt is collapsed by default (<details> has no open attribute)", () => {
    const detailsMatch = captureSection.match(/<details([^>]*)>/i);
    assert.ok(detailsMatch, "Technical cryptographic receipt <details> section must exist");
    assert.ok(
      !detailsMatch[1].includes("open"),
      "<details> section for technical receipts must NOT be open by default"
    );
  });

  test("JARGON.03: Zero simulated optical presets exist in the capture flow", () => {
    assert.ok(!workbenchSrc.includes("opticalPreset"), "opticalPreset state variable must not exist");
    assert.ok(!workbenchSrc.includes("OpticalScenePreset"), "OpticalScenePreset type must not exist");
    assert.ok(!captureSection.includes("Form EC8A (Collation Sheet)"), "Preset button for EC8A must not exist");
    assert.ok(!captureSection.includes("BVAS Unit (Enrollment Screen)"), "Preset button for BVAS must not exist");
    assert.ok(!captureSection.includes("Ballot Seal (TAMPER EVIDENT)"), "Preset button for Ballot Seal must not exist");
  });

  test("JARGON.04: Initial state contains no synthetic redaction masks or dummy tokens", () => {
    assert.ok(
      workbenchSrc.includes("const [redactionBoxes, setRedactionBoxes] = useState<RedactionBox[]>([]);"),
      "redactionBoxes initial state must be empty array []"
    );
    assert.ok(
      workbenchSrc.includes("const [witnessToken, setWitnessToken] = useState<string>(\"\")"),
      "witnessToken initial state must be empty string \"\""
    );
  });
});

// =========================================================================
// SECTION 4: Hardware GNSS Geofence Oracle & Binding Verification
// =========================================================================
describe("Challenger 2 — Stress Test: Hardware GNSS Polling Unit Binding", () => {
  const puSrc = fs.readFileSync(POLLING_UNITS_PATH, "utf-8");

  // Extract checkHardwareGpsBinding function and calculateGpsDistanceMeters
  function loadGpsFunctions() {
    const fnStartIndex = puSrc.indexOf("export function calculateGpsDistanceMeters");
    const fnEndIndex = puSrc.indexOf("/**", fnStartIndex);
    const code = puSrc
      .slice(fnStartIndex, fnEndIndex)
      .replace(/export\s+function/g, "function")
      .replace(/:\s*PollingUnit/g, "")
      .replace(/:\s*number/g, "")
      .replace(/:\s*\{[\s\S]*?\}/g, "");

    const sandbox = { Math };
    vm.createContext(sandbox);
    vm.runInContext(code, sandbox);
    return sandbox;
  }

  test("GNSS.01: checkHardwareGpsBinding accurately verifies genuine coordinates vs 150m boundary", () => {
    const { checkHardwareGpsBinding, calculateGpsDistanceMeters } = loadGpsFunctions();
    assert.equal(typeof checkHardwareGpsBinding, "function", "checkHardwareGpsBinding must be a function");
    assert.equal(typeof calculateGpsDistanceMeters, "function", "calculateGpsDistanceMeters must be a function");

    // PU 024 Alausa, Ikeja (lat: 6.59575, lon: 3.34175, latMinScaled: 6595000, latMaxScaled: 6596500)
    const testPu = {
      id: "pu-lag-024",
      centerLat: 6.59575,
      centerLon: 3.34175,
      latMinScaled: 6595000,
      latMaxScaled: 6596500,
      lonMinScaled: 3341000,
      lonMaxScaled: 3342500,
    };

    // 1. Center fix inside
    const insideRes = checkHardwareGpsBinding(6.59575, 3.34175, testPu);
    assert.equal(insideRes.isInside, true, "Center coordinates must be inside boundary");
    assert.equal(insideRes.distanceMeters, 0, "Center distance should be 0m");

    // 2. Fix 5km away in Lagos Island
    const outsideRes = checkHardwareGpsBinding(6.4531, 3.3958, testPu);
    assert.equal(outsideRes.isInside, false, "Coordinates >5km away must be outside boundary");
    assert.ok(outsideRes.distanceMeters > 5000, "Distance should be >5000m");

    // 3. Coordinate right at edge
    const edgeLat = 6.595000;
    const edgeLon = 3.341000;
    const edgeRes = checkHardwareGpsBinding(edgeLat, edgeLon, testPu);
    assert.equal(edgeRes.isInside, true, "Edge boundary coordinate must be inside");

    // 4. Coordinate just outside edge
    const justOutsideLat = 6.594999;
    const justOutsideLon = 3.341000;
    const justOutsideRes = checkHardwareGpsBinding(justOutsideLat, justOutsideLon, testPu);
    assert.equal(justOutsideRes.isInside, false, "Coordinate below latMinScaled must be outside");
  });

  test("GNSS.02: Dynamic always-passing GPS polling unit generation is removed from live capture", () => {
    // Check that ZeroEyeWorkbench does not use synthetic always-passing polling units
    assert.ok(!workbenchSrcIncludes("createPollingUnitFromHardwareGps"), "createPollingUnitFromHardwareGps must not be called");
    assert.ok(!workbenchSrcIncludes('id: "pu-live-gps"'), "pu-live-gps synthetic PU option must not exist in dropdown");
  });
});

function workbenchSrcIncludes(str) {
  const src = fs.readFileSync(WORKBENCH_PATH, "utf-8");
  return src.includes(str);
}

// =========================================================================
// SECTION 5: Touch Targets and Mobile Layout Integrity
// =========================================================================
describe("Challenger 2 — Stress Test: Interactive Touch Targets & Viewport Invariants", () => {
  const workbenchSrc = fs.readFileSync(WORKBENCH_PATH, "utf-8");

  test("LAYOUT.01: All buttons, selects, and text inputs enforce >= 44px minimum target size", () => {
    const sub44Regex = /<(?:button|select|input)[^>]*\bmin-h-(?:8|9|10)\b[^>]*>/gi;
    const matches = workbenchSrc.match(sub44Regex);
    assert.equal(
      matches,
      null,
      `Found interactive elements with sub-44px touch targets: ${JSON.stringify(matches)}`
    );
  });

  test("LAYOUT.02: SMS Base64 container enforces break-all to prevent horizontal blowout", () => {
    assert.ok(
      workbenchSrc.includes("break-all"),
      "ZeroEyeWorkbench must use break-all for SMS string presentation"
    );
  });
});
