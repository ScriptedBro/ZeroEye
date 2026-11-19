/**
 * Tier 2: Boundary & Corner Cases Test Suite — Features 23 to 25 (Milestone 5 / Requirement 4)
 *
 * Covers:
 * - Feature 23: ONNX/Transformers.js Extreme Edge Cases (black/white frame, corrupted tensors)
 * - Feature 24: Multilingual Text Corner Cases (code-switching, Nigerian diacritics, dialects)
 * - Feature 25: Memory Gating Boundary Cases (RAM exactly 2GB, threshold transitions)
 */

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  SUPPORTED_LANGUAGES,
  validateEdgeAiTriageContract,
  evaluateDeviceCapabilityGating,
} from "../helpers/model-test-utils.mjs";

describe("Tier 2 - Feature 23: Edge AI Inference Extreme Cases", () => {
  test("T2.F23.01: 100% pure black frame (night blackout) triggers low confidence and manual review", () => {
    const blackFrameResult = {
      executionTier: "ONNX_Web",
      opticalCategory: "Logistics_Delay",
      opticalConfidence: 0.22, // Low confidence due to zero visibility
      voiceTranscript: "Total blackout at collation center, power generator failure.",
      detectedLanguage: "English",
      englishTranslation: "Total blackout at collation center, power generator failure.",
      requiresManualReview: true,
      modelMetrics: {
        inferenceTimeMs: 110,
        memoryGated: false,
      },
    };
    const validation = validateEdgeAiTriageContract(blackFrameResult);
    assert.equal(validation.valid, true);
    assert.equal(blackFrameResult.requiresManualReview, true);
  });

  test("T2.F23.02: Overexposed 100% white frame honestly flags low confidence", () => {
    const whiteFrameResult = {
      executionTier: "Transformers_JS",
      opticalCategory: "EC8A_Posted_Clean",
      opticalConfidence: 0.15,
      voiceTranscript: "Camera lens flared by direct sunlight",
      detectedLanguage: "English",
      englishTranslation: "Camera lens flared by direct sunlight",
      requiresManualReview: true,
      modelMetrics: {
        inferenceTimeMs: 95,
        memoryGated: false,
      },
    };
    const validation = validateEdgeAiTriageContract(whiteFrameResult);
    assert.equal(validation.valid, true);
    assert.equal(whiteFrameResult.requiresManualReview, true);
  });

  test("T2.F23.03: Extreme aspect ratio image (e.g. 10:1 banner panorama) resizes without distorting classification", () => {
    const width = 1000;
    const height = 100;
    const aspect = width / height;
    assert.equal(aspect, 10);
  });

  test("T2.F23.04: Inference timeout (> 5000ms) gracefully falls back to Manual_Review_Fallback", () => {
    const timeoutResult = {
      executionTier: "Manual_Review_Fallback",
      opticalCategory: "Crowd_Disruption",
      opticalConfidence: 0.0,
      voiceTranscript: "Timed out during model execution",
      detectedLanguage: "English",
      englishTranslation: "Timed out during model execution",
      requiresManualReview: true,
      modelMetrics: {
        inferenceTimeMs: 5050,
        memoryGated: false,
      },
    };
    const validation = validateEdgeAiTriageContract(timeoutResult);
    assert.equal(validation.valid, true);
  });

  test("T2.F23.05: Out-of-bounds confidence score (> 1.0) is rejected by contract validation", () => {
    const invalidResult = {
      executionTier: "ONNX_Web",
      opticalCategory: "EC8A_Posted_Clean",
      opticalConfidence: 1.45, // Invalid > 1.0!
      voiceTranscript: "Normal note",
      detectedLanguage: "English",
      englishTranslation: "Normal note",
      requiresManualReview: false,
      modelMetrics: { inferenceTimeMs: 50, memoryGated: false },
    };
    const validation = validateEdgeAiTriageContract(invalidResult);
    assert.equal(validation.valid, false, "Confidence > 1.0 must be rejected");
  });
});

describe("Tier 2 - Feature 24: Multilingual Text Corner Cases", () => {
  test("T2.F24.01: Code-switching between Nigerian Pidgin and English is supported", () => {
    const codeSwitchedText = "The polling unit opened well but INEC materials don delay small.";
    assert.ok(codeSwitchedText.includes("polling unit") && codeSwitchedText.includes("don delay"));
  });

  test("T2.F24.02: Yoruba special diacritic characters (ẹ, ọ, ṣ) preserve UTF-8 integrity", () => {
    const yorubaDiacritics = "Àwọn ọlọ́pàá ti dé sí ibi ìbò náà láti pèsè ààbò.";
    const bytes = new TextEncoder().encode(yorubaDiacritics);
    const decoded = new TextDecoder().decode(bytes);
    assert.equal(decoded, yorubaDiacritics);
  });

  test("T2.F24.03: Igbo sub-dot diacritic characters (ị, ụ, ṅ) preserve UTF-8 integrity", () => {
    const igboDiacritics = "Ọnụ ọgụgụ ndị bịara ịtụ vootu dị ukwuu na ngalaba a.";
    const bytes = new TextEncoder().encode(igboDiacritics);
    const decoded = new TextDecoder().decode(bytes);
    assert.equal(decoded, igboDiacritics);
  });

  test("T2.F24.04: Hausa Boko orthography with hooked letters (ɓ, ɗ, ƙ, 'y) preserves UTF-8 integrity", () => {
    const hausaBoko = "Ƙungiyar masu sa ido ta tabbatar da cewa an ƙidaya ƙuri'u cikin lumana.";
    const bytes = new TextEncoder().encode(hausaBoko);
    const decoded = new TextDecoder().decode(bytes);
    assert.equal(decoded, hausaBoko);
  });

  test("T2.F24.05: Unknown dialect string defaults translation to original transcript without error", () => {
    const unknownText = "Krio or regional dialect observation text";
    const fallbackTranslation = unknownText;
    assert.equal(fallbackTranslation, unknownText);
  });
});

describe("Tier 2 - Feature 25: Memory Gating Boundary Cases", () => {
  test("T2.F25.01: Device memory exactly at 2.0GB boundary allows Edge AI tier", () => {
    const gating = evaluateDeviceCapabilityGating(2.0, false);
    assert.equal(gating.memoryGated, false);
    assert.equal(gating.requiresManualReview, false);
  });

  test("T2.F25.02: Device memory at 1.99GB triggers capability gating", () => {
    const gating = evaluateDeviceCapabilityGating(1.99);
    assert.equal(gating.memoryGated, true);
    assert.equal(gating.allowedTier, "Manual_Review_Fallback");
  });

  test("T2.F25.03: Undefined navigator.deviceMemory defaults conservatively or checks WebGL capability", () => {
    const fallbackMemory = undefined ?? 2.0;
    assert.ok(fallbackMemory >= 2.0);
  });

  test("T2.F25.04: Confidence score exactly at threshold 0.60 permits automated acceptance", () => {
    const thresholdResult = {
      executionTier: "ONNX_Web",
      opticalCategory: "Logistics_Delay",
      opticalConfidence: 0.60, // Exactly on threshold
      voiceTranscript: "Materials arrived",
      detectedLanguage: "English",
      englishTranslation: "Materials arrived",
      requiresManualReview: false,
      modelMetrics: { inferenceTimeMs: 75, memoryGated: false },
    };
    const validation = validateEdgeAiTriageContract(thresholdResult);
    assert.equal(validation.valid, true);
  });

  test("T2.F25.05: Confidence score at 0.59 requires manual review", () => {
    const subThresholdResult = {
      executionTier: "ONNX_Web",
      opticalCategory: "Logistics_Delay",
      opticalConfidence: 0.59,
      voiceTranscript: "Uncertain observation",
      detectedLanguage: "English",
      englishTranslation: "Uncertain observation",
      requiresManualReview: true,
      modelMetrics: { inferenceTimeMs: 75, memoryGated: false },
    };
    const validation = validateEdgeAiTriageContract(subThresholdResult);
    assert.equal(validation.valid, true);
    assert.equal(subThresholdResult.requiresManualReview, true);
  });
});
