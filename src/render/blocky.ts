// Every character is built from plain boxes: one rigid box (or a few) per bone.
import * as THREE from 'three';
import type { Appearance } from '../core/save';
import type { RigBone } from '../../tools/mocap/rig';

const UNIT = new THREE.BoxGeometry(1, 1, 1);
const mats = new Map<string, THREE.Material>();
export function mat(color: number, glow = false): THREE.Material {
  const key = color + (glow ? 'g' : '');
  let m = mats.get(key);
  if (!m) { m = glow ? new THREE.MeshBasicMaterial({ color }) : new THREE.MeshLambertMaterial({ color }); mats.set(key, m); }
  return m;
}
/** a box of size (w,h,d) centred at (x,y,z) */
export function bx(w: number, h: number, d: number, color: number, x = 0, y = 0, z = 0, glow = false): THREE.Mesh {
  const m = new THREE.Mesh(UNIT, mat(color, glow));
  m.scale.set(w, h, d); m.position.set(x, y, z);
  m.castShadow = !glow; m.receiveShadow = false;
  return m;
}
const grp = (x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); return g; };

export const SKIN = [0xf2c9a0, 0xe0a878, 0xc68642, 0x8d5524, 0x5c3a21, 0xffdfc4];
export const HAIR_COLORS = [0x2b1b0e, 0x6b4423, 0xd9b36a, 0xb5341f, 0x9a9a9a, 0x111111];
export const COATS = [0x8a5a2b, 0x6e6e6e, 0xd8d2c4, 0x30343a, 0x7a2e1d, 0x3b5a3a];
export const HAIR_STYLES = 5;
export const BODIES = [0.88, 1, 1.14];
const lighten = (c: number, k: number) => new THREE.Color(c).lerp(new THREE.Color(0xffffff), k).getHex();
const darken = (c: number, k: number) => new THREE.Color(c).lerp(new THREE.Color(0x000000), k).getHex();

export const HIP_HEIGHT = 0.96;
// CMU's rest pose has the legs splayed; keeping the same rest directions lets the captured rotations apply unchanged
const LEG_DIR = new THREE.Vector3(2.6, -7.14, 0).normalize();
const DOWN = new THREE.Vector3(0, -1, 0);

export type HumanRig = {
  root: THREE.Group;            // at the feet
  hips: THREE.Group;            // raised to hip height; the animator moves it up and down
  bones: Record<RigBone, THREE.Object3D>;
  setStick(on: boolean): void;
  setTrophies(n: number): void;
};

export function buildHuman(a: Appearance, trophies = 0): HumanRig {
  const skin = SKIN[a.skin % SKIN.length], hairC = HAIR_COLORS[a.hairColor % HAIR_COLORS.length];
  const coat = COATS[a.coat % COATS.length], trim = lighten(coat, 0.45), w = BODIES[a.body % BODIES.length];
  const trousers = 0x2f3136, boots = 0x3a2a1c;
  const root = grp();
  const hips = grp(0, HIP_HEIGHT, 0); root.add(hips);
  const B = {} as Record<RigBone, THREE.Object3D>;
  const bone = (name: RigBone, parent: THREE.Object3D, x: number, y: number, z: number) => { const g = grp(x, y, z); parent.add(g); B[name] = g; return g; };

  const Hips = bone('Hips', hips, 0, 0, 0);
  Hips.add(bx(0.36 * w, 0.16, 0.24, trousers, 0, -0.02, 0));
  Hips.add(bx(0.46 * w, 0.3, 0.32, coat, 0, -0.1, 0));               // coat skirt
  Hips.add(bx(0.48 * w, 0.06, 0.34, trim, 0, -0.26, 0));             // fur hem
  const Spine = bone('Spine', Hips, 0, 0.02, 0);
  Spine.add(bx(0.44 * w, 0.27, 0.29, coat, 0, 0.13, 0));
  const Chest = bone('Chest', Spine, 0, 0.25, 0);
  Chest.add(bx(0.5 * w, 0.32, 0.31, coat, 0, 0.15, 0));
  Chest.add(bx(0.06, 0.3, 0.02, trim, 0, 0.15, 0.16));               // front fur strip
  Chest.add(bx(0.54 * w, 0.1, 0.36, trim, 0, 0.3, 0));               // fur collar
  const trophyHolder = grp(0, 0.2, -0.16); Chest.add(trophyHolder);
  const Neck = bone('Neck', Chest, 0, 0.32, 0);
  Neck.add(bx(0.12, 0.08, 0.12, skin, 0, 0.03, 0));
  const Head = bone('Head', Neck, 0, 0.06, 0);
  Head.add(bx(0.27, 0.27, 0.27, skin, 0, 0.15, 0));
  Head.add(bx(0.05, 0.05, 0.02, 0x1a1a1a, 0.07, 0.17, 0.136)); Head.add(bx(0.05, 0.05, 0.02, 0x1a1a1a, -0.07, 0.17, 0.136));
  Head.add(bx(0.2, 0.025, 0.02, darken(skin, 0.45), 0, 0.215, 0.136)); // brow: a stern look
  Head.add(bx(0.1, 0.02, 0.02, darken(skin, 0.5), 0, 0.07, 0.136));    // mouth
  switch (a.hair % HAIR_STYLES) {
    case 0: Head.add(bx(0.29, 0.08, 0.29, hairC, 0, 0.29, 0)); Head.add(bx(0.29, 0.14, 0.06, hairC, 0, 0.2, -0.13)); break;
    case 1: break; // bald
    case 2: Head.add(bx(0.29, 0.08, 0.29, hairC, 0, 0.29, 0)); Head.add(bx(0.3, 0.36, 0.08, hairC, 0, 0.1, -0.14)); break;
    case 3: Head.add(bx(0.29, 0.07, 0.29, hairC, 0, 0.29, 0)); Head.add(bx(0.12, 0.12, 0.12, hairC, 0, 0.37, -0.06)); break;
    case 4: Head.add(bx(0.07, 0.12, 0.3, hairC, 0, 0.32, 0)); break;
  }
  let stick: THREE.Object3D | null = null;
  let rHand: THREE.Object3D | null = null;
  for (const s of [1, -1] as const) {
    const L = s === 1 ? 'L' : 'R';
    const Arm = bone((L + 'Arm') as RigBone, Chest, 0.23 * w * s, 0.26, 0);
    Arm.add(bx(0.29, 0.14, 0.14, coat, 0.135 * s, 0, 0));
    const Fore = bone((L + 'ForeArm') as RigBone, Arm, 0.27 * s, 0, 0);
    Fore.add(bx(0.2, 0.125, 0.125, coat, 0.1 * s, 0, 0));
    Fore.add(bx(0.07, 0.15, 0.15, trim, 0.215 * s, 0, 0));           // fur cuff
    const Hand = bone((L + 'Hand') as RigBone, Fore, 0.25 * s, 0, 0);
    Hand.add(bx(0.11, 0.1, 0.1, skin, 0.05 * s, 0, 0));
    if (s === -1) rHand = Hand;
    const dir = new THREE.Vector3(LEG_DIR.x * s, LEG_DIR.y, 0);
    const legQ = new THREE.Quaternion().setFromUnitVectors(DOWN, dir);
    const Up = bone((L + 'UpLeg') as RigBone, Hips, 0.1 * w * s, -0.05, 0);
    const thigh = bx(0.17, 0.44, 0.17, trousers); thigh.position.copy(dir).multiplyScalar(0.215); thigh.quaternion.copy(legQ); Up.add(thigh);
    const Leg = bone((L + 'Leg') as RigBone, Up, dir.x * 0.43, dir.y * 0.43, 0);
    const shin = bx(0.15, 0.42, 0.15, trousers); shin.position.copy(dir).multiplyScalar(0.21); shin.quaternion.copy(legQ); Leg.add(shin);
    const Foot = bone((L + 'Foot') as RigBone, Leg, dir.x * 0.42, dir.y * 0.42, 0);
    const boot = bx(0.16, 0.12, 0.3, boots, 0, 0, 0.07); boot.position.add(dir.clone().multiplyScalar(0.04)); Foot.add(boot);
  }
  const setStick = (on: boolean) => {
    if (on && !stick && rHand) {
      stick = grp(-0.06, 0, 0);
      stick.add(bx(0.06, 0.06, 1.15, 0x7a5230, 0, 0, 0.42));
      stick.add(bx(0.09, 0.09, 0.16, 0x5a3a1e, 0, 0, 0.95));
      rHand.add(stick);
    } else if (!on && stick) { stick.removeFromParent(); stick = null; }
  };
  const setTrophies = (n: number) => {
    trophyHolder.clear();
    for (let i = 0; i < Math.min(n, 5); i++) {
      trophyHolder.add(bx(0.3, 0.035, 0.02, 0xe07a1f, 0, -i * 0.06, 0));
      trophyHolder.add(bx(0.3, 0.014, 0.022, 0x111111, 0, -i * 0.06, 0));
    }
  };
  setTrophies(trophies);
  return { root, hips, bones: B, setStick, setTrophies };
}

// ------------------------------------------------------------------ animals (animated in code)

export type Gait = 'idle' | 'walk' | 'run' | 'crouch' | 'pounce' | 'swipe' | 'roar' | 'stun' | 'dead' | 'sit' | 'strike';
export type Creature = { root: THREE.Group; pose(gait: Gait, t: number): void; eyes: THREE.Mesh[] };
export type QuadRig = Creature & { legs: THREE.Object3D[]; head: THREE.Object3D; tail: THREE.Object3D; body: THREE.Object3D };

type QuadOpts = { len: number; h: number; w: number; leg: number; legW: number; headY?: number };
function quad(o: QuadOpts): { rig: QuadRig; body: THREE.Group; head: THREE.Group; tail: THREE.Group } {
  const root = grp();
  const body = grp(0, o.leg + o.h / 2, 0); root.add(body);
  const head = grp(0, o.h * (o.headY ?? 0.25), o.len / 2); body.add(head);
  const tail = grp(0, o.h * 0.25, -o.len / 2); body.add(tail);
  const legs: THREE.Object3D[] = [];
  for (const z of [1, -1]) for (const x of [1, -1]) {
    const l = grp(x * (o.w / 2 - o.legW / 2), -o.h / 2 + 0.05, z * (o.len / 2 - o.legW * 0.7));
    body.add(l); legs.push(l); // order: front-left(+x), front-right, back-left, back-right
  }
  const baseY = body.position.y;
  const rig: QuadRig = {
    root, legs, head, tail, body, eyes: [],
    pose(gait, t) {
      body.position.y = baseY; body.rotation.set(0, 0, 0); head.rotation.set(0, 0, 0); root.rotation.z = 0;
      const [fl, fr, bl, br] = legs;
      const set = (a: number, b: number, c: number, d: number) => { fl.rotation.x = a; fr.rotation.x = b; bl.rotation.x = c; br.rotation.x = d; };
      tail.rotation.set(-0.5, Math.sin(t * 2.2) * 0.35, 0);
      switch (gait) {
        case 'idle': set(0, 0, 0, 0); body.position.y = baseY + Math.sin(t * 2) * 0.01 * o.h * 4; head.rotation.y = Math.sin(t * 0.7) * 0.25; break;
        case 'walk': { const s = Math.sin(t * 7) * 0.5; set(s, -s, -s, s); body.position.y = baseY + Math.abs(Math.sin(t * 7)) * 0.03; break; }
        case 'run': { const p = t * 13, f = Math.sin(p) * 0.9, b = Math.sin(p + 2.2) * 0.9; set(f, f * 0.8, b, b * 0.8); body.rotation.x = Math.sin(p + 1) * 0.12; body.position.y = baseY + Math.abs(Math.sin(p)) * 0.1 * o.leg; tail.rotation.x = 0.1; break; }
        case 'crouch': set(0.7, 0.7, -0.6, -0.6); body.position.y = baseY - o.leg * 0.42; body.rotation.x = 0.16; head.rotation.x = 0.2; tail.rotation.set(0.5, Math.sin(t * 14) * 0.5, 0); break;
        case 'pounce': set(-1.25, -1.25, 1.15, 1.15); body.rotation.x = -0.3; head.rotation.x = -0.2; tail.rotation.x = 0.3; break;
        case 'swipe': { const k = Math.min(1, (t % 10) * 3.2); set(0, -2.0 + k * 2.5, -0.2, -0.2); body.rotation.set(-0.1, -0.5 + k * 0.9, 0); head.rotation.y = 0.3; break; }
        case 'roar': set(-0.25, -0.25, 0.25, 0.25); body.rotation.x = -0.28; head.rotation.x = -0.55 + Math.sin(t * 40) * 0.03; tail.rotation.x = 0.4; break;
        case 'stun': set(0.9, 0.9, -0.9, -0.9); body.position.y = baseY - o.leg * 0.55; head.rotation.set(0.5, 0, Math.sin(t * 6) * 0.3); break;
        case 'sit': set(0, 0, -1.3, -1.3); body.rotation.x = -0.55; body.position.y = baseY - o.leg * 0.25; head.rotation.x = 0.45; break;
        case 'dead': set(0.3, -0.3, 0.3, -0.3); root.rotation.z = Math.min(1, t * 2) * 1.45; body.position.y = baseY - o.leg * 0.3 * Math.min(1, t * 2); break;
        case 'strike': set(-0.9, -0.9, 0.4, 0.4); body.rotation.x = -0.15; head.rotation.x = -0.3; break;
      }
    },
  };
  return { rig, body, head, tail };
}

export function buildTiger(scale = 1, opts: { scar?: boolean } = {}): QuadRig {
  const o: QuadOpts = { len: 1.9, h: 0.58, w: 0.6, leg: 0.56, legW: 0.19 };
  const { rig, body, head, tail } = quad(o);
  const fur = opts.scar ? 0xc9661a : 0xe6801f, black = 0x16110d, white = 0xf3ead8;
  body.add(bx(o.w, o.h, o.len, fur));
  body.add(bx(o.w * 0.8, 0.1, o.len * 0.9, white, 0, -o.h / 2 + 0.02, 0));
  for (let i = 0; i < 6; i++) body.add(bx(o.w + 0.02, o.h * 0.62, 0.07, black, 0, o.h * 0.2, -o.len / 2 + 0.25 + i * 0.28));
  for (const l of rig.legs) { l.add(bx(o.legW, o.leg, o.legW, fur, 0, -o.leg / 2, 0)); l.add(bx(o.legW + 0.03, 0.12, o.legW + 0.06, white, 0, -o.leg + 0.06, 0.02)); l.add(bx(o.legW + 0.02, 0.05, o.legW + 0.02, black, 0, -o.leg * 0.45, 0)); }
  head.add(bx(0.56, 0.5, 0.5, fur, 0, 0.05, 0.22));
  head.add(bx(0.34, 0.24, 0.2, white, 0, -0.07, 0.52));                      // muzzle
  head.add(bx(0.1, 0.07, 0.04, 0x3a1f1f, 0, 0.0, 0.63));                     // nose
  head.add(bx(0.3, 0.05, 0.16, 0x5a1414, 0, -0.2, 0.5));                     // jaw
  head.add(bx(0.05, 0.09, 0.04, white, 0.1, -0.18, 0.6)); head.add(bx(0.05, 0.09, 0.04, white, -0.1, -0.18, 0.6)); // fangs
  head.add(bx(0.14, 0.16, 0.08, fur, 0.2, 0.36, 0.12)); head.add(bx(0.14, opts.scar ? 0.08 : 0.16, 0.08, fur, -0.2, opts.scar ? 0.32 : 0.36, 0.12));
  head.add(bx(0.07, 0.3, 0.3, black, 0.285, 0.05, 0.2)); head.add(bx(0.07, 0.3, 0.3, black, -0.285, 0.05, 0.2));
  const eyeR = bx(0.1, 0.07, 0.03, 0xffe14a, -0.14, 0.14, 0.475, true); head.add(eyeR); rig.eyes.push(eyeR);
  if (opts.scar) {
    // his left eye (+X) is gone: a pale scar runs across the socket
    head.add(bx(0.1, 0.07, 0.03, 0x24140f, 0.14, 0.14, 0.475));
    const scar = bx(0.05, 0.42, 0.035, 0xf5e9dc, 0.14, 0.12, 0.48); scar.rotation.z = 0.35; head.add(scar);
  } else { const eyeL = bx(0.1, 0.07, 0.03, 0xffe14a, 0.14, 0.14, 0.475, true); head.add(eyeL); rig.eyes.push(eyeL); }
  for (let i = 0; i < 5; i++) tail.add(bx(0.11, 0.11, 0.24, i % 2 ? black : fur, 0, 0, -0.12 - i * 0.24));
  rig.root.scale.setScalar(scale);
  return rig;
}

export function buildDog(): QuadRig {
  const o: QuadOpts = { len: 1.0, h: 0.34, w: 0.32, leg: 0.42, legW: 0.1, headY: 0.55 };
  const { rig, body, head, tail } = quad(o);
  const tan = 0xb8823e, black = 0x1b1713, cream = 0xdcc199;
  body.add(bx(o.w, o.h, o.len, tan));
  body.add(bx(o.w + 0.02, o.h * 0.6, o.len * 0.62, black, 0, o.h * 0.22, -0.06));   // the shepherd's black saddle
  body.add(bx(o.w * 0.7, 0.06, o.len * 0.8, cream, 0, -o.h / 2 + 0.01, 0));
  body.add(bx(o.w + 0.04, 0.07, 0.07, 0xc0392b, 0, o.h * 0.35, o.len / 2 - 0.02));   // collar
  for (const l of rig.legs) { l.add(bx(o.legW, o.leg, o.legW, tan, 0, -o.leg / 2, 0)); l.add(bx(o.legW + 0.02, 0.07, o.legW + 0.04, cream, 0, -o.leg + 0.035, 0.01)); }
  const neck = bx(0.2, 0.3, 0.2, tan, 0, 0.02, 0.02); neck.rotation.x = 0.5; head.add(neck);
  head.add(bx(0.26, 0.24, 0.26, tan, 0, 0.2, 0.14));
  head.add(bx(0.15, 0.12, 0.22, black, 0, 0.14, 0.36));
  head.add(bx(0.07, 0.16, 0.05, black, 0.085, 0.38, 0.08)); head.add(bx(0.07, 0.16, 0.05, black, -0.085, 0.38, 0.08));
  head.add(bx(0.04, 0.04, 0.02, 0x0c0c0c, 0.07, 0.24, 0.275)); head.add(bx(0.04, 0.04, 0.02, 0x0c0c0c, -0.07, 0.24, 0.275));
  head.add(bx(0.06, 0.02, 0.1, 0xd96a7a, 0, 0.07, 0.4));                            // tongue
  for (let i = 0; i < 3; i++) tail.add(bx(0.11 - i * 0.02, 0.11 - i * 0.02, 0.2, i === 2 ? black : tan, 0, 0, -0.1 - i * 0.2));
  return rig;
}

export function buildBoar(): QuadRig {
  const o: QuadOpts = { len: 1.25, h: 0.62, w: 0.56, leg: 0.34, legW: 0.15, headY: -0.05 };
  const { rig, body, head, tail } = quad(o);
  const hide = 0x4a3528, dark = 0x2a1d15;
  body.add(bx(o.w, o.h, o.len, hide));
  body.add(bx(0.12, 0.14, o.len * 0.8, dark, 0, o.h / 2 + 0.05, -0.05));              // bristle ridge
  for (const l of rig.legs) l.add(bx(o.legW, o.leg, o.legW, dark, 0, -o.leg / 2, 0));
  head.add(bx(0.48, 0.46, 0.44, hide, 0, 0, 0.18));
  head.add(bx(0.26, 0.22, 0.26, dark, 0, -0.08, 0.5));
  head.add(bx(0.05, 0.16, 0.05, 0xf0e6d0, 0.15, -0.02, 0.56)); head.add(bx(0.05, 0.16, 0.05, 0xf0e6d0, -0.15, -0.02, 0.56));
  head.add(bx(0.1, 0.12, 0.06, hide, 0.17, 0.27, 0.1)); head.add(bx(0.1, 0.12, 0.06, hide, -0.17, 0.27, 0.1));
  for (const x of [0.13, -0.13]) { const e = bx(0.07, 0.05, 0.03, 0xff4a3a, x, 0.08, 0.405, true); head.add(e); rig.eyes.push(e); }
  tail.add(bx(0.05, 0.05, 0.2, dark, 0, 0, -0.1));
  return rig;
}

export function buildSnake(): Creature {
  const root = grp(); const segs: THREE.Object3D[] = []; const eyes: THREE.Mesh[] = [];
  const N = 8;
  for (let i = 0; i < N; i++) {
    const s = grp(0, 0.09, 0.55 - i * 0.2);
    s.add(bx(0.17 - i * 0.012, 0.15 - i * 0.01, 0.22, i % 2 ? 0x2f6b2a : 0x8fae2a));
    root.add(s); segs.push(s);
  }
  const headG = segs[0];
  headG.add(bx(0.22, 0.16, 0.24, 0x2f6b2a, 0, 0.02, 0.12));
  headG.add(bx(0.03, 0.02, 0.16, 0xd43a3a, 0, -0.02, 0.3));
  for (const x of [0.08, -0.08]) { const e = bx(0.05, 0.05, 0.03, 0xffe14a, x, 0.07, 0.235, true); headG.add(e); eyes.push(e); }
  return {
    root, eyes,
    pose(gait, t) {
      const speed = gait === 'idle' ? 2 : 9, amp = gait === 'idle' ? 0.05 : 0.13;
      for (let i = 0; i < N; i++) {
        segs[i].position.x = Math.sin(t * speed - i * 0.9) * amp * (0.4 + i * 0.12);
        segs[i].position.y = 0.09;
      }
      const rear = gait === 'crouch' ? 0.45 : gait === 'strike' ? 0.2 : gait === 'idle' ? 0.12 : 0.05;
      segs[0].position.y = 0.09 + rear; segs[1].position.y = 0.09 + rear * 0.55; segs[2].position.y = 0.09 + rear * 0.2;
      segs[0].position.z = 0.55 + (gait === 'strike' ? 0.35 : 0);
    },
  };
}

export function buildSpider(): Creature {
  const root = grp(); const eyes: THREE.Mesh[] = [];
  const body = grp(0, 0.34, 0); root.add(body);
  body.add(bx(0.5, 0.34, 0.6, 0x15121a, 0, 0, -0.22));
  body.add(bx(0.34, 0.26, 0.32, 0x231d2b, 0, -0.02, 0.2));
  body.add(bx(0.2, 0.06, 0.2, 0xb02a2a, 0, 0.18, -0.25));
  for (const [x, y] of [[0.09, 0.05], [-0.09, 0.05], [0.04, 0.11], [-0.04, 0.11]]) { const e = bx(0.05, 0.05, 0.03, 0xff3a3a, x, y, 0.365, true); body.add(e); eyes.push(e); }
  const legs: { hip: THREE.Object3D; knee: THREE.Object3D; side: number; i: number }[] = [];
  for (const side of [1, -1]) for (let i = 0; i < 4; i++) {
    const hip = grp(side * 0.16, 0, 0.24 - i * 0.14); hip.rotation.y = side * (0.6 - i * 0.4);
    hip.add(bx(0.42, 0.06, 0.06, 0x15121a, side * 0.21, 0.08, 0));
    const knee = grp(side * 0.42, 0.14, 0); knee.add(bx(0.06, 0.5, 0.06, 0x15121a, 0, -0.25, 0)); hip.add(knee);
    hip.children[0].rotation.z = side * 0.35;
    body.add(hip); legs.push({ hip, knee, side, i });
  }
  return {
    root, eyes,
    pose(gait, t) {
      const sp = gait === 'idle' ? 0 : 16;
      for (const l of legs) l.hip.rotation.y = l.side * (0.6 - l.i * 0.4) + Math.sin(t * sp + l.i * 1.6 + (l.side > 0 ? 0 : Math.PI)) * 0.3;
      body.position.y = 0.34 + (gait === 'crouch' ? -0.12 : gait === 'strike' ? 0.12 : Math.sin(t * 3) * 0.015);
      body.rotation.x = gait === 'crouch' ? -0.35 : gait === 'strike' ? 0.3 : 0;
    },
  };
}
