"use client";
import Link from "next/link";
import { useMemo } from "react";
import {
  ArrowRight,
  AudioWaveform,
  FileAudio,
  Fingerprint,
  Mic,
  Radio,
  ShieldCheck,
} from "lucide-react";
import WaveformCanvas from "@/components/WaveformCanvas";
import type { WaveformPeak } from "@/lib/audio/analyze";

/** Deterministic schematic speech envelope for the landing waveform preview. */
function buildSchematicWave(count: number): WaveformPeak[] {
  const peaks: WaveformPeak[] = [];
  for (let i = 0; i < count; i++) {
    const t = i / count;
    const phrase =
      Math.max(0, Math.sin(t * Math.PI * 5.2)) * 0.55 +
      Math.max(0, Math.sin(t * Math.PI * 11.4 + 0.8)) * 0.35 +
      0.04;
    const syllable = 0.45 + 0.55 * Math.abs(Math.sin(i * 0.37) * Math.cos(i * 0.13));
    const amp = Math.min(0.95, phrase * syllable);
    peaks.push({ min: -amp * (0.85 + 0.15 * Math.sin(i * 0.7)), max: amp });
  }
  return peaks;
}

const WORKFLOW = [
  {
    num: "01",
    title: "Audio ingest & VAD",
    desc: "16 kHz mono PCM is buffered in 2.0 s sliding windows stepped every 0.5 s. Loudness normalization and Silero VAD isolate active speech frames.",
    spec: "PCM 16 kHz · 2.0s / 0.5s hop",
  },
  {
    num: "02",
    title: "Acoustic & identity inference",
    desc: "XLS-R 300M layer-6 representations score synthetic speech probability while ECAPA-TDNN compares voice embeddings against enrolled speakers.",
    spec: "XLS-R L6 · ECAPA 192-d",
  },
  {
    num: "03",
    title: "Prosody & context fusion",
    desc: "Six prosody features yield a Mahalanobis anomaly score. Weighted risk fusion combines voice evidence with caller familiarity, request type, and urgency.",
    spec: "R ∈ [0, 100] · Eq. 6–7",
  },
  {
    num: "04",
    title: "Tiered response & logging",
    desc: "Fused risk maps to Low, Moderate, High, or Critical tiers with context-adjusted thresholds. High and Critical events are recorded to SQLite history.",
    spec: "FastAPI · SQLite · WS",
  },
] as const;

export default function LandingPage() {
  const wavePeaks = useMemo(() => buildSchematicWave(160), []);

  return (
    <main>
      <div className="landing-hero-wrap dither-bg">
        <section className="landing-hero">
          <div>
            <div className="eyebrow">
              <ShieldCheck size={14} strokeWidth={1.75} aria-hidden="true" />
              <span>Real-time Voice Authenticity Console</span>
            </div>

            <h1 className="hero-title">
              Detect cloned and synthetic voices before trust is compromised.
            </h1>

            <p className="hero-desc">
              VoxShield AI evaluates live calls and recorded audio across four signals—synthetic
              speech detection, speaker verification, prosody anomaly, and call context—to produce
              calibrated, explainable impersonation risk scores every 500 ms.
            </p>

            <div className="hero-cta-row">
              <Link href="/analyze" className="btn btn-primary btn-lg">
                <FileAudio size={16} strokeWidth={1.75} aria-hidden="true" />
                <span>Analyze Audio</span>
              </Link>
              <Link href="/live" className="btn btn-secondary btn-lg">
                <Radio size={16} strokeWidth={1.75} aria-hidden="true" />
                <span>Start Live Monitoring</span>
              </Link>
            </div>

            <div className="hero-meta-strip">
              <div className="hero-meta-item">
                <span className="hero-meta-k">Backbone</span>
                <span>XLS-R 300M (L6)</span>
              </div>
              <div className="hero-meta-item">
                <span className="hero-meta-k">Verification</span>
                <span>ECAPA-TDNN</span>
              </div>
              <div className="hero-meta-item">
                <span className="hero-meta-k">Window / Hop</span>
                <span>2.0 s / 0.5 s</span>
              </div>
              <div className="hero-meta-item">
                <span className="hero-meta-k">Storage</span>
                <span>Local SQLite · No audio saved</span>
              </div>
            </div>
          </div>

          <div className="preview-frame" aria-label="Application console preview">
            <div className="preview-bar">
              <span className="row" style={{ gap: 6 }}>
                <AudioWaveform size={13} strokeWidth={1.75} aria-hidden="true" />
                <span>voxshield / console preview</span>
              </span>
              <span style={{ color: "var(--ink-subtle)" }}>schematic view</span>
            </div>

            <div className="preview-body">
              <WaveformCanvas
                peaks={wavePeaks}
                duration={12}
                currentTime={5.4}
                height={112}
                showRuler={true}
                ariaLabel="Representative voice audio waveform preview"
              />

              <div className="preview-kv">
                <div>
                  <div className="kv-key">Pipeline input</div>
                  <div className="kv-val mono">16 kHz mono PCM</div>
                </div>
                <div>
                  <div className="kv-key">Decision tiers</div>
                  <div className="kv-val mono">Low · Mod · High · Crit</div>
                </div>
                <div>
                  <div className="kv-key">Voice enrolment</div>
                  <div className="kv-val mono">3-clip 192-d profile</div>
                </div>
                <div>
                  <div className="kv-key">Transport</div>
                  <div className="kv-val mono">REST + WS /ws/call</div>
                </div>
              </div>

              <div className="row-between" style={{ paddingTop: 2 }}>
                <span className="hint mono" style={{ fontSize: 11 }}>
                  Live inspection &amp; file diagnostics use the same FastAPI engine.
                </span>
                <Link
                  href="/dashboard"
                  className="table-link row"
                  style={{ gap: 4, whiteSpace: "nowrap" }}
                >
                  <span>Dashboard</span>
                  <ArrowRight size={12} strokeWidth={1.75} aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>
        </section>
      </div>

      <section className="landing-section">
        <div className="row-between" style={{ marginBottom: 20 }}>
          <div>
            <h2
              style={{
                margin: 0,
                fontSize: 18,
                fontWeight: 600,
                letterSpacing: "-0.015em",
                color: "var(--ink)",
              }}
            >
              Detection workflow
            </h2>
            <p className="hint" style={{ marginTop: 4 }}>
              Every threshold, fusion weight, and calibration parameter is loaded from the active
              exported model bundle.
            </p>
          </div>
          <Link href="/enrol" className="btn btn-secondary btn-sm">
            <Fingerprint size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>Manage enrolled voices</span>
          </Link>
        </div>

        <div className="workflow-grid">
          {WORKFLOW.map((step) => (
            <div key={step.num} className="workflow-step">
              <span className="workflow-num">{step.num}</span>
              <h3 className="workflow-title">{step.title}</h3>
              <p className="workflow-desc">{step.desc}</p>
              <span className="workflow-spec">{step.spec}</span>
            </div>
          ))}
        </div>

        <div
          style={{
            marginTop: 24,
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
            gap: 12,
          }}
        >
          <Link href="/live" className="panel" style={{ padding: 16 }}>
            <div className="row" style={{ gap: 8, marginBottom: 6 }}>
              <Mic size={15} strokeWidth={1.75} style={{ color: "var(--accent-soft)" }} />
              <strong style={{ fontSize: 13 }}>Real-time stream monitoring</strong>
            </div>
            <p className="hint">
              Capture live microphone audio or replay bundled demo scenarios over WebSocket with
              mid-call context updates.
            </p>
          </Link>
          <Link href="/analyze" className="panel" style={{ padding: 16 }}>
            <div className="row" style={{ gap: 8, marginBottom: 6 }}>
              <FileAudio size={15} strokeWidth={1.75} style={{ color: "var(--accent-soft)" }} />
              <strong style={{ fontSize: 13 }}>Recorded audio inspection</strong>
            </div>
            <p className="hint">
              Upload WAV, MP3, OGG, FLAC, or M4A files for interactive waveform review, quality
              diagnostics, segment scoring, and report export.
            </p>
          </Link>
          <Link href="/history" className="panel" style={{ padding: 16 }}>
            <div className="row" style={{ gap: 8, marginBottom: 6 }}>
              <ShieldCheck size={15} strokeWidth={1.75} style={{ color: "var(--accent-soft)" }} />
              <strong style={{ fontSize: 13 }}>Audit reports &amp; incidents</strong>
            </div>
            <p className="hint">
              Search, filter, sort, and export stored analysis records, per-window scores, and
              escalated incident timelines.
            </p>
          </Link>
        </div>
      </section>

      <footer className="landing-footer">
        <div className="landing-footer-inner">
          <span className="mono">VoxShield AI · Multi-signal voice-cloning defence</span>
          <span className="mono" style={{ color: "var(--ink-subtle)" }}>
            Privacy: only 192-d speaker embeddings and call scores are persisted locally.
          </span>
        </div>
      </footer>
    </main>
  );
}
