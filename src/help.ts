import smileUrl from './assets/face-smile.png';
import closeUrl from './assets/face-close.png';
import { range } from './gen.ts';
import { $, div, kv, tileEl } from './ui.ts';
import { DIST_COLORS, X_SVG } from './games/dist.ts';

// ── 遊び方（初回は自動で、？ボタンでいつでも出す） ──
export const Help = (() => {
  const dlg = $<HTMLDialogElement>('#help'), pages = $('#helpPages'), dots = $('#helpDots');
  const prev = $('#helpPrev'), next = $('#helpNext');
  const seen = kv('puzzle-box:seen:');
  const h = (cls: string, ...kids: (Node | string)[]) => { const e = div(cls); e.append(...kids); return e; };
  const item = (cap: string, ...nodes: Node[]) => h('demo-item', ...nodes, h('cap', cap));
  const faceImg = (src: string) => `<img src="${src}" alt="">`;

  // 説明用の小さな盤面。marks[マス] = x / p（人）/ bad（ルール違反の人）
  function mini(cols: number, reg: number[], marks: Record<number, 'x' | 'p' | 'bad'>) {
    const b = div('mini');
    b.style.gridTemplateColumns = `repeat(${cols}, auto)`;
    reg.forEach((g, i) => {
      const c = div('cell'), m = marks[i];
      c.style.setProperty('--c', DIST_COLORS[g]);
      if (m === 'x') c.innerHTML = X_SVG;
      if (m === 'p') c.innerHTML = faceImg(smileUrl);
      if (m === 'bad') { c.innerHTML = faceImg(closeUrl); c.classList.add('bad'); }
      b.append(c);
    });
    return b;
  }
  // 4×4・4色。人は (0,1) (1,3) (2,0) (3,2) に置くと正解
  const REG4 = [0, 0, 0, 1, 2, 0, 1, 1, 2, 2, 3, 1, 2, 3, 3, 3];
  const tile = (k: number, ...cls: string[]) => { const e = tileEl(k); e.classList.add('flat', ...cls); return e; };
  const tray = (ks: number[]) => h('traybox', ...range(7).map(i => { const s = div('slot'); if (ks[i] !== undefined) s.append(tile(ks[i])); return s; }));

  interface Page { title: string; text: string; demo?: () => HTMLElement }
  const PAGES: Record<string, Page[]> = {
    dist: [
      { title: 'ルール', text: '各行・各列・各色に、1人ずつ置きます。人どうしは、斜めも含めて隣り合ってはいけません。',
        demo: () => h('demo', item('○ 正解の例', mini(4, REG4, { 1: 'p', 7: 'p', 8: 'p', 14: 'p' }))) },
      { title: '操作', text: 'タップで×、同じマスを素早く2回タップで人を置きます。指でなぞると×をまとめて塗れて、×からなぞると消せます。',
        demo: () => h('demo', item('タップ', mini(1, [3], { 0: 'x' })), item('2回タップ', mini(1, [3], { 0: 'p' })),
          item('なぞる', mini(4, [3, 3, 3, 3], { 0: 'x', 1: 'x', 2: 'x', 3: 'x' }))) },
      { title: 'ルール違反', text: '同じ行・列・色に2人いたり、隣り合っていたりすると、困った顔と赤い枠になります。',
        demo: () => h('demo', item('✕ 斜めに隣', mini(4, REG4, { 1: 'bad', 6: 'bad' })), item('✕ 同じ行・同じ色', mini(4, REG4, { 0: 'bad', 2: 'bad' }))) },
    ],
    sh: [
      { title: 'ルール', text: '同じ絵柄のパイを2枚選ぶと消えます。全部消せたらクリアです。',
        demo: () => h('demo', item('1枚目', tile(27, 'sel')), item('2枚目', tile(27, 'sel')), h('cap', '→ 消える')) },
      { title: '取れるパイ', text: '上に何も乗っていなくて、左右のどちらかが空いているパイだけ取れます。両側をはさまれたパイや、上に乗られたパイは暗くなっていて、まだ取れません。',
        demo: () => h('demo', h('tilerow', item('取れる', tile(2)), item('取れない', tile(13, 'blocked')), item('取れる', tile(28)))) },
      { title: '困ったら', text: 'ヒントで取れる組が光ります。1手戻す・シャッフル（必ず解ける並びに配り直す）もいつでも使えます。' },
    ],
    tr: [
      { title: 'ルール', text: 'パイをタップすると下のトレイに入ります。同じパイが3枚そろうと消えます。全部消せたらクリアです。',
        demo: () => h('demo', item('3枚そろうと消える', tray([33, 33, 33, 4]))) },
      { title: '気をつけること', text: 'トレイ（7マス）がいっぱいになると負けです。でも1手戻すで続けられます。暗いパイは上に重なっているので、まだ取れません。',
        demo: () => h('demo', item('✕ 満杯', tray([0, 9, 18, 27, 5, 14, 30])), item('取れない', tile(22, 'blocked'))) },
    ],
  };

  let id = '', idx = 0, count = 0;
  function open(gameId: string) {
    id = gameId;
    const ps = PAGES[id];
    count = ps.length;
    pages.replaceChildren(...ps.map(p => {
      const e = div('page');
      e.innerHTML = '<h3></h3><p></p>';
      e.querySelector('h3')!.textContent = p.title;
      e.querySelector('p')!.textContent = p.text;
      if (p.demo) e.append(p.demo());
      return e;
    }));
    dots.replaceChildren(...ps.map(() => document.createElement('i')));
    dlg.showModal();
    pages.scrollLeft = 0;
    sync(0);
  }
  function sync(i: number) {
    idx = i;
    [...dots.children].forEach((d, j) => d.classList.toggle('on', j === i));
    prev.textContent = i === 0 ? '閉じる' : '戻る';
    next.textContent = i === count - 1 ? 'はじめる' : '次へ';
  }
  const go = (i: number) => pages.scrollTo({ left: i * pages.clientWidth, behavior: 'smooth' });
  pages.onscroll = () => { const i = Math.round(pages.scrollLeft / pages.clientWidth); if (i !== idx) sync(i); };
  prev.onclick = () => idx === 0 ? dlg.close() : go(idx - 1);
  next.onclick = () => idx === count - 1 ? dlg.close() : go(idx + 1);
  dlg.onclose = () => seen.save(id, 1); // 閉じ方によらず、一度見たら次から自動では出さない
  for (const b of document.querySelectorAll<HTMLElement>('[data-help]')) b.onclick = () => open(b.dataset.help!);

  return {
    firstTime(gameId: string) { if (!seen.load(gameId)) open(gameId); },
    close() { if (dlg.open) dlg.close(); },
  };
})();
