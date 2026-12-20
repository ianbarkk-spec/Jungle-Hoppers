import type { AttackKind } from '../core/combat';
import type { Appearance } from '../core/save';
import type { Vec3 } from '../core/types';
import type { WorldEvent, WorldSnapshot } from '../core/world';

export const PROTO = 1;
export const MAX_PLAYERS = 4;
export type RosterEntry = { id: string; name: string; appearance: Appearance };
export type Roster = RosterEntry[];
/** one player's own state, sent by whoever simulates that player */
export type PlayerNet = {
  id: string; x: number; y: number; z: number; yaw: number; mode: string; anim: string; animTime: number;
  hearts: number; weapon: string; grab: boolean; atk: AttackKind | null; atkT: number; vine: number; charge: number; inv: number;
  dx: number; dy: number; dz: number; dyaw: number; dai: string; dmove: boolean;
};
export type Msg =
  | { t: 'hello'; name: string; appearance: Appearance; proto: number }
  | { t: 'welcome'; yourId: string; level: number; snapshot: WorldSnapshot; roster: Roster; started: boolean }
  | { t: 'refuse'; reason: 'full' | 'version' | 'duplicate' }
  | { t: 'roster'; roster: Roster }
  | { t: 'player'; state: PlayerNet }
  | { t: 'world'; snapshot: WorldSnapshot }
  | { t: 'hit'; targetId: string; damage: number; from: Vec3; knockback: Vec3 }
  | { t: 'events'; events: WorldEvent[] }
  | { t: 'pause'; on: boolean } | { t: 'start'; level: number } | { t: 'bye' };

export function encode(m: Msg): string { return JSON.stringify(m); }

const MAX_LEN = 200_000;
type O = Record<string, unknown>;
const obj = (x: unknown): x is O => !!x && typeof x === 'object' && !Array.isArray(x);
const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const str = (x: unknown, max = 64): x is string => typeof x === 'string' && x.length <= max;
const bool = (x: unknown): x is boolean => typeof x === 'boolean';
const vec = (x: unknown): x is Vec3 => obj(x) && num(x.x) && num(x.y) && num(x.z);
const boolArr = (x: unknown) => Array.isArray(x) && x.length < 2000 && x.every(bool);
const MODES = ['ground', 'air', 'climb', 'swing', 'swim', 'slide', 'down'];
const ATK = ['punch1', 'punch2', 'kick', 'heavy', 'stickSwing', 'stickHeavy'];
const KINDS = ['snake', 'spider', 'boar', 'tiger'];
const E_AI = ['idle', 'chase', 'windup', 'strike', 'recover', 'dead'];
const B_AI = ['sleep', 'stalk', 'swipeWindup', 'swipe', 'pounceWindup', 'pounce', 'spinWindup', 'spin', 'roar', 'stunned', 'dead'];
const EVENTS = ['glowbug', 'relic', 'weapon', 'heart', 'hurt', 'down', 'revive', 'enemyHit', 'enemyDead', 'checkpoint', 'bossPhase', 'bossAttack', 'bossDead', 'wipe', 'voice', 'bark', 'fell'];

function appearance(x: unknown): boolean {
  return obj(x) && ['skin', 'hair', 'hairColor', 'coat', 'body'].every(k => num(x[k]) && (x[k] as number) >= 0 && (x[k] as number) < 100);
}
function roster(x: unknown): boolean {
  return Array.isArray(x) && x.length <= MAX_PLAYERS && x.every(r => obj(r) && str(r.id, 16) && str(r.name, 24) && appearance(r.appearance));
}
function playerNet(s: unknown): boolean {
  return obj(s) && str(s.id, 16) && num(s.x) && num(s.y) && num(s.z) && num(s.yaw) && MODES.includes(s.mode as string) &&
    str(s.anim, 16) && num(s.animTime) && num(s.hearts) && s.hearts >= 0 && s.hearts <= 5 && (s.weapon === 'fists' || s.weapon === 'stick') &&
    bool(s.grab) && (s.atk === null || ATK.includes(s.atk as string)) && num(s.atkT) && num(s.vine) && num(s.charge) && num(s.inv) &&
    num(s.dx) && num(s.dy) && num(s.dz) && num(s.dyaw) && str(s.dai, 12) && bool(s.dmove);
}
function snapshot(s: unknown): boolean {
  if (!obj(s) || !num(s.time) || !num(s.checkpoint) || !Array.isArray(s.enemies) || s.enemies.length > 400) return false;
  for (const e of s.enemies) {
    if (!obj(e) || !str(e.id, 12) || !KINDS.includes(e.kind as string) || !vec(e.pos) || !vec(e.home) || !num(e.yaw) || !num(e.hp) ||
      !E_AI.includes(e.ai as string) || !num(e.t) || !(e.targetId === null || str(e.targetId, 16)) || !bool(e.returning) || !num(e.hurtT)) return false;
  }
  const b = s.boss;
  if (!obj(b) || !vec(b.pos) || !vec(b.aim) || !vec(b.from) || !num(b.yaw) || !num(b.hp) || ![1, 2, 3].includes(b.phase as number) ||
    !B_AI.includes(b.ai as string) || !num(b.t) || !num(b.cooldown) || !num(b.dur) || !num(b.roared) || !num(b.hurtT) || !num(b.hitCd) || !num(b.campT) || !(b.targetId === null || str(b.targetId, 16))) return false;
  const c = s.collected;
  return obj(c) && boolArr(c.glowbugs) && boolArr(c.relics) && boolArr(c.hearts) && boolArr(c.weapons);
}
function event(e: unknown): boolean {
  if (!obj(e) || !EVENTS.includes(e.type as string)) return false;
  for (const [k, v] of Object.entries(e)) {
    if (k === 'pos') { if (!vec(v)) return false; } else if (!(num(v) || str(v, 80))) return false;
  }
  return true;
}

/** parse and validate a message from the network; anything malformed is null */
export function decode(s: string): Msg | null {
  if (typeof s !== 'string' || s.length > MAX_LEN) return null;
  let m: unknown;
  try { m = JSON.parse(s); } catch { return null; }
  if (!obj(m)) return null;
  switch (m.t) {
    case 'hello': return str(m.name, 24) && appearance(m.appearance) && num(m.proto) ? m as Msg : null;
    case 'welcome': return str(m.yourId, 16) && num(m.level) && snapshot(m.snapshot) && roster(m.roster) && bool(m.started) ? m as Msg : null;
    case 'refuse': return ['full', 'version', 'duplicate'].includes(m.reason as string) ? m as Msg : null;
    case 'roster': return roster(m.roster) ? m as Msg : null;
    case 'player': return playerNet(m.state) ? m as Msg : null;
    case 'world': return snapshot(m.snapshot) ? m as Msg : null;
    case 'hit': return str(m.targetId, 12) && num(m.damage) && vec(m.from) && vec(m.knockback) ? m as Msg : null;
    case 'events': return Array.isArray(m.events) && m.events.length < 500 && m.events.every(event) ? m as Msg : null;
    case 'pause': return bool(m.on) ? m as Msg : null;
    case 'start': return num(m.level) ? m as Msg : null;
    case 'bye': return m as Msg;
  }
  return null;
}

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export function makeRoomCode(rand: () => number = Math.random): string {
  let s = '';
  for (let i = 0; i < 4; i++) s += LETTERS[Math.min(LETTERS.length - 1, Math.floor(rand() * LETTERS.length))];
  return s;
}
export function normaliseCode(s: string): string { return s.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4); }
