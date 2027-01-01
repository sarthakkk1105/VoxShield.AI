"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Download,
  FileAudio,
  Pause,
  Play,
  RotateCcw,
  ScanLine,
  Square,
  TriangleAlert,
  Upload,
  Volume2,
  VolumeX,
} from "lucide-react";
import ContextControls from "@/components/ContextControls";
import EvidenceBars from "@/components/EvidenceBars";
import LevelPill from "@/components/LevelPill";
import RiskGauge from "@/components/RiskGauge";
import Timeline from "@/components/Timeline";
import WaveformCanvas from "@/components/WaveformCanvas";
import {
  api,
  rCtx,
  WS_URL,
  type CallContext,
  type Health,
  type Speaker,
} from "@/lib/api";
import {
  buildWaveformPeaks,
  computeAudioQuality,
  formatBytes,
  formatDuration,
  mixToMono,
  preparePcm16k,
  type AudioQuality,
  type WaveformPeak,
} from "@/lib/audio/analyze";
import type { Hop, Level, Summary } from "@/lib/callState";
import { downloadCsv, downloadJson } from "@/lib/export";

const DEFAULT_CTX: CallContext = { known_caller: false, request: "none", urgency: "low" };
const LEVEL_RANK: Record<Level, number> = { Low: 1, Moderate: 2, High: 3, Critical: 4 };

export default function AnalyzePage() {
  const [health, setHealth] = useState<Health | null>(null);
  const [speakers, setSpeakers] = useState<Speaker[]>([]);
  const [backendError, setBackendError] = useState<string | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [peaks, setPeaks] = useState<WaveformPeak[]>([]);
  const [quality, setQuality] = useState<AudioQuality | null>(null);
  const [mono16k, setMono16k] = useState<Int16Array | null>(null);
  const [decodeError, setDecodeError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  // Playback state
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);

  // Analysis state
  const [claimed, setClaimed] = useState("");
  const [ctx, setCtx] = useState<CallContext>(DEFAULT_CTX);
  const [analyzing, setAnalyzing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [hops, setHops] = useState<Hop[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [analysisMs, setAnalysisMs] = useState<number | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const cancelRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([api.health(), api.speakers()])
      .then(([h, sp]) => {
        if (!active) return;
        setHealth(h);
        setSpeakers(sp);
      })
      .catch(() => {
        if (!active) return;
        setBackendError(
          "Detection backend is offline. Local waveform inspection and audio quality diagnostics remain available.",
        );
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      cancelRef.current = true;
      wsRef.current?.close();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
  }, [audioUrl]);

  const loadFile = useCallback(async (f: File) => {
    setDecodeError(null);
    setAnalysisError(null);
    setHops([]);
    setSummary(null);
    setProgress(0);
    setAnalysisMs(null);
    setCurrentTime(0);
    setPlaying(false);

    if (audioUrl) URL.revokeObjectURL(audioUrl);
    const nextUrl = URL.createObjectURL(f);
    setFile(f);
    setAudioUrl(nextUrl);

    try {
      const arrayBuf = await f.arrayBuffer();
      const ctxAudio = new AudioContext();
      try {
        const decoded = await ctxAudio.decodeAudioData(arrayBuf.slice(0));
        const mono = mixToMono(decoded);
        setQuality(computeAudioQuality(mono, decoded.sampleRate, decoded.numberOfChannels));
        setPeaks(buildWaveformPeaks(mono, 320));
        setMono16k(preparePcm16k(mono, decoded.sampleRate));
      } finally {
        void ctxAudio.close();
      }
    } catch {
      setPeaks([]);
      setQuality(null);
      setMono16k(null);
      setDecodeError("This file could not be decoded as audio in the browser. Try WAV, MP3, OGG, FLAC, or M4A.");
    }
  }, [audioUrl]);

  const onDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer.files?.[0];
    if (f) void loadFile(f);
  };

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) void el.play();
    else el.pause();
  };

  const seekTo = (t: number) => {
    const el = audioRef.current;
    if (!el || !quality) return;
    const clamped = Math.max(0, Math.min(quality.durationSec, t));
    el.currentTime = clamped;
    setCurrentTime(clamped);
  };

  const stopPlayback = () => {
    const el = audioRef.current;
    if (!el) return;
    el.pause();
    el.currentTime = 0;
    setCurrentTime(0);
    setPlaying(false);
  };

  const toggleMute = () => {
    const el = audioRef.current;
    if (!el) return;
    el.muted = !muted;
    setMuted(!muted);
  };

  const changeRate = (rate: number) => {
    setPlaybackRate(rate);
    if (audioRef.current) audioRef.current.playbackRate = rate;
  };

  const runAnalysis = () => {
    if (!mono16k || mono16k.length === 0) return;
    cancelRef.current = false;
    setAnalyzing(true);
    setAnalysisError(null);
    setHops([]);
    setSummary(null);
    setProgress(0);
    const t0 = performance.now();

    const sock = new WebSocket(WS_URL);
    sock.binaryType = "arraybuffer";
    wsRef.current = sock;
    const chunkSize = 1600; // 100 ms at 16 kHz

    sock.onopen = () => {
      sock.send(
        JSON.stringify({
          type: "start",
          source: "mic",
          claimed_speaker_id: claimed ? Number(claimed) : null,
          context: ctx,
        }),
      );
    };

    sock.onmessage = async (e) => {
      const m = JSON.parse(e.data);
      if (m.type === "started") {
        // Stream 16 kHz PCM chunks sequentially over the existing WS /ws/call pipeline
        for (let i = 0; i < mono16k.length; i += chunkSize) {
          if (cancelRef.current || sock.readyState !== WebSocket.OPEN) break;
          const slice = mono16k.slice(i, Math.min(mono16k.length, i + chunkSize));
          sock.send(slice.buffer);
          setProgress(Math.min(98, Math.round(((i + slice.length) / mono16k.length) * 100)));
          // Yield briefly every few chunks so the UI stays responsive and server processes hops cleanly
          if ((i / chunkSize) % 4 === 0) {
            await new Promise((r) => setTimeout(r, 12));
          }
        }
        if (sock.readyState === WebSocket.OPEN) {
          sock.send(JSON.stringify({ type: "stop" }));
        }
      } else if (m.type === "hop") {
        setHops((prev) => [...prev, m as Hop]);
      } else if (m.type === "summary") {
        setSummary(m as Summary);
        setProgress(100);
        setAnalysisMs(Math.round(performance.now() - t0));
        setAnalyzing(false);
      } else if (m.type === "error") {
        setAnalysisError(m.message);
        setAnalyzing(false);
      }
    };

    sock.onerror = () => {
      setAnalysisError("Could not connect to the FastAPI detection WebSocket.");
      setAnalyzing(false);
    };
    sock.onclose = () => {
      setAnalyzing(false);
    };
  };

  const cancelAnalysis = () => {
    cancelRef.current = true;
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "stop" }));
    }
    setAnalyzing(false);
  };

  const resetAll = () => {
    cancelAnalysis();
    stopPlayback();
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    setFile(null);
    setAudioUrl(null);
    setPeaks([]);
    setQuality(null);
    setMono16k(null);
    setDecodeError(null);
    setHops([]);
    setSummary(null);
    setProgress(0);
    setAnalysisMs(null);
    setAnalysisError(null);
  };

  const peakHop = useMemo(() => {
    let best: Hop | null = null;
    for (const h of hops) {
      if (h.R !== null && (best === null || (best.R ?? -1) < h.R)) best = h;
    }
    return best ?? hops.at(-1) ?? null;
  }, [hops]);

  const thresholds = health
    ? health.thresholds.map((t) => t - health.beta * rCtx(health, ctx))
    : [25, 50, 75];

  const exportJsonReport = () => {
    if (!file) return;
    downloadJson(
      {
        exported_at: new Date().toISOString(),
        file: { name: file.name, size: file.size, type: file.type },
        quality,
        model_version: health?.model_version ?? null,
        context: ctx,
        analysis_duration_ms: analysisMs,
        summary,
        segments: hops,
      },
      `${file.name.replace(/\.[^.]+$/, "")}-voxshield-report.json`,
    );
  };

  const exportCsvReport = () => {
    if (!file || hops.length === 0) return;
    downloadCsv(
      ["t_sec", "speech", "R", "level", "p", "q_ema", "speaker_sim", "r_spk", "r_pro", "r_ctx", "proc_ms"],
      hops.map((h) => [
        h.t.toFixed(1),
        h.speech,
        h.R !== null ? h.R.toFixed(2) : "",
        h.level ?? "",
        h.p !== null ? h.p.toFixed(4) : "",
        h.q !== null ? h.q.toFixed(4) : "",
        h.S !== null ? h.S.toFixed(4) : "",
        h.r_spk !== null ? h.r_spk.toFixed(4) : "",
        h.r_pro !== null ? h.r_pro.toFixed(4) : "",
        h.r_ctx.toFixed(4),
        h.proc_ms,
      ]),
      `${file.name.replace(/\.[^.]+$/, "")}-segments.csv`,
    );
  };

  const worstTier = summary?.max_level ?? peakHop?.level ?? null;

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1 className="page-title">Audio Inspection</h1>
          <p className="page-sub">
            Upload recorded audio for waveform inspection, signal quality diagnostics, and
            segment-level voice authenticity scoring via the live backend engine.
          </p>
        </div>
        <div className="page-actions">
          {file && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={resetAll}>
              <RotateCcw size={13} strokeWidth={1.75} aria-hidden="true" />
              <span>Clear file</span>
            </button>
          )}
          {hops.length > 0 && (
            <>
              <button type="button" className="btn btn-secondary btn-sm" onClick={exportCsvReport}>
                <Download size={13} strokeWidth={1.75} aria-hidden="true" />
                <span>CSV</span>
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={exportJsonReport}>
                <Download size={13} strokeWidth={1.75} aria-hidden="true" />
                <span>JSON Report</span>
              </button>
            </>
          )}
        </div>
      </div>

      {backendError && (
        <div className="banner warn" role="status">
          <TriangleAlert size={16} strokeWidth={1.75} aria-hidden="true" />
          <span>{backendError}</span>
        </div>
      )}

      {decodeError && (
        <div className="banner error" role="alert">
          <TriangleAlert size={16} strokeWidth={1.75} aria-hidden="true" />
          <span>{decodeError}</span>
        </div>
      )}

      {analysisError && (
        <div className="banner error" role="alert">
          <TriangleAlert size={16} strokeWidth={1.75} aria-hidden="true" />
          <span>{analysisError}</span>
        </div>
      )}

      {!file ? (
        <section className="panel">
          <div className="panel-body">
            <div
              className={`dropzone ${dragging ? "dragging" : ""}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={onDrop}
              onClick={() => fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              aria-label="Upload audio file for inspection"
            >
              <Upload size={22} strokeWidth={1.6} style={{ color: "var(--accent-soft)" }} />
              <div style={{ fontSize: 14, fontWeight: 500, color: "var(--ink)" }}>
                Drop an audio file here, or click to select
              </div>
              <p className="hint mono">
                Supported formats: WAV, MP3, OGG, FLAC, M4A, WebM · Processed locally via Web Audio
                &amp; streamed over WS /ws/call
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept="audio/*"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void loadFile(f);
                  e.target.value = "";
                }}
              />
            </div>
          </div>
        </section>
      ) : (
        <div className="analyze-grid">
          {/* Left column: Waveform, playback, timeline, segments */}
          <div className="stack">
            <section className="panel">
              <div className="panel-header">
                <h2 className="panel-title">
                  <FileAudio size={13} strokeWidth={1.75} aria-hidden="true" />
                  <span>{file.name}</span>
                </h2>
                <span className="mono" style={{ fontSize: 11, color: "var(--ink-subtle)" }}>
                  {formatBytes(file.size)} · {file.type || "audio"}
                </span>
              </div>

              <div className="panel-body stack-sm">
                <WaveformCanvas
                  peaks={peaks}
                  duration={quality?.durationSec ?? 0}
                  currentTime={currentTime}
                  onSeek={seekTo}
                  segments={hops}
                  height={138}
                  ariaLabel={`Waveform of ${file.name}. Click to seek playback.`}
                />

                {audioUrl && (
                  <audio
                    ref={audioRef}
                    src={audioUrl}
                    preload="metadata"
                    onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                    onPlay={() => setPlaying(true)}
                    onPause={() => setPlaying(false)}
                    onEnded={() => setPlaying(false)}
                  />
                )}

                <div className="row-between">
                  <div className="row">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={togglePlay}
                      disabled={!audioUrl}
                      aria-label={playing ? "Pause audio" : "Play audio"}
                    >
                      {playing ? (
                        <Pause size={13} strokeWidth={2} />
                      ) : (
                        <Play size={13} strokeWidth={2} />
                      )}
                      <span>{playing ? "Pause" : "Play"}</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon"
                      onClick={stopPlayback}
                      aria-label="Stop and rewind"
                      title="Stop and rewind"
                    >
                      <Square size={13} strokeWidth={1.75} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon"
                      onClick={toggleMute}
                      aria-label={muted ? "Unmute" : "Mute"}
                      title={muted ? "Unmute" : "Mute"}
                    >
                      {muted ? <VolumeX size={14} strokeWidth={1.75} /> : <Volume2 size={14} strokeWidth={1.75} />}
                    </button>
                    <span className="mono" style={{ fontSize: 12, color: "var(--ink)" }}>
                      {formatDuration(currentTime)} / {formatDuration(quality?.durationSec ?? 0)}
                    </span>
                  </div>

                  <div className="row">
                    <label className="row" style={{ gap: 6, fontSize: 12, color: "var(--ink-muted)" }}>
                      <span className="mono">Speed</span>
                      <select
                        className="select"
                        style={{ width: 68, height: 28, fontSize: 12 }}
                        value={playbackRate}
                        onChange={(e) => changeRate(Number(e.target.value))}
                      >
                        <option value={0.75}>0.75×</option>
                        <option value={1}>1.0×</option>
                        <option value={1.25}>1.25×</option>
                        <option value={1.5}>1.5×</option>
                      </select>
                    </label>
                  </div>
                </div>
              </div>

              {quality && (
                <div className="kv-grid">
                  <div className="kv-item">
                    <div className="kv-key">Duration</div>
                    <div className="kv-val mono">{quality.durationSec.toFixed(2)} s</div>
                  </div>
                  <div className="kv-item">
                    <div className="kv-key">Sample rate</div>
                    <div className="kv-val mono">{(quality.sampleRate / 1000).toFixed(1)} kHz</div>
                  </div>
                  <div className="kv-item">
                    <div className="kv-key">Channels</div>
                    <div className="kv-val mono">{quality.channels === 1 ? "Mono (1)" : `Stereo (${quality.channels})`}</div>
                  </div>
                  <div className="kv-item">
                    <div className="kv-key">Peak / RMS</div>
                    <div className="kv-val mono">
                      {quality.peakDbfs.toFixed(1)} / {quality.rmsDbfs.toFixed(1)} dBFS
                    </div>
                  </div>
                  <div className="kv-item">
                    <div className="kv-key">Silence ratio</div>
                    <div className="kv-val mono">{(quality.silenceRatio * 100).toFixed(1)}%</div>
                  </div>
                  <div className="kv-item">
                    <div className="kv-key">Clipped samples</div>
                    <div
                      className="kv-val mono"
                      style={{ color: quality.clippedSamples > 0 ? "var(--uncertain)" : undefined }}
                    >
                      {quality.clippedSamples}
                    </div>
                  </div>
                </div>
              )}
            </section>

            {hops.length > 0 && (
              <section className="panel">
                <div className="panel-header">
                  <h2 className="panel-title">Segment Risk Curve</h2>
                  <span className="mono" style={{ fontSize: 11, color: "var(--ink-subtle)" }}>
                    {hops.length} windows analysed
                  </span>
                </div>
                <div className="panel-body">
                  <Timeline history={hops} thresholds={thresholds} height={220} />
                </div>
              </section>
            )}

            {hops.length > 0 && (
              <section className="panel">
                <div className="panel-header">
                  <h2 className="panel-title">Segment-level Results</h2>
                  <span className="hint">Click a row to seek waveform playback</span>
                </div>
                <div className="panel-body tight">
                  <div className="table-wrap" style={{ maxHeight: 340, overflowY: "auto" }}>
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th className="num">Window t</th>
                          <th>Speech</th>
                          <th className="num">Risk R</th>
                          <th>Classification</th>
                          <th className="num">Synth q</th>
                          <th className="num">Spk r</th>
                          <th className="num">Pro r</th>
                          <th className="num">ms</th>
                        </tr>
                      </thead>
                      <tbody>
                        {hops.map((h) => {
                          const active = Math.abs(currentTime - h.t) <= 0.4;
                          return (
                            <tr
                              key={h.t}
                              className={`clickable ${active ? "row-selected" : ""}`}
                              onClick={() => seekTo(Math.max(0, h.t - 0.5))}
                            >
                              <td className="num">{h.t.toFixed(1)}s</td>
                              <td className="mono" style={{ fontSize: 11, color: "var(--ink-muted)" }}>
                                {h.speech ? "yes" : "no"}
                              </td>
                              <td className="num">{h.R === null ? "—" : h.R.toFixed(0)}</td>
                              <td>
                                <LevelPill level={h.level} />
                              </td>
                              <td className="num">
                                {h.q === null ? "—" : `${(h.q * 100).toFixed(0)}%`}
                              </td>
                              <td className="num">
                                {h.r_spk === null ? "—" : `${(h.r_spk * 100).toFixed(0)}%`}
                              </td>
                              <td className="num">
                                {h.r_pro === null ? "—" : `${(h.r_pro * 100).toFixed(0)}%`}
                              </td>
                              <td className="num">{h.proc_ms.toFixed(0)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </section>
            )}
          </div>

          {/* Right column: Analysis controls & prominent classification result */}
          <div className="stack">
            <section className="panel">
              <div className="panel-header">
                <h2 className="panel-title">
                  <ScanLine size={13} strokeWidth={1.75} aria-hidden="true" />
                  <span>Detection Parameters</span>
                </h2>
              </div>
              <div className="panel-body stack-sm">
                <label className="field">
                  <span className="field-label">Claimed enrolled speaker</span>
                  <select
                    className="select"
                    value={claimed}
                    onChange={(e) => setClaimed(e.target.value)}
                    disabled={analyzing}
                  >
                    <option value="">Unknown / no speaker comparison</option>
                    {speakers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>

                <ContextControls value={ctx} onChange={setCtx} disabled={analyzing} />

                {analyzing ? (
                  <div className="stack-sm">
                    <div className="row-between mono" style={{ fontSize: 11, color: "var(--ink-muted)" }}>
                      <span>Streaming to WS /ws/call…</span>
                      <span>{progress}%</span>
                    </div>
                    <div className="progress-track">
                      <div className="progress-fill" style={{ width: `${progress}%` }} />
                    </div>
                    <button type="button" className="btn btn-danger btn-full" onClick={cancelAnalysis}>
                      <Square size={13} strokeWidth={2} />
                      <span>Cancel analysis</span>
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="btn btn-primary btn-full"
                    onClick={runAnalysis}
                    disabled={!mono16k || !!backendError}
                  >
                    <ScanLine size={15} strokeWidth={1.75} />
                    <span>Run Authenticity Analysis</span>
                  </button>
                )}

                {analysisMs !== null && summary && (
                  <div className="row-between mono" style={{ fontSize: 11, color: "var(--ink-muted)" }}>
                    <span>Completed in {(analysisMs / 1000).toFixed(2)} s</span>
                    <Link href={`/history/${summary.call_id}`} className="table-link">
                      Report #{summary.call_id} →
                    </Link>
                  </div>
                )}
              </div>
            </section>

            <section className="panel">
              <div className="panel-header">
                <h2 className="panel-title">Assessment Result</h2>
                {worstTier && <LevelPill level={worstTier} />}
              </div>
              <div className="panel-body stack">
                <RiskGauge
                  hop={peakHop}
                  statusText={analyzing ? "Analysing…" : "Ready to inspect"}
                  thresholds={thresholds}
                />
                <EvidenceBars hop={peakHop} weights={health?.weights} />
                {summary && worstTier && (
                  <p className="hint mono">
                    Peak tier rank {LEVEL_RANK[worstTier]}/4 · {summary.n_hops} hops evaluated
                    {summary.first_alert_t != null &&
                      ` · first alert at ${summary.first_alert_t.toFixed(1)} s`}
                  </p>
                )}
              </div>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
