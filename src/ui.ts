import { WebHaptics } from 'web-haptics';
import type { Tile } from './gen.ts';

// index.html にある要素だけを引く。なければ書き間違いなので即落とす
export function $<T extends HTMLElement = HTMLElement>(s: string): T {
  const e = document.querySelector<T>(s);
  if (!e) throw new Error(`要素がありません: ${s}`);
  return e;
}
export const div = (cls: string) => Object.assign(document.createElement('div'), { className: cls });

export type Btn = [label: string, fn?: () => void, cls?: string];
export function popup(msg: string, btns: Btn[]) {
  const dlg = $<HTMLDialogElement>('#dlg');
  $('#dlgMsg').textContent = msg;
  $('#dlgBtns').replaceChildren(...btns.map(([label, fn, cls]) => {
    const b = document.createElement('button');
    b.textContent = label; if (cls) b.className = cls;
    b.onclick = () => { dlg.close(); fn?.(); };
    return b;
  }));
  if (!dlg.open) dlg.showModal();
}
// 上向きに反ったリボン（後ろに折り返した両端・影・帯）と、帯の反りに沿った見出しの文字
const RIBBON = `<svg viewBox="0 0 320 124" aria-hidden="true">
  <path class="rb-tail" d="M58 64 L6 74 L22 98 L8 122 L62 110 Z"/><path class="rb-tail" d="M262 64 L314 74 L298 98 L312 122 L258 110 Z"/>
  <path class="rb-fold" d="M40 58 L58 64 L62 110 L40 102 Z"/><path class="rb-fold" d="M280 58 L262 64 L258 110 L280 102 Z"/>
  <path class="rb-shade" d="M40 62 Q160 14 280 62 L280 106 Q160 58 40 106 Z"/>
  <path class="rb-band" d="M40 56 Q160 8 280 56 L280 100 Q160 52 40 100 Z"/>
  <path id="rb-arc" d="M30 97 Q160 49 290 97" fill="none"/>
  <text text-anchor="middle"><textPath href="#rb-arc" startOffset="50%"></textPath></text>
</svg>`;
// 盤面が終わったとき（クリア・失敗）の表示。盤面は見せたまま、大きな見出しと結果を重ね、ボタンは画面の下に出す
export function result(win: boolean, title: string, lines: string[], btns: Btn[]) {
  const e = $('#result');
  e.classList.toggle('lose', !win);
  const h = document.createElement('h2');
  h.setAttribute('aria-label', title);
  h.innerHTML = RIBBON;
  h.querySelector('textPath')!.textContent = title;
  $('#resultBody').replaceChildren(
    h,
    ...lines.filter(Boolean).map((t, i) => { const l = div('line'); l.textContent = t; l.style.setProperty('--i', String(i)); return l; }),
  );
  $('#resultBtns').replaceChildren(...btns.map(([label, fn, cls]) => {
    const b = document.createElement('button');
    b.textContent = label; if (cls) b.className = cls;
    b.onclick = () => { hideResult(); fn?.(); };
    return b;
  }));
  e.hidden = false;
}
export const hideResult = () => { $('#result').hidden = true; };
// 振動。Android は Vibration API、iPhone はスイッチ部品の裏技に web-haptics が振り分ける
// タップ系は最大の強さで短く鳴らす（弱い強さは細切れ振動になり、Android では感じにくい）。長さは実機の感触で調整する
export const TICK = 10, TAP = 20, THUD = 40; // ms：なぞり1マス / 選ぶ・置く / 消える・人を置く
export const CLEAR = [80, 70, 350]; // クリア：ブ・ブー（振動・休み・振動 ms）
export const haptics = new WebHaptics();
export const buzz = (p: number | number[] | 'error') => { if (settings.haptics === 'on') void haptics.trigger(p, { intensity: 1 }); };
// 盤面の置き場所の、余白を除いた大きさ
export function innerSize(e: HTMLElement) {
  const cs = getComputedStyle(e);
  return { w: e.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), h: e.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) };
}
export const flash = (e: HTMLElement, cls: string) => { e.classList.remove(cls); void e.offsetWidth; e.classList.add(cls); };

// パイの絵柄（k：0〜8 萬子、9〜17 筒子、18〜26 索子、27〜33 東南西北白發中）。白は絵柄なし
const FACES = import.meta.glob<string>('./assets/tiles/*.svg', { eager: true, query: '?url', import: 'default' });
const FILE = [...['Man', 'Pin', 'Sou'].flatMap(s => [1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => s + n)), 'Ton', 'Nan', 'Shaa', 'Pei', '', 'Hatsu', 'Chun'];
export const NAME = [...['萬', '筒', '索'].flatMap(s => [...'一二三四五六七八九'].map(n => n + s)), ...'東南西北白發中'];
export function setFace(e: HTMLElement, k: number) {
  e.dataset.k = String(k);
  e.setAttribute('aria-label', NAME[k]);
  const url = FACES[`./assets/tiles/${FILE[k]}.svg`];
  e.style.setProperty('--face', url ? `url("${url}")` : 'none');
}
export const tileEl = (k: number) => { const e = div('tile'); setFace(e, k); return e; };

export interface Game { start(): void; resume(): boolean; layout(): void }

// ── 端末内（localStorage）への保存 ──
export function kv(prefix: string) {
  return {
    save(id: string, data: unknown) {
      try { localStorage.setItem(prefix + id, JSON.stringify(data)); } catch { /* 容量不足などでは保存しないだけ */ }
    },
    load<T>(id: string): T | null {
      try { return JSON.parse(localStorage.getItem(prefix + id) ?? 'null') as T | null; } catch { return null; }
    },
    clear: (id: string) => localStorage.removeItem(prefix + id),
  };
}
// 設定（端末に保存。決まった値以外が入っていたら初期値を使う）
export interface Settings { edge: 'normal' | 'wide'; haptics: 'on' | 'off' }
const prefs = kv('puzzle-box:');
const saved = prefs.load<Partial<Settings>>('settings') ?? {};
export const settings: Settings = {
  edge: saved.edge === 'normal' ? 'normal' : 'wide',
  haptics: saved.haptics === 'off' ? 'off' : 'on',
};
export const saveSettings = () => prefs.save('settings', settings);

// 盤面の途中保存。保存形式を変えたら v1 を上げる（連勝記録は別の名前なので消えない）
export const store = kv('puzzle-box:v1:');

// ── 連勝記録。1手でも動かした盤面をクリアせずに捨てたら 0 に戻る ──
export interface Streak { cur: number; best: number; playing: boolean }
export const records = kv('puzzle-box:streak:');
export const streak = {
  get: (id: string): Streak => ({ cur: 0, best: 0, playing: false, ...records.load<Streak>(id) }),
  set(id: string, s: Streak) { records.save(id, s); showStreaks(); },
  played(id: string) { const s = streak.get(id); if (!s.playing) streak.set(id, { ...s, playing: true }); },
  won(id: string) {
    const s = streak.get(id), cur = s.cur + 1;
    streak.set(id, { cur, best: Math.max(s.best, cur), playing: false });
    return cur;
  },
  abandoned(id: string) { const s = streak.get(id); if (s.playing) streak.set(id, { ...s, cur: 0, playing: false }); },
};
// 動かした盤面を捨てる前に、連勝が途切れることを知らせる。動かしていなければそのまま進める
export const goHome = () => history.back(); // 左上の ← と同じ

export function confirmNew(id: string, go: () => void, extra = '') {
  const s = streak.get(id);
  if (!s.playing) return go();
  popup(`${s.cur ? `新しい盤面にすると、${s.cur}連勝が途切れます` : 'いまの盤面を捨てて、新しい盤面にします'}${extra}`,
    [['やめる'], ['新しい盤面にする', go, 'primary']]);
}
export function showStreaks() {
  for (const e of document.querySelectorAll<HTMLElement>('[data-streak]')) {
    const { cur, best } = streak.get(e.dataset.streak!);
    e.textContent = cur ? `${cur}連勝中（最高 ${best}）` : best ? `最高 ${best}連勝` : '';
  }
}
// 保存データから復元する。壊れていたら捨てて false（呼び出し側が新しい盤面を作る）
export function tryResume<T>(id: string, restore: (d: T) => void): boolean {
  const d = store.load<T>(id);
  if (!d) return false;
  try { restore(d); return true; } catch { store.clear(id); return false; }
}
export function must(ok: boolean) { if (!ok) throw new Error('保存データが壊れています'); }

export type TileRow = [x: number, y: number, z: number, k: number];
export const packTiles = (ts: Tile[]): TileRow[] => ts.map(t => [t.x, t.y, t.z, t.k]);
export const unpackTiles = (rows: TileRow[]): Tile[] => rows.map(([x, y, z, k]) => ({ x, y, z, k }));
export const indexes = <T>(all: T[], some: T[]) => some.map(t => all.indexOf(t));
export const pick = <T>(all: T[], idx: number[]) => { const r = idx.map(i => all[i]); must(r.every(Boolean)); return r; };
