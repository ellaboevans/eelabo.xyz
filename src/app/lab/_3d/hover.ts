import { create } from "zustand";

/**
 * Which bay the mouse is over, and where, for the DOM tooltip. Position changes
 * on every mouse move, so the tooltip reads it with a subscription and moves
 * itself, rather than re-rendering React each time.
 */
interface HoverState {
  index: number | null;
  /** What's under the pointer, when it's more specific than the station (e.g. "Play pàpá"). */
  label: string | null;
  x: number;
  y: number;
  /** `pointer`: below and to the right of the pointer. `above`: centred above a point, such as a lifted block. */
  place: "pointer" | "above";
  show: (index: number, x: number, y: number, label?: string, place?: "pointer" | "above") => void;
  hide: (index?: number) => void;
}

export const useHover = create<HoverState>()((set, get) => ({
  index: null,
  label: null,
  x: 0,
  y: 0,
  place: "pointer",
  // Events from VR controllers and the VR Preview's gaze have no screen position: no tooltip for them.
  show: (index, x, y, label, place = "pointer") => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    set({ index, x, y, label: label ?? null, place });
  },
  hide: (index) => {
    if (index === undefined || get().index === index) set({ index: null });
  },
}));
