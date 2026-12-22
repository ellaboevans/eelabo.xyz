import { useEffect, type RefObject } from "react";
import type { Object3D } from "three";

/**
 * Layer 1 holds things that move: the flag, the marker, the morphing word, the
 * bead. The main camera sees layers 0 and 1 (lab-3d enables 1); the contact
 * shadows' cameras see only layer 0, so nothing that moves leaves a shadow
 * baked where it used to be. Pointer picking also only sees layer 0.
 */
export const MOVING_LAYER = 1;

export function setMoving(object: Object3D) {
  object.traverse((o) => o.layers.set(MOVING_LAYER));
}

/** Puts everything under `ref` on the moving layer once mounted, and again whenever `deps` change. */
export function useMovingLayer(ref: RefObject<Object3D | null>, deps: unknown[] = []) {
  useEffect(() => {
    if (ref.current) setMoving(ref.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
