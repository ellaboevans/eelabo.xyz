"use client";

import { useCallback } from "react";
import { create } from "zustand";
import {
  continuumMorphSamples,
  orthographyPresets,
  type CorpusSample,
  type DialectItem,
  tokenTaxSamples,
  tonalMinimalPairs,
  type DialectVarietyMeta,
} from "@/lib/constants/lab-data";
import type { StationId } from "./stations";
import type { TokenModel } from "./tokens";

/**
 * State a station's 3D exhibit and its HTML panel share, such as the sentence
 * chosen in the Token Tax panel that the token rows will show.
 *
 * It lives in a store rather than React context because the exhibit renders
 * inside the R3F canvas, a separate React root, and because the panel appears
 * twice (in the classic page and in the 3D view), which should agree.
 *
 * Each station's shape is declared here with its default. Later phases add
 * fields as their exhibits need them; a station with nothing to share yet is
 * an empty object.
 */
export interface BridgeSchema {
  foyer: Record<string, never>;
  continuum: {
    /** The chosen variety, where the marker stands. */
    variety: DialectVarietyMeta["id"];
    /** id of the chosen word in continuumMorphSamples */
    word: string;
    /** Show IPA under the word. */
    ipa: boolean;
    /** The chosen tone pair, by its word in tonalMinimalPairs. */
    tone: string;
    /** The tone being heard: which, and when it started (performance.now() clock). Null when quiet. */
    playing: { tone: string; startsAt: number; id: number } | null;
  };
  "token-tax": {
    /** id of the chosen sentence in tokenTaxSamples */
    sentence: string;
    /** The tokenizer the Akan row is cut by. */
    model: TokenModel;
    /**
     * The token being pointed at or focused, in the panel's list or on the table:
     * its block lifts. `from` says where, so each side knows whether to show its own tooltip.
     */
    focus: { row: "english" | "akan"; index: number; from: "panel" | "model" } | null;
  };
  orthography: {
    /** The text in the tester. */
    text: string;
    /** The preset it came from (index into orthographyPresets), or null once edited. */
    preset: number | null;
  };
  lexicon: {
    /** The concepts shown; the others are pushed back into the wall. */
    category: "all" | DialectItem["category"];
    /** The chosen concept (its `english`), slid forward with its note on the plaque. Null for none. */
    selected: string | null;
  };
  findings: {
    /** The finding pointed at or chosen, in the panel or on a sculpture: its sculpture is outlined. */
    focus: FindingKey | null;
  };
  archive: {
    /** The search text, as typed. */
    query: string;
    /** The variety shown, or all. */
    variety: "all" | CorpusSample["variety"];
    /** id of the sentence open at reading size, or null. */
    open: string | null;
    /** At the reading desk: the camera has walked up to the data statement, and the panel shows it. */
    desk: boolean;
  };
  horizon: {
    /** The doorway walked up to or chosen in the panel (index into doctoralInquiries), or null. */
    door: number | null;
  };
}

/** The findings that have a sculpture in the 3D lab, and the paper on its lectern. */
export type FindingKey = "orthography" | "pidgin" | "wolof" | "paper";

export const bridgeDefaults: BridgeSchema = {
  foyer: {},
  continuum: {
    variety: "asante",
    word: continuumMorphSamples[0].id,
    ipa: true,
    tone: tonalMinimalPairs[0].word,
    playing: null,
  },
  "token-tax": { sentence: tokenTaxSamples[0].id, model: "gpt4o", focus: null },
  orthography: { text: orthographyPresets[0].text, preset: 0 },
  lexicon: { category: "all", selected: null },
  findings: { focus: null },
  archive: { query: "", variety: "all", open: null, desk: false },
  horizon: { door: null },
};

interface BridgeStore {
  state: BridgeSchema;
  patch: <K extends StationId>(station: K, value: Partial<BridgeSchema[K]>) => void;
}

export const useBridgeStore = create<BridgeStore>()((set) => ({
  state: bridgeDefaults,
  patch: (station, value) =>
    set((s) => ({ state: { ...s.state, [station]: { ...s.state[station], ...value } } })),
}));

/**
 * Shared state for one station, read and written like useState. Works the same
 * in the HTML panel and in the 3D exhibit.
 *
 *   const [bridge, setBridge] = usePanelBridge("token-tax");
 *   setBridge({ sentence: "tax-nzema" });
 */
export function usePanelBridge<K extends StationId>(
  station: K,
): [BridgeSchema[K], (value: Partial<BridgeSchema[K]>) => void] {
  const value = useBridgeStore((s) => s.state[station]);
  const patch = useBridgeStore((s) => s.patch);
  const set = useCallback((next: Partial<BridgeSchema[K]>) => patch(station, next), [patch, station]);
  return [value, set];
}
