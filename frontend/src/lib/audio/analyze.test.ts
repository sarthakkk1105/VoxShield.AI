import { describe, expect, it } from "vitest";
import { buildWaveformPeaks, computeAudioQuality, formatDuration } from "./analyze";

describe("audio diagnostics", () => {
  it("detects silence ratio on zero buffer", () => {
    const z = new Float32Array(16000);
    const q = computeAudioQuality(z, 16000, 1);
    expect(q.durationSec).toBe(1);
    expect(q.silenceRatio).toBe(1);
    expect(q.clippedSamples).toBe(0);
    expect(q.peakLinear).toBe(0);
  });

  it("measures peak, rms, and clipping on loud sine wave", () => {
    const n = 16000;
    const x = new Float32Array(n);
    for (let i = 0; i < n; i++) x[i] = Math.sin((2 * Math.PI * 440 * i) / 16000);
    const q = computeAudioQuality(x, 16000, 1);
    expect(q.peakLinear).toBeCloseTo(1, 2);
    expect(q.peakDbfs).toBeCloseTo(0, 1);
    expect(q.rmsDbfs).toBeCloseTo(-3.01, 1);
    expect(q.silenceRatio).toBe(0);
    expect(q.clippedSamples).toBeGreaterThan(0);
  });

  it("builds waveform peak buckets of requested length", () => {
    const x = new Float32Array([0, 0.5, -0.4, 0.2, 0.9, -0.8, 0.1, 0]);
    const peaks = buildWaveformPeaks(x, 2);
    expect(peaks).toHaveLength(2);
    expect(peaks[0].max).toBeCloseTo(0.5);
    expect(peaks[0].min).toBeCloseTo(-0.4);
    expect(peaks[1].max).toBeCloseTo(0.9);
    expect(peaks[1].min).toBeCloseTo(-0.8);
  });

  it("formats durations concisely", () => {
    expect(formatDuration(0)).toBe("00:00.0");
    expect(formatDuration(72.34)).toBe("01:12.3");
  });
});
