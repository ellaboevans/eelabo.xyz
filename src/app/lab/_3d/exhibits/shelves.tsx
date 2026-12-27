"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { BoxGeometry, MeshBasicMaterial, MeshStandardMaterial, type Group } from "three";
import { corpusSamples, dataStatement, type CorpusSample } from "@/lib/constants/lab-data";
import { usePanelBridge } from "../../_lib/panel-bridge";
import { corpusMatches, corpusVarieties, varietyNames } from "../../_lib/corpus";
import { GAP, type Bay } from "../layout";
import { InkEdges, geometryEdges, usePlaster } from "../ink";
import { Label } from "../label";
import { useMotion } from "../motion";
import { setMoving } from "../moving";
import { useHover } from "../hover";
import { wasDrag } from "../pointer";
import { CARD as CARD_COLOUR, CARD_DIM, INK, MUTED, PLASTER_ROUGHNESS } from "../theme";
import { timeScale } from "../dev-time";
import { useCloseUp, useExhibitFrame } from "./frame";
import { useSolid } from "./geometry";
import type { ExhibitProps } from "./types";
import { frameRect, type Obstacle } from "./footprint";

/**
 * Station 7, the archive. A bookcase with a shelf for each variety holds the
 * evaluation sentences as cards. The panel's search and variety filter light up
 * the matching cards and dim the rest; opening a card, here or in the panel,
 * slides it forward off its shelf and shows it at reading size in the panel.
 * The data statement lies on a reading desk: clicking it walks up to the desk
 * and brings the statement into view in the panel.
 *
 * The exhibit's own frame: x left to right on screen, y up, z towards the visitor.
 */

const SHELF = { pitch: 0.42, board: 0.035, depth: 0.4, spine: 0.5, slot: 0.56, side: 0.04, base: 0.1 };
const SLOTS = Math.max(...corpusVarieties.map((v) => corpusSamples.filter((s) => s.variety === v).length));
const CASE = {
  x: -0.7,
  z: -1.05,
  w: SHELF.spine + SLOTS * SHELF.slot + 2 * SHELF.side,
  h: SHELF.base + corpusVarieties.length * SHELF.pitch + SHELF.board,
};
const CARD = { w: 0.48, h: 0.32, t: 0.014, lean: (9 * Math.PI) / 180 };
const OPEN = { forward: 0.34, up: 0.06, tilt: (-14 * Math.PI) / 180, ms: 380 };
const DESK = { x: 1.3, z: 0.05, h: 0.76, w: 0.95, d: 0.62, top: 0.04 };
const DOC = { w: 0.44, d: 0.56, turn: -0.12 };

/** The left edge of the cards' slots, in the case's frame. */
const slotX = (k: number) => -CASE.w / 2 + SHELF.side + SHELF.spine + (k + 0.5) * SHELF.slot;
/** The top of shelf `s` (0 at the top of the case), where its cards stand. */
const shelfY = (s: number) => SHELF.base + (corpusVarieties.length - 1 - s) * SHELF.pitch + SHELF.board;

const CARD_EDGES = (() => {
  const g = new BoxGeometry(CARD.w, CARD.h, CARD.t).translate(0, CARD.h / 2, 0);
  const e = geometryEdges(g);
  g.dispose();
  return e;
})();

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function Bookcase() {
  const plaster = usePlaster();
  const { geometry, edges } = useSolid(() => {
    const pieces = [
      // The back, the two sides, the base, the top, and a board under each shelf of cards.
      new BoxGeometry(CASE.w, CASE.h - GAP, 0.03).translate(0, GAP + (CASE.h - GAP) / 2, -SHELF.depth / 2 + 0.015),
      ...[-1, 1].map((s) =>
        new BoxGeometry(SHELF.side, CASE.h - GAP, SHELF.depth).translate((s * (CASE.w - SHELF.side)) / 2, GAP + (CASE.h - GAP) / 2, 0),
      ),
      new BoxGeometry(CASE.w, SHELF.base - GAP, SHELF.depth).translate(0, GAP + (SHELF.base - GAP) / 2, 0),
      ...corpusVarieties.map((_, s) => new BoxGeometry(CASE.w - 2 * SHELF.side, SHELF.board, SHELF.depth).translate(0, shelfY(s) - SHELF.board / 2, 0)),
      new BoxGeometry(CASE.w, SHELF.board, SHELF.depth).translate(0, CASE.h - SHELF.board / 2, 0),
      // The spine: a panel down the left where the varieties are carved.
      new BoxGeometry(0.02, CASE.h - SHELF.base - SHELF.board, SHELF.depth - 0.03).translate(
        -CASE.w / 2 + SHELF.side + SHELF.spine,
        SHELF.base + (CASE.h - SHELF.base - SHELF.board) / 2,
        0.015,
      ),
    ];
    return pieces;
  }, []);

  return (
    <group>
      <mesh geometry={geometry} material={plaster} />
      <InkEdges positions={edges} />
      {corpusVarieties.map((v, s) => (
        <Label
          key={v}
          fontSize={0.09}
          color={INK}
          anchorX="left"
          anchorY="bottom"
          position={[-CASE.w / 2 + SHELF.side + 0.05, shelfY(s) + 0.05, -SHELF.depth / 2 + 0.035]}
        >
          {varietyNames[v]}
        </Label>
      ))}
    </group>
  );
}

interface CardSpot {
  sample: CorpusSample;
  shelf: number;
  slot: number;
}

const spots: CardSpot[] = corpusVarieties.flatMap((v, shelf) =>
  corpusSamples.filter((s) => s.variety === v).map((sample, slot) => ({ sample, shelf, slot })),
);

function Cards({
  lit,
  open,
  active,
  bayIndex,
  reduceMotion,
  onOpen,
}: {
  lit: Set<string>;
  open: string | null;
  active: boolean;
  bayIndex: number;
  reduceMotion: boolean;
  onOpen: (id: string) => void;
}) {
  const motion = useMotion();
  const invalidate = useThree((s) => s.invalidate);
  const gl = useThree((s) => s.gl);
  const root = useRef<Group>(null);
  const groups = useRef<(Group | null)[]>([]);
  const progress = useRef<number[]>(spots.map((s) => (s.sample.id === open ? 1 : 0)));

  const geometry = useMemo(() => new BoxGeometry(CARD.w, CARD.h, CARD.t).translate(0, CARD.h / 2, 0), []);
  // Lit cards are unlit card white: brighter than any plaster in the room. Dimmed ones are a shade of grey.
  const materials = useMemo(
    () => ({
      lit: new MeshBasicMaterial({ color: CARD_COLOUR, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }),
      dim: new MeshStandardMaterial({
        color: CARD_DIM,
        roughness: PLASTER_ROUGHNESS,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      }),
    }),
    [],
  );
  useEffect(
    () => () => {
      geometry.dispose();
      materials.lit.dispose();
      materials.dim.dispose();
    },
    [geometry, materials],
  );

  // Opening slides a card forward off its shelf and tips it towards the visitor; closing puts it back.
  const last = useRef(0);
  const step = (now: number) => {
    const dt = Math.min(Math.max(now - (last.current || now), 0), 100);
    last.current = now;
    const delta = reduceMotion ? Infinity : dt / (OPEN.ms * timeScale());
    let moving = false;
    spots.forEach((s, i) => {
      const want = s.sample.id === open ? 1 : 0;
      const cur = progress.current[i];
      const next = Math.abs(want - cur) <= delta ? want : cur + Math.sign(want - cur) * delta;
      progress.current[i] = next;
      if (next !== want) moving = true;
      const g = groups.current[i];
      if (!g) return;
      const e = easeInOut(next);
      g.position.set(slotX(s.slot), shelfY(s.shelf) + OPEN.up * e, -0.02 + OPEN.forward * e);
      g.rotation.x = -CARD.lean + (OPEN.tilt + CARD.lean) * e;
    });
    return moving;
  };
  const running = useRef(false);
  const keep = (moving: boolean) => {
    if (moving && !running.current) {
      running.current = true;
      motion.begin("shelf-card");
    } else if (!moving && running.current) {
      running.current = false;
      motion.end("shelf-card");
    }
  };
  useLayoutEffect(() => {
    last.current = 0;
    keep(step(performance.now()));
    invalidate();
  });
  useLayoutEffect(() => {
    if (root.current) setMoving(root.current);
  }, []);
  useFrame(() => {
    if (running.current) keep(step(performance.now()));
  });
  useEffect(() => () => motion.end("shelf-card"), [motion]);

  return (
    <group ref={root}>
      {spots.map((s, i) => {
        const on = lit.has(s.sample.id);
        const isOpen = s.sample.id === open;
        return (
          <group
            key={s.sample.id}
            ref={(el) => {
              groups.current[i] = el;
            }}
            position={[slotX(s.slot), shelfY(s.shelf), -0.02]}
            rotation={[-CARD.lean, 0, 0]}
          >
            <mesh geometry={geometry} material={on ? materials.lit : materials.dim} />
            <InkEdges positions={CARD_EDGES} color={on ? INK : MUTED} width={isOpen ? 2.4 : 1} />
            <group position={[0, 0, CARD.t / 2 + 0.002]}>
              <Label fontSize={0.092} color={on ? INK : MUTED} anchorX="center" anchorY="top" position={[0, CARD.h - 0.035, 0]}>
                {s.sample.id}
              </Label>
              <Label
                fontSize={0.034}
                color={on ? INK : MUTED}
                anchorX="center"
                anchorY="top"
                textAlign="center"
                maxWidth={CARD.w - 0.06}
                lineHeight={1.2}
                position={[0, CARD.h - 0.145, 0]}
              >
                {s.sample.text}
              </Label>
            </group>
          </group>
        );
      })}
      {/* The cards at rest, unseen, for pointing: on the default layer, where the pointer looks. */}
      {spots.map((s) => (
        <mesh
          key={s.sample.id}
          geometry={geometry}
          position={[slotX(s.slot), shelfY(s.shelf), 0]}
          rotation={[-CARD.lean, 0, 0]}
          visible={false}
          onPointerMove={(e: ThreeEvent<PointerEvent>) => {
            if (!active) return;
            e.stopPropagation();
            gl.domElement.style.cursor = "pointer";
            if (e.nativeEvent.pointerType !== "touch")
              useHover.getState().show(bayIndex, e.nativeEvent.clientX, e.nativeEvent.clientY, `${s.sample.id}: read it in the panel`);
          }}
          onPointerOut={() => {
            gl.domElement.style.cursor = "";
            useHover.getState().hide(bayIndex);
          }}
          onClick={(e: ThreeEvent<MouseEvent>) => {
            if (!active || wasDrag(e)) return;
            e.stopPropagation();
            onOpen(s.sample.id);
          }}
        />
      ))}
    </group>
  );
}

/** The reading desk, with the data statement lying on it. */
function ReadingDesk({
  facing,
  chosen,
  active,
  bayIndex,
  onChoose,
}: {
  facing: number;
  chosen: boolean;
  active: boolean;
  bayIndex: number;
  onChoose: () => void;
}) {
  const plaster = usePlaster();
  const gl = useThree((s) => s.gl);
  const { geometry, edges } = useSolid(() => {
    const top = new BoxGeometry(DESK.w, DESK.top, DESK.d).translate(0, DESK.h - DESK.top / 2, 0);
    const legs = [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ].map(([sx, sz]) =>
      new BoxGeometry(0.05, DESK.h - DESK.top - GAP, 0.05).translate(
        (sx * (DESK.w - 0.1)) / 2,
        GAP + (DESK.h - DESK.top - GAP) / 2,
        (sz * (DESK.d - 0.1)) / 2,
      ),
    );
    return [top, ...legs];
  }, []);
  const doc = useMemo(() => {
    const g = new BoxGeometry(DOC.w, 0.006, DOC.d);
    return { geometry: g, edges: geometryEdges(g), material: new MeshBasicMaterial({ color: CARD_COLOUR }) };
  }, []);
  useEffect(
    () => () => {
      doc.geometry.dispose();
      doc.material.dispose();
    },
    [doc],
  );

  const handlers = {
    onPointerMove: (e: ThreeEvent<PointerEvent>) => {
      if (!active) return;
      e.stopPropagation();
      gl.domElement.style.cursor = "pointer";
      if (e.nativeEvent.pointerType !== "touch")
        useHover
          .getState()
          .show(bayIndex, e.nativeEvent.clientX, e.nativeEvent.clientY, chosen ? "Step back from the desk" : "The data statement: walk up to read it");
    },
    onPointerOut: () => {
      gl.domElement.style.cursor = "";
      useHover.getState().hide(bayIndex);
    },
    onClick: (e: ThreeEvent<MouseEvent>) => {
      if (!active || wasDrag(e)) return;
      e.stopPropagation();
      onChoose();
    },
  };

  // The document's text lies on it, its top edge away from the visitor.
  return (
    <group position={[DESK.x, 0, DESK.z]} rotation={[0, facing, 0]} {...handlers}>
      <mesh geometry={geometry} material={plaster} />
      <InkEdges positions={edges} />
      <group position={[0, DESK.h + 0.003, 0.02]} rotation={[0, DOC.turn, 0]}>
        <mesh geometry={doc.geometry} material={doc.material} />
        <InkEdges positions={doc.edges} width={chosen ? 2.4 : 1} />
        <group rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 0]}>
          <Label fontSize={0.045} color={INK} anchorX="left" anchorY="top" position={[-DOC.w / 2 + 0.035, DOC.d / 2 - 0.035, 0]}>
            Data statement
          </Label>
          <Label fontSize={0.026} color={MUTED} anchorX="left" anchorY="top" position={[-DOC.w / 2 + 0.035, DOC.d / 2 - 0.095, 0]}>
            Following Bender &amp; Friedman
          </Label>
          <Label
            fontSize={0.025}
            color={INK}
            anchorX="left"
            anchorY="top"
            maxWidth={DOC.w - 0.07}
            lineHeight={1.35}
            position={[-DOC.w / 2 + 0.035, DOC.d / 2 - 0.15, 0]}
          >
            {`Purpose. ${dataStatement.purpose}`}
          </Label>
        </group>
      </group>
    </group>
  );
}

export function Shelves({ bay, active, reduceMotion }: ExhibitProps) {
  const [bridge, setBridge] = usePanelBridge("archive");
  const frame = useExhibitFrame(bay);

  const lit = useMemo(
    () => new Set(corpusSamples.filter((s) => corpusMatches(s, bridge.variety, bridge.query)).map((s) => s.id)),
    [bridge.variety, bridge.query],
  );

  // Walking up to the desk: stand in front of it, looking down at the document.
  const deskFacing = frame.face(DESK.x, DESK.z);
  const closeUp = useMemo(() => {
    if (!bridge.desk) return null;
    const out = { x: Math.sin(deskFacing), z: Math.cos(deskFacing) };
    return {
      position: [DESK.x + out.x * 0.95, DESK.h + 0.85, DESK.z + out.z * 0.95] as [number, number, number],
      target: [DESK.x + out.x * 0.05, DESK.h, DESK.z + out.z * 0.05] as [number, number, number],
    };
  }, [bridge.desk, deskFacing]);
  useCloseUp("archive", frame, active, closeUp, () => setBridge({ desk: false }));

  return (
    <group position={frame.position} quaternion={frame.quaternion}>
      <group position={[CASE.x, 0, CASE.z]} rotation={[0, frame.face(CASE.x, CASE.z) * 0.4, 0]}>
        <Bookcase />
        <Cards
          lit={lit}
          open={bridge.open}
          active={active}
          bayIndex={bay.index}
          reduceMotion={reduceMotion}
          onOpen={(id) => setBridge({ open: bridge.open === id ? null : id })}
        />
      </group>
      <ReadingDesk
        facing={deskFacing}
        chosen={bridge.desk}
        active={active}
        bayIndex={bay.index}
        onChoose={() => setBridge({ desk: !bridge.desk })}
      />
    </group>
  );
}

/** What a walking visitor can't pass through: the bookcase and the reading desk. */
export function footprint(bay: Bay): Obstacle[] {
  return [
    frameRect(bay, CASE.x - CASE.w / 2, CASE.x + CASE.w / 2, CASE.z - SHELF.depth / 2 - 0.05, CASE.z + SHELF.depth / 2 + 0.05),
    frameRect(bay, DESK.x - DESK.w / 2, DESK.x + DESK.w / 2, DESK.z - DESK.d / 2, DESK.z + DESK.d / 2),
  ];
}
