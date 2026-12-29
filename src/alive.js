// Everything that breathes behind the play: sky, cloud sea, wind, plants, wildlife, air, water, moonflowers.
// Deterministic from t; the only memory is what Sorrel did (trail, who is following, which flowers woke).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { U, updateWind, windAt, ASSET } from './alive/wind.js';
import { patchCloudShadows, cloudShadow } from './alive/shadows.js';
import { loadTerrain } from './alive/terrain.js';
import { buildSky } from './alive/sky.js';
import { buildPlants } from './alive/plants.js';
import { buildAir } from './alive/air.js';
import { buildMagic } from './alive/magic.js';
import { buildWildlife } from './alive/wildlife.js';
import { buildWater } from './alive/water.js';
export { windAt, WIND_GLSL, BEND_GLSL, U as windUniforms } from './alive/wind.js';

patchCloudShadows();   // before any material compiles

const bin = async n => { const r = await fetch(ASSET(n)); if (!r.ok) throw new Error(`${n} missing`); return new Uint8Array(await r.arrayBuffer()); };
const PARTS = [buildAir, buildMagic, buildWildlife, buildWater];

export async function buildAlive(scene, LEVEL, q = 'high') {
  const group = new THREE.Group(); group.name = 'alive'; scene.add(group);
  const [map, vol, kit, terrain] = await Promise.all([
    bin('alive_map.bin'), bin('alive_noise.bin'),
    new GLTFLoader().loadAsync(ASSET('alive_plants.glb')).then(g => { const o = {}; g.scene.traverse(m => { if (m.isMesh) o[m.userData.name || m.name] = m.geometry; }); return o; }).catch(() => (console.warn('[alive] alive_plants.glb missing: lawn only'), null)),
    loadTerrain(['island_s', 'island_m', 'island_l']),
  ]);
  const t2 = new THREE.DataTexture(map, 512, 512); t2.wrapS = t2.wrapT = THREE.RepeatWrapping; t2.magFilter = THREE.LinearFilter; t2.minFilter = THREE.LinearMipmapLinearFilter; t2.generateMipmaps = true; t2.needsUpdate = true; U.uMap.value = t2;
  const t3 = new THREE.Data3DTexture(vol, 96, 96, 96); t3.format = THREE.RGFormat; t3.wrapS = t3.wrapT = t3.wrapR = THREE.RepeatWrapping; t3.magFilter = THREE.LinearFilter; t3.minFilter = THREE.LinearMipmapLinearFilter; t3.generateMipmaps = true; t3.needsUpdate = true; U.uVol.value = t3;

  const sky = buildSky(group, q), plants = buildPlants(group, LEVEL, q, terrain, kit), ctx = { group, scene, LEVEL, q, plants, terrain };
  const parts = []; for (const f of PARTS) parts.push(await f(ctx));

  const A = [new THREE.Color(1, 0.60, 0.32), new THREE.Color(1, 0.90, 0.74)], B = [new THREE.Color(0.50, 0.47, 0.74), new THREE.Color(0.55, 0.72, 1.0)], H = [new THREE.Color(0.86, 0.56, 0.52), new THREE.Color(0.80, 0.88, 0.96)];
  let sunLight = null; const d = new THREE.Vector3();
  const findSun = () => { sunLight = null; scene.traverse(o => { if ((o.isDirectionalLight || o.isSunLight) && (!sunLight || o.intensity > sunLight.intensity)) sunLight = o; }); };
  const setMorning = k => {
    U.uMorning.value = k; U.uSunCol.value.lerpColors(A[0], A[1], k); U.uSkyCol.value.lerpColors(B[0], B[1], k); U.uHaze.value.lerpColors(H[0], H[1], k); cloudShadow[1] = 0.55 - 0.15 * k;
    if (!sunLight) findSun(); // the sky's sun keeps the side of the scene's light, but stays low and in view
    let az = -0.42; if (sunLight?.target) { d.copy(sunLight.position).sub(sunLight.target.position); az = Math.min(-0.30, Math.max(-0.47, Math.atan2(d.x, -d.z))); }
    const el = 0.135 + 0.30 * k; U.uSun.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)); sky.touch();
    if (!scene.fog) { scene.fog = new THREE.FogExp2(0xffffff, 0.0035); api.ownFog = true; } if (api.ownFog) { scene.fog.color.copy(U.uHaze.value); scene.fog.density = 0.0035 - 0.0017 * k; }
    for (const p of parts) p.setMorning?.(k);
  };
  const api = {
    group, plants, sky, parts,
    update(dt, t, hero, camera) {
      updateWind(t, hero); cloudShadow[0] = t; sky.update(); plants.update(t);
      for (let i = 0; i < parts.length; i++) parts[i].update(dt, t, hero, camera);
    },
    setMorning,
  };
  updateWind(0, null); setMorning(0);
  return api;
}
