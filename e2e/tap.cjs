const { chromium, devices } = require('playwright');
const assert = require('assert');
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const ctx = await b.newContext({ ...devices['iPhone 13'] });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:5173/'); await p.evaluate(() => (localStorage.clear(), ['dist', 'sh', 'tr'].forEach(k => localStorage.setItem('puzzle-box:seen:' + k, '1')))); await p.reload();
  await p.click('[data-go=dist]'); await p.click('#distSizes button:nth-child(2)'); // 8x8
  const cell = i => p.evaluate(i => { const e = document.querySelectorAll('#distBoard .cell')[i]; return e.querySelector('img') ? '😊' : e.classList.contains('x') ? '×' : '空'; }, i);
  const row = r => p.evaluate(r => [...document.querySelectorAll('#distBoard .cell')].slice(r * 8, r * 8 + 8).map(e => e.querySelector('img') ? 'P' : e.classList.contains('x') ? 'x' : '.').join(''), r);
  const tap = i => p.tap(`#distBoard .cell:nth-child(${i + 1})`);
  const slow = () => p.waitForTimeout(400);
  const seq = async (i, plan) => { const out = [await cell(i)]; for (const s of plan) { if (s === 'slow') { await slow(); continue; } await tap(i); out.push(await cell(i)); } return out.join(' → '); };

  console.log('ゆっくりタップ×3   :', await seq(0, ['t', 'slow', 't', 'slow', 't']));
  await slow();
  console.log('素早く2回         :', await seq(2, ['t', 't']));
  await slow();
  console.log('😊をタップ        :', await seq(2, ['t']));
  await slow(); await tap(4); await slow();
  console.log('×を素早く2回      :', await seq(4, ['t', 't']));
  await slow();
  console.log('素早く3回         :', await seq(6, ['t', 't', 't']));

  // なぞり：行1を空きから塗る（途中に😊）、次に×から始めて消す
  await slow(); await tap(11); await tap(11); await slow(); // (1,3) に😊
  const c = async i => { const r = await p.locator(`#distBoard .cell:nth-child(${i + 1})`).boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
  const drag = async (a, z) => { const [x0, y0] = await c(a), [x1, y1] = await c(z); await p.mouse.move(x0, y0); await p.mouse.down(); await p.mouse.move(x1, y1, { steps: 4 }); await p.mouse.up(); };
  await drag(8, 15); const painted = await row(1);
  await slow(); await drag(9, 13); const erased = await row(1);
  console.log('行1を空きからなぞる:', painted, '→ (1,1)の×からなぞる:', erased);
  assert.strictEqual(painted, 'xxxPxxxx'); assert.strictEqual(erased, 'x..P..xx');
  console.log('errors:', errs); assert.deepStrictEqual(errs, []);
  await b.close();
})();
