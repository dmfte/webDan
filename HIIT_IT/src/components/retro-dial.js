// <retro-dial>: "Perilla" graphic — a mechanical rotary knob.
import { TAP } from '../config.js';
import {
  SWEEP_MIN, SWEEP_MAX, clamp, valueToAngle, angleToValue,
  angleDelta, pointerAngle, scaleMarks,
} from '../dial-math.js';
import * as haptics from '../haptics.js';
import { TimerControl, svgEl, fmtNum } from './timer-control.js';

const KNOB_R = 0.36; // knob radius as a fraction of dial width
const DEAD_R = 0.06; // ignore angle noise this close to the center

function polar(r, deg) {
  const a = (deg * Math.PI) / 180;
  return [100 + r * Math.sin(a), 100 - r * Math.cos(a)];
}

function arcPath(r, from, to) {
  const [x1, y1] = polar(r, from);
  const [x2, y2] = polar(r, to);
  const large = to - from > 180 ? 1 : 0;
  return `M ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2}`;
}

export class RetroDial extends TimerControl {
  render() {
    this._root = document.createElement('div');
    this._root.className = 'rd';
    this._root.dataset.name = this.getAttribute('name');

    const bezel = document.createElement('div');
    bezel.className = 'rd-bezel';

    this._svg = svgEl('svg', { class: 'rd-face', viewBox: '0 0 200 200', 'aria-hidden': 'true' });
    this._svg.append(svgEl('circle', { class: 'rd-face-disc', cx: 100, cy: 100, r: 90 }));

    const knob = this._makeSlider('rd-knob');
    const pointer = document.createElement('span');
    pointer.className = 'rd-pointer';
    knob.append(pointer);

    this._root.append(bezel, this._svg, knob, this._makeUnitButton('rd-cap'));
  }

  renderScale(animate) {
    const g = svgEl('g', { class: 'rd-scale' });
    g.append(svgEl('path', { class: 'rd-arc', d: arcPath(89.5, SWEEP_MIN, SWEEP_MAX) }));
    for (const m of scaleMarks(this._range)) {
      const [x1, y1] = polar(89, m.angle);
      const [x2, y2] = polar(m.major ? 83.5 : 86, m.angle);
      g.append(svgEl('line', { class: m.major ? 'rd-tick' : 'rd-tick rd-tick-minor', x1, y1, x2, y2 }));
      if (m.major) {
        const [tx, ty] = polar(77.5, m.angle);
        const t = svgEl('text', { class: 'rd-num', x: tx, y: ty });
        t.textContent = fmtNum(m.value);
        g.append(t);
      }
    }
    const old = this._scale;
    this._scale = g;
    this._swapGroup(this._svg, old, g, animate);
  }

  draw() {
    const { min, max } = this._range;
    this._setAngle(valueToAngle(this._value, min, max));
  }

  _setAngle(deg) {
    this._slider.style.setProperty('--angle', `${deg}deg`);
  }

  // `value`: a scale position (rounds). `fraction`: 0..1 of the set value,
  // unwinding toward the min stop (durations).
  showLive({ fraction, value, text, unitText, active = false }) {
    this._live = true;
    this._root.classList.add('is-live');
    this._root.classList.remove('is-rewinding');
    const { min, max } = this._range;
    let angle;
    if (value !== undefined) {
      angle = valueToAngle(clamp(value, min, max), min, max);
    } else {
      const setAngle = valueToAngle(this._value, min, max);
      angle = SWEEP_MIN + (setAngle - SWEEP_MIN) * clamp(fraction, 0, 1);
    }
    this._setAngle(angle);
    this._setLiveText(text, unitText);
    this._root.classList.toggle('is-active', active);
  }

  // Spring back to the stored setting (300ms "rewind").
  rewind() {
    if (!this._live) return;
    this._live = false;
    this._root.classList.remove('is-live', 'is-active');
    this._root.classList.add('is-rewinding');
    this._update();
    clearTimeout(this._rewindT);
    this._rewindT = setTimeout(() => this._root.classList.remove('is-rewinding'), 450);
  }

  bind() {
    const root = this._root;
    const cap = this._unitBtn;

    root.addEventListener('pointerdown', (e) => {
      if (this.disabled || this._drag || (e.pointerType === 'mouse' && e.button !== 0)) return;
      const rect = root.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = e.clientX - cx;
      const dy = e.clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > rect.width * KNOB_R * 1.08) return; // outer ring scrolls the page
      e.preventDefault();
      try { root.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
      this._slider.focus({ preventScroll: true, focusVisible: false });
      const inCap = dist <= rect.width * (TAP.capRadius / 2);
      this._drag = {
        id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: performance.now(),
        cx, cy, w: rect.width, inCap, moved: false, startValue: this._value,
        last: dist > rect.width * DEAD_R ? pointerAngle(dx, dy) : null,
        acc: valueToAngle(this._value, this._range.min, this._range.max),
        atStop: false,
      };
      if (inCap && this.canToggle) cap.classList.add('is-pressed');
    });

    root.addEventListener('pointermove', (e) => {
      const d = this._drag;
      if (!d || e.pointerId !== d.id) return;
      if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) >= TAP.maxMovePx) {
        d.moved = true;
        cap.classList.remove('is-pressed');
      }
      const dx = e.clientX - d.cx;
      const dy = e.clientY - d.cy;
      if (Math.hypot(dx, dy) < d.w * DEAD_R) { d.last = null; return; }
      const a = pointerAngle(dx, dy);
      if (d.last === null) { d.last = a; return; }
      const delta = angleDelta(d.last, a);
      d.last = a;
      if (d.inCap && !d.moved) return;
      const raw = d.acc + delta;
      d.acc = clamp(raw, SWEEP_MIN, SWEEP_MAX);
      const hitStop = raw !== d.acc;
      const { min, max, step } = this._range;
      this._commit(angleToValue(d.acc, min, max, step));
      if (hitStop && !d.atStop) haptics.thunk();
      d.atStop = hitStop;
    });

    const end = (e, cancelled) => {
      const d = this._drag;
      if (!d || e.pointerId !== d.id) return;
      this._drag = null;
      cap.classList.remove('is-pressed');
      if (root.hasPointerCapture(e.pointerId)) root.releasePointerCapture(e.pointerId);
      const tap = !cancelled && d.inCap && !d.moved && performance.now() - d.t0 < TAP.maxMs;
      if (tap) this.toggleUnit();
      else if (this._value !== d.startValue) this._emit('change');
    };
    root.addEventListener('pointerup', (e) => end(e, false));
    root.addEventListener('pointercancel', (e) => end(e, true));

    // Keyboard-generated clicks only (pointer taps are handled above).
    if (this.canToggle) cap.addEventListener('click', (e) => { if (e.detail === 0) this.toggleUnit(); });
  }
}

customElements.define('retro-dial', RetroDial);
