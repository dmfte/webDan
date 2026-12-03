// Wires dials, engine, audio and UI together. App states:
// idle -> leadIn -> running -> finished -> idle (Stop from any active state -> idle).
import './components/retro-dial.js';
import { AUDIO, HAPTICS } from './config.js';
import {
  buildTimeline, cuesOf, stateAt, totalDuration, leadInFromDuration, sessionSeconds,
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
let session = null; // { timeline, rounds, lastIndex }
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
haptics.setTickMs(saved.vibeMs);

function persist() {
  storage.save({
    work: { value: dials.work.value, unit: dials.work.unit },
    rest: { value: dials.rest.value, unit: dials.rest.unit },
    rounds: { value: dials.rounds.value, unit: 'rounds' },
    vibeMs: haptics.getTickMs(),
  });
}

for (const dial of Object.values(dials)) {
  dial.addEventListener('input', () => renderButton());
  dial.addEventListener('change', () => { renderButton(); persist(); });
}

// ---- button ---------------------------------------------------------------

function renderButton(live) {
  goBtn.dataset.state = state;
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
  dials.rounds.showLive({ value: round, text: `${round}/${session.rounds}`, unitText: 'RONDA' });
  renderButton(st);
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
  session = { timeline, rounds: s.rounds, lastIndex: -1 };
  state = 'leadIn';
  setDialsDisabled(true);
  haptics.thunk();
  renderButton({ phase: 'lead-in', remainingInPhase: leadInSec, round: 0 });

  await unlocked;
  if (!session || session.timeline !== timeline) return; // stopped meanwhile
  const headroom = 0.1;
  audio.schedule(cuesOf(timeline, { preStopSec }), audio.currentTime() + headroom);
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
  if (a && (a.closest('retro-dial, button, input, dialog, a, select, textarea'))) return;
  e.preventDefault();
  toggle();
});

// ---- settings drawer (temp): vibration calibration ------------------------

const drawer = $('#settings');
const vibeInput = $('#vibe-ms');
const vibeOut = $('#vibe-ms-out');
vibeInput.min = HAPTICS.vibeMin;
vibeInput.max = HAPTICS.vibeMax;
vibeInput.value = haptics.getTickMs();
const showVibe = () => {
  const ms = Number(vibeInput.value);
  vibeOut.textContent = ms === 0 ? 'apagada' : `${ms} ms`;
};
showVibe();
vibeInput.addEventListener('input', () => {
  haptics.setTickMs(Number(vibeInput.value));
  showVibe();
  haptics.tick();
});
vibeInput.addEventListener('change', persist);
$('#vibe-test').addEventListener('click', () => haptics.preview());
$('#vibe-unsupported').hidden = haptics.supported;
$('#open-settings').addEventListener('click', () => drawer.showModal());
$('#close-settings').addEventListener('click', () => drawer.close());
drawer.addEventListener('click', (e) => { if (e.target === drawer) drawer.close(); });

// ---- boot -----------------------------------------------------------------

const themeColor = getComputedStyle(document.documentElement).getPropertyValue('--theme-color').trim();
if (themeColor) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', themeColor);

renderButton();
audio.loadSounds().then((ok) => { soundPlate.hidden = ok; });

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
