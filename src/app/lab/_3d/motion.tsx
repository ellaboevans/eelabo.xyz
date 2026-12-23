"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { PerformanceMonitor } from "@react-three/drei";
import { PROBE } from "../_lib/probe";

/**
 * The canvas uses frameloop="demand": it draws only when something asks. Anything
 * that animates (the camera, the ink line, a performance reading) calls
 * `begin(key)` and `end(key)` around its motion. While any motion is running,
 * the canvas draws every frame; when the last one ends, it goes quiet.
 *
 * Frame rate is only meaningful while the canvas draws every frame, so the
 * PerformanceMonitor is mounted only then, fresh for each burst of motion.
 * Mounted across an idle pause it would count the pause as a very slow frame.
 */

interface Motion {
  begin: (key: string) => void;
  end: (key: string) => void;
}

const MotionContext = createContext<Motion | null>(null);

/** Every motion that has run since the 3D view opened, by key: for the dev probe and tests. */
export const motionLog: string[] = [];

export function useMotion(): Motion {
  const motion = useContext(MotionContext);
  if (!motion) throw new Error("useMotion must be used inside <MotionProvider>");
  return motion;
}

/** Draws the next frame for as long as it is mounted. */
function Ticker() {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => invalidate(), [invalidate]);
  useFrame(() => invalidate());
  return null;
}

/** One reading: the frame rate averaged over 12 windows of 250 ms, so 3 s of continuous drawing. */
const WINDOW_MS = 250;
const WINDOWS = 12;
/** Below this, for every window of the reading, the tier drops. */
export const MIN_FPS = 40;
/**
 * A reading never holds the canvas awake longer than this. At 40 fps its 12
 * windows take about 3.1 s, so a reading that hasn't finished by then means the
 * frame rate is far below 40: that counts as slow too.
 */
const MAX_READING_MS = 8000;

export function MotionProvider({
  children,
  tier,
  ready,
  onSlow,
}: {
  children: ReactNode;
  /** The current tier. A new one starts a new reading. */
  tier: string;
  /** True once the first frame is on screen. Readings never time the loading. */
  ready: boolean;
  /** Called when a full reading stays under MIN_FPS. */
  onSlow: () => void;
}) {
  const [active, setActive] = useState<ReadonlySet<string>>(() => new Set());
  const [burst, setBurst] = useState(0);
  const running = active.size > 0;

  const begin = useCallback((key: string) => {
    if (PROBE) motionLog.push(key);
    setActive((prev) => (prev.has(key) ? prev : new Set(prev).add(key)));
  }, []);
  const end = useCallback((key: string) => {
    setActive((prev) => {
      if (!prev.has(key)) return prev;
      const next = new Set(prev);
      next.delete(key);
      return next;
    });
  }, []);

  // A fresh monitor for each burst, so no reading spans an idle pause.
  // When the last motion ends, draw one more frame: everything has settled by
  // then, so anything decided a frame late (label sizes, letter flips) is shown right.
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    if (running) setBurst((b) => b + 1);
    else invalidate();
  }, [running, invalidate]);

  // Take a deliberate 3 s reading when the scene starts and after each tier change,
  // so the tier settles even if nothing else is moving.
  const readingTimeout = useRef<ReturnType<typeof setTimeout>>(undefined);
  const onSlowRef = useRef(onSlow);
  onSlowRef.current = onSlow;
  useEffect(() => {
    if (!ready) return;
    begin("reading");
    readingTimeout.current = setTimeout(() => {
      end("reading");
      onSlowRef.current();
    }, MAX_READING_MS);
    return () => clearTimeout(readingTimeout.current);
  }, [tier, ready, begin, end]);

  // drei calls `bounds` exactly when a reading completes, which is when the
  // deliberate reading can stop holding the canvas awake.
  const bounds = useCallback((): [number, number] => {
    clearTimeout(readingTimeout.current);
    end("reading");
    return [MIN_FPS, Infinity];
  }, [end]);

  const motion = useMemo(() => ({ begin, end }), [begin, end]);

  return (
    <MotionContext.Provider value={motion}>
      {children}
      {running && ready && (
        <>
          <Ticker />
          <PerformanceMonitor
            key={`${tier}-${burst}`}
            ms={WINDOW_MS}
            iterations={WINDOWS}
            // drei declines when more than iterations × threshold windows are slow:
            // 0.95 × 12 = 11.4, so all 12 must be.
            threshold={0.95}
            bounds={bounds}
            onDecline={onSlow}
          />
        </>
      )}
    </MotionContext.Provider>
  );
}
