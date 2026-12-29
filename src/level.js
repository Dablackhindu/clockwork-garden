// Level 1: The Garden That Forgot Morning. Data only. x = centre, y = walkable top, w = exact kit width.
// How moving things move (t = seconds of game time, the same t given to world.update):
//   move:{axis,amp,period}  offset = amp * sin(2*pi*t/period) along that axis
//   move:{spin:period}      turns in the play plane: rotation.z = 2*pi*t/spin about (x,y)
// oneWay = you can jump up through it. "route" is the main path in order (used by the tests).
const isl = { island_s: 8, island_m: 16, island_l: 28, pot_step: 2.4, crate_step: 3, root_beam: 6, ladder_bridge: 10, sprinkler_arm: 7 };
const S = (id, kind, x, y, extra) => ({ id, kind, x, y, w: isl[kind], ...(/crate|beam|ladder|arm/.test(kind) ? { oneWay: true } : {}), ...extra });

export const LEVEL = {
  name: 'The Garden That Forgot Morning',
  length: 300,
  spawn: [0, 0],
  solids: [
    // 1. The Landing: run, hop a small gap, step up, hop again. Nothing can hurt here.
    S('land1', 'island_l', 4, 0),                     // -10..18
    S('landCrate', 'crate_step', 11, 1.0),
    S('land2', 'island_s', 24, 0.6),                  // 20..28
    S('land3', 'island_m', 38.6, 1.4),                // 30.6..46.6
    S('land3Crate', 'crate_step', 37, 2.5),
    S('land4', 'island_m', 57.6, 0.4),                // 49.6..65.6
    // 2. Pot Village: hop over pots, first Snag on open ground. High road over the roofs.
    S('potA', 'pot_step', 61.6, 2.2),
    S('vil1', 'island_l', 82.2, 1.2),                 // 68.2..96.2
    S('potB', 'pot_step', 73.4, 3.0),
    S('potC', 'pot_step', 75.8, 3.0),
    S('potD', 'pot_step', 75.8, 4.8),
    S('roof1', 'ladder_bridge', 83.6, 5.8),           // 78.6..88.6
    S('roof2', 'root_beam', 94, 6.8),                 // 91..97
    S('roof3', 'ladder_bridge', 104.6, 7.4),          // 99.6..109.6
    S('vil2', 'island_m', 107.2, 0.6),                // 99.2..115.2
    S('potE', 'pot_step', 104, 2.4),
    S('vil3', 'island_s', 122, 1.4),                  // 118..126
    // 3. The Pouring Can: a lift, the long gap that teaches the flutter, the turning arm.
    S('lift1', 'crate_step', 130, 2.4, { move: { axis: 'y', amp: 1.4, period: 5 } }),
    S('can1', 'island_m', 142, 2.6),                  // 134..150
    S('can2', 'island_s', 159.4, 1.4),                // 155.4..163.4
    S('arm', 'sprinkler_arm', 169, 1.8, { move: { spin: 16 } }), // 165.5..172.5 when level
    S('can3', 'island_m', 181.8, 2.4),                // 173.8..189.8
    // 4. The Under-Roots: down into the glowing cave.
    S('root1', 'root_beam', 195, 1.2),                // 192..198
    S('cave1', 'island_l', 214.6, -0.6),              // 200.6..228.6
    S('caveCrate', 'crate_step', 210.4, 0.6),
    S('caveHigh1', 'root_beam', 216.4, 2.4),          // 213.4..219.4
    S('caveHigh2', 'root_beam', 224.6, 3.8),          // 221.6..227.6
    S('drift', 'root_beam', 234.8, 0.2, { move: { axis: 'x', amp: 1.2, period: 6 } }),
    S('cave2', 'island_s', 244.8, 1.4),               // 240.8..248.8
    // 5. The Long Ladder: up and back on itself, then out over open sky to the clock.
    S('up1', 'ladder_bridge', 255.4, 3.2),            // 250.4..260.4
    S('up2', 'crate_step', 263.4, 5.1),
    S('up3', 'root_beam', 257.6, 7.0),                // 254.6..260.6
    S('up4', 'crate_step', 251.6, 8.8),
    S('up5', 'ladder_bridge', 260, 10.6),             // 255..265
    S('lift2', 'crate_step', 268.4, 12.2, { move: { axis: 'y', amp: 1.3, period: 5 } }),
    S('up6', 'island_s', 276, 14.2),                  // 272..280
    S('up7', 'root_beam', 285, 16.1),                 // 282..288
    S('up8', 'crate_step', 290.6, 18.1),
    S('clock', 'island_m', 301.4, 20),                // 293.4..309.4
  ],
  route: ['land1', 'land2', 'land3', 'land4', 'vil1', 'vil2', 'vil3', 'lift1', 'can1', 'can2', 'arm', 'can3', 'root1', 'cave1', 'drift', 'cave2',
    'up1', 'up2', 'up3', 'up4', 'up5', 'lift2', 'up6', 'up7', 'up8', 'clock'],
  highRoute: ['vil1', 'potB', 'potD', 'roof1', 'roof2', 'roof3', 'vil2'],
  cogs: [
    [7, 0.8], [11, 1.8], [15, 0.8], [19, 2.6], [24, 1.4], [29.3, 3.2], [37, 3.3], [43, 2.2], [48.1, 3.4], [54, 1.2],
    [61.6, 3.0], [66.9, 3.0], [71, 2.0], [80, 2.0], [92, 2.0], [97.7, 3.2], [104, 3.2], [113, 1.4], [116.6, 3.0], [122, 2.2],
    [75.8, 5.6], [81, 6.6], [84, 6.6], [87, 6.6], [94, 7.6], [102, 8.2], [104.6, 8.2], [107, 8.2],           // roof road
    [130, 5.2], [138, 3.4], [146, 3.4], [151.4, 5.0], [153.4, 4.1], [155.6, 3.1], [169, 3.4], [178, 3.2], [186, 3.2],
    [195, 2.0], [204, 0.2], [210.4, 1.4], [219, 0.2], [216.4, 3.2], [223.6, 4.6], [225.8, 4.6], [234.8, 1.4], [244.8, 2.2],
    [253, 4.0], [257.6, 4.0], [263.4, 5.9], [257.6, 7.8], [251.6, 9.6], [260, 11.4], [268.4, 15.0], [274, 15.0], [285, 16.9], [290.6, 18.9], [296, 20.8],
  ],
  snags: [
    { x: 86, y: 1.2, range: 4 },
    { x: 110.6, y: 0.6, range: 2.6 },
    { x: 143, y: 2.6, range: 3 },
    { x: 206, y: -0.6, range: 2 },
    { x: 221, y: -0.6, range: 3.5 },
    { x: 276.6, y: 14.2, range: 1.8 },
  ],
  checkpoints: [[0, 0], [52, 0.4], [98 + 3, 0.6], [120.5, 1.4], [136, 2.6], [157.5, 1.4], [177, 2.4], [203, -0.6], [243, 1.4], [258, 10.6], [274, 14.2], [295, 20]],
  decor: [
    // Landing
    { kind: 'pot_house_b', x: -6, y: 0, depth: -2.9, rotY: 0.35, scale: 0.9 },
    { kind: 'moonflower_closed', x: 3, y: 0, depth: -2.4, rotY: 0.2, scale: 1 },
    { kind: 'moonflower_closed', x: 25.5, y: 0.6, depth: -2.6, rotY: 1.1, scale: 0.8 },
    { kind: 'moonflower_closed', x: 44, y: 1.4, depth: -2.5, rotY: -0.5, scale: 1.1 },
    { kind: 'root_arch', x: 57, y: 0.4, depth: -0.4, rotY: 0, scale: 1 },
    // Pot Village
    { kind: 'pot_house_a', x: 70.5, y: 1.2, depth: -3.0, rotY: 0.25, scale: 1 },
    { kind: 'pot_house_b', x: 81, y: 1.2, depth: -3.2, rotY: -0.2, scale: 1.1 },
    { kind: 'pot_house_a', x: 90.5, y: 1.2, depth: -2.9, rotY: 0.1, scale: 0.9 },
    { kind: 'moonflower_closed', x: 86, y: 1.2, depth: -2.4, rotY: 0.7, scale: 0.8 },
    { kind: 'pot_house_b', x: 101.6, y: 0.6, depth: -3.0, rotY: 0.4, scale: 0.95 },
    { kind: 'pot_house_a', x: 111, y: 0.6, depth: -3.1, rotY: -0.3, scale: 1.05 },
    { kind: 'moonflower_closed', x: 123.5, y: 1.4, depth: -2.4, rotY: 0, scale: 1 },
    // Pouring Can: the can stands on its own island behind the play line and pours into the clouds
    { kind: 'island_m', x: 150, y: 1.2, depth: -15, rotY: 0.1, scale: 1 },
    { kind: 'can_giant', x: 150, y: 1.2, depth: -15, rotY: 0, scale: 1 },
    { kind: 'moonflower_closed', x: 139, y: 2.6, depth: -2.5, rotY: 0.4, scale: 0.9 },
    { kind: 'sprinkler_base', x: 169, y: 1.8, depth: -0.9, rotY: 0, scale: 1 },
    { kind: 'moonflower_closed', x: 184.5, y: 2.4, depth: -2.4, rotY: 0.9, scale: 1.1 },
    // Under-Roots
    { kind: 'root_arch', x: 190.6, y: 2.0, depth: -0.4, rotY: 0, scale: 1.2 },
    { kind: 'root_arch', x: 203, y: -0.6, depth: -0.4, rotY: 0.1, scale: 1.2 },
    { kind: 'root_arch', x: 214, y: -0.6, depth: -0.6, rotY: -0.1, scale: 1.4 },
    { kind: 'root_arch', x: 226, y: -0.6, depth: -0.4, rotY: 0.08, scale: 1.3 },
    { kind: 'moonflower_closed', x: 201.8, y: -0.6, depth: -2.2, rotY: 0.2, scale: 1.2 },
    { kind: 'moonflower_closed', x: 207.5, y: -0.6, depth: -2.6, rotY: 1.4, scale: 0.9 },
    { kind: 'moonflower_closed', x: 213, y: -0.6, depth: -2.3, rotY: 2.2, scale: 1.3 },
    { kind: 'moonflower_closed', x: 219.5, y: -0.6, depth: -2.7, rotY: 0.6, scale: 1 },
    { kind: 'moonflower_closed', x: 225, y: -0.6, depth: -2.4, rotY: 2.9, scale: 1.1 },
    { kind: 'root_arch', x: 245, y: 1.4, depth: -0.5, rotY: 0, scale: 1.1 },
    // Long Ladder
    { kind: 'moonflower_closed', x: 247.2, y: 1.4, depth: -2.2, rotY: 0.3, scale: 0.8 },
    { kind: 'moonflower_closed', x: 278, y: 14.2, depth: -2.3, rotY: 0.3, scale: 0.9 },
    { kind: 'morning_clock', x: 301, y: 20, depth: -2.4, rotY: 0, scale: 1 },
    { kind: 'moonflower_closed', x: 295.4, y: 20, depth: -2.5, rotY: 0.3, scale: 1 },
    { kind: 'moonflower_closed', x: 306.6, y: 20, depth: -2.5, rotY: -0.3, scale: 1.1 },
  ],
  goal: [299.6, 20],
  zones: [
    { name: 'The Landing', x0: -20, x1: 60 },
    { name: 'Pot Village', x0: 60, x1: 125 },
    { name: 'The Pouring Can', x0: 125, x1: 185 },
    { name: 'The Under-Roots', x0: 185, x1: 245 },
    { name: 'The Long Ladder', x0: 245, x1: 320 },
  ],
  // Short lines of help. Shown once each, when Sorrel first passes x.
  hints: [
    { x: 9, text: 'Space to jump. Hold it to jump higher.' },
    { x: 40, text: 'Dew-cogs wind Sorrel\u2019s spring. Running and jumping unwind it.' },
    { x: 77, text: 'A Snag: stuck, not wicked. Land on it to set it free.' },
    { x: 143, text: 'Keep holding jump as you fall, and the key will flutter you across.' },
    { x: 158, text: 'Wait for the arm to come level, then step across.' },
  ],
};
