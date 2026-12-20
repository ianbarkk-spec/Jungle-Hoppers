// temporary viewer harness; replaced by the full game wiring in the UI task
import { World } from './core/world';
import { NO_INPUT, type PlayerInput } from './core/types';
import { level01 } from './levels/level01';
import { createLoop } from './loop';
import { View } from './render/view';

async function boot() {
  const anim = await (await fetch('./anim/hopper.json')).json();
  const canvas = document.getElementById('game') as HTMLCanvasElement;
  const world = new World(level01, { authority: true });
  world.addPlayer('me');
  const view = new View(canvas, level01, anim);
  const keys = new Set<string>();
  addEventListener('keydown', e => keys.add(e.code)); addEventListener('keyup', e => keys.delete(e.code));
  const dbg = { world, view, input: null as PlayerInput | null, camYaw: 0, camPitch: 0.35, freeze: false };
  (window as unknown as { __jh: typeof dbg }).__jh = dbg;
  const loop = createLoop(dt => {
    if (dbg.freeze) return;
    const k: PlayerInput = dbg.input ?? { ...NO_INPUT, camYaw: dbg.camYaw,
      moveX: (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0), moveZ: (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0),
      hop: keys.has('Space'), attack: keys.has('KeyJ'), slide: keys.has('KeyK'), grab: keys.has('KeyL'), dog: keys.has('KeyH') };
    if (keys.has('KeyQ')) dbg.camYaw += dt * 2; if (keys.has('KeyE')) dbg.camYaw -= dt * 2;
    for (const e of world.step(dt, new Map([['me', { ...k, camYaw: dbg.camYaw }]]))) view.onEvent(e);
  }, () => view.sync(world, 'me', dbg.camYaw, dbg.camPitch, 1 / 60));
  loop.start();
  addEventListener('resize', () => view.resize());
}
boot();
