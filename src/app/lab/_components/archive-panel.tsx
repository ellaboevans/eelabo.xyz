"use client";

import { useEffect, useRef } from "react";
import { dataStatement } from "@/lib/constants/lab-data";
import { usePanelBridge } from "../_lib/panel-bridge";
import CorpusBrowser from "./corpus-browser";
import { usePanelPlace } from "./panel-place";
import { Panel, Block, Meta, ext } from "./ui";

/**
 * Station 7: the corpus sentences and the data statement. In the 3D lab the
 * statement lies on the reading desk: clicking it there, or "See it on the
 * reading desk" here, walks up to the desk and brings the statement into view.
 */
export default function ArchivePanel() {
  const [bridge, setBridge] = usePanelBridge("archive");
  const in3D = usePanelPlace() === "3d";
  const statement = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!in3D || !bridge.desk) return;
    statement.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [bridge.desk, in3D]);

  return (
    <Panel>
      <Block title="Corpus">
        <CorpusBrowser />
      </Block>

      <div ref={statement} className="scroll-mt-4">
        <Block
          title="Data statement"
          aside={
            <span className="flex gap-3 text-[13px]">
              {in3D && (
                <button
                  type="button"
                  aria-pressed={bridge.desk}
                  onClick={() => setBridge({ desk: !bridge.desk })}
                  className="u hit cursor-pointer"
                >
                  {bridge.desk ? "Step back from the desk" : "See it on the reading desk"}
                </button>
              )}
              <a className="u hit" href={dataStatement.href} {...ext}>
                Full statement
              </a>
            </span>
          }
        >
          <p className="m-0 text-[13px] text-(--muted)">A summary, following Bender &amp; Friedman.</p>
          <dl className="m-0 flex flex-col gap-3">
            <div>
              <dt className="font-medium text-(--foreground)">Purpose</dt>
              <dd className="m-0">{dataStatement.purpose}</dd>
            </div>
            <div>
              <dt className="font-medium text-(--foreground)">Labels</dt>
              <dd className="m-0">{dataStatement.labels}</dd>
            </div>
            <div>
              <dt className="font-medium text-(--foreground)">Sources</dt>
              <dd className="m-0">
                <ul className="m-0 p-0 list-none flex flex-col gap-1.5 mt-1">
                  {dataStatement.sources.map((s) => (
                    <li key={s.name} className="text-[13px]">
                      {s.name}. <span className="text-(--muted)">Used for {s.usedFor}. {s.licence}.</span>
                    </li>
                  ))}
                </ul>
                <p className="m-0 mt-1.5 text-[13px]">Excluded: {dataStatement.excluded}</p>
              </dd>
            </div>
            <div>
              <dt className="font-medium text-(--foreground)">Test sets</dt>
              <dd className="m-0">
                <ul className="m-0 p-0 list-none flex flex-col gap-1 mt-1">
                  {dataStatement.testSets.map((t) => (
                    <li key={t.id} className="grid grid-cols-[52px_minmax(0,1fr)] text-[13px]">
                      <Meta className="text-(--foreground)! leading-[1.6]">{t.id}</Meta>
                      <span>{t.contents}</span>
                    </li>
                  ))}
                </ul>
                <p className="m-0 mt-1.5 text-[13px]">{dataStatement.splits}</p>
              </dd>
            </div>
            <div>
              <dt className="font-medium text-(--foreground)">Annotation</dt>
              <dd className="m-0">{dataStatement.annotation}</dd>
            </div>
            <div>
              <dt className="font-medium text-(--foreground)">Known limitations</dt>
              <dd className="m-0">
                <ul className="m-0 pl-5 list-disc flex flex-col gap-1 mt-1 text-[13px]">
                  {dataStatement.limitations.map((l) => (
                    <li key={l}>{l}</li>
                  ))}
                </ul>
              </dd>
            </div>
          </dl>
        </Block>
      </div>
    </Panel>
  );
}
