const STEP = 1 / 60;
const MAX_STEPS = 5;

/**
 * Fixed-step game loop. However long a frame took (app in the background, a stall),
 * at most 5 simulation steps run and the rest of the backlog is dropped.
 */
export function createLoop(step: (dt: number) => void, render: (alpha: number) => void, _now?: () => number, onError: (e: unknown) => void = (e) => console.error(e)) {
  let running = false, last = -1, acc = 0, raf = 0;
  const hasRaf = typeof requestAnimationFrame === 'function';
  const frame = (t: number) => {
    if (!running) return;
    if (last < 0) last = t;
    acc += Math.max(0, (t - last) / 1000);
    last = t;
    // a crash in one frame must not freeze the game for good: report it and carry on with the next frame
    try {
      let n = 0;
      while (acc >= STEP && n < MAX_STEPS) { acc -= STEP; n++; step(STEP); }
      if (acc >= STEP) acc = 0; // drop the backlog
      render(acc / STEP);
    } catch (e) { acc = 0; onError(e); }
  };
  const tick = (t: number) => { frame(t); if (running && hasRaf) raf = requestAnimationFrame(tick); };
  return {
    start() { if (running) return; running = true; last = -1; acc = 0; if (hasRaf) raf = requestAnimationFrame(tick); },
    stop() { running = false; if (hasRaf) cancelAnimationFrame(raf); },
    frame,
    get running() { return running; },
  };
}
