/**
 * Effects drawn in HTML over the 3D view, driven every frame by the camera rigs
 * without re-rendering React: they write CSS custom properties straight onto
 * elements that <ImmersiveOverlay> registers here.
 *
 * - The comfort vignette: the edges of the view fade to paper while moving or turning.
 * - The blink: a quick fade through paper that hides a teleport.
 * - The gaze reticle's countdown, in VR Preview.
 */

interface FxElements {
  vignette: HTMLElement | null;
  blink: HTMLElement | null;
  reticle: HTMLElement | null;
}

const els: FxElements = { vignette: null, blink: null, reticle: null };

export function registerFx(next: Partial<FxElements>) {
  Object.assign(els, next);
}

let vignetteNow = -1;

/** 0 (no vignette) to 1 (the narrowest view). Writes only when it changes. */
export function setVignette(amount: number) {
  const v = Math.round(Math.max(0, Math.min(1, amount)) * 100) / 100;
  if (v === vignetteNow || !els.vignette) return;
  vignetteNow = v;
  els.vignette.style.setProperty("--amount", String(v));
}

/** The blink's two halves, in ms: quick out, a little slower in. */
const BLINK_OUT = 110;
const BLINK_IN = 170;
let blinking: number | null = null;

/**
 * Hides a jump in position behind a quick fade to paper. With Reduce Motion, or
 * when the overlay isn't there, the jump happens at once.
 */
export function blink(jump: () => void, reduceMotion: boolean) {
  const el = els.blink;
  if (reduceMotion || !el) {
    jump();
    return;
  }
  if (blinking !== null) window.clearTimeout(blinking);
  el.style.transitionDuration = `${BLINK_OUT}ms`;
  el.style.opacity = "1";
  blinking = window.setTimeout(() => {
    jump();
    el.style.transitionDuration = `${BLINK_IN}ms`;
    el.style.opacity = "0";
    blinking = null;
  }, BLINK_OUT);
}

let reticleNow = "";

/**
 * The reticle: `progress` from 0 to 1 fills its ring as the dwell counts down;
 * `on` says it is over something that can be selected.
 */
export function setReticle(progress: number, on: boolean) {
  const el = els.reticle;
  if (!el) return;
  const key = `${on ? 1 : 0}:${Math.round(progress * 100)}`;
  if (key === reticleNow) return;
  reticleNow = key;
  el.style.setProperty("--progress", String(Math.max(0, Math.min(1, progress))));
  el.dataset.on = on ? "true" : "false";
}

/** When the pointer lock was last released, so the Esc that released it doesn't also close the 3D view. */
export let pointerLockReleasedAt = 0;
export function notePointerLockReleased() {
  pointerLockReleasedAt = performance.now();
}
