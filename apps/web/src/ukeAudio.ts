import { DEFAULT_SHAPES } from "@mele/chord-engine";

/** Standard reentrant ukulele open strings (GCEA), Hz. */
const OPEN_HZ = [392.0, 261.63, 329.63, 440.0];

let sharedCtx: AudioContext | null = null;
let duckGain: GainNode | null = null;

function getAudio(): { ctx: AudioContext; duck: GainNode } {
  if (!sharedCtx || sharedCtx.state === "closed") {
    sharedCtx = new AudioContext();
    duckGain = sharedCtx.createGain();
    duckGain.gain.value = 1;
    duckGain.connect(sharedCtx.destination);
  }
  return { ctx: sharedCtx, duck: duckGain! };
}

export function freqsFromShape(frets: number[]): number[] {
  const f = frets.length === 4 ? frets : [0, 0, 0, 0];
  return OPEN_HZ.map((hz, i) => hz * 2 ** (Math.max(0, f[i] ?? 0) / 12));
}

export function shapeForChord(
  chord: string,
  shapes?: Record<string, { frets: number[] }>,
): number[] {
  return shapes?.[chord]?.frets ?? DEFAULT_SHAPES[chord]?.frets ?? [0, 0, 0, 0];
}

function click(ctx: AudioContext, dest: AudioNode, when: number, accent: boolean) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "square";
  osc.frequency.setValueAtTime(accent ? 1200 : 900, when);
  gain.gain.setValueAtTime(0.0001, when);
  gain.gain.exponentialRampToValueAtTime(accent ? 0.08 : 0.045, when + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.05);
  osc.connect(gain).connect(dest);
  osc.start(when);
  osc.stop(when + 0.06);
}

export type PlayHandle = { stop: () => void };

function silenceSoon() {
  const { ctx, duck } = getAudio();
  const t = ctx.currentTime;
  duck.gain.cancelScheduledValues(t);
  duck.gain.setValueAtTime(duck.gain.value, t);
  duck.gain.linearRampToValueAtTime(0.0001, t + 0.04);
  window.setTimeout(() => {
    duck.gain.setValueAtTime(1, ctx.currentTime);
  }, 80);
}

function wait(ms: number, isCancelled: () => boolean): Promise<void> {
  return new Promise((resolve) => {
    const start = performance.now();
    const step = () => {
      if (isCancelled()) {
        resolve();
        return;
      }
      if (performance.now() - start >= ms) {
        resolve();
        return;
      }
      window.setTimeout(step, 16);
    };
    step();
  });
}

/** Strum a single chord (slight delay between strings). Does not block for full duration. */
export async function playChord(
  chord: string,
  shapes?: Record<string, { frets: number[] }>,
  duration = 1.05,
  volume = 1,
): Promise<void> {
  const { ctx, duck } = getAudio();
  if (ctx.state === "suspended") await ctx.resume();
  duck.gain.setValueAtTime(1, ctx.currentTime);
  const vol = Math.max(0.05, Math.min(1, volume));
  const freqs = freqsFromShape(shapeForChord(chord, shapes));
  const now = ctx.currentTime;
  const strumGap = 0.035;
  const audible = Math.min(duration, Math.max(0.35, duration * 0.75));
  freqs.forEach((hz, i) => {
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, now + i * strumGap);
    master.gain.exponentialRampToValueAtTime(0.28 * vol, now + i * strumGap + 0.014);
    master.gain.exponentialRampToValueAtTime(0.0001, now + i * strumGap + audible);
    master.connect(duck);

    const fundamental = ctx.createOscillator();
    fundamental.type = "triangle";
    fundamental.frequency.setValueAtTime(hz, now + i * strumGap);

    const partial = ctx.createOscillator();
    partial.type = "sine";
    partial.frequency.setValueAtTime(hz * 2.01, now + i * strumGap);
    const partialGain = ctx.createGain();
    partialGain.gain.value = 0.2;

    fundamental.connect(master);
    partial.connect(partialGain).connect(master);
    fundamental.start(now + i * strumGap);
    partial.start(now + i * strumGap);
    fundamental.stop(now + i * strumGap + audible + 0.02);
    partial.stop(now + i * strumGap + audible + 0.02);
  });
}

/** Play one chord and wait approximately `durationSec` (for short previews). */
export async function playChordAndWait(
  chord: string,
  shapes?: Record<string, { frets: number[] }>,
  durationSec = 1.05,
): Promise<void> {
  await playChord(chord, shapes, durationSec);
  await new Promise((r) => window.setTimeout(r, Math.round(durationSec * 1000)));
}

export type TimedStep = {
  chord: string;
  durationMs: number;
  beatLength: number;
};

export type TimedPlayCallbacks = {
  onChord: (index: number) => void;
  onBeat?: (chordIndex: number, beatInChord: number, totalBeats: number) => void;
  /** subBeat: 0 = downbeat (número), 1 = "&" halfway */
  onSubBeat?: (
    chordIndex: number,
    beatInChord: number,
    subBeat: 0 | 1,
    totalBeats: number,
  ) => void;
  onProgress?: (chordIndex: number, elapsedMs: number, durationMs: number) => void;
};

/** Play chords respecting each step's duration; optional metronome + progress. */
export function playTimedSequence(
  steps: TimedStep[],
  shapes: Record<string, { frets: number[] }> | undefined,
  bpm: number,
  callbacks: TimedPlayCallbacks,
  options?: {
    metronome?: boolean;
    countInBeats?: number;
    playChords?: boolean;
    /** Re-strum on every beat (how the song should sound). */
    strumEachBeat?: boolean;
    /** 0–1 backing volume */
    chordVolume?: number;
  },
): PlayHandle {
  let cancelled = false;
  const metronome = options?.metronome ?? true;
  const countIn = options?.countInBeats ?? 4;
  const playChords = options?.playChords ?? true;
  const strumEachBeat = options?.strumEachBeat ?? false;
  const chordVolume = options?.chordVolume ?? 1;
  const beatMs = 60000 / Math.max(30, Math.min(220, bpm || 60));

  const run = async () => {
    const { ctx, duck } = getAudio();
    if (ctx.state === "suspended") await ctx.resume();
    duck.gain.setValueAtTime(1, ctx.currentTime);

    // Count-in (quarter notes only)
    for (let b = 0; b < countIn; b++) {
      if (cancelled) return;
      callbacks.onBeat?.(-1, b + 1, countIn);
      callbacks.onSubBeat?.(-1, b + 1, 0, countIn);
      if (metronome) {
        click(ctx, duck, ctx.currentTime, b === 0);
      }
      await wait(beatMs, () => cancelled);
    }

    for (let i = 0; i < steps.length; i++) {
      if (cancelled) return;
      const step = steps[i];
      callbacks.onChord(i);
      callbacks.onProgress?.(i, 0, step.durationMs);
      if (playChords && !strumEachBeat) {
        void playChord(step.chord, shapes, Math.min(2.2, step.durationMs / 1000), chordVolume);
      }

      const beats = Math.max(1, Math.round(step.beatLength));
      const chordStart = performance.now();
      const msPerChordBeat = step.durationMs / beats;

      for (let b = 0; b < beats; b++) {
        if (cancelled) return;
        callbacks.onBeat?.(i, b + 1, beats);
        callbacks.onSubBeat?.(i, b + 1, 0, beats);
        if (metronome) {
          click(ctx, duck, ctx.currentTime, b === 0);
        }
        if (playChords && strumEachBeat) {
          void playChord(
            step.chord,
            shapes,
            Math.min(1.1, (msPerChordBeat / 1000) * 0.9),
            chordVolume,
          );
        }

        // Hold through the downbeat half
        const downEnd = b * msPerChordBeat + msPerChordBeat / 2;
        while (!cancelled) {
          const elapsed = performance.now() - chordStart;
          callbacks.onProgress?.(i, Math.min(elapsed, step.durationMs), step.durationMs);
          if (elapsed >= downEnd) break;
          await wait(Math.min(24, downEnd - elapsed), () => cancelled);
        }

        if (cancelled) return;
        // "&" half-beat
        callbacks.onSubBeat?.(i, b + 1, 1, beats);
        if (metronome) {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          const when = ctx.currentTime;
          osc.type = "sine";
          osc.frequency.setValueAtTime(650, when);
          gain.gain.setValueAtTime(0.0001, when);
          gain.gain.exponentialRampToValueAtTime(0.025, when + 0.003);
          gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.04);
          osc.connect(gain).connect(duck);
          osc.start(when);
          osc.stop(when + 0.05);
        }

        const beatEnd = (b + 1) * msPerChordBeat;
        while (!cancelled) {
          const elapsed = performance.now() - chordStart;
          callbacks.onProgress?.(i, Math.min(elapsed, step.durationMs), step.durationMs);
          if (elapsed >= beatEnd) break;
          await wait(Math.min(24, beatEnd - elapsed), () => cancelled);
        }
      }
      callbacks.onProgress?.(i, step.durationMs, step.durationMs);
    }

    if (!cancelled) callbacks.onChord(-1);
  };

  void run();

  return {
    stop: () => {
      cancelled = true;
      silenceSoon();
      callbacks.onChord(-1);
    },
  };
}

/** Legacy equal-gap sequence helper. */
export function playChordSequence(
  chords: string[],
  shapes: Record<string, { frets: number[] }> | undefined,
  onChord: (index: number) => void,
  gapMs = 850,
): PlayHandle {
  return playTimedSequence(
    chords.map((chord) => ({ chord, durationMs: gapMs, beatLength: 1 })),
    shapes,
    60,
    { onChord },
    { metronome: false, countInBeats: 0 },
  );
}
