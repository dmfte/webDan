// Wires dials, engine, audio and UI together. App states:
// idle -> leadIn -> running -> finished -> idle (Stop from any active state -> idle).
import './components/retro-dial.js';
import './components/apple-timer.js';
import './components/sand-glass.js';
import { AUDIO, HAPTICS, GRAPHICS, DEFAULT_GRAPHIC, ALERT_MODES } from './config.js';
import {
  buildTimeline, cuesOf, vibeCuesOf, stateAt, totalDuration, leadInFromDuration, sessionSeconds,
} from './engine/timeline.js';
import { createClock } from './engine/clock.js';
import * as audio from './audio.js';
import * as haptics from './haptics.js';
import * as wakelock from './wakelock.js';
import * as storage from './storage.js';

const $ = (sel) => document.querySelector(sel);
const dials = {
  work: $('retro-dial[name="work"]'),
  rest: $('retro-dial[name="rest"]'),
  rounds: $('retro-dial[name="rounds"]'),
};
const goBtn = $('#go');
const goLabel = $('#go .go-label');
const goSub = $('#go .go-sub');
const soundPlate = $('#sound-plate');

const PHASE_TEXT = { 'lead-in': 'PREPÁRATE', work: 'TRABAJO', rest: 'DESCANSO' };

let state = 'idle';
let session = null; // { timeline, rounds, lastIndex, vibeCues, vibeNext }
let finishTimer = 0;
let finishedTimer = 0;

// ---- formatting -----------------------------------------------------------

function fmtClock(sec) {
  const s = Math.max(0, Math.ceil(sec - 1e-6));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function settings() {
  return {
    workSec: dials.work.seconds,
    restSec: dials.rest.seconds,
    rounds: dials.rounds.value,
  };
}

function summary() {
  const s = settings();
  return `${s.rounds} × ${fmtClock(s.workSec)} / ${fmtClock(s.restSec)} · ${fmtClock(sessionSeconds(s))}`;
}

// ---- persistence ----------------------------------------------------------

const saved = storage.load();
for (const key of ['work', 'rest', 'rounds']) {
  dials[key].unit = saved[key].unit;
  dials[key].value = saved[key].value;
}
let alerts = saved.alerts;
const wantsSound = () => alerts !== 'vibrate';
const wantsVibe = () => alerts !== 'sound';

function persist() {
  storage.save({
    work: { value: dials.work.value, unit: dials.work.unit },
    rest: { value: dials.rest.value, unit: dials.rest.unit },
    rounds: { value: dials.rounds.value, unit: 'rounds' },
    alerts,
  });
}

function wire(dial) {
  dial.addEventListener('input', () => renderButton());
  dial.addEventListener('change', () => { renderButton(); persist(); });
}
Object.values(dials).forEach(wire);

// ---- graphics -------------------------------------------------------------

const graphicById = (id) => GRAPHICS.find((g) => g.id === id) || GRAPHICS.find((g) => g.id === DEFAULT_GRAPHIC);
let graphic = graphicById(storage.loadGraphic()).id;

// Swap the three controls for another graphic, keeping values and units.
function mountGraphic(id) {
  const { tag } = graphicById(id);
  for (const name of ['work', 'rest', 'rounds']) {
    const old = dials[name];
    if (old.localName === tag) continue;
    const el = document.createElement(tag);
    for (const attr of ['name', 'label', 'units']) el.setAttribute(attr, old.getAttribute(attr));
    el.setAttribute('unit', old.unit);
    el.setAttribute('value', old.value);
    old.replaceWith(el);
    wire(el);
    dials[name] = el;
  }
  document.documentElement.dataset.graphic = id;
}
mountGraphic(graphic);

// ---- button ---------------------------------------------------------------

function renderButton(live) {
  goBtn.dataset.state = state;
  lockGraphics(state === 'leadIn' || state === 'running');
  if (state === 'idle') {
    goLabel.textContent = 'INICIAR';
    goSub.textContent = summary();
    goBtn.setAttribute('aria-label', `Iniciar: ${summary()}`);
  } else if (state === 'finished') {
    goLabel.textContent = 'INICIAR';
    goSub.textContent = '¡SESIÓN COMPLETA!';
    goBtn.setAttribute('aria-label', 'Sesión completa. Iniciar otra vez');
  } else {
    goLabel.textContent = 'DETENER';
    if (live) {
      const roundText = live.phase === 'lead-in' ? '' : ` · ${live.round}/${session.rounds}`;
      goSub.textContent = `${PHASE_TEXT[live.phase]} ${fmtClock(live.remainingInPhase)}${roundText}`;
    }
    goBtn.setAttribute('aria-label', 'Detener');
  }
}

// ---- running UI -----------------------------------------------------------

function frame(elapsed) {
  if (!session) return;
  fireVibes(elapsed);
  const st = stateAt(session.timeline, elapsed);
  if (st.done) { finish(); return; }

  if (st.index !== session.lastIndex) {
    const prev = session.timeline[session.lastIndex];
    if (prev?.phase === 'work') dials.work.rewind();
    if (prev?.phase === 'rest') dials.rest.rewind();
    session.lastIndex = st.index;
    const next = st.phase === 'lead-in' ? 'leadIn' : 'running';
    if (next !== state) state = next;
  }

  const fraction = st.phaseDuration > 0 ? st.remainingInPhase / st.phaseDuration : 0;
  if (st.phase === 'work' || st.phase === 'rest') {
    dials[st.phase].showLive({
      fraction, text: fmtClock(st.remainingInPhase), unitText: 'RESTA', active: true,
    });
  }
  const round = Math.max(1, st.round);
  dials.rounds.showLive({
    value: round,
    fraction: (session.rounds - round + 1) / session.rounds, // rounds left (hourglass)
    text: `${round}/${session.rounds}`,
    unitText: 'RONDA',
  });
  renderButton(st);
}

// Fire vibration cues that came due since the last frame. Cues more than
// 0.6 s late (tab was hidden, rAF paused) are skipped, not replayed.
function fireVibes(elapsed) {
  const { vibeCues } = session;
  while (session.vibeNext < vibeCues.length && vibeCues[session.vibeNext].at <= elapsed) {
    const cue = vibeCues[session.vibeNext++];
    if (elapsed - cue.at < 0.6) haptics.pattern(HAPTICS.patterns[cue.key]);
  }
}

const clock = createClock({ onFrame: frame });

function setDialsDisabled(on) {
  for (const d of Object.values(dials)) d.disabled = on;
}

function resetDials() {
  for (const d of Object.values(dials)) d.rewind();
}

// ---- state transitions ----------------------------------------------------

async function start() {
  clearTimeout(finishedTimer);
  const unlocked = audio.unlock(); // inside the click: mobile autoplay rule
  wakelock.hold();
  const s = settings();
  const leadInSec = leadInFromDuration(audio.duration('start'), {
    minSec: AUDIO.leadInMinSec, roundTo: AUDIO.leadInRoundTo,
  });
  const timeline = buildTimeline({ ...s, leadInSec });
  const preStopSec = audio.duration('pre-stop');
  session = {
    timeline, rounds: s.rounds, lastIndex: -1,
    vibeCues: wantsVibe() ? vibeCuesOf(timeline) : [], vibeNext: 0,
  };
  state = 'leadIn';
  setDialsDisabled(true);
  if (!wantsVibe()) haptics.thunk();
  renderButton({ phase: 'lead-in', remainingInPhase: leadInSec, round: 0 });

  await unlocked;
  if (!session || session.timeline !== timeline) return; // stopped meanwhile
  const headroom = 0.1;
  if (wantsSound()) audio.schedule(cuesOf(timeline, { preStopSec }), audio.currentTime() + headroom);
  clock.start(headroom);
  // Backup in case rAF is paused in the background when the session ends.
  finishTimer = setTimeout(() => { if (session) frame(clock.elapsed()); },
    (totalDuration(timeline) + headroom) * 1000 + 50);
}

function teardown() {
  clock.stop();
  clearTimeout(finishTimer);
  wakelock.release();
  session = null;
  setDialsDisabled(false);
  resetDials();
}

function stop() {
  audio.cancelAll();
  teardown();
  state = 'idle';
  haptics.thunk();
  renderButton();
}

function finish() {
  teardown(); // the finish sound keeps playing
  state = 'finished';
  renderButton();
  finishedTimer = setTimeout(() => {
    if (state === 'finished') { state = 'idle'; renderButton(); }
  }, 4000);
}

function toggle() {
  if (state === 'leadIn' || state === 'running') stop();
  else { audio.cancelAll(); start(); }
}

goBtn.addEventListener('click', toggle);

document.addEventListener('keydown', (e) => {
  if (e.code !== 'Space' || e.repeat) return;
  const a = document.activeElement;
  if (a && (a.closest('.timer, button, input, dialog, a, select, textarea'))) return;
  e.preventDefault();
  toggle();
});

// ---- config menu: graphic + palette ---------------------------------------

const configMenu = $('#config');
const themeList = $('#theme-list');
const graphicList = $('#graphic-list');

function applyPalette(id) {
  const { palettes } = graphicById(graphic);
  const palette = palettes.some((p) => p.id === id) ? id : palettes[0].id;
  document.documentElement.dataset.theme = palette;
  const color = getComputedStyle(document.documentElement).getPropertyValue('--theme-color').trim();
  if (color) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
  for (const input of themeList.querySelectorAll('input')) input.checked = input.value === palette;
  return palette;
}

// Palette cards preview the real control in that palette (inert, no events).
function renderPalettes() {
  const { tag, palettes } = graphicById(graphic);
  themeList.replaceChildren();
  for (const { id, name } of palettes) {
    const label = document.createElement('label');
    label.className = 'theme-opt';
    label.innerHTML = `
      <input type="radio" name="theme">
      <span class="theme-swatch" aria-hidden="true" inert>
        <${tag} class="sw-timer" name="work" label="" units="sec" unit="sec" value="40"></${tag}>
        <span class="sw-btn"></span>
      </span>
      <span class="theme-name"></span>`;
    label.querySelector('input').value = id;
    label.querySelector('.theme-swatch').dataset.theme = id;
    label.querySelector('.theme-name').textContent = name;
    themeList.append(label);
  }
}

for (const { id, name } of GRAPHICS) {
  const label = document.createElement('label');
  label.className = 'seg-opt';
  label.innerHTML = '<input type="radio" name="graphic"><span></span>';
  label.querySelector('input').value = id;
  label.querySelector('input').checked = id === graphic;
  label.querySelector('span').textContent = name;
  graphicList.append(label);
}

function lockGraphics(on) {
  $('#graphic-group').disabled = on;
  $('#graphic-locked').hidden = !on;
}

graphicList.addEventListener('change', (e) => {
  if (state === 'leadIn' || state === 'running') return;
  graphic = graphicById(e.target.value).id;
  storage.saveGraphic(graphic);
  mountGraphic(graphic);
  renderPalettes();
  applyPalette(storage.loadPalette(graphic));
  renderButton();
  haptics.tick();
});

themeList.addEventListener('change', (e) => {
  storage.savePalette(graphic, applyPalette(e.target.value));
  haptics.tick();
});

// Alerts: sound / vibration / both (session cues; dial detents always buzz).
const alertList = $('#alert-list');
for (const { id, name } of ALERT_MODES) {
  const label = document.createElement('label');
  label.className = 'seg-opt';
  label.innerHTML = '<input type="radio" name="alerts"><span></span>';
  label.querySelector('input').value = id;
  label.querySelector('input').checked = id === alerts;
  label.querySelector('span').textContent = name;
  alertList.append(label);
}
$('#alert-novibe').hidden = haptics.supported;
alertList.addEventListener('change', (e) => {
  alerts = e.target.value;
  persist();
  if (wantsVibe()) haptics.pattern(HAPTICS.patterns['work-start']);
});

$('#open-config').addEventListener('click', () => configMenu.showModal());
$('#close-config').addEventListener('click', () => configMenu.close());
configMenu.addEventListener('click', (e) => { if (e.target === configMenu) configMenu.close(); });

// ---- boot -----------------------------------------------------------------

renderPalettes();
applyPalette(storage.loadPalette(graphic));

renderButton();
audio.loadSounds().then((ok) => { soundPlate.hidden = ok; });

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
