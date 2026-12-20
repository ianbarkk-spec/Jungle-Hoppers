import type { PlayerState } from './player';
import type { PlayerInput, Vec3 } from './types';

export type AttackKind = 'punch1' | 'punch2' | 'kick' | 'heavy' | 'stickSwing' | 'stickHeavy';
export type AttackState = { kind: AttackKind; t: number; hitDone: boolean; combo: number };
export type AttackDef = { damage: number; range: number; arcDeg: number; windup: number; duration: number; knockback: number };

export const ATTACKS: Record<AttackKind, AttackDef> = {
  punch1: { damage: 1, range: 1.6, arcDeg: 100, windup: 0.12, duration: 0.32, knockback: 2 },
  punch2: { damage: 1, range: 1.6, arcDeg: 100, windup: 0.12, duration: 0.32, knockback: 2 },
  kick: { damage: 2, range: 1.6, arcDeg: 100, windup: 0.2, duration: 0.45, knockback: 4 },
  heavy: { damage: 3, range: 1.6, arcDeg: 100, windup: 0.25, duration: 0.6, knockback: 6 },
  stickSwing: { damage: 2, range: 2.2, arcDeg: 120, windup: 0.18, duration: 0.42, knockback: 4 },
  stickHeavy: { damage: 4, range: 2.2, arcDeg: 120, windup: 0.35, duration: 0.75, knockback: 8 },
};
export const HEAVY_HOLD = 0.4;
export const COMBO_WINDOW = 0.5;

const FIST_CHAIN: AttackKind[] = ['punch1', 'punch2', 'kick'];

function canAttack(p: PlayerState): boolean { return p.mode === 'ground' || p.mode === 'air'; }

function start(p: PlayerState, heavy: boolean) {
  let kind: AttackKind;
  let combo = 0;
  if (p.weapon === 'stick') kind = heavy ? 'stickHeavy' : 'stickSwing';
  else if (heavy) kind = 'heavy';
  else {
    combo = p.comboT > 0 ? (p.attackComboNext) : 0;
    kind = FIST_CHAIN[combo % FIST_CHAIN.length];
  }
  p.attack = { kind, t: 0, hitDone: false, combo };
  p.attackComboNext = heavy ? 0 : (combo + 1) % FIST_CHAIN.length;
  p.comboT = 0;
}

/** Tap (release before 0.4 s) starts a light attack; holding 0.4 s starts a heavy one. */
export function stepAttack(p: PlayerState, input: PlayerInput, dt: number): void {
  const pressed = input.attack && !p.attackHeld;
  const released = !input.attack && p.attackHeld;
  p.attackHeld = input.attack;
  if (!canAttack(p)) { p.attack = null; p.attackHoldT = 0; p.attackQueued = false; return; }

  if (p.attack) {
    p.attack.t += dt;
    if (released) p.attackQueued = true; // buffered tap
    if (p.attack.t >= ATTACKS[p.attack.kind].duration) { p.attack = null; p.comboT = COMBO_WINDOW; }
    else return;
  } else {
    p.comboT = Math.max(0, p.comboT - dt);
  }

  if (p.attackQueued) { p.attackQueued = false; p.attackHoldT = 0; start(p, false); return; }
  if (pressed) p.attackHoldT = 0;
  if (input.attack) {
    if (p.attackHoldT >= 0) {
      p.attackHoldT += dt;
      if (p.attackHoldT >= HEAVY_HOLD) { p.attackHoldT = -1; start(p, true); }
    }
  } else if (released && p.attackHoldT >= 0) {
    start(p, false);
    p.attackHoldT = 0;
  } else {
    p.attackHoldT = 0;
  }
}

export type Target = { id: string; pos: Vec3; radius: number };
export type Hit = { id: string; damage: number; knockback: Vec3 };

/** call every step; returns hits exactly once per attack, when its windup ends */
export function resolveHits(p: PlayerState, targets: Target[]): Hit[] {
  const a = p.attack;
  if (!a || a.hitDone) return [];
  const def = ATTACKS[a.kind];
  if (a.t < def.windup) return [];
  a.hitDone = true;
  const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
  const cosHalf = Math.cos(def.arcDeg * Math.PI / 360);
  const out: Hit[] = [];
  for (const t of targets) {
    const dx = t.pos.x - p.pos.x, dz = t.pos.z - p.pos.z;
    const d = Math.hypot(dx, dz);
    if (d > def.range + t.radius) continue;
    if (Math.abs(t.pos.y - p.pos.y) > 2.5 + t.radius) continue;
    // big targets right on top of the player always count as in front
    if (d > t.radius + 0.3 && (dx * fx + dz * fz) / d < cosHalf) continue;
    const n = d || 1;
    out.push({ id: t.id, damage: def.damage, knockback: { x: dx / n * def.knockback, y: 0, z: dz / n * def.knockback } });
  }
  return out;
}
