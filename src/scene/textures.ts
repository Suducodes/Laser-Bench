// Procedural textures: the bench mat, a cm ruler, the engraved dials and plates, brushed metal.
import * as THREE from 'three';

export const MONO = '"IBM Plex Mono", "IBM Plex Sans", ui-monospace, monospace';
export const SANS = '"IBM Plex Sans", system-ui, sans-serif';
export const DISPLAY = '"Saira Semi Condensed", "Arial Narrow", sans-serif';

export function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D, W: number, H: number) => void, srgb = true): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d')!;
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function noise(g: CanvasRenderingContext2D, w: number, h: number, n: number, a1: number, a2: number) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = Math.random() > 0.5 ? `rgba(255,255,255,${a1})` : `rgba(0,0,0,${a2})`;
    g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random());
  }
}

/** Self-healing cutting mat: one tile = 5 cm with a 1 cm grid (world units are 10 cm). */
export function matTexture(): THREE.Texture {
  const t = canvasTex(800, 800, (g, W) => {
    g.fillStyle = '#26333c'; g.fillRect(0, 0, W, W);
    noise(g, W, W, 14000, 0.022, 0.05);
    const s = W / 5;
    g.strokeStyle = 'rgba(150,190,210,.09)'; g.lineWidth = 1.2;
    for (let i = 1; i < 5; i++) { const p = i * s; g.beginPath(); g.moveTo(p, 0); g.lineTo(p, W); g.moveTo(0, p); g.lineTo(W, p); g.stroke(); }
    g.strokeStyle = 'rgba(150,190,210,.2)'; g.lineWidth = 2.4; g.strokeRect(0, 0, W, W);
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Ruler in mm: len in mm, one world unit = 1 mm. */
export function rulerTexture(lenMm: number): THREE.Texture {
  const ppm = 12;
  return canvasTex(lenMm * ppm, 14 * ppm, (g, W, H) => {
    g.fillStyle = 'rgba(226,180,87,.08)'; g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(236,230,214,.62)'; g.fillStyle = 'rgba(236,230,214,.72)'; g.lineWidth = 1.6;
    g.font = `500 ${2.6 * ppm}px ${MONO}`; g.textAlign = 'center';
    for (let i = 0; i <= lenMm; i++) {
      const x = (i / lenMm) * W + (i === 0 ? 1 : i === lenMm ? -1 : 0);
      const l = i % 10 === 0 ? 6 : i % 5 === 0 ? 4 : 2.4;
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x, l * ppm); g.stroke();
      if (i % 10 === 0 && i > 0 && i < lenMm) g.fillText(String(i), x, 9.5 * ppm);
    }
    g.textAlign = 'left'; g.font = `500 ${3.4 * ppm}px ${MONO}`; g.fillText('mm', 1.2 * ppm, 10.5 * ppm);
  });
}

/** Brushed metal colour map (streaks along u). */
export function brushed(base: string, streak = 0.12, n = 900): THREE.Texture {
  const t = canvasTex(512, 512, (g, W, H) => {
    g.fillStyle = base; g.fillRect(0, 0, W, H);
    for (let i = 0; i < n; i++) {
      const y = Math.random() * H;
      g.fillStyle = Math.random() > 0.5 ? `rgba(255,255,255,${Math.random() * streak})` : `rgba(40,30,10,${Math.random() * streak * 0.8})`;
      g.fillRect(0, y, W, 1 + Math.random() * 1.5);
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Concentric (lathe-turned) brushing for flat round tops. Square canvas, planar UVs. */
export function turned(base: string, streak = 0.1): THREE.Texture {
  return canvasTex(1024, 1024, (g, W) => {
    g.fillStyle = base; g.fillRect(0, 0, W, W);
    const c = W / 2;
    for (let i = 0; i < 1400; i++) {
      const r = Math.random() * c * 1.42;
      g.strokeStyle = Math.random() > 0.5 ? `rgba(255,255,255,${Math.random() * streak})` : `rgba(0,0,0,${Math.random() * streak})`;
      g.lineWidth = 0.6 + Math.random();
      g.beginPath(); g.arc(c, c, r, 0, Math.PI * 2); g.stroke();
    }
  });
}

/** Knurl pattern for collars (diamond). */
export function knurl(): THREE.Texture {
  const t = canvasTex(256, 256, (g, W) => {
    g.fillStyle = '#d6d8da'; g.fillRect(0, 0, W, W);
    g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 2;
    for (let i = -W; i < 2 * W; i += 16) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i + W, W); g.stroke();
      g.beginPath(); g.moveTo(i, W); g.lineTo(i + W, 0); g.stroke();
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function discTexture(): THREE.Texture {
  return canvasTex(128, 128, (g, W) => {
    const r = g.createRadialGradient(W / 2, W / 2, 0, W / 2, W / 2, W / 2);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.5, 'rgba(255,255,255,.5)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, W, W);
  }, false);
}
