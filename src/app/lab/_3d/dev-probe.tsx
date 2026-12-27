"use client";

import { useEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import type { Tier } from "../_lib/capability";
import { useLab } from "../_lib/store";
import { readabilityReport } from "./label";
import { useBridgeStore } from "../_lib/panel-bridge";
import { motionLog } from "./motion";

/**
 * Probe only (see _lib/probe.ts). Lab3D renders these behind PROBE, so production
 * builds drop them: there is no window._lab and no HUD on the live site.
 */

export interface LabStats {
  /** Frames per second over the last second of drawing; null while the canvas is idle. */
  fps: number | null;
  drawCalls: number;
  triangles: number;
  /** Frames drawn since the view opened: it stands still while the canvas is idle. */
  frames: number;
  /** Geometries and textures alive on the GPU: steady numbers across mode switches mean nothing leaks. */
  gpu: { geometries: number; textures: number };
  tier: Tier;
  station: string;
  dpr: number;
  /** The camera is gliding between stations. */
  transitioning: boolean;
  /** How many glides have started since the 3D view opened. */
  glides: number;
  /** 3D labels shown and hidden for being too small, and the smallest shown (CSS px of font size). */
  labels: { shown: number; hidden: number; smallestShown: number | null };
  /** The continuum's shared state (variety, word, ipa, tone, playing). */
  continuum: unknown;
  /** Each motion begun since the view opened, in order (camera, marker, flag, tone, ink, reading). */
  motions: string[];
  /** Simulates a lost WebGL context, to test the fallback to classic. */
  loseContext: () => void;
  /**
   * Draws the current view `frames` times back to back and reports the main
   * pass's cost per frame: draw calls, triangles, and milliseconds until the GPU
   * has finished (a one-pixel read waits for it). For comparing ways of building
   * an exhibit; absolute times depend on the machine.
   */
  profile: (frames?: number) => { drawCalls: number; triangles: number; msPerFrame: number };
}

declare global {
  interface Window {
    _lab?: LabStats;
  }
}

/** Inside the canvas: keeps window._lab current. */
export function DevProbe({ tier, station }: { tier: Tier; station: string }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const frames = useRef<number[]>([]);

  useEffect(() => {
    window._lab = {
      fps: null,
      drawCalls: 0,
      triangles: 0,
      frames: 0,
      gpu: { geometries: gl.info.memory.geometries, textures: gl.info.memory.textures },
      tier,
      station,
      dpr: gl.getPixelRatio(),
      transitioning: useLab.getState().transitioning,
      glides: window._lab?.glides ?? 0,
      labels: readabilityReport(),
      continuum: useBridgeStore.getState().state.continuum,
      motions: motionLog,
      loseContext: () => gl.getContext().getExtension("WEBGL_lose_context")?.loseContext(),
      profile: (count = 60) => {
        const context = gl.getContext();
        const pixel = new Uint8Array(4);
        gl.render(scene, camera); // warm up: shaders compiled, text synced
        context.readPixels(0, 0, 1, 1, context.RGBA, context.UNSIGNED_BYTE, pixel);
        gl.info.autoReset = false;
        gl.info.reset();
        const start = performance.now();
        for (let i = 0; i < count; i++) gl.render(scene, camera);
        context.readPixels(0, 0, 1, 1, context.RGBA, context.UNSIGNED_BYTE, pixel);
        const ms = performance.now() - start;
        const result = {
          drawCalls: gl.info.render.calls / count,
          triangles: gl.info.render.triangles / count,
          msPerFrame: Math.round((ms / count) * 100) / 100,
        };
        gl.info.autoReset = true;
        gl.info.reset();
        return result;
      },
      ...(window._lab
        ? { fps: window._lab.fps, drawCalls: window._lab.drawCalls, triangles: window._lab.triangles, frames: window._lab.frames }
        : {}),
    };
  }, [gl, scene, camera, tier, station]);

  // The scene itself, for tests that need to look inside it (window._labScene).
  useEffect(() => {
    (window as { _labScene?: unknown })._labScene = scene;
    return () => {
      delete (window as { _labScene?: unknown })._labScene;
    };
  }, [scene]);

  useEffect(() => {
    const unsubscribe = useLab.subscribe((state, prev) => {
      const lab = window._lab;
      if (!lab || state.transitioning === prev.transitioning) return;
      lab.transitioning = state.transitioning;
      if (state.transitioning) lab.glides += 1;
    });
    return () => {
      unsubscribe();
      delete window._lab;
    };
  }, []);

  // Runs before each draw, so gl.info still holds the previous frame's main pass.
  useFrame(() => {
    const now = performance.now();
    const list = frames.current;
    list.push(now);
    while (list.length && now - list[0] > 1000) list.shift();
    const lab = window._lab;
    if (!lab) return;
    lab.fps = list.length > 1 ? Math.round(((list.length - 1) * 1000) / (now - list[0])) : lab.fps;
    lab.drawCalls = gl.info.render.calls;
    lab.triangles = gl.info.render.triangles;
    lab.frames += 1;
    lab.gpu = { geometries: gl.info.memory.geometries, textures: gl.info.memory.textures };
    lab.dpr = gl.getPixelRatio();
    lab.labels = readabilityReport();
    lab.continuum = useBridgeStore.getState().state.continuum;
  });

  // Report idle once frames stop for half a second.
  useEffect(() => {
    const id = setInterval(() => {
      const last = frames.current[frames.current.length - 1] ?? 0;
      if (window._lab && performance.now() - last > 500) window._lab.fps = null;
    }, 250);
    return () => clearInterval(id);
  }, []);

  return null;
}

/** Outside the canvas: the ?hud=1 overlay. */
export function DevHud() {
  const [stats, setStats] = useState<Omit<LabStats, "loseContext"> | null>(null);
  useEffect(() => {
    const id = setInterval(() => {
      const lab = window._lab;
      setStats(lab ? { ...lab } : null);
    }, 250);
    return () => clearInterval(id);
  }, []);
  if (!stats) return null;
  const rows: [string, string][] = [
    ["fps", stats.fps === null ? "idle" : String(stats.fps)],
    ["draw calls", String(stats.drawCalls)],
    ["triangles", stats.triangles.toLocaleString("en-US")],
    ["tier", stats.tier],
    ["dpr", stats.dpr.toFixed(2)],
    ["station", stats.station],
  ];
  return (
    <dl
      aria-hidden="true"
      className="absolute left-4 top-14 z-10 m-0 grid grid-cols-[auto_auto] gap-x-3 px-2.5 py-2 rounded-md border border-(--hairline) bg-(--surface)/90 font-mono text-[11px] leading-[1.6] text-(--foreground) pointer-events-none"
    >
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-(--muted)">{k}</dt>
          <dd className="m-0 text-right tabular-nums">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
