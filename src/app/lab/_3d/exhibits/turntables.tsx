"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import {
  BoxGeometry,
  BufferGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Matrix4,
  MeshBasicMaterial,
  Quaternion,
  RingGeometry,
  Shape,
  ShapePath,
  Vector3,
  type Group,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { lookalikeSets, orthographyPresets, type LookalikeLetter } from "@/lib/constants/lab-data";
import { analyse, flagLetters, RISKS, riskMeaning, type Risk } from "../../_lib/orthography";
import { graphemes, type LetterBox } from "../../_lib/morph";
import { usePanelBridge } from "../../_lib/panel-bridge";
import { FLOOR_Y, GAP, getLayout, type Bay } from "../layout";
import { InkEdges, geometryEdges, usePlaster } from "../ink";
import { Label } from "../label";
import { useMotion } from "../motion";
import { setMoving } from "../moving";
import { useHover } from "../hover";
import { wasDrag } from "../pointer";
import { measureLetters } from "../measure";
import { INK, MEANING, MUTED } from "../theme";
import { timeScale } from "../dev-time";
import { LOOKALIKE_GLYPHS, type GlyphCommand } from "./lookalike-glyphs";
import type { ExhibitProps } from "./types";
import { frameCircle, frameRect, type Obstacle } from "./footprint";

/**
 * Station 4, orthography. Three slow turntables hold big letters that look
 * alike from the front: ɛ (Akan), e (ASCII) and ε (Greek). As each turns, a
 * plaque on its back shows its code point, script and name. In front, a bench
 * carries the panel's text as a line of letters: those the checker flags rise,
 * outlined in their meaning colour. A gauge reads the risk level, and a rack of
 * cards holds the five presets.
 *
 * The exhibit's own frame: x runs left to right on screen, y up, z towards the visitor.
 */

const SPOTS = { turntables: [-1.2, 0, 1.2], turntableZ: -0.85, bench: 1.15, gauge: [2.25, -0.45], rack: [-2.15, -0.4] } as const;
const PLINTH = { r: 0.52, h: 0.4 };
const DISC = { r: 0.5, h: 0.045 };
const LETTER = { em: 1.15, depth: 0.1 };
const PLAQUE = { w: 1.04, h: 0.86, d: 0.04, z: -0.3 };
/** One turn: hold the front, turn half way, hold the back, turn on round to the front. */
const SPIN = { holdFront: 2.5, turn: 3.5, holdBack: 3 };
const SPIN_CYCLE = SPIN.holdFront + SPIN.turn + SPIN.holdBack + SPIN.turn;
const BENCH = { length: 4.9, depth: 0.42, height: 0.32, run: 4.6, maxSize: 0.22, maxLetters: 64 };
const RISE = { height: 0.13, ms: 240 };

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** The turntable's angle away from facing the visitor, `t` seconds into its turning. */
function spinAt(t: number): number {
  const c = ((t % SPIN_CYCLE) + SPIN_CYCLE) % SPIN_CYCLE;
  const turns = Math.floor(t / SPIN_CYCLE) * 2 * Math.PI;
  if (c < SPIN.holdFront) return turns;
  if (c < SPIN.holdFront + SPIN.turn) return turns + Math.PI * easeInOut((c - SPIN.holdFront) / SPIN.turn);
  if (c < SPIN.holdFront + SPIN.turn + SPIN.holdBack) return turns + Math.PI;
  return turns + Math.PI + Math.PI * easeInOut((c - SPIN.holdFront - SPIN.turn - SPIN.holdBack) / SPIN.turn);
}

/** Keep only what merges: position and normal. */
function plain(g: BufferGeometry): BufferGeometry {
  const flat = g.index ? g.toNonIndexed() : g;
  if (flat !== g) g.dispose();
  for (const name of Object.keys(flat.attributes)) if (name !== "position" && name !== "normal") flat.deleteAttribute(name);
  flat.clearGroups();
  return flat;
}

/* ------------------------------------------------------------------------ */
/* Turntables                                                                */
/* ------------------------------------------------------------------------ */

/** A letter as solid plaster, standing on its baseline at y = 0, centred on x and z, facing +z. */
function letterGeometry(char: string): BufferGeometry {
  const glyph = LOOKALIKE_GLYPHS[char];
  const path = new ShapePath();
  for (const c of glyph.path as GlyphCommand[]) {
    if (c[0] === "M") path.moveTo(c[1], c[2]);
    else if (c[0] === "L") path.lineTo(c[1], c[2]);
    else if (c[0] === "Q") path.quadraticCurveTo(c[1], c[2], c[3], c[4]);
  }
  const g = new ExtrudeGeometry(path.toShapes(false), { depth: LETTER.depth / LETTER.em, bevelEnabled: false, curveSegments: 6 });
  g.computeBoundingBox();
  const box = g.boundingBox!;
  g.translate(-(box.min.x + box.max.x) / 2, 0, -LETTER.depth / LETTER.em / 2).scale(LETTER.em, LETTER.em, LETTER.em);
  return g;
}

function Turntable({
  letter,
  x,
  facing,
  spin,
  bayIndex,
  active,
}: {
  letter: LookalikeLetter;
  x: number;
  facing: number;
  spin: React.RefObject<number>;
  bayIndex: number;
  active: boolean;
}) {
  const plaster = usePlaster();
  const turning = useRef<Group>(null);
  const roleColour = letter.role === "standard" ? INK : letter.role === "ascii" ? MEANING.warning : MEANING.error;
  const roleText = letter.role === "standard" ? "Standard" : letter.role === "ascii" ? "ASCII stand-in" : "Lookalike";

  const parts = useMemo(() => {
    const glyph = letterGeometry(letter.char).translate(0, DISC.h, 0);
    const disc = new CylinderGeometry(DISC.r, DISC.r, DISC.h, 48).translate(0, DISC.h / 2, 0);
    const plaque = new BoxGeometry(PLAQUE.w, PLAQUE.h, PLAQUE.d).translate(0, DISC.h + PLAQUE.h / 2, PLAQUE.z);
    const pieces = [glyph, disc, plaque].map(plain);
    const turning = mergeGeometries(pieces);
    const edges = [...geometryEdges(pieces[0], 30), ...geometryEdges(pieces[1], 30), ...geometryEdges(pieces[2], 30)];
    pieces.forEach((g) => g.dispose());
    const base = plain(new CylinderGeometry(PLINTH.r, PLINTH.r, PLINTH.h - GAP, 48).translate(0, GAP + (PLINTH.h - GAP) / 2, 0));
    return { turning, edges, base, baseEdges: geometryEdges(base, 30) };
  }, [letter.char]);
  useEffect(
    () => () => {
      parts.turning.dispose();
      parts.base.dispose();
    },
    [parts],
  );
  useLayoutEffect(() => {
    if (turning.current) setMoving(turning.current);
  });

  useFrame(() => {
    if (turning.current) turning.current.rotation.y = facing + (spin.current ?? 0);
  });

  const hover = {
    onPointerMove: (e: ThreeEvent<PointerEvent>) => {
      if (!active || e.nativeEvent.pointerType === "touch") return;
      e.stopPropagation();
      useHover.getState().show(bayIndex, e.nativeEvent.clientX, e.nativeEvent.clientY, `${letter.char} · ${letter.codePoint} · ${letter.name}`);
    },
  };

  // The plaque's back face, where its text is, looks away from the letter.
  const back = DISC.h + PLAQUE.h;
  return (
    <group position={[x, 0, SPOTS.turntableZ]}>
      <mesh geometry={parts.base} material={plaster} {...hover} />
      <InkEdges positions={parts.baseEdges} />
      <group ref={turning} position={[0, PLINTH.h, 0]}>
        <mesh geometry={parts.turning} material={plaster} />
        <InkEdges positions={parts.edges} />
        <group position={[0, 0, PLAQUE.z - PLAQUE.d / 2 - 0.003]} rotation={[0, Math.PI, 0]}>
          <Label fontSize={0.095} color={roleColour} anchorX="center" anchorY="top" position={[0, back - 0.05, 0]}>
            {roleText}
          </Label>
          <Label fontSize={0.17} color={INK} anchorX="center" anchorY="middle" position={[0, back - 0.26, 0]}>
            {letter.codePoint}
          </Label>
          <Label fontSize={0.11} color={INK} anchorX="center" anchorY="middle" position={[0, back - 0.45, 0]}>
            {letter.script}
          </Label>
          <Label
            fontSize={0.1}
            color={MUTED}
            anchorX="center"
            anchorY="top"
            maxWidth={PLAQUE.w - 0.08}
            textAlign="center"
            lineHeight={1.12}
            position={[0, back - 0.55, 0]}
          >
            {letter.name}
          </Label>
        </group>
      </group>
    </group>
  );
}

/* ------------------------------------------------------------------------ */
/* The bench: the tester's text as a line of letters                         */
/* ------------------------------------------------------------------------ */

interface Line {
  text: string;
  letters: string[];
  boxes: LetterBox[];
}

/** The text as the bench shows it: one line, at most BENCH.maxLetters letters. */
function benchText(text: string): string {
  const one = text.replace(/\s+/g, " ").trim();
  const letters = graphemes(one);
  return letters.length <= BENCH.maxLetters ? one : letters.slice(0, BENCH.maxLetters - 1).join("") + "…";
}

function Bench({ text, reduceMotion }: { text: string; reduceMotion: boolean }) {
  const plaster = usePlaster();
  const motion = useMotion();
  const invalidate = useThree((s) => s.invalidate);
  const root = useRef<Group>(null);
  const shown = useMemo(() => benchText(text), [text]);
  const [line, setLine] = useState<Line | null>(null);

  // Measure the new text with the font, then lay it out; until then the old line stays.
  useEffect(() => {
    let cancelled = false;
    measureLetters(shown).then((boxes) => {
      if (!cancelled) setLine({ text: shown, letters: graphemes(shown), boxes });
    });
    return () => {
      cancelled = true;
    };
  }, [shown]);

  const flags = useMemo(() => (line ? flagLetters(line.text) : []), [line]);
  const widthEm = line && line.boxes.length ? line.boxes[line.boxes.length - 1].right - line.boxes[0].left : 1;
  const size = Math.min(BENCH.maxSize, BENCH.run / Math.max(widthEm, 0.01));

  const { geometry, edges } = useMemo(() => {
    const g = plain(new BoxGeometry(BENCH.length, BENCH.height - GAP, BENCH.depth).translate(0, GAP + (BENCH.height - GAP) / 2, SPOTS.bench));
    return { geometry: g, edges: geometryEdges(g, 30) };
  }, []);
  useEffect(() => () => geometry.dispose(), [geometry]);

  // Flagged letters rise; the others sit on the bench.
  const groups = useRef<(Group | null)[]>([]);
  const lift = useRef<number[]>([]);
  const last = useRef(0);
  const running = useRef(false);
  const step = (now: number) => {
    const dt = Math.min(Math.max(now - (last.current || now), 0), 100);
    last.current = now;
    let moving = false;
    flags.forEach((f, i) => {
      const want = f.flag === "ok" ? 0 : RISE.height;
      const cur = lift.current[i] ?? 0;
      const delta = reduceMotion ? Infinity : (dt / (RISE.ms * timeScale())) * RISE.height;
      const next = Math.abs(want - cur) <= delta ? want : cur + Math.sign(want - cur) * delta;
      lift.current[i] = next;
      if (next !== want) moving = true;
      const g = groups.current[i];
      if (g) g.position.y = BENCH.height + next;
    });
    return moving;
  };
  useLayoutEffect(() => {
    last.current = 0;
    if (step(performance.now()) && !running.current) {
      running.current = true;
      motion.begin("bench");
    }
    if (root.current) setMoving(root.current);
    invalidate();
  });
  useFrame(() => {
    const moving = step(performance.now());
    if (!moving && running.current) {
      running.current = false;
      motion.end("bench");
    } else if (moving && !running.current) {
      running.current = true;
      motion.begin("bench");
    }
  });
  useEffect(() => () => motion.end("bench"), [motion]);

  const left = line && line.boxes.length ? line.boxes[0].left : 0;
  return (
    <group>
      <mesh geometry={geometry} material={plaster} />
      <InkEdges positions={edges} />
      <group ref={root}>
        {line?.letters.map((letter, i) => {
          if (letter.trim() === "") return null;
          const box = line.boxes[i];
          const x = ((box.left + box.right) / 2 - left - widthEm / 2) * size;
          const flag = flags[i]?.flag ?? "ok";
          return (
            <group
              key={i}
              ref={(el) => {
                groups.current[i] = el;
              }}
              position={[x, BENCH.height + (lift.current[i] ?? 0), SPOTS.bench]}
            >
              <Label
                fontSize={size}
                color={INK}
                anchorX="center"
                anchorY="bottom-baseline"
                position={[0, size * 0.22, 0]}
                outlineWidth={flag === "ok" ? 0 : "11%"}
                outlineColor={flag === "homoglyph" ? MEANING.error : MEANING.warning}
              >
                {letter}
              </Label>
            </group>
          );
        })}
      </group>
    </group>
  );
}

/* ------------------------------------------------------------------------ */
/* The risk gauge                                                            */
/* ------------------------------------------------------------------------ */

const GAUGE = { radius: 0.42, inner: 0.25, centreY: 1.0, plate: 0.05, board: 0.42 };
/** Each risk's sector: Low on the left, Critical on the right. */
const sectorAngle = (i: number) => Math.PI - (i + 0.5) * (Math.PI / RISKS.length);

function RiskGauge({ risk, reduceMotion, facing }: { risk: Risk; reduceMotion: boolean; facing: number }) {
  const plaster = usePlaster();
  const motion = useMotion();
  const needle = useRef<Group>(null);
  const angle = useRef(sectorAngle(RISKS.indexOf(risk)));
  const turn = useRef<{ from: number; to: number; start: number } | null>(null);

  const { geometry, edges, sectors } = useMemo(() => {
    // A half dial on top of a small board that carries the reading, on a post.
    const R = GAUGE.radius + 0.06;
    const half = new Shape();
    half.moveTo(R, 0);
    half.absarc(0, 0, R, 0, Math.PI, false);
    half.lineTo(R, 0);
    const dial = new ExtrudeGeometry(half, { depth: GAUGE.plate, bevelEnabled: false, curveSegments: 24 }).translate(
      0,
      GAUGE.centreY,
      -GAUGE.plate - 0.002,
    );
    const board = new BoxGeometry(2 * R, GAUGE.board, GAUGE.plate).translate(0, GAUGE.centreY - GAUGE.board / 2, -GAUGE.plate / 2 - 0.002);
    const postH = GAUGE.centreY - GAUGE.board - GAP;
    const post = new BoxGeometry(0.08, postH, 0.08).translate(0, GAP + postH / 2, -0.04);
    const foot = new BoxGeometry(0.5, 0.05, 0.3).translate(0, GAP + 0.025, -0.04);
    const pieces = [dial, board, post, foot].map(plain);
    const geometry = mergeGeometries(pieces);
    const step = Math.PI / RISKS.length;
    const sectors = RISKS.map((_, i) => new RingGeometry(GAUGE.inner, GAUGE.radius, 12, 1, Math.PI - (i + 1) * step, step).translate(0, GAUGE.centreY, 0.002));
    const edges = [...pieces.flatMap((g) => geometryEdges(g, 30)), ...sectors.flatMap((g) => geometryEdges(g, 30))];
    pieces.forEach((g) => g.dispose());
    return { geometry, edges, sectors };
  }, []);
  const fills = useMemo(
    () => ({
      on: new MeshBasicMaterial({ color: MEANING[riskMeaning[risk]] }),
      needle: new MeshBasicMaterial({ color: INK }),
      needleGeometry: plain(new BoxGeometry(GAUGE.radius * 0.95, 0.022, 0.012).translate((GAUGE.radius * 0.95) / 2, 0, 0.01)),
      hub: plain(new CylinderGeometry(0.035, 0.035, 0.03, 24).rotateX(Math.PI / 2).translate(0, 0, 0.012)),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  useEffect(() => {
    fills.on.color.set(MEANING[riskMeaning[risk]]);
  }, [fills, risk]);
  useEffect(
    () => () => {
      geometry.dispose();
      sectors.forEach((g) => g.dispose());
      fills.on.dispose();
      fills.needle.dispose();
      fills.needleGeometry.dispose();
      fills.hub.dispose();
    },
    [geometry, sectors, fills],
  );

  // The needle swings to the new level; with Reduce Motion it jumps.
  useEffect(() => {
    const to = sectorAngle(RISKS.indexOf(risk));
    if (reduceMotion || Math.abs(to - angle.current) < 1e-4) {
      angle.current = to;
      turn.current = null;
      motion.end("gauge");
      return;
    }
    turn.current = { from: angle.current, to, start: performance.now() };
    motion.begin("gauge");
  }, [risk, reduceMotion, motion]);
  useEffect(() => () => motion.end("gauge"), [motion]);
  useLayoutEffect(() => {
    if (needle.current) setMoving(needle.current);
  });
  useFrame(() => {
    const t = turn.current;
    if (t) {
      const p = Math.min((performance.now() - t.start) / (450 * timeScale()), 1);
      angle.current = t.from + (t.to - t.from) * easeInOut(p);
      if (p >= 1) {
        turn.current = null;
        motion.end("gauge");
      }
    }
    if (needle.current) needle.current.rotation.z = angle.current;
  });

  const current = RISKS.indexOf(risk);
  return (
    <group position={[SPOTS.gauge[0], 0, SPOTS.gauge[1]]} rotation={[0, facing, 0]}>
      <mesh geometry={geometry} material={plaster} />
      {sectors.map((g, i) => (
        <mesh key={i} geometry={g} material={i === current ? fills.on : plaster} />
      ))}
      <InkEdges positions={edges} />
      <group ref={needle} position={[0, GAUGE.centreY, 0.004]}>
        <mesh geometry={fills.needleGeometry} material={fills.needle} />
        <mesh geometry={fills.hub} material={fills.needle} />
      </group>
      <Label fontSize={0.06} color={MUTED} anchorX="left" anchorY="top" position={[-GAUGE.radius - 0.02, GAUGE.centreY - 0.03, 0.003]}>
        Low
      </Label>
      <Label fontSize={0.06} color={MUTED} anchorX="right" anchorY="top" position={[GAUGE.radius + 0.02, GAUGE.centreY - 0.03, 0.003]}>
        Critical
      </Label>
      <Label fontSize={0.07} color={MUTED} anchorX="center" anchorY="top" position={[0, GAUGE.centreY - 0.13, 0.003]}>
        Model risk
      </Label>
      <Label
        fontSize={0.13}
        color={MEANING[riskMeaning[risk]]}
        anchorX="center"
        anchorY="top"
        position={[0, GAUGE.centreY - 0.22, 0.003]}
      >
        {risk}
      </Label>
    </group>
  );
}

/* ------------------------------------------------------------------------ */
/* The rack of presets                                                       */
/* ------------------------------------------------------------------------ */

const RACK = { w: 1.0, h: 1.22, d: 0.04, lean: (16 * Math.PI) / 180, foot: 0.12 };
const CARD = { w: 0.9, h: 0.18, d: 0.025, pitch: 0.22, top: 0.12 };

/**
 * The five presets as cards on a board that leans back like an easel. The first
 * preset is at the top, as in the panel's list. Choosing one fills the tester.
 */
function PresetRack({
  chosen,
  onChoose,
  facing,
  bayIndex,
  active,
}: {
  chosen: number | null;
  onChoose: (i: number) => void;
  facing: number;
  bayIndex: number;
  active: boolean;
}) {
  const plaster = usePlaster();
  // A card's centre, on the board's face, measured down from its top edge.
  const cardY = (i: number) => RACK.h - CARD.top - CARD.h / 2 - i * CARD.pitch;

  const stand = useMemo(() => {
    const legs = [-1, 1].map((s) =>
      plain(new BoxGeometry(0.05, RACK.foot, 0.32).translate((s * (RACK.w - 0.1)) / 2, GAP + RACK.foot / 2, 0)),
    );
    const geometry = mergeGeometries(legs);
    const edges = legs.flatMap((g) => geometryEdges(g, 30));
    legs.forEach((g) => g.dispose());
    return { geometry, edges };
  }, []);
  const board = useMemo(() => {
    const g = plain(new BoxGeometry(RACK.w, RACK.h, RACK.d).translate(0, RACK.h / 2, -RACK.d / 2));
    return { geometry: g, edges: geometryEdges(g, 30) };
  }, []);
  const card = useMemo(() => {
    const g = plain(new BoxGeometry(CARD.w, CARD.h, CARD.d).translate(0, 0, CARD.d / 2));
    return { geometry: g, edges: geometryEdges(g, 30) };
  }, []);
  useEffect(
    () => () => {
      stand.geometry.dispose();
      board.geometry.dispose();
      card.geometry.dispose();
    },
    [stand, board, card],
  );

  return (
    <group position={[SPOTS.rack[0], 0, SPOTS.rack[1]]} rotation={[0, facing, 0]}>
      <mesh geometry={stand.geometry} material={plaster} />
      <InkEdges positions={stand.edges} />
      <group position={[0, RACK.foot + GAP, 0]} rotation={[-RACK.lean, 0, 0]}>
        <mesh geometry={board.geometry} material={plaster} />
        <InkEdges positions={board.edges} />
        {orthographyPresets.map((preset, i) => {
          const isChosen = chosen === i;
          return (
            <group
              key={preset.label}
              position={[0, cardY(i), 0]}
              onClick={(e) => {
                if (!active || wasDrag(e)) return;
                e.stopPropagation();
                onChoose(i);
              }}
              onPointerMove={(e) => {
                if (!active || e.nativeEvent.pointerType === "touch") return;
                e.stopPropagation();
                useHover.getState().show(bayIndex, e.nativeEvent.clientX, e.nativeEvent.clientY, `Load: ${preset.label}`);
              }}
            >
              <mesh geometry={card.geometry} material={plaster} />
              <InkEdges positions={card.edges} width={isChosen ? 2.5 : 1} />
              <Label fontSize={0.105} color={INK} anchorX="center" anchorY="middle" position={[0, 0, CARD.d + 0.002]}>
                {preset.short}
              </Label>
            </group>
          );
        })}
      </group>
    </group>
  );
}

/* ------------------------------------------------------------------------ */
/* The exhibit                                                               */
/* ------------------------------------------------------------------------ */

export function Turntables({ bay, active, visible, reduceMotion }: ExhibitProps) {
  const [bridge, setBridge] = usePanelBridge("orthography");
  const motion = useMotion();

  // The exhibit's frame: x left to right on screen, y up, z towards the visitor.
  const frame = useMemo(() => {
    const along = new Vector3(0, 0, bay.side);
    const towards = new Vector3(-bay.side, 0, 0);
    const basis = new Matrix4().makeBasis(along, new Vector3(0, 1, 0), towards);
    const position = new Vector3(bay.center.x, FLOOR_Y, bay.center.z);
    return { position, quaternion: new Quaternion().setFromRotationMatrix(basis), matrix: basis.clone().setPosition(position) };
  }, [bay]);

  // Where the visitor stands, in the exhibit's frame: everything turns to face there.
  const viewer = useMemo(
    () => getLayout().poses[bay.index].position.clone().applyMatrix4(frame.matrix.clone().invert()),
    [bay.index, frame],
  );
  const face = (x: number, z: number) => Math.atan2(viewer.x - x, viewer.z - z);

  // The turntables turn only while you're at this station; with Reduce Motion they rest with their plaques towards you.
  const spin = useRef(reduceMotion ? Math.PI : 0);
  const clock = useRef(0);
  const lastTick = useRef(0);
  const turning = active && visible && !reduceMotion;
  useEffect(() => {
    if (reduceMotion) spin.current = Math.PI;
    if (!turning) {
      motion.end("turntables");
      return;
    }
    lastTick.current = 0;
    motion.begin("turntables");
    return () => motion.end("turntables");
  }, [turning, reduceMotion, motion]);
  useFrame(() => {
    if (!turning) return;
    const now = performance.now();
    const dt = lastTick.current ? Math.min(now - lastTick.current, 100) : 0;
    lastTick.current = now;
    clock.current += dt / 1000 / timeScale();
    spin.current = spinAt(clock.current);
  });

  const risk = useMemo(() => analyse(bridge.text).risk, [bridge.text]);
  const letters = lookalikeSets[0].letters;

  return (
    <group position={frame.position} quaternion={frame.quaternion}>
      {letters.map((letter, i) => (
        <Turntable
          key={letter.codePoint}
          letter={letter}
          x={SPOTS.turntables[i]}
          facing={face(SPOTS.turntables[i], SPOTS.turntableZ)}
          spin={spin}
          bayIndex={bay.index}
          active={active}
        />
      ))}
      <Bench text={bridge.text} reduceMotion={reduceMotion} />
      <RiskGauge risk={risk} reduceMotion={reduceMotion} facing={face(SPOTS.gauge[0], SPOTS.gauge[1])} />
      <PresetRack
        chosen={bridge.preset}
        onChoose={(i) => setBridge({ preset: i, text: orthographyPresets[i].text })}
        facing={face(SPOTS.rack[0], SPOTS.rack[1])}
        bayIndex={bay.index}
        active={active}
      />
    </group>
  );
}

/** What a walking visitor can't pass through: the turntables, the bench, the gauge and the rack. */
export function footprint(bay: Bay): Obstacle[] {
  const [l, , r] = SPOTS.turntables;
  return [
    frameRect(bay, l - PLINTH.r, r + PLINTH.r, SPOTS.turntableZ - PLINTH.r, SPOTS.turntableZ + PLINTH.r),
    frameRect(bay, -BENCH.length / 2, BENCH.length / 2, SPOTS.bench - BENCH.depth / 2, SPOTS.bench + BENCH.depth / 2),
    frameCircle(bay, SPOTS.gauge[0], SPOTS.gauge[1], 0.28),
    frameCircle(bay, SPOTS.rack[0], SPOTS.rack[1], RACK.w / 2),
  ];
}
