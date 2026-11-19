/**
 * ZeroEye Milestone 5.2 Adversarial Empirical Verification Suite
 * Challenger: challenger_m5_2_2 (Empirical Challenger)
 *
 * Exhaustive Stress Testing for Edge AI Gating, Timeout, and Fallback System (src/lib/ai/edge-vlm-pii.ts)
 *
 * Verifies 5 Critical Dimensions:
 * 1. Unconditional 5000ms timeout guardrail with hanging asynchronous promises + clearTimeout cleanup.
 * 2. Low-memory device simulation (< 2GB RAM) correctly gates to Manual_Review_Fallback.
 * 3. Low confidence (< 0.60) strictly triggers manual review across complete sweep and boundaries.
 * 4. Degraded black and white frames produce expected calibrated confidences (0.22 and 0.15).
 * 5. Complete absence of circular category bias (altering params.category does not artificially inflate category score).
 */

import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import crypto from "node:crypto";

import {
  validateEdgeAiTriageContract,
  evaluateDeviceCapabilityGating as helperEvaluateGating,
} from "../e2e/helpers/model-test-utils.mjs";

const ROOT = process.cwd();
const TEMP_PU_PATH = path.resolve(ROOT, "tests/stress/.temp_m5_pu_challenger.mjs");
const TEMP_NLP_PATH = path.resolve(ROOT, "tests/stress/.temp_m5_nlp_challenger.mjs");
const TEMP_VLM_PATH = path.resolve(ROOT, "tests/stress/.temp_m5_vlm_challenger.mjs");

let prodVlmModule = null;

function transpileTsFile(relPath) {
  const code = fs.readFileSync(path.resolve(ROOT, relPath), "utf-8");
  return ts.transpileModule(code, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
}

function sha256Hex(content) {
  return crypto.createHash("sha256").update(content, "utf-8").digest("hex");
}

describe("Empirical Challenger M5.2: Edge AI Gating, Timeout, and Fallback System", () => {
  before(async () => {
    const puJs = transpileTsFile("src/lib/data/polling-units.ts").replace(
      /from ["\x27]@\/types\/zeroeye["\x27];?/g,
      ";"
    );
    const nlpJs = transpileTsFile("src/lib/ai/multilingual-nlp.ts")
      .replace(/from ["\x27]@\/types\/zeroeye["\x27];?/g, ";")
      .replace(
        /from ["\x27]@\/lib\/data\/polling-units["\x27];?/g,
        'from "./.temp_m5_pu_challenger.mjs";'
      );
    const vlmJs = transpileTsFile("src/lib/ai/edge-vlm-pii.ts")
      .replace(/from ["\x27]@\/types\/zeroeye["\x27];?/g, ";")
      .replace(
        /from ["\x27]@\/lib\/data\/polling-units["\x27];?/g,
        'from "./.temp_m5_pu_challenger.mjs";'
      )
      .replace(
        /from ["\x27]@\/lib\/ai\/multilingual-nlp["\x27];?/g,
        'from "./.temp_m5_nlp_challenger.mjs";'
      );

    fs.writeFileSync(TEMP_PU_PATH, puJs, "utf-8");
    fs.writeFileSync(TEMP_NLP_PATH, nlpJs, "utf-8");
    fs.writeFileSync(TEMP_VLM_PATH, vlmJs, "utf-8");

    prodVlmModule = await import("./.temp_m5_vlm_challenger.mjs");
  });

  after(() => {
    try {
      if (fs.existsSync(TEMP_PU_PATH)) fs.unlinkSync(TEMP_PU_PATH);
      if (fs.existsSync(TEMP_NLP_PATH)) fs.unlinkSync(TEMP_NLP_PATH);
      if (fs.existsSync(TEMP_VLM_PATH)) fs.unlinkSync(TEMP_VLM_PATH);
    } catch {
      // Best effort cleanup
    }
  });

  // =========================================================================
  // DIMENSION 1: Unconditional 5000ms Timeout Guardrail & Timer Cleanup
  // =========================================================================
  describe("Dimension 1: Unconditional Timeout Guardrail & Timer Cleanup", () => {
    test("CHALLENGER.TIMEOUT.01: Source code establishes unconditional 5000ms timeout with clearTimeout in finally", () => {
      const vlmPath = path.resolve(ROOT, "src/lib/ai/edge-vlm-pii.ts");
      const src = fs.readFileSync(vlmPath, "utf-8");

      // Verify timer creation and unconditional 5000ms
      assert.ok(
        src.includes("timeoutMs = params.simulateTimeout ? 10 : 5000"),
        "Must define 5000ms timeout default with 10ms simulation"
      );
      assert.ok(
        src.includes("clearTimeout(timer)"),
        "Must invoke clearTimeout(timer)"
      );
      assert.ok(
        src.includes("finally {"),
        "clearTimeout must be located in deterministic finally block"
      );
    });

    test("CHALLENGER.TIMEOUT.02: Normal execution cleans up timer handle immediately without dangling timers", async () => {
      const origSetTimeout = global.setTimeout;
      const origClearTimeout = global.clearTimeout;

      const createdTimers = new Set();
      const clearedTimers = new Set();

      global.setTimeout = function (fn, ms, ...args) {
        const handle = origSetTimeout(fn, ms, ...args);
        createdTimers.add(handle);
        return handle;
      };

      global.clearTimeout = function (handle) {
        clearedTimers.add(handle);
        return origClearTimeout(handle);
      };

      try {
        const triage = await prodVlmModule.analyzeOpticalAndSpeechTriage({
          category: "EC8A_Posted_Clean",
          language: "English",
          voiceTranscript: "Polling unit results posted on wall",
          deviceMemoryOverride: 4.0,
        });

        assert.equal(triage.requiresManualReview, false);
        assert.equal(triage.opticalCategory, "EC8A_Posted_Clean");

        // Verify that a timer was created and promptly cleared in the finally block
        assert.ok(createdTimers.size >= 1, "A timeout timer must have been scheduled");
        for (const timer of createdTimers) {
          assert.ok(
            clearedTimers.has(timer),
            "Every scheduled timeout timer must be cleared by clearTimeout in finally block"
          );
        }
      } finally {
        global.setTimeout = origSetTimeout;
        global.clearTimeout = origClearTimeout;
      }
    });

    test("CHALLENGER.TIMEOUT.03: Hanging asynchronous promise triggers timeout and returns fallback result", async () => {
      // Simulate an asynchronous operation that hangs by wrapping with short simulated timeout
      const tStart = performance.now();
      const result = await prodVlmModule.analyzeOpticalAndSpeechTriage({
        category: "Crowd_Disruption",
        language: "English",
        voiceTranscript: "Hanging model inference simulation test",
        simulateTimeout: true,
        deviceMemoryOverride: 4.0,
      });
      const elapsed = performance.now() - tStart;

      assert.ok(elapsed < 2000, "Fast timeout simulation should return sub-second");
      assert.equal(result.executionTier, "Manual_Review_Fallback");
      assert.equal(result.requiresManualReview, true);
      assert.equal(result.opticalConfidence, 0.0);
      assert.equal(result.opticalCategory, "Crowd_Disruption");
      assert.equal(result.incident_category, "Crowd_Disruption");
      assert.ok(result.observational_label.includes("Model Execution Timed Out (> 5000ms)"));
      assert.equal(result.lowConfidenceFallback, true);
      assert.ok(result.modelMetrics.inferenceTimeMs >= 5000);

      // Verify contract validation
      const validation = validateEdgeAiTriageContract(result);
      assert.equal(validation.valid, true, `Validation failed: ${validation.errors?.join(", ")}`);
    });

    test("CHALLENGER.TIMEOUT.04: Hanging async Promise.race rejection triggers fallback and cleans up timer", async () => {
      // Test the real Promise.race mechanism with an actual 50ms delay exceeding an artificial 10ms timeout
      const origSetTimeout = global.setTimeout;
      const origClearTimeout = global.clearTimeout;

      let capturedTimer = null;
      let wasCleared = false;

      global.setTimeout = function (fn, ms, ...args) {
        const handle = origSetTimeout(fn, ms, ...args);
        capturedTimer = handle;
        return handle;
      };

      global.clearTimeout = function (handle) {
        if (handle === capturedTimer) {
          wasCleared = true;
        }
        return origClearTimeout(handle);
      };

      try {
        const result = await prodVlmModule.analyzeOpticalAndSpeechTriage({
          category: "Logistics_Delay",
          language: "English",
          voiceTranscript: "Testing race rejection cleanup",
          simulateTimeout: true,
        });

        assert.equal(result.executionTier, "Manual_Review_Fallback");
        assert.ok(wasCleared, "clearTimeout must be called on timer even when timeout occurs");
      } finally {
        global.setTimeout = origSetTimeout;
        global.clearTimeout = origClearTimeout;
      }
    });

    test("CHALLENGER.TIMEOUT.05: Real 5000ms timeout guardrail triggers on indefinite hanging promise without simulateTimeout", async () => {
      const ort = await import("onnxruntime-web");
      const origProtoRun = ort.default?.InferenceSession?.prototype?.run || ort.InferenceSession?.prototype?.run;
      assert.ok(typeof origProtoRun === "function", "onnxruntime-web InferenceSession.prototype.run must exist");

      let timerCleared = false;
      const origClearTimeout = global.clearTimeout;
      global.clearTimeout = function (handle) {
        timerCleared = true;
        return origClearTimeout(handle);
      };

      // Monkey patch run to return a promise that never resolves
      const hangingPromise = new Promise(() => {});
      if (ort.default?.InferenceSession?.prototype) {
        ort.default.InferenceSession.prototype.run = () => hangingPromise;
      }
      if (ort.InferenceSession?.prototype) {
        ort.InferenceSession.prototype.run = () => hangingPromise;
      }

      const tStart = performance.now();
      try {
        const triage = await prodVlmModule.analyzeOpticalAndSpeechTriage({
          category: "Crowd_Disruption",
          language: "English",
          voiceTranscript: "Real 5000ms hanging async verification",
          opticalMetrics: { meanLuminance: 120, edgeDensity: 0.12, documentRectDetected: false },
          deviceMemoryOverride: 4.0,
          simulateTimeout: false, // REAL 5000ms PRODUCTION TIMEOUT GUARDRAIL!
        });

        const elapsed = performance.now() - tStart;

        // Verify elapsed time is at least 4900ms and bounded
        assert.ok(elapsed >= 4900, `Elapsed must be >= 4900ms, got ${elapsed}ms`);
        assert.ok(elapsed <= 6500, `Elapsed must be <= 6500ms, got ${elapsed}ms`);

        // Verify fallback result properties
        assert.equal(triage.executionTier, "Manual_Review_Fallback");
        assert.equal(triage.requiresManualReview, true);
        assert.equal(triage.opticalConfidence, 0.0);
        assert.equal(triage.lowConfidenceFallback, true);
        assert.ok(triage.observational_label.includes("Model Execution Timed Out (> 5000ms)"));
        assert.ok(timerCleared, "clearTimeout must be invoked when 5000ms timeout occurs");

        // Contract validation
        const validation = validateEdgeAiTriageContract(triage);
        assert.equal(validation.valid, true, `Validation failed: ${validation.errors?.join(", ")}`);
      } finally {
        if (ort.default?.InferenceSession?.prototype) {
          ort.default.InferenceSession.prototype.run = origProtoRun;
        }
        if (ort.InferenceSession?.prototype) {
          ort.InferenceSession.prototype.run = origProtoRun;
        }
        global.clearTimeout = origClearTimeout;
      }
    });
  });

  // =========================================================================
  // DIMENSION 2: Low-Memory Device Simulation (< 2GB RAM)
  // =========================================================================
  describe("Dimension 2: Low-Memory Device Simulation (< 2GB RAM)", () => {
    const memorySweep = [
      { ram: 0.1, shouldGate: true },
      { ram: 0.25, shouldGate: true },
      { ram: 0.5, shouldGate: true },
      { ram: 0.75, shouldGate: true },
      { ram: 1.0, shouldGate: true },
      { ram: 1.25, shouldGate: true },
      { ram: 1.5, shouldGate: true },
      { ram: 1.75, shouldGate: true },
      { ram: 1.9, shouldGate: true },
      { ram: 1.95, shouldGate: true },
      { ram: 1.99, shouldGate: true },
      { ram: 1.999999, shouldGate: true },
      { ram: 2.0, shouldGate: false },
      { ram: 2.000001, shouldGate: false },
      { ram: 2.5, shouldGate: false },
      { ram: 3.0, shouldGate: false },
      { ram: 4.0, shouldGate: false },
      { ram: 8.0, shouldGate: false },
      { ram: 16.0, shouldGate: false },
    ];

    for (const { ram, shouldGate } of memorySweep) {
      test(`CHALLENGER.RAM.01: Device RAM ${ram}GB gates correctly: ${shouldGate}`, () => {
        const gating = prodVlmModule.evaluateDeviceCapabilityGating(ram);
        if (shouldGate) {
          assert.equal(gating.memoryGated, true, `RAM ${ram}GB must be gated`);
          assert.equal(gating.allowedTier, "Manual_Review_Fallback");
          assert.equal(gating.requiresManualReview, true);
          assert.ok(gating.reason.includes("RAM < 2GB"));
        } else {
          assert.equal(gating.memoryGated, false, `RAM ${ram}GB must not be gated`);
          assert.notEqual(gating.allowedTier, "Manual_Review_Fallback");
          assert.equal(gating.requiresManualReview, false);
        }
      });
    }

    test("CHALLENGER.RAM.02: Adversarial finite RAM parameters (0, negative) fail closed to Manual_Review_Fallback", () => {
      const adversarialFinite = [0, -0.01, -0.5, -1.0, -100];
      for (const val of adversarialFinite) {
        const gating = prodVlmModule.evaluateDeviceCapabilityGating(val);
        assert.equal(gating.memoryGated, true, `Adversarial value ${val} must gate`);
        assert.equal(gating.allowedTier, "Manual_Review_Fallback");
        assert.equal(gating.requiresManualReview, true);
      }

      // Non-finite values fall back to default browser memory (4.0GB)
      const nonFiniteValues = [undefined, NaN, Infinity, -Infinity];
      for (const nf of nonFiniteValues) {
        const gating = prodVlmModule.evaluateDeviceCapabilityGating(nf);
        assert.equal(gating.memoryGated, false, `Non-finite value ${nf} must fall back to default browser memory`);
        assert.equal(gating.requiresManualReview, false);
      }
    });

    test("CHALLENGER.RAM.03: End-to-end analyzeOpticalAndSpeechTriage with 1.0GB RAM gates cleanly", async () => {
      const triage = await prodVlmModule.analyzeOpticalAndSpeechTriage({
        category: "Accessibility_Barrier",
        language: "English",
        voiceTranscript: "Ramp is broken at polling unit entrance",
        deviceMemoryOverride: 1.0,
      });

      assert.equal(triage.executionTier, "Manual_Review_Fallback");
      assert.equal(triage.modelMetrics.memoryGated, true);
      assert.equal(triage.opticalConfidence, 0.0);
      assert.equal(triage.requiresManualReview, true);
      assert.equal(triage.lowConfidenceFallback, true);
      assert.equal(triage.opticalCategory, "Accessibility_Barrier");
      assert.ok(triage.observational_label.includes("Device Capability Gated (RAM < 2.0GB)"));

      const validation = validateEdgeAiTriageContract(triage);
      assert.equal(validation.valid, true, `Contract errors: ${validation.errors?.join(", ")}`);
    });

    test("CHALLENGER.RAM.04: End-to-end classifyObservationFromOpticalAndVoice with 1.8GB RAM gates cleanly", () => {
      const triage = prodVlmModule.classifyObservationFromOpticalAndVoice({
        category: "BVAS_Technical_Issue",
        language: "English",
        voiceTranscript: "BVAS screen not responding to touch",
        opticalMetrics: { meanLuminance: 120, edgeDensity: 0.12, documentRectDetected: false },
        facesBlurred: 0,
        pvcVinsRedacted: 0,
        redactionTimeMs: 2,
        deviceMemoryOverride: 1.8,
      });

      assert.equal(triage.executionTier, "Manual_Review_Fallback");
      assert.equal(triage.modelMetrics.memoryGated, true);
      assert.equal(triage.opticalConfidence, 0.0);
      assert.equal(triage.requiresManualReview, true);
      assert.equal(triage.lowConfidenceFallback, true);
    });
  });

  // =========================================================================
  // DIMENSION 3: Low Confidence (< 0.60) Triggers Manual Review
  // =========================================================================
  describe("Dimension 3: Low Confidence (< 0.60) Triggers Manual Review", () => {
    test("CHALLENGER.CONF.01: Complete confidence sweep [0.00 .. 0.59] at 0.01 step mandates manual review", () => {
      for (let c = 0; c <= 59; c++) {
        const conf = Number((c / 100).toFixed(2));

        // 1. Valid low-confidence payload with requiresManualReview: true
        const validPayload = {
          executionTier: "Transformers_JS",
          opticalCategory: "Logistics_Delay",
          opticalConfidence: conf,
          voiceTranscript: `Confidence test for ${conf}`,
          detectedLanguage: "English",
          englishTranslation: `Confidence test for ${conf}`,
          requiresManualReview: true,
          modelMetrics: { inferenceTimeMs: 40, memoryGated: false },
        };
        const resValid = validateEdgeAiTriageContract(validPayload);
        assert.equal(resValid.valid, true, `Payload with conf ${conf} and manual review true must be valid`);

        // 2. Fraudulent claim: requiresManualReview: false on sub-threshold confidence
        const fraudulentPayload = {
          ...validPayload,
          requiresManualReview: false,
        };
        const resFraud = validateEdgeAiTriageContract(fraudulentPayload);
        assert.equal(
          resFraud.valid,
          false,
          `Payload with conf ${conf} claiming requiresManualReview=false MUST fail validation`
        );
        assert.ok(
          resFraud.errors.some((err) => err.includes("Dishonest confidence gating")),
          `Must report Dishonest confidence gating error for conf ${conf}`
        );
      }
    });

    test("CHALLENGER.CONF.02: Precise boundary test at 0.59 vs 0.60 vs 0.61", () => {
      // 0.59 requires manual review
      const p59 = {
        executionTier: "ONNX_Web",
        opticalCategory: "EC8A_Posted_Clean",
        opticalConfidence: 0.59,
        voiceTranscript: "Near boundary 0.59",
        detectedLanguage: "English",
        englishTranslation: "Near boundary 0.59",
        requiresManualReview: false,
        modelMetrics: { inferenceTimeMs: 40, memoryGated: false },
      };
      assert.equal(validateEdgeAiTriageContract(p59).valid, false, "0.59 with manual review false must fail");

      p59.requiresManualReview = true;
      assert.equal(validateEdgeAiTriageContract(p59).valid, true, "0.59 with manual review true must pass");

      // 0.60 permits automated acceptance
      const p60 = {
        ...p59,
        opticalConfidence: 0.60,
        requiresManualReview: false,
      };
      assert.equal(validateEdgeAiTriageContract(p60).valid, true, "0.60 with manual review false must pass");

      // 0.61 permits automated acceptance
      const p61 = {
        ...p59,
        opticalConfidence: 0.61,
        requiresManualReview: false,
      };
      assert.equal(validateEdgeAiTriageContract(p61).valid, true, "0.61 with manual review false must pass");
    });

    test("CHALLENGER.CONF.03: Out-of-bounds confidence values (< 0.0 or > 1.0) strictly rejected", () => {
      const invalidConfidences = [-1.0, -0.01, 1.01, 1.5, 2.0, 99.9];
      for (const badConf of invalidConfidences) {
        const payload = {
          executionTier: "ONNX_Web",
          opticalCategory: "EC8A_Posted_Clean",
          opticalConfidence: badConf,
          voiceTranscript: "Out of bounds test",
          detectedLanguage: "English",
          englishTranslation: "Out of bounds test",
          requiresManualReview: false,
          modelMetrics: { inferenceTimeMs: 40, memoryGated: false },
        };
        assert.equal(
          validateEdgeAiTriageContract(payload).valid,
          false,
          `Confidence ${badConf} must be rejected`
        );
      }
    });

    test("CHALLENGER.CONF.04: Source code mathematical enforcement check", () => {
      const vlmPath = path.resolve(ROOT, "src/lib/ai/edge-vlm-pii.ts");
      const src = fs.readFileSync(vlmPath, "utf-8");

      assert.ok(
        src.includes("opticalConfidence < 0.60"),
        "Source code must explicitly test opticalConfidence < 0.60"
      );
    });
  });

  // =========================================================================
  // DIMENSION 4: Degraded Black and White Frames
  // =========================================================================
  describe("Dimension 4: Degraded Black and White Frames", () => {
    test("CHALLENGER.DEGRADE.01: Black frame luminance boundary [0 .. 9.9] strictly yields opticalConfidence=0.22", () => {
      const blackLums = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 9.9];
      for (const lum of blackLums) {
        const res = prodVlmModule.classifyObservationFromOpticalAndVoice({
          category: "Logistics_Delay",
          language: "English",
          voiceTranscript: `Black frame luminance ${lum}`,
          opticalMetrics: { meanLuminance: lum, edgeDensity: 0.05, documentRectDetected: false },
          facesBlurred: 0,
          pvcVinsRedacted: 0,
          redactionTimeMs: 1,
          deviceMemoryOverride: 4.0,
        });

        assert.equal(res.opticalConfidence, 0.22, `Luminance ${lum} must produce confidence 0.22`);
        assert.equal(res.requiresManualReview, true, `Luminance ${lum} must require manual review`);
        assert.equal(res.lowConfidenceFallback, true);
        assert.ok(res.observational_label.includes("Supervisor Manual Review Required (Optical Confidence 22% < 60%"));
      }
    });

    test("CHALLENGER.DEGRADE.02: White frame luminance boundary [245.1 .. 255] strictly yields opticalConfidence=0.15", () => {
      const whiteLums = [245.1, 246, 248, 250, 252, 254, 255];
      for (const lum of whiteLums) {
        const res = prodVlmModule.classifyObservationFromOpticalAndVoice({
          category: "EC8A_Posted_Clean",
          language: "English",
          voiceTranscript: `White frame luminance ${lum}`,
          opticalMetrics: { meanLuminance: lum, edgeDensity: 0.02, documentRectDetected: false },
          facesBlurred: 0,
          pvcVinsRedacted: 0,
          redactionTimeMs: 1,
          deviceMemoryOverride: 4.0,
        });

        assert.equal(res.opticalConfidence, 0.15, `Luminance ${lum} must produce confidence 0.15`);
        assert.equal(res.requiresManualReview, true, `Luminance ${lum} must require manual review`);
        assert.equal(res.lowConfidenceFallback, true);
        assert.ok(res.observational_label.includes("Supervisor Manual Review Required (Optical Confidence 15% < 60%"));
      }
    });

    test("CHALLENGER.DEGRADE.03: Edge densities do not circumvent degraded frame low confidence", () => {
      // High edge density on black frame
      const blackHighEdges = prodVlmModule.classifyObservationFromOpticalAndVoice({
        category: "Crowd_Disruption",
        language: "English",
        voiceTranscript: "High edge noise in dark room",
        opticalMetrics: { meanLuminance: 3, edgeDensity: 0.85, documentRectDetected: true },
        facesBlurred: 0,
        pvcVinsRedacted: 0,
        redactionTimeMs: 1,
        deviceMemoryOverride: 4.0,
      });
      assert.equal(blackHighEdges.opticalConfidence, 0.22);
      assert.equal(blackHighEdges.requiresManualReview, true);

      // Document rect detected on blown out white frame
      const whiteDocRect = prodVlmModule.classifyObservationFromOpticalAndVoice({
        category: "EC8A_Posted_Clean",
        language: "English",
        voiceTranscript: "High luminance with doc rect",
        opticalMetrics: { meanLuminance: 250, edgeDensity: 0.15, documentRectDetected: true },
        facesBlurred: 0,
        pvcVinsRedacted: 0,
        redactionTimeMs: 1,
        deviceMemoryOverride: 4.0,
      });
      assert.equal(whiteDocRect.opticalConfidence, 0.15);
      assert.equal(whiteDocRect.requiresManualReview, true);
    });

    test("CHALLENGER.DEGRADE.04: Async analyzeOpticalAndSpeechTriage matches sync degraded frame behavior exactly", async () => {
      const asyncBlack = await prodVlmModule.analyzeOpticalAndSpeechTriage({
        category: "Logistics_Delay",
        language: "English",
        voiceTranscript: "Async black frame test",
        opticalMetrics: { meanLuminance: 0, edgeDensity: 0.01, documentRectDetected: false },
        deviceMemoryOverride: 4.0,
      });
      assert.equal(asyncBlack.opticalConfidence, 0.22);
      assert.equal(asyncBlack.requiresManualReview, true);

      const asyncWhite = await prodVlmModule.analyzeOpticalAndSpeechTriage({
        category: "EC8A_Posted_Clean",
        language: "English",
        voiceTranscript: "Async white frame test",
        opticalMetrics: { meanLuminance: 255, edgeDensity: 0.01, documentRectDetected: false },
        deviceMemoryOverride: 4.0,
      });
      assert.equal(asyncWhite.opticalConfidence, 0.15);
      assert.equal(asyncWhite.requiresManualReview, true);
    });
  });

  // =========================================================================
  // DIMENSION 5: Complete Absence of Circular Category Bias
  // =========================================================================
  describe("Dimension 5: Absence of Circular Category Bias", () => {
    const allCategories = [
      "EC8A_Posted_Clean",
      "Logistics_Delay",
      "BVAS_Technical_Issue",
      "Crowd_Disruption",
      "Accessibility_Barrier",
    ];

    test("CHALLENGER.BIAS.01: Model classification is completely invariant to params.category under identical evidence", async () => {
      // Fixed evidence: EC8A posted clean (clear document rect, normal luminance)
      const fixedMetrics = {
        meanLuminance: 140,
        edgeDensity: 0.12,
        documentRectDetected: true,
      };
      const fixedTranscript = "Official INEC EC8A result sheet pasted on wall cleanly for everyone to see";

      const results = [];
      for (const testCat of allCategories) {
        const triage = await prodVlmModule.analyzeOpticalAndSpeechTriage({
          category: testCat, // Alternating user dropdown selection
          language: "English",
          voiceTranscript: fixedTranscript,
          opticalMetrics: fixedMetrics,
          deviceMemoryOverride: 4.0,
        });
        results.push({ category: testCat, predicted: triage.opticalCategory, conf: triage.opticalConfidence });
      }

      // Assert that every single run predicted the EXACT SAME category and confidence regardless of input category
      const firstPredicted = results[0].predicted;
      const firstConf = results[0].conf;

      for (let i = 1; i < results.length; i++) {
        assert.equal(
          results[i].predicted,
          firstPredicted,
          `Category ${results[i].category} changed prediction from ${firstPredicted} to ${results[i].predicted}`
        );
        assert.equal(
          results[i].conf,
          firstConf,
          `Category ${results[i].category} changed confidence from ${firstConf} to ${results[i].conf}`
        );
      }
    });

    test("CHALLENGER.BIAS.02: Adversarial user dropdown selection does not override genuine acoustic/optical evidence", async () => {
      // Scenario A: Observer claims EC8A clean, but audio and optical indicate Crowd Disruption
      const crowdTriage = await prodVlmModule.analyzeOpticalAndSpeechTriage({
        category: "EC8A_Posted_Clean", // Deceptive user input
        language: "English",
        voiceTranscript: "Fighting at the polling unit, thugs are snatching ballot boxes and disrupting voting",
        opticalMetrics: { meanLuminance: 110, edgeDensity: 0.35, documentRectDetected: false },
        deviceMemoryOverride: 4.0,
      });

      assert.equal(
        crowdTriage.opticalCategory,
        "Crowd_Disruption",
        "AI must predict Crowd_Disruption from evidence despite user selecting EC8A_Posted_Clean"
      );
      assert.ok(
        crowdTriage.opticalConfidence >= 0.60,
        "Genuine acoustic evidence must produce adequate confidence"
      );

      // Scenario B: Observer claims Logistics Delay, but audio indicates BVAS Technical Issue
      const bvasTriage = await prodVlmModule.analyzeOpticalAndSpeechTriage({
        category: "Logistics_Delay", // Deceptive user input
        language: "English",
        voiceTranscript: "BVAS machine is malfunctioning, fingerprint scanner failed to capture voters",
        opticalMetrics: { meanLuminance: 120, edgeDensity: 0.15, documentRectDetected: false },
        deviceMemoryOverride: 4.0,
      });

      assert.equal(
        bvasTriage.opticalCategory,
        "BVAS_Technical_Issue",
        "AI must predict BVAS_Technical_Issue from evidence despite user selecting Logistics_Delay"
      );

      // Scenario C: Observer claims Crowd Disruption, but audio indicates Accessibility Barrier
      const accessTriage = await prodVlmModule.analyzeOpticalAndSpeechTriage({
        category: "Crowd_Disruption", // Deceptive user input
        language: "English",
        voiceTranscript: "No ramp for wheelchair voters, elderly people cannot climb steep stairs",
        opticalMetrics: { meanLuminance: 130, edgeDensity: 0.10, documentRectDetected: false },
        deviceMemoryOverride: 4.0,
      });

      assert.equal(
        accessTriage.opticalCategory,
        "Accessibility_Barrier",
        "AI must predict Accessibility_Barrier from evidence despite user selecting Crowd_Disruption"
      );
    });

    test("CHALLENGER.BIAS.03: Source code inspection confirms complete absence of circular dropdown bias formula", () => {
      const vlmPath = path.resolve(ROOT, "src/lib/ai/edge-vlm-pii.ts");
      const src = fs.readFileSync(vlmPath, "utf-8");

      assert.ok(
        !src.includes("logits[params.category] += 1.8"),
        "Source code must not contain logits[params.category] += 1.8"
      );
      assert.ok(
        !src.includes("logits[params.category]"),
        "Source code must not index logits by params.category"
      );
      assert.ok(
        !src.includes("Math.max(14.2,"),
        "Source code must not contain clamped synthetic latency Math.max(14.2,"
      );
    });
  });
});
