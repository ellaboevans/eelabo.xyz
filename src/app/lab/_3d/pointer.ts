/**
 * Pointer events reach the model's handlers from two systems: React Three
 * Fiber's own (mouse and touch on the canvas) and @pmndrs/pointer-events (VR
 * controllers and hands, and the VR Preview's gaze). Their event objects mostly
 * agree, but pmndrs throws if `delta` is read. Handlers use these helpers.
 */

/** A pointer that moved further than this between press and release was dragging or swiping, not clicking. */
export const CLICK_SLOP_PX = 8;

/**
 * Whether a click was really the end of a drag. Events without a screen-space
 * distance (controllers, hands, gaze) are always clicks.
 */
export function wasDrag(event: object): boolean {
  try {
    const delta = (event as { delta?: unknown }).delta;
    return typeof delta === "number" && delta > CLICK_SLOP_PX;
  } catch {
    return false;
  }
}
