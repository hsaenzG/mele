"""Instrument profiles for Mele (ukulele + electric guitar)."""

from __future__ import annotations

InstrumentId = str  # "ukulele" | "electric_guitar"

INSTRUMENTS: dict[str, dict] = {
    "ukulele": {
        "id": "ukulele",
        "label": "Ukelele",
        "tuning": "GCEA",
        "string_count": 4,
        "string_names": ["G", "C", "E", "A"],  # low→high storage order
    },
    "electric_guitar": {
        "id": "electric_guitar",
        "label": "Guitarra eléctrica",
        "tuning": "EADGBE",
        "string_count": 6,
        "string_names": ["E", "A", "D", "G", "B", "e"],
    },
}

DEFAULT_UKE_SHAPES: dict[str, dict] = {
    "C": {"frets": [0, 0, 0, 3], "fingers": [0, 0, 0, 3]},
    "Am": {"frets": [2, 0, 0, 0], "fingers": [2, 0, 0, 0]},
    "F": {"frets": [2, 0, 1, 0], "fingers": [2, 0, 1, 0]},
    "G": {"frets": [0, 2, 3, 2], "fingers": [0, 1, 3, 2]},
    "Em": {"frets": [0, 4, 3, 2], "fingers": [0, 3, 2, 1]},
    "Dm": {"frets": [2, 2, 1, 0], "fingers": [2, 3, 1, 0]},
    "A": {"frets": [2, 1, 0, 0], "fingers": [2, 1, 0, 0]},
    "D": {"frets": [2, 2, 2, 0], "fingers": [1, 2, 3, 0]},
    "G7": {"frets": [0, 2, 1, 2], "fingers": [0, 2, 1, 3]},
    "C7": {"frets": [0, 0, 0, 1], "fingers": [0, 0, 0, 1]},
    "Bm": {"frets": [4, 2, 2, 2], "fingers": [3, 1, 1, 1]},
    "E7": {"frets": [1, 2, 0, 2], "fingers": [1, 2, 0, 3]},
    "A7": {"frets": [0, 1, 0, 0], "fingers": [0, 1, 0, 0]},
    "B7": {"frets": [2, 3, 2, 2], "fingers": [1, 3, 2, 4]},
}

# Frets low→high E A D G B e; -1 = muted
DEFAULT_GUITAR_SHAPES: dict[str, dict] = {
    "C": {"frets": [-1, 3, 2, 0, 1, 0], "fingers": [0, 3, 2, 0, 1, 0]},
    "Am": {"frets": [-1, 0, 2, 2, 1, 0], "fingers": [0, 0, 2, 3, 1, 0]},
    "F": {"frets": [1, 3, 3, 2, 1, 1], "fingers": [1, 3, 4, 2, 1, 1]},
    "G": {"frets": [3, 2, 0, 0, 0, 3], "fingers": [2, 1, 0, 0, 0, 3]},
    "Em": {"frets": [0, 2, 2, 0, 0, 0], "fingers": [0, 2, 3, 0, 0, 0]},
    "Dm": {"frets": [-1, -1, 0, 2, 3, 1], "fingers": [0, 0, 0, 2, 3, 1]},
    "A": {"frets": [-1, 0, 2, 2, 2, 0], "fingers": [0, 0, 2, 3, 4, 0]},
    "D": {"frets": [-1, -1, 0, 2, 3, 2], "fingers": [0, 0, 0, 1, 3, 2]},
    "G7": {"frets": [3, 2, 0, 0, 0, 1], "fingers": [3, 2, 0, 0, 0, 1]},
    "C7": {"frets": [-1, 3, 2, 3, 1, 0], "fingers": [0, 3, 2, 4, 1, 0]},
    "Bm": {"frets": [-1, 2, 4, 4, 3, 2], "fingers": [0, 1, 3, 4, 2, 1]},
    "E": {"frets": [0, 2, 2, 1, 0, 0], "fingers": [0, 2, 3, 1, 0, 0]},
    "E7": {"frets": [0, 2, 0, 1, 0, 0], "fingers": [0, 2, 0, 1, 0, 0]},
    "A7": {"frets": [-1, 0, 2, 0, 2, 0], "fingers": [0, 0, 2, 0, 3, 0]},
    "B7": {"frets": [-1, 2, 1, 2, 0, 2], "fingers": [0, 2, 1, 3, 0, 4]},
}


def normalize_instrument(raw: str | None) -> str:
    value = (raw or "ukulele").strip().lower().replace(" ", "_").replace("-", "_")
    aliases = {
        "uke": "ukulele",
        "ukulele": "ukulele",
        "guitar": "electric_guitar",
        "guitarra": "electric_guitar",
        "electric_guitar": "electric_guitar",
        "electricguitar": "electric_guitar",
        "guitarra_electrica": "electric_guitar",
        "guitarra_eléctrica": "electric_guitar",
    }
    return aliases.get(value, "ukulele" if value not in INSTRUMENTS else value)


def instrument_meta(instrument: str | None) -> dict:
    key = normalize_instrument(instrument)
    return INSTRUMENTS[key]


def default_shapes_for(instrument: str | None) -> dict[str, dict]:
    key = normalize_instrument(instrument)
    return DEFAULT_GUITAR_SHAPES if key == "electric_guitar" else DEFAULT_UKE_SHAPES
