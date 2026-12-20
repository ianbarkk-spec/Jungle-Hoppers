import { describe, it, expect } from 'vitest';
import { moveAndCollide, groundY } from './collision';
import { v3, type AABB } from './types';

const floor: AABB = { min: v3(-10, -0.2, -10), max: v3(10, 0, 10) };
const wall: AABB = { min: v3(2, 0, -10), max: v3(3, 5, 10) };
const half = v3(0.35, 0.9, 0.35);

describe('moveAndCollide', () => {
  it('lands on a floor and reports onGround', () => {
    const r = moveAndCollide(v3(0, 1.5, 0), half, v3(0, -1, 0), [floor]);
    expect(r.pos.y).toBeCloseTo(0.9, 5);
    expect(r.onGround).toBe(true);
  });
  it('stops at a wall and slides along it', () => {
    const r = moveAndCollide(v3(1, 0.9, 0), half, v3(2, 0, 1), [floor, wall]);
    expect(r.pos.x).toBeCloseTo(2 - 0.35, 5);
    expect(r.pos.z).toBeCloseTo(1, 5);
    expect(r.hitWall).toBe(true);
  });
  it('does not tunnel through a thin floor with a large downward delta', () => {
    const r = moveAndCollide(v3(0, 2, 0), half, v3(0, -3, 0), [floor]);
    expect(r.pos.y).toBeCloseTo(0.9, 5);
  });
  it('reports a ceiling hit', () => {
    const ceil: AABB = { min: v3(-5, 2.5, -5), max: v3(5, 3, 5) };
    const r = moveAndCollide(v3(0, 0.9, 0), half, v3(0, 2, 0), [floor, ceil]);
    expect(r.hitCeiling).toBe(true);
    expect(r.pos.y).toBeCloseTo(2.5 - 0.9, 5);
  });
  it('steps up a small ledge when a step height is given', () => {
    const ledge: AABB = { min: v3(1, 0, -5), max: v3(5, 0.3, 5) };
    const r = moveAndCollide(v3(0, 0.9, 0), half, v3(1.5, 0, 0), [floor, ledge], 0.4);
    expect(r.pos.x).toBeCloseTo(1.5, 5);
    expect(r.pos.y).toBeCloseTo(1.2, 5);
  });
});

describe('groundY', () => {
  it('finds the highest surface under a point', () => {
    const box: AABB = { min: v3(-1, 0, -1), max: v3(1, 2, 1) };
    expect(groundY(v3(0, 5, 0), [floor, box])).toBe(2);
    expect(groundY(v3(5, 5, 0), [floor, box])).toBe(0);
    expect(groundY(v3(50, 5, 0), [floor, box])).toBe(-Infinity);
  });
});
