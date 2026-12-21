import { describe, it, expect } from 'vitest';
import { World, type WorldEvent } from './world';
import type { LevelDef } from './level';
import { NO_INPUT, v3, type PlayerInput } from './types';

const DT = 1 / 60;
function lvl(): LevelDef {
  return {
    id: 9, name: 't', spawn: v3(0, 0, 0),
    blocks: [{ min: v3(-60, -1, -60), max: v3(60, 0, 60), mat: 'grass' }, { min: v3(-1, 0, -41), max: v3(1, 5, -39), mat: 'stone' }],
    water: [], climbables: [], vines: [],
    checkpoints: [v3(0, 0, 0), v3(0, 0, -10)], glowbugs: [v3(0, 1, -3)],
    relics: [v3(3, 1, 0), v3(50, 1, 50), v3(51, 1, 50)],
    weaponPickups: [{ pos: v3(-3, 0.6, 0), weapon: 'stick' }], heartPickups: [v3(0, 0.8, 4)],
    enemies: [{ kind: 'snake', pos: v3(30, 0, 30) }],
    bossArena: { min: v3(-20, -1, -55), max: v3(20, 20, -25) }, bossSpawn: v3(0, 0, -50),
    darkZones: [], voiceTriggers: [{ zone: { min: v3(-2, -1, -2), max: v3(2, 5, 2) }, line: 'Where am I.' }], props: [], gates: [], hints: [],
  };
}
const inp = (o: Partial<PlayerInput>): PlayerInput => ({ ...NO_INPUT, ...o });
function run(w: World, seconds: number, inputs: Record<string, PlayerInput>): WorldEvent[] {
  const out: WorldEvent[] = [];
  const m = new Map(Object.entries(inputs));
  for (let i = 0; i < Math.round(seconds * 60); i++) out.push(...w.step(DT, m));
  return out;
}
const types = (ev: WorldEvent[]) => ev.map(e => e.type);

describe('World', () => {
  it('walking over a glow-bug collects it once', () => {
    const w = new World(lvl(), { authority: true }); w.addPlayer('a');
    const ev = run(w, 1.5, { a: inp({ moveZ: 1 }) });
    expect(ev.filter(e => e.type === 'glowbug')).toEqual([{ type: 'glowbug', index: 0 }]);
    expect(w.collected.glowbugs[0]).toBe(true);
  });
  it('says the opening line once', () => {
    const w = new World(lvl(), { authority: true }); w.addPlayer('a');
    const ev = run(w, 1, { a: NO_INPUT });
    expect(ev.filter(e => e.type === 'voice').length).toBe(1);
  });
  it('the stick pickup arms every player', () => {
    const w = new World(lvl(), { authority: true }); w.addPlayer('a'); w.addPlayer('b');
    w.players.get('a')!.pos = v3(-3, 0, 0);
    const ev = run(w, 0.2, { a: NO_INPUT });
    expect(types(ev)).toContain('weapon');
    expect(w.players.get('a')!.weapon).toBe('stick'); expect(w.players.get('b')!.weapon).toBe('stick');
  });
  it('a heart pickup only heals a hurt player', () => {
    const w = new World(lvl(), { authority: true }); w.addPlayer('a');
    const p = w.players.get('a')!; p.pos = v3(0, 0, 4);
    run(w, 0.2, { a: NO_INPUT }); expect(w.collected.hearts[0]).toBe(false);
    p.hearts = 3; run(w, 0.2, { a: NO_INPUT });
    expect(p.hearts).toBe(4); expect(w.collected.hearts[0]).toBe(true);
  });
  it('checkpoint index only increases', () => {
    const w = new World(lvl(), { authority: true }); w.addPlayer('a');
    const p = w.players.get('a')!; p.pos = v3(0, 0, -10);
    const ev = run(w, 0.1, { a: NO_INPUT });
    expect(ev).toContainEqual({ type: 'checkpoint', index: 1 }); expect(w.checkpoint).toBe(1);
    p.pos = v3(0, 0, 0); run(w, 0.1, { a: NO_INPUT }); expect(w.checkpoint).toBe(1);
  });
  it('falling out of the level costs a heart and returns you to the checkpoint', () => {
    const w = new World(lvl(), { authority: true }); w.addPlayer('a');
    const p = w.players.get('a')!; p.pos = v3(0, -21, 100);
    run(w, 0.1, { a: NO_INPUT });
    expect(p.hearts).toBe(4); expect(Math.hypot(p.pos.x, p.pos.z)).toBeLessThan(3); expect(p.pos.y).toBeGreaterThan(-1);
  });
  it('a teammate revives a downed player by holding grab for 3 s', () => {
    const w = new World(lvl(), { authority: true }); w.addPlayer('a'); w.addPlayer('b');
    const a = w.players.get('a')!, b = w.players.get('b')!;
    a.pos = v3(20, 0, 20); b.pos = v3(21, 0, 20); b.hearts = 0; b.mode = 'down';
    w.dogs.clear(); // dogs would help too; this test is about the teammate
    let ev = run(w, 2.5, { a: inp({ grab: true }) }); expect(b.mode).toBe('down');
    ev = run(w, 1, { a: inp({ grab: true }) });
    expect(ev).toContainEqual({ type: 'revive', playerId: 'b' }); expect(b.hearts).toBe(2);
  });
  it('everyone down is a wipe: back to the checkpoint with full hearts, boss reset', () => {
    const w = new World(lvl(), { authority: true }); w.addPlayer('a');
    const a = w.players.get('a')!; a.pos = v3(0, 0, -30);
    run(w, 0.2, { a: NO_INPUT }); expect(w.boss.ai).not.toBe('sleep');
    w.boss.hp = 30; a.hearts = 0; a.mode = 'down'; w.dogs.clear();
    const ev = run(w, 3, { a: NO_INPUT });
    expect(types(ev)).toContain('wipe');
    expect(a.hearts).toBe(5); expect(a.mode).not.toBe('down'); expect(w.boss.hp).toBe(90); expect(w.boss.ai).toBe('sleep');
    expect(Math.hypot(a.pos.x - w.def.checkpoints[w.checkpoint].x, a.pos.z - w.def.checkpoints[w.checkpoint].z)).toBeLessThan(3);
  });
  it('killing the boss emits bossDead once', () => {
    const w = new World(lvl(), { authority: true }); w.addPlayer('a');
    w.applyHit('boss', 999, v3(0, 0, 0));
    const ev = run(w, 1, { a: NO_INPUT });
    expect(ev.filter(e => e.type === 'bossDead').length).toBe(1);
  });
  it('a player attack damages an enemy and sends the dog after it', () => {
    const w = new World(lvl(), { authority: true }); w.addPlayer('a');
    const a = w.players.get('a')!; a.pos = v3(30, 0, 28.6); a.yaw = 0; a.mode = 'ground';
    w.step(DT, new Map([['a', inp({ attack: true })]]));
    const ev = run(w, 0.3, { a: NO_INPUT });
    expect(types(ev)).toContain('enemyHit');
    expect(w.enemies[0].hp).toBe(1);
    expect(w.dogs.get('a')!.targetId).toBe(w.enemies[0].id);
  });
  it('pillars are found from the level blocks', () => {
    const w = new World(lvl(), { authority: true });
    expect(w.pillars.length).toBe(1);
  });
  it('snapshot round-trips enemies, boss and collected flags', () => {
    const w = new World(lvl(), { authority: true }); w.addPlayer('a');
    run(w, 1.5, { a: inp({ moveZ: 1 }) });
    w.enemies[0].pos = v3(12, 0, 13); w.enemies[0].hp = 1; w.boss.hp = 44;
    const g = new World(lvl(), { authority: false });
    g.applySnapshot(JSON.parse(JSON.stringify(w.snapshot())));
    expect(g.enemies[0].pos).toEqual(v3(12, 0, 13)); expect(g.enemies[0].hp).toBe(1);
    expect(g.boss.hp).toBe(44); expect(g.collected.glowbugs).toEqual(w.collected.glowbugs); expect(g.checkpoint).toBe(w.checkpoint);
  });
  it('a non-authority world queues hits instead of applying them', () => {
    const g = new World(lvl(), { authority: false }); g.addPlayer('a');
    const a = g.players.get('a')!; a.pos = v3(30, 0, 28.6); a.yaw = 0; a.mode = 'ground';
    g.step(DT, new Map([['a', inp({ attack: true })]]));
    run(g, 0.3, { a: NO_INPUT });
    expect(g.enemies[0].hp).toBe(2);
    expect(g.pendingHits.length).toBe(1); expect(g.pendingHits[0].targetId).toBe(g.enemies[0].id);
  });
  it('a paused world does nothing', () => {
    const w = new World(lvl(), { authority: true }); w.addPlayer('a'); w.paused = true;
    const before = JSON.stringify(w.snapshot()) + JSON.stringify([...w.players.values()]);
    expect(run(w, 1, { a: inp({ moveZ: 1, hop: true }) })).toEqual([]);
    expect(JSON.stringify(w.snapshot()) + JSON.stringify([...w.players.values()])).toBe(before);
  });
  it('removing a player removes their dog', () => {
    const w = new World(lvl(), { authority: true }); w.addPlayer('a'); w.addPlayer('b');
    w.removePlayer('b'); expect(w.players.has('b')).toBe(false); expect(w.dogs.has('b')).toBe(false);
  });
});

describe('alone and down', () => {
  it('your dog gets you up before the level resets, when no animal is near', () => {
    const w = new World(lvl(), { authority: true }); w.addPlayer('a');
    const a = w.players.get('a')!; a.pos = v3(-20, 0, 20); a.hearts = 0; a.mode = 'down';   // the dog starts 27 m away
    const ev = run(w, 11, { a: NO_INPUT });
    expect(types(ev)).toContain('revive'); expect(types(ev)).not.toContain('wipe');
    expect(a.hearts).toBe(2);
  });
  it('with an animal standing over you the dog cannot help, and the level resets', () => {
    const w = new World(lvl(), { authority: true }); w.addPlayer('a');
    const a = w.players.get('a')!; a.pos = v3(30, 0, 27); a.hearts = 0; a.mode = 'down';
    const ev = run(w, 4, { a: NO_INPUT });
    expect(types(ev)).toContain('wipe');
  });
});
