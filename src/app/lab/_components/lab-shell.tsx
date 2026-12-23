"use client";

import dynamic from "next/dynamic";
import {
  Component,
  createContext,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type SyntheticEvent,
} from "react";
import { detectCapability, HARD_REASONS, type Capability, type SoftReason } from "../_lib/capability";
import { stations } from "../_lib/stations";
import { parseStation, stationIndex, useLab } from "../_lib/store";
import { StationUrlSync } from "../_lib/use-station-nav";
import { LIVE_KEY, loadComfort, readStoredView, startingMode, storage, VIEW_KEY } from "../_lib/view-mode";
import { pointerLockReleasedAt } from "../_3d/immersive/fx";
import { PROBE } from "../_lib/probe";
import type { FailReason, Lab3DProps } from "../_3d/lab-3d";
import { ShowcaseDialog } from "./made-here";

/**
 * The lab's two views. The classic lab is server-rendered and always on the page.
 * The 3D lab is a separate chunk, fetched only when 3D is chosen and the browser
 * can run it, then shown in a full-screen modal dialog over the classic lab once
 * its first frame is drawn.
 */
const Lab3D = dynamic<Lab3DProps>(() => import("../_3d/lab-3d"), { ssr: false });

type Failure = FailReason | "timeout";

const FAILED_KEY = "lab:3d-failed";
const STATUS_ID = "lab-view-status";
/** If the 3D lab hasn't drawn its first frame by then, stay classic. */
const LOAD_TIMEOUT_MS = 20_000;
/** How long the 3D view takes to fade out when leaving it; matches dialog.lab-3d[data-leaving] in globals.css. */
const LEAVE_MS = 220;

const failureMessage: Record<Failure, string> = {
  "context-lost": "The 3D view stopped because the browser lost its graphics context, so you’re back in the classic lab.",
  error: "The 3D view couldn’t start on this device, so here is the classic lab.",
  timeout: "The 3D view took too long to load, so here is the classic lab.",
};

const reasonText: Record<SoftReason, string> = {
  "reduced-motion": "Reduce Motion is on",
  "save-data": "Data Saver is on",
  "low-memory": "this device has little memory",
};

class Boundary extends Component<{ children: ReactNode; onError: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

interface ShellState {
  capability: Capability | null;
  /** Set when classic was picked for the visitor rather than by them. */
  autoClassic: boolean;
  message: string;
  enter3D: () => void;
  cancel: () => void;
}

const ShellContext = createContext<ShellState | null>(null);

export default function LabShell({ children }: { children: ReactNode }) {
  const mode = useLab((s) => s.mode);
  const setMode = useLab((s) => s.setMode);
  const arrival = useLab((s) => s.arrival);
  const [capability, setCapability] = useState<Capability | null>(null);
  const [autoClassic, setAutoClassic] = useState(false);
  const [message, setMessage] = useState("");
  const [reduceMotion, setReduceMotion] = useState(false);
  const [hud, setHud] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const focusAfterExit = useRef<number | null>(null);

  const showStation = (index: number) => {
    const section = document.getElementById(stations[index].id);
    if (!section) return;
    section.scrollIntoView({ block: "start" });
    const heading = section.querySelector<HTMLElement>("h2");
    if (heading) {
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
  };

  // Decide the starting view once, after mount: the server always renders classic.
  // The station comes from ?at=, read here before the 3D view mounts, so the
  // camera starts at it rather than gliding there.
  useEffect(() => {
    const cap = detectCapability();
    const params = new URLSearchParams(window.location.search);
    const at = parseStation(params.get("at"));
    const index = at ? stationIndex(at) : 0;
    const lab = useLab.getState();
    lab.setStation(at ?? "foyer", "load");
    setCapability(cap);

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduceMotion(motionQuery.matches);
    const onMotion = () => setReduceMotion(motionQuery.matches);
    motionQuery.addEventListener("change", onMotion);

    let tier = cap.tier;
    if (PROBE) {
      const forced = params.get("tier");
      if (forced === "high" || forced === "medium" || forced === "low") tier = forced;
      setHud(params.get("hud") === "1");
    }
    lab.setTier(tier);

    loadComfort();
    const stored = readStoredView();
    const failedBefore = storage("session")?.getItem(FAILED_KEY) === "1";
    // A mode still marked live means the last visit didn't end normally (it crashed): start in the tour.
    const crashed = storage("local")?.getItem(LIVE_KEY) != null;
    storage("local")?.removeItem(LIVE_KEY);
    lab.setViewMode(startingMode(stored, { crashed, failed: failedBefore, reduceMotion: motionQuery.matches }));
    const want = !cap.canRun3D ? "classic" : stored === null ? cap.view : stored === "classic" ? "classic" : "3d";
    if (want === "3d" && !failedBefore) {
      setMode("loading");
    } else {
      setAutoClassic(stored !== "classic" && cap.reasons.length > 0);
      if (at) showStation(index);
    }
    return () => motionQuery.removeEventListener("change", onMotion);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toClassic = useCallback(
    (index: number | null) => {
      focusAfterExit.current = index;
      setMode("classic");
      if (dialog.current?.open) dialog.current.close();
    },
    [setMode],
  );

  const fail = useCallback(
    (reason: Failure) => {
      storage("session")?.setItem(FAILED_KEY, "1");
      // After a fallback the next visit starts in the tour, whatever mode was in use.
      storage("local")?.setItem(VIEW_KEY, "tour");
      storage("local")?.removeItem(LIVE_KEY);
      const wasIn3D = useLab.getState().mode === "3d";
      useLab.getState().setViewMode("tour");
      setMessage(failureMessage[reason]);
      toClassic(null);
      // The 3D view closed under the visitor: put focus on the line that says why, with the way
      // back into 3D right after it, rather than leaving it wherever the closed dialog drops it.
      if (wasIn3D) requestAnimationFrame(() => document.getElementById(STATUS_ID)?.focus());
    },
    [toClassic],
  );

  const enter3D = useCallback(() => {
    storage("local")?.setItem(VIEW_KEY, useLab.getState().viewMode);
    storage("session")?.removeItem(FAILED_KEY);
    setMessage("");
    setMode("loading");
  }, [setMode]);

  /**
   * Leaving on purpose: the 3D view fades out over the classic lab (already scrolled to the
   * station, so nothing jumps afterwards), then closes. A failure, or Reduce Motion, closes it at once.
   */
  const leaving = useRef(false);
  const fadeToClassic = useCallback(
    (index: number | null) => {
      const el = dialog.current;
      const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (!el?.open || reduce) {
        toClassic(index);
        return;
      }
      if (leaving.current) return;
      leaving.current = true;
      if (index !== null) document.getElementById(stations[index].id)?.scrollIntoView({ block: "start", behavior: "instant" });
      el.dataset.leaving = "true";
      window.setTimeout(() => {
        leaving.current = false;
        toClassic(index);
      }, LEAVE_MS);
    },
    [toClassic],
  );

  /** Leave 3D for the classic lab, opened at the station the visitor was at. */
  const exit = useCallback(() => {
    storage("local")?.setItem(VIEW_KEY, "classic");
    setAutoClassic(false);
    fadeToClassic(stationIndex(useLab.getState().station));
  }, [fadeToClassic]);

  const cancel = useCallback(() => {
    storage("local")?.setItem(VIEW_KEY, "classic");
    setAutoClassic(false);
    fadeToClassic(null);
  }, [fadeToClassic]);

  // Back in classic after leaving 3D: open the classic lab at the station the visitor was at.
  useEffect(() => {
    if (mode !== "classic" || focusAfterExit.current === null) return;
    const index = focusAfterExit.current;
    focusAfterExit.current = null;
    showStation(index);
  }, [mode]);

  // In the classic lab, Back, Forward or a control such as "Start the tour" go to that station's section.
  useEffect(() => {
    const { mode: current, station } = useLab.getState();
    if (current === "classic" && (arrival.source === "history" || arrival.source === "ui")) showStation(stationIndex(station));
  }, [arrival.id, arrival.source]);

  useEffect(() => {
    if (mode !== "loading") return;
    const id = setTimeout(() => fail("timeout"), LOAD_TIMEOUT_MS);
    return () => clearTimeout(id);
  }, [mode, fail]);

  const onReady = useCallback(() => {
    const el = dialog.current;
    if (!el) return;
    if (!el.open) el.showModal();
    setMode("3d");
  }, [setMode]);

  /**
   * Esc closes the innermost thing first: the shortcuts and comfort dialogs
   * handle their own; a locked pointer is released (by the browser); then an
   * open bottom sheet goes back to its peek; then Walk, Look or VR Preview goes
   * back to the tour; then the 3D view closes. In VR the headset ends the
   * session (or Exit VR on the wrist menu), not Esc on the page.
   * Browsers let a page hold Esc back only once per user activation, so a second
   * Esc in a row may close the dialog directly; onClose catches that.
   */
  const onCancel = (e: SyntheticEvent<HTMLDialogElement>) => {
    // React passes a nested dialog's cancel and close up to this one; those are the other dialogs' own.
    if (e.target !== e.currentTarget) return;
    const lab = useLab.getState();
    // The Esc that released the pointer lock isn't also a request to leave.
    if (document.pointerLockElement || performance.now() - pointerLockReleasedAt < 500 || lab.viewMode === "vr") {
      e.preventDefault();
      return;
    }
    if (lab.layout === "sheet" && lab.panelOpen && e.nativeEvent.cancelable) {
      e.preventDefault();
      lab.requestEscape();
      lab.setPanelOpen(false);
      return;
    }
    if (lab.viewMode !== "tour" && e.nativeEvent.cancelable) {
      e.preventDefault();
      lab.setViewNotice("");
      lab.setViewMode("tour");
      return;
    }
    e.preventDefault();
    exit();
  };
  const onClose = (e: SyntheticEvent<HTMLDialogElement>) => {
    if (e.target !== e.currentTarget) return;
    const lab = useLab.getState();
    if (lab.mode === "classic") return;
    // The browser closed the dialog on an Esc it wouldn't let us hold back. Releasing a pointer
    // lock, or anything while in VR, shouldn't leave the 3D view: open it again.
    if (performance.now() - pointerLockReleasedAt < 500 || lab.viewMode === "vr") {
      dialog.current?.showModal();
      return;
    }
    exit();
  };

  const onFail = useCallback((reason: FailReason) => fail(reason), [fail]);
  const onError = useCallback(() => fail("error"), [fail]);

  return (
    <ShellContext.Provider value={{ capability, autoClassic, message, enter3D, cancel }}>
      {children}
      <Suspense fallback={null}>
        <StationUrlSync />
      </Suspense>
      <ShowcaseDialog />
      {mode !== "classic" && (
        <dialog
          ref={dialog}
          className="lab-3d"
          aria-label="Language Research Lab, 3D view"
          inert={mode !== "3d"}
          onCancel={onCancel}
          onClose={onClose}
        >
          <Boundary onError={onError}>
            <Lab3D
              visible={mode === "3d"}
              reduceMotion={reduceMotion}
              hud={hud}
              onReady={onReady}
              onFail={onFail}
              onExit={exit}
            />
          </Boundary>
        </dialog>
      )}
    </ShellContext.Provider>
  );
}

/**
 * The line under the lab's introduction: a way into 3D, why the lab started in
 * classic, loading progress, and (as a polite live region) any fallback message.
 */
export function LabViewSwitch() {
  const shell = useContext(ShellContext);
  const mode = useLab((s) => s.mode);
  if (!shell) return null;
  const { capability, autoClassic, message, enter3D, cancel } = shell;

  const soft = capability?.reasons.filter((r): r is SoftReason => !HARD_REASONS.includes(r)) ?? [];
  let line: ReactNode = null;
  if (capability?.canRun3D && mode !== "3d") {
    // One button for both states, so keyboard focus stays on it while the 3D view loads
    // (and after cancelling) instead of dropping to the page.
    const loading = mode === "loading";
    line = (
      <>
        <span>{loading ? "Loading the 3D lab… " : ""}</span>
        <button type="button" className="u hit" onClick={loading ? cancel : enter3D}>
          {loading ? "Stay in the classic lab" : "Explore the lab in 3D"}
        </button>
        {!loading && autoClassic && soft.length > 0 && (
          <span>
            {" "}
            · Showing the classic lab because {soft.map((r) => reasonText[r]).join(" and ")}.
          </span>
        )}
      </>
    );
  } else if (capability && mode === "classic") {
    line = !capability.reasons.includes("no-webgl2") && capability.reasons.includes("phone") ? (
      <span>The 3D lab is made for bigger screens. Open this page on a laptop, desktop or tablet to explore it in 3D.</span>
    ) : (
      <span>The 3D lab needs WebGL2, which this browser doesn’t offer.</span>
    );
  }

  return (
    <div className="min-h-[22px] text-[14px] text-(--muted)">
      {/* Always rendered, so screen readers are already watching it when a message arrives. */}
      <p id={STATUS_ID} role="status" aria-live="polite" tabIndex={-1} className="m-0 text-(--body)">
        {message}
      </p>
      {line && <p className={`m-0 ${message ? "mt-1" : ""}`}>{line}</p>}
    </div>
  );
}
