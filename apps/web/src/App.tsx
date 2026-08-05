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
import { ChartReviewView } from "./ChartReview";
import { Fretboard } from "./Fretboard";
import {
  INSTRUMENT_LIST,
  instrumentLabel,
  normalizeInstrument,
  type InstrumentId,
} from "./instruments";
import { MeleAvatar } from "./MeleAvatar";
import { RhythmGuide } from "./RhythmGuide";
import { SongStaff } from "./SongStaff";
import { TunerView } from "./Tuner";
import {
  eighthIndexInBar,
  STRUM_PATTERNS,
  type StrumDir,
  type StrumPatternId,
} from "./rhythm";
import {
  ARTICLE_URL,
  difficultyLabel,
  hasArticleLink,
  REPO_URL,
  suggestionsForInstrument,
} from "./siteLinks";
import {
  flattenTimedChords,
  formatBeats,
  formatDuration,
  totalDurationMs,
} from "./songTiming";
import { playChordAndWait, playTimedSequence, type PlayHandle } from "./ukeAudio";

type View = "home" | "review" | "practice" | "tuner";
type SongPlayMode = "guide" | "demo" | "accompany";

function goAfterChart(
  chart: SongChart,
  setChart: (c: SongChart) => void,
  setView: (v: View) => void,
) {
  setChart(chart);
  setView(chart.chart_confirmed ? "practice" : "review");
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
  const [instrument, setInstrument] = useState<InstrumentId>("ukulele");

  const refresh = useCallback(async () => {
    const [s, l, h] = await Promise.all([api.songs(), api.learner(), api.health()]);
    setSongs(s);
    setLearner(l);
    setHealth({ ollama: h.ollama, openclaw: h.openclaw });
  }, []);

  const pollHealth = useCallback(async () => {
    try {
      const h = await api.health();
      setHealth({ ollama: h.ollama, openclaw: h.openclaw });
    } catch {
      setHealth({ ollama: false, openclaw: false });
    }
  }, []);

  useEffect(() => {
    refresh().catch((e) => setError(String(e.message ?? e)));
  }, [refresh]);

  useEffect(() => {
    const id = window.setInterval(() => void pollHealth(), 15000);
    return () => window.clearInterval(id);
  }, [pollHealth]);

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

  const librarySongs = useMemo(
    () => songs.filter((s) => normalizeInstrument(s.instrument) === instrument),
    [songs, instrument],
  );

  async function onSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!query.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const result = await api.search(query.trim(), undefined, instrument);
      await refresh();
      goAfterChart(result, setChart, setView);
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
        instrument,
      });
      setImportOpen(false);
      await refresh();
      goAfterChart(result, setChart, setView);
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
      goAfterChart(result, setChart, setView);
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
          <div className="brand-row">
            <MeleAvatar mood="idle" size={72} className="brand-avatar" />
            <div>
              <p className="eyebrow">Local music coach</p>
              <h1 className="brand">Mele</h1>
            </div>
          </div>
          <ul className="svc-status" aria-label="Estado de servicios AI">
            <li
              className={health?.ollama ? "on" : "off"}
              title={health?.ollama ? "Ollama disponible" : "Ollama no disponible"}
            >
              <span className="svc-dot" aria-hidden />
              Ollama
              <span className="svc-label">{health ? (health.ollama ? "activo" : "inactivo") : "…"}</span>
            </li>
            <li
              className={health?.openclaw ? "on" : "off"}
              title={health?.openclaw ? "OpenClaw disponible" : "OpenClaw no disponible"}
            >
              <span className="svc-dot" aria-hidden />
              OpenClaw
              <span className="svc-label">
                {health ? (health.openclaw ? "activo" : "inactivo") : "…"}
              </span>
            </li>
          </ul>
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

      {view === "home" && (
        <main className="home">
          <section className="hero-panel">
            <h2>Busca una canción y toca con feedback en vivo</h2>
            <p>
              Elige el instrumento, genera o importa un chart, valida la partitura y practica con
              el micrófono. También puedes afinar antes de tocar.
            </p>

            <div className="instrument-picker" role="group" aria-label="Instrumento">
              {INSTRUMENT_LIST.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={item.id === instrument ? "selected" : "linkish"}
                  onClick={() => setInstrument(item.id)}
                >
                  {item.label}
                  <span className="muted"> · {item.tuning}</span>
                </button>
              ))}
              <button type="button" className="linkish tuner-launch" onClick={() => setView("tuner")}>
                Afinador
              </button>
            </div>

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
            <h3>Biblioteca local · {instrumentLabel(instrument)}</h3>
            {librarySongs.length === 0 ? (
              <p className="muted">
                Aún no hay canciones de {instrumentLabel(instrument).toLowerCase()}. Busca o importa
                una con este instrumento.
              </p>
            ) : (
              <ul>
                {librarySongs.map((s) => (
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

          <section
            className="suggestions"
            aria-label={`Canciones recomendadas de ${instrumentLabel(instrument)}`}
          >
            <h3>Recomendadas para {instrumentLabel(instrument).toLowerCase()}</h3>
            <p className="muted">
              Toca una sugerencia para rellenar la búsqueda. La lista cambia según el instrumento
              seleccionado.
            </p>
            <ul className="suggestion-list">
              {suggestionsForInstrument(instrument).map((s) => (
                <li key={`${instrument}-${s.title}-${s.artist}`}>
                  <button
                    type="button"
                    onClick={() => {
                      setQuery(s.title);
                      setError(null);
                    }}
                    disabled={busy}
                  >
                    <span className="suggestion-main">
                      <strong>{s.title}</strong>
                      <span className="suggestion-artist">{s.artist}</span>
                    </span>
                    <span className={`diff-badge diff-${s.difficulty}`}>
                      Nv {s.difficulty} · {difficultyLabel(s.difficulty)}
                    </span>
                    <span className="suggestion-why">{s.why}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </main>
      )}

      {view === "tuner" && (
        <TunerView initialInstrument={instrument} onBack={() => setView("home")} />
      )}

      {view === "review" && chart && (
        <ChartReviewView
          chart={chart}
          onBack={() => {
            setChart(null);
            setView("home");
          }}
          onConfirmed={(confirmed) => {
            setChart(confirmed);
            setView("practice");
          }}
        />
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

      <footer className="credit">
        <p>
          Hecho por{" "}
          <a href="https://hazelsaenz.tech" target="_blank" rel="noopener noreferrer">
            Hazel Sáenz
          </a>
        </p>
        <p className="credit-links">
          <a href={REPO_URL} target="_blank" rel="noopener noreferrer">
            Código en GitHub
          </a>
          <span aria-hidden>·</span>
          {hasArticleLink() ? (
            <a href={ARTICLE_URL} target="_blank" rel="noopener noreferrer">
              Artículo técnico
            </a>
          ) : (
            <span className="credit-pending" title="Define ARTICLE_URL en siteLinks.ts">
              Artículo técnico (próximamente)
            </span>
          )}
        </p>
      </footer>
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
  const sequence = useMemo(() => flattenTimedChords(chart), [chart]);
  const bpm = chart.tempo_bpm || 60;
  const songMs = useMemo(() => totalDurationMs(sequence), [sequence]);
  const [index, setIndex] = useState(0);
  const [listening, setListening] = useState(false);
  const [status, setStatus] = useState<"listening" | "correct" | "incorrect" | "silent" | "detected">(
    "silent",
  );
  const [detected, setDetected] = useState<string | null>(null);
  const [confidence, setConfidence] = useState(0);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [levelUp, setLevelUp] = useState<Learner | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [playingSong, setPlayingSong] = useState(false);
  const [playMode, setPlayMode] = useState<SongPlayMode | null>(null);
  const [avatarMood, setAvatarMood] = useState<"idle" | "playing" | "happy">("idle");
  const [chordProgress, setChordProgress] = useState(0);
  const [beatPulse, setBeatPulse] = useState(0);
  const [beatsInChord, setBeatsInChord] = useState(4);
  const [subBeat, setSubBeat] = useState<0 | 1>(0);
  const [countInBeat, setCountInBeat] = useState<number | null>(null);
  const [patternId, setPatternId] = useState<StrumPatternId>("downbeats");
  const [currentStroke, setCurrentStroke] = useState<StrumDir>("-");
  const eventsRef = useRef<PracticeEvent[]>([]);
  const startedAt = useRef<number>(Date.now());
  const songPlayRef = useRef<PlayHandle | null>(null);
  const patternRef = useRef(patternId);
  patternRef.current = patternId;
  const audioRef = useRef<{
    ctx: AudioContext;
    stream: MediaStream;
    analyser: AnalyserNode;
    stabilizer: ChordStabilizer;
    raf: number;
  } | null>(null);

  const current = sequence[index];
  const expected = current?.chord ?? "C";
  const nextChord = sequence[index + 1]?.chord ?? null;
  const expectedRef = useRef(expected);
  expectedRef.current = expected;
  const vocabRef = useRef(chart.chord_vocabulary);
  vocabRef.current = chart.chord_vocabulary;
  const shape =
    chart.shapes?.[expected] ??
    DEFAULT_SHAPES[expected] ??
    {
      frets: chart.instrument === "electric_guitar" ? [0, 0, 0, 0, 0, 0] : [0, 0, 0, 0],
      fingers: [],
    };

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

  const stopSongPlay = useCallback(() => {
    songPlayRef.current?.stop();
    songPlayRef.current = null;
    setPlayingSong(false);
    setPlayMode(null);
    setPreviewing(false);
    setAvatarMood("idle");
    setChordProgress(0);
    setBeatPulse(0);
    setSubBeat(0);
    setCountInBeat(null);
    setCurrentStroke("-");
  }, []);

  const startMic = useCallback(async (opts?: { parallel?: boolean }) => {
    if (!opts?.parallel) stopSongPlay();
    if (audioRef.current) return;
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
  }, [stopSongPlay]);

  useEffect(
    () => () => {
      stopMic();
      stopSongPlay();
    },
    [stopMic, stopSongPlay],
  );

  async function previewCurrentChord() {
    if (playingSong) stopSongPlay();
    setPreviewing(true);
    setAvatarMood("playing");
    try {
      await playChordAndWait(expected, chart.shapes, 1.1);
      setAvatarMood("happy");
      window.setTimeout(() => setAvatarMood("idle"), 700);
    } finally {
      setPreviewing(false);
    }
  }

  async function startSongMode(mode: SongPlayMode) {
    if (playingSong && playMode === mode) {
      stopSongPlay();
      if (mode === "accompany") stopMic();
      return;
    }
    if (playingSong) stopSongPlay();

    if (mode === "accompany") {
      try {
        await startMic({ parallel: true });
      } catch (err) {
        setStatus("silent");
        window.alert(
          `Necesitas permitir el micrófono para «Acompáñame». ${String((err as Error).message ?? err)}`,
        );
        return;
      }
    } else if (listening) {
      stopMic();
    }

    setPlayingSong(true);
    setPlayMode(mode);
    setAvatarMood("playing");
    setChordProgress(0);
    setIndex(0);

    const steps = sequence.map((s) => ({
      chord: s.chord,
      durationMs: s.durationMs,
      beatLength: s.beatLength,
    }));

    const playChords = mode === "demo" || mode === "accompany";
    const strumEachBeat = mode === "demo" || mode === "accompany";
    const chordVolume = mode === "accompany" ? 0.38 : 1;

    songPlayRef.current = playTimedSequence(
      steps,
      chart.shapes,
      bpm,
      {
        onChord: (i) => {
          if (i < 0) {
            setPlayingSong(false);
            setPlayMode(null);
            setAvatarMood("happy");
            setChordProgress(0);
            setBeatPulse(0);
            setSubBeat(0);
            setCountInBeat(null);
            setCurrentStroke("-");
            window.setTimeout(() => setAvatarMood("idle"), 900);
            songPlayRef.current = null;
            return;
          }
          setCountInBeat(null);
          setIndex(i);
          setAvatarMood("playing");
          setBeatsInChord(Math.max(1, Math.round(sequence[i]?.beatLength ?? 4)));
        },
        onBeat: (chordIndex, beat) => {
          if (chordIndex < 0) {
            setCountInBeat(beat);
            setBeatPulse(beat);
            return;
          }
          setBeatPulse(beat);
        },
        onSubBeat: (chordIndex, beat, sub) => {
          setSubBeat(sub);
          if (chordIndex < 0) {
            setCurrentStroke(sub === 0 ? "D" : "-");
            return;
          }
          const eighth = eighthIndexInBar(beat, sub);
          const stroke = STRUM_PATTERNS[patternRef.current].eights[eighth] ?? "-";
          setCurrentStroke(stroke);
        },
        onProgress: (_i, elapsed, duration) => {
          setChordProgress(duration > 0 ? elapsed / duration : 0);
        },
      },
      {
        metronome: true,
        countInBeats: 4,
        playChords,
        strumEachBeat,
        chordVolume,
      },
    );
  }

  async function finish() {
    stopMic();
    stopSongPlay();
    if (!sessionId) {
      onBack();
      return;
    }
    const minutes = (Date.now() - startedAt.current) / 60000;
    const compact = eventsRef.current.filter((e, i) => e.result !== "listening" || i % 15 === 0);
    const updated = await api.completeSession(sessionId, {
      events: compact,
      practice_minutes: minutes,
      ranked: true,
    });
    if (updated.leveled_up) setLevelUp(updated);
    else onBack(updated);
  }

  const sectionGroups = useMemo(() => {
    const groups: { section: string; start: number; items: typeof sequence }[] = [];
    for (let i = 0; i < sequence.length; i++) {
      const item = sequence[i];
      const last = groups[groups.length - 1];
      if (!last || last.section !== item.section) {
        groups.push({ section: item.section, start: i, items: [item] });
      } else {
        last.items.push(item);
      }
    }
    return groups;
  }, [sequence]);

  const liveStageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!playingSong || window.matchMedia("(max-width: 759px)").matches) return;
    liveStageRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [playingSong, playMode]);

  return (
    <main className={`practice dashboard ${playingSong ? "is-playing" : ""}`}>
      <header className="dash-toolbar">
        <button type="button" className="back" onClick={() => finish()}>
          ← Guardar XP
        </button>
        <div className="dash-title">
          <MeleAvatar
            mood={avatarMood}
            size={56}
            chordLabel={previewing || playingSong ? expected : null}
          />
          <div>
            <h2>{chart.title}</h2>
            <p>
              {chart.artist} · {bpm} BPM · {formatDuration(songMs)}
            </p>
          </div>
        </div>
        <div className="dash-actions">
          <button
            type="button"
            className={playMode === "demo" ? "danger" : "play-song"}
            onClick={() => void startSongMode("demo")}
            disabled={previewing || (playingSong && playMode !== "demo")}
          >
            {playMode === "demo" ? "⏹ Detener" : "▶ Reproducir"}
          </button>
          <button
            type="button"
            className={playMode === "accompany" ? "danger" : "accompany-btn"}
            onClick={() => void startSongMode("accompany")}
            disabled={previewing || (playingSong && playMode !== "accompany")}
          >
            {playMode === "accompany" ? "⏹ Detener" : "🎸 Acompáñame"}
          </button>
          <button
            type="button"
            className={playMode === "guide" ? "danger" : "guide-song"}
            onClick={() => void startSongMode("guide")}
            disabled={previewing || (playingSong && playMode !== "guide")}
          >
            {playMode === "guide" ? "⏹ Detener" : "⏱ Ritmo"}
          </button>
        </div>
      </header>

      {playMode === "accompany" && (
        <p className="accompany-banner dash-banner" aria-live="polite">
          Modo <strong>Acompáñame</strong>: sigue ↓ / ↑ en el panel de ritmo y toca en paralelo.
        </p>
      )}

      <div ref={liveStageRef} className="dash-grid">
        <section className="dash-panel dash-fret" aria-label="Posición de los dedos">
          <div className="dash-panel-head">
            <h3>Posición</h3>
            <span className="muted">{current ? `${current.section} · compás ${current.bar}` : ""}</span>
          </div>
          <Fretboard
            shape={shape}
            chord={expected}
            size="100%"
            instrument={chart.instrument}
          />
          <p className="lyrics dash-lyrics">{current?.lyrics || " "}</p>
        </section>

        <section className={`dash-panel dash-now ${previewing || playingSong ? "ringing" : ""}`}>
          <div className="dash-panel-head">
            <h3>Ahora</h3>
            <span className={`status-pill ${status}`}>{status}</span>
          </div>
          {countInBeat != null && (
            <div className="count-in" aria-live="polite">
              Cuenta <span>{countInBeat}</span>
            </div>
          )}
          <div className="chord-stage dash-chords">
            <div className="expected">
              <span className="label">Esperado</span>
              <span className="big">{expected}</span>
              {current && (
                <div className="timing-meta">
                  <span>{formatBeats(current.beatLength)}</span>
                  <span>{formatDuration(current.durationMs)}</span>
                  {nextChord && <span className="next-chord">luego → {nextChord}</span>}
                </div>
              )}
              <div className="chord-progress" aria-hidden>
                <div className="chord-progress-fill" style={{ width: `${chordProgress * 100}%` }} />
              </div>
              <div className="beat-pips" aria-hidden>
                {Array.from({ length: Math.max(1, Math.round(current?.beatLength ?? 4)) }, (_, i) => (
                  <span
                    key={i}
                    className={
                      beatPulse > 0 && i < beatPulse && (playingSong || countInBeat != null)
                        ? "lit"
                        : ""
                    }
                  />
                ))}
              </div>
              <button
                type="button"
                className="hear-chord"
                onClick={() => void previewCurrentChord()}
                disabled={previewing || playingSong}
              >
                ▶ Escuchar acorde
              </button>
            </div>
            <div className="detected">
              <span className="label">Detectado</span>
              <span className="big">{detected ?? "—"}</span>
              <span className="conf">{(confidence * 100).toFixed(0)}%</span>
            </div>
          </div>
          <div className="controls dash-nav">
            {!listening ? (
              <button
                type="button"
                onClick={() => void startMic()}
                disabled={playingSong && playMode !== "accompany"}
              >
                Micrófono
              </button>
            ) : (
              <button
                type="button"
                className="danger"
                onClick={stopMic}
                disabled={playMode === "accompany"}
              >
                Pausar mic
              </button>
            )}
            <button
              type="button"
              onClick={() => setIndex((i) => Math.max(0, i - 1))}
              disabled={playingSong}
            >
              ←
            </button>
            <button
              type="button"
              onClick={() => setIndex((i) => Math.min(sequence.length - 1, i + 1))}
              disabled={playingSong}
            >
              →
            </button>
          </div>
        </section>

        <section className="dash-panel dash-rhythm">
          <RhythmGuide
            active={playingSong}
            countingIn={countInBeat != null}
            countInBeat={countInBeat}
            beatInChord={Math.max(1, beatPulse)}
            beatsInChord={beatsInChord}
            subBeat={subBeat}
            currentStroke={currentStroke}
            patternId={patternId}
            chord={expected}
            bpm={bpm}
            onPatternChange={setPatternId}
          />
        </section>

        <section className="dash-panel dash-staff">
          <SongStaff
            sequence={sequence}
            activeIndex={index}
            bpm={bpm}
            title={chart.title}
            playing={playingSong}
          />
        </section>

        <section className="dash-panel dash-seq" aria-label="Secuencia temporal de la canción">
          <div className="timeline-head">
            <h3>Secuencia</h3>
            <span className="muted">{bpm} BPM</span>
          </div>
          <div className="dash-seq-scroll">
            {sectionGroups.map((group) => (
              <div key={`${group.section}-${group.start}`} className="timeline-section">
                <h4>{group.section}</h4>
                <div className="sequence timed">
                  {group.items.map((c, localIdx) => {
                    const i = group.start + localIdx;
                    const width = Math.max(3.2, Math.min(9, c.beatLength * 1.35));
                    return (
                      <button
                        type="button"
                        key={`${c.chord}-${i}`}
                        className={`seq-chip ${i === index ? "active" : i < index ? "done" : ""} ${playingSong && i === index ? "sounding" : ""}`}
                        style={{ ["--chip-w" as string]: `${width}rem` }}
                        onClick={() => !playingSong && setIndex(i)}
                        disabled={playingSong}
                        title={`${c.chord}: ${formatBeats(c.beatLength)} (${formatDuration(c.durationMs)}) · compás ${c.bar}`}
                      >
                        <strong>{c.chord}</strong>
                        <span>
                          {formatBeats(c.beatLength)} · {formatDuration(c.durationMs)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {levelUp && (
        <div className="modal">
          <div className="modal-card">
            <MeleAvatar mood="happy" size={80} className="levelup-avatar" />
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
