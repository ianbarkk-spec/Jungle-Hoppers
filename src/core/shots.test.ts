import { describe, it, expect } from 'vitest';
import { World, type WorldEvent } from './world';
import type { LevelDef } from './level';
import { BLASTER, aimAt } from './shots';
import { createEnemy, stepEnemy, ENEMIES } from './enemy';
import { createPlayer, type Terrain } from './player';
import { NO_INPUT, v3, type PlayerInput } from './types';
import { decode, encode } from '../net/protocol';

const DT = 1 / 60;
function lvl(extra: Partial<LevelDef> = {}): LevelDef {
  return {
    id: 9, name: 't', spawn: v3(0, 0, 0),
    blocks: [{ min: v3(-80, -1, -80), max: v3(80, 0, 80), mat: 'grass' }],
    water: [], climbables: [], vines: [], checkpoints: [v3(0, 0, 0)], glowbugs: [],
    relics: [v3(70, 1, 70), v3(71, 1, 70), v3(72, 1, 70)], weaponPickups: [], heartPickups: [], enemies: [],
    bossArena: { min: v3(60, -1, 60), max: v3(79, 20, 79) }, bossSpawn: v3(70, 0, 70),
    darkZones: [], voiceTriggers: [], props: [], hints: [], gates: [], ...extra,
  };
}
const fire = (o: Partial<PlayerInput> = {}): PlayerInput => ({ ...NO_INPUT, fire: true, ...o });
function run(w: World, s: number, input: PlayerInput = NO_INPUT): WorldEvent[] {
  const out: WorldEvent[] = []; const m = new Map([['a', input]]);
  for (let i = 0; i < Math.round(s * 60); i++) out.push(...w.step(DT, m));
  return out;
}
const armed = (def = lvl(), authority = true) => { const w = new World(def, { authority }); w.addPlayer('a'); const a = w.players.get('a')!; a.hasBlaster = true; w.dogs.clear(); run(w, 0.2); return { w, a }; };

describe('the wooden blaster', () => {
  it('does nothing until you have one', () => {
    const w = new World(lvl(), { authority: true }); w.addPlayer('a');
    expect(run(w, 1, fire()).filter(e => e.type === 'shot').length).toBe(0);
  });
  it('fires about four pellets a second, then reloads after 12', () => {
    const { w, a } = armed();
    const first = run(w, 1, fire()).filter(e => e.type === 'shot').length;
    expect(first).toBeGreaterThanOrEqual(4); expect(first).toBeLessThanOrEqual(5);
    const total = first + run(w, 2.5, fire()).filter(e => e.type === 'shot').length;
    expect(total).toBeGreaterThanOrEqual(12);
    expect(a.ammo).toBeLessThan(BLASTER.mag);
    const withReload = run(w, 1.4, fire()).filter(e => e.type === 'shot').length;
    expect(withReload).toBeLessThan(6);                                        // the reload pause shows up as fewer shots
  });
  it('turns Hopper to face where the camera looks while shooting (camera yaw 0 looks down -Z)', () => {
    const { w, a } = armed(); a.yaw = 0;
    run(w, 0.2, fire());
    expect(Math.cos(a.yaw)).toBeCloseTo(-1, 2);
  });
  it('aims for you: an animal a little off to the side and lower still gets hit', () => {
    const { w } = armed(lvl({ enemies: [{ kind: 'boar', pos: v3(1.6, 0, -14) }] }));
    const hp = w.enemies[0].hp;
    run(w, 1.2, fire());
    expect(w.enemies[0].hp).toBeLessThan(hp);
  });
  it('but not at something far off to the side', () => {
    expect(aimAt(v3(0, 1.3, 0), 0, [{ id: 'x', pos: v3(12, 0, -10), radius: 0.5 }]).lockId).toBeNull();
    expect(aimAt(v3(0, 1.3, 0), 0, [{ id: 'x', pos: v3(1, 0, -10), radius: 0.5 }]).lockId).toBe('x');
    expect(aimAt(v3(0, 1.3, 0), 0, [{ id: 'far', pos: v3(0, 0, -30), radius: 0.5 }, { id: 'near', pos: v3(0.5, 0, -8), radius: 0.5 }]).lockId).toBe('near');
  });
  it('pellets stop at walls', () => {
    const def = lvl({ enemies: [{ kind: 'boar', pos: v3(0, 0, -14) }] });
    def.blocks.push({ min: v3(-6, 0, -8), max: v3(6, 6, -7), mat: 'stone' });
    const { w } = armed(def);
    const hp = w.enemies[0].hp;
    const ev = run(w, 1.5, fire());
    expect(w.enemies[0].hp).toBe(hp);
    expect(ev.some(e => e.type === 'shotEnd')).toBe(true);
    expect(w.shots.length).toBeLessThan(3);
  });
  it('the blaster pickup arms every player', () => {
    const w = new World(lvl({ weaponPickups: [{ pos: v3(0, 0.6, -2), weapon: 'blaster' }] }), { authority: true });
    w.addPlayer('a'); w.addPlayer('b'); w.players.get('a')!.pos = v3(0, 0, -2);
    const ev = run(w, 0.3);
    expect(ev).toContainEqual({ type: 'weapon', playerId: 'a', weapon: 'blaster' });
    expect(w.players.get('a')!.hasBlaster && w.players.get('b')!.hasBlaster).toBe(true);
    expect(w.players.get('a')!.weapon).toBe('fists');
  });
  it('a guest queues its hits for the host instead of applying them', () => {
    const { w } = armed(lvl({ enemies: [{ kind: 'boar', pos: v3(0, 0, -10) }] }), false);
    run(w, 1, fire());
    expect(w.enemies[0].hp).toBe(ENEMIES.boar.hp);
    expect(w.pendingHits.length).toBeGreaterThanOrEqual(1);
  });
});

describe('tiger soldiers', () => {
  const terrain: Terrain = { solids: [{ min: v3(-200, -1, -200), max: v3(200, 0, 200) }], water: [], climbables: [], vines: [] };
  it('take aim first, then fire a short burst toward the player', () => {
    const e = createEnemy('s', 'soldier', v3(0, 0, 0)); const p = createPlayer('p', v3(0, 0, 12)); p.mode = 'ground';
    const seen = new Set<string>(); const shots: { dir: { x: number; y: number; z: number } }[] = [];
    let firstShotAt = -1;
    for (let i = 0; i < 60 * 4; i++) { const r = stepEnemy(e, [p], DT, terrain); seen.add(e.ai); if (r.shoot) { shots.push(r.shoot); if (firstShotAt < 0) firstShotAt = i / 60; } }
    expect(seen.has('aim')).toBe(true);
    expect(firstShotAt).toBeGreaterThan(0.6);                     // a fair warning before the first pellet
    expect(shots.length).toBeGreaterThanOrEqual(2); expect(shots.length).toBeLessThanOrEqual(5);
    expect(shots[0].dir.z).toBeGreaterThan(0.9);
  });
  it('do not shoot through walls', () => {
    const t: Terrain = { ...terrain, solids: [...terrain.solids, { min: v3(-10, 0, 5), max: v3(10, 6, 6) }] };
    const e = createEnemy('s', 'soldier', v3(0, 0, 0)); const p = createPlayer('p', v3(0, 0, 12)); p.mode = 'ground';
    let shots = 0;
    for (let i = 0; i < 60 * 3; i++) if (stepEnemy(e, [p], DT, t).shoot) shots++;
    expect(shots).toBe(0);
  });
  it('their pellets hurt a player who stands still, and miss one who keeps moving sideways', () => {
    const def = lvl({ enemies: [{ kind: 'soldier', pos: v3(0, 0, -13) }] });
    const still = new World(def, { authority: true }); still.addPlayer('a'); still.dogs.clear();
    const ev = run(still, 5);
    expect(ev.some(e => e.type === 'shot' && e.team === 'enemy')).toBe(true);
    expect(still.players.get('a')!.hearts).toBeLessThan(5);
    const moving = new World(def, { authority: true }); moving.addPlayer('a'); moving.dogs.clear();
    const m = new Map<string, PlayerInput>(); let t = 0;
    for (let i = 0; i < 60 * 5; i++) { t += DT; m.set('a', { ...NO_INPUT, moveX: Math.floor(t / 1.6) % 2 ? 1 : -1 }); moving.step(DT, m); }
    expect(moving.players.get('a')!.hearts).toBeGreaterThanOrEqual(4);
  });
  it('snapshots carry enemy pellets and soldiers to guests, and survive the wire', () => {
    const def = lvl({ enemies: [{ kind: 'soldier', pos: v3(0, 0, -13) }] });
    const w = new World(def, { authority: true }); w.addPlayer('a'); w.dogs.clear();
    w.players.get('a')!.invuln = 99;
    let got = false;
    for (let i = 0; i < 400 && !got; i++) { w.step(DT, new Map([['a', NO_INPUT]])); got = w.shots.some(s => s.team === 'enemy'); }
    expect(got).toBe(true);
    const msg = decode(encode({ t: 'world', snapshot: w.snapshot() }));
    expect(msg).not.toBeNull();
    const g = new World(def, { authority: false }); g.addPlayer('a');
    g.applySnapshot((msg as { snapshot: ReturnType<World['snapshot']> }).snapshot);
    expect(g.shots.filter(s => s.team === 'enemy').length).toBeGreaterThanOrEqual(1);
    expect(g.enemies[0].kind).toBe('soldier');
  });
});
