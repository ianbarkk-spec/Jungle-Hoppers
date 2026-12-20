import { describe, it, expect } from 'vitest';
import { ENEMIES, createEnemy, stepEnemy, damageEnemy } from './enemy';
import { createDog, stepDog, damageDog } from './dog';
import { OLD_SCAR, createBoss, stepBoss, damageBoss } from './boss';
import { createPlayer, type Terrain } from './player';
import { v3, type AABB } from './types';

const DT = 1 / 60;
const terrain: Terrain = { solids: [{ min: v3(-200, -1, -200), max: v3(200, 0, 200) }], water: [], climbables: [], vines: [] };
const player = (x: number, z: number, id = 'p') => { const p = createPlayer(id, v3(x, 0, z)); p.mode = 'ground'; return p; };
const sim = (seconds: number, f: () => void) => { for (let i = 0; i < Math.round(seconds * 60); i++) f(); };

describe('enemy', () => {
  it('stays idle until a player is within 10 m', () => {
    const e = createEnemy('e1', 'snake', v3(0, 0, 0)); const p = player(0, 14);
    sim(1, () => stepEnemy(e, [p], DT, terrain));
    expect(e.ai).toBe('idle');
    p.pos.z = 9; stepEnemy(e, [p], DT, terrain);
    expect(e.ai).toBe('chase');
  });
  it('chases, winds up, and strikes the player', () => {
    const e = createEnemy('e1', 'snake', v3(0, 0, 0)); const p = player(0, 6);
    let hit: string | undefined; const seen = new Set<string>();
    sim(4, () => { const r = stepEnemy(e, [p], DT, terrain); seen.add(e.ai); hit ??= r.hitPlayerId; });
    expect(seen.has('windup')).toBe(true);
    expect(hit).toBe('p');
  });
  it('misses a player who moves away during the windup', () => {
    const e = createEnemy('e1', 'snake', v3(0, 0, 0)); const p = player(0, 1);
    let hit: string | undefined;
    sim(2, () => { if (e.ai === 'windup') p.pos.z = 30; const r = stepEnemy(e, [p], DT, terrain); hit ??= r.hitPlayerId; });
    expect(hit).toBeUndefined();
  });
  it('goes home when dragged more than 25 m away', () => {
    const e = createEnemy('e1', 'spider', v3(0, 0, 0)); const p = player(0, 5);
    sim(12, () => { p.pos.z += 6 * DT; stepEnemy(e, [p], DT, terrain); });
    expect(e.ai).toBe('idle');
    sim(15, () => stepEnemy(e, [], DT, terrain));
    expect(Math.hypot(e.pos.x, e.pos.z)).toBeLessThan(1);
  });
  it('dies at 0 hp and ignores downed players', () => {
    const e = createEnemy('e1', 'snake', v3(0, 0, 0));
    damageEnemy(e, 1, v3(0, 0, 1)); expect(e.ai).not.toBe('dead');
    damageEnemy(e, 5, v3(0, 0, 1)); expect(e.ai).toBe('dead'); expect(e.hp).toBe(0);
    const e2 = createEnemy('e2', 'snake', v3(0, 0, 0)); const p = player(0, 3); p.mode = 'down';
    sim(1, () => stepEnemy(e2, [p], DT, terrain)); expect(e2.ai).toBe('idle');
  });
  it('uses the stats from the design', () => {
    expect(ENEMIES.snake.hp).toBe(2); expect(ENEMIES.spider.hp).toBe(3); expect(ENEMIES.boar.hp).toBe(5); expect(ENEMIES.tiger.hp).toBe(8);
    expect(ENEMIES.tiger.damage).toBe(2); expect(ENEMIES.snake.aggro).toBe(10);
  });
});

describe('dog', () => {
  it('follows its owner to within 3 m', () => {
    const p = player(0, 0); const d = createDog('p', v3(0, 0, 20));
    sim(5, () => stepDog(d, p, [], [], DT, terrain));
    expect(Math.hypot(d.pos.x - p.pos.x, d.pos.z - p.pos.z)).toBeLessThanOrEqual(3.05);
  });
  it("bites its owner's target about once a second", () => {
    const p = player(0, 0); const d = createDog('p', v3(1, 0, 0)); d.targetId = 'e1';
    const foes = [{ id: 'e1', pos: v3(0, 0, 4), radius: 0.4 }];
    let bites = 0; sim(5, () => { if (stepDog(d, p, [], foes, DT, terrain).hitEnemyId === 'e1') bites++; });
    expect(bites).toBeGreaterThanOrEqual(4); expect(bites).toBeLessThanOrEqual(5);
  });
  it('rests for 8 s at 0 hp and never dies', () => {
    const p = player(0, 0); const d = createDog('p', v3(1, 0, 0));
    damageDog(d, 99); expect(d.ai).toBe('rest'); expect(d.hp).toBe(0);
    sim(7.5, () => stepDog(d, p, [], [], DT, terrain)); expect(d.ai).toBe('rest');
    sim(1, () => stepDog(d, p, [], [], DT, terrain)); expect(d.ai).toBe('follow'); expect(d.hp).toBe(6);
  });
  it('revives a downed player after 6 s when no enemy is near', () => {
    const p = player(0, 0); p.mode = 'down'; p.hearts = 0; const d = createDog('p', v3(2, 0, 0));
    let revived: string | undefined, t = 0, at = 0;
    sim(8, () => { t += DT; const r = stepDog(d, p, [], [], DT, terrain); if (r.revivedPlayerId && !revived) { revived = r.revivedPlayerId; at = t; } });
    expect(revived).toBe('p'); expect(at).toBeGreaterThan(5.9); expect(at).toBeLessThan(7);
  });
  it('does not revive while an enemy is within 6 m of the downed player', () => {
    const p = player(0, 0); p.mode = 'down'; const d = createDog('p', v3(2, 0, 0));
    const foes = [{ id: 'e1', pos: v3(0, 0, 4), radius: 0.4 }];
    let revived = false; sim(9, () => { if (stepDog(d, p, [], foes, DT, terrain).revivedPlayerId) revived = true; });
    expect(revived).toBe(false);
  });
});

describe('Old Scar', () => {
  const arena: AABB = { min: v3(-20, -1, -20), max: v3(20, 20, 20) };
  it('sleeps until a player enters the arena', () => {
    const b = createBoss(v3(0, 0, 0)); const p = player(0, 40);
    sim(1, () => stepBoss(b, [p], DT, arena)); expect(b.ai).toBe('sleep');
    p.pos.z = 15; stepBoss(b, [p], DT, arena); expect(b.ai).not.toBe('sleep');
  });
  it('changes phase at two thirds and one third health and dies at 0', () => {
    const b = createBoss(v3(0, 0, 0)); b.ai = 'stalk';
    expect(b.hp).toBe(OLD_SCAR.hp); expect(OLD_SCAR.hp).toBe(90);
    const hit = (n: number) => { b.hitCd = 0; damageBoss(b, n, v3(0, 0, 5)); };
    hit(30); expect(b.phase).toBe(2);
    hit(30); expect(b.phase).toBe(3);
    hit(50); expect(b.hp).toBe(0); expect(b.ai).toBe('dead');
  });
  it('takes 1.5x damage from his blind left side', () => {
    const b = createBoss(v3(0, 0, 0)); b.ai = 'stalk'; b.yaw = 0; // faces +Z, his left is +X
    expect(damageBoss(b, 2, v3(5, 0, 0))).toBe(3);
    b.hitCd = 0;
    expect(damageBoss(b, 2, v3(-5, 0, 0))).toBe(2);
  });
  it('shrugs off hits that come faster than twice a second, however many players swing', () => {
    const b = createBoss(v3(0, 0, 0)); b.ai = 'stalk'; const p = player(0, 30);
    expect(damageBoss(b, 2, v3(-5, 0, 0))).toBe(2);
    expect(damageBoss(b, 2, v3(-5, 0, 0))).toBe(0);
    sim(0.3, () => stepBoss(b, [p], DT, arena)); expect(damageBoss(b, 2, v3(-5, 0, 0))).toBe(0);
    sim(0.25, () => stepBoss(b, [p], DT, arena)); expect(damageBoss(b, 2, v3(-5, 0, 0))).toBe(2);
  });
  it('whips his tail at a player who camps beside him; a hop clears it', () => {
    const b = createBoss(v3(0, 0, 0)); const p = player(2.6, 0); // on his left, close, out of his front arc
    const hits: string[] = []; let spun = false;
    sim(6, () => {
      p.pos.x = b.pos.x + Math.cos(b.yaw) * 2.6; p.pos.z = b.pos.z - Math.sin(b.yaw) * 2.6; // stay glued to his left side
      const r = stepBoss(b, [p], DT, arena);
      if (b.ai === 'spin') spun = true;
      hits.push(...r.hits);
    });
    expect(spun).toBe(true); expect(hits).toContain('p');
    const b2 = createBoss(v3(0, 0, 0)); const q = player(2.6, 0); const hits2: string[] = [];
    sim(6, () => {
      q.pos.x = b2.pos.x + Math.cos(b2.yaw) * 2.6; q.pos.z = b2.pos.z - Math.sin(b2.yaw) * 2.6;
      q.pos.y = b2.ai === 'spinWindup' || b2.ai === 'spin' ? 0.7 : 0;   // a small hop is enough
      hits2.push(...stepBoss(b2, [q], DT, arena).hits);
    });
    expect(hits2).toEqual([]);
  });
  it('swipes a player standing in front of him', () => {
    const b = createBoss(v3(0, 0, 0)); const p = player(0, 3);
    const hits: string[] = []; sim(4, () => hits.push(...stepBoss(b, [p], DT, arena).hits));
    expect(hits).toContain('p');
  });
  it('roars and summons two snakes on entering phase 2', () => {
    const b = createBoss(v3(0, 0, 0)); const p = player(0, 12); stepBoss(b, [p], DT, arena);
    damageBoss(b, 30, v3(0, 0, 5));
    let summon: string[] | undefined; sim(4, () => { const r = stepBoss(b, [p], DT, arena); if (r.summon) summon = r.summon; });
    expect(summon).toEqual(['snake', 'snake']);
  });
  it('a pounce lands where the player was; moving away avoids it', () => {
    const b = createBoss(v3(0, 0, -10)); const p = player(0, 8); stepBoss(b, [p], DT, arena);
    b.phase = 2; b.roared = 2;
    const hits: string[] = []; let pounced = false;
    sim(8, () => {
      if (b.ai === 'pounceWindup') { pounced = true; p.pos.x = 15; p.pos.z = -15; }   // run far away during the crouch
      else if (b.ai === 'stalk' && pounced) { p.pos.x = 0; p.pos.z = 8; pounced = false; }
      if (b.ai === 'pounce' || b.ai === 'pounceWindup') hits.push(...stepBoss(b, [p], DT, arena).hits); else stepBoss(b, [p], DT, arena);
    });
    expect(hits).toEqual([]);
  });
  it('pouncing into a pillar stuns him', () => {
    const pillar: AABB = { min: v3(-1.2, 0, -1.2), max: v3(1.2, 5, 1.2) };
    const b = createBoss(v3(0, 0, -12)); const p = player(0, 9); stepBoss(b, [p], DT, arena, [pillar]);
    b.phase = 2; b.roared = 2;
    let stunned = false; sim(10, () => { stepBoss(b, [p], DT, arena, [pillar]); if (b.ai === 'stunned') stunned = true; });
    expect(stunned).toBe(true);
  });
});
