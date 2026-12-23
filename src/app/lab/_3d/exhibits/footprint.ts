import { bayToWorld, type Bay } from "../layout";

/**
 * Something on the floor that a walking visitor can't pass through, in world
 * coordinates (x, z). Exhibits describe their larger parts this way, from their
 * own size constants, so collisions follow them if they change. Low things
 * (label stones, the ink line) are left out: they read as stepping stones.
 */
export type Obstacle =
  | { kind: "rect"; x0: number; x1: number; z0: number; z1: number }
  | { kind: "circle"; x: number; z: number; r: number };

/**
 * A rectangle in an exhibit's own frame (x along the bay, z towards the
 * corridor), as an obstacle in the world. The frame's axes are the world's,
 * swapped, so the rectangle stays axis-aligned.
 */
export function frameRect(bay: Pick<Bay, "side" | "center">, x0: number, x1: number, z0: number, z1: number): Obstacle {
  const a = bayToWorld(bay, x0, 0, z0);
  const b = bayToWorld(bay, x1, 0, z1);
  return { kind: "rect", x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), z0: Math.min(a.z, b.z), z1: Math.max(a.z, b.z) };
}

/** A circle in an exhibit's own frame, as an obstacle in the world. */
export function frameCircle(bay: Pick<Bay, "side" | "center">, x: number, z: number, r: number): Obstacle {
  const p = bayToWorld(bay, x, 0, z);
  return { kind: "circle", x: p.x, z: p.z, r };
}
