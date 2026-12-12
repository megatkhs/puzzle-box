import './style.css';
import { registerSW } from 'virtual:pwa-register';
import { store, showStreaks, type Game } from './ui.ts';
import { Dist } from './games/dist.ts';
import { Sh } from './games/sh.ts';
import { Tr } from './games/tr.ts';
import { Help } from './help.ts';

registerSW({
  immediate: true,
  // スマホのアプリは裏に残り続けて読み直されないので、表に戻るたびに更新を確かめる
  onRegisteredSW(_url, r) {
    if (r) addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void r.update(); });
  },
});

// ── 画面切り替え ──
const games: Record<string, Game> = { dist: Dist, sh: Sh, tr: Tr }, started = new Set<string>();
let current: Game | null = null;
function show(id: string) {
  document.querySelectorAll<HTMLElement>('.screen').forEach(s => s.hidden = s.id !== id);
  if (id === 'menu') {
    for (const b of document.querySelectorAll<HTMLElement>('[data-go]')) b.querySelector('em')!.hidden = !store.load(b.dataset.go!);
  }
  Help.close();
  current = games[id] ?? null;
  if (current && !started.has(id)) { started.add(id); if (!current.resume()) current.start(); }
  else current?.layout();
  if (current) Help.firstTime(id);
}
showStreaks();
show('menu');
document.querySelectorAll<HTMLElement>('[data-go]').forEach(b => b.onclick = () => { history.pushState(null, ''); show(b.dataset.go!); });
document.querySelectorAll<HTMLElement>('.back').forEach(b => b.onclick = () => history.back());
addEventListener('popstate', () => show('menu'));
addEventListener('resize', () => current?.layout());
