const API_BASE = import.meta.env.VITE_API_URL ?? "http://localhost:8787";

export type SongSummary = {
  id: string;
  title: string;
  artist: string;
  key?: string | null;
  difficulty: number;
  source_url?: string | null;
};

export type ChordShape = { frets: number[]; fingers: number[] };

export type SongChart = {
  id: string;
  title: string;
  artist: string;
  key?: string | null;
  tempo_bpm?: number | null;
  difficulty: number;
  chord_vocabulary: string[];
  sections: {
    name: string;
    lines: {
      lyrics: string;
      chords: { chord: string; start_beat: number; beat_length: number }[];
    }[];
  }[];
  shapes: Record<string, ChordShape>;
  warnings?: string[];
  source_url?: string | null;
};

export type Learner = {
  learner_id: string;
  level: number;
  xp: number;
  xp_to_next_level: number;
  title: string;
  stats: Record<string, unknown>;
  unlocked: Record<string, unknown>;
  leveled_up?: boolean;
  xp_earned_last?: number;
};

export type PracticeEvent = {
  ts: number;
  expected: string;
  detected: string | null;
  confidence: number;
  result: string;
};

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    ...init,
  });
  if (!res.ok) {
    const detail = await res.json().catch(() => ({}));
    throw new Error(detail?.detail?.message ?? detail?.detail ?? res.statusText);
  }
  return res.json() as Promise<T>;
}

export const api = {
  health: () => req<{ ok: boolean; ollama: boolean; openclaw: boolean }>("/health"),
  songs: () => req<SongSummary[]>("/songs"),
  song: (id: string) => req<SongChart>(`/songs/${id}`),
  importSong: (body: { title: string; artist: string; text: string }) =>
    req<SongChart>("/songs/import", { method: "POST", body: JSON.stringify(body) }),
  search: (query: string, artist?: string) =>
    req<SongChart>("/songs/search", {
      method: "POST",
      body: JSON.stringify({ query, artist }),
    }),
  learner: () => req<Learner>("/learner"),
  startSession: (song_id: string, ranked = true) =>
    req<{ session_id: string }>("/practice/sessions", {
      method: "POST",
      body: JSON.stringify({ song_id, ranked }),
    }),
  completeSession: (
    session_id: string,
    body: { events: PracticeEvent[]; practice_minutes: number; ranked: boolean },
  ) =>
    req<Learner>(`/practice/sessions/${session_id}/complete`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
};
