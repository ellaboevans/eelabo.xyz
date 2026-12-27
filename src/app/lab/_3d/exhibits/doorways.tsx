"use client";

import { useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { useThree, type ThreeEvent } from "@react-three/fiber";
import { BoxGeometry, MeshBasicMaterial } from "three";
import { doctoralInquiries, labContact } from "@/lib/constants/lab-data";
import { usePanelBridge } from "../../_lib/panel-bridge";
import { FLOURISH, GAP, type Bay } from "../layout";
import { InkEdges, geometryEdges, usePlaster } from "../ink";
import { Label } from "../label";
import { useHover } from "../hover";
import { wasDrag } from "../pointer";
import { CARD, INK, MUTED } from "../theme";
import { useCloseUp, useExhibitFrame } from "./frame";
import { useSolid } from "./geometry";
import type { ExhibitProps } from "./types";
import { frameRect, type Obstacle } from "./footprint";

/**
 * Station 8, the horizon. Four tall doorways, one for each doctoral question
 * (tone and prosody, byte-level modeling, dialect continua, code-switching),
 * open onto a bright paper horizon. Each has its title carved over it. Walking
 * up to a doorway (clicking it), or choosing it in the panel, shows its full
 * text in the panel. The ink line ends here, in front of the doorways, in a
 * signature's flourish beside a stone carved "Get in touch", which leads to
 * the contact page.
 *
 * The exhibit's own frame: x left to right on screen, y up, z towards the visitor.
 */

const DOOR = { z: -0.85, pitch: 1.15, opening: 0.66, height: 1.6, jamb: 0.12, lintel: 0.36, depth: 0.36 };
const HORIZON = { z: -2.05, w: 6.0, h: 1.45, line: 0.78 };
const STONE = { w: 0.86, h: 0.2, d: 0.3 };

const doorX = (i: number) => (i - (doctoralInquiries.length - 1) / 2) * DOOR.pitch;
const outer = DOOR.opening + 2 * DOOR.jamb;
const top = DOOR.height + DOOR.lintel;

function Doorway({
  index,
  chosen,
  pointer,
}: {
  index: number;
  chosen: boolean;
  pointer: {
    onPointerMove: (e: ThreeEvent<PointerEvent>) => void;
    onPointerOut: () => void;
    onClick: (e: ThreeEvent<MouseEvent>) => void;
  };
}) {
  const plaster = usePlaster();
  const { geometry, edges } = useSolid(() => {
    const jambs = [-1, 1].map((s) =>
      new BoxGeometry(DOOR.jamb, DOOR.height - GAP, DOOR.depth).translate((s * (DOOR.opening + DOOR.jamb)) / 2, GAP + (DOOR.height - GAP) / 2, 0),
    );
    const lintel = new BoxGeometry(outer, DOOR.lintel, DOOR.depth).translate(0, DOOR.height + DOOR.lintel / 2, 0);
    const sill = new BoxGeometry(outer, 0.03, DOOR.depth).translate(0, GAP + 0.015, 0);
    return [...jambs, lintel, sill];
  }, []);
  const inquiry = doctoralInquiries[index];
  const face = DOOR.depth / 2 + 0.002;
  return (
    <group position={[doorX(index), 0, DOOR.z]} {...pointer}>
      <mesh geometry={geometry} material={plaster} />
      <InkEdges positions={edges} width={chosen ? 2.4 : 1} />
      <Label fontSize={0.055} color={MUTED} anchorX="center" anchorY="top" position={[0, top - 0.025, face]}>
        {String(index + 1).padStart(2, "0")}
      </Label>
      <Label
        fontSize={0.092}
        color={INK}
        anchorX="center"
        anchorY="top"
        textAlign="center"
        maxWidth={outer - 0.05}
        lineHeight={1.1}
        position={[0, top - 0.09, face]}
      >
        {inquiry.short}
      </Label>
    </group>
  );
}

/** The bright paper horizon behind the doorways, with its line. */
function Horizon() {
  const parts = useMemo(() => {
    const paper = new BoxGeometry(HORIZON.w, HORIZON.h - GAP, 0.04).translate(0, GAP + (HORIZON.h - GAP) / 2, HORIZON.z);
    const line = new BoxGeometry(HORIZON.w, 0.012, 0.004).translate(0, HORIZON.line, HORIZON.z + 0.022);
    return {
      paper,
      line,
      edges: geometryEdges(paper),
      // Unlit card white: brighter than any plaster in the building.
      paperMaterial: new MeshBasicMaterial({ color: CARD, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }),
      lineMaterial: new MeshBasicMaterial({ color: INK }),
    };
  }, []);
  useEffect(
    () => () => {
      parts.paper.dispose();
      parts.line.dispose();
      parts.paperMaterial.dispose();
      parts.lineMaterial.dispose();
    },
    [parts],
  );
  return (
    <group>
      <mesh geometry={parts.paper} material={parts.paperMaterial} />
      <mesh geometry={parts.line} material={parts.lineMaterial} />
      <InkEdges positions={parts.edges} />
    </group>
  );
}

/** Where the ink line lifts off, and the stone beside it. */
const END = FLOURISH[FLOURISH.length - 1];

function ContactStone({ active, bayIndex, facing }: { active: boolean; bayIndex: number; facing: number }) {
  const plaster = usePlaster();
  const router = useRouter();
  const gl = useThree((s) => s.gl);
  const { geometry, edges } = useSolid(() => [new BoxGeometry(STONE.w, STONE.h - GAP, STONE.d).translate(0, GAP + (STONE.h - GAP) / 2, 0)], []);
  return (
    <group
      position={[END[0] + 0.18 + STONE.w / 2, 0, END[1] - 0.08]}
      rotation={[0, facing, 0]}
      onPointerMove={(e) => {
        if (!active) return;
        e.stopPropagation();
        gl.domElement.style.cursor = "pointer";
        if (e.nativeEvent.pointerType !== "touch")
          useHover.getState().show(bayIndex, e.nativeEvent.clientX, e.nativeEvent.clientY, `${labContact.label}: the contact page`);
      }}
      onPointerOut={() => {
        gl.domElement.style.cursor = "";
        useHover.getState().hide(bayIndex);
      }}
      onClick={(e) => {
        if (!active || wasDrag(e)) return;
        e.stopPropagation();
        gl.domElement.style.cursor = "";
        router.push(labContact.href);
      }}
    >
      <mesh geometry={geometry} material={plaster} />
      <InkEdges positions={edges} />
      <Label fontSize={0.085} color={INK} anchorX="center" anchorY="middle" position={[0, STONE.h / 2, STONE.d / 2 + 0.002]}>
        {labContact.label}
      </Label>
    </group>
  );
}

export function Doorways({ bay, active }: ExhibitProps) {
  const [bridge, setBridge] = usePanelBridge("horizon");
  const frame = useExhibitFrame(bay);
  const gl = useThree((s) => s.gl);

  // Walking up to a doorway: stand on its threshold's near side and look through it at the horizon.
  const closeUp = useMemo(() => {
    if (bridge.door === null) return null;
    const x = doorX(bridge.door);
    return {
      position: [x, 1.3, DOOR.z + 2.75] as [number, number, number],
      target: [x, 1.0, DOOR.z - 1.0] as [number, number, number],
    };
  }, [bridge.door]);
  useCloseUp("horizon", frame, active, closeUp, () => setBridge({ door: null }));

  const pointer = (i: number) => ({
    onPointerMove: (e: ThreeEvent<PointerEvent>) => {
      if (!active) return;
      e.stopPropagation();
      gl.domElement.style.cursor = "pointer";
      if (e.nativeEvent.pointerType !== "touch")
        useHover
          .getState()
          .show(
            bay.index,
            e.nativeEvent.clientX,
            e.nativeEvent.clientY,
            bridge.door === i ? "Step back" : `Walk up to: ${doctoralInquiries[i].title}`,
          );
    },
    onPointerOut: () => {
      gl.domElement.style.cursor = "";
      useHover.getState().hide(bay.index);
    },
    onClick: (e: ThreeEvent<MouseEvent>) => {
      if (!active || wasDrag(e)) return;
      e.stopPropagation();
      setBridge({ door: bridge.door === i ? null : i });
    },
  });

  return (
    <group position={frame.position} quaternion={frame.quaternion}>
      <Horizon />
      {doctoralInquiries.map((inquiry, i) => (
        <Doorway key={inquiry.title} index={i} chosen={bridge.door === i} pointer={pointer(i)} />
      ))}
      <ContactStone active={active} bayIndex={bay.index} facing={frame.face(END[0] + 0.6, END[1]) * 0.5} />
    </group>
  );
}

/**
 * What a walking visitor can't pass through: each doorway's two jambs (the
 * openings themselves can be walked through), the horizon, and the stone.
 */
export function footprint(bay: Bay): Obstacle[] {
  const jambs = doctoralInquiries.flatMap((_, i) =>
    [-1, 1].map((s) => {
      const x = doorX(i) + (s * (DOOR.opening + DOOR.jamb)) / 2;
      return frameRect(bay, x - DOOR.jamb / 2, x + DOOR.jamb / 2, DOOR.z - DOOR.depth / 2, DOOR.z + DOOR.depth / 2);
    }),
  );
  const stoneX = END[0] + 0.18 + STONE.w / 2;
  const stoneZ = END[1] - 0.08;
  return [
    ...jambs,
    frameRect(bay, -HORIZON.w / 2, HORIZON.w / 2, HORIZON.z - 0.06, HORIZON.z + 0.06),
    frameRect(bay, stoneX - STONE.w / 2, stoneX + STONE.w / 2, stoneZ - STONE.d / 2 - 0.05, stoneZ + STONE.d / 2 + 0.05),
  ];
}
