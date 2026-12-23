"use client";

import { useEffect, useMemo } from "react";
import { useThree } from "@react-three/fiber";
import { BoxGeometry, BufferGeometry, EdgesGeometry, MeshStandardMaterial } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/examples/jsm/lines/LineSegmentsGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import type { Box } from "./layout";
import { INK, PLASTER, PLASTER_ROUGHNESS } from "./theme";

/** The look's two materials, shared by the building and the exhibits: plaster faces and ink edges. */

export function boxGeometry({ center, size }: Box): BufferGeometry {
  return new BoxGeometry(...size).translate(...center);
}

/** All boxes as one geometry, so a bay is one draw call. */
export function mergeBoxes(boxes: Box[]): BufferGeometry {
  const parts = boxes.map(boxGeometry);
  const merged = mergeGeometries(parts);
  parts.forEach((g) => g.dispose());
  return merged;
}

/** The outline of any geometry, as pairs of points: edges where faces meet at more than `angle` degrees. */
export function geometryEdges(geometry: BufferGeometry, angle = 20): number[] {
  const edges = new EdgesGeometry(geometry, angle);
  const points = edges.getAttribute("position").array;
  const out: number[] = new Array(points.length);
  for (let i = 0; i < points.length; i++) out[i] = points[i];
  edges.dispose();
  return out;
}

/** The 12 edges of each box, as pairs of points. */
export function boxEdges(boxes: Box[]): number[] {
  const out: number[] = [];
  for (const box of boxes) {
    const geometry = boxGeometry(box);
    const points = geometryEdges(geometry);
    for (let i = 0; i < points.length; i++) out.push(points[i]);
    geometry.dispose();
  }
  return out;
}

/** Near-white plaster. Faces sit a hair behind their edges, so the ink never flickers into them. */
export function usePlaster(): MeshStandardMaterial {
  const material = useMemo(
    () =>
      new MeshStandardMaterial({
        color: PLASTER,
        roughness: PLASTER_ROUGHNESS,
        metalness: 0,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      }),
    [],
  );
  useEffect(() => () => material.dispose(), [material]);
  return material;
}

/**
 * Ink outlines as one set of fat lines, 1 CSS pixel wide at any pixel ratio
 * (LineMaterial measures width against the resolution we give it, the canvas
 * size in CSS pixels).
 */
export function InkEdges({
  positions,
  width = 1,
  color = INK,
}: {
  positions: number[];
  width?: number;
  /** Ink, or a meaning colour (a split letter's red). */
  color?: string;
}) {
  const size = useThree((s) => s.size);
  const { geometry, material, object } = useMemo(() => {
    const geometry = new LineSegmentsGeometry().setPositions(positions);
    const material = new LineMaterial({ color, linewidth: 1, worldUnits: false });
    material.fog = true;
    const object = new LineSegments2(geometry, material);
    object.raycast = () => {}; // never a click target, and line picking is expensive
    return { geometry, material, object };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [positions]);

  useEffect(() => {
    material.color.set(color);
  }, [material, color]);

  useEffect(() => {
    material.resolution.set(size.width, size.height);
  }, [material, size.width, size.height]);

  useEffect(() => {
    material.linewidth = width;
  }, [material, width]);

  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );

  return <primitive object={object} />;
}
