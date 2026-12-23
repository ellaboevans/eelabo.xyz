"use client";

import type { Ref } from "react";
import { stations } from "../../_lib/stations";
import { stationPanels } from "../../_components/station-panels";
import { PanelPlace } from "../../_components/panel-place";

export const PANEL_TITLE_ID = "lab-panel-title";
const pad = (n: number) => String(n).padStart(2, "0");

/**
 * The station's heading and one-line summary. The heading takes focus on
 * arrival, so it has tabindex -1: focusable by script, not a Tab stop.
 */
export function PanelHeading({ index, headingRef }: { index: number; headingRef: Ref<HTMLHeadingElement> }) {
  const station = stations[index];
  return (
    <div className="flex flex-col gap-0.5 min-w-0">
      <h2
        id={PANEL_TITLE_ID}
        ref={headingRef}
        tabIndex={-1}
        className="lab-panel-heading m-0 text-[15px] font-medium flex items-baseline gap-2"
      >
        <span className="font-mono text-[13px] font-normal text-(--muted)" aria-hidden="true">
          {pad(station.order)}
        </span>
        {station.title}
      </h2>
      <p className="m-0 text-[13px] leading-[1.5] text-(--muted)">{station.summary}</p>
    </div>
  );
}

/** The station's real tools: the same panel the classic page shows for it. */
export function PanelBody({ index }: { index: number }) {
  const station = stations[index];
  const Tools = stationPanels[station.id];
  return (
    <PanelPlace value="3d">
      <Tools key={station.id} />
    </PanelPlace>
  );
}
