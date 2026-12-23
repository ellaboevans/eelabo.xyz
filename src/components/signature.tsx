"use client";

import { useEffect, useState } from "react";
import { SIGNATURE_STROKES, SIGNATURE_VIEWBOX } from "@/lib/signature-strokes";

const PEN_TIME = 2.6; // seconds the pen spends writing the whole name
const PEN_LIFT = 0.07; // pause between strokes, as the pen lifts and moves
const START = 0.25;

const totalLength = SIGNATURE_STROKES.reduce((n, s) => n + s.length, 0);

// When each stroke starts and how long it takes, at an even pen speed.
const timings = SIGNATURE_STROKES.reduce<{ at: number; list: { delay: number; duration: number }[] }>(
  (acc, stroke) => {
    const duration = (PEN_TIME * stroke.length) / totalLength;
    acc.list.push({ delay: acc.at, duration });
    acc.at += duration + PEN_LIFT;
    return acc;
  },
  { at: START, list: [] },
);
const DONE = timings.at - PEN_LIFT; // the moment the last stroke ends

/** Whether the name has already been written in this visit: then it shows signed. */
let signed = false;

/**
 * "Evans Elabo", written stroke by stroke like a pen signing. When it's done, a
 * small Ghana flag unfurls beside it.
 *
 * It writes itself the first time it appears in a visit, on whichever page;
 * moving to another page shows it already signed, so the header doesn't replay.
 * With `replay`, clicking the name writes it again (the home page).
 */
export default function Signature({ className, replay = false }: { className?: string; replay?: boolean }) {
  const [round, setRound] = useState(0);
  const [still, setStill] = useState(() => signed);
  useEffect(() => {
    signed = true;
  }, []);
  // Once written and the flag has waved, settle into the drawn state, the same
  // one other pages show (a finished dash animation draws a touch fainter).
  useEffect(() => {
    if (still) return;
    const timer = window.setTimeout(() => setStill(true), (DONE + 3.3) * 1000);
    return () => window.clearTimeout(timer);
  }, [still, round]);

  return (
    <span
      key={round}
      className={`signature-wrap ${still ? "signature-still" : ""} ${replay ? "signature-replay" : ""} ${className ?? ""}`}
      style={{ ["--signed" as string]: `${DONE.toFixed(3)}s` }}
      onClick={
        replay
          ? () => {
              setStill(false);
              setRound((n) => n + 1);
            }
          : undefined
      }
      title={replay ? "Sign again" : undefined}
    >
      <svg className="signature" viewBox={SIGNATURE_VIEWBOX} role="img" aria-label="Evans Elabo">
        {SIGNATURE_STROKES.map((stroke, i) => (
          <path
            key={i}
            d={stroke.d}
            pathLength={1}
            style={{
              animationDelay: `${timings.list[i].delay.toFixed(3)}s`,
              animationDuration: `${timings.list[i].duration.toFixed(3)}s`,
            }}
          />
        ))}
      </svg>
      <svg className="signature-flag" viewBox="0 0 18 12" aria-hidden="true">
        <rect width="18" height="4" fill="#CE1126" />
        <rect y="4" width="18" height="4" fill="#FCD116" />
        <rect y="8" width="18" height="4" fill="#006B3F" />
        <path
          fill="#000"
          d="M9 4.25l.47 1.45h1.52l-1.23.9.47 1.45L9 7.15l-1.23.9.47-1.45-1.23-.9h1.52z"
        />
      </svg>
    </span>
  );
}
