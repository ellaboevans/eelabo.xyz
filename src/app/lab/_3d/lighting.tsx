"use client";

import type { Tier } from "../_lib/capability";
import { ContactShadow } from "./contact-shadow";
import { BAY_DEPTH, BAY_LENGTH, FLOOR_Y, getLayout } from "./layout";
import { GROUND, SHADOW, SKY } from "./theme";

/** A white sky over paper, and one soft key light from the front right. */
export function Lights() {
  return (
    <>
      <hemisphereLight args={[SKY, GROUND, 2.6]} />
      <directionalLight position={[7, 11, 9]} intensity={0.75} />
    </>
  );
}

/**
 * Contact shadows: one in each bay where walls and plinth meet the floor, and a
 * faint one where the whole model sits on the paper. Each is baked once, since
 * nothing in the building moves. The low tier has none.
 */
export function Shadows({ tier }: { tier: Tier }) {
  const { bays, bounds } = getLayout();
  if (tier === "low") return null;
  const res = tier === "high" ? 512 : 256;
  return (
    <>
      <ContactShadow
        position={[0, 0.002, (bounds.minZ + bounds.maxZ) / 2]}
        width={bounds.maxX - bounds.minX + 2}
        height={bounds.maxZ - bounds.minZ + 2}
        resolution={res * 2}
        far={0.5}
        blur={2}
        opacity={0.22}
        color={SHADOW}
      />
      {bays.map((bay) => (
        <ContactShadow
          key={bay.index}
          position={[bay.center.x, FLOOR_Y + 0.002, bay.center.z]}
          width={BAY_DEPTH}
          height={BAY_LENGTH}
          resolution={res}
          far={1.4}
          blur={3}
          opacity={0.6}
          color={SHADOW}
        />
      ))}
    </>
  );
}
