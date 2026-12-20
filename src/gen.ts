// 盤面生成（DOM なし）。check.ts からも使う
export const rnd = (n: number) => (Math.random() * n) | 0;
export const shuffle = <T>(a: T[]): T[] => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = rnd(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
export const range = (n: number) => [...Array(n).keys()];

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

// ── 麻雀パイ共通 ──
// k は絵柄 0..33（萬子 0-8 / 筒子 9-17 / 索子 18-26 / 字牌 27-33）。配るまでは -1
export interface Tile {
  x: number;
  y: number;
  z: number;
  k: number;
}

// 雀牌BANG：半マスずらしで重なる（x, y は半マス単位、同じ層のパイは2ずつ離れて並ぶ）
// 上の層に重なるパイがなく、同じ層の左右の両方がふさがっていなければ取れる
export const MATCH = 2; // 同じパイが何枚そろうと消えるか
export const bangFree = (t: Tile, alive: Tile[]) => {
  const at = (dx: number) => alive.some((u) => u.z === t.z && u.y === t.y && u.x === t.x + dx);
  return !alive.some((u) => u.z > t.z && Math.abs(u.x - t.x) < 2 && Math.abs(u.y - t.y) < 2) && !(at(-2) && at(2));
};

// 盤面の形のテンプレート。一番下の段の輪郭だけを書く（X がパイ）。
// 上の段は半マスずらしながら、下の段の4枚のうち3枚以上に支えられる位置に積む
export const BANG_SHAPES: Record<string, string[]> = {
  ひし形: ['..XXX..', '.XXXXX.', 'XXXXXXX', '.XXXXX.', '..XXX..'],
  十字: ['..XX..', '..XX..', 'XXXXXX', 'XXXXXX', '..XX..', '..XX..'],
  輪: ['XXXXXX', 'XXXXXX', 'XX..XX', 'XX..XX', 'XXXXXX', 'XXXXXX'],
  H字: ['XX..XX', 'XX..XX', 'XXXXXX', 'XXXXXX', 'XX..XX', 'XX..XX'],
  ハート: ['.XX.XX.', 'XXXXXXX', 'XXXXXXX', '.XXXXX.', '..XXX..', '...X...'],
  双子山: ['XXX.XXX', 'XXX.XXX', 'XXXXXXX', 'XXX.XXX', 'XXX.XXX'],
  V字: ['XX...XX', 'XX...XX', '.XXXXX.', '..XXX..', '..XXX..'],
  // 山がいくつもある形。山どうしは谷（空き列）で離し、つながって1つの山にならないようにする
  二つ山: ['XXX.XXX', 'XXX.XXX', 'XXX.XXX', 'XXX.XXX'],
  三つ山: ['..XXX..', '..XXX..', '..XXX..', '.......', 'XXX.XXX', 'XXX.XXX', 'XXX.XXX'],
  逆三つ山: ['XXX.XXX', 'XXX.XXX', 'XXX.XXX', '.......', '..XXX..', '..XXX..', '..XXX..'],
  四つ山: ['XXX.XXX', 'XXX.XXX', 'XXX.XXX', '.......', 'XXX.XXX', 'XXX.XXX', 'XXX.XXX'],
  ピラミッド: ['XXXXXX', 'XXXXXX', 'XXXXXX', 'XXXXXX', 'XXXXXX'],
  矢印: ['..XX..', '.XXXX.', 'XXXXXX', 'XXXXXX', '.XXXX.', '.XXXX.'],
  // 序盤（練習のすぐあと）向けの小さな形。16〜32枚
  小二つ山: ['XX.XX', 'XX.XX', 'XX.XX'],
  小ピラミッド: ['XXXX', 'XXXX', 'XXXX'],
  小ひし: ['.XX.', 'XXXX', 'XXXX', '.XX.'],
  横長: ['XXXXX', 'XXXXX', 'XXXXX'],
  小ハート: ['XX.XX', 'XXXXX', '.XXX.', '..X..'],
  小十字: ['.XX.', 'XXXX', 'XXXX', '.XX.', '.XX.'],
};
export function bangShape(mask: string[], layers: number): { tiles: Tile[]; C: number; R: number } {
  const tiles: Tile[] = [],
    W = mask[0].length * 2,
    H = mask.length * 2;
  let below = new Set<string>();
  mask.forEach((row, j) =>
    [...row].forEach((c, i) => {
      if (c === 'X') {
        tiles.push({ x: i * 2, y: j * 2, z: 0, k: -1 });
        below.add(key(i * 2, j * 2));
      }
    }),
  );
  for (let z = 1; z < layers; z++) {
    const here = new Set<string>();
    for (let y = z % 2; y < H; y += 2)
      for (let x = z % 2; x < W; x += 2) {
        const n = [
          [-1, -1],
          [1, -1],
          [-1, 1],
          [1, 1],
        ].filter(([dx, dy]) => below.has(key(x + dx, y + dy))).length;
        if (n >= 3) {
          here.add(key(x, y));
          tiles.push({ x, y, z, k: -1 });
        }
      }
    if (!here.size) break;
    below = here;
  }
  tiles.length -= tiles.length % MATCH; // 奇数なら最後（一番上）の1枚を外す
  return { tiles, C: mask[0].length, R: mask.length };
}
const key = (x: number, y: number) => x + ',' + y;

// 形と段数の組み合わせを枚数順に並べたもの。レベルが上がるほど枚数の多い組み合わせから選ぶ
const BANG_CHOICES = Object.values(BANG_SHAPES)
  .flatMap((m) => [2, 3, 4, 5, 6].map((l) => ({ m, l, n: bangShape(m, l).tiles.length })))
  .filter((c, i, a) => a.findIndex((d) => d.m === c.m && d.n === c.n) === i) // 段数を増やしても枚数が変わらないものは除く
  .sort((a, b) => a.n - b.n);

// レベル（1〜BANG_MAX_LV）ごとの盤面の作り方。上のレベルほど枚数が多く、ペアの相手が遠くに出る
export const BANG_MAX_LV = 20;
export function bangLevel(lv: number) {
  const t = (Math.min(Math.max(lv, 1), BANG_MAX_LV) - 1) / (BANG_MAX_LV - 1); // 0（Lv1）〜 1（最高）
  // 枚数の目安（lo 〜 hi）。幅を広く取り、どのレベルでもいろいろな形が出るようにする
  // Lv.1 は練習（8枚）なので、Lv.2 の16枚から Lv.7 まで少しずつ増やし、そこから先は 36 → 50 枚
  const lo = lv < 7 ? Math.max(16, 8 + 4 * lv) : 30 + Math.round(20 * t);
  return {
    lo,
    hi: lo + Math.min(25, 3 + 3 * lv),
    kinds: Math.min(12 + Math.round(14 * t), 4 + 2 * Math.max(lv, 2)), // 使う絵柄の種類。序盤は少なめ（Lv.2 は8種類）
    early: 0.75 - 0.7 * t, // ためた札の相手を早めに出す確率（低いほど長くためる＝難しい）
    hold: lv <= 3 ? 1 : lv <= 7 ? 2 : 3, // 解くのにトレイへためる必要がある最大枚数（トレイ4マスより少なく）
    // ひりつき：どう取ってもトレイに2枚（3枚）ためる場面が来る盤面にする確率。Lv7〜 ときどき2枚、Lv10〜 いつも2枚、Lv15〜 ときどき3枚
    must2: lv < 7 ? 0 : lv < 10 ? 0.5 : 1,
    must3: lv < 15 ? 0 : 0.5,
  };
}

export function bangLayout(lv: number): { tiles: Tile[]; C: number; R: number } {
  const { lo, hi } = bangLevel(lv);
  let cs = BANG_CHOICES.filter((c) => c.n >= lo && c.n <= hi);
  if (cs.length < 3) cs = [...BANG_CHOICES].sort((a, b) => Math.abs(a.n - lo) - Math.abs(b.n - lo)).slice(0, 3); // 候補が少なければ近いものから
  const c = cs[rnd(cs.length)];
  return bangShape(c.m, c.l);
}

// 先に「取る順番」をひとつ決め、その順で取ればトレイに hold 枚までためるだけで解けるように絵柄を割り当てる。
// hold < トレイの枠なので必ず解ける。ペアの相手が後のほうで出るので、トレイの使い方を考える必要がある。
// 返り値の order は解き方の一例（check.ts で確かめる）
export function bangDeal(tiles: Tile[], lv: number): Tile[] {
  const { kinds, early, hold } = bangLevel(lv);
  const alive = [...tiles],
    order: Tile[] = [];
  while (alive.length) {
    const free = alive.filter((t) => bangFree(t, alive)); // 取れるパイは必ずある（一番上の層のパイなど）
    const t = free[rnd(free.length)];
    order.push(t);
    alive.splice(alive.indexOf(t), 1);
  }
  const all = shuffle(range(34)),
    pool = all.slice(0, kinds);
  const open: Tile[] = []; // 順番どおりに取ったときトレイで相手を待っているパイ
  const used = new Map<number, number>(); // 絵柄ごとの枚数。本物と同じく 1 種類 4 枚まで（新しく出すときに 2 枚分を数える）
  order.forEach((t, i) => {
    const mustClose = open.length >= hold || order.length - i <= open.length;
    if (open.length && (mustClose || Math.random() < early)) {
      const j = rnd(open.length);
      t.k = open[j].k;
      open.splice(j, 1);
    } else {
      // 待っている絵柄と同じにすると、そこで消えてしまう。4 枚使い切った絵柄も出さない
      const ok = (k: number) => !open.some((o) => o.k === k) && (used.get(k) ?? 0) + MATCH <= 4;
      let ks = pool.filter(ok);
      if (!ks.length) ks = all.filter(ok); // 種類の少ないレベルで足りなくなったら、ほかの絵柄も使う
      t.k = ks[rnd(ks.length)];
      open.push(t);
      used.set(t.k, (used.get(t.k) ?? 0) + MATCH);
    }
  });
  return order;
}

// 特別なパイ（そろえると鍵・宝箱がもらえる）。ふつうの絵柄（0〜33）とは別の番号
export const KEY = 34,
  CHEST = 35;
// 取る順で組になる2枚（先にトレイで待っていたパイと、それをそろえるパイ）を、ふつうの組から1組選んで特別なパイにする
// 組ごと替えるので解ける順番は変わらない
export function bangAddSpecial(order: Tile[], k: number) {
  const open = new Map<number, Tile>(),
    pairs: Tile[][] = [];
  for (const t of order) {
    const o = open.get(t.k);
    if (o) {
      if (t.k < KEY) pairs.push([o, t]);
      open.delete(t.k);
    } else open.set(t.k, t);
  }
  for (const t of pairs[rnd(pairs.length)]) t.k = k;
}
// トレイに cap 枚までしかためずに解けるか。true / false / null（調べきれなかった）
// 待っている絵柄に合う取れるパイはすぐ取ってよい（遅らせて得をすることはない）ので、分かれ道は「新しく1枚ためる」ときだけ
export function bangSolvable(tiles: Tile[], cap: number, budget = 50000): boolean | null {
  const n = tiles.length;
  const cover = tiles.map((t) =>
    tiles.flatMap((u, j) => (u.z > t.z && Math.abs(u.x - t.x) < 2 && Math.abs(u.y - t.y) < 2 ? [j] : [])),
  );
  const side = (t: Tile, dx: number) => tiles.findIndex((u) => u.z === t.z && u.y === t.y && u.x === t.x + dx);
  const L = tiles.map((t) => side(t, -2)),
    R = tiles.map((t) => side(t, 2));
  const alive: boolean[] = new Array(n).fill(true);
  const free = (i: number) =>
    alive[i] && !cover[i].some((j) => alive[j]) && !(L[i] >= 0 && alive[L[i]] && R[i] >= 0 && alive[R[i]]);
  const seen = new Set<string>(); // 解けなかった状態
  let nodes = 0,
    left = n;
  function go(wait: number[]): boolean | null {
    if (++nodes > budget) return null;
    const taken: number[] = [];
    for (let again = true; again; ) {
      again = false;
      for (let i = 0; i < n; i++)
        if (free(i) && wait.includes(tiles[i].k)) {
          alive[i] = false;
          left--;
          taken.push(i);
          wait.splice(wait.indexOf(tiles[i].k), 1);
          again = true;
        }
    }
    const back = (r: boolean | null) => {
      for (const i of taken) alive[i] = true;
      left += taken.length;
      return r;
    };
    if (!left) return back(true);
    const key = alive.map((a) => +a).join('') + '|' + [...wait].sort((a, b) => a - b).join(',');
    if (wait.length >= cap || seen.has(key)) return back(false);
    seen.add(key);
    for (let i = 0; i < n; i++)
      if (free(i)) {
        alive[i] = false;
        left--;
        const r = go([...wait, tiles[i].k]);
        alive[i] = true;
        left++;
        if (r !== false) return back(r);
      }
    return back(false);
  }
  return go([]);
}

// 盤面を作る。ひりつかせる盤面は、どう取っても目標の枚数をためる場面が来るものが出るまで作り直す
// 3枚は出にくいので時間を区切り、見つからなければ2枚の盤面で妥協する。need は実際に確かめた枚数（1 は確かめていない）
export function bangGenerate(lv: number, specials: number[] = []) {
  const { must2, must3 } = bangLevel(lv);
  const target = Math.random() < must3 ? 3 : Math.random() < must2 ? 2 : 1;
  const make = () => {
    const L = bangLayout(lv),
      order = bangDeal(L.tiles, lv);
    for (const k of specials) bangAddSpecial(order, k);
    return L;
  };
  const t0 = performance.now();
  let two: ReturnType<typeof bangLayout> | null = null;
  for (let i = 0; ; i++) {
    const L = make();
    if (target === 1) return { ...L, need: 1 };
    if (bangSolvable(L.tiles, 1) === false) {
      if (target === 2 || bangSolvable(L.tiles, 2) === false) return { ...L, need: target };
      two = L;
    }
    if (performance.now() - t0 > (target === 3 ? 250 : 1500) && (two || i > 2000))
      return { ...(two ?? L), need: two ? 2 : 1 };
  }
}

// ── ボムスコ：フラスコ（下から BALL_CAP 個まで）に色のボールを仕分ける ──
// 動かすと、一番上に続いている同じ色がまとめて、入るだけ移る。行き先は空か、一番上が同じ色のときだけ
export const BALL_CAP = 4,
  BALL_MAX_LV = 20,
  BALL_COLORS = 11;
export type Tubes = number[][]; // フラスコごとに、下から順のボールの色
/** Lv ごとの色の数。3色（Lv.1）〜 11色（Lv.20）を20段に割り振る（同じ色の数が2〜3段続く） */
export const ballColors = (lv: number) =>
  3 + Math.floor(((Math.min(Math.max(lv, 1), BALL_MAX_LV) - 1) * (BALL_COLORS - 2)) / BALL_MAX_LV);
/** 難易度ごとの空のフラスコの数（かんたん・ふつう・むずかしい・ゲキムズ） */
export const BALL_EMPTY = [4, 3, 2, 1];
/** 一番上に続いている同じ色の数 */
export const topRun = (t: number[]) => {
  let n = 0;
  while (n < t.length && t[t.length - 1 - n] === t[t.length - 1]) n++;
  return n;
};
/** from から to へ動かせる数（動かせなければ 0） */
export function ballCanMove(tubes: Tubes, from: number, to: number, cap = BALL_CAP) {
  const a = tubes[from],
    b = tubes[to];
  if (from === to || !a.length || b.length >= cap || (b.length && b[b.length - 1] !== a[a.length - 1])) return 0;
  return Math.min(topRun(a), cap - b.length);
}
/** 動かせる手が1つでもあるか（なければ詰み） */
export const ballAnyMove = (tubes: Tubes, cap = BALL_CAP) =>
  tubes.some((_, i) => tubes.some((_, j) => ballCanMove(tubes, i, j, cap) > 0));
/** 並び（フラスコの順番は問わない） */
export const ballKey = (tubes: Tubes) =>
  tubes
    .map((t) => t.join(','))
    .sort()
    .join('|');
const ballFull = (t: number[], cap = BALL_CAP) => t.length === cap && t.every((c) => c === t[0]);
export const ballDone = (tubes: Tubes, cap = BALL_CAP) => tubes.every((t) => !t.length || ballFull(t, cap));
/** goal（既定はクリア）にたどり着く手順を返す。たどり着けなければ null、budget 局面を調べても分からなければ undefined */
export function ballSolve(
  start: Tubes,
  cap = BALL_CAP,
  budget = 200000,
  goal = (ts: Tubes) => ballDone(ts, cap),
): [number, number][] | null | undefined {
  const seen = new Set<string>(),
    path: [number, number][] = [];
  let left = budget;
  const go = (ts: Tubes): boolean => {
    if (goal(ts)) return true;
    const k = ballKey(ts);
    if (seen.has(k) || --left < 0) return false;
    seen.add(k);
    const moves: [number, number, number][] = [];
    for (let i = 0; i < ts.length; i++)
      for (let j = 0; j < ts.length; j++) {
        const n = ballCanMove(ts, i, j, cap);
        if (!n) continue;
        const a = ts[i],
          b = ts[j];
        if (!b.length && a.every((c) => c === a[0])) continue; // 1色だけのフラスコを空へ移しても意味がない
        // 同じ色の上へ積む手・フラスコを1色で満たす手を先に試す
        moves.push([
          i,
          j,
          (b.length ? 2 : 0) +
            (b.length + n === cap && b.every((c) => c === a[a.length - 1]) ? 2 : 0) +
            (n === a.length ? 1 : 0),
        ]);
      }
    moves.sort((x, y) => y[2] - x[2]);
    for (const [i, j] of moves) {
      const n = ballCanMove(ts, i, j, cap),
        next = ts.map((t) => [...t]);
      next[j].push(...next[i].splice(next[i].length - n));
      path.push([i, j]);
      if (go(next)) return true;
      path.pop();
    }
    return false;
  };
  return go(start) ? path : left < 0 ? undefined : null;
}
/** 見込みなし：手は残っていても、どう動かしても、もう1本もそろえられない。調べきれなければ見込みなしとしない */
export const ballHopeless = (tubes: Tubes, cap = BALL_CAP) =>
  ballSolve(tubes, cap, 20000, (ts) => ts.some((t) => ballFull(t, cap))) === null;
/** 盤面の易しさの目安：コツ（同じ色の上に積む手を先に、同じ並びには戻らない）だけで打って、runs 回のうち何割クリアできるか */
export function ballEase(start: Tubes, runs = 20) {
  let won = 0;
  for (let r = 0; r < runs; r++) {
    let ts = start.map((t) => [...t]);
    const seen = new Set([ballKey(ts)]);
    for (;;) {
      ts = ts.filter((t) => !ballFull(t));
      if (ts.every((t) => !t.length)) {
        won++;
        break;
      }
      let best: [number, number, number] | null = null,
        top = -1;
      for (let i = 0; i < ts.length; i++)
        for (let j = 0; j < ts.length; j++) {
          const n = ballCanMove(ts, i, j);
          if (!n || (!ts[j].length && ts[i].every((c) => c === ts[i][0]))) continue;
          const next = ts.map((t) => [...t]);
          next[j].push(...next[i].splice(next[i].length - n));
          if (seen.has(ballKey(next))) continue;
          const score = (ts[j].length ? 10 : 0) + (n === ts[i].length ? 3 : 0) + Math.random(); // 同じ点はでたらめに選ぶ
          if (score > top) {
            top = score;
            best = [i, j, n];
          }
        }
      if (!best) break;
      const [i, j, n] = best;
      ts[j].push(...ts[i].splice(ts[i].length - n));
      seen.add(ballKey(ts));
    }
  }
  return won / runs;
}
/** Lv・空のフラスコ empty 本の盤面を作る。最初から1色で埋まったフラスコはなく、必ず解ける。
 *  同じ色の数の段のうち、後の段ほど難しい（コツだけでは解けにくい）盤面を選ぶ */
export function ballGenerate(lv: number, empty = 2): Tubes {
  const k = ballColors(lv);
  const same = range(BALL_MAX_LV)
    .map((i) => i + 1)
    .filter((l) => ballColors(l) === k);
  const pos = same.indexOf(lv) / Math.max(1, same.length - 1); // 0（易しめを選ぶ）〜 1（難しめを選ぶ）
  // ponytail: 候補は5枚までを時間で区切る（空1本・11色は1枚 0.3 秒かかる）。遅い端末では候補が減って、選ぶ幅が狭まるだけ
  const cands: { t: Tubes; e: number }[] = [],
    t0 = performance.now();
  while (!cands.length || (cands.length < 5 && performance.now() - t0 < 300)) {
    const balls = shuffle(range(k).flatMap((c) => Array(BALL_CAP).fill(c) as number[]));
    const tubes: Tubes = [
      ...range(k).map((i) => balls.slice(i * BALL_CAP, (i + 1) * BALL_CAP)),
      ...range(empty).map(() => []),
    ];
    if (tubes.some((t) => t.length && t.every((c) => c === t[0]))) continue;
    if (tubes.some((t) => topRun(t) >= 3)) continue; // 最初から3個並んでいると簡単すぎる
    if (ballSolve(tubes)) cands.push({ t: tubes, e: ballEase(tubes) });
  }
  cands.sort((a, b) => b.e - a.e); // 易しい順
  return cands[Math.round(pos * (cands.length - 1))].t;
}

// ── ダイナマイト駐車場：C×R マスの駐車場に、長さ2〜3マスのダイナマイトが向き（矢印）つきで並ぶ ──
// タップすると矢印の向きへ走り、前が空いていれば駐車場の外へ出る。ふさがっていればぶつかって戻る（ミス）
// Lv.PARK_BIG_FROM からは太いダイナマイト（2列ぶんの幅、長さ3〜4）も混ざる。前の2列とも空いていないと出られない
/** (x, y) は左上のマス。dir 0:上 1:右 2:下 3:左。wd は太さ（進む向きと直角の幅。省略は1） */
export interface Stick {
  x: number;
  y: number;
  len: number;
  dir: number;
  wd?: number;
}
export const DIRS = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
] as const;
export const PARK_MAX_LV = 30;
export const PARK_BIG_FROM = 11;
/** 駐車場の広さ。練習（Lv.1 は 4×4）のあとの 4×5 から、Lv.25 で幅10、Lv.28 で高さ14 */
export const parkSize = (lv: number) => ({
  C: Math.min(10, 4 + Math.floor((lv - 1) / 4)),
  R: Math.min(14, 5 + Math.floor((lv - 1) / 3)),
});
/** 盤面1枚あたりの太いダイナマイトの本数（Lv.11〜 1本、5レベルごとに1本ずつ増える） */
export const parkBigCount = (lv: number) => (lv < PARK_BIG_FROM ? 0 : 1 + Math.floor((lv - PARK_BIG_FROM) / 5));
/** ダイナマイトが占めるマス */
export const stickCells = (s: Stick) =>
  range(s.len).flatMap((k) => range(s.wd ?? 1).map((j) => (s.dir % 2 ? [s.x + k, s.y + j] : [s.x + j, s.y + k])));
/** 前のマスを順に（駐車場の端まで）。ぶつかる相手がいればその番号と、そこまでのマス数を返す。いなければ hit = -1 */
export function stickPath(s: Stick, all: Stick[], C: number, R: number) {
  const occ = new Map<number, number>();
  all.forEach((o, i) => {
    if (o !== s) for (const [x, y] of stickCells(o)) occ.set(y * C + x, i);
  });
  const [dx, dy] = DIRS[s.dir],
    cells = stickCells(s),
    own = new Set(cells.map(([x, y]) => y * C + x));
  // 先頭の列：1つ前が自分でないマス（太いものは2マス並ぶ）
  const front = cells.filter(([x, y]) => !own.has((y + dy) * C + x + dx) || x + dx < 0 || x + dx >= C);
  for (let gap = 0; ; gap++) {
    const ahead = front.map(([x, y]) => [x + dx * (gap + 1), y + dy * (gap + 1)]);
    const [x, y] = ahead[0];
    if (x < 0 || y < 0 || x >= C || y >= R) return { hit: -1, gap };
    for (const [ax, ay] of ahead) {
      const o = occ.get(ay * C + ax);
      if (o !== undefined) return { hit: o, gap };
    }
  }
}
/** 抜ける順番（どの順でも、抜けるものから抜いていけば全部抜けるか）。全部抜けなければ null
 *  盤面を作る間に何度も呼ぶので、マスの持ち主の表を1つ作って、抜けたマスを消しながら調べる */
export function parkOrder(sticks: Stick[], C: number, R: number): number[] | null {
  const grid = new Int16Array(C * R).fill(-1),
    fronts = sticks.map((s) => {
      const cells = stickCells(s),
        [dx, dy] = DIRS[s.dir];
      return cells.filter(([x, y]) => !cells.some(([ox, oy]) => ox === x + dx && oy === y + dy));
    });
  sticks.forEach((s, i) => {
    for (const [x, y] of stickCells(s)) grid[y * C + x] = i;
  });
  const free = (i: number) => {
    const [dx, dy] = DIRS[sticks[i].dir];
    for (const [fx, fy] of fronts[i])
      for (let x = fx + dx, y = fy + dy; x >= 0 && y >= 0 && x < C && y < R; x += dx, y += dy)
        if (grid[y * C + x] >= 0) return false;
    return true;
  };
  const left = sticks.map((_, i) => i),
    order: number[] = [];
  while (left.length) {
    const k = left.findIndex(free);
    if (k < 0) return null;
    const i = left[k];
    for (const [x, y] of stickCells(sticks[i])) grid[y * C + x] = -1;
    order.push(i);
    left.splice(k, 1);
  }
  return order;
}
/** 盤面の難しさ。free：最初に出られる本数、depth：何段階で全部抜けるか（出られるものを一斉に抜いて数える）、
 *  decoy：前が2マス以上空いているのに、その先でふさがっている（出られそうに見える）本数 */
export function parkStats(sticks: Stick[], C: number, R: number) {
  const first = sticks.map((s) => stickPath(s, sticks, C, R));
  let left = [...sticks],
    depth = 0;
  while (left.length) {
    const out = new Set(left.filter((s) => stickPath(s, left, C, R).hit < 0));
    if (!out.size) return null;
    left = left.filter((s) => !out.has(s));
    depth++;
  }
  return {
    free: first.filter((p) => p.hit < 0).length,
    depth,
    decoy: first.filter((p) => p.hit >= 0 && p.gap >= 2).length,
  };
}
/** Lv の盤面。マスの 60%（Lv.1）〜 85%（Lv.20〜）をダイナマイトで埋める。必ず全部抜ける。
 *  太いダイナマイトを先に置き、残りはふさがる向きを優先して置く（Lv が上がるほど強く）。何枚か作った中から一番難しいものを選ぶ */
export function parkGenerate(lv: number): { C: number; R: number; sticks: Stick[] } {
  // 埋め具合・難しさは Lv.20 で頭打ち。その先は広さと太いダイナマイトで難しくする
  // 練習（Lv.1）のすぐあとは易しめにして、上のレベルほど急に上げる（t は Lv.20 で 1 のまま、序盤だけゆるやか）
  const { C, R } = parkSize(lv),
    t = Math.min(1, (lv - 1) / 19) ** 1.6,
    fill = 0.6 + 0.25 * t;
  const blockFirst = 0.6 + 0.35 * t,
    tries = 3 + Math.round(9 * t),
    nBig = parkBigCount(lv);
  let best: { sticks: Stick[]; score: number } | null = null;
  for (let made = 0; made < tries; ) {
    const sticks: Stick[] = [],
      used = new Set<number>();
    const place = (cands: { x: number; y: number; h: number; len: number; wd: number }[], stop: () => boolean) => {
      for (const { x, y, h, len, wd } of cands) {
        if (stop()) break;
        const cells = stickCells({ x, y, len, wd, dir: h });
        if (cells.some(([cx, cy]) => cx >= C || cy >= R || used.has(cy * C + cx))) continue;
        let dirs = h ? [1, 3] : [0, 2];
        if (Math.random() < 0.5) dirs.reverse();
        // ふさがる向きを先に試す（出られる向きばかりだと、すぐ抜けて簡単になる）
        // 前が2マス以上空いてからふさがる向き（出られそうに見える）を一番に
        const key = (dir: number) => {
          const p = stickPath({ x, y, len, dir, wd }, sticks, C, R);
          return p.hit < 0 ? 0 : p.gap >= 2 ? 2 : 1;
        };
        if (Math.random() < blockFirst) dirs = dirs.sort((a, b) => key(b) - key(a));
        for (const dir of dirs) {
          sticks.push(wd > 1 ? { x, y, len, dir, wd } : { x, y, len, dir });
          if (parkOrder(sticks, C, R)) {
            for (const [cx, cy] of cells) used.add(cy * C + cx);
            break;
          }
          sticks.pop();
        }
      }
    };
    if (nBig)
      place(
        shuffle(
          range(C * R).flatMap((i) =>
            [0, 1].flatMap((h) => [3, 4].map((len) => ({ x: i % C, y: (i / C) | 0, h, len, wd: 2 }))),
          ),
        ),
        () => sticks.length >= nBig,
      );
    if (sticks.length < nBig) continue;
    place(
      shuffle(
        range(C * R).flatMap((i) =>
          [0, 1].flatMap((h) => [2, 2, 3].map((len) => ({ x: i % C, y: (i / C) | 0, h, len, wd: 1 }))),
        ),
      ),
      () => used.size >= C * R * fill,
    );
    if (used.size < C * R * fill * 0.9) continue;
    made++;
    const st = parkStats(sticks, C, R)!,
      score = st.depth * 3 + st.decoy * 3 - st.free * 2;
    if (!best || score > best.score) best = { sticks, score };
  }
  return { C, R, sticks: best!.sticks };
}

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
