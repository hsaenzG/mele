from __future__ import annotations

import json
import re
import sqlite3
from pathlib import Path
from typing import Any

from .models import LearnerProfile, SongChart, SongSummary, utc_now
from .progression import DEFAULT_UNLOCKED, LEVELS, title_for_level, xp_to_next


class Store:
    def __init__(self, data_dir: Path) -> None:
        self.data_dir = data_dir
        self.charts_dir = data_dir / "charts"
        self.db_path = data_dir / "mele.sqlite"
        self.data_dir.mkdir(parents=True, exist_ok=True)
        self.charts_dir.mkdir(parents=True, exist_ok=True)
        self._init_db()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_db(self) -> None:
        with self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS songs (
                    id TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    artist TEXT NOT NULL,
                    path TEXT NOT NULL,
                    source_url TEXT,
                    fetched_at TEXT,
                    key TEXT,
                    difficulty INTEGER DEFAULT 1
                );
                CREATE TABLE IF NOT EXISTS practice_sessions (
                    id TEXT PRIMARY KEY,
                    song_id TEXT,
                    started_at TEXT,
                    ended_at TEXT,
                    summary_json TEXT,
                    xp_earned INTEGER DEFAULT 0,
                    ranked INTEGER DEFAULT 1
                );
                CREATE TABLE IF NOT EXISTS learner (
                    learner_id TEXT PRIMARY KEY,
                    level INTEGER NOT NULL,
                    xp INTEGER NOT NULL,
                    title TEXT NOT NULL,
                    stats_json TEXT NOT NULL,
                    unlocked_json TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );
                """
            )
            row = conn.execute(
                "SELECT learner_id FROM learner WHERE learner_id = ?", ("local",)
            ).fetchone()
            if not row:
                profile = LearnerProfile(
                    stats={
                        "songs_completed": 0,
                        "total_correct_chords": 0,
                        "total_practice_minutes": 0,
                        "chord_mastery": {},
                        "daily_xp": {},
                    },
                    unlocked=DEFAULT_UNLOCKED.copy(),
                )
                self._upsert_learner(conn, profile)

    def _upsert_learner(self, conn: sqlite3.Connection, profile: LearnerProfile) -> None:
        conn.execute(
            """
            INSERT INTO learner (learner_id, level, xp, title, stats_json, unlocked_json, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(learner_id) DO UPDATE SET
              level=excluded.level,
              xp=excluded.xp,
              title=excluded.title,
              stats_json=excluded.stats_json,
              unlocked_json=excluded.unlocked_json,
              updated_at=excluded.updated_at
            """,
            (
                profile.learner_id,
                profile.level,
                profile.xp,
                profile.title,
                json.dumps(profile.stats),
                json.dumps(profile.unlocked),
                profile.updated_at,
            ),
        )

    def get_learner(self) -> LearnerProfile:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM learner WHERE learner_id = ?", ("local",)
            ).fetchone()
            assert row is not None
            level = int(row["level"])
            xp = int(row["xp"])
            return LearnerProfile(
                learner_id=row["learner_id"],
                level=level,
                xp=xp,
                xp_to_next_level=xp_to_next(level),
                title=row["title"],
                stats=json.loads(row["stats_json"]),
                unlocked=json.loads(row["unlocked_json"]),
                updated_at=row["updated_at"],
            )

    def save_learner(self, profile: LearnerProfile) -> None:
        profile.updated_at = utc_now()
        with self._connect() as conn:
            self._upsert_learner(conn, profile)

    def save_song(self, chart: SongChart) -> SongChart:
        chart = chart.ensure_vocabulary()
        path = self.charts_dir / f"{chart.id}.json"
        path.write_text(chart.model_dump_json(indent=2), encoding="utf-8")
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO songs (id, title, artist, path, source_url, fetched_at, key, difficulty)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                  title=excluded.title,
                  artist=excluded.artist,
                  path=excluded.path,
                  source_url=excluded.source_url,
                  fetched_at=excluded.fetched_at,
                  key=excluded.key,
                  difficulty=excluded.difficulty
                """,
                (
                    chart.id,
                    chart.title,
                    chart.artist,
                    str(path),
                    chart.source_url,
                    chart.fetched_at,
                    chart.key,
                    chart.difficulty,
                ),
            )
        return chart

    def list_songs(self) -> list[SongSummary]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT id, title, artist, key, difficulty, source_url, fetched_at, path FROM songs ORDER BY title"
            ).fetchall()
        out: list[SongSummary] = []
        for r in rows:
            instrument = "ukulele"
            path = Path(r["path"])
            if path.exists():
                try:
                    chart = SongChart.model_validate_json(path.read_text(encoding="utf-8"))
                    instrument = chart.instrument or "ukulele"
                except Exception:
                    pass
            out.append(
                SongSummary(
                    id=r["id"],
                    title=r["title"],
                    artist=r["artist"],
                    key=r["key"],
                    difficulty=r["difficulty"],
                    source_url=r["source_url"],
                    fetched_at=r["fetched_at"],
                    instrument=instrument,
                )
            )
        return out

    def get_song(self, song_id: str) -> SongChart | None:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT path FROM songs WHERE id = ?", (song_id,)
            ).fetchone()
        if not row:
            return None
        path = Path(row["path"])
        if not path.exists():
            return None
        return SongChart.model_validate_json(path.read_text(encoding="utf-8"))

    def find_song(
        self, query: str, artist: str | None = None, instrument: str | None = None
    ) -> SongChart | None:
        q = query.strip().lower()
        with self._connect() as conn:
            rows = conn.execute("SELECT id, title, artist, path FROM songs").fetchall()
        for row in rows:
            title = row["title"].lower()
            art = row["artist"].lower()
            if q in title or title in q:
                if artist and artist.lower() not in art:
                    continue
                path = Path(row["path"])
                if path.exists():
                    chart = SongChart.model_validate_json(path.read_text(encoding="utf-8"))
                    if instrument and (chart.instrument or "ukulele") != instrument:
                        continue
                    return chart
        return None

    def create_session(self, song_id: str, ranked: bool = True) -> str:
        import uuid

        session_id = str(uuid.uuid4())
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO practice_sessions (id, song_id, started_at, ranked)
                VALUES (?, ?, ?, ?)
                """,
                (session_id, song_id, utc_now(), 1 if ranked else 0),
            )
        return session_id

    def complete_session(
        self, session_id: str, summary: dict[str, Any], xp_earned: int
    ) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                UPDATE practice_sessions
                SET ended_at = ?, summary_json = ?, xp_earned = ?
                WHERE id = ?
                """,
                (utc_now(), json.dumps(summary), xp_earned, session_id),
            )


def slugify(title: str, artist: str, instrument: str = "ukulele") -> str:
    base = f"{title}-{artist}-{instrument}".lower()
    base = re.sub(r"[^a-z0-9]+", "-", base).strip("-")
    return base[:80] or "song"


def parse_simple_chart(
    title: str,
    artist: str,
    text: str,
    source_url: str | None,
    instrument: str = "ukulele",
) -> SongChart:
    """Parse a simple pasted chart: lines of chords like C  Am  F  G and lyric lines."""
    from .instruments import default_shapes_for, instrument_meta, normalize_instrument

    inst = normalize_instrument(instrument)
    meta = instrument_meta(inst)
    lines = [ln.rstrip() for ln in text.splitlines() if ln.strip()]
    chord_token = re.compile(r"^[A-G](?:#|b)?(?:maj7|m7|sus2|sus4|dim|aug|add9|m|7)?$")
    chart_lines = []
    vocab: list[str] = []

    i = 0
    while i < len(lines):
        parts = lines[i].split()
        if parts and all(chord_token.match(p) for p in parts):
            lyrics = lines[i + 1] if i + 1 < len(lines) and not all(
                chord_token.match(p) for p in lines[i + 1].split()
            ) else ""
            events = []
            beat = 0.0
            for p in parts:
                if p not in vocab:
                    vocab.append(p)
                events.append({"chord": p, "start_beat": beat, "beat_length": 4})
                beat += 4
            chart_lines.append({"lyrics": lyrics, "chords": events})
            i += 2 if lyrics else 1
        else:
            chart_lines.append({"lyrics": lines[i], "chords": []})
            i += 1

    difficulty = 1
    if len(vocab) >= 7:
        difficulty = 3
    elif len(vocab) >= 5:
        difficulty = 2

    defaults = default_shapes_for(inst)
    shapes = {c: defaults.get(c, {"frets": [0] * meta["string_count"], "fingers": []}) for c in vocab}

    return SongChart(
        id=slugify(title, artist, inst),
        title=title,
        artist=artist,
        instrument=inst,
        tuning=meta["tuning"],
        source_url=source_url,
        difficulty=difficulty,
        difficulty_reasons=[f"{len(vocab)} chords"],
        chord_vocabulary=vocab,
        sections=[{"name": "Main", "lines": chart_lines}],
        shapes=shapes,
        warnings=["Imported from pasted text"],
    )
