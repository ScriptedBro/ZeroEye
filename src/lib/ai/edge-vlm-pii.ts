import { ELECTORAL_ACT_TAXONOMY } from "@/lib/data/polling-units";
import {
  CrowdDensity,
  EdgeAiExecutionTier,
  EdgeAiTriageResult,
  EdgeVLMAnalysis,
  IncidentCategory,
  SeverityLabel,
  SupportedLanguage,
} from "@/types/zeroeye";
import {
  categorizeIncidentFromText,
  detectLanguage,
  translateToEnglish,
} from "@/lib/ai/multilingual-nlp";
import { detectFacesWithUltraFaceOnnx } from "@/lib/ai/face-detector-onnx";
import triageVocabJson from "@/lib/ai/triage-vocab.json";
import type * as OrtType from "onnxruntime-web";

export type { EdgeAiTriageResult };

interface TriageVocabArtifact {
  modelName: string;
  version: string;
  categories: IncidentCategory[];
  confidenceThreshold: number;
  featureDim: number;
  wordDim: number;
  charDim: number;
  wordVocab: Record<string, number>;
  wordIdf: number[];
  charVocab: Record<string, number>;
  charIdf: number[];
}

const TRIAGE_VOCAB = triageVocabJson as unknown as TriageVocabArtifact;

export const CONFIDENCE_ABSTENTION_THRESHOLD =
  TRIAGE_VOCAB.confidenceThreshold ?? 0.65;

export const CLASSIFICATION_CATEGORIES: IncidentCategory[] =
  TRIAGE_VOCAB.categories as IncidentCategory[];

export interface RedactionBox {
  id: string;
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  w: number; // normalized 0..1
  h: number; // normalized 0..1
  kind: "face" | "document";
}

export function normalizeRedactionBox(box: RedactionBox): RedactionBox {
  const x = Math.max(0, Math.min(1, Number.isFinite(box.x) ? box.x : 0));
  const y = Math.max(0, Math.min(1, Number.isFinite(box.y) ? box.y : 0));
  const w = Math.max(
    0.01,
    Math.min(1 - x, Number.isFinite(box.w) ? box.w : 0.1)
  );
  const h = Math.max(
    0.01,
    Math.min(1 - y, Number.isFinite(box.h) ? box.h : 0.1)
  );
  return { ...box, x, y, w, h };
}

export interface OpticalFrameCapture {
  rawRgbaBytes: Uint8Array;
  redactedDataUrl: string;
  width: number;
  height: number;
  facesBlurred: number;
  pvcVinsRedacted: number;
  redactionTimeMs: number;
  detectionBackend: "ONNX_UltraFace_RFB320" | "Manual_Only";
  opticalMetrics: {
    meanLuminance: number;
    edgeDensity: number;
    documentRectDetected: boolean;
  };
}

export function severityToLabel(severity: number): SeverityLabel {
  if (severity >= 3.5) return "Critical";
  if (severity >= 2.5) return "High";
  if (severity >= 1.5) return "Moderate";
  if (severity >= 0.5) return "Low";
  return "Informational";
}

export async function captureAndProcessOpticalFrame(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  workCanvas: HTMLCanvasElement,
  manualRedactionBoxes: RedactionBox[] = []
): Promise<OpticalFrameCapture> {
  const t0 = performance.now();
  const srcWidth =
    source instanceof HTMLVideoElement
      ? source.videoWidth || 640
      : source instanceof HTMLImageElement
      ? source.naturalWidth || 640
      : source.width || 640;
  const srcHeight =
    source instanceof HTMLVideoElement
      ? source.videoHeight || 480
      : source instanceof HTMLImageElement
      ? source.naturalHeight || 480
      : source.height || 480;

  const targetWidth = Math.min(960, Math.max(320, srcWidth));
  const targetHeight = Math.round((targetWidth * srcHeight) / srcWidth);

  workCanvas.width = targetWidth;
  workCanvas.height = targetHeight;

  const ctx = workCanvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    throw new Error(
      "Unable to acquire 2D rendering context for frame capture."
    );
  }

  ctx.drawImage(source, 0, 0, targetWidth, targetHeight);

  // 1. Extract unredacted raw RGBA pixel buffer for hardware-bound SHA-256 Merkle leaf hashing
  const rawImageData = ctx.getImageData(0, 0, targetWidth, targetHeight);
  const rawRgbaBytes = new Uint8Array(rawImageData.data.buffer.slice(0));

  // 2. Compute optical exposure & gradient quality metrics from pixel buffer
  const opticalMetrics = computeOpticalFrameMetrics(
    rawImageData.data,
    targetWidth,
    targetHeight
  );

  // 3. Run real offline ONNX neural face detector (UltraFace-RFB-320) unless RAM-gated (< 2GB)
  const detectedBoxes: RedactionBox[] = [...manualRedactionBoxes];
  const gating = evaluateDeviceCapabilityGating();
  let detectionBackend: "ONNX_UltraFace_RFB320" | "Manual_Only" = "Manual_Only";

  if (!gating.memoryGated) {
    const faceRes = await detectFacesWithUltraFaceOnnx(
      rawImageData.data,
      targetWidth,
      targetHeight,
      { preferWebGpu: gating.allowedTier === "ONNX_WebGPU" }
    );
    if (faceRes.usedOnnx) {
      detectionBackend = "ONNX_UltraFace_RFB320";
      for (const f of faceRes.boxes) {
        detectedBoxes.push({
          id: f.id,
          x: f.x,
          y: f.y,
          w: f.w,
          h: f.h,
          kind: "face",
        });
      }
    }
  }

  // 4. Apply irreversible block pixelation over all auto-detected and manual PII regions
  let facesBlurred = 0;
  let pvcVinsRedacted = 0;

  for (const rawBox of detectedBoxes) {
    const box = normalizeRedactionBox(rawBox);
    const rx = Math.floor(box.x * targetWidth);
    const ry = Math.floor(box.y * targetHeight);
    const rw = Math.min(targetWidth - rx, Math.floor(box.w * targetWidth));
    const rh = Math.min(targetHeight - ry, Math.floor(box.h * targetHeight));

    if (rw > 4 && rh > 4) {
      pixelateRegion(ctx, rx, ry, rw, rh, 12);
      ctx.strokeStyle = "rgba(255, 255, 255, 0.35)";
      ctx.lineWidth = 1;
      ctx.strokeRect(rx + 0.5, ry + 0.5, rw - 1, rh - 1);
      if (box.kind === "face") facesBlurred++;
      else pvcVinsRedacted++;
    }
  }

  const redactedDataUrl = workCanvas.toDataURL("image/jpeg", 0.88);
  const redactionTimeMs = Number((performance.now() - t0).toFixed(1));

  return {
    rawRgbaBytes,
    redactedDataUrl,
    width: targetWidth,
    height: targetHeight,
    facesBlurred,
    pvcVinsRedacted,
    redactionTimeMs,
    detectionBackend,
    opticalMetrics,
  };
}

function computeOpticalFrameMetrics(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): {
  meanLuminance: number;
  edgeDensity: number;
  documentRectDetected: boolean;
} {
  let sumLum = 0;
  let edgePixels = 0;
  let highLuminancePixels = 0;
  const step = 4;
  let count = 0;

  for (let y = 1; y < height - 1; y += step) {
    for (let x = 1; x < width - 1; x += step) {
      const idx = (y * width + x) * 4;
      const lum =
        0.299 * rgba[idx] + 0.587 * rgba[idx + 1] + 0.114 * rgba[idx + 2];
      sumLum += lum;
      if (lum > 185) highLuminancePixels++;

      const rightIdx = (y * width + (x + 1)) * 4;
      const downIdx = ((y + 1) * width + x) * 4;
      const lumRight =
        0.299 * rgba[rightIdx] +
        0.587 * rgba[rightIdx + 1] +
        0.114 * rgba[rightIdx + 2];
      const lumDown =
        0.299 * rgba[downIdx] +
        0.587 * rgba[downIdx + 1] +
        0.114 * rgba[downIdx + 2];

      const grad = Math.abs(lum - lumRight) + Math.abs(lum - lumDown);
      if (grad > 38) edgePixels++;
      count++;
    }
  }

  const meanLuminance = count > 0 ? Number((sumLum / count).toFixed(1)) : 120;
  const edgeDensity = count > 0 ? Number((edgePixels / count).toFixed(3)) : 0.12;
  const highLumRatio = count > 0 ? highLuminancePixels / count : 0;
  // Optical heuristic indicator only — never a substitute for human Form EC8A verification
  const documentRectDetected = highLumRatio > 0.15 && edgeDensity > 0.08;

  return {
    meanLuminance,
    edgeDensity,
    documentRectDetected,
  };
}

function pixelateRegion(
  ctx: CanvasRenderingContext2D,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  blockSize: number
) {
  const imgData = ctx.getImageData(rx, ry, rw, rh);
  const { data, width, height } = imgData;

  for (let y = 0; y < height; y += blockSize) {
    for (let x = 0; x < width; x += blockSize) {
      const sx = Math.min(width - 1, x + Math.floor(blockSize / 2));
      const sy = Math.min(height - 1, y + Math.floor(blockSize / 2));
      const idx = (sy * width + sx) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];

      for (let by = 0; by < blockSize && y + by < height; by++) {
        for (let bx = 0; bx < blockSize && x + bx < width; bx++) {
          const tIdx = ((y + by) * width + (x + bx)) * 4;
          data[tIdx] = r;
          data[tIdx + 1] = g;
          data[tIdx + 2] = b;
        }
      }
    }
  }
  ctx.putImageData(imgData, rx, ry);
}

export interface DeviceGatingResult {
  allowedTier: EdgeAiExecutionTier;
  memoryGated: boolean;
  requiresManualReview: boolean;
  reason: string;
}

/**
 * Evaluates device hardware capabilities for Edge AI execution.
 * Constrained devices (< 2.0GB RAM) or environments lacking WASM execution
 * are strictly gated to Manual_Review_Fallback to prevent tab eviction.
 */
export function evaluateDeviceCapabilityGating(
  overrideMemoryGb?: number,
  hasWebGpuOverride?: boolean
): DeviceGatingResult {
  let deviceMemoryGb: number;
  if (typeof overrideMemoryGb === "number" && Number.isFinite(overrideMemoryGb)) {
    deviceMemoryGb = overrideMemoryGb;
  } else if (typeof navigator !== "undefined" && "deviceMemory" in navigator) {
    const mem = Number(
      (navigator as Navigator & { deviceMemory?: number }).deviceMemory
    );
    deviceMemoryGb = Number.isFinite(mem) && mem > 0 ? mem : 4.0;
  } else {
    deviceMemoryGb = 4.0;
  }

  const hasWasm =
    typeof WebAssembly === "object" &&
    typeof WebAssembly.instantiate === "function";
  const hasWebGpu =
    hasWebGpuOverride ??
    (typeof navigator !== "undefined" &&
      "gpu" in navigator &&
      (navigator as unknown as { gpu?: unknown }).gpu !== undefined);

  if (deviceMemoryGb < 2.0 || !hasWasm) {
    return {
      allowedTier: "Manual_Review_Fallback",
      memoryGated: true,
      requiresManualReview: true,
      reason: "Device RAM < 2GB: ONNX models disabled to prevent tab crash",
    };
  }

  return {
    allowedTier: hasWebGpu ? "ONNX_WebGPU" : "ONNX_WASM",
    memoryGated: false,
    requiresManualReview: false,
    reason: "Device resources sufficient for client-side ONNX Runtime Web inference",
  };
}

// =========================================================================
// Exact TF-IDF Feature Vectorizer (Parity with ml/train_triage_model.py)
// =========================================================================

export function normalizeTextForTriage(text: string): string {
  return String(text || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\bl\d+-w\d+\b/g, " ")
    .replace(/[^a-z0-9'\s-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function vectorizeTextForOnnx(text: string): {
  vector: Float32Array;
  matchedTermsCount: number;
} {
  const norm = normalizeTextForTriage(text);
  const { wordDim, featureDim, wordVocab, wordIdf, charVocab, charIdf } =
    TRIAGE_VOCAB;
  const vector = new Float32Array(featureDim);
  if (!norm) {
    return { vector, matchedTermsCount: 0 };
  }

  // 1. Word (1,2)-grams
  const tokens = norm.match(/[a-z0-9']{2,}/g) ?? [];
  const wordCounts = new Map<number, number>();
  for (let i = 0; i < tokens.length; i++) {
    const uIdx = wordVocab[tokens[i]];
    if (uIdx !== undefined) {
      wordCounts.set(uIdx, (wordCounts.get(uIdx) ?? 0) + 1);
    }
    if (i + 1 < tokens.length) {
      const bi = `${tokens[i]} ${tokens[i + 1]}`;
      const bIdx = wordVocab[bi];
      if (bIdx !== undefined) {
        wordCounts.set(bIdx, (wordCounts.get(bIdx) ?? 0) + 1);
      }
    }
  }

  // 2. Char_wb (3,5)-grams (word-boundary padded)
  const charCounts = new Map<number, number>();
  const words = norm.split(/\s+/).filter(Boolean);
  for (const w of words) {
    const padded = ` ${w} `;
    for (let n = 3; n <= 5; n++) {
      if (padded.length < n) continue;
      for (let i = 0; i <= padded.length - n; i++) {
        const gram = padded.slice(i, i + n);
        const cIdx = charVocab[gram];
        if (cIdx !== undefined) {
          charCounts.set(cIdx, (charCounts.get(cIdx) ?? 0) + 1);
        }
      }
    }
  }

  let sqNorm = 0;
  let matchedTermsCount = 0;

  wordCounts.forEach((tf, idx) => {
    const val = (1 + Math.log(tf)) * wordIdf[idx];
    vector[idx] = val;
    sqNorm += val * val;
    matchedTermsCount++;
  });

  charCounts.forEach((tf, idx) => {
    const val = (1 + Math.log(tf)) * charIdf[idx];
    vector[wordDim + idx] = val;
    sqNorm += val * val;
    matchedTermsCount++;
  });

  if (sqNorm > 0) {
    const invNorm = 1 / Math.sqrt(sqNorm);
    const textDim = featureDim - 3;
    for (let i = 0; i < textDim; i++) {
      vector[i] *= invNorm;
    }
  }

  return { vector, matchedTermsCount };
}

let cachedOnnxSession: OrtType.InferenceSession | null = null;
let ortModule: typeof OrtType | null = null;

async function getOrInitOnnxSession(
  hasWebGpu: boolean
): Promise<OrtType.InferenceSession | null> {
  if (cachedOnnxSession) return cachedOnnxSession;
  try {
    if (!ortModule) {
      ortModule = await import("onnxruntime-web");
    }
    if (!ortModule?.InferenceSession) return null;

    const modelSource: string | Uint8Array =
      typeof window !== "undefined"
        ? "/models/zeroeye-classifier.onnx"
        : await (async () => {
            const fs = await import("fs");
            const path = await import("path");
            const modelPath = path.join(
              process.cwd(),
              "public",
              "models",
              "zeroeye-classifier.onnx"
            );
            return new Uint8Array(fs.readFileSync(modelPath));
          })();

    const sessionOptions: OrtType.InferenceSession.SessionOptions = {
      executionProviders: hasWebGpu ? ["webgpu", "wasm"] : ["wasm"],
    };
    cachedOnnxSession = await ortModule.InferenceSession.create(
      modelSource as never,
      sessionOptions
    );
    return cachedOnnxSession;
  } catch (err) {
    console.warn("ONNX triage session creation failed:", err);
    return null;
  }
}

async function runTrainedOnnxTriageInference(
  text: string,
  hasWebGpu: boolean
): Promise<{
  predictedCategory: IncidentCategory;
  confidence: number;
  predictedSeverity: number;
  usedOnnx: boolean;
  matchedTermsCount: number;
} | null> {
  const session = await getOrInitOnnxSession(hasWebGpu);
  if (!session || !ortModule) return null;

  const { vector, matchedTermsCount } = vectorizeTextForOnnx(text);
  if (matchedTermsCount === 0) {
    return null;
  }

  try {
    const inputTensor = new ortModule.Tensor("float32", vector, [
      1,
      TRIAGE_VOCAB.featureDim,
    ]);
    const results = await session.run({ features: inputTensor });
    const probs = Array.from(results.probabilities.data as Float32Array);
    const sevArr = results.severity?.data as Float32Array | undefined;
    const rawSeverity = sevArr && sevArr.length > 0 ? sevArr[0] : 1.5;

    let topProb = 0;
    let topIdx = 0;
    probs.forEach((p, idx) => {
      if (p > topProb) {
        topProb = p;
        topIdx = idx;
      }
    });

    return {
      predictedCategory: CLASSIFICATION_CATEGORIES[topIdx],
      confidence: Number(Math.max(0, Math.min(1, topProb)).toFixed(3)),
      predictedSeverity: Number(Math.max(0, Math.min(4, rawSeverity)).toFixed(2)),
      usedOnnx: true,
      matchedTermsCount,
    };
  } catch (err) {
    console.warn("ONNX triage inference run error:", err);
    return null;
  }
}

export interface OpticalAndSpeechTriageParams {
  category?: IncidentCategory;
  language?: SupportedLanguage;
  voiceTranscript?: string;
  opticalMetrics?: {
    meanLuminance: number;
    edgeDensity: number;
    documentRectDetected: boolean;
  };
  facesBlurred?: number;
  pvcVinsRedacted?: number;
  redactionTimeMs?: number;
  detectionBackend?: "ONNX_UltraFace_RFB320" | "Manual_Only";
  deviceMemoryOverride?: number;
  hasWebGpuOverride?: boolean;
  simulateTimeout?: boolean;
}

function defaultSeverityForCategory(cat: IncidentCategory): number {
  switch (cat) {
    case "Crowd_Disruption":
      return 3.4;
    case "BVAS_Technical_Issue":
      return 3.0;
    case "Accessibility_Barrier":
      return 2.6;
    case "Logistics_Delay":
      return 2.0;
    case "EC8A_Posted_Clean":
    default:
      return 0.4;
  }
}

function createTimeoutFallbackResult(
  params: OpticalAndSpeechTriageParams
): EdgeAiTriageResult & EdgeVLMAnalysis {
  const initialCategory: IncidentCategory = params.category || "EC8A_Posted_Clean";
  const rawTranscript = (params.voiceTranscript || "").trim();
  const detection = detectLanguage(rawTranscript, params.language);
  const detectedLang = detection.language;
  const translation = translateToEnglish(rawTranscript, detectedLang);
  const englishTranslationText = translation.translation;
  const taxonomy = ELECTORAL_ACT_TAXONOMY[initialCategory];
  const fallbackSev = defaultSeverityForCategory(initialCategory);

  return {
    executionTier: "Manual_Review_Fallback",
    opticalCategory: initialCategory,
    opticalConfidence: 0.0,
    predictedSeverity: fallbackSev,
    severityLabel: severityToLabel(fallbackSev),
    voiceTranscript: rawTranscript || "Timed out during ONNX model execution",
    detectedLanguage: detectedLang,
    englishTranslation:
      englishTranslationText || "Timed out during ONNX model execution",
    requiresManualReview: true,
    modelMetrics: {
      inferenceTimeMs: 5050,
      memoryGated: false,
      modelName: TRIAGE_VOCAB.modelName,
      usedOnnxRuntime: false,
    },
    incident_category: initialCategory,
    observational_label:
      "Manual Review Required — Model Execution Timed Out (> 5000ms)",
    confidence: 0.0,
    lowConfidenceFallback: true,
    estimated_crowd_density: "Low",
    ec8a_form_detected: false,
    electoral_act_section: taxonomy.electoralActSection,
    voice_language:
      (detectedLang as SupportedLanguage) || params.language || "English",
    voice_transcript: rawTranscript || "Timed out during ONNX model execution",
    english_translation:
      englishTranslationText || "Timed out during ONNX model execution",
    pii_redaction: {
      facesBlurred: params.facesBlurred || 0,
      pvcVinsRedacted: params.pvcVinsRedacted || 0,
      redactionTimeMs: params.redactionTimeMs || 0,
      detectionBackend: params.detectionBackend ?? "Manual_Only",
    },
    deviceMemoryGb: params.deviceMemoryOverride ?? 2.0,
  };
}

async function executeEdgeAiInferenceAsync(
  params: OpticalAndSpeechTriageParams,
  t0: number
): Promise<EdgeAiTriageResult & EdgeVLMAnalysis> {
  const rawTranscript = params.voiceTranscript
    ? params.voiceTranscript.trim()
    : "";
  const initialCategory: IncidentCategory = params.category || "EC8A_Posted_Clean";

  const detection = detectLanguage(rawTranscript, params.language);
  const translation = translateToEnglish(rawTranscript, params.language);
  const keywordFallback = categorizeIncidentFromText(
    rawTranscript,
    params.language
  );

  const voiceTranscriptText = rawTranscript || "No voice note recorded.";
  const englishTranslationText =
    translation.translation.trim() ||
    (rawTranscript
      ? rawTranscript
      : "Observation logged without voice transcript.");
  const detectedLang = detection.language;

  const gating = evaluateDeviceCapabilityGating(
    params.deviceMemoryOverride,
    params.hasWebGpuOverride
  );

  if (params.simulateTimeout) {
    return createTimeoutFallbackResult(params);
  }

  if (gating.memoryGated) {
    const taxonomy = ELECTORAL_ACT_TAXONOMY[initialCategory];
    const fallbackSev = defaultSeverityForCategory(initialCategory);
    return {
      executionTier: "Manual_Review_Fallback",
      opticalCategory: initialCategory,
      opticalConfidence: 0.0,
      predictedSeverity: fallbackSev,
      severityLabel: severityToLabel(fallbackSev),
      voiceTranscript:
        rawTranscript || "Manual observer notes submitted during offline fallback",
      detectedLanguage: detectedLang,
      englishTranslation:
        englishTranslationText ||
        "Manual observer notes submitted during offline fallback",
      requiresManualReview: true,
      modelMetrics: {
        inferenceTimeMs: 0.0,
        memoryGated: true,
        modelName: "low-ram-dictionary-fallback",
        usedOnnxRuntime: false,
      },
      incident_category: initialCategory,
      observational_label:
        "Device Capability Gated (RAM < 2.0GB) — Manual Review Required",
      confidence: 0.0,
      lowConfidenceFallback: true,
      estimated_crowd_density: "Low",
      ec8a_form_detected: false,
      electoral_act_section: taxonomy.electoralActSection,
      voice_language:
        (detectedLang as SupportedLanguage) || params.language || "English",
      voice_transcript:
        rawTranscript || "Manual observer notes submitted during offline fallback",
      english_translation:
        englishTranslationText ||
        "Manual observer notes submitted during offline fallback",
      pii_redaction: {
        facesBlurred: params.facesBlurred || 0,
        pvcVinsRedacted: params.pvcVinsRedacted || 0,
        redactionTimeMs: params.redactionTimeMs || 0,
        detectionBackend: params.detectionBackend ?? "Manual_Only",
      },
      deviceMemoryGb: params.deviceMemoryOverride ?? 1.5,
    };
  }

  const metrics = params.opticalMetrics || {
    meanLuminance: 120,
    edgeDensity: 0.12,
    documentRectDetected: false,
  };

  let confidence = 0.0;
  let predictedCategory: IncidentCategory = initialCategory;
  let predictedSeverity = defaultSeverityForCategory(initialCategory);
  let usedOnnx = false;

  // Severe low-light or overexposure explicitly forces honest low-confidence abstention
  const opticalDegraded =
    metrics.meanLuminance < 15 || metrics.meanLuminance > 245;

  const onnxResult = rawTranscript
    ? await runTrainedOnnxTriageInference(
        rawTranscript,
        gating.allowedTier === "ONNX_WebGPU"
      )
    : null;

  if (onnxResult) {
    predictedCategory = onnxResult.predictedCategory;
    confidence = opticalDegraded
      ? Number(Math.min(onnxResult.confidence, 0.35).toFixed(3))
      : onnxResult.confidence;
    predictedSeverity = onnxResult.predictedSeverity;
    usedOnnx = onnxResult.usedOnnx;
  } else if (rawTranscript && keywordFallback.matchedKeywords.length > 0) {
    predictedCategory = keywordFallback.category;
    confidence = opticalDegraded ? 0.25 : Math.min(0.62, keywordFallback.confidence);
    predictedSeverity = defaultSeverityForCategory(predictedCategory);
  } else {
    // No transcript provided: respect observer's selected category but route to manual review
    predictedCategory = initialCategory;
    confidence = opticalDegraded ? 0.2 : 0.45;
    predictedSeverity = defaultSeverityForCategory(initialCategory);
  }

  const requiresManualReview =
    confidence < CONFIDENCE_ABSTENTION_THRESHOLD ||
    opticalDegraded ||
    gating.requiresManualReview ||
    !usedOnnx;

  const inferenceDurationMs = Math.max(
    0.1,
    Number((performance.now() - t0).toFixed(1))
  );

  const crowdDensity: CrowdDensity =
    metrics.edgeDensity > 0.28
      ? "High"
      : metrics.edgeDensity > 0.14
      ? "Medium"
      : "Low";

  const taxonomy = ELECTORAL_ACT_TAXONOMY[predictedCategory];
  const observationalLabel = requiresManualReview
    ? `Supervisor Manual Review Required (Confidence ${Math.round(
        confidence * 100
      )}% < ${Math.round(CONFIDENCE_ABSTENTION_THRESHOLD * 100)}% — ${taxonomy.shortTitle})`
    : taxonomy.observationalLabel;

  return {
    executionTier: usedOnnx ? gating.allowedTier : "Manual_Review_Fallback",
    opticalCategory: predictedCategory,
    opticalConfidence: confidence,
    predictedSeverity,
    severityLabel: severityToLabel(predictedSeverity),
    voiceTranscript: voiceTranscriptText,
    detectedLanguage: detectedLang,
    englishTranslation: englishTranslationText,
    requiresManualReview,
    modelMetrics: {
      inferenceTimeMs: inferenceDurationMs,
      memoryGated: gating.memoryGated,
      modelName: usedOnnx
        ? TRIAGE_VOCAB.modelName
        : "low-confidence-heuristic-fallback",
      usedOnnxRuntime: usedOnnx,
    },
    incident_category: predictedCategory,
    observational_label: observationalLabel,
    confidence,
    lowConfidenceFallback: requiresManualReview,
    estimated_crowd_density: crowdDensity,
    ec8a_form_detected:
      metrics.documentRectDetected && predictedCategory === "EC8A_Posted_Clean",
    electoral_act_section: taxonomy.electoralActSection,
    voice_language:
      (detectedLang as SupportedLanguage) || params.language || "English",
    voice_transcript: voiceTranscriptText,
    english_translation: englishTranslationText,
    pii_redaction: {
      facesBlurred: params.facesBlurred || 0,
      pvcVinsRedacted: params.pvcVinsRedacted || 0,
      redactionTimeMs: params.redactionTimeMs || 0,
      detectionBackend: params.detectionBackend ?? "Manual_Only",
    },
    deviceMemoryGb: params.deviceMemoryOverride ?? 4.0,
  };
}

/**
 * Asynchronous client-side ONNX Runtime Web triage & severity inference entrypoint
 * with an unconditional 5000ms timeout guardrail and < 2GB RAM gating.
 */
export async function analyzeOpticalAndSpeechTriage(
  params: OpticalAndSpeechTriageParams
): Promise<EdgeAiTriageResult & EdgeVLMAnalysis> {
  const t0 = performance.now();

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutMs = params.simulateTimeout ? 10 : 5000;

  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error("Edge AI inference timed out (> 5000ms)"));
    }, timeoutMs);
    if (typeof (timer as { unref?: () => void })?.unref === "function") {
      (timer as { unref: () => void }).unref();
    }
  });

  try {
    return await Promise.race([
      executeEdgeAiInferenceAsync(params, t0),
      timeoutPromise,
    ]);
  } catch {
    return createTimeoutFallbackResult(params);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

/**
 * Synchronous lightweight fallback classifier (used only when async ONNX cannot run).
 * Always flags requiresManualReview if no ONNX runtime executed.
 */
export function classifyObservationFromOpticalAndVoice(params: {
  category: IncidentCategory;
  language: SupportedLanguage;
  voiceTranscript: string;
  opticalMetrics?: {
    meanLuminance: number;
    edgeDensity: number;
    documentRectDetected: boolean;
  };
  facesBlurred: number;
  pvcVinsRedacted: number;
  redactionTimeMs: number;
  deviceMemoryOverride?: number;
  hasWebGpuOverride?: boolean;
  simulateTimeout?: boolean;
}): EdgeVLMAnalysis & EdgeAiTriageResult {
  const t0 = performance.now();
  if (params.simulateTimeout) {
    return createTimeoutFallbackResult(params);
  }

  const rawTranscript = (params.voiceTranscript || "").trim();
  const detection = detectLanguage(rawTranscript, params.language);
  const translation = translateToEnglish(rawTranscript, params.language);
  const kw = categorizeIncidentFromText(rawTranscript, params.language);

  const predictedCategory =
    kw.matchedKeywords.length > 0 ? kw.category : params.category;
  const confidence = kw.matchedKeywords.length > 0 ? Math.min(0.62, kw.confidence) : 0.4;
  const severity = defaultSeverityForCategory(predictedCategory);
  const taxonomy = ELECTORAL_ACT_TAXONOMY[predictedCategory];

  return {
    executionTier: "Manual_Review_Fallback",
    opticalCategory: predictedCategory,
    opticalConfidence: confidence,
    predictedSeverity: severity,
    severityLabel: severityToLabel(severity),
    voiceTranscript: rawTranscript || "No voice note recorded.",
    detectedLanguage: detection.language,
    englishTranslation: translation.translation || rawTranscript,
    requiresManualReview: true,
    modelMetrics: {
      inferenceTimeMs: Math.max(0.1, Number((performance.now() - t0).toFixed(1))),
      memoryGated: (params.deviceMemoryOverride ?? 4.0) < 2.0,
      modelName: "sync-keyword-fallback",
      usedOnnxRuntime: false,
    },
    incident_category: predictedCategory,
    observational_label: `Supervisor Manual Review Required (${taxonomy.shortTitle})`,
    confidence,
    lowConfidenceFallback: true,
    estimated_crowd_density: "Low",
    ec8a_form_detected: false,
    electoral_act_section: taxonomy.electoralActSection,
    voice_language: detection.language,
    voice_transcript: rawTranscript || "No voice note recorded.",
    english_translation: translation.translation || rawTranscript,
    pii_redaction: {
      facesBlurred: params.facesBlurred || 0,
      pvcVinsRedacted: params.pvcVinsRedacted || 0,
      redactionTimeMs: params.redactionTimeMs || 0,
      detectionBackend: "Manual_Only",
    },
    deviceMemoryGb: params.deviceMemoryOverride ?? 4.0,
  };
}
