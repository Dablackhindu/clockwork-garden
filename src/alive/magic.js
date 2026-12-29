// Moonflowers: small night-bells of our own that open and glow as Sorrel goes by, with rising pollen; and a soft waking glow for the big kit ones.
import * as THREE from 'three';
import { place } from '../track.js';
import { U, BEND_GLSL, rng, quad, instanced, fx, OUT, damp } from './wind.js';

export function buildMagic({ group, LEVEL, q, plants }) {
  const R = rng(21), spots = [], v = new THREE.Vector3();
  const bed = (id, n, back) => { const s = LEVEL.solids.find(o => o.id === id); if (!s) return; for (let i = 0, tries = 0; i < n && tries < n * 14; tries++) {
    const x = (R() - 0.5) * (s.w - 1.6), z = R() < back ? -1.35 - R() * 1.7 : 1.7 + R() * 1.1; if (LEVEL.decor.some(d => /house|clock|can|moon/.test(d.kind) && Math.abs(d.x - s.x - x) < 1.5 && z < 0)) continue;
    if (!plants.point(id, x, z, v)) continue; spots.push({ x: v.x, y: v.y, z: v.z, h: (z > 0 ? 0.30 + R() * 0.16 : 0.75 + R() * 0.75), r: R(), lx: s.x + x, gy: s.y }); i++; } };
  for (const s of LEVEL.solids) if (/island/.test(s.kind) && !s.move) bed(s.id, Math.round(s.w * (s.x > 198 && s.x < 236 ? 1.15 : s.y > 12 ? 0.55 : 0.34)), 0.72);
  const n = spots.length; if (!n) return { update() {} };
  // geometry: a bowed stalk and six petals that unfold in the shader
  const P = [], N = [], H = [], T = [], I = []; // aT: petal angle, along petal 0..1, across -1..1, kind (0 stalk, 1 petal, 2 heart)
  const vtx = (p, h, t) => { P.push(...p); N.push(0, 1, 0); H.push(h); T.push(...t); return P.length / 3 - 1; };
  for (let i = 0; i <= 6; i++) for (let a = 0; a < 4; a++) { const k = i / 6, b = a * Math.PI / 2, w = 0.022 * (1 - k * 0.5); vtx([Math.cos(b) * w, k * 0.86, Math.sin(b) * w], k * 0.86, [0, k, 0, 0]); if (i) { const o = i * 4 + a, m = i * 4 + (a + 1) % 4; I.push(o - 4, o, m - 4, m - 4, o, m); } }
  for (let j = 0; j < 7; j++) { const a = j * 2 * Math.PI / 7, base = P.length / 3; for (let i = 0; i <= 6; i++) for (let s = -2; s <= 2; s++) vtx([0, 0.86, 0], 0.86, [a, i / 6, s / 2, 1]); for (let i = 0; i < 6; i++) for (let s = 0; s < 4; s++) { const o = base + i * 5 + s; I.push(o, o + 1, o + 5, o + 1, o + 6, o + 5); } }
  const h0 = P.length / 3; for (let i = 0; i <= 4; i++) for (let a = 0; a < 8; a++) vtx([0, 0.86, 0], 0.86, [a * Math.PI / 4, i / 4, 0, 2]); for (let i = 0; i < 4; i++) for (let a = 0; a < 8; a++) { const o = h0 + i * 8 + a, m = h0 + i * 8 + (a + 1) % 8; I.push(o, m, o + 8, m, m + 8, o + 8); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('aH', new THREE.Float32BufferAttribute(H, 1)); g.setAttribute('aT', new THREE.Float32BufferAttribute(T, 4)); g.setIndex(I);
  const open = new Float32Array(n), glow = new Float32Array(n), last = new Float64Array(n).fill(-1e9);
  const geo = instanced(g, n, { aI: [4, (i, o) => { const s = spots[i]; o[0] = s.x; o[1] = s.y; o[2] = s.z; o[3] = s.h; }], aR: [1, (i, o) => { o[0] = spots[i].r; }] });
  const aO = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2); aO.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aO', aO);
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.55, side: THREE.DoubleSide, color: 0xffffff });
  mat.onBeforeCompile = s => {
    s.uniforms.uT = U.uT; s.uniforms.uTrail = U.uTrail;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute float aH,aR; attribute vec4 aT,aI; attribute vec2 aO; varying vec4 vT; varying vec2 vO; varying float vR;\n${BEND_GLSL}
      vec3 petal(float a,float k,float c,float o){ // o 0 = closed bud, 1 = open
        float th=mix(.10,.98,o)*(.40+.72*k)+o*k*k*.42, r=.045+.33*k*sin(th*.92), y=.42*k*cos(th*.92); float w=.185*sin(3.14159*pow(k,.72)*.94+.12)*(1.-.45*(1.-o));
        float cup=c*c*.045*(1.-.5*o); vec3 d=vec3(cos(a),0.,sin(a)), s=vec3(-sin(a),0.,cos(a)); return d*(r-cup)+s*c*w+vec3(0.,y+cup*.6,0.); }`)
      .replace('#include <beginnormal_vertex>', `vT=aT; vO=aO; vR=aR; float oo=aO.x; vec3 objectNormal=vec3(0.,1.,0.), pp=position;
        if(aT.w>1.5){ float r=.05*sin(aT.y*3.0+.1); pp+=vec3(cos(aT.x)*r,.02+aT.y*.10,sin(aT.x)*r); objectNormal=normalize(vec3(cos(aT.x),.5,sin(aT.x))); }
        else if(aT.w>.5){ vec3 a0=petal(aT.x,aT.y,aT.z,oo), a1=petal(aT.x,aT.y+.02,aT.z,oo), a2=petal(aT.x,aT.y,aT.z+.05,oo); pp+=a0; objectNormal=normalize(cross(a2-a0,a1-a0)+1e-6); }
        else objectNormal=normalize(vec3(position.x,0.,position.z)+1e-5);
        { vec3 h=pp-vec3(0.,.86,0.); if(aT.w>.5){ float c=cos(.62*oo+.12), s=sin(.62*oo+.12); h=vec3(h.x,c*h.y-s*h.z,s*h.y+c*h.z); pp=h+vec3(0.,.86,0.); objectNormal=vec3(objectNormal.x,c*objectNormal.y-s*objectNormal.z,s*objectNormal.y+c*objectNormal.z);} }
        float bow=(.10+.16*aR)*pp.y*pp.y; pp.x+=bow*cos(aR*40.); pp.z+=bow*.6+.02;`)
      .replace('#include <begin_vertex>', 'vec3 transformed=pp;')
      .replace('#include <project_vertex>', `vec3 wB=aI.xyz; vec4 aliveW=vec4(wB+pp*aI.w,1.); aliveW.xyz=aliveBend(aliveW.xyz,wB,min(1.,pp.y),.5,aR); vec4 mvPosition=viewMatrix*aliveW; gl_Position=projectionMatrix*mvPosition;`)
      .replace('#include <worldpos_vertex>', 'vec4 worldPosition=aliveW;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vT; varying vec2 vO; varying float vR; uniform float uT;')
      .replace('#include <map_fragment>', `vec3 pet=mix(vec3(.30,.36,.80),vec3(.72,.70,.98),vT.y*.8+.2*vR); diffuseColor.rgb=vT.w<.5?vec3(.07,.13,.05):vT.w<1.5?pet:vec3(.95,.80,.38);`)
      .replace('#include <emissivemap_fragment>', `float vein=smoothstep(.10,.0,abs(vT.z))+.5*smoothstep(.16,.0,abs(fract(vT.y*4.-abs(vT.z)*1.2)-.5)*.5); float br=.9+.1*sin(uT*1.6+vR*30.);
        if(vT.w>1.5) totalEmissiveRadiance+=vec3(1.,.82,.42)*(.25+3.6*vO.y)*br; else if(vT.w>.5) totalEmissiveRadiance+=mix(vec3(.24,.36,1.),vec3(.62,.80,1.),1.-vT.y)*(.07+vO.y*(.30+.55*vein*(1.-vT.y*.5)+1.1*(1.-vT.y)*(1.-vT.y)))*br;`);
  };
  mat.customProgramCacheKey = () => 'aliveMoon';
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.name = 'alive_moonflowers'; group.add(mesh);

  // a halo and six motes of pollen per flower, plus the big kit moonflowers
  const big = LEVEL.decor.filter(d => /^moonflower/.test(d.kind)).map(d => { place(d.x, d.y, d.depth, v); return { x: v.x, y: v.y, z: v.z, h: 2.1 * d.scale, r: R(), lx: d.x, gy: d.y, big: 1 }; });
  const all = [...spots, ...big], m = all.length, per = q === 'low' ? 4 : 8, aG = new THREE.InstancedBufferAttribute(new Float32Array(m * per), 1); aG.setUsage(THREE.DynamicDrawUsage);
  const pg = instanced(quad(), m * per, { aP: [4, (i, o) => { const s = all[Math.floor(i / per)]; o[0] = s.x; o[1] = s.y; o[2] = s.z; o[3] = s.h; }], aQ: [3, (i, o) => { o[0] = i % per === 0 ? 0 : 1; o[1] = R(); o[2] = all[Math.floor(i / per)].big ? 1 : 0; }] }); pg.setAttribute('aG', aG);
  const pm = new THREE.Mesh(pg, fx({}, `
    attribute vec4 aP; attribute vec3 aQ; attribute float aG; varying vec2 vU; varying float vA,vK; uniform float uT;
    void main(){ vec3 w=aP.xyz+vec3(0.,aP.w*.98,0.); float s=aP.w*(1.7+aQ.z*.4); vK=aQ.x; vA=aG*mix(.20,.16,aQ.z);
      if(aQ.x>.5){ float k=fract(uT*(.16+.12*aQ.y)+aQ.y*17.), a=aQ.y*80.+uT*.7; w+=vec3(cos(a)*(.12+.45*k),k*(1.3+aQ.y),sin(a)*(.12+.45*k))*(.6+.4*aP.w); s=.055+.05*aQ.y; vA=aG*smoothstep(0.,.12,k)*(1.-smoothstep(.5,1.,k))*(.6+.4*sin(uT*7.+aQ.y*60.)); }
      vU=uv*2.-1.; vec4 v=viewMatrix*vec4(w,1.); v.z+=aQ.x*.05+.1; v.xy+=position.xy*s; gl_Position=projectionMatrix*v; }`, `
    varying vec2 vU; varying float vA,vK; void main(){ float d=max(0.,1.-length(vU)); vec3 c=mix(vec3(.34,.48,1.)*d*d,vec3(1.,.86,.52)*2.2*smoothstep(0.,.7,d),vK); gl_FragColor=vec4(c*vA,1.);${OUT}}`, { blending: THREE.AdditiveBlending })); pm.frustumCulled = false; pm.renderOrder = 33; group.add(pm);

  const O = new Float32Array(m), G = new Float32Array(m), seen = new Float64Array(m).fill(-1e9); let prev = -1;
  return { spots, open: O, update(dt, t, hero) {
    if (t < prev - 0.001) { seen.fill(-1e9); O.fill(0); G.fill(0); } prev = t;
    const a = damp(dt, 5.5), b = damp(dt, 0.55), c = damp(dt, 7), f = damp(dt, 0.4);
    for (let i = 0; i < m; i++) {
      const s = all[i], dx = Math.abs(s.lx - hero.x), near = dx < 2.6 && Math.abs(hero.y - s.gy) < 3.2; if (near) seen[i] = t; const on = t - seen[i] < 2.2 + s.r * 2.5;
      O[i] += ((on ? 1 : 0.06) - O[i]) * (on ? a : b); G[i] += ((near ? 1 : on ? 0.62 : 0.10) - G[i]) * (near ? c : f);
      if (i < n) { aO.array[i * 2] = O[i]; aO.array[i * 2 + 1] = G[i]; } for (let k = 0; k < per; k++) aG.array[i * per + k] = G[i];
    }
    aO.needsUpdate = aG.needsUpdate = true;
  } };
}
