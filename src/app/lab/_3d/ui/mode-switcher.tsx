"use client";

import { useEffect, useId, useState } from "react";
import { viewModeLabel, viewModes, type ViewMode, type ViewSupport } from "../../_lib/view-mode";
import { MusicControl } from "./music-control";

export type ViewChoice = ViewMode | "classic";

/**
 * Which ways in this device offers, in the switcher's order. Classic is always
 * there. VR is always listed once the device is known: without a headset it says
 * so when chosen (see VR_NEEDS_HEADSET), so visitors learn it exists.
 */
export function availableModes(support: ViewSupport | null): ViewMode[] {
  return viewModes.filter((m) => {
    if (m === "tour") return true;
    if (!support) return false;
    if (m === "vr") return true;
    return support[m];
  });
}

export const VR_NEEDS_HEADSET = "VR needs a headset. Open this page in your headset’s browser, such as a Meta Quest’s.";

const NARROW = "(max-width: 759px)";

/**
 * "View: Tour, Walk, Look, VR Preview, VR, Classic", showing only what the
 * device supports. A row of toggle buttons where there's room. On phones, a
 * select for the 3D views with Classic as a button beside it: choosing Classic
 * closes the 3D view and moves focus, which a select must not do just because
 * its value changed (WCAG 3.2.2). It's the first stop after the skip link,
 * with the comfort settings and the shortcuts beside it.
 */
export function ModeSwitcher({
  current,
  modes,
  vrReady = false,
  onChoose,
  onComfort,
  onShortcuts,
}: {
  current: ViewMode;
  modes: ViewMode[];
  /** Whether this browser can start VR; until then, and when it can't, VR explains what it needs. */
  vrReady?: boolean;
  onChoose: (choice: ViewChoice) => void;
  onComfort: () => void;
  onShortcuts: () => void;
}) {
  const selectId = useId();
  const [narrow, setNarrow] = useState(() => window.matchMedia(NARROW).matches);
  useEffect(() => {
    const query = window.matchMedia(NARROW);
    const update = () => setNarrow(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  const choices: ViewChoice[] = [...modes, "classic"];
  const label = (c: ViewChoice) => (c === "classic" ? "Classic" : viewModeLabel[c]);
  const vrOff = (c: ViewChoice) => c === "vr" && !vrReady;
  const textButton = "u hit text-[13px]";

  return (
    <div className="flex items-center gap-2 min-w-0">
      {narrow ? (
        <>
          <div className="flex items-center gap-1.5">
            <label htmlFor={selectId} className="lab-view-label text-[13px] text-(--muted)">
              View
            </label>
            <select id={selectId} className="lab-select" value={current} onChange={(e) => onChoose(e.target.value as ViewChoice)}>
              {modes.map((m) => (
                <option key={m} value={m}>
                  {vrOff(m) ? "VR (needs a headset)" : viewModeLabel[m]}
                </option>
              ))}
            </select>
          </div>
          <button type="button" className={textButton} onClick={() => onChoose("classic")}>
            Classic
          </button>
        </>
      ) : (
        <div className="flex items-center gap-1.5">
          <span id={`${selectId}-label`} className="text-[13px] text-(--muted)">
            View
          </span>
          <div role="group" aria-labelledby={`${selectId}-label`} className="lab-segmented">
            {choices.map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={c === current}
                aria-disabled={vrOff(c) || undefined}
                aria-describedby={vrOff(c) ? `${selectId}-vr` : undefined}
                title={vrOff(c) ? VR_NEEDS_HEADSET : undefined}
                onClick={() => c !== current && onChoose(c)}
              >
                {label(c)}
              </button>
            ))}
          </div>
          {!vrReady && (
            <span id={`${selectId}-vr`} hidden>
              {VR_NEEDS_HEADSET}
            </span>
          )}
        </div>
      )}
      <button type="button" className={textButton} aria-haspopup="dialog" onClick={onComfort}>
        Comfort
      </button>
      {/* "Keys" where there isn't room for "Shortcuts": the name a visitor sees is the name a voice command needs. */}
      <button type="button" className={textButton} aria-haspopup="dialog" onClick={onShortcuts}>
        {narrow ? "Keys" : "Shortcuts"}
      </button>
      <MusicControl compact={narrow} />
    </div>
  );
}
