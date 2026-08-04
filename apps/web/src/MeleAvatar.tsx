type Mood = "idle" | "playing" | "happy";

type Props = {
  mood?: Mood;
  size?: number;
  className?: string;
  chordLabel?: string | null;
};

/** Cute ukulele mascot for Mele — SVG so it scales and animates in CSS. */
export function MeleAvatar({ mood = "idle", size = 88, className = "", chordLabel }: Props) {
  return (
    <div
      className={`mele-avatar mood-${mood} ${className}`.trim()}
      style={{ width: size, height: size }}
      aria-hidden={chordLabel ? undefined : true}
      role={chordLabel ? "img" : undefined}
      aria-label={chordLabel ? `Mele tocando ${chordLabel}` : undefined}
    >
      <svg viewBox="0 0 120 120" width={size} height={size} xmlns="http://www.w3.org/2000/svg">
        <defs>
          <radialGradient id="mele-body" cx="40%" cy="35%" r="70%">
            <stop offset="0%" stopColor="#f6d7a0" />
            <stop offset="55%" stopColor="#e0a45a" />
            <stop offset="100%" stopColor="#b8742e" />
          </radialGradient>
          <radialGradient id="mele-cheek" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#f0a090" stopOpacity="0.85" />
            <stop offset="100%" stopColor="#f0a090" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* soft ground shadow */}
        <ellipse className="mele-shadow" cx="60" cy="108" rx="28" ry="5" fill="rgba(0,0,0,0.22)" />

        {/* floating notes when playing */}
        <g className="mele-notes">
          <text x="12" y="42" fontSize="14" fill="#e0a45a">
            ♪
          </text>
          <text x="98" y="34" fontSize="12" fill="#c4b48a">
            ♫
          </text>
          <text x="100" y="58" fontSize="11" fill="#6fbf8a">
            ♪
          </text>
        </g>

        <g className="mele-body-group">
          {/* ukulele body */}
          <ellipse cx="58" cy="72" rx="28" ry="24" fill="url(#mele-body)" />
          <ellipse cx="58" cy="58" rx="18" ry="15" fill="url(#mele-body)" />
          <circle cx="58" cy="68" r="7" fill="#2a2218" opacity="0.55" />
          <circle cx="58" cy="68" r="3.5" fill="#1a140c" />

          {/* bridge + strings on body */}
          <rect x="48" y="82" width="20" height="3" rx="1" fill="#5a4028" />
          <path d="M52 70 V82 M58 70 V82 M64 70 V82" stroke="#f3efe6" strokeWidth="0.7" opacity="0.55" />

          {/* neck */}
          <rect className="mele-neck" x="52" y="18" width="12" height="42" rx="3" fill="#c8893d" />
          <rect x="50" y="14" width="16" height="8" rx="2" fill="#8a5a2b" />
          {/* frets */}
          <path
            d="M52 28 H64 M52 36 H64 M52 44 H64 M52 52 H64"
            stroke="#5a4028"
            strokeWidth="0.8"
            opacity="0.45"
          />
          <path d="M55 18 V56 M59 18 V56 M63 18 V56" stroke="#f3efe6" strokeWidth="0.55" opacity="0.5" />

          {/* cute face on upper bout */}
          <circle className="mele-eye left" cx="50" cy="54" r="2.4" fill="#1a140c" />
          <circle className="mele-eye right" cx="66" cy="54" r="2.4" fill="#1a140c" />
          <circle cx="50.7" cy="53.3" r="0.7" fill="#fff" />
          <circle cx="66.7" cy="53.3" r="0.7" fill="#fff" />
          <ellipse cx="48" cy="58" rx="4" ry="2.5" fill="url(#mele-cheek)" />
          <ellipse cx="68" cy="58" rx="4" ry="2.5" fill="url(#mele-cheek)" />
          <path
            className="mele-smile"
            d="M54 60 Q58 64 62 60"
            fill="none"
            stroke="#1a140c"
            strokeWidth="1.4"
            strokeLinecap="round"
          />

          {/* little arms / soundhole sparkle */}
          <path
            className="mele-arm"
            d="M30 70 Q40 62 48 68"
            fill="none"
            stroke="#e0a45a"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
          <path
            d="M68 68 Q78 62 88 72"
            fill="none"
            stroke="#e0a45a"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
        </g>

        {chordLabel ? (
          <text className="mele-chord-tag" x="60" y="16" textAnchor="middle" fontSize="11" fill="#f3efe6">
            {chordLabel}
          </text>
        ) : null}
      </svg>
    </div>
  );
}
