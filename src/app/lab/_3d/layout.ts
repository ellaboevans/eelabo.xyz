import { CatmullRomCurve3, MathUtils, Vector3 } from "three";
import { stations } from "../_lib/stations";

/**
 * The building in numbers. The gallery runs from the foyer at z = 0 towards -z.
 * Bays sit either side of a corridor, alternating right (+x) and left (-x), and
 * the ink line snakes down the corridor, leaning towards each bay as it passes.
 * In the continuum bay it leaves the corridor and runs over a low terrain.
 * Units are metres, roughly.
 *
 * Why the foyer is on the right: a left-hand bay is seen looking -x, where the
 * screen's left-to-right runs down the gallery, the way the line travels. The
 * continuum's five places must read Akuapem to Pidgin from left to right, like
 * the panel's slider, so the continuum (station 2) is a left-hand bay.
 */

/**
 * Everything stands 1 cm proud of what it sits on (slabs above the paper, walls
 * and plinths above the slabs), a "shadow gap". drei's contact shadows only see
 * faces that point down at them, so a box sitting flush would cast none.
 */
export const GAP = 0.01;
export const FLOOR_T = 0.12; // slab thickness
export const FLOOR_Y = GAP + FLOOR_T; // top of every floor slab
export const STEP = 8; // distance along the gallery between stations
export const CORRIDOR_HALF = 2.2;
export const BAY_DEPTH = 5; // from the corridor to the back wall
export const BAY_LENGTH = 6.6; // along the gallery
export const SIDE_WALL_DEPTH = 3.6;
export const WALL_T = 0.14;
export const WALL_H = 2.6;
export const PLINTH = { w: 1.1, h: 0.95 };

/**
 * The plinth in each bay, where it differs from the default. `depth` is how far
 * into the bay its centre stands (0 = corridor edge, 1 = back wall), `z` its
 * offset along the gallery. `null` means no plinth: the exhibit stands on the floor.
 */
const PLINTHS: Record<number, { w: number; h: number; depth: number; z: number } | null> = {
  0: { w: 0.8, h: 0.85, depth: 0.28, z: -2.3 }, // the foyer's entrance plinth, with the flag
  1: null, // the continuum's terrain lies on the floor
  2: null, // the token table stands on the floor
  3: null, // so do the turntables, bench, gauge and rack
  4: null, // the tile wall
  5: null, // the data sculptures and the lectern
  6: null, // the shelves and the reading desk
  7: null, // the doorways
};

/**
 * Where a bay's title sits on its back wall, when its exhibit would hide the
 * usual centre: `x` along the wall (left to right as seen from the corridor),
 * `y` the height of the title's middle above the floor (1.7 by default).
 */
const TITLE_TWEAKS: Record<number, { x?: number; y?: number }> = {
  6: { x: 1.4, y: 1.9 }, // the archive: clear of the bookcase, above the reading desk
  7: { y: 2.12 }, // the horizon: above the doorways' lintels
};
const DEFAULT_PLINTH = { ...PLINTH, depth: 0.46, z: 0 };
export const LINE_Y = FLOOR_Y + 0.004;
export const LINE_WIDTH = 0.085;

export interface Box {
  center: [number, number, number];
  size: [number, number, number];
}

export type Side = -1 | 1;
export type WallName = "back" | "upstream" | "downstream";

export interface Bay {
  index: number;
  side: Side;
  /** Centre of the bay floor, at floor height. */
  center: Vector3;
  boxes: Box[];
  /** Top centre of the plinth, or of the floor where the bay has none. */
  plinthTop: Vector3;
  /** The plinth's footprint and height, or null. */
  plinth: { w: number; h: number } | null;
  title: { position: Vector3; rotationY: number };
}

/**
 * A bay's own frame, the one its exhibit is built in: x runs along the bay, left
 * to right as seen from the corridor; y is up; z points out of the bay towards
 * the corridor. The origin is the centre of the bay floor, at floor height.
 */
export function bayToWorld(bay: Pick<Bay, "side" | "center">, x: number, y: number, z: number, out = new Vector3()): Vector3 {
  return out.set(bay.center.x - bay.side * z, bay.center.y + y, bay.center.z + bay.side * x);
}

export interface CameraPose {
  position: Vector3;
  target: Vector3;
}

export interface ContinuumPlaces {
  /** The five places on the line, Akuapem to Pidgin, at floor height. */
  points: Vector3[];
  /** Where each place is on the ink line, as arc-length fraction. */
  u: number[];
}

export interface Layout {
  bays: Bay[];
  corridor: Box;
  /** The ink line. Its height comes from lineHeightAt(), not from the curve. */
  curve: CatmullRomCurve3;
  /** The path the camera rides between stations: the corridor, without the line's detours. */
  cameraCurve: CatmullRomCurve3;
  /** Where each station sits on the camera curve, as arc-length fraction 0..1. */
  stationU: number[];
  continuum: ContinuumPlaces;
  /** The camera's view of each station. */
  poses: CameraPose[];
  /** The building's footprint, for the shadow under it. */
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
}

const sideOf = (index: number): Side => (index % 2 === 0 ? 1 : -1);
const zOf = (index: number) => -index * STEP;

/** Even stations get three walls, odd ones two, so the bays don't all look alike. */
const wallsOf = (index: number): WallName[] =>
  index % 2 === 0 ? ["back", "upstream", "downstream"] : ["back", "downstream"];

function buildBay(index: number): Bay {
  const side = sideOf(index);
  const z = zOf(index);
  const x = side * (CORRIDOR_HALF + BAY_DEPTH / 2);
  const backX = side * (CORRIDOR_HALF + BAY_DEPTH - WALL_T / 2);
  const sideX = side * (CORRIDOR_HALF + BAY_DEPTH - SIDE_WALL_DEPTH / 2);
  const wallY = FLOOR_Y + GAP + WALL_H / 2;

  const boxes: Box[] = [{ center: [x, GAP + FLOOR_T / 2, z], size: [BAY_DEPTH, FLOOR_T, BAY_LENGTH] }];
  for (const wall of wallsOf(index)) {
    if (wall === "back") boxes.push({ center: [backX, wallY, z], size: [WALL_T, WALL_H, BAY_LENGTH] });
    const dz = BAY_LENGTH / 2 - WALL_T / 2;
    if (wall === "upstream") boxes.push({ center: [sideX, wallY, z + dz], size: [SIDE_WALL_DEPTH, WALL_H, WALL_T] });
    if (wall === "downstream") boxes.push({ center: [sideX, wallY, z - dz], size: [SIDE_WALL_DEPTH, WALL_H, WALL_T] });
  }

  const spec = index in PLINTHS ? PLINTHS[index] : DEFAULT_PLINTH;
  const titleTweak = TITLE_TWEAKS[index] ?? {};
  let plinthTop = new Vector3(x, FLOOR_Y, z);
  if (spec) {
    const px = side * (CORRIDOR_HALF + BAY_DEPTH * spec.depth);
    const pz = z + spec.z;
    boxes.push({ center: [px, FLOOR_Y + GAP + spec.h / 2, pz], size: [spec.w, spec.h, spec.w] });
    plinthTop = new Vector3(px, FLOOR_Y + GAP + spec.h, pz);
  }

  return {
    index,
    side,
    center: new Vector3(x, FLOOR_Y, z),
    boxes,
    plinthTop,
    plinth: spec ? { w: spec.w, h: spec.h } : null,
    title: {
      // On the inside face of the back wall, facing the corridor. The foyer's
      // title is the lab's name, wider than the others, so it is moved to stay in view.
      position: new Vector3(
        side * (CORRIDOR_HALF + BAY_DEPTH - WALL_T - 0.012),
        FLOOR_Y + (titleTweak.y ?? 1.7),
        z + (index === 0 ? -0.55 : side * (titleTweak.x ?? 0)),
      ),
      rotationY: (-side * Math.PI) / 2,
    },
  };
}

/**
 * Small adjustments to a station's view, to frame its exhibit: the foyer looks a
 * little down the gallery so the nib and the line's start are in view; the
 * continuum looks a little higher so the terrain, word and ribbons fill the frame.
 * The token table and the orthography bay are seen more squarely (`position`
 * moves the camera), so the rows' lengths and the letters read without foreshortening.
 */
const POSE_TWEAKS: Record<number, { targetY?: number; targetZ?: number; position?: [number, number, number] }> = {
  0: { targetZ: -0.7 },
  1: { targetY: 1.35 },
  2: { targetY: 0.62, targetZ: 0.3, position: [-0.35, 0.75, -4.5] },
  3: { targetY: 0.62, targetZ: 0.3, position: [-0.9, 0.35, -4.35] },
  4: { targetY: 1.13, targetZ: 0.3, position: [3.45, -2.07, -4.6] },
  5: { targetY: 0.7, targetZ: 0.15, position: [0.45, -1.1, -4.85] },
  6: { targetY: 0.9, targetZ: 0.3, position: [1.6, -1.75, -4.6] },
  7: { targetY: 0.95, targetZ: -0.1, position: [-0.1, -1.05, -5.0] },
};

/**
 * Where the ink line ends: in the Horizon bay it leaves the corridor, sweeps in
 * front of the doorways and finishes in a signature's flourish, a loop and a
 * last stroke, beside the "Get in touch" link. Points in the bay's own frame
 * (x, z), see bayToWorld; the last is where the line lifts off.
 */
export const FLOURISH: [number, number][] = [
  [-1.9, 2.35],
  [-1.05, 1.6],
  [0.05, 1.3],
  [0.75, 1.1],
  [1.05, 1.45],
  [0.65, 1.62],
  [0.5, 1.2],
  [1.0, 0.95],
  [1.6, 1.05],
];

/** How far in front of the foyer plinth the line starts, leaving room for the nib. */
export const NIB_GAP = 0.8;

/**
 * The continuum bay (station 2, a left-hand bay at z = -8). The five places run
 * in a straight line from the back of the bay, upstream (Akuapem), to the front,
 * downstream (Pidgin): seen from the station that line runs left to right, at an
 * even distance from the camera. The line comes in through the bay's open
 * upstream side, curls round behind Akuapem, and leaves past Pidgin.
 */
const CONTINUUM_PLACES: [number, number][] = (() => {
  const from: [number, number] = [-6.3, -5.65];
  const to: [number, number] = [-3.15, -10.35];
  return [0, 1, 2, 3, 4].map((i) => [from[0] + ((to[0] - from[0]) * i) / 4, from[1] + ((to[1] - from[1]) * i) / 4]);
})();
const CONTINUUM_APPROACH: [number, number][] = [
  [-1.4, -3.4],
  [-4.4, -4.25],
  [-6.55, -4.6],
];
const CONTINUUM_EXIT: [number, number][] = [
  [-1.9, -11.6],
  [-0.2, -13.4],
];

/** The terrain's shape: a low ridge along the five places, with a rise at each. */
export const TERRAIN = {
  ridge: 0.07,
  ridgeWidth: 0.42,
  rise: 0.2,
  riseWidth: 0.34,
  /** How far beyond Akuapem and Pidgin the ridge runs before it has sunk into the floor. */
  taper: 0.75,
};

const smoothstep = (a: number, b: number, x: number) => {
  const t = MathUtils.clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Height of the continuum terrain above the floor at (x, z); 0 away from it. */
export function terrainHeight(x: number, z: number): number {
  const [ax, az] = CONTINUUM_PLACES[0];
  const [bx, bz] = CONTINUUM_PLACES[4];
  const dx = bx - ax;
  const dz = bz - az;
  const len = Math.hypot(dx, dz);
  // Distance along and across the ridge.
  const along = ((x - ax) * dx + (z - az) * dz) / len;
  const across = Math.abs((x - ax) * dz - (z - az) * dx) / len;
  const ends = smoothstep(-TERRAIN.taper, 0, along) * (1 - smoothstep(len, len + TERRAIN.taper, along));
  let h = TERRAIN.ridge * Math.exp(-((across / TERRAIN.ridgeWidth) ** 2)) * ends;
  for (const [px, pz] of CONTINUUM_PLACES) {
    const d2 = (x - px) ** 2 + (z - pz) ** 2;
    h += TERRAIN.rise * Math.exp(-d2 / TERRAIN.riseWidth ** 2);
  }
  return h;
}

/** The ink line's height above its floor-level y at arc-length fraction u: on the terrain, its crest. */
export function lineHeightAt(u: number, scratchPoint = new Vector3()): number {
  const p = getLayout().curve.getPointAt(u, scratchPoint);
  return terrainHeight(p.x, p.z);
}

/** The curve point nearest `target`, as an arc-length fraction. */
function nearestU(curve: CatmullRomCurve3, target: Vector3, samples = 2000): number {
  let best = 0;
  let bestD = Infinity;
  const p = new Vector3();
  for (let i = 0; i <= samples; i++) {
    const u = i / samples;
    const d = curve.getPointAt(u, p).distanceToSquared(target);
    if (d < bestD) {
      bestD = d;
      best = u;
    }
  }
  return best;
}

let cached: Layout | null = null;

export function getLayout(): Layout {
  if (cached) return cached;

  const bays = stations.map((_, i) => buildBay(i));
  const last = bays.length - 1;
  const ends = BAY_LENGTH / 2 + 2;
  const corridorLength = zOf(0) + ends - (zOf(last) - ends);
  const corridor: Box = {
    center: [0, GAP + FLOOR_T / 2, (zOf(0) + ends + zOf(last) - ends) / 2],
    size: [CORRIDOR_HALF * 2, FLOOR_T, corridorLength],
  };

  // The camera rides a calm path down the corridor, leaning towards each bay.
  const visits = bays.map((bay) => new Vector3(bay.side * 1.2, LINE_Y, bay.center.z));
  const cameraCurve = new CatmullRomCurve3(visits, false, "centripetal");
  const stationU = visits.map((v) => nearestU(cameraCurve, v));

  // The ink line starts at the nib in front of the foyer's entrance plinth, runs
  // down the corridor, crosses the continuum bay over its terrain, and ends at
  // the foot of the last plinth.
  const plinthFront = (bay: Bay, gap: number) =>
    bay.plinthTop.x - bay.side * ((bay.plinth?.w ?? PLINTH.w) / 2 + gap);
  const foyer = bays[0];
  const places = CONTINUUM_PLACES.map(([px, pz]) => new Vector3(px, LINE_Y, pz));
  const points = [
    new Vector3(plinthFront(foyer, NIB_GAP), LINE_Y, foyer.plinthTop.z),
    new Vector3(foyer.side * 1.2, LINE_Y, foyer.plinthTop.z - 0.9),
    ...CONTINUUM_APPROACH.map(([px, pz]) => new Vector3(px, LINE_Y, pz)),
    ...places,
    ...CONTINUUM_EXIT.map(([px, pz]) => new Vector3(px, LINE_Y, pz)),
    ...visits.slice(2, last),
    ...FLOURISH.map(([fx, fz]) => bayToWorld(bays[last], fx, 0, fz).setY(LINE_Y)),
  ];
  const curve = new CatmullRomCurve3(points, false, "centripetal");
  const continuum = { points: places, u: places.map((p) => nearestU(curve, p, 4000)) };

  // Each view stands in the corridor across from the bay, a little upstream,
  // looking into it, with the ink line in the foreground.
  const poses = bays.map((bay) => {
    const tweak = POSE_TWEAKS[bay.index] ?? {};
    const [dx, dy, dz] = tweak.position ?? [0, 0, 0];
    return {
      // position: [towards the bay, up, along the gallery]
      position: new Vector3(-bay.side * 1.7 + dx * bay.side, 3.7 + dy, bay.center.z + 4.6 + dz),
      target: new Vector3(
        bay.side * (CORRIDOR_HALF + BAY_DEPTH * 0.55),
        tweak.targetY ?? 1.05,
        bay.center.z - 0.3 + (tweak.targetZ ?? 0),
      ),
    };
  });

  cached = {
    bays,
    corridor,
    curve,
    cameraCurve,
    stationU,
    continuum,
    poses,
    bounds: {
      minX: -(CORRIDOR_HALF + BAY_DEPTH),
      maxX: CORRIDOR_HALF + BAY_DEPTH,
      minZ: zOf(last) - ends,
      maxZ: zOf(0) + ends,
    },
  };
  return cached;
}

const scratch = { a: new Vector3(), b: new Vector3(), p: new Vector3() };

/**
 * The camera at a continuous station position `s` (0 = foyer, 1 = continuum…),
 * so a move between stations travels along the ink line. Between two stations
 * the camera rides the curve, offset by a blend of the two stations' views.
 * `pullBack` (≥ 1) moves it further back along its view, for narrow screens.
 */
export function poseAt(s: number, pullBack: number, out: CameraPose): CameraPose {
  const { cameraCurve: curve, stationU, poses } = getLayout();
  const last = poses.length - 1;
  const clamped = MathUtils.clamp(s, 0, last);
  const i = Math.min(Math.floor(clamped), last - 1);
  const f = clamped - i;

  const u = MathUtils.lerp(stationU[i], stationU[i + 1], f);
  const onLine = curve.getPointAt(u, scratch.p);
  const offA = scratch.a.copy(poses[i].position).sub(curve.getPointAt(stationU[i], out.position));
  const offB = scratch.b.copy(poses[i + 1].position).sub(curve.getPointAt(stationU[i + 1], out.position));
  out.position.copy(onLine).add(offA.lerp(offB, f));
  out.target.copy(poses[i].target).lerp(poses[i + 1].target, f);

  if (pullBack > 1) {
    const back = scratch.a.copy(out.position).sub(out.target).multiplyScalar(pullBack - 1);
    out.position.add(back);
  }
  return out;
}
