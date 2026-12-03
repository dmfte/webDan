// <apple-timer>: "Manzana" graphic — a kitchen apple timer. The lower half
// is a drum that turns horizontally; numbers run around it and the value sits
// under a fixed triangle. Drag sideways to turn it (vertical swipes still
// scroll the page). Tap the readout to switch sec/min.
import { clamp, scaleMarks } from '../dial-math.js';
import * as haptics from '../haptics.js';
import { TimerControl, svgEl, fmtNum, nextId } from './timer-control.js';

const SPAN = 300;   // degrees of drum used by the scale
const RB = 86;      // drum radius at the band, in viewBox units
const BAND_Y = 106; // band line at the drum's sides; +7 at the front

const APPLE = 'M100 34 C86 22 58 20 38 34 C14 52 10 92 16 122 C24 160 52 192 82 192 '
  + 'C90 192 94 189 100 189 C106 189 110 192 118 192 C148 192 176 160 184 122 '
  + 'C190 92 186 52 162 34 C142 20 114 22 100 34 Z';
const SEAM = 'M8 100 Q100 118 192 100';
const LOWER = 'M0 100 Q100 118 200 100 L200 200 L0 200 Z';
const STEM = 'M100 38 C100 26 102 14 107 6';
const LEAF = 'M104 27 C112 12 130 8 146 12 C138 26 120 32 104 27 Z';

const ease = (t) => 1 - (1 - t) ** 3;

function stops(grad, list) {
  for (const [offset, cls] of list) grad.append(svgEl('stop', { offset, class: cls }));
  return grad;
}

function noiseMask(id, filterId, freq, matrix, octaves = 2) {
  const filter = svgEl('filter', { id: filterId, x: 0, y: 0, width: 1, height: 1 });
  filter.append(
    svgEl('feTurbulence', { type: 'fractalNoise', baseFrequency: freq, numOctaves: octaves, seed: 7 }),
    svgEl('feColorMatrix', { type: 'matrix', values: matrix }),
  );
  const mask = svgEl('mask', { id, x: 0, y: 0, width: 200, height: 200, maskUnits: 'userSpaceOnUse' });
  mask.append(svgEl('rect', { width: 200, height: 200, filter: `url(#${filterId})` }));
  return [filter, mask];
}

export class AppleTimer extends TimerControl {
  render() {
    const id = (s) => `${this._uid}-${s}`;
    this._uid = nextId('ap');
    this._root = document.createElement('div');
    this._root.className = 'ap';
    this._root.dataset.name = this.getAttribute('name');

    const svg = svgEl('svg', { class: 'ap-svg', viewBox: '0 0 200 200', 'aria-hidden': 'true' });
    const defs = svgEl('defs');
    defs.append(
      stops(svgEl('radialGradient', { id: id('top'), gradientUnits: 'userSpaceOnUse', cx: 70, cy: 52, r: 150 }),
        [[0, 'ap-top-hi'], [0.5, 'ap-top-mid'], [1, 'ap-top-lo']]),
      stops(svgEl('radialGradient', { id: id('bot'), gradientUnits: 'userSpaceOnUse', cx: 78, cy: 112, r: 120 }),
        [[0, 'ap-bot-hi'], [0.55, 'ap-bot-mid'], [1, 'ap-bot-lo']]),
      stops(svgEl('linearGradient', { id: id('band'), gradientUnits: 'userSpaceOnUse', x1: 12, y1: 0, x2: 188, y2: 0 }),
        [[0, 'ap-band-edge'], [0.3, 'ap-band-clear'], [0.7, 'ap-band-clear'], [1, 'ap-band-edge']]),
      stops(svgEl('radialGradient', { id: id('shine') }), [[0, 'ap-shine-in'], [1, 'ap-shine-out']]),
    );
    const clipBody = svgEl('clipPath', { id: id('body') });
    clipBody.append(svgEl('path', { d: APPLE }));
    const clipLower = svgEl('clipPath', { id: id('lower') });
    clipLower.append(svgEl('path', { d: LOWER }));
    const blur = svgEl('filter', { id: id('blur'), x: '-20%', y: '-200%', width: '140%', height: '500%' });
    blur.append(svgEl('feGaussianBlur', { stdDeviation: 3 }));
    defs.append(clipBody, clipLower, blur,
      // brushed metal: long horizontal streaks
      ...noiseMask(id('m-brush'), id('f-brush'), '0.004 0.9', '0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  1.6 0 0 0 -0.55'),
      // apple skin: vertical streaks of a second colour
      ...noiseMask(id('m-streak'), id('f-streak'), '0.09 0.01', '0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  3 0 0 0 -1.1'),
      // apple skin: small lenticel dots
      ...noiseMask(id('m-speck'), id('f-speck'), '0.55', '0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  14 0 0 0 -10', 1),
    );
    svg.append(defs);

    svg.append(svgEl('ellipse', { class: 'ap-ground', cx: 100, cy: 193, rx: 70, ry: 5, filter: `url(#${id('blur')})` }));
    svg.append(svgEl('path', { class: 'ap-stem', d: STEM }));
    svg.append(svgEl('path', { class: 'ap-stem-lit', d: STEM }));
    svg.append(svgEl('path', { class: 'ap-top', d: APPLE, fill: `url(#${id('top')})` }));

    const lower = svgEl('g', { 'clip-path': `url(#${id('lower')})` });
    lower.append(svgEl('path', { class: 'ap-bot', d: APPLE, fill: `url(#${id('bot')})` }));
    svg.append(lower);

    const skin = svgEl('g', { 'clip-path': `url(#${id('body')})` });
    skin.append(
      svgEl('rect', { class: 'ap-tex ap-tex-streak', width: 200, height: 200, mask: `url(#${id('m-streak')})` }),
      svgEl('rect', { class: 'ap-tex ap-tex-speck', width: 200, height: 200, mask: `url(#${id('m-speck')})` }),
      svgEl('rect', { class: 'ap-tex ap-tex-brush', width: 200, height: 200, mask: `url(#${id('m-brush')})` }),
    );
    const band = svgEl('g', { 'clip-path': `url(#${id('lower')})` });
    band.append(svgEl('rect', { width: 200, height: 200, fill: `url(#${id('band')})` }));
    this._marksHost = svgEl('g');
    band.append(this._marksHost);
    skin.append(
      band,
      svgEl('path', { class: 'ap-seam', d: SEAM }),
      svgEl('path', { class: 'ap-seam-lit', d: SEAM, transform: 'translate(0 1.8)' }),
    );
    svg.append(skin);

    svg.append(
      svgEl('polygon', { class: 'ap-pointer', points: '92.5,89 107.5,89 100,101.5' }),
      svgEl('ellipse', { class: 'ap-shine', cx: 64, cy: 62, rx: 30, ry: 19, transform: 'rotate(-32 64 62)', fill: `url(#${id('shine')})` }),
      svgEl('ellipse', { class: 'ap-shine-crisp', cx: 58, cy: 58, rx: 10, ry: 5.5, transform: 'rotate(-38 58 58)' }),
      svgEl('path', { class: 'ap-outline', d: APPLE }),
      svgEl('path', { class: 'ap-leaf', d: LEAF }),
      svgEl('path', { class: 'ap-leaf-vein', d: 'M106 26 C118 20 130 16 142 13' }),
    );
    this._svg = svg;

    const slider = this._makeSlider('ap-hit');
    this._root.append(svg, slider, this._makeUnitButton('ap-read'));
  }

  // ---- geometry -----------------------------------------------------------

  _angleOf(v) {
    const lo = this._displayMin;
    return (SPAN * (v - lo)) / (this._range.max - lo);
  }

  _valueAt(angle) {
    const lo = this._displayMin;
    return lo + (angle / SPAN) * (this._range.max - lo);
  }

  renderScale(animate) {
    const g = svgEl('g', { class: 'ap-marks' });
    this._marks = scaleMarks({ ...this._range, min: this._displayMin }).map((m) => {
      const tick = svgEl('line', { class: m.major ? 'ap-tick' : 'ap-tick ap-tick-minor' });
      g.append(tick);
      let text = null;
      if (m.major) {
        text = svgEl('text', { class: 'ap-num' });
        text.textContent = fmtNum(m.value);
        g.append(text);
      }
      return { angle: this._angleOf(m.value), major: m.major, tick, text };
    });
    const old = this._marksGroup;
    this._marksGroup = g;
    this._swapGroup(this._marksHost, old, g, animate);
    if (this._shown !== undefined) this._place(this._shown);
  }

  // Turn the drum so `angle` sits under the pointer.
  _place(angle) {
    this._shown = angle;
    for (const m of this._marks) {
      const phi = ((m.angle - angle) * Math.PI) / 180;
      const c = Math.cos(phi);
      const visible = c > 0.06;
      m.tick.style.display = visible ? '' : 'none';
      if (m.text) m.text.style.display = visible ? '' : 'none';
      if (!visible) continue;
      const x = 100 - RB * Math.sin(phi);
      const y0 = BAND_Y + 7 * c + 5;
      m.tick.setAttribute('x1', x);
      m.tick.setAttribute('x2', x);
      m.tick.setAttribute('y1', y0);
      m.tick.setAttribute('y2', y0 + (m.major ? 8 : 3.5) * (0.6 + 0.4 * c));
      m.tick.style.opacity = Math.min(1, c * 1.8);
      if (m.text) {
        m.text.setAttribute('transform', `translate(${x} ${y0 + 23}) scale(${c.toFixed(3)} 1)`);
        m.text.style.opacity = Math.min(1, c * 1.8);
      }
    }
  }

  draw() {
    cancelAnimationFrame(this._tween);
    this._place(this._angleOf(this._value));
  }

  showLive({ fraction, value, text, unitText, active = false }) {
    cancelAnimationFrame(this._tween);
    this._live = true;
    const v = value !== undefined ? value : clamp(fraction, 0, 1) * this._value;
    this._place(this._angleOf(clamp(v, this._displayMin, this._range.max)));
    this._setLiveText(text, unitText);
    this._root.classList.toggle('is-active', active);
  }

  // Spin the drum back to the stored setting.
  rewind() {
    if (!this._live) return;
    const from = this._shown;
    this._live = false;
    this._root.classList.remove('is-active');
    this._update();
    const to = this._shown;
    const ms = parseFloat(getComputedStyle(this).getPropertyValue('--dur-rewind')) || 0;
    if (!ms || from === to) return;
    this._place(from);
    const t0 = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - t0) / ms);
      this._place(from + (to - from) * ease(t));
      if (t < 1) this._tween = requestAnimationFrame(step);
    };
    this._tween = requestAnimationFrame(step);
  }

  bind() {
    const hit = this._slider;
    const lo = () => this._angleOf(this._range.min);
    const hi = () => this._angleOf(this._range.max);

    hit.addEventListener('pointerdown', (e) => {
      if (this.disabled || this._drag || (e.pointerType === 'mouse' && e.button !== 0)) return;
      const rect = this._root.getBoundingClientRect();
      this._drag = {
        id: e.pointerId, x0: e.clientX, y0: e.clientY, active: false,
        scale: 200 / rect.width, start: this._angleOf(this._value),
        startValue: this._value, atStop: false,
      };
      if (e.pointerType === 'mouse') e.preventDefault();
    });

    hit.addEventListener('pointermove', (e) => {
      const d = this._drag;
      if (!d || e.pointerId !== d.id) return;
      const dx = e.clientX - d.x0;
      if (!d.active) {
        if (Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(e.clientY - d.y0)) return;
        d.active = true;
        d.x0 = e.clientX;
        try { hit.setPointerCapture(e.pointerId); } catch { /* synthetic */ }
        hit.focus({ preventScroll: true, focusVisible: false });
        this._root.classList.add('is-dragging');
        return;
      }
      // Dragging right turns the drum right: higher numbers come to the front.
      const raw = d.start + (((e.clientX - d.x0) * d.scale) / RB) * (180 / Math.PI);
      const angle = clamp(raw, lo(), hi());
      const hitStop = raw !== angle;
      const { min, max } = this._range;
      this._commit(clamp(this._valueAt(angle), min, max));
      if (hitStop && !d.atStop) haptics.thunk();
      d.atStop = hitStop;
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

customElements.define('apple-timer', AppleTimer);
