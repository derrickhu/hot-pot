import * as PIXI from 'pixi.js';
import { AudioManager } from '@/core/AudioManager';
import { Game } from '@/core/Game';
import type { Scene } from '@/core/SceneManager';
import { SceneManager } from '@/core/SceneManager';
import { analytics } from '@/analytics';
import { BOWL_LEVEL_COUNT } from '@/config/bowlLevels';
import {
  getMasterChallengeDef,
  getMasterTourStage,
  hasVeteranMasterTourShortcut,
  isMasterTourUnlocked,
  setPendingMasterTourOverride,
} from '@/config/masterChallenge';
import { MILK_TEA_DEMO_ENTRY_ENABLED } from '@/config/featureFlags';
import { getDailyLimitedLevelForDate } from '@/config/dailyLimitedLevels';
import {
  getBowlClearStreak,
  getBowlLevelIndex,
  getMaxUnlockedBowlBadgeLevelNumber,
  getMaxUnlockedBowlLevelIndex,
  markBowlProgressStarted,
} from '@/game/BowlProgress';
import { hasClaimableCatalogMilestone } from '@/game/CatalogRewardState';
import { getFruitShopStarSummary } from '@/game/CrossModeSynergy';
import {
  consumeLegacyTicketMigrationNotice,
  getUniversalToolTicketCount,
} from '@/game/UniversalToolTickets';
import {
  hasAnyClaimableDailyActivity,
  markDailyActivityAutoPoppedToday,
  shouldAutoPopupDailyActivityToday,
} from '@/game/DailyActivityState';
import { PersistService } from '@/core/PersistService';
import {
  claimDailyAdMilestoneTier,
  getDailyAdMilestoneSummary,
  hasClaimableDailyAdMilestone,
  recordDailyAdMilestoneView,
  toMilestoneGiftOverlayDef,
  type DailyAdMilestoneTierView,
} from '@/game/DailyAdMilestoneState';
import { getFruitSliceBestScore } from '@/game/FruitSliceProgress';
import { readMilkTeaShopProgress } from '@/game/MilkTeaShopProgress';
import {
  UNLOCK_LEVEL_WORLD_FOOD_TOUR,
  WORLD_FOOD_HOME_ICON_KEY,
  WORLD_FOOD_HOME_ICON_PATH,
} from '@/config/worldFoodTour';
import {
  getTotalWorldClears,
  getWorldHomeStatusHint,
  hasClaimableWorldMilestone,
  isWorldFoodTourUnlocked,
} from '@/game/WorldFoodTourState';
import { CoinBar, COIN_ICON_TEXTURE_KEY, COIN_ICON_TEXTURE_PATH, createCenteredDarkHudPill } from '@/gameobjects/CoinBar';
import { HomeHeroStage } from '@/gameobjects/HomeHeroStage';
import { HomeMilestoneGiftPanel } from '@/gameobjects/HomeMilestoneGiftPanel';
import { MilestoneGiftRewardOverlay } from '@/gameobjects/MilestoneGiftRewardOverlay';
import { HOME_MILESTONE_GIFT_REWARDED_AD_UNIT_ID } from '@/config/homeMilestoneGiftAssets';
import { showRewardedAd, subscribeRewardedAdComplete, trackAdEntryShow, warmupRewardedAd } from '@/utils/rewardedAd';
import { runGameplayTransition } from '@/gameobjects/GameplayTransitionOverlay';
import { preloadGachaRewardIconTextures } from '@/utils/gachaRewardIcons';
import { AccountDiagnosticOverlay } from '@/gameobjects/AccountDiagnosticOverlay';
import { CrossPromoOverlay } from '@/gameobjects/CrossPromoOverlay';
import { DailyActivityOverlay } from '@/gameobjects/DailyActivityOverlay';
import { GameClubWelfareOverlay } from '@/gameobjects/GameClubWelfareOverlay';
import { GmToolsOverlay } from '@/gameobjects/GmToolsOverlay';
import { SettingsPauseOverlay } from '@/gameobjects/SettingsPauseOverlay';
import { PublishHub } from '@/core/PublishHub';
import { setNextCatalogInitialTab } from '@/scenes/CatalogScene';
import { openLeaderboard } from '@/scenes/LeaderboardScene';
import {
  MatrixCrossPromoService,
  type MatrixCrossPromoRule,
} from '@/services/MatrixCrossPromoService';
import { RANK_BOARD_BOWL } from '@/services/RankService';
import { warmupFriendRankContext } from '@/utils/friendRanking';
import { loadGachaAssetsSubpackage } from '@/utils/loadBowlSubpackage';
import {
  createStorybookRibbonBadge,
  getStorybookModalV2Tex,
  preloadStorybookModalBoardsV2,
} from '@/utils/storybookModalBoards';
import { TextureCache } from '@/utils/TextureCache';
import { gameTopBarY } from '@/utils/gameTopBarLayout';
import {
  attachStorybookPressScale,
  createSoftWarmAuraSprite,
  createStorybookNineSlice,
  getStorybookTexture,
  preloadStorybookUiKit,
  STORYBOOK_FONT_FAMILY,
} from '@/utils/storybookUiKit';

const HOME_V2_DIR = 'subpackages/gacha_assets/assets/images/home_v2';
const GACHA_V2_DIR = 'subpackages/gacha_assets/assets/images/gacha_v2';

/** 主包保留：全景夏日果坊底图、品牌 Logo 与底栏 5 枚统一手绘图标 */
const HOME_BACKDROP_TEXTURE = 'assets/images/home_bg_summer.jpg';
const HOME_LOGO_TITLE_TEXTURE = 'assets/images/game_logo_title.png';
const HOME_CATALOG_ICON_TEXTURE = 'assets/images/home_footer_catalog_btn_v2.png';
const HOME_LEADERBOARD_ICON_TEXTURE = 'assets/images/home_footer_rank_btn_v2.png';
const HOME_GACHA_ICON_TEXTURE = 'assets/images/home_footer_gacha_btn_v2.png';
const HOME_SETTINGS_ICON_TEXTURE = 'assets/images/home_footer_settings_audio_btn_v2.png';
const HOME_WELFARE_ICON_TEXTURE = 'assets/images/home_footer_welfare_btn_v1.png';

/** 方案 B 旗舰首页专属手绘资产（存放于 gacha_assets 分包，0 KB 占用主包！） */
const HOME_V2_HERO_CTA_KEY = 'home_v2_hero_play_cta';
const HOME_V2_HERO_CTA_PATH = `${HOME_V2_DIR}/home_hero_play_cta_v2.png`;
const HOME_V2_CARD_DAILY_KEY = 'home_v2_card_daily';
const HOME_V2_CARD_DAILY_PATH = `${HOME_V2_DIR}/home_card_daily_v2.png`;
const HOME_V2_CARD_SLICE_KEY = 'home_v2_card_slice';
const HOME_V2_CARD_SLICE_PATH = `${HOME_V2_DIR}/home_card_slice_v2.png`;
const HOME_V2_CARD_TEA_KEY = 'home_v2_card_tea';
const HOME_V2_CARD_TEA_PATH = `${HOME_V2_DIR}/home_card_tea_v2.png`;
const HOME_V2_GIFT_ICON_KEY = 'home_v2_gift_icon';
const HOME_V2_GIFT_ICON_PATH = `${HOME_V2_DIR}/home_gift_icon_v2.png`;
const HOME_V2_TICKET_ICON_KEY = 'home_v2_universal_ticket';
const HOME_V2_TICKET_ICON_PATH = `${GACHA_V2_DIR}/universal_ticket_v2.png`;

/** 副玩法渐进解锁门槛（老存档已有游玩记录时自动放行；前置高留存与果茶店现金牛玩法承接买量素材） */
const UNLOCK_LEVEL_DAILY_LIMITED = 2;
const UNLOCK_LEVEL_FRUIT_SLICE = 2;
const UNLOCK_LEVEL_MILK_TEA_SHOP = 3;

const HOME_FOOTER_NAV_CELL_W = 134;
const HOME_FOOTER_NAV_CELL_H = 128;

interface AmbientMote {
  gfx: PIXI.Graphics;
  baseX: number;
  y: number;
  vy: number;
  ampX: number;
  freq: number;
  phase: number;
  baseAlpha: number;
}

interface SideModeCardRefs {
  root: PIXI.Container;
  cardShadow: PIXI.Graphics;
  bgSprite: PIXI.Sprite;
  bgFallback: PIXI.Graphics;
  ctaPillBg: PIXI.Sprite;
  ctaPillFallback: PIXI.Graphics;
  ctaTexKey: 'ctaBlue' | 'ctaOrange' | 'ctaPurple';
  ctaStrokeColor: number;
  ctaFallbackFill: number;
  unlocked: boolean;
  titleText: PIXI.Text;
  subText: PIXI.Text;
  lockVeil: PIXI.Graphics;
  badgeContainer: PIXI.Container;
  cardW: number;
  cardH: number;
}

function destroyContainerChildren(container: PIXI.Container): void {
  const children = container.removeChildren();
  for (const child of children) {
    if (!child.destroyed) {
      child.destroy({ children: true });
    }
  }
}

function drawFivePointStar(
  g: PIXI.Graphics,
  cx: number,
  cy: number,
  outerRadius: number,
  innerRadius: number,
): void {
  const step = Math.PI / 5;
  const pts: number[] = [];
  for (let i = 0; i < 10; i += 1) {
    const r = i % 2 === 0 ? outerRadius : innerRadius;
    const angle = -Math.PI / 2 + i * step;
    pts.push(cx + Math.cos(angle) * r, cy + Math.sin(angle) * r);
  }
  g.drawPolygon(pts);
}

/**
 * 方案 B 旗舰夏日果坊主城首页：
 * - L1 绝对视觉王者（黄金拇指区）：超大立体翡翠绿扫光呼吸主 CTA「开始闯关 · 第N关」；
 * - L2 活态果坊主舞台 + 3 副玩法立体木牌：阳光果坊木窗里可互动、实时戴帽的主厨小熊 + 橡木吧台实时装备鲜果大碗 + 3 张手绘木牌副玩法（每日限定 / 果切挑战 / 果茶店）；
 * - L3 对称双翼 + 顶栏身份胶囊 + 底部 5 格手绘底栏：全屏统一暖木绘本画风，配柔光尘埃与高光扫光活景。
 */
export class HomeScene implements Scene {
  readonly name = 'home';
  readonly container = new PIXI.Container();

  private readonly settingsOverlay: SettingsPauseOverlay;
  private readonly diagnosticOverlay: AccountDiagnosticOverlay;
  private readonly gmToolsOverlay: GmToolsOverlay;
  private readonly gameClubWelfareOverlay: GameClubWelfareOverlay;
  private readonly homeMilestoneGiftPanel: HomeMilestoneGiftPanel;
  private readonly milestoneGiftRewardOverlay: MilestoneGiftRewardOverlay;
  private readonly dailyActivityOverlay: DailyActivityOverlay;
  private readonly crossPromoOverlay: CrossPromoOverlay;

  private readonly bgLayer = new PIXI.Container();
  private readonly ambientLayer = new PIXI.Container();
  private readonly heroStage: HomeHeroStage;

  private readonly homeLogoRoot = new PIXI.Container();
  private readonly homeLogoSprite = new PIXI.Sprite(PIXI.Texture.EMPTY);

  private readonly homeCoinBar = new CoinBar();
  private readonly ticketPillRoot = new PIXI.Container();
  private readonly starPillRoot = new PIXI.Container();
  private readonly gmEntryRoot = new PIXI.Container();

  /** 左右对称双翼挂件：观影豪礼（左） & 签到任务（右） */
  private readonly levelMilestoneGiftRoot = new PIXI.Container();
  private readonly levelMilestoneGiftPulseRoot = new PIXI.Container();
  private readonly levelMilestoneGiftGlow = new PIXI.Container();
  private levelMilestoneGiftSprite: PIXI.Sprite | null = null;
  private levelMilestoneGiftHint!: PIXI.Text;
  private levelMilestoneGiftExclaim!: PIXI.Container;
  private unsubscribeAdComplete: (() => void) | null = null;

  private readonly dailyActivityRoot = new PIXI.Container();
  private readonly dailyActivityGlow = new PIXI.Container();
  private readonly dailyActivityIconRoot = new PIXI.Container();
  private readonly dailyActivityBadgeDot = new PIXI.Container();

  /** 独立手绘「吃遍世界」店长白日梦想象云气泡（停靠窗内右上晴空区，小云尾指向店长头顶，超大醒目！） */
  private readonly worldFoodEntryRoot = new PIXI.Container();
  private readonly worldFoodEntryPulseRoot = new PIXI.Container();
  private readonly worldFoodEntryGlow = new PIXI.Container();
  private worldFoodEntrySprite: PIXI.Sprite | null = null;
  private worldFoodEntryHint!: PIXI.Text;
  private worldFoodEntrySub!: PIXI.Text;
  private worldFoodEntryBadgeDot!: PIXI.Container;
  private worldFoodPulseActive = false;
  private worldFoodTargetW = 196;

  /** 工作室远端热更互推浮窗入口（仅当 GameOS 返回生效规则且满足关卡门槛时展示） */
  private readonly crossPromoEntryRoot = new PIXI.Container();
  private readonly crossPromoEntryContent = new PIXI.Container();
  private activeCrossPromoRule: MatrixCrossPromoRule | null = null;
  private lastCrossPromoEntrySignature = '';
  private currentWingY = 558;

  /** 3 张精致立体副玩法手绘招牌卡（每日限定 / 果切挑战 / 果茶店） */
  private readonly dailyCard: SideModeCardRefs;
  private readonly sliceCard: SideModeCardRefs;
  private readonly teaCard: SideModeCardRefs;

  /** L1 黄金拇指区唯一超大主行动 CTA */
  private readonly playEntryRoot = new PIXI.Container();
  /** 老玩家（已通 L40 尚未通 L70）专属常驻「大师巡回」橡木吧台快捷木牌（与右侧「换装 ✦」对称零遮挡） */
  private readonly veteranMasterPillRoot = new PIXI.Container();
  private readonly playCtaWrap = new PIXI.Container();
  private readonly playCtaSprite = new PIXI.Sprite(PIXI.Texture.EMPTY);
  private readonly playCtaFallback = new PIXI.Graphics();
  private readonly playCtaSheen = new PIXI.Graphics();
  private readonly playCtaSheenMask = new PIXI.Graphics();
  private readonly playCtaMainText = new PIXI.Text('开始闯关', {
    fontFamily: STORYBOOK_FONT_FAMILY,
    fontSize: 42,
    fill: 0xfffef8,
    fontWeight: '900',
    stroke: 0x1a5010,
    strokeThickness: 8,
    lineJoin: 'round',
    letterSpacing: 3,
    dropShadow: true,
    dropShadowColor: 0x133c0b,
    dropShadowAlpha: 0.45,
    dropShadowDistance: 3,
    dropShadowBlur: 2,
  });
  private readonly playCtaSubText = new PIXI.Text('第 1 关', {
    fontFamily: STORYBOOK_FONT_FAMILY,
    fontSize: 21,
    fill: 0xfff394,
    fontWeight: '900',
    stroke: 0x1a5010,
    strokeThickness: 4.5,
    lineJoin: 'round',
  });
  private playCtaW = 500;
  private playCtaH = 148;

  /** 底部 5 格手绘导航底栏 */
  private readonly footerNavBg = new PIXI.Container();
  private readonly homeFooterSlots: PIXI.Container[] = [];
  private readonly leaderboardEntryRoot = new PIXI.Container();
  private readonly gachaEntryRoot = new PIXI.Container();
  private readonly welfareEntryRoot = new PIXI.Container();
  private readonly settingsEntryRoot = new PIXI.Container();
  private readonly catalogBadgeDot = new PIXI.Container();

  private readonly ambientMotes: AmbientMote[] = [];
  private readonly pendingHomeTimers = new Set<ReturnType<typeof setTimeout>>();
  private unsubManageState: (() => void) | null = null;
  private homePreparePromise: Promise<void> | null = null;

  private clock = 0;
  private giftPulsePhase = 0;
  private giftPulseActive = false;
  private playBounceTime = 0;
  private giftAdBusy = false;
  private enteringBowl = false;
  private enteringDailyLimited = false;
  private enteringFruitSlice = false;
  private enteringGacha = false;
  private enteringMilkTeaDemo = false;
  private enteringWorldFood = false;

  constructor() {
    this.diagnosticOverlay = new AccountDiagnosticOverlay(Game.logicWidth, Game.logicHeight);
    this.gmToolsOverlay = new GmToolsOverlay(Game.logicWidth, Game.logicHeight, {
      onStateMutated: () => this.refreshHomeProgressViews(),
      onWipeReloadHome: () => this.refreshHomeProgressViews(),
    });
    this.settingsOverlay = new SettingsPauseOverlay(
      Game.logicWidth,
      Game.logicHeight,
      {
        onReplay: () => {
          void this.enterBowlWithLoading();
        },
        onHome: () => {},
        onContinue: () => {},
        onOpenDiagnostic: () => {
          this.gameClubWelfareOverlay.close();
          this.diagnosticOverlay.open();
        },
      },
      { mode: 'home' },
    );
    this.gameClubWelfareOverlay = new GameClubWelfareOverlay(Game.logicWidth, Game.logicHeight, {
      onClaimed: () => {
        this.homeCoinBar.refresh();
        this.homeCoinBar.bump();
        this.refreshTopStatusPills();
      },
    });
    this.homeMilestoneGiftPanel = new HomeMilestoneGiftPanel();
    this.milestoneGiftRewardOverlay = new MilestoneGiftRewardOverlay({
      onClose: () => {
        this.homeCoinBar.refresh();
        this.homeCoinBar.bump();
        this.refreshLevelMilestoneGiftEntry();
        this.refreshTopStatusPills();
      },
    });
    this.dailyActivityOverlay = new DailyActivityOverlay(Game.logicWidth, Game.logicHeight, {
      onRewardClaimed: (coinsGranted) => {
        this.homeCoinBar.refresh();
        if (coinsGranted > 0) {
          this.homeCoinBar.bump();
        }
        this.refreshDailyActivityEntry();
        this.refreshLevelMilestoneGiftEntry();
        this.refreshTopStatusPills();
      },
      onJumpToMode: (target) => {
        if (target === 'bowl') {
          void this.enterBowlWithLoading();
        } else if (target === 'dailyLimited') {
          void this.enterDailyLimitedWithLoading();
        } else {
          void this.enterMilkTeaDemoWithLoading();
        }
      },
    });
    this.crossPromoOverlay = new CrossPromoOverlay(Game.logicWidth, Game.logicHeight);

    this.heroStage = new HomeHeroStage({
      onOpenWardrobe: () => {
        this.gameClubWelfareOverlay.close();
        this.crossPromoOverlay.close();
        setNextCatalogInitialTab('skin');
        SceneManager.switchTo('catalog');
      },
    });

    this.dailyCard = this.createSideModeCard('每日限定', 'ctaBlue', 0x104770, 0x2f94db, () => {
      AudioManager.playButtonSound();
      void this.enterDailyLimitedWithLoading();
    });
    this.sliceCard = this.createSideModeCard('果切挑战', 'ctaOrange', 0x6e2a06, 0xeb7a1c, () => {
      AudioManager.playButtonSound();
      void this.enterFruitSliceWithLoading();
    });
    this.teaCard = this.createSideModeCard('果茶店', 'ctaPurple', 0x4e185c, 0xa84eb8, () => {
      AudioManager.playButtonSound();
      void this.enterMilkTeaDemoWithLoading();
    });

    this.build();
  }

  /** 启动时在 Loading 页内完成，确保首帧呈现即 100% 完整手绘主城 */
  async prepare(): Promise<void> {
    if (!this.homePreparePromise) {
      this.homePreparePromise = this.loadHomeAssets();
    }
    await this.homePreparePromise;
  }

  private async loadHomeAssets(): Promise<void> {
    await loadGachaAssetsSubpackage();
    await Promise.all([
      TextureCache.load('__home_bg', HOME_BACKDROP_TEXTURE),
      TextureCache.load('game_logo_title', HOME_LOGO_TITLE_TEXTURE),
      TextureCache.load('home_catalog_icon', HOME_CATALOG_ICON_TEXTURE),
      TextureCache.load('home_leaderboard_icon', HOME_LEADERBOARD_ICON_TEXTURE),
      TextureCache.load('home_gacha_icon', HOME_GACHA_ICON_TEXTURE),
      TextureCache.load('home_welfare_icon', HOME_WELFARE_ICON_TEXTURE),
      TextureCache.load('home_settings_icon', HOME_SETTINGS_ICON_TEXTURE),
      TextureCache.load(COIN_ICON_TEXTURE_KEY, COIN_ICON_TEXTURE_PATH),
      TextureCache.load(HOME_V2_HERO_CTA_KEY, HOME_V2_HERO_CTA_PATH),
      TextureCache.load(HOME_V2_CARD_DAILY_KEY, HOME_V2_CARD_DAILY_PATH),
      TextureCache.load(HOME_V2_CARD_SLICE_KEY, HOME_V2_CARD_SLICE_PATH),
      TextureCache.load(HOME_V2_CARD_TEA_KEY, HOME_V2_CARD_TEA_PATH),
      TextureCache.load(HOME_V2_GIFT_ICON_KEY, HOME_V2_GIFT_ICON_PATH),
      TextureCache.load(HOME_V2_TICKET_ICON_KEY, HOME_V2_TICKET_ICON_PATH),
      TextureCache.load(WORLD_FOOD_HOME_ICON_KEY, WORLD_FOOD_HOME_ICON_PATH),
      preloadStorybookUiKit(),
      preloadStorybookModalBoardsV2(),
      HomeHeroStage.preloadLightweightAssets(),
      GameClubWelfareOverlay.preloadTextures(),
      HomeMilestoneGiftPanel.preload(),
      preloadGachaRewardIconTextures(),
    ]);
    this.applyAllArtAndLayout();
  }

  onEnter(): void {
    this.refreshHomeProgressViews();
    this.syncGmHomeEntry();
    MatrixCrossPromoService.refresh(() => {
      if (!this.container.parent || this.container.destroyed) {
        return;
      }
      this.refreshCrossPromoEntry();
    });
    const migratedNotice = consumeLegacyTicketMigrationNotice();
    if (migratedNotice && typeof wx !== 'undefined') {
      wx.showToast?.({ title: migratedNotice, icon: 'none', duration: 2600 });
    }
    if (!this.unsubManageState) {
      this.unsubManageState = PublishHub.onManageStateChange(() => {
        this.syncGmHomeEntry();
        if (this.settingsOverlay.visible) {
          this.settingsOverlay.refreshStorybookArt();
        }
      });
    }
    this.applyAllArtAndLayout();
    this.scheduleHomeTimer(() => this.gameClubWelfareOverlay.layout(), 0);
    this.scheduleHomeTimer(() => this.gameClubWelfareOverlay.layout(), 160);
    this.scheduleHomeTimer(() => {
      // 纯新号首次进首页（尚未通关第 1 关）绝不弹出签到/福利打断，优先让玩家 1 秒直进第 1 关！
      if (
        getMaxUnlockedBowlLevelIndex() >= 1
        && shouldAutoPopupDailyActivityToday()
        && !this.homeMilestoneGiftPanel.root.visible
        && !this.settingsOverlay.visible
        && !this.crossPromoOverlay.visible
      ) {
        markDailyActivityAutoPoppedToday();
        this.openDailyActivityModal();
      }
    }, 260);
    if (!this.unsubscribeAdComplete) {
      this.unsubscribeAdComplete = subscribeRewardedAdComplete(() => {
        if (!this.container.parent || this.container.destroyed) return;
        this.refreshLevelMilestoneGiftEntry();
        this.refreshDailyActivityEntry();
        this.homeMilestoneGiftPanel.refresh();
      });
    }
    warmupFriendRankContext();
    warmupRewardedAd(HOME_MILESTONE_GIFT_REWARDED_AD_UNIT_ID);
  }

  onExit(): void {
    if (this.unsubManageState) {
      this.unsubManageState();
      this.unsubManageState = null;
    }
    if (this.unsubscribeAdComplete) {
      this.unsubscribeAdComplete();
      this.unsubscribeAdComplete = null;
    }
    this.gameClubWelfareOverlay.close();
    this.diagnosticOverlay.close();
    this.gmToolsOverlay.close();
    this.crossPromoOverlay.close();
    this.homeMilestoneGiftPanel.hide();
    this.milestoneGiftRewardOverlay.hide();
    this.dailyActivityOverlay.close();
    this.clearAllHomeTimers();
  }

  destroy(): void {
    this.onExit();
    if (!this.crossPromoOverlay.destroyed) {
      this.crossPromoOverlay.destroy({ children: true });
    }
    if (!this.container.destroyed) {
      this.container.destroy({ children: true });
    }
  }

  /** 统一活态主循环：小熊呼吸 + 碗内鲜果水波 + 阳光浮尘 + 主 CTA 周期扫光与微呼吸 + 礼包跳动 */
  update(dt: number): void {
    const safeDt = Math.min(0.05, Math.max(0.001, dt));
    this.clock += safeDt;

    // 1. 活态小熊 + 鲜果大碗主舞台
    this.heroStage.update(safeDt);

    // 2. 阳光尘埃微光粒子缓慢飘升
    const H = Game.logicHeight;
    const minY = Math.max(120, Game.safeTop + 60);
    const maxY = Math.round(H * 0.64);
    for (const m of this.ambientMotes) {
      m.y -= m.vy * safeDt;
      if (m.y < minY) {
        m.y = maxY;
      }
      const wave = Math.sin(this.clock * m.freq + m.phase);
      m.gfx.x = m.baseX + wave * m.ampX;
      m.gfx.y = m.y;
      m.gfx.alpha = m.baseAlpha * (0.55 + 0.45 * Math.sin(this.clock * 2.1 + m.phase));
    }

    // 3. L1 主行动 CTA 柔呼吸 + 锁定弹跳 + 3.2s 周期斜向高光扫光（Sheen）
    if (this.playBounceTime > 0) {
      this.playBounceTime = Math.max(0, this.playBounceTime - safeDt);
      const t = 1 - this.playBounceTime / 0.34;
      const pop = 1 + Math.sin(t * Math.PI * 2) * 0.065 * (1 - t);
      this.playCtaWrap.scale.set(pop);
    } else {
      const pulse = 1 + Math.sin(this.clock * 2.6) * 0.018;
      this.playCtaWrap.scale.set(pulse);
    }
    const sheenCycle = this.clock % 3.2;
    if (sheenCycle < 0.78) {
      const p = sheenCycle / 0.78;
      const travel = this.playCtaW + 180;
      this.playCtaSheen.visible = true;
      this.playCtaSheen.x = -travel / 2 + p * travel;
    } else {
      this.playCtaSheen.visible = false;
    }

    // 4. 免费礼包可领态轻盈跳动 + 吃遍世界浮标轻盈微浮
    if (this.giftPulseActive && this.levelMilestoneGiftRoot.visible) {
      this.giftPulsePhase += safeDt;
      const p = 1 + Math.sin(this.giftPulsePhase * 5.0) * 0.065;
      this.levelMilestoneGiftPulseRoot.scale.set(p);
      this.levelMilestoneGiftPulseRoot.rotation = Math.sin(this.giftPulsePhase * 3.2) * 0.04;
    } else {
      this.levelMilestoneGiftPulseRoot.scale.set(1);
      this.levelMilestoneGiftPulseRoot.rotation = 0;
    }

    if (this.worldFoodEntryRoot.visible) {
      const wfBob = Math.sin(this.clock * 2.0 + 0.7) * 4.2;
      this.worldFoodEntryPulseRoot.y = wfBob;
      const baseBreath = 1 + Math.sin(this.clock * 1.8) * 0.022;
      if (this.worldFoodPulseActive) {
        const s = 1 + Math.sin(this.clock * 4.6) * 0.055;
        this.worldFoodEntryPulseRoot.scale.set(s);
      } else {
        this.worldFoodEntryPulseRoot.scale.set(baseBreath);
      }
    }
  }

  private scheduleHomeTimer(fn: () => void, delay: number): void {
    const id = setTimeout(() => {
      this.pendingHomeTimers.delete(id);
      if (!this.container.parent) return;
      fn();
    }, delay);
    this.pendingHomeTimers.add(id);
  }

  private clearAllHomeTimers(): void {
    for (const id of this.pendingHomeTimers) {
      clearTimeout(id);
    }
    this.pendingHomeTimers.clear();
  }

  // ==================== 场景初始装配与布局（双分辨率 19.5:9 & 9:16 精确自洽） ====================

  private build(): void {
    this.container.sortableChildren = true;

    this.bgLayer.zIndex = 0;
    this.ambientLayer.zIndex = 2;
    this.ambientLayer.eventMode = 'none';
    this.heroStage.zIndex = 5;
    this.homeLogoRoot.zIndex = 7;
    this.levelMilestoneGiftRoot.zIndex = 8;
    this.dailyActivityRoot.zIndex = 8;
    this.crossPromoEntryRoot.zIndex = 8;
    this.worldFoodEntryRoot.zIndex = 9;

    this.dailyCard.root.zIndex = 10;
    this.sliceCard.root.zIndex = 10;
    this.teaCard.root.zIndex = 10;

    this.playEntryRoot.zIndex = 12;
    this.veteranMasterPillRoot.zIndex = 11;

    this.footerNavBg.zIndex = 14;
    this.leaderboardEntryRoot.zIndex = 15;
    this.gachaEntryRoot.zIndex = 15;
    this.welfareEntryRoot.zIndex = 15;
    this.settingsEntryRoot.zIndex = 15;

    this.homeCoinBar.zIndex = 20;
    this.ticketPillRoot.zIndex = 20;
    this.starPillRoot.zIndex = 20;
    this.gmEntryRoot.zIndex = 20;

    this.dailyActivityOverlay.zIndex = 19950;
    this.homeMilestoneGiftPanel.root.zIndex = 19990;
    this.milestoneGiftRewardOverlay.root.zIndex = 20000;
    this.settingsOverlay.zIndex = 20050;
    this.gameClubWelfareOverlay.zIndex = 20050;
    this.crossPromoOverlay.zIndex = 20080;
    this.diagnosticOverlay.zIndex = 20150;
    this.gmToolsOverlay.zIndex = 20160;

    // 品牌 Logo
    this.homeLogoSprite.anchor.set(0.5);
    this.homeLogoRoot.addChild(this.homeLogoSprite);
    this.homeLogoRoot.visible = false;

    // 顶栏万能券与果坊星级胶囊（可点直达扭蛋与藏品亭）
    this.ticketPillRoot.eventMode = 'static';
    this.ticketPillRoot.cursor = 'pointer';
    attachStorybookPressScale(this.ticketPillRoot, 1);
    this.ticketPillRoot.on('pointertap', () => {
      AudioManager.playButtonSound();
      void this.enterGachaWithLoading();
    });

    this.starPillRoot.eventMode = 'static';
    this.starPillRoot.cursor = 'pointer';
    attachStorybookPressScale(this.starPillRoot, 1);
    this.starPillRoot.on('pointertap', () => {
      AudioManager.playButtonSound();
      void this.enterGachaWithLoading();
    });

    // 左右双翼：免费礼包 & 签到任务 & 远端互推浮窗 & 吃遍世界独立浮标
    this.buildLevelMilestoneGiftEntry();
    this.buildDailyActivityEntry();
    this.buildCrossPromoEntry();
    this.buildWorldFoodEntry();

    // L1 黄金拇指区超大翡翠绿主行动 CTA + 老玩家专属「大师巡回」快捷木牌
    this.buildHeroPlayCta();
    this.buildVeteranMasterPill();

    // 底部 5 格手绘导航底栏
    this.buildFooterNavSlots();

    // 阳光微尘粒子池
    this.initAmbientMotes();

    this.container.addChild(
      this.bgLayer,
      this.ambientLayer,
      this.heroStage,
      this.homeLogoRoot,
      this.levelMilestoneGiftRoot,
      this.dailyActivityRoot,
      this.crossPromoEntryRoot,
      this.worldFoodEntryRoot,
      this.dailyCard.root,
      this.sliceCard.root,
      this.teaCard.root,
      this.veteranMasterPillRoot,
      this.playEntryRoot,
      this.footerNavBg,
      this.leaderboardEntryRoot,
      this.gachaEntryRoot,
      this.welfareEntryRoot,
      this.settingsEntryRoot,
      this.homeCoinBar,
      this.ticketPillRoot,
      this.starPillRoot,
      this.dailyActivityOverlay,
      this.homeMilestoneGiftPanel.root,
      this.milestoneGiftRewardOverlay.root,
      this.settingsOverlay,
      this.gameClubWelfareOverlay,
      this.crossPromoOverlay,
      this.diagnosticOverlay,
      this.gmToolsOverlay,
    );

    if (!MILK_TEA_DEMO_ENTRY_ENABLED) {
      this.teaCard.root.visible = false;
      this.teaCard.root.eventMode = 'none';
    }

    this.applyAllArtAndLayout();
    this.syncGmHomeEntry();
  }

  private initAmbientMotes(): void {
    destroyContainerChildren(this.ambientLayer);
    this.ambientMotes.length = 0;
    const W = Game.logicWidth;
    const H = Game.logicHeight;
    const colors = [0xfff8d6, 0xffe58c, 0xffffff, 0xdff7d4];
    for (let i = 0; i < 14; i += 1) {
      const g = new PIXI.Graphics();
      const r = 3.2 + (i % 4) * 1.6;
      const col = colors[i % colors.length]!;
      g.beginFill(col, 0.35);
      g.drawCircle(0, 0, r * 1.9);
      g.endFill();
      g.beginFill(col, 0.88);
      g.drawCircle(0, 0, r);
      g.endFill();
      const baseX = 72 + ((i * 97) % Math.max(200, W - 144));
      const y = 140 + ((i * 71) % Math.round(H * 0.48));
      g.position.set(baseX, y);
      this.ambientLayer.addChild(g);
      this.ambientMotes.push({
        gfx: g,
        baseX,
        y,
        vy: 10 + (i % 4) * 4.5,
        ampX: 10 + (i % 3) * 6,
        freq: 0.7 + (i % 5) * 0.22,
        phase: i * 1.37,
        baseAlpha: 0.45 + (i % 3) * 0.14,
      });
    }
  }

  private applyAllArtAndLayout(): void {
    this.renderBackdrop();
    this.applyHomeLogoTitle();
    this.applyHeroPlayCtaArt();
    this.applySideModeCardsArt();
    this.applyLevelMilestoneGiftArt();
    this.applyDailyActivityIconArt();
    this.applyWorldFoodEntryArt();
    this.refreshGeneratedFooterIcons();
    this.homeCoinBar.refreshIcon();
    this.settingsOverlay.refreshStorybookArt();
    this.refreshHomeProgressViews();
    this.layoutFlagshipHome();
  }

  /**
   * 建筑级背景无缝适配：
   * - 保持 750×1334 原画 1:1 零变形（遮阳棚、蓝天窗框、柠檬罐、薄荷盆栽完整不裁切！）；
   * - 19.5:9 长屏底部无缝延展垂直核桃木吧台竖板；9:16 紧凑屏微上移对齐窗台与吧台黄金比例。
   */
  private renderBackdrop(): void {
    destroyContainerChildren(this.bgLayer);
    const W = Game.logicWidth;
    const H = Game.logicHeight;
    const bleedX = Math.ceil(Math.max(0, Game.stageOffsetX) / Math.max(0.01, Game.scale)) + 24;
    const isCompact = H <= 1440;
    const bgShiftY = isCompact ? -68 : Math.round(Math.min(26, Math.max(0, Game.safeTop - 44)));

    const tex = TextureCache.get('__home_bg');
    if (!tex || tex === PIXI.Texture.EMPTY || tex.width <= 4) {
      const fb = new PIXI.Graphics();
      fb.beginFill(0xd4eef2);
      fb.drawRect(-bleedX, 0, W + bleedX * 2, H * 0.54);
      fb.endFill();
      fb.beginFill(0xd79f62);
      fb.drawRect(-bleedX, H * 0.54, W + bleedX * 2, H * 0.46);
      fb.endFill();
      this.bgLayer.addChild(fb);
      return;
    }

    const scale = (W + bleedX * 2) / tex.width;
    const drawW = tex.width * scale;
    const drawH = tex.height * scale;

    // 顶部高于 0 时的遮阳棚色带自然填补（长屏安全区下移时绝不漏黑边）
    if (bgShiftY > 0) {
      const topStripTex = new PIXI.Texture(
        tex.baseTexture,
        new PIXI.Rectangle(0, 0, tex.width, Math.min(24, tex.height)),
      );
      const topStrip = new PIXI.Sprite(topStripTex);
      topStrip.anchor.set(0.5, 0);
      topStrip.width = drawW;
      topStrip.height = bgShiftY + 4;
      topStrip.position.set(W / 2, 0);
      this.bgLayer.addChild(topStrip);
    }

    const mainSp = new PIXI.Sprite(tex);
    mainSp.anchor.set(0.5, 0);
    mainSp.width = drawW;
    mainSp.height = drawH;
    mainSp.position.set(W / 2, bgShiftY);
    this.bgLayer.addChild(mainSp);

    // 底部超出原画底沿时（19.5:9 长屏），取底缘最均匀胡桃竖板镜像无缝延展至全屏底沿（零亮度断层横缝！）
    const mainBottomY = bgShiftY + drawH;
    if (mainBottomY < H + 4) {
      const stripSrcH = Math.max(32, Math.round(tex.height * 0.055));
      const botStripTex = new PIXI.Texture(
        tex.baseTexture,
        new PIXI.Rectangle(0, tex.height - stripSrcH, tex.width, stripSrcH),
      );
      const botSp = new PIXI.Sprite(botStripTex);
      // 垂直翻转（anchor.y=1 接底沿）令像素 y=tex.height-1 对接 y=tex.height-1，实现 C0 零接缝木纹延展
      botSp.anchor.set(0.5, 1);
      botSp.scale.set(drawW / tex.width, -((H - mainBottomY + 14) / stripSrcH));
      botSp.position.set(W / 2, mainBottomY - 1);
      this.bgLayer.addChild(botSp);
    }
  }

  /**
   * 旗舰三层金字塔精确布局（双屏实测零遮挡）：
   * - 顶部：金币 + 万能券 + 果坊星级（严格避让右上微信胶囊）+ 招牌 Logo
   * - 中景活态舞台：小熊双爪稳落木窗台 + 实时装备鲜果大碗落于橡木吧台 + 左右对称双翼挂件
   * - 下半金字塔：3 张副玩法立体木牌卡 → 黄金拇指区超大翡翠主 CTA → 底部 5 格手绘底栏
   */
  private layoutFlagshipHome(): void {
    const W = Game.logicWidth;
    const H = Game.logicHeight;
    const top = Game.safeTop;
    const isCompact = H <= 1440;
    const bgShiftY = isCompact ? -68 : Math.round(Math.min(26, Math.max(0, top - 44)));

    // 1. 顶栏资源与身份胶囊（首页无返回键，左缘对齐底栏，右侧留足 120px+ 避让微信胶囊）
    const topY = gameTopBarY(top);
    const homeTopLeftX = 56;
    this.homeCoinBar.scale.set(0.86);
    this.homeCoinBar.position.set(homeTopLeftX, topY);
    this.ticketPillRoot.position.set(homeTopLeftX + 206, topY);
    this.starPillRoot.position.set(homeTopLeftX + 332, topY);
    this.gmEntryRoot.position.set(homeTopLeftX + 34, topY + 46);

    // 2. 品牌招牌 Logo（跨接清爽薄荷遮阳棚下沿与晴空）
    const logoW = isCompact ? 356 : 410;
    const logoH = isCompact ? 132 : 154;
    const logoY = isCompact ? Math.round(top + 106) : Math.round(top + 146);
    this.homeLogoRoot.position.set(Math.round(W / 2), logoY);
    const logoTex = TextureCache.get('game_logo_title');
    if (logoTex && logoTex.width > 4) {
      const sc = Math.min(logoW / logoTex.width, logoH / logoTex.height);
      this.homeLogoSprite.scale.set(sc);
    }

    // 3. 建筑窗台与橡木吧台物理锚点（动物身体/双爪与木窗台前沿齐平落地不悬空，鲜果大碗稳坐橡木吧台中央）
    const bgScale = W / 750;
    const windowSillY = Math.round(bgShiftY + 698 * bgScale);
    const bearH = isCompact ? 228 : 264;
    const bowlSize = isCompact ? 200 : 234;
    const bearBottomY = windowSillY + Math.round(38 * bgScale);
    const bowlY = windowSillY + Math.round(bowlSize * 0.47);
    this.heroStage.layoutStage(Math.round(W / 2), bearBottomY, bearH, bowlY, bowlSize);
    this.veteranMasterPillRoot.position.set(
      Math.round(W / 2 - bowlSize * 0.50 - 78),
      Math.round(bowlY + bowlSize * 0.25),
    );
    this.refreshVeteranMasterPill();

    // 4. 左右对称双翼挂件 + 店长右上晴空「吃遍世界」想象云气泡（小云尾自然指向店长头顶！）
    const wingY = Math.round(windowSillY - bearH * 0.52);
    this.currentWingY = wingY;
    this.levelMilestoneGiftRoot.position.set(88, wingY);
    this.dailyActivityRoot.position.set(W - 88, wingY);
    this.worldFoodTargetW = isCompact ? 176 : 204;
    const daydreamX = W - (isCompact ? 160 : 168);
    const daydreamY = Math.round(wingY - (isCompact ? 148 : 168));
    this.worldFoodEntryRoot.position.set(daydreamX, daydreamY);
    this.applyWorldFoodEntryArt();
    this.layoutCrossPromoEntry();

    // 5. 全宽融景深咖吧台底栏（去除笨重白长条描边框，与顶部极简半透明深色遮罩遥相呼应！）
    const footerH = isCompact ? 124 : 134;
    const bottomSafe = isCompact ? 14 : 30;
    const shelfTopY = Math.round(H - bottomSafe - footerH);
    const footerY = Math.round(shelfTopY + footerH * 0.5 + 2);
    const footerBarW = Math.min(696, W - 20);
    const footerCellGap = footerBarW / 5;
    const footerLeft = W / 2 - footerBarW / 2;

    destroyContainerChildren(this.footerNavBg);
    const bleedX = Math.ceil(Math.max(0, Game.stageOffsetX) / Math.max(0.01, Game.scale)) + 24;
    const shelf = new PIXI.Graphics();
    // 顶部柔和木缝投射影
    shelf.beginFill(0x160a03, 0.24);
    shelf.drawRect(-bleedX, shelfTopY - 8, W + bleedX * 2, 8);
    shelf.endFill();
    // 全宽贴底半透明深咖暖木吧台带（无缝融入下方胡桃木吧台，零悬浮硬框！）
    shelf.beginFill(0x211006, 0.54);
    shelf.drawRect(-bleedX, shelfTopY, W + bleedX * 2, H - shelfTopY + 12);
    shelf.endFill();
    // 顶部细腻暖蜂蜜金高光嵌线（手工家具层次感）
    shelf.lineStyle(2, 0xf2c67e, 0.46);
    shelf.moveTo(-bleedX, shelfTopY + 1);
    shelf.lineTo(W + bleedX, shelfTopY + 1);
    // 5 格之间极轻透柔金分隔微线
    shelf.lineStyle(1.5, 0xffe4b5, 0.14);
    for (let i = 1; i < 5; i += 1) {
      const dx = Math.round(footerLeft + footerCellGap * i);
      shelf.moveTo(dx, footerY - 30);
      shelf.lineTo(dx, footerY + 32);
    }
    this.footerNavBg.addChild(shelf);

    const bookSlot = this.homeFooterSlots[0];
    if (bookSlot) {
      bookSlot.position.set(Math.round(footerLeft + footerCellGap * 3.5), footerY);
    }
    this.leaderboardEntryRoot.position.set(Math.round(footerLeft + footerCellGap * 0.5), footerY);
    this.gachaEntryRoot.position.set(Math.round(footerLeft + footerCellGap * 1.5), footerY);
    this.welfareEntryRoot.position.set(Math.round(footerLeft + footerCellGap * 2.5), footerY);
    this.settingsEntryRoot.position.set(Math.round(footerLeft + footerCellGap * 4.5), footerY);

    // 6. L1 黄金拇指区唯一超大主行动 CTA（占屏宽 ~62%，光学居中于绿冻腹腔）
    this.playCtaW = isCompact ? 430 : 468;
    this.playCtaH = Math.round(this.playCtaW * (192 / 465));
    const ctaGapAboveFooter = isCompact ? 18 : 24;
    const playCtaY = Math.round(shelfTopY - ctaGapAboveFooter - this.playCtaH * 0.44);
    this.playEntryRoot.position.set(Math.round(W / 2), playCtaY);
    this.applyHeroPlayCtaArt();

    // 7. 3 张立体副玩法木牌卡（居中横排，位于鲜果大碗下方与主 CTA 上方之间黄金平衡带！）
    const bowlBottom = bowlY + bowlSize / 2;
    const ctaTop = playCtaY - this.playCtaH * 0.38;
    const availMidH = Math.max(180, ctaTop - bowlBottom);
    const cardH = Math.min(isCompact ? 204 : 232, Math.max(176, Math.floor(availMidH - 28)));
    const cardW = Math.min(216, Math.round(cardH * (256 / 288)));
    const cardsY = Math.round(bowlBottom + availMidH * 0.49);

    const activeCards = MILK_TEA_DEMO_ENTRY_ENABLED
      ? [this.dailyCard, this.sliceCard, this.teaCard]
      : [this.dailyCard, this.sliceCard];
    const gap = Math.min(18, Math.max(10, Math.floor((W - 44 - activeCards.length * cardW) / Math.max(1, activeCards.length - 1))));
    const totalRowW = activeCards.length * cardW + (activeCards.length - 1) * gap;
    const startX = Math.round((W - totalRowW) / 2);

    activeCards.forEach((card, idx) => {
      card.cardW = cardW;
      card.cardH = cardH;
      card.root.position.set(Math.round(startX + idx * (cardW + gap) + cardW / 2), cardsY);
    });
    this.applySideModeCardsArt();
  }

  // ==================== 顶栏身份与万能券胶囊 ====================

  private refreshTopStatusPills(): void {
    this.renderMiniStatusPill(
      this.ticketPillRoot,
      HOME_V2_TICKET_ICON_KEY,
      `${getUniversalToolTicketCount()}`,
      108,
      0xffffff,
    );
    const star = getFruitShopStarSummary();
    const starTex = getStorybookModalV2Tex('starLit');
    this.renderMiniStatusPill(
      this.starPillRoot,
      starTex ? '__star_v4_inline' : '',
      `${star.starLevel}星`,
      106,
      0xffffff,
      starTex,
    );
  }

  private renderMiniStatusPill(
    root: PIXI.Container,
    iconTexKey: string,
    valueStr: string,
    w: number,
    textColor: number,
    explicitTex?: PIXI.Texture | null,
  ): void {
    destroyContainerChildren(root);
    const h = 38;
    // 与全游戏 CoinBar 统一极简半透明黑色遮罩条 + 左侧微探出图标 + 纯白清晰粗字
    root.addChild(createCenteredDarkHudPill(w, h));

    const tex = explicitTex ?? (iconTexKey ? TextureCache.get(iconTexKey) : null);
    if (tex && tex !== PIXI.Texture.EMPTY && tex.width > 2) {
      const ic = new PIXI.Sprite(tex);
      ic.anchor.set(0.5);
      ic.scale.set(38 / Math.max(tex.width, tex.height));
      ic.position.set(-w / 2 + 12, -0.5);
      root.addChild(ic);
    }

    const txt = new PIXI.Text(valueStr, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 22,
      fill: textColor,
      fontWeight: '900',
      stroke: 0x120d09,
      strokeThickness: 2,
      lineJoin: 'round',
    });
    txt.anchor.set(0.5);
    txt.resolution = 2;
    txt.position.set(14, -0.5);
    root.addChild(txt);
    root.hitArea = new PIXI.Rectangle(-w / 2 - 4, -h / 2 - 6, w + 8, h + 12);
  }

  // ==================== L1 黄金拇指区超大主 CTA ====================

  private buildHeroPlayCta(): void {
    this.playEntryRoot.eventMode = 'static';
    this.playEntryRoot.cursor = 'pointer';
    this.playEntryRoot.addChild(this.playCtaWrap);

    this.playCtaSprite.anchor.set(0.5);
    this.playCtaMainText.anchor.set(0.5);
    this.playCtaMainText.resolution = 2;
    this.playCtaSubText.anchor.set(0.5);
    this.playCtaSubText.resolution = 2;

    this.playCtaSheen.beginFill(0xffffff, 0.34);
    this.playCtaSheen.drawPolygon([-26, -90, 22, -90, -18, 90, -66, 90]);
    this.playCtaSheen.endFill();
    this.playCtaSheen.beginFill(0xffffff, 0.18);
    this.playCtaSheen.drawPolygon([30, -90, 48, -90, 8, 90, -10, 90]);
    this.playCtaSheen.endFill();
    this.playCtaSheen.mask = this.playCtaSheenMask;
    this.playCtaSheen.visible = false;

    this.playCtaWrap.addChild(
      this.playCtaFallback,
      this.playCtaSprite,
      this.playCtaSheenMask,
      this.playCtaSheen,
      this.playCtaMainText,
      this.playCtaSubText,
    );

    attachStorybookPressScale(this.playEntryRoot, 1);
    this.playEntryRoot.on('pointertap', () => {
      AudioManager.playButtonSound();
      void this.enterBowlWithLoading(false);
    });
  }

  private buildVeteranMasterPill(): void {
    this.veteranMasterPillRoot.eventMode = 'static';
    this.veteranMasterPillRoot.cursor = 'pointer';
    this.veteranMasterPillRoot.visible = false;
    attachStorybookPressScale(this.veteranMasterPillRoot, 1);
    this.veteranMasterPillRoot.on('pointertap', () => {
      AudioManager.playButtonSound();
      void this.enterBowlWithLoading(true);
    });
  }

  private refreshVeteranMasterPill(): void {
    const show = hasVeteranMasterTourShortcut();
    this.veteranMasterPillRoot.visible = show;
    destroyContainerChildren(this.veteranMasterPillRoot);
    if (!show) return;

    const w = 136;
    const h = 42;
    const shadow = new PIXI.Graphics();
    shadow.beginFill(0x4a2208, 0.24);
    shadow.drawRoundedRect(-w / 2 + 1, -h / 2 + 3, w, h, h / 2);
    shadow.endFill();
    this.veteranMasterPillRoot.addChild(shadow);

    const pillTex = getStorybookModalV2Tex('ctaOrange') ?? getStorybookModalV2Tex('tabActive');
    if (pillTex) {
      const sp = new PIXI.Sprite(pillTex);
      sp.anchor.set(0.5);
      sp.width = w;
      sp.height = h;
      this.veteranMasterPillRoot.addChild(sp);
    } else {
      const g = new PIXI.Graphics();
      g.beginFill(0xf59d2a, 0.98);
      g.lineStyle(2.5, 0x6b320d, 1);
      g.drawRoundedRect(-w / 2, -h / 2, w, h, h / 2);
      g.endFill();
      this.veteranMasterPillRoot.addChild(g);
    }

    const starTex = getStorybookModalV2Tex('starLit');
    let textOffsetX = 0;
    if (starTex && starTex.width > 2) {
      const starBack = new PIXI.Graphics();
      starBack.beginFill(0x6b2f0b, 0.72);
      starBack.drawCircle(-w / 2 + 23, 0, 12.5);
      starBack.endFill();
      this.veteranMasterPillRoot.addChild(starBack);
      const ic = new PIXI.Sprite(starTex);
      ic.anchor.set(0.5);
      ic.scale.set(22 / Math.max(starTex.width, starTex.height));
      ic.position.set(-w / 2 + 23, -0.5);
      this.veteranMasterPillRoot.addChild(ic);
      textOffsetX = 12;
    }

    const lbl = new PIXI.Text('大师巡回', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 16.5,
      fill: 0xfffef5,
      fontWeight: '900',
      stroke: 0x6b2f0b,
      strokeThickness: 4,
      lineJoin: 'round',
    });
    lbl.anchor.set(0.5);
    lbl.resolution = 2;
    lbl.position.set(textOffsetX, -0.5);
    this.veteranMasterPillRoot.addChild(lbl);
    this.veteranMasterPillRoot.hitArea = new PIXI.Rectangle(-w / 2 - 8, -h / 2 - 8, w + 16, h + 16);
  }

  private applyHeroPlayCtaArt(): void {
    const w = this.playCtaW;
    const h = this.playCtaH;
    const tex = TextureCache.get(HOME_V2_HERO_CTA_KEY);
    this.playCtaFallback.clear();

    if (tex && tex !== PIXI.Texture.EMPTY && tex.width > 4) {
      this.playCtaSprite.texture = tex;
      const sc = w / tex.width;
      this.playCtaSprite.scale.set(sc);
      this.playCtaSprite.visible = true;
      this.playCtaFallback.visible = false;
    } else {
      this.playCtaSprite.visible = false;
      this.playCtaFallback.visible = true;
      this.playCtaFallback.beginFill(0x3cb82c);
      this.playCtaFallback.lineStyle(6, 0x5c2b10, 1);
      this.playCtaFallback.drawRoundedRect(-w / 2, -h / 2 + 12, w, h - 24, (h - 24) / 2);
      this.playCtaFallback.endFill();
    }

    // 扫光裁剪区精确贴合翡翠果冻内腔（补偿左上嫩叶偏移 +11px）
    const maskW = Math.round(w * 0.80);
    const maskH = Math.round(h * 0.56);
    this.playCtaSheenMask.clear();
    this.playCtaSheenMask.beginFill(0xffffff);
    this.playCtaSheenMask.drawRoundedRect(-maskW / 2, -maskH / 2 + 11, maskW, maskH, maskH / 2);
    this.playCtaSheenMask.endFill();

    this.playCtaMainText.position.set(0, -1);
    this.playCtaSubText.position.set(0, 36);
    this.playEntryRoot.hitArea = new PIXI.Rectangle(-w / 2 - 10, -h / 2, w + 20, h + 6);
  }

  // ==================== 3 张立体手绘副玩法木牌卡 ====================

  private createSideModeCard(
    title: string,
    ctaTexKey: 'ctaBlue' | 'ctaOrange' | 'ctaPurple',
    ctaStrokeColor: number,
    ctaFallbackFill: number,
    onTap: () => void,
  ): SideModeCardRefs {
    const root = new PIXI.Container();
    root.eventMode = 'static';
    root.cursor = 'pointer';

    // 立体浮雕接触投影，让 3 张副玩法卡明确「浮离吧台」、一目了然是可点击入口而非贴墙装饰框
    const cardShadow = new PIXI.Graphics();
    const bgFallback = new PIXI.Graphics();
    const bgSprite = new PIXI.Sprite(PIXI.Texture.EMPTY);
    bgSprite.anchor.set(0.5);

    const ctaPillFallback = new PIXI.Graphics();
    const ctaPillBg = new PIXI.Sprite(PIXI.Texture.EMPTY);
    ctaPillBg.anchor.set(0.5);

    const titleText = new PIXI.Text(`${title} ▸`, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 19,
      fill: 0xfffef8,
      fontWeight: '900',
      stroke: ctaStrokeColor,
      strokeThickness: 4.5,
      lineJoin: 'round',
      dropShadow: true,
      dropShadowColor: ctaStrokeColor,
      dropShadowAlpha: 0.35,
      dropShadowDistance: 1.5,
      dropShadowBlur: 1,
    });
    titleText.anchor.set(0.5);
    titleText.resolution = 2;

    const subText = new PIXI.Text('', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 14.5,
      fill: 0x7c4820,
      fontWeight: '900',
    });
    subText.anchor.set(0.5);
    subText.resolution = 2;

    const lockVeil = new PIXI.Graphics();
    lockVeil.visible = false;

    const badgeContainer = new PIXI.Container();
    root.addChild(
      cardShadow,
      bgFallback,
      bgSprite,
      lockVeil,
      ctaPillFallback,
      ctaPillBg,
      titleText,
      subText,
      badgeContainer,
    );

    attachStorybookPressScale(root, 1);
    root.on('pointertap', onTap);

    return {
      root,
      cardShadow,
      bgSprite,
      bgFallback,
      ctaPillBg,
      ctaPillFallback,
      ctaTexKey,
      ctaStrokeColor,
      ctaFallbackFill,
      unlocked: true,
      titleText,
      subText,
      lockVeil,
      badgeContainer,
      cardW: 212,
      cardH: 224,
    };
  }

  private applySideModeCardsArt(): void {
    const list: Array<{ card: SideModeCardRefs; key: string; fallbackFill: number }> = [
      { card: this.dailyCard, key: HOME_V2_CARD_DAILY_KEY, fallbackFill: 0xdff4ff },
      { card: this.sliceCard, key: HOME_V2_CARD_SLICE_KEY, fallbackFill: 0xffefd0 },
      { card: this.teaCard, key: HOME_V2_CARD_TEA_KEY, fallbackFill: 0xf4e4fa },
    ];
    for (const { card, key, fallbackFill } of list) {
      const w = card.cardW;
      const h = card.cardH;
      const tex = TextureCache.get(key);

      // 立体落地投影，赋予明确按钮浮起感
      card.cardShadow.clear();
      card.cardShadow.beginFill(0x3a1907, 0.32);
      card.cardShadow.drawRoundedRect(-w / 2 + 5, -h / 2 + 10, w - 10, h - 4, 22);
      card.cardShadow.endFill();

      card.bgFallback.clear();
      if (tex && tex !== PIXI.Texture.EMPTY && tex.width > 4) {
        card.bgSprite.texture = tex;
        card.bgSprite.width = w;
        card.bgSprite.height = h;
        card.bgSprite.visible = true;
        card.bgFallback.visible = false;
      } else {
        card.bgSprite.visible = false;
        card.bgFallback.visible = true;
        card.bgFallback.beginFill(fallbackFill);
        card.bgFallback.lineStyle(5, 0x8f562b, 1);
        card.bgFallback.drawRoundedRect(-w / 2, -h / 2, w, h, 20);
        card.bgFallback.endFill();
      }

      // 下方手绘彩色立体果冻胶囊入口钮（「每日限定 ▸」「果切挑战 ▸」「果茶店 ▸」）+ 清晰副标签
      const pillW = Math.round(w - 42);
      const pillH = 38;
      const pillY = Math.round(h * 0.215);
      const pillTex = getStorybookModalV2Tex(card.unlocked ? card.ctaTexKey : 'ctaStone');
      card.ctaPillFallback.clear();
      if (pillTex && pillTex.width > 4) {
        card.ctaPillBg.texture = pillTex;
        card.ctaPillBg.width = pillW;
        card.ctaPillBg.height = pillH;
        card.ctaPillBg.position.set(0, pillY);
        card.ctaPillBg.visible = true;
        card.ctaPillFallback.visible = false;
      } else {
        card.ctaPillBg.visible = false;
        card.ctaPillFallback.visible = true;
        card.ctaPillFallback.beginFill(card.unlocked ? card.ctaFallbackFill : 0x9b8c7c, 0.98);
        card.ctaPillFallback.lineStyle(2.5, card.unlocked ? card.ctaStrokeColor : 0x5c4f42, 1);
        card.ctaPillFallback.drawRoundedRect(-pillW / 2, pillY - pillH / 2, pillW, pillH, pillH / 2);
        card.ctaPillFallback.endFill();
      }

      (card.titleText.style as PIXI.TextStyle).stroke = card.unlocked ? card.ctaStrokeColor : 0x52463a;
      card.titleText.position.set(0, pillY - 1);
      card.titleText.scale.set(1);
      if (card.titleText.width > pillW - 18) {
        card.titleText.scale.set((pillW - 18) / card.titleText.width);
      }

      card.subText.position.set(0, Math.round(h * 0.365));
      card.subText.scale.set(1);
      const maxSubW = w - 34;
      if (card.subText.width > maxSubW) {
        card.subText.scale.set(maxSubW / card.subText.width);
      }

      // 锁定轻纱仅覆盖木框内侧画面区，保留外围立体木框与铜钉温度
      card.lockVeil.clear();
      card.lockVeil.beginFill(0x3a2414, 0.22);
      card.lockVeil.drawRoundedRect(-w / 2 + 15, -h / 2 + 15, w - 30, h - 30, 12);
      card.lockVeil.endFill();

      card.root.hitArea = new PIXI.Rectangle(-w / 2 - 4, -h / 2 - 4, w + 8, h + 10);
    }
  }

  // ==================== 进度与动态标签刷新 ====================

  private refreshHomeProgressViews(): void {
    this.refreshHeroCtaLabels();
    this.refreshVeteranMasterPill();
    this.refreshSideModeCardStates();
    this.homeCoinBar.refresh();
    this.refreshTopStatusPills();
    this.refreshLevelMilestoneGiftEntry();
    this.refreshDailyActivityEntry();
    this.refreshWorldFoodEntry();
    this.refreshCatalogRedDot();
    this.refreshCrossPromoEntry();
    this.heroStage.refreshVisuals();
  }

  private refreshHeroCtaLabels(): void {
    const streak = getBowlClearStreak();
    const streakText = streak >= 2 ? ` · ${streak}连胜` : '';
    if (isMasterTourUnlocked()) {
      const masterDef = getMasterChallengeDef(getMasterTourStage());
      this.playCtaMainText.text = '大师巡回';
      this.playCtaSubText.text = `第${masterDef.masterStage}战 · ${masterDef.affixName}${streakText}`;
    } else {
      this.playCtaMainText.text = '开始闯关';
      this.playCtaSubText.text = `第 ${getBowlLevelIndex() + 1} 关${streakText}`;
    }
  }

  private refreshSideModeCardStates(): void {
    // 1. 每日限定
    const dailyUnlocked = this.isDailyLimitedModeUnlocked();
    this.dailyCard.unlocked = dailyUnlocked;
    this.dailyCard.lockVeil.visible = !dailyUnlocked;
    this.dailyCard.root.alpha = dailyUnlocked ? 1 : 0.92;
    this.dailyCard.titleText.text = dailyUnlocked ? '每日限定 ▸' : '每日限定';
    if (dailyUnlocked) {
      const drinkName = getDailyLimitedLevelForDate().drinkName;
      this.dailyCard.subText.text = drinkName;
      (this.dailyCard.subText.style as PIXI.TextStyle).fill = 0x185c8a;
    } else {
      this.dailyCard.subText.text = `通第${Math.max(1, UNLOCK_LEVEL_DAILY_LIMITED - 1)}关解锁`;
      (this.dailyCard.subText.style as PIXI.TextStyle).fill = 0x7a6554;
    }

    // 2. 果切挑战
    const sliceUnlocked = this.isFruitSliceModeUnlocked();
    this.sliceCard.unlocked = sliceUnlocked;
    this.sliceCard.lockVeil.visible = !sliceUnlocked;
    this.sliceCard.root.alpha = sliceUnlocked ? 1 : 0.92;
    this.sliceCard.titleText.text = sliceUnlocked ? '果切挑战 ▸' : '果切挑战';
    if (sliceUnlocked) {
      const best = getFruitSliceBestScore();
      this.sliceCard.subText.text = best > 0 ? `最高 ${best}分` : '连切冲高分';
      (this.sliceCard.subText.style as PIXI.TextStyle).fill = 0xc44812;
    } else {
      this.sliceCard.subText.text = `通第${Math.max(1, UNLOCK_LEVEL_FRUIT_SLICE - 1)}关解锁`;
      (this.sliceCard.subText.style as PIXI.TextStyle).fill = 0x7a6554;
    }

    // 3. 果茶店
    if (MILK_TEA_DEMO_ENTRY_ENABLED) {
      const teaUnlocked = this.isMilkTeaModeUnlocked();
      this.teaCard.unlocked = teaUnlocked;
      this.teaCard.lockVeil.visible = !teaUnlocked;
      this.teaCard.root.alpha = teaUnlocked ? 1 : 0.92;
      this.teaCard.titleText.text = teaUnlocked ? '果茶店 ▸' : '果茶店';
      if (teaUnlocked) {
        const progress = readMilkTeaShopProgress();
        const star = getFruitShopStarSummary();
        const bonusPct = Math.round(star.shopBonusRate * 100);
        this.teaCard.subText.text = bonusPct > 0
          ? `Lv.${progress.shopLevel} · 分红+${bonusPct}%`
          : `Lv.${progress.shopLevel} 营业中`;
        (this.teaCard.subText.style as PIXI.TextStyle).fill = 0x8c2a7a;
      } else {
        this.teaCard.subText.text = `通第${Math.max(1, UNLOCK_LEVEL_MILK_TEA_SHOP - 1)}关解锁`;
        (this.teaCard.subText.style as PIXI.TextStyle).fill = 0x7a6554;
      }
    }

    this.applySideModeCardsArt();
  }

  private applyHomeLogoTitle(): void {
    const tex = TextureCache.get('game_logo_title');
    if (!tex || tex === PIXI.Texture.EMPTY || tex.width <= 4) {
      this.homeLogoRoot.visible = false;
      return;
    }
    this.homeLogoSprite.texture = tex;
    this.homeLogoRoot.visible = true;
  }

  private highestReachedBowlLevel(): number {
    return Math.max(1, getMaxUnlockedBowlLevelIndex() + 1, getMaxUnlockedBowlBadgeLevelNumber());
  }

  private getClearedBowlStageCount(): number {
    return Math.max(0, getMaxUnlockedBowlBadgeLevelNumber(), getMaxUnlockedBowlLevelIndex());
  }

  private isDailyLimitedModeUnlocked(): boolean {
    if (this.highestReachedBowlLevel() >= UNLOCK_LEVEL_DAILY_LIMITED) return true;
    const reward = PersistService.readJSON<{ claimedRecipeDateByTheme?: Record<string, string> }>(
      'hot_pot_daily_limited_reward_v1',
    );
    return Boolean(reward?.claimedRecipeDateByTheme && Object.keys(reward.claimedRecipeDateByTheme).length > 0);
  }

  private isFruitSliceModeUnlocked(): boolean {
    return this.highestReachedBowlLevel() >= UNLOCK_LEVEL_FRUIT_SLICE || getFruitSliceBestScore() > 0;
  }

  private isMilkTeaModeUnlocked(): boolean {
    const progress = readMilkTeaShopProgress();
    return this.highestReachedBowlLevel() >= UNLOCK_LEVEL_MILK_TEA_SHOP || progress.totalClears > 0;
  }

  private isWorldFoodModeUnlocked(): boolean {
    return isWorldFoodTourUnlocked();
  }

  private bouncePlayHeroCta(): void {
    this.playBounceTime = 0.34;
  }

  // ==================== 左右双翼：手绘免费礼包 & 签到任务 ====================

  private buildLevelMilestoneGiftEntry(): void {
    this.levelMilestoneGiftRoot.eventMode = 'static';
    this.levelMilestoneGiftRoot.cursor = 'pointer';
    this.levelMilestoneGiftRoot.hitArea = new PIXI.Rectangle(-54, -56, 108, 122);
    this.levelMilestoneGiftRoot.addChild(this.levelMilestoneGiftPulseRoot);

    this.levelMilestoneGiftGlow.addChild(createSoftWarmAuraSprite(136, 0xffe478, 0.72));
    this.levelMilestoneGiftPulseRoot.addChild(this.levelMilestoneGiftGlow);

    this.levelMilestoneGiftExclaim = this.createWingRedDot();
    this.levelMilestoneGiftExclaim.position.set(32, -32);
    this.levelMilestoneGiftPulseRoot.addChild(this.levelMilestoneGiftExclaim);

    this.levelMilestoneGiftHint = new PIXI.Text('观影豪礼', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 17,
      fill: 0xfff8df,
      fontWeight: '900',
      stroke: 0x5c2912,
      strokeThickness: 5,
      lineJoin: 'round',
    });
    this.levelMilestoneGiftHint.anchor.set(0.5, 0);
    this.levelMilestoneGiftHint.position.set(0, 42);
    this.levelMilestoneGiftHint.resolution = 2;
    this.levelMilestoneGiftRoot.addChild(this.levelMilestoneGiftHint);

    attachStorybookPressScale(this.levelMilestoneGiftRoot, 1);
    this.levelMilestoneGiftRoot.on('pointertap', (event) => {
      event.stopPropagation();
      void this.onLevelMilestoneGiftTap();
    });
  }

  private applyLevelMilestoneGiftArt(): void {
    const tex = TextureCache.get(HOME_V2_GIFT_ICON_KEY);
    if (!tex || tex === PIXI.Texture.EMPTY || tex.width <= 4) return;
    if (!this.levelMilestoneGiftSprite) {
      this.levelMilestoneGiftSprite = new PIXI.Sprite();
      this.levelMilestoneGiftSprite.anchor.set(0.5);
      this.levelMilestoneGiftPulseRoot.addChildAt(this.levelMilestoneGiftSprite, 1);
    }
    this.levelMilestoneGiftSprite.texture = tex;
    const targetSize = 86;
    const sc = targetSize / Math.max(tex.width, tex.height);
    this.levelMilestoneGiftSprite.scale.set(sc);
  }

  private refreshLevelMilestoneGiftEntry(): void {
    const summary = getDailyAdMilestoneSummary();
    this.levelMilestoneGiftRoot.visible = true;
    // 红点严格单一口径：仅在存在「已达档可立即开箱」宝箱时点亮红点与脉冲，绝不骚扰未看视频玩家
    const claimable = hasClaimableDailyAdMilestone();
    this.levelMilestoneGiftExclaim.visible = claimable;
    this.giftPulseActive = claimable;
    this.levelMilestoneGiftHint.text = claimable
      ? '领宝箱!'
      : summary.allClaimed
        ? '已全领'
        : '观影豪礼';
    destroyContainerChildren(this.levelMilestoneGiftGlow);
    this.levelMilestoneGiftGlow.addChild(
      createSoftWarmAuraSprite(claimable ? 148 : 122, 0xffe478, claimable ? 0.8 : 0.42),
    );
    this.layoutCrossPromoEntry();
  }

  private buildDailyActivityEntry(): void {
    this.dailyActivityRoot.eventMode = 'static';
    this.dailyActivityRoot.cursor = 'pointer';
    this.dailyActivityRoot.hitArea = new PIXI.Rectangle(-54, -56, 108, 122);
    this.dailyActivityRoot.addChild(this.dailyActivityGlow, this.dailyActivityIconRoot);

    const hint = new PIXI.Text('签到任务', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 17,
      fill: 0xfff8df,
      fontWeight: '900',
      stroke: 0x5c2912,
      strokeThickness: 5,
      lineJoin: 'round',
    });
    hint.anchor.set(0.5, 0);
    hint.position.set(0, 42);
    hint.resolution = 2;
    this.dailyActivityRoot.addChild(hint);

    this.dailyActivityBadgeDot.addChild(this.createWingRedDot());
    this.dailyActivityBadgeDot.position.set(32, -32);
    this.dailyActivityRoot.addChild(this.dailyActivityBadgeDot);

    attachStorybookPressScale(this.dailyActivityRoot, 1);
    this.dailyActivityRoot.on('pointertap', (event) => {
      event.stopPropagation();
      AudioManager.playButtonSound();
      this.openDailyActivityModal();
    });
  }

  private applyDailyActivityIconArt(): void {
    destroyContainerChildren(this.dailyActivityIconRoot);
    const tex = getStorybookTexture('dailyCheckInIcon');
    if (tex && tex !== PIXI.Texture.EMPTY && tex.width > 4) {
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5);
      sp.scale.set(84 / Math.max(tex.width, tex.height));
      this.dailyActivityIconRoot.addChild(sp);
    }
  }

  private refreshDailyActivityEntry(): void {
    const claimable = hasAnyClaimableDailyActivity();
    this.dailyActivityBadgeDot.visible = claimable;
    destroyContainerChildren(this.dailyActivityGlow);
    this.dailyActivityGlow.addChild(
      createSoftWarmAuraSprite(claimable ? 142 : 120, 0xffe478, claimable ? 0.72 : 0.42),
    );
  }

  // ==================== 独立手绘「吃遍世界」店长白日梦想象云气泡 ====================

  private buildWorldFoodEntry(): void {
    this.worldFoodEntryRoot.eventMode = 'static';
    this.worldFoodEntryRoot.cursor = 'pointer';
    this.worldFoodEntryRoot.hitArea = new PIXI.Rectangle(-106, -96, 212, 196);
    this.worldFoodEntryRoot.addChild(this.worldFoodEntryPulseRoot);

    this.worldFoodEntryGlow.addChild(createSoftWarmAuraSprite(216, 0xfff0b2, 0.52));
    this.worldFoodEntryPulseRoot.addChild(this.worldFoodEntryGlow);

    this.worldFoodEntryBadgeDot = this.createWingRedDot();
    this.worldFoodEntryBadgeDot.position.set(70, -56);
    this.worldFoodEntryBadgeDot.visible = false;
    this.worldFoodEntryPulseRoot.addChild(this.worldFoodEntryBadgeDot);

    this.worldFoodEntryHint = new PIXI.Text('吃遍世界', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 20,
      fill: 0xfff8df,
      fontWeight: '900',
      stroke: 0x5c2912,
      strokeThickness: 5.5,
      lineJoin: 'round',
    });
    this.worldFoodEntryHint.anchor.set(0.5, 0);
    this.worldFoodEntryHint.position.set(14, 42);
    this.worldFoodEntryHint.resolution = 2;
    this.worldFoodEntryPulseRoot.addChild(this.worldFoodEntryHint);

    this.worldFoodEntrySub = new PIXI.Text('', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 14.5,
      fill: 0xffe57f,
      fontWeight: '900',
      stroke: 0x5c2912,
      strokeThickness: 4.2,
      lineJoin: 'round',
    });
    this.worldFoodEntrySub.anchor.set(0.5, 0);
    this.worldFoodEntrySub.position.set(14, 67);
    this.worldFoodEntrySub.resolution = 2;
    this.worldFoodEntryPulseRoot.addChild(this.worldFoodEntrySub);

    attachStorybookPressScale(this.worldFoodEntryRoot, 1);
    this.worldFoodEntryRoot.on('pointertap', (event) => {
      event.stopPropagation();
      AudioManager.playButtonSound();
      void this.enterWorldFoodMapWithLoading();
    });
  }

  private applyWorldFoodEntryArt(): void {
    const tex = TextureCache.get(WORLD_FOOD_HOME_ICON_KEY);
    if (!tex || tex === PIXI.Texture.EMPTY || tex.width <= 4) return;
    if (!this.worldFoodEntrySprite) {
      this.worldFoodEntrySprite = new PIXI.Sprite();
      this.worldFoodEntrySprite.anchor.set(0.5);
      this.worldFoodEntryPulseRoot.addChildAt(this.worldFoodEntrySprite, 1);
    }
    this.worldFoodEntrySprite.texture = tex;
    const sc = this.worldFoodTargetW / tex.width;
    this.worldFoodEntrySprite.scale.set(sc);
    const halfH = Math.round((tex.height * sc) / 2);
    this.worldFoodEntryHint.position.set(14, Math.round(halfH * 0.44));
    this.worldFoodEntrySub.position.set(14, Math.round(halfH * 0.44 + 25));
    this.worldFoodEntryBadgeDot.position.set(Math.round(this.worldFoodTargetW * 0.36), -Math.round(halfH * 0.58));
  }

  private refreshWorldFoodEntry(): void {
    const unlocked = this.isWorldFoodModeUnlocked();
    const claimable = unlocked && hasClaimableWorldMilestone();
    this.worldFoodEntryRoot.visible = true;
    this.worldFoodEntryRoot.alpha = unlocked ? 1 : 0.9;
    if (this.worldFoodEntrySprite) {
      this.worldFoodEntrySprite.tint = unlocked ? 0xffffff : 0xe4d9c8;
    }
    this.worldFoodEntryBadgeDot.visible = claimable;
    this.worldFoodPulseActive = claimable;
    this.worldFoodEntryHint.text = '吃遍世界';
    this.worldFoodEntrySub.text = unlocked
      ? getWorldHomeStatusHint()
      : `通关关卡${UNLOCK_LEVEL_WORLD_FOOD_TOUR}解锁`;
    (this.worldFoodEntrySub.style as PIXI.TextStyle).fill = unlocked ? 0xffe57f : 0xfff1d6;
    destroyContainerChildren(this.worldFoodEntryGlow);
    this.worldFoodEntryGlow.addChild(
      createSoftWarmAuraSprite(
        claimable ? 236 : 204,
        0xfff0b2,
        claimable ? 0.72 : (unlocked ? 0.46 : 0.22),
      ),
    );
  }

  private createWingRedDot(): PIXI.Container {
    const c = new PIXI.Container();
    const bg = new PIXI.Graphics();
    bg.beginFill(0xeb4c3b, 1);
    bg.lineStyle(3.2, 0xfff8eb, 1);
    bg.drawCircle(0, 0, 13);
    bg.endFill();
    const ex = new PIXI.Text('!', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 17,
      fill: 0xffffff,
      fontWeight: '900',
    });
    ex.anchor.set(0.5);
    ex.resolution = 2;
    c.addChild(bg, ex);
    return c;
  }

  // ==================== 工作室远端热更互推浮窗入口 ====================

  private buildCrossPromoEntry(): void {
    this.crossPromoEntryRoot.visible = false;
    this.crossPromoEntryRoot.eventMode = 'none';
    this.crossPromoEntryRoot.cursor = 'pointer';
    this.crossPromoEntryRoot.hitArea = new PIXI.Rectangle(-48, -46, 96, 108);
    this.crossPromoEntryRoot.addChild(this.crossPromoEntryContent);
    attachStorybookPressScale(this.crossPromoEntryRoot, 1);
    this.crossPromoEntryRoot.on('pointertap', (event) => {
      event.stopPropagation();
      const rule = this.activeCrossPromoRule;
      if (!rule) return;
      AudioManager.playButtonSound();
      this.openCrossPromoModal(rule);
    });
  }

  private layoutCrossPromoEntry(): void {
    // 免费礼包隐藏时稳落左翼对称位；免费礼包可见时自动排在其上方 142px，远离顶栏/GM/Logo/胶囊/签到任务
    const y = this.levelMilestoneGiftRoot.visible
      ? Math.round(this.currentWingY - 142)
      : this.currentWingY;
    this.crossPromoEntryRoot.position.set(88, y);
  }

  private refreshCrossPromoEntry(): void {
    const rule = MatrixCrossPromoService.pickActiveRule(this.getClearedBowlStageCount());
    this.activeCrossPromoRule = rule;
    if (!rule) {
      this.crossPromoEntryRoot.visible = false;
      this.crossPromoEntryRoot.eventMode = 'none';
      this.lastCrossPromoEntrySignature = '';
      if (this.crossPromoOverlay.visible) {
        this.crossPromoOverlay.close();
      }
      return;
    }

    MatrixCrossPromoService.markExposed(rule);
    const shortLabel = (rule.badge_text || '同厂新作').slice(0, 4);
    const cornerText = rule.gift_code ? '礼' : '荐';
    const signature = `${rule.rule_id}|${rule.target_game_key}|${shortLabel}|${cornerText}`;

    if (signature !== this.lastCrossPromoEntrySignature) {
      this.lastCrossPromoEntrySignature = signature;
      destroyContainerChildren(this.crossPromoEntryContent);

      const aura = createSoftWarmAuraSprite(118, 0xffe478, 0.58);
      this.crossPromoEntryContent.addChild(aura);

      const badge = new PIXI.Graphics();
      badge.beginFill(0x4a230e, 0.24);
      badge.drawRoundedRect(-34, -30, 68, 66, 20);
      badge.endFill();
      badge.beginFill(0xfff6df, 1);
      badge.lineStyle(4, 0x522d18, 1);
      badge.drawRoundedRect(-34, -34, 68, 66, 20);
      badge.endFill();
      badge.lineStyle(0);
      badge.beginFill(0xff8e24, 1);
      badge.drawRoundedRect(-28, -28, 56, 54, 15);
      badge.endFill();
      badge.beginFill(0xffcf70, 0.62);
      badge.drawRoundedRect(-21, -24, 42, 12, 6);
      badge.endFill();
      badge.lineStyle(2.5, 0x7c3610, 1);
      badge.beginFill(0xfff3b2, 1);
      drawFivePointStar(badge, 0, -1, 17, 7.5);
      badge.endFill();
      this.crossPromoEntryContent.addChild(badge);

      const cornerTag = new PIXI.Container();
      cornerTag.position.set(27, -28);
      const cornerBg = new PIXI.Graphics();
      cornerBg.beginFill(0xeb4c3b, 1);
      cornerBg.lineStyle(3, 0xfff8eb, 1);
      cornerBg.drawCircle(0, 0, 13);
      cornerBg.endFill();
      const cornerLabel = new PIXI.Text(cornerText, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 15,
        fill: 0xffffff,
        fontWeight: '900',
      });
      cornerLabel.anchor.set(0.5);
      cornerLabel.resolution = 2;
      cornerTag.addChild(cornerBg, cornerLabel);
      this.crossPromoEntryContent.addChild(cornerTag);

      const hint = new PIXI.Text(shortLabel, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 17,
        fill: 0xfff8df,
        fontWeight: '900',
        stroke: 0x5c2912,
        strokeThickness: 5,
        lineJoin: 'round',
      });
      hint.anchor.set(0.5, 0);
      hint.position.set(0, 36);
      hint.resolution = 2;
      if (hint.width > 92) {
        hint.scale.set(92 / hint.width);
      }
      this.crossPromoEntryContent.addChild(hint);
    }

    this.crossPromoEntryRoot.visible = true;
    this.crossPromoEntryRoot.eventMode = 'static';
    this.layoutCrossPromoEntry();
  }

  private openCrossPromoModal(rule: MatrixCrossPromoRule): void {
    this.gameClubWelfareOverlay.close();
    this.dailyActivityOverlay.close();
    this.homeMilestoneGiftPanel.hide();
    this.settingsOverlay.visible = false;
    this.crossPromoOverlay.open(rule);
  }

  // ==================== 底部 5 格手绘底栏 ====================

  private buildFooterNavSlots(): void {
    const makeHit = () => new PIXI.Rectangle(
      -HOME_FOOTER_NAV_CELL_W / 2,
      -HOME_FOOTER_NAV_CELL_H / 2,
      HOME_FOOTER_NAV_CELL_W,
      HOME_FOOTER_NAV_CELL_H,
    );

    const bookSlot = new PIXI.Container();
    bookSlot.zIndex = 15;
    bookSlot.eventMode = 'static';
    bookSlot.cursor = 'pointer';
    bookSlot.hitArea = makeHit();
    attachStorybookPressScale(bookSlot, 1);
    bookSlot.on('pointertap', () => {
      AudioManager.playButtonSound();
      this.trackHomeFeatureOpen('catalog');
      SceneManager.switchTo('catalog');
    });
    this.homeFooterSlots.push(bookSlot);
    this.container.addChild(bookSlot);

    this.leaderboardEntryRoot.eventMode = 'static';
    this.leaderboardEntryRoot.cursor = 'pointer';
    this.leaderboardEntryRoot.hitArea = makeHit();
    attachStorybookPressScale(this.leaderboardEntryRoot, 1);
    this.leaderboardEntryRoot.on('pointertap', () => {
      AudioManager.playButtonSound();
      this.trackHomeFeatureOpen('leaderboard');
      this.gameClubWelfareOverlay.close();
      this.crossPromoOverlay.close();
      openLeaderboard(RANK_BOARD_BOWL);
    });

    this.gachaEntryRoot.eventMode = 'static';
    this.gachaEntryRoot.cursor = 'pointer';
    this.gachaEntryRoot.hitArea = makeHit();
    attachStorybookPressScale(this.gachaEntryRoot, 1);
    this.gachaEntryRoot.on('pointertap', () => {
      AudioManager.playButtonSound();
      this.trackHomeFeatureOpen('gacha');
      void this.enterGachaWithLoading();
    });

    this.welfareEntryRoot.eventMode = 'static';
    this.welfareEntryRoot.cursor = 'pointer';
    this.welfareEntryRoot.hitArea = makeHit();
    attachStorybookPressScale(this.welfareEntryRoot, 1);
    this.welfareEntryRoot.on('pointertap', () => {
      AudioManager.playButtonSound();
      this.trackHomeFeatureOpen('welfare');
      this.crossPromoOverlay.close();
      this.gameClubWelfareOverlay.open();
    });

    this.settingsEntryRoot.eventMode = 'static';
    this.settingsEntryRoot.cursor = 'pointer';
    this.settingsEntryRoot.hitArea = makeHit();
    attachStorybookPressScale(this.settingsEntryRoot, 1);
    this.settingsEntryRoot.on('pointertap', () => {
      AudioManager.playButtonSound();
      this.trackHomeFeatureOpen('settings');
      this.gameClubWelfareOverlay.close();
      this.crossPromoOverlay.close();
      this.settingsOverlay.openHomeSettings();
    });
  }

  private refreshGeneratedFooterIcons(): void {
    this.mountFooterNavButton(this.leaderboardEntryRoot, 'home_leaderboard_icon', '排行榜', 0x275f2d);
    this.mountFooterNavButton(this.gachaEntryRoot, 'home_gacha_icon', '扭蛋', 0xb94a12, true);
    this.mountFooterNavButton(this.welfareEntryRoot, 'home_welfare_icon', '福利', 0xc43a2f);
    const bookSlot = this.homeFooterSlots[0];
    if (bookSlot) {
      if (this.catalogBadgeDot.parent === bookSlot) {
        bookSlot.removeChild(this.catalogBadgeDot);
      }
      this.mountFooterNavButton(bookSlot, 'home_catalog_icon', '图鉴', 0xa14a0d);
    }
    this.mountFooterNavButton(this.settingsEntryRoot, 'home_settings_icon', '设置', 0x6f4b28);
    this.refreshCatalogRedDot();
  }

  private mountFooterNavButton(
    root: PIXI.Container,
    textureKey: string,
    labelText: string,
    _labelColor: number,
    showGachaRibbon = false,
  ): void {
    destroyContainerChildren(root);

    // 柔和暖光衬底，令五枚手绘大图标在深咖吧台底栏上通透立体
    const aura = createSoftWarmAuraSprite(88, 0xffe4a8, 0.24);
    aura.position.set(0, -14);
    root.addChild(aura);

    const tex = TextureCache.get(textureKey);
    if (tex && tex !== PIXI.Texture.EMPTY && tex.width > 2) {
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5);
      const target = showGachaRibbon ? 68 : 74;
      sp.scale.set(target / Math.max(tex.width, tex.height));
      sp.position.set(0, showGachaRibbon ? -12 : -18);
      root.addChild(sp);
    }

    if (showGachaRibbon) {
      const ribbon = createStorybookRibbonBadge('抽藏品', 78, 22, 11.5);
      ribbon.position.set(0, -56);
      root.addChild(ribbon);
    }

    const label = new PIXI.Text(labelText, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 21,
      fill: 0xfffdf5,
      fontWeight: '900',
      stroke: 0x2a1205,
      strokeThickness: 4.5,
      lineJoin: 'round',
      letterSpacing: 1,
    });
    label.anchor.set(0.5);
    label.resolution = 2;
    label.position.set(0, 36);
    root.addChild(label);
  }

  private refreshCatalogRedDot(): void {
    const bookSlot = this.homeFooterSlots[0];
    if (!bookSlot) return;
    if (!this.catalogBadgeDot.parent) {
      this.catalogBadgeDot.removeChildren();
      this.catalogBadgeDot.addChild(this.createWingRedDot());
      this.catalogBadgeDot.position.set(32, -46);
      this.catalogBadgeDot.eventMode = 'none';
      bookSlot.addChild(this.catalogBadgeDot);
    }
    this.catalogBadgeDot.visible = hasClaimableCatalogMilestone();
  }

  // ==================== GM 白名单入口（严格收置左上金币条下方，不抢主视觉） ====================

  private syncGmHomeEntry(): void {
    const allowed = PublishHub.isGmAllowed();
    if (!allowed) {
      this.gmEntryRoot.visible = false;
      this.gmEntryRoot.eventMode = 'none';
      if (this.gmEntryRoot.parent) {
        this.gmEntryRoot.parent.removeChild(this.gmEntryRoot);
      }
      return;
    }
    if (this.gmEntryRoot.children.length === 0) {
      this.gmEntryRoot.cursor = 'pointer';
      this.gmEntryRoot.hitArea = new PIXI.Rectangle(-34, -15, 68, 30);
      const bg = new PIXI.Graphics();
      bg.beginFill(0x2d2018, 0.78);
      bg.lineStyle(2, 0xffe49c, 0.9);
      bg.drawRoundedRect(-34, -15, 68, 30, 14);
      bg.endFill();
      const txt = new PIXI.Text('GM', {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 16,
        fill: 0xffe9a8,
        fontWeight: '900',
      });
      txt.anchor.set(0.5);
      txt.resolution = 2;
      this.gmEntryRoot.addChild(bg, txt);
      attachStorybookPressScale(this.gmEntryRoot, 1);
      this.gmEntryRoot.on('pointertap', (e) => {
        e.stopPropagation();
        if (!PublishHub.isGmAllowed()) return;
        AudioManager.playButtonSound();
        this.gameClubWelfareOverlay.close();
        this.crossPromoOverlay.close();
        this.gmToolsOverlay.open();
      });
    }
    this.gmEntryRoot.position.set(56 + 34, gameTopBarY(Game.safeTop) + 46);
    this.gmEntryRoot.visible = true;
    this.gmEntryRoot.eventMode = 'static';
    if (!this.gmEntryRoot.parent) {
      this.container.addChild(this.gmEntryRoot);
    }
  }

  // ==================== 业务交互与模式跳转（100% 保留原有闭环与埋点） ====================

  private openDailyActivityModal(): void {
    this.gameClubWelfareOverlay.close();
    this.crossPromoOverlay.close();
    this.dailyActivityOverlay.open();
    void preloadGachaRewardIconTextures()
      .then(() => {
        this.dailyActivityOverlay.refreshIcons();
      })
      .catch(() => {});
  }

  private onLevelMilestoneGiftTap(): void {
    AudioManager.playButtonSound();
    this.openHomeMilestoneGiftPanel();
  }

  private openHomeMilestoneGiftPanel(): void {
    this.gameClubWelfareOverlay.close();
    this.crossPromoOverlay.close();
    const summary = getDailyAdMilestoneSummary();
    analytics.track('home_milestone_gift_open', {
      gift_id: 'daily_ad_milestone',
      ad_views: summary.viewsToday,
      required_ads: summary.nextLockedTier?.requiredViews ?? summary.maxViews,
      status: summary.claimableCount > 0 ? 'claimable' : summary.allClaimed ? 'claimed' : 'pending_ads',
    });
    if (summary.nextLockedTier) {
      trackAdEntryShow(
        {
          scene: 'home_ad_milestone_watch',
          extra: { views_today: summary.viewsToday, next_tier: summary.nextLockedTier.requiredViews },
        },
        HOME_MILESTONE_GIFT_REWARDED_AD_UNIT_ID,
      );
    }
    this.homeMilestoneGiftPanel.show({
      onWatchAd: () => this.watchHomeMilestoneGiftAd(),
      onClaimTier: (tier) => this.claimHomeMilestoneTier(tier),
      onClose: () => {
        this.refreshLevelMilestoneGiftEntry();
        this.refreshDailyActivityEntry();
      },
    });
  }

  private async watchHomeMilestoneGiftAd(): Promise<void> {
    if (this.giftAdBusy) return;
    const before = getDailyAdMilestoneSummary();
    if (!before.nextLockedTier) {
      this.homeMilestoneGiftPanel.refresh();
      return;
    }
    this.giftAdBusy = true;
    const result = await showRewardedAd(
      {
        scene: 'home_ad_milestone_watch',
        extra: { views_today: before.viewsToday, next_tier: before.nextLockedTier.requiredViews },
      },
      HOME_MILESTONE_GIFT_REWARDED_AD_UNIT_ID,
    );
    this.giftAdBusy = false;
    if (result === 'completed' || result === 'unavailable') {
      // 真机 completed 已由 rewardedAd.ts 全局钩子自动 +1；仅模拟器 unavailable 降级时补 +1，杜绝重复累加
      if (result === 'unavailable') {
        recordDailyAdMilestoneView();
      }
      const after = getDailyAdMilestoneSummary();
      analytics.track('home_milestone_gift_ad_complete', {
        gift_id: 'daily_ad_milestone',
        ad_views: after.viewsToday,
        required_ads: after.nextLockedTier?.requiredViews ?? after.maxViews,
        ad_result: result,
      });
      this.homeMilestoneGiftPanel.refresh();
      this.refreshLevelMilestoneGiftEntry();
      this.refreshDailyActivityEntry();
      if (after.claimableCount > 0 && after.firstClaimableTier) {
        AudioManager.playBadgeUnlockSound();
        this.showHomeToast(`已解锁「${after.firstClaimableTier.title}」，点击立即开箱！`);
      }
      return;
    }
    if (result === 'skipped') {
      this.showHomeToast('看完视频即可累计观影进度');
      return;
    }
    this.showHomeToast('广告加载失败，请稍后再试');
  }

  private claimHomeMilestoneTier(tier: DailyAdMilestoneTierView): void {
    const res = claimDailyAdMilestoneTier(tier.id);
    if (!res.ok || !res.tier) {
      this.showHomeToast(`再看 ${Math.max(1, tier.requiredViews - getDailyAdMilestoneSummary().viewsToday)} 次视频即可开启`);
      this.homeMilestoneGiftPanel.refresh();
      return;
    }
    AudioManager.playBadgeUnlockSound();
    this.homeMilestoneGiftPanel.refresh();
    this.refreshLevelMilestoneGiftEntry();
    this.refreshDailyActivityEntry();
    this.homeCoinBar.refresh();
    if (res.coinsGranted > 0) {
      this.homeCoinBar.bump();
    }
    this.refreshTopStatusPills();
    this.milestoneGiftRewardOverlay.show(toMilestoneGiftOverlayDef(res.tier));
  }

  private async enterBowlWithLoading(forceMasterTour = false): Promise<void> {
    if (this.enteringBowl) return;
    this.enteringBowl = true;
    this.gameClubWelfareOverlay.close();
    this.crossPromoOverlay.close();
    setPendingMasterTourOverride(forceMasterTour);
    try {
      const enterMaster = forceMasterTour || isMasterTourUnlocked();
      const displayTitle = enterMaster
        ? `大师巡回 · 第${getMasterTourStage()}战`
        : `第 ${getBowlLevelIndex() + 1} 关 · 鲜果上桌`;
      await runGameplayTransition(
        'bowl',
        async () => {
          markBowlProgressStarted();
          await SceneManager.prepare('bowl');
        },
        () => {
          SceneManager.switchTo('bowl');
        },
        displayTitle,
      );
    } catch (error) {
      console.error('[HomeScene] enter bowl failed', error);
      this.showHomeToast('加载失败，请重试');
    } finally {
      this.enteringBowl = false;
    }
  }

  private async enterFruitSliceWithLoading(): Promise<void> {
    if (!this.isFruitSliceModeUnlocked()) {
      this.showHomeToast(`先通关闯关模式第${Math.max(1, UNLOCK_LEVEL_FRUIT_SLICE - 1)}关即可解锁果切挑战！`);
      this.bouncePlayHeroCta();
      return;
    }
    if (this.enteringFruitSlice) return;
    this.enteringFruitSlice = true;
    this.gameClubWelfareOverlay.close();
    this.crossPromoOverlay.close();
    try {
      await runGameplayTransition(
        'fruitSlice',
        async () => {
          await SceneManager.prepare('fruitSlice');
        },
        () => {
          analytics.track('gameplay_mode_enter', {
            mode: 'fruit_slice',
            source: 'home',
            best_score: getFruitSliceBestScore(),
          });
          SceneManager.switchTo('fruitSlice');
        },
      );
    } catch (error) {
      console.error('[HomeScene] enter fruit slice failed', error);
      this.showHomeToast('加载失败，请重试');
    } finally {
      this.enteringFruitSlice = false;
    }
  }

  private async enterDailyLimitedWithLoading(): Promise<void> {
    if (!this.isDailyLimitedModeUnlocked()) {
      this.showHomeToast(`先通关闯关模式第${Math.max(1, UNLOCK_LEVEL_DAILY_LIMITED - 1)}关即可解锁每日限定！`);
      this.bouncePlayHeroCta();
      return;
    }
    if (this.enteringDailyLimited) return;
    this.enteringDailyLimited = true;
    this.gameClubWelfareOverlay.close();
    this.crossPromoOverlay.close();
    try {
      const dailyLevel = getDailyLimitedLevelForDate();
      await runGameplayTransition(
        'dailyLimited',
        async () => {
          await SceneManager.prepare('dailyLimited');
        },
        () => {
          analytics.track('gameplay_mode_enter', {
            mode: 'daily_limited',
            source: 'home',
            level_id: dailyLevel.dayOfMonth,
            drink_name: dailyLevel.drinkName,
          });
          SceneManager.switchTo('dailyLimited');
        },
        `今日特调 · ${dailyLevel.drinkName}`,
      );
    } catch (error) {
      console.error('[HomeScene] enter daily limited failed', error);
      this.showHomeToast('加载失败，请重试');
    } finally {
      this.enteringDailyLimited = false;
    }
  }

  private async enterMilkTeaDemoWithLoading(): Promise<void> {
    if (!MILK_TEA_DEMO_ENTRY_ENABLED) return;
    if (!this.isMilkTeaModeUnlocked()) {
      this.showHomeToast(`先通关闯关模式第${Math.max(1, UNLOCK_LEVEL_MILK_TEA_SHOP - 1)}关即可解锁果茶店！`);
      this.bouncePlayHeroCta();
      return;
    }
    if (this.enteringMilkTeaDemo) return;
    this.enteringMilkTeaDemo = true;
    this.gameClubWelfareOverlay.close();
    this.crossPromoOverlay.close();
    try {
      const shopLv = readMilkTeaShopProgress().shopLevel;
      await runGameplayTransition(
        'milkTea',
        async () => {
          await SceneManager.prepare('milkTeaTrayDemo');
        },
        () => {
          analytics.track('gameplay_mode_enter', {
            mode: 'milk_tea_shop',
            source: 'home',
            shop_level: shopLv,
          });
          SceneManager.switchTo('milkTeaTrayDemo');
        },
        `果茶店 Lv.${shopLv} 开张`,
      );
    } catch (error) {
      console.error('[HomeScene] enter milk tea demo failed', error);
      this.showHomeToast('加载失败，请重试');
    } finally {
      this.enteringMilkTeaDemo = false;
    }
  }

  private async enterGachaWithLoading(): Promise<void> {
    if (this.enteringGacha) return;
    this.enteringGacha = true;
    this.gameClubWelfareOverlay.close();
    this.crossPromoOverlay.close();
    try {
      await runGameplayTransition(
        'gacha',
        async () => {
          await SceneManager.prepare('gacha');
        },
        () => {
          SceneManager.switchTo('gacha');
        },
      );
    } catch (error) {
      console.error('[HomeScene] enter gacha failed', error);
      this.showHomeToast('加载失败，请重试');
    } finally {
      this.enteringGacha = false;
    }
  }

  private async enterWorldFoodMapWithLoading(): Promise<void> {
    if (!this.isWorldFoodModeUnlocked()) {
      this.showHomeToast(`通关关卡${UNLOCK_LEVEL_WORLD_FOOD_TOUR}即可解锁「吃遍世界」！`);
      this.bouncePlayHeroCta();
      return;
    }
    if (this.enteringWorldFood) return;
    this.enteringWorldFood = true;
    this.gameClubWelfareOverlay.close();
    this.crossPromoOverlay.close();
    try {
      await runGameplayTransition(
        'worldFood',
        async () => {
          await SceneManager.prepare('world_food_map');
        },
        () => {
          analytics.track('gameplay_mode_enter', {
            mode: 'world_food_tour',
            source: 'home_globe_entry',
            total_clears: getTotalWorldClears(),
          });
          SceneManager.switchTo('world_food_map');
        },
        '起飞 · 吃遍世界',
      );
    } catch (error) {
      console.error('[HomeScene] enter world food map failed', error);
      this.showHomeToast('地图加载失败，请稍后重试');
    } finally {
      this.enteringWorldFood = false;
    }
  }

  private showHomeToast(title: string): void {
    const api = (globalThis as { wx?: { showToast?: (opts: { title: string; icon?: string }) => void } }).wx;
    api?.showToast?.({ title, icon: 'none' });
  }

  private trackHomeFeatureOpen(feature: string): void {
    analytics.track('home_feature_open', {
      feature,
      source: 'home_footer',
    });
  }
}
