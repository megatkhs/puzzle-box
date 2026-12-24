import { range, rnd, shuffle } from './common.ts';

// ── ドカンと一掃：8×8 にブロックを置き、縦横にそろった列を消す（スコアを伸ばす、終わりのないゲーム） ──
// 盤面は 64 マスの配列。0＝空き、1〜BLOCK_KINDS＝色、BLOCK_GOLD＝一掃チャンスの金
export const BLOCK_N = 8;
export const BLOCK_KINDS = 7;
export const BLOCK_GOLD = 8;
/** 何列消すとルーレットが回るか */
export const BLOCK_FULL = 10;
export interface BlockPiece {
  /** 形の仲間（回転違いは同じ） */
  id: string;
  /** 左上を [0, 0] としたマス [x, y] */
  at: [number, number][];
  w: number;
  h: number;
  c: number;
}
const N = BLOCK_N,
  CELLS = range(N * N);

// 形と出やすさ。RARE は変わり種で、置きにくいので少なめに出し、盤面が混んできたらさらに減らす
const BASE: [id: string, weight: number][] = [
  ['1', 1],
  ['11', 3],
  ['111', 4],
  ['1111', 3],
  ['11111', 2],
  ['11/11', 5],
  ['111/111', 3],
  ['111/111/111', 2],
  ['10/11', 4],
  ['100/111', 3],
  ['001/111', 3],
  ['010/111', 4],
  ['110/011', 2],
  ['011/110', 2],
  ['100/100/111', 2],
];
const RARE: [id: string, weight: number][] = [
  ['10/01', 1.5],
  ['100/010/001', 0.8],
  ['110/111', 1.2],
  ['011/111', 1.2],
  ['101/111', 1.2],
  ['010/111/010', 0.8],
  ['111/010/010', 0.8],
  ['1000/1111', 0.8],
  ['0001/1111', 0.8],
  ['100/110/011', 0.6],
];
const CROWDED = 18, // これより多く埋まっていたら
  EASE = 0.2; // 変わり種の出やすさをこの割合にする
interface Shape extends Omit<BlockPiece, 'c'> {
  weight: number;
  rare: boolean;
}
/** 回転違いも含めたすべての形 */
export const BLOCK_SHAPES: Shape[] = [...BASE, ...RARE].flatMap(([id, weight], n) => {
  let m = id.split('/').map((r) => [...r].map(Number));
  const seen = new Map<string, number[][]>();
  for (let k = 0; k < 4; k++) {
    seen.set(JSON.stringify(m), m);
    m = m[0].map((_, x) => m.map((r) => r[x]).reverse());
  }
  return [...seen.values()].map((v) => ({
    id,
    at: v.flatMap((r, y) => r.flatMap((on, x): [number, number][] => (on ? [[x, y]] : []))),
    w: v[0].length,
    h: v.length,
    weight: weight / seen.size,
    rare: n >= BASE.length,
  }));
});

export const blockCells = (p: BlockPiece, x: number, y: number) => p.at.map(([a, b]) => (y + b) * N + x + a);
export const blockFits = (g: number[], p: BlockPiece, x: number, y: number) =>
  x >= 0 && y >= 0 && x + p.w <= N && y + p.h <= N && blockCells(p, x, y).every((i) => !g[i]);
/** 置ける場所すべて */
export const blockSpots = (g: number[], p: BlockPiece): [number, number][] =>
  CELLS.map((i): [number, number] => [i % N, (i / N) | 0]).filter(([x, y]) => blockFits(g, p, x, y));
export function blockStamp(g: number[], p: BlockPiece, x: number, y: number) {
  const next = [...g];
  for (const i of blockCells(p, x, y)) next[i] = p.c;
  return next;
}
const ROWS = range(N).map((r) => range(N).map((k) => r * N + k)),
  COLS = range(N).map((c) => range(N).map((k) => k * N + c));
/** そろっている列（縦・横） */
export const blockLines = (g: number[]) => [...ROWS, ...COLS].filter((l) => l.every((i) => g[i]));
export function blockWipe(g: number[], cells: Iterable<number>) {
  const next = [...g];
  for (const i of cells) next[i] = 0;
  return next;
}

/** 重みに合わせて1つ選ぶ */
function pickBy<T>(list: T[], weight: (v: T) => number): T {
  let r = Math.random() * list.reduce((s, v) => s + weight(v), 0);
  return list.find((v) => (r -= weight(v)) < 0) ?? list[list.length - 1];
}
/** 列 line の空きを pool の形で埋めていき、3つ以内にどれか1列がそろうまでの置き方を作る。できなければ null */
function fillLine(g: number[], line: number[], pool: Shape[], weight: (s: Shape) => number) {
  const ps: BlockPiece[] = [];
  let h = g;
  while (!blockLines(h).length) {
    if (ps.length === 3) return null;
    const gap = line.find((i) => !h[i])!,
      ways: { p: BlockPiece; x: number; y: number; w: number }[] = [];
    for (const s of pool) {
      const p = { ...s, c: 1 };
      for (const [a, b] of s.at) {
        const x = (gap % N) - a,
          y = ((gap / N) | 0) - b;
        if (!blockFits(h, p, x, y)) continue;
        // 列をたくさん埋める置き方ほど選びやすくする
        const n = blockCells(p, x, y).filter((i) => line.includes(i)).length;
        ways.push({ p, x, y, w: weight(s) * n * n });
      }
    }
    if (!ways.length) return null;
    const { p, x, y } = pickBy(ways, (v) => v.w);
    ps.push(p);
    h = blockStamp(h, p, x, y);
  }
  return { ps, rest: blockWipe(h, blockLines(h).flat()) };
}
/**
 * 次の3つ。うまく置けば必ず1列は消せて（コンボが続けられて）、3つとも置ける組み合わせにする。
 * どの列も3つでは埋まらない盤面（市松模様のように細かく空いているとき）だけは、ふつうに配る。
 * tiny：ルーレットの「小さいブロック」（3マスまで）
 */
export function blockDeal(g: number[], tiny = false): BlockPiece[] {
  const ease = g.filter(Boolean).length > CROWDED ? EASE : 1,
    weight = (s: Shape) => (s.rare ? s.weight * ease : s.weight),
    pool = tiny ? BLOCK_SHAPES.filter((s) => s.at.length <= 3) : BLOCK_SHAPES,
    lines = [...ROWS, ...COLS],
    dress = (ps: Omit<BlockPiece, 'c'>[]) =>
      shuffle(ps.map(({ id, at, w, h }): BlockPiece => ({ id, at, w, h, c: rnd(BLOCK_KINDS) + 1 })));
  for (let t = 0; t < 160; t++) {
    // あと少しでそろう列ほど選びやすくする
    const line = pickBy(lines, (l) => 1 / l.filter((i) => !g[i]).length),
      made = fillLine(g, line, pool, weight);
    if (!made) continue;
    const { ps } = made;
    let h = made.rest;
    while (ps.length < 3) {
      const fit = pool.filter((s) => blockSpots(h, { ...s, c: 1 }).length);
      if (!fit.length) break;
      const p = { ...pickBy(fit, weight), c: 1 };
      h = blockStamp(h, p, ...shuffle(blockSpots(h, p))[0]);
      h = blockWipe(h, blockLines(h).flat());
      ps.push(p);
    }
    // 同じ仲間の形は、なるべく並べない
    if (ps.length === 3 && (t > 80 || new Set(ps.map((p) => p.id)).size === 3)) return dress(ps);
  }
  // 空きの並びを、ちょうどの長さの棒で埋める（3本以内で埋まる列があれば必ずできる）
  const bars = pool.filter((s) => s.w === 1 || s.h === 1);
  for (const l of shuffle([...lines]))
    for (let t = 0; t < 20; t++) {
      const made = fillLine(g, l, bars, () => 1);
      if (made) return dress([...made.ps, ...range(3).map(() => pickBy(pool, weight))].slice(0, 3));
    }
  const fit = pool.filter((s) => blockSpots(g, { ...s, c: 1 }).length);
  return dress(range(3).map(() => pickBy(fit.length ? fit : pool, weight)));
}

// ── 一掃チャンス：盤面をちょうど空にできる3つのブロックを、盤面に合わせて切り出す ──
export interface BlockSweep {
  /** 先に金の粉にして消すマス（じゃまで空にできないとき。ふつうは空） */
  dust: number[];
  pieces: BlockPiece[];
  /** 答えの一例。pieces[k] を置く左上 */
  to: [number, number][];
}
const far = (a: number, b: number) => Math.max(Math.abs((a % N) - (b % N)), Math.abs(((a / N) | 0) - ((b / N) | 0)));
/** マスを3つに分ける。gap は同じブロックの中で離れてよい距離（1＝角でもくっついている） */
function split(miss: number[], gap: number): number[][] | null {
  const pool = shuffle([...miss]),
    part = pool.slice(0, 3).map((i) => [i]),
    rest = new Set(pool.slice(3));
  while (rest.size) {
    const [grow] = part
      .filter((a) => a.length < 10)
      .map((a) => ({ a, next: [...rest].filter((i) => a.some((q) => far(q, i) <= gap)) }))
      .filter(({ next }) => next.length)
      .sort((p, q) => p.a.length - q.a.length);
    if (!grow) return null;
    const i = grow.next[rnd(grow.next.length)];
    grow.a.push(i);
    rest.delete(i);
  }
  return part.every((a) => a.every((i) => a.every((j) => far(i, j) < 5))) ? part : null;
}
/** いくつのかたまりに分かれているか（角でつながっていれば1つ） */
function islands(a: number[]) {
  const rest = new Set(a);
  let n = 0;
  for (const i of a) {
    if (!rest.delete(i)) continue;
    n++;
    const next = [i];
    for (const q of next) for (const j of rest) if (far(q, j) === 1 && rest.delete(j)) next.push(j);
  }
  return n;
}
/** 盤面を空にできる3つの分け方。gap が 2 なら、いくつか探していちばんまとまったものにする */
function findSweep(g: number[], gap: 1 | 2): number[][] | null {
  // 残っているマスを全部おおう行と列の組ごとに、そこの空きマスを調べる
  const sets: number[][] = [];
  for (let rows = 0; rows < 1 << N; rows++) {
    const inRow = (i: number) => (rows >> ((i / N) | 0)) & 1,
      cols = new Set(CELLS.filter((i) => g[i] && !inRow(i)).map((i) => i % N)),
      miss = CELLS.filter((i) => !g[i] && (inRow(i) || cols.has(i % N)));
    if (miss.length >= 3 && miss.length <= 30) sets.push(miss);
  }
  sets.sort((a, b) => a.length - b.length);
  let best: number[][] | null = null,
    least = 99,
    found = 0;
  for (const miss of sets.slice(0, 40))
    for (let t = 0; t < 8; t++) {
      const part = split(miss, gap);
      if (!part) continue;
      if (gap === 1) return part;
      const n = part.reduce((s, a) => s + islands(a), 0);
      if (n < least) {
        least = n;
        best = part;
      }
      if (least === 3 || ++found >= 30) return best;
    }
  return best;
}
const cut = (part: number[][], dust: number[]): BlockSweep => {
  const to = part.map((a): [number, number] => [
    Math.min(...a.map((i) => i % N)),
    Math.min(...a.map((i) => (i / N) | 0)),
  ]);
  const pieces = part.map((a, k): BlockPiece => {
    const at = a.map((i): [number, number] => [(i % N) - to[k][0], ((i / N) | 0) - to[k][1]]);
    return {
      id: 'gold',
      at,
      w: Math.max(...at.map((q) => q[0])) + 1,
      h: Math.max(...at.map((q) => q[1])) + 1,
      c: BLOCK_GOLD,
    };
  });
  return { dust, pieces, to };
};
/**
 * 必ず作る。何も置いていない盤面では null。
 * つながった形だけで作れなければ、まわりにブロックが少ないマスから FEW 個まで粉にして探し直し、
 * それでもだめなら、離れたマスも1つのブロックにする
 */
export function blockSweep(g: number[]): BlockSweep | null {
  const FEW = 3;
  // 粉にする順
  const near = (h: number[], i: number) => CELLS.filter((j) => h[j] && far(i, j) === 1).length;
  const dust: number[] = [];
  const crumble = () => {
    const h = blockWipe(g, dust),
      left = shuffle(CELLS.filter((i) => h[i]));
    dust.push(left.reduce((a, b) => (near(h, b) < near(h, a) ? b : a)));
  };
  const count = g.filter(Boolean).length;
  while (dust.length <= FEW && dust.length < count) {
    const part = findSweep(blockWipe(g, dust), 1);
    if (part) return cut(part, dust);
    crumble();
  }
  dust.length = 0;
  while (dust.length < count) {
    const part = findSweep(blockWipe(g, dust), 2);
    if (part) return cut(part, dust);
    crumble();
  }
  return null;
}

// ── ルーレット。枠の大きさ＝当たる確率（％）。金賞は外すたびに広がる ──
export type BlockPrize = 'gold' | 'tidy' | 'twice' | 'small' | 'candy';
export const BLOCK_PRIZES: BlockPrize[] = ['gold', 'tidy', 'twice', 'small', 'candy'];
/** missed：前に金賞が出てから外した回数。BLOCK_PRIZES の順で、合計 100 */
export function blockOdds(missed: number): number[] {
  const gold = Math.min(100, 10 + missed * 15);
  return [gold, ...[25, 25, 30, 20].map((w) => (w * (100 - gold)) / 100)];
}
export function blockRoll(missed: number): number {
  let r = Math.random() * 100;
  return Math.max(
    0,
    blockOdds(missed).findIndex((w) => (r -= w) < 0),
  );
}
/** おそうじ：いちばん埋まっている2列（2列目は、1列目を消したあとで選ぶ）のマス。1列ずつ返す */
export function blockTidy(g: number[]): number[][] {
  const out: number[][] = [];
  for (let k = 0; k < 2; k++) {
    const full = (l: number[]) => l.filter((i) => g[i]).length;
    const line = [...ROWS, ...COLS].reduce((a, b) => (full(b) > full(a) ? b : a));
    out.push(line.filter((i) => g[i]));
    g = blockWipe(g, line);
  }
  return out;
}
