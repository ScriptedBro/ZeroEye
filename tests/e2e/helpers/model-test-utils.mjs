/**
 * Model and Edge AI test utilities for ZeroEye E2E tests.
 * Validates R4 requirements (Features 23-25):
 * - Real ONNX / Transformers.js model execution tiers
 * - Multilingual text/speech processing across English, Pidgin, Hausa, Yoruba, Igbo
 * - Device capability gating & fallback to manual review
 * - Honest, non-fabricated confidence reporting
 */

export const SUPPORTED_LANGUAGES = [
  "English",
  "Nigerian Pidgin",
  "Hausa",
  "Yoruba",
  "Igbo",
];

export const MULTILINGUAL_TEST_SAMPLES = {
  English: {
    incident: "EC8A_Posted_Clean",
    transcript: "Results sheet EC8A posted on wall at 4:30pm with accredited party agents observing.",
    expectedTranslation: "Results sheet EC8A posted on wall at 4:30pm with accredited party agents observing.",
  },
  "Nigerian Pidgin": {
    incident: "Logistics_Delay",
    transcript: "INEC officials just dey arrive polling unit around 12:30pm, materials never set.",
    expectedTranslation: "Electoral officials arrived late at the polling unit at 12:30pm, materials not yet set up.",
  },
  Hausa: {
    incident: "BVAS_Technical_Issue",
    transcript: "Na'urar BVAS ta ki yin aiki domin tantance yatsun masu zabe a wannan runfa.",
    expectedTranslation: "The BVAS device failed to authenticate voter fingerprints at this polling unit.",
  },
  Yoruba: {
    incident: "Crowd_Disruption",
    transcript: "Awon omo igboro de, won fe gbe apoti ibo sugbon awon olopaa da won duro.",
    expectedTranslation: "Thugs arrived attempting to snatch the ballot box but were restrained by security personnel.",
  },
  Igbo: {
    incident: "Accessibility_Barrier",
    transcript: "Ndị agadi na ndị nwere nkwarụ enweghị ike ịbanye ebe a na-atụ vootu n'ihi steepụ.",
    expectedTranslation: "Elderly and physically disabled voters cannot access the voting booth due to high stairs.",
  },
};

/**
 * Validates Edge AI triage result against interface contract in PROJECT.md § 5.
 */
export function validateEdgeAiTriageContract(result) {
  const errors = [];
  if (!result) {
    return { valid: false, errors: ["Result is null or undefined"] };
  }

  const validTiers = ["ONNX_Web", "Transformers_JS", "Manual_Review_Fallback", "WebGPU_Edge_Local", "LowRAM_Deferred_Confidential_Cloud"];
  if (!validTiers.includes(result.executionTier)) {
    errors.push(`Invalid executionTier: ${result.executionTier}`);
  }

  if (typeof result.opticalConfidence !== "number" || result.opticalConfidence < 0 || result.opticalConfidence > 1) {
    errors.push(`Invalid opticalConfidence: must be float between 0.0 and 1.0 (got ${result.opticalConfidence})`);
  }

  if (typeof result.requiresManualReview !== "boolean") {
    errors.push(`requiresManualReview must be boolean`);
  }

  if (result.requiresManualReview === false && result.opticalConfidence < 0.60) {
    errors.push(`Dishonest confidence gating: requiresManualReview must be true when confidence < 0.60`);
  }

  if (!result.modelMetrics || typeof result.modelMetrics.inferenceTimeMs !== "number") {
    errors.push(`Missing or invalid modelMetrics.inferenceTimeMs`);
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Emulates device capability gating.
 */
export function evaluateDeviceCapabilityGating(deviceMemoryGb, hasWebGpu = false) {
  if (deviceMemoryGb < 2) {
    return {
      allowedTier: "Manual_Review_Fallback",
      memoryGated: true,
      requiresManualReview: true,
      reason: "Device RAM < 2GB: Edge AI models disabled to prevent tab crash",
    };
  }
  return {
    allowedTier: hasWebGpu ? "ONNX_Web" : "Transformers_JS",
    memoryGated: false,
    requiresManualReview: false,
    reason: "Device resources sufficient for client-side Edge AI inference",
  };
}
