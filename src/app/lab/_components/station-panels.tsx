import type { ComponentType } from "react";
import type { StationId } from "../_lib/stations";
import FoyerPanel from "./foyer-panel";
import ContinuumExplorer from "./continuum-explorer";
import TokenizerInspector from "./tokenizer-inspector";
import OrthographyTester from "./orthography-tester";
import DialectComparator from "./dialect-comparator";
import BibtexCard from "./bibtex-card";
import ArchivePanel from "./archive-panel";
import AgendaPanel from "./agenda-panel";

/**
 * The panel for each station: the station's real controls and text. Each one
 * fills whatever container it is put in (the classic page's column, the 3D lab's
 * side panel, or a bottom sheet on phones) and brings no heading of its own;
 * the container shows the station's title and summary.
 */
export const stationPanels: Record<StationId, ComponentType> = {
  foyer: FoyerPanel,
  continuum: ContinuumExplorer,
  "token-tax": TokenizerInspector,
  orthography: OrthographyTester,
  lexicon: DialectComparator,
  findings: BibtexCard,
  archive: ArchivePanel,
  horizon: AgendaPanel,
};
