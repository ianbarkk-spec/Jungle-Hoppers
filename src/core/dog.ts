import { groundY } from './collision';
import type { Target } from './combat';
import { walkToward } from './enemy';
import type { PlayerState, Terrain } from './player';
import { distXZ, type Vec3 } from './types';

export type DogAI = 'follow' | 'attack' | 'rest' | 'revive';
export type DogState = {
  ownerId: string; pos: Vec3; yaw: number; hp: number;
  ai: DogAI; t: number; targetId: string | null; biteT: number; moving: boolean;
};
export const DOG = { hp: 6, speed: 9, follow: 3, bite: 1, biteEvery: 1.0, rest: 8, reviveTime: 6, leash: 15, safeRadius: 6 } as const;

export function createDog(ownerId: string, pos: Vec3): DogState {
  return { ownerId, pos: { ...pos }, yaw: 0, hp: DOG.hp, ai: 'follow', t: 0, targetId: null, biteT: 0, moving: false };
}

export function damageDog(d: DogState, amount: number): void {
  if (d.ai === 'rest') return;
  d.hp = Math.max(0, d.hp - amount);
  if (d.hp === 0) { d.ai = 'rest'; d.t = DOG.rest; d.targetId = null; }
}

function runTo(d: DogState, x: number, z: number, stopAt: number, dt: number, t: Terrain): number {
  const dist = Math.hypot(x - d.pos.x, z - d.pos.z);
  d.moving = false;
  if (dist > stopAt) {
    d.yaw = Math.atan2(x - d.pos.x, z - d.pos.z);
    const k = (dist - stopAt) / dist;
    d.moving = walkToward(d.pos, d.pos.x + (x - d.pos.x) * k, d.pos.z + (z - d.pos.z) * k, DOG.speed, dt, t) > 0;
  }
  return dist;
}

export function stepDog(d: DogState, owner: PlayerState, others: PlayerState[], enemies: Target[], dt: number, t: Terrain):
  { hitEnemyId?: string; revivedPlayerId?: string } {
  d.biteT = Math.max(0, d.biteT - dt);
  if (d.ai === 'rest') {
    d.moving = false;
    d.t -= dt;
    if (d.t <= 0) { d.ai = 'follow'; d.hp = DOG.hp; }
    return {};
  }

  // someone needs help?
  const down = owner.mode === 'down' ? owner : others.find(p => p.mode === 'down') ?? null;
  if (down) {
    const safe = !enemies.some(e => distXZ(e.pos, down.pos) <= DOG.safeRadius);
    if (safe) {
      if (d.ai !== 'revive') { d.ai = 'revive'; d.t = 0; }
      const dist = runTo(d, down.pos.x, down.pos.z, 1.2, dt, t);
      if (dist <= 1.6) {
        d.t += dt;
        if (d.t >= DOG.reviveTime) { d.ai = 'follow'; d.t = 0; return { revivedPlayerId: down.id }; }
      }
      return {};
    }
  }
  if (d.ai === 'revive') { d.ai = 'follow'; d.t = 0; }

  const target = d.targetId ? enemies.find(e => e.id === d.targetId) ?? null : null;
  if (target && distXZ(target.pos, owner.pos) <= DOG.leash && owner.mode !== 'down') {
    d.ai = 'attack';
    const dist = runTo(d, target.pos.x, target.pos.z, target.radius + 0.6, dt, t);
    if (dist <= target.radius + 1.0 && d.biteT <= 0) { d.biteT = DOG.biteEvery; return { hitEnemyId: target.id }; }
    return {};
  }
  d.targetId = null;
  d.ai = 'follow';

  // can't climb or swim well: hop back to the owner's side when left far behind
  const far = distXZ(d.pos, owner.pos);
  const ownerSettled = owner.mode === 'ground';
  if (ownerSettled && (far > 14 || Math.abs(owner.pos.y - d.pos.y) > 2.5)) {
    const bx = owner.pos.x - Math.sin(owner.yaw) * 1.5, bz = owner.pos.z - Math.cos(owner.yaw) * 1.5;
    const g = groundY({ x: bx, y: owner.pos.y + 0.6, z: bz }, t.solids);
    if (g > -Infinity && Math.abs(g - owner.pos.y) < 1) { d.pos.x = bx; d.pos.z = bz; d.pos.y = g; d.moving = false; return {}; }
  }
  runTo(d, owner.pos.x, owner.pos.z, DOG.follow, dt, t);
  return {};
}
