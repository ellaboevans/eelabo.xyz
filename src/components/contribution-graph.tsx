"use client";

import { useCallback, useLayoutEffect, useRef, useState } from "react";
import type { ContributionCalendar } from "@/lib/github-contributions";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
// GitHub only prints Mon, Wed and Fri; the other rows stay unlabelled.
const SHOWN = new Set([1, 3, 5]);
const LEVELS = ["No contributions.", "Low contributions.", "Medium-low contributions.", "Medium-high contributions.", "High contributions."];

type Tip = { text: string; x: number; y: number; open: boolean; glide: boolean };

export default function ContributionGraph({ calendar }: { calendar: ContributionCalendar }) {
  const { weeks, months, total } = calendar;
  const rootRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<Tip | null>(null);
  const [shift, setShift] = useState(0);

  // Keyboard: one tab stop for the whole grid (the latest day); arrow keys move.
  const lastWeek = weeks.length - 1;
  const lastDay = weeks[lastWeek].reduce((last, day, i) => (day ? i : last), 0);
  const [active, setActive] = useState<[number, number]>([lastWeek, lastDay]);

  const show = useCallback((cell: HTMLElement) => {
    const root = rootRef.current;
    if (!root || !cell.dataset.label) return;
    const r = root.getBoundingClientRect();
    const c = cell.getBoundingClientRect();
    const text = cell.dataset.label;
    // Glide from day to day while it's showing; fade in where it is when it wasn't.
    setTip((prev) => ({ text, x: c.left - r.left + c.width / 2, y: c.top - r.top, open: true, glide: !!prev?.open }));
  }, []);
  const hide = useCallback(() => setTip((prev) => (prev ? { ...prev, open: false } : prev)), []);

  // Keep the tooltip inside the box; the arrow still points at the day.
  useLayoutEffect(() => {
    const root = rootRef.current;
    const el = tipRef.current;
    if (!tip || !root || !el) return;
    const half = el.offsetWidth / 2;
    const max = root.clientWidth - half;
    setShift(Math.min(Math.max(tip.x, half), Math.max(half, max)) - tip.x);
  }, [tip]);

  const cellFrom = (target: EventTarget | null) =>
    target instanceof HTMLElement ? target.closest<HTMLElement>("td[data-label]") : null;

  const move = (e: React.KeyboardEvent<HTMLTableElement>) => {
    const [w, d] = active;
    const steps: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    let next: [number, number] | null = null;
    if (steps[e.key]) {
      const [dw, dd] = steps[e.key];
      const nw = w + dw;
      const nd = d + dd;
      if (weeks[nw]?.[nd]) next = [nw, nd];
    } else if (e.key === "Home") {
      next = [0, weeks[0].findIndex(Boolean)];
    } else if (e.key === "End") {
      next = [lastWeek, lastDay];
    } else if (e.key === "Escape") {
      hide();
      return;
    }
    if (!next) return;
    e.preventDefault();
    setActive(next);
    const el = e.currentTarget.querySelector<HTMLElement>(`[data-pos="${next[0]}-${next[1]}"]`);
    el?.focus();
  };

  return (
    <div className="gh-cal" ref={rootRef}>
      <div className="gh-cal-scroll">
        <div className="gh-cal-inner">
          <table
            role="grid"
            aria-readonly="true"
            aria-label={`${total.toLocaleString("en-US")} contributions in the last year`}
            onPointerOver={(e) => {
              const cell = cellFrom(e.target);
              if (cell) show(cell);
            }}
            onPointerLeave={hide}
            onFocus={(e) => {
              const cell = cellFrom(e.target);
              if (cell) show(cell);
            }}
            onBlur={hide}
            onKeyDown={move}
          >
            <thead>
              <tr className="gh-cal-months">
                <td className="gh-cal-corner">
                  <span className="sr-only">Day of week</span>
                </td>
                {months.map((m, i) => (
                  <td key={`${m.name}-${i}`} colSpan={m.span} className="gh-cal-label">
                    <span className="sr-only">{m.name}</span>
                    {m.span >= 3 && <span aria-hidden="true">{m.short}</span>}
                  </td>
                ))}
              </tr>
            </thead>
            <tbody>
              {WEEKDAYS.map((weekday, d) => (
                <tr key={weekday}>
                  <td className="gh-cal-label gh-cal-day-label">
                    <span className="sr-only">{weekday}</span>
                    {SHOWN.has(d) && <span aria-hidden="true">{weekday.slice(0, 3)}</span>}
                  </td>
                  {weeks.map((week, w) => {
                    const day = week[d];
                    if (!day) return <td key={w} className="gh-cal-empty" />;
                    const isActive = active[0] === w && active[1] === d;
                    return (
                      <td
                        key={day.date}
                        role="gridcell"
                        tabIndex={isActive ? 0 : -1}
                        data-pos={`${w}-${d}`}
                        data-date={day.date}
                        data-level={day.level}
                        data-label={day.label}
                        aria-selected={false}
                        aria-describedby={`gh-cal-level-${day.level}`}
                        onFocus={() => setActive([w, d])}
                        className="gh-cal-day"
                      >
                        <span className="sr-only">{day.label}</span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="gh-cal-footer">
        <a
          className="u gh-cal-muted"
          href="https://docs.github.com/articles/why-are-my-contributions-not-showing-up-on-my-profile"
          target="_blank"
          rel="noopener noreferrer"
        >
          Learn how GitHub counts contributions
        </a>
        <div className="gh-cal-legend">
          <span aria-hidden="true">Less</span>
          {LEVELS.map((text, level) => (
            <span key={level} id={`gh-cal-level-${level}`} data-level={level} className="gh-cal-day">
              <span className="sr-only">{text}</span>
            </span>
          ))}
          <span aria-hidden="true">More</span>
        </div>
      </div>

      {/* Always in the page, so it can fade in and out rather than pop. */}
      <div
        ref={tipRef}
        className="gh-cal-tip"
        aria-hidden="true"
        data-open={tip?.open || undefined}
        data-glide={tip?.glide || undefined}
        style={{ left: (tip?.x ?? 0) + shift, top: tip?.y ?? 0, ["--arrow" as string]: `${-shift}px` }}
      >
        {tip?.text}
      </div>
    </div>
  );
}
