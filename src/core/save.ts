export const SAVE_KEY = 'jungle-hoppers-save-v1';
export type Appearance = { skin: number; hair: number; hairColor: number; coat: number; body: number };
export type SaveData = {
  version: 1; appearance: Appearance; levelsUnlocked: number; glowbugs: number;
  weapons: string[]; moves: string[]; relics: Record<number, boolean[]>; trophies: number[];
};
type Store = { getItem(k: string): string | null; setItem(k: string, v: string): void };

export function defaultSave(): SaveData {
  return {
    version: 1, appearance: { skin: 0, hair: 0, hairColor: 0, coat: 0, body: 0 },
    levelsUnlocked: 1, glowbugs: 0, weapons: [], moves: [], relics: {}, trophies: [],
  };
}

const isInt = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0;
const isStrArr = (x: unknown): x is string[] => Array.isArray(x) && x.every(v => typeof v === 'string');

function valid(d: unknown): d is SaveData {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return false;
  const s = d as Record<string, unknown>;
  if (s.version !== 1) return false;
  const a = s.appearance as Record<string, unknown> | undefined;
  if (!a || typeof a !== 'object') return false;
  for (const k of ['skin', 'hair', 'hairColor', 'coat', 'body']) if (!isInt(a[k])) return false;
  if (!isInt(s.levelsUnlocked) || s.levelsUnlocked < 1 || !isInt(s.glowbugs)) return false;
  if (!isStrArr(s.weapons) || !isStrArr(s.moves)) return false;
  if (!Array.isArray(s.trophies) || !s.trophies.every(isInt)) return false;
  if (!s.relics || typeof s.relics !== 'object' || Array.isArray(s.relics)) return false;
  for (const v of Object.values(s.relics as object)) if (!Array.isArray(v) || !v.every(b => typeof b === 'boolean')) return false;
  return true;
}

/** never throws: anything unreadable becomes a fresh save, with the bad text kept under SAVE_KEY + '-backup' */
export function loadSave(storage: Pick<Store, 'getItem' | 'setItem'>): SaveData {
  let text: string | null = null;
  try { text = storage.getItem(SAVE_KEY); } catch { return defaultSave(); }
  if (text === null) return defaultSave();
  try {
    const d: unknown = JSON.parse(text);
    if (valid(d)) return d;
  } catch { /* fall through */ }
  try { storage.setItem(SAVE_KEY + '-backup', text); } catch { /* storage full or blocked */ }
  return defaultSave();
}

export function writeSave(storage: Pick<Store, 'setItem'>, data: SaveData): void {
  try { storage.setItem(SAVE_KEY, JSON.stringify(data)); } catch { /* storage full or blocked: keep playing */ }
}

export function applyLevelResult(save: SaveData, r: { level: number; glowbugs: number; relics: boolean[]; bossBeaten: boolean; move: string }): SaveData {
  const out: SaveData = JSON.parse(JSON.stringify(save));
  out.glowbugs += Math.max(0, Math.floor(r.glowbugs));
  const old = out.relics[r.level] ?? [];
  out.relics[r.level] = r.relics.map((b, i) => b || !!old[i]);
  if (r.bossBeaten) {
    out.levelsUnlocked = Math.max(out.levelsUnlocked, r.level + 1);
    if (!out.trophies.includes(r.level)) out.trophies.push(r.level);
    if (!out.moves.includes(r.move)) out.moves.push(r.move);
  }
  return out;
}
