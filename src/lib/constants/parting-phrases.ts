/**
 * The footer's sign-offs (components/parting-words.tsx): short phrases in the
 * varieties the research covers, each with its English meaning. The footer
 * shows one at a time, set in large type, and moves to another at random.
 *
 * `lang` is a BCP 47 tag so screen readers switch voice (the same tags as the
 * lab's continuum: tw, fat, nzi, gpe; ak for Akan in general). `meaning` is
 * shown in quotes after the language name; a full stop is added unless it ends
 * with its own punctuation.
 *
 * Keep phrases to about 16 characters: the line is sized to fill the column,
 * so longer ones get small on phones.
 */
export type PartingPhrase = {
  text: string;
  lang: string;
  language: string;
  meaning: string;
};

export const PARTING_PHRASES: PartingPhrase[] = [
  { text: "Yɛbɛhyia bio", lang: "tw", language: "Twi", meaning: "we’ll meet again" },
  { text: "Afehyia pa!", lang: "ak", language: "Akan", meaning: "happy new year!" },
  { text: "Akwaaba", lang: "tw", language: "Twi", meaning: "welcome" },
  { text: "Medaase", lang: "tw", language: "Twi", meaning: "thank you" },
  { text: "Nante yie", lang: "tw", language: "Twi", meaning: "walk well, go safely" },
  { text: "Wo ho te sɛn?", lang: "tw", language: "Twi", meaning: "how are you?" },
  { text: "Ayɛkoo!", lang: "ak", language: "Akan", meaning: "well done!" },
  { text: "Chale, how far?", lang: "gpe", language: "Ghanaian Pidgin", meaning: "friend, how’s it going?" },
  // To check with a native speaker: the spellings of the two below.
  { text: "Medawase", lang: "fat", language: "Fante", meaning: "thank you" },
  { text: "Akwaba", lang: "nzi", language: "Nzema", meaning: "welcome" },
];

/** "Afehyia pa!" comes up first between mid-December and mid-January. */
export const SEASONAL_PHRASE = 1;
export function inNewYearSeason(d = new Date()) {
  const m = d.getMonth();
  const day = d.getDate();
  return (m === 11 && day >= 15) || (m === 0 && day <= 15);
}
