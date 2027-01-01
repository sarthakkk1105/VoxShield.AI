"use client";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { Hop } from "@/lib/callState";
import { useTheme } from "./ThemeProvider";

const NAMES = ["Moderate", "High", "Critical"];

export default function Timeline({
  history,
  thresholds,
  height = 250,
}: {
  history: Hop[];
  thresholds: number[];
  height?: number;
}) {
  const { resolved } = useTheme();
  const isLight = resolved === "light";

  const colors = {
    grid: isLight ? "#e3e8f0" : "#1f273c",
    axis: isLight ? "#667085" : "#6b7690",
    ref: isLight ? "#9aa5ba" : "#475577",
    refLabel: isLight ? "#4b5565" : "#929cb3",
    risk: isLight ? "#3652cc" : "#8ca8ff",
    synth: isLight ? "#b91c1c" : "#f87171",
    tipBg: isLight ? "#ffffff" : "#0d1120",
    tipBorder: isLight ? "#d0d7e4" : "#29334d",
    tipText: isLight ? "#111827" : "#e8ecf8",
  };

  const data = history.map((h) => ({
    t: h.t,
    R: h.R === null ? null : +h.R.toFixed(1),
    q: h.q === null ? null : +(100 * h.q).toFixed(1),
  }));

  if (data.length === 0) {
    return (
      <div className="empty-state" style={{ minHeight: height }}>
        <p className="empty-title">No time-series scores yet</p>
        <p className="empty-desc">
          Risk score R and smoothed synthetic probability q are plotted at each 0.5 s hop once speech is detected.
        </p>
      </div>
    );
  }

  return (
    <div aria-label="Risk score over time" style={{ width: "100%", height }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 10, right: 64, bottom: 4, left: 0 }}>
          <CartesianGrid stroke={colors.grid} strokeDasharray="2 2" vertical={false} />
          <XAxis
            dataKey="t"
            type="number"
            domain={[2, "dataMax"]}
            tickFormatter={(v) => `${v}s`}
            stroke={colors.axis}
            fontSize={11}
            fontFamily="var(--mono)"
          />
          <YAxis
            domain={[0, 100]}
            ticks={[0, 25, 50, 75, 100]}
            stroke={colors.axis}
            fontSize={11}
            fontFamily="var(--mono)"
            width={34}
          />
          <Tooltip
            contentStyle={{
              background: colors.tipBg,
              border: `1px solid ${colors.tipBorder}`,
              borderRadius: 4,
              fontFamily: "var(--mono)",
              fontSize: 12,
              color: colors.tipText,
            }}
            formatter={(v, n) => [
              v === null || v === undefined ? "—" : `${v}`,
              n === "R" ? "Risk score R" : "Synthetic q ×100",
            ]}
            labelFormatter={(l) => `t = ${Number(l).toFixed(1)} s`}
          />
          <Legend
            verticalAlign="top"
            height={28}
            wrapperStyle={{ fontFamily: "var(--mono)", fontSize: 11 }}
            formatter={(v) => (v === "R" ? "Risk score R" : "Synthetic probability q ×100")}
          />
          {thresholds.map((y, i) => (
            <ReferenceLine
              key={i}
              y={y}
              stroke={colors.ref}
              strokeDasharray="3 3"
              label={{
                value: `${NAMES[i]} ${y.toFixed(0)}`,
                position: "right",
                fill: colors.refLabel,
                fontSize: 10,
                fontFamily: "var(--mono)",
              }}
            />
          ))}
          <Line
            type="monotone"
            dataKey="R"
            stroke={colors.risk}
            strokeWidth={2}
            dot={false}
            isAnimationActive={false}
            connectNulls
          />
          <Line
            type="monotone"
            dataKey="q"
            stroke={colors.synth}
            strokeWidth={1.75}
            dot={false}
            isAnimationActive={false}
            connectNulls
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
