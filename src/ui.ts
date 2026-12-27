import { WebHaptics } from 'web-haptics';
import eraseIcon from './assets/icons/erase.png';
import hintIcon from './assets/icons/hint.png';
import rewindIcon from './assets/icons/rewind.png';
import shuffleIcon from './assets/icons/shuffle.png';
import tossIcon from './assets/icons/toss.png';
import tubeIcon from './assets/icons/tube.png';
import undoIcon from './assets/icons/undo.png';
import type { Tile } from './gen.ts';
import { playSfx, type SfxName, type SfxOptions, setSoundVolume, stopAllSfx } from './sound.ts';

export { type SfxName, type SfxOptions, stopAllSfx };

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
  $('#dlgBtns').replaceChildren(
    ...btns.map(([label, fn, cls]) => {
      const b = document.createElement('button');
      b.textContent = label;
      if (cls) b.className = cls;
      b.onclick = () => {
        dlg.close();
        fn?.();
      };
      return b;
    }),
  );
  if (!dlg.open) dlg.showModal();
}
// ── 結果のリボン。上に反った帯・後ろに折り返した両端と、帯の反りに沿って1文字ずつ置いた見出し ──
// 帯の形（viewBox 0 0 360 140）。文字は TEXT_ARC（二次ベジェ）の上に、弧の長さで等間隔に並べる
const TEXT_ARC = { x0: 30, y0: 108, cx: 180, cy: 70, x1: 330, y1: 108 };
const RIBBON_SHAPES = `
  <g class="rb-tail l"><path class="rb-end" d="M66 74 L32 84 L44 109 L32 134 L66 128 Z"/><path class="rb-fold" d="M50 120 L66 128 L66 112 Z"/></g>
  <g class="rb-tail r"><path class="rb-end" d="M294 74 L328 84 L316 109 L328 134 L294 128 Z"/><path class="rb-fold" d="M310 120 L294 128 L294 112 Z"/></g>
  <path class="rb-band" d="M50 58 Q180 26 310 58 L310 120 Q180 88 50 120 Z"/>`;
const esc = (c: string) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c] ?? c;
export function ribbon(word: string) {
  const { x0, y0, cx, cy, x1, y1 } = TEXT_ARC,
    chars = [...word];
  const fs = Math.min(42, 230 / chars.length),
    adv = fs * 1.06; // 長い言葉は文字を小さく
  const at = (t: number) => {
    const u = 1 - t;
    return [u * u * x0 + 2 * u * t * cx + t * t * x1, u * u * y0 + 2 * u * t * cy + t * t * y1];
  };
  const N = 200,
    pts = Array.from({ length: N + 1 }, (_, k) => at(k / N)),
    len = [0];
  for (let k = 1; k <= N; k++) len.push(len[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
  const first = len[N] / 2 - (adv * (chars.length - 1)) / 2; // 弧の真ん中に寄せる
  const glyphs = chars.map((c, i) => {
    const k = Math.max(
        0,
        len.findIndex((l) => l >= first + i * adv),
      ),
      t = k / N,
      [x, y] = pts[k];
    const deg =
      (Math.atan2(2 * (1 - t) * (cy - y0) + 2 * t * (y1 - cy), 2 * (1 - t) * (cx - x0) + 2 * t * (x1 - cx)) * 180) /
      Math.PI;
    return `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${deg.toFixed(1)})"><text class="rb-ch" style="--i:${i}" font-size="${fs.toFixed(1)}" text-anchor="middle">${esc(c)}</text></g>`;
  });
  return {
    svg: `<svg viewBox="0 0 360 140" aria-hidden="true"><g class="rb-body">${RIBBON_SHAPES}</g>${glyphs.join('')}</svg>`,
    n: chars.length,
  }; // 伸び縮みするのは帯と尾だけ
}
// クリアのほめ言葉（毎回ひとつ）
const PRAISE = ['クリア！', '凄すぎる！', '天才！？！', 'お見事！', '完璧！', 'やったね！'];
export const praise = () => PRAISE[Math.floor(Math.random() * PRAISE.length)];
// 盤面が終わったとき（クリア・失敗）の表示。盤面は見せたまま、大きな見出しと結果を重ね、ボタンは画面の下に出す
// お助けアイテムのアイコン（下のボタンと同じ Fluent Emoji 3D）
export const ITEM_ICON: Record<string, string> = {
  hint: hintIcon,
  undo: undoIcon,
  shuffle: shuffleIcon,
  tube: tubeIcon,
  erase: eraseIcon,
  toss: tossIcon,
  rewind: rewindIcon,
};
// もらったアイテムの表示：アイコン＋名前の札を並べ、少し遅れて「ゲット！」のシールが貼られる
export function giftEl(got: { icon: string; label: string }[]) {
  const e = div('gift');
  e.innerHTML =
    got.map((g) => `<span class="gift-item"><img src="${g.icon}" alt="">${g.label}</span>`).join('') +
    '<b class="get">ゲット！</b>';
  return e;
}

let resultSeq = 0;
export function result(win: boolean, title: string, lines: (string | HTMLElement)[], btns: Btn[]) {
  resultSeq++;
  const e = $('#result');
  e.classList.toggle('lose', !win);
  const h = document.createElement('h2'),
    r = ribbon(title);
  h.setAttribute('aria-label', title);
  h.innerHTML = r.svg;
  e.style.setProperty('--n', String(r.n)); // 文字数。結果の行は文字が出そろってから出す
  $('#resultBody').replaceChildren(
    h,
    ...lines.filter(Boolean).map((t, i) => {
      const l = typeof t === 'string' ? div('line') : t;
      if (typeof t === 'string') l.textContent = t;
      l.style.setProperty('--i', String(i));
      return l;
    }),
  );
  $('#resultBtns').replaceChildren(
    ...btns.map(([label, fn, cls]) => {
      const b = document.createElement('button');
      b.textContent = label;
      if (cls) b.className = cls;
      b.onclick = () => {
        hideResult();
        fn?.();
      };
      return b;
    }),
  );
  e.hidden = false;
}
export const hideResult = () => {
  $('#result').hidden = true;
};
// 振動。Android は Vibration API、iPhone はスイッチ部品の裏技に web-haptics が振り分ける
// タップ系は最大の強さで短く鳴らす（弱い強さは細切れ振動になり、Android では感じにくい）。長さは実機の感触で調整する
export const TICK = 10,
  TAP = 20,
  THUD = 40; // ms：なぞり1マス / 選ぶ・置く / 消える・人を置く
export const CLEAR = [80, 70, 350]; // クリア：ブ・ブー（振動・休み・振動 ms）
export const haptics = new WebHaptics();
export const buzz = (p: number | number[] | 'error') => {
  if (settings.haptics === 'on') void haptics.trigger(p, { intensity: 1 });
};
// 盤面の置き場所の、余白を除いた大きさ
export function innerSize(e: HTMLElement) {
  const cs = getComputedStyle(e);
  return {
    w: e.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight),
    h: e.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom),
  };
}
export const flash = (e: HTMLElement, cls: string) => {
  e.classList.remove(cls);
  void e.offsetWidth;
  e.classList.add(cls);
};

// パイの絵柄（k：0〜8 萬子、9〜17 筒子、18〜26 索子、27〜33 東南西北白發中）。白は絵柄なし
const FACES = import.meta.glob<string>('./assets/tiles/*.{svg,png}', { eager: true, query: '?url', import: 'default' });
const FILE = [
  ...['Man', 'Pin', 'Sou'].flatMap((s) => [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => s + n)),
  'Ton',
  'Nan',
  'Shaa',
  'Pei',
  '',
  'Hatsu',
  'Chun',
  'Key',
  'Chest',
];
export const NAME = [
  ...['萬', '筒', '索'].flatMap((s) => [...'一二三四五六七八九'].map((n) => n + s)),
  ...'東南西北白發中',
  '鍵',
  '宝箱',
];
export function setFace(e: HTMLElement, k: number) {
  e.dataset.k = String(k);
  e.setAttribute('aria-label', NAME[k]);
  const url = faceUrl(k);
  e.style.setProperty('--face', url ? `url("${url}")` : 'none');
}
// 絵柄の画像の URL（鍵は Fluent Emoji の PNG、ほかは SVG）。白は絵がないので undefined
export const faceUrl = (k: number): string | undefined =>
  FACES[`./assets/tiles/${FILE[k]}.svg`] ?? FACES[`./assets/tiles/${FILE[k]}.png`];
export const tileEl = (k: number) => {
  const e = div('tile');
  setFace(e, k);
  return e;
};
// パイ画像を裏で先読み・デコードする（常時保持せず、完了後に参照を手放す）
let facesReady: Promise<void> | null = null;
export function preloadFaces(): Promise<void> {
  if (facesReady) return facesReady;
  facesReady = Promise.all(
    Object.values(FACES).map((url) => {
      const img = new Image();
      img.src = url;
      return img.decode().catch(() => {});
    }),
  ).then(() => {});
  return facesReady;
}

export interface Game {
  start(): void;
  resume(): boolean;
  layout(): void;
  renew(): void;
  restart?(): void;
  sync?(): void;
}

// ── 端末内（localStorage）への保存 ──
export function kv(prefix: string) {
  return {
    save(id: string, data: unknown) {
      try {
        localStorage.setItem(prefix + id, JSON.stringify(data));
      } catch {
        /* 容量不足などでは保存しないだけ */
      }
    },
    load<T>(id: string): T | null {
      try {
        return JSON.parse(localStorage.getItem(prefix + id) ?? 'null') as T | null;
      } catch {
        return null;
      }
    },
    clear: (id: string) => localStorage.removeItem(prefix + id),
  };
}
export type SoundLevel = 'off' | 'low' | 'mid' | 'high';
export const SOUND_VOLUME: Record<SoundLevel, number> = { off: 0, low: 0.45, mid: 0.75, high: 1 };
const isSoundLevel = (v: unknown): v is SoundLevel => v === 'off' || v === 'low' || v === 'mid' || v === 'high';

// 設定（端末に保存。決まった値以外が入っていたら初期値を使う）
export interface Settings {
  edge: 'normal' | 'wide';
  haptics: 'on' | 'off';
  dim: 'on' | 'off';
  sound: SoundLevel;
}
const prefs = kv('puzzle-box:');
const saved = prefs.load<Partial<Settings>>('settings') ?? {};
export const settings: Settings = {
  edge: saved.edge === 'normal' ? 'normal' : 'wide',
  haptics: saved.haptics === 'off' ? 'off' : 'on',
  dim: saved.dim === 'on' ? 'on' : 'off', // 雀牌BANG：Lv.5 からも取れないパイを暗くする
  sound: isSoundLevel(saved.sound) ? saved.sound : 'mid',
};
setSoundVolume(SOUND_VOLUME[settings.sound]);
export const saveSettings = () => prefs.save('settings', settings);
/** 効果音を鳴らす（振動の buzz() とは独立して判定する） */
export const sfx = (name: SfxName, opts?: SfxOptions): boolean => {
  if (settings.sound === 'off') return false;
  return playSfx(name, opts);
};
/** 結果画面がそのまま開いている・対象画面が表示中のときだけ、少し遅らせて効果音を鳴らす（「視差効果を減らす」設定での直前音カット防止） */
export const sfxAfterResult = (screen: HTMLElement, name: SfxName, waitMs: number) => {
  const seq = resultSeq;
  setTimeout(() => {
    if (seq === resultSeq && !screen.hidden && !$('#result').hidden) sfx(name);
  }, waitMs);
};

// 盤面の途中保存。保存形式を変えたら v1 を上げる（連勝記録は別の名前なので消えない）
export const store = kv('puzzle-box:v1:');

// ── 連勝記録。1手でも動かした盤面をクリアせずに捨てたら 0 に戻る ──
export interface Streak {
  cur: number;
  best: number;
  playing: boolean;
}
export const records = kv('puzzle-box:streak:');
export const streak = {
  get: (id: string): Streak => ({ cur: 0, best: 0, playing: false, ...records.load<Streak>(id) }),
  set(id: string, s: Streak) {
    records.save(id, s);
    showStreaks();
  },
  played(id: string) {
    const s = streak.get(id);
    if (!s.playing) streak.set(id, { ...s, playing: true });
  },
  won(id: string, draw = true) {
    const s = streak.get(id),
      cur = s.cur + 1;
    records.save(id, { cur, best: Math.max(s.best, cur), playing: false });
    if (draw) showStreaks();
    return cur;
  },
  abandoned(id: string, draw = true) {
    const s = streak.get(id);
    if (!s.playing) return;
    records.save(id, { ...s, cur: 0, playing: false });
    if (draw) showStreaks();
  },
};
// 動かした盤面を捨てる前に、連勝が途切れることを知らせる。動かしていなければそのまま進める
export const goHome = () => history.back(); // 左上の ← と同じ
/** 画面を進める（← で戻れる） */
export function go(id: string) {
  history.pushState({ screen: id }, '');
  dispatchEvent(new PopStateEvent('popstate'));
}

export function confirmNew(id: string, go: () => void, extra = '') {
  const s = streak.get(id);
  if (!s.playing) return go();
  popup(
    `${s.cur ? `新しい盤面にすると、${s.cur}連勝が途切れます` : 'いまの盤面を捨てて、新しい盤面にします'}${extra}`,
    [['やめる'], ['新しい盤面にする', go, 'primary']],
  );
}
export function showStreaks() {
  for (const e of document.querySelectorAll<HTMLElement>('[data-streak]')) {
    const { cur, best } = streak.get(e.dataset.streak!);
    e.textContent = e.closest('header')
      ? cur
        ? `${cur}連勝`
        : ''
      : cur
        ? `${cur}連勝中（最高 ${best}）`
        : best
          ? `最高 ${best}連勝`
          : '';
  }
}
/** レベル（1〜maxLv）の保存と `[data-level=<id>]` 表示をまとめる */
const levelStore = kv('puzzle-box:level:');
export function makeLevel(id: string, maxLv: number, initial = 1, onShow?: (lv: number) => void) {
  const clamp = (k: number) => Math.min(Math.max(Math.round(k) || 1, 1), maxLv);
  const savedLv = levelStore.load<number>(id);
  let lv = clamp(savedLv ?? initial);
  if (savedLv === null) levelStore.save(id, lv);
  const show = () => {
    for (const e of document.querySelectorAll(`[data-level=${id}]`)) e.textContent = `Lv.${lv}`;
    onShow?.(lv);
  };
  const set = (k: number, draw = true) => {
    lv = clamp(k);
    levelStore.save(id, lv);
    if (draw) show();
  };
  show();
  return { get: () => lv, set, show };
}
/** ハート表示（残りのミス）を描画し、スクリーンリーダー向けの role/aria-label を設定する */
export function renderLives(el: HTMLElement, left: number, total: number) {
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', left > 0 ? `ミスあと${left}回` : 'ミス');
  el.replaceChildren(
    ...Array.from({ length: total }, (_, k) => {
      const i = document.createElement('i');
      i.textContent = '♥';
      i.classList.toggle('lost', k >= left);
      return i;
    }),
  );
  el.classList.toggle('last', left === 1);
}
// 保存データから復元する。壊れていたら捨てて false（呼び出し側が新しい盤面を作る）
export function tryResume<T>(id: string, restore: (d: T) => void): boolean {
  const d = store.load<T>(id);
  if (!d) return false;
  try {
    restore(d);
    return true;
  } catch {
    store.clear(id);
    return false;
  }
}
export function must(ok: boolean) {
  if (!ok) throw new Error('保存データが壊れています');
}

export type TileRow = [x: number, y: number, z: number, k: number];
export const packTiles = (ts: Tile[]): TileRow[] => ts.map((t) => [t.x, t.y, t.z, t.k]);
export const unpackTiles = (rows: TileRow[]): Tile[] => rows.map(([x, y, z, k]) => ({ x, y, z, k }));
export const indexes = <T>(all: T[], some: T[]) => some.map((t) => all.indexOf(t));
export const pick = <T>(all: T[], idx: number[]) => {
  const r = idx.map((i) => all[i]);
  must(r.every(Boolean));
  return r;
};
