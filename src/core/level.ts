import { boxHits, groundY } from './collision';
import { TUNING, type Terrain, type Vine } from './player';
import { pointInAABB, v3, type AABB, type Vec3 } from './types';

export type Mat = 'grass' | 'dirt' | 'stone' | 'wood' | 'leaf' | 'water' | 'dark';
export type Block = AABB & { mat: Mat; solid?: boolean };
export type EnemyKind = 'snake' | 'spider' | 'boar' | 'tiger' | 'soldier';
export type PropKind = 'bones' | 'bush' | 'fern' | 'rock' | 'mushroom' | 'gate' | 'skull' | 'crate' | 'banner';
export type LevelDef = {
  id: number; name: string; spawn: Vec3; blocks: Block[]; water: AABB[];
  climbables: AABB[]; vines: Vine[]; checkpoints: Vec3[]; glowbugs: Vec3[]; relics: [Vec3, Vec3, Vec3];
  weaponPickups: { pos: Vec3; weapon: 'stick' | 'blaster' }[]; heartPickups: Vec3[];
  enemies: { kind: EnemyKind; pos: Vec3 }[]; bossArena: AABB; bossSpawn: Vec3;
  darkZones: AABB[]; voiceTriggers: { zone: AABB; line: string }[];
  /** decoration only, never collides */
  props: { kind: PropKind; pos: Vec3; yaw?: number; scale?: number }[];
  /** tiger traps: a barrier across the path that only opens once every wave in its zone is beaten */
  gates: Gate[];
  /** tips shown once, when a player first gets this far along -Z */
  hints: { z: number; text: string }[];
  /** the giant tiger at the end; left out, it is Old Scar */
  boss?: BossCfg;
  /** colours for this land */
  theme?: { colors?: Partial<Record<Mat, number>>; fog?: number };
  /** story pages shown before the level and after its boss */
  story?: { intro: string[]; outro: string[] };
};
export type BossCfg = {
  name: string; hp: number; fur: number; scale: number; scar: boolean;
  /** what answers his roar in phase 2 and in phase 3 */
  summons: [EnemyKind[], EnemyKind[]];
  pounceFromStart?: boolean; speed?: number;
  /** the move earned for beating him: its save id and how it is shown */
  rewardId: string; reward: string;
};
export type Gate = { box: AABB; zone: AABB; waves: { kind: EnemyKind; pos: Vec3 }[][] };

export function terrainOf(def: LevelDef): Terrain {
  return {
    solids: def.blocks.filter(b => b.solid !== false).map(b => ({ min: b.min, max: b.max })),
    water: def.water, climbables: def.climbables, vines: def.vines,
  };
}

/** returns a list of problems; empty means the level is usable */
export function validateLevel(def: LevelDef): string[] {
  const errs: string[] = [];
  const solids = terrainOf(def).solids;
  const floorNear = (p: Vec3) => { const g = groundY(p, solids); return g > -Infinity && p.y - g <= 2 && p.y - g >= -0.5; };
  const body = (p: Vec3) => v3(p.x, p.y + TUNING.halfExtents.y + 0.02, p.z);
  if (boxHits(body(def.spawn), TUNING.halfExtents, solids)) errs.push('spawn is inside a block');
  else if (!floorNear(def.spawn)) errs.push('spawn has no floor within 2 m');
  if (!Array.isArray(def.relics) || def.relics.length !== 3) errs.push(`level needs exactly 3 relics, has ${def.relics?.length}`);
  if (def.checkpoints.length === 0) errs.push('level needs at least one checkpoint');
  def.checkpoints.forEach((c, i) => {
    if (!floorNear(c)) errs.push(`checkpoint ${i} has no floor within 2 m below`);
    else if (boxHits(body(c), TUNING.halfExtents, solids)) errs.push(`checkpoint ${i} is inside a block`);
  });
  def.enemies.forEach((e, i) => {
    if (groundY(v3(e.pos.x, e.pos.y + 0.5, e.pos.z), solids) === -Infinity) errs.push(`enemy ${i} (${e.kind}) has no ground under it`);
  });
  if (!pointInAABB(v3(def.bossSpawn.x, def.bossSpawn.y + 0.5, def.bossSpawn.z), def.bossArena)) errs.push('boss spawn is outside the boss arena');
  for (const b of def.blocks) {
    if (b.min.x >= b.max.x || b.min.y >= b.max.y || b.min.z >= b.max.z) { errs.push('a block has zero or negative size'); break; }
  }
  def.vines.forEach((vn, i) => { if (vn.length <= 0) errs.push(`vine ${i} has no length`); });
  def.gates.forEach((g, i) => {
    if (g.waves.length === 0 || g.waves.some(w => w.length === 0)) errs.push(`trap ${i} has an empty wave`);
    for (const w of g.waves) for (const e of w) {
      if (groundY(v3(e.pos.x, e.pos.y + 0.5, e.pos.z), solids) === -Infinity) errs.push(`trap ${i} has a ${e.kind} with no ground under it`);
    }
  });
  return errs;
}
