"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Matrix4,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Shape,
  SphereGeometry,
  Vector3,
  type Group,
  type Object3D,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  continuumMorphSamples,
  continuumVarieties,
  tonalMinimalPairs,
  type ContinuumMorphSample,
} from "@/lib/constants/lab-data";
import { describeContour } from "../../_lib/contour";
import { playTone, toneContour } from "../../_lib/continuum";
import { flipCount, flipProgress, planMorph, type MorphPlan } from "../../_lib/morph";
import { usePanelBridge } from "../../_lib/panel-bridge";
import { TONE_DURATION } from "../../_lib/tone-synth";
import { FLOOR_Y, GAP, getLayout, LINE_Y, terrainHeight, WALL_T, BAY_DEPTH, CORRIDOR_HALF } from "../layout";
import { InkEdges, geometryEdges, usePlaster } from "../ink";
import { Label } from "../label";
import { useMotion } from "../motion";
import { setMoving } from "../moving";
import { useHover } from "../hover";
import { wasDrag } from "../pointer";
import { measureLetters } from "../measure";
import { INK, MUTED, PLASTER, PLASTER_ROUGHNESS } from "../theme";
import { timeScale } from "../dev-time";
import type { ExhibitProps } from "./types";

/**
 * Station 2, the dialect continuum. In this bay the ink line runs over a low
 * terrain with five raised places, Akuapem to Pidgin, each with a label stone.
 * A marker stands at the chosen variety and glides along the line to another;
 * above the line, the chosen word morphs letter by letter as the marker passes
 * each place. On the back wall, the tone pairs are ribbons shaped by their pitch:
 * play one and a bead runs along it in time with the sound.
 *
 * Everything here is driven by the station's shared state (usePanelBridge
 * "continuum"), so the panel's controls and the model always agree.
 */

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const varietyIndex = (id: string) => Math.max(0, continuumVarieties.findIndex((v) => v.id === id));

/** The marker glides this long per place it passes, within these bounds. */
const GLIDE_PER_PLACE_MS = 420;
const GLIDE_MIN_MS = 520;
const GLIDE_MAX_MS = 1500;

/* ------------------------------------------------------------------------ */
/* Where things go                                                           */
/* ------------------------------------------------------------------------ */

function useGeometryPlan(bayIndex: number) {
  return useMemo(() => {
    const { continuum, poses, curve } = getLayout();
    const camera = poses[bayIndex].position;
    const places = continuum.points;
    // From each place, the direction towards the visitor at the station, along the floor.
    const towards = (p: Vector3) => new Vector3(camera.x - p.x, 0, camera.z - p.z).normalize();
    const faceY = (p: Vector3) => Math.atan2(camera.x - p.x, camera.z - p.z);
    const middle = places[2];
    // Low over the line: seen from the station, the word sits below the ribbons on the back wall.
    const wordAnchor = new Vector3(middle.x, FLOOR_Y + terrainHeight(middle.x, middle.z) + 0.58, middle.z);
    const wordPitch = Math.atan2(camera.y - wordAnchor.y, new Vector3(camera.x - wordAnchor.x, 0, camera.z - wordAnchor.z).length());
    return {
      camera,
      curve,
      places,
      placeU: continuum.u,
      /**
       * Label stones stand in front of their place, low, their faces leaning back
       * to the visitor's eye. Seen from the station, the line of sight over a
       * stone still clears the place behind it, so the rise and the marker show.
       */
      stones: places.map((p) => ({ position: p.clone().addScaledVector(towards(p), 1.1).setY(FLOOR_Y + GAP), rotationY: faceY(p) })),
      wordAnchor,
      wordRotation: [-wordPitch, faceY(wordAnchor), 0] as [number, number, number],
    };
  }, [bayIndex]);
}

/** The point on the line at continuous place position s (0 = Akuapem … 4 = Pidgin). */
function linePoint(placeU: number[], s: number, out: Vector3) {
  const { curve } = getLayout();
  const i = Math.min(Math.floor(s), placeU.length - 2);
  const f = Math.min(Math.max(s - i, 0), 1);
  curve.getPointAt(placeU[i] + (placeU[i + 1] - placeU[i]) * f, out);
  return out.setY(LINE_Y + terrainHeight(out.x, out.z));
}

/* ------------------------------------------------------------------------ */
/* Terrain                                                                   */
/* ------------------------------------------------------------------------ */

const TERRAIN_BOUNDS = { minX: -7.0, maxX: -2.25, minZ: -11.1, maxZ: -4.85, step: 0.05 };
const CONTOURS = [0.035, 0.08, 0.125, 0.17, 0.215];

/** The terrain as a mesh over the bay floor (only where it rises), and its contour lines in ink. */
function buildTerrain() {
  const { minX, maxX, minZ, maxZ, step } = TERRAIN_BOUNDS;
  const nx = Math.round((maxX - minX) / step);
  const nz = Math.round((maxZ - minZ) / step);
  const h: number[][] = [];
  for (let i = 0; i <= nx; i++) {
    h.push([]);
    for (let j = 0; j <= nz; j++) h[i].push(terrainHeight(minX + i * step, minZ + j * step));
  }

  const positions: number[] = [];
  const index: number[] = [];
  const ids = new Map<number, number>();
  const vertex = (i: number, j: number) => {
    const key = i * (nz + 1) + j;
    let id = ids.get(key);
    if (id === undefined) {
      id = positions.length / 3;
      ids.set(key, id);
      positions.push(minX + i * step, FLOOR_Y + 0.001 + h[i][j], minZ + j * step);
    }
    return id;
  };
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz; j++) {
      // The whole area, flat parts included: flat, it sits a hair below the baked
      // shadows (FLOOR_Y + 0.002), so they show on it; where it rises it rises above
      // them, along a smooth line rather than the edge of a grid cell.
      const a = vertex(i, j);
      const b = vertex(i + 1, j);
      const c = vertex(i, j + 1);
      const d = vertex(i + 1, j + 1);
      index.push(a, c, b, b, c, d);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();

  // Contour lines by marching squares, drawn a hair above the surface.
  const lines: number[] = [];
  const lerp = (a: number, b: number, level: number) => (level - a) / (b - a);
  for (const level of CONTOURS) {
    const y = FLOOR_Y + level + 0.004;
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < nz; j++) {
        const v = [h[i][j], h[i + 1][j], h[i + 1][j + 1], h[i][j + 1]];
        const x0 = minX + i * step;
        const z0 = minZ + j * step;
        // Crossings on each edge of the cell, in order: bottom, right, top, left.
        const cross: [number, number][] = [];
        const edges: [number, number, number, number, number, number][] = [
          [0, 1, x0, z0, x0 + step, z0],
          [1, 2, x0 + step, z0, x0 + step, z0 + step],
          [2, 3, x0 + step, z0 + step, x0, z0 + step],
          [3, 0, x0, z0 + step, x0, z0],
        ];
        for (const [a, b, ax, az, bx, bz] of edges) {
          if ((v[a] < level) !== (v[b] < level)) {
            const t = lerp(v[a], v[b], level);
            cross.push([ax + (bx - ax) * t, az + (bz - az) * t]);
          }
        }
        for (let k = 0; k + 1 < cross.length; k += 2) lines.push(cross[k][0], y, cross[k][1], cross[k + 1][0], y, cross[k + 1][1]);
      }
    }
  }
  return { geometry, lines };
}

function Terrain() {
  const material = useMemo(
    () =>
      // No polygon offset: the floor below already sits back (see usePlaster),
      // and an offset here would hide the contour lines drawn just above it.
      new MeshStandardMaterial({ color: PLASTER, roughness: PLASTER_ROUGHNESS }),
    [],
  );
  const { geometry, lines } = useMemo(buildTerrain, []);
  const ref = useRef<Group>(null);
  useEffect(() => {
    // Part of the floor: it neither casts a baked shadow nor takes clicks (the stones do).
    if (ref.current) setMoving(ref.current);
  }, []);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  return (
    <group ref={ref}>
      <mesh geometry={geometry} material={material} />
      <InkEdges positions={lines} />
    </group>
  );
}

/* ------------------------------------------------------------------------ */
/* Label stones                                                              */
/* ------------------------------------------------------------------------ */

const STONE = { w: 1.2, h: 0.42, d: 0.3, top: 0.15 };
/** The front face leans back, towards the visitor's eye. */
const STONE_LEAN = Math.atan2(STONE.d - STONE.top, STONE.h);
/** The leaning face's height, along its slope. */
const FACE_H = Math.hypot(STONE.h, STONE.d - STONE.top);

function stoneGeometry(): BufferGeometry {
  const g = new BoxGeometry(STONE.w, STONE.h, STONE.d).translate(0, STONE.h / 2, 0);
  const pos = g.getAttribute("position") as BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    if (pos.getY(i) > STONE.h / 2 && pos.getZ(i) > 0) pos.setZ(i, STONE.d / 2 - (STONE.d - STONE.top));
  }
  g.computeVertexNormals();
  return g;
}

/** "Eastern Region (Akropong, Mountains)" → "Eastern Region": the full region is in the panel. */
const shortRegion = (region: string) => region.split("(")[0].trim();

function Stones({
  plan,
  active,
  bayIndex,
  onChoose,
  chosen,
}: {
  plan: ReturnType<typeof useGeometryPlan>;
  active: boolean;
  bayIndex: number;
  onChoose: (i: number) => void;
  chosen: number;
}) {
  const plaster = usePlaster();
  const { geometry, edges } = useMemo(() => {
    const parts = plan.stones.map(({ position, rotationY }) =>
      stoneGeometry()
        .rotateY(rotationY)
        .translate(position.x, position.y, position.z)
        .toNonIndexed(),
    );
    const geometry = mergeGeometries(parts);
    const edges = parts.flatMap((g) => geometryEdges(g, 25));
    parts.forEach((g) => g.dispose());
    return { geometry, edges };
  }, [plan]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  // The foot of the stone's leaning face; labels are laid out up its slope from there.
  const face = [0, 0, STONE.d / 2 + 0.004] as [number, number, number];

  return (
    <group>
      <mesh geometry={geometry} material={plaster} />
      <InkEdges positions={edges} />
      {plan.stones.map(({ position, rotationY }, i) => {
        const v = continuumVarieties[i];
        const pointer = {
          onClick: (e: ThreeEvent<MouseEvent>) => {
            if (!active || wasDrag(e)) return;
            e.stopPropagation();
            onChoose(i);
          },
          onPointerMove: (e: ThreeEvent<PointerEvent>) => {
            if (!active || e.nativeEvent.pointerType === "touch") return;
            e.stopPropagation();
            useHover.getState().show(bayIndex, e.nativeEvent.clientX, e.nativeEvent.clientY, `${v.label} · ISO ${v.isoCode}`);
          },
        };
        return (
          <group key={v.id} position={position} rotation={[0, rotationY, 0]}>
            {/* An invisible box over the stone, so it can be clicked and pointed at. */}
            <mesh {...pointer} position={[0, STONE.h / 2, 0]} visible={false}>
              <boxGeometry args={[STONE.w, STONE.h, STONE.d]} />
            </mesh>
            <group rotation={[-STONE_LEAN, 0, 0]} position={face}>
              <Label
                // As large as fits on one line (Noto Sans averages about 0.53 em a character).
                fontSize={Math.min(0.11, (STONE.w - 0.08) / (0.53 * v.label.length))}
                color={INK}
                anchorX="center"
                anchorY="middle"
                whiteSpace="nowrap"
                position={[0, FACE_H * 0.8, 0]}
              >
                {v.label}
              </Label>
              <Label
                fontSize={0.078}
                lineHeight={1.12}
                color={MUTED}
                anchorX="center"
                anchorY="middle"
                maxWidth={STONE.w - 0.1}
                textAlign="center"
                position={[0, FACE_H * 0.47, 0]}
              >
                {shortRegion(v.region)}
              </Label>
              <Label fontSize={0.078} color={i === chosen ? INK : MUTED} anchorX="center" anchorY="middle" position={[0, FACE_H * 0.15, 0]}>
                {`ISO ${v.isoCode}`}
              </Label>
            </group>
          </group>
        );
      })}
    </group>
  );
}

/* ------------------------------------------------------------------------ */
/* The marker, and the word above the line                                   */
/* ------------------------------------------------------------------------ */

const MARKER = { stem: 0.36, head: 0.05 };

function Marker({ position }: { position: React.RefObject<Vector3> }) {
  const ref = useRef<Group>(null);
  const { geometry, material } = useMemo(() => {
    const stem = new CylinderGeometry(0.011, 0.011, MARKER.stem, 10).translate(0, MARKER.stem / 2, 0);
    const head = new SphereGeometry(MARKER.head, 20, 14).translate(0, MARKER.stem + MARKER.head * 0.6, 0);
    const foot = new CylinderGeometry(0.05, 0.05, 0.006, 24).translate(0, 0.003, 0);
    const geometry = mergeGeometries([stem.toNonIndexed(), head.toNonIndexed(), foot.toNonIndexed()]);
    [stem, head, foot].forEach((g) => g.dispose());
    return { geometry, material: new MeshBasicMaterial({ color: INK }) };
  }, []);
  useEffect(() => {
    if (ref.current) setMoving(ref.current);
  }, []);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  useFrame(() => {
    if (ref.current && position.current) ref.current.position.copy(position.current);
  });
  return (
    <group ref={ref}>
      <mesh geometry={geometry} material={material} />
    </group>
  );
}

const WORD_SIZE = 0.26;
const IPA_SIZE = 0.12;
const FLIP_AXIS = 0.36; // the letters turn about a line this far up the letter, in ems

/**
 * One word's letters for every step, made once when the word is chosen so nothing
 * has to be typeset while it moves. Each frame shows the step the marker is in:
 * shared letters stay put, the others turn over in reading order as the marker goes.
 */
function WordLetters({
  sample,
  plan,
  progress,
  current,
  ipa,
  reduceMotion,
  onReady,
}: {
  sample: ContinuumMorphSample;
  plan: MorphPlan;
  progress: React.RefObject<number>;
  current: boolean;
  ipa: boolean;
  reduceMotion: boolean;
  onReady: () => void;
}) {
  const groups = useRef<(Group | null)[][]>([]);
  const shown = useRef<boolean[][]>([]);
  const ipaShown = useRef<number>(-1);
  // drei's <Text> re-syncs after every render, so count each letter once.
  const synced = useRef(new Set<string>());
  const readied = useRef(false);
  const root = useRef<Group>(null);
  const live = useRef({ current, ipa, reduceMotion });
  live.current = { current, ipa, reduceMotion };
  const invalidate = useThree((s) => s.invalidate);

  // The view only draws when asked. Becoming the word on show (or the IPA being turned on or off)
  // happens in a React commit after the frame that was asked for, so ask for one more: without
  // it a newly chosen word stayed undrawn, the old one gone, until something else moved.
  useLayoutEffect(() => {
    // Lay the letters out now, so the very next frame shows this word (no blank frame between words).
    update.current();
    invalidate();
  }, [current, ipa, invalidate]);

  // Two letter slots per column: the letter before the step and the one after.
  const slots = useMemo(
    () =>
      plan.steps.map((step) =>
        step.flatMap((col, c) =>
          (["from", "to"] as const)
            .filter((side) => (col[side] ?? "").trim() !== "" && !(side === "to" && col.order < 0))
            .map((side) => ({ c, side, letter: col[side] as string })),
        ),
      ),
    [plan],
  );
  const total = slots.reduce((n, s) => n + s.length, 0) + continuumVarieties.length;
  useEffect(() => {
    if (root.current) setMoving(root.current);
  });

  const onSync = (key: string) => () => {
    synced.current.add(key);
    if (!readied.current && synced.current.size === total) {
      readied.current = true;
      onReady();
    }
  };

  /** Places and shows the letters for the marker's position. Returns whether what's shown changed. */
  const update = useRef<() => boolean>(() => false);
  update.current = () => {
    let changed = false;
    const setShown = (k: number, n: number, value: boolean) => {
      if (shown.current[k][n] !== value) changed = true;
      shown.current[k][n] = value;
    };
    const s = Math.min(Math.max(progress.current ?? 0, 0), plan.steps.length);
    const j = Math.min(Math.floor(s), plan.steps.length - 1);
    let p = s - j;
    if (live.current.reduceMotion) p = p < 0.5 ? 0 : 1;
    const eased = p * p * (3 - 2 * p);
    const step = plan.steps[j];
    const count = flipCount(step);
    plan.steps.forEach((st, k) => {
      slots[k].forEach((slot, n) => {
        const g = groups.current[k]?.[n];
        if (!g) return;
        const show = live.current.current && k === j;
        if (!show) {
          setShown(k, n, false);
          return;
        }
        const col = st[slot.c];
        const q = col.order < 0 ? 0 : flipProgress(col.order, count, p);
        g.position.x = (col.xFrom + (col.xTo - col.xFrom) * eased) * WORD_SIZE;
        if (slot.side === "from") {
          setShown(k, n, q < 0.5);
          g.rotation.x = q * Math.PI;
        } else {
          setShown(k, n, q >= 0.5);
          g.rotation.x = -(1 - q) * Math.PI;
        }
      });
    });
    const ipaNow = live.current.current && live.current.ipa ? j + (p >= 0.5 ? 1 : 0) : -1;
    if (ipaNow !== ipaShown.current) changed = true;
    ipaShown.current = ipaNow;
    return changed;
  };

  // Which letters are legible is decided by the ReadabilityPass, which can run before this in a
  // frame (this word mounts later than it). If this frame changed what's shown, draw one more,
  // so the last frame of a change shows its final letters rather than the ones before.
  useFrame(() => {
    if (update.current()) invalidate();
  });

  return (
    <group ref={root}>
      {slots.map((stepSlots, k) =>
        stepSlots.map((slot, n) => {
          shown.current[k] ??= [];
          shown.current[k][n] ??= false;
          return (
            <group
              key={`${k}-${n}`}
              ref={(el) => {
                (groups.current[k] ??= [])[n] = el;
              }}
              position={[0, FLIP_AXIS * WORD_SIZE, 0]}
            >
              <Label
                fontSize={WORD_SIZE}
                color={INK}
                anchorX="center"
                anchorY="bottom-baseline"
                position={[0, -FLIP_AXIS * WORD_SIZE, 0]}
                shownWhen={() => shown.current[k]?.[n] ?? false}
                onSync={onSync(`${k}-${n}`)}
              >
                {slot.letter}
              </Label>
            </group>
          );
        }),
      )}
      {continuumVarieties.map((v, i) => (
        <Label
          key={v.id}
          fontSize={IPA_SIZE}
          color={MUTED}
          anchorX="center"
          anchorY="top"
          position={[0, -0.09, 0]}
          shownWhen={() => ipaShown.current === i}
          onSync={onSync(`ipa-${i}`)}
        >
          {sample[v.id].ipa}
        </Label>
      ))}
    </group>
  );
}

/** The chosen word over the line. A newly chosen word replaces the old one only once it's ready, so nothing blinks. */
function FloatingWord({
  wordId,
  progress,
  ipa,
  reduceMotion,
  anchor,
  rotation,
}: {
  wordId: string;
  progress: React.RefObject<number>;
  ipa: boolean;
  reduceMotion: boolean;
  anchor: Vector3;
  rotation: [number, number, number];
}) {
  const [shown, setShown] = useState(wordId);
  const [plans, setPlans] = useState<Record<string, MorphPlan>>({});
  const invalidate = useThree((s) => s.invalidate);

  useEffect(() => {
    if (plans[wordId]) return;
    const sample = continuumMorphSamples.find((s) => s.id === wordId);
    if (!sample) return;
    const forms = continuumVarieties.map((v) => sample[v.id].text);
    let cancelled = false;
    Promise.all(forms.map(measureLetters)).then((boxes) => {
      if (!cancelled) setPlans((prev) => ({ ...prev, [wordId]: planMorph(forms, boxes) }));
    });
    return () => {
      cancelled = true;
    };
  }, [wordId, plans]);

  const ids = Array.from(new Set([shown, wordId])).filter((id) => plans[id]);
  return (
    <group position={anchor} rotation={rotation} rotation-order="YXZ">
      {ids.map((id) => {
        const sample = continuumMorphSamples.find((s) => s.id === id)!;
        return (
          <WordLetters
            key={id}
            sample={sample}
            plan={plans[id]}
            progress={progress}
            current={id === shown}
            ipa={ipa}
            reduceMotion={reduceMotion}
            onReady={() => {
              if (id === wordId) {
                setShown(id);
                invalidate();
              }
            }}
          />
        );
      })}
    </group>
  );
}

/* ------------------------------------------------------------------------ */
/* Tone ribbons                                                              */
/* ------------------------------------------------------------------------ */

const RIBBON = { length: 0.8, gap: 0.26, band: 0.065, depth: 0.075, base: 0.6, rise: 0.62 };
/** The stretch of the back wall the ribbons use, centred on this z: the part of the wall in view from the station. */
const RIBBONS_CENTRE_Z = -8.55;

/** Where each ribbon starts on the back wall, and which way time runs (screen left to right). */
function ribbonFrame(bayIndex: number, i: number) {
  const bay = getLayout().bays[bayIndex];
  const wallFace = bay.side * (CORRIDOR_HALF + BAY_DEPTH - WALL_T);
  const n = tonalMinimalPairs.length;
  const total = n * RIBBON.length + (n - 1) * RIBBON.gap;
  // A left-hand bay is seen looking -x, so screen-right runs along -z.
  const timeDir = new Vector3(0, 0, bay.side === -1 ? -1 : 1);
  const start = new Vector3(wallFace, FLOOR_Y + RIBBON.base, RIBBONS_CENTRE_Z).addScaledVector(timeDir, -total / 2 + i * (RIBBON.length + RIBBON.gap));
  const out = new Vector3(-bay.side, 0, 0); // away from the wall, into the bay
  return { start, timeDir, out };
}

function ribbonGeometry(word: string): BufferGeometry {
  const contour = toneContour(word);
  const shape = new Shape();
  const n = contour.length;
  const x = (k: number) => (k / (n - 1)) * RIBBON.length;
  const y = (k: number) => contour[k] * RIBBON.rise;
  shape.moveTo(x(0), y(0) + RIBBON.band / 2);
  for (let k = 1; k < n; k++) shape.lineTo(x(k), y(k) + RIBBON.band / 2);
  for (let k = n - 1; k >= 0; k--) shape.lineTo(x(k), y(k) - RIBBON.band / 2);
  shape.closePath();
  return new ExtrudeGeometry(shape, { depth: RIBBON.depth, bevelEnabled: false });
}

function Ribbons({ bayIndex, active, reduceMotion }: { bayIndex: number; active: boolean; reduceMotion: boolean }) {
  const [bridge] = usePanelBridge("continuum");
  const plaster = usePlaster();
  const motion = useMotion();
  const invalidate = useThree((s) => s.invalidate);
  const bead = useRef<Object3D>(null);

  const ribbons = useMemo(
    () =>
      tonalMinimalPairs.map((pair, i) => {
        const { start, timeDir, out } = ribbonFrame(bayIndex, i);
        const basis = new Matrix4().makeBasis(timeDir, new Vector3(0, 1, 0), out).setPosition(start);
        const geometry = ribbonGeometry(pair.word).applyMatrix4(basis);
        return {
          pair,
          start,
          timeDir,
          out,
          geometry,
          edges: geometryEdges(geometry, 30),
          melody: pair.toneMelody.match(/\(([HL]+)\)/)?.[1] ?? "",
          description: describeContour(pair.pitchCurve, pair.toneMelody),
        };
      }),
    [bayIndex],
  );
  useEffect(() => () => ribbons.forEach((r) => r.geometry.dispose()), [ribbons]);

  const beadParts = useMemo(() => ({ geometry: new SphereGeometry(0.046, 18, 12), material: new MeshBasicMaterial({ color: INK }) }), []);
  useEffect(() => {
    if (bead.current) setMoving(bead.current);
    return () => {
      beadParts.geometry.dispose();
      beadParts.material.dispose();
    };
  }, [beadParts]);

  // While a tone sounds, the bead travels its ribbon in time with it.
  const playing = bridge.playing;
  useEffect(() => {
    if (!playing || reduceMotion) return;
    motion.begin("tone");
    const end = setTimeout(
      () => motion.end("tone"),
      Math.max(0, playing.startsAt - performance.now()) + TONE_DURATION * 1000 * timeScale() + 200,
    );
    return () => {
      clearTimeout(end);
      motion.end("tone");
      invalidate();
    };
  }, [playing, reduceMotion, motion, invalidate]);

  useFrame(() => {
    const b = bead.current;
    if (!b) return;
    const r = playing && !reduceMotion ? ribbons.find((x) => x.pair.word === playing.tone) : undefined;
    if (!r || !playing) {
      b.visible = false;
      return;
    }
    const t = Math.min(Math.max((performance.now() - playing.startsAt) / (TONE_DURATION * 1000 * timeScale()), 0), 1);
    const contour = toneContour(r.pair.word);
    const k = t * (contour.length - 1);
    const lo = Math.floor(k);
    const pitch = contour[lo] + (contour[Math.min(lo + 1, contour.length - 1)] - contour[lo]) * (k - lo);
    b.position
      .copy(r.start)
      .addScaledVector(r.timeDir, t * RIBBON.length)
      .addScaledVector(new Vector3(0, 1, 0), pitch * RIBBON.rise)
      .addScaledVector(r.out, RIBBON.depth + 0.03);
    b.visible = true;
  });

  return (
    <group>
      {ribbons.map((r) => {
        const chosen = r.pair.word === bridge.tone;
        const sounding = playing?.tone === r.pair.word;
        const labelAt = r.start.clone().addScaledVector(r.timeDir, RIBBON.length / 2).addScaledVector(r.out, 0.004);
        labelAt.y = FLOOR_Y + RIBBON.base + RIBBON.rise + 0.12;
        const faceY = Math.atan2(r.out.x, r.out.z);
        return (
          <group key={r.pair.word}>
            <mesh
              geometry={r.geometry}
              material={plaster}
              onClick={(e) => {
                if (!active || wasDrag(e)) return;
                e.stopPropagation();
                void playTone(r.pair.word);
              }}
              onPointerMove={(e) => {
                if (!active || e.nativeEvent.pointerType === "touch") return;
                e.stopPropagation();
                useHover
                  .getState()
                  .show(bayIndex, e.nativeEvent.clientX, e.nativeEvent.clientY, `Play ${r.pair.word} · ${r.description}`);
              }}
            />
            {/* The chosen ribbon is drawn with a heavier line; with Reduce Motion, so is one that is sounding. */}
            <InkEdges positions={r.edges} width={chosen || (sounding && reduceMotion) ? 2 : 1} />
            <group position={labelAt} rotation={[0, faceY, 0]}>
              <Label
                fontSize={0.125}
                color={INK}
                anchorX="center"
                anchorY="bottom-baseline"
                colorRanges={{ 0: INK, [r.pair.word.length]: MUTED }}
              >
                {`${r.pair.word} ${r.melody}`}
              </Label>
            </group>
          </group>
        );
      })}
      <mesh ref={bead} geometry={beadParts.geometry} material={beadParts.material} visible={false} />
    </group>
  );
}

/* ------------------------------------------------------------------------ */
/* The exhibit                                                               */
/* ------------------------------------------------------------------------ */

export function ContinuumLine({ bay, active, reduceMotion }: ExhibitProps) {
  const plan = useGeometryPlan(bay.index);
  const [bridge, setBridge] = usePanelBridge("continuum");
  const motion = useMotion();
  const invalidate = useThree((s) => s.invalidate);

  const target = varietyIndex(bridge.variety);
  // The marker's place as a continuous number (0 = Akuapem … 4 = Pidgin), read by the word each frame.
  const progress = useRef(target);
  const markerAt = useRef(linePoint(plan.placeU, target, new Vector3()));
  const glide = useRef<{ from: number; to: number; start: number; ms: number } | null>(null);

  useEffect(() => {
    if (reduceMotion || progress.current === target) {
      glide.current = null;
      progress.current = target;
      linePoint(plan.placeU, target, markerAt.current);
      motion.end("marker");
      invalidate();
      return;
    }
    const distance = Math.abs(target - progress.current);
    glide.current = {
      from: progress.current,
      to: target,
      start: performance.now(),
      ms: Math.min(GLIDE_MAX_MS, Math.max(GLIDE_MIN_MS, distance * GLIDE_PER_PLACE_MS)) * timeScale(),
    };
    motion.begin("marker");
  }, [target, reduceMotion, plan, motion, invalidate]);
  useEffect(() => () => motion.end("marker"), [motion]);

  useFrame(() => {
    const g = glide.current;
    if (!g) return;
    const t = Math.min((performance.now() - g.start) / g.ms, 1);
    progress.current = g.from + (g.to - g.from) * easeInOut(t);
    linePoint(plan.placeU, progress.current, markerAt.current);
    if (t >= 1) {
      glide.current = null;
      motion.end("marker");
    }
  });

  const choose = (i: number) => setBridge({ variety: continuumVarieties[i].id });

  return (
    <group>
      <Terrain />
      <Stones plan={plan} active={active} bayIndex={bay.index} onChoose={choose} chosen={target} />
      <Marker position={markerAt} />
      <FloatingWord
        wordId={bridge.word}
        progress={progress}
        ipa={bridge.ipa}
        reduceMotion={reduceMotion}
        anchor={plan.wordAnchor}
        rotation={plan.wordRotation}
      />
      <Ribbons bayIndex={bay.index} active={active} reduceMotion={reduceMotion} />
    </group>
  );
}
