import type { GameId } from './title.ts';
import { kv, streak } from './ui.ts';

// ── 「きろく」画面に向けたプレイ統計 ──
// ここに保存するのは、ほかの保存値からは出せないものだけ。最高連勝（streak:）・ベストスコア（best:）・
// 今のレベル（level:）・ボムスコの開いたレベル（map:）は二重に持たず、読むときに合わせる（readRecord）。
// 累計は、記録を始める前の分はさかのぼれないので 0 から数える
export interface Stats {
  clears: number; // レベル・ステージのクリア数（block 以外）
  noMiss: number; // ミス0でクリア（ミスのある dist / park / mine / cross）。アイテムを使っていても数える
  noItem: number; // アイテムなしでクリア（block 以外）。ミスをしていても数える。ボムスコの「1手戻す」はアイテムに含めない
  maxLv: number; // 最高到達レベル（負けると下がるので別に持つ。block 以外）
  free: number; // フリープレイのクリア数（cross）。ほかの項目には含めない
  games: number; // 置けなくなるまで遊んだ回数（block）
  sweeps: number; // 一掃チャンスの成功（block）
  cleans: number; // 自力で盤面を空にした回数（block）
}

const saved = kv('puzzle-box:stats:');
const count = (v: unknown) => (Number.isInteger(v) && (v as number) > 0 ? (v as number) : 0);

export function loadStats(id: GameId): Stats {
  const d = saved.load<Partial<Stats>>(id);
  return {
    clears: count(d?.clears),
    noMiss: count(d?.noMiss),
    noItem: count(d?.noItem),
    maxLv: count(d?.maxLv),
    free: count(d?.free),
    games: count(d?.games),
    sweeps: count(d?.sweeps),
    cleans: count(d?.cleans),
  };
}
function update(id: GameId, change: (s: Stats) => void) {
  const s = loadStats(id);
  change(s);
  saved.save(id, s);
}

/** レベル・ステージのクリア。lv はクリアで到達したレベル。ミスのないゲームは noMiss を渡さない */
export const recordClear = (id: GameId, c: { noItem: boolean; noMiss?: boolean; lv?: number }) =>
  update(id, (s) => {
    s.clears++;
    if (c.noMiss) s.noMiss++;
    if (c.noItem) s.noItem++;
    s.maxLv = Math.max(s.maxLv, c.lv ?? 0);
  });
/** レベルが下がる前に呼んで、到達していたレベルを残す */
export const recordLevel = (id: GameId, lv: number) =>
  update(id, (s) => {
    s.maxLv = Math.max(s.maxLv, lv);
  });
export const recordCount = (id: GameId, key: 'free' | 'games' | 'sweeps' | 'cleans') =>
  update(id, (s) => {
    s[key]++;
  });

const levels = kv('puzzle-box:level:'),
  bests = kv('puzzle-box:best:'),
  maps = kv('puzzle-box:map:');
/** 表示用：統計に、ほかの保存値にある記録を合わせて返す */
export function readRecord(id: GameId) {
  const s = loadStats(id);
  const best = bests.load<number | { all?: number }>(id); // block は点数そのもの、bang は { all, day, date }
  return {
    ...s,
    maxLv: Math.max(s.maxLv, count(levels.load(id)), id === 'ball' ? count(maps.load<{ open: number }>(id)?.open) : 0),
    bestStreak: count(streak.get(id).best),
    bestScore: count(typeof best === 'number' ? best : best?.all),
  };
}
