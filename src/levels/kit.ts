// A kit for building levels out of proven pieces. Every piece uses sizes the robot player has
// shown to be passable in Level 1, and records how to get through it, so each new level can be
// checked from start to finish automatically. The path runs along -Z down the middle (x = 0).
import type { BossCfg, Block, EnemyKind, Gate, LevelDef, Mat, PropKind } from '../core/level';
import type { Vine } from '../core/player';
import { v3, type AABB, type Vec3 } from '../core/types';

export type RouteStep =
  | { k: 'run'; z: number }
  | { k: 'hop'; at: number; hold: number; land: number }
  | { k: 'swim'; z: number }
  | { k: 'climb'; face: number; top: number }
  | { k: 'swing'; first: number; count: number; land: number }
  | { k: 'slide'; at: number; z: number };
export type Wave = [EnemyKind, number, number][];   // kind, x, metres behind the barrier
export type Built = LevelDef & { route: RouteStep[] };

export class Kit {
  z = 12; y = 0; half = 14;
  private blocks: Block[] = []; private water: AABB[] = []; private climbables: AABB[] = []; private vineList: Vine[] = [];
  private glowbugs: Vec3[] = []; private enemies: LevelDef['enemies'] = []; private props: LevelDef['props'] = [];
  private gates: Gate[] = []; private checkpoints: Vec3[] = []; private hearts: Vec3[] = []; private relics: Vec3[] = [];
  private hints: LevelDef['hints'] = []; private dark: AABB[] = []; private weapons: LevelDef['weaponPickups'] = [];
  private route: RouteStep[] = [];
  private seed: number;
  private wallMat: Mat;
  constructor(seed: number, wallMat: Mat = 'leaf') {
    this.seed = seed; this.wallMat = wallMat;
    this.box(-this.half - 6, -6, this.z, this.half + 6, 14, this.z + 6, wallMat);   // the wall behind the start
    this.checkpoints.push(v3(0, 0, this.z - 6));
  }
  private rnd() { this.seed = (this.seed * 1664525 + 1013904223) >>> 0; return this.seed / 4294967296; }
  private box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, mat: Mat, solid = true) {
    this.blocks.push({ min: v3(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)), max: v3(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)), mat, ...(solid ? {} : { solid: false }) });
  }
  /** ground with jungle walls either side, from the current front for `len` metres */
  private seg(len: number, half = this.half, mat: Mat = 'grass', wallH = 14) {
    const z0 = this.z, z1 = this.z - len, y = this.y;
    if (half !== this.half) {                      // close the corners where the path widens or narrows
      const a = Math.min(half, this.half), b = Math.max(half, this.half);
      this.box(-b - 6, y - 6, z0 + 0.01, -a, y + wallH, z0, this.wallMat); this.box(a, y - 6, z0 + 0.01, b + 6, y + wallH, z0, this.wallMat);
      this.half = half;
    }
    this.box(-half, y - 6, z0, half, y, z1, mat);
    this.box(-half - 6, y - 6, z0, -half, y + wallH, z1, this.wallMat); this.box(half, y - 6, z0, half + 6, y + wallH, z1, this.wallMat);
    this.z = z1;
    return { z0, z1 };
  }
  private tree(x: number, z: number, dark = false) {
    const h = 6 + this.rnd() * 4, r = 0.5 + this.rnd() * 0.25, c = 2 + this.rnd() * 1.2, y = this.y;
    this.box(x - r, y, z - r, x + r, y + h, z + r, 'wood');
    this.box(x - c, y + h - 1, z - c, x + c, y + h + 2.2, z + c, dark ? 'dark' : 'leaf', false);
  }
  private prop(kind: PropKind, x: number, z: number, scale = 1, yaw = this.rnd() * 6.28) { this.props.push({ kind, pos: v3(x, this.y, z), yaw, scale }); }
  private bugs(z0: number, z1: number, n: number, lift = 0) {
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; this.glowbugs.push(v3(0, this.y + 1 + Math.sin(t * Math.PI) * lift, z0 + (z1 - z0) * t)); }
  }
  hint(text: string) { this.hints.push({ z: this.z + 1, text }); return this; }
  checkpoint() { this.checkpoints.push(v3(0, this.y, this.z + 2)); return this; }
  heart(x = 5) { this.hearts.push(v3(x, this.y + 0.8, this.z + 3)); return this; }
  relic(x: number, dy = 1) { this.relics.push(v3(x, this.y + dy, this.z + 1.5)); return this; }
  blaster() { this.weapons.push({ pos: v3(0, this.y + 0.6, this.z + 2), weapon: 'blaster' }); return this; }
  guard(kind: EnemyKind, x: number, back: number) { this.enemies.push({ kind, pos: v3(x, this.y, this.z + back) }); return this; }

  /** open ground with trees at the edges */
  clearing(len: number, half = 14) {
    const { z0, z1 } = this.seg(len, half);
    for (let z = z0 - 4; z > z1 + 3; z -= 7 + this.rnd() * 3) { this.tree(-half + 2.5 + this.rnd() * 2, z); this.tree(half - 2.5 - this.rnd() * 2, z - 3); }
    this.prop('bush', -6, z0 - len * 0.3); this.prop('fern', 5, z0 - len * 0.6); this.prop('rock', -8, z0 - len * 0.8, 1.2);
    this.bugs(z0 - 2, z1 + 2, Math.round(len / 4));
    this.route.push({ k: 'run', z: z1 + 1 });
    return this;
  }
  /** a battlefield: wide ground with sandbag walls and crates for cover, left and right of the middle */
  field(len: number, half = 18, dark = false) {
    const { z0, z1 } = this.seg(len, half, 'dirt');
    for (let z = z0 - 5; z > z1 + 4; z -= 7.5) {
      for (const s of [-1, 1]) {
        const x = s * (4 + this.rnd() * (half - 9)), w = 3 + this.rnd() * 2;
        this.box(x - w / 2, this.y, z, x + w / 2, this.y + 1.15, z - 0.9, 'dirt');           // sandbags: hop over, hide behind
        if (this.rnd() < 0.5) this.prop('crate', x + s * 1.2, z - 2.2, 1);
      }
    }
    this.tree(-half + 2.5, z0 - len * 0.25, dark); this.tree(half - 2.5, z0 - len * 0.7, dark);
    this.prop('banner', -half + 1.5, z0 - 3, 1, 0); this.prop('banner', half - 1.5, z1 + 3, 1, 0);
    if (dark) this.dark.push({ min: v3(-half, this.y - 2, z1), max: v3(half, this.y + 20, z0) });
    this.bugs(z0 - 2, z1 + 2, Math.round(len / 5));
    this.route.push({ k: 'run', z: z1 + 1 });
    return this;
  }
  /** a tiger trap across the path here: the waves appear in the last `depth` metres */
  trap(depth: number, waves: Wave[]) {
    const zBar = this.z, half = this.half, y = this.y;
    this.seg(2.5, half, 'dirt');
    this.gates.push({
      box: { min: v3(-half, y, zBar - 0.6), max: v3(half, y + 5, zBar) },
      zone: { min: v3(-half, y - 1, zBar), max: v3(half, y + 8, zBar + depth) },
      waves: waves.map(w => w.map(([kind, x, back]) => ({ kind, pos: v3(x, y, zBar + back) }))),
    });
    this.route.push({ k: 'run', z: this.z + 0.5 });
    return this;
  }
  /** platforms over a pit: `n` hops */
  gaps(n: number) {
    const half = 12, y = this.y; this.seg(6, half);
    const pit0 = this.z;
    for (let i = 0; i < n; i++) {
      const edge = this.z, start = edge - 2.6, end = start - 5.5, last = i === n - 1;
      if (last) { this.z = start; this.seg(6, half); } else { this.box(-5, y - 6, start, 5, y, end, 'dirt'); this.z = end; }
      this.bugs(edge, start, 3, 1);
      this.route.push({ k: 'hop', at: edge + 0.8, hold: 0.06, land: start - 0.6 });
      if (!last && i % 2 === 0) this.enemies.push({ kind: 'snake', pos: v3(i % 4 ? 2 : -2, y, start - 2.8) });
    }
    const pit1 = this.z + 6;
    this.box(-half, y - 20, pit0, half, y - 14, pit1, 'dark', false);
    this.box(-half - 6, y - 6, pit0, -half, y + 14, pit1, this.wallMat); this.box(half, y - 6, pit0, half + 6, y + 14, pit1, this.wallMat);
    this.route.push({ k: 'run', z: this.z + 1 });
    return this;
  }
  /** a creek to swim across */
  creek(len: number) {
    const half = 14, y = this.y; this.seg(2, half);
    const z0 = this.z;
    for (let i = 0; i < 4; i++) this.box(-half, y - 6 - 0.4 * (i + 1), z0 - i * 0.8, half, y - 0.4 * (i + 1), z0 - (i + 1) * 0.8, 'dirt');
    const bed0 = z0 - 3.2, bed1 = bed0 - len;
    this.box(-half, y - 11, bed0, half, y - 5, bed1, 'dirt');
    for (let i = 0; i < 4; i++) this.box(-half, y - 6 - 1.6 + 0.4 * i, bed1 - i * 0.8, half, y - 1.6 + 0.4 * i, bed1 - (i + 1) * 0.8, 'dirt');
    const z1 = bed1 - 3.2;
    this.water.push({ min: v3(-half, y - 5, z1), max: v3(half, y - 0.25, z0) });
    this.box(-half - 6, y - 12, z0, -half, y + 14, z1, this.wallMat); this.box(half, y - 12, z0, half + 6, y + 14, z1, this.wallMat);
    this.z = z1; this.seg(2, half);
    for (let i = 0; i < Math.round(len / 3); i++) this.glowbugs.push(v3(0, y + 0.6, bed0 - (i + 0.5) * 3));
    this.route.push({ k: 'swim', z: this.z + 0.8 });
    return this;
  }
  /** a cliff of height `h` with roots to climb */
  cliff(h: number) {
    const half = 14, y = this.y; this.seg(8, half);
    const face = this.z, top = y + h;
    this.climbables.push({ min: v3(-2.2, y, face), max: v3(2.2, top + 0.7, face + 0.8) });
    this.box(-2.2, y, face + 0.001, 2.2, top, face + 0.1, 'wood', false);                       // roots drawn on the face
    this.box(-half - 6, y - 6, face, half + 6, top, face - 9, 'stone');                          // the cliff, and the first 9 m on top of it
    this.box(-half - 6, top - 6, face, -half, top + 14, face - 9, this.wallMat); this.box(half, top - 6, face, half + 6, top + 14, face - 9, this.wallMat);
    for (let i = 0; i < Math.round(h / 1.2); i++) this.glowbugs.push(v3(0, y + 1.2 + i * 1.2, face + 0.5));
    this.y = top; this.z = face - 9;
    this.route.push({ k: 'climb', face, top }, { k: 'run', z: this.z + 1 });
    return this;
  }
  /** a ravine crossed by `n` vines, with water far below and roots to climb back up */
  vines(n: number) {
    const half = 14, y = this.y, edge = this.z, far = edge - 7 - (n - 1) * 6.5;
    this.box(-half, y - 22, edge, half, y - 16, far, 'dirt');
    this.water.push({ min: v3(-half, y - 16, far), max: v3(half, y - 11, edge) });
    this.box(-half - 6, y - 23, edge, -half, y + 16, far, this.wallMat); this.box(half, y - 23, edge, half + 6, y + 16, far, this.wallMat);
    this.box(-half - 6, y - 23, edge + 0.01, half + 6, y, edge + 9, 'stone'); this.box(-half - 6, y - 23, far - 0.01, half + 6, y, far - 6, 'stone');
    for (let i = 0; i < n; i++) {
      const vz = edge - 3.5 - i * 6.5;
      this.vineList.push({ anchor: v3(0, y + 12, vz), length: 10 });
      this.box(-3, y + 12, vz - 0.4, 3, y + 12.8, vz + 0.4, 'wood', false);
      this.bugs(vz + 2.5, vz - 2.5, 3, 1.4); this.glowbugs.splice(-3, 3, ...this.glowbugs.slice(-3).map(g => v3(g.x, g.y + 0.2, g.z)));
    }
    this.climbables.push({ min: v3(6, y - 13, edge - 0.8), max: v3(10, y + 0.7, edge) });
    this.box(6, y - 13, edge - 0.1, 10, y, edge - 0.001, 'wood', false);
    for (let i = 0; i < 4; i++) this.glowbugs.push(v3(4 + i, y - 11.6, edge - 3 + i * 0.5));
    this.route.push({ k: 'swing', first: this.vineList.length - n, count: n, land: far });
    this.z = far; this.seg(6, half, 'stone');
    this.route.push({ k: 'run', z: this.z + 1 });
    return this;
  }
  /** stairs down by `h` */
  steps(h: number) {
    const half = this.half, n = Math.round(h / 0.4), y = this.y;
    for (let i = 0; i < n; i++) this.box(-half, y - 12, this.z - i * 0.5, half, y - 0.4 * (i + 1), this.z - (i + 1) * 0.5, 'stone');
    this.box(-half - 6, y - 12, this.z, -half, y + 14, this.z - n * 0.5, this.wallMat); this.box(half, y - 12, this.z, half + 6, y + 14, this.z - n * 0.5, this.wallMat);
    this.z -= n * 0.5; this.y = y - n * 0.4;
    this.seg(3, half);
    this.route.push({ k: 'run', z: this.z + 1 });
    return this;
  }
  /** a huge fallen trunk with a low gap to slide under */
  tunnel() {
    const half = 14, y = this.y; this.seg(3, half);
    const t0 = this.z; this.seg(8, half); const t1 = this.z;
    this.box(-half, y + 1.05, t0, half, y + 5, t1, 'wood'); this.box(-half, y, t0, -3, y + 1.05, t1, 'wood'); this.box(3, y, t0, half, y + 1.05, t1, 'wood');
    this.bugs(t0 - 0.5, t1 + 0.5, 6); this.glowbugs.splice(-6, 6, ...this.glowbugs.slice(-6).map(g => v3(g.x, y + 0.5, g.z)));
    this.seg(3, half);
    this.route.push({ k: 'slide', at: t0 + 1, z: t1 - 0.8 }, { k: 'run', z: this.z + 1 });
    return this;
  }
  /** the bone gate and the boss arena; finishes the level */
  build(id: number, name: string, boss: BossCfg, story: { intro: string[]; outro: string[] }, theme?: LevelDef['theme']): Built {
    const y = this.y;
    this.checkpoint(); this.heart(0);
    const g0 = this.z, g1 = g0 - 8, AX = 20, a1 = g1 - 44;
    this.box(-this.half - 6, y - 6, g0, -3, y + 16, g0 - 4, 'dark'); this.box(3, y - 6, g0, this.half + 6, y + 16, g0 - 4, 'dark'); this.box(-3, y + 4.5, g0, 3, y + 16, g0 - 4, 'dark');
    this.box(-3, y - 6, g0, 3, y, g1, 'dirt'); this.box(-9, y - 6, g0 - 4, -3, y + 16, g1, 'dark'); this.box(3, y - 6, g0 - 4, 9, y + 16, g1, 'dark');
    this.props.push({ kind: 'gate', pos: v3(0, y, g0 - 0.2), yaw: 0, scale: 1 }, { kind: 'skull', pos: v3(-2.2, y, g0 + 1), yaw: 0.4 }, { kind: 'skull', pos: v3(2.2, y, g0 + 1), yaw: -0.4 });
    this.box(-AX, y - 6, g1, AX, y, a1, 'dirt');
    this.box(-AX - 6, y - 6, g1, -AX, y + 16, a1, 'stone'); this.box(AX, y - 6, g1, AX + 6, y + 16, a1, 'stone'); this.box(-AX - 6, y - 6, a1, AX + 6, y + 16, a1 - 6, 'stone');
    this.box(-AX, y - 6, g1 + 0.01, -9, y + 16, g1, 'stone'); this.box(9, y - 6, g1 + 0.01, AX, y + 16, g1, 'stone');
    for (const [px, pz] of [[-9, g1 - 13], [9, g1 - 13], [-9, g1 - 31], [9, g1 - 31]]) this.box(px - 1.2, y, pz - 1.2, px + 1.2, y + 5, pz + 1.2, 'stone');
    this.props.push({ kind: 'bones', pos: v3(-5, y, g1 - 22) }, { kind: 'bones', pos: v3(6, y, g1 - 26) }, { kind: 'banner', pos: v3(-AX + 1.2, y, g1 - 3), yaw: 0 }, { kind: 'banner', pos: v3(AX - 1.2, y, g1 - 3), yaw: 0 });
    this.hearts.push(v3(-13, y + 0.8, g1 - 7), v3(13, y + 0.8, g1 - 7));   // two hearts inside every arena
    this.route.push({ k: 'run', z: g1 - 4 });
    while (this.relics.length < 3) this.relics.push(v3(-AX + 4 + this.relics.length * 3, y + 1, g1 - 40));
    return {
      id, name, spawn: v3(0, 0, 6), blocks: this.blocks, water: this.water, climbables: this.climbables, vines: this.vineList,
      checkpoints: this.checkpoints, glowbugs: this.glowbugs, relics: [this.relics[0], this.relics[1], this.relics[2]],
      weaponPickups: this.weapons, heartPickups: this.hearts, enemies: this.enemies,
      bossArena: { min: v3(-AX, y - 1, a1), max: v3(AX, y + 20, g1 - 1.5) }, bossSpawn: v3(0, y, g1 - 32),
      darkZones: this.dark, voiceTriggers: [], props: this.props, gates: this.gates, hints: this.hints, story, boss, theme,
      route: this.route,
    };
  }
}
