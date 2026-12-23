# The lab on every device

What each kind of device gets, what was checked, and what still needs real hardware. The
evidence comes from the same suite as [a11y.md](./a11y.md) (`npm run test:lab`; the tests
named D1 to D10 are in `tests/lab/devices.spec.ts`).

## Summary

The lab starts and works on five of the six projects: desktop Chromium and WebKit, an Android
phone, an iPhone and an iPad. On each, all eight stations open in the Tour, Walk and VR
Preview, the page reflows and zooms, the fallbacks leave a working lab, and what a visitor
chooses survives every change of view, layout and station.

Three things are **not** proven here and need real hardware: Firefox (it could not be started
on this machine), Look on a real phone, and VR in a real headset. The checklist at the end
says exactly what to do for each.

## Changed on 22 December 2026

- **Phones get the classic lab only.** A phone (by user agent, or a touch screen under 600 px
  on its short side) has no way into 3D: `capability.ts` now counts `phone` with `no-webgl2` as
  a reason that rules 3D out, and the page says "The 3D lab is made for bigger screens. Open
  this page on a laptop, desktop or tablet to explore it in 3D." Tablets still get 3D. On the
  android and iphone projects the 3D tests are skipped, and D11 checks the phone behaviour, even
  for a visitor who chose a 3D mode before. The phone rows and the manual checks M3 to M9 below
  describe the lab before this change.
- **The stations rail and the station panel can be collapsed,** from toggles at the two ends of
  the top bar. The rail shrinks to its numbered stops (a stop's name shows beside it on hover or
  focus); the panel to a spine with the station's name, which opens it again on a click. The 3D
  view grows into the room. The choice is kept in this browser (`lab:panes`).
- **VR without a headset is no longer offered in development.** The Quest 3 emulator only loads
  with `?xr=emulate` on localhost, and then inside the 3D view's stage, so the top bar and the
  panels stay usable. Without a headset, VR Preview is the VR view, as on the live site.

## What each device gets

The lab decides three things from the device, once, when the page loads
(`src/app/lab/_lib/capability.ts`, `_lib/view-mode.ts`, `_3d/ui/use-lab-layout.ts`):

- **Classic or 3D to start with.** 3D, unless the browser has no WebGL2 (then Classic is the
  only view, and the page says why), or the visitor has Reduce Motion or Data Saver on, or the
  device reports 2 GB of memory or less (then Classic to start with, with the reason and a
  link into 3D). A visitor's own choice is remembered and always wins.
- **The layout** of the 3D view: a rail of stations and a side panel on a desktop; a side
  panel on a tablet held sideways; a bottom sheet on a phone or an upright tablet.
- **The quality tier:** low on phones, medium on tablets and integrated graphics, high on a
  desktop with a discrete GPU. If a full reading of the frame rate stays under 40 a second,
  the lab steps down a tier by itself.

| Project | Viewport | Layout | Switcher | Views offered | Tier | Graphics |
| --- | --- | --- | --- | --- | --- | --- |
| chromium | 1280×720 | rail | buttons | Tour, Walk, VR Preview, Classic | medium | Apple ANGLE Metal Renderer: Apple M3, Unspecif |
| firefox | not run |  |  |  |  |  |
| webkit | 1280×720 | rail | buttons | Tour, Walk, VR Preview, Classic | medium | Apple GPU |
| android | 412×839 | sheet | select | Tour, Walk, Look, VR Preview, Classic | low | Apple ANGLE Metal Renderer: Apple M3, Unspecif |
| iphone | 393×659 | sheet | select | Tour, Walk, Look, VR Preview, Classic | low | Apple GPU |
| ipad | 1194×834 | side | buttons | Tour, Walk, Look, VR Preview, Classic | medium | Apple GPU |

"Graphics" is what drew the 3D view during the tests: this laptop's GPU, for every project.
The phones and the tablet are emulated (screen, touch, pixel ratio, user agent), not real.

Look is offered only where there is a motion sensor to ask for, and VR only where the browser
says an immersive session is possible, so neither appears on a desktop without a headset.
On a phone the View switcher is a select, with Classic as a button beside it.

## What was checked on each

| Check | chromium | firefox | webkit | android | iphone | ipad |
| --- | --- | --- | --- | --- | --- | --- |
| D2 Tour: all 8 stations | pass | not run | pass | pass | pass | pass |
| D2 Walk: all 8 stations | pass | not run | pass | pass | pass | pass |
| D2 VR Preview: all 8 stations | pass | not run | pass | pass | pass | pass |
| D3 reflow at 320 px | pass | not run | pass | pass | pass | pass |
| D4 zoom | pass | not run | pass | pass | pass | pass |
| D5 no WebGL2 | pass | not run | pass | pass | pass | pass |
| D6 lost context | pass | not run | pass | pass | pass | pass |
| D7 Reduce Motion | pass | not run | pass | pass | pass | pass |
| D8 state kept | pass | not run | pass | pass | pass | pass |
| D9 look buttons | pass | not run | pass | pass | pass | pass |
| D10 stop motion | pass | not run | pass | pass | pass | pass |

D1 is the table above. Firefox was not run: Playwright's Firefox (162) cannot start on the machine this was
written on: it exits with "Could not find profile folder" for any profile, even when started by
hand, so its column says "not run". The project is in `playwright.config.ts`
and needs no changes: `npm run test:lab -- --project=firefox` on another machine or in CI
fills them in. Until then the lab is unverified in Firefox.

| Check | What it proves |
| --- | --- |
| D1 | The 3D view starts without a script error, in the layout and with the views that fit the device. |
| D2 | In Tour, Walk and VR Preview, each of the eight stations opens with its panel, the station in the address bar matches, and nothing makes the view wider than the screen. Screenshots of the Lexicon and the Horizon are kept in `test-results/lab-evidence/screens`. |
| D3 | The Classic page reflows at 320 CSS pixels wide with no sideways scrolling (WCAG 1.4.10). Only the lexicon table and the citation scroll, each inside its own region. |
| D4 | At 200% zoom (and never narrower than 320 px) the 3D view's bar still fits and the panel's controls are still there (WCAG 1.4.4). |
| D5 | With WebGL2 taken away, the page says "The 3D lab needs WebGL2, which this browser doesn't offer", there is no way into 3D to fail, the station in the address bar still opens, and its tools work. |
| D6 | If the graphics context is lost while walking, the lab falls back to Classic, says why, puts focus on that sentence with the way back into 3D next to it, and reopens in the Tour, not in the view that was running. |
| D7 | With Reduce Motion: Classic to start with, and the reason given; 3D on request; moving between stations cuts instead of gliding (no camera motion is ever started); Walk can be chosen but is not resumed on the next visit. |
| D8 | State is shared and survives: a category and a concept chosen at the Lexicon stay chosen through Walk, VR Preview and back, through four changes of window size and shape (which change the layout), through a visit to another station, into Classic, and back into 3D with a change made in Classic. |
| D9 | Looking around without dragging: the look buttons turn by 30° and tilt by 10° a press. On by default on touch screens, in Comfort otherwise. |
| D10 | The turning letters at Orthography stop when "Moving exhibits" is turned off in Comfort, after which the canvas draws nothing at all, and the choice is remembered. |

## Fixed in this phase

Found by running the suite on these devices, and fixed:

- **An iPad was treated as a phone** when its user agent contains "Mobile" (an iPad asking for
  the mobile site), so it started at the low tier. It is now recognised as a tablet first.
- **On phones the 3D view ran underneath the bottom sheet.** A third of it, and of its focus
  ring, was covered with the sheet at rest, and all of it with the sheet pulled up. The view
  now ends where the sheet's peek begins, and the sheet drops back to its peek when the view
  takes focus.
- **Safari kept the View select 22 px tall** whatever the stylesheet asked for. It is now drawn
  by the lab, 44 px tall on touch screens.
- **Safari showed only part of a focused text field** (as much as its caret needs). The search
  box and the text box now bring themselves fully into view.
- **The phone's top bar** did not fit a 320 px screen once Classic became its own button. The
  title gives way first, then the word "View" (its select keeps the name), and "Shortcuts"
  becomes "Keys".
- **Touch targets** were 22 to 36 px. All are 44 px now on touch screens; see a11y.md.


## What still needs a person and real hardware

The suite runs in desktop builds of each browser engine, with phones and the tablet emulated
(their screen size, touch, pixel ratio and user agent). That proves layout, input handling,
accessibility and the fallbacks. It cannot prove how the lab feels or performs on a real
phone's GPU, in a headset, or with a real motion sensor. These checks are the ones to do by
hand. Each takes a minute or two; tick them here when done.

| # | Device | Check | Pass when | Done |
| --- | --- | --- | --- | --- |
| M1 | Any desktop, Firefox | `npm run test:lab -- --project=firefox` | Every test passes. (Firefox could not be started on the machine this was written on; see below.) | ☐ |
| M2 | Desktop, mouse | Walk: click the floor | The pointer locks and the mouse looks around; the hint says so; Esc gives the pointer back and does not leave Walk | ☐ |
| M3 | iPhone, Safari | Open `/lab`, choose 3D | Opens in the Tour with the bottom sheet; the sheet drags; a swipe changes station | ☐ |
| M4 | iPhone, Safari | View: Look, then "Use motion to look around" | iOS asks for motion access; Allow: turning the phone looks around, Re-center works, "Turn off Look" returns to the Tour | ☐ |
| M5 | iPhone, Safari | Look, and tap Don't Allow | One line says motion wasn't allowed and the view is the Tour | ☐ |
| M6 | Android phone, Chrome | View: Look | Starts without a prompt; turning the phone looks around | ☐ |
| M7 | Android phone, Chrome | Walk: tap the floor, drag | A ring marks where you tapped and you walk there; dragging looks around; the edges soften while moving (the comfort vignette) | ☐ |
| M8 | iPad, landscape and portrait | Rotate while in the Tour | Landscape: panel at the side. Portrait: bottom sheet. The station and anything chosen in the panel survive the rotation | ☐ |
| M9 | Phone with VoiceOver or TalkBack | Swipe through the 3D view's page | Reads: skip link, View, Comfort, Shortcuts, the stations, the panel heading, then the 3D view with its instructions. Changing station announces "Station n of 8: name" | ☐ |
| M10 | Desktop with NVDA, JAWS or VoiceOver | The keyboard script in `a11y.md` | The same, with each control's name, role and state read out | ☐ |
| M11 | Meta Quest 3, Quest Browser (needs HTTPS) | View: VR | A session starts at the current station, standing at eye height | ☐ |
| M12 | Quest 3 | Point at the floor or a ring and pull the trigger; pinch with a hand | You teleport there; the right thumbstick turns in 30° steps | ☐ |
| M13 | Quest 3 | Look at the left controller or wrist | The station menu is there; choosing a station takes you to it; Exit VR ends the session and the page is back in the Tour | ☐ |
| M14 | Quest 3 | Turn on the browser's frame-rate overlay (or OVR Metrics) and visit all eight stations | A steady 72 frames a second at the medium tier | ☐ |
| M15 | An old or low-end Android phone | Open `/lab`, choose 3D, visit all eight stations | Stays usable; if it is slow the lab steps down to the low tier by itself (no shadows, lower resolution) rather than stuttering | ☐ |

For HTTPS on your own network, run `npx next dev --experimental-https` and open the
`https://<your-computer's-address>:3000/lab` it prints.

**23 December 2026: VR is always listed; music.** VR is in the view switcher on every
device that gets the 3D view. Without a headset it's marked unavailable (`aria-disabled`,
with a description) and choosing it says "VR needs a headset. Open this page in your
headset's browser, such as a Meta Quest's." On localhost in development the Quest 3
emulator is on again by default (`?xr=off` turns it off), drawn inside the stage at half
resolution, with its controls (headset panel, both controller panels, toolbar) fitted to
the stage and scaled down to 55% when it's small, so they follow the drawers and window size. Music: see the radio note below.

**23 December 2026: the radio.** "Music" in the top bar opens a player with two tabs.
Browse has a search box and 49 stations in six groups: four picks (Lo-Fi, Afro, Top on
Audius, Lab Loops, the last made in code and offline) and 45 Audius genre charts. Search
asks Audius for songs, artists and playlists as you type (after a 280 ms pause, older
answers dropped, kept 5 minutes), re-ranks songs by match and plays, shows only artists
whose name fits, matches stations locally ("dnb", "study", "naija"), keeps five recent
searches, and plays the top song on Enter; Esc clears the box before it closes the panel.
A mini player under Browse keeps play, pause and next in reach. Playing shows the song. It has cover art, the artist credited and linked to Audius as
Audius asks, seek, previous and next, volume and mute, an Up next list, and Media Session
(media keys, lock screen). Nothing loads until the panel opens; the station list is fetched
then, so play only waits for audio. Songs are 1.5 to 10 minutes, streamable, at most three
per artist per station, and titles or tags with explicit words are skipped (Audius has no
explicit flag). A tone in the Continuum lowers the music while it plays. In a headset the
wrist menu has Station, Play or Pause and Next song, with the song's name. Closing the 3D
view stops it. axe: no violations, idle or playing; the page holds 60 frames a second.
