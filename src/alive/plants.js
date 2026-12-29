// Dense instanced lawn, grass, ferns and flowers on every island. One wind, one light-through-leaf model, chunked along x for culling.
import * as THREE from 'three';
import { place, heading } from '../track.js';
import { U, BEND_GLSL, rng, ASSET } from './wind.js';
import { NOMINAL, ANT_ROADS } from './terrain.js';

const tex = (n, srgb, A) => { const t = new THREE.TextureLoader().load(ASSET(n), undefined, undefined, () => console.warn(`[alive] ${n} missing`)); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = A; return t; };

// Adds wind, bending, root shade and light coming through the leaf to a standard material.
export function windy(mat, { flex = 1, trans = 0.9, tint = [1.05, 1.2, 0.45], lawn = false, ao = 0.45 } = {}) {
  const f = x => x.toFixed(3);
  const verts = s => s
    .replace('#include <common>', `#include <common>\nattribute float aH;\nvarying float vK,vGust; varying vec3 vRoot;\n${BEND_GLSL}`)
    .replace('#include <project_vertex>', `
      vec4 aliveW=modelMatrix*instanceMatrix*vec4(transformed,1.); vec3 aliveB=(modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).xyz;
      float aliveS=fract(aliveB.x*7.13+aliveB.z*3.71); vK=aH; vRoot=aliveB; vGust=aliveWind(aliveB).y;
      aliveW.xyz=aliveBend(aliveW.xyz,aliveB,aH,${f(flex)},aliveS);
      vec4 mvPosition=viewMatrix*aliveW; gl_Position=projectionMatrix*mvPosition;`)
    .replace('#include <worldpos_vertex>', 'vec4 worldPosition=aliveW;');
  mat.onBeforeCompile = s => {
    s.uniforms.uT = U.uT; s.uniforms.uTrail = U.uTrail; s.vertexShader = verts(s.vertexShader);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#define ALIVE_TRANS\n#include <common>\nvarying float vK,vGust; varying vec3 vRoot;`)
      .replace('#include <map_fragment>', lawn ? `
        float pa=.5+.5*sin(vRoot.x*.55+1.7*sin(vRoot.z*.7+vRoot.x*.21)), pb=fract(vRoot.x*3.7+vRoot.z*9.1);
        vec3 tipc=mix(mix(vec3(.11,.25,.030),vec3(.27,.36,.05),pa),vec3(.42,.36,.11),pb*pb*pb*.6);
        diffuseColor.rgb*=mix(vec3(.022,.045,.012),tipc*(1.+vGust*vK*.75),smoothstep(0.,.95,vK));` : `#include <map_fragment>
        #ifdef USE_MAP
        diffuseColor.a*=1.+max(0.,.5*log2(max(dot(dFdx(vMapUv*2048.),dFdx(vMapUv*2048.)),1.)))*.22; // keeps thin leaves from vanishing far away
        #endif
        diffuseColor.rgb*=mix(${f(ao)},1.,smoothstep(0.,.22,vK))*(1.+vGust*vK*.25);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\nnormal=normalize(mix(normal,normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz),${lawn ? '.62' : '.22'}));`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\nreflectedLight.directDiffuse+=aliveThrough*diffuseColor.rgb*vec3(${tint.map(f)})*${f(trans)}*.318*smoothstep(0.,.6,vK);`);
  };
  mat.customProgramCacheKey = () => `alive${flex}${trans}${tint}${lawn}${ao}`;
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide, map: mat.map, alphaTest: mat.map ? 0.4 : 0 });
  depth.onBeforeCompile = s => { s.uniforms.uT = U.uT; s.uniforms.uTrail = U.uTrail; s.vertexShader = verts(s.vertexShader); };
  depth.customProgramCacheKey = () => `aliveD${flex}`; mat.userData.depth = depth;
  return mat;
}
const withHeight = g => { g.computeBoundingBox(); const P = g.attributes.position, y1 = g.boundingBox.max.y, a = new Float32Array(P.count); for (let i = 0; i < P.count; i++) a[i] = Math.min(1, Math.max(0, P.getY(i) / y1)); g.setAttribute('aH', new THREE.BufferAttribute(a, 1)); g.userData.h = y1; return g; };

function lawnClump(seed, blades, seg) {
  const r = rng(seed), P = [], N = [], H = [], I = [];
  for (let b = 0; b < blades; b++) {
    const a = r() * 6.283, d = Math.sqrt(r()) * 0.72, x = Math.cos(a) * d, z = Math.sin(a) * d, yaw = r() * 6.283, h = 0.55 + r() * 0.45, w = 0.021 + r() * 0.014, lean = 0.1 + r() * 0.5, la = r() * 6.283, cx = Math.cos(yaw), sz = Math.sin(yaw), base = P.length / 3;
    for (let i = 0; i <= seg; i++) {
      const k = i / seg, ww = w * (1 - k * k) * (i === seg ? 0 : 1), ox = Math.cos(la) * lean * k * k * h, oz = Math.sin(la) * lean * k * k * h, y = h * k * (1 - lean * k * 0.25);
      for (const s of i === seg ? [0] : [-1, 1]) { P.push(x + ox + cx * ww * s, y, z + oz + sz * ww * s); N.push(-sz + cx * s * 0.5, 0.35, cx + sz * s * 0.5); H.push(k * h); }
      if (i < seg - 1) { const o = base + i * 2; I.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); } else if (i === seg - 1) { const o = base + i * 2; I.push(o, o + 1, o + 2); }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('aH', new THREE.Float32BufferAttribute(H, 1)); g.setIndex(I); g.normalizeNormals(); g.userData.h = 1; return g;
}

// species: tex, meshes, h = wanted height range (units), n = plants per square unit, where = 'back' | 'front' | 'both', clump = how patchy
const SPECIES = [
  { t: 'grass_medium_01', m: ['tall_a', 'tall_b', 'tall_c'], h: [1.5, 3.0], n: 1.25, at: 'back', flex: 1.1, clump: 0.42, cast: 1 },
  { t: 'grass_medium_01', m: ['tiny_a', 'tiny_c', 'tiny_d', 'tiny_e'], h: [0.4, 0.95], n: 2.0, at: 'both', flex: 1.1, clump: 0.1 },
  { t: 'grass_medium_01', m: ['mid_b'], h: [0.9, 1.6], n: 0.35, at: 'back', flex: 0.9, clump: 0.35, cast: 1 },
  { t: 'grass_bermuda_01', m: ['medium_c', 'medium_e', 'medium_f', 'seedling_a'], h: [0.35, 0.9], n: 1.8, at: 'both', flex: 1, clump: 0.2 },
  { t: 'fern_02', m: ['a', 'b', 'c', 'd'], h: [1.3, 2.7], n: 0.17, at: 'back', flex: 0.55, clump: 0.45, cast: 1, cave: 2.4 },
  { t: 'celandine_01', m: ['a', 'b', 'e'], h: [0.55, 1.1], n: 0.45, at: 'both', flex: 0.55, clump: 0.5, cast: 1, perch: 1 },
  { t: 'celandine_01', m: ['c', 'd'], h: [0.8, 1.35], n: 0.22, at: 'back', flex: 0.55, clump: 0.5, cast: 1, perch: 1 },
  { t: 'flower_gazania', m: ['a', 'c', 'd', 'e', 'f'], h: [1.1, 2.1], n: 0.13, at: 'back', flex: 0.5, clump: 0.55, cast: 1, perch: 1 },
  { t: 'periwinkle_plant', m: ['01', '03', '05', '06'], h: [1.2, 2.5], n: 0.24, at: 'back', flex: 0.6, clump: 0.5, cast: 1, perch: 1 },
  { t: 'dandelion_01', m: ['a', 'b'], h: [1.0, 1.7], n: 0.09, at: 'back', flex: 0.6, clump: 0.45, cast: 1, perch: 1 },
  { t: 'dandelion_01', m: ['c', 'e'], h: [0.3, 0.6], n: 0.07, at: 'both', flex: 0.5, clump: 0.4 },
  { t: 'shrub_sorrel_01', m: ['a', 'b', 'c', 'd'], h: [0.25, 0.55], n: 0.9, at: 'both', flex: 0.4, clump: 0.45 },
];
const KEEP = { pot_house_a: 1.7, pot_house_b: 1.8, moonflower: 0.45, morning_clock: 2.6, can_giant: 3.4, sprinkler_base: 0.9, root_arch: 0 };
const CHUNK = 26;

export function buildPlants(parent, LEVEL, q, terrain, kit) {
  const A = q === 'low' ? 2 : 8, dens = q === 'low' ? 0.5 : 1, mats = {}, geos = {}, perches = [];
  for (const s of SPECIES) {
    const key = s.t + s.flex; if (!mats[key]) mats[key] = windy(new THREE.MeshStandardMaterial({ map: tex(`alive_${s.t}.webp`, true, A), normalMap: q === 'low' ? null : tex(`alive_${s.t}_n.webp`, false, 4), roughness: 0.62, metalness: 0, side: THREE.DoubleSide, alphaTest: 0.42, alphaToCoverage: true, envMapIntensity: 0.6 }), { flex: s.flex });
    s.mat = mats[key]; s.geo = s.m.map(n => geos[`${s.t}#${n}`] ||= kit?.[`${s.t}#${n}`] ? withHeight(kit[`${s.t}#${n}`]) : null).filter(Boolean);
  }
  const lawnGeo = [1, 2, 3].map(i => lawnClump(i * 77, q === 'low' ? 14 : 30, q === 'low' ? 2 : 3)), lawnMat = windy(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.58, side: THREE.DoubleSide, envMapIntensity: 0.5 }), { flex: 0.9, lawn: true, trans: 1.5, tint: [1.15, 1.25, 0.5] });

  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), Sc = new THREE.Vector3(), col = new THREE.Color();
  const buckets = new Map(), put = (bin, geo, mat, cast, m, c) => { const k = `${bin}|${geo.uuid}|${mat.uuid}`; let b = buckets.get(k); if (!b) buckets.set(k, b = { bin, geo, mat, cast, m: [], c: [] }); b.m.push(...m.elements); b.c.push(c.r, c.g, c.b); };
  const beds = [...LEVEL.solids.filter(s => NOMINAL[s.kind]).map(s => ({ ...s, depth: 0, rotY: 0, scale: s.w / NOMINAL[s.kind] })), ...LEVEL.decor.filter(d => NOMINAL[d.kind]).map(d => ({ ...d, far: true }))];
  const patch = (x, z, k) => 0.5 + 0.5 * Math.sin(x * 0.61 + k * 2.1 + 1.6 * Math.sin(z * 0.9 + k)) * Math.cos(z * 0.77 - x * 0.23 + k * 1.3);
  const homes = [], dirOf = new THREE.Vector3(), local = new THREE.Vector3(), ground = [];
  beds.forEach((s, si) => {
    const w = NOMINAL[s.kind], r = rng(1000 + si * 97), cave = s.x > 198 && s.x < 236 && !s.far, yaw = heading(s.x) + s.rotY, base = place(s.x, s.y, s.depth, new THREE.Vector3()), T = new THREE.Matrix4().compose(base, Q.setFromEuler(E.set(0, yaw, 0)), Sc.setScalar(s.scale)), inv = T.clone().invert();
    let bin = Math.floor(s.x / CHUNK), T0 = T;
    if (s.move) { const g = new THREE.Group(); g.position.copy(base); parent.add(g); homes.push({ s, g, base: base.clone() }); bin = `m${si}`; T0 = new THREE.Matrix4().compose(P.set(0, 0, 0), Q, Sc); homes.at(-1).bin = bin; }
    const block = LEVEL.decor.filter(d => !NOMINAL[d.kind] && Math.abs(d.x - s.x) < w).map(d => { place(d.x, d.y, d.depth, local).applyMatrix4(inv); const k = Object.keys(KEEP).find(n => d.kind.startsWith(n)); return { x: local.x, z: local.z, y: d.y, r: (k ? KEEP[k] : 0.8) * d.scale / s.scale }; }).filter(b => b.r && Math.abs(b.y - s.y) < 2);
    const crates = LEVEL.solids.filter(o => o !== s && Math.abs(o.x - s.x) < (w + o.w) / 2 && o.y > s.y && o.y < s.y + 2.2 && /crate|pot/.test(o.kind) && !s.far).map(o => ({ x: o.x - s.x, w: o.w / 2 }));
    const road = s.far ? null : ANT_ROADS.find(a => a[0] === s.id);
    const free = (x, z, pad) => { if (road && x > road[1] - 0.2 && x < road[2] + 0.2 && Math.abs(z - road[3] - 0.10 * Math.sin(x * 1.1)) < 0.24 + pad * 0.5) return false; for (const b of block) if (Math.hypot(b.x - x, b.z - z) < b.r + pad) return false; for (const c of crates) if (Math.abs(x - c.x) < c.w + pad * 0.6 && Math.abs(z) < 1.25 + pad * 0.3) return false; return true; };
    const area = w * 9;
    const add = (x, z, y, geo, mat, cast, h, tilt) => {
      const k = h / geo.userData.h; E.set((r() - 0.5) * tilt, r() * 6.283, (r() - 0.5) * tilt); Q.setFromEuler(E); M.compose(P.set(x, y - 0.015, z), Q, Sc.setScalar(k / s.scale)); M.premultiply(T0);
      const b = cave ? 0.75 : 1, v = 0.82 + r() * 0.36; col.setRGB(v * (0.94 + r() * 0.14) * b, v * b, v * (0.9 + r() * 0.12) * (cave ? 0.95 : b)); put(bin, geo, mat, cast, M, col);
    };
    // lawn
    const nl = Math.round(area * (cave ? 3.2 : 11) * dens * (s.far ? 0.5 : 1));
    for (let i = 0; i < nl; i++) {
      const x = (r() - 0.5) * w, z = (r() - 0.5) * 9, a = Math.abs(z), u = r(); if (!free(x, z, 0.05)) continue;
      const worn = a < 0.75 && patch(x * 1.7, z, 9) > 0.62; if (worn && u > 0.5) continue; if (cave && patch(x, z, 4) < 0.45) continue;
      const y = terrain(s.kind, x, z); if (y === null) continue;
      const h = (a < 1.1 ? 0.19 + r() * 0.09 : 0.25 + Math.min(1, (a - 1.1) / 2) * (z < 0 ? 0.32 : 0.16) + r() * 0.1) * (0.75 + 0.5 * patch(x, z, 5)); if (h > 0) add(x, z, y, lawnGeo[i % 3], lawnMat, false, h, 0.12);
    }
    SPECIES.forEach((sp, pi) => {
      if (!sp.geo.length) return; const n = area * sp.n * (sp.at === 'both' ? 0.72 : 0.31) * dens * (cave ? sp.cave || (sp.at === 'both' ? 0.3 : 0.12) : 1) * 1.7;
      for (let i = 0; i < n; i++) {
        const back = sp.at === 'back' || r() < 0.55, x = (r() - 0.5) * (w - 0.6), z = back ? -(1.45 + Math.pow(r(), 0.8) * 2.9) : 1.45 + r() * 2.6, gx = r(); if (patch(x, z, pi * 3.7 + si) < sp.clump) continue;
        const y = terrain(s.kind, x, z); if (y === null) continue;
        const depthK = back ? Math.min(1, (-z - 1.2) / 1.9) : 1, cap = back ? 9 : (z - 0.4) * (cave ? 0.13 : 0.22);      // in front of Sorrel: never tall enough to hide the feet
        let h = (sp.h[0] + gx * (sp.h[1] - sp.h[0])) * (back ? 0.5 + 0.5 * depthK : 1) * (s.far ? 1.15 : 1); if (h > cap) h = cap * (0.7 + 0.3 * gx); if (h < 0.12 || !free(x, z, 0.12 + h * 0.16)) continue;
        const geo = sp.geo[Math.floor(r() * sp.geo.length)]; add(x, z, y, geo, sp.mat, sp.cast && h > 0.8, h, 0.16);
        if (sp.perch && back && h > 0.7 && !s.move && !s.far) { P.set(x, y + h * 0.93, z).applyMatrix4(T); perches.push({ x: P.x, y: P.y, z: P.z, lx: s.x + x, g: s.y }); }
      }
    });
    ground.push({ s, inv, T });
  });
  let tris = 0, count = 0; const meshes = [];
  for (const b of buckets.values()) {
    const n = b.m.length / 16, im = new THREE.InstancedMesh(b.geo, b.mat, n); im.instanceMatrix.array.set(b.m); im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(b.c), 3); im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere(); im.boundingSphere.radius += 1.5; im.receiveShadow = true; im.castShadow = !!b.cast && q !== 'low'; im.customDepthMaterial = b.mat.userData.depth; im.name = 'alive_plants'; im.matrixAutoUpdate = false;
    const home = homes.find(h => h.bin === b.bin); (home ? home.g : parent).add(im); meshes.push(im); tris += n * b.geo.index.count / 3; count += n;
  }
  const o = new THREE.Vector3();
  return {
    perches, meshes, tris, count, lawnMat,
    // ground point on an island: (solid id, local x, local z) -> world
    point(id, x, z, out) { const g = ground.find(g => g.s.id === id); if (!g) return null; const y = terrain(g.s.kind, x, z); if (y === null) return null; return out.set(x, y, z).applyMatrix4(g.T); },
    update(t) { for (const h of homes) { const m = h.s.move; if (!m.axis) continue; const d = m.amp * Math.sin(2 * Math.PI * t / m.period); place(h.s.x + (m.axis === 'x' ? d : 0), h.s.y + (m.axis === 'y' ? d : 0), 0, o); h.g.position.copy(o); } },
  };
}
