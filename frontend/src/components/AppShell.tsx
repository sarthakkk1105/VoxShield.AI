"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Activity,
  FileAudio,
  Fingerprint,
  History,
  LayoutDashboard,
  Menu,
  Monitor,
  Moon,
  Radio,
  Sun,
  X,
} from "lucide-react";
import BrandMark from "./BrandMark";
import { useTheme, type ThemeMode } from "./ThemeProvider";
import { api, type Health } from "@/lib/api";

const CONSOLE_NAV = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard, group: "Console" },
  { href: "/live", label: "Live monitoring", icon: Radio, group: "Console" },
  { href: "/analyze", label: "Analyze audio", icon: FileAudio, group: "Console" },
  { href: "/enrol", label: "Voice enrolment", icon: Fingerprint, group: "Registry" },
  { href: "/history", label: "Reports & history", icon: History, group: "Registry" },
] as const;

const ROUTE_TITLES: Record<string, string> = {
  "/dashboard": "Security Overview",
  "/live": "Live Monitoring",
  "/analyze": "Audio Inspection",
  "/enrol": "Voice Enrolment",
  "/history": "Reports & History",
};

function ThemeSwitch() {
  const { mode, setMode } = useTheme();
  const options: { value: ThemeMode; label: string; icon: typeof Sun }[] = [
    { value: "dark", label: "Dark theme", icon: Moon },
    { value: "light", label: "Light theme", icon: Sun },
    { value: "system", label: "System theme", icon: Monitor },
  ];
  return (
    <div className="theme-switch" role="radiogroup" aria-label="Color theme">
      {options.map(({ value, label, icon: Icon }) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={mode === value}
          aria-label={label}
          title={label}
          className={`theme-btn ${mode === value ? "active" : ""}`}
          onClick={() => setMode(value)}
        >
          <Icon size={13} strokeWidth={1.75} />
        </button>
      ))}
    </div>
  );
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "/";
  const isLanding = pathname === "/";
  const [navOpen, setNavOpen] = useState(false);
  const [health, setHealth] = useState<Health | null>(null);
  const [healthState, setHealthState] = useState<"checking" | "online" | "offline">("checking");

  useEffect(() => {
    if (isLanding) return;
    let active = true;
    api
      .health()
      .then((h) => {
        if (!active) return;
        setHealth(h);
        setHealthState("online");
      })
      .catch(() => {
        if (!active) return;
        setHealthState("offline");
      });
    return () => {
      active = false;
    };
  }, [isLanding]);

  if (isLanding) {
    return (
      <div className="landing-shell">
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>
        <header className="landing-header">
          <BrandMark href="/" />
          <nav className="landing-nav" aria-label="Primary">
            <Link href="/dashboard">Dashboard</Link>
            <Link href="/analyze">Analyze audio</Link>
            <Link href="/live">Live monitoring</Link>
            <Link href="/enrol">Enrolment</Link>
            <Link href="/history">History</Link>
          </nav>
          <div className="landing-actions">
            <ThemeSwitch />
            <Link href="/dashboard" className="btn btn-secondary btn-sm">
              Open console
            </Link>
          </div>
        </header>
        <div id="main-content" className="landing-main">
          {children}
        </div>
      </div>
    );
  }

  const pageLabel = pathname.startsWith("/history/")
    ? `Call Report #${pathname.split("/").pop()}`
    : ROUTE_TITLES[pathname] ?? "Console";

  const statusText =
    healthState === "online"
      ? `API Online`
      : healthState === "offline"
      ? "API Offline"
      : "Checking…";

  return (
    <div className="console-shell">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <div
        className={`sidebar-backdrop ${navOpen ? "open" : ""}`}
        onClick={() => setNavOpen(false)}
        aria-hidden="true"
      />

      <aside className={`sidebar ${navOpen ? "open" : ""}`} aria-label="Main navigation">
        <div className="sidebar-head">
          <BrandMark href="/" compact />
          <button
            type="button"
            className="btn btn-ghost btn-icon sidebar-close-btn"
            onClick={() => setNavOpen(false)}
            aria-label="Close navigation menu"
          >
            <X size={16} strokeWidth={1.75} />
          </button>
        </div>

        <nav className="sidebar-nav">
          <div className="nav-section-label">Console</div>
          {CONSOLE_NAV.filter((i) => i.group === "Console").map(({ href, label, icon: Icon }) => {
            const active = pathname === href;
            return (
              <Link
                key={href}
                href={href}
                className={`nav-item ${active ? "active" : ""}`}
                aria-current={active ? "page" : undefined}
                onClick={() => setNavOpen(false)}
              >
                <Icon size={15} strokeWidth={1.75} />
                <span>{label}</span>
              </Link>
            );
          })}

          <div className="nav-section-label">Registry</div>
          {CONSOLE_NAV.filter((i) => i.group === "Registry").map(({ href, label, icon: Icon }) => {
            const active = pathname === href || pathname.startsWith(`${href}/`);
            return (
              <Link
                key={href}
                href={href}
                className={`nav-item ${active ? "active" : ""}`}
                aria-current={active ? "page" : undefined}
                onClick={() => setNavOpen(false)}
              >
                <Icon size={15} strokeWidth={1.75} />
                <span>{label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="sidebar-foot">
          <div className="sidebar-status-line">
            <span className="row" style={{ gap: 6 }}>
              <span
                className={`status-dot ${
                  healthState === "online" ? "ok" : healthState === "offline" ? "err" : "warn"
                }`}
                aria-hidden="true"
              />
              <span>{statusText}</span>
            </span>
            <Activity size={12} strokeWidth={1.75} aria-hidden="true" />
          </div>
          <div className="sidebar-status-line" style={{ color: "var(--ink-subtle)" }}>
            <span>MODEL</span>
            <span>{health?.model_version ?? "—"}</span>
          </div>
          <div className="sidebar-status-line" style={{ color: "var(--ink-subtle)" }}>
            <span>DEVICE</span>
            <span>{health?.device ?? "—"}</span>
          </div>
        </div>
      </aside>

      <div className="console-main-wrap">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="btn btn-secondary btn-icon menu-toggle-btn"
              onClick={() => setNavOpen(true)}
              aria-label="Open navigation menu"
            >
              <Menu size={16} strokeWidth={1.75} />
            </button>
            <div className="topbar-crumb">
              <span>VoxShield AI</span>
              <span aria-hidden="true">/</span>
              <strong>{pageLabel}</strong>
            </div>
          </div>

          <div className="topbar-right">
            <span className="sys-chip sys-chip-hide-sm" title="FastAPI detection backend status">
              <span
                className={`status-dot ${
                  healthState === "online" ? "ok" : healthState === "offline" ? "err" : "warn"
                }`}
                aria-hidden="true"
              />
              <span>{statusText}</span>
            </span>
            {health && (
              <span className="sys-chip sys-chip-hide-sm" title="Active detector model version">
                {health.model_version} · {health.device}
              </span>
            )}
            <ThemeSwitch />
          </div>
        </header>

        <main id="main-content" className="console-content">
          {children}
        </main>
      </div>
    </div>
  );
}
