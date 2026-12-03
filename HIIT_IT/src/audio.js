// Web Audio: load/decode, unlock on Start, schedule every cue up front.
import { SOUNDS, AUDIO } from './config.js';

const Ctx = window.AudioContext || window.webkitAudioContext;

let ctx = null;
let master = null;
const buffers = new Map();
let pending = [];

function ensureContext() {
  if (!ctx && Ctx) {
    ctx = new Ctx();
    master = ctx.createGain();
    master.gain.value = AUDIO.volume;
    master.connect(ctx.destination);
  }
  return ctx;
}

// Resolves to true if every sound decoded.
export async function loadSounds() {
  if (!ensureContext()) return false;
  const results = await Promise.allSettled(
    Object.entries(SOUNDS).map(async ([key, url]) => {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`${url}: ${res.status}`);
      const data = await res.arrayBuffer();
      const buf = await new Promise((ok, fail) => ctx.decodeAudioData(data, ok, fail));
      buffers.set(key, buf);
    }),
  );
  return results.every((r) => r.status === 'fulfilled');
}

export function duration(key) {
  return buffers.get(key)?.duration ?? 0;
}

// Must be called inside the Start click handler (mobile autoplay rule).
export async function unlock() {
  if (!ensureContext()) return false;
  if (ctx.state !== 'running') {
    try { await ctx.resume(); } catch { return false; }
  }
  return ctx.state === 'running';
}

export function currentTime() {
  return ctx ? ctx.currentTime : 0;
}

// cues: [{ key, at }], at relative to t0 (AudioContext time).
export function schedule(cues, t0) {
  cancelAll();
  if (!ctx) return;
  for (const { key, at } of cues) {
    const buf = buffers.get(key);
    if (!buf) continue;
    const node = ctx.createBufferSource();
    node.buffer = buf;
    node.connect(master);
    node.start(t0 + at);
    node.onended = () => {
      node.disconnect();
      pending = pending.filter((n) => n !== node);
    };
    pending.push(node);
  }
}

export function cancelAll() {
  for (const node of pending) {
    node.onended = null;
    try { node.stop(); } catch { /* not started */ }
    node.disconnect();
  }
  pending = [];
}
