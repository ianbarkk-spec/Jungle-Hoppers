import { audio, noise } from './engine';

export type SfxName = 'hop' | 'land' | 'punch' | 'hit' | 'hurt' | 'glowbug' | 'relic' | 'growl' | 'roar' | 'pop' | 'bark' | 'splash' | 'checkpoint' | 'win' | 'shoot' | 'eshoot' | 'reload';

function tone(type: OscillatorType, f0: number, f1: number, dur: number, vol: number, delay = 0) {
  const ctx = audio.ctx!, t = ctx.currentTime + delay;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(audio.master!); o.start(t); o.stop(t + dur + 0.02);
}
function burst(freq: number, q: number, dur: number, vol: number, delay = 0, type: BiquadFilterType = 'bandpass', sweepTo?: number) {
  const ctx = audio.ctx!, t = ctx.currentTime + delay;
  const s = ctx.createBufferSource(); s.buffer = noise(ctx); s.loop = true;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
  if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(audio.master!); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
}
/** a growl: low saw with a slow wobble, like a big cat's throat */
function growl(f: number, dur: number, vol: number, rise = 1) {
  const ctx = audio.ctx!, t = ctx.currentTime;
  const o = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
  const lfo = ctx.createOscillator(), lg = ctx.createGain();
  o.type = 'sawtooth'; o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * rise, t + dur * 0.4); o.frequency.linearRampToValueAtTime(f * 0.8, t + dur);
  lfo.frequency.value = 27; lg.gain.value = vol * 0.6; lfo.connect(lg); lg.connect(g.gain);
  lp.type = 'lowpass'; lp.frequency.setValueAtTime(500, t); lp.frequency.linearRampToValueAtTime(1400 * rise, t + dur * 0.4); lp.frequency.linearRampToValueAtTime(350, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + dur * 0.15); g.gain.linearRampToValueAtTime(0.0001, t + dur);
  o.connect(lp); lp.connect(g); g.connect(audio.master!);
  o.start(t); lfo.start(t); o.stop(t + dur + 0.05); lfo.stop(t + dur + 0.05);
  burst(700, 0.7, dur, vol * 0.35);
}

const last = new Map<SfxName, number>();
export const sfx = {
  play(name: SfxName): void {
    const ctx = audio.ctx;
    if (!ctx || !audio.master || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    if (now - (last.get(name) ?? -1) < 0.04) return; // don't stack the same sound in one frame
    last.set(name, now);
    switch (name) {
      case 'hop': tone('sine', 260, 520, 0.14, 0.18); break;
      case 'land': tone('sine', 120, 50, 0.12, 0.35); burst(300, 0.8, 0.08, 0.15, 0, 'lowpass'); break;
      case 'punch': burst(900, 0.6, 0.09, 0.25, 0, 'bandpass', 300); break;
      case 'hit': tone('square', 180, 70, 0.1, 0.22); burst(1400, 0.8, 0.07, 0.3); break;
      case 'hurt': tone('sawtooth', 300, 90, 0.28, 0.28); break;
      case 'glowbug': tone('sine', 1150 + Math.random() * 250, 1700, 0.09, 0.12); break;
      case 'relic': [660, 880, 1320].forEach((f, i) => tone('triangle', f, f, 0.22, 0.2, i * 0.09)); break;
      case 'growl': growl(70, 0.9, 0.3); break;
      case 'roar': growl(85, 1.6, 0.55, 1.6); break;
      case 'pop': tone('sine', 500, 120, 0.1, 0.25); burst(2000, 1, 0.05, 0.2); break;
      case 'bark': tone('sawtooth', 420, 210, 0.09, 0.25); tone('sawtooth', 460, 220, 0.1, 0.25, 0.14); break;
      case 'splash': burst(1800, 0.5, 0.35, 0.3, 0, 'bandpass', 500); break;
      case 'checkpoint': [392, 523].forEach((f, i) => tone('triangle', f, f, 0.25, 0.2, i * 0.12)); break;
      case 'shoot': tone('square', 520, 140, 0.07, 0.16); burst(2600, 1.2, 0.05, 0.22, 0, 'bandpass', 900); break;       // a woody pop
      case 'eshoot': tone('square', 300, 90, 0.1, 0.14); burst(1500, 1, 0.07, 0.18, 0, 'bandpass', 600); break;
      case 'reload': tone('triangle', 240, 240, 0.04, 0.14); tone('triangle', 360, 360, 0.05, 0.16, 0.12); break;
      case 'win': [392, 523, 659, 784].forEach((f, i) => tone('triangle', f, f, 0.4, 0.22, i * 0.16)); break;
    }
  },
};
