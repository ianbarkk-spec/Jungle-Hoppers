import { describe, it, expect } from 'vitest';
import { createPlayer, stepPlayer, TUNING, type Terrain } from './player';
import { NO_INPUT, v3, type PlayerInput } from './types';

const flat = (): Terrain => ({ solids: [{ min: v3(-200, -1, -200), max: v3(200, 0, 200) }], water: [], climbables: [], vines: [] });
const inp = (o: Partial<PlayerInput>): PlayerInput => ({ ...NO_INPUT, ...o });
const DT = 1 / 60;
function run(p: ReturnType<typeof createPlayer>, t: Terrain, seconds: number, i: PlayerInput, each?: () => void) {
  for (let k = 0; k < Math.round(seconds * 60); k++) { stepPlayer(p, i, DT, t); each?.(); }
}
function settle(p: ReturnType<typeof createPlayer>, t: Terrain) { run(p, t, 0.2, NO_INPUT); }

describe('stepPlayer', () => {
  it('tap hop reaches about 1.2 m', () => {
    const t = flat(); const p = createPlayer('a', v3(0, 0, 0)); settle(p, t);
    stepPlayer(p, inp({ hop: true }), DT, t);
    let apex = 0; run(p, t, 1.5, NO_INPUT, () => { apex = Math.max(apex, p.pos.y); });
    expect(apex).toBeGreaterThan(1.1); expect(apex).toBeLessThan(1.3);
  });
  it('fully charged hop reaches about 2.8 m', () => {
    const t = flat(); const p = createPlayer('a', v3(0, 0, 0)); settle(p, t);
    let apex = 0; run(p, t, 2.5, inp({ hop: true }), () => { apex = Math.max(apex, p.pos.y); });
    expect(apex).toBeGreaterThan(2.65); expect(apex).toBeLessThan(2.95);
  });
  it('holding hop after a charged hop does not hop again until released', () => {
    const t = flat(); const p = createPlayer('a', v3(0, 0, 0)); settle(p, t);
    run(p, t, 3.5, inp({ hop: true }));
    expect(p.mode).toBe('ground');
  });
  it('run reaches 6 m/s forward relative to the camera', () => {
    const t = flat(); const p = createPlayer('a', v3(0, 0, 0)); settle(p, t);
    run(p, t, 1, inp({ moveZ: 1 }));
    expect(Math.hypot(p.vel.x, p.vel.z)).toBeCloseTo(TUNING.run, 1);
    expect(p.pos.z).toBeLessThan(-4); // camYaw 0 looks down -Z
    expect(p.anim).toBe('run');
  });
  it('slide lasts 0.6 s', () => {
    const t = flat(); const p = createPlayer('a', v3(0, 0, 0)); settle(p, t);
    run(p, t, 0.5, inp({ moveZ: 1 }));
    stepPlayer(p, inp({ moveZ: 1, slide: true }), DT, t);
    expect(p.mode).toBe('slide');
    run(p, t, 0.5, inp({ moveZ: 1 })); expect(p.mode).toBe('slide');
    run(p, t, 0.2, inp({ moveZ: 1 })); expect(p.mode).toBe('ground');
  });
  it('a slide keeps going under a low ceiling until there is room to stand', () => {
    const t = flat(); t.solids.push({ min: v3(-2, 1.0, -30), max: v3(2, 3, -3) });
    const p = createPlayer('a', v3(0, 0, 0)); settle(p, t);
    run(p, t, 0.45, inp({ moveZ: 1 }));
    stepPlayer(p, inp({ moveZ: 1, slide: true }), DT, t);
    run(p, t, 0.9, inp({ moveZ: 1 }));
    expect(p.pos.z).toBeLessThan(-3);
    expect(p.mode).toBe('slide');
  });
  it('entering water sets swim, and hop swims up', () => {
    const t: Terrain = { solids: [{ min: v3(-50, -6, -50), max: v3(50, -5, 50) }], water: [{ min: v3(-50, -5, -50), max: v3(50, 0, 50) }], climbables: [], vines: [] };
    const p = createPlayer('a', v3(0, 1, 0));
    run(p, t, 1.0, inp({ slide: true }));
    expect(p.mode).toBe('swim');
    const y = p.pos.y; run(p, t, 0.3, inp({ hop: true }));
    expect(p.pos.y).toBeGreaterThan(y);
  });
  it('grab on a ladder sets climb and stick-up raises the player', () => {
    const t = flat(); t.climbables.push({ min: v3(-1, 0, -1), max: v3(1, 6, 1) });
    const p = createPlayer('a', v3(0, 0, 0)); settle(p, t);
    stepPlayer(p, inp({ grab: true }), DT, t);
    expect(p.mode).toBe('climb');
    run(p, t, 1, inp({ moveZ: 1 }));
    expect(p.pos.y).toBeCloseTo(TUNING.climb, 1);
  });
  it('swing keeps the vine length', () => {
    const t = flat(); t.vines.push({ anchor: v3(0, 12, 0), length: 6 });
    const p = createPlayer('a', v3(0.5, 5.2, 0)); p.vel = v3(5, 0, 0);
    stepPlayer(p, NO_INPUT, DT, t);
    expect(p.mode).toBe('swing');
    let worst = 0;
    run(p, t, 3, NO_INPUT, () => {
      const hand = v3(p.pos.x, p.pos.y + 1.8, p.pos.z);
      worst = Math.max(worst, Math.abs(Math.hypot(hand.x - 0, hand.y - 12, hand.z - 0) - 6));
    });
    expect(worst).toBeLessThan(0.05);
    stepPlayer(p, inp({ hop: true }), DT, t);
    expect(p.mode).toBe('air');
  });
  it('a huge dt behaves like the maximum dt', () => {
    const t = flat();
    const a = createPlayer('a', v3(0, 3, 0)); const b = createPlayer('b', v3(0, 3, 0));
    stepPlayer(a, NO_INPUT, 3, t); stepPlayer(b, NO_INPUT, TUNING.maxDt, t);
    expect(a.pos.y).toBeCloseTo(b.pos.y, 6);
    run(a, t, 2, NO_INPUT); expect(a.pos.y).toBeCloseTo(0, 3);
  });
  it('a downed player does not move', () => {
    const t = flat(); const p = createPlayer('a', v3(0, 0, 0)); settle(p, t);
    p.mode = 'down'; run(p, t, 1, inp({ moveZ: 1, hop: true }));
    expect(Math.hypot(p.pos.x, p.pos.z)).toBeLessThan(0.01);
    expect(p.mode).toBe('down');
  });
});
