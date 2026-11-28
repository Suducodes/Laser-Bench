// The bench at true scale (1 unit = 1 mm): a TO-56 laser diode in an anodised mount, a collimating
// lens on a post, and a ruled card that catches the beam. The chip inside the can is modelled at its
// real size (650 × 250 × 100 µm), so the Chip zoom is the same scene seen from 3 mm away.
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { brushed, canvasTex, noise, knurl, MONO } from './textures';
import { BeamSegment, spotMaterial } from './beam';

export const AXIS_Y = 9;
export const EMIT_X = -9.95;          // front facet of the chip
export const WINDOW_X = -8.6;
export const LENS_F = 4.5;            // collimating lens focal length, mm
export const CARD_X = 62;

const M = {
  anod: new THREE.MeshStandardMaterial({ color: '#1d2329', map: brushed('#e6e6e6', 0.05), roughness: 0.5, metalness: 0.6 }),
  alu: new THREE.MeshStandardMaterial({ color: '#c3c9cf', map: brushed('#f0f0f0', 0.1), roughness: 0.32, metalness: 1 }),
  steel: new THREE.MeshStandardMaterial({ color: '#c8cdd2', roughness: 0.25, metalness: 1 }),
  nickel: new THREE.MeshStandardMaterial({ color: '#d4d6d8', map: brushed('#f4f4f4', 0.06), roughness: 0.22, metalness: 1 }),
  gold: new THREE.MeshStandardMaterial({ color: '#e5b765', roughness: 0.28, metalness: 1 }),
  copper: new THREE.MeshStandardMaterial({ color: '#c98a5a', roughness: 0.35, metalness: 1 }),
  aln: new THREE.MeshStandardMaterial({ color: '#e9e4d8', roughness: 0.55, metalness: 0 }),
  gaas: new THREE.MeshStandardMaterial({ color: '#3a4350', roughness: 0.3, metalness: 0.5 }),
  pd: new THREE.MeshStandardMaterial({ color: '#28324a', roughness: 0.25, metalness: 0.4 }),
  glass: new THREE.MeshPhysicalMaterial({ color: '#e8f1f4', roughness: 0.05, metalness: 0, transmission: 0, transparent: true, opacity: 0.28, envMapIntensity: 1.8 }),
  black: new THREE.MeshStandardMaterial({ color: '#111417', roughness: 0.55, metalness: 0.2 }),
  red: new THREE.MeshStandardMaterial({ color: '#b3362c', roughness: 0.5 }),
  wireBlk: new THREE.MeshStandardMaterial({ color: '#1b1d20', roughness: 0.5 }),
  paper: new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0 }),
};

function label(html: string, cls = 'lbl'): CSS2DObject {
  const el = document.createElement('div'); el.className = cls; el.innerHTML = html;
  const o = new CSS2DObject(el); o.center.set(0, 1); return o;
}
const lbl = (name: string, sub: string) => label(`<span class="lbl-dot"></span><span class="lbl-t">${name}</span><span class="lbl-s">${sub}</span>`);

function cardTexture(): THREE.Texture {
  // 34 × 30 mm card, 1 mm grid, 5 mm bold
  return canvasTex(1360, 1200, (g, W, H) => {
    g.fillStyle = '#f2efe6'; g.fillRect(0, 0, W, H);
    noise(g, W, H, 9000, 0.05, 0.03);
    const k = W / 34;
    for (let i = 0; i <= 34; i++) { g.strokeStyle = i % 5 === 2 ? 'rgba(40,60,80,.35)' : 'rgba(40,60,80,.12)'; g.lineWidth = i % 5 === 2 ? 2 : 1; g.beginPath(); g.moveTo(i * k, 0); g.lineTo(i * k, H); g.stroke(); }
    for (let j = 0; j <= 30; j++) { g.strokeStyle = j % 5 === 0 ? 'rgba(40,60,80,.35)' : 'rgba(40,60,80,.12)'; g.lineWidth = j % 5 === 0 ? 2 : 1; g.beginPath(); g.moveTo(0, j * k); g.lineTo(W, j * k); g.stroke(); }
    // crosshair at the beam axis (the card centre sits 7 mm above it)
    const cx = W / 2, cy = H / 2 + 7 * k;
    g.strokeStyle = 'rgba(30,40,50,.7)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(cx - 3 * k, cy); g.lineTo(cx + 3 * k, cy); g.moveTo(cx, cy - 3 * k); g.lineTo(cx, cy + 3 * k); g.stroke();
    g.beginPath(); g.arc(cx, cy, 1.5 * k, 0, Math.PI * 2); g.stroke();
    g.fillStyle = 'rgba(30,40,50,.75)'; g.font = `500 ${1.6 * k}px ${MONO}`;
    g.fillText('BEAM CARD · 1 mm GRID', 1.2 * k, 2.4 * k);
  });
}

function blockTexture(): THREE.Texture {
  return canvasTex(900, 800, (g, W, H) => {
    g.fillStyle = '#7d7d7d'; g.fillRect(0, 0, W, H);
    noise(g, W, H, 6000, 0.03, 0.05);
    g.fillStyle = 'rgba(255,255,255,.9)'; g.font = `500 44px ${MONO}`; g.textAlign = 'center';
    g.fillText('LD MOUNT  ·  TO-56', W / 2, H - 120);
    g.font = `500 34px ${MONO}`; g.fillText('+ LD  − CASE', W / 2, H - 70);
  });
}

export interface BenchView { power: number; ledGlow: number; color: string; ir: boolean; divFast: number; divSlow: number; lensIn: boolean; defocus: number; lambda: number; }

export class Bench {
  root = new THREE.Group();
  cap = new THREE.Group();
  lens = new THREE.Group();
  labels: CSS2DObject[] = [];
  chipLabels: CSS2DObject[] = [];
  private beamA: BeamSegment; private beamB: BeamSegment;
  private spot: THREE.Mesh; private spotMat: THREE.ShaderMaterial;
  private facetGlow: THREE.Mesh; private windowGlow: THREE.Mesh;
  private explodeT = 0; explodeTarget = 0;
  /** the mount opens on Explode (and when you zoom in to the chip) */
  private mountT = 0; mountTarget = 0;
  mountTop = new THREE.Group();
  tec = new THREE.Group();
  tecLabel!: CSS2DObject;
  /** card distance along the rail (x of its face), mm: drag it */
  cardX = CARD_X;
  cardGroup = new THREE.Group();
  cardLabel!: CSS2DObject;
  private lensT = 1;
  irTag: CSS2DObject;
  /** where the spot is, for readouts: 1/e² half-widths on the card, mm */
  spotSize: [number, number] = [0, 0];

  constructor() {
    this.buildMount();
    this.buildCan();
    this.buildLens();
    this.buildCard();
    this.beamA = new BeamSegment('#ff2a1a'); this.beamB = new BeamSegment('#ff2a1a');
    this.beamA.mesh.position.y = AXIS_Y; this.beamB.mesh.position.y = AXIS_Y;
    this.root.add(this.beamA.mesh, this.beamB.mesh);
    this.root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && !(m.material as THREE.Material).transparent) { m.castShadow = true; m.receiveShadow = true; } });
    this.irTag = label('<span class="lbl-t">invisible infrared</span><span class="lbl-s">shown in false colour; the card glows like an IR viewer card</span>', 'lbl lbl-ir');
    this.irTag.position.set(CARD_X, AXIS_Y + 19, 0); this.root.add(this.irTag);
  }

  private buildMount() {
    // the can sits in a channel bored through the mount; a lid half closes over it.
    // Underneath, a Peltier cooler (TEC) holds the temperature a thermistor reads.
    const X0 = -26, X1 = -9.5, L = X1 - X0, XC = (X0 + X1) / 2;
    const face = new THREE.MeshStandardMaterial({ color: '#1d2329', map: blockTexture(), roughness: 0.5, metalness: 0.6 });
    const groove = new THREE.MeshStandardMaterial({ color: '#0c0f12', roughness: 0.7, metalness: 0.3, side: THREE.DoubleSide });
    // lower half: floor and two walls, open over the bore (y 5.4 to the axis)
    const floor = new THREE.Mesh(new THREE.BoxGeometry(L, 0.8, 18), M.anod); floor.position.set(XC, 5.8, 0); this.root.add(floor);
    for (const sgn of [-1, 1]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(L, AXIS_Y - 6.2, 5.8), sgn > 0 ? [M.anod, M.anod, M.anod, M.anod, face, M.anod] : M.anod);
      wall.position.set(XC, (6.2 + AXIS_Y) / 2, sgn * 6.1); this.root.add(wall);
    }
    const half = new THREE.Mesh(new THREE.CylinderGeometry(3.15, 3.15, L, 40, 1, true, Math.PI / 2, Math.PI), groove);
    half.rotation.z = Math.PI / 2; half.position.set(XC, AXIS_Y, 0); this.root.add(half);
    // lid half with its own groove: lifts off on Explode
    const lid = new THREE.Mesh(new THREE.BoxGeometry(L, 20 - AXIS_Y, 18), M.anod); lid.position.y = (20 - AXIS_Y) / 2;
    const lidGroove = new THREE.Mesh(new THREE.CylinderGeometry(3.15, 3.15, L + 0.02, 40, 1, true, -Math.PI / 2, Math.PI), groove);
    lidGroove.rotation.z = Math.PI / 2; lidGroove.position.y = 0.002;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.35, 12, 48), M.alu); ring.rotation.y = Math.PI / 2; ring.position.set(L / 2 + 0.05, 0, 0);
    this.mountTop.add(lid, lidGroove, ring);
    for (const z of [-6, 6]) for (const x of [-L / 2 + 3, L / 2 - 3]) {
      const sc = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 0.6, 20), M.steel); sc.position.set(x, 20 - AXIS_Y + 0.3, z); this.mountTop.add(sc);
      const hx = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.62, 6), M.black); hx.position.copy(sc.position).setY(sc.position.y + 0.01); this.mountTop.add(hx);
    }
    this.mountTop.position.set(XC, AXIS_Y, 0);
    this.root.add(this.mountTop);
    // thermistor in a pocket beside the can: a glass bead on two wires
    const bead = new THREE.Mesh(new THREE.SphereGeometry(0.55, 16, 12), new THREE.MeshStandardMaterial({ color: '#1b1b1b', roughness: 0.15, metalness: 0.2 }));
    bead.position.set(-17, AXIS_Y - 0.2, 3.9); this.root.add(bead);
    for (const dz of [-0.2, 0.2]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 9, 6), M.steel); w.rotation.z = Math.PI / 2; w.position.set(-21.5, AXIS_Y - 0.2, 3.9 + dz); this.root.add(w);
    }
    // Peltier cooler under the mount: two ceramic plates with a grid of pellets
    const plate = (y: number) => { const m = new THREE.Mesh(new THREE.BoxGeometry(15, 0.7, 15), M.aln); m.position.y = y; this.tec.add(m); };
    plate(0.35); plate(3.05);
    const pellet = new THREE.BoxGeometry(1.1, 2.0, 1.1);
    const pn = [new THREE.MeshStandardMaterial({ color: '#4a4f57', roughness: 0.4, metalness: 0.6 }), new THREE.MeshStandardMaterial({ color: '#6b6f77', roughness: 0.4, metalness: 0.6 })];
    for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) {
      const m = new THREE.Mesh(pellet, pn[(i + j) % 2]); m.position.set(-5.4 + i * 1.8, 1.7, -5.4 + j * 1.8); this.tec.add(m);
    }
    for (const [dz, mat] of [[6.5, M.red], [5.6, M.wireBlk]] as [number, THREE.Material][]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 10, 8), mat); w.rotation.z = Math.PI / 2; w.position.set(-12, 1.0, dz); this.tec.add(w);
    }
    this.tec.position.set(XC, 2, 0);
    this.root.add(this.tec);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(24, 2, 30), M.anod); foot.position.set(XC - 1, 1, 0); this.root.add(foot);
    for (const z of [-12, 12]) for (const x of [XC - 10, XC + 8]) {
      const sc = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 1.0, 24), M.steel); sc.position.set(x, 2.5, z); this.root.add(sc);
      const slot = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.25, 0.35), M.black); slot.position.set(x, 3.0, z); this.root.add(slot);
    }
    // the can's leads run back through the channel and out of the mount, then two wires
    for (const [y, z, m] of [[AXIS_Y + 1.27, 0, M.red], [AXIS_Y - 1.0, 1.1, M.wireBlk], [AXIS_Y - 1.0, -1.1, M.wireBlk]] as [number, number, THREE.Material][]) {
      const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.225, 0.225, 24, 12), M.gold); pin.rotation.z = Math.PI / 2; pin.position.set(-24, y, z); this.root.add(pin);
      if (m !== M.wireBlk || z > 0) {
        const curve = new THREE.CubicBezierCurve3(new THREE.Vector3(-36, y, z), new THREE.Vector3(-44, y, z), new THREE.Vector3(-50, 2, z * 6 + (m === M.red ? -8 : 8)), new THREE.Vector3(-70, 0.9, z * 10 + (m === M.red ? -14 : 14)));
        this.root.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.9, 12, false), m));
      }
    }
    { const m = lbl('Heat-sink mount', 'opens on Explode: the can sits in a bored channel'); m.center.set(1, 1); this.labels.push(this.addLabel(m, new THREE.Vector3(-27, 22, -6))); }
    { const t = lbl('Peltier cooler (TEC)', 'pumps heat out of the mount'); t.center.set(1, 0); this.tecLabel = t; this.labels.push(this.addLabel(t, new THREE.Vector3(XC - 7, 3, 7.5))); }
    { const t = lbl('Thermistor', 'measures the mount temperature'); this.labels.push(this.addLabel(t, new THREE.Vector3(-17, AXIS_Y + 0.6, 4.2))); }
    { const t = lbl('Leads', 'anode, cathode, photodiode'); this.labels.push(this.addLabel(t, new THREE.Vector3(-22, AXIS_Y + 1.6, 0))); }
  }

  private buildCan() {
    // header (flange) at the mount face
    const fl = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 2.8, 1.0, 64), M.nickel); fl.rotation.z = Math.PI / 2; fl.position.set(-11.5, AXIS_Y, 0); this.root.add(fl);
    const notch = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.5, 0.6), M.black); notch.position.set(-11.5, AXIS_Y + 2.65, 0); this.root.add(notch);
    // heat-sink post (gold-plated copper) carrying the submount and chip
    const post = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.0, 1.4), M.gold); post.position.set(-10.475, AXIS_Y - 0.695, 0); this.root.add(post);
    const sub = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.1, 0.5), M.aln); sub.position.set(-10.35, AXIS_Y - 0.145, 0); this.root.add(sub);
    // the laser chip: 650 × 100 × 250 µm, ridge on top, gold contact, mirror facets
    const chip = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.1, 0.25), M.gaas); chip.position.set(EMIT_X - 0.325, AXIS_Y - 0.045, 0); this.root.add(chip);
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.012, 0.02), M.gold); ridge.position.set(EMIT_X - 0.325, AXIS_Y + 0.011, 0); this.root.add(ridge);
    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.004, 0.12), M.gold); pad.position.set(EMIT_X - 0.42, AXIS_Y + 0.017, 0.06); this.root.add(pad);
    // monitor photodiode on the header face, catching the back-facet light
    const pd = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.6, 0.6), M.pd); pd.position.set(-10.95, AXIS_Y + 0.75, 0); this.root.add(pd);
    // lead posts through the header and two bond wires
    for (const [y, z] of [[AXIS_Y + 1.6, 1.3], [AXIS_Y + 1.6, -1.3]]) {
      const lp = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.6, 16), M.gold); lp.rotation.z = Math.PI / 2; lp.position.set(-10.7, y, z); this.root.add(lp);
    }
    const bond = (a: THREE.Vector3, b: THREE.Vector3) => {
      const c = new THREE.CubicBezierCurve3(a, a.clone().add(new THREE.Vector3(0, 0.5, 0)), b.clone().add(new THREE.Vector3(0.1, 0.4, 0)), b);
      this.root.add(new THREE.Mesh(new THREE.TubeGeometry(c, 40, 0.0125, 8, false), M.gold));
    };
    bond(new THREE.Vector3(EMIT_X - 0.42, AXIS_Y + 0.02, 0.06), new THREE.Vector3(-10.42, AXIS_Y + 1.6, 1.3));
    bond(new THREE.Vector3(-10.95, AXIS_Y + 1.0, -0.2), new THREE.Vector3(-10.42, AXIS_Y + 1.6, -1.3));
    // the emitting stripe on the front facet
    this.facetGlow = new THREE.Mesh(new THREE.PlaneGeometry(0.006, 0.004), new THREE.MeshBasicMaterial({ color: '#ff2a1a', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.facetGlow.rotation.y = Math.PI / 2; this.facetGlow.position.set(EMIT_X + 0.001, AXIS_Y, 0); this.facetGlow.scale.set(6, 6, 1);
    this.root.add(this.facetGlow);

    // cap with a window: lifts off on Explode
    const capBody = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 1.8, 2.4, 64, 1, true), M.nickel); capBody.rotation.z = Math.PI / 2; capBody.position.x = 1.2;
    const lip = new THREE.Mesh(new THREE.CylinderGeometry(2.15, 2.15, 0.2, 64), M.nickel); lip.rotation.z = Math.PI / 2; lip.position.x = 0.1;
    const top = new THREE.Mesh(new THREE.RingGeometry(0.62, 1.8, 64), M.nickel); top.rotation.y = Math.PI / 2; top.position.x = 2.4;
    const win = new THREE.Mesh(new THREE.CircleGeometry(0.62, 48), M.glass); win.rotation.y = Math.PI / 2; win.position.x = 2.39;
    this.cap.add(capBody, lip, top, win);
    this.windowGlow = new THREE.Mesh(new THREE.CircleGeometry(0.5, 32), new THREE.MeshBasicMaterial({ color: '#ff2a1a', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.windowGlow.rotation.y = Math.PI / 2; this.windowGlow.position.x = 2.41; this.cap.add(this.windowGlow);
    this.cap.position.set(-11.0, AXIS_Y, 0);
    for (const m of [capBody, top]) (m as THREE.Mesh).material = M.nickel;
    (capBody.material as THREE.Material).side = THREE.DoubleSide;
    this.root.add(this.cap);

    this.labels.push(this.addLabel(lbl('Laser diode', 'TO-56 can · 5.6 mm'), new THREE.Vector3(-9.5, AXIS_Y + 3.2, 2)));
    this.chipLabels.push(this.addLabel(lbl('Laser chip', '650 × 250 × 100 µm'), new THREE.Vector3(EMIT_X - 0.3, AXIS_Y + 0.04, 0.13)));
    { const f = lbl('Front facet', 'the mirror the beam leaves through'); f.center.set(0, 0); this.chipLabels.push(this.addLabel(f, new THREE.Vector3(EMIT_X + 0.02, AXIS_Y - 0.02, 0.15))); }
    this.chipLabels.push(this.addLabel(lbl('Monitor photodiode', 'reads the back-facet light'), new THREE.Vector3(-10.9, AXIS_Y + 1.05, -0.3)));
    this.chipLabels.push(this.addLabel(lbl('Heat-sink post', 'gold-plated copper'), new THREE.Vector3(-10.2, AXIS_Y - 1.0, 0.7)));
    this.chipLabels.push(this.addLabel(lbl('Bond wire', '25 µm gold'), new THREE.Vector3(-10.5, AXIS_Y + 0.75, 0.75)));
  }

  private buildLens() {
    const holder = new THREE.Mesh(new THREE.CylinderGeometry(6, 6, 2.6, 64, 1, true), M.anod); holder.rotation.z = Math.PI / 2;
    const face = new THREE.Mesh(new THREE.RingGeometry(2.7, 6, 64), M.anod); face.rotation.y = Math.PI / 2; face.position.x = 1.3;
    const back = face.clone(); back.position.x = -1.3; back.rotation.y = -Math.PI / 2;
    const kn = new THREE.Mesh(new THREE.CylinderGeometry(6.05, 6.05, 1.2, 64, 1, true), new THREE.MeshStandardMaterial({ color: '#2a2f35', map: knurl(), roughness: 0.6, metalness: 0.5 }));
    kn.rotation.z = Math.PI / 2; (kn.material as THREE.MeshStandardMaterial).map!.repeat.set(30, 1);
    // biconvex glass element
    const pts: THREE.Vector2[] = [];
    for (let i = 0; i <= 24; i++) { const r = (2.6 * i) / 24; pts.push(new THREE.Vector2(r, 0.9 * (1 - (r / 2.6) ** 2) + 0.15)); }
    const half = new THREE.LatheGeometry(pts.reverse(), 64);
    const l1 = new THREE.Mesh(half, M.glass); l1.rotation.z = -Math.PI / 2;
    const l2 = new THREE.Mesh(half, M.glass); l2.rotation.z = Math.PI / 2;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, AXIS_Y - 6 + 0.2, 24), M.steel); post.position.y = -(6 + (AXIS_Y - 6) / 2);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(5, 5.5, 2.0, 40), M.anod); base.position.y = -AXIS_Y + 1;
    this.lens.add(holder, face, back, kn, l1, l2, post, base);
    this.lens.position.set(EMIT_X + LENS_F, AXIS_Y, 0);
    this.root.add(this.lens);
    this.labels.push(this.addLabel(lbl('Collimating lens', `f = ${LENS_F} mm`), new THREE.Vector3(EMIT_X + LENS_F + 2, AXIS_Y + 8.5, -2)));
  }

  private buildCard() {
    // card 34 (z) × 30 (y) mm standing in a clamp; its centre is 7 mm above the beam axis
    const g = this.cardGroup;
    const CY = 7;
    const faces = Array.from({ length: 6 }, () => M.paper);
    faces[1] = new THREE.MeshStandardMaterial({ map: cardTexture(), roughness: 0.9 }); // −x face, toward the laser
    const card = new THREE.Mesh(new THREE.BoxGeometry(0.4, 30, 34), faces); card.position.y = CY;
    const clamp = new THREE.Mesh(new THREE.BoxGeometry(7, 4, 16), M.anod); clamp.position.y = -AXIS_Y + 2;
    g.add(card, clamp);
    this.spotMat = spotMaterial();
    this.spot = new THREE.Mesh(new THREE.PlaneGeometry(34, 30), this.spotMat);
    this.spot.rotation.y = -Math.PI / 2; this.spot.position.set(-0.22, CY, 0);
    (this.spotMat.uniforms.uSize.value as THREE.Vector2).set(34, 30);
    (this.spotMat.uniforms.uC.value as THREE.Vector2).set(0, -CY);
    g.add(this.spot);
    g.position.set(CARD_X, AXIS_Y, 0);
    this.root.add(g);
    { const c = lbl('Beam card', 'drag it along the rail'); c.center.set(1, 1); this.cardLabel = c; this.labels.push(this.addLabel(c, new THREE.Vector3(CARD_X - 1, AXIS_Y + CY + 15, 17))); }
  }

  private addLabel(o: CSS2DObject, p: THREE.Vector3) { o.position.copy(p); this.root.add(o); return o; }

  /** The beam after the lens: collimated, converging or diverging with the lens position (thin lens). */
  private afterLens(r: number, z: number, defocus: number, lambda: number): number {
    const f = LENS_F, u = f + defocus;
    const diff = (lambda * 1e3 * z) / (Math.PI * Math.max(r, 1e-3)); // diffraction spread, mm
    if (Math.abs(defocus) < 1e-6) return Math.hypot(r, diff);
    const v = (u * f) / (u - f);                                       // image distance (negative: virtual)
    return Math.hypot(r * Math.abs(1 - z / v), diff);
  }

  update(v: BenchView, dt: number): boolean {
    let busy = false;
    const e = this.explodeT, et = this.explodeTarget;
    if (Math.abs(e - et) > 1e-3) { this.explodeT += (et - e) * Math.min(1, dt * 5); busy = true; }
    const mt = this.mountTarget;
    if (Math.abs(this.mountT - mt) > 1e-3) { this.mountT += (mt - this.mountT) * Math.min(1, dt * 4); busy = true; }
    const mk = this.mountT;
    this.mountTop.position.set(-17.75 - 3 * mk, AXIS_Y + 15 * mk, -4 * mk);
    this.mountTop.rotation.x = -0.35 * mk;
    this.tec.position.z = 16 * mk;
    this.tecLabel.position.z = 7.5 + 16 * mk;
    const X = this.cardX;
    this.cardGroup.position.x = X;
    this.cardLabel.position.x = X - 1;
    this.irTag.position.x = X;
    const cs = this.cardLabel.element.querySelector('.lbl-s') as HTMLElement | null;
    if (cs) cs.textContent = `${(X - EMIT_X).toFixed(0)} mm from the facet · drag along the rail`;
    const k = this.explodeT;
    this.cap.position.set(-11.0 + 7 * k, AXIS_Y + 5 * k, 0);
    this.cap.rotation.z = 0.35 * k;
    const lt = v.lensIn ? 1 : 0;
    if (Math.abs(this.lensT - lt) > 1e-3) { this.lensT += (lt - this.lensT) * Math.min(1, dt * 5); busy = true; }
    this.lens.position.set(EMIT_X + LENS_F + v.defocus, AXIS_Y - (1 - this.lensT) * 22, 0);

    const col = new THREE.Color(v.color);
    for (const m of [this.beamA.mat, this.beamB.mat]) (m.uniforms.uColor.value as THREE.Color).copy(col);
    (this.facetGlow.material as THREE.MeshBasicMaterial).color.copy(col);
    (this.windowGlow.material as THREE.MeshBasicMaterial).color.copy(col);
    this.irTag.visible = v.ir;

    // power → visual intensity, compressed so 0.1 mW and 20 mW are both readable
    const I = v.power > 0 ? Math.min(1.4, 0.18 + 0.32 * Math.log10(1 + v.power * 1e4)) : 0;
    const led = v.ledGlow;
    const hy = Math.tan(v.divFast / 2), hz = Math.tan(v.divSlow / 2);
    const lensX = EMIT_X + LENS_F + v.defocus, z = X - lensX;
    const capOpen = this.explodeT > 0.5;
    const x0 = capOpen ? EMIT_X : WINDOW_X, d0 = x0 - EMIT_X;
    if (this.lensT > 0.5) {
      const dl = lensX - EMIT_X, ry = dl * hy, rz = dl * hz;
      this.beamA.set(x0, lensX, [d0 * hy + 0.004, d0 * hz + 0.004], [ry, rz], I * 1.1 + led * 0.3);
      const cy = this.afterLens(ry, z, v.defocus, v.lambda), cz = this.afterLens(rz, z, v.defocus, v.lambda);
      this.beamB.set(lensX, X, [ry, rz], [cy, cz], I * 0.9);
      this.spotSize = [cy, cz];
    } else {
      const L = X - EMIT_X;
      this.beamA.set(x0, X, [d0 * hy + 0.004, d0 * hz + 0.004], [L * hy, L * hz], I * 0.7 + led * 0.2);
      this.beamB.set(0, 1, [1, 1], [1, 1], 0);
      this.spotSize = [L * hy, L * hz];
    }
    // the spot: brightness ∝ power per area, the size from the optics
    const area = Math.max(0.05, this.spotSize[0] * this.spotSize[1]);
    const u = this.spotMat.uniforms;
    (u.uA.value as THREE.Vector2).set(this.spotSize[1], this.spotSize[0]);
    (u.uColor.value as THREE.Color).set(v.ir ? '#ff9a3c' : v.color);
    u.uI.value = v.power > 0 ? Math.min(3, (v.power * 1e3 * 0.9) / Math.sqrt(area) + 0.15) : led * 0.08;
    (this.facetGlow.material as THREE.MeshBasicMaterial).opacity = Math.min(1, I + led * 0.4);
    (this.windowGlow.material as THREE.MeshBasicMaterial).opacity = Math.min(0.9, I * 0.6 + led * 0.25) * (1 - this.explodeT);
    return busy;
  }
}
