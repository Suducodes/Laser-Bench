// Semiconductor laser physics: rate equations, multimode steady state with self-heating,
// transients by fixed-step RK4 (step 0.1 ps, far below the ~5 ps photon lifetime), and the
// quasi-Fermi levels behind the band diagram.
//
//   dN/dt = ηᵢ I/(qV) − N/τₙ − v_g g(N) S/(1+εS)
//   dS/dt = Γ v_g g(N) S/(1+εS) − S/τₚ + β Γ N/τₙ
//   1/τₚ = v_g(αᵢ + αₘ),   αₘ = ln(1/(R_f R_b))/(2L)
//   g(N) = g₀ ln(N/N_tr)   (quantum well)   or   a (N − N_tr)   (bulk)

import { type Device, T_REF } from './devices';

export const Q = 1.602176634e-19, H = 6.62607015e-34, C0 = 2.99792458e8, KB = 1.380649e-23, HBAR = H / (2 * Math.PI), M0 = 9.1093837e-31;

export interface Derived {
  V: number; vg: number; alphaM: number; tauP: number; hnu: number;
  Ntr: number; gTh: number; Nth: number; Ith: number;
  Ff: number; etaD: number; dLambda: number; Rf: number;
}

/** temperature factor e^{(T−T_ref)/T₀}: raises N_tr (and lowers bulk differential gain) so I_th ∝ e^{T/T₀} */
const fT = (dev: Device, T: number) => Math.exp((T - T_REF) / dev.T0);

/** injection efficiency falls as carriers leak over the barriers when hot (T₁) */
export const etaAt = (dev: Device, T: number) => dev.etaI * Math.exp(-(T - T_REF) / dev.T1);

export function gainAt(dev: Device, N: number, T: number): number {
  const f = fT(dev, T);
  if (dev.gain.model === 'log') return dev.gain.g0 * Math.log(Math.max(N, 1e18) / (dev.gain.Ntr * f));
  return (dev.gain.a / f) * (N - dev.gain.Ntr * f);
}
export function dgdN(dev: Device, N: number, T: number): number {
  return dev.gain.model === 'log' ? dev.gain.g0 / Math.max(N, 1e18) : dev.gain.a / fT(dev, T);
}

export function derive(dev: Device, T: number, Rf = dev.Rf): Derived {
  const V = dev.d * dev.w * dev.L;
  const vg = C0 / dev.ng;
  const alphaM = Math.log(1 / (Rf * dev.Rb)) / (2 * dev.L);
  const tauP = 1 / (vg * (dev.alphaI + alphaM));
  const f = fT(dev, T);
  const gTh = (dev.alphaI + alphaM) / dev.Gamma;
  const Ntr = dev.gain.Ntr * f;
  const Nth = dev.gain.model === 'log' ? Ntr * Math.exp(gTh / dev.gain.g0) : Ntr + gTh / (dev.gain.a / f);
  const Ith = (Q * V * Nth) / (etaAt(dev, T) * dev.tauN);
  const lam = lambdaPeak(dev, T);
  const hnu = (H * C0) / lam;
  const Ff = 1 / (1 + ((1 - dev.Rb) / (1 - Rf)) * Math.sqrt(Rf / dev.Rb));
  const etaD = etaAt(dev, T) * (alphaM / (dev.alphaI + alphaM)) * (hnu / Q) * Ff;
  const dLambda = (lam * lam) / (2 * dev.ng * dev.L);
  return { V, vg, alphaM, tauP, hnu, Ntr, gTh, Nth, Ith, Ff, etaD, dLambda, Rf };
}

export const lambdaPeak = (dev: Device, T: number) => dev.lambda + dev.dLgdT * (T - T_REF);

/** Diode voltage: ideality-2 diode reaching V_on at I_max/10, plus series resistance. */
export function voltage(dev: Device, I: number, T: number): number {
  if (I <= 0) return 0;
  const nVt = (2 * KB * T) / Q;
  const Is = dev.Imax / 10 / (Math.exp(dev.Von / nVt) - 1);
  return nVt * Math.log(1 + I / Is) + I * dev.Rs;
}

/** Photon density S (mode volume) for a given N from dS/dt = 0, including gain compression. */
function photonsFor(N: number, G: number, tauP: number, eps: number, Rsp: number): number {
  // (ε/τp) S² + (1/τp − G − ε Rsp) S − Rsp = 0
  const a = eps / tauP, b = 1 / tauP - G - eps * Rsp;
  if (a === 0) return Rsp / Math.max(1e-30, b);
  return (-b + Math.sqrt(b * b + 4 * a * Rsp)) / (2 * a);
}

export interface Steady {
  I: number; T: number; N: number; S: number;
  Pf: number; Pb: number; Ptot: number;   // W (front, back, both)
  V: number; Pel: number; d: Derived;
  regime: 'off' | 'led' | 'threshold' | 'lasing' | 'rollover';
}

/** Single-mode steady state at fixed T (no heating). */
export function steadyAt(dev: Device, I: number, T: number, Rf = dev.Rf): Steady {
  const d = derive(dev, T, Rf);
  const target = (etaAt(dev, T) * I) / (Q * d.V);
  const F = (N: number) => {
    const g = gainAt(dev, N, T), G = dev.Gamma * d.vg * g, Rsp = (dev.beta * dev.Gamma * N) / dev.tauN;
    const S = photonsFor(N, G, d.tauP, dev.eps, Rsp);
    return { r: N / dev.tauN + (d.vg * g * S) / (1 + dev.eps * S) - target, S };
  };
  let lo = 1e18, hi = Math.max(d.Nth * 4, target * dev.tauN * 1.2 + 1e20);
  for (let i = 0; i < 90; i++) { const m = Math.sqrt(lo * hi); if (F(m).r > 0) hi = m; else lo = m; }
  const N = Math.sqrt(lo * hi), S = Math.max(0, F(N).S);
  const Ptot = d.hnu * d.vg * d.alphaM * S * (d.V / dev.Gamma);
  const V = voltage(dev, I, T);
  return { I, T, N, S, Pf: Ptot * d.Ff, Pb: Ptot * (1 - d.Ff), Ptot, V, Pel: I * V, d, regime: regimeOf(I, d.Ith, Ptot, 0) };
}

function regimeOf(I: number, Ith: number, P: number, slopeDrop: number): Steady['regime'] {
  if (I <= 1e-9) return 'off';
  if (slopeDrop > 0.35 && I > Ith) return 'rollover';
  if (I < 0.97 * Ith) return 'led';
  if (I < 1.05 * Ith) return 'threshold';
  return P > 0 ? 'lasing' : 'led';
}

/** Steady state with self-heating: T_j = T_hs + R_th (I·V − P_out). Pulsed devices run at 0.1 % duty. */
export function steady(dev: Device, I: number, Ths: number, Rf = dev.Rf): Steady {
  let T = Ths, s = steadyAt(dev, I, T, Rf);
  const duty = dev.pulsed ? 0.001 : 1;
  for (let k = 0; k < 30; k++) {
    const Tn = Ths + dev.Rth * Math.max(0, s.Pel - s.Ptot) * duty;
    if (Math.abs(Tn - T) < 1e-4) break;
    T = 0.5 * (T + Tn);
    s = steadyAt(dev, I, T, Rf);
  }
  // rollover: compare local slope with the ideal slope efficiency
  const ds = steadyAt(dev, I * 1.01 + 1e-6, T + dev.Rth * duty * (I * 0.01) * s.V, Rf);
  const slope = (ds.Pf - s.Pf) / (I * 0.01 + 1e-6);
  s.regime = regimeOf(I, s.d.Ith, s.Ptot, 1 - slope / s.d.etaD);
  return s;
}

/** L–I and V–I sweep (with heating). */
export function sweep(dev: Device, Ths: number, Rf = dev.Rf, n = 160): { I: number[]; P: number[]; V: number[]; T: number[] } {
  const out = { I: [] as number[], P: [] as number[], V: [] as number[], T: [] as number[] };
  for (let i = 0; i <= n; i++) {
    const I = (dev.Imax * i) / n, s = steady(dev, I, Ths, Rf);
    out.I.push(I); out.P.push(s.Pf); out.V.push(s.V); out.T.push(s.T);
  }
  return out;
}

// ---------------------------------------------------------------- spectrum (multimode)
export interface Spectrum { modes: { lam: number; S: number; P: number }[]; lamPeak: number; spont: (lam: number) => number; smsrDb: number; lead: number; /** share of mode power within ±0.5 nm of the strongest mode */ core: number; /** number of modes above half the strongest */ nHalf: number; }

/**
 * Fabry–Pérot modes share one carrier density. Each mode m sees gain g(N)·L_m with a parabolic
 * gain spectrum L(λ) = 1 − ((λ − λ_p)/HW)². The carrier density is solved so the total
 * recombination matches the current; the mode nearest the gain peak takes over above threshold.
 */
export function spectrum(dev: Device, st: Steady): Spectrum {
  const T = st.T, d = st.d;
  const lp = lambdaPeak(dev, T);
  const comb0 = dev.lambda + dev.dLmdT * (T - T_REF);         // modes drift slower than the gain peak
  const dl = d.dLambda;
  const m0 = Math.round((lp - comb0) / dl);
  const lams: number[] = [];
  for (let k = -40; k <= 40; k++) lams.push(comb0 + (m0 + k) * dl);
  const Lm = lams.map((l) => Math.max(0, 1 - ((l - lp) / dev.gainHW) ** 2));
  const target = (etaAt(dev, T) * st.I) / (Q * d.V);
  const Lmax = Math.max(...Lm);
  // gain compression saturates on the TOTAL photon density (cross-saturation), so one mode wins
  const solve = (N: number) => {
    // spontaneous coupling per longitudinal mode: β/10 (≈80 modes share the spontaneous light)
    const g = gainAt(dev, N, T), Rsp = ((dev.beta / 10) * dev.Gamma * N) / dev.tauN, G0 = dev.Gamma * d.vg * g;
    const Smin = G0 * Lmax * d.tauP > 1 ? (G0 * Lmax * d.tauP - 1) / dev.eps : 0;
    const modesFor = (St: number) => Lm.map((L) => Rsp / Math.max(1e-30, 1 / d.tauP - (G0 * L) / (1 + dev.eps * St)));
    const h = (St: number) => modesFor(St).reduce((a, b) => a + b, 0) - St;
    let lo2 = Smin * (1 + 1e-12) + 1e-6, hi2 = Math.max(1e12, Smin * 2 + 1e22);
    for (let i = 0; i < 100; i++) { const m = 0.5 * (lo2 + hi2); if (h(m) > 0) lo2 = m; else hi2 = m; }
    const St = 0.5 * (lo2 + hi2), S = modesFor(St);
    let rst = 0; S.forEach((s, i) => { rst += (d.vg * g * Lm[i] * s) / (1 + dev.eps * St); });
    return { r: N / dev.tauN + rst - target, S };
  };
  let lo = 1e18, hi = Math.max(d.Nth * 4, target * dev.tauN * 1.2 + 1e20);
  for (let i = 0; i < 80; i++) { const m = Math.sqrt(lo * hi); if (solve(m).r > 0) hi = m; else lo = m; }
  const res = solve(Math.sqrt(lo * hi));
  const k = d.hnu * d.vg * d.alphaM * (d.V / dev.Gamma) * d.Ff;
  const modes = lams.map((lam, i) => ({ lam, S: res.S[i], P: res.S[i] * k }));
  const sorted = [...modes].sort((a, b) => b.S - a.S);
  const smsrDb = 10 * Math.log10(sorted[0].S / Math.max(1e-30, sorted[1].S));
  const N = Math.sqrt(lo * hi);
  // broad spontaneous emission (all directions), in arbitrary units ∝ N/τn · lineshape
  const spont = (lam: number) => (N / dev.tauN) * Math.exp(-(((lam - lp) / (dev.gainHW * 0.9)) ** 2));
  const tot = modes.reduce((a, m) => a + m.S, 0) || 1;
  const core = modes.filter((m) => Math.abs(m.lam - sorted[0].lam) <= 0.5e-9).reduce((a, m) => a + m.S, 0) / tot;
  const nHalf = modes.filter((m) => m.S >= 0.5 * sorted[0].S).length;
  return { modes, lamPeak: lp, spont, smsrDb, lead: modes.indexOf(sorted[0]), core, nHalf };
}

// ---------------------------------------------------------------- transients
export type Drive = { kind: 'on'; I: number } | { kind: 'step'; I0: number; I1: number } | { kind: 'mod'; Ib: number; Ia: number; f: number };
export interface Transient { t: Float64Array; N: Float64Array; S: Float64Array; P: Float64Array; I: Float64Array; duration: number; t0: number;
  /** carriers reach N_th (the textbook delay) */ delayN: number | null;
  /** light reaches half its final value (adds photon build-up) */ delay: number | null; d: Derived; }

export function currentAt(dr: Drive, t: number, t0: number): number {
  if (dr.kind === 'on') return t >= t0 ? dr.I : 0;
  if (dr.kind === 'step') return t >= t0 ? dr.I1 : dr.I0;
  return dr.Ib + (t >= t0 ? dr.Ia * Math.sin(2 * Math.PI * dr.f * (t - t0)) : 0);
}

/** Integrate the single-mode rate equations at fixed T (fast events: no time for heating). */
export function transient(dev: Device, dr: Drive, T: number, duration = 6e-9, t0 = 0.2e-9, Rf = dev.Rf): Transient {
  const d = derive(dev, T, Rf);
  const dt = 0.1e-12, every = 20;
  const n = Math.ceil(duration / dt / every) + 1;
  const out: Transient = { t: new Float64Array(n), N: new Float64Array(n), S: new Float64Array(n), P: new Float64Array(n), I: new Float64Array(n), duration, t0, delayN: null, delay: null, d };
  // start from the steady state of the initial current
  const I0 = currentAt(dr, 0, t0);
  const s0 = I0 > 0 ? steadyAt(dev, I0, T, Rf) : { N: 1e18, S: 0 };
  let N = s0.N, S = s0.S;
  const f = (tt: number, N: number, S: number): [number, number] => {
    const I = currentAt(dr, tt, t0);
    const g = gainAt(dev, N, T), comp = S / (1 + dev.eps * S);
    return [
      (etaAt(dev, T) * I) / (Q * d.V) - N / dev.tauN - d.vg * g * comp,
      dev.Gamma * d.vg * g * comp - S / d.tauP + (dev.beta * dev.Gamma * N) / dev.tauN,
    ];
  };
  const k = d.hnu * d.vg * d.alphaM * (d.V / dev.Gamma) * d.Ff;
  let j = 0, tt = 0;
  const steps = (n - 1) * every;
  for (let i = 0; i <= steps; i++) {
    if (i % every === 0) { out.t[j] = tt; out.N[j] = N; out.S[j] = S; out.P[j] = S * k; out.I[j] = currentAt(dr, tt, t0); j++; }
    const [a1, b1] = f(tt, N, S);
    const [a2, b2] = f(tt + dt / 2, N + (a1 * dt) / 2, S + (b1 * dt) / 2);
    const [a3, b3] = f(tt + dt / 2, N + (a2 * dt) / 2, S + (b2 * dt) / 2);
    const [a4, b4] = f(tt + dt, N + a3 * dt, S + b3 * dt);
    N = Math.max(1e18, N + (dt / 6) * (a1 + 2 * a2 + 2 * a3 + a4));
    S = Math.max(0, S + (dt / 6) * (b1 + 2 * b2 + 2 * b3 + b4));
    tt += dt;
  }
  // turn-on delay: first time the output reaches half its final value
  if (dr.kind === 'on') {
    const fin = out.P[n - 1];
    for (let i = 0; i < n; i++) if (out.P[i] > 0.5 * fin) { out.delay = out.t[i] - t0; break; }
    for (let i = 0; i < n; i++) if (out.t[i] > t0 && out.N[i] >= d.Nth) { out.delayN = out.t[i] - t0; break; }
  }
  return out;
}

/** Small-signal relaxation oscillation: ω² = v_g g′ S₀/τₚ, damping γ = 1/τₙ + v_g g′ S₀ (+ compression). */
export function relaxation(dev: Device, st: Steady): { fR: number; gamma: number } {
  const d = st.d, gp = dgdN(dev, st.N, st.T), S0 = st.S;
  const w2 = (d.vg * gp * S0) / (d.tauP * (1 + dev.eps * S0));
  const gamma = 1 / dev.tauN + d.vg * gp * S0 + (dev.eps * S0) / d.tauP;
  return { fR: Math.sqrt(Math.max(0, w2 - (gamma * gamma) / 4)) / (2 * Math.PI), gamma };
}

// ---------------------------------------------------------------- quasi-Fermi levels
/**
 * Quasi-Fermi level separation ΔF(N) from the density of states (2D for quantum wells, 3D with the
 * Joyce–Dixon approximation for bulk), anchored so that ΔF = hν at transparency: gain appears
 * exactly when ΔF > hν (Bernard–Duraffourg).
 */
export function fermiSplit(dev: Device, N: number, T: number): { dF: number; Fn: number; Fp: number } {
  const kT = KB * T;
  const me = 0.09 * M0, mh = 0.45 * M0;
  const one = (n: number, m: number) => {
    if (dev.gain.model === 'log') {
      const D = m / (Math.PI * HBAR * HBAR), ns = n * dev.d;
      return kT * Math.log(Math.max(1e-12, Math.expm1(Math.min(60, ns / (D * kT)))));
    }
    const Nc = 2 * ((m * kT) / (2 * Math.PI * HBAR * HBAR)) ** 1.5, u = n / Nc;
    return kT * (Math.log(u) + u / Math.SQRT2 / 4 - 4.95e-3 * u * u);
  };
  const phys = (n: number) => ({ e: one(n, me), h: one(n, mh) });
  const p = phys(Math.max(N, 1e20)), tr = phys(dev.gain.Ntr * fT(dev, T));
  const hnu = (H * C0) / lambdaPeak(dev, T);
  const dF = hnu + (p.e + p.h - tr.e - tr.h);
  const share = tr.e / (tr.e + tr.h || 1);
  return { dF: dF / Q, Fn: (hnu / 2 + (p.e - tr.e) + share * 0) / Q, Fp: -(hnu / 2 + (p.h - tr.h)) / Q };
}
