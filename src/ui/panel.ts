// Left panel (per tab) and the bottom-left readout with live narration.
import type { Store, Tab } from '../engine/store';
import { DEVICES, T_REF } from '../physics/devices';
import { derive } from '../physics/laser';

interface SliderSpec { id: string; label: string; sub?: string; lo: () => number; hi: () => number; get: () => number; set: (v: number) => void; fmt: (v: number) => string; snap?: (v: number) => number; cls?: string; }

const fmtI = (I: number, pulsed: boolean) => (pulsed ? `${I.toFixed(2)} A` : `${(I * 1e3).toFixed(1)} mA`);
const fmtP = (P: number) => (P >= 1e-3 ? `${(P * 1e3).toFixed(2)} mW` : P >= 1e-6 ? `${(P * 1e6).toFixed(1)} µW` : P > 0 ? `${(P * 1e9).toFixed(0)} nW` : '0');

export class Panel {
  private sliders: { spec: SliderSpec; el: HTMLInputElement; out: HTMLElement }[] = [];
  constructor(private root: HTMLElement, private st: Store) {
    st.on((why) => { if (why !== 'time') this.refresh(); });
  }

  build(tab: Tab) {
    this.sliders = []; this.root.innerHTML = '';
    this.devices();
    if (tab === 'structure') this.structure();
    else {
      this.operating();
      if (tab === 'char') this.characteristics();
    }
    this.refresh();
  }

  private grp(title: string, extra = '') {
    const g = document.createElement('section'); g.className = 'grp';
    g.innerHTML = `<h4><span>${title}</span>${extra}</h4>`;
    this.root.appendChild(g); return g;
  }
  private slider(parent: HTMLElement, spec: SliderSpec) {
    const row = document.createElement('div'); row.className = `ctl ${spec.cls ?? ''}`;
    row.innerHTML = `<label for="${spec.id}"><span>${spec.label}${spec.sub ? `<small>${spec.sub}</small>` : ''}</span><output></output></label><input id="${spec.id}" type="range" min="0" max="1000" step="1">`;
    parent.appendChild(row);
    const el = row.querySelector('input')!, out = row.querySelector('output')!;
    el.addEventListener('input', () => {
      let v = spec.lo() + (+el.value / 1000) * (spec.hi() - spec.lo());
      if (spec.snap) v = spec.snap(v);
      spec.set(v); out.textContent = spec.fmt(spec.get());
    });
    this.sliders.push({ spec, el, out });
  }

  private devices() {
    const g = this.grp('Device');
    const c = document.createElement('div'); c.className = 'chips';
    c.innerHTML = DEVICES.map((d) => `<button class="chip" data-d="${d.id}">${d.short}</button>`).join('');
    c.addEventListener('click', (e) => { const id = (e.target as HTMLElement).closest('button')?.dataset.d; if (id) this.st.setDevice(id); });
    g.appendChild(c);
    const n = document.createElement('p'); n.className = 'dev-note'; n.id = 'dev-note'; g.appendChild(n);
  }

  private structure() {
    const g = this.grp('Layers', '<small>top → bottom · click one</small>');
    const list = document.createElement('div'); list.className = 'layers'; list.id = 'layer-list';
    list.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button'); if (!b) return;
      const i = +b.dataset.i!;
      this.st.set((s) => { s.layer = s.layer === i ? null : i; }, 'ui');
    });
    g.appendChild(list);
  }

  private operating() {
    const st = this.st;
    const g = this.grp('Operating point');
    this.slider(g, { id: 's-i', label: 'Drive current', sub: 'into the + contact', lo: () => 0, hi: () => st.dev.Imax, get: () => st.s.I, set: (v) => st.set((s) => { s.I = v; }), fmt: (v) => fmtI(v, st.dev.pulsed) + (st.dev.pulsed ? ' pulsed' : ''), snap: (v) => (st.dev.pulsed ? Math.round(v * 10) / 10 : Math.round(v * 2e4) / 2e4) });
    const q = document.createElement('div'); q.className = 'quick';
    q.innerHTML = `<button class="chip" data-q="0">Off</button><button class="chip" data-q="0.6">0.6 I<sub>th</sub></button><button class="chip" data-q="1">I<sub>th</sub></button><button class="chip" data-q="1.8">1.8 I<sub>th</sub></button>`;
    q.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button'); if (!b) return;
      const k = +b.dataset.q!, Ith = derive(st.dev, st.st.T, st.s.Rf).Ith;
      st.set((s) => { s.I = Math.min(st.dev.Imax, k * Ith); });
    });
    g.appendChild(q);
    this.slider(g, { id: 's-t', label: 'Heat-sink temperature', sub: 'the chip runs hotter: R_th × heat', lo: () => T_REF - 25, hi: () => T_REF + 55, get: () => st.s.Ths, set: (v) => st.set((s) => { s.Ths = v; }), fmt: (v) => `${(v - 273.15).toFixed(0)} °C`, snap: (v) => Math.round(v - 273.15) + 273.15, cls: 'coral' });
  }

  private characteristics() {
    const st = this.st;
    const g = this.grp('Cavity and optics');
    this.slider(g, { id: 's-rf', label: 'Front facet reflectivity', sub: 'coating: more light out, less fed back', lo: () => 0.05, hi: () => 0.95, get: () => st.s.Rf, set: (v) => st.set((s) => { s.Rf = v; }), fmt: (v) => `R = ${v.toFixed(2)}`, snap: (v) => Math.round(v * 100) / 100 });
    const tl = document.createElement('label'); tl.className = 'toggle';
    tl.innerHTML = `<span>Collimating lens</span><input type="checkbox" id="t-lens">`;
    const ti = tl.querySelector('input')!; ti.checked = st.s.lensIn;
    ti.addEventListener('change', () => st.set((s) => { s.lensIn = ti.checked; }, 'ui'));
    g.appendChild(tl);
    this.slider(g, { id: 's-foc', label: 'Lens position', sub: '0 = one focal length from the facet', lo: () => -0.4, hi: () => 0.4, get: () => st.s.defocus, set: (v) => st.set((s) => { s.defocus = v; }, 'ui'), fmt: (v) => `${v >= 0 ? '+' : '−'}${Math.abs(v * 1000).toFixed(0)} µm`, snap: (v) => Math.round(v * 100) / 100 });
    const t = this.grp('Switching', '<small>1 s on screen = 1.6 ns</small>');
    const b = document.createElement('div'); b.className = 'trans';
    b.innerHTML = `<button class="btn" data-k="on">Switch on</button><button class="btn" data-k="step">Step</button><button class="btn" data-k="mod">Modulate</button>`;
    b.addEventListener('click', (e) => { const k = (e.target as HTMLElement).dataset.k as 'on' | 'step' | 'mod'; if (k) st.runTransient(k); });
    t.appendChild(b);
  }

  refresh() {
    const st = this.st, dev = st.dev;
    for (const { spec, el, out } of this.sliders) {
      const u = (spec.get() - spec.lo()) / (spec.hi() - spec.lo());
      if (document.activeElement !== el) el.value = String(Math.round(Math.max(0, Math.min(1, u)) * 1000));
      out.textContent = spec.fmt(spec.get());
    }
    this.root.querySelectorAll<HTMLElement>('[data-d]').forEach((b) => b.classList.toggle('on', b.dataset.d === dev.id));
    const n = this.root.querySelector('#dev-note'); if (n) n.textContent = dev.note;
    const list = this.root.querySelector('#layer-list');
    if (list) {
      const L = dev.layers;
      list.innerHTML = L.map((l, k) => {
        const i = L.length - 1 - k; // index bottom → top, as the scene builds them
        return `<button data-i="${i}" class="${st.s.layer === i ? 'on' : ''}"><i style="background:${swatch(l.kind, l.type)}"></i><b>${l.name}</b><small>${fmtThick(l.thick)}</small></button>`;
      }).join('');
    }
    const lt = this.root.querySelector('#t-lens') as HTMLInputElement | null; if (lt) lt.checked = st.s.lensIn;
  }
}

export function swatch(kind: string, type: string) {
  if (kind === 'metal') return '#d9b064';
  if (kind === 'active') return '#ff4a38';
  if (kind === 'guide') return '#8a96a6';
  return type === 'p' ? '#a0806e' : '#5f7d94';
}
const fmtThick = (m: number) => (m >= 1e-6 ? `${(m * 1e6).toFixed(m >= 10e-6 ? 0 : 1)} µm` : `${(m * 1e9).toFixed(0)} nm`);

// ---------------------------------------------------------------- readout + narration
export class Readout {
  constructor(private st: Store) {}
  update() {
    const st = this.st, dev = st.dev, s = st.st, live = st.live(), d = s.d;
    const P = live.P;
    document.getElementById('ro-p')!.textContent = fmtP(P);
    const lvl = Math.min(100, (P / Math.max(1e-9, Math.max(...st.sw.P))) * 100);
    const bar = document.getElementById('ro-bar')!; bar.style.setProperty('--lvl', `${lvl}%`); bar.style.setProperty('--laser', dev.visible ? dev.colour : '#c05a3a');
    const reg = st.tr ? (P > 0.05 * Math.max(...st.tr.P) ? 'lasing' : 'led') : s.regime;
    const pill = document.getElementById('regime')!;
    pill.dataset.r = reg;
    pill.textContent = { off: 'off', led: 'LED-like', threshold: 'at threshold', lasing: 'lasing', rollover: 'too hot' }[reg];
    const lead = st.sp.modes[st.sp.lead];
    const eff = s.Pel > 0 ? (s.Pf / s.Pel) * 100 : 0;
    document.getElementById('ro-grid')!.innerHTML = `
      <dt>Current / threshold</dt><dd>${fmtI(live.I, dev.pulsed)} / ${fmtI(Number.isFinite(st.IthMeasured) ? st.IthMeasured : d.Ith, dev.pulsed)}</dd>
      <dt>Wavelength</dt><dd>${((reg === 'lasing' || reg === 'rollover' ? lead.lam : st.sp.lamPeak) * 1e9).toFixed(2)} nm</dd>
      <dt>Junction temp.</dt><dd>${(s.T - 273.15).toFixed(1)} °C</dd>
      <dt>Voltage · wall-plug</dt><dd>${s.V.toFixed(2)} V · ${eff.toFixed(1)} %</dd>`;
    document.getElementById('story')!.innerHTML = this.narrate(reg, live);
    document.getElementById('brand-meta')!.textContent = `I ${fmtI(live.I, dev.pulsed)} · P ${fmtP(P)} · λ ${((reg === 'lasing' ? lead.lam : st.sp.lamPeak) * 1e9).toFixed(1)} nm · T_j ${(s.T - 273.15).toFixed(1)} °C`;
    document.getElementById('brand-dev')!.textContent = `${dev.short} · ${dev.family}`;
    document.getElementById('brand-tag')!.textContent = `heat sink ${(st.s.Ths - 273.15).toFixed(0)} °C${dev.pulsed ? ' · pulsed 0.1 %' : ''}`;
  }

  private narrate(reg: string, live: { I: number; N: number; S: number; P: number; T: number }) {
    const st = this.st, d = st.st.d, dev = st.dev;
    const fst = st.fStim(live.N, live.S, live.T);
    const pct = (x: number) => `${(x * 100).toFixed(x < 0.01 ? 2 : 0)} %`;
    if (st.tr) {
      const ph = (st.t / st.timeScale) * 1e9;
      return `Replaying ${st.drive!.kind === 'on' ? 'a switch-on' : st.drive!.kind === 'step' ? 'a current step' : 'a 1.5 GHz modulation'} at <b>t = ${ph.toFixed(2)} ns</b>. <span class="e">N/N_th = ${(live.N / d.Nth).toFixed(3)}</span>: light can only grow once the carriers pass threshold, then it overshoots and rings (relaxation oscillations).`;
    }
    if (reg === 'off') return 'No current, no light. Raise the drive current: electrons come in from the n side, holes from the p side.';
    if (reg === 'led') return `Below threshold. Electrons and holes meet in the active layer and recombine <b>spontaneously</b>: photons leave in random directions with random phase, like an LED. Only <b>${pct(fst)}</b> of recombinations are stimulated. The mirrors cannot keep up with the losses yet.`;
    if (reg === 'threshold') return `At threshold: the gain from the injected carriers just equals the mirror and internal losses (${((dev.alphaI + d.alphaM) / 100).toFixed(1)} cm⁻¹). Photons running along the cavity are now copied as fast as they are lost.`;
    if (reg === 'rollover') return `Too hot. The chip is at ${(st.st.T - 273.15).toFixed(0)} °C: carriers leak over the barriers and the threshold rises faster than the current, so more current gives <b>less</b> light. Cool the heat sink.`;
    return `Lasing. The carrier density is clamped at N_th; every extra electron now feeds the beam. <b>${pct(fst)}</b> of recombinations are <span class="l">stimulated</span>: each copies a photon already in the cavity, same direction and phase. ${(100 * (1 - d.Rf)).toFixed(0)} % of the light leaves through the front facet on each hit.`;
  }
}
export { fmtP, fmtI };
