"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { createRayPointer } from "@pmndrs/pointer-events";
import { Matrix4, type Object3D } from "three";
import { stationIndex, useLab } from "../../_lib/store";
import { useComfort } from "../../_lib/view-mode";
import { useMotion } from "../motion";
import { firstPerson } from "./first-person";
import { setReticle } from "./fx";

/**
 * The gaze: an invisible ray from the middle of the view, for VR Preview (and
 * for the crosshair while the pointer is locked in Walk).
 *
 * It is a real pointer (from @pmndrs/pointer-events, as the VR controllers
 * are), so what it points at gets the same events a controller's ray would,
 * and selecting sends a real click. Things that can be chosen this way carry
 * `userData.gaze` (see markGaze): the teleport rings, the bays, the panels'
 * buttons. Looking at one for the dwell time (1.2 s by default) selects it,
 * while the reticle fills; a click or tap anywhere, Enter or Space selects it
 * at once. Walls and exhibits still stop the ray, so nothing is chosen through
 * a wall.
 */

export type GazeTarget = { kind: "ring" | "bay"; index: number } | { kind: "button" };

/** Marks an object (and everything under it) as something the gaze can choose. */
export function markGaze(object: Object3D | null, target: GazeTarget) {
  if (object) object.userData.gaze = target;
}

function gazeTargetOf(object: Object3D | undefined): { object: Object3D; target: GazeTarget } | null {
  for (let o: Object3D | null | undefined = object; o; o = o.parent) {
    const target = o.userData?.gaze as GazeTarget | undefined;
    if (target) return { object: o, target };
  }
  return null;
}


/** While the view is still, the gaze ray is cast again this often (ms). */
const REFRESH_MS = 200;

export function Gaze({ dwellEnabled }: { /** Dwell selects (VR Preview); otherwise only clicks and keys do. */ dwellEnabled: boolean }) {
  const scene = useThree((s) => s.scene);
  const gl = useThree((s) => s.gl);
  const store = useThree((s) => s.get);
  const motion = useMotion();
  const space = useMemo(() => ({ current: firstPerson.aim }), []);
  const pointer = useMemo(
    () => createRayPointer(() => store().camera, space, {}, { clickThresholdMs: 2000 }, "gaze"),
    [store, space],
  );

  /** What the gaze rests on and since when, and what it last selected (not chosen again until the gaze leaves it). */
  const dwell = useRef<{ object: Object3D | null; since: number; done: Object3D | null }>({ object: null, since: 0, done: null });
  /** Where the camera was at the last ray test, and when: the ray is cast again only once the view moves, or every REFRESH_MS. */
  const aimed = useRef({ matrix: new Matrix4(), at: -Infinity });
  const counting = useRef(false);

  // The ring and bay of the station you're at would take you nowhere.
  const eligible = (t: GazeTarget) => t.kind === "button" || t.index !== stationIndex(useLab.getState().station);

  const select = () => {
    const now = performance.now();
    const hit = gazeTargetOf(pointer.getIntersection()?.object);
    if (!hit || !eligible(hit.target)) return;
    pointer.down({ timeStamp: now, button: 0 });
    pointer.up({ timeStamp: now + 1, button: 0 });
    dwell.current.done = hit.object;
  };

  // A click or tap anywhere on the view (not a drag), Enter or Space: select what the reticle is on.
  useEffect(() => {
    const canvas = gl.domElement;
    const area = canvas.closest<HTMLElement>(".lab-canvas");
    let start: { x: number; y: number; id: number } | null = null;
    const down = (e: PointerEvent) => {
      if (document.pointerLockElement === canvas) return;
      start = { x: e.clientX, y: e.clientY, id: e.pointerId };
    };
    const up = (e: PointerEvent) => {
      if (document.pointerLockElement === canvas) {
        // Locked in Walk: releasing the mouse button selects under the crosshair. On release, not
        // on press, so a press can still be abandoned (Esc gives the pointer back first).
        if (e.button === 0) select();
        return;
      }
      if (!start || e.pointerId !== start.id) return;
      const moved = Math.hypot(e.clientX - start.x, e.clientY - start.y);
      start = null;
      if (moved < 8 && useLab.getState().viewMode === "preview") select();
    };
    const key = (e: KeyboardEvent) => {
      if (e.target !== area || (e.key !== "Enter" && e.key !== " ")) return;
      e.preventDefault();
      select();
    };
    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointerup", up);
    area?.addEventListener("keydown", key);
    return () => {
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointerup", up);
      area?.removeEventListener("keydown", key);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl, pointer]);

  useEffect(() => {
    pointer.setEnabled(true, { timeStamp: performance.now() });
    return () => {
      pointer.setEnabled(false, { timeStamp: performance.now() });
      setReticle(0, false);
      motion.end("gaze");
    };
  }, [pointer, motion]);

  useFrame(({ camera }) => {
    const now = performance.now();
    // Casting the ray is the costly part. While the view is still, what it hits only changes
    // if the scene does (a panel growing a row), so a few times a second is enough then.
    const a = aimed.current;
    if (!a.matrix.equals(camera.matrixWorld) || now - a.at >= REFRESH_MS) {
      a.matrix.copy(camera.matrixWorld);
      a.at = now;
      pointer.move(scene, { timeStamp: now });
    }
    const hit = gazeTargetOf(pointer.getIntersection()?.object);
    const d = dwell.current;
    const on = hit !== null && eligible(hit.target);
    const object = on ? hit!.object : null;

    if (object !== d.object) {
      d.object = object;
      d.since = now;
    }
    // Looked away from what was just chosen: it can be chosen again.
    if (d.done && object !== d.done) d.done = null;

    const { dwell: dwellOn, dwellMs } = useComfort.getState();
    let progress = 0;
    const timing = dwellEnabled && dwellOn && object !== null && object !== d.done;
    if (timing) {
      progress = (now - d.since) / dwellMs;
      if (progress >= 1) {
        progress = 0;
        select();
      }
    }
    setReticle(progress, on);

    // Keep frames coming while the countdown runs.
    if (timing && !counting.current) {
      counting.current = true;
      motion.begin("gaze");
    } else if (!timing && counting.current) {
      counting.current = false;
      motion.end("gaze");
    }
  });

  return null;
}
