"use client";

import { Component, Suspense, type ComponentType, type ReactNode } from "react";
import type { ExhibitKey } from "../../_lib/stations";
import { FoyerPlinth } from "./foyer-plinth";
import { ContinuumLine } from "./continuum-line";
import { TokenRows } from "./token-rows";
import { Turntables } from "./turntables";
import { TileWall } from "./tile-wall";
import { DataSculptures } from "./data-sculptures";
import { Shelves } from "./shelves";
import { Doorways } from "./doorways";
import { PlaceholderExhibit } from "./placeholder";
import type { ExhibitProps } from "./types";

/**
 * Which component stands on each plinth. A station without an entry gets the
 * placeholder. Later phases register their exhibits here.
 */
const exhibits: Partial<Record<ExhibitKey, ComponentType<ExhibitProps>>> = {
  FoyerPlinth,
  ContinuumLine,
  TokenRows,
  Turntables,
  TileWall,
  DataSculptures,
  Shelves,
  Doorways,
};

/** If an exhibit throws, its plinth shows the placeholder and the rest of the building carries on. */
class ExhibitBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    if (process.env.NODE_ENV === "development") console.error("Lab exhibit failed:", error);
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/** The exhibit for one station, on its plinth. */
export function ExhibitSlot(props: ExhibitProps) {
  const Exhibit = exhibits[props.station.exhibit] ?? PlaceholderExhibit;
  const fallback = <PlaceholderExhibit {...props} />;
  return (
    <ExhibitBoundary fallback={fallback}>
      <Suspense fallback={fallback}>
        <Exhibit {...props} />
      </Suspense>
    </ExhibitBoundary>
  );
}
