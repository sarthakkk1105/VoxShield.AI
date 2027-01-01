"use client";
import { useEffect, useRef } from "react";
import type { Hop, Level } from "@/lib/callState";
import { formatDuration, type WaveformPeak } from "@/lib/audio/analyze";
import { useTheme } from "./ThemeProvider";

interface WaveformProps {
  /** Pre-computed peaks for static/uploaded audio inspection. */
  peaks?: WaveformPeak[];
  /** Total duration in seconds (for ruler and seek calculation). */
  duration?: number;
  /** Current playback cursor in seconds. */
  currentTime?: number;
  /** Seek callback when clicking or dragging on the canvas. */
  onSeek?: (timeSec: number) => void;
  /** Optional segment detections to tint regions of the waveform. */
  segments?: Hop[];
  /** Live Web Audio AnalyserNode for real-time mic waveform. */
  analyser?: AnalyserNode | null;
  /** Whether live stream is actively running (flat line when false). */
  active?: boolean;
  /** Height of the canvas in CSS pixels. */
  height?: number;
  /** Show compact time ruler beneath canvas. */
  showRuler?: boolean;
  /** Accessible label. */
  ariaLabel?: string;
}

function levelRgba(level: Level | null, isLight: boolean): string {
  if (!level) return "transparent";
  const alpha = isLight ? 0.14 : 0.16;
  switch (level) {
    case "Low":
      return `rgba(52, 211, 153, ${alpha})`;
    case "Moderate":
      return `rgba(234, 179, 8, ${alpha})`;
    case "High":
      return `rgba(251, 146, 60, ${alpha})`;
    case "Critical":
      return `rgba(248, 113, 113, ${alpha})`;
  }
}

export default function WaveformCanvas({
  peaks,
  duration = 0,
  currentTime = 0,
  onSeek,
  segments,
  analyser,
  active = false,
  height = 128,
  showRuler = true,
  ariaLabel = "Audio waveform visualization",
}: WaveformProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const { resolved } = useTheme();
  const isLight = resolved === "light";

  // Draw static / peaks waveform
  useEffect(() => {
    if (analyser !== undefined) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const draw = () => {
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(100, Math.floor(rect.width));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      canvas.style.height = `${height}px`;

      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const mid = height / 2;
      const idleColor = isLight ? "#9aa5ba" : "#475577";
      const playedColor = isLight ? "#3652cc" : "#8ca8ff";
      const centerColor = isLight ? "#d0d7e4" : "#29334d";
      const gridColor = isLight ? "#e8edf5" : "#171e30";

      // subtle vertical grid lines
      ctx.strokeStyle = gridColor;
      ctx.lineWidth = 1;
      for (let i = 1; i < 8; i++) {
        const x = Math.round((width * i) / 8) + 0.5;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
        ctx.stroke();
      }

      // segment detection overlays
      if (segments && segments.length > 0 && duration > 0) {
        for (const seg of segments) {
          if (!seg.level) continue;
          const x0 = Math.max(0, ((seg.t - 0.5) / duration) * width);
          const x1 = Math.min(width, (seg.t / duration) * width);
          ctx.fillStyle = levelRgba(seg.level, isLight);
          ctx.fillRect(x0, 0, Math.max(2, x1 - x0), height);
        }
      }

      // center axis line
      ctx.strokeStyle = centerColor;
      ctx.beginPath();
      ctx.moveTo(0, mid + 0.5);
      ctx.lineTo(width, mid + 0.5);
      ctx.stroke();

      if (peaks && peaks.length > 0) {
        const progressRatio = duration > 0 ? Math.max(0, Math.min(1, currentTime / duration)) : 0;
        const barCount = Math.min(peaks.length, Math.floor(width / 2));
        const step = width / barCount;
        const barW = Math.max(1, Math.min(2, step - 1));
        const amp = mid * 0.88;

        for (let i = 0; i < barCount; i++) {
          const pIdx = Math.floor((i / barCount) * peaks.length);
          const p = peaks[pIdx];
          const x = i * step;
          const yTop = mid - Math.max(0.02, p.max) * amp;
          const yBot = mid - Math.min(-0.02, p.min) * amp;
          const h = Math.max(2, yBot - yTop);
          ctx.fillStyle = i / barCount <= progressRatio ? playedColor : idleColor;
          ctx.fillRect(x, yTop, barW, h);
        }

        // playhead cursor
        if (duration > 0) {
          const px = Math.round(progressRatio * width) + 0.5;
          ctx.strokeStyle = isLight ? "#111827" : "#e8ecf8";
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(px, 0);
          ctx.lineTo(px, height);
          ctx.stroke();
        }
      }
    };

    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [peaks, duration, currentTime, segments, analyser, height, isLight]);

  // Draw live AnalyserNode waveform
  useEffect(() => {
    if (analyser === undefined) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    let raf = 0;
    const buf = analyser ? new Uint8Array(analyser.fftSize) : null;

    const render = () => {
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(100, Math.floor(rect.width));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
        canvas.width = width * dpr;
        canvas.height = height * dpr;
        canvas.style.height = `${height}px`;
      }

      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const mid = height / 2;
      ctx.strokeStyle = isLight ? "#e3e8f0" : "#1f273c";
      ctx.lineWidth = 1;
      for (let i = 1; i < 8; i++) {
        const x = Math.round((width * i) / 8) + 0.5;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
        ctx.stroke();
      }

      ctx.strokeStyle = isLight ? "#d0d7e4" : "#29334d";
      ctx.beginPath();
      ctx.moveTo(0, mid + 0.5);
      ctx.lineTo(width, mid + 0.5);
      ctx.stroke();

      if (analyser && buf && active) {
        analyser.getByteTimeDomainData(buf);
        ctx.strokeStyle = isLight ? "#3652cc" : "#8ca8ff";
        ctx.lineWidth = 1.75;
        ctx.beginPath();
        const slice = width / buf.length;
        for (let i = 0; i < buf.length; i++) {
          const v = (buf[i] - 128) / 128;
          const y = mid + v * mid * 0.85;
          if (i === 0) ctx.moveTo(0, y);
          else ctx.lineTo(i * slice, y);
        }
        ctx.stroke();
        raf = requestAnimationFrame(render);
      }
    };

    render();
    return () => {
      if (raf) cancelAnimationFrame(raf);
    };
  }, [analyser, active, height, isLight]);

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!onSeek || duration <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onSeek(ratio * duration);
  };

  return (
    <div className="wave-wrap">
      <canvas
        ref={canvasRef}
        className="wave-canvas"
        style={{ height, cursor: onSeek && duration > 0 ? "pointer" : "default" }}
        onClick={handleClick}
        role="img"
        aria-label={ariaLabel}
      />
      {showRuler && duration > 0 && (
        <div className="wave-ruler">
          <span>00:00.0</span>
          <span>{formatDuration(duration * 0.25)}</span>
          <span>{formatDuration(duration * 0.5)}</span>
          <span>{formatDuration(duration * 0.75)}</span>
          <span>{formatDuration(duration)}</span>
        </div>
      )}
    </div>
  );
}
