import bombUrl from '../assets/bomb.png';
import { CROSS_DIG_URL, CROSS_FLAG_URL } from '../games/cross.ts';
import { div } from '../ui.ts';
import { finger, h, img, type Page, scene } from './common.ts';

type CVal = null | 'f' | 'b' | number;
function crossMini(n: number, rowClues: number[], colClues: number[], vals: CVal[]) {
  const b = div('mini cross-mini');
  b.style.gridTemplateColumns = `var(--cw) repeat(${n}, var(--cs))`;
  b.style.gridTemplateRows = `var(--cw) repeat(${n}, var(--cs))`;
  const corner = div('cx-corner');
  corner.innerHTML = img(bombUrl);
  b.append(corner);
  const cols = colClues.map((v) => {
    const e = div('cx-clue col');
    e.textContent = String(v);
    b.append(e);
    return e;
  });
  const rows: HTMLElement[] = [];
  const cells: HTMLElement[] = [];
  for (let r = 0; r < n; r++) {
    const rc = div('cx-clue row');
    rc.textContent = String(rowClues[r]);
    b.append(rc);
    rows.push(rc);
    for (let c = 0; c < n; c++) {
      const cell = div('mcell');
      setCCell(cell, vals[r * n + c]);
      b.append(cell);
      cells.push(cell);
    }
  }
  return { board: b, rows, cols, cells };
}
function setCCell(c: HTMLElement, v: CVal) {
  c.classList.toggle('open', typeof v === 'number');
  c.classList.toggle('flag', v === 'f');
  if (typeof v === 'number') {
    c.dataset.n = v > 0 ? String(v) : '';
    c.textContent = v > 0 ? String(v) : '';
  } else {
    c.dataset.n = '';
    c.innerHTML = v === 'f' ? img(CROSS_FLAG_URL) : v === 'b' ? img(bombUrl) : '';
  }
}

export const crossPages: Page[] = [
  {
    title: 'ルール',
    text: 'マスの中の数字は周り8マスの爆弾の数、上と左の数字はその列・行にある爆弾の合計です。運に頼らず論理だけで解けます。',
    demo: () =>
      scene((root) => {
        const m = crossMini(3, [1, 0, 1], [1, 0, 1], [null, null, null, null, 2, null, null, null, null]);
        root.append(m.board);
        const f = finger(root);
        return async (w) => {
          await w(400);
          m.rows[1].classList.add('done');
          m.cols[1].classList.add('done');
          await f.tap(m.cells[3], w);
          setCCell(m.cells[3], 1);
          await w(250);
          await f.tap(m.cells[5], w);
          setCCell(m.cells[5], 1);
          await w(250);
          await f.tap(m.cells[2], w);
          setCCell(m.cells[2], 0);
          await w(350);
          await f.tap(m.cells[0], w);
          setCCell(m.cells[0], 'f');
          m.rows[0].classList.add('done');
          m.cols[0].classList.add('done');
          await w(1300);
        };
      }),
  },
  {
    title: '追加ルール',
    text: 'レベルが上がると「ブロック／色領域（上のチップで色ごとの爆弾数がわかり、タップで強調表示）」「隣り合わせ禁止（上下左右で爆弾が隣り合わない）」が加わります。',
    demo: () =>
      scene((root) => {
        const wrap = div('cross-rules');
        for (const t of ['ブロック／色領域', '隣り合わせ禁止']) {
          wrap.append(Object.assign(div('cx-tag'), { textContent: t }));
        }
        const m = crossMini(3, [1, 0, 1], [1, 0, 1], ['f', null, null, null, null, null, null, null, 'f']);
        root.append(wrap, m.board);
        return async (w) => {
          await w(600);
          setCCell(m.cells[1], 1);
          setCCell(m.cells[3], 1);
          await w(1800);
        };
      }),
  },
  {
    title: '掘る／旗と長押し',
    text: '下のスイッチで「掘る」と「旗」を切り替えます。長押しすると逆の操作ができ、開いた数字の周りに同じ数だけ旗が立っていたらタップでまとめて開けます。',
    demo: () =>
      scene((root) => {
        const m = crossMini(3, [1, 0, 0], [0, 1, 0], [null, null, 1, 1, 1, 1, 0, 0, 0]);
        const sw = h('mine-switch');
        sw.inert = true;
        sw.innerHTML = `<button type="button" data-mode="dig" aria-pressed="true"><img src="${CROSS_DIG_URL}" alt=""><span>掘る</span></button><button type="button" data-mode="flag" aria-pressed="false"><img src="${CROSS_FLAG_URL}" alt=""><span>旗</span></button>`;
        const digBtn = sw.querySelector<HTMLElement>('[data-mode="dig"]')!,
          flagBtn = sw.querySelector<HTMLElement>('[data-mode="flag"]')!;
        const setSw = (flag: boolean) => {
          sw.classList.toggle('is-flag', flag);
          digBtn.setAttribute('aria-pressed', String(!flag));
          flagBtn.setAttribute('aria-pressed', String(flag));
        };
        root.append(m.board, sw);
        const f = finger(root);
        return async (w) => {
          await w(350);
          await f.tap(flagBtn, w);
          setSw(true);
          await w(250);
          await f.tap(m.cells[1], w);
          setCCell(m.cells[1], 'f');
          m.rows[0].classList.add('done');
          m.cols[1].classList.add('done');
          await w(350);
          await f.tap(digBtn, w);
          setSw(false);
          await w(250);
          await f.tap(m.cells[0], w);
          setCCell(m.cells[0], 1);
          await w(1200);
        };
      }),
  },
  {
    title: 'レベルとフリープレイ',
    text: 'レベルは Lv.20 まであり、ヒントは3連勝ごとに1つ増えます。下の「フリー」からはサイズやルールを自由に選んで、記録を気にせず何度も遊べます（ヒントも使い放題）。',
    demo: () =>
      scene((root) => {
        root.append(h('demo-lv', 'Lv.1〜20 ＋ フリー'));
        return async (w) => {
          await w(3000);
        };
      }),
  },
];

export const crossTips: Page[] = [
  {
    title: '「0」の行と列は全部安全',
    text: '上や左の数字が「0」になっていたら、その列・行の未開示マスはすべて爆弾なし。まずはここから一気に開けましょう。',
    demo: () =>
      scene((root) => {
        const cap = div('demo-cap');
        const m = crossMini(3, [1, 0, 1], [1, 1, 0], [null, null, null, null, null, null, null, null, null]);
        root.append(m.board, cap);
        return async (w) => {
          await w(400);
          cap.textContent = '2行目は「0」なので全部安全！';
          m.board.classList.add('focusing');
          m.rows[1].classList.add('focus');
          [3, 4, 5].forEach((i) => m.cells[i].classList.add('focus'));
          await w(800);
          setCCell(m.cells[3], 2);
          setCCell(m.cells[4], 2);
          setCCell(m.cells[5], 1);
          await w(900);
          m.board.classList.remove('focusing');
          await w(1000);
        };
      }),
  },
  {
    title: '隣り合わせ禁止の上下左右は安全',
    text: '「隣り合わせ禁止」のルールがあるとき、旗を立てたマスの上下左右は必ず安全です（斜めには爆弾が来ることもあります）。',
    demo: () =>
      scene((root) => {
        const cap = div('demo-cap');
        const m = crossMini(3, [1, 1, 0], [0, 1, 1], [null, null, null, null, 'f', null, null, null, null]);
        root.append(m.board, cap);
        return async (w) => {
          await w(400);
          cap.textContent = '旗の上下左右は安全！';
          setCCell(m.cells[1], 2);
          setCCell(m.cells[3], 1);
          setCCell(m.cells[5], 2);
          setCCell(m.cells[7], 1);
          await w(1600);
        };
      }),
  },
];
