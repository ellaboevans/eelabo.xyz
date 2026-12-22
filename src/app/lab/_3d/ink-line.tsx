"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { BufferAttribute, BufferGeometry, CircleGeometry, MeshBasicMaterial, Vector3, type Mesh } from "three";
import { getLayout, LINE_WIDTH, LINE_Y, terrainHeight } from "./layout";
import { useMotion } from "./motion";
import { DRAW_MS, INK } from "./theme";

const SEGMENTS = 1400;
const DRAWN_KEY = "lab:line-drawn";

/** The signature's pen easing on the home page, cubic-bezier(0.37, 0, 0.63, 1), is close to an ease-in-out sine. */
const penEase = (t: number) => -(Math.cos(Math.PI * t) - 1) / 2;

/** A flat ribbon along the curve, as quads; draw range counts indices, 6 per quad. */
function ribbonGeometry(): BufferGeometry {
  const { curve } = getLayout();
  const half = LINE_WIDTH / 2;
  const positions = new Float32Array((SEGMENTS + 1) * 2 * 3);
  const point = new Vector3();
  const tangent = new Vector3();
  for (let i = 0; i <= SEGMENTS; i++) {
    const u = i / SEGMENTS;
    curve.getPointAt(u, point);
    curve.getTangentAt(u, tangent);
    // Sideways on the floor: the tangent turned a quarter in the ground plane.
    const nx = -tangent.z;
    const nz = tangent.x;
    const len = Math.hypot(nx, nz) || 1;
    // On the continuum's terrain the line rides its crest.
    const y = LINE_Y + terrainHeight(point.x, point.z);
    positions.set([point.x + (nx / len) * half, y, point.z + (nz / len) * half], i * 6);
    positions.set([point.x - (nx / len) * half, y, point.z - (nz / len) * half], i * 6 + 3);
  }
  const index: number[] = [];
  for (let i = 0; i < SEGMENTS; i++) {
    const a = i * 2;
    // Counter-clockwise seen from above, so the ribbon faces up.
    index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setIndex(index);
  return geometry;
}

function alreadyDrawn(): boolean {
  try {
    return sessionStorage.getItem(DRAWN_KEY) === "1";
  } catch {
    return false;
  }
}

/**
 * The ink line on the floor. The first time the scene appears in a browser
 * session it draws itself from the foyer, like the signature on the home page;
 * after that, or with Reduce Motion on, it is simply there.
 */
export function InkLine({ visible, reduceMotion }: { visible: boolean; reduceMotion: boolean }) {
  const { curve } = getLayout();
  const invalidate = useThree((s) => s.invalidate);
  const motion = useMotion();
  const geometry = useMemo(ribbonGeometry, []);
  const material = useMemo(
    () =>
      new MeshBasicMaterial({
        color: INK,
        // Pulled a hair towards the camera, so the floor never shows through it.
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    [],
  );
  const dot = useMemo(() => new CircleGeometry(LINE_WIDTH * 0.9, 24).rotateX(-Math.PI / 2), []);
  const endPoint = useMemo(() => curve.getPointAt(1), [curve]);

  const draw = useRef<{ start: number } | null>(null);
  const progress = useRef(0);
  const endDot = useRef<Mesh>(null);

  const setProgress = (p: number) => {
    progress.current = p;
    geometry.setDrawRange(0, Math.round(p * SEGMENTS) * 6);
    if (endDot.current) endDot.current.visible = p >= 1;
  };

  // Until the scene is visible, nothing is drawn. Then either animate or appear whole.
  useEffect(() => {
    if (!visible || progress.current > 0 || draw.current) {
      if (!visible) setProgress(0);
      return;
    }
    if (reduceMotion || alreadyDrawn()) {
      setProgress(1);
      invalidate();
      return;
    }
    try {
      sessionStorage.setItem(DRAWN_KEY, "1");
    } catch {
      // Private mode: the line simply draws again next time.
    }
    draw.current = { start: performance.now() + 250 }; // let the cross-fade land first
    motion.begin("ink");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  useFrame(() => {
    if (!draw.current) return;
    const t = (performance.now() - draw.current.start) / DRAW_MS;
    if (t <= 0) return;
    if (t >= 1) {
      draw.current = null;
      setProgress(1);
      motion.end("ink");
      return;
    }
    setProgress(penEase(t));
  });

  useEffect(
    () => () => {
      motion.end("ink");
      geometry.dispose();
      material.dispose();
      dot.dispose();
    },
    [geometry, material, dot, motion],
  );

  return (
    <group>
      <mesh geometry={geometry} material={material} frustumCulled={false} />
      {/* The line starts at the nib on the foyer floor (exhibits/foyer-plinth), and lifts off after its flourish in the Horizon bay (layout FLOURISH). */}
      <mesh ref={endDot} geometry={dot} material={material} position={endPoint} visible={false} />
    </group>
  );
}
