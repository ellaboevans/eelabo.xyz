"use client";

import type { ReactNode } from "react";
import { Container, Text } from "@react-three/uikit";
import {
  continuumMorphSamples,
  continuumVarieties,
  corpusSamples,
  dialectContinuumData,
  doctoralInquiries,
  labContact,
  labManifesto,
  orthographyPresets,
  researchKeyFindings,
  tokenTaxSamples,
  tonalMinimalPairs,
} from "@/lib/constants/lab-data";
import { usePanelBridge, type FindingKey } from "../../_lib/panel-bridge";
import { stations } from "../../_lib/stations";
import { conceptShown, lexiconCategories, lexiconColumns } from "../../_lib/lexicon";
import { corpusMatches, corpusVarieties, varietyNames, type VarietyFilter } from "../../_lib/corpus";
import { analyse } from "../../_lib/orthography";
import { playTone } from "../../_lib/continuum";
import { tokenModels, tokenRows } from "../../_lib/tokens";
import { FLOOR_Y } from "../layout";
import { HOVER, INK, MEANING, MUTED, PAPER } from "../theme";
import { markGaze } from "./gaze";
import { standingSpot } from "./walk-space";

/**
 * A station's panel floating in the gallery, for VR and VR Preview: drawn with
 * @react-three/uikit, so its text is crisp MSDF (in the lab's Noto Sans, with
 * ɛ and ɔ) and its buttons take a controller's ray, a pinch, the gaze, a click
 * or a tap alike. It carries the station's choices and the words that go with
 * them; the full panel, with everything, stays in the HTML beside or below.
 *
 * Why uikit and not drei's <Html>: measured in VR Preview at the Lexicon, the
 * uikit panel costs 2 draw calls (21 against 19) and no measurable frame time.
 * <Html> costs no draw calls but can't be used: DOM isn't drawn into a headset's
 * frames, a gaze or controller ray can't press DOM buttons, and it draws over
 * the scene rather than inside it.
 *
 * It stands 1.3 m from the station's standing spot, 24° to the right of
 * straight ahead so it leaves most of the exhibit in view (and stays inside a
 * 90° view), its top edge at 1.8 m (its centre near 1.5 m), turned to face the spot.
 */

/**
 * `top` is the height of the panel's top edge. Panels are hung from the top, not
 * centred: choosing something can change how tall a panel is, and a centred one
 * would shift its buttons out from under the gaze. A typical panel (about 0.6 m
 * tall) has its centre near 1.5 m.
 */
export const PANEL = { distance: 1.3, top: 1.8, angle: (24 * Math.PI) / 180, widthPx: 680 };
/** One uikit pixel is a millimetre: 22 px text at 1.3 m is about a degree, comfortably readable in a headset. */
const PIXEL = 0.001;
const FONTS = { lab: { normal: "/fonts/lab/NotoSans-Lab-msdf.json" } };

const pad = (n: number) => String(n).padStart(2, "0");
/** uikit doesn't shape text, so a combining mark would sit apart from its letter: the IPA tie bar is left out. */
const plain = (text: string) => text.replace(/͡/g, "");

/** Where the panel for a station stands, and how it turns. */
export function panelPlace(index: number): { position: [number, number, number]; rotationY: number } {
  const spot = standingSpot(index);
  // The camera at `spot.yaw` looks along (-sin yaw, -cos yaw); the panel is turned `angle` to its right.
  const a = spot.yaw - PANEL.angle;
  const x = spot.floor.x - Math.sin(a) * PANEL.distance;
  const z = spot.floor.z - Math.cos(a) * PANEL.distance;
  return { position: [x, FLOOR_Y + PANEL.top, z], rotationY: a };
}

/* ------------------------------------------------------------------------ */
/* Building blocks                                                           */
/* ------------------------------------------------------------------------ */

function Choice({ chosen, onSelect, children }: { chosen: boolean; onSelect: () => void; children: string }) {
  return (
    <Container
      ref={(c) => markGaze(c, { kind: "button" })}
      flexShrink={0}
      paddingX={16}
      paddingY={9}
      borderRadius={10}
      borderWidth={2}
      borderColor={INK}
      backgroundColor={chosen ? INK : PAPER}
      hover={{ backgroundColor: chosen ? INK : HOVER }}
      cursor="pointer"
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
    >
      <Text fontSize={21} color={chosen ? PAPER : INK}>
        {plain(children)}
      </Text>
    </Container>
  );
}

function Choices({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Container flexDirection="column" gap={10}>
      <Text fontSize={18} color={MUTED}>
        {label}
      </Text>
      <Container flexDirection="row" flexWrap="wrap" gap={8}>
        {children}
      </Container>
    </Container>
  );
}

function Body({ children, color = INK, size = 21 }: { children: string; color?: string; size?: number }) {
  return (
    <Text fontSize={size} lineHeight={1.4} color={color}>
      {plain(children)}
    </Text>
  );
}

/* ------------------------------------------------------------------------ */
/* Each station's content                                                    */
/* ------------------------------------------------------------------------ */

function FoyerContent({ onGo }: { onGo: (index: number) => void }) {
  return (
    <>
      <Body>{labManifesto.subtitle}</Body>
      <Container flexDirection="column" gap={6}>
        {labManifesto.focusAreas.map((a) => (
          <Body key={a.title} color={MUTED}>{`· ${a.title}`}</Body>
        ))}
      </Container>
      <Container flexDirection="row">
        <Choice chosen={false} onSelect={() => onGo(1)}>
          Start the tour: 02 Continuum
        </Choice>
      </Container>
    </>
  );
}

function ContinuumContent() {
  const [bridge, setBridge] = usePanelBridge("continuum");
  const sample = continuumMorphSamples.find((s) => s.id === bridge.word) ?? continuumMorphSamples[0];
  const form = sample[bridge.variety];
  const variety = continuumVarieties.find((v) => v.id === bridge.variety)!;
  return (
    <>
      <Choices label="Word">
        {continuumMorphSamples.map((s) => (
          <Choice key={s.id} chosen={s.id === bridge.word} onSelect={() => setBridge({ word: s.id })}>
            {s.english}
          </Choice>
        ))}
      </Choices>
      <Choices label="Variety">
        {continuumVarieties.map((v) => (
          <Choice key={v.id} chosen={v.id === bridge.variety} onSelect={() => setBridge({ variety: v.id })}>
            {v.short}
          </Choice>
        ))}
      </Choices>
      <Container flexDirection="column" gap={4}>
        <Text fontSize={40}>{plain(form.text)}</Text>
        <Body color={MUTED}>{`${form.ipa} · ${variety.label}`}</Body>
      </Container>
      <Choices label="Tone pairs: play one">
        {tonalMinimalPairs.map((p) => (
          <Choice key={p.word} chosen={bridge.playing?.tone === p.word} onSelect={() => void playTone(p.word)}>
            {`${p.word} · ${p.gloss}`}
          </Choice>
        ))}
      </Choices>
    </>
  );
}

function TokenTaxContent() {
  const [bridge, setBridge] = usePanelBridge("token-tax");
  const sample = tokenTaxSamples.find((s) => s.id === bridge.sentence) ?? tokenTaxSamples[0];
  const rows = tokenRows(sample, bridge.model);
  const unit = tokenModels.find((m) => m.id === bridge.model)?.unit ?? "tokens";
  return (
    <>
      <Choices label="Sentence">
        {tokenTaxSamples.map((s) => (
          <Choice key={s.id} chosen={s.id === bridge.sentence} onSelect={() => setBridge({ sentence: s.id, focus: null })}>
            {s.language}
          </Choice>
        ))}
      </Choices>
      <Choices label="Tokenizer">
        {tokenModels.map((m) => (
          <Choice key={m.id} chosen={m.id === bridge.model} onSelect={() => setBridge({ model: m.id, focus: null })}>
            {m.name}
          </Choice>
        ))}
      </Choices>
      <Body>{sample.inputText}</Body>
      <Body color={MEANING.error}>{`${rows.akan.length} ${unit} against ${rows.english.length} for the English: ${rows.ratio.toFixed(1)}×`}</Body>
    </>
  );
}

function OrthographyContent() {
  const [bridge, setBridge] = usePanelBridge("orthography");
  const { risk } = analyse(bridge.text);
  const colour = risk === "Low" ? MEANING.ok : risk === "Moderate" ? MEANING.warning : MEANING.error;
  return (
    <>
      <Choices label="Load a sample">
        {orthographyPresets.map((p, i) => (
          <Choice key={p.label} chosen={bridge.preset === i} onSelect={() => setBridge({ preset: i, text: p.text })}>
            {p.short}
          </Choice>
        ))}
      </Choices>
      <Body>{bridge.text}</Body>
      <Body color={colour}>{`Model risk: ${risk}`}</Body>
      <Body color={MUTED} size={18}>
        To type your own text, use the panel in the page.
      </Body>
    </>
  );
}

function LexiconContent() {
  const [bridge, setBridge] = usePanelBridge("lexicon");
  const selected = dialectContinuumData.find((i) => i.english === bridge.selected);
  return (
    <>
      <Choices label="Show concepts">
        {lexiconCategories.map((c) => (
          <Choice
            key={c.value}
            chosen={c.value === bridge.category}
            onSelect={() =>
              setBridge({ category: c.value, selected: selected && conceptShown(selected, c.value) ? bridge.selected : null })
            }
          >
            {c.label}
          </Choice>
        ))}
      </Choices>
      <Choices label="Concept">
        {dialectContinuumData
          .filter((i) => conceptShown(i, bridge.category))
          .map((i) => (
            <Choice
              key={i.english}
              chosen={i.english === bridge.selected}
              onSelect={() => setBridge({ selected: i.english === bridge.selected ? null : i.english })}
            >
              {i.english}
            </Choice>
          ))}
      </Choices>
      {selected ? (
        <Container flexDirection="column" gap={6}>
          <Body>{lexiconColumns.map((c) => `${c.short}: ${selected[c.key]}`).join("   ")}</Body>
          <Body color={MUTED}>{selected.phonologicalNote ?? ""}</Body>
        </Container>
      ) : (
        <Body color={MUTED}>Choose a concept to read the sound change behind it.</Body>
      )}
    </>
  );
}

const findingKeys: (FindingKey | null)[] = ["orthography", "pidgin", "wolof", null];

function FindingsContent() {
  const [bridge, setBridge] = usePanelBridge("findings");
  return (
    <>
      {researchKeyFindings.map((f, i) => {
        const key = findingKeys[i];
        const colour = f.meaning === "score" ? MEANING.ok : f.meaning === "warning" ? MEANING.warning : MEANING.error;
        return (
          <Container key={f.label} flexDirection="row" gap={14} alignItems="center">
            <Container width={210}>
              <Text fontSize={26} color={colour}>
                {f.metric}
              </Text>
            </Container>
            <Container flexDirection="column" flexShrink={1} gap={6}>
              <Body>{f.label}</Body>
              {key && (
                <Container flexDirection="row">
                  <Choice chosen={bridge.focus === key} onSelect={() => setBridge({ focus: bridge.focus === key ? null : key })}>
                    {bridge.focus === key ? "Shown on the model" : "Show on the model"}
                  </Choice>
                </Container>
              )}
            </Container>
          </Container>
        );
      })}
      <Body color={MUTED} size={18}>
        The abstract, tables and citation are in the panel in the page.
      </Body>
    </>
  );
}

const varietyOptions: { value: VarietyFilter; label: string }[] = [
  { value: "all", label: "All" },
  ...corpusVarieties.map((v) => ({ value: v, label: varietyNames[v] })),
];

function ArchiveContent() {
  const [bridge, setBridge] = usePanelBridge("archive");
  const matches = corpusSamples.filter((s) => corpusMatches(s, bridge.variety, bridge.query));
  const open = corpusSamples.find((s) => s.id === bridge.open);
  return (
    <>
      <Choices label={`Variety · ${matches.length} of ${corpusSamples.length} sentences lit`}>
        {varietyOptions.map((o) => (
          <Choice key={o.value} chosen={o.value === bridge.variety} onSelect={() => setBridge({ variety: o.value })}>
            {o.label}
          </Choice>
        ))}
      </Choices>
      <Choices label="Read a sentence">
        {matches.map((s) => (
          <Choice key={s.id} chosen={s.id === bridge.open} onSelect={() => setBridge({ open: s.id === bridge.open ? null : s.id })}>
            {s.id}
          </Choice>
        ))}
      </Choices>
      {open ? (
        <Container flexDirection="column" gap={6}>
          <Text fontSize={26} lineHeight={1.4}>
            {plain(open.text)}
          </Text>
          <Body>{`“${open.translation}”`}</Body>
          <Body color={MUTED}>{`${open.register} · ${open.annotatorNote}`}</Body>
        </Container>
      ) : (
        <Body color={MUTED}>{bridge.query ? `Searching for “${bridge.query}”.` : "Choose a card to read it here."}</Body>
      )}
    </>
  );
}

function HorizonContent({ onContact }: { onContact: () => void }) {
  const [bridge, setBridge] = usePanelBridge("horizon");
  const door = bridge.door === null ? null : doctoralInquiries[bridge.door];
  return (
    <>
      <Choices label="Doorways">
        {doctoralInquiries.map((d, i) => (
          <Choice key={d.title} chosen={bridge.door === i} onSelect={() => setBridge({ door: bridge.door === i ? null : i })}>
            {d.short}
          </Choice>
        ))}
      </Choices>
      {door ? (
        <Container flexDirection="column" gap={6}>
          <Body>{door.title}</Body>
          <Body color={MUTED}>{door.description}</Body>
        </Container>
      ) : (
        <Body color={MUTED}>Choose a doorway to read its question.</Body>
      )}
      <Container flexDirection="row">
        <Choice chosen={false} onSelect={onContact}>
          {labContact.label}
        </Choice>
      </Container>
    </>
  );
}

/* ------------------------------------------------------------------------ */
/* The panel                                                                 */
/* ------------------------------------------------------------------------ */

export function FloatingPanel({
  index,
  onGo,
  onContact,
}: {
  index: number;
  onGo: (index: number) => void;
  onContact: () => void;
}) {
  const station = stations[index];
  const { position, rotationY } = panelPlace(index);
  let content: ReactNode = null;
  switch (station.id) {
    case "foyer":
      content = <FoyerContent onGo={onGo} />;
      break;
    case "continuum":
      content = <ContinuumContent />;
      break;
    case "token-tax":
      content = <TokenTaxContent />;
      break;
    case "orthography":
      content = <OrthographyContent />;
      break;
    case "lexicon":
      content = <LexiconContent />;
      break;
    case "findings":
      content = <FindingsContent />;
      break;
    case "archive":
      content = <ArchiveContent />;
      break;
    case "horizon":
      content = <HorizonContent onContact={onContact} />;
      break;
  }

  return (
    <group key={station.id} position={position} rotation-y={rotationY}>
      <Container
        pixelSize={PIXEL}
        anchorX="center"
        anchorY="top"
        fontFamilies={FONTS}
        fontFamily="lab"
        width={PANEL.widthPx}
        flexDirection="column"
        gap={20}
        padding={32}
        backgroundColor={PAPER}
        borderRadius={18}
        borderWidth={2}
        borderColor={INK}
        color={INK}
      >
        <Container flexDirection="column" gap={6}>
          <Text fontSize={20} color={MUTED}>
            {pad(station.order)}
          </Text>
          <Text fontSize={36}>{station.title}</Text>
          <Body color={MUTED} size={20}>
            {station.summary}
          </Body>
        </Container>
        {content}
      </Container>
    </group>
  );
}
