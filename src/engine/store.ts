// One store: the operating point, the device, the view; derived physics is cached here so every
// panel, plot and the 3D scene read the same numbers.
import { DEVICES, byId, T_REF, type Device } from '../physics/devices';
import { steady, sweep, spectrum, transient, derive, gainAt, type Steady, type Spectrum, type Transient, type Drive } from '../physics/laser';
import type { Zoom } from '../scene/stage';

export type Tab = 'structure' | 'lasing' | 'char';
export type Why = 'op' | 'time' | 'ui' | 'device';

export interface UI {
  tab: Tab; zoom: Zoom; dev: string;
  I: number; Ths: number; Rf: number;
  lensIn: boolean; defocus: number;
  explode: boolean; labels: boolean;
  layer: number | null;
}

export class Store {
  s: UI = { tab: 'lasing', zoom: 'bench', dev: 'red', I: 0, Ths: T_REF, Rf: DEVICES[0].Rf, lensIn: true, defocus: 0, explode: false, labels: false, layer: null };
  dev: Device = byId('red');
  st!: Steady; sp!: Spectrum;
  sw!: ReturnType<typeof sweep>; private swKey = '';
  /** photon density at 2·I_th: the reference for "how bright" in the 3D view */
  Sref = 1;
  tr: Transient | null = null; drive: Drive | null = null;
  t = 0; playing = false; timeScale = 1e9 / 1.6; // screen seconds per physical second: 1 s on screen = 1.6 ns
  private ls = new Set<(why: Why) => void>();

  constructor() { this.recompute(); }
  on(f: (why: Why) => void) { this.ls.add(f); }
  emit(why: Why) { for (const f of this.ls) f(why); }

  setDevice(id: string) {
    this.dev = byId(id); this.s.dev = id; this.s.Rf = this.dev.Rf; this.s.layer = null;
    this.s.I = Math.min(this.s.I, this.dev.Imax);
    if (this.s.I > 0) this.s.I = Math.min(this.dev.Imax, 1.5 * derive(this.dev, this.s.Ths).Ith);
    this.clearTransient();
    this.recompute(); this.emit('device');
  }

  recompute() {
    const s = this.s, dev = this.dev;
    this.st = steady(dev, s.I, s.Ths, s.Rf);
    this.sp = spectrum(dev, this.st);
    const key = `${dev.id}|${s.Ths.toFixed(2)}|${s.Rf.toFixed(3)}`;
    if (key !== this.swKey) { this.sw = sweep(dev, s.Ths, s.Rf, 140); this.swKey = key; }
    const d = derive(dev, s.Ths, s.Rf);
    this.Sref = steady(dev, Math.min(dev.Imax, 2 * d.Ith), s.Ths, s.Rf).S || 1;
  }

  set(fn: (s: UI) => void, why: Why = 'op') {
    fn(this.s);
    if (why === 'op') { this.clearTransient(); this.recompute(); }
    this.emit(why);
  }

  // ---------------------------------------------------------------- transients
  runTransient(kind: 'on' | 'step' | 'mod') {
    const d = derive(this.dev, this.s.Ths, this.s.Rf);
    const I = this.s.I > d.Ith * 1.05 ? this.s.I : Math.min(this.dev.Imax, 1.6 * d.Ith);
    this.drive = kind === 'on' ? { kind: 'on', I } : kind === 'step' ? { kind: 'step', I0: 1.2 * d.Ith, I1: I } : { kind: 'mod', Ib: I, Ia: 0.25 * d.Ith, f: 1.5e9 };
    this.tr = transient(this.dev, this.drive, this.st.T, kind === 'mod' ? 5e-9 : 4e-9, 0.2e-9, this.s.Rf);
    this.t = 0; this.playing = true;
    this.emit('time');
  }
  clearTransient() { this.tr = null; this.drive = null; this.playing = false; this.t = 0; }
  get duration() { return this.tr ? this.tr.duration * this.timeScale : 0; }
  tick(dt: number) {
    if (!this.playing || !this.tr) return false;
    this.t = Math.min(this.duration, this.t + dt);
    if (this.t >= this.duration) this.playing = false;
    this.emit('time');
    return true;
  }
  seek(t: number) { this.t = Math.max(0, Math.min(this.duration, t)); this.playing = false; this.emit('time'); }

  /** what the 3D view shows now: the steady state, or the transient sample at the clock */
  live(): { I: number; N: number; S: number; P: number; T: number } {
    if (this.tr) {
      const ph = this.t / this.timeScale, tr = this.tr;
      const i = Math.min(tr.t.length - 1, Math.max(0, Math.round((ph / tr.duration) * (tr.t.length - 1))));
      return { I: tr.I[i], N: tr.N[i], S: tr.S[i], P: tr.P[i], T: this.st.T };
    }
    return { I: this.st.I, N: this.st.N, S: this.st.S, P: this.st.Pf, T: this.st.T };
  }

  /** Threshold as a student measures it: extend the straight part of the L–I curve down to zero light. */
  get IthMeasured(): number {
    const { I, P } = this.sw;
    const top = Math.max(...P); if (top <= 0) return NaN;
    const pk = P.indexOf(top);
    const at = (f: number) => { for (let i = 1; i <= pk; i++) if (P[i] >= f * top) return i; return pk; };
    const a = at(0.15), b = at(0.4);
    if (b <= a) return I[a];
    const slope = (P[b] - P[a]) / (I[b] - I[a]);
    return I[a] - P[a] / slope;
  }

  /** fraction of recombinations that are stimulated: R_st/(R_st + R_sp) */
  fStim(N: number, S: number, T: number) {
    const dev = this.dev, d = this.st.d;
    const g = gainAt(dev, N, T), rst = Math.max(0, (d.vg * g * S) / (1 + dev.eps * S)), rsp = N / dev.tauN;
    return rst / (rst + rsp || 1);
  }
}
