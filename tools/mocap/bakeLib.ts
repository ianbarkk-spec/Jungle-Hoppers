import type { Bvh } from './bvh';

export type Quat = [number, number, number, number]; // x y z w
export type BakedClip = { rootY: number[]; quats: number[][] };

export function qFromAxis(x: number, y: number, z: number, a: number): Quat {
  const s = Math.sin(a / 2);
  return [x * s, y * s, z * s, Math.cos(a / 2)];
}
export function qmul(a: Quat, b: Quat): Quat {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}
export function qconj(a: Quat): Quat { return [-a[0], -a[1], -a[2], a[3]]; }
export function qnorm(a: Quat): Quat {
  const l = Math.hypot(a[0], a[1], a[2], a[3]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l, a[3] / l];
}
export function qslerp(a: Quat, b: Quat, t: number): Quat {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  let bb = b;
  if (d < 0) { d = -d; bb = [-b[0], -b[1], -b[2], -b[3]]; }
  if (d > 0.9995) return qnorm([a[0] + (bb[0] - a[0]) * t, a[1] + (bb[1] - a[1]) * t, a[2] + (bb[2] - a[2]) * t, a[3] + (bb[3] - a[3]) * t]);
  const th = Math.acos(d), s = Math.sin(th);
  const wa = Math.sin((1 - t) * th) / s, wb = Math.sin(t * th) / s;
  return [a[0] * wa + bb[0] * wb, a[1] * wa + bb[1] * wb, a[2] * wa + bb[2] * wb, a[3] * wa + bb[3] * wb];
}
export function qrot(q: Quat, v: [number, number, number]): [number, number, number] {
  const p = qmul(qmul(q, [v[0], v[1], v[2], 0]), qconj(q));
  return [p[0], p[1], p[2]];
}
/** yaw-only part of q (twist about Y) */
export function yawOf(q: Quat): Quat {
  return qnorm([0, q[1], 0, q[3] || 1e-9]);
}

const D2R = Math.PI / 180;
/** local rotation of each joint for one frame, and root position */
export function frameLocals(b: Bvh, frame: number[]): { rot: Quat[]; rootPos: [number, number, number] } {
  const rot: Quat[] = [];
  let c = 0;
  let rootPos: [number, number, number] = [0, 0, 0];
  for (let j = 0; j < b.joints.length; j++) {
    let q: Quat = [0, 0, 0, 1];
    const pos: [number, number, number] = [0, 0, 0];
    for (const ch of b.joints[j].channels) {
      const v = frame[c++];
      if (ch === 'Xposition') pos[0] = v; else if (ch === 'Yposition') pos[1] = v; else if (ch === 'Zposition') pos[2] = v;
      else if (ch === 'Xrotation') q = qmul(q, qFromAxis(1, 0, 0, v * D2R));
      else if (ch === 'Yrotation') q = qmul(q, qFromAxis(0, 1, 0, v * D2R));
      else if (ch === 'Zrotation') q = qmul(q, qFromAxis(0, 0, 1, v * D2R));
    }
    if (j === 0) rootPos = pos;
    rot.push(q);
  }
  return { rot, rootPos };
}

/** world positions of every joint for a frame (for inspection) */
export function fk(b: Bvh, frame: number[]): [number, number, number][] {
  const { rot, rootPos } = frameLocals(b, frame);
  const wq: Quat[] = [], wp: [number, number, number][] = [];
  for (let j = 0; j < b.joints.length; j++) {
    const p = b.joints[j].parent;
    if (p < 0) { wq.push(rot[j]); wp.push(rootPos); continue; }
    const o = qrot(wq[p], b.joints[j].offset);
    wp.push([wp[p][0] + o[0], wp[p][1] + o[1], wp[p][2] + o[2]]);
    wq.push(qmul(wq[p], rot[j]));
  }
  return wp;
}

/**
 * Bake frames [start, end] (inclusive, source frame indices) to rig bones.
 * map: rig bone -> list of source joints whose local rotations are composed in order.
 * Root X/Z is dropped; rootY is (hipY - standingHipY) / standingHipY, standing = frame 0 of the file (T pose).
 * The heading (yaw of the hips at the first baked frame) is removed from every frame.
 */
export function bakeFrames(b: Bvh, start: number, end: number, bones: readonly string[], map: Record<string, string[]>): BakedClip {
  const idx = (n: string) => {
    const i = b.joints.findIndex(j => j.name === n);
    if (i < 0) throw new Error('joint not found: ' + n);
    return i;
  };
  const srcIdx = bones.map(bn => map[bn].map(idx));
  const standY = frameLocals(b, b.frames[0]).rootPos[1] || 1;
  const out: BakedClip = { rootY: [], quats: [] };
  let unyaw: Quat | null = null;
  for (let f = start; f <= end; f++) {
    const { rot, rootPos } = frameLocals(b, b.frames[f]);
    const row: number[] = [];
    bones.forEach((_, bi) => {
      let q: Quat = [0, 0, 0, 1];
      for (const s of srcIdx[bi]) q = qmul(q, rot[s]);
      if (bi === 0) {
        if (!unyaw) unyaw = qconj(yawOf(q));
        q = qmul(unyaw, q);
      }
      q = qnorm(q);
      row.push(q[0], q[1], q[2], q[3]);
    });
    out.quats.push(row);
    out.rootY.push((rootPos[1] - standY) / standY);
  }
  return out;
}

export function resample<T>(frames: T[], fromFps: number, toFps: number): T[] {
  const step = fromFps / toFps;
  const n = Math.floor((frames.length - 1) / step) + 1;
  const out: T[] = [];
  for (let i = 0; i < n; i++) out.push(frames[Math.round(i * step)]);
  return out;
}

function rowSlerp(a: number[], b: number[], t: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < a.length; i += 4) {
    out.push(...qslerp([a[i], a[i + 1], a[i + 2], a[i + 3]], [b[i], b[i + 1], b[i + 2], b[i + 3]], t));
  }
  return out;
}

/** blend the last `blendFrames` frames toward frame 0 so the clip ends exactly where it starts */
export function makeLoop(clip: BakedClip, blendFrames: number): BakedClip {
  const n = clip.quats.length;
  const k = Math.min(blendFrames, n - 1);
  const quats = clip.quats.map(r => r.slice());
  const rootY = clip.rootY.slice();
  for (let i = 0; i < k; i++) {
    const f = n - k + i;
    const t = (i + 1) / k;
    quats[f] = rowSlerp(quats[f], quats[0], t);
    rootY[f] = rootY[f] + (rootY[0] - rootY[f]) * t;
  }
  return { rootY, quats };
}

/** pose distance between two baked rows (sum of 1-|dot|) */
export function poseDist(a: number[], b: number[]): number {
  let d = 0;
  for (let i = 0; i < a.length; i += 4) {
    d += 1 - Math.abs(a[i] * b[i] + a[i + 1] * b[i + 1] + a[i + 2] * b[i + 2] + a[i + 3] * b[i + 3]);
  }
  return d;
}

/** find [a,b] within the clip whose poses match best, with b-a in [minLen,maxLen] frames */
export function findLoop(clip: BakedClip, minLen: number, maxLen: number): [number, number] {
  let best = Infinity, ba = 0, bb = Math.min(minLen, clip.quats.length - 1);
  const n = clip.quats.length;
  for (let a = 0; a < n - minLen; a++) {
    for (let b = a + minLen; b <= Math.min(n - 1, a + maxLen); b++) {
      // compare pose and pose velocity so the loop continues in the same direction
      let d = poseDist(clip.quats[a], clip.quats[b]);
      if (a + 1 < n && b + 1 < n) d += poseDist(clip.quats[a + 1], clip.quats[b + 1]);
      d += Math.abs(clip.rootY[a] - clip.rootY[b]) * 2;
      if (d < best) { best = d; ba = a; bb = b; }
    }
  }
  return [ba, bb];
}
