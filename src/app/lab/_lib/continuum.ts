"use client";

import { tonalMinimalPairs } from "@/lib/constants/lab-data";
import { smoothContour } from "./contour";
import { useBridgeStore } from "./panel-bridge";
import { playToneContour, TONE_DURATION } from "./tone-synth";

/** How many points the synthesised glide follows: the same smoothed shape the ribbon is built from. */
export const CONTOUR_SAMPLES = 48;

const contours = new Map<string, number[]>();

/** The smoothed pitch contour of a tone pair's word, cached. */
export function toneContour(word: string): number[] {
  let c = contours.get(word);
  if (!c) {
    const pair = tonalMinimalPairs.find((p) => p.word === word);
    c = smoothContour(pair?.pitchCurve ?? [0.5, 0.5], CONTOUR_SAMPLES);
    contours.set(word, c);
  }
  return c;
}

let playId = 0;

/**
 * Chooses a tone pair and plays it. Shared by the panel's buttons and the 3D
 * ribbons, so whichever is pressed, both show it: the panel says "Playing" and
 * the bead travels the ribbon in time with the sound.
 *
 * Without audio (no Web Audio, or the browser blocks it) the bead still travels,
 * so the shape can be followed by eye.
 */
export async function playTone(word: string): Promise<void> {
  const patch = useBridgeStore.getState().patch;
  const id = ++playId;
  patch("continuum", { tone: word });
  const startPlaying = (startsAt: number) => patch("continuum", { playing: { tone: word, startsAt, id } });
  const stop = () => {
    if (useBridgeStore.getState().state.continuum.playing?.id === id) patch("continuum", { playing: null });
  };

  // Development's ?slowmo slows the bead down to be checked by eye; the sound can't slow with it, so it is left out.
  const slow = process.env.NODE_ENV === "development" ? Number(new URLSearchParams(window.location.search).get("slowmo")) || 1 : 1;

  let started = false;
  const heard =
    slow === 1 &&
    (await playToneContour(toneContour(word), {
      onStart: (startsAt) => {
        started = true;
        startPlaying(startsAt);
      },
    }));
  if (heard) {
    stop();
    return;
  }
  if (!started) startPlaying(performance.now());
  setTimeout(stop, TONE_DURATION * 1000 * slow);
}
