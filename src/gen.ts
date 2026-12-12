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

export function bangLayout(): { tiles: Tile[]; C: number; R: number } {
  const C = 7, R = 8, tiles: Tile[] = [];
  for (let z = 0; z < 4; z++) {
    const o = z % 2, p = .6 - z * .08;
    for (let j = 0; j < R - o; j++) for (let i = 0; i < Math.ceil((C - o) / 2); i++) {
      if (Math.random() > p) continue;
      const xs = new Set([i, C - o - 1 - i]); // 左右対称
      for (const ii of xs) tiles.push({ x: ii * 2 + o, y: j * 2 + o, z, k: -1 });
    }
  }
  tiles.length -= tiles.length % MATCH;
  return { tiles, C, R };
}

// 逆順に「同時に取れる MATCH 枚」を選んで同じ絵柄を割り当てる → トレイが MATCH 枚以上あれば必ず解ける
export function bangDeal(tiles: Tile[]): boolean {
  const kinds = shuffle(range(34)).slice(0, 10 + rnd(5));
  for (let a = 0; a < 1000; a++) {
    const alive = [...tiles];
    let ok = true;
    while (alive.length) {
      const free = shuffle(alive.filter(t => bangFree(t, alive)));
      if (free.length < MATCH) { ok = false; break; }
      const k = kinds[rnd(kinds.length)];
      for (const t of free.slice(0, MATCH)) { t.k = k; alive.splice(alive.indexOf(t), 1); }
    }
    if (ok) return true;
  }
  return false;
}

export function bangGenerate() {
  for (;;) {
    const L = bangLayout();
    if (bangDeal(L.tiles)) return L;
  }
}
