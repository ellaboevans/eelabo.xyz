/** The 3D lab's palette and type, matching the site's tokens in globals.css. */

export const PAPER = "#fcfcfc";
export const INK = "#111111";
export const MUTED = "#6b6b6b";
/** Near-white plaster. Lit, it reads a shade under paper, so the model stands out from the page. */
export const PLASTER = "#f6f5f2";
export const PLASTER_ROUGHNESS = 0.9;

/** The only saturated colours in the building. */
export const GHANA = { red: "#ce1126", gold: "#fcd116", green: "#006b3f", star: "#000000" };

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
export const MEANING = { error: "#b91c1c", warning: "#c2410c", ok: "#15803d" } as const;
