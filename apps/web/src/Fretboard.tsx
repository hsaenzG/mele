type Props = {
  chord: string;
  shape: { frets: number[]; fingers: number[] };
  size?: number | string;
  /** ukulele (4) or electric_guitar (6) */
  instrument?: string;
};

export function Fretboard({
  chord,
  shape,
  size = "min(280px, 100%)",
  instrument = "ukulele",
}: Props) {
  const isGuitar = instrument === "electric_guitar" || (shape.frets?.length ?? 0) >= 6;
  const stringCount = isGuitar ? 6 : 4;
  const labels = isGuitar ? ["e", "B", "G", "D", "A", "E"] : ["A", "E", "C", "G"];

  const raw = shape.frets.length >= stringCount
    ? shape.frets.slice(0, stringCount)
    : [...shape.frets, ...Array(stringCount - shape.frets.length).fill(0)].slice(0, stringCount);

  // Storage is low→high; diagrams show high string on top
  const display = [...raw].reverse();
  const fretted = display.filter((f) => f > 0);
  const maxFret = Math.max(4, ...(fretted.length ? fretted : [4]));

  return (
    <div
      className={`fretboard ${isGuitar ? "guitar" : "uke"}`}
      aria-label={`Diagrama ${chord}`}
      style={{ width: size }}
    >
      <div className="fretboard-title">{chord}</div>
      <div className="nut-row" style={{ gridTemplateColumns: `repeat(${stringCount}, 1fr)` }}>
        {display.map((f, i) => (
          <span key={`${labels[i]}-nut`} className="open">
            {f === 0 ? "○" : f < 0 ? "×" : " "}
          </span>
        ))}
      </div>
      <div
        className="grid"
        style={{
          gridTemplateColumns: `repeat(${stringCount}, 1fr)`,
          gridTemplateRows: `repeat(${maxFret}, minmax(1.7rem, 1fr))`,
        }}
      >
        {Array.from({ length: maxFret }, (_, fret) =>
          display.map((f, stringIdx) => (
            <div key={`${fret}-${stringIdx}`} className="cell">
              {f === fret + 1 ? <span className="dot" /> : null}
            </div>
          )),
        )}
      </div>
      <div className="string-labels" style={{ gridTemplateColumns: `repeat(${stringCount}, 1fr)` }}>
        {labels.map((s) => (
          <span key={s}>{s}</span>
        ))}
      </div>
    </div>
  );
}
