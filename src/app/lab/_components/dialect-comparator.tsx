"use client";

import { dialectContinuumData } from "@/lib/constants/lab-data";
import { usePanelBridge } from "../_lib/panel-bridge";
import { conceptShown, lexiconCategories, lexiconColumns } from "../_lib/lexicon";
import { Panel, ChoiceGroup, Note, langText } from "./ui";

/**
 * Station 5: concepts by variety, with the sound change behind each row. The
 * category and the chosen concept are shared with the 3D tile wall through
 * usePanelBridge("lexicon"): filter here and the other rows sink into the wall;
 * choose a row here or click a tile there and the row slides forward.
 */
export default function DialectComparator() {
  const [bridge, setBridge] = usePanelBridge("lexicon");
  const { category, selected } = bridge;

  const items = dialectContinuumData.filter((i) => conceptShown(i, category));
  const selectedItem = dialectContinuumData.find((i) => i.english === selected);

  return (
    <Panel>
      <ChoiceGroup
        label="Show concepts"
        options={lexiconCategories}
        value={category}
        onChange={(next) => {
          // A chosen concept outside the new category is let go, as its row sinks back.
          const keep = selectedItem && conceptShown(selectedItem, next);
          setBridge({ category: next, selected: keep ? selected : null });
        }}
      />

      <div
        role="region"
        aria-label="Concepts by variety, scrolls sideways"
        tabIndex={0}
        className="overflow-x-auto -mx-px"
      >
        <table className="w-full min-w-[520px] border-collapse text-left text-[13px]">
          <caption className="sr-only">
            Each concept in five varieties: Asante Twi, Akuapem Twi, Fante, Nzema and Ghanaian Pidgin
          </caption>
          <thead>
            <tr className="border-b border-(--hairline)">
              <th scope="col" className="py-2 pr-3 font-medium text-(--muted)">
                Concept
              </th>
              {lexiconColumns.map((c) => (
                <th key={c.key} scope="col" className="py-2 px-2 font-medium text-(--muted)">
                  <abbr title={c.name} className="no-underline">
                    {c.short}
                  </abbr>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {items.map((item) => {
              const isSelected = item.english === selected;
              return (
                <tr
                  key={item.english}
                  className={`border-b border-(--hairline) align-top transition-colors ${isSelected ? "bg-(--hairline)/40" : ""}`}
                >
                  <th scope="row" className="py-2.5 pr-3 font-normal">
                    <button
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => setBridge({ selected: isSelected ? null : item.english })}
                      className={`hit text-left cursor-pointer underline underline-offset-[3px] transition-colors ${
                        isSelected
                          ? "text-(--foreground) decoration-(--foreground) font-medium"
                          : "text-(--foreground) decoration-(--link-line) hover:decoration-(--foreground)"
                      }`}
                    >
                      {item.english}
                    </button>
                  </th>
                  {lexiconColumns.map((c) => (
                    <td key={c.key} lang={c.lang} className={`py-2.5 px-2 text-(--foreground) ${langText}`}>
                      {item[c.key]}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div aria-live="polite">
        {selectedItem?.phonologicalNote ? (
          <Note label={`${selectedItem.english}.`}>{selectedItem.phonologicalNote}</Note>
        ) : (
          <p className="m-0 text-[13px] text-(--muted)">Choose a concept to read the sound change behind it.</p>
        )}
      </div>
    </Panel>
  );
}
