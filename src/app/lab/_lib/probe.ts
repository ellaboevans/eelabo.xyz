/**
 * Whether the lab exposes its internals for inspection: window._lab (stats, the
 * station, a render profiler), window._labWalker, window._labScene, and the
 * ?tier= and ?hud=1 parameters.
 *
 * On in development, and in a build made with NEXT_PUBLIC_LAB_PROBE=1, which is
 * what the Playwright suite runs against (`npm run test:lab`). The value is
 * inlined at build time, so a normal production build compiles all of it out.
 */
export const PROBE = process.env.NODE_ENV === "development" || process.env.NEXT_PUBLIC_LAB_PROBE === "1";
