"use client";

import { useEffect, useMemo } from "react";
import { OctahedronGeometry } from "three";
import { InkEdges, geometryEdges, usePlaster } from "../ink";
import type { ExhibitProps } from "./types";

const SIZE = 0.26;

/**
 * Stands on a plinth until the station's real exhibit is built: a small plaster
 * octahedron, outlined in ink like the rest of the model.
 */
export function PlaceholderExhibit({ bay }: ExhibitProps) {
  const plaster = usePlaster();
  const { geometry, edges } = useMemo(() => {
    const top = bay.plinthTop;
    const geometry = new OctahedronGeometry(SIZE).rotateY(Math.PI / 4).translate(top.x, top.y + SIZE + 0.02, top.z);
    return { geometry, edges: geometryEdges(geometry) };
  }, [bay]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  return (
    <group>
      <mesh geometry={geometry} material={plaster} />
      <InkEdges positions={edges} />
    </group>
  );
}
