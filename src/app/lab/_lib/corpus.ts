import { corpusSamples, type CorpusSample } from "@/lib/constants/lab-data";

/**
 * The archive station's search, shared by its panel (the list) and its 3D
 * shelves, so the cards that light up are exactly the sentences listed.
 */

export type Variety = CorpusSample["variety"];
export type VarietyFilter = "all" | Variety;

export const varietyNames: Record<Variety, string> = { twi: "Twi", fante: "Fante", nzema: "Nzema", pidgin: "Pidgin" };
export const varietyLang: Record<Variety, string> = { twi: "tw", fante: "fat", nzema: "nzi", pidgin: "gpe" };

/** The varieties that have sentences, in continuum order: one shelf each. */
export const corpusVarieties = (["twi", "fante", "nzema", "pidgin"] as const).filter((v) =>
  corpusSamples.some((s) => s.variety === v),
);

/** Whether a sentence is shown for this variety filter and search text (matched in text, translation, note and id). */
export function corpusMatches(sample: CorpusSample, variety: VarietyFilter, query: string): boolean {
  if (variety !== "all" && sample.variety !== variety) return false;
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return true;
  return [sample.text, sample.translation, sample.annotatorNote, sample.id].some((f) => f.toLocaleLowerCase().includes(needle));
}

export const registerNames: Record<CorpusSample["register"], string> = {
  "social-media": "Social media",
  everyday: "Everyday",
  formal: "Formal",
};
