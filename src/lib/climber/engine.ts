/*
 * The climber: a small ink figure with a rope that treats the page's text as
 * rock. It stands, strolls and sits on the tops of words, ties its rope to one
 * and abseils to a line further down, or throws the rope to a word higher up
 * and climbs it hand over hand. It keeps to the part of the page being read:
 * scroll away and it comes after you, down a thread from above or up one from
 * below.
 *
 * It's drawn as a handful of SVG paths in a layer laid over the whole document,
 * so it scrolls with the text for free. Each frame moves a few numbers and
 * rewrites those paths; React isn't involved.
 *
 *   scan.ts   the map: words, and the lines they make
 *   plan()    what to do next, as a queue of small steps (walk, tie, abseil...)
 *   run()     one step, advanced by a frame
 *   aim()     where each joint wants to be for the current pose
 *   draw()    joints to paths
 */
import { floorAt, scan, wordAt, type Line, type Word } from "./scan";

type Vec = { x: number; y: number };
type Spot = { line: Line; x: number };
/** A spot named by its word, so it can be found again after the page is re-measured. */
type Ref = { node: Text; start: number; f: number };

type Pose = "stand" | "walk" | "sit" | "tie" | "land" | "mantle" | "throw" | "reel" | "wave";
type Step =
  | { kind: "walk"; x: number; fast: boolean; idle?: boolean }
  | { kind: "pose"; pose: Pose; t: number; dur: number; idle?: boolean }
  | { kind: "abseil"; to: Spot; t: number; fast: boolean; begun: boolean }
  | { kind: "throw"; to: Spot; t: number; flight: number; from: Vec | null }
  | { kind: "climb"; to: Spot; fast: boolean; begun: boolean }
  | { kind: "retract"; t: number; dur: number; from: Vec | null }
  | { kind: "arrive" };

const JOINTS = ["hip", "chest", "head", "handA", "handB", "footA", "footB"] as const;
type Joint = (typeof JOINTS)[number];
type Body = Record<Joint, Vec>;

const SVG = "http://www.w3.org/2000/svg";
const GRAVITY = 1500;
const LEG = 7.4;
const TORSO = 6;
const HEAD = 3;
const ARM = 3.4; // each of the two bones
const SHIN = LEG / 2 + 0.3;
/** From the hand on the rope down to the soles, hanging straight. */
const HANG = 18.5;
const STRIDE = 6;
const WINDUP = 0.3;
const HOP = 0.38;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => t * t * (3 - 2 * t);
const rand = (lo: number, hi: number) => lo + Math.random() * (hi - lo);
const vec = (x = 0, y = 0): Vec => ({ x, y });
const n1 = (v: number) => v.toFixed(1);

function body(): Body {
  return { hip: vec(), chest: vec(), head: vec(), handA: vec(), handB: vec(), footA: vec(), footB: vec() };
}

/** The middle joint of a two-bone limb from a to b, bending towards `bend`. */
function joint(a: Vec, b: Vec, bone: number, bend: Vec): Vec {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.max(0.001, Math.hypot(dx, dy));
  const out = Math.sqrt(Math.max(0, bone * bone - (d * d) / 4));
  let px = -dy / d;
  let py = dx / d;
  if (px * bend.x + py * bend.y < 0) {
    px = -px;
    py = -py;
  }
  return { x: (a.x + b.x) / 2 + px * out, y: (a.y + b.y) / 2 + py * out };
}

export class Climber {
  private svg: SVGSVGElement;
  private el: Record<string, SVGElement> = {};
  private lines: Line[] = [];
  private index = new Map<Text, { word: Word; line: Line }[]>();
  private steps: Step[] = [];
  private time = 0;
  private last = 0;
  private frame = 0;
  private scanTimer = 0;
  private startTimer = 0;
  private observer: ResizeObserver;
  private dead = false;

  // On the ground: a line and a place along it.
  private mode: "away" | "ground" | "rope" = "away";
  private line: Line | null = null;
  private lastLine: Line | null = null;
  private x = 0;
  private floorY = 0;
  private face = 1;
  private pose: Pose = "stand";
  private poseT = 0; // 0..1 through a timed pose
  private walkPhase = 0;
  private restUntil = 0;
  private hop = 0;

  // On the rope: `grip` is the hand, swinging from `far` on a rope `length` long.
  private roped = false;
  private tied = false;
  private far = vec();
  private farRef: Ref | null = null;
  private grip = vec();
  private vel = vec();
  private length = 0;
  private slack = 0;
  private ropeMove: "abseil" | "climb" = "abseil";
  private ropePhase = 0;
  private ropeAge = 0;
  // The rope's own wobble: two points along it, as offsets from a straight line.
  private bow = [vec(), vec()];
  private bowVel = [vec(), vec()];
  private tail = vec();

  private root = vec();
  private goal = body();
  private at = body(); // joints, relative to root, easing towards goal
  private scarf = [vec(), vec()];
  private look = vec();
  private glance = vec();
  private glanceAt = 0;
  private blinkAt = 2;
  private greetAt = 0;

  private pointer: { x: number; y: number; px: number; py: number; mouse: boolean } | null = null;
  private originX = 0;
  private originY = 0;

  constructor(
    private host: Element,
    private still: boolean,
  ) {
    this.svg = document.createElementNS(SVG, "svg");
    this.svg.setAttribute("class", "climber");
    this.svg.setAttribute("aria-hidden", "true");
    this.svg.setAttribute("focusable", "false");
    const add = (name: string, tag: string, cls: string, parent: Element = this.svg) => {
      const node = document.createElementNS(SVG, tag);
      node.setAttribute("class", cls);
      parent.appendChild(node);
      this.el[name] = node;
      return node;
    };
    add("rope", "path", "climber-rope");
    add("tail", "path", "climber-rope");
    add("knot", "circle", "climber-knot").setAttribute("r", "1.5");
    const figure = add("figure", "g", "climber-figure");
    for (const limb of ["armB", "legB"]) add(limb, "path", "climber-limb", figure);
    add("scarf0", "path", "climber-scarf climber-scarf-0", figure);
    add("scarf1", "path", "climber-scarf climber-scarf-1", figure);
    add("scarf2", "path", "climber-scarf climber-scarf-2", figure);
    add("torso", "path", "climber-torso", figure);
    for (const limb of ["legA", "armA"]) add(limb, "path", "climber-limb", figure);
    add("head", "circle", "climber-head", figure).setAttribute("r", String(HEAD));
    add("eye", "circle", "climber-eye", figure).setAttribute("r", "0.7");
    this.svg.style.visibility = "hidden";
    document.body.appendChild(this.svg);

    this.observer = new ResizeObserver(this.queueScan);
    this.observer.observe(host);
    window.addEventListener("resize", this.queueScan);
    window.addEventListener("pointermove", this.onPointerMove, { passive: true });
    window.addEventListener("pointerdown", this.onPointerDown, { passive: true });
    document.addEventListener("visibilitychange", this.onVisibility);
    document.fonts?.ready.then(this.queueScan);

    // Let the page fade in and settle before measuring it.
    this.startTimer = window.setTimeout(() => {
      this.startTimer = 0;
      this.rescan();
      this.wake();
    }, 900);
  }

  destroy() {
    this.dead = true;
    cancelAnimationFrame(this.frame);
    clearTimeout(this.scanTimer);
    clearTimeout(this.startTimer);
    this.observer.disconnect();
    window.removeEventListener("resize", this.queueScan);
    window.removeEventListener("pointermove", this.onPointerMove);
    window.removeEventListener("pointerdown", this.onPointerDown);
    document.removeEventListener("visibilitychange", this.onVisibility);
    this.svg.remove();
  }

  // ───────────────────────────── the page ─────────────────────────────

  private queueScan = () => {
    if (this.dead || this.startTimer) return;
    clearTimeout(this.scanTimer);
    this.scanTimer = window.setTimeout(() => this.rescan(), 140);
  };

  /** Measure the page again, and find everything the climber was holding on to in the new map. */
  private rescan() {
    if (this.dead) return;
    const here = this.line ? this.refOf({ line: this.line, x: this.x }) : null;
    const targets = this.steps.map((step) => ("to" in step ? this.refOf(step.to) : null));

    const box = this.svg.getBoundingClientRect();
    this.originX = box.left + window.scrollX;
    this.originY = box.top + window.scrollY;
    this.lines = scan(this.host, box.left, box.top);
    this.index.clear();
    for (const line of this.lines) {
      for (const word of line.words) {
        const list = this.index.get(word.node);
        if (list) list.push({ word, line });
        else this.index.set(word.node, [{ word, line }]);
      }
    }

    let lost = false;
    if (here) {
      const spot = this.resolve(here);
      if (spot) {
        this.line = spot.line;
        this.x = spot.x;
        if (this.mode === "ground") this.floorY = floorAt(spot.line, spot.x);
      } else lost = true;
    }
    if (this.roped && this.tied && this.farRef) {
      const spot = this.resolve(this.farRef);
      if (spot) this.far = vec(spot.x, floorAt(spot.line, spot.x));
      else lost = true;
    }
    this.steps.forEach((step, i) => {
      const ref = targets[i];
      if (!ref || !("to" in step)) return;
      const spot = this.resolve(ref);
      if (spot) step.to = spot;
      else lost = true;
    });
    this.lastLine = null;
    // Lost its footing (the text it was on is gone): start over, from the top.
    if (lost) this.vanish();
    if (this.still) this.settle();
  }

  private refOf(spot: Spot): Ref {
    const word = wordAt(spot.line, spot.x);
    return { node: word.node, start: word.start, f: clamp((spot.x - word.x0) / (word.x1 - word.x0), 0, 1) };
  }

  private resolve(ref: Ref): Spot | null {
    const hit = this.index.get(ref.node)?.find((entry) => entry.word.start === ref.start);
    return hit ? { line: hit.line, x: lerp(hit.word.x0, hit.word.x1, ref.f) } : null;
  }

  private view() {
    const top = window.scrollY - this.originY;
    return { top, bottom: top + window.innerHeight };
  }

  // ───────────────────────────── the loop ─────────────────────────────

  private wake() {
    if (this.dead || this.still || document.hidden) return;
    cancelAnimationFrame(this.frame);
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.tick);
  }

  private onVisibility = () => {
    if (document.hidden) cancelAnimationFrame(this.frame);
    else this.wake();
  };

  private tick = (now: number) => {
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    // Travel nobody can see is hurried along.
    const view = this.view();
    const unseen = this.steps.length > 0 && (this.root.y < view.top - 70 || this.root.y > view.bottom + 70);
    for (let i = unseen ? 3 : 1; i > 0; i--) this.update(dt);
    this.draw();
    this.frame = requestAnimationFrame(this.tick);
  };

  private update(dt: number) {
    this.time += dt;
    this.react(dt);

    if (!this.steps.length) this.plan();
    const step = this.steps[0];
    if (step) {
      // Pottering about is dropped the moment the reader scrolls off.
      if ("idle" in step && step.idle && this.outOfView()) {
        this.steps = [];
        this.pose = "stand";
      } else if (this.run(step, dt) && this.steps[0] === step) this.steps.shift();
    }

    if (this.mode === "ground" && this.line) {
      const floor = floorAt(this.line, this.x);
      this.floorY += (floor - this.floorY) * (1 - Math.exp(-22 * dt));
      this.hop = Math.max(0, this.hop - dt);
      this.root.x = this.x;
      this.root.y = this.floorY - Math.sin(Math.PI * (1 - this.hop / HOP)) * (this.hop > 0 ? 8 : 0);
    } else if (this.mode === "rope") {
      this.root.x = this.grip.x;
      this.root.y = this.grip.y;
      this.ropeAge += dt;
    }

    if (this.mode === "away") return;
    this.aim();
    const rate =
      this.mode === "rope" ? (this.ropeAge < 0.35 ? 11 : 24) : this.pose === "mantle" ? 12 : this.pose === "walk" ? 40 : 24;
    const k = 1 - Math.exp(-rate * dt);
    for (const name of JOINTS) {
      this.at[name].x += (this.goal[name].x - this.at[name].x) * k;
      this.at[name].y += (this.goal[name].y - this.at[name].y) * k;
    }
    this.wobble(dt);
    this.trail(dt);
  }

  private outOfView() {
    if (!this.line) return false;
    const view = this.view();
    return this.floorY < view.top - 34 || this.floorY - 22 > view.bottom + 12;
  }

  // ───────────────────────────── deciding ─────────────────────────────

  private plan() {
    if (!this.lines.length) return;
    if (!this.line || this.mode !== "ground") return this.enter();

    const view = this.view();
    const above = this.floorY < view.top - 34;
    const below = this.floorY - 22 > view.bottom + 12;
    if (above || below) return this.catchUp(above);

    const comfy = this.floorY > view.top + 36 && this.floorY < view.bottom - 20;
    if (comfy && this.time < this.restUntil) return this.potter();
    const move = this.pickMove(this.line, this.x);
    if (move) this.queueMove(move, false);
    else this.potter();
  }

  /** The reader has scrolled away. Get to the nearest line just out of sight, then make an entrance. */
  private catchUp(above: boolean) {
    const view = this.view();
    const staging = this.lines
      .filter((line) => (above ? line.top < view.top - 34 : line.top - 22 > view.bottom + 12))
      .sort((a, b) => (above ? b.top - a.top : a.top - b.top))
      .slice(0, 8);
    for (const line of staging) {
      const move = this.pickMove(line, line === this.line ? this.x : null);
      if (!move) continue;
      if (line !== this.line) {
        this.stand(line, move.from);
        this.snap();
      }
      return this.queueMove(move, true);
    }
    this.vanish();
  }

  /** A line in view to go to, and how: weighted towards lines with room to stand, away from where it's just been. */
  private pickMove(from: Line, fromX: number | null) {
    const view = this.view();
    const pool = this.lines
      .filter((line) => line !== from && line.top > view.top + 52 && line.top < view.bottom - 36)
      .map((line) => {
        const dy = Math.abs(line.top - from.top);
        const weight =
          (line.headroom >= 20 ? 3 : 0.45) * (line === this.lastLine ? 0.15 : 1) * (dy < 30 ? 0.35 : dy > 440 ? 0.5 : 1);
        return { line, weight };
      });
    while (pool.length) {
      let roll = Math.random() * pool.reduce((sum, c) => sum + c.weight, 0);
      let pick = 0;
      while (pick < pool.length - 1 && (roll -= pool[pick].weight) > 0) pick++;
      const [{ line }] = pool.splice(pick, 1);
      const move = this.reach(from, fromX, line);
      if (move) return move;
    }
    return null;
  }

  /**
   * How to get from one line to another, if it can be done. Down: a rope hangs
   * straight, so there must be a word directly below somewhere along this line.
   * Up: the rope can be thrown at a slant, within reason.
   */
  private reach(from: Line, fromX: number | null, to: Line): { from: number; to: Spot; up: boolean } | null {
    const lo = from.x0 + 1.5;
    const hi = from.x1 - 1.5;
    const near = fromX ?? rand(lo, hi);
    const byDistance = [...to.words].sort(
      (a, b) => Math.abs((a.x0 + a.x1) / 2 - near) - Math.abs((b.x0 + b.x1) / 2 - near),
    );
    if (to.top > from.top + 10) {
      const under = byDistance.filter((w) => Math.min(w.x1 - 1, hi) - Math.max(w.x0 + 1, lo) >= 3);
      if (!under.length) return null;
      const word = under[Math.floor(Math.random() * Math.min(3, under.length))];
      const x = rand(Math.max(word.x0 + 1, lo), Math.min(word.x1 - 1, hi));
      return { from: x, to: { line: to, x }, up: false };
    }
    if (to.top < from.top - 10) {
      const rise = from.top - to.top;
      const order = byDistance.slice(0, 4).sort(() => Math.random() - 0.5).concat(byDistance.slice(4));
      for (const word of order) {
        const x = rand(word.x0 + 1, word.x1 - 1);
        const start = clamp(x, lo, hi);
        if (Math.abs(x - start) <= rise * 0.75 + 8) return { from: start, to: { line: to, x }, up: true };
      }
    }
    return null;
  }

  private queueMove(move: { from: number; to: Spot; up: boolean }, fast: boolean) {
    const { to } = move;
    this.steps.push({ kind: "walk", x: move.from, fast });
    if (move.up) {
      this.steps.push(
        { kind: "throw", to, t: 0, flight: 0, from: null },
        { kind: "climb", to, fast, begun: false },
        { kind: "pose", pose: "mantle", t: 0, dur: 0.5 },
      );
    } else {
      this.steps.push(
        { kind: "pose", pose: "tie", t: 0, dur: fast ? 0.12 : 0.45 },
        { kind: "abseil", to, t: 0, fast, begun: false },
        { kind: "pose", pose: "land", t: 0, dur: 0.26 },
        { kind: "retract", t: 0, dur: 0, from: null },
      );
    }
    this.steps.push({ kind: "arrive" });
  }

  /** Nowhere to be: stand and look about, wander along the line, or sit on it. */
  private potter() {
    const line = this.line!;
    const roll = Math.random();
    if (roll < 0.34 && line.x1 - line.x0 > 18) {
      const x = clamp(this.x + rand(-70, 70), line.x0 + 2, line.x1 - 2);
      if (Math.abs(x - this.x) > 6) return void this.steps.push({ kind: "walk", x, fast: false, idle: true });
    }
    if (roll < 0.62) this.steps.push({ kind: "pose", pose: "sit", t: 0, dur: rand(2.6, 5.2), idle: true });
    else this.steps.push({ kind: "pose", pose: "stand", t: 0, dur: rand(0.8, 2.2), idle: true });
  }

  /** Arrive from off the top of the screen, down a thread. */
  private enter() {
    const view = this.view();
    const pool = this.lines.filter((line) => line.top > view.top + 60 && line.top < view.bottom - 40);
    if (!pool.length) return;
    const roomy = pool.filter((line) => line.headroom >= 20);
    const from = roomy.length ? roomy : pool;
    const line = from[Math.floor(Math.random() * from.length)];
    const word = line.words[Math.floor(Math.random() * line.words.length)];
    const x = rand(word.x0 + 1, word.x1 - 1);

    this.far = vec(x, view.top - 46);
    this.farRef = null;
    this.hang(vec(x, this.far.y + 2), 2);
    this.tied = false;
    this.line = null;
    this.snap();
    this.steps = [
      { kind: "abseil", to: { line, x }, t: 0, fast: false, begun: true },
      { kind: "pose", pose: "land", t: 0, dur: 0.26 },
      { kind: "retract", t: 0, dur: 0, from: null },
      { kind: "arrive" },
    ];
  }

  private vanish() {
    this.steps = [];
    this.mode = "away";
    this.line = null;
    this.roped = false;
    this.tied = false;
  }

  /** Reduced motion, or asked to rest: sit on the first good line and stay there. */
  private settle() {
    const view = this.view();
    const pool = this.lines.filter((line) => line.headroom >= 20 && line.top > view.top + 60);
    const line = pool[0] ?? this.lines[0];
    if (!line) return;
    this.steps = [];
    this.roped = false;
    this.stand(line, lerp(line.x0, line.x1, 0.5));
    this.root = vec(this.x, this.floorY);
    this.pose = "sit";
    this.snap();
    this.draw();
  }

  // ───────────────────────────── doing ─────────────────────────────

  /** Advance one step by a frame. True when it's finished. */
  private run(step: Step, dt: number): boolean {
    switch (step.kind) {
      case "walk": {
        const gap = step.x - this.x;
        if (Math.abs(gap) < 0.5) {
          this.pose = "stand";
          return true;
        }
        this.face = Math.sign(gap);
        const move = Math.min(Math.abs(gap), (step.fast ? 90 : 34) * dt);
        this.x += this.face * move;
        this.walkPhase += (Math.PI * move) / STRIDE;
        this.pose = "walk";
        return false;
      }

      case "pose": {
        this.pose = step.pose;
        step.t += dt;
        this.poseT = Math.min(1, step.t / step.dur);
        if (step.t < step.dur) return false;
        this.pose = "stand";
        return true;
      }

      // Tie on where it stands, step off the edge, and pay the rope out.
      case "abseil": {
        if (!step.begun) {
          step.begun = true;
          const line = this.line!;
          this.far = vec(this.x, floorAt(line, this.x));
          this.farRef = this.refOf({ line, x: this.x });
          this.hang(vec(this.x + this.face * 1.5, this.far.y + 1.5), 2);
          this.pluck(40);
        }
        step.t += dt;
        this.ropeMove = "abseil";
        const floor = floorAt(step.to.line, clamp(this.grip.x, step.to.line.x0, step.to.line.x1));
        const full = Math.max(2, floor - this.far.y - HANG);
        const left = full - this.length;
        const speed = Math.min(clamp(left * 3.2, 45, step.fast ? 1400 : 400), 30 + step.t * 700);
        this.length = Math.min(full, this.length + speed * dt);
        this.ropePhase += speed * dt * 0.1;
        this.swing(dt, left < 40 ? 6 : 1.3);
        if (left > 0.5 || this.grip.y + HANG < floor - 2) return false;
        this.stand(step.to.line, clamp(this.grip.x, step.to.line.x0 + 1, step.to.line.x1 - 1));
        return true;
      }

      // Wind up, then let the rope fly to a word above. It catches.
      case "throw": {
        const { line, x } = step.to;
        const target = vec(x, floorAt(line, x));
        if (Math.abs(x - this.x) > 2) this.face = Math.sign(x - this.x);
        this.pose = "throw";
        step.t += dt;
        this.poseT = Math.min(1, step.t / WINDUP);
        if (step.t < WINDUP) return false;
        const hand = this.hand();
        if (!step.from) {
          step.from = hand;
          step.flight = clamp(Math.hypot(target.x - hand.x, target.y - hand.y) / 800, 0.26, 0.62);
          this.roped = true;
          this.tied = false;
          this.bow = [vec(), vec()];
          this.bowVel = [vec(), vec()];
        }
        const p = Math.min(1, (step.t - WINDUP) / step.flight);
        const e = 1 - (1 - p) ** 2.2;
        const span = Math.hypot(target.x - hand.x, target.y - hand.y);
        this.far.x = lerp(step.from.x, target.x, e);
        this.far.y = lerp(step.from.y, target.y, e) - Math.sin(Math.PI * e) * Math.min(26, span * 0.12);
        this.slack = span * 0.14 * (1 - p) + 1;
        if (p < 1) return false;
        this.far = target;
        this.farRef = this.refOf(step.to);
        this.tied = true;
        this.slack = 0;
        this.pluck(90);
        return true;
      }

      // Step off, swing in under the word, and haul up hand over hand.
      case "climb": {
        if (!step.begun) {
          step.begun = true;
          const hand = this.hand();
          this.hang(hand, Math.hypot(hand.x - this.far.x, hand.y - this.far.y));
          this.vel = vec(0, -60);
        }
        this.ropeMove = "climb";
        const speed = clamp(this.length * 2.6, 55, step.fast ? 1400 : 360);
        this.length = Math.max(4, this.length - speed * dt);
        this.ropePhase += Math.min(speed, 150) * dt * 0.24;
        this.swing(dt, this.length < 34 ? 7 : 1.7);
        if (this.length > 4.5) return false;
        this.roped = false;
        this.tied = false;
        this.stand(step.to.line, clamp(this.far.x, step.to.line.x0 + 1, step.to.line.x1 - 1));
        return true;
      }

      // Flick the rope loose from above and gather it in.
      case "retract": {
        const hand = this.hand();
        if (!step.from) {
          step.from = { ...this.far };
          step.dur = clamp(Math.hypot(hand.x - this.far.x, hand.y - this.far.y) / 1100, 0.22, 0.55);
          this.tied = false;
          this.pluck(60);
        }
        this.pose = "reel";
        step.t += dt;
        const p = Math.min(1, step.t / step.dur);
        this.far.x = lerp(step.from.x, hand.x, p * p);
        this.far.y = lerp(step.from.y, hand.y, p * p);
        this.slack = (1 - p) * Math.hypot(hand.x - this.far.x, hand.y - this.far.y) * 0.3;
        if (p < 1) return false;
        this.roped = false;
        this.pose = "stand";
        return true;
      }

      case "arrive":
        this.lastLine = this.line;
        this.restUntil = this.time + rand(3.5, 8);
        return true;
    }
  }

  /** Feet on a line. Joints keep their place on screen and ease into the standing pose from there. */
  private stand(line: Line, x: number) {
    const floor = floorAt(line, x);
    this.rebase(vec(x, floor));
    this.mode = "ground";
    this.line = line;
    this.x = x;
    this.floorY = floor;
    this.pose = "stand";
  }

  /** Hands on the rope, weight on it. */
  private hang(grip: Vec, length: number) {
    this.rebase(grip);
    this.mode = "rope";
    this.roped = true;
    this.tied = true;
    this.grip = { ...grip };
    this.vel = vec();
    this.length = length;
    this.ropeAge = 0;
    this.tail = vec(grip.x, grip.y + 14);
  }

  private rebase(root: Vec) {
    for (const name of JOINTS) {
      this.at[name].x += this.root.x - root.x;
      this.at[name].y += this.root.y - root.y;
    }
    this.root = { ...root };
  }

  /** Jump straight to the current pose (when nobody's looking). */
  private snap() {
    this.aim();
    for (const name of JOINTS) this.at[name] = { ...this.goal[name] };
    const neck = this.world("chest");
    this.scarf = [vec(neck.x - this.face * 3, neck.y + 1), vec(neck.x - this.face * 6, neck.y + 2.5)];
  }

  /** A weight on a rope: gravity, a little drag, and the rope never longer than it is. */
  private swing(dt: number, drag: number) {
    const count = Math.ceil(dt / (1 / 120));
    const h = dt / count;
    const { grip, vel, far } = this;
    for (let i = 0; i < count; i++) {
      vel.y += GRAVITY * h;
      const keep = Math.exp(-drag * h);
      vel.x *= keep;
      vel.y *= keep;
      grip.x += vel.x * h;
      grip.y += vel.y * h;
      const dx = grip.x - far.x;
      const dy = grip.y - far.y;
      const d = Math.hypot(dx, dy);
      if (d > this.length && d > 0) {
        const nx = dx / d;
        const ny = dy / d;
        grip.x = far.x + nx * this.length;
        grip.y = far.y + ny * this.length;
        const out = vel.x * nx + vel.y * ny;
        if (out > 0) {
          vel.x -= nx * out;
          vel.y -= ny * out;
        }
      }
    }
    this.slack = Math.max(0, this.length - Math.hypot(grip.x - far.x, grip.y - far.y));
  }

  // ───────────────────────────── the reader ─────────────────────────────

  private onPointerMove = (event: PointerEvent) => {
    const x = event.clientX + window.scrollX - this.originX;
    const y = event.clientY + window.scrollY - this.originY;
    const prev = this.pointer;
    this.pointer = { x, y, px: prev?.x ?? x, py: prev?.y ?? y, mouse: event.pointerType === "mouse" };
  };

  /** A click (or tap) on the climber: it jumps; on the rope, it's sent swinging. */
  private onPointerDown = (event: PointerEvent) => {
    if (this.mode === "away" || this.still) return;
    const x = event.clientX + window.scrollX - this.originX;
    const y = event.clientY + window.scrollY - this.originY;
    const chest = this.world("chest");
    if (Math.hypot(x - chest.x, y - chest.y) > 24) return;
    if (this.mode === "rope") {
      this.vel.x += (chest.x >= x ? 1 : -1) * 190;
      this.pluck(80);
    } else if (this.hop <= 0 && (!this.steps[0] || "idle" in this.steps[0])) {
      this.steps = [];
      this.pose = "stand";
      this.hop = HOP;
    }
  };

  private react(dt: number) {
    const p = this.pointer;
    const head = this.world("head");
    let lookX = 0;
    let lookY = 0;

    if (p?.mouse && this.mode !== "away") {
      const dx = p.x - head.x;
      const dy = p.y - head.y;
      const d = Math.hypot(dx, dy);
      if (d < 260 && d > 1) {
        lookX = dx / d;
        lookY = dy / d;
        // Come close and it says hello.
        const first = this.steps[0];
        if (d < 30 && this.mode === "ground" && this.time > this.greetAt && (!first || "idle" in first)) {
          this.greetAt = this.time + 6;
          this.face = dx >= 0 ? 1 : -1;
          this.steps = [{ kind: "pose", pose: "wave", t: 0, dur: 1.1, idle: true }];
        }
      }
      // A pointer drawn across the rope plucks it.
      if (this.roped && this.tied) {
        const near = this.mode === "rope" ? this.grip : this.hand();
        const ax = near.x - this.far.x;
        const ay = near.y - this.far.y;
        const len2 = ax * ax + ay * ay;
        const t = len2 > 1 ? ((p.x - this.far.x) * ax + (p.y - this.far.y) * ay) / len2 : -1;
        const moved = Math.hypot(p.x - p.px, p.y - p.py);
        if (t > 0.04 && t < 0.96 && moved > 0.8) {
          const off = Math.hypot(p.x - (this.far.x + ax * t), p.y - (this.far.y + ay * t));
          if (off < 7) {
            const push = clamp((p.x - p.px) / Math.max(dt, 0.008), -520, 520);
            this.bowVel[0].x += push * (1 - t) * 0.5;
            this.bowVel[1].x += push * t * 0.5;
            if (this.mode === "rope") this.vel.x += push * t * 0.12;
          }
        }
      }
      p.px = p.x;
      p.py = p.y;
    }

    if (!lookX && !lookY) {
      if (this.time > this.glanceAt) {
        this.glanceAt = this.time + rand(1.2, 3.2);
        this.glance = Math.random() < 0.4 ? vec(this.face * 0.6, 0) : vec(rand(-1, 1), rand(-0.5, 0.4));
      }
      const up = this.pose === "reel" || this.pose === "throw" || (this.mode === "rope" && this.ropeMove === "climb");
      const down = this.mode === "rope" && this.ropeMove === "abseil";
      lookX = up || down ? this.face * 0.3 : this.pose === "walk" ? this.face * 0.8 : this.glance.x;
      lookY = up ? -0.9 : down ? 0.8 : this.pose === "walk" ? 0 : this.glance.y;
    }
    const k = 1 - Math.exp(-9 * dt);
    this.look.x += (lookX - this.look.x) * k;
    this.look.y += (lookY - this.look.y) * k;
    if (this.time > this.blinkAt + 0.13) this.blinkAt = this.time + rand(1.8, 5);
  }

  /** Set the rope ringing. */
  private pluck(force: number) {
    const side = Math.random() < 0.5 ? -1 : 1;
    this.bowVel[0].x += side * force;
    this.bowVel[1].x -= side * force * 0.7;
  }

  /** The rope's two wobble points: sprung stiff when it's taut, loose and sagging when it's slack. */
  private wobble(dt: number) {
    if (!this.roped) return;
    const taut = this.slack < 1.5;
    const w = taut ? 44 : 15;
    const z = taut ? 0.1 : 0.55;
    for (let i = 0; i < 2; i++) {
      const b = this.bow[i];
      const v = this.bowVel[i];
      const restY = taut ? 0 : this.slack * 0.55;
      v.x += (-w * w * b.x - 2 * z * w * v.x) * dt;
      v.y += (-w * w * (b.y - restY) - 2 * z * w * v.y) * dt;
      b.x += v.x * dt;
      b.y += v.y * dt;
    }
    if (this.mode === "rope") {
      const hip = this.world("hip");
      const k = 1 - Math.exp(-12 * dt);
      this.tail.x += (hip.x - this.face * 2.5 - this.vel.x * 0.02 - this.tail.x) * k;
      this.tail.y += (hip.y + 7 - this.tail.y) * k;
      // It trails behind a fast descent, but it's only a short end of rope.
      const dx = this.tail.x - hip.x;
      const dy = this.tail.y - hip.y;
      const d = Math.hypot(dx, dy);
      if (d > 9) {
        this.tail.x = hip.x + (dx / d) * 9;
        this.tail.y = hip.y + (dy / d) * 9;
      }
    }
  }

  /** The scarf: two points that follow the neck and never stretch, so speed streams them out behind. */
  private trail(dt: number) {
    const neck = this.world("chest");
    const flutter = Math.sin(this.time * 9) * 0.5;
    let prev = neck;
    for (let i = 0; i < 2; i++) {
      const s = this.scarf[i];
      const k = 1 - Math.exp(-(i ? 11 : 17) * dt);
      s.x += (prev.x - this.face * 3 - s.x) * k;
      s.y += (prev.y + 1.3 + flutter * (i + 1) - s.y) * k;
      const dx = s.x - prev.x;
      const dy = s.y - prev.y;
      const d = Math.hypot(dx, dy);
      if (d > 3.4) {
        s.x = prev.x + (dx / d) * 3.4;
        s.y = prev.y + (dy / d) * 3.4;
      }
      prev = s;
    }
  }

  // ───────────────────────────── posing ─────────────────────────────

  private world(name: Joint): Vec {
    return { x: this.root.x + this.at[name].x, y: this.root.y + this.at[name].y };
  }

  /** The hand that holds the rope. */
  private hand(): Vec {
    return this.world("handA");
  }

  /** Where every joint should be right now, relative to the root (the feet on the ground, the grip on the rope). */
  private aim() {
    const g = this.goal;
    const f = this.face;
    const t = this.time;
    const set = (v: Vec, x: number, y: number) => {
      v.x = x;
      v.y = y;
    };

    if (this.mode === "rope") {
      // The body hangs between "straight down" and "along the rope", and drags behind its own speed.
      const rx = this.grip.x - this.far.x;
      const ry = this.grip.y - this.far.y;
      const rl = Math.max(1, Math.hypot(rx, ry));
      let ux = (rx / rl) * 0.8 - this.vel.x * 0.0035;
      let uy = 1 + (ry / rl) * 0.8;
      let ul = Math.hypot(ux, uy);
      ux /= ul;
      uy /= ul;
      let lx = ux * 0.4 - clamp(this.vel.x * 0.007, -0.9, 0.9);
      let ly = 1;
      ul = Math.hypot(lx, ly);
      lx /= ul;
      ly /= ul;
      const nx = uy * f; // across the body, towards the way it faces
      const ny = -ux * f;
      const climbing = this.ropeMove === "climb";
      const beat = this.ropePhase;

      set(g.chest, ux * 5 + nx * 1.1, uy * 5 + ny * 1.1);
      set(g.hip, g.chest.x + ux * TORSO, g.chest.y + uy * TORSO);
      set(g.head, ux * 3.4 + nx * 3.9 + this.look.x * 0.5, uy * 3.4 + ny * 3.9 + this.look.y * 0.4);
      if (climbing) {
        // Hand over hand, knees working.
        const a = 1.7 + 1.7 * Math.sin(beat);
        const b = 1.7 - 1.7 * Math.sin(beat);
        set(g.handA, ux * a, uy * a);
        set(g.handB, ux * b, uy * b);
        for (const [foot, side, phase] of [[g.footA, 1, 0], [g.footB, -1, Math.PI]] as const) {
          const kick = Math.max(0, Math.sin(beat + phase)) * 2.8;
          set(foot, g.hip.x + lx * (LEG - kick) + nx * side * 1.5, g.hip.y + ly * (LEG - kick) + ny * side * 1.5);
        }
      } else {
        // Sat back in the rope: one hand above, the brake hand at the hip, feet out in front.
        set(g.handA, 0, 0);
        set(g.handB, g.hip.x + nx * 1.6 - ux, g.hip.y + ny * 1.6 - uy);
        const settle = Math.sin(beat) * 0.6;
        set(g.footA, g.hip.x + lx * 5.6 + nx * 4.2, g.hip.y + ly * 5.6 + ny * 4.2 + settle);
        set(g.footB, g.hip.x + lx * 6.6 + nx * 2.4, g.hip.y + ly * 6.6 + ny * 2.4 - settle);
      }
      return;
    }

    const line = this.line;
    if (!line) return;
    const floor = (dx: number) => floorAt(line, this.x + dx) - this.floorY;
    const pose = this.pose;
    const p = this.poseT;
    const look = this.look;

    // Standing is the base; the other poses change what they need.
    let hipX = 0;
    let hipY = -LEG * 0.96 + Math.sin(t * 2.1) * 0.25;
    let lean = 0;
    set(g.footA, 1.9, this.hop > 0 ? 0 : floor(1.9));
    set(g.footB, -1.9, this.hop > 0 ? 0 : floor(-1.9));
    let handAx = 2.4 * f;
    let handAy = 5.9;
    let handBx = -2.4 * f;
    let handBy = 5.9;

    if (pose === "walk") {
      const phi = this.walkPhase;
      lean = f * 0.9;
      hipY = -LEG * 0.94 + Math.cos(phi * 2) * 0.4;
      for (const [foot, phase] of [[g.footA, phi], [g.footB, phi + Math.PI]] as const) {
        const fx = f * (STRIDE / 2) * Math.cos(phase);
        set(foot, fx, floor(fx) - Math.max(0, -Math.sin(phase)) * 2);
      }
      handAx = f * 2.6 * Math.cos(phi + Math.PI);
      handBx = f * 2.6 * Math.cos(phi);
      handAy = handBy = 5.6;
    } else if (pose === "sit") {
      // Sat on the line, leaning back on its hands: one knee up, the other foot tapping.
      hipX = -f * 1.5;
      hipY = -1.5;
      lean = -f * 1.6;
      set(g.footA, f * 3.4, floor(f * 3.4));
      set(g.footB, f * 5.4, floor(f * 5.4) - Math.max(0, Math.sin(t * 3.1)) * 1.1);
    } else if (pose === "tie") {
      hipX = -f;
      hipY = -4.2;
      lean = f * 2.8;
    } else if (pose === "land") {
      const s = Math.sin(Math.PI * p);
      hipY += 3.2 * s;
      lean = f * 0.8 * s;
    } else if (pose === "mantle") {
      // Up over the edge: hang from the hands, press up, bring the feet through.
      hipY = lerp(7, hipY, smooth(p));
      const feet = lerp(7 + LEG, 0, smooth(clamp((p - 0.25) / 0.75, 0, 1)));
      g.footA.y = Math.max(g.footA.y, 0) + feet;
      g.footB.y = Math.max(g.footB.y, 0) + feet;
    } else if (pose === "throw") {
      lean = lerp(-f * 0.9, f, p);
    }

    set(g.hip, hipX, hipY);
    set(g.chest, hipX + lean, hipY - TORSO + Math.abs(lean) * 0.25);
    set(g.head, g.chest.x + lean * 0.4 + look.x * 0.9, g.chest.y - HEAD - 0.6 + look.y * 0.4);
    const cx = g.chest.x;
    const cy = g.chest.y;
    set(g.handA, cx + handAx, cy + handAy);
    set(g.handB, cx + handBx, cy + handBy);

    if (pose === "sit") {
      set(g.handA, hipX + lean - 2.6 * f, -0.3);
      set(g.handB, hipX + lean - 3.8 * f, -0.3);
    } else if (pose === "tie") {
      set(g.handA, f * 2.6, -0.8 + Math.sin(t * 19) * 0.5);
      set(g.handB, f * 1.6, -0.8 - Math.sin(t * 19) * 0.5);
    } else if (pose === "land") {
      const s = Math.sin(Math.PI * p);
      set(g.handA, cx + (2.4 + 2.2 * s) * f, cy + 5.6 - 2.6 * s);
      set(g.handB, cx - (2.4 + 2.2 * s) * f, cy + 5.6 - 2.6 * s);
    } else if (pose === "mantle" && p < 0.75) {
      set(g.handA, 3.2 * f, 0);
      set(g.handB, -3.2 * f, 0);
    } else if (pose === "throw") {
      if (p < 1) set(g.handA, cx - f * 3.4, cy + 1.6);
      else {
        const dx = this.far.x - (this.root.x + cx);
        const dy = this.far.y - (this.root.y + cy);
        const d = Math.max(1, Math.hypot(dx, dy));
        set(g.handA, cx + (dx / d) * 6.2, cy + (dy / d) * 6.2);
      }
    } else if (pose === "reel") {
      set(g.handA, cx + f * 1.6, cy - 5.4 + Math.sin(t * 21) * 1.2);
      set(g.handB, cx + f * 2, cy + 1 - Math.sin(t * 21) * 1.2);
    } else if (pose === "wave") {
      set(g.handA, cx + f * 3.8 + Math.sin(t * 13) * 1.4, cy - 5);
    }
  }

  // ───────────────────────────── drawing ─────────────────────────────

  private draw() {
    const { el } = this;
    if (this.mode === "away") {
      this.svg.style.visibility = "hidden";
      return;
    }
    this.svg.style.visibility = "visible";

    const hip = this.world("hip");
    const chest = this.world("chest");
    const head = this.world("head");
    const f = this.face;
    const onRope = this.mode === "rope";

    // Knees lead the way it faces; elbows trail (or stick out, on the rope).
    const knee = vec(f, onRope ? 0.2 : -0.3);
    const elbow = onRope ? vec(-f, 0.6) : vec(-f, 0.4);
    const limb = (name: string, from: Vec, to: Vec, bone: number, bend: Vec) => {
      const mid = joint(from, to, bone, bend);
      el[name].setAttribute("d", `M${n1(from.x)} ${n1(from.y)}L${n1(mid.x)} ${n1(mid.y)}L${n1(to.x)} ${n1(to.y)}`);
    };
    limb("legA", hip, this.world("footA"), SHIN, knee);
    limb("legB", hip, this.world("footB"), SHIN, knee);
    limb("armA", chest, this.world("handA"), ARM, elbow);
    limb("armB", chest, this.world("handB"), ARM, elbow);
    el.torso.setAttribute("d", `M${n1(chest.x)} ${n1(chest.y)}L${n1(hip.x)} ${n1(hip.y)}`);
    el.head.setAttribute("cx", n1(head.x));
    el.head.setAttribute("cy", n1(head.y));
    el.eye.setAttribute("cx", n1(head.x + this.look.x * 1.3 + f * 0.5));
    el.eye.setAttribute("cy", n1(head.y + this.look.y * 1.1 - 0.2));
    el.eye.style.visibility = this.time > this.blinkAt ? "hidden" : "visible";

    // Scarf: red, gold, green, from the neck out.
    const [s1, s2] = this.scarf;
    const mid = vec((s1.x + s2.x) / 2, (s1.y + s2.y) / 2);
    const seg = (name: string, a: Vec, b: Vec) =>
      el[name].setAttribute("d", `M${n1(a.x)} ${n1(a.y)}L${n1(b.x)} ${n1(b.y)}`);
    seg("scarf0", chest, s1);
    seg("scarf1", s1, mid);
    seg("scarf2", mid, s2);

    el.rope.style.visibility = this.roped ? "visible" : "hidden";
    el.knot.style.visibility = this.roped && this.tied && this.farRef ? "visible" : "hidden";
    el.tail.style.visibility = this.roped && onRope ? "visible" : "hidden";
    if (!this.roped) return;

    // A curve from the far end to the hand, through the two wobble points.
    const a = this.far;
    const b = onRope ? this.grip : this.hand();
    const p1 = vec(lerp(a.x, b.x, 1 / 3) + this.bow[0].x, lerp(a.y, b.y, 1 / 3) + this.bow[0].y);
    const p2 = vec(lerp(a.x, b.x, 2 / 3) + this.bow[1].x, lerp(a.y, b.y, 2 / 3) + this.bow[1].y);
    const c1 = vec((-5 * a.x + 18 * p1.x - 9 * p2.x + 2 * b.x) / 6, (-5 * a.y + 18 * p1.y - 9 * p2.y + 2 * b.y) / 6);
    const c2 = vec((2 * a.x - 9 * p1.x + 18 * p2.x - 5 * b.x) / 6, (2 * a.y - 9 * p1.y + 18 * p2.y - 5 * b.y) / 6);
    el.rope.setAttribute(
      "d",
      `M${n1(a.x)} ${n1(a.y)}C${n1(c1.x)} ${n1(c1.y)} ${n1(c2.x)} ${n1(c2.y)} ${n1(b.x)} ${n1(b.y)}`,
    );
    el.knot.setAttribute("cx", n1(a.x));
    el.knot.setAttribute("cy", n1(a.y));
    if (onRope) {
      // The spare rope: past the body and dangling below it.
      el.tail.setAttribute(
        "d",
        `M${n1(b.x)} ${n1(b.y)}Q${n1(hip.x - f * 3)} ${n1(hip.y - 1)} ${n1(this.tail.x)} ${n1(this.tail.y)}`,
      );
    }
  }
}
