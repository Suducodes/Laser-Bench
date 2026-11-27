// Light: an elliptical beam segment (made visible, as if through a little haze) and the spot it
// paints on the card. Both are additive and take their brightness from the computed output power.
import * as THREE from 'three';

/** A beam segment along +x from x0 to x1, with elliptical half-widths (ry, rz) at each end. */
export class BeamSegment {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  constructor(color: string) {
    const g = new THREE.CylinderGeometry(1, 1, 1, 48, 24, true);
    g.rotateZ(-Math.PI / 2);            // axis along +x
    g.translate(0.5, 0, 0);             // x ∈ [0, 1]
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: {
        uColor: { value: new THREE.Color(color) }, uI: { value: 0 },
        uR0: { value: new THREE.Vector2(1, 1) }, uR1: { value: new THREE.Vector2(1, 1) },
        uX0: { value: 0 }, uX1: { value: 1 }, uFade: { value: new THREE.Vector2(0, 0) },
      },
      vertexShader: /* glsl */`
        uniform vec2 uR0, uR1; uniform float uX0, uX1;
        varying float vT; varying vec3 vN; varying vec3 vV;
        void main() {
          float t = position.x; vT = t;
          vec2 r = mix(uR0, uR1, t);
          vec3 p = vec3(mix(uX0, uX1, t), position.y * r.x, position.z * r.y);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          vN = normalize(normalMatrix * normalize(vec3(0.0, position.y / max(r.x, 1e-4), position.z / max(r.y, 1e-4))));
          vV = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */`
        uniform vec3 uColor; uniform float uI; uniform vec2 uFade;
        varying float vT; varying vec3 vN; varying vec3 vV;
        void main() {
          // brighter through the middle of the beam's silhouette: a cheap stand-in for a Gaussian profile
          float c = abs(dot(normalize(vN), normalize(vV)));
          float core = pow(c, 2.2);
          float fade = smoothstep(0.0, max(uFade.x, 1e-4), vT) * (1.0 - smoothstep(1.0 - max(uFade.y, 1e-4), 1.0, vT));
          float a = uI * core * fade;
          gl_FragColor = vec4(uColor * a, a);
        }`,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10;
  }
  set(x0: number, x1: number, r0: [number, number], r1: [number, number], intensity: number) {
    const u = this.mat.uniforms;
    u.uX0.value = x0; u.uX1.value = x1;
    u.uR0.value.set(Math.max(1e-3, r0[0]), Math.max(1e-3, r0[1]));
    u.uR1.value.set(Math.max(1e-3, r1[0]), Math.max(1e-3, r1[1]));
    u.uI.value = intensity;
    this.mesh.visible = intensity > 1e-4;
  }
}

/** Gaussian elliptical spot on a plane (local x = width, local y = height). */
export function spotMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color('#ff2a1a') }, uI: { value: 0 }, uA: { value: new THREE.Vector2(1, 1) }, uSize: { value: new THREE.Vector2(30, 30) }, uC: { value: new THREE.Vector2(0, 0) } },
    vertexShader: /* glsl */`varying vec2 vP; uniform vec2 uSize, uC; void main() { vP = (uv - 0.5) * uSize - uC; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor; uniform float uI; uniform vec2 uA; varying vec2 vP;
      void main() {
        vec2 q = vP / uA;
        float r2 = dot(q, q);
        float spot = exp(-2.0 * r2);                 // 1/e² radius = uA
        float halo = 0.06 * exp(-0.18 * r2);         // scatter in the card fibres
        float e = uI * (spot + halo);
        // a bright spot saturates toward white, as it does to the eye and to a camera
        vec3 col = uColor * e + vec3(1.0, 0.92, 0.85) * max(0.0, e - 1.0) * 0.35;
        gl_FragColor = vec4(col, clamp(e, 0.0, 1.0));
      }`,
  });
}
