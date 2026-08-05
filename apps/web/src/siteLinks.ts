/** Public project links — update ARTICLE_URL when the write-up is published. */
export const REPO_URL = "https://github.com/hsaenzG/mele";

/** Technical article URL. Leave empty until published; footer shows a placeholder. */
export const ARTICLE_URL = "";

export function hasArticleLink(): boolean {
  return ARTICLE_URL.trim().length > 0;
}

export type SongSuggestion = {
  title: string;
  artist: string;
  difficulty: 1 | 2 | 3 | 4 | 5;
  why: string;
};

/** Curated ukulele songs to search — difficulty matches Mele's 1–5 scale. */
export const UKE_SONG_SUGGESTIONS: SongSuggestion[] = [
  {
    title: "Somewhere Over the Rainbow",
    artist: "Israel Kamakawiwo'ole",
    difficulty: 1,
    why: "C Am F G Em — el clásico suave para empezar",
  },
  {
    title: "I'm Yours",
    artist: "Jason Mraz",
    difficulty: 1,
    why: "Progresión I–V–vi–IV muy repetible",
  },
  {
    title: "Riptide",
    artist: "Vance Joy",
    difficulty: 1,
    why: "Am G C — tres acordes y mucho groove",
  },
  {
    title: "You Are My Sunshine",
    artist: "Traditional",
    difficulty: 1,
    why: "Ideal para practicar cambios lentos",
  },
  {
    title: "Hallelujah",
    artist: "Leonard Cohen",
    difficulty: 2,
    why: "C Am F G Em — mismo vocabulario, más frases",
  },
  {
    title: "Count On Me",
    artist: "Bruno Mars",
    difficulty: 2,
    why: "Cambios amables y tempo amigable",
  },
  {
    title: "Can't Help Falling in Love",
    artist: "Elvis Presley",
    difficulty: 2,
    why: "C Em Am F G — romance a tempo lento",
  },
  {
    title: "Let It Be",
    artist: "The Beatles",
    difficulty: 2,
    why: "C G Am F — himno de práctica diaria",
  },
  {
    title: "Hey Soul Sister",
    artist: "Train",
    difficulty: 3,
    why: "Más cambios por compás; buen reto intermedio",
  },
  {
    title: "Fast Car",
    artist: "Tracy Chapman",
    difficulty: 3,
    why: "Patrón rítmico sostenido y progresión larga",
  },
  {
    title: "La Bamba",
    artist: "Ritchie Valens",
    difficulty: 3,
    why: "C F G rápido — fuerza la mano izquierda",
  },
  {
    title: "Blackbird",
    artist: "The Beatles",
    difficulty: 4,
    why: "Más forma y precisión; nivel avanzado",
  },
];

/** Curated electric-guitar songs — open chords / power grooves for practice. */
export const GUITAR_SONG_SUGGESTIONS: SongSuggestion[] = [
  {
    title: "Horse With No Name",
    artist: "America",
    difficulty: 1,
    why: "Em D6add9/F# — dos formas y mucho espacio",
  },
  {
    title: "Knockin' on Heaven's Door",
    artist: "Bob Dylan / Guns N' Roses",
    difficulty: 1,
    why: "G D Am C — abiertos clásicos de rock",
  },
  {
    title: "Wonderwall",
    artist: "Oasis",
    difficulty: 2,
    why: "Em7 G Dsus4 A7sus4 — groove de strums",
  },
  {
    title: "Zombie",
    artist: "The Cranberries",
    difficulty: 2,
    why: "Em C G D — power-friendly y coral",
  },
  {
    title: "Smoke on the Water",
    artist: "Deep Purple",
    difficulty: 2,
    why: "Riff en power chords · ideal eléctrica",
  },
  {
    title: "Come As You Are",
    artist: "Nirvana",
    difficulty: 2,
    why: "Riff en E menor · afinación estándar",
  },
  {
    title: "Sweet Child O' Mine",
    artist: "Guns N' Roses",
    difficulty: 3,
    why: "Intro icónico + D C G A en el verso",
  },
  {
    title: "Nothing Else Matters",
    artist: "Metallica",
    difficulty: 3,
    why: "Arpegios Em D C — limpio y expresivo",
  },
  {
    title: "Under the Bridge",
    artist: "Red Hot Chili Peppers",
    difficulty: 3,
    why: "Cambios limpios y voicings abiertos",
  },
  {
    title: "Hotel California",
    artist: "Eagles",
    difficulty: 4,
    why: "Progresión larga · buen reto de cambios",
  },
  {
    title: "Stairway to Heaven",
    artist: "Led Zeppelin",
    difficulty: 4,
    why: "Arpegios + dinámica de eléctrica limpia/disto",
  },
  {
    title: "Eruption",
    artist: "Van Halen",
    difficulty: 5,
    why: "Técnica avanzada · solo para retarte",
  },
];

export function suggestionsForInstrument(
  instrument: string | null | undefined,
): SongSuggestion[] {
  const id = (instrument || "ukulele").toLowerCase().replace(/[\s-]+/g, "_");
  if (id === "electric_guitar" || id.includes("guitar")) {
    return GUITAR_SONG_SUGGESTIONS;
  }
  return UKE_SONG_SUGGESTIONS;
}

export function difficultyLabel(level: number): string {
  if (level <= 1) return "Principiante";
  if (level === 2) return "Fácil";
  if (level === 3) return "Intermedio";
  if (level === 4) return "Avanzado";
  return "Experto";
}
