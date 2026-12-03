# HIIT Dial Timer — Build Plan

A mobile-first web app (installable PWA) for interval training. Three rotary dials set the **work** duration, the **rest** duration and the number of **rounds**, and one big button starts and stops the session. It should look like a mechanical kitchen or darkroom timer, with theme variables so a new skin is just a new CSS file.

> **Execution note for Claude Code:** Run all sprints in order without stopping between them. Every open question already has a default in §9, so use it, note it in `DECISIONS.md` and keep going. Stop only if the audio files in §6 are missing when Sprint 4 starts. In that case, generate short placeholder beeps with Web Audio and leave a TODO.

---

## 1. Stack and constraints

| Item | Choice | Why |
|---|---|---|
| Framework | None. Vanilla JS (ES modules) + Web Components | Three widgets and a timer don't need a framework |
| Build | Vite (vanilla template) | Fast dev server, simple build, works with LAN/HTTPS testing |
| Tests | Vitest | For the pure timer engine and the value/angle math |
| Hosting | Cloudflare Pages | Static output from `dist/` |
| Target device | Android Chrome (Galaxy S23 Ultra) first; desktop Chrome/Safari second | The Vibration API **does not exist on iOS Safari**, so haptics there fail silently |
| Secure context | Required (Wake Lock, Service Worker) | Test on the phone with `@vitejs/plugin-basic-ssl` + `vite --host`, or a Cloudflare Tunnel |

---

## 2. File structure

```
hiit-dial-timer/
├─ index.html
├─ manifest.webmanifest
├─ sw.js                      # offline cache (Sprint 6)
├─ public/
│  ├─ sounds/                 # supplied by Daniel at run time (see §6)
│  │  ├─ start.mp3
│  │  ├─ work-end.mp3
│  │  ├─ rest-end.mp3
│  │  └─ finish.mp3
│  └─ icons/
├─ src/
│  ├─ main.js                 # wires everything together, app state machine
│  ├─ config.js               # dial ranges, steps, sound map, defaults
│  ├─ components/
│  │  └─ retro-dial.js        # <retro-dial> custom element
│  ├─ engine/
│  │  ├─ timeline.js          # pure: settings → segment list
│  │  └─ clock.js             # drives UI from timestamps (rAF)
│  ├─ audio.js                # load/decode/schedule sounds (Web Audio)
│  ├─ haptics.js              # vibrate wrapper with throttle + feature check
│  ├─ wakelock.js             # Screen Wake Lock while running
│  └─ storage.js              # persist last settings (localStorage)
├─ styles/
│  ├─ tokens.css              # neutral token *names* + fallbacks
│  ├─ base.css
│  ├─ layout.css
│  ├─ dial.css
│  ├─ button.css
│  └─ themes/
│     └─ retro-mechanical.css # default theme, only sets token values
├─ tests/
│  ├─ timeline.test.js
│  └─ dial-math.test.js
├─ DECISIONS.md
└─ CLAUDE.md                  # short project brief + commands
```

---

## 3. Layout

### Mobile (< 768px)
- Dials are stacked vertically and **each is full width** (`width: 100%; aspect-ratio: 1`), separated by a small gap and a label plate ("WORK", "REST", "ROUNDS").
- The page scrolls, since three full-width dials are taller than a phone screen.
- The **Start/Stop button is a full-width bar fixed to the bottom** (`position: sticky; bottom: 0`, plus `env(safe-area-inset-bottom)` padding), so it's always reachable. Add bottom padding to the page so the last dial isn't covered.

### Desktop (≥ 768px)
- `display: grid; grid-template-columns: repeat(3, 1fr)`. The three dials together fill the full width (capped by `max-width: min(100vw, 150vh)` so they never overflow vertically).
- The **button is a round control the same size as one dial**, placed in grid column 2 of a second row (`grid-column: 2`). This keeps it centered and exactly as large as a dial without any JS.

### Breakpoint token
`--bp-desktop: 768px` is documented in `tokens.css`, but the media query uses the literal because CSS variables don't work in media queries.

---

## 4. The `<retro-dial>` component

### 4.1 Anatomy (mechanical metaphor)
```
┌──────────────────────────────┐
│  Bezel (fixed, metallic ring)│
│   Scale ring (fixed): ticks  │  ← redrawn when units change
│   + numbers                  │
│     Knob (rotates) with      │
│     knurled edge + pointer   │
│       Center cap (~30% r):   │  ← press = toggle sec/min
│       value + "SEC"/"MIN"    │
└──────────────────────────────┘
```
- Render with **SVG** (`viewBox="0 0 200 200"`) so it scales perfectly at any width.
- The scale ring is generated from config (ticks + labels) and does not rotate.
- The knob rotates via `transform: rotate(var(--angle))`. The pointer is a painted line on the knob.
- The center cap is a separate `<button>` element covering the inner 30% radius. It shows the current value in big type with the unit underneath.

### 4.2 Attributes / API
```html
<retro-dial
  name="work" label="WORK"
  unit="sec" units="sec,min"     <!-- rounds dial: units="rounds" (no toggle) -->
  value="30">
</retro-dial>
```
- Emits `input` (while turning) and `change` (on release) with `detail: { value, unit, seconds }`.
- `disabled` attribute: knob doesn't respond. Used while the timer runs.
- `display-value` property: lets the running clock drive the pointer/readout without changing the stored setting.

### 4.3 Value ↔ angle
- **Sweep:** 300°, from −150° (min) to +150° (max), with hard stops at both ends and no wrap-around, like a real timer.
- `angle = -150 + 300 * (value - min) / (max - min)`
- While dragging, the raw angle is converted to a value, **snapped to `step`** and clamped.

### 4.4 Interaction
| Input | Behaviour |
|---|---|
| Pointer drag (anywhere on the knob) | **Angular** drag. Compute `atan2` from the dial center, track the delta from the last pointer angle (handle the ±180° jump) and add it to the current angle. Use `setPointerCapture` and `touch-action: none` on the dial. |
| Tap on center cap | If the pointer moved **< 6px** and was down **< 350ms**, it's a press, so toggle the unit. Otherwise it's treated as a drag. |
| Mouse wheel (desktop) | ±1 step per notch, with `preventDefault` only while hovering the dial |
| Keyboard | The dial is `role="slider"` with `aria-valuemin/max/now` and `aria-valuetext="30 seconds"`. Arrow keys ±1 step, PageUp/PageDown ±5 steps, Home/End = min/max. The center cap button toggles the unit with Enter/Space. |

### 4.5 Haptics (`haptics.js`)
- `tick()`: `navigator.vibrate(8)` **each time the snapped value changes** (one buzz per detent, not continuously). Throttled to at most one every 25ms to avoid a buzz storm during fast spins.
- `thunk()`: `navigator.vibrate(25)` when hitting the end stop and when toggling units.
- Everything is wrapped in `if ('vibrate' in navigator)`. It's a no-op on iOS and desktop.
- Chrome only allows vibration after a user gesture. Drags count as gestures, so no extra handling is needed.

### 4.6 Unit toggle (sec ↔ min)
- The press animation is the cap moving down (`translateY(2px)` + inset shadow) for 120ms, like a mechanical push button.
- The scale ring **swaps markers** with a quick cross-fade or slight rotation (180ms; instant if `prefers-reduced-motion`).
- **Value conversion keeps the real duration as close as possible:** convert seconds to minutes, snap to the new step and clamp to the new range. For example, 45s becomes 1 min and 2 min becomes 60s (clamped). The readout and `aria-valuetext` update to match.

### 4.7 Ranges and markers (all in `config.js`)
| Dial | Unit | Min | Max | Step | Major ticks / labels | Minor ticks |
|---|---|---|---|---|---|---|
| Work | sec | 5 | 60 | 5 | every 10 (10, 20 … 60) | every 5 |
| Work | min | 0.5 | 10 | 0.5 | every 1 (1 … 10) | every 0.5 |
| Rest | sec | 0 | 60 | 5 | every 10 | every 5 |
| Rest | min | 0.5 | 10 | 0.5 | every 1 | every 0.5 |
| Rounds | — | 1 | 20 | 1 | every 2 (2 … 20) | every 1 |

The **rounds dial's center cap** isn't a toggle. It shows the round count, and during a session it shows "3/8". Pressing it does nothing (no haptic, no press animation, `aria-hidden` on the press affordance).

---

## 5. Timer engine

### 5.1 Timeline (pure, tested)
`buildTimeline({ workSec, restSec, rounds, leadInSec })` returns an ordered list of segments:

```js
[
  { phase: 'lead-in', round: 0, start: 0,  end: L,           cueAtStart: 'start'    },
  { phase: 'work',    round: 1, start: L,  end: L+W,         cueAtEnd:   'work-end' },
  { phase: 'rest',    round: 1, start: L+W, end: L+W+R,      cueAtEnd:   'rest-end' },
  …
  { phase: 'work',    round: N, …,                         cueAtEnd:   'finish'   }  // no final rest
]
```
Rules:
- **The last round has no rest.** The final work interval ends with `finish` instead of `work-end`.
- **Rest = 0:** the rest segment is skipped and only `rest-end` plays at the boundary (it marks the next run), not `work-end` as well.
- **Lead-in length = the decoded duration of `start.mp3`**, rounded up to the next 0.5s, with a minimum of 3s. Work starts when the start sound finishes.

`stateAt(timeline, elapsedSec)` returns `{ phase, round, remainingInPhase, totalRemaining, done }`.

### 5.2 Clock (`clock.js`)
- On Start, record `t0 = audioCtx.currentTime` (and `performance.now()` for the UI).
- **Never accumulate `setInterval` ticks.** Every frame, compute `elapsed` from timestamps and ask `stateAt()`. This prevents drift and recovers correctly after the tab was in the background.
- The UI uses `requestAnimationFrame`. A `visibilitychange` listener re-syncs instantly when the user comes back.

### 5.3 Dials as live countdown (the mechanical touch)
While running, all dials are `disabled` and become indicators:
- **Work dial:** during work, its pointer sweeps smoothly from the set value back to 0, like a wind-up timer unwinding. The readout shows the remaining time (`0:17`). When the phase ends, it springs back to the set value (300ms ease-out "rewind").
- **Rest dial:** behaves the same way during rest.
- **Rounds dial:** pointer and readout show the current round (`3/8`).
- The active dial gets an "energized" state (`--color-work-active` / `--color-rest-active` glow on the bezel, like a lit indicator lamp).
- On Stop or finish, all dials animate back to their stored settings.

### 5.4 App states (`main.js`)
`idle → leadIn → running → finished → idle`. Pressing Stop from any active state returns to `idle`. Stop **aborts and resets**; there's no pause in v1.

---

## 6. Audio (`audio.js`)

### 6.1 Files: supplied by Daniel when the plan runs
| Key | File | When it plays |
|---|---|---|
| `start` | `public/sounds/start.mp3` | Immediately on Start (lead-in; its length = lead-in length) |
| `work-end` | `public/sounds/work-end.mp3` | End of each work interval except the last |
| `rest-end` | `public/sounds/rest-end.mp3` | End of each rest = start of the next round |
| `finish` | `public/sounds/finish.mp3` | End of the final work interval (session complete) |

File names live in `config.js → SOUNDS`, so different names or formats (`.ogg`, `.wav`) only need a config edit.

### 6.2 Implementation
- Use the **Web Audio API**, not `<audio>` tags. It gives sample-accurate scheduling and keeps playing in a background tab while the AudioContext is running.
- On page load, `fetch` + `decodeAudioData` all four files into `AudioBuffer`s. If loading fails, show a small "sound unavailable" plate and continue silently.
- **Unlock:** create/`resume()` the `AudioContext` inside the Start click handler (mobile autoplay rule).
- **Schedule the whole session up front** at Start: for every cue in the timeline, create an `AudioBufferSourceNode` and `start(t0 + cueTime)`. Keep all nodes in an array.
- **Stop:** call `.stop()` and disconnect every pending node, then clear the array.
- Master `GainNode`, with volume as a token in config for a future setting.

### 6.3 Keeping the phone awake
- `wakelock.js`: request `navigator.wakeLock.request('screen')` on Start, release it on Stop/finish, and re-request on `visibilitychange` if still running.
- Without it, Android may lock the screen and suspend audio mid-session.

---

## 7. Start/Stop button

| | Mobile | Desktop |
|---|---|---|
| Shape | Full-width bar, sticky at the bottom, ~72px tall | Round, **same diameter as a dial**, grid column 2 |
| Look | Chunky mechanical push button (raised, with a beveled edge) | Same, as a big round machine button |
| Idle label | `START` (with total session time below, e.g. "8 × 0:30 / 0:15 · 5:45") | Same |
| Running label | `STOP` (accent color), with phase and remaining time below | Same |
| Press | `translateY(3px)`, inset shadow, `thunk()` haptic | Same (haptic no-op) |

Also make the **space bar** toggle start/stop on desktop when no dial has focus.

---

## 8. Theming

### 8.1 Rules
- **Components only read tokens.** No hex values outside `styles/themes/*.css`.
- A theme is one file that sets token values under a selector: `:root[data-theme="retro-mechanical"] { … }`.
- `index.html` has `<html data-theme="retro-mechanical">`. Switching themes later = add a CSS file and change the attribute. The theme is saved in localStorage when a picker exists.
- The SVG uses `fill="var(--dial-face)"` etc. (inline SVG inherits CSS custom properties).

### 8.2 Token list (`tokens.css` defines names + neutral fallbacks)
```css
:root {
  /* Surfaces */
  --app-bg:            #222;
  --app-bg-texture:    none;          /* e.g. noise/grain url() */
  --plate-bg:          #333;          /* label plates */
  --plate-ink:         #ddd;

  /* Dial */
  --dial-bezel:        #999;          /* can be a gradient */
  --dial-bezel-shadow: 0 6px 16px rgb(0 0 0 / .5);
  --dial-face:         #eee;
  --dial-tick:         #111;
  --dial-tick-minor:   #444;
  --dial-number:       #111;
  --dial-knob:         #2a2a2a;
  --dial-knob-grip:    #1a1a1a;       /* knurling stripes */
  --dial-pointer:      #d22;
  --dial-cap-bg:       #1c1c1c;
  --dial-cap-ink:      #f5f5f5;
  --dial-cap-press-depth: 2px;

  /* State */
  --color-work-active: #e4572e;
  --color-rest-active: #3aa17e;
  --color-disabled-opacity: .55;

  /* Button */
  --btn-bg:            #c33;
  --btn-bg-running:    #333;
  --btn-ink:           #fff;
  --btn-edge:          #811;          /* bevel/shadow color */

  /* Type */
  --font-display:      system-ui, sans-serif;   /* readouts */
  --font-label:        system-ui, sans-serif;   /* scale + plates */
  --letter-label:      .12em;

  /* Motion */
  --dur-press:         120ms;
  --dur-marker-swap:   180ms;
  --dur-rewind:        300ms;
  --ease-mech:         cubic-bezier(.3, 1.4, .5, 1);  /* slight overshoot */

  /* Layout */
  --gap:               clamp(12px, 3vw, 32px);
  --radius-plate:      6px;
}
```

### 8.3 Default theme: "retro-mechanical"
The feel is a 1960s machine-shop or darkroom timer.
- **Background:** dark olive/charcoal enamel (`#2b2d26`) with a subtle grain (an inline SVG `feTurbulence` noise as `--app-bg-texture`).
- **Bezel:** brushed chrome made with `conic-gradient` highlights plus a soft drop shadow.
- **Face:** warm cream/aged paper (`#efe6d0`), black ticks and condensed numerals.
- **Knob:** black bakelite with a knurled edge (`repeating-conic-gradient` stripes) and a **signal-red** pointer line (`#c8321f`).
- **Center cap:** a dark recessed disc with cream digits.
- **Label plates:** small engraved-metal tags above each dial ("WORK", "REST", "ROUNDS"), letter-spaced uppercase.
- **Button:** big red enamel machine button with a dark bevel; graphite when running.
- **Fonts:** self-hosted `Oswald` or `Barlow Condensed` for labels/numerals and `IBM Plex Mono` for the readout (both OFL, served from `/public/fonts`, `font-display: swap`).

---

## 9. Decisions made by default (change any of these before running)

| # | Question | Default |
|---|---|---|
| D1 | What does the rounds dial's center do? | Nothing. It shows the count, then "3/8" while running |
| D2 | Sec ↔ min toggle: keep the pointer angle or the duration? | Keep the **duration**, snapped and clamped to the new scale |
| D3 | Rest after the final round? | No. Final work ends straight into `finish` |
| D4 | How long is the lead-in? | The length of `start.mp3` (min 3s) |
| D5 | Rest = 0 allowed? | Yes (back-to-back rounds). Only `rest-end` plays at the boundary |
| D6 | Stop = pause or reset? | Reset (no pause in v1) |
| D7 | Do dials work as live countdowns while running? | Yes (§5.3) |
| D8 | Persist settings? | Yes: last work/rest/rounds values and units in localStorage |
| D9 | Haptics on phase changes? | Not in v1 (only on dial detents/end stops/presses). Easy to add in `main.js` |
| D10 | Start defaults | Work 30 sec, rest 15 sec, 8 rounds |

---

## 10. Sprints

### Sprint 1: Scaffold and tokens
- Vite vanilla project, folders per §2, `CLAUDE.md` with commands (`npm run dev -- --host`, `npm test`, `npm run build`).
- `tokens.css`, `retro-mechanical.css`, base + layout CSS with placeholder squares for dials/button.
- **Done when:** placeholders show three stacked full-width squares plus a sticky full-width bar on a 390px viewport, and three squares in a row with a same-size circle centered below at 1280px.

### Sprint 2: `<retro-dial>` visuals
- SVG bezel, face, generated scale (ticks + labels from config), knob with knurling, pointer, center cap readout.
- Value → angle rendering. No interaction yet.
- **Done when:** the dials render crisply at 320px and 600px wide, setting `value` moves the pointer correctly, and swapping the theme file changes every color.

### Sprint 3: Dial interaction and haptics
- Angular drag with pointer capture, step snapping, end stops, wheel, keyboard, ARIA.
- Center tap vs drag detection (30% radius, < 6px, < 350ms). Unit toggle with marker swap and conversion (D2).
- `haptics.js` tick/thunk with throttle.
- Unit tests for angle↔value, snapping, conversion, wrap-around delta.
- **Done when:** on the phone, each detent gives one short buzz, spinning fast doesn't overrun, the center tap toggles sec/min with the right markers, and a drag that starts on the center still rotates.

### Sprint 4: Engine and audio
- `timeline.js` + `stateAt()` with Vitest coverage (normal, rest = 0, rounds = 1, minutes units).
- `audio.js`: load/decode, unlock on Start, schedule all cues, cancel on Stop.
- `clock.js` rAF loop. Start/Stop wiring and app states.
- **Done when:** a session of 3 × 5s/5s plays `start → work-end → rest-end → work-end → rest-end → finish` at the right moments (±50ms), Stop silences everything instantly, and backgrounding the tab for 10s doesn't desync the audio.

### Sprint 5: Running-state UI
- Dials as live countdowns (§5.3), active glow, rewind animation, rounds "n/N".
- Button labels and summary line, space-bar shortcut, wake lock.
- **Done when:** the screen stays on for a full session on the S23 Ultra, the dials animate smoothly at 60fps, and everything resets correctly on finish and on Stop.

### Sprint 6: PWA and polish
- `manifest.webmanifest` (standalone, portrait, theme color from the theme), icons, `sw.js` caching the app shell + sounds + fonts.
- `prefers-reduced-motion`, focus rings that fit the theme, localStorage persistence (D8).
- Cloudflare Pages deploy (`npm run build` → `dist/`).
- **Done when:** the app installs to the home screen, works offline, and Lighthouse gives PWA ✓ and accessibility ≥ 95.

---

## 11. Verification checklist (final pass)
- [ ] 390×844 (phone): dials full width and stacked, button full-width sticky bar, nothing hidden behind it
- [ ] 1280×800 and 1920×1080: three dials fill the width, round button = dial size, centered below
- [ ] Each dial detent vibrates once on Android; no errors on iOS/desktop
- [ ] Center press (~30% radius) toggles sec/min on both time dials; markers redraw; value converts sensibly
- [ ] Rounds dial center is inert
- [ ] Sound order and timing correct for: normal session, rest = 0, 1 round, minute-based intervals
- [ ] Stop mid-session cancels all scheduled sounds
- [ ] Wake lock holds during a 5-minute session
- [ ] Changing `data-theme` to a copy of the theme with different values restyles everything; `grep` finds no hex colors outside `styles/themes/`
- [ ] All `npm test` suites pass; `npm run build` succeeds
