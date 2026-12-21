import { describe, it, expect } from 'vitest';
import { encode, decode, makeRoomCode, type Msg } from './protocol';
import { pairTransports } from './transport';
import { HostSession, GuestSession } from './session';
import { World } from '../core/world';
import { level01 } from '../levels/level01';
import { defaultSave } from '../core/save';
import { NO_INPUT, v3 } from '../core/types';

const me = (name: string) => ({ name, appearance: defaultSave().appearance });
const DT = 1 / 60;

describe('protocol', () => {
  const w = new World(level01, { authority: true });
  const samples: Msg[] = [
    { t: 'hello', name: 'a', appearance: defaultSave().appearance, proto: 2 },
    { t: 'welcome', yourId: 'p1', level: 1, snapshot: w.snapshot(), roster: [{ id: 'host', name: 'h', appearance: defaultSave().appearance }], started: true },
    { t: 'refuse', reason: 'full' },
    { t: 'roster', roster: [] },
    { t: 'player', state: { id: 'p1', x: 1, y: 2, z: 3, yaw: 0.5, mode: 'ground', anim: 'run', animTime: 0.2, hearts: 5, weapon: 'fists', grab: false, atk: null, atkT: 0, vine: -1, charge: 0, inv: 0, dx: 0, dy: 0, dz: 0, dyaw: 0, dai: 'follow', dmove: true, bl: false, aim: false, sh: 0 } },
    { t: 'world', snapshot: w.snapshot() },
    { t: 'hit', targetId: 'e1', damage: 2, from: v3(0, 0, 0), knockback: v3(1, 0, 0) },
    { t: 'events', events: [{ type: 'glowbug', index: 3 }] },
    { t: 'pause', on: true }, { t: 'start', level: 1 }, { t: 'bye' },
  ];
  it('every message round-trips', () => { for (const m of samples) expect(decode(encode(m))).toEqual(m); });
  it('rejects malformed messages', () => {
    expect(decode('not json')).toBeNull();
    expect(decode('{"t":"dance"}')).toBeNull();
    expect(decode('{"t":"hit","targetId":"e1","damage":"lots","from":{"x":0,"y":0,"z":0},"knockback":{"x":0,"y":0,"z":0}}')).toBeNull();
    expect(decode('{"t":"hit","targetId":"e1","damage":1e999,"from":{"x":0,"y":0,"z":0},"knockback":{"x":0,"y":0,"z":0}}')).toBeNull();
    expect(decode('{"t":"hello","name":"x","proto":1}')).toBeNull();
    expect(decode('{"t":"player","state":{"id":"p1","x":"NaN"}}')).toBeNull();
    expect(decode('null')).toBeNull(); expect(decode('[]')).toBeNull();
    expect(decode('x'.repeat(300000))).toBeNull();
  });
  it('room codes are 4 letters without I or O', () => {
    for (let i = 0; i < 200; i++) expect(makeRoomCode()).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ]{4}$/);
  });
});

function setup(nGuests: number) {
  const world = new World(level01, { authority: true });
  const net = pairTransports();
  const host = new HostSession(net.host, world, me('host'));
  host.start(1);
  const guests = Array.from({ length: nGuests }, (_, i) => new GuestSession(net.join('g' + i), me('guest' + i)));
  const tick = (seconds: number, guestInput = NO_INPUT) => {
    for (let k = 0; k < Math.round(seconds * 60); k++) {
      host.tick(DT, NO_INPUT);
      for (const g of guests) g.tick(DT, guestInput);
    }
  };
  return { world, net, host, guests, tick };
}

describe('sessions', () => {
  it('a guest is welcomed with the world, and the rosters match', () => {
    const s = setup(1); s.tick(0.5);
    const g = s.guests[0];
    expect(g.state).toBe('playing');
    expect(g.world!.enemies.length).toBe(s.world.enemies.length);
    expect(g.roster.map(r => r.id).sort()).toEqual(s.host.roster.map(r => r.id).sort());
    expect(s.world.players.size).toBe(2);
    expect(g.world!.players.size).toBe(2);
  });
  it('a 5th player is refused and the room stays at 4', () => {
    const s = setup(4); s.tick(0.5);
    expect(s.guests.slice(0, 3).every(g => g.state === 'playing')).toBe(true);
    expect(s.guests[3].state).toBe('refused'); expect(s.guests[3].refuseReason).toBe('full');
    expect(s.host.roster.length).toBe(4); expect(s.world.players.size).toBe(4);
  });
  it('a second hello from the same peer is refused as a duplicate', () => {
    const s = setup(1); s.tick(0.3);
    const seen: string[] = [];
    const t = s.net.rawGuest('g0'); const old = t.onData; t.onData = (f, d) => { seen.push(d); old(f, d); };
    t.send(null, encode({ t: 'hello', name: 'again', appearance: defaultSave().appearance, proto: 2 }));
    s.tick(0.1);
    expect(seen.some(d => d.includes('"duplicate"'))).toBe(true);
    expect(s.host.roster.length).toBe(2);
  });
  it('a different protocol version is refused', () => {
    const world = new World(level01, { authority: true }); const net = pairTransports();
    const host = new HostSession(net.host, world, me('h')); host.start(1);
    const t = net.join('old'); let got = '';
    t.onData = (_f, d) => { got += d; };
    t.send(null, JSON.stringify({ t: 'hello', name: 'x', appearance: defaultSave().appearance, proto: 99 }));
    host.tick(DT, NO_INPUT);
    expect(got).toContain('"version"'); expect(world.players.size).toBe(1);
  });
  it("a guest's hit damages the host's enemy and comes back in the next world update", () => {
    const s = setup(1); s.tick(0.3);
    const id = s.world.enemies[0].id;
    s.guests[0].world!.pendingHits.push({ targetId: id, damage: 1, from: v3(0, 0, 0), knockback: v3(0, 0, 0) });
    s.tick(0.3);
    expect(s.world.enemies[0].hp).toBe(1);
    expect(s.guests[0].world!.enemies.find(e => e.id === id)!.hp).toBe(1);
  });
  it('the host caps the damage a guest can claim', () => {
    const s = setup(1); s.tick(0.3);
    s.guests[0].world!.pendingHits.push({ targetId: 'boss', damage: 5000, from: v3(0, 0, 0), knockback: v3(0, 0, 0) });
    s.tick(0.3);
    expect(s.world.boss.hp).toBeGreaterThan(40);
  });
  it('the host sees the guest move', () => {
    const s = setup(1); s.tick(0.3);
    const gid = s.guests[0].id!;
    const z0 = s.world.players.get(gid)!.pos.z;
    s.tick(1, { ...NO_INPUT, moveZ: 1 });
    expect(s.world.players.get(gid)!.pos.z).toBeLessThan(z0 - 3);
  });
  it('a glow-bug collected by a guest is collected for everyone', () => {
    const s = setup(1); s.tick(0.3);
    const gw = s.guests[0].world!; const gp = gw.players.get(s.guests[0].id!)!;
    const bug = level01.glowbugs[10];
    gp.pos = v3(bug.x, bug.y - 0.9, bug.z); gp.vel = v3(0, 0, 0);
    s.tick(0.4);
    expect(s.world.collected.glowbugs[10]).toBe(true);
    expect(gw.collected.glowbugs[10]).toBe(true);
    expect(s.guests[0].bugs).toBeGreaterThanOrEqual(1);
    expect(s.host.bugs).toBeGreaterThanOrEqual(1);
  });
  it('a guest leaving removes their player and dog', () => {
    const s = setup(2); s.tick(0.3);
    const gid = s.guests[0].id!;
    s.net.drop('g0'); s.tick(0.1);
    expect(s.world.players.has(gid)).toBe(false); expect(s.world.dogs.has(gid)).toBe(false);
    expect(s.guests[1].roster.some(r => r.id === gid)).toBe(false);
    expect(s.host.roster.length).toBe(2);
  });
  it('a guest who rejoins mid-level gets the current collected flags', () => {
    const s = setup(1); s.tick(0.3);
    s.world.collected.glowbugs[5] = true; s.world.checkpoint = 2;
    s.net.drop('g0');
    const g2 = new GuestSession(s.net.join('g0b'), me('back')); s.guests[0] = g2;
    s.tick(0.5);
    expect(g2.state).toBe('playing');
    expect(g2.world!.collected.glowbugs[5]).toBe(true); expect(g2.world!.checkpoint).toBe(2);
    const p = g2.world!.players.get(g2.id!)!;
    expect(Math.abs(p.pos.z - level01.checkpoints[2].z)).toBeLessThan(4);
  });
  it('silence from the host pauses after 3 s, resumes on a message, ends after 60 s', () => {
    const s = setup(1); s.tick(0.3);
    const g = s.guests[0];
    for (let k = 0; k < 60 * 3.5; k++) g.tick(DT, NO_INPUT);
    expect(g.state).toBe('paused');
    s.tick(0.2); expect(g.state).toBe('playing');
    for (let k = 0; k < 60 * 61; k++) g.tick(DT, NO_INPUT);
    expect(g.state).toBe('ended');
  });
  it('the host pausing pauses the guest', () => {
    const s = setup(1); s.tick(0.3);
    s.host.setPaused(true); s.tick(0.2);
    expect(s.guests[0].state).toBe('paused'); expect(s.guests[0].world!.paused).toBe(true);
    s.host.setPaused(false); s.tick(0.2);
    expect(s.guests[0].state).toBe('playing');
  });
  it('a guest that goes silent for 10 s is dropped, and told so if it comes back', () => {
    const s = setup(2); s.tick(0.3);
    const quiet = s.guests[0], gid = quiet.id!;
    for (let k = 0; k < 60 * 9; k++) { s.host.tick(DT, NO_INPUT); s.guests[1].tick(DT, NO_INPUT); }
    expect(s.world.players.has(gid)).toBe(true);
    for (let k = 0; k < 60 * 2; k++) { s.host.tick(DT, NO_INPUT); s.guests[1].tick(DT, NO_INPUT); }
    expect(s.world.players.has(gid)).toBe(false);
    expect(s.guests[1].state).toBe('playing'); expect(s.host.roster.length).toBe(2);
    s.tick(0.3); // the quiet one wakes up and talks again
    expect(quiet.state).toBe('ended');
  });
  it('a paused host does not drop anyone', () => {
    const s = setup(1); s.tick(0.3);
    s.host.setPaused(true);
    for (let k = 0; k < 60 * 15; k++) s.host.tick(DT, NO_INPUT);
    expect(s.world.players.size).toBe(2);
  });
  it('garbage from a peer is ignored', () => {
    const s = setup(1); s.tick(0.3);
    const t = s.net.rawGuest('g0');
    expect(() => { t.send(null, '{{{'); t.send(null, '{"t":"hit"}'); t.send(null, '{"t":"world","snapshot":{}}'); s.tick(0.1); }).not.toThrow();
    expect(s.world.players.size).toBe(2);
  });
  it('a guest waits in the lobby until the host starts', () => {
    const world = new World(level01, { authority: true }); const net = pairTransports();
    const host = new HostSession(net.host, world, me('h'));
    const g = new GuestSession(net.join('g'), me('g'));
    for (let k = 0; k < 20; k++) { host.tick(DT, NO_INPUT); g.tick(DT, NO_INPUT); }
    expect(g.state).toBe('lobby'); expect(g.roster.length).toBe(2);
    host.start(1);
    for (let k = 0; k < 20; k++) { host.tick(DT, NO_INPUT); g.tick(DT, NO_INPUT); }
    expect(g.state).toBe('playing');
  });
});

describe('events from the network are checked field by field', () => {
  const bad = (events: unknown[]) => decode(JSON.stringify({ t: 'events', events }));
  it('rejects events with missing or out-of-range fields', () => {
    expect(bad([{ type: 'glowbug' }])).toBeNull();
    expect(bad([{ type: 'glowbug', index: -1 }])).toBeNull();
    expect(bad([{ type: 'glowbug', index: 1.5 }])).toBeNull();
    expect(bad([{ type: 'glowbug', index: 99999 }])).toBeNull();
    expect(bad([{ type: 'enemyDead', id: 'e1', kind: 'snake' }])).toBeNull();
    expect(bad([{ type: 'enemyDead', id: 'e1', kind: 'dragon', pos: { x: 0, y: 0, z: 0 } }])).toBeNull();
    expect(bad([{ type: 'hurt', playerId: 'p1' }])).toBeNull();
    expect(bad([{ type: 'bossAttack', kind: 'laser', pos: { x: 0, y: 0, z: 0 } }])).toBeNull();
    expect(bad([{ type: 'voice' }])).toBeNull();
  });
  it('accepts well-formed ones', () => {
    expect(bad([{ type: 'glowbug', index: 3 }, { type: 'enemyDead', id: 'e1', kind: 'snake', pos: { x: 0, y: 0, z: 0 } }, { type: 'hurt', playerId: 'p1', amount: 1 }, { type: 'wipe' }, { type: 'bossAttack', kind: 'spin', pos: { x: 1, y: 0, z: 2 } }])).not.toBeNull();
  });
  it('rejects appearance values that are not whole numbers', () => {
    expect(decode(JSON.stringify({ t: 'hello', name: 'x', proto: 1, appearance: { skin: 0.5, hair: 0, hairColor: 0, coat: 0, body: 0 } }))).toBeNull();
  });
});

describe('two devices on different versions of the game', () => {
  it('are told so, instead of hanging', async () => {
    const { PROTO } = await import('./protocol');
    expect(PROTO).toBeGreaterThanOrEqual(2);           // bumped whenever messages change shape
    const world = new World(level01, { authority: true }); const net = pairTransports();
    const host = new HostSession(net.host, world, me('h')); host.start(1);
    const t = net.join('old'); let got = '';
    t.onData = (_f, d) => { got += d; };
    t.send(null, JSON.stringify({ t: 'hello', name: 'x', appearance: defaultSave().appearance, proto: 1 }));
    host.tick(DT, NO_INPUT);
    expect(got).toContain('"version"');
  });
  it('a guest that never hears back gives up after 12 s with a reason', () => {
    const net = pairTransports();
    net.host.onData = () => {};                          // a host that never answers
    const g = new GuestSession(net.join('g'), me('g'));
    for (let k = 0; k < 60 * 11; k++) g.tick(DT, NO_INPUT);
    expect(g.state).toBe('joining');
    for (let k = 0; k < 60 * 2; k++) g.tick(DT, NO_INPUT);
    expect(g.state).toBe('refused'); expect(g.refuseReason).toBe('version');
  });
});
