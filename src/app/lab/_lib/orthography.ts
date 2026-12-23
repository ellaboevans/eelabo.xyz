import { lookalikeSets, type LookalikeLetter } from "@/lib/constants/lab-data";
import { graphemes } from "./morph";

/**
 * The orthography checks, shared by the panel's tester and the 3D line of
 * letters so they always agree: the risk level, the normaliser, and which
 * letters it would change.
 */

/** Every lookalike letter, and the standard letter it is mistaken for. */
export const homoglyphs = new Map<string, { letter: LookalikeLetter; standard: string }>(
  lookalikeSets.flatMap((set) =>
    set.letters.filter((l) => l.role === "homoglyph").map((l) => [l.char, { letter: l, standard: set.standard }] as const),
  ),
);

export type Risk = "Low" | "Moderate" | "High" | "Critical";
export const RISKS: Risk[] = ["Low", "Moderate", "High", "Critical"];
export const riskMeaning: Record<Risk, "ok" | "warning" | "error"> = {
  Low: "ok",
  Moderate: "warning",
  High: "error",
  Critical: "error",
};

export function analyse(input: string) {
  const chars = Array.from(input);
  const akanVowels = chars.filter((c) => /[ɛƐɔƆ]/.test(c)).length;
  const asciiVowels = chars.filter((c) => /[eEoO]/.test(c)).length;

  const found = new Map<string, number>();
  for (const c of chars) if (homoglyphs.has(c)) found.set(c, (found.get(c) ?? 0) + 1);
  const lookalikes = Array.from(found.values()).reduce((a, b) => a + b, 0);

  let risk: Risk = "Low";
  let explanation = "Standard orthography detected. Baseline linear SVM and GlotLID v3 perform with >98% accuracy.";
  if (lookalikes > 0) {
    risk = "Critical";
    explanation =
      "Lookalike letters detected (e.g. Greek ε U+03B5). AfroLID and subword tokenizers treat these as unknown character sequences.";
  } else if (akanVowels === 0 && asciiVowels > 3) {
    risk = "High";
    explanation =
      "Informal ASCII detected (no standard ɛ/ɔ). Evaluated error rate spikes from 2% up to 42% (GlotLID) and 88% (AfroLID).";
  } else if (akanVowels > 0 && asciiVowels > akanVowels * 3) {
    risk = "Moderate";
    explanation = "Mixed standard and ASCII orthography. Minor risk of dialect misclassification between Asante and Fante.";
  }

  return { characters: chars.length, akanVowels, asciiVowels, lookalikes, found, risk, explanation };
}

/** A demonstration of the pre-processing step: lookalikes back to standard letters, and some common ASCII spellings. */
export function normalise(input: string) {
  let out = Array.from(input, (c) => homoglyphs.get(c)?.standard ?? c).join("");
  out = out
    .replace(/\bEnkye\b/gi, "Ɛnkyɛ")
    .replace(/\byebeye\b/gi, "yɛbɛyɛ")
    .replace(/\bObaatan\b/gi, "Ɔbaatan")
    .replace(/\bkor\b/gi, "kɔr")
    .replace(/\bko\b/gi, "kɔ")
    .replace(/\badeye\b/gi, "adeyɛ")
    .replace(/\bdee\b/gi, "deɛ");
  return out;
}

/**
 * `ascii`: an e or o the normaliser would turn into ɛ or ɔ (an ASCII stand-in).
 * `homoglyph`: a lookalike from another script, such as Greek ε.
 */
export type LetterFlag = "ok" | "ascii" | "homoglyph";

export interface FlaggedLetter {
  text: string;
  flag: LetterFlag;
  /** For flagged letters: the letter it should be. */
  should?: string;
}

/**
 * The text letter by letter (graphemes), each marked with what the normaliser
 * would do to it. Only its known spellings count as ASCII stand-ins: an e or o
 * is not flagged just for being an e or o.
 */
export function flagLetters(input: string): FlaggedLetter[] {
  const before = Array.from(input);
  const after = Array.from(normalise(input));
  const aligned = before.length === after.length;
  let at = 0;
  return graphemes(input).map((g) => {
    const points = Array.from(g);
    let flag: LetterFlag = "ok";
    let should: string | undefined;
    points.forEach((c, k) => {
      const i = at + k;
      if (homoglyphs.has(c)) {
        flag = "homoglyph";
        should = homoglyphs.get(c)!.standard;
      } else if (flag === "ok" && aligned && after[i] !== c && /[eEoO]/.test(c)) {
        flag = "ascii";
        should = after[i];
      }
    });
    at += points.length;
    return { text: g, flag, should };
  });
}
