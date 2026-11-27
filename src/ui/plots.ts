// Instrument plots. Drag on the L–I plot to set the current; drag on the time plot to scrub.
import type { Store } from '../engine/store';
import { derive, gainAt, fermiSplit, voltage, lambdaPeak, Q } from '../physics/laser';
import { T_REF } from '../physics/devices';
import { ticks } from './format';

export const PAL = {
  grid: 'rgba(233,230,221,0.05)', axis: 'rgba(233,230,221,0.2)', text: '#7d8790',
  ivory: '#e8e2d2', gold: '#e9c47c', teal: '#5fd0c3', coral: '#e0907a', faint: '#4d5761',
};
const MONO = '500 10px "IBM Plex Mono", "IBM Plex Sans", ui-monospace, monospace';

abstract class Plot {
  canvas = document.createElement('canvas');
  ctx = this.canvas.getContext('2d')!;
  w = 0; h = 0; dpr = 1;
  pad = { l: 36, r: 12, t: 12, b: 24 };
  x0 = 0; x1 = 1; y0 = 0; y1 = 1;
  private dragging = false;

  constructor(public host: HTMLElement, public st: Store) {
    host.appendChild(this.canvas);
    new ResizeObserver(() => this.resize()).observe(host);
    this.canvas.addEventListener('pointerdown', (e) => { this.dragging = true; this.canvas.setPointerCapture(e.pointerId); this.pick(e); });
    this.canvas.addEventListener('pointermove', (e) => { if (this.dragging) this.pick(e); });
    const up = () => { this.dragging = false; };
    this.canvas.addEventListener('pointerup', up); this.canvas.addEventListener('pointercancel', up);
  }
  resize() {
    const r = this.host.getBoundingClientRect();
    if (r.width < 10) return;
    this.dpr = Math.min(2, devicePixelRatio || 1);
    this.w = r.width; this.h = r.height;
    this.canvas.width = Math.round(this.w * this.dpr); this.canvas.height = Math.round(this.h * this.dpr);
    this.canvas.style.width = `${this.w}px`; this.canvas.style.height = `${this.h}px`;
    this.draw();
  }
  get pw() { return this.w - this.pad.l - this.pad.r; }
  get ph() { return this.h - this.pad.t - this.pad.b; }
  X(v: number) { return this.pad.l + ((v - this.x0) / (this.x1 - this.x0)) * this.pw; }
  Y(v: number) { return this.pad.t + (1 - (v - this.y0) / (this.y1 - this.y0)) * this.ph; }
  invX(px: number) { return this.x0 + ((px - this.pad.l) / this.pw) * (this.x1 - this.x0); }
  pick(e: PointerEvent) { const r = this.canvas.getBoundingClientRect(); this.onPick(Math.max(this.x0, Math.min(this.x1, this.invX(e.clientX - r.left)))); }
  onPick(_x: number) {}
  begin(): boolean {
    if (!this.w || !this.host.offsetParent) return false;
    const c = this.ctx;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); c.clearRect(0, 0, this.w, this.h);
    c.font = MONO; c.textBaseline = 'middle';
    return true;
  }
  axes(xl: string, fx: (v: number) => string, fy: (v: number) => string, yt: number[], xt?: number[]) {
    const c = this.ctx;
    c.lineWidth = 1; c.strokeStyle = PAL.grid;
    const xs = xt ?? ticks(this.x0, this.x1, Math.max(3, Math.floor(this.pw / 64)));
    c.beginPath();
    for (const v of xs) { const x = Math.round(this.X(v)) + 0.5; c.moveTo(x, this.pad.t); c.lineTo(x, this.pad.t + this.ph); }
    for (const v of yt) { const y = Math.round(this.Y(v)) + 0.5; c.moveTo(this.pad.l, y); c.lineTo(this.pad.l + this.pw, y); }
    c.stroke();
    c.strokeStyle = PAL.axis; c.strokeRect(this.pad.l + 0.5, this.pad.t + 0.5, this.pw - 1, this.ph - 1);
    c.fillStyle = PAL.text; c.textAlign = 'center';
    for (const v of xs) c.fillText(fx(v), this.X(v), this.pad.t + this.ph + 10);
    c.textAlign = 'right';
    for (const v of yt) c.fillText(fy(v), this.pad.l - 5, this.Y(v));
    c.fillText(xl, this.pad.l + this.pw, this.h - 4);
  }
  clip() { const c = this.ctx; c.save(); c.beginPath(); c.rect(this.pad.l, this.pad.t, this.pw, this.ph); c.clip(); }
  path(xs: ArrayLike<number>, ys: ArrayLike<number>, color: string, width = 1.6, dash: number[] = []) {
    const c = this.ctx; c.beginPath();
    for (let i = 0; i < xs.length; i++) { const px = this.X(xs[i]), py = this.Y(ys[i]); if (i) c.lineTo(px, py); else c.moveTo(px, py); }
    c.setLineDash(dash); c.strokeStyle = color; c.lineWidth = width; c.stroke(); c.setLineDash([]);
  }
  dot(x: number, y: number, color: string) {
    const c = this.ctx; c.fillStyle = color; c.beginPath(); c.arc(this.X(x), this.Y(y), 3.6, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#0d1216'; c.lineWidth = 1.5; c.stroke();
  }
  vline(x: number, color = 'rgba(226,180,87,0.6)') {
    const c = this.ctx; c.save(); c.strokeStyle = color; c.setLineDash([3, 3]); c.lineWidth = 1;
    c.beginPath(); c.moveTo(this.X(x) + 0.5, this.pad.t); c.lineTo(this.X(x) + 0.5, this.pad.t + this.ph); c.stroke(); c.restore();
  }
  tag(text: string, x: number, y: number, color = PAL.text, align: CanvasTextAlign = 'left') { const c = this.ctx; c.fillStyle = color; c.textAlign = align; c.fillText(text, x, y); }
  abstract draw(): void;
}

// ---------------------------------------------------------------- L–I and V–I
export class LIPlot extends Plot {
  pad = { l: 34, r: 34, t: 12, b: 24 };
  onPick(x: number) { this.st.set((s) => { s.I = x / 1000 * (this.st.dev.pulsed ? 1000 : 1); }); }
  draw() {
    if (!this.begin()) return;
    const st = this.st, dev = st.dev, sw = st.sw, pul = dev.pulsed;
    const kI = pul ? 1 : 1000, unitI = pul ? 'A' : 'mA';
    this.x0 = 0; this.x1 = dev.Imax * kI;
    const Pmax = Math.max(1e-6, ...sw.P) * 1e3;
    this.y0 = 0; this.y1 = Math.max(1, Math.ceil(Pmax * 1.15));
    const yt = ticks(0, this.y1, 4);
    this.axes(`current (${unitI})`, (v) => (+v.toFixed(1)).toString(), (v) => (+v.toFixed(1)).toString(), yt);
    this.clip();
    const Is = sw.I.map((v) => v * kI);
    // voltage on its own right-hand scale (0 … 1.5 V_on)
    const vmax = Math.max(...sw.V) * 1.1 || 1;
    const vy = sw.V.map((v) => (v / vmax) * this.y1);
    this.path(Is, vy, PAL.faint, 1.2, [3, 3]);
    this.path(Is, sw.P.map((p) => p * 1e3), dev.colour === '#ff2a1a' ? '#ff5a48' : PAL.gold, 1.9);
    const Ith = (Number.isFinite(st.IthMeasured) ? st.IthMeasured : derive(dev, st.s.Ths, st.s.Rf).Ith) * kI;
    this.ctx.restore();
    this.vline(Ith, 'rgba(224,144,122,.55)');
    this.tag(`I_th ${Ith.toFixed(pul ? 1 : 1)}`, this.X(Ith) + 4, this.pad.t + 8, PAL.coral);
    this.ctx.textAlign = 'left'; this.ctx.fillStyle = PAL.faint;
    this.ctx.fillText(`${vmax.toFixed(1)} V`, this.pad.l + this.pw + 4, this.pad.t + 2);
    this.tag('mW', this.pad.l + 4, this.pad.t + 8, PAL.text);
    this.ctx.fillText('0', this.pad.l + this.pw + 4, this.pad.t + this.ph);
    const live = st.live();
    this.dot(live.I * kI, live.P * 1e3, PAL.gold);
  }
}

// ---------------------------------------------------------------- spectrum
export class SpectrumPlot extends Plot {
  pad = { l: 34, r: 12, t: 12, b: 24 };
  draw() {
    if (!this.begin()) return;
    const st = this.st, sp = st.sp, dev = st.dev;
    const lead = sp.modes[sp.lead];
    const c0 = st.st.regime === 'led' || st.st.regime === 'off' ? sp.lamPeak : lead.lam;
    const lasingNow = st.st.regime === 'lasing' || st.st.regime === 'rollover' || st.st.regime === 'threshold';
    const half = lasingNow ? 1.2e-9 : 3.4e-9;
    this.x0 = (c0 - half) * 1e9; this.x1 = (c0 + half) * 1e9;
    // log scale, dB relative to the strongest feature
    const peakS = Math.max(...sp.modes.map((m) => m.S), 1e-30);
    const dB = (s: number) => 10 * Math.log10(Math.max(s, 1e-30) / peakS);
    this.y0 = -40; this.y1 = 3;
    this.axes('wavelength (nm)', (v) => v.toFixed(1), (v) => `${v}`, [-40, -30, -20, -10, 0]);
    this.tag('dB', 4, this.pad.t + 2);
    this.clip();
    const c = this.ctx;
    const col = dev.colour === '#ff2a1a' ? '#ff5a48' : PAL.gold;
    for (const m of sp.modes) {
      const x = this.X(m.lam * 1e9); if (x < this.pad.l || x > this.pad.l + this.pw) continue;
      const y = this.Y(Math.max(this.y0, dB(m.S)));
      c.strokeStyle = col; c.globalAlpha = 0.9; c.lineWidth = 1.4;
      c.beginPath(); c.moveTo(x, this.Y(this.y0)); c.lineTo(x, y); c.stroke();
    }
    c.globalAlpha = 1;
    // gain curve (shape only), for orientation
    const xs: number[] = [], ys: number[] = [];
    for (let i = 0; i <= 120; i++) { const l = this.x0 + ((this.x1 - this.x0) * i) / 120; xs.push(l); ys.push(-3 + 10 * Math.log10(Math.max(1e-3, 1 - ((l * 1e-9 - sp.lamPeak) / dev.gainHW) ** 2))); }
    this.path(xs, ys, PAL.faint, 1, [2, 3]);
    c.restore();
    this.vline(sp.lamPeak * 1e9, 'rgba(233,230,221,.25)');
    const lasing = st.st.regime === 'lasing' || st.st.regime === 'rollover';
    this.tag(lasing ? `λ = ${(lead.lam * 1e9).toFixed(2)} nm · ${sp.nHalf} modes within 3 dB` : `below threshold · modes equal, ${(st.st.d.dLambda * 1e9).toFixed(3)} nm apart`, this.pad.l + 6, this.pad.t + 9, PAL.text);
  }
}

// ---------------------------------------------------------------- time response
export class TimePlot extends Plot {
  pad = { l: 34, r: 12, t: 12, b: 24 };
  onPick(x: number) { this.st.seek(x * 1e-9 * this.st.timeScale); }
  draw() {
    if (!this.begin()) return;
    const st = this.st, tr = st.tr;
    if (!tr) { this.x0 = 0; this.x1 = 4; this.y0 = 0; this.y1 = 1; this.axes('time (ns)', (v) => v.toFixed(0), () => '', [0, 1]); this.tag('press Switch on, Step or Modulate', this.pad.l + this.pw / 2, this.pad.t + this.ph / 2, PAL.faint, 'center'); return; }
    this.x0 = 0; this.x1 = tr.duration * 1e9;
    const Pmax = Math.max(...tr.P) * 1e3 * 1.1;
    this.y0 = 0; this.y1 = Math.max(0.5, Pmax);
    this.axes('time (ns)', (v) => v.toFixed(1), (v) => (+v.toFixed(1)).toString(), ticks(0, this.y1, 4));
    this.tag('P (mW)', 4, this.pad.t + 2);
    this.clip();
    const ts = Array.from(tr.t, (v) => v * 1e9);
    const Imax = Math.max(...tr.I) || 1;
    this.path(ts, Array.from(tr.I, (v) => (v / Imax) * this.y1 * 0.35), PAL.faint, 1.1, [3, 3]);
    const Nn = Array.from(tr.N, (v) => (v / tr.d.Nth) * this.y1 * 0.5);
    this.path(ts, Nn, PAL.teal, 1.2);
    this.path(ts, Array.from(tr.P, (v) => v * 1e3), st.dev.colour === '#ff2a1a' ? '#ff5a48' : PAL.gold, 1.8);
    this.ctx.restore();
    const now = (st.t / st.timeScale) * 1e9;
    this.vline(now);
    this.tag('— N/N_th', this.pad.l + this.pw - 4, this.pad.t + 9, PAL.teal, 'right');
    this.tag('- - current', this.pad.l + this.pw - 4, this.pad.t + 21, PAL.text, 'right');
    if (tr.delayN !== null) {
      const x = (tr.t0 + tr.delayN) * 1e9;
      this.vline(x, 'rgba(95,208,195,.45)');
      this.tag(`N reaches N_th: ${(tr.delayN * 1e9).toFixed(2)} ns`, this.pad.l + 6, this.pad.t + 9, PAL.teal);
    }
  }
}

// ---------------------------------------------------------------- layer profile: band gap and index
export class LayerPlot extends Plot {
  pad = { l: 34, r: 34, t: 14, b: 24 };
  draw() {
    if (!this.begin()) return;
    const st = this.st, dev = st.dev;
    const L = dev.layers.filter((l) => l.kind !== 'metal');
    const thick = L.map((l) => (l.kind === 'substrate' ? 0.6e-6 : l.thick));
    const total = thick.reduce((a, b) => a + b, 0);
    this.x0 = 0; this.x1 = total * 1e6;
    const Egs = L.map((l) => l.Eg), ns = L.map((l) => l.n);
    this.y0 = Math.min(...Egs) - 0.15; this.y1 = Math.max(...Egs) + 0.15;
    this.axes('depth from the top (µm) · substrate cut short', (v) => v.toFixed(1), (v) => v.toFixed(1), ticks(this.y0, this.y1, 4));
    this.tag('E_g (eV)', 4, this.pad.t - 6, PAL.gold);
    const c = this.ctx;
    let x = 0;
    const nmin = Math.min(...ns) - 0.05, nmax = Math.max(...ns) + 0.05;
    const nY = (n: number) => this.y0 + ((n - nmin) / (nmax - nmin)) * (this.y1 - this.y0);
    const selName = st.s.layer !== null ? [...dev.layers].reverse()[st.s.layer]?.name : null;
    c.save(); this.clip();
    L.forEach((l, i) => {
      const xa = this.X(x * 1e6), xb = this.X((x + thick[i]) * 1e6);
      if (l.name === selName) { c.fillStyle = 'rgba(226,180,87,.12)'; c.fillRect(xa, this.pad.t, xb - xa, this.ph); }
      c.fillStyle = l.kind === 'active' ? 'rgba(255,90,72,.35)' : 'rgba(233,196,124,.18)';
      c.fillRect(xa, this.Y(l.Eg), Math.max(1, xb - xa), this.Y(this.y0) - this.Y(l.Eg));
      c.strokeStyle = PAL.gold; c.lineWidth = 1.5; c.beginPath(); c.moveTo(xa, this.Y(l.Eg)); c.lineTo(xb, this.Y(l.Eg)); c.stroke();
      c.strokeStyle = PAL.ivory; c.setLineDash([3, 2]); c.beginPath(); c.moveTo(xa, this.Y(nY(l.n))); c.lineTo(xb, this.Y(nY(l.n))); c.stroke(); c.setLineDash([]);
      x += thick[i];
    });
    c.restore(); c.restore();
    c.fillStyle = PAL.ivory; c.textAlign = 'right'; c.fillText('- - n', this.pad.l + this.pw + 30, this.pad.t - 6);
    c.textAlign = 'left'; c.fillStyle = PAL.faint;
    c.fillText(nmax.toFixed(2), this.pad.l + this.pw + 4, this.pad.t + 4); c.fillText(nmin.toFixed(2), this.pad.l + this.pw + 4, this.pad.t + this.ph - 4);
  }
}

// ---------------------------------------------------------------- band diagram (live)
export class BandPlot extends Plot {
  pad = { l: 34, r: 12, t: 14, b: 22 };
  draw() {
    if (!this.begin()) return;
    const st = this.st, dev = st.dev, live = st.live(), T = live.T;
    const stack = [...dev.layers].reverse().filter((l) => l.kind !== 'metal' && l.kind !== 'substrate' && l.kind !== 'cap');
    const w = stack.map((l) => (l.kind === 'clad' ? 1.0 : l.kind === 'active' ? (dev.id === 'homo' ? 1.2 : 0.5) : 0.35));
    const tot = w.reduce((a, b) => a + b, 0);
    const act = stack.find((l) => l.kind === 'active')!;
    const hnu = (6.62607015e-34 * 2.99792458e8) / lambdaPeak(dev, T) / Q;
    const fs = fermiSplit(dev, live.N, T);
    const dF = Math.max(0, fs.dF);
    const EgA = dev.id === 'homo' ? hnu : act.Eg; // reference
    const over = dF - EgA;
    const de = over > 0 ? over * 0.75 : over * 0.5, dh = over - de;
    const Fn = EgA + de, Fp = -dh;
    const edges = (l: typeof stack[number]) => {
      if (l.type === 'n' && l.kind === 'clad') { const Ec = Fn + 0.03; return [Ec, Ec - l.Eg]; }
      if (l.type === 'p' && l.kind === 'clad') { const Ev = Fp - 0.03; return [Ev + l.Eg, Ev]; }
      const d = l.Eg - EgA; return [EgA + 0.6 * d, -0.4 * d];
    };
    const segs = stack.map(edges);
    const all = segs.flat().concat([Fn, Fp]);
    this.y0 = Math.min(...all) - 0.15; this.y1 = Math.max(...all) + 0.15;
    this.x0 = 0; this.x1 = tot;
    this.axes('n side  →  active  →  p side', () => '', (v) => v.toFixed(1), ticks(this.y0, this.y1, 4), []);
    const c = this.ctx;
    this.clip();
    // band edges with short bends between layers
    const draw = (k: 0 | 1) => {
      c.beginPath(); let x = 0;
      segs.forEach((e, i) => {
        const xa = x + (i ? 0.06 : 0), xb = x + w[i];
        if (i === 0) c.moveTo(this.X(0), this.Y(e[k])); else c.lineTo(this.X(xa), this.Y(e[k]));
        c.lineTo(this.X(xb - 0.06 * (i < segs.length - 1 ? 1 : 0)), this.Y(e[k]));
        x += w[i];
      });
      c.strokeStyle = PAL.ivory; c.lineWidth = 1.6; c.stroke();
    };
    draw(0); draw(1);
    // filled carriers in the active layer
    let xa = 0; stack.forEach((l, i) => { if (l.kind !== 'active') xa += 0; }); xa = 0;
    for (let i = 0; i < stack.length; i++) { if (stack[i].kind === 'active') break; xa += w[i]; }
    const ai = stack.indexOf(act), xb = xa + w[ai], [Ec, Ev] = segs[ai];
    if (Fn > Ec) { c.fillStyle = 'rgba(95,208,195,.35)'; c.fillRect(this.X(xa), this.Y(Fn), this.X(xb) - this.X(xa), this.Y(Ec) - this.Y(Fn)); }
    if (Fp < Ev) { c.fillStyle = 'rgba(224,144,122,.35)'; c.fillRect(this.X(xa), this.Y(Ev), this.X(xb) - this.X(xa), this.Y(Fp) - this.Y(Ev)); }
    // quasi-Fermi levels
    c.setLineDash([4, 3]); c.lineWidth = 1.2;
    c.strokeStyle = PAL.teal; c.beginPath(); c.moveTo(this.X(0), this.Y(Fn)); c.lineTo(this.X(xb), this.Y(Fn)); c.stroke();
    c.strokeStyle = PAL.coral; c.beginPath(); c.moveTo(this.X(xa), this.Y(Fp)); c.lineTo(this.X(tot), this.Y(Fp)); c.stroke();
    c.setLineDash([]);
    // photon arrow hν
    const mx = this.X((xa + xb) / 2);
    c.strokeStyle = dev.colour === '#ff2a1a' ? '#ff5a48' : PAL.gold; c.lineWidth = 1.6;
    c.beginPath(); c.moveTo(mx, this.Y(Ec)); c.lineTo(mx, this.Y(Ev)); c.stroke();
    c.restore();
    this.tag('F_n', this.X(0) + 3, this.Y(Fn) - 7, PAL.teal);
    this.tag('F_p', this.X(tot) - 3, this.Y(Fp) + 8, PAL.coral, 'right');
    const gain = dF > hnu;
    this.tag(`ΔF = ${dF.toFixed(3)} eV ${gain ? '>' : '<'} hν = ${hnu.toFixed(3)} eV · ${gain ? 'gain' : 'absorption'}`, this.pad.l + this.pw - 4, this.pad.t - 6, gain ? PAL.teal : PAL.text, 'right');
  }
}

// ---------------------------------------------------------------- gain vs loss gauge
export class GainGauge extends Plot {
  pad = { l: 12, r: 12, t: 8, b: 8 };
  draw() {
    if (!this.begin()) return;
    const st = this.st, dev = st.dev, live = st.live();
    const d = derive(dev, live.T, st.s.Rf);
    const g = dev.Gamma * gainAt(dev, live.N, live.T) / 100;           // modal gain, cm⁻¹
    const ai = dev.alphaI / 100, am = d.alphaM / 100, loss = ai + am;
    const max = loss * 1.6, c = this.ctx;
    const W = this.w - 24, X = (v: number) => 12 + (Math.max(-0.25 * max, Math.min(max, v)) / max) * W * 0.8 + W * 0.2 * 0;
    const y1 = 22, y2 = 52;
    c.fillStyle = PAL.text; c.textAlign = 'left';
    c.fillText(`modal gain Γg = ${g.toFixed(1)} cm⁻¹`, 12, y1 - 10);
    c.fillText(`losses αᵢ + αₘ = ${ai.toFixed(1)} + ${am.toFixed(1)} cm⁻¹`, 12, y2 - 10);
    c.fillStyle = 'rgba(255,255,255,.05)'; c.fillRect(12, y1 - 3, W * 0.8, 8); c.fillRect(12, y2 - 3, W * 0.8, 8);
    c.fillStyle = g >= loss * 0.999 ? PAL.teal : 'rgba(95,208,195,.55)'; c.fillRect(12, y1 - 3, Math.max(0, X(g) - 12), 8);
    c.fillStyle = PAL.coral; c.fillRect(12, y2 - 3, X(ai) - 12, 8);
    c.fillStyle = 'rgba(224,144,122,.55)'; c.fillRect(X(ai), y2 - 3, X(loss) - X(ai), 8);
    c.strokeStyle = PAL.ivory; c.setLineDash([2, 2]); c.beginPath(); c.moveTo(X(loss) + 0.5, y1 - 8); c.lineTo(X(loss) + 0.5, y2 + 8); c.stroke(); c.setLineDash([]);
    c.fillStyle = g >= loss * 0.999 ? PAL.teal : PAL.text; c.textAlign = 'right';
    c.fillText(g >= loss * 0.999 ? 'gain = loss: clamped, lasing' : g > 0 ? 'gain < loss' : 'absorbing', 12 + W, y2 + 20);
  }
}

/** Ambient heat-sink temperature text helper. */
export const degC = (K: number) => `${(K - 273.15).toFixed(0)} °C`;
export { T_REF, voltage };
