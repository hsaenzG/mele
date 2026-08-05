import { useEffect, useMemo, useRef, useState } from "react";
import {
  INSTRUMENTS,
  INSTRUMENT_LIST,
  type InstrumentId,
  type TunerString,
} from "./instruments";
import { centsOff, detectPitchHz, hzToNoteName, nearestString } from "./pitchDetect";

type Props = {
  initialInstrument?: InstrumentId;
  onBack: () => void;
};

export function TunerView({ initialInstrument = "ukulele", onBack }: Props) {
  const [instrument, setInstrument] = useState<InstrumentId>(initialInstrument);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [hz, setHz] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const profile = INSTRUMENTS[instrument];
  const audioRef = useRef<{
    ctx: AudioContext;
    stream: MediaStream;
    analyser: AnalyserNode;
    raf: number;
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
    const near = nearestString(hz, profile.tunerStrings);
    if (!near) return null;
    const s = profile.tunerStrings.find((x) => x.id === near.id)!;
    return { id: s.id, hz: near.hz, cents: near.cents, label: s.label, note: s.note };
  }, [hz, activeTarget, profile]);

  useEffect(() => {
    setSelectedId(null);
    setHz(null);
  }, [instrument]);

  useEffect(() => {
    return () => stopMic();
  }, []);

  async function startMic() {
    setError(null);
    try {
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
      const time = new Float32Array(analyser.fftSize);

      const tick = () => {
        analyser.getFloatTimeDomainData(time);
        const minHz = instrument === "electric_guitar" ? 70 : 180;
        const maxHz = instrument === "electric_guitar" ? 500 : 600;
        const detected = detectPitchHz(time, ctx.sampleRate, minHz, maxHz);
        setHz(detected);
        const handle = audioRef.current;
        if (handle) handle.raf = requestAnimationFrame(tick);
      };

      audioRef.current = { ctx, stream, analyser, raf: requestAnimationFrame(tick) };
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
  }

  const cents = match?.cents ?? 0;
  const inTune = Math.abs(cents) <= 8;
  const needle = Math.max(-45, Math.min(45, cents * 0.45));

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

      <section className={`tuner-gauge ${inTune && hz ? "in-tune" : ""}`}>
        <div className="tuner-needle-wrap" aria-hidden>
          <div className="tuner-scale">
            <span>♭</span>
            <span>0</span>
            <span>♯</span>
          </div>
          <div className="tuner-needle" style={{ transform: `rotate(${needle}deg)` }} />
        </div>
        <p className="tuner-hz">
          {hz != null ? `${hz.toFixed(1)} Hz · ${hzToNoteName(hz)}` : listening ? "Toca una cuerda…" : "Mic apagado"}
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
        Afinación estándar: {profile.label} ({profile.tuning}).
      </p>
    </main>
  );
}
