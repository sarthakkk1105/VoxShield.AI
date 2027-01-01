"use client";
import { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Fingerprint,
  Mic,
  Square,
  Trash2,
  TriangleAlert,
  Upload,
} from "lucide-react";
import WaveformCanvas from "@/components/WaveformCanvas";
import { api, type Speaker } from "@/lib/api";
import { micErrorText, startMic, type MicHandle } from "@/lib/audio/mic";
import { encodeWav } from "@/lib/wav";

const N_CLIPS = 3;
type Clip = { blob: Blob; url: string; label: string } | null;

export default function EnrolPage() {
  const [speakers, setSpeakers] = useState<Speaker[]>([]);
  const [name, setName] = useState("");
  const [consent, setConsent] = useState(false);
  const [clips, setClips] = useState<Clip[]>(Array(N_CLIPS).fill(null));
  const [recording, setRecording] = useState<number | null>(null);
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const mic = useRef<MicHandle | null>(null);
  const frames = useRef<Int16Array[]>([]);

  const refresh = () =>
    api
      .speakers()
      .then(setSpeakers)
      .catch(() => setError("The analysis server is not reachable at localhost:8765."));

  useEffect(() => {
    refresh();
    return () => {
      mic.current?.stop();
    };
  }, []);

  const setClip = (i: number, blob: Blob, label: string) =>
    setClips((cs) =>
      cs.map((c, j) => {
        if (j !== i) return c;
        if (c) URL.revokeObjectURL(c.url);
        return { blob, url: URL.createObjectURL(blob), label };
      }),
    );

  const record = async (i: number) => {
    setError(null);
    if (recording === i) {
      mic.current?.stop();
      mic.current = null;
      setAnalyser(null);
      setRecording(null);
      const n = frames.current.reduce((a, f) => a + f.length, 0);
      const pcm = new Int16Array(n);
      let o = 0;
      for (const f of frames.current) {
        pcm.set(f, o);
        o += f.length;
      }
      setClip(i, encodeWav(pcm), `recorded · ${(n / 16000).toFixed(1)} s`);
      return;
    }
    if (recording !== null) return;
    frames.current = [];
    try {
      const handle = await startMic((f) => frames.current.push(f));
      mic.current = handle;
      setAnalyser(handle.analyser ?? null);
      setRecording(i);
    } catch (e) {
      setError(micErrorText(e));
    }
  };

  const submit = async () => {
    setError(null);
    setDone(null);
    setBusy(true);
    try {
      const r = await api.enrol(
        name.trim(),
        consent,
        clips.filter((c): c is NonNullable<Clip> => c !== null).map((c) => c.blob),
      );
      setDone(`Enrolled voice profile for ${r.name}. Source audio was discarded; only the 192-d embedding is stored.`);
      setName("");
      setConsent(false);
      setClips(Array(N_CLIPS).fill(null));
      refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (s: Speaker) => {
    if (!confirm(`Delete the voice profile of ${s.name}?`)) return;
    try {
      await api.deleteSpeaker(s.id);
      refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const clipCount = clips.filter(Boolean).length;

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1 className="page-title">Voice Enrolment</h1>
          <p className="page-sub">
            Register three natural speech clips (5–10 s each) to create a 192-dimensional
            ECAPA-TDNN speaker profile for caller verification. Raw audio is never persisted.
          </p>
        </div>
        <span className="sys-chip">
          <Fingerprint size={12} strokeWidth={1.75} aria-hidden="true" />
          <span>{speakers.length} enrolled</span>
        </span>
      </div>

      <section className="panel">
        <div className="panel-header">
          <h2 className="panel-title">New Speaker Profile</h2>
          <span className="mono" style={{ fontSize: 11, color: "var(--ink-subtle)" }}>
            {clipCount} / {N_CLIPS} clips ready
          </span>
        </div>

        <div className="panel-body stack">
          <div style={{ maxWidth: 380 }}>
            <label className="field">
              <span className="field-label">Speaker name</span>
              <input
                type="text"
                className="input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Aditya"
                disabled={busy}
              />
            </label>
          </div>

          <div className="clips-grid">
            {clips.map((c, i) => (
              <div className={`clip-slot ${c ? "recorded" : ""}`} key={i}>
                <div className="row-between">
                  <strong className="mono" style={{ fontSize: 12 }}>
                    CLIP 0{i + 1}
                  </strong>
                  <span
                    className="mono"
                    style={{
                      fontSize: 10,
                      color: c
                        ? "var(--authentic)"
                        : recording === i
                        ? "var(--accent-soft)"
                        : "var(--ink-subtle)",
                      textTransform: "uppercase",
                      letterSpacing: "0.06em",
                    }}
                  >
                    {recording === i ? "Recording" : c ? "Ready" : "Empty"}
                  </span>
                </div>

                <div className="row">
                  <button
                    type="button"
                    className={`btn btn-sm ${recording === i ? "btn-danger" : "btn-secondary"}`}
                    onClick={() => record(i)}
                    disabled={recording !== null && recording !== i}
                  >
                    {recording === i ? (
                      <>
                        <Square size={12} strokeWidth={2} />
                        <span>Stop</span>
                      </>
                    ) : (
                      <>
                        <Mic size={12} strokeWidth={1.75} />
                        <span>Record</span>
                      </>
                    )}
                  </button>

                  <label className="btn btn-secondary btn-sm" style={{ cursor: "pointer" }}>
                    <Upload size={12} strokeWidth={1.75} />
                    <span>Upload</span>
                    <input
                      type="file"
                      accept="audio/*"
                      hidden
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) setClip(i, f, f.name);
                        e.target.value = "";
                      }}
                    />
                  </label>
                </div>

                {recording === i && (
                  <WaveformCanvas
                    analyser={analyser}
                    active={true}
                    height={52}
                    showRuler={false}
                    ariaLabel={`Live recording level for clip ${i + 1}`}
                  />
                )}

                {c ? (
                  <>
                    <audio controls src={c.url} />
                    <span className="hint mono" style={{ fontSize: 11 }}>
                      {c.label}
                    </span>
                  </>
                ) : (
                  recording !== i && (
                    <span className="hint">No clip recorded or uploaded yet.</span>
                  )
                )}
              </div>
            ))}
          </div>

          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
            />
            <span>
              This person has given explicit consent to store their voice embedding for caller
              verification.
            </span>
          </label>

          {error && (
            <div className="banner error" role="alert">
              <TriangleAlert size={15} strokeWidth={1.75} aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {done && (
            <div className="banner ok" role="status">
              <CheckCircle2 size={15} strokeWidth={1.75} aria-hidden="true" />
              <span>{done}</span>
            </div>
          )}

          <div>
            <button
              type="button"
              className="btn btn-primary"
              onClick={submit}
              disabled={busy || recording !== null}
            >
              <Fingerprint size={14} strokeWidth={1.75} aria-hidden="true" />
              <span>{busy ? "Extracting embedding…" : "Enrol Voice Profile"}</span>
            </button>
          </div>
        </div>
      </section>

      <section className="panel">
        <div className="panel-header">
          <h2 className="panel-title">Enrolled Voices Registry</h2>
          <span className="mono" style={{ fontSize: 11, color: "var(--ink-subtle)" }}>
            ECAPA-TDNN · 192 floats
          </span>
        </div>
        <div className="panel-body tight">
          {speakers.length === 0 ? (
            <div className="empty-state">
              <p className="empty-title">No voices enrolled yet</p>
              <p className="empty-desc">
                Add a speaker above to enable identity mismatch verification during calls and file
                analysis.
              </p>
            </div>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Speaker Name</th>
                    <th>Enrolled At</th>
                    <th style={{ textAlign: "right" }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {speakers.map((s) => (
                    <tr key={s.id}>
                      <td className="mono" style={{ color: "var(--ink-subtle)", fontSize: 12 }}>
                        #{s.id}
                      </td>
                      <td style={{ fontWeight: 500 }}>{s.name}</td>
                      <td className="mono" style={{ fontSize: 12, color: "var(--ink-muted)" }}>
                        {new Date(s.created_at).toLocaleString()}
                      </td>
                      <td style={{ textAlign: "right" }}>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => remove(s)}
                          aria-label={`Delete voice profile for ${s.name}`}
                        >
                          <Trash2 size={12} strokeWidth={1.75} aria-hidden="true" />
                          <span>Delete</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
