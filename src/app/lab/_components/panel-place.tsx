"use client";

import { createContext, useContext } from "react";

/**
 * Where a panel is showing: on the classic page, or beside the 3D model. Most
 * panels look the same in both; a few hand work to the model in 3D (the Token
 * Tax tooltip appears at the lifted block rather than in the panel).
 */
const PanelPlaceContext = createContext<"classic" | "3d">("classic");
export const PanelPlace = PanelPlaceContext.Provider;
export const usePanelPlace = () => useContext(PanelPlaceContext);
