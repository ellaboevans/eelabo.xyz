"use client";

import { forwardRef, useEffect, useId, useImperativeHandle, useRef } from "react";
import { useLab } from "../../_lib/store";
import { dwellChoices, lookButtonsOn, useComfort, vignetteOn, type DwellMs } from "../../_lib/view-mode";
import { firstPerson } from "../immersive/first-person";
import { registerFx } from "../immersive/fx";
import { cancelWithMotion, clearClosing, closeWithMotion, submitWithMotion } from "./dialog-motion";

/* ------------------------------------------------------------------------ */
/* Comfort settings                                                          */
/* ------------------------------------------------------------------------ */

export interface ComfortHandle {
  open: () => void;
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint: string; checked: boolean; onChange: (v: boolean) => void }) {
  const id = useId();
  return (
    <div className="flex gap-3 items-start py-2.5 border-t border-(--hairline)">
      <input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-1 accent-(--foreground)" />
      <label htmlFor={id} className="hit-min flex flex-col justify-center gap-0.5 text-[13px]">
        <span className="font-medium text-(--foreground)">{label}</span>
        <span className="text-(--body)">{hint}</span>
      </label>
    </div>
  );
}

/**
 * The comfort settings, in a modal dialog like the shortcuts. They are kept in
 * this browser and apply to every way in.
 */
export const ComfortDialog = forwardRef<ComfortHandle>(function ComfortDialog(_, ref) {
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const comfort = useComfort();
  const touch = useLab((s) => s.support?.touch ?? false);
  const dwellLabel = useId();

  useImperativeHandle(ref, () => ({
    open: () => {
      const el = dialog.current;
      if (!el || el.open) return;
      opener.current = document.activeElement as HTMLElement | null;
      el.showModal();
    },
  }));

  return (
    <dialog
      ref={dialog}
      className="lab-shortcuts"
      aria-labelledby="lab-comfort-title"
      onCancel={cancelWithMotion}
      onClose={() => {
        clearClosing(dialog.current);
        const target = opener.current;
        opener.current = null;
        if (target?.isConnected) target.focus({ preventScroll: true });
      }}
      onClick={(e) => {
        if (e.target === dialog.current) closeWithMotion(dialog.current);
      }}
    >
      <div className="lab-shortcuts-card">
        <h2 id="lab-comfort-title" className="m-0 text-[15px] font-medium">
          Comfort
        </h2>
        <p className="m-0 text-[13px] text-(--body)">
          For walking, looking and VR. There is no head bob in any of them, and moves start and stop gently. With Reduce
          Motion on, turns go in steps and every teleport is instant.
        </p>
        <div className="flex flex-col">
          <Toggle
            label="Moving exhibits"
            hint="The letters at Orthography turn and the flag waves. Off, they rest where they are easiest to read."
            checked={comfort.exhibitMotion}
            onChange={(v) => comfort.set({ exhibitMotion: v })}
          />
          <Toggle
            label="Look buttons (Walk and VR Preview)"
            hint={`Buttons on the view that turn you and look up and down, instead of dragging. ${touch ? "On" : "Off"} by default on this device.`}
            checked={lookButtonsOn(comfort, touch)}
            onChange={(v) => comfort.set({ lookButtons: v })}
          />
          <Toggle
            label="Comfort vignette"
            hint={`The edges of the view fade while you move or turn. ${touch ? "On" : "Off"} by default on this device; always on for smooth movement in VR unless turned off here.`}
            checked={vignetteOn(comfort, touch)}
            onChange={(v) => comfort.set({ vignette: v })}
          />
          {!touch && (
            <Toggle
              label="Lock the mouse for looking (Walk)"
              hint="A click on the floor or a wall hides the pointer, so moving the mouse looks around. Esc gives the pointer back."
              checked={comfort.pointerLock}
              onChange={(v) => comfort.set({ pointerLock: v })}
            />
          )}
          <Toggle
            label="Select by looking (VR Preview)"
            hint="Looking at a ring, a bay or a panel button selects it after a moment; the reticle fills as it counts down. A click or tap always selects."
            checked={comfort.dwell}
            onChange={(v) => comfort.set({ dwell: v })}
          />
          <div className="flex flex-col gap-1.5 py-2.5 border-t border-(--hairline) text-[13px]">
            <span id={dwellLabel} className="font-medium text-(--foreground)">
              How long to look
            </span>
            <div role="radiogroup" aria-labelledby={dwellLabel} className="flex gap-1.5">
              {dwellChoices.map((ms) => (
                <label key={ms} className="hit gap-1.5 pr-2">
                  <input
                    type="radio"
                    name="lab-dwell"
                    value={ms}
                    checked={comfort.dwellMs === ms}
                    disabled={!comfort.dwell}
                    onChange={() => comfort.set({ dwellMs: ms as DwellMs })}
                    className="accent-(--foreground)"
                  />
                  {(ms / 1000).toFixed(1)} s
                </label>
              ))}
            </div>
          </div>
          <Toggle
            label="Smooth movement (VR)"
            hint="The left thumbstick walks you smoothly. Off, you move by teleporting, which is the comfortable way for most people."
            checked={comfort.vrSmooth}
            onChange={(v) => comfort.set({ vrSmooth: v })}
          />
        </div>
        <form method="dialog" className="flex justify-end" onSubmit={submitWithMotion}>
          <button type="submit" className="lab-button">
            Done
          </button>
        </form>
      </div>
    </dialog>
  );
});

/* ------------------------------------------------------------------------ */
/* Over the 3D view                                                          */
/* ------------------------------------------------------------------------ */

/**
 * Drawn over the 3D view: the comfort vignette and the teleport blink (driven
 * by the rigs through fx.ts), the gaze reticle or crosshair, the visible hints
 * for the current way in, and the motion controls (permission, re-center, off).
 */
export function ImmersiveOverlay({
  bottomInset = 0,
  onMotion,
  onRecenter,
  onMotionOff,
}: {
  /** CSS pixels of the view covered at the bottom, if anything overlaps it, so the reticle and hints sit above it. */
  bottomInset?: number;
  /** "Use motion to look around": asks permission where needed, then starts. */
  onMotion: () => void;
  onRecenter: () => void;
  /** Look: back to the tour. VR Preview: drag to look again. */
  onMotionOff: () => void;
}) {
  const viewMode = useLab((s) => s.viewMode);
  const support = useLab((s) => s.support);
  const locked = useLab((s) => s.pointerLocked);
  const motionActive = useLab((s) => s.motionActive);
  const notice = useLab((s) => s.viewNotice);
  const dwell = useComfort((s) => s.dwell);
  const dwellMs = useComfort((s) => s.dwellMs);
  const pointerLock = useComfort((s) => s.pointerLock);
  const lookButtons = useComfort((s) => s.lookButtons);
  const vignette = useRef<HTMLDivElement>(null);
  const blinkEl = useRef<HTMLDivElement>(null);
  const reticle = useRef<HTMLDivElement>(null);
  const actions = useRef<HTMLDivElement>(null);

  // The motion buttons replace each other (and Look can end): the one that was pressed
  // goes away. Focus moves to the button that took its place, or to the view switcher.
  const refocus = useRef(false);
  const pressed = (run: () => void) => () => {
    refocus.current = true;
    run();
  };
  useEffect(() => {
    if (!refocus.current) return;
    const id = requestAnimationFrame(() => {
      if (actions.current?.contains(document.activeElement)) return;
      refocus.current = false;
      const next =
        actions.current?.querySelector<HTMLElement>("button") ??
        document.querySelector<HTMLElement>('.lab-topbar select, .lab-topbar .lab-segmented [aria-pressed="true"]');
      next?.focus();
    });
    return () => cancelAnimationFrame(id);
  }, [motionActive, viewMode, notice]);

  useEffect(() => {
    registerFx({ vignette: vignette.current, blink: blinkEl.current, reticle: reticle.current });
    return () => registerFx({ vignette: null, blink: null, reticle: null });
  }, []);

  const touch = support?.touch ?? false;
  const showReticle = viewMode === "preview" || (viewMode === "walk" && locked);
  const canMotion = viewMode === "look" || (viewMode === "preview" && support?.look);
  const firstPersonView = viewMode === "walk" || viewMode === "preview";
  // Looking by buttons: not while the device's motion is doing the looking, or the mouse is locked to it.
  const showLook = firstPersonView && lookButtonsOn({ lookButtons }, touch) && !motionActive && !locked;

  let hint: string | null = null;
  if (viewMode === "walk") {
    if (touch) hint = "Tap the floor to walk there. Drag to look around.";
    else if (locked) hint = "Moving the mouse looks around. A click selects what’s in the middle. Esc gives the pointer back.";
    else
      hint = `W A S D or the arrow keys walk, Shift walks faster, drag to look.${pointerLock ? " Click the floor to look with the mouse; Esc to stop." : ""}`;
  } else if (viewMode === "preview") {
    const look = dwell ? `Look at a ring, a bay or a button for ${(dwellMs / 1000).toFixed(1)} s to choose it, or ${touch ? "tap" : "click"}.` : `${touch ? "Tap" : "Click"} to choose what the reticle is on.`;
    hint = `${look} ${touch ? "Drag" : "Drag or use the arrow keys"} to look around.`;
  } else if (viewMode === "look") {
    hint = motionActive ? "Turn the device to look around." : null;
  }

  return (
    <div className="lab-immersive" style={{ ["--inset" as string]: `${bottomInset}px` }}>
      <div ref={vignette} className="lab-vignette" aria-hidden="true" />
      <div ref={blinkEl} className="lab-blink" aria-hidden="true" />
      <div ref={reticle} className="lab-reticle" data-mode={viewMode === "walk" ? "crosshair" : "gaze"} hidden={!showReticle} aria-hidden="true">
        <svg viewBox="0 0 40 40" width="40" height="40">
          <circle className="lab-reticle-track" cx="20" cy="20" r="14" />
          <circle className="lab-reticle-fill" cx="20" cy="20" r="14" pathLength="1" />
          <circle className="lab-reticle-dot" cx="20" cy="20" r="2.5" />
        </svg>
      </div>

      <div className="lab-immersive-bar">
        {/* Always there, so screen readers are already listening when a notice arrives; hidden while empty. */}
        <p className="lab-immersive-note" role="status">
          {notice}
        </p>
        {canMotion && (
          <div ref={actions} className="lab-immersive-actions">
            {!motionActive ? (
              <button type="button" className="lab-button" onClick={pressed(onMotion)}>
                Use motion to look around
              </button>
            ) : (
              <>
                <button type="button" className="lab-chip" onClick={onRecenter}>
                  Re-center
                </button>
                <button type="button" className="lab-chip" onClick={pressed(onMotionOff)}>
                  {viewMode === "look" ? "Turn off Look" : "Stop motion"}
                </button>
              </>
            )}
          </div>
        )}
        {hint && <p className="lab-immersive-hint">{hint}</p>}
      </div>

      {showLook && (
        <div className="lab-look" role="group" aria-label="Look around">
          {(
            [
              ["Turn left", 30, 0, "M10 4l-4 4 4 4"],
              ["Look up", 0, 10, "M4 10l4-4 4 4"],
              ["Look down", 0, -10, "M4 6l4 4 4-4"],
              ["Turn right", -30, 0, "M6 4l4 4-4 4"],
            ] as const
          ).map(([label, yaw, pitch, path]) => (
            <button key={label} type="button" className="lab-icon-button" aria-label={label} onClick={() => firstPerson.look?.(yaw, pitch)}>
              <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                <path d={path} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
