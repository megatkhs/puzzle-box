import { range, rnd, shuffle } from './common.ts';

// ── BOMB BOOM BANG（各行・列・色に爆弾を1つ、斜めも隣接禁止） ──
// reg[マス番号] = 色番号、sol[行] = 人のいる列

export function distPlace(n: number): number[] {
  const p: number[] = [],
    used: boolean[] = [];
  (function bt(r: number): boolean {
    if (r === n) return true;
    for (const c of shuffle(range(n))) {
      if (used[c] || (r && Math.abs(c - p[r - 1]) < 2)) continue;
      used[c] = true;
      p[r] = c;
      if (bt(r + 1)) return true;
      used[c] = false;
    }
    return false;
  })(0);
  return p;
}

export const nbrs = (n: number, i: number) => {
  const r = (i / n) | 0,
    c = i % n,
    out: number[] = [];
  if (r) out.push(i - n);
  if (r < n - 1) out.push(i + n);
  if (c) out.push(i - 1);
  if (c < n - 1) out.push(i + 1);
  return out;
};

// 解を最大 limit 個まで探す（ビットマスク版。n <= 16）
export function distSolve(n: number, reg: number[], limit = 2): number[][] {
  const sols: number[][] = [],
    p = new Int8Array(n);
  const rowRg = new Int32Array(n * n);
  for (let i = 0; i < n * n; i++) rowRg[i] = 1 << reg[i];
  (function bt(r: number, colMask: number, rgMask: number, adjBan: number) {
    if (r === n) {
      sols.push(Array.from(p));
      return;
    }
    const base = r * n,
      ban = colMask | adjBan;
    for (let c = 0; c < n && sols.length < limit; c++) {
      const cm = 1 << c;
      if (ban & cm) continue;
      const gm = rowRg[base + c];
      if (rgMask & gm) continue;
      p[r] = c;
      bt(r + 1, colMask | cm, rgMask | gm, cm | (cm << 1) | (cm >> 1));
    }
  })(0, 0, 0, 0);
  return sols;
}

// マス skip を除いた色 g の領域がひとつながりか
export function isConnected(n: number, reg: number[], g: number, skip = -1) {
  const cells = reg.flatMap((v, j) => (v === g && j !== skip ? [j] : []));
  const seen = new Set([cells[0]]),
    st = [cells[0]];
  while (st.length) {
    for (const j of nbrs(n, st.pop()!))
      if (j !== skip && reg[j] === g && !seen.has(j)) {
        seen.add(j);
        st.push(j);
      }
  }
  return seen.size === cells.length;
}

// レベル（1〜DIST_MAX_LV）ごとの盤面の大きさと難易度（1: かんたん, 2: ふつう, 3: むずかしい, 4: じっくり）
// サイズが広がるたびに 1（かんたん）から始まり、同じサイズの中で少しずつ難しくなる
export type DistTier = 1 | 2 | 3 | 4;
export interface DistLevel {
  lv: number;
  n: number;
  tier: DistTier;
}
export const DIST_MAX_LV = 20;
const DIST_TABLE: [n: number, tier: DistTier][] = [
  [5, 1], // Lv.1  かんたん（はじめての人は練習の 5×5）
  [6, 1], // Lv.2  かんたん
  [6, 2], // Lv.3  ふつう
  [7, 1], // Lv.4  かんたん
  [7, 2], // Lv.5  ふつう
  [7, 2], // Lv.6  ふつう
  [8, 1], // Lv.7  かんたん
  [8, 2], // Lv.8  ふつう
  [8, 2], // Lv.9  ふつう
  [8, 3], // Lv.10 むずかしい
  [9, 1], // Lv.11 かんたん
  [9, 2], // Lv.12 ふつう
  [9, 2], // Lv.13 ふつう
  [9, 3], // Lv.14 むずかしい
  [9, 4], // Lv.15 じっくり
  [10, 1], // Lv.16 かんたん
  [10, 2], // Lv.17 ふつう
  [10, 3], // Lv.18 むずかしい
  [10, 3], // Lv.19 むずかしい
  [10, 4], // Lv.20 じっくり
];
export const distLevel = (lv: number): DistLevel => {
  const k = Math.min(Math.max(Math.round(lv) || 1, 1), DIST_MAX_LV);
  const [n, tier] = DIST_TABLE[k - 1];
  return { lv: k, n, tier };
};
export const distSize = (lv: number) => distLevel(lv).n;
/** その大きさになる最初のレベル（前の版で大きさを選んでいた人のレベルを決めるのに使う） */
export const distLevelOf = (n: number) => {
  const i = DIST_TABLE.findIndex(([s]) => s === n);
  return i < 0 ? 1 : i + 1;
};

/** 盤面の難しさを人間向けの推論ステップで判定する
 *  1（かんたん）  : 残り1マスの確定＋閉じ込め（候補が1つの行・列・色に収まる）だけで解ける
 *  2（ふつう）    : ＋共通の隣（ある行・列・色の全候補すべてに隣接するマスを×）で解ける
 *  3（むずかしい）: ＋2個組の独占（2つの行・列・色で2つ分の場所を独占）までで解ける
 *  4（じっくり）  : ＋3個組以上の独占や仮置きなど、盤面全体を見る深い推論が必要 */
export function distRate(n: number, reg: number[]): DistTier {
  const N = n * n,
    st = new Int8Array(N); // 0: 未定, 1: ×, 2: 爆弾
  const rows: number[][] = Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => r * n + c));
  const cols: number[][] = Array.from({ length: n }, (_, c) => Array.from({ length: n }, (_, r) => r * n + c));
  const regs: number[][] = Array.from({ length: n }, () => []);
  for (let i = 0; i < N; i++) regs[reg[i]].push(i);
  const groups = [...rows, ...cols, ...regs];
  const rowOf = (i: number) => (i / n) | 0,
    colOf = (i: number) => i % n,
    regOf = (i: number) => reg[i];
  const candsOf = (g: number[]) => {
    const c: number[] = [];
    for (const i of g) {
      if (st[i] === 2) return null;
      if (st[i] === 0) c.push(i);
    }
    return c;
  };
  const place = (i: number) => {
    st[i] = 2;
    const r = (i / n) | 0,
      c = i % n,
      g = reg[i];
    for (const j of rows[r]) if (st[j] === 0) st[j] = 1;
    for (const j of cols[c]) if (st[j] === 0) st[j] = 1;
    for (const j of regs[g]) if (st[j] === 0) st[j] = 1;
    for (let dr = -1; dr <= 1; dr++)
      for (let dc = -1; dc <= 1; dc++) {
        const nr = r + dr,
          nc = c + dc;
        if (nr >= 0 && nr < n && nc >= 0 && nc < n) {
          const j = nr * n + nc;
          if (st[j] === 0) st[j] = 1;
        }
      }
  };
  const stepSingle = () => {
    let changed = false;
    for (const g of groups) {
      let has = false,
        last = -1,
        cnt = 0;
      for (const i of g) {
        if (st[i] === 2) {
          has = true;
          break;
        }
        if (st[i] === 0) {
          last = i;
          cnt++;
          if (cnt > 1) break;
        }
      }
      if (!has && cnt === 1) {
        place(last);
        changed = true;
      }
    }
    return changed;
  };
  const stepClaim = () => {
    let changed = false;
    for (const g of groups) {
      const c = candsOf(g);
      if (!c || c.length < 2) continue;
      const r0 = (c[0] / n) | 0,
        c0 = c[0] % n,
        g0 = reg[c[0]];
      if (c.every((i) => ((i / n) | 0) === r0))
        for (const j of rows[r0])
          if (st[j] === 0 && !c.includes(j)) {
            st[j] = 1;
            changed = true;
          }
      if (c.every((i) => i % n === c0))
        for (const j of cols[c0])
          if (st[j] === 0 && !c.includes(j)) {
            st[j] = 1;
            changed = true;
          }
      if (c.every((i) => reg[i] === g0))
        for (const j of regs[g0])
          if (st[j] === 0 && !c.includes(j)) {
            st[j] = 1;
            changed = true;
          }
    }
    return changed;
  };
  const stepAdj = () => {
    let changed = false;
    for (const g of groups) {
      const c = candsOf(g);
      if (!c || c.length < 2) continue;
      let minR = n,
        maxR = -1,
        minC = n,
        maxC = -1;
      for (const i of c) {
        const r = (i / n) | 0,
          col = i % n;
        if (r < minR) minR = r;
        if (r > maxR) maxR = r;
        if (col < minC) minC = col;
        if (col > maxC) maxC = col;
      }
      if (maxR - minR > 2 || maxC - minC > 2) continue;
      for (let r = Math.max(0, maxR - 1); r <= Math.min(n - 1, minR + 1); r++) {
        for (let col = Math.max(0, maxC - 1); col <= Math.min(n - 1, minC + 1); col++) {
          const j = r * n + col;
          if (
            st[j] === 0 &&
            !c.includes(j) &&
            c.every((i) => Math.abs(((i / n) | 0) - r) <= 1 && Math.abs((i % n) - col) <= 1)
          ) {
            st[j] = 1;
            changed = true;
          }
        }
      }
    }
    return changed;
  };
  const stepPairKind = (src: number[][], dstAttr: (i: number) => number, dstGroups: number[][]) => {
    const items: { gi: number; m: number }[] = [];
    for (let gi = 0; gi < n; gi++) {
      const c = candsOf(src[gi]);
      if (!c || c.length < 1) continue;
      let m = 0;
      for (const i of c) m |= 1 << dstAttr(i);
      if ((m & (m - 1)) === 0 || (m & (m - 1) & ((m & (m - 1)) - 1)) === 0) items.push({ gi, m }); // 1〜2ビット
    }
    for (let a = 0; a < items.length; a++)
      for (let b = a + 1; b < items.length; b++) {
        const m = items[a].m | items[b].m;
        const m1 = m & (m - 1);
        if (!m1 || m1 & (m1 - 1)) continue; // ちょうど2ビット
        const allowed = new Uint8Array(N);
        for (const i of src[items[a].gi]) allowed[i] = 1;
        for (const i of src[items[b].gi]) allowed[i] = 1;
        let changed = false;
        for (let d = 0; d < n; d++) {
          if (!((m >> d) & 1)) continue;
          for (const i of dstGroups[d])
            if (st[i] === 0 && !allowed[i]) {
              st[i] = 1;
              changed = true;
            }
        }
        if (changed) return true;
      }
    return false;
  };
  const stepPair = () =>
    stepPairKind(regs, rowOf, rows) ||
    stepPairKind(regs, colOf, cols) ||
    stepPairKind(rows, regOf, regs) ||
    stepPairKind(cols, regOf, regs) ||
    stepPairKind(rows, colOf, cols) ||
    stepPairKind(cols, rowOf, rows);

  let tier: DistTier = 1;
  for (;;) {
    if (stepSingle()) {
      let bombs = 0;
      for (let i = 0; i < N; i++) if (st[i] === 2) bombs++;
      if (bombs === n) return tier;
      continue;
    }
    if (stepClaim()) continue;
    if (stepAdj()) {
      if (tier < 2) tier = 2;
      continue;
    }
    if (stepPair()) {
      if (tier < 3) tier = 3;
      continue;
    }
    return 4;
  }
}

function distGenerateOne(n: number): { reg: number[]; sol: number[] } {
  for (;;) {
    const sol = distPlace(n),
      reg: number[] = Array(n * n).fill(-1);
    sol.forEach((c, r) => (reg[r * n + c] = r));
    let left = n * n - n;
    while (left) {
      const i = rnd(n * n);
      if (reg[i] < 0) continue;
      const j = nbrs(n, i)[rnd(4)];
      if (j !== undefined && reg[j] < 0) {
        reg[j] = reg[i];
        left--;
      }
    }
    // 別解があれば、別解で人がいるマスを隣の色に塗り替えて潰す
    for (let step = 0; step < 200; step++) {
      const sols = distSolve(n, reg);
      if (sols.length === 1) return { reg, sol };
      const alt = sols.find((s) => s.some((c, r) => c !== sol[r]));
      if (!alt) break;
      const cand = shuffle(
        range(n)
          .filter((r) => alt[r] !== sol[r])
          .map((r) => r * n + alt[r]),
      );
      let done = false;
      for (const i of cand) {
        const to = shuffle(
          nbrs(n, i)
            .map((j) => reg[j])
            .filter((g) => g !== reg[i]),
        );
        if (to.length && isConnected(n, reg, reg[i], i)) {
          reg[i] = to[0];
          done = true;
          break;
        }
      }
      if (!done) break;
    }
  }
}

/** 一意解の盤面を生成する。tier を指定すると、その難しさ（1: かんたん, 2: ふつう, 3: むずかしい, 4: じっくり）に合う盤面を選ぶ */
export function distGenerate(n: number, tier?: DistTier): { reg: number[]; sol: number[] } {
  if (!tier) return distGenerateOne(n);
  let best: { reg: number[]; sol: number[]; got: DistTier } | null = null;
  for (let tries = 0; tries < 60; tries++) {
    const p = distGenerateOne(n),
      got = distRate(n, p.reg);
    if (got === tier) return p;
    if (
      !best ||
      Math.abs(got - tier) < Math.abs(best.got - tier) ||
      (Math.abs(got - tier) === Math.abs(best.got - tier) && got < best.got)
    ) {
      best = { ...p, got };
    }
  }
  return { reg: best!.reg, sol: best!.sol };
}
