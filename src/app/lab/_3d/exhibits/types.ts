import type { Station } from "../../_lib/stations";
import type { Tier } from "../../_lib/capability";
import type { Bay } from "../layout";

/**
 * What every exhibit receives. An exhibit stands on its bay's plinth
 * (`bay.plinthTop`, in world coordinates) and faces the corridor (`bay.side`
 * says which side of it the bay is on). It reads and writes the state it shares
 * with its HTML panel through usePanelBridge(station.id).
 */
export interface ExhibitProps {
  station: Station;
  bay: Bay;
  /** The camera is at this station. Exhibits can rest when they're not. */
  active: boolean;
  reduceMotion: boolean;
  tier: Tier;
  /** The 3D view is on screen (it stays hidden while it loads). */
  visible: boolean;
}
