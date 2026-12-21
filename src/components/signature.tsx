"use client";

import { useState } from "react";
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

/**
 * "Evans Elabo", written stroke by stroke like a pen signing. When it's done, a
 * small Ghana flag unfurls beside it. Clicking the name writes it again.
 */
export default function Signature({ className }: { className?: string }) {
  const [round, setRound] = useState(0);

  return (
    <span
      key={round}
      className={`signature-wrap ${className ?? ""}`}
      style={{ ["--signed" as string]: `${DONE.toFixed(3)}s` }}
      onClick={() => setRound((n) => n + 1)}
      title="Sign again"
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
