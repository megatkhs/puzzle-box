import { range, rnd, shuffle } from './common.ts';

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
