import { describe, it, expect } from 'vitest';
import { SAVE_KEY, defaultSave, loadSave, writeSave, applyLevelResult } from './save';

function mem(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, m };
}

describe('save', () => {
  it('a missing save gives a fresh one with level 1 unlocked', () => {
    const s = loadSave(mem());
    expect(s).toEqual(defaultSave()); expect(s.levelsUnlocked).toBe(1); expect(s.version).toBe(1);
  });
  it.each([
    ['invalid JSON', '{not json'],
    ['wrong version', JSON.stringify({ ...defaultSave(), version: 7 })],
    ['missing fields', JSON.stringify({ version: 1, glowbugs: 3 })],
    ['wrong types', JSON.stringify({ ...defaultSave(), glowbugs: 'lots', relics: [] })],
    ['not an object', '"hello"'],
  ])('%s gives a fresh save and keeps a backup', (_n, text) => {
    const st = mem({ [SAVE_KEY]: text });
    expect(loadSave(st)).toEqual(defaultSave());
    expect(st.m.get(SAVE_KEY + '-backup')).toBe(text);
  });
  it('round trips', () => {
    const st = mem(); const s = defaultSave();
    s.glowbugs = 42; s.appearance.coat = 3; s.relics[1] = [true, false, true]; s.weapons.push('stick');
    writeSave(st, s);
    expect(loadSave(st)).toEqual(s);
  });
  it('beating level 1 unlocks level 2, adds the trophy and the move, and merges relics', () => {
    let s = defaultSave(); s.relics[1] = [true, false, false];
    s = applyLevelResult(s, { level: 1, glowbugs: 30, relics: [false, false, true], bossBeaten: true, move: 'longLeap' });
    expect(s.levelsUnlocked).toBe(2); expect(s.trophies).toEqual([1]); expect(s.moves).toEqual(['longLeap']);
    expect(s.relics[1]).toEqual([true, false, true]); expect(s.glowbugs).toBe(30);
    s = applyLevelResult(s, { level: 1, glowbugs: 5, relics: [false, false, false], bossBeaten: true, move: 'longLeap' });
    expect(s.trophies).toEqual([1]); expect(s.moves).toEqual(['longLeap']); expect(s.glowbugs).toBe(35); expect(s.levelsUnlocked).toBe(2);
  });
  it('a level left without beating the boss keeps bugs and relics but unlocks nothing', () => {
    const s = applyLevelResult(defaultSave(), { level: 1, glowbugs: 7, relics: [true, false, false], bossBeaten: false, move: 'longLeap' });
    expect(s.levelsUnlocked).toBe(1); expect(s.trophies).toEqual([]); expect(s.glowbugs).toBe(7); expect(s.relics[1]).toEqual([true, false, false]);
  });
  it('a storage that throws does not break the game', () => {
    const bad = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('full'); } };
    expect(() => writeSave(bad, defaultSave())).not.toThrow();
    expect(loadSave(bad)).toEqual(defaultSave());
  });
});
