"use client";

import { useCallback, useEffect, useRef } from "react";
import { detectCapability, type Tier } from "../../_lib/capability";
import { useLab } from "../../_lib/store";
import { detectViewSupport, LIVE_KEY, storage, VIEW_KEY, type ViewMode } from "../../_lib/view-mode";
import { VR_NEEDS_HEADSET, type ViewChoice } from "../ui/mode-switcher";
import { recenter, requestMotion, startMotion } from "./device-orientation";
import { blink } from "./fx";
import { useVRSupported, xrStore } from "./vr";

/**
 * The view modes, from the page's side: what the device supports, switching
 * between modes, device motion (with its permission), the VR session's start
 * and end, and remembering the mode (with a marker that tells the next visit
 * whether this one ended normally).
 */
export function useViewModes({ reduceMotion, onExit }: { reduceMotion: boolean; onExit: () => void }) {
  const viewMode = useLab((s) => s.viewMode);
  const vr = useVRSupported();
  const stopMotion = useRef<(() => void) | null>(null);

  // What the device can do. VR is added once WebXR answers.
  useEffect(() => {
    const read = () => {
      const view = detectViewSupport(detectCapability().device);
      useLab.getState().setSupport({ ...view, vr: useLab.getState().support?.vr ?? false });
    };
    read();
    // The pointer can change while the page is open: a mouse plugged into a tablet, a laptop folded into one.
    const pointer = window.matchMedia("(pointer: coarse)");
    pointer.addEventListener("change", read);
    return () => pointer.removeEventListener("change", read);
  }, []);
  useEffect(() => {
    const { support, setSupport } = useLab.getState();
    if (support) setSupport({ ...support, vr: vr === true });
  }, [vr]);

  // Remember the mode; while it isn't the tour, mark the session as live until the page is left normally.
  useEffect(() => {
    const local = storage("local");
    local?.setItem(VIEW_KEY, viewMode);
    if (viewMode === "tour") local?.removeItem(LIVE_KEY);
    else local?.setItem(LIVE_KEY, viewMode);
  }, [viewMode]);
  useEffect(() => {
    const ended = () => storage("local")?.removeItem(LIVE_KEY);
    window.addEventListener("pagehide", ended);
    return () => {
      window.removeEventListener("pagehide", ended);
      ended();
    };
  }, []);

  const notice = (text: string) => useLab.getState().setViewNotice(text);

  const motionOff = useCallback(() => {
    stopMotion.current?.();
    stopMotion.current = null;
    useLab.getState().setMotionActive(false);
  }, []);

  const toMode = useCallback(
    (next: ViewMode) => {
      if (useLab.getState().viewMode === next) return;
      blink(() => useLab.getState().setViewMode(next), reduceMotion);
    },
    [reduceMotion],
  );

  /** Turns device motion on, asking permission where the browser requires it. Call it from a click or tap. */
  const motionOn = useCallback(async () => {
    const lab = useLab.getState();
    const inLook = lab.viewMode === "look";
    const permission = await requestMotion();
    if (permission !== "granted") {
      if (inLook) {
        notice("Motion access wasn’t allowed, so you’re back in the tour.");
        toMode("tour");
      } else {
        notice("Motion access wasn’t allowed. Drag to look around instead.");
      }
      return;
    }
    motionOff();
    stopMotion.current = startMotion(() => {
      motionOff();
      if (useLab.getState().viewMode === "look") {
        notice("This device didn’t report its motion, so you’re back in the tour.");
        toMode("tour");
      } else {
        notice("This device didn’t report its motion. Drag to look around instead.");
      }
    });
    notice("");
    useLab.getState().setMotionActive(true);
  }, [motionOff, toMode]);

  // Look on a device that needs no permission: start at once (choosing Look was the click). On iOS the
  // overlay's "Use motion to look around" button asks first. Leaving Look or VR Preview turns motion off.
  useEffect(() => {
    const support = useLab.getState().support;
    if (viewMode === "look" && support && !support.motionNeedsPermission && !useLab.getState().motionActive) void motionOn();
    if (viewMode !== "look" && viewMode !== "preview") motionOff();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewMode]);
  useEffect(() => motionOff, [motionOff]);

  // The VR session: entering it is VR mode; leaving it is the tour. The tier is capped at medium while in it.
  useEffect(() => {
    let tierBefore: Tier | null = null;
    return xrStore.subscribe((s, prev) => {
      const lab = useLab.getState();
      if (s.session && !prev.session) {
        notice("");
        if (lab.tier === "high") {
          tierBefore = lab.tier;
          lab.setTier("medium");
        }
        lab.setViewMode("vr");
      } else if (!s.session && prev.session) {
        if (tierBefore) lab.setTier(tierBefore);
        tierBefore = null;
        lab.setViewMode("tour");
      }
    });
  }, []);

  const choose = useCallback(
    (choice: ViewChoice) => {
      notice("");
      if (choice === "classic") {
        onExit();
        return;
      }
      if (choice === "vr") {
        if (!useLab.getState().support?.vr) {
          notice(VR_NEEDS_HEADSET);
          return;
        }
        xrStore
          .enterVR()
          .then((session) => {
            if (!session) notice("VR couldn’t start on this device, so you’re still in the tour.");
          })
          .catch(() => notice("VR couldn’t start on this device, so you’re still in the tour."));
        return;
      }
      toMode(choice);
    },
    [onExit, toMode],
  );

  /** The overlay's off switch: Look goes back to the tour; VR Preview just stops following motion. */
  const motionStop = useCallback(() => {
    motionOff();
    if (useLab.getState().viewMode === "look") toMode("tour");
  }, [motionOff, toMode]);

  return { viewMode, vr, choose, motionOn, motionStop, recenter };
}
