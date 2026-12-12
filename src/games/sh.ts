import { key, shGenerate, shDeal, shFree, type Tile } from '../gen.ts';
import { $, popup, buzz, flash, TICK, TAP, THUD, setFace, tileEl, store, streak, tryResume, packTiles, unpackTiles, indexes, pick, CLEAR, type Game, type TileRow } from '../ui.ts';

// ── 上海 ──
type ShTile = Tile & { el: HTMLDivElement };
export const Sh: Game = (() => {
  const el = $('#shBoard');
  let tiles: ShTile[] = [], alive = new Map<string, ShTile>(), sel: ShTile | null = null, hist: ShTile[][] = [];
  let W = 0, H = 0, maxZ = 0;
  const k3 = (t: Tile) => key(t.x, t.y, t.z);
  const freeTiles = () => [...alive.values()].filter(t => shFree(t, alive));
  const pairsOf = (fr: ShTile[]) => fr.flatMap((a, i) => fr.slice(i + 1).filter(b => b.k === a.k).map(b => [a, b]));

  interface Save { W: number; H: number; tiles: TileRow[]; gone: number[]; hist: number[][] }

  function start() {
    streak.abandoned('sh');
    const L = shGenerate();
    setup(L.tiles, L.W, L.H, [], []);
  }
  const resume = () => tryResume<Save>('sh', d => setup(unpackTiles(d.tiles), d.W, d.H, d.gone, d.hist));
  function setup(ts: Tile[], w: number, h: number, gone: number[], histIdx: number[][]) {
    W = w; H = h;
    tiles = ts.map(t => Object.assign(t, { el: tileEl(t.k) }));
    for (const t of tiles) {
      t.el.style.zIndex = String(t.z * 1000 + t.y * 20 + t.x);
      t.el.onclick = () => tap(t);
    }
    maxZ = Math.max(...tiles.map(t => t.z));
    const goneSet = new Set(pick(tiles, gone));
    alive = new Map(tiles.filter(t => !goneSet.has(t)).map(t => [k3(t), t]));
    sel = null; hist = histIdx.map(p => pick(tiles, p));
    el.replaceChildren(...tiles.map(t => t.el));
    layout(); update();
  }
  function layout() {
    if (!tiles.length) return;
    const s = el.parentElement!, w = s.clientWidth, h = s.clientHeight;
    const tw = Math.min(w / (W + maxZ * .12 + .2), h / (H * 1.3 + maxZ * .12 + .2)), th = tw * 1.3, d = tw * .12;
    el.style.cssText = `--tw:${tw}px;--th:${th}px;width:${W * tw + maxZ * d + tw * .1}px;height:${H * th + maxZ * d + tw * .1}px`;
    for (const t of tiles) {
      t.el.style.left = t.x * tw + (maxZ - t.z) * d + 'px';
      t.el.style.top = t.y * th + (maxZ - t.z) * d + 'px';
    }
  }
  function update() {
    for (const t of tiles) {
      const on = alive.has(k3(t));
      t.el.classList.toggle('gone', !on);
      t.el.classList.toggle('blocked', on && !shFree(t, alive));
      t.el.classList.toggle('sel', t === sel);
    }
    const moves = pairsOf(freeTiles()).length;
    $('#shInfo').textContent = `残り ${alive.size} 枚・取れる組 ${moves}`;
    if (!alive.size) { store.clear('sh'); buzz(CLEAR); return popup(`クリア！ ${streak.won('sh')}連勝`, [['次の盤面', start, 'primary']]); }
    store.save('sh', {
      W, H, tiles: packTiles(tiles),
      gone: indexes(tiles, tiles.filter(t => !alive.has(k3(t)))),
      hist: hist.map(p => indexes(tiles, p)),
    } satisfies Save);
    if (!moves) popup('取れる組がなくなりました', [['シャッフル', reshuffle, 'primary'], ['1手戻す', undo]]);
  }
  function tap(t: ShTile) {
    if (!alive.has(k3(t))) return;
    if (!shFree(t, alive)) { buzz('error'); return flash(t.el, 'no'); }
    if (sel === t) { sel = null; buzz(TICK); }
    else if (sel && sel.k === t.k) { alive.delete(k3(sel)); alive.delete(k3(t)); hist.push([sel, t]); sel = null; streak.played('sh'); buzz(THUD); }
    else { sel = t; buzz(TAP); }
    update();
  }
  function undo() {
    const p = hist.pop(); if (!p) return;
    p.forEach(t => alive.set(k3(t), t)); sel = null; update();
  }
  function hint() {
    pairsOf(freeTiles())[0]?.forEach(t => flash(t.el, 'hint'));
  }
  // 残っているパイの絵柄だけを、必ず解ける並びに配り直す
  function reshuffle() {
    const rest = [...alive.values()], cnt = new Map<number, number>();
    rest.forEach(t => cnt.set(t.k, (cnt.get(t.k) ?? 0) + 1));
    const pk = [...cnt].flatMap(([k, v]) => Array<number>(v / 2).fill(k));
    if (!shDeal(rest, pk)) return popup('この配置はもう解けません', [['新しい盤面', start, 'primary']]);
    rest.forEach(t => setFace(t.el, t.k));
    hist = []; sel = null; update();
  }

  $('#shUndo').onclick = undo;
  $('#shHint').onclick = hint;
  $('#shShuffle').onclick = reshuffle;
  $('#shNew').onclick = start;
  return { start, resume, layout };
})();
