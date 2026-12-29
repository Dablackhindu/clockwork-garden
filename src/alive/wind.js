// The one wind. Grass, flowers, leaves, seeds, moths and mist all read it, in GLSL or in JS, with the same numbers.
import * as THREE from 'three';
import { place } from '../track.js';

export const TRAIL = 6;
// Shared by reference: every alive material holds these same objects.
export const U = {
  uT: { value: 0 }, uMorning: { value: 0 },
  uTrail: { value: Array.from({ length: TRAIL }, () => new THREE.Vector4(0, -999, 0, 0)) }, // where Sorrel just was: xyz, strength
  uFocus: { value: new THREE.Vector3() },                    // centre of the drifting-air volume
  uSun: { value: new THREE.Vector3(-0.40, 0.16, -0.90).normalize() }, // towards the sun, as drawn in the sky
  uSunCol: { value: new THREE.Color(1, 0.62, 0.34) }, uSkyCol: { value: new THREE.Color(0.4, 0.45, 0.7) }, uHaze: { value: new THREE.Color(1, 0.7, 0.5) },
  uMap: { value: null }, uVol: { value: null },
};

const DX = 0.932, DZ = 0.362;
export const WIND_GLSL = /* glsl */`
uniform float uT;
// xz = push (0..about 1), y = gust 0..1. Fronts travel left to right at about 7 units a second.
vec3 aliveWind(vec3 p){
  float a=dot(p.xz,vec2(${DX},${DZ})), b=dot(p.xz,vec2(-${DZ},${DX}));
  float ph=a*.155-uT*1.15, g=.5+.5*sin(ph+1.2*sin(b*.13+uT*.17));
  g=g*g*g*(.55+.45*sin(ph*.23+uT*.11+2.));
  float s=.14+.86*g, e=sin(a*.9-uT*2.3+b*.5)*.22*(.4+g);
  return vec3(${DX}*s-${DZ}*e, g, ${DZ}*s+${DX}*e);
}`;
export function windAt(x, z, t, out) {
  const a = x * DX + z * DZ, b = -x * DZ + z * DX, ph = a * 0.155 - t * 1.15;
  let g = 0.5 + 0.5 * Math.sin(ph + 1.2 * Math.sin(b * 0.13 + t * 0.17)); g = g * g * g * (0.55 + 0.45 * Math.sin(ph * 0.23 + t * 0.11 + 2));
  const s = 0.14 + 0.86 * g, e = Math.sin(a * 0.9 - t * 2.3 + b * 0.5) * 0.22 * (0.4 + g);
  out.x = DX * s - DZ * e; out.y = g; out.z = DZ * s + DX * e; return out;
}

// Bends a world point of a plant. base = its root, k = 0 at the root to 1 at the tip.
export const BEND_GLSL = /* glsl */`
${WIND_GLSL}
uniform vec4 uTrail[${TRAIL}];
vec3 aliveBend(vec3 wp, vec3 base, float k, float flex, float seed){
  vec3 w=aliveWind(base);
  vec2 d=w.xz*.92*flex+vec2(sin(uT*(4.3+seed*3.)+seed*40.+wp.x*1.7),cos(uT*(3.7+seed*2.)+seed*23.+wp.z*1.9))*.085*(.4+w.y)*flex;
  for(int i=0;i<${TRAIL};i++){
    vec2 r=base.xz-uTrail[i].xz; float l=length(r);
    d+=r/max(l,.12)*smoothstep(1.25,.1,l)*smoothstep(1.4,.15,abs(base.y-uTrail[i].y))*uTrail[i].w*1.25;
  }
  float L=length(d); d*=min(1.,1.5/max(L,1e-3)); L=min(L,1.5);
  float h=max(wp.y-base.y,0.);
  wp.xz+=d*h*k; wp.y-=h*k*(1.-1./sqrt(1.+L*L*k))*1.15;
  return wp;
}`;

// Sorrel's recent path, sampled on a fixed beat so it looks the same at any frame rate.
const BEAT = 0.16, p = new THREE.Vector3();
let last = -1e9, head = 0; const born = new Float64Array(TRAIL).fill(-1e9);
export function updateWind(t, hero) {
  U.uT.value = t; if (!hero) return;
  if (t < last - 0.001) { last = -1e9; born.fill(-1e9); }
  place(hero.x, hero.y, 0, p); const tr = U.uTrail.value;
  if (t - last >= BEAT) { last = last < 0 ? t : last + BEAT * Math.floor((t - last) / BEAT); head = (head + 1) % TRAIL; }
  tr[head].set(p.x, p.y, p.z, 1); born[head] = t;
  for (let i = 0; i < TRAIL; i++) if (i !== head) { const a = (t - born[i]) / (BEAT * (TRAIL - 1)); tr[i].w = a >= 1 ? 0 : (1 - a) * (1 - a) * (0.75 + 0.25 * Math.cos(a * 9)); }
}

export const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
export const damp = (dt, rate) => 1 - Math.exp(-dt * rate);
export const ASSET = n => new URL(`../../assets/world/${n}`, import.meta.url).href;

// --- small helpers shared by the drifting things ---
export const quad = (w = 1, h = 1) => new THREE.PlaneGeometry(w, h);
export function instanced(geo, n, attrs) { // attrs: { name: [itemSize, fn(i, out)] }
  const g = new THREE.InstancedBufferGeometry(); g.index = geo.index; for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]); g.instanceCount = n;
  for (const k in attrs) { const [size, f] = attrs[k], a = new Float32Array(n * size), o = []; for (let i = 0; i < n; i++) { f(i, o); for (let j = 0; j < size; j++) a[i * size + j] = o[j]; } g.setAttribute(k, new THREE.InstancedBufferAttribute(a, size)); }
  return g;
}
export const NOISE2 = /* glsl */`uniform sampler2D uMap;`;
export const FOG_V = '#include <fog_pars_vertex>', FOG_F = '#include <fog_pars_fragment>';
export function canvasTexture(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
export function fx(uniforms, vertexShader, fragmentShader, extra = {}) { // see-through layer: never writes depth, respects tone mapping when drawn straight to screen
  return new THREE.ShaderMaterial({ uniforms: { uT: U.uT, uMorning: U.uMorning, uFocus: U.uFocus, uSun: U.uSun, uSunCol: U.uSunCol, uSkyCol: U.uSkyCol, uHaze: U.uHaze, uMap: U.uMap, ...uniforms }, vertexShader, fragmentShader, transparent: true, depthWrite: false, side: THREE.DoubleSide, ...extra });
}
export const OUT = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
