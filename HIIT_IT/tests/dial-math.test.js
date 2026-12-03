import { describe, it, expect } from 'vitest';
import {
  valueToAngle, angleToValue, snap, angleDelta, pointerAngle, convertUnit, scaleMarks,
} from '../src/dial-math.js';
import { DIALS } from '../src/config.js';

const workSec = DIALS.work.ranges.sec;
const workMin = DIALS.work.ranges.min;
const restSec = DIALS.rest.ranges.sec;

describe('valueToAngle / angleToValue', () => {
  it('maps the range onto a 300° sweep', () => {
    expect(valueToAngle(5, 5, 60)).toBe(-150);
    expect(valueToAngle(60, 5, 60)).toBe(150);
    expect(valueToAngle(32.5, 5, 60)).toBe(0);
  });

  it('round-trips every step', () => {
    for (let v = 5; v <= 60; v += 5) {
      expect(angleToValue(valueToAngle(v, 5, 60), 5, 60, 5)).toBe(v);
    }
  });

  it('snaps to step and clamps at the hard stops', () => {
    expect(angleToValue(-149, 5, 60, 5)).toBe(5);
    expect(angleToValue(-200, 5, 60, 5)).toBe(5);
    expect(angleToValue(400, 5, 60, 5)).toBe(60);
    expect(angleToValue(valueToAngle(1.6, 0.5, 10), 0.5, 10, 0.5)).toBe(1.5);
  });
});

describe('snap', () => {
  it('avoids float noise', () => {
    expect(snap(0.1 + 0.2, 0, 1, 0.1)).toBe(0.3);
    expect(snap(7.3, 0.5, 10, 0.5)).toBe(7.5);
  });
});

describe('angleDelta (wrap-around)', () => {
  it('takes the short way across ±180°', () => {
    expect(angleDelta(170, -170)).toBe(20);
    expect(angleDelta(-170, 170)).toBe(-20);
    expect(angleDelta(10, 30)).toBe(20);
    expect(angleDelta(0, 180)).toBe(180);
  });
});

describe('pointerAngle', () => {
  it('0° at 12 o\'clock, clockwise positive', () => {
    expect(pointerAngle(0, -1)).toBeCloseTo(0);
    expect(pointerAngle(1, 0)).toBeCloseTo(90);
    expect(pointerAngle(-1, 0)).toBeCloseTo(-90);
  });
});

describe('convertUnit (D2)', () => {
  it('keeps the duration, snapped and clamped', () => {
    expect(convertUnit(45, 'sec', 'min', workMin)).toBe(1);
    expect(convertUnit(2, 'min', 'sec', workSec)).toBe(60);
    expect(convertUnit(30, 'sec', 'min', workMin)).toBe(0.5);
    expect(convertUnit(5, 'sec', 'min', workMin)).toBe(0.5);
    expect(convertUnit(0.5, 'min', 'sec', workSec)).toBe(30);
    expect(convertUnit(0, 'sec', 'min', DIALS.rest.ranges.min)).toBe(0.5);
    expect(convertUnit(0.5, 'min', 'sec', restSec)).toBe(30);
  });
});

describe('scaleMarks', () => {
  it('labels every labelEvery, ticks every minorEvery', () => {
    const marks = scaleMarks(workSec);
    expect(marks.length).toBe(12);
    expect(marks.filter((m) => m.major).map((m) => m.value)).toEqual([10, 20, 30, 40, 50, 60]);
    expect(scaleMarks(workMin).filter((m) => m.major).map((m) => m.value)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(scaleMarks(DIALS.rounds.ranges.rounds).filter((m) => m.major).length).toBe(10);
  });
});
