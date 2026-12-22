"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import {
  BoxGeometry,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  Quaternion,
  Vector3,
  type Group,
  type InterleavedBufferAttribute,
} from "three";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/examples/jsm/lines/LineSegmentsGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { dialectContinuumData, type DialectItem } from "@/lib/constants/lab-data";
import { usePanelBridge } from "../../_lib/panel-bridge";
import { lexiconColumns, conceptShown, tileWords } from "../../_lib/lexicon";
import { GAP, type Bay } from "../layout";
import { InkEdges, geometryEdges, usePlaster } from "../ink";
import { Label } from "../label";
import { useMotion } from "../motion";
import { setMoving } from "../moving";
import { useHover } from "../hover";
import { wasDrag } from "../pointer";
import { INK, MUTED } from "../theme";
import { timeScale } from "../dev-time";
import { useExhibitFrame } from "./frame";
import { useSolid } from "./geometry";
import type { ExhibitProps } from "./types";
import { frameRect, type Obstacle } from "./footprint";

/**
 * Station 5, the lexicon. A tall wall of square plaster tiles: one row per
 * concept, one column per variety (Asante Twi, Akuapem Twi, Fante, Nzema,
 * Ghanaian Pidgin), the varieties' names carved above. Each tile carries its
 * word. Choosing a category pushes the other rows back into the wall; choosing
 * a concept, here or in the panel's table, slides its row forward and puts its
 * sound change on the plaque in front.
 *
 * The 40 tiles are one instanced mesh, and their outlines one set of lines,
 * rewritten as rows move. Each tile's word is its own <Label> (a drei Text),
 * which measured within budget against one batched text (see _lib/lexicon.ts).
 *
 * The exhibit's own frame: x left to right on screen, y up, z towards the visitor.
 */

const ROWS = dialectContinuumData.length;
const COLS = lexiconColumns.length;
/** Tile pitch and face, metres. */
const P = 0.27;
const TILE = { face: 0.25, depth: 0.06 };
const WALL = { margin: 0.06, concept: 0.8, base: 0.08, head: 0.26, depth: 0.14, face: -1.45 };
const WALL_W = 2 * WALL.margin + WALL.concept + COLS * P;
const WALL_H = WALL.base + ROWS * P + WALL.head;
const X0 = -WALL_W / 2 + WALL.margin;
/** How far each row stands out from where it rests: pushed back into the wall, or slid forward. */
const OFFSET = { back: -(TILE.depth - 0.012), forward: 0.2 };
const SLIDE_MS = 320;
const WORD = { size: 0.055, max: TILE.face - 0.03 };
const PLAQUE = { w: 1.5, h: 0.34, z: 0.3, top: 0.44, tilt: (55 * Math.PI) / 180, d: 0.04 };

const rowY = (i: number) => WALL.base + (ROWS - i - 0.5) * P;
const colX = (j: number) => X0 + WALL.concept + (j + 0.5) * P;
/** z of a tile's centre with its row at rest. */
const REST_Z = WALL.face + TILE.depth / 2 + 0.004;

const TILE_EDGES = (() => {
  const g = new BoxGeometry(TILE.face, TILE.face, TILE.depth);
  const e = geometryEdges(g);
  g.dispose();
  return e;
})();

const matrix = new Matrix4();
const position = new Vector3();
const identity = new Quaternion();
const one = new Vector3(1, 1, 1);

/** The wall, its feet, and the plaque's stand: one piece of plaster. */
function WallBody() {
  const plaster = usePlaster();
  const { geometry, edges } = useSolid(() => {
    const wall = new BoxGeometry(WALL_W, WALL_H - GAP, WALL.depth).translate(0, GAP + (WALL_H - GAP) / 2, WALL.face - WALL.depth / 2);
    const feet = [-1, 1].map((s) =>
      new BoxGeometry(0.12, 0.16, 0.7).translate(s * (WALL_W / 2 - 0.08), GAP + 0.08, WALL.face - WALL.depth / 2),
    );
    // A rule under the varieties' names, and one between the concepts and the tiles.
    const ruleY = WALL.base + ROWS * P + 0.012;
    const rule = new BoxGeometry(WALL_W - 2 * WALL.margin, 0.012, 0.012).translate(0, ruleY, WALL.face + 0.006);
    return [wall, ...feet, rule];
  }, []);
  return (
    <group>
      <mesh geometry={geometry} material={plaster} />
      <InkEdges positions={edges} />
    </group>
  );
}

/** A low reading stand in front of the wall: the chosen concept and its sound change. */
function Plaque({ item, facing }: { item: DialectItem | undefined; facing: number }) {
  const plaster = usePlaster();
  const { geometry, edges } = useSolid(() => {
    const plate = new BoxGeometry(PLAQUE.w, PLAQUE.h, PLAQUE.d).translate(0, -PLAQUE.h / 2, -PLAQUE.d / 2);
    // Tilted back about its top edge: the bottom edge comes down and towards the visitor.
    plate.rotateX(-PLAQUE.tilt).translate(0, PLAQUE.top, 0);
    const mid = { y: PLAQUE.top - (PLAQUE.h / 2) * Math.cos(PLAQUE.tilt), z: (PLAQUE.h / 2) * Math.sin(PLAQUE.tilt) };
    const legH = mid.y - GAP;
    const legs = [-1, 1].map((s) =>
      new BoxGeometry(0.06, legH, 0.06).translate(s * (PLAQUE.w / 2 - 0.12), GAP + legH / 2, mid.z - 0.06),
    );
    return [plate, ...legs];
  }, []);

  // Text lies on the plate's face, top edge away from the visitor.
  return (
    <group position={[0, 0, PLAQUE.z]} rotation={[0, facing, 0]}>
      <mesh geometry={geometry} material={plaster} />
      <InkEdges positions={edges} />
      <group position={[0, PLAQUE.top, 0]} rotation={[-PLAQUE.tilt, 0, 0]}>
        <group position={[0, 0, 0.002]}>
          {item ? (
            <>
              <Label fontSize={0.056} color={INK} anchorX="left" anchorY="top" position={[-PLAQUE.w / 2 + 0.07, -0.045, 0]}>
                {item.english}
              </Label>
              <Label
                fontSize={0.042}
                color={INK}
                anchorX="left"
                anchorY="top"
                maxWidth={PLAQUE.w - 0.14}
                lineHeight={1.25}
                position={[-PLAQUE.w / 2 + 0.07, -0.12, 0]}
              >
                {item.phonologicalNote ?? ""}
              </Label>
            </>
          ) : (
            <Label fontSize={0.048} color={MUTED} anchorX="center" anchorY="middle" position={[0, -PLAQUE.h / 2, 0]}>
              Choose a concept to read the sound change behind it.
            </Label>
          )}
        </group>
      </group>
    </group>
  );
}

export function TileWall({ bay, active, reduceMotion }: ExhibitProps) {
  const [bridge, setBridge] = usePanelBridge("lexicon");
  const frame = useExhibitFrame(bay);
  const plaster = usePlaster();
  const motion = useMotion();
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  const gl = useThree((s) => s.gl);

  const tiles = useRef<InstancedMesh>(null);
  const hit = useRef<InstancedMesh>(null);
  const moving = useRef<Group>(null);
  const rowGroups = useRef<(Group | null)[]>([]);
  const tileGeometry = useMemo(() => new BoxGeometry(TILE.face, TILE.face, TILE.depth), []);
  const hitMaterial = useMemo(() => new MeshBasicMaterial({ visible: false }), []);

  // All the tiles' outlines as one set of lines, rewritten in place as rows move.
  const lines = useMemo(() => {
    const data = new Float32Array(ROWS * COLS * TILE_EDGES.length);
    const geometry = new LineSegmentsGeometry().setPositions(data);
    const material = new LineMaterial({ color: INK, linewidth: 1, worldUnits: false });
    material.fog = true;
    const object = new LineSegments2(geometry, material);
    object.frustumCulled = false;
    object.raycast = () => {};
    return { data, geometry, material, object };
  }, []);
  useEffect(() => {
    lines.material.resolution.set(size.width, size.height);
  }, [lines, size.width, size.height]);
  useEffect(
    () => () => {
      tileGeometry.dispose();
      hitMaterial.dispose();
      lines.geometry.dispose();
      lines.material.dispose();
    },
    [tileGeometry, hitMaterial, lines],
  );

  // Where each row wants to be, and where it is.
  const want = (i: number) => {
    const item = dialectContinuumData[i];
    if (!conceptShown(item, bridge.category)) return OFFSET.back;
    return item.english === bridge.selected ? OFFSET.forward : 0;
  };
  const offsets = useRef<number[] | null>(null);
  if (!offsets.current) offsets.current = dialectContinuumData.map((_, i) => want(i));

  const last = useRef(0);
  const apply = (now: number) => {
    const mesh = tiles.current;
    const hitMesh = hit.current;
    if (!mesh || !hitMesh) return false;
    const dt = Math.min(Math.max(now - (last.current || now), 0), 100);
    last.current = now;
    const step = reduceMotion ? Infinity : (dt / (SLIDE_MS * timeScale())) * (OFFSET.forward - OFFSET.back);
    let still = true;
    let k = 0;
    for (let i = 0; i < ROWS; i++) {
      const target = want(i);
      const cur = offsets.current![i];
      const next = Math.abs(target - cur) <= step ? target : cur + Math.sign(target - cur) * step;
      offsets.current![i] = next;
      if (next !== target) still = false;
      const z = REST_Z + next;
      for (let j = 0; j < COLS; j++) {
        const n = i * COLS + j;
        position.set(colX(j), rowY(i), z);
        matrix.compose(position, identity, one);
        mesh.setMatrixAt(n, matrix);
        hitMesh.setMatrixAt(n, matrix);
        for (let p = 0; p < TILE_EDGES.length; p += 3) {
          lines.data[k++] = TILE_EDGES[p] + position.x;
          lines.data[k++] = TILE_EDGES[p + 1] + position.y;
          lines.data[k++] = TILE_EDGES[p + 2] + position.z;
        }
      }
      const g = rowGroups.current[i];
      if (g) g.position.z = z + TILE.depth / 2 + 0.002;
    }
    mesh.instanceMatrix.needsUpdate = true;
    hitMesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    hitMesh.computeBoundingSphere();
    (lines.geometry.getAttribute("instanceStart") as InterleavedBufferAttribute).data.needsUpdate = true;
    return !still;
  };

  const running = useRef(false);
  const keep = (movingNow: boolean) => {
    if (movingNow && !running.current) {
      running.current = true;
      motion.begin("tile-wall");
    } else if (!movingNow && running.current) {
      running.current = false;
      motion.end("tile-wall");
    }
  };
  useLayoutEffect(() => {
    last.current = 0;
    keep(apply(performance.now()));
    if (moving.current) setMoving(moving.current);
    // The hidden copy for pointing stays on the default layer, where the pointer looks.
    hit.current?.layers.set(0);
    invalidate();
  });
  useFrame(() => {
    if (running.current) keep(apply(performance.now()));
  });
  useEffect(() => () => motion.end("tile-wall"), [motion]);

  const itemAt = (instance: number | undefined) =>
    instance === undefined ? null : { item: dialectContinuumData[Math.floor(instance / COLS)], col: instance % COLS };

  const onMove = (e: ThreeEvent<PointerEvent>) => {
    if (!active) return;
    const at = itemAt(e.instanceId);
    if (!at || !conceptShown(at.item, bridge.category)) return;
    e.stopPropagation();
    gl.domElement.style.cursor = "pointer";
    if (e.nativeEvent.pointerType === "touch") return;
    const column = lexiconColumns[at.col];
    useHover
      .getState()
      .show(bay.index, e.nativeEvent.clientX, e.nativeEvent.clientY, `${at.item.english} · ${column.name}: ${at.item[column.key]}`);
  };
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    if (!active || wasDrag(e)) return;
    const at = itemAt(e.instanceId);
    // Rows pushed back are out of the chosen category: clicking them goes no further than the bay.
    if (!at || !conceptShown(at.item, bridge.category)) return;
    e.stopPropagation();
    setBridge({ selected: bridge.selected === at.item.english ? null : at.item.english });
  };

  const selected = dialectContinuumData.find((i) => i.english === bridge.selected);
  const titleX = X0 + 0.02;
  const headY = WALL.base + ROWS * P + WALL.head / 2 + 0.01;

  return (
    <group position={frame.position} quaternion={frame.quaternion}>
      <WallBody />

      {/* Carved into the wall: the station's name over the concepts, the varieties over their columns. */}
      <group position={[0, 0, WALL.face + 0.002]}>
        <Label fontSize={0.05} color={MUTED} anchorX="left" anchorY="bottom" position={[titleX, headY + 0.005, 0]}>
          05
        </Label>
        <Label fontSize={0.11} color={INK} anchorX="left" anchorY="top" position={[titleX, headY + 0.01, 0]}>
          Lexicon
        </Label>
        {lexiconColumns.map((c, j) => (
          <Label key={c.key} fontSize={0.056} color={INK} anchorX="center" anchorY="middle" position={[colX(j), headY - 0.02, 0]}>
            {c.short}
          </Label>
        ))}
        {dialectContinuumData.map((item, i) => (
          <Label
            key={item.english}
            fontSize={0.052}
            color={conceptShown(item, bridge.category) ? INK : MUTED}
            anchorX="left"
            anchorY="middle"
            maxWidth={WALL.concept - 0.06}
            lineHeight={1.15}
            position={[titleX, rowY(i), 0]}
          >
            {item.english}
          </Label>
        ))}
      </group>

      <group ref={moving}>
        <instancedMesh ref={tiles} args={[tileGeometry, plaster, ROWS * COLS]} frustumCulled={false} />
        <primitive object={lines.object} />
        {dialectContinuumData.map((item, i) => {
          const shown = conceptShown(item, bridge.category);
          return (
            <group
              key={item.english}
              ref={(el) => {
                rowGroups.current[i] = el;
              }}
            >
              {lexiconColumns.map((c, j) => (
                <Label
                  key={c.key}
                  fontSize={WORD.size}
                  color={shown ? INK : MUTED}
                  anchorX="center"
                  anchorY="middle"
                  textAlign="center"
                  maxWidth={WORD.max}
                  lineHeight={1.1}
                  position={[colX(j), rowY(i), 0]}
                >
                  {tileWords(item[c.key])}
                </Label>
              ))}
            </group>
          );
        })}
      </group>
      <instancedMesh
        ref={hit}
        args={[tileGeometry, hitMaterial, ROWS * COLS]}
        onPointerMove={onMove}
        onPointerOut={() => {
          gl.domElement.style.cursor = "";
          useHover.getState().hide(bay.index);
        }}
        onClick={onClick}
      />

      <Plaque item={selected} facing={frame.face(0, PLAQUE.z)} />
    </group>
  );
}

/** What a walking visitor can't pass through: the wall on its feet, and the plaque's stand. */
export function footprint(bay: Bay): Obstacle[] {
  const back = WALL.face - WALL.depth / 2;
  return [
    frameRect(bay, -WALL_W / 2, WALL_W / 2, back - 0.35, back + 0.35),
    frameRect(bay, -PLAQUE.w / 2, PLAQUE.w / 2, PLAQUE.z - 0.05, PLAQUE.z + PLAQUE.h * Math.sin(PLAQUE.tilt) + 0.04),
  ];
}
