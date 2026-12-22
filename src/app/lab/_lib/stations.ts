import type * as labData from "@/lib/constants/lab-data";

/**
 * The lab's eight stations, in the order the ink line visits them.
 *
 * This file is the lab's table of contents. The classic page renders a section per
 * station, and the 3D lab will place each `exhibit` along the line and show the
 * station's panel beside it. Ids appear in URLs (`/lab#<id>` today, `/lab?at=<id>`
 * in the 3D lab), so treat them as permanent.
 */

export type StationId =
  | "foyer"
  | "continuum"
  | "token-tax"
  | "orthography"
  | "lexicon"
  | "findings"
  | "archive"
  | "horizon";

/** The 3D exhibit each station will show. The components come in a later phase. */
export type ExhibitKey =
  | "FoyerPlinth"
  | "ContinuumLine"
  | "TokenRows"
  | "Turntables"
  | "TileWall"
  | "DataSculptures"
  | "Shelves"
  | "Doorways";

/** The name of a content export in `src/lib/constants/lab-data.ts`. */
export type LabDataKey = keyof typeof labData;

export interface Station {
  id: StationId;
  /** 1-based position along the ink line. */
  order: number;
  title: string;
  /** One line, shown under the heading and in the station index. */
  summary: string;
  exhibit: ExhibitKey;
  /** The lab-data exports this station's panel and exhibit read. */
  data: readonly LabDataKey[];
}

export const stations = [
  {
    id: "foyer",
    order: 1,
    title: "Foyer",
    summary: "What the lab studies and why, where the ink line starts.",
    exhibit: "FoyerPlinth",
    data: ["labManifesto"],
  },
  {
    id: "continuum",
    order: 2,
    title: "Continuum",
    summary: "Follow one word from Akuapem to Pidgin, and play the tones that change a word's meaning.",
    exhibit: "ContinuumLine",
    data: ["continuumVarieties", "continuumMorphSamples", "tonalMinimalPairs"],
  },
  {
    id: "token-tax",
    order: 3,
    title: "Token Tax",
    summary: "The same sentence, cut into tokens by each tokenizer, against its English translation.",
    exhibit: "TokenRows",
    data: ["tokenTaxSamples"],
  },
  {
    id: "orthography",
    order: 4,
    title: "Orthography",
    summary: "Letters that look alike but aren't, and a live check of the text you type.",
    exhibit: "Turntables",
    data: ["lookalikeSets", "orthographyPresets"],
  },
  {
    id: "lexicon",
    order: 5,
    title: "Lexicon",
    summary: "Eight concepts across five varieties, with the sound changes between them.",
    exhibit: "TileWall",
    data: ["dialectContinuumData", "continuumVarieties"],
  },
  {
    id: "findings",
    order: 6,
    title: "Findings",
    summary: "The paper, its key findings, and how to cite it.",
    exhibit: "DataSculptures",
    data: ["researchPaper", "researchKeyFindings", "bibtexData"],
  },
  {
    id: "archive",
    order: 7,
    title: "Archive",
    summary: "Search the annotated evaluation sentences, and read how the data was gathered.",
    exhibit: "Shelves",
    data: ["corpusSamples", "dataStatement"],
  },
  {
    id: "horizon",
    order: 8,
    title: "Horizon",
    summary: "Four questions for doctoral research, and how to get in touch.",
    exhibit: "Doorways",
    data: ["doctoralInquiries", "labContact"],
  },
] as const satisfies readonly Station[];

export function getStation(id: string): Station | undefined {
  return stations.find((station) => station.id === id);
}
