import { create } from "zustand";
import type { Tier } from "./capability";
import { stations, type StationId } from "./stations";
import type { ViewMode, ViewSupport } from "./view-mode";

/**
 * The lab's shared state. The URL's ?at= is the source of truth for the station:
 * this store mirrors it so the canvas, the panel and the station bar agree, and
 * so a move can start the moment it's asked for rather than when the router
 * catches up (see use-station-nav.ts and StationUrlSync).
 *
 * No three.js here: the classic page loads this too.
 */

export type Mode = "classic" | "loading" | "3d";
export type PanelLayout = "rail" | "side" | "sheet";

/**
 * What started a move, which decides where focus goes on arrival:
 * - `ui`: the station bar, the skip link or another HTML control; focus moves to the panel heading.
 * - `history`: back, forward or an edited URL; focus moves to the panel heading.
 * - `canvas`: a key or pointer in the 3D view; focus stays in the view so the next key still works.
 * - `load`: the station the page opened at.
 * - `walk`: walking (or teleporting along the floor) into a bay in Walk, VR Preview or VR. The view
 *   is already there, so nothing moves; focus stays where it is and the URL is replaced, not pushed.
 */
export type ArrivalSource = "load" | "ui" | "history" | "canvas" | "walk";

/**
 * A closer view inside a station, such as walking up to one of the Horizon's
 * doorways. World coordinates. It belongs to its station: moving to another
 * station clears it.
 */
export interface CloseUp {
  station: StationId;
  position: [number, number, number];
  target: [number, number, number];
}

interface LabState {
  station: StationId;
  mode: Mode;
  tier: Tier;
  /** On sheet layouts, whether the sheet is pulled up past its peek height. Side panels are always open. */
  panelOpen: boolean;
  /** True while the camera is gliding between stations. */
  transitioning: boolean;
  /** Which layout the 3D view is using; Esc only closes a panel that is a sheet. */
  layout: PanelLayout | null;
  /** Bumped on every arrival, including arriving again at the same station. */
  arrival: { id: number; source: ArrivalSource };
  /** The arrival the camera has come to rest for: equal to arrival.id once it is there. */
  settled: number;
  /** The station a router navigation is on its way to, so the URL sync ignores the steps in between. */
  pendingUrl: StationId | null;
  /** Bumped when Esc asks the sheet to close, so it can put focus back where it came from. */
  escapeId: number;
  /** The camera's closer view within the current station, or null for the station's own view. */
  closeUp: CloseUp | null;
  /** How the 3D lab is being seen: the tour, walking, looking, VR Preview or VR. */
  viewMode: ViewMode;
  /** What this device supports, read once on mount. `vr` arrives later, once WebXR has answered. */
  support: (ViewSupport & { vr: boolean }) | null;
  /** In Walk, the mouse is locked to the view for mouse look. */
  pointerLocked: boolean;
  /** Device motion is steering the view (Look, or VR Preview after permission). */
  motionActive: boolean;
  /** A one-line message about the view mode, such as motion permission being refused. */
  viewNotice: string;

  setStation: (station: StationId, source: ArrivalSource) => void;
  setMode: (mode: Mode) => void;
  setTier: (tier: Tier) => void;
  setPanelOpen: (open: boolean) => void;
  setTransitioning: (transitioning: boolean) => void;
  setSettled: (arrivalId: number) => void;
  setLayout: (layout: PanelLayout | null) => void;
  setPendingUrl: (station: StationId | null) => void;
  requestEscape: () => void;
  setCloseUp: (closeUp: CloseUp | null) => void;
  setViewMode: (viewMode: ViewMode) => void;
  setSupport: (support: (ViewSupport & { vr: boolean }) | null) => void;
  setPointerLocked: (locked: boolean) => void;
  setMotionActive: (active: boolean) => void;
  setViewNotice: (notice: string) => void;
}

export const useLab = create<LabState>()((set) => ({
  station: "foyer",
  mode: "classic",
  tier: "medium",
  panelOpen: true,
  transitioning: false,
  layout: null,
  arrival: { id: 0, source: "load" },
  settled: -1,
  pendingUrl: null,
  escapeId: 0,
  closeUp: null,
  viewMode: "tour",
  support: null,
  pointerLocked: false,
  motionActive: false,
  viewNotice: "",

  setStation: (station, source) =>
    set((s) => ({
      station,
      arrival: { id: s.arrival.id + 1, source },
      closeUp: s.closeUp?.station === station ? s.closeUp : null,
    })),
  setMode: (mode) => set({ mode }),
  setTier: (tier) => set({ tier }),
  setPanelOpen: (panelOpen) => set({ panelOpen }),
  setTransitioning: (transitioning) => set({ transitioning }),
  setSettled: (settled) => set({ settled }),
  setLayout: (layout) => set({ layout }),
  setPendingUrl: (pendingUrl) => set({ pendingUrl }),
  requestEscape: () => set((s) => ({ escapeId: s.escapeId + 1 })),
  setCloseUp: (closeUp) => set({ closeUp }),
  // A close-up belongs to the tour's camera: other modes stand where the visitor walked.
  setViewMode: (viewMode) => set((s) => ({ viewMode, closeUp: viewMode === "tour" ? s.closeUp : null })),
  setSupport: (support) => set({ support }),
  setPointerLocked: (pointerLocked) => set({ pointerLocked }),
  setMotionActive: (motionActive) => set({ motionActive }),
  setViewNotice: (viewNotice) => set({ viewNotice }),
}));

export const stationIndex = (id: StationId) => stations.findIndex((s) => s.id === id);
export const stationAt = (index: number) => stations[Math.max(0, Math.min(stations.length - 1, index))];

/** A station id from a URL value, or null when it isn't one. */
export function parseStation(value: string | null): StationId | null {
  return stations.some((s) => s.id === value) ? (value as StationId) : null;
}

/** The current URL's search string with ?at= set (or removed for null), keeping any other parameters. */
export function searchWithStation(id: StationId | null): string {
  const params = new URLSearchParams(window.location.search);
  if (id) params.set("at", id);
  else params.delete("at");
  const query = params.toString();
  return query ? `?${query}` : "";
}
