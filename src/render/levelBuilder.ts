// Cartoon scenery. Collision still uses the level's plain boxes; this file only decides how they are drawn:
// rounded ground and rock, round tree trunks, puffy leaf clumps, leafy jungle walls, grass tufts and flowers.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Block, LevelDef, Mat } from '../core/level';
import { ball, cone, limb, mat, ring, tube } from './toon';

const BASE_COLORS: Record<Mat, number> = { grass: 0x74c64d, dirt: 0xb9834f, stone: 0x9aa4b8, wood: 0x8f5d36, leaf: 0x3d9c4c, water: 0x44b9e6, dark: 0x1f4a35 };

let ramp: THREE.DataTexture | null = null;
function gradient(): THREE.DataTexture {
  if (!ramp) {
    ramp = new THREE.DataTexture(new Uint8Array([150, 150, 150, 255, 205, 205, 205, 255, 255, 255, 255, 255]), 3, 1, THREE.RGBAFormat);
    ramp.minFilter = ramp.magFilter = THREE.NearestFilter; ramp.needsUpdate = true;
  }
  return ramp;
}
/** banded cartoon shading with soft painted blotches, so large surfaces never look flat or tiled */
function paintMaterial(): THREE.MeshToonMaterial {
  const m = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: gradient() });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWp;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vWp = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
        #else
          vWp = (modelMatrix * vec4(transformed, 1.0)).xyz;
        #endif`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWp;')
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
        float n = sin(vWp.x * 0.37 + vWp.y * 0.21) * sin(vWp.z * 0.33 + 1.3) + 0.5 * sin(vWp.x * 1.13 + vWp.z * 0.91 + vWp.y * 0.7);
        gl_FragColor.rgb *= 1.0 + 0.06 * smoothstep(-0.4, 0.4, n) - 0.03;`);
  };
  return m;
}

let seed = 777;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const shade = (hex: number, k: number) => new THREE.Color(hex).multiplyScalar(k);

function paint(g: THREE.BufferGeometry, color: THREE.Color): THREE.BufferGeometry {
  const n = g.attributes.position.count, arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = color.r; arr[i * 3 + 1] = color.g; arr[i * 3 + 2] = color.b; }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g.index ? g.toNonIndexed() : g;
}
function roundBox(b: { min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } }, color: THREE.Color, grow = 0, maxR = 0.4): THREE.BufferGeometry {
  const w = b.max.x - b.min.x + grow * 2, h = b.max.y - b.min.y, d = b.max.z - b.min.z + grow * 2;
  const r = Math.max(0.02, Math.min(maxR, Math.min(w, h, d) * 0.3));
  const g = new RoundedBoxGeometry(w, h, d, 1, r);
  g.translate((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2);
  return paint(g, color);
}

type Blob = { x: number; y: number; z: number; r: number; c: THREE.Color; sy: number };

export function buildLevel(def: LevelDef): THREE.Group {
  seed = 777;
  const COLORS = { ...BASE_COLORS, ...(def.theme?.colors ?? {}) };
  const g = new THREE.Group();
  const solid: THREE.BufferGeometry[] = [];   // ground, rock, wood: casts and takes shadows
  const blobs: Blob[] = [];
  const tufts: { x: number; y: number; z: number; s: number; c: THREE.Color }[] = [];
  const flowers: { x: number; y: number; z: number; c: THREE.Color }[] = [];
  const FLOWER = [0xffffff, 0xffe45c, 0xff8fb3, 0xc79bff];

  for (const b of def.blocks) {
    const w = b.max.x - b.min.x, h = b.max.y - b.min.y, d = b.max.z - b.min.z;
    const tone = 0.93 + rnd() * 0.14;
    const cx = (b.min.x + b.max.x) / 2, cz = (b.min.z + b.max.z) / 2;

    // leaf clumps: tree tops and anything leafy that does not collide
    if (b.solid === false && (b.mat === 'leaf' || b.mat === 'dark')) {
      if (h < 0.5 || b.min.y < -5) { solid.push(roundBox(b, shade(COLORS[b.mat], tone))); continue; } // the pit floor: just a dark slab
      const n = Math.max(3, Math.round(w * d / 9));
      for (let i = 0; i < n; i++) {
        const r = Math.min(w, d) * (0.36 + rnd() * 0.16);
        blobs.push({ x: b.min.x + r * 0.6 + rnd() * Math.max(0.01, w - r * 1.2), y: b.min.y + h * (0.35 + rnd() * 0.4), z: b.min.z + r * 0.6 + rnd() * Math.max(0.01, d - r * 1.2), r, c: shade(COLORS[b.mat], 0.9 + rnd() * 0.25), sy: 0.8 });
      }
      continue;
    }
    // roots painted on a cliff face: a curtain of thick wavy roots
    if (b.solid === false && b.mat === 'wood' && Math.min(w, d) < 0.25) {
      const along = w > d ? 'x' : 'z', span = Math.max(w, d), n = Math.max(4, Math.round(span / 0.55));
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n, r = 0.1 + rnd() * 0.07;
        const px = along === 'x' ? b.min.x + span * t : cx, pz = along === 'z' ? b.min.z + span * t : cz;
        let y = b.min.y;
        while (y < b.max.y) {
          const seg = Math.min(1.4 + rnd(), b.max.y - y);
          const c = new THREE.CylinderGeometry(r, r * 1.08, seg + 0.1, 7);
          c.translate(px + (along === 'x' ? (rnd() - 0.5) * 0.25 : 0), y + seg / 2, pz + (along === 'z' ? (rnd() - 0.5) * 0.25 : 0));
          solid.push(paint(c, shade(0x7a4c2a, 0.85 + rnd() * 0.3)));
          y += seg;
        }
      }
      continue;
    }
    // tree trunks: round and slightly tapered
    if (b.mat === 'wood' && b.solid !== false && w < 2 && d < 2 && h > 3) {
      const r = Math.min(w, d) / 2;
      const c = new THREE.CylinderGeometry(r * 0.82, r * 1.15, h, 10);
      c.translate(cx, b.min.y + h / 2, cz);
      solid.push(paint(c, shade(COLORS.wood, tone)));
      const flare = new THREE.SphereGeometry(r * 1.5, 10, 6); flare.scale(1, 0.45, 1); flare.translate(cx, b.min.y + 0.1, cz);
      solid.push(paint(flare, shade(COLORS.wood, tone * 0.9)));
      continue;
    }
    // fallen logs: round ends
    if (b.mat === 'wood' && b.solid !== false) { solid.push(roundBox(b, shade(COLORS.wood, tone), 0, Math.min(h, d, w) * 0.5)); continue; }

    if (b.mat === 'grass' && h > 0.5) {
      solid.push(roundBox({ min: b.min, max: { ...b.max, y: b.max.y - 0.25 } }, shade(COLORS.dirt, tone)));
      solid.push(roundBox({ min: { ...b.min, y: b.max.y - 0.4 }, max: b.max }, shade(COLORS.grass, tone), 0.12, 0.2)); // a soft lip of turf
      const area = w * d;
      for (let i = 0, n = Math.min(120, Math.round(area / 7)); i < n; i++) tufts.push({ x: b.min.x + rnd() * w, y: b.max.y, z: b.min.z + rnd() * d, s: 0.7 + rnd() * 0.8, c: shade(0x8fdc5c, 0.85 + rnd() * 0.3) });
      for (let i = 0, n = Math.min(26, Math.round(area / 28)); i < n; i++) flowers.push({ x: b.min.x + rnd() * w, y: b.max.y + 0.16, z: b.min.z + rnd() * d, c: new THREE.Color(FLOWER[Math.floor(rnd() * FLOWER.length)]) });
      continue;
    }
    solid.push(roundBox(b, shade(COLORS[b.mat], tone)));

    // jungle walls: cover the side that faces the path with big clumps of leaves
    if ((b.mat === 'leaf' || b.mat === 'dark') && h >= 10) {
      const y0 = Math.max(b.min.y, -1) + 1.2, yTop = b.max.y;
      const faces: { axis: 'x' | 'z'; at: number; from: number; to: number; dir: number }[] = [];
      if (b.min.x < 0 && b.max.x > 0) { faces.push({ axis: 'z', at: b.min.z, from: b.min.x, to: b.max.x, dir: -1 }, { axis: 'z', at: b.max.z, from: b.min.x, to: b.max.x, dir: 1 }); }
      else if (cx < 0) faces.push({ axis: 'x', at: b.max.x, from: b.min.z, to: b.max.z, dir: 1 });
      else faces.push({ axis: 'x', at: b.min.x, from: b.min.z, to: b.max.z, dir: -1 });
      for (const f of faces) {
        const len = f.to - f.from;
        if (len < 1.5) continue;
        const n = Math.max(2, Math.round(len * (yTop - y0) / 20));
        for (let i = 0; i < n; i++) {
          const y = y0 + rnd() * (yTop - y0);
          const r = y < 3.5 ? 1.2 + rnd() * 0.7 : 2.1 + rnd() * 1.5;
          const depth = f.at - f.dir * (r - 0.55 - rnd() * 0.5);               // sticks out about half a metre to a metre
          const u = f.from + rnd() * len;
          blobs.push({ x: f.axis === 'x' ? depth : u, y, z: f.axis === 'x' ? u : depth, r, c: shade(COLORS[b.mat], b.mat === 'dark' ? 0.8 + rnd() * 0.5 : 0.85 + rnd() * 0.35), sy: 0.85 });
        }
      }
    }
  }

  if (solid.length) {
    const mesh = new THREE.Mesh(mergeGeometries(solid.map(s => { s.deleteAttribute('uv'); return s; }), false)!, paintMaterial());
    mesh.userData.own = true; // this geometry belongs to this level alone and is freed with it
    mesh.receiveShadow = true; mesh.castShadow = true; mesh.frustumCulled = false;
    g.add(mesh);
  }
  if (blobs.length) {
    const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: gradient() }), blobs.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
    blobs.forEach((b, i) => { mesh.setMatrixAt(i, m4.compose(p.set(b.x, b.y, b.z), q, s.set(b.r, b.r * b.sy, b.r))); mesh.setColorAt(i, b.c); });
    mesh.castShadow = false; mesh.receiveShadow = true; mesh.frustumCulled = false; // leaf clumps take shadows but do not cast them (far cheaper on a phone)
    g.add(mesh);
    g.userData.counts = { blobs: blobs.length, tufts: tufts.length, flowers: flowers.length, solids: solid.length };
  }
  if (tufts.length) {
    const mesh = new THREE.InstancedMesh(new THREE.ConeGeometry(0.09, 0.34, 4).translate(0, 0.17, 0), new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: gradient() }), tufts.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), e = new THREE.Euler();
    tufts.forEach((t, i) => { q.setFromEuler(e.set((rnd() - 0.5) * 0.5, rnd() * 6, (rnd() - 0.5) * 0.5)); mesh.setMatrixAt(i, m4.compose(p.set(t.x, t.y - 0.02, t.z), q, s.set(t.s, t.s, t.s))); mesh.setColorAt(i, t.c); });
    mesh.frustumCulled = false; g.add(mesh);
  }
  if (flowers.length) {
    const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.075, 7, 5), new THREE.MeshBasicMaterial({ color: 0xffffff }), flowers.length);
    const m4 = new THREE.Matrix4();
    flowers.forEach((f, i) => { mesh.setMatrixAt(i, m4.makeTranslation(f.x, f.y, f.z)); mesh.setColorAt(i, f.c); });
    mesh.frustumCulled = false; g.add(mesh);
  }

  const waterMat = new THREE.MeshToonMaterial({ color: COLORS.water, transparent: true, opacity: 0.68, depthWrite: false, gradientMap: gradient() });
  for (const w of def.water) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), waterMat); m.userData.own = true;
    m.position.set((w.min.x + w.max.x) / 2, (w.min.y + w.max.y) / 2, (w.min.z + w.max.z) / 2);
    m.scale.set(w.max.x - w.min.x - 0.02, w.max.y - w.min.y, w.max.z - w.min.z - 0.02);
    m.renderOrder = 2; m.userData.water = true;
    g.add(m);
  }
  const props: THREE.Group[] = [];
  for (const pr of def.props) { const o = buildProp(pr.kind, pr.pos.x, pr.pos.y, pr.pos.z, pr.scale ?? 1, pr.yaw ?? 0); props.push(o); g.add(o); }
  g.userData.props = props; // small decorations, hidden by the view when far away
  return g;
}

function boneStick(len: number, x: number, y: number, z: number, rz = Math.PI / 2, ry = 0): THREE.Group {
  const h = new THREE.Group(); h.position.set(x, y, z); h.rotation.set(0, ry, rz);
  const BONE = 0xfff3dc;
  const s = limb(0.045, len, BONE); s.position.y = -len / 2; h.add(s);
  for (const e of [-1, 1]) h.add(ball(0.13, 0.11, 0.11, BONE, 0.04, e * len / 2, 0), ball(0.13, 0.11, 0.11, BONE, -0.04, e * len / 2, 0));
  return h;
}

function buildProp(kind: LevelDef['props'][number]['kind'], x: number, y: number, z: number, scale: number, yaw: number): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z); g.rotation.y = yaw; g.scale.setScalar(scale);
  const BONE = 0xfff3dc;
  switch (kind) {
    case 'bush': g.add(ball(1.4, 1.0, 1.3, 0x3d9c4c, 0, 0.45, 0), ball(1.0, 0.9, 1.0, 0x52b85a, 0.4, 0.75, 0.15), ball(0.8, 0.7, 0.8, 0x52b85a, -0.45, 0.6, -0.2), ball(0.12, 0.12, 0.12, 0xff5c7a, 0.3, 1.1, 0.4), ball(0.12, 0.12, 0.12, 0xff5c7a, -0.3, 0.85, 0.35)); break;
    case 'fern': for (let i = 0; i < 6; i++) { const h = new THREE.Group(); h.rotation.set(-0.55, i * 1.047, 0); h.add(ball(0.24, 0.05, 1.0, i % 2 ? 0x4fb857 : 0x6fd06a, 0, 0.3, 0.45)); g.add(h); } break;
    case 'rock': g.add(ball(1.3, 0.85, 1.1, 0x8e98ad, 0, 0.32, 0), ball(0.75, 0.6, 0.7, 0xa4aec2, 0.4, 0.62, 0.1), ball(0.5, 0.35, 0.5, 0x8e98ad, -0.5, 0.2, 0.35)); break;
    case 'mushroom': g.add(tube(0.07, 0.1, 0.42, 0xfff1d6, 0, 0.21, 0), ball(0.7, 0.36, 0.7, 0xe2485a, 0, 0.5, 0), ball(0.14, 0.08, 0.14, 0xffffff, 0.17, 0.64, 0.1), ball(0.11, 0.07, 0.11, 0xffffff, -0.15, 0.62, -0.12), ball(0.1, 0.06, 0.1, 0xffffff, 0, 0.67, -0.02), ball(0.4, 0.05, 0.4, 0x9dffd8, 0, 0.4, 0, { glow: true })); break;
    case 'bones': g.add(boneStick(0.8, 0, 0.07, 0), boneStick(0.55, 0.2, 0.07, 0.3, Math.PI / 2, 1.2)); for (let i = 0; i < 4; i++) { const r = ring(0.2, 0.025, BONE, -0.3 + i * 0.2, 0.2, -0.35); r.rotation.set(0, Math.PI / 2, 0); g.add(r); } break;
    case 'skull': g.add(ball(0.5, 0.44, 0.52, BONE, 0, 0.3, 0), ball(0.32, 0.2, 0.3, BONE, 0, 0.12, 0.2), ball(0.13, 0.15, 0.06, 0x241a14, 0.1, 0.33, 0.23), ball(0.13, 0.15, 0.06, 0x241a14, -0.1, 0.33, 0.23), ball(0.05, 0.07, 0.04, 0x241a14, 0, 0.2, 0.27)); for (const sx of [0.08, -0.08]) { const f = cone(0.03, 0.14, BONE, sx, 0.02, 0.3); f.rotation.x = Math.PI; g.add(f); } break;
    case 'crate': g.add(ball(1.1, 0.95, 1.1, 0x9a6a3a, 0, 0.42, 0, { line: true }), ball(0.55, 0.55, 0.06, 0xb3261e, 0, 0.45, 0.56), ball(1.16, 0.1, 1.16, 0x6b4423, 0, 0.75, 0), ball(1.16, 0.1, 1.16, 0x6b4423, 0, 0.12, 0)); break;
    case 'banner': {
      // the Claw Legion's flag: red cloth, three black claw strokes (an invented emblem)
      g.add(tube(0.07, 0.09, 5.2, 0x5a3820, 0, 2.6, 0), ball(0.24, 0.24, 0.24, 0xe8dcc0, 0, 5.3, 0), ball(1.5, 2.2, 0.08, 0xb3261e, 0.85, 3.9, 0));
      for (let i = -1; i <= 1; i++) { const c = ball(0.14, 1.2, 0.1, 0x111111, 0.85 + i * 0.32, 3.9, 0.05); c.rotation.z = 0.28; g.add(c); }
      break;
    }
    case 'gate': {
      // two huge curved tusks, a beam of bone with teeth hanging from it, a watching skull and claw marks
      for (const s of [1, -1]) {
        for (let i = 0; i < 5; i++) { const seg = tube(0.3 - i * 0.045, 0.34 - i * 0.045, 1.15, BONE, s * (2.9 - i * i * 0.08), 0.5 + i * 1.02, 0); seg.rotation.z = s * i * 0.1; g.add(seg); }
        for (let i = 0; i < 3; i++) { const cl = limb(0.04, 1.2, 0xb3261e); cl.position.set(s * 2.9 + (i - 1) * 0.16, 1.6, 0.32); cl.rotation.z = 0.25; g.add(cl); }
      }
      g.add(boneStick(5.4, 0, 4.55, 0));
      for (let i = 0; i < 7; i++) { const t = cone(0.1, 0.6 + (i % 2) * 0.2, BONE, -2.1 + i * 0.7, 4.15, 0); t.rotation.x = Math.PI; g.add(t); }
      g.add(ball(0.7, 0.6, 0.7, BONE, 0, 5.0, 0), ball(0.16, 0.14, 0.05, 0xffe14a, 0.15, 5.05, 0.33, { glow: true }), ball(0.16, 0.14, 0.05, 0xffe14a, -0.15, 5.05, 0.33, { glow: true }));
      break;
    }
  }
  return g;
}
void mat;
