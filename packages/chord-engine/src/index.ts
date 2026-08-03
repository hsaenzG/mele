/** Pitch-class templates for common open ukulele chords (GCEA). */
export type ChordName =
  | "C"
  | "Am"
  | "F"
  | "G"
  | "Em"
  | "Dm"
  | "A"
  | "D"
  | "G7"
  | "C7"
  | "Bm";

const NOTE_INDEX: Record<string, number> = {
  C: 0,
  "C#": 1,
  Db: 1,
  D: 2,
  "D#": 3,
  Eb: 3,
  E: 4,
  F: 5,
  "F#": 6,
  Gb: 6,
  G: 7,
  "G#": 8,
  Ab: 8,
  A: 9,
  "A#": 10,
  Bb: 10,
  B: 11,
};

function chromaFromNotes(notes: string[]): Float32Array {
  const v = new Float32Array(12);
  for (const n of notes) {
    const i = NOTE_INDEX[n];
    if (i !== undefined) v[i] = 1;
  }
  return normalize(v);
}

export const CHORD_TEMPLATES: Record<string, Float32Array> = {
  C: chromaFromNotes(["C", "E", "G"]),
  Am: chromaFromNotes(["A", "C", "E"]),
  F: chromaFromNotes(["F", "A", "C"]),
  G: chromaFromNotes(["G", "B", "D"]),
  Em: chromaFromNotes(["E", "G", "B"]),
  Dm: chromaFromNotes(["D", "F", "A"]),
  A: chromaFromNotes(["A", "C#", "E"]),
  D: chromaFromNotes(["D", "F#", "A"]),
  G7: chromaFromNotes(["G", "B", "D", "F"]),
  C7: chromaFromNotes(["C", "E", "G", "Bb"]),
  Bm: chromaFromNotes(["B", "D", "F#"]),
};

export const DEFAULT_SHAPES: Record<string, { frets: number[]; fingers: number[] }> = {
  C: { frets: [0, 0, 0, 3], fingers: [0, 0, 0, 3] },
  Am: { frets: [2, 0, 0, 0], fingers: [2, 0, 0, 0] },
  F: { frets: [2, 0, 1, 0], fingers: [2, 0, 1, 0] },
  G: { frets: [0, 2, 3, 2], fingers: [0, 1, 3, 2] },
  Em: { frets: [0, 4, 3, 2], fingers: [0, 3, 2, 1] },
  Dm: { frets: [2, 2, 1, 0], fingers: [2, 3, 1, 0] },
  A: { frets: [2, 1, 0, 0], fingers: [2, 1, 0, 0] },
  D: { frets: [2, 2, 2, 0], fingers: [1, 2, 3, 0] },
  G7: { frets: [0, 2, 1, 2], fingers: [0, 2, 1, 3] },
  C7: { frets: [0, 0, 0, 1], fingers: [0, 0, 0, 1] },
  Bm: { frets: [4, 2, 2, 2], fingers: [3, 1, 1, 1] },
};

export type DetectionResult = {
  chord: string | null;
  confidence: number;
  status: "listening" | "correct" | "incorrect" | "silent" | "detected";
};

export function normalize(v: Float32Array): Float32Array {
  let sum = 0;
  for (let i = 0; i < v.length; i++) sum += v[i] * v[i];
  const n = Math.sqrt(sum) || 1;
  const out = new Float32Array(v.length);
  for (let i = 0; i < v.length; i++) out[i] = v[i] / n;
  return out;
}

export function cosine(a: Float32Array, b: Float32Array): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

/** Rough chromagram from AnalyserNode frequency data (dB bytes). */
export function chromagramFromFrequencyData(
  frequencyData: Uint8Array,
  sampleRate: number,
  fftSize: number,
): Float32Array {
  const chroma = new Float32Array(12);
  const binHz = sampleRate / fftSize;
  for (let i = 1; i < frequencyData.length; i++) {
    const mag = frequencyData[i] / 255;
    if (mag < 0.05) continue;
    const hz = i * binHz;
    if (hz < 80 || hz > 1200) continue;
    const midi = 69 + 12 * Math.log2(hz / 440);
    const pc = ((Math.round(midi) % 12) + 12) % 12;
    chroma[pc] += mag;
  }
  return normalize(chroma);
}

export function matchChord(
  chroma: Float32Array,
  vocabulary?: string[],
): { chord: string | null; confidence: number } {
  const keys = vocabulary?.length
    ? vocabulary.filter((k) => CHORD_TEMPLATES[k])
    : Object.keys(CHORD_TEMPLATES);

  let best: string | null = null;
  let bestScore = -1;
  for (const k of keys) {
    const score = cosine(chroma, CHORD_TEMPLATES[k]);
    if (score > bestScore) {
      bestScore = score;
      best = k;
    }
  }
  return { chord: best, confidence: Math.max(0, bestScore) };
}

export function evaluateAgainstExpected(
  detected: string | null,
  confidence: number,
  expected: string,
  rms: number,
  opts?: { soft?: number; hard?: number; silence?: number },
): DetectionResult {
  const soft = opts?.soft ?? 0.55;
  const hard = opts?.hard ?? 0.7;
  const silence = opts?.silence ?? 0.02;

  if (rms < silence) {
    return { chord: null, confidence, status: "silent" };
  }
  if (!detected || confidence < soft) {
    return { chord: detected, confidence, status: "listening" };
  }
  if (confidence < hard) {
    return { chord: detected, confidence, status: "listening" };
  }
  if (normalizeChordName(detected) === normalizeChordName(expected)) {
    return { chord: detected, confidence, status: "correct" };
  }
  return { chord: detected, confidence, status: "incorrect" };
}

export function normalizeChordName(name: string): string {
  return name.replace(/\s+/g, "");
}

export function rmsFromTimeDomain(data: Uint8Array): number {
  let sum = 0;
  for (let i = 0; i < data.length; i++) {
    const v = (data[i] - 128) / 128;
    sum += v * v;
  }
  return Math.sqrt(sum / data.length);
}

export class ChordStabilizer {
  private window: string[] = [];
  constructor(private size = 4) {}

  push(chord: string | null): string | null {
    if (!chord) {
      this.window = [];
      return null;
    }
    this.window.push(chord);
    if (this.window.length > this.size) this.window.shift();
    const counts = new Map<string, number>();
    for (const c of this.window) counts.set(c, (counts.get(c) ?? 0) + 1);
    let best: string | null = null;
    let n = 0;
    for (const [k, v] of counts) {
      if (v > n) {
        n = v;
        best = k;
      }
    }
    return n >= Math.ceil(this.size * 0.6) ? best : null;
  }
}
