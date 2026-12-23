"use client";

import { useEffect, useMemo } from "react";
import {
  BufferGeometry,
  Curve,
  MeshBasicMaterial,
  QuadraticBezierCurve3,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector3,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { INK } from "../theme";

/**
 * Small icons drawn in ink, built from geometry rather than images: tubes and
 * rings, as if bent from wire. Each stands about 0.42 m tall, centred on x = 0,
 * resting on y = 0, facing +z.
 */
export type InkIconKind = "letter" | "branch" | "bubbles";

const TUBE = 0.016;

/** A straight-segment path, so a tube can have sharp corners (a bubble's tail). */
class PolylineCurve extends Curve<Vector3> {
  private lengths: number[];
  constructor(private points: Vector3[]) {
    super();
    this.lengths = [0];
    for (let i = 1; i < points.length; i++) this.lengths.push(this.lengths[i - 1] + points[i].distanceTo(points[i - 1]));
  }
  getPoint(t: number, target = new Vector3()) {
    const total = this.lengths[this.lengths.length - 1];
    const at = t * total;
    let i = 1;
    while (i < this.lengths.length - 1 && this.lengths[i] < at) i++;
    const f = (at - this.lengths[i - 1]) / (this.lengths[i] - this.lengths[i - 1] || 1);
    return target.copy(this.points[i - 1]).lerp(this.points[i], f);
  }
}

/** Ɛ, the open e of Akan: two bowls, the lower one larger, open to the right. */
function letter(): BufferGeometry[] {
  const bowl = (radius: number, y: number) =>
    new TorusGeometry(radius, TUBE, 8, 40, (290 * Math.PI) / 180).rotateZ((35 * Math.PI) / 180).translate(0.01, y, 0);
  return [bowl(0.082, 0.315), bowl(0.104, 0.125)];
}

/** A line that branches into three, each ending in a dot: one source, several varieties. */
function branch(): BufferGeometry[] {
  const tube = (curve: Curve<Vector3>) => new TubeGeometry(curve, 24, TUBE * 0.85, 8, false);
  const fork = new Vector3(0, 0.17, 0);
  const tips = [new Vector3(-0.15, 0.39, 0), new Vector3(0, 0.41, 0), new Vector3(0.15, 0.39, 0)];
  const parts: BufferGeometry[] = [tube(new QuadraticBezierCurve3(new Vector3(0, 0.02, 0), new Vector3(0, 0.1, 0), fork))];
  for (const tip of tips) {
    parts.push(tube(new QuadraticBezierCurve3(fork, new Vector3(tip.x * 0.2, (fork.y + tip.y) / 2, 0), tip)));
    parts.push(new SphereGeometry(0.03, 12, 8).translate(tip.x, tip.y, tip.z));
  }
  return parts;
}

/** Two speech bubbles, the second overlapping the first: two varieties in one conversation. */
function bubbles(): BufferGeometry[] {
  const bubble = (cx: number, cy: number, rx: number, ry: number, tailSide: 1 | -1) => {
    const points: Vector3[] = [];
    // Round from just past the tail, all the way round, to just before it; then out to the tail's tip and back.
    const gapStart = tailSide === 1 ? -1.25 : -1.9;
    const gapEnd = gapStart + 0.42;
    for (let i = 0; i <= 40; i++) {
      const a = gapEnd + ((Math.PI * 2 - (gapEnd - gapStart)) * i) / 40;
      points.push(new Vector3(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry, 0));
    }
    points.push(new Vector3(cx + tailSide * rx * 0.55, cy - ry * 1.55, 0));
    points.push(points[0].clone());
    return new TubeGeometry(new PolylineCurve(points), 160, TUBE * 0.85, 8, false);
  };
  return [bubble(-0.05, 0.3, 0.13, 0.09, -1), bubble(0.08, 0.13, 0.105, 0.075, 1)];
}

const builders: Record<InkIconKind, () => BufferGeometry[]> = { letter, branch, bubbles };

export function InkIcon({ kind }: { kind: InkIconKind }) {
  const { geometry, material } = useMemo(() => {
    const parts = builders[kind]();
    const geometry = mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)));
    parts.forEach((p) => p.dispose());
    return { geometry, material: new MeshBasicMaterial({ color: INK }) };
  }, [kind]);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  return <mesh geometry={geometry} material={material} />;
}
