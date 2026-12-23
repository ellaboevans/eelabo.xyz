/**
 * Reading the token lists in lab-data. A token that splits a character in the
 * middle is stored with its raw UTF-8 bytes as "\xNN" escapes: in JavaScript
 * those are the characters U+0080 to U+00FF (so "\xc9" is "É"), which is why
 * they need decoding before they can be shown.
 */

export interface TokenView {
  /** What to show in the block. */
  label: string;
  /**
   * `text`: ordinary text. `fragment`: part of a character on its own (some of
   * the bytes of ɛ or ɔ), which is the token tax made visible.
   */
  kind: "text" | "fragment";
}

const decoder = typeof TextDecoder !== "undefined" ? new TextDecoder("utf-8", { fatal: true }) : null;
const encoder = typeof TextEncoder !== "undefined" ? new TextEncoder() : null;

const hex = (byte: number) => byte.toString(16).toUpperCase().padStart(2, "0");

/** The bytes a token stands for: escaped bytes as-is, everything else as UTF-8. */
export function tokenBytes(token: string): number[] {
  const bytes: number[] = [];
  for (const ch of token) {
    const code = ch.codePointAt(0)!;
    if (code >= 0x80 && code <= 0xff) bytes.push(code);
    else if (encoder) bytes.push(...Array.from(encoder.encode(ch)));
    else bytes.push(code);
  }
  return bytes;
}

export function readToken(token: string): TokenView {
  if (!/[\x80-\xff]/.test(token)) return { label: token, kind: "text" };
  const bytes = tokenBytes(token);
  try {
    // The escaped bytes make whole characters (e.g. "\xc9\x9b" is ɛ): one token, no split.
    if (decoder) return { label: decoder.decode(new Uint8Array(bytes)), kind: "text" };
  } catch {
    // An incomplete character: fall through.
  }
  return { label: bytes.map(hex).join(" "), kind: "fragment" };
}

export interface ByteView {
  label: string;
  /** True for the bytes of a character that takes more than one byte. */
  multibyte: boolean;
}

/** The UTF-8 bytes of a text, one entry per byte. */
export function readBytes(text: string): ByteView[] {
  const out: ByteView[] = [];
  for (const ch of text) {
    const bytes = encoder ? Array.from(encoder.encode(ch)) : [ch.charCodeAt(0)];
    if (bytes.length === 1) out.push({ label: ch, multibyte: false });
    else bytes.forEach((b) => out.push({ label: hex(b), multibyte: true }));
  }
  return out;
}

/* ------------------------------------------------------------------------- */
/* Rows of tokens, as the Token Tax panel lists them and the 3D table lays    */
/* them out. One function, so both always show the same blocks.              */
/* ------------------------------------------------------------------------- */

export type TokenModel = "gpt4o" | "llama3" | "bytes";

export const tokenModels: { id: TokenModel; name: string; detail: string; unit: "tokens" | "bytes" }[] = [
  { id: "gpt4o", name: "GPT-4o", detail: "o200k_base, BPE", unit: "tokens" },
  { id: "llama3", name: "LLaMA 3", detail: "tiktoken 128k, BPE", unit: "tokens" },
  { id: "bytes", name: "ByT5 bytes", detail: "token-free, raw UTF-8 bytes", unit: "bytes" },
];

export interface TokenBlock {
  /** The token's text as written (spaces kept). */
  text: string;
  /** How many UTF-8 bytes it holds. */
  bytes: number;
  /**
   * `text`: an ordinary token. `fragment`: part of one character, split from the
   * rest of it. `byte`: one byte of a byte-level model; see `group`.
   */
  kind: "text" | "fragment" | "byte";
  /** For fragments and the bytes of a multi-byte letter: the byte, in hex. */
  hex?: string;
  /**
   * For the bytes of a letter that takes more than one: the letter, and which
   * of its bytes this is. The table draws such a letter as one block cut into slices.
   */
  group?: { char: string; part: number; of: number };
}

export function tokenBlocks(tokens: readonly string[]): TokenBlock[] {
  return tokens.map((token) => {
    const view = readToken(token);
    const bytes = tokenBytes(token);
    if (view.kind === "fragment") return { text: view.label, bytes: bytes.length, kind: "fragment", hex: view.label };
    return { text: view.label, bytes: bytes.length, kind: "text" };
  });
}

/** A text as a byte-level model reads it: one block per UTF-8 byte. */
export function byteBlocks(text: string): TokenBlock[] {
  const out: TokenBlock[] = [];
  for (const ch of text) {
    const bytes = encoder ? Array.from(encoder.encode(ch)) : [ch.charCodeAt(0)];
    bytes.forEach((b, part) =>
      out.push(
        bytes.length === 1
          ? { text: ch, bytes: 1, kind: "byte" }
          : { text: ch, bytes: 1, kind: "byte", hex: hex(b), group: { char: ch, part, of: bytes.length } },
      ),
    );
  }
  return out;
}

export interface TokenRows {
  english: TokenBlock[];
  akan: TokenBlock[];
  /** Blocks in the row divided by blocks in the English row. */
  ratio: number;
  unit: "tokens" | "bytes";
}

interface SampleTokens {
  inputText: string;
  englishTokens: string[];
  gpt4o: { tokens: string[] };
  llama3: { tokens: string[] };
}

/**
 * The two rows for a sentence and a model. The English row is always the
 * translation's tokens: the reference every row is measured against.
 */
export function tokenRows(sample: SampleTokens, model: TokenModel): TokenRows {
  const english = tokenBlocks(sample.englishTokens);
  const akan =
    model === "bytes"
      ? byteBlocks(sample.inputText)
      : tokenBlocks(model === "gpt4o" ? sample.gpt4o.tokens : sample.llama3.tokens);
  return { english, akan, ratio: akan.length / english.length, unit: model === "bytes" ? "bytes" : "tokens" };
}

/** How a token reads aloud: "ky, 2 bytes"; a leading space is named. */
export function describeToken(block: TokenBlock): string {
  const bytes = `${block.bytes} ${block.bytes === 1 ? "byte" : "bytes"}`;
  if (block.kind === "fragment") return `byte ${block.hex} of a split letter, ${bytes}`;
  if (block.group) return `${block.hex}, byte ${block.group.part + 1} of ${block.group.of} of ${block.group.char}`;
  const t = block.text;
  if (t === " ") return `space, ${bytes}`;
  return `${t.startsWith(" ") ? `space then ${t.slice(1)}` : t}, ${bytes}`;
}

/** What a block shows: a leading space as a dot; a split byte, or a byte of a long letter, as its hex. */
export function blockText(block: TokenBlock): string {
  if (block.kind === "fragment" || block.group) return block.hex ?? block.text;
  if (block.text === " ") return "·";
  return block.text.replace(/^ /, "·");
}

/** A tooltip's words for a block: its text and how many bytes it holds. */
export function tokenTip(block: TokenBlock): string {
  if (block.group) return `${block.hex} · byte ${block.group.part + 1} of ${block.group.of} of ${block.group.char}`;
  const bytes = `${block.bytes} ${block.bytes === 1 ? "byte" : "bytes"}`;
  if (block.kind === "fragment") return `${block.hex} · ${bytes} of a split letter`;
  return `${block.text.replace(/^ /, "␣")} · ${bytes}`;
}
