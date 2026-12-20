# Jungle Hoppers — Level 1 Vertical Slice Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A complete, installable Level 1 ("Jungle Edge", boss Old Scar) playable by 1–4 people on iPhones and iPads in the same room.

**Architecture:** A pure-logic simulation core (`src/core`, no Three.js, no DOM) stepped at a fixed 60 Hz, with thin layers around it: Three.js rendering of box-built characters driven by baked motion-capture clips, touch input, WebAudio sound, DOM UI, and a host-authoritative session layer over an abstract `Transport` (PeerJS in production, BroadcastChannel loopback in tests). The world is made of axis-aligned boxes, so collision is AABB sweeps with no physics engine.

**Tech Stack:** TypeScript, Vite, three (MIT), peerjs (MIT), vitest, Playwright (pre-installed, do not reinstall; `require('playwright')`), tsx for build tools.

**Spec:** `docs/superpowers/specs/2026-12-20-jungle-hoppers-design.md`

## Global Constraints

- Runs in iOS Safari and as a home-screen web app; touch only. Keyboard exists only behind `?debug=1`.
- Static site output; Vite `base: './'` so it works under any GitHub Pages path.
- 30 fps or better with 4 players on a five-year-old iPhone: instanced meshes for blocks, one shadow light, fog, device pixel ratio capped at 2.
- 5 hearts. Max 4 players. Room code is 4 letters.
- No real Nazi symbols, slogans or salutes. No gore: beaten enemies pop into blocks. No imitation of a real actor's voice.
- No art, music, characters or layouts copied from an existing game.
- All human animation comes from the CMU BVH library (source checkout at `/home/user/una-dinosauria/cmu-mocap`, never committed whole); four-legged animals and the slide are animated in code.
- `src/core` must not import `three`, the DOM, or anything under `src/render`, `src/ui`, `src/audio`, `src/input`.
- Commit after every task with the repository's attribution trailer; work on branch `claude/relaxed-thompson-k4ftve`.
- The PeerJS public broker is not reachable from the build environment. Real device networking is verified only by the owner; all automated network tests use `LoopbackTransport`.

## Review Focus

1. **App backgrounded or a frame stalls** — a multi-second gap between frames must not launch the player through the floor or skip a boss phase. Pinned in Task 3 (`step clamps dt`) and Task 13 (`visibilitychange pauses loop`).
2. **Saved data is corrupt or from another version** — the game must start with a fresh save, never crash on the menu. Pinned in Task 8.
3. **Bad room joins** — wrong code, a 5th player, or joining twice must give a plain message and leave the room intact. Pinned in Task 11.
4. **Two thumbs at once, and touches that start on a button and slide off** — stick, camera and buttons must each keep their own finger. Pinned in Task 9.
5. **Rotation and odd screen sizes** — portrait shows a "turn your phone" card; landscape with a notch keeps buttons inside the safe area; resize never stretches the picture. Pinned in Task 13.

---

## File Structure

```
index.html, vite.config.ts, tsconfig.json, package.json
public/manifest.webmanifest, public/sw.js, public/icons/*, public/anim/hopper.json, public/voice/*.wav
tools/mocap/bvh.ts          BVH parser
tools/mocap/bake.ts         clip trimming, looping, resampling -> public/anim/hopper.json
tools/mocap/clips.json      which clips, which frames
tools/mocap/raw/*.bvh       only the source clips used, plus CMU-LICENSE.txt
tools/voice/bake.sh         speech synthesis of Hopper's lines
src/core/types.ts           Vec3, AABB, PlayerInput, ids
src/core/collision.ts       AABB sweep
src/core/player.ts          movement state machine
src/core/health.ts          hearts, invulnerability, down/revive
src/core/combat.ts          attacks, combos, hit resolution
src/core/enemy.ts           ordinary enemy AI
src/core/boss.ts            Old Scar
src/core/dog.ts             shepherd AI
src/core/level.ts           LevelDef schema, validation, runtime
src/core/world.ts           World: owns everything, step(dt)
src/core/save.ts            SaveData load/write
src/levels/level01.ts       Jungle Edge
src/net/protocol.ts         message types, encode/decode
src/net/transport.ts        Transport interface, LoopbackTransport
src/net/peerTransport.ts    PeerJS transport
src/net/session.ts          HostSession, GuestSession
src/render/blocky.ts        box characters and animals
src/render/animator.ts      clip playback and blending
src/render/levelBuilder.ts  LevelDef -> meshes
src/render/view.ts          scene, lights, fog, camera, per-frame sync from World
src/input/touch.ts          virtual stick, camera drag, buttons
src/audio/engine.ts         unlock, master bus
src/audio/music.ts          generated music with intensity layers
src/audio/sfx.ts            synthesised effects
src/audio/voice.ts          Hopper's lines and subtitles
src/ui/*.ts                 menu, customise, lobby, hud, pause, results, rotate card
src/main.ts                 wiring and game loop
e2e/smoke.mjs               Playwright script
```

---

### Task 1: Project scaffold

**Files:** Create `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `src/main.ts`, `.gitignore`, `src/core/types.ts`, `src/core/types.test.ts`.

**Interfaces — Produces:**
```ts
export type Vec3 = { x: number; y: number; z: number };
export type AABB = { min: Vec3; max: Vec3 };
export type PlayerInput = { moveX: number; moveZ: number; camYaw: number;
  hop: boolean; attack: boolean; slide: boolean; grab: boolean; dog: boolean };
export const NO_INPUT: PlayerInput;
export const v3: (x: number, y: number, z: number) => Vec3;
export function aabbOverlap(a: AABB, b: AABB): boolean;
export function dist(a: Vec3, b: Vec3): number;
```
Scripts: `dev`, `build`, `preview`, `test` (`vitest run`), `bake:mocap`, `e2e`.

- [ ] Install `three peerjs` and dev deps `typescript vite vitest tsx @types/three`.
- [ ] Write `types.test.ts`: touching boxes do not overlap; nested boxes do; `dist(v3(0,0,0), v3(3,4,0)) === 5`. Run `npm test`, see it fail, implement, see it pass.
- [ ] `index.html` has viewport meta `width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no`, a full-screen `<canvas id="game">` and `<div id="ui">`; CSS sets `touch-action: none` and disables text selection and callouts.
- [ ] `npm run build` succeeds. Commit.

### Task 2: Motion-capture baker

**Files:** Create `tools/mocap/bvh.ts`, `tools/mocap/bake.ts`, `tools/mocap/clips.json`, `tools/mocap/raw/`, `tools/mocap/bvh.test.ts`, `public/anim/hopper.json`.

**Interfaces — Produces:**
```ts
// bvh.ts
export type BvhJoint = { name: string; parent: number; offset: [number, number, number]; channels: string[] };
export type Bvh = { joints: BvhJoint[]; frameTime: number; frames: number[][] };
export function parseBvh(text: string): Bvh;
// public/anim/hopper.json
type AnimFile = { bones: string[];            // RIG_BONES order
  clips: Record<string, { fps: number; loop: boolean; rootY: number[]; quats: number[][] }> };
// quats[frame] is 4 numbers per bone, local rotation
export const RIG_BONES = ['Hips','Spine','Chest','Neck','Head',
  'LArm','LForeArm','LHand','RArm','RForeArm','RHand',
  'LUpLeg','LLeg','LFoot','RUpLeg','RLeg','RFoot'] as const;
```
Clip names the game requires: `idle, walk, run, hopStart, hopAir, land, climb, swingHang, swim, punch1, punch2, kick, heavy, stickSwing, stickHeavy, roll, hurt, down`.

Candidate source clips from the CMU index (confirm each by viewing it; swap for a neighbour in the same subject if it reads badly): walk `02_01`, run `02_03`, jumps `01_01`, climb `13_33`, hang and swing `01_03`, swim `79_02`, punches `02_05` and `13_17`, kick from subject 88 or 10, stick `02_07`, roll and duck from subject 127, hurt and down from `85_15`. `idle` is the first second of a standing clip.

- [ ] Test `parseBvh` on a 3-joint, 2-frame fixture written inline: joint count, parent indices, `frameTime`, channel values per frame. Fail, implement, pass.
- [ ] Test the baker's pure helpers: `resample(frames, fromFps, 20)` yields the expected frame count; `makeLoop(clip, blendFrames)` makes first and last frame equal within 1e-4; root X/Z motion is removed and `rootY` is relative to standing hip height.
- [ ] Implement `bake.ts --src <cmu path>`: map cgspeed joint names to `RIG_BONES` (`Hips, LowerBack+Spine -> Spine, Spine1 -> Chest, Neck, Head, LeftArm, LeftForeArm, LeftHand, LeftUpLeg, LeftLeg, LeftFoot` and right side; verify the names against a real file first), convert Euler channels in file order to quaternions, trim to `clips.json` frame ranges, resample to 20 fps, write JSON with 4-decimal numbers. Copy each used `.bvh` and the CMU `READMEFIRST.txt` (as `CMU-LICENSE.txt`) into `tools/mocap/raw/`.
- [ ] Run `npm run bake:mocap -- --src /home/user/una-dinosauria/cmu-mocap`. Expected: `public/anim/hopper.json` under 400 KB with all 18 clip names. A test asserts every required clip name exists in the committed file. Commit.

### Task 3: Collision and player movement

**Files:** Create `src/core/collision.ts`, `src/core/player.ts`, tests beside them.

**Interfaces — Produces:**
```ts
export function moveAndCollide(pos: Vec3, half: Vec3, delta: Vec3, solids: AABB[]):
  { pos: Vec3; onGround: boolean; hitWall: boolean; hitCeiling: boolean };
export type PlayerMode = 'ground'|'air'|'climb'|'swing'|'swim'|'slide'|'down';
export type PlayerState = { id: string; pos: Vec3; vel: Vec3; yaw: number; mode: PlayerMode;
  hopCharge: number; hearts: number; invuln: number; attack: AttackState | null;
  weapon: 'fists'|'stick'; anim: string; animTime: number; swingVine: number; checkpoint: number };
export type Terrain = { solids: AABB[]; water: AABB[]; climbables: AABB[]; vines: Vine[] };
export type Vine = { anchor: Vec3; length: number };
export function createPlayer(id: string, spawn: Vec3): PlayerState;
export function stepPlayer(p: PlayerState, input: PlayerInput, dt: number, t: Terrain): void;
export const TUNING: { run: 6; gravity: 25; hopMin: 1.2; hopMax: 2.8; hopChargeTime: 0.6;
  slideSpeed: 9; slideTime: 0.6; swim: 3.5; climb: 2.5; maxDt: 0.05; halfExtents: Vec3 /* 0.35,0.9,0.35 */ };
```
`AttackState` is defined in Task 4; declare it there and import the type.

Movement rules: stick direction is relative to `camYaw`. Hop charges while `hop` is held on the ground and releases on let-go or at full charge; apex height runs linearly from `hopMin` to `hopMax`. `grab` inside a climbable enters `climb` (stick up/down moves vertically, hop jumps off). `grab` within 1.5 m of a vine's free end while airborne enters `swing` (pendulum about `anchor`; hop releases keeping velocity). Being more than half submerged in a water box enters `swim` (no gravity, hop swims up, slide swims down). `slide` on ground gives `slideTime` at `slideSpeed` with a half-height box. Falling out of the level is handled by the world (Task 7), not here.

- [ ] Tests for `moveAndCollide`: lands on a floor and reports `onGround`; stops at a wall and slides along it; does not tunnel through a 0.2 m floor with a 3 m downward delta.
- [ ] Tests for `stepPlayer`: tap hop reaches apex 1.2 ± 0.1; full charge reaches 2.8 ± 0.15; run reaches 6 m/s; slide lasts 0.6 s; entering water sets `swim`; grab on a ladder sets `climb` and stick-up raises y; swing conserves pendulum length within 0.05; **`stepPlayer` with `dt = 3` behaves as `dt = 0.05`** (Review Focus 1).
- [ ] Implement; all pass. Commit.

### Task 4: Health and combat

**Files:** Create `src/core/health.ts`, `src/core/combat.ts`, tests.

**Interfaces — Produces:**
```ts
export const MAX_HEARTS = 5; export const INVULN_TIME = 1.0; export const REVIVE_HEARTS = 2;
export function damagePlayer(p: PlayerState, amount: number): boolean; // false if invulnerable or down
export function revivePlayer(p: PlayerState): void;
export type AttackKind = 'punch1'|'punch2'|'kick'|'heavy'|'stickSwing'|'stickHeavy';
export type AttackState = { kind: AttackKind; t: number; hitDone: boolean; combo: number };
export const ATTACKS: Record<AttackKind, { damage: number; range: number; arcDeg: number;
  windup: number; duration: number; knockback: number }>;
export function stepAttack(p: PlayerState, input: PlayerInput, dt: number): void;
export type Target = { id: string; pos: Vec3; radius: number };
export function resolveHits(p: PlayerState, targets: Target[]): { id: string; damage: number; knockback: Vec3 }[];
```
Values: fists `punch1` 1, `punch2` 1, `kick` 2 (third tap within 0.5 s), `heavy` 3 (attack held 0.4 s); range 1.6 m, arc 100°. Stick `stickSwing` 2, `stickHeavy` 4; range 2.2 m, arc 120°. Each attack hits once, at the end of its windup.

- [ ] Tests: damage drops hearts and sets invulnerability; a second hit inside 1.0 s does nothing; hearts reaching 0 sets `mode = 'down'`; revive gives 2 hearts; three quick taps produce `punch1, punch2, kick`; a slow second tap restarts at `punch1`; hold produces `heavy`; with `weapon = 'stick'` tap gives `stickSwing`; a target behind the player is not hit; a target at 1.5 m in front is hit once only.
- [ ] Implement; pass. Commit.

### Task 5: Level schema and Level 1 data

**Files:** Create `src/core/level.ts`, `src/levels/level01.ts`, tests.

**Interfaces — Produces:**
```ts
export type Block = AABB & { mat: 'grass'|'dirt'|'stone'|'wood'|'leaf'|'water'|'dark' };
export type EnemyKind = 'snake'|'spider'|'boar'|'tiger';
export type LevelDef = { id: number; name: string; spawn: Vec3; blocks: Block[]; water: AABB[];
  climbables: AABB[]; vines: Vine[]; checkpoints: Vec3[]; glowbugs: Vec3[]; relics: [Vec3, Vec3, Vec3];
  weaponPickups: { pos: Vec3; weapon: 'stick' }[]; heartPickups: Vec3[];
  enemies: { kind: EnemyKind; pos: Vec3 }[]; bossArena: AABB; bossSpawn: Vec3;
  darkZones: AABB[]; voiceTriggers: { zone: AABB; line: string }[] };
export function validateLevel(def: LevelDef): string[]; // empty means valid
export function terrainOf(def: LevelDef): Terrain;
export const level01: LevelDef;
```
Level 1 layout, start to finish, sized for about 10 minutes: (1) clearing where Hopper wakes with the dog, flat, teaches move and camera; (2) log gaps, teaches hop and charged hop, first snakes; (3) a creek to swim with a relic under a ledge; (4) a cliff with a ladder-like root wall to climb, spiders; (5) three vines across a ravine; (6) a low fallen-tree tunnel to slide under, the stick lies at its exit; (7) a wide dark hollow to explore freely with boars, two side paths holding the second and third relics and glow-bug clusters; (8) a checkpoint at a bone-marked gate; (9) Old Scar's arena, a round clearing with four rock pillars. Use helper functions to stamp platforms, trees and rocks so the file stays readable. At least 4 checkpoints, 120–160 glow-bugs, 3 heart pickups, about 25 enemies.

- [ ] Tests for `validateLevel`: rejects a spawn inside a block; rejects fewer or more than 3 relics; rejects a checkpoint with no floor within 2 m below; rejects an enemy outside all blocks' horizontal extent.
- [ ] Test `validateLevel(level01)` returns `[]`, with 4+ checkpoints, 120–160 glow-bugs, exactly one stick pickup, a non-empty `bossArena`.
- [ ] Implement; pass. Commit.

### Task 6: Enemies, the dog and Old Scar

**Files:** Create `src/core/enemy.ts`, `src/core/dog.ts`, `src/core/boss.ts`, tests.

**Interfaces — Produces:**
```ts
export type EnemyState = { id: string; kind: EnemyKind; pos: Vec3; yaw: number; hp: number;
  ai: 'idle'|'chase'|'windup'|'strike'|'recover'|'dead'; t: number; targetId: string | null; home: Vec3 };
export const ENEMIES: Record<EnemyKind, { hp: number; speed: number; aggro: number; reach: number;
  damage: number; windup: number; recover: number; radius: number }>;
export function stepEnemy(e: EnemyState, players: PlayerState[], dt: number, t: Terrain): { hitPlayerId?: string };
export type DogState = { ownerId: string; pos: Vec3; yaw: number; hp: number;
  ai: 'follow'|'attack'|'rest'|'revive'; t: number; targetId: string | null };
export function stepDog(d: DogState, owner: PlayerState, others: PlayerState[], enemies: Target[], dt: number, t: Terrain):
  { hitEnemyId?: string; revivedPlayerId?: string };
export type BossState = { pos: Vec3; yaw: number; hp: number; phase: 1|2|3;
  ai: 'sleep'|'stalk'|'swipeWindup'|'swipe'|'pounceWindup'|'pounce'|'roar'|'stunned'|'dead'; t: number; targetId: string | null };
export const OLD_SCAR: { hp: 60; swipeDamage: 1; pounceDamage: 2; pounceWindup: 1.0; blindSideBonus: 1.5; radius: 1.6 };
export function stepBoss(b: BossState, players: PlayerState[], dt: number, arena: AABB):
  { hits: string[]; summon?: EnemyKind[] };
export function damageBoss(b: BossState, amount: number, from: Vec3): number; // returns damage dealt
```
Values: snake hp 2, speed 3, damage 1; spider hp 3, speed 4, damage 1; boar hp 5, speed 7 in a straight charge, damage 1; wild tiger hp 8, speed 6, damage 2. Aggro 10 m; enemies return home beyond 25 m.
Dog: stays within 3 m of its owner, attacks the last enemy its owner hit, 1 damage per second, hp 6, at 0 rests for 8 s then returns. When a player is down and no enemy is within 6 m of them, the nearest dog goes to them and revives after 6 s.
Old Scar: wakes when a player enters the arena. Phase 2 at 40 hp, phase 3 at 20 hp. Phase 1: stalk, swipe (0.5 s windup). Phase 2 adds pounce (1.0 s crouch aimed at a player's position at crouch start, so a hop or slide avoids it; landing on a pillar stuns him 2 s) and roar summoning 2 snakes. Phase 3: shorter recoveries and 3 summoned spiders. He is blind in his left eye: he turns at half speed toward a target on his left, and damage from his left side is multiplied by 1.5.

- [ ] Enemy tests: idle until a player is within 10 m; chase closes distance; windup then strike reports the player; returns home past 25 m; hp 0 sets `dead`.
- [ ] Dog tests: follows to within 3 m; attacks owner's target once per second; rests 8 s at hp 0 and never dies; revives a downed player after 6 s when no enemy is near.
- [ ] Boss tests: sleeps until a player enters; phases change at 40 and 20; a pounce aimed at a vacated spot misses; pounce onto a pillar stuns; `damageBoss` from the left returns 1.5× ; roar returns two snakes in phase 2.
- [ ] Implement; pass. Commit.

### Task 7: World

**Files:** Create `src/core/world.ts`, test.

**Interfaces — Produces:**
```ts
export type WorldEvent =
  | { type: 'glowbug'; index: number } | { type: 'relic'; index: number }
  | { type: 'weapon'; playerId: string; weapon: 'stick' } | { type: 'heart'; playerId: string; index: number }
  | { type: 'hurt'; playerId: string } | { type: 'down'; playerId: string } | { type: 'revive'; playerId: string }
  | { type: 'enemyHit'; id: string } | { type: 'enemyDead'; id: string; pos: Vec3 }
  | { type: 'checkpoint'; index: number } | { type: 'bossPhase'; phase: number }
  | { type: 'bossDead' } | { type: 'wipe' } | { type: 'voice'; line: string };
export class World {
  constructor(def: LevelDef, opts: { authority: boolean });
  players: Map<string, PlayerState>; dogs: Map<string, DogState>;
  enemies: EnemyState[]; boss: BossState; collected: { glowbugs: boolean[]; relics: boolean[]; hearts: boolean[] };
  checkpoint: number; time: number; paused: boolean;
  addPlayer(id: string): void; removePlayer(id: string): void;
  step(dt: number, inputs: Map<string, PlayerInput>): WorldEvent[];
  snapshot(): WorldSnapshot; applySnapshot(s: WorldSnapshot): void;
}
```
With `authority: false` the world steps only local players and dogs and takes enemies, boss and collected flags from snapshots. Teammate revive: holding `grab` within 1.5 m of a downed player for 3 s. All players down emits `wipe`, resets everyone to the checkpoint with 5 hearts, and resets the boss to full health if the fight had begun. Glow-bug pickup radius 1.2 m. A player whose y drops below −20 loses one heart and is placed at the current checkpoint.

- [ ] Tests: walking over a glow-bug emits one `glowbug` and sets its flag; the stick pickup sets `weapon`; checkpoint index only increases; a player at y = −21 loses one heart and reappears at the checkpoint; teammate revive after 3 s; all down emits `wipe` and restores positions and boss hp; killing the boss emits `bossDead` once; `snapshot` then `applySnapshot` on a fresh world reproduces enemy positions and collected flags; a paused world's `step` returns `[]` and changes nothing.
- [ ] Implement; pass. Commit.

### Task 8: Save

**Files:** Create `src/core/save.ts`, test.

**Interfaces — Produces:**
```ts
export const SAVE_KEY = 'jungle-hoppers-save-v1';
export type Appearance = { skin: number; hair: number; hairColor: number; coat: number; body: number };
export type SaveData = { version: 1; appearance: Appearance; levelsUnlocked: number; glowbugs: number;
  weapons: string[]; moves: string[]; relics: Record<number, boolean[]>; trophies: number[] };
export function defaultSave(): SaveData;
export function loadSave(storage: Pick<Storage, 'getItem'|'setItem'>): SaveData;
export function writeSave(storage: Pick<Storage, 'setItem'>, data: SaveData): void;
export function applyLevelResult(save: SaveData, r: { level: number; glowbugs: number; relics: boolean[]; bossBeaten: boolean; move: string }): SaveData;
```
- [ ] Tests: missing key gives `defaultSave()` with `levelsUnlocked === 1`; **invalid JSON, a wrong `version`, and an object missing fields each give a default save and copy the bad text to `SAVE_KEY + '-backup'`** (Review Focus 2); round trip is lossless; `applyLevelResult` with `bossBeaten` for level 1 sets `levelsUnlocked` to 2, adds trophy 1 and move `'longLeap'`, and ORs relic flags with earlier finds; `setItem` throwing (storage full or private mode) does not throw out of `writeSave`.
- [ ] Implement; pass. Commit.

### Task 9: Touch input

**Files:** Create `src/input/touch.ts`, test (vitest with `environment: 'jsdom'`; add `jsdom` dev dep).

**Interfaces — Produces:**
```ts
export class TouchControls {
  constructor(root: HTMLElement);
  read(): PlayerInput;      // camYaw accumulates from drags
  camPitch: number;         // clamped to [-0.2, 1.0] rad
  setVisible(v: boolean): void; dispose(): void;
}
```
Layout: a touch starting in the left 40% of the screen becomes the stick, centred where it landed, radius 60 px, dead zone 0.15. Buttons sit bottom-right inside `env(safe-area-inset-*)`: Hop (largest), Attack, Slide, Grab, Dog, each at least 64 px. Any other touch on the right is the camera drag, 0.005 rad per px. Each role is bound to the touch `identifier` that started it.

- [ ] Tests with synthetic `TouchEvent`s: a left touch moved 60 px right gives `moveX === 1`; inside the dead zone gives 0; **a stick touch and a camera drag at the same time each keep working, and lifting one does not release the other; a touch that starts on Hop and slides off keeps `hop` true until that finger lifts** (Review Focus 4); `touchcancel` releases everything.
- [ ] Implement; pass. Commit.

### Task 10: Rendering

**Files:** Create `src/render/blocky.ts`, `src/render/animator.ts`, `src/render/levelBuilder.ts`, `src/render/view.ts`, `src/render/animator.test.ts`.

**Interfaces — Produces:**
```ts
export function buildHuman(a: Appearance): { root: THREE.Group; bones: Record<(typeof RIG_BONES)[number], THREE.Object3D> };
export function buildDog(): QuadRig; export function buildTiger(scale: number, opts?: { scar?: boolean }): QuadRig;
export function buildSnake(): THREE.Group; export function buildSpider(): THREE.Group; export function buildBoar(): QuadRig;
export type QuadRig = { root: THREE.Group; legs: THREE.Object3D[]; head: THREE.Object3D; tail: THREE.Object3D;
  pose(gait: 'idle'|'walk'|'run'|'crouch'|'pounce'|'swipe'|'roar', t: number): void };
export class Animator { constructor(file: AnimFile, bones: Record<string, THREE.Object3D>);
  play(clip: string, fadeSeconds?: number): void; update(dt: number): void; current: string; }
export function sampleClip(clip: AnimFile['clips'][string], time: number): { quats: number[]; rootY: number }; // pure
export function buildLevel(def: LevelDef): THREE.Group; // InstancedMesh per material
export class View { constructor(canvas: HTMLCanvasElement, def: LevelDef, anim: AnimFile);
  sync(world: World, localId: string, camYaw: number, camPitch: number, dt: number): void;
  onEvent(e: WorldEvent): void; resize(): void; }
```
Look: every character part is a box with slightly bevelled-looking flat colours and a darker underside; the furry coat is a longer torso box with a lighter trim strip and collar; Old Scar is a tiger at scale 3 with a white scar box over a missing left eye. Bright zones use warm sun and green fog; `darkZones` lerp to near-black blue fog, dim light and glowing eyes on enemies (small emissive boxes). The camera sits 5 m behind and 2 m above, pulls in when a block is between it and the player. Dead enemies burst into 8–12 small tumbling boxes that fade in 1 s. Player `anim` names map one-to-one to clip names; slide is a hand-set pose; quadruped gaits are sine-driven leg swings in `pose`.

- [ ] Tests for `sampleClip`: at a frame time returns that frame; halfway between frames returns a normalised interpolation; a looping clip wraps; a non-looping clip holds its last frame.
- [ ] Implement all four files. Verify by eye: run `npm run dev`, load with Playwright at 844×390, device scale factor 1, screenshot the clearing, a dark zone and Old Scar, and confirm Hopper stands upright with feet on the ground and limbs not inverted in `idle`, `run` and `climb` (retargeting mistakes show here; fix bone axis mapping in the baker if limbs fold backwards). Commit.

### Task 11: Networking

**Files:** Create `src/net/protocol.ts`, `src/net/transport.ts`, `src/net/peerTransport.ts`, `src/net/session.ts`, tests for protocol and session.

**Interfaces — Produces:**
```ts
export type Msg =
  | { t: 'hello'; name: string; appearance: Appearance; proto: 1 }
  | { t: 'welcome'; yourId: string; level: number; snapshot: WorldSnapshot; roster: Roster }
  | { t: 'refuse'; reason: 'full'|'version'|'duplicate' }
  | { t: 'roster'; roster: Roster } | { t: 'player'; state: PlayerNet }      // guest -> host -> others, 15 Hz
  | { t: 'world'; snapshot: WorldSnapshot }                                   // host -> guests, 10 Hz
  | { t: 'hit'; targetId: string; damage: number; from: Vec3 }                // guest -> host
  | { t: 'events'; events: WorldEvent[] } | { t: 'pause'; on: boolean } | { t: 'start'; level: number } | { t: 'bye' };
export function encode(m: Msg): string; export function decode(s: string): Msg | null; // null on anything malformed
export interface Transport { id: string; send(to: string | null, data: string): void;
  onData: (from: string, data: string) => void; onJoin: (peer: string) => void; onLeave: (peer: string) => void; close(): void; }
export class LoopbackTransport implements Transport { static host(code: string): LoopbackTransport; static join(code: string): Promise<LoopbackTransport>; }
export function makeRoomCode(rand?: () => number): string; // 4 letters from ABCDEFGHJKLMNPQRSTUVWXYZ
export class HostSession { constructor(t: Transport, world: World, self: { name: string; appearance: Appearance }); tick(dt: number): void; }
export class GuestSession { constructor(t: Transport, self: { name: string; appearance: Appearance });
  state: 'joining'|'playing'|'paused'|'refused'|'ended'; refuseReason?: string; world: World | null; tick(dt: number): void; }
```
`PeerTransport` uses PeerJS id `jungle-hoppers-<CODE>` for the host; guests connect to it and the host relays between guests. A join attempt to a code with no host resolves to a rejected promise with message `No game found with that code` within 8 s. Guests treat 3 s without any host message as `paused` and 60 s as `ended`; the host broadcasts `pause` when its page is hidden. Remote players are interpolated 100 ms behind.

- [ ] Protocol tests: every `Msg` variant round-trips; `decode` of garbage, of valid JSON with an unknown `t`, and of a `hit` with a non-number damage returns `null`.
- [ ] Session tests using an in-memory pair transport: a guest's `hello` gets `welcome` with a snapshot and both rosters match; **a 5th `hello` gets `refuse: 'full'` and the roster stays at 4; a second `hello` from the same peer gets `refuse: 'duplicate'`; `proto: 2` gets `refuse: 'version'`** (Review Focus 3); a guest's `hit` reduces the host's enemy hp and the next `world` shows it; a guest leaving removes its player and dog; a guest that rejoins mid-level receives current collected flags; no host message for 3 s gives `paused`, a message then gives `playing`, 60 s gives `ended`; a host-side malformed message is ignored without throwing.
- [ ] Implement; pass. Commit.

### Task 12: Audio

**Files:** Create `src/audio/engine.ts`, `music.ts`, `sfx.ts`, `voice.ts`, `tools/voice/bake.sh`, `public/voice/`.

**Interfaces — Produces:**
```ts
export const audio: { unlock(): void; ctx: AudioContext | null; setMuted(m: boolean): void };
export const music: { start(theme: 'jungle'|'boss'): void; setIntensity(x: number): void; stop(): void };
export const sfx: { play(name: 'hop'|'land'|'punch'|'hit'|'hurt'|'glowbug'|'relic'|'growl'|'roar'|'pop'|'bark'|'splash'|'checkpoint'|'win'): void };
export const voice: { say(line: string): void; onSubtitle: (text: string | null) => void };
```
`audio.unlock()` is called from the first `touchend`; before that every call is a silent no-op. Music is scheduled in 2-bar lookahead from note patterns in code, 92 bpm, D minor pentatonic: hand-drum loop (filtered noise bursts and a sine thump), a breathy flute lead (triangle with noise and slow vibrato), a low drone. Intensity 0 plays drone and sparse drums; 0.5 adds full drums; 1 adds the lead and doubles the drum pattern. The boss theme is the same kit at 120 bpm with a falling ostinato. Intensity is driven by the number of enemies in `chase` or later within 12 m.
Hopper's lines for Level 1: "Where am I." / "Stay close, girl." / "Something's watching us." / "That'll do." (on picking up the stick) / "Tigers." / "It's over." Try `espeak-ng` (`apt-get install -y espeak-ng`) at low pitch and slow rate, write WAVs to `public/voice/`; playback runs at rate 0.85 through a soft-clip waveshaper and a low-pass at 2.5 kHz. If `espeak-ng` cannot be installed, or the result is not understandable on listening to the rendered WAV's waveform length and a spot check, ship `voice.say` as a synthesised low growl plus the subtitle, and record which path was taken in the commit message.

- [ ] Test (jsdom, no AudioContext): every `music`, `sfx` and `voice` call before `unlock()` returns without throwing, and `voice.say` still fires `onSubtitle` with the line and then `null` after its duration.
- [ ] Implement; pass. Commit.

### Task 13: UI, game loop and wiring

**Files:** Create `src/ui/menu.ts`, `customize.ts`, `lobby.ts`, `hud.ts`, `pause.ts`, `results.ts`, `rotate.ts`, `src/ui/ui.css`; replace `src/main.ts`; create `src/loop.ts` and `src/loop.test.ts`.

**Interfaces — Produces:**
```ts
export function createLoop(step: (dt: number) => void, render: (alpha: number) => void,
  now?: () => number): { start(): void; stop(): void; frame(t: number): void }; // fixed 1/60 step, at most 5 steps per frame
```
Screens: first run shows an "Add to Home Screen" card with the Share-icon steps and a "Play anyway" button, skipped when `navigator.standalone` is true. Menu: Play Alone, Start a Room, Join a Room, Change Look. Change Look: five rows of swatches with a live rotating Hopper. Start a Room shows the 4-letter code large, the roster as players arrive, and Start. Join a Room has four big letter boxes and shows refusal and not-found messages in plain words ("That room is full", "No game found with that code", "That room is on a different version — both reload the page"). HUD: 5 hearts top-left, glow-bug count, 3 relic slots, teammates' hearts as small rows, the boss bar ("OLD SCAR") in the arena, subtitles bottom-centre, a pause button. Results after the boss: glow-bugs, relics, "New move: Long Leap", a stripe added to the coat, then Play Again or Main Menu. Pause shows Resume, Sound on/off, Quit to Menu; in a room only the host's pause stops the world.

- [ ] Loop tests: a 16.7 ms frame runs one step; **a 5 s gap runs 5 steps, not 300** (Review Focus 1); `stop()` prevents further steps.
- [ ] Rotation and size tests (jsdom): **`rotate` card is shown when `innerHeight > innerWidth` and hidden otherwise; `View.resize` is called on `resize` and `orientationchange`; the controls container has `padding: env(safe-area-inset-*)`** (Review Focus 5).
- [ ] Wire `main.ts`: load save and `hopper.json`; menu; build `World` with `level01`; on `visibilitychange` hidden, pause the loop and, if host, broadcast pause (Review Focus 1); feed `TouchControls.read()` to the world; pass `WorldEvent`s to `View.onEvent`, `sfx`, `voice`, and the HUD; on `bossDead` call `applyLevelResult` and `writeSave`; write the save on each checkpoint too. `?debug=1` adds WASD, space, J/K/L and a free-fly key; `?transport=local` swaps `PeerTransport` for `LoopbackTransport`.
- [ ] Run `npm test` and `npm run build`; both clean. Commit.

### Task 14: Home-screen install

**Files:** Create `public/manifest.webmanifest`, `public/sw.js`, `public/icons/icon-180.png`, `icon-192.png`, `icon-512.png`; modify `index.html`, `src/main.ts`.

- [ ] Manifest: `name` "Jungle Hoppers", `display: "fullscreen"`, `orientation: "landscape"`, `start_url: "./"`, `background_color` and `theme_color` `#0b1a12`. `index.html` gets `apple-mobile-web-app-capable`, `apple-mobile-web-app-status-bar-style: black-translucent` and `apple-touch-icon`.
- [ ] Icons: render Hopper's blocky head and coat collar on dark green from the game's own models with a Playwright screenshot at each size.
- [ ] `sw.js`: cache name includes the build hash; precache the built file list injected at build time; cache-first for same-origin GETs, network for everything else; delete old caches on activate. Register only in production builds.
- [ ] Verify: `npm run build && npm run preview`, load in Playwright, go offline, reload, the menu still appears. Commit.

### Task 15: End-to-end check and tuning

**Files:** Create `e2e/smoke.mjs`; modify tuning values as needed.

- [ ] `e2e/smoke.mjs` against `npm run preview`, viewport 844×390 with `hasTouch: true`: (a) solo — tap through to Level 1, hold the stick right for 3 s, assert via `window.__jh.world` that the local player's x changed and hearts are 5; tap Hop and assert y rose; (b) co-op — two pages with `?transport=local`, page A starts a room, page B joins with the code read from A's DOM, A starts, both show 2 players, B collects a glow-bug and A's HUD count rises; (c) join with code `ZZZZ` shows "No game found with that code"; (d) no console errors in any page. `window.__jh` is exposed only with `?debug=1`.
- [ ] Debug full play-through with `?debug=1`: reach each of the 9 sections, collect all 3 relics, beat Old Scar; fix anything unreachable or unfair. Time a normal-pace run; adjust section lengths and enemy counts until it lands between 8 and 12 minutes.
- [ ] Measure frame time in Playwright with 4 loopback players and 4× CPU throttling; if the average frame exceeds 33 ms, reduce shadow map size, then draw distance, then particle counts, in that order.
- [ ] `npm test`, `npm run build`, `node e2e/smoke.mjs` all pass. Commit and push.
- [ ] Hand to the owner with a device checklist: opens in Safari; Add to Home Screen; sound starts after first touch; controls feel; two phones join by code on the same Wi-Fi; frame rate; save survives closing the app. Ask before turning on GitHub Pages.
