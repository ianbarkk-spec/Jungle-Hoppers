// A robot player follows the route each kit-built level recorded for itself, with real inputs.
import { describe, it, expect } from 'vitest';
import { validateLevel, terrainOf } from '../core/level';
import { World } from '../core/world';
import { NO_INPUT, type PlayerInput } from '../core/types';
import type { PlayerState } from '../core/player';
import type { Built, RouteStep } from './kit';
import { level02 } from './level02';
import { level03 } from './level03';
import { level04 } from './level04';

const DT = 1 / 60;
const steer = (p: PlayerState, o: Partial<PlayerInput> = {}): PlayerInput => ({ ...NO_INPUT, moveZ: 1, moveX: Math.max(-1, Math.min(1, -p.pos.x)), ...o });

function follow(level: Built) {
  const def = { ...level, enemies: [], gates: level.gates.map(g => ({ ...g, waves: [] })) };   // the path, not the fighting
  const w = new World(def, { authority: true }); w.addPlayer('bot');
  const p = w.players.get('bot')!;
  let total = 0;
  const drive = (input: (t: number) => PlayerInput, done: () => boolean, max: number, what: string) => {
    let t = 0;
    while (!done()) {
      w.step(DT, new Map([['bot', input(t)]])); t += DT; total += DT;
      if (t > max) throw new Error(`level ${level.id} stuck: ${what} (x=${p.pos.x.toFixed(1)} y=${p.pos.y.toFixed(1)} z=${p.pos.z.toFixed(1)} ${p.mode}, hearts ${p.hearts})`);
    }
  };
  level.route.forEach((s: RouteStep, i) => {
    const tag = `step ${i} ${s.k}`;
    switch (s.k) {
      case 'run': drive(() => steer(p), () => p.pos.z <= s.z && p.mode === 'ground', 40, tag); break;
      case 'hop': {
        let t0 = -1;
        drive((t) => { if (t0 < 0 && p.pos.z <= s.at && p.mode === 'ground') t0 = t; return steer(p, { hop: t0 >= 0 && t - t0 < s.hold }); }, () => p.pos.z <= s.land && p.mode === 'ground', 12, tag);
        break;
      }
      case 'swim': drive(() => steer(p), () => p.pos.z <= s.z && p.mode === 'ground', 40, tag); break;
      case 'climb':
        drive(() => steer(p, { grab: p.pos.z < s.face + 1.2 }), () => p.mode === 'climb', 12, tag + ' grab');
        drive(() => ({ ...NO_INPUT, moveZ: 1 }), () => p.mode === 'ground' && p.pos.y > s.top - 0.1 && p.pos.z < s.face - 0.4, 14, tag + ' up');
        break;
      case 'swing': {
        const first = def.vines[s.first];
        let t0 = -1;
        drive((t) => { if (t0 < 0 && p.pos.z <= first.anchor.z + 4.2 && p.mode === 'ground') t0 = t; return steer(p, { hop: t0 >= 0 && t - t0 < 0.06 }); }, () => p.mode === 'swing', 10, tag + ' first vine');
        for (let v = 0; v < s.count; v++) {
          const vz = def.vines[s.first + v].anchor.z;
          drive(() => ({ ...NO_INPUT, moveZ: 1, hop: p.pos.z < vz - 3.6 }), () => p.mode !== 'swing', 10, tag + ` vine ${v + 1}`);
          if (v < s.count - 1) drive(() => ({ ...NO_INPUT, moveZ: 1 }), () => p.mode === 'swing' && p.swingVine === s.first + v + 1, 4, tag + ` catch vine ${v + 2}`);
        }
        drive(() => steer(p), () => p.mode === 'ground' && p.pos.z < s.land, 5, tag + ' land');
        break;
      }
      case 'slide': drive(() => steer(p, { slide: p.pos.z < s.at }), () => p.pos.z < s.z && p.mode === 'ground', 12, tag); break;
    }
  });
  return { w, p, total };
}

describe.each([level02, level03, level04])('level $id — $name', (level) => {
  it('is a valid level with traps, a story and a boss of its own', () => {
    expect(validateLevel(level)).toEqual([]);
    expect(level.gates.length).toBeGreaterThanOrEqual(4);
    expect(level.story!.intro.length).toBeGreaterThanOrEqual(3); expect(level.story!.outro.length).toBeGreaterThanOrEqual(3);
    expect(level.boss!.name.length).toBeGreaterThan(3);
    expect(level.weaponPickups.some(w => w.weapon === 'blaster')).toBe(true);
    const fights = level.gates.reduce((n, g) => n + g.waves.reduce((m, wv) => m + wv.length, 0), 0);
    expect(fights).toBeGreaterThanOrEqual(30);
  });
  it('can be walked from start to boss by the robot without losing a heart', () => {
    const { w, p, total } = follow(level);
    expect(p.hearts).toBe(5);
    expect(w.checkpoint).toBe(level.checkpoints.length - 1);
    expect(w.boss.ai).not.toBe('sleep');
    expect(w.boss.maxHp).toBe(level.boss!.hp);
    expect(total).toBeGreaterThan(50);
  });
  it('keeps its water enclosed and its pickups out of the walls', () => {
    const solids = terrainOf(level).solids;
    const inSolid = (x: number, y: number, z: number) => solids.some(s => x > s.min.x && x < s.max.x && y > s.min.y && y < s.max.y && z > s.min.z && z < s.max.z);
    const leaks: string[] = [];
    level.water.forEach((wt, wi) => {
      for (const y of [wt.min.y + 0.3, wt.max.y - 0.3]) for (let k = 0; k <= 6; k++) {
        const x = wt.min.x + (wt.max.x - wt.min.x) * (0.03 + 0.94 * k / 6), z = wt.min.z + (wt.max.z - wt.min.z) * (0.03 + 0.94 * k / 6);
        for (const [px, pz] of [[wt.min.x - 0.5, z], [wt.max.x + 0.5, z], [x, wt.min.z - 0.5], [x, wt.max.z + 0.5]]) if (!inSolid(px, y, pz)) leaks.push(`pool ${wi} x=${px.toFixed(1)} y=${y.toFixed(1)} z=${pz.toFixed(1)}`);
      }
    });
    expect(leaks.slice(0, 4)).toEqual([]);
    const buried = [...level.glowbugs, ...level.relics, ...level.heartPickups, ...level.weaponPickups.map(x => x.pos)].filter(q => inSolid(q.x, q.y, q.z));
    expect(buried.slice(0, 4)).toEqual([]);
  });
});
