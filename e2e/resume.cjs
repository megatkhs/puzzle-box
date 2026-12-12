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
  await p.goto(U); await p.evaluate(() => (localStorage.clear(), ['dist', 'sh', 'tr'].forEach(k => localStorage.setItem('puzzle-box:seen:' + k, '1')))); await reopen();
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

  // 上海：2組消す → 開き直し → 同じ残り枚数、1手戻すが効く
  await reopen(); await p.click('[data-go=sh]');
  for (let r = 0; r < 2; r++) {
    const [a, c] = await p.evaluate(() => { const els = [...document.querySelectorAll('#shBoard .tile')]; const f = els.map((e, i) => [e, i]).filter(([e]) => !e.classList.contains('gone') && !e.classList.contains('blocked')); for (let a = 0; a < f.length; a++) for (let b = a + 1; b < f.length; b++) if (f[a][0].textContent === f[b][0].textContent) return [f[a][1] + 1, f[b][1] + 1]; });
    await p.click(`#shBoard .tile:nth-child(${a})`); await p.click(`#shBoard .tile:nth-child(${c})`);
  }
  const shSnap = () => p.evaluate(() => [...document.querySelectorAll('#shBoard .tile')].map(e => e.textContent + e.className + e.style.left).join('|'));
  const s1 = await shSnap(), i1 = await p.textContent('#shInfo');
  await reopen(); await p.click('[data-go=sh]');
  assert.strictEqual(await p.textContent('#shInfo'), i1); assert.strictEqual(await shSnap(), s1);
  await p.click('#shUndo'); console.log('sh:', i1, '→ 再開OK → 1手戻す後', await p.textContent('#shInfo'));

  // 3枚揃え：2枚入れる → 開き直し → トレイ・残り同じ。満杯にして開き直すとダイアログ
  await reopen(); await p.click('[data-go=tr]');
  const trSnap = () => p.evaluate(() => [...document.querySelectorAll('#trBoard .tile')].map(e => e.textContent + e.className).join('|') + '#' + [...document.querySelectorAll('#tray .tile')].map(e => e.textContent).join(','));
  await p.evaluate(() => { const used = new Set(); for (const e of document.querySelectorAll('#trBoard .tile:not(.gone):not(.blocked)')) { if (used.size === 2) break; if (used.has(e.textContent)) continue; used.add(e.textContent); e.click(); } });
  const t1 = await trSnap(); await reopen(); await p.click('[data-go=tr]');
  assert.strictEqual(await trSnap(), t1); console.log('tr: トレイ', t1.split('#')[1], 'で再開 OK');
  await p.evaluate(async () => { for (let k = 0; k < 40 && document.querySelectorAll('#tray .tile').length < 7; k++) { const n = k => [...document.querySelectorAll('#tray .tile')].filter(e => e.textContent === k).length; const e = [...document.querySelectorAll('#trBoard .tile:not(.gone):not(.blocked)')].find(e => n(e.textContent) < 2); /* 3枚目にならない限り同じ絵柄も入れる */ if (!e) break; e.click(); await new Promise(r => setTimeout(r, 30)); } });
  await reopen(); await p.click('[data-go=tr]');
  console.log('tr: 満杯で閉じて再開 →', await p.evaluate(() => document.querySelector('#dlg').open && document.querySelector('#dlgMsg').textContent));
  await p.click('#dlgBtns button:nth-child(1)');
  console.log('tr: 1手戻す後トレイ', await p.locator('#tray .tile').count());

  // ねこ探しをクリア → 保存が消え、バッジも消える
  await reopen(); await p.click('[data-go=dist]');
  for (let i = 0; i < 12 && !(await p.evaluate(() => document.querySelector('#dlg').open)); i++) { await p.click('#distHint'); await p.waitForTimeout(250); }
  console.log('cat クリア後の保存:', await p.evaluate(() => localStorage.getItem('puzzle-box:v1:dist')));
  await reopen(); console.log('最終バッジ', await badges());

  // 壊れた保存データ → 捨てて新しい盤面
  await p.evaluate(() => localStorage.setItem('puzzle-box:v1:sh', '{"W":8,"H":7,"tiles":[[0,0,0,1]],"gone":[99],"hist":[]}'));
  await reopen(); await p.click('[data-go=sh]');
  console.log('壊れた上海データ →', await p.textContent('#shInfo'));
  console.log('errors:', errs); assert.deepStrictEqual(errs, []);
  await b.close();
})();
