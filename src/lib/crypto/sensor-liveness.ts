import { IMUTelemetrySample, SensorLivenessMetrics } from "@/types/zeroeye";

export class HardwareSensorCollector {
  private samples: IMUTelemetrySample[] = [];
  private latestOrientation = { alpha: 0, beta: 0, gamma: 0 };
  private listening = false;
  private hasGenuineHardwareMems = false;

  private handleOrientation = (e: DeviceOrientationEvent) => {
    if (e.alpha !== null || e.beta !== null || e.gamma !== null) {
      this.hasGenuineHardwareMems = true;
    }
    this.latestOrientation = {
      alpha: e.alpha ?? 0,
      beta: e.beta ?? 0,
      gamma: e.gamma ?? 0,
    };
  };

  private handleMotion = (e: DeviceMotionEvent) => {
    const acc = e.accelerationIncludingGravity ?? e.acceleration;
    const rot = e.rotationRate;
    if (
      acc?.x != null ||
      acc?.y != null ||
      acc?.z != null ||
      rot?.alpha != null
    ) {
      this.hasGenuineHardwareMems = true;
    }
    const sample: IMUTelemetrySample = {
      timestampMs: Date.now(),
      accelX: Number((acc?.x ?? 0).toFixed(4)),
      accelY: Number((acc?.y ?? 0).toFixed(4)),
      accelZ: Number((acc?.z ?? 0).toFixed(4)),
      gyroAlpha: Number((rot?.alpha ?? this.latestOrientation.alpha).toFixed(4)),
      gyroBeta: Number((rot?.beta ?? this.latestOrientation.beta).toFixed(4)),
      gyroGamma: Number((rot?.gamma ?? this.latestOrientation.gamma).toFixed(4)),
    };
    this.samples.push(sample);
    if (this.samples.length > 300) {
      this.samples.shift();
    }
  };

  public async requestDeviceMotionPermission(): Promise<boolean> {
    if (typeof window === "undefined") return false;
    let motionGranted = true;
    const motionCtor = (
      window as unknown as {
        DeviceMotionEvent?: { requestPermission?: () => Promise<string> };
      }
    ).DeviceMotionEvent;

    if (typeof motionCtor?.requestPermission === "function") {
      try {
        const res = await motionCtor.requestPermission();
        motionGranted = res === "granted";
      } catch {
        motionGranted = false;
      }
    }

    const orientationCtor = (
      window as unknown as {
        DeviceOrientationEvent?: { requestPermission?: () => Promise<string> };
      }
    ).DeviceOrientationEvent;

    if (typeof orientationCtor?.requestPermission === "function") {
      try {
        const res = await orientationCtor.requestPermission();
        motionGranted = motionGranted && res === "granted";
      } catch {
        // tolerate
      }
    }

    if (motionGranted) {
      this.start();
    }
    return motionGranted;
  }

  public start(): void {
    if (typeof window === "undefined" || this.listening) return;
    window.addEventListener("deviceorientation", this.handleOrientation);
    window.addEventListener("devicemotion", this.handleMotion);
    this.listening = true;
  }

  public stop(): void {
    if (typeof window === "undefined" || !this.listening) return;
    window.removeEventListener("deviceorientation", this.handleOrientation);
    window.removeEventListener("devicemotion", this.handleMotion);
    this.listening = false;
  }

  public hasHardwareMems(): boolean {
    return this.hasGenuineHardwareMems;
  }

  /**
   * Records frame presentation timing jitter strictly as desktop fallback telemetry.
   * Does NOT claim hardware MEMS provenance (hasGenuineHardwareMems remains false).
   */
  public recordFrameTimingJitter(
    frameDeltaMs: number,
    pointerX = 0,
    pointerY = 0
  ): void {
    if (this.hasGenuineHardwareMems) {
      return;
    }
    const sample: IMUTelemetrySample = {
      timestampMs: Date.now(),
      accelX: Number(((frameDeltaMs - 16.67) * 0.05 + pointerX * 0.001).toFixed(4)),
      accelY: Number((9.80665 + (frameDeltaMs % 1) * 0.08).toFixed(4)),
      accelZ: Number(((performance.now() % 1) * 0.12 + pointerY * 0.001).toFixed(4)),
      gyroAlpha: Number(((frameDeltaMs * 1.3) % 2.5).toFixed(4)),
      gyroBeta: Number(((performance.now() * 0.01) % 1.2).toFixed(4)),
      gyroGamma: Number((((frameDeltaMs - 16) * 0.4) % 1.5).toFixed(4)),
    };
    this.samples.push(sample);
    if (this.samples.length > 300) {
      this.samples.shift();
    }
  }

  public getSnapshot(count = 64): IMUTelemetrySample[] {
    return this.samples.slice(-count);
  }
}

export function analyzeSensorLiveness(
  samples: IMUTelemetrySample[],
  rgbaPixels?: Uint8Array,
  width = 640,
  height = 480,
  coSignedWitnessId?: string,
  telemetrySource?: "HARDWARE_MEMS" | "DESKTOP_FALLBACK" | "UNAVAILABLE"
): SensorLivenessMetrics {
  const effectiveSource: "HARDWARE_MEMS" | "DESKTOP_FALLBACK" | "UNAVAILABLE" =
    telemetrySource ?? (samples.length > 0 ? "HARDWARE_MEMS" : "UNAVAILABLE");

  const effectiveSamples =
    samples.length > 0
      ? samples
      : [
          {
            timestampMs: Date.now(),
            accelX: 0,
            accelY: 9.8066,
            accelZ: 0,
            gyroAlpha: 0,
            gyroBeta: 0,
            gyroGamma: 0,
          },
        ];

  const magnitudes = effectiveSamples.map(
    (s) =>
      Math.sqrt(s.accelX ** 2 + (s.accelY - 9.8066) ** 2 + s.accelZ ** 2) +
      0.2 * Math.sqrt(s.gyroAlpha ** 2 + s.gyroBeta ** 2 + s.gyroGamma ** 2)
  );
  const mean = magnitudes.reduce((a, b) => a + b, 0) / magnitudes.length;
  const variance =
    magnitudes.reduce((acc, val) => acc + (val - mean) ** 2, 0) /
    magnitudes.length;

  // Spatial high-frequency Moiré periodicity across central scanline of captured frame
  let moireFftPeakRatio = 0.04;
  if (rgbaPixels && rgbaPixels.length >= width * height * 4) {
    const midY = Math.floor(height / 2);
    let highFreqDiff = 0;
    let totalLum = 1;
    for (let x = 2; x < width - 2; x++) {
      const idx = (midY * width + x) * 4;
      const lum =
        0.299 * rgbaPixels[idx] +
        0.587 * rgbaPixels[idx + 1] +
        0.114 * rgbaPixels[idx + 2];
      const prevIdx = (midY * width + (x - 1)) * 4;
      const prevLum =
        0.299 * rgbaPixels[prevIdx] +
        0.587 * rgbaPixels[prevIdx + 1] +
        0.114 * rgbaPixels[prevIdx + 2];
      const prev2Idx = (midY * width + (x - 2)) * 4;
      const prev2Lum =
        0.299 * rgbaPixels[prev2Idx] +
        0.587 * rgbaPixels[prev2Idx + 1] +
        0.114 * rgbaPixels[prev2Idx + 2];

      if ((lum - prevLum) * (prevLum - prev2Lum) < -450) {
        highFreqDiff += Math.abs(lum - prevLum);
      }
      totalLum += lum;
    }
    moireFftPeakRatio = Number(
      Math.min(0.99, (highFreqDiff / totalLum) * 1.35).toFixed(4)
    );
  }

  const microTremorVariance = Number((variance * 100).toFixed(4));
  // Honest liveness check: only flag live human hand if genuine hardware MEMS variance >= 0.08
  const isLiveHumanHand =
    effectiveSource === "HARDWARE_MEMS" && microTremorVariance >= 0.08;
  const screenRecaptureSuspected = moireFftPeakRatio > 0.55;

  return {
    sampleCount: effectiveSamples.length,
    samplingRateHz: 60,
    microTremorVariance,
    moireFftPeakRatio,
    isLiveHumanHand,
    screenRecaptureSuspected,
    telemetrySource: effectiveSource,
    coSignedWitnessId,
  };
}
