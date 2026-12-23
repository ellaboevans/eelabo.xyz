import { useEffect, useMemo } from "react";
import type { BufferGeometry } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { geometryEdges } from "../ink";

/** Keep only what merges: position and normal. */
export function plain(g: BufferGeometry): BufferGeometry {
  const flat = g.index ? g.toNonIndexed() : g;
  if (flat !== g) g.dispose();
  for (const name of Object.keys(flat.attributes)) if (name !== "position" && name !== "normal") flat.deleteAttribute(name);
  flat.clearGroups();
  return flat;
}

/** Pieces of plaster as one geometry (one draw call) and their ink outline. The pieces are disposed. */
export function solid(pieces: BufferGeometry[], angle = 30): { geometry: BufferGeometry; edges: number[] } {
  const flat = pieces.map(plain);
  const geometry = mergeGeometries(flat);
  const edges = flat.flatMap((g) => geometryEdges(g, angle));
  flat.forEach((g) => g.dispose());
  return { geometry, edges };
}

/** solid(), built once per `deps` and disposed when they change or the component unmounts. */
export function useSolid(build: () => BufferGeometry[], deps: unknown[], angle = 30) {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const result = useMemo(() => solid(build(), angle), deps);
  useEffect(() => () => result.geometry.dispose(), [result]);
  return result;
}
