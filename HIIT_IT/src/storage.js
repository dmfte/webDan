// D8: persist last settings in localStorage.
import { DEFAULTS } from './config.js';

const KEY = 'hiit-it:settings:v1';

export function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
    return {
      work: { ...DEFAULTS.work, ...saved.work },
      rest: { ...DEFAULTS.rest, ...saved.rest },
      rounds: { ...DEFAULTS.rounds, ...saved.rounds },
      alerts: ['sound', 'vibrate', 'both'].includes(saved.alerts) ? saved.alerts : DEFAULTS.alerts,
    };
  } catch {
    return structuredClone(DEFAULTS);
  }
}

const GRAPHIC_KEY = 'hiit-it:graphic';
const paletteKey = (graphic) => `hiit-it:palette:${graphic}`;
const LEGACY_THEME_KEY = 'hiit-it:theme'; // knob palette before graphics existed

function get(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function set(key, value) {
  try { localStorage.setItem(key, value); } catch { /* private mode */ }
}

export const loadGraphic = () => get(GRAPHIC_KEY);
export const saveGraphic = (id) => set(GRAPHIC_KEY, id);
export const loadPalette = (graphic) => get(paletteKey(graphic))
  || (graphic === 'knob' ? get(LEGACY_THEME_KEY) : null);
export const savePalette = (graphic, id) => set(paletteKey(graphic), id);

export function save(settings) {
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* private mode */ }
}
