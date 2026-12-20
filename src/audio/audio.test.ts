// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { audio } from './engine';
import { music } from './music';
import { sfx } from './sfx';
import { voice, VOICE_LINES } from './voice';

describe('audio before the first touch', () => {
  it('has no context yet and nothing throws', () => {
    expect(audio.ctx).toBeNull();
    expect(() => {
      music.start('jungle'); music.setIntensity(0.7); music.start('boss'); music.stop();
      for (const n of ['hop', 'land', 'punch', 'hit', 'hurt', 'glowbug', 'relic', 'growl', 'roar', 'pop', 'bark', 'splash', 'checkpoint', 'win'] as const) sfx.play(n);
      audio.setMuted(true); audio.setMuted(false);
    }).not.toThrow();
  });
  it('unlock without Web Audio support does not throw', () => {
    expect(() => audio.unlock()).not.toThrow();
  });
  it('voice.say shows the subtitle, then clears it', () => {
    vi.useFakeTimers();
    const seen: (string | null)[] = [];
    voice.onSubtitle = t => seen.push(t);
    voice.say('Tigers.');
    expect(seen).toEqual(['Tigers.']);
    vi.advanceTimersByTime(6000);
    expect(seen).toEqual(['Tigers.', null]);
    vi.useRealTimers();
  });
  it('a newer line replaces an older one without clearing it early', () => {
    vi.useFakeTimers();
    const seen: (string | null)[] = [];
    voice.onSubtitle = t => seen.push(t);
    voice.say('Where am I.'); vi.advanceTimersByTime(500); voice.say('Tigers.'); vi.advanceTimersByTime(1500);
    expect(seen).toEqual(['Where am I.', 'Tigers.']);
    vi.advanceTimersByTime(6000);
    expect(seen[seen.length - 1]).toBeNull();
    vi.useRealTimers();
  });
  it('every level 1 line has a recording', () => {
    for (const l of ['Where am I.', 'Stay close, girl.', "Something's watching us.", "That'll do.", 'Tigers.', "It's over."]) expect(VOICE_LINES[l]).toBeTruthy();
  });
});
