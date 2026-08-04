type Props = {
  chord: string;
  shape: { frets: number[]; fingers: number[] };
  size?: number | string;
};

const STRINGS = ["A", "E", "C", "G"]; // display top→bottom high A to G

export function Fretboard({ chord, shape, size = "min(280px, 100%)" }: Props) {
  const frets = shape.frets.length === 4 ? shape.frets : [0, 0, 0, 0];
  // frets array is GCEA order in our data; display reverse for classic uke diagram (A on top)
  const display = [frets[3], frets[2], frets[1], frets[0]];
  const maxFret = Math.max(4, ...display);

  return (
    <div className="fretboard" aria-label={`Diagrama ${chord}`} style={{ width: size }}>
      <div className="fretboard-title">{chord}</div>
      <div className="nut-row">
        {display.map((f, i) => (
          <span key={STRINGS[i]} className="open">
            {f === 0 ? "○" : " "}
          </span>
        ))}
      </div>
      <div className="grid" style={{ gridTemplateRows: `repeat(${maxFret}, minmax(2.1rem, 1fr))` }}>
        {Array.from({ length: maxFret }, (_, fret) =>
          display.map((f, stringIdx) => (
            <div key={`${fret}-${stringIdx}`} className="cell">
              {f === fret + 1 ? <span className="dot" /> : null}
            </div>
          )),
        )}
      </div>
      <div className="string-labels">
        {STRINGS.map((s) => (
          <span key={s}>{s}</span>
        ))}
      </div>
    </div>
  );
}
