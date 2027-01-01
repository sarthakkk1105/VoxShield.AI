import type { Level } from "@/lib/callState";

export const LEVEL_CLASS: Record<Level, string> = {
  Low: "low",
  Moderate: "moderate",
  High: "high",
  Critical: "critical",
};

/** Human-readable voice assessment paired with the backend risk tier. */
export const LEVEL_ASSESSMENT: Record<Level, string> = {
  Low: "Likely authentic",
  Moderate: "Uncertain — verify",
  High: "Suspicious",
  Critical: "Likely synthetic",
};

/** Theme CSS variable references (use only for semantic detection meaning). */
export const LEVEL_CSS_VAR: Record<Level, string> = {
  Low: "var(--authentic)",
  Moderate: "var(--uncertain)",
  High: "var(--elevated)",
  Critical: "var(--synthetic)",
};

export function scoreTier(v: number | null): "" | "low" | "moderate" | "high" | "critical" {
  if (v === null) return "";
  if (v >= 0.75) return "critical";
  if (v >= 0.5) return "high";
  if (v >= 0.25) return "moderate";
  return "low";
}

export const REQUEST_LABELS: Record<string, string> = {
  none: "No sensitive request",
  info: "Personal information",
  otp: "OTP / password",
  money: "Money transfer",
};
