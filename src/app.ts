import * as THREE from 'three';
import { Stage, POSES, type Zoom } from './scene/stage';
import type { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';

const CAN = new THREE.Vector3(-10.4, 9, 0);
import { Bench } from './scene/bench';
import { Cavity } from './scene/cavity';
import { Store, type Tab } from './engine/store';
import { Panel, Readout } from './ui/panel';
import { LIPlot, SpectrumPlot, TimePlot, LayerPlot, BandPlot, GainGauge } from './ui/plots';
import { Experiments } from './ui/experiments';
import { buildModel } from './ui/model';

const TAB_NAME: Record<Tab, string> = { structure: 'Structure', lasing: 'Lasing', char: 'Characteristics' };

export class App {
  stage = new Stage(document.getElementById('stage')!);
  bench = new Bench();
  cavity = new Cavity();
  st = new Store();
  panel = new Panel(document.getElementById('controls')!, this.st);
  readout = new Readout(this.st);
  exps = new Experiments(this.st);
  plots: { li: LIPlot; spec: SpectrumPlot; time: TimePlot; layers: LayerPlot; band: BandPlot; gauge: GainGauge };
  frozen = false;
  private dirty = true;
  private ray = new THREE.Raycaster();
  private pointer: { x: number; y: number } | null = null;
  /** dragging the beam card along its rail */
  private dragging = false;

  constructor() {
    this.stage.bench.add(this.bench.root);
    this.stage.cavity.add(this.cavity.root);
    this.cavity.build(this.st.dev);
    this.stage.pickables = [this.bench.root, this.cavity.root];
    const $ = (id: string) => document.getElementById(id)!;
    this.plots = {
      li: new LIPlot($('p-li'), this.st), spec: new SpectrumPlot($('p-spec'), this.st), time: new TimePlot($('p-time'), this.st),
      layers: new LayerPlot($('p-layers'), this.st), band: new BandPlot($('p-band'), this.st), gauge: new GainGauge($('p-gauge'), this.st),
    };
    this.exps.onTab = (t) => this.setTab(t);
    this.st.on((why) => {
      if (why === 'device') { this.cavity.build(this.st.dev); this.panel.refresh(); }
      this.dirty = true; this.stage.wake();
    });

    document.querySelectorAll<HTMLElement>('.tabs button').forEach((b) => b.addEventListener('click', () => this.setTab(b.dataset.tab as Tab)));
    document.querySelectorAll<HTMLElement>('.seg-zoom [data-zoom]').forEach((b) => b.addEventListener('click', () => this.setZoom(b.dataset.zoom as Zoom)));
    $('btn-explode').addEventListener('click', () => this.st.set((s) => { s.explode = !s.explode; }, 'ui'));
    $('btn-labels').addEventListener('click', () => this.st.set((s) => { s.labels = !s.labels; }, 'ui'));
    $('btn-reset').addEventListener('click', () => this.stage.fly(this.st.s.zoom === 'cavity' && this.st.s.tab === 'structure' ? POSES.layers : POSES[this.st.s.zoom], 1.0));
    const model = $('model'), closeModel = () => { model.classList.remove('open'); $('btn-model').classList.remove('on'); };
    buildModel($('model-in'), closeModel);
    $('btn-model').addEventListener('click', () => { model.classList.add('open'); $('btn-model').classList.add('on'); });
    model.addEventListener('click', (e) => { if (e.target === model) closeModel(); });
    // click a layer in the cutaway to read about it
    this.stage.renderer.domElement.addEventListener('click', (e) => this.pickLayer(e));
    // labels follow the cursor unless "Labels" is on
    this.stage.renderer.domElement.addEventListener('pointermove', (e) => { this.pointer = { x: e.clientX, y: e.clientY }; this.stage.wake(0.3); });
    this.stage.renderer.domElement.addEventListener('pointerleave', () => { this.pointer = null; this.stage.wake(0.3); });
    this.bindViewing();
    window.addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement).tagName === 'INPUT' && (e.target as HTMLInputElement).type !== 'range') return;
      if (e.key === '1') this.setTab('structure'); else if (e.key === '2') this.setTab('lasing'); else if (e.key === '3') this.setTab('char');
      else if (e.key === 'e' || e.key === 'E') $('btn-explode').click();
      else if (e.key === 'Escape') closeModel();
    });

    const hash = location.hash.slice(1) as Tab;
    this.st.s.I = 0.04;
    this.st.recompute();
    // open on the bench with the laser running; the tabs change the instruments, not the view
    this.setZoom('bench', false);
    this.setTab(['structure', 'lasing', 'char'].includes(hash) ? hash : 'lasing', false);
    this.bindPanels();
    this.stage.onTick((dt) => this.tick(dt));
  }

  setTab(t: Tab, animate = true) {
    this.st.s.tab = t;
    document.body.dataset.tab = t;
    document.querySelectorAll<HTMLElement>('.tabs button').forEach((b) => { const on = b.dataset.tab === t; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
    document.getElementById('tab-name')!.textContent = TAB_NAME[t];
    document.getElementById('ctl-tag')!.textContent = t === 'structure' ? 'click a layer' : t === 'lasing' ? 'turn up the current' : 'measure it';
    this.panel.build(t);
    if (t === 'structure' || (this.st.s.zoom === 'cavity' && animate)) this.setZoom(t === 'structure' ? 'cavity' : this.st.s.zoom, animate);
    requestAnimationFrame(() => Object.values(this.plots).forEach((p) => p.resize()));
    this.dirty = true;
  }

  /** Fold single panels, or hide them all for a clean view (H). Remembered between visits. */
  private bindPanels() {
    const KEY = 'laser-bench-panels';
    const saved: Record<string, boolean> = JSON.parse(localStorage.getItem(KEY) || '{}');
    const save = () => {
      const o: Record<string, boolean> = { clean: document.body.classList.contains('clean') };
      document.querySelectorAll<HTMLElement>('[data-panel]').forEach((p) => { o[p.dataset.panel!] = p.classList.contains('folded'); });
      localStorage.setItem(KEY, JSON.stringify(o));
    };
    document.querySelectorAll<HTMLElement>('[data-panel]').forEach((p) => {
      if (saved[p.dataset.panel!]) p.classList.add('folded');
      p.querySelector('.fold')?.addEventListener('click', () => {
        p.classList.toggle('folded');
        requestAnimationFrame(() => Object.values(this.plots).forEach((pl) => pl.resize()));
        save();
      });
    });
    const btn = document.getElementById('btn-panels')!;
    const setClean = (on: boolean) => { document.body.classList.toggle('clean', on); btn.classList.toggle('on', !on); save(); };
    if (saved.clean) setClean(true);
    btn.addEventListener('click', () => setClean(!document.body.classList.contains('clean')));
    window.addEventListener('keydown', (e) => { if ((e.key === 'h' || e.key === 'H') && (e.target as HTMLElement).tagName !== 'INPUT') setClean(!document.body.classList.contains('clean')); });
  }

  setZoom(z: Zoom, animate = true) {
    this.st.s.zoom = z;
    document.body.dataset.zoom = z;
    document.querySelectorAll<HTMLElement>('.seg-zoom [data-zoom]').forEach((b) => b.classList.toggle('on', b.dataset.zoom === z));
    this.bench.explodeTarget = z === 'chip' || this.st.s.explode ? 1 : 0;
    this.stage.setZoom(z, animate, z === 'cavity' && this.st.s.tab === 'structure' ? POSES.layers : POSES[z]);
    this.dirty = true;
  }

  /**
   * Viewing: drag the beam card along its rail, double-click any part to centre on it,
   * arrow keys / WASD to pan, Shift-drag or right-drag to pan with the mouse.
   */
  private bindViewing() {
    const el = this.stage.renderer.domElement, ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
    const setRay = (e: { clientX: number; clientY: number }) => {
      const r = el.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, this.stage.camera);
    };
    const onCard = (e: PointerEvent) => {
      if (this.stage.scene !== this.stage.bench) return false;
      setRay(e);
      return ray.intersectObject(this.bench.cardGroup, true).length > 0;
    };
    // closest point on the beam axis (y = 9, z = 0) to the mouse ray gives the card position
    const axisX = () => {
      const o = ray.ray.origin, d = ray.ray.direction;
      const u = new THREE.Vector3(1, 0, 0), w0 = o.clone().sub(new THREE.Vector3(0, 9, 0));
      const a = d.dot(d), b = d.dot(u), c = 1, dd = d.dot(w0), e2 = u.dot(w0);
      const den = a * c - b * b;
      return den > 1e-9 ? (a * e2 - b * dd) / den : this.bench.cardX;
    };
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.shiftKey || !onCard(e)) return;
      this.dragging = true; this.stage.controls.enabled = false; try { el.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
      el.style.cursor = 'grabbing';
      e.stopImmediatePropagation();
    }, { capture: true });
    el.addEventListener('pointermove', (e) => {
      if (this.dragging) {
        setRay(e);
        this.bench.cardX = THREE.MathUtils.clamp(axisX(), 20, 160);
        this.dirty = true; this.stage.wake(0.5);
        return;
      }
      if (this.stage.scene === this.stage.bench) el.style.cursor = onCard(e) ? 'grab' : '';
    });
    const end = () => { if (!this.dragging) return; this.dragging = false; this.stage.controls.enabled = true; el.style.cursor = ''; };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);

    // double-click a part: fly to it and orbit around it
    el.addEventListener('dblclick', (e) => {
      setRay(e);
      const root = this.stage.scene === this.stage.bench ? this.bench.root : this.cavity.root;
      const hit = ray.intersectObject(root, true).find((h) => (h.object as THREE.Mesh).isMesh && (h.object as THREE.Mesh).visible && !((h.object as THREE.Mesh).material as THREE.Material).transparent);
      if (!hit) return;
      const cam = this.stage.camera, tgt = this.stage.controls.target;
      const d = cam.position.distanceTo(tgt), nd = THREE.MathUtils.clamp(d * 0.45, this.stage.controls.minDistance * 1.2, 80);
      const dir = cam.position.clone().sub(tgt).normalize();
      this.stage.fly({ target: hit.point.clone(), pos: hit.point.clone().addScaledVector(dir, nd) });
    });

    // keyboard panning: arrows or WASD move the view across the bench (Q/E-free: E is Explode)
    const held = new Set<string>();
    window.addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement).tagName === 'INPUT' && (e.target as HTMLInputElement).type !== 'range') return;
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'].includes(k)) { held.add(k); e.preventDefault(); this.stage.wake(0.5); }
    });
    window.addEventListener('keyup', (e) => held.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => held.clear());
    this.stage.onTick((dt) => {
      if (!held.size) return false;
      const cam = this.stage.camera, tgt = this.stage.controls.target;
      const d = cam.position.distanceTo(tgt);
      const fwd = tgt.clone().sub(cam.position).setY(0).normalize(), right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0));
      const mv = new THREE.Vector3();
      if (held.has('w') || held.has('arrowup')) mv.add(fwd);
      if (held.has('s') || held.has('arrowdown')) mv.sub(fwd);
      if (held.has('d') || held.has('arrowright')) mv.add(right);
      if (held.has('a') || held.has('arrowleft')) mv.sub(right);
      if (mv.lengthSq() === 0) return false;
      mv.normalize().multiplyScalar(d * 0.7 * dt);
      tgt.add(mv); cam.position.add(mv);
      return true;
    });
  }

  /** the label whose anchor is closest to the cursor, within 90 px */
  private nearestLabel(list: CSS2DObject[]): CSS2DObject | null {
    if (!this.pointer) return null;
    const r = this.stage.renderer.domElement.getBoundingClientRect(), v = new THREE.Vector3();
    let best: CSS2DObject | null = null, bd = 90;
    for (const o of list) {
      o.getWorldPosition(v).project(this.stage.camera);
      if (v.z > 1) continue;
      const d = Math.hypot((v.x + 1) / 2 * r.width + r.left - this.pointer.x, (1 - v.y) / 2 * r.height + r.top - this.pointer.y);
      if (d < bd) { bd = d; best = o; }
    }
    return best;
  }

  private pickLayer(e: MouseEvent) {
    if (this.st.s.zoom !== 'cavity') return;
    const r = this.stage.renderer.domElement.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), this.stage.camera);
    const hit = this.ray.intersectObjects(this.cavity.layers.children, false)[0];
    const i = hit ? this.cavity.pick(hit.object) : null;
    if (i !== null) { if (this.st.s.tab !== 'structure') this.setTab('structure'); this.st.set((s) => { s.layer = i; }, 'ui'); }
  }

  private layerCard() {
    const el = document.getElementById('layer-card')!, i = this.st.s.layer;
    if (i === null) { el.innerHTML = '<p class="plot-note">Click a layer in the cutaway or in the list to see what it does.</p>'; return; }
    const l = [...this.st.dev.layers].reverse()[i];
    if (!l) { el.innerHTML = ''; return; }
    el.innerHTML = `<h4>${l.name}</h4><dl><dt>Material</dt><dd>${l.material}</dd><dt>Thickness</dt><dd>${l.thick >= 1e-6 ? (l.thick * 1e6).toFixed(1) + ' µm' : (l.thick * 1e9).toFixed(0) + ' nm'}</dd>
      ${l.Eg ? `<dt>Band gap</dt><dd>${l.Eg.toFixed(2)} eV</dd><dt>Refractive index</dt><dd>${l.n.toFixed(2)}</dd>` : ''}<dt>Doping</dt><dd>${l.doping}</dd></dl><p>${l.role}</p>`;
  }

  private scaleBar() {
    const z = this.st.s.zoom, el = document.getElementById('scale')!;
    if (z === 'cavity') { el.querySelector('i')!.setAttribute('style', '--w:0px;display:none'); document.getElementById('scale-t')!.textContent = 'schematic · layers not to scale'; return; }
    // pixels per mm at the camera target
    const cam = this.stage.camera, d = cam.position.distanceTo(this.stage.controls.target);
    const pxPerMm = this.stage.renderer.domElement.clientHeight / (2 * d * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)));
    const choices = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20];
    const mm = choices.find((c) => c * pxPerMm >= 50) ?? 20;
    el.querySelector('i')!.setAttribute('style', `--w:${(mm * pxPerMm).toFixed(0)}px`);
    document.getElementById('scale-t')!.textContent = mm >= 1 ? `${mm} mm` : `${(mm * 1000).toFixed(0)} µm`;
  }

  tick(dt: number): boolean {
    if (this.frozen) dt = 0;
    const st = this.st, dev = st.dev;
    let busy = st.tick(dt);
    const live = st.live();
    const fSt = st.fStim(live.N, live.S, live.T);
    const nRatio = live.N / st.st.d.Nth;
    const ir = !dev.visible;
    // light below threshold (spontaneous, mostly not into the beam): a faint glow ∝ N/N_th
    const led = live.I > 0 ? Math.min(1, nRatio) * 0.6 : 0;
    if (this.bench.update({ power: live.P, ledGlow: led, color: dev.colour, ir, divFast: dev.divFast, divSlow: dev.divSlow, lensIn: st.s.lensIn, defocus: st.s.defocus, lambda: dev.lambda }, dt)) busy = true;
    this.bench.explodeTarget = st.s.zoom === 'chip' || st.s.explode ? 1 : 0;
    this.bench.mountTarget = this.bench.explodeTarget;
    this.cavity.explodeTarget = st.s.explode && st.s.zoom === 'cavity' ? 1 : 0;
    const lossPass = 1 - Math.exp(-dev.alphaI * dev.L);
    this.cavity.highlight = st.s.tab === 'structure' ? st.s.layer : null;
    this.cavity.update({ I: live.I, Ith: st.st.d.Ith, fSt, S: live.S, Sref: st.Sref, nRatio, Rf: st.s.Rf, Rb: dev.Rb, lossPass, colour: dev.colour, power: live.P, divFast: dev.divFast, divSlow: dev.divSlow, homo: dev.id === 'homo', running: st.s.zoom === 'cavity' && live.I > 0 }, dt);
    if (st.s.zoom === 'cavity' && live.I > 0) busy = true;

    // zoom state follows the camera: scroll close to the can and the lid lifts, the Chip button lights
    // (only on the bench: during the fade into the cavity the old scene is still drawn, so trust stage.zoom)
    if (this.stage.zoom !== 'cavity' && this.stage.scene === this.stage.bench && !this.stage.flying && !this.dragging) {
      const cam = this.stage.camera, tgt = this.stage.controls.target;
      const near = cam.position.distanceTo(tgt) < 18 && tgt.distanceTo(CAN) < 14;
      const z: Zoom = near ? 'chip' : 'bench';
      if (z !== st.s.zoom) { st.s.zoom = z; document.body.dataset.zoom = z; document.querySelectorAll<HTMLElement>('.seg-zoom [data-zoom]').forEach((b) => b.classList.toggle('on', b.dataset.zoom === z)); }
    }
    // labels: all of them with "Labels" on; otherwise only the one nearest the cursor
    const lab = st.s.labels;
    const pool = st.s.zoom === 'chip' ? this.bench.chipLabels : st.s.zoom === 'bench' ? this.bench.labels : [];
    const hover = lab ? null : this.nearestLabel(pool);
    for (const o of this.bench.labels) o.visible = st.s.zoom === 'bench' && (lab || o === hover);
    for (const o of this.bench.chipLabels) o.visible = st.s.zoom === 'chip' && (lab || o === hover);
    let hoverLayer: number | null = null;
    if (st.s.zoom === 'cavity' && st.s.tab === 'structure' && this.pointer) {
      const r = this.stage.renderer.domElement.getBoundingClientRect();
      this.ray.setFromCamera(new THREE.Vector2(((this.pointer.x - r.left) / r.width) * 2 - 1, -((this.pointer.y - r.top) / r.height) * 2 + 1), this.stage.camera);
      const hit = this.ray.intersectObjects(this.cavity.layers.children, false)[0];
      hoverLayer = hit ? this.cavity.pick(hit.object) : null;
    }
    for (const o of this.cavity.labels) {
      // layer names stay on in Structure (that is the lesson); details show for the hovered or chosen layer
      o.visible = st.s.zoom === 'cavity' && st.s.tab === 'structure';
      o.element.classList.toggle('on', o.userData.i === st.s.layer);
      o.element.classList.toggle('hover', o.userData.i === hoverLayer);
    }
    this.stage.renderer.domElement.style.cursor = hoverLayer !== null ? 'pointer' : '';
    // the label renderer only touches the scene it draws: hide the other scene's labels by hand
    const benchOn = st.s.zoom !== 'cavity';
    for (const o of [...this.bench.labels, ...this.bench.chipLabels, this.bench.irTag]) if (!benchOn) o.element.style.display = 'none';
    for (const o of this.cavity.labels) if (benchOn) o.element.style.display = 'none';
    document.getElementById('btn-labels')!.classList.toggle('on', lab);
    document.getElementById('btn-explode')!.classList.toggle('on', st.s.explode);

    if (this.dirty || busy) {
      this.readout.update();
      this.plots.li.draw(); this.plots.band.draw(); this.plots.gauge.draw(); this.plots.time.draw();
      if (this.dirty) { this.plots.spec.draw(); this.plots.layers.draw(); this.layerCard(); }
      document.getElementById('t-scale')!.textContent = st.tr ? `t = ${((st.t / st.timeScale) * 1e9).toFixed(2)} ns · drag to scrub` : '1 s on screen = 1.6 ns';
      this.dirty = false;
    }
    this.scaleBar();
    return busy || this.stage.flying;
  }
}
