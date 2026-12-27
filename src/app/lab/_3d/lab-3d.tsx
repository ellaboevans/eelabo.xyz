"use client";

/**
 * The 3D lab. Loaded only through next/dynamic from the lab shell, so three.js,
 * React Three Fiber and drei stay out of /lab's first-load JavaScript.
 *
 * Tab order follows the DOM: skip link, view switcher, station bar, station
 * panel, then the 3D view itself (a focusable application region with its own
 * keys). The layout puts the bar and panel in a rail and side panel, a side
 * panel alone, or a bottom sheet, depending on the screen (ui/use-lab-layout).
 *
 * The view itself can be seen five ways (see _lib/view-mode): the Tour's
 * gliding camera, Walk, Look, VR Preview and VR. The station bar and the HTML
 * panel work the same in all of them.
 */

import { Fragment, Suspense, useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { XR } from "@react-three/xr";
import { useTheme } from "next-themes";
import { labContact, labName } from "@/lib/constants/lab-data";
import { stations, type StationId } from "../_lib/stations";
import { DPR_CAP, lowerTier } from "../_lib/capability";
import { stationAt, stationIndex, useLab } from "../_lib/store";
import { useStationNav } from "../_lib/use-station-nav";
import { Building } from "./building";
import { CameraRig } from "./camera-rig";
import { InkLine } from "./ink-line";
import { Lights, Shadows } from "./lighting";
import { MotionProvider } from "./motion";
import { DevHud, DevProbe } from "./dev-probe";
import { useHover } from "./hover";
import { ReadabilityPass } from "./label";
import { MOVING_LAYER } from "./moving";
import { PAPER, setLabTheme } from "./theme";
import { useLabLayout } from "./ui/use-lab-layout";
import { StationBar } from "./ui/station-bar";
import { PanelBody, PanelHeading, PANEL_TITLE_ID } from "./ui/station-panel";
import { BottomSheet } from "./ui/bottom-sheet";
import { availableModes, ModeSwitcher } from "./ui/mode-switcher";
import { ComfortDialog, ImmersiveOverlay, type ComfortHandle } from "./ui/immersive-ui";
import { wasDrag } from "./pointer";
import { useComfort, viewModeLabel } from "../_lib/view-mode";
import { FirstPersonRig, firstPerson } from "./immersive/first-person";
import { Gaze } from "./immersive/gaze";
import { FloorTargets, TeleportRings } from "./immersive/targets";
import { FloatingPanel } from "./immersive/lazy-panels";
import { VRWorld, xrStore } from "./immersive/vr";
import { useViewModes } from "./immersive/use-view-modes";
import { PROBE } from "../_lib/probe";
import { ShortcutsDialog, type ShortcutsHandle } from "./ui/shortcuts-dialog";
import { BayTooltip } from "./ui/bay-tooltip";
import { loadPanes, PaneToggle, usePanePhase, usePanes } from "./ui/panes";
import { SyncResize } from "./sync-resize";
import { ShowcaseBoards } from "./showcase-boards";
import { useRadio } from "../_lib/radio";

const RAIL_ID = "lab-rail";
const PANEL_ID = "lab-panel";
const pad = (n: number) => String(n).padStart(2, "0");

export type FailReason = "context-lost" | "error";

export interface Lab3DProps {
  /** True once the shell has shown the 3D view (after the first frame). */
  visible: boolean;
  reduceMotion: boolean;
  /** Show the ?hud=1 overlay (development only). */
  hud: boolean;
  /** The first frame is on screen. */
  onReady: () => void;
  onFail: (reason: FailReason) => void;
  onExit: () => void;
}

const isDev = PROBE;
const TOPBAR_H = 52;
/** A horizontal touch swipe at least this long, and mostly sideways, changes station. */
const SWIPE_PX = 48;
const SWIPE_MS = 700;
const LAST = stations.length - 1;

/**
 * Reports once the scene, fonts included, has been drawn. It mounts inside the
 * same Suspense boundary as the building, so it can't run before the fonts load.
 */
function ReadyGate({ ready, onReady }: { ready: boolean; onReady: () => void }) {
  const invalidate = useThree((s) => s.invalidate);
  const done = useRef(false);
  useEffect(() => {
    if (ready) invalidate();
  }, [ready, invalidate]);
  useFrame(() => {
    if (!ready || done.current) return;
    done.current = true;
    // This callback runs just before the frame is drawn: report on the next one, when it's on screen.
    requestAnimationFrame(() => requestAnimationFrame(onReady));
  });
  return null;
}

export default function Lab3D({ visible, reduceMotion, hud, onReady, onFail, onExit }: Lab3DProps) {
  const stationId = useLab((s) => s.station);
  const arrival = useLab((s) => s.arrival);
  const tier = useLab((s) => s.tier);
  const setTier = useLab((s) => s.setTier);
  const setLayout = useLab((s) => s.setLayout);
  const setPanelOpen = useLab((s) => s.setPanelOpen);
  const { go } = useStationNav();
  const layout = useLabLayout();
  const router = useRouter();
  const support = useLab((s) => s.support);
  const pointerLocked = useLab((s) => s.pointerLocked);
  const { resolvedTheme } = useTheme();
  const dark = resolvedTheme === "dark";
  // Update the palette before any material or light reads it, then remount the scene below.
  setLabTheme(dark);
  const { viewMode, vr, choose, motionOn, motionStop, recenter } = useViewModes({ reduceMotion, onExit });
  const comfort = useRef<ComfortHandle>(null);
  const exhibitMotion = useComfort((s) => s.exhibitMotion);
  const railCollapsed = usePanes((s) => s.railCollapsed);
  const panelCollapsed = usePanes((s) => s.panelCollapsed);
  const setRailCollapsed = usePanes((s) => s.setRailCollapsed);
  const setPanelCollapsed = usePanes((s) => s.setPanelCollapsed);
  useEffect(() => loadPanes(), []);
  // The music is part of the 3D view: closing it stops the loop.
  useEffect(() => () => useRadio.getState().stop(), []);
  /** The 3D view's instructions show when it takes keyboard focus, until the first key or until focus leaves. */
  const [helpShown, setHelpShown] = useState(false);

  // A view change is announced, however it came about (the switcher, Esc, a refused permission).
  const announcedView = useRef(viewMode);
  useEffect(() => {
    if (!visible || announcedView.current === viewMode) return;
    announcedView.current = viewMode;
    setAnnouncement(`View: ${viewModeLabel[viewMode]}`);
  }, [viewMode, visible]);

  const index = stationIndex(stationId);
  const [titlesReady, setTitlesReady] = useState(false);
  const [ready, setReady] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [peekHeight, setPeekHeight] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const panelScroll = useRef<HTMLElement | null>(null);
  const shortcuts = useRef<ShortcutsHandle>(null);
  const alive = useRef(true);
  const canvasCleanup = useRef<() => void>(undefined);

  const goTo = useCallback((i: number, source: "ui" | "canvas") => go(stationAt(i).id, source), [go]);

  const handleReady = useCallback(() => {
    if (!alive.current) return;
    setReady(true);
    onReady();
  }, [onReady]);

  // Quietly step down a tier when a full reading stays under 40 fps.
  const slow = useCallback(() => setTier(lowerTier(useLab.getState().tier)), [setTier]);

  // The layout decides whether the panel is a sheet (closed to its peek to start) or always open.
  useEffect(() => {
    setLayout(layout);
    setPanelOpen(layout !== "sheet");
    return () => setLayout(null);
  }, [layout, setLayout, setPanelOpen]);

  // On arrival: announce the station, show the panel from its top, and move focus to
  // its heading, unless the move came from the 3D view, where focus stays for the next key.
  useEffect(() => {
    if (!visible) return;
    const station = stations[index];
    setAnnouncement(`Station ${station.order} of ${stations.length}: ${station.title}`);
    if (panelScroll.current) panelScroll.current.scrollTop = 0;
    // A collapsed panel has no heading to show: focus stays where the move came from.
    const collapsed = usePanes.getState().panelCollapsed && useLab.getState().layout !== "sheet";
    if (arrival.source !== "canvas" && arrival.source !== "walk" && !collapsed) heading.current?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arrival.id, visible]);

  useEffect(
    () => () => {
      // Unmounting disposes the renderer, which loses the context on purpose: not a failure.
      alive.current = false;
      canvasCleanup.current?.();
      // Leaving the 3D view ends a VR session with it.
      void xrStore.getState().session?.end().catch(() => {});
    },
    [],
  );

  // Keys that only work while the 3D view has focus. In Walk and VR Preview the
  // arrow keys walk or look (first-person.tsx); [ and ], 1 to 8, Home and End still change station.
  const onCanvasKey = (e: KeyboardEvent<HTMLDivElement>) => {
    // Any key but the ones that move focus puts the instructions away (WCAG 1.4.13: dismissible without moving focus).
    if (e.target === e.currentTarget && e.key !== "Tab" && e.key !== "Shift") setHelpShown(false);
    if (e.target !== e.currentTarget || e.altKey || e.ctrlKey || e.metaKey) return;
    const arrowsMove = viewMode === "walk" || viewMode === "preview";
    let next: number;
    if ((e.key === "ArrowLeft" && !arrowsMove) || e.key === "[") next = index - 1;
    else if ((e.key === "ArrowRight" && !arrowsMove) || e.key === "]") next = index + 1;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = LAST;
    else if (/^[1-8]$/.test(e.key)) next = Number(e.key) - 1;
    else if (e.key === "?") {
      e.preventDefault();
      shortcuts.current?.open();
      return;
    } else return;
    e.preventDefault();
    if (next < 0 || next > LAST) return;
    goTo(next, "canvas");
  };

  // Swipe left or right on a touch screen for the next or previous station.
  const swipe = useRef<{ id: number; x: number; y: number; t: number } | null>(null);
  // Only in the Tour: in the other modes, dragging looks around.
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "touch" && viewMode === "tour") swipe.current = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp };
  };
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const s = swipe.current;
    swipe.current = null;
    if (!s || s.id !== e.pointerId) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) < 1.5 * Math.abs(dy) || e.timeStamp - s.t > SWIPE_MS) return;
    const next = index + (dx < 0 ? 1 : -1);
    if (next >= 0 && next <= LAST) goTo(next, "canvas");
  };

  const onGoUi = useCallback((id: StationId) => go(id, "ui"), [go]);
  const openShortcuts = useCallback(() => shortcuts.current?.open(), []);
  const openComfort = useCallback(() => comfort.current?.open(), []);

  /** Walking (or teleporting along the floor) into a bay: it becomes the current station, without moving the view. */
  const onWalkInto = useCallback((i: number) => go(stationAt(i).id, "walk"), [go]);
  /** A ring, a bay or a menu entry chosen in VR Preview or VR. */
  const onChooseStation = useCallback((i: number) => goTo(i, "canvas"), [goTo]);
  /** "Get in touch" on a floating panel: leave VR first, then go to the contact page. */
  const onContact = useCallback(() => {
    const session = xrStore.getState().session;
    const leave = session ? session.end().catch(() => {}) : Promise.resolve();
    void leave.then(() => router.push(labContact.href));
  }, [router]);
  /** Walk: a tap on the floor walks there; with a mouse (and the setting on), a click locks the pointer instead. */
  const onFloorPoint = useCallback((e: ThreeEvent<MouseEvent>) => {
    if (wasDrag(e)) return;
    e.stopPropagation();
    const mouse = (e.nativeEvent as globalThis.PointerEvent | undefined)?.pointerType === "mouse";
    if (mouse && useComfort.getState().pointerLock && !useLab.getState().support?.touch) {
      firstPerson.requestLock?.();
      return;
    }
    firstPerson.walkTo?.(e.point);
  }, []);

  const modes = availableModes(support);
  const firstPersonMode = viewMode === "walk" || viewMode === "preview" ? viewMode : null;

  const headingEl = <PanelHeading index={index} headingRef={heading} />;
  const hasRail = layout === "rail";
  const hasPanel = layout !== "sheet";
  const railShut = hasRail && railCollapsed;
  const panelShut = hasPanel && panelCollapsed;
  const railPhase = usePanePhase(railShut);
  const panelPhase = usePanePhase(panelShut);
  /** Opens a collapsed panel and puts focus on its heading once it's shown. */
  const openPanel = () => {
    setPanelCollapsed(false);
    requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }));
  };
  const bar = (variant: "rail" | "row") => <StationBar variant={variant} current={index} onGo={onGoUi} />;

  return (
    <div
      className="lab-3d-shell"
      data-layout={layout}
      data-view={viewMode}
      data-rail={railPhase}
      data-panel={panelPhase}
      // On phones the 3D view ends where the sheet's peek begins, so the sheet at rest never covers it.
      style={{ ["--lab-peek" as string]: layout === "sheet" ? `${peekHeight}px` : "0px" }}
    >
      <a
        href={`#${PANEL_TITLE_ID}`}
        className="lab-skip"
        onClick={(e) => {
          e.preventDefault();
          if (panelShut) openPanel();
          else heading.current?.focus();
        }}
      >
        Skip to station panel
      </a>

      <header className="lab-topbar">
        {hasRail && (
          <PaneToggle
            side="left"
            collapsed={railCollapsed}
            label="stations"
            controls={RAIL_ID}
            onToggle={() => setRailCollapsed(!railCollapsed)}
          />
        )}
        {/* The way back to the rest of the site (the 3D view covers its header). */}
        <Link href="/" className="lab-home" aria-label="Back to elabo.me">
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <path d="M10 3.5 5.5 8l4.5 4.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span className="lab-home-text">elabo.me</span>
        </Link>
        <p className="lab-topbar-title m-0 text-[14px] font-medium">
          <span className="max-[479px]:hidden">{labName.replace(/Lab$/, "")}</span>Lab
        </p>
        <ModeSwitcher current={viewMode} modes={modes} vrReady={vr === true} onChoose={choose} onComfort={openComfort} onShortcuts={openShortcuts} />
        {hasPanel && (
          <span className="lab-topbar-end">
            <PaneToggle
              side="right"
              collapsed={panelCollapsed}
              label="station panel"
              controls={PANEL_ID}
              onToggle={() => (panelCollapsed ? openPanel() : setPanelCollapsed(true))}
            />
          </span>
        )}
      </header>

      {hasRail && (
        <div className="lab-rail-area" id={RAIL_ID} data-phase={railPhase}>
          {bar("rail")}
        </div>
      )}

      {layout === "sheet" ? (
        <BottomSheet
          bar={bar("row")}
          heading={headingEl}
          topOffset={TOPBAR_H}
          onPeekHeight={setPeekHeight}
          bodyRef={(el) => {
            panelScroll.current = el;
          }}
        >
          <section aria-labelledby={PANEL_TITLE_ID} className="px-4 pb-6 pt-1">
            <PanelBody index={index} />
          </section>
        </BottomSheet>
      ) : (
        <section
          id={PANEL_ID}
          aria-labelledby={PANEL_TITLE_ID}
          className="lab-side-panel"
          data-phase={panelPhase}
          ref={(el) => {
            panelScroll.current = el;
          }}
        >
          {/* Hidden rather than unmounted while collapsed, so the tools keep what was typed or chosen. */}
          <div className="lab-panel-content" hidden={panelPhase === "closed"} inert={panelShut || undefined}>
            {layout === "side" && bar("row")}
            {headingEl}
            <PanelBody index={index} />
          </div>
          {panelPhase === "closed" && (
            // For the pointer: the whole spine opens the panel. The keyboard has the toggle in the top bar.
            <div className="lab-panel-spine" aria-hidden="true" onClick={openPanel}>
              <span className="lab-stop-num">{pad(stations[index].order)}</span>
              <span>{stations[index].title}</span>
            </div>
          )}
        </section>
      )}

      {/* The stage: the 3D view, and over it (as siblings, not inside the application region) its on-screen controls. */}
      <div className="lab-stage">
        <div
          className="lab-canvas"
          role="application"
          aria-roledescription="3D view"
          aria-label="Model of the Language Research Lab"
          aria-describedby="lab-canvas-help"
          tabIndex={0}
          data-help={helpShown}
          onFocus={(e) => {
            if (e.target !== e.currentTarget) return;
            if (e.currentTarget.matches(":focus-visible")) setHelpShown(true);
            // A sheet pulled up over the view would hide what now has focus: it goes back to its peek.
            const lab = useLab.getState();
            if (lab.layout === "sheet" && lab.panelOpen) lab.setPanelOpen(false);
          }}
          onBlur={(e) => {
            if (e.target === e.currentTarget) setHelpShown(false);
          }}
          onKeyDown={onCanvasKey}
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
          onPointerCancel={() => (swipe.current = null)}
          onPointerLeave={() => useHover.getState().hide()}
        >
          <Canvas
            flat
            frameloop="demand"
            dpr={[1, DPR_CAP[tier]]}
            // Keep R3F's default alpha: true. The contact shadows clear their render
            // targets with the renderer's clear alpha, and alpha: false makes that opaque black.
            gl={{ antialias: true, powerPreference: "high-performance" }}
            camera={{ fov: 42, near: 0.1, far: 120, position: [0, 4, 6] }}
            onPointerMissed={() => {
              // Walk: a click on nothing (the sky past the walls) can lock the pointer too.
              if (useLab.getState().viewMode === "walk") firstPerson.requestLock?.();
            }}
            onCreated={({ gl, camera }) => {
              // The main camera also sees moving things, which the baked shadows leave out.
              camera.layers.enable(MOVING_LAYER);
              const canvas = gl.domElement;
              const lost = (event: Event) => {
                event.preventDefault();
                if (alive.current) onFail("context-lost");
              };
              canvas.addEventListener("webglcontextlost", lost);
              canvasCleanup.current = () => canvas.removeEventListener("webglcontextlost", lost);
            }}
          >
            <color key={`bg-${dark}`} attach="background" args={[PAPER]} />
            <fog key={`fog-${dark}`} attach="fog" args={[PAPER, 15, 44]} />
            <MotionProvider tier={tier} ready={ready} onSlow={slow}>
              {/* XR is always there, so Enter VR can start a session without rebuilding the scene. */}
              <XR store={xrStore}>
                <Fragment key={dark ? "dark" : "light"}>
                  <Lights />
                  <Suspense fallback={null}>
                    <Building
                      current={index}
                      tier={tier}
                      reduceMotion={reduceMotion || !exhibitMotion}
                      visible={visible}
                      viewMode={viewMode}
                      onTitlesReady={() => setTitlesReady(true)}
                      onSelect={onChooseStation}
                    />
                    <InkLine visible={visible} reduceMotion={reduceMotion} />
                    <ShowcaseBoards />
                    <Shadows key={tier} tier={tier} />
                    {viewMode === "walk" && <FloorTargets onPoint={onFloorPoint} />}
                    {viewMode === "preview" && (
                      <>
                        <TeleportRings current={index} onChoose={onChooseStation} />
                        <Suspense fallback={null}>
                          <FloatingPanel index={index} onGo={onChooseStation} onContact={onContact} />
                        </Suspense>
                      </>
                    )}
                    <VRWorld index={index} onWalkInto={onWalkInto} onGo={onChooseStation} onContact={onContact} />
                    <ReadyGate ready={titlesReady} onReady={handleReady} />
                    {/* After the camera rig and the exhibits, so it judges each frame's final positions. */}
                    <ReadabilityPass />
                    <SyncResize />
                  </Suspense>
                  {/* The camera: the Tour's rig (Look turns it with the device), eye height for Walk and VR Preview, the headset in VR. */}
                  {(viewMode === "tour" || viewMode === "look") && (
                    <CameraRig
                      index={index}
                      reduceMotion={reduceMotion}
                      look={viewMode === "look"}
                    />
                  )}
                  {firstPersonMode && (
                    <FirstPersonRig
                      key={`rig-${firstPersonMode}`}
                      index={index}
                      mode={firstPersonMode}
                      reduceMotion={reduceMotion}
                      onWalkInto={onWalkInto}
                    />
                  )}
                  {/* After the rig, so it aims from where the camera is this frame. */}
                  {(viewMode === "preview" || (viewMode === "walk" && pointerLocked)) && (
                    <Gaze key={`gaze-${viewMode}`} dwellEnabled={viewMode === "preview"} />
                  )}
                  {isDev && <DevProbe tier={tier} station={stationId} />}
                </Fragment>
              </XR>
            </MotionProvider>
          </Canvas>
          <p id="lab-canvas-help" className="lab-canvas-help">
            {viewMode === "walk"
              ? "W A S D or the arrow keys walk, Shift walks faster, Page Up and Page Down look up and down. [ and ] or 1 to 8 go to a station. Press ? for all shortcuts."
              : viewMode === "preview"
                ? "The arrow keys look around; Enter or Space selects what the reticle is on. [ and ] or 1 to 8 go to a station. Press ? for all shortcuts."
                : "Left and right arrows, or [ and ], move between stations. 1 to 8 jump to one; Home and End go to the first and last. Press ? for all shortcuts."}
            <span aria-hidden="true"> Any key hides this.</span>
          </p>
          {isDev && hud && <DevHud />}
        </div>
        <ImmersiveOverlay
          onMotion={() => void motionOn()}
          onRecenter={recenter}
          onMotionOff={motionStop}
        />
      </div>

      <BayTooltip />
      <ShortcutsDialog ref={shortcuts} />
      <ComfortDialog ref={comfort} />
      <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </p>
    </div>
  );
}
