import bombUrl from '../assets/bomb.png';
import boomUrl from '../assets/boom.png';
import { DIST_COLORS, X_SVG } from '../games/dist.ts';
import { div, ITEM_ICON, ribbon } from '../ui.ts';
import { finger, h, img, itemBtn, type Page, scene } from './common.ts';

// BOMB BOOM BANG の部品：小さな盤面
function mini(cols: number, reg: number[]) {
  const b = div('mini');
  b.style.gridTemplateColumns = `repeat(${cols}, auto)`;
  const cells = reg.map((g) => {
    const c = div('cell');
    c.style.setProperty('--c', DIST_COLORS[g]);
    b.append(c);
    return c;
  });
  return { board: b, cells };
}
const put = (c: HTMLElement, what: 'x' | 'p' | 'bad' | 'tip' | '') => {
  c.classList.toggle('bad', what === 'bad');
  c.classList.toggle('tip', what === 'tip');
  c.innerHTML =
    what === 'p' ? img(bombUrl) : what === 'bad' ? img(boomUrl) : what === 'x' || what === 'tip' ? X_SVG : ''; // 本番と同じく、ぱっと切り替えるだけ
};
// 4×4・4色。爆弾は (0,1) (1,3) (2,0) (3,2) に置くと正解
const REG4 = [0, 0, 0, 1, 2, 0, 1, 1, 2, 2, 3, 1, 2, 3, 3, 3];
const ANSWER4 = [1, 7, 8, 14];

// ×の塗り方の図（ルールの「爆弾の周り」と Tips）。理由ごとにまとめて、見出しを出しながら順に塗る。
// 手順：[見出し, マス, 'focus'?]。focus は×にせず、根拠になるマス（色など）を光らせるだけ
type Step = [string, number[], 'focus'?];
// list：見出しを盤面の右に縦に並べておき、上から順に光らせる（見出しが短いとき）。ないときは盤面の上に1つずつ出す
const tipScene =
  (cols: number, reg: number[], steps: Step[], people: number[] = [], list = false) =>
  () =>
    scene((root) => {
      const cap = div('demo-cap'),
        m = mini(cols, reg);
      const items = steps.map(([text]) => h('', text));
      if (list) root.append(h('demo-row', m.board, h('demo-steps', ...items)));
      else root.append(m.board, cap); // 説明は盤面の下
      for (const i of people) put(m.cells[i], 'p');
      // 見せたいマスだけ残して、ほかを薄くする（空なら元に戻す）
      const spot = (cells: number[]) => {
        m.board.classList.toggle('focusing', cells.length > 0);
        m.cells.forEach((c, i) => c.classList.toggle('focus', cells.includes(i)));
      };
      return async (w) => {
        await w(400);
        for (const [k, [text, cells, focus]] of steps.entries()) {
          if (list) items.forEach((e, j) => e.classList.toggle('on', j === k));
          else cap.textContent = text;
          // 根拠のマスを示すときと、項目を並べているとき（爆弾の周り）は、いま紹介しているマス（と爆弾）以外のトーンを落とす
          if (focus || list) spot([...cells, ...people]);
          if (!focus)
            for (const i of cells)
              if (!m.cells[i].classList.contains('tip')) {
                put(m.cells[i], 'tip');
                await w(120);
              } // 前の項目で×にしたマスはそのまま
          await w(focus ? 1400 : 700);
          if (focus) spot([]);
        }
        spot([]);
        if (list) items.forEach((e) => e.classList.remove('on')); // 最後は全体を見せる
        await w(1500);
      };
    });

export const distPages: Page[] = [
  {
    title: 'ルール',
    text: '各行・各列・各色に、爆弾を1つずつ置きます。縦と横は爆風の通り道、斜めも含めた隣は誘爆するので、ほかの爆弾は置けません。',
    demo: () =>
      scene((root) => {
        const m = mini(4, REG4);
        root.append(m.board);
        return async (w) => {
          for (const i of ANSWER4) {
            await w(500);
            put(m.cells[i], 'p');
          }
          await w(1200);
        };
      }),
  },
  {
    title: '爆弾の周りは全部×',
    text: '爆弾を置いたら、同じ列・同じ行・周りの8マス・同じ色には、もう置けません。まとめて×にしておくと見通しがよくなります。',
    demo: tipScene(
      5,
      [1, 1, 1, 2, 2, 1, 1, 2, 2, 2, 3, 3, 0, 2, 4, 3, 3, 4, 0, 0, 3, 4, 4, 4, 0],
      [
        ['縦', [2, 7, 17, 22]],
        ['横', [10, 11, 13, 14]],
        ['周り', [6, 7, 8, 11, 13, 16, 17, 18]],
        ['同じ色', [18, 19, 24]],
      ],
      [12],
      true,
    ),
  },
  {
    title: '操作',
    text: 'タップで×、同じマスをすばやく2回タップで爆弾を置きます。指でなぞると×をまとめて塗れます（×からなぞると消せます）。',
    demo: () =>
      scene((root) => {
        const m = mini(5, [3, 3, 3, 3, 3]);
        root.append(m.board);
        const f = finger(root);
        return async (w) => {
          await w(300);
          await f.tap(m.cells[0], w);
          put(m.cells[0], 'x');
          await w(400);
          await f.tap(m.cells[2], w, 2);
          put(m.cells[2], 'p');
          await w(400);
          await f.drag([m.cells[3], m.cells[4]], w, (c) => put(c as HTMLElement, 'x'));
          await w(800);
        };
      }),
  },
  {
    title: 'ミス',
    text: '正解ではない場所に爆弾を置くと誘爆してミスになり、そのマスは×になります。ミスが3回（ハート3つ）で失敗です。',
    demo: () =>
      scene((root) => {
        const lives = h('lives');
        lives.innerHTML = '<i>♥</i><i>♥</i><i>♥</i><span>ミスあと3回</span>';
        const m = mini(4, REG4);
        root.append(lives, m.board);
        const f = finger(root);
        return async (w) => {
          // 本番と同じ：置いた瞬間に困った顔と赤い枠 → 0.45秒後に×になり、ハートが1つ減って札が揺れる。3回で失敗
          const hearts = [...lives.querySelectorAll('i')],
            text = lives.querySelector('span')!;
          for (const [k, cell] of [0, 5, 13].entries()) {
            await w(400);
            await f.tap(m.cells[cell], w, 2);
            put(m.cells[cell], 'bad');
            await w(450);
            put(m.cells[cell], 'x');
            const left = 2 - k;
            hearts[left].classList.add('lost');
            text.textContent = left ? `ミスあと${left}回` : 'ミス';
            lives.classList.toggle('last', left === 1); // あと1回：赤い札で脈打つ（本番と同じ）
            lives.classList.remove('hit');
            void lives.offsetWidth;
            lives.classList.add('hit');
          }
          await w(700);
          const r = ribbon('失敗…'),
            res = h('result lose');
          res.style.setProperty('--n', String(r.n));
          const title = document.createElement('h2');
          title.innerHTML = r.svg;
          res.append(title);
          root.append(res);
          await w(2200);
        };
      }),
  },
  {
    title: 'ヒント',
    text: 'ヒントを押すと、正解の場所に爆弾を1つ置いてくれます。数に限りがあり、3連勝ごとに1つ増えます。',
    demo: () =>
      scene((root) => {
        const m = mini(4, REG4),
          btn = itemBtn(ITEM_ICON.hint, 'ヒント', 2);
        root.append(h('demo-row', m.board, btn.el));
        const f = finger(root);
        return async (w) => {
          await w(300);
          await f.tap(btn.el, w);
          btn.set(1);
          await w(200);
          put(m.cells[7], 'p');
          await w(1500);
        };
      }),
  },
  {
    title: 'レベル',
    text: 'クリアするとレベルが1つ上がり（Lv.20まで）、盤面が 5×5 から少しずつ広くなります（Lv.16 からは 10×10）。同じ大きさの中でも、かんたん・ふつう・むずかしい・じっくりと少しずつ歯ごたえが上がります。動かした盤面を捨てたり、失敗したりすると1つ下がります。',
    demo: () =>
      scene((root) => {
        root.append(h('demo-lv', 'Lv.2 へ'));
        return async (w) => {
          await w(3000);
        };
      }),
  },
];

export const distTips: Page[] = [
  {
    title: '色が1行に収まっている',
    text: 'ある色のマスが全部同じ行にあれば、その行の爆弾はその色で決まりです。行のほかの色のマスは×になります。列でも同じです。',
    demo: tipScene(
      5,
      [1, 1, 1, 2, 2, 0, 0, 0, 2, 2, 3, 3, 3, 3, 2, 3, 4, 4, 3, 2, 4, 4, 4, 3, 3],
      [
        ['この色は1行に収まっている', [5, 6, 7], 'focus'],
        ['この行のほかの色は×', [8, 9]],
      ],
    ),
  },
  {
    title: 'どこに置いても見張られるマス',
    text: 'ある色のどのマスに爆弾を置いても、隣・同じ行・同じ列になってしまうマスは×です。L字の色の角まわりによく出てきます。',
    demo: tipScene(
      5,
      [1, 1, 1, 2, 2, 1, 0, 3, 2, 2, 4, 0, 0, 2, 2, 4, 4, 3, 3, 2, 4, 4, 3, 3, 3],
      [
        ['この色のどこかに1つ', [6, 11, 12], 'focus'],
        ['どこに置いても見張られる', [7, 10, 16]],
      ],
    ),
  },
  {
    title: '小さい色から',
    text: 'マスの少ない色は、どこかに必ず爆弾が入るので場所がしぼれます。2マスしかない色なら、両方の隣になるマスと、同じ列のほかのマスは×です。',
    demo: tipScene(
      5,
      [1, 1, 1, 2, 2, 1, 1, 0, 2, 2, 3, 3, 0, 2, 4, 3, 3, 3, 4, 4, 3, 3, 4, 4, 4],
      [
        ['2マスしかない色', [7, 12], 'focus'],
        ['両方の隣', [6, 8, 11, 13]],
        ['同じ列', [2, 17, 22]],
      ],
    ),
  },
  {
    title: '2色が2行に収まっている',
    text: '2つの色が同じ2行の中にしかなければ、その2行の2つはその2色で決まりです。2行のほかの色のマスは×になります。3色と3行でも同じです。',
    demo: tipScene(
      5,
      [0, 0, 1, 1, 2, 0, 0, 1, 2, 2, 3, 3, 3, 2, 4, 3, 4, 4, 4, 4, 3, 3, 4, 4, 4],
      [
        ['2色が2行に収まっている', [0, 1, 5, 6, 2, 3, 7], 'focus'],
        ['2行のほかの色は×', [4, 8, 9]],
      ],
    ),
  },
];
