"use client";

import { forwardRef, useEffect, useRef, type ComponentProps } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Text } from "@react-three/drei";
import { ArrayCamera, PerspectiveCamera, Quaternion, Vector3, type Object3D } from "three";
import type { Tier } from "../_lib/capability";
import { useLab } from "../_lib/store";
import { FONT_URL, textNoFallback } from "./theme";

/**
 * All 3D text goes through <Label>: it is set in the lab's Akan-safe font
 * (Noto Sans, with ɛ, ɔ, ŋ, tone marks and IPA), and it only shows when it is
 * big enough on screen to read. Too small, at this tier and canvas size, and it
 * hides: the station panel always carries the same words, so the model shows
 * just the shape.
 *
 * Size is judged each frame from the live camera, after the camera has moved
 * (see <ReadabilityPass>, which runs once per frame after the camera rig).
 */

/** Smallest legible size, in CSS pixels of font size, per tier. Lower tiers render at lower pixel ratios. */
export const MIN_TEXT_PX: Record<Tier, number> = { high: 11, medium: 12, low: 13 };
/**
 * In a headset the measure is the eye's own pixels: about 25 per degree on a
 * Quest 3, so 20 is a little under a degree, the smallest that reads without
 * shimmering.
 */
export const MIN_TEXT_PX_XR = 20;

interface Entry {
  object: Object3D;
  /** Font size in world units. */
  fontSize: number;
  /** Override the minimum, e.g. for wall titles that are decorative at small sizes too. */
  minPx?: number;
  /** Whether the label itself wants to be shown, regardless of size. */
  wanted: () => boolean;
}

const registry = new Set<Entry>();
const point = new Vector3();
const forward = new Vector3();
const eye = new Vector3();

/**
 * The on-screen font size, in pixels of `viewportHeight`, of text of `fontSize`
 * world units at `position`. It reads the camera's projection rather than its
 * `fov`, so it holds for a headset's eyes too (projectionMatrix[5] is 1 over the
 * tangent of half the vertical field of view, for any perspective projection).
 */
export function screenPx(camera: PerspectiveCamera, viewportHeight: number, position: Vector3, fontSize: number) {
  camera.getWorldDirection(forward);
  camera.getWorldPosition(eye);
  return screenPxFrom(camera, viewportHeight, position, fontSize);
}

/** screenPx, with the camera's `eye` and `forward` already read for this frame. */
function screenPxFrom(camera: PerspectiveCamera, viewportHeight: number, position: Vector3, fontSize: number) {
  const depth = point.copy(position).sub(eye).dot(forward);
  if (depth <= Math.max(camera.near, 0.01)) return 0;
  const visibleHeight = (2 * depth) / camera.projectionMatrix.elements[5];
  return (fontSize / visibleHeight) * viewportHeight;
}

/**
 * Decides, once per frame, which labels are legible. Place it after the camera
 * rig in the tree, inside the scene's Suspense, so it runs after the camera has
 * moved for the frame.
 */
const scale = new Vector3();
const normal = new Vector3();
const toCamera = new Vector3();
const worldQuat = new Quaternion();
const labelAt = new Vector3();

/**
 * How squarely a label faces the camera: 1 face-on, 0 edge-on, negative from
 * behind. Text at an angle reads smaller by about this much.
 */
function facing(quaternion: Quaternion, at: Vector3) {
  normal.set(0, 0, 1).applyQuaternion(quaternion);
  toCamera.copy(eye).sub(at).normalize();
  return normal.dot(toCamera);
}

export function ReadabilityPass() {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const height = useThree((s) => s.size.height);
  const gl = useThree((s) => s.gl);
  const tier = useLab((s) => s.tier);
  useFrame(() => {
    // In a headset: the left eye's pixels, and the headset's own threshold.
    const xr = gl.xr.isPresenting;
    const eyeHeight = xr ? ((camera as unknown as ArrayCamera).cameras?.[0]?.viewport?.w ?? height) : height;
    const viewHeight = eyeHeight > 0 ? eyeHeight : height;
    const minPx = xr ? MIN_TEXT_PX_XR : MIN_TEXT_PX[tier];
    // The camera once per frame, and each label's world transform once (one walk up its parents,
    // not one per getWorld* call): with a hundred labels this was most of the pass's cost.
    camera.getWorldDirection(forward);
    eye.setFromMatrixPosition(camera.matrixWorld);
    for (const entry of Array.from(registry)) {
      if (!entry.wanted()) {
        entry.object.visible = false;
        continue;
      }
      entry.object.updateWorldMatrix(true, false);
      entry.object.matrixWorld.decompose(labelAt, worldQuat, scale);
      const at = labelAt;
      const face = facing(worldQuat, at);
      // Text seen from behind is mirrored: never shown. At an angle, it counts at its foreshortened size.
      const px = face <= 0.05 ? 0 : screenPxFrom(camera, viewHeight, at, entry.fontSize * scale.y) * Math.min(1, face + 0.15);
      entry.object.visible = px >= (xr ? Math.max(minPx, entry.minPx ?? 0) : (entry.minPx ?? minPx));
      entry.object.userData.screenPx = px;
    }
  });
  return null;
}

/** Counts of labels shown and hidden for size, for the dev HUD and tests. */
export function readabilityReport() {
  let shown = 0;
  let hidden = 0;
  let smallestShown = Infinity;
  for (const e of Array.from(registry)) {
    if (!e.wanted()) continue;
    if (e.object.visible) {
      shown++;
      smallestShown = Math.min(smallestShown, e.object.userData.screenPx ?? Infinity);
    } else hidden++;
  }
  return { shown, hidden, smallestShown: Number.isFinite(smallestShown) ? Math.round(smallestShown * 10) / 10 : null };
}

type TextProps = Omit<ComponentProps<typeof Text>, "font">;

export interface LabelProps extends TextProps {
  /** Hide the label regardless of size. */
  hidden?: boolean;
  /**
   * For labels that appear and disappear every frame (the morphing letters):
   * read each frame instead of `hidden`, without re-rendering React.
   */
  shownWhen?: () => boolean;
  /** Smallest on-screen size to show at; defaults to the tier's minimum. */
  minPx?: number;
  /** Colours by character index from there on (troika's colorRanges), e.g. a word in ink then a muted note. */
  colorRanges?: Record<number, string | number>;
}

/** 3D text in the lab's font, shown only when legible. Starts hidden until its first size check. */
export const Label = forwardRef<Object3D, LabelProps>(function Label(
  { hidden = false, shownWhen, minPx, fontSize = 0.1, characters, onSync, ...props },
  ref,
) {
  const local = useRef<Object3D>(null);
  const invalidate = useThree((s) => s.invalidate);
  const wanted = useRef<() => boolean>(() => !hidden);
  wanted.current = shownWhen ?? (() => !hidden);

  useEffect(() => {
    const object = local.current;
    if (!object) return;
    object.visible = false;
    const entry: Entry = { object, fontSize, minPx, wanted: () => wanted.current() };
    registry.add(entry);
    invalidate();
    return () => {
      registry.delete(entry);
    };
  }, [fontSize, minPx, invalidate]);

  useEffect(() => {
    invalidate();
  }, [hidden, invalidate]);

  return (
    <Text
      {...textNoFallback}
      {...props}
      ref={(object: Object3D | null) => {
        // Hidden from the moment it exists: the size check that may show it runs in a later frame,
        // and a frame can be drawn before the effect below (it once flashed every letter of a new word).
        if (object && object !== local.current) object.visible = false;
        local.current = object;
        if (typeof ref === "function") ref(object);
        else if (ref) ref.current = object;
      }}
      font={FONT_URL}
      fontSize={fontSize}
      characters={characters}
      onSync={(troika) => {
        invalidate();
        onSync?.(troika);
      }}
    />
  );
});
