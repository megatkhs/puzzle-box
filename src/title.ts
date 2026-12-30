import { $, buzz, flash, go, kv, preloadFaces, sfx, store, TAP } from './ui.ts';

// ── タイトル画面とゲーム切り替えのハーフモーダル ──
// 起動したら、最後に遊んだゲームのタイトル画面を開く。左上の「ほかのゲーム」からシートを出して別のゲームに切り替える
export const GAMES = ['dist', 'bang', 'ball', 'park', 'mine', 'cross', 'block'] as const;
export type GameId = (typeof GAMES)[number];
export const GAME_NAMES: Record<GameId, string> = {
  dist: 'BOMB BOOM BANG',
  bang: '雀牌BANG',
  ball: 'ボムスコ',
  park: 'ダイナマイト駐車場',
  mine: 'マインスイーパー',
  cross: 'マインクロス',
  block: 'ブロックバスター',
};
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
// 前の版で遊んでいた人：「ホーム画面が新しくなりました」と吹き出しで知らせる（効果音追加の案内も含める）
// 今のホーム画面で遊んでいた人：右上の「設定」を指して「音が鳴るようになりました」と吹き出しで知らせる
// 遊んだことがあるかは、遊び方を見た・途中の盤面・連勝・最高点・アイテム・統計・設定の保存で見る（レベルとマップは起動しただけで保存されるので見ない）
const seen = kv('puzzle-box:seen:');
const RECORDS = /^puzzle-box:((seen|v1|streak|best|items|treasure|stats):|settings$)/;
let intro: 'new' | 'upgraded' | 'sound' | null =
  prefs.load('last') || seen.load('title')
    ? seen.load('sound')
      ? null
      : 'sound'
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
    seen.save('title', 1);
    seen.save('sound', 1);
  } else if (intro === 'upgraded') {
    showCoach('upgraded');
    seen.save('title', 1);
    seen.save('sound', 1);
  } else {
    showCoach('sound');
    seen.save('sound', 1);
  }
  intro = null;
}
let coachAfterSheet = false;
type CoachKind = 'games' | 'upgraded' | 'sound' | false;
const COACH_COPY: Record<Exclude<CoachKind, false>, { head?: string; body: string; right?: boolean }> = {
  games: { body: 'ここからほかのゲームに切り替えられます' },
  upgraded: {
    head: 'ホーム画面が新しくなりました！',
    body: 'ここからほかのゲームに切り替えられます。効果音も鳴るようになりました（右上の設定で変更できます）',
  },
  sound: {
    head: '音が鳴るようになりました！',
    body: '音量やオフは右上の設定から変えられます',
    right: true,
  },
};
/** 吹き出しを出す・消す */
function showCoach(kind: CoachKind) {
  coach.hidden = !kind;
  screen.classList.toggle('coaching', kind === 'games' || kind === 'upgraded');
  screen.classList.toggle('coaching-sound', kind === 'sound');
  if (!kind) {
    coach.classList.remove('right');
    return;
  }
  const c = COACH_COPY[kind];
  coach.classList.toggle('right', Boolean(c.right));
  const head = $('#titleCoachHead');
  head.hidden = !c.head;
  if (c.head) head.textContent = c.head;
  $('#titleCoachBody').textContent = c.body;
}
$('#titleCoachOk').onclick = () => showCoach(false);
// 設定・きろくボタン自体の onclick を上書きしないよう addEventListener で吹き出しを閉じる
$('#title [data-settings]').addEventListener('click', () => showCoach(false));
$('#title [data-records]')?.addEventListener('click', () => showCoach(false));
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
  if (coachAfterSheet && !screen.hidden) showCoach('games');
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
