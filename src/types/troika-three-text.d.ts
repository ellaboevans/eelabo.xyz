/**
 * The part of troika-three-text (the text engine behind drei's <Text>) that the
 * lab calls directly: measuring text without drawing it. The package ships no
 * types of its own.
 */
declare module "troika-three-text" {
  export interface TextRenderInfo {
    /** start x, end x, bottom y and top y of each character (by UTF-16 index), when asked for. */
    caretPositions?: Float32Array | null;
    blockBounds: [number, number, number, number];
  }
  export function getTextRenderInfo(
    args: {
      text: string;
      font?: string;
      fontSize?: number;
      includeCaretPositions?: boolean;
      unicodeFontsURL?: string;
      [key: string]: unknown;
    },
    callback: (info: TextRenderInfo) => void,
  ): void;
}
