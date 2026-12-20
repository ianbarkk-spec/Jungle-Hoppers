import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { REQUIRED_CLIPS, RIG_BONES, type AnimFile } from './rig';

describe('committed animation file', () => {
  const f: AnimFile = JSON.parse(readFileSync(new URL('../../public/anim/hopper.json', import.meta.url), 'utf8'));
  it('has every clip the game needs', () => {
    for (const c of REQUIRED_CLIPS) expect(Object.keys(f.clips)).toContain(c);
  });
  it('has 4 numbers per rig bone in every frame', () => {
    expect(f.bones).toEqual([...RIG_BONES]);
    for (const c of Object.values(f.clips)) for (const row of c.quats) expect(row.length).toBe(RIG_BONES.length * 4);
  });
});
