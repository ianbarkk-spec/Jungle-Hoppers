// Wooden blasters: pellets you can see fly, for players and for tiger soldiers.
import type { Target } from './combat';
import type { AABB, Vec3 } from './types';

export type Shot = { id: number; owner: string; team: 'player' | 'enemy'; pos: Vec3; vel: Vec3; life: number; damage: number };
export const BLASTER = { rate: 0.22, speed: 55, damage: 1, range: 45, mag: 12, reload: 1.5, assistDeg: 12, muzzleY: 1.3 } as const;
export const ENEMY_SHOT = { speed: 15, damage: 1, life: 3.2 } as const;

/**
 * Where a blaster points. The camera's facing gives the direction (camera yaw 0 looks down -Z);
 * if an enemy is roughly ahead, the shot is aimed at it instead, up or down as needed.
 */
export function aimAt(origin: Vec3, camYaw: number, targets: Target[]): { dir: Vec3; lockId: string | null } {
  const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw);
  let best: Target | null = null, bestScore = Infinity, bx = 0, by = 0, bz = 0;
  for (const t of targets) {
    const dx = t.pos.x - origin.x, dz = t.pos.z - origin.z, dy = t.pos.y + Math.max(0.35, t.radius * 0.9) - origin.y;
    const h = Math.hypot(dx, dz);
    if (h < 0.3 || h > BLASTER.range) continue;
    const along = (dx * fx + dz * fz) / h;
    if (along <= 0) continue;
    const ang = Math.acos(Math.min(1, along)) - Math.atan(t.radius / h);      // big targets are easier to line up
    if (ang > BLASTER.assistDeg * Math.PI / 180) continue;
    if (Math.abs(Math.atan2(dy, h)) > 0.75) continue;
    const score = Math.max(0, ang) * 20 + h;
    if (score < bestScore) { bestScore = score; best = t; bx = dx; by = dy; bz = dz; }
  }
  if (!best) return { dir: { x: fx, y: 0, z: fz }, lockId: null };
  const l = Math.hypot(bx, by, bz);
  return { dir: { x: bx / l, y: by / l, z: bz / l }, lockId: best.id };
}

export function pointInSolids(x: number, y: number, z: number, solids: AABB[]): boolean {
  for (const s of solids) if (x > s.min.x && x < s.max.x && y > s.min.y && y < s.max.y && z > s.min.z && z < s.max.z) return true;
  return false;
}

/** true if nothing solid lies on the straight line from a to b */
export function clearLine(a: Vec3, b: Vec3, solids: AABB[]): boolean {
  const d = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z), n = Math.max(2, Math.ceil(d / 0.5));
  for (let i = 1; i < n; i++) { const k = i / n; if (pointInSolids(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.z + (b.z - a.z) * k, solids)) return false; }
  return true;
}

/** does the segment a→b pass within r of c? */
export function segmentNear(a: Vec3, b: Vec3, c: Vec3, r: number): boolean {
  const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
  const l2 = abx * abx + aby * aby + abz * abz || 1e-9;
  const k = Math.max(0, Math.min(1, ((c.x - a.x) * abx + (c.y - a.y) * aby + (c.z - a.z) * abz) / l2));
  return Math.hypot(a.x + abx * k - c.x, a.y + aby * k - c.y, a.z + abz * k - c.z) <= r;
}
