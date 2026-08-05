from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from pydantic import BaseModel, Field


def utc_now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


class ChordEvent(BaseModel):
    chord: str
    start_beat: float = 0
    beat_length: float = 4


class ChartLine(BaseModel):
    lyrics: str = ""
    chords: list[ChordEvent] = Field(default_factory=list)


class ChartSection(BaseModel):
    name: str = "Section"
    lines: list[ChartLine] = Field(default_factory=list)


class ChordShape(BaseModel):
    frets: list[int]
    fingers: list[int] = Field(default_factory=list)


class SongChart(BaseModel):
    id: str
    title: str
    artist: str = "Unknown"
    instrument: str = "ukulele"
    tuning: str = "GCEA"
    key: str | None = None
    tempo_bpm: int | None = 60
    time_signature: str = "4/4"
    source_url: str | None = None
    fetched_at: str = Field(default_factory=utc_now)
    warnings: list[str] = Field(default_factory=list)
    difficulty: int = 1
    difficulty_reasons: list[str] = Field(default_factory=list)
    chord_vocabulary: list[str] = Field(default_factory=list)
    sections: list[ChartSection] = Field(default_factory=list)
    shapes: dict[str, ChordShape] = Field(default_factory=dict)
    # User confirmed the chart after the validation step
    chart_confirmed: bool = False
    chart_confirmed_at: str | None = None

    def ensure_vocabulary(self) -> SongChart:
        if self.chord_vocabulary:
            return self
        found: list[str] = []
        for section in self.sections:
            for line in section.lines:
                for event in line.chords:
                    if event.chord not in found:
                        found.append(event.chord)
        return self.model_copy(update={"chord_vocabulary": found})


class ValidationIssue(BaseModel):
    severity: str  # error | warning | info
    code: str
    message: str
    path: str | None = None


class ChartValidationResult(BaseModel):
    song_id: str
    status: str  # passed | passed_with_warnings | failed
    checked_at: str
    issues: list[ValidationIssue] = Field(default_factory=list)
    llm_reviewed: bool = False
    can_practice: bool = True
    summary: str = ""
    chart: SongChart | None = None


class ConfirmChartRequest(BaseModel):
    force: bool = False  # allow practice even with warnings (not errors)


class SongSummary(BaseModel):
    id: str
    title: str
    artist: str
    key: str | None = None
    difficulty: int = 1
    source_url: str | None = None
    fetched_at: str | None = None
    instrument: str = "ukulele"


class SearchRequest(BaseModel):
    query: str
    artist: str | None = None
    instrument: str = "ukulele"


class ImportRequest(BaseModel):
    title: str
    artist: str = "Unknown"
    text: str
    source_url: str | None = "manual://paste"
    instrument: str = "ukulele"


class PracticeEvent(BaseModel):
    ts: int
    expected: str
    detected: str | None = None
    confidence: float = 0.0
    result: str  # correct | incorrect | listening | silent


class PracticeCompleteRequest(BaseModel):
    events: list[PracticeEvent] = Field(default_factory=list)
    practice_minutes: float = 0
    ranked: bool = True


class LearnerProfile(BaseModel):
    learner_id: str = "local"
    level: int = 1
    xp: int = 0
    xp_to_next_level: int = 200
    title: str = "New string"
    stats: dict[str, Any] = Field(default_factory=dict)
    unlocked: dict[str, Any] = Field(default_factory=dict)
    updated_at: str = Field(default_factory=utc_now)
    leveled_up: bool = False
    xp_earned_last: int = 0
