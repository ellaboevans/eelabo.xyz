/*
 * The climber's map of the page: every word of text it can stand on, grouped
 * into the lines they sit on. Positions are in the overlay's own coordinates
 * (the document's, see engine.ts), so they survive scrolling and only need
 * measuring again when the layout changes.
 */

export type Word = {
  node: Text;
  /** Where the word starts in its text node: with `node`, a name that outlives a re-scan. */
  start: number;
  x0: number;
  x1: number;
  /** Top of the word's ink (lower for "one" than for "Hello"): the floor to stand on. */
  top: number;
  base: number;
};

export type Line = {
  words: Word[];
  x0: number;
  x1: number;
  top: number;
  base: number;
  /** Clear space above the line, up to the text over it. */
  headroom: number;
};

/** Text that moves by itself, is hidden, or isn't text: not for climbing. */
const SKIP =
  ".parting-stage, .retro-stage, .retro-viewer, .gh-cal, .gh-hc-card, .sr-only, svg, canvas, script, style, [aria-hidden='true'], [data-no-climb]";

/** Words further apart than this (px) are separate ledges, not one line. */
const MAX_GAP = 26;
// Built from a string: the project's TypeScript target predates the "u" flag in a literal.
const WORD = new RegExp("[\\p{L}\\p{N}][^\\s]*", "gu");

type Face = { font: string; upper: boolean } | null;

let measurer: CanvasRenderingContext2D | null = null;

export function scan(root: Element, originX: number, originY: number): Line[] {
  measurer ??= document.createElement("canvas").getContext("2d");
  const ctx = measurer;
  if (!ctx) return [];

  const faces = new Map<Element, Face>();
  const faceOf = (el: Element): Face => {
    let face = faces.get(el);
    if (face !== undefined) return face;
    const style = getComputedStyle(el);
    const hidden = el.closest(SKIP) !== null || style.visibility === "hidden" || Number(style.opacity) === 0;
    face = hidden
      ? null
      : {
          font: `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`,
          upper: style.textTransform === "uppercase",
        };
    faces.set(el, face);
    return face;
  };

  const words: Word[] = [];
  const range = document.createRange();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let font = "";
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    const text = node.data;
    if (!text.trim() || !node.parentElement) continue;
    const face = faceOf(node.parentElement);
    if (!face) continue;
    if (face.font !== font) ctx.font = font = face.font;

    WORD.lastIndex = 0;
    for (let match = WORD.exec(text); match; match = WORD.exec(text)) {
      range.setStart(node, match.index);
      range.setEnd(node, match.index + match[0].length);
      const rects = range.getClientRects();
      // No box: not rendered. Two: the word breaks across lines (a hyphen).
      if (rects.length !== 1) continue;
      const rect = rects[0];
      if (rect.width < 3 || rect.height < 6) continue;

      const m = ctx.measureText(face.upper ? match[0].toUpperCase() : match[0]);
      const ascent = m.fontBoundingBoxAscent;
      const base = rect.top + (rect.height - (ascent + m.fontBoundingBoxDescent)) / 2 + ascent;
      words.push({
        node,
        start: match.index,
        x0: rect.left - originX,
        x1: rect.right - originX,
        top: base - m.actualBoundingBoxAscent - originY,
        base: base - originY,
      });
    }
  }

  // Words on one baseline, close enough to step between, make a line.
  words.sort((a, b) => a.base - b.base || a.x0 - b.x0);
  const lines: Line[] = [];
  for (let i = 0; i < words.length; ) {
    let j = i + 1;
    while (j < words.length && words[j].base - words[i].base < 3) j++;
    const row = words.slice(i, j).sort((a, b) => a.x0 - b.x0);
    let run: Word[] = [];
    for (const word of row) {
      if (run.length && word.x0 - run[run.length - 1].x1 > MAX_GAP) {
        lines.push(toLine(run));
        run = [];
      }
      run.push(word);
    }
    if (run.length) lines.push(toLine(run));
    i = j;
  }

  for (const line of lines) {
    let room = 200;
    for (const other of lines) {
      if (other.base >= line.top || other.x1 < line.x0 || other.x0 > line.x1) continue;
      room = Math.min(room, line.top - other.base);
    }
    line.headroom = room;
  }
  return lines.filter((line) => line.x1 - line.x0 >= 12);
}

function toLine(words: Word[]): Line {
  return {
    words,
    x0: words[0].x0,
    x1: words[words.length - 1].x1,
    top: Math.min(...words.map((w) => w.top)),
    base: words[0].base,
    headroom: 0,
  };
}

/** The height of the floor at x: the top of the word there, sloping across the gaps between words. */
export function floorAt(line: Line, x: number): number {
  const { words } = line;
  if (x <= words[0].x1) return words[0].top;
  for (let i = 1; i < words.length; i++) {
    const word = words[i];
    if (x < word.x0) {
      const prev = words[i - 1];
      const t = (x - prev.x1) / (word.x0 - prev.x1);
      return prev.top + (word.top - prev.top) * t;
    }
    if (x <= word.x1) return word.top;
  }
  return words[words.length - 1].top;
}

/** The word under x, or the nearest one. */
export function wordAt(line: Line, x: number): Word {
  let best = line.words[0];
  let bestGap = Infinity;
  for (const word of line.words) {
    const gap = x < word.x0 ? word.x0 - x : x > word.x1 ? x - word.x1 : 0;
    if (gap < bestGap) {
      best = word;
      bestGap = gap;
    }
  }
  return best;
}
