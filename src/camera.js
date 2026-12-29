// The camera rides its own curve: a table of shots along the level, blended smoothly.
// It never uses lookAt on the hero. Its angle comes from the curve and is held still while Sorrel is in the air,
// so a jump only ever slides the picture, never turns it.
import * as THREE from 'three';
import { place, heading } from './track.js';

// x, yaw (negative = from behind, looking ahead), pitch (looking down), distance, lift (aim above the feet), ahead
const SHOTS = [
  [-10, -0.52, 0.17, 12.5, 1.9, 2.4], [6, -0.46, 0.17, 13.5, 1.9, 2.6], [17, -0.10, 0.13, 15, 2.0, 2.6], [30, -0.08, 0.13, 15, 2.0, 2.6],
  [39, -0.36, 0.17, 14, 1.9, 2.8], [48, -0.06, 0.13, 15, 2.0, 2.6], [56, -0.40, 0.15, 13.5, 1.9, 2.8], [66, -0.06, 0.14, 15, 2.2, 2.4],
  [76, -0.04, 0.15, 16, 2.3, 2.2], [86, -0.32, 0.17, 14.5, 2.1, 2.8], [97, -0.05, 0.14, 15.5, 2.2, 2.4], [109, -0.36, 0.17, 14, 2.0, 2.8],
  [118, -0.08, 0.13, 15.5, 2.1, 2.4], [130, 0.02, 0.10, 17.5, 2.3, 2.6], [142, -0.24, 0.12, 18.5, 2.8, 2.6], [152, 0.0, 0.11, 18, 2.2, 3.0],
  [160, 0.02, 0.11, 17, 2.1, 3.2], [172, 0.0, 0.12, 17, 2.1, 2.4], [182, -0.34, 0.16, 14, 1.9, 2.8], [192, -0.08, 0.06, 12, 1.7, 2.2],
  [201, -0.12, 0.02, 10.2, 1.55, 2.2], [214, -0.28, 0.02, 9.8, 1.6, 2.4], [226, -0.10, 0.03, 10.6, 1.7, 2.4], [235, 0.0, 0.06, 12.5, 1.8, 2.4],
  [246, -0.12, 0.05, 15, 2.6, 1.8], [256, -0.05, 0.06, 16, 3.0, 1.0], [266, 0.0, 0.08, 16.5, 2.8, 1.6], [280, -0.06, 0.10, 17, 2.7, 2.2],
  [292, -0.16, 0.08, 18, 3.0, 2.2], [302, -0.12, 0.08, 18, 3.4, 1.0],
];
const CLOSE = 0.72; // Sorrel should fill about a sixth of the picture height
const N = ['yaw', 'pitch', 'dist', 'lift', 'ahead'];
const ss = u => u * u * (3 - 2 * u), clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, k) => a + (b - a) * k;
function shot(x, out) {
  let i = 0; while (i < SHOTS.length - 2 && x > SHOTS[i + 1][0]) i++;
  const a = SHOTS[i], b = SHOTS[i + 1], u = ss(clamp((x - a[0]) / (b[0] - a[0]), 0, 1));
  for (let k = 0; k < 5; k++) out[N[k]] = lerp(a[k + 1], b[k + 1], u);
  out.lift *= CLOSE; out.ahead *= CLOSE; // the aim point moves in with the camera, or Sorrel slides off the bottom
  return out;
}
// Critically damped follow, exact for any frame time.
class Follow {
  constructor(v = 0) { this.v = v; this.d = 0; }
  to(target, time, dt) {
    const w = 2 / time, e = Math.exp(-w * dt), c = this.v - target, t = (this.d + w * c) * dt;
    this.d = (this.d - w * t) * e; this.v = target + (c + t) * e; return this.v;
  }
  set(v) { this.v = v; this.d = 0; }
}

export function createCamera(aspect) {
  const cam = new THREE.PerspectiveCamera(34, aspect, 0.3, 900);
  const f = { x: new Follow(), y: new Follow(), yaw: new Follow(), pitch: new Follow(), dist: new Follow(14), lift: new Follow(2), ahead: new Follow() };
  const sh = {}, target = new THREE.Vector3(), dir = new THREE.Vector3(), e = new THREE.Euler(0, 0, 0, 'YXZ');
  let groundY = 0, hold = { yaw: 0, pitch: 0 }, air = 0;
  const apply = (px, py, yaw, pitch, dist) => {
    place(px, py, 0, target);
    dir.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    cam.position.copy(target).addScaledVector(dir, dist);
    e.set(-pitch, yaw, 0); cam.quaternion.setFromEuler(e); cam.updateMatrixWorld();
  };
  const api = {
    camera: cam, focus: 14, f,
    snap(s) {
      shot(s.x, sh); groundY = s.y; air = 0;
      hold.yaw = sh.yaw + heading(s.x); hold.pitch = sh.pitch;
      f.x.set(s.x); f.y.set(s.y); f.yaw.set(hold.yaw); f.pitch.set(sh.pitch); f.dist.set(sh.dist); f.lift.set(sh.lift); f.ahead.set(sh.ahead * s.facing);
      api.update(0, s);
    },
    // s: the interpolated hero state
    update(dt, s) {
      shot(s.x, sh);
      if (s.grounded) { groundY = s.y; air = 0; } else {
        air += dt;
        if (s.y < groundY) groundY = s.y;                               // falling: come along
        if (s.y > groundY + 2.9) groundY = s.y - 2.9;                   // carried above a normal jump
      }
      if (s.grounded || s.mode !== 'play') { hold.yaw = sh.yaw + heading(s.x); hold.pitch = sh.pitch; }
      else { hold.yaw = f.yaw.v; hold.pitch = f.pitch.v; f.yaw.d *= Math.exp(-14 * dt); f.pitch.d *= Math.exp(-14 * dt); }
      f.yaw.to(hold.yaw, 1.5, dt); f.pitch.to(hold.pitch, 1.5, dt);
      f.dist.to(sh.dist, 1.6, dt); f.lift.to(sh.lift, 1.2, dt);
      f.ahead.to(sh.ahead * s.facing + s.vx * 0.16, 1.1, dt);
      f.x.to(s.x, 0.16, dt);
      f.y.to(groundY + (s.y - groundY) * 0.22, s.y < groundY + 0.01 && !s.grounded ? 0.28 : 0.55, dt);
      // Tall or narrow windows step back so the way ahead stays in view.
      const fit = Math.max(1, 1.6 / cam.aspect), d = f.dist.v * fit * CLOSE;
      apply(f.x.v + f.ahead.v, f.y.v + f.lift.v, f.yaw.v, f.pitch.v, d);
      api.focus = d;
      return cam;
    },
    // Title: a slow drift. t in seconds.
    title(t, s) {
      const y = -0.5 + Math.sin(t * 0.11) * 0.1;
      apply(s.x - 2.6, s.y + 2.3 + Math.sin(t * 0.17) * 0.15, y + heading(s.x), 0.1, 12.5); api.focus = 12.5;
    },
    // Finale: from wherever the play camera was, out and round to look back along the garden. u = seconds since winning.
    win(u, s, goal) {
      const h = heading(goal[0]);
      const keys = [ // time, x, y, yaw, pitch, dist
        [0, f.x.v + f.ahead.v, f.y.v + f.lift.v, f.yaw.v, f.pitch.v, f.dist.v],
        [2.2, goal[0] + 0.4, goal[1] + 2.4, h - 0.22, 0.03, 9.5],
        [6.5, goal[0] - 1, goal[1] + 3.2, h + 0.30, 0.07, 17],
        [12.5, goal[0] - 7, goal[1] + 1.4, h + 0.62, 0.13, 34],
        [40, goal[0] - 8, goal[1] + 1.4, h + 0.74, 0.14, 38],
      ];
      let i = 0; while (i < keys.length - 2 && u > keys[i + 1][0]) i++;
      const K = j => keys[clamp(j, 0, keys.length - 1)], a = K(i - 1), b = K(i), c = K(i + 1), d = K(i + 2), D = c[0] - b[0], k = clamp((u - b[0]) / D, 0, 1);
      const v = n => { // time-aware Hermite, starts and ends at rest
        const m = (p, q, r) => (p === q || q === r) ? 0 : 0.5 * ((q[n] - p[n]) / (q[0] - p[0]) + (r[n] - q[n]) / (r[0] - q[0]));
        const m0 = m(a, b, c) * D, m1 = m(b, c, d) * D, k2 = k * k, k3 = k2 * k;
        return (2 * k3 - 3 * k2 + 1) * b[n] + (k3 - 2 * k2 + k) * m0 + (3 * k2 - 2 * k3) * c[n] + (k3 - k2) * m1;
      };
      apply(v(1), v(2), v(3), v(4), v(5)); api.focus = Math.min(v(5), 18);
    },
  };
  return api;
}
