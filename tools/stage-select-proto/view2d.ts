import {
  COLORS,
  PROPS,
  type PropDef,
  type ProtoState,
  pathX,
  ROAD_Z_MAX,
  ROAD_Z_MIN,
  STAGES,
  type StageDef,
} from './data.ts';

export interface ViewHandle {
  update(state: ProtoState, active?: boolean): void;
  getFps(): number;
  dispose(): void;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text) node.textContent = text;
  return node;
}

function makePropSvg(prop: PropDef): { svg: string; w: number; h: number } {
  const c = prop.color ?? COLORS.roofCoral;
  switch (prop.kind) {
    case 'house':
      return {
        w: 84,
        h: 82,
        svg: `<svg viewBox="0 0 84 82" width="84" height="82">
          <ellipse cx="42" cy="76" rx="34" ry="5.5" fill="rgba(59,51,70,0.16)"/>
          <rect x="16" y="39" width="52" height="36" rx="4" fill="${COLORS.creamWall}" stroke="#dfd0b8" stroke-width="2"/>
          <rect x="52" y="13" width="9" height="19" rx="2" fill="#d9a27c"/>
          <polygon points="8,42 42,10 76,42" fill="${c}" stroke="rgba(59,51,70,0.12)" stroke-width="2" stroke-linejoin="round"/>
          <rect x="34" y="51" width="16" height="24" rx="7" fill="${COLORS.wood}" stroke="${COLORS.woodDark}" stroke-width="1.5"/>
          <circle cx="46" cy="64" r="1.8" fill="#ffe38d"/>
          <rect x="21" y="48" width="9" height="9" rx="2" fill="${COLORS.windowBlue}" stroke="#fff" stroke-width="1.6"/>
          <rect x="54" y="48" width="9" height="9" rx="2" fill="${COLORS.windowBlue}" stroke="#fff" stroke-width="1.6"/>
          <circle cx="42" cy="29" r="5" fill="#fff6e7" stroke="rgba(59,51,70,0.12)" stroke-width="1.5"/>
        </svg>`,
      };
    case 'chick':
      return {
        w: 50,
        h: 52,
        svg: `<svg viewBox="0 0 50 52" width="50" height="52">
          <ellipse cx="25" cy="47" rx="16" ry="4" fill="rgba(59,51,70,0.16)"/>
          <path d="M22 12 C21 5, 25 4, 26 10 C28 5, 32 7, 29 13" fill="${COLORS.combRed}"/>
          <ellipse cx="25" cy="34" rx="15" ry="13" fill="${COLORS.chickYellow}"/>
          <ellipse cx="25" cy="37" rx="10" ry="8" fill="${COLORS.chickBelly}"/>
          <circle cx="25" cy="22" r="12" fill="${COLORS.chickYellow}"/>
          <ellipse cx="13" cy="33" rx="5.5" ry="3.5" transform="rotate(-22 13 33)" fill="#f2be2e"/>
          <ellipse cx="37" cy="33" rx="5.5" ry="3.5" transform="rotate(22 37 33)" fill="#f2be2e"/>
          <circle cx="20.5" cy="20.5" r="2.1" fill="${COLORS.ink}"/>
          <circle cx="29.5" cy="20.5" r="2.1" fill="${COLORS.ink}"/>
          <circle cx="21.1" cy="19.8" r="0.7" fill="#fff"/>
          <circle cx="30.1" cy="19.8" r="0.7" fill="#fff"/>
          <circle cx="17" cy="24" r="2.6" fill="${COLORS.cheekPink}" opacity="0.75"/>
          <circle cx="33" cy="24" r="2.6" fill="${COLORS.cheekPink}" opacity="0.75"/>
          <polygon points="22,23 28,23 25,28" fill="${COLORS.beakOrange}"/>
          <path d="M18 45 l-3 3 M20 45 l0 3 M32 45 l3 3 M30 45 l0 3" stroke="${COLORS.beakOrange}" stroke-width="2" stroke-linecap="round"/>
        </svg>`,
      };
    case 'ring':
      return {
        w: 58,
        h: 58,
        svg: `<svg viewBox="0 0 58 58" width="58" height="58">
          <ellipse cx="29" cy="51" rx="22" ry="5" fill="rgba(59,51,70,0.16)"/>
          <ellipse cx="29" cy="46" rx="19" ry="7" fill="${COLORS.wood}" stroke="${COLORS.woodDark}" stroke-width="1.5"/>
          <rect x="26" y="11" width="6" height="35" rx="3" fill="${COLORS.woodDark}"/>
          <ellipse cx="29" cy="40" rx="15" ry="5.5" fill="none" stroke="${COLORS.ringBlue}" stroke-width="5.5"/>
          <ellipse cx="29" cy="31" rx="12" ry="4.8" fill="none" stroke="${COLORS.ringYellow}" stroke-width="5.5"/>
          <ellipse cx="29" cy="22" rx="9" ry="4" fill="none" stroke="${COLORS.ringCoral}" stroke-width="5"/>
          <circle cx="29" cy="11" r="4" fill="#d9a675"/>
        </svg>`,
      };
    case 'box':
      return {
        w: 74,
        h: 68,
        svg: `<svg viewBox="0 0 74 68" width="74" height="68">
          <ellipse cx="37" cy="62" rx="30" ry="5" fill="rgba(59,51,70,0.17)"/>
          <rect x="11" y="21" width="52" height="40" rx="5" fill="${COLORS.boxNavy}" stroke="${COLORS.boxNavyDark}" stroke-width="2"/>
          <rect x="8" y="15" width="58" height="10" rx="4" fill="#7c93c6" stroke="${COLORS.boxNavyDark}" stroke-width="1.8"/>
          <path d="M29 31 A11 11 0 1 0 38 49 A8.5 8.5 0 1 1 29 31 Z" fill="${COLORS.boxMoon}"/>
          <circle cx="48" cy="33" r="2" fill="#fff2b5"/>
          <circle cx="54" cy="40" r="1.4" fill="#fff2b5"/>
          <ellipse cx="44" cy="49" rx="9" ry="5" fill="${COLORS.cloudWhite}"/>
          <circle cx="38" cy="47" r="4.5" fill="${COLORS.cloudWhite}"/>
          <circle cx="47" cy="45" r="5" fill="${COLORS.cloudWhite}"/>
        </svg>`,
      };
    case 'block':
      return {
        w: 48,
        h: 46,
        svg: `<svg viewBox="0 0 48 46" width="48" height="46">
          <ellipse cx="24" cy="41" rx="18" ry="4" fill="rgba(59,51,70,0.15)"/>
          <rect x="10" y="19" width="28" height="22" rx="4" fill="${c}" stroke="rgba(59,51,70,0.14)" stroke-width="1.6"/>
          <polygon points="10,19 24,5 38,19" fill="${COLORS.creamWall}" stroke="rgba(59,51,70,0.12)" stroke-width="1.5" stroke-linejoin="round"/>
          <rect x="15" y="24" width="18" height="12" rx="2.5" fill="rgba(255,255,255,0.38)"/>
        </svg>`,
      };
    case 'tree':
      return {
        w: 62,
        h: 82,
        svg: `<svg viewBox="0 0 62 82" width="62" height="82">
          <ellipse cx="31" cy="75" rx="19" ry="4.5" fill="rgba(59,51,70,0.15)"/>
          <rect x="26" y="45" width="10" height="30" rx="4" fill="${COLORS.woodDark}"/>
          <circle cx="31" cy="36" r="19" fill="${c}"/>
          <circle cx="23" cy="31" r="9" fill="rgba(255,255,255,0.22)"/>
          <circle cx="37" cy="40" r="11" fill="rgba(59,51,70,0.06)"/>
        </svg>`,
      };
    case 'bush':
      return {
        w: 96,
        h: 58,
        svg: `<svg viewBox="0 0 96 58" width="96" height="58">
          <ellipse cx="32" cy="36" rx="24" ry="18" fill="${c}"/>
          <ellipse cx="62" cy="34" rx="26" ry="20" fill="${COLORS.bushFrontLight}"/>
          <ellipse cx="48" cy="44" rx="34" ry="14" fill="${c}"/>
          <circle cx="26" cy="28" r="7" fill="rgba(255,255,255,0.18)"/>
          <circle cx="60" cy="26" r="8" fill="rgba(255,255,255,0.22)"/>
        </svg>`,
      };
  }
}

export function createNodeButton(stage: StageDef, onSelect: (stageId: number) => void): HTMLButtonElement {
  const btn = el('button', 'ss-node');
  btn.type = 'button';
  btn.dataset.stage = String(stage.id);
  btn.dataset.game = stage.game;
  btn.setAttribute('aria-label', `ステージ ${stage.id}`);

  const disc = el('span', 'ss-node-disc');
  const tag = el('span', 'ss-node-tag', 'いま');
  tag.hidden = true;
  const num = el('span', 'ss-node-num', String(stage.id));
  const stars = el('span', 'ss-node-stars');
  for (let s = 1; s <= 3; s++) {
    stars.append(el('span', s <= stage.defaultStars ? 'on' : 'off', '★'));
  }
  disc.append(tag, num, stars);
  btn.append(disc);

  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    onSelect(stage.id);
  });
  return btn;
}

export function syncNodeButton(btn: HTMLButtonElement, stage: StageDef, state: ProtoState): void {
  const isCleared = stage.id < state.reached;
  const isCurrent = stage.id === state.reached;
  const isLocked = stage.id > state.reached;
  btn.classList.toggle('is-cleared', isCleared);
  btn.classList.toggle('is-current', isCurrent);
  btn.classList.toggle('is-locked', isLocked);
  btn.classList.toggle('is-selected', state.selectedStage === stage.id);

  const tag = btn.querySelector<HTMLElement>('.ss-node-tag');
  if (tag) tag.hidden = !isCurrent;

  const starsEl = btn.querySelector<HTMLElement>('.ss-node-stars');
  if (starsEl) {
    starsEl.hidden = !isCleared;
    const starCount = stage.defaultStars || (isCleared ? 2 : 0);
    const items = starsEl.querySelectorAll('span');
    items.forEach((span, idx) => {
      span.className = idx < starCount ? 'on' : 'off';
    });
  }
}

export function createView2D(
  container: HTMLElement,
  onSelect: (stageId: number) => void,
  onScrollChange: (progress: number) => void,
): ViewHandle {
  const root = el('div', 'v2d-root');

  // 背景層（空・太陽・雲）
  const sky = el('div', 'v2d-layer v2d-sky');
  sky.append(el('div', 'v2d-sun'));
  const cloud1 = el('div', 'v2d-cloud');
  cloud1.style.cssText = 'top: 56px; left: 16%; width: 58px; height: 18px;';
  const cloud2 = el('div', 'v2d-cloud');
  cloud2.style.cssText = 'top: 94px; left: 62%; width: 46px; height: 14px; animation-delay: -6s;';
  const cloud3 = el('div', 'v2d-cloud');
  cloud3.style.cssText = 'top: 142px; left: 32%; width: 40px; height: 12px; animation-delay: -11s;';
  sky.append(cloud1, cloud2, cloud3);

  // 奥の丘レイヤー（視差 0.32x）
  const farHill = el('div', 'v2d-layer');
  farHill.innerHTML = `<svg class="v2d-svg" viewBox="0 0 360 620" preserveAspectRatio="xMidYMax slice">
    <path d="M-20 185 Q95 140 190 170 T400 155 L400 660 L-20 660 Z" fill="#b7d89f" opacity="0.88"/>
    <path d="M-20 220 Q120 180 245 212 T400 196 L400 660 L-20 660 Z" fill="#c3dfad" opacity="0.96"/>
  </svg>`;

  // ワールド層（うねうね道＋おもちゃ）
  const world = el('div', 'v2d-world');
  const roadSvg = document.createElementNS(SVG_NS, 'svg');
  roadSvg.setAttribute('class', 'v2d-svg');
  roadSvg.style.position = 'absolute';
  roadSvg.style.inset = '0';
  world.append(roadSvg);

  const roadEdgePath = document.createElementNS(SVG_NS, 'path');
  roadEdgePath.setAttribute('fill', 'none');
  roadEdgePath.setAttribute('stroke', COLORS.roadEdge);
  roadEdgePath.setAttribute('stroke-linecap', 'round');
  roadEdgePath.setAttribute('stroke-linejoin', 'round');

  const roadFillPath = document.createElementNS(SVG_NS, 'path');
  roadFillPath.setAttribute('fill', 'none');
  roadFillPath.setAttribute('stroke', COLORS.road);
  roadFillPath.setAttribute('stroke-linecap', 'round');
  roadFillPath.setAttribute('stroke-linejoin', 'round');

  const roadDashPath = document.createElementNS(SVG_NS, 'path');
  roadDashPath.setAttribute('fill', 'none');
  roadDashPath.setAttribute('stroke', COLORS.roadEdge);
  roadDashPath.setAttribute('stroke-width', '2.5');
  roadDashPath.setAttribute('stroke-dasharray', '7 11');
  roadDashPath.setAttribute('stroke-linecap', 'round');
  roadDashPath.setAttribute('opacity', '0.65');

  roadSvg.append(roadEdgePath, roadFillPath, roadDashPath);

  // おもちゃ（通常層 & 手前ボカシ層）
  const fgBlurLayer = el('div', 'v2d-fg-blur');
  const propNodes: { def: PropDef; node: HTMLElement; w: number; h: number; isFg: boolean }[] = [];
  for (const prop of PROPS) {
    const { svg, w, h } = makePropSvg(prop);
    const node = el('div', `v2d-prop ${prop.kind === 'chick' ? 'is-chick' : ''}`);
    node.innerHTML = svg;
    const isFg = prop.z < 0.5;
    if (isFg) fgBlurLayer.append(node);
    else world.append(node);
    propNodes.push({ def: prop, node, w, h, isFg });
  }

  // 下端グラデーションボカシ帯（道と番号は前面に出す）
  const bandBlur = el('div', 'v2d-band-blur');

  // ステージノード DOM オーバーレイ（最前面）
  const nodesLayer = el('div', 'ss-nodes');
  const nodeBtns = STAGES.map((stage) => {
    const btn = createNodeButton(stage, onSelect);
    nodesLayer.append(btn);
    return { stage, btn };
  });

  root.append(sky, farHill, world, fgBlurLayer, bandBlur, nodesLayer);
  container.append(root);

  let currentState: ProtoState | null = null;
  let isActive = true;
  let rafId = 0;
  let disposed = false;
  let fpsSmooth = 60;
  let framesInWindow = 0;
  let fpsWindowStart = performance.now();

  function layout(): void {
    if (!currentState) return;
    const width = container.clientWidth || 300;
    const height = container.clientHeight || 500;
    const pxPerZ = height / 6.9; // 画面内に見える奥行き幅
    const pxPerX = width / 6.8;
    const baseScrollZ = currentState.progress * 11.2 - 0.35;
    const reduced = currentState.reducedMotion;

    const toScreen = (x: number, z: number, parallax = 1): { sx: number; sy: number; scale: number } => {
      const dz = z - baseScrollZ;
      const sx = width * 0.5 + x * pxPerX;
      // 平面ベース＋軽微なパララックスのみ（地面は曲がらない）
      const sy = height * 0.8 - dz * pxPerZ * parallax;
      const scale = reduced ? 1 : Math.max(0.76, Math.min(1.08, 1.02 - dz * 0.018));
      return { sx, sy, scale };
    };

    // 空・丘のパララックス
    const hillShift = reduced ? 0 : baseScrollZ * 10;
    const skyShift = reduced ? 0 : baseScrollZ * 3.2;
    farHill.style.transform = `translate3d(0, ${hillShift.toFixed(1)}px, 0)`;
    sky.style.transform = `translate3d(0, ${skyShift.toFixed(1)}px, 0)`;

    // うねうね道 SVG
    roadSvg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    const pts: string[] = [];
    const steps = 60;
    for (let i = 0; i <= steps; i++) {
      const z = ROAD_Z_MIN + ((ROAD_Z_MAX - ROAD_Z_MIN) * i) / steps;
      const p = toScreen(pathX(z), z, 1);
      pts.push(`${i === 0 ? 'M' : 'L'}${p.sx.toFixed(1)},${p.sy.toFixed(1)}`);
    }
    const d = pts.join(' ');
    roadEdgePath.setAttribute('d', d);
    roadEdgePath.setAttribute('stroke-width', String(Math.max(38, width * 0.175)));
    roadFillPath.setAttribute('d', d);
    roadFillPath.setAttribute('stroke-width', String(Math.max(31, width * 0.148)));
    roadDashPath.setAttribute('d', d);

    // おもちゃ配置（手前は大きめパララックス）
    for (const item of propNodes) {
      const parallax = item.isFg && !reduced ? 1.32 : 1;
      const p = toScreen(item.def.x, item.def.z, parallax);
      const s = item.def.scale * (width / 320) * p.scale;
      item.node.classList.toggle('is-locked-prop', item.def.unlockAt > currentState.reached);
      item.node.style.transform = `translate3d(${(p.sx - item.w * 0.5).toFixed(1)}px, ${(p.sy - item.h * 0.92).toFixed(1)}px, 0) scale(${s.toFixed(3)})`;
      item.node.style.zIndex = String(Math.max(1, Math.min(8, Math.round(item.isFg ? 8 : 7 - item.def.z * 0.35))));
      item.node.style.opacity = p.sy < -120 || p.sy > height + 160 ? '0' : '1';
    }

    // ステージノード（ボタン本体は 44px 以上を保ち、内側の円盤のみ縮小）
    for (const { stage, btn } of nodeBtns) {
      syncNodeButton(btn, stage, currentState);
      const p = toScreen(stage.x, stage.z, 1);
      const visible = p.sy > -52 && p.sy < height + 52;
      const ns = Math.max(0.78, Math.min(1.04, p.scale * (width < 260 ? 0.86 : 1)));
      btn.style.transform = `translate3d(${p.sx.toFixed(1)}px, ${p.sy.toFixed(1)}px, 0)`;
      btn.style.setProperty('--node-scale', ns.toFixed(3));
      btn.style.opacity = visible ? '1' : '0';
      btn.style.pointerEvents = visible ? 'auto' : 'none';
      btn.style.zIndex = String(Math.round(30 - stage.z));
    }
  }

  // ドラッグ & ホイール操作（ドラッグ直後の誤タップを抑止）
  let dragging = false;
  let lastY = 0;
  let moved = 0;
  let suppressClick = false;
  const onPointerDown = (e: PointerEvent) => {
    dragging = true;
    lastY = e.clientY;
    moved = 0;
    suppressClick = false;
  };
  const onPointerMove = (e: PointerEvent) => {
    if (!dragging || !currentState) return;
    const dy = e.clientY - lastY;
    lastY = e.clientY;
    moved += Math.abs(dy);
    if (moved < 6) return;
    suppressClick = true;
    // 下に引っ張ると奥へ進む（マップを下にスクロールする感覚）
    const next = Math.max(0, Math.min(1, currentState.progress + dy / 340));
    if (Math.abs(next - currentState.progress) > 0.0001) onScrollChange(next);
  };
  const onPointerUp = () => {
    dragging = false;
  };
  const onClickCapture = (e: MouseEvent) => {
    if (suppressClick) {
      e.stopPropagation();
      e.preventDefault();
      suppressClick = false;
    }
  };
  const onWheel = (e: WheelEvent) => {
    if (!currentState) return;
    e.preventDefault();
    const next = Math.max(0, Math.min(1, currentState.progress - e.deltaY / 900));
    onScrollChange(next);
  };

  container.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  container.addEventListener('click', onClickCapture, true);
  container.addEventListener('wheel', onWheel, { passive: false });

  const ro = new ResizeObserver(() => layout());
  ro.observe(container);

  function tick(now: number): void {
    if (disposed || !isActive) {
      rafId = 0;
      return;
    }
    framesInWindow++;
    if (now - fpsWindowStart >= 500) {
      fpsSmooth = Math.round((framesInWindow * 1000) / (now - fpsWindowStart));
      framesInWindow = 0;
      fpsWindowStart = now;
    }
    if (currentState && !currentState.reducedMotion && isActive) {
      rafId = requestAnimationFrame(tick);
    } else {
      rafId = 0;
    }
  }

  return {
    update(state: ProtoState, active = true): void {
      currentState = state;
      isActive = active;
      if (!active) {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
        return;
      }
      layout();
      if (!state.reducedMotion && !rafId) {
        fpsWindowStart = performance.now();
        framesInWindow = 0;
        rafId = requestAnimationFrame(tick);
      } else if (state.reducedMotion && rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    },
    getFps(): number {
      return !isActive || currentState?.reducedMotion ? 0 : fpsSmooth;
    },
    dispose(): void {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
      container.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      container.removeEventListener('click', onClickCapture, true);
      container.removeEventListener('wheel', onWheel);
      root.remove();
    },
  };
}
