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
      vibeMs: Number.isFinite(saved.vibeMs) ? saved.vibeMs : DEFAULTS.vibeMs,
    };
  } catch {
    return structuredClone(DEFAULTS);
  }
}

export function save(settings) {
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* private mode */ }
}
