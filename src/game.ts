// One play-through of a level, on this device. Works the same alone, as host, or as a guest.
import { music } from './audio/music';
import { sfx } from './audio/sfx';
import { voice } from './audio/voice';
import { MAX_HEARTS } from './core/health';
import type { PlayerMode } from './core/player';
import { applyLevelResult, type SaveData } from './core/save';
import { ENEMIES } from './core/enemy';
import { aimAt, BLASTER } from './core/shots';
import { dist, distXZ, pointInAABB, type PlayerInput } from './core/types';
import type { World, WorldEvent } from './core/world';
import { GuestSession, HostSession } from './net/session';
import type { View } from './render/view';
import { Hud } from './ui/hud';

export type GameHooks = {
  save: SaveData;
  persist(save: SaveData): void;
  onPauseTapped(): void;
  onFinished(result: { bugs: number; relics: boolean[]; newMove: boolean; boss: string; level: number }): void;
  onEnded(reason: 'host-left' | 'refused'): void;
  /** called when Hopper gets (or already has) a blaster, so the FIRE button can appear */
  onBlaster(has: boolean): void;
};

export class Game {
  readonly hud: Hud;
  readonly world: World;
  readonly localId: string;
  readonly isHost: boolean;
  private banked = 0;
  private hadMove: boolean;
  private rewardId: string;
  private prevMode: PlayerMode = 'air';
  private prevAttack = false;
  private hint = 0;
  private growlT = 0;
  private finishT = -1;
  private done = false;
  private rosterSize = 1;
  private hadBlaster = false;
  private wasReloading = false;

  constructor(private session: HostSession | GuestSession, private view: View, uiRoot: HTMLElement, private hooks: GameHooks) {
    this.isHost = session instanceof HostSession;
    this.world = session.world!;
    this.localId = session.id!;
    this.rewardId = this.world.def.boss?.rewardId ?? 'longLeap';
    this.hadMove = hooks.save.trophies.includes(this.world.def.id);
    this.hud = new Hud(uiRoot, () => hooks.onPauseTapped());
    this.hud.setBossName(this.world.def.boss?.name ?? 'OLD SCAR');
    voice.onSubtitle = (t) => this.hud.subtitle(t);
    music.start('jungle');
    this.rosterSize = session.roster.length;
    const self = this;
    const prev = session.onRoster;
    session.onRoster = (r) => {
      prev(r);
      if (r.length > self.rosterSize) self.hud.toast('A friend joined');
      else if (r.length < self.rosterSize) self.hud.toast('A friend left');
      self.rosterSize = r.length;
    };
  }

  get bugs(): number { return this.session.bugs; }

  /** write progress to the save; safe to call often */
  bank(bossBeaten: boolean): void {
    const delta = this.session.bugs - this.banked;
    this.banked = this.session.bugs;
    this.hooks.save = applyLevelResult(this.hooks.save, { level: this.world.def.id, glowbugs: delta, relics: this.world.collected.relics, bossBeaten, move: this.rewardId });
    this.hooks.persist(this.hooks.save);
  }

  step(dt: number, input: PlayerInput): void {
    if (this.done) return;
    const s = this.session;
    const events = s.tick(dt, input);
    if (s instanceof GuestSession) {
      if (s.state === 'ended') { this.finish(); this.hooks.onEnded('host-left'); return; }
      this.hud.setPrompt(s.state === 'paused' ? 'Waiting for the host…' : null);
    }
    const me = this.world.players.get(this.localId);
    for (const e of events) this.onEvent(e);
    if (!me) return;

    // sounds for what our own Hopper does
    if (this.prevMode !== me.mode) {
      if (me.mode === 'air' && this.prevMode === 'ground' && me.vel.y > 2) sfx.play('hop');
      if (me.mode === 'ground' && this.prevMode === 'air') sfx.play('land');
      if (me.mode === 'swim') sfx.play('splash');
      this.prevMode = me.mode;
    }
    if (!!me.attack && !this.prevAttack) sfx.play('punch');
    this.prevAttack = !!me.attack;

    // blaster read-out
    if (me.hasBlaster !== this.hadBlaster) { this.hadBlaster = me.hasBlaster; this.hooks.onBlaster(me.hasBlaster); }
    if (me.hasBlaster) {
      const targets = this.world.enemies.filter(e => e.ai !== 'dead').map(e => ({ id: e.id, pos: e.pos, radius: ENEMIES[e.kind].radius }));
      if (this.world.boss.ai !== 'dead' && this.world.boss.ai !== 'sleep') targets.push({ id: 'boss', pos: this.world.boss.pos, radius: 1.6 });
      const lock = aimAt({ x: me.pos.x, y: me.pos.y + BLASTER.muzzleY, z: me.pos.z }, input.camYaw, targets).lockId !== null;
      this.hud.setBlaster({ ammo: me.ammo, max: BLASTER.mag, reloading: me.reloadT > 0, locked: lock });
      if (me.reloadT > 0 && !this.wasReloading) sfx.play('reload');
      this.wasReloading = me.reloadT > 0;
    } else this.hud.setBlaster(null);

    // HUD
    this.hud.setHearts(me.hearts);
    this.hud.setBugs(this.session.bugs);
    this.hud.setRelics(this.world.collected.relics);
    const mates = [...this.world.players.values()].filter(p => p.id !== this.localId);
    this.hud.setTeam(mates.map(p => ({ name: 'Hopper ' + (this.session.roster.findIndex(r => r.id === p.id) + 1), hearts: p.hearts, down: p.mode === 'down' })));
    const b = this.world.boss;
    this.hud.setBoss(b.ai === 'sleep' || b.ai === 'dead' ? null : b.hp / b.maxHp);
    if (!(s instanceof GuestSession && s.state === 'paused')) {
      if (me.mode === 'down') this.hud.setPrompt(mates.length ? 'You are down! A friend or your dog can help you up.' : 'You are down! If no animal is near, your dog will help you up.');
      else if (mates.some(p => p.mode === 'down' && dist(p.pos, me.pos) < 3)) this.hud.setPrompt('Stand close and hold GRAB to help your friend up');
      else this.hud.setPrompt(null);
    }
    const hints = this.world.def.hints;
    while (this.hint < hints.length && me.pos.z < hints[this.hint].z) { this.hud.toast(hints[this.hint].text, 4500); this.hint++; }

    // music follows the danger
    let near = 0;
    for (const e of this.world.enemies) if (e.ai !== 'dead' && e.ai !== 'idle' && distXZ(e.pos, me.pos) < 12) near++;
    const inDark = this.world.def.darkZones.some(z => pointInAABB({ x: me.pos.x, y: me.pos.y + 0.9, z: me.pos.z }, z));
    const bossOn = b.ai !== 'sleep' && b.ai !== 'dead';
    if (bossOn && music.theme !== 'boss') music.start('boss');
    if (!bossOn && music.theme === 'boss') music.start('jungle');
    music.setIntensity(bossOn ? 1 : Math.min(1, near * 0.4 + (inDark ? 0.3 : 0) + (me.hearts <= 2 ? 0.2 : 0)));
    this.growlT -= dt;
    if (near > 0 && this.growlT <= 0) { sfx.play('growl'); this.growlT = 5 + Math.random() * 4; }

    if (this.finishT >= 0) {
      this.finishT -= dt;
      if (this.finishT <= 0) {
        this.finishT = -1;
        const newMove = !this.hadMove;
        this.bank(true);
        this.finish();
        this.hooks.onFinished({ bugs: this.session.bugs, relics: [...this.world.collected.relics], newMove, boss: this.world.def.boss?.name ?? 'OLD SCAR', level: this.world.def.id });
      }
    }
  }

  private onEvent(e: WorldEvent) {
    this.view.onEvent(e);
    const mine = 'playerId' in e && e.playerId === this.localId;
    switch (e.type) {
      case 'glowbug': sfx.play('glowbug'); break;
      case 'relic': sfx.play('relic'); this.hud.toast('You found a relic!'); break;
      case 'heart': sfx.play('relic'); break;
      case 'weapon':
        sfx.play('checkpoint');
        if (e.weapon === 'blaster') { this.hud.toast('A wooden blaster! Hold FIRE to shoot. It aims at whatever is ahead of you.', 5000); voice.say('Now it is a fair fight.'); }
        else { this.hud.toast('A stick! Tap HIT to swing it, hold for a big swing.', 4000); voice.say("That'll do."); }
        break;
      case 'shot': sfx.play(e.team === 'enemy' ? 'eshoot' : 'shoot'); break;
      case 'hurt': if (mine) sfx.play('hurt'); break;
      case 'fell': if (mine) sfx.play('hurt'); break;
      case 'down': if (mine) sfx.play('hurt'); break;
      case 'revive': sfx.play('checkpoint'); break;
      case 'enemyHit': sfx.play('hit'); break;
      case 'enemyDead': sfx.play('pop'); break;
      case 'checkpoint': sfx.play('checkpoint'); this.hud.toast('Checkpoint'); this.bank(false); break;
      case 'bark': sfx.play('bark'); break;
      case 'voice': voice.say(e.line); break;
      case 'wipe': this.hud.toast('Back to the checkpoint'); break;
      case 'wave': sfx.play('growl'); this.hud.toast(e.wave === 0 ? 'A tiger trap! Beat them all to open the way.' : 'More are coming!', 3200); break;
      case 'gate': sfx.play('win'); this.hud.toast('The way is open!  +1 heart', 3000); break;
      case 'bossAttack':
        if (e.kind === 'roar' || e.kind === 'wake') sfx.play('roar'); else if (e.kind === 'swipe' || e.kind === 'spin') sfx.play('growl'); else sfx.play('land');
        if (e.kind === 'stun') this.hud.toast('He hit the rock! Get him!');
        if (e.kind === 'wake') this.hud.toast(this.world.def.boss?.name ?? 'OLD SCAR', 2500);
        break;
      case 'bossPhase': this.hud.toast(e.phase === 2 ? 'He is angry now!' : 'He is furious!'); break;
      case 'bossDead': sfx.play('win'); voice.say("It's over."); music.setIntensity(0); this.finishT = 3.2; break;
    }
  }

  /** stop this game's sound and HUD; the caller closes the session */
  finish(): void {
    if (this.done) return;
    this.done = true;
    music.stop();
    voice.onSubtitle = () => {};
    this.hud.dispose();
  }

  /** leave part-way: keep what was collected */
  quit(): void { if (!this.done) { this.bank(false); this.finish(); } }

  fullHearts(): boolean { return (this.world.players.get(this.localId)?.hearts ?? 0) === MAX_HEARTS; }
}
