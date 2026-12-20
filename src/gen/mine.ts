import { range, rnd, shuffle } from './common.ts';

// ── マインスイーパー：周囲8マスの数字をたよりに、爆弾を避けて全部開ける ──
// 初手はタップ位置とその周囲8マス（3×3）を安全（0）にし、論理だけ（推測不要 / No-Guess）で解ける盤面を生成する
export interface MineLevel {
  lv: number;
  cols: number;
  rows: number;
  total: number;
  tier: 1 | 2 | 3;
}
export const MINE_MAX_LV = 20;
const MINE_TABLE: [cols: number, rows: number, total: number, tier: 1 | 2 | 3][] = [
  [5, 6, 4, 1], // Lv.1  (30マス, 13.3%) 単純推論のみ（はじめての人は練習の 5×5 になる）
  [5, 6, 5, 1], // Lv.2  (30マス, 16.7%)
  [6, 6, 5, 1], // Lv.3  (36マス, 13.9%)
  [6, 7, 6, 1], // Lv.4  (42マス, 14.3%)
  [6, 8, 7, 1], // Lv.5  (48マス, 14.6%)
  [6, 8, 8, 1], // Lv.6  (48マス, 16.7%)
  [7, 9, 9, 2], // Lv.7  (63マス, 14.3%) ＋集合差分推論（1-2-1 等）
  [7, 9, 10, 2], // Lv.8  (63マス, 15.9%)
  [7, 10, 11, 2], // Lv.9  (70マス, 15.7%)
  [8, 10, 13, 2], // Lv.10 (80マス, 16.3%)
  [8, 11, 15, 2], // Lv.11 (88マス, 17.0%)
  [8, 12, 16, 2], // Lv.12 (96マス, 16.7%)
  [9, 12, 18, 3], // Lv.13 (108マス, 16.7%) ＋残爆弾数・局所バックトラッキング
  [9, 12, 20, 3], // Lv.14 (108マス, 18.5%)
  [9, 13, 22, 3], // Lv.15 (117マス, 18.8%)
  [9, 14, 24, 3], // Lv.16 (126マス, 19.0%)
  [10, 14, 26, 3], // Lv.17 (140マス, 18.6%)
  [10, 14, 28, 3], // Lv.18 (140マス, 20.0%)
  [10, 15, 31, 3], // Lv.19 (150マス, 20.7%)
  [10, 15, 34, 3], // Lv.20 (150マス, 22.7%)
];
/** Lv（1〜MINE_MAX_LV）ごとの盤面サイズ・爆弾数・必要な推論レベル */
export function mineLevel(lv: number): MineLevel {
  const n = Math.min(Math.max(Math.round(lv) || 1, 1), MINE_MAX_LV);
  const [cols, rows, total, tier] = MINE_TABLE[n - 1];
  return { lv: n, cols, rows, total, tier };
}

/** マス i の周囲8マス */
export function mineNeighbors(cols: number, rows: number, i: number): number[] {
  const r = (i / cols) | 0,
    c = i % cols,
    out: number[] = [];
  for (let dr = -1; dr <= 1; dr++)
    for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue;
      const nr = r + dr,
        nc = c + dc;
      if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) out.push(nr * cols + nc);
    }
  return out;
}

/** 各マスの周囲爆弾数（爆弾のマス自体は -1） */
export function mineCounts(cols: number, rows: number, mines: number[]): number[] {
  const counts = new Array<number>(cols * rows).fill(0);
  const mineSet = new Set(mines);
  for (const m of mines) {
    counts[m] = -1;
    for (const j of mineNeighbors(cols, rows, m)) if (!mineSet.has(j)) counts[j]++;
  }
  return counts;
}

/** start から開くマスの一覧（0 のマスは周囲へ連鎖）。blocked（旗・開済など）には入らない */
export function mineFlood(
  cols: number,
  rows: number,
  counts: number[],
  start: number,
  blocked?: Set<number>,
): number[] {
  if (blocked?.has(start)) return [];
  const out: number[] = [],
    seen = new Set<number>([start]),
    q = [start];
  while (q.length) {
    const cur = q.shift()!;
    out.push(cur);
    if (counts[cur] !== 0) continue;
    for (const j of mineNeighbors(cols, rows, cur)) {
      if (seen.has(j) || blocked?.has(j)) continue;
      seen.add(j);
      q.push(j);
    }
  }
  return out;
}

interface MineConstraint {
  cells: number[];
  rem: number;
}
type MineDeduction = { safe: number[]; bomb: number[] };

/** 既知状態（open: 開いたマス, flagged: 確定爆弾マス）から、論理的に確定できる安全マス・爆弾マスを求める。
 *  maxTier: 1=単純伝播のみ / 2=+集合差分推論 / 3=+残爆弾数・局所バックトラッキング */
function mineDeduce(
  cols: number,
  rows: number,
  counts: number[],
  open: Set<number>,
  flagged: Set<number>,
  total: number,
  maxTier: 1 | 2 | 3 = 3,
): MineDeduction {
  const N = cols * rows;
  const safeSet = new Set<number>(),
    bombSet = new Set<number>();
  const addSafe = (i: number) => {
    if (!open.has(i) && !flagged.has(i)) safeSet.add(i);
  };
  const addBomb = (i: number) => {
    if (!open.has(i) && !flagged.has(i)) bombSet.add(i);
  };

  // 1. 単純伝播（Single-cell）＋制約リスト構築
  const cons: MineConstraint[] = [];
  const seenKey = new Set<string>();
  const borderSet = new Set<number>();
  for (const i of open) {
    const cnt = counts[i];
    if (cnt <= 0) continue;
    const unk: number[] = [];
    let fl = 0;
    for (const j of mineNeighbors(cols, rows, i)) {
      if (flagged.has(j)) fl++;
      else if (!open.has(j)) unk.push(j);
    }
    if (!unk.length) continue;
    const rem = cnt - fl;
    if (rem === 0) {
      for (const j of unk) addSafe(j);
      continue;
    }
    if (rem === unk.length) {
      for (const j of unk) addBomb(j);
      continue;
    }
    const k = unk.join(',');
    if (!seenKey.has(k)) {
      seenKey.add(k);
      cons.push({ cells: unk, rem });
      for (const j of unk) borderSet.add(j);
    }
  }
  if (safeSet.size || bombSet.size || maxTier < 2) return { safe: [...safeSet], bomb: [...bombSet] };

  // 2. 集合差分推論（Pair / Subset Constraint）
  for (let a = 0; a < cons.length; a++) {
    const A = cons[a],
      setA = new Set(A.cells);
    for (let b = a + 1; b < cons.length; b++) {
      const B = cons[b];
      const setB = new Set(B.cells);
      let shared = 0;
      for (const c of A.cells) if (setB.has(c)) shared++;
      if (!shared) continue;
      const onlyA = A.cells.filter((c) => !setB.has(c));
      const onlyB = B.cells.filter((c) => !setA.has(c));
      if (B.rem - A.rem === onlyB.length) {
        for (const c of onlyB) addBomb(c);
        for (const c of onlyA) addSafe(c);
      } else if (A.rem - B.rem === onlyA.length) {
        for (const c of onlyA) addBomb(c);
        for (const c of onlyB) addSafe(c);
      }
    }
  }
  if (safeSet.size || bombSet.size || maxTier < 3) return { safe: [...safeSet], bomb: [...bombSet] };

  // 3. 残爆弾数推論（Global count）
  const unkCount = N - open.size - flagged.size;
  const remMines = total - flagged.size;
  if (unkCount > 0) {
    if (remMines === 0) {
      for (let i = 0; i < N; i++) addSafe(i);
      return { safe: [...safeSet], bomb: [] };
    }
    if (remMines === unkCount) {
      for (let i = 0; i < N; i++) addBomb(i);
      return { safe: [], bomb: [...bombSet] };
    }
  }

  // 4. 境界の局所バックトラッキング（連結成分ごと＋全体爆弾数整合）
  if (!cons.length) return { safe: [], bomb: [] };
  const border = [...borderSet];
  const cellCons = new Map<number, number[]>();
  for (const c of border) cellCons.set(c, []);
  cons.forEach((con, ci) => {
    for (const c of con.cells) cellCons.get(c)!.push(ci);
  });

  const visited = new Set<number>();
  const comps: {
    cells: number[];
    conIds: number[];
    minK: number;
    maxK: number;
    always0: Set<number>;
    always1: Set<number>;
    ok: boolean;
  }[] = [];
  const MAX_COMP = 20,
    MAX_NODES = 25000;
  let allOk = true;

  for (const start of border) {
    if (visited.has(start)) continue;
    const cells: number[] = [],
      conIdSet = new Set<number>(),
      q = [start];
    visited.add(start);
    while (q.length) {
      const c = q.pop()!;
      cells.push(c);
      for (const ci of cellCons.get(c)!) {
        if (conIdSet.has(ci)) continue;
        conIdSet.add(ci);
        for (const nc of cons[ci].cells)
          if (!visited.has(nc)) {
            visited.add(nc);
            q.push(nc);
          }
      }
    }
    const conIds = [...conIdSet];
    if (cells.length > MAX_COMP) {
      allOk = false;
      comps.push({ cells, conIds, minK: 0, maxK: cells.length, always0: new Set(), always1: new Set(), ok: false });
      continue;
    }

    // 変数順を制約に多く出る順に並べて枝刈りを効かせる
    cells.sort((a, b) => cellCons.get(b)!.length - cellCons.get(a)!.length);
    const localIdx = new Map<number, number>();
    cells.forEach((c, idx) => localIdx.set(c, idx));
    const localCons = conIds.map((ci) => ({ rem: cons[ci].rem, idx: cons[ci].cells.map((c) => localIdx.get(c)!) }));
    const varCons: number[][] = cells.map(() => []);
    localCons.forEach((lc, lci) => {
      for (const v of lc.idx) varCons[v].push(lci);
    });

    const assigned = new Int8Array(cells.length).fill(-1);
    const conBomb = new Int16Array(localCons.length);
    const conUnk = new Int16Array(localCons.length);
    localCons.forEach((lc, lci) => {
      conUnk[lci] = lc.idx.length;
    });

    const seen0 = new Uint8Array(cells.length),
      seen1 = new Uint8Array(cells.length);
    let minK = Infinity,
      maxK = -1,
      sols = 0,
      nodes = 0,
      aborted = false;

    const bt = (pos: number, bombs: number) => {
      if (aborted) return;
      if (++nodes > MAX_NODES) {
        aborted = true;
        return;
      }
      if (bombs > remMines) return;
      if (pos === cells.length) {
        sols++;
        if (bombs < minK) minK = bombs;
        if (bombs > maxK) maxK = bombs;
        for (let k = 0; k < cells.length; k++) {
          if (assigned[k] === 0) seen0[k] = 1;
          else seen1[k] = 1;
        }
        return;
      }
      for (const val of [0, 1]) {
        let valid = true;
        for (const lci of varCons[pos]) {
          const nb = conBomb[lci] + val;
          const nu = conUnk[lci] - 1;
          const rem = localCons[lci].rem;
          if (nb > rem || nb + nu < rem) {
            valid = false;
            break;
          }
        }
        if (!valid) continue;
        assigned[pos] = val;
        for (const lci of varCons[pos]) {
          conBomb[lci] += val;
          conUnk[lci]--;
        }
        bt(pos + 1, bombs + val);
        for (const lci of varCons[pos]) {
          conBomb[lci] -= val;
          conUnk[lci]++;
        }
        assigned[pos] = -1;
      }
    };
    bt(0, 0);

    if (aborted || !sols) {
      allOk = false;
      comps.push({ cells, conIds, minK: 0, maxK: cells.length, always0: new Set(), always1: new Set(), ok: false });
      continue;
    }
    const always0 = new Set<number>(),
      always1 = new Set<number>();
    for (let k = 0; k < cells.length; k++) {
      if (seen0[k] && !seen1[k]) always0.add(cells[k]);
      else if (seen1[k] && !seen0[k]) always1.add(cells[k]);
    }
    for (const c of always0) addSafe(c);
    for (const c of always1) addBomb(c);
    comps.push({ cells, conIds, minK, maxK, always0, always1, ok: true });
  }
  if (safeSet.size || bombSet.size) return { safe: [...safeSet], bomb: [...bombSet] };

  // 全境界成分が解けた場合、残爆弾総数から非境界マス（内側）を確定できるか判定
  if (allOk) {
    const sumMin = comps.reduce((s, c) => s + c.minK, 0);
    const sumMax = comps.reduce((s, c) => s + c.maxK, 0);
    const nonBorder = unkCount - border.length;
    if (nonBorder > 0) {
      if (sumMin === remMines) {
        for (let i = 0; i < N; i++) if (!borderSet.has(i)) addSafe(i);
      } else if (remMines - sumMax === nonBorder) {
        for (let i = 0; i < N; i++) if (!borderSet.has(i)) addBomb(i);
      }
    }
  }
  return { safe: [...safeSet], bomb: [...bombSet] };
}

/** 盤面が初手 first から推測不要（論理だけ）で解けるか。maxTier で使ってよい推論の難しさを制限できる */
export function mineSolvable(
  cols: number,
  rows: number,
  mines: number[],
  first: number,
  maxTier: 1 | 2 | 3 = 3,
): boolean {
  const N = cols * rows,
    total = mines.length;
  const counts = mineCounts(cols, rows, mines);
  const open = new Set<number>(),
    flagged = new Set<number>();
  for (const j of mineFlood(cols, rows, counts, first)) open.add(j);
  const safeTarget = N - total;

  while (open.size < safeTarget) {
    const { safe, bomb } = mineDeduce(cols, rows, counts, open, flagged, total, maxTier);
    if (!safe.length && !bomb.length) return false;
    for (const b of bomb) flagged.add(b);
    for (const s of safe) {
      if (open.has(s)) continue;
      for (const j of mineFlood(cols, rows, counts, s, flagged)) open.add(j);
    }
  }
  return true;
}

/** ヒント用の1手を返す。分かりやすい推論（tier1→2→3）で確定できるマスを優先し、誤った旗のせいで止まっていれば未開示の安全マスを返す */
export function mineHint(
  cols: number,
  rows: number,
  mines: number[],
  st: number[],
  total: number,
): { i: number; kind: 'open' | 'flag' } | null {
  const N = cols * rows;
  const counts = mineCounts(cols, rows, mines);
  const mineSet = new Set(mines);
  const open = new Set<number>(),
    flagged = new Set<number>();
  for (let i = 0; i < N; i++) {
    if (st[i] === 1) open.add(i);
    else if (st[i] === 3) flagged.add(i); // 誤旗を信用しないよう、確定爆弾(3)だけ入れる
  }
  for (const tier of [1, 2, 3] as const) {
    const { safe, bomb } = mineDeduce(cols, rows, counts, open, flagged, total, tier);
    const unrevealedSafe = safe.find((i) => st[i] === 0);
    if (unrevealedSafe !== undefined) return { i: unrevealedSafe, kind: 'open' };
    const unflaggedBomb = bomb.find((i) => st[i] === 0);
    if (unflaggedBomb !== undefined) return { i: unflaggedBomb, kind: 'flag' };
    const wronglyFlagged = safe.find((i) => st[i] === 2 && !mineSet.has(i));
    if (wronglyFlagged !== undefined) return { i: wronglyFlagged, kind: 'open' };
  }
  // フォールバック：未開示の安全マスから1つ（誤旗で論理状態が乱れた場合など）
  const cand = range(N).filter((i) => st[i] === 0 && !mineSet.has(i));
  if (cand.length) return { i: cand[rnd(cand.length)], kind: 'open' };
  const bombCand = range(N).filter((i) => st[i] === 0 && mineSet.has(i));
  return bombCand.length ? { i: bombCand[rnd(bombCand.length)], kind: 'flag' } : null;
}

/** 初手 first と周囲8マスを避け、論理だけで100%解ける爆弾配置を生成する */
export function mineGenerate(
  cols: number,
  rows: number,
  total: number,
  first: number,
  maxTier: 1 | 2 | 3 = 3,
): number[] {
  const N = cols * rows;
  const excluded = new Set([first, ...mineNeighbors(cols, rows, first)]);
  const pool = range(N).filter((i) => !excluded.has(i));
  if (total > pool.length) throw new Error('爆弾が多すぎます');
  for (;;) {
    const mines = shuffle([...pool])
      .slice(0, total)
      .sort((a, b) => a - b);
    if (mineSolvable(cols, rows, mines, first, maxTier)) return mines;
  }
}
