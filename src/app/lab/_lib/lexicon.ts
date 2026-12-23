import { continuumVarieties, type DialectItem } from "@/lib/constants/lab-data";

/**
 * The lexicon station's columns and rules, shared by its panel (the table) and
 * its 3D tile wall, so both show the same words in the same order.
 *
 * Text on the tiles: one drei <Text> per tile, or all 40 words as one batched
 * SDF text (troika's BatchedText)? Measured with window._lab.profile(120) in
 * development (dev-probe.tsx), at this station, desktop size, high tier:
 *
 *   per-tile labels   73 draw calls   ~33 ms/frame (software renderer)
 *   one batch         34 draw calls   ~34 ms/frame
 *   no words at all   33 draw calls   ~33–41 ms/frame
 *   (other stations: foyer 31, continuum 50, token tax 61, orthography 104)
 *
 * Batching saves 39 draw calls but no measurable frame time, and the per-tile
 * count is within the range the other stations already draw. Per-tile labels
 * stay: each word keeps <Label>'s legibility check (a batch can't hide its
 * members one by one), rows move as plain groups, and BatchedText is marked
 * experimental in troika with no drei wrapper.
 */

export type LexiconKey = keyof Pick<DialectItem, "asanteTwi" | "akuapemTwi" | "fante" | "nzema" | "pidgin">;

export type LexiconCategory = "all" | DialectItem["category"];

export const lexiconCategories: { value: LexiconCategory; label: string }[] = [
  { value: "all", label: "All" },
  { value: "verbs", label: "Verbs" },
  { value: "nouns", label: "Nouns" },
  { value: "grammar", label: "Grammar & aspect" },
  { value: "greetings", label: "Greetings" },
];

const variety = (id: string) => continuumVarieties.find((v) => v.id === id)!;

/** The wall's columns, left to right, and the table's, in the same order. */
export const lexiconColumns: { key: LexiconKey; name: string; short: string; lang: string }[] = (
  [
    ["asanteTwi", "asante"],
    ["akuapemTwi", "akuapem"],
    ["fante", "fante"],
    ["nzema", "nzema"],
    ["pidgin", "pidgin"],
  ] as const
).map(([key, id]) => ({ key, name: variety(id).label, short: variety(id).short, lang: variety(id).lang }));

/** Whether a concept is in the chosen category. */
export const conceptShown = (item: DialectItem, category: LexiconCategory) => category === "all" || item.category === category;

/** A word as a tile shows it: alternatives ("Maame / Ɛna") one under the other. */
export const tileWords = (text: string) => text.split(" / ").join("\n");
