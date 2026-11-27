# Laser Bench: semiconductor laser, architecture and design plan

Status: built 2026-11-27. Second simulation in the series after [Bloch Bench](https://suducodes.github.io/Bloch-Bench/). Changes from this plan: the band diagram is a live plot rather than a zoom level; transients use fixed-step RK4 at 0.1 ps; the page opens on the bench and the tabs no longer move the camera.
Request: "I need semiconductor laser working in 3d model."

## 1. The idea

**A real laser diode on the bench that you can open up, layer by layer, down to where the light is made.**

We avoid the default "glowing red box with a beam". The page should follow the same order a student would take apart the real thing:

| Zoom level | Scale bar | What you see |
|---|---|---|
| **Bench** | mm | A 5.6 mm TO-can laser diode on a heat sink. A lens collimates the beam onto a ruled card, which shows the elliptical red spot |
| **Chip** | 100 µm | Can lid lifted: the laser chip on its submount, a gold bond wire, a back-facet monitor photodiode |
| **Cavity** | 1 µm | The chip cut open: layered stack, ridge stripe, active layer, two mirror facets 500 µm apart |
| **Bands** | nm, meV | The live band diagram of the junction under bias |

The zoom levels connect with a scale bar that changes units as the camera moves, the way the Pico bench and Tunnel Lab show real dimensions. There is **no intro sequence**: it opens on the bench with the laser off.

### The moment that teaches
Turn the current up. Below threshold, the active stripe glows dimly: photons leave in random directions (spontaneous emission, like an LED). Past threshold, the photons line up into a standing wave between the two mirrors. The facet starts to emit, the spot appears on the card, and the L–I plot bends sharply. Everything on screen comes from one rate-equation solution, so the 3D view, the plots and the numbers change together at exactly the same current.

## 2. Device

**Default:** a visible red **AlGaInP quantum-well ridge laser at 650 nm**, the chip in laser pointers and DVD drives. Students can see its light, so the beam colour is honest.

| Choice | Value |
|---|---|
| Structure | n-GaAs substrate · n-AlGaInP cladding · GaInP quantum wells in a waveguide · p-AlGaInP cladding · p-GaAs cap · ridge 3 µm wide |
| Cavity | Fabry–Pérot, L = 500 µm, cleaved facets; back facet HR-coated (R = 0.9), front facet R = 0.3 |
| Typical behaviour | I_th ≈ 30 mA at 25 °C, slope ≈ 0.8 W/A, 5 mW at about 37 mA |

**Material switch:** 650 nm AlGaInP (red) · 850 nm GaAs/AlGaAs · 1550 nm InGaAsP (fibre). Infrared is shown in false colour, with a label saying so.

**Structure switch (syllabus):** a **homojunction** GaAs laser (the textbook p–n junction with polished ends) next to a **double heterostructure**. This shows why heterostructures cut the threshold by about 100×: carriers and light are confined in the same thin layer. It needs pulsed operation at room temperature because the homojunction threshold is so high. Most engineering-physics syllabi teach exactly this comparison.

## 3. Modes (tabs)

The tabs look the same as on Bloch Bench.

### Structure: what it is made of
- Zoom bench → chip → cavity, with Explode and X-ray, the same idea as the Pico bench.
- Click a layer to see its material, thickness, doping and job: for example, "cladding: lower index, keeps the light in".
- Switch between homojunction and double heterostructure, and between materials.

### Lasing: how it works
- Current and temperature sliders.
- Electrons (from n) and holes (from p) flow into the active layer and recombine. Each recombination makes a photon:
  - **spontaneous:** random direction, random phase;
  - **stimulated:** a copy of the photon that triggered it, in the same direction and phase.
- Photons bounce between the facets. Some leak out of the front facet into the beam, and some are lost.
- **Band diagram** beside the 3D view: quasi-Fermi levels move apart with bias. Gain appears when E_Fc − E_Fv > hν, the Bernard–Duraffourg condition.
- **Gain–loss gauge:** round-trip gain against mirror plus internal loss. Threshold is the point where they meet.

### Characteristics: what you measure
- **L–I curve** with threshold and slope efficiency, plus the V–I curve.
- **Spectrum:** broad spontaneous emission below threshold. Above threshold, longitudinal modes Δλ = λ²/(2 n_g L) ≈ 0.11 nm apart, with one mode taking over. Raising the temperature makes the gain peak drift and the laser hop between modes.
- **Temperature:** I_th(T) = I₀ e^{T/T₀}, and the L–I curves move right as the chip warms.
- **Switching on:** a current step shows the turn-on delay and relaxation oscillations, with modulation up to GHz. Time is slowed and labelled on screen ("1 s on screen = 1 ns").
- **Beam:** divergence on the fast axis ≈ 30° and on the slow axis ≈ 8°, hence the elliptical spot on the card. A lens control collimates it.

## 4. Physics core

Plain TypeScript with no DOM or three.js imports, tested on its own like Bloch Bench.

### Rate equations (single mode, then multi-mode for the spectrum)
```
dN/dt = ηᵢ I/(qV) − N/τₙ − v_g g(N) S/(1+εS)
dS/dt = Γ v_g g(N) S/(1+εS) − S/τₚ + β Γ N/τₙ    (β: share of spontaneous light that enters the lasing mode)
g(N)  = g₀ ln(N/N_tr)          (quantum-well gain)
1/τₚ  = v_g (αᵢ + αₘ),  αₘ = (1/2L) ln(1/(R₁R₂))
P_out = ηₒ · hν · S · V/Γ · v_g αₘ_front   (front-facet share)
```
- Steady states come from a root solve, giving exact L–I curves.
- Transients use an adaptive stiff integrator (Rosenbrock), run ahead of time into a trajectory, as Bloch Bench does. Frame rate never changes a result.
- Multi-mode spectrum: one S per longitudinal mode, with a parabolic gain spectrum whose peak follows N and T.
- Temperature: g₀, N_tr and the gain peak depend on T (T₀ ≈ 60 K for red AlGaInP). Self-heating from ohmic loss and the thermal resistance of the submount.
- Bands: a simple bias-dependent band diagram from fixed layer offsets and quasi-Fermi levels set by N (parabolic bands with the Joyce–Dixon approximation). It is not a full Poisson solve, and the Model sheet says so.

### Particles
The electrons, holes and photons in the 3D view are a **kinetic Monte Carlo of the same rates**, as in Tunnel Lab's electrons: recombination events are drawn at R_sp and R_st. Each stimulated photon copies its parent's direction, and photons leave a facet with probability 1 − R. The number of particles shown is scaled down and labelled, but the ratios are real. So the switch from random to ordered light at threshold is a result of the numbers, not a scripted effect.

### Tests (`npm run test:physics`)
- Steady-state threshold equals the analytic I_th = qV N_th / (ηᵢ τₙ).
- Slope efficiency equals ηᵢ · αₘ/(αᵢ+αₘ) · hν/q.
- Output power never exceeds electrical input power.
- Mode spacing equals λ²/(2 n_g L).
- Turn-on delay equals τₙ ln(I/(I − I_th)).
- Relaxation oscillation frequency matches the small-signal formula.
- I_th(T) follows e^{T/T₀}.
- Gain is positive only when E_Fc − E_Fv > hν.
- The Monte Carlo photon count averages to S within sampling error.

## 5. Architecture

The same skeleton as Bloch Bench, with one change: the state is an **operating point plus an optional current waveform**, rather than a program of gates.

```
UI input ─▶ store (current I(t), T, material, structure, view) ─▶ solve ─▶ trajectory
                                                                   │ at(clock.t)
                   ┌─────────┬──────────┬─────────┬────────┬───────┴─────┐
                 scene     particles   plots    readouts  narration   checks
```

```
semiconductor-laser/
  src/
    physics/   materials  rate  steady  spectrum  thermal  bands  mc  trajectory
    engine/    store  clock
    scene/     stage  zoom (bench/chip/cavity rigs + scale bar)  package  chip  cavity  beam  particles  textures
    ui/        tabs  controls  readout  plots (LI, VI, spectrum, time)  bands  narrate  experiments  model  app.css
  tools/       check-physics.ts  shot.ps1 (with ?demo= scenes)
```

- **Stack:** Vite, TypeScript, three 0.170, fontsource, the same as Bloch Bench and Tunnel Lab.
- **Reused:** copy the stage, plot base, panel and tab CSS, ket and format helpers, `demo.ts` and `shot.ps1` from Bloch Bench. Still not a shared library: a third copy would be the sign to extract one.
- **Models:** built in code. The TO-can is lathe geometry, the chip is extruded layers, and the bond wire comes from Tunnel Lab. No Blender, which keeps it fast to build.
- **Beam:** a cone of volumetric light (a raymarched Gaussian-beam shader whose width follows w(z)), plus the spot on the card. It only shows when there's light: a dim LED-like haze below threshold and a sharp ellipse above.
- **Deploy:** the same as Bloch Bench, a manual push to `gh-pages`.

## 6. Look

- **The family look:** dark bench, cutting mat with a ruler, panels around the object, the gold/teal/coral palette, Saira + IBM Plex, tabs, no bloom.
- **One new colour:** the laser's own wavelength (650 nm ≈ #ff2a1a). It's the only saturated colour in the scene and it only appears where light really is.
- **Colour meanings:**
  - laser colour = photons;
  - teal = electrons;
  - coral = holes;
  - gold = metal and contacts.
- **Honest scale:**
  - layers are drawn exaggerated, with a note saying "layers not to scale, real stack ≈ 2 µm", as in Tunnel Lab;
  - particle counts are labelled as scaled down;
  - time is labelled as slowed down.
- The rules against the vibecoded look carry over from the Bloch plan (section 7) unchanged.

## 7. Experiments (they check themselves)

1. Find the threshold current from the L–I curve.
2. Show that the double heterostructure lowers the threshold compared with the homojunction.
3. Measure the mode spacing and use it to find the cavity length.
4. Heat the chip and watch the threshold rise and the laser hop between modes. Estimate T₀.
5. Lower the front-facet reflectivity and explain why the threshold rises and the slope improves.
6. Find the turn-on delay for two currents.
7. Collimate the beam with the lens to get a round spot on the card.

## 8. Phases

The look is checked with screenshots before the features are deep, but there's no separate approval stop unless you want one.

| Phase | Work | Done when |
|---|---|---|
| 1. Core | Materials, rate equations, steady state, spectrum, thermal, tests | All physics tests pass |
| 2. Bench and chip | TO-can, heat sink, lens, card, chip, cavity, zoom rigs with scale bar | Hero, chip and cavity stills look right |
| 3. Lasing | Particles, beam, band diagram, gain–loss gauge, Lasing tab | The threshold moment reads clearly with no explanation |
| 4. Characteristics | L–I, V–I, spectrum, temperature, transients | Plots and 3D agree under scrubbing |
| 5. Teach and ship | Structure tab details, experiments, Model sheet, phone layout, Pages | Published after you say so |

If time is short, ship after phase 3. It is the "working in 3D" part of the request.

## 9. Risks

| Risk | Plan |
|---|---|
| The particles look like decoration | Draw them only from the Monte Carlo of real rates; label the scale factor |
| Several zoom levels make the scene heavy | Build each zoom level as its own group and render only the ones in view |
| A volumetric beam is expensive on Intel graphics | Use a cheap cone shader with a fixed step count; fall back to a flat gradient cone |
| Too much for one sitting | The phases are cut so that each one ships something whole |

## 10. Assumptions (change these if wrong)
- The audience is an engineering-physics or optoelectronics class: construction, working and characteristics. It's not a research-grade device simulator.
- The default device is a red 650 nm laser diode. The homojunction is kept for the syllabus comparison.
- It's a standalone site in the same family as Bloch Bench.
- Desktop and projector first; phones get the bench view and the main controls.
- No deadline was given.
