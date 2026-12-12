import { shuffle, range, bangGenerate, bangFree, MATCH, BANG_MAX_LV, type Tile } from '../gen.ts';
import { $, div, popup, buzz, flash, TAP, THUD, setFace, tileEl, store, streak, tryResume, must, kv, packTiles, unpackTiles, indexes, pick, CLEAR, innerSize, type Game, type TileRow } from '../ui.ts';

// ── 雀牌BANG（トレイに同じパイが MATCH 枚そろうと消える） ──
type BangTile = Tile & { el: HTMLDivElement; alive: boolean; pop: boolean };
export const Bang: Game = (() => {
  const el = $('#bangBoard'), trayEl = $('#tray');
  const TRAY = 4;
  let tiles: BangTile[] = [], initK: number[] = [], tray: BangTile[] = [], stack: BangTile[] = [];
  let C = 0, R = 0, maxZ = 0, busy = false;
  const aliveTiles = () => tiles.filter(t => t.alive);

  // レベル：クリアで +1、1手でも動かした盤面を捨てたら -1（連勝が途切れるのと同じ条件）
  const levels = kv('puzzle-box:level:');
  let lv = 1;
  function setLv(n: number) {
    lv = Math.min(Math.max(Math.round(n) || 1, 1), BANG_MAX_LV);
    levels.save('bang', lv);
    for (const e of document.querySelectorAll('[data-level=bang]')) e.textContent = `Lv.${lv}`;
  }
  setLv(levels.load<number>('bang') ?? 1);

  // tiles の k は今の絵柄（シャッフル後）、initK は「やり直す」用の最初の絵柄
  interface Save { C: number; R: number; tiles: TileRow[]; initK: number[]; gone: number[]; tray: number[]; stack: number[] }

  function start() {
    if (streak.get('bang').playing) setLv(lv - 1); // 動かした盤面を捨てた
    streak.abandoned('bang');
    const L = bangGenerate(lv);
    setup(L.tiles, L.C, L.R, L.tiles.map(t => t.k));
    begin();
  }
  const resume = () => tryResume<Save>('bang', d => {
    setup(unpackTiles(d.tiles), d.C, d.R, d.initK);
    must(initK.length === tiles.length);
    for (const t of pick(tiles, d.gone)) t.alive = false;
    tray = pick(tiles, d.tray); stack = pick(tiles, d.stack);
    mount();
    check(); // 満杯で閉じていたら同じ画面を出す
  });
  function setup(ts: Tile[], c: number, r: number, ik: number[]) {
    C = c; R = r; initK = ik;
    tiles = ts.map(t => Object.assign(t, { el: div('tile'), alive: true, pop: false }));
    maxZ = Math.max(...tiles.map(t => t.z));
    tray = []; stack = []; busy = false;
  }
  function begin() {
    tray = []; stack = []; busy = false;
    tiles.forEach((t, i) => { t.k = initK[i]; t.alive = true; t.pop = false; });
    mount();
  }
  function mount() {
    for (const t of tiles) {
      t.el = tileEl(t.k);
      t.el.style.zIndex = String(t.z * 1000 + t.y * 20 + t.x);
      t.el.onclick = () => tap(t);
    }
    el.replaceChildren(...tiles.map(t => t.el));
    update(); layout(); // トレイの枠を描いてから盤面の大きさを測る
  }
  function layout() {
    if (!tiles.length) return;
    const { w, h } = innerSize(el.parentElement!);
    const sw = Math.min((w - 16 - 3 * (TRAY - 1)) / TRAY, 54); // トレイの内側の余白 16 とすき間 3px を除いて割る
    trayEl.style.cssText = `--tw:${sw}px;--th:${sw * 1.25}px`;
    const tw = Math.min(w / (C + maxZ * .1 + .2), h / (R * 1.25 + maxZ * .1 + .2)), th = tw * 1.25, d = tw * .1;
    el.style.cssText = `--tw:${tw}px;--th:${th}px;width:${C * tw + maxZ * d + tw * .1}px;height:${R * th + maxZ * d + tw * .1}px`;
    for (const t of tiles) {
      t.el.style.left = t.x * tw / 2 + (maxZ - t.z) * d + 'px';
      t.el.style.top = t.y * th / 2 + (maxZ - t.z) * d + 'px';
    }
  }
  function update() {
    const al = aliveTiles();
    for (const t of tiles) {
      t.el.classList.toggle('gone', !t.alive);
      t.el.classList.toggle('blocked', t.alive && !bangFree(t, al));
    }
    trayEl.replaceChildren(...range(TRAY).map(i => {
      const slot = div('slot'), t = tray[i];
      if (t) { const e = tileEl(t.k); e.classList.add('flat'); if (t.pop) e.classList.add('pop'); slot.append(e); }
      return slot;
    }));
    $('#bangInfo').textContent = `残り ${al.length + tray.length} 枚`;
    // そろったパイが消える演出中（busy）は保存しない。演出のあとの update で保存される
    if (!busy) store.save('bang', {
      C, R, tiles: packTiles(tiles), initK,
      gone: indexes(tiles, tiles.filter(t => !t.alive)),
      tray: indexes(tiles, tray), stack: indexes(tiles, stack),
    } satisfies Save);
  }
  function check() {
    if (!tray.length && !tiles.some(t => t.alive)) {
      store.clear('bang'); buzz(CLEAR);
      const c = streak.won('bang'), up = lv < BANG_MAX_LV;
      setLv(lv + 1);
      popup(`クリア！ ${c}連勝${up ? ` ・ Lv.${lv} へ` : ''}`, [['次の盤面', start, 'primary']]);
    }
    else if (tray.length >= TRAY) { buzz('error'); popup('トレイがいっぱい…', [['1手戻す', undo], ['やり直す', begin], ['新しい盤面', start, 'primary']]); }
  }
  function tap(t: BangTile) {
    if (busy || !t.alive) return;
    if (!bangFree(t, aliveTiles())) { buzz('error'); return flash(t.el, 'no'); }
    t.alive = false;
    streak.played('bang');
    const last = tray.findLastIndex(x => x.k === t.k);
    tray.splice(last < 0 ? tray.length : last + 1, 0, t);
    stack.push(t);
    const same = tray.filter(x => x.k === t.k);
    if (same.length < MATCH) { buzz(TAP); update(); return check(); }
    buzz(THUD);
    same.forEach(x => x.pop = true);
    busy = true; update();
    setTimeout(() => {
      tray = tray.filter(x => !x.pop);
      stack = stack.filter(x => !x.pop);
      same.forEach(x => x.pop = false);
      busy = false; update(); check();
    }, 250);
  }
  function undo() {
    if (busy) return;
    const t = stack.pop(); if (!t) return;
    tray.splice(tray.indexOf(t), 1); t.alive = true; update();
  }
  function reshuffle() {
    const al = aliveTiles(), ks = shuffle(al.map(t => t.k));
    al.forEach((t, i) => { t.k = ks[i]; setFace(t.el, t.k); });
    update();
  }

  $('#bangUndo').onclick = undo;
  $('#bangShuffle').onclick = reshuffle;
  $('#bangRetry').onclick = begin;
  $('#bangNew').onclick = start;
  return { start, resume, layout };
})();
