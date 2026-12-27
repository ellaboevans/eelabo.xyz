"use client";

import { XRSpace, useXRInputSourceState } from "@react-three/xr";
import { Container, Text } from "@react-three/uikit";
import { stations } from "../../_lib/stations";
import { useComfort } from "../../_lib/view-mode";
import { HOVER, INK, MUTED, PAPER } from "../theme";
import { xrStore } from "./vr";
import { current as currentSong, stationOf, useRadio } from "../../_lib/radio";
import { vrStations as radioStations } from "../../_lib/audius";

/* ------------------------------------------------------------------------ */
/* The menu on the left controller or wrist                                  */
/* ------------------------------------------------------------------------ */

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * A song's name for the menu: the headset's font has Latin letters (and Akan's),
 * not every script or emoji an artist might use, so drop what it can't draw, and
 * keep it to one line.
 */
const menuText = (text: string) => {
  const clean = text.replace(/[^\u0020-\u024F\u0254\u025B\u2013\u2014\u2018-\u201D]/g, "").replace(/\s+/g, " ").trim();
  return clean.length > 42 ? `${clean.slice(0, 40)}...` : clean;
};

function MenuButton({ label, chosen = false, onSelect }: { label: string; chosen?: boolean; onSelect: () => void }) {
  return (
    <Container
      flexShrink={0}
      paddingX={12}
      paddingY={8}
      borderRadius={8}
      borderWidth={2}
      borderColor={INK}
      backgroundColor={chosen ? INK : PAPER}
      hover={{ backgroundColor: chosen ? INK : HOVER }}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
    >
      <Text fontSize={20} color={chosen ? PAPER : INK}>
        {label}
      </Text>
    </Container>
  );
}

/**
 * The eight stations, a turn either way (for hands, which have no thumbsticks),
 * the smooth-movement setting and Exit VR, on the left controller or the back of
 * the left wrist. Point the right controller at it, or touch it with a finger.
 */
export function StationMenu({
  current,
  onGo,
  onTurn,
}: {
  current: number;
  onGo: (index: number) => void;
  /** Turns about the head, by radians: the same turn the thumbstick makes. */
  onTurn: (radians: number) => void;
}) {
  const controller = useXRInputSourceState("controller", "left");
  const hand = useXRInputSourceState("hand", "left");
  const smooth = useComfort((s) => s.vrSmooth);
  const setComfort = useComfort((s) => s.set);
  const radioStation = useRadio((s) => s.station);
  const radioStatus = useRadio((s) => s.status);
  const song = useRadio((s) => currentSong(s));
  const radioOn = radioStatus === "playing" || radioStatus === "loading";
  const nextStation = () => {
    const i = radioStations.findIndex((s) => s.id === radioStation);
    void useRadio.getState().playStation(radioStations[(i + 1) % radioStations.length].id);
  };
  const space = controller?.inputSource.gripSpace ?? hand?.inputSource.hand?.get("wrist");
  if (!space) return null;
  const onHand = !controller;

  const turn = (degrees: number) => onTurn((degrees * Math.PI) / 180);

  return (
    <XRSpace space={space}>
      {/* Above the controller (or the back of the wrist), tipped towards the eyes. */}
      <group position={onHand ? [0, 0.05, 0.02] : [0, 0.07, 0.04]} rotation={[-Math.PI / 3, 0, 0]}>
        <Container
          pixelSize={0.00042}
          anchorX="center"
          anchorY="bottom"
          fontFamilies={{ lab: { normal: "/fonts/lab/NotoSans-Lab-msdf.json" } }}
          fontFamily="lab"
          width={440}
          flexDirection="column"
          gap={10}
          padding={16}
          backgroundColor={PAPER}
          borderRadius={14}
          borderWidth={2}
          borderColor={INK}
        >
          <Text fontSize={18} color={MUTED}>
            Go to a station
          </Text>
          <Container flexDirection="row" flexWrap="wrap" gap={6}>
            {stations.map((s, i) => (
              <MenuButton key={s.id} label={`${pad(s.order)} ${s.title}`} chosen={i === current} onSelect={() => onGo(i)} />
            ))}
          </Container>
          <Container flexDirection="row" flexWrap="wrap" gap={6}>
            <MenuButton label="Turn left" onSelect={() => turn(30)} />
            <MenuButton label="Turn right" onSelect={() => turn(-30)} />
            <MenuButton label={`Smooth movement: ${smooth ? "on" : "off"}`} chosen={smooth} onSelect={() => setComfort({ vrSmooth: !smooth })} />
          </Container>
          <Text fontSize={18} color={MUTED}>
            {song && radioStatus !== "idle" ? `Music: ${menuText(song.loop ? song.title : `${song.title} – ${song.artist}`)}` : "Music"}
          </Text>
          <Container flexDirection="row" flexWrap="wrap" gap={6}>
            <MenuButton label={`Station: ${stationOf(radioStation).name}`} chosen={radioOn} onSelect={nextStation} />
            <MenuButton label={radioOn ? "Pause" : "Play"} onSelect={() => useRadio.getState().toggle()} />
            {radioStatus !== "idle" && <MenuButton label="Next song" onSelect={() => useRadio.getState().next()} />}
          </Container>
          <Container flexDirection="row">
            <MenuButton label="Exit VR" onSelect={() => void xrStore.getState().session?.end()} />
          </Container>
        </Container>
      </group>
    </XRSpace>
  );
}

