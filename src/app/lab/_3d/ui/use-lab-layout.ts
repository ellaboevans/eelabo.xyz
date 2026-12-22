"use client";

import { useEffect, useState } from "react";
import type { PanelLayout } from "../../_lib/store";

/**
 * Where the station bar and panel go, from the space available:
 *
 * - `rail`: desktops and laptops (a fine pointer, 1024 px or wider). The station
 *   bar is a labelled rail on the left and the panel sits on the right.
 * - `side`: tablets and other landscape screens 700 px or wider. The panel is a
 *   side panel, with the station bar across its top.
 * - `sheet`: phones, and tablets held upright. Bar and panel share a bottom sheet
 *   with peek, half and full heights.
 */
function measure(): PanelLayout {
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (window.matchMedia("(pointer: fine)").matches && w >= 1024 && h >= 520) return "rail";
  if (w >= 700 && w > h) return "side";
  return "sheet";
}

export function useLabLayout(): PanelLayout {
  const [layout, setLayout] = useState<PanelLayout>(measure);
  useEffect(() => {
    const update = () => setLayout(measure());
    const pointer = window.matchMedia("(pointer: fine)");
    window.addEventListener("resize", update);
    pointer.addEventListener("change", update);
    return () => {
      window.removeEventListener("resize", update);
      pointer.removeEventListener("change", update);
    };
  }, []);
  return layout;
}
