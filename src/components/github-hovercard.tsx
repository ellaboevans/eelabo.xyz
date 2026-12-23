"use client";

import Image from "next/image";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { GitHubProfile } from "@/lib/github-contributions";

const OPEN_DELAY = 250;
const CLOSE_DELAY = 180;
const GAP = 10; // between the link and the card
const EDGE = 12; // the card keeps at least this far from the window's edges

type Placement = { side: "top" | "bottom"; x: number };

/** A link to the GitHub profile that shows a preview card, like GitHub's own hovercards. */
export default function GitHubHovercard({
  profile,
  contributions,
  className,
  children,
}: {
  profile: GitHubProfile;
  /** Contributions in the last year, from the graph, if it loaded. */
  contributions?: number;
  className?: string;
  children: React.ReactNode;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState<Placement>({ side: "bottom", x: 0 });
  const wrapRef = useRef<HTMLSpanElement>(null);
  const cardRef = useRef<HTMLSpanElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // Open on whichever side of the link has room, and keep the card inside the window.
  const measure = useCallback(() => {
    const wrap = wrapRef.current;
    const card = cardRef.current;
    if (!wrap || !card) return;
    const a = wrap.getBoundingClientRect();
    const h = card.offsetHeight;
    const w = card.offsetWidth;
    const below = window.innerHeight - a.bottom - GAP - EDGE;
    const above = a.top - GAP - EDGE;
    const side = below >= h || below >= above ? "bottom" : "top";
    const left = Math.min(Math.max(a.right - w, EDGE), window.innerWidth - EDGE - w);
    setPlace((p) => (p.side === side && p.x === left - a.left ? p : { side, x: left - a.left }));
  }, []);

  const later = (value: boolean, ms: number) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (value) measure();
      setOpen(value);
    }, ms);
  };
  useEffect(() => () => clearTimeout(timer.current), []);

  useEffect(() => {
    if (!open) return;
    window.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure);
    return () => {
      window.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
    };
  }, [open, measure]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const url = `https://github.com/${profile.login}`;
  const n = (v: number) => v.toLocaleString("en-US");

  return (
    <span
      ref={wrapRef}
      className="gh-hc"
      onPointerEnter={(e) => e.pointerType === "mouse" && later(true, OPEN_DELAY)}
      onPointerLeave={(e) => e.pointerType === "mouse" && later(false, CLOSE_DELAY)}
    >
      <a
        className={className}
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        aria-describedby={id}
        onFocus={() => later(true, 0)}
        onBlur={() => later(false, 0)}
      >
        {children}
      </a>

      <span
        id={id}
        ref={cardRef}
        role="tooltip"
        className="gh-hc-card"
        data-open={open || undefined}
        data-side={place.side}
        style={open ? { left: place.x, right: "auto" } : undefined}
      >
        <span className="gh-hc-top">
          <Image className="gh-hc-avatar" src={profile.avatarUrl} alt="" width={56} height={56} />
          <span className="gh-hc-names">
            {profile.name && <b>{profile.name}</b>}
            <span>@{profile.login}</span>
          </span>
          <svg className="gh-hc-mark" aria-hidden="true" viewBox="0 0 16 16" width="18" height="18">
            <path d="M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z" />
          </svg>
        </span>

        {profile.bio && <span className="gh-hc-bio">{profile.bio}</span>}

        {(profile.company || profile.location) && (
          <span className="gh-hc-chips">
            {profile.company && (
              <span>
                <svg aria-hidden="true" viewBox="0 0 16 16" width="14" height="14">
                  <path d="M1.75 16A1.75 1.75 0 0 1 0 14.25V1.75C0 .784.784 0 1.75 0h8.5C11.216 0 12 .784 12 1.75v12.5c0 .085-.006.168-.018.25h2.268a.25.25 0 0 0 .25-.25V8.285a.25.25 0 0 0-.111-.208l-1.055-.703a.749.749 0 1 1 .832-1.248l1.055.703c.487.325.779.871.779 1.456v5.965A1.75 1.75 0 0 1 14.25 16h-3.5a.766.766 0 0 1-.197-.026c-.099.017-.2.026-.303.026h-3a.75.75 0 0 1-.75-.75V14h-1v1.25a.75.75 0 0 1-.75.75Zm-.25-1.75c0 .138.112.25.25.25H4v-1.25a.75.75 0 0 1 .75-.75h2.5a.75.75 0 0 1 .75.75v1.25h2.25a.25.25 0 0 0 .25-.25V1.75a.25.25 0 0 0-.25-.25h-8.5a.25.25 0 0 0-.25.25ZM3.75 6h.5a.75.75 0 0 1 0 1.5h-.5a.75.75 0 0 1 0-1.5ZM3 3.75A.75.75 0 0 1 3.75 3h.5a.75.75 0 0 1 0 1.5h-.5A.75.75 0 0 1 3 3.75Zm4 3A.75.75 0 0 1 7.75 6h.5a.75.75 0 0 1 0 1.5h-.5A.75.75 0 0 1 7 6.75ZM7.75 3h.5a.75.75 0 0 1 0 1.5h-.5a.75.75 0 0 1 0-1.5ZM3 9.75A.75.75 0 0 1 3.75 9h.5a.75.75 0 0 1 0 1.5h-.5A.75.75 0 0 1 3 9.75ZM7.75 9h.5a.75.75 0 0 1 0 1.5h-.5a.75.75 0 0 1 0-1.5Z" />
                </svg>
                {profile.company}
              </span>
            )}
            {profile.location && (
              <span>
                <svg aria-hidden="true" viewBox="0 0 16 16" width="14" height="14">
                  <path d="m12.596 11.596-3.535 3.536a1.5 1.5 0 0 1-2.122 0l-3.535-3.536a6.5 6.5 0 1 1 9.192-9.193 6.5 6.5 0 0 1 0 9.193Zm-1.06-8.132v-.001a5 5 0 1 0-7.072 7.072L8 14.07l3.536-3.534a5 5 0 0 0 0-7.072ZM8 9a2 2 0 1 1-.001-3.999A2 2 0 0 1 8 9Z" />
                </svg>
                {profile.location}
              </span>
            )}
          </span>
        )}

        <span className="gh-hc-stats">
          <span>
            <b>{n(profile.publicRepos)}</b>
            <span>Repositories</span>
          </span>
          <span>
            <b>{n(profile.followers)}</b>
            <span>Followers</span>
          </span>
          {contributions !== undefined ? (
            <span>
              <b>{n(contributions)}</b>
              <span>Contributions</span>
            </span>
          ) : (
            <span>
              <b>{n(profile.following)}</b>
              <span>Following</span>
            </span>
          )}
        </span>
      </span>
    </span>
  );
}
