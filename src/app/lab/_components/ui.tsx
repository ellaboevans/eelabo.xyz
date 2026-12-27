/**
 * Small building blocks shared by the lab's station panels. Panels render inside
 * a plain container (a side panel, a bottom sheet on phones, or the classic page),
 * so they size themselves with container queries, never the viewport.
 */

import type { ReactNode } from "react";

export const meaningText = {
  error: "text-(--error)",
  warning: "text-(--warning)",
  score: "text-(--ok)",
  ok: "text-(--ok)",
} as const;

export type Meaning = keyof typeof meaningText;

/** The root of every panel: a container-query context with the site's text colour. */
export function Panel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`@container flex flex-col gap-6 text-[14px] text-(--body) ${className}`}>{children}</div>
  );
}

/** A titled block inside a panel. */
export function Block({
  title,
  children,
  aside,
}: {
  title: string;
  children: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex justify-between items-baseline gap-3 flex-wrap">
        <h3 className="m-0 text-[14px] font-medium">{title}</h3>
        {aside}
      </div>
      {children}
    </div>
  );
}

/** Small mono text for counts, code points and labels. */
export function Meta({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <span className={`font-mono text-[12px] text-(--muted) ${className}`}>{children}</span>;
}

export interface ChoiceOption<T extends string> {
  value: T;
  label: ReactNode;
  /** Shown to screen readers instead of `label`, when the label is terse. */
  ariaLabel?: string;
}

/**
 * A row of toggle buttons where exactly one is chosen. The chosen one is filled
 * with ink (18:1 against paper), the rest are outlined.
 */
export function ChoiceGroup<T extends string>({
  label,
  options,
  value,
  onChange,
  className = "",
}: {
  label: string;
  options: readonly ChoiceOption<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={`flex flex-wrap gap-1.5 ${className}`}>
      {options.map((option) => {
        const chosen = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={chosen}
            aria-label={option.ariaLabel}
            onClick={() => onChange(option.value)}
            className={`hit px-2.5 py-1 rounded-md border text-[13px] leading-[1.4] cursor-pointer transition-colors duration-150 ${
              chosen
                ? "bg-(--foreground) border-(--foreground) text-(--background)"
                : "bg-(--surface) border-(--hairline) text-(--body) hover:border-(--control-line) hover:text-(--foreground)"
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/** A note in the lab's voice: a hairline rule on the left, body text. */
export function Note({ children, label }: { children: ReactNode; label?: ReactNode }) {
  return (
    <p className="m-0 pl-3 border-l-2 border-(--hairline) text-[13px] leading-[1.6] text-(--body)">
      {label && <span className="font-medium text-(--foreground)">{label} </span>}
      {children}
    </p>
  );
}

export const ext = { target: "_blank", rel: "noopener noreferrer" } as const;

/**
 * For text fields: brings the whole field into view when it takes focus. Safari
 * scrolls a focused field only far enough to show its caret, which can leave the
 * field's lower edge, and its focus ring, off screen. It does that after the
 * focus event, so this waits two frames and then has the last word.
 */
export function revealOnFocus(e: { currentTarget: HTMLElement }) {
  const el = e.currentTarget;
  requestAnimationFrame(() => requestAnimationFrame(() => el.scrollIntoView({ block: "nearest" })));
}

/** Text in Akan, Nzema or Pidgin. Plex Mono has the ɛ and ɔ that Geist lacks. */
export const langText = "font-(family-name:--font-ipa)";
