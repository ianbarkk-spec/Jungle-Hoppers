import type { DogState } from '../core/dog';
import type { LevelDef } from '../core/level';
import type { PlayerMode, PlayerState } from '../core/player';
import type { Appearance } from '../core/save';
import type { PlayerInput } from '../core/types';
import { World, type WorldEvent } from '../core/world';
import { level01 } from '../levels/level01';
import { decode, encode, MAX_PLAYERS, PROTO, type Msg, type PlayerNet, type Roster } from './protocol';
import type { Transport } from './transport';

export type Self = { name: string; appearance: Appearance };
export const levelById = (_id: number): LevelDef => level01;

const PLAYER_HZ = 15, WORLD_HZ = 10;
const SILENCE_PAUSE = 3, SILENCE_END = 60;
const MAX_GUEST_HIT = 4;
const GUEST_TIMEOUT = 10; // seconds of silence before the host lets a guest go

function toNet(p: PlayerState, d: DogState | undefined): PlayerNet {
  const r = (x: number) => Math.round(x * 1000) / 1000;
  return {
    id: p.id, x: r(p.pos.x), y: r(p.pos.y), z: r(p.pos.z), yaw: r(p.yaw), mode: p.mode, anim: p.anim, animTime: r(p.animTime),
    hearts: p.hearts, weapon: p.weapon, grab: p.grabbing, atk: p.attack?.kind ?? null, atkT: r(p.attack?.t ?? 0), vine: p.swingVine,
    charge: p.charging ? r(p.hopCharge) : 0, inv: r(p.invuln),
    dx: r(d?.pos.x ?? p.pos.x), dy: r(d?.pos.y ?? p.pos.y), dz: r(d?.pos.z ?? p.pos.z), dyaw: r(d?.yaw ?? 0), dai: d?.ai ?? 'follow', dmove: d?.moving ?? false,
    bl: p.hasBlaster, aim: p.aimT > 0, sh: p.shotsFired,
  };
}
function fromNet(world: World, s: PlayerNet) {
  const p = world.players.get(s.id);
  if (!p) return;
  p.pos.x = s.x; p.pos.y = s.y; p.pos.z = s.z; p.yaw = s.yaw; p.mode = s.mode as PlayerMode;
  p.anim = s.anim; p.animTime = s.animTime; p.hearts = s.hearts; p.weapon = s.weapon as PlayerState['weapon'];
  p.grabbing = s.grab; p.swingVine = s.vine; p.invuln = s.inv;
  p.charging = s.charge > 0; p.hopCharge = s.charge;
  p.attack = s.atk ? { kind: s.atk, t: s.atkT, hitDone: true, combo: 0 } : null;
  p.aimT = s.aim ? 0.3 : 0; p.shotsFired = s.sh;
  const d = world.dogs.get(s.id);
  if (d) { d.pos.x = s.dx; d.pos.y = s.dy; d.pos.z = s.dz; d.yaw = s.dyaw; d.ai = s.dai as DogState['ai']; d.moving = s.dmove; }
}

/** The device that created the room. It owns enemies, the boss, pickups and checkpoints. */
export class HostSession {
  readonly id = 'host';
  roster: Roster;
  started = false;
  level = 1;
  bugs = 0;
  onRoster: (r: Roster) => void = () => {};
  private peers = new Map<string, string>(); // transport peer -> player id
  private quiet = new Map<string, number>(); // transport peer -> seconds since we last heard from them
  private next = 1;
  private tP = 0; private tW = 0; private tPause = 0;
  private queued: WorldEvent[] = [];

  constructor(private t: Transport, readonly world: World, self: Self) {
    this.roster = [{ id: this.id, name: self.name, appearance: self.appearance }];
    world.addPlayer(this.id);
    t.onData = (from, data) => this.recv(from, data);
    t.onLeave = (peer) => this.leave(peer);
    t.onJoin = () => {};
  }

  private send(to: string | null, m: Msg) { this.t.send(to, encode(m)); }

  private leave(peer: string) {
    const pid = this.peers.get(peer);
    if (!pid) return;
    this.peers.delete(peer); this.quiet.delete(peer);
    this.world.removePlayer(pid);
    this.roster = this.roster.filter(r => r.id !== pid);
    this.send(null, { t: 'roster', roster: this.roster });
    this.onRoster(this.roster);
  }

  private recv(from: string, data: string) {
    const m = decode(data);
    if (!m) return;
    const pid = this.peers.get(from);
    if (m.t === 'hello') {
      if (pid) return this.send(from, { t: 'refuse', reason: 'duplicate' });
      if (m.proto !== PROTO) return this.send(from, { t: 'refuse', reason: 'version' });
      if (this.roster.length >= MAX_PLAYERS) return this.send(from, { t: 'refuse', reason: 'full' });
      const id = 'p' + this.next++;
      this.peers.set(from, id); this.quiet.set(from, 0);
      this.world.addPlayer(id);
      this.roster = [...this.roster, { id, name: m.name.slice(0, 24) || 'Hopper', appearance: m.appearance }];
      this.send(from, { t: 'welcome', yourId: id, level: this.level, snapshot: this.world.snapshot(), roster: this.roster, started: this.started });
      for (const p of this.world.players.values()) if (p.id !== id) this.send(from, { t: 'player', state: toNet(p, this.world.dogs.get(p.id)) });
      this.send(null, { t: 'roster', roster: this.roster });
      this.onRoster(this.roster);
      return;
    }
    if (!pid) { this.send(from, { t: 'bye' }); return; } // someone we already let go: tell them, so they can join again
    this.quiet.set(from, 0);
    switch (m.t) {
      case 'player':
        if (m.state.id !== pid) return;
        fromNet(this.world, m.state);
        for (const [peer, other] of this.peers) if (other !== pid) this.t.send(peer, data);
        break;
      case 'hit':
        if (!this.started || this.world.paused) return;
        this.world.applyHit(m.targetId, Math.max(0, Math.min(MAX_GUEST_HIT, m.damage)), m.from, m.knockback, this.queued);
        break;
      case 'bye': this.leave(from); break;
    }
  }

  start(level: number) { this.level = level; this.started = true; this.send(null, { t: 'start', level }); }

  setPaused(on: boolean) { this.world.paused = on; this.tPause = 0; this.send(null, { t: 'pause', on }); }

  /** step the world; returns the events for this device's sound, HUD and view */
  tick(dt: number, input: PlayerInput): WorldEvent[] {
    if (this.world.paused) {
      this.tPause += dt;
      if (this.tPause >= 1) { this.tPause = 0; this.send(null, { t: 'pause', on: true }); } // heartbeat so guests know we are still here
      return [];
    }
    for (const [peer, q] of this.quiet) {
      if (q + dt >= GUEST_TIMEOUT) { this.send(peer, { t: 'bye' }); this.leave(peer); } else this.quiet.set(peer, q + dt);
    }
    const ev = this.started ? this.world.step(dt, new Map([[this.id, input]])) : [];
    if (this.queued.length) { ev.push(...this.queued); this.queued = []; }
    for (const e of ev) if (e.type === 'glowbug') this.bugs++;
    if (ev.length && this.peers.size) this.send(null, { t: 'events', events: ev });
    this.tP += dt; this.tW += dt;
    if (this.peers.size) {
      if (this.tP >= 1 / PLAYER_HZ) { this.tP = 0; const me = this.world.players.get(this.id); if (me) this.send(null, { t: 'player', state: toNet(me, this.world.dogs.get(this.id)) }); }
      if (this.tW >= 1 / WORLD_HZ) { this.tW = 0; this.send(null, { t: 'world', snapshot: this.world.snapshot() }); }
    }
    return ev;
  }

  close() { this.send(null, { t: 'bye' }); this.t.close(); }
}

export type GuestState = 'joining' | 'lobby' | 'playing' | 'paused' | 'refused' | 'ended';

/** A device that joined a room. It simulates only its own Hopper and dog. */
export class GuestSession {
  state: GuestState = 'joining';
  refuseReason?: 'full' | 'version' | 'duplicate';
  world: World | null = null;
  id: string | null = null;
  roster: Roster = [];
  level = 1;
  bugs = 0;
  onRoster: (r: Roster) => void = () => {};
  private silence = 0;
  private joiningT = 0;
  private hostPaused = false;
  private silentPause = false;
  private started = false;
  private tP = 0;
  private queued: WorldEvent[] = [];

  constructor(private t: Transport, self: Self) {
    t.onData = (_from, data) => this.recv(data);
    t.onLeave = () => { if (this.state !== 'refused') this.state = 'ended'; };
    t.send(null, encode({ t: 'hello', name: self.name, appearance: self.appearance, proto: PROTO }));
  }

  private setRoster(r: Roster) {
    this.roster = r;
    const w = this.world;
    if (w) {
      for (const e of r) if (!w.players.has(e.id)) w.addPlayer(e.id);
      for (const id of [...w.players.keys()]) if (!r.some(e => e.id === id)) w.removePlayer(id);
    }
    this.onRoster(r);
  }

  private refresh() {
    if (this.state === 'refused' || this.state === 'ended' || this.state === 'joining') return;
    const paused = this.hostPaused || this.silentPause;
    this.state = paused ? 'paused' : this.started ? 'playing' : 'lobby';
    if (this.world) this.world.paused = paused;
  }

  private recv(data: string) {
    const m = decode(data);
    if (!m) return;
    this.silence = 0;
    if (this.silentPause) { this.silentPause = false; this.refresh(); }
    switch (m.t) {
      case 'refuse': this.state = 'refused'; this.refuseReason = m.reason; break;
      case 'welcome': {
        if (this.world) return;
        this.id = m.yourId; this.level = m.level; this.started = m.started;
        const w = this.world = new World(levelById(m.level), { authority: false });
        w.applySnapshot(m.snapshot);
        this.state = 'lobby';
        this.setRoster(m.roster);
        this.refresh();
        break;
      }
      case 'roster': if (this.world) this.setRoster(m.roster); break;
      case 'player': if (this.world && m.state.id !== this.id) fromNet(this.world, m.state); break;
      case 'world': this.world?.applySnapshot(m.snapshot); break;
      case 'events':
        if (!this.world) return;
        for (const e of m.events) {
          this.world.applyEvent(e, this.id);
          if (e.type === 'glowbug') this.bugs++;
          this.queued.push(e);
        }
        break;
      case 'pause': this.hostPaused = m.on; this.refresh(); break;
      case 'start': this.level = m.level; this.started = true; this.refresh(); break;
      case 'bye': this.state = 'ended'; break;
    }
  }

  tick(dt: number, input: PlayerInput): WorldEvent[] {
    if (this.state === 'refused' || this.state === 'ended') return [];
    if (this.state === 'joining') {
      // connected, but the room never answered properly: almost always the two devices are on different versions
      this.joiningT += dt;
      if (this.joiningT > 12) { this.state = 'refused'; this.refuseReason = 'version'; return []; }
    }
    this.silence += dt;
    if (this.silence >= SILENCE_END) { this.state = 'ended'; return []; }
    if (this.silence >= SILENCE_PAUSE && !this.silentPause && this.world) { this.silentPause = true; this.refresh(); }
    const w = this.world;
    const out = this.queued; this.queued = [];
    if (!w || !this.id || this.state !== 'playing') return out;
    // events from our own step that only we know about (voice lines, our dog reviving us, falling)
    for (const e of w.step(dt, new Map([[this.id, input]]))) out.push(e);
    for (const h of w.pendingHits) this.t.send(null, encode({ t: 'hit', ...h }));
    w.pendingHits.length = 0;
    this.tP += dt;
    if (this.tP >= 1 / PLAYER_HZ) {
      this.tP = 0;
      const me = w.players.get(this.id);
      if (me) this.t.send(null, encode({ t: 'player', state: toNet(me, w.dogs.get(this.id)) }));
    }
    return out;
  }

  close() { try { this.t.send(null, encode({ t: 'bye' })); } catch { /* closed */ } this.t.close(); }
}
