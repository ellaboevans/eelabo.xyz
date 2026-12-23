import type { ExhibitKey } from "../../_lib/stations";
import type { Bay } from "../layout";
import type { Obstacle } from "./footprint";
import { footprint as foyer } from "./foyer-plinth";
import { footprint as tokenRows } from "./token-rows";
import { footprint as turntables } from "./turntables";
import { footprint as tileWall } from "./tile-wall";
import { footprint as dataSculptures } from "./data-sculptures";
import { footprint as shelves } from "./shelves";
import { footprint as doorways } from "./doorways";

/**
 * Each exhibit's footprint on the floor, for walking. The continuum has none:
 * its terrain lies on the floor and its label stones are low enough to step over.
 */
const footprints: Partial<Record<ExhibitKey, (bay: Bay) => Obstacle[]>> = {
  FoyerPlinth: foyer,
  TokenRows: tokenRows,
  Turntables: turntables,
  TileWall: tileWall,
  DataSculptures: dataSculptures,
  Shelves: shelves,
  Doorways: doorways,
};

export function exhibitFootprints(exhibit: ExhibitKey, bay: Bay): Obstacle[] {
  return footprints[exhibit]?.(bay) ?? [];
}
