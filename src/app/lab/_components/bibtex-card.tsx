"use client";

import { useEffect, useRef } from "react";
import { bibtexData, findingsFigures, researchKeyFindings, researchPaper } from "@/lib/constants/lab-data";
import { usePanelBridge, type FindingKey } from "../_lib/panel-bridge";
import CopyButton from "./copy-button";
import { usePanelPlace } from "./panel-place";
import { Panel, Block, Meta, ext, meaningText } from "./ui";

/** Which sculpture in the 3D lab shows each key finding, in the order of researchKeyFindings. The baseline's score has none. */
const sculptureOf: (FindingKey | null)[] = ["orthography", "pidgin", "wolof", null];

const cell = "py-2 px-2 first:pl-0 tabular-nums";
const head = "py-2 px-2 first:pl-0 font-medium text-(--muted)";

/**
 * Station 6: the paper, its key findings and its citation. In the 3D lab each
 * finding has a data sculpture: choosing a finding here outlines its sculpture,
 * and clicking a sculpture marks its finding here (usePanelBridge("findings")).
 */
export default function BibtexCard() {
  const [bridge, setBridge] = usePanelBridge("findings");
  const in3D = usePanelPlace() === "3d";
  const items = useRef<(HTMLLIElement | null)[]>([]);
  const { orthography, pidgin, wolof } = findingsFigures;

  // A sculpture clicked in the model: bring its finding into view.
  useEffect(() => {
    if (!in3D || !bridge.focus || bridge.focus === "paper") return;
    items.current[sculptureOf.indexOf(bridge.focus)]?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [bridge.focus, in3D]);

  return (
    <Panel>
      <div
        className={`flex flex-col gap-1.5 -mx-2 px-2 py-1 rounded-md transition-colors ${bridge.focus === "paper" ? "bg-(--hairline)/40" : ""}`}
      >
        <Meta>{researchPaper.kind}</Meta>
        <h3 className="m-0 text-[15px] font-medium leading-[1.45]">{researchPaper.title}</h3>
        <p className="m-0 text-[13px] text-(--muted)">
          {researchPaper.author} · {researchPaper.venue} · {researchPaper.date}
        </p>
        <p className="m-0 text-[13px] flex gap-3 flex-wrap">
          {researchPaper.links.map((link) => (
            <a key={link.href} className="u hit" href={link.href} {...ext}>
              {link.label}
            </a>
          ))}
        </p>
      </div>

      <Block title="Abstract">
        {researchPaper.abstract.map((paragraph) => (
          <p key={paragraph.slice(0, 24)} className="m-0">
            {paragraph}
          </p>
        ))}
      </Block>

      <Block title="Key findings">
        <ul className="m-0 p-0 list-none grid gap-x-6 gap-y-3 @md:grid-cols-2">
          {researchKeyFindings.map((finding, i) => {
            const key = sculptureOf[i];
            const chosen = key !== null && bridge.focus === key;
            return (
              <li
                key={finding.label}
                ref={(el) => {
                  items.current[i] = el;
                }}
                className={`flex flex-col gap-1 -mx-2 px-2 py-2 rounded-md transition-colors ${chosen ? "bg-(--hairline)/40" : ""}`}
              >
                <span className={`text-[20px] font-medium leading-[1.25] tabular-nums ${meaningText[finding.meaning]}`}>
                  {finding.metric}
                </span>
                <span className="font-medium text-(--foreground)">{finding.label}</span>
                <span className="text-[13px] leading-[1.6]">{finding.description}</span>
                {in3D && key && (
                  <button
                    type="button"
                    aria-pressed={chosen}
                    onClick={() => setBridge({ focus: chosen ? null : key })}
                    className="self-start u hit text-[13px] cursor-pointer"
                  >
                    {chosen ? "Shown on the model" : "Show on the model"}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
        <p className="m-0 text-[12px] text-(--muted)">Red marks error rates, orange a recognition gap, green a score.</p>
      </Block>

      <Block
        title="In numbers"
        aside={
          <a className="u hit text-[13px]" href={findingsFigures.source} {...ext}>
            From the report
          </a>
        }
      >
        <table className="w-full border-collapse text-left text-[13px]">
          <caption className="text-left pb-1 text-(--foreground)">
            {orthography.caption}, by how they were typed
          </caption>
          <thead>
            <tr className="border-b border-(--hairline)">
              <th scope="col" className={head}>
                Model
              </th>
              <th scope="col" className={`${head} text-right`}>
                {orthography.withLetters}
              </th>
              <th scope="col" className={`${head} text-right`}>
                {orthography.plain}
              </th>
            </tr>
          </thead>
          <tbody>
            {orthography.models.map((m) => (
              <tr key={m.model} className="border-b border-(--hairline)">
                <th scope="row" className={`${cell} font-normal text-(--foreground)`}>
                  {m.model}
                </th>
                <td className={`${cell} text-right text-(--foreground)`}>{m.withLetters}%</td>
                <td className={`${cell} text-right ${meaningText.error}`}>{m.plain}%</td>
              </tr>
            ))}
          </tbody>
        </table>

        <table className="w-full border-collapse text-left text-[13px] mt-2">
          <caption className="text-left pb-1 text-(--foreground)">{pidgin.caption} (recall, exploratory)</caption>
          <thead>
            <tr className="border-b border-(--hairline)">
              <th scope="col" className={head}>
                Tweets
              </th>
              <th scope="col" className={`${head} text-right`}>
                Count
              </th>
              <th scope="col" className={`${head} text-right`}>
                Recognised
              </th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-(--hairline)">
              <th scope="row" className={`${cell} font-normal text-(--foreground)`}>
                With {pidgin.markers.join(", ")}
              </th>
              <td className={`${cell} text-right`}>{pidgin.withMarkers.n}</td>
              <td className={`${cell} text-right ${meaningText.warning}`}>{pidgin.withMarkers.recall}%</td>
            </tr>
            <tr className="border-b border-(--hairline)">
              <th scope="row" className={`${cell} font-normal text-(--foreground)`}>
                Without them
              </th>
              <td className={`${cell} text-right`}>{pidgin.withoutMarkers.n}</td>
              <td className={`${cell} text-right ${meaningText.warning}`}>{pidgin.withoutMarkers.recall}%</td>
            </tr>
          </tbody>
        </table>

        <table className="w-full border-collapse text-left text-[13px] mt-2">
          <caption className="text-left pb-1 text-(--foreground)">{wolof.caption}</caption>
          <thead>
            <tr className="border-b border-(--hairline)">
              <th scope="col" className={head}>
                Label
              </th>
              <th scope="col" className={`${head} text-right`}>
                Tweets
              </th>
              <th scope="col" className={`${head} text-right`}>
                Share
              </th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-(--hairline)">
              <th scope="row" className={`${cell} font-normal text-(--foreground)`}>
                Wolof
              </th>
              <td className={`${cell} text-right`}>
                {wolof.count} of {wolof.of}
              </td>
              <td className={`${cell} text-right ${meaningText.error}`}>{wolof.percent}%</td>
            </tr>
          </tbody>
        </table>
      </Block>

      <Block title="Cite" aside={<CopyButton text={bibtexData} label="Copy BibTeX" />}>
        <pre
          tabIndex={0}
          aria-label="BibTeX citation"
          className="m-0 p-3 rounded-md border border-(--hairline) bg-(--surface) overflow-x-auto font-mono text-[12px] leading-[1.6] text-(--foreground)"
        >
          {bibtexData}
        </pre>
      </Block>
    </Panel>
  );
}
