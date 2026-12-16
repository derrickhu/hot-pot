import * as PIXI from 'pixi.js';
import { AudioManager } from '@/core/AudioManager';
import { Game } from '@/core/Game';
import { BOWL_IMAGES_ROOT } from '@/config/bowlAssets';
import {
  DEFAULT_SHOPKEEPER_ID,
  getBearHatCosmeticDef,
  getShopkeeperMascotDef,
} from '@/config/cosmetics';
import { getEquippedBearHatId, getEquippedShopkeeperId } from '@/game/CosmeticCollectionState';
import { formatDailyAdMilestoneMicroHint } from '@/game/DailyAdMilestoneState';
import { createStorybookVideoIcon } from '@/gameobjects/FruitSliceModals';
import { loadGachaAssetsSubpackage } from '@/utils/loadBowlSubpackage';
import {
  createFullBleedDim,
  createStorybookRibbonBadge,
  getStorybookModalV2Tex,
  preloadStorybookModalBoardsV2,
  STORYBOOK_MODAL_V2_ASSETS,
} from '@/utils/storybookModalBoards';
import { attachStorybookPressScale, createSoftWarmAuraSprite, STORYBOOK_FONT_FAMILY } from '@/utils/storybookUiKit';
import { TextureCache } from '@/utils/TextureCache';

export const BOWL_FAIL_REVIVE_PANEL_TEXTURE_KEY = 'bowl_fail_revive_panel';
export const BOWL_FAIL_REVIVE_PANEL_ASSET = STORYBOOK_MODAL_V2_ASSETS.failBoard;

export interface BowlReviveOverlayOptions {
  onRevive: () => void;
  onRetry: () => void;
  onHome: () => void;
  totalOrders: number;
  ordersRemaining: number;
}

function backOutEase(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const x = Math.max(0, Math.min(1, t));
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

/**
 * 旗舰版「暗灰阴雨失败 × 高对比跳脱金绿看广告复活」弹层：
 * - 整体面板与蒙层走冷灰阴雨色调（bowl_fail_revive_panel.png），搭配微垂流汗的当前萌宠店长，清晰营造「差一点就过」的惋惜失败感；
 * - 面板内唯一高饱和亮点集中于「暖金逆风救场权益卡（+1 订单盘 · 清空暂存碟）」与呼吸脉冲扫光的翡翠绿「🎬 免费复活继续」主钮，强烈聚焦视线并提升激励视频点击意愿；
 * - 「重玩本关」「返回首页」退居底部低对比冷灰次要胶囊，绝不与复活主钮抢戏。
 */
export class BowlReviveOverlay extends PIXI.Container {
  private readonly screenW: number;
  private readonly screenH: number;

  private readonly maskGfx: PIXI.Graphics;
  private readonly stageRoot = new PIXI.Container();
  private readonly mascotLayer = new PIXI.Container();
  private readonly boardSprite = new PIXI.Sprite(PIXI.Texture.EMPTY);
  private readonly boardFallback = new PIXI.Graphics();
  private readonly contentLayer = new PIXI.Container();

  private reviveHeroWrap: PIXI.Container | null = null;
  private reviveSheen: PIXI.Graphics | null = null;
  private reviveTagBadge: PIXI.Container | null = null;
  private sweatDrop: PIXI.Graphics | null = null;
  private sweatBaseY = 0;
  private mascotBaseY = 0;

  private boardTex: PIXI.Texture | null = null;
  private onRevive: () => void = () => {};
  private onRetry: () => void = () => {};
  private onHome: () => void = () => {};
  private totalOrders = 1;
  private ordersRemaining = 1;
  private activeOptions: BowlReviveOverlayOptions | null = null;

  private elapsed = 0;
  private tickerAttached = false;

  constructor(w: number, h: number) {
    super();
    this.screenW = w;
    this.screenH = h;
    this.visible = false;
    this.eventMode = 'static';

    // 偏冷暗蓝灰遮罩，营造瞬间沉下来的「挑战失败」氛围
    this.maskGfx = createFullBleedDim(0.72, 0x111622, () => {});
    this.addChild(this.maskGfx);

    this.stageRoot.eventMode = 'static';
    this.stageRoot.on('pointertap', (e) => e.stopPropagation());
    this.boardSprite.anchor.set(0.5);
    this.boardSprite.eventMode = 'none';
    this.stageRoot.addChild(this.mascotLayer, this.boardFallback, this.boardSprite, this.contentLayer);
    this.addChild(this.stageRoot);

    void preloadStorybookModalBoardsV2();
  }

  setPanelTexture(texture: PIXI.Texture | null | undefined): void {
    if (!texture || texture === PIXI.Texture.EMPTY || texture.width <= 2) {
      return;
    }
    this.boardTex = texture;
    if (this.visible && this.activeOptions) {
      this.rebuildVisuals(true);
    }
  }

  show(options: BowlReviveOverlayOptions): void {
    this.activeOptions = options;
    this.onRevive = options.onRevive;
    this.onRetry = options.onRetry;
    this.onHome = options.onHome;
    this.totalOrders = Math.max(1, options.totalOrders);
    this.ordersRemaining = Math.max(0, Math.min(this.totalOrders, options.ordersRemaining));

    this.elapsed = 0;
    this.visible = true;
    this.rebuildVisuals(false);
    this.attachTicker();
    void this.ensureAssetsReady(options);
  }

  hide(): void {
    this.visible = false;
    this.activeOptions = null;
    this.detachTicker();
  }

  fastForwardEntrance(sec = 0.65): void {
    const steps = Math.max(1, Math.round(sec / (1 / 60)));
    for (let i = 0; i < steps; i += 1) {
      this.stepAnimation(1 / 60);
    }
  }

  private async ensureAssetsReady(options: BowlReviveOverlayOptions): Promise<void> {
    const shopkeeperId = getEquippedShopkeeperId();
    const mascotDef = getShopkeeperMascotDef(shopkeeperId);
    const defaultDef = getShopkeeperMascotDef(DEFAULT_SHOPKEEPER_ID);
    const hatId = getEquippedBearHatId();
    const hatDef = getBearHatCosmeticDef(hatId);

    const needModal = !getStorybookModalV2Tex('ctaGreen');
    const needBoard = !this.boardTex && !TextureCache.get(BOWL_FAIL_REVIVE_PANEL_TEXTURE_KEY);
    const needMascot = !TextureCache.get(mascotDef.textureKey);
    const hatKey = hatDef?.textureKey ?? (hatDef ? `home_bear_hat_${hatDef.targetKey}` : '');
    const needHat = Boolean(hatDef?.imagePath && hatKey && !TextureCache.get(hatKey));

    if (!needModal && !needBoard && !needMascot && !needHat) return;

    await Promise.all([
      preloadStorybookModalBoardsV2(),
      loadGachaAssetsSubpackage(),
    ]).catch(() => {});

    const jobs: Array<Promise<unknown>> = [];
    if (needBoard) jobs.push(TextureCache.load(BOWL_FAIL_REVIVE_PANEL_TEXTURE_KEY, BOWL_FAIL_REVIVE_PANEL_ASSET));
    if (needMascot) {
      jobs.push(TextureCache.load(mascotDef.textureKey, mascotDef.imagePath));
      if (mascotDef.id !== defaultDef.id) {
        jobs.push(TextureCache.load(defaultDef.textureKey, defaultDef.imagePath));
      }
    }
    if (needHat && hatDef?.imagePath && hatKey) {
      jobs.push(TextureCache.load(hatKey, hatDef.imagePath));
    }
    await Promise.all(jobs).catch(() => {});

    if (this.visible && this.activeOptions === options && !this.destroyed) {
      this.rebuildVisuals(true);
    }
  }

  private rebuildVisuals(skipResetAnim: boolean): void {
    this.clearChildren(this.mascotLayer);
    this.clearChildren(this.contentLayer);
    this.reviveHeroWrap = null;
    this.reviveSheen = null;
    this.reviveTagBadge = null;
    this.sweatDrop = null;

    const W = this.screenW;
    const H = this.screenH;
    const isCompact = H < 1420;

    // 1. 严格 1:1 等比展示阴雨冷灰木板（646×900），零拉伸变形！
    const tex =
      this.boardTex ??
      getStorybookModalV2Tex('failBoard') ??
      TextureCache.get(BOWL_FAIL_REVIVE_PANEL_TEXTURE_KEY);
    const natW = tex && tex.width > 4 ? tex.width : 646;
    const natH = tex && tex.height > 4 ? tex.height : 900;
    const maxH = isCompact ? Math.round(H * 0.64) : Math.round(H * 0.56);
    const maxW = Math.round(W * 0.84);
    const sc = Math.min(maxW / natW, maxH / natH);
    const panelW = Math.round(natW * sc);
    const panelH = Math.round(natH * sc);

    this.stageRoot.position.set(Math.round(W / 2), Math.round(H * (isCompact ? 0.54 : 0.525)));
    if (!skipResetAnim) {
      this.stageRoot.scale.set(0.84);
      this.stageRoot.alpha = 0;
    } else {
      this.stageRoot.scale.set(1);
      this.stageRoot.alpha = 1;
    }

    this.boardFallback.clear();
    if (tex && tex !== PIXI.Texture.EMPTY && tex.width > 4) {
      this.boardSprite.texture = tex;
      this.boardSprite.width = panelW;
      this.boardSprite.height = panelH;
      this.boardSprite.visible = true;
      this.boardFallback.visible = false;
    } else {
      this.boardSprite.visible = false;
      this.boardFallback.visible = true;
      this.boardFallback.beginFill(0xe1e6ee, 0.98);
      this.boardFallback.lineStyle(8, 0x566072, 1);
      this.boardFallback.drawRoundedRect(-panelW / 2, -panelH / 2, panelW, panelH, 28);
      this.boardFallback.endFill();
    }

    // 2. 顶部低落微歪头 + 滴冷汗的当前营业萌宠店长（冷灰调微暗，自带情绪共情）
    this.mascotBaseY = Math.round(-panelH * 0.44);
    this.mountDroopyMascot(this.mascotBaseY, isCompact);

    // 3. 顶部冷灰木匾标题「挑战失败」
    const title = new PIXI.Text('挑战失败', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: isCompact ? 30 : 34,
      fill: 0xf0f4fa,
      fontWeight: '900',
      stroke: 0x313847,
      strokeThickness: 6,
      lineJoin: 'round',
      letterSpacing: 3,
      dropShadow: true,
      dropShadowColor: 0x1e2430,
      dropShadowAlpha: 0.45,
      dropShadowDistance: 2,
    });
    title.anchor.set(0.5);
    title.resolution = 2;
    title.position.set(0, Math.round(-panelH * 0.402));
    this.contentLayer.addChild(title);

    // 4. 进度惋惜条（激发损失厌恶心理：完成过半直接亮出「只差 X 盘就过关！」）
    const completed = Math.max(0, this.totalOrders - this.ordersRemaining);
    const ratio = Math.max(0, Math.min(1, completed / Math.max(1, this.totalOrders)));
    const isCloseToWin = this.ordersRemaining > 0 && (ratio >= 0.45 || this.ordersRemaining <= 3);
    const innerW = Math.round(panelW * 0.78);

    const progY = Math.round(-panelH * 0.215);
    const progWrap = new PIXI.Container();
    progWrap.position.set(0, progY);

    const progLabelStr = isCloseToWin
      ? `太可惜啦！只差 ${this.ordersRemaining} 盘订单就过关`
      : `暂存碟已满 · 已完成 ${completed}/${this.totalOrders} 盘订单`;
    const progTxt = new PIXI.Text(progLabelStr, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: isCompact ? 17 : 19,
      fill: isCloseToWin ? 0xb84814 : 0x4b5568,
      fontWeight: '900',
    });
    progTxt.anchor.set(0.5);
    progTxt.resolution = 2;
    progTxt.position.set(0, -14);
    if (progTxt.width > innerW - 12) {
      progTxt.scale.set((innerW - 12) / progTxt.width);
    }

    const barW = Math.min(innerW - 28, 360);
    const barH = 14;
    const bar = new PIXI.Graphics();
    bar.beginFill(0xc5cddb, 1);
    bar.lineStyle(2, 0x8e99ad, 0.9);
    bar.drawRoundedRect(-barW / 2, 6, barW, barH, barH / 2);
    bar.endFill();
    if (ratio > 0.02) {
      const fillW = Math.max(14, Math.round(barW * ratio));
      bar.lineStyle(0);
      bar.beginFill(isCloseToWin ? 0xf2932e : 0x6f7f99, 1);
      bar.drawRoundedRect(-barW / 2 + 1, 7, fillW - 2, barH - 2, (barH - 2) / 2);
      bar.endFill();
    }
    progWrap.addChild(progTxt, bar);
    this.contentLayer.addChild(progWrap);

    // 5. 高对比跳脱区：暖金阳光「逆风救场」权益区（复用真实手绘羊皮条 questStrip + 裸排双大图标，零程序套娃框！）
    const perkW = Math.min(innerW - 2, 412);
    const perkH = isCompact ? 130 : 142;
    const perkY = Math.round(-panelH * 0.042);
    const perkWrap = new PIXI.Container();
    perkWrap.position.set(0, perkY);

    const warmAura = createSoftWarmAuraSprite(Math.round(perkW * 1.06), 0xffd252, 0.42);
    perkWrap.addChild(warmAura);

    const perkHead = new PIXI.Text('✦ 复活立刻获双倍救场增益 ✦', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: isCompact ? 16.5 : 18,
      fill: 0xb84a08,
      fontWeight: '900',
    });
    perkHead.anchor.set(0.5);
    perkHead.resolution = 2;
    perkHead.position.set(0, -perkH / 2 + 12);
    perkWrap.addChild(perkHead);

    const stripH = perkH - 36;
    const stripY = 14;
    const stripTex = getStorybookModalV2Tex('questStrip');
    if (stripTex) {
      const sp = new PIXI.Sprite(stripTex);
      sp.anchor.set(0.5);
      sp.width = perkW;
      sp.height = stripH;
      sp.position.set(0, stripY);
      perkWrap.addChild(sp);
    }

    // 左右双视觉权益块（无内框裸排在手绘羊皮条上 + 中央细淡竖线分隔）
    const halfColW = Math.round((perkW - 36) / 2);
    const leftPerk = this.buildRescuePerkTile(halfColW, stripH, 'plate', '+1 订单盘', '多一路快速出餐');
    leftPerk.position.set(-Math.round(halfColW / 2 + 8), stripY);
    const rightPerk = this.buildRescuePerkTile(halfColW, stripH, 'clear', '清空暂存碟', '盘面瞬间腾空');
    rightPerk.position.set(Math.round(halfColW / 2 + 8), stripY);
    const vSep = new PIXI.Graphics();
    vSep.lineStyle(1.6, 0xd8a862, 0.55);
    vSep.moveTo(0, stripY - stripH * 0.26);
    vSep.lineTo(0, stripY + stripH * 0.26);
    perkWrap.addChild(leftPerk, vSep, rightPerk);
    this.contentLayer.addChild(perkWrap);

    // 6. 全屏焦点主角：超大呼吸脉冲 + 流光扫过的翡翠绿「🎬 免费看广告复活」按钮！
    const revW = Math.min(innerW - 6, 408);
    const revH = isCompact ? 74 : 82;
    const revY = Math.round(panelH * 0.165);

    const revWrap = new PIXI.Container();
    revWrap.position.set(0, revY);
    revWrap.eventMode = 'static';
    revWrap.cursor = 'pointer';
    revWrap.hitArea = new PIXI.Rectangle(-revW / 2 - 4, -revH / 2 - 4, revW + 8, revH + 8);
    attachStorybookPressScale(revWrap, 1);
    revWrap.on('pointertap', () => {
      AudioManager.playButtonSound();
      this.onRevive();
    });

    const revGlow = createSoftWarmAuraSprite(Math.round(revW * 0.94), 0x5be86b, 0.36);
    revWrap.addChild(revGlow);

    const ctaGreenTex = getStorybookModalV2Tex('ctaGreen');
    if (ctaGreenTex) {
      const sp = new PIXI.Sprite(ctaGreenTex);
      sp.anchor.set(0.5);
      sp.width = revW;
      sp.height = revH;
      revWrap.addChild(sp);
    } else {
      const fb = new PIXI.Graphics();
      fb.beginFill(0x28a428, 1);
      fb.lineStyle(4, 0x165e16, 1);
      fb.drawRoundedRect(-revW / 2, -revH / 2, revW, revH, revH / 2);
      fb.endFill();
      revWrap.addChild(fb);
    }

    // 周期扫光高光带（吸引视线聚焦到复活按钮！）
    const sheenMask = new PIXI.Graphics();
    sheenMask.beginFill(0xffffff, 1);
    sheenMask.drawRoundedRect(-revW / 2 + 6, -revH / 2 + 5, revW - 12, revH - 12, revH / 2);
    sheenMask.endFill();
    const sheen = new PIXI.Graphics();
    sheen.beginFill(0xffffff, 0.36);
    sheen.drawPolygon([-22, -revH, 16, -revH, -16, revH, -54, revH]);
    sheen.endFill();
    sheen.beginFill(0xffffff, 0.18);
    sheen.drawPolygon([24, -revH, 38, -revH, 6, revH, -8, revH]);
    sheen.endFill();
    sheen.mask = sheenMask;
    sheen.x = -revW;
    revWrap.addChild(sheenMask, sheen);
    this.reviveSheen = sheen;

    const vidIcon = createStorybookVideoIcon(isCompact ? 0.96 : 1.06);
    const revTxt = new PIXI.Text('免费复活 · 立刻翻盘', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: isCompact ? 26 : 29,
      fill: 0xfffef6,
      fontWeight: '900',
      stroke: 0x134e10,
      strokeThickness: 6,
      lineJoin: 'round',
      dropShadow: true,
      dropShadowColor: 0x0c340a,
      dropShadowAlpha: 0.4,
      dropShadowDistance: 2,
    });
    revTxt.anchor.set(0, 0.5);
    revTxt.resolution = 2;
    const rowW = 42 + revTxt.width;
    vidIcon.position.set(-rowW / 2 + 17, -2);
    revTxt.position.set(-rowW / 2 + 44, -2);
    revWrap.addChild(vidIcon, revTxt);

    // 右上角跳脱弹跳角标「超值救场」
    const tagBadge = createStorybookRibbonBadge('超值救场', 112, 28, 13.5);
    tagBadge.position.set(revW / 2 - 58, -revH / 2 - 2);
    revWrap.addChild(tagBadge);
    this.reviveTagBadge = tagBadge;
    this.reviveHeroWrap = revWrap;
    this.contentLayer.addChild(revWrap);

    // 6.5 观影豪礼极简无框联动徽标（仅在有下一档宝箱时呈现，绝不写长句推销）
    const milestoneHint = formatDailyAdMilestoneMicroHint();
    if (milestoneHint) {
      const mTxt = new PIXI.Text(`✦ ${milestoneHint}`, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: isCompact ? 14 : 15,
        fill: 0x8c5018,
        fontWeight: '900',
      });
      mTxt.anchor.set(0.5);
      mTxt.resolution = 2;
      if (mTxt.width > innerW - 16) mTxt.scale.set((innerW - 16) / mTxt.width);
      mTxt.position.set(0, Math.round(panelH * 0.244));
      this.contentLayer.addChild(mTxt);
    }

    // 7. 底部弱对比冷灰次要按钮并排（「重玩本关」|「返回首页」——绝不喧宾夺主）
    const secY = Math.round(panelH * 0.318);
    const secBtnW = Math.min(Math.round((innerW - 22) / 2), 184);
    const secBtnH = isCompact ? 48 : 52;
    const retryBtn = this.buildMutedSlateButton('重玩本关', secBtnW, secBtnH, () => {
      AudioManager.playButtonSound();
      this.onRetry();
    });
    retryBtn.position.set(-Math.round(secBtnW / 2 + 9), secY);

    const homeBtn = this.buildMutedSlateButton('返回首页', secBtnW, secBtnH, () => {
      AudioManager.playButtonSound();
      this.onHome();
    });
    homeBtn.position.set(Math.round(secBtnW / 2 + 9), secY);

    this.contentLayer.addChild(retryBtn, homeBtn);
  }

  private mountDroopyMascot(baseY: number, isCompact: boolean): void {
    const shopkeeperId = getEquippedShopkeeperId();
    const mascotDef = getShopkeeperMascotDef(shopkeeperId);
    const defaultDef = getShopkeeperMascotDef(DEFAULT_SHOPKEEPER_ID);
    const mascotTex = TextureCache.get(mascotDef.textureKey) ?? TextureCache.get(defaultDef.textureKey);
    if (!mascotTex || mascotTex === PIXI.Texture.EMPTY || mascotTex.height <= 4) {
      return;
    }

    const wrap = new PIXI.Container();
    const displayH = Math.round((isCompact ? 116 : 132) * mascotDef.displayHeightMul);
    const sc = displayH / mascotTex.height;
    const sp = new PIXI.Sprite(mascotTex);
    sp.anchor.set(0.5, 1);
    sp.scale.set(sc);
    // 略偏冷灰暗调，强化阴雨失落情绪
    sp.tint = 0xd6deea;
    wrap.addChild(sp);

    const w = Math.round(mascotTex.width * sc);
    const hatId = getEquippedBearHatId();
    const hatDef = getBearHatCosmeticDef(hatId);
    const hatKey = hatDef?.textureKey ?? (hatDef ? `home_bear_hat_${hatDef.targetKey}` : '');
    const hatTex = hatKey ? TextureCache.get(hatKey) : undefined;
    if (hatId && hatTex && hatTex !== PIXI.Texture.EMPTY && hatTex.width > 4) {
      const hatSp = new PIXI.Sprite(hatTex);
      hatSp.anchor.set(0.5, 0.72);
      hatSp.tint = 0xd6deea;
      const baseWidthRatio =
        hatId === 'bear_straw_hat'
          ? 0.74
          : hatId === 'bear_chef_hat'
            ? 0.56
            : hatId === 'bear_beret'
              ? 0.58
              : 0.52;
      hatSp.scale.set((w * baseWidthRatio * mascotDef.hatWidthMul) / hatTex.width);
      const yRatio = mascotDef.hatYRatioByHat[hatId] ?? -0.875;
      hatSp.position.set(
        Math.round(w * mascotDef.hatXRatio + (hatId === 'bear_beret' ? -w * 0.025 : 0)),
        Math.round(displayH * yRatio),
      );
      hatSp.rotation = mascotDef.hatRotOffset + (hatId === 'bear_beret' ? -0.09 : 0);
      wrap.addChild(hatSp);
    }

    // 侧脸一滴可爱动画蓝冷汗（情绪拉满又很萌！）
    const drop = new PIXI.Graphics();
    drop.beginFill(0x7cc8ff, 0.96);
    drop.lineStyle(2.2, 0x325e8a, 1);
    drop.moveTo(0, -11);
    drop.bezierCurveTo(8, -2, 8, 9, 0, 10);
    drop.bezierCurveTo(-8, 9, -8, -2, 0, -11);
    drop.endFill();
    drop.lineStyle(0);
    drop.beginFill(0xffffff, 0.85);
    drop.drawCircle(-2.5, 2, 2.2);
    drop.endFill();
    this.sweatBaseY = -Math.round(displayH * 0.78);
    drop.position.set(-Math.round(w * 0.34), this.sweatBaseY);
    drop.rotation = -0.1;
    wrap.addChild(drop);
    this.sweatDrop = drop;

    wrap.position.set(0, baseY);
    wrap.rotation = -0.05;
    this.mascotLayer.addChild(wrap);
  }

  private buildRescuePerkTile(
    w: number,
    _h: number,
    iconKind: 'plate' | 'clear',
    title: string,
    sub: string,
  ): PIXI.Container {
    const c = new PIXI.Container();
    const ic = new PIXI.Graphics();
    ic.position.set(-w / 2 + 24, 0);
    if (iconKind === 'plate') {
      // 精致白瓷订单盘 + 金色「+1」亮点
      ic.beginFill(0xffe092, 0.45);
      ic.drawCircle(0, 0, 21);
      ic.endFill();
      ic.beginFill(0xfffef8, 1);
      ic.lineStyle(2.5, 0xc27b2b, 1);
      ic.drawCircle(0, 1, 15);
      ic.endFill();
      ic.lineStyle(1.6, 0xe8b86a, 0.85);
      ic.drawCircle(0, 1, 10);
      // 绿圆小加号
      ic.lineStyle(0);
      ic.beginFill(0x2fb344, 1);
      ic.drawCircle(11, -10, 8.5);
      ic.endFill();
      ic.beginFill(0xffffff, 1);
      ic.drawRect(7, -11.3, 8, 2.6);
      ic.drawRect(9.7, -14, 2.6, 8);
      ic.endFill();
    } else {
      // 清爽星芒扫除徽标
      ic.beginFill(0xc6f6d5, 0.65);
      ic.drawCircle(0, 0, 21);
      ic.endFill();
      ic.beginFill(0xffd23f, 1);
      ic.lineStyle(2.2, 0xb86614, 1);
      const pts: number[] = [];
      for (let i = 0; i < 8; i += 1) {
        const r = i % 2 === 0 ? 15 : 6;
        const a = (i * Math.PI) / 4 - Math.PI / 2;
        pts.push(Math.cos(a) * r, Math.sin(a) * r);
      }
      ic.drawPolygon(pts);
      ic.endFill();
      ic.lineStyle(0);
      ic.beginFill(0x38c958, 1);
      ic.drawCircle(12, -10, 4.5);
      ic.drawCircle(-11, 10, 3.2);
      ic.endFill();
    }
    c.addChild(ic);

    const t = new PIXI.Text(title, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 19,
      fill: 0xd94f0e,
      fontWeight: '900',
    });
    t.anchor.set(0, 0.5);
    t.resolution = 2;
    t.position.set(-w / 2 + 54, -10);
    if (t.width > w - 62) t.scale.set((w - 62) / t.width);

    const s = new PIXI.Text(sub, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 13.5,
      fill: 0x7c5a3c,
      fontWeight: '800',
    });
    s.anchor.set(0, 0.5);
    s.resolution = 2;
    s.position.set(-w / 2 + 54, 13);
    if (s.width > w - 62) s.scale.set((w - 62) / s.width);

    c.addChild(t, s);
    return c;
  }

  private buildMutedSlateButton(label: string, w: number, h: number, onTap: () => void): PIXI.Container {
    const btn = new PIXI.Container();
    const stoneTex = getStorybookModalV2Tex('ctaStone');
    if (stoneTex) {
      const sp = new PIXI.Sprite(stoneTex);
      sp.anchor.set(0.5);
      sp.width = w;
      sp.height = h;
      sp.tint = 0xdce4f2;
      sp.alpha = 0.92;
      btn.addChild(sp);
    } else {
      const g = new PIXI.Graphics();
      g.beginFill(0xd4dce8, 0.92);
      g.drawRoundedRect(-w / 2, -h / 2, w, h, 14);
      g.endFill();
      btn.addChild(g);
    }

    const txt = new PIXI.Text(label, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 20,
      fill: 0x3f4a5e,
      fontWeight: '900',
    });
    txt.anchor.set(0.5);
    txt.resolution = 2;
    txt.position.set(0, -1);
    btn.addChild(txt);

    btn.eventMode = 'static';
    btn.cursor = 'pointer';
    btn.hitArea = new PIXI.Rectangle(-w / 2, -h / 2, w, h);
    attachStorybookPressScale(btn, 1);
    btn.on('pointertap', onTap);
    return btn;
  }

  private readonly onTick = (): void => {
    if (!this.visible) return;
    const dt = Math.min(0.05, Game.ticker.deltaMS / 1000);
    this.stepAnimation(dt);
  };

  private stepAnimation(dt: number): void {
    this.elapsed += dt;

    // 1. 面板柔和落定入场
    const p = Math.min(1, this.elapsed / 0.28);
    if (p < 1) {
      const eased = backOutEase(p);
      this.stageRoot.scale.set(0.84 + 0.16 * eased);
      this.stageRoot.alpha = Math.min(1, p * 2.2);
    } else {
      this.stageRoot.scale.set(1);
      this.stageRoot.alpha = 1;
    }

    // 2. 垂头店长轻叹气 + 冷汗周期滑落
    if (this.mascotLayer.children.length > 0) {
      const m = this.mascotLayer.children[0]!;
      m.y = this.mascotBaseY + Math.sin(this.elapsed * 2.2) * 2.2;
      m.rotation = -0.05 + Math.sin(this.elapsed * 1.4) * 0.025;
    }
    if (this.sweatDrop) {
      const cyc = (this.elapsed * 0.85) % 1;
      this.sweatDrop.y = this.sweatBaseY + cyc * 14;
      this.sweatDrop.alpha = cyc < 0.72 ? 0.95 : Math.max(0, (1 - cyc) / 0.28);
    }

    // 3. 复活主钮高频呼吸脉冲 + 周期斜光扫过（唯一跳脱视觉焦点！）
    if (this.reviveHeroWrap) {
      const pulse = 1 + Math.sin(this.elapsed * 4.2) * 0.028;
      this.reviveHeroWrap.scale.set(pulse);
    }
    if (this.reviveSheen) {
      const cycle = this.elapsed % 2.4;
      if (cycle < 0.65) {
        const k = cycle / 0.65;
        this.reviveSheen.x = -260 + k * 520;
        this.reviveSheen.visible = true;
      } else {
        this.reviveSheen.visible = false;
      }
    }
    if (this.reviveTagBadge) {
      this.reviveTagBadge.rotation = Math.sin(this.elapsed * 5.2) * 0.06;
    }
  }

  private attachTicker(): void {
    if (this.tickerAttached) return;
    this.tickerAttached = true;
    Game.ticker.add(this.onTick);
  }

  private detachTicker(): void {
    if (!this.tickerAttached) return;
    this.tickerAttached = false;
    Game.ticker.remove(this.onTick);
  }

  private clearChildren(container: PIXI.Container): void {
    const list = container.removeChildren();
    for (const child of list) {
      if (!child.destroyed) {
        child.destroy({ children: true });
      }
    }
  }

  override destroy(options?: boolean | PIXI.IDestroyOptions): void {
    this.detachTicker();
    super.destroy(options);
  }
}
