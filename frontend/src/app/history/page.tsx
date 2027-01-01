"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Search,
  TriangleAlert,
} from "lucide-react";
import LevelPill from "@/components/LevelPill";
import { api, type CallRow } from "@/lib/api";
import { downloadCsv } from "@/lib/export";

type SortKey = "id" | "started_at" | "peak_R" | "first_alert_t";
type SortDir = "asc" | "desc";
const PAGE_SIZE = 15;

export default function HistoryPage() {
  const [calls, setCalls] = useState<CallRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [query, setQuery] = useState("");
  const [sourceFilter, setSourceFilter] = useState<"all" | "mic" | "scenario">("all");
  const [levelFilter, setLevelFilter] = useState<string>("all");
  const [sortKey, setSortKey] = useState<SortKey>("id");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [page, setPage] = useState(1);

  useEffect(() => {
    let active = true;
    api
      .calls()
      .then((c) => {
        if (!active) return;
        setCalls(c);
      })
      .catch(() => {
        if (!active) return;
        setError("The analysis server is not reachable at localhost:8765.");
      });
    return () => {
      active = false;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows = (calls ?? []).filter((c) => {
      if (sourceFilter !== "all" && c.source !== sourceFilter) return false;
      if (levelFilter !== "all" && (c.max_level ?? "None") !== levelFilter) return false;
      if (q) {
        const hay = `#${c.id} ${c.scenario_id ?? ""} ${c.claimed_speaker ?? ""} ${c.source} ${c.model_version}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    rows.sort((a, b) => {
      let av = 0;
      let bv = 0;
      if (sortKey === "id") {
        av = a.id;
        bv = b.id;
      } else if (sortKey === "started_at") {
        av = new Date(a.started_at).getTime();
        bv = new Date(b.started_at).getTime();
      } else if (sortKey === "peak_R") {
        av = a.peak_R ?? -1;
        bv = b.peak_R ?? -1;
      } else if (sortKey === "first_alert_t") {
        av = a.first_alert_t ?? Number.POSITIVE_INFINITY;
        bv = b.first_alert_t ?? Number.POSITIVE_INFINITY;
      }
      return sortDir === "asc" ? av - bv : bv - av;
    });
    return rows;
  }, [calls, query, sourceFilter, levelFilter, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(key);
      setSortDir(key === "first_alert_t" ? "asc" : "desc");
    }
    setPage(1);
  };

  const exportCsv = () => {
    downloadCsv(
      ["id", "started_at", "ended_at", "source", "scenario_id", "claimed_speaker", "peak_R", "max_level", "final_level", "first_alert_t", "model_version"],
      filtered.map((c) => [
        c.id,
        c.started_at,
        c.ended_at ?? "",
        c.source,
        c.scenario_id ?? "",
        c.claimed_speaker ?? "Unknown",
        c.peak_R !== null ? c.peak_R.toFixed(2) : "",
        c.max_level ?? "",
        c.final_level ?? "",
        c.first_alert_t !== null ? c.first_alert_t.toFixed(1) : "",
        c.model_version,
      ]),
      "voxshield-call-history.csv",
    );
  };

  const durationSec = (c: CallRow) => {
    if (!c.ended_at) return null;
    return Math.max(0, (new Date(c.ended_at).getTime() - new Date(c.started_at).getTime()) / 1000);
  };

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1 className="page-title">Reports &amp; History</h1>
          <p className="page-sub">
            Search, filter, sort, and export persisted call analyses and scenario evaluations.
          </p>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={exportCsv}
            disabled={filtered.length === 0}
          >
            <Download size={13} strokeWidth={1.75} aria-hidden="true" />
            <span>Export CSV ({filtered.length})</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="banner error" role="alert">
          <TriangleAlert size={16} strokeWidth={1.75} aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <section className="panel">
        <div className="panel-header">
          <div className="toolbar" style={{ width: "100%" }}>
            <div className="toolbar-search">
              <Search size={13} strokeWidth={1.75} aria-hidden="true" />
              <input
                type="search"
                className="input"
                placeholder="Search ID, scenario, caller, model…"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                aria-label="Search call reports"
              />
            </div>

            <select
              className="select"
              style={{ width: 150 }}
              value={sourceFilter}
              onChange={(e) => {
                setSourceFilter(e.target.value as "all" | "mic" | "scenario");
                setPage(1);
              }}
              aria-label="Filter by source"
            >
              <option value="all">All sources</option>
              <option value="mic">Microphone / File</option>
              <option value="scenario">Scenario</option>
            </select>

            <select
              className="select"
              style={{ width: 150 }}
              value={levelFilter}
              onChange={(e) => {
                setLevelFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by classification level"
            >
              <option value="all">All tiers</option>
              <option value="Low">Low</option>
              <option value="Moderate">Moderate</option>
              <option value="High">High</option>
              <option value="Critical">Critical</option>
              <option value="None">No speech</option>
            </select>
          </div>
        </div>

        <div className="panel-body tight">
          {calls === null && !error ? (
            <div className="empty-state">
              <p className="empty-desc mono">Loading call records…</p>
            </div>
          ) : filtered.length === 0 ? (
            <div className="empty-state">
              <p className="empty-title">No matching reports</p>
              <p className="empty-desc">
                {calls?.length === 0
                  ? "No calls have been analysed yet. Start a live monitoring session or upload an audio file."
                  : "Adjust your search or filter criteria."}
              </p>
              {calls?.length === 0 && (
                <Link href="/live" className="btn btn-primary btn-sm">
                  Start Live Monitoring
                </Link>
              )}
            </div>
          ) : (
            <>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>
                        <button type="button" className="sort-btn" onClick={() => toggleSort("id")}>
                          <span>ID</span>
                          <ArrowUpDown size={11} strokeWidth={1.75} />
                        </button>
                      </th>
                      <th>
                        <button
                          type="button"
                          className="sort-btn"
                          onClick={() => toggleSort("started_at")}
                        >
                          <span>Timestamp</span>
                          <ArrowUpDown size={11} strokeWidth={1.75} />
                        </button>
                      </th>
                      <th>Source</th>
                      <th>Claimed Caller</th>
                      <th>
                        <button
                          type="button"
                          className="sort-btn"
                          onClick={() => toggleSort("peak_R")}
                          style={{ marginLeft: "auto" }}
                        >
                          <span>Peak R</span>
                          <ArrowUpDown size={11} strokeWidth={1.75} />
                        </button>
                      </th>
                      <th>Highest Tier</th>
                      <th className="num">
                        <button
                          type="button"
                          className="sort-btn"
                          onClick={() => toggleSort("first_alert_t")}
                        >
                          <span>1st Alert</span>
                          <ArrowUpDown size={11} strokeWidth={1.75} />
                        </button>
                      </th>
                      <th className="num">Duration</th>
                      <th>Model</th>
                      <th style={{ textAlign: "right" }}>Report</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pageRows.map((c) => {
                      const dur = durationSec(c);
                      return (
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
                            {c.source === "scenario"
                              ? `Scenario: ${c.scenario_id}`
                              : "Microphone / File"}
                          </td>
                          <td style={{ fontSize: 12, color: "var(--ink-muted)" }}>
                            {c.claimed_speaker ?? "Unknown"}
                          </td>
                          <td className="num">{c.peak_R === null ? "—" : c.peak_R.toFixed(0)}</td>
                          <td>
                            <LevelPill level={c.max_level} />
                          </td>
                          <td className="num">
                            {c.first_alert_t === null ? "—" : `${c.first_alert_t.toFixed(1)}s`}
                          </td>
                          <td className="num">{dur === null ? "—" : `${dur.toFixed(1)}s`}</td>
                          <td className="mono" style={{ fontSize: 11, color: "var(--ink-subtle)" }}>
                            {c.model_version}
                          </td>
                          <td style={{ textAlign: "right" }}>
                            <Link
                              href={`/history/${c.id}`}
                              className="btn btn-secondary btn-sm"
                              aria-label={`View report for call #${c.id}`}
                            >
                              <ExternalLink size={12} strokeWidth={1.75} aria-hidden="true" />
                              <span>Open</span>
                            </Link>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="pagination">
                <span>
                  Showing {(safePage - 1) * PAGE_SIZE + 1}–
                  {Math.min(safePage * PAGE_SIZE, filtered.length)} of {filtered.length}
                </span>
                <div className="row">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    aria-label="Previous page"
                  >
                    <ChevronLeft size={13} strokeWidth={1.75} />
                  </button>
                  <span>
                    Page {safePage} / {totalPages}
                  </span>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    aria-label="Next page"
                  >
                    <ChevronRight size={13} strokeWidth={1.75} />
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
