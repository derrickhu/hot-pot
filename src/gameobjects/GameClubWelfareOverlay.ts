import * as PIXI from 'pixi.js';
import { getShopkeeperMascotDef } from '@/config/cosmetics';
import { AudioManager } from '@/core/AudioManager';
import { Game } from '@/core/Game';
import { getBowlLevelIndex } from '@/game/BowlProgress';
import { getEquippedShopkeeperId } from '@/game/CosmeticCollectionState';
import { getFruitSliceBestScore } from '@/game/FruitSliceProgress';
import {
  canClaimGameClubTask,
  claimGameClubTaskReward,
  getGameClubTaskProgress,
  getTodayGameClubTopic,
  getVisibleGameClubTaskDefs,
  isGameClubTaskClaimed,
  type GameClubTaskDef,
  type GameClubTopicPrompt,
} from '@/game/GameClubRewardState';
import { COIN_ICON_TEXTURE_KEY, COIN_ICON_TEXTURE_PATH, createCoinIcon } from '@/gameobjects/CoinBar';
import {
  fetchGameClubMetrics,
  isGameClubButtonSupported,
  type GameClubMetricsStatus,
} from '@/services/GameClubService';
import {
  GACHA_STAR_TOKEN_ICON_KEY,
  GACHA_STAR_TOKEN_ICON_PATH,
  GACHA_UNIVERSAL_TICKET_ICON_KEY,
  GACHA_UNIVERSAL_TICKET_ICON_PATH,
} from '@/utils/gachaRewardIcons';
import { loadGachaAssetsSubpackage } from '@/utils/loadBowlSubpackage';
import {
  createFullBleedDim,
  createStorybookRibbonBadge,
  getStorybookModalV2Tex,
  preloadStorybookModalBoardsV2,
} from '@/utils/storybookModalBoards';
import {
  attachStorybookPressScale,
  createStorybookCloseButton,
  STORYBOOK_FONT_FAMILY,
} from '@/utils/storybookUiKit';
import { TextureCache } from '@/utils/TextureCache';

const TICKET_ICON_KEY = GACHA_UNIVERSAL_TICKET_ICON_KEY;
const TICKET_ICON_PATH = GACHA_UNIVERSAL_TICKET_ICON_PATH;
const STAR_TOKEN_ICON_KEY = GACHA_STAR_TOKEN_ICON_KEY;
const STAR_TOKEN_ICON_PATH = GACHA_STAR_TOKEN_ICON_PATH;

/** 与 DailyActivityOverlay 100% 同源的暖橡木绘本大看板基准尺寸 */
const BASE_BOARD_W = 716;
const BASE_BOARD_H = 905;

export interface GameClubWelfareOverlayOptions {
  onClaimed?: (coins: number, tickets: number) => void;
}

/**
 * 暖橡木手绘绘本风「游戏圈茶话会」弹层：
 * - 视觉 100% 统一全游水彩手绘暖木看板（dailyBoard + questStrip + ctaGreen + ctaStone + sealCheck），零程序椭圆框；
 * - 顶部由玩家当前店长（默认卡皮巴拉）主持「今日热聊话题」，附「复制话题」一键进圈速发；
 * - 中部 3 阶梯度真校验任务（首入圈见面礼 → 每日点赞 / 每日评论 / 每日发帖晒图送万能道具券），降低破冰门槛并提升晒图转化；
 * - 底部手绘大绿主钮 1:1 贴合微信原生 wx.createGameClubButton，且仅在打开本弹层时才按需触发微信隐私授权。
 */
export class GameClubWelfareOverlay extends PIXI.Container {
  private readonly screenWidth: number;
  private readonly screenHeight: number;
  private readonly options: GameClubWelfareOverlayOptions;

  private readonly dimBg: PIXI.Graphics;
  private readonly cardRoot = new PIXI.Container();
  private readonly contentLayer = new PIXI.Container();
  private readonly enterClubRoot = new PIXI.Container();

  private gameClubButton: ReturnType<NonNullable<typeof wx.createGameClubButton>> | null = null;
  private metrics: GameClubMetricsStatus = {
    joined: false,
    likeCount: 0,
    commentCount: 0,
    postCount: 0,
    supported: isGameClubButtonSupported(),
  };
  private currentTopic: GameClubTopicPrompt | null = null;
  private refreshing = false;
  private artReady = false;
  private animTime = 0;
  private mascotSprite: PIXI.Sprite | null = null;
  private mascotBaseScale = 1;
  private claimPulseNodes: PIXI.Container[] = [];
  private animTicker: (() => void) | null = null;
  private popTicker: (() => void) | null = null;
  private readonly returnRefreshTimers: ReturnType<typeof setTimeout>[] = [];
  private lastStatusErrorToastAt = 0;

  private readonly onWxShow = (): void => {
    if (!this.canSyncGameClubNativeButton()) {
      return;
    }
    this.scheduleReturnRefreshes();
  };

  constructor(width: number, height: number, options: GameClubWelfareOverlayOptions = {}) {
    super();
    this.screenWidth = width;
    this.screenHeight = height;
    this.options = options;
    this.visible = false;
    this.eventMode = 'static';

    this.dimBg = createFullBleedDim(0.56, 0x241309, () => {
      AudioManager.playButtonSound();
      this.close();
    });
    this.addChild(this.dimBg);

    this.cardRoot.eventMode = 'static';
    this.cardRoot.on('pointertap', (e) => e.stopPropagation());
    this.cardRoot.addChild(this.contentLayer);
    this.addChild(this.cardRoot);

    this.enterClubRoot.eventMode = 'static';
    this.enterClubRoot.cursor = 'pointer';
    this.enterClubRoot.on('pointertap', (event) => {
      event.stopPropagation();
      AudioManager.playButtonSound();
      const api = typeof wx !== 'undefined' ? wx : null;
      if (api?.createGameClubButton) {
        this.syncGameClubNativeButton(true);
        api.showToast?.({ title: '请再点一次进入游戏圈', icon: 'none' });
        return;
      }
      api?.showToast?.({ title: '游戏圈仅在微信小游戏内可用', icon: 'none' });
    });

    void this.loadArt();
    if (typeof wx !== 'undefined' && wx.onShow) {
      wx.onShow(this.onWxShow);
    }
  }

  static async preloadTextures(): Promise<void> {
    await loadGachaAssetsSubpackage();
    await Promise.all([
      TextureCache.load(COIN_ICON_TEXTURE_KEY, COIN_ICON_TEXTURE_PATH),
      TextureCache.load(TICKET_ICON_KEY, TICKET_ICON_PATH),
      TextureCache.load(STAR_TOKEN_ICON_KEY, STAR_TOKEN_ICON_PATH),
      preloadStorybookModalBoardsV2(),
    ]);
  }

  destroy(options?: PIXI.IDestroyOptions | boolean): void {
    this.stopPopIn();
    this.stopAnimLoop();
    this.destroyGameClubNativeButton();
    this.clearReturnRefreshTimers();
    if (typeof wx !== 'undefined' && wx.offShow) {
      wx.offShow(this.onWxShow);
    }
    super.destroy(options);
  }

  open(): void {
    this.visible = true;
    this.refreshTopic();
    this.renderBoard();
    this.playPopIn();
    this.startAnimLoop();
    if (!this.artReady || !TextureCache.get(STAR_TOKEN_ICON_KEY) || !TextureCache.get(TICKET_ICON_KEY)) {
      void this.loadArt();
    }
    void this.refreshStatus();
  }

  close(): void {
    this.visible = false;
    this.stopPopIn();
    this.stopAnimLoop();
    this.clearReturnRefreshTimers();
    this.destroyGameClubNativeButton();
  }

  layout(): void {
    if (!this.canSyncGameClubNativeButton()) {
      this.destroyGameClubNativeButton();
      return;
    }
    this.syncGameClubNativeButton();
  }

  private async loadArt(): Promise<void> {
    await GameClubWelfareOverlay.preloadTextures();
    if (this.destroyed) return;
    this.artReady = true;
    if (this.visible) {
      this.renderBoard();
      this.syncGameClubNativeButton();
    }
  }

  private refreshTopic(): void {
    const mascot = getShopkeeperMascotDef(getEquippedShopkeeperId());
    this.currentTopic = getTodayGameClubTopic({
      bowlLevel: getBowlLevelIndex() + 1,
      fruitBest: getFruitSliceBestScore(),
      shopkeeperName: mascot.name,
    });
  }

  private renderBoard(): void {
    // 清理旧节点（保留 enterClubRoot 自身引用以维持指针监听）
    if (this.enterClubRoot.parent) {
      this.enterClubRoot.parent.removeChild(this.enterClubRoot);
    }
    const oldChildren = this.contentLayer.removeChildren();
    for (const c of oldChildren) {
      if (!c.destroyed) c.destroy({ children: true });
    }
    const oldEnterChildren = this.enterClubRoot.removeChildren();
    for (const c of oldEnterChildren) {
      if (!c.destroyed) c.destroy({ children: true });
    }
    this.mascotSprite = null;
    this.claimPulseNodes = [];

    const W = this.screenWidth;
    const H = this.screenHeight;
    const maxW = W - 16;
    const maxH = H - Math.max(122, Game.safeTop + 72);
    const fitScale = Math.min(1, maxW / BASE_BOARD_W, maxH / BASE_BOARD_H);

    this.cardRoot.position.set(Math.round(W / 2), Math.round(H / 2 + 16));

    const stage = new PIXI.Container();
    stage.scale.set(fitScale);
    this.contentLayer.addChild(stage);

    // 1. 统一暖橡木水彩大看板（daily_board_bg_v2.png）
    const boardTex = getStorybookModalV2Tex('dailyBoard');
    if (boardTex) {
      const boardSp = new PIXI.Sprite(boardTex);
      boardSp.anchor.set(0.5);
      boardSp.width = BASE_BOARD_W;
      boardSp.height = BASE_BOARD_H;
      stage.addChild(boardSp);
    } else {
      const fb = new PIXI.Graphics();
      fb.beginFill(0xfff9ec, 1);
      fb.lineStyle(12, 0xb86d35, 1);
      fb.drawRoundedRect(-276, -340, 552, 700, 34);
      fb.endFill();
      stage.addChild(fb);
    }

    // 2. 顶部手绘招牌大标题
    const titleText = new PIXI.Text('游戏圈福利', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 35,
      fill: 0xffe454,
      fontWeight: '900',
      stroke: 0x5c2b10,
      strokeThickness: 7.5,
      lineJoin: 'round',
      dropShadow: true,
      dropShadowColor: 0x4a200a,
      dropShadowAlpha: 0.35,
      dropShadowDistance: 3,
      dropShadowBlur: 2,
    });
    titleText.anchor.set(0.5);
    titleText.resolution = 2;
    titleText.position.set(0, -378);
    stage.addChild(titleText);

    // 3. 右上角手绘珊瑚红陶瓷关闭钮
    const closeBtn = createStorybookCloseButton(56, () => {
      AudioManager.playButtonSound();
      this.close();
    });
    closeBtn.position.set(270, -334);
    stage.addChild(closeBtn);

    // 4. 顶部「卡皮巴拉店长主持 · 今日热聊话题」区（零嵌套框，清透手绘排版）
    this.buildTopicHostSection(stage);

    // 极细暖木发丝分隔线
    const divider = new PIXI.Graphics();
    divider.lineStyle(2, 0xd8bd96, 0.72);
    divider.moveTo(-244, -124);
    divider.lineTo(244, -124);
    stage.addChild(divider);

    // 5. 三阶梯度互动领奖带（questStrip 手绘底条：首入圈/点赞 + 评论 + 发帖晒图送万能券）
    const tasks = getVisibleGameClubTaskDefs();
    tasks.forEach((def, idx) => {
      const row = this.buildTaskStripRow(def);
      row.position.set(0, -64 + idx * 96);
      stage.addChild(row);
    });

    // 6. 底部状态提示（无框裸排清晰短句）
    const statusStr = this.resolveStatusLine();
    const statusTxt = new PIXI.Text(statusStr, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 17,
      fill: this.metrics.error ? 0xb8461c : 0x7d522c,
      fontWeight: '800',
      align: 'center',
      wordWrap: true,
      breakWords: true,
      wordWrapWidth: 480,
    });
    statusTxt.anchor.set(0.5);
    statusTxt.resolution = 2;
    statusTxt.position.set(0, 198);
    stage.addChild(statusTxt);

    // 7. 底部超大高光手绘翡翠绿「进入游戏圈领好礼」主按钮（1:1 承接 wx.createGameClubButton）
    const btnW = 392;
    const btnH = 84;
    const ctaTex = getStorybookModalV2Tex('ctaGreen');
    if (ctaTex) {
      const sp = new PIXI.Sprite(ctaTex);
      sp.anchor.set(0.5);
      sp.width = btnW;
      sp.height = btnH;
      this.enterClubRoot.addChild(sp);
    } else {
      const g = new PIXI.Graphics();
      g.beginFill(0x4cb944, 1);
      g.lineStyle(4, 0x205e1a, 1);
      g.drawRoundedRect(-btnW / 2, -btnH / 2, btnW, btnH, 28);
      g.endFill();
      this.enterClubRoot.addChild(g);
    }
    const ctaLabel = new PIXI.Text('进入游戏圈领好礼', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 28,
      fill: 0xffffff,
      fontWeight: '900',
      stroke: 0x1e5c14,
      strokeThickness: 6.5,
      lineJoin: 'round',
      dropShadow: true,
      dropShadowColor: 0x16440f,
      dropShadowAlpha: 0.4,
      dropShadowBlur: 3,
      dropShadowDistance: 2,
    });
    ctaLabel.anchor.set(0.5);
    ctaLabel.resolution = 2;
    ctaLabel.position.set(0, -3);
    this.enterClubRoot.addChild(ctaLabel);
    this.enterClubRoot.hitArea = new PIXI.Rectangle(-btnW / 2, -btnH / 2, btnW, btnH);
    this.enterClubRoot.position.set(0, 272);
    stage.addChild(this.enterClubRoot);
  }

  private buildTopicHostSection(stage: PIXI.Container): void {
    const topic = this.currentTopic ?? getTodayGameClubTopic({ bowlLevel: 1, fruitBest: 0, shopkeeperName: '卡皮巴拉' });

    // 左侧：玩家当前店长立绘（默认呆萌卡皮巴拉，直接与画布自然融合，零程序框！）
    const mascotDef = getShopkeeperMascotDef(getEquippedShopkeeperId());
    const mascotTex = TextureCache.get(mascotDef.textureKey)
      ?? TextureCache.get(`catalog_shopkeeper_${mascotDef.id}`);
    if (mascotTex && mascotTex !== PIXI.Texture.EMPTY && mascotTex.width > 16) {
      const sp = new PIXI.Sprite(mascotTex);
      sp.anchor.set(0.5);
      const scale = 138 / Math.max(1, Math.max(mascotTex.width, mascotTex.height));
      sp.scale.set(scale);
      sp.position.set(-182, -206);
      stage.addChild(sp);
      this.mascotSprite = sp;
      this.mascotBaseScale = scale;
    }

    // 右上：手绘珊瑚鎏金缎带「今日热聊 · 话题标签」
    const ribbon = createStorybookRibbonBadge(`今日热聊 · ${topic.tag}`, 196, 36, 15);
    ribbon.position.set(-14, -256);
    stage.addChild(ribbon);

    // 右上角：一键「复制话题」手绘石钮（进圈粘贴直接发帖，大幅降低玩家发帖门槛！）
    const copyBtn = this.createSmallActionButton('复制话题', 112, 38, 'stone', () => {
      AudioManager.playButtonSound();
      this.copyTodayTopicToClipboard(topic);
    });
    copyBtn.position.set(188, -256);
    stage.addChild(copyBtn);

    // 右下：无框大字话题正文（严格 breakWords 2 行清朗排版，绝不越过右木框！）
    const headline = new PIXI.Text(topic.headline, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 20,
      lineHeight: 29,
      fill: 0x54260c,
      fontWeight: '900',
      wordWrap: true,
      breakWords: true,
      wordWrapWidth: 342,
    });
    headline.anchor.set(0, 0.5);
    headline.resolution = 2;
    headline.position.set(-106, -196);
    stage.addChild(headline);

    const tip = new PIXI.Text('点上方「复制话题」，进圈粘贴直接发帖~', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 15,
      fill: 0x9b6639,
      fontWeight: '800',
    });
    tip.anchor.set(0, 0.5);
    tip.resolution = 2;
    tip.position.set(-106, -148);
    stage.addChild(tip);
  }

  private buildTaskStripRow(def: GameClubTaskDef): PIXI.Container {
    const row = new PIXI.Container();
    const stripW = 496;
    const stripH = 84;

    const stripTex = getStorybookModalV2Tex('questStrip');
    if (stripTex) {
      const sp = new PIXI.Sprite(stripTex);
      sp.anchor.set(0.5);
      sp.width = stripW;
      sp.height = stripH;
      row.addChild(sp);
    } else {
      const fb = new PIXI.Graphics();
      fb.beginFill(0xfff5de, 1);
      fb.lineStyle(2.5, 0xd9b88c, 1);
      fb.drawRoundedRect(-stripW / 2, -stripH / 2, stripW, stripH, 20);
      fb.endFill();
      row.addChild(fb);
    }

    const claimed = isGameClubTaskClaimed(def.id);
    const progress = getGameClubTaskProgress(def.id, this.metrics);
    const claimable = canClaimGameClubTask(def.id, this.metrics);

    // 1. 左侧：真实手绘奖励图标（金币 / 金币 + 星光果徽 / 金币 + 券组合）
    const iconCenterX = -194;
    if (def.starTokens > 0) {
      const coinIc = createCoinIcon(18);
      coinIc.position.set(iconCenterX - 18, -12);
      row.addChild(coinIc);

      const starTex = TextureCache.get(STAR_TOKEN_ICON_KEY);
      if (starTex && starTex !== PIXI.Texture.EMPTY && starTex.width > 4) {
        const sSp = new PIXI.Sprite(starTex);
        sSp.anchor.set(0.5);
        sSp.scale.set(38 / Math.max(1, Math.max(starTex.width, starTex.height)));
        sSp.position.set(iconCenterX + 18, -11);
        row.addChild(sSp);
      }

      const qtyTxt = new PIXI.Text(`+${def.coins} · 果徽×${def.starTokens}`, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 14,
        fill: 0xffe45c,
        fontWeight: '900',
        stroke: 0x6b2f08,
        strokeThickness: 4,
        lineJoin: 'round',
      });
      qtyTxt.anchor.set(0.5);
      qtyTxt.resolution = 2;
      if (qtyTxt.width > 128) qtyTxt.scale.set(128 / qtyTxt.width);
      qtyTxt.position.set(iconCenterX, 22);
      row.addChild(qtyTxt);
    } else if (def.tickets > 0) {
      const coinIc = createCoinIcon(18);
      coinIc.position.set(iconCenterX - 18, -12);
      row.addChild(coinIc);

      const ticketTex = TextureCache.get(TICKET_ICON_KEY);
      if (ticketTex && ticketTex !== PIXI.Texture.EMPTY && ticketTex.width > 4) {
        const tSp = new PIXI.Sprite(ticketTex);
        tSp.anchor.set(0.5);
        tSp.scale.set(40 / Math.max(1, Math.max(ticketTex.width, ticketTex.height)));
        tSp.position.set(iconCenterX + 18, -11);
        row.addChild(tSp);
      }

      const qtyTxt = new PIXI.Text(`+${def.coins} · 券×${def.tickets}`, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 15,
        fill: 0xffe45c,
        fontWeight: '900',
        stroke: 0x6b2f08,
        strokeThickness: 4,
        lineJoin: 'round',
      });
      qtyTxt.anchor.set(0.5);
      qtyTxt.resolution = 2;
      qtyTxt.position.set(iconCenterX, 22);
      row.addChild(qtyTxt);
    } else {
      const coinIc = createCoinIcon(23);
      coinIc.position.set(iconCenterX, -11);
      row.addChild(coinIc);

      const qtyTxt = new PIXI.Text(`+${def.coins}`, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 18,
        fill: 0xffe45c,
        fontWeight: '900',
        stroke: 0x6b2f08,
        strokeThickness: 4.5,
        lineJoin: 'round',
      });
      qtyTxt.anchor.set(0.5);
      qtyTxt.resolution = 2;
      qtyTxt.position.set(iconCenterX, 21);
      row.addChild(qtyTxt);
    }

    // 2. 中部：任务标题 + 清晰文字进度（零丑陋棕色扁进度条！）
    const titleX = -118;
    const titleTxt = new PIXI.Text(def.title, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 21,
      fill: 0x4f230a,
      fontWeight: '900',
    });
    titleTxt.anchor.set(0, 0.5);
    titleTxt.resolution = 2;
    titleTxt.position.set(titleX, -14);
    row.addChild(titleTxt);

    const subText = claimed
      ? (def.once ? '见面礼已领取 ✓' : '今日奖励已领取 ✓')
      : claimable
        ? `已达成 (${progress}/${def.target}) · 快来领奖！`
        : `${def.subtitle}  (${progress}/${def.target})`;
    const subColor = claimed ? 0x3b8c42 : claimable ? 0xd95f12 : 0x8f643e;
    const subTxt = new PIXI.Text(subText, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 15.5,
      fill: subColor,
      fontWeight: '800',
    });
    subTxt.anchor.set(0, 0.5);
    subTxt.resolution = 2;
    if (subTxt.width > 224) subTxt.scale.set(224 / subTxt.width);
    subTxt.position.set(titleX, 16);
    row.addChild(subTxt);

    // 3. 右侧：已领绿火漆印章 / 可领跳动绿按钮 / 待完成石钮
    const actionX = 178;
    if (claimed) {
      const sealTex = getStorybookModalV2Tex('sealCheck');
      if (sealTex) {
        const seal = new PIXI.Sprite(sealTex);
        seal.anchor.set(0.5);
        seal.scale.set(54 / Math.max(1, Math.max(sealTex.width, sealTex.height)));
        seal.position.set(actionX, 0);
        row.addChild(seal);
      } else {
        const doneTxt = new PIXI.Text('已领', {
          fontFamily: STORYBOOK_FONT_FAMILY,
          fontSize: 20,
          fill: 0x3b8c42,
          fontWeight: '900',
        });
        doneTxt.anchor.set(0.5);
        doneTxt.position.set(actionX, 0);
        row.addChild(doneTxt);
      }
    } else if (claimable) {
      const btn = this.createSmallActionButton('领取', 112, 48, 'green', () => {
        this.handleClaimTask(def);
      });
      btn.position.set(actionX, 0);
      row.addChild(btn);
      this.claimPulseNodes.push(btn);
    } else {
      const btn = this.createSmallActionButton('待完成', 112, 46, 'stone', () => {
        AudioManager.playButtonSound();
        const api = typeof wx !== 'undefined' ? wx : null;
        api?.showToast?.({
          title: `点下方绿色大按钮进游戏圈完成「${def.title}」`,
          icon: 'none',
        });
      });
      btn.alpha = 0.88;
      btn.position.set(actionX, 0);
      row.addChild(btn);
    }

    return row;
  }

  private createSmallActionButton(
    label: string,
    w: number,
    h: number,
    variant: 'green' | 'stone',
    onTap: () => void,
  ): PIXI.Container {
    const root = new PIXI.Container();
    root.eventMode = 'static';
    root.cursor = 'pointer';
    root.hitArea = new PIXI.Rectangle(-w / 2, -h / 2, w, h);

    const tex = getStorybookModalV2Tex(variant === 'green' ? 'ctaGreen' : 'ctaStone');
    if (tex) {
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5);
      sp.width = w;
      sp.height = h;
      root.addChild(sp);
    } else {
      const g = new PIXI.Graphics();
      g.beginFill(variant === 'green' ? 0x4db844 : 0xdcc5a3, 1);
      g.lineStyle(3, variant === 'green' ? 0x1e5c14 : 0x7b532f, 1);
      g.drawRoundedRect(-w / 2, -h / 2, w, h, 14);
      g.endFill();
      root.addChild(g);
    }

    const txt = new PIXI.Text(label, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: h >= 46 ? 21 : 17,
      fill: variant === 'green' ? 0xffffff : 0x5c3416,
      fontWeight: '900',
      stroke: variant === 'green' ? 0x1d5b14 : 0xfff7e4,
      strokeThickness: variant === 'green' ? 4.5 : 2.5,
      lineJoin: 'round',
    });
    txt.anchor.set(0.5);
    txt.resolution = 2;
    txt.position.set(0, -1);
    root.addChild(txt);

    attachStorybookPressScale(root, 1);
    root.on('pointertap', (e) => {
      e.stopPropagation();
      onTap();
    });
    return root;
  }

  private copyTodayTopicToClipboard(topic: GameClubTopicPrompt): void {
    const api = typeof wx !== 'undefined' ? wx : null;
    if (api?.setClipboardData) {
      api.setClipboardData({
        data: topic.copyText,
        success: () => {
          api.showToast?.({ title: '已复制话题！进游戏圈粘贴即可发帖~', icon: 'none', duration: 2200 });
        },
        fail: () => {
          api.showToast?.({ title: '复制失败，请直接进圈分享~', icon: 'none' });
        },
      });
      return;
    }
    api?.showToast?.({ title: '已准备话题，进游戏圈直接开聊~', icon: 'none' });
  }

  private resolveStatusLine(): string {
    if (this.refreshing) {
      return '正在同步微信游戏圈互动进度...';
    }
    if (this.metrics.error) {
      return this.metrics.error;
    }
    return '进圈点赞 / 留言 / 发帖后返回，进度自动刷新';
  }

  private handleClaimTask(def: GameClubTaskDef): void {
    const res = claimGameClubTaskReward(def.id, this.metrics);
    if (!res.ok) return;
    AudioManager.playCoinSparkleSound();
    AudioManager.playBadgeUnlockSound();
    const api = typeof wx !== 'undefined' ? wx : null;
    const rewardParts = [`+${res.coins} 金币`];
    if (res.starTokens > 0) rewardParts.push(`星光果徽 ×${res.starTokens}`);
    if (res.tickets > 0) rewardParts.push(`万能道具券 ×${res.tickets}`);
    const rewardMsg = `领取成功！${rewardParts.join(' + ')}`;
    api?.showToast?.({ title: rewardMsg, icon: 'none', duration: 2200 });
    this.options.onClaimed?.(res.coins, res.tickets);
    this.renderBoard();
    this.syncGameClubNativeButton();
  }

  private async refreshStatus(): Promise<void> {
    if (this.refreshing) return;
    this.refreshing = true;
    if (this.visible) {
      this.renderBoard();
      this.syncGameClubNativeButton();
    }
    try {
      const status = await fetchGameClubMetrics();
      if (this.destroyed) return;
      this.metrics = status;
      if (status.error && this.visible) {
        this.maybeToastStatusError(status.error);
      }
    } finally {
      this.refreshing = false;
      if (!this.destroyed && this.visible) {
        this.renderBoard();
        this.syncGameClubNativeButton();
      }
    }
  }

  private maybeToastStatusError(message: string): void {
    const now = Date.now();
    if (now - this.lastStatusErrorToastAt < 1800) return;
    this.lastStatusErrorToastAt = now;
    const api = typeof wx !== 'undefined' ? wx : null;
    api?.showToast?.({ title: message, icon: 'none' });
  }

  private scheduleReturnRefreshes(): void {
    this.clearReturnRefreshTimers();
    void this.refreshStatus();
    // 微信游戏圈社区计数偶发延迟落库，返回后 1.2s 与 3s 各复查一次
    for (const delay of [1200, 3000]) {
      const timer = setTimeout(() => {
        if (!this.visible || this.destroyed) return;
        void this.refreshStatus();
      }, delay);
      this.returnRefreshTimers.push(timer);
    }
  }

  private clearReturnRefreshTimers(): void {
    while (this.returnRefreshTimers.length > 0) {
      const timer = this.returnRefreshTimers.pop();
      if (timer) clearTimeout(timer);
    }
  }

  private playPopIn(): void {
    this.stopPopIn();
    this.cardRoot.scale.set(0.88);
    this.dimBg.alpha = 0;
    let elapsed = 0;
    const duration = 0.22;
    const tick = (): void => {
      elapsed += Math.min(0.05, Game.ticker.deltaMS / 1000);
      const t = Math.min(1, elapsed / duration);
      const easeOutBack = 1 + 1.8 * Math.pow(t - 1, 3) + 0.8 * Math.pow(t - 1, 2);
      this.cardRoot.scale.set(easeOutBack);
      this.dimBg.alpha = t;
      if (t >= 1) {
        this.stopPopIn();
        this.syncGameClubNativeButton();
      }
    };
    this.popTicker = tick;
    Game.ticker.add(tick);
  }

  private stopPopIn(): void {
    if (this.popTicker) {
      Game.ticker.remove(this.popTicker);
      this.popTicker = null;
    }
    this.cardRoot.scale.set(1);
    this.dimBg.alpha = 1;
  }

  private startAnimLoop(): void {
    this.stopAnimLoop();
    this.animTime = 0;
    const tick = (): void => {
      if (!this.visible || this.destroyed) return;
      this.animTime += Math.min(0.05, Game.ticker.deltaMS / 1000);
      if (this.mascotSprite && !this.mascotSprite.destroyed) {
        const b = Math.sin(this.animTime * 2.6);
        this.mascotSprite.scale.set(this.mascotBaseScale * (1 + b * 0.025));
        this.mascotSprite.rotation = Math.sin(this.animTime * 1.9) * 0.035;
      }
      if (this.claimPulseNodes.length > 0) {
        const s = 1 + Math.sin(this.animTime * 4.6) * 0.04;
        for (const n of this.claimPulseNodes) {
          if (!n.destroyed) n.scale.set(s);
        }
      }
    };
    this.animTicker = tick;
    Game.ticker.add(tick);
  }

  private stopAnimLoop(): void {
    if (this.animTicker) {
      Game.ticker.remove(this.animTicker);
      this.animTicker = null;
    }
  }

  private isMountedOnStage(): boolean {
    let node: PIXI.DisplayObject | null = this;
    while (node) {
      if (node === Game.stage) return true;
      node = node.parent;
    }
    return false;
  }

  private canSyncGameClubNativeButton(): boolean {
    return this.visible && !this.destroyed && this.artReady && this.isMountedOnStage();
  }

  private getEnterClubNativeRectPx(): { left: number; top: number; width: number; height: number } | null {
    const hitArea = this.enterClubRoot.hitArea;
    const bounds = hitArea instanceof PIXI.Rectangle
      ? hitArea
      : this.enterClubRoot.getLocalBounds();
    if (bounds.width <= 0 || bounds.height <= 0 || !this.enterClubRoot.parent) {
      return null;
    }
    const topLeft = this.enterClubRoot.toGlobal(new PIXI.Point(bounds.x, bounds.y));
    const bottomRight = this.enterClubRoot.toGlobal(
      new PIXI.Point(bounds.x + bounds.width, bounds.y + bounds.height),
    );
    return {
      left: Math.round(topLeft.x / Game.dpr),
      top: Math.round(topLeft.y / Game.dpr),
      width: Math.max(1, Math.round((bottomRight.x - topLeft.x) / Game.dpr)),
      height: Math.max(1, Math.round((bottomRight.y - topLeft.y) / Game.dpr)),
    };
  }

  private ensureGameClubNativeButton(): void {
    const api = typeof wx !== 'undefined' ? wx : null;
    if (this.gameClubButton || !api?.createGameClubButton) return;
    const rect = this.getEnterClubNativeRectPx();
    if (!rect) return;
    try {
      this.gameClubButton = api.createGameClubButton({
        type: 'text',
        text: ' ',
        style: {
          left: rect.left,
          top: rect.top,
          width: rect.width,
          height: rect.height,
          backgroundColor: 'rgba(0,0,0,0.01)',
          borderColor: 'rgba(0,0,0,0)',
          borderWidth: 0,
          borderRadius: Math.round(rect.height / 2),
          color: 'rgba(0,0,0,0)',
          textAlign: 'center',
          fontSize: 12,
          lineHeight: rect.height,
        },
      });
      this.gameClubButton.hide?.();
    } catch (error) {
      console.warn('[GameClubWelfareOverlay] createGameClubButton failed', error);
      this.destroyGameClubNativeButton();
    }
  }

  private destroyGameClubNativeButton(): void {
    if (!this.gameClubButton) {
      this.enterClubRoot.eventMode = 'static';
      this.enterClubRoot.cursor = 'pointer';
      return;
    }
    try {
      this.gameClubButton.hide?.();
    } catch {
      // ignore
    }
    try {
      this.gameClubButton.destroy?.();
    } catch (error) {
      console.warn('[GameClubWelfareOverlay] destroy game club button failed', error);
    }
    this.gameClubButton = null;
    this.enterClubRoot.eventMode = 'static';
    this.enterClubRoot.cursor = 'pointer';
  }

  private syncGameClubNativeButton(forceInteractive = false): void {
    const api = typeof wx !== 'undefined' ? wx : null;
    if (!this.canSyncGameClubNativeButton() || !api?.createGameClubButton) {
      this.destroyGameClubNativeButton();
      return;
    }
    this.ensureGameClubNativeButton();
    if (!this.gameClubButton) return;
    const rect = this.getEnterClubNativeRectPx();
    if (!rect) {
      this.destroyGameClubNativeButton();
      return;
    }
    try {
      if (this.gameClubButton.style) {
        Object.assign(this.gameClubButton.style, {
          left: rect.left,
          top: rect.top,
          width: rect.width,
          height: rect.height,
          borderRadius: Math.round(rect.height / 2),
          lineHeight: rect.height,
        });
      }
      this.gameClubButton.show?.();
      const nativeVisible = !forceInteractive;
      this.enterClubRoot.eventMode = nativeVisible ? 'none' : 'static';
      this.enterClubRoot.cursor = nativeVisible ? 'default' : 'pointer';
    } catch (error) {
      console.warn('[GameClubWelfareOverlay] sync game club button failed', error);
      this.destroyGameClubNativeButton();
    }
  }
}
