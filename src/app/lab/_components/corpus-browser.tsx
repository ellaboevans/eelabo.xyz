"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { corpusSamples } from "@/lib/constants/lab-data";
import { usePanelBridge } from "../_lib/panel-bridge";
import { corpusMatches, corpusVarieties, registerNames, varietyLang, varietyNames, type VarietyFilter } from "../_lib/corpus";
import { usePanelPlace } from "./panel-place";
import { ChoiceGroup, Meta, langText, revealOnFocus } from "./ui";

const filterOptions: { value: VarietyFilter; label: string }[] = [
  { value: "all", label: "All" },
  ...corpusVarieties.map((v) => ({ value: v, label: varietyNames[v] })),
];

/** Wraps each case-insensitive match of `query` in <mark>. */
function highlight(text: string, query: string): ReactNode {
  if (!query) return text;
  const lower = text.toLocaleLowerCase();
  const q = query.toLocaleLowerCase();
  const parts: ReactNode[] = [];
  let from = 0;
  let at = lower.indexOf(q);
  while (at !== -1) {
    if (at > from) parts.push(text.slice(from, at));
    parts.push(
      <mark key={at} className="bg-(--hairline) text-(--foreground) rounded-[2px] px-px">
        {text.slice(at, at + q.length)}
      </mark>,
    );
    from = at + q.length;
    at = lower.indexOf(q, from);
  }
  parts.push(text.slice(from));
  return parts;
}

/**
 * The searchable list of annotated evaluation sentences. The search, the
 * variety and the open sentence are shared with the 3D shelves
 * (usePanelBridge("archive")): matching cards light up there, and opening a
 * card, here or there, shows it at reading size at the top of this list.
 */
export default function CorpusBrowser() {
  const [bridge, setBridge] = usePanelBridge("archive");
  const in3D = usePanelPlace() === "3d";
  const searchId = useId();
  const readerRef = useRef<HTMLElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const q = bridge.query.trim();

  const matches = corpusSamples.filter((s) => corpusMatches(s, bridge.variety, bridge.query));
  const open = corpusSamples.find((s) => s.id === bridge.open);

  /**
   * Closes the open sentence from inside the reader. Its Close button is about
   * to disappear, so focus goes back to that sentence's Read button, or to the
   * search box if the sentence is filtered out of the list.
   */
  const closeReader = () => {
    const id = bridge.open;
    setBridge({ open: null });
    requestAnimationFrame(() => {
      const button = id ? list.current?.querySelector<HTMLElement>(`[data-read="${id}"]`) : null;
      (button ?? searchRef.current)?.focus();
    });
  };

  // A card opened, here or on the shelves: bring the reader into view and give it focus.
  useEffect(() => {
    if (!open) return;
    readerRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    readerRef.current?.focus({ preventScroll: true });
  }, [open]);

  return (
    <div className="flex flex-col gap-3">
      {open && (
        <article
          ref={readerRef}
          tabIndex={-1}
          aria-labelledby={`${searchId}-reader`}
          className="flex flex-col gap-2 p-4 rounded-md border border-(--control-line) bg-(--surface) outline-none focus-visible:ring-2 focus-visible:ring-(--foreground)"
        >
          <div className="flex justify-between items-baseline gap-3">
            <h4 id={`${searchId}-reader`} className="m-0 text-[13px] font-medium text-(--foreground)">
              <Meta className="text-(--foreground)! mr-2">{open.id}</Meta>
              {open.dialect ?? varietyNames[open.variety]}
            </h4>
            <button type="button" className="u hit text-[13px] cursor-pointer" onClick={closeReader}>
              Close
            </button>
          </div>
          <p lang={varietyLang[open.variety]} className={`m-0 text-[18px] leading-[1.55] text-(--foreground) ${langText}`}>
            {open.text}
          </p>
          <dl className="m-0 grid grid-cols-[96px_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-[13px]">
            <dt className="text-(--muted)">Translation</dt>
            <dd className="m-0">&ldquo;{open.translation}&rdquo;</dd>
            <dt className="text-(--muted)">Register</dt>
            <dd className="m-0">{registerNames[open.register]}</dd>
            <dt className="text-(--muted)">Annotator note</dt>
            <dd className="m-0">{open.annotatorNote}</dd>
          </dl>
        </article>
      )}

      <div className="flex flex-col gap-1">
        <label htmlFor={searchId} className="text-[13px] font-medium text-(--foreground)">
          Search sentences, translations and notes
        </label>
        <input
          id={searchId}
          ref={searchRef}
          type="search"
          value={bridge.query}
          onChange={(e) => setBridge({ query: e.target.value })}
          onFocus={revealOnFocus}
          placeholder="e.g. gyima, market, dey"
          className={`hit-min w-full rounded-md border border-(--control-line) bg-(--surface) px-3 py-1.5 text-[14px] text-(--foreground) placeholder:text-(--muted) ${langText}`}
        />
      </div>
      <ChoiceGroup label="Variety" options={filterOptions} value={bridge.variety} onChange={(variety) => setBridge({ variety })} />

      <p className="m-0 text-[13px] text-(--muted)" aria-live="polite">
        {matches.length} of {corpusSamples.length} sentences{in3D && matches.length > 0 ? ", lit on the shelves" : ""}
      </p>

      <ul ref={list} className="m-0 p-0 list-none flex flex-col">
        {matches.map((s) => {
          const isOpen = s.id === bridge.open;
          return (
            <li
              key={s.id}
              className={`flex flex-col gap-1 py-3 border-t border-(--hairline) ${isOpen ? "bg-(--hairline)/40 -mx-2 px-2" : ""}`}
            >
              <p className="m-0 flex gap-x-2 gap-y-0.5 flex-wrap items-baseline">
                <Meta className="text-(--foreground)!">{highlight(s.id, q)}</Meta>
                <span className="text-[13px] text-(--foreground)">{s.dialect ?? varietyNames[s.variety]}</span>
                <Meta>{s.register}</Meta>
                <button
                  type="button"
                  data-read={s.id}
                  aria-pressed={isOpen}
                  aria-label={`${isOpen ? "Close" : "Read"} ${s.id} at reading size`}
                  onClick={() => setBridge({ open: isOpen ? null : s.id })}
                  className="ml-auto u hit text-[13px] cursor-pointer"
                >
                  {isOpen ? "Close" : "Read"}
                </button>
              </p>
              <p lang={varietyLang[s.variety]} className={`m-0 text-[14px] text-(--foreground) ${langText}`}>
                {highlight(s.text, q)}
              </p>
              <p className="m-0 text-[13px]">&ldquo;{highlight(s.translation, q)}&rdquo;</p>
              <p className="m-0 text-[13px] text-(--muted)">Note: {highlight(s.annotatorNote, q)}</p>
            </li>
          );
        })}
      </ul>
      {matches.length === 0 && (
        <p className="m-0 text-[13px]">
          No sentences match.{" "}
          <button
            type="button"
            className="u"
            onClick={() => {
              setBridge({ query: "", variety: "all" });
              // This button goes away with the message: focus returns to the search box.
              searchRef.current?.focus();
            }}
          >
            Clear the search
          </button>
        </p>
      )}
    </div>
  );
}
