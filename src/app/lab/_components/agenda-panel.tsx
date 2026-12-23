"use client";

import Link from "next/link";
import { useId } from "react";
import { doctoralInquiries, labContact } from "@/lib/constants/lab-data";
import { usePanelBridge } from "../_lib/panel-bridge";
import { usePanelPlace } from "./panel-place";
import { Panel } from "./ui";

/**
 * Station 8: the four doctoral research questions, and a way to get in touch.
 * In the 3D lab each question is a doorway: choosing one here walks up to it,
 * and walking up to one there opens it here (usePanelBridge("horizon")). The
 * classic page has no doorways, so it shows every question in full.
 */
export default function AgendaPanel() {
  const [bridge, setBridge] = usePanelBridge("horizon");
  const in3D = usePanelPlace() === "3d";
  const id = useId();

  return (
    <Panel>
      <p className="m-0">
        Areas of theoretical and computational inquiry as I prepare for doctoral studies in Linguistics.
        {in3D && " Each is a doorway: choose one to walk up to it and read the question."}
      </p>

      <ol className="m-0 p-0 list-none flex flex-col">
        {doctoralInquiries.map((inquiry, i) => {
          const open = bridge.door === i;
          const textId = `${id}-door-${i}`;
          return (
            <li key={inquiry.title} className="grid grid-cols-[28px_minmax(0,1fr)] gap-x-2 py-3 border-t border-(--hairline)">
              <span className="font-mono text-[12px] leading-[1.75] text-(--muted)" aria-hidden="true">
                {String(i + 1).padStart(2, "0")}
              </span>
              <div className="flex flex-col gap-1.5">
                <h3 className="m-0 text-[14px] font-medium">
                  {in3D ? (
                    <button
                      type="button"
                      aria-expanded={open}
                      aria-controls={textId}
                      data-question={i}
                      onClick={() => setBridge({ door: open ? null : i })}
                      className={`hit text-left cursor-pointer underline underline-offset-[3px] transition-colors ${
                        open ? "decoration-(--foreground)" : "decoration-(--link-line) hover:decoration-(--foreground)"
                      }`}
                    >
                      {inquiry.title}
                    </button>
                  ) : (
                    inquiry.title
                  )}
                </h3>
                <div id={textId} hidden={in3D && !open}>
                  <p className="m-0 text-[13px] leading-[1.6]">{inquiry.description}</p>
                  {in3D && (
                    <button
                      type="button"
                      onClick={(e) => {
                        // This button is hidden with the text: focus goes back to the question it belongs to.
                        e.currentTarget.closest("li")?.querySelector<HTMLElement>("[data-question]")?.focus();
                        setBridge({ door: null });
                      }}
                      className="u hit text-[13px] cursor-pointer mt-1.5"
                    >
                      Step back
                    </button>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ol>

      <div className="pt-4 border-t border-(--hairline) flex flex-col gap-1">
        <p className="m-0 font-medium text-(--foreground)">{labContact.heading}</p>
        <p className="m-0 text-[13px]">
          {labContact.body}{" "}
          <Link href={labContact.href} className="u">
            {labContact.label}
          </Link>
          .
        </p>
      </div>
    </Panel>
  );
}
