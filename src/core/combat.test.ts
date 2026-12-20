import { describe, it, expect } from 'vitest';
import { ATTACKS, stepAttack, resolveHits } from './combat';
import { damagePlayer, revivePlayer, MAX_HEARTS, INVULN_TIME, REVIVE_HEARTS } from './health';
import { createPlayer } from './player';
import { NO_INPUT, v3, type PlayerInput } from './types';

const DT = 1 / 60;
const inp = (o: Partial<PlayerInput>): PlayerInput => ({ ...NO_INPUT, ...o });
const mk = () => { const p = createPlayer('a', v3(0, 0, 0)); p.mode = 'ground'; p.yaw = 0; return p; };
/** tap attack, then idle until the attack ends; returns the kinds seen */
function tap(p: ReturnType<typeof mk>, gapAfter = 0): string {
  stepAttack(p, inp({ attack: true }), DT);
  stepAttack(p, NO_INPUT, DT);
  const kind = p.attack!.kind;
  while (p.attack) stepAttack(p, NO_INPUT, DT);
  for (let t = 0; t < gapAfter; t += DT) stepAttack(p, NO_INPUT, DT);
  return kind;
}

describe('health', () => {
  it('damage drops hearts and gives invulnerability', () => {
    const p = mk();
    expect(damagePlayer(p, 1)).toBe(true);
    expect(p.hearts).toBe(MAX_HEARTS - 1);
    expect(p.invuln).toBe(INVULN_TIME);
    expect(damagePlayer(p, 1)).toBe(false);
    expect(p.hearts).toBe(MAX_HEARTS - 1);
  });
  it('zero hearts means down, and a downed player cannot be hurt', () => {
    const p = mk(); p.hearts = 1;
    damagePlayer(p, 2);
    expect(p.hearts).toBe(0); expect(p.mode).toBe('down');
    p.invuln = 0; expect(damagePlayer(p, 1)).toBe(false);
  });
  it('revive gives 2 hearts', () => {
    const p = mk(); p.hearts = 1; damagePlayer(p, 1); revivePlayer(p);
    expect(p.hearts).toBe(REVIVE_HEARTS); expect(p.mode).toBe('ground'); expect(p.invuln).toBeGreaterThan(0);
  });
});

describe('attacks', () => {
  it('three quick taps give punch1, punch2, kick', () => {
    const p = mk();
    expect([tap(p), tap(p), tap(p)]).toEqual(['punch1', 'punch2', 'kick']);
  });
  it('a slow second tap restarts the combo', () => {
    const p = mk();
    expect(tap(p, 0.7)).toBe('punch1');
    expect(tap(p)).toBe('punch1');
  });
  it('holding attack gives a heavy', () => {
    const p = mk();
    for (let t = 0; t < 0.45; t += DT) stepAttack(p, inp({ attack: true }), DT);
    expect(p.attack?.kind).toBe('heavy');
  });
  it('with the stick, tap gives stickSwing and hold gives stickHeavy', () => {
    const p = mk(); p.weapon = 'stick';
    expect(tap(p)).toBe('stickSwing');
    for (let t = 0; t < 0.45; t += DT) stepAttack(p, inp({ attack: true }), DT);
    expect(p.attack?.kind).toBe('stickHeavy');
  });
  it('hits a target in front once, at the end of the windup', () => {
    const p = mk(); // yaw 0 faces +Z
    const targets = [{ id: 'front', pos: v3(0, 0, 1.5), radius: 0.3 }, { id: 'behind', pos: v3(0, 0, -1.2), radius: 0.3 }];
    stepAttack(p, inp({ attack: true }), DT); stepAttack(p, NO_INPUT, DT);
    const hits: string[] = [];
    let first = -1, t = 0;
    while (p.attack) {
      for (const h of resolveHits(p, targets)) { hits.push(h.id); if (first < 0) first = t; }
      stepAttack(p, NO_INPUT, DT); t += DT;
    }
    expect(hits).toEqual(['front']);
    expect(first).toBeGreaterThanOrEqual(ATTACKS.punch1.windup - 2 * DT);
  });
  it('stick reaches further than fists', () => {
    expect(ATTACKS.stickSwing.range).toBe(2.2); expect(ATTACKS.punch1.range).toBe(1.6);
    expect(ATTACKS.kick.damage).toBe(2); expect(ATTACKS.heavy.damage).toBe(3); expect(ATTACKS.stickHeavy.damage).toBe(4);
  });
  it('a downed or swimming player cannot attack', () => {
    const p = mk(); p.mode = 'down';
    stepAttack(p, inp({ attack: true }), DT); stepAttack(p, NO_INPUT, DT);
    expect(p.attack).toBeNull();
  });
});

describe('dodging', () => {
  it('pressing slide in the middle of a swing cancels it and slides away', async () => {
    const { stepPlayer } = await import('./player');
    const t = { solids: [{ min: v3(-50, -1, -50), max: v3(50, 0, 50) }], water: [], climbables: [], vines: [] };
    const p = mk(); p.weapon = 'stick';
    for (let i = 0; i < 12; i++) stepPlayer(p, NO_INPUT, DT, t);
    stepAttack(p, inp({ attack: true }), DT); stepAttack(p, NO_INPUT, DT);
    expect(p.attack).not.toBeNull();
    stepAttack(p, NO_INPUT, DT); stepPlayer(p, inp({ slide: true, moveZ: 1 }), DT, t);
    expect(p.mode).toBe('slide'); expect(p.attack).toBeNull();
  });
});
