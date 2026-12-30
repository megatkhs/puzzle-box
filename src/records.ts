import './styles/records.css';
import { animate, remove, stagger } from 'animejs';
import bombIcon from './assets/bomb.png';
import blockIcon from './assets/menu-block.svg';
import crossIcon from './assets/menu-cross.svg';
import parkIcon from './assets/menu-dynamite.png';
import ballIcon from './assets/menu-flask.png';
import bangIcon from './assets/menu-mahjong.png';
import mineIcon from './assets/menu-mine.svg';
import { loadStats, readRecord } from './stats.ts';
import { GAME_NAMES, GAMES, type GameId } from './title.ts';
import { $ } from './ui.ts';

// ── 「きろく」画面（全ゲームのプレイ統計・スタンプ一覧） ──
type GameRecord = ReturnType<typeof readRecord>;
type AllRecords = Record<GameId, GameRecord>;

const GAME_ICON: Record<GameId, string> = {
  dist: bombIcon,
  bang: bangIcon,
  ball: ballIcon,
  park: parkIcon,
  mine: mineIcon,
  cross: crossIcon,
  block: blockIcon,
};

const CLEAR_GAMES: readonly GameId[] = ['dist', 'bang', 'ball', 'park', 'mine', 'cross'];
const NO_MISS_GAMES: readonly GameId[] = ['dist', 'park', 'mine', 'cross'];

interface BadgeDef {
  id: string;
  name: string;
  desc: string;
  target: number;
  svg: string;
  progress: (r: AllRecords) => number;
}

// 実績（スタンプ）定義。すべて統計データから導出する
export const BADGES: readonly BadgeDef[] = [
  {
    id: 'first_clear',
    name: 'はじめての一歩',
    desc: '1回クリアか完走',
    target: 1,
    svg: '<path d="M12 3l2.2 5.3L20 9l-4.3 3.7L17 18.5 12 15.6 7 18.5l1.3-5.8L4 9l5.8-.7z"/>',
    progress: (r) => CLEAR_GAMES.reduce((s, id) => s + r[id].clears, 0) + r.block.games,
  },
  {
    id: 'try_all',
    name: 'ぜんぶあそんだ',
    desc: '全7ゲームでクリアか完走',
    target: GAMES.length,
    svg: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><circle cx="16.75" cy="16.75" r="3.25"/>',
    progress: (r) => GAMES.filter((id) => (id === 'block' ? r[id].games > 0 : r[id].clears > 0)).length,
  },
  {
    id: 'clears_10',
    name: 'クリアマスター',
    desc: '累計10回クリア',
    target: 10,
    svg: '<path d="M8 4h8v5a4 4 0 0 1-8 0V4z"/><path d="M8 6H5a2 2 0 0 0 2 3.5"/><path d="M16 6h3a2 2 0 0 1-2 3.5"/><path d="M12 13v4M9 20h6M10 17h4"/>',
    progress: (r) => CLEAR_GAMES.reduce((s, id) => s + r[id].clears, 0),
  },
  {
    id: 'clears_50',
    name: 'パズル博士',
    desc: '累計50回クリア',
    target: 50,
    svg: '<path d="M3 18h18"/><path d="M5 18l-1-9 5 4 3-6 3 6 5-4-1 9z"/>',
    progress: (r) => CLEAR_GAMES.reduce((s, id) => s + r[id].clears, 0),
  },
  {
    id: 'all_lv5',
    name: 'オールLv.5',
    desc: '6ゲームでLv.5',
    target: CLEAR_GAMES.length,
    svg: '<path d="M12 3l7 3.5v5.5c0 4.5-3 7.7-7 9-4-1.3-7-4.5-7-9V6.5z"/><path d="M8.5 12l2.3 2.3 4.7-4.8"/>',
    progress: (r) => CLEAR_GAMES.filter((id) => r[id].maxLv >= 5).length,
  },
  {
    id: 'streak_5',
    name: '連勝の達人',
    desc: 'どれかで5連勝',
    target: 5,
    svg: '<path d="M12 3c1.5 3 5 4.8 5 9a5 5 0 0 1-10 0c0-1.9.9-3.6 2-4.8.2 1.6 1 2.5 2 2.8-.6-2.5-.2-5 1-7z"/>',
    progress: (r) => Math.max(...GAMES.map((id) => r[id].bestStreak)),
  },
  {
    id: 'streak_10',
    name: '無敗の王者',
    desc: 'どれかで10連勝',
    target: 10,
    svg: '<path d="M13 2L4.5 13H11l-1 9 8.5-11H12l1-9z"/>',
    progress: (r) => Math.max(...GAMES.map((id) => r[id].bestStreak)),
  },
  {
    id: 'nomiss_1',
    name: 'ノーミス職人',
    desc: 'ミス0で1回クリア',
    target: 1,
    svg: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="1"/>',
    progress: (r) => NO_MISS_GAMES.reduce((s, id) => s + r[id].noMiss, 0),
  },
  {
    id: 'nomiss_10',
    name: 'パーフェクト',
    desc: 'ミス0で10回クリア',
    target: 10,
    svg: '<path d="M12 3l2.4 5.6L20 11l-5.6 2.4L12 19l-2.4-5.6L4 11l5.6-2.4z"/><path d="M19 4v3M17.5 5.5h3"/>',
    progress: (r) => NO_MISS_GAMES.reduce((s, id) => s + r[id].noMiss, 0),
  },
  {
    id: 'noitem_10',
    name: 'じりき派',
    desc: 'アイテムなし10回',
    target: 10,
    svg: '<path d="M12 3a6 6 0 0 0-3.5 10.9V16a1 1 0 0 0 1 1h5a1 1 0 0 0 1-1v-2.1A6 6 0 0 0 12 3z"/><path d="M9.5 20h5M10 17v3M14 17v3"/>',
    progress: (r) => CLEAR_GAMES.reduce((s, id) => s + r[id].noItem, 0),
  },
  {
    id: 'block_sweep',
    name: '一掃チャンス！',
    desc: '一掃に1回成功',
    target: 1,
    svg: '<path d="M4 19l6-6M11 4l9 9-4 4-9-9z"/><path d="M14 15l-4 4M18 11l2-2"/>',
    progress: (r) => r.block.sweeps,
  },
  {
    id: 'block_clean',
    name: 'すっからかん',
    desc: '自力で盤面を全消し',
    target: 1,
    svg: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8.5 12.2l2.3 2.3 4.7-5"/>',
    progress: (r) => r.block.cleans,
  },
];

const fmt = (n: number) => n.toLocaleString('ja-JP');

export function readAllRecords(): AllRecords {
  const out = {} as AllRecords;
  for (const id of GAMES) out[id] = readRecord(id);
  return out;
}

export function evalBadges(records: AllRecords) {
  return BADGES.map((b) => {
    const raw = b.progress(records);
    const cur = Math.min(raw, b.target);
    return { ...b, cur, done: raw >= b.target };
  });
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

function makeSummaryTile(value: string, unit: string, label: string) {
  const tile = el('div', 'rec-sum-tile');
  const val = el('span', 'rec-sum-val', value);
  if (unit) val.append(el('small', '', unit));
  tile.append(val, el('span', 'rec-sum-label', label));
  return tile;
}

function makeMetric(label: string, value: string) {
  const wrap = el('div', 'rec-metric');
  wrap.append(el('dt', '', label), el('dd', '', value));
  return wrap;
}

function gameMetrics(id: GameId, r: GameRecord): [string, string][] {
  if (id === 'block')
    return [
      ['プレイ', `${fmt(r.games)}回`],
      ['一掃チャンス', `${fmt(r.sweeps)}回`],
      ['自力全消し', `${fmt(r.cleans)}回`],
    ];
  if (id === 'ball')
    return [
      ['クリア', `${fmt(r.clears)}回`],
      ['ノーアイテム', `${fmt(r.noItem)}回`],
    ];
  if (id === 'bang')
    return [
      ['クリア', `${fmt(r.clears)}回`],
      ['最高連勝', `${fmt(r.bestStreak)}連勝`],
      ['ノーアイテム', `${fmt(r.noItem)}回`],
      ['ベストスコア', `${fmt(r.bestScore)}点`],
    ];
  const rows: [string, string][] = [
    ['クリア', `${fmt(r.clears)}回`],
    ['最高連勝', `${fmt(r.bestStreak)}連勝`],
    ['ノーミス', `${fmt(r.noMiss)}回`],
    ['ノーアイテム', `${fmt(r.noItem)}回`],
  ];
  if (id === 'cross') rows.push(['フリークリア', `${fmt(r.free)}回`]);
  return rows;
}

function gamePill(id: GameId, r: GameRecord): { text: string; empty: boolean } {
  if (id === 'block')
    return r.bestScore > 0 ? { text: `最高 ${fmt(r.bestScore)}点`, empty: false } : { text: '未プレイ', empty: true };
  // level: / map:ball は起動するだけで 1 が保存されるため、ほかの記録や stats 側の maxLv が無ければ未プレイ扱い
  const played =
    r.clears > 0 || r.maxLv > 1 || r.bestStreak > 0 || r.bestScore > 0 || r.free > 0 || loadStats(id).maxLv > 0;
  return played && r.maxLv > 0 ? { text: `Lv.${r.maxLv}`, empty: false } : { text: '未プレイ', empty: true };
}

function renderGameCard(id: GameId, r: GameRecord) {
  const card = el('article', 'rec-game');
  card.dataset.game = id;

  const head = el('div', 'rec-game-head');
  const iconWrap = el('div', 'rec-game-icon');
  const img = el('img');
  img.src = GAME_ICON[id];
  img.alt = '';
  iconWrap.append(img);

  const p = gamePill(id, r);
  const pill = el('span', 'rec-game-pill', p.text);
  if (p.empty) pill.classList.add('is-empty');

  head.append(iconWrap, el('h4', 'rec-game-title', GAME_NAMES[id]), pill);

  const list = el('dl', 'rec-metrics');
  for (const [k, v] of gameMetrics(id, r)) list.append(makeMetric(k, v));

  card.append(head, list);
  return card;
}

function renderBadgeCard(b: ReturnType<typeof evalBadges>[number]) {
  const card = el('article', b.done ? 'rec-badge is-done' : 'rec-badge');
  card.dataset.badge = b.id;

  const stamp = el('div', 'rec-badge-stamp');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = b.svg;
  stamp.append(svg);

  card.append(stamp, el('div', 'rec-badge-name', b.name), el('div', 'rec-badge-desc', b.desc));

  if (b.done) {
    card.append(el('span', 'rec-badge-done', '達成'));
  } else {
    const foot = el('div', 'rec-badge-foot');
    const prog = el('div', 'rec-badge-prog');
    const fill = el('i');
    fill.style.width = `${Math.round((b.cur / b.target) * 100)}%`;
    prog.append(fill);
    foot.append(prog, el('span', 'rec-badge-meta', `${b.cur} / ${b.target}`));
    card.append(foot);
  }
  return card;
}

export function renderRecords() {
  const all = readAllRecords();
  const badges = evalBadges(all);
  const doneCount = badges.filter((b) => b.done).length;
  const totalClears = CLEAR_GAMES.reduce((s, id) => s + all[id].clears, 0);
  const maxStreak = Math.max(...GAMES.map((id) => all[id].bestStreak));

  $('#recSummary').replaceChildren(
    makeSummaryTile(fmt(totalClears), '回', '累計クリア'),
    makeSummaryTile(`${doneCount}`, `/ ${badges.length}`, 'スタンプ'),
    makeSummaryTile(fmt(maxStreak), '連勝', '最高連勝'),
  );
  $('#recBadgeCount').textContent = `${doneCount} / ${badges.length}`;
  $('#recBadges').replaceChildren(...badges.map(renderBadgeCard));
  $('#recGames').replaceChildren(...GAMES.map((id) => renderGameCard(id, all[id])));
  $('#recordsBody').scrollTop = 0;

  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const targets = document.querySelectorAll('#records .rec-sum-tile, #records .rec-badge, #records .rec-game');
    remove(targets);
    animate(targets, {
      opacity: [0, 1],
      translateY: [10, 0],
      duration: 280,
      delay: stagger(20, { start: 20 }),
      ease: 'outQuad',
    });
  }
}
