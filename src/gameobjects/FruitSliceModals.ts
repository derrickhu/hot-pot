import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import {
  createCompactStorybookBoardShell,
  createFullBleedDim,
  createStorybookCtaPill,
  createStorybookVideoIcon,
  getStorybookModalV2Tex,
} from '@/utils/storybookModalBoards';
import {
  createCelebrationResultShell,
  createSomberFailReviveShell,
} from '@/utils/storybookResultKits';
import { createCoinIcon } from '@/gameobjects/CoinBar';

export { createStorybookVideoIcon };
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
  return createSomberFailReviveShell({
    titleText: '切果槽满啦',
    heroMetric: {
      label: '本局当前得分',
      value: `${opts.score}`,
      subHint: opts.coinProgressHint || '清槽 + 5秒双倍狂热冲刺高分！',
    },
    rescueCard: {
      headerText: '✦ 复活立刻获双倍救场增益 ✦',
      perks: [
        { iconKind: 'clear', title: '清空切果槽', sub: '瞬间腾空全槽位' },
        { iconKind: 'slice', title: '5秒双倍狂热', sub: '切消得分全×2暴涨' },
      ],
    },
    reviveBtn: {
      label: '复活 · 5秒双倍冲分',
      badgeText: '双倍狂热',
      onTap: opts.onRevive,
    },
    secondaryButtons: [{ label: '放弃复活 · 直接结算', onTap: opts.onAbandon }],
  });
}

export interface SettlementDoubleCoinsOffer {
  readonly baseCoins: number;
  readonly extraCoins: number;
  readonly bonusStarTokens: number;
  readonly onWatchDouble: () => Promise<boolean>;
}

export interface SettlementModalOpts {
  isNewBest: boolean;
  score: number;
  bestScore: number;
  maxCombo: number;
  matchCount: number;
  coinsEarned?: number;
  doubleCoinsOffer?: SettlementDoubleCoinsOffer | null;
  onRetry: () => void;
  onHome: () => void;
  onLeaderboard: () => void;
  onShare?: () => void;
}

export function buildSettlementModal(opts: SettlementModalOpts): PIXI.Container {
  const isNewBest = opts.isNewBest;
  const doubleOffer = opts.doubleCoinsOffer ?? null;
  const { root, contentLayer, panelW, panelH, isCompact } = createCelebrationResultShell({
    titleText: isNewBest ? '刷新纪录!' : '切果战绩',
    ribbonText: isNewBest ? '✦ 刷新历史新纪录 ✦' : undefined,
    tallBoard: isNewBest || Boolean(doubleOffer),
    showStars: isNewBest,
    celebrateBurst: isNewBest,
    showMascot: true,
  });

  const innerW = Math.round(panelW * 0.78);
  const heroY = isNewBest ? Math.round(-panelH * 0.145) : Math.round(-panelH * 0.17);

  const aura = createSoftWarmAuraSprite(isNewBest ? 250 : 210, 0xffd75e, isNewBest ? 0.65 : 0.44);
  aura.position.set(0, heroY);
  contentLayer.addChild(aura);

  if (isNewBest) {
    const trophyTex = getStorybookModalV2Tex('trophy');
    if (trophyTex) {
      const trophy = new PIXI.Sprite(trophyTex);
      trophy.anchor.set(0.5);
      trophy.scale.set((isCompact ? 90 : 104) / Math.max(trophyTex.width, trophyTex.height));
      trophy.position.set(-Math.round(innerW * 0.29), heroY - 2);
      contentLayer.addChild(trophy);
    }
  }

  const scoreVal = new PIXI.Text(`${opts.score}`, {
    fontFamily: STORYBOOK_FONT_FAMILY,
    fontSize: isCompact ? 54 : 62,
    fill: isNewBest ? 0xff7010 : 0xd94f14,
    fontWeight: '900',
    stroke: 0xfff8e2,
    strokeThickness: 7.5,
    lineJoin: 'round',
  });
  scoreVal.anchor.set(isNewBest ? 0 : 0.5, 0.5);
  scoreVal.position.set(isNewBest ? -Math.round(innerW * 0.11) : 0, heroY - (isNewBest ? 8 : 10));
  scoreVal.resolution = 2;
  contentLayer.addChild(scoreVal);

  const gapToBest = Math.max(0, opts.bestScore - opts.score);
  const subPromptText = isNewBest
    ? '超神切果！全场最佳新高度'
    : gapToBest > 0
      ? `距最高纪录仅差 ${gapToBest} 分，再冲一把！`
      : '已追平历史最高纪录！';
  const subPrompt = new PIXI.Text(subPromptText, {
    fontFamily: STORYBOOK_FONT_FAMILY,
    fontSize: isCompact ? 16 : 18,
    fill: isNewBest ? 0xc24c0c : 0x855028,
    fontWeight: '900',
  });
  subPrompt.anchor.set(isNewBest ? 0 : 0.5, 0.5);
  subPrompt.position.set(isNewBest ? -Math.round(innerW * 0.11) : 0, heroY + 34);
  subPrompt.resolution = 2;
  if (isNewBest && subPrompt.width > innerW * 0.58) {
    subPrompt.scale.set((innerW * 0.58) / subPrompt.width);
  }
  contentLayer.addChild(subPrompt);

  // 一行紧凑绘本战绩条（无厚重套娃框）
  const stripY = isNewBest ? Math.round(-panelH * 0.005) : Math.round(-panelH * 0.015);
  const stripW = Math.min(innerW, 430);
  const stripH = isCompact ? 48 : 54;
  const statStrip = createParchmentCard(stripW, stripH);
  statStrip.position.set(0, stripY);
  contentLayer.addChild(statStrip);

  const subStats = new PIXI.Text(
    `最高 ${Math.max(opts.bestScore, opts.score)}   ·   连切 ×${Math.max(1, opts.maxCombo)}   ·   切消 ${opts.matchCount}`,
    {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: isCompact ? 17 : 19,
      fill: 0x6b3d1e,
      fontWeight: '900',
    },
  );
  subStats.anchor.set(0.5);
  subStats.position.set(0, stripY);
  subStats.resolution = 2;
  if (subStats.width > stripW - 28) subStats.scale.set((stripW - 28) / subStats.width);
  contentLayer.addChild(subStats);

  // 若本局有金币入账，展示紧凑金光小徽标
  let coinLabelRef: PIXI.Text | null = null;
  if ((opts.coinsEarned ?? 0) > 0) {
    const coinY = stripY + (isCompact ? 42 : 46);
    const coinRow = new PIXI.Container();
    coinRow.position.set(0, coinY);
    const ic = createCoinIcon(14);
    const ct = new PIXI.Text(`本局入账 +${opts.coinsEarned} 金币`, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 17,
      fill: 0xc95a0e,
      fontWeight: '900',
    });
    ct.anchor.set(0, 0.5);
    ct.resolution = 2;
    const totalW = 36 + ct.width;
    ic.position.set(-totalW / 2 + 14, 0);
    ct.position.set(-totalW / 2 + 36, 0);
    coinRow.addChild(ic, ct);
    contentLayer.addChild(coinRow);
    coinLabelRef = ct;
  }

  if (doubleOffer) {
    const doubleY = Math.round(panelH * 0.138);
    const totalDoubled = doubleOffer.baseCoins + doubleOffer.extraCoins;
    let claimed = false;
    let busy = false;
    const doubleBtn = createStorybookCtaPill(
      doubleOffer.bonusStarTokens > 0
        ? `双倍领赏 +${totalDoubled}币 +${doubleOffer.bonusStarTokens}果徽`
        : `双倍领赏 +${totalDoubled}金币`,
      Math.min(innerW - 14, 386),
      isCompact ? 58 : 64,
      'orange',
      () => {
        if (claimed || busy) return;
        busy = true;
        void doubleOffer
          .onWatchDouble()
          .then((ok) => {
            busy = false;
            if (ok && !contentLayer.destroyed) {
              claimed = true;
              if (!doubleBtn.destroyed) doubleBtn.visible = false;
              if (coinLabelRef && !coinLabelRef.destroyed) {
                coinLabelRef.text = `本局双倍入账 +${totalDoubled} 金币`;
              }
              const doneTxt = new PIXI.Text(
                doubleOffer.bonusStarTokens > 0
                  ? `✦ 已领双倍赏金（+${totalDoubled}币 · +${doubleOffer.bonusStarTokens}果徽）✦`
                  : `✦ 已领双倍赏金（+${totalDoubled}金币）✦`,
                {
                  fontFamily: STORYBOOK_FONT_FAMILY,
                  fontSize: 16.5,
                  fill: 0x3b8c2a,
                  fontWeight: '900',
                },
              );
              doneTxt.anchor.set(0.5);
              doneTxt.resolution = 2;
              if (doneTxt.width > innerW - 12) doneTxt.scale.set((innerW - 12) / doneTxt.width);
              doneTxt.position.set(0, doubleY);
              contentLayer.addChild(doneTxt);
            }
          })
          .catch(() => {
            busy = false;
          });
      },
      { fontSize: isCompact ? 20 : 21.5, leftIcon: createStorybookVideoIcon(0.84) },
    );
    doubleBtn.position.set(0, doubleY);
    contentLayer.addChild(doubleBtn);

    const midY = Math.round(panelH * 0.246);
    if (isNewBest && opts.onShare) {
      const gapMid = 12;
      const midW = Math.floor((Math.min(innerW - 14, 376) - gapMid) / 2);
      const midH = isCompact ? 50 : 54;
      const shareBtn = createStorybookCtaPill('炫耀纪录', midW, midH, 'cream', opts.onShare, { fontSize: 19 });
      shareBtn.position.set(-Math.round(midW / 2 + gapMid / 2), midY);
      const retryBtn = createStorybookCtaPill('再来一局 ▸', midW, midH, 'green', opts.onRetry, { fontSize: 20 });
      retryBtn.position.set(Math.round(midW / 2 + gapMid / 2), midY);
      contentLayer.addChild(shareBtn, retryBtn);
    } else {
      const retryBtn = createStorybookCtaPill(
        '再来一局 ▸',
        Math.min(innerW - 22, 344),
        isCompact ? 54 : 58,
        'green',
        opts.onRetry,
        { fontSize: isCompact ? 22 : 24 },
      );
      retryBtn.position.set(0, midY);
      contentLayer.addChild(retryBtn);
    }

    const secY = Math.round(panelH * 0.340);
    const gap = 14;
    const secW = Math.floor((Math.min(innerW - 18, 362) - gap) / 2);
    const secH = isCompact ? 46 : 50;
    const rankBtn = createStorybookCtaPill('排行榜', secW, secH, 'cream', opts.onLeaderboard, { fontSize: 20 });
    rankBtn.position.set(-Math.round(secW / 2 + gap / 2), secY);
    const homeBtn = createStorybookCtaPill('返回首页', secW, secH, 'cream', opts.onHome, { fontSize: 20 });
    homeBtn.position.set(Math.round(secW / 2 + gap / 2), secY);
    contentLayer.addChild(rankBtn, homeBtn);
    return root;
  }

  // 主行动钮：大号翡翠绿「再来一局 ▸」（清晰主视觉焦点）
  const primaryY = isNewBest ? Math.round(panelH * 0.165) : Math.round(panelH * 0.155);
  const retryBtn = createStorybookCtaPill(
    '再来一局 ▸',
    Math.min(innerW - 14, 356),
    isCompact ? 66 : 74,
    'green',
    opts.onRetry,
    { fontSize: isCompact ? 25 : 28 },
  );
  retryBtn.position.set(0, primaryY);
  contentLayer.addChild(retryBtn);

  // 破纪录专属芒果橙炫耀钮
  if (isNewBest && opts.onShare) {
    const shareBtn = createStorybookCtaPill(
      '炫耀新纪录',
      Math.min(innerW - 44, 316),
      isCompact ? 54 : 60,
      'orange',
      opts.onShare,
      { fontSize: 22 },
    );
    shareBtn.position.set(0, Math.round(panelH * 0.275));
    contentLayer.addChild(shareBtn);
  }

  // 底部并排次级胶囊：排行榜 | 返回首页
  const secY = isNewBest ? Math.round(panelH * 0.372) : Math.round(panelH * 0.305);
  const gap = 14;
  const secW = Math.floor((Math.min(innerW - 14, 370) - gap) / 2);
  const secH = isCompact ? 50 : 56;
  const rankBtn = createStorybookCtaPill('排行榜', secW, secH, 'cream', opts.onLeaderboard, { fontSize: 20 });
  rankBtn.position.set(-Math.round(secW / 2 + gap / 2), secY);
  const homeBtn = createStorybookCtaPill('返回首页', secW, secH, 'cream', opts.onHome, { fontSize: 20 });
  homeBtn.position.set(Math.round(secW / 2 + gap / 2), secY);
  contentLayer.addChild(rankBtn, homeBtn);

  return root;
}
