import { shuffle, range, bangGenerate, bangFree, MATCH, BANG_MAX_LV, KEY, type Tile } from '../gen.ts';
import { makeItems } from '../items.ts';
import { praise, result, goHome, confirmNew, $, div, popup, buzz, flash, TAP, THUD, setFace, tileEl, store, streak, tryResume, kv, packTiles, unpackTiles, indexes, pick, CLEAR, innerSize, type Game, type TileRow } from '../ui.ts';

// 宝箱と鍵の絵（左上の持ち物と、開封の演出）
const CHEST_ICON = '<svg viewBox="0 0 32 28" aria-label="宝箱"><path d="M3 12h26v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" fill="#a8652e"/><path d="M3 12a13 9 0 0 1 26 0Z" fill="#c47b3a"/><path d="M3 12h26v4H3ZM14 12h4v15h-4Z" fill="#f2b632"/><rect x="13" y="14" width="6" height="6" rx="1" fill="#8a5a00"/></svg>';
const KEY_ICON = '<svg viewBox="0 0 32 28" aria-label="鍵"><g fill="#f2b632" stroke="#8a5a00" stroke-width="1.5"><path fill-rule="evenodd" d="M10 4a7 7 0 1 1 0 14a7 7 0 1 1 0-14Zm0 4a3 3 0 1 0 0 6a3 3 0 1 0 0-6Z"/><path d="M15 9.5h14v3h-3v4h-3v-4h-2v3h-3v-3h-3Z"/></g></svg>';
const CHEST_BIG = '<svg class="chest-big" viewBox="0 0 120 110" aria-hidden="true"><g class="body"><path d="M10 50h100v48a6 6 0 0 1-6 6H16a6 6 0 0 1-6-6Z" fill="#a8652e"/><path d="M10 50h100v10H10ZM52 50h16v54H52Z" fill="#f2b632"/><rect x="50" y="56" width="20" height="18" rx="3" fill="#8a5a00"/></g><g class="lid"><path d="M10 50a50 34 0 0 1 100 0Z" fill="#c47b3a"/><path d="M10 50a50 34 0 0 1 100 0h-8a42 28 0 0 0-84 0Z" fill="#f2b632"/><path d="M52 17h16v33H52Z" fill="#f2b632"/></g></svg>';

// ── 雀牌BANG（トレイに同じパイが MATCH 枚そろうと消える） ──
type BangTile = Tile & { el: HTMLDivElement; alive: boolean; pop: boolean };
export const Bang: Game = (() => {
  const el = $('#bangBoard'), trayEl = $('#tray');
  const TRAY = 4;
  const HINT_UNTIL = 4; // このレベルまでは、取れない牌を暗くして教える
  let tiles: BangTile[] = [], tray: BangTile[] = [], stack: BangTile[] = [];
  let C = 0, R = 0, maxZ = 0, busy = false;
  const aliveTiles = () => tiles.filter(t => t.alive);
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  // 演出の長さ（ms）。牌がトレイへ飛ぶ・そろった2枚がぶつかる
  const FLY = 230, HIT = 300;
  let trayEls = new Map<BangTile, HTMLElement>(); // トレイに今描いている牌の要素
  // コンボ：そろえるたびに +1、取れない牌をタップしたら 0。盤面ごとに 0 から
  let combo = 0;
  // 宝箱チャレンジ：新しい盤面の約 1/5 で発生。ペアの 9 割のコンボに届いたら宝箱を1つ
  // done は 0 挑戦中・1 成功・-1 失敗（残りを全部そろえても届かなくなった）
  const CHEST_RATE = 1 / 5, CHEST_SHARE = .9;
  type Chest = { need: number; done: 0 | 1 | -1 } | null;
  let chest: Chest = null;
  const chestEl = $('#bangChest');
  function showChest(fresh = false) {
    chestEl.hidden = !chest;
    if (!chest) return;
    chestEl.className = 'chest' + (chest.done > 0 ? ' got' : chest.done < 0 ? ' failed' : fresh ? ' new' : '');
    // 文字の下に、目標までの進み具合のバー
    const rate = chest.done > 0 ? 1 : chest.done < 0 ? 0 : Math.min(combo / chest.need, 1);
    chestEl.innerHTML = (chest.done > 0 ? '🎉 宝箱ゲット！' : chest.done < 0 ? '宝箱チャレンジ失敗…'
      : `🗝️ 宝箱チャレンジ ${chest.need}コンボ`) /* 今のコンボは右上に出ているので、ここは目標だけ */ + `<span class="meter"><i style="width:${rate * 100}%"></i></span>`;
  }

  // 宝箱と鍵：盤面をまたいでためておける（連勝が途切れても消えない）。1つずつそろうと開いて、お助けアイテムが1個出る
  // 鍵は、約 1/5 の盤面に混ざる鍵パイ（1組）をそろえるともらえる
  const KEY_RATE = 1 / 5;
  const treasures = kv('puzzle-box:treasure:');
  const loot = { chest: 0, key: 0, ...treasures.load<{ chest: number; key: number }>('bang') };
  const lootEl = $('#bangTreasure');
  function showLoot(got?: 'chest' | 'key') {
    lootEl.innerHTML = `<span class="${loot.chest ? '' : 'none'}">${CHEST_ICON}<b>×${loot.chest}</b></span><span class="${loot.key ? '' : 'none'}">${KEY_ICON}<b>×${loot.key}</b></span>`;
    if (got && !calm()) lootEl.children[got === 'chest' ? 0 : 1].animate([{ scale: 1.8 }, { scale: 1 }], { duration: 450, easing: 'cubic-bezier(.3, 1.6, .5, 1)' });
  }
  showLoot();
  let openUntil = 0; // 開封の演出が終わる時刻（クリアの結果はそのあとに出す）
  function gain(k: 'chest' | 'key') {
    loot[k]++; treasures.save('bang', loot); showLoot(k);
    if (!loot.chest || !loot.key) return;
    loot.chest--; loot.key--; treasures.save('bang', loot);
    const it = items.count('undo') <= items.count('shuffle') ? 'undo' : 'shuffle';
    items.give(it);
    setTimeout(() => showLoot(), calm() ? 0 : 900);
    openChest(it === 'undo' ? '1手戻す' : 'シャッフル');
  }
  // 開封：宝箱が出てきて揺れ、ふたが開いて光が差し、アイテムの名前が出る
  function openChest(name: string) {
    buzz([30, 40, 30, 40, 30, 120, 60, 200]);
    const fx = div('open-fx');
    fx.innerHTML = `<div class="rays"></div>${CHEST_BIG}<p>🎁 ${name} +1</p>`;
    document.body.append(fx);
    const ms = calm() ? 1200 : 2300;
    openUntil = Date.now() + ms;
    setTimeout(() => fx.remove(), ms);
  }

  // レベル：クリアで +1、1手でも動かした盤面を捨てたら -1（連勝が途切れるのと同じ条件）
  const levels = kv('puzzle-box:level:');
  let lv = 1;
  function setLv(n: number) {
    lv = Math.min(Math.max(Math.round(n) || 1, 1), BANG_MAX_LV);
    levels.save('bang', lv);
    for (const e of document.querySelectorAll('[data-level=bang]')) e.textContent = `Lv.${lv}`;
  }
  setLv(levels.load<number>('bang') ?? 1);

  // お助けアイテム：連勝のごほうびはなし（たまりすぎるので）。増えるのは宝箱を開けたときだけ
  const items = makeItems('bang', { undo: '1手戻す', shuffle: 'シャッフル' }, () => []);
  items.drop(); // 以前の版で決めてあった連勝のごほうびは取り消す
  // 負け（動かした盤面を捨てた・満杯で1手戻せない）：連勝が途切れ、レベルが1つ下がる。2回目以降は何もしない
  function lose() {
    if (!streak.get('bang').playing) return;
    setLv(lv - 1); streak.abandoned('bang'); items.drop();
  }

  // tiles の k は今の絵柄（シャッフル後）
  interface Save { C: number; R: number; tiles: TileRow[]; gone: number[]; tray: number[]; stack: number[]; combo?: number; chest?: Chest }

  function start() {
    lose();
    const L = bangGenerate(lv, Math.random() < KEY_RATE);
    setup(L.tiles, L.C, L.R);
    chest = Math.random() < CHEST_RATE ? { need: Math.max(2, Math.ceil(tiles.length / MATCH * CHEST_SHARE)), done: 0 } : null;
    mount(); showChest(true);
    deal();
  }
  // 新しい盤面：下の段から順に、牌が上から落ちてきて積まれる
  function deal() {
    if (calm()) return;
    const order = [...tiles].sort((a, b) => a.z - b.z || a.y - b.y || a.x - b.x), step = Math.min(14, 700 / order.length);
    order.forEach((t, i) => t.el.animate(
      [{ opacity: 0, transform: 'translateY(-60%) scale(1.15)' }, { opacity: 1, transform: 'none' }],
      { duration: 320, delay: i * step, easing: 'cubic-bezier(.3, 1.4, .5, 1)', fill: 'backwards' }));
  } // 配っている間も牌は取れる（待たせない）
  const resume = () => tryResume<Save>('bang', d => {
    setup(unpackTiles(d.tiles), d.C, d.R);
    for (const t of pick(tiles, d.gone)) t.alive = false;
    tray = pick(tiles, d.tray); stack = pick(tiles, d.stack);
    combo = d.combo ?? 0;
    chest = d.chest && Number.isInteger(d.chest.need) ? d.chest : null;
    mount(); showChest();
    check(); // 満杯で閉じていたら同じ画面を出す
  });
  function setup(ts: Tile[], c: number, r: number) {
    C = c; R = r;
    tiles = ts.map(t => Object.assign(t, { el: div('tile'), alive: true, pop: false }));
    maxZ = Math.max(...tiles.map(t => t.z));
    tray = []; stack = []; busy = false; combo = 0; chest = null;
  }
  function mount() {
    for (const t of tiles) {
      t.el = tileEl(t.k);
      t.el.style.zIndex = String(t.z * 1000 + t.y * 20 + t.x);
      t.el.onclick = () => tap(t);
    }
    el.replaceChildren(...tiles.map(t => t.el));
    el.classList.toggle('nohint', lv >= HINT_UNTIL + 1); // 取れない牌を暗くするのは Lv4 まで。Lv5 からは自分で見分ける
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
    trayEls = new Map();
    trayEl.replaceChildren(...range(TRAY).map(i => {
      const slot = div('slot'), t = tray[i];
      if (t) { const e = tileEl(t.k); e.classList.add('flat'); slot.append(e); trayEls.set(t, e); }
      return slot;
    }));
    $('#bangInfo').textContent = `残り ${al.length + tray.length} 枚`;
    // 盤面の右上に今のコンボを大きく（常に出す）。増えたらポンと弾む
    const cb = $('#bangCombo'), was = cb.dataset.n;
    cb.dataset.n = String(combo);
    cb.innerHTML = `<b>${combo}</b><small>COMBO</small>`;
    if (was !== undefined && Number(was) < combo && !calm()) cb.animate([{ scale: 1.5 }, { scale: 1 }], { duration: 350, easing: 'cubic-bezier(.3, 1.6, .5, 1)' });
    // そろったパイが消える演出中（busy）は保存しない。演出のあとの update で保存される
    if (!busy) store.save('bang', {
      C, R, tiles: packTiles(tiles),
      gone: indexes(tiles, tiles.filter(t => !t.alive)),
      tray: indexes(tiles, tray), stack: indexes(tiles, stack), combo, chest,
    } satisfies Save);
  }
  function check() {
    if (!tray.length && !tiles.some(t => t.alive)) {
      store.clear('bang'); buzz(CLEAR);
      const c = streak.won('bang'), up = lv < BANG_MAX_LV;
      setLv(lv + 1);
      // トレイのマスが左から順に跳ねる波のあとで、結果を出す
      if (!calm()) [...trayEl.children].forEach((e, i) => e.animate(
        [{ transform: 'none' }, { transform: 'translateY(-45%) scale(1.15)', background: '#e07a5f55', offset: .35 }, { transform: 'translateY(6%) scale(.97)', offset: .65 }, { transform: 'none' }],
        { duration: 550, delay: i * 70, easing: 'cubic-bezier(.3, .7, .4, 1)' }));
      setTimeout(() => result(true, praise(), [`${c}連勝`, up ? `Lv.${lv} へ` : ''], [['タイトルへ', goHome], ['次の盤面', start, 'primary']]),
        Math.max(calm() ? 0 : 650, openUntil - Date.now())); // 宝箱を開けている最中なら、見終わってから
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
    lose(); store.clear('bang'); // 終わった盤面は残さない（タイトルに「続きから」を出さない）
    const msg = !s.playing ? '' : `${s.cur ? `${s.cur}連勝でストップ` : ''}${s.cur && was > lv ? '・' : ''}${was > lv ? `Lv.${lv} に下がります` : ''}`;
    result(false, '敗退…', ['トレイがいっぱい', msg], [['タイトルへ', goHome], ['新しい盤面', start, 'primary']]);
  }
  function tap(t: BangTile) {
    if (busy || !t.alive) return;
    if (!bangFree(t, aliveTiles())) {
      buzz('error'); flash(t.el, 'no');
      if (combo) { // コンボが切れる。残りを全部そろえても届かなければ、宝箱チャレンジも失敗
        combo = 0;
        if (chest?.done === 0 && (aliveTiles().length + tray.length) / MATCH < chest.need) chest.done = -1;
        showChest(); update();
      }
      return;
    }
    // 動かす前の位置を覚えておき、描き直したあと、そこから今の位置へ動かす（FLIP）
    const from = new Map([...trayEls].map(([x, e]) => [x, e.getBoundingClientRect()]));
    from.set(t, t.el.getBoundingClientRect());
    t.alive = false;
    streak.played('bang');
    const last = tray.findLastIndex(x => x.k === t.k);
    tray.splice(last < 0 ? tray.length : last + 1, 0, t);
    stack.push(t);
    const same = tray.filter(x => x.k === t.k);
    const done = same.length >= MATCH;
    if (done) { same.forEach(x => x.pop = true); busy = true; } // ぶつかって消えるまでは保存も操作もしない
    update(); fly(from, t);
    if (!done) {
      buzz(TAP);
      if (tray.length < TRAY) return check();
      busy = true; return void setTimeout(() => { busy = false; check(); }, calm() ? 0 : FLY); // 満杯の案内は飛び終わってから
    }
    combo++;
    const gotChest = chest?.done === 0 && combo >= chest.need, gotKey = t.k === KEY;
    if (gotChest) chest!.done = 1;
    showChest();
    const gift = [gotChest ? '🎉 宝箱ゲット！' : '', gotKey ? '🔑 鍵ゲット！' : ''].filter(Boolean).join(' ');
    setTimeout(() => {
      // つなぐほど振動が長く強くなる（1・3・6・10 コンボで段階が上がる）
      buzz(combo >= 10 ? [60, 30, 60, 30, 60, 30, 120] : combo >= 6 ? [50, 30, 50, 30, 80] : combo >= 3 ? [40, 30, 60] : THUD);
      bang(same.map(x => trayEls.get(x)!), combo, gift);
      setTimeout(() => {
        if (gotChest) gain('chest');
        if (gotKey) gain('key');
        tray = tray.filter(x => !x.pop);
        stack = stack.filter(x => !x.pop);
        same.forEach(x => x.pop = false);
        busy = false; update(); check();
      }, calm() ? 0 : HIT);
    }, calm() ? 0 : FLY);
  }
  function fly(from: Map<BangTile, DOMRect>, picked: BangTile) {
    if (calm()) return;
    for (const [t, e] of trayEls) {
      const a = from.get(t); if (!a) continue;
      // 拡大縮小は要素の中心を軸にかかるので、ずらす量も中心どうしの差で測る（左上の差だと、大きさが違う分だけずれて見える）
      const b = e.getBoundingClientRect(), dx = a.left + a.width / 2 - b.left - b.width / 2, dy = a.top + a.height / 2 - b.top - b.height / 2, s = a.width / b.width;
      if (Math.abs(dx) + Math.abs(dy) < 1) continue;
      const lift = t === picked ? Math.min(60, Math.abs(dy) * .4) : 0; // 盤面から飛ぶ牌は弧を描く
      e.animate([
        { transform: `translate(${dx}px, ${dy}px) scale(${s})` },
        { transform: `translate(${dx / 2}px, ${dy / 2 - lift}px) scale(${(s + 1.15) / 2})`, offset: .5 },
        { transform: 'none' },
      ], { duration: FLY, easing: 'ease-out' });
    }
  }
  // そろった牌が寄ってぶつかり、BANG! の文字と火花が散る。コンボが続くほど文字も火花も大きく、色が変わる
  function bang(els: HTMLElement[], n: number, gift: string) {
    if (calm() || !els.length) return;
    const rs = els.map(e => e.getBoundingClientRect());
    const x = rs.reduce((n, r) => n + r.left + r.width / 2, 0) / rs.length, y = rs[0].top + rs[0].height / 2;
    els.forEach((e, i) => e.animate([
      { transform: 'none' },
      { transform: `translateX(${x - rs[i].left - rs[i].width / 2}px) scale(1.1)`, offset: .55 },
      { transform: `translateX(${x - rs[i].left - rs[i].width / 2}px) scale(1.5)`, opacity: 0 },
    ], { duration: HIT, easing: 'ease-in', fill: 'forwards' }));
    const fx = div('bang-fx'), c = Math.min(n, 10), sparks = 10 + c * 2;
    fx.classList.add(n >= 10 ? 'c10' : n >= 6 ? 'c6' : n >= 3 ? 'c3' : 'c1');
    fx.style.cssText = `left:${x}px;top:${y}px;--c:${c}`;
    fx.innerHTML = '<b>BANG!</b>' + (n >= 2 ? `<span class="combo">${n} COMBO</span>` : '') + (gift ? `<span class="gift">${gift}</span>` : '')
      + range(sparks).map(i => `<i style="--a:${i * 360 / sparks}deg"></i>`).join('');
    document.body.append(fx);
    setTimeout(() => fx.remove(), gift ? 1600 : 1000);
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
  $('#bangNew').onclick = () => confirmNew('bang', start, lv > 1 ? `\nLv.${lv} → Lv.${lv - 1} に下がります` : '');
  return { start, resume, layout };
})();
