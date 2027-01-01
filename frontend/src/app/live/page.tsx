"use client";
import Link from "next/link";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import {
  Activity,
  Download,
  Mic,
  MicOff,
  Play,
  Radar,
  ShieldAlert,
  Square,
  TriangleAlert,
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
  type Scenario,
  type Speaker,
} from "@/lib/api";
import { formatDuration } from "@/lib/audio/analyze";
import { micErrorText, startMic, type MicHandle } from "@/lib/audio/mic";
import { callReducer, initialCallState, type Hop, type Level } from "@/lib/callState";
import { downloadJson } from "@/lib/export";

const DEFAULT_CTX: CallContext = { known_caller: true, request: "none", urgency: "low" };

interface EventEntry {
  id: number;
  elapsed: string;
  kind: "sys" | "ok" | "warn" | "alert";
  message: string;
}

export default function LivePage() {
  const [state, dispatch] = useReducer(callReducer, initialCallState);
  const [health, setHealth] = useState<Health | null>(null);
  const [backendError, setBackendError] = useState<string | null>(null);
  const [speakers, setSpeakers] = useState<Speaker[]>([]);
  const [scenarios, setScenarios] = useState<Scenario[]>([]);
  const [source, setSource] = useState<string>("mic");
  const [claimed, setClaimed] = useState<string>("");
  const [ctx, setCtx] = useState<CallContext>(DEFAULT_CTX);

  const [elapsedSec, setElapsedSec] = useState(0);
  const [micStatus, setMicStatus] = useState<"idle" | "active" | "denied" | "scenario">("idle");
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);
  const [events, setEvents] = useState<EventEntry[]>([]);

  const ws = useRef<WebSocket | null>(null);
  const mic = useRef<MicHandle | null>(null);
  const startedAtRef = useRef<number | null>(null);
  const prevLevelRef = useRef<Level | null>(null);
  const eventSeqRef = useRef(0);

  const pushEvent = useCallback((kind: EventEntry["kind"], message: string, tSec?: number) => {
    const t =
      tSec !== undefined
        ? formatDuration(tSec)
        : startedAtRef.current !== null
        ? formatDuration((Date.now() - startedAtRef.current) / 1000)
        : "00:00.0";
    eventSeqRef.current += 1;
    setEvents((prev) => [{ id: eventSeqRef.current, elapsed: t, kind, message }, ...prev].slice(0, 80));
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([api.health(), api.speakers(), api.scenarios()])
      .then(([h, sp, sc]) => {
        if (!active) return;
        setHealth(h);
        setSpeakers(sp);
        setScenarios(sc);
      })
      .catch(() => {
        if (!active) return;
        setBackendError(
          "The analysis server is not reachable at localhost:8765. Start it with scripts/run_demo.sh.",
        );
      });
    return () => {
      active = false;
    };
  }, []);

  const cleanup = useCallback(() => {
    mic.current?.stop();
    mic.current = null;
    setAnalyser(null);
  }, []);

  useEffect(() => {
    return () => {
      cleanup();
      ws.current?.close();
    };
  }, [cleanup]);

  // Real elapsed monitoring clock
  useEffect(() => {
    if (state.status !== "live") return;
    const id = window.setInterval(() => {
      if (startedAtRef.current !== null) {
        setElapsedSec((Date.now() - startedAtRef.current) / 1000);
      }
    }, 100);
    return () => window.clearInterval(id);
  }, [state.status]);

  const pickSource = (v: string) => {
    setSource(v);
    const sc = scenarios.find((s) => s.id === v);
    if (sc) {
      setCtx(sc.context);
      const sp = speakers.find((s) => s.name === sc.claimed_speaker);
      setClaimed(sp ? String(sp.id) : "");
    }
  };

  const start = () => {
    setEvents([]);
    setElapsedSec(0);
    prevLevelRef.current = null;
    startedAtRef.current = Date.now();
    dispatch({ type: "connecting" });
    pushEvent("sys", `Connecting to ${WS_URL}`, 0);

    const sock = new WebSocket(WS_URL);
    sock.binaryType = "arraybuffer";
    ws.current = sock;

    sock.onopen = () => {
      sock.send(
        JSON.stringify({
          type: "start",
          source: source === "mic" ? "mic" : "scenario",
          scenario_id: source === "mic" ? undefined : source,
          claimed_speaker_id: claimed ? Number(claimed) : null,
          context: ctx,
        }),
      );
    };

    sock.onmessage = async (e) => {
      const m = JSON.parse(e.data);
      if (m.type === "started") {
        startedAtRef.current = Date.now();
        dispatch({ type: "started", call_id: m.call_id, model_version: m.model_version });
        pushEvent("ok", `Session #${m.call_id} started (model ${m.model_version})`, 0);

        if (source === "mic") {
          try {
            const handle = await startMic((pcm) => {
              if (sock.readyState === WebSocket.OPEN) sock.send(pcm.buffer);
            });
            mic.current = handle;
            setAnalyser(handle.analyser ?? null);
            setMicStatus("active");
            pushEvent("ok", `Microphone active (${(handle.rate / 1000).toFixed(1)} kHz → 16 kHz PCM)`);
          } catch (err) {
            setMicStatus("denied");
            const msg = micErrorText(err);
            dispatch({ type: "mic_error", message: msg });
            pushEvent("alert", msg);
            sock.send(JSON.stringify({ type: "stop" }));
          }
        } else {
          setMicStatus("scenario");
          pushEvent("sys", `Streaming scenario "${source}"`);
        }
      } else if (m.type === "hop") {
        const hop = m as Hop;
        dispatch({ type: "hop", hop });
        if (hop.level && hop.level !== prevLevelRef.current) {
          const kind =
            hop.level === "Critical" || hop.level === "High"
              ? "alert"
              : hop.level === "Moderate"
              ? "warn"
              : "ok";
          pushEvent(
            kind,
            `Tier → ${hop.level} (R=${hop.R?.toFixed(0) ?? "—"}, q=${hop.q !== null ? (hop.q * 100).toFixed(0) : "—"}%)`,
            hop.t,
          );
          prevLevelRef.current = hop.level;
        }
      } else if (m.type === "summary") {
        cleanup();
        setMicStatus("idle");
        dispatch({ type: "summary", summary: m });
        pushEvent(
          "sys",
          `Session ended · peak R=${m.peak_R?.toFixed(0) ?? "—"} (${m.max_level ?? "no speech"})`,
        );
      } else if (m.type === "error") {
        setMicStatus("idle");
        dispatch({ type: "ws_closed", message: m.message });
        pushEvent("alert", m.message);
      }
    };

    sock.onclose = () => {
      cleanup();
      setMicStatus("idle");
      dispatch({ type: "ws_closed" });
    };
    sock.onerror = () => {
      setMicStatus("idle");
      dispatch({ type: "ws_closed", message: "Could not connect to the analysis server." });
      pushEvent("alert", "WebSocket connection failed");
    };
  };

  const stop = () => {
    cleanup();
    setMicStatus("idle");
    if (ws.current?.readyState === WebSocket.OPEN) {
      ws.current.send(JSON.stringify({ type: "stop" }));
    }
  };

  const changeCtx = (c: CallContext) => {
    setCtx(c);
    if (state.status === "live" && ws.current?.readyState === WebSocket.OPEN) {
      ws.current.send(JSON.stringify({ type: "context", context: c }));
      pushEvent(
        "sys",
        `Context updated: ${c.known_caller ? "known" : "unknown"} · ${c.request} · ${c.urgency}`,
      );
    }
  };

  const exportSession = () => {
    downloadJson(
      {
        exported_at: new Date().toISOString(),
        call_id: state.callId,
        model_version: state.modelVersion ?? health?.model_version ?? null,
        source,
        context: ctx,
        summary: state.summary,
        hops: state.history,
        events,
      },
      `voxshield-live-session-${state.callId ?? "draft"}.json`,
    );
  };

  const live = state.status === "live" || state.status === "connecting";
  const thresholds = health
    ? health.thresholds.map((t) => t - health.beta * rCtx(health, ctx))
    : [25, 50, 75];
  const scenario = scenarios.find((s) => s.id === source);
  const suspicious = state.current?.level === "High" || state.current?.level === "Critical";

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1 className="page-title">Live Monitoring</h1>
          <p className="page-sub">
            Real-time security operations console streaming 16 kHz PCM over WebSocket with 0.5 s
            risk-fusion updates.
          </p>
        </div>
        <div className="page-actions">
          <span className="sys-chip" aria-label="Elapsed monitoring time">
            <Activity size={12} strokeWidth={1.75} aria-hidden="true" />
            <span>{formatDuration(elapsedSec)}</span>
          </span>
          <span className="sys-chip" aria-label="Microphone status">
            {micStatus === "active" ? (
              <Mic size={12} strokeWidth={1.75} style={{ color: "var(--authentic)" }} />
            ) : micStatus === "denied" ? (
              <MicOff size={12} strokeWidth={1.75} style={{ color: "var(--synthetic)" }} />
            ) : (
              <Radar size={12} strokeWidth={1.75} />
            )}
            <span>
              {micStatus === "active"
                ? "Mic Active"
                : micStatus === "denied"
                ? "Mic Denied"
                : micStatus === "scenario"
                ? "Scenario Stream"
                : "Standby"}
            </span>
          </span>
          {state.history.length > 0 && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={exportSession}>
              <Download size={13} strokeWidth={1.75} aria-hidden="true" />
              <span>Export JSON</span>
            </button>
          )}
        </div>
      </div>

      {backendError && (
        <div className="banner error" role="alert">
          <TriangleAlert size={16} strokeWidth={1.75} aria-hidden="true" />
          <span>{backendError}</span>
        </div>
      )}

      {state.error && (
        <div className="banner error" role="alert">
          <TriangleAlert size={16} strokeWidth={1.75} aria-hidden="true" />
          <span>{state.error}</span>
        </div>
      )}

      {suspicious && (
        <div className="banner error" role="alert">
          <ShieldAlert size={16} strokeWidth={1.75} aria-hidden="true" />
          <div>
            <strong>
              Suspicious voice alert ({state.current?.level} · R={state.current?.R?.toFixed(0)})
            </strong>
            <div style={{ fontSize: 12, color: "var(--ink-muted)", marginTop: 2 }}>
              {state.current?.action}
            </div>
          </div>
        </div>
      )}

      <div className="live-grid">
        {/* Control Rail */}
        <section className="panel">
          <div className="panel-header">
            <h2 className="panel-title">Session Controls</h2>
            <span className="mono" style={{ fontSize: 11, color: "var(--ink-subtle)" }}>
              {state.callId ? `#${state.callId}` : "idle"}
            </span>
          </div>
          <div className="panel-body stack-sm">
            <label className="field">
              <span className="field-label">Audio source</span>
              <select
                className="select"
                value={source}
                onChange={(e) => pickSource(e.target.value)}
                disabled={live}
              >
                <option value="mic">Microphone (live)</option>
                {scenarios.map((s) => (
                  <option key={s.id} value={s.id}>
                    Scenario: {s.title}
                  </option>
                ))}
              </select>
            </label>

            {scenario && <p className="hint">{scenario.description}</p>}

            <label className="field">
              <span className="field-label">Caller claims to be</span>
              <select
                className="select"
                value={claimed}
                onChange={(e) => setClaimed(e.target.value)}
                disabled={live}
              >
                <option value="">Unknown / not enrolled</option>
                {speakers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>

            <ContextControls value={ctx} onChange={changeCtx} />

            {live ? (
              <button type="button" className="btn btn-danger btn-full" onClick={stop}>
                <Square size={14} strokeWidth={2} aria-hidden="true" />
                <span>Stop Monitoring</span>
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary btn-full"
                onClick={start}
                disabled={!!backendError}
              >
                <Play size={14} strokeWidth={2} aria-hidden="true" />
                <span>Start Monitoring</span>
              </button>
            )}

            {state.summary && (
              <div
                style={{
                  borderTop: "1px solid var(--border-subtle)",
                  paddingTop: 12,
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                }}
              >
                <div className="row-between">
                  <span className="kv-key" style={{ margin: 0 }}>
                    Session summary
                  </span>
                  <LevelPill level={state.summary.max_level} />
                </div>
                <p className="hint mono">
                  Peak R: {state.summary.peak_R?.toFixed(0) ?? "—"} · Hops: {state.summary.n_hops}
                  {state.summary.first_alert_t != null &&
                    ` · First alert: ${state.summary.first_alert_t.toFixed(1)}s`}
                </p>
                {state.summary.proc_ms_p95 != null && (
                  <p className="hint mono">
                    Latency p50/p95: {state.summary.proc_ms_p50?.toFixed(0)}ms /{" "}
                    {state.summary.proc_ms_p95.toFixed(0)}ms
                  </p>
                )}
                <Link href={`/history/${state.summary.call_id}`} className="table-link">
                  Open stored report #{state.summary.call_id} →
                </Link>
              </div>
            )}
          </div>
        </section>

        {/* Monitoring Workspace */}
        <div className="stack">
          <section className="panel">
            <div className="panel-header">
              <h2 className="panel-title">Detection Status</h2>
              <span className="row" style={{ gap: 8 }}>
                <span
                  className={`status-dot ${
                    state.status === "live"
                      ? state.current?.speech
                        ? "ok"
                        : "warn"
                      : ""
                  }`}
                  aria-hidden="true"
                />
                <span className="mono" style={{ fontSize: 11, color: "var(--ink-muted)" }}>
                  {state.status === "live"
                    ? state.current?.speech
                      ? "Speech detected"
                      : "Waiting for speech"
                    : state.statusText}
                </span>
              </span>
            </div>

            <div className="panel-body status-split">
              <RiskGauge hop={state.current} statusText={state.statusText} thresholds={thresholds} />
              <EvidenceBars hop={state.current} weights={health?.weights} />
            </div>

            <div
              style={{
                padding: "12px 16px 14px",
                borderTop: "1px solid var(--border-subtle)",
              }}
            >
              <div className="row-between" style={{ marginBottom: 8 }}>
                <span className="kv-key" style={{ margin: 0 }}>
                  Live input waveform
                </span>
                <span className="mono" style={{ fontSize: 11, color: "var(--ink-subtle)" }}>
                  {micStatus === "active"
                    ? "Web Audio AnalyserNode · real-time"
                    : micStatus === "scenario"
                    ? "Server-side scenario playback (no local mic stream)"
                    : "Idle"}
                </span>
              </div>
              <WaveformCanvas
                analyser={analyser}
                active={micStatus === "active"}
                height={80}
                showRuler={false}
                ariaLabel="Live microphone audio waveform"
              />
            </div>
          </section>

          <section className="panel">
            <div className="panel-header">
              <h2 className="panel-title">Risk &amp; Synthetic Confidence Trend</h2>
              <span className="mono" style={{ fontSize: 11, color: "var(--ink-subtle)" }}>
                {state.current ? `last hop ${state.current.proc_ms} ms` : "waiting"}
              </span>
            </div>
            <div className="panel-body">
              <Timeline history={state.history} thresholds={thresholds} height={240} />
            </div>
          </section>

          <section className="panel">
            <div className="panel-header">
              <h2 className="panel-title">Detection Events</h2>
              <span className="mono" style={{ fontSize: 11, color: "var(--ink-subtle)" }}>
                {events.length} entries
              </span>
            </div>
            <div className="panel-body tight">
              {events.length === 0 ? (
                <div className="empty-state" style={{ padding: "24px 16px" }}>
                  <p className="empty-desc">
                    Timestamped session events, tier transitions, and context updates appear here
                    during active monitoring.
                  </p>
                </div>
              ) : (
                <div className="event-log" role="log" aria-live="polite">
                  {events.map((ev) => (
                    <div key={ev.id} className="event-row">
                      <span className="event-time">{ev.elapsed}</span>
                      <span className={`event-kind ${ev.kind}`}>{ev.kind}</span>
                      <span>{ev.message}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>
      </div>

      <p className="hint mono" style={{ textAlign: "right" }}>
        Model {health?.model_version ?? "—"} · device {health?.device ?? "—"} · hop 0.5 s / window
        2.0 s
      </p>
    </div>
  );
}
