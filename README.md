# VoxShield AI

### Real-Time Voice Cloning and Impersonation Fraud Detection

[![Python](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)](backend/pyproject.toml)
[![Next.js](https://img.shields.io/badge/Next.js-React%20%2B%20TypeScript-000000?logo=nextdotjs)](frontend/package.json)
[![FastAPI](https://img.shields.io/badge/FastAPI-WebSocket%20%2B%20REST-009688?logo=fastapi&logoColor=white)](backend/vsguard/main.py)
[![PyTorch](https://img.shields.io/badge/PyTorch-Machine%20Learning-EE4C2C?logo=pytorch&logoColor=white)](backend/vsguard/engine/features.py)
[![SQLite](https://img.shields.io/badge/SQLite-Persistence-003B57?logo=sqlite&logoColor=white)](backend/vsguard/db.py)
[![License](https://img.shields.io/badge/License-MIT-green)](LICENSE)

**VoxShield AI is a full-stack AI security application that analyzes live voice audio to detect synthetic speech and assess the risk of voice-cloning impersonation fraud.** Unlike a standalone audio deepfake classifier, the system combines four complementary signals — synthetic-speech probability, speaker mismatch, prosodic anomalies, and call context — into a dynamic risk score from 0 to 100.

The application accepts live microphone audio, prerecorded demonstration scenarios and uploaded audio files. A Python ML engine processes overlapping speech windows and streams risk evidence to a Next.js dashboard over WebSockets. Users can inspect waveforms, view per-window risk timelines, review stored incidents and export reports as JSON or CSV. The system recommends protective actions rather than returning only a real/fake prediction.

Developed as a **B.E. Computer Engineering final-year project at MMCOE, Pune**.

[Features](#key-features) · [Architecture](#system-architecture) · [AI Pipeline](#ai-and-audio-processing-pipeline) · [Research Results](#research-and-evaluation) · [Quick Start](#quick-start) · [API Reference](#api-reference)

> **Scope:** This is a research and demonstration prototype for decision support, not a production telecom interceptor. It recommends protective actions; it does not automatically block real telephone calls or transactions.

## Problem Statement

AI-generated voices can imitate familiar people, making phone-based impersonation and social engineering difficult to recognize. Audio-only deepfake detection also has limitations: genuine speech can be misclassified, synthetic speech can resemble an enrolled speaker, and an apparently genuine caller may still make a suspicious request.

VoxShield addresses these challenges by combining acoustic evidence, claimed-speaker verification, and user-supplied call context. The goal is to enable early warnings and secondary verification while avoiding retention of raw call audio.

## Key Features

| Feature | Implementation |
| --- | --- |
| Live voice monitoring | Browser microphone capture using Web Audio and AudioWorklet; continuous 16 kHz PCM streaming over WebSocket. |
| Audio-file analysis | Drag and drop a browser-decodable audio file, inspect its waveform and quality, then send its PCM samples through the same backend inference pipeline. |
| Local audio diagnostics | Sample rate, duration, channels, peak and RMS (dBFS), clipping, silence ratio, crest factor and DC offset; available even when the detector is offline. |
| Audio deepfake detection | Frozen XLS-R 300M speech encoder, a trained logistic classifier, probability calibration, and temporal smoothing. |
| Speaker verification | Consent-based voice enrolment and ECAPA-TDNN speaker embeddings with cosine similarity. |
| Prosody analysis | Six pitch, voicing, intensity, and rhythm-related features scored using Mahalanobis distance. |
| Context-aware fraud scoring | Four-signal fusion with dynamic thresholds based on known-caller status, request type, and urgency. |
| Interactive dashboard | Overview, live risk gauge, evidence bars, speech status, recommendations, risk timeline and model readiness; light, dark and system themes. |
| Call and incident history | Persistent call metadata, per-window scores, alerts, and historical timelines via SQLite. |
| Report export | JSON reports and CSV score timelines or history exports for downstream review. |
| Reproducible ML workflow | Dataset preparation, model comparisons, calibration, evaluation, model export, and versioned model bundles. |
| Offline-capable demonstration | Runs locally after the pretrained models and frontend dependencies have been downloaded. |

## System Architecture

The browser provides the user interface, the FastAPI service handles REST requests and WebSocket sessions, and the local Python engine performs feature extraction and risk scoring. Model outputs flow back to the dashboard while structured results are written to SQLite.

![System architecture](docs/diagrams/system-architecture.svg)

### System design highlights

- **Event-driven communication:** One WebSocket connection represents one monitoring session. Binary audio frames and JSON control messages travel over the same connection.
- **Stateful inference:** A sliding audio buffer, smoothed synthetic probability, running speaker similarity, and call context are maintained per call.
- **Separation of concerns:** Audio processing, feature extraction, scoring, risk policy, API transport, database persistence, and UI are independent modules.
- **Versioned model artifacts:** The trained head, calibration, risk configuration, and metrics are loaded from a model bundle; switching bundles does not require changing the frontend.
- **Concurrency control:** Inference is executed in a worker thread and protected by a shared lock, preventing simultaneous access to the model during monitoring or enrolment.

## AI and Audio Processing Pipeline

![Audio processing and risk detection pipeline](docs/diagrams/detection-pipeline.svg)

### 1. Audio capture, preprocessing and windowing

Microphone audio is captured using `getUserMedia` and an AudioWorklet. The client down-samples it to 16 kHz and sends 100 ms chunks of mono signed 16-bit PCM. Server-side audio loading converts compatible files to mono and resamples them when needed.

| Parameter | Active model configuration |
| --- | ---: |
| Sample rate | 16,000 Hz |
| Analysis window | 2.0 s (32,000 samples) |
| Hop / update interval | 0.5 s (8,000 samples) |
| Window overlap | 1.5 s (75%) |
| Minimum speech fraction | 30% |
| Loudness target | -23 dBFS |

Silero VAD screens each window for speech. Speech-containing windows undergo loudness normalization, stationary noise reduction through spectral gating, and a second loudness normalization. Silence does not update the learned acoustic evidence; prior evidence is retained, and the risk score is unavailable until the first speech-containing window. The first complete analysis window becomes available after two seconds; computation and transport add further latency.

### Audio-file analysis workflow

![Audio-file analysis workflow](docs/diagrams/audio-file-analysis.svg)

1. Select or drop an audio file. The browser decodes it using the Web Audio API; format support depends on the browser (for example, WAV or MP3).
2. Compute local signal diagnostics and waveform peaks for playback and inspection.
3. Mix multichannel samples to mono and downsample to signed 16-bit PCM at 16 kHz.
4. Open the existing `/ws/call` session, supply caller context and an optional claimed speaker, and stream sample chunks to the detector.
5. Collect risk evidence and the session summary, then export the analysis as JSON or CSV.

Waveform playback and quality diagnostics work locally without the backend. AI classification requires the running FastAPI service and loaded model bundle. File analysis reuses the existing microphone-source protocol; its saved call can therefore appear under that source in history rather than a distinct upload category.

### 2. Four complementary risk signals

| Signal | Model / algorithm | Output |
| --- | --- | --- |
| **Synthetic speech** | Frozen [XLS-R 300M](https://huggingface.co/facebook/wav2vec2-xls-r-300m), truncated to layer 6; mean and standard-deviation pooling (2,048 features); trained logistic head; temperature-scaled sigmoid; exponential moving average | Smoothed synthetic-speech probability |
| **Speaker mismatch** | [SpeechBrain ECAPA-TDNN](https://huggingface.co/speechbrain/spkrec-ecapa-voxceleb); 192-dimensional normalized embeddings; running mean cosine similarity against the claimed speaker | Speaker mismatch risk |
| **Prosodic anomaly** | Praat / Parselmouth: pitch mean, pitch standard deviation, pitch range, voiced fraction, intensity variation, and intensity-peak rate; Mahalanobis distance from genuine-speech statistics | Prosody risk |
| **Call context** | Rule-based assessment of known caller, request type, and urgency; accepts updates during the monitoring session | Context risk |

**The detector is not an end-to-end fine-tuned XLS-R model.** The exported `paper-v1` bundle uses a frozen pretrained speech encoder and a trained lightweight classifier. The research pipeline selects the encoding layer, trains the head and exports the calibration and processing configuration.

### 3. Risk fusion and decision policy

For each analyzable window, the system combines normalized evidence into one weighted risk score (call context is supplied by the user, independently of the audio features):

```math
R = 100 \frac{w_s q + w_v r_{spk} + w_p r_{pro} + w_c r_{ctx}}{w_s + w_v + w_p + w_c}
```

Here, `q` is the smoothed synthetic probability and the other terms are speaker, prosody, and context risks. All four evidence values are in the range 0–1. In the shipped model, the base weights are 45%, 30%, 10%, and 15%, respectively. If no speaker reference is available, its weight is omitted and the remaining contributions are renormalized.

The base decision thresholds are 25, 50, and 75; higher-risk call context lowers those boundaries. Values come from [the active model configuration](models/paper-v1/config.yaml), not from hardcoded UI decisions.

| Level | Baseline score range | Recommended response |
| --- | --- | --- |
| Low | 0 to below 25 | Continue passive monitoring. |
| Moderate | 25 to below 50 | Display caution and suggest caller verification. |
| High | 50 to below 75 | Alert the user and require independent secondary verification before acting. |
| Critical | 75 to 100 | Recommend blocking or holding the interaction and log the incident. |

These ranges are for zero context risk; the actual boundaries adapt during the call. The score is a policy-based risk indicator, not the probability that a particular call is fraudulent.

## Technology Stack

| Layer | Technologies |
| --- | --- |
| Frontend | Next.js, React, TypeScript, CSS, Recharts, Lucide React, Geist, IBM Plex Mono |
| Browser audio | Web Audio API, AudioWorklet, getUserMedia, AudioContext.decodeAudioData, PCM, Canvas |
| Backend | Python, FastAPI, Uvicorn, WebSockets, REST APIs |
| Deep learning | PyTorch, Hugging Face Transformers, XLS-R, SpeechBrain ECAPA-TDNN |
| Signal processing | NumPy, Librosa, SoundFile, noisereduce, Silero VAD, Praat-Parselmouth |
| Database | SQLite, SQLAlchemy ORM |
| Research and experimentation | Kaggle, scikit-learn, SciPy, pandas, Matplotlib |
| Quality assurance | pytest, Vitest, TypeScript type checking, model parity and demo rehearsal tests |

## Application Modules

| Page | Capability |
| --- | --- |
| **Landing page** (`/`) | Explain the project and navigate into the application. |
| **Overview** (`/dashboard`) | View detector readiness, risk information, recent activity and shortcuts. |
| **Live monitoring** (`/live`) | Monitor microphone audio or play a bundled scenario, set caller context and view live scores. |
| **Analyze audio** (`/analyze`) | Inspect and play an audio file, view its quality diagnostics and run AI analysis; export results. |
| **Voice enrolment** (`/enrol`) | Record or upload three clips with consent to establish an enrolled speaker profile. |
| **Reports & history** (`/history`) | Search, filter, sort and export stored call analyses and scenario results. |
| **Call details** (`/history/[id]`) | View window-level risk evidence, timeline and incidents; export JSON or CSV. |

## Quick Start

### Prerequisites

- Python **3.12** (the pinned, tested dependency set)
- Node.js **22.13+ within the 22.x release line** or **Node.js 24 LTS**, with npm (the current frontend lockfile requires these versions for its tooling)
- Git
- Approximately 3 GB of free disk space for speech-model downloads
- Internet access for the initial setup; subsequent local demonstrations can run offline

### macOS / Linux

```bash
git clone https://github.com/sarthakkk1105/VoxShield.AI.git
cd VoxShield.AI
bash scripts/setup.sh
bash scripts/run_demo.sh
```

The setup script creates `.venv`, installs the pinned backend dependencies and frontend packages, and prefetches the speech models. The demo script checks the cache, builds the frontend, and starts both servers. Press **Ctrl+C** to stop them.

### Windows (PowerShell)

The bundled Bash scripts are designed for a Unix-style environment. The following manual commands use the same Python and npm setup steps on Windows. Ensure the active Python interpreter is version 3.12.

```powershell
git clone https://github.com/sarthakkk1105/VoxShield.AI.git
cd VoxShield.AI
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -e "backend[dev]" -c constraints.txt
.\.venv\Scripts\python.exe scripts/prefetch_models.py
cd frontend
npm ci
cd ..
```

Run the backend and frontend in two separate PowerShell terminals, each initially at the repository root.

**Terminal 1 — API server**

```powershell
cd backend
..\.venv\Scripts\python.exe -m uvicorn --factory vsguard.main:create_app --port 8765
```

**Terminal 2 — dashboard**

```powershell
cd frontend
npm run dev
```

Windows instructions are a manual translation of the repository's setup, not a separately validated Windows build. If the model download fails, consult its error message and check Python/package availability and Hugging Face cache permissions.

### Open the application

| Service | URL |
| --- | --- |
| Dashboard | http://localhost:3000 |
| FastAPI interactive docs | http://localhost:8765/docs |
| Health / active model info | http://localhost:8765/api/health |
| Live WebSocket | ws://localhost:8765/ws/call |

Open **Live monitoring** at http://localhost:3000/live and allow microphone access to test it. Open **Analyze audio** at http://localhost:3000/analyze to analyze a file. The dashboard overview is at http://localhost:3000/dashboard.

### Try the built-in demonstration

The repository ships with four scenarios: **Genuine enrolled caller**, **Genuine caller asks for money**, **Unknown synthetic voice asks for an OTP**, and **Genuine Hindi speaker**. Select a scenario in Live monitoring, monitor the evidence bars and risk level, then open Reports & history to review the recorded result. Scenario labels are expectations, not guaranteed results on every device.

Voice enrolment requires consent and exactly three clips, each with at least one second of detected speech. Enrolled speakers can be deleted from the application.

## API Reference

REST routes are implemented in [backend/vsguard/api/](backend/vsguard/api/). FastAPI generates OpenAPI documentation for HTTP endpoints; the live stream is handled separately.

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Server readiness, model version, configuration, and stored research report |
| GET | `/api/scenarios` | List available prerecorded monitoring scenarios |
| GET | `/api/speakers` | List enrolled speakers |
| POST | `/api/speakers` | Multipart enrolment: name, consent, three audio files |
| DELETE | `/api/speakers/{speaker_id}` | Delete an enrolled speaker |
| GET | `/api/calls` | List recent calls |
| GET | `/api/calls/{call_id}` | Call details, window scores, and incidents |
| GET | `/api/incidents` | List recent incidents |
| WS | `/ws/call` | Start a monitoring session, stream audio or a scenario, update context, receive risk results |

### WebSocket lifecycle

![WebSocket monitoring session lifecycle](docs/diagrams/websocket-lifecycle.svg)

In scenario mode, the server reads bundled audio and feeds the same engine at real-time pace. No binary upload is required for that mode.

## Data Model and Privacy

The SQLAlchemy schema includes four principal entities:

![SQLite data model and relationships](docs/diagrams/data-model.svg)

The speaker foreign key on calls is nullable. Deleting a speaker removes that reference without deleting the historical call.

- Raw live-call and enrolment audio are not persisted by the application database.
- Enrolment stores a normalized 192-dimensional voice embedding and consent metadata instead of the submitted clips.
- The database, private research recordings, model cache, and local environment files are excluded from Git.
- Voice embeddings are still sensitive biometric information. This local prototype needs authentication, authorization, and other security controls before production deployment.

## Research and Evaluation

The repository includes a research pipeline and recorded experimental outputs rather than only a pretrained-model integration. Research covers multilingual speech (English, Hindi, and Marathi), speaker verification, generator generalization, channel/noise degradation, classifier comparisons, calibration, smoothing, and runtime benchmarks.

The committed active model is **`paper-v1`**. The following numbers are reported in its bundled [model report](models/paper-v1/report.json) and the [research results](results/results.json). They are recorded experimental results, not new independent benchmarks.

### Detection performance

| Evaluation | Reported result |
| --- | ---: |
| Clean multilingual test windows (FLEURS-based genuine speech and synthetic samples) | 17,497 |
| Clean test window accuracy | **99.06%** |
| Equal error rate (EER) | 0.362% |
| False-positive rate | 2.20% |
| LibriSpeech genuine-window specificity | 73.84% |
| LibriSpeech clone-window recall | 100.00% |

The clean-set performance does **not** represent overall fraud-prevention accuracy. Domain shifts materially affect detection: the LibriSpeech specificity is lower, and a separate leave-one-generator-out experiment reported 29.07% XTTS recall when XTTS was excluded from training. See the original results for per-condition definitions and trade-offs.

### Recorded latency

For the XLS-R layer-6 research pipeline on 2-second windows:

| Benchmark environment | Mean processing time | P95 processing time |
| --- | ---: | ---: |
| Local Apple Silicon MPS | 46.49 ms | 47.28 ms |
| Local ARM CPU | 90.83 ms | 92.25 ms |
| Kaggle Tesla T4 GPU | 95.30 ms | 98.61 ms |
| Kaggle x86 CPU | 796.78 ms | 826.19 ms |

Sources: [MPS](results/latency_mps_local.json), [local CPU](results/latency_cpu_local.json), [CUDA](results/latency_cuda_kaggle.json), [Kaggle CPU](results/latency_cpu_kaggle.json).

These are research-stage per-window computation benchmarks, not end-to-end browser latency. The live update budget is 500 ms per hop; slower machines may not sustain that rate.

### Research artifacts

- [Research paper (DOCX)](paper/p27_research_paper_v2.docx)
- [Detailed experimental results](results/results.json)
- [Dataset statistics](results/dataset_stats.json)
- [Model configuration](models/paper-v1/config.yaml)
- [Channel and noise experiments](results/figures/fig_conditions.png)
- [Risk fusion ablation](results/figures/fig_ablation.png)

## Project Structure

```text
VoxShield.AI/
├── backend/
│   ├── vsguard/
│   │   ├── api/          # REST endpoints and WebSocket call lifecycle
│   │   ├── engine/       # Preprocessing, encoders, scoring, risk, sessions
│   │   ├── db.py         # SQLAlchemy models and database initialization
│   │   ├── main.py       # FastAPI app factory and model startup
│   │   ├── scenarios.py  # Scenario loading and demo-speaker profiles
│   │   └── settings.py   # Model, device and database configuration
│   ├── tests/            # Backend unit, integration and parity tests
│   └── pyproject.toml
├── frontend/
│   ├── src/app/          # Landing, dashboard, live, analyze, enrol, history
│   ├── src/components/   # Console shell, theme, gauge, evidence, waveform
│   ├── src/lib/          # API client, audio processing, report exports
│   ├── public/           # AudioWorklet and static assets
│   └── package.json
├── models/
│   ├── ACTIVE            # Selects the model version to load
│   └── paper-v1/         # Detector weights, calibration, parity, report
├── demo_audio/           # Public-corpus and synthetic demo recordings
├── research/             # Dataset, training, evaluation, Kaggle tooling
├── results/              # Metrics, benchmark JSON, plots
├── paper/                # Research manuscript and builders
├── scripts/              # Setup, demo, prefetch and rehearsal utilities
├── docs/
│   ├── diagrams/         # Mobile-friendly SVG diagrams
│   └── superpowers/      # Detailed implementation design and plan
├── constraints.txt       # Pinned Python dependency versions
├── LICENSE
└── README.md
```

## Configuration and Testing

| Setting | Purpose | Default |
| --- | --- | --- |
| `VSGUARD_MODEL` | Override the model directory selected by `models/ACTIVE` | `models/paper-v1` |
| `VSGUARD_DB` | SQLAlchemy database URL | Local `backend/vsguard.db` |
| `VSGUARD_DEVICE` | ML device override | MPS if available, otherwise CPU |
| `NEXT_PUBLIC_API` | Frontend backend base URL (WebSocket URL derived from it) | `http://localhost:8765` |

The API permits local dashboard origins by default. Remote hosting would additionally require appropriate CORS, TLS, access controls, and deployment configuration. The file analyzer sends decoded PCM to the same detector and does not expose a separate upload REST endpoint.

From the repository root on macOS/Linux:

```bash
(cd backend && ../.venv/bin/python -m pytest)
(cd frontend && npm test && npx tsc --noEmit)
```

With the application running, check the bundled scenarios and per-window processing time:

```bash
.venv/bin/python scripts/rehearse.py
```

Backend tests cover preprocessing, risk equations, session windowing, enrolment, WebSocket lifecycle, database behaviour, and model-bundle loading. Slow parity tests require the real model downloads and additional research audio; they are excluded by default. The frontend has tests for downsampling, WAV encoding, call-state transitions and audio-file analysis helpers such as waveform peaks, duration formatting and audio quality diagnostics.

## Engineering Highlights

- **Unified inference path:** microphone streaming, prerecorded scenarios and decoded audio files use the same stateful backend engine.
- **Explainable evidence:** synthetic-speech probability, speaker mismatch, prosody anomaly and caller context remain inspectable alongside the fused risk score.
- **Separation of concerns:** browser capture, signal conditioning, learned feature extraction, risk policy, WebSocket transport and persistence are independently organized.
- **Research-to-runtime reproducibility:** a versioned model bundle connects the trained detector, calibration, risk parameters and recorded experiments to the running application.
- **Privacy-aware architecture:** the database stores derived voice embeddings and risk metadata, not raw live or enrolment audio; voice embeddings nevertheless require protection.

## Limitations and Future Scope

- Improve generalization across unseen synthesis techniques, microphones, accents, languages, and noisy channels.
- Reduce false alarms through additional consented speech data, recalibration, and held-out validation before replacing the active model.
- Extend performance testing to less capable CPUs and optimize inference to sustain the 500 ms update interval.
- Add authenticated multi-user sessions, protected biometric storage, monitoring, and secure deployment.
- Explore consent-based enterprise and telecom integrations with a human-in-the-loop verification workflow.

## License

Source code is distributed under the [MIT License](LICENSE). Pretrained models and research datasets retain their respective licenses. The bundled public-corpus speech from LibriSpeech and FLEURS retains its CC BY 4.0 terms. Always obtain consent for use of identifiable voice recordings or voice cloning.

---

**VoxShield AI — identify suspicious speech, assess contextual risk, and support safer verification decisions.**
