"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { tokenTaxSamples } from "@/lib/constants/lab-data";
import { useBridgeStore, usePanelBridge, type BridgeSchema } from "../_lib/panel-bridge";
import { blockText, describeToken, tokenModels, tokenRows, tokenTip, type TokenBlock, type TokenModel } from "../_lib/tokens";
import { usePanelPlace } from "./panel-place";
import { Panel, Block, ChoiceGroup, Meta, Note, langText, meaningText, type Meaning } from "./ui";

/** How much longer than English a token count is, and what that means. */
function inflationMeaning(ratio: number): Meaning {
  if (ratio <= 1.25) return "ok";
  if (ratio <= 2) return "warning";
  return "error";
}

type Focus = BridgeSchema["token-tax"]["focus"];
type Row = "english" | "akan";

const blockBase = `inline-flex items-center px-1.5 py-0.5 rounded-[3px] border text-[12px] leading-[1.35] whitespace-pre cursor-default ${langText}`;

/**
 * One row's tokens as a list box: Tab reaches it once; the arrow keys, Home and
 * End move through its tokens. Pointing at or focusing a token lifts its block
 * on the 3D table; on the classic page a tooltip shows its text and byte count.
 */
function TokenList({
  row,
  name,
  blocks,
  focus,
  setFocus,
}: {
  row: Row;
  name: string;
  blocks: TokenBlock[];
  focus: Focus;
  setFocus: (focus: Focus) => void;
}) {
  const place = usePanelPlace();
  const [active, setActive] = useState(0);
  const options = useRef<(HTMLLIElement | null)[]>([]);
  const list = useRef<HTMLUListElement>(null);
  const domFocused = useRef<number | null>(null);
  const focusedHere = focus && focus.row === row ? focus.index : null;

  // A new sentence or tokenizer: start again at the first token.
  const identity = blocks.map((b) => b.text).join("\u0000");
  useEffect(() => setActive(0), [identity]);

  const move = (index: number) => {
    const i = Math.max(0, Math.min(blocks.length - 1, index));
    setActive(i);
    options.current[i]?.focus();
  };
  const onKeyDown = (e: KeyboardEvent<HTMLUListElement>) => {
    const keys: Record<string, number> = {
      ArrowRight: active + 1,
      ArrowDown: active + 1,
      ArrowLeft: active - 1,
      ArrowUp: active - 1,
      Home: 0,
      End: blocks.length - 1,
    };
    if (!(e.key in keys)) return;
    e.preventDefault();
    move(keys[e.key]);
  };

  // The tooltip on the classic page, above the token. In 3D it is drawn at the lifted block instead.
  const tipFor = place === "classic" && focusedHere !== null ? blocks[focusedHere] : null;
  const tipEl = focusedHere !== null ? options.current[focusedHere] : null;

  return (
    <div className="relative">
      <ul
        ref={list}
        role="listbox"
        aria-label={`${name}, ${blocks.length}`}
        aria-orientation="horizontal"
        className="m-0 p-0 list-none flex flex-wrap gap-1"
        onKeyDown={onKeyDown}
        onBlur={(e) => {
          if (list.current?.contains(e.relatedTarget as Node | null)) return;
          domFocused.current = null;
          const now = useBridgeStore.getState().state["token-tax"].focus;
          if (now?.row === row && now.from === "panel") setFocus(null);
        }}
        onMouseLeave={() => {
          // Back to the focused token, if any; otherwise nothing is pointed at.
          if (domFocused.current !== null) setFocus({ row, index: domFocused.current, from: "panel" });
          else {
            const now = useBridgeStore.getState().state["token-tax"].focus;
            if (now?.row === row && now.from === "panel") setFocus(null);
          }
        }}
      >
        {blocks.map((b, i) => {
          const lifted = focusedHere === i;
          return (
            <li
              key={i}
              ref={(el) => {
                options.current[i] = el;
              }}
              role="option"
              aria-selected={lifted}
              aria-label={describeToken(b)}
              tabIndex={i === active ? 0 : -1}
              onFocus={() => {
                domFocused.current = i;
                setActive(i);
                setFocus({ row, index: i, from: "panel" });
              }}
              onMouseEnter={() => setFocus({ row, index: i, from: "panel" })}
              className={`${blockBase} ${
                b.kind === "fragment"
                  ? "border-(--error) text-(--error) bg-(--surface)"
                  : b.group
                    ? "border-(--hairline) text-(--muted) bg-(--surface)"
                    : "border-(--hairline) text-(--foreground) bg-(--surface)"
              } ${lifted ? "outline-2 outline-(--foreground) outline-offset-1 -translate-y-0.5" : ""}`}
            >
              {blockText(b)}
            </li>
          );
        })}
      </ul>
      {tipFor && tipEl && (
        <div
          aria-hidden="true"
          className="lab-token-tip"
          style={{ left: tipEl.offsetLeft + tipEl.offsetWidth / 2, top: tipEl.offsetTop }}
        >
          <span className={langText}>{tokenTip(tipFor)}</span>
        </div>
      )}
    </div>
  );
}

/**
 * Station 3: the same sentence cut into tokens, English against the chosen
 * tokenizer. The sentence, the tokenizer and the token pointed at are shared
 * with the 3D table (usePanelBridge "token-tax").
 */
export default function TokenizerInspector() {
  const [bridge, setBridge] = usePanelBridge("token-tax");
  const sample = tokenTaxSamples.find((s) => s.id === bridge.sentence) ?? tokenTaxSamples[0];
  const model = tokenModels.find((m) => m.id === bridge.model) ?? tokenModels[0];
  const rows = tokenRows(sample, model.id);
  const setFocus = (focus: Focus) => setBridge({ focus });

  // Leaving the station: nothing stays lifted.
  useEffect(
    () => () => {
      const store = useBridgeStore.getState();
      if (store.state["token-tax"].focus?.from === "panel") store.patch("token-tax", { focus: null });
    },
    [],
  );

  const fragments = rows.akan.filter((b) => b.kind === "fragment").length;
  const longLetters = rows.akan.filter((b) => b.group && b.group.part === 0).length;
  const explanation =
    model.id === "gpt4o" ? sample.gpt4o.explanation : model.id === "llama3" ? sample.llama3.explanation : sample.byteLevel.benefit;
  const lang = sample.category === "nzema" ? "nzi" : sample.category === "pidgin" ? "gpe" : "tw";

  return (
    <Panel>
      <Block title="Sentence">
        <ChoiceGroup
          label="Sentence to tokenize"
          options={tokenTaxSamples.map((s) => ({ value: s.id, label: s.language }))}
          value={sample.id}
          onChange={(sentence) => setBridge({ sentence, focus: null })}
        />
        <div className="flex flex-col gap-1 mt-1">
          <p className="m-0 text-[13px] text-(--muted)">{sample.title}</p>
          <p className={`m-0 text-[15px] text-(--foreground) ${langText}`} lang={lang}>
            {sample.inputText}
          </p>
          <p className="m-0 text-[13px]">&ldquo;{sample.englishTranslation}&rdquo;</p>
        </div>
      </Block>

      <Block title="Tokenizer">
        <ChoiceGroup<TokenModel>
          label="Tokenizer for the sentence"
          options={tokenModels.map((m) => ({ value: m.id, label: m.name }))}
          value={model.id}
          onChange={(id) => setBridge({ model: id, focus: null })}
        />
        <p className="m-0 text-[13px] text-(--muted)">{model.detail}</p>
      </Block>

      <Block title="Tokens">
        <p className="m-0 text-[13px]">
          One block is one token. A token costs the same compute and API money whatever it holds, so a longer row is a
          higher bill for the same meaning. Point at a token, or move through a row with the arrow keys, to see it.
        </p>
        <div className="flex flex-col gap-1.5">
          <p className="m-0 flex justify-between items-baseline gap-3 flex-wrap">
            <span>
              <span className="font-medium text-(--foreground)">English</span> <Meta>the translation, for reference</Meta>
            </span>
            <Meta>{rows.english.length} tokens · 1.0×</Meta>
          </p>
          <TokenList row="english" name="English tokens" blocks={rows.english} focus={bridge.focus} setFocus={setFocus} />
        </div>
        <div className="flex flex-col gap-1.5 pt-3 border-t border-(--hairline)">
          <p className="m-0 flex justify-between items-baseline gap-3 flex-wrap">
            <span>
              <span className="font-medium text-(--foreground)">{model.name}</span> <Meta>{sample.language}</Meta>
            </span>
            <span className="font-mono text-[12px] text-(--muted)">
              {rows.akan.length} {rows.unit} ·{" "}
              <span className={model.id === "bytes" ? undefined : meaningText[inflationMeaning(rows.ratio)]}>
                {rows.ratio.toFixed(1)}× English
              </span>
            </span>
          </p>
          <TokenList
            row="akan"
            name={`${model.name} ${rows.unit}`}
            blocks={rows.akan}
            focus={bridge.focus}
            setFocus={setFocus}
          />
          {fragments > 0 && (
            <p className="m-0 text-[13px] text-(--error)">
              {fragments} {fragments === 1 ? "token is" : "tokens are"} part of a split letter, outlined in red
            </p>
          )}
          {longLetters > 0 && (
            <p className="m-0 text-[13px] text-(--muted)">
              {longLetters} {longLetters === 1 ? "letter takes" : "letters take"} two bytes, shown grey; on the table each
              is one block cut into slices.
            </p>
          )}
          <p className="m-0 text-[13px]">{explanation}</p>
        </div>
      </Block>

      <Block title="Every tokenizer, this sentence">
        <table className="w-full border-collapse text-[13px]">
          <caption className="sr-only">Blocks for this sentence with each tokenizer, against English</caption>
          <thead>
            <tr className="border-b border-(--hairline) text-left">
              <th scope="col" className="py-1.5 font-medium text-(--muted)">
                Tokenizer
              </th>
              <th scope="col" className="py-1.5 font-medium text-(--muted) text-right">
                Blocks
              </th>
              <th scope="col" className="py-1.5 font-medium text-(--muted) text-right">
                × English
              </th>
            </tr>
          </thead>
          <tbody>
            {tokenModels.map((m) => {
              const r = tokenRows(sample, m.id);
              return (
                <tr key={m.id} className="border-b border-(--hairline)">
                  <th
                    scope="row"
                    className={`py-1.5 text-left font-normal ${m.id === model.id ? "text-(--foreground) font-medium" : ""}`}
                  >
                    {m.name}
                  </th>
                  <td className="py-1.5 text-right font-mono text-[12px]">
                    {r.akan.length} {r.unit}
                  </td>
                  <td
                    className={`py-1.5 text-right font-mono text-[12px] ${m.id === "bytes" ? "" : meaningText[inflationMeaning(r.ratio)]}`}
                  >
                    {r.ratio.toFixed(1)}×
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Block>

      <Note label="How the ratio is worked out.">
        Blocks in the row divided by tokens in the English translation of the same sentence. Green is close to English
        (up to 1.25×), orange up to 2×, red beyond. Bytes aren’t coloured: a byte model reads every language in bytes,
        so its rows are long by design.
      </Note>
    </Panel>
  );
}
