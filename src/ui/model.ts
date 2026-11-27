export function buildModel(root: HTMLElement, close: () => void) {
  root.innerHTML = `
    <button class="x" aria-label="Close">✕</button>
    <div class="brand-row"><span>What is being computed</span></div>
    <h3>The model behind every number</h3>
    <p class="blurb">One set of rate equations drives the readout, every plot, the beam on the card and the particles in the cavity. Thirty-five automated tests check it against textbook results: threshold, slope efficiency, mode spacing, temperature behaviour, turn-on delay and relaxation oscillations.</p>
    <div class="cols">
      <div>
        <h4>Rate equations</h4>
        <span class="eq">dN/dt = ηᵢ I/(qV) − N/τₙ − v_g g(N) S/(1+εS)<br>dS/dt = Γ v_g g(N) S/(1+εS) − S/τₚ + βΓN/τₙ</span>
        <p>N is the carrier density in the active layer and S the photon density in the cavity mode. The gain is g = g₀ ln(N/N_tr) for quantum wells and a(N − N_tr) for bulk layers.</p>
        <span class="eq">Γ g_th = αᵢ + αₘ,  αₘ = ln(1/(R_f R_b)) / 2L<br>I_th = qV N_th / (ηᵢ τₙ)</span>
      </div>
      <div>
        <h4>Light out, heat and spectrum</h4>
        <span class="eq">P = hν v_g αₘ S V/Γ · F_front<br>T_j = T_hs + R_th (IV − P)<br>I_th ∝ e^{T/T₀},  ηᵢ ∝ e^{−T/T₁}</span>
        <p>Self-heating is solved together with the operating point, which is what bends the L–I curve over when the chip is hot. The spectrum solves about 80 Fabry–Pérot modes, Δλ = λ²/(2n_g L) apart, sharing one carrier density under a parabolic gain curve. The gain peak drifts faster with temperature than the modes, so the laser hops from mode to mode. Spontaneous coupling β = 10⁻⁵ into the lasing mode, 10⁻⁶ into each longitudinal mode of the spectrum.</p>
      </div>
      <div>
        <h4>Bands, switching, particles</h4>
        <p>The quasi-Fermi levels come from the density of states (2D for wells, 3D for bulk), anchored at transparency, so gain appears exactly when ΔF > hν (Bernard–Duraffourg). The band diagram is drawn from these levels and the layer band gaps; it is not a full Poisson solve.</p>
        <p>Switching uses fixed-step RK4 at 0.1 ps. In the cavity view, the carriers and photons are a Monte Carlo of the same operating point. Each recombination is stimulated with probability R_st/(R_st + R_sp), and photons leave a facet with probability 1 − R. Counts and speeds are scaled down; the ratios are computed.</p>
      </div>
    </div>
    <p class="limits"><b>Teaching model.</b> Representative parameters, not fitted to any one product. Linear spontaneous lifetime (no separate Auger term), one transverse mode, no spatial hole burning, no Poisson solve. The homojunction runs pulsed at 0.1 % duty, as the 1962 devices did at room temperature. Infrared beams are shown in false colour. Default red laser: 3 GaInP wells, 650 µm cavity, R = 0.3 / 0.9, I_th ≈ 24 mA, slope ≈ 0.7 W/A.</p>`;
  root.querySelector('.x')!.addEventListener('click', close);
}
