export type Vec3 = { x: number; y: number; z: number };
export type AABB = { min: Vec3; max: Vec3 };
export type PlayerInput = {
  moveX: number; moveZ: number; camYaw: number;
  hop: boolean; attack: boolean; slide: boolean; grab: boolean; dog: boolean;
  /** hold to shoot the wooden blaster */
  fire: boolean;
};
export const NO_INPUT: PlayerInput = Object.freeze({
  moveX: 0, moveZ: 0, camYaw: 0, hop: false, attack: false, slide: false, grab: false, dog: false, fire: false,
});
export const v3 = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
export function aabbOverlap(a: AABB, b: AABB): boolean {
  return a.min.x < b.max.x && a.max.x > b.min.x &&
    a.min.y < b.max.y && a.max.y > b.min.y &&
    a.min.z < b.max.z && a.max.z > b.min.z;
}
export function dist(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}
export function distXZ(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}
export function pointInAABB(p: Vec3, b: AABB): boolean {
  return p.x >= b.min.x && p.x <= b.max.x && p.y >= b.min.y && p.y <= b.max.y && p.z >= b.min.z && p.z <= b.max.z;
}
export const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
