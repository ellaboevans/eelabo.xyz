"use client";

import { stations } from "../_lib/stations";
import { useStationNav } from "../_lib/use-station-nav";

/**
 * Goes to the station after the foyer. In the 3D lab the camera glides there and
 * the panel changes; in the classic lab the page moves to that station's section.
 */
export default function StartTour() {
  const { go } = useStationNav();
  const next = stations[1];
  return (
    <button type="button" className="lab-button self-start inline-flex items-center gap-2" onClick={() => go(next.id, "ui")}>
      Start the tour
      <span className="sr-only">: station {next.order}, {next.title}</span>
      <span aria-hidden="true">→</span>
    </button>
  );
}
