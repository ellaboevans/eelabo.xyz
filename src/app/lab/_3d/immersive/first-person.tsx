"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Euler, MathUtils, Object3D, PerspectiveCamera, Quaternion, RingGeometry, MeshBasicMaterial, Vector3, type Mesh } from "three";
import { useLab } from "../../_lib/store";
import { PROBE } from "../../_lib/probe";
import { useComfort, vignetteOn } from "../../_lib/view-mode";
import { FLOOR_Y } from "../layout";
import { useMotion } from "../motion";
import { setMoving } from "../moving";
import { INK } from "../theme";
import { timeScale } from "../dev-time";
import { hasMotion, motionQuaternion, subscribeMotion } from "./device-orientation";
import { notePointerLockReleased, setVignette, blink } from "./fx";
import { bayAt, EYE_HEIGHT, FAST_SPEED, nearestStandable, slide, standingSpot, WALK_SPEED } from "./walk-space";

/**
 * The camera at eye height, for Walk and VR Preview.
 *
 * Walk, on desktop: W A S D or the arrow keys walk (↑ ↓ forwards and back,
 * A D sideways, ← → turn), Shift walks faster, Page Up and Page Down look up and
 * down, and dragging looks around. A click on the floor or a wall can lock the
 * pointer for mouse look (a comfort setting, on by default); Esc releases it.
 * On touch: tap the floor to walk there, drag to look. No on-screen joystick.
 *
 * VR Preview: no walking. Drag or the arrow keys look around, or the device's
 * motion after permission; teleport rings, bays and panel buttons are chosen by
 * gaze (see gaze.tsx).
 *
 * Comfort: no head bob, only a short ease when starting and stopping; with
 * Reduce Motion, ← → turn in 30° steps and teleports are instant. Walking into a
 * bay makes it the current station; choosing a station any other way teleports
 * there behind a blink.
 */

const DRAG_SLOP_PX = 6;
/** Mouse look while the pointer is locked, in radians per pixel. */
const MOUSE_LOOK = 0.0022;
const TURN_RATE = MathUtils.degToRad(80);
const SNAP_TURN = MathUtils.degToRad(30);
const PITCH_RATE = MathUtils.degToRad(55);
const PITCH_LIMIT = MathUtils.degToRad(70);
/** Time constant of the ease into and out of walking or turning, in seconds. */
const EASE_TAU = 0.14;
/** The camera's horizontal field of view at eye height, and the bounds on the vertical one. */
const H_FOV = 90;
const V_FOV = { min: 50, max: 85 };
const START_PITCH = { walk: MathUtils.degToRad(-4), preview: MathUtils.degToRad(-8) };

/**
 * Shared with the floor targets, the gaze and the overlay: what they need from
 * the rig without re-rendering through React.
 */
export const firstPerson = {
  /** Walk towards a floor point (a tap on the floor). */
  walkTo: null as null | ((point: Vector3) => void),
  /** Lock the pointer for mouse look, if the setting allows (a click on the floor or a wall in Walk). */
  requestLock: null as null | (() => void),
  /** Turn and look by steps, in degrees: the look buttons, for pointers that can't drag. Instant, like a snap turn. */
  look: null as null | ((yawDegrees: number, pitchDegrees: number) => void),
  /** The floor point being walked to, for the destination ring. */
  target: null as Vector3 | null,
  /** Where the gaze looks from: the camera, turned down a little when a sheet covers the bottom of the view. */
  aim: new Object3D(),
};

const euler = new Euler(0, 0, 0, "YXZ");
const nudge = new Quaternion();
const xAxis = new Vector3(1, 0, 0);
const scratch = { x: 0, z: 0 };

const WALK_KEYS = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "PageUp", "PageDown", "ShiftLeft", "ShiftRight"]);
const PREVIEW_KEYS = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "PageUp", "PageDown"]);

export function FirstPersonRig({
  index,
  mode,
  reduceMotion,
  bottomInset = 0,
  onWalkInto,
}: {
  /** The current station. */
  index: number;
  mode: "walk" | "preview";
  reduceMotion: boolean;
  /** CSS pixels of the view covered at the bottom, if anything overlaps it (nothing does now: the view ends above the sheet). */
  bottomInset?: number;
  /** Walking into a bay: make it the current station. */
  onWalkInto: (index: number) => void;
}) {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const gl = useThree((s) => s.gl);
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  const setEvents = useThree((s) => s.setEvents);
  const motion = useMotion();
  const arrival = useLab((s) => s.arrival);
  const motionActive = useLab((s) => s.motionActive);

  const indexRef = useRef(index);
  indexRef.current = index;
  const onWalkIntoRef = useRef(onWalkInto);
  onWalkIntoRef.current = onWalkInto;
  const reduceRef = useRef(reduceMotion);
  reduceRef.current = reduceMotion;

  const state = useRef({
    x: 0,
    z: 0,
    yaw: 0,
    pitch: 0,
    vx: 0,
    vz: 0,
    turn: 0,
    pitchVel: 0,
    keys: new Set<string>(),
    blocked: 0,
    lastBay: index as number | null,
    running: false,
  });

  const fov = useMemo(() => {
    const aspect = size.width / Math.max(size.height, 1);
    const v = MathUtils.radToDeg(2 * Math.atan(Math.tan(MathUtils.degToRad(H_FOV / 2)) / aspect));
    return MathUtils.clamp(v, V_FOV.min, V_FOV.max);
  }, [size.width, size.height]);
  // How far down the gaze turns so it aims at the middle of the part of the view the sheet leaves uncovered.
  const aimDown = useMemo(() => {
    const covered = MathUtils.clamp(bottomInset / Math.max(size.height, 1), 0, 0.6);
    return Math.atan(covered * Math.tan(MathUtils.degToRad(fov / 2)));
  }, [bottomInset, size.height, fov]);

  const place = () => {
    const s = state.current;
    camera.position.set(s.x, FLOOR_Y + EYE_HEIGHT, s.z);
    if (mode === "preview" && useLab.getState().motionActive && hasMotion()) motionQuaternion(s.yaw, camera.quaternion);
    else camera.quaternion.setFromEuler(euler.set(s.pitch, s.yaw, 0, "YXZ"));
    camera.updateMatrixWorld();
    const aim = firstPerson.aim;
    aim.position.copy(camera.position);
    aim.quaternion.copy(camera.quaternion).multiply(nudge.setFromAxisAngle(xAxis, -aimDown));
    aim.updateMatrixWorld();
  };

  const standAt = (i: number) => {
    const s = state.current;
    const spot = standingSpot(i);
    s.x = spot.floor.x;
    s.z = spot.floor.z;
    s.yaw = spot.yaw;
    s.pitch = START_PITCH[mode];
    s.vx = s.vz = s.turn = s.pitchVel = 0;
    s.lastBay = i;
    firstPerson.target = null;
    place();
    invalidate();
  };

  // On mount (the mode was just chosen): stand at the current station.
  useLayoutEffect(() => {
    standAt(indexRef.current);
    // With the probe on: where the walker is, for tests (window._labWalker).
    if (PROBE) (window as { _labWalker?: unknown })._labWalker = state.current;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useLayoutEffect(() => {
    camera.fov = fov;
    camera.near = 0.05;
    camera.far = 120;
    camera.updateProjectionMatrix();
    place();
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera, fov, aimDown]);

  // Choosing a station another way than walking (the bar, a key, a ring, a bay, Back): teleport there.
  const lastArrival = useRef(arrival.id);
  useEffect(() => {
    if (arrival.id === lastArrival.current) return;
    lastArrival.current = arrival.id;
    if (arrival.source === "walk" || arrival.source === "load") return;
    blink(() => standAt(indexRef.current), reduceRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arrival.id, arrival.source]);

  // Device motion, in VR Preview: redraw on every reading.
  useEffect(() => {
    if (mode !== "preview" || !motionActive) return;
    return subscribeMotion(() => {
      place();
      invalidate();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, motionActive]);

  const keep = (moving: boolean) => {
    const s = state.current;
    if (moving && !s.running) {
      s.running = true;
      motion.begin("first-person");
    } else if (!moving && s.running) {
      s.running = false;
      motion.end("first-person");
    }
  };

  /* -------------------------------------------------------------------- */
  /* Keys                                                                  */
  /* -------------------------------------------------------------------- */

  useEffect(() => {
    const el = gl.domElement.closest<HTMLElement>(".lab-canvas");
    if (!el) return;
    const keys = mode === "walk" ? WALK_KEYS : PREVIEW_KEYS;
    const s = state.current;
    const down = (e: KeyboardEvent) => {
      if (e.target !== el || e.altKey || e.ctrlKey || e.metaKey || !keys.has(e.code)) return;
      e.preventDefault();
      const turnKey = e.code === "ArrowLeft" || e.code === "ArrowRight";
      if (turnKey && reduceRef.current) {
        // Reduce Motion: a 30° step per press, no smooth turn.
        if (!e.repeat) {
          s.yaw += e.code === "ArrowLeft" ? SNAP_TURN : -SNAP_TURN;
          place();
          invalidate();
        }
        return;
      }
      s.keys.add(e.code);
      firstPerson.target = null;
      keep(true);
    };
    const up = (e: KeyboardEvent) => {
      s.keys.delete(e.code);
    };
    const clear = () => s.keys.clear();
    el.addEventListener("keydown", down);
    el.addEventListener("keyup", up);
    el.addEventListener("blur", clear);
    window.addEventListener("blur", clear);
    return () => {
      el.removeEventListener("keydown", down);
      el.removeEventListener("keyup", up);
      el.removeEventListener("blur", clear);
      window.removeEventListener("blur", clear);
      clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl, mode]);

  /* -------------------------------------------------------------------- */
  /* Drag to look, and pointer lock                                        */
  /* -------------------------------------------------------------------- */

  useEffect(() => {
    const canvas = gl.domElement;
    const s = state.current;
    let drag: { id: number; x: number; y: number; moved: boolean } | null = null;

    const onDown = (e: PointerEvent) => {
      if (document.pointerLockElement === canvas || (e.pointerType === "mouse" && e.button !== 0)) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
    };
    const onMove = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < DRAG_SLOP_PX) return;
      drag.moved = true;
      drag.x = e.clientX;
      drag.y = e.clientY;
      // Drag the view like a photo: the world follows the finger (or the mouse).
      const k = MathUtils.degToRad(fov) / Math.max(canvas.clientHeight, 1);
      s.yaw += dx * k;
      if (!(mode === "preview" && useLab.getState().motionActive)) s.pitch = MathUtils.clamp(s.pitch + dy * k, -PITCH_LIMIT, PITCH_LIMIT);
      firstPerson.target = null;
      place();
      invalidate();
    };
    const onUp = (e: PointerEvent) => {
      if (drag && e.pointerId === drag.id) drag = null;
    };

    // Pointer lock: mouse look while locked. Esc (the browser's own) releases it.
    const onLockedMove = (e: MouseEvent) => {
      if (document.pointerLockElement !== canvas) return;
      s.yaw -= e.movementX * MOUSE_LOOK;
      s.pitch = MathUtils.clamp(s.pitch - e.movementY * MOUSE_LOOK, -PITCH_LIMIT, PITCH_LIMIT);
      place();
      invalidate();
    };
    const onLockChange = () => {
      const locked = document.pointerLockElement === canvas;
      const lab = useLab.getState();
      if (lab.pointerLocked && !locked) notePointerLockReleased();
      lab.setPointerLocked(locked);
      // While locked the cursor is hidden: the click selects what's under the crosshair (the gaze), not under the mouse.
      setEvents({ enabled: mode !== "preview" && !locked });
    };

    canvas.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    document.addEventListener("mousemove", onLockedMove);
    document.addEventListener("pointerlockchange", onLockChange);

    firstPerson.requestLock = () => {
      if (mode !== "walk" || !useComfort.getState().pointerLock || useLab.getState().support?.touch) return;
      if (document.pointerLockElement !== canvas) {
        // Some browsers return a promise that rejects (for example, too soon after a release).
        const result = canvas.requestPointerLock() as unknown as Promise<void> | undefined;
        result?.catch?.(() => {});
      }
    };
    firstPerson.walkTo = (point) => {
      if (mode !== "walk") return;
      const target = nearestStandable(point.x, point.z);
      if (!target) return;
      firstPerson.target = target;
      s.blocked = 0;
      keep(true);
      invalidate();
    };

    firstPerson.look = (yawDegrees, pitchDegrees) => {
      s.yaw += MathUtils.degToRad(yawDegrees);
      if (!(mode === "preview" && useLab.getState().motionActive)) {
        s.pitch = MathUtils.clamp(s.pitch + MathUtils.degToRad(pitchDegrees), -PITCH_LIMIT, PITCH_LIMIT);
      }
      place();
      invalidate();
    };

    // In VR Preview every choice goes through the gaze: the mouse only looks around.
    setEvents({ enabled: mode !== "preview" });

    return () => {
      canvas.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      document.removeEventListener("mousemove", onLockedMove);
      document.removeEventListener("pointerlockchange", onLockChange);
      if (document.pointerLockElement === canvas) document.exitPointerLock();
      useLab.getState().setPointerLocked(false);
      firstPerson.requestLock = null;
      firstPerson.look = null;
      firstPerson.walkTo = null;
      firstPerson.target = null;
      setEvents({ enabled: true });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl, mode, fov]);

  useEffect(
    () => () => {
      motion.end("first-person");
      setVignette(0);
    },
    [motion],
  );

  /* -------------------------------------------------------------------- */
  /* Each frame                                                            */
  /* -------------------------------------------------------------------- */

  useFrame((_, delta) => {
    const s = state.current;
    if (!s.running) return;
    const dt = Math.min(delta, 0.1) / timeScale();
    const k = 1 - Math.exp(-dt / EASE_TAU);
    const key = (code: string) => s.keys.has(code);

    // Where the keys, or the tapped point, want to go.
    let wantX = 0;
    let wantZ = 0;
    let wantTurn = 0;
    let wantPitch = 0;
    if (mode === "walk") {
      const f = (key("KeyW") || key("ArrowUp") ? 1 : 0) - (key("KeyS") || key("ArrowDown") ? 1 : 0);
      const r = (key("KeyD") ? 1 : 0) - (key("KeyA") ? 1 : 0);
      if (f || r) {
        const speed = key("ShiftLeft") || key("ShiftRight") ? FAST_SPEED : WALK_SPEED;
        // Forward is where the camera faces, flattened onto the floor.
        const fx = -Math.sin(s.yaw);
        const fz = -Math.cos(s.yaw);
        const len = Math.hypot(f, r) || 1;
        wantX = ((fx * f + -fz * r) / len) * speed;
        wantZ = ((fz * f + fx * r) / len) * speed;
      } else if (firstPerson.target) {
        const dx = firstPerson.target.x - s.x;
        const dz = firstPerson.target.z - s.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.06) {
          firstPerson.target = null;
        } else {
          // Slow down over the last stretch, so arriving is an ease, not a stop.
          const speed = Math.min(WALK_SPEED, dist / 0.35);
          wantX = (dx / dist) * speed;
          wantZ = (dz / dist) * speed;
        }
      }
      wantPitch = (key("PageUp") ? 1 : 0) - (key("PageDown") ? 1 : 0);
    } else {
      wantPitch = (key("ArrowUp") || key("PageUp") ? 1 : 0) - (key("ArrowDown") || key("PageDown") ? 1 : 0);
    }
    wantTurn = (key("ArrowLeft") ? 1 : 0) - (key("ArrowRight") ? 1 : 0);

    s.vx += (wantX - s.vx) * k;
    s.vz += (wantZ - s.vz) * k;
    s.turn += (wantTurn * TURN_RATE - s.turn) * k;
    s.pitchVel += (wantPitch * PITCH_RATE - s.pitchVel) * k;
    if (!wantX && !wantZ && Math.hypot(s.vx, s.vz) < 0.01) s.vx = s.vz = 0;
    if (!wantTurn && Math.abs(s.turn) < 0.002) s.turn = 0;
    if (!wantPitch && Math.abs(s.pitchVel) < 0.002) s.pitchVel = 0;

    // Walk, sliding along walls. A blocked axis loses its speed.
    if (s.vx || s.vz) {
      const dx = s.vx * dt;
      const dz = s.vz * dt;
      const moved = slide(s.x, s.z, dx, dz, scratch);
      if (scratch.x === s.x) s.vx = 0;
      if (scratch.z === s.z) s.vz = 0;
      s.x = scratch.x;
      s.z = scratch.z;
      // A tapped point that can't be reached: give up after a moment against the wall.
      s.blocked = moved ? 0 : s.blocked + dt;
      if (s.blocked > 0.25) firstPerson.target = null;
    }
    s.yaw += s.turn * dt;
    if (!(mode === "preview" && useLab.getState().motionActive)) {
      s.pitch = MathUtils.clamp(s.pitch + s.pitchVel * dt, -PITCH_LIMIT, PITCH_LIMIT);
    }

    // Walking into a bay makes it the current station.
    if (mode === "walk" && (s.vx || s.vz)) {
      const bay = bayAt(s.x, s.z);
      if (bay !== null && bay !== s.lastBay) {
        s.lastBay = bay;
        if (bay !== indexRef.current) onWalkIntoRef.current(bay);
      }
    }

    // The comfort vignette closes in with speed and turning.
    const speed = Math.hypot(s.vx, s.vz);
    const lab = useLab.getState();
    const on = vignetteOn(useComfort.getState(), lab.support?.touch ?? false);
    setVignette(on ? Math.min(1, (speed / WALK_SPEED) * 0.75 + (Math.abs(s.turn) / TURN_RATE) * 0.75) : 0);

    place();
    const stillMoving =
      s.keys.size > 0 || firstPerson.target !== null || speed > 0 || s.turn !== 0 || s.pitchVel !== 0;
    if (!stillMoving) setVignette(0);
    keep(stillMoving);
  });

  return <WalkTargetRing />;
}

/** The ring on the floor where a tap is taking the visitor. */
function WalkTargetRing() {
  const ring = useRef<Mesh>(null);
  const parts = useMemo(
    () => ({
      geometry: new RingGeometry(0.2, 0.26, 40).rotateX(-Math.PI / 2),
      material: new MeshBasicMaterial({ color: INK, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    }),
    [],
  );
  useEffect(
    () => () => {
      parts.geometry.dispose();
      parts.material.dispose();
    },
    [parts],
  );
  useLayoutEffect(() => {
    if (ring.current) setMoving(ring.current);
  }, []);
  useFrame(() => {
    const r = ring.current;
    if (!r) return;
    const t = firstPerson.target;
    r.visible = t !== null;
    if (t) r.position.set(t.x, FLOOR_Y + 0.006, t.z);
  });
  return <mesh ref={ring} geometry={parts.geometry} material={parts.material} visible={false} />;
}
