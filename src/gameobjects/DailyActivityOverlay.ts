import * as PIXI from 'pixi.js';
import { AudioManager } from '@/core/AudioManager';
import { Game } from '@/core/Game';
import {
  claimDailyAllClearChest,
  claimDailyQuest,
  claimTodayCheckIn,
  claimTodayCheckInDouble,
  DAILY_ALL_CLEAR_CHEST_REWARDS,
  getDailyActivitySummary,
  type CheckInDayView,
  type DailyActivityRewardItem,
  type DailyActivitySummary,
  type DailyQuestId,
  type DailyQuestJumpTarget,
  type DailyQuestView,
} from '@/game/DailyActivityState';
import {
  claimDailyAdMilestoneTier,
  getDailyAdMilestoneSummary,
  recordDailyAdMilestoneView,
  type DailyAdMilestoneSummary,
  type DailyAdMilestoneTierView,
} from '@/game/DailyAdMilestoneState';
import { CoinBar, createCoinIcon } from '@/gameobjects/CoinBar';
import { createStorybookVideoIcon } from '@/gameobjects/FruitSliceModals';
import { createRewardIconNode, preloadGachaRewardIconTextures } from '@/utils/gachaRewardIcons';
import { loadGachaAssetsSubpackage } from '@/utils/loadBowlSubpackage';
import { showRewardedAd, trackAdEntryShow } from '@/utils/rewardedAd';
import { createStorybookCtaPill, preloadStorybookModalBoardsV2 } from '@/utils/storybookModalBoards';
import {
  attachStorybookPressScale,
  createSoftWarmAuraSprite,
  createStorybookButton,
  createStorybookCloseButton,
  getStorybookTexture,
  preloadStorybookUiKit,
  STORYBOOK_FONT_FAMILY,
} from '@/utils/storybookUiKit';
import { TextureCache } from '@/utils/TextureCache';

void CoinBar;

export interface DailyActivityOverlayCallbacks {
  readonly onRewardClaimed?: (coinsGranted: number, summaryLabel: string) => void;
  readonly onJumpToMode?: (target: DailyQuestJumpTarget) => void;
}

type DailyActivityTab = 'checkin' | 'quests' | 'adMilestone';

const FONT_FAMILY = STORYBOOK_FONT_FAMILY;

const DAILY_V2_DIR = 'subpackages/gacha_assets/assets/images/daily_activity_v2';
const DAILY_V2_ASSETS = {
  boardBg: `${DAILY_V2_DIR}/daily_board_bg_v2.png`,
  cardNormal: `${DAILY_V2_DIR}/daily_card_normal_v2.png`,
  cardActive: `${DAILY_V2_DIR}/daily_card_active_v2.png`,
  cardClaimed: `${DAILY_V2_DIR}/daily_card_claimed_v2.png`,
  day7Banner: `${DAILY_V2_DIR}/daily_day7_banner_v2.png`,
  tabActive: `${DAILY_V2_DIR}/daily_tab_active_v2.png`,
  tabInactive: `${DAILY_V2_DIR}/daily_tab_inactive_v2.png`,
  ctaGreen: `${DAILY_V2_DIR}/daily_cta_green_v2.png`,
  sealCheck: `${DAILY_V2_DIR}/daily_seal_check_v2.png`,
  questStrip: `${DAILY_V2_DIR}/daily_quest_strip_v2.png`,
} as const;

type DailyV2AssetKey = keyof typeof DAILY_V2_ASSETS;

function dailyV2TexKey(key: DailyV2AssetKey): string {
  return `daily_v2_${key}`;
}

function getDailyV2Tex(key: DailyV2AssetKey): PIXI.Texture | null {
  const tex = TextureCache.get(dailyV2TexKey(key));
  return tex && tex !== PIXI.Texture.EMPTY && tex.width > 2 ? tex : null;
}

let dailyV2PreloadPromise: Promise<void> | null = null;

export function preloadDailyActivityV2Assets(): Promise<void> {
  if (!dailyV2PreloadPromise) {
    dailyV2PreloadPromise = (async () => {
      await Promise.all([
        loadGachaAssetsSubpackage(),
        preloadStorybookUiKit(),
        preloadStorybookModalBoardsV2(),
        preloadGachaRewardIconTextures(),
      ]);
      await Promise.all(
        (Object.keys(DAILY_V2_ASSETS) as DailyV2AssetKey[]).map((key) =>
          TextureCache.load(dailyV2TexKey(key), DAILY_V2_ASSETS[key]),
        ),
      );
    })().catch(() => {
      dailyV2PreloadPromise = null;
    });
  }
  return dailyV2PreloadPromise;
}

/** 任务短目标映射：精简为一目了然的 7–10 字重点行动句，零冗长说明 */
const QUEST_CONCISE_GOAL: Record<DailyQuestId, string> = {
  bowl_orders: '完成 12 盘鲜果订单',
  side_mode: '玩 1 局限定或果切',
  combo_or_shop: '3 次连击 / 过果茶店',
};

/**
 * 每日福利 v2（一体化手绘夏日果店看板 · 七日签到 / 每日目标双页签）：
 * - 全套专属手绘美术资源驱动，彻底淘汰 25+ 处程序绘制嵌套框；
 * - 全部奖励直接以「真实大图标 + 粗体 ×N」呈现，砍掉冗余文字说明，突出核心行动焦点。
 */
export class DailyActivityOverlay extends PIXI.Container {
  private readonly dimBg = new PIXI.Graphics();
  private readonly cardRoot = new PIXI.Container();
  private readonly contentLayer = new PIXI.Container();
  private readonly toastLayer = new PIXI.Container();
  private readonly callbacks: DailyActivityOverlayCallbacks;

  private screenW: number;
  private screenH: number;
  private activeTab: DailyActivityTab = 'checkin';
  private popTicker: (() => void) | null = null;
  private pulseTicker: (() => void) | null = null;
  private pulseClock = 0;
  private pulseTargets: PIXI.Container[] = [];
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private adBusy = false;
  private readonly trackedAdEntryKeys = new Set<string>();

  constructor(screenW: number, screenH: number, callbacks: DailyActivityOverlayCallbacks = {}) {
    super();
    this.screenW = screenW;
    this.screenH = screenH;
    this.callbacks = callbacks;
    this.visible = false;
    this.zIndex = 19950;
    this.eventMode = 'static';

    this.dimBg.eventMode = 'static';
    this.dimBg.on('pointertap', (e) => {
      e.stopPropagation();
      AudioManager.playButtonSound();
      this.close();
    });
    this.addChild(this.dimBg);

    this.cardRoot.eventMode = 'static';
    this.cardRoot.on('pointertap', (e) => {
      e.stopPropagation();
    });
    this.addChild(this.cardRoot);
    this.cardRoot.addChild(this.contentLayer);
    this.addChild(this.toastLayer);
  }

  open(initialTab?: DailyActivityTab): void {
    this.screenW = Game.logicWidth;
    this.screenH = Game.logicHeight;
    const summary = getDailyActivitySummary();
    if (initialTab) {
      this.activeTab = initialTab;
    } else {
      const hasQuestClaimable = summary.quests.some((q) => q.claimable) || summary.allClearChestClaimable;
      if (summary.canCheckInToday) {
        this.activeTab = 'checkin';
      } else if (summary.adMilestoneClaimableCount > 0) {
        this.activeTab = 'adMilestone';
      } else if (hasQuestClaimable) {
        this.activeTab = 'quests';
      } else {
        this.activeTab = 'checkin';
      }
    }
    this.trackedAdEntryKeys.clear();
    this.visible = true;
    this.renderModal();
    this.playPopIn();
    void preloadDailyActivityV2Assets().then(() => {
      if (this.visible) {
        this.renderModal();
      }
    });
  }

  close(): void {
    this.stopPopIn();
    this.stopPulse();
    this.clearToast();
    this.trackedAdEntryKeys.clear();
    this.visible = false;
  }

  refreshIcons(): void {
    if (this.visible) {
      this.renderModal();
    }
  }

  private playPopIn(): void {
    this.stopPopIn();
    this.cardRoot.scale.set(0.88);
    this.dimBg.alpha = 0;
    let elapsed = 0;
    const duration = 0.22;
    const tick = (): void => {
      elapsed += Game.ticker.deltaMS / 1000;
      const t = Math.min(1, elapsed / duration);
      const easeOutBack = 1 + 1.8 * Math.pow(t - 1, 3) + 0.8 * Math.pow(t - 1, 2);
      this.cardRoot.scale.set(easeOutBack);
      this.dimBg.alpha = t;
      if (t >= 1) {
        this.stopPopIn();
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

  private startPulse(): void {
    this.stopPulse();
    if (this.pulseTargets.length === 0) return;
    this.pulseClock = 0;
    const tick = (): void => {
      this.pulseClock += Game.ticker.deltaMS / 1000;
      const s = 1 + Math.sin(this.pulseClock * 4.2) * 0.032;
      for (const target of this.pulseTargets) {
        if (!target.destroyed) {
          target.scale.set(s);
        }
      }
    };
    this.pulseTicker = tick;
    Game.ticker.add(tick);
  }

  private stopPulse(): void {
    if (this.pulseTicker) {
      Game.ticker.remove(this.pulseTicker);
      this.pulseTicker = null;
    }
    this.pulseTargets = [];
  }

  private destroyChildren(target: PIXI.Container): void {
    const list = target.removeChildren();
    for (const c of list) {
      if (!c.destroyed) {
        c.destroy({ children: true });
      }
    }
  }

  private showToast(text: string): void {
    this.clearToast();
    const wrap = new PIXI.Container();
    wrap.position.set(this.screenW / 2, Math.max(120, this.cardRoot.y - 448));

    const label = new PIXI.Text(text, {
      fontFamily: FONT_FAMILY,
      fontSize: 25,
      fill: 0xffe872,
      fontWeight: '900',
      stroke: 0x4d220a,
      strokeThickness: 7,
      lineJoin: 'round',
      dropShadow: true,
      dropShadowColor: 0x2a1004,
      dropShadowAlpha: 0.48,
      dropShadowDistance: 3,
      dropShadowBlur: 4,
    });
    label.anchor.set(0.5);
    label.resolution = 2;
    const maxW = this.screenW - 56;
    if (label.width > maxW) label.scale.set(maxW / label.width);

    wrap.addChild(label);
    this.toastLayer.addChild(wrap);
    this.toastTimer = setTimeout(() => {
      this.clearToast();
    }, 1800);
  }

  private trackAdEntryOnce(dedupKey: string, scene: string, extra?: Record<string, string | number | boolean>): void {
    if (this.trackedAdEntryKeys.has(dedupKey)) return;
    this.trackedAdEntryKeys.add(dedupKey);
    trackAdEntryShow({ scene, extra });
  }

  private clearToast(): void {
    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
    this.destroyChildren(this.toastLayer);
  }

  private renderModal(): void {
    const W = this.screenW;
    const H = this.screenH;

    this.stopPulse();
    const bleedX = Math.ceil(Math.max(0, Game.stageOffsetX) / Math.max(0.01, Game.scale)) + 20;
    this.dimBg.clear();
    this.dimBg.beginFill(0x28160b, 0.58);
    this.dimBg.drawRect(-bleedX, 0, W + bleedX * 2, H);
    this.dimBg.endFill();

    this.destroyChildren(this.contentLayer);

    const summary = getDailyActivitySummary();
    // 680x859 原画等比缩放至竖屏舒适黄金宽度（左右鲜果装饰完整透出，绝不顶边裁切）
    const baseBoardW = 716;
    const baseBoardH = 905;
    const maxW = W - 16;
    const maxH = H - Math.max(128, Game.safeTop + 76);
    const fitScale = Math.min(1, maxW / baseBoardW, maxH / baseBoardH);

    this.cardRoot.position.set(Math.round(W / 2), Math.round(H / 2 + 16));

    const stageWrap = new PIXI.Container();
    stageWrap.scale.set(fitScale);
    this.contentLayer.addChild(stageWrap);

    // 1. 一体化手绘夏日果店暖木看板底图（自带顶部拱形招牌、四季鲜果装饰角与柔和暖奶白留白画布）
    const boardTex = getDailyV2Tex('boardBg');
    if (boardTex) {
      const boardSp = new PIXI.Sprite(boardTex);
      boardSp.anchor.set(0.5);
      boardSp.width = baseBoardW;
      boardSp.height = baseBoardH;
      stageWrap.addChild(boardSp);
    } else {
      const fallback = new PIXI.Graphics();
      fallback.beginFill(0xfff9ec, 1);
      fallback.lineStyle(12, 0xb86d35, 1);
      fallback.drawRoundedRect(-276, -340, 552, 700, 34);
      fallback.endFill();
      stageWrap.addChild(fallback);
    }

    // 2. 顶部手绘招牌大标题（贴合拱形暖木牌正中：仅 4 字强焦点！）
    const titleText = new PIXI.Text('每日福利', {
      fontFamily: FONT_FAMILY,
      fontSize: 36,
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
    stageWrap.addChild(titleText);

    // 3. 右上角手绘珊瑚红陶瓷关闭钮
    const closeBtn = createStorybookCloseButton(56, () => {
      AudioManager.playButtonSound();
      this.close();
    });
    closeBtn.position.set(270, -334);
    stageWrap.addChild(closeBtn);

    // 4. 顶部手绘三书签页签（七日签到 / 每日目标 / 观影豪礼）
    const hasQuestClaimable = summary.quests.some((q) => q.claimable) || summary.allClearChestClaimable;
    const adSummary = getDailyAdMilestoneSummary();
    const tabsRow = this.createTopTabs(summary.canCheckInToday, hasQuestClaimable, adSummary.claimableCount > 0);
    tabsRow.position.set(0, -258);
    stageWrap.addChild(tabsRow);

    // 5. 页签内容区
    if (this.activeTab === 'checkin') {
      this.buildCheckInTabContent(stageWrap, summary, hasQuestClaimable, adSummary.claimableCount > 0);
    } else if (this.activeTab === 'quests') {
      this.buildQuestsTabContent(stageWrap, summary);
    } else {
      this.buildAdMilestoneTabContent(stageWrap, adSummary);
    }

    this.startPulse();
  }

  private createTopTabs(checkinDot: boolean, questDot: boolean, adDot: boolean): PIXI.Container {
    const row = new PIXI.Container();
    const tabW = 152;
    const tabH = 54;
    const buildTab = (id: DailyActivityTab, label: string, x: number, showDot: boolean): PIXI.Container => {
      const isAct = this.activeTab === id;
      const wrap = new PIXI.Container();
      wrap.position.set(x, 0);
      const tex = getDailyV2Tex(isAct ? 'tabActive' : 'tabInactive');
      if (tex) {
        const sp = new PIXI.Sprite(tex);
        sp.anchor.set(0.5);
        sp.width = tabW;
        sp.height = tabH;
        wrap.addChild(sp);
      } else {
        const g = new PIXI.Graphics();
        g.beginFill(isAct ? 0xffa629 : 0xe8d3af, 1);
        g.drawRoundedRect(-tabW / 2, -tabH / 2, tabW, tabH, tabH / 2);
        g.endFill();
        wrap.addChild(g);
      }

      const txt = new PIXI.Text(label, {
        fontFamily: FONT_FAMILY,
        fontSize: isAct ? 22 : 20,
        fill: isAct ? 0xfffef8 : 0x7c4a22,
        fontWeight: '900',
        stroke: 0x6b2f0b,
        strokeThickness: isAct ? 4.5 : 0,
        lineJoin: 'round',
      });
      txt.anchor.set(0.5);
      txt.resolution = 2;
      txt.position.set(0, -1);
      wrap.addChild(txt);

      if (showDot && !isAct) {
        const dot = new PIXI.Graphics();
        dot.beginFill(0xff3b2f, 1);
        dot.lineStyle(2.5, 0xfffdf6, 1);
        dot.drawCircle(tabW / 2 - 12, -tabH / 2 + 8, 8.5);
        dot.endFill();
        wrap.addChild(dot);
      }

      wrap.eventMode = 'static';
      wrap.cursor = 'pointer';
      wrap.hitArea = new PIXI.Rectangle(-tabW / 2, -tabH / 2, tabW, tabH);
      attachStorybookPressScale(wrap, 1);
      wrap.on('pointertap', () => {
        if (this.activeTab === id) return;
        AudioManager.playButtonSound();
        this.activeTab = id;
        this.renderModal();
      });
      return wrap;
    };

    row.addChild(
      buildTab('checkin', '七日签到', -160, checkinDot),
      buildTab('quests', '每日目标', 0, questDot),
      buildTab('adMilestone', '观影豪礼', 160, adDot),
    );
    return row;
  }

  /**
   * 页签 1：七日签到 —— 3×2 手绘陶瓷大卡 + 第 7 天鎏金绸带大奖 + 主焦「双倍领取」& 体面「普通领取」
   */
  private buildCheckInTabContent(
    parent: PIXI.Container,
    summary: DailyActivitySummary,
    hasQuestClaimable: boolean,
    hasAdMilestoneClaimable: boolean,
  ): void {
    const cellW = 152;
    const cellH = 148;
    const gapX = 12;
    const gapY = 10;
    const gridTopY = -216;

    for (let i = 0; i < 6; i += 1) {
      const dayView = summary.checkInDays[i]!;
      const col = i % 3;
      const row = Math.floor(i / 3);
      const x = (col - 1) * (cellW + gapX);
      const y = gridTopY + row * (cellH + gapY) + cellH / 2;
      const card = this.createCheckInTile(dayView, cellW, cellH);
      card.position.set(x, y);
      parent.addChild(card);
    }

    // 第 7 天鎏金大奖绸带横幅
    const day7View = summary.checkInDays[6]!;
    const day7 = this.createDay7GrandRibbon(day7View, 488, 108);
    day7.position.set(0, 158);
    parent.addChild(day7);

    // 底部主动决策转化区：主焦全宽金色「双倍领取」 + 下方体面克制「普通领取」
    const ctaY = 262;
    const todayCheckInDef = summary.checkInDays[summary.currentCycleDay - 1];
    const todayHasTicket = Boolean(todayCheckInDef?.rewards.some((r) => r.kind === 'universalTicket'));
    const todayHasTokens = Boolean(todayCheckInDef?.rewards.some((r) => r.kind === 'starTokens'));
    if (summary.canCheckInToday) {
      this.trackAdEntryOnce(`checkin_direct_${summary.currentCycleDay}`, 'daily_checkin_double', {
        day: summary.currentCycleDay,
        mode: 'direct',
      });
      const directLabel = todayHasTicket
        ? (todayHasTokens ? '金币果徽翻倍领' : '金币翻倍领好礼')
        : '双倍领取今日好礼';
      const doubleCta = createStorybookCtaPill(
        directLabel,
        344,
        74,
        'orange',
        () => {
          void this.handleClaimCheckInDouble();
        },
        { fontSize: 25, leftIcon: createStorybookVideoIcon(0.9) },
      );
      doubleCta.position.set(0, ctaY);
      parent.addChild(doubleCta);
      this.pulseTargets.push(doubleCta);

      const normalLink = this.createSubtleTextLink('普通领取 ›', () => {
        this.handleClaimCheckIn();
      });
      normalLink.position.set(0, ctaY + 58);
      parent.addChild(normalLink);
    } else if (summary.canDoubleTodayCheckIn) {
      this.trackAdEntryOnce(`checkin_catchup_${summary.currentCycleDay}`, 'daily_checkin_double', {
        day: summary.currentCycleDay,
        mode: 'catchup',
      });
      const catchupLabel = todayHasTicket
        ? (todayHasTokens ? '看视频补领金币果徽' : '看视频补领双倍金币')
        : '看视频补领双倍好礼';
      const catchupCta = createStorybookCtaPill(
        catchupLabel,
        344,
        74,
        'orange',
        () => {
          void this.handleClaimCheckInDouble();
        },
        { fontSize: 24, leftIcon: createStorybookVideoIcon(0.9) },
      );
      catchupCta.position.set(0, ctaY);
      parent.addChild(catchupCta);
      this.pulseTargets.push(catchupCta);

      if (hasAdMilestoneClaimable || hasQuestClaimable) {
        const nextLink = this.createSubtleTextLink(
          hasAdMilestoneClaimable ? '去领观影豪礼宝箱 ›' : '去领今日目标奖励 ›',
          () => {
            AudioManager.playButtonSound();
            this.activeTab = hasAdMilestoneClaimable ? 'adMilestone' : 'quests';
            this.renderModal();
          },
        );
        nextLink.position.set(0, ctaY + 58);
        parent.addChild(nextLink);
      } else {
        const doneHint = new PIXI.Text('今日已签 · 明日继续', {
          fontFamily: FONT_FAMILY,
          fontSize: 18,
          fill: 0x996840,
          fontWeight: '800',
        });
        doneHint.anchor.set(0.5);
        doneHint.resolution = 2;
        doneHint.position.set(0, ctaY + 56);
        parent.addChild(doneHint);
      }
    } else if (hasAdMilestoneClaimable) {
      const goAdCta = this.createBigGreenCta('去领观影豪礼', 316, 80, () => {
        AudioManager.playButtonSound();
        this.activeTab = 'adMilestone';
        this.renderModal();
      });
      goAdCta.position.set(0, ctaY + 20);
      parent.addChild(goAdCta);
      this.pulseTargets.push(goAdCta);
    } else if (hasQuestClaimable) {
      const goQuestCta = this.createBigGreenCta('领今日目标奖励', 316, 80, () => {
        AudioManager.playButtonSound();
        this.activeTab = 'quests';
        this.renderModal();
      });
      goQuestCta.position.set(0, ctaY + 20);
      parent.addChild(goQuestCta);
      this.pulseTargets.push(goQuestCta);
    } else {
      const donePill = new PIXI.Container();
      donePill.position.set(0, ctaY + 20);
      const tex = getDailyV2Tex('tabInactive');
      if (tex) {
        const sp = new PIXI.Sprite(tex);
        sp.anchor.set(0.5);
        sp.width = 286;
        sp.height = 64;
        donePill.addChild(sp);
      }
      const txt = new PIXI.Text('今日已双倍签 · 明日继续', {
        fontFamily: FONT_FAMILY,
        fontSize: 21,
        fill: 0x7c4b24,
        fontWeight: '900',
      });
      txt.anchor.set(0.5);
      txt.resolution = 2;
      donePill.addChild(txt);
      parent.addChild(donePill);
    }
  }

  private createCheckInTile(dayView: CheckInDayView, w: number, h: number): PIXI.Container {
    const root = new PIXI.Container();
    const isClaimable = dayView.status === 'claimable';
    const isClaimed = dayView.status === 'claimed';

    // 今日可签柔和暖光晕
    if (isClaimable) {
      const glow = createSoftWarmAuraSprite(Math.max(w, h) * 1.18, 0xffd04a, 0.55);
      root.addChild(glow);
    }

    // 专属手绘 3 态瓷砖卡（零 drawRoundedRect！）
    const cardTex = getDailyV2Tex(isClaimable ? 'cardActive' : isClaimed ? 'cardClaimed' : 'cardNormal');
    if (cardTex) {
      const sp = new PIXI.Sprite(cardTex);
      sp.anchor.set(0.5);
      sp.width = w;
      sp.height = h;
      root.addChild(sp);
    } else {
      const g = new PIXI.Graphics();
      g.beginFill(isClaimable ? 0xffe99c : isClaimed ? 0xe8e0cf : 0xfffcf4, 1);
      g.drawRoundedRect(-w / 2, -h / 2, w, h, 16);
      g.endFill();
      root.addChild(g);
    }

    // 顶部极简日期标签（只写「第X天」，绝不堆砌废字！）
    const dayTxt = new PIXI.Text(`第${dayView.day}天`, {
      fontFamily: FONT_FAMILY,
      fontSize: 19,
      fill: isClaimable ? 0xfffef6 : isClaimed ? 0x6b6457 : 0x6b3a16,
      fontWeight: '900',
      stroke: 0x7a2e08,
      strokeThickness: isClaimable ? 3.5 : 0,
      lineJoin: 'round',
    });
    dayTxt.anchor.set(0.5);
    dayTxt.resolution = 2;
    dayTxt.position.set(0, -h / 2 + 19);
    root.addChild(dayTxt);

    // 中心 100% 图形化奖励展台（单件超大展示；多件并排或错落成束，配粗体 ×N 重点数字！）
    const rewardCluster = this.createRewardCluster(dayView.rewards, w - 16, h - 46);
    rewardCluster.position.set(0, 14);
    rewardCluster.alpha = isClaimed ? 0.5 : 1;
    root.addChild(rewardCluster);

    // 已签盖上手绘翡翠对勾印章（零「已签到」碎字！）
    if (isClaimed) {
      const seal = this.createCheckSeal(62);
      seal.position.set(0, 14);
      seal.rotation = -0.14;
      root.addChild(seal);
    }

    if (isClaimable) {
      root.eventMode = 'static';
      root.cursor = 'pointer';
      root.hitArea = new PIXI.Rectangle(-w / 2, -h / 2, w, h);
      attachStorybookPressScale(root, 1);
      root.on('pointertap', () => this.handleClaimCheckIn());
    }

    return root;
  }

  /**
   * 图形化奖励簇渲染器：彻底替代小字长句，按 1 / 2 / 3 件自动排版大图标 + 粗体 ×N！
   */
  private createRewardCluster(
    rewards: readonly DailyActivityRewardItem[],
    maxW: number,
    _maxH: number,
  ): PIXI.Container {
    const wrap = new PIXI.Container();
    const count = rewards.length;

    if (count === 1) {
      const item = rewards[0]!;
      const icon = this.createRewardIcon(item, 66);
      icon.position.set(0, -10);
      const qty = this.createQtyLabel(`×${item.count}`, 25, item.kind === 'coins');
      qty.position.set(0, 36);
      wrap.addChild(icon, qty);
      return wrap;
    }

    if (count === 2) {
      const spacing = Math.min(62, maxW * 0.46);
      rewards.forEach((item, idx) => {
        const cx = (idx === 0 ? -0.5 : 0.5) * spacing;
        const icon = this.createRewardIcon(item, 52);
        icon.position.set(cx, -8);
        const qty = this.createQtyLabel(`×${item.count}`, 20, item.kind === 'coins');
        qty.position.set(cx, 32);
        wrap.addChild(icon, qty);
      });
      return wrap;
    }

    // 3 件礼包：舒展品字排布，图标与 ×N 数字零挤压重叠
    const positions = [
      { x: -38, y: -15 },
      { x: 38, y: -15 },
      { x: 0, y: 28 },
    ];
    rewards.slice(0, 3).forEach((item, idx) => {
      const pos = positions[idx]!;
      const icon = this.createRewardIcon(item, 42);
      icon.position.set(pos.x, pos.y);
      const qty = this.createQtyLabel(`×${item.count}`, 16, item.kind === 'coins');
      qty.position.set(pos.x + 16, pos.y + 16);
      wrap.addChild(icon, qty);
    });
    return wrap;
  }

  private createDay7GrandRibbon(dayView: CheckInDayView, w: number, h: number): PIXI.Container {
    const root = new PIXI.Container();
    const isClaimable = dayView.status === 'claimable';
    const isClaimed = dayView.status === 'claimed';

    if (isClaimable) {
      const glow = createSoftWarmAuraSprite(w * 0.85, 0xffd54a, 0.45);
      glow.scale.set(1.2, 0.42);
      root.addChild(glow);
    }

    const tex = getDailyV2Tex('day7Banner');
    if (tex) {
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5);
      sp.width = w;
      sp.height = h;
      if (isClaimed) sp.alpha = 0.72;
      root.addChild(sp);
    }

    // 左侧强视觉焦点：避让左端红绸尾端，落稳在鎏金横幅洁净区
    const leftTitle = new PIXI.Text('第7天', {
      fontFamily: FONT_FAMILY,
      fontSize: 24,
      fill: 0xfffef4,
      fontWeight: '900',
      stroke: 0x8a2c0c,
      strokeThickness: 5.5,
      lineJoin: 'round',
    });
    leftTitle.anchor.set(0.5);
    leftTitle.resolution = 2;
    leftTitle.position.set(-w / 2 + 122, -16);

    const leftSub = new PIXI.Text('超级大奖', {
      fontFamily: FONT_FAMILY,
      fontSize: 21,
      fill: 0xb8350e,
      fontWeight: '900',
      stroke: 0xfff7dc,
      strokeThickness: 4,
      lineJoin: 'round',
    });
    leftSub.anchor.set(0.5);
    leftSub.resolution = 2;
    leftSub.position.set(-w / 2 + 122, 18);
    root.addChild(leftTitle, leftSub);

    // 右侧直接排布全部 4 个真实大奖励图标 + 粗体 ×N（零圆框、零说明文字！）
    const startX = -w / 2 + 212;
    const stepX = 72;
    dayView.rewards.slice(0, 4).forEach((item, idx) => {
      const rx = startX + idx * stepX;
      const icon = this.createRewardIcon(item, 56);
      icon.position.set(rx, -10);
      icon.alpha = isClaimed ? 0.55 : 1;
      const qty = this.createQtyLabel(`×${item.count}`, 21, item.kind === 'coins');
      qty.position.set(rx, 30);
      qty.alpha = isClaimed ? 0.6 : 1;
      root.addChild(icon, qty);
    });

    if (isClaimed) {
      const seal = this.createCheckSeal(68);
      seal.position.set(w / 2 - 58, 0);
      seal.rotation = -0.12;
      root.addChild(seal);
    } else if (isClaimable) {
      root.eventMode = 'static';
      root.cursor = 'pointer';
      root.hitArea = new PIXI.Rectangle(-w / 2, -h / 2, w, h);
      attachStorybookPressScale(root, 1);
      root.on('pointertap', () => this.handleClaimCheckIn());
    }

    return root;
  }

  /**
   * 页签 2：每日目标 —— 顶部鎏金全勤宝箱丝带 + 3 条极简手绘任务带（零重框、零长句、图标先导）
   */
  private buildQuestsTabContent(parent: PIXI.Container, summary: DailyActivitySummary): void {
    // 1. 顶部全勤宝箱总览横幅
    const chestBanner = this.createAllClearChestBanner(summary, 488, 114);
    chestBanner.position.set(0, -148);
    parent.addChild(chestBanner);

    // 2. 三条极简手绘暖奶任务横带
    const rowW = 482;
    const rowH = 104;
    const rowGap = 16;
    const firstRowY = -20;
    summary.quests.forEach((quest, idx) => {
      const row = this.createCleanQuestStrip(quest, rowW, rowH);
      row.position.set(0, firstRowY + idx * (rowH + rowGap));
      parent.addChild(row);
    });

    // 底部安静刷新提示（极低存在感，不抢焦点）
    const foot = new PIXI.Text('每日 00:00 重置目标', {
      fontFamily: FONT_FAMILY,
      fontSize: 16,
      fill: 0xa3784e,
      fontWeight: '800',
    });
    foot.anchor.set(0.5);
    foot.resolution = 2;
    foot.position.set(0, 308);
    parent.addChild(foot);
  }

  private createAllClearChestBanner(summary: DailyActivitySummary, w: number, h: number): PIXI.Container {
    const root = new PIXI.Container();
    const claimable = summary.allClearChestClaimable;
    const claimed = summary.allClearChestClaimed;

    const tex = getDailyV2Tex('day7Banner');
    if (tex) {
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5);
      sp.width = w;
      sp.height = h;
      if (claimed) sp.alpha = 0.72;
      root.addChild(sp);
    }

    // 左侧手绘大宝箱图标（稳嵌鎏金区内部，不压左端红绸折角）
    const chestTex = getStorybookTexture('dailyChestIcon');
    if (chestTex) {
      const chest = new PIXI.Sprite(chestTex);
      chest.anchor.set(0.5);
      chest.scale.set(70 / Math.max(chestTex.width, chestTex.height));
      chest.position.set(-w / 2 + 104, -2);
      if (claimable) {
        const aura = createSoftWarmAuraSprite(104, 0xffe466, 0.7);
        aura.position.copyFrom(chest.position);
        root.addChild(aura);
        this.pulseTargets.push(chest);
      }
      root.addChild(chest);
    }

    // 中间：粗体「全勤宝箱 0/3」 + 3 颗进度圆珠（一眼看懂！）
    const title = new PIXI.Text(`全勤宝箱  ${summary.completedQuestCount}/${summary.totalQuestCount}`, {
      fontFamily: FONT_FAMILY,
      fontSize: 22,
      fill: 0x632d0e,
      fontWeight: '900',
      stroke: 0xfff8e0,
      strokeThickness: 3.5,
      lineJoin: 'round',
    });
    title.anchor.set(0, 0.5);
    title.resolution = 2;
    title.position.set(-w / 2 + 150, -16);
    root.addChild(title);

    const pips = new PIXI.Graphics();
    const pipW = 44;
    const pipH = 12;
    for (let i = 0; i < summary.totalQuestCount; i += 1) {
      const px = -w / 2 + 150 + i * (pipW + 8);
      const py = 14;
      const done = i < summary.completedQuestCount;
      pips.beginFill(done ? 0x54c23e : 0xdcb87c, 1);
      pips.lineStyle(2, 0x733b14, 0.65);
      pips.drawRoundedRect(px, py, pipW, pipH, pipH / 2);
      pips.endFill();
    }
    root.addChild(pips);

    // 右侧：可领出按钮 / 已领盖绿章 / 未满直接展示宝箱双奖励大图标！
    if (claimable) {
      const btn = createStorybookButton('领宝箱', 118, 54, 'orange', 22);
      btn.position.set(w / 2 - 80, 0);
      btn.on('pointertap', () => {
        AudioManager.playBadgeUnlockSound();
        const res = claimDailyAllClearChest();
        if (res.ok) {
          this.showToast(res.summaryLabel);
          this.callbacks.onRewardClaimed?.(res.coinsGranted, res.summaryLabel);
          this.renderModal();
        }
      });
      root.addChild(btn);
      this.pulseTargets.push(btn);
    } else if (claimed) {
      const seal = this.createCheckSeal(66);
      seal.position.set(w / 2 - 64, 0);
      seal.rotation = -0.14;
      root.addChild(seal);
    } else {
      DAILY_ALL_CLEAR_CHEST_REWARDS.forEach((item, idx) => {
        const rx = w / 2 - 116 + idx * 62;
        const ic = this.createRewardIcon(item, 48);
        ic.position.set(rx, -10);
        const qty = this.createQtyLabel(`×${item.count}`, 19, item.kind === 'coins');
        qty.position.set(rx, 26);
        root.addChild(ic, qty);
      });
    }

    return root;
  }

  private createCleanQuestStrip(quest: DailyQuestView, w: number, h: number): PIXI.Container {
    const root = new PIXI.Container();

    // 轻盈暖奶手绘横带（无厚重黑棕方框！）
    const stripTex = getDailyV2Tex('questStrip');
    if (stripTex) {
      const sp = new PIXI.Sprite(stripTex);
      sp.anchor.set(0.5);
      sp.width = w;
      sp.height = h;
      if (quest.claimable) {
        sp.tint = 0xfff0b8;
      } else if (quest.claimed) {
        sp.alpha = 0.72;
      }
      root.addChild(sp);
    }

    // 左侧：直接展示真实奖励大图标 + 粗体 ×N（彻底去掉圆框与奖励文字！）
    const rewardX = -w / 2 + 56;
    if (quest.rewards.length === 1) {
      const item = quest.rewards[0]!;
      const ic = this.createRewardIcon(item, 56);
      ic.position.set(rewardX, -10);
      const qty = this.createQtyLabel(`×${item.count}`, 21, item.kind === 'coins');
      qty.position.set(rewardX, 27);
      root.addChild(ic, qty);
    } else {
      quest.rewards.slice(0, 2).forEach((item, idx) => {
        const rx = rewardX + (idx === 0 ? -24 : 24);
        const ic = this.createRewardIcon(item, 44);
        ic.position.set(rx, -10);
        const qty = this.createQtyLabel(`×${item.count}`, 18, item.kind === 'coins');
        qty.position.set(rx, 24);
        root.addChild(ic, qty);
      });
    }

    // 中部：仅 1 行大字重点目标 + 1 条饱满进度条（删净冗余标题与啰嗦长描述！）
    const textLeft = -w / 2 + 116;
    const goalText = new PIXI.Text(QUEST_CONCISE_GOAL[quest.id] ?? quest.title, {
      fontFamily: FONT_FAMILY,
      fontSize: 21,
      fill: 0x522a12,
      fontWeight: '900',
    });
    goalText.anchor.set(0, 0.5);
    goalText.resolution = 2;
    goalText.position.set(textLeft, -18);
    root.addChild(goalText);

    const barW = 168;
    const barH = 18;
    const barY = 18;
    const ratio = Math.min(1, quest.progress / Math.max(1, quest.target));
    const barG = new PIXI.Graphics();
    barG.beginFill(0xe9d4b0, 1);
    barG.drawRoundedRect(textLeft, barY - barH / 2, barW, barH, barH / 2);
    barG.endFill();
    if (ratio > 0) {
      const fw = Math.max(barH - 2, (barW - 4) * ratio);
      barG.beginFill(quest.completed ? 0x52c23e : 0xff9b24, 1);
      barG.drawRoundedRect(textLeft + 2, barY - barH / 2 + 2, fw, barH - 4, (barH - 4) / 2);
      barG.endFill();
    }
    root.addChild(barG);

    const progTxt = new PIXI.Text(`${quest.progress}/${quest.target}`, {
      fontFamily: FONT_FAMILY,
      fontSize: 17,
      fill: 0x7a4822,
      fontWeight: '900',
    });
    progTxt.anchor.set(0, 0.5);
    progTxt.resolution = 2;
    progTxt.position.set(textLeft + barW + 8, barY);
    root.addChild(progTxt);

    // 右侧：行动钮 / 已领手绘绿章
    const btnX = w / 2 - 68;
    if (quest.claimable) {
      const btn = createStorybookButton('领取', 106, 50, 'orange', 21);
      btn.position.set(btnX, 0);
      btn.on('pointertap', () => this.handleClaimQuest(quest.id));
      root.addChild(btn);
      this.pulseTargets.push(btn);
    } else if (quest.claimed) {
      const seal = this.createCheckSeal(56);
      seal.position.set(btnX, 0);
      seal.rotation = -0.14;
      root.addChild(seal);
    } else {
      const goBtn = createStorybookButton('去完成', 106, 50, 'green', 20);
      goBtn.position.set(btnX, 0);
      goBtn.on('pointertap', () => {
        AudioManager.playButtonSound();
        this.close();
        this.callbacks.onJumpToMode?.(quest.jumpTarget);
      });
      root.addChild(goBtn);
    }

    return root;
  }

  private createBigGreenCta(label: string, w: number, h: number, onTap: () => void): PIXI.Container {
    const wrap = new PIXI.Container();
    const tex = getDailyV2Tex('ctaGreen');
    if (tex) {
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5);
      sp.width = w;
      sp.height = h;
      wrap.addChild(sp);
    } else {
      const g = new PIXI.Graphics();
      g.beginFill(0x46bd2d, 1);
      g.drawRoundedRect(-w / 2, -h / 2, w, h, h / 2);
      g.endFill();
      wrap.addChild(g);
    }

    const txt = new PIXI.Text(label, {
      fontFamily: FONT_FAMILY,
      fontSize: 30,
      fill: 0xfffef8,
      fontWeight: '900',
      stroke: 0x1e5c10,
      strokeThickness: 6.5,
      lineJoin: 'round',
    });
    txt.anchor.set(0.5);
    txt.resolution = 2;
    txt.position.set(0, -3);
    wrap.addChild(txt);

    wrap.eventMode = 'static';
    wrap.cursor = 'pointer';
    wrap.hitArea = new PIXI.Rectangle(-w / 2, -h / 2, w, h);
    attachStorybookPressScale(wrap, 1);
    wrap.on('pointertap', onTap);
    return wrap;
  }

  private createCheckSeal(size: number): PIXI.Container {
    const wrap = new PIXI.Container();
    const tex = getDailyV2Tex('sealCheck');
    if (tex) {
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5);
      sp.width = size;
      sp.height = size;
      wrap.addChild(sp);
    } else {
      const g = new PIXI.Graphics();
      g.beginFill(0x49c144, 1);
      g.drawCircle(0, 0, size / 2);
      g.endFill();
      wrap.addChild(g);
    }
    return wrap;
  }

  private createRewardIcon(item: DailyActivityRewardItem, size: number): PIXI.Container {
    return createRewardIconNode(item, size, () => createCoinIcon(Math.round(size * 0.48)));
  }

  private createQtyLabel(text: string, fontSize: number, isGold: boolean): PIXI.Text {
    const t = new PIXI.Text(text, {
      fontFamily: FONT_FAMILY,
      fontSize,
      fill: isGold ? 0xffe85c : 0xfffef6,
      fontWeight: '900',
      stroke: isGold ? 0x6e310a : 0x522a12,
      strokeThickness: Math.max(4, Math.round(fontSize * 0.24)),
      lineJoin: 'round',
    });
    t.anchor.set(0.5);
    t.resolution = 2;
    return t;
  }

  /**
   * 页签 3：观影豪礼 —— 全游任意看视频均累计的 1 / 3 / 6 / 10 四档每日宝箱
   */
  private buildAdMilestoneTabContent(parent: PIXI.Container, summary: DailyAdMilestoneSummary): void {
    if (summary.viewsToday < summary.maxViews) {
      this.trackAdEntryOnce('welfare_ad_milestone_watch', 'welfare_ad_milestone_watch', {
        views_today: summary.viewsToday,
      });
    }

    // 1. 顶部观影总览横幅
    const banner = new PIXI.Container();
    banner.position.set(0, -158);
    const bw = 488;
    const bh = 104;
    const bTex = getDailyV2Tex('day7Banner');
    if (bTex) {
      const sp = new PIXI.Sprite(bTex);
      sp.anchor.set(0.5);
      sp.width = bw;
      sp.height = bh;
      banner.addChild(sp);
    }

    const chestTex = getStorybookTexture('dailyChestIcon');
    if (chestTex) {
      const chest = new PIXI.Sprite(chestTex);
      chest.anchor.set(0.5);
      chest.scale.set(64 / Math.max(chestTex.width, chestTex.height));
      chest.position.set(-bw / 2 + 100, -2);
      banner.addChild(chest);
    }

    const bTitle = new PIXI.Text(`今日观影  ${summary.viewsToday}/${summary.maxViews}`, {
      fontFamily: FONT_FAMILY,
      fontSize: 22,
      fill: 0x632d0e,
      fontWeight: '900',
      stroke: 0xfff8e0,
      strokeThickness: 3.5,
      lineJoin: 'round',
    });
    bTitle.anchor.set(0, 0.5);
    bTitle.resolution = 2;
    bTitle.position.set(-bw / 2 + 144, -16);
    banner.addChild(bTitle);

    const bSub = new PIXI.Text('全游看视频均自动计入', {
      fontFamily: FONT_FAMILY,
      fontSize: 15,
      fill: 0x8d4c1c,
      fontWeight: '800',
    });
    bSub.anchor.set(0, 0.5);
    bSub.resolution = 2;
    bSub.position.set(-bw / 2 + 144, 15);
    banner.addChild(bSub);

    if (summary.viewsToday < summary.maxViews) {
      const watchBtn = createStorybookCtaPill(
        '看视频 +1',
        136,
        50,
        'orange',
        () => {
          void this.handleWatchAdForMilestone();
        },
        { fontSize: 18, leftIcon: createStorybookVideoIcon(0.68) },
      );
      watchBtn.position.set(bw / 2 - 86, 0);
      banner.addChild(watchBtn);
    } else {
      const seal = this.createCheckSeal(60);
      seal.position.set(bw / 2 - 64, 0);
      seal.rotation = -0.14;
      banner.addChild(seal);
    }
    parent.addChild(banner);

    // 2. 四档手绘暖奶横带（1 / 3 / 6 / 10 次）
    const rowW = 482;
    const rowH = 86;
    const rowGap = 10;
    const firstRowY = -44;
    summary.tiers.forEach((tier, idx) => {
      const row = this.createAdMilestoneStrip(tier, summary.viewsToday, rowW, rowH);
      row.position.set(0, firstRowY + idx * (rowH + rowGap));
      parent.addChild(row);
    });

    const foot = new PIXI.Text('每日 00:00 重置观影宝箱', {
      fontFamily: FONT_FAMILY,
      fontSize: 15,
      fill: 0xa3784e,
      fontWeight: '800',
    });
    foot.anchor.set(0.5);
    foot.resolution = 2;
    foot.position.set(0, 326);
    parent.addChild(foot);
  }

  private createAdMilestoneStrip(
    tier: DailyAdMilestoneTierView,
    viewsToday: number,
    w: number,
    h: number,
  ): PIXI.Container {
    const root = new PIXI.Container();
    const stripTex = getDailyV2Tex('questStrip');
    if (stripTex) {
      const sp = new PIXI.Sprite(stripTex);
      sp.anchor.set(0.5);
      sp.width = w;
      sp.height = h;
      if (tier.status === 'claimable') sp.tint = 0xfff0b8;
      else if (tier.status === 'claimed') sp.alpha = 0.72;
      root.addChild(sp);
    }

    // 左侧：档位与进度条
    const leftX = -w / 2 + 22;
    const label = new PIXI.Text(`看满 ${tier.requiredViews} 次`, {
      fontFamily: FONT_FAMILY,
      fontSize: 20,
      fill: 0x522a12,
      fontWeight: '900',
    });
    label.anchor.set(0, 0.5);
    label.resolution = 2;
    label.position.set(leftX, -15);
    root.addChild(label);

    const cur = Math.min(tier.requiredViews, viewsToday);
    const barW = 94;
    const barH = 13;
    const barY = 15;
    const barG = new PIXI.Graphics();
    barG.beginFill(0xe9d4b0, 1);
    barG.drawRoundedRect(leftX, barY - barH / 2, barW, barH, barH / 2);
    barG.endFill();
    if (cur > 0) {
      const fw = Math.max(barH, (barW - 2) * (cur / tier.requiredViews));
      barG.beginFill(tier.status === 'locked' ? 0xff9b24 : 0x52c23e, 1);
      barG.drawRoundedRect(leftX + 1, barY - barH / 2 + 1, fw, barH - 2, (barH - 2) / 2);
      barG.endFill();
    }
    root.addChild(barG);

    const progTxt = new PIXI.Text(`${cur}/${tier.requiredViews}`, {
      fontFamily: FONT_FAMILY,
      fontSize: 15,
      fill: 0x7a4822,
      fontWeight: '900',
    });
    progTxt.anchor.set(0, 0.5);
    progTxt.resolution = 2;
    progTxt.position.set(leftX + barW + 6, barY);
    root.addChild(progTxt);

    // 中间：纯图形奖励大图标 + 粗体 ×N
    const items: DailyActivityRewardItem[] = [];
    if (tier.coins > 0) items.push({ kind: 'coins', count: tier.coins });
    if (tier.starTokens > 0) items.push({ kind: 'starTokens', count: tier.starTokens });
    if (tier.tickets > 0) items.push({ kind: 'universalTicket', count: tier.tickets });
    const startX = items.length >= 3 ? -22 : -2;
    const stepX = items.length >= 3 ? 52 : 64;
    items.forEach((item, idx) => {
      const rx = startX + idx * stepX;
      const sz = items.length >= 3 ? 38 : 46;
      const ic = this.createRewardIcon(item, sz);
      ic.position.set(rx, -10);
      ic.alpha = tier.status === 'claimed' ? 0.55 : 1;
      const qty = this.createQtyLabel(`×${item.count}`, items.length >= 3 ? 16 : 19, item.kind === 'coins');
      qty.position.set(rx, 24);
      qty.alpha = tier.status === 'claimed' ? 0.6 : 1;
      root.addChild(ic, qty);
    });

    // 右侧：行动钮 / 已领章
    const btnX = w / 2 - 64;
    if (tier.status === 'claimable') {
      const btn = createStorybookButton('领宝箱', 106, 48, 'orange', 20);
      btn.position.set(btnX, 0);
      btn.on('pointertap', () => this.handleClaimAdMilestone(tier.id));
      root.addChild(btn);
      this.pulseTargets.push(btn);
    } else if (tier.status === 'claimed') {
      const seal = this.createCheckSeal(54);
      seal.position.set(btnX, 0);
      seal.rotation = -0.14;
      root.addChild(seal);
    } else {
      const goBtn = createStorybookCtaPill(
        '去观看',
        106,
        46,
        'green',
        () => {
          void this.handleWatchAdForMilestone();
        },
        { fontSize: 17, leftIcon: createStorybookVideoIcon(0.62) },
      );
      goBtn.position.set(btnX, 0);
      root.addChild(goBtn);
    }

    return root;
  }

  private createSubtleTextLink(label: string, onTap: () => void): PIXI.Container {
    const wrap = new PIXI.Container();
    const txt = new PIXI.Text(label, {
      fontFamily: FONT_FAMILY,
      fontSize: 20,
      fill: 0x7c4b24,
      fontWeight: '900',
    });
    txt.anchor.set(0.5);
    txt.resolution = 2;
    const ul = new PIXI.Graphics();
    ul.lineStyle(2, 0x9c6533, 0.55);
    ul.moveTo(-txt.width * 0.48, 13);
    ul.lineTo(txt.width * 0.48, 13);
    wrap.addChild(txt, ul);
    wrap.eventMode = 'static';
    wrap.cursor = 'pointer';
    wrap.hitArea = new PIXI.Rectangle(-120, -22, 240, 44);
    attachStorybookPressScale(wrap, 1);
    wrap.on('pointertap', onTap);
    return wrap;
  }

  private async handleClaimCheckInDouble(): Promise<void> {
    if (this.adBusy) return;
    this.adBusy = true;
    try {
      const summary = getDailyActivitySummary();
      const res = await showRewardedAd({
        scene: 'daily_checkin_double',
        extra: { day: summary.currentCycleDay },
      });
      if (res !== 'completed' && res !== 'unavailable') {
        this.showToast(res === 'skipped' ? '看完视频即可领双倍好礼' : '视频暂不可用，可先普通领取');
        return;
      }
      if (res === 'unavailable') {
        recordDailyAdMilestoneView();
      }
      AudioManager.playBadgeUnlockSound();
      const grant = claimTodayCheckInDouble();
      if (!grant.ok) {
        this.showToast('今日双倍好礼已领取');
        return;
      }
      this.showToast(grant.summaryLabel);
      this.callbacks.onRewardClaimed?.(grant.coinsGranted, grant.summaryLabel);
      this.renderModal();
    } finally {
      this.adBusy = false;
    }
  }

  private async handleWatchAdForMilestone(): Promise<void> {
    if (this.adBusy) return;
    this.adBusy = true;
    try {
      const before = getDailyAdMilestoneSummary();
      const res = await showRewardedAd({
        scene: 'welfare_ad_milestone_watch',
        extra: { views_today: before.viewsToday },
      });
      if (res !== 'completed' && res !== 'unavailable') {
        this.showToast(res === 'skipped' ? '看完视频才计入观影进度哦' : '视频暂不可用，请稍后再试');
        return;
      }
      if (res === 'unavailable') {
        recordDailyAdMilestoneView();
      }
      const after = getDailyAdMilestoneSummary();
      AudioManager.playBadgeUnlockSound();
      this.showToast(
        after.claimableCount > 0
          ? `观影 +1！${after.firstClaimableTier?.title ?? '新宝箱'}已可开启`
          : `观影进度 ${after.viewsToday}/${after.maxViews}`,
      );
      this.callbacks.onRewardClaimed?.(0, '');
      this.renderModal();
    } finally {
      this.adBusy = false;
    }
  }

  private handleClaimAdMilestone(tierId: string): void {
    AudioManager.playBadgeUnlockSound();
    const res = claimDailyAdMilestoneTier(tierId);
    if (!res.ok) return;
    this.showToast(res.summaryLabel);
    this.callbacks.onRewardClaimed?.(res.coinsGranted, res.summaryLabel);
    this.renderModal();
  }

  private handleClaimCheckIn(): void {
    AudioManager.playBadgeUnlockSound();
    const dayNum = getDailyActivitySummary().currentCycleDay;
    const res = claimTodayCheckIn();
    if (!res.ok) {
      this.showToast('今日已签到，明天再来哦~');
      return;
    }
    this.showToast(`第${dayNum}天签到成功：${res.summaryLabel}`);
    this.callbacks.onRewardClaimed?.(res.coinsGranted, res.summaryLabel);
    this.renderModal();
  }

  private handleClaimQuest(id: DailyQuestId): void {
    AudioManager.playBadgeUnlockSound();
    const res = claimDailyQuest(id);
    if (!res.ok) {
      return;
    }
    this.showToast(`任务奖励：${res.summaryLabel}`);
    this.callbacks.onRewardClaimed?.(res.coinsGranted, res.summaryLabel);
    this.renderModal();
  }
}
