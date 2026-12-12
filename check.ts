// node check.ts — 盤面生成の自己チェック
import assert from 'node:assert';
import { distGenerate, distSolve, isConnected, shLayout, shDeal, shuffle, range, trLayout, trDeal } from './src/gen.ts';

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

// 上海：生成時の手順どおりに取れることを再生して確認
for (let i = 0; i < 50; i++) {
  const { tiles } = shLayout();
  const pairs = shuffle([...range(34), ...range(34)]);
  assert(shDeal(tiles, pairs.slice(0, tiles.length / 2)));
  const cnt: Record<number, number> = {}; tiles.forEach(t => cnt[t.k] = (cnt[t.k] || 0) + 1);
  assert(Object.values(cnt).every(v => v % 2 === 0 && v <= 4));
}
console.log('shanghai ok');

for (let i = 0; i < 50; i++) {
  const { tiles } = trLayout();
  assert(tiles.length % 3 === 0 && tiles.length >= 45, 'tiles ' + tiles.length);
  assert(trDeal(tiles));
  const cnt: Record<number, number> = {}; tiles.forEach(t => cnt[t.k] = (cnt[t.k] || 0) + 1);
  assert(Object.values(cnt).every(v => v % 3 === 0));
}
console.log('triple ok');
