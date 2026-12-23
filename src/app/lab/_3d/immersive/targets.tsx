"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { ThreeEvent } from "@react-three/fiber";
import { CircleGeometry, CylinderGeometry, MeshBasicMaterial, PlaneGeometry, RingGeometry } from "three";
import { stations } from "../../_lib/stations";
import { FLOOR_Y } from "../layout";
import { Label } from "../label";
import { wasDrag } from "../pointer";
import { INK, PAPER } from "../theme";
import { markGaze } from "./gaze";
import { floorRects, standingSpot } from "./walk-space";

/**
 * Teleport rings and floor targets, shared by VR Preview and VR.
 *
 * A ring lies on the floor at each station's standing spot, with the station's
 * number. Looking at one (VR Preview), pointing a controller at it, or pinching
 * at it (VR) goes to that station. The ring of the station you're at is hidden.
 */

const pad = (n: number) => String(n).padStart(2, "0");
const RING = { inner: 0.27, outer: 0.34, hit: 0.46, hitHeight: 1.3 };

export function TeleportRings({ current, onChoose }: { current: number; onChoose: (index: number) => void }) {
  const [hovered, setHovered] = useState<number | null>(null);
  const parts = useMemo(
    () => ({
      ring: new RingGeometry(RING.inner, RING.outer, 48).rotateX(-Math.PI / 2),
      fill: new CircleGeometry(RING.inner, 48).rotateX(-Math.PI / 2),
      // A tall, unseen cylinder over each ring, so a gaze or a ray finds it even from far away at a low angle.
      hit: new CylinderGeometry(RING.hit, RING.hit, RING.hitHeight, 16).translate(0, RING.hitHeight / 2, 0),
      ink: new MeshBasicMaterial({ color: INK, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
      paper: new MeshBasicMaterial({ color: PAPER, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
      unseen: new MeshBasicMaterial({ visible: false }),
    }),
    [],
  );
  useEffect(
    () => () => {
      parts.ring.dispose();
      parts.fill.dispose();
      parts.hit.dispose();
      parts.ink.dispose();
      parts.paper.dispose();
      parts.unseen.dispose();
    },
    [parts],
  );

  return (
    <group>
      {stations.map((station, i) => {
        if (i === current) return null;
        const spot = standingSpot(i);
        const on = hovered === i;
        return (
          <group
            key={station.id}
            position={[spot.floor.x, FLOOR_Y + 0.005, spot.floor.z]}
            ref={(g) => markGaze(g, { kind: "ring", index: i })}
            onPointerOver={(e: ThreeEvent<PointerEvent>) => {
              e.stopPropagation();
              setHovered(i);
            }}
            onPointerOut={() => setHovered((h) => (h === i ? null : h))}
            onClick={(e: ThreeEvent<MouseEvent>) => {
              e.stopPropagation();
              if (wasDrag(e)) return;
              onChoose(i);
            }}
          >
            <mesh geometry={parts.ring} material={parts.ink} />
            {/* Filled while pointed or looked at. */}
            <mesh geometry={parts.fill} material={on ? parts.ink : parts.paper} />
            <mesh geometry={parts.hit} material={parts.unseen} />
            <Label
              fontSize={0.13}
              color={on ? PAPER : INK}
              anchorX="center"
              anchorY="middle"
              rotation={[-Math.PI / 2, 0, spot.yaw]}
              position={[0, 0.004, 0]}
            >
              {pad(station.order)}
            </Label>
          </group>
        );
      })}
    </group>
  );
}

/**
 * The walkable floor as unseen planes just above it: tap to walk there (Walk),
 * or teleport there (VR, where they sit inside a TeleportTarget). They are the
 * last thing a pointer finds: anything standing on the floor is nearer and
 * takes the click first.
 */
export function FloorTargets({
  onPoint,
  wrap = (children) => children,
}: {
  onPoint?: (e: ThreeEvent<MouseEvent>) => void;
  /** Wraps the planes, e.g. in a TeleportTarget. */
  wrap?: (children: ReactNode) => ReactNode;
}) {
  const parts = useMemo(() => {
    const unseen = new MeshBasicMaterial({ visible: false });
    const planes = floorRects().map((r) => ({
      geometry: new PlaneGeometry(r.x1 - r.x0, r.z1 - r.z0).rotateX(-Math.PI / 2),
      position: [(r.x0 + r.x1) / 2, FLOOR_Y + 0.003, (r.z0 + r.z1) / 2] as [number, number, number],
    }));
    return { unseen, planes };
  }, []);
  useEffect(
    () => () => {
      parts.unseen.dispose();
      parts.planes.forEach((p) => p.geometry.dispose());
    },
    [parts],
  );
  // Unseen planes stay on the default layer, where pointers look; never drawn, they cast no shadow.
  return (
    <group>
      {wrap(
        parts.planes.map((p, i) => (
          <mesh key={i} geometry={p.geometry} material={parts.unseen} position={p.position} onClick={onPoint} />
        )),
      )}
    </group>
  );
}
