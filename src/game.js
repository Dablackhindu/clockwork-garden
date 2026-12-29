// Clockwork Garden: the engine. Physics (Sim), the drawn game, and the loop.
import * as THREE from 'three';
import { bus, emit } from './bus.js';
import { LEVEL } from './level.js';
import { place, heading } from './track.js';
import { createInput } from './input.js';
import { createCamera } from './camera.js';
import { createHud } from './hud.js';
import { createPost } from './post.js';
import { QUALITY, asset, createPacer } from './quality.js';

export const STEP = 1 / 120;
const HW = 0.26, HH = 1.14, SNAG_R = 0.52, SNAG_H = 0.95;
// Jump: 2.6 high, 0.4 s to the top. Everything else follows from those two numbers.
const JUMP_H = 2.6, RISE = 0.4, G = 2 * JUMP_H / RISE ** 2, V0 = 2 * JUMP_H / RISE, SMALL = Math.sqrt(2 * G * 1.5);
const FALL = 1.35, CUT = 2.8, VMAX = 17, FLUTTER_V = -2.2, FLUTTER_T = 0.75;
const WALK = 3, RUN = 6, SPRINT = 8, COYOTE = 0.1, BUFFER = 0.13, STEEP = 1.15;
const COST = { run: 0.012, sprint: 0.026, jump: 0.013, flutter: 0.16, hurt: 0.16 }, COG = 0.12, SELF_WIND = 0.35;
const THICK = { island_s: 1.7, island_m: 1.9, island_l: 2.1, pot_step: 1.8 };
const TAU = Math.PI * 2, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), toward = (v, to, d) => v < to ? Math.min(to, v + d) : Math.max(to, v - d);

export function offsetOf(s, t, out = { x: 0, y: 0, a: 0 }) {
  out.x = s.x; out.y = s.y; out.a = 0;
  if (s.move) { if (s.move.spin) out.a = TAU * t / s.move.spin; else out[s.move.axis] += s.move.amp * Math.sin(TAU * t / s.move.period); }
  return out;
}

// All rules, no drawing. Same input at the same steps always gives the same result.
export class Sim {
  constructor(level = LEVEL, send = () => {}) {
    this.level = level; this.send = send; this.solids = level.solids; this.A = {}; this.B = {}; this.reset();
  }
  reset(t = 0) {
    const L = this.level;
    Object.assign(this, {
      t, x: L.spawn[0], y: L.spawn[1], vx: 0, vy: 0, facing: 1, ground: -1, coyote: 0, buffer: 0, rising: false, fluttering: false, flutterLeft: FLUTTER_T,
      spring: 1, unwound: false, still: 0, inv: 0, hurt: 0, landed: 0, stride: 0, cp: 0, zone: -1, mode: 'play', wait: 0, cogs: L.cogs.map(() => false),
      snags: L.snags.map(s => ({ x: s.x, y: s.y, dir: 1, freed: false, freedAt: 0 })), got: 0, bops: 0, falls: 0, playTime: 0, air: 0,
    });
    this.px = this.x; this.py = this.y; this.pt = t; return this;
  }
  // Copies the whole state of another Sim (the test bot uses this to look ahead).
  copy(o) {
    for (const k in o) { const v = o[k]; if (typeof v !== 'object' && typeof v !== 'function') this[k] = v; }
    this.cogs = o.cogs.slice(); this.snags = o.snags.map(n => ({ ...n })); return this;
  }
  at(id) { return this.solids.findIndex(s => s.id === id); }
  tell(type, extra) { this.send(type, { x: this.x, y: this.y, ...extra }); }
  // The walkable height of solid s at time t under x, or null.
  top(s, t, x) {
    const o = offsetOf(s, t, this.A);
    if (s.move && s.move.spin) {
      const tan = Math.tan(o.a), half = s.w / 2 * Math.abs(Math.cos(o.a)), d = x - s.x;
      if (Math.abs(tan) > STEEP || Math.abs(d) > half + HW * 0.5) return null;
      return s.y + clamp(d, -half, half) * tan;
    }
    return Math.abs(x - o.x) < s.w / 2 + HW ? o.y : null;
  }
  putAt(i, x) { // tests and respawn: stand on solid i
    const s = this.solids[i], o = offsetOf(s, this.t); this.x = x ?? o.x; this.y = this.top(s, this.t, this.x) ?? o.y;
    this.vx = this.vy = 0; this.ground = i; this.px = this.x; this.py = this.y; this.rising = this.fluttering = false; this.mode = 'play'; this.hurt = this.inv = 0;
  }
  step(inp, press) {
    const S = this.solids, dt = STEP, t0 = this.t, t1 = t0 + dt;
    this.px = this.x; this.py = this.y; this.pt = t0; this.t = t1;
    this.inv = Math.max(0, this.inv - dt); this.hurt = Math.max(0, this.hurt - dt); this.landed = Math.max(0, this.landed - dt);
    this.stepSnags(dt);
    if (this.mode === 'fallen') { this.wait -= dt; this.vy = Math.max(-VMAX, this.vy - G * dt); this.y += this.vy * dt; if (this.wait <= 0) this.respawn(); return; }
    let mv = inp.move, sprint = inp.sprint, hold = inp.jump;
    if (this.mode === 'win') { const d = this.level.goal[0] - this.x; mv = Math.abs(d) > 0.12 ? Math.sign(d) * 0.45 : 0; sprint = hold = press = false; if (!mv) this.facing = 1; } else this.playTime += dt;
    if (this.hurt > 0) { mv = 0; press = false; }

    // carried by what we stand on
    let g = this.ground, carry = 0;
    if (g >= 0 && S[g].move) {
      const s = S[g], a = offsetOf(s, t0, this.A), ax = a.x, w = s.move.spin ? TAU / s.move.spin : 0;
      if (w) carry = -w * (this.y - s.y); else carry = (offsetOf(s, t1, this.B).x - ax) / dt;
      this.x += carry * dt;
    }

    // run
    const top = (this.unwound ? WALK : sprint ? SPRINT : RUN) * Math.abs(mv), want = Math.sign(mv) * top;
    if (this.hurt <= 0) {
      const same = want !== 0 && Math.sign(want) === Math.sign(this.vx || want), far = Math.abs(want - this.vx);
      const rate = g >= 0 ? (want === 0 ? 46 : same ? 24 + 5 * Math.min(far, 5) : 70) : (want === 0 ? 14 : same ? 26 : 38);
      this.vx = toward(this.vx, want, rate * dt);
    }
    if (mv) this.facing = Math.sign(mv);
    const speed = Math.abs(this.vx);

    // jump
    this.buffer = press ? BUFFER : Math.max(0, this.buffer - dt);
    this.coyote = g >= 0 ? COYOTE : Math.max(0, this.coyote - dt);
    if (this.buffer > 0 && this.coyote > 0 && this.mode === 'play') {
      let lift = 0;
      if (g >= 0 && S[g].move && !S[g].move.spin) lift = Math.max(0, (offsetOf(S[g], t1, this.B).y - offsetOf(S[g], t0, this.A).y) / dt);
      this.vy = (this.unwound ? SMALL : V0) + lift * 0.5; this.vx += carry * 0.6;
      this.buffer = this.coyote = 0; this.ground = g = -1; this.rising = true; this.flutterLeft = FLUTTER_T; this.air = 0;
      this.spend(COST.jump); this.tell('jump', { small: this.unwound });
    }

    // fall
    const x0 = this.x, y0 = this.y;
    if (g < 0) {
      this.air += dt;
      let grav = G;
      if (this.vy > 0) { if (this.rising && !hold) grav *= CUT; } else { grav *= FALL; this.rising = false; }
      const v = this.vy; this.vy = Math.max(-VMAX, v - grav * dt);
      const can = hold && this.vy < 0 && this.flutterLeft > 0 && this.spring > 0 && !this.unwound && this.hurt <= 0 && this.mode === 'play';
      if (can && this.vy <= FLUTTER_V) {
        if (!this.fluttering) this.tell('flutter');
        this.fluttering = true; this.vy = this.vy < FLUTTER_V ? Math.min(FLUTTER_V, this.vy + (grav + 60) * dt) : FLUTTER_V;
        this.flutterLeft -= dt; this.spend(COST.flutter * dt);
      } else if (!can) this.fluttering = false;
      this.y += (v + this.vy) / 2 * dt;
    }
    this.x += this.vx * dt;
    if (this.x < -8.5) { this.x = -8.5; this.vx = Math.max(0, this.vx); }
    if (this.x > 307) { this.x = 307; this.vx = Math.min(0, this.vx); }

    // stay on what we stand on
    let land = -1, landY = -1e9;
    if (g >= 0) {
      const y = this.top(S[g], t1, this.x);
      if (y === null) { this.ground = -1; this.vy = 0; this.air = 0; this.flutterLeft = FLUTTER_T; } else { land = g; landY = y; }
    }
    // land on something, bump into something
    for (let i = 0; i < S.length; i++) {
      const s = S[i]; if (Math.abs(s.x - this.x) > s.w / 2 + 4) continue;
      const y1 = this.top(s, t1, this.x);
      if (y1 !== null && i !== g) {
        const yb = this.top(s, t0, x0), before = yb === null ? y1 : yb;
        const over = y0 >= before - 0.02, falling = (this.y - y0) <= (y1 - before) + 1e-6;
        const nudge = yb === null && this.vy <= 0 && g < 0 && y0 > y1 - 0.3;           // toes just missed the edge: help up
        if ((over && falling && this.y <= y1 || nudge && this.y <= y1) && y1 > landY) { land = i; landY = y1; }
      }
    }
    for (let i = 0; i < S.length; i++) {
      const s = S[i]; if (s.oneWay || i === land) continue;
      const o = offsetOf(s, t1, this.A), bottom = o.y - (THICK[s.kind] || 1), feet = land >= 0 ? landY : this.y;
      if (feet >= o.y - 0.02 || feet + HH <= bottom || Math.abs(this.x - o.x) >= s.w / 2 + HW) continue;
      if (y0 + HH <= bottom + 0.05 && this.vy > 0) { this.y = bottom - HH; this.vy = 0; continue; }  // head
      const side = Math.sign(this.x - o.x) || 1; this.x = o.x + side * (s.w / 2 + HW); if (this.vx * side < 0) this.vx = 0;
    }
    if (land >= 0) {
      if (this.ground < 0) {
        const v = -this.vy; this.landed = v > 5 ? 0.14 : 0.06; this.y = landY; this.stride = 0.5; this.tell('land', { speed: v });
      }
      this.ground = land; this.y = landY; this.vy = 0; this.rising = this.fluttering = false; this.flutterLeft = FLUTTER_T;
      const sp = S[land].move && S[land].move.spin;
      if (sp) { const k = Math.tan(TAU * t1 / sp); if (Math.abs(k) > 0.75) this.vx -= Math.sign(k) * 16 * dt; }     // slides when steep
    } else this.ground = -1;

    // spring
    if (this.mode === 'play') {
      if (this.ground >= 0 && speed > 3.2) this.spend((speed > 6.6 ? COST.sprint : COST.run) * dt);
      this.still = this.ground >= 0 && speed < 0.2 && !mv ? this.still + dt : 0;
      if (this.still > 0.45 && this.spring < SELF_WIND) this.wind(0.16 * dt);              // never a dead end
    }
    if (this.ground >= 0 && speed > 0.6) {
      this.stride += speed * dt; const len = speed < 3.4 ? 0.55 : speed < 6.8 ? 0.95 : 1.15;
      if (this.stride >= len) { this.stride -= len; this.tell('step', { speed }); }
    }
    this.touch();
  }
  spend(n) {
    this.spring = Math.max(0, this.spring - n);
    if (!this.spring && !this.unwound) { this.unwound = true; this.fluttering = false; this.tell('unwound'); }
  }
  wind(n) {
    this.spring = Math.min(1, this.spring + n);
    if (this.unwound && this.spring >= 0.12) { this.unwound = false; this.tell('wound'); }
  }
  stepSnags(dt) {
    for (let i = 0; i < this.snags.length; i++) {
      const n = this.snags[i], d = this.level.snags[i]; if (n.freed) continue;
      n.x += n.dir * 1.25 * dt; if (n.x > d.x + d.range) n.dir = -1; else if (n.x < d.x - d.range) n.dir = 1;
    }
  }
  touch() {
    const L = this.level;
    if (this.mode === 'play') {
      for (let i = 0; i < L.cogs.length; i++) {
        const c = L.cogs[i];
        if (!this.cogs[i] && Math.abs(c[0] - this.x) < 0.75 && c[1] > this.y - 0.45 && c[1] < this.y + HH + 0.45) {
          this.cogs[i] = true; this.got++; this.wind(COG); this.send('cog', { x: c[0], y: c[1], i, count: this.got });
        }
      }
      for (let i = 0; i < this.snags.length; i++) {
        const n = this.snags[i]; if (n.freed || Math.abs(n.x - this.x) > SNAG_R + HW || this.y > n.y + SNAG_H || this.y + HH < n.y) continue;
        if (this.vy < 0 && this.py > n.y + SNAG_H * 0.35) {
          n.freed = true; n.freedAt = this.t; this.bops++; this.ground = -1; this.vy = 10.5; this.rising = false; this.fluttering = false; this.flutterLeft = FLUTTER_T; this.coyote = 0;
          this.wind(0.06); this.send('bop', { x: n.x, y: n.y, i });
        } else if (this.inv <= 0) {
          const dir = Math.sign(this.x - n.x) || -this.facing; this.vx = dir * 6; this.vy = 6; this.ground = -1; this.coyote = 0; this.rising = this.fluttering = false; this.hurt = 0.34; this.inv = 1.4;
          this.tell('hurt', { i }); this.spend(COST.hurt);
        }
      }
      for (let i = this.cp + 1; i < L.checkpoints.length; i++) {
        const c = L.checkpoints[i];
        if (this.ground >= 0 && Math.abs(this.x - c[0]) < 1.6 && Math.abs(this.y - c[1]) < 1.5) { this.cp = i; this.wind(Math.max(0, 0.6 - this.spring)); this.send('checkpoint', { x: c[0], y: c[1], i }); }
      }
      if (this.ground >= 0 && this.x >= L.goal[0] - 1.2 && Math.abs(this.y - L.goal[1]) < 0.6) { this.mode = 'win'; this.wait = 0; }
      if (this.y < this.cloudY(this.x)) { this.mode = 'fallen'; this.wait = 0.55; this.falls++; this.fluttering = false; this.tell('hurt', { fell: true }); }
      const z = L.zones.findIndex(q => this.x >= q.x0 && this.x < q.x1);
      if (z >= 0 && z !== this.zone) { this.zone = z; this.tell('zone', { name: L.zones[z].name, i: z }); }
    }
  }
  // The cloud line: well under the lowest thing nearby.
  cloudY(x) { let m = 1e9; for (const s of this.solids) if (Math.abs(s.x - x) < s.w / 2 + 7) m = Math.min(m, s.y); return (m > 1e8 ? 0 : m) - 6.5; }
  respawn() {
    const c = this.level.checkpoints[this.cp];
    Object.assign(this, { x: c[0], y: c[1], px: c[0], py: c[1], vx: 0, vy: 0, facing: 1, ground: -1, mode: 'play', inv: 1, hurt: 0, buffer: 0, coyote: 0, rising: false, fluttering: false, still: 0 });
    this.wind(Math.max(0, 0.6 - this.spring)); this.send('respawn', { x: this.x, y: this.y });
  }
  action() {
    const v = Math.abs(this.vx);
    if (this.mode === 'win') return v > 0.3 ? 'walk' : 'win';
    if (this.hurt > 0) return 'hurt';
    if (this.fluttering) return 'flutter';
    if (this.ground < 0) return this.vy > 0 ? 'jump' : 'fall';
    if (this.landed > 0 && v < 3) return 'land';
    if (this.unwound) return 'unwound';
    return v < 0.25 ? 'idle' : v < 3.6 ? 'walk' : v < 6.8 ? 'run' : 'sprint';
  }
}

// ---------- drawing ----------
const optional = async (name, get) => {
  try { return await get(await import(`./${name}.js`)); } catch (e) { console.warn(`[game] ${name}.js is not ready, using a placeholder (${e.message})`); return null; }
};

// Plain shapes, only used until the real world, hero and actors load.
function placeholderWorld(scene) {
  const group = new THREE.Group(), sun = new THREE.DirectionalLight(0xffd9a0, 3), sky = new THREE.HemisphereLight(0xbcd0f5, 0x7a6a5a, 1.4), moving = [];
  sun.position.set(-60, 40, -40); group.add(sun, sky); scene.background = new THREE.Color(0xd9b9a8); scene.fog = new THREE.Fog(0xd9b9a8, 40, 220);
  const mat = (c, r = 0.85) => new THREE.MeshStandardMaterial({ color: c, roughness: r }), M = { island: mat(0x71824e), pot: mat(0xb8674a), wood: mat(0x8d6b4a), arm: mat(0xd0a23c, 0.4) };
  for (const s of LEVEL.solids) {
    const isle = s.kind.startsWith('island'), h = THICK[s.kind] || 0.35, m = new THREE.Mesh(new THREE.BoxGeometry(s.w, h, isle ? 9 : 2.4), isle ? M.island : s.kind === 'pot_step' ? M.pot : s.move?.spin ? M.arm : M.wood);
    m.geometry.translate(0, -h / 2, 0); const o = new THREE.Group(); o.add(m); group.add(o); o.userData.s = s; moving.push(o);
    place(s.x, s.y, 0, o.position); o.rotation.y = heading(s.x);
  }
  for (const d of LEVEL.decor) {
    if (d.kind.startsWith('island')) continue;
    const glow = d.kind.startsWith('moon'), h = { morning_clock: 5, can_giant: 9, pot_house_a: 3, pot_house_b: 3.4, root_arch: 4.6 }[d.kind] || 1.5;
    const geo = d.kind === 'root_arch' ? new THREE.TorusGeometry(h * 0.8, 0.35, 8, 20, Math.PI) : new THREE.CylinderGeometry(h * 0.3, h * 0.2, h, 20).translate(0, h / 2, 0);
    const m = new THREE.Mesh(geo, glow ? new THREE.MeshStandardMaterial({ color: 0x8899dd, emissive: 0x99aaff, emissiveIntensity: 2.2 }) : M.pot);
    place(d.x, d.y, d.depth, m.position); m.rotation.y = heading(d.x) + d.rotY; m.scale.setScalar(d.scale); group.add(m);
  }
  scene.add(group); const o1 = {};
  return {
    group, placeholder: true,
    update(dt, t) { for (const o of moving) { const s = o.userData.s; if (!s.move) continue; offsetOf(s, t, o1); place(o1.x, o1.y, 0, o.position); o.rotation.set(0, heading(o1.x), o1.a, 'YXZ'); } },
    setMorning(k) { sun.intensity = 3 + k * 2; sky.intensity = 1.4 + k; scene.background.setHex(0xd9b9a8).lerp(new THREE.Color(0xa8cdf0), k); scene.fog.color.copy(scene.background); },
  };
}
function placeholderHero() {
  const object = new THREE.Group(), body = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 0.55, 6, 16), new THREE.MeshStandardMaterial({ color: 0x1f8a86, roughness: 0.4 }));
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.3, 20, 10, 0, TAU, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x8a5a2e }));
  const scarf = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 0.12), new THREE.MeshStandardMaterial({ color: 0xc52b2b }));
  body.position.y = 0.54; cap.position.y = 0.84; scarf.position.set(-0.32, 0.74, 0); const turn = new THREE.Group(); turn.add(body, cap, scarf); object.add(turn);
  let f = 1; return { object, placeholder: true, update(dt, s) { f += (s.facing - f) * Math.min(1, dt * 14); turn.scale.x = Math.abs(f) < 0.1 ? 0.1 : f; } };
}
// Snags and dew-cogs belong to the physics, so the engine draws them, from the kit if it is there.
async function buildActors(scene, skip, camera) {
  const group = new THREE.Group(); scene.add(group);
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js'); const loader = new GLTFLoader();
  const kit = async (n, make) => {
    try { const r = await fetch(asset(`${n}.glb`), { method: 'HEAD' }); if (!r.ok) throw 0; return (await loader.loadAsync(asset(`${n}.glb`))).scene; } catch { console.warn(`[game] ${n}.glb missing, using a placeholder`); return make(); }
  };
  const mesh = (g, c, e = 0) => new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: c, roughness: 0.45, emissive: c, emissiveIntensity: e }));
  const [snag, bloom, cog] = await Promise.all([
    skip.has('snags') ? null : kit('snag', () => { const m = mesh(new THREE.IcosahedronGeometry(0.5, 1), 0x4a2f3d); m.position.y = 0.5; const g = new THREE.Group(); g.add(m); return g; }),
    skip.has('snags') ? null : kit('snag_bloom', () => { const m = mesh(new THREE.ConeGeometry(0.5, 0.5, 9), 0xf3a6c0, 0.3); m.position.y = 0.25; const g = new THREE.Group(); g.add(m); return g; }),
    skip.has('cogs') ? null : kit('dew_cog', () => mesh(new THREE.TorusGeometry(0.24, 0.08, 8, 12), 0xe3b45c, 0.4)),
  ]);
  const many = (src, n) => src ? Array.from({ length: n }, () => { const o = src.clone(); o.traverse(m => { if (m.isMesh) m.castShadow = true; }); group.add(o); return o; }) : [];
  const snags = many(snag, LEVEL.snags.length), blooms = many(bloom, LEVEL.snags.length), cogs = many(cog, LEVEL.cogs.length), popAt = LEVEL.cogs.map(() => 0);
  const parts = o => { const m = {}; o.traverse(q => { if (q.name) m[q.name] = q; }); return m; };
  const sp = snags.map(parts), bp = blooms.map(parts);
  if (sp[0]?.eye_L) sp[0].eye_L.traverse(m => { if (m.isMesh) m.material.emissiveIntensity = 0.55; }); // shared by all Snags: a dim, sleepy glow
  const facing = (q, x) => { const h = heading(x), d = Math.atan2(camera.position.x - q.x, camera.position.z - q.z) - h; return h + 0.75 * Math.atan2(Math.sin(d), Math.cos(d)); };
  const p = new THREE.Vector3(), back = u => 1 + 2.7 * (u - 1) ** 3 + 1.7 * (u - 1) ** 2;
  return {
    group,
    update(sim, t, a) {
      snags.forEach((o, i) => {
        const n = sim.snags[i], u = n.freed ? clamp((t - n.freedAt) / 0.7, 0, 1) : 0, b = blooms[i];
        const x = n.freed ? n.x : n.x - n.dir * 1.25 * STEP * (1 - a);
        o.visible = u < 0.45; b.visible = n.freed; place(x, n.y, 0, p); o.position.copy(p); b.position.copy(p);
        o.rotation.set(0, facing(p, x) + n.dir * 0.22 + u * 8, Math.sin(t * 7 + i) * 0.07, 'YXZ'); const q = 1 + Math.sin(t * 14 + i) * 0.03; o.scale.set((1 - u * 1.6) / q, (1 - u) * q, (1 - u * 1.6) / q);
        const k = sp[i], f = bp[i], blink = Math.abs(((t * 0.31 + i * 0.37) % 1) - 0.5) < 0.012 ? 0.1 : 1;
        if (k.body) k.body.rotation.z = -x / 0.5; // rolls as far as it travels, while the face stays upright
        if (k.eye_L) k.eye_L.scale.y = k.eye_R.scale.y = blink;
        for (let j = 1; j <= 6; j++) if (k['tendril_' + j]) k['tendril_' + j].rotation.z = Math.sin(t * 3.1 + i + j * 1.7) * 0.16;
        if (f.flower_1) { // stems spring up, then the flowers open one after another
          b.rotation.y = facing(p, x); b.scale.setScalar(Math.max(0.001, back(clamp(u * 1.8, 0, 1))));
          const s = n.freed ? t - n.freedAt : 0; for (let j = 1; j <= 9; j++) f['flower_' + j].scale.setScalar(Math.max(0.001, back(clamp((s - 0.18 - j * 0.07) / 0.45, 0, 1))));
        } else { b.rotation.y = heading(x) + i; b.scale.setScalar(Math.max(0.001, back(u))); }
      });
      cogs.forEach((o, i) => {
        const c = LEVEL.cogs[i]; if (sim.cogs[i]) { if (!popAt[i]) popAt[i] = t; } else popAt[i] = 0;
        const u = popAt[i] ? (t - popAt[i]) / 0.28 : 0; o.visible = u < 1; if (!o.visible) return;
        place(c[0], c[1] + Math.sin(t * 2 + c[0] * 0.6) * 0.07 + u * 0.7, 0, o.position); o.rotation.y = t * 1.6 + c[0] * 0.3 + u * 6; o.scale.setScalar(1 - u * u);
      });
    },
  };
}
function buildLetter(scene) {
  const g = new THREE.Group(), paper = new THREE.MeshStandardMaterial({ color: 0xf4e6c8, roughness: 0.8, emissive: 0xffc060, emissiveIntensity: 0.5, side: THREE.DoubleSide });
  const flap = new THREE.Shape([new THREE.Vector2(-0.25, 0.16), new THREE.Vector2(0.25, 0.16), new THREE.Vector2(0, -0.03)]);
  const f = new THREE.Mesh(new THREE.ShapeGeometry(flap), new THREE.MeshStandardMaterial({ color: 0xe6d2a6, roughness: 0.8, side: THREE.DoubleSide })); f.position.z = 0.017;
  const seal = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.02, 20).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xffb040, emissive: 0xffa030, emissiveIntensity: 3 })); seal.position.z = 0.025;
  g.add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.32, 0.03), paper), f, seal); g.visible = false; scene.add(g); return g;
}

export async function main() {
  const opt = new URLSearchParams(location.search), test = opt.has('test');
  const bare = opt.has('bare'); // tests of the rules only: skip the scenery
  const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* private window */ } } };
  const q = QUALITY;
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', stencil: false, depth: false });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.AgXToneMapping; renderer.toneMappingExposure = 1.15;
  document.body.prepend(renderer.domElement);
  const scene = new THREE.Scene(), hud = createHud(), input = createInput(), rig = createCamera(innerWidth / innerHeight), camera = rig.camera;
  scene.userData.renderer = renderer; scene.userData.camera = camera; // for modules that need them (PMREM, compile)
  const post = createPost(renderer, scene, camera, q);
  let share = 1, shadowEvery = 1, drawn = 0; // the pacer turns these down on slower computers
  const size = () => { const w = Math.max(1, innerWidth), h = Math.max(1, innerHeight), full = q === 'low' ? Math.min(clamp(devicePixelRatio, 1, 1.5), Math.sqrt(2.1e6 / (w * h))) : clamp(devicePixelRatio, 1, 2), pr = full * share; renderer.setPixelRatio(pr); renderer.setSize(w, h); post.setSize(w, h, pr); camera.aspect = w / h; camera.updateProjectionMatrix(); };
  addEventListener('resize', size); size();
  const info = renderer.getContext().getExtension('WEBGL_debug_renderer_info');
  const pacer = createPacer(String(info ? renderer.getContext().getParameter(info.UNMASKED_RENDERER_WEBGL) : ''), s => { share = s.scale; shadowEvery = s.shadow; post.setLight(!s.blur, !s.smaa); size(); });
  if (test) pacer.hold();

  const sim = new Sim(LEVEL, (type, d) => { emit(type, d); });
  const state = { x: 0, y: 0, vx: 0, vy: 0, facing: 1, grounded: true, spring: 1, action: 'idle', camera, zone: LEVEL.zones[0].name, time: 0, mode: 'title', snags: sim.snags, cogs: sim.cogs, checkpoint: 0 };
  let mode = 'title', acc = 0, clock = 0, winT = 0, winSent = false, fade = 0, muted = store.get('cg-muted') === '1', audio = null, hinted = new Set(), dim = 0, prevWinT = 0;

  hud.loading('Waking the garden\u2026');
  const load = (n, f) => bare ? null : optional(n, f);
  const [world, hero, alive] = await Promise.all([
    Promise.resolve(load('world', m => m.buildWorld(scene, LEVEL, q))).then(w => w || placeholderWorld(scene)),
    Promise.resolve(load('hero', m => m.loadHero())).then(h => h || placeholderHero()),
    load('alive', m => m.buildAlive(scene, LEVEL, q)),
  ]);
  audio = await load('audio', m => m.initAudio(bus));
  const actors = await buildActors(scene, new Set(world.draws || []), camera), letter = buildLetter(scene);
  if (!hero.object.parent) scene.add(hero.object);
  input.onFirstGesture(() => { audio?.start(); audio?.setMuted(muted); });

  // One broken module must never stop the game: report it once, then leave it out.
  const broken = new Set();
  const safe = (name, f) => { if (broken.has(name)) return; try { f(); } catch (e) { broken.add(name); console.error(`[game] ${name} stopped`, e); } };
  const morning = k => { state.morning = k; post.grade.morning.value = k; safe('world light', () => world.setMorning(k)); if (alive) safe('alive light', () => alive.setMorning(k)); };

  const fill = a => {
    state.x = sim.px + (sim.x - sim.px) * a; state.y = sim.py + (sim.y - sim.py) * a; state.vx = sim.vx; state.vy = sim.vy; state.facing = sim.facing; state.grounded = sim.ground >= 0;
    state.spring = sim.spring; state.action = sim.action(); state.zone = LEVEL.zones[Math.max(0, sim.zone)].name; state.time = sim.pt + (sim.t - sim.pt) * a; state.mode = sim.mode; state.snags = sim.snags; state.cogs = sim.cogs; state.checkpoint = sim.cp;
  };
  const start = () => { mode = 'play'; hud.show(null); input.clear(); sim.zone = -1; };
  const restart = () => { sim.reset(sim.t); hinted.clear(); winT = prevWinT = 0; winSent = false; letter.visible = false; fade = 1; morning(0); hud.clear(); start(); fill(1); rig.snap(state); };
  const resume = () => { mode = 'play'; hud.show(null); input.clear(); };
  const setMuted = m => { muted = m; store.set('cg-muted', m ? '1' : '0'); audio?.setMuted(m); };
  const pause = () => { if (mode !== 'play') return; mode = 'pause'; input.clear(); menu(); };
  const menu = () => hud.pause([
    ['Carry on', resume], ['Back to the last moonflower', () => { resume(); if (sim.mode === 'play') { sim.respawn(); } }], ['Start again', restart],
    [muted ? 'Sound: off' : 'Sound: on', () => { setMuted(!muted); menu(); }],
    [q === 'high' ? 'Picture: best' : 'Picture: faster', () => { store.set('cg-quality', q === 'high' ? 'low' : 'high'); const u = new URL(location.href); u.searchParams.delete('q'); location.href = u; }],
  ]);
  if (!test) { addEventListener('blur', pause); document.addEventListener('visibilitychange', () => document.hidden && pause()); }
  bus.addEventListener('respawn', () => { fade = 1; fill(1); rig.snap(state); });
  bus.addEventListener('zone', e => { if (mode === 'play') hud.zone(e.detail.name); });
  bus.addEventListener('unwound', () => hud.hint('The spring has run down. Stand still a moment and Sorrel will wind a few turns.', 4200));
  bus.addEventListener('checkpoint', () => { if (sim.cp > 0 && !hinted.has('cp')) { hinted.add('cp'); hud.hint('The garden will remember you here.', 2600); } });

  const slot = new THREE.Vector3(), from = new THREE.Vector3(), tmp = new THREE.Vector3();
  const slotNode = world.group?.getObjectByName?.('letter_slot');
  const node = n => world.group?.getObjectByName?.(n), hand = node('hand_minute'), hour = node('hand_hour'), flap = node('slot_flap'), wheel = node('window_gear');
  const rest = [hand?.rotation.z || 0, hour?.rotation.z || 0]; // 5:59, where time stopped
  const clockwork = () => { // the letter lands, the flap lifts, and the clock finally ticks over to six
    const u = sim.mode === 'win' ? winT : 0, k = clamp((u - POST - 0.5) / 0.35, 0, 1), e = k ? 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2 : 0;
    if (hand) hand.rotation.z = rest[0] * (1 - e); if (hour) hour.rotation.z = rest[1] + (-Math.PI - (rest[1] > 0 ? rest[1] - TAU : rest[1])) * e;
    if (flap) flap.rotation.x = -0.9 * clamp((u - POST + 0.45) / 0.2, 0, 1) * clamp((POST + 0.4 - u) / 0.25, 0, 1);
    if (wheel) wheel.rotation.z = -Math.max(0, u - POST - 0.5) * 0.8;
  };
  const POST = 2.9; // seconds after arriving that the letter drops in
  const finale = dt => {
    prevWinT = winT; winT += dt; const u = winT;
    if (slotNode) slotNode.getWorldPosition(slot); else place(301, 22.3, -1.5, slot);
    const k = clamp((u - 1.3) / (POST - 1.3), 0, 1), s = k * k * (3 - 2 * k);
    letter.visible = u > 0.9 && u < POST + 0.05;
    if (letter.visible) {
      place(state.x + 0.3, state.y + 0.75 + Math.min(1, (u - 0.9) / 0.4) * 0.55, 0.35, from);
      letter.position.lerpVectors(from, slot, s); letter.position.y += Math.sin(Math.PI * s) * 1.1;
      letter.rotation.set(0, heading(state.x) + s * TAU, Math.sin(u * 5) * 0.12 * (1 - s)); letter.scale.setScalar(Math.min(1, (u - 0.9) * 4) * (1 - 0.35 * s));
    }
    if (u >= POST && !winSent) { winSent = true; emit('win', { x: LEVEL.goal[0], y: LEVEL.goal[1] }); }
    const m = clamp((u - POST) / 8, 0, 1); if (u > POST && state.morning !== 1) morning(m * m * (3 - 2 * m));
    if (u > POST + 8.6 && prevWinT <= POST + 8.6) {
      const s1 = Math.round(sim.playTime);
      mode = 'end'; hud.end(`${sim.got} of ${LEVEL.cogs.length} dew-cogs, ${sim.bops} of ${LEVEL.snags.length} Snags set free, ${Math.floor(s1 / 60)}:${String(s1 % 60).padStart(2, '0')}`, [['Play again', restart]]);
    }
  };

  const still = { move: 0, sprint: false, jump: false };
  const frame = (dt, draw = true) => {
    dt = clamp(dt, 0, 0.1); clock += dt;
    const inp = input.read();
    for (const a of input.takeMenu()) {
      if (a === 'mute') setMuted(!muted);
      else if (mode === 'title') { if (a === 'jump' || a === 'confirm') { start(); break; } }
      else if (mode === 'play') { if (a === 'pause') { if (sim.mode === 'play') pause(); break; } }
      else if (a === 'pause' && mode === 'pause') { resume(); break; }
      else { const was = mode; hud.nav(a === 'jump' ? 'confirm' : a); if (mode !== was) break; }
    }
    const run = mode !== 'pause';
    if (run) {
      acc += dt; let press = mode === 'play' && acc >= STEP ? input.takePress() : false; if (mode !== 'play') input.takePress();
      while (acc >= STEP) { sim.step(mode === 'play' ? inp : still, press); press = false; acc -= STEP; }
      const before = state.mode; fill(acc / STEP);
      if (sim.mode === 'win' && mode !== 'title') finale(dt);
      if (before !== 'win' && sim.mode === 'win') hud.clear();
    }
    const v = run ? dt : 0;
    if (mode === 'title') rig.title(clock, state); else if (sim.mode === 'win') { if (run) rig.win(winT, state, LEVEL.goal); } else rig.update(v, state);
    if (sim.mode === 'fallen') fade = Math.min(1, fade + v / 0.45); else fade = Math.max(0, fade - v / 0.6);
    dim += ((mode === 'pause' ? 1 : 0) - dim) * Math.min(1, dt * 8);
    if (mode === 'play') for (const [i, h] of LEVEL.hints.entries()) if (!hinted.has(i) && sim.mode === 'play' && state.x > h.x && state.x < h.x + 14) { hinted.add(i); hud.hint(h.text); }
    hud.update(sim.spring, sim.unwound, sim.got, LEVEL.cogs.length); if (mode === 'play' && sim.mode === 'win') hud.el.querySelector('.play').classList.remove('on');
    if (!draw) return;
    hero.object.visible = !(sim.inv > 0 && sim.hurt <= 0 && sim.mode === 'play' && Math.sin(clock * 40) > 0.55);
    if (run) {
      place(state.x, state.y, 0, hero.object.position); hero.object.rotation.y = heading(state.x); // hero.js may turn it further
      safe('hero', () => hero.update(v, state)); safe('world', () => world.update(v, state.time, state)); actors.update(sim, state.time, acc / STEP); clockwork();
      if (alive) safe('alive', () => alive.update(v, state.time, state, camera));
    }
    if (audio) safe('audio', () => audio.update(dt, state));
    const g = post.grade; g.fade.value = fade * fade * (3 - 2 * fade); g.dim.value = dim; g.time.value = clock; post.setFocus(rig.focus);
    const cx = rig.f.x.v, cave = clamp((cx - 188) / 14, 0, 1) * clamp((244 - cx) / 12, 0, 1); post.grade.cave.value = cave; renderer.toneMappingExposure = 1.15 - 0.33 * cave * cave * (3 - 2 * cave); // the Under-Roots are dimmer, so the flowers glow
    renderer.shadowMap.autoUpdate = shadowEvery === 1 || drawn++ % shadowEvery === 0;
    renderer.info.reset(); post.render(dt);
  };
  renderer.info.autoReset = false;

  // Draw the whole level once, out of sight, so nothing has to be prepared mid-run.
  fill(1); morning(0); hud.loading('Dusting the petals\u2026'); await new Promise(r => setTimeout(r, 30));
  const pose = { ...state };
  letter.visible = true; actors.group.traverse(o => { o.userData.v = o.visible; o.visible = true; }); // the letter and the Snag flowers too, or they stutter on first sight
  for (let x = 0; x <= 300; x += 20) { pose.x = x; pose.y = x > 245 ? (x - 245) * 0.36 : 1; rig.snap(pose); post.render(0); if (x % 60 === 0) await new Promise(r => setTimeout(r, 0)); }
  place(300, 21, 0.3, letter.position); pose.x = 298; pose.y = 20; rig.snap(pose); post.render(0); morning(1); post.render(0); morning(0);
  letter.visible = false; actors.group.traverse(o => { o.visible = o.userData.v; });
  rig.snap(state); rig.title(0, state);

  const api = window.__game = {
    ready: true, THREE, Sim, STEP, LEVEL, sim, state, input, rig, camera, scene, renderer, post, pacer, quality: q, world, hero, alive, audio, actors, frame, start, restart, pause, resume, morning, manual: opt.has('manual'), broken, frames: [], slow: [],
    get mode() { return mode; }, get winT() { return winT; }, get fade() { return fade; },
  };
  hud.ready();
  let last = null;
  renderer.setAnimationLoop(ts => {
    const dt = last === null ? 0 : (ts - last) / 1000; last = ts;
    if (api.manual) return;
    if (api.record) { api.frames.push(ts); if (dt > 0.034) api.slow.push([Math.round(dt * 1000), Math.round(sim.x), +sim.t.toFixed(1), mode]); }
    if (!test && mode === 'play' && sim.mode === 'play') pacer.frame(dt * 1000);
    api.onframe?.(); frame(dt);
  });
  return api;
}
