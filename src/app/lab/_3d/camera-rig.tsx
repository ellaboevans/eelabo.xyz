"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Euler, MathUtils, PerspectiveCamera, Quaternion, Vector3 } from "three";
import { poseAt, type CameraPose } from "./layout";
import { useMotion } from "./motion";
import { useLab } from "../_lib/store";
import { stations } from "../_lib/stations";
import { MOVE_MS } from "./theme";
import { timeScale } from "./dev-time";
import { hasMotion, motionQuaternion, subscribeMotion } from "./immersive/device-orientation";

const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** The vertical field of view on a landscape screen. */
const BASE_FOV = 42;
/** How wide a view a station needs, horizontally. */
const TARGET_HFOV = 44;
const MAX_FOV = 60;

/**
 * On narrow (portrait) screens, widen the field of view up to MAX_FOV and, if
 * that is not enough, step back along the view.
 */
function framing(aspect: number): { fov: number; pullBack: number } {
  const half = MathUtils.degToRad(TARGET_HFOV / 2);
  const wanted = MathUtils.radToDeg(2 * Math.atan(Math.tan(half) / aspect));
  const fov = MathUtils.clamp(wanted, BASE_FOV, MAX_FOV);
  const hfov = 2 * Math.atan(Math.tan(MathUtils.degToRad(fov / 2)) * aspect);
  const pullBack = MathUtils.clamp(Math.tan(half) / Math.tan(hfov / 2), 1, 1.8);
  return { fov, pullBack };
}

const up = new Vector3();
const level = new Euler(0, 0, 0, "YXZ");
const lookTarget = new Quaternion();
/** How far each motion reading moves the view towards the device's orientation: smooths sensor jitter. */
const LOOK_SMOOTHING = 0.4;
const closeBack = new Vector3();
const easeInOutSine = (t: number) => -(Math.cos(Math.PI * t) - 1) / 2;

/**
 * Moves the camera between stations along the ink line, easing over MOVE_MS.
 * With Reduce Motion on, it cuts straight to the station instead. The store's
 * `transitioning` is true while it glides.
 *
 * Opening the lab at a station places the camera there directly: the first
 * position is the station it mounts with.
 *
 * An exhibit can ask for a closer view within its station (the store's
 * `closeUp`, such as walking up to a doorway): the camera eases between the
 * station's view and that one over MOVE_MS, or cuts with Reduce Motion.
 *
 * In Look, the camera stays at the station's viewpoint but turns with the
 * device: straight ahead is the way the station faces, and up and down follow
 * how the device is held.
 */
export function CameraRig({
  index,
  reduceMotion,
  bottomInset = 0,
  look = false,
}: {
  index: number;
  reduceMotion: boolean;
  /** Look: the device's motion turns the view. */
  look?: boolean;
  /** CSS pixels of canvas covered at the bottom (the bottom sheet's peek), so the bay is framed above it. */
  bottomInset?: number;
}) {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  const motion = useMotion();
  const setTransitioning = useLab((s) => s.setTransitioning);
  const setSettled = useLab((s) => s.setSettled);
  const arrivalId = useLab((s) => s.arrival.id);

  const position = useRef(index); // where the camera is now, as a continuous station index
  const move = useRef<{ from: number; to: number; start: number; arrival: number } | null>(null);
  const pose = useMemo<CameraPose>(() => ({ position: new Vector3(), target: new Vector3() }), []);
  const lookRef = useRef(look);
  lookRef.current = look;
  const lookQuat = useRef<Quaternion | null>(null);
  const view = useMemo(() => framing(size.width / Math.max(size.height, 1)), [size.width, size.height]);
  // Tilting down by this much centres the view in the part of the canvas the sheet doesn't cover.
  const tilt = useMemo(() => {
    const covered = MathUtils.clamp(bottomInset / Math.max(size.height, 1), 0, 0.6);
    return covered * Math.tan(MathUtils.degToRad(view.fov / 2));
  }, [bottomInset, size.height, view.fov]);

  // The close-up: how far the camera has walked into it (0 at the station's view, 1 there), and where it is.
  const closeUp = useLab((s) => s.closeUp);
  const close = useRef({
    blend: 0,
    fromBlend: 0,
    toBlend: 0,
    start: 0,
    position: new Vector3(),
    target: new Vector3(),
    fromPosition: new Vector3(),
    fromTarget: new Vector3(),
    toPosition: new Vector3(),
    toTarget: new Vector3(),
  });
  const wantClose = closeUp && closeUp.station === stations[index]?.id ? closeUp : null;

  const place = (s: number) => {
    poseAt(s, view.pullBack, pose);
    const c = close.current;
    if (c.blend > 0) {
      // Narrow screens step back from the close-up too, along its own view.
      closeBack.copy(c.position).sub(c.target).multiplyScalar(view.pullBack - 1).add(c.position);
      pose.position.lerp(closeBack, c.blend);
      pose.target.lerp(c.target, c.blend);
    }
    camera.position.copy(pose.position);
    camera.lookAt(pose.target);
    if (tilt > 0) {
      const distance = pose.position.distanceTo(pose.target);
      up.set(0, 1, 0).applyQuaternion(camera.quaternion);
      camera.lookAt(pose.target.addScaledVector(up, -distance * tilt));
    }
    if (lookRef.current && hasMotion()) {
      // Keep only the station's facing; the device supplies the rest.
      level.setFromQuaternion(camera.quaternion, "YXZ");
      motionQuaternion(level.y, lookTarget);
      if (!lookQuat.current) lookQuat.current = lookTarget.clone();
      else lookQuat.current.slerp(lookTarget, LOOK_SMOOTHING);
      camera.quaternion.copy(lookQuat.current);
    }
  };

  const finish = (arrival: number) => {
    move.current = null;
    motion.end("camera");
    setTransitioning(false);
    setSettled(arrival);
  };

  // Field of view and framing follow the canvas shape.
  useLayoutEffect(() => {
    camera.fov = view.fov;
    camera.near = 0.1;
    camera.far = 120;
    camera.updateProjectionMatrix();
    place(position.current);
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera, view, tilt]);

  // Every arrival, even at the station the camera is already at, ends with the camera at rest there.
  useEffect(() => {
    if (index === position.current && !move.current) {
      setSettled(arrivalId);
      return;
    }
    if (reduceMotion) {
      position.current = index;
      place(index);
      finish(arrivalId);
      invalidate();
      return;
    }
    // From wherever the camera is, even mid-move, to the new station.
    move.current = { from: position.current, to: index, start: performance.now(), arrival: arrivalId };
    motion.begin("camera");
    setTransitioning(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, reduceMotion, arrivalId]);

  useEffect(
    () => () => {
      motion.end("camera");
      motion.end("close-up");
      setTransitioning(false);
    },
    [motion, setTransitioning],
  );

  // Look: follow every motion reading. Turning it off puts the view back to the station's own.
  useEffect(() => {
    if (!look) {
      lookQuat.current = null;
      place(position.current);
      invalidate();
      return;
    }
    return subscribeMotion(() => {
      if (!move.current) place(position.current);
      invalidate();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [look]);

  // Walk into, out of, or between close-ups.
  useEffect(() => {
    const c = close.current;
    c.toBlend = wantClose ? 1 : 0;
    if (wantClose) {
      c.toPosition.set(...wantClose.position);
      c.toTarget.set(...wantClose.target);
    } else {
      c.toPosition.copy(c.position);
      c.toTarget.copy(c.target);
    }
    // From the station's own view, the close-up starts where it ends: only the blend moves.
    c.fromPosition.copy(c.blend > 0 ? c.position : c.toPosition);
    c.fromTarget.copy(c.blend > 0 ? c.target : c.toTarget);
    c.fromBlend = c.blend;
    if (reduceMotion) {
      c.blend = c.toBlend;
      c.position.copy(c.toPosition);
      c.target.copy(c.toTarget);
      c.start = 0;
      motion.end("close-up");
      place(position.current);
      invalidate();
      return;
    }
    if (c.fromBlend === c.toBlend && c.fromPosition.equals(c.toPosition) && c.fromTarget.equals(c.toTarget)) return;
    c.start = performance.now();
    motion.begin("close-up");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantClose, reduceMotion]);

  useFrame(() => {
    const c = close.current;
    let moved = false;
    if (c.start) {
      const t = Math.min((performance.now() - c.start) / (MOVE_MS * 1.2 * timeScale()), 1);
      const e = easeInOutSine(t);
      c.blend = MathUtils.lerp(c.fromBlend, c.toBlend, e);
      c.position.lerpVectors(c.fromPosition, c.toPosition, e);
      c.target.lerpVectors(c.fromTarget, c.toTarget, e);
      moved = true;
      if (t >= 1) {
        c.start = 0;
        motion.end("close-up");
      }
    }
    const m = move.current;
    if (!m) {
      if (moved) place(position.current);
      return;
    }
    const t = Math.min((performance.now() - m.start) / (MOVE_MS * timeScale()), 1);
    position.current = MathUtils.lerp(m.from, m.to, easeInOutCubic(t));
    place(position.current);
    if (t >= 1) finish(m.arrival);
  });

  return null;
}
