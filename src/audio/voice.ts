// Hopper's spoken lines: baked recordings (tools/voice/bake.sh) with subtitles.
// If a recording cannot play, a low synthesised growl stands in and the subtitle still shows.
import { audio } from './engine';
import { sfx } from './sfx';

export const VOICE_LINES: Record<string, string> = {
  'Where am I.': 'where', 'Stay close, girl.': 'stay', "Something's watching us.": 'watching',
  "That'll do.": 'stick', 'Tigers.': 'tigers', "It's over.": 'over',
};
const buffers = new Map<string, AudioBuffer | null>();
let clearTimer: ReturnType<typeof setTimeout> | null = null;

async function load(file: string): Promise<AudioBuffer | null> {
  if (buffers.has(file)) return buffers.get(file)!;
  buffers.set(file, null);
  try {
    const res = await fetch(`./voice/${file}.mp3`);
    const buf = await audio.ctx!.decodeAudioData(await res.arrayBuffer());
    buffers.set(file, buf);
    return buf;
  } catch { return null; }
}

export const voice = {
  onSubtitle: (_text: string | null) => {},
  /** fetch and decode the lines ahead of time, once sound is allowed */
  preload(): void { if (audio.ctx) for (const f of Object.values(VOICE_LINES)) void load(f); },
  say(line: string): void {
    this.onSubtitle(line);
    if (clearTimer) clearTimeout(clearTimer);
    let dur = 1.2 + line.length * 0.07;
    const ctx = audio.ctx, file = VOICE_LINES[line];
    if (ctx && audio.master && ctx.state === 'running') {
      const buf = file ? buffers.get(file) : null;
      if (buf) {
        const s = ctx.createBufferSource(); s.buffer = buf;
        const g = ctx.createGain(); g.gain.value = 1.5;
        s.connect(g); g.connect(audio.master); s.start();
        dur = Math.max(dur, buf.duration + 0.6);
      } else {
        sfx.play('growl');
        if (file) void load(file);
      }
    }
    clearTimer = setTimeout(() => { clearTimer = null; this.onSubtitle(null); }, dur * 1000);
  },
};
