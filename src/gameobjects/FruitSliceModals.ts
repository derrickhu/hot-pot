import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import {
  attachStorybookPressScale,
  createStorybookButton,
  createStorybookCloseButton,
  createStorybookNineSlice,
  getStorybookTexture,
  STORYBOOK_FONT_FAMILY,
} from '@/utils/storybookUiKit';

export interface ModalFrameResult {
  root: PIXI.Container;
  panel: PIXI.Container;
  panelW: number;
  panelH: number;
}

/** 构造统一暖木绘本 9-Slice 弹窗基底（深暖遮罩 + 暖木框 + 顶部丝带铭牌 + 可选陶瓷关闭钮） */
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
  root.hitArea = new PIXI.Rectangle(0, 0, W, H);

  const dim = new PIXI.Graphics();
  dim.beginFill(0x1b1109, 0.62);
  dim.drawRect(0, 0, W, H);
  dim.endFill();
  dim.eventMode = 'static';
  if (onBackdropOrClose) {
    dim.cursor = 'pointer';
    dim.on('pointertap', onBackdropOrClose);
  }
  root.addChild(dim);

  const panel = new PIXI.Container();
  panel.position.set(Math.round(W / 2), Math.round(H * 0.48));
  panel.eventMode = 'static';
  panel.on('pointertap', (e: PIXI.FederatedPointerEvent) => e.stopPropagation());
  root.addChild(panel);

  // 落地阴影
  const shadow = new PIXI.Graphics();
  shadow.beginFill(0x160b04, 0.34);
  shadow.drawRoundedRect(-panelW / 2 + 4, -panelH / 2 + 10, panelW, panelH, 32);
  shadow.endFill();
  panel.addChild(shadow);

  // 9-Slice 暖木主框
  const frame = createStorybookNineSlice(
    'panelWoodFrame',
    panelW,
    panelH,
    { left: 68, top: 68, right: 68, bottom: 68 },
    { fill: 0xfff5dc, stroke: 0x5c3014, radius: 30, strokeWidth: 7 },
  );
  panel.addChild(frame);

  // 顶部标题铭牌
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
  if (title.width > plaqueW - 44) {
    title.scale.set((plaqueW - 44) / title.width);
  }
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
  const fontSize = options?.fontSize ?? 23;
  if (!showAdIcon) {
    const btn = createStorybookButton(label, w, h, variant, fontSize);
    if (options?.disabled) {
      btn.alpha = 0.65;
    }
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
    {
      fill: isOrange ? 0xff9b24 : 0x5ec23c,
      stroke: 0x522d18,
      radius: h / 2,
      strokeWidth: 4.5,
    },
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
  if (txt.width > maxTextW) {
    txt.scale.set(maxTextW / txt.width);
  }
  const totalW = 30 + 10 + txt.width;
  icon.position.set(-totalW / 2 + 15, -1);
  txt.position.set(-totalW / 2 + 40, -2);
  btn.addChild(icon, txt);
  if (options?.disabled) {
    btn.alpha = 0.65;
  }
  attachStorybookPressScale(btn, 1);
  btn.on('pointertap', (e: PIXI.FederatedPointerEvent) => {
    e.stopPropagation();
    onTap();
  });
  return btn;
}

/** 构造羊皮纸内嵌信息卡（用于结算成绩/档位提示） */
export function createParchmentCard(w: number, h: number): PIXI.DisplayObject {
  return createStorybookNineSlice(
    'cardParchment',
    w,
    h,
    { left: 26, top: 26, right: 26, bottom: 26 },
    { fill: 0xfef4d8, stroke: 0xb98548, radius: 18, strokeWidth: 3 },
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

export function buildStartChoiceModal(opts: StartChoiceModalOpts): PIXI.Container {
  const { root, panel } = createStorybookModalShell('果切无尽 · 选择起点', 520, 488, opts.onBackHome, true);

  const card = createParchmentCard(430, 146);
  card.position.set(0, -104);
  panel.addChild(card);

  const bestRow = new PIXI.Text(`历史最高 ${opts.bestScore} 分 · ${opts.stageLabel}`, {
    fontFamily: STORYBOOK_FONT_FAMILY,
    fontSize: 22,
    fill: 0x6b3b1a,
    fontWeight: '900',
  });
  bestRow.anchor.set(0.5);
  bestRow.position.set(0, -134);
  bestRow.resolution = 2;
  panel.addChild(bestRow);

  const cpText = new PIXI.Text(`可直接从 ${opts.checkpoint} 分起跑冲榜！`, {
    fontFamily: STORYBOOK_FONT_FAMILY,
    fontSize: 26,
    fill: 0xd9561c,
    fontWeight: '900',
    stroke: 0xfff8e4,
    strokeThickness: 4,
    lineJoin: 'round',
  });
  cpText.anchor.set(0.5);
  cpText.position.set(0, -78);
  cpText.resolution = 2;
  panel.addChild(cpText);

  const btnFresh = createActionBtn('从 0 分开局', 360, 62, 'green', opts.onStartFresh, { fontSize: 24 });
  btnFresh.position.set(0, 26);
  panel.addChild(btnFresh);

  const btnCp = createActionBtn(`从 ${opts.checkpoint} 分继续`, 360, 62, 'orange', opts.onStartCheckpoint, {
    showAdIcon: true,
    fontSize: 24,
  });
  btnCp.position.set(0, 102);
  panel.addChild(btnCp);

  const backTxt = new PIXI.Text('返回首页', {
    fontFamily: STORYBOOK_FONT_FAMILY,
    fontSize: 21,
    fill: 0x8c5630,
    fontWeight: '800',
  });
  backTxt.anchor.set(0.5);
  backTxt.resolution = 2;
  const backHit = new PIXI.Container();
  backHit.position.set(0, 178);
  backHit.eventMode = 'static';
  backHit.cursor = 'pointer';
  backHit.hitArea = new PIXI.Rectangle(-90, -24, 180, 48);
  backHit.addChild(backTxt);
  attachStorybookPressScale(backHit, 1);
  backHit.on('pointertap', (e: PIXI.FederatedPointerEvent) => {
    e.stopPropagation();
    opts.onBackHome();
  });
  panel.addChild(backHit);

  return root;
}

export interface ReviveModalOpts {
  score: number;
  coinProgressHint: string;
  onRevive: () => void;
  onAbandon: () => void;
}

export function buildReviveModal(opts: ReviveModalOpts): PIXI.Container {
  const { root, panel } = createStorybookModalShell('切果筒已满 · 续命冲分', 512, 430, undefined, false);

  const card = createParchmentCard(426, 148);
  card.position.set(0, -76);
  panel.addChild(card);

  const scoreLbl = new PIXI.Text(`本局得分  ${opts.score}`, {
    fontFamily: STORYBOOK_FONT_FAMILY,
    fontSize: 34,
    fill: 0xd94f14,
    fontWeight: '900',
    stroke: 0xfff8e2,
    strokeThickness: 5,
    lineJoin: 'round',
  });
  scoreLbl.anchor.set(0.5);
  scoreLbl.position.set(0, -106);
  scoreLbl.resolution = 2;
  panel.addChild(scoreLbl);

  const hint = new PIXI.Text(opts.coinProgressHint, {
    fontFamily: STORYBOOK_FONT_FAMILY,
    fontSize: 21,
    fill: 0x70411c,
    fontWeight: '800',
    align: 'center',
    wordWrap: true,
    wordWrapWidth: 380,
  });
  hint.anchor.set(0.5);
  hint.position.set(0, -48);
  hint.resolution = 2;
  panel.addChild(hint);

  const desc = new PIXI.Text('看视频清空切果筒 & 警戒果，马上接着切！', {
    fontFamily: STORYBOOK_FONT_FAMILY,
    fontSize: 19,
    fill: 0x5c361a,
    fontWeight: '800',
  });
  desc.anchor.set(0.5);
  desc.position.set(0, 22);
  desc.resolution = 2;
  panel.addChild(desc);

  const reviveBtn = createActionBtn('免费复活清槽', 356, 66, 'green', opts.onRevive, {
    showAdIcon: true,
    fontSize: 25,
  });
  reviveBtn.position.set(0, 86);
  panel.addChild(reviveBtn);

  const abandonBtn = new PIXI.Container();
  abandonBtn.position.set(0, 158);
  abandonBtn.eventMode = 'static';
  abandonBtn.cursor = 'pointer';
  abandonBtn.hitArea = new PIXI.Rectangle(-110, -24, 220, 48);
  const abandonTxt = new PIXI.Text('暂不复活，直接结算', {
    fontFamily: STORYBOOK_FONT_FAMILY,
    fontSize: 20,
    fill: 0x8f5b34,
    fontWeight: '800',
  });
  abandonTxt.anchor.set(0.5);
  abandonTxt.resolution = 2;
  abandonBtn.addChild(abandonTxt);
  attachStorybookPressScale(abandonBtn, 1);
  abandonBtn.on('pointertap', (e: PIXI.FederatedPointerEvent) => {
    e.stopPropagation();
    opts.onAbandon();
  });
  panel.addChild(abandonBtn);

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
  const title = opts.isNewBest ? '新纪录诞生!' : '本局切果战绩';
  const panelH = opts.isNewBest ? 506 : 474;
  const { root, panel } = createStorybookModalShell(title, 520, panelH, undefined, false);

  const card = createParchmentCard(434, 184);
  card.position.set(0, -panelH / 2 + 162);
  panel.addChild(card);

  const scoreCaption = new PIXI.Text(opts.isNewBest ? '★ 刷新历史最佳 ★' : '本局切果得分', {
    fontFamily: STORYBOOK_FONT_FAMILY,
    fontSize: 18,
    fill: opts.isNewBest ? 0xd96b14 : 0x8a562d,
    fontWeight: '900',
  });
  scoreCaption.anchor.set(0.5);
  scoreCaption.position.set(0, -panelH / 2 + 100);
  scoreCaption.resolution = 2;
  panel.addChild(scoreCaption);

  const scoreVal = new PIXI.Text(`${opts.score}`, {
    fontFamily: STORYBOOK_FONT_FAMILY,
    fontSize: 56,
    fill: opts.isNewBest ? 0xff7b14 : 0xd94f14,
    fontWeight: '900',
    stroke: 0xfff8e2,
    strokeThickness: 7,
    lineJoin: 'round',
  });
  scoreVal.anchor.set(0.5);
  scoreVal.position.set(0, -panelH / 2 + 152);
  scoreVal.resolution = 2;
  panel.addChild(scoreVal);

  const subStats = new PIXI.Text(
    `历史最高 ${Math.max(opts.bestScore, opts.score)}   ·   连切 x${Math.max(1, opts.maxCombo)}   ·   切开 ${opts.matchCount} 对`,
    {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 19,
      fill: 0x6b3d1e,
      fontWeight: '900',
    },
  );
  subStats.anchor.set(0.5);
  subStats.position.set(0, -panelH / 2 + 214);
  subStats.resolution = 2;
  panel.addChild(subStats);

  if (opts.isNewBest && opts.onShare) {
    const shareBtn = createActionBtn('炫耀新纪录', 364, 58, 'orange', opts.onShare, { fontSize: 23 });
    shareBtn.position.set(0, 44);
    panel.addChild(shareBtn);
  }

  const rowY = opts.isNewBest ? 118 : 64;
  const retryBtn = createActionBtn('再来一局', 206, 62, 'green', opts.onRetry, { fontSize: 23 });
  retryBtn.position.set(110, rowY);
  panel.addChild(retryBtn);

  const homeBtn = createActionBtn('回首页', 184, 62, 'orange', opts.onHome, { fontSize: 23 });
  homeBtn.position.set(-108, rowY);
  panel.addChild(homeBtn);

  // 排行榜改用柔和浅羊皮纸暖木次级胶囊，让绿色「再来一局」与橙色「炫耀」主次清晰
  const rankBtn = new PIXI.Container();
  rankBtn.position.set(0, rowY + 70);
  rankBtn.eventMode = 'static';
  rankBtn.cursor = 'pointer';
  rankBtn.hitArea = new PIXI.Rectangle(-116, -24, 232, 48);
  const rankBg = new PIXI.Graphics();
  rankBg.beginFill(0xfaecd0, 1);
  rankBg.lineStyle(3, 0x8f5626, 1);
  rankBg.drawRoundedRect(-114, -22, 228, 44, 22);
  rankBg.endFill();
  const rankTxt = new PIXI.Text('查看果切排行榜', {
    fontFamily: STORYBOOK_FONT_FAMILY,
    fontSize: 19,
    fill: 0x703b14,
    fontWeight: '900',
  });
  rankTxt.anchor.set(0.5);
  rankTxt.resolution = 2;
  rankBtn.addChild(rankBg, rankTxt);
  attachStorybookPressScale(rankBtn, 1);
  rankBtn.on('pointertap', (e: PIXI.FederatedPointerEvent) => {
    e.stopPropagation();
    opts.onLeaderboard();
  });
  if (!getStorybookTexture('btnOrange')) {
    rankBtn.alpha = 0.94;
  }
  panel.addChild(rankBtn);

  return root;
}
