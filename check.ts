// node check.ts — 盤面生成の自己チェック
import assert from 'node:assert';
import {
  MINE_MAX_LV,
  mineLevel,
  mineGenerate,
  mineSolvable,
  mineNeighbors,
  mineCounts,
  mineFlood,
  mineHint,
  parkGenerate,
  parkOrder,
  parkBigCount,
  parkStats,
  stickCells,
  PARK_MAX_LV,
  ballGenerate,
  ballSolve,
  ballColors,
  ballEase,
  BALL_EMPTY,
  ballCanMove,
  ballDone,
  ballHopeless,
  BALL_CAP,
  BALL_MAX_LV,
  DIST_MAX_LV,
  distLevel,
  distRate,
  distGenerate,
  distSolve,
  isConnected,
  bangLayout,
  bangDeal,
  bangAddSpecial,
  bangFree,
  bangGenerate,
  bangSolvable,
  MATCH,
  BANG_MAX_LV,
  KEY,
  CHEST,
} from './src/gen.ts';

// BOMB BOOM BANG：Lv.1〜DIST_MAX_LV の各サイズ・難易度（1〜4）で一意解・連結・難易度一致を確かめる
let distMiss = 0,
  distTotal = 0;
for (let lv = 1; lv <= DIST_MAX_LV; lv++) {
  const { n, tier } = distLevel(lv);
  const t0 = Date.now(),
    N = n === 10 ? 5 : 10;
  for (let i = 0; i < N; i++) {
    const { reg, sol } = distGenerate(n, tier);
    const sols = distSolve(n, reg, 5);
    assert.deepStrictEqual(sols, [sol]);
    assert.strictEqual(new Set(reg).size, n);
    for (let g = 0; g < n; g++) assert(isConnected(n, reg, g));
    if (distRate(n, reg) !== tier) distMiss++;
    distTotal++;
  }
  if (lv === 1 || lv % 4 === 0 || lv === DIST_MAX_LV || n >= 9)
    console.log(`dist Lv.${lv} (${n}x${n}, tier${tier}): ${((Date.now() - t0) / N).toFixed(1)}ms/盤`);
}
assert(distMiss <= 1, `dist 難易度が一致しない盤面が多すぎる: ${distMiss}/${distTotal}`);
console.log(`dist ok (miss ${distMiss}/${distTotal})`);

// 雀牌BANG：各レベルで、生成時に決めた順番どおりに取れて、トレイ（4マス）が満杯にならずに解ける
for (let lv = 1; lv <= BANG_MAX_LV; lv++)
  for (let i = 0; i < 100; i++) {
    const { tiles } = bangLayout(lv);
    assert(tiles.length % MATCH === 0 && tiles.length >= 16, 'tiles ' + tiles.length);
    const order = bangDeal(tiles, lv),
      alive = [...tiles];
    if (i % 2)
      for (const k of [KEY, CHEST]) {
        bangAddSpecial(order, k);
        assert.strictEqual(tiles.filter((t) => t.k === k).length, MATCH, '特別なパイは1組ずつ');
      } // 半分の盤面は鍵・宝箱パイ入りで確かめる
    let tray: number[] = [];
    for (const t of order) {
      assert(bangFree(t, alive), `Lv${lv}: 順番どおりに取れない`);
      alive.splice(alive.indexOf(t), 1);
      tray = tray.includes(t.k) ? tray.filter((k) => k !== t.k) : [...tray, t.k];
      assert(tray.length < 4, `Lv${lv}: トレイが満杯になる`);
    }
    assert.strictEqual(tray.length, 0);
    const per = new Map<number, number>();
    for (const t of tiles) per.set(t.k, (per.get(t.k) ?? 0) + 1);
    assert(Math.max(...per.values()) <= 4, `Lv${lv}: 同じ絵柄が5枚以上`);
  }
// ひりつき：Lv10〜 は、どう取ってもトレイに2枚ためる場面が来る（1枚ずつでは解けない）
for (const lv of [10, 15, 20]) {
  const t0 = Date.now(),
    need: Record<number, number> = {};
  for (let i = 0; i < 20; i++) {
    const { tiles, need: n } = bangGenerate(lv, i % 2 ? [] : [KEY, CHEST]);
    assert(n >= 2 && bangSolvable(tiles, 1) === false, `Lv${lv}: 1枚ずつで解けてしまう`);
    need[n] = (need[n] ?? 0) + 1;
  }
  console.log(`bang Lv${lv} ひりつき`, JSON.stringify(need), `${(Date.now() - t0) / 20}ms/盤`);
}
console.log('bang ok');

// ボール仕分け：各レベル・各難易度で、色ごとに BALL_CAP 個・空のフラスコが決まった本数・解ける・最初から1色のフラスコがない。解く手順どおりに動かすと全部そろう
assert.strictEqual(ballColors(1), 3);
assert.strictEqual(ballColors(BALL_MAX_LV), 11);
for (let lv = 2; lv <= BALL_MAX_LV; lv++) assert(ballColors(lv) - ballColors(lv - 1) <= 1, '色が一度に2色以上増える');
for (const empty of BALL_EMPTY)
  for (let lv = 1; lv <= BALL_MAX_LV; lv++) {
    const t0 = Date.now(),
      N = empty === 1 && lv > 14 ? 1 : 3; // ゲキムズの色が多い盤面は作るのに時間がかかる
    let moves = 0;
    for (let i = 0; i < N; i++) {
      const tubes = ballGenerate(lv, empty),
        k = ballColors(lv);
      assert.strictEqual(tubes.length, k + empty);
      assert.strictEqual(tubes.filter((t) => !t.length).length, empty);
      for (let c = 0; c < k; c++) assert.strictEqual(tubes.flat().filter((x) => x === c).length, BALL_CAP);
      assert(!tubes.some((t) => t.length && t.every((c) => c === t[0])), `Lv${lv}: 最初から1色のフラスコ`);
      const path = ballSolve(tubes);
      assert(path, `Lv${lv}: 解けない`);
      const ts = tubes.map((t) => [...t]);
      for (const [a, b] of path) {
        const n = ballCanMove(ts, a, b);
        assert(n > 0);
        ts[b].push(...ts[a].splice(ts[a].length - n));
      }
      assert(ballDone(ts));
      moves += path.length;
    }
    if (lv % 4 === 1 || lv === BALL_MAX_LV)
      console.log(
        `ball 空${empty}本 Lv${lv} ${ballColors(lv)}色: ${((Date.now() - t0) / N).toFixed(0)}ms/盤・解く手順 平均${(moves / N).toFixed(0)}手`,
      );
  }
// 同じ色の数が続く段では、後の段ほど難しい盤面を選ぶ（Lv13 と Lv14 は同じ8色。むずかしいで比べる）
{
  let a = 0,
    b = 0;
  for (let i = 0; i < 10; i++) {
    a += ballEase(ballGenerate(13, 2), 40);
    b += ballEase(ballGenerate(14, 2), 40);
  }
  assert.strictEqual(ballColors(13), ballColors(14));
  assert(a > b, `後の段が難しくない ${a} ${b}`);
}
// 見込みなし：手は残っていても、もう1本もそろえられない盤面（Issue #2）。そろえられる盤面・新しい盤面は見込みなしではない
assert(ballHopeless([[0, 2, 1, 2], [1, 2, 1, 0], [0, 1, 2], [0]]), '行き来しかできないのに見込みなしにならない');
// 空のフラスコがあっても、そろえられないものはそろえられない（ロックはせず、ぐるぐる回り始めたら知らせる）
assert(
  ballHopeless([
    [4, 7, 6, 7],
    [3, 6, 9, 2],
    [1, 5, 6, 8],
    [4, 6, 9, 0],
    [1, 3, 4, 9],
    [7, 0, 1, 8],
    [10, 1, 9, 0],
    [10, 2, 2, 8],
    [5, 0, 2, 7],
    [4, 8, 5],
    [10, 5, 3, 10],
    [3],
    [],
  ]),
);
assert(!ballHopeless([[0, 0, 0], [1, 1, 1, 0], [1, 2, 2, 2], [2]]), 'そろえられるのに見込みなしになる');
for (let lv = 1; lv <= BALL_MAX_LV; lv += 4) assert(!ballHopeless(ballGenerate(lv)));
console.log('ball ok');

// ダイナマイト駐車場：重ならず、駐車場からはみ出さず、全部抜ける
for (let lv = 1; lv <= PARK_MAX_LV; lv++) {
  const t0 = Date.now(),
    N = 20;
  let n = 0,
    free = 0,
    depth = 0,
    decoy = 0;
  for (let i = 0; i < N; i++) {
    const { C, R, sticks } = parkGenerate(lv),
      seen = new Set<number>();
    for (const s of sticks)
      for (const [x, y] of stickCells(s)) {
        assert(x >= 0 && y >= 0 && x < C && y < R);
        assert(!seen.has(y * C + x), '重なり');
        seen.add(y * C + x);
      }
    assert(parkOrder(sticks, C, R), `Lv${lv}: 全部は抜けない`);
    assert.strictEqual(sticks.filter((s) => s.wd === 2).length, parkBigCount(lv), `Lv${lv}: 太いダイナマイトの本数`);
    n += sticks.length;
    const st = parkStats(sticks, C, R)!;
    free += st.free / sticks.length;
    depth += st.depth;
    decoy += st.decoy;
  }
  if (lv % 4 === 1 || lv >= 20)
    console.log(
      `park Lv${lv}: ${(n / N).toFixed(0)}本 最初に出られる${((free / N) * 100).toFixed(0)}% ${(depth / N).toFixed(1)}段階 出られそうで出られない${(decoy / N).toFixed(1)}本 ${((Date.now() - t0) / N).toFixed(0)}ms/盤`,
    );
}
console.log('park ok');

// マインスイーパー：Lv.1〜MINE_MAX_LV で初手3×3安全、爆弾数一致、重複なし、論理だけ（tier指定）で100%解ける
for (let lv = 1; lv <= MINE_MAX_LV; lv++) {
  const { cols, rows, total, tier } = mineLevel(lv);
  const t0 = Date.now(),
    N = 15;
  for (let i = 0; i < N; i++) {
    const first = i % 3 === 0 ? 0 : i % 3 === 1 ? (rows >> 1) * cols + (cols >> 1) : cols * rows - 1;
    const mines = mineGenerate(cols, rows, total, first, tier);
    assert.strictEqual(mines.length, total);
    assert.strictEqual(new Set(mines).size, total);
    const excl = new Set([first, ...mineNeighbors(cols, rows, first)]);
    for (const m of mines) {
      assert(m >= 0 && m < cols * rows);
      assert(!excl.has(m), '初手3×3に爆弾');
    }
    const counts = mineCounts(cols, rows, mines);
    assert.strictEqual(counts[first], 0, '初手が0ではない');
    assert(mineSolvable(cols, rows, mines, first, tier), `Lv.${lv}: tier${tier}で解けない`);
    // ヒントが初手オープン後に正しい手（爆弾に open しない・安全に flag しない）を返す
    const st = new Array<number>(cols * rows).fill(0);
    for (const j of mineFlood(cols, rows, counts, first)) st[j] = 1;
    const h = mineHint(cols, rows, mines, st, total);
    assert(h, `Lv.${lv}: ヒントが返らない`);
    if (h.kind === 'open') assert(!mines.includes(h.i), 'ヒントが爆弾を開けようとした');
    else assert(mines.includes(h.i), 'ヒントが安全マスに旗を立てようとした');
  }
  if (lv === 1 || lv % 5 === 0 || lv === MINE_MAX_LV)
    console.log(`mine Lv.${lv} (${cols}×${rows}, ${total}個, tier${tier}): ${((Date.now() - t0) / N).toFixed(1)}ms/盤`);
}
console.log('mine ok');
