// Four edge-emitting laser diodes with representative (not fitted) parameters, SI units.
// Thresholds land where real devices do: red QW ≈ 30 mA, 850 nm DH ≈ 25 mA, homojunction ≈ 20 A (pulsed).

export interface Layer {
  name: string; material: string; thick: number; // m (real)
  Eg: number; n: number; // band gap eV, refractive index
  doping: string; role: string;
  kind: 'metal' | 'cap' | 'clad' | 'guide' | 'active' | 'substrate';
  type: 'n' | 'p' | 'i' | 'm';
}

export interface Device {
  id: string; name: string; short: string; family: string;
  lambda: number;          // gain peak at T_ref, m
  ng: number;              // group index
  L: number; w: number;    // cavity length and stripe width, m
  d: number;               // active thickness, m
  Gamma: number;           // optical confinement factor
  gain: { model: 'log'; g0: number; Ntr: number } | { model: 'lin'; a: number; Ntr: number };
  alphaI: number;          // internal loss, 1/m
  Rf: number; Rb: number;  // front / back facet reflectivity
  tauN: number;            // carrier lifetime near threshold, s
  etaI: number;            // injection efficiency
  beta: number;            // spontaneous emission factor
  eps: number;             // gain compression, m³
  T0: number;              // characteristic temperature of the threshold, K
  T1: number;              // characteristic temperature of the injection efficiency (carrier leakage), K
  dLgdT: number; dLmdT: number; // gain-peak and mode drift, m/K
  gainHW: number;          // gain spectrum half width, m
  Von: number; Rs: number; // diode turn-on voltage V, series resistance Ω
  Rth: number;             // thermal resistance junction → heat sink, K/W
  Imax: number;            // slider range, A
  pulsed: boolean;
  divFast: number; divSlow: number; // full-angle FWHM beam divergence, rad
  colour: string; visible: boolean;
  layers: Layer[];
  note: string;
}

const deg = Math.PI / 180;
export const T_REF = 298.15;

export const DEVICES: Device[] = [
  {
    id: 'red', name: 'Red quantum-well laser', short: '650 nm QW', family: 'AlGaInP / GaInP',
    lambda: 650e-9, ng: 3.7, L: 650e-6, w: 4e-6, d: 21e-9, Gamma: 0.045,
    gain: { model: 'log', g0: 1800e2, Ntr: 2.0e24 }, alphaI: 800, Rf: 0.3, Rb: 0.9,
    tauN: 1.2e-9, etaI: 0.75, beta: 1e-5, eps: 1.5e-23, T0: 80, T1: 220, dLgdT: 0.25e-9, dLmdT: 0.05e-9, gainHW: 22e-9,
    Von: 2.05, Rs: 6, Rth: 160, Imax: 0.12, pulsed: false, divFast: 30 * deg, divSlow: 8 * deg,
    colour: '#ff2a1a', visible: true,
    note: 'The chip inside laser pointers and DVD drives. Three thin GaInP quantum wells sit in a waveguide between AlGaInP claddings.',
    layers: [
      { name: 'p-contact', material: 'Ti/Pt/Au', thick: 0.3e-6, Eg: 0, n: 0, doping: '—', role: 'Brings holes in from the + terminal. The narrow ridge under it confines the current to a 4 µm stripe.', kind: 'metal', type: 'm' },
      { name: 'p-cap', material: 'p⁺-GaAs', thick: 0.2e-6, Eg: 1.42, n: 3.8, doping: '1×10¹⁹ cm⁻³', role: 'Low-resistance contact layer.', kind: 'cap', type: 'p' },
      { name: 'p-cladding', material: '(Al₀.₇Ga₀.₃)₀.₅In₀.₅P', thick: 1.0e-6, Eg: 2.30, n: 3.25, doping: 'Zn 5×10¹⁷ cm⁻³', role: 'Wide gap and low index: stops electrons escaping and keeps the light inside.', kind: 'clad', type: 'p' },
      { name: 'waveguide', material: '(Al₀.₅Ga₀.₅)₀.₅In₀.₅P', thick: 0.08e-6, Eg: 2.15, n: 3.40, doping: 'undoped', role: 'Higher index than the claddings, so the light is guided along the cavity.', kind: 'guide', type: 'i' },
      { name: 'active · 3 QW', material: 'Ga₀.₅In₀.₅P wells', thick: 0.021e-6, Eg: 1.90, n: 3.55, doping: 'undoped', role: 'Electrons and holes meet here and recombine to make 650 nm photons.', kind: 'active', type: 'i' },
      { name: 'waveguide', material: '(Al₀.₅Ga₀.₅)₀.₅In₀.₅P', thick: 0.08e-6, Eg: 2.15, n: 3.40, doping: 'undoped', role: 'The other half of the waveguide.', kind: 'guide', type: 'i' },
      { name: 'n-cladding', material: '(Al₀.₇Ga₀.₃)₀.₅In₀.₅P', thick: 1.0e-6, Eg: 2.30, n: 3.25, doping: 'Si 1×10¹⁸ cm⁻³', role: 'Wide gap and low index on the n side: confines holes and light.', kind: 'clad', type: 'n' },
      { name: 'substrate', material: 'n-GaAs', thick: 100e-6, Eg: 1.42, n: 3.8, doping: 'Si 2×10¹⁸ cm⁻³', role: 'The wafer everything is grown on; electrons enter from the − contact under it.', kind: 'substrate', type: 'n' },
      { name: 'n-contact', material: 'AuGe/Ni/Au', thick: 0.3e-6, Eg: 0, n: 0, doping: '—', role: 'Brings electrons in from the − terminal.', kind: 'metal', type: 'm' },
    ],
  },
  {
    id: 'dh850', name: 'Double-heterostructure laser', short: '850 nm DH', family: 'GaAs / AlGaAs',
    lambda: 850e-9, ng: 4.0, L: 300e-6, w: 5e-6, d: 0.15e-6, Gamma: 0.4,
    gain: { model: 'lin', a: 2.5e-20, Ntr: 1.2e24 }, alphaI: 1500, Rf: 0.32, Rb: 0.32,
    tauN: 3e-9, etaI: 0.85, beta: 1e-5, eps: 2e-23, T0: 120, T1: 500, dLgdT: 0.28e-9, dLmdT: 0.06e-9, gainHW: 25e-9,
    Von: 1.55, Rs: 5, Rth: 70, Imax: 0.08, pulsed: false, divFast: 40 * deg, divSlow: 10 * deg,
    colour: '#b21a40', visible: false,
    note: 'The classic double heterostructure (Alferov and Kroemer, Nobel Prize 2000): a 0.15 µm GaAs layer between AlGaAs claddings traps both carriers and light.',
    layers: [
      { name: 'p-contact', material: 'Cr/Au', thick: 0.3e-6, Eg: 0, n: 0, doping: '—', role: 'Stripe contact: current flows only under a 5 µm stripe.', kind: 'metal', type: 'm' },
      { name: 'p-cap', material: 'p⁺-GaAs', thick: 0.2e-6, Eg: 1.42, n: 3.6, doping: '1×10¹⁹ cm⁻³', role: 'Contact layer.', kind: 'cap', type: 'p' },
      { name: 'p-cladding', material: 'p-Al₀.₃Ga₀.₇As', thick: 1.5e-6, Eg: 1.80, n: 3.40, doping: '5×10¹⁷ cm⁻³', role: 'Wider gap: a barrier that holds electrons in the active layer. Lower index: reflects the light back.', kind: 'clad', type: 'p' },
      { name: 'active', material: 'GaAs', thick: 0.15e-6, Eg: 1.42, n: 3.60, doping: 'undoped', role: 'Narrow gap: carriers collect here. Higher index: the light is guided here too.', kind: 'active', type: 'i' },
      { name: 'n-cladding', material: 'n-Al₀.₃Ga₀.₇As', thick: 1.5e-6, Eg: 1.80, n: 3.40, doping: '1×10¹⁸ cm⁻³', role: 'Barrier for holes and the lower wall of the waveguide.', kind: 'clad', type: 'n' },
      { name: 'substrate', material: 'n-GaAs', thick: 100e-6, Eg: 1.42, n: 3.6, doping: '2×10¹⁸ cm⁻³', role: 'Wafer.', kind: 'substrate', type: 'n' },
      { name: 'n-contact', material: 'AuGe/Ni/Au', thick: 0.3e-6, Eg: 0, n: 0, doping: '—', role: 'Electron contact.', kind: 'metal', type: 'm' },
    ],
  },
  {
    id: 'homo', name: 'Homojunction laser', short: '850 nm homojunction', family: 'GaAs p–n',
    lambda: 860e-9, ng: 4.0, L: 400e-6, w: 100e-6, d: 2e-6, Gamma: 0.3,
    gain: { model: 'lin', a: 1.5e-20, Ntr: 1.5e24 }, alphaI: 3000, Rf: 0.32, Rb: 0.32,
    tauN: 3e-9, etaI: 0.5, beta: 1e-5, eps: 1e-24, T0: 50, T1: 400, dLgdT: 0.3e-9, dLmdT: 0.06e-9, gainHW: 30e-9,
    Von: 1.5, Rs: 0.05, Rth: 2, Imax: 45, pulsed: true, divFast: 50 * deg, divSlow: 6 * deg,
    colour: '#b21a40', visible: false,
    note: 'The first semiconductor lasers (1962): one GaAs p–n junction with two polished ends. Nothing confines the carriers or the light, so the threshold is huge and it only works in short pulses at room temperature.',
    layers: [
      { name: 'p-contact', material: 'Au', thick: 0.3e-6, Eg: 0, n: 0, doping: '—', role: 'Covers the whole top: current spreads over 100 µm.', kind: 'metal', type: 'm' },
      { name: 'p-GaAs', material: 'p-GaAs (Zn)', thick: 3e-6, Eg: 1.42, n: 3.6, doping: '1×10¹⁹ cm⁻³', role: 'Same material as the n side: no barrier holds the carriers back.', kind: 'clad', type: 'p' },
      { name: 'junction', material: 'GaAs p–n junction', thick: 2e-6, Eg: 1.42, n: 3.61, doping: 'compensated', role: 'Carriers recombine over about 2 µm (their diffusion length). The light spreads well outside it.', kind: 'active', type: 'i' },
      { name: 'n-GaAs', material: 'n-GaAs (Te)', thick: 100e-6, Eg: 1.42, n: 3.6, doping: '2×10¹⁸ cm⁻³', role: 'Substrate and n side.', kind: 'substrate', type: 'n' },
      { name: 'n-contact', material: 'AuGe/Ni/Au', thick: 0.3e-6, Eg: 0, n: 0, doping: '—', role: 'Electron contact.', kind: 'metal', type: 'm' },
    ],
  },
  {
    id: 'ir1550', name: 'Telecom quantum-well laser', short: '1550 nm QW', family: 'InGaAsP / InP',
    lambda: 1550e-9, ng: 3.6, L: 400e-6, w: 2e-6, d: 30e-9, Gamma: 0.05,
    gain: { model: 'log', g0: 1500e2, Ntr: 1.5e24 }, alphaI: 1500, Rf: 0.3, Rb: 0.3,
    tauN: 1e-9, etaI: 0.7, beta: 1e-5, eps: 2e-23, T0: 50, T1: 250, dLgdT: 0.5e-9, dLmdT: 0.1e-9, gainHW: 45e-9,
    Von: 0.95, Rs: 5, Rth: 80, Imax: 0.05, pulsed: false, divFast: 35 * deg, divSlow: 25 * deg,
    colour: '#b21a40', visible: false,
    note: 'The laser of fibre-optic internet links: five InGaAsP quantum wells on InP, emitting where glass fibre loses the least light.',
    layers: [
      { name: 'p-contact', material: 'Ti/Pt/Au', thick: 0.3e-6, Eg: 0, n: 0, doping: '—', role: 'Contact on a 2 µm ridge.', kind: 'metal', type: 'm' },
      { name: 'p-cap', material: 'p⁺-InGaAs', thick: 0.2e-6, Eg: 0.75, n: 3.6, doping: '2×10¹⁹ cm⁻³', role: 'Contact layer.', kind: 'cap', type: 'p' },
      { name: 'p-cladding', material: 'p-InP', thick: 1.5e-6, Eg: 1.34, n: 3.17, doping: '1×10¹⁸ cm⁻³', role: 'Wide gap, low index cladding.', kind: 'clad', type: 'p' },
      { name: 'waveguide', material: 'InGaAsP (Q1.15)', thick: 0.1e-6, Eg: 1.08, n: 3.32, doping: 'undoped', role: 'Separate-confinement waveguide.', kind: 'guide', type: 'i' },
      { name: 'active · 5 QW', material: 'InGaAsP wells', thick: 0.03e-6, Eg: 0.80, n: 3.55, doping: 'undoped', role: 'Recombination makes 1550 nm photons.', kind: 'active', type: 'i' },
      { name: 'waveguide', material: 'InGaAsP (Q1.15)', thick: 0.1e-6, Eg: 1.08, n: 3.32, doping: 'undoped', role: 'Waveguide.', kind: 'guide', type: 'i' },
      { name: 'n-cladding', material: 'n-InP', thick: 1.5e-6, Eg: 1.34, n: 3.17, doping: '1×10¹⁸ cm⁻³', role: 'Cladding on the n side.', kind: 'clad', type: 'n' },
      { name: 'substrate', material: 'n-InP', thick: 100e-6, Eg: 1.34, n: 3.17, doping: '2×10¹⁸ cm⁻³', role: 'Wafer.', kind: 'substrate', type: 'n' },
      { name: 'n-contact', material: 'AuGe/Ni/Au', thick: 0.3e-6, Eg: 0, n: 0, doping: '—', role: 'Electron contact.', kind: 'metal', type: 'm' },
    ],
  },
];

export const byId = (id: string) => DEVICES.find((d) => d.id === id)!;
