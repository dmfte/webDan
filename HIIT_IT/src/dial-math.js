// Pure value <-> angle math for <retro-dial>. No DOM.

export const SWEEP_MIN = -150;
export const SWEEP_MAX = 150;
const SPAN = SWEEP_MAX - SWEEP_MIN;

const tidy = (x) => Math.round(x * 1e6) / 1e6;
export const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

export function valueToAngle(value, min, max) {
  if (max === min) return SWEEP_MIN;
  return SWEEP_MIN + (SPAN * (value - min)) / (max - min);
}

export function snap(value, min, max, step) {
  const k = Math.round((value - min) / step);
  return tidy(clamp(min + k * step, min, max));
}

export function angleToValue(angle, min, max, step) {
  const a = clamp(angle, SWEEP_MIN, SWEEP_MAX);
  const raw = min + ((a - SWEEP_MIN) / SPAN) * (max - min);
  return snap(raw, min, max, step);
}

// Shortest signed difference between two angles in degrees, in (-180, 180].
export function angleDelta(from, to) {
  let d = (to - from) % 360;
  if (d > 180) d -= 360;
  if (d <= -180) d += 360;
  return d;
}

// Pointer position -> dial angle (0 = 12 o'clock, clockwise positive).
export function pointerAngle(dx, dy) {
  return (Math.atan2(dx, -dy) * 180) / Math.PI;
}

export function toSeconds(value, unit) {
  return unit === 'min' ? value * 60 : value;
}

// D2: keep the real duration, snapped and clamped to the new scale.
export function convertUnit(value, fromUnit, toUnit, range) {
  if (fromUnit === toUnit) return snap(value, range.min, range.max, range.step);
  const sec = toSeconds(value, fromUnit);
  const next = toUnit === 'min' ? sec / 60 : sec;
  return snap(next, range.min, range.max, range.step);
}

// Positions of scale marks, generated from a range config.
export function scaleMarks({ min, max, labelEvery, minorEvery }) {
  const marks = [];
  const n = Math.round((max - min) / minorEvery);
  for (let i = 0; i <= n; i++) {
    const v = tidy(min + i * minorEvery);
    const ratio = v / labelEvery;
    const major = Math.abs(ratio - Math.round(ratio)) < 1e-6;
    marks.push({ value: v, major, angle: valueToAngle(v, min, max) });
  }
  return marks;
}
