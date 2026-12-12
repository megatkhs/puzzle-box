import { shuffle, range, bangGenerate, bangFree, MATCH, BANG_MAX_LV, type Tile } from '../gen.ts';
import { makeItems } from '../items.ts';
import { confirmNew, $, div, popup, buzz, flash, TAP, THUD, setFace, tileEl, store, streak, tryResume, must, kv, packTiles, unpackTiles, indexes, pick, CLEAR, innerSize, type Game, type TileRow } from '../ui.ts';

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

  // お助けアイテム：ごほうびは 1手戻す と シャッフル を交互に、たまに両方
  const items = makeItems('bang', { undo: '1手戻す', shuffle: 'シャッフル' },
    turn => Math.random() < .25 ? ['undo', 'shuffle'] : [turn % 2 ? 'shuffle' : 'undo']);
  // 負け（動かした盤面を捨てた・満杯で1手戻せない）：連勝が途切れ、レベルが1つ下がる。2回目以降は何もしない
  function lose() {
    if (!streak.get('bang').playing) return;
    setLv(lv - 1); streak.abandoned('bang'); items.drop();
  }

  // tiles の k は今の絵柄（シャッフル後）、initK は「やり直す」用の最初の絵柄
  interface Save { C: number; R: number; tiles: TileRow[]; initK: number[]; gone: number[]; tray: number[]; stack: number[] }

  function start() {
    lose();
    const L = bangGenerate(lv);
    setup(L.tiles, L.C, L.R, L.tiles.map(t => t.k));
    begin();
    items.plan();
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
      popup(`クリア！ ${c}連勝${up ? ` ・ Lv.${lv} へ` : ''}${items.claim()}`, [['次の盤面', start, 'primary']]);
    }
    else if (tray.length >= TRAY) {
      buzz('error');
      const n = items.count('undo');
      if (n > 0) popup('トレイがいっぱい…', [['あきらめる', defeat], [`1手戻す（残り ${n}）`, undo, 'primary']]);
      else defeat();
    }
  }
  function defeat() {
    const s = streak.get('bang'), was = lv;
    lose();
    const msg = !s.playing ? '' : `\n${s.cur ? `${s.cur}連勝でストップ` : ''}${s.cur && was > lv ? '・' : ''}${was > lv ? `Lv.${lv} に下がります` : ''}`;
    popup(`敗退…${msg}`, [['やり直す', begin], ['新しい盤面', start, 'primary']]);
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
    if (!stack.length || !items.use('undo')) return;
    const t = stack.pop()!;
    tray.splice(tray.indexOf(t), 1); t.alive = true; update();
  }
  function reshuffle() {
    if (busy || !items.use('shuffle')) return;
    const al = aliveTiles(), ks = shuffle(al.map(t => t.k));
    al.forEach((t, i) => { t.k = ks[i]; setFace(t.el, t.k); });
    update();
  }

  $('#bangUndo').onclick = undo;
  $('#bangShuffle').onclick = reshuffle;
  $('#bangRetry').onclick = begin;
  $('#bangNew').onclick = () => confirmNew('bang', start, lv > 1 ? `\nLv.${lv} → Lv.${lv - 1} に下がります` : '');
  return { start, resume, layout };
})();
