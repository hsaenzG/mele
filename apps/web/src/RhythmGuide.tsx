import {
  STRUM_PATTERNS,
  strokeLabel,
  strokeSymbol,
  type StrumDir,
  type StrumPatternId,
} from "./rhythm";

type Props = {
  active: boolean;
  countingIn: boolean;
  countInBeat: number | null;
  beatInChord: number;
  beatsInChord: number;
  subBeat: 0 | 1;
  currentStroke: StrumDir;
  patternId: StrumPatternId;
  chord: string;
  bpm: number;
  onPatternChange: (id: StrumPatternId) => void;
};

export function RhythmGuide({
  active,
  countingIn,
  countInBeat,
  beatInChord,
  beatsInChord,
  subBeat,
  currentStroke,
  patternId,
  chord,
  bpm,
  onPatternChange,
}: Props) {
  const pattern = STRUM_PATTERNS[patternId];
  const displayBeat = countingIn ? countInBeat ?? 1 : ((beatInChord - 1) % 4) + 1;
  const isStrum = currentStroke !== "-";
  const beatMs = 60000 / bpm;

  return (
    <section className={`rhythm-guide ${active ? "live" : ""}`} aria-label="Guía de ritmo">
      <div className="rhythm-guide-head">
        <h3>Cómo llevar el ritmo</h3>
        <p>
          Tempo <strong>{bpm} BPM</strong> · un número cada{" "}
          <strong>{(beatMs / 1000).toFixed(1)}s</strong>
        </p>
      </div>

      <div className="pattern-picker" role="group" aria-label="Patrón de rasgueo">
        {(Object.keys(STRUM_PATTERNS) as StrumPatternId[]).map((id) => (
          <button
            key={id}
            type="button"
            className={id === patternId ? "selected" : "linkish"}
            onClick={() => onPatternChange(id)}
            disabled={active}
          >
            {STRUM_PATTERNS[id].label}
          </button>
        ))}
      </div>

      <p className="rhythm-hint">{pattern.hint}</p>

      {countingIn ? (
        <div className="rhythm-countin" aria-live="polite">
          <p>Prepárate… cuenta</p>
          <div className="rhythm-big-count">{countInBeat}</div>
          <p className="muted">En el siguiente 1 empieza el acorde {chord}</p>
        </div>
      ) : (
        <>
          <div className={`strum-callout ${isStrum && active ? "hit" : "wait"}`}>
            {active ? (
              isStrum ? (
                <>
                  <span className="strum-arrow">{strokeSymbol(currentStroke)}</span>
                  <span className="strum-text">
                    ¡Ahora! {strokeLabel(currentStroke)}
                    <small>sosteniendo {chord}</small>
                  </span>
                </>
              ) : (
                <>
                  <span className="strum-arrow soft">·</span>
                  <span className="strum-text">
                    Espera (no rasguees)
                    <small>sigue contando</small>
                  </span>
                </>
              )
            ) : (
              <>
                <span className="strum-arrow">↓</span>
                <span className="strum-text">
                  Pulsa «Reproducir» o «Acompáñame»
                  <small>verás cuándo rasguear abajo o arriba</small>
                </span>
              </>
            )}
          </div>

          <div className="beat-row" aria-hidden={!active}>
            {[1, 2, 3, 4].map((n) => {
              const on = active && displayBeat === n;
              const dir = pattern.eights[(n - 1) * 2];
              const andDir = pattern.eights[(n - 1) * 2 + 1];
              return (
                <div key={n} className={`beat-cell ${on && subBeat === 0 ? "now" : ""}`}>
                  <span className="beat-num">{n}</span>
                  <span className={`beat-stroke ${dir !== "-" ? "play" : ""}`}>
                    {strokeSymbol(dir)}
                  </span>
                  <span className={`beat-and ${on && subBeat === 1 ? "now" : ""}`}>
                    y {strokeSymbol(andDir)}
                  </span>
                </div>
              );
            })}
          </div>

          {active && (
            <p className="rhythm-hold">
              Mantén <strong>{chord}</strong> durante {beatsInChord} número
              {beatsInChord === 1 ? "" : "s"} · vas en el{" "}
              <strong>
                {beatInChord}/{beatsInChord}
              </strong>
            </p>
          )}
        </>
      )}

      <ol className="rhythm-steps">
        <li>Coloca el acorde que aparece en grande.</li>
        <li>Cuenta en voz alta: 1, 2, 3, 4 (al tempo de la canción).</li>
        <li>Rasguea solo cuando veas ↓ o ↑ — en los · no toques.</li>
        <li>Cuando cambie el acorde, sigue el mismo conteo sin parar.</li>
      </ol>
    </section>
  );
}
