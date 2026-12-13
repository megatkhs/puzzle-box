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

  // 説明用の小さな盤面。marks[マス] = x / p（人）/ bad（ルール違反の人）/ tip（Tips で「×にできる」と示すマス）
  type Mark = 'x' | 'p' | 'bad' | 'tip';
  function mini(cols: number, reg: number[], marks: Record<number, Mark>) {
    const b = div('mini');
    b.style.gridTemplateColumns = `repeat(${cols}, auto)`;
    reg.forEach((g, i) => {
      const c = div('cell'), m = marks[i];
      c.style.setProperty('--c', DIST_COLORS[g]);
      if (m === 'x') c.innerHTML = X_SVG;
      if (m === 'p') c.innerHTML = faceImg(smileUrl);
      if (m === 'bad') { c.innerHTML = faceImg(closeUrl); c.classList.add('bad'); }
      if (m === 'tip') { c.innerHTML = X_SVG; c.classList.add('tip'); }
      b.append(c);
    });
    return b;
  }
  // 4×4・4色。人は (0,1) (1,3) (2,0) (3,2) に置くと正解
  const REG4 = [0, 0, 0, 1, 2, 0, 1, 1, 2, 2, 3, 1, 2, 3, 3, 3];
  const tile = (k: number, ...cls: string[]) => { const e = tileEl(k); e.classList.add('flat', ...cls); return e; };
  const tray = (ks: number[]) => h('traybox', ...range(4).map(i => { const s = div('slot'); if (ks[i] !== undefined) s.append(tile(ks[i])); return s; }));

  interface Page { title: string; text: string; demo?: () => HTMLElement }
  const PAGES: Record<string, Page[]> = {
    dist: [
      { title: 'ルール', text: '各行・各列・各色に、1人ずつ置きます。人どうしは、斜めも含めて隣り合ってはいけません。',
        demo: () => h('demo', item('○ 正解の例', mini(4, REG4, { 1: 'p', 7: 'p', 8: 'p', 14: 'p' }))) },
      { title: '操作', text: 'タップで×、同じマスを素早く2回タップで人を置きます。指でなぞると×をまとめて塗れて、×からなぞると消せます。ヒントは数に限りがあり、3連勝ごとに1つ増えます。',
        demo: () => h('demo', item('タップ', mini(1, [3], { 0: 'x' })), item('2回タップ', mini(1, [3], { 0: 'p' })),
          item('なぞる', mini(4, [3, 3, 3, 3], { 0: 'x', 1: 'x', 2: 'x', 3: 'x' }))) },
      { title: 'ミス', text: '正解ではない場所に人を置くとミスで、そのマスは×になります。ミスが3回（ハート3つ）で失敗です。人を置く前に、×でしぼり込んでおきましょう。' },
      { title: 'ルール違反', text: '同じ行・列・色に2人いたり、隣り合っていたりすると、困った顔と赤い枠になります。',
        demo: () => h('demo', item('✕ 斜めに隣', mini(4, REG4, { 1: 'bad', 6: 'bad' })), item('✕ 同じ行・同じ色', mini(4, REG4, { 0: 'bad', 2: 'bad' }))) },
    ],
    bang: [
      { title: 'ルール', text: 'パイをタップすると下のトレイに入ります。同じパイが2枚そろうと消えます。全部消せたらクリアで、レベルが1つ上がります（Lv.20まで）。動かした盤面を「新しい盤面」で捨てると1つ下がります。',
        demo: () => h('demo', item('2枚そろうと消える', tray([33, 33, 4]))) },
      { title: '気をつけること', text: 'トレイ（4マス）がいっぱいになったら、1手戻すで続けられます。1手戻すとシャッフルは数に限りがあり、宝箱を開けると増えます。1手戻すが残っていなければ負けです。上に重なっているパイや、左右の両方をはさまれたパイは、まだ取れません。Lv.4 までは取れないパイが暗くなりますが、Lv.5 からは自分で見分けます（設定で、ずっと暗くすることもできます）。',
        demo: () => h('demo', item('✕ 満杯', tray([0, 9, 18, 27])), item('取れない', tile(22, 'blocked'))) },
      { title: 'コンボと宝箱', text: '続けてそろえるとコンボが伸びます（右上）。取れないパイをタップすると切れます。そろえるたびに「100 × コンボ数」の得点が入るので、つなぐほど高得点。トレイを空にすると 1.5 倍。2手以内にそろえられないピンチになってから、抜け出してそろえると 2 倍のボーナス。クリアすると今日のベストと自己ベストが記録されます。ときどき混ざる宝箱パイをそろえると宝箱、鍵パイをそろえると鍵がもらえます（左上）。宝箱と鍵が1つずつそろうと開いて、お助けアイテムが出てきます。',
        demo: () => h('demo', item('宝箱パイ', tile(35)), item('鍵パイ', tile(34))) },
    ],
  };

  // 絞り方のコツ（ソーシャルディスタンス）。図の赤い×が、そのコツで×にできるマス
  const tips = (...is: number[]) => Object.fromEntries(is.map(i => [i, 'tip'])) as Record<number, Mark>;
  const TIPS: Record<string, Page[]> = {
    dist: [
      { title: '小さい色から', text: 'マスの少ない色は、どこかに必ず人が入るので場所がしぼれます。2マスしかない色なら、両方の隣になるマスと、同じ列のほかのマスは×です。',
        demo: () => h('demo', mini(5, [1, 1, 1, 2, 2, 1, 1, 0, 2, 2, 3, 3, 0, 2, 4, 3, 3, 3, 4, 4, 3, 3, 4, 4, 4], tips(2, 6, 8, 11, 13, 17, 22))) },
      { title: '人の周りは全部×', text: '人を置いたら、同じ行・同じ列・同じ色と、周りの8マスには、もう誰も置けません。まとめて×にしておくと見通しがよくなります。',
        demo: () => h('demo', mini(5, [1, 1, 1, 2, 2, 1, 1, 2, 2, 2, 3, 3, 0, 2, 4, 3, 3, 4, 0, 0, 3, 4, 4, 4, 0], { ...tips(2, 6, 7, 8, 10, 11, 13, 14, 16, 17, 18, 19, 22, 24), 12: 'p' })) },
      { title: '色が1行に収まっている', text: 'ある色のマスが全部同じ行にあれば、その行の人はその色で決まりです。行のほかの色のマスは×になります。列でも同じです。',
        demo: () => h('demo', mini(5, [1, 1, 1, 2, 2, 0, 0, 0, 2, 2, 3, 3, 3, 3, 2, 3, 4, 4, 3, 2, 4, 4, 4, 3, 3], tips(8, 9))) },
      { title: '2色が2行に収まっている', text: '2つの色が同じ2行の中にしかなければ、その2行の2人はその2色で決まりです。2行のほかの色のマスは×になります。3色と3行でも同じです。',
        demo: () => h('demo', mini(5, [0, 0, 1, 1, 2, 0, 0, 1, 2, 2, 3, 3, 3, 2, 4, 3, 4, 4, 4, 4, 3, 3, 4, 4, 4], tips(4, 8, 9))) },
      { title: 'どこに置いても見張られるマス', text: 'ある色のどのマスに人を置いても、隣・同じ行・同じ列になってしまうマスは×です。L字の色の角まわりによく出てきます。',
        demo: () => h('demo', mini(5, [1, 1, 1, 2, 2, 1, 0, 3, 2, 2, 4, 0, 0, 2, 2, 4, 4, 3, 3, 2, 4, 4, 3, 3, 3], tips(7, 10, 16))) },
    ],
  };

  let id = '', idx = 0, count = 0, tab: 'rules' | 'tips' = 'rules';
  // 遊び方と Tips の切り替え（Tips があるゲームだけ出す）
  const tabs = $('#helpTabs');
  for (const b of tabs.querySelectorAll<HTMLElement>('button')) b.onclick = () => open(id, b.dataset.tab as typeof tab);
  function open(gameId: string, which: typeof tab = 'rules') {
    id = gameId; tab = TIPS[id] ? which : 'rules';
    tabs.hidden = !TIPS[id];
    for (const b of tabs.querySelectorAll<HTMLElement>('button')) b.classList.toggle('on', b.dataset.tab === tab);
    const ps = tab === 'tips' ? TIPS[id] : PAGES[id];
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
    if (!dlg.open) dlg.showModal();
    pages.scrollLeft = 0;
    sync(0);
  }
  function sync(i: number) {
    idx = i;
    [...dots.children].forEach((d, j) => d.classList.toggle('on', j === i));
    prev.textContent = i === 0 ? '閉じる' : '戻る';
    next.textContent = i < count - 1 ? '次へ' : tab === 'tips' ? '閉じる' : 'はじめる';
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
