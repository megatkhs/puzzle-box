// タイトル画面からゲームを開く。別のゲームのタイトルなら、左上の「ほかのゲーム」から開くシートで切り替えてから「はじめる／つづきから」を押す
// ボムスコ（ball）はマップ（ballmap）に入る。遊びかけがあれば盤面まで進む
async function pick(p, id) {
  const open = await p.evaluate(() => document.querySelector('#games').open); // まっさらな起動では、シートが最初から開いている
  if (!open && (await p.getAttribute('#title', 'data-game')) === id) return;
  if (!open) await p.click('#gamesOpen');
  await p.click(`#games [data-pick=${id}]`);
  await p.waitForFunction(() => !document.querySelector('#games').open);
}
async function play(p, id) { await pick(p, id); await p.click('#titleStart'); }
// ゲーム盤面の左上にあるポーズボタンを開いて、中のボタン（#pauseNew / #pauseSettings / #pauseHome / #pauseRestart）を押す
async function pause(p, id, btn) { await p.click(`#${id} [data-pause]`); await p.click(btn); }
module.exports = { pick, play, pause };
