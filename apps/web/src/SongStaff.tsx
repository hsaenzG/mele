import { useEffect, useRef } from "react";
import type { TimedChord } from "./songTiming";
import { formatBeats } from "./songTiming";

type Props = {
  sequence: TimedChord[];
  activeIndex: number;
  bpm: number;
  title: string;
  playing?: boolean;
};

function noteKind(beats: number): "whole" | "half" | "quarter" | "long" {
  if (beats >= 4) return "whole";
  if (beats >= 2) return "half";
  if (beats >= 1) return "quarter";
  return "long";
}

/** Lead-sheet style staff for the full song (chords + rhythm values). */
export function SongStaff({ sequence, activeIndex, bpm, title, playing }: Props) {
  const bars = groupIntoBars(sequence);
  const scrollerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = scrollerRef.current;
    if (!root) return;
    const active = root.querySelector(".staff-bar.active");
    if (!(active instanceof HTMLElement)) return;
    // Scroll only inside the staff grid — never shift the page horizontally.
    const rootRect = root.getBoundingClientRect();
    const activeRect = active.getBoundingClientRect();
    if (activeRect.top < rootRect.top || activeRect.bottom > rootRect.bottom) {
      active.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" });
    }
  }, [activeIndex]);

  return (
    <section className="song-staff" aria-label={`Pentagrama de ${title}`}>
      <div className="song-staff-head">
        <h3>Pentagrama completo</h3>
        <p className="muted">
          Toda la canción en orden · {bpm} BPM · el cursor marca el compás actual
        </p>
      </div>

      <div className="staff-scroll" ref={scrollerRef}>
        {bars.map((bar) => (
          <div
            key={bar.key}
            className={`staff-bar ${bar.indices.includes(activeIndex) ? "active" : ""} ${playing && bar.indices.includes(activeIndex) ? "playing" : ""}`}
            data-section={bar.section}
          >
            {bar.showSection && <div className="staff-section-tag">{bar.section}</div>}
            <div className="staff-clef" aria-hidden>
              𝄞
            </div>
            <div className="staff-lines" aria-hidden>
              <span />
              <span />
              <span />
              <span />
              <span />
            </div>
            <div className="staff-chords">
              {bar.items.map((item, i) => {
                const globalIndex = bar.indices[i];
                const kind = noteKind(item.beatLength);
                return (
                  <div
                    key={`${item.chord}-${globalIndex}`}
                    className={`staff-event ${globalIndex === activeIndex ? "now" : ""}`}
                    style={{ flex: Math.max(1, item.beatLength) }}
                  >
                    <span className="staff-chord-name">{item.chord}</span>
                    <span className={`staff-note ${kind}`} title={formatBeats(item.beatLength)}>
                      {kind === "whole" ? "𝅝" : kind === "half" ? "𝅗𝅥" : "♩"}
                    </span>
                    <span className="staff-beats">{formatBeats(item.beatLength)}</span>
                  </div>
                );
              })}
            </div>
            <div className="staff-lyrics">
              {[...new Set(bar.items.map((i) => i.lyrics).filter(Boolean))].join(" · ") || "—"}
            </div>
            <div className="staff-barline" aria-hidden />
          </div>
        ))}
      </div>
    </section>
  );
}

type BarGroup = {
  key: string;
  section: string;
  showSection: boolean;
  items: TimedChord[];
  indices: number[];
};

/** Pack consecutive chords into visual bars (~4 beats each). */
function groupIntoBars(sequence: TimedChord[]): BarGroup[] {
  const bars: BarGroup[] = [];
  let bucket: TimedChord[] = [];
  let indices: number[] = [];
  let beats = 0;
  let lastSection = "";

  const flush = () => {
    if (!bucket.length) return;
    const section = bucket[0].section;
    const showSection = section !== lastSection;
    lastSection = section;
    bars.push({
      key: `bar-${bars.length}-${indices[0]}`,
      section,
      showSection,
      items: bucket,
      indices,
    });
    bucket = [];
    indices = [];
    beats = 0;
  };

  sequence.forEach((item, i) => {
    if (bucket.length && (beats + item.beatLength > 4.01 || item.section !== bucket[0].section)) {
      flush();
    }
    bucket.push(item);
    indices.push(i);
    beats += item.beatLength;
    if (beats >= 3.99) flush();
  });
  flush();
  return bars;
}
