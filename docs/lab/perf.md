# Performance of the Language Research Lab

What the lab costs to load and to draw, the budgets it is held to, and what has and has not
been measured. The numbers come from `tests/lab/perf.spec.ts` (tests P1 to P4), run by
`npm run test:lab` and printed by `node tests/lab/report.mjs`.

## Summary

| | Result | Budget |
| --- | --- | --- |
| JavaScript for the Classic page | 248 kB gzip | 260 kB |
| JavaScript the 3D views add | 456 kB gzip (Tour 375, Walk 0, VR Preview 81) | 520 kB |
| Most draw calls in one frame | 104 (Orthography, Tour, iPad) | 130 |
| Most triangles in one frame | 54,400 (Continuum, VR Preview) | 80,000 |
| Layout shift on the Classic page | 0 | 0.1 |
| Requests to other sites | 0 | 0 |
| Idle canvas | draws nothing, at every station but the one that turns on purpose | |
| Leaks | none: GPU geometries, textures and memory identical after each of six laps | |
| **Frame rate on real phones and in a headset** | **not measured** | 72 a second on Quest 3 |

Measured on Chromium, WebKit, an Android phone, an iPhone and an iPad (the last three
emulated). Firefox was not run; see [a11y.md](./a11y.md).

## Pointer rays (22 December 2026)

Each bay is one clickable group, so every pointer test against it (hover in the Tour, the gaze
in VR Preview, a controller's ray in VR) walked every triangle inside it. Now only the bay's
walls, parts with their own pointer handlers and gaze targets stop a ray
(`_3d/raycast-prune.tsx`); the gaze casts again only when the view has moved, or five times a
second while it's still; and the label readability pass reads the camera once a frame and each
label's transform once. Profiled in VR Preview at the Continuum (high tier, 2× pixel ratio,
four seconds of turning on an Apple Silicon Mac), JavaScript time fell from about 745 ms to
about 450 ms, and triangle tests no longer appear in the profile. Draw calls and triangles
drawn are unchanged.

## What can and cannot be measured here

The suite runs in headless desktop builds of each browser engine on one machine, with the
phones and the tablet emulated. That is a sound way to count what is downloaded and what is
drawn, and to prove that the canvas goes quiet and that nothing leaks, because none of those
depend on how fast the machine is.

It is **not** a way to measure frame rate. Chromium and WebKit here draw with a laptop's GPU
(or, on a machine without one, a software renderer), not with a phone's or a headset's. So
this page reports no frames-per-second figure for any real device, and the 72 frames a second
target for a Quest 3 is **not verified**. The manual checks M14 and M15 in
[devices.md](./devices.md) are how to verify it, and the last section here says what the lab
does when a device turns out to be too slow.

The timings in "The classic page" were taken on a development machine that was busy with
other work. Treat them as an upper bound, not as a benchmark.

## Budgets

The suite fails if any of these is exceeded.

| Budget | Limit | Why this number |
| --- | --- | --- |
| JavaScript for the Classic page (gzip) | 260 kB | The classic lab must stay a normal web page: no three.js, no WebGL. |
| JavaScript the 3D views add, all three together (gzip) | 520 kB | three.js, React Three Fiber, the text renderer, and the panels for VR Preview. |
| Draw calls for one frame of one station, any view | 130 | A phone's CPU can submit a few hundred a frame at 60 a second; a headset draws each one twice. |
| Triangles for one frame of one station, any view | 80,000 | Well inside what a mid-range phone draws at 60 a second. |
| Layout shift on the Classic page (CLS) | 0.1 | The "good" threshold of Core Web Vitals. |
| Requests to any other site | 0 | Fonts, models and data are all served by the site itself. |

## What each view downloads

| Project | Classic | Tour adds | Walk adds | VR Preview adds | Everything | Other sites contacted |
| --- | --- | --- | --- | --- | --- | --- |
| chromium | 248 | 375 | 0 | 81 | 704 | none |
| firefox | not run |  |  |  |  |  |
| webkit | 248 | 375 | 0 | 81 | 704 | none |
| android | 248 | 375 | 0 | 81 | 704 | none |
| iphone | 248 | 375 | 0 | 81 | 704 | none |
| ipad | 248 | 375 | 0 | 81 | 704 | none |

The Classic page loads none of the 3D code. Choosing 3D fetches it once. Walk adds nothing to
the Tour. VR Preview fetches the floating panels (drawn with `@react-three/uikit`) the first
time it opens, which is why they are loaded lazily: a visitor who only takes the Tour never
pays for them. The headset emulator used in development is never downloaded in production.

## The classic page

| Project | TTFB | FCP | LCP | CLS | Long tasks | Blocked |
| --- | --- | --- | --- | --- | --- | --- |
| chromium | 9 | 176 | 316 | 0 | 1 | 16 |
| firefox | not run |  |  |  |  |  |
| webkit | 13 | 381 | 495 | not reported | not reported | not reported |
| android | 24 | 168 | 248 | 0 | 0 | 0 |
| iphone | 28 | 418 | 629 | not reported | not reported | not reported |
| ipad | 26 | 584 | 752 | not reported | not reported | not reported |

TTFB is the server's first byte; FCP and LCP are the first and the largest paint; CLS is
layout shift; "Long tasks" and "Blocked" count main-thread tasks over 50 ms and the time they
ran past 50 ms. WebKit does not report layout shift or long tasks.

## What each station draws

Draw calls and triangles for one frame, measured by rendering the settled view eight times and
dividing (`window._lab.profile`). The same station costs different amounts in different views
because the lab hides text that would be too small to read from where the camera is, and each
piece of text is a draw call.

**Tour**

| Project | Tier | foyer | continuum | token-tax | orthography | lexicon | findings | archive | horizon |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| chromium | medium | 28 / 21.3k | 37 / 53.6k | 18 / 12.3k | 99 / 26.1k | 19 / 12.4k | 26 / 17.0k | 44 / 13.8k | 28 / 13.3k |
| firefox | not run |  |  |  |  |  |  |  |  |
| webkit | medium | 28 / 21.3k | 37 / 53.6k | 18 / 12.3k | 99 / 26.1k | 19 / 12.4k | 26 / 17.0k | 44 / 13.8k | 28 / 13.3k |
| android | low | 24 / 21.3k | 29 / 53.5k | 15 / 12.3k | 46 / 26.0k | 16 / 12.4k | 23 / 17.0k | 31 / 13.7k | 24 / 13.3k |
| iphone | low | 24 / 21.3k | 29 / 53.5k | 15 / 12.3k | 46 / 26.0k | 15 / 12.3k | 23 / 17.0k | 31 / 13.7k | 24 / 13.3k |
| ipad | medium | 29 / 21.3k | 41 / 53.6k | 46 / 12.4k | 104 / 26.2k | 67 / 13.1k | 42 / 17.1k | 44 / 13.8k | 32 / 13.4k |

**Walk**

| Project | Tier | foyer | continuum | token-tax | orthography | lexicon | findings | archive | horizon |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| chromium | medium | 19 / 20.5k | 36 / 53.6k | 51 / 12.4k | 55 / 26.1k | 18 / 12.4k | 31 / 17.0k | 33 / 13.7k | 28 / 13.3k |
| firefox | not run |  |  |  |  |  |  |  |  |
| webkit | medium | 19 / 20.5k | 36 / 53.6k | 51 / 12.4k | 55 / 26.1k | 18 / 12.4k | 31 / 17.0k | 33 / 13.7k | 28 / 13.3k |
| android | low | 17 / 20.5k | 33 / 53.6k | 36 / 12.4k | 29 / 25.2k | 15 / 12.3k | 21 / 16.2k | 31 / 13.7k | 22 / 13.2k |
| iphone | low | 15 / 20.5k | 31 / 53.5k | 14 / 12.3k | 45 / 25.9k | 14 / 12.3k | 22 / 17.0k | 30 / 13.7k | 21 / 13.2k |
| ipad | medium | 20 / 20.6k | 42 / 53.7k | 52 / 12.4k | 55 / 26.1k | 19 / 12.4k | 44 / 17.1k | 44 / 13.8k | 28 / 13.3k |

**VR Preview**

| Project | Tier | foyer | continuum | token-tax | orthography | lexicon | findings | archive | horizon |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| chromium | medium | 21 / 21.1k | 38 / 54.3k | 52 / 13.0k | 80 / 26.6k | 20 / 12.9k | 30 / 17.6k | 35 / 14.1k | 30 / 13.7k |
| firefox | not run |  |  |  |  |  |  |  |  |
| webkit | medium | 21 / 21.1k | 38 / 54.3k | 52 / 13.0k | 80 / 26.6k | 20 / 12.9k | 30 / 17.6k | 35 / 14.1k | 30 / 13.7k |
| android | low | 19 / 21.1k | 35 / 54.3k | 38 / 13.0k | 45 / 25.7k | 17 / 12.9k | 23 / 16.8k | 33 / 14.1k | 24 / 13.5k |
| iphone | low | 17 / 21.0k | 31 / 54.2k | 16 / 12.9k | 68 / 26.4k | 16 / 12.9k | 24 / 17.6k | 32 / 14.1k | 23 / 13.5k |
| ipad | medium | 22 / 21.2k | 44 / 54.4k | 54 / 13.0k | 80 / 26.6k | 21 / 13.0k | 45 / 17.7k | 45 / 14.2k | 30 / 13.7k |

Orthography is the most expensive station: three turntables, a bench of up to 64 letters and a
gauge. The Continuum has the most triangles, in its terrain. Every station is inside both budgets
in every view on every project.

## An idle canvas draws nothing

The canvas renders on demand. While something moves (the camera, a walk, an exhibit answering
a choice) it draws every frame; when the last motion ends it stops. P3 checks this at every
station in every view: after arriving, the frame counter must stand still for a second and a
half. It does, everywhere but at Orthography, where the letters turn for as long as you stay
(unless "Moving exhibits" is off in Comfort, or Reduce Motion is on: D10 and D7 in devices.md
check that the canvas then goes quiet there too).

This is what keeps a phone cool and its battery alone while someone reads a panel.

## Nothing leaks

P4 makes six laps. Each lap switches to Walk, to VR Preview and back to the Tour, visiting
four stations in each. After each lap it reads how many geometries and textures are alive on
the GPU, the JavaScript heap (only Chromium reports it), and how many canvases exist. The
last two laps must add nothing at all.

It runs with Reduce Motion, so the camera cuts between stations. With a gliding camera the
count creeps up for many laps, because a label's geometry is created the first time it is
drawn and each glide happens to pass a few more labels. That is lazy loading, bounded by the
number of labels, but it looks like a slow leak; sixteen laps on the iPhone project went from
211 to 289 in irregular steps. Cutting makes every lap draw exactly the same things, and then
the numbers do not move.

| Project | Geometries on the GPU | Textures | JS heap (MB) | Canvases |
| --- | --- | --- | --- | --- |
| chromium | 192, 192, 192, 192, 192, 192 | 21, 21, 21, 21, 21, 21 | 69, 69, 69, 69, 69, 69 | 1 |
| firefox | not run |  |  |  |
| webkit | 194, 194, 194, 194, 194, 194 | 21, 21, 21, 21, 21, 21 | not reported | 1 |
| android | 81, 81, 81, 81, 81, 81 | 3, 3, 3, 3, 3, 3 | 69, 69, 69, 69, 69, 69 | 1 |
| iphone | 55, 55, 55, 55, 55, 55 | 3, 3, 3, 3, 3, 3 | not reported | 1 |
| ipad | 251, 251, 251, 251, 251, 251 | 21, 21, 21, 21, 21, 21 | not reported | 1 |

## When a device is too slow

- **The tier steps down by itself.** Whenever the canvas draws continuously, the lab reads the
  frame rate over twelve quarter-second windows. If every window is under 40 frames a second
  (or the reading cannot finish in 8 seconds), it drops from high to medium to low. Medium
  lowers the pixel ratio from 2 to 1.5 and halves the shadows' resolution; low lowers it to
  1.25 and draws no shadows.
- **A view that never appears gives way.** If the 3D view has not drawn its first frame after
  20 seconds, the visitor is left in the Classic page with a sentence saying so.
- **Text that cannot be read is not drawn.** Each label is shown only while it would be at
  least 11 to 13 CSS pixels tall on screen (20 pixels in a headset), which removes most of the
  draw calls of the stations the camera is not at.
- **In VR the tier is capped at medium** and the session asks the headset for 72 Hz.

**23 December 2026: corridor boards.** Five "Also made here" boards stand across the corridor
from stations 1 to 5. All their plaster is one mesh and one set of lines; each picture is one
plane with a 1024px JPEG (about 290 kB for all four); captions are Labels, hidden when too small
to read. They add 0 to 2 draw calls at any station: the most in one frame is now 101 on Chrome and
106 on iPad (Orthography, Tour), within the budget of 130. P4 finds no leaks.
