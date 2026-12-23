import { Euler, MathUtils, Quaternion, Vector3 } from "three";

/**
 * Turning a phone or tablet to look around (Look, and VR Preview after
 * permission). Never on by default: it starts only from a visitor's choice, and
 * on iOS only after they grant motion access from a button.
 *
 * The device's orientation becomes a camera orientation the way three.js's old
 * DeviceOrientationControls did it: holding the device upright in front of you
 * looks at the horizon. `recenter()` makes the way the device faces now count as
 * straight ahead.
 */

type OrientationEventStatic = typeof DeviceOrientationEvent & { requestPermission?: () => Promise<"granted" | "denied"> };

export type MotionPermission = "granted" | "denied" | "unsupported";

/** Asks for motion access where the browser requires it (iOS). Must be called from a click or tap. */
export async function requestMotion(): Promise<MotionPermission> {
  if (typeof window === "undefined" || !("DeviceOrientationEvent" in window)) return "unsupported";
  const Orientation = window.DeviceOrientationEvent as OrientationEventStatic;
  if (typeof Orientation.requestPermission !== "function") return "granted";
  try {
    return (await Orientation.requestPermission()) === "granted" ? "granted" : "denied";
  } catch {
    return "denied";
  }
}

const zee = new Vector3(0, 0, 1);
const euler = new Euler();
const screenTurn = new Quaternion();
/** -90° about x: the device's frame (screen up, looking down at it) to the camera's (looking ahead). */
const toCamera = new Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5));
const yawOnly = new Euler(0, 0, 0, "YXZ");

/** The device's latest orientation as a camera orientation, before recentring. */
const raw = new Quaternion();
/** The turn about y that recentring removes. */
let yawOffset = 0;
let has = false;
let listeners = 0;

function onOrientation(e: DeviceOrientationEvent) {
  if (e.alpha === null || e.beta === null || e.gamma === null) return;
  const angle = (screen.orientation?.angle ?? (window as { orientation?: number }).orientation ?? 0) as number;
  euler.set(MathUtils.degToRad(e.beta), MathUtils.degToRad(e.alpha), -MathUtils.degToRad(e.gamma), "YXZ");
  raw.setFromEuler(euler).multiply(toCamera).multiply(screenTurn.setFromAxisAngle(zee, -MathUtils.degToRad(angle)));
  if (!has) {
    has = true;
    recenter();
  }
  subscribers.forEach((fn) => fn());
}

const subscribers = new Set<() => void>();

/**
 * Starts listening, once motion is allowed. `onSilent` runs if no reading
 * arrives within `timeoutMs`: the device has no sensor, or the browser withheld
 * it. Returns a function that stops.
 */
export function startMotion(onSilent: () => void, timeoutMs = 1500): () => void {
  if (listeners++ === 0) {
    has = false;
    window.addEventListener("deviceorientation", onOrientation);
  }
  const timer = window.setTimeout(() => {
    if (!has) onSilent();
  }, timeoutMs);
  return () => {
    window.clearTimeout(timer);
    if (--listeners === 0) {
      window.removeEventListener("deviceorientation", onOrientation);
      has = false;
    }
  };
}

/** Runs `fn` on every reading while motion is on (the camera rigs redraw). Returns an unsubscribe. */
export function subscribeMotion(fn: () => void): () => void {
  subscribers.add(fn);
  return () => {
    subscribers.delete(fn);
  };
}

/** Whether a reading has arrived since motion started. */
export const hasMotion = () => has;

/** Makes the direction the device faces now count as straight ahead. */
export function recenter() {
  yawOnly.setFromQuaternion(raw, "YXZ");
  yawOffset = yawOnly.y;
  subscribers.forEach((fn) => fn());
}

const unturn = new Quaternion();
const yAxis = new Vector3(0, 1, 0);

/**
 * The device's orientation, recentred, turned so that straight ahead is `yaw`
 * (a camera's turn about y), written into `out`.
 */
export function motionQuaternion(yaw: number, out: Quaternion): Quaternion {
  unturn.setFromAxisAngle(yAxis, yaw - yawOffset);
  return out.copy(unturn).multiply(raw);
}
