"use client";

/**
 * "Also made here": freestanding boards in the empty spaces across the corridor
 * from the bays, one per project in the showcase (see _lib/showcase.ts), turned
 * towards a visitor walking in from the foyer. Clicking one opens the project's
 * details, the same dialog as the Projects page; the Foyer's panel lists the same
 * projects for the keyboard, screen readers and the classic lab.
 *
 * Cheap to draw: every board's plaster and outline is one mesh and one set of
 * lines, each picture is a plane, and the captions are Labels, which the
 * readability pass hides when they're too small to read.
 */

import { Suspense, useEffect, useMemo } from "react";
import { useThree, type ThreeEvent } from "@react-three/fiber";
import { useTexture } from "@react-three/drei";
import { BoxGeometry, Euler, Matrix4, MeshBasicMaterial, Quaternion, SRGBColorSpace, Vector3, type Texture } from "three";
import { showcase, useShowcase, type ShowcaseItem } from "../_lib/showcase";
import { useLab } from "../_lib/store";
import { CORRIDOR_HALF, FLOOR_Y, STEP } from "./layout";
import { InkEdges, usePlaster } from "./ink";
import { useSolid } from "./exhibits/geometry";
import { Label } from "./label";
import { wasDrag } from "./pointer";
import { useHover } from "./hover";
import { INK, MUTED } from "./theme";

/* Every board is the same size: a 16:9 picture over a caption strip. */
const W = 1.25; // picture width
const H = W * (9 / 16); // picture height
const PAD = 0.07; // plaster around the picture
const CAP = W * 0.27; // caption strip under the picture
const TOP = 1.95; // top of the panel, above the floor
const DEPTH = 0.05;
const PICTURE_Y = TOP - PAD - H / 2; // centre of the picture
const PANEL_Y = PICTURE_Y - CAP / 2; // centre of the whole panel
const PANEL_H = H + PAD * 2 + CAP;
const BOTTOM = PICTURE_Y - H / 2 - PAD - CAP; // underside of the panel
const CAPTION_TOP = PICTURE_Y - H / 2 - PAD;

interface Placed {
  item: ShowcaseItem;
  /** The station across the corridor, for the hover tooltip. */
  station: number;
  position: [number, number, number];
  rotationY: number;
}

/** Across from Continuum, Token Tax, Orthography, Lexicon and Findings, one per gap. */
const placed: Placed[] = showcase.map((item, k) => {
  const station = k + 1;
  const side = station % 2 === 0 ? -1 : 1; // opposite that station's bay
  // Face the corridor, turned 40° towards a visitor walking in from the foyer (+z).
  const rotationY = (-side * Math.PI) / 2 + side * (Math.PI / 180) * 40;
  return { item, station, position: [side * (CORRIDOR_HALF - 0.45), FLOOR_Y, -station * STEP + 1.2], rotationY };
});

const transformOf = (p: Placed) =>
  new Matrix4().compose(new Vector3(...p.position), new Quaternion().setFromEuler(new Euler(0, p.rotationY, 0)), new Vector3(1, 1, 1));

/** All the boards' plaster: each panel, its two legs and its base. */
function Stands() {
  const plaster = usePlaster();
  const { geometry, edges } = useSolid(
    () =>
      placed.flatMap((p) => {
        const m = transformOf(p);
        const box = (w: number, h: number, d: number, x: number, y: number, z: number) =>
          new BoxGeometry(w, h, d).translate(x, y, z).applyMatrix4(m);
        return [
          box(W + PAD * 2, PANEL_H, DEPTH, 0, PANEL_Y, 0),
          box(0.04, BOTTOM, 0.04, -0.5, BOTTOM / 2, -0.03),
          box(0.04, BOTTOM, 0.04, 0.5, BOTTOM / 2, -0.03),
          box(1.3, 0.04, 0.34, 0, 0.02, -0.03),
        ];
      }),
    [],
  );
  return (
    <group>
      <mesh geometry={geometry} material={plaster} />
      <InkEdges positions={edges} />
    </group>
  );
}

/** Crop a picture to fill the 16:9 frame, like CSS `object-fit: cover`. */
function cover(texture: Texture) {
  const img = texture.image as { width: number; height: number } | undefined;
  if (!img) return;
  const aspect = img.height / img.width;
  const target = H / W;
  if (aspect > target) texture.repeat.set(1, target / aspect);
  else texture.repeat.set(aspect / target, 1);
  texture.offset.set((1 - texture.repeat.x) / 2, (1 - texture.repeat.y) / 2);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
}

function Picture({ url }: { url: string }) {
  const texture = useTexture(url) as Texture;
  const material = useMemo(() => {
    cover(texture);
    return new MeshBasicMaterial({ map: texture, toneMapped: false });
  }, [texture]);
  useEffect(() => () => material.dispose(), [material]);
  return (
    <mesh position={[0, PICTURE_Y, DEPTH / 2 + 0.002]} material={material}>
      <planeGeometry args={[W, H]} />
    </mesh>
  );
}

/** The panel's face: the picture (or the name, set large), the caption, and the click target. */
function Face({ p }: { p: Placed }) {
  const gl = useThree((s) => s.gl);
  const setOpen = useShowcase((s) => s.setOpen);
  const { item } = p;

  const handlers = {
    onPointerMove: (e: ThreeEvent<PointerEvent>) => {
      if (useLab.getState().viewMode === "vr") return;
      e.stopPropagation();
      if (e.nativeEvent?.pointerType === "touch") return;
      gl.domElement.style.cursor = "pointer";
      if (useLab.getState().viewMode !== "walk")
        useHover.getState().show(p.station, e.nativeEvent.clientX, e.nativeEvent.clientY, `Open ${item.project.name}`);
    },
    onPointerOut: () => {
      gl.domElement.style.cursor = "";
      useHover.getState().hide(p.station);
    },
    onClick: (e: ThreeEvent<MouseEvent>) => {
      // In a headset there's no page to show the details on.
      if (useLab.getState().viewMode === "vr" || wasDrag(e)) return;
      e.stopPropagation();
      gl.domElement.style.cursor = "";
      useHover.getState().hide(p.station);
      if (document.pointerLockElement) document.exitPointerLock();
      setOpen(item.id);
    },
  };

  return (
    <group position={p.position} rotation={[0, p.rotationY, 0]}>
      {/* An invisible face over the panel, so the whole board can be pointed at. */}
      <mesh position={[0, PANEL_Y, DEPTH / 2 + 0.004]} {...handlers}>
        <planeGeometry args={[W + PAD * 2, PANEL_H]} />
        <meshBasicMaterial visible={false} />
      </mesh>
      {item.image ? (
        <Suspense fallback={null}>
          <Picture url={item.image} />
        </Suspense>
      ) : (
        <Label fontSize={W * 0.15} color={INK} anchorX="center" anchorY="middle" position={[0, PICTURE_Y, DEPTH / 2 + 0.003]}>
          {item.project.name}
        </Label>
      )}
      <Label
        fontSize={CAP * 0.36}
        color={INK}
        anchorX="left"
        anchorY="top"
        position={[-W / 2, CAPTION_TOP - CAP * 0.12, DEPTH / 2 + 0.003]}
      >
        {item.project.name}
      </Label>
      <Label
        fontSize={CAP * 0.22}
        color={MUTED}
        anchorX="left"
        anchorY="top"
        position={[-W / 2, CAPTION_TOP - CAP * 0.56, DEPTH / 2 + 0.003]}
      >
        {item.line}
      </Label>
    </group>
  );
}

export function ShowcaseBoards() {
  return (
    <group>
      <Stands />
      {placed.map((p) => (
        <Face key={p.item.id} p={p} />
      ))}
    </group>
  );
}
