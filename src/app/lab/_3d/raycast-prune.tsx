"use client";

import { useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import type { Object3D } from "three";

/**
 * Keeps pointer rays from testing what can't be pointed at.
 *
 * Each bay is one clickable group, so every pointer test against it (the
 * mouse's hover in the Tour, the gaze in VR Preview, a controller's ray in VR)
 * used to walk every triangle of everything inside it: the contour rings, the
 * token rows, the 3D text. Measured in VR Preview at the Continuum, that was
 * most of the JavaScript time of a frame while looking around.
 *
 * Inside a bay, only three things need to stop a ray: the bay's own walls
 * (marked `userData.hit`), anything with its own pointer handlers (a tone
 * ribbon, an archive card), and anything the gaze can choose (`userData.gaze`).
 * Everything else gets a raycast that does nothing, so a ray passes through it
 * to the wall behind, which still selects the bay. Clicking an exhibit's
 * decoration therefore still goes to its bay, as before.
 *
 * Exhibits mount and change, so this runs again twice a second while frames
 * are drawn. It only swaps a method: nothing is drawn differently.
 */

const original = new WeakMap<Object3D, Object3D["raycast"]>();
const skip: Object3D["raycast"] = () => {};

type WithInstance = Object3D & { __r3f?: { eventCount?: number } };
const hasHandlers = (o: Object3D) => ((o as WithInstance).__r3f?.eventCount ?? 0) > 0;
const pointable = (o: Object3D) => o.userData.hit === true || o.userData.gaze !== undefined || hasHandlers(o);
const testable = (o: Object3D) =>
  (o as Object3D & { isMesh?: boolean; isLine?: boolean; isPoints?: boolean }).isMesh ||
  (o as Object3D & { isLine?: boolean }).isLine ||
  (o as Object3D & { isPoints?: boolean }).isPoints;

function walk(o: Object3D, kept: boolean) {
  const keep = kept || pointable(o);
  if (testable(o)) {
    const saved = original.get(o);
    if (keep && saved) {
      o.raycast = saved;
      original.delete(o);
    } else if (!keep && !saved) {
      original.set(o, o.raycast);
      o.raycast = skip;
    }
  }
  for (const child of o.children) walk(child, keep);
}

/** Prunes each root's children (the root itself, a bay group, is what the handlers sit on). */
export function pruneRaycast(root: Object3D) {
  for (const child of root.children) walk(child, false);
}

const EVERY_MS = 500;

export function RaycastPrune({ roots }: { roots: RefObject<(Object3D | null)[]> }) {
  const last = useRef(-Infinity);
  useFrame(() => {
    const now = performance.now();
    if (now - last.current < EVERY_MS) return;
    last.current = now;
    for (const root of roots.current ?? []) if (root) pruneRaycast(root);
  });
  return null;
}
