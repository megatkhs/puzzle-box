// Web Audio API のみで効果音を合成するエンジン（外部音声ファイルなし）
// テーマパック（SoundPack）単位で音色・レシピ・任意の振動パターンを丸ごと差し替えられる構成

export type SfxName =
  | 'tick'
  | 'tap'
  | 'place'
  | 'match'
  | 'boom'
  | 'pop'
  | 'sweep'
  | 'shuffle'
  | 'guard'
  | 'gaugeFull'
  | 'prize'
  | 'prizeGold'
  | 'tense'
  | 'clear'
  | 'clearBig'
  | 'error'
  | 'lose';

export interface SfxOptions {
  /** コンボ数（1 基準。match の音階上昇に使う） */
  combo?: number;
  /** 大きさ（1: 小 / 2: 大。boom の重さに使う） */
  scale?: 1 | 2;
}

export interface SoundPackSpec {
  readonly mainWave: OscillatorType;
  readonly subWave: OscillatorType;
  readonly attackScale: number;
  readonly decayScale: number;
  readonly filterHz: number;
  readonly noiseGain: number;
  readonly pitchMul: number;
  readonly gainMul: number;
  readonly shelfDb: number;
}

export interface ToneParams {
  freq: number;
  endFreq?: number;
  start: number;
  dur: number;
  gain: number;
  wave?: OscillatorType;
  attack?: number;
  filterHz?: number;
  filterType?: BiquadFilterType;
  q?: number;
  sat?: boolean;
}

export interface NoiseParams {
  start: number;
  dur: number;
  gain: number;
  freq: number;
  endFreq?: number;
  filterType?: BiquadFilterType;
  q?: number;
  attack?: number;
  sat?: boolean;
}

export interface SoundKit {
  readonly ac: AudioContext;
  readonly spec: SoundPackSpec;
  tone(p: ToneParams): void;
  noise(p: NoiseParams): void;
  brass(freq: number, start: number, dur: number, gain: number, bright?: number): void;
  timpani(freq: number, endFreq: number, start: number, dur: number, gain: number, sat?: boolean): void;
  strike(bodyHz: number, endBodyHz: number, woodHz: number, start: number, dur: number, gain: number): void;
  marimba(freq: number, start: number, dur: number, gain: number): void;
  glock(freq: number, start: number, dur: number, gain: number): void;
}

/** 効果音テーマパック。registerSoundPack() と setSoundPack() で丸ごと差し替え可能 */
export interface SoundPack {
  readonly id: string;
  readonly label: string;
  readonly spec: SoundPackSpec;
  /** 基本操作など lowShelf をバイパスする SE で使う別スペック（省略時は spec を使用） */
  readonly basicSpec?: SoundPackSpec;
  /** lowShelf(180Hz) をバイパスし basicSpec を使う SE 名の集合 */
  readonly bypassShelf?: ReadonlySet<SfxName>;
  /** 各 SE の再生レシピ */
  play(kit: SoundKit, name: SfxName, opts: SfxOptions, t: number): void;
  /** パック固有の振動パターンを返す（undefined なら共通同期パターンを使う） */
  haptic?(name: SfxName, opts: SfxOptions): number | number[] | 'error' | undefined;
}

const EPS = 0.0001;
const MAX_VOLUME = 0.78;
const MAX_ACTIVE_SOURCES = 64;
const PENDING_TTL_MS = 400;

function minIntervalMsOf(name: SfxName): number {
  if (name === 'tick') return 28;
  if (name === 'tap' || name === 'place') return 24;
  return 35;
}

const CLEAR_CUT_SFX = new Set<SfxName>(['clear', 'clearBig', 'lose']);

// 重厚系コンボ専用和音（1〜9コンボ: トップが 1:E4 → 9:B5 まで単調上昇し、10+ のシェパード無限上昇シャララーンへつながる）
const HEAVY_COMBO_CHORDS: readonly number[][] = [
  [261.63, 329.63], // 1: C4 → E4
  [293.66, 392.0], // 2: D4 → G4
  [261.63, 329.63, 440.0], // 3: C4 → E4 → A4
  [293.66, 392.0, 493.88], // 4: D4 → G4 → B4
  [329.63, 392.0, 523.25], // 5: E4 → G4 → C5
  [349.23, 440.0, 523.25, 659.25], // 6: F4 → A4 → C5 → E5
  [392.0, 493.88, 587.33, 783.99], // 7: G4 → B4 → D5 → G5
  [440.0, 523.25, 659.25, 880.0], // 8: A4 → C5 → E5 → A5
  [392.0, 493.88, 587.33, 987.77], // 9: G4 → B4 → D5 → B5
];

// 対数周波数上のハン窓（Raised-Cosine）で複数オクターブを滑らかにブレンドするシェパード単音発音
// 上下端で重みが 0 へなだらかに収束するので、半音境界での音量の段差が目立たず無限に上昇して聴こえる（微小な重みの打ち切りと 680Hz の音色切り替えは残る）
function playShepardVoice(
  kit: SoundKit,
  pitchSemi: number,
  at: number,
  centerHz: number,
  dur: number,
  gain: number,
  isTop = false,
) {
  const pc = ((pitchSemi % 12) + 12) % 12;
  const halfOct = 1.5;
  for (let oct = 1; oct <= 4; oct++) {
    const f = 65.40639 * 2 ** (oct + pc / 12); // oct1: C3〜B3 ... oct4: C6〜B6
    const dist = Math.log2(f / centerHz) / halfOct;
    if (Math.abs(dist) >= 1) continue;
    const w = 0.5 * (1 + Math.cos(Math.PI * dist));
    if (w < 0.12) continue;

    if (f < 680) {
      kit.marimba(f, at, dur, gain * w);
    } else {
      kit.tone({
        freq: f,
        start: at,
        dur: dur * 1.08,
        gain: gain * 0.78 * w,
        wave: 'sine',
        attack: 0.004,
        filterHz: 2300,
      });
      if (isTop && w > 0.42) {
        kit.tone({
          freq: f * 0.5,
          start: at,
          dur: dur * 0.8,
          gain: gain * 0.28 * w,
          wave: 'triangle',
          attack: 0.006,
          filterHz: 1450,
        });
      }
    }
  }
}

interface TenseHit {
  atMs: number;
  progress: number;
}

/** tense（加速ロール）の音と振動で共有する打点タイムライン */
function tenseHits(): TenseHit[] {
  const hits: TenseHit[] = [];
  const totalMs = 660;
  let cursor = 0;
  let step = 115;
  while (cursor < totalMs) {
    hits.push({ atMs: cursor, progress: cursor / totalMs });
    cursor += step;
    step = Math.max(46, step * 0.85);
  }
  return hits;
}

/** コンボ数を 1 以上の整数にそろえる（NaN・Infinity・0・負数は 1 に丸める） */
function comboOf(opts: SfxOptions): number {
  const n = Math.round(opts.combo ?? 1);
  return Number.isFinite(n) ? Math.max(1, n) : 1;
}

function defaultSfxHaptic(name: SfxName, opts: SfxOptions = {}): number | number[] {
  switch (name) {
    case 'tick':
      return 10;
    case 'tap':
      return 18;
    case 'place':
      return 32;
    case 'match': {
      // 休み幅を確保し、音アルペジオと完全一致させる（10+ は 5音シャララーンの 1・3・5音目 0, 64, 128ms に同期）
      const c = comboOf(opts);
      if (c <= 2) return [18, 28, 24]; // 0, 46ms
      if (c <= 5) return [18, 28, 20, 26, 30]; // 0, 46, 92ms
      if (c <= 9) return [18, 28, 18, 28, 20, 26, 42]; // 0, 46, 92, 138ms
      return [18, 46, 20, 44, 58]; // 10+: 0, 64, 128ms
    }
    case 'boom':
      // 優しい「ボフッ…／ドフゥゥ…」に合わせた軽快な余韻
      return opts.scale === 2 ? [95, 24, 48, 22, 22] : [60, 22, 30];
    case 'pop':
      return [16, 18, 42]; // 0ms 溜め → 34ms 破裂
    case 'sweep':
      return [18, 55, 22, 55, 32]; // 3音スウィープ拍
    case 'shuffle':
      return [18, 34, 18, 34, 18, 34, 18, 34, 18, 34, 24]; // 52ms 周期 × 6打
    case 'guard':
      return [55, 22, 22, 18, 16]; // 0ms 受け止め強 → ベル余韻
    case 'gaugeFull':
      return [28, 44, 24, 48, 28, 44, 64]; // 72ms 拍 × 4音
    case 'prize':
      return [28, 60, 28, 60, 32, 56, 90]; // 88ms 周期 × 4音
    case 'prizeGold':
      return [45, 35, 18, 42, 18, 42, 18, 42, 20, 120, 150]; // 0ms 重撃 → アルペジオ → 400ms 大和音
    case 'tense': {
      const hits = tenseHits();
      const pattern: number[] = [];
      for (let i = 0; i < hits.length; i++) {
        const cur = hits[i];
        const next = hits[i + 1];
        const desired = Math.round(14 + cur.progress * 24);
        if (!next) {
          pattern.push(desired);
        } else {
          const span = Math.round(next.atMs - cur.atMs);
          const dur = Math.max(12, Math.min(desired, span - 12));
          const gap = Math.max(12, span - dur);
          pattern.push(dur, gap);
        }
      }
      return pattern;
    }
    case 'clear':
      return [34, 66, 34, 66, 36, 64, 28, 92, 180]; // 0, 100, 200, 300, 420ms
    case 'clearBig':
      return [48, 112, 52, 128, 60, 60, 32, 68, 36, 84, 240]; // 0, 160, 340, 460, 560, 680ms
    case 'error':
      return [65, 80, 95]; // 0ms, 145ms の重い2連打
    case 'lose':
      return [55, 155, 50, 160, 45, 165, 120]; // 0, 210, 420, 630ms の4和音下降
  }
}

// ── デフォルトテーマパック：重厚（基本操作のみ軽快なおもちゃ風ハイブリッド） ──
const HEAVY_BASIC_SPEC: SoundPackSpec = {
  mainWave: 'sine',
  subWave: 'triangle',
  attackScale: 1,
  decayScale: 1,
  filterHz: 4600,
  noiseGain: 1,
  pitchMul: 1,
  gainMul: 1,
  shelfDb: 0,
};

const HEAVY_SPEC: SoundPackSpec = {
  mainWave: 'triangle',
  subWave: 'sine',
  attackScale: 1,
  decayScale: 1,
  filterHz: 3200,
  noiseGain: 1,
  pitchMul: 1,
  gainMul: 1,
  shelfDb: 3.5,
};

const HEAVY_BASIC_SFX = new Set<SfxName>(['tick', 'tap', 'place']);

export const heavyPack: SoundPack = {
  id: 'heavy',
  label: '重厚',
  spec: HEAVY_SPEC,
  basicSpec: HEAVY_BASIC_SPEC,
  bypassShelf: HEAVY_BASIC_SFX,
  play(kit, name, opts, t) {
    const { tone, noise, brass, timpani, strike, marimba, glock, spec } = kit;
    switch (name) {
      case 'tick': {
        tone({
          freq: 540,
          endFreq: 340,
          start: t,
          dur: 0.026,
          gain: 0.14,
          wave: 'sine',
          attack: 0.002,
          filterHz: 1600,
        });
        noise({
          start: t,
          dur: 0.014,
          gain: 0.055,
          freq: 1350,
          filterType: 'bandpass',
          q: 1.2,
        });
        break;
      }

      case 'tap': {
        tone({
          freq: 420,
          endFreq: 690,
          start: t,
          dur: 0.068,
          gain: 0.38,
          wave: spec.mainWave,
          attack: 0.004,
        });
        tone({
          freq: 840,
          endFreq: 980,
          start: t,
          dur: 0.04,
          gain: 0.14,
          wave: 'sine',
          attack: 0.003,
        });
        break;
      }

      case 'place': {
        tone({
          freq: 230,
          endFreq: 112,
          start: t,
          dur: 0.1,
          gain: 0.5,
          wave: spec.mainWave,
          attack: 0.003,
        });
        tone({
          freq: 420,
          endFreq: 210,
          start: t,
          dur: 0.045,
          gain: 0.2,
          wave: spec.subWave,
          attack: 0.002,
        });
        noise({
          start: t,
          dur: 0.032,
          gain: 0.15,
          freq: 920,
          filterType: 'lowpass',
          q: 0.8,
        });
        break;
      }

      case 'match': {
        // 1〜9 で段階上昇し、10 以降は 5音高速シャララーン × シェパード音階で何十コンボでも途切れず半音ずつ無限上昇する
        const c = comboOf(opts);

        if (c <= 2) {
          // 1〜2コンボ：軽やか・コンパクトにして後半の伸びしろを作る（0, 46ms）
          const notes = HEAVY_COMBO_CHORDS[c - 1];
          const g = c === 1 ? 0.25 : 0.27;
          const d = c === 1 ? 0.17 : 0.2;
          tone({ freq: notes[0] * 0.5, start: t, dur: 0.12, gain: 0.15, wave: 'sine', attack: 0.004, filterHz: 420 });
          marimba(notes[0], t, d, g);
          marimba(notes[1], t + 0.046, d + 0.02, g - 0.02);
        } else if (c <= 5) {
          // 3〜5コンボ：ティンパニ胴鳴り加入＋マリンバ3音（0, 46, 92ms）
          const notes = HEAVY_COMBO_CHORDS[c - 1];
          const p = (c - 3) / 2;
          const g = 0.3 + p * 0.04;
          const d = 0.24 + p * 0.06;
          timpani(notes[0] * 0.5, notes[0] * 0.34, t, 0.18, 0.24 + p * 0.06);
          marimba(notes[0], t, d, g);
          marimba(notes[1], t + 0.046, d + 0.02, g - 0.02);
          marimba(notes[2], t + 0.092, d + 0.05, g);
        } else if (c <= 9) {
          // 6〜9コンボ：力強いティンパニ＋マリンバ3音＋丸いヴィブラフォン＋低中域支え（0, 46, 92, 138ms）
          const notes = HEAVY_COMBO_CHORDS[c - 1];
          const p = (c - 6) / 3;
          const g = 0.34 + p * 0.04;
          const d = 0.3 + p * 0.08;
          timpani(notes[0] * 0.5, notes[0] * 0.33, t, 0.22, 0.32 + p * 0.06);
          tone({
            freq: notes[0] * 0.5,
            start: t + 0.02,
            dur: 0.38,
            gain: 0.16,
            wave: 'triangle',
            attack: 0.012,
            filterHz: 900,
          });
          marimba(notes[0], t, d, g);
          marimba(notes[1], t + 0.046, d + 0.02, g - 0.02);
          marimba(notes[2], t + 0.092, d + 0.04, g - 0.01);
          glock(notes[3], t + 0.138, 0.44 + p * 0.08, 0.24 + p * 0.04);
        } else {
          // 10コンボ以上：5音高速シャララーン（32ms刻み）× シェパード無限半音上昇（18+ で余韻スパークル追加）
          const semi = c - 10;
          // 打撃の胴鳴りは深い大太鼓帯域（116.5→72Hz）に固定し、高域ピッチドロップの「プンッ」を防ぐ
          timpani(116.54, 72.0, t, 0.22, 0.4);

          // コードのルート音程感はピッチドロップしない triangle ベース（シェパード窓。中心 147Hz の ±1 オクターブ）で滑らかに追従
          const rootPc = ((semi % 12) + 12) % 12;
          for (let oct = 0; oct <= 2; oct++) {
            const bf = 65.40639 * 2 ** (oct + rootPc / 12);
            const bDist = Math.log2(bf / 146.83) / 1.0;
            if (Math.abs(bDist) >= 1) continue;
            const bw = 0.5 * (1 + Math.cos(Math.PI * bDist));
            if (bw < 0.12) continue;
            tone({
              freq: bf,
              start: t + 0.014,
              dur: 0.36,
              gain: 0.18 * bw,
              wave: 'triangle',
              attack: 0.012,
              filterHz: 820,
            });
          }

          const offsets = [0, 4, 7, 12, 16];
          const centers = [450, 520, 595, 680, 780];
          for (let i = 0; i < offsets.length; i++) {
            const isTop = i === 4;
            playShepardVoice(
              kit,
              semi + offsets[i],
              t + i * 0.032,
              centers[i],
              isTop ? 0.46 : 0.3 + i * 0.02,
              isTop ? 0.41 : 0.34,
              isTop,
            );
          }

          if (c >= 18) {
            playShepardVoice(kit, semi + 19, t + 0.16, 830, 0.38, 0.21, false);
          }
        }
        break;
      }

      case 'boom': {
        // sweep 裏ノイズと同じ声質の優しい 2 層フィルタースイープ（下向き「ボフッ…／ドフゥゥ…」）
        const big = opts.scale === 2;
        noise({
          start: t,
          dur: big ? 0.58 : 0.38,
          gain: big ? 0.88 : 0.68,
          freq: (big ? 1150 : 950) * spec.pitchMul,
          endFreq: (big ? 180 : 220) * spec.pitchMul,
          filterType: 'bandpass',
          q: big ? 0.75 : 0.8,
          attack: 0.018,
        });
        noise({
          start: t,
          dur: big ? 0.68 : 0.44,
          gain: big ? 0.72 : 0.56,
          freq: (big ? 600 : 520) * spec.pitchMul,
          endFreq: (big ? 95 : 120) * spec.pitchMul,
          filterType: 'lowpass',
          q: 0.65,
          attack: 0.024,
        });
        break;
      }

      case 'pop': {
        tone({
          freq: 185,
          endFreq: 560,
          start: t,
          dur: 0.12,
          gain: 0.42,
          wave: 'sine',
          attack: 0.004,
          filterHz: 1800,
          sat: true,
        });
        tone({
          freq: 310,
          endFreq: 640,
          start: t + 0.01,
          dur: 0.095,
          gain: 0.24,
          wave: 'triangle',
          attack: 0.003,
          filterHz: 2000,
        });
        noise({
          start: t + 0.032,
          dur: 0.065,
          gain: 0.34,
          freq: 1350,
          endFreq: 380,
          filterType: 'bandpass',
          q: 1.4,
          sat: true,
        });
        break;
      }

      case 'sweep': {
        noise({
          start: t,
          dur: 0.36,
          gain: 0.42,
          freq: 360,
          endFreq: 2200,
          filterType: 'bandpass',
          q: 1.25,
          attack: 0.025,
        });
        [261.63, 392.0, 523.25].forEach((f, i) => {
          brass(f, t + 0.015 + i * 0.075, 0.22, 0.22, 0.9);
        });
        break;
      }

      case 'shuffle': {
        const ratios = [0.9, 1.15, 0.84, 1.22, 0.98, 1.28];
        ratios.forEach((r, i) => {
          strike(220 * r, 118 * r, 620 * r, t + i * 0.052, 0.056, 0.3);
        });
        break;
      }

      case 'guard': {
        timpani(160, 78, t, 0.22, 0.48, true);
        [329.63, 493.88, 659.25, 987.77].forEach((f, i) => {
          tone({
            freq: f,
            start: t + i * 0.032,
            dur: 0.34,
            gain: i < 2 ? 0.22 : 0.18,
            wave: i % 2 === 0 ? 'triangle' : 'sine',
            attack: 0.003,
            filterHz: 3400,
          });
        });
        brass(329.63, t + 0.02, 0.28, 0.16, 1.05);
        break;
      }

      case 'gaugeFull': {
        timpani(130.81, 65.41, t, 0.28, 0.48, true);
        [261.63, 329.63, 392.0, 523.25].forEach((f, i) => {
          brass(f, t + i * 0.072, i === 3 ? 0.38 : 0.16, 0.24 + i * 0.02, 0.95);
        });
        break;
      }

      case 'prize': {
        timpani(130.81, 70, t, 0.28, 0.44);
        brass(130.81, t, 0.62, 0.2, 0.72);
        [261.63, 329.63, 392.0, 523.25].forEach((f, i) => {
          brass(f, t + i * 0.088, i === 3 ? 0.44 : 0.2, 0.25, 1.0);
        });
        break;
      }

      case 'prizeGold': {
        timpani(98.0, 49.0, t, 0.34, 0.54, true);
        const arp = [261.63, 329.63, 392.0, 493.88, 523.25, 659.25];
        arp.forEach((f, i) => {
          brass(f, t + 0.03 + i * 0.06, 0.2, 0.2, 1.05);
        });
        const chordAt = t + 0.4;
        timpani(130.81, 65.41, chordAt, 0.44, 0.48, true);
        brass(130.81, chordAt, 0.68, 0.26, 0.78);
        [261.63, 329.63, 392.0, 523.25].forEach((f, i) => {
          brass(f, chordAt + i * 0.014, 0.65, 0.19, 1.08);
        });
        [1046.5, 1318.51, 1567.98].forEach((f, i) => {
          tone({
            freq: f,
            start: chordAt + 0.04 + i * 0.035,
            dur: 0.54,
            gain: 0.12,
            wave: 'sine',
            attack: 0.004,
            filterHz: 4200,
          });
        });
        break;
      }

      case 'tense': {
        const hits = tenseHits();
        hits.forEach((hit, idx) => {
          const g = 0.18 + hit.progress * 0.34;
          const f = 95 + hit.progress * 53 + (idx % 2 === 0 ? 0 : 8);
          timpani(f, f * 0.68, t + hit.atMs / 1000, 0.085, g, hit.progress > 0.5);
        });
        break;
      }

      case 'clear': {
        timpani(130.81, 65.41, t, 0.28, 0.46, true);
        brass(130.81, t, 0.24, 0.22, 0.75);
        brass(98.0, t + 0.22, 0.22, 0.22, 0.75);
        const melody: [number, number, number][] = [
          [261.63, 0, 0.16],
          [329.63, 0.1, 0.16],
          [392.0, 0.2, 0.16],
          [329.63, 0.3, 0.14],
          [523.25, 0.42, 0.46],
        ];
        for (const [f, at, dur] of melody) {
          brass(f, t + at, dur, 0.24, 1.0);
          tone({ freq: f * 2, start: t + at, dur: dur * 0.8, gain: 0.12, wave: 'triangle', attack: 0.004 });
        }
        timpani(130.81, 65.41, t + 0.42, 0.42, 0.42);
        brass(130.81, t + 0.42, 0.5, 0.24, 0.8);
        brass(261.63, t + 0.42, 0.48, 0.18, 0.95);
        brass(392.0, t + 0.42, 0.48, 0.18, 0.95);
        break;
      }

      case 'clearBig': {
        timpani(98.0, 49.0, t, 0.22, 0.46, true);
        timpani(110.0, 55.0, t + 0.16, 0.22, 0.48, true);
        timpani(130.81, 65.41, t + 0.34, 0.28, 0.52, true);
        const line1: [number, number, number][] = [
          [261.63, 0, 0.15],
          [329.63, 0.09, 0.15],
          [392.0, 0.18, 0.16],
          [523.25, 0.28, 0.22],
        ];
        const line2: [number, number, number][] = [
          [392.0, 0.46, 0.15],
          [493.88, 0.56, 0.16],
        ];
        for (const [f, at, dur] of [...line1, ...line2]) {
          brass(f, t + at, dur, 0.25, 1.05);
        }
        const endAt = t + 0.68;
        timpani(130.81, 58, endAt, 0.62, 0.58, true);
        brass(65.41, endAt, 0.72, 0.26, 0.7);
        brass(130.81, endAt, 0.7, 0.24, 0.8);
        [261.63, 329.63, 392.0, 523.25].forEach((f, i) => {
          brass(f, endAt + i * 0.015, 0.68, 0.18, 1.1);
        });
        [1046.5, 1318.51, 1567.98].forEach((f, i) => {
          tone({
            freq: f,
            start: endAt + 0.05 + i * 0.035,
            dur: 0.62,
            gain: 0.13,
            wave: 'sine',
            attack: 0.004,
            filterHz: 4200,
          });
        });
        break;
      }

      case 'error': {
        [
          [145, 102, 0, 0.14],
          [120, 84, 0.145, 0.18],
        ].forEach(([f0, f1, at, dur]) => {
          tone({
            freq: f0,
            endFreq: f1,
            start: t + at,
            dur,
            gain: 0.44,
            wave: 'sawtooth',
            attack: 0.005,
            filterHz: 580,
            sat: true,
          });
          tone({
            freq: f0 * 1.41,
            endFreq: f1 * 1.41,
            start: t + at,
            dur,
            gain: 0.24,
            wave: 'triangle',
            attack: 0.005,
            filterHz: 520,
          });
          timpani(f0 * 0.75, f1 * 0.55, t + at, dur * 0.9, 0.34);
        });
        break;
      }

      case 'lose': {
        const chords: [number, number, number, number][] = [
          [196.0, 130.81, 0, 0.25],
          [174.61, 123.47, 0.21, 0.25],
          [155.56, 103.83, 0.42, 0.26],
          [130.81, 98.0, 0.63, 0.48],
        ];
        for (const [hi, lo, at, dur] of chords) {
          brass(hi, t + at, dur, 0.2, 0.62);
          brass(lo, t + at, dur, 0.22, 0.55);
        }
        timpani(98.0, 58.0, t + 0.63, 0.46, 0.36);
        break;
      }
    }
  },
};

// ── テーマパック登録・切り替え ──
const packs = new Map<string, SoundPack>([[heavyPack.id, heavyPack]]);
let activePack: SoundPack = heavyPack;

export function registerSoundPack(pack: SoundPack): void {
  packs.set(pack.id, pack);
  if (activePack.id === pack.id) {
    activePack = pack;
    if (ctx) syncMasterGain(ctx);
  }
}

export function setSoundPack(id: string): boolean {
  const next = packs.get(id);
  if (!next) return false;
  activePack = next;
  if (ctx) syncMasterGain(ctx);
  return true;
}

export function getSoundPack(): SoundPack {
  return activePack;
}

export function listSoundPacks(): readonly { id: string; label: string }[] {
  return [...packs.values()].map((p) => ({ id: p.id, label: p.label }));
}

/** 音のアタック時刻・強弱カーブと同期した振動パターンを返す（パック固有定義があれば優先） */
export function getSfxHaptic(name: SfxName, opts: SfxOptions = {}): number | number[] | 'error' {
  return activePack.haptic?.(name, opts) ?? defaultSfxHaptic(name, opts);
}

// ── AudioContext ライフサイクル・ボイス管理 ──
interface Voice {
  gain: GainNode;
  sources: Set<AudioScheduledSourceNode>;
  startedAt: number;
}

let volume = 0.75;
let ctx: AudioContext | null = null;
let presetBus: GainNode | null = null;
let satCurve: Float32Array<ArrayBuffer> | null = null;
let lowShelf: BiquadFilterNode | null = null;
let compNode: DynamicsCompressorNode | null = null;
let masterGain: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
const activeVoices = new Set<Voice>();
const lastPlayMs = new Map<SfxName, number>();
let pending: { name: SfxName; opts: SfxOptions; atMs: number } | null = null;
let visibilityBound = false;
let globalUnlockBound = false;
const stateListeners = new Set<() => void>();

function emitStateChange() {
  for (const fn of stateListeners) fn();
}

/** AudioContext の状態変化・表示状態変化を受け取るリスナーを登録する */
export function onAudioStateChange(listener: () => void): () => void {
  stateListeners.add(listener);
  return () => {
    stateListeners.delete(listener);
  };
}

function stopVoice(v: Voice, fadeSec = 0.015) {
  if (!ctx || !activeVoices.has(v)) return;
  activeVoices.delete(v);
  const now = ctx.currentTime;
  const g = v.gain.gain;
  try {
    g.cancelScheduledValues(now);
    const cur = Math.max(EPS, g.value);
    g.setValueAtTime(cur, now);
    g.exponentialRampToValueAtTime(EPS, now + fadeSec);
  } catch {
    /* 既に切断済みなら無視 */
  }
  const stopAt = now + fadeSec + 0.005;
  for (const src of v.sources) {
    try {
      src.stop(stopAt);
    } catch {
      /* 未開始・終了済みなら無視 */
    }
  }
  const targetGain = v.gain;
  setTimeout(
    () => {
      try {
        targetGain.disconnect();
      } catch {
        /* 無視 */
      }
    },
    Math.ceil((fadeSec + 0.06) * 1000),
  );
}

/** 発音中・予約済みのすべての効果音を短いフェードで停止する */
export function stopAllSfx(fadeSec = 0.015): void {
  pending = null;
  for (const v of [...activeVoices]) stopVoice(v, fadeSec);
}

function activeSourceCount(): number {
  let total = 0;
  for (const v of activeVoices) total += v.sources.size;
  return total;
}

function resetContext() {
  activeVoices.clear();
  pending = null;
  ctx = null;
  presetBus = null;
  satCurve = null;
  lowShelf = null;
  compNode = null;
  masterGain = null;
  noiseBuf = null;
}

function flushPending() {
  if (!pending || !ctx || ctx.state !== 'running') return;
  if (typeof document !== 'undefined' && document.hidden) {
    pending = null;
    return;
  }
  const item = pending;
  pending = null;
  if (performance.now() - item.atMs > PENDING_TTL_MS) return;
  playSfx(item.name, item.opts);
}

function bindGlobalListeners() {
  if (!visibilityBound && typeof document !== 'undefined') {
    visibilityBound = true;
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        pending = null;
        stopAllSfx(0.01);
        if (ctx && ctx.state === 'running') {
          void ctx.suspend().catch(() => {});
        }
      }
      emitStateChange();
    });
  }
  if (!globalUnlockBound && typeof window !== 'undefined') {
    globalUnlockBound = true;
    const onGesture = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (ctx && ctx.state !== 'running') void unlockAudio();
    };
    for (const ev of ['pointerup', 'click', 'keydown', 'touchend'] as const) {
      window.addEventListener(ev, onGesture, { passive: true });
    }
  }
}

type AudioSessionLike = { type?: string };
type NavigatorWithAudioSession = Navigator & { audioSession?: AudioSessionLike };
type WindowWithWebkitAudio = Window & { webkitAudioContext?: typeof AudioContext };

function getAudioSession(): AudioSessionLike | null {
  if (typeof navigator === 'undefined') return null;
  return (navigator as NavigatorWithAudioSession).audioSession ?? null;
}

function getAudioCtor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  return window.AudioContext ?? (window as WindowWithWebkitAudio).webkitAudioContext ?? null;
}

function makeSatCurve(amount = 1.8): Float32Array<ArrayBuffer> {
  const n = 256;
  const curve = new Float32Array(new ArrayBuffer(n * 4));
  const norm = Math.tanh(amount);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1;
    curve[i] = Math.tanh(x * amount) / norm;
  }
  return curve;
}

function ensureContext(): AudioContext | null {
  bindGlobalListeners();
  if (ctx && ctx.state === 'closed') resetContext();
  if (ctx) return ctx;
  const Ctor = getAudioCtor();
  if (!Ctor) return null;

  const session = getAudioSession();
  if (session) {
    try {
      session.type = 'ambient';
    } catch {
      /* 未対応・読み取り専用環境では無視 */
    }
  }

  let ac: AudioContext;
  try {
    ac = new Ctor();
  } catch {
    return null;
  }
  ctx = ac;
  ac.addEventListener('statechange', () => {
    if (ctx === ac) {
      if (ac.state === 'running') flushPending();
      emitStateChange();
    }
  });

  // 演出系: source -> presetBus -> lowShelf(180Hz) -> compNode -> masterGain -> destination
  // バイパス指定 SE: source -> compNode -> masterGain -> destination
  const bus = ac.createGain();
  bus.gain.value = 1;

  satCurve = makeSatCurve(1.8);

  const shelf = ac.createBiquadFilter();
  shelf.type = 'lowshelf';
  shelf.frequency.value = 180;
  shelf.gain.value = activePack.spec.shelfDb;

  const comp = ac.createDynamicsCompressor();
  comp.threshold.value = -10;
  comp.knee.value = 12;
  comp.ratio.value = 4;
  comp.attack.value = 0.003;
  comp.release.value = 0.12;

  const gain = ac.createGain();
  gain.gain.value = volume * MAX_VOLUME;

  bus.connect(shelf);
  shelf.connect(comp);
  comp.connect(gain);
  gain.connect(ac.destination);

  presetBus = bus;
  lowShelf = shelf;
  compNode = comp;
  masterGain = gain;

  const len = Math.max(1, Math.floor(ac.sampleRate));
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  noiseBuf = buf;

  return ac;
}

function syncMasterGain(ac: AudioContext) {
  if (masterGain) {
    const now = ac.currentTime;
    masterGain.gain.cancelScheduledValues(now);
    masterGain.gain.setTargetAtTime(volume * MAX_VOLUME, now, 0.015);
  }
  if (lowShelf) {
    const now = ac.currentTime;
    lowShelf.gain.cancelScheduledValues(now);
    lowShelf.gain.setTargetAtTime(activePack.spec.shelfDb, now, 0.02);
  }
}

/** 初回ユーザー操作時に AudioContext を起動／再開する（iOS の interrupted を含む） */
export async function unlockAudio(): Promise<AudioContextState | 'unsupported'> {
  if (typeof document !== 'undefined' && document.hidden) return getAudioState().state;
  const ac = ensureContext();
  if (!ac) return 'unsupported';
  if (ac.state !== 'running') {
    try {
      await ac.resume();
    } catch {
      /* 自動再生制限などで失敗した場合は状態をそのまま返す */
    }
  }
  if (ac.state === 'running') flushPending();
  emitStateChange();
  return ac.state;
}

/** 現在の AudioContext と audioSession の状態を返す */
export function getAudioState(): {
  state: AudioContextState | 'unsupported';
  sampleRate: number | null;
  audioSession: string | null;
} {
  const session = getAudioSession();
  const audioSession = typeof session?.type === 'string' ? session.type : null;
  if (!ctx) {
    return {
      state: getAudioCtor() ? 'suspended' : 'unsupported',
      sampleRate: null,
      audioSession,
    };
  }
  return {
    state: ctx.state,
    sampleRate: ctx.sampleRate,
    audioSession,
  };
}

export function setSoundVolume(vol: number): void {
  const v = Number.isFinite(vol) ? Math.min(1, Math.max(0, vol)) : 0.75;
  volume = v;
  if (ctx) syncMasterGain(ctx);
}

export function getSoundVolume(): number {
  return volume;
}

/** ボイスごとの飽和器（voiceGain の手前に置くので、stopVoice() のフェードが飽和音にも効く） */
function makeVoiceSat(ac: AudioContext, curve: Float32Array<ArrayBuffer>, dest: AudioNode): AudioNode {
  const shaper = ac.createWaveShaper();
  shaper.curve = curve;
  shaper.oversample = '2x';
  const trim = ac.createGain();
  trim.gain.value = 0.72;
  shaper.connect(trim);
  trim.connect(dest);
  return shaper;
}

function makeKit(
  ac: AudioContext,
  dest: AudioNode,
  satDest: () => AudioNode,
  spec: SoundPackSpec,
  voice: Voice,
): SoundKit {
  function track(node: AudioScheduledSourceNode) {
    voice.sources.add(node);
    node.onended = () => {
      voice.sources.delete(node);
      if (voice.sources.size === 0 && activeVoices.has(voice)) {
        activeVoices.delete(voice);
        try {
          voice.gain.disconnect();
        } catch {
          /* 無視 */
        }
      }
    };
  }

  function tone(p: ToneParams) {
    const osc = ac.createOscillator();
    osc.type = p.wave ?? spec.mainWave;

    const f0 = Math.max(20, p.freq * spec.pitchMul);
    osc.frequency.setValueAtTime(f0, p.start);
    if (p.endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, p.endFreq * spec.pitchMul), p.start + p.dur);
    }

    const filter = ac.createBiquadFilter();
    filter.type = p.filterType ?? 'lowpass';
    filter.frequency.setValueAtTime(Math.max(20, Math.min(p.filterHz ?? spec.filterHz, spec.filterHz * 1.4)), p.start);
    filter.Q.value = p.q ?? (p.wave === 'square' ? 0.6 : 0.9);

    const env = ac.createGain();
    const atk = Math.max(0.002, (p.attack ?? 0.006) * spec.attackScale);
    const dur = Math.max(atk + 0.01, p.dur * spec.decayScale);
    const peak = Math.max(EPS, p.gain * spec.gainMul);

    env.gain.setValueAtTime(EPS, p.start);
    env.gain.linearRampToValueAtTime(peak, p.start + atk);
    env.gain.exponentialRampToValueAtTime(EPS, p.start + dur);

    osc.connect(filter);
    filter.connect(env);
    env.connect(p.sat ? satDest() : dest);

    track(osc);
    osc.start(p.start);
    osc.stop(p.start + dur + 0.01);
  }

  function noise(p: NoiseParams) {
    if (!noiseBuf) return;
    const src = ac.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;

    const filter = ac.createBiquadFilter();
    filter.type = p.filterType ?? 'bandpass';
    filter.frequency.setValueAtTime(Math.max(40, p.freq), p.start);
    if (p.endFreq !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, p.endFreq), p.start + p.dur);
    }
    filter.Q.value = p.q ?? 1.2;

    const env = ac.createGain();
    const atk = Math.max(0.002, p.attack ?? 0.004);
    const dur = Math.max(atk + 0.01, p.dur);
    const peak = Math.max(EPS, p.gain * spec.noiseGain);

    env.gain.setValueAtTime(EPS, p.start);
    env.gain.linearRampToValueAtTime(peak, p.start + atk);
    env.gain.exponentialRampToValueAtTime(EPS, p.start + dur);

    src.connect(filter);
    filter.connect(env);
    env.connect(p.sat ? satDest() : dest);

    const offset = Math.random() * Math.max(0.1, noiseBuf.duration - 0.15);
    track(src);
    src.start(p.start, offset);
    src.stop(p.start + dur + 0.01);
  }

  function brass(freq: number, start: number, dur: number, gain: number, bright = 1) {
    const base = Math.max(20, freq * spec.pitchMul);
    const atk = Math.max(0.008, 0.016 * spec.attackScale);
    const total = Math.max(atk + 0.03, dur * spec.decayScale);
    const peak = Math.max(EPS, gain * spec.gainMul);

    const filter = ac.createBiquadFilter();
    filter.type = 'lowpass';
    const openHz = Math.min(spec.filterHz * 1.45, Math.max(80, base * 4.0 * bright));
    const holdHz = Math.min(spec.filterHz * 1.15, Math.max(60, base * 1.9 * bright));
    filter.frequency.setValueAtTime(Math.max(40, base * 1.4), start);
    filter.frequency.exponentialRampToValueAtTime(openHz, start + atk * 1.4);
    filter.frequency.exponentialRampToValueAtTime(holdHz, start + total);
    filter.Q.value = 1.15;

    const env = ac.createGain();
    env.gain.setValueAtTime(EPS, start);
    env.gain.linearRampToValueAtTime(peak, start + atk);
    env.gain.exponentialRampToValueAtTime(EPS, start + total);

    filter.connect(env);
    env.connect(dest);

    const voices: [OscillatorType, number, number, number][] = [
      ['sawtooth', base, -6, 0.34],
      ['sawtooth', base, 6, 0.34],
      ['triangle', Math.max(20, base * 0.5), 0, 0.42],
    ];
    for (const [wave, f, detune, mix] of voices) {
      const osc = ac.createOscillator();
      const vg = ac.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(f, start);
      osc.detune.value = detune;
      vg.gain.value = mix;
      osc.connect(vg);
      vg.connect(filter);
      track(osc);
      osc.start(start);
      osc.stop(start + total + 0.015);
    }
  }

  function timpani(freq: number, endFreq: number, start: number, dur: number, gain: number, sat = false) {
    tone({
      freq,
      endFreq,
      start,
      dur,
      gain,
      wave: 'sine',
      attack: 0.004,
      filterHz: Math.max(220, freq * 3.2),
      sat,
    });
    tone({
      freq: freq * 1.48,
      endFreq: endFreq * 1.42,
      start,
      dur: dur * 0.42,
      gain: gain * 0.32,
      wave: 'triangle',
      attack: 0.003,
      filterHz: Math.max(400, freq * 4.5),
      sat,
    });
    noise({
      start,
      dur: Math.min(0.06, dur * 0.3),
      gain: gain * 0.34,
      freq: Math.max(180, freq * 2.8),
      endFreq: 90,
      filterType: 'lowpass',
      q: 0.9,
      sat,
    });
  }

  function strike(bodyHz: number, endBodyHz: number, woodHz: number, start: number, dur: number, gain: number) {
    tone({
      freq: bodyHz,
      endFreq: endBodyHz,
      start,
      dur,
      gain,
      wave: 'sine',
      attack: 0.002,
      filterHz: Math.max(420, bodyHz * 3.8),
      sat: true,
    });
    tone({
      freq: woodHz,
      endFreq: woodHz * 0.68,
      start,
      dur: dur * 0.46,
      gain: gain * 0.4,
      wave: 'triangle',
      attack: 0.002,
      filterHz: Math.max(900, woodHz * 2.2),
    });
    noise({
      start,
      dur: Math.min(0.04, dur * 0.45),
      gain: gain * 0.32,
      freq: Math.max(600, woodHz * 2.1),
      endFreq: Math.max(240, woodHz * 0.8),
      filterType: 'bandpass',
      q: 1.6,
    });
  }

  function marimba(freq: number, start: number, dur: number, gain: number) {
    noise({
      start,
      dur: 0.012,
      gain: gain * 0.26,
      freq: Math.min(2200, Math.max(420, freq * 2.8 * spec.pitchMul)),
      filterType: 'bandpass',
      q: 1.6,
      attack: 0.002,
    });
    if (freq * 3.98 <= 2100) {
      tone({
        freq: freq * 3.98,
        start,
        dur: 0.038,
        gain: gain * 0.12,
        wave: 'sine',
        attack: 0.002,
        filterHz: 2200,
      });
    }
    tone({
      freq,
      start,
      dur,
      gain,
      wave: 'sine',
      attack: 0.003,
      filterHz: Math.min(2400, Math.max(600, freq * 4.2)),
    });
    if (freq * 2 <= 2200) {
      tone({
        freq: freq * 2,
        start,
        dur: dur * 0.45,
        gain: gain * 0.14,
        wave: 'sine',
        attack: 0.003,
        filterHz: Math.min(2400, Math.max(700, freq * 3.8)),
      });
    }
  }

  function glock(freq: number, start: number, dur: number, gain: number) {
    tone({
      freq,
      start,
      dur,
      gain,
      wave: 'sine',
      attack: 0.008,
      filterHz: 2400,
    });
    tone({
      freq: Math.min(2300, freq * 2),
      start,
      dur: 0.06,
      gain: gain * 0.1,
      wave: 'sine',
      attack: 0.006,
      filterHz: 2400,
    });
  }

  return { ac, spec, tone, noise, brass, timpani, strike, marimba, glock };
}

/** 効果音を1回再生する。実際に予約できたら true、非表示・休止中・音量0・スロットルなら false */
export function playSfx(name: SfxName, opts: SfxOptions = {}): boolean {
  if (volume <= 0) return false;
  if (typeof document !== 'undefined' && document.hidden) return false;

  const nowMs = performance.now();
  const prevMs = lastPlayMs.get(name) ?? -Infinity;
  if (nowMs - prevMs < minIntervalMsOf(name)) return false;

  const ac = ensureContext();
  if (!ac || !presetBus || !satCurve || !compNode) return false;
  syncMasterGain(ac);

  if (ac.state !== 'running') {
    // 休止中・interrupted 中は予約を溜めず、直近 1 音だけ期限付きで保持して再開を試みる
    pending = { name, opts, atMs: nowMs };
    void unlockAudio();
    return false;
  }

  lastPlayMs.set(name, nowMs);

  // clear / clearBig / lose 開始時は直前の音を短くフェードして濁りを防ぐ
  if (CLEAR_CUT_SFX.has(name)) stopAllSfx(0.025);

  // 同時アクティブ音源数が上限を超える場合は古いボイスから止める
  while (activeSourceCount() >= MAX_ACTIVE_SOURCES && activeVoices.size > 0) {
    const oldest = activeVoices.values().next().value;
    if (!oldest) break;
    stopVoice(oldest, 0.015);
  }

  const bypass = activePack.bypassShelf?.has(name) ?? false;
  const targetBus = bypass ? compNode : presetBus;
  const spec = bypass && activePack.basicSpec ? activePack.basicSpec : activePack.spec;

  const voiceGain = ac.createGain();
  voiceGain.gain.value = 1;
  voiceGain.connect(targetBus);

  const voice: Voice = { gain: voiceGain, sources: new Set(), startedAt: nowMs };
  activeVoices.add(voice);

  const curve = satCurve;
  let voiceSat: AudioNode | null = null;
  const kit = makeKit(ac, voiceGain, () => (voiceSat ??= makeVoiceSat(ac, curve, voiceGain)), spec, voice);
  const t = ac.currentTime + 0.003;
  activePack.play(kit, name, opts, t);

  if (voice.sources.size === 0) {
    activeVoices.delete(voice);
    try {
      voiceGain.disconnect();
    } catch {
      /* 無視 */
    }
    return false;
  }

  return true;
}
