// Base class for every timer graphic (<retro-dial>, <apple-timer>, <sand-glass>).
// Owns value/unit/range logic, events, keyboard, wheel and ARIA. Subclasses
// draw: they implement render(), draw(), renderScale(animate), showLive(),
// rewind(), and set these elements in render():
//   this._root     wrapper div appended to the host
//   this._slider   focusable role="slider" element
//   this._unitBtn  <button> (unit toggle) or <div> (rounds: inert)
//   this._valueEl, this._unitEl, this._srEl  readout parts inside _unitBtn
import { DIALS, UNIT_TEXT } from '../config.js';
import { clamp, snap, convertUnit, toSeconds } from '../dial-math.js';
import * as haptics from '../haptics.js';

export const SVG_NS = 'http://www.w3.org/2000/svg';
export const fmtNum = (v) => String(v).replace('.', ',');

export function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}

let uid = 0;
export const nextId = (prefix) => `${prefix}-${++uid}`;

export class TimerControl extends HTMLElement {
  static get observedAttributes() { return ['disabled']; }

  constructor() {
    super();
    this._value = 0;
    this._unit = 'sec';
    this._live = false;
    this._built = false;
  }

  connectedCallback() {
    if (this._built) return;
    this._built = true;
    this.classList.add('timer');
    this._cfg = DIALS[this.getAttribute('name')];
    this._units = (this.getAttribute('units') || this._cfg.units.join(',')).split(',');
    this._unit = this.getAttribute('unit') || this._units[0];
    if (!this._units.includes(this._unit)) this._unit = this._units[0];
    this._value = this._clampToRange(Number(this.getAttribute('value') ?? this._range.min));
    this.render();
    this.append(this._root);
    this.renderScale(false);
    this._bindCommon();
    this.bind();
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
    if (this._built) { this.renderScale(false); this._value = this._clampToRange(this._value); this._update(); }
  }

  get seconds() { return toSeconds(this._value, this._unit); }

  get disabled() { return this.hasAttribute('disabled'); }
  set disabled(on) { this.toggleAttribute('disabled', !!on); }

  attributeChangedCallback() {
    if (!this._built) return;
    this._slider.setAttribute('aria-disabled', String(this.disabled));
    if (this._unitBtn.tagName === 'BUTTON') this._unitBtn.disabled = this.disabled;
  }

  get label() { return this.getAttribute('label') || this._cfg.label; }
  get canToggle() { return this._units.length > 1; }
  get isLive() { return this._live; }

  toggleUnit() {
    if (!this.canToggle || this.disabled) return;
    const from = this._unit;
    const to = this._units[(this._units.indexOf(from) + 1) % this._units.length];
    this._value = convertUnit(this._value, from, to, this._cfg.ranges[to]);
    this._unit = to;
    this.renderScale(true);
    this._update();
    haptics.thunk();
    this._emit('change');
  }

  // ---- for subclasses -----------------------------------------------------

  get _range() { return this._cfg.ranges[this._unit]; }

  // Where a scale starts on screen: 0 for durations (sand/band run down to
  // zero), the real minimum for counts.
  get _displayMin() { return this._unit === 'rounds' ? this._range.min : 0; }

  _clampToRange(v) {
    const { min, max, step } = this._range;
    return snap(Number.isFinite(v) ? v : min, min, max, step);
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

  _update() {
    this.draw();
    const { min, max } = this._range;
    const u = UNIT_TEXT[this._unit];
    this._valueEl.textContent = fmtNum(this._value);
    this._unitEl.textContent = u.short;
    const s = this._slider;
    s.setAttribute('aria-valuemin', min);
    s.setAttribute('aria-valuemax', max);
    s.setAttribute('aria-valuenow', this._value);
    s.setAttribute('aria-valuetext', `${fmtNum(this._value)} ${this._value === 1 ? u.one : u.many}`);
    if (this.canToggle) {
      const next = this._units[(this._units.indexOf(this._unit) + 1) % this._units.length];
      this._srEl.textContent = `(${this.label}: cambiar a ${UNIT_TEXT[next].many})`;
    }
  }

  // Readout/toggle element shared by all graphics.
  _makeUnitButton(className) {
    const btn = document.createElement(this.canToggle ? 'button' : 'div');
    btn.className = className;
    if (this.canToggle) btn.type = 'button';
    else { btn.classList.add('is-inert'); btn.setAttribute('aria-hidden', 'true'); }
    this._valueEl = document.createElement('span');
    this._valueEl.className = 't-value';
    this._unitEl = document.createElement('span');
    this._unitEl.className = 't-unit';
    this._srEl = document.createElement('span');
    this._srEl.className = 'sr-only';
    btn.append(this._valueEl, ' ', this._unitEl, ' ', this._srEl);
    this._unitBtn = btn;
    return btn;
  }

  _makeSlider(className) {
    const s = document.createElement('div');
    s.className = className;
    s.tabIndex = 0;
    s.setAttribute('role', 'slider');
    s.setAttribute('aria-label', this.label);
    this._slider = s;
    return s;
  }

  _setLiveText(text, unitText) {
    if (text !== undefined) this._valueEl.textContent = text;
    if (unitText !== undefined) this._unitEl.textContent = unitText;
  }

  // Cross-fade an SVG scale group (unit swap).
  _swapGroup(parent, old, next, animate) {
    if (!old) { parent.append(next); return; }
    if (!animate) { old.replaceWith(next); return; }
    next.classList.add('is-entering');
    old.classList.add('is-leaving');
    old.after(next);
    requestAnimationFrame(() => requestAnimationFrame(() => next.classList.remove('is-entering')));
    const ms = parseFloat(getComputedStyle(this).getPropertyValue('--dur-marker-swap')) || 0;
    setTimeout(() => old.remove(), ms + 40);
  }

  _bindCommon() {
    this._root.addEventListener('wheel', (e) => {
      if (this.disabled) return;
      e.preventDefault();
      if (e.deltaY !== 0) this._stepBy(e.deltaY < 0 ? 1 : -1);
    }, { passive: false });

    this._slider.addEventListener('keydown', (e) => {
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

  // Subclass hooks (no-ops here).
  render() {}
  draw() {}
  renderScale() {}
  bind() {}
  showLive() {}
  rewind() {}
}
