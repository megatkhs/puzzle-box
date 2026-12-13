const { chromium, devices } = require('playwright');
const assert = require('assert');
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const p = await (await b.newContext({ ...devices['Pixel 7'] })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  const U = 'http://localhost:5173/';
  const reopen = async () => { await p.goto('about:blank'); await p.goto(U); };
  await p.goto(U); await p.evaluate(() => (localStorage.clear(), ['dist', 'bang'].forEach(k => localStorage.setItem('puzzle-box:seen:' + k, '1')))); await reopen();
  const menuLv = () => p.textContent('#menu [data-level=bang]');
  const headLv = () => p.textContent('#bang [data-level=bang]');
  const tiles = () => p.locator('#bangBoard .tile').count();
  const twoTiles = lv => p.evaluate(lv => { localStorage.setItem('puzzle-box:level:bang', String(lv)); localStorage.setItem('puzzle-box:v1:bang', JSON.stringify({ C: 7, R: 8, tiles: [[0, 0, 0, 5], [4, 0, 0, 5]], gone: [], tray: [], stack: [] })); }, lv);
  const clear = async () => { for (const n of [1, 2]) await p.click(`#bangBoard .tile:nth-child(${n})`); await p.waitForTimeout(1500); return p.evaluate(() => [document.querySelector('#result h2').getAttribute('aria-label'), ...[...document.querySelectorAll('#result .line')].map(e => e.textContent)].join('\n')); };

  assert.strictEqual(await menuLv(), 'Lv.1');
  await p.click('[data-go=bang]'); assert.strictEqual(await headLv(), 'Lv.1');
  const n1 = await tiles(); console.log('Lv.1 の枚数', n1); assert(n1 >= 30 && n1 <= 55); // Lv.1 は 30〜55 枚の形から選ぶ

  // クリアで上がる
  await twoTiles(1); await reopen(); await p.click('[data-go=bang]');
  const m1 = await clear(); console.log('クリア:', m1); assert.match(m1, /Lv\.2 へ/);
  await p.click(':is(#dlgBtns, #resultBtns) button.primary >> visible=true'); assert.strictEqual(await headLv(), 'Lv.2');
  await p.goBack(); assert.strictEqual(await menuLv(), 'Lv.2');

  // 触っていない盤面を引き直しても変わらない／1手動かして捨てると下がる
  await p.click('[data-go=bang]'); await p.click('#bangNew'); assert.strictEqual(await headLv(), 'Lv.2');
  await p.evaluate(() => document.querySelector('#bangBoard .tile:not(.gone):not(.blocked)').click());
  await p.click('#bangNew'); const warn = await p.textContent('#dlgMsg'); console.log('確認:', warn.replace(/\n/g, ' / ')); assert.match(warn, /Lv\.2 → Lv\.1/);
  await p.click(':is(#dlgBtns, #resultBtns) button.primary >> visible=true'); assert.strictEqual(await headLv(), 'Lv.1'); console.log('動かして捨てる: Lv.2 → Lv.1');
  // Lv.1 より下がらない
  await p.evaluate(() => document.querySelector('#bangBoard .tile:not(.gone):not(.blocked)').click());
  await p.click('#bangNew'); await p.click(':is(#dlgBtns, #resultBtns) button.primary >> visible=true'); assert.strictEqual(await headLv(), 'Lv.1');

  // 最高レベルではそれ以上上がらない
  await twoTiles(20); await reopen(); await p.click('[data-go=bang]');
  const m20 = await clear(); console.log('Lv.20 でクリア:', m20); assert(!m20.includes('へ'));
  await p.click(':is(#dlgBtns, #resultBtns) button.primary >> visible=true'); assert.strictEqual(await headLv(), 'Lv.20');
  const n20 = await tiles(); console.log('Lv.20 の枚数', n20); assert(n20 >= 50 && n20 <= 75); // Lv.20 は 50〜75 枚
  console.log('errors:', errs); assert.deepStrictEqual(errs, []);
  await b.close();
})();
