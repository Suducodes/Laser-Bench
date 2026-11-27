// Five experiments. Each asks for a number read off the instruments and checks it against the model.
import type { Store, Tab } from '../engine/store';
import { derive } from '../physics/laser';
import { byId, T_REF } from '../physics/devices';

interface Task { id: string; tab: Tab; title: string; body: string; tip: string; learn: string; unit: string; answer: () => number; tol: number; enter?: () => void; }

export class Experiments {
  done = new Set<string>();
  active: string | null = null;
  tasks: Task[];
  onTab: (t: Tab) => void = () => {};
  private list = document.getElementById('task-list')!;
  private panel = document.getElementById('tasks')!;

  constructor(private st: Store) {
    const red = () => byId('red');
    this.tasks = [
      {
        id: 'ith', tab: 'char', title: 'Find the threshold current',
        body: 'Red laser, heat sink at 25 °C. Read the threshold off the L–I curve: extend the steep straight part down to zero light.',
        tip: 'Drag along the L–I plot and watch where the light takes off.', unit: 'mA',
        learn: 'Below threshold the light is weak spontaneous emission; above it, each extra milliamp adds the same power (the slope efficiency).',
        enter: () => { st.setDevice('red'); st.set((s) => { s.Ths = T_REF; s.I = 0.04; }); },
        answer: () => st.IthMeasured * 1e3, tol: 0.06,
      },
      {
        id: 'dh', tab: 'lasing', title: 'Why heterostructures won',
        body: 'Compare the threshold of the 850 nm homojunction with the 850 nm double heterostructure. How many times higher is the homojunction?',
        tip: 'Switch devices and read I_th in the readout. The homojunction is in amps.', unit: '×',
        learn: 'Confining the carriers (band gap steps) and the light (index steps) in the same thin layer cuts the threshold about a thousandfold. That is why lasers became practical.',
        answer: () => derive(byId('homo'), T_REF).Ith / derive(byId('dh850'), T_REF).Ith, tol: 0.25,
      },
      {
        id: 'modes', tab: 'char', title: 'Measure the cavity from the spectrum',
        body: 'Run the red laser just below threshold and read the spacing between neighbouring modes. With n_g = 3.7 and Δλ = λ²/(2 n_g L), how long is the cavity?',
        tip: 'Below threshold all modes are visible, and the plot text gives the spacing.', unit: 'µm',
        learn: 'The cavity is two mirrors 650 µm apart. Only wavelengths that fit a whole number of half-waves between them survive: these are the longitudinal modes.',
        enter: () => { st.setDevice('red'); const d = derive(red(), T_REF); st.set((s) => { s.Ths = T_REF; s.I = 0.9 * d.Ith; }); },
        answer: () => red().L * 1e6, tol: 0.06,
      },
      {
        id: 't0', tab: 'char', title: 'Heat it up',
        body: 'Read the red laser threshold off the L–I curve with the heat sink at 25 °C, then at 65 °C. By what factor does it rise?',
        tip: 'Move the heat-sink slider and read I_th each time.', unit: '×',
        learn: 'I_th ∝ e^{T/T₀}: hotter carriers spread over more states, and some leak over the barriers. Laser modules sit on coolers for this reason.',
        enter: () => { st.setDevice('red'); },
        answer: () => derive(red(), T_REF + 40).Ith / derive(red(), T_REF).Ith, tol: 0.15,
      },
      {
        id: 'delay', tab: 'char', title: 'Measure the turn-on delay',
        body: 'Red laser at 1.6 × I_th. Press Switch on and read how long the carriers take to reach threshold (the teal marker).',
        tip: 'The time plot marks the moment N reaches N_th. Theory: τₙ ln(I/(I − I_th)).', unit: 'ns',
        learn: 'Nothing happens until the carriers fill up to N_th. Biasing a laser just below threshold removes this delay; that is how fast links are driven.',
        enter: () => { st.setDevice('red'); const d = derive(red(), T_REF); st.set((s) => { s.Ths = T_REF; s.I = 1.6 * d.Ith; }); },
        answer: () => {
          if (st.tr?.delayN != null) return st.tr.delayN * 1e9;
          const k = st.s.I / derive(red(), st.st.T).Ith;
          return k > 1 ? red().tauN * Math.log(k / (k - 1)) * 1e9 : NaN;
        }, tol: 0.08,
      },
    ];
    document.getElementById('btn-tasks')!.addEventListener('click', () => this.toggle());
    document.getElementById('tasks-close')!.addEventListener('click', () => this.toggle(false));
    this.render();
  }

  toggle(open = !this.panel.classList.contains('open')) {
    this.panel.classList.toggle('open', open);
    document.getElementById('btn-tasks')!.classList.toggle('on', open);
  }

  activate(id: string) {
    this.active = this.active === id ? null : id;
    const t = this.tasks.find((x) => x.id === this.active);
    if (t) { this.onTab(t.tab); t.enter?.(); }
    this.render();
  }

  check(id: string, raw: string): boolean {
    const t = this.tasks.find((x) => x.id === id)!;
    const v = parseFloat(raw.replace(',', '.'));
    const ok = Number.isFinite(v) && Math.abs(v - t.answer()) <= t.tol * t.answer();
    if (ok) { this.done.add(id); toast(t.title, `${t.learn} (model: ${t.answer().toPrecision(3)} ${t.unit})`); this.render(); }
    return ok;
  }

  private render() {
    this.list.innerHTML = this.tasks.map((t, i) => `
      <li class="task ${this.done.has(t.id) ? 'done' : ''} ${this.active === t.id ? 'active' : ''}" data-id="${t.id}">
        <button class="task-h"><span class="tk-mode">${i + 1} · ${t.tab === 'char' ? 'measure' : t.tab}</span><span class="tk-title">${t.title}</span><span class="tk-check"></span></button>
        <div class="task-b"><p>${t.body}</p>
          <div class="ask"><input inputmode="decimal" placeholder="${t.unit}"><span>${t.unit}</span><button class="btn">Check</button></div>
          <p class="tip">${t.tip}</p><p class="learn">${t.learn}</p></div>
      </li>`).join('');
    this.list.querySelectorAll<HTMLElement>('.task').forEach((li) => {
      const id = li.dataset.id!, inp = li.querySelector('input')!;
      li.querySelector('.task-h')!.addEventListener('click', () => this.activate(id));
      const go = () => { if (!this.check(id, inp.value)) { inp.classList.add('bad'); setTimeout(() => inp.classList.remove('bad'), 900); } };
      li.querySelector('.ask .btn')!.addEventListener('click', go);
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
    });
    document.getElementById('task-count')!.textContent = `${this.done.size}/${this.tasks.length}`;
  }
}

export function toast(title: string, body: string) {
  const el = document.getElementById('toast')!;
  el.innerHTML = `<b>${title}</b><span>${body}</span>`;
  el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
}
