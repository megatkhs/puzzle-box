export type GameKind = 'bang' | 'ball';

export interface StageDef {
  id: number;
  z: number;
  x: number;
  game: GameKind;
  defaultStars: number;
}

export type PropKind = 'house' | 'chick' | 'ring' | 'box' | 'block' | 'tree' | 'bush';

export interface PropDef {
  id: string;
  kind: PropKind;
  x: number;
  z: number;
  scale: number;
  rotY: number;
  /** どのステージまで到達すると色づき／登場するか（0は最初から表示） */
  unlockAt: number;
  color?: string;
  phase?: number;
}

/** ステージ数と初期到達ステージ */
export const STAGE_COUNT = 8;
export const DEFAULT_REACHED = 4;

/** 道の奥行き範囲（手前〜最奥） */
export const ROAD_Z_MIN = -1.2;
export const ROAD_Z_MAX = 15.8;

/** うねうね道の中心 X 座標（A案・B案で共通） */
export function pathX(z: number): number {
  return Math.sin(z * 0.56 - 0.35) * 1.48 + Math.sin(z * 0.24 + 0.4) * 0.32;
}

/** 道の接線角度（ラジアン） */
export function pathAngle(z: number): number {
  const eps = 0.05;
  return Math.atan2(pathX(z + eps) - pathX(z - eps), eps * 2);
}

/** ステージノード定義（1〜5: BOMB BOOM BANG、6〜8: ボムスコ） */
export const STAGES: StageDef[] = Array.from({ length: STAGE_COUNT }, (_, i) => {
  const id = i + 1;
  const z = 0.6 + i * 1.95;
  const game: GameKind = id <= 5 ? 'bang' : 'ball';
  const defaultStars = id === 1 ? 3 : id === 2 ? 2 : id === 3 ? 3 : 0;
  return { id, z, x: pathX(z), game, defaultStars };
});

/** 2案共通のテーマカラー（既存 --bg / --ink / --accent と調和） */
export const COLORS = {
  skyTop: '#cbe6f5',
  skyMid: '#e8f3f4',
  skyHorizon: '#f8eedc',
  grass: '#c4dfad',
  grassDark: '#9ec488',
  grassLight: '#d5ecc0',
  road: '#f6ead4',
  roadEdge: '#dec69f',
  roadStone: '#efe0c6',
  creamWall: '#fff6e7',
  roofCoral: '#e07a5f',
  roofMint: '#63b5a2',
  roofMustard: '#e8b64d',
  wood: '#c89566',
  woodDark: '#a06e45',
  windowBlue: '#8cc9e0',
  chickYellow: '#ffd64d',
  chickBelly: '#ffe788',
  beakOrange: '#f08732',
  cheekPink: '#f5a198',
  combRed: '#e07a5f',
  ringCoral: '#e07a5f',
  ringYellow: '#f2c64d',
  ringBlue: '#69b4d4',
  boxNavy: '#687eb0',
  boxNavyDark: '#516593',
  boxMoon: '#ffe38d',
  cloudWhite: '#fdfbf6',
  treeMint: '#7ec48f',
  treeWarm: '#94cf86',
  treeOlive: '#a4ca7a',
  blockPeach: '#f2a488',
  blockSky: '#87c5de',
  blockButter: '#f6d57a',
  blockLavender: '#b4a0d6',
  bushFront: '#7eb777',
  bushFrontLight: '#97cb8a',
  ink: '#3b3346',
};

/** おもちゃ・小物配置（A案・B案で同じ位置・進行連動） */
export const PROPS: PropDef[] = [
  // 手前ボカシ確認用の前景オブジェクト（道の左右の端に配置して番号を邪魔しない）
  { id: 'bush-f-l', kind: 'bush', x: -3.2, z: -0.9, scale: 1.35, rotY: 0.3, unlockAt: 0, color: COLORS.bushFront },
  {
    id: 'bush-f-r',
    kind: 'bush',
    x: 3.15,
    z: -0.5,
    scale: 1.25,
    rotY: -0.4,
    unlockAt: 0,
    color: COLORS.bushFrontLight,
  },
  {
    id: 'block-f-r',
    kind: 'block',
    x: 2.85,
    z: 0.35,
    scale: 0.9,
    rotY: -0.35,
    unlockAt: 0,
    color: COLORS.blockButter,
  },

  // 積み木の家（左・右・奥）
  { id: 'house-1', kind: 'house', x: -2.9, z: 2.7, scale: 1.08, rotY: 0.38, unlockAt: 0, color: COLORS.roofCoral },
  { id: 'house-2', kind: 'house', x: 2.95, z: 6.9, scale: 1.0, rotY: -0.45, unlockAt: 3, color: COLORS.roofMint },
  { id: 'house-3', kind: 'house', x: -2.85, z: 11.4, scale: 1.12, rotY: 0.28, unlockAt: 6, color: COLORS.roofMustard },

  // ひよこ（ちょこちょこ揺れるマスコット）
  { id: 'chick-1', kind: 'chick', x: 2.05, z: 2.0, scale: 0.92, rotY: -0.55, unlockAt: 0, phase: 0 },
  { id: 'chick-2', kind: 'chick', x: -1.95, z: 5.7, scale: 0.86, rotY: 0.65, unlockAt: 2, phase: 1.6 },
  { id: 'chick-3', kind: 'chick', x: 2.15, z: 9.9, scale: 0.95, rotY: -0.4, unlockAt: 5, phase: 3.1 },

  // 輪投げ（カラフルなリング）
  { id: 'ring-1', kind: 'ring', x: 2.45, z: 4.15, scale: 1.05, rotY: 0.25, unlockAt: 0 },
  { id: 'ring-2', kind: 'ring', x: -2.4, z: 8.6, scale: 0.95, rotY: -0.3, unlockAt: 4 },

  // 月と雲の描かれたおもちゃ箱
  { id: 'box-1', kind: 'box', x: -3.1, z: 6.5, scale: 1.05, rotY: 0.42, unlockAt: 0 },
  { id: 'box-2', kind: 'box', x: 2.75, z: 13.0, scale: 1.15, rotY: -0.36, unlockAt: 7 },

  // 積み木ブロック
  { id: 'block-1', kind: 'block', x: -2.05, z: 1.35, scale: 0.72, rotY: 0.45, unlockAt: 0, color: COLORS.blockSky },
  { id: 'block-2', kind: 'block', x: 2.4, z: 5.4, scale: 0.68, rotY: -0.22, unlockAt: 3, color: COLORS.blockPeach },
  { id: 'block-3', kind: 'block', x: -1.95, z: 9.8, scale: 0.78, rotY: 0.55, unlockAt: 5, color: COLORS.blockLavender },
  { id: 'block-4', kind: 'block', x: 1.9, z: 11.7, scale: 0.74, rotY: -0.5, unlockAt: 6, color: COLORS.blockSky },

  // ミニチュアの木（奥行き・かわいさ）
  { id: 'tree-1', kind: 'tree', x: -3.8, z: 4.5, scale: 1.05, rotY: 0.1, unlockAt: 0, color: COLORS.treeMint },
  { id: 'tree-2', kind: 'tree', x: 3.9, z: 3.1, scale: 0.92, rotY: 0.6, unlockAt: 0, color: COLORS.treeWarm },
  { id: 'tree-3', kind: 'tree', x: 3.85, z: 8.6, scale: 1.15, rotY: 0.2, unlockAt: 4, color: COLORS.treeOlive },
  { id: 'tree-4', kind: 'tree', x: -3.95, z: 13.4, scale: 1.1, rotY: 0.4, unlockAt: 6, color: COLORS.treeMint },
  { id: 'tree-5', kind: 'tree', x: 0.65, z: 14.8, scale: 0.95, rotY: 0.9, unlockAt: 0, color: COLORS.treeWarm },
];

export type CurvePreset = 'flat' | 'gentle' | 'strong';

export const CURVE_VALUES: Record<CurvePreset, { value: number; label: string }> = {
  flat: { value: 0, label: '平面 (R=0)' },
  gentle: { value: 0.026, label: '緩いR' },
  strong: { value: 0.052, label: '強めR' },
};

export interface ProtoState {
  progress: number;
  reached: number;
  blurEnabled: boolean;
  reducedMotion: boolean;
  showHitboxes: boolean;
  curve: CurvePreset;
  selectedStage: number | null;
}
