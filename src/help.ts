import { ballPages } from './help/ball.ts';
import { bangPages } from './help/bang.ts';
import { blockPages } from './help/block.ts';
import { calm, type Demo, type Page, type Wait } from './help/common.ts';
import { crossPages, crossTips } from './help/cross.ts';
import { distPages, distTips } from './help/dist.ts';
import { minePages, mineTips } from './help/mine.ts';
import { parkPages } from './help/park.ts';
import { $, div, kv } from './ui.ts';

// ── 遊び方（初回は自動で、？ボタンでいつでも出す） ──
// 1ページ・1つの話題。短い説明の下に、そのページの内容を実際の操作のように見せる図（デモ）を置き、開いているページのデモだけをループ再生する
// 各ゲームのページ定義とデモは src/help/ に分割している
const PAGES: Record<string, Page[]> = {
  dist: distPages,
  bang: bangPages,
  ball: ballPages,
  park: parkPages,
  mine: minePages,
  cross: crossPages,
  block: blockPages,
};
const TIPS: Record<string, Page[]> = {
  dist: distTips,
  mine: mineTips,
  cross: crossTips,
};

export const Help = (() => {
  const dlg = $<HTMLDialogElement>('#help'),
    pages = $('#helpPages'),
    dots = $('#helpDots');
  const prev = $('#helpPrev'),
    next = $('#helpNext');
  const seen = kv('puzzle-box:seen:');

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
