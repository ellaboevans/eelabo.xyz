"use client";

/*
 * The footer's sign-off: "yɛbɛhyia bio" (Akan, "we'll meet again"), set as type
 * you can touch.
 *
 * Every glyph is a small body with its own spring back to where it was typeset.
 * The cursor leaves a wake through the line, letters shove each other aside,
 * any of them can be picked up and thrown, and "Drop the letters" turns gravity
 * on so the word falls into a heap, then sets itself again on request.
 *
 * Why no animation library: springs, gravity, collisions and dragging all act on
 * the same bodies in the same instant, so they need one integrator. Tween and
 * spring libraries animate values one at a time; here a ~200-line fixed-step
 * solver writes transforms straight to the DOM, with no React renders per frame.
 *
 * Accessibility: the phrase is real text for screen readers (the glyph layer is
 * aria-hidden), the drop/set control is a plain button, and with reduced motion
 * the word is simply typeset, with nothing moving. The loop sleeps when the
 * letters are at rest, when the footer is off screen and when the tab is hidden.
 */

import { useEffect, useRef, useState } from "react";

const PHRASE = "yɛbɛhyia bio";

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
};

type Mode = "set" | "dropped";

export default function PartingWords() {
  const stageRef = useRef<HTMLDivElement>(null);
  const lineRef = useRef<HTMLSpanElement>(null);
  const [reduced, setReduced] = useState(false);
  const [mode, setMode] = useState<Mode>("set");
  // The physics lives outside React; this lets the button reach it.
  const api = useRef<{ drop: () => void; set: () => void } | null>(null);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  useEffect(() => {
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

    const glyphs = Array.from(line.querySelectorAll<HTMLSpanElement>("[data-glyph]"));
    let bodies: Body[] = [];
    let pairMin: number[][] = []; // closest two letters may get: never closer than when typeset
    let em = 64;
    let width = 0;
    let height = 0;
    let current: Mode = "set";

    const pointer = { x: 0, y: 0, vx: 0, vy: 0, t: 0, inside: false, held: -1, downAt: 0, downX: 0, downY: 0, id: -1 };

    let raf = 0;
    let last = 0;
    let acc = 0;
    let now = 0; // simulation clock, seconds
    let calm = 0; // consecutive quiet steps
    let visible = false;
    let entered = false;

    const measure = () => {
      em = fitType(stage, line);
      width = stage.clientWidth;
      height = stage.clientHeight;
      const ctx = document.createElement("canvas").getContext("2d")!;
      const prev = bodies;
      bodies = glyphs.map((el, i) => {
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
          : { el, hx, hy, r, hw, hh, x: hx, y: hy, vx: 0, vy: 0, a: 0, va: 0, wakeAt: 0 };
      });
      pairMin = bodies.map((a) => bodies.map((b) => Math.min(a.r + b.r, Math.hypot(a.hx - b.hx, a.hy - b.hy) * 0.97)));
      render();
    };

    const render = () => {
      for (const b of bodies) {
        b.el.style.transform = `translate3d(${(b.x - b.hx).toFixed(2)}px, ${(b.y - b.hy).toFixed(2)}px, 0) rotate(${b.a.toFixed(4)}rad)`;
      }
    };

    const step = (dt: number) => {
      now += dt;
      const field = em * FIELD;
      const floor = Math.max(height, ...bodies.map((b) => b.hy + b.hh + 1));
      const ceiling = -height * 0.8;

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
        } else if (current === "dropped") {
          ay = GRAVITY;
          ax = -b.vx * 0.4; // a little air
        } else {
          continue; // waiting its turn to come home
        }

        // The cursor's field: a soft push away from it, plus a share of its velocity.
        if (pointer.inside && pointer.held !== i) {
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
      if (pointer.held >= 0) return true;
      let e = 0;
      for (const b of bodies) {
        e += b.vx * b.vx + b.vy * b.vy + b.va * b.va * 400;
        if (current === "set") e += ((b.x - b.hx) ** 2 + (b.y - b.hy) ** 2 + b.a * b.a * 400) * 50;
        if (current === "set" && now < b.wakeAt) return true;
      }
      return e > 4 * bodies.length;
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

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const target = (e.target as HTMLElement).closest<HTMLElement>("[data-glyph]");
      const p = local(e);
      // Pick the letter under the pointer, or the nearest one within reach.
      let pick = target ? glyphs.indexOf(target as HTMLSpanElement) : -1;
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
      pointer.held = -1;
      pointer.id = -1;
      if (e.pointerType === "touch") pointer.inside = false;
      delete stage.dataset.holding;
      if (stage.hasPointerCapture(e.pointerId)) stage.releasePointerCapture(e.pointerId);
      wake();
    };

    const drop = () => {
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
      current = "set";
      // Letters return one after another, left to right, like type being set.
      bodies.forEach((b, i) => (b.wakeAt = now + i * 0.055));
      wake();
    };

    api.current = { drop, set };

    // The entrance: the first time the footer scrolls into view, the letters fall
    // into the line from above. (Not if it's already on screen when the page loads:
    // then the word is simply there.)
    const entrance = () => {
      bodies.forEach((b, i) => {
        b.y = b.hy - em * (1.6 + Math.random() * 0.8);
        b.x = b.hx + (Math.random() - 0.5) * em * 0.4;
        b.a = (Math.random() - 0.5) * 0.8;
        b.vx = b.vy = b.va = 0;
        b.wakeAt = now + 0.05 + i * 0.045;
      });
      render();
    };

    let firstLook = true;
    const io = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        if (visible && !entered) {
          entered = true;
          if (!firstLook) entrance();
        }
        firstLook = false;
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
      ro.disconnect();
      io.disconnect();
      stage.removeEventListener("pointermove", onMove);
      stage.removeEventListener("pointerleave", onLeave);
      stage.removeEventListener("pointerdown", onDown);
      stage.removeEventListener("pointerup", onUp);
      stage.removeEventListener("pointercancel", onUp);
      document.removeEventListener("visibilitychange", onVisibility);
      for (const el of glyphs) el.style.transform = el.style.transformOrigin = "";
      api.current = null;
    };
  }, [reduced]);

  const toggle = () => {
    const next = mode === "set" ? "dropped" : "set";
    if (next === "dropped") api.current?.drop();
    else api.current?.set();
    setMode(next);
  };

  return (
    <div className="parting">
      <div ref={stageRef} className="parting-stage" data-motion={reduced ? "off" : "on"}>
        <p className="parting-line" lang="ak">
          <span className="sr-only">Yɛbɛhyia bio</span>
          <span ref={lineRef} className="parting-glyphs" aria-hidden="true">
            {Array.from(PHRASE).map((ch, i) =>
              ch === " " ? (
                <span key={i} className="parting-space" />
              ) : (
                <span key={i} data-glyph="" className="parting-glyph">
                  {ch}
                </span>
              ),
            )}
          </span>
        </p>
      </div>
      <div className="parting-caption">
        <span>
          <span lang="ak">Yɛbɛhyia bio</span>: Akan for “we’ll meet again.”
        </span>
        {!reduced && (
          <button type="button" className="u hit" onClick={toggle}>
            {mode === "set" ? "Drop the letters" : "Set them again"}
          </button>
        )}
      </div>
    </div>
  );
}

/** Size the line to fill the stage's width exactly, and return the font size in px. */
function fitType(stage: HTMLElement, line: HTMLElement) {
  line.style.fontSize = "100px";
  const natural = line.scrollWidth;
  const size = Math.max(36, Math.min(132, (stage.clientWidth / natural) * 100 * 0.995));
  stage.style.setProperty("--parting-size", `${size}px`);
  line.style.fontSize = "";
  return size;
}
