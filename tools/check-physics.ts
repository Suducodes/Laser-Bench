// Checks the laser physics against textbook results. Run: npm run test:physics
import { DEVICES, byId, T_REF } from '../src/physics/devices';
import { derive, steadyAt, steady, sweep, spectrum, transient, relaxation, fermiSplit, gainAt, Q } from '../src/physics/laser';

let fails = 0, n = 0;
const ok = (name: string, cond: boolean, detail = '') => { n++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`); if (!cond) fails++; };
const rel = (a: number, b: number) => Math.abs(a - b) / Math.abs(b);
const mA = (x: number) => `${(x * 1e3).toFixed(2)} mA`;

// thresholds land in realistic ranges
const want: Record<string, [number, number]> = { red: [0.02, 0.045], dh850: [0.015, 0.04], homo: [10, 35], ir1550: [0.008, 0.03] };
for (const dev of DEVICES) {
  const d = derive(dev, T_REF);
  const [lo, hi] = want[dev.id];
  ok(`${dev.short}: threshold in a realistic range`, d.Ith > lo && d.Ith < hi, dev.id === 'homo' ? `${d.Ith.toFixed(1)} A` : mA(d.Ith));
}

// steady-state kink matches the analytic threshold, slope matches η_d (no heating, no compression)
for (const id of ['red', 'dh850', 'ir1550']) {
  const dev = { ...byId(id), eps: 0 };
  const d = derive(dev, T_REF);
  const a = steadyAt(dev, 1.6 * d.Ith, T_REF), b = steadyAt(dev, 2.0 * d.Ith, T_REF);
  const slope = (b.Pf - a.Pf) / (b.I - a.I);
  const Ikink = a.I - a.Pf / slope;
  ok(`${dev.short}: L–I intercept = qV N_th/(ηᵢ τₙ)`, rel(Ikink, d.Ith) < 0.01, `${mA(Ikink)} vs ${mA(d.Ith)}`);
  ok(`${dev.short}: slope = ηᵢ αₘ/(αᵢ+αₘ) · hν/q · F_front`, rel(slope, d.etaD) < 0.01, `${slope.toFixed(3)} vs ${d.etaD.toFixed(3)} W/A`);
  ok(`${dev.short}: carrier density clamps above threshold`, rel(b.N, d.Nth) < 0.01, `N/N_th = ${(b.N / d.Nth).toFixed(4)}`);
}

// energy conservation with heating, everywhere on the curve
for (const dev of DEVICES) {
  const sw = sweep(dev, T_REF, dev.Rf, 60);
  const worst = Math.max(...sw.I.map((I, i) => (I > 0 ? sw.P[i] / (I * sw.V[i]) : 0)));
  ok(`${dev.short}: optical power < electrical power`, worst < 1, `max P/(IV) = ${worst.toFixed(3)}`);
}

// a red laser pointer: about 5 mW somewhere around 35–45 mA, and thermal rollover when hot
{
  const dev = byId('red');
  const s = steady(dev, 0.04, T_REF);
  ok('red: ≈ 3–10 mW at 40 mA', s.Pf > 3e-3 && s.Pf < 12e-3, `${(s.Pf * 1e3).toFixed(2)} mW, Tj = ${(s.T - 273.15).toFixed(1)} °C`);
  const hot = sweep(dev, T_REF + 25, dev.Rf, 96);
  const pk = hot.P.indexOf(Math.max(...hot.P));
  ok('red at 50 °C heat sink: output rolls over before I_max', pk < hot.P.length - 2, `peak at ${mA(hot.I[pk])}`);
}

// temperature: I_th(T) = I_th(T_ref) e^{ΔT/T₀}
for (const id of ['red', 'dh850']) {
  const dev = byId(id);
  const a = derive(dev, T_REF).Ith, b = derive(dev, T_REF + 40).Ith;
  ok(`${dev.short}: I_th rises as e^{ΔT/T₀}·e^{ΔT/T₁}`, rel(b / a, Math.exp(40 / dev.T0 + 40 / dev.T1)) < 1e-6, `ratio ${(b / a).toFixed(3)}`);
}

// heterostructure vs homojunction
{
  const r = derive(byId('homo'), T_REF).Ith / derive(byId('dh850'), T_REF).Ith;
  ok('homojunction threshold ≫ double heterostructure (≥ 300×)', r > 300, `${r.toFixed(0)}×`);
}

// spectrum: mode spacing, single mode above threshold, mode hop with temperature
{
  const dev = byId('red');
  const st = steady(dev, 0.045, T_REF), sp = spectrum(dev, st);
  const dl = sp.modes[1].lam - sp.modes[0].lam;
  ok('mode spacing = λ²/(2 n_g L)', rel(dl, st.d.dLambda) < 1e-9, `${(dl * 1e9).toFixed(4)} nm`);
  const below = spectrum(dev, steady(dev, 0.5 * st.d.Ith, T_REF));
  ok('below threshold all modes are nearly equal', below.nHalf > 60, `${below.nHalf} of 81 modes above half max`);
  ok('above threshold the light collapses into a few modes', sp.nHalf <= 20 && sp.core > 0.4, `${sp.nHalf} modes above half max, ${(sp.core * 100).toFixed(0)} % within ±0.5 nm`);
  const leadAt = (Ths: number) => { const s = steady(dev, 0.045, Ths); const p = spectrum(dev, s); return p.modes[p.lead].lam; };
  const a = leadAt(T_REF), b = leadAt(T_REF + 5);
  ok('heating moves the lasing wavelength (mode hops)', b - a > 0.5 * st.d.dLambda, `${((b - a) * 1e9).toFixed(3)} nm for +5 K`);
  const sumSpec = sp.modes.reduce((x, m) => x + m.P, 0);
  ok('multimode total ≈ single-mode power', rel(sumSpec, steadyAt(dev, 0.045, st.T).Pf) < 0.05, `${(sumSpec * 1e3).toFixed(2)} vs ${(steadyAt(dev, 0.045, st.T).Pf * 1e3).toFixed(2)} mW`);
}

// transients: turn-on delay and relaxation oscillations
{
  const dev = byId('red'), d = derive(dev, T_REF);
  for (const k of [1.3, 2.0]) {
    const tr = transient(dev, { kind: 'on', I: k * d.Ith }, T_REF, 6e-9);
    const td = dev.tauN * Math.log(k / (k - 1));
    ok(`turn-on delay at ${k}·I_th = τₙ ln(I/(I−I_th))`, tr.delayN !== null && rel(tr.delayN, td) < 0.03, `${((tr.delayN ?? 0) * 1e9).toFixed(3)} ns vs ${(td * 1e9).toFixed(3)} ns`);
    ok(`light follows within ~0.3 ns of the carriers (photon build-up) at ${k}·I_th`, tr.delay !== null && tr.delay - tr.delayN! > 0 && tr.delay - tr.delayN! < 0.3e-9, `+${(((tr.delay ?? 0) - (tr.delayN ?? 0)) * 1e12).toFixed(0)} ps`);
  }
  const I1 = 2 * d.Ith;
  const tr = transient(dev, { kind: 'step', I0: 1.5 * d.Ith, I1 }, T_REF, 4e-9);
  const peaks: number[] = [];
  for (let i = 2; i < tr.t.length - 1; i++) if (tr.t[i] > 0.25e-9 && tr.S[i] > tr.S[i - 1] && tr.S[i] >= tr.S[i + 1]) peaks.push(tr.t[i]);
  const fSim = peaks.length >= 3 ? 1 / ((peaks[2] - peaks[0]) / 2) : 0;
  const fTh = relaxation(dev, steadyAt(dev, I1, T_REF)).fR;
  ok('relaxation oscillation frequency matches small-signal theory', rel(fSim, fTh) < 0.1, `${(fSim / 1e9).toFixed(2)} GHz vs ${(fTh / 1e9).toFixed(2)} GHz`);
  const fin = tr.P[tr.P.length - 1], ss = steadyAt(dev, I1, T_REF).Pf;
  ok('transient settles on the steady state', rel(fin, ss) < 0.01, `${(fin * 1e3).toFixed(3)} vs ${(ss * 1e3).toFixed(3)} mW`);
}

// Bernard–Duraffourg: gain > 0 exactly when ΔF > hν
for (const id of ['red', 'dh850']) {
  const dev = byId(id), d = derive(dev, T_REF);
  let agree = true;
  for (const f of [0.5, 0.8, 0.95, 1.05, 1.2, 1.6]) {
    const N = f * d.Ntr;
    const g = gainAt(dev, N, T_REF), fs = fermiSplit(dev, N, T_REF);
    if ((g > 0) !== (fs.dF * Q > d.hnu)) agree = false;
  }
  ok(`${byId(id).short}: gain > 0 ⇔ ΔF > hν`, agree);
}

console.log(`\n${n - fails}/${n} passed`);
if (fails) process.exit(1);
