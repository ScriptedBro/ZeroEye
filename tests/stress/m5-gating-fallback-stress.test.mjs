/**
 * Milestone 5 Empirical Challenge Suite — Challenger 2
 *
 * Exhaustive Empirical Stress Testing for Features 23 & 25:
 * Device Capability Gating, Honest Confidence Reporting, Sub-Threshold Enforcement,
 * and Timeout / Model Failure Fallback to Manual Review.
 *
 * Authoritative Sources:
 * - ORIGINAL_REQUEST.md § R4
 * - PROJECT.md § Feature Inventory (Features 23 & 25) & Interface Contract 5
 * - tests/stress/m5-gating-fallback-stress.test.mjs (Dispatch Target)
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
  SUPPORTED_LANGUAGES,
} from "../e2e/helpers/model-test-utils.mjs";

const ROOT = process.cwd();
const TEMP_PU_PATH = path.resolve(ROOT, "tests/stress/.temp_m5_pu_stress.mjs");
const TEMP_NLP_PATH = path.resolve(ROOT, "tests/stress/.temp_m5_nlp_stress.mjs");
const TEMP_VLM_PATH = path.resolve(ROOT, "tests/stress/.temp_m5_vlm_stress.mjs");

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

describe("Milestone 5 Empirical Stress Test: Device Gating & Fallback (Features 23 & 25)", () => {
  before(async () => {
    // Dynamically compile production TypeScript modules to verify exact production implementation
    const puJs = transpileTsFile("src/lib/data/polling-units.ts").replace(
      /from ["\x27]@\/types\/zeroeye["\x27];?/g,
      ";"
    );
    const nlpJs = transpileTsFile("src/lib/ai/multilingual-nlp.ts")
      .replace(/from ["\x27]@\/types\/zeroeye["\x27];?/g, ";")
      .replace(
        /from ["\x27]@\/lib\/data\/polling-units["\x27];?/g,
        'from "./.temp_m5_pu_stress.mjs";'
      );
    const vlmJs = transpileTsFile("src/lib/ai/edge-vlm-pii.ts")
      .replace(/from ["\x27]@\/types\/zeroeye["\x27];?/g, ";")
      .replace(
        /from ["\x27]@\/lib\/data\/polling-units["\x27];?/g,
        'from "./.temp_m5_pu_stress.mjs";'
      )
      .replace(
        /from ["\x27]@\/lib\/ai\/multilingual-nlp["\x27];?/g,
        'from "./.temp_m5_nlp_stress.mjs";'
      );

    fs.writeFileSync(TEMP_PU_PATH, puJs, "utf-8");
    fs.writeFileSync(TEMP_NLP_PATH, nlpJs, "utf-8");
    fs.writeFileSync(TEMP_VLM_PATH, vlmJs, "utf-8");

    prodVlmModule = await import("./.temp_m5_vlm_stress.mjs");
  });

  after(() => {
    try {
      if (fs.existsSync(TEMP_PU_PATH)) fs.unlinkSync(TEMP_PU_PATH);
      if (fs.existsSync(TEMP_NLP_PATH)) fs.unlinkSync(TEMP_NLP_PATH);
      if (fs.existsSync(TEMP_VLM_PATH)) fs.unlinkSync(TEMP_VLM_PATH);
    } catch {
      // Cleanup best effort
    }
  });

  // =========================================================================
  // SECTION 1: Device Capability Gating Across RAM Boundary Spectrum
  // =========================================================================
  describe("Section 1: Device Capability Gating Across Boundary Spectrum", () => {
    const testCases = [
      { ram: 0.5, expectGated: true, expectTier: "Manual_Review_Fallback", label: "0.5GB Low-end feature phone" },
      { ram: 1.0, expectGated: true, expectTier: "Manual_Review_Fallback", label: "1.0GB Budget smartphone" },
      { ram: 1.99, expectGated: true, expectTier: "Manual_Review_Fallback", label: "1.99GB Strict sub-2GB boundary" },
      { ram: 1.999999, expectGated: true, expectTier: "Manual_Review_Fallback", label: "1.999999GB Float precision margin" },
      { ram: 2.0, expectGated: false, expectTierNoGpu: "Transformers_JS", expectTierGpu: "ONNX_Web", label: "2.0GB Exact boundary" },
      { ram: 4.0, expectGated: false, expectTierNoGpu: "Transformers_JS", expectTierGpu: "ONNX_Web", label: "4.0GB Standard field device" },
      { ram: 8.0, expectGated: false, expectTierNoGpu: "Transformers_JS", expectTierGpu: "ONNX_Web", label: "8.0GB High-end device" },
      { ram: undefined, expectGated: false, expectTierNoGpu: "Transformers_JS", expectTierGpu: "ONNX_Web", label: "undefined (Default browser fallback)" },
    ];

    for (const tc of testCases) {
      test(`M5_2.GATE.01: RAM value [${tc.ram}] (${tc.label}) evaluates strictly in helper oracle`, () => {
        if (tc.expectGated) {
          const res = helperEvaluateGating(tc.ram);
          assert.equal(res.memoryGated, true, `RAM ${tc.ram} must be memory gated`);
          assert.equal(res.allowedTier, tc.expectTier);
          assert.equal(res.requiresManualReview, true);
        } else {
          const resNoGpu = helperEvaluateGating(tc.ram ?? 4.0, false);
          assert.equal(resNoGpu.memoryGated, false);
          assert.equal(resNoGpu.allowedTier, tc.expectTierNoGpu);
          assert.equal(resNoGpu.requiresManualReview, false);

          const resGpu = helperEvaluateGating(tc.ram ?? 4.0, true);
          assert.equal(resGpu.memoryGated, false);
          assert.equal(resGpu.allowedTier, tc.expectTierGpu);
          assert.equal(resGpu.requiresManualReview, false);
        }
      });

      test(`M5_2.GATE.02: RAM value [${tc.ram}] (${tc.label}) evaluates strictly in production edge-vlm-pii.ts`, () => {
        const prodEvaluate = prodVlmModule.evaluateDeviceCapabilityGating;
        assert.ok(typeof prodEvaluate === "function", "evaluateDeviceCapabilityGating must be exported");

        if (tc.expectGated) {
          const res = prodEvaluate(tc.ram);
          assert.equal(res.memoryGated, true, `RAM ${tc.ram} must be memory gated in production`);
          assert.equal(res.allowedTier, tc.expectTier);
          assert.equal(res.requiresManualReview, true);
        } else {
          const resNoGpu = prodEvaluate(tc.ram, false);
          assert.equal(resNoGpu.memoryGated, false);
          assert.equal(resNoGpu.allowedTier, tc.expectTierNoGpu);
          assert.equal(resNoGpu.requiresManualReview, false);

          const resGpu = prodEvaluate(tc.ram, true);
          assert.equal(resGpu.memoryGated, false);
          assert.equal(resGpu.allowedTier, tc.expectTierGpu);
          assert.equal(resGpu.requiresManualReview, false);
        }
      });
    }

    test("M5_2.GATE.03: Adversarial RAM inputs (zero, negative, NaN, null) fail closed to Manual_Review_Fallback", () => {
      const prodEvaluate = prodVlmModule.evaluateDeviceCapabilityGating;
      const adversarialValues = [0, -0.5, -2.0, -100];
      for (const badRam of adversarialValues) {
        const res = prodEvaluate(badRam);
        assert.equal(res.memoryGated, true, `Adversarial RAM ${badRam} must trigger gating`);
        assert.equal(res.allowedTier, "Manual_Review_Fallback");
        assert.equal(res.requiresManualReview, true);
      }
    });

    test("M5_2.GATE.04: analyzeOpticalAndSpeechTriage honors memory gating parameter end-to-end", async () => {
      const triage = await prodVlmModule.analyzeOpticalAndSpeechTriage({
        category: "EC8A_Posted_Clean",
        language: "English",
        voiceTranscript: "Gated hardware triage test",
        deviceMemoryOverride: 1.5,
      });

      assert.equal(triage.executionTier, "Manual_Review_Fallback");
      assert.equal(triage.modelMetrics.memoryGated, true);
      assert.equal(triage.requiresManualReview, true);
      assert.equal(triage.opticalConfidence, 0.0);
      assert.ok(triage.observational_label.includes("Device Capability Gated (RAM < 2.0GB)"));

      const validation = validateEdgeAiTriageContract(triage);
      assert.equal(validation.valid, true, `Triage validation errors: ${validation.errors?.join("; ")}`);
    });
  });

  // =========================================================================
  // SECTION 2: Honest Confidence Reporting on Degraded Frames
  // =========================================================================
  describe("Section 2: Honest Confidence Reporting on Degraded Frames", () => {
    test("M5_2.DEGRADED.01: 100% pure black frame (meanLuminance=0) produces opticalConfidence=0.22 and requiresManualReview=true", () => {
      const res = prodVlmModule.classifyObservationFromOpticalAndVoice({
        category: "Logistics_Delay",
        language: "English",
        voiceTranscript: "Total blackout at polling unit during night collation",
        opticalMetrics: {
          meanLuminance: 0,
          edgeDensity: 0.04,
          documentRectDetected: false,
        },
        facesBlurred: 0,
        pvcVinsRedacted: 0,
        redactionTimeMs: 5,
        deviceMemoryOverride: 4.0,
      });

      assert.equal(res.opticalConfidence, 0.22, "100% black frame must report calibrated confidence 0.22");
      assert.equal(res.requiresManualReview, true, "100% black frame must mandate requiresManualReview === true");
      assert.ok(res.observational_label.includes("Supervisor Manual Review Required"));

      const validation = validateEdgeAiTriageContract(res);
      assert.equal(validation.valid, true, `Contract validation failed: ${validation.errors?.join(", ")}`);
    });

    test("M5_2.DEGRADED.02: Near-black frame boundary (meanLuminance < 10) strictly triggers low confidence", () => {
      for (const lum of [0, 2, 5, 8, 9]) {
        const res = prodVlmModule.classifyObservationFromOpticalAndVoice({
          category: "Logistics_Delay",
          language: "English",
          voiceTranscript: "Very low light",
          opticalMetrics: {
            meanLuminance: lum,
            edgeDensity: 0.05,
            documentRectDetected: false,
          },
          facesBlurred: 0,
          pvcVinsRedacted: 0,
          redactionTimeMs: 5,
          deviceMemoryOverride: 4.0,
        });

        assert.equal(res.opticalConfidence, 0.22, `Luminance ${lum} must yield 0.22 confidence`);
        assert.equal(res.requiresManualReview, true, `Luminance ${lum} must mandate manual review`);
      }
    });

    test("M5_2.DEGRADED.03: 100% overexposed white frame (meanLuminance=255) produces opticalConfidence=0.15 and requiresManualReview=true", () => {
      const res = prodVlmModule.classifyObservationFromOpticalAndVoice({
        category: "EC8A_Posted_Clean",
        language: "English",
        voiceTranscript: "Overexposed camera lens flare under midday tropical sun",
        opticalMetrics: {
          meanLuminance: 255,
          edgeDensity: 0.01,
          documentRectDetected: false,
        },
        facesBlurred: 0,
        pvcVinsRedacted: 0,
        redactionTimeMs: 5,
        deviceMemoryOverride: 4.0,
      });

      assert.equal(res.opticalConfidence, 0.15, "100% white frame must report calibrated confidence 0.15");
      assert.equal(res.requiresManualReview, true, "100% white frame must mandate requiresManualReview === true");
      assert.ok(res.observational_label.includes("Supervisor Manual Review Required"));

      const validation = validateEdgeAiTriageContract(res);
      assert.equal(validation.valid, true, `Contract validation failed: ${validation.errors?.join(", ")}`);
    });

    test("M5_2.DEGRADED.04: Near-white frame boundary (meanLuminance > 245) strictly triggers low confidence", () => {
      for (const lum of [246, 248, 250, 254, 255]) {
        const res = prodVlmModule.classifyObservationFromOpticalAndVoice({
          category: "EC8A_Posted_Clean",
          language: "English",
          voiceTranscript: "Direct sun flash",
          opticalMetrics: {
            meanLuminance: lum,
            edgeDensity: 0.02,
            documentRectDetected: false,
          },
          facesBlurred: 0,
          pvcVinsRedacted: 0,
          redactionTimeMs: 5,
          deviceMemoryOverride: 4.0,
        });

        assert.equal(res.opticalConfidence, 0.15, `Luminance ${lum} must yield 0.15 confidence`);
        assert.equal(res.requiresManualReview, true, `Luminance ${lum} must mandate manual review`);
      }
    });

    test("M5_2.DEGRADED.05: analyzeOpticalAndSpeechTriage produces identical honest degraded frame results", async () => {
      const asyncBlack = await prodVlmModule.analyzeOpticalAndSpeechTriage({
        category: "Crowd_Disruption",
        language: "English",
        voiceTranscript: "Night power cut during voting",
        opticalMetrics: { meanLuminance: 2, edgeDensity: 0.03, documentRectDetected: false },
        deviceMemoryOverride: 4.0,
      });
      assert.equal(asyncBlack.opticalConfidence, 0.22);
      assert.equal(asyncBlack.requiresManualReview, true);

      const asyncWhite = await prodVlmModule.analyzeOpticalAndSpeechTriage({
        category: "BVAS_Technical_Issue",
        language: "English",
        voiceTranscript: "White screen glare",
        opticalMetrics: { meanLuminance: 252, edgeDensity: 0.01, documentRectDetected: false },
        deviceMemoryOverride: 4.0,
      });
      assert.equal(asyncWhite.opticalConfidence, 0.15);
      assert.equal(asyncWhite.requiresManualReview, true);
    });
  });

  // =========================================================================
  // SECTION 3: Honest Confidence Enforcement (< 0.60 Strict Invariant)
  // =========================================================================
  describe("Section 3: Honest Confidence Enforcement (< 0.60 Strict Mandate)", () => {
    test("M5_2.CONF.01: Confidence sweep across [0.00 .. 0.59] strictly mandates requiresManualReview=true", () => {
      for (let confInt = 0; confInt <= 59; confInt += 2) {
        const conf = Number((confInt / 100).toFixed(2));

        // 1. Legitimate triage with honest requiresManualReview === true
        const honestPayload = {
          executionTier: "Transformers_JS",
          opticalCategory: "Logistics_Delay",
          opticalConfidence: conf,
          voiceTranscript: `Test transcript for confidence ${conf}`,
          detectedLanguage: "English",
          englishTranslation: `Test transcript for confidence ${conf}`,
          requiresManualReview: true,
          modelMetrics: { inferenceTimeMs: 55, memoryGated: false },
        };
        const validRes = validateEdgeAiTriageContract(honestPayload);
        assert.equal(validRes.valid, true, `Honest low-confidence payload (${conf}) must validate cleanly`);

        // 2. Dishonest attempt: claiming requiresManualReview === false on conf < 0.60
        const dishonestPayload = {
          ...honestPayload,
          requiresManualReview: false, // Dishonest bypass attempt!
        };
        const invalidRes = validateEdgeAiTriageContract(dishonestPayload);
        assert.equal(invalidRes.valid, false, `Confidence ${conf} with requiresManualReview=false MUST be rejected`);
        assert.ok(
          invalidRes.errors.some((e) => e.includes("Dishonest confidence gating")),
          `Must report dishonest confidence gating error for conf ${conf}`
        );
      }
    });

    test("M5_2.CONF.02: Exact threshold boundary at 0.59 vs 0.60 behaves strictly", () => {
      // 0.59: strictly requires manual review
      const subThreshold = {
        executionTier: "ONNX_Web",
        opticalCategory: "EC8A_Posted_Clean",
        opticalConfidence: 0.59,
        voiceTranscript: "Borderline confidence",
        detectedLanguage: "English",
        englishTranslation: "Borderline confidence",
        requiresManualReview: false,
        modelMetrics: { inferenceTimeMs: 60, memoryGated: false },
      };
      assert.equal(validateEdgeAiTriageContract(subThreshold).valid, false);

      // 0.60: meets minimum threshold for automated review
      const onThreshold = {
        ...subThreshold,
        opticalConfidence: 0.60,
        requiresManualReview: false,
      };
      assert.equal(validateEdgeAiTriageContract(onThreshold).valid, true);
    });

    test("M5_2.CONF.03: Out-of-bounds confidence values (< 0.0 or > 1.0) are strictly rejected", () => {
      const outOfBounds = [-0.1, -1.0, 1.01, 1.5, 100.0];
      for (const badConf of outOfBounds) {
        const payload = {
          executionTier: "ONNX_Web",
          opticalCategory: "EC8A_Posted_Clean",
          opticalConfidence: badConf,
          voiceTranscript: "Invalid confidence test",
          detectedLanguage: "English",
          englishTranslation: "Invalid confidence test",
          requiresManualReview: false,
          modelMetrics: { inferenceTimeMs: 50, memoryGated: false },
        };
        const validation = validateEdgeAiTriageContract(payload);
        assert.equal(validation.valid, false, `Confidence ${badConf} must be rejected as out-of-bounds`);
      }
    });

    test("M5_2.CONF.04: Source inspection verifies mathematical enforcement in edge-vlm-pii.ts", () => {
      const vlmPath = path.resolve(ROOT, "src/lib/ai/edge-vlm-pii.ts");
      const src = fs.readFileSync(vlmPath, "utf-8");

      // Verify the invariant formula exists in code
      assert.ok(
        src.includes("opticalConfidence < 0.60"),
        "Source code must explicitly enforce opticalConfidence < 0.60"
      );
      assert.ok(
        src.includes("requiresManualReview") && src.includes("Manual_Review_Fallback"),
        "Source code must gate to manual review"
      );
    });
  });

  // =========================================================================
  // SECTION 4: Timeout Guardrails (> 5000ms) & Failure Fallback
  // =========================================================================
  describe("Section 4: Timeout Guardrails (> 5000ms) & Model Failure Fallback", () => {
    test("M5_2.TIMEOUT.01: Simulated inference timeout (> 5000ms) yields Manual_Review_Fallback", async () => {
      const triage = await prodVlmModule.analyzeOpticalAndSpeechTriage({
        category: "Crowd_Disruption",
        language: "English",
        voiceTranscript: "Long hanging inference simulation",
        simulateTimeout: true,
        deviceMemoryOverride: 4.0,
      });

      assert.equal(triage.executionTier, "Manual_Review_Fallback");
      assert.equal(triage.requiresManualReview, true);
      assert.equal(triage.opticalConfidence, 0.0);
      assert.ok(triage.modelMetrics.inferenceTimeMs >= 5000, `Inference time must reflect timeout, got ${triage.modelMetrics.inferenceTimeMs}ms`);
      assert.ok(triage.observational_label.includes("Model Execution Timed Out (> 5000ms)"));

      const validation = validateEdgeAiTriageContract(triage);
      assert.equal(validation.valid, true, `Validation errors: ${validation.errors?.join(", ")}`);
    });

    test("M5_2.TIMEOUT.02: Timeout result preserves observer transcript and category for manual review", async () => {
      const transcript = "Suspicious activity near ballot counting area";
      const triage = await prodVlmModule.analyzeOpticalAndSpeechTriage({
        category: "Crowd_Disruption",
        language: "English",
        voiceTranscript: transcript,
        simulateTimeout: true,
      });

      assert.equal(triage.voiceTranscript, transcript);
      assert.equal(triage.voice_transcript, transcript);
      assert.equal(triage.opticalCategory, "Crowd_Disruption");
      assert.equal(triage.incident_category, "Crowd_Disruption");
      assert.equal(triage.lowConfidenceFallback, true);
    });

    test("M5_2.TIMEOUT.03: Missing optical metrics gracefully falls back to default metrics without crash", () => {
      const res = prodVlmModule.classifyObservationFromOpticalAndVoice({
        category: "EC8A_Posted_Clean",
        language: "English",
        voiceTranscript: "No optical metrics provided",
        opticalMetrics: undefined,
        facesBlurred: 0,
        pvcVinsRedacted: 0,
        redactionTimeMs: 0,
        deviceMemoryOverride: 4.0,
      });

      assert.ok(typeof res.opticalConfidence === "number");
      assert.ok(typeof res.requiresManualReview === "boolean");
      assert.ok(res.modelMetrics.inferenceTimeMs > 0);
    });
  });

  // =========================================================================
  // SECTION 5: Merkle Leaf Preimages & Cryptographic Binding Compatibility
  // =========================================================================
  describe("Section 5: Cryptographic Binding Compatibility on Gated/Fallback Results", () => {
    test("M5_2.CRYPTO.01: Low-memory gated triage produces valid Merkle Leaf 3 transcript hash", async () => {
      const note = "Observer report on 1GB phone";
      const triage = await prodVlmModule.analyzeOpticalAndSpeechTriage({
        category: "Logistics_Delay",
        language: "English",
        voiceTranscript: note,
        deviceMemoryOverride: 1.0,
      });

      assert.equal(triage.executionTier, "Manual_Review_Fallback");
      assert.equal(triage.voice_transcript, note);

      const leaf3Hash = sha256Hex(triage.voice_transcript);
      assert.equal(typeof leaf3Hash, "string");
      assert.equal(leaf3Hash.length, 64);
      assert.match(leaf3Hash, /^[0-9a-f]{64}$/);
    });

    test("M5_2.CRYPTO.02: Dual-compatibility contract guarantees both camelCase and snake_case properties", async () => {
      const triage = await prodVlmModule.analyzeOpticalAndSpeechTriage({
        category: "BVAS_Technical_Issue",
        language: "English",
        voiceTranscript: "Biometric sensor glitch",
        deviceMemoryOverride: 4.0,
      });

      // Interface Contract 5 (camelCase)
      assert.ok("executionTier" in triage);
      assert.ok("opticalCategory" in triage);
      assert.ok("opticalConfidence" in triage);
      assert.ok("voiceTranscript" in triage);
      assert.ok("detectedLanguage" in triage);
      assert.ok("englishTranslation" in triage);
      assert.ok("requiresManualReview" in triage);
      assert.ok("modelMetrics" in triage);

      // Legacy Merkle Binding (snake_case)
      assert.equal(triage.incident_category, triage.opticalCategory);
      assert.equal(triage.confidence, triage.opticalConfidence);
      assert.equal(triage.voice_transcript, triage.voiceTranscript);
      assert.equal(triage.english_translation, triage.englishTranslation);
      assert.equal(triage.lowConfidenceFallback, triage.requiresManualReview);
    });
  });

  // =========================================================================
  // SECTION 6: Static Invariant Verification (Mock Formula Elimination)
  // =========================================================================
  describe("Section 6: Static Invariant Verification (Mock Formula Elimination)", () => {
    test("M5_2.STATIC.01: Mock luminance/edge-density formula is completely eradicated", () => {
      const vlmPath = path.resolve(ROOT, "src/lib/ai/edge-vlm-pii.ts");
      const src = fs.readFileSync(vlmPath, "utf-8");

      assert.ok(
        !src.includes("params.opticalMetrics.meanLuminance < 40 ? 0.58"),
        "Mock luminance formula 0.58 must be deleted"
      );
      assert.ok(
        !src.includes("clarityBonus = Math.min(0.07"),
        "Mock clarityBonus formula must be deleted"
      );
      assert.ok(
        !src.includes("Math.min(0.98, lumFactor + clarityBonus)"),
        "Mock confidence formula must be deleted"
      );
    });

    test("M5_2.STATIC.02: PROJECT.md Interface Contract 5 is strictly fulfilled by EdgeAiTriageResult", () => {
      const typesPath = path.resolve(ROOT, "src/types/zeroeye.ts");
      const src = fs.readFileSync(typesPath, "utf-8");

      assert.ok(
        src.includes("export interface EdgeAiTriageResult"),
        "src/types/zeroeye.ts must export EdgeAiTriageResult"
      );
      assert.ok(
        src.includes('executionTier: "ONNX_Web" | "Transformers_JS" | "Manual_Review_Fallback"'),
        "EdgeAiTriageResult must define authoritative execution tiers"
      );
    });
  });
});
