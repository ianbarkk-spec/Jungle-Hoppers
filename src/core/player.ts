import { moveAndCollide, boxHits } from './collision';
import type { AttackState } from './combat';
import { clamp, pointInAABB, v3, type AABB, type PlayerInput, type Vec3 } from './types';

export type PlayerMode = 'ground' | 'air' | 'climb' | 'swing' | 'swim' | 'slide' | 'down';
export type Vine = { anchor: Vec3; length: number };
export type Terrain = { solids: AABB[]; water: AABB[]; climbables: AABB[]; vines: Vine[] };
export type PlayerState = {
  id: string; pos: Vec3; vel: Vec3; yaw: number; mode: PlayerMode;
  hopCharge: number; hearts: number; invuln: number; attack: AttackState | null;
  weapon: 'fists' | 'stick'; anim: string; animTime: number; swingVine: number; checkpoint: number;
  // bookkeeping
  hopHeld: boolean; slideHeld: boolean; attackHeld: boolean; attackHoldT: number; comboT: number;
  attackQueued: boolean; attackComboNext: number; charging: boolean; slideT: number; landT: number; hurtT: number; regrabT: number; reviveT: number; grabbing: boolean; dogHeld: boolean; vaultT: number; surfaceT: number;
  hopBuf: number; coyote: number; hopActive: boolean; hopY: number; landHard: number;
  // wooden blaster
  hasBlaster: boolean; ammo: number; fireCd: number; reloadT: number; aimT: number; shotsFired: number;
};

export const TUNING = {
  run: 6, gravity: 25, hopMin: 1.2, hopMax: 2.8, hopChargeTime: 0.6,
  slideSpeed: 9, slideTime: 0.6, swim: 3.5, climb: 2.5, maxDt: 0.05,
  halfExtents: v3(0.35, 0.9, 0.35),
  accel: 40, airAccel: 22, hopBuffer: 0.12, coyote: 0.1, stepHeight: 0.45, height: 1.8, vineGrab: 1.5, vineThrow: 8.5, vineThrowUp: 6.5, swimHop: 2.0,
} as const;

const SLIDE_HALF = v3(0.35, 0.45, 0.35);

export function createPlayer(id: string, spawn: Vec3): PlayerState {
  return {
    id, pos: { ...spawn }, vel: v3(0, 0, 0), yaw: Math.PI, mode: 'air', hopCharge: 0, hearts: 5, invuln: 0, attack: null,
    weapon: 'fists', anim: 'idle', animTime: 0, swingVine: -1, checkpoint: 0,
    hopHeld: false, slideHeld: false, attackHeld: false, attackHoldT: 0, comboT: 0, attackQueued: false, attackComboNext: 0,
    charging: false, slideT: 0, landT: 0, hurtT: 0, regrabT: 0, reviveT: 0, grabbing: false, dogHeld: false, vaultT: 0, surfaceT: 0,
    hopBuf: 0, coyote: 0, hopActive: false, hopY: 0, landHard: 0,
    hasBlaster: false, ammo: 12, fireCd: 0, reloadT: 0, aimT: 0, shotsFired: 0,
  };
}

function hopVelocity(height: number): number { return Math.sqrt(2 * TUNING.gravity * height); }

function waterAt(p: Vec3, t: Terrain): AABB | null {
  const c = v3(p.x, p.y + 0.9, p.z);
  for (const w of t.water) if (pointInAABB(c, w)) return w;
  return null;
}
function climbableAt(p: Vec3, t: Terrain): AABB | null {
  const c = v3(p.x, p.y + 0.9, p.z);
  for (const w of t.climbables) if (pointInAABB(c, w)) return w;
  return null;
}

/** turn toward whichever side has a wall right next to the player */
function faceWall(p: PlayerState, t: Terrain) {
  const c = v3(p.pos.x, p.pos.y + TUNING.halfExtents.y + 0.05, p.pos.z);
  for (const reach of [0.3, 0.6, 1.0]) {
    for (const [dx, dz] of [[Math.sin(p.yaw), Math.cos(p.yaw)], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (boxHits(v3(c.x + dx * reach, c.y, c.z + dz * reach), TUNING.halfExtents, t.solids)) { p.yaw = Math.atan2(dx, dz); return; }
    }
  }
}

function moveBody(p: PlayerState, dt: number, t: Terrain, half: Vec3, step: number) {
  const centre = v3(p.pos.x, p.pos.y + half.y, p.pos.z);
  const r = moveAndCollide(centre, half, v3(p.vel.x * dt, p.vel.y * dt, p.vel.z * dt), t.solids, step);
  p.pos.x = r.pos.x; p.pos.y = r.pos.y - half.y; p.pos.z = r.pos.z;
  return r;
}

function setAnim(p: PlayerState, name: string, dt: number, advance = true) {
  if (p.anim !== name) { p.anim = name; p.animTime = 0; } else if (advance) p.animTime += dt;
}

/** desired horizontal direction in world space from stick + camera yaw; camera at yaw 0 looks down -Z */
export function wishDir(input: PlayerInput): { x: number; z: number; mag: number } {
  const s = Math.sin(input.camYaw), c = Math.cos(input.camYaw);
  let x = input.moveX * c - input.moveZ * s;
  let z = -input.moveX * s - input.moveZ * c;
  const mag = Math.min(1, Math.hypot(x, z));
  if (mag > 1e-4) { const l = Math.hypot(x, z); x /= l; z /= l; }
  return { x, z, mag };
}

function approach(p: PlayerState, tx: number, tz: number, accel: number, dt: number) {
  const dx = tx - p.vel.x, dz = tz - p.vel.z;
  const d = Math.hypot(dx, dz), m = accel * dt;
  if (d <= m) { p.vel.x = tx; p.vel.z = tz; } else { p.vel.x += dx / d * m; p.vel.z += dz / d * m; }
}

export function stepPlayer(p: PlayerState, input: PlayerInput, dtIn: number, t: Terrain): void {
  const dt = clamp(dtIn, 0, TUNING.maxDt);
  const hopPressed = input.hop && !p.hopHeld;
  const hopReleased = !input.hop && p.hopHeld;
  const slidePressed = input.slide && !p.slideHeld;
  p.hopHeld = input.hop; p.slideHeld = input.slide; p.grabbing = input.grab;
  p.invuln = Math.max(0, p.invuln - dt);
  p.landT = Math.max(0, p.landT - dt);
  p.hurtT = Math.max(0, p.hurtT - dt);
  p.regrabT = Math.max(0, p.regrabT - dt);
  const w = wishDir(input);

  if (p.mode === 'down') {
    p.charging = false; p.hopCharge = 0;
    p.vel.x = 0; p.vel.z = 0;
    if (!waterAt(p.pos, t)) p.vel.y -= TUNING.gravity * dt; else p.vel.y = 0;
    const r = moveBody(p, dt, t, TUNING.halfExtents, 0);
    if (r.onGround) p.vel.y = 0;
    setAnim(p, 'down', dt);
    return;
  }

  // ---- swing
  if (p.mode === 'swing') {
    const vine = t.vines[p.swingVine];
    if (!vine || hopPressed) {
      p.mode = 'air'; p.swingVine = -1; p.regrabT = 0.6;
      // let go: thrown forward (toward the stick, or the way you face) and up
      const dx = w.mag > 0.2 ? w.x : Math.sin(p.yaw), dz = w.mag > 0.2 ? w.z : Math.cos(p.yaw);
      const sp = Math.max(Math.hypot(p.vel.x, p.vel.z), TUNING.vineThrow);
      p.vel.x = dx * sp; p.vel.z = dz * sp; p.vel.y = Math.max(p.vel.y, TUNING.vineThrowUp);
      p.yaw = Math.atan2(dx, dz);
      setAnim(p, 'hopAir', dt);
      return;
    }
    p.vel.y -= TUNING.gravity * dt;
    p.vel.x += w.x * w.mag * 6 * dt; p.vel.z += w.z * w.mag * 6 * dt; // pump
    let hx = p.pos.x + p.vel.x * dt, hy = p.pos.y + TUNING.height + p.vel.y * dt, hz = p.pos.z + p.vel.z * dt;
    let rx = hx - vine.anchor.x, ry = hy - vine.anchor.y, rz = hz - vine.anchor.z;
    const l = Math.hypot(rx, ry, rz) || 1;
    rx /= l; ry /= l; rz /= l;
    hx = vine.anchor.x + rx * vine.length; hy = vine.anchor.y + ry * vine.length; hz = vine.anchor.z + rz * vine.length;
    const vr = p.vel.x * rx + p.vel.y * ry + p.vel.z * rz; // remove radial velocity
    p.vel.x -= vr * rx; p.vel.y -= vr * ry; p.vel.z -= vr * rz;
    p.pos.x = hx; p.pos.y = hy - TUNING.height; p.pos.z = hz;
    if (Math.hypot(p.vel.x, p.vel.z) > 0.5) p.yaw = Math.atan2(p.vel.x, p.vel.z);
    setAnim(p, 'swingHang', dt);
    return;
  }

  // ---- climb
  if (p.mode === 'climb') {
    const c = climbableAt(p.pos, t);
    if (hopPressed) {
      p.mode = 'air'; p.regrabT = 0.4;
      p.vel.x = -Math.sin(p.yaw) * 4; p.vel.z = -Math.cos(p.yaw) * 4; p.vel.y = hopVelocity(TUNING.hopMin);
      p.yaw += Math.PI;
      setAnim(p, 'hopAir', dt);
      return;
    }
    if (!c) {
      // reached the top: vault forward onto the ledge (the stick is ignored for a moment so the vault always lands)
      p.mode = 'air'; p.regrabT = 0.4; p.vaultT = 0.45;
      p.vel.x = Math.sin(p.yaw) * 3.5; p.vel.z = Math.cos(p.yaw) * 3.5; p.vel.y = 5;
      setAnim(p, 'hopAir', dt);
      return;
    }
    p.vel.x = 0; p.vel.z = 0; p.vel.y = input.moveZ * TUNING.climb;
    const r = moveBody(p, dt, t, TUNING.halfExtents, 0);
    if (r.onGround && input.moveZ < -0.2) { p.mode = 'ground'; p.regrabT = 0.4; }
    setAnim(p, 'climb', dt, Math.abs(input.moveZ) > 0.1);
    return;
  }

  // ---- swim
  const water = waterAt(p.pos, t);
  if (p.mode === 'swim') {
    if (!water) { p.mode = 'air'; }
    else {
      const floatY = water.max.y - 1.3;
      // roots and ladders that reach into the water can be grabbed by swimming into them
      if (p.regrabT <= 0 && (input.grab || w.mag > 0.3) && climbableAt(p.pos, t)) {
        p.mode = 'climb'; p.vel = v3(0, 0, 0);
        faceWall(p, t);
        setAnim(p, 'climb', dt);
        return;
      }
      // a fresh tap at the surface jumps out; so does simply holding HOP while pushing the stick (nobody should get stuck in a pond)
      p.surfaceT = input.hop && p.pos.y >= floatY - 0.05 && w.mag > 0.3 ? p.surfaceT + dt : 0;
      if ((hopPressed || p.surfaceT > 0.35) && p.pos.y >= floatY - 0.25) {
        p.surfaceT = 0;
        p.mode = 'air'; p.vel.y = hopVelocity(TUNING.swimHop);
        p.vel.x = w.x * w.mag * TUNING.run * 0.7; p.vel.z = w.z * w.mag * TUNING.run * 0.7;
        setAnim(p, 'hopAir', dt);
        return;
      }
      approach(p, w.x * w.mag * TUNING.swim, w.z * w.mag * TUNING.swim, 12, dt);
      let vy = 0;
      if (input.hop) vy = TUNING.swim; else if (input.slide) vy = -TUNING.swim; else if (p.pos.y < floatY - 0.02) vy = 1;
      if (vy > 0 && p.pos.y + vy * dt > floatY) vy = Math.max(0, (floatY - p.pos.y) / Math.max(dt, 1e-6));
      p.vel.y = vy;
      moveBody(p, dt, t, TUNING.halfExtents, TUNING.stepHeight);
      if (w.mag > 0.1) p.yaw = Math.atan2(w.x, w.z);
      setAnim(p, 'swim', dt);
      return;
    }
  } else if (water && p.vel.y <= 0.5) {
    p.mode = 'swim'; p.charging = false; p.hopCharge = 0; p.slideT = 0;
    p.vel.x *= 0.5; p.vel.z *= 0.5; p.vel.y = 0;
    setAnim(p, 'swim', dt);
    return;
  }

  // ---- slide
  if (p.mode === 'slide') {
    p.slideT -= dt;
    const dirx = Math.sin(p.yaw), dirz = Math.cos(p.yaw);
    const forced = p.slideT <= 0;
    const sp = forced ? TUNING.slideSpeed * 0.5 : TUNING.slideSpeed;
    p.vel.x = dirx * sp; p.vel.z = dirz * sp;
    p.vel.y -= TUNING.gravity * dt;
    const r = moveBody(p, dt, t, SLIDE_HALF, 0.2);
    if (r.onGround) p.vel.y = 0;
    if (forced) {
      const stand = v3(p.pos.x, p.pos.y + TUNING.halfExtents.y + 0.01, p.pos.z);
      if (!boxHits(stand, TUNING.halfExtents, t.solids)) p.mode = r.onGround ? 'ground' : 'air';
      else if (r.hitWall) { p.yaw += Math.PI; } // dead end: turn round rather than get stuck
    }
    setAnim(p, 'slide', dt);
    return;
  }

  // ---- ground / air
  const attacking = !!p.attack;
  const onGround = p.mode === 'ground';
  let speed = TUNING.run;
  if (attacking) speed *= 0.3;
  p.vaultT = Math.max(0, p.vaultT - dt);
  if (p.vaultT <= 0 || onGround) {
    approach(p, w.x * w.mag * speed, w.z * w.mag * speed, onGround ? TUNING.accel : TUNING.airAccel, dt);
    if (w.mag > 0.1 && !attacking && p.aimT <= 0) p.yaw = Math.atan2(w.x, w.z);   // while shooting you keep facing your aim and strafe
  }

  // ---- the hop: instant on press, higher the longer the button is held
  // Forgiving on both sides: a press up to 0.12 s before landing still hops on touchdown,
  // and a press up to 0.1 s after running off an edge still counts.
  p.hopBuf = hopPressed ? TUNING.hopBuffer : Math.max(0, p.hopBuf - dt);
  p.coyote = onGround ? TUNING.coyote : Math.max(0, p.coyote - dt);
  if (p.hopBuf > 0 && p.coyote > 0) {
    p.vel.y = hopVelocity(TUNING.hopMax);
    p.mode = 'air'; p.hopBuf = 0; p.coyote = 0;
    p.hopActive = true; p.hopY = p.pos.y; p.landT = 0;
  }
  if (p.hopActive) {
    if (p.vel.y <= 0 || p.mode !== 'air') p.hopActive = false;
    else if (!input.hop) {
      // let go early: ease off to a short hop (never below the minimum height, never a hard stop)
      const risen = p.pos.y - p.hopY;
      p.vel.y = Math.min(p.vel.y, risen < TUNING.hopMin ? hopVelocity(TUNING.hopMin - risen) : p.vel.y * 0.5);
      p.hopActive = false;
    }
  }
  if (p.mode === 'ground' && slidePressed) {
    p.attack = null; p.attackQueued = false; // a slide is the dodge: it cancels a swing
    p.mode = 'slide'; p.slideT = TUNING.slideTime;
    if (w.mag > 0.1) p.yaw = Math.atan2(w.x, w.z);
    setAnim(p, 'slide', dt);
    return;
  }

  // grabs
  if (p.regrabT <= 0) {
    if ((input.grab || p.mode === 'air') && climbableAt(p.pos, t)) {
      p.mode = 'climb'; p.vel = v3(0, 0, 0); p.charging = false; p.attack = null;
      faceWall(p, t);
      setAnim(p, 'climb', dt);
      return;
    }
    if (p.mode === 'air') {
      for (let i = 0; i < t.vines.length; i++) {
        const v = t.vines[i];
        const ex = v.anchor.x, ey = v.anchor.y - v.length, ez = v.anchor.z;
        const hx = p.pos.x, hy = p.pos.y + TUNING.height, hz = p.pos.z;
        // near the hanging end, or anywhere along the lower half of the vine
        const near = Math.hypot(hx - ex, hy - ey, hz - ez) < TUNING.vineGrab ||
          (Math.hypot(hx - ex, hz - ez) < 0.8 && hy > ey && hy < ey + v.length * 0.5);
        if (near) {
          p.mode = 'swing'; p.swingVine = i; p.attack = null;
          let rx = hx - v.anchor.x, ry = hy - v.anchor.y, rz = hz - v.anchor.z;
          const l = Math.hypot(rx, ry, rz) || 1;
          rx /= l; ry /= l; rz /= l;
          p.pos.x = v.anchor.x + rx * v.length; p.pos.y = v.anchor.y + ry * v.length - TUNING.height; p.pos.z = v.anchor.z + rz * v.length;
          const vr = p.vel.x * rx + p.vel.y * ry + p.vel.z * rz;
          p.vel.x -= vr * rx; p.vel.y -= vr * ry; p.vel.z -= vr * rz;
          // carry a little extra speed so a running hop makes it across
          const hs = Math.hypot(p.vel.x, p.vel.z);
          if (hs > 0.1 && hs < 7) { p.vel.x *= 7 / hs; p.vel.z *= 7 / hs; }
          setAnim(p, 'swingHang', dt);
          return;
        }
      }
    }
  }

  p.vel.y -= TUNING.gravity * dt;
  const wasAir = p.mode === 'air';
  const fallSpeed = p.vel.y;
  const r = moveBody(p, dt, t, TUNING.halfExtents, onGround ? TUNING.stepHeight : 0);
  if (r.hitCeiling && p.vel.y > 0) p.vel.y = 0;
  if (r.onGround && p.vel.y <= 0) {
    p.vel.y = 0;
    if (wasAir) { p.mode = 'ground'; p.hopActive = false; p.landT = fallSpeed < -4 ? 0.22 : 0.1; p.landHard = Math.min(1, -fallSpeed / 14); }
  } else if (!r.onGround && p.mode === 'ground') {
    if (p.vel.y < -1.5) p.mode = 'air'; // walked off an edge (stair-sized drops are absorbed next frame)
  }

  if (p.attack) setAnim(p, p.attack.kind, dt);
  else if (p.hurtT > 0) setAnim(p, 'hurt', dt);
  else if (p.mode === 'air') setAnim(p, 'hopAir', dt);
  else if (p.landT > 0 && Math.hypot(p.vel.x, p.vel.z) < 2.5) setAnim(p, 'land', dt);   // on the run, landing flows straight back into the stride
  else {
    const hs = Math.hypot(p.vel.x, p.vel.z);
    setAnim(p, hs > 3.5 ? 'run' : hs > 0.3 ? 'walk' : 'idle', dt);
  }
}
