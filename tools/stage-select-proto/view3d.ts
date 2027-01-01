import {
  COLORS,
  CURVE_VALUES,
  PROPS,
  type PropDef,
  type ProtoState,
  pathX,
  ROAD_Z_MAX,
  ROAD_Z_MIN,
  STAGES,
} from './data.ts';
import { createNodeButton, syncNodeButton, type ViewHandle } from './view2d.ts';

type Vec3 = [number, number, number];
type Mat4 = Float32Array;

interface MeshBuilder {
  pos: number[];
  norm: number[];
  col: number[];
}

function hexToRgb(hex: string): Vec3 {
  const clean = hex.replace('#', '');
  const n = Number.parseInt(clean, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function sub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function norm3(v: Vec3): Vec3 {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
}

function transformPoint(p: Vec3, ox: number, oy: number, oz: number, rotY: number, scale: number): Vec3 {
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  const x = p[0] * scale;
  const y = p[1] * scale;
  const z = p[2] * scale;
  return [x * c + z * s + ox, y + oy, -x * s + z * c + oz];
}

/** 必ず指定法線方向から見て反時計回り（CCW）になるよう三角形を積む */
function pushTri(mb: MeshBuilder, a: Vec3, b: Vec3, c: Vec3, color: Vec3, desiredNormal?: Vec3): void {
  const raw = norm3(cross(sub(b, a), sub(c, a)));
  if (desiredNormal && dot(raw, desiredNormal) < 0) {
    mb.pos.push(...a, ...c, ...b);
    mb.norm.push(...desiredNormal, ...desiredNormal, ...desiredNormal);
  } else {
    const n = desiredNormal ?? raw;
    mb.pos.push(...a, ...b, ...c);
    mb.norm.push(...n, ...n, ...n);
  }
  mb.col.push(...color, ...color, ...color);
}

function pushQuad(mb: MeshBuilder, a: Vec3, b: Vec3, c: Vec3, d: Vec3, color: Vec3, desiredNormal?: Vec3): void {
  pushTri(mb, a, b, c, color, desiredNormal);
  pushTri(mb, a, c, d, color, desiredNormal);
}

function addBox(
  mb: MeshBuilder,
  cx: number,
  cy: number,
  cz: number,
  w: number,
  h: number,
  d: number,
  color: Vec3,
): void {
  const hx = w * 0.5;
  const hy = h * 0.5;
  const hz = d * 0.5;
  const p = (x: number, y: number, z: number): Vec3 => [cx + x, cy + y, cz + z];
  pushQuad(mb, p(-hx, -hy, hz), p(hx, -hy, hz), p(hx, hy, hz), p(-hx, hy, hz), color, [0, 0, 1]);
  pushQuad(mb, p(hx, -hy, -hz), p(-hx, -hy, -hz), p(-hx, hy, -hz), p(hx, hy, -hz), color, [0, 0, -1]);
  pushQuad(mb, p(hx, -hy, hz), p(hx, -hy, -hz), p(hx, hy, -hz), p(hx, hy, hz), color, [1, 0, 0]);
  pushQuad(mb, p(-hx, -hy, -hz), p(-hx, -hy, hz), p(-hx, hy, hz), p(-hx, hy, -hz), color, [-1, 0, 0]);
  pushQuad(mb, p(-hx, hy, hz), p(hx, hy, hz), p(hx, hy, -hz), p(-hx, hy, -hz), color, [0, 1, 0]);
  pushQuad(mb, p(-hx, -hy, -hz), p(hx, -hy, -hz), p(hx, -hy, hz), p(-hx, -hy, hz), color, [0, -1, 0]);
}

function addPrismRoof(
  mb: MeshBuilder,
  cx: number,
  baseY: number,
  cz: number,
  w: number,
  h: number,
  d: number,
  color: Vec3,
): void {
  const hx = w * 0.5;
  const hz = d * 0.5;
  const fl: Vec3 = [cx - hx, baseY, cz - hz]; // カメラ側 (-Z) 左
  const fr: Vec3 = [cx + hx, baseY, cz - hz]; // カメラ側 (-Z) 右
  const bl: Vec3 = [cx - hx, baseY, cz + hz];
  const br: Vec3 = [cx + hx, baseY, cz + hz];
  const tf: Vec3 = [cx, baseY + h, cz - hz];
  const tb: Vec3 = [cx, baseY + h, cz + hz];
  // 妻壁（前後）
  pushTri(mb, fr, fl, tf, color, [0, 0, -1]);
  pushTri(mb, bl, br, tb, color, [0, 0, 1]);
  // 屋根の左右斜面
  pushQuad(mb, fl, bl, tb, tf, color, norm3([-h, hx, 0]));
  pushQuad(mb, br, fr, tf, tb, color, norm3([h, hx, 0]));
  pushQuad(mb, fl, fr, br, bl, color, [0, -1, 0]);
}

function addCylinder(
  mb: MeshBuilder,
  cx: number,
  baseY: number,
  cz: number,
  rTop: number,
  rBot: number,
  h: number,
  segs: number,
  color: Vec3,
): void {
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const c0 = Math.cos(a0);
    const s0 = Math.sin(a0);
    const c1 = Math.cos(a1);
    const s1 = Math.sin(a1);
    const b0: Vec3 = [cx + c0 * rBot, baseY, cz + s0 * rBot];
    const b1: Vec3 = [cx + c1 * rBot, baseY, cz + s1 * rBot];
    const t0: Vec3 = [cx + c0 * rTop, baseY + h, cz + s0 * rTop];
    const t1: Vec3 = [cx + c1 * rTop, baseY + h, cz + s1 * rTop];
    const midA = (a0 + a1) * 0.5;
    pushQuad(mb, b0, b1, t1, t0, color, norm3([Math.cos(midA), (rBot - rTop) / Math.max(h, 0.01), Math.sin(midA)]));
    if (rTop > 0.001) pushTri(mb, [cx, baseY + h, cz], t1, t0, color, [0, 1, 0]);
    if (rBot > 0.001) pushTri(mb, [cx, baseY, cz], b0, b1, color, [0, -1, 0]);
  }
}

function addSphere(
  mb: MeshBuilder,
  cx: number,
  cy: number,
  cz: number,
  rx: number,
  ry: number,
  rz: number,
  rings: number,
  segs: number,
  color: Vec3,
): void {
  const pt = (r: number, s: number): Vec3 => {
    const phi = (r / rings) * Math.PI;
    const theta = (s / segs) * Math.PI * 2;
    return [
      cx + Math.sin(phi) * Math.cos(theta) * rx,
      cy + Math.cos(phi) * ry,
      cz + Math.sin(phi) * Math.sin(theta) * rz,
    ];
  };
  const outNormal = (v: Vec3): Vec3 => norm3([v[0] - cx, v[1] - cy, v[2] - cz]);
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < segs; s++) {
      const a = pt(r, s);
      const b = pt(r + 1, s);
      const c = pt(r + 1, s + 1);
      const d = pt(r, s + 1);
      if (r > 0) {
        const n1 = outNormal([(a[0] + b[0] + d[0]) / 3, (a[1] + b[1] + d[1]) / 3, (a[2] + b[2] + d[2]) / 3]);
        pushTri(mb, a, b, d, color, n1);
      }
      if (r < rings - 1) {
        const n2 = outNormal([(b[0] + c[0] + d[0]) / 3, (b[1] + c[1] + d[1]) / 3, (b[2] + c[2] + d[2]) / 3]);
        pushTri(mb, b, c, d, color, n2);
      }
    }
  }
}

function addTorus(
  mb: MeshBuilder,
  cx: number,
  cy: number,
  cz: number,
  majorR: number,
  minorR: number,
  segs: number,
  sides: number,
  color: Vec3,
): void {
  const pt = (i: number, j: number): Vec3 => {
    const u = (i / segs) * Math.PI * 2;
    const v = (j / sides) * Math.PI * 2;
    const r = majorR + Math.cos(v) * minorR;
    return [cx + Math.cos(u) * r, cy + Math.sin(v) * minorR, cz + Math.sin(u) * r];
  };
  for (let i = 0; i < segs; i++) {
    for (let j = 0; j < sides; j++) {
      const a = pt(i, j);
      const b = pt(i + 1, j);
      const c = pt(i + 1, j + 1);
      const d = pt(i, j + 1);
      const uMid = ((i + 0.5) / segs) * Math.PI * 2;
      const vMid = ((j + 0.5) / sides) * Math.PI * 2;
      const n = norm3([Math.cos(uMid) * Math.cos(vMid), Math.sin(vMid), Math.sin(uMid) * Math.cos(vMid)]);
      pushQuad(mb, a, b, c, d, color, n);
    }
  }
}

/** Z軸（カメラ側 -Z 向き）に尖る小さな三角錐（くちばし等） */
function addBeakFront(mb: MeshBuilder, cx: number, cy: number, cz: number, color: Vec3): void {
  const tip: Vec3 = [cx, cy - 0.02, cz - 0.16];
  const t: Vec3 = [cx, cy + 0.055, cz];
  const b: Vec3 = [cx, cy - 0.065, cz];
  const l: Vec3 = [cx - 0.07, cy - 0.005, cz];
  const r: Vec3 = [cx + 0.07, cy - 0.005, cz];
  pushTri(mb, l, t, tip, color, norm3([-0.6, 0.7, -0.7]));
  pushTri(mb, t, r, tip, color, norm3([0.6, 0.7, -0.7]));
  pushTri(mb, r, b, tip, color, norm3([0.6, -0.7, -0.7]));
  pushTri(mb, b, l, tip, color, norm3([-0.6, -0.7, -0.7]));
}

function addShadowDisc(mb: MeshBuilder, cx: number, cz: number, rx: number, rz: number): void {
  const segs = 14;
  const col = hexToRgb('#8ab275');
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    pushTri(
      mb,
      [cx, 0.014, cz],
      [cx + Math.cos(a1) * rx, 0.014, cz + Math.sin(a1) * rz],
      [cx + Math.cos(a0) * rx, 0.014, cz + Math.sin(a0) * rz],
      col,
      [0, 1, 0],
    );
  }
}

/** カメラは -Z 側から +Z を見るため、おもちゃの「正面」は -Z 側で作る */
function buildPropMesh(prop: PropDef): MeshBuilder {
  const mb: MeshBuilder = { pos: [], norm: [], col: [] };
  switch (prop.kind) {
    case 'house': {
      addShadowDisc(mb, 0, 0, 0.94, 0.84);
      addBox(mb, 0, 0.48, 0, 1.16, 0.96, 1.0, hexToRgb(COLORS.creamWall));
      addPrismRoof(mb, 0, 0.94, 0, 1.42, 0.68, 1.18, hexToRgb(prop.color ?? COLORS.roofCoral));
      addBox(mb, 0.3, 1.38, 0.16, 0.19, 0.36, 0.19, hexToRgb('#d9a27c'));
      // 正面（-Z 側）：ドア・窓・丸窓
      addBox(mb, 0, 0.27, -0.52, 0.32, 0.52, 0.07, hexToRgb(COLORS.wood));
      addSphere(mb, 0.09, 0.26, -0.57, 0.032, 0.032, 0.032, 3, 5, hexToRgb('#ffe38d'));
      addBox(mb, -0.35, 0.58, -0.52, 0.22, 0.22, 0.06, hexToRgb(COLORS.windowBlue));
      addBox(mb, 0.35, 0.58, -0.52, 0.22, 0.22, 0.06, hexToRgb(COLORS.windowBlue));
      addBox(mb, 0, 1.2, -0.59, 0.2, 0.2, 0.04, hexToRgb(COLORS.creamWall));
      addBox(mb, 0, 1.2, -0.61, 0.12, 0.12, 0.04, hexToRgb(COLORS.windowBlue));
      break;
    }
    case 'chick': {
      const y = hexToRgb(COLORS.chickYellow);
      const o = hexToRgb(COLORS.beakOrange);
      const pink = hexToRgb(COLORS.cheekPink);
      addShadowDisc(mb, 0, 0, 0.44, 0.4);
      // ぷっくりした体と頭
      addSphere(mb, 0, 0.36, 0, 0.35, 0.31, 0.33, 6, 9, y);
      addSphere(mb, 0, 0.72, -0.05, 0.27, 0.25, 0.25, 6, 9, y);
      // とさか
      addSphere(mb, 0, 0.99, -0.04, 0.07, 0.11, 0.08, 4, 6, hexToRgb(COLORS.combRed));
      // 羽
      addSphere(mb, -0.34, 0.38, 0, 0.1, 0.14, 0.18, 4, 6, hexToRgb('#f0be2e'));
      addSphere(mb, 0.34, 0.38, 0, 0.1, 0.14, 0.18, 4, 6, hexToRgb('#f0be2e'));
      // 正面（-Z 側）：くちばし・目・ほっぺ
      addBeakFront(mb, 0, 0.69, -0.26, o);
      addSphere(mb, -0.105, 0.77, -0.26, 0.04, 0.045, 0.03, 3, 6, hexToRgb(COLORS.ink));
      addSphere(mb, 0.105, 0.77, -0.26, 0.04, 0.045, 0.03, 3, 6, hexToRgb(COLORS.ink));
      addSphere(mb, -0.165, 0.69, -0.24, 0.055, 0.038, 0.025, 3, 5, pink);
      addSphere(mb, 0.165, 0.69, -0.24, 0.055, 0.038, 0.025, 3, 5, pink);
      // 足
      addBox(mb, -0.12, 0.045, -0.1, 0.09, 0.06, 0.18, o);
      addBox(mb, 0.12, 0.045, -0.1, 0.09, 0.06, 0.18, o);
      break;
    }
    case 'ring': {
      addShadowDisc(mb, 0, 0, 0.58, 0.54);
      addCylinder(mb, 0, 0, 0, 0.45, 0.49, 0.14, 12, hexToRgb(COLORS.wood));
      addCylinder(mb, 0, 0.12, 0, 0.065, 0.07, 0.9, 8, hexToRgb(COLORS.woodDark));
      addSphere(mb, 0, 1.04, 0, 0.095, 0.095, 0.095, 4, 7, hexToRgb('#d9a675'));
      addTorus(mb, 0, 0.25, 0, 0.35, 0.088, 14, 6, hexToRgb(COLORS.ringBlue));
      addTorus(mb, 0, 0.45, 0, 0.285, 0.082, 14, 6, hexToRgb(COLORS.ringYellow));
      addTorus(mb, 0, 0.64, 0, 0.215, 0.075, 14, 6, hexToRgb(COLORS.ringCoral));
      break;
    }
    case 'box': {
      addShadowDisc(mb, 0, 0, 0.8, 0.7);
      addBox(mb, 0, 0.42, 0, 1.06, 0.84, 0.84, hexToRgb(COLORS.boxNavy));
      addBox(mb, 0, 0.9, 0, 1.18, 0.18, 0.96, hexToRgb('#7c93c6'));
      // 正面（-Z 側）：月と雲のレリーフ
      addSphere(mb, -0.18, 0.48, -0.43, 0.2, 0.2, 0.05, 5, 9, hexToRgb(COLORS.boxMoon));
      addSphere(mb, -0.09, 0.51, -0.46, 0.15, 0.15, 0.04, 4, 7, hexToRgb(COLORS.boxNavy));
      addSphere(mb, 0.17, 0.32, -0.44, 0.14, 0.11, 0.05, 4, 7, hexToRgb(COLORS.cloudWhite));
      addSphere(mb, 0.29, 0.35, -0.44, 0.12, 0.11, 0.05, 4, 7, hexToRgb(COLORS.cloudWhite));
      addSphere(mb, 0.21, 0.58, -0.44, 0.04, 0.04, 0.025, 3, 5, hexToRgb('#fff2b5'));
      break;
    }
    case 'block': {
      addShadowDisc(mb, 0, 0, 0.48, 0.44);
      addBox(mb, 0, 0.24, 0, 0.64, 0.48, 0.58, hexToRgb(prop.color ?? COLORS.blockSky));
      addPrismRoof(mb, 0, 0.48, 0, 0.6, 0.42, 0.54, hexToRgb(COLORS.creamWall));
      break;
    }
    case 'tree': {
      addShadowDisc(mb, 0, 0, 0.58, 0.52);
      addCylinder(mb, 0, 0, 0, 0.12, 0.16, 0.72, 7, hexToRgb(COLORS.woodDark));
      const leaf = hexToRgb(prop.color ?? COLORS.treeMint);
      addSphere(mb, 0, 1.05, 0, 0.54, 0.48, 0.5, 6, 9, leaf);
      addSphere(mb, 0.22, 1.24, -0.08, 0.3, 0.27, 0.28, 5, 7, hexToRgb(COLORS.treeWarm));
      break;
    }
    case 'bush': {
      const b1 = hexToRgb(prop.color ?? COLORS.bushFront);
      const b2 = hexToRgb(COLORS.bushFrontLight);
      addSphere(mb, -0.35, 0.28, 0, 0.48, 0.36, 0.42, 5, 8, b1);
      addSphere(mb, 0.25, 0.34, -0.06, 0.52, 0.42, 0.46, 5, 8, b2);
      addSphere(mb, 0, 0.22, -0.2, 0.42, 0.28, 0.35, 5, 8, b1);
      break;
    }
  }

  // ワールド座標へ回転・平行移動
  for (let i = 0; i < mb.pos.length; i += 3) {
    const p = transformPoint([mb.pos[i], mb.pos[i + 1], mb.pos[i + 2]], prop.x, 0, prop.z, prop.rotY, prop.scale);
    mb.pos[i] = p[0];
    mb.pos[i + 1] = p[1];
    mb.pos[i + 2] = p[2];
    const n = transformPoint([mb.norm[i], mb.norm[i + 1], mb.norm[i + 2]], 0, 0, 0, prop.rotY, 1);
    const nn = norm3(n);
    mb.norm[i] = nn[0];
    mb.norm[i + 1] = nn[1];
    mb.norm[i + 2] = nn[2];
  }
  return mb;
}

function buildGroundAndRoad(): MeshBuilder {
  const mb: MeshBuilder = { pos: [], norm: [], col: [] };
  const xMin = -10.5;
  const xMax = 10.5;
  const zMin = -4.5;
  const zMax = 21.5;
  const nx = 20;
  const nz = 42;
  const grassA = hexToRgb(COLORS.grass);
  const grassB = hexToRgb(COLORS.grassLight);

  for (let iz = 0; iz < nz; iz++) {
    const z0 = zMin + ((zMax - zMin) * iz) / nz;
    const z1 = zMin + ((zMax - zMin) * (iz + 1)) / nz;
    for (let ix = 0; ix < nx; ix++) {
      const x0 = xMin + ((xMax - xMin) * ix) / nx;
      const x1 = xMin + ((xMax - xMin) * (ix + 1)) / nx;
      const col = (ix + iz) % 2 === 0 ? grassA : grassB;
      pushQuad(mb, [x0, 0, z0], [x0, 0, z1], [x1, 0, z1], [x1, 0, z0], col, [0, 1, 0]);
    }
  }

  // うねうね道リボン（縁 + 内側）
  const segs = 72;
  const edgeCol = hexToRgb(COLORS.roadEdge);
  const roadCol = hexToRgb(COLORS.road);
  const stoneCol = hexToRgb(COLORS.roadStone);
  for (let i = 0; i < segs; i++) {
    const z0 = ROAD_Z_MIN + ((ROAD_Z_MAX - ROAD_Z_MIN) * i) / segs;
    const z1 = ROAD_Z_MIN + ((ROAD_Z_MAX - ROAD_Z_MIN) * (i + 1)) / segs;
    const x0 = pathX(z0);
    const x1 = pathX(z1);
    const hwE = 0.86;
    const hwR = 0.68;
    pushQuad(
      mb,
      [x0 - hwE, 0.025, z0],
      [x1 - hwE, 0.025, z1],
      [x1 + hwE, 0.025, z1],
      [x0 + hwE, 0.025, z0],
      edgeCol,
      [0, 1, 0],
    );
    pushQuad(
      mb,
      [x0 - hwR, 0.042, z0],
      [x1 - hwR, 0.042, z1],
      [x1 + hwR, 0.042, z1],
      [x0 + hwR, 0.042, z0],
      i % 2 === 0 ? roadCol : stoneCol,
      [0, 1, 0],
    );
  }

  // ステージ下の円盤台座
  for (const st of STAGES) {
    addCylinder(mb, st.x, 0.04, st.z, 0.56, 0.64, 0.07, 16, hexToRgb('#fffaf2'));
    addCylinder(
      mb,
      st.x,
      0.09,
      st.z,
      0.44,
      0.48,
      0.055,
      16,
      hexToRgb(st.game === 'bang' ? COLORS.roofCoral : COLORS.roofMint),
    );
  }
  return mb;
}

function perspective(fovRad: number, aspect: number, near: number, far: number): Mat4 {
  const f = 1 / Math.tan(fovRad * 0.5);
  const nf = 1 / (near - far);
  // カメラが +Z 向きのため X を反転して右を +X（A案と同じ左右配置）にする。あわせて gl.frontFace(gl.CW) を使用
  return new Float32Array([
    -f / aspect,
    0,
    0,
    0,
    0,
    f,
    0,
    0,
    0,
    0,
    (far + near) * nf,
    -1,
    0,
    0,
    2 * far * near * nf,
    0,
  ]);
}

function lookAt(eye: Vec3, target: Vec3, up: Vec3): Mat4 {
  const z = norm3(sub(eye, target));
  const x = norm3(cross(up, z));
  const y = cross(z, x);
  return new Float32Array([
    x[0],
    y[0],
    z[0],
    0,
    x[1],
    y[1],
    z[1],
    0,
    x[2],
    y[2],
    z[2],
    0,
    -(x[0] * eye[0] + x[1] * eye[1] + x[2] * eye[2]),
    -(y[0] * eye[0] + y[1] * eye[1] + y[2] * eye[2]),
    -(z[0] * eye[0] + z[1] * eye[1] + z[2] * eye[2]),
    1,
  ]);
}

function mulMat4(a: Mat4, b: Mat4): Mat4 {
  const out = new Float32Array(16);
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 4; row++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + row] * b[col * 4 + k];
      out[col * 4 + row] = s;
    }
  }
  return out;
}

function projectPoint(vp: Mat4, p: Vec3, width: number, height: number): { x: number; y: number; w: number } {
  const x = vp[0] * p[0] + vp[4] * p[1] + vp[8] * p[2] + vp[12];
  const y = vp[1] * p[0] + vp[5] * p[1] + vp[9] * p[2] + vp[13];
  const w = vp[3] * p[0] + vp[7] * p[1] + vp[11] * p[2] + vp[15];
  if (w <= 0.001) return { x: -9999, y: -9999, w };
  return {
    x: ((x / w) * 0.5 + 0.5) * width,
    y: ((-y / w) * 0.5 + 0.5) * height,
    w,
  };
}

const VERT_SRC = `
attribute vec3 aPos;
attribute vec3 aNorm;
attribute vec3 aCol;

uniform mat4 uVP;
uniform float uFocusZ;
uniform float uCurve;
uniform float uBounceY;

varying vec3 vNorm;
varying vec3 vCol;
varying float vDist;

void main() {
  vec3 pos = aPos;
  pos.y += uBounceY;
  // 緩いRの地面湾曲（地面・道・おもちゃ・影がすべて同じ曲面に乗る）
  float dz = pos.z - uFocusZ;
  pos.y -= uCurve * dz * dz;
  vec3 n = aNorm;
  // y = -uCurve * dz^2 の傾きに合わせて法線の Z 成分を補正する
  n.z += 2.0 * uCurve * dz;
  vNorm = normalize(n);
  vCol = aCol;
  vDist = pos.z - uFocusZ;
  gl_Position = uVP * vec4(pos, 1.0);
}
`;

const FRAG_SRC = `
precision mediump float;

varying vec3 vNorm;
varying vec3 vCol;
varying float vDist;

uniform float uDimmed;

void main() {
  vec3 lightDir = normalize(vec3(0.4, 0.92, -0.45));
  float ndl = max(dot(vNorm, lightDir), 0.0);
  // 半球アンビエントで影側もやわらかい絵本トーンにする
  float hemi = vNorm.y * 0.5 + 0.5;
  vec3 ambient = mix(vec3(0.84, 0.80, 0.76), vec3(0.98, 0.98, 1.0), hemi) * 0.68;
  vec3 lit = vCol * (ambient + ndl * 0.36);

  // 未到達おもちゃは明るいミルキーなシルエット調にする
  float gray = dot(lit, vec3(0.299, 0.587, 0.114));
  vec3 milky = mix(vec3(gray), vec3(0.92, 0.90, 0.86), 0.55);
  lit = mix(lit, milky, uDimmed);

  // 奥の地平線フォグ（空グラデーションのクリーム色へ溶かす）
  float fog = smoothstep(6.0, 14.5, vDist);
  vec3 fogColor = vec3(0.96, 0.93, 0.86);
  vec3 finalColor = mix(lit, fogColor, fog);

  gl_FragColor = vec4(finalColor, 1.0);
}
`;

function compileShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader {
  const s = gl.createShader(type);
  if (!s) throw new Error('Shader 作成に失敗');
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(s) ?? 'Shader compile error');
  }
  return s;
}

interface GpuMesh {
  posBuf: WebGLBuffer;
  normBuf: WebGLBuffer;
  colBuf: WebGLBuffer;
  count: number;
}

function uploadMesh(gl: WebGLRenderingContext, mb: MeshBuilder): GpuMesh {
  const makeBuf = (arr: number[]) => {
    const buf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW);
    return buf;
  };
  return {
    posBuf: makeBuf(mb.pos),
    normBuf: makeBuf(mb.norm),
    colBuf: makeBuf(mb.col),
    count: mb.pos.length / 3,
  };
}

export function createView3D(
  container: HTMLElement,
  onSelect: (stageId: number) => void,
  onScrollChange: (progress: number) => void,
): ViewHandle {
  const canvas = document.createElement('canvas');
  canvas.className = 'v3d-canvas';
  const dofTop = document.createElement('div');
  dofTop.className = 'v3d-dof-top';
  const dofBottom = document.createElement('div');
  dofBottom.className = 'v3d-dof-bottom';
  const nodesLayer = document.createElement('div');
  nodesLayer.className = 'ss-nodes';

  const gl = canvas.getContext('webgl', { antialias: true, alpha: true });
  if (!gl) {
    const fb = document.createElement('div');
    fb.className = 'v3d-fallback';
    fb.textContent = 'この環境では WebGL が利用できません（実機・対応ブラウザでご確認ください）';
    container.append(fb);
    return {
      update() {},
      getFps: () => 0,
      dispose() {
        fb.remove();
      },
    };
  }

  const nodeBtns = STAGES.map((stage) => {
    const btn = createNodeButton(stage, onSelect);
    nodesLayer.append(btn);
    return { stage, btn };
  });

  container.append(canvas, dofTop, dofBottom, nodesLayer);

  const prog = gl.createProgram()!;
  gl.attachShader(prog, compileShader(gl, gl.VERTEX_SHADER, VERT_SRC));
  gl.attachShader(prog, compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC));
  gl.linkProgram(prog);
  gl.useProgram(prog);

  const aPos = gl.getAttribLocation(prog, 'aPos');
  const aNorm = gl.getAttribLocation(prog, 'aNorm');
  const aCol = gl.getAttribLocation(prog, 'aCol');
  const uVP = gl.getUniformLocation(prog, 'uVP');
  const uFocusZ = gl.getUniformLocation(prog, 'uFocusZ');
  const uCurve = gl.getUniformLocation(prog, 'uCurve');
  const uBounceY = gl.getUniformLocation(prog, 'uBounceY');
  const uDimmed = gl.getUniformLocation(prog, 'uDimmed');

  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.CULL_FACE);
  gl.frontFace(gl.CW); // perspective の X 反転に合わせて表面判定を反転
  gl.clearColor(0, 0, 0, 0);

  const groundMesh = uploadMesh(gl, buildGroundAndRoad());
  const propMeshes = PROPS.map((prop) => ({
    def: prop,
    mesh: uploadMesh(gl, buildPropMesh(prop)),
  }));

  function bindAndDraw(mesh: GpuMesh): void {
    gl!.bindBuffer(gl!.ARRAY_BUFFER, mesh.posBuf);
    gl!.enableVertexAttribArray(aPos);
    gl!.vertexAttribPointer(aPos, 3, gl!.FLOAT, false, 0, 0);

    gl!.bindBuffer(gl!.ARRAY_BUFFER, mesh.normBuf);
    gl!.enableVertexAttribArray(aNorm);
    gl!.vertexAttribPointer(aNorm, 3, gl!.FLOAT, false, 0, 0);

    gl!.bindBuffer(gl!.ARRAY_BUFFER, mesh.colBuf);
    gl!.enableVertexAttribArray(aCol);
    gl!.vertexAttribPointer(aCol, 3, gl!.FLOAT, false, 0, 0);

    gl!.drawArrays(gl!.TRIANGLES, 0, mesh.count);
  }

  let currentState: ProtoState | null = null;
  let isActive = true;
  let rafId = 0;
  let disposed = false;
  let fpsSmooth = 60;
  let framesInWindow = 0;
  let fpsWindowStart = performance.now();

  function resize(): void {
    const w = container.clientWidth || 300;
    const h = container.clientHeight || 500;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pw = Math.round(w * dpr);
    const ph = Math.round(h * dpr);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    gl!.viewport(0, 0, pw, ph);
  }

  function render(now: number): void {
    if (!currentState || !isActive || disposed) return;
    resize();

    const width = container.clientWidth || 300;
    const height = container.clientHeight || 500;
    // progress=0 でステージ1が画面下部に見やすく収まるよう開始位置を手前に広げる
    const focusZ = 1.2 + currentState.progress * 11.2;
    const curve = CURVE_VALUES[currentState.curve].value;

    const camX = Math.sin(currentState.progress * Math.PI * 1.1) * 0.22;
    const eye: Vec3 = [camX, 4.35, focusZ - 6.35];
    const target: Vec3 = [0, 0.35, focusZ + 3.2];
    const proj = perspective((44 * Math.PI) / 180, width / height, 0.4, 48);
    const view = lookAt(eye, target, [0, 1, 0]);
    const vp = mulMat4(proj, view);

    gl!.clear(gl!.COLOR_BUFFER_BIT | gl!.DEPTH_BUFFER_BIT);
    gl!.useProgram(prog);
    gl!.uniformMatrix4fv(uVP, false, vp);
    gl!.uniform1f(uFocusZ, focusZ);
    gl!.uniform1f(uCurve, curve);

    // 地面・道・台座
    gl!.uniform1f(uBounceY, 0);
    gl!.uniform1f(uDimmed, 0);
    bindAndDraw(groundMesh);

    // おもちゃ
    const t = now * 0.001;
    for (const item of propMeshes) {
      const locked = item.def.unlockAt > currentState.reached;
      const bounce =
        item.def.kind === 'chick' && !currentState.reducedMotion && !locked
          ? Math.abs(Math.sin(t * 2.8 + (item.def.phase ?? 0))) * 0.14
          : 0;
      gl!.uniform1f(uBounceY, bounce);
      gl!.uniform1f(uDimmed, locked ? 0.65 : 0);
      bindAndDraw(item.mesh);
    }

    // DOM オーバーレイのステージノードを同じ湾曲＋VP行列で投影
    // タップ枠（ボタン本体）は 44px 以上を保ちつつ、内側の円盤のみ遠近スケールを適用する
    for (const { stage, btn } of nodeBtns) {
      syncNodeButton(btn, stage, currentState);
      const dz = stage.z - focusZ;
      const curvedY = 0.28 - curve * dz * dz;
      const pt = projectPoint(vp, [stage.x, curvedY, stage.z], width, height);
      const inRange = dz > -5.3 && dz < 11.2 && pt.w > 0.6 && pt.y > -50 && pt.y < height + 50;
      const scale = Math.max(0.56, Math.min(1.08, (7.4 / Math.max(pt.w, 1.5)) * (width < 260 ? 0.86 : 1)));
      const fadeFar = dz > 7.2 ? Math.max(0, 1 - (dz - 7.2) / 3.8) : 1;
      const fadeNear = dz < -3.8 ? Math.max(0, 1 - (-3.8 - dz) / 1.5) : 1;
      const opacity = inRange ? Math.min(fadeFar, fadeNear) : 0;
      // 遠くで縮んで重なりやすいノードは誤タップ防止のため非アクティブにする
      const tappable = inRange && dz <= 6.8 && opacity > 0.25;

      btn.style.transform = `translate3d(${pt.x.toFixed(1)}px, ${pt.y.toFixed(1)}px, 0)`;
      btn.style.setProperty('--node-scale', scale.toFixed(3));
      btn.style.opacity = opacity.toFixed(3);
      btn.style.pointerEvents = tappable ? 'auto' : 'none';
      btn.style.zIndex = String(Math.round(300 - pt.w * 10));
    }
  }

  function tick(now: number): void {
    if (disposed || !isActive) {
      rafId = 0;
      return;
    }
    framesInWindow++;
    if (now - fpsWindowStart >= 500) {
      fpsSmooth = Math.round((framesInWindow * 1000) / (now - fpsWindowStart));
      framesInWindow = 0;
      fpsWindowStart = now;
    }
    render(now);
    if (currentState && !currentState.reducedMotion && isActive) {
      rafId = requestAnimationFrame(tick);
    } else {
      rafId = 0;
    }
  }

  // ドラッグ & ホイール操作（ドラッグ直後の誤タップを抑止）
  let dragging = false;
  let lastY = 0;
  let moved = 0;
  let suppressClick = false;
  const onPointerDown = (e: PointerEvent) => {
    dragging = true;
    lastY = e.clientY;
    moved = 0;
    suppressClick = false;
  };
  const onPointerMove = (e: PointerEvent) => {
    if (!dragging || !currentState) return;
    const dy = e.clientY - lastY;
    lastY = e.clientY;
    moved += Math.abs(dy);
    if (moved < 6) return;
    suppressClick = true;
    const next = Math.max(0, Math.min(1, currentState.progress + dy / 340));
    if (Math.abs(next - currentState.progress) > 0.0001) onScrollChange(next);
  };
  const onPointerUp = () => {
    dragging = false;
  };
  const onClickCapture = (e: MouseEvent) => {
    if (suppressClick) {
      e.stopPropagation();
      e.preventDefault();
      suppressClick = false;
    }
  };
  const onWheel = (e: WheelEvent) => {
    if (!currentState) return;
    e.preventDefault();
    const next = Math.max(0, Math.min(1, currentState.progress - e.deltaY / 900));
    onScrollChange(next);
  };

  container.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  container.addEventListener('click', onClickCapture, true);
  container.addEventListener('wheel', onWheel, { passive: false });

  const ro = new ResizeObserver(() => render(performance.now()));
  ro.observe(container);

  return {
    update(state: ProtoState, active = true): void {
      currentState = state;
      isActive = active;
      if (!active) {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
        return;
      }
      render(performance.now());
      if (!state.reducedMotion && !rafId) {
        fpsWindowStart = performance.now();
        framesInWindow = 0;
        rafId = requestAnimationFrame(tick);
      } else if (state.reducedMotion && rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    },
    getFps(): number {
      return !isActive || currentState?.reducedMotion ? 0 : fpsSmooth;
    },
    dispose(): void {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
      container.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      container.removeEventListener('click', onClickCapture, true);
      container.removeEventListener('wheel', onWheel);
      canvas.remove();
      dofTop.remove();
      dofBottom.remove();
      nodesLayer.remove();
    },
  };
}
