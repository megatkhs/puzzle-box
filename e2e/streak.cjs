const { chromium, devices } = require('playwright');
const assert = require('assert');
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  const U = 'http://localhost:5173/';
  const reopen = async () => { await p.goto('about:blank'); await p.goto(U); };
  const menu = id => p.textContent(`#menu [data-go=${id}] .streak`);
  const head = id => p.textContent(`#${id} .streak`);
  const dlg = () => p.evaluate(() => document.querySelector('#dlg').open ? document.querySelector('#dlgMsg').textContent : null);
  const winDist = async () => { for (let i = 0; i < 12 && !(await dlg()); i++) { await p.click('#distHint'); await p.waitForTimeout(220); } return dlg(); };

  await p.goto(U); await p.evaluate(() => (localStorage.clear(), ['dist', 'sh', 'tr'].forEach(k => localStorage.setItem('puzzle-box:seen:' + k, '1')))); await reopen();
  assert.strictEqual(await menu('dist'), ''); console.log('初期: 表示なし');

  await p.click('[data-go=dist]');
  console.log('1勝目:', await winDist()); await p.click('#dlgBtns button');
  console.log('2勝目:', await winDist()); await p.click('#dlgBtns button');
  console.log('見出し:', await head('dist'));
  // 手を付けていない盤面の引き直し・サイズ変更では途切れない
  await p.click('#distNew'); await p.click('#distSizes button:nth-child(1)');
  assert.strictEqual(await head('dist'), '2連勝中（最高 2）'); console.log('未着手で引き直し/サイズ変更 → 2連勝のまま OK');
  // 1手動かして閉じ、開き直してから新しい盤面 → 途切れる
  await p.click('#distBoard .cell:nth-child(1)');
  await reopen(); console.log('メニュー（途中）:', await menu('dist'));
  await p.click('[data-go=dist]'); await p.click('#distNew');
  console.log('1手動かした盤面を捨てた後:', await head('dist'));
  assert.strictEqual(await head('dist'), '最高 2連勝');

  // 3枚揃え：トレイ満杯→1手戻す でも途切れない
  await reopen(); await p.click('[data-go=tr]');
  await p.evaluate(async () => { for (let k = 0; k < 40 && document.querySelectorAll('#tray .tile').length < 7; k++) { const n = k => [...document.querySelectorAll('#tray .tile')].filter(e => e.textContent === k).length; const e = [...document.querySelectorAll('#trBoard .tile:not(.gone):not(.blocked)')].find(e => n(e.textContent) < 2); /* 3枚目にならない限り同じ絵柄も入れる */ if (!e) break; e.click(); await new Promise(r => setTimeout(r, 30)); } });
  console.log('tr 満杯:', await dlg()); await p.click('#dlgBtns button:nth-child(1)');
  const tr = await p.evaluate(() => JSON.parse(localStorage.getItem('puzzle-box:streak:tr')));
  assert.strictEqual(tr.playing, true); console.log('tr 満杯→1手戻す: 記録', JSON.stringify(tr), '（途切れていない）');

  // 上海を最後まで解いて 1連勝
  await reopen(); await p.click('[data-go=sh]');
  const res = await p.evaluate(async () => { const sleep = t => new Promise(r => setTimeout(r, t)); for (let s = 0; s < 300; s++) { const d = document.querySelector('#dlg'); if (d.open) { const m = document.querySelector('#dlgMsg').textContent; if (m.startsWith('クリア')) return m; document.querySelector('#dlgBtns button').click(); await sleep(20); continue; } const f = [...document.querySelectorAll('#shBoard .tile')].filter(e => !e.classList.contains('gone') && !e.classList.contains('blocked')); let done = false; for (let a = 0; a < f.length && !done; a++) for (let c = a + 1; c < f.length && !done; c++) if (f[a].textContent === f[c].textContent) { f[a].click(); f[c].click(); done = true; } await sleep(5); } return 'unfinished'; });
  console.log('sh:', res);
  // 盤面の保存形式を v2 に上げた想定：v1 の盤面だけ消しても連勝は残る
  await p.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('puzzle-box:v1:')).forEach(k => localStorage.removeItem(k)));
  await reopen();
  console.log('盤面保存を消した後のメニュー:', await menu('dist'), '/', await menu('sh'), '/', await menu('tr'));
  await p.click('[data-go=sh]');
  console.log('errors:', errs); assert.deepStrictEqual(errs, []);
  await b.close();
})();
