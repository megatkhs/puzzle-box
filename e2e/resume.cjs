const { chromium, devices } = require('playwright');
const assert = require('assert');
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const ctx = await b.newContext({ ...devices['iPhone 13'] });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  const U = 'http://localhost:5173/';
  const reopen = async () => { await p.goto('about:blank'); await p.goto(U); };
  const badges = () => p.evaluate(() => [...document.querySelectorAll('[data-go]')].map(b => b.dataset.go + ':' + !b.querySelector('em').hidden).join(' '));
  await p.goto(U); await p.evaluate(() => (localStorage.clear(), ['dist', 'bang'].forEach(k => localStorage.setItem('puzzle-box:seen:' + k, '1')), localStorage.setItem('puzzle-box:items:dist', JSON.stringify({ n: { hint: 999 } })))); await reopen(); // ヒントで解くので多めに持たせる
  console.log('初回バッジ', await badges());

  // ねこ探し：9x9 にして2マス置く → 開き直して同じか
  await p.click('[data-go=dist]'); await p.click('#distSizes button:nth-child(3)');
  await p.click('#distBoard .cell:nth-child(5)'); await p.click('#distBoard .cell:nth-child(5)'); await p.click('#distBoard .cell:nth-child(20)');
  const catSnap = () => p.evaluate(() => [...document.querySelectorAll('#distBoard .cell')].map(c => c.style.backgroundColor + c.textContent).join('|'));
  const c1 = await catSnap(); await reopen();
  console.log('再開後バッジ', await badges());
  await p.click('[data-go=dist]');
  assert.strictEqual(await catSnap(), c1); assert.strictEqual(await p.locator('#distBoard .cell').count(), 81);
  assert.strictEqual(await p.textContent('#distSizes .on'), '9×9');
  console.log('cat: 9x9・ねこと×を含めて同じ盤面で再開 OK');

  // 雀牌BANG：2枚入れる → 開き直し → トレイ・残り同じ。満杯にして開き直すとダイアログ
  await reopen(); await p.click('[data-go=bang]');
  const bangSnap = () => p.evaluate(() => [...document.querySelectorAll('#bangBoard .tile')].map(e => e.textContent + e.className).join('|') + '#' + [...document.querySelectorAll('#tray .tile')].map(e => e.textContent).join(','));
  await p.evaluate(() => { const used = new Set(); for (const e of document.querySelectorAll('#bangBoard .tile:not(.gone):not(.blocked)')) { if (used.size === 2) break; if (used.has(e.textContent)) continue; used.add(e.textContent); e.click(); } });
  const t1 = await bangSnap(); await reopen(); await p.click('[data-go=bang]');
  assert.strictEqual(await bangSnap(), t1); console.log('bang: トレイ', t1.split('#')[1], 'で再開 OK');
  await p.evaluate(async () => { for (let k = 0; k < 40 && document.querySelectorAll('#tray .tile').length < 4; k++) { const n = k => [...document.querySelectorAll('#tray .tile')].filter(e => e.textContent === k).length; const e = [...document.querySelectorAll('#bangBoard .tile:not(.gone):not(.blocked)')].find(e => n(e.textContent) < 1); /* そろって消えない絵柄だけ入れる */ if (!e) break; e.click(); await new Promise(r => setTimeout(r, 30)); } });
  await reopen(); await p.click('[data-go=bang]');
  console.log('bang: 満杯で閉じて再開 →', await p.evaluate(() => document.querySelector('#dlg').open && document.querySelector('#dlgMsg').textContent));
  await p.click('#dlgBtns button:nth-child(1)');
  console.log('bang: 1手戻す後トレイ', await p.locator('#tray .tile').count());

  // ねこ探しをクリア → 保存が消え、バッジも消える
  await reopen(); await p.click('[data-go=dist]');
  for (let i = 0; i < 12 && !(await p.evaluate(() => document.querySelector('#dlg').open)); i++) { await p.click('#distHint'); await p.waitForTimeout(250); }
  console.log('cat クリア後の保存:', await p.evaluate(() => localStorage.getItem('puzzle-box:v1:dist')));
  await reopen(); console.log('最終バッジ', await badges());

  // 壊れた保存データ → 捨てて新しい盤面
  await p.evaluate(() => localStorage.setItem('puzzle-box:v1:bang', '{"C":7,"R":8,"tiles":[[0,0,0,1]],"initK":[1],"gone":[99],"tray":[],"stack":[]}'));
  await reopen(); await p.click('[data-go=bang]');
  const info = await p.textContent('#bangInfo'); console.log('壊れた雀牌BANGデータ →', info);
  assert.notStrictEqual(info, '残り 1 枚');
  console.log('errors:', errs); assert.deepStrictEqual(errs, []);
  await b.close();
})();
