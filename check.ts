// node check.ts — 盤面生成の自己チェック
import assert from 'node:assert';
import { distGenerate, distSolve, isConnected, bangLayout, bangDeal, bangAddSpecial, bangFree, bangGenerate, bangSolvable, MATCH, BANG_MAX_LV, KEY, CHEST } from './src/gen.ts';

for (const n of [7, 8, 9, 10]) {
  const t0 = Date.now();
  for (let i = 0; i < 20; i++) {
    const { reg, sol } = distGenerate(n);
    const sols = distSolve(n, reg, 5);
    assert.deepStrictEqual(sols, [sol]);
    assert.strictEqual(new Set(reg).size, n);
    // 各色の領域がひとつながり
    for (let g = 0; g < n; g++) assert(isConnected(n, reg, g));
  }
  console.log(`dist ${n}x${n}: ${(Date.now() - t0) / 20}ms/盤`);
}

// 雀牌BANG：各レベルで、生成時に決めた順番どおりに取れて、トレイ（4マス）が満杯にならずに解ける
for (let lv = 1; lv <= BANG_MAX_LV; lv++) for (let i = 0; i < 100; i++) {
  const { tiles } = bangLayout(lv);
  assert(tiles.length % MATCH === 0 && tiles.length >= 20, 'tiles ' + tiles.length);
  const order = bangDeal(tiles, lv), alive = [...tiles];
  if (i % 2) for (const k of [KEY, CHEST]) { bangAddSpecial(order, k); assert.strictEqual(tiles.filter(t => t.k === k).length, MATCH, '特別なパイは1組ずつ'); } // 半分の盤面は鍵・宝箱パイ入りで確かめる
  let tray: number[] = [];
  for (const t of order) {
    assert(bangFree(t, alive), `Lv${lv}: 順番どおりに取れない`);
    alive.splice(alive.indexOf(t), 1);
    tray = tray.includes(t.k) ? tray.filter(k => k !== t.k) : [...tray, t.k];
    assert(tray.length < 4, `Lv${lv}: トレイが満杯になる`);
  }
  assert.strictEqual(tray.length, 0);
  const per = new Map<number, number>(); for (const t of tiles) per.set(t.k, (per.get(t.k) ?? 0) + 1);
  assert(Math.max(...per.values()) <= 4, `Lv${lv}: 同じ絵柄が5枚以上`);
}
// ひりつき：Lv10〜 は、どう取ってもトレイに2枚ためる場面が来る（1枚ずつでは解けない）
for (const lv of [10, 15, 20]) {
  const t0 = Date.now(), need: Record<number, number> = {};
  for (let i = 0; i < 20; i++) {
    const { tiles, need: n } = bangGenerate(lv, i % 2 ? [] : [KEY, CHEST]);
    assert(n >= 2 && bangSolvable(tiles, 1) === false, `Lv${lv}: 1枚ずつで解けてしまう`);
    need[n] = (need[n] ?? 0) + 1;
  }
  console.log(`bang Lv${lv} ひりつき`, JSON.stringify(need), `${(Date.now() - t0) / 20}ms/盤`);
}
console.log('bang ok');
