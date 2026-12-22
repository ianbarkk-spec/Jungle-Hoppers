// Level 1 — Jungle Edge. The path runs "forward" along -Z.
import type { Block, Gate, LevelDef, Mat, PropKind } from '../core/level';
import type { Vine } from '../core/player';
import { v3, type AABB, type Vec3 } from '../core/types';

const blocks: Block[] = [];
const water: AABB[] = [];
const climbables: AABB[] = [];
const vines: Vine[] = [];
const glowbugs: Vec3[] = [];
const enemies: LevelDef['enemies'] = [];
const props: LevelDef['props'] = [];
const darkZones: AABB[] = [];
const gates: Gate[] = [];
type W = [LevelDef['enemies'][number]['kind'], number, number][];
/** a tiger trap: a barrier at z = zBar across |x| < half, sprung by entering the zone in front of it */
const trap = (half: number, zBar: number, zFrom: number, y: number, waves: W[]) => gates.push({
  box: { min: v3(-half, y, zBar - 0.6), max: v3(half, y + 5, zBar) },
  zone: { min: v3(-half, y - 1, zBar), max: v3(half, y + 8, zFrom) },
  waves: waves.map(w => w.map(([kind, x, z]) => ({ kind, pos: v3(x, y, z) }))),
});

const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, mat: Mat, solid = true) => {
  blocks.push({ min: v3(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)), max: v3(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)), mat, ...(solid ? {} : { solid: false }) });
};
/** ground slab whose top is at y */
const ground = (x0: number, z0: number, x1: number, z1: number, y = 0, mat: Mat = 'grass', depth = 6) => box(x0, y - depth, z0, x1, y, z1, mat);
/** simple deterministic random so the level is the same every time */
let seed = 12345;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const tree = (x: number, z: number, y = 0, h = 6 + rnd() * 4, dark = false) => {
  const r = 0.5 + rnd() * 0.25;
  box(x - r, y, z - r, x + r, y + h, z + r, 'wood');
  const c = 2 + rnd() * 1.2;
  box(x - c, y + h - 1, z - c, x + c, y + h + 2.2, z + c, dark ? 'dark' : 'leaf', false);
  box(x - c * 0.6, y + h + 2.2, z - c * 0.6, x + c * 0.6, y + h + 3.4, z + c * 0.6, dark ? 'dark' : 'leaf', false);
};
const prop = (kind: PropKind, x: number, y: number, z: number, scale = 1, yaw = rnd() * 6.28) => props.push({ kind, pos: v3(x, y, z), yaw, scale });
const bugLine = (a: Vec3, b: Vec3, n: number) => { for (let i = 0; i < n; i++) { const t = n === 1 ? 0 : i / (n - 1); glowbugs.push(v3(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t)); } };
const bugArc = (a: Vec3, b: Vec3, n: number, lift: number) => { for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; glowbugs.push(v3(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t + Math.sin(t * Math.PI) * lift, a.z + (b.z - a.z) * t)); } };
const bugRing = (cx: number, y: number, cz: number, r: number, n: number) => { for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; glowbugs.push(v3(cx + Math.cos(a) * r, y, cz + Math.sin(a) * r)); } };
const foe = (kind: LevelDef['enemies'][number]['kind'], x: number, y: number, z: number) => enemies.push({ kind, pos: v3(x, y, z) });
/** side walls of thick jungle between z0 and z1 at |x| = half */
const walls = (z0: number, z1: number, half: number, y = 0, h = 14, mat: Mat = 'leaf') => {
  box(-half - 6, y - 6, z0, -half, y + h, z1, mat);
  box(half, y - 6, z0, half + 6, y + h, z1, mat);
};

// ---------- 1. The clearing (z 12 .. -20): wake up, learn to move
ground(-16, 12, 16, -20);
walls(14, -20, 16);
box(-22, -6, 12, 22, 14, 18, 'leaf'); // back wall
for (const [x, z] of [[-11, 6], [10, 8], [-12, -6], [12, -4], [-8, -15], [9, -14]] as const) tree(x, z);
prop('bush', -6, 0, 7); prop('bush', 7, 0, 2); prop('fern', -3, 0, -8); prop('fern', 5, 0, -12); prop('rock', -9, 0, 0, 1.3);
box(-3, 0, -9, 3, 0.4, -10.5, 'wood'); // a low log to step over
bugLine(v3(0, 1, 0), v3(0, 1, -8), 5);
bugRing(6, 1, -4, 2, 6);
bugLine(v3(-5, 1, -12), v3(0, 1, -18), 4);

// ---------- 2. Log gaps (z -20 .. -62): hop, then charged hop
walls(-20, -62, 12);
ground(-12, -20, 12, -26);
ground(-5, -28.5, 5, -34, 0, 'dirt');            // gap 2.5
ground(-5, -37, 5, -44, 0, 'dirt');              // gap 3
box(-4, 0, -40.5, 4, 2.2, -42.5, 'wood');          // tall log: needs a charged hop
ground(-5, -48.2, 5, -54, 0, 'dirt');            // gap 4.2: charged hop
ground(-12, -56.5, 12, -62);                     // gap 2.5
box(-12, -20, -26, 12, -14, -56.5, 'dark', false); // the look of a pit floor only: you fall through it and return to the checkpoint
bugArc(v3(0, 1, -26), v3(0, 1, -28.5), 3, 1.0);
bugArc(v3(0, 1, -34), v3(0, 1, -37), 3, 1.0);
bugArc(v3(0, 1.2, -39), v3(0, 1.2, -43.5), 4, 2.6);
bugArc(v3(0, 1, -44), v3(0, 1, -48.2), 5, 2.2);
bugArc(v3(0, 1, -54), v3(0, 1, -56.5), 3, 1.0);
foe('snake', 2, 0, -31); foe('snake', -2, 0, -51); foe('snake', 6, 0, -59); foe('snake', -6, 0, -59);
tree(-9, -58); tree(9, -57); prop('fern', 3, 0, -24); prop('bush', -8, 0, -23);

// ---------- 3. The creek (z -62 .. -86): swim; relic 1 under a ledge
walls(-62, -86, 14);
ground(-14, -62, 14, -64);
// stairs down into the water and up the far side
for (let i = 0; i < 4; i++) { ground(-14, -64 - i * 0.8, 14, -64.8 - i * 0.8, -0.4 * (i + 1), 'dirt'); }
ground(-14, -67.2, 14, -80.8, -5, 'dirt');       // creek bed
for (let i = 0; i < 4; i++) { ground(-14, -80.8 - i * 0.8, 14, -81.6 - i * 0.8, -1.6 + 0.4 * i, 'dirt'); }
ground(-14, -84, 14, -86);
water.push({ min: v3(-14, -5, -84), max: v3(14, -0.25, -64) });
// overhanging ledge on the right bank with an underwater pocket beneath it
box(8, -1.2, -70, 14, 0.6, -77, 'stone');
box(8, -5, -70, 9, -3.2, -77, 'stone');          // low lip you swim over… or under the ledge from the side
bugLine(v3(0, 0.6, -67), v3(0, 0.6, -80), 7);
bugLine(v3(-8, -3, -70), v3(-8, -3, -78), 4);
bugLine(v3(10.5, -2.6, -71.5), v3(12.5, -2.6, -75.5), 3);
foe('snake', -9, 0, -85); foe('snake', 9, 0, -85);
prop('rock', -11, -5, -74, 1.6); prop('fern', -12, 0, -63); prop('bush', 11, 0.6, -73);

// ---------- 4. The cliff (z -86 .. -110): climb the roots; spiders
walls(-86, -96, 14);
ground(-14, -86, 14, -96);
const CLIFF = 7;
box(-20, -6, -96, 20, CLIFF, -112, 'stone');                 // the cliff and the plateau on top
climbables.push({ min: v3(-2.2, 0, -96), max: v3(2.2, CLIFF + 0.7, -95.2) });
box(-2.2, 0.0, -96.001, 2.2, CLIFF, -95.9, 'wood', false);   // roots drawn on the cliff face
walls(-96, -112, 14, CLIFF);
bugLine(v3(0, 1.5, -95.5), v3(0, CLIFF - 0.5, -95.5), 6);
foe('spider', -7, 0, -92); foe('spider', 7, 0, -93);
tree(-10, -89); tree(10, -90); tree(-9, -103, CLIFF, 5); tree(10, -101, CLIFF, 5);
bugRing(0, CLIFF + 1, -103, 2.5, 6);

// ---------- 5. The ravine (z -112 .. -132): three vines; water far below
walls(-112, -132, 14, CLIFF, 16);
ground(-14, -112, 14, -132, -9, 'dirt');
water.push({ min: v3(-14, -9, -132), max: v3(14, -4, -112) });
box(-20, -16, -112, -14, 1.01, -132, 'stone'); box(14, -16, -112, 20, 1.01, -132, 'stone');   // ravine sides, down past the water
box(-20, -16, -111.99, 20, -5.99, -100, 'stone'); box(-20, -16, -132.01, 20, -5.99, -140, 'stone'); // and under both cliffs
for (const z of [-115.5, -122, -128.5]) { vines.push({ anchor: v3(0, CLIFF + 12, z), length: 10 }); box(-3, CLIFF + 12, z - 0.4, 3, CLIFF + 12.8, z + 0.4, 'wood', false); }
box(-14, CLIFF + 12.8, -112, -2.5, CLIFF + 14, -132, 'leaf', false); box(2.5, CLIFF + 12.8, -112, 14, CLIFF + 14, -132, 'leaf', false);
// a way back up for anyone who falls: roots on the near cliff, reached by swimming
climbables.push({ min: v3(6, -6, -112.8), max: v3(10, CLIFF + 0.7, -112) });
box(6, -6, -112.1, 10, CLIFF, -112.001, 'wood', false);
bugArc(v3(0, CLIFF + 1, -112), v3(0, CLIFF + 1, -115.5), 3, 1.2);
bugArc(v3(0, CLIFF + 1.2, -116.5), v3(0, CLIFF + 1.2, -121), 4, 1.5);
bugArc(v3(0, CLIFF + 1.2, -123), v3(0, CLIFF + 1.2, -127.5), 4, 1.5);
bugArc(v3(0, CLIFF + 1, -129), v3(0, CLIFF + 1, -132.5), 3, 1.2);
bugLine(v3(4, -4.6, -116), v3(8, -4.6, -113.6), 5);                                           // these lead a fallen player to the roots

// ---------- 6. Far side, steps down, and the fallen-tree tunnel (z -132 .. -160)
box(-20, -6, -132, 20, CLIFF, -138, 'stone');
walls(-132, -146, 14, CLIFF);
for (let i = 0; i < 17; i++) { box(-14, -6, -138 - i * 0.5, 14, CLIFF - 0.4 * (i + 1), -138.5 - i * 0.5, 'stone'); }
ground(-14, -146.5, 14, -160);
walls(-146, -160, 14);
// the fallen tree: a huge trunk across the whole path with a low gap under it
box(-14, 1.05, -149, 14, 5, -157, 'wood');
box(-14, 0, -149, -3, 1.05, -157, 'wood'); box(3, 0, -149, 14, 1.05, -157, 'wood');
bugLine(v3(0, 0.5, -149.5), v3(0, 0.5, -156.5), 6);
foe('snake', -6, 0, -147.5); foe('soldier', 6, CLIFF, -135); foe('soldier', -6, CLIFF, -136);
prop('bones', 2, 0, -158.5); prop('fern', -5, 0, -148);
const STICK = v3(0, 0.6, -158.6);

// ---------- 7. The dark hollow (z -160 .. -232): explore; boars; relics 2 and 3
const HX = 34;
ground(-HX, -160, HX, -232, 0, 'dirt');
walls(-160, -232, HX, 0, 16, 'dark');
box(-HX, -6, -159.99, -14, 16, -160, 'dark'); box(14, -6, -159.99, HX, 16, -160, 'dark');
darkZones.push({ min: v3(-HX, -2, -232), max: v3(HX, 20, -161) });
for (let i = 0; i < 34; i++) {
  const x = -HX + 3 + rnd() * (HX * 2 - 6), z = -165 - rnd() * 62;
  if (Math.abs(x) < 3.5) continue;                       // keep a readable middle path
  if (x < -20 && z < -196 && z > -214) continue;         // left alcove stays open
  if (x > 20 && z < -180 && z > -200) continue;          // right pond stays open
  tree(x, z, 0, 7 + rnd() * 5, true);
}
// left alcove: a stack of rocks to hop up; relic 2 on top
box(-32, 0, -200, -28, 1.4, -204, 'stone'); box(-31, 0, -205, -26, 3.2, -209, 'stone'); box(-33, 0, -209.5, -29, 5.2, -213, 'stone');
const RELIC2 = v3(-31, 6.2, -211.2);
bugLine(v3(-24, 1, -202), v3(-29, 1, -199), 3); bugLine(v3(-30, 2.4, -202), v3(-28.5, 4.2, -207), 3);
// right side: a pond with a sunken cave; relic 3 inside, reached by diving
ground(22, -182, 32, -198, -4.5, 'stone', 2);
box(21.9, -6.5, -182, 32, -4.5, -198, 'stone');
water.push({ min: v3(22, -4.5, -198), max: v3(32, -0.3, -182) });
box(21, -6, -181, 33, 0, -182, 'stone'); box(21, -6, -198, 33, 0, -199, 'stone'); box(21, -6, -199, 22, 0, -181, 'stone'); box(32, -6, -199, 33, 0, -181, 'stone');
// override the hollow floor here: the pond is a hole, so carve by building the hollow floor in pieces instead
// (see the floor fix-up at the bottom of the file)
box(26, -2.0, -192, 32, -1.0, -198, 'stone');             // cave roof under water
const RELIC3 = v3(29.5, -3.4, -195.5);
bugLine(v3(24, -2, -185), v3(30, -2, -189), 4); bugRing(27, 1, -179, 1.6, 5);
// middle path and clusters
bugLine(v3(0, 1, -163), v3(0, 1, -178), 6);
bugLine(v3(0, 1, -186), v3(-10, 1, -196), 5);
bugLine(v3(-10, 1, -200), v3(0, 1, -214), 6);
bugLine(v3(0, 1, -218), v3(0, 1, -229), 5);
bugRing(14, 1, -214, 2.2, 6); bugRing(-16, 1, -176, 2, 5);
foe('boar', -12, 0, -172); foe('boar', 12, 0, -184); foe('boar', -6, 0, -204); foe('boar', 15, 0, -218);
foe('spider', -22, 0, -190); foe('spider', 20, 0, -206); foe('spider', -27, 0, -206);
foe('snake', 6, 0, -168); foe('snake', -18, 0, -222); foe('snake', 24, 0, -176);
for (let i = 0; i < 14; i++) prop(i % 3 === 0 ? 'mushroom' : i % 3 === 1 ? 'fern' : 'rock', -HX + 4 + rnd() * (HX * 2 - 8), 0, -164 - rnd() * 64, 0.8 + rnd() * 0.8);
prop('bones', -4, 0, -220); prop('bones', 5, 0, -214); prop('skull', 0, 0, -228);

// ---------- 8. The bone gate (z -232 .. -240)
box(-HX - 6, -6, -232, -3, 16, -236, 'dark'); box(3, -6, -232, HX + 6, 16, -236, 'dark');
box(-3, 4.5, -232, 3, 16, -236, 'dark');
ground(-3, -232, 3, -240, 0, 'dirt');
box(-9, -6, -236, -3, 16, -240, 'dark'); box(3, -6, -236, 9, 16, -240, 'dark');
prop('gate', 0, 0, -232.2, 1, 0); prop('skull', -2.2, 0, -231); prop('skull', 2.2, 0, -231); prop('bones', -1.5, 0, -238); prop('bones', 1.6, 0, -235);
bugLine(v3(0, 1, -233), v3(0, 1, -239), 4);

// ---------- 9. Old Scar's arena (z -240 .. -284)
const AX = 20, AZ0 = -240, AZ1 = -284;
ground(-AX, AZ0, AX, AZ1, 0, 'dirt');
walls(AZ0, AZ1, AX, 0, 16, 'stone');
box(-AX - 6, -6, AZ1, AX + 6, 16, AZ1 - 6, 'stone');
box(-AX, -6, AZ0 + 0.01, -9, 16, AZ0, 'stone'); box(9, -6, AZ0 + 0.01, AX, 16, AZ0, 'stone');
// corners filled in so the clearing reads as round
for (const sx of [-1, 1]) for (const sz of [0, 1]) {
  const cx = sx * AX, cz = sz ? AZ1 : AZ0;
  for (let i = 0; i < 4; i++) { const w = 7 - i * 1.7, d = 1.8; const z0 = cz + (sz ? 1 : -1) * i * d; box(cx, 0, z0, cx - sx * w, 12, z0 + (sz ? 1 : -1) * d, 'stone'); }
}
const PILLARS: [number, number][] = [[-9, -253], [9, -253], [-9, -271], [9, -271]];
for (const [x, z] of PILLARS) box(x - 1.2, 0, z - 1.2, x + 1.2, 5, z + 1.2, 'stone');
prop('bones', -5, 0, -262); prop('bones', 6, 0, -266); prop('skull', 0, 0, -278); prop('bones', -12, 0, -276); prop('bones', 13, 0, -248);

// hollow floor fix-up: the pond needs a hole in the hollow floor, so replace that slab with four pieces around it
{
  const i = blocks.findIndex(b => b.mat === 'dirt' && b.min.x === -HX && b.max.x === HX && b.max.z === -160);
  blocks.splice(i, 1);
  ground(-HX, -160, HX, -182, 0, 'dirt'); ground(-HX, -198, HX, -232, 0, 'dirt');
  ground(-HX, -182, 22, -198, 0, 'dirt'); ground(32, -182, HX, -198, 0, 'dirt');
}

// ---------- tiger traps: the regime's patrols. Each must be beaten, wave by wave, before the way opens.
trap(16, -19.4, -4, 0, [
  [['snake', -5, -14], ['snake', 5, -15]],
  [['snake', -7, -12], ['snake', 0, -16], ['snake', 7, -12]],
]);
trap(14, -111.2, -98, CLIFF, [
  [['spider', -6, -104], ['spider', 6, -105]],
  [['soldier', -7, -108], ['soldier', 7, -108], ['spider', 0, -106]],
]);
trap(HX, -216, -168, 0, [
  [['boar', -10, -190], ['boar', 10, -196], ['snake', 0, -200]],
  [['soldier', -12, -196], ['soldier', 12, -198], ['soldier', 0, -208], ['boar', -6, -204]],
  [['tiger', 0, -208], ['soldier', -11, -204], ['soldier', 11, -204]],
]);
gates.push({
  box: { min: v3(-3, 0, -233.6), max: v3(3, 4.5, -233) },
  zone: { min: v3(-HX, -1, -232), max: v3(HX, 8, -217) },
  waves: [
    [{ kind: 'soldier', pos: v3(-9, 0, -228) }, { kind: 'soldier', pos: v3(9, 0, -228) }, { kind: 'tiger', pos: v3(0, 0, -227) }],
    [{ kind: 'tiger', pos: v3(0, 0, -229) }, { kind: 'soldier', pos: v3(-12, 0, -226) }, { kind: 'soldier', pos: v3(12, 0, -226) }, { kind: 'soldier', pos: v3(0, 0, -222) }],
  ],
});

export const level01: LevelDef = {
  id: 1, name: 'Jungle Edge', spawn: v3(0, 0, 6),
  blocks, water, climbables, vines,
  checkpoints: [v3(0, 0, 6), v3(0, 0, -58), v3(0, 0, -90), v3(0, CLIFF, -106), v3(0, CLIFF, -135), v3(0, 0, -163), v3(0, 0, -237)],
  glowbugs,
  relics: [v3(11.5, -2.6, -73.5), RELIC2, RELIC3],
  weaponPickups: [{ pos: STICK, weapon: 'stick' }, { pos: v3(0, 0.6, -23), weapon: 'blaster' }],
  heartPickups: [v3(-8, 0.8, -90), v3(18, 0.8, -208), v3(0, 0.8, -238.5), v3(-13, 0.8, -247), v3(13, 0.8, -247)],
  enemies,
  bossArena: { min: v3(-AX, -1, AZ1), max: v3(AX, 20, AZ0 - 1.5) },
  bossSpawn: v3(0, 0, -272),
  darkZones,
  voiceTriggers: [
    { zone: { min: v3(-16, -1, -2), max: v3(16, 6, 12) }, line: 'Where am I.' },
    { zone: { min: v3(-12, -1, -30), max: v3(12, 6, -21) }, line: 'Stay close, girl.' },
    { zone: { min: v3(-14, -1, -170), max: v3(14, 6, -161) }, line: "Something's watching us." },
    { zone: { min: v3(-3, -1, -240), max: v3(3, 6, -233) }, line: 'Tigers.' },
  ],
  props,
  gates,
  hints: [
    { z: 11, text: 'Drag on the left to move. Drag on the right to look around.' },
    { z: 2, text: 'Tap HIT to punch. Tap it three times for a kick.' },
    { z: -24.5, text: 'Tap HOP to hop. Hold it longer to hop higher.' },
    { z: -60, text: 'In water: HOP swims up, SLIDE dives down.' },
    { z: -87, text: 'Hop onto the roots to climb. Push up to go higher.' },
    { z: -112, text: 'Hop to a vine to swing. Press HOP to let go.' },
    { z: -141, text: 'Run at the fallen tree and press SLIDE. SLIDE also dodges.' },
    { z: -161, text: 'Press DOG to send your dog at the nearest animal.' },
    { z: -236, text: 'He cannot see on his left. When he crouches, get away or hop!' },
  ],
  story: {
    intro: [
      'The storm took the plane down somewhere over the green. When Hopper woke, there was only jungle, a furry coat, and one good dog.',
      'This jungle has a ruler. They call him CLAWDOLF, the Tiger Tyrant. His striped soldiers march under the mark of the claw, and every animal bows or runs.',
      'There are twenty-two lands between here and the Tyrant’s hall. Each one is held by a giant tiger who answers to him.',
      'The first is the Jungle Edge. Its keeper is a one-eyed brute the monkeys call Old Scar, and his patrols carry wooden blasters. Stay close, girl.',
    ],
    outro: [
      'Old Scar is down. On his collar: a brass tag stamped with a claw, and words scratched in tiger-script.',
      '“EDGE PATROL. REPORT ALL STRANGERS TO THE TYRANT.”  So they know someone is here now.',
      'Far off, across the swamp, war drums begin to answer. The Claw Legion is awake.',
    ],
  },
};
export const LEVEL01_PILLARS = PILLARS;
