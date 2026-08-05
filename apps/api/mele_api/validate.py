"""Validate SongChart structure, shapes, and musical timing before practice."""

from __future__ import annotations

import re
from typing import Literal

from .models import ChartValidationResult, SongChart, ValidationIssue, utc_now

Severity = Literal["error", "warning", "info"]

_CHORD_RE = re.compile(
    r"^([A-G])([#b]?)(maj|min|m|dim|aug|sus2|sus4|M|°|ø)?([0-9]*(?:add[0-9]+)?)?(/([A-G][#b]?))?$"
)

# Common open GCEA shapes used as reference (frets G-C-E-A)
KNOWN_UKE_SHAPES: dict[str, list[int]] = {
    "C": [0, 0, 0, 3],
    "Am": [2, 0, 0, 0],
    "F": [2, 0, 1, 0],
    "G": [0, 2, 3, 2],
    "Em": [0, 4, 3, 2],
    "Dm": [2, 2, 1, 0],
    "A": [2, 1, 0, 0],
    "D": [2, 2, 2, 0],
    "G7": [0, 2, 1, 2],
    "C7": [0, 0, 0, 1],
    "Bm": [4, 2, 2, 2],
    "E7": [1, 2, 0, 2],
    "A7": [0, 1, 0, 0],
    "B7": [2, 3, 2, 2],
}

KNOWN_GUITAR_SHAPES: dict[str, list[int]] = {
    "C": [-1, 3, 2, 0, 1, 0],
    "Am": [-1, 0, 2, 2, 1, 0],
    "F": [1, 3, 3, 2, 1, 1],
    "G": [3, 2, 0, 0, 0, 3],
    "Em": [0, 2, 2, 0, 0, 0],
    "Dm": [-1, -1, 0, 2, 3, 1],
    "A": [-1, 0, 2, 2, 2, 0],
    "D": [-1, -1, 0, 2, 3, 2],
    "G7": [3, 2, 0, 0, 0, 1],
    "C7": [-1, 3, 2, 3, 1, 0],
    "Bm": [-1, 2, 4, 4, 3, 2],
    "E": [0, 2, 2, 1, 0, 0],
}


def _issue(severity: Severity, code: str, message: str, path: str | None = None) -> ValidationIssue:
    return ValidationIssue(severity=severity, code=code, message=message, path=path)


def validate_chart_structure(chart: SongChart) -> list[ValidationIssue]:
    issues: list[ValidationIssue] = []

    if not chart.title.strip():
        issues.append(_issue("error", "missing_title", "Falta el título de la canción."))
    if not chart.sections:
        issues.append(_issue("error", "no_sections", "La partitura no tiene secciones."))
        return issues

    bpm = chart.tempo_bpm or 0
    if bpm < 40 or bpm > 220:
        issues.append(
            _issue(
                "warning",
                "tempo_out_of_range",
                f"tempo_bpm={bpm} parece poco realista (esperado 40–220).",
                "tempo_bpm",
            )
        )

    ts = (chart.time_signature or "4/4").strip()
    beats_per_bar = 4.0
    if "/" in ts:
        try:
            beats_per_bar = float(ts.split("/", 1)[0])
        except ValueError:
            issues.append(
                _issue(
                    "warning",
                    "bad_time_signature",
                    f"time_signature «{ts}» no es estándar.",
                    "time_signature",
                )
            )

    vocab = set(chart.chord_vocabulary or [])
    seen_chords: set[str] = set()
    total_events = 0

    for si, section in enumerate(chart.sections):
        if not section.lines:
            issues.append(
                _issue(
                    "error",
                    "empty_section",
                    f"La sección «{section.name}» no tiene líneas.",
                    f"sections[{si}]",
                )
            )
            continue

        for li, line in enumerate(section.lines):
            path = f"sections[{si}].lines[{li}]"
            if not line.chords:
                issues.append(
                    _issue(
                        "warning",
                        "line_without_chords",
                        f"«{section.name}» línea {li + 1} no tiene acordes"
                        + (f" («{line.lyrics[:40]}»)" if line.lyrics else "")
                        + ".",
                        path,
                    )
                )
                continue

            cursor = 0.0
            for ci, event in enumerate(line.chords):
                ep = f"{path}.chords[{ci}]"
                total_events += 1
                name = (event.chord or "").strip()
                if not name:
                    issues.append(_issue("error", "empty_chord", "Hay un evento sin nombre de acorde.", ep))
                    continue

                seen_chords.add(name)
                if not _CHORD_RE.match(name):
                    issues.append(
                        _issue(
                            "warning",
                            "odd_chord_name",
                            f"El nombre «{name}» no parece un acorde estándar.",
                            ep,
                        )
                    )

                if event.beat_length <= 0:
                    issues.append(
                        _issue(
                            "error",
                            "bad_beat_length",
                            f"{name}: beat_length debe ser > 0 (ahora {event.beat_length}).",
                            ep,
                        )
                    )
                elif event.beat_length > beats_per_bar * 4:
                    issues.append(
                        _issue(
                            "warning",
                            "long_chord",
                            f"{name}: beat_length={event.beat_length} es muy largo para {ts}.",
                            ep,
                        )
                    )

                if event.start_beat < 0:
                    issues.append(
                        _issue("error", "negative_start", f"{name}: start_beat negativo.", ep)
                    )

                if ci > 0 and event.start_beat < cursor - 0.01:
                    issues.append(
                        _issue(
                            "warning",
                            "overlapping_beats",
                            f"{name}: start_beat={event.start_beat} se solapa con el acorde anterior.",
                            ep,
                        )
                    )
                cursor = max(cursor, event.start_beat + max(0.0, event.beat_length))

            if cursor > 0 and beats_per_bar > 0:
                rem = cursor % beats_per_bar
                if rem > 0.05 and abs(rem - beats_per_bar) > 0.05:
                    issues.append(
                        _issue(
                            "info",
                            "line_not_even_bars",
                            f"«{section.name}» línea {li + 1}: duración {cursor:g} beats "
                            f"(no cae en múltiplos de {beats_per_bar:g}).",
                            path,
                        )
                    )

    if total_events == 0:
        issues.append(_issue("error", "no_chord_events", "No hay eventos de acorde en la partitura."))

    if vocab and seen_chords - vocab:
        missing = ", ".join(sorted(seen_chords - vocab))
        issues.append(
            _issue(
                "warning",
                "vocab_incomplete",
                f"Acordes en la partitura ausentes de chord_vocabulary: {missing}.",
                "chord_vocabulary",
            )
        )

    is_guitar = (chart.instrument or "ukulele") == "electric_guitar"
    expected_strings = 6 if is_guitar else 4
    known = KNOWN_GUITAR_SHAPES if is_guitar else KNOWN_UKE_SHAPES

    for chord in sorted(seen_chords):
        shape = chart.shapes.get(chord)
        if shape is None:
            issues.append(
                _issue(
                    "error",
                    "missing_shape",
                    f"Falta el diagrama (shapes) para el acorde «{chord}».",
                    f"shapes.{chord}",
                )
            )
            continue
        frets = shape.frets
        if len(frets) != expected_strings:
            issues.append(
                _issue(
                    "error",
                    "bad_fret_count",
                    f"{chord}: frets debe tener {expected_strings} valores "
                    f"({'EADGBE' if is_guitar else 'GCEA'}; tiene {len(frets)}).",
                    f"shapes.{chord}",
                )
            )
        elif any(f < -1 or f > 15 for f in frets):
            issues.append(
                _issue(
                    "error",
                    "fret_out_of_range",
                    f"{chord}: trastes fuera de rango -1–15 ({frets}).",
                    f"shapes.{chord}",
                )
            )
        elif chord in known and frets != known[chord]:
            issues.append(
                _issue(
                    "info",
                    "shape_differs_from_common",
                    f"{chord}: forma {frets} distinta de la común {known[chord]}.",
                    f"shapes.{chord}",
                )
            )

    return issues


def summarize_status(issues: list[ValidationIssue]) -> Literal["passed", "passed_with_warnings", "failed"]:
    if any(i.severity == "error" for i in issues):
        return "failed"
    if any(i.severity == "warning" for i in issues):
        return "passed_with_warnings"
    return "passed"


def build_validation_result(
    chart: SongChart,
    *,
    llm_reviewed: bool = False,
    llm_notes: list[str] | None = None,
    extra_issues: list[ValidationIssue] | None = None,
) -> ChartValidationResult:
    issues = validate_chart_structure(chart)
    if extra_issues:
        issues.extend(extra_issues)
    if llm_notes:
        for note in llm_notes:
            issues.append(_issue("info", "llm_note", note))
    status = summarize_status(issues)
    return ChartValidationResult(
        song_id=chart.id,
        status=status,
        checked_at=utc_now(),
        issues=issues,
        llm_reviewed=llm_reviewed,
        can_practice=status != "failed",
        summary=_human_summary(status, issues, llm_reviewed),
    )


def _human_summary(
    status: str,
    issues: list[ValidationIssue],
    llm_reviewed: bool,
) -> str:
    errors = sum(1 for i in issues if i.severity == "error")
    warnings = sum(1 for i in issues if i.severity == "warning")
    llm = " · revisión musical con Ollama" if llm_reviewed else ""
    if status == "failed":
        return (
            f"Partitura con {errors} error(es) y {warnings} aviso(s). "
            f"Corrige antes de practicar.{llm}"
        )
    if status == "passed_with_warnings":
        return f"Partitura usable con {warnings} aviso(s). Revisa y confirma.{llm}"
    return f"Partitura y acordes se ven correctos.{llm}"
