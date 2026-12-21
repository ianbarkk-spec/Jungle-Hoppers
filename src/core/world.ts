import { createBoss, damageBoss, scaleBossForPlayers, stepBoss, OLD_SCAR, type BossState } from './boss';
import { resolveHits, stepAttack, type Target } from './combat';
import { groundY } from './collision';
import { createDog, damageDog, stepDog, type DogState } from './dog';
import { createEnemy, damageEnemy, stepEnemy, ENEMIES, type EnemyState } from './enemy';
import { damagePlayer, revivePlayer, MAX_HEARTS } from './health';
import { terrainOf, type EnemyKind, type LevelDef } from './level';
import { createPlayer, stepPlayer, type PlayerState, type Terrain } from './player';
import { aimAt, pointInSolids, segmentNear, BLASTER, ENEMY_SHOT, type Shot } from './shots';
import { dist, distXZ, pointInAABB, v3, type AABB, type PlayerInput, type Vec3 } from './types';

export type WorldEvent =
  | { type: 'glowbug'; index: number } | { type: 'relic'; index: number }
  | { type: 'weapon'; playerId: string; weapon: 'stick' | 'blaster' }
  | { type: 'shot'; team: 'player' | 'enemy'; owner: string; pos: Vec3; dir: Vec3 } | { type: 'shotEnd'; pos: Vec3 } | { type: 'heart'; playerId: string; index: number }
  | { type: 'hurt'; playerId: string; amount: number } | { type: 'down'; playerId: string } | { type: 'revive'; playerId: string }
  | { type: 'enemyHit'; id: string } | { type: 'enemyDead'; id: string; kind: EnemyKind; pos: Vec3 }
  | { type: 'checkpoint'; index: number } | { type: 'bossPhase'; phase: number }
  | { type: 'bossAttack'; kind: 'swipe' | 'pounce' | 'spin' | 'roar' | 'wake' | 'stun'; pos: Vec3 }
  | { type: 'bossDead' } | { type: 'wipe' } | { type: 'voice'; line: string }
  | { type: 'bark'; playerId: string } | { type: 'fell'; playerId: string }
  | { type: 'wave'; index: number; wave: number } | { type: 'gate'; index: number };

export type WorldSnapshot = {
  time: number; checkpoint: number;
  enemies: EnemyState[]; boss: BossState;
  collected: { glowbugs: boolean[]; relics: boolean[]; hearts: boolean[]; weapons: boolean[] };
  gates: { open: boolean[]; wave: number[] };
  /** pellets fired by tiger soldiers (players' own pellets stay on the device that fired them) */
  shots: Shot[];
};
export type PendingHit = { targetId: string; damage: number; from: Vec3; knockback: Vec3 };

const PICKUP_R = 1.2;
const REVIVE_HOLD = 3;
const WIPE_DELAY = 2;        // everyone down and no help possible
const WIPE_DELAY_DOG = 12;   // everyone down, but a dog is on its way (it needs 6 s once it arrives)
const FALL_Y = -20;

export class World {
  readonly def: LevelDef;
  readonly authority: boolean;
  readonly terrain: Terrain;
  readonly pillars: AABB[];
  players = new Map<string, PlayerState>();
  dogs = new Map<string, DogState>();
  enemies: EnemyState[];
  boss: BossState;
  collected: WorldSnapshot['collected'];
  /** tiger traps: which are open, and which wave each is on (-1 = not sprung yet) */
  gates: WorldSnapshot['gates'];
  private staticSolids: AABB[];
  private gateT: number[];
  checkpoint = 0;
  time = 0;
  paused = false;
  /** hits made by local players in a non-authority world, for the session to send to the host */
  pendingHits: PendingHit[] = [];
  shots: Shot[] = [];
  private shotId = 1;
  private said = new Set<number>();
  private reviveProgress = new Map<string, number>();
  private wasDown = new Set<string>();
  private allDownT = 0;
  private bossDeadSent = false;
  private lastBossAI: BossState['ai'] = 'sleep';
  private lastBossPhase = 1;
  private summonN = 0;

  constructor(def: LevelDef, opts: { authority: boolean }) {
    this.def = def;
    this.authority = opts.authority;
    this.terrain = terrainOf(def);
    this.staticSolids = this.terrain.solids;
    this.gates = { open: def.gates.map(() => false), wave: def.gates.map(() => -1) };
    this.gateT = def.gates.map(() => 0);
    this.rebuildSolids();
    this.enemies = def.enemies.map((e, i) => createEnemy('e' + i, e.kind, e.pos));
    this.boss = createBoss(def.bossSpawn, def.boss?.hp);
    this.collected = {
      glowbugs: def.glowbugs.map(() => false), relics: def.relics.map(() => false),
      hearts: def.heartPickups.map(() => false), weapons: def.weaponPickups.map(() => false),
    };
    this.pillars = this.terrain.solids.filter(s =>
      s.min.x >= def.bossArena.min.x && s.max.x <= def.bossArena.max.x && s.min.z >= def.bossArena.min.z && s.max.z <= def.bossArena.max.z &&
      s.min.y <= 0.1 && s.max.y - Math.max(s.min.y, 0) >= 3 && s.max.x - s.min.x <= 4 && s.max.z - s.min.z <= 4);
  }

  /** closed trap barriers are part of the ground you can bump into */
  private rebuildSolids(): void {
    this.terrain.solids = [...this.staticSolids, ...this.def.gates.filter((_, i) => !this.gates.open[i]).map(g => g.box)];
  }

  private spawnPoint(slot: number): Vec3 {
    const c = this.def.checkpoints[this.checkpoint] ?? this.def.spawn;
    const offs = [[0, 0], [1.3, 0.6], [-1.3, 0.6], [0, 1.4]][slot % 4];
    const p = v3(c.x + offs[0], c.y, c.z + offs[1]);
    const g = groundY(v3(p.x, p.y + 0.6, p.z), this.terrain.solids);
    return g > -Infinity && Math.abs(g - c.y) < 1 ? v3(p.x, g, p.z) : { ...c };
  }

  addPlayer(id: string): void {
    if (this.players.has(id)) return;
    const slot = this.players.size;
    const p = createPlayer(id, this.spawnPoint(slot));
    this.armFromPickups(p);
    this.players.set(id, p);
    this.dogs.set(id, createDog(id, v3(p.pos.x + 1, p.pos.y, p.pos.z + 1)));
  }

  /** whatever the team has found so far, a newcomer has too */
  private armFromPickups(p: PlayerState): void {
    this.def.weaponPickups.forEach((w, i) => { if (this.collected.weapons[i]) { if (w.weapon === 'blaster') p.hasBlaster = true; else p.weapon = w.weapon; } });
  }

  removePlayer(id: string): void {
    this.players.delete(id); this.dogs.delete(id);
    this.reviveProgress.delete(id); this.wasDown.delete(id);
  }

  private targets(): Target[] {
    const t: Target[] = [];
    for (const e of this.enemies) if (e.ai !== 'dead') t.push({ id: e.id, pos: e.pos, radius: ENEMIES[e.kind].radius });
    if (this.boss.ai !== 'dead') t.push({ id: 'boss', pos: this.boss.pos, radius: OLD_SCAR.radius });
    return t;
  }

  /** apply damage to an enemy or the boss (authority only) */
  applyHit(targetId: string, damage: number, from: Vec3, knockback: Vec3 = v3(0, 0, 0), out?: WorldEvent[]): void {
    if (!(damage > 0) || !Number.isFinite(damage)) return;
    const dmg = damage;
    if (targetId === 'boss') {
      if (damageBoss(this.boss, dmg, from) > 0) out?.push({ type: 'enemyHit', id: 'boss' });
      return;
    }
    const e = this.enemies.find(x => x.id === targetId);
    if (!e || e.ai === 'dead') return;
    damageEnemy(e, dmg, knockback);
    out?.push({ type: 'enemyHit', id: e.id });
    if (e.hp === 0) out?.push({ type: 'enemyDead', id: e.id, kind: e.kind, pos: { ...e.pos } });
  }

  private respawn(p: PlayerState, slot: number, full: boolean) {
    const s = this.spawnPoint(slot);
    p.pos = s; p.vel = v3(0, 0, 0); p.swingVine = -1; p.attack = null;
    if (full) { p.hearts = MAX_HEARTS; p.mode = 'air'; p.invuln = 2; } else if (p.mode !== 'down') p.mode = 'air';
  }

  /** a guest applies events from the host to its own player and flags */
  applyEvent(e: WorldEvent, localId: string | null): void {
    const me = localId ? this.players.get(localId) : undefined;
    switch (e.type) {
      case 'glowbug': if (e.index < this.collected.glowbugs.length) this.collected.glowbugs[e.index] = true; break;
      case 'relic': if (e.index < this.collected.relics.length) this.collected.relics[e.index] = true; break;
      case 'weapon':
        this.def.weaponPickups.forEach((w, i) => { if (w.weapon === e.weapon) this.collected.weapons[i] = true; });
        for (const p of this.players.values()) this.armFromPickups(p);
        break;
      case 'heart': if (e.index < this.collected.hearts.length) this.collected.hearts[e.index] = true; if (me && e.playerId === localId) me.hearts = Math.min(MAX_HEARTS, me.hearts + 1); break;
      case 'hurt': if (me && e.playerId === localId) damagePlayer(me, e.amount); break;
      case 'revive': if (me && e.playerId === localId && me.mode === 'down') revivePlayer(me); break;
      case 'checkpoint': if (e.index < this.def.checkpoints.length) this.checkpoint = Math.max(this.checkpoint, e.index); break;
      case 'wipe': if (me) this.respawn(me, [...this.players.keys()].indexOf(localId!), true); break;
      case 'gate':
        if (e.index < this.gates.open.length && !this.gates.open[e.index]) {
          this.gates.open[e.index] = true; this.rebuildSolids();
          if (me && me.mode !== 'down') me.hearts = Math.min(MAX_HEARTS, me.hearts + 1);
        }
        break;
      case 'bossAttack': {
        if (e.kind !== 'swipe' && e.kind !== 'pounce') break;
        const d = localId ? this.dogs.get(localId) : undefined;
        if (d && distXZ(d.pos, e.pos) < 3.5) damageDog(d, 3);
        break;
      }
    }
  }

  step(dt: number, inputs: Map<string, PlayerInput>): WorldEvent[] {
    if (this.paused) return [];
    const ev: WorldEvent[] = [];
    this.time += dt;
    const targets = this.targets();
    const playerList = [...this.players.values()];

    // ---- local players and their dogs
    let slot = -1;
    for (const p of playerList) {
      slot++;
      const input = inputs.get(p.id);
      if (!input) continue;
      const dogWasHeld = p.dogHeld; p.dogHeld = input.dog;
      stepAttack(p, input, dt);
      this.stepBlaster(p, input, dt, targets, ev);
      stepPlayer(p, input, dt, this.terrain);
      const dog = this.dogs.get(p.id);
      for (const h of resolveHits(p, targets)) {
        if (this.authority) this.applyHit(h.id, h.damage, p.pos, h.knockback, ev);
        else this.pendingHits.push({ targetId: h.id, damage: h.damage, from: { ...p.pos }, knockback: h.knockback });
        if (dog && h.id !== 'boss') dog.targetId = h.id; else if (dog) dog.targetId = 'boss';
      }
      if (input.dog && !dogWasHeld && dog) {
        let best: Target | null = null, bd = 10;
        for (const t of targets) { const d = distXZ(t.pos, p.pos); if (d < bd && !(t.id === 'boss' && this.boss.ai === 'sleep')) { bd = d; best = t; } }
        if (best) dog.targetId = best.id;
        ev.push({ type: 'bark', playerId: p.id });
      }
      if (p.pos.y < FALL_Y) {
        p.invuln = 0;
        const wasDown = p.mode === 'down';
        if (!wasDown) damagePlayer(p, 1);
        this.respawn(p, slot, false);
        ev.push({ type: 'fell', playerId: p.id });
      }
      this.def.voiceTriggers.forEach((v, i) => {
        if (!this.said.has(i) && pointInAABB(v3(p.pos.x, p.pos.y + 0.9, p.pos.z), v.zone)) { this.said.add(i); ev.push({ type: 'voice', line: v.line }); }
      });
      if (dog) {
        const others = playerList.filter(o => o !== p);
        const r = stepDog(dog, p, this.authority ? others : [], targets.filter(t => !(t.id === 'boss' && this.boss.ai === 'sleep')), dt, this.terrain);
        if (r.hitEnemyId) {
          if (this.authority) this.applyHit(r.hitEnemyId, 1, dog.pos, v3(0, 0, 0), ev);
          else this.pendingHits.push({ targetId: r.hitEnemyId, damage: 1, from: { ...dog.pos }, knockback: v3(0, 0, 0) });
        }
        if (r.revivedPlayerId) {
          const q = this.players.get(r.revivedPlayerId);
          if (q && q.mode === 'down') { revivePlayer(q); ev.push({ type: 'revive', playerId: q.id }); }
        }
      }
    }

    if (this.authority) this.stepAuthority(dt, playerList, ev);
    this.stepShots(dt, targets, playerList, ev);

    // down transitions (for sound and HUD)
    for (const p of playerList) {
      const down = p.mode === 'down';
      if (down && !this.wasDown.has(p.id)) { this.wasDown.add(p.id); ev.push({ type: 'down', playerId: p.id }); }
      else if (!down) this.wasDown.delete(p.id);
    }
    return ev;
  }

  private stepAuthority(dt: number, players: PlayerState[], ev: WorldEvent[]) {
    const def = this.def;
    // enemies
    for (const e of this.enemies) {
      const wasDead = e.ai === 'dead';
      const r = stepEnemy(e, players, dt, this.terrain);
      if (r.shoot && !wasDead) {
        this.shots.push({ id: this.shotId++, owner: e.id, team: 'enemy', pos: { ...r.shoot.from }, vel: v3(r.shoot.dir.x * ENEMY_SHOT.speed, r.shoot.dir.y * ENEMY_SHOT.speed, r.shoot.dir.z * ENEMY_SHOT.speed), life: ENEMY_SHOT.life, damage: ENEMY_SHOT.damage });
        ev.push({ type: 'shot', team: 'enemy', owner: e.id, pos: { ...r.shoot.from }, dir: r.shoot.dir });
      }
      if (r.hitPlayerId && !wasDead) {
        const p = this.players.get(r.hitPlayerId);
        if (p && damagePlayer(p, ENEMIES[e.kind].damage)) ev.push({ type: 'hurt', playerId: p.id, amount: ENEMIES[e.kind].damage });
      }
    }
    // drop animals that have been dead a while, so long fights do not pile up bodies
    if (this.enemies.length > 40) this.enemies = this.enemies.filter(e => e.ai !== 'dead' || e.t < 4);
    this.stepGates(dt, players, ev);
    // boss
    const b = this.boss;
    const wasAsleep = b.ai === 'sleep';
    const r = stepBoss(b, players, dt, def.bossArena, this.pillars, def.boss);
    if (wasAsleep && b.ai !== 'sleep' && b.ai !== 'dead' && b.hp === b.maxHp) scaleBossForPlayers(b, players.length);
    for (const id of r.hits) {
      const p = this.players.get(id);
      if (p && damagePlayer(p, r.damage ?? 1)) ev.push({ type: 'hurt', playerId: p.id, amount: r.damage ?? 1 });
    }
    if (r.summon) {
      r.summon.forEach((kind, i) => {
        const a = b.yaw + (i - (r.summon!.length - 1) / 2) * 1.2;
        const pos = v3(b.pos.x + Math.sin(a) * 4, 0, b.pos.z + Math.cos(a) * 4);
        const e = createEnemy('s' + this.summonN++, kind, pos);
        e.home = { ...pos };
        this.enemies.push(e);
      });
    }
    if (b.ai !== this.lastBossAI) {
      const k = b.ai === 'swipe' ? 'swipe' : b.ai === 'spin' ? 'spin' : b.ai === 'roar' ? 'roar' : b.ai === 'stunned' ? 'stun'
        : (this.lastBossAI === 'pounce' && b.ai === 'stalk') ? 'pounce' : (this.lastBossAI === 'sleep' && b.ai !== 'dead') ? 'wake' : null;
      if (k) {
        const e: WorldEvent = { type: 'bossAttack', kind: k, pos: { ...b.pos } };
        ev.push(e);
        for (const id of this.players.keys()) this.applyDogDamage(e, id);
      }
      this.lastBossAI = b.ai;
    }
    if (b.phase !== this.lastBossPhase) { this.lastBossPhase = b.phase; ev.push({ type: 'bossPhase', phase: b.phase }); }
    if (b.ai === 'dead' && !this.bossDeadSent) { this.bossDeadSent = true; ev.push({ type: 'bossDead' }); }

    // pickups and checkpoints, for every player
    for (const p of players) {
      if (p.mode === 'down') continue;
      const c = v3(p.pos.x, p.pos.y + 0.9, p.pos.z);
      def.glowbugs.forEach((g, i) => { if (!this.collected.glowbugs[i] && dist(g, c) < PICKUP_R + 0.3) { this.collected.glowbugs[i] = true; ev.push({ type: 'glowbug', index: i }); } });
      def.relics.forEach((g, i) => { if (!this.collected.relics[i] && dist(g, c) < PICKUP_R + 0.3) { this.collected.relics[i] = true; ev.push({ type: 'relic', index: i }); } });
      def.weaponPickups.forEach((w, i) => {
        if (!this.collected.weapons[i] && dist(w.pos, c) < PICKUP_R + 0.5) {
          this.collected.weapons[i] = true;
          for (const q of this.players.values()) this.armFromPickups(q);
          ev.push({ type: 'weapon', playerId: p.id, weapon: w.weapon });
        }
      });
      def.heartPickups.forEach((h, i) => {
        if (!this.collected.hearts[i] && p.hearts < MAX_HEARTS && dist(h, c) < PICKUP_R + 0.3) {
          this.collected.hearts[i] = true; p.hearts++;
          ev.push({ type: 'heart', playerId: p.id, index: i });
        }
      });
      def.checkpoints.forEach((cp, i) => {
        if (i > this.checkpoint && distXZ(cp, p.pos) < 3 && Math.abs(cp.y - p.pos.y) < 2.5) { this.checkpoint = i; ev.push({ type: 'checkpoint', index: i }); }
      });
    }

    // teammate revive: hold grab next to a downed friend
    for (const d of players) {
      if (d.mode !== 'down') { this.reviveProgress.delete(d.id); continue; }
      const helper = players.some(h => h !== d && h.mode !== 'down' && h.grabbing && dist(h.pos, d.pos) < 1.5);
      const t = helper ? (this.reviveProgress.get(d.id) ?? 0) + dt : 0;
      this.reviveProgress.set(d.id, t);
      d.reviveT = t;
      if (t >= REVIVE_HOLD) { revivePlayer(d); this.reviveProgress.delete(d.id); ev.push({ type: 'revive', playerId: d.id }); }
    }

    // wipe
    if (players.length > 0 && players.every(p => p.mode === 'down')) {
      this.allDownT += dt;
      // a dog can only help when no animal is near the fallen player and the boss is not awake
      const bossOn = this.boss.ai !== 'sleep' && this.boss.ai !== 'dead';
      const dogCanHelp = !bossOn && [...this.dogs.values()].some(d => d.ai !== 'rest' && players.some(p => !this.enemies.some(e => e.ai !== 'dead' && distXZ(e.pos, p.pos) <= 6)));
      if (this.allDownT >= (dogCanHelp ? WIPE_DELAY_DOG : WIPE_DELAY)) {
        this.allDownT = 0;
        players.forEach((p, i) => this.respawn(p, i, true));
        for (const d of this.dogs.values()) { const o = this.players.get(d.ownerId); if (o) { d.pos = v3(o.pos.x + 1, o.pos.y, o.pos.z + 1); d.ai = 'follow'; d.targetId = null; } }
        if (this.boss.ai !== 'dead') {
          this.boss = createBoss(def.bossSpawn, def.boss?.hp); this.lastBossAI = 'sleep'; this.lastBossPhase = 1;
          this.enemies = this.enemies.filter(e => !e.id.startsWith('s'));
        }
        // traps that were not finished start again from their first wave
        this.def.gates.forEach((_, i) => { if (!this.gates.open[i]) { this.gates.wave[i] = -1; this.gateT[i] = 0; } });
        this.enemies = this.enemies.filter(e => !e.id.startsWith('g'));
        this.shots = [];
        for (const e of this.enemies) if (e.ai !== 'dead') { e.ai = 'idle'; e.targetId = null; e.returning = true; }
        ev.push({ type: 'wipe' });
      }
    } else this.allDownT = 0;
  }

  /** hold FIRE: face the aim, and let a pellet go whenever the blaster is ready */
  private stepBlaster(p: PlayerState, input: PlayerInput, dt: number, targets: Target[], ev: WorldEvent[]) {
    p.fireCd = Math.max(0, p.fireCd - dt);
    p.aimT = Math.max(0, p.aimT - dt);
    if (p.reloadT > 0) { p.reloadT -= dt; if (p.reloadT <= 0) { p.reloadT = 0; p.ammo = BLASTER.mag; } }
    if (!input.fire || !p.hasBlaster || p.attack || (p.mode !== 'ground' && p.mode !== 'air')) return;
    const origin = v3(p.pos.x, p.pos.y + BLASTER.muzzleY, p.pos.z);
    const a = aimAt(origin, input.camYaw, targets.filter(t => !(t.id === 'boss' && this.boss.ai === 'sleep' && distXZ(t.pos, p.pos) > 30)));
    p.aimT = 0.6;
    p.yaw = Math.atan2(a.dir.x, a.dir.z);
    if (p.fireCd > 0 || p.reloadT > 0 || p.ammo <= 0) return;
    p.ammo--; p.fireCd = BLASTER.rate; p.shotsFired++;
    if (p.ammo === 0) p.reloadT = BLASTER.reload;
    const pos = v3(origin.x + a.dir.x * 0.6, origin.y + a.dir.y * 0.6, origin.z + a.dir.z * 0.6);
    this.shots.push({ id: this.shotId++, owner: p.id, team: 'player', pos, vel: v3(a.dir.x * BLASTER.speed, a.dir.y * BLASTER.speed, a.dir.z * BLASTER.speed), life: BLASTER.range / BLASTER.speed, damage: BLASTER.damage });
    ev.push({ type: 'shot', team: 'player', owner: p.id, pos: { ...pos }, dir: a.dir });
  }

  private stepShots(dt: number, targets: Target[], players: PlayerState[], ev: WorldEvent[]) {
    if (this.shots.length === 0) return;
    const keep: Shot[] = [];
    for (const s of this.shots) {
      s.life -= dt;
      const from = { ...s.pos };
      const stepLen = Math.hypot(s.vel.x, s.vel.y, s.vel.z) * dt, n = Math.max(1, Math.ceil(stepLen / 0.4));
      let done = s.life <= 0;
      for (let i = 0; i < n && !done; i++) {
        s.pos.x += s.vel.x * dt / n; s.pos.y += s.vel.y * dt / n; s.pos.z += s.vel.z * dt / n;
        if (pointInSolids(s.pos.x, s.pos.y, s.pos.z, this.terrain.solids)) { done = true; ev.push({ type: 'shotEnd', pos: { ...s.pos } }); }
      }
      if (!done && s.team === 'player') {
        for (const t of targets) {
          const c = v3(t.pos.x, t.pos.y + Math.max(0.35, t.radius * 0.9), t.pos.z);
          if (!segmentNear(from, s.pos, c, t.radius + 0.3)) continue;
          const l = Math.hypot(s.vel.x, s.vel.z) || 1, kb = v3(s.vel.x / l * 1.5, 0, s.vel.z / l * 1.5);
          if (this.authority) this.applyHit(t.id, s.damage, from, kb, ev);
          else this.pendingHits.push({ targetId: t.id, damage: s.damage, from, knockback: kb });
          const dog = this.dogs.get(s.owner); if (dog) dog.targetId = t.id;
          ev.push({ type: 'shotEnd', pos: { ...c } });
          done = true; break;
        }
      } else if (!done && this.authority) {
        for (const p of players) {
          if (p.mode === 'down') continue;
          const c = v3(p.pos.x, p.pos.y + (p.mode === 'slide' ? 0.45 : 0.9), p.pos.z);
          if (!segmentNear(from, s.pos, c, p.mode === 'slide' ? 0.4 : 0.5)) continue;
          if (damagePlayer(p, s.damage)) ev.push({ type: 'hurt', playerId: p.id, amount: s.damage });
          ev.push({ type: 'shotEnd', pos: { ...c } });
          done = true; break;
        }
      }
      if (!done) keep.push(s);
    }
    this.shots = keep;
  }

  private stepGates(dt: number, players: PlayerState[], ev: WorldEvent[]) {
    this.def.gates.forEach((g, i) => {
      if (this.gates.open[i]) return;
      const wave = this.gates.wave[i];
      const spawn = (n: number) => {
        this.gates.wave[i] = n; this.gateT[i] = 0;
        g.waves[n].forEach((s, k) => {
          const e = createEnemy(`g${i}w${n}n${k}`, s.kind, s.pos);
          let best: PlayerState | null = null, bd = Infinity;
          for (const p of players) { if (p.mode === 'down') continue; const d = distXZ(p.pos, e.pos); if (d < bd) { bd = d; best = p; } }
          if (best) { e.targetId = best.id; e.ai = 'chase'; }
          this.enemies.push(e);
        });
        ev.push({ type: 'wave', index: i, wave: n });
      };
      if (wave < 0) {
        if (g.waves.length === 0) { this.openGate(i, players, ev); return; }
        if (players.some(p => p.mode !== 'down' && pointInAABB(v3(p.pos.x, p.pos.y + 0.9, p.pos.z), g.zone))) spawn(0);
        return;
      }
      const prefix = `g${i}w${wave}n`;
      if (this.enemies.some(e => e.id.startsWith(prefix) && e.ai !== 'dead')) { this.gateT[i] = 0; return; }
      this.gateT[i] += dt;
      if (this.gateT[i] < 1) return;                       // a breath between waves
      if (wave + 1 < g.waves.length) spawn(wave + 1); else this.openGate(i, players, ev);
    });
  }

  private openGate(i: number, players: PlayerState[], ev: WorldEvent[]) {
    this.gates.open[i] = true;
    this.rebuildSolids();
    for (const p of players) if (p.mode !== 'down') p.hearts = Math.min(MAX_HEARTS, p.hearts + 1); // a heart back for clearing a trap
    ev.push({ type: 'gate', index: i });
  }

  private applyDogDamage(e: WorldEvent, ownerId: string) {
    if (e.type !== 'bossAttack' || (e.kind !== 'swipe' && e.kind !== 'pounce')) return;
    const d = this.dogs.get(ownerId);
    if (d && distXZ(d.pos, e.pos) < 3.5) damageDog(d, 3);
  }

  snapshot(): WorldSnapshot {
    return {
      time: this.time, checkpoint: this.checkpoint,
      enemies: this.enemies.map(e => ({ ...e, pos: { ...e.pos }, home: { ...e.home } })),
      boss: { ...this.boss, pos: { ...this.boss.pos }, aim: { ...this.boss.aim }, from: { ...this.boss.from } },
      collected: {
        glowbugs: [...this.collected.glowbugs], relics: [...this.collected.relics],
        hearts: [...this.collected.hearts], weapons: [...this.collected.weapons],
      },
      gates: { open: [...this.gates.open], wave: [...this.gates.wave] },
      shots: this.shots.filter(s => s.team === 'enemy').map(s => ({ ...s, pos: { ...s.pos }, vel: { ...s.vel } })),
    };
  }

  applySnapshot(s: WorldSnapshot): void {
    this.time = s.time;
    this.checkpoint = Math.max(this.checkpoint, s.checkpoint);
    this.enemies = s.enemies;
    this.boss = s.boss;
    this.collected = s.collected;
    if (s.gates.open.length === this.gates.open.length) { this.gates = s.gates; this.rebuildSolids(); }
    for (const p of this.players.values()) this.armFromPickups(p);
    this.shots = [...this.shots.filter(x => x.team === 'player'), ...s.shots];
  }
}
