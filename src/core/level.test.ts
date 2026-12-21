import { describe, it, expect } from 'vitest';
import { validateLevel, terrainOf, type LevelDef } from './level';
import { level01 } from '../levels/level01';
import { v3 } from './types';

function tiny(): LevelDef {
  return {
    id: 99, name: 'tiny', spawn: v3(0, 0, 0),
    blocks: [{ min: v3(-10, -1, -10), max: v3(10, 0, 10), mat: 'grass' }],
    water: [], climbables: [], vines: [], checkpoints: [v3(0, 0, 0)], glowbugs: [],
    relics: [v3(1, 1, 0), v3(2, 1, 0), v3(3, 1, 0)], weaponPickups: [], heartPickups: [],
    enemies: [{ kind: 'snake', pos: v3(4, 0, 4) }], bossArena: { min: v3(-10, 0, -10), max: v3(10, 10, 10) },
    bossSpawn: v3(0, 0, -5), darkZones: [], voiceTriggers: [], props: [], gates: [], hints: [],
  };
}

describe('validateLevel', () => {
  it('accepts a minimal valid level', () => { expect(validateLevel(tiny())).toEqual([]); });
  it('rejects a spawn inside a block', () => {
    const l = tiny(); l.spawn = v3(0, -0.5, 0);
    expect(validateLevel(l).join(' ')).toMatch(/spawn/);
  });
  it('rejects the wrong number of relics', () => {
    const l = tiny(); (l.relics as unknown as unknown[]).pop();
    expect(validateLevel(l).join(' ')).toMatch(/relic/);
  });
  it('rejects a checkpoint with no floor within 2 m', () => {
    const l = tiny(); l.checkpoints.push(v3(0, 5, 0));
    expect(validateLevel(l).join(' ')).toMatch(/checkpoint 1/);
  });
  it('rejects an enemy with no ground under it', () => {
    const l = tiny(); l.enemies.push({ kind: 'boar', pos: v3(50, 0, 0) });
    expect(validateLevel(l).join(' ')).toMatch(/enemy 1/);
  });
  it('rejects a boss spawn outside the arena', () => {
    const l = tiny(); l.bossSpawn = v3(40, 0, 0);
    expect(validateLevel(l).join(' ')).toMatch(/boss/);
  });
  it('terrainOf leaves out non-solid blocks', () => {
    const l = tiny(); l.blocks.push({ min: v3(0, 3, 0), max: v3(1, 4, 1), mat: 'leaf', solid: false });
    expect(terrainOf(l).solids.length).toBe(1);
  });
});

describe('level 1', () => {
  it('is valid', () => { expect(validateLevel(level01)).toEqual([]); });
  it('has the contents the design asks for', () => {
    expect(level01.checkpoints.length).toBeGreaterThanOrEqual(4);
    expect(level01.glowbugs.length).toBeGreaterThanOrEqual(120);
    expect(level01.glowbugs.length).toBeLessThanOrEqual(160);
    expect(level01.weaponPickups.map(w => w.weapon).sort()).toEqual(['blaster', 'stick']);
    expect(level01.heartPickups.length).toBe(3);
    const inTraps = level01.gates.reduce((n, g) => n + g.waves.reduce((m, w) => m + w.length, 0), 0);
    expect(level01.enemies.length + inTraps).toBeGreaterThanOrEqual(40);
    expect(level01.enemies.length + inTraps).toBeLessThanOrEqual(60);
    expect(level01.vines.length).toBe(3);
    expect(level01.bossArena.max.x - level01.bossArena.min.x).toBeGreaterThan(20);
  });
  it('no glow-bug, relic or pickup is buried in a solid block', () => {
    const solids = terrainOf(level01).solids;
    const inside = (p: { x: number; y: number; z: number }) => solids.some(s => p.x > s.min.x && p.x < s.max.x && p.y > s.min.y && p.y < s.max.y && p.z > s.min.z && p.z < s.max.z);
    const all = [...level01.glowbugs, ...level01.relics, ...level01.heartPickups, ...level01.weaponPickups.map(w => w.pos)];
    expect(all.filter(inside)).toEqual([]);
  });
});

describe('water is always enclosed', () => {
  it('every side of every pool is solid from top to bottom, so nobody can swim out of the world', () => {
    const solids = terrainOf(level01).solids;
    const inSolid = (x: number, y: number, z: number) => solids.some(s => x > s.min.x && x < s.max.x && y > s.min.y && y < s.max.y && z > s.min.z && z < s.max.z);
    const inWater = (x: number, y: number, z: number) => level01.water.some(w => x > w.min.x && x < w.max.x && y > w.min.y && y < w.max.y && z > w.min.z && z < w.max.z);
    const leaks: string[] = [];
    level01.water.forEach((w, wi) => {
      for (const y of [w.min.y + 0.3, (w.min.y + w.max.y) / 2, w.max.y - 0.3]) {
        for (let k = 0; k <= 10; k++) {
          const x = w.min.x + (w.max.x - w.min.x) * (0.02 + 0.96 * k / 10), z = w.min.z + (w.max.z - w.min.z) * (0.02 + 0.96 * k / 10);
          for (const [px, pz] of [[w.min.x - 0.5, z], [w.max.x + 0.5, z], [x, w.min.z - 0.5], [x, w.max.z + 0.5]]) {
            if (!inSolid(px, y, pz) && !inWater(px, y, pz)) leaks.push(`pool ${wi} at x=${px.toFixed(1)} y=${y.toFixed(1)} z=${pz.toFixed(1)}`);
          }
        }
        if (!inSolid((w.min.x + w.max.x) / 2, w.min.y - 0.3, (w.min.z + w.max.z) / 2)) leaks.push(`pool ${wi} has no floor`);
      }
    });
    expect(leaks.slice(0, 5)).toEqual([]);
  });
});
