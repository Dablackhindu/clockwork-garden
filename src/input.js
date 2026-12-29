// Keyboard and gamepad. read() is called once per drawn frame; presses wait until the physics uses them.
const KEYS = {
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'jump', KeyW: 'jump', Space: 'jump', KeyK: 'jump',
  ShiftLeft: 'sprint', ShiftRight: 'sprint', KeyJ: 'sprint', ArrowDown: 'down', KeyS: 'down',
};
const MENU = { Escape: 'pause', KeyP: 'pause', Enter: 'confirm', NumpadEnter: 'confirm', KeyM: 'mute', KeyR: 'restart' };

export function createInput(target = window) {
  const held = new Set(), menu = [], pad = { jump: false, start: false, up: false, down: false };
  let press = false, first = null;
  const out = { move: 0, sprint: false, jump: false, device: 'keys' };
  const gesture = () => { if (first) { const f = first; first = null; f(); } };
  target.addEventListener('keydown', e => {
    const a = KEYS[e.code], m = MENU[e.code];
    if (!a && !m) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault(); gesture(); out.device = 'keys';
    if (e.repeat) return;
    if (a) { held.add(e.code); if (a === 'jump') press = true; }
    if (e.code === 'Space' || e.code === 'KeyK') menu.push('jump');
    if (e.code === 'ArrowUp' || e.code === 'KeyW') menu.push('up');
    if (e.code === 'ArrowDown' || e.code === 'KeyS') menu.push('down');
    if (m) menu.push(m);
  });
  target.addEventListener('keyup', e => held.delete(e.code));
  target.addEventListener('blur', () => held.clear());
  target.addEventListener('pointerdown', gesture);
  const on = a => { for (const c of held) if (KEYS[c] === a) return true; return false; };

  return {
    out,
    read() {
      let mv = (on('right') ? 1 : 0) - (on('left') ? 1 : 0), jump = on('jump'), sprint = on('sprint');
      const g = navigator.getGamepads ? [...navigator.getGamepads()].find(p => p && p.connected) : null;
      if (g) {
        const b = i => !!(g.buttons[i] && g.buttons[i].pressed), ax = g.axes[0] || 0, dead = 0.22;
        let gm = Math.abs(ax) > dead ? Math.sign(ax) * Math.min(1, (Math.abs(ax) - dead) / (0.85 - dead)) : 0;
        if (b(14)) gm = -1; if (b(15)) gm = 1;
        if (gm) { mv = gm; out.device = 'pad'; }
        if (b(0) && !pad.jump) { press = true; menu.push('jump'); out.device = 'pad'; }
        if (b(9) && !pad.start) menu.push('pause');
        const u = b(12) || g.axes[1] < -0.6, d = b(13) || g.axes[1] > 0.6;
        if (u && !pad.up) menu.push('up'); if (d && !pad.down) menu.push('down');
        pad.jump = b(0); pad.start = b(9); pad.up = u; pad.down = d;
        jump = jump || b(0); sprint = sprint || b(2) || b(1) || b(5) || b(7);
      }
      out.move = mv; out.jump = jump; out.sprint = sprint;
      return out;
    },
    takePress() { const p = press; press = false; return p; },
    takeMenu() { return menu.splice(0); },
    clear() { press = false; menu.length = 0; held.clear(); },
    onFirstGesture(f) { first = f; },
  };
}
