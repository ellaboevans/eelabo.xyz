import { create } from "zustand";
import type { DeviceClass } from "./capability";

/**
 * The ways into the 3D lab, beside the classic page:
 *
 * - `tour`: the camera glides between stations (the default, and the safe fallback).
 * - `walk`: first person at eye height. Keys and drag on desktop, tap the floor on touch.
 * - `look`: turn a phone or tablet to look around from the station's viewpoint.
 * - `preview`: VR on any screen: eye height, a gaze reticle, dwell to select.
 * - `vr`: a real immersive-vr session, through @react-three/xr.
 *
 * No three.js here: the classic page and the shell load this too.
 */
export type ViewMode = "tour" | "walk" | "look" | "preview" | "vr";

export const viewModes: ViewMode[] = ["tour", "walk", "look", "preview", "vr"];

export const viewModeLabel: Record<ViewMode, string> = {
  tour: "Tour",
  walk: "Walk",
  look: "Look",
  preview: "VR Preview",
  vr: "VR",
};

/** What the device can do. `vr` is filled in later, asynchronously (see useVRSupported in the 3D chunk). */
export interface ViewSupport {
  walk: boolean;
  look: boolean;
  preview: boolean;
  /** A touch screen (coarse pointer): tap to walk, comfort vignette on by default. */
  touch: boolean;
  /** iOS Safari: motion needs a permission prompt, asked from a button. */
  motionNeedsPermission: boolean;
}

type OrientationEventStatic = typeof DeviceOrientationEvent & { requestPermission?: () => Promise<"granted" | "denied"> };

export function detectViewSupport(device: DeviceClass): ViewSupport {
  const hasOrientation = typeof window !== "undefined" && "DeviceOrientationEvent" in window;
  const touch = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;
  const orientation = hasOrientation ? (window.DeviceOrientationEvent as OrientationEventStatic) : null;
  return {
    walk: true,
    // Desktop browsers define DeviceOrientationEvent but have no sensor behind it.
    look: hasOrientation && device !== "desktop",
    preview: true,
    touch,
    motionNeedsPermission: typeof orientation?.requestPermission === "function",
  };
}

/* ------------------------------------------------------------------------ */
/* Remembering the mode                                                      */
/* ------------------------------------------------------------------------ */

/** The last view chosen: "classic", a ViewMode, or the older "3d" (read as tour). */
export const VIEW_KEY = "lab:view";
/**
 * Set while a mode other than the tour is running, cleared when the page is
 * left normally. Still there at the next visit means the last session crashed.
 */
export const LIVE_KEY = "lab:view-live";

export function storage(kind: "local" | "session") {
  try {
    return kind === "local" ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
}

export function readStoredView(): "classic" | ViewMode | null {
  const value = storage("local")?.getItem(VIEW_KEY);
  if (value === "3d") return "tour";
  if (value === "classic" || viewModes.includes(value as ViewMode)) return value as "classic" | ViewMode;
  return null;
}

/**
 * The 3D mode to open in, from the last one used. Always the tour when the last
 * session crashed or fell back to classic. Look and VR are never resumed: Look
 * is never on by default, and VR needs the visitor to press Enter VR. With
 * Reduce Motion, Walk is offered but not resumed.
 */
export function startingMode(
  stored: "classic" | ViewMode | null,
  s: { crashed: boolean; failed: boolean; reduceMotion: boolean },
): ViewMode {
  if (s.crashed || s.failed) return "tour";
  if (stored === "walk") return s.reduceMotion ? "tour" : "walk";
  if (stored === "preview") return "preview";
  return "tour";
}

/* ------------------------------------------------------------------------ */
/* Comfort preferences                                                       */
/* ------------------------------------------------------------------------ */

export type DwellMs = 800 | 1200 | 2000;
export const dwellChoices: DwellMs[] = [800, 1200, 2000];

export interface Comfort {
  /** Darken the edges of the view while moving or turning. Null: the default, on for touch screens. */
  vignette: boolean | null;
  /** In Walk on desktop, a click on the view locks the pointer for mouse look (Esc releases it). */
  pointerLock: boolean;
  /** In VR Preview, looking at something for `dwellMs` selects it. */
  dwell: boolean;
  dwellMs: DwellMs;
  /** In VR, the left thumbstick moves smoothly. Off by default: teleporting is the comfortable way to move. */
  vrSmooth: boolean;
  /**
   * Buttons on the view to turn and to look up and down, in Walk and VR Preview: the way to look
   * around with a pointer without dragging (WCAG 2.5.7). Null: the default, on for touch screens.
   */
  lookButtons: boolean | null;
  /**
   * Exhibits that move on their own (the turning letters, the flag). Off, they rest, as they do
   * with Reduce Motion: the way to stop motion that would otherwise go on (WCAG 2.2.2).
   */
  exhibitMotion: boolean;
}

const COMFORT_KEY = "lab:comfort";
const defaults: Comfort = {
  vignette: null,
  pointerLock: true,
  dwell: true,
  dwellMs: 1200,
  vrSmooth: false,
  lookButtons: null,
  exhibitMotion: true,
};

function readComfort(): Comfort {
  try {
    const raw = storage("local")?.getItem(COMFORT_KEY);
    if (!raw) return defaults;
    const v = JSON.parse(raw) as Partial<Comfort>;
    return {
      vignette: typeof v.vignette === "boolean" ? v.vignette : null,
      pointerLock: typeof v.pointerLock === "boolean" ? v.pointerLock : defaults.pointerLock,
      dwell: typeof v.dwell === "boolean" ? v.dwell : defaults.dwell,
      dwellMs: dwellChoices.includes(v.dwellMs as DwellMs) ? (v.dwellMs as DwellMs) : defaults.dwellMs,
      vrSmooth: typeof v.vrSmooth === "boolean" ? v.vrSmooth : defaults.vrSmooth,
      lookButtons: typeof v.lookButtons === "boolean" ? v.lookButtons : null,
      exhibitMotion: typeof v.exhibitMotion === "boolean" ? v.exhibitMotion : defaults.exhibitMotion,
    };
  } catch {
    return defaults;
  }
}

interface ComfortState extends Comfort {
  set: (value: Partial<Comfort>) => void;
}

/** Comfort settings, kept in localStorage. Read them only after mount (the server has no storage). */
export const useComfort = create<ComfortState>()((set) => ({
  ...defaults,
  set: (value) =>
    set((s) => {
      const next = { ...s, ...value };
      const { set: _, ...plain } = next;
      void _;
      try {
        storage("local")?.setItem(COMFORT_KEY, JSON.stringify(plain));
      } catch {
        // Private mode: the setting lasts for this visit.
      }
      return next;
    }),
}));

/** Loads the saved comfort settings into the store. Call once on mount. */
export function loadComfort() {
  useComfort.setState(readComfort());
}

/** Whether the look buttons show, resolving the default (on for touch screens). */
export const lookButtonsOn = (c: Pick<Comfort, "lookButtons">, touch: boolean) => c.lookButtons ?? touch;

/** Whether the vignette is on, resolving the default (on for touch screens). */
export const vignetteOn = (c: Pick<Comfort, "vignette">, touch: boolean) => c.vignette ?? touch;
