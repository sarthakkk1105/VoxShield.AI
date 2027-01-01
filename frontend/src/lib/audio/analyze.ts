import { downsampleTo16k } from "./downsample";

export interface AudioQuality {
  durationSec: number;
  sampleRate: number;
  channels: number;
  samples: number;
  peakLinear: number;
  peakDbfs: number;
  rmsDbfs: number;
  crestFactorDb: number;
  clippedSamples: number;
  silenceRatio: number;
  dcOffset: number;
}

export interface WaveformPeak {
  min: number;
  max: number;
}

const EPS = 1e-9;

function toDbfs(linear: number): number {
  return 20 * Math.log10(Math.max(linear, EPS));
}

/** Mix an AudioBuffer down to a single mono Float32Array. */
export function mixToMono(buffer: AudioBuffer): Float32Array {
  const { length, numberOfChannels } = buffer;
  if (numberOfChannels === 1) return buffer.getChannelData(0).slice();
  const mono = new Float32Array(length);
  for (let ch = 0; ch < numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < length; i++) mono[i] += data[i];
  }
  const inv = 1 / numberOfChannels;
  for (let i = 0; i < length; i++) mono[i] *= inv;
  return mono;
}

/** Compute objective signal-quality diagnostics from mono Float32 PCM samples. */
export function computeAudioQuality(
  mono: Float32Array,
  sampleRate: number,
  channels = 1,
): AudioQuality {
  const n = mono.length;
  if (n === 0 || sampleRate <= 0) {
    return {
      durationSec: 0, sampleRate, channels, samples: 0,
      peakLinear: 0, peakDbfs: -180, rmsDbfs: -180, crestFactorDb: 0,
      clippedSamples: 0, silenceRatio: 1, dcOffset: 0,
    };
  }

  let sum = 0;
  let sumSq = 0;
  let peak = 0;
  let clipped = 0;
  const frameLen = Math.max(1, Math.round(sampleRate * 0.02)); // 20 ms frames
  let silentFrames = 0;
  let totalFrames = 0;

  for (let i = 0; i < n; i++) {
    const v = mono[i];
    const abs = Math.abs(v);
    sum += v;
    sumSq += v * v;
    if (abs > peak) peak = abs;
    if (abs >= 0.995) clipped++;
  }

  for (let start = 0; start < n; start += frameLen) {
    const end = Math.min(n, start + frameLen);
    let fSq = 0;
    for (let i = start; i < end; i++) fSq += mono[i] * mono[i];
    const fRms = Math.sqrt(fSq / Math.max(1, end - start));
    if (fRms < 0.008) silentFrames++;
    totalFrames++;
  }

  const rms = Math.sqrt(sumSq / n);
  const peakDbfs = toDbfs(peak);
  const rmsDbfs = toDbfs(rms);

  return {
    durationSec: n / sampleRate,
    sampleRate,
    channels,
    samples: n,
    peakLinear: peak,
    peakDbfs: Math.max(-96, peakDbfs),
    rmsDbfs: Math.max(-96, rmsDbfs),
    crestFactorDb: Math.max(0, peakDbfs - rmsDbfs),
    clippedSamples: clipped,
    silenceRatio: totalFrames > 0 ? silentFrames / totalFrames : 1,
    dcOffset: sum / n,
  };
}

/** Downsample mono samples into min/max buckets for crisp HTML5 Canvas waveforms. */
export function buildWaveformPeaks(mono: Float32Array, buckets: number): WaveformPeak[] {
  const count = Math.max(1, Math.floor(buckets));
  const peaks: WaveformPeak[] = new Array(count);
  const step = mono.length / count;

  for (let i = 0; i < count; i++) {
    const start = Math.floor(i * step);
    const end = Math.min(mono.length, Math.max(start + 1, Math.floor((i + 1) * step)));
    let min = 1;
    let max = -1;
    for (let j = start; j < end; j++) {
      const v = mono[j];
      if (v < min) min = v;
      if (v > max) max = v;
    }
    if (start >= mono.length) {
      min = 0;
      max = 0;
    }
    peaks[i] = { min, max };
  }
  return peaks;
}

/** Convert mono Float32 PCM at any sample rate into 16 kHz Int16 PCM ready for WS /ws/call. */
export function preparePcm16k(mono: Float32Array, sampleRate: number): Int16Array {
  return downsampleTo16k(mono, sampleRate);
}

/** Format duration in seconds as MM:SS.s */
export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00.0";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  const tenths = Math.floor((seconds % 1) * 10);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${tenths}`;
}

/** Format bytes concisely. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
