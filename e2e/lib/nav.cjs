const fs = require('fs');
const { chromium } = require('playwright');
// 環境に応じて Chrome または Chromium で起動する（Linux の既定パスを確認し、見つからない環境〈macOS 等〉では Playwright 同梱版 Chromium にフォールバック）
function launch() {
  if (fs.existsSync('/opt/google/chrome/chrome')) return chromium.launch({ channel: 'chrome' });
  if (fs.existsSync('/usr/bin/chromium')) return chromium.launch({ executablePath: '/usr/bin/chromium' });
  return chromium.launch();
}
// タイトル画面からゲームを開く。別のゲームのタイトルなら、左上の「ほかのゲーム」から開くシートで切り替えてから「はじめる／つづきから」を押す
// ボムスコ（ball）はマップ（ballmap）に入る。遊びかけがあれば盤面まで進む
async function pick(p, id) {
  const open = await p.evaluate(() => document.querySelector('#games').open); // まっさらな起動では、シートが最初から開いている
  if (!open && (await p.getAttribute('#title', 'data-game')) === id) return;
  if (!open) await p.click('#gamesOpen');
  await p.click(`#games [data-pick=${id}]`);
  await p.waitForFunction(() => !document.querySelector('#games').open);
}
async function play(p, id) {
  await pick(p, id);
  await p.click('#titleStart');
}
// ゲーム盤面の左上にあるポーズボタンを開いて、中のボタン（#pauseNew / #pauseSettings / #pauseHome / #pauseRestart）を押す
async function pause(p, id, btn) {
  await p.click(`#${id} [data-pause]`);
  await p.click(btn);
}
module.exports = { launch, pick, play, pause };
