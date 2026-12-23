"use client";

import { useCallback, useEffect } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { parseStation, searchWithStation, useLab, type ArrivalSource } from "./store";
import type { StationId } from "./stations";

/**
 * Moving between stations. The store moves at once, so the camera starts gliding
 * on the key press, and the URL follows through the router without scrolling.
 *
 * Each move pushes a history entry, so Back and Forward step through the stations
 * visited. (router.replace would leave no entries to step back through.) Replace
 * is used to correct a URL that names no station, and for walking into a bay:
 * walking back and forth across a bay's edge would otherwise fill the history.
 */
export function useStationNav() {
  const router = useRouter();
  const pathname = usePathname();

  const go = useCallback(
    (id: StationId, source: ArrivalSource) => {
      const state = useLab.getState();
      // Arriving again at the current station still moves focus and announces it.
      state.setStation(id, source);
      if (new URLSearchParams(window.location.search).get("at") === id) return;
      state.setPendingUrl(id);
      const url = `${pathname}${searchWithStation(id)}`;
      if (source === "walk") router.replace(url, { scroll: false });
      else router.push(url, { scroll: false });
    },
    [router, pathname],
  );

  return { go };
}

/**
 * Keeps the store in step with ?at= when the URL changes from outside: Back,
 * Forward, or an edited address. Rendered inside its own Suspense boundary,
 * because reading search params would otherwise stop the whole classic page
 * from being rendered on the server.
 */
export function StationUrlSync() {
  const router = useRouter();
  const pathname = usePathname();
  const at = useSearchParams().get("at");

  // Back or Forward mid-navigation: whatever was pending is no longer coming.
  useEffect(() => {
    const onPopState = () => useLab.getState().setPendingUrl(null);
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    const id = parseStation(at);
    if (at !== null && id === null) {
      // ?at=nonsense: drop it, and the lab opens at the foyer.
      router.replace(`${pathname}${searchWithStation(null)}`, { scroll: false });
    }
    const target = id ?? "foyer";
    const state = useLab.getState();
    if (state.pendingUrl) {
      // Our own navigation: ignore the steps in between until it lands.
      if (target === state.pendingUrl) state.setPendingUrl(null);
      return;
    }
    if (target !== state.station) state.setStation(target, "history");
  }, [at, router, pathname]);

  return null;
}
