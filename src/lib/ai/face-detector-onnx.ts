import type * as OrtType from "onnxruntime-web";

export interface DetectedFaceBox {
  id: string;
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  w: number; // normalized 0..1
  h: number; // normalized 0..1
  confidence: number;
  kind: "face";
}

const INPUT_WIDTH = 320;
const INPUT_HEIGHT = 240;
const DEFAULT_CONFIDENCE_THRESHOLD = 0.65;
const DEFAULT_NMS_IOU_THRESHOLD = 0.35;

let cachedFaceSession: OrtType.InferenceSession | null = null;
let cachedOrtModule: typeof OrtType | null = null;

async function loadOrtModule(): Promise<typeof OrtType | null> {
  if (cachedOrtModule) return cachedOrtModule;
  try {
    cachedOrtModule = await import("onnxruntime-web");
    return cachedOrtModule;
  } catch {
    return null;
  }
}

async function getOrInitUltraFaceSession(
  preferWebGpu = false
): Promise<OrtType.InferenceSession | null> {
  if (cachedFaceSession) return cachedFaceSession;
  const ort = await loadOrtModule();
  if (!ort?.InferenceSession) return null;

  try {
    const modelSource: string | Uint8Array =
      typeof window !== "undefined"
        ? "/models/ultraface-rfb-320.onnx"
        : await (async () => {
            const fs = await import("fs");
            const path = await import("path");
            const p = path.join(
              process.cwd(),
              "public",
              "models",
              "ultraface-rfb-320.onnx"
            );
            return new Uint8Array(fs.readFileSync(p));
          })();

    const providers = preferWebGpu ? ["webgpu", "wasm"] : ["wasm"];
    cachedFaceSession = await ort.InferenceSession.create(
      modelSource as never,
      { executionProviders: providers }
    );
    return cachedFaceSession;
  } catch (err) {
    console.warn("UltraFace-RFB-320 ONNX session initialization failed:", err);
    return null;
  }
}

function computeIoU(a: DetectedFaceBox, b: DetectedFaceBox): number {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w);
  const y2 = Math.min(a.y + a.h, b.y + b.h);
  const interW = Math.max(0, x2 - x1);
  const interH = Math.max(0, y2 - y1);
  const interArea = interW * interH;
  const unionArea = a.w * a.h + b.w * b.h - interArea;
  return unionArea > 0 ? interArea / unionArea : 0;
}

function nonMaxSuppression(
  boxes: DetectedFaceBox[],
  iouThreshold: number
): DetectedFaceBox[] {
  const sorted = [...boxes].sort((a, b) => b.confidence - a.confidence);
  const kept: DetectedFaceBox[] = [];

  for (const candidate of sorted) {
    const overlaps = kept.some(
      (existing) => computeIoU(existing, candidate) > iouThreshold
    );
    if (!overlaps) {
      kept.push(candidate);
    }
  }
  return kept;
}

/**
 * Builds [1, 3, 240, 320] NCHW Float32 tensor normalized with (pixel - 127) / 128
 * using nearest/bilinear resampling directly from an RGBA pixel buffer.
 */
export function preprocessRgbaForUltraFace(
  rgba: Uint8Array | Uint8ClampedArray,
  srcWidth: number,
  srcHeight: number
): Float32Array {
  const planeSize = INPUT_WIDTH * INPUT_HEIGHT;
  const tensorData = new Float32Array(3 * planeSize);

  const scaleX = srcWidth / INPUT_WIDTH;
  const scaleY = srcHeight / INPUT_HEIGHT;

  for (let y = 0; y < INPUT_HEIGHT; y++) {
    const sy = Math.min(srcHeight - 1, Math.floor((y + 0.5) * scaleY));
    for (let x = 0; x < INPUT_WIDTH; x++) {
      const sx = Math.min(srcWidth - 1, Math.floor((x + 0.5) * scaleX));
      const srcIdx = (sy * srcWidth + sx) * 4;
      const dstIdx = y * INPUT_WIDTH + x;

      tensorData[dstIdx] = (rgba[srcIdx] - 127.0) / 128.0;
      tensorData[planeSize + dstIdx] = (rgba[srcIdx + 1] - 127.0) / 128.0;
      tensorData[2 * planeSize + dstIdx] = (rgba[srcIdx + 2] - 127.0) / 128.0;
    }
  }
  return tensorData;
}

/**
 * Runs genuine offline neural face detection via UltraFace-RFB-320 ONNX (1.3 MB)
 * in onnxruntime-web (WebGPU/WASM), working across Chrome, Firefox, and Safari.
 */
export async function detectFacesWithUltraFaceOnnx(
  rgba: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
  options?: {
    confidenceThreshold?: number;
    nmsIouThreshold?: number;
    preferWebGpu?: boolean;
  }
): Promise<{
  boxes: DetectedFaceBox[];
  usedOnnx: boolean;
  inferenceTimeMs: number;
}> {
  const t0 = performance.now();
  const session = await getOrInitUltraFaceSession(options?.preferWebGpu ?? false);
  const ort = await loadOrtModule();

  if (!session || !ort) {
    return {
      boxes: [],
      usedOnnx: false,
      inferenceTimeMs: Number((performance.now() - t0).toFixed(1)),
    };
  }

  try {
    const inputData = preprocessRgbaForUltraFace(rgba, width, height);
    const inputTensor = new ort.Tensor("float32", inputData, [
      1,
      3,
      INPUT_HEIGHT,
      INPUT_WIDTH,
    ]);

    const outputs = await session.run({ input: inputTensor });
    const scores = outputs.scores?.data as Float32Array | undefined;
    const rawBoxes = outputs.boxes?.data as Float32Array | undefined;

    if (!scores || !rawBoxes) {
      return {
        boxes: [],
        usedOnnx: true,
        inferenceTimeMs: Number((performance.now() - t0).toFixed(1)),
      };
    }

    const confThresh = options?.confidenceThreshold ?? DEFAULT_CONFIDENCE_THRESHOLD;
    const iouThresh = options?.nmsIouThreshold ?? DEFAULT_NMS_IOU_THRESHOLD;
    const numPriors = Math.floor(scores.length / 2);
    const candidates: DetectedFaceBox[] = [];

    for (let i = 0; i < numPriors; i++) {
      const faceScore = scores[i * 2 + 1];
      if (faceScore >= confThresh) {
        const x1 = Math.max(0, Math.min(1, rawBoxes[i * 4]));
        const y1 = Math.max(0, Math.min(1, rawBoxes[i * 4 + 1]));
        const x2 = Math.max(0, Math.min(1, rawBoxes[i * 4 + 2]));
        const y2 = Math.max(0, Math.min(1, rawBoxes[i * 4 + 3]));
        const w = x2 - x1;
        const h = y2 - y1;
        if (w > 0.02 && h > 0.02) {
          // Slight 10% safety padding around detected bystander faces for stronger privacy
          const padX = w * 0.08;
          const padY = h * 0.08;
          const px = Math.max(0, x1 - padX);
          const py = Math.max(0, y1 - padY);
          const pw = Math.min(1 - px, w + padX * 2);
          const ph = Math.min(1 - py, h + padY * 2);
          candidates.push({
            id: `onnx-face-${i}`,
            x: px,
            y: py,
            w: pw,
            h: ph,
            confidence: Number(faceScore.toFixed(3)),
            kind: "face",
          });
        }
      }
    }

    const filtered = nonMaxSuppression(candidates, iouThresh).map((box, idx) => ({
      ...box,
      id: `onnx-face-${idx}`,
    }));

    return {
      boxes: filtered,
      usedOnnx: true,
      inferenceTimeMs: Number((performance.now() - t0).toFixed(1)),
    };
  } catch (err) {
    console.warn("UltraFace-RFB-320 ONNX inference error:", err);
    return {
      boxes: [],
      usedOnnx: false,
      inferenceTimeMs: Number((performance.now() - t0).toFixed(1)),
    };
  }
}
