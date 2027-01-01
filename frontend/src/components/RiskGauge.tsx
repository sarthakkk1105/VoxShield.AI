import type { Hop } from "@/lib/callState";
import LevelPill from "./LevelPill";
import { LEVEL_ASSESSMENT, LEVEL_CLASS } from "./levels";

export default function RiskGauge({
  hop,
  statusText,
  thresholds = [25, 50, 75],
}: {
  hop: Hop | null;
  statusText: string;
  thresholds?: number[];
}) {
  const R = hop?.R ?? null;
  const lv = hop?.level ?? null;
  const cls = lv ? LEVEL_CLASS[lv] : "";
  const pct = R === null ? 0 : Math.max(0, Math.min(100, R));

  return (
    <div
      className="risk-readout"
      role="status"
      aria-live="polite"
      aria-label={R === null ? statusText : `Risk score ${R.toFixed(0)} of 100, ${lv}`}
    >
      <div className="risk-top">
        <div className="risk-score-block">
          <span className={`risk-num ${cls}`}>{R === null ? "—" : R.toFixed(0)}</span>
          <span className="risk-denom">/ 100 RISK</span>
        </div>
        {lv ? (
          <LevelPill level={lv} label={`${lv} · ${LEVEL_ASSESSMENT[lv]}`} />
        ) : (
          <span className="level-tag neutral">{statusText}</span>
        )}
      </div>

      <div className="risk-bar-wrap">
        <div className="risk-bar-track">
          <div className={`risk-bar-fill ${cls}`} style={{ width: `${pct}%` }} />
          {thresholds.map((t, i) => (
            <span
              key={i}
              className="risk-threshold-mark"
              style={{ left: `${Math.max(0, Math.min(100, t))}%` }}
              title={`${["Moderate", "High", "Critical"][i]} threshold: ${t.toFixed(1)}`}
            />
          ))}
        </div>
        <div className="risk-scale">
          <span>0</span>
          <span>M:{thresholds[0]?.toFixed(0) ?? 25}</span>
          <span>H:{thresholds[1]?.toFixed(0) ?? 50}</span>
          <span>C:{thresholds[2]?.toFixed(0) ?? 75}</span>
          <span>100</span>
        </div>
      </div>

      <p className={`risk-action ${cls}`}>
        {hop?.action ?? "The first risk assessment appears after 2.0 s of detected speech."}
      </p>
    </div>
  );
}
