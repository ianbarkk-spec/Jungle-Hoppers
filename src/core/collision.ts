import type { AABB, Vec3 } from './types';

export type MoveResult = { pos: Vec3; onGround: boolean; hitWall: boolean; hitCeiling: boolean };

function overlaps(px: number, py: number, pz: number, h: Vec3, s: AABB): boolean {
  return px - h.x < s.max.x && px + h.x > s.min.x &&
    py - h.y < s.max.y && py + h.y > s.min.y &&
    pz - h.z < s.max.z && pz + h.z > s.min.z;
}

export function boxHits(pos: Vec3, half: Vec3, solids: AABB[]): boolean {
  for (const s of solids) if (overlaps(pos.x, pos.y, pos.z, half, s)) return true;
  return false;
}

const EPS = 1e-6;

/**
 * Move a box (centre `pos`, half extents `half`) by `delta`, stopping at solids.
 * Large moves are split into sub-steps so thin blocks are never skipped.
 * With `stepHeight`, a horizontal move blocked by a low ledge climbs onto it.
 */
export function moveAndCollide(pos: Vec3, half: Vec3, delta: Vec3, solids: AABB[], stepHeight = 0): MoveResult {
  const maxStep = Math.min(half.x, half.y, half.z) * 0.8;
  const len = Math.max(Math.abs(delta.x), Math.abs(delta.y), Math.abs(delta.z));
  const n = Math.max(1, Math.ceil(len / maxStep));
  const dx = delta.x / n, dy = delta.y / n, dz = delta.z / n;
  let x = pos.x, y = pos.y, z = pos.z;
  let onGround = false, hitWall = false, hitCeiling = false;
  // only test solids near the swept volume
  const near: AABB[] = [];
  const pad = stepHeight + 0.01;
  for (const s of solids) {
    if (Math.min(x, x + delta.x) - half.x < s.max.x && Math.max(x, x + delta.x) + half.x > s.min.x &&
      Math.min(y, y + delta.y) - half.y - pad < s.max.y && Math.max(y, y + delta.y) + half.y + pad > s.min.y &&
      Math.min(z, z + delta.z) - half.z < s.max.z && Math.max(z, z + delta.z) + half.z > s.min.z) near.push(s);
  }
  const hit = (px: number, py: number, pz: number) => {
    for (const s of near) if (overlaps(px, py, pz, half, s)) return s;
    return null;
  };
  for (let i = 0; i < n; i++) {
    for (const axis of [0, 2] as const) {
      const d = axis === 0 ? dx : dz;
      if (d === 0) continue;
      const nx = axis === 0 ? x + d : x, nz = axis === 2 ? z + d : z;
      const s = hit(nx, y, nz);
      if (!s) { x = nx; z = nz; continue; }
      // try stepping up
      if (stepHeight > 0) {
        const top = s.max.y;
        const rise = top - (y - half.y);
        if (rise > 0 && rise <= stepHeight + EPS) {
          const ny = top + half.y + EPS;
          if (!hit(x, ny, z) && !hit(nx, ny, nz)) { x = nx; z = nz; y = ny; onGround = true; continue; }
        }
      }
      hitWall = true;
      if (axis === 0) x = d > 0 ? s.min.x - half.x - EPS : s.max.x + half.x + EPS;
      else z = d > 0 ? s.min.z - half.z - EPS : s.max.z + half.z + EPS;
      // the pushed-out position could still touch another solid; fall back to not moving on this axis
      if (hit(x, y, z)) { if (axis === 0) x = nx - d; else z = nz - d; }
    }
    if (dy !== 0) {
      const ny = y + dy;
      const s = hit(x, ny, z);
      if (!s) { y = ny; if (dy > 0) onGround = false; }
      else if (dy < 0) { y = s.max.y + half.y + EPS; onGround = true; if (hit(x, y, z)) y = ny - dy; }
      else { y = s.min.y - half.y - EPS; hitCeiling = true; if (hit(x, y, z)) y = ny - dy; }
    }
  }
  return { pos: { x, y, z }, onGround, hitWall, hitCeiling };
}

/** highest solid top at (x,z) that is at or below p.y + 0.5; -Infinity when nothing is underneath */
export function groundY(p: Vec3, solids: AABB[]): number {
  let best = -Infinity;
  for (const s of solids) {
    if (p.x >= s.min.x && p.x <= s.max.x && p.z >= s.min.z && p.z <= s.max.z && s.max.y <= p.y + 0.5 && s.max.y > best) best = s.max.y;
  }
  return best;
}
