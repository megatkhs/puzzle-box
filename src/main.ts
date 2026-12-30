// フォント（どれも SIL Open Font License 1.1。ライセンス文は public/licenses/ に同梱）
// UI は M PLUS Rounded 1c。演出の文字は英数字が Baloo 2、日本語が Mochiy Pop One。
// 文字の範囲ごとに分かれたファイルなので、画面に出た文字の分だけ読み込まれる
import '@fontsource/m-plus-rounded-1c/400.css';
import '@fontsource/m-plus-rounded-1c/500.css';
import '@fontsource/m-plus-rounded-1c/700.css';
import '@fontsource/m-plus-rounded-1c/800.css';
import '@fontsource/m-plus-rounded-1c/900.css';
import '@fontsource/baloo-2/latin-800.css';
import '@fontsource/mochiy-pop-one/400.css';
import './style.css';
import { registerSW } from 'virtual:pwa-register';
import { Ball } from './games/ball.ts';
import { Bang } from './games/bang.ts';
import { Block } from './games/block.ts';
import { Cross } from './games/cross.ts';
import { Dist } from './games/dist.ts';
import { Mine } from './games/mine.ts';
import { Park } from './games/park.ts';
import { Help } from './help.ts';
import { renderRecords } from './records.ts';
import { openSettings } from './settings.ts';
import { closeSheet, GAME_NAMES, gameOf, lastGame, played, renderTitle, titleIntro } from './title.ts';
import { $, type Game, go, hideResult, showStreaks, stopAllSfx, store } from './ui.ts';

// 新しい版は待機させておき、「更新する」を押したときだけ切り替える（勝手に再読み込みしない）
let reg: ServiceWorkerRegistration | undefined,
  needRefresh = false;
const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    needRefresh = true;
    $('#update').hidden = false;
    showUpdate();
  },
  // スマホのアプリは裏に残り続けて読み直されないので、表に戻るたびに更新を確かめる
  onRegisteredSW(_url, r) {
    reg = r;
    if (r)
      addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') void r.update();
      });
  },
});

// 設定の「アップデート」：押すとその場で新しい版を探す。見つかればボタンが「更新する」に変わる
const check = $<HTMLButtonElement>('#updateCheck'),
  updateState = $('#updateState');
function showUpdate(msg = '') {
  check.textContent = needRefresh ? '更新する' : '確認する';
  check.classList.toggle('primary', needRefresh);
  updateState.textContent = needRefresh ? '新しい版があります' : msg;
}
check.onclick = async () => {
  if (needRefresh) return void updateSW(true);
  if (!reg) return showUpdate('この環境では確認できません'); // 開発サーバーなど、Service Worker がないとき
  check.disabled = true;
  showUpdate('確認中…');
  try {
    await reg.update();
    // 見つかったら入れ終わる（待機に入る）まで待つ。待機に入ると onNeedRefresh が呼ばれる
    const sw = reg.installing;
    if (sw && sw.state === 'installing')
      await new Promise<void>((ok) => {
        const done = () => {
          clearTimeout(timer);
          sw.removeEventListener('statechange', onState);
          ok();
        };
        const onState = () => {
          if (sw.state !== 'installing') done();
        };
        const timer = setTimeout(done, 15000);
        sw.addEventListener('statechange', onState);
        if (sw.state !== 'installing') done();
      });
    if (sw?.state === 'redundant' || sw?.state === 'installing')
      showUpdate('確認できませんでした。通信できる場所でもう一度お試しください');
    else {
      if (reg.waiting) needRefresh = true;
      showUpdate('最新の版です');
    }
  } catch {
    showUpdate('確認できませんでした。通信できる場所でもう一度お試しください');
  }
  check.disabled = false;
};
$('#updateOk').onclick = () => void updateSW(true);
$('#updateLater').onclick = () => {
  $('#update').hidden = true;
};

// 消したゲーム（上海・3枚揃え）の保存データと記録を消す。無ければ何もしない
for (const id of ['sh', 'tr'])
  for (const p of ['v1:', 'streak:', 'seen:']) localStorage.removeItem('puzzle-box:' + p + id);

// ── 画面切り替え ──
// 今の画面は history.state に持つので、再読み込み（更新）しても同じ画面に戻る
const games: Record<string, Game> = {
    dist: Dist,
    bang: Bang,
    ball: Ball,
    park: Park,
    mine: Mine,
    cross: Cross,
    block: Block,
  },
  started = new Set<string>();
let current: Game | null = null;
function show(id: string) {
  if (!document.getElementById(id)?.classList.contains('screen')) id = 'title'; // 以前の版のメニュー（menu）などはタイトルに読み替える
  stopAllSfx(0.02);
  document.querySelectorAll<HTMLElement>('.screen').forEach((s) => (s.hidden = s.id !== id));
  if (id === 'title') {
    showStreaks();
    for (const x of Object.values(games)) x.sync?.();
    renderTitle(gameOf(history.state?.game ?? '') ?? lastGame());
  }
  if (id === 'records') renderRecords();
  const g = gameOf(id);
  if (g) played(g);
  Help.close();
  hideResult();
  closeSheet(true);
  if (pauseDlg.open) pauseDlg.close();
  const crossFree = document.querySelector<HTMLDialogElement>('#crossFree');
  if (crossFree?.open) crossFree.close();
  if (id === 'title') titleIntro();
  current = games[id] ?? null;
  // 初めて開いたとき、またはクリア・敗退で盤面の保存が消えていたら、続きを読むか新しい盤面を作る
  if (current && (!started.has(id) || !store.load(id))) {
    started.add(id);
    if (!current.resume()) current.start();
  } else current?.layout();
  if (id === 'ballmap') Ball.map();
  if (current) Help.firstTime(id);
}
// ── ポーズシート（各ゲーム盤面の左上 ⏸ から開く） ──
const pauseDlg = $<HTMLDialogElement>('#pause');
function openPause() {
  if (!current) return;
  const id = screenInHistory();
  const g = gameOf(id);
  $('#pauseGame').textContent = g ? GAME_NAMES[g] : '';
  $('#pauseRestart').hidden = !current.restart;
  $('#pauseHome').textContent = id === 'ball' ? 'マップへ戻る' : 'タイトルへ戻る';
  pauseDlg.showModal();
  pauseDlg.focus();
}
for (const b of document.querySelectorAll<HTMLElement>('[data-pause]')) b.onclick = openPause;
$('#pauseResume').onclick = () => pauseDlg.close();
$('#pauseNew').onclick = () => {
  pauseDlg.close();
  current?.renew();
};
$('#pauseRestart').onclick = () => {
  pauseDlg.close();
  current?.restart?.();
};
$('#pauseSettings').onclick = () => {
  pauseDlg.close();
  openSettings();
};
$('#pauseHome').onclick = () => {
  pauseDlg.close();
  history.back();
};
pauseDlg.onclick = (e) => {
  if (e.target === pauseDlg) pauseDlg.close();
};

const screenInHistory = (): string => history.state?.screen ?? 'title';
showStreaks();
show(screenInHistory());
document.querySelectorAll<HTMLElement>('.back').forEach((b) => (b.onclick = () => history.back()));
document.querySelectorAll<HTMLElement>('[data-records]').forEach(
  (b) =>
    (b.onclick = () => {
      if (screenInHistory() !== 'records') go('records');
    }),
);
addEventListener('popstate', () => show(screenInHistory()));
addEventListener('resize', () => current?.layout());
