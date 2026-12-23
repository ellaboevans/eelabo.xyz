/**
 * Development only: ?slowmo=10 makes the lab's motion (camera, marker, letter
 * flips, flag, bead) run ten times slower, so it can be checked frame by frame.
 * Production builds always use real time.
 */
let scale: number | null = null;

export function timeScale(): number {
  if (process.env.NODE_ENV !== "development" || typeof window === "undefined") return 1;
  if (scale === null) {
    const value = Number(new URLSearchParams(window.location.search).get("slowmo"));
    scale = Number.isFinite(value) && value > 0 ? value : 1;
  }
  return scale;
}
