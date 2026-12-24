"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Climber } from "@/lib/climber/engine";

const KEY = "climber";
const REDUCED = "(prefers-reduced-motion: reduce)";

function watchReducedMotion(notify: () => void) {
  const query = window.matchMedia(REDUCED);
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
}

/**
 * The home page's resident: a small figure that ropes its way between the
 * words (lib/climber/engine.ts). This is its on/off switch, and the one line of
 * the page that owns up to it.
 *
 * It moves unless the reader's device asks for reduced motion, or they've told
 * it to rest; then it sits still on a heading. The choice is remembered.
 */
export default function ThreadClimber() {
  const reduced = useSyncExternalStore(
    watchReducedMotion,
    () => window.matchMedia(REDUCED).matches,
    () => false,
  );
  const [choice, setChoice] = useState<"on" | "off" | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(KEY);
      if (saved === "on" || saved === "off") setChoice(saved);
    } catch {
      // Storage is blocked: the choice just won't be remembered.
    }
    setReady(true);
  }, []);

  const moving = choice ? choice === "on" : !reduced;

  useEffect(() => {
    if (!ready) return;
    const host = document.getElementById("content")?.parentElement;
    if (!host) return;
    const climber = new Climber(host, !moving);
    return () => climber.destroy();
  }, [ready, moving]);

  const toggle = () => {
    const next = moving ? "off" : "on";
    setChoice(next);
    try {
      localStorage.setItem(KEY, next);
    } catch {
      // As above.
    }
  };

  return (
    <p className="m-0 text-[13px] text-(--muted)">
      {moving ? "A small climber lives on this page." : "A small climber lives on this page. It’s resting."}{" "}
      <button type="button" className="u hit cursor-pointer text-(--muted)!" onClick={toggle}>
        {moving ? "Let it rest" : "Wake it up"}
      </button>
    </p>
  );
}
