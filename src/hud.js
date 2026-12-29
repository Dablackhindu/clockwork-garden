// Words and gauges over the picture.
const CSS = `
#hud,#hud *{box-sizing:border-box;margin:0}
#hud{position:fixed;inset:0;pointer-events:none;color:#fbf1dc;font-family:"Palatino Linotype",Palatino,"Book Antiqua",Georgia,serif;user-select:none;text-shadow:0 1px 10px rgba(24,20,34,.65)}
#hud .play{position:absolute;left:28px;top:24px;display:flex;align-items:center;gap:16px;opacity:0;transition:opacity .6s}
#hud .play.on{opacity:1}
#hud .gauge{width:78px;height:78px;filter:drop-shadow(0 2px 8px rgba(20,16,30,.5))}
#hud .cogs{font-size:25px;letter-spacing:.02em;display:flex;align-items:center;gap:9px;font-variant-numeric:lining-nums tabular-nums}
#hud .cogs small{opacity:.72;font-size:16px}
#hud .cogs svg{width:25px;height:25px;transition:transform .25s}
#hud .cogs.pop svg{transform:rotate(60deg) scale(1.25)}
#hud .low .ring{animation:low 1.1s ease-in-out infinite}
@keyframes low{50%{opacity:.35}}
#hud .zone{position:absolute;left:0;right:0;top:17%;text-align:center;font-size:38px;font-style:italic;opacity:0;transition:opacity 1.1s}
#hud .hint{position:absolute;left:50%;bottom:9%;transform:translate(-50%,8px);padding:11px 24px;font-size:20px;border-radius:24px;background:rgba(30,28,44,.62);opacity:0;transition:opacity .5s,transform .5s;text-shadow:none;max-width:min(720px,90vw);text-align:center}
#hud .show{opacity:1!important}#hud .hint.show{transform:translate(-50%,0)}
#hud .screen{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;opacity:0;visibility:hidden;transition:opacity .7s,visibility .7s;text-align:center;padding:24px}
#hud .screen.on{opacity:1;visibility:visible;pointer-events:auto}
#hud .title{align-items:flex-start;justify-content:flex-end;text-align:left;padding:0 6vw 9vh;background:linear-gradient(75deg,rgba(26,24,42,.62),rgba(26,24,42,.18) 48%,transparent 66%)}
#hud h1{font-weight:400;font-size:clamp(44px,7vw,108px);line-height:.98;letter-spacing:-.015em}
#hud .sub{font-size:clamp(17px,1.6vw,23px);font-style:italic;margin:16px 0 34px;max-width:31em;line-height:1.45}
#hud .ctl{display:grid;grid-template-columns:auto auto;gap:7px 20px;font-size:17px;margin-bottom:32px}
#hud .ctl b{font-weight:400;color:#ffd993}
#hud .go{font-size:23px;color:#ffe2a6}
#hud .pause{background:rgba(24,22,38,.58)}
#hud .end{justify-content:flex-end;padding-bottom:8vh;background:linear-gradient(0deg,rgba(40,28,40,.62),transparent 52%)}
#hud h2{font-weight:400;font-size:clamp(34px,4.4vw,66px);line-height:1.08;margin-bottom:12px}
#hud .stats{font-size:20px;margin-bottom:22px}
#hud button{font:inherit;font-size:22px;color:#fbf1dc;background:none;border:0;padding:8px 26px;cursor:pointer;border-radius:22px;text-shadow:inherit}
#hud button.sel{background:rgba(255,217,147,.2);color:#ffe2a6}
#hud button:focus-visible{outline:2px solid #ffd993}
@media(prefers-reduced-motion:reduce){#hud *{animation:none!important}}`;
const teeth = Array.from({ length: 10 }, (_, i) => `<rect x="10.6" y="0" width="2.8" height="5" rx=".7" transform="rotate(${i * 36} 12 12)"/>`).join('');
const COG = `<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="#e3b45c">${teeth}<path fill-rule="evenodd" d="M12 3.2a8.8 8.8 0 1 1 0 17.6 8.8 8.8 0 0 1 0-17.6Zm0 4a4.8 4.8 0 1 0 0 9.6 4.8 4.8 0 0 0 0-9.6Z"/></g><circle cx="12" cy="12" r="3.7" fill="#c9f1ff"/></svg>`;
// a clock-spring spiral, revealed along its length
let sp = ''; for (let i = 0; i <= 150; i++) { const a = i / 150 * Math.PI * 6.5, r = 5 + i / 150 * 21; sp += `${i ? 'L' : 'M'}${(40 + Math.cos(a) * r).toFixed(2)} ${(40 + Math.sin(a) * r).toFixed(2)}`; }

export function createHud(root = document.body) {
  const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
  const el = document.createElement('div'); el.id = 'hud';
  el.innerHTML = `
  <div class="play"><svg class="gauge" viewBox="0 0 80 80" role="img" aria-label="Spring"><circle cx="40" cy="40" r="36" fill="rgba(28,26,42,.58)"/>
    <circle class="ring" cx="40" cy="40" r="35" fill="none" stroke="#d9a950" stroke-width="2.4"/>
    <path d="${sp}" pathLength="100" fill="none" stroke="rgba(255,255,255,.13)" stroke-width="3" stroke-linecap="round"/>
    <path class="sp" d="${sp}" pathLength="100" stroke-dasharray="100 200" fill="none" stroke="#ffd27a" stroke-width="3.4" stroke-linecap="round"/></svg>
    <div class="cogs">${COG}<span class="n">0</span><small class="of"></small></div></div>
  <div class="zone"></div><div class="hint" role="status"></div>
  <div class="screen title on"><h1>Clockwork<br>Garden</h1>
    <p class="sub">Time stopped here one dawn. Sorrel carries the last letter, and the first minute of morning is inside it.</p>
    <div class="ctl"><b>Arrows or A, D</b><span>Run</span><b>Space</b><span>Jump. Hold as you fall to flutter</span><b>Shift</b><span>Sprint</span><b>Esc</b><span>Pause</span></div>
    <p class="go">Winding up&hellip;</p></div>
  <div class="screen pause" role="dialog" aria-label="Paused"><h2>Paused</h2><div class="menu"></div></div>
  <div class="screen end"><h2>Good morning, garden.</h2><p class="stats"></p><div class="menu"></div></div>`;
  root.append(el);
  const $ = s => el.querySelector(s), play = $('.play'), gauge = $('.gauge'), sp1 = $('.sp'), n = $('.n'), of = $('.of'), cogs = $('.cogs'), zone = $('.zone'), hint = $('.hint');
  let tz, th, last = {}, sel = 0, items = [], menuBox = null;
  const mark = () => [...menuBox.children].forEach((b, i) => b.classList.toggle('sel', i === sel));
  const menu = (box, list) => {
    menuBox = box; items = list; sel = 0; box.replaceChildren(...list.map(([t, f], i) => {
      const b = document.createElement('button'); b.type = 'button'; b.tabIndex = -1; b.textContent = t; b.style.display = 'block'; b.style.margin = '0 auto';
      b.onclick = f; b.onpointerenter = () => { sel = i; mark(); }; return b;
    })); mark();
  };
  const screens = { title: $('.title'), pause: $('.pause'), end: $('.end') };
  return {
    el,
    ready() { $('.go').textContent = 'Press Space or A to begin'; },
    loading(t) { $('.go').textContent = t; },
    show(name) { for (const k in screens) screens[k].classList.toggle('on', k === name); play.classList.toggle('on', !name); if (name) hint.classList.remove('show'); if (!name || name === 'title') items = []; },
    pause(list) { menu($('.pause .menu'), list); this.show('pause'); },
    end(stats, list) { $('.stats').textContent = stats; menu($('.end .menu'), list); this.show('end'); },
    nav(a) { if (!items.length) return; if (a === 'up' || a === 'down') { sel = (sel + (a === 'up' ? items.length - 1 : 1)) % items.length; mark(); } if (a === 'confirm') items[sel][1](); },
    zone(t) { clearTimeout(tz); zone.textContent = t; zone.classList.add('show'); tz = setTimeout(() => zone.classList.remove('show'), 2600); },
    hint(t, ms = 5200) { clearTimeout(th); hint.textContent = t; hint.classList.add('show'); th = setTimeout(() => hint.classList.remove('show'), ms); },
    clear() { clearTimeout(tz); clearTimeout(th); zone.classList.remove('show'); hint.classList.remove('show'); },
    update(spring, unwound, got, total) {
      const s = Math.round(spring * 200) / 2;
      if (s !== last.s) { last.s = s; sp1.style.strokeDashoffset = 100 - s; sp1.style.opacity = s < 1 ? 0 : 1; }
      const low = spring < 0.2 || unwound;
      if (low !== last.low) { last.low = low; gauge.classList.toggle('low', low); sp1.style.stroke = low ? '#ff9c7a' : '#ffd27a'; }
      if (got !== last.got) { if (got > last.got) { cogs.classList.add('pop'); setTimeout(() => cogs.classList.remove('pop'), 220); } last.got = got; n.textContent = got; }
      if (total !== last.total) { last.total = total; of.textContent = 'of ' + total; }
    },
  };
}
