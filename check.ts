// node check.ts — 盤面生成の自己チェック
import assert from 'node:assert';
import { distGenerate, distSolve, isConnected, bangLayout, bangDeal, bangFree, MATCH, BANG_MAX_LV, BANG_MIN_TILES } from './src/gen.ts';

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
for (let lv = 1; lv <= BANG_MAX_LV; lv++) for (let i = 0; i < 200; i++) {
  const { tiles } = bangLayout(lv);
  assert(tiles.length % MATCH === 0 && tiles.length >= BANG_MIN_TILES, 'tiles ' + tiles.length);
  const order = bangDeal(tiles, lv), alive = [...tiles];
  let tray: number[] = [];
  for (const t of order) {
    assert(bangFree(t, alive), `Lv${lv}: 順番どおりに取れない`);
    alive.splice(alive.indexOf(t), 1);
    tray = tray.includes(t.k) ? tray.filter(k => k !== t.k) : [...tray, t.k];
    assert(tray.length < 4, `Lv${lv}: トレイが満杯になる`);
  }
  assert.strictEqual(tray.length, 0);
}
console.log('bang ok');
