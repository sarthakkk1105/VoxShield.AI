import { AlertOctagon, AlertTriangle, ShieldAlert, ShieldCheck } from "lucide-react";
import type { Level } from "@/lib/callState";
import { LEVEL_CLASS } from "./levels";

const ICONS = {
  Low: ShieldCheck,
  Moderate: AlertTriangle,
  High: ShieldAlert,
  Critical: AlertOctagon,
} as const;

export default function LevelPill({
  level,
  label,
}: {
  level: Level | null;
  label?: string;
}) {
  if (!level) return <span className="mono" style={{ color: "var(--ink-subtle)" }}>—</span>;
  const Icon = ICONS[level];
  return (
    <span className={`level-tag ${LEVEL_CLASS[level]}`}>
      <Icon size={12} strokeWidth={2} aria-hidden="true" />
      <span>{label ?? level}</span>
    </span>
  );
}
