/**
 * Letter-by-letter morphing between the forms of one word across the five
 * varieties (Akuapem → Asante → Fante → Nzema → Pidgin). Pure: the 3D word reads
 * these numbers; nothing here knows about three.js.
 *
 * For each step between neighbouring varieties the two forms are aligned
 * letter to letter (fewest edits). Letters both forms share don't move at all:
 * each form is placed so that the first letter it shares with its neighbour
 * sits exactly where it was. The other letters flip, one after another, as the
 * marker travels the step: a substitution turns over in place, an added letter
 * turns in, a dropped one turns out.
 */

/** One letter as the user sees it: a base character with any combining marks. */
export function graphemes(text: string): string[] {
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    const seg = new Intl.Segmenter(undefined, { granularity: "grapheme" });
    return Array.from(seg.segment(text), (s) => s.segment);
  }
  // Fallback: keep combining marks (U+0300–036F, U+1DC0–1DFF, U+20D0–20FF) with their base.
  const out: string[] = [];
  for (const ch of Array.from(text)) {
    if (out.length && /[\u0300-\u036F\u1DC0-\u1DFF\u20D0-\u20FF]/.test(ch)) out[out.length - 1] += ch;
    else out.push(ch);
  }
  return out;
}

export type Op =
  | { kind: "same"; a: number; b: number }
  | { kind: "change"; a: number; b: number }
  | { kind: "add"; b: number }
  | { kind: "drop"; a: number };

/** The fewest edits that turn `a` into `b`, preferring to keep letters in place. */
export function align(a: readonly string[], b: readonly string[]): Op[] {
  const n = a.length;
  const m = b.length;
  const d: number[][] = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      d[i][j] = Math.min(d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1), d[i - 1][j] + 1, d[i][j - 1] + 1);
    }
  }
  const ops: Op[] = [];
  let i = n;
  let j = m;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && d[i][j] === d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)) {
      ops.push(a[i - 1] === b[j - 1] ? { kind: "same", a: i - 1, b: j - 1 } : { kind: "change", a: i - 1, b: j - 1 });
      i--;
      j--;
    } else if (i > 0 && d[i][j] === d[i - 1][j] + 1) {
      ops.push({ kind: "drop", a: i - 1 });
      i--;
    } else {
      ops.push({ kind: "add", b: j - 1 });
      j--;
    }
  }
  return ops.reverse();
}

/** A letter's box in a measured form, in ems from the start of the form. */
export interface LetterBox {
  left: number;
  right: number;
}

export interface Column {
  /** The letter before the step, or null if it is added. */
  from: string | null;
  /** The letter after the step, or null if it is dropped. */
  to: string | null;
  /** Centre x before and after the step, in ems from the word's anchor. */
  xFrom: number;
  xTo: number;
  /** For letters that flip: their turn in the step, 0 for the first. -1 for letters that stay. */
  order: number;
}

export interface MorphPlan {
  /** Letters of each form. */
  letters: string[][];
  /** Where each form starts, in ems from the anchor; forms are placed so shared letters line up. */
  offsets: number[];
  /** One list of columns per step: steps[j] goes from form j to form j + 1. */
  steps: Column[][];
}

const centre = (box: LetterBox) => (box.left + box.right) / 2;

/**
 * Lays out a word's forms for morphing. `boxes[i][k]` is the measured box of
 * letter k of form i (same order as graphemes(forms[i])).
 */
export function planMorph(forms: readonly string[], boxes: readonly LetterBox[][]): MorphPlan {
  const letters = forms.map(graphemes);
  const width = boxes.map((b) => (b.length ? b[b.length - 1].right - b[0].left : 0));
  const alignments = letters.slice(1).map((next, j) => align(letters[j], next));

  // Chain the forms: each one is placed so the first letter it shares with the
  // previous form sits exactly on it; with nothing shared, their centres line up.
  const offsets = [0];
  alignments.forEach((ops, j) => {
    const shared = ops.find((op): op is Extract<Op, { kind: "same" }> => op.kind === "same");
    offsets.push(
      shared
        ? offsets[j] + centre(boxes[j][shared.a]) - centre(boxes[j + 1][shared.b])
        : offsets[j] + width[j] / 2 - width[j + 1] / 2,
    );
  });

  // Centre the whole chain on the anchor.
  const lefts = offsets.map((o, i) => o + (boxes[i][0]?.left ?? 0));
  const rights = offsets.map((o, i) => o + (boxes[i][0]?.left ?? 0) + width[i]);
  const shift = -(Math.min(...lefts) + Math.max(...rights)) / 2;
  for (let i = 0; i < offsets.length; i++) offsets[i] += shift;

  const steps = alignments.map((ops, j) => {
    const at = (form: number, k: number) => offsets[form] + centre(boxes[form][k]);
    let turn = 0;
    const columns: Column[] = ops.map((op) => {
      if (op.kind === "same" || op.kind === "change") {
        return {
          from: letters[j][op.a],
          to: letters[j + 1][op.b],
          xFrom: at(j, op.a),
          xTo: at(j + 1, op.b),
          order: op.kind === "same" ? -1 : turn++,
        };
      }
      if (op.kind === "drop") {
        const x = at(j, op.a);
        return { from: letters[j][op.a], to: null, xFrom: x, xTo: x, order: turn++ };
      }
      const x = at(j + 1, op.b);
      return { from: null, to: letters[j + 1][op.b], xFrom: x, xTo: x, order: turn++ };
    });
    // Spaces never flip: turning a space over shows nothing.
    return columns.map((c) =>
      c.order >= 0 && (c.from ?? " ").trim() === "" && (c.to ?? " ").trim() === "" ? { ...c, order: -1 } : c,
    );
  });

  return { letters, offsets, steps };
}

/** How many letters flip in a step. */
export const flipCount = (step: readonly Column[]) => step.reduce((n, c) => Math.max(n, c.order + 1), 0);

/**
 * How far through its flip a letter is, 0..1, when the marker is `p` (0..1) of
 * the way through the step. The flips are spread across the middle of the step,
 * one after another in reading order, so the word changes while the marker moves.
 */
export function flipProgress(order: number, count: number, p: number): number {
  if (order < 0) return 0;
  const start = 0.12;
  const span = 0.76;
  const each = Math.min(0.3, span / Math.max(count, 1) + 0.08);
  const at = start + ((span - each) * (count > 1 ? order / (count - 1) : 0.5));
  return Math.min(Math.max((p - at) / each, 0), 1);
}
