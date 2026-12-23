"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  Quaternion,
  Vector3,
  type Group,
  type InterleavedBufferAttribute,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/examples/jsm/lines/LineSegmentsGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { tokenTaxSamples } from "@/lib/constants/lab-data";
import { usePanelBridge, useBridgeStore } from "../../_lib/panel-bridge";
import { blockText, tokenModels, tokenRows, tokenTip, type TokenBlock, type TokenModel } from "../../_lib/tokens";
import { useLab } from "../../_lib/store";
import { FLOOR_Y, GAP, type Bay } from "../layout";
import { InkEdges, geometryEdges, usePlaster } from "../ink";
import { Label } from "../label";
import { useMotion } from "../motion";
import { setMoving } from "../moving";
import { useHover } from "../hover";
import { INK, MEANING, MUTED } from "../theme";
import { timeScale } from "../dev-time";
import type { ExhibitProps } from "./types";
import { frameRect, type Obstacle } from "./footprint";

/**
 * Station 3, the token tax. On a long table, the English sentence and the
 * chosen Akan sentence lie as two rows of plaster blocks, one block per token
 * of the chosen tokenizer (GPT-4o, LLaMA 3, or ByT5's bytes), each with its
 * text on top. The rows' lengths are the cost: an ink-ruled stick along the
 * table reads the Akan row against the English one. In bytes, a letter that
 * takes two bytes is one block cut into two slices.
 *
 * Everything is in the exhibit's own frame: x runs along the table (left to
 * right on screen), y up, z towards the visitor.
 */

const TABLE = { length: 5.8, width: 1.15, height: 0.74, top: 0.05 };
/** Where the rows start along the table, and how much of it they may use. */
const RUN_START = -2.02;
const RUN = 4.72;
const NAME = { from: -2.8, to: -2.12 };
const ROW_Z = { english: -0.28, akan: 0.1 } as const;
const STICK_Z = 0.42;
/** A block: a wedge, low at the front, its top sloping up and away so the text on it faces the visitor. */
const BLOCK = { depth: 0.18, front: 0.03, back: 0.15 };
const STICK = { depth: 0.13, front: 0.016, back: 0.06 };
const MAX_PITCH = 0.26;
/** Blocks drop out and in one column after another, 15 ms apart. */
const DROP = { stagger: 15, outMs: 180, inMs: 260, inDelay: 120, fall: 0.42, sink: 0.24 };
const LIFT = { height: 0.07, ms: 140 };

type Row = "english" | "akan";

/* ------------------------------------------------------------------------ */
/* Layout                                                                    */
/* ------------------------------------------------------------------------ */

interface LabelSpec {
  text: string;
  size: number;
  /** Where on the block's sloping top, from the front edge (0) to the back (1). */
  u: number;
  color: string;
  /** Colour from this character on (a token's leading-space dot is muted). */
  ranges?: Record<number, string>;
  /** For a letter written across all its slices: how wide they are together, from this slice's left edge. */
  span?: number;
}

interface Item {
  row: Row;
  index: number;
  /** Column: the order blocks drop in, both rows together. */
  column: number;
  x0: number;
  x1: number;
  block: TokenBlock;
  labels: LabelSpec[];
}

interface Layout {
  key: string;
  items: Item[];
  pitch: number;
  /** Lengths along the table, from RUN_START. */
  englishLength: number;
  akanLength: number;
  ratio: number;
  modelName: string;
}

/** Fits text into a width: as many characters as fit at this size, then an ellipsis. */
function fit(text: string, width: number, size: number): string {
  const chars = Array.from(text);
  // Noto Sans averages about half an em per character.
  const room = Math.floor((width * 0.94) / (size * 0.52));
  if (chars.length <= room) return text;
  if (room < 2) return "";
  return chars.slice(0, room - 1).join("") + "…";
}

function buildLayout(sentence: string, model: TokenModel): Layout {
  const sample = tokenTaxSamples.find((s) => s.id === sentence) ?? tokenTaxSamples[0];
  const rows = tokenRows(sample, model);
  const n = Math.max(rows.english.length, rows.akan.length);
  const pitch = Math.min(MAX_PITCH, RUN / n);
  const gap = Math.max(0.006, pitch * 0.1);
  const size = Math.min(0.09, Math.max(0.026, pitch * 0.5));

  const items: Item[] = [];
  (["english", "akan"] as const).forEach((row) => {
    rows[row].forEach((block, index) => {
      let x0 = RUN_START + index * pitch + gap / 2;
      let x1 = RUN_START + (index + 1) * pitch - gap / 2;
      if (block.group) {
        // A letter that takes k bytes: one ordinary block's width, centred across its k places and
        // cut into k thin slices, one standing in each place. The empty room around it is what it costs.
        const { part, of } = block.group;
        const groupStart = RUN_START + (index - part) * pitch;
        const letterWidth = pitch - gap;
        const left = groupStart + (of * pitch - letterWidth) / 2;
        const slice = letterWidth / of;
        const cut = Math.min(0.006, slice * 0.12);
        x0 = left + part * slice + (part === 0 ? 0 : cut / 2);
        x1 = left + (part + 1) * slice - (part === of - 1 ? 0 : cut / 2);
      }
      const labels: LabelSpec[] = [];
      if (block.group) {
        // Its byte in hex on each slice, the letter across the whole block.
        const hexSize = Math.min(0.045, Math.max(0.02, (x1 - x0) * 0.5));
        labels.push({ text: fit(block.hex ?? "", x1 - x0, hexSize), size: hexSize, u: 0.26, color: MUTED });
        if (block.group.part === 0) {
          const span = pitch - gap;
          labels.push({ text: block.group.char, size: Math.min(0.09, span * 0.6), u: 0.68, color: INK, span });
        }
      } else {
        // A token's leading space isn't printed on the block: there's no room, and the panel and tooltip show it.
        const fragment = block.kind === "fragment";
        const text = fit(fragment ? blockText(block) : block.text.replace(/^ /, "") || "·", x1 - x0, size);
        labels.push({ text, size, u: 0.5, color: fragment ? MEANING.error : INK });
      }
      items.push({ row, index, column: index, x0, x1, block, labels });
    });
  });

  return {
    key: `${sentence}|${model}`,
    items,
    pitch,
    englishLength: rows.english.length * pitch,
    akanLength: rows.akan.length * pitch,
    ratio: rows.ratio,
    modelName: tokenModels.find((m) => m.id === model)?.name ?? model,
  };
}

/* ------------------------------------------------------------------------ */
/* Geometry                                                                  */
/* ------------------------------------------------------------------------ */

/** A wedge one unit long (x), `depth` deep (z), `front` high at +z and `back` high at -z, standing on y = 0. */
function wedge(depth: number, front: number, back: number): BufferGeometry {
  const g = new BoxGeometry(1, 1, depth).translate(0, 0.5, 0);
  const pos = g.getAttribute("position") as BufferAttribute;
  for (let i = 0; i < pos.count; i++) if (pos.getY(i) > 0.5) pos.setY(i, pos.getZ(i) > 0 ? front : back);
  g.computeVertexNormals();
  return g;
}

/** Where a point on a wedge's sloping top sits, `u` of the way from its front edge to its back. */
function onTop(profile: { depth: number; front: number; back: number }, u: number): [number, number] {
  return [profile.front + u * (profile.back - profile.front) + 0.0025, profile.depth / 2 - u * profile.depth];
}
/** The rotation that lays text on a wedge's top, reading along x, its top towards the back. */
const slope = (p: { depth: number; front: number; back: number }) => Math.atan2(-p.depth, p.back - p.front);

const BLOCK_EDGES = (() => {
  const g = wedge(BLOCK.depth, BLOCK.front, BLOCK.back);
  const e = geometryEdges(g, 25);
  g.dispose();
  return e;
})();

const easeIn = (t: number) => t * t * t;
/** Falling from rest: distance grows with the square of time, as under gravity. */
const fall = (t: number) => t * t;

/* ------------------------------------------------------------------------ */
/* One set of blocks: dropping in, at rest, or dropping out                  */
/* ------------------------------------------------------------------------ */

type Phase = "in" | "out" | "rest";

interface BlockSetProps {
  layout: Layout;
  phase: Phase;
  start: number;
  lifted: React.RefObject<{ row: Row; index: number } | null>;
  reduceMotion: boolean;
  interactive: boolean;
  onPoint: (item: Item | null, e?: ThreeEvent<PointerEvent>) => void;
  registerCurrent: (api: { worldTop: (row: Row, index: number, out: Vector3) => boolean } | null) => void;
}

const matrix = new Matrix4();
const position = new Vector3();
const scaleV = new Vector3();
const identity = new Quaternion();

function BlockSet({ layout, phase, start, lifted, reduceMotion, interactive, onPoint, registerCurrent }: BlockSetProps) {
  const plaster = usePlaster();
  const size = useThree((s) => s.size);
  const motion = useMotion();
  const invalidate = useThree((s) => s.invalidate);
  const root = useRef<Group>(null);
  const visibleMesh = useRef<InstancedMesh>(null);
  const hitMesh = useRef<InstancedMesh>(null);
  const labelGroups = useRef<(Group | null)[]>([]);
  const lift = useRef<number[]>(layout.items.map(() => 0));
  const key = useMemo(() => `blocks-${layout.key}-${start}`, [layout.key, start]);

  const geometry = useMemo(() => wedge(BLOCK.depth, BLOCK.front, BLOCK.back), []);
  const hitMaterial = useMemo(() => new MeshBasicMaterial({ visible: false }), []);

  // Ink edges, one set for ordinary blocks and one in red for split letters, rewritten in place as blocks move.
  const edges = useMemo(() => {
    const make = (color: string, items: number[]) => {
      const data = new Float32Array(items.length * BLOCK_EDGES.length);
      const geometry = new LineSegmentsGeometry().setPositions(data);
      const material = new LineMaterial({ color, linewidth: 1, worldUnits: false });
      material.fog = true;
      const object = new LineSegments2(geometry, material);
      object.frustumCulled = false;
      object.raycast = () => {};
      return { data, geometry, material, object, items };
    };
    const ink: number[] = [];
    const red: number[] = [];
    layout.items.forEach((it, i) => (it.block.kind === "fragment" ? red : ink).push(i));
    return [make(INK, ink), make(MEANING.error, red)];
  }, [layout]);

  useEffect(() => {
    edges.forEach((e) => e.material.resolution.set(size.width, size.height));
  }, [edges, size.width, size.height]);

  useEffect(
    () => () => {
      edges.forEach((e) => {
        e.geometry.dispose();
        e.material.dispose();
      });
    },
    [edges],
  );
  useEffect(
    () => () => {
      geometry.dispose();
      hitMaterial.dispose();
    },
    [geometry, hitMaterial],
  );
  useLayoutEffect(() => {
    if (root.current) setMoving(root.current);
    // The hidden copy for pointing stays on the default layer, where the pointer looks.
    hitMesh.current?.layers.set(0);
  });

  const dropOffset = (item: Item, now: number) => {
    if (reduceMotion || phase === "rest") return phase === "out" ? null : 0;
    const t0 = start + (phase === "in" ? DROP.inDelay : 0) * timeScale() + item.column * DROP.stagger * timeScale();
    const ms = (phase === "in" ? DROP.inMs : DROP.outMs) * timeScale();
    const t = Math.min(Math.max((now - t0) / ms, 0), 1);
    // Not yet its turn: not there at all, rather than hanging in the air.
    if (phase === "in") return now < t0 ? null : DROP.fall * (1 - fall(t));
    return t >= 1 ? null : -DROP.sink * easeIn(t);
  };

  const settledAt = () => {
    const last = layout.items.reduce((m, it) => Math.max(m, it.column), 0);
    const delay = phase === "in" ? DROP.inDelay : 0;
    const ms = phase === "in" ? DROP.inMs : DROP.outMs;
    return start + (delay + last * DROP.stagger + ms) * timeScale();
  };

  const lastApply = useRef(0);
  const apply = (now: number) => {
    const mesh = visibleMesh.current;
    if (!mesh) return false;
    let moving = phase !== "rest" && !reduceMotion && now < settledAt();
    const target = lifted.current;
    const dt = Math.min(Math.max(now - (lastApply.current || now), 0), 100);
    lastApply.current = now;
    const step = reduceMotion ? 1 : (dt / (LIFT.ms * timeScale())) * LIFT.height;
    layout.items.forEach((it, i) => {
      const drop = dropOffset(it, now);
      const wantLift = phase !== "out" && target && target.row === it.row && target.index === it.index ? LIFT.height : 0;
      const cur = lift.current[i];
      const next = Math.abs(wantLift - cur) <= step ? wantLift : cur + Math.sign(wantLift - cur) * step;
      lift.current[i] = next;
      if (next !== wantLift) moving = true;
      const y = drop === null ? -10 : drop + next;
      const w = it.x1 - it.x0;
      const cx = (it.x0 + it.x1) / 2;
      const z = ROW_Z[it.row];
      position.set(cx, TABLE.height + GAP + y, z);
      scaleV.set(w, 1, 1);
      matrix.compose(position, identity, scaleV);
      mesh.setMatrixAt(i, matrix);
      const g = labelGroups.current[i];
      if (g) g.position.set(cx, TABLE.height + GAP + y, z);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    for (const e of edges) {
      let k = 0;
      for (const i of e.items) {
        const it = layout.items[i];
        const drop = dropOffset(it, now);
        const y = TABLE.height + GAP + (drop === null ? -10 : drop + lift.current[i]);
        const w = it.x1 - it.x0;
        const cx = (it.x0 + it.x1) / 2;
        const z = ROW_Z[it.row];
        for (let p = 0; p < BLOCK_EDGES.length; p += 3) {
          e.data[k++] = BLOCK_EDGES[p] * w + cx;
          e.data[k++] = BLOCK_EDGES[p + 1] + y;
          e.data[k++] = BLOCK_EDGES[p + 2] + z;
        }
      }
      (e.geometry.getAttribute("instanceStart") as InterleavedBufferAttribute).data.needsUpdate = true;
    }
    return moving;
  };

  // The hidden copy for pointing: blocks at rest, so the pointer finds them where they land.
  useLayoutEffect(() => {
    const hit = hitMesh.current;
    if (!hit) return;
    layout.items.forEach((it, i) => {
      position.set((it.x0 + it.x1) / 2, TABLE.height + GAP, ROW_Z[it.row]);
      scaleV.set(it.x1 - it.x0, 1, 1);
      hit.setMatrixAt(i, matrix.compose(position, identity, scaleV));
    });
    hit.instanceMatrix.needsUpdate = true;
    hit.computeBoundingSphere();
  }, [layout]);

  // Set the blocks where they belong now, then keep the frames coming while anything moves.
  const running = useRef(false);
  useLayoutEffect(() => {
    const moving = apply(performance.now());
    if (moving && !running.current) {
      running.current = true;
      motion.begin(key);
    }
    invalidate();
  });
  useFrame(() => {
    const moving = apply(performance.now());
    if (moving && !running.current) {
      running.current = true;
      motion.begin(key);
    } else if (!moving && running.current) {
      running.current = false;
      motion.end(key);
    }
  });
  useEffect(() => () => motion.end(key), [motion, key]);

  // The resting set tells the table where its blocks are, for the tooltip.
  useEffect(() => {
    if (phase === "out") return;
    registerCurrent({
      worldTop: (row, index, out) => {
        const i = layout.items.findIndex((it) => it.row === row && it.index === index);
        const g = labelGroups.current[i];
        const it = layout.items[i];
        if (!g || !it) return false;
        out.set(0, BLOCK.back + 0.02, 0);
        g.localToWorld(out);
        return true;
      },
    });
    return () => registerCurrent(null);
  }, [phase, layout, registerCurrent]);

  const count = layout.items.length;
  return (
    <group ref={root}>
      <instancedMesh ref={visibleMesh} args={[geometry, plaster, count]} frustumCulled={false} />
      {edges.map((e, k) => (
        <primitive key={k} object={e.object} />
      ))}
      {layout.items.map((it, i) => (
        <group
          key={i}
          ref={(el) => {
            labelGroups.current[i] = el;
          }}
        >
          {it.labels.map((l, j) => {
            if (!l.text) return null;
            const [y, z] = onTop(BLOCK, l.u);
            const x = l.span ? l.span / 2 - (it.x1 - it.x0) / 2 : 0;
            return (
              <Label
                key={j}
                fontSize={l.size}
                color={l.color}
                colorRanges={l.ranges}
                anchorX="center"
                anchorY="middle"
                position={[x, y, z]}
                rotation={[slope(BLOCK), 0, 0]}
              >
                {l.text}
              </Label>
            );
          })}
        </group>
      ))}
      {interactive && (
        <instancedMesh
          ref={hitMesh}
          args={[geometry, hitMaterial, count]}
          onPointerMove={(e) => {
            if (e.instanceId === undefined) return;
            e.stopPropagation();
            onPoint(layout.items[e.instanceId], e);
          }}
          onPointerOut={() => onPoint(null)}
        />
      )}
    </group>
  );
}

/* ------------------------------------------------------------------------ */
/* The stick                                                                 */
/* ------------------------------------------------------------------------ */

/**
 * An ink-ruled stick along the front of the table, measured in English rows:
 * 1× where the English row ends, then every half. A pointer marks where the
 * Akan row ends, with its reading.
 */
function Stick({ layout }: { layout: Layout }) {
  const plaster = usePlaster();
  const ref = useRef<Group>(null);
  const unit = layout.englishLength;
  const end = Math.min(TABLE.length / 2 - 0.06, RUN_START + Math.max(layout.akanLength, unit) + 0.22);
  const reading = RUN_START + layout.akanLength;

  const { geometry, edges, ticks } = useMemo(() => {
    const length = end - RUN_START;
    const g = wedge(STICK.depth, STICK.front, STICK.back);
    g.scale(length, 1, 1).translate(RUN_START + length / 2, 0, 0);
    const outline = geometryEdges(g, 25);
    const ticks: { x: number; major: boolean; whole: number | null }[] = [];
    for (let k = 1; RUN_START + (k * unit) / 2 <= end - 0.02; k++) {
      ticks.push({ x: RUN_START + (k * unit) / 2, major: k % 2 === 0, whole: k % 2 === 0 ? k / 2 : null });
    }
    // Each tick is a line across the stick's sloping top: all the way for whole numbers, half way for halves.
    const lines: number[] = [];
    const at = (u: number) => onTop(STICK, u);
    for (const t of ticks) {
      const [y0, z0] = at(0.02);
      const [y1, z1] = at(t.major ? 0.98 : 0.5);
      lines.push(t.x, y0, z0, t.x, y1, z1);
    }
    // The start of the measure.
    const [ys0, zs0] = at(0.02);
    const [ys1, zs1] = at(0.98);
    lines.push(RUN_START, ys0, zs0, RUN_START, ys1, zs1);
    return { geometry: g, edges: [...outline, ...lines], ticks };
  }, [end, unit]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useLayoutEffect(() => {
    if (ref.current) setMoving(ref.current);
  });

  const pointer = useMemo(() => {
    const [y, z] = onTop(STICK, 0.02);
    const g = new BufferGeometry();
    g.setAttribute(
      "position",
      new BufferAttribute(new Float32Array([0, y + 0.002, z + 0.03, -0.03, y + 0.002, z + 0.075, 0.03, y + 0.002, z + 0.075]), 3),
    );
    g.computeVertexNormals();
    return { geometry: g, material: new MeshBasicMaterial({ color: INK }) };
  }, []);
  useEffect(
    () => () => {
      pointer.geometry.dispose();
      pointer.material.dispose();
    },
    [pointer],
  );

  const [ly, lz] = onTop(STICK, 0.62);
  return (
    <group ref={ref} position={[0, TABLE.height + GAP, STICK_Z]}>
      <mesh geometry={geometry} material={plaster} />
      <InkEdges positions={edges} />
      {ticks
        .filter((t) => t.whole !== null && Math.abs(t.x - reading) > 0.3)
        .map((t) => (
          <Label
            key={t.x}
            fontSize={0.09}
            color={MUTED}
            anchorX="center"
            anchorY="middle"
            position={[t.x, ly, lz]}
            rotation={[slope(STICK), 0, 0]}
          >
            {`${t.whole}×`}
          </Label>
        ))}
      {/* The reading: where the Akan row ends. */}
      <group position={[reading, 0, 0]}>
        <mesh geometry={pointer.geometry} material={pointer.material} />
        <Label
          fontSize={0.11}
          color={INK}
          anchorX="center"
          anchorY="middle"
          position={[0, ly, lz]}
          rotation={[slope(STICK), 0, 0]}
        >
          {`${layout.ratio.toFixed(1)}×`}
        </Label>
      </group>
    </group>
  );
}

/* ------------------------------------------------------------------------ */
/* The table                                                                 */
/* ------------------------------------------------------------------------ */

function Table({ modelName }: { modelName: string }) {
  const plaster = usePlaster();
  const { geometry, edges } = useMemo(() => {
    const top = new BoxGeometry(TABLE.length, TABLE.top, TABLE.width).translate(0, GAP + TABLE.height - TABLE.top / 2, 0);
    const legs = [-1, 1].map((s) =>
      new BoxGeometry(0.06, TABLE.height - TABLE.top - GAP, TABLE.width * 0.8).translate(
        s * (TABLE.length / 2 - 0.35),
        GAP + (TABLE.height - TABLE.top - GAP) / 2,
        0,
      ),
    );
    const names = (["english", "akan"] as const).map((row) =>
      wedge(BLOCK.depth, BLOCK.front, BLOCK.back)
        .scale(NAME.to - NAME.from, 1, 1)
        .translate((NAME.from + NAME.to) / 2, TABLE.height + GAP, ROW_Z[row]),
    );
    const parts = [top, ...legs, ...names].map((g) => {
      const flat = g.index ? g.toNonIndexed() : g;
      if (flat !== g) g.dispose();
      for (const name of Object.keys(flat.attributes)) if (name !== "position" && name !== "normal") flat.deleteAttribute(name);
      return flat;
    });
    const geometry = mergeGeometries(parts);
    const edges = parts.flatMap((g) => geometryEdges(g, 25));
    parts.forEach((g) => g.dispose());
    return { geometry, edges };
  }, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const [y, z] = onTop(BLOCK, 0.5);
  return (
    <group>
      <mesh geometry={geometry} material={plaster} />
      <InkEdges positions={edges} />
      {(
        [
          ["english", "English"],
          ["akan", modelName],
        ] as const
      ).map(([row, text]) => (
        <Label
          key={row}
          fontSize={0.1}
          color={INK}
          anchorX="center"
          anchorY="middle"
          position={[(NAME.from + NAME.to) / 2, TABLE.height + GAP + y, ROW_Z[row] + z]}
          rotation={[slope(BLOCK), 0, 0]}
        >
          {text}
        </Label>
      ))}
    </group>
  );
}

/* ------------------------------------------------------------------------ */
/* The exhibit                                                               */
/* ------------------------------------------------------------------------ */

interface SetEntry {
  layout: Layout;
  phase: Phase;
  start: number;
}

export function TokenRows({ bay, active, reduceMotion }: ExhibitProps) {
  const [bridge, setBridge] = usePanelBridge("token-tax");
  const transitioning = useLab((s) => s.transitioning);
  const invalidate = useThree((s) => s.invalidate);
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);

  // The exhibit's frame: x along the table (screen left to right), y up, z towards the visitor.
  const frame = useMemo(() => {
    const along = new Vector3(0, 0, bay.side);
    const towards = new Vector3(-bay.side, 0, 0);
    const q = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(along, new Vector3(0, 1, 0), towards));
    return { position: new Vector3(bay.center.x - bay.side * 0.05, FLOOR_Y, bay.center.z), quaternion: q };
  }, [bay]);

  const layout = useMemo(() => buildLayout(bridge.sentence, bridge.model), [bridge.sentence, bridge.model]);
  const [sets, setSets] = useState<SetEntry[]>(() => [{ layout, phase: "rest", start: 0 }]);

  // A new sentence or tokenizer: the old blocks drop out, the new ones drop in.
  useEffect(() => {
    setSets((prev) => {
      const current = prev.filter((s) => s.phase !== "out");
      if (current.some((s) => s.layout.key === layout.key)) return prev;
      if (reduceMotion) return [{ layout, phase: "rest", start: 0 }];
      const now = performance.now();
      return [...current.map((s) => ({ ...s, phase: "out" as const, start: now })), { layout, phase: "in", start: now }];
    });
  }, [layout, reduceMotion]);

  // Sets that have dropped out are removed; one that has dropped in comes to rest.
  useEffect(() => {
    const longest = (s: SetEntry) =>
      (s.phase === "in" ? DROP.inDelay + DROP.inMs : DROP.outMs) * timeScale() +
      s.layout.items.reduce((m, it) => Math.max(m, it.column), 0) * DROP.stagger * timeScale();
    const pending = sets.filter((s) => s.phase !== "rest");
    if (!pending.length) return;
    const wait = Math.max(...pending.map((s) => s.start + longest(s) - performance.now())) + 40;
    const id = setTimeout(() => {
      setSets((prev) => prev.filter((s) => s.phase !== "out").map((s) => ({ ...s, phase: "rest" as const })));
      invalidate();
    }, Math.max(0, wait));
    return () => clearTimeout(id);
  }, [sets, invalidate]);

  // The block pointed at or focused, in the panel or here, is lifted.
  const lifted = useRef<{ row: Row; index: number } | null>(null);
  lifted.current = bridge.focus ? { row: bridge.focus.row, index: bridge.focus.index } : null;
  useEffect(() => invalidate(), [bridge.focus, invalidate]);

  // Pointing at a block here: lift it, mark it in the panel, and name it in the tooltip at the pointer.
  const onPoint = (item: Item | null, e?: ThreeEvent<PointerEvent>) => {
    const hover = useHover.getState();
    const focus = useBridgeStore.getState().state["token-tax"].focus;
    if (!item || !active) {
      if (focus?.from === "model") setBridge({ focus: null });
      gl.domElement.style.cursor = "";
      hover.hide(bay.index);
      return;
    }
    if (!focus || focus.from !== "model" || focus.row !== item.row || focus.index !== item.index) {
      setBridge({ focus: { row: item.row, index: item.index, from: "model" } });
    }
    if (e && e.nativeEvent.pointerType !== "touch") {
      hover.show(bay.index, e.nativeEvent.clientX, e.nativeEvent.clientY, tokenTip(item.block));
    }
  };

  // Focus from the panel: the tooltip stands over the lifted block.
  const current = useRef<{ worldTop: (row: Row, index: number, out: Vector3) => boolean } | null>(null);
  const registerCurrent = useMemo(
    () => (api: typeof current.current) => {
      current.current = api;
    },
    [],
  );
  const tip = useMemo(() => new Vector3(), []);
  const shownFor = useRef<string | null>(null);
  useFrame(() => {
    const focus = useBridgeStore.getState().state["token-tax"].focus;
    if (!focus || focus.from !== "panel" || !active || transitioning) {
      if (shownFor.current) {
        useHover.getState().hide(bay.index);
        shownFor.current = null;
      }
      return;
    }
    if (!current.current?.worldTop(focus.row, focus.index, tip)) return;
    const item = layout.items.find((it) => it.row === focus.row && it.index === focus.index);
    if (!item) return;
    tip.project(camera);
    const rect = gl.domElement.getBoundingClientRect();
    const x = rect.left + ((tip.x + 1) / 2) * rect.width;
    const y = rect.top + ((1 - tip.y) / 2) * rect.height;
    useHover.getState().show(bay.index, x, y, tokenTip(item.block), "above");
    shownFor.current = `${focus.row}-${focus.index}`;
  });
  useEffect(() => invalidate(), [bridge.focus, active, invalidate]);

  return (
    <group position={frame.position} quaternion={frame.quaternion}>
      <Table modelName={layout.modelName} />
      {/* The stick reads the blocks on the table: the old ones until the new ones have landed. */}
      <Stick layout={(sets.find((s) => s.phase === "rest") ?? sets.find((s) => s.phase === "out"))?.layout ?? layout} />
      {sets.map((s) => (
        <BlockSet
          key={`${s.layout.key}-${s.start}`}
          layout={s.layout}
          phase={s.phase}
          start={s.start}
          lifted={lifted}
          reduceMotion={reduceMotion}
          interactive={s.phase !== "out" && active}
          onPoint={onPoint}
          registerCurrent={registerCurrent}
        />
      ))}
    </group>
  );
}

/** What a walking visitor can't pass through: the table (its frame sits 5 cm towards the corridor). */
export function footprint(bay: Bay): Obstacle[] {
  return [frameRect(bay, -TABLE.length / 2, TABLE.length / 2, 0.05 - TABLE.width / 2, 0.05 + TABLE.width / 2)];
}
