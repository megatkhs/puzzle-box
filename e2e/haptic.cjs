const { devices } = require('playwright');
const assert = require('assert');
const { launch, play } = require('./lib/nav.cjs');
(async () => {
  const b = await launch();
  const ctx = await b.newContext({ ...devices['Pixel 7'] });
  await ctx.addInitScript(() => {
    window.__v = [];
    navigator.vibrate = (p) => (window.__v.push(JSON.stringify(p)), true);
  });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:5173/');
  await p.evaluate(
    () => (localStorage.clear(), ['dist', 'bang'].forEach((k) => localStorage.setItem('puzzle-box:seen:' + k, '1'))),
  );
  await p.reload();
  const take = () => p.evaluate(() => window.__v.splice(0).length);
  const last = () =>
    p.evaluate(() => {
      const v = window.__v.splice(0);
      return v.length ? v.at(-1) : null;
    });
  const out = {};
  // ソーシャルディスタンス 8x8
  await play(p, 'dist'); // 遊び方を見た人（前の版で遊んだ人）は Lv.7 の 8×8 から
  const setSol = async (pos) => {
    await p.evaluate((pos) => {
      const s = JSON.parse(localStorage.getItem('puzzle-box:v1:dist'));
      for (const [r, c] of Object.entries(pos)) s.sol[r] = c;
      localStorage.setItem('puzzle-box:v1:dist', JSON.stringify(s));
    }, pos);
    await p.reload();
    await p.waitForTimeout(300);
  }; // 人を置く場所を正解にしておく（ミスにならないように）
  const origSol = await p.evaluate(() => JSON.parse(localStorage.getItem('puzzle-box:v1:dist')).sol);
  await setSol({ 0: 2, 1: 6 });
  await take(); // 2行目は隣のマス(列3)が偶然正解にならないよう、離れた列を正解にしておく
  const tap = async (i) => {
    await p.tap(`#distBoard .cell:nth-child(${i + 1})`);
    await p.waitForTimeout(350);
    return last();
  };
  out['× を付ける'] = await tap(0);
  out['× を消す'] = await tap(0);
  await p.tap('#distBoard .cell:nth-child(3)');
  out['2回タップで😊'] = await (async () => {
    await p.tap('#distBoard .cell:nth-child(3)');
    await p.waitForTimeout(350);
    return last();
  })();
  await p.tap('#distBoard .cell:nth-child(12)');
  await p.tap('#distBoard .cell:nth-child(12)');
  await p.waitForTimeout(600); // ミスは困った顔を見せてから×になる
  out['隣に😊（違反）'] = await last();
  const c = async (i) => {
    const r = await p.locator(`#distBoard .cell:nth-child(${i + 1})`).boundingBox();
    return [r.x + r.width / 2, r.y + r.height / 2];
  };
  const [x0, y0] = await c(56),
    [x1, y1] = await c(63);
  await p.mouse.move(x0, y0);
  await p.mouse.down();
  await p.mouse.move(x1, y1, { steps: 8 });
  await p.mouse.up();
  await p.waitForTimeout(350);
  out['なぞって8マス塗る（回数）'] = await take();
  // 正解をそのまま置いてクリア
  await p.evaluate((sol0) => {
    const s = JSON.parse(localStorage.getItem('puzzle-box:v1:dist'));
    s.st = s.st.map(() => 0);
    s.sol = sol0;
    s.miss = 0;
    localStorage.setItem('puzzle-box:v1:dist', JSON.stringify(s));
  }, origSol);
  await p.goBack();
  await p.reload();
  await play(p, 'dist');
  await take();
  const sol = await p.evaluate(() => JSON.parse(localStorage.getItem('puzzle-box:v1:dist')).sol);
  for (let r = 0; r < 8; r++) {
    const s = `#distBoard .cell:nth-child(${r * 8 + sol[r] + 1})`;
    await p.tap(s);
    await p.tap(s);
    await p.waitForTimeout(350);
  }
  out['最後の1人でクリア'] = await last();
  await p.click(':is(#dlgBtns, #resultBtns) button.primary >> visible=true');
  await p.goBack();
  // 雀牌BANG
  await play(p, 'bang');
  await take();
  const one = await p.locator('#bangBoard .tile:not(.gone):not(.blocked)').first().elementHandle();
  await one.click();
  out['BANG: トレイへ'] = await last();
  await p.evaluate(() => document.querySelector('#bangBoard .tile.blocked').click());
  out['BANG: 暗いパイ'] = await last();
  await p.evaluate(async () => {
    for (let k = 0; k < 40 && document.querySelectorAll('#tray .tile').length < 4; k++) {
      const inTray = new Set([...document.querySelectorAll('#tray .tile')].map((e) => e.dataset.k));
      const e = [...document.querySelectorAll('#bangBoard .tile:not(.gone):not(.blocked)')].find(
        (e) => !inTray.has(e.dataset.k),
      );
      if (!e) break;
      e.click();
      await new Promise((r) => setTimeout(r, 30));
    }
  });
  await p.waitForTimeout(400);
  out['BANG: 満杯'] = await last(); // 満杯の振動は、牌がトレイへ飛び終わってから
  for (const [k, v] of Object.entries(out)) console.log(k.padEnd(16, '　'), v);
  const ERR = '[18,2,18,42,18,2,18,42,18,2,18,2]',
    SUCCESS = '[80,70,350]';
  assert.deepStrictEqual(out, {
    '× を付ける': '[20]',
    '× を消す': '[20]',
    '2回タップで😊': '[40]',
    '隣に😊（違反）': ERR,
    'なぞって8マス塗る（回数）': 7,
    最後の1人でクリア: SUCCESS,
    'BANG: トレイへ': '[20]',
    'BANG: 暗いパイ': ERR,
    'BANG: 満杯': ERR,
  });
  console.log('errors:', errs);
  assert.deepStrictEqual(errs, []);
  await b.close();
})();
