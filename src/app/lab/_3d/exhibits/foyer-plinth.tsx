"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Matrix4,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Path,
  PlaneGeometry,
  Shape,
  ShapeGeometry,
  Vector3,
  type Group,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/examples/jsm/lines/LineSegmentsGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { labManifesto } from "@/lib/constants/lab-data";
import { useLab } from "../../_lib/store";
import { getLayout, FLOOR_Y, GAP, LINE_Y } from "../layout";
import { InkEdges, geometryEdges, usePlaster } from "../ink";
import { Label } from "../label";
import { useMotion } from "../motion";
import { setMoving } from "../moving";
import { useHover } from "../hover";
import { GHANA, INK } from "../theme";
import { InkIcon, type InkIconKind } from "./ink-icons";
import { timeScale } from "../dev-time";
import type { ExhibitProps } from "./types";
import type { Obstacle } from "./footprint";

/**
 * Station 1, the foyer. The entrance wall carries the lab's name (building.tsx).
 * In front of it:
 * - the lab's focus areas on plinths, each with its name and an ink icon;
 * - the entrance plinth with a small Ghana flag, which waves twice when you
 *   arrive, like the one beside the signature on the home page (still with Reduce Motion);
 * - a fountain-pen nib on the floor, where the ink line starts.
 */

/** The focus areas that stand on plinths, and their icons. */
const ICONS: Record<string, InkIconKind> = {
  "Orthographic Resilience": "letter",
  "Akan Dialect Continuum": "branch",
  "Pidgin & Contact Varieties": "bubbles",
};

/** The plinths' spots (x into the bay, z along the gallery), left to right as seen from the station. */
const FOCUS_SPOTS: [number, number][] = [
  [5.45, -1.35],
  [5.85, 0.2],
  [6.15, 1.7],
];
const FOCUS_PLINTH = { w: 1.04, h: 0.62, d: 0.62 };
const NAME_SIZE = 0.1;

/* ------------------------------------------------------------------------ */
/* The flag                                                                  */
/* ------------------------------------------------------------------------ */

/** 3:2, like the flag on the home page. */
const FLAG = { w: 0.36, h: 0.24, pole: 0.66, segments: 24 };
/** The home page's wave: 1.4 s, twice. */
const WAVE_S = 1.4;
const WAVES = 2;

/** Close to CSS ease-in-out, which the home page's wave uses between keyframes. */
const easeInOut = (t: number) => t * t * (3 - 2 * t);

type Shape3 = (along: number) => readonly [number, number, number];

/**
 * The flag's shape at `t` seconds into the wave. It follows the home page's
 * keyframes (rest → skewY(-5°) scaleX(.97) → skewY(4°) scaleX(.98) → rest),
 * plus a soft ripple running out from the pole so it reads as cloth in 3D.
 * Returns the offset [out of the flag, up, along] for a point `along` (0..1) from the pole.
 */
function waveAt(t: number): Shape3 {
  if (!(t < WAVE_S * WAVES)) return () => [0, 0, 0];
  const cycle = (t % WAVE_S) / WAVE_S;
  let skew: number;
  let scale: number;
  if (cycle < 0.25) {
    const e = easeInOut(cycle / 0.25);
    skew = -5 * e;
    scale = 1 - 0.03 * e;
  } else if (cycle < 0.75) {
    const e = easeInOut((cycle - 0.25) / 0.5);
    skew = -5 + 9 * e;
    scale = 0.97 + 0.01 * e;
  } else {
    const e = easeInOut((cycle - 0.75) / 0.25);
    skew = 4 - 4 * e;
    scale = 0.98 + 0.02 * e;
  }
  const swell = Math.sin(Math.PI * cycle);
  const tan = Math.tan((skew * Math.PI) / 180);
  return (along) => {
    const d = along * FLAG.w;
    return [0.03 * swell * along * Math.sin(Math.PI * 1.3 * along - Math.PI * 2 * cycle), tan * d, d * (scale - 1)];
  };
}

function starShape(outer: number): Shape {
  const inner = outer * 0.382;
  const shape = new Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  shape.closePath();
  return shape;
}

/**
 * A flat piece of the flag, with its rest shape kept so the wave can be applied
 * afresh each frame. Local axes: x out of the flag, y up, z along it away from the pole.
 */
interface FlagPart {
  geometry: BufferGeometry;
  rest: Float32Array;
  material: MeshBasicMaterial;
}

const part = (geometry: BufferGeometry, color: string): FlagPart => ({
  geometry,
  rest: (geometry.getAttribute("position").array as Float32Array).slice(),
  material: new MeshBasicMaterial({ color, side: DoubleSide }),
});

const stripe = (index: number, color: string) => {
  const h = FLAG.h / 3;
  return part(
    new PlaneGeometry(FLAG.w, h, FLAG.segments, 1).rotateY(Math.PI / 2).translate(0, FLAG.h / 2 - h * (index + 0.5), FLAG.w / 2),
    color,
  );
};

/** The black star, on both faces of the gold stripe. */
const star = (face: 1 | -1) =>
  part(new ShapeGeometry(starShape(FLAG.h / 6), 1).rotateY((face * Math.PI) / 2).translate(face * 0.0015, 0, FLAG.w / 2), GHANA.star);

/** The flag's outline along its four edges, as pairs of points. */
function outline(shape: Shape3): number[] {
  const out: number[] = [];
  const at = (along: number, y: number) => {
    const [dx, dy, dz] = shape(along);
    return [dx, y + dy, along * FLAG.w + dz];
  };
  for (const y of [FLAG.h / 2, -FLAG.h / 2]) {
    for (let i = 0; i < FLAG.segments; i++) out.push(...at(i / FLAG.segments, y), ...at((i + 1) / FLAG.segments, y));
  }
  for (const along of [0, 1]) out.push(...at(along, FLAG.h / 2), ...at(along, -FLAG.h / 2));
  return out;
}

function GhanaFlag({ active, visible, reduceMotion }: { active: boolean; visible: boolean; reduceMotion: boolean }) {
  const bay = getLayout().bays[0];
  const top = bay.plinthTop;
  const motion = useMotion();
  const invalidate = useThree((s) => s.invalidate);
  const size = useThree((s) => s.size);
  const arrivalId = useLab((s) => s.arrival.id);
  const settled = useLab((s) => s.settled);
  const group = useRef<Group>(null);

  // The pole stands near the plinth's back corner; the flag flies down the gallery, over the plinth.
  const pole = useMemo(() => new Vector3(top.x + bay.side * 0.24, top.y, top.z + 0.26), [top, bay.side]);
  const parts = useMemo(() => [stripe(0, GHANA.red), stripe(1, GHANA.gold), stripe(2, GHANA.green), star(1), star(-1)], []);
  const poleMesh = useMemo(
    () => ({
      geometry: new BoxGeometry(0.022, FLAG.pole, 0.022).translate(0, FLAG.pole / 2, -0.011),
      material: new MeshBasicMaterial({ color: INK }),
    }),
    [],
  );
  const line = useMemo(() => {
    const geometry = new LineSegmentsGeometry().setPositions(outline(waveAt(Infinity)));
    const material = new LineMaterial({ color: INK, linewidth: 1, worldUnits: false });
    material.fog = true;
    const object = new LineSegments2(geometry, material);
    object.raycast = () => {};
    return { geometry, material, object };
  }, []);
  useEffect(() => {
    line.material.resolution.set(size.width, size.height);
  }, [line, size.width, size.height]);
  useEffect(() => {
    if (group.current) setMoving(group.current);
  }, []);
  useEffect(
    () => () => {
      parts.forEach((p) => {
        p.geometry.dispose();
        p.material.dispose();
      });
      poleMesh.geometry.dispose();
      poleMesh.material.dispose();
      line.geometry.dispose();
      line.material.dispose();
    },
    [parts, poleMesh, line],
  );

  const apply = (t: number) => {
    const shape = waveAt(t);
    for (const p of parts) {
      const pos = p.geometry.getAttribute("position") as BufferAttribute;
      const arr = pos.array as Float32Array;
      for (let i = 0; i < arr.length; i += 3) {
        const [dx, dy, dz] = shape(Math.min(Math.max(p.rest[i + 2] / FLAG.w, 0), 1));
        arr[i] = p.rest[i] + dx;
        arr[i + 1] = p.rest[i + 1] + dy;
        arr[i + 2] = p.rest[i + 2] + dz;
      }
      pos.needsUpdate = true;
      p.geometry.computeBoundingSphere();
    }
    line.geometry.setPositions(outline(shape));
  };

  // Two waves on each arrival at the foyer, once the camera has come to rest there.
  const wave = useRef<number | null>(null);
  const wavedFor = useRef(-1);
  useEffect(() => {
    if (!active || !visible || settled !== arrivalId || wavedFor.current === arrivalId) return;
    wavedFor.current = arrivalId;
    if (reduceMotion) return;
    wave.current = performance.now();
    motion.begin("flag");
  }, [active, visible, settled, arrivalId, reduceMotion, motion]);
  useEffect(() => () => motion.end("flag"), [motion]);

  useFrame(() => {
    if (wave.current === null) return;
    const t = (performance.now() - wave.current) / 1000 / timeScale();
    apply(t);
    if (t >= WAVE_S * WAVES) {
      wave.current = null;
      motion.end("flag");
      invalidate();
    }
  });

  return (
    <group ref={group} position={pole} rotation={[0, Math.PI, 0]}>
      <mesh geometry={poleMesh.geometry} material={poleMesh.material} />
      <group position={[0, FLAG.pole - FLAG.h / 2, 0]}>
        {parts.map((p, i) => (
          <mesh key={i} geometry={p.geometry} material={p.material} />
        ))}
        <primitive object={line.object} />
      </group>
    </group>
  );
}

/* ------------------------------------------------------------------------ */
/* The nib                                                                   */
/* ------------------------------------------------------------------------ */

const NIB = { length: 0.68, width: 0.3, thickness: 0.02, lean: (36 * Math.PI) / 180 };

/** A fountain-pen nib, flat, tip at the origin, running along +x, in the xy-plane. */
function nibGeometry(): BufferGeometry {
  const { length: L, width: W } = NIB;
  const shape = new Shape();
  shape.moveTo(0, 0);
  shape.bezierCurveTo(L * 0.18, W * 0.12, L * 0.42, W * 0.5, L * 0.58, W * 0.5);
  shape.lineTo(L, W * 0.42);
  shape.lineTo(L, -W * 0.42);
  shape.lineTo(L * 0.58, -W * 0.5);
  shape.bezierCurveTo(L * 0.42, -W * 0.5, L * 0.18, -W * 0.12, 0, 0);
  // The breather hole, and the slit that runs from it towards the tip.
  const hole = new Path();
  hole.absarc(L * 0.42, 0, 0.038, 0, Math.PI * 2, false);
  const slit = new Path();
  slit.moveTo(L * 0.04, -0.006);
  slit.lineTo(L * 0.4, -0.006);
  slit.lineTo(L * 0.4, 0.006);
  slit.lineTo(L * 0.04, 0.006);
  slit.closePath();
  shape.holes.push(hole, slit);
  const geometry = new ExtrudeGeometry(shape, { depth: NIB.thickness, bevelEnabled: false, curveSegments: 16 });
  // Curved across its width, like a real nib.
  const pos = geometry.getAttribute("position") as BufferAttribute;
  for (let i = 0; i < pos.count; i++) pos.setZ(i, pos.getZ(i) - 0.7 * pos.getY(i) ** 2 - NIB.thickness / 2);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * The nib with its tip on the line's start, leaning back against the line's
 * direction as if writing it, and turned on its axis so its face (with the slit
 * and breather hole) looks towards the visitor at the station.
 */
function placedNib(): BufferGeometry {
  const { curve, poses } = getLayout();
  const tip = curve.getPointAt(0).setY(LINE_Y + 0.004);
  const along = curve.getTangentAt(0).setY(0).normalize();
  const axis = along.clone().negate().multiplyScalar(Math.cos(NIB.lean)).setY(Math.sin(NIB.lean)).normalize();
  const toCamera = poses[0].position.clone().sub(tip);
  const normal = toCamera.sub(axis.clone().multiplyScalar(toCamera.dot(axis))).normalize();
  const across = normal.clone().cross(axis).normalize();
  return nibGeometry().applyMatrix4(new Matrix4().makeBasis(axis, across, normal).setPosition(tip));
}

/* ------------------------------------------------------------------------ */
/* The foyer                                                                 */
/* ------------------------------------------------------------------------ */

export function FoyerPlinth({ bay, active, visible, reduceMotion }: ExhibitProps) {
  const camera = getLayout().poses[bay.index].position;
  const plaster = usePlaster();

  const focus = useMemo(
    () =>
      labManifesto.focusAreas
        .filter((a) => a.title in ICONS)
        .map((area, i) => {
          const [x, z] = FOCUS_SPOTS[i];
          // Each plinth turns to face the visitor standing at the station.
          return { area, icon: ICONS[area.title], x, z, rotationY: Math.atan2(camera.x - x, camera.z - z) };
        }),
    [camera],
  );

  const { geometry, edges } = useMemo(() => {
    const parts = [
      ...focus.map(({ x, z, rotationY }) =>
        new BoxGeometry(FOCUS_PLINTH.w, FOCUS_PLINTH.h, FOCUS_PLINTH.d)
          .translate(0, FOCUS_PLINTH.h / 2, 0)
          .rotateY(rotationY)
          .translate(x, FLOOR_Y + GAP, z),
      ),
    ].map((g) => {
      const flat = g.index ? g.toNonIndexed() : g;
      if (flat !== g) g.dispose();
      // Keep position and normal only, so the box and the extrusion merge.
      for (const name of Object.keys(flat.attributes)) if (name !== "position" && name !== "normal") flat.deleteAttribute(name);
      flat.clearGroups();
      return flat;
    });
    const geometry = mergeGeometries(parts);
    const edges = parts.flatMap((g) => geometryEdges(g, 25));
    parts.forEach((g) => g.dispose());
    return { geometry, edges };
  }, [focus]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  // The nib is steel, inked: dark, with a little sheen so its curve shows.
  const nib = useMemo(
    () => ({ geometry: placedNib(), material: new MeshStandardMaterial({ color: "#1c1c1c", roughness: 0.42, metalness: 0.35 }) }),
    [],
  );
  useEffect(
    () => () => {
      nib.geometry.dispose();
      nib.material.dispose();
    },
    [nib],
  );

  const hover = (title: string) => ({
    onPointerMove: (e: ThreeEvent<PointerEvent>) => {
      if (!active || e.nativeEvent.pointerType === "touch") return;
      e.stopPropagation();
      useHover.getState().show(bay.index, e.nativeEvent.clientX, e.nativeEvent.clientY, title);
    },
  });

  return (
    <group>
      <mesh geometry={geometry} material={plaster} />
      <InkEdges positions={edges} />
      <mesh geometry={nib.geometry} material={nib.material} />
      {focus.map(({ area, icon, x, z, rotationY }) => (
        <group key={area.title} position={[x, FLOOR_Y + GAP, z]} rotation={[0, rotationY, 0]} {...hover(area.title)}>
          <group position={[0, FOCUS_PLINTH.h + 0.01, 0]}>
            <InkIcon kind={icon} />
          </group>
          <Label
            fontSize={NAME_SIZE}
            maxWidth={FOCUS_PLINTH.w - 0.12}
            lineHeight={1.15}
            textAlign="center"
            anchorX="center"
            anchorY="middle"
            color={INK}
            position={[0, FOCUS_PLINTH.h * 0.55, FOCUS_PLINTH.d / 2 + 0.003]}
          >
            {area.title}
          </Label>
        </group>
      ))}
      <GhanaFlag active={active} visible={visible} reduceMotion={reduceMotion} />
    </group>
  );
}

/** What a walking visitor can't pass through: the three focus plinths (FOCUS_SPOTS are world x and z). */
export function footprint(): Obstacle[] {
  const r = Math.hypot(FOCUS_PLINTH.w, FOCUS_PLINTH.d) / 2;
  return FOCUS_SPOTS.map(([x, z]) => ({ kind: "circle" as const, x, z, r }));
}
