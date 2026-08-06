/** Robust pitch detection via Yin-style difference + parabolic refinement. */

export function detectPitchHz(
  timeDomain: Float32Array | Uint8Array,
  sampleRate: number,
  minHz = 70,
  maxHz = 1000,
): number | null {
  const n = timeDomain.length;
  if (n < 256) return null;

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
  // Quiet room / laptop mics often sit around 0.005–0.02
  if (rms < 0.004) return null;

  const minPeriod = Math.max(2, Math.floor(sampleRate / maxHz));
  const maxPeriod = Math.min(Math.floor(sampleRate / minHz), Math.floor(n / 2) - 2);
  if (maxPeriod <= minPeriod) return null;

  // Cumulative mean normalized difference (YIN)
  const yin = new Float32Array(maxPeriod + 1);
  yin[0] = 1;
  let runningSum = 0;
  for (let tau = 1; tau <= maxPeriod; tau++) {
    let sum = 0;
    for (let i = 0; i < n - tau; i++) {
      const d = buf[i] - buf[i + tau];
      sum += d * d;
    }
    runningSum += sum;
    yin[tau] = runningSum > 0 ? (sum * tau) / runningSum : 1;
  }

  const threshold = 0.2;
  let tauEstimate = -1;
  for (let tau = minPeriod; tau < maxPeriod; tau++) {
    if (yin[tau] < threshold) {
      while (tau + 1 < maxPeriod && yin[tau + 1] < yin[tau]) tau++;
      tauEstimate = tau;
      break;
    }
  }

  // Fallback: absolute minimum in range if nothing crossed threshold
  if (tauEstimate < 0) {
    let best = minPeriod;
    for (let tau = minPeriod + 1; tau <= maxPeriod; tau++) {
      if (yin[tau] < yin[best]) best = tau;
    }
    if (yin[best] < 0.45) tauEstimate = best;
  }

  if (tauEstimate < 0) return null;

  const x0 = tauEstimate > 0 ? yin[tauEstimate - 1] : yin[tauEstimate];
  const x1 = yin[tauEstimate];
  const x2 = tauEstimate + 1 <= maxPeriod ? yin[tauEstimate + 1] : yin[tauEstimate];
  const denom = 2 * (2 * x1 - x0 - x2);
  const betterTau = denom !== 0 ? tauEstimate + (x0 - x2) / denom : tauEstimate;
  if (betterTau <= 0) return null;

  const hz = sampleRate / betterTau;
  if (hz < minHz * 0.9 || hz > maxHz * 1.1) return null;
  return hz;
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
  maxCents = 250,
): { id: string; hz: number; cents: number } | null {
  let best: { id: string; hz: number; cents: number } | null = null;
  for (const s of strings) {
    for (const mult of [0.5, 1, 2]) {
      const target = s.hz * mult;
      const cents = centsOff(hz, target);
      if (!best || Math.abs(cents) < Math.abs(best.cents)) {
        best = { id: s.id, hz: target, cents };
      }
    }
  }
  if (!best || Math.abs(best.cents) > maxCents) return null;
  return best;
}

/** Smooth pitch to keep the needle from jumping. */
export class PitchSmoother {
  private value: number | null = null;

  push(hz: number | null): number | null {
    if (hz == null) {
      this.value = null;
      return null;
    }
    if (this.value == null) {
      this.value = hz;
      return hz;
    }
    // Ignore octave jumps / wild spikes
    const ratio = hz / this.value;
    if (ratio > 1.8 || ratio < 0.55) {
      this.value = hz;
      return hz;
    }
    this.value = this.value * 0.7 + hz * 0.3;
    return this.value;
  }

  reset() {
    this.value = null;
  }
}
