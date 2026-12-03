// navigator.vibrate wrapper. No-op where unsupported (iOS Safari, desktop).
import { HAPTICS, DEFAULTS } from './config.js';

export const supported = typeof navigator !== 'undefined' && 'vibrate' in navigator;

let tickMs = DEFAULTS.vibeMs;
let lastTick = 0;

export function setTickMs(ms) {
  tickMs = Math.max(0, Math.round(ms));
}

export function getTickMs() {
  return tickMs;
}

function buzz(ms) {
  if (!supported || ms <= 0) return;
  try { navigator.vibrate(ms); } catch { /* blocked before user gesture */ }
}

// One buzz per detent, throttled so a fast spin doesn't storm.
export function tick() {
  const now = performance.now();
  if (now - lastTick < HAPTICS.tickThrottleMs) return;
  lastTick = now;
  buzz(tickMs);
}

export function thunk() {
  buzz(HAPTICS.thunkMs);
}

// Settings preview: a few detents in a row.
export function preview(count = 5, gapMs = 90) {
  if (!supported || tickMs <= 0) return;
  const pattern = [];
  for (let i = 0; i < count; i++) pattern.push(tickMs, gapMs);
  pattern.pop();
  navigator.vibrate(pattern);
}
