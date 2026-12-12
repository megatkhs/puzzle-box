// 盤面生成（DOM なし）。check.ts からも使う
export const rnd = (n: number) => Math.random() * n | 0;
export const shuffle = <T>(a: T[]): T[] => { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
export const range = (n: number) => [...Array(n).keys()];

// ── ソーシャルディスタンス（各行・列・色に1人、斜めも隣接禁止） ──
// reg[マス番号] = 色番号、sol[行] = 人のいる列

export function distPlace(n: number): number[] {
  const p: number[] = [], used: boolean[] = [];
  (function bt(r: number): boolean {
    if (r === n) return true;
    for (const c of shuffle(range(n))) {
      if (used[c] || (r && Math.abs(c - p[r - 1]) < 2)) continue;
      used[c] = true; p[r] = c;
      if (bt(r + 1)) return true;
      used[c] = false;
    }
    return false;
  })(0);
  return p;
}

export const nbrs = (n: number, i: number) => {
  const r = i / n | 0, c = i % n, out: number[] = [];
  if (r) out.push(i - n); if (r < n - 1) out.push(i + n);
  if (c) out.push(i - 1); if (c < n - 1) out.push(i + 1);
  return out;
};

// 解を最大 limit 個まで探す
export function distSolve(n: number, reg: number[], limit = 2): number[][] {
  const sols: number[][] = [], col: boolean[] = [], rg: boolean[] = [], p: number[] = [];
  (function bt(r: number) {
    if (r === n) { sols.push([...p]); return; }
    for (let c = 0; c < n && sols.length < limit; c++) {
      const g = reg[r * n + c];
      if (col[c] || rg[g] || (r && Math.abs(c - p[r - 1]) < 2)) continue;
      col[c] = rg[g] = true; p[r] = c; bt(r + 1); col[c] = rg[g] = false;
    }
  })(0);
  return sols;
}

// マス skip を除いた色 g の領域がひとつながりか
export function isConnected(n: number, reg: number[], g: number, skip = -1) {
  const cells = reg.flatMap((v, j) => v === g && j !== skip ? [j] : []);
  const seen = new Set([cells[0]]), st = [cells[0]];
  while (st.length) {
    for (const j of nbrs(n, st.pop()!)) if (j !== skip && reg[j] === g && !seen.has(j)) { seen.add(j); st.push(j); }
  }
  return seen.size === cells.length;
}

export function distGenerate(n: number): { reg: number[]; sol: number[] } {
  for (;;) {
    const sol = distPlace(n), reg: number[] = Array(n * n).fill(-1);
    sol.forEach((c, r) => reg[r * n + c] = r);
    let left = n * n - n;
    while (left) {
      const i = rnd(n * n); if (reg[i] < 0) continue;
      const j = nbrs(n, i)[rnd(4)];
      if (j !== undefined && reg[j] < 0) { reg[j] = reg[i]; left--; }
    }
    // 別解があれば、別解で人がいるマスを隣の色に塗り替えて潰す
    for (let step = 0; step < 200; step++) {
      const sols = distSolve(n, reg);
      if (sols.length === 1) return { reg, sol };
      const alt = sols.find(s => s.some((c, r) => c !== sol[r]));
      if (!alt) break;
      const cand = shuffle(range(n).filter(r => alt[r] !== sol[r]).map(r => r * n + alt[r]));
      let done = false;
      for (const i of cand) {
        const to = shuffle(nbrs(n, i).map(j => reg[j]).filter(g => g !== reg[i]));
        if (to.length && isConnected(n, reg, reg[i], i)) { reg[i] = to[0]; done = true; break; }
      }
      if (!done) break;
    }
  }
}

// ── 麻雀パイ共通 ──
// k は絵柄 0..33（萬子 0-8 / 筒子 9-17 / 索子 18-26 / 字牌 27-33）。配るまでは -1
export interface Tile { x: number; y: number; z: number; k: number }

// 雀牌BANG：半マスずらしで重なる（x, y は半マス単位、同じ層のパイは2ずつ離れて並ぶ）
// 上の層に重なるパイがなく、同じ層の左右の両方がふさがっていなければ取れる
export const MATCH = 2; // 同じパイが何枚そろうと消えるか
export const bangFree = (t: Tile, alive: Tile[]) => {
  const at = (dx: number) => alive.some(u => u.z === t.z && u.y === t.y && u.x === t.x + dx);
  return !alive.some(u => u.z > t.z && Math.abs(u.x - t.x) < 2 && Math.abs(u.y - t.y) < 2) && !(at(-2) && at(2));
};

// レベル（1〜BANG_MAX_LV）ごとの盤面の作り方。上のレベルほど高く積み、ペアの相手が遠くに出る
export const BANG_MAX_LV = 20;
export function bangLevel(lv: number) {
  const t = (Math.min(Math.max(lv, 1), BANG_MAX_LV) - 1) / (BANG_MAX_LV - 1); // 0（Lv1）〜 1（最高）
  const [C, R, layers] = lv <= 4 ? [4, 4, 3] : lv <= 8 ? [4, 4, 4] : lv <= 14 ? [4, 5, 4] : [4, 4, 5];
  return {
    C, R, layers,
    kinds: 12 + Math.round(10 * t), // 使う絵柄の種類
    early: .75 - .65 * t, // ためた札の相手を早めに出す確率（低いほど長くためる＝難しい）
    hold: lv <= 2 ? 1 : lv <= 7 ? 2 : 3, // 解くのにトレイへためる必要がある最大枚数（トレイ4マスより少なく）
  };
}

export const BANG_MIN_TILES = 30; // 運悪く少なすぎる盤面になったら作り直す
export function bangLayout(lv: number): { tiles: Tile[]; C: number; R: number } {
  const { C, R, layers } = bangLevel(lv);
  for (;;) {
    const tiles: Tile[] = [];
    for (let z = 0; z < layers; z++) {
      const o = z % 2, p = .95 - z * .04;
      for (let j = 0; j < R - o; j++) for (let i = 0; i < Math.ceil((C - o) / 2); i++) {
        if (Math.random() > p) continue;
        const xs = new Set([i, C - o - 1 - i]); // 左右対称
        for (const ii of xs) tiles.push({ x: ii * 2 + o, y: j * 2 + o, z, k: -1 });
      }
    }
    tiles.length -= tiles.length % MATCH;
    if (tiles.length >= BANG_MIN_TILES) return { tiles, C, R };
  }
}

// 先に「取る順番」をひとつ決め、その順で取ればトレイに hold 枚までためるだけで解けるように絵柄を割り当てる。
// hold < トレイの枠なので必ず解ける。ペアの相手が後のほうで出るので、トレイの使い方を考える必要がある。
// 返り値の order は解き方の一例（check.ts で確かめる）
export function bangDeal(tiles: Tile[], lv: number): Tile[] {
  const { kinds, early, hold } = bangLevel(lv);
  const alive = [...tiles], order: Tile[] = [];
  while (alive.length) {
    const free = alive.filter(t => bangFree(t, alive)); // 取れるパイは必ずある（一番上の層のパイなど）
    const t = free[rnd(free.length)];
    order.push(t); alive.splice(alive.indexOf(t), 1);
  }
  const pool = shuffle(range(34)).slice(0, kinds);
  const open: Tile[] = []; // 順番どおりに取ったときトレイで相手を待っているパイ
  order.forEach((t, i) => {
    const mustClose = open.length >= hold || order.length - i <= open.length;
    if (open.length && (mustClose || Math.random() < early)) {
      const j = rnd(open.length);
      t.k = open[j].k; open.splice(j, 1);
    } else {
      const used = new Set(open.map(o => o.k)); // 待っている絵柄と同じにすると、そこで消えてしまう
      const ks = pool.filter(k => !used.has(k));
      t.k = ks[rnd(ks.length)]; open.push(t);
    }
  });
  return order;
}

export function bangGenerate(lv: number) {
  const L = bangLayout(lv);
  bangDeal(L.tiles, lv);
  return L;
}
