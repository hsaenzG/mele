/** Instrument profiles shared by tuner, fretboard, and search. */

export type InstrumentId = "ukulele" | "electric_guitar";

export type TunerString = {
  id: string;
  label: string;
  note: string;
  hz: number;
};

export type InstrumentProfile = {
  id: InstrumentId;
  label: string;
  shortLabel: string;
  tuning: string;
  stringCount: number;
  /** Storage order: low → high */
  storageNames: string[];
  /** Diagram display order: high → low (top of chart) */
  displayNames: string[];
  tunerStrings: TunerString[];
};

export const INSTRUMENTS: Record<InstrumentId, InstrumentProfile> = {
  ukulele: {
    id: "ukulele",
    label: "Ukelele",
    shortLabel: "Uke",
    tuning: "GCEA",
    stringCount: 4,
    storageNames: ["G", "C", "E", "A"],
    displayNames: ["A", "E", "C", "G"],
    tunerStrings: [
      { id: "g", label: "4 · G", note: "G4", hz: 392.0 },
      { id: "c", label: "3 · C", note: "C4", hz: 261.63 },
      { id: "e", label: "2 · E", note: "E4", hz: 329.63 },
      { id: "a", label: "1 · A", note: "A4", hz: 440.0 },
    ],
  },
  electric_guitar: {
    id: "electric_guitar",
    label: "Guitarra eléctrica",
    shortLabel: "Guitarra",
    tuning: "EADGBE",
    stringCount: 6,
    storageNames: ["E", "A", "D", "G", "B", "e"],
    displayNames: ["e", "B", "G", "D", "A", "E"],
    tunerStrings: [
      { id: "E2", label: "6 · E", note: "E2", hz: 82.41 },
      { id: "A2", label: "5 · A", note: "A2", hz: 110.0 },
      { id: "D3", label: "4 · D", note: "D3", hz: 146.83 },
      { id: "G3", label: "3 · G", note: "G3", hz: 196.0 },
      { id: "B3", label: "2 · B", note: "B3", hz: 246.94 },
      { id: "E4", label: "1 · e", note: "E4", hz: 329.63 },
    ],
  },
};

export const INSTRUMENT_LIST = Object.values(INSTRUMENTS);

export function normalizeInstrument(raw: string | null | undefined): InstrumentId {
  const v = (raw || "ukulele").toLowerCase().replace(/[\s-]+/g, "_");
  if (v === "electric_guitar" || v === "guitar" || v === "guitarra" || v.includes("electric")) {
    return "electric_guitar";
  }
  return "ukulele";
}

export function instrumentLabel(id: string | null | undefined): string {
  return INSTRUMENTS[normalizeInstrument(id)].label;
}
