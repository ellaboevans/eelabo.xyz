"use client";

import { lazy } from "react";

/**
 * The floating station panels and the VR station menu are drawn with
 * @react-three/uikit, which brings its own layout engine (Yoga) and text
 * renderer: about 150 kB compressed. Only VR Preview and VR show them, so they
 * load the first time one of those starts, not with the Tour. Render each
 * inside its own <Suspense>, so loading never blanks the rest of the scene.
 */
export const FloatingPanel = lazy(() => import("./floating-panel").then((m) => ({ default: m.FloatingPanel })));
export const StationMenu = lazy(() => import("./station-menu").then((m) => ({ default: m.StationMenu })));
