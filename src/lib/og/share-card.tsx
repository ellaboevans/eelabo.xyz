import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { SIGNATURE_STROKES, SIGNATURE_VIEWBOX } from "@/lib/signature-strokes";

/**
 * The picture shown when a page is shared (X, LinkedIn, WhatsApp): the signature
 * and the Ghana flag over a soft sky with clouds, a headline under them, and the
 * address at the foot. Every page's share image is made here, so they match.
 *
 * The sky is a picture (assets/sky.jpg): the renderer can't blur, so the clouds
 * are drawn once ahead of time. Geist comes as .ttf files, the format it reads.
 */

export const OG_SIZE = { width: 1200, height: 630 };
export const OG_TYPE = "image/png";

const ASSETS = join(process.cwd(), "src", "lib", "og", "assets");
let assets: Promise<[Buffer, Buffer, string]> | null = null;
const load = () =>
  (assets ??= Promise.all([
    readFile(join(ASSETS, "Geist-Medium.ttf")),
    readFile(join(ASSETS, "GeistMono-Regular.ttf")),
    readFile(join(ASSETS, "sky.jpg")).then((b) => `data:image/jpeg;base64,${b.toString("base64")}`),
  ]));

const INK = "#111111";
const SIG_WIDTH = 360;
const [, , vbW, vbH] = SIGNATURE_VIEWBOX.split(" ").map(Number);

/** A headline sized to its length: short ones big, long post titles smaller, never past three lines. */
function headlineSize(text: string) {
  const n = text.length;
  return n <= 36 ? 54 : n <= 64 ? 48 : n <= 96 ? 42 : 36;
}

const truncate = (text: string, max: number) => (text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`);

export async function shareCard({ headline, footer }: { headline: string | string[]; footer: string }) {
  const [geist, geistMono, sky] = await load();
  const lines = Array.isArray(headline) ? headline : [truncate(headline, 110)];
  const size = headlineSize(lines.join(" "));

  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", position: "relative", fontFamily: "Geist", color: INK }}>
      {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text */}
      <img src={sky} width={1200} height={630} style={{ position: "absolute", top: 0, left: 0 }} />
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          width: 1200,
          height: 630,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 34,
          padding: "0 110px 92px",
        }}
      >
        <div style={{ display: "flex", alignItems: "flex-end", gap: 16 }}>
          <svg width={SIG_WIDTH} height={(SIG_WIDTH * vbH) / vbW} viewBox={SIGNATURE_VIEWBOX} fill="none">
            {SIGNATURE_STROKES.map((s, i) => (
              <path key={i} d={s.d} stroke={INK} strokeWidth={58} strokeLinecap="round" strokeLinejoin="round" />
            ))}
          </svg>
          <svg width={42} height={28} viewBox="0 0 18 12" style={{ marginBottom: 26, borderRadius: 2 }}>
            <rect width="18" height="4" fill="#CE1126" />
            <rect y="4" width="18" height="4" fill="#FCD116" />
            <rect y="8" width="18" height="4" fill="#006B3F" />
            <path fill="#000" d="M9 4.25l.47 1.45h1.52l-1.23.9.47 1.45L9 7.15l-1.23.9.47-1.45-1.23-.9h1.52z" />
          </svg>
        </div>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", fontSize: size, lineHeight: 1.1, maxWidth: 980 }}>
          {lines.map((line, i) => (
            // The renderer sizes a word without the font's kerning but draws it
            // with kerning, leaving gaps after long words ("Product  While"). So
            // each letter is placed on its own, and words get an even gap.
            <div key={i} style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", columnGap: size * 0.26 }}>
              {line.split(/\s+/).map((word, j) => (
                <div key={j} style={{ display: "flex" }}>
                  {Array.from(word).map((ch, k) => (
                    <span key={k} style={{ marginRight: -0.018 * size }}>
                      {ch}
                    </span>
                  ))}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 34,
          display: "flex",
          justifyContent: "center",
          fontFamily: "Geist Mono",
          fontSize: 20,
          color: "#1d2c3c",
        }}
      >
        {footer}
      </div>
    </div>,
    {
      ...OG_SIZE,
      fonts: [
        { name: "Geist", data: geist, weight: 500, style: "normal" },
        { name: "Geist Mono", data: geistMono, weight: 400, style: "normal" },
      ],
    },
  );
}
