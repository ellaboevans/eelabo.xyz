import { getTextRenderInfo } from "troika-three-text";
import { graphemes, type LetterBox } from "../_lib/morph";
import { FONT_URL, textNoFallback } from "./theme";

/**
 * Each letter's box in a line of text, in ems, measured from the lab's font
 * itself (the same typesetting drei's <Text> uses), so letters drawn one by one
 * sit exactly where the whole line would put them.
 */
export function measureLetters(text: string): Promise<LetterBox[]> {
  return new Promise((resolve) => {
    getTextRenderInfo({ ...textNoFallback, text, font: FONT_URL, fontSize: 1, includeCaretPositions: true }, (info) => {
      const carets = info.caretPositions;
      let at = 0;
      resolve(
        graphemes(text).map((g) => {
          const first = at;
          at += g.length;
          const left = carets ? carets[first * 4] : first * 0.55;
          const right = carets ? carets[(at - 1) * 4 + 1] : at * 0.55;
          return { left, right };
        }),
      );
    });
  });
}
