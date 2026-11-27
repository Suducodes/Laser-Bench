# Laser Bench

An interactive 3D semiconductor laser. A real laser diode sits on the bench (a TO-56 can in a heat-sink mount, a collimating lens, and a card that catches the spot). You can open it at true scale down to the 650 × 250 × 100 µm chip, then cut the chip open to see carriers and photons inside the cavity.

## Tabs

| Tab | What you do | What it teaches |
|---|---|---|
| **Structure** | Switch devices, click layers, explode the stack | What each layer is for: band-gap steps trap carriers, index steps trap light |
| **Lasing** | Turn up the current and the heat-sink temperature | Spontaneous emission (LED-like) turning into stimulated emission at threshold, with a live band diagram and a gain-vs-loss gauge |
| **Characteristics** | Read L–I/V–I, the spectrum and switching; change the facet reflectivity and the lens | Threshold, slope efficiency, longitudinal modes and mode hops, thermal rollover, turn-on delay, relaxation oscillations, beam ellipse |

The four devices are:
- **650 nm AlGaInP quantum-well laser** (default; a laser pointer or DVD diode);
- **850 nm GaAs/AlGaAs double heterostructure**;
- **850 nm GaAs homojunction** (the 1962 design, pulsed);
- **1550 nm InGaAsP quantum-well laser** (telecom; the infrared is shown in false colour, as on an IR viewer card).

There are five experiments, and each checks the number you read off the instruments.

## Physics

Rate equations for carrier density N and photon density S:
- quantum-well (logarithmic) or bulk (linear) gain;
- gain compression;
- self-heating: T_j = T_hs + R_th(IV − P), with I_th ∝ e^{T/T₀} and η_i ∝ e^{−T/T₁};
- about 80 Fabry–Pérot modes sharing one carrier density;
- RK4 transients at 0.1 ps;
- quasi-Fermi levels from the density of states (Bernard–Duraffourg).

In the cavity view, the particles are a Monte Carlo of the same operating point. The stimulated fraction R_st/(R_st+R_sp) and the facet losses 1 − R are computed; the counts and speeds are scaled for the eye.

`npm run test:physics` runs 35 checks:
- threshold equals qV N_th/(ηᵢ τₙ);
- slope efficiency;
- carrier clamping;
- energy conservation;
- thermal rollover;
- e^{ΔT/T₀};
- homojunction vs double-heterostructure threshold;
- mode spacing λ²/(2n_g L);
- spectral narrowing above threshold;
- mode hops;
- turn-on delay τₙ ln(I/(I−I_th));
- relaxation-oscillation frequency;
- gain > 0 ⇔ ΔF > hν.

## Run

```
npm install
npm run dev            # http://localhost:5213
npm run test:physics
npm run build
```

Deep links: `#structure`, `#lasing`, `#char`.
Deterministic scenes for screenshots: `?demo=bench|bench-off|nolens|chip|cavity-led|cavity|structure|explode|homo|switch|hot|ir`, captured with `tools/shot.ps1 -demo bench`.

Keys:
- 1 2 3: switch tab
- E: explode

**Teaching model.** Parameters are representative and not fitted to any one product. The model has no Poisson solve, no spatial hole burning and one transverse mode.
