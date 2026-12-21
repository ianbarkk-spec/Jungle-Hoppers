// Cartoon characters: smooth rounded shapes, big heads and eyes, soft banded shading and a dark outline.
// The skeleton underneath is unchanged, so the motion-capture clips drive these exactly as before.
import * as THREE from 'three';
import type { Appearance } from '../core/save';
import type { RigBone } from '../../tools/mocap/rig';

// ---------------------------------------------------------------- materials and shapes
let ramp: THREE.DataTexture | null = null;
function gradient(): THREE.DataTexture {
  if (!ramp) {
    ramp = new THREE.DataTexture(new Uint8Array([120, 120, 120, 255, 190, 190, 190, 255, 255, 255, 255, 255]), 3, 1, THREE.RGBAFormat);
    ramp.minFilter = ramp.magFilter = THREE.NearestFilter; ramp.needsUpdate = true;
  }
  return ramp;
}
const mats = new Map<string, THREE.Material>();
/** soft three-band cartoon shading; `glow` gives a flat colour that ignores light (eyes, glow-bugs) */
export function mat(color: number, glow = false): THREE.Material {
  const key = color + (glow ? 'g' : '');
  let m = mats.get(key);
  if (!m) { m = glow ? new THREE.MeshBasicMaterial({ color }) : new THREE.MeshToonMaterial({ color, gradientMap: gradient() }); mats.set(key, m); }
  return m;
}
export const OUTLINE = new THREE.MeshBasicMaterial({ color: 0x1c1410, side: THREE.BackSide });
const LINE = 0.022;

const SPHERE = new THREE.SphereGeometry(0.5, 12, 8);
const CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 14);
const CONE = new THREE.ConeGeometry(0.5, 1, 8);
const geos = new Map<string, THREE.BufferGeometry>();
const cached = (key: string, make: () => THREE.BufferGeometry) => { let g = geos.get(key); if (!g) { g = make(); geos.set(key, g); } return g; };

type Opt = { line?: boolean; glow?: boolean; shadow?: boolean };
function finish(m: THREE.Mesh, size: THREE.Vector3, o: Opt): THREE.Mesh {
  m.castShadow = o.shadow ?? (!o.glow && Math.max(size.x, size.y, size.z) > 0.14);
  if (o.line) {
    const ol = new THREE.Mesh(m.geometry, OUTLINE);
    // the outline is the same shape, slightly bigger, drawn inside-out
    ol.scale.set((size.x + LINE * 2) / size.x, (size.y + LINE * 2) / size.y, (size.z + LINE * 2) / size.z);
    m.add(ol);
  }
  return m;
}
/** an ellipsoid of full size (w,h,d) centred at (x,y,z) */
export function ball(w: number, h: number, d: number, color: number, x = 0, y = 0, z = 0, o: Opt = {}): THREE.Mesh {
  const m = new THREE.Mesh(SPHERE, mat(color, o.glow));
  m.scale.set(w, h, d); m.position.set(x, y, z);
  return finish(m, new THREE.Vector3(w, h, d), o);
}
/** a capsule of the given radius whose ends are `len` apart, pointing along +Y, with one end at the origin */
export function limb(radius: number, len: number, color: number, o: Opt = {}): THREE.Mesh {
  const body = Math.max(0.001, len);
  const g = cached(`cap${radius.toFixed(3)}_${body.toFixed(3)}`, () => new THREE.CapsuleGeometry(radius, body, 3, 9).translate(0, body / 2, 0));
  const m = new THREE.Mesh(g, mat(color, o.glow));
  return finish(m, new THREE.Vector3(radius * 2, body + radius * 2, radius * 2), o);
}
export function tube(rTop: number, rBot: number, h: number, color: number, x = 0, y = 0, z = 0, o: Opt = {}): THREE.Mesh {
  const g = cached(`cyl${rTop.toFixed(3)}_${rBot.toFixed(3)}_${h.toFixed(3)}`, () => new THREE.CylinderGeometry(rTop, rBot, h, 10));
  const m = new THREE.Mesh(g, mat(color, o.glow)); m.position.set(x, y, z);
  return finish(m, new THREE.Vector3(Math.max(rTop, rBot) * 2, h, Math.max(rTop, rBot) * 2), o);
}
export function cone(r: number, h: number, color: number, x = 0, y = 0, z = 0, o: Opt = {}): THREE.Mesh {
  const m = new THREE.Mesh(CONE, mat(color, o.glow)); m.scale.set(r * 2, h, r * 2); m.position.set(x, y, z);
  return finish(m, new THREE.Vector3(r * 2, h, r * 2), o);
}
export function ring(r: number, thick: number, color: number, x = 0, y = 0, z = 0): THREE.Mesh {
  const g = cached(`tor${r.toFixed(3)}_${thick.toFixed(3)}`, () => new THREE.TorusGeometry(r, thick, 5, 12));
  const m = new THREE.Mesh(g, mat(color)); m.position.set(x, y, z); m.rotation.x = Math.PI / 2; m.castShadow = true;
  return m;
}
/** kept for small flat details (stripes, patches): a rounded slab */
export function bx(w: number, h: number, d: number, color: number, x = 0, y = 0, z = 0, glow = false): THREE.Mesh {
  return ball(w * 1.15, h * 1.15, d * 1.15, color, x, y, z, { glow });
}
void CYL;
const grp = (x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); return g; };
const X_AXIS = new THREE.Vector3(1, 0, 0), UP = new THREE.Vector3(0, 1, 0);
/** point a +Y limb along `dir` */
function aim(m: THREE.Object3D, dir: THREE.Vector3): THREE.Object3D { m.quaternion.setFromUnitVectors(UP, dir.clone().normalize()); return m; }

export const SKIN = [0xf6cfa6, 0xe8b181, 0xcf9152, 0x96602e, 0x64412a, 0xffe1c9];
export const HAIR_COLORS = [0x3a2413, 0x7a4c26, 0xe6c06f, 0xc8442a, 0xa9a9a9, 0x1a1a1f];
export const COATS = [0x9c6532, 0x7d7f86, 0xe7e0d0, 0x3a3f47, 0x8e3a25, 0x4b7049];
export const HAIR_STYLES = 5;
export const BODIES = [0.88, 1, 1.14];
const lighten = (c: number, k: number) => new THREE.Color(c).lerp(new THREE.Color(0xffffff), k).getHex();
const darken = (c: number, k: number) => new THREE.Color(c).lerp(new THREE.Color(0x000000), k).getHex();

export const HIP_HEIGHT = 0.96;
// CMU's rest pose has the legs splayed; keeping the same rest directions lets the captured rotations apply unchanged
const LEG_DIR = new THREE.Vector3(2.6, -7.14, 0).normalize();

export type HumanRig = {
  root: THREE.Group;            // at the feet
  hips: THREE.Group;            // raised to hip height; the animator moves it up and down
  bones: Record<RigBone, THREE.Object3D>;
  setStick(on: boolean): void;
  setBlaster(on: boolean): void;
  /** 0..1: swing both arms forward to hold a blaster level (call after the animator has posed the body) */
  aimArms(k: number): void;
  setTrophies(n: number): void;
};

/** big cartoon eye: white ball, dark pupil, tiny shine */
function eye(x: number, y: number, z: number, r: number, pupil = 0x20140e): THREE.Group {
  const g = grp(x, y, z);
  g.add(ball(r * 2, r * 2.2, r * 1.4, 0xffffff, 0, 0, 0, { glow: true }));
  g.add(ball(r * 1.05, r * 1.25, r * 0.6, pupil, 0, -r * 0.08, r * 0.5, { glow: true }));
  g.add(ball(r * 0.36, r * 0.36, r * 0.2, 0xffffff, r * 0.22, r * 0.3, r * 0.78, { glow: true }));
  return g;
}

/** a wooden blaster: carved stock, a fat barrel, a peg for a sight. Points along -X (the right hand's forward). */
function blasterModel(): THREE.Group {
  const g = grp(0, 0, 0);
  const L = { line: true };
  const body = tube(0.05, 0.06, 0.5, 0x8a5c34, -0.2, 0.01, 0, L); body.rotation.z = Math.PI / 2; g.add(body);
  const barrel = tube(0.032, 0.038, 0.42, 0xb9834f, -0.62, 0.03, 0, L); barrel.rotation.z = Math.PI / 2; g.add(barrel);
  g.add(ball(0.09, 0.09, 0.09, 0x6b4423, -0.84, 0.03, 0));                     // muzzle ring
  const stock = ball(0.3, 0.13, 0.08, 0x6b4423, 0.12, -0.04, 0, L); g.add(stock);
  g.add(ball(0.05, 0.14, 0.05, 0x6b4423, -0.08, -0.09, 0));                    // grip
  g.add(ball(0.03, 0.07, 0.03, 0xfff3dc, -0.5, 0.09, 0));                      // sight peg
  return g;
}
const AIM_R = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2 + 0.06);
const AIM_L = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.PI / 2 - 0.42);
const AIM_FORE = new THREE.Quaternion();

/** `soldier` dresses the same skeleton as one of the Tyrant's tiger troopers: tiger head, helmet, grey-green coat, claw armband */
export function buildHuman(a: Appearance, trophies = 0, soldier = false): HumanRig {
  const skin = soldier ? 0xf5912a : SKIN[a.skin % SKIN.length], hairC = HAIR_COLORS[a.hairColor % HAIR_COLORS.length];
  const coat = soldier ? 0x6f7a5c : COATS[a.coat % COATS.length], fur = soldier ? 0x4d5540 : lighten(coat, 0.55), w = soldier ? 1.08 : BODIES[a.body % BODIES.length];
  const trousers = soldier ? 0x565f47 : 0x3b4252, boots = soldier ? 0x2a2622 : 0x5a3b22;
  const L = { line: true };
  const root = grp();
  const hips = grp(0, HIP_HEIGHT, 0); root.add(hips);
  const B = {} as Record<RigBone, THREE.Object3D>;
  const bone = (name: RigBone, parent: THREE.Object3D, x: number, y: number, z: number) => { const g = grp(x, y, z); parent.add(g); B[name] = g; return g; };

  const Hips = bone('Hips', hips, 0, 0, 0);
  Hips.add(ball(0.36 * w, 0.24, 0.27, trousers, 0, -0.02, 0));
  Hips.add(tube(0.2 * w, 0.29 * w, 0.34, coat, 0, -0.1, 0, L));            // the coat flares out below the belt
  Hips.add(ring(0.285 * w, 0.05, fur, 0, -0.27, 0));                        // fluffy hem
  const Spine = bone('Spine', Hips, 0, 0.02, 0);
  Spine.add(ball(0.43 * w, 0.36, 0.31, coat, 0, 0.13, 0, L));
  Spine.add(ring(0.205 * w, 0.028, darken(coat, 0.45), 0, 0.04, 0));        // belt
  const Chest = bone('Chest', Spine, 0, 0.25, 0);
  Chest.add(ball(0.5 * w, 0.42, 0.34, coat, 0, 0.14, 0, L));
  Chest.add(ball(0.1, 0.34, 0.06, fur, 0, 0.12, 0.155));                    // fur strip down the front
  // a big fluffy collar: a ring of soft puffs
  for (let i = 0; i < 9; i++) { const an = i / 9 * Math.PI * 2; Chest.add(ball(0.16, 0.14, 0.16, fur, Math.sin(an) * 0.17 * w, 0.31, Math.cos(an) * 0.13)); }
  const trophyHolder = grp(0, 0.2, -0.165); Chest.add(trophyHolder);
  const Neck = bone('Neck', Chest, 0, 0.32, 0);
  Neck.add(tube(0.055, 0.06, 0.1, skin, 0, 0.03, 0));
  const Head = bone('Head', Neck, 0, 0.06, 0);
  if (soldier) {
    const black = 0x1f1611, white = 0xfff4e0;
    Head.add(ball(0.42, 0.4, 0.4, skin, 0, 0.2, 0, L));
    Head.add(ball(0.24, 0.17, 0.18, white, 0, 0.12, 0.17, L), ball(0.08, 0.06, 0.05, 0xd9627a, 0, 0.17, 0.265));
    for (const s of [1, -1]) {
      Head.add(ball(0.13, 0.14, 0.07, skin, 0.15 * s, 0.4, -0.02, L));
      const e = ball(0.1, 0.085, 0.04, 0xffe14a, 0.095 * s, 0.25, 0.168, { glow: true }); e.add(ball(0.25, 0.8, 0.5, 0x120c08, 0, 0, 0.35, { glow: true })); Head.add(e);
      const br = limb(0.018, 0.1, black); br.position.set(0.15 * s, 0.315, 0.165); br.rotation.z = s * (Math.PI / 2 + 0.5); Head.add(br);
      const st = ball(0.035, 0.13, 0.05, black, 0.19 * s, 0.2, 0.06); Head.add(st);
    }
    // a bowl helmet, and the Tyrant's mark: a red band with three black claw strokes (an invented emblem)
    Head.add(ball(0.5, 0.26, 0.5, 0x4a5240, 0, 0.36, 0, L), ring(0.245, 0.03, 0x3a4132, 0, 0.31, 0));
  } else {
  Head.add(ball(0.4, 0.4, 0.38, skin, 0, 0.2, 0, L));
  Head.add(ball(0.07, 0.1, 0.05, skin, 0.2, 0.19, 0), ball(0.07, 0.1, 0.05, skin, -0.2, 0.19, 0)); // ears
  Head.add(eye(0.085, 0.215, 0.152, 0.062), eye(-0.085, 0.215, 0.152, 0.062));
  // heavy brows, slanted in: this Hopper has seen things
  for (const s of [1, -1]) { const br = limb(0.016, 0.085, darken(hairC, 0.2)); br.position.set(s * 0.135, 0.305, 0.17); br.rotation.z = s * (Math.PI / 2 + 0.28); Head.add(br); }
  Head.add(ball(0.055, 0.05, 0.05, darken(skin, 0.12), 0, 0.155, 0.195));  // nose
  Head.add(ball(0.1, 0.024, 0.03, 0x7a3b32, 0, 0.09, 0.178));              // a flat, serious mouth
  const cap = () => { const c = ball(0.43, 0.3, 0.42, hairC, 0, 0.3, -0.03, L); return c; };
  switch (a.hair % HAIR_STYLES) {
    case 0: Head.add(cap(), ball(0.2, 0.1, 0.12, hairC, 0.06, 0.37, 0.15)); break;                                   // short, with a quiff
    case 1: break;                                                                                                   // bald
    case 2: Head.add(cap(), ball(0.42, 0.5, 0.2, hairC, 0, 0.1, -0.15, L)); break;                                    // long
    case 3: Head.add(cap(), ball(0.17, 0.17, 0.17, hairC, 0, 0.47, -0.08, L)); break;                                 // bun
    case 4: for (let i = 0; i < 5; i++) Head.add(ball(0.09, 0.16 - Math.abs(i - 2) * 0.02, 0.1, hairC, 0, 0.41 - Math.abs(i - 2) * 0.015, 0.14 - i * 0.075)); break; // stripe
  }
  }
  if (soldier) {
    for (let i = 0; i < 5; i++) Hips.add(ball(0.09, 0.09, 0.18, i % 2 ? 0x1f1611 : 0xf5912a, 0, -0.12 - i * 0.07, -0.2 - i * 0.12)); // tail
  }
  let stick: THREE.Object3D | null = null;
  let rHand: THREE.Object3D | null = null;
  for (const s of [1, -1] as const) {
    const S = s === 1 ? 'L' : 'R';
    const along = new THREE.Vector3(s, 0, 0);
    const Arm = bone((S + 'Arm') as RigBone, Chest, 0.23 * w * s, 0.26, 0);
    Arm.add(ball(0.2, 0.19, 0.2, coat, 0.02 * s, 0, 0));                                  // round shoulder
    Arm.add(aim(limb(0.078, 0.25, coat, L), along));
    const Fore = bone((S + 'ForeArm') as RigBone, Arm, 0.27 * s, 0, 0);
    Fore.add(aim(limb(0.07, 0.2, coat, L), along));
    const cuff = ring(0.075, 0.035, fur, 0.2 * s, 0, 0); cuff.rotation.set(0, 0, Math.PI / 2); cuff.rotation.x = 0; cuff.rotation.y = Math.PI / 2; Fore.add(cuff);
    const Hand = bone((S + 'Hand') as RigBone, Fore, 0.25 * s, 0, 0);
    Hand.add(ball(0.15, 0.13, 0.14, skin, 0.05 * s, 0, 0, L));                            // chunky cartoon mitts
    if (s === -1) rHand = Hand;
    if (soldier && s === 1) { const band = ring(0.086, 0.03, 0xb3261e, 0.13, 0, 0); band.rotation.set(0, Math.PI / 2, 0); Arm.add(band); const cl = ball(0.02, 0.09, 0.1, 0x111111, 0.13, 0.06, 0.06); Arm.add(cl); }
    const dir = new THREE.Vector3(LEG_DIR.x * s, LEG_DIR.y, 0);
    const Up = bone((S + 'UpLeg') as RigBone, Hips, 0.1 * w * s, -0.05, 0);
    Up.add(aim(limb(0.09, 0.4, trousers, L), dir));
    const Leg = bone((S + 'Leg') as RigBone, Up, dir.x * 0.43, dir.y * 0.43, 0);
    Leg.add(aim(limb(0.078, 0.38, trousers, L), dir));
    const Foot = bone((S + 'Foot') as RigBone, Leg, dir.x * 0.42, dir.y * 0.42, 0);
    const boot = ball(0.2, 0.16, 0.34, boots, 0, 0, 0.07, L); boot.position.add(dir.clone().multiplyScalar(0.03)); Foot.add(boot);
    Foot.add(ring(0.09, 0.03, fur, dir.x * -0.04, 0.07, 0));                              // fur boot tops
  }
  const setStick = (on: boolean) => {
    if (on && !stick && rHand) {
      stick = grp(-0.06, 0, 0);
      const shaft = tube(0.03, 0.036, 1.15, 0x8a5c34, 0, 0, 0.42, L); shaft.rotation.x = Math.PI / 2; stick.add(shaft);
      stick.add(ball(0.13, 0.13, 0.16, 0x6b4423, 0, 0, 0.98, L));
      rHand.add(stick);
    } else if (!on && stick) { stick.removeFromParent(); stick = null; }
  };
  let blaster: THREE.Object3D | null = null;
  const setBlaster = (on: boolean) => {
    if (on && !blaster && rHand) { blaster = blasterModel(); rHand.add(blaster); }
    else if (!on && blaster) { blaster.removeFromParent(); blaster = null; }
  };
  const aimArms = (k: number) => {
    if (k <= 0) return;
    B.RArm.quaternion.slerp(AIM_R, k); B.LArm.quaternion.slerp(AIM_L, k);
    B.RForeArm.quaternion.slerp(AIM_FORE, k); B.LForeArm.quaternion.slerp(AIM_FORE, k); B.RHand.quaternion.slerp(AIM_FORE, k);
  };
  const setTrophies = (n: number) => {
    trophyHolder.clear();
    for (let i = 0; i < Math.min(n, 5); i++) {
      trophyHolder.add(ball(0.32, 0.05, 0.04, 0xf08a24, 0, -i * 0.065, 0));
      trophyHolder.add(ball(0.2, 0.022, 0.045, 0x1c1410, 0.02, -i * 0.065, 0));
    }
  };
  setTrophies(trophies);
  return { root, hips, bones: B, setStick, setBlaster, aimArms, setTrophies };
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
    const l = grp(x * (o.w / 2 - o.legW / 2), -o.h / 2 + 0.08, z * (o.len / 2 - o.legW * 0.9));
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
        case 'idle': set(0, 0, 0, 0); body.position.y = baseY + Math.sin(t * 2) * 0.012 * o.h * 4; head.rotation.y = Math.sin(t * 0.7) * 0.25; head.rotation.z = Math.sin(t * 0.45) * 0.08; break;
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
const Z_AXIS = new THREE.Vector3(0, 0, 1);
/** a rounded body lying along Z */
function barrel(w: number, h: number, len: number, color: number, o: Opt = {}): THREE.Mesh {
  const r = 0.5, body = Math.max(0.01, len / Math.max(w, h) - 1);
  const g = cached(`bar${body.toFixed(3)}`, () => new THREE.CapsuleGeometry(r, body, 4, 12).rotateX(Math.PI / 2));
  const m = new THREE.Mesh(g, mat(color));
  m.scale.set(w, h, Math.max(w, h));
  return finish(m, new THREE.Vector3(w, h, len), o);
}
/** a stripe wrapped round a body that lies along Z */
function band(w: number, h: number, thick: number, color: number, z: number, y = 0): THREE.Mesh {
  const g = cached('band', () => new THREE.TorusGeometry(0.5, 0.06, 4, 12, Math.PI * 1.15).rotateZ(-Math.PI * 0.075));
  const m = new THREE.Mesh(g, mat(color)); m.scale.set(w * 1.02, h * 1.02, thick / 0.12); m.position.set(0, y, z);
  return m;
}
void X_AXIS; void Z_AXIS;

export function buildTiger(scale = 1, opts: { scar?: boolean; fur?: number } = {}): QuadRig {
  const o: QuadOpts = { len: 1.9, h: 0.62, w: 0.62, leg: 0.56, legW: 0.2 };
  const { rig, body, head, tail } = quad(o);
  const fur = opts.fur ?? (opts.scar ? 0xd9701c : 0xf5912a), black = 0x1f1611, white = 0xfff4e0, L = { line: true };
  body.add(barrel(o.w, o.h, o.len, fur, L));
  body.add(ball(o.w * 0.7, o.h * 0.5, o.len * 0.8, white, 0, -o.h * 0.3, 0));
  for (let i = 0; i < 6; i++) body.add(band(o.w, o.h, 0.075, black, -o.len / 2 + 0.36 + i * 0.25, 0));
  for (const l of rig.legs) {
    const leg = limb(o.legW / 2, o.leg - o.legW * 0.6, fur, L); leg.rotation.x = Math.PI; l.add(leg);
    l.add(ball(o.legW * 1.35, 0.16, o.legW * 1.6, white, 0, -o.leg + 0.08, 0.04, L));
    l.add(ring(o.legW / 2 + 0.005, 0.022, black, 0, -o.leg * 0.4, 0));
  }
  head.add(ball(0.66, 0.6, 0.6, fur, 0, 0.08, 0.2, L));
  head.add(ball(0.3, 0.3, 0.2, fur, 0.3, 0.0, 0.16), ball(0.3, 0.3, 0.2, fur, -0.3, 0.0, 0.16));       // cheek ruffs
  head.add(ball(0.24, 0.2, 0.14, white, 0.3, -0.06, 0.22), ball(0.24, 0.2, 0.14, white, -0.3, -0.06, 0.22));
  head.add(ball(0.36, 0.26, 0.26, white, 0, -0.06, 0.46, L));                                           // muzzle
  head.add(ball(0.13, 0.09, 0.08, 0xd9627a, 0, 0.02, 0.585));                                           // nose
  head.add(ball(0.26, 0.1, 0.16, 0x7a1f24, 0, -0.19, 0.43));                                            // open jaw
  for (const x of [0.085, -0.085]) { const f = cone(0.03, 0.13, 0xffffff, x, -0.2, 0.53); f.rotation.x = Math.PI; head.add(f); }
  for (const s of [1, -1]) {
    const torn = opts.scar && s === 1;
    head.add(ball(0.22, torn ? 0.15 : 0.24, 0.1, fur, 0.24 * s, torn ? 0.36 : 0.4, 0.1, L));           // round ears (his left one is torn)
    head.add(ball(0.12, torn ? 0.08 : 0.14, 0.06, black, 0.24 * s, torn ? 0.36 : 0.4, 0.14));
    const st = ball(0.05, 0.2, 0.06, black, 0.16 * s, 0.3, 0.36); st.rotation.z = -0.5 * s; head.add(st); // forehead stripes
    const brow = limb(0.028, 0.16, black); brow.position.set(0.21 * s, 0.26, 0.44); brow.rotation.z = s * (Math.PI / 2 + 0.55); head.add(brow); // angry brows
  }
  const mkEye = (x: number) => {
    const e = ball(0.15, 0.13, 0.06, 0xffe14a, x, 0.15, 0.455, { glow: true });
    e.add(ball(0.22, 0.85, 0.5, 0x120c08, 0, 0, 0.35, { glow: true }));                                 // slit pupil
    head.add(e); rig.eyes.push(e);
  };
  mkEye(-0.15);
  if (opts.scar) {
    // his left eye (+X) is shut for good, with a pale scar running through it
    head.add(ball(0.15, 0.03, 0.05, black, 0.15, 0.15, 0.46));
    const scar = limb(0.02, 0.4, 0xffe9dc); scar.position.set(0.22, -0.03, 0.47); scar.rotation.z = 0.3; head.add(scar);
  } else mkEye(0.15);
  for (let i = 0; i < 6; i++) tail.add(ball(0.13, 0.13, 0.24, i % 2 ? black : fur, 0, Math.sin(i * 0.5) * 0.06, -0.1 - i * 0.2));
  rig.root.scale.setScalar(scale);
  return rig;
}

export function buildDog(): QuadRig {
  const o: QuadOpts = { len: 1.0, h: 0.36, w: 0.34, leg: 0.42, legW: 0.11, headY: 0.55 };
  const { rig, body, head, tail } = quad(o);
  const tan = 0xd29a4f, black = 0x2a211b, cream = 0xf1dcb6, L = { line: true };
  body.add(barrel(o.w, o.h, o.len, tan, L));
  body.add(ball(o.w * 1.04, o.h * 0.7, o.len * 0.62, black, 0, o.h * 0.2, -0.06));                      // the shepherd's black saddle
  body.add(ball(o.w * 0.8, o.h * 0.6, 0.34, cream, 0, -o.h * 0.12, o.len / 2 - 0.14));                  // chest
  const collar = ring(0.14, 0.03, 0xe0483a, 0, o.h * 0.42, o.len / 2 - 0.03); collar.rotation.x = Math.PI / 2 - 0.9; body.add(collar);
  for (const l of rig.legs) {
    const leg = limb(o.legW / 2, o.leg - o.legW * 0.6, tan, L); leg.rotation.x = Math.PI; l.add(leg);
    l.add(ball(o.legW * 1.4, 0.1, o.legW * 1.7, cream, 0, -o.leg + 0.05, 0.02));
  }
  const neck = limb(0.1, 0.2, tan); neck.position.set(0, -0.06, -0.04); neck.rotation.x = 0.5; head.add(neck);
  head.add(ball(0.3, 0.28, 0.3, tan, 0, 0.2, 0.14, L));
  head.add(ball(0.17, 0.15, 0.26, black, 0, 0.14, 0.34, L));                                             // snout
  head.add(ball(0.07, 0.06, 0.06, 0x0f0c0a, 0, 0.17, 0.47));
  for (const s of [1, -1]) {
    const ear = cone(0.06, 0.2, black, 0.1 * s, 0.4, 0.08); ear.rotation.z = -0.15 * s; head.add(ear);
    head.add(eye(0.075 * s, 0.25, 0.262, 0.036, 0x3a2412));
  }
  const tongue = ball(0.07, 0.03, 0.14, 0xff8fa3, 0, 0.065, 0.42); tongue.rotation.x = 0.4; head.add(tongue);
  for (let i = 0; i < 4; i++) tail.add(ball(0.13 - i * 0.015, 0.13 - i * 0.015, 0.2, i === 3 ? black : tan, 0, i * 0.03, -0.08 - i * 0.15));
  return rig;
}

export function buildBoar(): QuadRig {
  const o: QuadOpts = { len: 1.25, h: 0.66, w: 0.6, leg: 0.34, legW: 0.16, headY: -0.05 };
  const { rig, body, head, tail } = quad(o);
  const hide = 0x7a5540, dark = 0x4a3226, L = { line: true };
  body.add(barrel(o.w, o.h, o.len, hide, L));
  for (let i = 0; i < 6; i++) { const b = cone(0.06, 0.2, dark, 0, o.h / 2 + 0.05, 0.4 - i * 0.17); body.add(b); }   // bristles
  for (const l of rig.legs) { const leg = limb(o.legW / 2, o.leg - o.legW * 0.6, dark, L); leg.rotation.x = Math.PI; l.add(leg); }
  head.add(ball(0.54, 0.52, 0.5, hide, 0, 0, 0.18, L));
  const snout = tube(0.12, 0.14, 0.22, 0xc98a7a, 0, -0.08, 0.5, L); snout.rotation.x = Math.PI / 2; head.add(snout);
  head.add(ball(0.04, 0.05, 0.03, dark, 0.045, -0.08, 0.615), ball(0.04, 0.05, 0.03, dark, -0.045, -0.08, 0.615));
  for (const s of [1, -1]) {
    const tusk = cone(0.035, 0.2, 0xfff6e0, 0.17 * s, -0.04, 0.5); tusk.rotation.z = -0.35 * s; head.add(tusk);
    head.add(ball(0.14, 0.18, 0.06, hide, 0.2 * s, 0.26, 0.1));
    const e = ball(0.1, 0.08, 0.04, 0xff4a3a, 0.14 * s, 0.09, 0.405, { glow: true }); e.add(ball(0.35, 0.6, 0.5, 0x1a0c08, 0, 0, 0.3, { glow: true })); head.add(e); rig.eyes.push(e);
    const brow = limb(0.022, 0.12, dark); brow.position.set(0.19 * s, 0.17, 0.4); brow.rotation.z = s * (Math.PI / 2 + 0.5); head.add(brow);
  }
  const curl = ring(0.05, 0.018, dark, 0, 0.04, -0.06); curl.rotation.x = 0; curl.rotation.y = Math.PI / 2; tail.add(curl);
  return rig;
}

export function buildSnake(): Creature {
  const root = grp(); const segs: THREE.Object3D[] = []; const eyes: THREE.Mesh[] = [];
  const N = 9;
  for (let i = 0; i < N; i++) {
    const s = grp(0, 0.1, 0.55 - i * 0.18);
    const r = 0.2 - i * 0.014;
    s.add(ball(r, r * 0.9, 0.26, i % 2 ? 0x3f9a3a : 0xb7d436, 0, 0, 0, { line: i < 7 }));
    root.add(s); segs.push(s);
  }
  const headG = segs[0];
  headG.add(ball(0.26, 0.2, 0.3, 0x3f9a3a, 0, 0.03, 0.12, { line: true }));
  headG.add(ball(0.03, 0.02, 0.18, 0xe23a4a, 0, -0.02, 0.32));
  for (const x of [0.085, -0.085]) {
    const e = ball(0.09, 0.09, 0.05, 0xffe14a, x, 0.1, 0.2, { glow: true }); e.add(ball(0.3, 0.8, 0.5, 0x120c08, 0, 0, 0.35, { glow: true }));
    headG.add(e); eyes.push(e);
  }
  return {
    root, eyes,
    pose(gait, t) {
      const speed = gait === 'idle' ? 2 : 9, amp = gait === 'idle' ? 0.05 : 0.13;
      for (let i = 0; i < N; i++) {
        segs[i].position.x = Math.sin(t * speed - i * 0.9) * amp * (0.4 + i * 0.12);
        segs[i].position.y = 0.1;
      }
      const rear = gait === 'crouch' ? 0.45 : gait === 'strike' ? 0.2 : gait === 'idle' ? 0.14 : 0.06;
      segs[0].position.y = 0.1 + rear; segs[1].position.y = 0.1 + rear * 0.55; segs[2].position.y = 0.1 + rear * 0.2;
      segs[0].position.z = 0.55 + (gait === 'strike' ? 0.35 : 0);
    },
  };
}

export function buildSpider(): Creature {
  const root = grp(); const eyes: THREE.Mesh[] = [];
  const body = grp(0, 0.36, 0); root.add(body);
  body.add(ball(0.56, 0.44, 0.62, 0x2b2236, 0, 0.02, -0.24, { line: true }));
  body.add(ball(0.36, 0.3, 0.34, 0x3a2f4a, 0, -0.02, 0.18, { line: true }));
  body.add(ball(0.22, 0.1, 0.24, 0xe0483a, 0, 0.2, -0.26));
  for (const [x, y, r] of [[0.085, 0.04, 0.075], [-0.085, 0.04, 0.075], [0.04, 0.12, 0.045], [-0.04, 0.12, 0.045]]) {
    const e = ball(r, r, 0.04, 0xff4a4a, x, y, 0.345, { glow: true }); body.add(e); eyes.push(e);
  }
  const legs: { hip: THREE.Object3D; side: number; i: number }[] = [];
  for (const side of [1, -1]) for (let i = 0; i < 4; i++) {
    const hip = grp(side * 0.16, 0, 0.24 - i * 0.14); hip.rotation.y = side * (0.6 - i * 0.4);
    const upper = limb(0.03, 0.42, 0x2b2236); upper.rotation.z = -side * (Math.PI / 2 - 0.35); hip.add(upper);
    const knee = grp(side * 0.4, 0.15, 0); const lower = limb(0.025, 0.5, 0x2b2236); lower.rotation.z = Math.PI + side * 0.1; knee.add(lower); hip.add(knee);
    body.add(hip); legs.push({ hip, side, i });
  }
  return {
    root, eyes,
    pose(gait, t) {
      const sp = gait === 'idle' ? 0 : 16;
      for (const l of legs) l.hip.rotation.y = l.side * (0.6 - l.i * 0.4) + Math.sin(t * sp + l.i * 1.6 + (l.side > 0 ? 0 : Math.PI)) * 0.3;
      body.position.y = 0.36 + (gait === 'crouch' ? -0.12 : gait === 'strike' ? 0.12 : Math.sin(t * 3) * 0.015);
      body.rotation.x = gait === 'crouch' ? -0.35 : gait === 'strike' ? 0.3 : 0;
    },
  };
}
