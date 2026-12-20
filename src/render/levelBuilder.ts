import * as THREE from 'three';
import type { Block, LevelDef, Mat } from '../core/level';
import { bx } from './blocky';

const COLORS: Record<Mat, number> = { grass: 0x4f9a3a, dirt: 0x7a5636, stone: 0x868b93, wood: 0x6b4423, leaf: 0x2f7d32, water: 0x2f7fb5, dark: 0x1b3626 };
const UNIT = new THREE.BoxGeometry(1, 1, 1);

/** Lambert material that draws faint 1 m seams in world space, so big slabs read as stacked toy blocks. */
function blockMaterial(): THREE.Material {
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWp; varying vec3 vWn;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vWp = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
        #else
          vWp = (modelMatrix * vec4(transformed, 1.0)).xyz;
        #endif
        vWn = normal;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWp; varying vec3 vWn;')
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
        vec3 d = abs(fract(vWp + 0.5) - 0.5);
        vec3 nn = abs(vWn);
        float e = 1.0;
        if (nn.x < 0.5) e = min(e, d.x);
        if (nn.y < 0.5) e = min(e, d.y);
        if (nn.z < 0.5) e = min(e, d.z);
        float seam = smoothstep(0.0, 0.035, e);
        float top = step(0.5, vWn.y);
        gl_FragColor.rgb *= mix(0.80, 1.0, seam) * mix(0.90, 1.0, top);`);
  };
  return m;
}

function hash(i: number): number { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

export function buildLevel(def: LevelDef): THREE.Group {
  const g = new THREE.Group();
  const byMat = new Map<Mat, { b: Block; top?: boolean }[]>();
  const push = (mat: Mat, b: Block) => { let a = byMat.get(mat); if (!a) byMat.set(mat, a = []); a.push({ b }); };
  for (const b of def.blocks) {
    if (b.mat === 'grass' && b.max.y - b.min.y > 0.4) {
      push('dirt', { ...b, max: { ...b.max, y: b.max.y - 0.3 } });
      push('grass', { ...b, min: { ...b.min, y: b.max.y - 0.3 } });
    } else push(b.mat, b);
  }
  const m4 = new THREE.Matrix4(), p = new THREE.Vector3(), s = new THREE.Vector3(), q = new THREE.Quaternion(), c = new THREE.Color();
  for (const [mat, list] of byMat) {
    const mesh = new THREE.InstancedMesh(UNIT, blockMaterial(), list.length);
    list.forEach(({ b }, i) => {
      p.set((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2);
      s.set(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z);
      mesh.setMatrixAt(i, m4.compose(p, q, s));
      c.setHex(COLORS[mat]).multiplyScalar(0.9 + hash(i + mat.length * 17) * 0.2);
      mesh.setColorAt(i, c);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.receiveShadow = true;
    mesh.castShadow = mat === 'wood' || mat === 'stone' || mat === 'leaf';
    mesh.frustumCulled = false;
    g.add(mesh);
  }
  const waterMat = new THREE.MeshLambertMaterial({ color: COLORS.water, transparent: true, opacity: 0.62, depthWrite: false });
  for (const w of def.water) {
    const m = new THREE.Mesh(UNIT, waterMat);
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

function buildProp(kind: LevelDef['props'][number]['kind'], x: number, y: number, z: number, scale: number, yaw: number): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z); g.rotation.y = yaw; g.scale.setScalar(scale);
  const bone = 0xe8e0cc;
  switch (kind) {
    case 'bush': g.add(bx(1.2, 0.8, 1.1, 0x2c6e2f, 0, 0.4, 0), bx(0.8, 0.6, 0.8, 0x3d8a3a, 0.3, 0.9, 0.1), bx(0.5, 0.4, 0.5, 0x3d8a3a, -0.4, 0.75, -0.2)); break;
    case 'fern': for (let i = 0; i < 5; i++) { const l = bx(0.14, 0.05, 0.9, 0x3f9a45, 0, 0.35, 0.4); const h = new THREE.Group(); h.rotation.set(-0.5, i * 1.256, 0); h.add(l); g.add(h); } break;
    case 'rock': g.add(bx(1.1, 0.7, 0.9, 0x7c8087, 0, 0.35, 0), bx(0.6, 0.45, 0.6, 0x90949b, 0.35, 0.75, 0.1)); break;
    case 'mushroom': g.add(bx(0.16, 0.4, 0.16, 0xe8dcc0, 0, 0.2, 0), bx(0.6, 0.2, 0.6, 0xb03a48, 0, 0.5, 0), bx(0.12, 0.06, 0.12, 0xf5efe0, 0.15, 0.61, 0.1), bx(0.3, 0.05, 0.3, 0x8affd0, 0, 0.39, 0, true)); break;
    case 'bones': g.add(bx(0.9, 0.08, 0.1, bone, 0, 0.05, 0), bx(0.1, 0.08, 0.6, bone, 0.2, 0.05, 0.15)); for (let i = 0; i < 4; i++) g.add(bx(0.06, 0.3, 0.06, bone, -0.3 + i * 0.2, 0.2, -0.25)); g.add(bx(0.8, 0.06, 0.06, bone, 0, 0.36, -0.25)); break;
    case 'skull': g.add(bx(0.42, 0.36, 0.5, bone, 0, 0.26, 0), bx(0.3, 0.14, 0.26, bone, 0, 0.1, 0.3), bx(0.09, 0.09, 0.03, 0x15100c, 0.1, 0.3, 0.255), bx(0.09, 0.09, 0.03, 0x15100c, -0.1, 0.3, 0.255), bx(0.05, 0.14, 0.05, bone, 0.09, 0.0, 0.4), bx(0.05, 0.14, 0.05, bone, -0.09, 0.0, 0.4)); break;
    case 'gate':
      // two huge tusk-like posts, a beam of bones across the top, and claw marks
      g.add(bx(0.5, 4.6, 0.5, bone, -2.7, 2.3, 0), bx(0.5, 4.6, 0.5, bone, 2.7, 2.3, 0), bx(6.2, 0.35, 0.4, bone, 0, 4.4, 0));
      for (let i = 0; i < 7; i++) g.add(bx(0.14, 0.7, 0.14, bone, -2.1 + i * 0.7, 3.95, 0));
      for (let i = 0; i < 3; i++) { const cl = bx(0.08, 1.3, 0.03, 0x8a1f1f, -2.7 + (i - 1) * 0.14, 2.2, 0.27); cl.rotation.z = 0.25; g.add(cl); }
      g.add(bx(0.5, 0.45, 0.55, bone, 0, 4.85, 0), bx(0.1, 0.1, 0.03, 0xffe14a, 0.12, 4.9, 0.29, true), bx(0.1, 0.1, 0.03, 0xffe14a, -0.12, 4.9, 0.29, true));
      break;
  }
  return g;
}
