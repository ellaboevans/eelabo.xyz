"use client";

import { useEffect, useState } from "react";
import { create } from "zustand";
import { storage } from "../../_lib/view-mode";

/**
 * The 3D view's two side panes: the stations rail on the left (desktop) and the
 * station panel on the right (desktop and landscape tablets). Either can be
 * collapsed to give the 3D view more room: the rail to a strip of station
 * numbers, the panel to a spine with the station's name. The choice is kept in
 * this browser. Phones' bottom sheet has its own peek instead.
 */

const KEY = "lab:panes";

interface Panes {
  railCollapsed: boolean;
  panelCollapsed: boolean;
  setRailCollapsed: (collapsed: boolean) => void;
  setPanelCollapsed: (collapsed: boolean) => void;
}

function save(value: Pick<Panes, "railCollapsed" | "panelCollapsed">) {
  try {
    storage("local")?.setItem(KEY, JSON.stringify(value));
  } catch {
    // Private mode: the choice lasts for this visit.
  }
}

export const usePanes = create<Panes>()((set, get) => ({
  railCollapsed: false,
  panelCollapsed: false,
  setRailCollapsed: (railCollapsed) => {
    set({ railCollapsed });
    save({ railCollapsed, panelCollapsed: get().panelCollapsed });
  },
  setPanelCollapsed: (panelCollapsed) => {
    set({ panelCollapsed });
    save({ railCollapsed: get().railCollapsed, panelCollapsed });
  },
}));

/** Loads the saved choice. Call once on mount (the server has no storage). */
export function loadPanes() {
  try {
    const raw = storage("local")?.getItem(KEY);
    if (!raw) return;
    const v = JSON.parse(raw) as Partial<Panes>;
    usePanes.setState({ railCollapsed: v.railCollapsed === true, panelCollapsed: v.panelCollapsed === true });
  } catch {
    // Unreadable: keep both open.
  }
}

/** How long a pane takes to slide; matches the 0.24s transition in globals.css. */
export const PANE_SLIDE_MS = 240;

/**
 * Where a pane is in its slide. Closing, its contents fade out first and stay laid
 * out at full width (clipped) while it narrows; only once it has stopped does it
 * show its collapsed form (the numbered strip, the spine). Opening, the collapsed
 * form goes at once and the contents fade in as it widens. So nothing changes
 * shape mid-slide.
 */
export type PanePhase = "open" | "closing" | "closed" | "opening";

export function usePanePhase(collapsed: boolean): PanePhase {
  const [phase, setPhase] = useState<PanePhase>(collapsed ? "closed" : "open");
  useEffect(() => {
    const target: PanePhase = collapsed ? "closed" : "open";
    const reduce = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    setPhase((now) => {
      if (now === target) return now;
      if (reduce) return target;
      return collapsed ? "closing" : "opening";
    });
    if (reduce) return;
    const timer = window.setTimeout(() => setPhase(target), PANE_SLIDE_MS);
    return () => window.clearTimeout(timer);
  }, [collapsed]);
  return phase;
}

/** True while a pane is narrow or narrowing. */
export const isShut = (phase: PanePhase) => phase === "closing" || phase === "closed";

/**
 * The button that shows or hides a pane, drawn as a window with that side
 * filled in while the pane is showing. Its name says what pressing it does.
 */
export function PaneToggle({
  side,
  collapsed,
  label,
  controls,
  onToggle,
}: {
  side: "left" | "right";
  collapsed: boolean;
  /** What the pane is, e.g. "stations": the button reads "Hide stations" or "Show stations". */
  label: string;
  controls: string;
  onToggle: () => void;
}) {
  const name = `${collapsed ? "Show" : "Hide"} ${label}`;
  const x = side === "left" ? 2.2 : 10.3;
  return (
    <button
      type="button"
      className="lab-icon-button lab-pane-toggle"
      aria-label={name}
      aria-controls={controls}
      data-tip={name}
      data-side={side}
      onClick={onToggle}
    >
      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
        <rect x="1.5" y="2.5" width="13" height="11" rx="2" fill="none" stroke="currentColor" strokeWidth="1.3" />
        <rect
          x={x}
          y="3.2"
          width="3.5"
          height="9.6"
          rx="0.8"
          fill="currentColor"
          opacity={collapsed ? 0 : 1}
          style={{ transition: "opacity 0.15s" }}
        />
        <line
          x1={side === "left" ? 6 : 10}
          x2={side === "left" ? 6 : 10}
          y1="2.5"
          y2="13.5"
          stroke="currentColor"
          strokeWidth="1.3"
        />
      </svg>
    </button>
  );
}
