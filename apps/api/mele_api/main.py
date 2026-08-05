from __future__ import annotations

import json
import os
from pathlib import Path

import httpx
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from .models import (
    ChartValidationResult,
    ConfirmChartRequest,
    ImportRequest,
    LearnerProfile,
    PracticeCompleteRequest,
    SearchRequest,
    SongChart,
    SongSummary,
    ValidationIssue,
    utc_now,
)
from .instruments import default_shapes_for, instrument_meta, normalize_instrument
from .progression import apply_xp, compute_session_xp, update_mastery_from_events
from .store import Store, parse_simple_chart
from .validate import build_validation_result

_data_env = os.environ.get("MELE_DATA_DIR")
DATA_DIR = (
    Path(_data_env)
    if _data_env
    else Path(__file__).resolve().parents[3] / "data"
)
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


async def _list_ollama_models(client: httpx.AsyncClient) -> list[str]:
    r = await client.get(f"{OLLAMA_BASE_URL}/api/tags")
    r.raise_for_status()
    models = r.json().get("models") or []
    names: list[str] = []
    for m in models:
        name = m.get("name") or m.get("model")
        if name:
            names.append(name)
    return names


async def _resolve_ollama_model(client: httpx.AsyncClient) -> str:
    """Use OLLAMA_MODEL if installed; otherwise pick a sensible local fallback."""
    names = await _list_ollama_models(client)
    if not names:
        raise RuntimeError(
            f"No Ollama models installed at {OLLAMA_BASE_URL}. "
            f"Run: ollama pull {OLLAMA_MODEL}"
        )

    preferred = OLLAMA_MODEL
    exact = {n for n in names}
    # Accept both "llama3.1" and "llama3.1:latest"
    for n in names:
        base = n.split(":")[0]
        if n == preferred or base == preferred or n.startswith(f"{preferred}:"):
            return n

    # Prefer any llama3.* then first installed model
    for n in names:
        if n.startswith("llama3") or n.split(":")[0].startswith("llama3"):
            return n
    return names[0]


def _seed_fixture() -> None:
    if store.list_songs():
        return
    # Look for fixtures relative to package, Docker image, or repo root
    here = Path(__file__).resolve()
    candidates = [
        here.parents[1] / "fixtures" / "somewhere-over-the-rainbow.json",
        Path("/app/fixtures/somewhere-over-the-rainbow.json"),
    ]
    if len(here.parents) > 3:
        candidates.append(here.parents[3] / "fixtures" / "somewhere-over-the-rainbow.json")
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
    resolved_model = OLLAMA_MODEL
    available: list[str] = []
    try:
        async with httpx.AsyncClient(timeout=2.0) as client:
            available = await _list_ollama_models(client)
            ollama_ok = True
            try:
                resolved_model = await _resolve_ollama_model(client)
            except Exception:
                resolved_model = OLLAMA_MODEL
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
        "ollama_model": resolved_model,
        "ollama_model_configured": OLLAMA_MODEL,
        "ollama_models": available,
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
    chart = parse_simple_chart(
        body.title,
        body.artist,
        body.text,
        body.source_url,
        instrument=body.instrument,
    )
    chart = chart.model_copy(update={"chart_confirmed": False, "chart_confirmed_at": None})
    return store.save_song(chart)


@app.post("/songs/search", response_model=SongChart)
async def search_song(body: SearchRequest) -> SongChart:
    instrument = normalize_instrument(body.instrument)
    cached = store.find_song(body.query, body.artist, instrument=instrument)
    if cached:
        return cached

    # Try OpenClaw skill bridge (best-effort). If unavailable, clear error.
    try:
        chart = await _openclaw_fetch_chart(body.query, body.artist, instrument)
        chart = chart.model_copy(update={"chart_confirmed": False, "chart_confirmed_at": None})
        return store.save_song(chart)
    except Exception as exc:
        raise HTTPException(
            status_code=503,
            detail={
                "error": "chart_not_found",
                "message": (
                    "No hay chart en caché y Ollama no pudo generar uno. "
                    "Abre una canción de la biblioteca, usa «Pegar chart manual», "
                    "o asegúrate de tener un modelo Ollama instalado "
                    f"(configurado: {OLLAMA_MODEL}). Detalle: {exc}"
                ),
                "reason": str(exc),
            },
        ) from exc


@app.post("/songs/{song_id}/validate", response_model=ChartValidationResult)
async def validate_song(song_id: str, use_llm: bool = True) -> ChartValidationResult:
    chart = store.get_song(song_id)
    if not chart:
        raise HTTPException(404, "Song not found")

    llm_reviewed = False
    extra: list[ValidationIssue] = []
    llm_notes: list[str] = []

    if use_llm:
        try:
            llm_notes, llm_issues = await _llm_review_chart(chart)
            extra.extend(llm_issues)
            llm_reviewed = True
        except Exception as exc:
            extra.append(
                ValidationIssue(
                    severity="info",
                    code="llm_unavailable",
                    message=f"No se pudo hacer la revisión musical con Ollama ({exc}). Se usó solo la validación estructural.",
                )
            )

    result = build_validation_result(
        chart,
        llm_reviewed=llm_reviewed,
        llm_notes=llm_notes,
        extra_issues=extra,
    )
    return result.model_copy(update={"chart": chart})


@app.post("/songs/{song_id}/confirm", response_model=SongChart)
def confirm_song(song_id: str, body: ConfirmChartRequest | None = None) -> SongChart:
    """Mark chart as reviewed/confirmed so practice can start."""
    body = body or ConfirmChartRequest()
    chart = store.get_song(song_id)
    if not chart:
        raise HTTPException(404, "Song not found")

    structural = build_validation_result(chart, llm_reviewed=False)
    if structural.status == "failed" and not body.force:
        raise HTTPException(
            status_code=400,
            detail={
                "error": "validation_failed",
                "message": structural.summary,
                "issues": [i.model_dump() for i in structural.issues if i.severity == "error"],
            },
        )

    confirmed = chart.model_copy(
        update={"chart_confirmed": True, "chart_confirmed_at": utc_now()}
    )
    return store.save_song(confirmed)


async def _llm_review_chart(chart: SongChart) -> tuple[list[str], list[ValidationIssue]]:
    """Ask Ollama to sanity-check musical correctness of the chart. Best-effort."""
    compact = {
        "title": chart.title,
        "artist": chart.artist,
        "key": chart.key,
        "tempo_bpm": chart.tempo_bpm,
        "time_signature": chart.time_signature,
        "chord_vocabulary": chart.chord_vocabulary,
        "sections": [
            {
                "name": s.name,
                "lines": [
                    {
                        "lyrics": ln.lyrics,
                        "chords": [
                            {
                                "chord": ev.chord,
                                "start_beat": ev.start_beat,
                                "beat_length": ev.beat_length,
                            }
                            for ev in ln.chords
                        ],
                    }
                    for ln in s.lines
                ],
            }
            for s in chart.sections
        ],
        "shapes": {k: v.frets for k, v in chart.shapes.items()},
    }

    async with httpx.AsyncClient(timeout=90.0) as client:
        model = await _resolve_ollama_model(client)
        prompt = {
            "model": model,
            "stream": False,
            "format": "json",
            "messages": [
                {
                    "role": "system",
                    "content": (
                        "You review ukulele SongCharts for musical plausibility. "
                        "Return ONLY JSON with keys:\n"
                        "ok (boolean),\n"
                        "notes (string array of short Spanish observations),\n"
                        "issues (array of {severity: warning|error|info, message: string in Spanish}).\n"
                        "Check: typical chord progression for the song if known, tempo, "
                        "whether lyrics/chords align, missing sections, wrong key, "
                        "unrealistic beat lengths. Be concise. If unsure, ok=true with notes."
                    ),
                },
                {
                    "role": "user",
                    "content": json.dumps(compact, ensure_ascii=False),
                },
            ],
        }
        r = await client.post(f"{OLLAMA_BASE_URL}/api/chat", json=prompt)
        r.raise_for_status()
        data = r.json()
        content = data.get("message", {}).get("content") or "{}"
        raw = json.loads(content)

    notes = [str(n) for n in (raw.get("notes") or []) if str(n).strip()][:8]
    issues: list[ValidationIssue] = []
    for item in raw.get("issues") or []:
        if not isinstance(item, dict):
            continue
        sev = str(item.get("severity") or "warning").lower()
        if sev not in {"error", "warning", "info"}:
            sev = "warning"
        msg = str(item.get("message") or "").strip()
        if not msg:
            continue
        issues.append(
            ValidationIssue(
                severity=sev,
                code="llm_musical_review",
                message=msg,
            )
        )
    if raw.get("ok") is False and not any(i.severity == "error" for i in issues):
        issues.append(
            ValidationIssue(
                severity="warning",
                code="llm_not_ok",
                message="La revisión musical marcó la partitura como dudosa.",
            )
        )
    return notes, issues


async def _openclaw_fetch_chart(
    query: str, artist: str | None, instrument: str = "ukulele"
) -> SongChart:
    """
    Best-effort: ask Ollama for a structured SongChart for ukulele or electric guitar.
    """
    inst = normalize_instrument(instrument)
    meta = instrument_meta(inst)
    n = meta["string_count"]
    if inst == "electric_guitar":
        shape_help = (
            f"shapes: OBJECT mapping chord → {{frets:[E,A,D,G,B,e] ({n} ints), fingers:[...]}}. "
            "Use -1 for muted strings. Example C: "
            '{"C":{"frets":[-1,3,2,0,1,0],"fingers":[0,3,2,0,1,0]}}. Never an array.\n'
            "Use common open/barre guitar shapes for electric guitar in standard tuning."
        )
        inst_line = f'instrument="electric_guitar", tuning="EADGBE",'
    else:
        shape_help = (
            f"shapes: OBJECT mapping chord → {{frets:[G,C,E,A] ({n} ints), fingers:[...]}}. "
            'Example C: {"C":{"frets":[0,0,0,3],"fingers":[0,0,0,3]}}. Never an array.\n'
            "Use simple open ukulele chords."
        )
        inst_line = f'instrument="ukulele", tuning="GCEA",'

    async with httpx.AsyncClient(timeout=120.0) as client:
        model = await _resolve_ollama_model(client)
        prompt = {
            "model": model,
            "stream": False,
            "format": "json",
            "messages": [
                {
                    "role": "system",
                    "content": (
                        f"Return ONLY JSON for a {meta['label']} SongChart. Required fields:\n"
                        f"id (string slug), title, artist, {inst_line}\n"
                        "key (string or null), tempo_bpm (integer), time_signature=\"4/4\",\n"
                        "source_url (string), warnings (string array),\n"
                        "difficulty (INTEGER 1-5 only, never a word),\n"
                        "difficulty_reasons (string array),\n"
                        "chord_vocabulary (array of chord names like C, Am, F, G),\n"
                        "sections: [{name, lines:[{lyrics, chords:[{chord,start_beat,beat_length}]}]}],\n"
                        f"{shape_help}\n"
                        "IMPORTANT timing: tempo_bpm should match the song; each chord needs "
                        "realistic beat_length (usually 2 or 4 in 4/4). Order chords as played "
                        "in the song across Intro/Verse/Chorus sections with lyrics.\n"
                        "If you do not know the song, still return a plausible beginner "
                        "progression and set warnings accordingly."
                    ),
                },
                {
                    "role": "user",
                    "content": json.dumps(
                        {
                            "query": query,
                            "artist": artist,
                            "instrument": inst,
                            "tuning": meta["tuning"],
                        }
                    ),
                },
            ],
        }
        r = await client.post(f"{OLLAMA_BASE_URL}/api/chat", json=prompt)
        r.raise_for_status()
        data = r.json()
        content = data.get("message", {}).get("content") or "{}"
        raw = json.loads(content)
        normalized = _normalize_llm_chart(raw, query, artist, model, inst)
        return SongChart.model_validate(normalized).ensure_vocabulary()


_DIFFICULTY_WORDS = {
    "beginner": 1,
    "easy": 1,
    "novice": 1,
    "intermediate": 3,
    "medium": 3,
    "advanced": 4,
    "hard": 4,
    "expert": 5,
}


def _coerce_difficulty(value: object) -> int:
    if isinstance(value, bool):
        return 1
    if isinstance(value, (int, float)):
        return max(1, min(5, int(value)))
    if isinstance(value, str):
        text = value.strip().lower()
        if text in _DIFFICULTY_WORDS:
            return _DIFFICULTY_WORDS[text]
        digits = "".join(ch for ch in text if ch.isdigit())
        if digits:
            return max(1, min(5, int(digits)))
    return 1


def _collect_chords(raw: dict) -> list[str]:
    vocab = raw.get("chord_vocabulary")
    found: list[str] = []
    if isinstance(vocab, list):
        for item in vocab:
            if isinstance(item, str) and item and item not in found:
                found.append(item)
    sections = raw.get("sections")
    if isinstance(sections, list):
        for section in sections:
            if not isinstance(section, dict):
                continue
            for line in section.get("lines") or []:
                if not isinstance(line, dict):
                    continue
                for event in line.get("chords") or []:
                    if isinstance(event, dict):
                        chord = event.get("chord")
                    elif isinstance(event, str):
                        chord = event
                    else:
                        continue
                    if isinstance(chord, str) and chord and chord not in found:
                        found.append(chord)
    return found or ["C", "Am", "F", "G"]


def _normalize_shapes(
    raw_shapes: object, chords: list[str], instrument: str = "ukulele"
) -> dict[str, dict]:
    meta = instrument_meta(instrument)
    n = meta["string_count"]
    defaults = default_shapes_for(instrument)
    out: dict[str, dict] = {}
    if isinstance(raw_shapes, dict):
        for name, shape in raw_shapes.items():
            if not isinstance(name, str):
                continue
            if isinstance(shape, dict) and isinstance(shape.get("frets"), list):
                frets = [int(x) for x in shape["frets"][:n]]
                while len(frets) < n:
                    frets.append(0)
                fingers = shape.get("fingers") or []
                if not isinstance(fingers, list):
                    fingers = []
                out[name] = {
                    "frets": frets,
                    "fingers": [int(x) for x in fingers[:n]] or frets,
                }
    for chord in chords:
        if chord not in out:
            out[chord] = defaults.get(
                chord, {"frets": [0] * n, "fingers": []}
            )
    return out


def _normalize_sections(raw: dict, chords: list[str]) -> list[dict]:
    sections = raw.get("sections")
    if isinstance(sections, list) and sections:
        normalized = []
        for section in sections:
            if not isinstance(section, dict):
                continue
            lines_out = []
            for line in section.get("lines") or []:
                if not isinstance(line, dict):
                    continue
                events = []
                beat = 0.0
                for event in line.get("chords") or []:
                    if isinstance(event, str):
                        chord = event
                        length = 4.0
                        start = beat
                    elif isinstance(event, dict) and event.get("chord"):
                        chord = str(event["chord"])
                        start = float(event.get("start_beat", beat))
                        length = float(event.get("beat_length", 4))
                    else:
                        continue
                    events.append(
                        {"chord": chord, "start_beat": start, "beat_length": length}
                    )
                    beat = start + length
                lines_out.append({"lyrics": str(line.get("lyrics") or ""), "chords": events})
            if lines_out:
                normalized.append(
                    {"name": str(section.get("name") or "Section"), "lines": lines_out}
                )
        if normalized:
            return normalized

    # Minimal fallback progression so practice still works
    events = [
        {"chord": chords[i % len(chords)], "start_beat": float(i * 4), "beat_length": 4.0}
        for i in range(min(8, max(4, len(chords) * 2)))
    ]
    return [
        {
            "name": "Main",
            "lines": [{"lyrics": "(generated chart)", "chords": events}],
        }
    ]


def _normalize_llm_chart(
    raw: dict,
    query: str,
    artist: str | None,
    model: str,
    instrument: str = "ukulele",
) -> dict:
    import re

    inst = normalize_instrument(instrument or raw.get("instrument"))
    meta = instrument_meta(inst)
    title = str(raw.get("title") or query).strip() or query
    art = str(raw.get("artist") or artist or "Unknown").strip() or "Unknown"
    raw_id = str(raw.get("id") or f"{title}-{art}-{inst}").lower().replace(" ", "-")
    if inst.replace("_", "-") not in raw_id and inst not in raw_id:
        raw_id = f"{raw_id}-{inst}"
    song_id = re.sub(r"[^a-z0-9\-]+", "-", raw_id).strip("-")[:80]
    chords = _collect_chords(raw)
    warnings = raw.get("warnings") if isinstance(raw.get("warnings"), list) else []
    warnings = [str(w) for w in warnings]
    warnings.append(
        f"Generated/normalized via local Ollama ({model}; {meta['label']}; OpenClaw skill pending)"
    )

    tempo = raw.get("tempo_bpm", 60)
    try:
        tempo_bpm = int(tempo) if tempo is not None else 60
    except (TypeError, ValueError):
        tempo_bpm = 60

    reasons = raw.get("difficulty_reasons")
    if not isinstance(reasons, list):
        reasons = [f"{len(chords)} chords"]

    return {
        "id": song_id,
        "title": title,
        "artist": art,
        "instrument": inst,
        "tuning": meta["tuning"],
        "key": raw.get("key") if isinstance(raw.get("key"), (str, type(None))) else None,
        "tempo_bpm": tempo_bpm,
        "time_signature": str(raw.get("time_signature") or "4/4"),
        "source_url": str(raw.get("source_url") or "ollama://local-fallback"),
        "warnings": warnings,
        "difficulty": _coerce_difficulty(raw.get("difficulty")),
        "difficulty_reasons": [str(r) for r in reasons],
        "chord_vocabulary": chords,
        "sections": _normalize_sections(raw, chords),
        "shapes": _normalize_shapes(raw.get("shapes"), chords, inst),
    }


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
