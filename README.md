# Mele

Personal **local-first** ukulele coach in the browser.

Search/import a song → see chords → play with mic feedback (✓/✗) → level up as you practice.

## Stack

| Piece | Port |
|-------|------|
| Web (Vite + React) | `5173` |
| API (FastAPI, Docker) | `8787` |
| OpenClaw Gateway | `18789` |
| Ollama (`llama3.1`) | `11434` |

AI (OpenClaw + Ollama) is only used to acquire/normalize charts. Live chord detection is DSP in the browser — no LLM per audio frame.

## Quick start

### Prerequisites

- Docker
- Node 20+
- (Optional) Ollama + `ollama pull llama3.1`
- (Optional) OpenClaw gateway on `:18789`

### API

```bash
docker compose up --build
# → http://localhost:8787/docs
```

### Web

```bash
cd apps/web && npm install && npm run dev
# → http://localhost:5173
```

## Note for local API without Docker

Use **Python 3.12** (not 3.14) for the venv:

```bash
cd apps/api
/opt/homebrew/bin/python3.12 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
MELE_DATA_DIR=../../data uvicorn mele_api.main:app --reload --port 8787
```

Docker remains the preferred path when the daemon is running (`docker compose up --build`).

## Repo layout

```txt
apps/api          FastAPI + SQLite
apps/web          Vite React practice UI
packages/chord-engine   Chromagram chord matcher (TS)
fixtures/         Sample SongChart JSON
docker-compose.yml
```

## Design source of truth

Obsidian vault: `hazel-Developer-Insight-Engine/Projects/Mele`

## License

Personal / MIT for code. Chord charts you import remain your responsibility; Mele stores `source_url` for attribution.
