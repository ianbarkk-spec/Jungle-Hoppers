import type { LevelDef } from '../core/level';
import { level01 } from './level01';
import { level02 } from './level02';
import { level03 } from './level03';
import { level04 } from './level04';

/** every level that exists so far, in order */
export const LEVELS: LevelDef[] = [level01, level02, level03, level04];
export const TOTAL_LEVELS = 22;
export function levelById(id: number): LevelDef { return LEVELS.find(l => l.id === id) ?? level01; }
