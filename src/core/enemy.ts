import { groundY } from './collision';
import type { EnemyKind } from './level';
import type { PlayerState, Terrain } from './player';
import { distXZ, type Vec3 } from './types';

export type EnemyAI = 'idle' | 'chase' | 'windup' | 'strike' | 'recover' | 'dead';
export type EnemyState = {
  id: string; kind: EnemyKind; pos: Vec3; yaw: number; hp: number;
  ai: EnemyAI; t: number; targetId: string | null; home: Vec3;
  returning: boolean; hurtT: number;
};
export type EnemyDef = {
  hp: number; speed: number; aggro: number; reach: number; damage: number;
  windup: number; recover: number; radius: number;
  /** when set, the strike is a straight charge at this speed lasting `chargeTime` */
  charge?: number; chargeTime?: number;
};

export const ENEMIES: Record<EnemyKind, EnemyDef> = {
  snake: { hp: 2, speed: 3, aggro: 10, reach: 1.2, damage: 1, windup: 0.5, recover: 0.8, radius: 0.45 },
  spider: { hp: 3, speed: 4, aggro: 10, reach: 1.3, damage: 1, windup: 0.4, recover: 0.7, radius: 0.55 },
  boar: { hp: 5, speed: 3, aggro: 10, reach: 6, damage: 1, windup: 0.7, recover: 1.2, radius: 0.7, charge: 7, chargeTime: 1.1 },
  tiger: { hp: 8, speed: 6, aggro: 10, reach: 1.9, damage: 2, windup: 0.5, recover: 0.9, radius: 0.85 },
};
export const LEASH = 25;

export function createEnemy(id: string, kind: EnemyKind, pos: Vec3): EnemyState {
  return { id, kind, pos: { ...pos }, yaw: 0, hp: ENEMIES[kind].hp, ai: 'idle', t: 0, targetId: null, home: { ...pos }, returning: false, hurtT: 0 };
}

/** walk on the ground toward (tx,tz); refuses to step off ledges or up walls */
export function walkToward(pos: Vec3, tx: number, tz: number, speed: number, dt: number, t: Terrain): number {
  const dx = tx - pos.x, dz = tz - pos.z;
  const d = Math.hypot(dx, dz);
  if (d < 1e-4) return 0;
  const step = Math.min(d, speed * dt);
  const nx = pos.x + dx / d * step, nz = pos.z + dz / d * step;
  const g = groundY({ x: nx, y: pos.y + 0.6, z: nz }, t.solids);
  if (g === -Infinity || pos.y - g > 1.5) return 0; // pit or big drop
  pos.x = nx; pos.z = nz; pos.y = g;
  return step;
}

function nearestPlayer(e: { pos: Vec3 }, players: PlayerState[], range: number): PlayerState | null {
  let best: PlayerState | null = null, bd = range;
  for (const p of players) {
    if (p.mode === 'down') continue;
    if (Math.abs(p.pos.y - e.pos.y) > 4) continue;
    const d = distXZ(p.pos, e.pos);
    if (d <= bd) { bd = d; best = p; }
  }
  return best;
}

export function damageEnemy(e: EnemyState, amount: number, knockback: Vec3): void {
  if (e.ai === 'dead') return;
  e.hp = Math.max(0, e.hp - amount);
  e.hurtT = 0.25;
  e.pos.x += knockback.x * 0.15; e.pos.z += knockback.z * 0.15;
  if (e.hp === 0) { e.ai = 'dead'; e.t = 0; e.targetId = null; }
  else if (e.ai !== 'strike') { e.ai = 'recover'; e.t = 0.3; }
}

export function stepEnemy(e: EnemyState, players: PlayerState[], dt: number, t: Terrain): { hitPlayerId?: string } {
  const def = ENEMIES[e.kind];
  e.hurtT = Math.max(0, e.hurtT - dt);
  if (e.ai === 'dead') { e.t += dt; return {}; }
  const target = e.targetId ? players.find(p => p.id === e.targetId && p.mode !== 'down') ?? null : null;
  const face = (x: number, z: number) => { if (Math.hypot(x - e.pos.x, z - e.pos.z) > 0.05) e.yaw = Math.atan2(x - e.pos.x, z - e.pos.z); };

  switch (e.ai) {
    case 'idle': {
      const homeD = distXZ(e.pos, e.home);
      if (e.returning) {
        face(e.home.x, e.home.z);
        const moved = walkToward(e.pos, e.home.x, e.home.z, def.speed, dt, t);
        if (homeD < 0.5 || moved === 0) e.returning = false;
        return {};
      }
      const p = nearestPlayer(e, players, def.aggro);
      if (p) { e.targetId = p.id; e.ai = 'chase'; }
      else if (homeD > 0.5) { face(e.home.x, e.home.z); walkToward(e.pos, e.home.x, e.home.z, def.speed * 0.5, dt, t); }
      return {};
    }
    case 'chase': {
      if (!target || distXZ(e.pos, e.home) > LEASH || distXZ(target.pos, e.pos) > def.aggro * 2) {
        e.ai = 'idle'; e.targetId = null; e.returning = true; return {};
      }
      face(target.pos.x, target.pos.z);
      const d = distXZ(e.pos, target.pos);
      if (d <= def.reach && Math.abs(target.pos.y - e.pos.y) < 2.5) { e.ai = 'windup'; e.t = def.windup; }
      else walkToward(e.pos, target.pos.x, target.pos.z, def.speed, dt, t);
      return {};
    }
    case 'windup': {
      e.t -= dt;
      if (target && !def.charge) face(target.pos.x, target.pos.z);
      if (e.t <= 0) { e.ai = 'strike'; e.t = def.charge ? def.chargeTime ?? 1 : 0; }
      return {};
    }
    case 'strike': {
      const hitRange = def.charge ? def.radius + 0.7 : def.reach + 0.5;
      let hit: string | undefined;
      const tryHit = () => {
        for (const p of players) {
          if (p.mode === 'down') continue;
          if (distXZ(p.pos, e.pos) <= hitRange && Math.abs(p.pos.y - e.pos.y) < 1.8) { hit = p.id; return; }
        }
      };
      if (def.charge) {
        e.t -= dt;
        const moved = walkToward(e.pos, e.pos.x + Math.sin(e.yaw) * 5, e.pos.z + Math.cos(e.yaw) * 5, def.charge, dt, t);
        tryHit();
        if (hit || e.t <= 0 || moved === 0) { e.ai = 'recover'; e.t = def.recover; }
      } else {
        tryHit();
        e.ai = 'recover'; e.t = def.recover;
      }
      return hit ? { hitPlayerId: hit } : {};
    }
    case 'recover': {
      e.t -= dt;
      if (e.t <= 0) e.ai = e.targetId ? 'chase' : 'idle';
      return {};
    }
  }
  return {};
}
