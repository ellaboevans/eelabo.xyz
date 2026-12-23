/**
 * Decides whether a visitor starts in the classic lab or the 3D lab, and which
 * quality tier the 3D lab starts at. No three.js here: this runs on every visit,
 * including the ones that never load 3D.
 *
 * The decision functions (`chooseView`, `startingTier`, `classifyGpu`) are pure,
 * so they can be checked without a browser. `detectCapability` reads the browser.
 */

export type View = "3d" | "classic";
export type Tier = "high" | "medium" | "low";
export type DeviceClass = "phone" | "tablet" | "desktop";
export type GpuClass = "discrete" | "integrated" | "software" | "unknown";

/**
 * Why a visitor starts in the classic lab. `no-webgl2` and `phone` rule 3D out
 * (see HARD_REASONS); the others only mean it doesn't start there.
 */
export type ClassicReason = "no-webgl2" | "phone" | "reduced-motion" | "save-data" | "low-memory";

/**
 * Reasons there is no way into 3D at all. Phones always get the classic lab: a
 * phone screen is too small for the 3D lab to do its job well, and the classic
 * page carries everything it does.
 */
export const HARD_REASONS: readonly ClassicReason[] = ["no-webgl2", "phone"];
export type SoftReason = Exclude<ClassicReason, "no-webgl2" | "phone">;

export interface Signals {
  webgl2: boolean;
  reducedMotion: boolean;
  saveData: boolean;
  /** `navigator.deviceMemory` in GB (Chrome rounds and caps it at 8), or null where browsers don't say. */
  deviceMemory: number | null;
  device: DeviceClass;
  gpu: GpuClass;
  /** The WebGL renderer string the GPU class came from, for the dev HUD. */
  renderer: string | null;
}

export interface Capability extends Signals {
  /** The view to start in when the visitor hasn't chosen one. */
  view: View;
  reasons: ClassicReason[];
  /** False without WebGL2 and on phones: the visitor can still choose 3D for the other reasons. */
  canRun3D: boolean;
  tier: Tier;
}

/** Device pixel ratio cap for each tier. */
export const DPR_CAP: Record<Tier, number> = { high: 2, medium: 1.5, low: 1.25 };

export const lowerTier = (tier: Tier): Tier => (tier === "high" ? "medium" : "low");

export function chooseView(s: Pick<Signals, "webgl2" | "reducedMotion" | "saveData" | "deviceMemory"> & Partial<Pick<Signals, "device">>): {
  view: View;
  reasons: ClassicReason[];
} {
  const reasons: ClassicReason[] = [];
  if (!s.webgl2) reasons.push("no-webgl2");
  if (s.device === "phone") reasons.push("phone");
  if (s.reducedMotion) reasons.push("reduced-motion");
  if (s.saveData) reasons.push("save-data");
  if (s.deviceMemory !== null && s.deviceMemory <= 2) reasons.push("low-memory");
  return { view: reasons.length ? "classic" : "3d", reasons };
}

/**
 * The starting tier. The PerformanceMonitor can still drop it once the scene runs.
 *
 * | Device           | GPU                    | Memory          | Tier   |
 * | ---------------- | ---------------------- | --------------- | ------ |
 * | phone            | any                    | any             | low    |
 * | tablet           | any                    | any             | medium |
 * | desktop / laptop | software renderer      | any             | low    |
 * | desktop / laptop | integrated             | any             | medium |
 * | desktop / laptop | discrete               | 8 GB+ or unknown| high   |
 * | desktop / laptop | discrete               | under 8 GB      | medium |
 * | desktop / laptop | unknown (masked)       | 8 GB+           | high   |
 * | desktop / laptop | unknown (masked)       | under 8 or unknown | medium |
 */
export function startingTier(s: Pick<Signals, "device" | "gpu" | "deviceMemory">): Tier {
  if (s.device === "phone") return "low";
  if (s.device === "tablet") return "medium";
  const bigMemory = s.deviceMemory !== null && s.deviceMemory >= 8;
  switch (s.gpu) {
    case "software":
      return "low";
    case "integrated":
      return "medium";
    case "discrete":
      return s.deviceMemory === null || bigMemory ? "high" : "medium";
    default:
      return bigMemory ? "high" : "medium";
  }
}

const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render/i;
// Checked before INTEGRATED: "AMD Radeon RX 6800" is discrete, "AMD Radeon(TM) Graphics" is not.
const DISCRETE =
  /nvidia|geforce|quadro|tesla|\brtx\b|\bgtx\b|radeon\s*(\(tm\)\s*)?(rx|pro|r[579]\b|vii|hd\s*\d)|firepro|intel(\(r\))?\s*arc|\barc\s*a\d/i;
const INTEGRATED = /intel|iris|uhd|apple|mali|adreno|powervr|videocore|immortalis|xclipse|radeon(\(tm\))?\s*(graphics|vega)/i;

/** Sorts a WebGL renderer string into a GPU class. Apple Silicon counts as integrated. */
export function classifyGpu(renderer: string | null): GpuClass {
  if (!renderer) return "unknown";
  if (SOFTWARE.test(renderer)) return "software";
  if (DISCRETE.test(renderer)) return "discrete";
  if (INTEGRATED.test(renderer)) return "integrated";
  return "unknown";
}

/** Opens a throwaway WebGL2 context to see whether it exists and which GPU is behind it. */
function probeWebGL2(): { ok: boolean; renderer: string | null } {
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2");
    if (!gl) return { ok: false, renderer: null };
    let renderer: string | null = String(gl.getParameter(gl.RENDERER) ?? "") || null;
    // Chrome and Safari mask RENDERER; the debug extension has the real name. Firefox needs no extension.
    if (!renderer || /^webkit webgl$/i.test(renderer)) {
      const info = gl.getExtension("WEBGL_debug_renderer_info");
      if (info) renderer = String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL) ?? "") || renderer;
    }
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return { ok: true, renderer };
  } catch {
    return { ok: false, renderer: null };
  }
}

function readDevice(): DeviceClass {
  const nav = navigator as Navigator & { userAgentData?: { mobile?: boolean } };
  const ua = nav.userAgent;
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  const shortSide = Math.min(window.screen.width, window.screen.height);
  // iPadOS reports itself as a Mac; touch points give it away.
  const iPad = /iPad/.test(ua) || (nav.platform === "MacIntel" && nav.maxTouchPoints > 1);
  // Checked first: an iPad asking for the mobile site still says "Mobile" in its user agent.
  if (iPad) return "tablet";
  if (nav.userAgentData?.mobile || /iPhone|iPod|Android.+Mobile|Mobi/i.test(ua) || (coarse && shortSide < 600)) {
    return "phone";
  }
  if (/Android|Tablet/i.test(ua) || coarse) return "tablet";
  return "desktop";
}

export function readSignals(): Signals {
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  const probe = probeWebGL2();
  return {
    webgl2: probe.ok,
    reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    saveData: nav.connection?.saveData === true,
    deviceMemory: typeof nav.deviceMemory === "number" ? nav.deviceMemory : null,
    device: readDevice(),
    gpu: classifyGpu(probe.renderer),
    renderer: probe.renderer,
  };
}

export function decide(signals: Signals): Capability {
  const { view, reasons } = chooseView(signals);
  return { ...signals, view, reasons, canRun3D: !reasons.some((r) => HARD_REASONS.includes(r)), tier: startingTier(signals) };
}

let cached: Capability | null = null;

/** Reads the browser once per page load. Call it after mount, never during server rendering. */
export function detectCapability(): Capability {
  if (!cached) cached = decide(readSignals());
  return cached;
}
