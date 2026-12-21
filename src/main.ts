import './ui/ui.css';
import { audio } from './audio/engine';
import { voice } from './audio/voice';
import { loadSave, writeSave, type SaveData } from './core/save';
import { NO_INPUT, type PlayerInput } from './core/types';
import { World } from './core/world';
import { Game } from './game';
import { TouchControls } from './input/touch';
import { LEVELS, TOTAL_LEVELS, levelById } from './levels/index';
import { level01 } from './levels/level01';
import { showLevels } from './ui/levels';
import { createLoop } from './loop';
import { CODE_TAKEN, PeerTransport } from './net/peerTransport';
import { makeRoomCode } from './net/protocol';
import { GuestSession, HostSession } from './net/session';
import { LoopbackTransport, type Transport } from './net/transport';
import type { AnimFile } from './render/animator';
import { View } from './render/view';
import { showCustomize } from './ui/customize';
import { joinMessage, showJoin, showLobby, type LobbyView } from './ui/lobby';
import { showInstallCard, showMenu, showMessage } from './ui/menu';
import { showPause } from './ui/pause';
import { showResults } from './ui/results';
import { latestOnly } from './ui/attempt';
import { installRotateCard, onViewportChange } from './ui/rotate';
import { showStory } from './ui/story';

const params = new URLSearchParams(location.search);
const DEBUG = params.has('debug');
const LOCAL_NET = params.get('transport') === 'local';
const storage: Pick<Storage, 'getItem' | 'setItem'> = (() => { try { return window.localStorage; } catch { return { getItem: () => null, setItem: () => {} }; } })();
const nullTransport = (): Transport => ({ id: 'solo', send() {}, onData() {}, onJoin() {}, onLeave() {}, close() {} });

async function boot() {
  const ui = document.getElementById('ui')!;
  const canvas = document.getElementById('game') as HTMLCanvasElement;
  let save: SaveData = loadSave(storage);
  let anim: AnimFile;
  try { anim = await (await fetch('./anim/hopper.json')).json(); }
  catch { showMessage(ui, 'Could not load the game', 'Check the internet connection and open the game again.', [{ label: 'Try again', go: () => location.reload() }]); return; }

  const view = new View(canvas, level01, anim);
  const controls = new TouchControls(ui);
  controls.setVisible(false);
  const rotate = installRotateCard(document.body);
  onViewportChange(() => view.resize());

  // sound may only start after a touch
  const unlock = () => { audio.unlock(); voice.preload(); };
  window.addEventListener('touchend', unlock, { passive: true });
  window.addEventListener('click', unlock);

  // a quiet copy of the level behind the menus, with our Hopper standing in the clearing
  let menuWorld = new World(level01, { authority: true });
  menuWorld.addPlayer('me');
  const dressMenu = () => view.setAppearance('me', save.appearance, save.trophies.length);
  dressMenu();

  let game: Game | null = null;
  let session: HostSession | GuestSession | null = null;
  let joining: { s: GuestSession; lobby: LobbyView | null; join: ReturnType<typeof showJoin> | null } | null = null;
  let closeOverlay: (() => void) | null = null;
  let pausedByMenu = false;
  let roomCode = '';
  const joinAttempts = latestOnly();
  let t = 0;
  const keys = new Set<string>();
  let keyYaw = 0;
  if (DEBUG) { addEventListener('keydown', e => keys.add(e.code)); addEventListener('keyup', e => keys.delete(e.code)); }

  const readInput = (dt: number): PlayerInput => {
    const i = controls.read();
    if (!DEBUG) return i;
    if (keys.has('KeyQ')) keyYaw += dt * 2; if (keys.has('KeyE')) keyYaw -= dt * 2;
    const dbg = (window as unknown as { __jh?: { input?: PlayerInput | null } }).__jh?.input;
    if (dbg) return { ...dbg, camYaw: dbg.camYaw + i.camYaw };
    return {
      camYaw: i.camYaw + keyYaw,
      moveX: i.moveX || (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0), moveZ: i.moveZ || (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0),
      hop: i.hop || keys.has('Space'), attack: i.attack || keys.has('KeyJ'), slide: i.slide || keys.has('KeyK'), grab: i.grab || keys.has('KeyL'), dog: i.dog || keys.has('KeyH'), fire: i.fire || keys.has('KeyF'),
    };
  };
  let lastInput: PlayerInput = NO_INPUT;

  const self = () => ({ name: 'Hopper', appearance: save.appearance });
  const persist = (s: SaveData) => { save = s; writeSave(storage, s); };

  function closeSession() {
    try { session?.close(); } catch { /* already closed */ }
    session = null; roomCode = '';
  }

  function toMenu() {
    closeOverlay?.(); closeOverlay = null;
    joinAttempts.cancel();
    game?.quit(); game = null;
    closeSession();
    joining = null; pausedByMenu = false;
    controls.setVisible(false);
    view.loadLevel(level01);
    menuWorld = new World(level01, { authority: true }); menuWorld.addPlayer('me');
    dressMenu();
    closeOverlay = showMenu(ui, {
      solo: () => { closeOverlay?.(); pickLevel((id) => startSolo(id)); },
      host: () => { closeOverlay?.(); pickLevel((id) => void startHost(id)); },
      join: () => { closeOverlay?.(); closeOverlay = null; startJoin(); },
      look: () => {
        closeOverlay?.();
        closeOverlay = showCustomize(ui, save.appearance, (a) => view.setAppearance('me', a, save.trophies.length), (a) => { persist({ ...save, appearance: a }); toMenu(); });
      },
    }, { bugs: save.glowbugs, relics: Object.values(save.relics).flat().filter(Boolean).length, trophies: save.trophies.length, version: __BUILD__ });
  }

  /** the map of lands; `?unlock` in the address opens them all for testing */
  function pickLevel(go: (id: number) => void) {
    closeOverlay = showLevels(ui, {
      levels: LEVELS.map(l => ({ id: l.id, name: l.name, boss: l.boss?.name ?? 'OLD SCAR' })),
      unlocked: params.has('unlock') ? 99 : save.levelsUnlocked, total: TOTAL_LEVELS, beaten: save.trophies,
    }, (id) => { closeOverlay = null; go(id); }, () => { closeOverlay = null; toMenu(); });
  }

  function dress(s: HostSession | GuestSession) {
    for (const r of s.roster) view.setAppearance(r.id, r.appearance, r.id === s.id ? save.trophies.length : 0);
  }

  function startGame(s: HostSession | GuestSession) {
    closeOverlay?.(); closeOverlay = null;
    session = s; joining = null;
    view.loadLevel(s.world!.def);
    dress(s);
    const prev = s.onRoster;
    s.onRoster = (r) => { prev(r); dress(s); };
    game = new Game(s, view, ui, {
      save, persist,
      onPauseTapped: () => openPause(),
      onBlaster: (has) => controls.setFireVisible(has),
      onFinished: (r) => {
        controls.setVisible(false);
        const solo = roomCode === '';
        const nextDef = LEVELS.find(l => l.id === r.level + 1);
        const results = () => closeOverlay = showResults(ui, { ...r, canReplay: solo, next: nextDef ? nextDef.name : null,
          onReplay: () => { closeOverlay = null; game = null; closeSession(); startSolo(r.level); },
          onNext: () => { closeOverlay = null; game = null; closeSession(); startSolo(r.level + 1); },
          onMenu: () => { closeOverlay = null; toMenu(); } });
        closeOverlay = showStory(ui, s.world?.def.story?.outro ?? [], results, 'Next');
      },
      onEnded: () => {
        controls.setVisible(false); game = null; closeSession();
        closeOverlay = showMessage(ui, 'The game ended', 'The room closed, or this device lost touch with it. Your glow-bugs and relics are saved. If the room is still open you can join again with the same code.', [{ label: 'Main Menu', go: () => { closeOverlay = null; toMenu(); } }]);
      },
    });
    controls.resetCamera();
    controls.setFireVisible(false);
    // the story so far, over the opening scene; the controls appear when it is done
    const pages = s.world?.def.story?.intro ?? [];
    if (pages.length) closeOverlay = showStory(ui, pages, () => { closeOverlay = null; if (game) controls.setVisible(true); });
    else controls.setVisible(true);
  }

  function startSolo(level: number) {
    const world = new World(levelById(level), { authority: true });
    const s = new HostSession(nullTransport(), world, self());
    s.start(level);
    roomCode = '';
    startGame(s);
  }

  async function startHost(level: number) {
    closeOverlay = showMessage(ui, 'Making a room…', 'One moment.', []);
    let transport: Transport | null = null, code = '';
    try {
      for (let tries = 0; tries < 6 && !transport; tries++) {
        code = makeRoomCode();
        try { transport = LOCAL_NET ? LoopbackTransport.host(code) : await PeerTransport.host(code); }
        catch (e) { if ((e as Error).message !== CODE_TAKEN) throw e; }
      }
      if (!transport) throw new Error('busy');
    } catch (e) {
      closeOverlay?.();
      closeOverlay = showMessage(ui, 'Could not make a room', /reach the game service/.test((e as Error).message) ? (e as Error).message : 'Something went wrong. Try again in a moment.', [{ label: 'Back', go: () => { closeOverlay = null; toMenu(); } }]);
      return;
    }
    closeOverlay?.(); closeOverlay = null;
    const world = new World(levelById(level), { authority: true });
    const s = new HostSession(transport, world, self());
    s.level = level;
    session = s; roomCode = code;
    const lobby = showLobby(ui, { code, host: true, onStart: () => { lobby.close(); s.start(level); startGame(s); }, onLeave: () => toMenu() });
    lobby.setStatus(`${levelById(level).name}. Waiting for friends… you can also start now.`);
    closeOverlay = () => lobby.close();
    lobby.setRoster(s.roster, s.id);
    s.onRoster = (r) => lobby.setRoster(r, s.id);
  }

  function startJoin() {
    const join = showJoin(ui, async (code) => {
      join.setBusy(true); join.setError(null);
      const stillWanted = joinAttempts.begin();
      try {
        const transport = LOCAL_NET ? await LoopbackTransport.join(code) : await PeerTransport.join(code);
        if (!stillWanted()) { transport.close(); return; }   // they tapped Back (or tried again) while this was connecting
        closeSession();
        const s = new GuestSession(transport, self());
        session = s; roomCode = code;
        joining = { s, lobby: null, join };
      } catch (e) { if (stillWanted()) { join.setBusy(false); join.setError(joinMessage((e as Error).message)); } }
    }, () => toMenu());
    closeOverlay = () => join.close();
  }

  /** while a guest waits: move from "joining" to the lobby, to the game, or to an error */
  function tickJoining(dt: number) {
    const j = joining;
    if (!j) return;
    j.s.tick(dt, NO_INPUT);
    if (j.s.state === 'refused' || j.s.state === 'ended') {
      const msg = j.s.state === 'refused' ? joinMessage(j.s.refuseReason ?? '') : 'The room closed';
      closeSession(); joining = null;
      if (j.lobby) { j.lobby.close(); closeOverlay = showMessage(ui, 'Left the room', msg, [{ label: 'Main Menu', go: () => { closeOverlay = null; toMenu(); } }]); }
      else if (j.join) { j.join.setBusy(false); j.join.setError(msg); }
      return;
    }
    if ((j.s.state === 'lobby' || j.s.state === 'paused') && !j.lobby) {
      j.join?.close(); j.join = null;
      const lobby = j.lobby = showLobby(ui, { code: roomCode, host: false, onLeave: () => toMenu() });
      closeOverlay = () => lobby.close();
      lobby.setRoster(j.s.roster, j.s.id);
      j.s.onRoster = (r) => lobby.setRoster(r, j.s.id);
    }
    if (j.s.state === 'playing') { j.join?.close(); j.lobby?.close(); startGame(j.s); }
  }

  function openPause() {
    if (!game || closeOverlay) return;
    const host = session instanceof HostSession;
    if (host) (session as HostSession).setPaused(true);
    pausedByMenu = true;
    controls.setVisible(false);
    const note = roomCode ? `Room code: ${roomCode}` + (host ? '' : ' — the game keeps going; only the host can pause it.') : undefined;
    closeOverlay = showPause(ui, {
      muted: audio.muted, note,
      onResume: () => { closeOverlay = null; pausedByMenu = false; if (host) (session as HostSession).setPaused(false); controls.setVisible(true); },
      onMute: (m) => audio.setMuted(m),
      onQuit: () => { closeOverlay = null; toMenu(); },
    });
  }

  let lastFrame = performance.now();
  const loop = createLoop((dt) => {
    t += dt;
    if (rotate.portrait()) {
      // the "turn your phone" card is up. A host (or solo player) simply waits; a guest keeps talking to the room,
      // standing still, so the host does not think they have gone
      controls.releaseAll();
      if (session instanceof GuestSession) { if (game) game.step(dt, { ...NO_INPUT, camYaw: lastInput.camYaw }); else tickJoining(dt); }
      return;
    }
    tickJoining(dt);
    if (game) { lastInput = readInput(dt); game.step(dt, lastInput); }
  }, () => {
    const now = performance.now();
    const fdt = Math.min(0.05, Math.max(0.001, (now - lastFrame) / 1000)); lastFrame = now;
    view.closeUp = !game;
    if (game) view.sync(game.world, game.localId, lastInput.camYaw, controls.camPitch, fdt);
    else view.sync(menuWorld, 'me', Math.PI - 0.55 + Math.sin(t * 0.25) * 0.25, 0.1, fdt);
  });

  // when the app goes to the background, stop; a frame gap must never fast-forward the game
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      loop.stop(); audio.suspend(); controls.releaseAll();
      if (game && session instanceof HostSession && !pausedByMenu) openPause();
    } else { lastFrame = performance.now(); audio.resume(); loop.start(); }
  });

  // closing the page: tell the room straight away rather than leaving a ghost behind
  window.addEventListener('pagehide', (e) => { if (!(e as PageTransitionEvent).persisted) { game?.quit(); closeSession(); } });

  if (DEBUG) {
    (window as unknown as { __jh: unknown }).__jh = {
      get world() { return game?.world ?? menuWorld; }, get game() { return game; }, get session() { return session; }, view, input: null,
      get save() { return save; }, loop,
    };
  }

  loop.start();
  const standalone = (navigator as { standalone?: boolean }).standalone === true || matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches;
  let seen = false; try { seen = storage.getItem('jungle-hoppers-install-seen') === '1'; } catch { /* ignore */ }
  if (!standalone && !seen && !DEBUG) showInstallCard(ui, () => { try { storage.setItem('jungle-hoppers-install-seen', '1'); } catch { /* ignore */ } toMenu(); });
  else toMenu();
}
void boot();

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => { /* the game still works without it */ }); });
}
