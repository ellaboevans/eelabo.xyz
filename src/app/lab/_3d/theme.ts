/** The 3D lab's palette and type, matching the site's tokens in globals.css. */

export type LabPalette = {
  paper: string;
  ink: string;
  muted: string;
  plaster: string;
  card: string;
  cardDim: string;
  hover: string;
  error: string;
  warning: string;
  ok: string;
  sky: string;
  ground: string;
};

export const LIGHT: LabPalette = {
  paper: "#fcfcfc",
  ink: "#111111",
  muted: "#6b6b6b",
  plaster: "#f6f5f2",
  card: "#ffffff",
  cardDim: "#c9c7c2",
  hover: "#e6e6e6",
  error: "#b91c1c",
  warning: "#c2410c",
  ok: "#15803d",
  sky: "#ffffff",
  ground: "#ebe8e1",
};

export const DARK: LabPalette = {
  paper: "#121212",
  ink: "#f5f5f5",
  muted: "#9a9a9a",
  plaster: "#20201e",
  card: "#2a2a2a",
  cardDim: "#1a1a18",
  hover: "#303030",
  error: "#f87171",
  warning: "#fb923c",
  ok: "#4ade80",
  sky: "#ffffff",
  ground: "#454543",
};

export let PAPER = LIGHT.paper;
export let INK = LIGHT.ink;
export let MUTED = LIGHT.muted;
/** Plaster for the model: near-white on light paper, deep grey on dark paper. */
export let PLASTER = LIGHT.plaster;
export let CARD = LIGHT.card;
export let CARD_DIM = LIGHT.cardDim;
export let HOVER = LIGHT.hover;
export let SKY = LIGHT.sky;
export let GROUND = LIGHT.ground;
export const PLASTER_ROUGHNESS = 0.9;

/** The contact shadow stays dark in both themes; it is a shadow, not ink. */
export const SHADOW = "#111111";

/** The only saturated colours in the building. */
export const GHANA = { red: "#ce1126", gold: "#fcd116", green: "#006b3f", star: "#000000" };

/** Update the live palette before the lab renders in the chosen theme. */
export function setLabTheme(dark: boolean) {
  const p = dark ? DARK : LIGHT;
  PAPER = p.paper;
  INK = p.ink;
  MUTED = p.muted;
  PLASTER = p.plaster;
  CARD = p.card;
  CARD_DIM = p.cardDim;
  HOVER = p.hover;
  SKY = p.sky;
  GROUND = p.ground;
  MEANING.error = p.error;
  MEANING.warning = p.warning;
  MEANING.ok = p.ok;
}

/** Noto Sans, self-hosted and reduced to the lab's characters (see public/fonts/lab/README.md). */
export const FONT_URL = "/fonts/lab/NotoSans-Lab-Regular.woff";

/**
 * troika (behind drei <Text>) fetches missing glyphs from a public CDN by default.
 * Pointing it at our own origin keeps every request on this site; the font covers
 * every character the lab draws, so it is never actually asked for.
 */
export const textNoFallback = { unicodeFontsURL: "/fonts/lab/no-fallback" } as object;

/** How long the camera takes between stations, and how long the ink line takes to draw. */
export const MOVE_MS = 900;
export const DRAW_MS = 2600;

/** Colour that carries meaning, the same as the site's tokens (globals.css): errors, warnings, scores. */
export const MEANING: Record<"error" | "warning" | "ok", string> = {
  error: LIGHT.error,
  warning: LIGHT.warning,
  ok: LIGHT.ok,
};
