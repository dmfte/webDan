# HIIT·IT — Decisions

Source plan: `temp/hiit-dial-timer-plan.md`. Plan defaults D1–D10 are all used as written, except where noted below.

## Plan defaults (§9)

| # | Decision |
|---|---|
| D1 | Rounds dial center is inert; shows the count, then `3/8` while running |
| D2 | Sec ↔ min toggle keeps the duration, snapped and clamped (45 s → 1 min, 2 min → 60 s) |
| D3 | No rest after the final round; final work ends with `finish` |
| D4 | Lead-in = decoded length of `start.mp3` rounded up to 0.5 s (min 3 s). Now 5 s |
| D5 | Rest = 0 allowed; only `rest-end` plays at the boundary |
| D6 | Stop = reset (no pause) |
| D7 | Dials are live countdowns while running |
| D8 | Work/rest/rounds values + units and the alerts mode persist in localStorage |
| D9 | ~~No haptics on phase changes~~. Changed 2026-12-03: the "Avisos" (alerts) setting picks sound, vibration or both (default both). See below |
| D10 | Defaults: 30 s work, 15 s rest, 8 rounds |

## Changes from the plan (agreed with Daniel, 2026-12-03)

- **Stack:** no Vite, no build. Plain ES modules served as-is from `/HIIT_IT/`, like the rest of the repo (GitHub Pages under `/webDan/`). `package.json` exists only for Vitest. All paths are relative.
- **Hosting:** GitHub Pages instead of Cloudflare Pages.
- **UI language:** Spanish (TRABAJO / DESCANSO / RONDAS / INICIAR / DETENER / SEG / MIN).
- **Sounds:** a fifth cue, `pre-stop`, plays during the last 3 s of the final work interval and ends exactly as `finish` starts.
- **Cue timing:** end sounds start *at* the boundary (as in the plan), not as countdowns into it.
- **Vibration:** fixed at 15 ms per dial detent (`HAPTICS.tickMs` in `src/config.js`), 25 ms for end stops and presses. Daniel tuned it with a temporary slider drawer, which was then removed (2026-12-03). The Vibration API can't set motor strength, only duration.
- **Portfolio card:** not added yet. Wait until it has been tested on the phone.

## Sound processing

Originals stay in `temp/`. Processed files are in `sounds/`, all loudness-normalized to −16 LUFS (true peak ≤ −1.5 dBTP, two-pass EBU R128, linear gain), 160 kbps MP3.

| Key | Source | Edit |
|---|---|---|
| `start` | `reeady-set-go (5s).mp3` | 0.3 s of leading silence cut, trimmed to 5.0 s, 0.3 s fade-out |
| `work-end` | `intense-ends.mp3` | trailing silence cut (2.9 s) |
| `rest-end` | `slow-ends (3s).mp3` | trimmed to 3.0 s, short fade-out |
| `finish` | `stop.mp3` | trailing silence cut (3.8 s) |
| `pre-stop` | `pre-stop (3s).mp3` | trimmed from 20 s to 3.0 s |

## Implementation choices

- **Scroll vs drag on mobile:** a drag starts only on the knob (inner ~72 % of the dial). The outer scale ring scrolls the page. With three full-width dials and `touch-action: none` on the whole dial, the page could barely be scrolled.
- **Live sweep:** while a phase runs, the pointer unwinds proportionally from the set value to the min stop and reaches it exactly at 0. On the work scale (min 5 s) this means the pointer isn't scale-accurate. The readout always shows the exact time remaining.
- **Hex colors only in `styles/themes/`:** `tokens.css` fallbacks use `rgb()`. `<meta name="theme-color">` is filled at runtime from the theme's `--theme-color` token. `manifest.webmanifest` has to use literal hex.
- **Extra tokens** beyond §8.2: `--plate-edge`, `--ink-muted`, `--theme-color`, `--dial-face-shadow`, `--dial-knob-shadow`, `--dial-groove-shade`, `--dial-groove-lit`, `--dial-light-top`, `--dial-shade-bottom`, `--dial-cap-shadow`, `--focus-ring`, `--btn-ink-running`, `--btn-edge-running`, `--btn-sheen`, `--btn-height-mobile`, `--btn-sub-running`, `--menu-bg`, `--menu-ink`, `--menu-backdrop`.
- **Desktop sizing:** the dial grid is capped at `(100svh − 190px) × 1.5` wide, so both rows fit in the viewport.
- **Themes (2026-12-03):** four themes: `retro-mechanical` (default), `lab-white` "Laboratorio", `night-cockpit` "Cabina nocturna" and `kitchen-70s` "Cocina 70". The gear button opens a config menu that picks the theme, with mini previews painted using each theme's own tokens. Theme selectors are `[data-theme="…"]` (not `:root`-only) so a swatch can carry its own theme. All theme files load up front because they're tiny. The choice is saved in localStorage (`hiit-it:theme`) and applied by an inline `<head>` script before first paint. Fonts moved to `styles/fonts.css`. To add a theme: add a file in `styles/themes/`, add a `<link>` in `index.html`, an entry in `THEMES` (`src/config.js`) and a line in `SHELL` (`sw.js`).
- **Alerts setting (2026-12-03):** the config menu's "Avisos" control picks `sound`, `vibrate` or `both` (`DEFAULTS.alerts = 'both'`). It only affects session cues; dial detents always vibrate. Vibration cues come from `vibeCuesOf()`, a pure, tested function: a short buzz at Start, one buzz per second over the last 3 s of the lead-in, a long buzz at each work start, a double buzz at each rest start, one buzz per second over the final 3 s of the session, and a long finish pattern. Patterns are in `HAPTICS.patterns`. Vibrations fire from the rAF clock, and cues more than 0.6 s late are skipped. Android doesn't vibrate while the page is hidden, which the wake lock normally prevents. With vibration only, the lead-in still uses the `start.mp3` length (5 s), so timing matches across modes.
- **Carved knob:** the knurl grooves and the red pointer are styled as cuts in the bakelite. `--angle` is a registered `@property`, so the light and shadow counter-rotate with `sin()`/`cos()` and stay lit from the top of the screen while the knob turns.
- **Service worker:** network-first with a cache fallback, so a deploy is never stuck behind stale files. All app files are precached on install for offline use. Bump `VERSION` in `sw.js` when the file list changes.
- **Finish backup:** a `setTimeout` checks for the session end in case `requestAnimationFrame` is paused in a background tab.
- **Fonts:** Oswald 500/600 and IBM Plex Mono 500 (OFL, from Fontsource), self-hosted in `fonts/`.
- **Icons:** generated (dial motif): `icons/icon.svg` plus 192/512 PNGs and a maskable PNG.

## Not verified here (needs the phone)

- Real vibration feel on the S23 Ultra, and that each detent buzzes once.
- The wake lock holding for a full session. It needs HTTPS: test on GitHub Pages or through a tunnel. LAN `http://` won't do it.
- Audio staying in sync after 10 s in the background on Android.
