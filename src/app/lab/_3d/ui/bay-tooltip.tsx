"use client";

import { useEffect, useRef } from "react";
import { stations } from "../../_lib/stations";
import { useLab } from "../../_lib/store";
import { useHover } from "../hover";

const pad = (n: number) => String(n).padStart(2, "0");
const OFFSET = { x: 14, y: 18 };

function position(el: HTMLElement, x: number, y: number, place: "pointer" | "above") {
  const w = el.offsetWidth || 140;
  const h = el.offsetHeight || 28;
  const wantLeft = place === "above" ? x - w / 2 : x + OFFSET.x;
  const wantTop = place === "above" ? y - h - 10 : y + OFFSET.y;
  const left = Math.max(8, Math.min(wantLeft, window.innerWidth - w - 8));
  const top = Math.max(8, Math.min(wantTop, window.innerHeight - h - 8));
  el.style.transform = `translate(${left}px, ${top}px)`;
}

/**
 * The name of the station under the mouse, following the pointer. A mouse-only
 * extra: the same names are in the station bar, so it is hidden from screen
 * readers. It hides while the camera moves, since the bay under a still pointer
 * changes without a pointer event.
 */
export function BayTooltip() {
  const index = useHover((s) => s.index);
  const label = useHover((s) => s.label);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(
    () =>
      useHover.subscribe((s) => {
        if (ref.current && s.index !== null) position(ref.current, s.x, s.y, s.place);
      }),
    [],
  );
  useEffect(
    () =>
      useLab.subscribe((s, prev) => {
        if (s.transitioning && !prev.transitioning) useHover.getState().hide();
      }),
    [],
  );
  useEffect(() => {
    if (ref.current && index !== null) {
      const { x, y, place } = useHover.getState();
      position(ref.current, x, y, place);
    }
  }, [index, label]);

  if (index === null) return null;
  const station = stations[index];
  return (
    <div ref={ref} className="lab-tooltip" aria-hidden="true">
      {label ?? (
        <>
          <span className="font-mono text-(--muted)">{pad(station.order)}</span> {station.title}
        </>
      )}
    </div>
  );
}
