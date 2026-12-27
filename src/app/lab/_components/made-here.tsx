"use client";

import ProjectDialog from "@/components/project-dialog";
import { showcase, useShowcase } from "../_lib/showcase";
import { Block } from "./ui";

/**
 * "Also made here": the things on the corridor's boards in the 3D lab, as a list.
 * This is how keyboard and screen reader users, phones and the classic lab reach
 * them; each opens the same details as its board.
 */
export function MadeHere() {
  const setOpen = useShowcase((s) => s.setOpen);
  return (
    <Block title="Also made here">
      <ul className="m-0 p-0 list-none grid gap-2 @md:grid-cols-2">
        {showcase.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              onClick={() => setOpen(item.id)}
              className="w-full text-left flex flex-col gap-0.5 px-3 py-2.5 rounded-md border border-(--control-line) bg-(--surface) hover:border-(--foreground) cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-(--foreground) focus-visible:ring-offset-2"
            >
              <span className="font-medium text-(--foreground)">{item.project.name}</span>
              <span className="text-[13px] text-(--body)">{item.line}</span>
            </button>
          </li>
        ))}
      </ul>
    </Block>
  );
}

/**
 * The one details dialog for the showcase, wherever it was opened from (see
 * useShowcase for where it renders).
 */
export function ShowcaseDialog() {
  const open = useShowcase((s) => s.open);
  const container = useShowcase((s) => s.container);
  const setOpen = useShowcase((s) => s.setOpen);
  const item = showcase.find((i) => i.id === open) ?? null;
  return <ProjectDialog project={item?.project ?? null} onClose={() => setOpen(null)} container={container} />;
}
