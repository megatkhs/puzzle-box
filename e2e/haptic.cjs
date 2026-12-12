const { chromium, devices } = require('playwright');
const assert = require('assert');
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const ctx = await b.newContext({ ...devices['Pixel 7'] });
  await ctx.addInitScript(() => { window.__v = []; navigator.vibrate = p => (window.__v.push(JSON.stringify(p)), true); });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:5173/'); await p.evaluate(() => (localStorage.clear(), ['dist', 'sh', 'tr'].forEach(k => localStorage.setItem('puzzle-box:seen:' + k, '1')))); await p.reload();
  const take = () => p.evaluate(() => window.__v.splice(0).length);
  const last = () => p.evaluate(() => { const v = window.__v.splice(0); return v.length ? v.at(-1) : null; });
  const out = {};
  // ソーシャルディスタンス 8x8
  await p.click('[data-go=dist]'); await p.click('#distSizes button:nth-child(2)'); await take();
  const tap = async i => { await p.tap(`#distBoard .cell:nth-child(${i + 1})`); await p.waitForTimeout(350); return last(); };
  out['× を付ける'] = await tap(0);
  out['× を消す'] = await tap(0);
  await p.tap('#distBoard .cell:nth-child(3)'); out['2回タップで😊'] = await (async () => { await p.tap('#distBoard .cell:nth-child(3)'); await p.waitForTimeout(350); return last(); })();
  await p.tap('#distBoard .cell:nth-child(12)'); await p.tap('#distBoard .cell:nth-child(12)'); await p.waitForTimeout(350);
  out['隣に😊（違反）'] = await last();
  const c = async i => { const r = await p.locator(`#distBoard .cell:nth-child(${i + 1})`).boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
  const [x0, y0] = await c(56), [x1, y1] = await c(63);
  await p.mouse.move(x0, y0); await p.mouse.down(); await p.mouse.move(x1, y1, { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(350);
  out['なぞって8マス塗る（回数）'] = await take();
  // 正解をそのまま置いてクリア
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('puzzle-box:v1:dist')); s.st = s.sol.map((c, r) => 0); localStorage.setItem('puzzle-box:v1:dist', JSON.stringify(s)); });
  await p.goBack(); await p.reload(); await p.click('[data-go=dist]'); await take();
  const sol = await p.evaluate(() => JSON.parse(localStorage.getItem('puzzle-box:v1:dist')).sol);
  for (let r = 0; r < 8; r++) { const s = `#distBoard .cell:nth-child(${r * 8 + sol[r] + 1})`; await p.tap(s); await p.tap(s); await p.waitForTimeout(350); }
  out['最後の1人でクリア'] = await last();
  await p.click('#dlgBtns button'); await p.goBack();
  // 上海
  await p.click('[data-go=sh]'); await take();
  const pair = await p.evaluate(() => { const ts = [...document.querySelectorAll('#shBoard .tile:not(.gone):not(.blocked)')]; for (const a of ts) for (const b of ts) if (a !== b && a.textContent === b.textContent) return [ts.indexOf(a), ts.indexOf(b)]; });
  const free = i => p.locator('#shBoard .tile:not(.gone):not(.blocked)').nth(i);
  const ea = await free(pair[0]).elementHandle(), eb = await free(pair[1]).elementHandle();
  await ea.click(); out['上海: 1枚選ぶ'] = await last();
  await eb.click(); out['上海: 2枚消える'] = await last();
  await p.evaluate(() => document.querySelector('#shBoard .tile.blocked').click()); out['上海: 暗いパイ'] = await last();
  await p.goBack();
  // 3枚揃え
  await p.click('[data-go=tr]'); await take();
  const one = await p.locator('#trBoard .tile:not(.gone):not(.blocked)').first().elementHandle();
  await one.click(); out['3枚: トレイへ'] = await last();
  await p.evaluate(() => document.querySelector('#trBoard .tile.blocked').click()); out['3枚: 暗いパイ'] = await last();
  await p.evaluate(async () => { for (let k = 0; k < 40 && document.querySelectorAll('#tray .tile').length < 7; k++) { const inTray = new Set([...document.querySelectorAll('#tray .tile')].map(e => e.textContent)); const e = [...document.querySelectorAll('#trBoard .tile:not(.gone):not(.blocked)')].find(e => !inTray.has(e.textContent)); if (!e) break; e.click(); await new Promise(r => setTimeout(r, 30)); } });
  out['3枚: 満杯'] = await last();
  for (const [k, v] of Object.entries(out)) console.log(k.padEnd(16, '　'), v);
  const ERR = '[18,2,18,42,18,2,18,42,18,2,18,2]', SUCCESS = '[10,10,5,65,40]';
  assert.deepStrictEqual(out, {
    '× を付ける': '[20]', '× を消す': '[20]', '2回タップで😊': '[40]', '隣に😊（違反）': ERR, 'なぞって8マス塗る（回数）': 7,
    '最後の1人でクリア': SUCCESS, '上海: 1枚選ぶ': '[20]', '上海: 2枚消える': '[40]', '上海: 暗いパイ': ERR,
    '3枚: トレイへ': '[20]', '3枚: 暗いパイ': ERR, '3枚: 満杯': ERR,
  });
  console.log('errors:', errs); assert.deepStrictEqual(errs, []);
  await b.close();
})();
