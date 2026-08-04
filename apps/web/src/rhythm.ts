/** Beginner-friendly ukulele strum patterns over one 4/4 bar (8 eighth-notes). */

export type StrumDir = "D" | "U" | "-";

export type StrumPatternId = "downbeats" | "island";

export type StrumPattern = {
  id: StrumPatternId;
  label: string;
  hint: string;
  /** 8 slots = 1-&-2-&-3-&-4-& */
  eights: StrumDir[];
};

export const STRUM_PATTERNS: Record<StrumPatternId, StrumPattern> = {
  downbeats: {
    id: "downbeats",
    label: "Fácil: ↓ en cada número",
    hint: "Mantén el acorde y rasguea hacia ABAJO (↓) en cada número: 1 2 3 4",
    eights: ["D", "-", "D", "-", "D", "-", "D", "-"],
  },
  island: {
    id: "island",
    label: "Island: ↓ ↓↑ ↑↓↑",
    hint: "Clásico de ukelele: abajo en 1 y 2, arriba en los “y”, pausa en el 3",
    eights: ["D", "-", "D", "U", "-", "U", "D", "U"],
  },
};

export function strokeLabel(dir: StrumDir): string {
  if (dir === "D") return "↓ ABAJO";
  if (dir === "U") return "↑ ARRIBA";
  return "· espera";
}

export function strokeSymbol(dir: StrumDir): string {
  if (dir === "D") return "↓";
  if (dir === "U") return "↑";
  return "·";
}

/** Map chord beat length + progress into pattern eighth index (0–7 repeating). */
export function eighthIndexInBar(beatInChord: number, sub: 0 | 1): number {
  const beat = ((beatInChord - 1) % 4) + 1;
  return (beat - 1) * 2 + sub;
}

export function countWord(n: number): string {
  return String(((n - 1) % 4) + 1);
}
