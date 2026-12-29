// The set: islands, houses, bridges, the cave, distant gardens, and the light on them.
// Kit pieces come from assets/world (built by tools/kit_*.py). Occlusion is baked into each piece; the sun and its shadow are live.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { place, heading } from './track.js';
import { asset } from './quality.js';

const TAU = Math.PI * 2, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, k) => a + (b - a) * k;
const ss = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
const ARM_HALF = 0.15;                                   // the arm is the same above and below, so it turns about its middle
const rng = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const SIZE = { island_s: [8, 6, 9], island_m: [16, 8, 9], island_l: [28, 10, 9], pot_step: [2.4, 1.8, 2.4], crate_step: [3, 1.4, 1.7], root_beam: [6, .6, 1.2], ladder_bridge: [10, .3, 2], sprinkler_arm: [7, .3, 1.1] };
const url = n => asset(`${n}.glb`);
const FAR = ['island_l', 'island_m', 'island_s', 'pot_house_a', 'pot_house_b', 'can_giant', 'root_arch', 'pot_step', 'crate_step', 'root_beam']; // the light world has simpler copies of these for the horizon

// Fine tiling grain on the big ground pieces, faded out with distance, so 4K maps stay crisp right at Sorrel's feet.
const DETAIL = { value: null };
function grain(m) {
  m.onBeforeCompile = sh => {
    sh.uniforms.uGrain = DETAIL;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGp,vGn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGp=position;vGn=normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vGp,vGn; uniform sampler2D uGrain; float gH,gF;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
{ vec3 w=pow(abs(normalize(vGn)),vec3(5.)); w/=w.x+w.y+w.z; float g=smoothstep(.0,.10,diffuseColor.g-max(diffuseColor.r*.88,diffuseColor.b)); // green = moss
  vec3 a=texture2D(uGrain,vGp.xz*.21).rgb,b=texture2D(uGrain,vGp.xy*.17+.3).rgb,c=texture2D(uGrain,vGp.zy*.17+.6).rgb; vec3 q=a*w.y+b*w.z+c*w.x;
  gH=mix(mix(q.b,q.g,clamp(-vGp.y*.5-.3,0.,1.)),q.r,g); gF=1.-smoothstep(14.,34.,length(vViewPosition)); diffuseColor.rgb*=mix(1.,.38+1.24*gH,.85*gF); }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{ vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition),r1=cross(dy,normal),r2=cross(normal,dx); float dt=dot(dx,r1); vec2 dh=vec2(dFdx(gH),dFdy(gH))*.055*gF; normal=normalize(abs(dt)*normal-sign(dt)*(dh.x*r1+dh.y*r2)); }`);
  };
  m.customProgramCacheKey = () => 'grain';
}

function standIn(kind) {                                 // a plain shape if a kit file is not there
  const s = SIZE[kind], g = s ? new THREE.BoxGeometry(...s).translate(0, -s[1] / 2, 0) : new THREE.CylinderGeometry(1, .8, 3, 20).translate(0, 1.5, 0);
  const o = new THREE.Group(); o.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: /isl/.test(kind) ? 0x5d7038 : 0x9a6a4a, roughness: .9 }))); return o;
}

// ---------- extra dressing, all from the same kit ----------
function dressing(LEVEL) {
  const near = [], far = [], R = rng(41);
  const ground = x => { let b = null, d = 1e9; for (const s of LEVEL.solids) if (/island/.test(s.kind)) { const e = Math.max(0, Math.abs(x - s.x) - s.w / 2); if (e < d) { d = e; b = s; } } return b ? b.y : 0; };
  const add = (list, kind, x, y, depth, rotY = 0, scale = 1, o = {}) => { const e = { kind, x, y, depth, rotY, scale, bob: 0, ...o }; list.push(e); return e; };
  // gardens in the middle distance: small scenes that drift a little, each piece riding its own island
  const scene = (x, y, depth, isle, s, rot, bits) => {
    const ph = R() * 9, bob = .22 + R() * .2, per = 9 + R() * 6; const base = { bob, per, ph };
    add(near, isle, x, y, depth, rot, s, base);
    for (const [k, dx, dz, r, sc, dy = 0] of bits) add(near, k, x + dx * s, y + dy * s, depth + dz * s, r, sc * s, base);
  };
  // Tops sit below the horizon, so the cloud sea and the dawn stay open behind the play.
  scene(-24, -6, -30, 'island_m', .9, .3, [['root_arch', -2, 0, .3, .8]]);
  scene(17, -7.5, -36, 'island_m', .95, -.25, [['pot_house_a', -3, -1.2, .3, 1], ['pot_house_b', 3.6, -.8, -.3, .9]]);
  scene(37, -9, -27, 'island_s', .9, .8, []);
  scene(60, -8, -46, 'island_l', .8, .15, [['pot_house_b', -8, -.6, .5, 1.2], ['root_arch', 3, 0, .2, 1], ['pot_house_a', 9, -1, -.2, 1]]);
  scene(80, -2.6, -20, 'island_s', .95, .12, [['pot_house_a', -.6, -.8, .35, 1.15]]);
  scene(96, -4.5, -27, 'island_m', .85, -.2, [['pot_house_b', -2.6, -.6, .3, 1.15], ['pot_house_a', 4, -.8, -.3, 1.05]]);
  scene(118, -5, -38, 'island_l', .75, .2, [['pot_house_a', -6, -.6, .3, 1.2], ['pot_house_b', 1, -1, 0, 1.3], ['root_arch', 8.5, 0, .3, .9]]);
  scene(130, -8, -26, 'island_s', 1, 1.9, [['pot_house_b', 0, -.4, -1.7, .8]]);
  scene(180, -4, -34, 'island_m', 1, .4, [['root_arch', 0, 0, -.2, 1]]);
  scene(262, -5, -28, 'island_m', .9, .3, [['root_arch', -3, 0, .4, .9]]);
  scene(284, 3, -30, 'island_m', .85, -.2, [['pot_house_a', -3, -.6, .3, 1.1]]);
  scene(318, 11, -30, 'island_m', .95, .5, [['pot_house_b', 1, -.6, -.4, 1]]);
  // far islands fading into the haze
  for (let i = 0; i < 22; i++) {
    const x = -50 + i * 18.6 + R() * 9, z = -70 - R() * 150, k = ['island_m', 'island_l', 'island_s'][i % 3], s = .8 + R() * .9 - z / 260;
    if (x > 186 && x < 246 && z > -90) continue;
    const b = { bob: .5, per: 14 + R() * 9, ph: R() * 9, far: true }, y = (R() < .22 ? 16 + R() * 14 : -17 + R() * 9) + (x > 240 ? 6 : 0); add(far, k, x, y, z, R() * TAU, s, b);
    if (i % 3 !== 2 && R() < .6) add(far, R() < .5 ? 'pot_house_a' : 'pot_house_b', x, y, z, -.2 + R() * .5, s * 1.25, b);
  }
  // low mossy stones close to the lens, under the line of sight to Sorrel's feet
  for (const [x, r, s] of [[-9, 1, .34], [14, 2.4, .40], [33, 4, .32], [47, .4, .36], [66.5, 3, .34], [93, 5, .42], [116, 1.7, .34], [131, .5, .36], [153, 2.9, .34], [174, 3.6, .38]]) add(near, 'island_s', x, ground(x) + 1.0, 5.7, r, s * .8, { bob: .06, per: 7, ph: x });
  // The Under-Roots: one great island for a roof, its rock turned on edge for the back wall, roots hanging everywhere
  const c = { cave: true };
  add(near, 'island_l', 206, 17.6, -2.2, .06, [1.25, 1, 1.35], c); add(near, 'island_l', 231, 18.4, -3, Math.PI - .05, [1.0, 1.02, 1.35], c);
  for (const [x, y, d, sx, rz] of [[199, 4.5, -13.4, 1.25, .03], [225, 5.2, -13.0, 1.3, Math.PI + .04], [240, 5.4, -14.4, .72, -.04], [235, -5.5, -14.2, .66, .05]]) add(near, 'island_l', x, y, d, 0, [sx, .46, 2.3], { ...c, wall: rz });
  for (const [x, y, d, r, s] of [[196.5, -.4, -6.6, .2, 1.35], [208.6, -1.4, -6.4, -.15, 1.5], [220.5, -1.6, -6.7, .1, 1.55], [232.6, -1.2, -6.2, -.1, 1.5]]) add(near, 'root_arch', x, y, d, r, s, c);
  for (const [x, y, d, r, s] of [[204, 6.9, -2.6, .5, 1.25], [212.4, 8.1, -1.6, -.4, 1.3], [219, 8.6, -3.2, .3, 1.35], [229.8, 7.2, -2.4, -.2, 1.25], [236.5, 6.9, -2.8, .4, 1.2]]) add(near, 'root_beam', x, y, d, r, s, c);
  for (const [x, y, r] of [[203.2, 2.55, .3], [208.4, 2.8, -.4], [232, 3.2, .2]]) add(near, 'root_beam', x, y, 3.6, r, .5, c);   // just inside the top of the frame
  for (const [x, y, d, s] of [[210.2, .6, -7.4, 1.3], [222.6, .4, -7.6, 1.4], [233.5, .2, -7.2, 1.4]]) add(near, 'moonflower_closed', x, y, d, x, s, { ...c, wild: true });
  return near.concat(far);
}

// ---------- repeated pieces: one draw call per mesh, only those near the hero ----------
class Repeat {
  constructor(src, list, group, shadow) {
    this.list = list; this.parts = []; src.updateMatrixWorld(true); const inv = src.matrixWorld.clone().invert();
    src.traverse(m => {
      if (!m.isMesh) return; const im = new THREE.InstancedMesh(m.geometry, m.material, list.length);
      im.frustumCulled = false; im.castShadow = shadow && !/_glow/.test(m.material.name); im.receiveShadow = true; im.count = 0; im.name = `${list[0].kind}_repeat`; group.add(im);
      this.parts.push({ im, local: new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld) });
    });
  }
  update(hx, t) {
    let n = 0; const M = Repeat.M;
    for (const e of this.list) {
      if (Math.abs(e.x - hx) > (e.far ? 330 : e.depth < -10 ? 95 : 46)) continue;
      if (e.bob) { M.copy(e.m); M.elements[13] += e.bob * Math.sin(TAU * t / e.per + e.ph); } else M.copy(e.m);
      for (const p of this.parts) { Repeat.N.multiplyMatrices(M, p.local); p.im.setMatrixAt(n, Repeat.N); }
      n++;
    }
    for (const p of this.parts) { p.im.count = n; p.im.visible = n > 0; p.im.instanceMatrix.needsUpdate = true; }
  }
}
Repeat.M = new THREE.Matrix4(); Repeat.N = new THREE.Matrix4();

const pose = (e, o) => {
  place(e.x, e.y, e.depth || 0, o.position); const s = e.scale ?? 1; Array.isArray(s) ? o.scale.set(...s) : o.scale.setScalar(s);
  if (e.wall !== undefined) o.quaternion.setFromEuler(new THREE.Euler(0, heading(e.x), 0)).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0))).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), e.wall));
  else o.rotation.set(0, heading(e.x) + (e.rotY || 0), 0);
  o.updateMatrix(); return o;
};

// Soft light from the sky and from the cloud sea below, as an environment for every material.
function skyLight(renderer, scene) {
  if (!renderer) return () => {};
  const pm = new THREE.PMREMGenerator(renderer), u = { k: { value: 0 }, sun: { value: new THREE.Vector3(-.5, .2, -.8).normalize() } };
  const dome = new THREE.Scene(); dome.add(new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide, uniforms: u, vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 d;uniform float k;uniform vec3 sun;void main(){vec3 r=normalize(d);float s=max(dot(r,sun),0.),e=r.y,az=.5+.5*dot(normalize(r.xz+1e-5),normalize(sun.xz));
      vec3 hor=mix(mix(vec3(.62,.46,.62),vec3(1.5,.80,.42),az*az),mix(vec3(.80,.95,1.1),vec3(1.4,1.2,.95),az),k),zen=mix(vec3(.24,.32,.58),vec3(.34,.58,1.05),k);
      vec3 low=mix(mix(vec3(.42,.36,.46),vec3(.78,.52,.40),az),vec3(.82,.86,.92),k);
      vec3 c=e>0.?mix(hor,zen,1.-exp(-e*3.2)):mix(hor,low,1.-exp(e*5.));c+=mix(vec3(1.5,.85,.42),vec3(1.4,1.2,1.),k)*(pow(s,8.)*1.1+pow(s,60.)*5.);
      c+=vec3(1.,.86,.72)*.55*pow(max(dot(r,normalize(vec3(.35,.45,.85))),0.),3.);          // a big soft bounce from the camera side, so faces read
      gl_FragColor=vec4(c,1.);}`,
  }))); let rt = null, last = -9;
  return k => { if (Math.abs(k - last) < .04 && !(k !== last && (k === 0 || k === 1))) return; last = k; u.k.value = k; const n = pm.fromScene(dome, 0, .1, 50); scene.environment = n.texture; rt?.dispose(); rt = n; };
}

export async function buildWorld(scene, LEVEL, q = 'high') {
  const group = new THREE.Group(); group.name = 'world'; scene.add(group);
  const renderer = scene.userData.renderer, extra = dressing(LEVEL);
  const decor = LEVEL.decor.map(d => ({ ...d })), statics = [], movers = [];
  for (const s of LEVEL.solids) (s.move ? movers : statics).push({ kind: s.kind, x: s.x, y: s.y, depth: 0, rotY: 0, scale: 1, s });

  // load every kind once
  const kinds = new Set([...statics, ...movers, ...decor, ...extra].map(e => e.kind)); if ([...kinds].some(k => /^moonflower/.test(k))) { kinds.add('moonflower_closed'); kinds.add('moonflower_open'); }
  const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder); const kit = {}, glows = [], missing = [];
  const aniso = renderer ? Math.min(q === 'low' ? 4 : 16, renderer.capabilities.getMaxAnisotropy()) : 8;
  try { const t = await new THREE.TextureLoader().loadAsync(asset('kit_detail.jpg')); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; DETAIL.value = t; } catch { console.warn('[world] kit_detail.jpg missing: no fine grain'); }
  await Promise.all([...kinds].map(async k => { try { kit[k] = (await loader.loadAsync(url(k))).scene; } catch { missing.push(k); kit[k] = standIn(k); } }));
  if (missing.length) console.warn(`[world] plain shapes stand in for: ${missing.join(', ')}`);
  const seen = new Set();
  for (const k in kit) kit[k].traverse(o => {
    if (!o.isMesh) return; const g = /_glow/.test(o.material.name); o.castShadow = !g; o.receiveShadow = true;
    for (const m of [].concat(o.material)) {
      if (seen.has(m)) continue; seen.add(m);
      for (const t of ['map', 'normalMap', 'roughnessMap', 'emissiveMap']) if (m[t]) { m[t].anisotropy = aniso; renderer?.initTexture(m[t]); }
      if (DETAIL.value && /^M_island/.test(m.name)) grain(m);
      if (m.aoMap) m.aoMapIntensity = 1.15; if (/_glow/.test(m.name)) glows.push({ m, base: m.emissiveIntensity, ph: glows.length * 1.7 });
    }
  });

  // simple copies for the horizon, wearing the same materials
  const far = {};
  if (q === 'low') await Promise.all(FAR.filter(k => kinds.has(k)).map(async k => { try {
    const mats = {}; kit[k].traverse(o => { if (o.isMesh) mats[o.material.name] = o.material; });
    const s = (await loader.loadAsync(url(k + '_far'))).scene; s.traverse(o => { if (o.isMesh) o.material = mats[o.material.name] || Object.values(mats)[0]; }); far[k] = s;
  } catch { /* the near one will do */ } }));

  // still pieces
  const flowers = [], single = /^(moonflower|morning_clock|can_giant|sprinkler_base)/, tmp = new THREE.Object3D(), by = {};
  for (const e of [...statics, ...decor, ...extra]) {
    if (single.test(e.kind)) {
      const o = new THREE.Group(); o.name = e.kind; pose(e, o); group.add(o); o.add(kit[e.kind].clone());
      if (/^moonflower/.test(e.kind)) { const open = kit.moonflower_open.clone(); open.visible = false; o.add(open); flowers.push({ e, shut: o.children[0], open, k: 0, on: e.kind === 'moonflower_open', p: o.position, h: 1.9 * (e.scale || 1) }); }
      continue;
    }
    pose(e, tmp); e.m = tmp.matrix.clone(); (by[`${e.kind}|${e.depth < -10 || e.far ? 'bg' : ''}`] ||= []).push(e);
  }
  const repeats = Object.entries(by).map(([k, l]) => new Repeat((k.endsWith('bg') && !l.some(e => e.cave) && far[k.split('|')[0]]) || kit[k.split('|')[0]], l, group, !k.endsWith('bg') || l.some(e => e.cave)));

  // moving pieces: the same formula as the engine
  for (const m of movers) {
    const o = new THREE.Group(), body = kit[m.kind].clone(); o.name = m.s.id; o.add(body); if (m.s.move.spin) body.position.y = ARM_HALF; o.rotation.order = 'YXZ'; group.add(o); m.o = o;
  }
  const moveAll = t => {
    for (const { s, o } of movers) {
      let x = s.x, y = s.y, a = 0; const mv = s.move;
      if (mv.spin) { a = TAU * t / mv.spin; y -= ARM_HALF; } else { const d = mv.amp * Math.sin(TAU * t / mv.period); if (mv.axis === 'x') x += d; else y += d; }
      place(x, y, 0, o.position); o.rotation.set(0, heading(x), a, 'YXZ');
    }
  };

  // light
  const sun = new THREE.DirectionalLight(0xffffff, 4), fill = new THREE.DirectionalLight(0xffffff, .5), target = new THREE.Object3D(); group.add(sun, fill, target, fill.target); sun.target = target; sun.name = 'sun';
  const S = q === 'low' ? 2048 : 4096, span = 25; sun.castShadow = true; sun.shadow.mapSize.set(S, S); sun.shadow.bias = -.00025; sun.shadow.normalBias = .035; sun.shadow.radius = 2.2;
  Object.assign(sun.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: 1, far: 130 }); sun.shadow.camera.updateProjectionMatrix();
  const lamps = Array.from({ length: q === 'low' ? 2 : 5 }, () => { const l = new THREE.PointLight(0x9db4ff, 0, 11, 2); group.add(l); return l; });
  const env = skyLight(renderer, scene), hemi = renderer ? null : new THREE.HemisphereLight(0xbcd0f5, 0x8a7a6a, 1.4); if (hemi) group.add(hemi);
  const gold = new THREE.Color(1, .66, .36), day = new THREE.Color(1, .93, .82), cool = new THREE.Color(.62, .68, 1), pale = new THREE.Color(.95, .97, 1);
  const dir = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3(), p = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0); let K = 0, cave = 0;
  const caveAt = x => ss(191, 201, x) * (1 - ss(233, 246, x));
  function light(hero) {
    const dim = 1 - cave; sun.color.lerpColors(gold, day, K); sun.intensity = lerp(4.6, 5.6, K); fill.color.lerpColors(cool, pale, K); fill.intensity = lerp(.42, .7, K) * (1 - .72 * cave);
    scene.environmentIntensity = lerp(.72, 1.0, K) * (.24 + .76 * dim); dir.set(-.50, lerp(.50, .86, K), -.70).normalize();
    // follow the hero in whole shadow pixels, so edges never crawl
    place(hero.x + 2, hero.y + 1, -2, p); right.crossVectors(Y, dir).normalize(); up.crossVectors(dir, right); const px = 2 * span / S, a = Math.round(p.dot(right) / px) * px, b = Math.round(p.dot(up) / px) * px, c = p.dot(dir);
    target.position.set(0, 0, 0).addScaledVector(right, a).addScaledVector(up, b).addScaledVector(dir, c); sun.position.copy(target.position).addScaledVector(dir, 80); target.updateMatrixWorld();
    place(hero.x, hero.y, 0, p); fill.target.position.copy(p); fill.target.updateMatrixWorld(); fill.position.copy(p).add(dir.set(.45, .5, 1).multiplyScalar(30));
  }
  const near = [];
  function update(dt, t, hero = { x: 0, y: 0 }) {
    moveAll(t); for (const r of repeats) r.update(hero.x, t);
    cave = caveAt(hero.x); light(hero);
    for (const g of glows) g.m.emissiveIntensity = g.base * lerp(1, .45, K) * (1 + .035 * Math.sin(t * 2.1 + g.ph) + .025 * Math.sin(t * 5.3 + g.ph * 2));
    near.length = 0;
    for (const f of flowers) {
      const d = Math.abs(f.e.x - hero.x); if (d < 5.5 && Math.abs(f.e.y - hero.y) < 7) f.on = true; else if (hero.time !== undefined && hero.time < .1) f.on = f.e.kind === 'moonflower_open';
      f.k += ((f.on || K > .5 ? 1 : 0) - f.k) * (1 - Math.exp(-dt * 3.2)); const k = f.k;
      f.open.visible = k > .42; f.shut.visible = !f.open.visible; if (f.open.visible) { const s = ss(.42, .95, k); f.open.scale.set(.72 + .28 * s, .93 + .07 * s, .72 + .28 * s); } else f.shut.scale.setScalar(1 + .07 * Math.sin(k * 7));
      if (d < 16) near.push(f); f.d = d;
    }
    near.sort((a, b) => a.d - b.d);
    lamps.forEach((l, i) => { const f = near[i]; if (!f) { l.intensity = 0; return; } l.position.copy(f.p); l.position.y += f.h; l.position.addScaledVector(p.set(0, 0, 1), .5); l.intensity = f.k * lerp(3, 11, cave) * (1 - .6 * K) * ss(16, 11, f.d) * (1 + .06 * Math.sin(t * 1.7 + f.e.x)); });
  }
  const setMorning = k => { K = clamp(k, 0, 1); env(K); };
  setMorning(0); update(0, 0, { x: LEVEL.spawn?.[0] ?? 0, y: LEVEL.spawn?.[1] ?? 0 });
  return { group, update, setMorning, sun, missing, get cave() { return cave; } };
}
