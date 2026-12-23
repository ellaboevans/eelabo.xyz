import type { Page } from "@playwright/test";

/**
 * Measurements taken in the page, shared by the target-size and focus specs.
 * Everything here runs in the browser, so each is plain DOM code in one function.
 */

export interface Target {
  name: string;
  tag: string;
  width: number;
  height: number;
  /** A link or button in the middle of a sentence: WCAG 2.5.8's "inline" exception. */
  inline: boolean;
  where: string;
}

/**
 * Every pointer target a visitor can currently reach: links, buttons and form
 * controls that are rendered, enabled and not inert. A checkbox or radio is
 * measured together with its label, which activates it too.
 */
export function measureTargets(page: Page, scope = "body"): Promise<Target[]> {
  return page.evaluate((scopeSelector) => {
    const root = document.querySelector(scopeSelector) ?? document.body;
    const out: Target[] = [];
    const seen = new Set<Element>();
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return false;
      const style = getComputedStyle(el);
      if (style.visibility === "hidden" || style.display === "none" || style.pointerEvents === "none") return false;
      if (el.closest("[inert], [aria-hidden='true'], [hidden]")) return false;
      // Visually hidden (the skip link until focused, sr-only text).
      if (r.width <= 1 || r.height <= 1) return false;
      return true;
    };
    // A modal dialog makes everything outside it unreachable.
    const modal = Array.from(document.querySelectorAll("dialog"))
      .filter((d) => d.open && d.matches(":modal"))
      .pop();
    const union = (a: DOMRect, b: DOMRect) => {
      const left = Math.min(a.left, b.left);
      const top = Math.min(a.top, b.top);
      return new DOMRect(left, top, Math.max(a.right, b.right) - left, Math.max(a.bottom, b.bottom) - top);
    };
    const inSentence = (el: Element) => {
      if (getComputedStyle(el).display !== "inline") return false;
      const parent = el.parentElement;
      if (!parent) return false;
      // Other words beside it in the same block of text.
      return Array.from(parent.childNodes).some((n) => n !== el && n.nodeType === Node.TEXT_NODE && (n.textContent ?? "").trim().length > 1);
    };
    for (const el of Array.from(root.querySelectorAll("a[href], button, input, select, textarea, summary, [role='button'], [role='slider']"))) {
      if (seen.has(el) || !visible(el)) continue;
      if (modal && !modal.contains(el)) continue;
      if ((el as HTMLButtonElement).disabled) continue;
      seen.add(el);
      let rect = el.getBoundingClientRect();
      if (el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio")) {
        for (const label of Array.from(el.labels ?? [])) rect = union(rect, label.getBoundingClientRect());
      }
      const name = (el.getAttribute("aria-label") || (el as HTMLInputElement).labels?.[0]?.textContent || el.textContent || (el as HTMLInputElement).placeholder || el.id || "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 48);
      const region = el.closest(
        "header.lab-topbar, .lab-rail-area, .lab-side-panel, .lab-sheet, .lab-immersive, dialog.lab-shortcuts, section[id], body > header, body > footer, footer, header, nav",
      );
      out.push({
        name,
        tag: el.tagName.toLowerCase() + (el instanceof HTMLInputElement ? `[${el.type}]` : ""),
        width: Math.round(rect.width * 10) / 10,
        height: Math.round(rect.height * 10) / 10,
        inline: inSentence(el),
        where: region ? (region.id ? `#${region.id}` : region.className ? `.${String(region.className).split(" ")[0]}` : region.tagName.toLowerCase()) : "page",
      });
    }
    return out;
  }, scope);
}

export interface FocusCheck {
  name: string;
  tag: string;
  /** A focus indicator is drawn: an outline, a ring (box-shadow), or the 3D view's inset ring. */
  indicator: string | null;
  /** The share of the focused element's box that is on screen and not covered by something else (0 to 1). */
  uncovered: number;
  coveredBy: string | null;
  inViewport: boolean;
  /** It is bigger than the area it scrolls in (a long table on a small phone), so it can never be all on screen at once. */
  oversize: boolean;
  /** This element has had focus before in this walk: the tab order has come round. */
  revisit: boolean;
  /** Where it is, for telling tab stops apart in the evidence. */
  where: string;
}

/** Starts a new tab walk: forgets which elements have had focus. */
export const resetWalk = (page: Page) => page.evaluate(() => void ((window as unknown as { __walked?: WeakSet<Element> }).__walked = new WeakSet()));

/** Describes the element that has focus now: is its indicator drawn, and is it hidden behind anything? */
export function checkFocus(page: Page): Promise<FocusCheck | null> {
  return page.evaluate(async () => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return null;

    // The site scrolls smoothly, and sheets slide: wait until the element has come into view and
    // stopped moving. (Timed, not per frame: a busy 3D view can leave few frames to wait on.)
    const onScreen = (r: DOMRect) => r.top >= -0.5 && r.left >= -0.5 && r.bottom <= window.innerHeight + 0.5 && r.right <= window.innerWidth + 0.5;
    const started = performance.now();
    let last = el.getBoundingClientRect();
    let still = 0;
    // Up to six seconds: a smooth scroll from the bottom of a long page to its top takes a while on a busy machine.
    while (performance.now() - started < 6000) {
      await new Promise((resolve) => setTimeout(resolve, 50));
      const now = el.getBoundingClientRect();
      still = Math.abs(now.top - last.top) < 0.5 && Math.abs(now.left - last.left) < 0.5 ? still + 1 : 0;
      last = now;
      // Still for two samples: done if it is in view. If it isn't yet, a scroll may be about to start: give it a second.
      if (still >= 2 && (onScreen(now) || performance.now() - started > 1500)) break;
    }

    const style = getComputedStyle(el);
    let indicator: string | null = null;
    if (style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0) indicator = `outline ${style.outlineWidth} ${style.outlineStyle}`;
    else if (style.boxShadow !== "none") indicator = "ring (box-shadow)";
    else {
      const after = getComputedStyle(el, "::after");
      if (after.content !== "none" && after.boxShadow !== "none") indicator = "inset ring (::after)";
    }

    const r = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const inViewport = r.bottom > 0 && r.right > 0 && r.top < vh && r.left < vw;
    // Which points of the element are on screen with this element (or its content) on top?
    // For most things, a grid across the box. The 3D view draws its focus ring just inside its
    // edges and has its own buttons lying over its middle, so for it the points run along the ring:
    // what matters is that the ring can be seen all the way round.
    const points: [number, number][] = [];
    if (indicator?.startsWith("inset ring")) {
      const inset = 3;
      for (let i = 0; i < 10; i++) {
        const t = (i + 0.5) / 10;
        points.push([r.left + t * r.width, r.top + inset], [r.left + t * r.width, r.bottom - inset], [r.left + inset, r.top + t * r.height], [r.right - inset, r.top + t * r.height]);
      }
    } else {
      for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) points.push([r.left + ((i + 0.5) / 5) * r.width, r.top + ((j + 0.5) / 3) * r.height]);
    }
    const total = points.length;
    let hit = 0;
    let coveredBy: string | null = null;
    const sample = () => {
      hit = 0;
      coveredBy = null;
      for (const [x, y] of points) {
        if (x < 0 || y < 0 || x >= vw || y >= vh) continue;
        const top = document.elementFromPoint(x, y);
        if (top && (top === el || el.contains(top) || top.contains(el))) hit++;
        else if (top && !coveredBy) coveredBy = top.tagName.toLowerCase() + (top.className && typeof top.className === "string" ? `.${top.className.split(" ")[0]}` : "");
      }
    };
    sample();
    // Something over it may be on its way out (the sheet slides back to its peek when the view takes focus): look again once it has had time to.
    if (hit < total) {
      await new Promise((resolve) => setTimeout(resolve, 500));
      sample();
    }

    const name = (el.getAttribute("aria-label") || el.textContent || el.id || "").replace(/\s+/g, " ").trim().slice(0, 48);
    const w = window as unknown as { __walked?: WeakSet<Element> };
    w.__walked ??= new WeakSet();
    const revisit = w.__walked.has(el);
    w.__walked.add(el);
    const region = el.closest(
      "header.lab-topbar, .lab-rail-area, .lab-side-panel, .lab-sheet-header, .lab-sheet-body, .lab-canvas, .lab-immersive, dialog.lab-shortcuts, section[id], footer, header, nav",
    );
    return {
      name,
      tag: el.tagName.toLowerCase() + (el.getAttribute("role") ? `[role=${el.getAttribute("role")}]` : ""),
      indicator,
      uncovered: hit / total,
      coveredBy,
      inViewport,
      oversize: (() => {
        let box: Element | null = el.parentElement;
        while (box && !(/(auto|scroll)/.test(getComputedStyle(box).overflowY) && box.scrollHeight > box.clientHeight)) box = box.parentElement;
        const room = box ? Math.min(box.clientHeight, vh) : vh;
        return r.height > room * 0.85;
      })(),
      revisit,
      where: region ? (region.id ? `#${region.id}` : region.className ? `.${String(region.className).split(" ")[0]}` : region.tagName.toLowerCase()) : "page",
    };
  });
}
