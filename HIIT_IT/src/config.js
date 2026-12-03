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
  alerts: 'both', // 'sound' | 'vibrate' | 'both'
};

export const ALERT_MODES = [
  { id: 'sound', name: 'Sonido' },
  { id: 'vibrate', name: 'Vibración' },
  { id: 'both', name: 'Ambos' },
];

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
  tickMs: 15,
  tickThrottleMs: 25,
  thunkMs: 25,
  // Session alerts when vibration is on (navigator.vibrate patterns, ms).
  patterns: {
    'lead-in': [60],               // Start pressed
    countdown: [90],               // last 3 s of the lead-in, once per second
    'work-start': [450],           // go! (also between back-to-back rounds)
    'rest-start': [160, 120, 160], // double buzz
    'pre-stop': [90],              // last 3 s of the final work, once per second
    finish: [300, 150, 300, 150, 700],
  },
};

// Graphics (how the three controls are drawn) and their colour palettes.
// Each palette id has a file in styles/themes/<graphic>/<id>.css. The first
// palette is the graphic's default.
export const GRAPHICS = [
  {
    id: 'knob', name: 'Perilla', tag: 'retro-dial',
    palettes: [
      { id: 'retro-mechanical', name: 'Retro mecánico' },
      { id: 'lab-white', name: 'Laboratorio' },
      { id: 'night-cockpit', name: 'Cabina nocturna' },
      { id: 'kitchen-70s', name: 'Cocina 70' },
    ],
  },
  {
    id: 'apple', name: 'Manzana', tag: 'apple-timer',
    palettes: [
      { id: 'apple-metal', name: 'Metálica' },
      { id: 'apple-plastic', name: 'Plástico' },
      { id: 'apple-real', name: 'Realista' },
      { id: 'apple-cartoon', name: 'Caricatura' },
    ],
  },
  {
    id: 'hourglass', name: 'Reloj de arena', tag: 'sand-glass',
    palettes: [
      { id: 'sand-real', name: 'Realista' },
      { id: 'sand-toy', name: 'Juguete' },
      { id: 'sand-silver', name: 'Plata' },
      { id: 'sand-gold', name: 'Oro' },
    ],
  },
];
export const DEFAULT_GRAPHIC = 'knob';

export const SWEEP = { from: -150, to: 150 };
export const TAP = { maxMovePx: 6, maxMs: 350, capRadius: 0.3 };
