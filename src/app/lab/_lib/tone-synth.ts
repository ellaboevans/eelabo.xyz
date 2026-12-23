/**
 * Plays a tone contour as a short sine glide, with the Web Audio API. Shared by
 * the continuum panel and, later, the pitch ribbons in the 3D lab.
 */

/** Pitch maps linearly from 0..1 to these frequencies (Hz). */
export const TONE_LOW_HZ = 160;
export const TONE_HIGH_HZ = 280;
/** How long one word's contour lasts, in seconds. */
export const TONE_DURATION = 0.55;

export function toneHz(level: number): number {
  return TONE_LOW_HZ + level * (TONE_HIGH_HZ - TONE_LOW_HZ);
}

let context: AudioContext | null = null;

function getContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!context) {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    context = new Ctor();
  }
  return context;
}

/**
 * Plays `contour` (pitch levels from 0 to 1, evenly spaced in time). Resolves
 * true when the sound has finished, or false straight away if audio isn't
 * available. Call it from a click or key press: browsers only start audio after
 * a gesture.
 *
 * `onStart` receives the moment the sound reaches the speakers, on the
 * performance.now() clock, so a visual can move in time with it.
 */
export async function playToneContour(
  contour: readonly number[],
  { onStart }: { onStart?: (startsAt: number) => void } = {},
): Promise<boolean> {
  const ctx = getContext();
  if (!ctx || contour.length === 0) return false;

  try {
    // resume() can stay pending forever where there is no audio output; don't wait on it for long.
    if (ctx.state === "suspended") await Promise.race([ctx.resume(), new Promise((r) => setTimeout(r, 300))]);
  } catch {
    return false;
  }
  if (ctx.state !== "running") return false;

  // Lower the lab's radio while the tone plays, so it can be heard (radio.ts listens).
  window.dispatchEvent(new CustomEvent("lab:duck", { detail: TONE_DURATION }));

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.connect(gain);
  gain.connect(ctx.destination);

  const now = ctx.currentTime;
  const end = now + TONE_DURATION;
  const steps = Math.max(contour.length - 1, 1);

  osc.frequency.setValueAtTime(toneHz(contour[0]), now);
  contour.forEach((level, i) => {
    if (i > 0) osc.frequency.linearRampToValueAtTime(toneHz(level), now + (i / steps) * TONE_DURATION);
  });

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.2, now + 0.05);
  gain.gain.setValueAtTime(0.2, end - 0.08);
  gain.gain.exponentialRampToValueAtTime(0.0001, end);

  osc.start(now);
  osc.stop(end + 0.02);
  // The sound is heard after the output's own latency.
  const latency = (ctx.baseLatency ?? 0) + ((ctx as AudioContext & { outputLatency?: number }).outputLatency ?? 0);
  onStart?.(performance.now() + latency * 1000);

  await new Promise<void>((resolve) => {
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
      resolve();
    };
  });
  return true;
}
