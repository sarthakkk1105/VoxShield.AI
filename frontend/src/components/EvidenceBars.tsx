import { Info } from "lucide-react";
import type { Hop } from "@/lib/callState";
import { scoreTier } from "./levels";

export default function EvidenceBars({
  hop,
  weights,
}: {
  hop: Hop | null;
  weights?: { ws: number; wv: number; wp: number; wc: number };
}) {
  const rows: { name: string; value: number | null; detail: string; tip: string; weight?: number }[] = [
    {
      name: "Synthetic voice",
      value: hop?.q ?? null,
      detail: hop?.p != null ? `p=${(hop.p * 100).toFixed(0)}% · EMA q` : "XLS-R layer 6",
      tip: "Smoothed probability q from the calibrated XLS-R 300M synthetic speech head.",
      weight: weights?.ws,
    },
    {
      name: "Speaker mismatch",
      value: hop?.r_spk ?? null,
      detail: hop?.S != null ? `sim ${hop.S.toFixed(2)}` : "No enrolled caller",
      tip: "ECAPA-TDNN cosine distance against the claimed enrolled speaker embedding.",
      weight: weights?.wv,
    },
    {
      name: "Prosody anomaly",
      value: hop?.r_pro ?? null,
      detail: "Mahalanobis risk",
      tip: "Pitch, energy, and rhythm deviation relative to genuine speech reference distribution.",
      weight: weights?.wp,
    },
    {
      name: "Call context",
      value: hop?.r_ctx ?? null,
      detail: "Threshold modifier",
      tip: "Risk derived from caller familiarity, request type (info/OTP/money), and urgency.",
      weight: weights?.wc,
    },
  ];

  return (
    <div className="evidence-list">
      {rows.map((r) => {
        const tier = scoreTier(r.value);
        const pct = r.value === null ? 0 : Math.max(0, Math.min(100, Math.round(100 * r.value)));
        return (
          <div key={r.name} className="ev-item">
            <div className="ev-head">
              <span className="ev-label">
                {r.name}
                <span className="info-tip" tabIndex={0} aria-label={r.tip}>
                  <Info size={12} strokeWidth={1.75} aria-hidden="true" />
                  <span className="info-tip-bubble">{r.tip}</span>
                </span>
              </span>
              <span className="ev-meta">
                {r.weight !== undefined ? `w=${r.weight.toFixed(2)} · ` : ""}
                {r.detail} ·{" "}
                <strong style={{ color: "var(--ink)" }}>
                  {r.value === null ? "—" : `${pct}%`}
                </strong>
              </span>
            </div>
            <div className="ev-track">
              <span className={`ev-fill ${tier}`} style={{ width: `${pct}%` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}
