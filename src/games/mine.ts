import bombUrl from '../assets/bomb.png';
import boomUrl from '../assets/boom.png';
import flagUrl from '../assets/icons/flag.svg';
import digUrl from '../assets/icons/dig.svg';
import { range, MINE_MAX_LV, mineLevel, mineNeighbors, mineCounts, mineFlood, mineHint, mineGenerate } from '../gen.ts';
import { makeItems } from '../items.ts';
import { praise, result, goHome, confirmNew, $, div, buzz, flash, TICK, TAP, THUD, CLEAR, store, streak, tryResume, must, kv, innerSize, type Game } from '../ui.ts';

// ── マインスイーパー（数字をたよりに、爆弾を避けて全部開ける） ──
// ライフ3・ヒントあり。盤面はすべて論理だけで解ける（No-Guess）
export const MINE_FLAG_URL = flagUrl;
export const MINE_DIG_URL = digUrl;
export const Mine: Game = (() => {
  const el = $('#mineBoard');
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const HIDDEN = 0, OPEN = 1, FLAG = 2, DEFUSED = 3; // DEFUSED：通常モードで踏んだ確定爆弾（外せない旗扱い）
  const LIVES = 3;
  const LONG_PRESS_MS = 300, MOVE_CANCEL_PX = 10;

  // レベル（1〜MINE_MAX_LV）：クリアで +1、動かした盤面を捨てたり失敗したりで -1（雀牌BANG・ダイナマイト駐車場と同じ）
  const levels = kv('puzzle-box:level:');
  let lv = 1;
  function setLv(n: number) {
    lv = Math.min(Math.max(Math.round(n) || 1, 1), MINE_MAX_LV);
    levels.save('mine', lv);
    for (const e of document.querySelectorAll('[data-level=mine]')) e.textContent = `Lv.${lv}`;
  }
  setLv(levels.load<number>('mine') ?? 1);

  let cols = mineLevel(lv).cols, rows = mineLevel(lv).rows, total = mineLevel(lv).total;
  let first = -1, mines: number[] = [], mineSet = new Set<number>(), counts: number[] = [];
  let st: number[] = [], miss = 0, busy = false, over = false, revealedAll = false;
  let flagMode = false;
  const exploding = new Set<number>(); // ミス演出中の爆弾マス
  const hinted = new Set<number>(); // 直近のヒントで強調するマス
  interface Save { lv?: number; cols: number; rows: number; total: number; first: number; mines: number[]; st: number[]; miss: number }

  const items = makeItems('mine', { hint: 'ヒント' }, () => ['hint']);
  const isFlagged = (v: number) => v === FLAG || v === DEFUSED;
  const rc = (i: number): [number, number] => [i / cols | 0, i % cols];
  function lose() {
    if (!streak.get('mine').playing) return;
    setLv(lv - 1); streak.abandoned('mine'); items.drop();
  }

  function start() {
    lose();
    const cfg = mineLevel(lv);
    cols = cfg.cols; rows = cfg.rows; total = cfg.total;
    first = -1; mines = []; mineSet = new Set(); counts = [];
    st = new Array<number>(cols * rows).fill(HIDDEN);
    miss = 0; busy = false; over = false; revealedAll = false;
    exploding.clear(); hinted.clear(); setFlagMode(false);
    items.plan();
    mount();
    save();
  }

  const resume = () => tryResume<Save>('mine', d => {
    must(Number.isInteger(d.cols) && Number.isInteger(d.rows) && d.cols >= 5 && d.rows >= 5 && d.cols <= 14 && d.rows <= 20);
    const N = d.cols * d.rows;
    must(Array.isArray(d.st) && d.st.length === N && d.st.every(v => Number.isInteger(v) && v >= 0 && v <= 3));
    must(Number.isInteger(d.total) && d.total >= 1 && d.total <= N - 9);
    must(Number.isInteger(d.first) && d.first >= -1 && d.first < N);
    must(Array.isArray(d.mines) && d.mines.every(m => Number.isInteger(m) && m >= 0 && m < N));
    if (d.first === -1) must(d.mines.length === 0);
    else {
      must(d.mines.length === d.total && new Set(d.mines).size === d.total);
      const excl = new Set([d.first, ...mineNeighbors(d.cols, d.rows, d.first)]);
      for (const m of d.mines) must(!excl.has(m));
    }
    must(Number.isInteger(d.miss) && d.miss >= 0 && d.miss < LIVES);

    cols = d.cols; rows = d.rows; total = d.total;
    first = d.first; mines = d.mines; mineSet = new Set(mines);
    counts = first === -1 ? [] : mineCounts(cols, rows, mines);
    st = d.st; miss = d.miss;
    busy = false; over = false; revealedAll = false;
    exploding.clear(); hinted.clear(); setFlagMode(false);
    if (Number.isInteger(d.lv)) setLv(d.lv!);
    mount();
  });

  function mount() {
    el.style.setProperty('--cols', String(cols));
    el.style.setProperty('--rows', String(rows));
    el.replaceChildren(...range(cols * rows).map(i => {
      const d = div('mcell');
      d.dataset.i = String(i);
      return d;
    }));
    layout();
    render();
  }

  function layout() {
    const stage = el.parentElement!;
    const { w, h } = innerSize(stage);
    // .above (最大 64px) + 盤面の枠/余白 (14px) を除いた領域に収める
    const gap = 3, pad = 12;
    const availW = Math.max(120, w - pad - gap * (cols - 1));
    const availH = Math.max(120, h - 68 - pad - gap * (rows - 1));
    const cs = Math.floor(Math.min(56, availW / cols, availH / rows));
    el.style.setProperty('--cs', `${cs}px`);
    el.style.width = `${cs * cols + gap * (cols - 1) + pad}px`;
    el.style.height = `${cs * rows + gap * (rows - 1) + pad}px`;
  }

  function save() {
    if (!over) store.save('mine', { lv, cols, rows, total, first, mines, st, miss } satisfies Save);
  }

  function setFlagMode(on: boolean) {
    flagMode = on;
    const sw = $('#mineMode');
    sw.classList.toggle('is-flag', on);
    sw.querySelector('[data-mode="dig"]')!.setAttribute('aria-pressed', String(!on));
    sw.querySelector('[data-mode="flag"]')!.setAttribute('aria-pressed', String(on));
  }

  function render(checkWin = false) {
    let flags = 0, opened = 0;
    const children = el.children;
    for (let i = 0; i < st.length; i++) {
      const d = children[i] as HTMLElement, v = st[i];
      const isBoom = exploding.has(i);
      const isRevealMine = revealedAll && mineSet.has(i) && !isBoom && v !== DEFUSED;
      const isWrongFlag = revealedAll && v === FLAG && !mineSet.has(i);

      d.classList.toggle('open', v === OPEN);
      d.classList.toggle('flag', isFlagged(v) && !isWrongFlag);
      d.classList.toggle('defused', v === DEFUSED);
      d.classList.toggle('bad', isBoom);
      d.classList.toggle('wrong-flag', isWrongFlag);
      d.classList.toggle('hinted', hinted.has(i));

      if (v === OPEN) {
        opened++;
        const n = counts[i] ?? 0;
        d.dataset.n = n > 0 ? String(n) : '';
        d.textContent = n > 0 ? String(n) : '';
      } else {
        d.dataset.n = '';
        if (isBoom) {
          if (d.querySelector('img')?.getAttribute('src') !== boomUrl) d.innerHTML = `<img src="${boomUrl}" alt="爆発">`;
        } else if (isRevealMine && !isFlagged(v)) {
          if (d.querySelector('img')?.getAttribute('src') !== bombUrl) d.innerHTML = `<img src="${bombUrl}" alt="爆弾">`;
        } else if (isFlagged(v)) {
          if (isWrongFlag) {
            if (!d.querySelector('.wx')) d.innerHTML = `<img src="${flagUrl}" alt="誤った旗"><span class="wx" aria-hidden="true">×</span>`;
          } else {
            if (d.querySelector('img')?.getAttribute('src') !== flagUrl) d.innerHTML = `<img src="${flagUrl}" alt="旗">`;
          }
        } else {
          if (d.firstChild) d.textContent = '';
        }
      }
      if (isFlagged(v)) flags++;
    }

    // 残りの爆弾カウンタ
    const leftMines = Math.max(0, total - flags);
    $('#mineLeft').innerHTML = `<img src="${bombUrl}" alt="爆弾"><span>${leftMines}</span>`;

    // ライフ
    const lives = $('#mineLives'), left = LIVES - miss;
    lives.replaceChildren(...range(LIVES).map(k => { const e = document.createElement('i'); e.textContent = '♥'; e.classList.toggle('lost', k >= left); return e; }));
    lives.append(Object.assign(document.createElement('span'), { textContent: left > 0 ? `ミスあと${left}回` : 'ミス' }));
    lives.classList.toggle('last', left === 1);

    const won = first !== -1 && opened === cols * rows - total;
    if (won && !over) {
      win();
      return true;
    }
    save();
    return false;
  }

  function ensureBoard(i: number) {
    if (first !== -1) return;
    first = i;
    mines = mineGenerate(cols, rows, total, i, mineLevel(lv).tier);
    mineSet = new Set(mines);
    counts = mineCounts(cols, rows, mines);
    streak.played('mine');
  }

  function animateOpen(cells: number[], origin: number) {
    if (calm() || cells.length <= 1) return;
    const [r0, c0] = rc(origin);
    for (const i of cells) {
      const [r, c] = rc(i), d = Math.hypot(r - r0, c - c0);
      const cell = el.children[i] as HTMLElement;
      cell.animate([{ scale: .82, opacity: .4 }, { scale: 1, opacity: 1 }], { duration: 180, delay: Math.min(260, d * 24), easing: 'ease-out', fill: 'backwards' });
    }
  }

  function pulseHint(i: number) {
    hinted.add(i);
    render();
    setTimeout(() => { hinted.delete(i); if (!over) render(); }, 1400);
  }

  function openCells(targets: number[], origin: number) {
    const safeTargets = targets.filter(i => st[i] === HIDDEN);
    if (!safeTargets.length) return;
    const hitBombs = safeTargets.filter(i => mineSet.has(i));
    if (hitBombs.length) return mistake(hitBombs);

    const openedAll: number[] = [];
    const blocked = new Set<number>();
    for (let k = 0; k < st.length; k++) if (st[k] !== HIDDEN) blocked.add(k);

    for (const t of safeTargets) {
      if (blocked.has(t)) continue;
      for (const j of mineFlood(cols, rows, counts, t, blocked)) {
        st[j] = OPEN;
        blocked.add(j);
        openedAll.push(j);
      }
    }
    if (openedAll.length) {
      if (!render(true)) {
        buzz(TAP);
        animateOpen(openedAll, origin);
      }
    }
  }

  function dig(i: number) {
    if (over || busy) return;
    if (st[i] === OPEN) return chord(i);
    if (st[i] !== HIDDEN) return;
    if (first === -1) ensureBoard(i);
    else streak.played('mine');
    openCells([i], i);
  }

  function toggleFlag(i: number) {
    if (over || busy) return;
    if (st[i] === OPEN || st[i] === DEFUSED) return;
    st[i] = st[i] === FLAG ? HIDDEN : FLAG;
    if (first !== -1) streak.played('mine');
    buzz(TICK);
    render();
  }

  function chord(i: number) {
    const n = counts[i] ?? 0;
    if (n <= 0) return;
    const ns = mineNeighbors(cols, rows, i);
    const fl = ns.filter(j => isFlagged(st[j])).length;
    const hid = ns.filter(j => st[j] === HIDDEN);
    if (!hid.length) return;
    if (fl !== n) {
      if (!calm()) for (const j of hid) (el.children[j] as HTMLElement).animate([{ translate: '0' }, { translate: '-3px' }, { translate: '3px' }, { translate: '0' }], { duration: 200 });
      return;
    }
    streak.played('mine');
    openCells(hid, i);
  }

  function mistake(cells: number[]) {
    busy = true;
    buzz('error');
    for (const i of cells) exploding.add(i);
    if (!calm()) el.animate([{ translate: '0' }, { translate: '-5px 2px' }, { translate: '5px -2px' }, { translate: '-3px 1px' }, { translate: '0' }], { duration: 280 });
    render();
    setTimeout(() => {
      for (const i of cells) { exploding.delete(i); st[i] = DEFUSED; }
      miss = Math.min(LIVES, miss + 1);
      busy = false;
      flash($('#mineLives'), 'hit');
      render();
      if (miss >= LIVES) fail(cells, `ミスが${LIVES}回`);
    }, calm() ? 0 : 450);
  }

  function fail(hitCells: number[], reason: string) {
    const s = streak.get('mine'), was = lv;
    lose();
    over = true; busy = true; revealedAll = true;
    for (const i of hitCells) exploding.add(i);
    store.clear('mine');
    render();
    const msg = `${s.cur ? `${s.cur}連勝でストップ` : ''}${s.cur && was > lv ? '・' : ''}${was > lv ? `Lv.${lv} に下がります` : ''}`;
    setTimeout(() => {
      result(false, 'ドカン…', [reason, msg], [['タイトルへ', goHome], ['新しい盤面', start, 'primary']]);
    }, calm() ? 0 : 500);
  }

  function win() {
    over = true; busy = true;
    // 残っている爆弾マスをすべて旗にする
    for (const m of mines) if (st[m] === HIDDEN) st[m] = FLAG;
    store.clear('mine');
    buzz(CLEAR);
    const c = streak.won('mine'), up = lv < MINE_MAX_LV, got = items.claim();
    setLv(lv + 1);
    render();
    const lines = [`${c}連勝`, up ? `Lv.${lv} へ` : '', got];
    setTimeout(() => {
      result(true, praise(), lines, [['タイトルへ', goHome], ['次の盤面', start, 'primary']]);
    }, calm() ? 0 : 350);
  }

  function hint() {
    if (over || busy) return;
    if (first === -1) {
      if (!items.use('hint')) return;
      const center = (rows >> 1) * cols + (cols >> 1);
      ensureBoard(center);
      openCells([center], center);
      return;
    }
    const h = mineHint(cols, rows, mines, st, total);
    if (!h || !items.use('hint')) return;
    streak.played('mine');
    if (h.kind === 'flag') {
      st[h.i] = DEFUSED;
      buzz(TAP);
      pulseHint(h.i);
    } else {
      if (st[h.i] === FLAG) st[h.i] = HIDDEN; // 誤旗を外して安全マスを開く
      openCells([h.i], h.i);
      if (!over) pulseHint(h.i);
    }
  }

  // ── 操作（タップ＝現在モード / 長押し＝逆操作 / 数字タップ＝コード） ──
  let press: { i: number; x: number; y: number; timer: number; fired: boolean } | null = null;
  const clearPress = () => { if (press) { clearTimeout(press.timer); press = null; } };
  const cellAt = (e: PointerEvent) => {
    const c = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('#mineBoard .mcell');
    return c ? Number(c.dataset.i) : -1;
  };

  el.oncontextmenu = e => e.preventDefault();
  el.onpointerdown = e => {
    if (e.button === 2) {
      const i = cellAt(e);
      if (i >= 0 && !over && !busy) toggleFlag(i);
      return;
    }
    const i = cellAt(e);
    if (i < 0 || over || busy) return;
    clearPress();
    const timer = window.setTimeout(() => {
      if (!press || press.i !== i) return;
      press.fired = true;
      if (st[i] === OPEN) return;
      buzz(THUD);
      if (flagMode) dig(i); else toggleFlag(i);
    }, LONG_PRESS_MS);
    press = { i, x: e.clientX, y: e.clientY, timer, fired: false };
    el.setPointerCapture(e.pointerId);
  };
  el.onpointermove = e => {
    if (!press || press.fired) return;
    if (Math.hypot(e.clientX - press.x, e.clientY - press.y) > MOVE_CANCEL_PX) clearPress();
  };
  el.onpointerup = e => {
    if (!press) return;
    const p = press;
    clearPress();
    if (p.fired) return;
    if (cellAt(e) !== p.i && Math.hypot(e.clientX - p.x, e.clientY - p.y) > MOVE_CANCEL_PX) return;
    if (st[p.i] === OPEN) chord(p.i);
    else if (flagMode) toggleFlag(p.i);
    else dig(p.i);
  };
  el.onpointercancel = clearPress;

  // 操作ボタン
  const dropNote = () => lv > 1 ? `\nLv.${lv} → Lv.${lv - 1} に下がります` : '';
  $('#mineLives').onanimationend = e => { if (e.animationName === 'hit') $('#mineLives').classList.remove('hit'); };
  for (const b of $('#mineMode').querySelectorAll<HTMLElement>('button')) {
    b.onclick = () => {
      if (over) return;
      const nextFlag = b.dataset.mode === 'flag';
      if (nextFlag !== flagMode) { setFlagMode(nextFlag); buzz(TAP); }
    };
  }
  $('#mineHint').onclick = hint;
  $('#mineNew').onclick = () => confirmNew('mine', start, dropNote());

  return { start, resume, layout };
})();
