import { range, shuffle } from './common.ts';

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
