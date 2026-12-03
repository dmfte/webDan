// <retro-dial>: a mechanical rotary dial (light DOM, themed by CSS tokens).
import { DIALS, UNIT_TEXT, TAP } from '../config.js';
import {
  SWEEP_MIN, SWEEP_MAX, clamp, valueToAngle, angleToValue, snap,
  angleDelta, pointerAngle, convertUnit, toSeconds, scaleMarks,
} from '../dial-math.js';
import * as haptics from '../haptics.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const KNOB_R = 0.36; // knob radius as a fraction of dial width
const DEAD_R = 0.06; // ignore angle noise this close to the center

const fmtNum = (v) => String(v).replace('.', ',');

function polar(r, deg) {
  const a = (deg * Math.PI) / 180;
  return [100 + r * Math.sin(a), 100 - r * Math.cos(a)];
}

function svgEl(tag, attrs) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}

function arcPath(r, from, to) {
  const [x1, y1] = polar(r, from);
  const [x2, y2] = polar(r, to);
  const large = to - from > 180 ? 1 : 0;
  return `M ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2}`;
}

export class RetroDial extends HTMLElement {
  constructor() {
    super();
    this._value = 0;
    this._unit = 'sec';
    this._drag = null;
    this._live = false;
    this._built = false;
  }

  connectedCallback() {
    if (this._built) return;
    this._built = true;
    const name = this.getAttribute('name');
    this._cfg = DIALS[name];
    this._units = (this.getAttribute('units') || this._cfg.units.join(',')).split(',');
    this._unit = this.getAttribute('unit') || this._units[0];
    this._value = this._clampToRange(Number(this.getAttribute('value') ?? this._range.min));
    this._render();
    this._bind();
    this._update();
  }

  // ---- public API -------------------------------------------------------

  get value() { return this._value; }
  set value(v) {
    this._value = this._clampToRange(Number(v));
    if (this._built) this._update();
  }

  get unit() { return this._unit; }
  set unit(u) {
    if (!this._units?.includes(u)) return;
    this._unit = u;
    if (this._built) { this._renderScale(false); this._value = this._clampToRange(this._value); this._update(); }
  }

  get seconds() { return toSeconds(this._value, this._unit); }

  get disabled() { return this.hasAttribute('disabled'); }
  set disabled(on) { this.toggleAttribute('disabled', !!on); }

  static get observedAttributes() { return ['disabled']; }
  attributeChangedCallback() {
    if (!this._built) return;
    const off = this.disabled;
    this._knob.setAttribute('aria-disabled', String(off));
    if (this._cap.tagName === 'BUTTON') this._cap.disabled = off;
  }

  // Live indicator while the timer runs. Either `fraction` (0..1 of the set
  // value, sweeping toward the min stop) or a scale `value`.
  showLive({ fraction, value, text, unitText, active = false }) {
    this._live = true;
    this._root.classList.add('is-live');
    this._root.classList.remove('is-rewinding');
    let angle;
    if (fraction !== undefined) {
      const setAngle = valueToAngle(this._value, this._range.min, this._range.max);
      angle = SWEEP_MIN + (setAngle - SWEEP_MIN) * clamp(fraction, 0, 1);
    } else {
      angle = valueToAngle(clamp(value, this._range.min, this._range.max), this._range.min, this._range.max);
    }
    this._setAngle(angle);
    if (text !== undefined) this._valueEl.textContent = text;
    if (unitText !== undefined) this._unitEl.textContent = unitText;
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

  // ---- internals --------------------------------------------------------

  get _range() { return this._cfg.ranges[this._unit]; }

  _clampToRange(v) {
    const { min, max, step } = this._range;
    return snap(Number.isFinite(v) ? v : min, min, max, step);
  }

  _render() {
    const label = this.getAttribute('label') || this._cfg.label;
    const toggles = this._units.length > 1;
    this._root = document.createElement('div');
    this._root.className = 'rd';
    this._root.dataset.name = this.getAttribute('name');

    const bezel = document.createElement('div');
    bezel.className = 'rd-bezel';

    this._svg = svgEl('svg', { class: 'rd-face', viewBox: '0 0 200 200', 'aria-hidden': 'true' });
    this._svg.append(svgEl('circle', { class: 'rd-face-disc', cx: 100, cy: 100, r: 90 }));

    this._knob = document.createElement('div');
    this._knob.className = 'rd-knob';
    this._knob.tabIndex = 0;
    this._knob.setAttribute('role', 'slider');
    this._knob.setAttribute('aria-label', label);
    const pointer = document.createElement('span');
    pointer.className = 'rd-pointer';
    this._knob.append(pointer);

    this._cap = document.createElement(toggles ? 'button' : 'div');
    this._cap.className = 'rd-cap';
    if (toggles) {
      this._cap.type = 'button';
    } else {
      this._cap.classList.add('is-inert');
      this._cap.setAttribute('aria-hidden', 'true');
    }
    this._valueEl = document.createElement('span');
    this._valueEl.className = 'rd-value';
    this._unitEl = document.createElement('span');
    this._unitEl.className = 'rd-unit';
    this._srEl = document.createElement('span');
    this._srEl.className = 'sr-only';
    this._cap.append(this._valueEl, ' ', this._unitEl, ' ', this._srEl);

    this._root.append(bezel, this._svg, this._knob, this._cap);
    this.append(this._root);
    this._renderScale(false);
  }

  _renderScale(animate) {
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
    if (!old) { this._svg.append(g); return; }
    if (!animate) { old.replaceWith(g); return; }
    g.classList.add('is-entering');
    old.classList.add('is-leaving');
    old.after(g);
    requestAnimationFrame(() => requestAnimationFrame(() => g.classList.remove('is-entering')));
    const ms = parseFloat(getComputedStyle(this).getPropertyValue('--dur-marker-swap')) || 0;
    setTimeout(() => old.remove(), ms + 40);
  }

  _setAngle(deg) {
    this._knob.style.setProperty('--angle', `${deg}deg`);
  }

  _update() {
    const { min, max } = this._range;
    const u = UNIT_TEXT[this._unit];
    this._setAngle(valueToAngle(this._value, min, max));
    this._valueEl.textContent = fmtNum(this._value);
    this._unitEl.textContent = u.short;
    this._knob.setAttribute('aria-valuemin', min);
    this._knob.setAttribute('aria-valuemax', max);
    this._knob.setAttribute('aria-valuenow', this._value);
    this._knob.setAttribute('aria-valuetext', `${fmtNum(this._value)} ${this._value === 1 ? u.one : u.many}`);
    if (this._cap.tagName === 'BUTTON') {
      const next = this._units[(this._units.indexOf(this._unit) + 1) % this._units.length];
      this._srEl.textContent = `(${this.getAttribute('label') || this._cfg.label}: cambiar a ${UNIT_TEXT[next].many})`;
    }
  }

  _emit(type) {
    this.dispatchEvent(new CustomEvent(type, {
      bubbles: true,
      detail: { value: this._value, unit: this._unit, seconds: this.seconds },
    }));
  }

  // Returns true if the value changed.
  _commit(v, { haptic = true } = {}) {
    const next = this._clampToRange(v);
    if (next === this._value) return false;
    this._value = next;
    this._update();
    if (haptic) haptics.tick();
    this._emit('input');
    return true;
  }

  _stepBy(n) {
    const { min, max, step } = this._range;
    const target = clamp(this._value + n * step, min, max);
    if (target === this._value) { haptics.thunk(); return; }
    this._commit(target);
    if (target === min || target === max) haptics.thunk();
    this._emit('change');
  }

  toggleUnit() {
    if (this._units.length < 2 || this.disabled) return;
    const from = this._unit;
    const to = this._units[(this._units.indexOf(from) + 1) % this._units.length];
    const nextRange = this._cfg.ranges[to];
    this._value = convertUnit(this._value, from, to, nextRange);
    this._unit = to;
    this._renderScale(true);
    this._update();
    haptics.thunk();
    this._emit('change');
  }

  _bind() {
    const root = this._root;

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
      this._knob.focus({ preventScroll: true, focusVisible: false });
      const inCap = dist <= rect.width * (TAP.capRadius / 2);
      this._drag = {
        id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: performance.now(),
        cx, cy, w: rect.width, inCap, moved: false, startValue: this._value,
        last: dist > rect.width * DEAD_R ? pointerAngle(dx, dy) : null,
        acc: valueToAngle(this._value, this._range.min, this._range.max),
        atStop: false,
      };
      if (inCap && this._units.length > 1) this._cap.classList.add('is-pressed');
    });

    root.addEventListener('pointermove', (e) => {
      const d = this._drag;
      if (!d || e.pointerId !== d.id) return;
      if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) >= TAP.maxMovePx) {
        d.moved = true;
        this._cap.classList.remove('is-pressed');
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
      this._cap.classList.remove('is-pressed');
      if (root.hasPointerCapture(e.pointerId)) root.releasePointerCapture(e.pointerId);
      const tap = !cancelled && d.inCap && !d.moved && performance.now() - d.t0 < TAP.maxMs;
      if (tap) this.toggleUnit();
      else if (this._value !== d.startValue) this._emit('change');
    };
    root.addEventListener('pointerup', (e) => end(e, false));
    root.addEventListener('pointercancel', (e) => end(e, true));

    // Keyboard-generated clicks only (pointer taps are handled above).
    if (this._cap.tagName === 'BUTTON') {
      this._cap.addEventListener('click', (e) => { if (e.detail === 0) this.toggleUnit(); });
    }

    root.addEventListener('wheel', (e) => {
      if (this.disabled) return;
      e.preventDefault();
      if (e.deltaY !== 0) this._stepBy(e.deltaY < 0 ? 1 : -1);
    }, { passive: false });

    this._knob.addEventListener('keydown', (e) => {
      if (this.disabled) return;
      const { min, max } = this._range;
      const steps = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 5, PageDown: -5 };
      if (e.key in steps) this._stepBy(steps[e.key]);
      else if (e.key === 'Home') { if (this._commit(min)) this._emit('change'); haptics.thunk(); }
      else if (e.key === 'End') { if (this._commit(max)) this._emit('change'); haptics.thunk(); }
      else return;
      e.preventDefault();
    });
  }
}

customElements.define('retro-dial', RetroDial);
