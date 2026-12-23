"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import Link from "next/link";
import { Icon } from "@iconify/react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { Project } from "@/lib/constants/data";

interface ProjectDialogProps {
  project: Project | null;
  onClose: () => void;
  /**
   * Where to render it. Defaults to <body>; inside an open modal <dialog> (the 3D lab)
   * pass that dialog, or the page under it is inert and the project can't be reached.
   */
  container?: Element | null;
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';

export default function ProjectDialog({ project, onClose, container }: ProjectDialogProps) {
  const [mounted, setMounted] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const reduceMotion = useReducedMotion();

  useEffect(() => setMounted(true), []);

  // While open: lock page scroll, move focus into the dialog, keep Tab inside it,
  // close on Escape, and hand focus back to the button that opened it.
  useEffect(() => {
    if (!project) return;
    const opener = document.activeElement as HTMLElement | null;
    const { overflow, paddingRight } = document.body.style;
    const scrollbar = window.innerWidth - document.documentElement.clientWidth;
    document.body.style.overflow = "hidden";
    if (scrollbar > 0) document.body.style.paddingRight = `${scrollbar}px`;
    closeRef.current?.focus({ preventScroll: true });

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key !== "Tab" || !panelRef.current) return;
      const items = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || !panelRef.current.contains(document.activeElement))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = overflow;
      document.body.style.paddingRight = paddingRight;
      window.removeEventListener("keydown", handleKeyDown);
      opener?.focus?.({ preventScroll: true });
    };
  }, [project, onClose]);

  if (!mounted) return null;

  // Rendered into <body> so no transformed or clipped ancestor can trap it.
  return createPortal(
    <AnimatePresence>
      {project && (
        <motion.div
          key="project-dialog"
          className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-0 sm:p-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduceMotion ? 0 : 0.18 }}
        >
          {/* Backdrop */}
          <div
            aria-hidden="true"
            onClick={onClose}
            className="absolute inset-0 bg-black/60 backdrop-blur-[3px]"
          />

          {/* Panel */}
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="project-dialog-title"
            initial={reduceMotion ? false : { opacity: 0, y: 16, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.98 }}
            transition={{ duration: reduceMotion ? 0 : 0.24, ease: [0.2, 0, 0, 1] }}
            className="relative w-full sm:max-w-2xl max-h-[92dvh] sm:max-h-[88dvh] flex flex-col rounded-t-2xl sm:rounded-2xl border border-stone-200 bg-white shadow-[0_24px_64px_-16px_rgba(0,0,0,0.45)] overflow-hidden"
          >
            {/* Close Button */}
            <button
              ref={closeRef}
              type="button"
              onClick={onClose}
              className="absolute top-3 right-3 z-20 p-2 rounded-full bg-black/75 hover:bg-black text-white transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white focus-visible:ring-2 focus-visible:ring-black"
              aria-label="Close project details"
            >
              <Icon icon="ph:x-bold" className="w-4 h-4" aria-hidden="true" />
            </button>

            {/* Scrollable Content Container */}
            <div className="overflow-y-auto overscroll-contain">
              {/* Media Banner */}
              {project.image && (
                <div className="relative aspect-video w-full bg-stone-100 dark:bg-stone-900 border-b border-stone-200 dark:border-stone-800">
                  <Image
                    src={project.image}
                    alt={project.title}
                    fill
                    sizes="(max-width: 768px) 100vw, 680px"
                    className="object-cover"
                    priority
                  />
                  {project.metric && (
                    <div className="absolute top-3.5 left-3.5 bg-stone-950/85 backdrop-blur-md text-white border border-white/20 px-3 py-1 rounded-md text-xs font-semibold flex items-center gap-1.5 shadow-md">
                      <Icon icon="ph:sparkle-fill" className="w-3.5 h-3.5" aria-hidden="true" />
                      {project.metric}
                    </div>
                  )}
                </div>
              )}

              {/* Body */}
              <div className="p-6 space-y-6">
                {/* Header Info */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <h2
                      id="project-dialog-title"
                      className="text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100"
                    >
                      {project.title}
                    </h2>
                    <div className="flex items-center gap-2">
                      {project.year && (
                        <span className="text-xs px-2.5 py-0.5 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-400 border border-stone-200 dark:border-stone-700 font-mono">
                          {project.year}
                        </span>
                      )}
                      {project.role && (
                        <span className="text-xs font-medium text-stone-700">
                          {project.role}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Category Tags */}
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {project.tag.map((t) => (
                      <span
                        key={t}
                        className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-md bg-stone-100 dark:bg-stone-800 text-stone-700"
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Full In-Depth Narrative */}
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-600">
                    Project Overview
                  </h3>
                  <p className="text-sm sm:text-base text-stone-700 dark:text-stone-300 leading-relaxed">
                    {project.longDescription || project.description}
                  </p>
                </div>

                {/* Highlights */}
                {project.highlights && project.highlights.length > 0 && (
                  <div className="space-y-2.5 p-4 rounded-xl bg-stone-50/70 dark:bg-stone-900/60 border border-stone-200/80 dark:border-stone-800/80">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-stone-800 dark:text-stone-200 flex items-center gap-1.5">
                      <Icon icon="ph:check-circle-bold" className="w-4 h-4" aria-hidden="true" />
                      <span>Key Highlights & Engineering Feats</span>
                    </h3>
                    <ul className="space-y-2 text-xs sm:text-sm text-stone-700">
                      {project.highlights.map((highlight) => (
                        <li key={highlight} className="flex items-start gap-2">
                          <span className="shrink-0 mt-1" aria-hidden="true">•</span>
                          <span>{highlight}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Complete Tech Stack */}
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-600">
                    Technologies & Architecture
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {project.stack.map((tech) => (
                      <span
                        key={tech.label}
                        className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-lg bg-stone-100 dark:bg-stone-800/80 text-stone-700 dark:text-stone-200 border border-stone-200/80 dark:border-stone-700/80 font-medium"
                      >
                        <Icon icon={tech.icon} className="w-3.5 h-3.5" />
                        {tech.label}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Action Row */}
                <div className="flex items-center justify-between gap-3 pt-4 border-t border-stone-200 dark:border-stone-800 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap">
                    <a
                      href={project.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl bg-stone-900 text-white hover:bg-stone-700 transition-colors"
                    >
                      <span>
                        {project.tag.includes("research") ? "Read Paper & Code" : "Open Live Project"}
                      </span>
                      <Icon
                        icon={
                          project.tag.includes("research")
                            ? "ph:file-text-bold"
                            : "ph:arrow-square-out-bold"
                        }
                        className="w-4 h-4"
                      />
                    </a>

                    {project.github && (
                      <a
                        href={project.github}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium rounded-xl border border-stone-200 dark:border-stone-800 text-stone-700 dark:text-stone-300 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-stone-100 dark:hover:bg-stone-800/60 transition-colors"
                      >
                        <Icon icon="mdi:github" className="w-4 h-4" />
                        <span>Source</span>
                      </a>
                    )}
                  </div>

                  {project.article && (
                    <Link
                      href={project.article}
                      onClick={onClose}
                      className="u inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium"
                    >
                      <Icon icon="ph:book-open-text-bold" className="w-4 h-4" />
                      <span>Read Deep-Dive Article →</span>
                    </Link>
                  )}
                </div>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    container ?? document.body,
  );
}
