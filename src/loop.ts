const STEP = 1 / 60;
const MAX_STEPS = 5;

/**
 * Fixed-step game loop. However long a frame took (app in the background, a stall),
 * at most 5 simulation steps run and the rest of the backlog is dropped.
 */
export function createLoop(step: (dt: number) => void, render: (alpha: number) => void, now: () => number = () => performance.now()) {
  let running = false, last = -1, acc = 0, raf = 0;
  const hasRaf = typeof requestAnimationFrame === 'function';
  const frame = (t: number) => {
    if (!running) return;
    if (last < 0) last = t;
    acc += Math.max(0, (t - last) / 1000);
    last = t;
    let n = 0;
    while (acc >= STEP && n < MAX_STEPS) { step(STEP); acc -= STEP; n++; }
    if (acc >= STEP) acc = 0; // drop the backlog
    render(acc / STEP);
  };
  const tick = (t: number) => { frame(t); if (running && hasRaf) raf = requestAnimationFrame(tick); };
  return {
    start() { if (running) return; running = true; last = -1; acc = 0; if (hasRaf) raf = requestAnimationFrame(tick); void now; },
    stop() { running = false; if (hasRaf) cancelAnimationFrame(raf); },
    frame,
    get running() { return running; },
  };
}
