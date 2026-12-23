"use client";

/*
 * The footer's sign-off: a phrase from one of the researched varieties
 * (lib/constants/parting-phrases.ts), set as type you can touch, with its
 * English meaning underneath. Every so often it gives way to another one.
 *
 * Every glyph is a small body with its own spring back to where it was typeset.
 * The cursor leaves a wake through the line, letters shove each other aside,
 * any of them can be picked up and thrown, and "Drop the letters" turns gravity
 * on so the word falls into a heap, then sets itself again on request.
 *
 * Changing phrase: the old letters are tossed up and fade as they fall (about a
 * third of a second), then the new ones are set, already placed above the line
 * and invisible before the first paint, and drop into place one after another.
 * Nothing is ever drawn in the wrong place, so there's no flash between the two.
 *
 * It moves on by itself every few seconds, but not while you're pointing at it,
 * have dropped the letters, or have focus on its buttons; not while it's off
 * screen or the tab is hidden; and never once "Pause" is pressed (WCAG 2.2.2).
 * "Another phrase" moves on at once, and is announced politely to screen
 * readers. With reduced motion the phrase is typeset and still, never changes by
 * itself, and "Another phrase" swaps it straight away.
 *
 * Why no animation library: springs, gravity, collisions and dragging all act on
 * the same bodies in the same instant, so they need one integrator. Tween and
 * spring libraries animate values one at a time; here a fixed-step solver writes
 * transforms straight to the DOM, with no React renders per frame. The loop
 * sleeps when the letters are at rest, off screen, and when the tab is hidden.
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { inNewYearSeason, PARTING_PHRASES, SEASONAL_PHRASE } from "@/lib/constants/parting-phrases";

// Tuned by feel, in px and seconds.
const STEP = 1 / 120; // fixed physics step
const SPRING = 210; // pull back to the typeset position
const DAMPING = 11; // low enough to wobble, high enough to settle
const GRAVITY = 2600;
const BOUNCE = 0.32; // restitution against the floor, walls and each other
const FIELD = 0.95; // cursor field radius, in ems
const PUSH = 9000; // how hard the cursor's field pushes
const WAKE = 7; // how much of the cursor's own velocity it hands on
const GRAB = 900; // stiffness of the spring between a held letter and the pointer
const MAX_SPEED = 4200;
const LEAVE = 0.34; // how long the old phrase takes to clear
const FADE_IN = 0.18; // each new letter fades in as it starts to drop
const ROTATE_MS = 8000; // how long a phrase stays when nobody's playing with it
// Largest type: 132px, or 19% of the column. Matches .parting-stage's height in CSS.
const MAX_SIZE = 132;
const MAX_SIZE_OF_WIDTH = 0.19;

type Body = {
  el: HTMLSpanElement;
  hx: number; // home: where the ink centre sits when typeset
  hy: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  a: number; // angle, radians
  va: number;
  r: number; // collision radius between letters
  hw: number; // half the ink's width and height: what touches the floor and walls
  hh: number;
  wakeAt: number; // in "set" mode, when this letter starts heading home (stagger)
  appearAt: number; // when an entering letter becomes visible
  o: number; // opacity last written
};

type Mode = "set" | "dropped";
type Engine = { drop: () => void; set: () => void; leave: (done: () => void) => void };

/** "we’ll meet again" → "we’ll meet again."; "how are you?" keeps its own mark. */
const sentence = (meaning: string) => (/[.?!]$/.test(meaning) ? meaning : `${meaning}.`);

export default function PartingWords() {
  const rootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const lineRef = useRef<HTMLSpanElement>(null);
  const [reduced, setReduced] = useState(false);
  const [mode, setMode] = useState<Mode>("set");
  const [index, setIndex] = useState(0); // the server renders the first phrase
  const [swaps, setSwaps] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hover, setHover] = useState(false);
  const [focused, setFocused] = useState(false);
  const [onScreen, setOnScreen] = useState(false);
  const [tabHidden, setTabHidden] = useState(false);
  const [announce, setAnnounce] = useState("");

  // The physics lives outside React; this lets the buttons reach it.
  const engine = useRef<Engine | null>(null);
  // These outlive the engine, which is rebuilt for each phrase.
  const entered = useRef(false); // the first-view entrance has played
  const firstLook = useRef(true);
  const dropIn = useRef(false); // the next phrase to be set drops in
  const swapping = useRef(false);
  const bag = useRef<number[]>([]);
  const seasonChecked = useRef(false);

  const phrase = PARTING_PHRASES[index];
  const glyphs = Array.from(phrase.text.toLowerCase());

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener("change", update);
    const onVisibility = () => setTabHidden(document.hidden);
    document.addEventListener("visibilitychange", onVisibility);
    const io = new IntersectionObserver(([e]) => setOnScreen(e.isIntersecting), { rootMargin: "0px 0px -12% 0px" });
    if (rootRef.current) io.observe(rootRef.current);
    return () => {
      mq.removeEventListener("change", update);
      document.removeEventListener("visibilitychange", onVisibility);
      io.disconnect();
    };
  }, []);

  /** Random order: every phrase once before any repeats, never the same twice running. */
  const draw = useCallback(() => {
    if (!seasonChecked.current) {
      seasonChecked.current = true;
      if (inNewYearSeason() && index !== SEASONAL_PHRASE) return SEASONAL_PHRASE;
    }
    bag.current = bag.current.filter((i) => i !== index);
    if (!bag.current.length) {
      const rest = PARTING_PHRASES.map((_, i) => i).filter((i) => i !== index);
      for (let i = rest.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [rest[i], rest[j]] = [rest[j], rest[i]];
      }
      bag.current = rest;
    }
    return bag.current.shift()!;
  }, [index]);

  const next = useCallback(
    (byUser: boolean) => {
      if (swapping.current) return;
      const to = draw();
      const finish = () => {
        swapping.current = false;
        dropIn.current = !reduced;
        setIndex(to);
        setMode("set");
        setSwaps((n) => n + 1);
        if (byUser) {
          const p = PARTING_PHRASES[to];
          setAnnounce(`${p.text} — ${p.language} for “${sentence(p.meaning)}”`);
        }
      };
      if (reduced || !engine.current) return finish();
      swapping.current = true;
      engine.current.leave(finish);
    },
    [draw, reduced],
  );

  // Moving on by itself, when nobody's playing with it.
  const held = reduced || paused || hover || focused || !onScreen || tabHidden || mode === "dropped";
  useEffect(() => {
    if (held) return;
    const t = window.setTimeout(() => next(false), ROTATE_MS);
    return () => window.clearTimeout(t);
  }, [held, index, next]);

  // The physics, rebuilt for each phrase. A layout effect, so a new phrase's
  // letters are placed (and hidden) before the browser first paints them.
  useLayoutEffect(() => {
    const stage = stageRef.current;
    const line = lineRef.current;
    if (!stage || !line) return;

    // Reduced motion: typeset the word to fit and leave it alone.
    if (reduced) {
      const fit = () => fitType(stage, line);
      fit();
      const ro = new ResizeObserver(fit);
      ro.observe(stage);
      return () => ro.disconnect();
    }

    const glyphEls = Array.from(line.querySelectorAll<HTMLSpanElement>("[data-glyph]"));
    let bodies: Body[] = [];
    let pairMin: number[][] = []; // closest two letters may get: never closer than when typeset
    let em = 64;
    let width = 0;
    let height = 0;
    let current: Mode | "leaving" = "set";
    let leftAt = 0;
    let onLeft: (() => void) | null = null;
    let leaveTimer = 0;

    const pointer = { x: 0, y: 0, vx: 0, vy: 0, t: 0, inside: false, held: -1, downAt: 0, downX: 0, downY: 0, id: -1 };

    let raf = 0;
    let last = 0;
    let acc = 0;
    let now = 0; // simulation clock, seconds
    let calm = 0; // consecutive quiet steps
    let visible = false;

    const measure = () => {
      em = fitType(stage, line);
      width = stage.clientWidth;
      height = stage.clientHeight;
      const ctx = document.createElement("canvas").getContext("2d")!;
      const prev = bodies;
      bodies = glyphEls.map((el, i) => {
        const cs = getComputedStyle(el);
        ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
        const m = ctx.measureText(el.textContent ?? "");
        // Where the ink is inside the span's box, so letters turn about their own
        // centre of mass, and sit on the floor by their ink, not their line box.
        const boxH = el.offsetHeight;
        const baseline = (boxH - (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent)) / 2 + m.fontBoundingBoxAscent;
        const inkW = m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
        const inkH = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
        const cx = (m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2;
        const cy = baseline + (m.actualBoundingBoxDescent - m.actualBoundingBoxAscent) / 2;
        el.style.transformOrigin = `${cx}px ${cy}px`;
        const hx = el.offsetLeft + cx;
        const hy = el.offsetTop + cy;
        const r = Math.max(em * 0.17, ((inkW + inkH) / 4) * 0.92);
        const hw = inkW / 2;
        const hh = inkH / 2;
        const p = prev[i];
        // On a resize, keep each letter's offset from home so nothing jumps.
        return p
          ? { ...p, el, hx, hy, r, hw, hh, x: hx + (p.x - p.hx), y: hy + (p.y - p.hy) }
          : { el, hx, hy, r, hw, hh, x: hx, y: hy, vx: 0, vy: 0, a: 0, va: 0, wakeAt: 0, appearAt: -Infinity, o: 1 };
      });
      pairMin = bodies.map((a) => bodies.map((b) => Math.min(a.r + b.r, Math.hypot(a.hx - b.hx, a.hy - b.hy) * 0.97)));
      render();
    };

    const render = () => {
      for (const b of bodies) {
        b.el.style.transform = `translate3d(${(b.x - b.hx).toFixed(2)}px, ${(b.y - b.hy).toFixed(2)}px, 0) rotate(${b.a.toFixed(4)}rad)`;
        const o =
          current === "leaving"
            ? Math.max(0, 1 - (now - leftAt) / LEAVE)
            : Math.max(0, Math.min(1, (now - b.appearAt) / FADE_IN));
        if (o !== b.o) {
          b.el.style.opacity = o === 1 ? "" : o.toFixed(3);
          b.o = o;
        }
      }
    };

    const step = (dt: number) => {
      now += dt;
      const field = em * FIELD;
      const floor = Math.max(height, ...bodies.map((b) => b.hy + b.hh + 1));
      const ceiling = -height * 0.8;
      const leaving = current === "leaving";

      for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i];
        let ax = 0;
        let ay = 0;

        if (pointer.held === i) {
          // Held: a stiff spring to the pointer, so it trails your hand a little.
          ax = (pointer.x - b.x) * GRAB - b.vx * 2 * Math.sqrt(GRAB);
          ay = (pointer.y - b.y) * GRAB - b.vy * 2 * Math.sqrt(GRAB);
        } else if (current === "set" && now >= b.wakeAt) {
          ax = (b.hx - b.x) * SPRING - b.vx * DAMPING;
          ay = (b.hy - b.y) * SPRING - b.vy * DAMPING;
        } else if (current === "dropped" || leaving) {
          ay = GRAVITY;
          ax = -b.vx * 0.4; // a little air
        } else {
          continue; // waiting its turn to come home
        }

        // The cursor's field: a soft push away from it, plus a share of its velocity.
        if (pointer.inside && pointer.held !== i && !leaving) {
          const dx = b.x - pointer.x;
          const dy = b.y - pointer.y;
          const d = Math.hypot(dx, dy) || 1;
          if (d < field + b.r) {
            const f = 1 - Math.min(1, d / (field + b.r));
            const f2 = f * f;
            ax += (dx / d) * f2 * PUSH + pointer.vx * f2 * WAKE;
            ay += (dy / d) * f2 * PUSH + pointer.vy * f2 * WAKE;
          }
        }

        b.vx += ax * dt;
        b.vy += ay * dt;
        const speed = Math.hypot(b.vx, b.vy);
        if (speed > MAX_SPEED) {
          b.vx *= MAX_SPEED / speed;
          b.vy *= MAX_SPEED / speed;
        }
        b.x += b.vx * dt;
        b.y += b.vy * dt;

        // Rotation: leaning into the motion when on its spring; rolling or
        // tumbling freely once it's been dropped.
        if (current === "set" && pointer.held !== i) {
          const lean = Math.max(-0.6, Math.min(0.6, b.vx * 0.0011));
          b.va += ((lean - b.a) * 160 - b.va * 14) * dt;
        } else {
          b.va *= 1 - 0.6 * dt;
        }
        b.a += b.va * dt;
      }

      // A leaving phrase passes through everything: it's only fading away.
      if (leaving) return;

      // Letters push each other apart (a few passes, so a heap stays stacked).
      for (let pass = 0; pass < 3; pass++) {
        for (let i = 0; i < bodies.length; i++) {
          for (let j = i + 1; j < bodies.length; j++) {
            const a = bodies[i];
            const b = bodies[j];
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const d = Math.hypot(dx, dy) || 0.001;
            const min = pairMin[i][j];
            if (d >= min) continue;
            const nx = dx / d;
            const ny = dy / d;
            // A held letter is an immovable hand: the other one takes the whole push.
            const wa = pointer.held === i ? 0 : pointer.held === j ? 1 : 0.5;
            const wb = 1 - wa;
            const overlap = min - d;
            a.x -= nx * overlap * wa;
            a.y -= ny * overlap * wa;
            b.x += nx * overlap * wb;
            b.y += ny * overlap * wb;
            if (pass === 0) {
              const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
              if (vn < 0) {
                const jn = -(1 + BOUNCE) * vn;
                a.vx -= jn * nx * wa;
                a.vy -= jn * ny * wa;
                b.vx += jn * nx * wb;
                b.vy += jn * ny * wb;
                // A glancing knock sets them spinning.
                const vt = (b.vx - a.vx) * -ny + (b.vy - a.vy) * nx;
                a.va -= (vt / a.r) * 0.08 * wa * 2;
                b.va += (vt / b.r) * 0.08 * wb * 2;
              }
            }
          }
        }
      }

      // The stage's walls and floor (the top is open, well above the footer). Each
      // letter meets them with its ink box as turned, so a tall b lying on its side
      // rests on its side, not sunk into the floor.
      for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i];
        if (pointer.held === i) continue;
        const sin = Math.abs(Math.sin(b.a));
        const cos = Math.abs(Math.cos(b.a));
        const ex = b.hw * cos + b.hh * sin;
        const ey = b.hw * sin + b.hh * cos;
        if (b.y + ey > floor) {
          b.y = floor - ey;
          if (b.vy > 0) b.vy = b.vy < 90 ? 0 : -b.vy * BOUNCE;
          b.vx *= 1 - 6 * dt; // floor friction
          if (current === "dropped") {
            b.va += (b.vx / b.r - b.va) * Math.min(1, 18 * dt); // roll, don't skid
            // ...and topple onto the nearest flat side, like a piece of type would.
            const flat = Math.round(b.a / (Math.PI / 2)) * (Math.PI / 2);
            b.va += ((flat - b.a) * 90 - b.va * 6) * dt;
          }
        }
        if (b.y - ey < ceiling) {
          b.y = ceiling + ey;
          if (b.vy < 0) b.vy = -b.vy * BOUNCE;
        }
        if (b.x - ex < 0) {
          b.x = ex;
          if (b.vx < 0) b.vx = -b.vx * BOUNCE;
        } else if (b.x + ex > width) {
          b.x = width - ex;
          if (b.vx > 0) b.vx = -b.vx * BOUNCE;
        }
      }

      // The cursor's velocity fades when it stops moving.
      pointer.vx *= 1 - 10 * dt;
      pointer.vy *= 1 - 10 * dt;
    };

    // Total motion left, to know when everything is at rest and the loop can sleep.
    const restless = () => {
      if (pointer.held >= 0 || current === "leaving") return true;
      let e = 0;
      for (const b of bodies) {
        e += b.vx * b.vx + b.vy * b.vy + b.va * b.va * 400;
        if (current === "set") e += ((b.x - b.hx) ** 2 + (b.y - b.hy) ** 2 + b.a * b.a * 400) * 50;
        if (current === "set" && now < b.wakeAt + FADE_IN) return true;
      }
      return e > 4 * bodies.length;
    };

    const finishLeaving = () => {
      window.clearTimeout(leaveTimer);
      const done = onLeft;
      onLeft = null;
      done?.();
    };

    const frame = (t: number) => {
      raf = 0;
      const dt = last ? Math.min(0.05, (t - last) / 1000) : STEP;
      last = t;
      acc += dt;
      while (acc >= STEP) {
        step(STEP);
        acc -= STEP;
      }
      render();
      if (current === "leaving" && now - leftAt >= LEAVE) {
        finishLeaving();
        return; // React is about to set the next phrase, which rebuilds all of this
      }
      calm = restless() ? 0 : calm + 1;
      if (calm > 20 && !pointer.inside) {
        if (current === "set") {
          for (const b of bodies) Object.assign(b, { x: b.hx, y: b.hy, vx: 0, vy: 0, a: 0, va: 0 });
          render();
        }
        last = 0;
        return; // asleep until something disturbs it
      }
      raf = requestAnimationFrame(frame);
    };

    const wake = () => {
      calm = 0;
      if (!raf && visible && !document.hidden) raf = requestAnimationFrame(frame);
    };

    // Pointer: the field follows mouse and pen; any pointer can grab a letter.
    const local = (e: PointerEvent) => {
      const rect = stage.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "touch" && pointer.held < 0) return;
      const p = local(e);
      const t = e.timeStamp / 1000;
      const dt = Math.max(0.004, t - pointer.t);
      if (pointer.inside || pointer.held >= 0) {
        pointer.vx += ((p.x - pointer.x) / dt - pointer.vx) * 0.5;
        pointer.vy += ((p.y - pointer.y) / dt - pointer.vy) * 0.5;
      }
      pointer.x = p.x;
      pointer.y = p.y;
      pointer.t = t;
      pointer.inside = e.pointerType !== "touch";
      wake();
    };

    const onLeave = (e: PointerEvent) => {
      if (pointer.held >= 0 && e.pointerId === pointer.id) return;
      pointer.inside = false;
      wake();
    };

    const release = () => {
      if (pointer.id >= 0 && stage.hasPointerCapture(pointer.id)) stage.releasePointerCapture(pointer.id);
      pointer.held = -1;
      pointer.id = -1;
      delete stage.dataset.holding;
    };

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0 || current === "leaving") return;
      const target = (e.target as HTMLElement).closest<HTMLElement>("[data-glyph]");
      const p = local(e);
      // Pick the letter under the pointer, or the nearest one within reach.
      let pick = target ? glyphEls.indexOf(target as HTMLSpanElement) : -1;
      if (pick < 0) {
        let best = Infinity;
        bodies.forEach((b, i) => {
          const d = Math.hypot(b.x - p.x, b.y - p.y) - b.r;
          if (d < best && d < em * 0.15) {
            best = d;
            pick = i;
          }
        });
      }
      if (pick < 0) return;
      e.preventDefault();
      stage.setPointerCapture(e.pointerId);
      Object.assign(pointer, { held: pick, id: e.pointerId, x: p.x, y: p.y, vx: 0, vy: 0, t: e.timeStamp / 1000 });
      Object.assign(pointer, { downAt: e.timeStamp, downX: p.x, downY: p.y });
      stage.dataset.holding = "";
      wake();
    };

    const onUp = (e: PointerEvent) => {
      if (pointer.held < 0 || e.pointerId !== pointer.id) return;
      const b = bodies[pointer.held];
      const p = local(e);
      const tap = e.timeStamp - pointer.downAt < 220 && Math.hypot(p.x - pointer.downX, p.y - pointer.downY) < 6;
      if (tap) {
        // A tap flicks the letter into the air.
        b.vy = -em * (14 + Math.random() * 6);
        b.vx = (Math.random() - 0.5) * em * 6;
        b.va = (Math.random() - 0.5) * 30;
      } else {
        // A throw keeps the hand's velocity, and a spin from the sideways part of it.
        b.vx = pointer.vx;
        b.vy = pointer.vy;
        b.va += pointer.vx * 0.004;
      }
      release();
      if (e.pointerType === "touch") pointer.inside = false;
      wake();
    };

    const drop = () => {
      if (current === "leaving") return;
      current = "dropped";
      // Knock the word upward first so it tumbles, rather than just slumping.
      bodies.forEach((b) => {
        b.vy -= em * (6 + Math.random() * 7);
        b.vx += (Math.random() - 0.5) * em * 9;
        b.va += (Math.random() - 0.5) * 24;
      });
      wake();
    };

    const set = () => {
      if (current === "leaving") return;
      current = "set";
      // Letters return one after another, left to right, like type being set.
      bodies.forEach((b, i) => (b.wakeAt = now + i * 0.055));
      wake();
    };

    // Out with this phrase: tossed up, spinning, fading as gravity takes it.
    const leave = (done: () => void) => {
      release();
      current = "leaving";
      leftAt = now;
      onLeft = done;
      bodies.forEach((b) => {
        b.vy = Math.min(b.vy, 0) - em * (3 + Math.random() * 4);
        b.vx += (Math.random() - 0.5) * em * 5;
        b.va += (Math.random() - 0.5) * 14;
      });
      // With nothing animating (off screen, a hidden tab), don't wait for frames;
      // and never wait for ever, whatever happens to them.
      if (!visible || document.hidden) return finishLeaving();
      leaveTimer = window.setTimeout(finishLeaving, LEAVE * 1000 + 400);
      wake();
    };

    engine.current = { drop, set, leave };

    // In with a phrase: each letter waits, unseen, above its place, then fades in
    // as its spring pulls it down into the line, one after another.
    const entrance = () => {
      bodies.forEach((b, i) => {
        b.y = b.hy - em * (1.6 + Math.random() * 0.8);
        b.x = b.hx + (Math.random() - 0.5) * em * 0.4;
        b.a = (Math.random() - 0.5) * 0.8;
        b.vx = b.vy = b.va = 0;
        b.wakeAt = b.appearAt = now + 0.05 + i * 0.045;
      });
      render();
    };

    // The first time the footer scrolls into view, the letters fall into the line.
    // (Not if it's already on screen when the page loads: then the word is simply there.)
    const io = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        if (visible && !entered.current) {
          entered.current = true;
          if (!firstLook.current) entrance();
        }
        firstLook.current = false;
        if (visible) wake();
      },
      { rootMargin: "0px 0px -12% 0px" },
    );

    const onVisibility = () => (document.hidden ? (cancelAnimationFrame(raf), (raf = 0), (last = 0)) : wake());

    const ro = new ResizeObserver(() => {
      measure();
      wake();
    });

    measure();
    if (dropIn.current) {
      dropIn.current = false;
      entered.current = true;
      entrance();
    }
    document.fonts?.ready.then(() => {
      measure();
      wake();
    });
    ro.observe(stage);
    io.observe(stage);
    stage.addEventListener("pointermove", onMove);
    stage.addEventListener("pointerleave", onLeave);
    stage.addEventListener("pointerdown", onDown);
    stage.addEventListener("pointerup", onUp);
    stage.addEventListener("pointercancel", onUp);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(leaveTimer);
      ro.disconnect();
      io.disconnect();
      stage.removeEventListener("pointermove", onMove);
      stage.removeEventListener("pointerleave", onLeave);
      stage.removeEventListener("pointerdown", onDown);
      stage.removeEventListener("pointerup", onUp);
      stage.removeEventListener("pointercancel", onUp);
      document.removeEventListener("visibilitychange", onVisibility);
      delete stage.dataset.holding;
      for (const el of glyphEls) el.style.transform = el.style.transformOrigin = el.style.opacity = "";
      engine.current = null;
    };
  }, [reduced, index]);

  const toggleDrop = () => {
    if (swapping.current) return;
    const nextMode = mode === "set" ? "dropped" : "set";
    if (nextMode === "dropped") engine.current?.drop();
    else engine.current?.set();
    setMode(nextMode);
  };

  return (
    <div
      ref={rootRef}
      className="parting"
      onPointerEnter={(e) => e.pointerType === "mouse" && setHover(true)}
      onPointerLeave={() => setHover(false)}
      onFocus={() => setFocused(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setFocused(false)}
    >
      {/* The big type is decoration; the caption below carries the words. */}
      <div ref={stageRef} className="parting-stage" data-motion={reduced ? "off" : "on"} aria-hidden="true">
        <div className="parting-line">
          <span ref={lineRef} className="parting-glyphs">
            {glyphs.map((ch, i) =>
              ch === " " ? (
                <span key={`${index}-${i}`} className="parting-space" />
              ) : (
                <span key={`${index}-${i}`} data-glyph="" className="parting-glyph">
                  {ch}
                </span>
              ),
            )}
          </span>
        </div>
      </div>
      <div className="parting-caption">
        <p key={index} className={`parting-meaning${swaps ? " parting-meaning-new" : ""}`}>
          <span lang={phrase.lang}>{phrase.text}</span> — {phrase.language} for “{sentence(phrase.meaning)}”
        </p>
        <div className="parting-controls">
          <button type="button" className="u hit" onClick={() => next(true)}>
            Another phrase
          </button>
          {!reduced && (
            <>
              <button type="button" className="u hit" onClick={toggleDrop}>
                {mode === "set" ? "Drop the letters" : "Set them again"}
              </button>
              <button
                type="button"
                className="u hit"
                aria-label={paused ? "Play rotating phrases" : "Pause rotating phrases"}
                onClick={() => setPaused((p) => !p)}
              >
                {paused ? "Play" : "Pause"}
              </button>
            </>
          )}
        </div>
      </div>
      <p className="sr-only" aria-live="polite">
        {announce}
      </p>
    </div>
  );
}

/**
 * Size the line to fill the stage's width, but no larger than the stage allows
 * (short words stop growing), and return the font size in px.
 */
function fitType(stage: HTMLElement, line: HTMLElement) {
  line.style.fontSize = "100px";
  const natural = line.scrollWidth;
  const cap = Math.min(MAX_SIZE, stage.clientWidth * MAX_SIZE_OF_WIDTH);
  const size = Math.max(30, Math.min(cap, (stage.clientWidth / natural) * 100 * 0.995));
  stage.style.setProperty("--parting-size", `${size}px`);
  line.style.fontSize = "";
  return size;
}
