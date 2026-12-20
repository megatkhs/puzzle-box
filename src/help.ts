import bombUrl from './assets/bomb.png';
import boomUrl from './assets/boom.png';
import { range } from './gen.ts';
import { $, div, kv, tileEl, giftEl, faceUrl, ribbon, ITEM_ICON } from './ui.ts';
import { DIST_COLORS, X_SVG } from './games/dist.ts';
import { comboWord } from './games/bang.ts';
import { flaskEl, boomFx, reflow } from './games/ball.ts';
import { stickEl } from './games/park.ts';
import { MINE_FLAG_URL, MINE_DIG_URL } from './games/mine.ts';
import { DIRS, type Stick } from './gen.ts';

// ── 遊び方（初回は自動で、？ボタンでいつでも出す） ──
// 1ページ・1つの話題。短い説明の下に、そのページの内容を実際の操作のように見せる図（デモ）を置き、開いているページのデモだけをループ再生する
export const Help = (() => {
  const dlg = $<HTMLDialogElement>('#help'),
    pages = $('#helpPages'),
    dots = $('#helpDots');
  const prev = $('#helpPrev'),
    next = $('#helpNext');
  const seen = kv('puzzle-box:seen:');
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const h = (cls: string, ...kids: (Node | string)[]) => {
    const e = div(cls);
    e.append(...kids);
    return e;
  };
  const img = (src: string) => `<img src="${src}" alt="">`;
  // 本物と同じアイテムボタン（.sq）。押せない飾り。0個になると本物と同じく灰色の数字になる
  const itemBtn = (icon: string, label: string, n: number) => {
    const b = document.createElement('button');
    b.className = 'sq';
    b.inert = true;
    b.innerHTML = `<img class="ico" src="${icon}" alt="">${label}<span class="count">${n}</span>`;
    return {
      el: b,
      set: (v: number) => {
        b.querySelector('.count')!.textContent = String(v);
        b.disabled = v <= 0;
      },
    };
  };

  // ── デモの仕組み ──
  // scene(build)：build が図を組み立てて、動かし方（play）を返す。ループのたびに組み立て直すので、毎回同じ所から始まる
  type Wait = (ms: number) => Promise<void>;
  type Play = (w: Wait) => Promise<void>;
  interface Demo {
    el: HTMLElement;
    play(w: Wait, again?: boolean): Promise<void>;
  }
  function scene(build: (root: HTMLElement) => Play | void, style = ''): Demo {
    const el = div('demo');
    el.style.cssText = style;
    const reset = () => {
      el.replaceChildren();
      return build(el);
    };
    reset();
    // 始めるたびに、前の回の消える動き（途中でページを移った場合も）を取り消す。繰り返しで消えたあとだけ、組み直した場面をふわっと出す（ページを開いたときはそのまま）
    return {
      el,
      play: async (w, again = false) => {
        el.getAnimations().forEach((a) => a.cancel());
        const go = reset();
        if (again) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 250 });
        if (go) await go(w);
      },
    };
  }
  let ctl: AbortController | null = null,
    demos: (Demo | null)[] = [];
  function run(i: number) {
    ctl?.abort();
    const d = demos[i];
    if (!d || !dlg.open) return;
    const c = (ctl = new AbortController());
    const wait: Wait = (ms) =>
      new Promise((res, rej) => {
        const t = setTimeout(res, ms);
        c.signal.addEventListener(
          'abort',
          () => {
            clearTimeout(t);
            rej(new Error('stop'));
          },
          { once: true },
        );
      });
    void (async () => {
      // 1回分が終わったら、最後の場面を少し見せてからふわっと消して、次の回へ（いきなり最初に戻らない）
      try {
        let again = false;
        do {
          await d.play(wait, again);
          again = true;
          await wait(900);
          if (calm()) break;
          d.el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 350, fill: 'forwards' });
          await wait(450);
        } while (true);
      } catch {
        /* ページを移った・閉じた */
      }
    })();
  }

  // ── デモの部品 ──
  const center = (e: Element, root: Element) => {
    const a = e.getBoundingClientRect(),
      r = root.getBoundingClientRect();
    return { x: a.left - r.left + a.width / 2, y: a.top - r.top + a.height / 2 };
  };
  // e を dest に移し、元の位置から飛ばす（FLIP。大きさの違いも中心どうしで合わせる）
  async function moveTo(e: HTMLElement, dest: HTMLElement, ms = 300) {
    const a = e.getBoundingClientRect();
    e.classList.add('flat');
    dest.append(e);
    const b = e.getBoundingClientRect(); // 重なりの中の牌（位置指定）も、移った先では並べて置く
    e.style.cssText += ';position:relative;z-index:5'; // 動いている間は、盤面の重なったパイ（位置指定あり）より前に描く
    await e.animate(
      [
        {
          transform: `translate(${a.left + a.width / 2 - b.left - b.width / 2}px, ${a.top + a.height / 2 - b.top - b.height / 2}px) scale(${a.width / b.width})`,
        },
        { transform: 'none' },
      ],
      { duration: ms, easing: 'ease-out' },
    ).finished;
    e.style.position = e.style.zIndex = '';
  }
  // 指（丸い印）。移動中は見せず、操作する場所にふわっと現れて、少しためてから押す（これから操作する、という間）。押したら消える
  function finger(root: HTMLElement) {
    const f = div('finger');
    root.append(f);
    // dx：真ん中から横にずらす量（幅に対する割合）。半分隠れたパイは見えている側を押す
    const at = (e: Element, dx = 0) => {
      const c = center(e, root);
      f.style.translate = `${c.x + e.getBoundingClientRect().width * dx}px ${c.y + 6}px`;
    };
    const show = async (e: Element, w: Wait, dx = 0) => {
      at(e, dx);
      f.animate(
        [
          { scale: 1.8, opacity: 0 },
          { scale: 1, opacity: 1 },
        ],
        { duration: 300, easing: 'ease-out', fill: 'forwards' },
      );
      await w(450); // 現れてから押すまでの余韻
    };
    const press = async (w: Wait) => {
      f.animate([{ scale: 1 }, { scale: 0.7 }, { scale: 1 }], { duration: 200, composite: 'add' });
      await w(200);
    };
    const hide = () => f.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: 'forwards' });
    return {
      // times 回タップ（2回なら、消えずに続けて押す）
      async tap(e: Element, w: Wait, times = 1, dx = 0) {
        await show(e, w, dx);
        for (let i = 0; i < times; i++) {
          await press(w);
          if (i < times - 1) await w(60);
        }
        hide();
        await w(150);
      },
      // なぞる：最初のマスで現れて押し、指を見せたまま順にマスを通る。通るたびに onPass
      async drag(path: Element[], w: Wait, onPass: (e: Element) => void) {
        await show(path[0], w);
        await press(w);
        onPass(path[0]);
        f.style.transition = 'translate .28s linear';
        for (const e of path.slice(1)) {
          at(e);
          await w(280);
          onPass(e);
        }
        f.style.transition = '';
        await w(150);
        hide();
        await w(150);
      },
    };
  }
  const pop = (e: Element, ms = 300) =>
    e.animate([{ scale: 0, opacity: 0 }, { scale: 1.15, opacity: 1, offset: 0.6 }, { scale: 1 }], {
      duration: ms,
      easing: 'ease-out',
    }).finished;
  const shake = (e: Element) =>
    e.animate([{ translate: '0' }, { translate: '-4px' }, { translate: '4px' }, { translate: '0' }], { duration: 250 })
      .finished;
  // ボール仕分けの部品：フラスコの上の n 個を口の上へ持ち上げる・a の上の n 個を b へ移す（本物と同じく、行き先の口の上を通って落ちる）
  const lift = (f: HTMLElement, n: number) =>
    [...f.children]
      .slice(-n)
      .forEach((b) => (b as HTMLElement).style.setProperty('--up', String(4 - f.children.length + 0.7)));
  async function pour(a: HTMLElement, b: HTMLElement, n: number) {
    const balls = [...a.children].slice(-n) as HTMLElement[],
      rs = balls.map((x) => x.getBoundingClientRect()),
      base = b.children.length;
    balls.forEach((x, k) => {
      x.style.transition = 'none';
      x.style.setProperty('--i', String(base + k));
      x.style.removeProperty('--up');
      b.append(x);
    });
    const top = b.getBoundingClientRect().top;
    await Promise.all(
      balls.map((x, k) => {
        const r = x.getBoundingClientRect(),
          o = rs[k],
          over = top - r.height * (1.2 + (n - 1 - k)) - r.top;
        return x.animate(
          [
            { transform: `translate(${o.left - r.left}px, ${o.top - r.top}px)` },
            { transform: `translate(0, ${over}px)`, offset: 0.55 },
            { transform: 'none' },
          ],
          { duration: 420, easing: 'ease-in-out' },
        ).finished;
      }),
    );
    balls.forEach((x) => {
      x.style.transition = '';
    });
    const cs = [...b.children].map((x) => (x as HTMLElement).dataset.c);
    b.classList.toggle('done', cs.length === 4 && cs.every((c) => c === cs[0]));
  }
  const flasks = (...ts: number[][]) => {
    const fs = ts.map((t) => flaskEl(t));
    return { row: h('flasks demo-flasks', ...fs), fs };
  };
  // ダイナマイト駐車場の部品：小さな駐車場・図の外まで走って端で爆発・ぶつかって戻る
  const CS = 34;
  const lot = (C: number, R: number, ss: Stick[]) => {
    const l = h('lot');
    l.style.cssText = `--cs:${CS}px;width:${C * CS}px;height:${R * CS}px`;
    const es = ss.map((s) => stickEl(s));
    l.append(...es);
    return { l, es };
  };
  function boomAt(root: HTMLElement, x: number, y: number) {
    const b = h('edge-boom demo-boom');
    b.style.cssText = `left:${x}px;top:${y}px`;
    root.append(b);
    b.animate(
      [
        { scale: 0.2, opacity: 1 },
        { scale: 1.2, opacity: 1, offset: 0.3 },
        { scale: 1.8, opacity: 0 },
      ],
      { duration: 600, easing: 'cubic-bezier(.2, .8, .3, 1)', fill: 'forwards' },
    );
  }
  async function runOut(root: HTMLElement, e: HTMLElement, dir: number, keys?: Keyframe[]) {
    const r = root.getBoundingClientRect(),
      a = e.getBoundingClientRect(),
      [dx, dy] = DIRS[dir];
    const dist = [a.bottom - r.top + 10, r.right - a.left + 10, r.bottom - a.top + 10, a.right - r.left + 10][dir];
    const cx = a.left - r.left + a.width / 2,
      cy = a.top - r.top + a.height / 2;
    e.classList.add('lit');
    await e.animate(keys ?? [{ transform: 'none' }, { transform: `translate(${dx * dist}px, ${dy * dist}px)` }], {
      duration: keys ? 760 : 420,
      easing: keys ? 'ease-in' : 'cubic-bezier(.5, 0, .9, .6)',
      fill: 'forwards',
    }).finished;
    boomAt(root, [cx, r.width, cx, 0][dir], [0, cy, r.height, cy][dir]);
  }
  const bump = (e: HTMLElement, dir: number, gap: number) => {
    const [dx, dy] = DIRS[dir],
      d = gap * CS + CS * 0.12;
    return e.animate(
      [
        { transform: 'none', easing: 'ease-in' },
        { transform: `translate(${dx * d}px, ${dy * d}px)`, offset: 0.35, easing: 'cubic-bezier(.3, 1.4, .5, 1)' },
        { transform: 'none' },
      ],
      { duration: 420 },
    ).finished;
  };
  // 文字を出して消す（BANG! やボーナスの名前）
  function label(root: HTMLElement, text: string, x: number, y: number, cls = 'demo-label', ms = 900) {
    const e = div(cls);
    e.innerHTML = text;
    e.style.cssText = `left:${x}px;top:${y}px`;
    root.append(e);
    e.animate(
      [
        { scale: 0, opacity: 0 },
        { scale: 1.2, opacity: 1, offset: 0.2 },
        { scale: 1, opacity: 1, offset: 0.75 },
        { scale: 1, opacity: 0 },
      ],
      { duration: ms, easing: 'ease-out' },
    ).onfinish = () => e.remove();
    return e;
  }

  // 雀牌BANG の部品：パイ・トレイ・パイを置く場所・得点欄
  const tile = (k: number, ...cls: string[]) => {
    const e = tileEl(k);
    e.classList.add('flat', ...cls);
    return e;
  };
  const tray = (ks: number[] = []) => {
    const slots = range(4).map((i) => {
      const s = div('slot');
      if (ks[i] !== undefined) s.append(tile(ks[i]));
      return s;
    });
    return { box: h('traybox', ...slots), slots };
  };
  const spots = (ks: number[]) => {
    const ts = ks.map((k) => tile(k));
    return { row: h('demo-row', ...ts.map((t) => h('spot', t))), tiles: ts };
  };
  const emptySlot = (t: ReturnType<typeof tray>) => t.slots.find((s) => !s.firstChild)!;
  // ゲームと同じ：取ったパイ（b、盤面のまま）がトレイのパイ（a）めがけて飛び、a も b へまっすぐ飛び出して迎え撃つ。
  // ぶつかったら左右にはじけ飛び、その場に BANG! が出る
  async function bang(root: HTMLElement, a: HTMLElement, b: HTMLElement) {
    const ca = center(a, root),
      cb = center(b, root),
      r = a.getBoundingClientRect(),
      d = r.width * 1.6;
    const d0 = Math.hypot(cb.x - ca.x, cb.y - ca.y) || 1,
      mx = ca.x + ((cb.x - ca.x) / d0) * r.height * 1.1,
      my = ca.y + ((cb.y - ca.y) / d0) * r.height * 1.1; // 迎え撃つ位置：b へまっすぐ、トレイを出たところ
    const len = Math.hypot(cb.x - mx, cb.y - my) || 1,
      hx = mx + ((cb.x - mx) / len) * r.width * 0.8,
      hy = my + ((cb.y - my) / len) * r.height * 0.8;
    const ta = `translate(${mx - ca.x}px, ${my - ca.y}px)`,
      tb = `translate(${hx - cb.x}px, ${hy - cb.y}px)`;
    b.style.cssText += ';position:relative;z-index:5';
    a.animate([{ transform: 'none' }, { transform: 'none', offset: 0.3 }, { transform: ta }], {
      duration: 230,
      easing: 'ease-in',
      fill: 'forwards',
    });
    await b.animate([{ transform: 'none' }, { transform: tb }], { duration: 230, easing: 'ease-in', fill: 'forwards' })
      .finished;
    const side = cb.x < ca.x ? -1 : 1,
      x = (mx + hx) / 2,
      y = (my + hy) / 2;
    label(root, 'BANG!', x, y, 'demo-bang');
    const fly = (e: HTMLElement, t: string, k: number) =>
      e.animate(
        [
          { transform: t, opacity: 1 },
          { transform: `${t} translate(${k * d}px, ${d * 0.5}px) rotate(${k * 40}deg) scale(.6)`, opacity: 0 },
        ],
        { duration: 330, easing: 'cubic-bezier(.2, .7, .4, 1)', fill: 'forwards' },
      ).finished;
    await Promise.all([fly(a, ta, -side), fly(b, tb, side)]);
    a.remove();
    b.remove();
    return { x, y };
  }
  // コンボ（トレイの右）と得点（トレイの上）。点は BANG の場所から飛んできて、着いたら足す
  function scoreBox() {
    const e = h('demo-score'),
      line = h('demo-scoreline');
    let combo = 0,
      score = 0;
    const draw = () => {
      e.innerHTML = `<b>${combo}</b><small>${[...'COMBO'].map((ch, i) => `<span style="--i:${i}">${ch}</span>`).join('')}</small>`;
      line.textContent = score.toLocaleString('ja-JP');
    };
    draw();
    return {
      el: e,
      line,
      async add(root: HTMLElement, n: number, at: { x: number; y: number }, bonus = '') {
        combo++;
        draw();
        comboWord(e.querySelector('small')!, combo);
        const p = label(root, (bonus ? `<small>${bonus}</small>` : '') + `+${n}`, at.x, at.y, 'demo-pts', 1100),
          below = bonus ? 32 : 24;
        const to = center(line, root);
        p.animate(
          [
            { translate: '0 0' },
            { translate: `0 ${below}px`, offset: 0.15 },
            { translate: `0 ${below}px`, offset: 0.5 },
            { translate: `${to.x - at.x}px ${to.y - at.y}px` },
          ],
          { duration: 1100, easing: 'ease-in', composite: 'add' },
        );
        await new Promise((r) => setTimeout(r, 1050));
        score += n;
        draw();
        line.animate([{ scale: 1.5 }, { scale: 1 }], { duration: 300 });
      },
    };
  }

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
  interface Page {
    title: string;
    text: string;
    demo?: () => Demo;
  }
  const PAGES: Record<string, Page[]> = {
    dist: [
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
    ],
    bang: [
      {
        title: 'ルール',
        text: 'パイをタップすると上のトレイに入ります。同じパイが2枚そろうと BANG！で消えます。全部消せたらクリアです。',
        demo: () =>
          scene((root) => {
            const t = tray(),
              s = spots([33, 4, 33]);
            root.append(t.box, s.row);
            const f = finger(root);
            return async (w) => {
              await w(300);
              await f.tap(s.tiles[0], w);
              await moveTo(s.tiles[0], emptySlot(t));
              await w(200);
              await f.tap(s.tiles[2], w);
              await w(100);
              await bang(root, s.tiles[0], s.tiles[2]);
              await w(1000);
            };
          }),
      },
      {
        title: '取れないパイ',
        text: '上に重なっているパイや、左右の両方をはさまれたパイは取れません。Lv.6 までは暗く表示されます（設定でずっと暗くもできます）。',
        demo: () =>
          scene((root) => {
            const t = tray();
            const under = tileEl(9),
              under2 = tileEl(13),
              top = tileEl(5);
            under.classList.add('blocked');
            under2.classList.add('blocked');
            const stack = h('demo-stack', under, under2, top);
            const side = [tile(18), tile(27, 'blocked'), tile(22)];
            root.append(t.box, h('demo-row wide', stack, h('demo-row tight', ...side)));
            const f = finger(root);
            return async (w) => {
              await w(300);
              await f.tap(side[1], w);
              await shake(side[1]);
              await w(200);
              await f.tap(under, w, 1, -0.25);
              await shake(under);
              await w(300);
              await f.tap(top, w);
              await moveTo(top, emptySlot(t));
              under.classList.remove('blocked');
              under2.classList.remove('blocked');
              await w(1200);
            };
          }),
      },
      {
        title: 'トレイがいっぱい',
        text: 'トレイの4マスが埋まると負けです。1手戻すが残っていれば、取り消して続けられます。',
        demo: () =>
          scene((root) => {
            const t = tray([0, 9, 18]),
              s = spots([27, 5]),
              btn = itemBtn(ITEM_ICON.undo, '1手戻す', 1);
            root.append(t.box, h('demo-row', s.row, btn.el));
            const f = finger(root);
            return async (w) => {
              await w(300);
              const spot = s.tiles[0].parentElement!;
              await f.tap(s.tiles[0], w);
              await moveTo(s.tiles[0], emptySlot(t));
              t.box.animate([{ background: '#e0554a' }, { background: '#e6dcc9' }], { duration: 500, iterations: 2 });
              label(root, 'いっぱい！', center(t.box, root).x, center(t.box, root).y - 34, 'demo-label', 1000);
              await w(1100);
              await f.tap(btn.el, w);
              btn.set(0);
              await moveTo(s.tiles[0], spot);
              await w(1200);
            };
          }),
      },
      {
        title: 'コンボと得点',
        text: '続けてそろえるとコンボが伸び、そろえるたびに「100 × コンボ数」の得点が入ります。取れないパイをタップすると切れます。',
        demo: () =>
          scene((root) => {
            const t = tray(),
              sc = scoreBox(),
              s = spots([4, 4, 22, 22, 33, 33]);
            root.append(sc.line, h('demo-row', t.box, sc.el), s.row);
            const f = finger(root);
            return async (w) => {
              for (let i = 0; i < 6; i += 2) {
                await w(150);
                await f.tap(s.tiles[i], w);
                await moveTo(s.tiles[i], emptySlot(t), 250);
                await f.tap(s.tiles[i + 1], w);
                const at = await bang(root, s.tiles[i], s.tiles[i + 1]);
                void sc.add(root, 100 * (i / 2 + 1), at);
              }
              await w(1800);
            };
          }, '--tw:34px;--th:43px'),
      },
      {
        title: 'ボーナス',
        text: 'トレイを空にすると 1.5 倍。2手以内にそろえられないピンチになってから、抜け出してそろえると 2 倍です。',
        demo: () =>
          scene((root) => {
            // 前半：トレイすっきり。後半：ピンチを回避（組み立て直して続ける）
            const part = (ks: number[], stacked?: [number, number]) => {
              root.replaceChildren();
              const t = tray(ks),
                sc = scoreBox(),
                s = spots(stacked ? [5] : [33, 33]);
              // 下の段のもう1枚（18）はトレイの東とも盤面の萬とも組まないので、上をどけてもピンチのまま
              const under = tileEl(stacked?.[1] ?? 0),
                under2 = tileEl(18),
                top = tileEl(stacked?.[0] ?? 0);
              under.classList.add('blocked');
              under2.classList.add('blocked');
              root.append(
                sc.line,
                h('demo-row', t.box, sc.el),
                h('demo-row', ...(stacked ? [h('demo-stack', under, under2, top)] : []), s.row),
              );
              return { t, sc, s, under, under2, top, f: finger(root) };
            };
            part([]);
            return async (w) => {
              let p = part([]);
              await w(300);
              await p.f.tap(p.s.tiles[0], w);
              await moveTo(p.s.tiles[0], emptySlot(p.t), 250);
              await p.f.tap(p.s.tiles[1], w);
              await p.sc.add(root, 150, await bang(root, p.s.tiles[0], p.s.tiles[1]), 'トレイすっきり');
              await w(1000);
              // ピンチ：トレイの東は盤面になく、筒をどけても出てくるのは萬。2手ではそろわない
              p = part([27], [9, 5]);
              await w(300);
              label(root, 'ピンチ！', center(p.t.box, root).x, center(p.t.box, root).y - 34, 'demo-label', 1200);
              await w(1000);
              await p.f.tap(p.top, w);
              await moveTo(p.top, emptySlot(p.t), 250);
              p.under.classList.remove('blocked');
              p.under2.classList.remove('blocked');
              await p.f.tap(p.under, w);
              await moveTo(p.under, emptySlot(p.t), 250);
              await p.f.tap(p.s.tiles[0], w);
              await p.sc.add(root, 200, await bang(root, p.under, p.s.tiles[0]), 'ピンチを回避！');
              await w(1000);
            };
          }, '--tw:38px;--th:48px'),
      },
      {
        title: '宝箱と鍵',
        text: 'ときどき混ざる宝箱パイ・鍵パイをそろえると、宝箱と鍵がもらえます。1つずつそろうと開いて、お助けアイテムが出てきます。',
        demo: () =>
          scene((root) => {
            const chest = h('demo-pill'),
              key = h('demo-pill');
            chest.innerHTML = `${img(faceUrl(35)!)}<b>0</b>`;
            key.innerHTML = `${img(faceUrl(34)!)}<b>0</b>`;
            const t = tray(),
              s = spots([35, 35, 34, 34]);
            root.append(h('demo-row', h('demo-pills', chest, key), t.box), s.row);
            const f = finger(root);
            const got = async (pill: HTMLElement, n: string) => {
              pill.querySelector('b')!.textContent = n;
              await pill.animate([{ scale: 1.4 }, { scale: 1 }], { duration: 300 }).finished;
            };
            return async (w) => {
              for (const [i, pill] of [
                [0, chest],
                [2, key],
              ] as const) {
                await w(150);
                await f.tap(s.tiles[i], w);
                await moveTo(s.tiles[i], emptySlot(t), 250);
                await f.tap(s.tiles[i + 1], w);
                await bang(root, s.tiles[i], s.tiles[i + 1]);
                await got(pill, '1');
              }
              await w(400);
              void got(chest, '0');
              void got(key, '0');
              const gift = h('demo-gift', giftEl([{ icon: ITEM_ICON.undo, label: '1手戻す' }]));
              root.append(gift);
              await pop(gift, 350);
              await w(1800);
            };
          }),
      },
      {
        title: 'レベルと記録',
        text: 'クリアするとレベルが1つ上がり（Lv.20まで）、得点は今日のベスト・自己ベストとして記録されます。動かした盤面を「新しい盤面」で捨てると1つ下がります。',
        demo: () =>
          scene((root) => {
            const card = h('score-card');
            card.style.cssText = '--n:0;--i:0';
            card.innerHTML =
              '<small>得点</small><b>12,300</b><i class="new">自己ベスト更新！</i><span>今日のベスト 12,300・自己ベスト 12,300</span>';
            root.append(card, h('demo-lv', 'Lv.2 へ'));
            return async (w) => {
              await w(3000);
            };
          }),
      },
    ],
    ball: [
      {
        title: 'ルール',
        text: 'フラスコをタップすると、一番上のボールが持ち上がります。別のフラスコをタップすると、そこへ移ります。同じ色が4つそろうと、フラスコごと爆発！全部消すとクリアです。',
        demo: () =>
          scene((root) => {
            const { row, fs } = flasks([0, 1], [0, 0, 0], [1, 1, 1]);
            root.append(row);
            const f = finger(root);
            const boom = async (k: number) => {
              await boomFx(row.children[k] as HTMLElement);
              reflow(row, k, () => row.children[k].remove());
            };
            return async (w) => {
              await w(300);
              await f.tap(fs[0], w);
              lift(fs[0], 1);
              await w(250);
              await f.tap(fs[2], w);
              await pour(fs[0], fs[2], 1);
              await boom(2);
              await w(300);
              await f.tap(fs[0], w);
              lift(fs[0], 1);
              await w(250);
              await f.tap(fs[1], w);
              await pour(fs[0], fs[1], 1);
              await boom(1);
              await w(1400);
            };
          }),
      },
      {
        title: 'まとめて移る',
        text: '一番上に同じ色が続いていれば、入るだけまとめて移ります。移せるのは、空のフラスコか、一番上が同じ色のフラスコだけです。',
        demo: () =>
          scene((root) => {
            const { row, fs } = flasks([2, 1, 1], [3], [1]);
            root.append(row);
            const f = finger(root);
            return async (w) => {
              await w(300);
              await f.tap(fs[0], w);
              lift(fs[0], 2);
              await w(300);
              await f.tap(fs[1], w);
              await shake(fs[1]);
              await w(300);
              await f.tap(fs[2], w);
              await pour(fs[0], fs[2], 2);
              await w(1400);
            };
          }),
      },
      {
        title: 'もう動かせない',
        text: 'どこにも移せなくなると、1手戻すとアイテムしか押せなくなります。戻せる手も使えるアイテムもなければ失敗です。手が残っていても、もう1本もそろえられないときは、同じ並びに戻ってきたところで知らせます。',
        demo: () =>
          scene((root) => {
            const { row } = flasks([0, 1, 2, 3], [1, 2, 3, 0], [2, 3, 0, 1]);
            const msg = h('demo-stuck', 'もう動かせません…');
            root.append(msg, row);
            return async (w) => {
              await w(3000);
            };
          }),
      },
      {
        title: 'お助けアイテム',
        text: '巻き戻し（もう動かせない・もうそろえられないときに、まだ解けた所まで一気に戻す）・空のフラスコを1本足す・選んだ色のボールを全部消す、の3つです。どれも盤面ごとに1回ずつ使えます。1手戻すはアイテムではなく、何度でも使えます。',
        demo: () =>
          scene((root) => {
            const { row, fs } = flasks([0, 1, 2, 1], [2, 1, 0, 0], [2, 0, 2]),
              btn = itemBtn(ITEM_ICON.erase, '色を消す', 1);
            root.append(row, btn.el);
            const f = finger(root);
            return async (w) => {
              await w(300);
              await f.tap(btn.el, w);
              btn.el.classList.add('on');
              await w(300);
              await f.tap(fs[0], w);
              btn.el.classList.remove('on');
              btn.set(0);
              const pops = [...row.querySelectorAll<HTMLElement>('.ball[data-c="1"]')];
              await Promise.all(
                pops.map(
                  (b, k) =>
                    b.animate(
                      [
                        { transform: 'none', opacity: 1 },
                        { transform: 'scale(1.5)', opacity: 0 },
                      ],
                      { duration: 280, delay: k * 60, fill: 'forwards' },
                    ).finished,
                ),
              );
              // 消えたぶん、上のボールが下に詰まる
              for (const fl of fs)
                [...fl.children]
                  .filter((b) => !pops.includes(b as HTMLElement))
                  .forEach((b, i) => (b as HTMLElement).style.setProperty('--i', String(i)));
              pops.forEach((b) => b.remove());
              await w(1500);
            };
          }),
      },
      {
        title: 'レベルと難易度',
        text: 'マップでレベル（Lv.1〜20）と難易度を選びます。どの難易度でもクリアすると、次のレベルが開きます。難易度は空のフラスコの数で、かんたん4本・ふつう3本・むずかしい2本。むずかしいでクリアしたレベルは、空1本のゲキムズも選べます。アイテムを使わずにクリアすると👑が付きます。',
        demo: () =>
          scene((root) => {
            root.append(h('demo-lv', 'Lv.2 が開きました'));
            return async (w) => {
              await w(3000);
            };
          }),
      },
    ],
    park: [
      {
        title: 'ルール',
        text: 'ダイナマイトをタップすると、矢印の向きへ走ります。前が空いていれば駐車場の外へ出て、画面の外でドカン！全部出すとクリアです。',
        demo: () =>
          scene((root) => {
            const { l, es } = lot(3, 3, [
              { x: 0, y: 1, len: 2, dir: 1 },
              { x: 2, y: 0, len: 3, dir: 0 },
              { x: 0, y: 2, len: 2, dir: 3 },
            ]);
            root.append(l);
            const f = finger(root);
            return async (w) => {
              await w(300);
              for (const [k, d] of [
                [1, 0],
                [0, 1],
                [2, 3],
              ]) {
                await f.tap(es[k], w);
                await runOut(root, es[k], d);
                await w(250);
              }
              await w(1000);
            };
          }),
      },
      {
        title: 'ぶつかるとミス',
        text: '前がふさがっていると、ぶつかって戻ってきます。これがミスで、ミスが3回（ハート3つ）で失敗です。',
        demo: () =>
          scene((root) => {
            const lives = h('lives');
            lives.innerHTML = '<i>♥</i><i>♥</i><i>♥</i><span>ミスあと3回</span>';
            const { l, es } = lot(4, 3, [
              { x: 0, y: 1, len: 2, dir: 1 },
              { x: 3, y: 0, len: 3, dir: 0 },
            ]);
            root.append(lives, l);
            const f = finger(root);
            return async (w) => {
              await w(300);
              await f.tap(es[0], w);
              await bump(es[0], 1, 1);
              lives.querySelectorAll('i')[2].classList.add('lost');
              lives.querySelector('span')!.textContent = 'ミスあと2回';
              lives.classList.remove('hit');
              void lives.offsetWidth;
              lives.classList.add('hit');
              await w(600);
              await f.tap(es[1], w);
              await runOut(root, es[1], 0);
              await w(200);
              await f.tap(es[0], w);
              await runOut(root, es[0], 1);
              await w(1000);
            };
          }),
      },
      {
        title: '太いダイナマイト',
        text: 'Lv.11 からは、2列ぶんの幅がある太いダイナマイトが出てきます。前の2列のどちらかがふさがっていると、ぶつかってしまいます。',
        demo: () =>
          scene((root) => {
            const { l, es } = lot(4, 3, [
              { x: 0, y: 0, len: 3, dir: 1, wd: 2 },
              { x: 3, y: 1, len: 2, dir: 2 },
            ]);
            root.append(l);
            const f = finger(root);
            return async (w) => {
              await w(300);
              await f.tap(es[0], w);
              await bump(es[0], 1, 0);
              await w(400);
              await f.tap(es[1], w);
              await runOut(root, es[1], 2);
              await w(200);
              await f.tap(es[0], w);
              await runOut(root, es[0], 1);
              await w(1000);
            };
          }),
      },
      {
        title: 'お助けアイテム',
        text: 'ヒント：いま出られる1本が光ります。放り投げ：押してからダイナマイトをタップすると、ふさがっていても画面の外へ放り投げます。最初は3個ずつ。3連勝ごとに1つもらえます。',
        demo: () =>
          scene((root) => {
            const { l, es } = lot(4, 3, [
              { x: 0, y: 1, len: 2, dir: 1 },
              { x: 3, y: 0, len: 3, dir: 0 },
            ]);
            const btn = itemBtn(ITEM_ICON.toss, '放り投げ', 3);
            root.append(l, btn.el);
            const f = finger(root);
            return async (w) => {
              await w(300);
              await f.tap(btn.el, w);
              btn.el.classList.add('on');
              await w(300);
              await f.tap(es[0], w);
              btn.el.classList.remove('on');
              btn.set(2);
              await runOut(root, es[0], 0, [
                { transform: 'none' },
                { transform: 'translateY(-12%) scale(1.15)', offset: 0.25 },
                { transform: 'translate(20px, -80px) rotate(200deg) scale(1.1)', offset: 0.6 },
                { transform: 'translate(40px, -200px) rotate(420deg) scale(.9)' },
              ]);
              await w(1400);
            };
          }),
      },
      {
        title: 'レベル',
        text: 'クリアするとレベルが1つ上がり（Lv.30まで）、駐車場が広く、ダイナマイトが多くなります。Lv.11 からは太いダイナマイトも出てきて、5レベルごとに増えます。動かした盤面を捨てたり、失敗したりすると1つ下がります。',
        demo: () =>
          scene((root) => {
            root.append(h('demo-lv', 'Lv.2 へ'));
            return async (w) => {
              await w(3000);
            };
          }),
      },
    ],
    mine: [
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
    ],
  };

  const TIPS: Record<string, Page[]> = {
    dist: [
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
    ],
    mine: [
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
    ],
  };

  let id = '',
    idx = 0,
    count = 0,
    tab: 'rules' | 'tips' = 'rules';
  // 遊び方と Tips の切り替え（Tips があるゲームだけ出す）
  const tabs = $('#helpTabs');
  for (const b of tabs.querySelectorAll<HTMLElement>('button')) b.onclick = () => open(id, b.dataset.tab as typeof tab);
  function open(gameId: string, which: typeof tab = 'rules') {
    id = gameId;
    tab = TIPS[id] ? which : 'rules';
    tabs.hidden = !TIPS[id];
    for (const b of tabs.querySelectorAll<HTMLElement>('button')) b.classList.toggle('on', b.dataset.tab === tab);
    const ps = tab === 'tips' ? TIPS[id] : PAGES[id];
    count = ps.length;
    demos = ps.map((p) => p.demo?.() ?? null);
    pages.replaceChildren(
      ...ps.map((p, i) => {
        const e = div('page');
        e.innerHTML = '<h3></h3><p></p>';
        e.querySelector('h3')!.textContent = p.title;
        e.querySelector('p')!.textContent = p.text;
        if (demos[i]) e.append(demos[i]!.el);
        return e;
      }),
    );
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
    run(i);
  }
  const go = (i: number) => pages.scrollTo({ left: i * pages.clientWidth, behavior: 'smooth' });
  pages.onscroll = () => {
    const i = Math.round(pages.scrollLeft / pages.clientWidth);
    if (i !== idx) sync(i);
  };
  // 閉じるときは左へ弧を描いて出ていく。動き終わってから本当に閉じる
  const leave = () => {
    if (dlg.classList.contains('leaving')) return;
    dlg.classList.add('leaving');
    const done = (e: AnimationEvent) => {
      if (e.animationName !== 'sheet-out') return; // 図の中のアニメの終わりも届くので、シート自身の動きだけを待つ
      dlg.removeEventListener('animationend', done);
      dlg.classList.remove('leaving');
      dlg.close();
    };
    dlg.addEventListener('animationend', done);
  };
  dlg.oncancel = (e) => {
    e.preventDefault();
    leave();
  }; // Esc や戻る操作でも同じ動きで閉じる
  $('#helpClose').onclick = leave; // どのページからでも閉じられる
  prev.onclick = () => (idx === 0 ? leave() : go(idx - 1));
  next.onclick = () => (idx === count - 1 ? leave() : go(idx + 1));
  dlg.onclose = () => {
    ctl?.abort();
    seen.save(id, 1);
  }; // 閉じ方によらず、一度見たら次から自動では出さない
  for (const b of document.querySelectorAll<HTMLElement>('[data-help]')) b.onclick = () => open(b.dataset.help!);

  return {
    firstTime(gameId: string) {
      if (!seen.load(gameId)) open(gameId);
    },
    close() {
      dlg.classList.remove('leaving');
      if (dlg.open) dlg.close();
    },
  };
})();
