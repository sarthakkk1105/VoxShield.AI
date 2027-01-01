"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Activity,
  ArrowRight,
  Cpu,
  FileAudio,
  History,
  Radio,
  ShieldAlert,
  TriangleAlert,
} from "lucide-react";
import LevelPill from "@/components/LevelPill";
import { useTheme } from "@/components/ThemeProvider";
import { api, type CallRow, type Health, type IncidentRow, type Speaker } from "@/lib/api";

export default function DashboardPage() {
  const { resolved } = useTheme();
  const isLight = resolved === "light";

  const [health, setHealth] = useState<Health | null>(null);
  const [calls, setCalls] = useState<CallRow[] | null>(null);
  const [incidents, setIncidents] = useState<IncidentRow[]>([]);
  const [speakers, setSpeakers] = useState<Speaker[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    Promise.all([api.health(), api.calls(), api.incidents(), api.speakers()])
      .then(([h, c, inc, sp]) => {
        if (!active) return;
        setHealth(h);
        setCalls(c);
        setIncidents(inc);
        setSpeakers(sp);
        setError(null);
      })
      .catch(() => {
        if (!active) return;
        setError(
          "Unable to reach the FastAPI analysis server at localhost:8765. Start it with scripts/run_demo.sh.",
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const stats = useMemo(() => {
    const rows = calls ?? [];
    let authentic = 0;
    let uncertain = 0;
    let flagged = 0;
    for (const c of rows) {
      if (c.max_level === "Low") authentic++;
      else if (c.max_level === "Moderate") uncertain++;
      else if (c.max_level === "High" || c.max_level === "Critical") flagged++;
    }
    return { total: rows.length, authentic, uncertain, flagged };
  }, [calls]);

  // Real detection trend derived strictly from stored calls (most recent 16 in chronological order)
  const trendData = useMemo(() => {
    if (!calls || calls.length === 0) return [];
    return [...calls]
      .slice(0, 16)
      .reverse()
      .map((c) => ({
        label: `#${c.id}`,
        peak: c.peak_R === null ? 0 : +c.peak_R.toFixed(1),
        level: c.max_level ?? "None",
        source: c.source,
      }));
  }, [calls]);

  const reportEntries = useMemo(() => {
    if (!health?.report) return [];
    const r = health.report;
    const out: { label: string; value: string }[] = [];
    if (typeof r.fleurs_test_acc === "number")
      out.push({ label: "FLEURS test accuracy", value: `${r.fleurs_test_acc.toFixed(2)}%` });
    if (typeof r.fleurs_test_fpr === "number")
      out.push({ label: "FLEURS test FPR", value: `${r.fleurs_test_fpr.toFixed(2)}%` });
    if (typeof r.fleurs_test_eer === "number")
      out.push({ label: "FLEURS test EER", value: `${r.fleurs_test_eer.toFixed(3)}%` });
    if (typeof r.librispeech_specificity === "number")
      out.push({ label: "LibriSpeech specificity", value: `${r.librispeech_specificity.toFixed(2)}%` });
    if (typeof r.librispeech_clone_recall === "number")
      out.push({ label: "LibriSpeech clone recall", value: `${r.librispeech_clone_recall.toFixed(2)}%` });
    if (typeof r.fleurs_test_windows === "number")
      out.push({ label: "Evaluated windows", value: r.fleurs_test_windows.toLocaleString() });
    return out;
  }, [health]);

  const chartColors = {
    grid: isLight ? "#e3e8f0" : "#1f273c",
    axis: isLight ? "#667085" : "#6b7690",
    bar: isLight ? "#3652cc" : "#8ca8ff",
    tipBg: isLight ? "#ffffff" : "#0d1120",
    tipBorder: isLight ? "#d0d7e4" : "#29334d",
    tipText: isLight ? "#111827" : "#e8ecf8",
  };

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1 className="page-title">Security Overview</h1>
          <p className="page-sub">
            Live status, stored detection history, and active model configuration from the backend.
          </p>
        </div>
        <div className="page-actions">
          <Link href="/analyze" className="btn btn-secondary">
            <FileAudio size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>Analyze audio</span>
          </Link>
          <Link href="/live" className="btn btn-primary">
            <Radio size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>Start live monitoring</span>
          </Link>
        </div>
      </div>

      {error && (
        <div className="banner error" role="alert">
          <TriangleAlert size={16} strokeWidth={1.75} aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <section className="metric-strip" aria-label="Detection summary metrics">
        <div className="metric-cell">
          <span className="metric-label">Total analyses</span>
          <span className="metric-value">{loading ? "—" : stats.total}</span>
          <span className="metric-meta">Stored in local SQLite</span>
        </div>
        <div className="metric-cell">
          <span className="metric-label">Authentic (Low)</span>
          <span className="metric-value authentic">{loading ? "—" : stats.authentic}</span>
          <span className="metric-meta">Max tier stayed Low</span>
        </div>
        <div className="metric-cell">
          <span className="metric-label">Flagged (High / Critical)</span>
          <span className="metric-value synthetic">{loading ? "—" : stats.flagged}</span>
          <span className="metric-meta">
            {loading ? "—" : `${stats.uncertain} uncertain (Moderate)`}
          </span>
        </div>
        <div className="metric-cell">
          <span className="metric-label">Enrolled voices</span>
          <span className="metric-value">{loading ? "—" : speakers.length}</span>
          <span className="metric-meta">192-d ECAPA embeddings</span>
        </div>
      </section>

      <div className="dash-grid">
        <section className="panel">
          <div className="panel-header">
            <h2 className="panel-title">
              <Activity size={13} strokeWidth={1.75} aria-hidden="true" />
              <span>Peak risk by recent call</span>
            </h2>
            <span className="mono" style={{ fontSize: 11, color: "var(--ink-subtle)" }}>
              {trendData.length > 0 ? `last ${trendData.length} calls` : "no records"}
            </span>
          </div>
          <div className="panel-body">
            {trendData.length === 0 ? (
              <div className="empty-state" style={{ minHeight: 220 }}>
                <p className="empty-title">No detection history yet</p>
                <p className="empty-desc">
                  Peak risk scores appear here once calls or audio inspections are processed by the
                  backend.
                </p>
                <Link href="/live" className="btn btn-secondary btn-sm">
                  Start first session
                </Link>
              </div>
            ) : (
              <div style={{ width: "100%", height: 240 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={trendData} margin={{ top: 8, right: 8, left: -10, bottom: 0 }}>
                    <CartesianGrid stroke={chartColors.grid} strokeDasharray="2 2" vertical={false} />
                    <XAxis
                      dataKey="label"
                      stroke={chartColors.axis}
                      fontSize={11}
                      fontFamily="var(--mono)"
                    />
                    <YAxis
                      domain={[0, 100]}
                      ticks={[0, 25, 50, 75, 100]}
                      stroke={chartColors.axis}
                      fontSize={11}
                      fontFamily="var(--mono)"
                    />
                    <Tooltip
                      contentStyle={{
                        background: chartColors.tipBg,
                        border: `1px solid ${chartColors.tipBorder}`,
                        borderRadius: 4,
                        fontFamily: "var(--mono)",
                        fontSize: 12,
                        color: chartColors.tipText,
                      }}
                      formatter={(val, _name, props) => [
                        `${val} / 100 (${props?.payload?.level ?? "—"})`,
                        "Peak Risk R",
                      ]}
                    />
                    <Bar
                      dataKey="peak"
                      fill={chartColors.bar}
                      radius={[2, 2, 0, 0]}
                      isAnimationActive={false}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </section>

        <section className="panel">
          <div className="panel-header">
            <h2 className="panel-title">
              <Cpu size={13} strokeWidth={1.75} aria-hidden="true" />
              <span>Model &amp; system readiness</span>
            </h2>
            <span className="row" style={{ gap: 6 }}>
              <span
                className={`status-dot ${health ? "ok" : error ? "err" : "warn"}`}
                aria-hidden="true"
              />
              <span className="mono" style={{ fontSize: 11, color: "var(--ink-muted)" }}>
                {health ? "Ready" : error ? "Offline" : "Loading"}
              </span>
            </span>
          </div>

          <div className="kv-grid" style={{ borderTop: 0 }}>
            <div className="kv-item">
              <div className="kv-key">Model bundle</div>
              <div className="kv-val mono">{health?.model_version ?? "—"}</div>
            </div>
            <div className="kv-item">
              <div className="kv-key">Compute device</div>
              <div className="kv-val mono">{health?.device ?? "—"}</div>
            </div>
            <div className="kv-item">
              <div className="kv-key">Thresholds (M/H/C)</div>
              <div className="kv-val mono">
                {health ? health.thresholds.join(" / ") : "—"}
              </div>
            </div>
            <div className="kv-item">
              <div className="kv-key">Context shift β</div>
              <div className="kv-val mono">{health ? health.beta.toFixed(1) : "—"}</div>
            </div>
            {health?.weights && (
              <div className="kv-item" style={{ gridColumn: "1 / -1" }}>
                <div className="kv-key">Fusion weights (ws / wv / wp / wc)</div>
                <div className="kv-val mono">
                  {health.weights.ws.toFixed(2)} / {health.weights.wv.toFixed(2)} /{" "}
                  {health.weights.wp.toFixed(2)} / {health.weights.wc.toFixed(2)}
                </div>
              </div>
            )}
          </div>

          {reportEntries.length > 0 && (
            <>
              <div
                style={{
                  padding: "8px 16px",
                  borderBottom: "1px solid var(--border-subtle)",
                  fontFamily: "var(--mono)",
                  fontSize: 10,
                  letterSpacing: "0.08em",
                  textTransform: "uppercase",
                  color: "var(--ink-subtle)",
                  background: "var(--bg-secondary)",
                }}
              >
                Bundle evaluation (report.json)
              </div>
              <div className="kv-grid" style={{ borderTop: 0 }}>
                {reportEntries.map((item) => (
                  <div key={item.label} className="kv-item">
                    <div className="kv-key">{item.label}</div>
                    <div className="kv-val mono">{item.value}</div>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
      </div>

      <div className="dash-grid">
        <section className="panel">
          <div className="panel-header">
            <h2 className="panel-title">
              <History size={13} strokeWidth={1.75} aria-hidden="true" />
              <span>Recent analysis history</span>
            </h2>
            <Link href="/history" className="table-link row" style={{ gap: 4 }}>
              <span>View all</span>
              <ArrowRight size={12} strokeWidth={1.75} aria-hidden="true" />
            </Link>
          </div>
          <div className="panel-body tight">
            {!calls || calls.length === 0 ? (
              <div className="empty-state">
                <p className="empty-title">No calls recorded</p>
                <p className="empty-desc">
                  Start a live call or upload an audio file to inspect detections.
                </p>
              </div>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Started</th>
                      <th>Source</th>
                      <th>Caller</th>
                      <th className="num">Peak R</th>
                      <th>Level</th>
                    </tr>
                  </thead>
                  <tbody>
                    {calls.slice(0, 8).map((c) => (
                      <tr key={c.id}>
                        <td>
                          <Link href={`/history/${c.id}`} className="table-link">
                            #{c.id}
                          </Link>
                        </td>
                        <td className="mono" style={{ fontSize: 12, whiteSpace: "nowrap" }}>
                          {new Date(c.started_at).toLocaleString()}
                        </td>
                        <td style={{ fontSize: 12 }}>
                          {c.source === "scenario" ? `Scenario: ${c.scenario_id}` : "Microphone / File"}
                        </td>
                        <td style={{ fontSize: 12, color: "var(--ink-muted)" }}>
                          {c.claimed_speaker ?? "Unknown"}
                        </td>
                        <td className="num">{c.peak_R === null ? "—" : c.peak_R.toFixed(0)}</td>
                        <td>
                          <LevelPill level={c.max_level} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>

        <section className="panel">
          <div className="panel-header">
            <h2 className="panel-title">
              <ShieldAlert size={13} strokeWidth={1.75} aria-hidden="true" />
              <span>Recent incidents</span>
            </h2>
            <span className="mono" style={{ fontSize: 11, color: "var(--ink-subtle)" }}>
              {incidents.length} logged
            </span>
          </div>
          <div className="panel-body tight">
            {incidents.length === 0 ? (
              <div className="empty-state">
                <p className="empty-title">No High or Critical alerts</p>
                <p className="empty-desc">
                  Escalated incidents appear automatically whenever a session crosses High or
                  Critical thresholds.
                </p>
              </div>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Call</th>
                      <th className="num">t</th>
                      <th>Tier</th>
                      <th className="num">R</th>
                    </tr>
                  </thead>
                  <tbody>
                    {incidents.slice(0, 8).map((inc) => (
                      <tr key={inc.id}>
                        <td>
                          <Link href={`/history/${inc.call_id}`} className="table-link">
                            #{inc.call_id}
                          </Link>
                        </td>
                        <td className="num">{inc.t.toFixed(1)}s</td>
                        <td>
                          <LevelPill level={inc.level} />
                        </td>
                        <td className="num">{inc.R.toFixed(0)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
