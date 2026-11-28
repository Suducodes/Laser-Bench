import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { matTexture, rulerTexture } from './textures';

export interface Pose { pos: THREE.Vector3; target: THREE.Vector3; }
export type Zoom = 'bench' | 'chip' | 'cavity';

/** Bench world units are millimetres; the cavity cutaway is a schematic in its own scene. */
export const POSES: Record<Zoom | 'layers', Pose> = {
  bench: { pos: new THREE.Vector3(-46, 74, 152), target: new THREE.Vector3(17, 6, 0) },
  chip: { pos: new THREE.Vector3(-9.0, 10.15, 4.6), target: new THREE.Vector3(-9.85, 9.15, 0) },
  cavity: { pos: new THREE.Vector3(6, 15, 76), target: new THREE.Vector3(3, 4.4, -1) },
  layers: { pos: new THREE.Vector3(-4, 16, 92), target: new THREE.Vector3(-6, 4.4, -1) },
};

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

function lights(scene: THREE.Scene, k: number) {
  scene.add(new THREE.HemisphereLight(0xbfd4ff, 0x1a130c, 0.5));
  const key = new THREE.DirectionalLight(0xfff0dc, 1.55);
  key.position.set(30 * k, 70 * k, 40 * k); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  const e = 60 * k;
  Object.assign(key.shadow.camera, { left: -e, right: e, top: e, bottom: -e, near: 5 * k, far: 200 * k });
  key.shadow.bias = -0.0003; key.shadow.normalBias = 0.02; key.shadow.radius = 4;
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xffe2c2, 0.25); fill.position.set(-50 * k, 25 * k, 40 * k); scene.add(fill);
  const rim = new THREE.DirectionalLight(0x7fb2ff, 0.5); rim.position.set(-35 * k, 30 * k, -50 * k); scene.add(rim);
}

export class Stage {
  renderer: THREE.WebGLRenderer;
  bench = new THREE.Scene();
  cavity = new THREE.Scene();
  scene: THREE.Scene;
  camera = new THREE.PerspectiveCamera(30, 1, 0.05, 2000);
  controls: OrbitControls;
  labels = new CSS2DRenderer();
  insetL = 296; insetR = 372;
  zoom: Zoom = 'bench';
  private hot = 2;
  private tickers = new Set<(dt: number) => boolean | void>();
  private clock = new THREE.Clock();
  private tween: { from: Pose; to: Pose; t: number; dur: number; done?: () => void } | null = null;
  manual = false;
  /** objects the wheel can zoom onto */
  pickables: THREE.Object3D[] = [];

  constructor(public host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    host.appendChild(this.renderer.domElement);
    this.labels.domElement.className = 'labels-layer';
    host.appendChild(this.labels.domElement);

    const env = new THREE.PMREMGenerator(this.renderer).fromScene(new RoomEnvironment(), 0.035).texture;
    for (const s of [this.bench, this.cavity]) { s.environment = env; s.environmentIntensity = 0.6; s.background = new THREE.Color('#0d1216'); }
    this.bench.fog = new THREE.Fog('#0d1216', 260, 620);
    this.cavity.fog = new THREE.Fog('#0d1216', 90, 220);
    lights(this.bench, 1); lights(this.cavity, 0.5);

    // the bench: cutting mat (5 cm tiles, 1 cm grid) and a 100 mm ruler
    const mt = matTexture(); mt.repeat.set(14, 14);
    const mat = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), new THREE.MeshStandardMaterial({ map: mt, roughness: 0.92 }));
    mat.rotation.x = -Math.PI / 2; mat.receiveShadow = true; this.bench.add(mat);
    const ruler = new THREE.Mesh(new THREE.PlaneGeometry(100, 14), new THREE.MeshStandardMaterial({ map: rulerTexture(100), transparent: true, roughness: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }));
    ruler.rotation.x = -Math.PI / 2; ruler.position.set(12, 0.02, 30); this.bench.add(ruler);
    this.scene = this.bench;

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true; this.controls.dampingFactor = 0.14;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.screenSpacePanning = true;
    // scrolling in eases the orbit centre onto whatever is under the cursor, so you can dive
    // straight into the can and then orbit around the chip
    this.controls.zoomSpeed = 1.6;
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
    this.renderer.domElement.addEventListener('wheel', (e) => {
      if (e.deltaY >= 0 || this.tween) return;
      const r = this.renderer.domElement.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, this.camera);
      const hit = ray.intersectObjects(this.pickables.filter((o) => o.parent && this.scene === o.parent || this.scene.getObjectById(o.id)), true)
        .find((h) => (h.object as THREE.Mesh).isMesh && (h.object as THREE.Mesh).visible && !((h.object as THREE.Mesh).material as THREE.Material).transparent);
      if (!hit) return;
      const shift = hit.point.clone().sub(this.controls.target).multiplyScalar(0.28);
      this.controls.target.add(shift); this.camera.position.add(shift);
      this.wake();
    }, { capture: true, passive: true });
    this.controls.rotateSpeed = 0.55;
    this.controls.panSpeed = 0.9;
    this.controls.keys = { LEFT: '', UP: '', RIGHT: '', BOTTOM: '' };
    this.controls.addEventListener('change', () => this.wake());
    this.setLimits('bench');
    this.jump(POSES.bench);

    new ResizeObserver(() => this.resize()).observe(host);
    this.resize();
    this.renderer.setAnimationLoop(() => { const dt = Math.min(0.05, this.clock.getDelta()); if (!this.manual) this.frame(dt); });
  }

  private setLimits(z: Zoom) {
    const c = this.controls;
    // bench and chip are one continuous zoom: from the whole bench down to the 0.65 mm chip
    if (z === 'bench' || z === 'chip') { c.minDistance = 0.8; c.maxDistance = 320; c.maxPolarAngle = Math.PI * 0.49; }
    if (z === 'cavity') { c.minDistance = 8; c.maxDistance = 140; c.maxPolarAngle = Math.PI * 0.62; }
  }

  /** Bench and chip share the millimetre scene; the cavity has its own. */
  setZoom(z: Zoom, animate = true, pose: Pose = POSES[z]) {
    const fromScene = this.scene;
    this.zoom = z;
    this.setLimits(z);
    const target = z === 'cavity' ? this.cavity : this.bench;
    if (target === fromScene && animate && !reduce) { this.fly(pose); return; }
    if (target === fromScene || !animate || reduce || this.manual) { this.scene = target; this.jump(pose); return; }
    // a different scene: cross-fade through the background colour
    this.fade(() => { this.scene = target; this.jump(pose); });
  }

  private fadeEl = (() => { const d = document.createElement('div'); d.className = 'scene-fade'; document.body.appendChild(d); return d; })();
  private fade(mid: () => void) {
    const el = this.fadeEl;
    el.classList.add('on');
    setTimeout(() => { mid(); this.wake(); requestAnimationFrame(() => el.classList.remove('on')); }, 220);
  }

  resize() {
    const r = this.host.getBoundingClientRect();
    const w = Math.max(10, r.width), h = Math.max(10, r.height);
    this.renderer.setSize(w, h); this.labels.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.fov = Math.max(30, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(15)) * 1.45 / this.camera.aspect)));
    if (w > 980) this.camera.setViewOffset(w, h, (this.insetR - this.insetL) / 2, 0, w, h); else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
    this.wake();
  }

  wake(s = 1.2) { this.hot = Math.max(this.hot, s); }
  onTick(fn: (dt: number) => boolean | void) { this.tickers.add(fn); }
  /** Flights move the target linearly but the camera distance on a log scale, so a 150 mm → 3 mm dive feels even. */
  fly(to: Pose, dur?: number, done?: () => void) {
    if (reduce) { this.jump(to); done?.(); return; }
    const d0 = this.camera.position.distanceTo(this.controls.target), d1 = to.pos.distanceTo(to.target);
    const auto = Math.min(2.2, 0.9 + 0.32 * Math.abs(Math.log(d1 / Math.max(1e-6, d0))));
    this.tween = { from: { pos: this.camera.position.clone(), target: this.controls.target.clone() }, to, t: 0, dur: dur ?? auto, done };
    this.wake();
  }
  jump(to: Pose) { this.camera.position.copy(to.pos); this.controls.target.copy(to.target); this.controls.update(); this.wake(); }
  get flying() { return !!this.tween; }

  advance(seconds: number, step = 1 / 60) {
    const n = Math.max(1, Math.round(seconds / step));
    for (let i = 0; i < n; i++) this.frame(step, i === n - 1 ? 'force' : 'skip');
  }

  frame(dt: number, mode: 'auto' | 'force' | 'skip' = 'auto') {
    let busy = false;
    if (this.tween) {
      const tw = this.tween;
      tw.t = Math.min(1, tw.t + dt / tw.dur);
      const e = tw.t < 0.5 ? 4 * tw.t ** 3 : 1 - Math.pow(-2 * tw.t + 2, 3) / 2;
      const o0 = tw.from.pos.clone().sub(tw.from.target), o1 = tw.to.pos.clone().sub(tw.to.target);
      const d0 = o0.length(), d1 = o1.length();
      const q = new THREE.Quaternion().setFromUnitVectors(o0.clone().normalize(), o1.clone().normalize());
      const dir = o0.normalize().applyQuaternion(new THREE.Quaternion().slerp(q, e));
      const dist = Math.exp(Math.log(d0) + (Math.log(d1) - Math.log(d0)) * e);
      this.controls.target.lerpVectors(tw.from.target, tw.to.target, e);
      this.camera.position.copy(this.controls.target).addScaledVector(dir, dist);
      busy = true;
      if (tw.t >= 1) { this.tween = null; tw.done?.(); }
    }
    this.controls.update();
    const dist = this.camera.position.distanceTo(this.controls.target);
    const near = THREE.MathUtils.clamp(dist * 0.01, 0.003, 1);
    if (Math.abs(near - this.camera.near) / this.camera.near > 0.15) { this.camera.near = near; this.camera.far = Math.max(400, dist * 30); this.camera.updateProjectionMatrix(); }
    for (const f of this.tickers) if (f(dt)) busy = true;
    if (busy) this.hot = Math.max(this.hot, 0.3);
    if (mode === 'skip') return;
    if (this.hot <= 0 && mode !== 'force') return;
    this.hot -= dt;
    this.renderer.render(this.scene, this.camera);
    this.labels.render(this.scene, this.camera);
  }
}
