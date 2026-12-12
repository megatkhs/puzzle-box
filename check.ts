// node check.ts — 盤面生成の自己チェック
import assert from 'node:assert';
import { distGenerate, distSolve, isConnected, bangLayout, bangDeal, MATCH } from './src/gen.ts';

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

// 雀牌BANG：生成時の手順どおりに取れて、各絵柄が MATCH 枚ずつの倍数

for (let i = 0; i < 50; i++) {
  const { tiles } = bangLayout();
  assert(tiles.length % MATCH === 0 && tiles.length >= 45, 'tiles ' + tiles.length);
  assert(bangDeal(tiles));
  const cnt: Record<number, number> = {}; tiles.forEach(t => cnt[t.k] = (cnt[t.k] || 0) + 1);
  assert(Object.values(cnt).every(v => v % MATCH === 0));
}
console.log('bang ok');
