// navigator.vibrate wrapper. No-op where unsupported (iOS Safari, desktop).
import { HAPTICS } from './config.js';

export const supported = typeof navigator !== 'undefined' && 'vibrate' in navigator;

let lastTick = 0;

function buzz(ms) {
  if (!supported || ms <= 0) return;
  try { navigator.vibrate(ms); } catch { /* blocked before user gesture */ }
}

// One buzz per detent, throttled so a fast spin doesn't storm.
export function tick() {
  const now = performance.now();
  if (now - lastTick < HAPTICS.tickThrottleMs) return;
  lastTick = now;
  buzz(HAPTICS.tickMs);
}

export function pattern(p) {
  if (!supported || !p?.length) return;
  try { navigator.vibrate(p); } catch { /* blocked */ }
}

export function thunk() {
  buzz(HAPTICS.thunkMs);
}

