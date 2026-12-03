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

const THEME_KEY = 'hiit-it:theme';

export function loadTheme() {
  try { return localStorage.getItem(THEME_KEY); } catch { return null; }
}

export function saveTheme(id) {
  try { localStorage.setItem(THEME_KEY, id); } catch { /* private mode */ }
}

export function save(settings) {
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* private mode */ }
}
