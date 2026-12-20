// Original music, generated in code: hand drums, a low drone and a breathy flute,
// in D minor pentatonic. Layers come in as danger rises.
import { audio, noise } from './engine';

type Theme = 'jungle' | 'boss';
const D = 146.83;
const PENTA = [0, 3, 5, 7, 10, 12, 15, 17]; // semitones above D
const hz = (semi: number, oct = 0) => D * Math.pow(2, semi / 12 + oct);
// 16 steps per bar
const KICK = { jungle: [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0], boss: [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0] };
const HAND = { jungle: [0, 0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 1, 1], boss: [0, 1, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 1, 0, 1] };
const SHAKE = [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 1];
// flute phrases: scale index per step, -1 is a rest; two bars each
const PHRASES: number[][] = [
  [4, -1, -1, 3, -1, 2, -1, -1, 3, -1, -1, -1, 1, -1, 0, -1, 2, -1, -1, -1, -1, -1, 1, -1, 0, -1, -1, -1, -1, -1, -1, -1],
  [0, -1, 2, -1, 3, -1, -1, -1, 4, -1, 3, -1, 2, -1, -1, -1, 5, -1, -1, 4, -1, 3, -1, -1, 2, -1, -1, -1, -1, -1, -1, -1],
  [7, -1, -1, 6, -1, 5, -1, 4, -1, -1, 5, -1, -1, -1, -1, -1, 4, -1, 3, -1, 2, -1, 3, -1, 0, -1, -1, -1, -1, -1, -1, -1],
];
const OSTINATO = [12, 10, 7, 5, 12, 10, 7, 3]; // falling figure for the boss

let theme: Theme | null = null;
let intensity = 0, target = 0;
let timer: ReturnType<typeof setInterval> | null = null;
let nextStep = 0, nextTime = 0;
let bus: GainNode | null = null;
let drone: { o: OscillatorNode[]; g: GainNode } | null = null;

function drum(t: number, f: number, dur: number, vol: number) {
  const ctx = audio.ctx!;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.frequency.setValueAtTime(f * 2.2, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.05);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(bus!); o.start(t); o.stop(t + dur + 0.02);
}
function tap(t: number, freq: number, dur: number, vol: number) {
  const ctx = audio.ctx!;
  const s = ctx.createBufferSource(); s.buffer = noise(ctx);
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 3;
  const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(bus!); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
}
function flute(t: number, f: number, dur: number, vol: number) {
  const ctx = audio.ctx!;
  const o = ctx.createOscillator(), g = ctx.createGain(), v = ctx.createOscillator(), vg = ctx.createGain();
  o.type = 'triangle'; o.frequency.setValueAtTime(f * 0.985, t); o.frequency.linearRampToValueAtTime(f, t + 0.08);
  v.frequency.value = 5.2; vg.gain.value = f * 0.012; v.connect(vg); vg.connect(o.frequency);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.07); g.gain.setValueAtTime(vol, t + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(bus!);
  // breath
  const s = ctx.createBufferSource(); s.buffer = noise(ctx);
  const bf = ctx.createBiquadFilter(); bf.type = 'bandpass'; bf.frequency.value = f * 2; bf.Q.value = 6;
  const bg = ctx.createGain(); bg.gain.setValueAtTime(vol * 0.5, t); bg.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(bf); bf.connect(bg); bg.connect(bus!);
  o.start(t); v.start(t); s.start(t, Math.random() * 0.5); o.stop(t + dur + 0.05); v.stop(t + dur + 0.05); s.stop(t + dur + 0.05);
}

function schedule() {
  const ctx = audio.ctx;
  if (!ctx || !theme || !bus || ctx.state !== 'running') return;
  intensity += (target - intensity) * 0.25;
  const bpm = theme === 'boss' ? 120 : 92;
  const stepDur = 60 / bpm / 4;
  if (nextTime < ctx.currentTime) nextTime = ctx.currentTime + 0.05;
  while (nextTime < ctx.currentTime + 0.35) {
    const s = nextStep % 16, bar = Math.floor(nextStep / 16);
    const t = nextTime + (s % 2 ? stepDur * 0.12 : 0); // a little swing
    const I = theme === 'boss' ? Math.max(0.75, intensity) : intensity;
    if (KICK[theme][s] && (I > 0.05 || s === 0)) drum(t, 62, 0.32, 0.5);
    if (I > 0.3 && HAND[theme][s]) drum(t, s % 4 === 2 ? 190 : 150, 0.13, 0.22 * Math.min(1, I + 0.2));
    if (I > 0.45 && SHAKE[s]) tap(t, 5200, 0.04, 0.05 + 0.05 * I);
    if (I > 0.75 && s % 2 === 1) drum(t, 110, 0.1, 0.14);
    if (theme === 'boss') {
      if (s % 2 === 0) flute(t, hz(OSTINATO[(s / 2 + bar * 0) % 8], 0), stepDur * 1.9, 0.07);
      if (s === 0 && bar % 2 === 0) flute(t, hz(PENTA[(bar / 2) % 5], 1), stepDur * 14, 0.06);
    } else {
      const ph = PHRASES[Math.floor(bar / 2) % PHRASES.length];
      const n = ph[(bar % 2) * 16 + s];
      // the flute is always there, quietly; it leans in when things get tense
      if (n >= 0 && (Math.floor(bar / 2) % 2 === 0 || I > 0.6)) flute(t, hz(PENTA[n], 1), stepDur * 3.2, 0.05 + 0.05 * I);
    }
    nextTime += stepDur; nextStep++;
  }
}

function startDrone() {
  const ctx = audio.ctx!;
  const g = ctx.createGain(); g.gain.value = 0.0001; g.gain.linearRampToValueAtTime(0.07, ctx.currentTime + 2);
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 320;
  const o = [hz(0, -1), hz(7, -1) * 1.003, hz(0, -2)].map(f => { const x = ctx.createOscillator(); x.type = 'sawtooth'; x.frequency.value = f; x.connect(lp); x.start(); return x; });
  lp.connect(g); g.connect(bus!);
  drone = { o, g };
}

export const music = {
  start(t: Theme): void {
    theme = t;
    const ctx = audio.ctx;
    if (!ctx || !audio.master) { if (!audio.onUnlock.includes(resume)) audio.onUnlock.push(resume); return; }
    if (!bus) { bus = ctx.createGain(); bus.gain.value = 0.55; bus.connect(audio.master); }
    if (!drone) startDrone();
    if (!timer) { nextStep = 0; nextTime = 0; timer = setInterval(schedule, 100); }
  },
  /** 0 = calm, 1 = full danger */
  setIntensity(x: number): void { target = Math.max(0, Math.min(1, x)); },
  stop(): void {
    theme = null;
    if (timer) { clearInterval(timer); timer = null; }
    if (drone && audio.ctx) { const d = drone; d.g.gain.setTargetAtTime(0.0001, audio.ctx.currentTime, 0.3); setTimeout(() => d.o.forEach(o => { try { o.stop(); } catch { /* stopped */ } }), 1500); }
    drone = null;
  },
  get theme() { return theme; },
};
function resume() { if (theme) music.start(theme); }
