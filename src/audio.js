// The Hollow Hours: sound. initAudio(bus) -> {start(), update(dt,state), setMuted(b)}.
// Nothing is created or played until a key has been pressed. Assets are built by tools/audio_build.py.
const DIR = new URL('../assets/audio/', import.meta.url);
const ONESHOTS = ['step1','step2','step3','step4','step5','step6','jump','land','cog','bop','hurt',
  'checkpoint','wound','unwound','win','springtick','m_finale'];
const MUSIC = ['m_pad','m_plucks','m_melody','m_ticks','m_cave'];
const LOOPS = [...MUSIC, 'a_garden', 'a_waterfall', 'a_cave', 'flutter'];
const MIX = {            // pad plucks melody ticks cave | garden caveAir
  landing: [1, .5, .8, .3, 0, 1, 0],
  village: [.9, 1, 1, .7, 0, .9, 0],
  can:     [1, .8, .85, .45, 0, .8, 0],
  cave:    [0, 0, 0, 0, 1, .06, 1],
  ladder:  [1, 1, 1, 1, 0, 1, 0],
};
const COG_STEPS = [0, 2, 4, 7, 9, 12, 14, 16];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function zoneKey(zone, x = 0) {
  const n = String((zone && zone.name) || (typeof zone === 'string' ? zone : ''));
  if (/cave|root/i.test(n)) return 'cave';
  if (/pour|can|water/i.test(n)) return 'can';
  if (/ladder|clock|climb/i.test(n)) return 'ladder';
  if (/pot|village/i.test(n)) return 'village';
  if (/land/i.test(n)) return 'landing';
  return x < 60 ? 'landing' : x < 125 ? 'village' : x < 185 ? 'can' : x < 245 ? 'cave' : 'ladder';
}

export function initAudio(bus, opts = {}) {
  let ctx = opts.context || null, wanted = true, keyed = false, muted = false, ready = false;
  let out, master, music, duck, amb, sfx, flutterSrc = null, flutterGain = null;
  const buf = {}, layer = {}, played = {}, bytes = {};
  const hero = { x: 0, y: 0, spring: 1, action: 'idle' };
  let zone = 'landing', applied = '', won = 0, lastCog = -9, combo = 0, lastStep = -1, nextTick = 0, tock = 0, finale = null;
  let manifest = null, warned = false;
  const warn = e => { if (!warned) { warned = true; console.warn('audio unavailable:', e && e.message || e); } };

  // fetch (silently) straight away so the first key press is answered quickly
  const fetched = (async () => {
    manifest = await (await fetch(new URL('manifest.json', DIR))).json();
    await Promise.all([...ONESHOTS, ...LOOPS].map(async n => {
      const r = await fetch(new URL(n + '.ogg', DIR));
      if (!r.ok) throw new Error(n + '.ogg ' + r.status);
      bytes[n] = await r.arrayBuffer();
    }));
  })().catch(warn);

  const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
  const ramp = (p, v, tau, when = ctx.currentTime) => p.setTargetAtTime(v, when, tau);

  function graph() {
    out = gain(muted ? 0 : 1, ctx.destination);
    // ceiling: transparent below 0.6, never above 0.84 (-1.5 dBFS)
    const shaper = ctx.createWaveShaper(), curve = new Float32Array(4097);
    for (let i = 0; i < curve.length; i++) {
      const v = i / 2048 - 1, a = Math.abs(v);
      curve[i] = a <= .6 ? v : Math.sign(v) * (.6 + .24 * Math.tanh((a - .6) / .24));
    }
    shaper.curve = curve; shaper.connect(out);
    const trim = gain(0.766, shaper);                 // cancels the compressor's built-in make-up gain
    const lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -4; lim.knee.value = 0; lim.ratio.value = 20;
    lim.attack.value = .003; lim.release.value = .2; lim.connect(trim);
    master = gain(1, lim);
    duck = gain(1, master); music = gain(1, duck);
    amb = gain(1, master); sfx = gain(1, master);
  }

  function loopSource(name, dest, when) {
    const s = ctx.createBufferSource(), pad = manifest.pad;
    s.buffer = buf[name]; s.loop = true;
    s.loopStart = pad; s.loopEnd = pad + manifest.loops[name];
    s.connect(dest); s.start(when, pad);
    return s;
  }

  let booting = null;
  function boot() {
    if (booting) return booting;
    try {
      if (!ctx) ctx = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' });
      graph();
    } catch (e) { warn(e); return (booting = Promise.resolve()); }
    booting = fetched.then(async () => {
      await Promise.all(Object.keys(bytes).map(async n => { buf[n] = await ctx.decodeAudioData(bytes[n].slice(0)); }));
      const when = ctx.currentTime + (opts.context ? 0 : .1), m = MIX[zone];
      // every music layer starts on the same sample, so they stay locked for good
      MUSIC.forEach((n, i) => { layer[n] = gain(m[i], music); loopSource(n, layer[n], when); });
      layer.a_garden = gain(m[5], amb); loopSource('a_garden', layer.a_garden, when);
      layer.a_cave = gain(m[6], amb); loopSource('a_cave', layer.a_cave, when);
      layer.a_waterfall = gain(0, amb);
      layer.fallPan = ctx.createStereoPanner(); layer.fallPan.connect(layer.a_waterfall);
      loopSource('a_waterfall', layer.fallPan, when);
      applied = zone; nextTick = when; ready = true;
    }).catch(warn);
    return booting;
  }

  function start() {
    wanted = true;
    if (opts.context) return boot();
    if (keyed || (navigator.userActivation && navigator.userActivation.hasBeenActive)) {
      const p = boot(); if (ctx && ctx.state === 'suspended') ctx.resume(); return p;
    }
  }
  if (!opts.context && typeof window !== 'undefined') {
    window.addEventListener('keydown', () => { keyed = true; if (wanted) start(); }, true);
  }

  // one-shot, panned and attenuated by where it happened relative to Sorrel
  function play(name, { vol = 1, rate = 1, x, y, when } = {}) {
    if (!ready || !buf[name]) return null;
    const s = ctx.createBufferSource(); s.buffer = buf[name]; s.playbackRate.value = rate;
    const dx = x === undefined ? 0 : x - hero.x, dy = y === undefined ? 0 : y - hero.y;
    const g = gain(vol / (1 + Math.max(0, Math.hypot(dx, dy) - 3) / 8));
    const p = ctx.createStereoPanner(); p.pan.value = clamp(dx / 9, -.85, .85);
    s.connect(g).connect(p).connect(sfx); s.start(when || ctx.currentTime);
    played[name] = (played[name] || 0) + 1;
    return s;
  }
  function dip(level, hold, rel = .6) {
    const t = ctx.currentTime;
    duck.gain.cancelScheduledValues(t);
    ramp(duck.gain, level, .04, t); ramp(duck.gain, 1, rel, t + hold);
  }
  function flutter(on) {
    if (!ready || !!flutterSrc === on) return;
    if (on) {
      flutterGain = gain(0, sfx); ramp(flutterGain.gain, .55, .05);
      flutterSrc = loopSource('flutter', flutterGain, ctx.currentTime);
      played.flutter = (played.flutter || 0) + 1;
    } else {
      ramp(flutterGain.gain, 0, .04); flutterSrc.stop(ctx.currentTime + .3); flutterSrc = null;
    }
  }
  function endFinale() {
    won = 0; applied = '';
    if (finale) { try { finale.stop(); } catch {} finale = null; }
    ramp(music.gain, 1, .8);
  }

  const on = {
    step(d) {
      let i = Math.floor(Math.random() * 5); if (i >= lastStep) i++; lastStep = i;
      play('step' + (i % 6 + 1), { ...d, vol: .55 + Math.random() * .2, rate: .94 + Math.random() * .12 });
    },
    jump(d) { play('jump', { ...d, vol: .7, rate: .96 + Math.random() * .08 }); },
    flutter() { flutter(true); },
    land(d) { flutter(false); play('land', { ...d, vol: .75 }); },
    cog(d) {
      combo = ctx.currentTime - lastCog < 1.3 ? Math.min(combo + 1, COG_STEPS.length - 1) : 0;
      lastCog = ctx.currentTime;
      play('cog', { ...d, vol: .7, rate: 2 ** (COG_STEPS[combo] / 12) });
    },
    bop(d) { flutter(false); play('bop', { ...d, vol: .9 }); dip(.7, .3); },
    hurt(d) { flutter(false); play('hurt', { ...d, vol: .9 }); dip(.45, .35); },
    checkpoint(d) { play('checkpoint', { ...d, vol: .85 }); dip(.55, 1.1); },
    wound(d) { play('wound', { ...d, vol: .8 }); dip(.7, .8); },
    unwound(d) { flutter(false); play('unwound', { ...d, vol: .9 }); dip(.25, 2, 1); },
    zone(d) { const z = d.zone || d.name; if (z) zone = zoneKey(z, d.x); },
    win(d) {
      if (won) return;
      flutter(false); won = ctx.currentTime;
      play('win', { ...d, vol: .8 });
      ramp(music.gain, 0, .25); ramp(duck.gain, 1, .1);
      finale = ctx.createBufferSource(); finale.buffer = buf.m_finale;
      finale.connect(duck); finale.start(ctx.currentTime + 1);
      // the finale bypasses `music` (faded out) and rings over the garden
      played.m_finale = (played.m_finale || 0) + 1;
    },
  };
  for (const type in on) bus.addEventListener(type, e => {
    if (!ready || (!opts.context && ctx.state !== 'running')) return;
    try { on[type](e.detail || {}); } catch (err) { warn(err); }
  });

  function update(dt, state) {
    if (!state) return;
    hero.x = state.x || 0; hero.y = state.y || 0;
    hero.spring = state.spring ?? 1; hero.action = state.action;
    zone = zoneKey(state.zone, hero.x);
    if (!ready) return;
    const t = ctx.currentTime;
    if (won && state.action !== 'win' && t - won > 1 && hero.x < 285) endFinale();
    if (zone !== applied) {
      const m = MIX[zone];
      [...MUSIC, 'a_garden', 'a_cave'].forEach((n, i) => ramp(layer[n].gain, m[i], 1.1));
      applied = zone;
    }
    // the waterfall is a place (the Pouring Can, about x 155): it swells and pans as Sorrel nears it
    const near = clamp(1 - Math.abs(hero.x - 155) / 45, 0, 1);
    ramp(layer.a_waterfall.gain, near * near * .45, .25);
    ramp(layer.fallPan.pan, clamp((155 - hero.x) / 30, -.7, .7), .25);

    flutter(state.action === 'flutter');

    // Sorrel's own mainspring: faster and louder as it runs down
    const s = clamp(hero.spring, 0, 1);
    if (s < .75 && !won && state.action !== 'unwound' && state.action !== 'win') {
      if (nextTick < t) nextTick = t + .02;
      while (nextTick < t + .12) {
        play('springtick', { when: nextTick, vol: .15 + .6 * (.75 - s) / .75, rate: (tock ^= 1) ? 1 : .82 });
        nextTick += .18 + 1.0 * s;
      }
    }
  }

  return {
    start, update,
    setMuted(b) { muted = !!b; if (out) ramp(out.gain, muted ? 0 : 1, .02); },
    debug: { get ctx() { return ctx; }, get ready() { return ready; }, get zone() { return zone; }, buf, played },
  };
}
