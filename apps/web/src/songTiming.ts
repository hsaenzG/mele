import type { SongChart } from "./api";

export type TimedChord = {
  chord: string;
  lyrics: string;
  section: string;
  beatLength: number;
  absoluteBeat: number;
  durationMs: number;
  bar: number;
  beatInBar: number;
};

export function msPerBeat(bpm: number): number {
  return 60000 / Math.max(30, Math.min(220, bpm || 60));
}

/** Flatten chart into a timed play-along sequence using tempo + beat_length. */
export function flattenTimedChords(chart: SongChart): TimedChord[] {
  const bpm = chart.tempo_bpm || 60;
  const beatMs = msPerBeat(bpm);
  const out: TimedChord[] = [];
  let absBeat = 0;

  for (const section of chart.sections) {
    for (const line of section.lines) {
      const events = [...line.chords].sort((a, b) => a.start_beat - b.start_beat);
      for (const event of events) {
        const beatLength = Math.max(0.5, event.beat_length || 4);
        out.push({
          chord: event.chord,
          lyrics: line.lyrics,
          section: section.name,
          beatLength,
          absoluteBeat: absBeat,
          durationMs: beatLength * beatMs,
          bar: Math.floor(absBeat / 4) + 1,
          beatInBar: (absBeat % 4) + 1,
        });
        absBeat += beatLength;
      }
    }
  }
  return out;
}

export function formatDuration(ms: number): string {
  const s = ms / 1000;
  return s >= 10 ? `${s.toFixed(0)}s` : `${s.toFixed(1)}s`;
}

export function formatBeats(beats: number): string {
  const n = Number.isInteger(beats) ? String(beats) : beats.toFixed(1);
  return `${n} beat${beats === 1 ? "" : "s"}`;
}

export function totalDurationMs(sequence: TimedChord[]): number {
  return sequence.reduce((sum, c) => sum + c.durationMs, 0);
}
