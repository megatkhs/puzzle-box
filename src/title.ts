import { $, buzz, flash, go, kv, preloadFaces, sfx, store, TAP } from './ui.ts';

// ── タイトル画面とゲーム切り替えのハーフモーダル ──
// 起動したら、最後に遊んだゲームのタイトル画面を開く。左上の「ほかのゲーム」からシートを出して別のゲームに切り替える
export const GAMES = ['dist', 'bang', 'ball', 'park', 'mine', 'cross', 'block'] as const;
export type GameId = (typeof GAMES)[number];
const isGame = (g: unknown): g is GameId => GAMES.includes(g as GameId);
const prefs = kv('puzzle-box:');

/** 最後に遊んだゲーム。まだ記録がなければ（この版に更新した直後など）遊びかけのゲーム、それもなければ一番上のゲーム */
export function lastGame(): GameId {
  const g = prefs.load<string>('last');
  return isGame(g) ? g : (GAMES.find((id) => store.load(id)) ?? GAMES[0]);
}
/** 画面の id からゲームを引く（ボムスコはマップもボムスコ）。ゲームの画面でなければ null */
export function gameOf(screen: string): GameId | null {
  const g = screen === 'ballmap' ? 'ball' : screen;
  return isGame(g) ? g : null;
}
/** ゲームの画面を開いたときに呼ぶ。次に起動したとき、このゲームのタイトルが開く */
export const played = (g: GameId) => prefs.save('last', g);

const screen = $('#title'),
  sheet = $<HTMLDialogElement>('#games'),
  start = $('#titleStart'),
  coach = $('#titleCoach');

// ── 初めてタイトル画面に来たとき（一度だけ） ──
// まっさらな人：「遊びたいゲームを選んでください」とシートを開き、閉じたら左上の「ほかのゲーム」を吹き出しで知らせる
// 前の版で遊んでいた人：「ホーム画面が新しくなりました」と吹き出しで知らせる
// 遊んだことがあるかは、遊び方を見た・途中の盤面・連勝・最高点・アイテム・設定の保存で見る（レベルとマップは起動しただけで保存されるので見ない）
const seen = kv('puzzle-box:seen:');
const RECORDS = /^puzzle-box:((seen|v1|streak|best|items|treasure):|settings$)/;
let intro: 'new' | 'upgraded' | null =
  prefs.load('last') || seen.load('title')
    ? null
    : Object.keys(localStorage).some((k) => RECORDS.test(k))
      ? 'upgraded'
      : 'new';
/** タイトル画面を出したあとに呼ぶ。初回だけ案内を出す */
export function titleIntro() {
  if (!intro) return;
  if (intro === 'new') {
    $('#gamesTitle').textContent = '遊びたいゲームを選んでください';
    sheet.classList.add('first');
    coachAfterSheet = true;
    openSheet();
  } else showCoach(true, true);
  intro = null;
  seen.save('title', 1);
}
let coachAfterSheet = false;
/** 吹き出しを出す・消す。upgraded なら「ホーム画面が新しくなりました！」の見出しもつける */
function showCoach(on: boolean, upgraded = false) {
  coach.hidden = !on;
  screen.classList.toggle('coaching', on);
  $('#titleCoachHead').hidden = !upgraded;
}
$('#titleCoachOk').onclick = () => showCoach(false);
let shown: GameId = lastGame();

/** タイトル画面を g のゲームで描く。anim なら切り替えの演出をつける */
export function renderTitle(g: GameId, anim = false) {
  shown = g;
  if (g === 'bang') void preloadFaces();
  screen.dataset.game = g;
  for (const c of screen.querySelectorAll<HTMLElement>('.title-card')) {
    c.hidden = c.dataset.game !== g;
    if (anim && !c.hidden) flash(c, 'enter');
    else c.classList.remove('enter'); // 戻ってきたときなどは演出しない
  }
  start.textContent = store.load(g) ? 'つづきから' : 'はじめる';
  $('#titleHelp').dataset.help = g;
  for (const b of sheet.querySelectorAll<HTMLElement>('[data-pick]')) {
    b.classList.toggle('current', b.dataset.pick === g);
    b.setAttribute('aria-current', String(b.dataset.pick === g));
    b.querySelector('em')!.hidden = !store.load(b.dataset.pick!);
  }
}

start.onclick = () => {
  showCoach(false);
  if (shown !== 'ball') go(shown);
  else {
    // ボムスコはマップから入る。遊びかけがあれば、マップを挟んで盤面まで進める（← でマップに戻れる）
    go('ballmap');
    if (store.load('ball')) go('ball');
  }
  // 画面遷移（show() の stopAllSfx）で切られないよう、遷移のあとに鳴らす。go() は同期なのでユーザー操作の文脈は保たれる
  sfx('tap');
};

// ── ハーフモーダル ──
function openSheet() {
  if (sheet.open) return;
  sheet.classList.remove('leaving');
  sheet.style.translate = '';
  sheet.showModal();
  sheet.focus(); // 最初のタイルにフォーカスの枠が出ないよう、シート自体にフォーカスを置く
}
/** シートを閉じる。now なら演出なしですぐ閉じる（画面が切り替わるとき） */
export function closeSheet(now = false) {
  if (!sheet.open) return;
  if (now || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    sheet.classList.remove('leaving');
    sheet.close();
    return;
  }
  sheet.classList.add('leaving');
}
sheet.addEventListener('animationend', (e) => {
  if (e.target === sheet && sheet.classList.contains('leaving')) {
    sheet.classList.remove('leaving');
    sheet.style.translate = '';
    sheet.close();
  }
});
// 初回のシートを閉じたら（えらんでも、えらばずに閉じても）、ここから切り替えられると知らせる
sheet.addEventListener('close', () => {
  $('#gamesTitle').textContent = 'ゲームをえらぶ';
  sheet.classList.remove('first');
  if (coachAfterSheet && !screen.hidden) showCoach(true);
  coachAfterSheet = false;
});
sheet.addEventListener('cancel', (e) => {
  e.preventDefault();
  closeSheet();
}); // Esc でも下へ引っ込める
sheet.onclick = (e) => {
  if (e.target === sheet) closeSheet();
}; // 暗いところ（シートの外）を押したら閉じる

for (const b of sheet.querySelectorAll<HTMLElement>('[data-pick]'))
  b.onclick = () => {
    const g = b.dataset.pick as GameId;
    buzz(TAP);
    sfx('tap');
    closeSheet();
    if (g === shown) return;
    // 再読み込みしても、選んだゲームのタイトルのままにする
    history.replaceState({ ...history.state, screen: 'title', game: g }, '');
    renderTitle(g, true);
  };

// 左上の「ほかのゲーム」でシートを出す
$('#gamesOpen').onclick = () => {
  showCoach(false);
  openSheet();
};

// シートの上の取っ手：下へなぞると指についてきて、離したときに十分下げていれば閉じる
const head = sheet.querySelector<HTMLElement>('.games-head')!;
let dragY: number | null = null,
  dy = 0;
head.onpointerdown = (e) => {
  dragY = e.clientY;
  dy = 0;
  head.setPointerCapture(e.pointerId);
  sheet.style.transition = 'none';
};
head.onpointermove = (e) => {
  if (dragY === null) return;
  dy = Math.max(0, e.clientY - dragY);
  sheet.style.translate = `0 ${dy}px`;
};
head.onpointerup = head.onpointercancel = () => {
  if (dragY === null) return;
  dragY = null;
  sheet.style.transition = '';
  if (dy > 80) closeSheet();
  else sheet.style.translate = '';
};
