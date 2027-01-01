"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft, Download, ShieldAlert, TriangleAlert } from "lucide-react";
import LevelPill from "@/components/LevelPill";
import { REQUEST_LABELS } from "@/components/levels";
import Timeline from "@/components/Timeline";
import { api, type Health } from "@/lib/api";
import { downloadCsv, downloadJson } from "@/lib/export";

type Detail = Awaited<ReturnType<typeof api.call>>;

export default function CallDetail() {
  const { id } = useParams<{ id: string }>();
  const [call, setCall] = useState<Detail | null>(null);
  const [health, setHealth] = useState<Health | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([api.call(id), api.health()])
      .then(([c, h]) => {
        if (!active) return;
        setCall(c);
        setHealth(h);
      })
      .catch(() => {
        if (!active) return;
        setError("This call report could not be loaded.");
      });
    return () => {
      active = false;
    };
  }, [id]);

  if (error) {
    return (
      <div className="stack">
        <Link href="/history" className="table-link row" style={{ gap: 6 }}>
          <ArrowLeft size={13} strokeWidth={1.75} />
          <span>Back to reports</span>
        </Link>
        <div className="banner error" role="alert">
          <TriangleAlert size={16} strokeWidth={1.75} />
          <span>{error}</span>
        </div>
      </div>
    );
  }

  if (!call || !health) {
    return (
      <div className="empty-state">
        <p className="empty-desc mono">Loading report #{id}…</p>
      </div>
    );
  }

  const rctx = call.windows.at(-1)?.r_ctx ?? 0;
  const thresholds = health.thresholds.map((t) => t - health.beta * rctx);

  const exportJson = () => {
    downloadJson(call, `voxshield-call-${call.id}.json`);
  };

  const exportCsv = () => {
    downloadCsv(
      ["t_sec", "speech", "R", "level", "p", "q_ema", "speaker_sim", "r_spk", "r_pro", "r_ctx"],
      call.windows.map((w) => [
        w.t.toFixed(1),
        w.speech,
        w.R !== null ? w.R.toFixed(2) : "",
        w.level ?? "",
        w.p !== null ? w.p.toFixed(4) : "",
        w.q !== null ? w.q.toFixed(4) : "",
        w.S !== null ? w.S.toFixed(4) : "",
        w.r_spk !== null ? w.r_spk.toFixed(4) : "",
        w.r_pro !== null ? w.r_pro.toFixed(4) : "",
        w.r_ctx.toFixed(4),
      ]),
      `voxshield-call-${call.id}-windows.csv`,
    );
  };

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <Link
            href="/history"
            className="table-link row"
            style={{ gap: 5, marginBottom: 6, width: "fit-content" }}
          >
            <ArrowLeft size={12} strokeWidth={1.75} aria-hidden="true" />
            <span>All reports</span>
          </Link>
          <h1 className="page-title">Call Report #{call.id}</h1>
          <p className="page-sub mono" style={{ fontSize: 12 }}>
            {new Date(call.started_at).toLocaleString()} · model {call.model_version}
          </p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn btn-secondary btn-sm" onClick={exportCsv}>
            <Download size={13} strokeWidth={1.75} aria-hidden="true" />
            <span>CSV Windows</span>
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={exportJson}>
            <Download size={13} strokeWidth={1.75} aria-hidden="true" />
            <span>JSON Report</span>
          </button>
        </div>
      </div>

      <section className="panel">
        <div className="panel-header">
          <h2 className="panel-title">Session Metadata</h2>
          <LevelPill level={call.max_level} />
        </div>
        <div className="kv-grid" style={{ borderTop: 0 }}>
          <div className="kv-item">
            <div className="kv-key">Source</div>
            <div className="kv-val">
              {call.source === "scenario"
                ? `Scenario: ${call.scenario_id}`
                : "Microphone / File"}
            </div>
          </div>
          <div className="kv-item">
            <div className="kv-key">Claimed caller</div>
            <div className="kv-val">{call.claimed_speaker ?? "Unknown"}</div>
          </div>
          <div className="kv-item">
            <div className="kv-key">Call context</div>
            <div className="kv-val">
              {call.context.known_caller ? "Known number" : "Unknown number"} ·{" "}
              {REQUEST_LABELS[call.context.request] ?? call.context.request} ·{" "}
              {call.context.urgency === "high" ? "urgent" : "normal"}
            </div>
          </div>
          <div className="kv-item">
            <div className="kv-key">Peak risk score</div>
            <div className="kv-val mono">
              {call.peak_R === null ? "—" : `${call.peak_R.toFixed(1)} / 100`}
            </div>
          </div>
          <div className="kv-item">
            <div className="kv-key">Highest tier</div>
            <div className="kv-val">
              <LevelPill level={call.max_level} />
            </div>
          </div>
          <div className="kv-item">
            <div className="kv-key">Final tier</div>
            <div className="kv-val">
              <LevelPill level={call.final_level} />
            </div>
          </div>
          <div className="kv-item">
            <div className="kv-key">First alert</div>
            <div className="kv-val mono">
              {call.first_alert_t === null ? "—" : `${call.first_alert_t.toFixed(1)} s`}
            </div>
          </div>
          <div className="kv-item">
            <div className="kv-key">Scored windows</div>
            <div className="kv-val mono">{call.windows.length}</div>
          </div>
        </div>
      </section>

      <section className="panel">
        <div className="panel-header">
          <h2 className="panel-title">Risk Score Timeline</h2>
        </div>
        <div className="panel-body">
          <Timeline history={call.windows} thresholds={thresholds} height={260} />
        </div>
      </section>

      <section className="panel">
        <div className="panel-header">
          <h2 className="panel-title">
            <ShieldAlert size={13} strokeWidth={1.75} aria-hidden="true" />
            <span>Escalated Incidents</span>
          </h2>
          <span className="mono" style={{ fontSize: 11, color: "var(--ink-subtle)" }}>
            {call.incidents.length} events
          </span>
        </div>
        <div className="panel-body tight">
          {call.incidents.length === 0 ? (
            <div className="empty-state" style={{ padding: "24px 16px" }}>
              <p className="empty-desc">No High or Critical alerts were raised during this call.</p>
            </div>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th className="num">Time</th>
                    <th>Tier</th>
                    <th className="num">Risk R</th>
                    <th>Recommended Action</th>
                  </tr>
                </thead>
                <tbody>
                  {call.incidents.map((i, k) => (
                    <tr key={k}>
                      <td className="num">{i.t.toFixed(1)} s</td>
                      <td>
                        <LevelPill level={i.level} />
                      </td>
                      <td className="num">{i.R.toFixed(0)}</td>
                      <td>{i.action}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {call.windows.length > 0 && (
        <section className="panel">
          <div className="panel-header">
            <h2 className="panel-title">Per-window Evidence Breakdown</h2>
            <span className="mono" style={{ fontSize: 11, color: "var(--ink-subtle)" }}>
              {call.windows.length} hops
            </span>
          </div>
          <div className="panel-body tight">
            <div className="table-wrap" style={{ maxHeight: 360, overflowY: "auto" }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th className="num">t</th>
                    <th>Speech</th>
                    <th className="num">R</th>
                    <th>Tier</th>
                    <th className="num">p</th>
                    <th className="num">q (EMA)</th>
                    <th className="num">Sim S</th>
                    <th className="num">r_spk</th>
                    <th className="num">r_pro</th>
                    <th className="num">r_ctx</th>
                  </tr>
                </thead>
                <tbody>
                  {call.windows.map((w) => (
                    <tr key={w.t}>
                      <td className="num">{w.t.toFixed(1)}s</td>
                      <td className="mono" style={{ fontSize: 11, color: "var(--ink-muted)" }}>
                        {w.speech ? "yes" : "no"}
                      </td>
                      <td className="num">{w.R === null ? "—" : w.R.toFixed(0)}</td>
                      <td>
                        <LevelPill level={w.level} />
                      </td>
                      <td className="num">{w.p === null ? "—" : w.p.toFixed(2)}</td>
                      <td className="num">{w.q === null ? "—" : w.q.toFixed(2)}</td>
                      <td className="num">{w.S === null ? "—" : w.S.toFixed(2)}</td>
                      <td className="num">{w.r_spk === null ? "—" : w.r_spk.toFixed(2)}</td>
                      <td className="num">{w.r_pro === null ? "—" : w.r_pro.toFixed(2)}</td>
                      <td className="num">{w.r_ctx.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
