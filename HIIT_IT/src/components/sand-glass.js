// <sand-glass>: "Reloj de arena" graphic — an hourglass. The sand in the top
// bulb is the value: drag up/down on the top bulb or on the slider rail beside
// it. While running, sand drains into the bottom bulb; at the end of a phase
// the glass flips over and refills. Tap the readout on the base for sec/min.
import { clamp, scaleMarks } from '../dial-math.js';
import * as haptics from '../haptics.js';
import { TimerControl, svgEl, fmtNum, nextId } from './timer-control.js';

const NECK = 96;     // y of the neck
const TOP_Y = 28;    // highest sand level in the top bulb
const FILL_H = NECK - TOP_Y;
const BOTTOM = 168;  // floor of the bottom bulb
const RAIL_X = 163;

const GLASS = 'M68 24 L132 24 C132 62 104 82 103 96 C104 110 132 130 132 168 '
  + 'L68 168 C68 130 96 110 97 96 C96 82 68 62 68 24 Z';
const SHINE = 'M75 30 C75 56 88 74 96 86 M75 162 C75 136 88 118 96 106';

// The bulbs are cone-like, so sand height isn't linear in amount: a small
// amount near the neck already rises noticeably. LEVEL_P softens that curve
// so the scale beside the rail stays readable. Heights are 0..1 of FILL_H.
const LEVEL_P = 0.65;
const topLevel = (amount) => clamp(amount, 0, 1) ** LEVEL_P;
const amountAtLevel = (level) => clamp(level, 0, 1) ** (1 / LEVEL_P);
const pileLevel = (amount) => 1 - (1 - clamp(amount, 0, 1)) ** LEVEL_P;

function stops(grad, list) {
  for (const [offset, cls] of list) grad.append(svgEl('stop', { offset, class: cls }));
  return grad;
}

export class SandGlass extends TimerControl {
  render() {
    const id = (s) => `${this._uid}-${s}`;
    this._uid = nextId('hg');
    this._root = document.createElement('div');
    this._root.className = 'hg';
    this._root.dataset.name = this.getAttribute('name');

    const svg = svgEl('svg', { class: 'hg-svg', viewBox: '0 0 200 200', 'aria-hidden': 'true' });
    const defs = svgEl('defs');
    const clip = svgEl('clipPath', { id: id('glass') });
    clip.append(svgEl('path', { d: GLASS }));
    const blur = svgEl('filter', { id: id('blur'), x: '-20%', y: '-200%', width: '140%', height: '500%' });
    blur.append(svgEl('feGaussianBlur', { stdDeviation: 3 }));
    defs.append(
      clip, blur,
      stops(svgEl('linearGradient', { id: id('plate'), x1: 0, y1: 0, x2: 0, y2: 1 }),
        [[0, 'hg-frame-hi'], [1, 'hg-frame-lo']]),
      stops(svgEl('linearGradient', { id: id('post'), x1: 0, y1: 0, x2: 1, y2: 0 }),
        [[0, 'hg-post-lo'], [0.45, 'hg-post-hi'], [1, 'hg-post-lo']]),
      stops(svgEl('linearGradient', { id: id('sand'), x1: 0, y1: 0, x2: 1, y2: 0 }),
        [[0, 'hg-sand-lo'], [0.5, 'hg-sand-hi'], [1, 'hg-sand-lo']]),
    );
    svg.append(defs);
    svg.append(svgEl('ellipse', { class: 'hg-ground', cx: 100, cy: 193, rx: 58, ry: 4, filter: `url(#${id('blur')})` }));

    // Everything that flips over at the end of a phase.
    const body = svgEl('g', { class: 'hg-body' });
    const post = (x) => svgEl('rect', { class: 'hg-post', x, y: 20, width: 7, height: 152, rx: 2, fill: `url(#${id('post')})` });
    body.append(post(55), post(138));
    body.append(svgEl('path', { class: 'hg-glass', d: GLASS }));

    const sand = svgEl('g', { 'clip-path': `url(#${id('glass')})`, fill: `url(#${id('sand')})` });
    this._topSand = svgEl('rect', { class: 'hg-sand', x: 60, width: 80 });
    this._pile = svgEl('path', { class: 'hg-sand' });
    this._stream = svgEl('line', { class: 'hg-stream', x1: 100, x2: 100, y1: NECK - 2 });
    sand.append(this._topSand, this._pile, this._stream);
    body.append(sand);
    body.append(
      svgEl('path', { class: 'hg-glass-shine', d: SHINE }),
      svgEl('path', { class: 'hg-glass-edge', d: GLASS }),
      svgEl('rect', { class: 'hg-plate', x: 48, y: 10, width: 104, height: 12, rx: 3, fill: `url(#${id('plate')})` }),
      svgEl('rect', { class: 'hg-plate', x: 42, y: 170, width: 116, height: 22, rx: 4, fill: `url(#${id('plate')})` }),
    );
    this._body = body;
    svg.append(body);

    // Slider rail (doesn't flip).
    const rail = svgEl('g', { class: 'hg-rail-g' });
    rail.append(svgEl('line', { class: 'hg-rail', x1: RAIL_X, x2: RAIL_X, y1: TOP_Y, y2: NECK }));
    this._scaleHost = svgEl('g');
    this._level = svgEl('line', { class: 'hg-level', x1: 132, x2: RAIL_X });
    this._handle = svgEl('circle', { class: 'hg-handle', cx: RAIL_X, r: 5.5 });
    rail.append(this._scaleHost, this._level, this._handle);
    svg.append(rail);
    this._svg = svg;

    this._root.append(svg, this._makeSlider('hg-hit'), this._makeUnitButton('hg-read'));
  }

  _fillOf(v) {
    const lo = this._displayMin;
    return clamp((v - lo) / (this._range.max - lo), 0, 1);
  }

  renderScale(animate) {
    const g = svgEl('g', { class: 'hg-scale' });
    let lastLabelY = -Infinity;
    const marks = scaleMarks({ ...this._range, min: this._displayMin }).reverse(); // top down
    for (const m of marks) {
      const y = NECK - topLevel(this._fillOf(m.value)) * FILL_H;
      g.append(svgEl('line', { class: m.major ? 'hg-tick' : 'hg-tick hg-tick-minor', x1: RAIL_X + 4, x2: RAIL_X + (m.major ? 9 : 6.5), y1: y, y2: y }));
      if (m.major && y - lastLabelY >= 7.5) { // skip labels that would overlap
        lastLabelY = y;
        const t = svgEl('text', { class: 'hg-num', x: RAIL_X + 12, y });
        t.textContent = fmtNum(m.value);
        g.append(t);
      }
    }
    const old = this._scale;
    this._scale = g;
    this._swapGroup(this._scaleHost, old, g, animate);
  }

  // top/bottom: amount of sand (0..1 of a full bulb) in each bulb.
  _paint(top, bottom) {
    const levelY = NECK - topLevel(top) * FILL_H;
    this._topSand.setAttribute('y', levelY);
    this._topSand.setAttribute('height', Math.max(0, NECK - levelY));
    const h = pileLevel(bottom) * FILL_H;
    this._pile.setAttribute('d', h <= 0.2 ? 'M0 0'
      : `M60 ${BOTTOM} L60 ${BOTTOM - h * 0.75} Q100 ${BOTTOM - h * 1.3} 140 ${BOTTOM - h * 0.75} L140 ${BOTTOM} Z`);
    this._stream.setAttribute('y2', BOTTOM - h * 1.05);
    const hy = levelY;
    this._handle.setAttribute('cy', hy);
    this._level.setAttribute('y1', hy);
    this._level.setAttribute('y2', hy);
    this._shownTop = top;
  }

  draw() {
    const f = this._fillOf(this._value);
    this._paint(f, 0);
  }

  // `fraction`: share of the set amount still in the top bulb (durations and
  // remaining rounds). `value`: a scale position, used when no fraction.
  showLive({ fraction, value, text, unitText, active = false }) {
    this._live = true;
    this._root.classList.remove('is-flipping');
    const set = this._fillOf(this._value);
    const f = fraction !== undefined ? clamp(fraction, 0, 1) : this._fillOf(value) / (set || 1);
    this._paint(set * f, set * (1 - f));
    this._setLiveText(text, unitText);
    this._root.classList.toggle('is-active', active);
    this._root.classList.add('is-live');
  }

  // Flip the glass over (sand ends up on top again), then refill.
  rewind() {
    if (!this._live) return;
    this._live = false;
    const set = this._fillOf(this._value);
    const drained = this._shownTop < set * 0.5;
    this._root.classList.remove('is-active', 'is-live');
    const ms = parseFloat(getComputedStyle(this).getPropertyValue('--dur-flip')) || 0;
    if (!drained || !ms) { this._update(); return; }
    this._root.classList.add('is-flipping');
    clearTimeout(this._flipT);
    this._flipT = setTimeout(() => {
      this._root.classList.remove('is-flipping');
      this._update();
    }, ms);
  }

  bind() {
    const hit = this._slider;
    const levelFrom = (e) => {
      const rect = this._root.getBoundingClientRect();
      const y = ((e.clientY - rect.top) / rect.height) * 200;
      const level = (NECK - y) / FILL_H;
      return level > 1 ? 1 + (level - 1) : amountAtLevel(level); // keep overshoot for the end-stop thunk
    };
    const apply = (raw, d) => {
      const f = clamp(raw, 0, 1);
      const lo = this._displayMin;
      const { min, max } = this._range;
      const v = clamp(lo + f * (max - lo), min, max);
      this._commit(v);
      const atStop = raw > 1.02 || this._value === min && raw < this._fillOf(min) - 0.02;
      if (atStop && !d.atStop) haptics.thunk();
      d.atStop = atStop;
    };

    hit.addEventListener('pointerdown', (e) => {
      if (this.disabled || this._drag || (e.pointerType === 'mouse' && e.button !== 0)) return;
      e.preventDefault();
      try { hit.setPointerCapture(e.pointerId); } catch { /* synthetic */ }
      hit.focus({ preventScroll: true, focusVisible: false });
      this._drag = { id: e.pointerId, startValue: this._value, atStop: false };
      this._root.classList.add('is-dragging');
      apply(levelFrom(e), this._drag);
    });
    hit.addEventListener('pointermove', (e) => {
      const d = this._drag;
      if (d && e.pointerId === d.id) apply(levelFrom(e), d);
    });
    const end = (e) => {
      const d = this._drag;
      if (!d || e.pointerId !== d.id) return;
      this._drag = null;
      this._root.classList.remove('is-dragging');
      if (hit.hasPointerCapture(e.pointerId)) hit.releasePointerCapture(e.pointerId);
      if (this._value !== d.startValue) this._emit('change');
    };
    hit.addEventListener('pointerup', end);
    hit.addEventListener('pointercancel', end);

    if (this.canToggle) this._unitBtn.addEventListener('click', () => this.toggleUnit());
  }
}

customElements.define('sand-glass', SandGlass);
