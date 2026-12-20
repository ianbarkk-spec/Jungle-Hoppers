import type { PlayerState } from './player';

export const MAX_HEARTS = 5;
export const INVULN_TIME = 1.0;
export const REVIVE_HEARTS = 2;

/** returns false when the hit is ignored (invulnerable or already down) */
export function damagePlayer(p: PlayerState, amount: number): boolean {
  if (p.mode === 'down' || p.invuln > 0 || amount <= 0) return false;
  p.hearts = Math.max(0, p.hearts - amount);
  p.invuln = INVULN_TIME;
  p.hurtT = 0.35;
  p.attack = null; p.charging = false; p.hopCharge = 0;
  if (p.hearts === 0) { p.mode = 'down'; p.swingVine = -1; p.reviveT = 0; }
  return true;
}

export function revivePlayer(p: PlayerState): void {
  p.hearts = REVIVE_HEARTS;
  p.mode = 'ground';
  p.invuln = INVULN_TIME * 2;
  p.reviveT = 0;
}
