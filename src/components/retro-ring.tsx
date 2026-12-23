"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { getImageProps } from "next/image";
import { retroSlides, RETRO_YEAR, type RetroSlide } from "@/lib/constants/retro";

/*
 * The year's slides drift around a loose, tilted loop. Hover or focus slows them to a stop,
 * dragging turns them, and opening one grows it out of its card into a full view with
 * previous and next. Closing shrinks it back into the card it came from.
 */

const N = retroSlides.length;
const STEP = (Math.PI * 2) / N;
const FRONT = Math.PI / 2; // the angle that sits at the bottom of the loop, nearest the viewer
const LAP_SECONDS = 75;
const EASE = "cubic-bezier(0.2, 0, 0, 1)";

const ICONS = {
  close: "M18 6 6 18M6 6l12 12",
  prev: "M19 12H5m6-6-6 6 6 6",
  next: "M5 12h14m-6-6 6 6-6 6",
};

function Glyph({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

const FOCUSABLE = 'button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';

function imageProps(slide: RetroSlide, sizes: string) {
  const { props } = getImageProps({ src: slide.src, alt: "", width: 1080, height: 1350, sizes });
  return { src: props.src, srcSet: props.srcSet, sizes: props.sizes };
}

const CARD_SIZES = "(max-width: 640px) 120px, 160px";
const VIEW_SIZES = "(max-width: 640px) 92vw, 600px";

/** The shortest signed turn from a to b. */
function turn(a: number, b: number) {
  return Math.atan2(Math.sin(b - a), Math.cos(b - a));
}

function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export default function RetroRing() {
  const stageRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<(HTMLLIElement | null)[]>([]);
  const buttonRefs = useRef<(HTMLButtonElement | null)[]>([]);

  // Motion state lives in a ref: the loop writes styles straight to the cards, no re-renders.
  const motion = useRef({
    base: FRONT, // card 0 starts at the front
    vel: 0,
    target: null as number | null,
    hovering: false,
    visible: true,
    dragging: false,
    dragStartX: 0,
    dragStartBase: 0,
    lastX: 0,
    lastT: 0,
    dragVel: 0,
    moved: false,
    geom: { rx: 320, ry: 52, card: 150 },
    t: 0,
  });

  const [open, setOpen] = useState<number | null>(null);
  const [origin, setOrigin] = useState<DOMRect | null>(null);
  const openRef = useRef<number | null>(null);
  openRef.current = open;
  const refocus = useRef<number | null>(null);

  // Hand focus back to the card once it's visible again.
  useEffect(() => {
    if (open !== null || refocus.current === null) return;
    buttonRefs.current[refocus.current]?.focus({ preventScroll: true });
    refocus.current = null;
  }, [open]);

  // Size the loop to the stage.
  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const measure = () => {
      const w = stage.clientWidth;
      const card = Math.round(Math.min(150, Math.max(96, w * 0.17)));
      const rx = Math.max(110, Math.min(330, w / 2 - card * 0.42 - 6));
      const ry = Math.round(card * 0.34);
      motion.current.geom = { rx, ry, card };
      // The loop is lopsided: back cards are small and high, front ones big and low.
      const h = card * 1.25;
      const above = ry * 1.32 + (h * 0.6) / 2 + 10;
      const below = ry * 1.32 + (h * 1.06) / 2 + 18;
      stage.style.setProperty("--retro-card", `${card}px`);
      stage.style.setProperty("--retro-cy", `${Math.round(above)}px`);
      stage.style.height = `${Math.round(above + below)}px`;
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(stage);
    return () => ro.disconnect();
  }, []);

  // Pause the loop while the stage is off screen.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const io = new IntersectionObserver(([entry]) => {
      motion.current.visible = entry.isIntersecting;
    });
    io.observe(stage);
    return () => io.disconnect();
  }, []);

  // The loop.
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const reduce = prefersReducedMotion();
    const m = motion.current;

    const place = () => {
      const { rx, ry } = m.geom;
      for (let i = 0; i < N; i++) {
        const el = cardRefs.current[i];
        if (!el) continue;
        const a = m.base + i * STEP;
        const depth = (Math.sin(a) + 1) / 2; // 0 at the back, 1 at the front
        // Not quite a circle: the loop is tilted, and each card bobs a little on its own.
        const bob = reduce ? 0 : Math.sin(m.t * 0.8 + i * 1.7) * ry * 0.09;
        const x = Math.cos(a) * rx;
        const y = Math.sin(a) * ry + Math.cos(a) * ry * 0.22 + bob;
        const s = 0.6 + depth * 0.46;
        el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${s.toFixed(3)})`;
        el.style.zIndex = String(Math.round(depth * 100));
        el.style.setProperty("--depth", depth.toFixed(3));
      }
    };

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      m.t += dt;
      const busy = openRef.current !== null;

      if (m.dragging) {
        // Base is set by the pointer.
      } else if (m.target !== null) {
        const d = turn(m.base, m.target);
        m.base += d * (1 - Math.exp(-dt * 7));
        m.vel = 0;
        if (Math.abs(d) < 0.0005 && !busy) m.target = null;
      } else {
        const cruise = (Math.PI * 2) / LAP_SECONDS;
        const want = reduce || m.hovering || busy || !m.visible ? 0 : cruise;
        m.vel += (want - m.vel) * (1 - Math.exp(-dt * 2.5));
        m.base += m.vel * dt;
      }
      place();
      raf = requestAnimationFrame(frame);
    };
    place();
    stageRef.current?.setAttribute("data-ready", "");
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  // Dragging turns the loop; a flick keeps it spinning for a moment.
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const m = motion.current;
    m.dragging = true;
    m.moved = false;
    m.target = null;
    m.dragStartX = m.lastX = e.clientX;
    m.dragStartBase = m.base;
    m.lastT = performance.now();
    m.dragVel = 0;

    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - m.dragStartX;
      if (Math.abs(dx) > 6) m.moved = true;
      m.base = m.dragStartBase - dx / m.geom.rx;
      const now = performance.now();
      const dt = (now - m.lastT) / 1000;
      if (dt > 0) m.dragVel = m.dragVel * 0.6 + (-(ev.clientX - m.lastX) / m.geom.rx / dt) * 0.4;
      m.lastX = ev.clientX;
      m.lastT = now;
    };
    const up = () => {
      m.dragging = false;
      m.vel = Math.max(-6, Math.min(6, m.dragVel));
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  // A drag that ends over a card isn't a click.
  const onClickCapture = (e: React.MouseEvent) => {
    if (motion.current.moved) {
      e.preventDefault();
      e.stopPropagation();
      motion.current.moved = false;
    }
  };

  const bringToFront = useCallback((i: number) => {
    motion.current.target = FRONT - i * STEP;
  }, []);

  const openSlide = (i: number) => {
    const card = cardRefs.current[i]?.querySelector(".retro-card");
    setOrigin(card ? card.getBoundingClientRect() : null);
    bringToFront(i);
    setOpen(i);
  };

  const show = useCallback(
    (i: number) => {
      const next = ((i % N) + N) % N;
      bringToFront(next);
      setOpen(next);
    },
    [bringToFront],
  );

  const close = useCallback(() => {
    const i = openRef.current;
    if (i === null) return;
    setOpen(null);
    setOrigin(null);
    motion.current.target = null;
    refocus.current = i;
  }, []);

  const cardRect = useCallback((i: number) => {
    const card = cardRefs.current[i]?.querySelector(".retro-card");
    return card ? card.getBoundingClientRect() : null;
  }, []);

  return (
    <>
      <div
        ref={stageRef}
        className="retro-stage"
        onPointerEnter={(e) => {
          if (e.pointerType === "mouse") motion.current.hovering = true;
        }}
        onPointerLeave={() => (motion.current.hovering = false)}
        onPointerDown={onPointerDown}
        onClickCapture={onClickCapture}
      >
        <ul className="retro-ring" aria-label={`${RETRO_YEAR} in review, ${N} slides`}>
          {retroSlides.map((slide, i) => (
            <li
              key={slide.src}
              ref={(el) => {
                cardRefs.current[i] = el;
              }}
              className="retro-item"
              data-open={open === i ? "" : undefined}
            >
              <button
                ref={(el) => {
                  buttonRefs.current[i] = el;
                }}
                type="button"
                className="retro-card"
                aria-label={`Open slide ${i + 1} of ${N}: ${slide.title}`}
                aria-haspopup="dialog"
                onClick={() => openSlide(i)}
                onFocus={(e) => {
                  if (e.currentTarget.matches(":focus-visible")) {
                    motion.current.hovering = true;
                    bringToFront(i);
                  }
                }}
                onBlur={() => (motion.current.hovering = false)}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img {...imageProps(slide, CARD_SIZES)} alt="" draggable={false} loading="lazy" decoding="async" />
              </button>
            </li>
          ))}
        </ul>
      </div>

      {open !== null && (
        <RetroViewer
          index={open}
          origin={origin}
          onShow={show}
          onClose={close}
          cardRect={cardRect}
        />
      )}
    </>
  );
}

interface ViewerProps {
  index: number;
  origin: DOMRect | null;
  onShow: (i: number) => void;
  onClose: () => void;
  cardRect: (i: number) => DOMRect | null;
}

/** Maps the figure's box onto a card's box: a translate and a uniform scale. */
function flip(from: DOMRect, to: DOMRect) {
  const s = from.width / to.width;
  const dx = from.left + from.width / 2 - (to.left + to.width / 2);
  const dy = from.top + from.height / 2 - (to.top + to.height / 2);
  return `translate(${dx}px, ${dy}px) scale(${s})`;
}

function RetroViewer({ index, origin, onShow, onClose, cardRect }: ViewerProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const figureRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(index); // the slide on screen
  const [dir, setDir] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const opened = useRef(index).current;
  const prevIndex = useRef(index);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const reduce = prefersReducedMotion();

  // Grow out of the card.
  useLayoutEffect(() => {
    const fig = figureRef.current;
    const back = backdropRef.current;
    if (!fig || !back) return;
    if (reduce || !origin) {
      fig.animate([{ opacity: 0 }, { opacity: 1 }], { duration: reduce ? 1 : 180 });
      back.animate([{ opacity: 0 }, { opacity: 1 }], { duration: reduce ? 1 : 180 });
      return;
    }
    const to = fig.getBoundingClientRect();
    fig.animate([{ transform: flip(origin, to), borderRadius: "14px" }, { transform: "none" }], {
      duration: 460,
      easing: EASE,
    });
    back.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: "ease-out" });
    // Only on open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Moving between slides: the old one slides out, the new one in.
  useEffect(() => {
    if (index === prevIndex.current) return;
    const forward = (index - prevIndex.current + N) % N <= N / 2;
    prevIndex.current = index;
    setDir(forward ? 1 : -1);
    setShown(index);
  }, [index]);

  const requestClose = useCallback(async () => {
    if (leaving) return;
    setLeaving(true);
    const fig = figureRef.current;
    const back = backdropRef.current;
    const to = cardRect(index);
    if (fig && back && !reduce) {
      const from = fig.getBoundingClientRect();
      const anims = [
        to
          ? fig.animate([{ transform: "none" }, { transform: flip(to, from), borderRadius: "14px" }], {
              duration: 380,
              easing: EASE,
              fill: "forwards",
            })
          : fig.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: "forwards" }),
        back.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, easing: "ease-in", fill: "forwards" }),
      ];
      await Promise.all(anims.map((a) => a.finished.catch(() => undefined)));
    }
    onClose();
  }, [leaving, cardRect, index, reduce, onClose]);

  // Lock scroll, keep focus inside, and handle the keys.
  useEffect(() => {
    const { overflow, paddingRight } = document.body.style;
    const scrollbar = window.innerWidth - document.documentElement.clientWidth;
    document.body.style.overflow = "hidden";
    if (scrollbar > 0) document.body.style.paddingRight = `${scrollbar}px`;
    closeRef.current?.focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = overflow;
      document.body.style.paddingRight = paddingRight;
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        requestClose();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        onShow(index + 1);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        onShow(index - 1);
      } else if (e.key === "Tab" && rootRef.current) {
        const items = Array.from(rootRef.current.querySelectorAll<HTMLElement>(FOCUSABLE));
        if (!items.length) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey && (document.activeElement === first || !rootRef.current.contains(document.activeElement))) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, onShow, requestClose]);

  const slide = retroSlides[shown];
  const neighbours = [retroSlides[(shown + 1) % N], retroSlides[(shown - 1 + N) % N]];

  return createPortal(
    <div
      ref={rootRef}
      className="retro-viewer"
      role="dialog"
      aria-modal="true"
      aria-label={`${RETRO_YEAR} in review`}
      data-leaving={leaving ? "" : undefined}
    >
      <div ref={backdropRef} className="retro-backdrop" aria-hidden="true" onClick={requestClose} />

      <button ref={closeRef} type="button" className="retro-close" onClick={requestClose} aria-label="Close">
        <Glyph d={ICONS.close} />
      </button>

      <div className="retro-body">
        <div
          ref={figureRef}
          className="retro-figure"
          onPointerDown={(e) => (swipe.current = { x: e.clientX, y: e.clientY })}
          onPointerUp={(e) => {
            const s = swipe.current;
            swipe.current = null;
            if (!s) return;
            const dx = e.clientX - s.x;
            if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(e.clientY - s.y)) onShow(index + (dx < 0 ? 1 : -1));
          }}
        >
          {/* The card's small image sits underneath, so the slide never flashes empty while the big one loads. */}
          {shown === opened && !loaded && (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="retro-figure-low" {...imageProps(slide, CARD_SIZES)} alt="" aria-hidden="true" draggable={false} />
          )}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            key={slide.src}
            className="retro-figure-img"
            data-dir={reduce ? 0 : dir}
            {...imageProps(slide, VIEW_SIZES)}
            alt={slide.alt}
            draggable={false}
            onLoad={() => setLoaded(true)}
          />
        </div>

        <div className="retro-controls">
          <button type="button" className="retro-nav" onClick={() => onShow(index - 1)} aria-label="Previous slide">
            <Glyph d={ICONS.prev} />
          </button>
          <p className="retro-caption" aria-live="polite" aria-atomic="true">
            <span className="retro-count">
              {shown + 1} / {N}
            </span>
            <span>{slide.title}</span>
          </p>
          <button type="button" className="retro-nav" onClick={() => onShow(index + 1)} aria-label="Next slide">
            <Glyph d={ICONS.next} />
          </button>
        </div>
      </div>

      {/* Fetch the slides either side, so moving on is instant. */}
      <div hidden>
        {neighbours.map((n) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={n.src} {...imageProps(n, VIEW_SIZES)} alt="" />
        ))}
      </div>
    </div>,
    document.body,
  );
}
