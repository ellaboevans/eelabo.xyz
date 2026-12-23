"use client";

import type { MouseEvent } from "react";
import { stations, type StationId } from "../../_lib/stations";

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * All eight stations, in order along the ink line. Each is a real link to
 * /lab?at=<id>, so it can be opened in a new tab or copied; a plain click moves
 * in place instead.
 *
 * `rail` (desktop): a labelled column with the ink line drawn down its side.
 * `row`: eight numbered stops in a row, for side panels and sheets; the titles
 * are in each link's name for screen readers, and in the panel heading.
 */
export function StationBar({
  variant,
  current,
  onGo,
}: {
  variant: "rail" | "row";
  current: number;
  onGo: (id: StationId) => void;
}) {
  const onClick = (id: StationId) => (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // new tab, new window…
    e.preventDefault();
    onGo(id);
  };

  return (
    <nav aria-label="Lab stations" className={variant === "rail" ? "lab-rail" : "lab-stops"}>
      <ol>
        {stations.map((s, i) => (
          <li key={s.id}>
            <a href={`?at=${s.id}`} aria-current={i === current ? "step" : undefined} onClick={onClick(s.id)}>
              <span className="lab-stop-num">{pad(s.order)}</span>
              {variant === "rail" ? (
                <span className="lab-stop-title">{s.title}</span>
              ) : (
                <span className="sr-only"> {s.title}</span>
              )}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
