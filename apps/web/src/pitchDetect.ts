/** Lightweight pitch detection via autocorrelation (YIN-inspired). */

export function detectPitchHz(
  timeDomain: Float32Array | Uint8Array,
  sampleRate: number,
  minHz = 70,
  maxHz = 1000,
): number | null {
  const n = timeDomain.length;
  if (n < 64) return null;

  const buf = new Float32Array(n);
  let rms = 0;
  if (timeDomain instanceof Uint8Array) {
    for (let i = 0; i < n; i++) {
      const v = (timeDomain[i] - 128) / 128;
      buf[i] = v;
      rms += v * v;
    }
  } else {
    for (let i = 0; i < n; i++) {
      const v = timeDomain[i];
      buf[i] = v;
      rms += v * v;
    }
  }
  rms = Math.sqrt(rms / n);
  if (rms < 0.01) return null;

  const minLag = Math.floor(sampleRate / maxHz);
  const maxLag = Math.min(Math.floor(sampleRate / minHz), n - 2);
  if (maxLag <= minLag) return null;

  let bestLag = -1;
  let bestCorr = 0;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let corr = 0;
    let norm = 0;
    for (let i = 0; i < n - lag; i++) {
      corr += buf[i] * buf[i + lag];
      norm += buf[i] * buf[i] + buf[i + lag] * buf[i + lag];
    }
    const c = norm > 0 ? (2 * corr) / norm : 0;
    if (c > bestCorr) {
      bestCorr = c;
      bestLag = lag;
    }
  }

  if (bestLag < 0 || bestCorr < 0.85) return null;

  // Parabolic interpolation around peak
  const y0 = bestLag > minLag ? corrAt(buf, bestLag - 1) : bestCorr;
  const y1 = bestCorr;
  const y2 = bestLag < maxLag ? corrAt(buf, bestLag + 1) : bestCorr;
  const denom = 2 * (2 * y1 - y0 - y2);
  const shift = denom !== 0 ? (y0 - y2) / denom : 0;
  const refinedLag = bestLag + shift;
  if (refinedLag <= 0) return null;
  return sampleRate / refinedLag;
}

function corrAt(buf: Float32Array, lag: number): number {
  let corr = 0;
  let norm = 0;
  const n = buf.length;
  for (let i = 0; i < n - lag; i++) {
    corr += buf[i] * buf[i + lag];
    norm += buf[i] * buf[i] + buf[i + lag] * buf[i + lag];
  }
  return norm > 0 ? (2 * corr) / norm : 0;
}

export function hzToNoteName(hz: number): string {
  const notes = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  const midi = Math.round(69 + 12 * Math.log2(hz / 440));
  const name = notes[((midi % 12) + 12) % 12];
  const octave = Math.floor(midi / 12) - 1;
  return `${name}${octave}`;
}

/** Cents difference: positive = sharp, negative = flat. */
export function centsOff(hz: number, targetHz: number): number {
  return 1200 * Math.log2(hz / targetHz);
}

export function nearestString(
  hz: number,
  strings: { id: string; hz: number }[],
): { id: string; hz: number; cents: number } | null {
  let best: { id: string; hz: number; cents: number } | null = null;
  for (const s of strings) {
    // Also check ±1 octave for guitar low strings / uke
    for (const mult of [0.5, 1, 2]) {
      const target = s.hz * mult;
      const c = Math.abs(centsOff(hz, target));
      if (!best || c < Math.abs(best.cents)) {
        best = { id: s.id, hz: target, cents: centsOff(hz, target) };
      }
    }
  }
  if (!best || Math.abs(best.cents) > 100) return null;
  return best;
}
