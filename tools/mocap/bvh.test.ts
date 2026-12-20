import { describe, it, expect } from 'vitest';
import { parseBvh } from './bvh';
import { resample, makeLoop, bakeFrames, qmul, qFromAxis, type Quat } from './bakeLib';

const FIX = `HIERARCHY
ROOT Hips
{
  OFFSET 0 0 0
  CHANNELS 6 Xposition Yposition Zposition Zrotation Yrotation Xrotation
  JOINT Spine
  {
    OFFSET 0 5 0
    CHANNELS 3 Zrotation Yrotation Xrotation
    JOINT Head
    {
      OFFSET 0 4 0
      CHANNELS 3 Zrotation Yrotation Xrotation
      End Site
      {
        OFFSET 0 1 0
      }
    }
  }
}
MOTION
Frames: 2
Frame Time: .0083333
1 16 3 0 0 0 0 0 0 0 0 0
2 17 4 0 90 0 10 20 30 0 0 0
`;

describe('parseBvh', () => {
  const b = parseBvh(FIX);
  it('reads joints and parents', () => {
    expect(b.joints.map(j => j.name)).toEqual(['Hips', 'Spine', 'Head']);
    expect(b.joints.map(j => j.parent)).toEqual([-1, 0, 1]);
    expect(b.joints[1].offset).toEqual([0, 5, 0]);
    expect(b.joints[0].channels.length).toBe(6);
  });
  it('reads motion', () => {
    expect(b.frameTime).toBeCloseTo(0.0083333, 6);
    expect(b.frames.length).toBe(2);
    expect(b.frames[1]).toEqual([2, 17, 4, 0, 90, 0, 10, 20, 30, 0, 0, 0]);
  });
});

describe('bake helpers', () => {
  it('resample 120fps to 20fps keeps duration', () => {
    const frames = Array.from({ length: 121 }, (_, i) => [i]);
    const out = resample(frames, 120, 20);
    expect(out.length).toBe(21);
    expect(out[1][0]).toBe(6);
  });
  it('makeLoop makes first and last frame equal', () => {
    const q = (a: number): Quat => qFromAxis(0, 1, 0, a);
    const clip = { rootY: [0, 0.1, 0.2, 0.3, 0.4, 0.5], quats: [0, 0.1, 0.2, 0.3, 0.4, 0.5].map(a => [...q(a)]) };
    const out = makeLoop(clip, 3);
    const last = out.quats[out.quats.length - 1];
    for (let i = 0; i < 4; i++) expect(Math.abs(last[i] - out.quats[0][i])).toBeLessThan(1e-4);
    expect(Math.abs(out.rootY[out.rootY.length - 1] - out.rootY[0])).toBeLessThan(1e-4);
  });
  it('bakeFrames removes root XZ and makes rootY relative to standing hip height', () => {
    const b = parseBvh(FIX);
    const out = bakeFrames(b, 0, 1, ['Hips'], { Hips: ['Hips'] });
    expect(out.rootY[0]).toBeCloseTo(0, 6);
    expect(out.rootY[1]).toBeCloseTo(1 / 16, 6);
    // heading (yaw at first baked frame) removed: frame 0 hips is identity
    expect(out.quats[0][3]).toBeCloseTo(1, 6);
  });
  it('qmul composes rotations', () => {
    const a = qFromAxis(0, 1, 0, Math.PI / 2);
    const r = qmul(a, a);
    expect(r[1]).toBeCloseTo(1, 6);
  });
});
