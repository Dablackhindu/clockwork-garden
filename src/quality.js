// Which picture this visitor gets, and which files go with it.
//   low  = the light world in assets/lite (small textures, simple meshes). The default on the web.
//   high = the full world. The default on Kay's own machine (localhost); anyone can pick it in the pause menu.
const opt = new URLSearchParams(location.search), get = k => { try { return localStorage.getItem(k); } catch { return null; } };
const pick = opt.get('q') || get('cg-quality');
export const QUALITY = pick === 'low' || pick === 'high' ? pick : /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? 'high' : 'low';
const full = n => n === 'alive_plants.glb' || /\.bin$|_n\.webp$/.test(n);
export const asset = (n, dir = 'world') => new URL(`../assets/${QUALITY === 'low' && !full(n) ? 'lite/' : ''}${dir}/${n}`, import.meta.url).href;

// Steps down when the computer cannot keep up. scale = share of the full drawing size, along each side.
const STEPS = [{ scale: 1, blur: 1, smaa: 1, shadow: 1 }, { scale: 0.85, blur: 0, smaa: 1, shadow: 1 }, { scale: 0.72, blur: 0, smaa: 0, shadow: 2 }, { scale: 0.6, blur: 0, smaa: 0, shadow: 2 }, { scale: 0.5, blur: 0, smaa: 0, shadow: 3 }];
export function createPacer(gpu, apply) {
  let i = QUALITY === 'low' && /intel|iris|uhd|vega|radeon\(tm\) graphics|radeon graphics|adreno|mali|swiftshader|basic render/i.test(gpu) ? 2 : 0;
  let n = 0, wait = 60, fixed = false, base = null; const list = [];
  const set = k => { i = k; apply(STEPS[i], i); wait = 30; list.length = 0; };
  set(i);
  return {
    get step() { return i; }, get gpu() { return gpu; }, set, hold() { fixed = true; },
    frame(ms) { // ms since the last drawn frame, only while playing
      if (fixed || ms > 400) return; if (wait > 0) { wait--; return; }
      list.push(ms); if (list.length < 50) return;
      const mid = list.sort((a, b) => a - b)[25]; list.length = 0;
      if (mid < 21) { base = null; n = 0; return; }                                    // about 50 a second or better: leave it
      if (base && n >= 2 && mid > base.ms * 0.93) { fixed = true; set(base.i); return; } // two steps changed nothing: the drawing is not what is slow
      if (i === STEPS.length - 1) { fixed = true; return; }
      if (!base) { base = { ms: mid, i }; n = 0; } else if (mid <= base.ms * 0.93) { base = { ms: mid, i }; n = 0; }
      n++; set(i + 1);
    },
  };
}
