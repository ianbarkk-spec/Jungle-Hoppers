import * as THREE from 'three';
import { ATTACKS } from '../core/combat';
import type { EnemyState } from '../core/enemy';
import type { LevelDef } from '../core/level';
import { TUNING, type PlayerState } from '../core/player';
import type { Appearance } from '../core/save';
import { pointInAABB, type Vec3 } from '../core/types';
import type { World, WorldEvent } from '../core/world';
import { Animator, type AnimFile } from './animator';
import { ball, buildBoar, buildDog, buildHuman, buildSnake, buildSpider, buildTiger, bx, cone, mat, tube, HIP_HEIGHT, OUTLINE, type Creature, type Gait, type HumanRig, type QuadRig } from './toon';
import { buildLevel } from './levelBuilder';

const BRIGHT_FOG = new THREE.Color(0xbfeeea), DARK_FOG = new THREE.Color(0x060a12);
const UNIT = new THREE.BoxGeometry(1, 1, 1);
const lerpAngle = (a: number, b: number, k: number) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * k; };

type PlayerView = { rig: HumanRig; anim: Animator; appearance: Appearance; trophies: number; seen: boolean; lastY: number; vy: number; mode: string; squash: number; stretch: number; aim: number; shots: number };
type Tracer = { pos: THREE.Vector3; vel: THREE.Vector3; life: number };
type EnemyView = { c: Creature; kind: string; t: number; lastAI: string };
type Particle = { m: THREE.Mesh; v: THREE.Vector3; life: number; spin: THREE.Vector3 };

export class View {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(62, 1, 0.1, 400);
  readonly renderer: THREE.WebGLRenderer;
  private def!: LevelDef;
  private levelRoot: THREE.Group | null = null;
  private pelletsMade = false;
  private bossScale = 2.4;
  private bright = new THREE.Color(0xbfeeea);
  private animFile: AnimFile;
  private hemi: THREE.HemisphereLight;
  private sun: THREE.DirectionalLight;
  private torch: THREE.PointLight;
  private players = new Map<string, PlayerView>();
  private appearances = new Map<string, { a: Appearance; trophies: number }>();
  private dogs = new Map<string, QuadRig>();
  private enemies = new Map<string, EnemyView>();
  private boss!: QuadRig;
  private bossT = 0; private bossAI = '';
  private bugs!: THREE.InstancedMesh;
  private relics: THREE.Group[] = [];
  private hearts: THREE.Object3D[] = [];
  private weapons: THREE.Object3D[] = [];
  private flags: THREE.Mesh[] = [];
  private vines: THREE.Mesh[] = [];
  private gateMeshes: THREE.Group[] = [];
  private pellets!: THREE.InstancedMesh;
  private tracers: Tracer[] = [];   // pellets fired by teammates, drawn for show only
  private particles: Particle[] = [];
  private dark = 0;
  private shake = 0;
  private time = 0;
  private camPos = new THREE.Vector3();
  private camReady = false;
  private solids: { min: Vec3; max: Vec3 }[] = [];
  private props: THREE.Group[] = [];
  private focus = new THREE.Vector3();
  /** menu and Change Look: bring the camera in close to Hopper */
  closeUp = false;

  constructor(canvas: HTMLCanvasElement, def: LevelDef, anim: AnimFile) {
    this.animFile = anim;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene.background = BRIGHT_FOG.clone();
    this.scene.fog = new THREE.Fog(BRIGHT_FOG.getHex(), 28, 95);
    this.hemi = new THREE.HemisphereLight(0xeaf8ff, 0x6a7a4a, 1.35);
    this.sun = new THREE.DirectionalLight(0xfff4d6, 2.1);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    const sc = this.sun.shadow.camera; sc.left = -28; sc.right = 28; sc.top = 28; sc.bottom = -28; sc.near = 1; sc.far = 90;
    this.sun.shadow.bias = -0.0015;
    this.torch = new THREE.PointLight(0xffe2b8, 0, 16, 1.6);
    this.scene.add(this.hemi, this.sun, this.sun.target, this.torch);
    this.loadLevel(def);
    this.resize();
  }

  /** throw away the current level's scenery and build another */
  loadLevel(def: LevelDef): void {
    if (this.levelRoot) {
      this.levelRoot.removeFromParent();
      this.levelRoot.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && (m.userData.own || (m as THREE.InstancedMesh).isInstancedMesh)) m.geometry.dispose(); });
    }
    for (const pv of this.players.values()) pv.rig.root.removeFromParent();
    for (const d of this.dogs.values()) d.root.removeFromParent();
    for (const e of this.enemies.values()) e.c.root.removeFromParent();
    for (const p of this.particles) p.m.removeFromParent();
    this.players.clear(); this.dogs.clear(); this.enemies.clear(); this.particles = []; this.tracers = [];
    this.relics = []; this.hearts = []; this.weapons = []; this.flags = []; this.vines = []; this.gateMeshes = [];
    this.def = def; this.camReady = false; this.dark = 0; this.bossAI = '';
    const root = this.levelRoot = new THREE.Group();
    this.scene.add(root);
    this.bright.setHex(def.theme?.fog ?? 0xbfeeea);
    const levelGroup = buildLevel(def);
    this.props = levelGroup.userData.props as THREE.Group[];
    root.add(levelGroup);
    this.solids = def.blocks.filter(b => b.solid !== false);

    // glow-bugs
    this.bugs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.6, 8, 6), new THREE.MeshBasicMaterial({ color: 0xe6ff6a, fog: false }), Math.max(1, def.glowbugs.length));
    this.bugs.frustumCulled = false;
    root.add(this.bugs);
    // relics: a golden tiger tooth on a little stand
    for (const r of def.relics) {
      const g = new THREE.Group(); g.position.set(r.x, r.y, r.z);
      const tooth = cone(0.17, 0.62, 0xffc93c, 0, 0.2, 0, { glow: true }); tooth.rotation.z = Math.PI + 0.15;
      g.add(tooth, ball(0.34, 0.2, 0.34, 0xffe680, 0, 0.52, 0, { glow: true }), tube(0.24, 0.28, 0.1, 0x9a7422, 0, -0.2, 0));
      root.add(g); this.relics.push(g);
    }
    for (const h of def.heartPickups) {
      const g = new THREE.Group(); g.position.set(h.x, h.y, h.z);
      const tip = cone(0.2, 0.3, 0xff3b4e, 0, -0.1, 0, { glow: true }); tip.rotation.x = Math.PI; tip.scale.z = 0.2;
      g.add(ball(0.24, 0.24, 0.18, 0xff3b4e, -0.1, 0.1, 0, { glow: true }), ball(0.24, 0.24, 0.18, 0xff3b4e, 0.1, 0.1, 0, { glow: true }), tip);
      root.add(g); this.hearts.push(g);
    }
    for (const w of def.weaponPickups) {
      const g = new THREE.Group(); g.position.set(w.pos.x, w.pos.y, w.pos.z);
      if (w.weapon === 'blaster') {
        // a supply crate stamped with the claw, and a blaster floating above it
        g.add(ball(1.0, 0.7, 0.8, 0x8a5c34, 0, -0.25, 0, { line: true }), ball(0.5, 0.5, 0.05, 0xb3261e, 0, -0.25, 0.4));
        const b = tube(0.05, 0.06, 0.9, 0xb9834f, 0, 0.55, 0); b.rotation.z = Math.PI / 2; g.add(b, ball(0.3, 0.14, 0.09, 0x6b4423, 0.4, 0.5, 0), ball(0.9, 0.06, 0.9, 0xfff2a8, 0, 0.1, 0, { glow: true }));
      } else {
      const s = tube(0.035, 0.045, 1.15, 0x8a5c34, 0, 0.2, 0); s.rotation.z = 0.5; g.add(s, ball(0.7, 0.06, 0.7, 0xfff2a8, 0, -0.45, 0, { glow: true }));
      }
      root.add(g); this.weapons.push(g);
    }
    def.checkpoints.forEach((c, i) => {
      if (i === 0) return;
      const g = new THREE.Group(); g.position.set(c.x - 2.2, c.y, c.z);
      g.add(tube(0.08, 0.11, 2.4, 0x7a4c2a, 0, 1.2, 0), ball(0.34, 0.34, 0.34, 0xfff3dc, 0, 2.5, 0));
      const f = ball(0.8, 0.5, 0.06, 0x9a3030, 0.46, 2.0, 0); g.add(f); this.flags.push(f);
      root.add(g);
    });
    for (const v of def.vines) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 1, 8), mat(0x4f9a3a)); m.scale.set(0.13, 1, 0.13);
      const tip = ball(4.5, 0.45 / v.length, 4.5, 0x6cc85a, 0, -0.5, 0); m.add(tip);
      root.add(m); this.vines.push(m);
    }
    if (!this.pelletsMade) { this.pelletsMade = true;
    this.pellets = new THREE.InstancedMesh(new THREE.SphereGeometry(0.5, 6, 5), new THREE.MeshBasicMaterial({ color: 0xffffff }), 160);
    this.pellets.frustumCulled = false; this.pellets.count = 0;
    this.scene.add(this.pellets); }
    // tiger traps: a wall of sharpened stakes with the regime's claw banner
    for (const gt of def.gates) {
      const g = new THREE.Group();
      const w = gt.box.max.x - gt.box.min.x, h = gt.box.max.y - gt.box.min.y, zc = (gt.box.min.z + gt.box.max.z) / 2;
      const n = Math.max(3, Math.round(w / 0.9));
      for (let i = 0; i < n; i++) {
        const x = gt.box.min.x + (i + 0.5) * w / n;
        const hh = h * (0.8 + ((i * 37) % 10) / 50);
        g.add(tube(0.13, 0.17, hh, 0x7a4c2a, x, gt.box.min.y + hh / 2, zc));
        g.add(cone(0.15, 0.5, 0xe8dcc0, x, gt.box.min.y + hh + 0.22, zc));
      }
      for (const yy of [0.3, 0.7]) { const bar = tube(0.08, 0.08, w, 0x5a3820, (gt.box.min.x + gt.box.max.x) / 2, gt.box.min.y + h * yy, zc + 0.16); bar.rotation.z = Math.PI / 2; g.add(bar); }
      const cx = (gt.box.min.x + gt.box.max.x) / 2, by = gt.box.min.y + h * 0.62;
      g.add(ball(1.5, 1.9, 0.08, 0xb3261e, cx, by, zc + 0.3));
      for (let i = -1; i <= 1; i++) { const c = ball(0.13, 1.1, 0.1, 0x111111, cx + i * 0.3, by, zc + 0.34); c.rotation.z = 0.28; g.add(c); }
      root.add(g); this.gateMeshes.push(g);
    }
    const bc = def.boss;
    this.bossScale = bc?.scale ?? 2.4;
    this.boss = buildTiger(this.bossScale, { scar: bc ? bc.scar : true, fur: bc?.fur });
    this.boss.root.position.set(def.bossSpawn.x, def.bossSpawn.y, def.bossSpawn.z);
    root.add(this.boss.root);
    for (const e of this.boss.eyes) (e.material as THREE.MeshBasicMaterial).fog = false;
  }

  setAppearance(id: string, a: Appearance, trophies = 0): void {
    this.appearances.set(id, { a, trophies });
    const pv = this.players.get(id);
    if (pv) { pv.rig.root.removeFromParent(); this.players.delete(id); }
  }

  resize(): void {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / Math.max(1, h);
    // keep the horizontal view sensible on very wide phones
    this.camera.fov = this.camera.aspect > 2 ? 52 : 62;
    this.camera.updateProjectionMatrix();
  }

  private playerView(p: PlayerState): PlayerView {
    let pv = this.players.get(p.id);
    if (!pv) {
      const ap = this.appearances.get(p.id) ?? { a: { skin: 0, hair: 0, hairColor: 0, coat: this.players.size % 6, body: 1 }, trophies: 0 };
      const rig = buildHuman(ap.a, ap.trophies);
      pv = { rig, anim: new Animator(this.animFile, rig.bones), appearance: ap.a, trophies: ap.trophies, seen: false, lastY: p.pos.y, vy: 0, mode: p.mode, squash: 0, stretch: 1, aim: 0, shots: p.shotsFired };
      this.levelRoot!.add(rig.root);
      this.players.set(p.id, pv);
    }
    return pv;
  }

  private syncPlayer(p: PlayerState, dt: number, local: boolean) {
    const pv = this.playerView(p);
    const r = pv.rig.root;
    const k = local || !pv.seen ? 1 : 1 - Math.exp(-dt * 14);
    r.position.x += (p.pos.x - r.position.x) * k; r.position.y += (p.pos.y - r.position.y) * k; r.position.z += (p.pos.z - r.position.z) * k;
    r.rotation.y = pv.seen ? lerpAngle(r.rotation.y, p.yaw, 1 - Math.exp(-dt * 16)) : p.yaw;
    pv.seen = true;
    const aiming = p.hasBlaster && p.aimT > 0 && !p.attack && (p.mode === 'ground' || p.mode === 'air');
    pv.aim += ((aiming ? 1 : 0) - pv.aim) * Math.min(1, dt * 16);
    pv.rig.setBlaster(p.hasBlaster && pv.aim > 0.05);
    pv.rig.setStick(p.weapon === 'stick' && pv.aim <= 0.05);
    if (!local && p.shotsFired > pv.shots) {
      // a teammate fired: show a pellet leaving their blaster
      const d = new THREE.Vector3(Math.sin(p.yaw), 0, Math.cos(p.yaw));
      this.tracers.push({ pos: new THREE.Vector3(p.pos.x, p.pos.y + 1.3, p.pos.z).addScaledVector(d, 0.7), vel: d.multiplyScalar(55), life: 0.5 });
    }
    pv.shots = p.shotsFired;
    // which clip, and where in it
    let clip = p.anim, time = p.animTime;
    if (p.attack) { clip = p.attack.kind; time = p.attack.t / ATTACKS[p.attack.kind].duration * pv.anim.duration(clip); }
    else if (p.mode === 'air') {
      // the airborne pose follows the arc: reaching up on the way up, legs coming down to meet the ground
      const v0 = 11.8; clip = 'hopAir'; time = Math.max(0, Math.min(1, (v0 - pv.vy) / (2 * v0))) * pv.anim.duration('hopAir');
    }
    else if (clip === 'slide') { clip = 'idle'; time = 0; }
    else if (clip === 'run') time *= 1.15;
    pv.anim.pose(clip, time, dt);
    pv.rig.aimArms(pv.aim);
    const hips = pv.rig.hips;
    let tilt = 0, hipY = HIP_HEIGHT * (1 + pv.anim.rootY);
    if (p.mode === 'slide') { tilt = -1.3; hipY = 0.3; }
    else if (p.mode === 'swim') { tilt = 1.15; hipY = 1.0; }
    const kk = 1 - Math.exp(-dt * 16);
    hips.rotation.x += (tilt - hips.rotation.x) * kk;
    hips.position.y += (hipY - hips.position.y) * (p.mode === 'slide' || p.mode === 'swim' ? kk : 1);
    r.visible = !(p.invuln > 0 && p.mode !== 'down' && Math.floor(this.time * 14) % 2 === 0);
    // cartoon squash and stretch, worked out from how the body is actually moving (so teammates get it too)
    const vyNow = (p.pos.y - pv.lastY) / Math.max(dt, 1e-3); pv.lastY = p.pos.y;
    if (Math.abs(vyNow) < 40) pv.vy += (vyNow - pv.vy) * Math.min(1, dt * 25);
    if (pv.mode !== p.mode) {
      if (p.mode === 'air' && pv.mode === 'ground' && pv.vy > 3) this.burst({ x: p.pos.x, y: p.pos.y - 0.3, z: p.pos.z }, 0xf3ecd8, 5, 0.13, 2.4);
      if (p.mode === 'ground' && pv.mode === 'air') { pv.squash = Math.min(1, Math.max(0.25, -pv.vy / 13)); this.burst({ x: p.pos.x, y: p.pos.y - 0.3, z: p.pos.z }, 0xf3ecd8, 4 + Math.round(pv.squash * 5), 0.13, 2 + pv.squash * 2); }
      pv.mode = p.mode;
    }
    pv.squash = Math.max(0, pv.squash - dt * 5.5);
    const want = p.mode === 'air' ? 1 + Math.max(-0.08, Math.min(0.14, pv.vy * 0.013)) : 1 - 0.24 * pv.squash;
    pv.stretch += (want - pv.stretch) * Math.min(1, dt * 22);
    const wide = 1 / Math.sqrt(pv.stretch);
    r.scale.set(wide, pv.stretch, wide);
  }

  private enemyGait(e: EnemyState): Gait {
    switch (e.ai) {
      case 'chase': return e.kind === 'tiger' ? 'run' : 'walk';
      case 'windup': return 'crouch';
      case 'aim': return 'crouch';
      case 'strike': return e.kind === 'boar' ? 'run' : 'strike';
      default: return e.returning ? 'walk' : 'idle';
    }
  }

  /** a tiger trooper: the human skeleton and motion capture, dressed as one of the Tyrant's soldiers */
  private buildSoldier(): Creature {
    const rig = buildHuman({ skin: 0, hair: 1, hairColor: 0, coat: 0, body: 1 }, 0, true);
    const anim = new Animator(this.animFile, rig.bones);
    rig.setBlaster(true);
    // there can be a dozen troopers on screen: they go without outlines so a phone can keep up
    const lines: THREE.Object3D[] = [];
    rig.root.traverse(o => { if ((o as THREE.Mesh).material === OUTLINE) lines.push(o); });
    for (const o of lines) o.removeFromParent();
    let aim = 0, last = 0;
    return {
      root: rig.root, eyes: [],
      pose: (gait, t) => {
        const dt = Math.min(0.05, Math.max(0.001, t - last)); last = t;
        const aiming = gait === 'crouch';
        anim.pose(gait === 'walk' || gait === 'run' ? 'run' : gait === 'strike' ? 'punch1' : 'idle', gait === 'strike' ? (t * 1.2) % 0.6 : t, dt);
        aim += ((aiming ? 1 : 0.35) - aim) * Math.min(1, dt * 12);   // carried low on the move, raised to aim
        rig.aimArms(aim);
        rig.hips.position.y = HIP_HEIGHT * (1 + anim.rootY);
      },
    };
  }

  private burst(pos: Vec3, color: number, n: number, size = 0.22, speed = 5) {
    for (let i = 0; i < n; i++) {
      const m = bx(size, size, size, color, pos.x, pos.y + 0.4, pos.z); m.castShadow = false;
      this.scene.add(m);
      this.particles.push({ m, v: new THREE.Vector3((Math.random() - 0.5) * speed, Math.random() * speed * 0.9 + 1.5, (Math.random() - 0.5) * speed), life: 0.9 + Math.random() * 0.3, spin: new THREE.Vector3(Math.random() * 8, Math.random() * 8, Math.random() * 8) });
    }
    while (this.particles.length > 140) { const p = this.particles.shift()!; p.m.removeFromParent(); }
  }

  onEvent(e: WorldEvent): void {
    switch (e.type) {
      case 'enemyDead': this.burst(e.pos, e.kind === 'snake' ? 0x2f6b2a : e.kind === 'spider' ? 0x231d2b : e.kind === 'boar' ? 0x4a3528 : e.kind === 'soldier' ? 0x6f7a5c : 0xe6801f, 12); break;
      case 'shot': this.burst({ x: e.pos.x, y: e.pos.y - 0.4, z: e.pos.z }, e.team === 'enemy' ? 0xffb36b : 0xfff2c4, 2, 0.07, 1.6); break;
      case 'shotEnd': this.burst({ x: e.pos.x, y: e.pos.y - 0.4, z: e.pos.z }, 0xb9834f, 3, 0.07, 3); break;
      case 'glowbug': { const p = this.def.glowbugs[e.index]; if (p) this.burst(p, 0xdcff5e, 3, 0.08, 2.5); break; }
      case 'relic': { const p = this.def.relics[e.index]; if (p) this.burst(p, 0xffc93c, 14, 0.14, 4); break; }
      case 'heart': { const p = this.def.heartPickups[e.index]; if (p) this.burst(p, 0xff3b4e, 8, 0.1, 3); break; }
      case 'hurt': this.shake = Math.max(this.shake, 0.35); break;
      case 'gate': { const gt = this.def.gates[e.index]; if (gt) for (let k = 0; k < 5; k++) this.burst({ x: gt.box.min.x + (gt.box.max.x - gt.box.min.x) * (k + 0.5) / 5, y: gt.box.min.y + 1.5, z: gt.box.min.z }, 0x7a4c2a, 6, 0.22, 6); break; }
      case 'wave': this.shake = Math.max(this.shake, 0.25); break;
      case 'bossAttack': if (e.kind === 'pounce' || e.kind === 'stun') { this.shake = Math.max(this.shake, 0.6); this.burst(e.pos, 0x7a5636, 16, 0.25, 7); } else if (e.kind === 'roar') this.shake = Math.max(this.shake, 0.4); break;
      case 'bossDead': this.burst(this.boss.root.position, 0xe6801f, 30, 0.35, 9); break;
    }
  }

  sync(world: World, localId: string, camYaw: number, camPitch: number, dt: number): void {
    this.time += dt;
    const me = world.players.get(localId);
    if (me) this.focus.set(me.pos.x, me.pos.y, me.pos.z);
    // nothing past the fog needs drawing: hide far animals and decorations (far fewer draw calls on a phone)
    const cull = (this.scene.fog as THREE.Fog).far + 6, cull2 = cull * cull;
    const near = (x: number, z: number) => (x - this.focus.x) ** 2 + (z - this.focus.z) ** 2 < cull2;
    for (const pr of this.props) pr.visible = near(pr.position.x, pr.position.z);

    for (const p of world.players.values()) this.syncPlayer(p, dt, p.id === localId);
    for (const [id, pv] of this.players) if (!world.players.has(id)) { pv.rig.root.removeFromParent(); this.players.delete(id); }

    // dogs
    for (const [id, d] of world.dogs) {
      let rig = this.dogs.get(id);
      if (!rig) { rig = buildDog(); rig.root.position.set(d.pos.x, d.pos.y, d.pos.z); this.levelRoot!.add(rig.root); this.dogs.set(id, rig); }
      const k = 1 - Math.exp(-dt * 18);
      const moved = Math.hypot(d.pos.x - rig.root.position.x, d.pos.z - rig.root.position.z);
      if (moved > 6) rig.root.position.set(d.pos.x, d.pos.y, d.pos.z);
      else { rig.root.position.x += (d.pos.x - rig.root.position.x) * k; rig.root.position.y += (d.pos.y - rig.root.position.y) * k; rig.root.position.z += (d.pos.z - rig.root.position.z) * k; }
      rig.root.rotation.y = lerpAngle(rig.root.rotation.y, d.yaw, k);
      rig.pose(d.ai === 'rest' ? 'sit' : d.ai === 'revive' && !d.moving ? 'sit' : d.moving || moved > 0.03 ? 'run' : d.ai === 'attack' ? 'strike' : 'idle', this.time);
    }
    for (const [id, rig] of this.dogs) if (!world.dogs.has(id)) { rig.root.removeFromParent(); this.dogs.delete(id); }

    // enemies
    const alive = new Set<string>();
    for (const e of world.enemies) {
      if (e.ai === 'dead') continue;
      alive.add(e.id);
      let ev = this.enemies.get(e.id);
      if (!ev) {
        const c = e.kind === 'snake' ? buildSnake() : e.kind === 'spider' ? buildSpider() : e.kind === 'boar' ? buildBoar() : e.kind === 'soldier' ? this.buildSoldier() : buildTiger(1);
        for (const eye of c.eyes) { eye.material = (eye.material as THREE.Material).clone(); (eye.material as THREE.MeshBasicMaterial).fog = false; }
        c.root.traverse(o => { o.castShadow = false; });   // small animals skip the shadow pass: it halves their cost
        c.root.position.set(e.pos.x, e.pos.y, e.pos.z); c.root.rotation.y = e.yaw;
        this.levelRoot!.add(c.root);
        ev = { c, kind: e.kind, t: Math.random() * 10, lastAI: e.ai };
        this.enemies.set(e.id, ev);
      }
      const k = 1 - Math.exp(-dt * 16);
      const r = ev.c.root;
      r.position.x += (e.pos.x - r.position.x) * k; r.position.y += (e.pos.y - r.position.y) * k; r.position.z += (e.pos.z - r.position.z) * k;
      r.rotation.y = lerpAngle(r.rotation.y, e.yaw, k);
      ev.t += dt;
      ev.c.pose(this.enemyGait(e), ev.t);
      const s = e.hurtT > 0 ? 1.18 : 1;
      r.scale.setScalar(s);
      r.visible = (e.pos.x - this.focus.x) ** 2 + (e.pos.z - this.focus.z) ** 2 < 60 * 60;
    }
    for (const [id, ev] of this.enemies) if (!alive.has(id)) { ev.c.root.removeFromParent(); this.enemies.delete(id); }

    // boss
    const b = world.boss;
    if (b.ai !== this.bossAI) { this.bossAI = b.ai; this.bossT = 0; }
    this.bossT += dt;
    const br = this.boss.root;
    const bk = 1 - Math.exp(-dt * 20);
    br.position.x += (b.pos.x - br.position.x) * bk; br.position.y += (b.pos.y - br.position.y) * bk; br.position.z += (b.pos.z - br.position.z) * bk;
    br.rotation.y = b.ai === 'spin' ? b.yaw : lerpAngle(br.rotation.y, b.yaw, bk);
    const bg: Gait = b.ai === 'sleep' ? 'sit' : b.ai === 'stalk' ? 'walk' : b.ai === 'swipeWindup' || b.ai === 'pounceWindup' || b.ai === 'spinWindup' ? 'crouch'
      : b.ai === 'swipe' || b.ai === 'spin' ? 'swipe' : b.ai === 'pounce' ? 'pounce' : b.ai === 'roar' ? 'roar' : b.ai === 'stunned' ? 'stun' : 'dead';
    this.boss.pose(bg, bg === 'walk' || bg === 'crouch' || bg === 'roar' || bg === 'stun' ? this.time : this.bossT);
    br.scale.setScalar(this.bossScale * (b.hurtT > 0 ? 1.05 : 1));
    br.visible = near(b.pos.x, b.pos.z);

    // pickups
    const m4 = new THREE.Matrix4();
    this.def.glowbugs.forEach((g, i) => {
      const s = world.collected.glowbugs[i] ? 0 : 0.2 + Math.sin(this.time * 6 + i) * 0.04;
      m4.makeScale(s, s, s).setPosition(g.x + Math.sin(this.time * 1.7 + i * 2.1) * 0.12, g.y + Math.sin(this.time * 2.3 + i) * 0.14, g.z + Math.cos(this.time * 1.3 + i * 1.3) * 0.12);
      this.bugs.setMatrixAt(i, m4);
    });
    this.bugs.instanceMatrix.needsUpdate = true;
    this.relics.forEach((g, i) => { g.visible = !world.collected.relics[i] && near(this.def.relics[i].x, this.def.relics[i].z); g.rotation.y = this.time * 1.5; g.position.y = this.def.relics[i].y + Math.sin(this.time * 2) * 0.1; });
    this.hearts.forEach((g, i) => { g.visible = !world.collected.hearts[i]; g.rotation.y = this.time * 2; });
    this.weapons.forEach((g, i) => { g.visible = !world.collected.weapons[i]; g.rotation.y = this.time * 1.2; });
    this.gateMeshes.forEach((g, i) => { g.visible = !world.gates.open[i]; });
    this.flags.forEach((f, i) => { f.material = world.checkpoint >= i + 1 ? mat(0x4fe36a, true) : mat(0x9a3030); });

    // vines hang straight, or follow the hands of whoever is swinging on them
    this.def.vines.forEach((v, i) => {
      let ex = v.anchor.x, ey = v.anchor.y - v.length, ez = v.anchor.z;
      for (const p of world.players.values()) if (p.mode === 'swing' && p.swingVine === i) {
        const pv = this.players.get(p.id); const r = pv?.rig.root.position;
        ex = r ? r.x : p.pos.x; ey = (r ? r.y : p.pos.y) + TUNING.height; ez = r ? r.z : p.pos.z;
      }
      const m = this.vines[i];
      m.position.set((v.anchor.x + ex) / 2, (v.anchor.y + ey) / 2, (v.anchor.z + ez) / 2);
      m.scale.y = v.length;
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(v.anchor.x - ex, v.anchor.y - ey, v.anchor.z - ez).normalize());
    });

    // pellets: real ones from the world, plus teammates' for show
    let pc = 0;
    const pm = new THREE.Matrix4(), pq = new THREE.Quaternion(), pp = new THREE.Vector3(), ps = new THREE.Vector3(), fwd = new THREE.Vector3(0, 0, 1), pd = new THREE.Vector3(), col = new THREE.Color();
    const put = (x: number, y: number, z: number, vx: number, vy: number, vz: number, enemy: boolean) => {
      if (pc >= 160) return;
      pd.set(vx, vy, vz).normalize(); pq.setFromUnitVectors(fwd, pd);
      const r = enemy ? 0.2 : 0.13;
      this.pellets.setMatrixAt(pc, pm.compose(pp.set(x, y, z), pq, ps.set(r, r, enemy ? 0.5 : 0.9)));
      this.pellets.setColorAt(pc, col.setHex(enemy ? 0xff8a3c : 0xffe6a8)); pc++;
    };
    for (const sh of world.shots) put(sh.pos.x, sh.pos.y, sh.pos.z, sh.vel.x, sh.vel.y, sh.vel.z, sh.team === 'enemy');
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i]; tr.life -= dt; tr.pos.addScaledVector(tr.vel, dt);
      if (tr.life <= 0) this.tracers.splice(i, 1); else put(tr.pos.x, tr.pos.y, tr.pos.z, tr.vel.x, tr.vel.y, tr.vel.z, false);
    }
    this.pellets.count = pc; this.pellets.instanceMatrix.needsUpdate = true; if (this.pellets.instanceColor) this.pellets.instanceColor.needsUpdate = true;

    // particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt; p.v.y -= 18 * dt;
      p.m.position.addScaledVector(p.v, dt);
      p.m.rotation.x += p.spin.x * dt; p.m.rotation.y += p.spin.y * dt;
      const s = Math.max(0, Math.min(1, p.life * 2));
      p.m.scale.multiplyScalar(s < 1 ? 0.92 : 1);
      if (p.life <= 0) { p.m.removeFromParent(); this.particles.splice(i, 1); }
    }

    if (me) this.updateCamera(me, world, camYaw, camPitch, dt);
    this.renderer.render(this.scene, this.camera);
  }

  private blocked(x: number, y: number, z: number): boolean {
    for (const s of this.solids) if (x > s.min.x && x < s.max.x && y > s.min.y && y < s.max.y && z > s.min.z && z < s.max.z) return true;
    return false;
  }

  private updateCamera(me: PlayerState, world: World, camYaw: number, camPitch: number, dt: number) {
    const mv = this.players.get(me.id)?.rig.root.position ?? new THREE.Vector3(me.pos.x, me.pos.y, me.pos.z);
    const inArena = pointInAABB({ x: me.pos.x, y: me.pos.y + 0.9, z: me.pos.z }, this.def.bossArena) && world.boss.ai !== 'dead';
    const distWanted = this.closeUp ? 2.9 : inArena ? 8.5 : 5.8;
    const tx = mv.x, ty = mv.y + (this.closeUp ? 1.25 : 1.55), tz = mv.z;
    const cp = Math.cos(camPitch), sp = Math.sin(camPitch);
    const dx = Math.sin(camYaw) * cp, dy = sp, dz = Math.cos(camYaw) * cp;
    // pull the camera in when a block is in the way
    let d = distWanted;
    for (let i = 1; i <= 14; i++) {
      const t = distWanted * i / 14;
      if (this.blocked(tx + dx * t, ty + dy * t, tz + dz * t)) { d = Math.max(0.8, distWanted * (i - 1) / 14 - 0.2); break; }
    }
    const want = new THREE.Vector3(tx + dx * d, ty + dy * d, tz + dz * d);
    if (!this.camReady) { this.camPos.copy(want); this.camReady = true; }
    else this.camPos.lerp(want, 1 - Math.exp(-dt * 12));
    this.shake = Math.max(0, this.shake - dt * 1.6);
    const sh = this.shake * this.shake * 0.5;
    this.camera.position.set(this.camPos.x + (Math.random() - 0.5) * sh, this.camPos.y + (Math.random() - 0.5) * sh, this.camPos.z + (Math.random() - 0.5) * sh);
    this.camera.lookAt(tx, ty, tz);

    // light and darkness
    const inDark = this.def.darkZones.some(z => pointInAABB({ x: me.pos.x, y: me.pos.y + 0.9, z: me.pos.z }, z));
    const targetDark = inDark ? 1 : inArena ? 0.55 : 0;
    this.dark += (targetDark - this.dark) * (1 - Math.exp(-dt * 1.5));
    const k = this.dark;
    const fog = this.scene.fog as THREE.Fog;
    fog.color.copy(this.bright).lerp(DARK_FOG, k);
    (this.scene.background as THREE.Color).copy(fog.color);
    fog.near = 28 + (5 - 28) * k; fog.far = 95 + (30 - 95) * k;
    this.hemi.intensity = 1.35 + (0.2 - 1.35) * k;
    this.sun.intensity = 2.1 + (0.05 - 2.1) * k;
    this.torch.intensity = k * k * 11;
    this.torch.position.set(tx, ty + 0.8, tz);
    this.sun.position.set(tx + 14, ty + 30, tz + 10);
    this.sun.target.position.set(tx, ty, tz);
  }
}
