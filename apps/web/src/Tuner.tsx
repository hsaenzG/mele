import { useEffect, useMemo, useRef, useState } from "react";
import {
  INSTRUMENTS,
  INSTRUMENT_LIST,
  type InstrumentId,
  type TunerString,
} from "./instruments";
import {
  centsOff,
  detectPitchHz,
  hzToNoteName,
  nearestString,
  PitchSmoother,
} from "./pitchDetect";

type Props = {
  initialInstrument?: InstrumentId;
  onBack: () => void;
};

export function TunerView({ initialInstrument = "ukulele", onBack }: Props) {
  const [instrument, setInstrument] = useState<InstrumentId>(initialInstrument);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [hz, setHz] = useState<number | null>(null);
  const [level, setLevel] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const profile = INSTRUMENTS[instrument];
  const instrumentRef = useRef(instrument);
  instrumentRef.current = instrument;

  const audioRef = useRef<{
    ctx: AudioContext;
    stream: MediaStream;
    analyser: AnalyserNode;
    raf: number;
    smoother: PitchSmoother;
  } | null>(null);

  const activeTarget: TunerString | null = useMemo(() => {
    if (selectedId) {
      return profile.tunerStrings.find((s) => s.id === selectedId) ?? null;
    }
    return null;
  }, [profile, selectedId]);

  const match = useMemo(() => {
    if (hz == null) return null;
    if (activeTarget) {
      return {
        id: activeTarget.id,
        hz: activeTarget.hz,
        cents: centsOff(hz, activeTarget.hz),
        label: activeTarget.label,
        note: activeTarget.note,
      };
    }
    const near = nearestString(hz, profile.tunerStrings, 300);
    if (!near) return null;
    const s = profile.tunerStrings.find((x) => x.id === near.id)!;
    return { id: s.id, hz: near.hz, cents: near.cents, label: s.label, note: s.note };
  }, [hz, activeTarget, profile]);

  useEffect(() => {
    setSelectedId(null);
    setHz(null);
    audioRef.current?.smoother.reset();
  }, [instrument]);

  useEffect(() => {
    return () => stopMic();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function startMic() {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: true,
          channelCount: 1,
        },
      });
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AC();
      if (ctx.state === "suspended") {
        await ctx.resume();
      }

      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 8192;
      analyser.smoothingTimeConstant = 0;
      source.connect(analyser);

      // Prefer byte buffer — more reliable across browsers than float.
      const time = new Uint8Array(analyser.fftSize);
      const smoother = new PitchSmoother();

      const tick = () => {
        const handle = audioRef.current;
        if (!handle) return;

        if (handle.ctx.state === "suspended") {
          void handle.ctx.resume();
        }

        analyser.getByteTimeDomainData(time);

        let sum = 0;
        for (let i = 0; i < time.length; i++) {
          const v = (time[i] - 128) / 128;
          sum += v * v;
        }
        const rms = Math.sqrt(sum / time.length);
        setLevel(Math.min(1, rms * 8));

        const inst = instrumentRef.current;
        const minHz = inst === "electric_guitar" ? 65 : 160;
        const maxHz = inst === "electric_guitar" ? 520 : 650;
        const raw = detectPitchHz(time, handle.ctx.sampleRate, minHz, maxHz);
        setHz(smoother.push(raw));

        handle.raf = requestAnimationFrame(tick);
      };

      audioRef.current = {
        ctx,
        stream,
        analyser,
        smoother,
        raf: requestAnimationFrame(tick),
      };
      setListening(true);
    } catch (err) {
      setError(String((err as Error).message ?? err));
      setListening(false);
    }
  }

  function stopMic() {
    const handle = audioRef.current;
    if (!handle) return;
    cancelAnimationFrame(handle.raf);
    handle.stream.getTracks().forEach((t) => t.stop());
    void handle.ctx.close();
    audioRef.current = null;
    setListening(false);
    setHz(null);
    setLevel(0);
  }

  const cents = match?.cents ?? 0;
  const inTune = hz != null && Math.abs(cents) <= 10;
  // Map ±50 cents to ±45deg so small drifts are visible
  const needle = hz != null ? Math.max(-45, Math.min(45, cents * 0.9)) : 0;

  return (
    <main className="tuner">
      <header className="tuner-toolbar">
        <button type="button" className="back" onClick={onBack}>
          ← Volver
        </button>
        <div className="tuner-title">
          <h2>Afinador</h2>
          <p>Micrófono + detección de tono · {profile.tuning}</p>
        </div>
        <div className="tuner-actions">
          {!listening ? (
            <button type="button" className="play-song" onClick={() => void startMic()}>
              Activar micrófono
            </button>
          ) : (
            <button type="button" className="danger" onClick={stopMic}>
              Pausar mic
            </button>
          )}
        </div>
      </header>

      {error && <div className="banner error">{error}</div>}

      <section className="tuner-instruments" aria-label="Instrumento a afinar">
        {INSTRUMENT_LIST.map((item) => (
          <button
            key={item.id}
            type="button"
            className={item.id === instrument ? "selected" : "linkish"}
            onClick={() => setInstrument(item.id)}
          >
            {item.label}
          </button>
        ))}
      </section>

      <section className={`tuner-gauge ${inTune ? "in-tune" : ""}`}>
        <div className="tuner-level" aria-hidden>
          <div className="tuner-level-fill" style={{ width: `${Math.round(level * 100)}%` }} />
        </div>
        <div className="tuner-needle-wrap" aria-hidden>
          <div className="tuner-scale">
            <span>♭</span>
            <span>0</span>
            <span>♯</span>
          </div>
          <div
            className={`tuner-needle ${hz != null ? "live" : ""}`}
            style={{ transform: `rotate(${needle}deg)` }}
          />
        </div>
        <p className="tuner-hz">
          {hz != null
            ? `${hz.toFixed(1)} Hz · ${hzToNoteName(hz)}`
            : listening
              ? level > 0.05
                ? "Buscando tono…"
                : "Toca más fuerte o acerca el mic…"
              : "Mic apagado"}
        </p>
        <p className={`tuner-cents ${inTune ? "ok" : ""}`}>
          {match
            ? inTune
              ? `Afinado · ${match.note}`
              : `${cents > 0 ? "+" : ""}${cents.toFixed(0)} cents · objetivo ${match.note}`
            : "—"}
        </p>
      </section>

      <section className="tuner-strings" aria-label="Cuerdas">
        {profile.tunerStrings.map((s) => {
          const active = (selectedId ?? match?.id) === s.id;
          return (
            <button
              key={s.id}
              type="button"
              className={`tuner-string ${active ? "active" : ""} ${active && inTune ? "tuned" : ""}`}
              onClick={() => setSelectedId((prev) => (prev === s.id ? null : s.id))}
            >
              <strong>{s.label}</strong>
              <span>
                {s.note} · {s.hz.toFixed(s.hz < 100 ? 1 : 0)} Hz
              </span>
            </button>
          );
        })}
      </section>

      <p className="muted tuner-hint">
        Elige una cuerda para fijar el objetivo, o deja que el afinador detecte la más cercana.
        Afinación estándar: {profile.label} ({profile.tuning}). La barra verde muestra el volumen del
        mic.
      </p>
    </main>
  );
}
