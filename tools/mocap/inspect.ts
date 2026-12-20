// usage: tsx tools/mocap/inspect.ts <file.bvh> [stepSeconds]
// prints a coarse timeline to help choose frame ranges
import { readFileSync } from 'node:fs';
import { parseBvh } from './bvh';
import { fk } from './bakeLib';

const b = parseBvh(readFileSync(process.argv[2], 'utf8'));
const step = Number(process.argv[3] ?? 0.25);
const fps = Math.round(1 / b.frameTime);
const J = (n: string) => b.joints.findIndex(j => j.name === n);
const hips = J('Hips'), head = J('Head'), lh = J('LeftHand'), rh = J('RightHand'), lf = J('LeftFoot'), rf = J('RightFoot');
const stand = fk(b, b.frames[0])[hips][1];
const sp = (a: number[], c: number[], dt: number) => Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]) / dt / stand;
console.log(`frames ${b.frames.length} fps ${fps} dur ${(b.frames.length / fps).toFixed(1)}s`);
console.log('frame   t   hipY  hipV  LhH  RhH  LhV  RhV  LfH  RfH  LfV  RfV');
const n = Math.round(step * fps);
let prev = fk(b, b.frames[0]);
for (let f = n; f < b.frames.length; f += n) {
  const p = fk(b, b.frames[f]);
  const r = (x: number) => x.toFixed(1).padStart(5);
  console.log(String(f).padStart(5), (f / fps).toFixed(2).padStart(5),
    r(p[hips][1] / stand), r(Math.hypot(p[hips][0] - prev[hips][0], p[hips][2] - prev[hips][2]) / step / stand),
    r((p[lh][1] - p[head][1]) / stand), r((p[rh][1] - p[head][1]) / stand),
    r(sp(p[lh], prev[lh], step) - sp(p[hips], prev[hips], step)), r(sp(p[rh], prev[rh], step) - sp(p[hips], prev[hips], step)),
    r(p[lf][1] / stand), r(p[rf][1] / stand), r(sp(p[lf], prev[lf], step)), r(sp(p[rf], prev[rf], step)));
  prev = p;
}
