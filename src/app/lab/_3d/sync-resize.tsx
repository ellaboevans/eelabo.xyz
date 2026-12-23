"use client";

import { useLayoutEffect } from "react";
import { advance, useThree } from "@react-three/fiber";

/**
 * Keeps the view in step while its box changes size, as when a side pane slides.
 *
 * R3F learns of a new size through React, a frame or so after the browser has laid the
 * page out: until then the canvas keeps its old width (a strip of page shows beside it),
 * and when the size lands the drawing buffer is cleared and stays blank until the next
 * frame. Here a ResizeObserver, which runs after layout and before paint, hands the new
 * size to the store at once (the renderer resizes on that) and draws a frame straight
 * away, so what's painted is always the scene at the right size. R3F's own measurement
 * then finds nothing to change. Not while presenting in a headset: the headset sets the size.
 */
export function SyncResize() {
  const gl = useThree((s) => s.gl);
  const setSize = useThree((s) => s.setSize);
  const get = useThree((s) => s.get);

  useLayoutEffect(() => {
    const box = gl.domElement.parentElement;
    if (!box || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (gl.xr.isPresenting) return;
      const rect = box.getBoundingClientRect();
      const { size } = get();
      if (rect.width <= 0 || rect.height <= 0) return;
      if (Math.abs(rect.width - size.width) < 0.5 && Math.abs(rect.height - size.height) < 0.5) return;
      setSize(rect.width, rect.height, rect.top, rect.left);
      advance(performance.now(), true, get());
    });
    observer.observe(box);
    return () => observer.disconnect();
  }, [gl, setSize, get]);

  return null;
}
