from __future__ import annotations

import json
import os
from pathlib import Path

import httpx
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from .models import (
    ImportRequest,
    LearnerProfile,
    PracticeCompleteRequest,
    SearchRequest,
    SongChart,
    SongSummary,
)
from .progression import apply_xp, compute_session_xp, update_mastery_from_events
from .store import Store, parse_simple_chart

DATA_DIR = Path(os.environ.get("MELE_DATA_DIR", Path(__file__).resolve().parents[3] / "data"))
OLLAMA_BASE_URL = os.environ.get("OLLAMA_BASE_URL", "http://127.0.0.1:11434")
OLLAMA_MODEL = os.environ.get("OLLAMA_MODEL", "llama3.1")
OPENCLAW_GATEWAY_URL = os.environ.get("OPENCLAW_GATEWAY_URL", "http://127.0.0.1:18789")
CORS_ORIGINS = [
    o.strip()
    for o in os.environ.get("CORS_ORIGINS", "http://localhost:5173").split(",")
    if o.strip()
]

store = Store(DATA_DIR)
app = FastAPI(title="Mele API", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _seed_fixture() -> None:
    if store.list_songs():
        return
    # Look for fixtures relative to repo root
    candidates = [
        Path(__file__).resolve().parents[1] / "fixtures" / "somewhere-over-the-rainbow.json",
        Path(__file__).resolve().parents[3] / "fixtures" / "somewhere-over-the-rainbow.json",
        Path("/app/fixtures/somewhere-over-the-rainbow.json"),
    ]
    for path in candidates:
        if path.exists():
            chart = SongChart.model_validate_json(path.read_text(encoding="utf-8"))
            store.save_song(chart)
            break


@app.on_event("startup")
def startup() -> None:
    _seed_fixture()


@app.get("/health")
async def health() -> dict:
    ollama_ok = False
    openclaw_ok = False
    try:
        async with httpx.AsyncClient(timeout=2.0) as client:
            r = await client.get(f"{OLLAMA_BASE_URL}/api/tags")
            ollama_ok = r.status_code == 200
    except Exception:
        ollama_ok = False
    try:
        async with httpx.AsyncClient(timeout=2.0) as client:
            r = await client.get(OPENCLAW_GATEWAY_URL)
            openclaw_ok = r.status_code < 500
    except Exception:
        openclaw_ok = False
    return {
        "ok": True,
        "ollama": ollama_ok,
        "openclaw": openclaw_ok,
        "ollama_model": OLLAMA_MODEL,
        "data_dir": str(DATA_DIR),
    }


@app.get("/songs", response_model=list[SongSummary])
def list_songs() -> list[SongSummary]:
    return store.list_songs()


@app.get("/songs/{song_id}", response_model=SongChart)
def get_song(song_id: str) -> SongChart:
    chart = store.get_song(song_id)
    if not chart:
        raise HTTPException(404, "Song not found")
    return chart


@app.post("/songs/import", response_model=SongChart)
def import_song(body: ImportRequest) -> SongChart:
    chart = parse_simple_chart(body.title, body.artist, body.text, body.source_url)
    return store.save_song(chart)


@app.post("/songs/search", response_model=SongChart)
async def search_song(body: SearchRequest) -> SongChart:
    cached = store.find_song(body.query, body.artist)
    if cached:
        return cached

    # Try OpenClaw skill bridge (best-effort). If unavailable, clear error.
    try:
        chart = await _openclaw_fetch_chart(body.query, body.artist)
        return store.save_song(chart)
    except Exception as exc:
        raise HTTPException(
            status_code=503,
            detail={
                "error": "chart_not_found",
                "message": (
                    "No cache hit and OpenClaw/Ollama could not fetch a chart. "
                    "Import a pasted chart via POST /songs/import, or start OpenClaw + Ollama."
                ),
                "reason": str(exc),
            },
        ) from exc


async def _openclaw_fetch_chart(query: str, artist: str | None) -> SongChart:
    """
    Best-effort: ask Ollama directly to invent a *placeholder* structured chart
    only when we cannot reach a real OpenClaw skill. Prefer OpenClaw HTTP if present.

    For v0.1 we call Ollama with a strict JSON schema instruction as a local fallback
    path B from the docs (still local, no cloud LLM).
    """
    # Probe OpenClaw — if it responds we still fall through to Ollama normalize for MVP
    # until a dedicated skill endpoint is wired.
    prompt = {
        "model": OLLAMA_MODEL,
        "stream": False,
        "format": "json",
        "messages": [
            {
                "role": "system",
                "content": (
                    "Return ONLY JSON for a ukulele SongChart with keys: "
                    "id,title,artist,instrument,tuning,key,tempo_bpm,time_signature,"
                    "source_url,warnings,difficulty,difficulty_reasons,chord_vocabulary,"
                    "sections (name, lines[{lyrics, chords[{chord,start_beat,beat_length}]}]), shapes. "
                    "Use simple open chords. instrument=ukelele tuning=GCEA. "
                    "If you do not know the song, still return a plausible beginner progression "
                    "and set warnings accordingly. Do not wrap in markdown."
                ),
            },
            {
                "role": "user",
                "content": json.dumps({"query": query, "artist": artist, "instrument": "ukulele"}),
            },
        ],
    }
    async with httpx.AsyncClient(timeout=120.0) as client:
        r = await client.post(f"{OLLAMA_BASE_URL}/api/chat", json=prompt)
        r.raise_for_status()
        data = r.json()
        content = data.get("message", {}).get("content") or "{}"
        raw = json.loads(content)
        if "id" not in raw:
            raw["id"] = f"{query}-{artist or 'unknown'}".lower().replace(" ", "-")[:80]
        raw.setdefault("warnings", [])
        raw["warnings"].append("Generated/normalized via local Ollama fallback (OpenClaw skill pending)")
        raw.setdefault("source_url", "ollama://local-fallback")
        return SongChart.model_validate(raw).ensure_vocabulary()


@app.get("/learner", response_model=LearnerProfile)
def get_learner() -> LearnerProfile:
    return store.get_learner()


@app.post("/practice/sessions")
def start_session(payload: dict) -> dict:
    song_id = payload.get("song_id")
    if not song_id:
        raise HTTPException(400, "song_id required")
    ranked = bool(payload.get("ranked", True))
    session_id = store.create_session(song_id, ranked=ranked)
    return {"session_id": session_id}


@app.post("/practice/sessions/{session_id}/complete", response_model=LearnerProfile)
def complete_session(session_id: str, body: PracticeCompleteRequest) -> LearnerProfile:
    xp, summary = compute_session_xp(body.events, body.practice_minutes, body.ranked)
    profile = store.get_learner()
    profile = update_mastery_from_events(profile, body.events)
    profile = apply_xp(profile, xp, summary, body.practice_minutes)
    store.save_learner(profile)
    store.complete_session(session_id, summary, profile.xp_earned_last)
    return profile
