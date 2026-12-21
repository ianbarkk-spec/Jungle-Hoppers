import { describe, it, expect } from 'vitest';
import { createLoop } from './loop';

describe('createLoop', () => {
  it('a 16.7 ms frame runs one step', () => {
    let steps = 0; const l = createLoop(() => steps++, () => {}, () => 0);
    l.start(); l.frame(0); l.frame(1000 / 60 + 0.01);
    expect(steps).toBe(1);
  });
  it('a 5 s gap runs at most 5 steps, not 300', () => {
    let steps = 0; const l = createLoop(() => steps++, () => {}, () => 0);
    l.start(); l.frame(0); l.frame(5000);
    expect(steps).toBe(5);
    l.frame(5000 + 1000 / 60 + 0.01); expect(steps).toBe(6); // and no backlog afterwards
  });
  it('steps use a fixed dt and render gets called every frame', () => {
    const dts: number[] = []; let renders = 0;
    const l = createLoop(dt => dts.push(dt), () => renders++, () => 0);
    l.start(); l.frame(0); l.frame(40); l.frame(45);
    expect(dts.every(d => Math.abs(d - 1 / 60) < 1e-9)).toBe(true);
    expect(dts.length).toBe(2); expect(renders).toBe(3);
  });
  it('stop prevents further steps', () => {
    let steps = 0; const l = createLoop(() => steps++, () => {}, () => 0);
    l.start(); l.frame(0); l.stop(); l.frame(500);
    expect(steps).toBe(0);
  });
});

describe('a crash in one frame', () => {
  it('does not stop the loop: later frames still step and render', () => {
    let steps = 0, renders = 0, errors = 0;
    const l = createLoop(() => { steps++; if (steps === 1) throw new Error('boom'); }, () => renders++, undefined, () => errors++);
    l.start(); l.frame(0);
    expect(() => l.frame(20)).not.toThrow();
    l.frame(40);
    expect(steps).toBe(2); expect(errors).toBe(1); expect(renders).toBeGreaterThanOrEqual(1);
  });
});
