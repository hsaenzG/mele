from __future__ import annotations

from copy import deepcopy
from datetime import date
from typing import Any

from .models import LearnerProfile, PracticeEvent

# Cumulative XP thresholds to *reach* each level (level 1 starts at 0).
LEVELS: dict[int, dict[str, Any]] = {
    1: {"title": "New string", "xp": 0, "unlocks": {"chord_packs": ["open-basics"], "practice_modes": ["manual"], "max_song_difficulty": 1}},
    2: {"title": "First frets", "xp": 200, "unlocks": {"chord_packs": ["open-basics"], "practice_modes": ["manual"], "max_song_difficulty": 1}},
    3: {"title": "Strummer", "xp": 500, "unlocks": {"chord_packs": ["open-basics", "sevenths"], "practice_modes": ["manual", "timed"], "max_song_difficulty": 1}},
    4: {"title": "Steady hand", "xp": 900, "unlocks": {"chord_packs": ["open-basics", "sevenths"], "practice_modes": ["manual", "timed"], "max_song_difficulty": 2}},
    5: {"title": "Song catcher", "xp": 1400, "unlocks": {"chord_packs": ["open-basics", "sevenths"], "practice_modes": ["manual", "timed"], "max_song_difficulty": 2}},
    6: {"title": "Clean changes", "xp": 2000, "unlocks": {"chord_packs": ["open-basics", "sevenths", "barre-lite"], "practice_modes": ["manual", "timed"], "max_song_difficulty": 2}},
    7: {"title": "Island tempo", "xp": 2800, "unlocks": {"chord_packs": ["open-basics", "sevenths", "barre-lite"], "practice_modes": ["manual", "timed"], "max_song_difficulty": 3}},
    8: {"title": "Chord gardener", "xp": 3800, "unlocks": {"chord_packs": ["open-basics", "sevenths", "barre-lite"], "practice_modes": ["manual", "timed"], "max_song_difficulty": 3}},
    9: {"title": "Mele regular", "xp": 5000, "unlocks": {"chord_packs": ["open-basics", "sevenths", "barre-lite"], "practice_modes": ["manual", "timed"], "max_song_difficulty": 4}},
    10: {"title": "Kanikapila", "xp": 6500, "unlocks": {"chord_packs": ["open-basics", "sevenths", "barre-lite"], "practice_modes": ["manual", "timed"], "max_song_difficulty": 4}},
}

DEFAULT_UNLOCKED = deepcopy(LEVELS[1]["unlocks"])
DAILY_XP_CAP = 300


def title_for_level(level: int) -> str:
    return LEVELS.get(level, LEVELS[10])["title"]


def xp_to_next(level: int) -> int:
    if level >= 10:
        return LEVELS[10]["xp"]
    return LEVELS[level + 1]["xp"]


def level_for_xp(xp: int) -> int:
    current = 1
    for lvl in range(1, 11):
        if xp >= LEVELS[lvl]["xp"]:
            current = lvl
    return current


def unlocks_for_level(level: int) -> dict[str, Any]:
    return deepcopy(LEVELS[level]["unlocks"])


def compute_session_xp(events: list[PracticeEvent], practice_minutes: float, ranked: bool) -> tuple[int, dict[str, Any]]:
    if not ranked:
        return 0, {"correct": 0, "incorrect": 0, "listening": 0, "accuracy": 0.0, "ranked": False}

    correct = sum(1 for e in events if e.result == "correct")
    incorrect = sum(1 for e in events if e.result == "incorrect")
    listening = sum(1 for e in events if e.result == "listening")
    judged = correct + incorrect
    accuracy = (correct / judged) if judged else 0.0

    xp = min(correct, 120)  # cap per session from raw corrects
    streak = 0
    for e in events:
        if e.result == "correct":
            streak += 1
            if streak > 0 and streak % 5 == 0:
                xp += 5
        else:
            streak = 0

    if judged >= 8 and accuracy >= 0.70:
        xp += 40  # song-ish completion bonus
    if judged >= 8 and accuracy >= 0.90:
        xp += 25
    if practice_minutes >= 10 and judged >= 5:
        xp += 10

    summary = {
        "correct": correct,
        "incorrect": incorrect,
        "listening": listening,
        "accuracy": round(accuracy, 3),
        "ranked": True,
    }
    return xp, summary


def apply_xp(profile: LearnerProfile, gained: int, summary: dict[str, Any], practice_minutes: float) -> LearnerProfile:
    today = date.today().isoformat()
    stats = deepcopy(profile.stats) if profile.stats else {}
    daily = stats.get("daily_xp") or {}
    already = int(daily.get(today, 0))
    allowed = max(0, DAILY_XP_CAP - already)
    applied = min(gained, allowed)

    old_level = profile.level
    new_xp = profile.xp + applied
    new_level = level_for_xp(new_xp)

    daily[today] = already + applied
    stats["daily_xp"] = daily
    stats["songs_completed"] = int(stats.get("songs_completed", 0)) + (
        1 if summary.get("accuracy", 0) >= 0.70 and summary.get("ranked") else 0
    )
    stats["total_correct_chords"] = int(stats.get("total_correct_chords", 0)) + int(
        summary.get("correct", 0)
    )
    stats["total_practice_minutes"] = round(
        float(stats.get("total_practice_minutes", 0)) + practice_minutes, 1
    )

    mastery: dict[str, dict[str, int]] = stats.get("_mastery_counts") or {}
    # mastery refined on client complete payload via expected/detected in events — kept simple here
    stats["_mastery_counts"] = mastery

    profile.xp = new_xp
    profile.level = new_level
    profile.title = title_for_level(new_level)
    profile.xp_to_next_level = xp_to_next(new_level)
    profile.unlocked = unlocks_for_level(new_level)
    profile.stats = stats
    profile.leveled_up = new_level > old_level
    profile.xp_earned_last = applied
    return profile


def update_mastery_from_events(profile: LearnerProfile, events: list[PracticeEvent]) -> LearnerProfile:
    stats = deepcopy(profile.stats) if profile.stats else {}
    counts: dict[str, dict[str, int]] = stats.get("_mastery_counts") or {}
    for e in events:
        if e.result not in {"correct", "incorrect"}:
            continue
        key = e.expected
        bucket = counts.setdefault(key, {"correct": 0, "incorrect": 0})
        bucket[e.result] = bucket.get(e.result, 0) + 1

    mastery: dict[str, float] = {}
    for chord, c in counts.items():
        total = c.get("correct", 0) + c.get("incorrect", 0)
        if total:
            mastery[chord] = round(c.get("correct", 0) / total, 3)
    stats["_mastery_counts"] = counts
    stats["chord_mastery"] = mastery
    profile.stats = stats
    return profile
