# Mele

Coach musical **local-first** en el navegador (ukelele y guitarra eléctrica).

Busca o importa una canción → valida la partitura → mira los acordes → afina si hace falta → toca con feedback del micrófono (✓/✗) → sube de nivel con la práctica.

## Stack

| Pieza | Puerto |
|-------|--------|
| Web (Vite + React) | `5173` |
| API (FastAPI, Docker) | `8787` |
| OpenClaw Gateway | `18789` |
| Ollama (`llama3.2`) | `11434` |

La IA (OpenClaw + Ollama) solo se usa para obtener y normalizar charts. La detección de acordes en vivo es DSP en el navegador: no hay LLM por cada frame de audio.

**Sistemas soportados:** solo macOS y Linux (Windows queda fuera de alcance).

## Inicio rápido

### Requisitos

| Dependencia | Dónde descargarla |
|-------------|-------------------|
| **Docker** | [docker.com/get-started](https://www.docker.com/get-started/) |
| **Node 20+** | [nodejs.org](https://nodejs.org/) |
| **Ollama** (opcional) | [ollama.com/download](https://ollama.com/download) — luego `ollama pull llama3.2` (o `llama3.1`) |
| **OpenClaw** (opcional) | [docs.openclaw.ai](https://docs.openclaw.ai/start/getting-started) — gateway en `:18789` |
| **Python 3.12** (API sin Docker) | [python.org/downloads](https://www.python.org/downloads/) o Homebrew `brew install python@3.12` |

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

## API local sin Docker

Usa **Python 3.12** (no 3.14) para el entorno virtual:

```bash
cd apps/api
/opt/homebrew/bin/python3.12 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
MELE_DATA_DIR=../../data uvicorn mele_api.main:app --reload --port 8787
```

Si el demonio de Docker está activo, lo recomendado sigue siendo `docker compose up --build`.

## Estructura del repo

```txt
apps/api                FastAPI + SQLite
apps/web                UI de práctica (Vite + React)
packages/chord-engine   Detector de acordes por cromagrama (TS)
fixtures/               SongChart JSON de ejemplo
docker-compose.yml
```

Repo: https://github.com/hsaenzG/mele

## Licencia

Personal / MIT para el código. Los charts de acordes que importes son tu responsabilidad; Mele guarda `source_url` para atribución.
