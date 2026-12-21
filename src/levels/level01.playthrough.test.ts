// A robot player runs the main path of Level 1 with the same inputs a person has.
// If the layout or the movement tuning ever makes the level impossible, this fails.
import { describe, it, expect } from 'vitest';
import { level01 } from './level01';
import { World } from '../core/world';
import { OLD_SCAR } from '../core/boss';
import { NO_INPUT, type PlayerInput } from '../core/types';
import type { PlayerState } from '../core/player';

const DT = 1 / 60;
const fwd = (o: Partial<PlayerInput> = {}): PlayerInput => ({ ...NO_INPUT, moveZ: 1, ...o });

function makeWorld(withEnemies = false) {
  // the robot tests the path, not the fighting: traps with no waves open by themselves
  const def = withEnemies ? level01 : { ...level01, enemies: [], gates: level01.gates.map(g => ({ ...g, waves: [] })) };
  const w = new World(def, { authority: true });
  w.addPlayer('bot');
  return { w, p: w.players.get('bot')! };
}
/** step until `done` is true; fails the test if it takes longer than `max` seconds */
function drive(w: World, p: PlayerState, input: (p: PlayerState, t: number) => PlayerInput, done: (p: PlayerState) => boolean, max: number, what: string) {
  let t = 0;
  while (!done(p)) {
    w.step(DT, new Map([['bot', input(p, t)]]));
    t += DT;
    if (t > max) throw new Error(`stuck: ${what} (at x=${p.pos.x.toFixed(1)} y=${p.pos.y.toFixed(1)} z=${p.pos.z.toFixed(1)} mode=${p.mode} hearts=${p.hearts})`);
  }
  return t;
}
/** hold hop for `hold` seconds starting when the player first passes `z`, steering toward x=0 */
function hopAt(z: number, hold: number) {
  let t0 = -1;
  return (p: PlayerState, t: number): PlayerInput => {
    if (t0 < 0 && p.pos.z <= z && p.mode === 'ground') t0 = t;
    return fwd({ moveX: Math.max(-1, Math.min(1, -p.pos.x)), hop: t0 >= 0 && t - t0 < hold });
  };
}

describe('Level 1 can be finished', () => {
  it('clearing, log gaps, creek, cliff, vines, tunnel, hollow and gate, without losing a heart', () => {
    const { w, p } = makeWorld();
    let total = 0;
    total += drive(w, p, () => fwd(), q => q.pos.z < -24, 10, 'cross the clearing');
    total += drive(w, p, hopAt(-25.2, 0.05), q => q.pos.z < -29 && q.mode === 'ground', 5, 'first gap (tap hop)');
    total += drive(w, p, hopAt(-33.2, 0.12), q => q.pos.z < -37.3 && q.mode === 'ground', 5, 'second gap');
    // stop in front of the tall log, charge fully, hop over
    total += drive(w, p, q => (q.pos.z > -39 ? fwd() : NO_INPUT), q => q.pos.z <= -39 && Math.hypot(q.vel.x, q.vel.z) < 0.1, 5, 'walk up to the tall log');
    total += drive(w, p, (_q, t) => ({ ...NO_INPUT, hop: t > 0.05 && t < 0.8, moveZ: t > 0.15 ? 1 : 0 }), q => q.pos.y > 2.1 && q.mode === 'ground', 5, 'big hop onto the tall log');
    total += drive(w, p, hopAt(-42.1, 0.7), q => q.pos.z < -48.3 && q.mode === 'ground', 6, 'wide gap from the log (charged hop)');
    total += drive(w, p, hopAt(-53.2, 0.05), q => q.pos.z < -57 && q.mode === 'ground', 5, 'last gap');
    expect(w.checkpoint).toBeGreaterThanOrEqual(1);
    total += drive(w, p, () => fwd(), q => q.mode === 'swim', 8, 'walk into the creek');
    total += drive(w, p, () => fwd(), q => q.pos.z < -85 && q.mode === 'ground', 14, 'swim across and walk out');
    // the cliff: walk to the roots, grab, climb, vault over the top
    total += drive(w, p, q => fwd({ grab: q.pos.z < -95 }), q => q.mode === 'climb', 6, 'grab the roots');
    total += drive(w, p, () => fwd(), q => q.pos.y > 6.9 && q.mode === 'ground' && q.pos.z < -96.5, 8, 'climb to the top');
    // three vines: hop to each, let go near the far end of the swing
    total += drive(w, p, hopAt(-111.3, 0.05), q => q.mode === 'swing', 6, 'hop to the first vine');
    expect(w.checkpoint).toBeGreaterThanOrEqual(3);
    for (let i = 0; i < 3; i++) {
      const vz = level01.vines[i].anchor.z;
      total += drive(w, p, q => fwd({ hop: q.pos.z < vz - 3.6 }), q => q.mode !== 'swing', 8, `swing on vine ${i + 1}`);
      if (i < 2) total += drive(w, p, () => fwd(), q => q.mode === 'swing' && q.swingVine === i + 1, 3, `catch vine ${i + 2}`);
    }
    total += drive(w, p, () => fwd(), q => q.mode === 'ground' && q.pos.z < -132, 4, 'land on the far side');
    expect(p.pos.y).toBeGreaterThan(6.5);
    total += drive(w, p, () => fwd(), q => q.pos.z < -147.6 && q.pos.y < 0.3, 8, 'down the steps');
    total += drive(w, p, (q) => fwd({ slide: q.pos.z < -148 }), q => q.pos.z < -157.6 && q.mode === 'ground', 6, 'slide under the fallen tree');
    total += drive(w, p, () => fwd(), q => q.pos.z < -160, 3, 'pick up the stick');
    expect(p.weapon).toBe('stick');
    total += drive(w, p, q => fwd({ moveX: Math.max(-1, Math.min(1, -q.pos.x)) }), q => q.pos.z < -238, 20, 'cross the hollow and pass the gate');
    expect(w.checkpoint).toBe(level01.checkpoints.length - 1);
    total += drive(w, p, () => fwd(), q => w.boss.ai !== 'sleep', 4, 'wake Old Scar');
    expect(p.hearts).toBe(5);
    // a straight run with no fighting or exploring should leave most of the 10 minutes for those
    expect(total).toBeGreaterThan(40); expect(total).toBeLessThan(120);
  });

  it('a fall into the ravine is survivable: swim to the roots and climb back up', () => {
    const { w, p } = makeWorld();
    p.pos = { x: 8, y: 7, z: -113.5 }; p.vel = { x: 0, y: 0, z: 0 };
    drive(w, p, () => NO_INPUT, q => q.mode === 'swim', 5, 'fall into the ravine water');
    expect(p.hearts).toBe(5);
    drive(w, p, () => ({ ...NO_INPUT, moveZ: -1, grab: true }), q => q.mode === 'climb', 8, 'swim to the roots');
    drive(w, p, () => fwd(), q => q.pos.y > 6.9 && q.mode === 'ground', 12, 'climb back to the plateau');
  });

  it('all three relics can be reached', () => {
    const { w, p } = makeWorld();
    const got = () => w.collected.relics.filter(Boolean).length;
    // 1: under the ledge in the creek — dive from the open side
    p.pos = { x: 11.5, y: -1.5, z: -68.5 }; p.vel = { x: 0, y: 0, z: 0 };
    drive(w, p, (q) => ({ ...NO_INPUT, slide: q.pos.y > -3.4, moveZ: q.pos.y < -3 ? 1 : 0 }), () => w.collected.relics[0], 8, 'relic under the creek ledge');
    // 2: on the rock stack — three charged hops
    p.pos = { x: -30, y: 0, z: -197 }; p.vel = { x: 0, y: 0, z: 0 }; p.mode = 'air';
    const charged = (targetY: number, what: string) => {
      drive(w, p, () => NO_INPUT, q => q.mode === 'ground', 2, 'settle');
      drive(w, p, (_q, t) => ({ ...NO_INPUT, hop: t > 0.05 && t < 0.8, moveZ: t > 0.15 ? 1 : 0 }), q => q.mode === 'ground' && q.pos.y > targetY, 5, what);
    };
    drive(w, p, () => fwd(), q => q.pos.z <= -199.2 || Math.hypot(q.vel.x, q.vel.z) < 0.05 && q.pos.z < -198, 3, 'walk to the first rock');
    charged(1.3, 'hop onto rock 1'); drive(w, p, () => fwd(), q => q.pos.z < -203.5, 3, 'cross rock 1');
    charged(3.1, 'hop onto rock 2'); drive(w, p, (q) => fwd({ moveX: q.pos.x > -30.5 ? -0.6 : 0 }), q => q.pos.z < -208.6, 3, 'cross rock 2');
    charged(5.1, 'hop onto rock 3'); drive(w, p, () => fwd(), () => w.collected.relics[1], 3, 'relic on the rock stack');
    // 3: in the sunken cave of the pond — dive and swim under the roof
    p.pos = { x: 29.5, y: -1.6, z: -188 }; p.vel = { x: 0, y: 0, z: 0 }; p.mode = 'air';
    drive(w, p, (q) => ({ ...NO_INPUT, slide: q.pos.y > -4.3, moveZ: q.pos.y < -4.2 ? 1 : 0 }), () => w.collected.relics[2], 10, 'relic in the pond cave');
    expect(got()).toBe(3);
    // and you can get back out of the pond
    drive(w, p, (q) => ({ ...NO_INPUT, moveZ: q.pos.z < -190.5 ? -1 : 0, hop: q.pos.z >= -190.5 }), q => q.pos.y > -1.75 && q.mode === 'swim' && q.pos.z > -190.5, 10, 'swim back up');
    drive(w, p, (_q, t) => ({ ...NO_INPUT, moveX: -1, hop: Math.floor(t * 4) % 2 === 0 }), q => q.mode === 'ground' && q.pos.y > -0.1, 12, 'climb out of the pond');
  });

  it('Old Scar can be beaten with the stick, and stops being dangerous when he is', () => {
    const { w, p } = makeWorld();
    p.pos = { x: 0, y: 0, z: -246 }; p.weapon = 'stick'; w.checkpoint = level01.checkpoints.length - 1;
    w.dogs.clear();
    let t = 0, sawPhase3 = false, dead = false;
    while (!dead && t < 240) {
      const b = w.boss;
      // stay on his blind left side, swing when close, back off when he winds up
      const dx = b.pos.x - p.pos.x, dz = b.pos.z - p.pos.z, d = Math.hypot(dx, dz);
      const windup = b.ai === 'swipeWindup' || b.ai === 'pounceWindup' || b.ai === 'pounce';
      const lx = Math.cos(b.yaw), lz = -Math.sin(b.yaw); // his left
      const tx = windup ? p.pos.x - dx / (d || 1) * 6 + lx * 4 : b.pos.x + lx * 2.6, tz = windup ? p.pos.z - dz / (d || 1) * 6 + lz * 4 : b.pos.z + lz * 2.6;
      const mx = tx - p.pos.x, mz = tz - p.pos.z, m = Math.hypot(mx, mz) || 1;
      const facing = Math.atan2(dx, dz);
      const attack = !windup && d < 3.4 && Math.floor(t * 6) % 2 === 0;
      if (attack) p.yaw = facing;
      const hop = b.ai === 'spinWindup' && b.t < 0.33 && b.t > 0.27; // hop the tail whip
      const slide = (b.ai === 'swipeWindup' || b.ai === 'pounceWindup') && p.mode === 'ground' && Math.floor(t * 10) % 2 === 0; // slide away from claws
      const input: PlayerInput = { ...NO_INPUT, camYaw: 0, moveX: attack ? 0 : mx / m, moveZ: attack ? 0 : -mz / m, attack, hop, slide };
      for (const e of w.step(DT, new Map([['bot', input]]))) { if (e.type === 'bossPhase' && e.phase === 3) sawPhase3 = true; if (e.type === 'bossDead') dead = true; }
      w.enemies = w.enemies.filter(e => e.ai === 'dead'); // this test is about the boss, not his helpers
      if (p.mode === 'down') throw new Error(`the robot lost to Old Scar at ${t.toFixed(0)} s with boss hp ${b.hp}`);
      t += DT;
    }
    expect(dead).toBe(true); expect(sawPhase3).toBe(true);
    expect(w.boss.hp).toBe(0); expect(OLD_SCAR.hp).toBe(90);
    // a careful fight should take roughly one to three minutes
    expect(t).toBeGreaterThan(25); expect(t).toBeLessThan(200);
  });
});
