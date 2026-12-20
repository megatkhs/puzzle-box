import bombUrl from '../assets/bomb.png';
import boomUrl from '../assets/boom.png';
import { MINE_DIG_URL, MINE_FLAG_URL } from '../games/mine.ts';
import { div } from '../ui.ts';
import { finger, h, img, type Page, scene } from './common.ts';

// マインスイーパーの部品：小さな盤面（vals: null=未開示, 'f'=旗, 'b'=爆弾, 'bad'=爆発, 0..8=開いた数字）
type MVal = null | 'f' | 'b' | 'bad' | number;
function mineMini(cols: number, vals: MVal[]) {
  const b = div('mini mine-mini');
  b.style.gridTemplateColumns = `repeat(${cols}, auto)`;
  const cells = vals.map((v) => {
    const c = div('mcell');
    setMCell(c, v);
    b.append(c);
    return c;
  });
  return { board: b, cells };
}
function setMCell(c: HTMLElement, v: MVal) {
  c.classList.toggle('open', typeof v === 'number');
  c.classList.toggle('flag', v === 'f');
  c.classList.toggle('bad', v === 'bad');
  if (typeof v === 'number') {
    c.dataset.n = v > 0 ? String(v) : '';
    c.textContent = v > 0 ? String(v) : '';
  } else {
    c.dataset.n = '';
    c.innerHTML = v === 'f' ? img(MINE_FLAG_URL) : v === 'b' ? img(bombUrl) : v === 'bad' ? img(boomUrl) : '';
  }
}

export const minePages: Page[] = [
  {
    title: 'ルール',
    text: '数字は周り8マスの爆弾の数です。爆弾以外のマスを全部開けるとクリア。どの盤面も運に頼らず、論理だけで解けます。',
    demo: () =>
      scene((root) => {
        const m = mineMini(4, [0, 1, null, null, 0, 1, 2, null, 0, 0, 1, 1, 0, 0, 0, 0]);
        root.append(m.board);
        const f = finger(root);
        return async (w) => {
          await w(400);
          await f.tap(m.cells[2], w);
          setMCell(m.cells[2], 'f');
          await w(450);
          await f.tap(m.cells[7], w);
          setMCell(m.cells[7], 'f');
          await w(400);
          await f.tap(m.cells[3], w);
          setMCell(m.cells[3], 2);
          await w(1400);
        };
      }),
  },
  {
    title: '掘る／旗と長押し',
    text: '下のスイッチで「掘る」と「旗」を切り替えます。マスを長押しすると、今のモードとは逆の操作（旗を立てる／外す）ができます。',
    demo: () =>
      scene((root) => {
        const m = mineMini(4, [1, null, null, 0, 1, 1, 1, 0]);
        const sw = h('mine-switch');
        sw.inert = true;
        sw.innerHTML = `<button type="button" data-mode="dig" aria-pressed="true"><img src="${MINE_DIG_URL}" alt=""><span>掘る</span></button><button type="button" data-mode="flag" aria-pressed="false"><img src="${MINE_FLAG_URL}" alt=""><span>旗</span></button>`;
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
          setMCell(m.cells[1], 'f');
          await w(350);
          await f.tap(digBtn, w);
          setSw(false);
          await w(250);
          await f.tap(m.cells[2], w);
          setMCell(m.cells[2], 1);
          await w(1200);
        };
      }),
  },
  {
    title: 'まとめて開く',
    text: '開いた数字マスの周りに、その数と同じだけの旗が立っていたら、数字をタップすると残りのマスをまとめて開けます。',
    demo: () =>
      scene((root) => {
        const m = mineMini(4, [null, 'f', null, 0, null, 2, null, 0, null, 'f', null, 0]);
        root.append(m.board);
        const f = finger(root);
        return async (w) => {
          await w(450);
          await f.tap(m.cells[5], w);
          for (const [idx, val] of [
            [0, 1],
            [2, 1],
            [4, 2],
            [6, 2],
            [8, 1],
            [10, 1],
          ] as const)
            setMCell(m.cells[idx], val);
          await w(1500);
        };
      }),
  },
  {
    title: 'ミスとヒント',
    text: '爆弾を開けてしまうとミスになり、そのマスは確定の旗に変わります。ミスが3回（ハート3つ）で失敗です。ヒントは論理的にわかる1手を教えてくれ、3連勝ごとに1つ増えます。',
    demo: () =>
      scene((root) => {
        const lives = h('lives');
        lives.innerHTML = '<i>♥</i><i>♥</i><i>♥</i><span>ミスあと3回</span>';
        const m = mineMini(3, [1, null, 1, 1, 1, 1]);
        root.append(lives, m.board);
        const f = finger(root);
        return async (w) => {
          await w(400);
          await f.tap(m.cells[1], w);
          setMCell(m.cells[1], 'bad');
          await w(450);
          setMCell(m.cells[1], 'f');
          lives.querySelectorAll('i')[2].classList.add('lost');
          lives.querySelector('span')!.textContent = 'ミスあと2回';
          lives.classList.remove('hit');
          void lives.offsetWidth;
          lives.classList.add('hit');
          await w(1600);
        };
      }),
  },
  {
    title: 'レベル',
    text: 'クリアするとレベルが1つ上がり（Lv.20まで）、盤面が少しずつ広く・爆弾が多くなります。Lv.7 からは少し歯ごたえのある推論も出てきます。動かした盤面を捨てたり失敗したりすると1つ下がります。',
    demo: () =>
      scene((root) => {
        root.append(h('demo-lv', 'Lv.2 へ'));
        return async (w) => {
          await w(3000);
        };
      }),
  },
];

export const mineTips: Page[] = [
  {
    title: '数字と同じ数の空きマス',
    text: '数字の周りにある未開示のマスが、ちょうど数字と同じ数なら、全部爆弾です。まずはここから旗を立てていきます。',
    demo: () =>
      scene((root) => {
        const cap = div('demo-cap');
        const m = mineMini(3, [null, null, 1, 2, 2, 1, 0, 0, 0]);
        root.append(m.board, cap);
        return async (w) => {
          await w(400);
          cap.textContent = '「2」の周りに空きが2マス';
          m.board.classList.add('focusing');
          [0, 1, 4].forEach((i) => m.cells[i].classList.add('focus'));
          await w(900);
          setMCell(m.cells[0], 'f');
          await w(300);
          setMCell(m.cells[1], 'f');
          await w(1000);
          m.board.classList.remove('focusing');
          await w(1200);
        };
      }),
  },
  {
    title: '1-2-1 の並び',
    text: '壁沿いに「1-2-1」と並んだら、爆弾は両側の「1」の前、真ん中の「2」の前は必ず安全です。',
    demo: () =>
      scene((root) => {
        const cap = div('demo-cap');
        const m = mineMini(5, [null, null, null, null, null, 1, 1, 2, 1, 1, 0, 0, 0, 0, 0]);
        root.append(m.board, cap);
        return async (w) => {
          await w(400);
          cap.textContent = '両側の「1」の前が爆弾';
          setMCell(m.cells[1], 'f');
          await w(250);
          setMCell(m.cells[3], 'f');
          await w(700);
          cap.textContent = '真ん中の前は安全！';
          setMCell(m.cells[2], 2);
          await w(1600);
        };
      }),
  },
  {
    title: '1-2-2-1 の並び',
    text: '壁沿いに「1-2-2-1」と並んだら、2つの「2」の前のマスが爆弾になり、端の「1」の前は安全です。',
    demo: () =>
      scene((root) => {
        const cap = div('demo-cap');
        const m = mineMini(6, [null, null, null, null, null, null, 0, 1, 2, 2, 1, 0]);
        root.append(m.board, cap);
        return async (w) => {
          await w(400);
          cap.textContent = '2つの「2」の前が爆弾';
          setMCell(m.cells[2], 'f');
          await w(250);
          setMCell(m.cells[3], 'f');
          await w(700);
          cap.textContent = '両端の「1」の前は安全！';
          setMCell(m.cells[1], 1);
          await w(250);
          setMCell(m.cells[4], 1);
          await w(1500);
        };
      }),
  },
];
