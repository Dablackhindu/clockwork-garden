// Heights of the island tops, read from the real kit when it is there, so plants stand on the ground and not in it.
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import * as THREE from 'three';
import { ASSET } from './wind.js';
export const NOMINAL = { island_s: 8, island_m: 16, island_l: 28 };
// Ant roads: island id, from x, to x, z (island space). The plants keep off them.
export const ANT_ROADS = [['land1', -7, 5, 1.62], ['vil1', -2, 10, 1.66], ['can3', -6, 5, 1.6], ['cave1', -4, 7, 1.5]];
const CELL = 0.1, NX = 320, NZ = 120;

// Geometry only: textures are dropped before parsing, because world.js already loads them.
export async function geometryOnly(name) {
  const r = await fetch(ASSET(name)); if (!r.ok) throw new Error(`${name} missing`);
  const b = await r.arrayBuffer(), v = new DataView(b), n = v.getUint32(12, true), j = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 20, n)));
  delete j.materials; delete j.textures; delete j.images; delete j.samplers; for (const m of j.meshes) for (const p of m.primitives) { delete p.material; delete p.extensions?.KHR_materials_variants; }
  const drop = e => !/^(KHR_materials|KHR_texture|EXT_texture)/.test(e); for (const k of ['extensionsUsed', 'extensionsRequired']) if (j[k]) j[k] = j[k].filter(drop);
  let s = JSON.stringify(j); const raw = new TextEncoder().encode(s), pad = (4 - raw.length % 4) % 4, rest = new Uint8Array(b, 20 + n), out = new Uint8Array(20 + raw.length + pad + rest.length), o = new DataView(out.buffer);
  out.set(new Uint8Array(b, 0, 12)); o.setUint32(8, out.length, true); o.setUint32(12, raw.length + pad, true); o.setUint32(16, 0x4E4F534A, true); out.set(raw, 20); out.fill(32, 20 + raw.length, 20 + raw.length + pad); out.set(rest, 20 + raw.length + pad);
  const l = new GLTFLoader(); l.setMeshoptDecoder(MeshoptDecoder); return (await l.parseAsync(out.buffer, '')).scene;
}
function raster(root) {
  const H = new Float32Array(NX * NZ).fill(-99), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  root.updateMatrixWorld(true);
  root.traverse(m => {
    if (!m.isMesh) return; const P = m.geometry.attributes.position, I = m.geometry.index, n = I ? I.count : P.count;
    for (let i = 0; i < n; i += 3) {
      const id = k => I ? I.getX(i + k) : i + k;
      a.fromBufferAttribute(P, id(0)).applyMatrix4(m.matrixWorld); b.fromBufferAttribute(P, id(1)).applyMatrix4(m.matrixWorld); c.fromBufferAttribute(P, id(2)).applyMatrix4(m.matrixWorld);
      const D = (b.z - c.z) * (a.x - c.x) + (c.x - b.x) * (a.z - c.z); if (Math.abs(D) < 1e-9 || Math.max(a.y, b.y, c.y) < -2.5) continue;
      const x0 = Math.max(0, Math.ceil(Math.min(a.x, b.x, c.x) / CELL + NX / 2)), x1 = Math.min(NX - 1, Math.floor(Math.max(a.x, b.x, c.x) / CELL + NX / 2)), z0 = Math.max(0, Math.ceil(Math.min(a.z, b.z, c.z) / CELL + NZ / 2)), z1 = Math.min(NZ - 1, Math.floor(Math.max(a.z, b.z, c.z) / CELL + NZ / 2));
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
        const px = (x - NX / 2) * CELL, pz = (z - NZ / 2) * CELL, u = ((b.z - c.z) * (px - c.x) + (c.x - b.x) * (pz - c.z)) / D, w = ((c.z - a.z) * (px - c.x) + (a.x - c.x) * (pz - c.z)) / D;
        if (u < -0.001 || w < -0.001 || u + w > 1.001) continue; const y = u * a.y + w * b.y + (1 - u - w) * c.y, q = z * NX + x; if (y > H[q]) H[q] = y;
      }
    }
  });
  return H;
}
// height(kind, lx, lz) in the island's own space: a number, or null where there is no safe ground.
export async function loadTerrain(kinds) {
  const maps = {}, missing = [];
  await Promise.all(kinds.map(async k => { try { maps[k] = raster(await geometryOnly(`${k}.glb`)); } catch { missing.push(k); } }));
  if (missing.length) console.warn(`[alive] no ${missing.join(', ')} yet: plants stand on flat ground`);
  const at = (H, x, z) => { const i = Math.round(x / CELL + NX / 2), j = Math.round(z / CELL + NZ / 2); return i < 0 || j < 0 || i >= NX || j >= NZ ? -99 : H[j * NX + i]; };
  return (kind, x, z) => {
    const w = NOMINAL[kind]; if (!w) return null; const H = maps[kind];
    if (!H) { const ex = w / 2 - 0.35 - 0.5 * Math.abs(Math.sin(z * 1.3 + w)), ez = 4.1 - 0.4 * Math.sin(x * 0.8 + w); return Math.abs(x) < ex && Math.abs(z) < ez && (Math.abs(x) - ex + 2 < 0 || Math.abs(z) - ez + 2 < 0 || Math.hypot(Math.abs(x) - ex + 2, Math.abs(z) - ez + 2) < 2) ? 0 : null; }
    const y = at(H, x, z); if (y < -1.4) return null; const e = 0.22; // reject cliffs and the very lip
    let lo = y; for (const [i, j] of [[e, 0], [-e, 0], [0, e], [0, -e]]) lo = Math.min(lo, at(H, x + i, z + j)); return y - lo > 0.35 ? null : (y + lo) / 2 ;
  };
}
