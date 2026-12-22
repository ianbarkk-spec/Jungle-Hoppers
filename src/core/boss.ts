import type { EnemyKind } from './level';
import type { PlayerState } from './player';
import { clamp, distXZ, pointInAABB, v3, type AABB, type Vec3 } from './types';

export type BossAI = 'sleep' | 'stalk' | 'swipeWindup' | 'swipe' | 'pounceWindup' | 'pounce' | 'spinWindup' | 'spin' | 'roar' | 'stunned' | 'dead';
export type BossState = {
  pos: Vec3; yaw: number; hp: number; maxHp: number; baseHp: number; phase: 1 | 2 | 3;
  ai: BossAI; t: number; targetId: string | null;
  cooldown: number; aim: Vec3; from: Vec3; dur: number; roared: number; hurtT: number; hitCd: number; campT: number;
  /** shortest gap between hits that count; it shrinks with more players so a team is not held back */
  hitEvery: number;
};
export const OLD_SCAR = {
  hp: 90, swipeDamage: 1, pounceDamage: 2, pounceWindup: 1.0, blindSideBonus: 1.5, radius: 1.6,
  phase2: 60, phase3: 30, hitEvery: 0.5, spinDamage: 1, spinReach: 4.2, spinWindup: 0.6, spinTime: 0.35, campRange: 3.8, campTime: 1.2, walk: 3.5, turn: 3, swipeWindup: 0.6, swipeReach: 4.2, swipeArcDeg: 120,
  pounceMin: 5, pounceMax: 14, pounceSpeed: 22, pounceHit: 2.6, stun: 2, roar: 1.2,
} as const;

export type BossTuning = { summons?: [EnemyKind[], EnemyKind[]]; pounceFromStart?: boolean; speed?: number };
export function createBoss(pos: Vec3, hp: number = OLD_SCAR.hp): BossState {
  return { pos: { ...pos }, yaw: 0, hp, maxHp: hp, baseHp: hp, phase: 1, ai: 'sleep', t: 0, targetId: null, cooldown: 0.8, aim: v3(0, 0, 0), from: v3(0, 0, 0), dur: 0, roared: 1, hurtT: 0, hitCd: 0, campT: 0, hitEvery: OLD_SCAR.hitEvery };
}

/** more players, more health: half again per extra player, so a team cannot simply mob him */
export function scaleBossForPlayers(b: BossState, players: number): void {
  b.maxHp = Math.round(b.baseHp * (1 + 0.5 * (Math.max(1, players) - 1)));
  b.hp = b.maxHp;
  b.hitEvery = Math.max(0.18, OLD_SCAR.hitEvery / Math.max(1, players));
}

/** his left is +X when he faces +Z */
function onLeft(b: BossState, p: Vec3): boolean {
  return (p.x - b.pos.x) * Math.cos(b.yaw) - (p.z - b.pos.z) * Math.sin(b.yaw) > 0;
}

/** returns the damage actually dealt */
export function damageBoss(b: BossState, amount: number, from: Vec3): number {
  // his hide only gives so often: hits that land sooner than that glance off, however many players swing
  if (b.ai === 'dead' || amount <= 0 || b.hitCd > 0) return 0;
  b.hitCd = b.ai === 'stunned' ? b.hitEvery / 2 : b.hitEvery;
  const dealt = Math.min(b.hp, onLeft(b, from) ? amount * OLD_SCAR.blindSideBonus : amount);
  b.hp -= dealt;
  b.hurtT = 0.2;
  if (b.ai === 'sleep') { b.ai = 'stalk'; b.cooldown = 0.5; }
  if (b.hp <= 0) { b.hp = 0; b.ai = 'dead'; b.t = 0; b.pos.y = 0; return dealt; }
  b.phase = b.hp <= b.maxHp / 3 ? 3 : b.hp <= b.maxHp * 2 / 3 ? 2 : 1;
  return dealt;
}

function circleHitsBox(x: number, z: number, r: number, s: AABB): boolean {
  const cx = clamp(x, s.min.x, s.max.x), cz = clamp(z, s.min.z, s.max.z);
  return Math.hypot(x - cx, z - cz) < r;
}

export function stepBoss(b: BossState, players: PlayerState[], dt: number, arena: AABB, pillars: AABB[] = [], cfg: BossTuning = {}):
  { hits: string[]; damage?: number; summon?: EnemyKind[] } {
  b.hurtT = Math.max(0, b.hurtT - dt);
  b.hitCd = Math.max(0, b.hitCd - dt);
  if (b.ai === 'dead') { b.t += dt; return { hits: [] }; }
  const inArena = players.filter(p => p.mode !== 'down' && pointInAABB(v3(p.pos.x, p.pos.y + 0.9, p.pos.z), arena));
  if (b.ai === 'sleep') {
    if (inArena.length) { b.ai = 'stalk'; b.cooldown = 0.8; }
    return { hits: [] };
  }
  let target: PlayerState | null = null, td = Infinity;
  for (const p of inArena) { const d = distXZ(p.pos, b.pos); if (d < td) { td = d; target = p; } }
  b.targetId = target?.id ?? null;
  const fast = b.phase === 3;

  const turnToward = (x: number, z: number, rate: number) => {
    const want = Math.atan2(x - b.pos.x, z - b.pos.z);
    let diff = want - b.yaw;
    while (diff > Math.PI) diff -= 2 * Math.PI;
    while (diff < -Math.PI) diff += 2 * Math.PI;
    const m = rate * dt;
    b.yaw += clamp(diff, -m, m);
    return Math.abs(diff);
  };

  switch (b.ai) {
    case 'stalk': {
      b.pos.y = 0;
      if (b.roared < b.phase) { b.ai = 'roar'; b.t = OLD_SCAR.roar; b.roared = b.phase; return { hits: [] }; }
      b.cooldown -= dt;
      if (!target) return { hits: [] };
      // his blind left side: he turns at half speed toward anything on his left
      const off = turnToward(target.pos.x, target.pos.z, onLeft(b, target.pos) ? OLD_SCAR.turn / 2 : OLD_SCAR.turn);
      if (td > 3 && off < 1.2) {
        const sp = (fast ? 4.5 : OLD_SCAR.walk) * (cfg.speed ?? 1) * dt;
        const nx = b.pos.x + Math.sin(b.yaw) * sp, nz = b.pos.z + Math.cos(b.yaw) * sp;
        if (!pillars.some(s => circleHitsBox(nx, nz, OLD_SCAR.radius, s))) { b.pos.x = nx; b.pos.z = nz; }
        else { // slide round the pillar
          const sx = b.pos.x + Math.cos(b.yaw) * sp, sz = b.pos.z - Math.sin(b.yaw) * sp;
          if (!pillars.some(s => circleHitsBox(sx, sz, OLD_SCAR.radius, s))) { b.pos.x = sx; b.pos.z = sz; }
        }
        b.pos.x = clamp(b.pos.x, arena.min.x + OLD_SCAR.radius, arena.max.x - OLD_SCAR.radius);
        b.pos.z = clamp(b.pos.z, arena.min.z + OLD_SCAR.radius, arena.max.z - OLD_SCAR.radius);
      }
      // someone hugging his flank where the claws cannot reach: tail whip
      if (td < OLD_SCAR.campRange && off > 1.0) b.campT += dt; else b.campT = Math.max(0, b.campT - dt);
      if (b.campT >= OLD_SCAR.campTime) { b.campT = 0; b.ai = 'spinWindup'; b.t = OLD_SCAR.spinWindup; return { hits: [] }; }
      if (b.cooldown <= 0) {
        if (td < 4.5 && off < 1.0) { b.ai = 'swipeWindup'; b.t = fast ? 0.5 : OLD_SCAR.swipeWindup; }
        else if ((b.phase >= 2 || cfg.pounceFromStart) && td >= OLD_SCAR.pounceMin) {
          b.ai = 'pounceWindup'; b.t = OLD_SCAR.pounceWindup;
          const k = Math.min(1, OLD_SCAR.pounceMax / td);
          b.aim = v3(
            clamp(b.pos.x + (target.pos.x - b.pos.x) * k, arena.min.x + OLD_SCAR.radius, arena.max.x - OLD_SCAR.radius), 0,
            clamp(b.pos.z + (target.pos.z - b.pos.z) * k, arena.min.z + OLD_SCAR.radius, arena.max.z - OLD_SCAR.radius));
          b.yaw = Math.atan2(b.aim.x - b.pos.x, b.aim.z - b.pos.z);
        }
      }
      return { hits: [] };
    }
    case 'swipeWindup': {
      b.t -= dt;
      if (b.t <= 0) { b.ai = 'swipe'; b.t = 0.3; return swipeHits(b, players); }
      return { hits: [] };
    }
    case 'swipe': {
      b.t -= dt;
      if (b.t <= 0) { b.ai = 'stalk'; b.cooldown = fast ? 0.7 : 1.2; }
      return { hits: [] };
    }
    case 'spinWindup': {
      b.t -= dt;
      if (b.t <= 0) {
        b.ai = 'spin'; b.t = OLD_SCAR.spinTime;
        // the tail sweeps low all the way round: a hop clears it
        const hits = players.filter(p => p.mode !== 'down' && distXZ(p.pos, b.pos) <= OLD_SCAR.spinReach && p.pos.y < 0.5).map(p => p.id);
        return { hits, damage: OLD_SCAR.spinDamage };
      }
      return { hits: [] };
    }
    case 'spin': {
      b.t -= dt;
      b.yaw += Math.PI * 2 / OLD_SCAR.spinTime * dt;
      if (b.t <= 0) { b.ai = 'stalk'; b.cooldown = fast ? 0.6 : 1.0; }
      return { hits: [] };
    }
    case 'pounceWindup': {
      b.t -= dt;
      if (b.t <= 0) {
        b.ai = 'pounce'; b.from = { ...b.pos };
        b.dur = Math.max(0.35, distXZ(b.pos, b.aim) / OLD_SCAR.pounceSpeed); b.t = 0;
      }
      return { hits: [] };
    }
    case 'pounce': {
      b.t += dt;
      const k = Math.min(1, b.t / b.dur);
      const nx = b.from.x + (b.aim.x - b.from.x) * k, nz = b.from.z + (b.aim.z - b.from.z) * k;
      if (pillars.some(s => circleHitsBox(nx, nz, OLD_SCAR.radius * 0.8, s))) {
        b.ai = 'stunned'; b.t = OLD_SCAR.stun; b.pos.y = 0; return { hits: [] };
      }
      b.pos.x = nx; b.pos.z = nz; b.pos.y = Math.sin(k * Math.PI) * 2.5;
      if (k >= 1) {
        b.pos.y = 0; b.ai = 'stalk'; b.cooldown = fast ? 0.9 : 1.6;
        const hits = players.filter(p => p.mode !== 'down' && distXZ(p.pos, b.pos) <= OLD_SCAR.pounceHit && p.pos.y < 3).map(p => p.id);
        return { hits, damage: OLD_SCAR.pounceDamage };
      }
      return { hits: [] };
    }
    case 'roar': {
      b.t -= dt;
      if (b.t <= 0) {
        b.ai = 'stalk'; b.cooldown = 1.0;
        const sm = cfg.summons ?? [['snake', 'snake'], ['spider', 'spider', 'spider']];
        return { hits: [], summon: b.phase === 2 ? sm[0] : sm[1] };
      }
      return { hits: [] };
    }
    case 'stunned': {
      b.t -= dt;
      if (b.t <= 0) { b.ai = 'stalk'; b.cooldown = 1.0; }
      return { hits: [] };
    }
  }
  return { hits: [] };
}

function swipeHits(b: BossState, players: PlayerState[]): { hits: string[]; damage: number } {
  const cosHalf = Math.cos(OLD_SCAR.swipeArcDeg * Math.PI / 360);
  const fx = Math.sin(b.yaw), fz = Math.cos(b.yaw);
  const hits: string[] = [];
  for (const p of players) {
    if (p.mode === 'down') continue;
    const dx = p.pos.x - b.pos.x, dz = p.pos.z - b.pos.z, d = Math.hypot(dx, dz);
    if (d > OLD_SCAR.swipeReach || p.pos.y > 1.6) continue;   // a big hop clears the swipe
    if (d > 1 && (dx * fx + dz * fz) / d < cosHalf) continue;
    hits.push(p.id);
  }
  return { hits, damage: OLD_SCAR.swipeDamage };
}
