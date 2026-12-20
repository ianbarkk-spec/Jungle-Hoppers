export type BvhJoint = { name: string; parent: number; offset: [number, number, number]; channels: string[] };
export type Bvh = { joints: BvhJoint[]; frameTime: number; frames: number[][] };

export function parseBvh(text: string): Bvh {
  const lines = text.split(/\r?\n/);
  const joints: BvhJoint[] = [];
  const stack: number[] = [];
  let i = 0;
  let inEndSite = false;
  let pending = -2; // index of joint awaiting its "{"
  for (; i < lines.length; i++) {
    const tok = lines[i].trim().split(/\s+/);
    const k = tok[0];
    if (k === 'MOTION') break;
    if (k === 'ROOT' || k === 'JOINT') {
      joints.push({ name: tok[1], parent: stack.length ? stack[stack.length - 1] : -1, offset: [0, 0, 0], channels: [] });
      pending = joints.length - 1;
    } else if (k === 'End') {
      inEndSite = true;
    } else if (k === '{') {
      if (!inEndSite) stack.push(pending);
    } else if (k === '}') {
      if (inEndSite) inEndSite = false; else stack.pop();
    } else if (k === 'OFFSET' && !inEndSite) {
      joints[stack[stack.length - 1]].offset = [Number(tok[1]), Number(tok[2]), Number(tok[3])];
    } else if (k === 'CHANNELS') {
      joints[stack[stack.length - 1]].channels = tok.slice(2);
    }
  }
  let frameTime = 1 / 120;
  const frames: number[][] = [];
  for (i++; i < lines.length; i++) {
    const l = lines[i].trim();
    if (!l) continue;
    if (l.startsWith('Frames:')) continue;
    if (l.startsWith('Frame Time:')) { frameTime = Number(l.slice(11).trim()); continue; }
    frames.push(l.split(/\s+/).map(Number));
  }
  return { joints, frameTime, frames };
}
