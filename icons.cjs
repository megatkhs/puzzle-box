// ホーム画面のアイコンを作る：node icons.cjs
// 「ばくだんばこ」：開いた箱から、火のついた爆弾が飛び出している絵。ステージング（public/pwa-dev）は右上に「開発」のリボンを付ける
const { chromium } = require('playwright');
const fs = require('fs');

const data = (f, type) => `data:${type};base64,` + fs.readFileSync(`${__dirname}/src/assets/${f}`).toString('base64');
const bomb = data('icon-bomb.png', 'image/png'); // Fluent Emoji 3D の元の大きさ（256px）
const html = (dev) => `<!doctype html><meta charset="utf-8"><style>
body { margin: 0; }
.icon { width: 512px; height: 512px; background: radial-gradient(circle at 50% 38%, #fff6df, #f3ede2 60%); position: relative; overflow: hidden; }
.bomb { position: absolute; left: 100px; top: 46px; width: 316px; rotate: -10deg; filter: drop-shadow(0 10px 14px #3b334640); }
/* 箱：奥のふた → 爆弾 → 手前の箱とふた の順に重ねて、爆弾が箱の中から出ているように見せる */
.back { position: absolute; left: 92px; top: 300px; width: 328px; height: 40px; background: #b8814e; border-radius: 10px 10px 0 0; }
.box { position: absolute; left: 82px; top: 320px; width: 348px; height: 150px; border-radius: 14px 14px 22px 22px;
  background: linear-gradient(#e5ac70, #d08f52); box-shadow: inset 0 -10px 0 #0001, 0 10px 18px #3b334630; }
.box::after { content: ''; position: absolute; left: 50%; top: 0; bottom: 0; width: 56px; translate: -50% 0; background: #f3dcb0; opacity: .75; } /* ガムテープ */
.flap { position: absolute; top: 292px; width: 150px; height: 56px; background: linear-gradient(#efbd84, #dc9c5e); border-radius: 10px; box-shadow: 0 4px 8px #3b334628; }
.flap.l { left: 30px; rotate: -24deg; transform-origin: 100% 100%; }
.flap.r { right: 30px; rotate: 24deg; transform-origin: 0 100%; }
.ribbon { position: absolute; right: -98px; top: 78px; width: 420px; rotate: 45deg; padding: 10px 0; text-align: center;
  background: #2f62c4; color: #fff; font: 700 48px/1 "Hiragino Sans", sans-serif; letter-spacing: 8px; box-shadow: 0 6px 12px #3b334640; }
</style><div class="icon">
  <div class="back"></div>
  <img class="bomb" src="${bomb}">
  <div class="box"></div><div class="flap l"></div><div class="flap r"></div>
  ${dev ? '<div class="ribbon">開発</div>' : ''}
</div>`;

(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  for (const [dir, dev] of [
    ['pwa', false],
    ['pwa-dev', true],
  ]) {
    for (const n of [180, 192, 512]) {
      const p = await b.newPage({ viewport: { width: 512, height: 512 }, deviceScaleFactor: n / 512 });
      await p.setContent(html(dev));
      await p.evaluate(() => document.fonts.ready);
      await p.screenshot({ path: `${__dirname}/public/${dir}/icon-${n}.png` });
      await p.close();
    }
  }
  await b.close();
})();
