// The cavity cutaway (schematic: layers exaggerated, length compressed). The chip is cut down the
// middle of the stripe so the layers face the viewer. Carriers and photons move on the cut face.
//
// The particles are a Monte Carlo driven by the computed operating point:
//  - each recombination is stimulated with probability R_st/(R_st + R_sp) from the rate equations;
//    stimulated photons copy the direction of a photon already travelling along the cavity;
//  - spontaneous photons leave in random directions (a few happen to run along the cavity);
//  - at each facet a photon leaves with probability 1 − R, and is absorbed inside with e^{−αᵢL}.
// Counts and speeds are scaled for the eye; the ratios are the computed ones.
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import type { Device, Layer } from '../physics/devices';
import { canvasTex, noise } from './textures';
import { BeamSegment } from './beam';

const X0 = -20, X1 = 20, ZB = -7;      // cavity from X0 (back) to X1 (front), chip half-depth
const SPEED = 14;                       // photon dots, units/s

const DISPLAY: Record<Layer['kind'], number> = { metal: 0.35, cap: 0.45, clad: 2.0, guide: 0.55, active: 0.5, substrate: 3.0 };

function layerColour(l: Layer): string {
  if (l.kind === 'metal') return '#d9b064';
  if (l.kind === 'active') return '#2a2230';
  if (l.kind === 'guide') return '#5b6573';
  if (l.kind === 'cap') return l.type === 'p' ? '#6c5a52' : '#4d5866';
  if (l.type === 'p') return l.kind === 'clad' ? '#7a655a' : '#6a5a52';
  return l.kind === 'clad' ? '#4c6274' : '#3a4654';
}

function faceTexture(): THREE.Texture {
  const t = canvasTex(256, 256, (g, W, H) => { g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H); noise(g, W, H, 2500, 0.05, 0.06); });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(6, 1);
  return t;
}

interface Carrier { x: number; y: number; vy: number; age: number; life: number; inActive: boolean; }
interface Photon { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; guided: boolean; out: number; }

export interface CavityView {
  I: number; Ith: number; fSt: number; S: number; Sref: number; nRatio: number;
  Rf: number; Rb: number; lossPass: number; colour: string; power: number; divFast: number; divSlow: number; homo: boolean; running: boolean;
}

export class Cavity {
  root = new THREE.Group();
  layers = new THREE.Group();
  labels: CSS2DObject[] = [];
  layerMeshes: { mesh: THREE.Mesh[]; layer: Layer; y0: number; y1: number }[] = [];
  private activeMat!: THREE.MeshStandardMaterial;
  private wave!: THREE.Mesh; private waveMat!: THREE.ShaderMaterial;
  private beam = new BeamSegment('#ff2a1a');
  private eMesh: THREE.InstancedMesh; private hMesh: THREE.InstancedMesh;
  private pMesh: THREE.InstancedMesh; private sMesh: THREE.InstancedMesh;
  private electrons: Carrier[] = []; private holes: Carrier[] = [];
  private photons: Photon[] = []; private sponts: Photon[] = [];
  private aY0 = 0; private aY1 = 0; private top = 0; private bottom = 0; private ridge = 1.3;
  private acc = { e: 0, h: 0 };
  private rnd = Math.random;
  explode = 0; explodeTarget = 0;
  highlight: number | null = null;
  dev!: Device;
  /** photons per dot, for the scale note */
  scaleNote = '';

  constructor() {
    const mk = (geo: THREE.BufferGeometry, mat: THREE.Material, n: number) => { const m = new THREE.InstancedMesh(geo, mat, n); m.count = 0; m.frustumCulled = false; m.renderOrder = 12; this.root.add(m); return m; };
    this.eMesh = mk(new THREE.SphereGeometry(0.075, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color('#7fe6da').multiplyScalar(1.3), toneMapped: false }), 260);
    this.hMesh = mk(new THREE.SphereGeometry(0.075, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color('#f0a48f').multiplyScalar(1.2), toneMapped: false }), 260);
    const pg = new THREE.CapsuleGeometry(0.045, 0.32, 4, 8); pg.rotateZ(Math.PI / 2);
    this.pMesh = mk(pg, new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff4030').multiplyScalar(1.8), toneMapped: false }), 1000);
    this.sMesh = mk(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff6a50').multiplyScalar(1.2), toneMapped: false, transparent: true, opacity: 0.7 }), 300);
    this.root.add(this.layers);
    this.root.add(this.beam.mesh);
  }

  build(dev: Device) {
    this.dev = dev;
    this.layers.clear();
    for (const o of this.labels) o.removeFromParent();
    this.labels = []; this.layerMeshes = [];
    this.electrons = []; this.holes = []; this.photons = []; this.sponts = [];
    const tex = faceTexture();
    const ridgeDev = dev.id === 'red' || dev.id === 'ir1550';
    this.ridge = dev.id === 'homo' ? -ZB : dev.id === 'dh850' ? 1.6 : 1.3;
    let y = 0;
    const stack = [...dev.layers].reverse(); // bottom → top
    const pClad = stack.findIndex((l) => l.kind === 'clad' && l.type === 'p');
    stack.forEach((l, i) => {
      const h = l.kind === 'active' && dev.id === 'homo' ? 1.8 : DISPLAY[l.kind];
      const col = layerColour(l);
      const mat = new THREE.MeshStandardMaterial({ color: col, map: tex, roughness: l.kind === 'metal' ? 0.3 : 0.6, metalness: l.kind === 'metal' ? 1 : 0.15 });
      if (l.kind === 'active') { this.activeMat = mat; mat.emissive = new THREE.Color(dev.colour); mat.emissiveIntensity = 0; }
      const meshes: THREE.Mesh[] = [];
      const box = (y0: number, y1: number, z0: number) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(X1 - X0, y1 - y0, -z0), mat);
        m.position.set(0, (y0 + y1) / 2, z0 / 2); m.castShadow = m.receiveShadow = true;
        m.userData.base = (y0 + y1) / 2; m.userData.i = i;
        this.layers.add(m); meshes.push(m);
      };
      // above the lower half of the p-cladding, a ridge device keeps only the stripe
      const onRidge = ridgeDev && i > pClad;
      if (ridgeDev && i === pClad) { box(y, y + h * 0.4, ZB); box(y + h * 0.4, y + h, -this.ridge); }
      else box(y, y + h, onRidge || (dev.id === 'dh850' && l.kind === 'metal' && l.type === 'm' && i === stack.length - 1) ? -this.ridge : ZB);
      if (l.kind === 'active') { this.aY0 = y; this.aY1 = y + h; }
      this.layerMeshes.push({ mesh: meshes, layer: l, y0: y, y1: y + h });
      y += h;
    });
    this.top = y; this.bottom = 0;
    // insulating oxide on the ridge shoulders
    if (ridgeDev) {
      const yS = this.layerMeshes[pClad].y0 + DISPLAY.clad * 0.4;
      const ox = new THREE.Mesh(new THREE.BoxGeometry(X1 - X0, 0.12, -ZB - this.ridge), new THREE.MeshStandardMaterial({ color: '#a9c4d6', roughness: 0.2, transparent: true, opacity: 0.55 }));
      ox.position.set(0, yS + 0.06, (ZB - this.ridge) / 2); ox.userData.base = yS + 0.06; ox.userData.i = pClad; this.layers.add(ox);
    }
    // facet coatings: high-reflection stack at the back, a single passivation layer at the front
    for (let k = 0; k < 6; k++) {
      const c = new THREE.Mesh(new THREE.BoxGeometry(0.1, this.top, -ZB), new THREE.MeshStandardMaterial({ color: k % 2 ? '#c9d7e3' : '#6c8aa6', roughness: 0.15, metalness: 0.2, transparent: true, opacity: 0.85 }));
      c.position.set(X0 - 0.05 - k * 0.1, this.top / 2, ZB / 2); this.layers.add(c);
    }
    const fc = new THREE.Mesh(new THREE.BoxGeometry(0.08, this.top, -ZB), new THREE.MeshStandardMaterial({ color: '#9fc1d8', roughness: 0.1, transparent: true, opacity: 0.4 }));
    fc.position.set(X1 + 0.04, this.top / 2, ZB / 2); this.layers.add(fc);
    // substrate break marks (the real substrate is 100 µm thick)
    const brk = new THREE.Mesh(new THREE.BoxGeometry(X1 - X0 + 0.4, 0.06, 0.02), new THREE.MeshBasicMaterial({ color: '#0d1216' }));
    brk.position.set(0, 1.2, 0.011); this.layers.add(brk);

    // standing wave in the waveguide: brightness ∝ photon density
    const gy = (this.aY0 + this.aY1) / 2;
    this.waveMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uC: { value: new THREE.Color(dev.colour) }, uI: { value: 0 }, uH: { value: (this.aY1 - this.aY0) * 2.2 } },
      vertexShader: /* glsl */`varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: /* glsl */`
        uniform vec3 uC; uniform float uI; varying vec2 vU;
        void main(){
          float across = exp(-pow((vU.y - 0.5) * 4.0, 2.0));
          float fringe = 0.55 + 0.45 * pow(sin(vU.x * 3.14159 * 60.0), 2.0);
          float a = uI * across * fringe;
          gl_FragColor = vec4(uC * a, a);
        }`,
    });
    this.wave = new THREE.Mesh(new THREE.PlaneGeometry(X1 - X0, (this.aY1 - this.aY0) * 2.2), this.waveMat);
    this.wave.position.set(0, gy, 0.02); this.wave.renderOrder = 11; this.root.add(this.wave);

    // layer labels at the back end of the cut face, spread so thin layers don't overlap
    const ys: { i: number; y: number }[] = [];
    this.layerMeshes.forEach((lm, i) => { if (!(lm.layer.kind === 'metal' && i === 0)) ys.push({ i, y: (lm.y0 + lm.y1) / 2 }); });
    const GAP = 2.2;
    for (let k = 1; k < ys.length; k++) ys[k].y = Math.max(ys[k].y, ys[k - 1].y + GAP);
    const mean = ys.reduce((a, q) => a + q.y, 0) / ys.length, shiftY = this.top / 2 - mean;
    for (const q of ys) q.y += shiftY;
    const labelY = new Map(ys.map((q) => [q.i, q.y]));
    this.layerMeshes.forEach((lm, i) => {
      if (lm.layer.kind === 'metal' && i === 0) return;
      const el = document.createElement('div'); el.className = 'lbl lbl-layer'; el.dataset.i = String(i);
      el.innerHTML = `<span class="lbl-dot" style="background:${layerColour(lm.layer)}"></span><span class="lbl-t">${lm.layer.name}</span><span class="lbl-s">${lm.layer.material}</span>`;
      const o = new CSS2DObject(el); o.center.set(1, 0.5);
      o.position.set(X0 - 1.4, labelY.get(i)!, 0); o.userData.i = i;
      this.root.add(o); this.labels.push(o);
    });
  }

  /** layer index under a picked object */
  pick(obj: THREE.Object3D): number | null { return typeof obj.userData.i === 'number' ? obj.userData.i : null; }

  private spawnCarrier(kind: 'e' | 'h') {
    const homo = this.dev.id === 'homo';
    const x = X0 + 0.6 + this.rnd() * (X1 - X0 - 1.2);
    if (kind === 'e') this.electrons.push({ x, y: 0.05, vy: 2.4 + this.rnd() * 0.8, age: 0, life: 0.6 + this.rnd() * 1.6, inActive: false });
    else this.holes.push({ x: homo ? x : (this.rnd() - 0.5) * 0 + x, y: this.top - 0.1, vy: -(1.8 + this.rnd() * 0.6), age: 0, life: 0.6 + this.rnd() * 1.6, inActive: false });
  }

  private emit(x: number, y: number, view: CavityView) {
    if (this.rnd() < view.fSt && this.photons.length) {
      // stimulated: a copy of a photon already in the cavity, same direction, here
      const p = this.photons[Math.floor(this.rnd() * this.photons.length)];
      const copies = this.clones;
      for (let k = 0; k < copies && this.photons.length < 1000; k++) this.photons.push({ x: x + (this.rnd() - 0.5) * 0.4, y: (this.aY0 + this.aY1) / 2 + (this.rnd() - 0.5) * (this.aY1 - this.aY0) * 0.7, z: 0.1, vx: p.vx, vy: 0, vz: 0, age: 0, guided: true, out: 0 });
      return;
    }
    // spontaneous: random direction; a few happen to run along the cavity
    if (this.rnd() < 0.05) {
      this.photons.push({ x, y: (this.aY0 + this.aY1) / 2, z: 0.1, vx: this.rnd() < 0.5 ? -SPEED : SPEED, vy: 0, vz: 0, age: 0, guided: true, out: 0 });
      return;
    }
    const th = Math.acos(2 * this.rnd() - 1), ph = this.rnd() * Math.PI * 2;
    const v = SPEED * 0.55;
    if (this.sponts.length < 300) this.sponts.push({ x, y, z: 0.12, vx: v * Math.sin(th) * Math.cos(ph), vy: v * Math.cos(th), vz: Math.abs(v * Math.sin(th) * Math.sin(ph)), age: 0, guided: false, out: 0 });
  }
  private clones = 1;

  update(v: CavityView, dt: number) {
    if (!this.dev) return;
    dt = Math.min(dt, 0.05);
    const e = this.explode + (this.explodeTarget - this.explode) * Math.min(1, dt * 5);
    this.explode = e;
    for (const m of this.layers.children) {
      const i = m.userData.i;
      if (typeof i === 'number') m.position.y = m.userData.base + i * 0.9 * e;
    }
    for (const lm of this.layerMeshes) for (const m of lm.mesh) {
      const mat = m.material as THREE.MeshStandardMaterial;
      if (mat !== this.activeMat) mat.emissive.setRGB(0, 0, 0);
    }
    if (this.highlight !== null) for (const m of this.layerMeshes[this.highlight]?.mesh ?? []) (m.material as THREE.MeshStandardMaterial).emissive.set('#3a2c10');
    const aOff = this.layerMeshes.find((l) => l.layer.kind === 'active');
    const shift = aOff ? this.layerMeshes.indexOf(aOff) * 0.9 * e : 0;

    // glow: spontaneous light ∝ N (dim), laser light ∝ S
    const sRel = Math.min(1.5, v.S / Math.max(1, v.Sref));
    this.activeMat.emissive.set(v.colour);
    this.activeMat.emissiveIntensity = v.running ? 0.15 * Math.min(1.2, v.nRatio) + 1.6 * sRel : 0;
    this.waveMat.uniforms.uI.value = v.running ? 0.9 * sRel : 0;
    (this.waveMat.uniforms.uC.value as THREE.Color).set(v.colour);
    this.wave.position.y = (this.aY0 + this.aY1) / 2 + shift;
    (this.pMesh.material as THREE.MeshBasicMaterial).color.set(v.colour).multiplyScalar(1.8);
    (this.sMesh.material as THREE.MeshBasicMaterial).color.set(v.colour).multiplyScalar(1.2);
    const pw = v.power > 0 ? Math.min(1.3, 0.25 + 0.3 * Math.log10(1 + v.power * 1e4)) : 0;
    const gy = (this.aY0 + this.aY1) / 2 + shift;
    this.beam.mesh.position.set(0, gy, 0);
    (this.beam.mat.uniforms.uColor.value as THREE.Color).set(v.colour);
    this.beam.set(X1 + 0.1, X1 + 16, [0.12, 0.25], [16 * Math.tan(v.divFast / 2), 16 * Math.tan(v.divSlow / 2)], pw * 0.8);
    this.beam.mat.uniforms.uFade.value.set(0.02, 0.6);

    if (!v.running) { this.eMesh.count = this.hMesh.count = this.pMesh.count = this.sMesh.count = 0; return; }

    // ---- carriers: injected ∝ current, recombine in the active layer
    const rate = Math.min(90, 26 * (v.I / Math.max(1e-12, v.Ith)));
    this.acc.e += rate * dt; this.acc.h += rate * dt;
    while (this.acc.e >= 1) { this.acc.e -= 1; if (this.electrons.length < 260) this.spawnCarrier('e'); }
    while (this.acc.h >= 1) { this.acc.h -= 1; if (this.holes.length < 260) this.spawnCarrier('h'); }
    const homo = this.dev.id === 'homo';
    const a0 = this.aY0, a1 = this.aY1;
    const step = (c: Carrier, up: boolean) => {
      c.age += dt;
      if (!c.inActive) {
        c.y += c.vy * dt;
        c.x += (this.rnd() - 0.5) * 0.8 * dt;
        if (up ? c.y >= a0 : c.y <= a1) { c.inActive = true; c.age = 0; }
      } else {
        // in a heterostructure the far cladding is a wall; in a homojunction carriers spill over
        c.x += (this.rnd() - 0.5) * 2.2 * dt;
        c.y += (this.rnd() - 0.5) * 1.4 * dt + c.vy * 0.15 * dt;
        const lo = homo ? a0 - 1.4 : a0 + 0.04, hi = homo ? a1 + 1.4 : a1 - 0.04;
        if (c.y < lo) c.y = lo; if (c.y > hi) c.y = hi;
      }
      c.x = Math.max(X0 + 0.2, Math.min(X1 - 0.2, c.x));
    };
    for (const c of this.electrons) step(c, true);
    for (const c of this.holes) step(c, false);
    // recombination: an electron that has lived its life meets the nearest hole
    const used = new Set<Carrier>();
    for (const el of this.electrons) {
      if (!el.inActive || el.age < el.life) continue;
      let best: Carrier | null = null, bd = 3.0;
      for (const h of this.holes) { if (!h.inActive || used.has(h)) continue; const d = Math.abs(h.x - el.x) + Math.abs(h.y - el.y); if (d < bd) { bd = d; best = h; } }
      if (best) { used.add(el); used.add(best); this.emit((el.x + best.x) / 2, (el.y + best.y) / 2, v); }
    }
    this.electrons = this.electrons.filter((c) => !used.has(c));
    this.holes = this.holes.filter((c) => !used.has(c));

    // ---- photons: hold the dot population ∝ S through the copy count
    const target = Math.min(700, 420 * sRel);
    const lossPerTrip = 1 - v.Rf * v.Rb * (1 - v.lossPass) ** 2;
    const trip = (2 * (X1 - X0)) / SPEED;
    const stimPerSec = Math.max(1e-6, v.fSt * rate);
    this.clones = Math.max(1, Math.round((target * lossPerTrip) / trip / stimPerSec));
    const keepAlive: Photon[] = [];
    for (const p of this.photons) {
      p.age += dt;
      if (p.out) {
        p.x += p.vx * dt; p.y += p.vy * dt; p.out += dt;
        if (p.out < 1.2) keepAlive.push(p);
        continue;
      }
      p.x += p.vx * dt;
      // internal absorption, spread along the pass
      if (this.rnd() < v.lossPass * (Math.abs(p.vx) * dt) / (X1 - X0)) continue;
      if (p.x >= X1) {
        if (this.rnd() < 1 - v.Rf) { p.out = 1e-3; p.vy = (this.rnd() - 0.5) * SPEED * Math.tan(v.divFast / 2) * 1.2; keepAlive.push(p); continue; }
        p.x = 2 * X1 - p.x; p.vx = -p.vx;
      } else if (p.x <= X0) {
        if (this.rnd() < 1 - v.Rb) { p.out = 1e-3; p.vy = (this.rnd() - 0.5) * 3; keepAlive.push(p); continue; }
        p.x = 2 * X0 - p.x; p.vx = -p.vx;
      }
      keepAlive.push(p);
    }
    this.photons = keepAlive;
    this.sponts = this.sponts.filter((p) => { p.age += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; return p.age < 1.4; });

    // ---- draw
    const M4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s1 = new THREE.Vector3(1, 1, 1);
    const put = (m: THREE.InstancedMesh, list: { x: number; y: number }[], z: number, yShift: (y: number) => number) => {
      let i = 0;
      for (const p of list) { if (i >= m.instanceMatrix.count) break; M4.compose(new THREE.Vector3(p.x, yShift(p.y), z), q, s1); m.setMatrixAt(i++, M4); }
      m.count = i; m.instanceMatrix.needsUpdate = true;
    };
    const ys = (y: number) => y + (y >= a0 && y <= a1 ? shift : y > a1 ? shift : shift * (y / Math.max(a0, 1e-3)));
    put(this.eMesh, this.electrons, 0.09, ys);
    put(this.hMesh, this.holes, 0.09, ys);
    put(this.pMesh, this.photons.filter((p) => p.guided), 0.11, (y) => y + shift);
    let i = 0;
    for (const p of this.sponts) { M4.compose(new THREE.Vector3(p.x, p.y + shift, p.z), q, s1); this.sMesh.setMatrixAt(i++, M4); }
    this.sMesh.count = i; this.sMesh.instanceMatrix.needsUpdate = true;
    this.scaleNote = `${this.photons.length} photon dots · ${this.electrons.length + this.holes.length} carrier dots`;
  }

  counts() { return { photons: this.photons.length, sponts: this.sponts.length, e: this.electrons.length, h: this.holes.length }; }
}
