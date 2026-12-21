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

describe('grabbing and letting go', () => {
  it('a climber turns to face the wall they grabbed', () => {
    const t = flat();
    t.solids.push({ min: v3(1.2, 0, -5), max: v3(3, 8, 5) });            // wall to the +X side
    t.climbables.push({ min: v3(0.3, 0, -2), max: v3(1.2, 8.7, 2) });
    const p = createPlayer('a', v3(0.8, 0.5, 0)); // dropped in next to the roots, facing -Z, along the wall
    expect(Math.sin(p.yaw)).toBeCloseTo(0, 3);
    stepPlayer(p, NO_INPUT, DT, t);
    expect(p.mode).toBe('climb');
    expect(Math.sin(p.yaw)).toBeCloseTo(1, 3); // now facing +X, into the wall
  });
  it('letting go of a vine throws you forward and up', () => {
    const t = flat(); t.vines.push({ anchor: v3(0, 12, 0), length: 6 });
    const p = createPlayer('a', v3(0.5, 5.2, 0)); p.vel = v3(0, 0, -5);
    stepPlayer(p, NO_INPUT, DT, t);
    run(p, t, 0.5, inp({ moveZ: 1 }));
    stepPlayer(p, inp({ moveZ: 1, hop: true }), DT, t);
    expect(p.mode).toBe('air');
    expect(p.vel.y).toBeGreaterThanOrEqual(6);
    expect(Math.hypot(p.vel.x, p.vel.z)).toBeGreaterThanOrEqual(8.4);
    expect(p.vel.z).toBeLessThan(0);
  });
  it('hopping at the surface jumps out of the water onto a bank', () => {
    const t: Terrain = { solids: [{ min: v3(-50, -6, -50), max: v3(50, -5, 50) }, { min: v3(-50, -5, -50), max: v3(50, 0, -3) }], water: [{ min: v3(-50, -5, -3), max: v3(50, -0.3, 50) }], climbables: [], vines: [] };
    const p = createPlayer('a', v3(0, -1.6, -2)); p.vel = v3(0, 0, 0);
    run(p, t, 0.5, NO_INPUT); expect(p.mode).toBe('swim');
    stepPlayer(p, inp({ moveZ: 1, hop: true }), DT, t);
    run(p, t, 1.5, inp({ moveZ: 1 }));
    expect(p.mode).toBe('ground'); expect(p.pos.y).toBeCloseTo(0, 2); expect(p.pos.z).toBeLessThan(-3);
  });
});

describe('forgiving edges', () => {
  it('the hop starts the instant the button goes down', () => {
    const t = flat(); const p = createPlayer('a', v3(0, 0, 0)); settle(p, t);
    stepPlayer(p, inp({ hop: true }), DT, t);
    expect(p.mode).toBe('air'); expect(p.vel.y).toBeGreaterThan(10);
  });
  it('pressing HOP just after running off an edge still hops', () => {
    const t: Terrain = { solids: [{ min: v3(-5, -1, -1), max: v3(5, 0, 50) }], water: [], climbables: [], vines: [] }; // ground ends at z = -1
    const p = createPlayer('a', v3(0, 0, 0)); settle(p, t);
    let left = -1, apex = -99, k = 0;
    run(p, t, 2, NO_INPUT, () => {});
    for (let i = 0; i < 120; i++) {
      const off = p.pos.z < -1.36;                       // the whole body is past the edge
      if (off && left < 0) left = i;
      stepPlayer(p, inp({ moveZ: 1, hop: left >= 0 && i - left >= 4 && i - left < 30 }), DT, t); k++;
      if (left >= 0) apex = Math.max(apex, p.pos.y);
    }
    expect(left).toBeGreaterThan(0); expect(apex).toBeGreaterThan(1.5);
  });
  it('pressing HOP just before landing hops again on touchdown', () => {
    const t = flat(); const p = createPlayer('a', v3(0, 1.0, 0)); p.mode = 'air';
    let hops = 0, wasAir = true;
    for (let i = 0; i < 60; i++) {
      const nearGround = p.pos.y < 0.35 && p.vel.y < 0;
      stepPlayer(p, inp({ hop: nearGround && p.pos.y > 0.02 }), DT, t);
      if (p.mode === 'air' && p.vel.y > 5 && wasAir === false) hops++;
      wasAir = p.mode === 'air' && p.vel.y > 5;
    }
    expect(hops).toBeGreaterThanOrEqual(1);
  });
  it('letting go early gives a short hop without a jolt, and vaults or vine throws are never cut short', () => {
    const t = flat(); const p = createPlayer('a', v3(0, 0, 0)); settle(p, t);
    stepPlayer(p, inp({ hop: true }), DT, t);
    run(p, t, 0.1, inp({ hop: true }));
    const before = p.vel.y; stepPlayer(p, NO_INPUT, DT, t);
    expect(p.vel.y).toBeLessThan(before - 1); expect(p.vel.y).toBeGreaterThan(0);
    const q = createPlayer('b', v3(0, 0, 0)); settle(q, t); q.mode = 'air'; q.vel.y = 9; // thrown upward by something else
    stepPlayer(q, NO_INPUT, DT, t);
    expect(q.vel.y).toBeGreaterThan(8);
  });
  it('a swimmer can grab roots at the water line and climb out', () => {
    const t: Terrain = {
      solids: [{ min: v3(-50, -9, -50), max: v3(50, -8, 50) }, { min: v3(-50, -8, -50), max: v3(50, 4, -3) }],
      water: [{ min: v3(-50, -8, -3), max: v3(50, -2, 50) }], climbables: [{ min: v3(-2, -6, -3), max: v3(2, 4.7, -2.2) }], vines: [],
    };
    const p = createPlayer('a', v3(0, -3.3, 2)); p.vel = v3(0, 0, 0);
    run(p, t, 0.3, NO_INPUT); expect(p.mode).toBe('swim');
    run(p, t, 2, inp({ moveZ: 1 }));
    expect(p.mode).toBe('climb');
    run(p, t, 5, inp({ moveZ: 1 }));
    expect(p.mode).toBe('ground'); expect(p.pos.y).toBeCloseTo(4, 1);
  });
});

describe('vaulting', () => {
  it('climbing over the top lands on the ledge even when the stick points away from the wall', () => {
    // wall on the +Z side; camera yaw 0 means stick-up is -Z, away from the wall
    const t = flat();
    t.solids.push({ min: v3(-5, 0, 1), max: v3(5, 6, 20) });
    t.climbables.push({ min: v3(-2, 0, 0.2), max: v3(2, 6.7, 1) });
    const p = createPlayer('a', v3(0, 0.5, 0.6));
    let stoodOnLedge = false;
    run(p, t, 4, inp({ moveZ: 1 }), () => { if (p.mode === 'ground' && Math.abs(p.pos.y - 6) < 0.05 && p.pos.z > 1.3) stoodOnLedge = true; });
    expect(stoodOnLedge).toBe(true);
  });
});

describe('getting out of water without knowing the trick', () => {
  it('holding HOP and pushing toward the bank climbs out', () => {
    const t: Terrain = { solids: [{ min: v3(-50, -6, -50), max: v3(50, -5, 50) }, { min: v3(-50, -5, -50), max: v3(50, 0, -3) }], water: [{ min: v3(-50, -5, -3), max: v3(50, -0.3, 50) }], climbables: [], vines: [] };
    const p = createPlayer('a', v3(0, -4, 3)); p.vel = v3(0, 0, 0);
    run(p, t, 0.3, NO_INPUT); expect(p.mode).toBe('swim');
    let out = false;
    run(p, t, 5, inp({ moveZ: 1, hop: true }), () => { if (p.mode === 'ground' && p.pos.y > -0.1) out = true; });
    expect(out).toBe(true);
  });
});
