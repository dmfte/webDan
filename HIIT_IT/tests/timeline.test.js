import { describe, it, expect } from 'vitest';
import {
  buildTimeline, cuesOf, vibeCuesOf, stateAt, totalDuration, leadInFromDuration, sessionSeconds,
} from '../src/engine/timeline.js';

const keys = (cues) => cues.map((c) => `${c.key}@${c.at}`);

describe('leadInFromDuration', () => {
  it('rounds up to 0.5s with a 3s minimum', () => {
    expect(leadInFromDuration(5.0)).toBe(5);
    expect(leadInFromDuration(5.02)).toBe(5); // decoder padding tolerance
    expect(leadInFromDuration(5.2)).toBe(5.5);
    expect(leadInFromDuration(1.2)).toBe(3);
    expect(leadInFromDuration(0)).toBe(3);
    expect(leadInFromDuration(NaN)).toBe(3);
  });
});

describe('buildTimeline', () => {
  it('normal session: lead-in, work/rest pairs, no final rest', () => {
    const tl = buildTimeline({ workSec: 5, restSec: 5, rounds: 3, leadInSec: 5 });
    expect(tl.map((s) => `${s.phase}${s.round}`)).toEqual(
      ['lead-in0', 'work1', 'rest1', 'work2', 'rest2', 'work3'],
    );
    expect(totalDuration(tl)).toBe(5 + 5 * 3 + 5 * 2);
    expect(keys(cuesOf(tl))).toEqual([
      'start@0', 'work-end@10', 'rest-end@15', 'work-end@20', 'rest-end@25', 'finish@30',
    ]);
  });

  it('rest = 0: no rest segments, only rest-end at boundaries', () => {
    const tl = buildTimeline({ workSec: 20, restSec: 0, rounds: 3, leadInSec: 3 });
    expect(tl.map((s) => s.phase)).toEqual(['lead-in', 'work', 'work', 'work']);
    expect(keys(cuesOf(tl))).toEqual(['start@0', 'rest-end@23', 'rest-end@43', 'finish@63']);
  });

  it('rounds = 1: lead-in then a single work ending in finish', () => {
    const tl = buildTimeline({ workSec: 30, restSec: 15, rounds: 1, leadInSec: 5 });
    expect(tl.map((s) => s.phase)).toEqual(['lead-in', 'work']);
    expect(keys(cuesOf(tl))).toEqual(['start@0', 'finish@35']);
  });

  it('minute-based intervals', () => {
    const tl = buildTimeline({ workSec: 1.5 * 60, restSec: 0.5 * 60, rounds: 2, leadInSec: 5 });
    expect(keys(cuesOf(tl))).toEqual(['start@0', 'work-end@95', 'rest-end@125', 'finish@215']);
  });
});

describe('pre-stop cue', () => {
  it('ends exactly when the session ends', () => {
    const tl = buildTimeline({ workSec: 30, restSec: 10, rounds: 2, leadInSec: 5 });
    const cues = cuesOf(tl, { preStopSec: 3 });
    expect(keys(cues)).toEqual(['start@0', 'work-end@35', 'rest-end@45', 'pre-stop@72', 'finish@75']);
  });

  it('never starts before the final work interval', () => {
    const tl = buildTimeline({ workSec: 2, restSec: 5, rounds: 1, leadInSec: 3 });
    expect(cuesOf(tl, { preStopSec: 3 }).find((c) => c.key === 'pre-stop').at).toBe(3);
  });
});

describe('vibeCuesOf', () => {
  it('countdown, every phase start, final 3 s warning and finish', () => {
    const tl = buildTimeline({ workSec: 10, restSec: 5, rounds: 2, leadInSec: 5 });
    expect(keys(vibeCuesOf(tl))).toEqual([
      'lead-in@0', 'countdown@2', 'countdown@3', 'countdown@4',
      'work-start@5', 'rest-start@15', 'work-start@20',
      'pre-stop@27', 'pre-stop@28', 'pre-stop@29', 'finish@30',
    ]);
  });

  it('rest = 0: back-to-back work starts, no rest buzz', () => {
    const tl = buildTimeline({ workSec: 5, restSec: 0, rounds: 2, leadInSec: 3 });
    const k = keys(vibeCuesOf(tl));
    expect(k.filter((c) => c.startsWith('work-start'))).toEqual(['work-start@3', 'work-start@8']);
    expect(k.some((c) => c.startsWith('rest-start'))).toBe(false);
  });

  it('short final work keeps warnings inside it', () => {
    const tl = buildTimeline({ workSec: 2, restSec: 5, rounds: 1, leadInSec: 3 });
    expect(keys(vibeCuesOf(tl)).filter((c) => c.startsWith('pre-stop'))).toEqual(['pre-stop@4']);
  });
});

describe('stateAt', () => {
  const tl = buildTimeline({ workSec: 5, restSec: 5, rounds: 3, leadInSec: 5 });

  it('reports phase, round and remaining times', () => {
    expect(stateAt(tl, 0)).toMatchObject({ phase: 'lead-in', round: 0, remainingInPhase: 5, totalRemaining: 30, done: false });
    expect(stateAt(tl, 7)).toMatchObject({ phase: 'work', round: 1, remainingInPhase: 3, phaseDuration: 5 });
    expect(stateAt(tl, 10)).toMatchObject({ phase: 'rest', round: 1, remainingInPhase: 5 });
    expect(stateAt(tl, 29.5)).toMatchObject({ phase: 'work', round: 3, totalRemaining: 0.5 });
  });

  it('is done at and after the end', () => {
    expect(stateAt(tl, 30).done).toBe(true);
    expect(stateAt(tl, 999)).toMatchObject({ done: true, totalRemaining: 0 });
  });

  it('clamps negative elapsed to the start', () => {
    expect(stateAt(tl, -0.1)).toMatchObject({ phase: 'lead-in', remainingInPhase: 5 });
  });
});

describe('sessionSeconds', () => {
  it('excludes lead-in and the final rest', () => {
    expect(sessionSeconds({ workSec: 30, restSec: 15, rounds: 8 })).toBe(345);
  });
});
