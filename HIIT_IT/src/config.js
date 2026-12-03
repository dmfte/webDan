// Central configuration: dial ranges, sounds, defaults.

export const DIALS = {
  work: {
    label: 'TRABAJO',
    units: ['sec', 'min'],
    ranges: {
      sec: { min: 5, max: 60, step: 5, labelEvery: 10, minorEvery: 5 },
      min: { min: 0.5, max: 10, step: 0.5, labelEvery: 1, minorEvery: 0.5 },
    },
  },
  rest: {
    label: 'DESCANSO',
    units: ['sec', 'min'],
    ranges: {
      sec: { min: 0, max: 60, step: 5, labelEvery: 10, minorEvery: 5 },
      min: { min: 0.5, max: 10, step: 0.5, labelEvery: 1, minorEvery: 0.5 },
    },
  },
  rounds: {
    label: 'RONDAS',
    units: ['rounds'],
    ranges: {
      rounds: { min: 1, max: 20, step: 1, labelEvery: 2, minorEvery: 1 },
    },
  },
};

export const UNIT_TEXT = {
  sec: { short: 'SEG', one: 'segundo', many: 'segundos' },
  min: { short: 'MIN', one: 'minuto', many: 'minutos' },
  rounds: { short: 'RONDAS', one: 'ronda', many: 'rondas' },
};

// D10
export const DEFAULTS = {
  work: { value: 30, unit: 'sec' },
  rest: { value: 15, unit: 'sec' },
  rounds: { value: 8, unit: 'rounds' },
  vibeMs: 8,
};

// Keys map to files under ./sounds/. Change names/formats here only.
export const SOUNDS = {
  start: 'sounds/start.mp3',
  'work-end': 'sounds/work-end.mp3',
  'rest-end': 'sounds/rest-end.mp3',
  finish: 'sounds/finish.mp3',
  'pre-stop': 'sounds/pre-stop.mp3',
};

export const AUDIO = {
  volume: 0.9,
  leadInMinSec: 3,
  leadInRoundTo: 0.5,
  preStopFallbackSec: 3,
};

export const HAPTICS = {
  tickThrottleMs: 25,
  thunkMs: 25,
  vibeMin: 0,
  vibeMax: 40,
};

export const SWEEP = { from: -150, to: 150 };
export const TAP = { maxMovePx: 6, maxMs: 350, capRadius: 0.3 };
