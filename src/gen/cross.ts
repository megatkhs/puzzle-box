import { range, rnd, shuffle } from './common.ts';
import { mineCounts, mineFlood, mineNeighbors } from './mine.ts';

// ── マインクロス（数独×マインスイーパー） ──
// 周囲8マスの爆弾数＋各行・各列の爆弾数をたよりに、爆弾を避けてすべて開ける
// 追加ルール：領域（ブロック／ジグソー、Lv.4のみ均等1個・以降は色ごとにバラバラ）、隣り合わせ禁止（上下左右で隣り合わない）
// どの盤面も最初から行・列の数字と安全な最初のマスが開いており、推測不要（論理だけで唯一解）を保証する

export type CrossRegionMode = 'off' | 'block' | 'jigsaw';
export type CrossTier = 1 | 2 | 3;

export interface CrossRules {
  region: CrossRegionMode;
  antiAdj: boolean;
}

export interface CrossLevel {
  lv: number;
  n: number;
  total: number;
  tier: CrossTier;
  rules: CrossRules;
  regionQuota: number;
}

export interface CrossPuzzle {
  n: number;
  total: number;
  mines: number[];
  counts: number[];
  rowCounts: number[];
  colCounts: number[];
  reg: number[]; // region === 'off' のときは空配列
  regionCounts: number[]; // region === 'off' のときは空配列（各領域の爆弾数）
  regionQuota: number; // 均等固定時の1領域あたり爆弾数（バラバラ時は 0）
  rules: CrossRules;
  openInit: number[];
  tier: CrossTier;
}

export interface CrossHintResult {
  i: number;
  kind: 'open' | 'flag';
  reason: string;
}

export const CROSS_MAX_LV = 20;
const NO_RULES: CrossRules = { region: 'off', antiAdj: false };
const CROSS_TABLE: [
  n: number,
  total: number,
  tier: CrossTier,
  region: CrossRegionMode,
  antiAdj: boolean,
  quota: number,
][] = [
  [5, 5, 1, 'off', false, 0], // Lv.1  行列のみ（初回は固定の練習盤面）
  [5, 6, 1, 'off', false, 0], // Lv.2  行列のみ
  [5, 7, 2, 'off', false, 0], // Lv.3  行列のみ＋集合差分
  [6, 6, 1, 'block', false, 1], // Lv.4  ＋ブロック領域（導入として各1個）
  [6, 8, 2, 'off', false, 0], // Lv.5  行列のみ
  [6, 8, 1, 'off', true, 0], // Lv.6  ＋隣り合わせ禁止
  [6, 12, 2, 'block', false, 0], // Lv.7  ＋ブロック領域（色ごとにバラバラ）
  [6, 10, 2, 'block', true, 0], // Lv.8  ＋ブロック領域＋隣り合わせ禁止
  [7, 10, 2, 'off', false, 0], // Lv.9  7×7 行列のみ
  [7, 10, 2, 'off', true, 0], // Lv.10 7×7 隣り合わせ禁止
  [7, 14, 2, 'jigsaw', false, 0], // Lv.11 7×7 ジグソー領域（色ごとにバラバラ）
  [7, 12, 2, 'jigsaw', false, 0], // Lv.12 7×7 ジグソー領域（バラバラ）
  [7, 14, 3, 'jigsaw', true, 0], // Lv.13 7×7 ジグソー領域（バラバラ）＋隣り合わせ禁止
  [8, 16, 2, 'block', false, 0], // Lv.14 8×8 ブロック領域（バラバラ）
  [8, 14, 2, 'off', true, 0], // Lv.15 8×8 隣り合わせ禁止
  [8, 16, 2, 'jigsaw', false, 0], // Lv.16 8×8 ジグソー領域（バラバラ）
  [8, 14, 3, 'block', true, 0], // Lv.17 8×8 ブロック領域（バラバラ）＋隣り合わせ禁止
  [9, 18, 2, 'block', false, 0], // Lv.18 9×9 ブロック領域（バラバラ）
  [9, 18, 3, 'block', true, 0], // Lv.19 9×9 ブロック領域（バラバラ）＋隣り合わせ禁止
  [9, 24, 3, 'block', false, 0], // Lv.20 9×9 ブロック領域（バラバラ）
];

/** Lv（1〜CROSS_MAX_LV）ごとの盤面設定 */
export function crossLevel(lv: number): CrossLevel {
  const k = Math.min(Math.max(Math.round(lv) || 1, 1), CROSS_MAX_LV);
  const [n, total, tier, region, antiAdj, regionQuota] = CROSS_TABLE[k - 1];
  return { lv: k, n, total, tier, rules: { region, antiAdj }, regionQuota };
}

/** フリープレイ用の設定から、破綻しない爆弾数・実効ルールを決める（色領域はバラバラ配分） */
export function crossFreeConfig(
  n: number,
  tier: CrossTier,
  rules: CrossRules,
): { n: number; total: number; tier: CrossTier; rules: CrossRules; regionQuota: number } {
  const size = Math.min(Math.max(Math.round(n) || 5, 5), 9);
  const effRules: CrossRules = {
    region: rules.region === 'block' && !crossBlockDims(size) ? 'jigsaw' : rules.region,
    antiAdj: rules.antiAdj,
  };
  const rate = tier === 1 ? 0.2 : tier === 2 ? 0.24 : 0.27;
  const maxByAdj = effRules.antiAdj ? Math.floor(size * size * 0.26) : Math.floor(size * size * 0.31);
  const raw = Math.round(size * size * rate);
  const total = Math.max(size + (effRules.region !== 'off' ? 1 : 0), Math.min(raw, maxByAdj));
  return { n: size, total, tier, rules: effRules, regionQuota: 0 };
}

/** そのサイズで矩形ブロック分け（数独風）できるか */
export function crossBlockDims(n: number): [bh: number, bw: number] | null {
  if (n === 6) return [2, 3];
  if (n === 8) return [2, 4];
  if (n === 9) return [3, 3];
  return null;
}

/** 上下左右の隣接マス */
export function crossOrtho(n: number, i: number): number[] {
  const r = (i / n) | 0,
    c = i % n,
    out: number[] = [];
  if (r > 0) out.push(i - n);
  if (r < n - 1) out.push(i + n);
  if (c > 0) out.push(i - 1);
  if (c < n - 1) out.push(i + 1);
  return out;
}

/** 爆弾配置から各行・各列の爆弾数を求める */
export function crossLineCounts(n: number, mines: number[]): { rowCounts: number[]; colCounts: number[] } {
  const rowCounts = new Array<number>(n).fill(0);
  const colCounts = new Array<number>(n).fill(0);
  for (const m of mines) {
    rowCounts[(m / n) | 0]++;
    colCounts[m % n]++;
  }
  return { rowCounts, colCounts };
}

/** 矩形ブロック分けの領域配列（reg[i] = 領域ID） */
function makeBlockRegions(n: number): number[] {
  const dims = crossBlockDims(n);
  if (!dims) return makeJigsawRegions(n);
  const [bh, bw] = dims;
  const colsPerRow = n / bw;
  const reg = new Array<number>(n * n);
  for (let r = 0; r < n; r++)
    for (let c = 0; c < n; c++) reg[r * n + c] = Math.floor(r / bh) * colsPerRow + Math.floor(c / bw);
  return reg;
}

/** 領域 g が skip を除いて連結か */
function regConnected(n: number, reg: number[], g: number, skip = -1): boolean {
  let start = -1,
    total = 0;
  for (let i = 0; i < reg.length; i++) {
    if (reg[i] === g && i !== skip) {
      if (start === -1) start = i;
      total++;
    }
  }
  if (total <= 1) return true;
  const seen = new Uint8Array(reg.length);
  seen[start] = 1;
  const st = [start];
  let cnt = 1;
  while (st.length) {
    const cur = st.pop()!;
    for (const j of crossOrtho(n, cur)) {
      if (j !== skip && reg[j] === g && !seen[j]) {
        seen[j] = 1;
        cnt++;
        st.push(j);
      }
    }
  }
  return cnt === total;
}

/** 領域 g が1つの行や1つの列に完全一致していないか（行・列制約と重複しすぎないよう） */
function notLineShaped(n: number, reg: number[]): boolean {
  for (let g = 0; g < n; g++) {
    let r0 = -1,
      c0 = -1,
      sameR = true,
      sameC = true;
    for (let i = 0; i < reg.length; i++) {
      if (reg[i] !== g) continue;
      const r = (i / n) | 0,
        c = i % n;
      if (r0 === -1) {
        r0 = r;
        c0 = c;
      } else {
        if (r !== r0) sameR = false;
        if (c !== c0) sameC = false;
      }
    }
    if (sameR || sameC) return false;
  }
  return true;
}

/** ランダムな連結ジグソー領域（n個、各領域ちょうど n マス）を生成する */
function makeJigsawRegions(n: number): number[] {
  const N = n * n;
  for (let attempt = 0; attempt < 40; attempt++) {
    const reg = new Array<number>(N).fill(-1);
    const sizes = new Array<number>(n).fill(0);
    // 1. ランダムにシードを n 個置く
    const seeds = shuffle(range(N)).slice(0, n);
    const queues: number[][] = seeds.map((s, g) => {
      reg[s] = g;
      sizes[g] = 1;
      return [s];
    });
    let filled = n;
    while (filled < N) {
      let progressed = false;
      for (const g of shuffle(range(n))) {
        const q = queues[g];
        if (!q.length) continue;
        // 境界マスからランダムに1つ未割当近傍を取る
        const pickIdx = rnd(q.length);
        const cur = q[pickIdx];
        const free = crossOrtho(n, cur).filter((j) => reg[j] === -1);
        if (!free.length) {
          q.splice(pickIdx, 1);
          continue;
        }
        const next = free[rnd(free.length)];
        reg[next] = g;
        sizes[g]++;
        filled++;
        q.push(next);
        progressed = true;
      }
      if (!progressed) {
        // 念のため空いたマスを隣接領域に入れる
        for (let i = 0; i < N; i++) {
          if (reg[i] !== -1) continue;
          const adj = crossOrtho(n, i).filter((j) => reg[j] !== -1);
          if (adj.length) {
            const g = reg[adj[rnd(adj.length)]];
            reg[i] = g;
            sizes[g]++;
            filled++;
            queues[g].push(i);
          }
        }
      }
    }

    // 2. サイズが n になるよう、多い領域から少ない領域へ境界マスを玉突き移動
    let balOk = true;
    for (let step = 0; step < N * 4; step++) {
      const overG = sizes.findIndex((s) => s > n);
      if (overG === -1) break;
      // 領域グラフ上で overG からサイズ < n の領域への最短経路を探す
      const prev = new Array<number>(n).fill(-1);
      const seen = new Array<boolean>(n).fill(false);
      seen[overG] = true;
      const q = [overG];
      let targetG = -1;
      while (q.length && targetG === -1) {
        const g = q.shift()!;
        for (let i = 0; i < N; i++) {
          if (reg[i] !== g) continue;
          for (const j of crossOrtho(n, i)) {
            const ng = reg[j];
            if (ng === g || seen[ng]) continue;
            seen[ng] = true;
            prev[ng] = g;
            if (sizes[ng] < n) {
              targetG = ng;
              break;
            }
            q.push(ng);
          }
          if (targetG !== -1) break;
        }
      }
      if (targetG === -1) {
        balOk = false;
        break;
      }
      // 経路を復元し、逆順に1マスずつ渡す（分断されない境界マスを選ぶ）
      const path: number[] = [];
      for (let g = targetG; g !== -1; g = prev[g]) path.push(g);
      path.reverse();
      let movedAny = true;
      for (let p = path.length - 2; p >= 0; p--) {
        const fromG = path[p],
          toG = path[p + 1];
        const cands: number[] = [];
        for (let i = 0; i < N; i++) {
          if (reg[i] !== fromG) continue;
          if (crossOrtho(n, i).some((j) => reg[j] === toG)) cands.push(i);
        }
        let moved = false;
        for (const c of shuffle(cands)) {
          if (regConnected(n, reg, fromG, c)) {
            reg[c] = toG;
            sizes[fromG]--;
            sizes[toG]++;
            moved = true;
            break;
          }
        }
        if (!moved) {
          movedAny = false;
          break;
        }
      }
      if (!movedAny) {
        balOk = false;
        break;
      }
    }
    if (!balOk || !sizes.every((s) => s === n)) continue;

    // 3. 境界スワップで自然なジグソー形にほぐす
    const swaps = n * 10;
    for (let s = 0; s < swaps; s++) {
      const i = rnd(N);
      const gi = reg[i];
      const nbrs = crossOrtho(n, i).filter((j) => reg[j] !== gi);
      if (!nbrs.length) continue;
      const gj = reg[nbrs[rnd(nbrs.length)]];
      const borderJ = range(N).filter((k) => reg[k] === gj && crossOrtho(n, k).some((m) => reg[m] === gi));
      if (!borderJ.length) continue;
      const j = borderJ[rnd(borderJ.length)];
      reg[i] = gj;
      reg[j] = gi;
      if (!regConnected(n, reg, gi) || !regConnected(n, reg, gj)) {
        reg[i] = gi;
        reg[j] = gj;
      }
    }

    if (notLineShaped(n, reg)) return reg;
  }
  // フォールバック：矩形ブロックが取れるならそちらを返す
  const dims = crossBlockDims(n);
  if (dims) return makeBlockRegions(n);
  return range(N).map((i) => Math.floor(i / n));
}

/** 領域配列を作成する（region === 'off' は空配列） */
export function crossMakeRegions(n: number, mode: CrossRegionMode): number[] {
  if (mode === 'off') return [];
  if (mode === 'block') return makeBlockRegions(n);
  return makeJigsawRegions(n);
}

/** 爆弾配置から各領域の爆弾数を求める（reg が空なら空配列） */
export function crossRegionCounts(n: number, mines: number[], reg: number[]): number[] {
  if (reg.length !== n * n) return [];
  const cnt = new Array<number>(n).fill(0);
  for (const m of mines) cnt[reg[m]]++;
  return cnt;
}

/** 爆弾配置が追加ルール（antiAdj / 均等時の regionQuota）を満たすかチェック */
export function crossValidMines(
  n: number,
  mines: number[],
  rules: CrossRules,
  reg: number[],
  regionQuota: number,
): boolean {
  const isMine = new Uint8Array(n * n);
  for (const m of mines) isMine[m] = 1;
  if (rules.antiAdj) {
    for (const m of mines) {
      for (const j of crossOrtho(n, m)) if (isMine[j]) return false;
    }
  }
  if (rules.region !== 'off' && reg.length === n * n && regionQuota > 0) {
    const cnt = crossRegionCounts(n, mines, reg);
    for (const v of cnt) if (v !== regionQuota) return false;
  }
  return true;
}

/** 追加ルールを満たす爆弾配置をランダム生成する */
function sampleMines(n: number, total: number, rules: CrossRules, reg: number[], regionQuota: number): number[] | null {
  const N = n * n;
  const isMine = new Uint8Array(N);
  const rowC = new Uint8Array(n);
  const colC = new Uint8Array(n);
  const canPlace = (i: number): boolean => {
    if (isMine[i]) return false;
    const r = (i / n) | 0,
      c = i % n;
    // 1行・1列すべて爆弾は避けて見やすくする
    if (rowC[r] >= n - 1 || colC[c] >= n - 1) return false;
    if (rules.antiAdj) {
      for (const j of crossOrtho(n, i)) if (isMine[j]) return false;
    }
    return true;
  };

  // 均等固定（regionQuota > 0）の場合のみ各領域にちょうど regionQuota 個を配置
  if (rules.region !== 'off' && regionQuota > 0) {
    const groups: number[][] = Array.from({ length: n }, () => []);
    for (let i = 0; i < N; i++) groups[reg[i]].push(i);
    const chosen: number[] = [];
    const order = shuffle(range(n));
    let nodes = 0;
    const pickFromGroup = (gi: number, startIdx: number, left: number): boolean => {
      if (++nodes > 6000) return false;
      if (left === 0) {
        if (gi + 1 === n) return true;
        return pickFromGroup(gi + 1, 0, regionQuota);
      }
      const cells = groups[order[gi]];
      if (cells.length - startIdx < left) return false;
      for (let k = startIdx; k <= cells.length - left; k++) {
        const cell = cells[k];
        if (!canPlace(cell)) continue;
        isMine[cell] = 1;
        rowC[(cell / n) | 0]++;
        colC[cell % n]++;
        chosen.push(cell);
        if (pickFromGroup(gi, k + 1, left - 1)) return true;
        chosen.pop();
        rowC[(cell / n) | 0]--;
        colC[cell % n]--;
        isMine[cell] = 0;
      }
      return false;
    };
    for (const g of groups) shuffle(g);
    if (!pickFromGroup(0, 0, regionQuota)) return null;
    return chosen.sort((a, b) => a - b);
  }

  // region === 'off' またはバラバラ配分（regionQuota === 0）
  const wantVar = rules.region !== 'off' && regionQuota === 0 && reg.length === N;
  const maxPerReg = n >= 8 || total > n * 2 ? 4 : 3;
  for (let tries = 0; tries < 120; tries++) {
    isMine.fill(0);
    rowC.fill(0);
    colC.fill(0);
    const chosen: number[] = [];
    for (const cell of shuffle(range(N))) {
      if (!canPlace(cell)) continue;
      isMine[cell] = 1;
      rowC[(cell / n) | 0]++;
      colC[cell % n]++;
      chosen.push(cell);
      if (chosen.length === total) break;
    }
    if (chosen.length !== total) continue;
    if (wantVar) {
      const cnt = crossRegionCounts(n, chosen, reg);
      const zeros = cnt.filter((v) => v === 0).length;
      // 偏りすぎ（maxPerReg 超え・0個が2色以上）や、たまたま全色同じになったものを弾く
      if (cnt.some((v) => v > maxPerReg) || zeros > 1 || new Set(cnt).size < 2) continue;
    }
    return chosen.sort((a, b) => a - b);
  }
  return null;
}

// ── 推論エンジン ──
interface Constraint {
  cells: number[];
  rem: number;
  label: string;
}

interface Deduction {
  safe: Map<number, string>;
  bomb: Map<number, string>;
}

/** 既知状態から論理的に確定できる安全マス・爆弾マスを求める */
function crossDeduce(
  n: number,
  counts: number[],
  rowCounts: number[],
  colCounts: number[],
  reg: number[],
  regionCounts: number[],
  rules: CrossRules,
  open: Set<number>,
  flagged: Set<number>,
  total: number,
  maxTier: CrossTier,
): Deduction {
  const N = n * n;
  const safe = new Map<number, string>();
  const bomb = new Map<number, string>();
  const addSafe = (i: number, reason: string) => {
    if (!open.has(i) && !flagged.has(i) && !safe.has(i)) safe.set(i, reason);
  };
  const addBomb = (i: number, reason: string) => {
    if (!open.has(i) && !flagged.has(i) && !bomb.has(i)) bomb.set(i, reason);
  };

  // Tier 1: 追加ルール（確定爆弾から即座にわかる安全マス）
  if (rules.antiAdj) {
    for (const f of flagged) {
      for (const j of crossOrtho(n, f)) addSafe(j, '隣り合わせ禁止');
    }
  }

  // 制約リスト構築（数字・行・列・領域）
  const cons: Constraint[] = [];
  const seenKey = new Set<string>();
  const pushCon = (cells: number[], rem: number, label: string) => {
    if (!cells.length) return;
    if (rem === 0) {
      for (const c of cells) addSafe(c, `${label}の残りが0`);
      return;
    }
    if (rem === cells.length) {
      for (const c of cells) addBomb(c, `${label}の空きと爆弾数が同じ`);
      return;
    }
    const key = `${cells.join(',')}|${rem}`;
    if (!seenKey.has(key)) {
      seenKey.add(key);
      cons.push({ cells, rem, label });
    }
  };

  for (const i of open) {
    const cnt = counts[i];
    if (cnt <= 0) continue;
    const unk: number[] = [];
    let fl = 0;
    for (const j of mineNeighbors(n, n, i)) {
      if (flagged.has(j)) fl++;
      else if (!open.has(j)) unk.push(j);
    }
    pushCon(unk, cnt - fl, `「${cnt}」`);
  }
  for (let r = 0; r < n; r++) {
    const unk: number[] = [];
    let fl = 0;
    for (let c = 0; c < n; c++) {
      const i = r * n + c;
      if (flagged.has(i)) fl++;
      else if (!open.has(i)) unk.push(i);
    }
    pushCon(unk, rowCounts[r] - fl, `${r + 1}行目`);
  }
  for (let c = 0; c < n; c++) {
    const unk: number[] = [];
    let fl = 0;
    for (let r = 0; r < n; r++) {
      const i = r * n + c;
      if (flagged.has(i)) fl++;
      else if (!open.has(i)) unk.push(i);
    }
    pushCon(unk, colCounts[c] - fl, `${c + 1}列目`);
  }
  if (rules.region !== 'off' && reg.length === N && regionCounts.length === n) {
    for (let g = 0; g < n; g++) {
      const unk: number[] = [];
      let fl = 0;
      for (let i = 0; i < N; i++) {
        if (reg[i] !== g) continue;
        if (flagged.has(i)) fl++;
        else if (!open.has(i)) unk.push(i);
      }
      pushCon(unk, regionCounts[g] - fl, '色領域');
    }
  }

  // 全体の残り爆弾数（単純判定は tier 1 でも直感的に分かりやすい）
  const allUnk: number[] = [];
  for (let i = 0; i < N; i++) if (!open.has(i) && !flagged.has(i)) allUnk.push(i);
  const remTotal = total - flagged.size;
  if (allUnk.length) {
    if (remTotal === 0) for (const i of allUnk) addSafe(i, '残りの爆弾が0');
    else if (remTotal === allUnk.length) for (const i of allUnk) addBomb(i, '空きと残りの爆弾数が同じ');
  }

  if (safe.size || bomb.size || maxTier < 2) return { safe, bomb };

  // Tier 2: antiAdj による直線・ペア推論（辺で隣り合う3マスに爆弾2個 → 両端が爆弾・真ん中が安全）
  if (rules.antiAdj) {
    const isOrtho = (a: number, b: number) => {
      const ar = (a / n) | 0,
        ac = a % n,
        br = (b / n) | 0,
        bc = b % n;
      return Math.abs(ar - br) + Math.abs(ac - bc) === 1;
    };
    for (const con of cons) {
      if (con.cells.length === 3 && con.rem === 2) {
        const [a, b, c] = con.cells;
        if (isOrtho(a, b) && isOrtho(b, c)) {
          addSafe(b, `隣り合わせ禁止＋${con.label}`);
          addBomb(a, `隣り合わせ禁止＋${con.label}`);
          addBomb(c, `隣り合わせ禁止＋${con.label}`);
        } else if (isOrtho(a, b) && isOrtho(a, c)) {
          addSafe(a, `隣り合わせ禁止＋${con.label}`);
          addBomb(b, `隣り合わせ禁止＋${con.label}`);
          addBomb(c, `隣り合わせ禁止＋${con.label}`);
        } else if (isOrtho(c, a) && isOrtho(c, b)) {
          addSafe(c, `隣り合わせ禁止＋${con.label}`);
          addBomb(a, `隣り合わせ禁止＋${con.label}`);
          addBomb(b, `隣り合わせ禁止＋${con.label}`);
        }
      }
      // すべて互いに隣接する 2マス以上に rem >= 2 はあり得ないが、
      // 同じ直線上で隣り合う 2マスが 1組あるときに最大容量を見積もる（n個中 k個がペアなら残り確認）
      if (con.cells.length === 4 && con.rem === 3) {
        // 4マスの内、隣り合う1本鎖なら最大2個しか置けないので、実際はあり得ない（生成時弾かれる）
        // L字・T字のときだけ中心が置けないケースあり
        for (const x of con.cells) {
          const adjCnt = con.cells.filter((y) => y !== x && isOrtho(x, y)).length;
          if (adjCnt >= 2) addSafe(x, `隣り合わせ禁止＋${con.label}`);
        }
      }
    }
  }
  if (safe.size || bomb.size) return { safe, bomb };

  // Tier 2: 2つの制約の差分・包含推論
  for (let a = 0; a < cons.length; a++) {
    const A = cons[a],
      setA = new Set(A.cells);
    for (let b = a + 1; b < cons.length; b++) {
      const B = cons[b],
        setB = new Set(B.cells);
      let shared = 0;
      for (const c of A.cells) if (setB.has(c)) shared++;
      if (!shared) continue;
      const onlyA = A.cells.filter((c) => !setB.has(c));
      const onlyB = B.cells.filter((c) => !setA.has(c));
      if (B.rem - A.rem === onlyB.length) {
        const why = `${A.label}と${B.label}の差`;
        for (const c of onlyB) addBomb(c, why);
        for (const c of onlyA) addSafe(c, why);
      } else if (A.rem - B.rem === onlyA.length) {
        const why = `${A.label}と${B.label}の差`;
        for (const c of onlyA) addBomb(c, why);
        for (const c of onlyB) addSafe(c, why);
      }
    }
  }
  if (safe.size || bomb.size || maxTier < 3) return { safe, bomb };

  // Tier 3: 未確定マス全体に対する制約付きバックトラッキング
  // 全解で値が固定されるマスを確定として返す（同時に、探索完了したのに解が1通りなら全マス決定！）
  if (!allUnk.length || allUnk.length > 36) return { safe, bomb };

  const localIdx = new Map<number, number>();
  allUnk.forEach((c, idx) => localIdx.set(c, idx));
  const localCons = cons.map((con) => ({ rem: con.rem, idx: con.cells.map((c) => localIdx.get(c)!) }));
  const varCons: number[][] = allUnk.map(() => []);
  localCons.forEach((lc, lci) => {
    for (const v of lc.idx) varCons[v].push(lci);
  });

  // 状態配列（固定済みは 0/1、未確定は -1）
  const board = new Int8Array(N).fill(-1);
  for (const o of open) board[o] = 0;
  for (const f of flagged) board[f] = 1;

  // 制約の多い順に並べる
  const order = range(allUnk.length).sort((a, b) => varCons[b].length - varCons[a].length);
  const conBomb = new Int16Array(localCons.length);
  const conUnk = new Int16Array(localCons.length);
  localCons.forEach((lc, lci) => {
    conUnk[lci] = lc.idx.length;
  });

  // 各マスについて 0 の解 / 1 の解が見つかったか
  const seen0 = new Uint8Array(allUnk.length);
  const seen1 = new Uint8Array(allUnk.length);
  const MAX_NODES = 35000;
  let nodes = 0,
    sols = 0,
    aborted = false;

  const fitsRules = (cell: number, val: number): boolean => {
    if (val !== 1) return true;
    if (rules.antiAdj) {
      for (const j of crossOrtho(n, cell)) if (board[j] === 1) return false;
    }
    return true;
  };

  // 単一変数の強制推論チェックは遅くなるので、まず全解探索（または各変数の 0/1 反証で判定）
  const bt = (pos: number, bombs: number) => {
    if (aborted) return;
    if (++nodes > MAX_NODES) {
      aborted = true;
      return;
    }
    const leftVars = order.length - pos;
    if (bombs > remTotal || bombs + leftVars < remTotal) return;
    if (pos === order.length) {
      sols++;
      for (let k = 0; k < allUnk.length; k++) {
        if (board[allUnk[k]] === 0) seen0[k] = 1;
        else seen1[k] = 1;
      }
      return;
    }
    const v = order[pos];
    const cell = allUnk[v];
    for (const val of [0, 1]) {
      if (!fitsRules(cell, val)) continue;
      let ok = true;
      for (const lci of varCons[v]) {
        const nb = conBomb[lci] + val;
        const nu = conUnk[lci] - 1;
        const rem = localCons[lci].rem;
        if (nb > rem || nb + nu < rem) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
      board[cell] = val;
      for (const lci of varCons[v]) {
        conBomb[lci] += val;
        conUnk[lci]--;
      }
      bt(pos + 1, bombs + val);
      for (const lci of varCons[v]) {
        conBomb[lci] -= val;
        conUnk[lci]++;
      }
      board[cell] = -1;
      if (aborted) return;
    }
  };
  bt(0, 0);

  if (!aborted && sols > 0) {
    for (let k = 0; k < allUnk.length; k++) {
      if (seen0[k] && !seen1[k]) addSafe(allUnk[k], '組み合わせの絞り込み');
      else if (seen1[k] && !seen0[k]) addBomb(allUnk[k], '組み合わせの絞り込み');
    }
  }
  return { safe, bomb };
}

/** 盤面が初期開示 openInit から maxTier 以下の論理だけで解けるか */
export function crossSolvable(
  n: number,
  mines: number[],
  rowCounts: number[],
  colCounts: number[],
  reg: number[],
  regionCounts: number[],
  rules: CrossRules,
  openInit: number[],
  maxTier: CrossTier = 3,
): boolean {
  const N = n * n,
    total = mines.length;
  const counts = mineCounts(n, n, mines);
  const open = new Set<number>();
  const flagged = new Set<number>();
  for (const s of openInit) {
    if (counts[s] === -1) return false;
    for (const j of mineFlood(n, n, counts, s)) open.add(j);
  }
  const safeTarget = N - total;

  while (open.size < safeTarget) {
    const { safe, bomb } = crossDeduce(
      n,
      counts,
      rowCounts,
      colCounts,
      reg,
      regionCounts,
      rules,
      open,
      flagged,
      total,
      maxTier,
    );
    if (!safe.size && !bomb.size) return false;
    for (const b of bomb.keys()) flagged.add(b);
    for (const s of safe.keys()) {
      if (open.has(s)) continue;
      for (const j of mineFlood(n, n, counts, s, flagged)) open.add(j);
    }
  }
  return true;
}

/** ヒント用の1手を返す（分かりやすい推論 tier1→2→3 を優先、説明文付き） */
export function crossHint(
  n: number,
  mines: number[],
  rowCounts: number[],
  colCounts: number[],
  reg: number[],
  regionCounts: number[],
  rules: CrossRules,
  st: number[],
  total: number,
): CrossHintResult | null {
  const N = n * n;
  const counts = mineCounts(n, n, mines);
  const mineSet = new Set(mines);
  const open = new Set<number>();
  const flagged = new Set<number>();
  for (let i = 0; i < N; i++) {
    if (st[i] === 1) open.add(i);
    else if (st[i] === 3) flagged.add(i); // 誤旗を信用しないよう確定爆弾(3)のみ信頼
  }
  // 手動で正しく立てられた確定爆弾旗(st=2)は、論理的に導出できたら内部 flagged に取り込んで推論を続ける
  for (;;) {
    let progressed = false;
    for (const tier of [1, 2, 3] as const) {
      const { safe, bomb } = crossDeduce(
        n,
        counts,
        rowCounts,
        colCounts,
        reg,
        regionCounts,
        rules,
        open,
        flagged,
        total,
        tier,
      );
      for (const [i, reason] of safe) {
        if (st[i] === 0) return { i, kind: 'open', reason };
      }
      for (const [i, reason] of bomb) {
        if (st[i] === 0) return { i, kind: 'flag', reason };
      }
      for (const [i, reason] of safe) {
        if (st[i] === 2 && !mineSet.has(i)) return { i, kind: 'open', reason };
      }
      for (const i of bomb.keys()) {
        if (st[i] === 2 && mineSet.has(i) && !flagged.has(i)) {
          flagged.add(i);
          progressed = true;
        }
      }
      if (progressed) break;
    }
    if (!progressed) break;
  }
  // フォールバック（誤旗で状態が矛盾している場合など）
  const cand = range(N).filter((i) => st[i] === 0 && !mineSet.has(i));
  if (cand.length) return { i: cand[rnd(cand.length)], kind: 'open', reason: '安全なマス' };
  const bombCand = range(N).filter((i) => st[i] === 0 && mineSet.has(i));
  return bombCand.length ? { i: bombCand[rnd(bombCand.length)], kind: 'flag', reason: '爆弾のマス' } : null;
}

/** 初期開示マスから flood された集合が大きすぎず小さすぎずちょうどよいか */
function pickInitialOpens(n: number, counts: number[], mines: number[]): number[][] {
  const N = n * n;
  const safeTotal = N - mines.length;
  const zeros = shuffle(range(N).filter((i) => counts[i] === 0));
  const cands: number[][] = [];
  const maxOpen = Math.floor(safeTotal * 0.55);
  const seenKey = new Set<string>();
  for (const z of zeros) {
    const flood = mineFlood(n, n, counts, z).sort((a, b) => a - b);
    if (flood.length > maxOpen) continue;
    const k = flood.join(',');
    if (seenKey.has(k)) continue;
    seenKey.add(k);
    cands.push([z]);
    if (cands.length >= 6) break;
  }
  // 数字マス単体で始める候補（0がない高密度盤面や、0が広すぎる盤面用）
  const nums = shuffle(range(N).filter((i) => counts[i] > 0));
  for (let i = 0; i < Math.min(4, nums.length); i++) cands.push([nums[i]]);
  return cands;
}

/** 指定条件のパズルを生成する（推測不要・論理唯一解） */
export function crossGenerate(
  n: number,
  total: number,
  tier: CrossTier = 2,
  rules: CrossRules = NO_RULES,
  regionQuota = 0,
): CrossPuzzle {
  const N = n * n;
  const effRules: CrossRules = {
    ...rules,
    region: rules.region === 'block' && !crossBlockDims(n) ? 'jigsaw' : rules.region,
  };
  const effQuota = effRules.region !== 'off' && regionQuota > 0 ? regionQuota : 0;
  const effTotal = effQuota > 0 ? effQuota * n : total;

  // 高速パス：与えられた条件＋最大試行回数で論理可解な盤面を探す
  for (let attempt = 0; attempt < 240; attempt++) {
    const reg = crossMakeRegions(n, effRules.region);
    const mines = sampleMines(n, effTotal, effRules, reg, effQuota);
    if (!mines) continue;
    const counts = mineCounts(n, n, mines);
    const { rowCounts, colCounts } = crossLineCounts(n, mines);
    const regionCounts = effRules.region !== 'off' ? crossRegionCounts(n, mines, reg) : [];
    const safePool = shuffle(range(N).filter((i) => counts[i] >= 0));

    // 1. まず1箇所（＋連鎖）で解けるものを探す
    for (const init of pickInitialOpens(n, counts, mines)) {
      if (crossSolvable(n, mines, rowCounts, colCounts, reg, regionCounts, effRules, init, tier)) {
        return {
          n,
          total: effTotal,
          mines,
          counts,
          rowCounts,
          colCounts,
          reg,
          regionCounts,
          regionQuota: effQuota,
          rules: effRules,
          openInit: init,
          tier,
        };
      }
    }

    // 2. 難しい密度・ルールでは2〜4箇所を初期ヒントとして開けて論理可解にする
    const startInit: number[] = [];
    const zeros = safePool.filter((i) => counts[i] === 0);
    if (zeros.length) {
      const f = mineFlood(n, n, counts, zeros[0]);
      if (f.length <= Math.floor((N - effTotal) * 0.45)) startInit.push(zeros[0]);
    }
    const maxSeeds = n >= 8 ? 5 : 4;
    const init = [...startInit];
    const used = new Set<number>();
    for (const s of init) for (const j of mineFlood(n, n, counts, s)) used.add(j);
    for (const cand of safePool) {
      if (init.length >= maxSeeds) break;
      if (used.has(cand)) continue;
      if (counts[cand] === 0) continue;
      init.push(cand);
      used.add(cand);
      if (crossSolvable(n, mines, rowCounts, colCounts, reg, regionCounts, effRules, init, tier)) {
        return {
          n,
          total: effTotal,
          mines,
          counts,
          rowCounts,
          colCounts,
          reg,
          regionCounts,
          regionQuota: effQuota,
          rules: effRules,
          openInit: init,
          tier,
        };
      }
    }
  }

  // 最後のフォールバック：tier 3 を許可し、確実に解ける初期開示を貪欲に追加する
  for (let attempt = 0; attempt < 60; attempt++) {
    const reg = crossMakeRegions(n, effRules.region);
    const mines = sampleMines(n, effTotal, effRules, reg, effQuota);
    if (!mines) continue;
    const counts = mineCounts(n, n, mines);
    const { rowCounts, colCounts } = crossLineCounts(n, mines);
    const regionCounts = effRules.region !== 'off' ? crossRegionCounts(n, mines, reg) : [];
    const open = new Set<number>();
    const flagged = new Set<number>();
    const init: number[] = [];
    const safePool = shuffle(range(N).filter((i) => counts[i] >= 0));
    const safeTarget = N - effTotal;

    const advance = () => {
      while (open.size < safeTarget) {
        const { safe, bomb } = crossDeduce(
          n,
          counts,
          rowCounts,
          colCounts,
          reg,
          regionCounts,
          effRules,
          open,
          flagged,
          effTotal,
          3,
        );
        if (!safe.size && !bomb.size) break;
        for (const b of bomb.keys()) flagged.add(b);
        for (const s of safe.keys()) {
          if (open.has(s)) continue;
          for (const j of mineFlood(n, n, counts, s, flagged)) open.add(j);
        }
      }
    };

    for (const c of safePool) {
      if (open.size >= safeTarget) break;
      if (open.has(c)) continue;
      init.push(c);
      for (const j of mineFlood(n, n, counts, c, flagged)) open.add(j);
      advance();
    }
    if (crossSolvable(n, mines, rowCounts, colCounts, reg, regionCounts, effRules, init, 3)) {
      return {
        n,
        total: effTotal,
        mines,
        counts,
        rowCounts,
        colCounts,
        reg,
        regionCounts,
        regionQuota: effQuota,
        rules: effRules,
        openInit: init,
        tier: 3,
      };
    }
  }

  throw new Error(`マインクロスの盤面を生成できませんでした (n=${n}, total=${effTotal})`);
}
