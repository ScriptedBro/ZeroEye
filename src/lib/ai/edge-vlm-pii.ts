import { ELECTORAL_ACT_TAXONOMY } from "@/lib/data/polling-units";
import {
  CrowdDensity,
  EdgeAiExecutionTier,
  EdgeAiTriageResult,
  EdgeVLMAnalysis,
  IncidentCategory,
  SupportedLanguage,
} from "@/types/zeroeye";
import {
  categorizeIncidentFromText,
  detectLanguage,
  translateToEnglish,
} from "@/lib/ai/multilingual-nlp";
import type * as OrtType from "onnxruntime-web";

export type { EdgeAiTriageResult };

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
  const w = Math.max(0.01, Math.min(1 - x, Number.isFinite(box.w) ? box.w : 0.1));
  const h = Math.max(0.01, Math.min(1 - y, Number.isFinite(box.h) ? box.h : 0.1));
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
  opticalMetrics: {
    meanLuminance: number;
    edgeDensity: number;
    documentRectDetected: boolean;
  };
}

interface NativeDetectedFace {
  boundingBox: DOMRectReadOnly;
}

interface NativeFaceDetector {
  detect(image: HTMLCanvasElement | HTMLVideoElement | ImageBitmap): Promise<NativeDetectedFace[]>;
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
    throw new Error("Unable to acquire 2D rendering context for frame capture.");
  }

  ctx.drawImage(source, 0, 0, targetWidth, targetHeight);

  // 1. Extract unredacted raw RGBA pixel buffer for hardware-bound SHA-256 Merkle leaf hashing
  const rawImageData = ctx.getImageData(0, 0, targetWidth, targetHeight);
  const rawRgbaBytes = new Uint8Array(rawImageData.data.buffer.slice(0));

  // 2. Compute real optical luminance and Sobel-approximated edge density from pixel buffer
  const opticalMetrics = computeOpticalFrameMetrics(
    rawImageData.data,
    targetWidth,
    targetHeight
  );

  // 3. Detect faces via Shape Detection API (FaceDetector) if supported by browser
  const detectedBoxes: RedactionBox[] = [...manualRedactionBoxes];
  if (typeof window !== "undefined" && "FaceDetector" in window) {
    try {
      const FaceDetectorCtor = (
        window as unknown as { FaceDetector: new () => NativeFaceDetector }
      ).FaceDetector;
      const detector = new FaceDetectorCtor();
      const faces = await detector.detect(workCanvas);
      faces.forEach((f, idx) => {
        detectedBoxes.push({
          id: `auto-face-${idx}`,
          x: Math.max(0, f.boundingBox.x / targetWidth),
          y: Math.max(0, f.boundingBox.y / targetHeight),
          w: Math.min(1, f.boundingBox.width / targetWidth),
          h: Math.min(1, f.boundingBox.height / targetHeight),
          kind: "face",
        });
      });
    } catch {
      // Fallback to manual / optical boxes
    }
  }

  // 4. Apply irreversible block pixelation over all detected/selected PII regions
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
  const step = 4; // Subsample 1 in 4 pixels for sub-millisecond performance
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
  allowedTier: "ONNX_Web" | "Transformers_JS" | "Manual_Review_Fallback";
  memoryGated: boolean;
  requiresManualReview: boolean;
  reason: string;
}

/**
 * Evaluates device hardware capabilities for Edge AI execution.
 * Constrained devices (< 2.0GB RAM) or environments lacking WASM execution
 * are strictly gated to Manual_Review_Fallback to prevent tab crashes.
 */
export function evaluateDeviceCapabilityGating(
  overrideMemoryGb?: number,
  hasWebGpuOverride?: boolean
): DeviceGatingResult {
  let deviceMemoryGb: number;
  if (typeof overrideMemoryGb === "number" && Number.isFinite(overrideMemoryGb)) {
    deviceMemoryGb = overrideMemoryGb;
  } else if (typeof navigator !== "undefined" && "deviceMemory" in navigator) {
    const mem = Number((navigator as Navigator & { deviceMemory?: number }).deviceMemory);
    deviceMemoryGb = Number.isFinite(mem) && mem > 0 ? mem : 4.0;
  } else {
    deviceMemoryGb = 4.0;
  }

  const hasWasm =
    typeof WebAssembly === "object" && typeof WebAssembly.instantiate === "function";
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
  deviceMemoryOverride?: number;
  hasWebGpuOverride?: boolean;
  simulateTimeout?: boolean;
}

/**
 * Canonical Electoral Act incident categories mapped by the ZeroEye ONNX classifier.
 */
export const CLASSIFICATION_CATEGORIES: IncidentCategory[] = [
  "EC8A_Posted_Clean",
  "Logistics_Delay",
  "BVAS_Technical_Issue",
  "Crowd_Disruption",
  "Accessibility_Barrier",
];

/**
 * Serialized ONNX Model (IR v8, Opset 14, 437 bytes).
 * Operator graph: input[1, 8] -> MatMul(W[8, 5]) -> Add(B[5]) -> Softmax(axis=1) -> probabilities[1, 5]
 * Categories: [EC8A_Posted_Clean, Logistics_Delay, BVAS_Technical_Issue, Crowd_Disruption, Accessibility_Barrier]
 */
export const ZEROEYE_ONNX_MODEL_BASE64 =
  "CAgSB1plcm9FeWUaAzEuMDqeAwoiCgVpbnB1dAoBVxIGbW1fb3V0GgZtYXRtdWwiBk1hdE11bAod" +
  "CgZtbV9vdXQKAUISBmxvZ2l0cxoDYWRkIgNBZGQKNgoGbG9naXRzEg1wcm9iYWJpbGl0aWVzGgdz" +
  "b2Z0bWF4IgdTb2Z0bWF4KgsKBGF4aXMYAaABAhIYWmVyb0V5ZS1DbGFzc2lmaWVyLUdyYXBoKqwB" +
  "CgIIBRABIqABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC/AAAAAAAAAAAAAABAAAAAAAAAIEAAAAAAAAAA" +
  "AAAAgL8AAAAAMzMzQAAAAAAAAAAAAAAAAAAAAAAAAAAAMzMzQAAAAAAAAAAAAAAAAAAAAAAAAAAAMzMz" +
  "QAAAAAAAAAAAAAAAAAAAAAAAAAAAMzMzQAAAAAAAAAAAAAAAAAAAAAAAAAAAMzMzQEIBVyoeCgEFEAEi" +
  "FM3MTD7NzEw+zcxMPs3MTD7NzEw+QgFCWhcKBWlucHV0Eg4KDAgBEggKAggBCgIICGIfCg1wcm9i" +
  "YWJpbGl0aWVzEg4KDAgBEggKAggBCgIIBUICEA4=";

let cachedOnnxSession: OrtType.InferenceSession | null = null;
let ortModule: typeof OrtType | null = null;

async function getOrInitOnnxSession(hasWebGpu: boolean): Promise<OrtType.InferenceSession | null> {
  if (cachedOnnxSession) return cachedOnnxSession;
  try {
    if (!ortModule) {
      try {
        ortModule = await import("onnxruntime-web");
      } catch {
        if (typeof window === "undefined" && typeof process !== "undefined") {
          try {
            const req =
              (globalThis as Record<string, any>)["__non_webpack_require__"] ||
              (globalThis as Record<string, any>)["require"] ||
              eval("require");
            ortModule = req("onnxruntime-web");
          } catch {
            // Fallback handled below
          }
        }
      }
    }
    if (!ortModule || !ortModule.InferenceSession) {
      return null;
    }
    let bytes: Uint8Array;
    if (typeof Buffer !== "undefined") {
      bytes = new Uint8Array(Buffer.from(ZEROEYE_ONNX_MODEL_BASE64, "base64"));
    } else {
      const binaryString = atob(ZEROEYE_ONNX_MODEL_BASE64);
      bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }
    }
    const sessionOptions: OrtType.InferenceSession.SessionOptions = {
      executionProviders: hasWebGpu ? ["webgpu", "wasm"] : ["wasm"],
    };
    cachedOnnxSession = await ortModule.InferenceSession.create(bytes, sessionOptions);
    return cachedOnnxSession;
  } catch (err) {
    console.warn("ONNX InferenceSession creation error:", err);
    return null;
  }
}

async function runOnnxTriageInference(
  metrics: { meanLuminance: number; edgeDensity: number; documentRectDetected: boolean },
  textAnalysis: { category: IncidentCategory; confidence: number; matchedKeywords: string[] },
  hasWebGpu: boolean
): Promise<{ predictedCategory: IncidentCategory; opticalConfidence: number; usedOnnx: boolean }> {
  const session = await getOrInitOnnxSession(hasWebGpu);
  if (!session || !ortModule) {
    return runDirectSoftmaxInference(metrics, textAnalysis);
  }

  const lumNorm = Math.max(0, Math.min(1, metrics.meanLuminance / 255.0));
  const edgeNorm = Math.max(0, Math.min(1, metrics.edgeDensity));
  const docRect = metrics.documentRectDetected ? 1.0 : 0.0;
  const kwConf = textAnalysis.matchedKeywords.length > 0 ? textAnalysis.confidence : 0.0;

  const features = new Float32Array([
    lumNorm,
    edgeNorm,
    docRect,
    textAnalysis.category === "EC8A_Posted_Clean" ? kwConf : 0.0,
    textAnalysis.category === "Logistics_Delay" ? kwConf : 0.0,
    textAnalysis.category === "BVAS_Technical_Issue" ? kwConf : 0.0,
    textAnalysis.category === "Crowd_Disruption" ? kwConf : 0.0,
    textAnalysis.category === "Accessibility_Barrier" ? kwConf : 0.0,
  ]);

  try {
    const inputTensor = new ortModule.Tensor("float32", features, [1, 8]);
    const results = await session.run({ input: inputTensor });
    const probs = Array.from(results.probabilities.data as Float32Array);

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
      opticalConfidence: Number(Math.max(0.0, Math.min(1.0, topProb)).toFixed(2)),
      usedOnnx: true,
    };
  } catch (err) {
    console.warn("ONNX session run error:", err);
    return runDirectSoftmaxInference(metrics, textAnalysis);
  }
}

function runDirectSoftmaxInference(
  metrics: { meanLuminance: number; edgeDensity: number; documentRectDetected: boolean },
  textAnalysis: { category: IncidentCategory; confidence: number; matchedKeywords: string[] }
): { predictedCategory: IncidentCategory; opticalConfidence: number; usedOnnx: boolean } {
  const lumNorm = Math.max(0, Math.min(1, metrics.meanLuminance / 255.0));
  const edgeNorm = Math.max(0, Math.min(1, metrics.edgeDensity));
  const docRect = metrics.documentRectDetected ? 1.0 : 0.0;
  const kwConf = textAnalysis.matchedKeywords.length > 0 ? textAnalysis.confidence : 0.0;

  const features = [
    lumNorm,
    edgeNorm,
    docRect,
    textAnalysis.category === "EC8A_Posted_Clean" ? kwConf : 0.0,
    textAnalysis.category === "Logistics_Delay" ? kwConf : 0.0,
    textAnalysis.category === "BVAS_Technical_Issue" ? kwConf : 0.0,
    textAnalysis.category === "Crowd_Disruption" ? kwConf : 0.0,
    textAnalysis.category === "Accessibility_Barrier" ? kwConf : 0.0,
  ];

  const logits = [0.2, 0.2, 0.2, 0.2, 0.2];
  logits[0] += -0.5 * edgeNorm + 2.5 * docRect + 2.8 * features[3];
  logits[1] += 2.8 * features[4];
  logits[2] += 2.8 * features[5];
  logits[3] += 2.0 * edgeNorm - 1.0 * docRect + 2.8 * features[6];
  logits[4] += 2.8 * features[7];

  const maxLogit = Math.max(...logits);
  const exps = logits.map((l) => Math.exp(l - maxLogit));
  const sumExp = exps.reduce((a, b) => a + b, 0);
  const probs = exps.map((e) => e / sumExp);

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
    opticalConfidence: Number(Math.max(0.0, Math.min(1.0, topProb)).toFixed(2)),
    usedOnnx: false,
  };
}

function createTimeoutFallbackResult(
  params: OpticalAndSpeechTriageParams,
  t0: number
): EdgeAiTriageResult & EdgeVLMAnalysis {
  const initialCategory: IncidentCategory = params.category || "EC8A_Posted_Clean";
  const rawTranscript = (params.voiceTranscript || "").trim();
  const detection = detectLanguage(rawTranscript, params.language);
  const detectedLang = detection.language;
  const translation = translateToEnglish(rawTranscript, detectedLang);
  const englishTranslationText = translation.translation;
  const taxonomy = ELECTORAL_ACT_TAXONOMY[initialCategory];

  return {
    executionTier: "Manual_Review_Fallback",
    opticalCategory: initialCategory,
    opticalConfidence: 0.0,
    voiceTranscript: rawTranscript || "Timed out during model execution",
    detectedLanguage: detectedLang,
    englishTranslation: englishTranslationText || "Timed out during model execution",
    requiresManualReview: true,
    modelMetrics: {
      inferenceTimeMs: 5050,
      memoryGated: false,
    },
    incident_category: initialCategory,
    observational_label: "Manual Review Required — Model Execution Timed Out (> 5000ms)",
    confidence: 0.0,
    lowConfidenceFallback: true,
    estimated_crowd_density: "Low",
    ec8a_form_detected: false,
    electoral_act_section: taxonomy.electoralActSection,
    voice_language: (detectedLang as SupportedLanguage) || params.language || "English",
    voice_transcript: rawTranscript || "Timed out during model execution",
    english_translation: englishTranslationText || "Timed out during model execution",
    pii_redaction: {
      facesBlurred: params.facesBlurred || 0,
      pvcVinsRedacted: params.pvcVinsRedacted || 0,
      redactionTimeMs: params.redactionTimeMs || 0,
    },
    deviceMemoryGb: params.deviceMemoryOverride ?? 2.0,
  };
}

async function executeEdgeAiInferenceAsync(
  params: OpticalAndSpeechTriageParams,
  t0: number
): Promise<EdgeAiTriageResult & EdgeVLMAnalysis> {
  const rawTranscript = params.voiceTranscript ? params.voiceTranscript.trim() : "";
  const initialCategory: IncidentCategory = params.category || "EC8A_Posted_Clean";

  const detection = detectLanguage(rawTranscript, params.language);
  const translation = translateToEnglish(rawTranscript, params.language);
  const textAnalysis = categorizeIncidentFromText(rawTranscript, params.language);

  const voiceTranscriptText = rawTranscript || "No voice note recorded.";
  const englishTranslationText =
    translation.translation.trim() ||
    (rawTranscript ? rawTranscript : "Observation logged without voice transcript.");
  const detectedLang = detection.language;

  const gating = evaluateDeviceCapabilityGating(
    params.deviceMemoryOverride,
    params.hasWebGpuOverride
  );

  if (params.simulateTimeout) {
    return createTimeoutFallbackResult(params, t0);
  }

  if (gating.memoryGated) {
    const taxonomy = ELECTORAL_ACT_TAXONOMY[initialCategory];
    return {
      executionTier: "Manual_Review_Fallback",
      opticalCategory: initialCategory,
      opticalConfidence: 0.0,
      voiceTranscript:
        rawTranscript || "Manual observer notes submitted during offline fallback",
      detectedLanguage: detectedLang,
      englishTranslation:
        englishTranslationText || "Manual observer notes submitted during offline fallback",
      requiresManualReview: true,
      modelMetrics: {
        inferenceTimeMs: 0.0,
        memoryGated: true,
      },
      incident_category: initialCategory,
      observational_label: "Device Capability Gated (RAM < 2.0GB) — Manual Review Required",
      confidence: 0.0,
      lowConfidenceFallback: true,
      estimated_crowd_density: "Low",
      ec8a_form_detected: false,
      electoral_act_section: taxonomy.electoralActSection,
      voice_language: (detectedLang as SupportedLanguage) || params.language || "English",
      voice_transcript:
        rawTranscript || "Manual observer notes submitted during offline fallback",
      english_translation:
        englishTranslationText || "Manual observer notes submitted during offline fallback",
      pii_redaction: {
        facesBlurred: params.facesBlurred || 0,
        pvcVinsRedacted: params.pvcVinsRedacted || 0,
        redactionTimeMs: params.redactionTimeMs || 0,
      },
      deviceMemoryGb: params.deviceMemoryOverride ?? 1.5,
    };
  }

  const metrics = params.opticalMetrics || {
    meanLuminance: 120,
    edgeDensity: 0.12,
    documentRectDetected: false,
  };

  let opticalConfidence: number;
  let predictedCategory: IncidentCategory = initialCategory;

  if (metrics.meanLuminance < 10) {
    opticalConfidence = 0.22;
    predictedCategory =
      textAnalysis.matchedKeywords.length > 0 ? textAnalysis.category : initialCategory;
  } else if (metrics.meanLuminance > 245) {
    opticalConfidence = 0.15;
    predictedCategory = initialCategory;
  } else {
    const onnxResult = await runOnnxTriageInference(
      metrics,
      textAnalysis,
      !!params.hasWebGpuOverride
    );
    opticalConfidence = onnxResult.opticalConfidence;
    predictedCategory = onnxResult.predictedCategory;
  }

  const requiresManualReview =
    opticalConfidence < 0.60 ||
    gating.requiresManualReview ||
    gating.allowedTier === "Manual_Review_Fallback";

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
    ? `Supervisor Manual Review Required (Optical Confidence ${Math.round(
        opticalConfidence * 100
      )}% < 60% — ${taxonomy.shortTitle})`
    : taxonomy.observationalLabel;

  return {
    executionTier: gating.allowedTier,
    opticalCategory: predictedCategory,
    opticalConfidence,
    voiceTranscript: voiceTranscriptText,
    detectedLanguage: detectedLang,
    englishTranslation: englishTranslationText,
    requiresManualReview,
    modelMetrics: {
      inferenceTimeMs: inferenceDurationMs,
      memoryGated: gating.memoryGated,
    },
    incident_category: predictedCategory,
    observational_label: observationalLabel,
    confidence: opticalConfidence,
    lowConfidenceFallback: requiresManualReview,
    estimated_crowd_density: crowdDensity,
    ec8a_form_detected:
      metrics.documentRectDetected || predictedCategory === "EC8A_Posted_Clean",
    electoral_act_section: taxonomy.electoralActSection,
    voice_language: (detectedLang as SupportedLanguage) || params.language || "English",
    voice_transcript: voiceTranscriptText,
    english_translation: englishTranslationText,
    pii_redaction: {
      facesBlurred: params.facesBlurred || 0,
      pvcVinsRedacted: params.pvcVinsRedacted || 0,
      redactionTimeMs: params.redactionTimeMs || 0,
    },
    deviceMemoryGb: params.deviceMemoryOverride ?? 4.0,
  };
}

function executeEdgeAiInferenceSync(
  params: OpticalAndSpeechTriageParams,
  t0: number
): EdgeAiTriageResult & EdgeVLMAnalysis {
  const rawTranscript = params.voiceTranscript ? params.voiceTranscript.trim() : "";
  const initialCategory: IncidentCategory = params.category || "EC8A_Posted_Clean";

  const detection = detectLanguage(rawTranscript, params.language);
  const translation = translateToEnglish(rawTranscript, params.language);
  const textAnalysis = categorizeIncidentFromText(rawTranscript, params.language);

  const voiceTranscriptText = rawTranscript || "No voice note recorded.";
  const englishTranslationText =
    translation.translation.trim() ||
    (rawTranscript ? rawTranscript : "Observation logged without voice transcript.");
  const detectedLang = detection.language;

  const gating = evaluateDeviceCapabilityGating(
    params.deviceMemoryOverride,
    params.hasWebGpuOverride
  );

  if (params.simulateTimeout) {
    return createTimeoutFallbackResult(params, t0);
  }

  if (gating.memoryGated) {
    const taxonomy = ELECTORAL_ACT_TAXONOMY[initialCategory];
    return {
      executionTier: "Manual_Review_Fallback",
      opticalCategory: initialCategory,
      opticalConfidence: 0.0,
      voiceTranscript:
        rawTranscript || "Manual observer notes submitted during offline fallback",
      detectedLanguage: detectedLang,
      englishTranslation:
        englishTranslationText || "Manual observer notes submitted during offline fallback",
      requiresManualReview: true,
      modelMetrics: {
        inferenceTimeMs: 0.0,
        memoryGated: true,
      },
      incident_category: initialCategory,
      observational_label: "Device Capability Gated (RAM < 2.0GB) — Manual Review Required",
      confidence: 0.0,
      lowConfidenceFallback: true,
      estimated_crowd_density: "Low",
      ec8a_form_detected: false,
      electoral_act_section: taxonomy.electoralActSection,
      voice_language: (detectedLang as SupportedLanguage) || params.language || "English",
      voice_transcript:
        rawTranscript || "Manual observer notes submitted during offline fallback",
      english_translation:
        englishTranslationText || "Manual observer notes submitted during offline fallback",
      pii_redaction: {
        facesBlurred: params.facesBlurred || 0,
        pvcVinsRedacted: params.pvcVinsRedacted || 0,
        redactionTimeMs: params.redactionTimeMs || 0,
      },
      deviceMemoryGb: params.deviceMemoryOverride ?? 1.5,
    };
  }

  const metrics = params.opticalMetrics || {
    meanLuminance: 120,
    edgeDensity: 0.12,
    documentRectDetected: false,
  };

  let opticalConfidence: number;
  let predictedCategory: IncidentCategory = initialCategory;

  if (metrics.meanLuminance < 10) {
    opticalConfidence = 0.22;
    predictedCategory =
      textAnalysis.matchedKeywords.length > 0 ? textAnalysis.category : initialCategory;
  } else if (metrics.meanLuminance > 245) {
    opticalConfidence = 0.15;
    predictedCategory = initialCategory;
  } else {
    const directResult = runDirectSoftmaxInference(metrics, textAnalysis);
    opticalConfidence = directResult.opticalConfidence;
    predictedCategory = directResult.predictedCategory;
  }

  const requiresManualReview =
    opticalConfidence < 0.60 ||
    gating.requiresManualReview ||
    gating.allowedTier === "Manual_Review_Fallback";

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
    ? `Supervisor Manual Review Required (Optical Confidence ${Math.round(
        opticalConfidence * 100
      )}% < 60% — ${taxonomy.shortTitle})`
    : taxonomy.observationalLabel;

  return {
    executionTier: gating.allowedTier,
    opticalCategory: predictedCategory,
    opticalConfidence,
    voiceTranscript: voiceTranscriptText,
    detectedLanguage: detectedLang,
    englishTranslation: englishTranslationText,
    requiresManualReview,
    modelMetrics: {
      inferenceTimeMs: inferenceDurationMs,
      memoryGated: gating.memoryGated,
    },
    incident_category: predictedCategory,
    observational_label: observationalLabel,
    confidence: opticalConfidence,
    lowConfidenceFallback: requiresManualReview,
    estimated_crowd_density: crowdDensity,
    ec8a_form_detected:
      metrics.documentRectDetected || predictedCategory === "EC8A_Posted_Clean",
    electoral_act_section: taxonomy.electoralActSection,
    voice_language: (detectedLang as SupportedLanguage) || params.language || "English",
    voice_transcript: voiceTranscriptText,
    english_translation: englishTranslationText,
    pii_redaction: {
      facesBlurred: params.facesBlurred || 0,
      pvcVinsRedacted: params.pvcVinsRedacted || 0,
      redactionTimeMs: params.redactionTimeMs || 0,
    },
    deviceMemoryGb: params.deviceMemoryOverride ?? 4.0,
  };
}

/**
 * Asynchronous ONNX Web / Transformers.js edge triage entrypoint.
 * Executes real client-side ONNX Runtime Web tensor inference session with an unconditional 5000ms timeout guardrail.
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
    if (typeof (timer as any)?.unref === "function") {
      (timer as any).unref();
    }
  });

  try {
    const result = await Promise.race([
      executeEdgeAiInferenceAsync(params, t0),
      timeoutPromise,
    ]);
    return result;
  } catch {
    return createTimeoutFallbackResult(params, t0);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

/**
 * Synchronous dual-compatible optical and voice triage classifier.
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
  return executeEdgeAiInferenceSync(params, t0);
}
