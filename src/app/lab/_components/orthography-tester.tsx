"use client";

import { useEffect, useId, useState } from "react";
import { lookalikeSets, orthographyPresets, type LookalikeRole } from "@/lib/constants/lab-data";
import { analyse, homoglyphs, normalise, riskMeaning } from "../_lib/orthography";
import { usePanelBridge } from "../_lib/panel-bridge";
import { Panel, Block, ChoiceGroup, Meta, Note, langText, meaningText, revealOnFocus, type Meaning } from "./ui";

const roleLabel: Record<LookalikeRole, { text: string; meaning?: Meaning }> = {
  standard: { text: "Standard" },
  ascii: { text: "ASCII stand-in", meaning: "warning" },
  homoglyph: { text: "Lookalike", meaning: "error" },
};

/**
 * Station 4: letters that look alike, and a live check of typed text. The text
 * and the preset it came from are shared with the 3D exhibit (usePanelBridge
 * "orthography"): the model shows the text as a line of letters, and its preset
 * cards fill this tester.
 */
export default function OrthographyTester() {
  const [bridge, setBridge] = usePanelBridge("orthography");
  const input = bridge.text;
  const preset = bridge.preset === null ? "" : String(bridge.preset);
  const [normalised, setNormalised] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const fieldId = useId();
  const result = analyse(input);

  // A preset chosen here or on the model's rack: the last normalised result no longer applies.
  useEffect(() => setNormalised(null), [bridge.preset]);

  const loadPreset = (value: string) => {
    const index = Number(value);
    setBridge({ preset: index, text: orthographyPresets[index].text });
  };

  return (
    <Panel>
      <Block title="Lookalikes">
        <p className="m-0 text-[13px]">
          Each row looks like one letter, but it is three different characters to a computer.
        </p>
        <ul className="m-0 p-0 list-none flex flex-col gap-3">
          {lookalikeSets.map((set) => (
            <li key={set.standard} className="grid grid-cols-3 gap-1.5">
              {set.letters.map((letter) => {
                const role = roleLabel[letter.role];
                return (
                  <div
                    key={letter.codePoint}
                    className="flex flex-col items-center gap-0.5 px-1 py-2 rounded-md border border-(--hairline) bg-(--surface) text-center"
                  >
                    <span className={`text-[26px] leading-[1.2] text-(--foreground) ${langText}`} aria-hidden="true">
                      {letter.char}
                    </span>
                    <span className="sr-only">{letter.char}</span>
                    <Meta className="text-(--foreground)!">{letter.codePoint}</Meta>
                    <span className="text-[11px] leading-[1.35] text-(--muted)">{letter.script}</span>
                    <span className="text-[11px] leading-[1.35] text-(--muted)">{letter.name}</span>
                    <span className={`text-[11px] leading-[1.35] ${role.meaning ? meaningText[role.meaning] : "text-(--foreground)"}`}>
                      {role.text}
                    </span>
                  </div>
                );
              })}
            </li>
          ))}
        </ul>
      </Block>

      <Block title="Check your text">
        <ChoiceGroup
          label="Example text"
          options={orthographyPresets.map((p, i) => ({ value: String(i), label: p.label }))}
          value={preset}
          onChange={loadPreset}
        />
        <p className="m-0 text-[13px] text-(--muted)">
          {bridge.preset === null ? "Your own text." : orthographyPresets[bridge.preset].description}
        </p>

        <label htmlFor={fieldId} className="text-[13px] font-medium text-(--foreground) mt-1">
          Text to check
        </label>
        <textarea
          id={fieldId}
          value={input}
          onChange={(e) => {
            setBridge({ text: e.target.value, preset: null });
            setNormalised(null);
          }}
          rows={3}
          spellCheck={false}
          onFocus={revealOnFocus}
          placeholder="Type or paste Twi, Fante, Nzema or Ghanaian Pidgin…"
          className={`w-full rounded-md border border-(--control-line) bg-(--surface) p-3 text-[14px] text-(--foreground) placeholder:text-(--muted) resize-y ${langText}`}
        />

        <dl className="m-0 grid grid-cols-2 @md:grid-cols-4 gap-2 font-mono text-[12px]">
          {[
            ["Characters", result.characters],
            ["ɛ and ɔ", result.akanVowels],
            ["ASCII e and o", result.asciiVowels],
            ["Lookalikes", result.lookalikes],
          ].map(([label, value]) => (
            <div key={label} className="flex flex-col">
              <dt className="text-(--muted)">{label}</dt>
              <dd className={`m-0 text-[14px] ${label === "Lookalikes" && result.lookalikes > 0 ? "text-(--error)" : "text-(--foreground)"}`}>
                {value}
              </dd>
            </div>
          ))}
        </dl>

        <div aria-live="polite" className="flex flex-col gap-1.5">
          <p className="m-0">
            <span className="text-(--foreground) font-medium">Model risk: </span>
            <span className={`font-medium ${meaningText[riskMeaning[result.risk]]}`}>{result.risk}</span>
          </p>
          <p className="m-0 text-[13px]">{result.explanation}</p>
          {result.found.size > 0 && (
            <ul className="m-0 p-0 list-none flex flex-col gap-1 text-[13px]">
              {Array.from(result.found, ([char, count]) => {
                const { letter, standard } = homoglyphs.get(char)!;
                return (
                  <li key={char}>
                    <span className={`text-(--error) ${langText}`}>{char}</span> <Meta>{letter.codePoint}</Meta>{" "}
                    {letter.name}, {count}×. Should be <span className={`text-(--foreground) ${langText}`}>{standard}</span>.
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <button type="button" onClick={() => setNormalised(normalise(input))} className="u hit self-start text-[13px]">
          Normalise this text
        </button>

        {normalised !== null && (
          <div className="flex flex-col gap-1.5 p-3 rounded-md border border-(--hairline) bg-(--surface)">
            <div className="flex justify-between items-baseline gap-3">
              <span className="text-[13px] font-medium text-(--foreground)">Normalised</span>
              <button
                type="button"
                className="u hit text-[13px]"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(normalised);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2000);
                  } catch {
                    // Clipboard blocked: the text is still there to select.
                  }
                }}
              >
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
            <p className={`m-0 text-[14px] text-(--foreground) ${langText}`}>{normalised}</p>
          </div>
        )}
      </Block>

      <Note label="About the check.">
        It looks only at letters, not at the language: text with no ɛ or ɔ, such as Pidgin or English, reads as
        informal ASCII.
      </Note>
    </Panel>
  );
}
