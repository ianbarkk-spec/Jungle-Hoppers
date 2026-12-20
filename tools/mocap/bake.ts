// usage: tsx tools/mocap/bake.ts --src <path to cmu-mocap checkout>
// Falls back to tools/mocap/raw when --src is not given.
import { readFileSync, writeFileSync, existsSync, copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBvh } from './bvh';
import { bakeFrames, resample, makeLoop, findLoop, type BakedClip } from './bakeLib';
import { RIG_BONES, CMU_MAP, type AnimFile } from './rig';

const here = dirname(fileURLToPath(import.meta.url));
const rawDir = join(here, 'raw');
const srcArg = process.argv.indexOf('--src');
const src = srcArg >= 0 ? process.argv[srcArg + 1] : null;
type Spec = { name: string; file: string; start: number; end: number; loop: boolean; autoLoop?: [number, number] };
const specs: Spec[] = JSON.parse(readFileSync(join(here, 'clips.json'), 'utf8'));
const OUT_FPS = 20;
mkdirSync(rawDir, { recursive: true });

const out: AnimFile = { bones: [...RIG_BONES], clips: {} };
const r4 = (x: number) => Math.round(x * 10000) / 10000;
for (const s of specs) {
  const rawPath = join(rawDir, basename(s.file) + '.bvh');
  if (src) {
    copyFileSync(join(src, 'data', s.file + '.bvh'), rawPath);
  }
  if (!existsSync(rawPath)) throw new Error(`missing ${rawPath}; run with --src`);
  const b = parseBvh(readFileSync(rawPath, 'utf8'));
  const fps = Math.round(1 / b.frameTime);
  const end = Math.min(s.end, b.frames.length - 1);
  const full = bakeFrames(b, s.start, end, RIG_BONES, CMU_MAP);
  let clip: BakedClip = { rootY: resample(full.rootY, fps, OUT_FPS), quats: resample(full.quats, fps, OUT_FPS) };
  if (s.autoLoop) {
    const [a, c] = findLoop(clip, s.autoLoop[0], s.autoLoop[1]);
    clip = { rootY: clip.rootY.slice(a, c + 1), quats: clip.quats.slice(a, c + 1) };
  }
  if (s.loop) clip = makeLoop(clip, Math.min(4, clip.quats.length - 1));
  out.clips[s.name] = { fps: OUT_FPS, loop: s.loop, rootY: clip.rootY.map(r4), quats: clip.quats.map(r => r.map(r4)) };
  console.log(s.name.padEnd(11), `${clip.quats.length} frames`, `${(clip.quats.length / OUT_FPS).toFixed(2)}s`);
}
if (src) copyFileSync(join(src, 'READMEFIRST.txt'), join(rawDir, 'CMU-LICENSE.txt'));
const dest = join(here, '../../public/anim/hopper.json');
mkdirSync(dirname(dest), { recursive: true });
writeFileSync(dest, JSON.stringify(out));
console.log('wrote', dest, (JSON.stringify(out).length / 1024).toFixed(0) + ' KB');
