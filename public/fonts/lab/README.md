# Font for the 3D lab

`NotoSans-Lab-Regular.woff` is Noto Sans Regular, version 2.015, by the Noto Project
Authors, reduced to the characters the lab uses. It is licensed under the SIL Open Font
License 1.1; the full licence is in `OFL.txt`. Noto Sans has no Reserved Font Name, so the
reduced file keeps its name.

- Source: `NotoSans-Regular.ttf` (unhinted) from
  https://github.com/notofonts/notofonts.github.io/tree/main/fonts/NotoSans/unhinted/ttf
- Reduced with fontTools `pyftsubset` 4.69, kept as WOFF 1 because troika-three-text
  (behind drei `<Text>`) cannot read WOFF 2.
- Kept: Basic Latin, Latin-1, Latin Extended A and B, IPA Extensions, Spacing Modifier
  Letters, Combining Diacritical Marks (and Supplement), Greek, Phonetic Extensions, Latin
  Extended Additional, General Punctuation, currency signs, a few arrows and math signs,
  and the dotted circle. Layout features: kern, mark, mkmk, ccmp, locl, liga. That covers
  Ɛ ɛ Ɔ ɔ Ŋ ŋ, tone marks over any vowel (ɛ́, ɔ̀), and the IPA and lookalike letters the
  lab shows.

## MSDF atlas for the VR panels

`NotoSans-Lab-msdf.json` is the same font as an MSDF atlas, for the text on the floating
station panels in VR and VR Preview (drawn with `@react-three/uikit`, which needs MSDF fonts).
The atlas PNG is inlined in the JSON as a data URL, so it is one request and one texture.

- Made from `NotoSans-Lab-Regular.woff` (unpacked to TTF) with `@zappar/msdf-generator` 1.2.4,
  the generator uikit itself uses: font size 56, field range 5, a 1024×512 page, overlaps fixed.
- Characters: everything in `src/lib/constants/lab-data.ts` and `src/app/lab/_lib/stations.ts`,
  plus ASCII and common punctuation, where the font has a glyph (125 characters). uikit does no
  text shaping, so combining marks are left out; the panels drop the IPA tie bar (U+0361).
- To add characters, regenerate it the same way with the new text included.
