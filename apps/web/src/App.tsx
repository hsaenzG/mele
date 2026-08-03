import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChordStabilizer,
  DEFAULT_SHAPES,
  chromagramFromFrequencyData,
  evaluateAgainstExpected,
  matchChord,
  rmsFromTimeDomain,
} from "@mele/chord-engine";
import { api, type Learner, type PracticeEvent, type SongChart, type SongSummary } from "./api";
import { Fretboard } from "./Fretboard";

type View = "home" | "practice";

function flattenChords(chart: SongChart): { chord: string; lyrics: string }[] {
  const out: { chord: string; lyrics: string }[] = [];
  for (const section of chart.sections) {
    for (const line of section.lines) {
      for (const c of line.chords) {
        out.push({ chord: c.chord, lyrics: line.lyrics });
      }
    }
  }
  return out;
}

export default function App() {
  const [view, setView] = useState<View>("home");
  const [songs, setSongs] = useState<SongSummary[]>([]);
  const [learner, setLearner] = useState<Learner | null>(null);
  const [query, setQuery] = useState("");
  const [importOpen, setImportOpen] = useState(false);
  const [importTitle, setImportTitle] = useState("");
  const [importArtist, setImportArtist] = useState("");
  const [importText, setImportText] = useState("C   Am   F   G\nDemo lyrics here");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [chart, setChart] = useState<SongChart | null>(null);
  const [health, setHealth] = useState<{ ollama: boolean; openclaw: boolean } | null>(null);

  const refresh = useCallback(async () => {
    const [s, l, h] = await Promise.all([api.songs(), api.learner(), api.health()]);
    setSongs(s);
    setLearner(l);
    setHealth({ ollama: h.ollama, openclaw: h.openclaw });
  }, []);

  useEffect(() => {
    refresh().catch((e) => setError(String(e.message ?? e)));
  }, [refresh]);

  const xpProgress = useMemo(() => {
    if (!learner) return 0;
    const prev =
      learner.level <= 1
        ? 0
        : learner.level === 2
          ? 200
          : learner.level === 3
            ? 500
            : learner.level === 4
              ? 900
              : learner.level === 5
                ? 1400
                : learner.level === 6
                  ? 2000
                  : learner.level === 7
                    ? 2800
                    : learner.level === 8
                      ? 3800
                      : learner.level === 9
                        ? 5000
                        : 6500;
    const next = learner.xp_to_next_level;
    if (next <= prev) return 1;
    return Math.min(1, Math.max(0, (learner.xp - prev) / (next - prev)));
  }, [learner]);

  async function onSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!query.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const result = await api.search(query.trim());
      setChart(result);
      await refresh();
      setView("practice");
    } catch (err) {
      setError(String((err as Error).message ?? err));
    } finally {
      setBusy(false);
    }
  }

  async function onImport(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await api.importSong({
        title: importTitle || "Untitled",
        artist: importArtist || "Unknown",
        text: importText,
      });
      setChart(result);
      setImportOpen(false);
      await refresh();
      setView("practice");
    } catch (err) {
      setError(String((err as Error).message ?? err));
    } finally {
      setBusy(false);
    }
  }

  async function openSong(id: string) {
    setBusy(true);
    setError(null);
    try {
      const result = await api.song(id);
      setChart(result);
      setView("practice");
    } catch (err) {
      setError(String((err as Error).message ?? err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="shell">
      <header className="top">
        <div className="brand-block">
          <p className="eyebrow">Local ukulele coach</p>
          <h1 className="brand">Mele</h1>
        </div>
        {learner && (
          <div className="level-card" aria-label="Learning progress">
            <div className="level-meta">
              <span className="level-num">Lv {learner.level}</span>
              <span className="level-title">{learner.title}</span>
              <span className="level-xp">
                {learner.xp} XP → {learner.xp_to_next_level}
              </span>
            </div>
            <div className="xp-bar" role="progressbar" aria-valuenow={Math.round(xpProgress * 100)}>
              <div className="xp-fill" style={{ width: `${xpProgress * 100}%` }} />
            </div>
          </div>
        )}
      </header>

      {error && <div className="banner error">{error}</div>}
      {health && (
        <p className="health">
          API ok · Ollama {health.ollama ? "on" : "off"} · OpenClaw {health.openclaw ? "on" : "off"}
        </p>
      )}

      {view === "home" && (
        <main className="home">
          <section className="hero-panel">
            <h2>Busca una canción y toca con feedback en vivo</h2>
            <p>
              Los charts viven en tu máquina. La detección de acordes corre en el navegador. El nivel
              sube cuando tu mano acierta.
            </p>
            <form className="search" onSubmit={onSearch}>
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Somewhere Over the Rainbow"
                aria-label="Buscar canción"
              />
              <button type="submit" disabled={busy}>
                {busy ? "Buscando…" : "Buscar"}
              </button>
            </form>
            <button type="button" className="linkish" onClick={() => setImportOpen((v) => !v)}>
              {importOpen ? "Cerrar import" : "Pegar chart manual"}
            </button>
            {importOpen && (
              <form className="import" onSubmit={onImport}>
                <input
                  placeholder="Título"
                  value={importTitle}
                  onChange={(e) => setImportTitle(e.target.value)}
                />
                <input
                  placeholder="Artista"
                  value={importArtist}
                  onChange={(e) => setImportArtist(e.target.value)}
                />
                <textarea
                  rows={6}
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                />
                <button type="submit" disabled={busy}>
                  Importar y practicar
                </button>
              </form>
            )}
          </section>

          <section className="library">
            <h3>Biblioteca local</h3>
            {songs.length === 0 ? (
              <p className="muted">Aún no hay canciones. Importa o busca una.</p>
            ) : (
              <ul>
                {songs.map((s) => (
                  <li key={s.id}>
                    <button type="button" onClick={() => openSong(s.id)}>
                      <strong>{s.title}</strong>
                      <span>
                        {s.artist} · diff {s.difficulty}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </main>
      )}

      {view === "practice" && chart && (
        <PracticeView
          chart={chart}
          onBack={async (updated) => {
            if (updated) setLearner(updated);
            else await refresh();
            setView("home");
          }}
        />
      )}
    </div>
  );
}

function PracticeView({
  chart,
  onBack,
}: {
  chart: SongChart;
  onBack: (learner?: Learner) => void;
}) {
  const sequence = useMemo(() => flattenChords(chart), [chart]);
  const [index, setIndex] = useState(0);
  const [listening, setListening] = useState(false);
  const [status, setStatus] = useState<"listening" | "correct" | "incorrect" | "silent" | "detected">(
    "silent",
  );
  const [detected, setDetected] = useState<string | null>(null);
  const [confidence, setConfidence] = useState(0);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [levelUp, setLevelUp] = useState<Learner | null>(null);
  const eventsRef = useRef<PracticeEvent[]>([]);
  const startedAt = useRef<number>(Date.now());
  const audioRef = useRef<{
    ctx: AudioContext;
    stream: MediaStream;
    analyser: AnalyserNode;
    stabilizer: ChordStabilizer;
    raf: number;
  } | null>(null);

  const expected = sequence[index]?.chord ?? "C";
  const expectedRef = useRef(expected);
  expectedRef.current = expected;
  const vocabRef = useRef(chart.chord_vocabulary);
  vocabRef.current = chart.chord_vocabulary;
  const shape =
    chart.shapes?.[expected] ?? DEFAULT_SHAPES[expected] ?? { frets: [0, 0, 0, 0], fingers: [] };

  useEffect(() => {
    api.startSession(chart.id, true).then((r) => setSessionId(r.session_id));
    startedAt.current = Date.now();
  }, [chart.id]);

  const stopMic = useCallback(() => {
    const a = audioRef.current;
    if (!a) return;
    cancelAnimationFrame(a.raf);
    a.stream.getTracks().forEach((t) => t.stop());
    void a.ctx.close();
    audioRef.current = null;
    setListening(false);
  }, []);

  const startMic = useCallback(async () => {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
    const ctx = new AudioContext();
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 4096;
    source.connect(analyser);
    const freq = new Uint8Array(analyser.frequencyBinCount);
    const time = new Uint8Array(analyser.fftSize);
    const stabilizer = new ChordStabilizer(4);

    const tick = () => {
      analyser.getByteFrequencyData(freq);
      analyser.getByteTimeDomainData(time);
      const rms = rmsFromTimeDomain(time);
      const chroma = chromagramFromFrequencyData(freq, ctx.sampleRate, analyser.fftSize);
      const raw = matchChord(chroma, vocabRef.current);
      const stable = stabilizer.push(raw.chord);
      const currentExpected = expectedRef.current;
      const result = evaluateAgainstExpected(stable, raw.confidence, currentExpected, rms);
      setDetected(result.chord);
      setConfidence(result.confidence);
      setStatus(result.status);

      if (result.status === "correct" || result.status === "incorrect") {
        eventsRef.current.push({
          ts: Date.now() - startedAt.current,
          expected: currentExpected,
          detected: result.chord,
          confidence: result.confidence,
          result: result.status,
        });
      } else if (result.status === "listening") {
        eventsRef.current.push({
          ts: Date.now() - startedAt.current,
          expected: currentExpected,
          detected: result.chord,
          confidence: result.confidence,
          result: "listening",
        });
      }

      const handle = requestAnimationFrame(tick);
      if (audioRef.current) audioRef.current.raf = handle;
    };

    const raf = requestAnimationFrame(tick);
    audioRef.current = { ctx, stream, analyser, stabilizer, raf };
    setListening(true);
  }, []);

  useEffect(() => () => stopMic(), [stopMic]);

  async function finish() {
    stopMic();
    if (!sessionId) {
      onBack();
      return;
    }
    const minutes = (Date.now() - startedAt.current) / 60000;
    // Downsample listening spam
    const compact = eventsRef.current.filter((e, i) => e.result !== "listening" || i % 15 === 0);
    const updated = await api.completeSession(sessionId, {
      events: compact,
      practice_minutes: minutes,
      ranked: true,
    });
    if (updated.leveled_up) setLevelUp(updated);
    else onBack(updated);
  }

  return (
    <main className="practice">
      <button type="button" className="back" onClick={() => finish()}>
        ← Terminar y guardar XP
      </button>
      <div className="practice-head">
        <h2>{chart.title}</h2>
        <p>
          {chart.artist}
          {chart.source_url ? ` · ${chart.source_url}` : ""}
        </p>
      </div>

      <div className={`status-pill ${status}`}>{status}</div>

      <div className="chord-stage">
        <div className="expected">
          <span className="label">Esperado</span>
          <span className="big">{expected}</span>
        </div>
        <div className="detected">
          <span className="label">Detectado</span>
          <span className="big">{detected ?? "—"}</span>
          <span className="conf">{(confidence * 100).toFixed(0)}%</span>
        </div>
      </div>

      <Fretboard shape={shape} chord={expected} />

      <p className="lyrics">{sequence[index]?.lyrics}</p>

      <div className="sequence">
        {sequence.map((c, i) => (
          <span key={`${c.chord}-${i}`} className={i === index ? "active" : i < index ? "done" : ""}>
            {c.chord}
          </span>
        ))}
      </div>

      <div className="controls">
        {!listening ? (
          <button type="button" onClick={() => void startMic()}>
            Activar micrófono
          </button>
        ) : (
          <button type="button" className="danger" onClick={stopMic}>
            Pausar mic
          </button>
        )}
        <button type="button" onClick={() => setIndex((i) => Math.max(0, i - 1))}>
          Anterior
        </button>
        <button
          type="button"
          onClick={() => setIndex((i) => Math.min(sequence.length - 1, i + 1))}
        >
          Siguiente
        </button>
      </div>

      {levelUp && (
        <div className="modal">
          <div className="modal-card">
            <h3>Level up</h3>
            <p>
              Ahora eres <strong>{levelUp.title}</strong> · nivel {levelUp.level}
            </p>
            <p>+{levelUp.xp_earned_last} XP esta sesión</p>
            <button type="button" onClick={() => onBack(levelUp)}>
              Continuar
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
