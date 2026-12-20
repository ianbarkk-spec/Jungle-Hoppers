import { describe, it, expect } from 'vitest';
import { aabbOverlap, dist, v3 } from './types';

describe('types helpers', () => {
  it('touching boxes do not overlap', () => {
    expect(aabbOverlap({ min: v3(0, 0, 0), max: v3(1, 1, 1) }, { min: v3(1, 0, 0), max: v3(2, 1, 1) })).toBe(false);
  });
  it('nested boxes overlap', () => {
    expect(aabbOverlap({ min: v3(0, 0, 0), max: v3(4, 4, 4) }, { min: v3(1, 1, 1), max: v3(2, 2, 2) })).toBe(true);
  });
  it('dist is euclidean', () => {
    expect(dist(v3(0, 0, 0), v3(3, 4, 0))).toBe(5);
  });
});
