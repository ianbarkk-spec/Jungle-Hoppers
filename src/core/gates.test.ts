import { describe, it, expect } from 'vitest';
import { World, type WorldEvent } from './world';
import { validateLevel, type LevelDef } from './level';
import { createBoss, damageBoss, scaleBossForPlayers, OLD_SCAR } from './boss';
import { level01 } from '../levels/level01';
import { NO_INPUT, v3, type PlayerInput } from './types';

const DT = 1 / 60;
function lvl(): LevelDef {
  return {
    id: 9, name: 't', spawn: v3(0, 0, 0),
    blocks: [{ min: v3(-60, -1, -60), max: v3(60, 0, 60), mat: 'grass' }],
    water: [], climbables: [], vines: [], checkpoints: [v3(0, 0, 0)], glowbugs: [],
    relics: [v3(50, 1, 50), v3(51, 1, 50), v3(52, 1, 50)], weaponPickups: [], heartPickups: [], enemies: [],
    bossArena: { min: v3(-10, -1, -59), max: v3(10, 20, -45) }, bossSpawn: v3(0, 0, -52),
    darkZones: [], voiceTriggers: [], props: [], hints: [],
    gates: [{ box: { min: v3(-60, 0, -21), max: v3(60, 5, -20) }, zone: { min: v3(-20, -1, -20), max: v3(20, 8, -5) },
      waves: [[{ kind: 'snake', pos: v3(3, 0, -12) }], [{ kind: 'snake', pos: v3(-3, 0, -12) }, { kind: 'spider', pos: v3(3, 0, -14) }]] }],
  };
}
function run(w: World, s: number, input: PlayerInput = NO_INPUT): WorldEvent[] {
  const out: WorldEvent[] = []; const m = new Map([['a', input]]);
  for (let i = 0; i < Math.round(s * 60); i++) out.push(...w.step(DT, m));
  return out;
}
const killAll = (w: World) => { for (const e of w.enemies) if (e.ai !== 'dead') w.applyHit(e.id, 99, v3(0, 0, 0)); };

describe('tiger traps', () => {
  it('the barrier is solid until the trap is beaten', () => {
    const w = new World(lvl(), { authority: true }); w.addPlayer('a');
    run(w, 6, { ...NO_INPUT, moveZ: 1 });               // run forward into the barrier
    const a = w.players.get('a')!;
    expect(a.pos.z).toBeGreaterThan(-20.01); expect(a.pos.z).toBeLessThan(-18);
  });
  it('walking into the zone springs wave 1, then wave 2, then the way opens and everyone gets a heart', () => {
    const w = new World(lvl(), { authority: true }); w.addPlayer('a');
    const a = w.players.get('a')!; a.hearts = 3;
    expect(w.enemies.length).toBe(0);
    a.pos = v3(0, 0, -8);
    let ev = run(w, 0.2);
    expect(ev).toContainEqual({ type: 'wave', index: 0, wave: 0 }); expect(w.enemies.length).toBe(1);
    a.invuln = 99;
    killAll(w); ev = run(w, 1.5);
    expect(ev).toContainEqual({ type: 'wave', index: 0, wave: 1 }); expect(w.enemies.filter(e => e.ai !== 'dead').length).toBe(2);
    expect(w.gates.open[0]).toBe(false);
    killAll(w); ev = run(w, 1.5);
    expect(ev).toContainEqual({ type: 'gate', index: 0 }); expect(w.gates.open[0]).toBe(true);
    expect(a.hearts).toBe(4);
    a.pos = v3(0, 0, -19); a.vel = v3(0, 0, 0);
    run(w, 2, { ...NO_INPUT, moveZ: 1 });
    expect(a.pos.z).toBeLessThan(-22);                   // and now you can walk through
  });
  it('a wipe during a trap resets that trap to its first wave', () => {
    const w = new World(lvl(), { authority: true }); w.addPlayer('a'); w.dogs.clear();
    const a = w.players.get('a')!; a.pos = v3(0, 0, -8);
    run(w, 0.2); killAll(w); run(w, 1.5);
    expect(w.gates.wave[0]).toBe(1);
    a.hearts = 0; a.mode = 'down';
    const ev = run(w, 4);
    expect(ev.map(e => e.type)).toContain('wipe');
    expect(w.gates.wave[0]).toBe(-1); expect(w.enemies.filter(e => e.ai !== 'dead').length).toBe(0);
  });
  it('a guest world follows the host through snapshots', () => {
    const w = new World(lvl(), { authority: true }); w.addPlayer('a');
    w.players.get('a')!.pos = v3(0, 0, -8); w.players.get('a')!.invuln = 99;
    run(w, 0.2); killAll(w); run(w, 1.5); killAll(w); run(w, 1.5);
    const g = new World(lvl(), { authority: false }); g.addPlayer('a');
    expect(g.terrain.solids.length).toBe(2);
    g.applySnapshot(JSON.parse(JSON.stringify(w.snapshot())));
    expect(g.gates.open[0]).toBe(true); expect(g.terrain.solids.length).toBe(1);
  });
  it('level 1 has traps, hints and a story, and its trap enemies stand on ground', () => {
    expect(validateLevel(level01)).toEqual([]);
    expect(level01.gates.length).toBeGreaterThanOrEqual(4);
    expect(level01.gates.every(g => g.waves.length >= 2)).toBe(true);
    expect(level01.hints.length).toBeGreaterThanOrEqual(6);
    expect(level01.story!.intro.length).toBeGreaterThanOrEqual(3); expect(level01.story!.outro.length).toBeGreaterThanOrEqual(2);
    const bad = lvl(); bad.gates[0].waves[0][0].pos = v3(500, 0, 0);
    expect(validateLevel(bad).join(' ')).toMatch(/trap 0/);
  });
});

describe('the boss is tougher with more players', () => {
  it('has half again as much health per extra player, and phases follow', () => {
    const b = createBoss(v3(0, 0, 0));
    scaleBossForPlayers(b, 1); expect(b.maxHp).toBe(OLD_SCAR.hp);
    scaleBossForPlayers(b, 2); expect(b.maxHp).toBe(135); expect(b.hp).toBe(135);
    scaleBossForPlayers(b, 4); expect(b.maxHp).toBe(225);
    b.ai = 'stalk';
    const hit = (n: number) => { b.hitCd = 0; damageBoss(b, n, v3(0, 0, 5)); };
    hit(70); expect(b.phase).toBe(1); hit(10); expect(b.phase).toBe(2); hit(75); expect(b.phase).toBe(3);
  });
  it('the world scales him when he wakes', () => {
    const w = new World(lvl(), { authority: true }); w.addPlayer('a'); w.addPlayer('b');
    w.gates.open[0] = true;
    w.players.get('a')!.pos = v3(0, 0, -47);
    run(w, 0.2);
    expect(w.boss.ai).not.toBe('sleep'); expect(w.boss.maxHp).toBe(135);
  });
});

describe('bosses are fair for a team', () => {
  it('two players can hurt him twice as often as one, so a team is never slower than playing alone', () => {
    const solo = createBoss(v3(0, 0, 0)); scaleBossForPlayers(solo, 1); solo.ai = 'stalk';
    const duo = createBoss(v3(0, 0, 0)); scaleBossForPlayers(duo, 2); duo.ai = 'stalk';
    const hitsIn = (b: ReturnType<typeof createBoss>, seconds: number) => {
      let n = 0;
      for (let t = 0; t < seconds; t += 1 / 60) { b.hitCd = Math.max(0, b.hitCd - 1 / 60); if (damageBoss(b, 1, v3(-5, 0, 0)) > 0) n++; }
      return n;
    };
    const a = hitsIn(solo, 10), d = hitsIn(duo, 10);
    expect(d).toBeGreaterThanOrEqual(a * 2 - 2);
    // time to beat him at full pace: the team must not need longer than a lone player
    expect(duo.maxHp / (d / 10)).toBeLessThanOrEqual(solo.maxHp / (a / 10) + 0.5);
  });
  it('every arena has hearts to pick up, and the later bosses are not tougher than a first-timer can manage', async () => {
    const { LEVELS } = await import('../levels/index');
    for (const l of LEVELS.filter(x => x.id > 1)) {
      const inArena = l.heartPickups.filter(h => h.z < l.bossArena.max.z && h.z > l.bossArena.min.z).length;
      expect(inArena).toBeGreaterThanOrEqual(2);
      expect(l.boss!.hp).toBeLessThanOrEqual(110);
      expect(l.boss!.speed ?? 1).toBeLessThanOrEqual(1.05);
      expect(l.boss!.summons[0].length).toBeLessThanOrEqual(2);
    }
  });
});
