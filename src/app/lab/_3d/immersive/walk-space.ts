import { Vector3 } from "three";
import type { StationId } from "../../_lib/stations";
import { stations } from "../../_lib/stations";
import { BAY_DEPTH, BAY_LENGTH, CORRIDOR_HALF, FLOOR_Y, bayToWorld, getLayout, type Bay } from "../layout";
import type { Obstacle } from "../exhibits/footprint";
import { exhibitFootprints } from "../exhibits/footprints";

/**
 * Where a visitor can stand in Walk, VR Preview and VR: the gallery's floor,
 * kept apart from its walls and its larger exhibits by simple circle-against-box
 * collisions. No physics engine: a step that would overlap something is tried
 * along x alone, then along z alone, so the visitor slides along walls.
 *
 * Everything is on the floor plane: x and z in world metres.
 */

/** The visitor's body, as a circle on the floor. */
export const BODY_RADIUS = 0.25;
/** Eye height above the floor. */
export const EYE_HEIGHT = 1.6;
/** Walking speed, and with Shift held. */
export const WALK_SPEED = 1.4;
export const FAST_SPEED = 2.6;

interface Rect {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

/** How far into a bay, past the corridor's edge, counts as having walked into it. */
const ENTER_DEPTH = 0.45;

interface WalkSpace {
  /** The floor, as rectangles already narrowed by the body's radius: the visitor's centre must be in one. */
  floor: Rect[];
  /** The bays' floors, unnarrowed, by station index. */
  bays: Rect[];
  obstacles: Obstacle[];
}

let cached: WalkSpace | null = null;

function bayRect(bay: Bay): Rect {
  const near = bay.side * CORRIDOR_HALF;
  const far = bay.side * (CORRIDOR_HALF + BAY_DEPTH);
  return {
    x0: Math.min(near, far),
    x1: Math.max(near, far),
    z0: bay.center.z - BAY_LENGTH / 2,
    z1: bay.center.z + BAY_LENGTH / 2,
  };
}

export function getWalkSpace(): WalkSpace {
  if (cached) return cached;
  const { bays, corridor } = getLayout();
  const r = BODY_RADIUS;
  const [cx, , cz] = corridor.center;
  const [sx, , sz] = corridor.size;

  // The corridor is narrowed on all sides; each bay on its three outer sides and
  // widened on its corridor side, so the two overlap and the seam can be crossed.
  const floor: Rect[] = [{ x0: cx - sx / 2 + r, x1: cx + sx / 2 - r, z0: cz - sz / 2 + r, z1: cz + sz / 2 - r }];
  const bayRects = bays.map(bayRect);
  bays.forEach((bay, i) => {
    const b = bayRects[i];
    floor.push(
      bay.side > 0
        ? { x0: b.x0 - r - 0.01, x1: b.x1 - r, z0: b.z0 + r, z1: b.z1 - r }
        : { x0: b.x0 + r, x1: b.x1 + r + 0.01, z0: b.z0 + r, z1: b.z1 - r },
    );
  });

  // Walls and plinths: every box of every bay but its floor slab (the first).
  const obstacles: Obstacle[] = [];
  for (const bay of bays) {
    for (const box of bay.boxes.slice(1)) {
      obstacles.push({
        kind: "rect",
        x0: box.center[0] - box.size[0] / 2,
        x1: box.center[0] + box.size[0] / 2,
        z0: box.center[2] - box.size[2] / 2,
        z1: box.center[2] + box.size[2] / 2,
      });
    }
    obstacles.push(...exhibitFootprints(stations[bay.index].exhibit, bay));
  }

  cached = { floor, bays: bayRects, obstacles };
  return cached;
}

const inRect = (r: Rect, x: number, z: number) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;

function overlaps(o: Obstacle, x: number, z: number, radius: number): boolean {
  if (o.kind === "circle") return (x - o.x) ** 2 + (z - o.z) ** 2 < (o.r + radius) ** 2;
  const nx = Math.max(o.x0, Math.min(x, o.x1));
  const nz = Math.max(o.z0, Math.min(z, o.z1));
  return (x - nx) ** 2 + (z - nz) ** 2 < radius * radius;
}

/** Whether the visitor can stand with their centre at (x, z). */
export function canStand(x: number, z: number, radius = BODY_RADIUS): boolean {
  const space = getWalkSpace();
  if (!space.floor.some((r) => inRect(r, x, z))) return false;
  return !space.obstacles.some((o) => overlaps(o, x, z, radius));
}

/**
 * Moves (x, z) by (dx, dz) as far as the walls allow, sliding along them.
 * Writes the result into `out` and returns whether it moved at all.
 */
export function slide(x: number, z: number, dx: number, dz: number, out: { x: number; z: number }): boolean {
  if (canStand(x + dx, z + dz)) {
    out.x = x + dx;
    out.z = z + dz;
    return true;
  }
  if (dx !== 0 && canStand(x + dx, z)) {
    out.x = x + dx;
    out.z = z;
    return true;
  }
  if (dz !== 0 && canStand(x, z + dz)) {
    out.x = x;
    out.z = z + dz;
    return true;
  }
  out.x = x;
  out.z = z;
  return false;
}

/**
 * The bay the visitor has walked into, by station index, or null in the corridor.
 * A bay counts once they are ENTER_DEPTH past the corridor's edge, so brushing
 * past a bay's mouth doesn't change station.
 */
export function bayAt(x: number, z: number): number | null {
  const { bays } = getLayout();
  const rects = getWalkSpace().bays;
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    if (z < r.z0 || z > r.z1) continue;
    const depth = bays[i].side > 0 ? x - CORRIDOR_HALF : -CORRIDOR_HALF - x;
    if (depth >= ENTER_DEPTH && inRect(r, x, z)) return i;
  }
  return null;
}

/**
 * Where to stand at a station: just inside the bay's mouth, facing in. `yaw` is
 * the camera's turn about y (three.js cameras look along -z when it is 0).
 */
export interface StandingSpot {
  /** On the floor. */
  floor: Vector3;
  yaw: number;
}

/** How far in from the bay's mouth the spot is, in the bay's frame (z = 2.5 is the corridor edge). */
const SPOT_Z = 1.85;
/**
 * Where a station's spot differs, in its bay's frame. Orthography's bench is
 * close to the mouth, so its spot stands a little further back (still past
 * ENTER_DEPTH, so it counts as in the bay).
 */
const SPOT: Partial<Record<StationId, { x?: number; z?: number }>> = {
  orthography: { z: 2.02 },
};

export function standingSpot(index: number): StandingSpot {
  const bay = getLayout().bays[index];
  const station = stations[index];
  const tweak = SPOT[station.id] ?? {};
  const floor = bayToWorld(bay, tweak.x ?? 0, 0, tweak.z ?? SPOT_Z);
  floor.y = FLOOR_Y;
  // Facing into the bay is facing +side along x: a camera turned by -side·90°.
  return { floor, yaw: (-bay.side * Math.PI) / 2 };
}

/** The floor point of the spot nearest to (x, z) that the visitor can stand on, searching outwards. */
export function nearestStandable(x: number, z: number, out = new Vector3()): Vector3 | null {
  if (canStand(x, z)) return out.set(x, FLOOR_Y, z);
  for (let ring = 1; ring <= 12; ring++) {
    const d = ring * 0.1;
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      const px = x + Math.cos(a) * d;
      const pz = z + Math.sin(a) * d;
      if (canStand(px, pz)) return out.set(px, FLOOR_Y, pz);
    }
  }
  return null;
}

/** The walkable floor, as rectangles at floor height, for tap-to-walk and teleport targets (unnarrowed). */
export function floorRects(): Rect[] {
  const { corridor } = getLayout();
  const [cx, , cz] = corridor.center;
  const [sx, , sz] = corridor.size;
  return [{ x0: cx - sx / 2, x1: cx + sx / 2, z0: cz - sz / 2, z1: cz + sz / 2 }, ...getWalkSpace().bays];
}
