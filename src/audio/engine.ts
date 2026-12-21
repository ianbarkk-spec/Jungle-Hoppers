// One shared AudioContext. iOS only allows sound after a touch, so everything is silent until unlock().
type Ctor = typeof AudioContext;
let muted = false;
export const audio = {
  ctx: null as AudioContext | null,
  master: null as GainNode | null,
  /** call from the first touchend / click */
  unlock(): void {
    if (this.ctx) { if (this.ctx.state !== 'running' && this.ctx.state !== 'closed') void this.ctx.resume().catch(() => {}); return; }
    const C: Ctor | undefined = (globalThis as { AudioContext?: Ctor; webkitAudioContext?: Ctor }).AudioContext ?? (globalThis as { webkitAudioContext?: Ctor }).webkitAudioContext;
    if (!C) return;
    try {
      const ctx = new C();
      const g = ctx.createGain(); g.gain.value = muted ? 0 : 0.9;
      const comp = ctx.createDynamicsCompressor();
      g.connect(comp); comp.connect(ctx.destination);
      this.ctx = ctx; this.master = g;
      if (ctx.state === 'suspended') void ctx.resume();
      for (const f of this.onUnlock) f();
    } catch { /* no audio on this device */ }
  },
  onUnlock: [] as (() => void)[],
  setMuted(m: boolean): void { muted = m; if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.05); },
  get muted() { return muted; },
  suspend(): void { if (this.ctx?.state === 'running') void this.ctx.suspend(); },
  resume(): void { if (this.ctx && this.ctx.state !== 'running' && this.ctx.state !== 'closed') void this.ctx.resume().catch(() => {}); },
};

let noiseBuf: AudioBuffer | null = null;
export function noise(ctx: AudioContext): AudioBuffer {
  if (!noiseBuf || noiseBuf.sampleRate !== ctx.sampleRate) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noiseBuf;
}
