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
import { $, store, showStreaks, type Game, hideResult, go } from './ui.ts';
import { Dist } from './games/dist.ts';
import { Bang } from './games/bang.ts';
import { Ball } from './games/ball.ts';
import { Park } from './games/park.ts';
import { Mine } from './games/mine.ts';
import { Help } from './help.ts';
import './settings.ts';

// 新しい版は待機させておき、「更新する」を押したときだけ切り替える（勝手に再読み込みしない）
const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() { $('#update').hidden = false; },
  // スマホのアプリは裏に残り続けて読み直されないので、表に戻るたびに更新を確かめる
  onRegisteredSW(_url, r) {
    if (r) addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void r.update(); });
  },
});

$('#updateOk').onclick = () => void updateSW(true);
$('#updateLater').onclick = () => { $('#update').hidden = true; };

// 消したゲーム（上海・3枚揃え）の保存データと記録を消す。無ければ何もしない
for (const id of ['sh', 'tr']) for (const p of ['v1:', 'streak:', 'seen:']) localStorage.removeItem('puzzle-box:' + p + id);

// ── 画面切り替え ──
// 今の画面は history.state に持つので、再読み込み（更新）しても同じ画面に戻る
const games: Record<string, Game> = { dist: Dist, bang: Bang, ball: Ball, park: Park, mine: Mine }, started = new Set<string>();
let current: Game | null = null;
function show(id: string) {
  document.querySelectorAll<HTMLElement>('.screen').forEach(s => s.hidden = s.id !== id);
  if (id === 'menu') {
    for (const b of document.querySelectorAll<HTMLElement>('[data-go]')) b.querySelector('em')!.hidden = !store.load(b.dataset.save ?? b.dataset.go!);
  }
  Help.close(); hideResult();
  current = games[id] ?? null;
  // 初めて開いたとき、またはクリア・敗退で盤面の保存が消えていたら、続きを読むか新しい盤面を作る
  if (current && (!started.has(id) || !store.load(id))) { started.add(id); if (!current.resume()) current.start(); }
  else current?.layout();
  if (id === 'ballmap') Ball.map();
  if (current) Help.firstTime(id);
}
const screenInHistory = (): string => history.state?.screen ?? 'menu';
showStreaks();
show(screenInHistory());
document.querySelectorAll<HTMLElement>('[data-go]').forEach(b => b.onclick = () => go(b.dataset.go!));
document.querySelectorAll<HTMLElement>('.back').forEach(b => b.onclick = () => history.back());
addEventListener('popstate', () => show(screenInHistory()));
addEventListener('resize', () => current?.layout());
