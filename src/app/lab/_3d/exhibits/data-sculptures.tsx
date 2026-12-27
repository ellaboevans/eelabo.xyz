"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useThree, type ThreeEvent } from "@react-three/fiber";
import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Plane,
  Quaternion,
  Shape,
  ShapeGeometry,
  Vector3,
} from "three";
import { findingsFigures, researchPaper } from "@/lib/constants/lab-data";
import { usePanelBridge, type FindingKey } from "../../_lib/panel-bridge";
import { GAP, type Bay } from "../layout";
import { InkEdges, usePlaster } from "../ink";
import { Label } from "../label";
import { useHover } from "../hover";
import { wasDrag } from "../pointer";
import { CARD as CARD_COLOUR, INK, MEANING, MUTED, PAPER, PLASTER, PLASTER_ROUGHNESS } from "../theme";
import { useExhibitFrame } from "./frame";
import { useSolid } from "./geometry";
import type { ExhibitProps } from "./types";
import { frameCircle, frameRect, type Obstacle } from "./footprint";

/**
 * Station 6, findings. Three data sculptures built from the paper's numbers
 * (findingsFigures in lab-data, from REPORT.md), and a lectern with the paper:
 *
 * - Columns: for each model, the error rate on Twi tweets typed with ɛ and ɔ
 *   beside the rate on tweets typed with plain e and o, at 1.4 m to 100%.
 * - Two figures: Ghanaian Pidgin recognised 88% of the time with Nigerian
 *   markers, 22% without, each filled to its share from the feet up.
 * - A stack of 100 cards, 48 of them standing out, carved "Wolof": the share
 *   of Pidgin tweets AfroLID labels Wolof.
 *
 * Pointing at a sculpture names its finding; clicking it marks the finding in
 * the panel, and choosing one there outlines its sculpture here (shared through
 * usePanelBridge("findings")).
 *
 * The exhibit's own frame: x left to right on screen, y up, z towards the visitor.
 */

const SPOTS = {
  columns: { x: -1.55, z: -0.75 },
  figures: { x: 0.42, z: -1.2 },
  cards: { x: 1.42, z: -0.85 },
  lectern: { x: 1.95, z: 0.55 },
} as const;

type Pointing = {
  focused: boolean;
  handlers: {
    onPointerMove: (e: ThreeEvent<PointerEvent>) => void;
    onPointerOut: () => void;
    onClick: (e: ThreeEvent<MouseEvent>) => void;
  };
};

/* ------------------------------------------------------------------------ */
/* Columns: error rates with and without ɛ ɔ                                 */
/* ------------------------------------------------------------------------ */

const COL = { scale: 1.4, w: 0.22, gap: 0.035, pitch: 0.6, d: 0.22 };
const BASE = { h: 0.31, d: 0.5 };
/** Below this height a value won't fit on its column, and is carved on the base in front of it instead. */
const ROOM_FOR_VALUE = 0.16;

function Columns({ facing, pointing }: { facing: number; pointing: Pointing }) {
  const plaster = usePlaster();
  const { models } = findingsFigures.orthography;
  const baseW = models.length * COL.pitch + 0.12;
  const pairX = (i: number) => (i - (models.length - 1) / 2) * COL.pitch;
  const columnX = (i: number, which: 0 | 1) => pairX(i) + (which === 0 ? -1 : 1) * (COL.w / 2 + COL.gap / 2);
  const height = (rate: number) => (rate / 100) * COL.scale;

  const { geometry, edges } = useSolid(() => {
    const base = new BoxGeometry(baseW, BASE.h - GAP, BASE.d).translate(0, GAP + (BASE.h - GAP) / 2, 0);
    const columns = models.flatMap((m, i) =>
      ([0, 1] as const).map((which) => {
        const h = height(which === 0 ? m.withLetters : m.plain);
        return new BoxGeometry(COL.w, h, COL.d).translate(columnX(i, which), BASE.h + h / 2, -0.04);
      }),
    );
    return [base, ...columns];
  }, []);

  const front = BASE.d / 2 + 0.002;
  return (
    <group position={[SPOTS.columns.x, 0, SPOTS.columns.z]} rotation={[0, facing, 0]} {...pointing.handlers}>
      <mesh geometry={geometry} material={plaster} />
      <InkEdges positions={edges} width={pointing.focused ? 2.2 : 1} />
      {models.map((m, i) =>
        ([0, 1] as const).map((which) => {
          const rate = which === 0 ? m.withLetters : m.plain;
          const h = height(rate);
          const colour = which === 0 ? INK : MEANING.error;
          const x = columnX(i, which);
          const onColumn = h >= ROOM_FOR_VALUE;
          return (
            <group key={`${m.model}-${which}`}>
              {onColumn ? (
                <Label fontSize={0.085} color={colour} anchorX="center" anchorY="top" position={[x, BASE.h + h - 0.035, -0.04 + COL.d / 2 + 0.002]}>
                  {`${rate}%`}
                </Label>
              ) : (
                // Too short to carry it: carved standing on the base, just in front of the stub.
                <Label fontSize={0.085} color={colour} anchorX="center" anchorY="bottom" position={[x, BASE.h + h + 0.05, 0.1]}>
                  {`${rate}%`}
                </Label>
              )}
              <Label fontSize={0.082} color={MUTED} anchorX="center" anchorY="top" position={[x, BASE.h - 0.02, front]}>
                {which === 0 ? "ɛ ɔ" : "e o"}
              </Label>
            </group>
          );
        }),
      )}
      {models.map((m, i) => (
        <Label key={m.model} fontSize={0.085} color={INK} anchorX="center" anchorY="bottom" position={[pairX(i), 0.03, front]}>
          {m.model}
        </Label>
      ))}
    </group>
  );
}

/* ------------------------------------------------------------------------ */
/* Two figures: Pidgin recall with and without Nigerian markers              */
/* ------------------------------------------------------------------------ */

const FIGURE = { height: 1.22, depth: 0.07, spread: 0.6 };
const FIG_BASE = { w: 1.25, h: 0.31, d: 0.42 };

/** A standing figure, 1.22 m tall, centred on x = 0, feet on y = 0, facing +z. */
function figureShapes(): Shape[] {
  const body = new Shape();
  body.moveTo(-0.13, 0);
  body.lineTo(-0.03, 0);
  body.lineTo(0, 0.4);
  body.lineTo(0.03, 0);
  body.lineTo(0.13, 0);
  body.lineTo(0.135, 0.56);
  body.quadraticCurveTo(0.21, 0.6, 0.2, 0.9);
  body.quadraticCurveTo(0.19, 0.99, 0.1, 0.99);
  body.lineTo(-0.1, 0.99);
  body.quadraticCurveTo(-0.19, 0.99, -0.2, 0.9);
  body.quadraticCurveTo(-0.21, 0.6, -0.135, 0.56);
  body.lineTo(-0.13, 0);
  const head = new Shape();
  head.absarc(0, 1.115, 0.105, 0, Math.PI * 2, false);
  return [body, head];
}

function Figures({
  facing,
  pointing,
  frameY,
}: {
  facing: number;
  pointing: Pointing;
  /** World height of the exhibit's floor, for the fill's cut. */
  frameY: number;
}) {
  const plaster = usePlaster();
  const gl = useThree((s) => s.gl);
  const { withMarkers, withoutMarkers, markers } = findingsFigures.pidgin;
  const figures = [
    { x: -FIGURE.spread / 2, recall: withMarkers.recall, label: `with ${markers.join(" · ")}` },
    { x: FIGURE.spread / 2, recall: withoutMarkers.recall, label: "without" },
  ];

  const { geometry, edges } = useSolid(() => {
    const base = new BoxGeometry(FIG_BASE.w, FIG_BASE.h - GAP, FIG_BASE.d).translate(0, GAP + (FIG_BASE.h - GAP) / 2, 0);
    const bodies = figures.map((f) =>
      new ExtrudeGeometry(figureShapes(), { depth: FIGURE.depth, bevelEnabled: false, curveSegments: 10 }).translate(
        f.x,
        FIG_BASE.h,
        -FIGURE.depth / 2,
      ),
    );
    return [base, ...bodies];
  }, []);

  // The share recognised, in the warning colour, filled from the feet up: the
  // figure's front face, cut level at its share of the figure's height.
  const fills = useMemo(
    () =>
      figures.map((f) => {
        const plane = new Plane(new Vector3(0, -1, 0), frameY + FIG_BASE.h + (f.recall / 100) * FIGURE.height);
        const material = new MeshBasicMaterial({ color: MEANING.warning, clippingPlanes: [plane], side: DoubleSide });
        const geometry = new ShapeGeometry(figureShapes(), 10).translate(f.x, FIG_BASE.h, FIGURE.depth / 2 + 0.002);
        return { material, geometry };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [frameY],
  );
  useEffect(() => {
    gl.localClippingEnabled = true;
  }, [gl]);
  useEffect(
    () => () =>
      fills.forEach((f) => {
        f.material.dispose();
        f.geometry.dispose();
      }),
    [fills],
  );

  const front = FIG_BASE.d / 2 + 0.002;
  return (
    <group position={[SPOTS.figures.x, 0, SPOTS.figures.z]} rotation={[0, facing, 0]} {...pointing.handlers}>
      <mesh geometry={geometry} material={plaster} />
      {fills.map((f, i) => (
        <mesh key={i} geometry={f.geometry} material={f.material} />
      ))}
      <InkEdges positions={edges} width={pointing.focused ? 2.2 : 1} />
      {figures.map((f) => (
        <group key={f.x}>
          <Label fontSize={0.1} color={MEANING.warning} anchorX="center" anchorY="top" position={[f.x, FIG_BASE.h - 0.02, front]}>
            {`${f.recall}%`}
          </Label>
          <Label fontSize={0.082} color={INK} anchorX="center" anchorY="bottom" position={[f.x, 0.03, front]}>
            {f.label}
          </Label>
        </group>
      ))}
    </group>
  );
}

/* ------------------------------------------------------------------------ */
/* A stack of 100 cards, 48 marked Wolof                                    */
/* ------------------------------------------------------------------------ */

const CARD = { w: 0.32, d: 0.44, t: 0.0085, pitch: 0.0105, out: 0.06 };
const STACK_BASE = { w: 0.56, h: 0.16, d: 0.62 };
const TOTAL = 100;

function CardStack({ facing, pointing }: { facing: number; pointing: Pointing }) {
  const plaster = usePlaster();
  const marked = findingsFigures.wolof.percent;
  const mesh = useRef<InstancedMesh>(null);
  const card = useMemo(() => new BoxGeometry(CARD.w, CARD.t, CARD.d), []);
  const material = useMemo(
    () =>
      new MeshStandardMaterial({
        // Per-card instance colours carry the palette; white leaves them untouched.
        color: "#ffffff",
        roughness: PLASTER_ROUGHNESS,
        metalness: 0,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      }),
    [],
  );
  useEffect(
    () => () => {
      card.dispose();
      material.dispose();
    },
    [card, material],
  );

  // A hand-made stack: each card a little off square. The marked cards, at the bottom, stand out to the front.
  const placement = useMemo(
    () =>
      Array.from({ length: TOTAL }, (_, i) => {
        const wobble = Math.sin(i * 12.9898) * 43758.5453;
        const r = wobble - Math.floor(wobble) - 0.5;
        return {
          y: STACK_BASE.h + CARD.t / 2 + i * CARD.pitch,
          x: r * 0.012,
          z: (i < marked ? CARD.out : 0) + r * 0.008,
          turn: r * 0.035,
          marked: i < marked,
        };
      }),
    [marked],
  );
  useLayoutEffect(() => {
    const m = mesh.current;
    if (!m) return;
    const matrix = new Matrix4();
    const q = new Quaternion();
    const up = new Vector3(0, 1, 0);
    const plasterColour = new Color(PLASTER);
    const markColour = new Color(MEANING.error);
    placement.forEach((p, i) => {
      matrix.compose(new Vector3(p.x, p.y, p.z), q.setFromAxisAngle(up, p.turn), new Vector3(1, 1, 1));
      m.setMatrixAt(i, matrix);
      m.setColorAt(i, p.marked ? markColour : plasterColour);
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.computeBoundingSphere();
  }, [placement]);

  const top = STACK_BASE.h + TOTAL * CARD.pitch;
  const split = STACK_BASE.h + marked * CARD.pitch;
  const { geometry, edges } = useSolid(
    () => [new BoxGeometry(STACK_BASE.w, STACK_BASE.h - GAP, STACK_BASE.d).translate(0, GAP + (STACK_BASE.h - GAP) / 2, 0)],
    [],
  );
  // Ink outlines the two blocks, not every card: the marked block, and the rest above it.
  const outlines = useMemo(() => {
    const lines: number[] = [];
    const rect = (y0: number, y1: number, z: number) => {
      const hx = CARD.w / 2;
      const hz = CARD.d / 2;
      const corners = [
        [-hx, -hz],
        [hx, -hz],
        [hx, hz],
        [-hx, hz],
      ];
      for (let k = 0; k < 4; k++) {
        const [ax, az] = corners[k];
        const [bx, bz] = corners[(k + 1) % 4];
        lines.push(ax, y0, az + z, bx, y0, bz + z, ax, y1, az + z, bx, y1, bz + z, ax, y0, az + z, ax, y1, az + z);
      }
    };
    rect(STACK_BASE.h, split, CARD.out);
    rect(split, top, 0);
    return lines;
  }, [split, top]);

  return (
    <group position={[SPOTS.cards.x, 0, SPOTS.cards.z]} rotation={[0, facing, 0]} {...pointing.handlers}>
      <mesh geometry={geometry} material={plaster} />
      <InkEdges positions={edges} />
      <instancedMesh ref={mesh} args={[card, material, TOTAL]} />
      <InkEdges positions={outlines} width={pointing.focused ? 2.2 : 1} />
      <Label
        fontSize={0.085}
        color={PAPER}
        anchorX="center"
        anchorY="middle"
        position={[0, (STACK_BASE.h + split) / 2, CARD.out + CARD.d / 2 + 0.004]}
      >
        Wolof
      </Label>
      <Label fontSize={0.062} color={MUTED} anchorX="center" anchorY="middle" maxWidth={CARD.w - 0.04} textAlign="center" position={[0, (split + top) / 2, CARD.d / 2 + 0.004]}>
        {`${TOTAL - marked} other labels`}
      </Label>
      <Label fontSize={0.075} color={MEANING.error} anchorX="center" anchorY="middle" position={[0, STACK_BASE.h / 2, STACK_BASE.d / 2 + 0.002]}>
        {`${marked} of 100`}
      </Label>
    </group>
  );
}

/* ------------------------------------------------------------------------ */
/* The lectern with the paper                                                */
/* ------------------------------------------------------------------------ */

const LECTERN = { h: 1.05, top: { w: 0.78, d: 0.6 }, tilt: (24 * Math.PI) / 180 };

function Lectern({ facing, pointing }: { facing: number; pointing: Pointing }) {
  const plaster = usePlaster();
  const { geometry, edges } = useSolid(() => {
    const post = new CylinderGeometry(0.045, 0.06, LECTERN.h - 0.05, 16).translate(0, GAP + (LECTERN.h - 0.05) / 2, 0);
    const foot = new CylinderGeometry(0.22, 0.24, 0.05, 24).translate(0, GAP + 0.025, 0);
    const top = new BoxGeometry(LECTERN.top.w, 0.04, LECTERN.top.d).rotateX(LECTERN.tilt).translate(0, LECTERN.h, 0);
    const lip = new BoxGeometry(LECTERN.top.w, 0.05, 0.03)
      .translate(0, 0.035, LECTERN.top.d / 2)
      .rotateX(LECTERN.tilt)
      .translate(0, LECTERN.h, 0);
    return [post, foot, top, lip];
  }, []);
  const paper = useMemo(() => {
    const g = new BoxGeometry(0.66, 0.004, 0.5);
    return { geometry: g, material: new MeshBasicMaterial({ color: CARD_COLOUR }) };
  }, []);
  useEffect(
    () => () => {
      paper.geometry.dispose();
      paper.material.dispose();
    },
    [paper],
  );

  return (
    <group position={[SPOTS.lectern.x, 0, SPOTS.lectern.z]} rotation={[0, facing, 0]} {...pointing.handlers}>
      <mesh geometry={geometry} material={plaster} />
      <InkEdges positions={edges} width={pointing.focused ? 2.2 : 1} />
      <group position={[0, LECTERN.h + 0.022, 0]} rotation={[LECTERN.tilt, 0, 0]}>
        <mesh geometry={paper.geometry} material={paper.material} />
        <group rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.003, 0]}>
          <Label fontSize={0.034} color={MUTED} anchorX="left" anchorY="top" position={[-0.29, 0.215, 0]}>
            {researchPaper.kind}
          </Label>
          <Label
            fontSize={0.05}
            color={INK}
            anchorX="left"
            anchorY="top"
            maxWidth={0.58}
            lineHeight={1.18}
            position={[-0.29, 0.16, 0]}
          >
            {researchPaper.title}
          </Label>
          <Label fontSize={0.034} color={MUTED} anchorX="left" anchorY="bottom" position={[-0.29, -0.215, 0]}>
            {`${researchPaper.author} · ${researchPaper.date}`}
          </Label>
        </group>
      </group>
    </group>
  );
}

/* ------------------------------------------------------------------------ */
/* The exhibit                                                               */
/* ------------------------------------------------------------------------ */

const TIPS: Record<FindingKey, string> = {
  orthography: "Error rates, Twi tweets: with ɛ ɔ against plain e o",
  pidgin: "Ghanaian Pidgin recall: 88% with Nigerian markers, 22% without",
  wolof: "AfroLID labels 48% of Pidgin tweets Wolof",
  paper: "The paper",
};

export function DataSculptures({ bay, active }: ExhibitProps) {
  const [bridge, setBridge] = usePanelBridge("findings");
  const frame = useExhibitFrame(bay);
  const gl = useThree((s) => s.gl);

  const pointing = (key: FindingKey): Pointing => ({
    focused: bridge.focus === key,
    handlers: {
      onPointerMove: (e) => {
        if (!active) return;
        e.stopPropagation();
        gl.domElement.style.cursor = "pointer";
        if (e.nativeEvent.pointerType !== "touch") useHover.getState().show(bay.index, e.nativeEvent.clientX, e.nativeEvent.clientY, TIPS[key]);
      },
      onPointerOut: () => {
        gl.domElement.style.cursor = "";
        useHover.getState().hide(bay.index);
      },
      onClick: (e) => {
        if (!active || wasDrag(e)) return;
        e.stopPropagation();
        setBridge({ focus: bridge.focus === key ? null : key });
      },
    },
  });

  return (
    <group position={frame.position} quaternion={frame.quaternion}>
      <Columns facing={frame.face(SPOTS.columns.x, SPOTS.columns.z) * 0.5} pointing={pointing("orthography")} />
      <Figures facing={frame.face(SPOTS.figures.x, SPOTS.figures.z) * 0.5} pointing={pointing("pidgin")} frameY={frame.position.y} />
      <CardStack facing={frame.face(SPOTS.cards.x, SPOTS.cards.z) * 0.6} pointing={pointing("wolof")} />
      <Lectern facing={frame.face(SPOTS.lectern.x, SPOTS.lectern.z)} pointing={pointing("paper")} />
    </group>
  );
}

/** What a walking visitor can't pass through: each sculpture's base, and the lectern. */
export function footprint(bay: Bay): Obstacle[] {
  const box = (x: number, z: number, w: number, d: number) => frameRect(bay, x - w / 2, x + w / 2, z - d / 2, z + d / 2);
  const columnsW = findingsFigures.orthography.models.length * COL.pitch + 0.12;
  return [
    box(SPOTS.columns.x, SPOTS.columns.z, columnsW, BASE.d),
    box(SPOTS.figures.x, SPOTS.figures.z, FIG_BASE.w, FIG_BASE.d),
    box(SPOTS.cards.x, SPOTS.cards.z, STACK_BASE.w, STACK_BASE.d),
    frameCircle(bay, SPOTS.lectern.x, SPOTS.lectern.z, 0.25),
  ];
}
