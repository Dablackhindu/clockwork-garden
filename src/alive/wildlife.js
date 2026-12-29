// Light-moths that gather round Sorrel's scarf, butterflies that lift off, a line of ants with petals.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { place, heading } from '../track.js';
import { ANT_ROADS } from './terrain.js';
import { windAt, ASSET, rng, quad, instanced, canvasTexture, fx, OUT, damp } from './wind.js';
const DYN = THREE.DynamicDrawUsage, UP = new THREE.Vector3(0, 1, 0);
const col = (g, r, gg, b) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([r, gg, b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g.index ? g.toNonIndexed() : g; };

async function mothParts() {
  try {
    const h = await fetch(ASSET('light_moth.glb'), { method: 'HEAD' }); if (!h.ok) throw 0;
    const root = (await new GLTFLoader().loadAsync(ASSET('light_moth.glb'))).scene; root.updateMatrixWorld(true);
    const out = { body: [], L: [], R: [], hinge: {} };
    for (const s of ['L', 'R']) { const w = root.getObjectByName(`wing_${s}`); if (!w) throw new Error('light_moth.glb has no wing nodes'); out.hinge[s] = w.matrixWorld.clone(); const inv = w.matrixWorld.clone().invert(); w.traverse(m => { if (m.isMesh) { m.userData.wing = 1; out[s].push([m.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld)), m.material]); } }); }
    root.traverse(m => { if (m.isMesh && !m.userData.wing) out.body.push([m.geometry.clone().applyMatrix4(m.matrixWorld), m.material]); });
    const bb = new THREE.Box3().setFromObject(root); out.scale = 0.42 / Math.max(0.01, bb.max.x - bb.min.x, bb.max.z - bb.min.z); for (const k of ['body', 'L', 'R']) for (const p of out[k]) for (const mm of [].concat(p[1])) mm.side = THREE.DoubleSide; return out;
  } catch (e) {
    if (e?.message) console.warn(`[alive] ${e.message}`); console.warn('[alive] light_moth.glb missing, using a simple moth');
    const furry = new THREE.MeshStandardMaterial({ color: 0xfff0cf, emissive: 0xffd58a, emissiveIntensity: 1.1, roughness: 0.9 }), wing = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xbfd2ff, emissiveIntensity: 0.55, roughness: 0.6, side: THREE.DoubleSide });
    const mk = s => { const sh = new THREE.Shape(); sh.moveTo(0, 0.08); sh.bezierCurveTo(s * 0.35, 0.42, s * 0.85, 0.44, s * 0.78, 0.14); sh.bezierCurveTo(s * 0.72, -0.02, s * 0.5, -0.02, s * 0.44, -0.04); sh.bezierCurveTo(s * 0.62, -0.16, s * 0.42, -0.52, s * 0.18, -0.4); sh.bezierCurveTo(s * 0.08, -0.32, s * 0.03, -0.12, 0, -0.08); return new THREE.ShapeGeometry(sh, 8).rotateX(-Math.PI / 2).rotateY(Math.PI); };
    return { body: [[new THREE.CapsuleGeometry(0.09, 0.3, 4, 10).rotateX(Math.PI / 2), furry]], L: [[mk(1), wing]], R: [[mk(-1), wing]], hinge: { L: new THREE.Matrix4(), R: new THREE.Matrix4() }, scale: 0.28 };
  }
}

function flight(b, a, c, u, o) { const s = u * u * (3 - 2 * u), l = Math.sin(Math.PI * u); o.set(a.x + (c.x - a.x) * s, a.y + (c.y - a.y) * s + l * (1.5 + b.seed * 1.1), a.z + (c.z - a.z) * s + l * (0.9 * Math.sin(u * 9 + b.f))); o.x += l * 0.6 * Math.sin(u * 13 + b.f); return o; }

export async function buildWildlife({ group, LEVEL, q, plants }) {
  const low = q === 'low', R = rng(77), M = new THREE.Matrix4(), M2 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), P = new THREE.Vector3(), S = new THREE.Vector3(), W = new THREE.Vector3(), ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  const many = (g, m, n, cast) => { const o = new THREE.InstancedMesh(g, m, n); o.instanceMatrix.setUsage(DYN); o.frustumCulled = false; o.castShadow = !!cast; group.add(o); return o; };

  // ---- moths
  const parts = await mothParts(), NM = low ? 18 : 36, FOLLOW = low ? 7 : 13, mb = parts.body.map(p => many(p[0], p[1], NM)), mL = parts.L.map(p => many(p[0], p[1], NM)), mR = parts.R.map(p => many(p[0], p[1], NM));
  const moon = LEVEL.decor.filter(d => /^moonflower/.test(d.kind)), moth = Array.from({ length: NM }, (_, i) => {
    const d = moon[Math.floor(i * moon.length / NM)] || { x: i * 8, y: 1, depth: -2 }, h = place(d.x + (R() - 0.5) * 2.4, d.y + 1.5 + R() * 1.2, d.depth + 0.5 + R() * 0.8, new THREE.Vector3());
    return { home: h, hx: d.x, hy: d.y, p: h.clone(), v: new THREE.Vector3(), a: R() * 6.28, r: 0.45 + R() * 0.75, w: 0.55 + R() * 0.7, k: 1.5 + R() * 1.6, s: 0.8 + R() * 0.45, f: R() * 6.28, on: false, yaw: 0, up: R() };
  });
  const aM = new THREE.InstancedBufferAttribute(new Float32Array(NM * 4), 4).setUsage(DYN), hg = instanced(quad(), NM, {}); hg.setAttribute('aM', aM);
  const halo = new THREE.Mesh(hg, fx({}, `attribute vec4 aM; varying vec2 vU; varying float vA; void main(){ vU=uv*2.-1.; vA=aM.w; vec4 v=viewMatrix*vec4(aM.xyz,1.); v.xy+=position.xy*1.25; gl_Position=projectionMatrix*v; }`,
    `varying vec2 vU; varying float vA; void main(){ float d=max(0.,1.-length(vU)); gl_FragColor=vec4((vec3(1.,.78,.42)*d*d*d*.42+vec3(1.,.95,.8)*smoothstep(.80,1.,d)*.7)*vA,1.);${OUT}}`, { blending: THREE.AdditiveBlending })); halo.frustumCulled = false; halo.renderOrder = 34; group.add(halo);
  const lamp = low ? null : new THREE.PointLight(0xffd9a0, 0, 5.5, 2); if (lamp) { lamp.position.set(0, -500, 0); group.add(lamp); }

  // ---- butterflies
  const wingTex = canvasTexture(256, 256, (g, w) => { // right wing, body on the left edge; pale, coloured per insect
    const path = () => { g.beginPath(); g.moveTo(4, 128); g.bezierCurveTo(40, 40, 150, -6, 236, 22); g.bezierCurveTo(262, 60, 214, 118, 132, 132); g.bezierCurveTo(196, 150, 206, 214, 168, 240); g.bezierCurveTo(120, 262, 52, 212, 4, 140); g.closePath(); };
    path(); const G = g.createRadialGradient(4, 128, 10, 20, 128, 250); G.addColorStop(0, '#6b5a50'); G.addColorStop(0.18, '#fff4e4'); G.addColorStop(0.72, '#f4d9bc'); G.addColorStop(0.9, '#5a4038'); G.addColorStop(1, '#35241f'); g.fillStyle = G; g.fill();
    g.save(); path(); g.clip(); g.strokeStyle = 'rgba(60,38,30,.55)'; for (let i = 0; i < 15; i++) { const a = -0.95 + i * 0.14; g.lineWidth = 2.4 - Math.abs(a); g.beginPath(); g.moveTo(4, 130); g.quadraticCurveTo(110 * Math.cos(a), 130 + 100 * Math.sin(a) - 8, 260 * Math.cos(a), 130 + 230 * Math.sin(a)); g.stroke(); }
    g.fillStyle = 'rgba(255,250,235,.95)'; for (const [x, y, r] of [[214, 38, 7], [222, 58, 5], [208, 78, 5], [176, 214, 7], [158, 226, 5], [186, 196, 5]]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
    g.fillStyle = 'rgba(40,60,110,.8)'; g.beginPath(); g.arc(150, 186, 13, 0, 7); g.fill(); g.fillStyle = 'rgba(255,240,210,.95)'; g.beginPath(); g.arc(147, 182, 5, 0, 7); g.fill(); g.restore();
  });
  const bg = (() => { const pos = [], uv = [], side = [], idx = []; for (const s of [-1, 1]) { const b = pos.length / 3; for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { pos.push(s * x * 0.5, 0, (0.5 - y) * 0.5); uv.push(x, y); side.push(s); } idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
    const c = new THREE.CapsuleGeometry(0.014, 0.2, 3, 6).rotateX(Math.PI / 2), b = pos.length / 3; pos.push(...c.attributes.position.array); for (let i = 0; i < c.attributes.position.count; i++) { uv.push(0.12, 0.5); side.push(0); } for (const i of c.index.array) idx.push(b + i);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aS', new THREE.Float32BufferAttribute(side, 1)); g.setIndex(idx); g.computeVertexNormals(); return g; })();
  const perch = plants.perches.filter(p => p.g < 25).sort((a, b) => a.lx - b.lx), NB = Math.min(low ? 14 : 34, Math.floor(perch.length / 3)), aF = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, NB)), 1).setUsage(DYN); bg.setAttribute('aF', aF);
  const bm = new THREE.MeshStandardMaterial({ map: wingTex, side: THREE.DoubleSide, roughness: 0.6, alphaTest: 0.5, alphaToCoverage: true });
  bm.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aS,aF; varying float vB;').replace('#include <begin_vertex>', 'float fa=aF*abs(aS); vec3 transformed=vec3(position.x*mix(1.,cos(fa),abs(aS)),position.y+abs(position.x)*sin(fa),position.z); vB=1.-abs(aS);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#define ALIVE_TRANS\n#include <common>\nvarying float vB;').replace('#include <map_fragment>', 'if(vB>.5){diffuseColor=vec4(.06,.045,.04,1.);}else{\n#include <map_fragment>\n}').replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directDiffuse+=aliveThrough*diffuseColor.rgb*.36;'); };
  bm.customProgramCacheKey = () => 'aliveBfly';
  const bf = NB ? many(bg, bm, NB, !low) : null, tint = [[1, 0.55, 0.22], [0.42, 0.66, 1], [1, 0.9, 0.55], [0.95, 0.62, 0.8]], C = new THREE.Color();
  const fly = Array.from({ length: NB }, (_, i) => { const c = tint[i % 4]; bf.setColorAt(i, C.setRGB(...c)); const at = Math.floor((i + 0.5) / NB * perch.length); return { at, to: at, t0: -1, T: 1, s: 0.62 + R() * 0.34, f: R() * 6.28, yaw: R() * 6.28, seed: R(), n: 0 }; });
  const from = new THREE.Vector3(), prevP = new THREE.Vector3();

  // ---- ants: out along one edge, home with petals along the other
  const ball = (x, y, z, a, b, c) => new THREE.SphereGeometry(1, 10, 8).scale(a, b, c).translate(x, y, z);
  const antG = (() => { const list = [ball(-0.085, 0.045, 0, 0.055, 0.036, 0.038), ball(0, 0.042, 0, 0.034, 0.024, 0.022), ball(0.062, 0.05, 0, 0.034, 0.028, 0.032)].map(g => col(g, 0.055, 0.022, 0.014)); const leg = [];
    list.forEach(g => leg.push(...new Array(g.attributes.position.count).fill(0)));
    for (let i = 0; i < 6; i++) { const s = i % 2 ? 1 : -1, k = Math.floor(i / 2), g1 = new THREE.CylinderGeometry(0.0035, 0.003, 0.07, 4).rotateX(s * 0.95).translate((k - 1) * 0.022, 0.052, s * 0.045), g2 = new THREE.CylinderGeometry(0.003, 0.0018, 0.06, 4).rotateX(s * -0.42).translate((k - 1) * 0.034, 0.03, s * 0.086); for (const g of [g1, g2]) { const c = col(g, 0.05, 0.02, 0.012); list.push(c); leg.push(...new Array(c.attributes.position.count).fill((k + (s > 0 ? 1 : 0)) % 2 ? 1 : -1)); } }
    for (const s of [-1, 1]) { const c = col(new THREE.CylinderGeometry(0.0022, 0.0022, 0.06, 4).rotateZ(-0.9).rotateY(-s * 0.5).translate(0.112, 0.074, s * 0.024), 0.05, 0.02, 0.012); list.push(c); leg.push(...new Array(c.attributes.position.count).fill(0)); }
    const g = mergeGeometries(list); g.deleteAttribute('uv'); g.setAttribute('aL', new THREE.Float32BufferAttribute(leg, 1)); return g; })();
  const am = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32 }); am.onBeforeCompile = s => { s.uniforms.uT = antT; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aL; uniform float uT;').replace('#include <begin_vertex>', 'float lp=uT*17.+float(gl_InstanceID)*1.7; vec3 transformed=position; transformed.x+=aL*sin(lp)*.020; transformed.y+=max(0.,aL*cos(lp))*.012*step(.5,abs(aL));'); }; am.customProgramCacheKey = () => 'aliveAnt';
  const antT = { value: 0 };
  const lanes = []; for (const [id, x0, x1, z] of ANT_ROADS) { const s = LEVEL.solids.find(o => o.id === id); if (!s) continue; const pts = [], n = 60;
    for (let i = 0; i < n; i++) { const k = i / n, half = k < 0.5, u = half ? k * 2 : 2 - k * 2, x = x0 + (x1 - x0) * u, zz = z + 0.10 * Math.sin(x * 1.1) + (half ? 0.09 : -0.09) * Math.min(1, Math.min(u, 1 - u) * 14); const v = plants.point(id, x, zz, new THREE.Vector3()) || plants.point(id, x, 0.9, new THREE.Vector3()); if (v) pts.push(v); }
    if (pts.length > 20) { let len = 0; const acc = [0]; for (let i = 0; i < pts.length; i++) { len += pts[i].distanceTo(pts[(i + 1) % pts.length]); acc.push(len); } lanes.push({ pts, acc, len, x: s.x }); } }
  const NA = low ? 26 : 46, ants = many(antG, am, NA, !low), pg = new THREE.PlaneGeometry(0.13, 0.17, 3, 3); for (let i = 0, a = pg.attributes.position; i < a.count; i++) { const k = a.getY(i) / 0.17 + 0.5; a.setX(i, a.getX(i) * (0.25 + 1.0 * Math.sin(Math.min(1, k * 0.8 + 0.12) * Math.PI))); a.setZ(i, a.getX(i) ** 2 * 5 + k * k * 0.02); } pg.rotateX(-0.5);
  const pm = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.6 }), petals = many(pg, pm, NA, !low); for (let i = 0; i < NA; i++) petals.setColorAt(i, C.setRGB(...[[0.9, 0.25, 0.45], [0.95, 0.72, 0.15], [0.35, 0.55, 0.12]][i % 3]));

  let prev = -1; const tail = new THREE.Vector3(), mid = new THREE.Vector3(), H = {};
  return { moth, fly, lanes, setMorning() {}, update(dt, t, hero) {
    if (t < prev - 0.001) { for (const m of moth) { m.on = false; m.p.copy(m.home); } for (const b of fly) { b.t0 = -1; } } prev = t; antT.value = t;
    // moths
    place(hero.x - (hero.facing || 1) * 0.85, hero.y + 1.15, 0.1, tail); let following = 0; for (const m of moth) if (m.on) following++;
    mid.set(0, 0, 0); let nMid = 0; const step = Math.min(dt, 0.1);
    for (let i = 0; i < NM; i++) {
      const m = moth[i], far = m.p.distanceTo(tail);
      if (!m.on && following < FOLLOW && Math.abs(m.hx - hero.x) < 5 && Math.abs(m.hy - hero.y) < 4) { m.on = true; following++; } else if (m.on && far > 26) { m.on = false; m.p.copy(m.home); }
      const w = m.w * (m.on ? 1.25 : 0.6), r = m.r * (m.on ? 1 : 0.9), a = t * w + m.a;
      P.set(Math.cos(a) * r + 0.22 * Math.sin(t * 2.3 * m.w + m.f), Math.sin(t * 1.3 * m.w + m.f) * 0.34 + m.up * 0.7 + 0.07 * Math.sin(t * 5.1 + m.f), Math.sin(a) * r * 0.8 - 0.25);
      if (m.on) P.add(tail); else P.add(m.home); windAt(P.x, P.z, t, W); P.x += W.y * 0.3;
      from.copy(m.p); m.p.lerp(P, damp(step, m.on ? m.k : 0.9)); if (step > 0) { W.copy(m.p).sub(from).divideScalar(step); m.v.lerp(W, damp(step, 6)); }
      const sp = Math.hypot(m.v.x, m.v.z); if (sp > 0.05) { const y = Math.atan2(m.v.x, m.v.z); m.yaw += Math.atan2(Math.sin(y - m.yaw), Math.cos(y - m.yaw)) * damp(step, 5); }
      E.set(-Math.min(0.7, 0.35 + m.v.y * 0.12), m.yaw, 0); Q.setFromEuler(E); S.setScalar(m.s * parts.scale); M.compose(m.p, Q, S);
      const flap = 0.35 + 0.85 * Math.sin(t * (15 + m.w * 5) + m.f * 9);
      for (const o of mb) o.setMatrixAt(i, M);
      M2.makeRotationZ(flap).premultiply(parts.hinge.L).premultiply(M); for (const o of mL) o.setMatrixAt(i, M2);
      M2.makeRotationZ(-flap).premultiply(parts.hinge.R).premultiply(M); for (const o of mR) o.setMatrixAt(i, M2);
      aM.array[i * 4] = m.p.x; aM.array[i * 4 + 1] = m.p.y; aM.array[i * 4 + 2] = m.p.z; aM.array[i * 4 + 3] = (0.8 + 0.2 * Math.sin(t * 2 + m.f)) * (m.on ? 1 : 0.6);
      if (m.on && far < 4) { mid.add(m.p); nMid++; }
    }
    for (const o of mb) o.instanceMatrix.needsUpdate = true; for (const o of mL) o.instanceMatrix.needsUpdate = true; for (const o of mR) o.instanceMatrix.needsUpdate = true; aM.needsUpdate = true;
    if (lamp) { if (nMid) { mid.divideScalar(nMid); if (lamp.position.y < -400) lamp.position.copy(mid); else lamp.position.lerp(mid, damp(step, 4)); } lamp.intensity += ((nMid ? 1.2 + nMid * 0.16 : 0) - lamp.intensity) * damp(step, 2); }

    // butterflies
    for (let i = 0; i < NB; i++) {
      const b = fly[i], a = perch[b.at]; let open;
      if (b.t0 < 0) {
        P.set(a.x, a.y + 0.03, a.z); windAt(a.x, a.z, t, W); P.x += W.x * 0.12; open = 0.75 + 0.62 * Math.sin(t * (0.9 + b.seed * 0.6) + b.f); E.set(0.1, b.yaw, W.y * 0.15);
        const near = Math.abs(a.lx - hero.x) < 2.3 + b.seed * 1.2 && Math.abs(a.g - hero.y) < 3; 
        if (near && dt > 0) { const step = 7 + Math.floor(((b.seed * 97 + b.n * 31) % 1) * 9), dir = b.at + step * 2 < perch.length ? 1 : -1; let k = b.at, hop = 0; while (hop < step && perch[k + dir] && Math.abs(perch[k + dir].lx - a.lx) < 15) { k += dir; hop++; } while (perch[k] && Math.abs(perch[k].lx - hero.x) < 4.5 && perch[k + dir]) k += dir; b.to = k; b.t0 = t; b.n++; b.T = 3.4 + Math.min(5, Math.abs(perch[k].lx - a.lx) * 0.28) + b.seed; }
      } else {
        const c = perch[b.to];
        const u = Math.min(1, (t - b.t0) / b.T); flight(b, a, c, u, P); const l = Math.sin(Math.PI * u); P.y += l * (0.17 * Math.sin(t * 8.5 + b.f) + 0.10 * Math.sin(t * 5.2 + b.f * 3)); flight(b, a, c, Math.min(1, u + 0.02), prevP); if (u < 0.97) b.yaw = Math.atan2(prevP.x - P.x, prevP.z - P.z);
        open = 0.25 + 1.05 * Math.sin(t * (24 + b.seed * 5) + b.f); E.set(-0.35 * l, b.yaw, 0.25 * Math.sin(t * 3 + b.f) * l); if (u >= 1) { b.t0 = -1; b.at = b.to; }
      }
      aF.array[i] = open; M.compose(P, Q.setFromEuler(E), S.setScalar(b.s)); bf.setMatrixAt(i, M);
    }
    if (bf) { bf.instanceMatrix.needsUpdate = true; aF.needsUpdate = true; }

    // ants (one nest is drawn at a time: the nearest)
    let L = null, best = 34; for (const l of lanes) { const d = Math.abs(l.x - hero.x); if (d < best) { best = d; L = l; } }
    ants.visible = petals.visible = !!L; if (!L) return;
    for (let i = 0; i < NA; i++) {
      const gap = ((i * 0.6180339) % 1) * 0.45, d = ((t * 0.62 + 0.10 * Math.sin(t * 1.3 + i * 2.1) + (i + gap) * L.len / NA) % L.len + L.len) % L.len, n = L.pts.length; let j = Math.min(n - 1, Math.floor(d / L.len * n)); while (j > 0 && L.acc[j] > d) j--; while (j < n - 1 && L.acc[j + 1] < d) j++;
      const A = L.pts[j], B = L.pts[(j + 1) % n], k = (d - L.acc[j]) / Math.max(1e-5, L.acc[j + 1] - L.acc[j]); P.lerpVectors(A, B, Math.min(1, Math.max(0, k))); P.y += 0.012; const y = Math.atan2(-(B.z - A.z), B.x - A.x) + 0.12 * Math.sin(t * 3 + i * 5);
      E.set(0, y, Math.atan2(B.y - A.y, Math.hypot(B.x - A.x, B.z - A.z))); M.compose(P, Q.setFromEuler(E), S.setScalar(0.95 + 0.25 * ((i * 0.37) % 1))); ants.setMatrixAt(i, M);
      if (d > L.len * 0.5 && i % 5 < 3) { P.y += 0.125 + 0.006 * Math.sin(t * 9 + i); P.x += Math.cos(y) * 0.05; P.z -= Math.sin(y) * 0.05; E.set(0.35 * Math.sin(t * 6 + i) * 0.25 - 0.6, y + 1.2, 0.2); M.compose(P, Q.setFromEuler(E), S.setScalar(1 + 0.5 * ((i * 0.77) % 1))); petals.setMatrixAt(i, M); } else petals.setMatrixAt(i, ZERO);
    }
    ants.instanceMatrix.needsUpdate = petals.instanceMatrix.needsUpdate = true;
  } };
}
