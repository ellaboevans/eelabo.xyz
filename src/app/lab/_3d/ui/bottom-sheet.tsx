"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { useLab } from "../../_lib/store";

type Snap = "peek" | "half" | "full";
const ORDER: Snap[] = ["peek", "half", "full"];
const LABEL: Record<Snap, string> = { peek: "peek", half: "half height", full: "full height" };

/** Movement before a press on the header counts as a drag rather than a tap. */
const DRAG_SLOP_PX = 6;
/** A release faster than this (px per ms) carries on to the next height in that direction. */
const FLICK_SPEED = 0.5;
/** Space kept clear above the sheet at full height, so the top bar stays reachable. */
const TOP_CLEARANCE = 8;

/**
 * A bottom sheet with three heights. At peek it shows the station bar and the
 * station's heading; at half and full the station's tools too. Drag the header,
 * or use the two buttons beside the heading, to change height.
 *
 * Its open state is the store's `panelOpen` (true above peek), so Esc, handled
 * by the 3D dialog, can close it; focus then goes back to where it was when
 * the sheet opened.
 */
export function BottomSheet({
  bar,
  heading,
  children,
  topOffset,
  onPeekHeight,
  bodyRef,
}: {
  bar: ReactNode;
  heading: ReactNode;
  children: ReactNode;
  /** Height of the top bar, which the sheet never covers. */
  topOffset: number;
  /** Reports the peek height, so the 3D view can frame the bay above it. */
  onPeekHeight: (px: number) => void;
  bodyRef?: (el: HTMLDivElement | null) => void;
}) {
  const panelOpen = useLab((s) => s.panelOpen);
  const setPanelOpen = useLab((s) => s.setPanelOpen);
  const escapeId = useLab((s) => s.escapeId);

  const [snap, setSnap] = useState<Snap>(panelOpen ? "half" : "peek");
  const [peek, setPeek] = useState(160);
  const [viewport, setViewport] = useState(() => window.innerHeight);
  const sheet = useRef<HTMLDivElement>(null);
  const header = useRef<HTMLDivElement>(null);
  const less = useRef<HTMLButtonElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const body = useRef<HTMLDivElement | null>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const lastOpen = useRef<Snap>("half");

  const full = Math.max(peek, viewport - topOffset - TOP_CLEARANCE);
  const heights: Record<Snap, number> = {
    peek,
    half: Math.min(full, Math.max(peek + 120, Math.round((viewport - topOffset) * 0.5))),
    full,
  };

  // Measure the header (the peek) and follow the viewport.
  useLayoutEffect(() => {
    const el = header.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setPeek(Math.ceil(el.getBoundingClientRect().height)));
    ro.observe(el);
    const onResize = () => setViewport(window.innerHeight);
    window.addEventListener("resize", onResize);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", onResize);
    };
  }, []);

  useEffect(() => onPeekHeight(peek), [peek, onPeekHeight]);

  const place = useCallback(
    (height: number, animate: boolean) => {
      const el = sheet.current;
      if (!el) return;
      el.dataset.dragging = animate ? "" : "true";
      el.style.transform = `translateY(${full - height}px)`;
    },
    [full],
  );

  useLayoutEffect(() => place(heights[snap], true));

  const snapRef = useRef(snap);
  snapRef.current = snap;
  const changeSnap = useCallback(
    (next: Snap) => {
      if (snapRef.current === "peek" && next !== "peek") {
        // Remember where focus was, to return it when Esc closes the sheet.
        returnFocus.current = document.activeElement as HTMLElement | null;
      }
      if (next !== "peek") lastOpen.current = next;
      setSnap(next);
      setPanelOpen(next !== "peek");
    },
    [setPanelOpen],
  );

  // Something else closed or opened the panel through the store.
  useEffect(() => {
    if (!panelOpen && snap !== "peek") setSnap("peek");
    if (panelOpen && snap === "peek") changeSnap(lastOpen.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panelOpen]);

  // Esc: close to peek and put focus back where it came from.
  useEffect(() => {
    if (escapeId === 0) return;
    const target = returnFocus.current;
    returnFocus.current = null;
    requestAnimationFrame(() => {
      if (target && target.isConnected && !body.current?.contains(target)) target.focus({ preventScroll: true });
      else more.current?.focus({ preventScroll: true });
    });
  }, [escapeId]);

  // Focus never stays inside the body once it's hidden behind the peek.
  useEffect(() => {
    if (snap === "peek" && body.current?.contains(document.activeElement)) more.current?.focus({ preventScroll: true });
  }, [snap]);

  const step = (dir: 1 | -1) => {
    const next = ORDER[ORDER.indexOf(snap) + dir];
    if (next) changeSnap(next);
  };

  // Dragging the header.
  const drag = useRef<{ id: number; y0: number; h0: number; moved: boolean; t: number; y: number; v: number } | null>(
    null,
  );
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    drag.current = { id: e.pointerId, y0: e.clientY, h0: heights[snap], moved: false, t: e.timeStamp, y: e.clientY, v: 0 };
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dy = e.clientY - d.y0;
    if (!d.moved) {
      if (Math.abs(dy) < DRAG_SLOP_PX) return;
      d.moved = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    const dt = Math.max(e.timeStamp - d.t, 1);
    d.v = (e.clientY - d.y) / dt;
    d.t = e.timeStamp;
    d.y = e.clientY;
    place(Math.min(full, Math.max(peek, d.h0 - dy)), false);
  };
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.id !== e.pointerId || !d.moved) return;
    const height = Math.min(full, Math.max(peek, d.h0 - (e.clientY - d.y0)));
    let next: Snap;
    if (Math.abs(d.v) > FLICK_SPEED) {
      const i = ORDER.indexOf(snap);
      const dir = d.v < 0 ? 1 : -1;
      // From where the drag ended, carry on to the next height in that direction.
      const from = ORDER.reduce((best, s) => (Math.abs(heights[s] - height) < Math.abs(heights[best] - height) ? s : best));
      next = ORDER[Math.max(0, Math.min(2, ORDER.indexOf(from) + dir))] ?? ORDER[i];
    } else {
      next = ORDER.reduce((best, s) => (Math.abs(heights[s] - height) < Math.abs(heights[best] - height) ? s : best));
    }
    if (next === snap) place(heights[snap], true);
    changeSnap(next);
  };
  const onPointerCancel = () => {
    drag.current = null;
    place(heights[snap], true);
  };

  const atMin = snap === "peek";
  const atMax = snap === "full";

  return (
    <div ref={sheet} className="lab-sheet" style={{ height: full }}>
      <div
        ref={header}
        className="lab-sheet-header"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
      >
        <div className="lab-sheet-grabber" aria-hidden="true" />
        {bar}
        <div className="flex items-start justify-between gap-3">
          {heading}
          <div className="flex gap-1 shrink-0 pt-0.5">
            <button
              ref={less}
              type="button"
              className="lab-icon-button"
              aria-label="Show less of the panel"
              aria-disabled={atMin}
              aria-describedby="lab-sheet-size"
              onClick={() => !atMin && step(-1)}
            >
              <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <button
              ref={more}
              type="button"
              className="lab-icon-button"
              aria-label="Show more of the panel"
              aria-disabled={atMax}
              aria-describedby="lab-sheet-size"
              onClick={() => !atMax && step(1)}
            >
              <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                <path d="M4 10l4-4 4 4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <span id="lab-sheet-size" className="sr-only">
              Panel at {LABEL[snap]}
            </span>
          </div>
        </div>
      </div>
      <div
        ref={(el) => {
          body.current = el;
          bodyRef?.(el);
        }}
        className="lab-sheet-body"
        style={{ height: Math.max(0, heights[snap] - peek) }}
        inert={atMin}
      >
        {children}
      </div>
    </div>
  );
}
