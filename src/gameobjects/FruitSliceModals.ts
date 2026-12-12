import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import {
  createCompactStorybookBoardShell,
  createFullBleedDim,
  createStorybookCtaPill,
  getStorybookModalV2Tex,
} from '@/utils/storybookModalBoards';
import {
  attachStorybookPressScale,
  createSoftWarmAuraSprite,
  createStorybookButton,
  createStorybookCloseButton,
  createStorybookNineSlice,
  STORYBOOK_FONT_FAMILY,
} from '@/utils/storybookUiKit';

export interface ModalFrameResult {
  root: PIXI.Container;
  panel: PIXI.Container;
  panelW: number;
  panelH: number;
}

/** 构造统一暖木绘本弹窗基底（兼容果切道具帮助等轻量弹窗，自带 9:16 暗罩出血） */
export function createStorybookModalShell(
  titleText: string,
  panelW: number,
  panelH: number,
  onBackdropOrClose?: () => void,
  showCloseBtn = true,
): ModalFrameResult {
  const W = Game.logicWidth;
  const H = Game.logicHeight;
  const root = new PIXI.Container();
  root.eventMode = 'static';

  const dim = createFullBleedDim(0.6, 0x1e1108, onBackdropOrClose);
  root.addChild(dim);

  const panel = new PIXI.Container();
  panel.position.set(Math.round(W / 2), Math.round(H * 0.48));
  panel.eventMode = 'static';
  panel.on('pointertap', (e: PIXI.FederatedPointerEvent) => e.stopPropagation());
  root.addChild(panel);

  const compactTex = getStorybookModalV2Tex('compactBoard');
  if (compactTex) {
    const sp = new PIXI.Sprite(compactTex);
    sp.anchor.set(0.5);
    const scale = Math.max(panelW / 516, panelH / 468);
    sp.width = 660 * scale;
    sp.height = 674 * scale;
    panel.addChild(sp);

    const title = new PIXI.Text(titleText, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 32,
      fill: 0xffe454,
      fontWeight: '900',
      stroke: 0x5c2b10,
      strokeThickness: 6.5,
      lineJoin: 'round',
    });
    title.anchor.set(0.5);
    title.position.set(0, -264 * scale);
    title.resolution = 2;
    if (title.width > 230 * scale) title.scale.set((230 * scale) / title.width);
    panel.addChild(title);

    if (showCloseBtn && onBackdropOrClose) {
      const closeBtn = createStorybookCloseButton(54, onBackdropOrClose);
      closeBtn.position.set(270 * scale, -226 * scale);
      panel.addChild(closeBtn);
    }
    return { root, panel, panelW, panelH };
  }

  const frame = createStorybookNineSlice(
    'panelWoodFrame',
    panelW,
    panelH,
    { left: 68, top: 68, right: 68, bottom: 68 },
    { fill: 0xfff5dc, stroke: 0x5c3014, radius: 30, strokeWidth: 7 },
  );
  panel.addChild(frame);

  const plaqueW = Math.min(panelW - 76, 336);
  const plaqueH = 62;
  const plaque = createStorybookNineSlice(
    'titlePlaque',
    plaqueW,
    plaqueH,
    { left: 56, top: 18, right: 56, bottom: 18 },
    { fill: 0xd97926, stroke: 0x4d250d, radius: 28, strokeWidth: 4.5 },
  );
  plaque.position.set(0, -panelH / 2 + 6);
  panel.addChild(plaque);

  const title = new PIXI.Text(titleText, {
    fontFamily: STORYBOOK_FONT_FAMILY,
    fontSize: 28,
    fill: 0xfffef4,
    fontWeight: '900',
    stroke: 0x5c270c,
    strokeThickness: 5.5,
    lineJoin: 'round',
  });
  title.anchor.set(0.5);
  title.position.set(0, -panelH / 2 + 4);
  title.resolution = 2;
  if (title.width > plaqueW - 44) title.scale.set((plaqueW - 44) / title.width);
  panel.addChild(title);

  if (showCloseBtn && onBackdropOrClose) {
    const closeBtn = createStorybookCloseButton(52, onBackdropOrClose);
    closeBtn.position.set(panelW / 2 - 14, -panelH / 2 + 12);
    panel.addChild(closeBtn);
  }
  return { root, panel, panelW, panelH };
}

/** 构造手绘小视频图标（清晰标识激励广告按钮，风格与暖木按钮统一） */
export function createStorybookVideoIcon(scale = 0.85): PIXI.Container {
  const icon = new PIXI.Container();
  const g = new PIXI.Graphics();
  g.beginFill(0xfffef6, 0.96);
  g.lineStyle(2.6, 0x5a280d, 1);
  g.drawRoundedRect(-15, -10, 22, 20, 5);
  g.endFill();
  g.beginFill(0xffd75e, 1);
  g.lineStyle(2.4, 0x5a280d, 1);
  g.moveTo(9, -6);
  g.lineTo(18, -10);
  g.lineTo(18, 10);
  g.lineTo(9, 6);
  g.closePath();
  g.endFill();
  g.lineStyle(0);
  g.beginFill(0x5a280d, 0.92);
  g.moveTo(-7, -5);
  g.lineTo(2, 0);
  g.lineTo(-7, 5);
  g.closePath();
  g.endFill();
  icon.addChild(g);
  icon.scale.set(scale);
  return icon;
}

/** 带可选视频角标的统一 3D 釉面行动钮 */
export function createActionBtn(
  label: string,
  w: number,
  h: number,
  variant: 'orange' | 'green',
  onTap: () => void,
  options?: { showAdIcon?: boolean; fontSize?: number; disabled?: boolean },
): PIXI.Container {
  const showAdIcon = options?.showAdIcon ?? false;
  const fontSize = options?.fontSize ?? 24;
  if (getStorybookModalV2Tex(variant === 'green' ? 'ctaGreen' : 'ctaOrange')) {
    const pill = createStorybookCtaPill(label, w, h, variant, onTap, {
      fontSize,
      leftIcon: showAdIcon ? createStorybookVideoIcon(0.84) : undefined,
    });
    if (options?.disabled) pill.alpha = 0.65;
    return pill;
  }

  if (!showAdIcon) {
    const btn = createStorybookButton(label, w, h, variant, fontSize);
    if (options?.disabled) btn.alpha = 0.65;
    btn.on('pointertap', (e: PIXI.FederatedPointerEvent) => {
      e.stopPropagation();
      onTap();
    });
    return btn;
  }

  const btn = new PIXI.Container();
  btn.eventMode = 'static';
  btn.cursor = 'pointer';
  btn.hitArea = new PIXI.Rectangle(-w / 2, -h / 2, w, h);

  const isOrange = variant === 'orange';
  const bg = createStorybookNineSlice(
    isOrange ? 'btnOrange' : 'btnGreen',
    w,
    h,
    { left: 46, top: 20, right: 46, bottom: 20 },
    { fill: isOrange ? 0xff9b24 : 0x5ec23c, stroke: 0x522d18, radius: h / 2, strokeWidth: 4.5 },
  );
  btn.addChild(bg);

  const icon = createStorybookVideoIcon(0.84);
  const txt = new PIXI.Text(label, {
    fontFamily: STORYBOOK_FONT_FAMILY,
    fontSize,
    fill: 0xfffef8,
    fontWeight: '900',
    stroke: isOrange ? 0x6b2f0e : 0x205916,
    strokeThickness: 5,
    lineJoin: 'round',
  });
  txt.anchor.set(0, 0.5);
  txt.resolution = 2;
  const maxTextW = w - 74;
  if (txt.width > maxTextW) txt.scale.set(maxTextW / txt.width);
  const totalW = 30 + 10 + txt.width;
  icon.position.set(-totalW / 2 + 15, -1);
  txt.position.set(-totalW / 2 + 40, -2);
  btn.addChild(icon, txt);
  if (options?.disabled) btn.alpha = 0.65;
  attachStorybookPressScale(btn, 1);
  btn.on('pointertap', (e: PIXI.FederatedPointerEvent) => {
    e.stopPropagation();
    onTap();
  });
  return btn;
}

/** 轻量无重框暖奶横带（替代旧版厚重棕边框） */
export function createParchmentCard(w: number, h: number): PIXI.DisplayObject {
  const stripTex = getStorybookModalV2Tex('questStrip');
  if (stripTex) {
    const sp = new PIXI.Sprite(stripTex);
    sp.anchor.set(0.5);
    sp.width = w;
    sp.height = h;
    return sp;
  }
  return createStorybookNineSlice(
    'cardParchment',
    w,
    h,
    { left: 26, top: 26, right: 26, bottom: 26 },
    { fill: 0xfef4d8, stroke: 0xc9a474, radius: 18, strokeWidth: 2 },
  );
}

export interface StartChoiceModalOpts {
  bestScore: number;
  checkpoint: number;
  stageLabel: string;
  onStartFresh: () => void;
  onStartCheckpoint: () => void;
  onBackHome: () => void;
}

/**
 * 果切无尽 · 选择起点（一体化绘本看板 v2）：
 * - 零程序嵌套框，中央直出「手绘金奖杯 + 超大最高分 + 阶段徽标」视觉焦点；
 * - 主次按钮清晰分层：大号芒果橙视频主钮「从 XXXX 分起跑」 + 柔和暖奶次级胶囊「从 0 分开局」。
 */
export function buildStartChoiceModal(opts: StartChoiceModalOpts): PIXI.Container {
  const { root, stage } = createCompactStorybookBoardShell('选择起点', opts.onBackHome, true, true);

  // 1. 中央焦点成绩展台（无框暖光晕 + 手绘金奖杯 + 大号最高分，一眼抓取成就感！）
  const aura = createSoftWarmAuraSprite(256, 0xffd75e, 0.54);
  aura.position.set(-84, -76);
  stage.addChild(aura);

  const trophyTex = getStorybookModalV2Tex('trophy');
  if (trophyTex) {
    const trophy = new PIXI.Sprite(trophyTex);
    trophy.anchor.set(0.5);
    const s = 126 / Math.max(trophyTex.width, trophyTex.height);
    trophy.scale.set(s);
    trophy.position.set(-92, -78);
    stage.addChild(trophy);
  }

  const bestTag = new PIXI.Text(`最高纪录 · ${opts.stageLabel}`, {
    fontFamily: STORYBOOK_FONT_FAMILY,
    fontSize: 21,
    fill: 0x8f5526,
    fontWeight: '900',
  });
  bestTag.anchor.set(0, 0.5);
  bestTag.resolution = 2;
  bestTag.position.set(-14, -112);
  stage.addChild(bestTag);

  const bestVal = new PIXI.Text(`${opts.bestScore}`, {
    fontFamily: STORYBOOK_FONT_FAMILY,
    fontSize: 62,
    fill: 0xe86114,
    fontWeight: '900',
    stroke: 0xfff8e4,
    strokeThickness: 7.5,
    lineJoin: 'round',
  });
  bestVal.anchor.set(0, 0.5);
  bestVal.resolution = 2;
  bestVal.position.set(-16, -54);
  stage.addChild(bestVal);

  // 2. 清晰主次双行动钮（主焦点：大号橙金高光起跑钮；次操作：安静柔和暖奶胶囊）
  const btnCp = createStorybookCtaPill(
    `从 ${opts.checkpoint} 分起跑`,
    376,
    86,
    'orange',
    opts.onStartCheckpoint,
    { fontSize: 27, leftIcon: createStorybookVideoIcon(0.92) },
  );
  btnCp.position.set(0, 74);
  stage.addChild(btnCp);

  const btnFresh = createStorybookCtaPill(
    '从 0 分开局',
    308,
    66,
    'cream',
    opts.onStartFresh,
    { fontSize: 23 },
  );
  btnFresh.position.set(0, 174);
  stage.addChild(btnFresh);

  return root;
}

export interface ReviveModalOpts {
  score: number;
  coinProgressHint: string;
  onRevive: () => void;
  onAbandon: () => void;
}

export function buildReviveModal(opts: ReviveModalOpts): PIXI.Container {
  const { root, stage } = createCompactStorybookBoardShell('续命冲分', undefined, false, false);

  const aura = createSoftWarmAuraSprite(220, 0xffd75e, 0.48);
  aura.position.set(0, -104);
  stage.addChild(aura);

  const cap = new PIXI.Text('本局得分', {
    fontFamily: STORYBOOK_FONT_FAMILY,
    fontSize: 21,
    fill: 0x8f5526,
    fontWeight: '900',
  });
  cap.anchor.set(0.5);
  cap.position.set(0, -142);
  cap.resolution = 2;

  const scoreLbl = new PIXI.Text(`${opts.score}`, {
    fontFamily: STORYBOOK_FONT_FAMILY,
    fontSize: 60,
    fill: 0xe65a14,
    fontWeight: '900',
    stroke: 0xfff8e2,
    strokeThickness: 7,
    lineJoin: 'round',
  });
  scoreLbl.anchor.set(0.5);
  scoreLbl.position.set(0, -86);
  scoreLbl.resolution = 2;

  const hint = new PIXI.Text(opts.coinProgressHint || '清空切果槽，继续冲刺高分!', {
    fontFamily: STORYBOOK_FONT_FAMILY,
    fontSize: 20,
    fill: 0x70411c,
    fontWeight: '800',
    align: 'center',
    wordWrap: true,
    wordWrapWidth: 420,
  });
  hint.anchor.set(0.5);
  hint.position.set(0, -16);
  hint.resolution = 2;
  stage.addChild(cap, scoreLbl, hint);

  const reviveBtn = createStorybookCtaPill('免费复活清槽', 368, 84, 'green', opts.onRevive, {
    fontSize: 27,
    leftIcon: createStorybookVideoIcon(0.92),
  });
  reviveBtn.position.set(0, 82);
  stage.addChild(reviveBtn);

  const abandonBtn = createStorybookCtaPill('直接结算', 260, 60, 'cream', opts.onAbandon, {
    fontSize: 22,
  });
  abandonBtn.position.set(0, 180);
  stage.addChild(abandonBtn);

  return root;
}

export interface SettlementModalOpts {
  isNewBest: boolean;
  score: number;
  bestScore: number;
  maxCombo: number;
  matchCount: number;
  onRetry: () => void;
  onHome: () => void;
  onLeaderboard: () => void;
  onShare?: () => void;
}

export function buildSettlementModal(opts: SettlementModalOpts): PIXI.Container {
  const title = opts.isNewBest ? '刷新纪录!' : '切果战绩';
  const { root, stage } = createCompactStorybookBoardShell(title, undefined, false, false);

  const aura = createSoftWarmAuraSprite(240, 0xffd75e, opts.isNewBest ? 0.65 : 0.42);
  aura.position.set(0, -104);
  stage.addChild(aura);

  const scoreVal = new PIXI.Text(`${opts.score}`, {
    fontFamily: STORYBOOK_FONT_FAMILY,
    fontSize: 64,
    fill: opts.isNewBest ? 0xff7612 : 0xd94f14,
    fontWeight: '900',
    stroke: 0xfff8e2,
    strokeThickness: 7.5,
    lineJoin: 'round',
  });
  scoreVal.anchor.set(0.5);
  scoreVal.position.set(0, -112);
  scoreVal.resolution = 2;
  stage.addChild(scoreVal);

  // 一行紧凑数据条（无厚重套娃框）
  const statStrip = createParchmentCard(446, 56);
  statStrip.position.set(0, -34);
  stage.addChild(statStrip);

  const subStats = new PIXI.Text(
    `最高 ${Math.max(opts.bestScore, opts.score)}   ·   连切 ×${Math.max(1, opts.maxCombo)}   ·   切消 ${opts.matchCount}`,
    {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 20,
      fill: 0x6b3d1e,
      fontWeight: '900',
    },
  );
  subStats.anchor.set(0.5);
  subStats.position.set(0, -34);
  subStats.resolution = 2;
  stage.addChild(subStats);

  if (opts.isNewBest && opts.onShare) {
    const shareBtn = createStorybookCtaPill('炫耀新纪录', 340, 70, 'orange', opts.onShare, { fontSize: 24 });
    shareBtn.position.set(0, 44);
    stage.addChild(shareBtn);
  }

  const rowY = opts.isNewBest ? 128 : 72;
  const retryBtn = createStorybookCtaPill('再来一局', 220, 74, 'green', opts.onRetry, { fontSize: 25 });
  retryBtn.position.set(112, rowY);
  stage.addChild(retryBtn);

  const homeBtn = createStorybookCtaPill('回首页', 194, 70, 'cream', opts.onHome, { fontSize: 23 });
  homeBtn.position.set(-112, rowY);
  stage.addChild(homeBtn);

  const rankBtn = createStorybookCtaPill('查看排行榜', 250, 56, 'cream', opts.onLeaderboard, { fontSize: 20 });
  rankBtn.position.set(0, rowY + 78);
  stage.addChild(rankBtn);

  return root;
}
