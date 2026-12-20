import { describe, it, expect } from 'vitest';
import { sampleClip } from './animator';

const q = (a: number) => [0, Math.sin(a / 2), 0, Math.cos(a / 2)];
const clip = (loop: boolean) => ({ fps: 10, loop, rootY: [0, 1, 2, 0], quats: [q(0), q(0.2), q(0.4), q(0)] });

describe('sampleClip', () => {
  it('returns the frame at an exact frame time', () => {
    const s = sampleClip(clip(true), 0.1);
    expect(s.rootY).toBeCloseTo(1, 6); expect(s.quats[1]).toBeCloseTo(Math.sin(0.1), 6);
  });
  it('interpolates between frames and stays normalised', () => {
    const s = sampleClip(clip(true), 0.15);
    expect(s.rootY).toBeCloseTo(1.5, 6);
    expect(s.quats[1]).toBeCloseTo(Math.sin(0.15), 4);
    expect(Math.hypot(...s.quats)).toBeCloseTo(1, 6);
  });
  it('a looping clip wraps', () => {
    const s = sampleClip(clip(true), 0.3 + 0.1); // duration is 0.3 s (4 frames, last == first)
    expect(s.rootY).toBeCloseTo(1, 6);
  });
  it('a non-looping clip holds its last frame', () => {
    const c = clip(false); c.rootY[3] = 7;
    expect(sampleClip(c, 99).rootY).toBe(7);
    expect(sampleClip(c, -1).rootY).toBe(0);
  });
});
