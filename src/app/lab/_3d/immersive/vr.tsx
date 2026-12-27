"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { TeleportTarget, XROrigin, createXRStore, useXR, useXRControllerLocomotion } from "@react-three/xr";
import { Mesh, PlaneGeometry, ShaderMaterial, Vector3, type Group } from "three";
import { useLab } from "../../_lib/store";
import { useComfort } from "../../_lib/view-mode";
import { PAPER } from "../theme";
import { FLOOR_Y } from "../layout";
import { FloatingPanel, StationMenu } from "./lazy-panels";
import { FloorTargets, TeleportRings } from "./targets";
import { bayAt, nearestStandable, slide, standingSpot, WALK_SPEED } from "./walk-space";

/**
 * Real VR, through @react-three/xr v6.
 *
 * The store is configured for comfort and for this site: the browser is never
 * offered a session on its own (only Enter VR starts one), controller and hand
 * models aren't fetched from a CDN (their rays and cursors are drawn), the
 * session asks for 72 Hz, and only the features VR needs are requested.
 *
 * On localhost in development, IWER emulates a Meta Quest 3 when no headset is
 * there (see injectDevEmulator); ?xr=off turns that off. On the live site,
 * without a headset, VR is shown but explains that it needs one. The store's own `emulate` option is off: in
 * @pmndrs/xr 6.6.32 it calls IWER 2.9's installRuntime() without
 * `forceInstall`, so in Chrome, which always has a navigator.xr, it skips itself.
 *
 * In the headset: point a controller (or pinch) at the floor or a ring to
 * teleport, push the right thumbstick sideways for a 30° snap turn, and use the
 * menu on the left controller or wrist to go to any station. Smooth movement
 * with the left thumbstick is a setting, off by default, with a vignette.
 */

/** Set once the development emulator is installed: it then draws at half resolution. */
let emulated = false;

export const xrStore = createXRStore({
  emulate: false,
  // The emulator draws both eyes of a Quest 3 into a laptop's window, about 4 million pixels a
  // frame at full resolution, which made it stutter. Half is plenty to try VR; a headset keeps its own.
  frameBufferScaling: () => (emulated ? 0.5 : undefined),
  offerSession: false,
  enterGrantedSession: false,
  // 72 Hz where the headset offers it (Quest 3 offers 72, 80, 90, 120), else the lowest rate above it.
  frameRate: (offered) => {
    const rates = Array.from(offered).sort((a, b) => a - b);
    return rates.includes(72) ? 72 : (rates.find((r) => r >= 72) ?? false);
  },
  foveation: 0.5,
  controller: { model: false, rayPointer: true, teleportPointer: true, grabPointer: false },
  hand: { model: false, rayPointer: true, teleportPointer: true, touchPointer: true, grabPointer: false },
  transientPointer: true,
  gaze: false,
  screenInput: false,
  handTracking: true,
  anchors: false,
  hitTest: false,
  planeDetection: false,
  meshDetection: false,
  depthSensing: false,
  domOverlay: false,
  layers: false,
});

/**
 * Development only, on localhost: when no headset can start immersive-vr,
 * install IWER's emulated Meta Quest 3 (with its controls overlay) over the
 * browser's own WebXR, so VR can be tried without a headset. ?xr=off skips it,
 * to see the lab as a visitor without a headset does. It draws at half
 * resolution (see frameBufferScaling) and inside the stage, so the top bar and
 * panels stay usable. Production builds never reach the imports.
 */
let emulatorRequested = false;
async function injectDevEmulator(): Promise<boolean> {
  if (process.env.NODE_ENV !== "development" || emulatorRequested) return false;
  if (window.location.hostname !== "localhost" && window.location.hostname !== "127.0.0.1") return false;
  if (new URLSearchParams(window.location.search).get("xr") === "off") return false;
  emulatorRequested = true;
  const xr = (navigator as Navigator & { xr?: XRSystem }).xr;
  const native = (await xr?.isSessionSupported("immersive-vr").catch(() => false)) ?? false;
  if (native) return false;
  const [{ XRDevice, metaQuest3 }, { DevUI }] = await Promise.all([import("iwer"), import("@iwer/devui")]);
  const device = new XRDevice(metaQuest3);
  device.installRuntime({ forceInstall: true });
  emulated = true;
  device.installDevUI(DevUI);
  // IWER shows the emulated headset by moving the canvas into its own full-screen
  // container in <body>, which the 3D view's modal dialog (in the top layer)
  // would cover. Move that container into the stage for the session, sized to it,
  // so the top bar and the panels stay in view and usable; `contain` makes its
  // fixed-position control panels sit inside the stage too. IWER puts the canvas
  // back where it was when the session ends.
  xrStore.subscribe((state, prev) => {
    if (!state.session || prev.session) return;
    let tries = 0;
    const adopt = () => {
      const canvas = document.querySelector<HTMLCanvasElement>("canvas[data-engine]");
      const stage = document.querySelector<HTMLElement>("dialog.lab-3d .lab-stage");
      const container = canvas?.parentElement;
      if (canvas && stage && container && !stage.contains(container) && container.parentElement === document.body) {
        Object.assign(container.style, { position: "absolute", inset: "0", width: "auto", height: "auto", zIndex: "5", contain: "layout paint" });
        stage.appendChild(container);
        fitControls(container, canvas);
        return;
      }
      if (++tries < 60) requestAnimationFrame(adopt);
    };
    requestAnimationFrame(adopt);
  });
  return true;
}

/**
 * IWER's controls (the headset panel, both controller panels and the toolbar)
 * live in one layer it sizes to the whole window (100vw by 100vh). Inside the
 * stage that layer is clipped, so the right controller ended up under the side
 * panel and the left one ran off the bottom. Fit the layer to the stage instead,
 * and scale it down when the stage is small, so both controllers stay in view
 * and usable whatever the layout: drawers open or closed, any window size.
 */
function fitControls(container: HTMLElement, canvas: HTMLCanvasElement) {
  const layer = () => Array.from(container.children).find((el): el is HTMLElement => el !== canvas && el instanceof HTMLElement);
  const fit = () => {
    const el = layer();
    if (!el) return;
    const { width, height } = container.getBoundingClientRect();
    // The controls are laid out for about 1100 by 860 pixels; below that, shrink them (not below 55%).
    const scale = Math.max(0.55, Math.min(1, width / 1100, height / 860));
    const set = (name: string, value: string) => el.style.setProperty(name, value, "important");
    set("width", `${width / scale}px`);
    set("height", `${height / scale}px`);
    set("top", "50%");
    set("left", "50%");
    set("transform", `translate(-50%, -50%) scale(${scale})`);
  };
  fit();
  const resize = new ResizeObserver(fit);
  resize.observe(container);
  // IWER may rebuild its layer; fit the new one too.
  const added = new MutationObserver(fit);
  added.observe(container, { childList: true });
  const ended = xrStore.subscribe((state) => {
    if (state.session) return;
    resize.disconnect();
    added.disconnect();
    ended();
  });
}

/** Whether this browser can start an immersive-vr session. Undefined until it has answered. */
export function useVRSupported(): boolean | undefined {
  const [supported, setSupported] = useState<boolean | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    const check = () => {
      const xr = (navigator as Navigator & { xr?: XRSystem }).xr;
      if (!xr) {
        if (alive) setSupported(false);
        return;
      }
      xr.isSessionSupported("immersive-vr")
        .then((ok) => alive && setSupported(ok))
        .catch(() => alive && setSupported(false));
    };
    check();
    // A headset plugged in later, or the development emulator arriving.
    const xr = (navigator as Navigator & { xr?: XRSystem }).xr;
    xr?.addEventListener("devicechange", check);
    void injectDevEmulator().then((injected) => injected && check());
    return () => {
      alive = false;
      xr?.removeEventListener("devicechange", check);
    };
  }, []);
  return supported;
}

/* ------------------------------------------------------------------------ */
/* The session                                                               */
/* ------------------------------------------------------------------------ */

const head = new Vector3();
const headLocal = new Vector3();
const before = new Vector3();
const after = new Vector3();
const scratch = { x: 0, z: 0 };

/** Everything that only exists inside an immersive-vr session. */
export function VRWorld(props: { index: number; onWalkInto: (index: number) => void; onGo: (index: number) => void; onContact: () => void }) {
  const mode = useXR((s) => s.mode);
  if (mode !== "immersive-vr") return null;
  return <VRSession {...props} />;
}

function VRSession({
  index,
  onWalkInto,
  onGo,
  onContact,
}: {
  index: number;
  onWalkInto: (index: number) => void;
  onGo: (index: number) => void;
  onContact: () => void;
}) {
  const camera = useThree((s) => s.camera);
  const origin = useRef<Group>(null);
  const smooth = useComfort((s) => s.vrSmooth);
  const arrival = useLab((s) => s.arrival);
  const indexRef = useRef(index);
  indexRef.current = index;
  const lastBay = useRef<number | null>(index);
  const speed = useRef(0);

  /** Where the head is, in the origin's frame (only x and z matter). */
  const readHead = () => {
    camera.getWorldPosition(head);
    headLocal.copy(head);
    origin.current?.worldToLocal(headLocal);
  };

  /**
   * Teleports so the head stands over `point`. With `yaw`, also turns so the
   * head faces that way (a camera's turn about y); without it, keeps facing as is.
   */
  const teleport = (point: Vector3, yaw?: number) => {
    const o = origin.current;
    if (!o) return;
    readHead();
    if (yaw !== undefined) {
      // The head's own turn within the origin, so the visitor ends up facing `yaw` however they stand.
      // A camera looks along minus its third column: its turn about y is atan2(m8, m10).
      const headYaw = Math.atan2(camera.matrixWorld.elements[8], camera.matrixWorld.elements[10]) - o.rotation.y;
      o.rotation.y = yaw - headYaw;
    }
    o.updateMatrixWorld();
    // Shift the origin so the head (offset within the play space) lands on the point.
    const c = Math.cos(o.rotation.y);
    const s = Math.sin(o.rotation.y);
    const ox = headLocal.x * c + headLocal.z * s;
    const oz = -headLocal.x * s + headLocal.z * c;
    o.position.set(point.x - ox, FLOOR_Y, point.z - oz);
    o.updateMatrixWorld();
    const bay = bayAt(point.x, point.z);
    if (bay !== null && bay !== indexRef.current) {
      lastBay.current = bay;
      onWalkInto(bay);
    }
  };

  // Start at the current station.
  useEffect(() => {
    const spot = standingSpot(indexRef.current);
    const o = origin.current;
    if (!o) return;
    o.position.copy(spot.floor);
    o.rotation.y = spot.yaw;
    o.updateMatrixWorld();
  }, []);

  // A station chosen from the menu, a ring or the page: teleport there, facing in. Instant: the comfortable way in VR.
  const lastArrival = useRef(arrival.id);
  useEffect(() => {
    if (arrival.id === lastArrival.current) return;
    lastArrival.current = arrival.id;
    if (arrival.source === "walk" || arrival.source === "load") return;
    const spot = standingSpot(indexRef.current);
    lastBay.current = indexRef.current;
    teleport(spot.floor, spot.yaw);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arrival.id, arrival.source]);

  /** Turns by `radians` about the head, not the origin, so the visitor turns on the spot. */
  const turnBy = (radians: number) => {
    const o = origin.current;
    if (!o) return;
    readHead();
    camera.getWorldPosition(before);
    o.rotation.y += radians;
    o.updateMatrixWorld();
    after.copy(headLocal);
    o.localToWorld(after);
    o.position.x += before.x - after.x;
    o.position.z += before.z - after.z;
    o.updateMatrixWorld();
  };

  // Development only: the session's moves, for tests (window._labVR).
  useEffect(() => {
    if (process.env.NODE_ENV !== "development") return;
    const w = window as { _labVR?: unknown };
    w._labVR = { turnBy, head: () => camera.getWorldPosition(new Vector3()).toArray(), origin: () => origin.current };
    return () => {
      delete w._labVR;
    };
  });

  // Thumbsticks: right turns in 30° snaps (always); left moves smoothly only if the setting is on.
  useXRControllerLocomotion(
    (velocity, rotationY, delta) => {
      const o = origin.current;
      if (!o) return;
      if (rotationY) turnBy(rotationY);
      if (velocity.x || velocity.z) {
        // Flatten the direction onto the floor at full speed, wherever the head is pointing.
        const flat = Math.hypot(velocity.x, velocity.z) || 1;
        const total = velocity.length();
        const dx = (velocity.x / flat) * total * delta;
        const dz = (velocity.z / flat) * total * delta;
        camera.getWorldPosition(before);
        slide(before.x, before.z, dx, dz, scratch);
        o.position.x += scratch.x - before.x;
        o.position.z += scratch.z - before.z;
        o.updateMatrixWorld();
        speed.current = Math.hypot(scratch.x - before.x, scratch.z - before.z) / Math.max(delta, 1e-3);
      }
    },
    smooth ? { speed: WALK_SPEED } : false,
    { type: "snap", degrees: 30, deadZone: 0.6 },
    "left",
  );

  // Walking (in the room, or smoothly) into a bay makes it the current station. Checked a few times a second.
  const lastCheck = useRef(0);
  useFrame((_, delta) => {
    speed.current = Math.max(0, speed.current - delta * 8);
    const now = performance.now();
    if (now - lastCheck.current < 250) return;
    lastCheck.current = now;
    camera.getWorldPosition(head);
    const bay = bayAt(head.x, head.z);
    if (bay !== null && bay !== lastBay.current) {
      lastBay.current = bay;
      if (bay !== indexRef.current) onWalkInto(bay);
    }
  });

  return (
    <>
      {/* The menu follows the left controller or wrist, which are tracked relative to the origin: it lives inside it. */}
      <XROrigin ref={origin}>
        <Suspense fallback={null}>
          <StationMenu current={index} onGo={onGo} onTurn={turnBy} />
        </Suspense>
      </XROrigin>
      <FloorTargets
        wrap={(children) => (
          <TeleportTarget
            onTeleport={(point) => {
              const target = nearestStandable(point.x, point.z);
              if (target) teleport(target);
            }}
          >
            {children}
          </TeleportTarget>
        )}
      />
      <TeleportRings current={index} onChoose={onGo} />
      <Suspense fallback={null}>
        <FloatingPanel index={index} onGo={onGo} onContact={onContact} />
      </Suspense>
      {smooth && <MovementVignette speed={speed} />}
    </>
  );
}

/* ------------------------------------------------------------------------ */
/* The comfort vignette, for smooth movement                                 */
/* ------------------------------------------------------------------------ */

/**
 * The view's edges fade to paper while moving smoothly, a quad fixed just in
 * front of the eyes. Drawn last, over everything, without depth.
 */
function MovementVignette({ speed }: { speed: React.RefObject<number> }) {
  const camera = useThree((s) => s.camera);
  const mesh = useRef<Mesh>(null);
  const parts = useMemo(() => {
    const geometry = new PlaneGeometry(1.4, 1.4);
    const paper = [1, 3, 5].map((i) => parseInt(PAPER.slice(i, i + 2), 16) / 255);
    const material = new ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: { amount: { value: 0 }, paper: { value: paper } },
      vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader:
        "uniform float amount; uniform vec3 paper; varying vec2 vUv; void main() { float r = length(vUv - 0.5) * 2.0; float a = smoothstep(mix(1.2, 0.35, amount), mix(1.4, 0.75, amount), r) * step(0.001, amount); gl_FragColor = vec4(paper, a); }",
    });
    return { geometry, material };
  }, []);
  useEffect(
    () => () => {
      parts.geometry.dispose();
      parts.material.dispose();
    },
    [parts],
  );
  useFrame(() => {
    const m = mesh.current;
    if (!m) return;
    camera.matrixWorld.decompose(m.position, m.quaternion, m.scale);
    m.scale.set(1, 1, 1);
    m.translateZ(-0.3);
    m.updateMatrixWorld();
    const target = vignetteOnFor(speed.current ?? 0);
    const u = parts.material.uniforms.amount;
    u.value += (target - u.value) * 0.2;
  });
  return <mesh ref={mesh} geometry={parts.geometry} material={parts.material} renderOrder={1000} frustumCulled={false} />;
}

const vignetteOnFor = (speed: number) => (useComfort.getState().vignette === false ? 0 : Math.min(1, speed / WALK_SPEED));
