"use client";

import { useId } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { continuumVarieties, continuumMorphSamples, tonalMinimalPairs } from "@/lib/constants/lab-data";
import { describeContour } from "../_lib/contour";
import { playTone, toneContour } from "../_lib/continuum";
import { usePanelBridge } from "../_lib/panel-bridge";
import { Panel, Block, ChoiceGroup, Meta, Note, langText } from "./ui";

/**
 * Station 2: one word morphing along the continuum, and Akan tone pairs you can
 * play. Its choices (variety, word, IPA, tone) are shared with the 3D exhibit
 * through usePanelBridge("continuum"): change one and the other follows.
 */
export default function ContinuumExplorer() {
  const [bridge, setBridge] = usePanelBridge("continuum");
  const reduceMotion = useReducedMotion();
  const sliderId = useId();

  const varietyIndex = Math.max(0, continuumVarieties.findIndex((v) => v.id === bridge.variety));
  const setVarietyIndex = (i: number) => setBridge({ variety: continuumVarieties[i].id });
  const sampleId = bridge.word;
  const setSampleId = (word: string) => setBridge({ word });
  const showIPA = bridge.ipa;
  const setShowIPA = (ipa: boolean) => setBridge({ ipa });

  const variety = continuumVarieties[varietyIndex];
  const sample = continuumMorphSamples.find((s) => s.id === sampleId) ?? continuumMorphSamples[0];
  const form = sample[variety.id];

  return (
    <Panel>
      <Block title="Word">
        <ChoiceGroup
          label="Word to follow along the continuum"
          options={continuumMorphSamples.map((s) => ({ value: s.id, label: s.english }))}
          value={sampleId}
          onChange={setSampleId}
        />
      </Block>

      <Block
        title="Variety"
        aside={
          <Meta>
            {varietyIndex + 1} / {continuumVarieties.length}
          </Meta>
        }
      >
        <label htmlFor={sliderId} className="sr-only">
          Position on the dialect continuum
        </label>
        <input
          id={sliderId}
          type="range"
          min={0}
          max={continuumVarieties.length - 1}
          step={1}
          value={varietyIndex}
          aria-valuetext={variety.label}
          onChange={(e) => setVarietyIndex(Number(e.target.value))}
          className="lab-range w-full accent-(--foreground) cursor-pointer"
        />
        {/* Clickable stop names. The slider is the keyboard control, so these stay out of the tab order. */}
        <div className="grid grid-cols-5 -mt-1" aria-hidden="true">
          {continuumVarieties.map((v, i) => (
            <button
              key={v.id}
              type="button"
              tabIndex={-1}
              onClick={() => setVarietyIndex(i)}
              className={`text-[12px] cursor-pointer ${
                i === 0 ? "text-left" : i === continuumVarieties.length - 1 ? "text-right" : "text-center"
              } ${i === varietyIndex ? "text-(--foreground) font-medium" : "text-(--muted)"}`}
            >
              {v.short}
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-0.5 text-[13px]">
          <p className="m-0">
            <span className="font-medium text-(--foreground)">{variety.label}</span>{" "}
            <Meta>ISO {variety.isoCode}</Meta>
          </p>
          <p className="m-0">
            {variety.region}. {variety.subfamily}.
          </p>
          <p className="m-0 text-(--muted)">{variety.keyShift}</p>
        </div>
      </Block>

      <div className="flex flex-col gap-3 py-6 px-4 rounded-md border border-(--hairline) bg-(--surface) text-center">
        <p className="m-0 text-[12px] text-(--muted)">
          &ldquo;{sample.english}&rdquo; in {variety.label}
        </p>
        <div aria-live="polite" aria-atomic="true">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={`${sample.id}-${variety.id}`}
              initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
              transition={{ duration: reduceMotion ? 0.1 : 0.18, ease: "easeOut" }}
              className="flex flex-col gap-1.5"
            >
              <p
                lang={variety.lang}
                className={`m-0 text-[28px] @md:text-[36px] leading-[1.2] text-(--foreground) ${langText}`}
              >
                {form.text}
              </p>
              {showIPA && <p className={`m-0 text-[14px] text-(--body) ${langText}`}>{form.ipa}</p>}
              <p className="m-0 text-[13px] text-(--muted)">Gloss: {form.gloss}</p>
            </motion.div>
          </AnimatePresence>
        </div>
        <label className="hit self-center gap-2 text-[13px] cursor-pointer">
          <input
            type="checkbox"
            checked={showIPA}
            onChange={(e) => setShowIPA(e.target.checked)}
            className="accent-(--foreground)"
          />
          Show IPA
        </label>
      </div>

      <Note label={`${sample.phonologicalMechanism}.`}>{sample.linguisticRule}</Note>

      <TonePairs />
    </Panel>
  );
}

/** The smoothed pitch contour as a line (the shape the ribbon and the sound follow). 0..1 pitch maps bottom..top. */
function contourPoints(curve: readonly number[], width: number, height: number, pad: number) {
  return curve
    .map((level, i) => {
      const x = pad + (i / Math.max(curve.length - 1, 1)) * (width - pad * 2);
      const y = height - pad - level * (height - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}

function TonePairs() {
  const [bridge] = usePanelBridge("continuum");
  const active = tonalMinimalPairs.find((p) => p.word === bridge.tone) ?? tonalMinimalPairs[0];
  const playing = bridge.playing?.tone ?? null;
  const play = (word: string) => void playTone(word);
  const description = describeContour(active.pitchCurve, active.toneMelody);

  return (
    <Block title="Tone pairs">
      <p className="m-0 text-[13px]">
        Akan uses level tones (High, Low, Downstep): the same syllables mean different things at different
        pitches. Choose a word to hear its contour.
      </p>

      <ul className="m-0 p-0 list-none grid gap-1.5 @md:grid-cols-2">
        {tonalMinimalPairs.map((pair) => {
          const chosen = pair.word === active.word;
          const melody = pair.toneMelody.match(/\(([HL]+)\)/)?.[1] ?? pair.toneMelody;
          return (
            <li key={pair.word}>
              <button
                type="button"
                aria-pressed={chosen}
                onClick={() => play(pair.word)}
                className={`w-full grid grid-cols-[minmax(0,1fr)_56px] items-center gap-3 px-3 py-2 rounded-md border text-left cursor-pointer transition-colors duration-150 ${
                  chosen
                    ? "border-(--foreground) bg-(--surface)"
                    : "border-(--hairline) bg-(--surface) hover:border-(--control-line)"
                }`}
              >
                <span className="flex flex-col min-w-0">
                  <span className="flex items-baseline gap-2">
                    <span lang="tw" className={`text-[15px] text-(--foreground) ${langText}`}>
                      {pair.word}
                    </span>
                    <Meta>{melody}</Meta>
                  </span>
                  <span className="text-[12px] text-(--muted) truncate">{pair.gloss}</span>
                  {/* The name starts with what's printed (so "click pàpá" works by voice), then says what the drawing shows. */}
                  <span className="sr-only">
                    , {describeContour(pair.pitchCurve, pair.toneMelody).toLowerCase()}. Play
                  </span>
                </span>
                <svg viewBox="0 0 56 24" className="w-14 h-6 text-(--foreground)" aria-hidden="true">
                  <polyline
                    points={contourPoints(toneContour(pair.word), 56, 24, 3)}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={playing === pair.word ? 3 : 1.75}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
            </li>
          );
        })}
      </ul>

      <figure className="m-0 flex flex-col gap-2 p-3 rounded-md border border-(--hairline) bg-(--surface)">
        <figcaption className="flex justify-between items-baseline gap-3 flex-wrap text-[13px]">
          <span>
            Pitch of{" "}
            <span lang="tw" className={`text-(--foreground) ${langText}`}>
              {active.word}
            </span>{" "}
            <span className={langText}>{active.ipa}</span>
          </span>
          <Meta>{active.toneMelody}</Meta>
        </figcaption>
        <svg
          viewBox="0 0 400 80"
          className="w-full h-20 text-(--foreground)"
          role="img"
          aria-label={`Pitch of ${active.word}: ${description.toLowerCase()}`}
        >
          <line x1="0" y1="12" x2="400" y2="12" stroke="var(--hairline)" strokeWidth="1" />
          <line x1="0" y1="68" x2="400" y2="68" stroke="var(--hairline)" strokeWidth="1" />
          <text x="0" y="9" fontSize="10" fill="var(--muted)" fontFamily="var(--font-mono)">
            High
          </text>
          <text x="0" y="79" fontSize="10" fill="var(--muted)" fontFamily="var(--font-mono)">
            Low
          </text>
          <polyline
            points={contourPoints(toneContour(active.word), 400, 80, 12)}
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <p className="m-0 text-[14px] font-medium text-(--foreground)">{description}</p>
        <p className="m-0 text-[13px]">{active.description}</p>
        <button type="button" onClick={() => play(active.word)} className="u hit self-start text-[13px]">
          <span aria-live="polite">{playing === active.word ? "Playing…" : `Play ${active.word}`}</span>
        </button>
      </figure>
    </Block>
  );
}
