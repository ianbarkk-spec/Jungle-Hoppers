import * as THREE from 'three';
import type { AnimClip, AnimFile } from '../../tools/mocap/rig';

export type { AnimClip, AnimFile };

/** Sample a baked clip. Pure: returns interpolated bone quaternions (flat, 4 per bone) and root height. */
export function sampleClip(clip: AnimClip, time: number): { quats: number[]; rootY: number } {
  const n = clip.quats.length;
  if (n === 1) return { quats: clip.quats[0], rootY: clip.rootY[0] };
  const dur = (n - 1) / clip.fps;
  let t = time;
  if (clip.loop) { t = t % dur; if (t < 0) t += dur; } else t = Math.max(0, Math.min(dur, t));
  const f = t * clip.fps;
  const i = Math.min(n - 2, Math.floor(f)), k = f - i;
  const a = clip.quats[i], b = clip.quats[i + 1];
  if (k < 1e-6) return { quats: a, rootY: clip.rootY[i] };
  const out = new Array<number>(a.length);
  for (let j = 0; j < a.length; j += 4) {
    let d = a[j] * b[j] + a[j + 1] * b[j + 1] + a[j + 2] * b[j + 2] + a[j + 3] * b[j + 3];
    const s = d < 0 ? -1 : 1; d = Math.abs(d);
    let wa = 1 - k, wb = k;
    if (d < 0.9995) { const th = Math.acos(d), sn = Math.sin(th); wa = Math.sin((1 - k) * th) / sn; wb = Math.sin(k * th) / sn; }
    let x = a[j] * wa + s * b[j] * wb, y = a[j + 1] * wa + s * b[j + 1] * wb, z = a[j + 2] * wa + s * b[j + 2] * wb, w = a[j + 3] * wa + s * b[j + 3] * wb;
    const l = Math.hypot(x, y, z, w) || 1;
    out[j] = x / l; out[j + 1] = y / l; out[j + 2] = z / l; out[j + 3] = w / l;
  }
  return { quats: out, rootY: clip.rootY[i] + (clip.rootY[i + 1] - clip.rootY[i]) * k };
}

export function clipDuration(clip: AnimClip): number { return Math.max(1e-3, (clip.quats.length - 1) / clip.fps); }

const tmpQ = new THREE.Quaternion();

/**
 * Applies clips to a box character. The simulation owns which clip and what time;
 * the animator only blends toward that pose so changes of clip are smooth.
 */
export class Animator {
  current = '';
  rootY = 0;
  private file: AnimFile;
  private bones: THREE.Object3D[];
  private started = false;

  constructor(file: AnimFile, bones: Record<string, THREE.Object3D>) {
    this.file = file;
    this.bones = file.bones.map(n => bones[n]);
  }

  has(name: string): boolean { return !!this.file.clips[name]; }
  duration(name: string): number { const c = this.file.clips[name]; return c ? clipDuration(c) : 1; }

  /** blend toward clip `name` at `time`; `dt` controls how fast the blend catches up */
  pose(name: string, time: number, dt: number): void {
    const clip = this.file.clips[name] ?? this.file.clips.idle;
    if (!clip) return;
    const s = sampleClip(clip, time);
    const k = this.started ? 1 - Math.exp(-dt * (name === this.current ? 30 : 14)) : 1;
    if (name !== this.current) this.current = name;
    for (let i = 0; i < this.bones.length; i++) {
      const b = this.bones[i];
      if (!b) continue;
      tmpQ.set(s.quats[i * 4], s.quats[i * 4 + 1], s.quats[i * 4 + 2], s.quats[i * 4 + 3]);
      b.quaternion.slerp(tmpQ, k);
    }
    this.rootY += (s.rootY - this.rootY) * k;
    this.started = true;
  }
}
