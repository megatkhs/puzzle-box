import bombUrl from '../assets/bomb.png';
import boomUrl from '../assets/boom.png';
import digUrl from '../assets/icons/dig.svg';
import flagUrl from '../assets/icons/flag.svg';
import {
  CROSS_MAX_LV,
  type CrossRegionMode,
  type CrossRules,
  type CrossTier,
  crossBlockDims,
  crossFreeConfig,
  crossGenerate,
  crossHint,
  crossLevel,
  crossLineCounts,
  crossRegionCounts,
  mineCounts,
  mineFlood,
  mineNeighbors,
} from '../gen.ts';
import { makeItems } from '../items.ts';
import { recordClear, recordCount, recordLevel } from '../stats.ts';
import { makeTutor } from '../tutor.ts';
import {
  $,
  buzz,
  CLEAR,
  confirmNew,
  div,
  flash,
  type Game,
  goHome,
  innerSize,
  kv,
  makeLevel,
  must,
  praise,
  renderLives,
  result,
  sfx,
  sfxAfterResult,
  showStreaks,
  store,
  streak,
  TAP,
  THUD,
  TICK,
  tryResume,
} from '../ui.ts';
import { DIST_COLORS } from './dist.ts';

// ── マインクロス（数独×マインスイーパー） ──
// 周囲8マスの数字と、上・左の行／列の爆弾数をたよりに、爆弾を避けてすべて開ける
// レベル進行（Lv.1〜20）に加えて、サイズ・難易度・ルールを自由に選べるフリープレイも収録
export const CROSS_FLAG_URL = flagUrl;
export const CROSS_DIG_URL = digUrl;

const TIER_LABEL: Record<CrossTier, string> = { 1: 'かんたん', 2: 'ふつう', 3: 'むずかしい' };
const NO_RULES: CrossRules = { region: 'off', antiAdj: false };

interface FreePrefs {
  n: number;
  tier: CrossTier;
  region: CrossRegionMode;
  antiAdj: boolean;
}
const DEFAULT_FREE: FreePrefs = { n: 6, tier: 2, region: 'block', antiAdj: false };
const freeStore = kv('puzzle-box:cross-free:');

export const Cross: Game = (() => {
  const el = $('#crossBoard');
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const HIDDEN = 0,
    OPEN = 1,
    FLAG = 2,
    DEFUSED = 3;
  const LIVES = 3;
  const LONG_PRESS_MS = 300,
    MOVE_CANCEL_PX = 10;

  const level = makeLevel('cross', CROSS_MAX_LV);
  const setLv = level.set,
    showLv = level.show;

  let mode: 'level' | 'free' = 'level';
  let curTier: CrossTier = 1;
  let n = 5,
    total = 5,
    mines: number[] = [],
    mineSet = new Set<number>(),
    counts: number[] = [],
    rowCounts: number[] = [],
    colCounts: number[] = [],
    reg: number[] = [],
    regionCounts: number[] = [],
    regionQuota = 0,
    rules: CrossRules = { ...NO_RULES };
  let st: number[] = [],
    miss = 0,
    used = false, // この盤面でアイテムを使った
    busy = false,
    over = false,
    revealedAll = false;
  let flagMode = false;
  const exploding = new Set<number>();
  const hinted = new Set<number>();
  let rowClues: HTMLElement[] = [];
  let colClues: HTMLElement[] = [];
  let cellEls: HTMLElement[] = [];
  let regOrder: number[] = [];
  let activeReg = -1;
  let hintTimer = 0;

  interface Save {
    mode: 'level' | 'free';
    lv?: number;
    tier: CrossTier;
    n: number;
    total: number;
    mines: number[];
    reg: number[];
    regionCounts?: number[];
    regionQuota: number;
    rules: CrossRules;
    st: number[];
    miss: number;
    used?: boolean;
  }

  const items = makeItems('cross', { hint: 'ヒント' }, () => ['hint']);
  const isFlagged = (v: number) => v === FLAG || v === DEFUSED;
  const rc = (i: number): [number, number] => [(i / n) | 0, i % n];

  function lose(draw = true) {
    if (mode !== 'level' || !streak.get('cross').playing) return;
    recordLevel('cross', level.get());
    setLv(level.get() - 1, draw);
    streak.abandoned('cross', draw);
    items.drop();
  }

  // ── 練習盤面（初めての人の Lv.1） ──
  // 5×5・爆弾4つ（rowCounts=[1,1,0,1,1], colCounts=[1,0,2,0,1]）。最初から左上6マスが開いている
  const TUT = { n: 5, mines: [4, 7, 15, 22], openInit: [0] };
  const tut = makeTutor(
    'cross',
    'cross',
    {
      row0: '左の数字は<b>その行の爆弾の数</b>。光った3行目は「0」なので全部安全！<b>タップで掘ってみよう</b>',
      flag: 'ナイス！光った3行目の「1」のまわりで残るのは、0の列（2列目）を除くとここだけ！<b>長押し</b>（または下の「旗」）で旗を立てよう',
      col0: '上の数字は<b>その列の爆弾の数</b>。光った「0」の列も全部安全だよ！',
      done: 'その調子！数字と行・列の数を組み合わせて、爆弾以外をぜんぶ開けたらクリア',
      miss: 'ドカン！練習なのでミスには数えないよ。数字と行・列の数を見てみよう',
    },
    (step) => {
      const targets: Element[] = [];
      if (step === 'row0') {
        if (rowClues[2]) targets.push(rowClues[2]);
        for (const i of [12, 13, 14]) if (st[i] === HIDDEN && cellEls[i]) targets.push(cellEls[i]);
      } else if (step === 'flag') {
        if (cellEls[10]) targets.push(cellEls[10]);
        if (colClues[1]) targets.push(colClues[1]);
        if (cellEls[15]) targets.push(cellEls[15]);
      } else if (step === 'col0') {
        if (colClues[3]) targets.push(colClues[3]);
        for (const i of [3, 8, 18, 23]) if (st[i] === HIDDEN && cellEls[i]) targets.push(cellEls[i]);
      }
      return targets;
    },
  );
  function tutStep() {
    if (!tut.on) return;
    const row2Done = [12, 13, 14].every((i) => st[i] === OPEN);
    const col3Done = [3, 8, 13, 18, 23].every((i) => st[i] === OPEN);
    if (!row2Done) tut.say('row0');
    else if (!isFlagged(st[15])) tut.say('flag');
    else if (!col3Done) tut.say('col0');
    else tut.say('done');
  }

  function showHintMsg(text: string) {
    const e = $('#crossHintMsg');
    if (hintTimer) clearTimeout(hintTimer);
    e.textContent = text;
    e.hidden = !text;
    if (text) {
      flash(e, 'show');
      hintTimer = window.setTimeout(() => {
        e.hidden = true;
      }, 3600);
    }
  }

  function loadFreePrefs(): FreePrefs {
    const d = freeStore.load<Partial<FreePrefs>>('prefs');
    const size = d?.n && d.n >= 5 && d.n <= 9 ? Math.round(d.n) : DEFAULT_FREE.n;
    const tier: CrossTier = d?.tier === 1 || d?.tier === 2 || d?.tier === 3 ? d.tier : DEFAULT_FREE.tier;
    const region: CrossRegionMode =
      d?.region === 'off' || d?.region === 'block' || d?.region === 'jigsaw' ? d.region : DEFAULT_FREE.region;
    return {
      n: size,
      tier,
      region,
      antiAdj: Boolean(d?.antiAdj),
    };
  }

  function saveFreePrefs(p: FreePrefs) {
    freeStore.save('prefs', p);
  }

  function syncMeta() {
    const lvEl = $('#crossLv');
    const diffEl = $('#crossDiff');
    const streakEl = $('#crossStreak');
    const hintBtn = $<HTMLButtonElement>('#crossHint');
    const hintCount = hintBtn.querySelector<HTMLElement>('.count')!;
    const rewardEl = $('[data-reward="cross"]');
    $('#cross').classList.toggle('is-free', mode === 'free');
    if (mode === 'free') {
      lvEl.textContent = `フリー ${n}×${n}`;
      diffEl.textContent = TIER_LABEL[curTier];
      diffEl.hidden = false;
      streakEl.textContent = '記録に残らないよ';
      hintBtn.disabled = false;
      hintCount.textContent = '∞';
      rewardEl.hidden = true;
    } else {
      showLv();
      diffEl.textContent = TIER_LABEL[curTier];
      diffEl.hidden = false;
      showStreaks();
      items.sync();
    }
  }

  function applyPuzzle(p: {
    n: number;
    total: number;
    mines: number[];
    reg: number[];
    regionQuota: number;
    rules: CrossRules;
    tier: CrossTier;
    openInit: number[];
  }) {
    n = p.n;
    total = p.total;
    mines = p.mines;
    mineSet = new Set(mines);
    counts = mineCounts(n, n, mines);
    ({ rowCounts, colCounts } = crossLineCounts(n, mines));
    reg = p.reg;
    regionCounts = p.rules.region !== 'off' && reg.length === n * n ? crossRegionCounts(n, mines, reg) : [];
    regionQuota = p.regionQuota;
    rules = { ...p.rules };
    curTier = p.tier;
    st = new Array<number>(n * n).fill(HIDDEN);
    for (const s of p.openInit) {
      for (const j of mineFlood(n, n, counts, s)) st[j] = OPEN;
    }
    miss = 0;
    used = false;
    busy = false;
    over = false;
    revealedAll = false;
    exploding.clear();
    hinted.clear();
    activeReg = -1;
    showHintMsg('');
    setFlagMode(false);
    mount();
    syncMeta();
    save();
  }

  function startLevel() {
    lose();
    mode = 'level';
    const cfg = crossLevel(level.get());
    const practice = level.get() === 1 && tut.eligible();
    items.plan();
    if (practice) {
      applyPuzzle({
        n: TUT.n,
        total: TUT.mines.length,
        mines: [...TUT.mines],
        reg: [],
        regionQuota: 0,
        rules: { ...NO_RULES },
        tier: 1,
        openInit: [...TUT.openInit],
      });
      tut.begin('row0');
    } else {
      tut.end();
      const pz = crossGenerate(cfg.n, cfg.total, cfg.tier, cfg.rules, cfg.regionQuota);
      applyPuzzle(pz);
    }
  }

  function startFree(prefs = loadFreePrefs()) {
    lose();
    tut.end();
    mode = 'free';
    const cfg = crossFreeConfig(prefs.n, prefs.tier, {
      region: prefs.region,
      antiAdj: prefs.antiAdj,
    });
    const pz = crossGenerate(cfg.n, cfg.total, cfg.tier, cfg.rules, cfg.regionQuota);
    applyPuzzle(pz);
  }

  function start() {
    if (mode === 'free') startFree();
    else startLevel();
  }

  const resume = () =>
    tryResume<Save>('cross', (d) => {
      must(Number.isInteger(d.n) && d.n >= 5 && d.n <= 9);
      const N = d.n * d.n;
      must(d.mode === 'level' || d.mode === 'free');
      must(d.tier === 1 || d.tier === 2 || d.tier === 3);
      must(Array.isArray(d.st) && d.st.length === N && d.st.every((v) => Number.isInteger(v) && v >= 0 && v <= 3));
      must(Array.isArray(d.mines) && d.mines.length === d.total && new Set(d.mines).size === d.total);
      must(d.total >= 1 && d.total < N && d.mines.every((m) => Number.isInteger(m) && m >= 0 && m < N));
      must(Number.isInteger(d.miss) && d.miss >= 0 && d.miss < LIVES);
      must(d.rules && (d.rules.region === 'off' || d.rules.region === 'block' || d.rules.region === 'jigsaw'));
      if (d.rules.region !== 'off') {
        must(
          Array.isArray(d.reg) && d.reg.length === N && d.reg.every((g) => Number.isInteger(g) && g >= 0 && g < d.n),
        );
        must(Number.isInteger(d.regionQuota) && d.regionQuota >= 0);
      }

      mode = d.mode;
      curTier = d.tier;
      n = d.n;
      total = d.total;
      mines = d.mines;
      mineSet = new Set(mines);
      counts = mineCounts(n, n, mines);
      ({ rowCounts, colCounts } = crossLineCounts(n, mines));
      reg = d.rules.region === 'off' ? [] : d.reg;
      regionCounts = d.rules.region === 'off' ? [] : crossRegionCounts(n, mines, reg);
      regionQuota = d.rules.region === 'off' ? 0 : d.regionQuota;
      rules = {
        region: d.rules.region,
        antiAdj: Boolean(d.rules.antiAdj),
      };
      st = d.st;
      miss = d.miss;
      used = d.used !== false; // 以前の版の保存は使ったか分からないので、アイテムなしに数えない
      busy = false;
      over = false;
      revealedAll = false;
      exploding.clear();
      hinted.clear();
      showHintMsg('');
      setFlagMode(false);
      if (Number.isInteger(d.lv)) setLv(d.lv!);
      mount();
      syncMeta();
      tut.show();
    });

  function mount() {
    el.style.setProperty('--n', String(n));
    el.classList.toggle('has-reg', rules.region !== 'off');
    rowClues = [];
    colClues = [];
    cellEls = [];
    regOrder = [];
    activeReg = -1;

    const corner = div('cx-corner');
    const colsWrap = div('cx-cols');
    const rowsWrap = div('cx-rows');
    const gridWrap = div('cx-grid');

    // 上：列ヒント
    const blockDims = rules.region === 'block' ? crossBlockDims(n) : null;
    for (let c = 0; c < n; c++) {
      const clue = div('cx-clue col');
      clue.dataset.c = String(c);
      clue.textContent = String(colCounts[c]);
      if (blockDims && c > 0 && c % blockDims[1] === 0) clue.classList.add('bl');
      colClues.push(clue);
      colsWrap.append(clue);
    }

    // 左：行ヒント & 本体：n×n 盤面
    const hasReg = rules.region !== 'off' && reg.length === n * n;
    for (let r = 0; r < n; r++) {
      const rclue = div('cx-clue row');
      rclue.dataset.r = String(r);
      rclue.textContent = String(rowCounts[r]);
      if (blockDims && r > 0 && r % blockDims[0] === 0) rclue.classList.add('bt');
      rowClues.push(rclue);
      rowsWrap.append(rclue);
      for (let c = 0; c < n; c++) {
        const i = r * n + c;
        const d = div('mcell');
        d.dataset.i = String(i);
        if (hasReg) {
          const g = reg[i];
          d.style.setProperty('--rc', DIST_COLORS[g % DIST_COLORS.length]);
          // ブロックモードでは、領域の境目だけ白い溝を少し広げる（黒線は使わない）
          if (rules.region === 'block') {
            if (r > 0 && reg[i - n] !== g) d.classList.add('bt');
            if (c > 0 && reg[i - 1] !== g) d.classList.add('bl');
          }
        }
        cellEls.push(d);
        gridWrap.append(d);
      }
    }
    // 盤面で上から左へ最初に出てくる順に色チップを並べる（盤面との対応を取りやすくする）
    if (hasReg) {
      const seen = new Set<number>();
      for (const g of reg) {
        if (!seen.has(g)) {
          seen.add(g);
          regOrder.push(g);
        }
      }
    }
    el.replaceChildren(corner, colsWrap, rowsWrap, gridWrap);

    // ルールタグ表示（領域の目標数は上の色チップのドットで示すため、追加ルールだけ出す）
    const rulesEl = $('#crossRules');
    const tags: string[] = [];
    if (rules.antiAdj) tags.push('隣り合わせ禁止');
    rulesEl.replaceChildren(...tags.map((t) => Object.assign(div('cx-tag'), { textContent: t })));
    rulesEl.hidden = tags.length === 0;
    $('#crossMeta').hidden = tags.length === 0;

    layout();
    render();
  }

  function layout() {
    const stage = el.parentElement!;
    const { w, h } = innerSize(stage);
    const hasReg = rules.region !== 'off';
    const gap = 3;
    const gridPad = 6;
    const blockDims = rules.region === 'block' ? crossBlockDims(n) : null;
    const extraCols = blockDims ? n / blockDims[1] - 1 : 0;
    const extraRows = blockDims ? n / blockDims[0] - 1 : 0;
    const blockGap = blockDims ? 5 : 0; // ブロック境界に足す白い溝
    const clueRatio = 0.6;
    const clueGap = 6;
    const extraH = hasReg ? (rules.antiAdj ? 154 : 128) : rules.antiAdj ? 116 : 86;
    const extraGridW = gridPad * 2 + gap * (n - 1) + blockGap * extraCols;
    const extraGridH = gridPad * 2 + gap * (n - 1) + blockGap * extraRows;
    const availW = Math.max(150, w - 16 - clueGap - extraGridW);
    const availH = Math.max(150, h - extraH - clueGap - extraGridH);
    const cs = Math.floor(Math.min(64, availW / (n + clueRatio), availH / (n + clueRatio)));
    const cw = Math.max(24, Math.round(cs * clueRatio));
    const gridW = cs * n + extraGridW;
    const gridH = cs * n + extraGridH;
    el.style.setProperty('--cs', `${cs}px`);
    el.style.setProperty('--cw', `${cw}px`);
    el.style.setProperty('--gap', `${gap}px`);
    el.style.setProperty('--clue-gap', `${clueGap}px`);
    el.style.setProperty('--grid-w', `${gridW}px`);
    el.style.setProperty('--grid-h', `${gridH}px`);
    el.style.setProperty('--grid-pad', `${gridPad}px`);
    el.style.setProperty('--block-gap', `${blockGap}px`);
    if (blockDims) {
      const [bh, bw] = blockDims;
      const colTracks = Array.from({ length: n }, (_, c) =>
        c > 0 && c % bw === 0 ? `${cs + blockGap}px` : `${cs}px`,
      ).join(' ');
      const rowTracks = Array.from({ length: n }, (_, r) =>
        r > 0 && r % bh === 0 ? `${cs + blockGap}px` : `${cs}px`,
      ).join(' ');
      el.style.setProperty('--col-tracks', colTracks);
      el.style.setProperty('--row-tracks', rowTracks);
    } else {
      el.style.setProperty('--col-tracks', `repeat(${n}, ${cs}px)`);
      el.style.setProperty('--row-tracks', `repeat(${n}, ${cs}px)`);
    }
    el.style.width = `${cw + clueGap + gridW}px`;
    el.style.height = `${cw + clueGap + gridH}px`;
  }

  function save() {
    if (over) return;
    store.save('cross', {
      mode,
      lv: level.get(),
      tier: curTier,
      n,
      total,
      mines,
      reg,
      regionCounts,
      regionQuota,
      rules,
      st,
      miss,
      used,
    } satisfies Save);
  }

  function setFlagMode(on: boolean) {
    flagMode = on;
    const sw = $('#crossMode');
    sw.classList.toggle('is-flag', on);
    sw.querySelector('[data-mode="dig"]')!.setAttribute('aria-pressed', String(!on));
    sw.querySelector('[data-mode="flag"]')!.setAttribute('aria-pressed', String(on));
  }

  function render() {
    let flags = 0,
      opened = 0;
    const rowFl = new Array<number>(n).fill(0);
    const colFl = new Array<number>(n).fill(0);
    const rowUnk = new Array<number>(n).fill(0);
    const colUnk = new Array<number>(n).fill(0);
    const regFl = rules.region !== 'off' ? new Array<number>(n).fill(0) : [];
    const regUnk = rules.region !== 'off' ? new Array<number>(n).fill(0) : [];

    for (let i = 0; i < st.length; i++) {
      const d = cellEls[i],
        v = st[i];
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
        const cnt = counts[i] ?? 0;
        d.dataset.n = cnt > 0 ? String(cnt) : '';
        d.textContent = cnt > 0 ? String(cnt) : '';
      } else {
        d.dataset.n = '';
        if (isBoom) {
          if (d.querySelector('img')?.getAttribute('src') !== boomUrl)
            d.innerHTML = `<img src="${boomUrl}" alt="爆発">`;
        } else if (isRevealMine && !isFlagged(v)) {
          if (d.querySelector('img')?.getAttribute('src') !== bombUrl)
            d.innerHTML = `<img src="${bombUrl}" alt="爆弾">`;
        } else if (isFlagged(v)) {
          if (isWrongFlag) {
            if (!d.querySelector('.wx'))
              d.innerHTML = `<img src="${flagUrl}" alt="誤った旗"><span class="wx" aria-hidden="true">×</span>`;
          } else {
            if (d.querySelector('img')?.getAttribute('src') !== flagUrl)
              d.innerHTML = `<img src="${flagUrl}" alt="旗">`;
          }
        } else if (d.firstChild) {
          d.textContent = '';
        }
      }
      if (isFlagged(v)) {
        flags++;
        const [r, c] = rc(i);
        rowFl[r]++;
        colFl[c]++;
        if (rules.region !== 'off' && reg.length === n * n) regFl[reg[i]]++;
      } else if (v === HIDDEN) {
        const [r, c] = rc(i);
        rowUnk[r]++;
        colUnk[c]++;
        if (rules.region !== 'off' && reg.length === n * n) regUnk[reg[i]]++;
      }
    }

    // 行・列のヒント表示（目標0は全マス開いた後に done、目標>0は旗数一致で done、超過なら over）
    for (let r = 0; r < n; r++) {
      const e = rowClues[r];
      if (!e) continue;
      e.classList.toggle('done', rowFl[r] === rowCounts[r] && (rowCounts[r] > 0 || rowUnk[r] === 0));
      e.classList.toggle('over', rowFl[r] > rowCounts[r]);
    }
    for (let c = 0; c < n; c++) {
      const e = colClues[c];
      if (!e) continue;
      e.classList.toggle('done', colFl[c] === colCounts[c] && (colCounts[c] > 0 || colUnk[c] === 0));
      e.classList.toggle('over', colFl[c] > colCounts[c]);
    }

    // 領域超過／選択ハイライトと上部色チップ（色ごとの目標数 0〜4）を同期
    const legendEl = $('#crossLegend');
    if (rules.region !== 'off' && reg.length === n * n && regionCounts.length === n) {
      for (let i = 0; i < st.length; i++) {
        const g = reg[i];
        const overReg = regFl[g] > regionCounts[g];
        const d = cellEls[i];
        d.classList.toggle('reg-over', overReg && isFlagged(st[i]));
        d.classList.toggle('dim-other', activeReg >= 0 && g !== activeReg);
      }
      legendEl.hidden = false;
      legendEl.replaceChildren(
        ...regOrder.map((g) => {
          const target = regionCounts[g];
          const left = target - regFl[g];
          const isZeroOpen = target === 0 && regUnk[g] > 0 && regFl[g] === 0;
          const isDone = left === 0 && (target > 0 || regUnk[g] === 0);
          const isOver = left < 0;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'cx-lg';
          btn.dataset.g = String(g);
          btn.style.setProperty('--rc', DIST_COLORS[g % DIST_COLORS.length]);
          btn.classList.toggle('done', isDone);
          btn.classList.toggle('over', isOver);
          btn.classList.toggle('active', activeReg === g);
          btn.setAttribute('aria-pressed', String(activeReg === g));
          const sw = document.createElement('i');
          sw.className = 'sw';
          btn.append(sw);
          if (isOver) {
            const ex = document.createElement('span');
            ex.className = 'over-mark';
            ex.textContent = '!';
            btn.append(ex);
          } else if (isDone) {
            const chk = document.createElement('span');
            chk.className = 'chk';
            chk.textContent = '✓';
            btn.append(chk);
          } else if (isZeroOpen) {
            const z = document.createElement('span');
            z.className = 'num';
            z.textContent = '0';
            btn.append(z);
          } else if (target >= 4) {
            const num = document.createElement('span');
            num.className = 'num';
            num.textContent = String(left);
            btn.append(num);
          } else {
            const ds = document.createElement('span');
            ds.className = 'ds';
            for (let k = 0; k < target; k++) {
              const b = document.createElement('b');
              b.className = k < left ? 'on' : 'off';
              ds.append(b);
            }
            btn.append(ds);
          }
          btn.onclick = () => {
            activeReg = activeReg === g ? -1 : g;
            buzz(TAP);
            sfx('tap');
            render();
          };
          return btn;
        }),
      );
    } else {
      legendEl.hidden = true;
      for (const d of cellEls) {
        d.classList.remove('reg-over', 'dim-other');
      }
    }

    if (!over) tutStep();

    const leftMines = Math.max(0, total - flags);
    $('#crossLeft').innerHTML = `<img src="${bombUrl}" alt="爆弾"><span>${leftMines}</span>`;
    renderLives($('#crossLives'), LIVES - miss, LIVES);

    const won = opened === n * n - total;
    if (won && !over) {
      win();
      return true;
    }
    save();
    return false;
  }

  function animateOpen(cells: number[], origin: number) {
    if (calm() || cells.length <= 1) return;
    const [r0, c0] = rc(origin);
    for (const i of cells) {
      const [r, c] = rc(i),
        d = Math.hypot(r - r0, c - c0);
      cellEls[i].animate(
        [
          { scale: 0.82, opacity: 0.4 },
          { scale: 1, opacity: 1 },
        ],
        { duration: 180, delay: Math.min(260, d * 24), easing: 'ease-out', fill: 'backwards' },
      );
    }
  }

  function pulseHint(i: number) {
    hinted.add(i);
    render();
    setTimeout(() => {
      hinted.delete(i);
      if (!over) render();
    }, 1500);
  }

  function openCells(targets: number[], origin: number) {
    const safeTargets = targets.filter((i) => st[i] === HIDDEN);
    if (!safeTargets.length) return;
    const hitBombs = safeTargets.filter((i) => mineSet.has(i));
    if (hitBombs.length) return mistake(hitBombs);

    const openedAll: number[] = [];
    const blocked = new Set<number>();
    for (let k = 0; k < st.length; k++) if (st[k] !== HIDDEN) blocked.add(k);

    for (const t of safeTargets) {
      if (blocked.has(t)) continue;
      for (const j of mineFlood(n, n, counts, t, blocked)) {
        st[j] = OPEN;
        blocked.add(j);
        openedAll.push(j);
      }
    }
    if (openedAll.length && !render()) {
      buzz(TAP);
      sfx('tap');
      animateOpen(openedAll, origin);
    }
  }

  function playMark() {
    if (mode === 'level') streak.played('cross');
  }

  function dig(i: number) {
    if (over || busy) return;
    if (st[i] === OPEN) return chord(i);
    if (st[i] !== HIDDEN) return;
    playMark();
    openCells([i], i);
  }

  function toggleFlag(i: number) {
    if (over || busy) return;
    if (st[i] === OPEN || st[i] === DEFUSED) return;
    st[i] = st[i] === FLAG ? HIDDEN : FLAG;
    playMark();
    buzz(TICK);
    sfx('tick');
    render();
  }

  function chord(i: number) {
    const cnt = counts[i] ?? 0;
    if (cnt <= 0) return;
    const ns = mineNeighbors(n, n, i);
    const fl = ns.filter((j) => isFlagged(st[j])).length;
    const hid = ns.filter((j) => st[j] === HIDDEN);
    if (!hid.length) return;
    if (fl !== cnt) {
      if (!calm())
        for (const j of hid)
          cellEls[j].animate([{ translate: '0' }, { translate: '-3px' }, { translate: '3px' }, { translate: '0' }], {
            duration: 200,
          });
      return;
    }
    playMark();
    openCells(hid, i);
  }

  function mistake(cells: number[]) {
    busy = true;
    buzz('error');
    sfx('error');
    for (const i of cells) exploding.add(i);
    if (!calm())
      el.animate(
        [
          { translate: '0' },
          { translate: '-5px 2px' },
          { translate: '5px -2px' },
          { translate: '-3px 1px' },
          { translate: '0' },
        ],
        { duration: 280 },
      );
    render();
    setTimeout(
      () => {
        for (const i of cells) {
          exploding.delete(i);
          st[i] = DEFUSED;
        }
        busy = false;
        if (tut.on) {
          render();
          return tut.say('miss');
        }
        miss = Math.min(LIVES, miss + 1);
        flash($('#crossLives'), 'hit');
        render();
        if (miss >= LIVES) fail(cells, `ミスが${LIVES}回`);
      },
      calm() ? 0 : 450,
    );
  }

  function fail(hitCells: number[], reason: string) {
    const isLevel = mode === 'level';
    const s = streak.get('cross'),
      was = level.get();
    if (isLevel) lose(false);
    over = true;
    busy = true;
    revealedAll = true;
    for (const i of hitCells) exploding.add(i);
    store.clear('cross');
    render();
    const cur = level.get();
    const msg = isLevel
      ? `${s.cur ? `${s.cur}連勝でストップ` : ''}${s.cur && was > cur ? '・' : ''}${was > cur ? `Lv.${cur} に下がります` : ''}`
      : `フリー ${n}×${n}（${TIER_LABEL[curTier]}）`;
    setTimeout(
      () => {
        const delayLose = calm();
        if (!delayLose && !$('#cross').hidden) sfx('lose');
        result(
          false,
          'ドカン…',
          [reason, msg],
          [
            ['タイトルへ', goHome],
            ['新しい盤面', start, 'primary'],
          ],
        );
        // 「視差効果を減らす」設定で、直前の error が即カットされないよう lose 音だけ少し遅らせる
        if (delayLose) sfxAfterResult($('#cross'), 'lose', 300);
      },
      calm() ? 0 : 500,
    );
  }

  let lastResult: (() => void) | null = null;
  function win() {
    tut.end();
    over = true;
    busy = true;
    for (const m of mines) if (st[m] === HIDDEN) st[m] = FLAG;
    store.clear('cross');
    buzz(CLEAR);
    sfx('clear');
    let lines: (string | HTMLElement)[];
    if (mode === 'level') {
      const c = streak.won('cross', false),
        got = items.claim(false);
      setLv(level.get() + 1, false);
      recordClear('cross', { noMiss: miss === 0, noItem: !used, lv: level.get() });
      lines = [`${c}連勝`, got];
    } else {
      recordCount('cross', 'free');
      lines = [`フリー ${n}×${n}（${TIER_LABEL[curTier]}）クリア！`];
    }
    const showRes = () =>
      result(
        true,
        praise(),
        lines,
        mode === 'free'
          ? [
              ['条件をかえる', openFree],
              ['もう1問', start, 'primary'],
            ]
          : [
              ['タイトルへ', goHome],
              ['次の盤面', start, 'primary'],
            ],
      );
    lastResult = mode === 'free' ? showRes : null;
    render();
    setTimeout(showRes, calm() ? 0 : 350);
  }

  function hint() {
    if (over || busy) return;
    const h = crossHint(n, mines, rowCounts, colCounts, reg, regionCounts, rules, st, total);
    if (!h) return;
    if (mode === 'level' && !items.use('hint')) return;
    used = true;
    playMark();
    showHintMsg(h.reason);
    if (h.kind === 'flag') {
      st[h.i] = DEFUSED;
      buzz(TAP);
      sfx('tap');
      pulseHint(h.i);
    } else {
      if (st[h.i] === FLAG) st[h.i] = HIDDEN;
      openCells([h.i], h.i);
      if (!over) pulseHint(h.i);
    }
  }

  // ── フリープレイ設定シート ──
  const freeDlg = $<HTMLDialogElement>('#crossFree');
  let draftFree: FreePrefs = loadFreePrefs();

  function renderFreeSheet() {
    const canBlock = crossBlockDims(draftFree.n) !== null;
    if (!canBlock && draftFree.region === 'block') draftFree.region = 'jigsaw';
    for (const seg of freeDlg.querySelectorAll<HTMLElement>('.seg[data-free]')) {
      const key = seg.dataset.free as keyof FreePrefs;
      for (const b of seg.querySelectorAll<HTMLButtonElement>('button')) {
        const val = b.dataset.v!;
        let on = false;
        if (key === 'n') on = Number(val) === draftFree.n;
        else if (key === 'tier') on = Number(val) === draftFree.tier;
        else if (key === 'region') {
          on = val === draftFree.region;
          b.disabled = val === 'block' && !canBlock;
        } else if (key === 'antiAdj') on = (val === 'on') === draftFree.antiAdj;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', String(on));
      }
    }
    const cfg = crossFreeConfig(draftFree.n, draftFree.tier, {
      region: draftFree.region,
      antiAdj: draftFree.antiAdj,
    });
    const note = $('#crossFreeNote');
    const parts = [`爆弾 ${cfg.total}個`];
    if (cfg.rules.region !== 'off') parts.push('領域ごとに個数が変化');
    if (!canBlock) parts.push(`${draftFree.n}×${draftFree.n} はジグソー領域のみ`);
    note.textContent = parts.join('・');
    // レベルモード切替ボタンはフリープレイ中だけ出す
    $('#crossFreeToLevel').hidden = mode !== 'free';
  }

  function openFree() {
    draftFree = loadFreePrefs();
    renderFreeSheet();
    if (!freeDlg.open) freeDlg.showModal();
    freeDlg.focus();
  }

  for (const seg of freeDlg.querySelectorAll<HTMLElement>('.seg[data-free]')) {
    const key = seg.dataset.free as keyof FreePrefs;
    for (const b of seg.querySelectorAll<HTMLButtonElement>('button')) {
      b.onclick = () => {
        if (b.disabled) return;
        const val = b.dataset.v!;
        if (key === 'n') draftFree.n = Number(val);
        else if (key === 'tier') draftFree.tier = Number(val) as CrossTier;
        else if (key === 'region') draftFree.region = val as CrossRegionMode;
        else if (key === 'antiAdj') draftFree.antiAdj = val === 'on';
        buzz(TAP);
        sfx('tap');
        renderFreeSheet();
      };
    }
  }
  const closeFree = () => {
    freeDlg.close();
    if (over && mode === 'free') lastResult?.();
  };
  $('#crossFreeStart').onclick = () => {
    const launchFree = () => {
      saveFreePrefs(draftFree);
      startFree(draftFree);
    };
    freeDlg.close();
    if (mode === 'level') confirmNew('cross', launchFree, dropNote());
    else launchFree();
  };
  $('#crossFreeToLevel').onclick = () => {
    freeDlg.close();
    startLevel();
  };
  $('#crossFreeClose').onclick = closeFree;
  freeDlg.onclick = (e) => {
    if (e.target === freeDlg) closeFree();
  };
  $('#crossFreeBtn').onclick = openFree;

  // ── 操作（タップ＝現在モード / 長押し＝逆操作 / 数字タップ＝コード） ──
  let press: { i: number; x: number; y: number; timer: number; fired: boolean } | null = null;
  const clearPress = () => {
    if (press) {
      clearTimeout(press.timer);
      press = null;
    }
  };
  const cellAt = (e: PointerEvent) => {
    const c = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('#crossBoard .mcell');
    return c ? Number(c.dataset.i) : -1;
  };

  el.oncontextmenu = (e) => e.preventDefault();
  el.onpointerdown = (e) => {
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
      if (flagMode) dig(i);
      else toggleFlag(i);
    }, LONG_PRESS_MS);
    press = { i, x: e.clientX, y: e.clientY, timer, fired: false };
    el.setPointerCapture(e.pointerId);
  };
  el.onpointermove = (e) => {
    if (!press || press.fired) return;
    if (Math.hypot(e.clientX - press.x, e.clientY - press.y) > MOVE_CANCEL_PX) clearPress();
  };
  el.onpointerup = (e) => {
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

  $('#crossLives').onanimationend = (e) => {
    if (e.animationName === 'hit') $('#crossLives').classList.remove('hit');
  };
  for (const b of $('#crossMode').querySelectorAll<HTMLElement>('button')) {
    b.onclick = () => {
      if (over) return;
      const nextFlag = b.dataset.mode === 'flag';
      if (nextFlag !== flagMode) {
        setFlagMode(nextFlag);
        buzz(TAP);
        sfx('tap');
      }
    };
  }
  $('#crossHint').onclick = hint;

  const dropNote = () =>
    mode === 'level' && level.get() > 1 ? `\nLv.${level.get()} → Lv.${level.get() - 1} に下がります` : '';
  const renew = () => (mode === 'free' ? startFree() : confirmNew('cross', startLevel, dropNote()));

  return { start, resume, layout, renew, sync: syncMeta };
})();
