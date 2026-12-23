"use client";

import { useEffect, useMemo, useRef } from "react";
import { useThree, type ThreeEvent } from "@react-three/fiber";
import { labName } from "@/lib/constants/lab-data";
import { stations, type Station } from "../_lib/stations";
import type { Tier } from "../_lib/capability";
import { getLayout } from "./layout";
import { InkEdges, boxEdges, mergeBoxes, usePlaster } from "./ink";
import { ExhibitSlot } from "./exhibits/exhibit-slot";
import { useHover } from "./hover";
import { wasDrag } from "./pointer";
import type { ViewMode } from "../_lib/view-mode";
import { firstPerson } from "./immersive/first-person";
import { markGaze } from "./immersive/gaze";
import { Label } from "./label";
import { INK, MUTED } from "./theme";
import { RaycastPrune } from "./raycast-prune";
import type { Group } from "three";

const pad = (n: number) => String(n).padStart(2, "0");

/** What each bay's back wall says. The foyer's is the entrance wall: the lab's name. */
function wallTitle(station: Station): { small: string; large: string; size: number } {
  if (station.id === "foyer") return { small: `${pad(station.order)} · ${station.title}`, large: labName, size: 0.36 };
  return { small: pad(station.order), large: station.title, size: 0.46 };
}
const TITLE_CHARS = Array.from(
  new Set(
    stations
      .map((s) => {
        const t = wallTitle(s);
        return t.small + t.large;
      })
      .join(""),
  ),
).join("");

/**
 * The building: a corridor and eight bays of white plaster, outlined in ink,
 * each with its exhibit on the plinth and its title on the back wall.
 *
 * Each bay, with its exhibit and title, is one pointer target: clicking or
 * tapping it goes to that station, and the mouse over it shows its name in the
 * DOM tooltip. In Walk, where you get to a bay by walking into it, a click on
 * a wall instead offers the pointer lock for mouse look. In VR Preview, looking
 * at a bay chooses it (each bay is marked for the gaze).
 */
export function Building({
  current,
  tier,
  reduceMotion,
  visible,
  onTitlesReady,
  onSelect,
  viewMode = "tour",
}: {
  current: number;
  viewMode?: ViewMode;
  tier: Tier;
  reduceMotion: boolean;
  visible: boolean;
  onTitlesReady: () => void;
  onSelect: (index: number) => void;
}) {
  const { bays, corridor } = getLayout();
  const gl = useThree((s) => s.gl);
  const plaster = usePlaster();

  const corridorGeometry = useMemo(() => mergeBoxes([corridor]), [corridor]);
  const bayGeometries = useMemo(() => bays.map((b) => mergeBoxes(b.boxes)), [bays]);
  const edges = useMemo(() => boxEdges([corridor, ...bays.flatMap((b) => b.boxes)]), [bays, corridor]);

  useEffect(
    () => () => {
      corridorGeometry.dispose();
      bayGeometries.forEach((g) => g.dispose());
    },
    [corridorGeometry, bayGeometries],
  );

  // Titles report when their glyphs are laid out, so the first frame shows them.
  const synced = useRef(new Set<string>());
  /** The bay groups, for the raycast pruning (see raycast-prune.tsx). */
  const bayRefs = useRef<(Group | null)[]>([]);
  const sync = (key: string) => () => {
    synced.current.add(key);
    if (synced.current.size === stations.length * 2) onTitlesReady();
  };

  const pointerHandlers = (i: number) => ({
    onClick: (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation();
      if (wasDrag(e)) return;
      if (viewMode === "walk") {
        firstPerson.requestLock?.();
        return;
      }
      onSelect(i);
    },
    onPointerMove: (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation();
      if (viewMode === "walk" || e.nativeEvent?.pointerType === "touch") return;
      gl.domElement.style.cursor = "pointer";
      useHover.getState().show(i, e.nativeEvent.clientX, e.nativeEvent.clientY);
    },
    onPointerOut: () => {
      gl.domElement.style.cursor = "";
      useHover.getState().hide(i);
    },
  });

  return (
    <group>
      <mesh geometry={corridorGeometry} material={plaster} />
      {bays.map((bay, i) => {
        const station = stations[i];
        const { position, rotationY } = bay.title;
        const wall = wallTitle(station);
        return (
          <group
            key={station.id}
            ref={(g) => {
              markGaze(g, { kind: "bay", index: i });
              bayRefs.current[i] = g;
            }}
            {...pointerHandlers(i)}
          >
            {/* The walls stop pointer rays; the exhibit's own decoration doesn't (raycast-prune.tsx). */}
            <mesh geometry={bayGeometries[i]} material={plaster} userData={{ hit: true }} />
            <ExhibitSlot
              station={station}
              bay={bay}
              active={i === current}
              reduceMotion={reduceMotion}
              tier={tier}
              visible={visible}
            />
            <group position={position} rotation={[0, rotationY, 0]}>
              <Label
                characters={TITLE_CHARS}
                fontSize={0.2}
                color={MUTED}
                anchorX="center"
                anchorY="bottom"
                position={[0, 0.5, 0]}
                onSync={sync(`${station.id}-n`)}
              >
                {wall.small}
              </Label>
              <Label
                characters={TITLE_CHARS}
                fontSize={wall.size}
                letterSpacing={-0.01}
                color={INK}
                anchorX="center"
                anchorY="top"
                position={[0, 0.42, 0]}
                onSync={sync(`${station.id}-t`)}
              >
                {wall.large}
              </Label>
            </group>
          </group>
        );
      })}
      <InkEdges positions={edges} />
      <RaycastPrune roots={bayRefs} />
    </group>
  );
}
