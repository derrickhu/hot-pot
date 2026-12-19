import * as PIXI from 'pixi.js';
import {
  getBowlTheme,
  type BowlThemeDef,
  type BowlThemeKey,
} from '@/config/bowlThemes';
import {
  DAILY_LIMITED_LEVELS,
  getDailyLimitedLevelForDate,
  getDailyLimitedPlayableFruitIds,
  getDailyLimitedTargetCount,
  type DailyThemeLevelDef,
} from '@/config/dailyLimitedLevels';
import { FRUIT_MAP, type FruitId } from '@/config/fruits';
import { AudioManager } from '@/core/AudioManager';
import { Game } from '@/core/Game';
import { Haptics } from '@/core/Haptics';
import {
  playElasticSquashPop,
  playSettleSinkBounce,
  spawnArtCalloutBanner,
  spawnCrispSparkleBurst,
  spawnEmeraldCheckPop,
  spawnIceShatterFx,
  spawnSparkleTrailGlint,
} from '@/utils/JuicyVfxKit';
import { PersistService } from '@/core/PersistService';
import type { Scene } from '@/core/SceneManager';
import { SceneManager } from '@/core/SceneManager';
import { analytics } from '@/analytics';
import { recordDailySideModePlay } from '@/game/DailyActivityState';
import { recordCrossModeClearForWorldTicket } from '@/game/WorldFoodTourState';
import {
  assessDailyDeadlock,
  computeDailyLimitedLayout,
  DAILY_CARD_COLS,
  DAILY_FLAT_COLS,
  DAILY_FLAT_ROWS,
  DAILY_ICE_BOWL_CAPACITY,
  DAILY_STACK_BANDS,
  DAILY_STACK_BLOCK_COLS,
  DAILY_STACK_BLOCK_GAP_X,
  DAILY_STACK_SLOTS,
  findClutchPairIndexes,
  generateDailyLimitedDeal,
  getDailyModifierForDay,
  insertFruitClustered,
  shuffleWithSeed,
  type DailyDeadlockAssessment,
  type DailyLimitedLayout,
  type DailyModifierDef,
} from '@/game/DailyLimitedLogic';
import {
  getMonthlyJournalSummary,
  recordDailyThemeClear,
} from '@/game/DailyJournalState';
import {
  consumeUniversalToolTicket,
  getUniversalToolTicketCount,
} from '@/game/UniversalToolTickets';
import {
  consumeDailyClearDoubleUse,
  getDailyClearDoubleStatus,
  recordDailyAdMilestoneView,
} from '@/game/DailyAdMilestoneState';
import { addCoins } from '@/game/Wallet';
import {
  BOWL_TUTORIAL_HAND_ASSET,
  BOWL_TUTORIAL_HAND_TEXTURE_KEY,
} from '@/gameobjects/BowlTutorialOverlay';
import { CoinBar, COIN_ICON_TEXTURE_KEY, COIN_ICON_TEXTURE_PATH, createCoinIcon } from '@/gameobjects/CoinBar';
import { DailyJournalCalendarOverlay } from '@/gameobjects/DailyJournalCalendarOverlay';
import { DailyOrderPlateView, getCardSheenTexture, getSparkleTexture } from '@/gameobjects/DailyOrderPlateView';
import { createStorybookVideoIcon } from '@/gameobjects/FruitSliceModals';
import { isDailyLimitedTutorialDone, markDailyLimitedTutorialDone } from '@/utils/tutorialState';
import {
  loadBowlCoreSubpackage,
  loadBowlSubpackage,
  loadBowlThemesSubpackage,
  loadDailyLimitedSubpackage,
  loadDailyRecipesSubpackage,
  loadGachaAssetsSubpackage,
} from '@/utils/loadBowlSubpackage';
import { tryShowGentleInterstitial } from '@/utils/interstitialAd';
import { showRewardedAd, trackAdEntryShow, warmupRewardedAd } from '@/utils/rewardedAd';
import {
  attachStorybookPressScale,
  createSoftWarmAuraSprite,
  createStorybookButton,
  createStorybookCloseButton,
  createStorybookNineSlice,
  preloadStorybookUiKit,
  STORYBOOK_FONT_FAMILY,
} from '@/utils/storybookUiKit';
import {
  createCompactStorybookBoardShell,
  createFullBleedDim,
  createStorybookCtaPill,
  createStorybookRibbonBadge,
  getStorybookModalV2Tex,
  preloadStorybookModalBoardsV2,
} from '@/utils/storybookModalBoards';
import {
  createCelebrationResultShell,
  createSomberFailReviveShell,
} from '@/utils/storybookResultKits';
import { TextureCache } from '@/utils/TextureCache';
import { shareGame } from '@/utils/wechatShare';
import { isWxDevtoolsSimulator } from '@/utils/wxMinigameEnv';

type DailyToolKind = 'shuffle' | 'undo' | 'lift';
type CardZone = 'stack' | 'lift';
type DailyLimitedEndReason = 'complete' | 'buffer_full' | 'back_home' | 'gm_complete';
type DailyShuffleSource = 'tool' | 'revive';

interface CardState {
  id: string;
  fruitId: FruitId;
  columnIndex: number;
  /** 堆叠区上下半区：0=上块，1=下块；平铺/抬起区固定为 0。 */
  stackBand: number;
  depthIndex: number;
  zone: CardZone;
  removed: boolean;
  /** 周二/周三「微冰特调」词条：被薄冰暂时封住的平铺牌，消1次三消或收集2目标即全场破冰 */
  frozen?: boolean;
}

interface ClickHistoryEntry {
  cardId: string;
  prevCollected: number;
  prevCollectedByFruit: Partial<Record<FruitId, number>>;
  prevBuffer: FruitId[];
}

interface ToolButtonView {
  root: PIXI.Container;
  iconSprite?: PIXI.Sprite;
  badgeBg: PIXI.Graphics;
  badgeText: PIXI.Text;
  kind: DailyToolKind;
}

interface DailyLimitedRuleIntroState {
  seenDateByTheme: Record<string, string>;
}

interface DailyBowlSlot {
  fruitId: FruitId;
  start: number;
  capacity: number;
}

const FONT = STORYBOOK_FONT_FAMILY;

/** 6 套明亮清爽的俯视水彩手绘桌布（与捞水果完全同源，避开暗色夜市底图） */
const DAILY_DAYLIGHT_THEME_KEYS: readonly BowlThemeKey[] = [
  'mint_waterpark',
  'tropical_fruit_stand',
  'pool_ice_drink',
  'garden_picnic',
  'fruit_restaurant',
  'beach_picnic',
];

const DAILY_LIMITED_CLEAR_REWARD_COINS = 40;
const DAILY_LIMITED_CATCHUP_CLEAR_REWARD_COINS = 25;
const DAILY_LIMITED_REPEAT_CLEAR_REWARD_COINS = 5;
const DAILY_LIMITED_RULE_INTRO_STATE_KEY = 'hot_pot_daily_limited_rule_intro_v1';
const DAILY_TEXTURE_PREFIX = 'daily_limited_fruit_';
const DAILY_LIMITED_REWARDED_AD_UNIT_ID = 'adunit-bf1f15914de547fc';
const DAILY_BACK_BUTTON_TEXTURE_KEY = 'daily_limited_back_button';
const DAILY_BACK_BUTTON_PATH = 'assets/images/gameplay_back_button.png';
const DAILY_PLATES_TEXTURE_KEY = 'bowl_plates';
const DAILY_PLATES_TEXTURE_PATH = 'subpackages/bowl_game/assets/images/bowl_plates.png';
const DAILY_PLATE_COASTER_TEXTURE_KEY = 'daily_limited_plate_coaster_v1';
const DAILY_PLATE_COASTER_PATH = 'subpackages/daily_limited/assets/images/daily_limited/daily_plate_coaster_v1.png';
const DAILY_TARGET_BADGES_TEXTURE_KEY = 'daily_limited_target_badges_v1';
const DAILY_TARGET_BADGES_PATH = 'subpackages/daily_limited/assets/images/daily_limited/daily_target_badges_v1.png';
const DAILY_CARD_TILES_TEXTURE_KEY = 'daily_limited_card_tiles_v1';
const DAILY_CARD_TILES_PATH = 'subpackages/daily_limited/assets/images/daily_limited/daily_card_tiles_v1.png';
const DAILY_MEADOW_BG_TEXTURE_KEY = 'daily_limited_meadow_bg_v2';
const DAILY_MEADOW_BG_PATH = 'subpackages/daily_limited/assets/images/daily_limited/daily_meadow_bg_v2.jpg';
const DAILY_PICNIC_CLOTH_TEXTURE_KEY = 'daily_limited_picnic_cloth_v1';
const DAILY_PICNIC_CLOTH_PATH = 'subpackages/daily_limited/assets/images/daily_limited/daily_picnic_cloth_v1.png';
const DAILY_WOOD_TRAY_TEXTURE_KEY = 'daily_limited_wood_tray_v1';
const DAILY_WOOD_TRAY_PATH = 'subpackages/daily_limited/assets/images/daily_limited/daily_wood_tray_v1.png';
const DAILY_TOOL_BUTTONS_TEXTURE_KEY = 'daily_limited_tool_buttons_v3';
const DAILY_TOOL_BUTTONS_PATH = 'subpackages/daily_limited/assets/images/daily_limited/daily_tool_buttons_v3.png';
const DAILY_TOOL_PANELS_TEXTURE_KEY = 'daily_limited_tool_panels_sheet';
const DAILY_TOOL_PANELS_PATH = 'subpackages/daily_limited/assets/images/daily_limited/tool_panels_sheet_v1.png';
const DAILY_TOOL_KINDS: readonly DailyToolKind[] = ['shuffle', 'undo', 'lift'];
const DAILY_TARGET_ENCOURAGEMENTS = [
  '清爽+1',
  '果香满满',
  '鲜甜入碟',
  '太棒了',
  '维C+1',
  '冰爽翻倍',
  '手气超赞',
  '特调进行中',
  '活力+1',
  '继续冲呀',
] as const;

const DAILY_WHOLE_FRUIT_ROOT = 'subpackages/daily_limited/assets/images/daily_limited/fruits';
const DAILY_WHOLE_FRUIT_IDS: ReadonlySet<FruitId> = new Set<FruitId>([
  'apple', 'avocado', 'banana', 'bayberry', 'blueberry', 'cantaloupe',
  'cherry', 'cherry_tomato', 'coconut_jelly', 'cucumber', 'dragonfruit', 'emblic',
  'grape', 'grape_green', 'grapefruit', 'guava', 'kiwi', 'kumquat',
  'lemon', 'lily_bulb', 'lime', 'lychee', 'mango', 'mint',
  'mulberry', 'orange', 'papaya', 'passionfruit', 'peach', 'pear',
  'pineapple', 'pomegranate', 'sago', 'strawberry', 'watermelon', 'young_coconut',
]);

function dailyFruitAssetPath(fruitId: FruitId): string {
  return DAILY_WHOLE_FRUIT_IDS.has(fruitId)
    ? `${DAILY_WHOLE_FRUIT_ROOT}/${fruitId}.png`
    : FRUIT_MAP[fruitId].asset;
}

function textureKey(fruitId: FruitId): string {
  return `${DAILY_TEXTURE_PREFIX}${fruitId}`;
}

function getLocalDayKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function pickDailyTheme(themeId: string): BowlThemeDef {
  const seed = hashString(`${getLocalDayKey()}|${themeId}|tabletop`);
  const key = DAILY_DAYLIGHT_THEME_KEYS[seed % DAILY_DAYLIGHT_THEME_KEYS.length]!;
  return getBowlTheme(key);
}

function destroyContainerChildren(container: PIXI.Container): void {
  const children = container.removeChildren();
  children.forEach((child) => {
    if (!child.destroyed) {
      child.destroy({ children: true });
    }
  });
}

export class DailyLimitedScene implements Scene {
  readonly name = 'dailyLimited';
  readonly container = new PIXI.Container();

  private level: DailyThemeLevelDef = getDailyLimitedLevelForDate();
  private playingCatchupDay = false;
  private currentModifier: DailyModifierDef = getDailyModifierForDay(
    new Date().getFullYear(),
    new Date().getMonth(),
    this.level.dayOfMonth,
  );
  private currentTheme: BowlThemeDef = pickDailyTheme(this.level.themeId);
  private layout: DailyLimitedLayout = computeDailyLimitedLayout(
    Game.logicWidth,
    Game.logicHeight,
    Game.safeTop,
    this.getBowlSlots().length,
    8,
  );

  // 渲染层级（自底向上，与 BowlScene 秩序一致）
  private readonly bgLayer = new PIXI.Container();
  private readonly hudLayer = new PIXI.Container();
  private readonly orderPlateLayer = new PIXI.Container();
  private readonly progressLayer = new PIXI.Container();
  private readonly boardFrameLayer = new PIXI.Container();
  private readonly cardLayer = new PIXI.Container();
  private readonly liftLayer = new PIXI.Container();
  private readonly bufferLayer = new PIXI.Container();
  private readonly toolLayer = new PIXI.Container();
  private readonly statusBadgeLayer = new PIXI.Container();
  private readonly flyingLayer = new PIXI.Container();
  private readonly fxLayer = new PIXI.Container();
  private readonly overlayLayer = new PIXI.Container();
  private readonly calendarOverlay: DailyJournalCalendarOverlay;

  // 顶部常驻组件
  private readonly backButtonRoot = new PIXI.Container();
  private readonly backButtonSprite = new PIXI.Sprite();
  private readonly coinBar = new CoinBar();
  private readonly hudPillBg = new PIXI.Graphics();
  private readonly hudTitleText = new PIXI.Text('', {
    fontFamily: FONT,
    fontSize: 25,
    fill: 0xfffef6,
    fontWeight: '900',
    letterSpacing: 1,
    stroke: 0x4b2e19,
    strokeThickness: 3.5,
    lineJoin: 'round',
  });
  private readonly progressTrack = new PIXI.Graphics();
  private readonly progressFill = new PIXI.Graphics();
  private readonly progressGiftBadge = new PIXI.Container();
  private readonly progressLabel = new PIXI.Text('0/15', {
    fontFamily: FONT,
    fontSize: 19,
    fill: 0xfffef8,
    fontWeight: '900',
    stroke: 0x3b2010,
    strokeThickness: 4,
    lineJoin: 'round',
  });
  private readonly calendarBtn = new PIXI.Container();
  private readonly ruleHelpBtn = new PIXI.Container();
  private readonly frostHintPill = new PIXI.Container();
  private readonly bufferStatusPill = new PIXI.Container();
  private readonly toolRescueCallout = new PIXI.Container();

  // 状态 & 缓存
  private readonly toolViews = new Map<DailyToolKind, ToolButtonView>();
  private readonly cards: CardState[] = [];
  private readonly buffer: FruitId[] = [];
  private readonly history: ClickHistoryEntry[] = [];
  private readonly mountedStackCardViews = new Map<string, { view: PIXI.Container; key: string }>();
  private readonly mountedLiftCardViews = new Map<string, { view: PIXI.Container; key: string }>();
  private bufferStaticView: PIXI.Container | null = null;
  private bufferStaticSignature = '';
  private bufferDynamicLayer: PIXI.Container | null = null;
  private readonly mountedBufferContents = new Map<number, { view: PIXI.Container; key: string }>();
  private readonly orderPlateViews = new Map<number, DailyOrderPlateView>();
  private orderPlatesSignature = '';
  private orderPlateAmbientTicker: (() => void) | null = null;
  private targetFruitSet: ReadonlySet<FruitId> = new Set();
  private readonly topStackIdBySlot: Array<string | null> = new Array(DAILY_STACK_SLOTS).fill(null);
  private readonly nextBelowStackIdBySlot: Array<string | null> = new Array(DAILY_STACK_SLOTS).fill(null);
  private readonly topDepthBySlot: number[] = new Array(DAILY_STACK_SLOTS).fill(-1);
  private readonly bufferIncomingHidden = new Map<number, number>();
  private readonly bowlIncomingHidden = new Map<number, number>();

  // 预警、词条与死局提醒（严禁赠送免费道具，仅做清晰预警与已有道具脉冲提示）
  private bufferPanicLayer: PIXI.Container | null = null;
  private bufferPanicTicker: (() => void) | null = null;
  private bufferPanicElapsedMs = 0;
  private bufferPanicSfxPlayed = 0;
  private bufferPanicNextSfxAtMs = 0;
  private currentDeadlock: DailyDeadlockAssessment = { severity: 'none', recommendedTools: [], canUnlockExtraSlot: false };
  private deadlockPulseTicker: (() => void) | null = null;
  private frozenCardsActive = false;
  private bufferClearsThisRound = 0;
  private targetComboCount = 0;
  private lastTargetHitAtMs = 0;
  private activeComboBanner: PIXI.Text | null = null;

  private toolCounts: Record<DailyToolKind, number> = { shuffle: 0, undo: 0, lift: 0 };
  private loaded = false;
  private loadingPromise: Promise<void> | null = null;
  private collected = 0;
  private collectedByFruit: Partial<Record<FruitId, number>> = {};
  private roundStarted = false;
  private roundEnded = false;
  private clearRewardGranted = false;
  private lastClearRewardCoins = DAILY_LIMITED_CLEAR_REWARD_COINS;
  private lastClearRewardWasFirstToday = true;
  private bufferMatchResolving = false;
  private animatingBufferMatchIndexes: readonly number[] = [];
  private extraBufferSlotUnlocked = false;
  private unlockBufferAdBusy = false;
  private toolRewardedAdBusy = false;
  private failReviveAdBusy = false;
  private failedBufferCardId: string | null = null;
  private nextLiftCardId = 1;
  private bufferMatchTimer: ReturnType<typeof setTimeout> | null = null;
  private roundStartTs = 0;
  private cardClicksThisRound = 0;
  private targetHitsThisRound = 0;
  private bufferAddsThisRound = 0;
  private maxBufferSizeThisRound = 0;
  private toolUsesThisRound: Record<DailyToolKind, number> = { shuffle: 0, undo: 0, lift: 0 };

  // 目标卡活态日光流光、星芒与手绘金星呼吸动效（严格不动卡片本体坐标与缩放，杜绝堆叠露出条高低不齐）
  private readonly targetHintRoots = new Set<{
    aura: PIXI.Sprite;
    sheen: PIXI.Sprite;
    starBadge: PIXI.Container;
    sparkles: readonly PIXI.Sprite[];
    sheenSpan: number;
    phase: number;
  }>();
  private targetHintMasterTicker: (() => void) | null = null;
  private readonly transientTickers = new Set<() => void>();
  private readonly loadedTextureKeys = new Set<string>();
  private cachedCardTileSubTextures: { base: PIXI.BaseTexture; frames: PIXI.Texture[] } | null = null;
  private enterToken = 0;
  private roundDealSeed = 0;

  constructor() {
    this.calendarOverlay = new DailyJournalCalendarOverlay({
      onPlayDayLevel: (level, isCatchup) => {
        void this.switchToCalendarDay(level, isCatchup);
      },
      onViewRecipe: (level) => {
        void this.openRecipePreviewForLevel(level);
      },
      onCoinsChanged: () => {
        this.coinBar.refresh();
        this.coinBar.bump();
        this.refreshCalendarButton();
      },
      onToast: (msg) => this.toast(msg),
      onClose: () => {
        this.refreshCalendarButton();
      },
    });
    this.buildStaticUi();
  }

  async prepare(): Promise<void> {
    if (this.loaded) {
      return;
    }
    if (!this.loadingPromise) {
      this.loadingPromise = this.preloadAssets();
    }
    await this.loadingPromise;
  }

  onEnter(): void {
    const token = this.enterToken + 1;
    this.enterToken = token;
    warmupRewardedAd(DAILY_LIMITED_REWARDED_AD_UNIT_ID);
    void this.syncLevelForToday().then(() => this.prepare()).then(() => {
      if (token !== this.enterToken || !this.container.parent) {
        this.releaseSceneTextures();
        return;
      }
      this.coinBar.refreshIcon();
      this.coinBar.refresh();
      this.refreshLayout();
      this.applyBackground();
      this.renderTopHudPill();
      this.renderProgressBar();
      this.renderMainBoardFrame();
      this.mountToolButtons();
      if (!this.roundStarted || this.roundEnded) {
        this.startRound();
      } else {
        this.renderAll();
      }
      this.showDailyRuleIntroIfNeeded();
    });
  }

  onExit(): void {
    this.enterToken += 1;
    this.playingCatchupDay = false;
    this.calendarOverlay.close();
    this.stopDeadlockGuidance();
    this.clearStatusBadges();
    this.activeComboBanner = null;
    this.exitBufferPanic();
    this.stopTransientAnimations();
    destroyContainerChildren(this.cardLayer);
    destroyContainerChildren(this.liftLayer);
    destroyContainerChildren(this.orderPlateLayer);
    destroyContainerChildren(this.bufferLayer);
    destroyContainerChildren(this.toolLayer);
    destroyContainerChildren(this.flyingLayer);
    destroyContainerChildren(this.fxLayer);
    destroyContainerChildren(this.overlayLayer);
    this.toolViews.clear();
    this.bufferIncomingHidden.clear();
    this.bowlIncomingHidden.clear();
    this.clearAllRenderCaches();
    this.backButtonSprite.texture = PIXI.Texture.EMPTY;
    this.releaseSceneTextures();
  }

  private stopTransientAnimations(): void {
    if (this.bufferMatchTimer !== null) {
      clearTimeout(this.bufferMatchTimer);
      this.bufferMatchTimer = null;
    }
    if (this.targetHintMasterTicker) {
      PIXI.Ticker.shared.remove(this.targetHintMasterTicker);
      this.targetHintMasterTicker = null;
    }
    this.targetHintRoots.clear();
    this.stopOrderPlateAmbientTicker();
    this.transientTickers.forEach((tick) => PIXI.Ticker.shared.remove(tick));
    this.transientTickers.clear();
    this.animatingBufferMatchIndexes = [];
    this.bufferMatchResolving = false;
  }

  private addTransientTicker(tick: () => void): void {
    this.transientTickers.add(tick);
    PIXI.Ticker.shared.add(tick);
  }

  private removeTransientTicker(tick: () => void): void {
    PIXI.Ticker.shared.remove(tick);
    this.transientTickers.delete(tick);
  }

  private async loadSceneTexture(key: string, path: string): Promise<PIXI.Texture | null> {
    const texture = await TextureCache.load(key, path);
    if (texture) {
      this.loadedTextureKeys.add(key);
    }
    return texture;
  }

  private releaseSceneTextures(): void {
    if (this.cachedCardTileSubTextures) {
      for (const tex of this.cachedCardTileSubTextures.frames) {
        try {
          tex.destroy(false);
        } catch (_err) {}
      }
      this.cachedCardTileSubTextures = null;
    }
    TextureCache.unloadMany(this.loadedTextureKeys);
    this.loadedTextureKeys.clear();
    this.loaded = false;
    this.loadingPromise = null;
  }

  /** 获取 4 态 3D 陶瓷麻将牌贴图切片（0=普通可点，1=目标蜜金，2=堆叠压暗，3=微冰蓝；复用切片零重复分配） */
  private getCardTileTexture(variant: 0 | 1 | 2 | 3): PIXI.Texture | null {
    const sheet = TextureCache.get(DAILY_CARD_TILES_TEXTURE_KEY);
    if (!sheet || sheet.width < 16 || sheet.height < 16) {
      return null;
    }
    if (!this.cachedCardTileSubTextures || this.cachedCardTileSubTextures.base !== sheet.baseTexture) {
      if (this.cachedCardTileSubTextures) {
        for (const tex of this.cachedCardTileSubTextures.frames) {
          try {
            tex.destroy(false);
          } catch (_err) {}
        }
      }
      const colW = Math.floor(sheet.width / 4);
      const frames: PIXI.Texture[] = [];
      for (let i = 0; i < 4; i += 1) {
        const w = i === 3 ? sheet.width - colW * 3 : colW;
        frames.push(new PIXI.Texture(sheet.baseTexture, new PIXI.Rectangle(i * colW, 0, w, sheet.height)));
      }
      this.cachedCardTileSubTextures = { base: sheet.baseTexture, frames };
    }
    return this.cachedCardTileSubTextures.frames[variant] ?? null;
  }

  private refreshLayout(): void {
    const totalStackCards = Math.max(
      this.level.totalStackCards ?? 138,
      this.cards.filter((c) => c.zone === 'stack').length,
    );
    const maxDepth = Math.max(7, Math.ceil(totalStackCards / DAILY_STACK_SLOTS) - 1);
    this.layout = computeDailyLimitedLayout(
      Game.logicWidth,
      Game.logicHeight,
      Game.safeTop,
      this.getBowlSlots().length,
      Math.min(9, maxDepth),
    );
    this.layoutBackButton();
    this.coinBar.scale.set(0.86);
    this.coinBar.position.set(116, this.layout.hudY);
    this.calendarBtn.position.set(Game.logicWidth - 148, this.layout.progressY);
    this.ruleHelpBtn.position.set(Game.logicWidth - 56, this.layout.progressY);
  }

  private refreshModifierForCurrentLevel(): void {
    const now = new Date();
    this.currentModifier = getDailyModifierForDay(now.getFullYear(), now.getMonth(), this.level.dayOfMonth);
  }

  private async switchToCalendarDay(level: DailyThemeLevelDef, isCatchup: boolean): Promise<void> {
    this.level = level;
    this.playingCatchupDay = isCatchup;
    this.refreshModifierForCurrentLevel();
    await this.loadThemeAssets(level);
    this.refreshLayout();
    this.applyBackground();
    this.renderTopHudPill();
    this.renderMainBoardFrame();
    this.refreshCalendarButton();
    destroyContainerChildren(this.overlayLayer);
    this.startRound();
  }

  private async openRecipePreviewForLevel(level: DailyThemeLevelDef): Promise<void> {
    await this.loadSceneTexture(level.recipeCard.textureKey, level.recipeCard.path);
    this.showRecipeCardPreview(level);
  }

  private async syncLevelForToday(): Promise<void> {
    const todayLevel = getDailyLimitedLevelForDate();
    if (!this.playingCatchupDay && todayLevel.themeId === this.level.themeId) {
      this.refreshModifierForCurrentLevel();
      return;
    }
    this.playingCatchupDay = false;
    this.level = todayLevel;
    this.refreshModifierForCurrentLevel();
    this.currentTheme = pickDailyTheme(todayLevel.themeId);
    this.roundStarted = false;
    this.roundEnded = false;
    this.targetFruitSet = new Set();
    destroyContainerChildren(this.overlayLayer);

    if (this.loaded) {
      await this.loadThemeAssets(todayLevel);
      this.refreshLayout();
      this.applyBackground();
      this.renderTopHudPill();
      this.renderProgressBar();
      this.renderMainBoardFrame();
    }
  }

  private async preloadAssets(): Promise<void> {
    await Promise.all([
      loadBowlSubpackage(),
      loadBowlCoreSubpackage(),
      loadBowlThemesSubpackage(),
      loadDailyLimitedSubpackage(),
      loadDailyRecipesSubpackage(),
      loadGachaAssetsSubpackage(),
      preloadStorybookUiKit(),
      preloadStorybookModalBoardsV2(),
    ]);
    await Promise.all([
      this.loadSceneTexture(DAILY_MEADOW_BG_TEXTURE_KEY, DAILY_MEADOW_BG_PATH),
      this.loadSceneTexture(DAILY_PICNIC_CLOTH_TEXTURE_KEY, DAILY_PICNIC_CLOTH_PATH),
      this.loadSceneTexture(DAILY_WOOD_TRAY_TEXTURE_KEY, DAILY_WOOD_TRAY_PATH),
      this.loadSceneTexture(DAILY_PLATE_COASTER_TEXTURE_KEY, DAILY_PLATE_COASTER_PATH),
      this.loadSceneTexture(DAILY_TARGET_BADGES_TEXTURE_KEY, DAILY_TARGET_BADGES_PATH),
      this.loadSceneTexture(DAILY_CARD_TILES_TEXTURE_KEY, DAILY_CARD_TILES_PATH),
      TextureCache.load(DAILY_PLATES_TEXTURE_KEY, DAILY_PLATES_TEXTURE_PATH),
      this.loadSceneTexture(DAILY_BACK_BUTTON_TEXTURE_KEY, DAILY_BACK_BUTTON_PATH),
      this.loadSceneTexture(DAILY_TOOL_BUTTONS_TEXTURE_KEY, DAILY_TOOL_BUTTONS_PATH),
      this.loadSceneTexture(DAILY_TOOL_PANELS_TEXTURE_KEY, DAILY_TOOL_PANELS_PATH),
      this.loadSceneTexture(this.level.recipeCard.textureKey, this.level.recipeCard.path),
      TextureCache.load(COIN_ICON_TEXTURE_KEY, COIN_ICON_TEXTURE_PATH),
      TextureCache.load(BOWL_TUTORIAL_HAND_TEXTURE_KEY, BOWL_TUTORIAL_HAND_ASSET),
      ...getDailyLimitedPlayableFruitIds(this.level).map((fruitId) => (
        this.loadSceneTexture(textureKey(fruitId), dailyFruitAssetPath(fruitId))
      )),
    ]);
    this.loaded = true;
    this.refreshLayout();
    this.applyBackground();
    this.renderTopHudPill();
    this.renderProgressBar();
    this.renderMainBoardFrame();
    this.applyBackButtonTexture();
    this.coinBar.refreshIcon();
    this.mountToolButtons();
  }

  private async loadThemeAssets(level: DailyThemeLevelDef): Promise<void> {
    this.currentTheme = pickDailyTheme(level.themeId);
    await Promise.all([
      this.loadSceneTexture(level.recipeCard.textureKey, level.recipeCard.path),
      ...getDailyLimitedPlayableFruitIds(level).map((fruitId) =>
        this.loadSceneTexture(textureKey(fruitId), dailyFruitAssetPath(fruitId)),
      ),
    ]);
  }

  private async switchThemeByGm(level: DailyThemeLevelDef): Promise<void> {
    this.level = level;
    this.playingCatchupDay = level.dayOfMonth !== new Date().getDate();
    this.refreshModifierForCurrentLevel();
    await this.loadThemeAssets(level);
    this.refreshLayout();
    this.applyBackground();
    this.renderTopHudPill();
    this.renderMainBoardFrame();
    this.refreshCalendarButton();
    destroyContainerChildren(this.overlayLayer);
    this.startRound();
  }

  private readDailyRuleIntroState(): DailyLimitedRuleIntroState {
    const stored = PersistService.readJSON<Partial<DailyLimitedRuleIntroState>>(DAILY_LIMITED_RULE_INTRO_STATE_KEY);
    return {
      seenDateByTheme: {
        ...(stored?.seenDateByTheme ?? {}),
      },
    };
  }

  private writeDailyRuleIntroState(state: DailyLimitedRuleIntroState): void {
    PersistService.writeJSON(DAILY_LIMITED_RULE_INTRO_STATE_KEY, {
      seenDateByTheme: { ...state.seenDateByTheme },
    });
  }

  private hasSeenDailyRuleIntroToday(): boolean {
    const state = this.readDailyRuleIntroState();
    return state.seenDateByTheme[this.level.themeId] === getLocalDayKey();
  }

  private markDailyRuleIntroSeenToday(): void {
    const state = this.readDailyRuleIntroState();
    state.seenDateByTheme[this.level.themeId] = getLocalDayKey();
    this.writeDailyRuleIntroState(state);
  }

  // ==================== 静态 UI 搭建 ====================

  private buildStaticUi(): void {
    this.container.addChild(
      this.bgLayer,
      this.boardFrameLayer,
      this.hudLayer,
      this.progressLayer,
      this.orderPlateLayer,
      this.cardLayer,
      this.liftLayer,
      this.bufferLayer,
      this.toolLayer,
      this.statusBadgeLayer,
      this.flyingLayer,
      this.fxLayer,
      this.overlayLayer,
      this.calendarOverlay,
    );
    this.cardLayer.sortableChildren = true;
    this.statusBadgeLayer.eventMode = 'none';
    this.flyingLayer.eventMode = 'none';
    this.fxLayer.eventMode = 'none';
    this.frostHintPill.visible = false;
    this.bufferStatusPill.visible = false;
    this.toolRescueCallout.visible = false;
    this.statusBadgeLayer.addChild(this.frostHintPill, this.bufferStatusPill, this.toolRescueCallout);

    this.applyBackground();

    // 返回按钮（与捞水果完全对齐）
    this.backButtonRoot.eventMode = 'static';
    this.backButtonRoot.cursor = 'pointer';
    this.backButtonSprite.anchor.set(0.5);
    this.backButtonRoot.addChild(this.backButtonSprite);
    attachStorybookPressScale(this.backButtonRoot, 1);
    this.backButtonRoot.on('pointertap', () => {
      AudioManager.playButtonSound();
      if (this.roundStarted && !this.roundEnded) {
        this.trackDailyLimitedEnd(false, 'back_home');
      }
      SceneManager.switchTo('home');
      void tryShowGentleInterstitial({ scene: 'daily_limited_back_home' });
    });
    this.hudLayer.addChild(this.backButtonRoot);

    // 全游戏通用半透明黑色遮罩金币条
    this.coinBar.scale.set(0.86);
    this.coinBar.position.set(116, this.layout.hudY);
    this.hudLayer.addChild(this.coinBar);
    this.coinBar.refresh();

    // 居中主题胶囊标题（精准避让右上微信胶囊）
    this.hudLayer.addChild(this.hudPillBg);
    this.hudTitleText.anchor.set(0.5);
    this.hudTitleText.resolution = 2;
    this.hudLayer.addChild(this.hudTitleText);
    this.renderTopHudPill();

    // 进度条 + 终点闪亮礼盒徽章 + 右侧「手账」日历钮 +「?」规则圆钮
    this.progressLayer.addChild(this.progressTrack, this.progressFill, this.progressGiftBadge, this.progressLabel);
    this.buildCalendarButton();
    this.buildRuleHelpButton();
    this.progressLayer.addChild(this.calendarBtn, this.ruleHelpBtn);
    this.renderProgressBar();

    // GM 测试按钮（仅微信开发者工具可见，贴野餐布右上边缘，杜绝与手账/?按钮重叠）
    if (isWxDevtoolsSimulator()) {
      const gmBtn = createStorybookButton('GM测试', 96, 36, 'orange', 16);
      gmBtn.position.set(Game.logicWidth - 58, this.layout.picnicTop + 14);
      gmBtn.on('pointertap', () => {
        AudioManager.playButtonSound();
        this.showGmPanel();
      });
      this.hudLayer.addChild(gmBtn);
    }

    this.layoutBackButton();
    this.renderMainBoardFrame();
    this.mountToolButtons();
  }

  private buildCalendarButton(): void {
    this.calendarBtn.eventMode = 'static';
    this.calendarBtn.cursor = 'pointer';
    attachStorybookPressScale(this.calendarBtn, 1);
    this.calendarBtn.on('pointertap', () => {
      AudioManager.playButtonSound();
      this.calendarOverlay.open(this.level.dayOfMonth);
    });
    this.refreshCalendarButton();
  }

  private refreshCalendarButton(): void {
    destroyContainerChildren(this.calendarBtn);
    const summary = getMonthlyJournalSummary();
    const w = 132;
    const h = 34;
    this.calendarBtn.hitArea = new PIXI.Rectangle(-w / 2, -h / 2, w, h);

    const bg = new PIXI.Graphics();
    bg.beginFill(0x4a2410, 0.16);
    bg.drawRoundedRect(-w / 2 + 1, -h / 2 + 3, w, h, h / 2);
    bg.endFill();
    bg.beginFill(0xfff5db, 0.98);
    bg.lineStyle(2.5, 0x5c3318, 1);
    bg.drawRoundedRect(-w / 2, -h / 2, w, h, h / 2);
    bg.endFill();
    this.calendarBtn.addChild(bg);

    // 迷你手绘日历图标徽章
    const iconX = -w / 2 + 20;
    const cal = new PIXI.Graphics();
    cal.beginFill(0xfffdf6, 1);
    cal.lineStyle(2, 0x5c3318, 1);
    cal.drawRoundedRect(iconX - 10, -10, 20, 20, 4);
    cal.endFill();
    cal.beginFill(0xe85a3b, 1);
    cal.drawRoundedRect(iconX - 10, -10, 20, 7, 3);
    cal.endFill();
    this.calendarBtn.addChild(cal);

    const txt = new PIXI.Text(`手账 ${summary.clearedCount}/${summary.daysInMonth}`, {
      fontFamily: FONT,
      fontSize: 15,
      fill: 0x5c3014,
      fontWeight: '900',
    });
    txt.anchor.set(0.5);
    txt.resolution = 2;
    txt.position.set(14, 0);
    this.calendarBtn.addChild(txt);

    // 有可领月度集饮宝箱时显示珊瑚红点提醒
    if (summary.hasClaimableMilestone) {
      const dot = new PIXI.Graphics();
      dot.beginFill(0xeb4c3b, 1);
      dot.lineStyle(2, 0xfffef8, 1);
      dot.drawCircle(w / 2 - 4, -h / 2 + 3, 7);
      dot.endFill();
      this.calendarBtn.addChild(dot);
    }

    this.calendarBtn.position.set(Game.logicWidth - 148, this.layout.progressY);
  }

  private buildRuleHelpButton(): void {
    destroyContainerChildren(this.ruleHelpBtn);
    const r = 18;
    this.ruleHelpBtn.eventMode = 'static';
    this.ruleHelpBtn.cursor = 'pointer';
    this.ruleHelpBtn.hitArea = new PIXI.Circle(0, 0, r + 6);

    const bg = new PIXI.Graphics();
    bg.beginFill(0x4a2410, 0.16);
    bg.drawCircle(1, 3, r);
    bg.endFill();
    bg.beginFill(0xfff7e4, 0.98);
    bg.lineStyle(2.5, 0x5c3318, 1);
    bg.drawCircle(0, 0, r);
    bg.endFill();
    this.ruleHelpBtn.addChild(bg);

    const badge = new PIXI.Graphics();
    badge.beginFill(0xf08c2b, 1);
    badge.drawCircle(0, 0, r - 4.5);
    badge.endFill();
    const qMark = new PIXI.Text('?', {
      fontFamily: FONT,
      fontSize: 20,
      fill: 0xfffef8,
      fontWeight: '900',
      stroke: 0x5c2e12,
      strokeThickness: 3,
    });
    qMark.anchor.set(0.5);
    qMark.resolution = 2;
    qMark.position.set(0, -0.5);

    this.ruleHelpBtn.addChild(badge, qMark);
    attachStorybookPressScale(this.ruleHelpBtn, 1);
    this.ruleHelpBtn.on('pointertap', () => {
      AudioManager.playButtonSound();
      this.showDailyRuleIntroPanel(true);
    });
    this.ruleHelpBtn.position.set(Game.logicWidth - 56, this.layout.progressY);
  }

  private applyBackground(): void {
    const W = Game.logicWidth;
    const H = Game.logicHeight;
    destroyContainerChildren(this.bgLayer);

    const tex = TextureCache.get(DAILY_MEADOW_BG_TEXTURE_KEY);
    if (tex) {
      const sp = new PIXI.Sprite(tex);
      const scale = Math.max(W / tex.width, H / tex.height);
      sp.scale.set(scale);
      // 顶对齐 y=0，让顶部手绘木台边与奶白花边雨棚稳稳承托 HUD，不裁掉顶部细节
      sp.position.set(Math.round((W - tex.width * scale) / 2), 0);
      this.bgLayer.addChild(sp);
      return;
    }

    // 贴图未就绪时的清爽翡翠果园草坪兜底
    const g = new PIXI.Graphics();
    g.beginFill(0x63cc84);
    g.drawRect(0, 0, W, H * 0.55);
    g.endFill();
    g.beginFill(0x45b470);
    g.drawRect(0, H * 0.5, W, H * 0.5);
    g.endFill();
    this.bgLayer.addChild(g);
  }

  private applyBackButtonTexture(): void {
    const tex = TextureCache.get(DAILY_BACK_BUTTON_TEXTURE_KEY);
    if (!tex) {
      return;
    }
    this.backButtonSprite.texture = tex;
    this.layoutBackButton();
  }

  private layoutBackButton(): void {
    const tex = this.backButtonSprite.texture;
    this.backButtonRoot.position.set(52, this.layout.hudY);
    this.backButtonRoot.hitArea = new PIXI.Circle(0, 0, 36);
    if (!tex || tex === PIXI.Texture.EMPTY) {
      return;
    }
    const target = 64;
    const scale = target / Math.max(1, Math.max(tex.width, tex.height));
    this.backButtonSprite.scale.set(scale);
  }

  private renderTopHudPill(): void {
    const y = this.layout.hudY;
    const monthNum = new Date().getMonth() + 1;
    const prefix = this.playingCatchupDay ? `${monthNum}月${this.level.dayOfMonth}日` : '每日限定';
    const label = `· ${prefix} · ${this.level.drinkName} ·`;
    this.hudTitleText.text = label;
    this.hudTitleText.style.fill = 0xfffef6;
    this.hudTitleText.style.stroke = 0x24140a;
    this.hudTitleText.scale.set(1);

    // 精准位于金币条（右侧 ~248）与微信胶囊之间（动态避让真机胶囊宽度，杜绝标题被胶囊遮挡）
    const pillLeft = 260;
    const capsule = typeof wx !== 'undefined'
      ? (wx.getMenuButtonBoundingClientRect?.() as { left?: number; top?: number } | undefined)
      : undefined;
    const capsuleLeft = capsule?.left ?? 0;
    const capsuleLeftDesign = capsuleLeft > 0
      ? Math.floor((capsuleLeft * Game.dpr - Game.stageOffsetX) / Game.scale)
      : 556;
    const pillRight = Math.min(556, Math.max(468, capsuleLeftDesign - 14));
    const maxPillW = pillRight - pillLeft;
    const pillCx = Math.round((pillLeft + pillRight) / 2);
    const desiredW = Math.min(maxPillW, Math.max(216, Math.ceil(this.hudTitleText.width + 40)));
    const pillH = 48;

    if (this.hudTitleText.width > desiredW - 26) {
      this.hudTitleText.scale.set((desiredW - 26) / this.hudTitleText.width);
    }
    this.hudTitleText.position.set(pillCx, y - 1);

    // 高对比度深森墨绿/焦糖木质胶囊（参考头部竞品居中深色日期牌，在浅色雨棚与草坪间一眼定焦点）
    const fillCol = this.playingCatchupDay ? 0x1e6b85 : 0x25573a;
    const strokeCol = 0x3b2110;
    const innerRim = this.playingCatchupDay ? 0x8be2f7 : 0x8be0a2;

    const g = this.hudPillBg;
    g.clear();
    g.beginFill(0x1b3d28, 0.28);
    g.drawRoundedRect(pillCx - desiredW / 2 + 1, y - pillH / 2 + 4, desiredW, pillH, pillH / 2);
    g.endFill();
    g.beginFill(fillCol, 0.98);
    g.lineStyle(4, strokeCol, 1);
    g.drawRoundedRect(pillCx - desiredW / 2, y - pillH / 2, desiredW, pillH, pillH / 2);
    g.endFill();
    g.lineStyle(0);
    g.beginFill(0xffffff, 0.22);
    g.drawRoundedRect(pillCx - desiredW / 2 + 16, y - pillH / 2 + 5, desiredW - 32, 10, 5);
    g.endFill();
    g.lineStyle(1.8, innerRim, 0.65);
    g.drawRoundedRect(pillCx - desiredW / 2 + 4, y - pillH / 2 + 4, desiredW - 8, pillH - 8, (pillH - 8) / 2);
  }

  private renderProgressBar(): void {
    const y = this.layout.progressY;
    const total = Math.max(1, this.targetCount());
    const done = Math.min(total, this.collected);
    const ratio = done / total;

    const labelX = 36;
    this.progressLabel.text = `${done}/${total}`;
    this.progressLabel.anchor.set(0, 0.5);
    this.progressLabel.resolution = 2;
    this.progressLabel.position.set(labelX, y);

    const trackX = labelX + 64;
    const trackRight = Game.logicWidth - 252;
    const trackW = Math.max(160, trackRight - trackX);
    const trackH = 20;
    const segments = Math.max(1, Math.round(total / DAILY_ICE_BOWL_CAPACITY));

    // 参考《砖了个砖》：高对比深焙棕进度槽 + 鲜明金橙果汁填充 + 终点闪亮手绘礼盒图标
    this.progressTrack.clear();
    this.progressTrack.beginFill(0x16522e, 0.25);
    this.progressTrack.drawRoundedRect(trackX, y - trackH / 2 + 3, trackW, trackH, trackH / 2);
    this.progressTrack.endFill();
    this.progressTrack.beginFill(0x3f2312, 0.96);
    this.progressTrack.lineStyle(2.8, 0x261208, 1);
    this.progressTrack.drawRoundedRect(trackX, y - trackH / 2, trackW, trackH, trackH / 2);
    this.progressTrack.endFill();

    this.progressFill.clear();
    if (ratio > 0) {
      const fillW = Math.max(trackH, Math.round((trackW - 4) * ratio));
      this.progressFill.beginFill(0xffbd2e, 1);
      this.progressFill.drawRoundedRect(trackX + 2, y - trackH / 2 + 2, fillW, trackH - 4, (trackH - 4) / 2);
      this.progressFill.endFill();
      this.progressFill.beginFill(0xfff4a8, 0.85);
      this.progressFill.drawRoundedRect(trackX + 6, y - trackH / 2 + 4, Math.max(8, fillW - 10), 5, 3);
      this.progressFill.endFill();
    }

    if (segments > 1) {
      this.progressFill.lineStyle(2, 0x2a1409, 0.55);
      for (let i = 1; i < segments; i += 1) {
        const sx = trackX + Math.round((trackW * i) / segments);
        this.progressFill.moveTo(sx, y - trackH / 2 + 2);
        this.progressFill.lineTo(sx, y + trackH / 2 - 2);
      }
    }

    // 进度条右端闪亮小礼盒（直观预告：集满即可领取 50 金币 + 秘制配方卡！）
    destroyContainerChildren(this.progressGiftBadge);
    this.progressGiftBadge.position.set(trackRight + 4, y - 1);
    const gift = new PIXI.Graphics();
    gift.beginFill(0x174d2c, 0.25);
    gift.drawRoundedRect(-14, -9, 28, 25, 6);
    gift.endFill();
    // 珊瑚红礼盒身
    gift.beginFill(0xe84a3c, 1);
    gift.lineStyle(2.4, 0x45200e, 1);
    gift.drawRoundedRect(-14, -10, 28, 22, 5);
    gift.endFill();
    // 顶盖
    gift.beginFill(0xff6b57, 1);
    gift.lineStyle(2.4, 0x45200e, 1);
    gift.drawRoundedRect(-16, -15, 32, 9, 4);
    gift.endFill();
    // 金色丝带
    gift.lineStyle(0);
    gift.beginFill(0xffd747, 1);
    gift.drawRect(-3, -15, 6, 27);
    gift.endFill();
    // 顶部蝴蝶结
    gift.lineStyle(2, 0x45200e, 1);
    gift.beginFill(0xffd747, 1);
    gift.drawCircle(-4.5, -17, 4.5);
    gift.drawCircle(4.5, -17, 4.5);
    gift.endFill();
    // 闪耀金色四角星点缀（纯 core Graphics 多边形，零 @pixi/graphics-extras 依赖）
    gift.lineStyle(0);
    gift.beginFill(0xfff694, 0.96);
    const drawSparkle = (cx: number, cy: number, rOut: number, rIn: number): void => {
      gift.moveTo(cx, cy - rOut);
      gift.lineTo(cx + rIn, cy - rIn);
      gift.lineTo(cx + rOut, cy);
      gift.lineTo(cx + rIn, cy + rIn);
      gift.lineTo(cx, cy + rOut);
      gift.lineTo(cx - rIn, cy + rIn);
      gift.lineTo(cx - rOut, cy);
      gift.lineTo(cx - rIn, cy - rIn);
      gift.closePath();
    };
    drawSparkle(15, -15, 6.5, 2.0);
    drawSparkle(-16, -12, 4.8, 1.5);
    gift.endFill();
    this.progressGiftBadge.addChild(gift);
  }

  private renderMainBoardFrame(): void {
    destroyContainerChildren(this.boardFrameLayer);
    const W = Game.logicWidth;
    const frameW = W - 26;
    const frameH = this.layout.boardHeight;
    const frameX = Math.round((W - frameW) / 2);
    const frameY = this.layout.boardTop;
    const frameCx = Math.round(W / 2);
    const radius = 26;
    const rim = 13;

    // 1. 落地冷翠绿柔和草坪投影（参考《砖了个砖》一体暖木主棋盘，与鲜绿背景形成强烈立体层次）
    const g = new PIXI.Graphics();
    g.beginFill(0x134f2b, 0.30);
    g.drawRoundedRect(frameX + 2, frameY + 8, frameW, frameH, radius);
    g.endFill();

    // 2. 暖焦糖橡木立体外框（深焦糖底唇 + 温暖蜜木主体 + 顶部日光木边高光 + 巧克力粗墨线）
    g.beginFill(0x8c4b1a, 1);
    g.lineStyle(4.5, 0x46220e, 1);
    g.drawRoundedRect(frameX, frameY + 3, frameW, frameH, radius);
    g.endFill();

    g.beginFill(0xc97b32, 1);
    g.lineStyle(4.5, 0x46220e, 1);
    g.drawRoundedRect(frameX, frameY, frameW, frameH - 4, radius);
    g.endFill();

    // 木框顶部暖光倒角
    g.lineStyle(0);
    g.beginFill(0xebb063, 0.55);
    g.drawRoundedRect(frameX + 14, frameY + 4, frameW - 28, 6, 3);
    g.endFill();

    // 3. 棋盘内凹柔光浅薄荷亚麻底垫（比亮白牌面微暗偏凉，让纯白亮牌、蜜金目标牌与鲜艳水果瞬间跳出！）
    const innerX = frameX + rim;
    const innerY = frameY + rim;
    const innerW = frameW - rim * 2;
    const innerH = frameH - rim * 2 - 3;
    g.beginFill(0xd3ebd2, 1);
    g.lineStyle(3, 0x6b3b18, 1);
    g.drawRoundedRect(innerX, innerY, innerW, innerH, radius - 9);
    g.endFill();

    // 内框顶部与左侧柔和木檐内影（增加下凹棋盘的触感深度）
    g.lineStyle(0);
    g.beginFill(0x93b896, 0.42);
    g.drawRoundedRect(innerX + 2, innerY + 2, innerW - 4, 10, 8);
    g.endFill();

    // 堆叠区左右 4 列与上下两排轻柔分界线
    const stacksTop = frameY + this.layout.boardPadTop;
    const dividerY = this.layout.dividerY;
    g.lineStyle(2, 0x9fc4a0, 0.52);
    g.moveTo(frameCx, stacksTop + 6);
    g.lineTo(frameCx, dividerY - 16);

    // 4. 堆叠区与 3×8 平铺区之间的一体雕刻暖木横梁（彻底消除两个孤立碎盒子的割裂感！）
    const barH = 12;
    g.beginFill(0xb86d28, 1);
    g.lineStyle(2.5, 0x522911, 1);
    g.drawRoundedRect(innerX + 10, dividerY - barH / 2, innerW - 20, barH, barH / 2);
    g.endFill();
    g.lineStyle(0);
    g.beginFill(0xe8ad62, 0.55);
    g.drawRoundedRect(innerX + 20, dividerY - barH / 2 + 2.5, innerW - 40, 3.5, 2);
    g.endFill();

    // 下半 3×8 平铺区微暖浅奶绿底垫，柔和区分上下功能分区
    const flatBgY = this.layout.flatAreaY - 8;
    const flatBgH = innerY + innerH - flatBgY - 6;
    if (flatBgH > 20) {
      g.beginFill(0xe0f2de, 0.72);
      g.drawRoundedRect(innerX + 6, flatBgY, innerW - 12, flatBgH, 14);
      g.endFill();
    }

    this.boardFrameLayer.addChild(g);

    // 5. 复古珊瑚红白格子野餐布（位于主棋盘正下方，统一承托「上排5只白瓷圆碟 + 下排一体8槽暖木长托盘」，彻底汇聚下半视觉热区！）
    const picnicX = Math.round((W - this.layout.picnicWidth) / 2);
    const picnicY = this.layout.picnicTop;
    const picnicShadow = new PIXI.Graphics();
    picnicShadow.beginFill(0x134f2b, 0.28);
    picnicShadow.drawRoundedRect(picnicX + 10, picnicY + 10, this.layout.picnicWidth - 20, this.layout.picnicHeight - 8, 26);
    picnicShadow.endFill();
    this.boardFrameLayer.addChild(picnicShadow);

    const clothTex = TextureCache.get(DAILY_PICNIC_CLOTH_TEXTURE_KEY);
    if (clothTex) {
      const clothSp = new PIXI.Sprite(clothTex);
      clothSp.anchor.set(0.5);
      clothSp.width = this.layout.picnicWidth;
      clothSp.height = this.layout.picnicHeight;
      clothSp.position.set(frameCx, Math.round(picnicY + this.layout.picnicHeight / 2));
      this.boardFrameLayer.addChild(clothSp);
    } else {
      const clothFallback = new PIXI.Graphics();
      clothFallback.beginFill(0xe57a6e, 1);
      clothFallback.lineStyle(4, 0xfff8eb, 1);
      clothFallback.drawRoundedRect(picnicX + 8, picnicY, this.layout.picnicWidth - 16, this.layout.picnicHeight, 22);
      clothFallback.endFill();
      this.boardFrameLayer.addChild(clothFallback);
    }
  }

  // ==================== 开局发牌 & 状态流转 ====================

  private startRound(): void {
    this.roundStarted = true;
    this.roundEnded = false;
    this.clearRewardGranted = false;
    this.lastClearRewardCoins = DAILY_LIMITED_CLEAR_REWARD_COINS;
    this.lastClearRewardWasFirstToday = true;
    this.collected = 0;
    this.collectedByFruit = {};
    this.targetComboCount = 0;
    this.lastTargetHitAtMs = 0;
    this.bufferClearsThisRound = 0;
    this.targetComboCount = 0;
    this.lastTargetHitAtMs = 0;
    this.activeComboBanner = null;
    this.frozenCardsActive = false;
    this.currentDeadlock = { severity: 'none', recommendedTools: [], canUnlockExtraSlot: false };
    this.stopDeadlockGuidance();
    this.clearStatusBadges();
    this.refreshModifierForCurrentLevel();
    this.nextLiftCardId = 1;
    this.bufferMatchResolving = false;
    this.animatingBufferMatchIndexes = [];
    this.extraBufferSlotUnlocked = false;
    this.unlockBufferAdBusy = false;
    this.toolRewardedAdBusy = false;
    this.failReviveAdBusy = false;
    this.failedBufferCardId = null;
    this.roundStartTs = Date.now();
    this.cardClicksThisRound = 0;
    this.targetHitsThisRound = 0;
    this.bufferAddsThisRound = 0;
    this.maxBufferSizeThisRound = 0;
    this.toolUsesThisRound = { shuffle: 0, undo: 0, lift: 0 };
    this.cards.length = 0;
    this.buffer.length = 0;
    this.history.length = 0;
    this.roundDealSeed = hashString(`${this.level.themeId}|${Date.now()}|${Math.random()}`);

    destroyContainerChildren(this.overlayLayer);
    this.exitBufferPanic();
    destroyContainerChildren(this.cardLayer);
    destroyContainerChildren(this.liftLayer);
    destroyContainerChildren(this.bufferLayer);
    destroyContainerChildren(this.orderPlateLayer);
    destroyContainerChildren(this.flyingLayer);
    destroyContainerChildren(this.fxLayer);
    this.bufferIncomingHidden.clear();
    this.bowlIncomingHidden.clear();
    this.clearAllRenderCaches();
    this.toolCounts = {
      shuffle: this.level.toolCounts.shuffle,
      undo: this.level.toolCounts.undo,
      lift: this.level.toolCounts.lift,
    };

    const deal = generateDailyLimitedDeal(this.level, this.roundDealSeed, this.currentModifier);
    const frozenFlatSet = new Set<number>(deal.frozenFlatIndexes);
    this.frozenCardsActive = frozenFlatSet.size > 0;
    const allCards = [
      ...deal.flat.map((fruitId, flatIdx) => ({ fruitId, zone: 'lift' as const, frozen: frozenFlatSet.has(flatIdx) })),
      ...deal.stack.map((fruitId) => ({ fruitId, zone: 'stack' as const, frozen: false })),
    ];
    const stackDepthBySlot = new Array<number>(DAILY_STACK_SLOTS).fill(0);
    allCards.forEach((entry, index) => {
      if (entry.zone === 'lift') {
        this.cards.push({
          id: `flat_${index}`,
          fruitId: entry.fruitId,
          columnIndex: index % DAILY_FLAT_COLS,
          stackBand: 0,
          depthIndex: Math.floor(index / DAILY_FLAT_COLS),
          zone: 'lift',
          removed: false,
          frozen: entry.frozen,
        });
        return;
      }
      const stackIndex = index - deal.flat.length;
      const slot = stackIndex % DAILY_STACK_SLOTS;
      const columnIndex = slot % DAILY_CARD_COLS;
      const stackBand = Math.floor(slot / DAILY_CARD_COLS);
      const depthIndex = stackDepthBySlot[slot]!;
      stackDepthBySlot[slot] = depthIndex + 1;
      this.cards.push({
        id: `stack_${index}`,
        fruitId: entry.fruitId,
        columnIndex,
        stackBand,
        depthIndex,
        zone: 'stack',
        removed: false,
      });
    });

    this.refreshLayout();
    this.renderTopHudPill();
    this.renderMainBoardFrame();
    this.refreshCalendarButton();
    this.mountToolButtons();
    this.renderAll();
    this.playRoundEntranceChoreography();

    trackAdEntryShow(
      {
        scene: 'daily_limited_unlock_buffer_slot',
        levelId: this.level.themeId,
        extra: { day_of_month: this.level.dayOfMonth },
      },
      DAILY_LIMITED_REWARDED_AD_UNIT_ID,
    );
    analytics.track('daily_limited_start', {
      mode: 'daily_limited',
      level_id: this.level.dayOfMonth,
      theme_id: this.level.themeId,
      drink_name: this.level.drinkName,
      target_count: this.targetCount(),
      buffer_size: this.activeBufferSize(),
    });
  }

  private renderAll(): void {
    this.refreshGameStateCaches();
    this.renderProgressBar();
    this.renderOrderPlates();
    this.renderCards();
    this.renderLiftCards();
    this.renderBuffer();
    this.updateToolButtons();
  }

  /** 开局从棋盘中心向外发牌波浪 + 顶部订单盘/底部道具栏轻快入场（100% 非阻塞，不出现隐身空盘） */
  private playRoundEntranceChoreography(): void {
    const cx = Game.logicWidth * 0.5;
    const cy = this.layout.boardTop + Math.round(this.layout.boardHeight * 0.5);
    const cardNodes = [
      ...this.cardLayer.children,
      ...this.liftLayer.children,
    ] as PIXI.Container[];

    const cardItems = cardNodes.map((node) => {
      const body = (node.children[0] as PIXI.Container | undefined) ?? node;
      const baseY = body.y;
      const dist = Math.hypot(node.x - cx, node.y - cy);
      return { node, body, baseY, delay: Math.min(0.16, dist / 2200), dur: 0.22 };
    });
    for (const c of cardItems) {
      c.node.alpha = 0.32;
      c.body.scale.set(0.8);
      c.body.y = c.baseY - 14;
    }

    const plateItems = (this.orderPlateLayer.children as PIXI.Container[]).map((node, idx) => ({
      node,
      baseY: node.y,
      delay: idx * 0.035,
      dur: 0.2,
    }));
    for (const p of plateItems) {
      p.node.alpha = 0.35;
      p.node.y = p.baseY - 12;
    }

    const toolItems = (this.toolLayer.children as PIXI.Container[]).map((node, idx) => ({
      node,
      baseY: node.y,
      delay: 0.06 + idx * 0.04,
      dur: 0.2,
    }));
    for (const t of toolItems) {
      t.node.alpha = 0.35;
      t.node.y = t.baseY + 22;
    }

    let elapsed = 0;
    const totalDur = 0.4;
    const tick = (): void => {
      if (!this.container.parent || this.container.destroyed) {
        this.removeTransientTicker(tick);
        return;
      }
      elapsed += Math.min(0.05, Game.ticker.deltaMS / 1000);

      for (const c of cardItems) {
        if (c.node.destroyed || c.body.destroyed) continue;
        const p = Math.max(0, Math.min(1, (elapsed - c.delay) / c.dur));
        if (p <= 0) continue;
        const ease = 1 - Math.pow(1 - p, 3);
        const pop = p < 0.72 ? 0.8 + (p / 0.72) * 0.25 : 1.05 - ((p - 0.72) / 0.28) * 0.05;
        c.node.alpha = 0.32 + 0.68 * Math.min(1, p * 1.6);
        c.body.scale.set(pop);
        c.body.y = c.baseY - (1 - ease) * 14;
      }

      for (const pl of plateItems) {
        if (pl.node.destroyed) continue;
        const p = Math.max(0, Math.min(1, (elapsed - pl.delay) / pl.dur));
        const ease = 1 - Math.pow(1 - p, 3);
        pl.node.alpha = 0.35 + 0.65 * p;
        pl.node.y = pl.baseY - (1 - ease) * 12;
      }

      for (const t of toolItems) {
        if (t.node.destroyed) continue;
        const p = Math.max(0, Math.min(1, (elapsed - t.delay) / t.dur));
        const ease = 1 - Math.pow(1 - p, 3);
        t.node.alpha = 0.35 + 0.65 * p;
        t.node.y = t.baseY + (1 - ease) * 22;
      }

      if (elapsed >= totalDur) {
        for (const c of cardItems) {
          if (!c.node.destroyed && !c.body.destroyed) {
            c.node.alpha = 1;
            c.body.scale.set(1);
            c.body.y = c.baseY;
          }
        }
        for (const pl of plateItems) {
          if (!pl.node.destroyed) {
            pl.node.alpha = 1;
            pl.node.y = pl.baseY;
          }
        }
        for (const t of toolItems) {
          if (!t.node.destroyed) {
            t.node.alpha = 1;
            t.node.y = t.baseY;
          }
        }
        this.removeTransientTicker(tick);
      }
    };
    this.addTransientTicker(tick);
  }

  private refreshGameStateCaches(): void {
    if (this.targetFruitSet.size !== this.level.targets.length) {
      this.targetFruitSet = new Set(this.level.targets.map((target) => target.fruitId));
    }

    if (this.topStackIdBySlot.length !== DAILY_STACK_SLOTS) {
      this.topStackIdBySlot.length = DAILY_STACK_SLOTS;
    }
    if (this.nextBelowStackIdBySlot.length !== DAILY_STACK_SLOTS) {
      this.nextBelowStackIdBySlot.length = DAILY_STACK_SLOTS;
    }
    if (this.topDepthBySlot.length !== DAILY_STACK_SLOTS) {
      this.topDepthBySlot.length = DAILY_STACK_SLOTS;
    }
    for (let slot = 0; slot < DAILY_STACK_SLOTS; slot += 1) {
      this.topStackIdBySlot[slot] = null;
      this.nextBelowStackIdBySlot[slot] = null;
      this.topDepthBySlot[slot] = -1;
    }
    const secondDepth: number[] = new Array(DAILY_STACK_SLOTS).fill(-1);
    for (const card of this.cards) {
      if (card.zone !== 'stack' || card.removed) {
        continue;
      }
      const col = card.columnIndex;
      const band = card.stackBand;
      if (col < 0 || col >= DAILY_CARD_COLS || band < 0 || band >= DAILY_STACK_BANDS) {
        continue;
      }
      const slot = col + band * DAILY_CARD_COLS;
      if (card.depthIndex > this.topDepthBySlot[slot]!) {
        secondDepth[slot] = this.topDepthBySlot[slot]!;
        this.nextBelowStackIdBySlot[slot] = this.topStackIdBySlot[slot] ?? null;
        this.topDepthBySlot[slot] = card.depthIndex;
        this.topStackIdBySlot[slot] = card.id;
      } else if (card.depthIndex > secondDepth[slot]!) {
        secondDepth[slot] = card.depthIndex;
        this.nextBelowStackIdBySlot[slot] = card.id;
      }
    }
  }

  private clearStackRenderCache(): void {
    this.mountedStackCardViews.clear();
  }

  private clearLiftRenderCache(): void {
    this.mountedLiftCardViews.clear();
  }

  private clearBufferRenderCache(): void {
    if (this.bufferStaticView && !this.bufferStaticView.destroyed) {
      this.bufferStaticView.destroy({ children: true });
    }
    if (this.bufferDynamicLayer && !this.bufferDynamicLayer.destroyed) {
      this.bufferDynamicLayer.destroy({ children: true });
    }
    this.bufferStaticView = null;
    this.bufferStaticSignature = '';
    this.bufferDynamicLayer = null;
    this.mountedBufferContents.clear();
  }

  private clearOrderPlateRenderCache(): void {
    this.orderPlateViews.clear();
    this.orderPlatesSignature = '';
  }

  private clearAllRenderCaches(): void {
    this.clearStackRenderCache();
    this.clearLiftRenderCache();
    this.clearBufferRenderCache();
    this.clearOrderPlateRenderCache();
  }

  // ==================== 野餐布放大版目标白瓷盘（实物藤编垫 + 放大原版瓷盘 + 盘沿鎏金弧 + 日光星芒活态特效，零平面文本框！） ====================

  private renderOrderPlates(): void {
    const W = Game.logicWidth;
    const bowlSlots = this.getBowlSlots();
    const plateSize = this.layout.plateSize;
    const gap = this.layout.plateGap;
    const cy = this.layout.plateCenterY;
    const totalW = bowlSlots.length * plateSize + Math.max(0, bowlSlots.length - 1) * gap;
    const startX = Math.round((W - totalW) / 2);

    const plateSheetTex = TextureCache.get(DAILY_PLATES_TEXTURE_KEY);
    const coasterTex = TextureCache.get(DAILY_PLATE_COASTER_TEXTURE_KEY);
    const badgesTex = TextureCache.get(DAILY_TARGET_BADGES_TEXTURE_KEY);
    const layoutSig = `${this.level.themeId}|${plateSize}|${gap}|${cy}|${plateSheetTex ? 1 : 0}|${coasterTex ? 1 : 0}|${badgesTex ? 1 : 0}|`
      + bowlSlots.map((s) => `${s.fruitId}|${s.capacity}`).join(',');
    if (this.orderPlatesSignature !== layoutSig) {
      destroyContainerChildren(this.orderPlateLayer);
      this.orderPlateViews.clear();
      this.orderPlatesSignature = layoutSig;
    }

    for (let i = 0; i < bowlSlots.length; i += 1) {
      const slot = bowlSlots[i]!;
      const cx = Math.round(startX + i * (plateSize + gap) + plateSize / 2);
      const targetCollected = this.collectedByFruit[slot.fruitId] ?? 0;
      const filled = Math.max(0, Math.min(slot.capacity, targetCollected - slot.start));
      const hiding = this.bowlIncomingHidden.get(i) ?? 0;
      const visibleFilled = Math.max(0, filled - hiding);

      let view = this.orderPlateViews.get(i);
      if (!view) {
        view = new DailyOrderPlateView(cx, cy, plateSize, i, bowlSlots.length, slot, {
          plateSheetTexture: plateSheetTex,
          coasterTexture: coasterTex,
          badgesSheetTexture: badgesTex,
          createFruitIcon: (fid, sz) => this.createFruitIcon(fid, sz),
        });
        this.orderPlateLayer.addChild(view.root);
        this.orderPlateViews.set(i, view);
      }
      view.updateState(slot, visibleFilled);
    }

    this.ensureOrderPlateAmbientTicker();
  }

  private ensureOrderPlateAmbientTicker(): void {
    if (this.orderPlateAmbientTicker || this.orderPlateViews.size === 0) {
      return;
    }
    const startedAt = performance.now();
    let prevTs = startedAt;
    const tick = () => {
      if (!this.container.parent || this.orderPlateViews.size === 0) {
        this.stopOrderPlateAmbientTicker();
        return;
      }
      const now = performance.now();
      const dtSec = Math.min(0.05, Math.max(0.001, (now - prevTs) / 1000));
      prevTs = now;
      const elapsedSec = (now - startedAt) / 1000;
      for (const view of this.orderPlateViews.values()) {
        view.updateAmbient(elapsedSec, dtSec);
      }
    };
    this.orderPlateAmbientTicker = tick;
    PIXI.Ticker.shared.add(tick);
  }

  private stopOrderPlateAmbientTicker(): void {
    if (this.orderPlateAmbientTicker) {
      PIXI.Ticker.shared.remove(this.orderPlateAmbientTicker);
      this.orderPlateAmbientTicker = null;
    }
  }

  private bounceOrderPlate(slotIndex: number, justCompleted = false): void {
    const view = this.orderPlateViews.get(slotIndex);
    if (!view || view.root.destroyed) {
      return;
    }
    view.playLandJuice(justCompleted);
  }

  // ==================== 牌堆与 3×8 平铺区（暖木陶瓷手绘牌面） ====================

  private renderCards(): void {
    const boardTop = this.layout.boardTop;
    const startX = this.stackStartX();
    const visibleIds = new Set<string>();

    const badgeReady = TextureCache.get(DAILY_TARGET_BADGES_TEXTURE_KEY) ? 1 : 0;
    const tileReady = TextureCache.get(DAILY_CARD_TILES_TEXTURE_KEY) ? 1 : 0;
    for (let slot = 0; slot < DAILY_STACK_SLOTS; slot += 1) {
      const col = slot % DAILY_CARD_COLS;
      const band = Math.floor(slot / DAILY_CARD_COLS);
      const topCardId = this.topStackIdBySlot[slot] ?? null;
      const x = this.stackCardX(startX, col);
      for (const card of this.cards) {
        if (card.zone !== 'stack' || card.removed || card.columnIndex !== col || card.stackBand !== band) {
          continue;
        }
        const y = this.stackCardY(boardTop, card);
        const clickable = topCardId === card.id;
        const isTarget = clickable && this.isTargetFruit(card.fruitId);
        // 去掉次层偷看与凑3提示：所有被遮挡牌保持立体麻将牌背、非目标牌保持温润瓷面，保留策略挑战感
        const key = clickable
          ? `${card.fruitId}|1|${isTarget ? 1 : 0}|${isTarget ? badgeReady : 0}|${tileReady}|${card.depthIndex}`
          : `back|0|${tileReady}|${card.depthIndex}`;
        visibleIds.add(card.id);
        const existing = this.mountedStackCardViews.get(card.id);
        if (existing && existing.key === key && !existing.view.destroyed) {
          existing.view.position.set(x, y);
          existing.view.zIndex = band * 100 + card.depthIndex;
          continue;
        }
        const justRevealed = Boolean(existing && existing.key.startsWith('back|0|') && clickable);
        if (existing && !existing.view.destroyed) {
          existing.view.destroy({ children: true });
        }
        const view = this.createCardView(card, clickable, isTarget, false);
        view.position.set(x, y);
        view.zIndex = band * 100 + card.depthIndex;
        this.cardLayer.addChild(view);
        this.mountedStackCardViews.set(card.id, { view, key });
        // 掀开上层压牌瞬间：下层刚翻亮的新果牌清脆弹醒一次，带出麻将翻牌手感！
        if (justRevealed) {
          playElasticSquashPop(
            view,
            1.14,
            0.88,
            0.22,
            (fn) => this.addTransientTicker(fn),
            (fn) => this.removeTransientTicker(fn),
          );
          if (isTarget) {
            spawnCrispSparkleBurst(
              this.fxLayer,
              x,
              y,
              0xfff2a6,
              3,
              26,
              (fn) => this.addTransientTicker(fn),
              (fn) => this.removeTransientTicker(fn),
            );
          }
        }
      }
    }

    for (const [cardId, entry] of this.mountedStackCardViews) {
      if (visibleIds.has(cardId)) {
        continue;
      }
      if (!entry.view.destroyed) {
        entry.view.destroy({ children: true });
      }
      this.mountedStackCardViews.delete(cardId);
    }
  }

  private renderLiftCards(): void {
    const { cardW, cardH, cardGap, flatRowGap, flatAreaY } = this.layout;
    const totalW = DAILY_FLAT_COLS * cardW + (DAILY_FLAT_COLS - 1) * cardGap;
    const startX = Math.round((Game.logicWidth - totalW) / 2);

    const visibleIds = new Set<string>();
    const badgeReady = TextureCache.get(DAILY_TARGET_BADGES_TEXTURE_KEY) ? 1 : 0;
    const tileReady = TextureCache.get(DAILY_CARD_TILES_TEXTURE_KEY) ? 1 : 0;
    for (const card of this.cards) {
      if (card.zone !== 'lift' || card.removed) {
        continue;
      }
      const x = startX + card.columnIndex * (cardW + cardGap);
      const yPos = flatAreaY + card.depthIndex * (cardH + flatRowGap);
      const isFrozen = Boolean(card.frozen);
      const isTarget = !isFrozen && this.isTargetFruit(card.fruitId);
      const key = `${card.fruitId}|1|${isTarget ? 1 : 0}|${isTarget ? badgeReady : 0}|${tileReady}|${isFrozen ? 1 : 0}`;
      visibleIds.add(card.id);
      const existing = this.mountedLiftCardViews.get(card.id);
      if (existing && existing.key === key && !existing.view.destroyed) {
        existing.view.position.set(x, yPos);
        continue;
      }
      if (existing && !existing.view.destroyed) {
        existing.view.destroy({ children: true });
      }
      const view = this.createCardView(card, true, isTarget, isFrozen);
      view.position.set(x, yPos);
      this.liftLayer.addChild(view);
      this.mountedLiftCardViews.set(card.id, { view, key });
    }

    for (const [cardId, entry] of this.mountedLiftCardViews) {
      if (visibleIds.has(cardId)) {
        continue;
      }
      if (!entry.view.destroyed) {
        entry.view.destroy({ children: true });
      }
      this.mountedLiftCardViews.delete(cardId);
    }
    this.renderFrostHintPill();
  }

  private clearStatusBadges(): void {
    destroyContainerChildren(this.frostHintPill);
    this.frostHintPill.visible = false;
    destroyContainerChildren(this.bufferStatusPill);
    this.bufferStatusPill.visible = false;
    destroyContainerChildren(this.toolRescueCallout);
    this.toolRescueCallout.visible = false;
  }

  /** 微冰词条生效期间，在平铺垫顶沿显示一条清凉简洁的破冰提示条，破冰后自动隐藏 */
  private renderFrostHintPill(): void {
    destroyContainerChildren(this.frostHintPill);
    if (!this.frozenCardsActive || this.roundEnded) {
      this.frostHintPill.visible = false;
      return;
    }
    this.frostHintPill.visible = true;
    const needTargets = Math.max(0, 2 - this.collected);
    const txt = new PIXI.Text(`❄ 消 1 次三消或再捞 ${needTargets} 颗目标果破冰`, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 18,
      fill: 0xf2fbff,
      fontWeight: '900',
      stroke: 0x134a70,
      strokeThickness: 5,
      lineJoin: 'round',
      dropShadow: true,
      dropShadowColor: 0x0b2a42,
      dropShadowAlpha: 0.45,
      dropShadowBlur: 4,
      dropShadowDistance: 2,
    });
    txt.anchor.set(0.5);
    txt.resolution = 2;
    if (txt.width > Game.logicWidth - 48) txt.scale.set((Game.logicWidth - 48) / txt.width);
    const halo = createSoftWarmAuraSprite(Math.min(Game.logicWidth - 20, Math.ceil(txt.width * 1.18) + 32), 0x103c5c, 0.44);
    halo.scale.y *= 0.28;
    this.frostHintPill.addChild(halo, txt);
    this.frostHintPill.position.set(Math.round(Game.logicWidth / 2), this.layout.dividerY);
  }

  private createCardView(
    card: CardState,
    clickable: boolean,
    isTarget: boolean,
    isFrozen = false,
  ): PIXI.Container {
    const { cardW, cardH } = this.layout;
    const root = new PIXI.Container();
    const cornerR = 12;

    // 卡片本体使用居中子容器，使按下 0.92 缩放围绕中心自然回弹，不破坏堆叠坐标系
    const body = new PIXI.Container();
    body.position.set(cardW / 2, cardH / 2);
    root.addChild(body);
    const hw = cardW / 2;
    const hh = cardH / 2;

    const tileVariant: 0 | 1 | 2 | 3 = !clickable
      ? 2
      : isFrozen
        ? 3
        : isTarget
          ? 1
          : 0;
    const tileTex = this.getCardTileTexture(tileVariant);
    if (tileTex) {
      // 3D 陶瓷麻将牌贴图（单元 160×176 中实体占 152×162，底部含柔和落地影；单外廓描边、零双线割裂！）
      const sp = new PIXI.Sprite(tileTex);
      sp.anchor.set(0.5);
      sp.width = Math.round(cardW * (160 / 152));
      sp.height = Math.round(cardH * (176 / 162));
      sp.position.set(0, 2);
      body.addChild(sp);
    } else {
      // 贴图未就绪时的单一外廓兜底牌（无内部黑横线割裂）
      const cardBg = new PIXI.Graphics();
      if (clickable) {
        const lipColor = isFrozen ? 0x5ab2df : isTarget ? 0xe88d1e : 0x7ab834;
        const borderColor = isFrozen ? 0x20597a : isTarget ? 0x78340a : 0x3b2c14;
        const faceColor = isFrozen ? 0xe8f8ff : isTarget ? 0xfff6c4 : 0xfdfce8;
        cardBg.beginFill(lipColor, 1);
        cardBg.drawRoundedRect(-hw + 1, -hh + 1, cardW - 2, cardH - 2, cornerR);
        cardBg.endFill();
        cardBg.beginFill(faceColor, 1);
        cardBg.drawRoundedRect(-hw + 1, -hh + 1, cardW - 2, cardH - 11, cornerR - 1);
        cardBg.endFill();
        cardBg.lineStyle(2.4, borderColor, 1);
        cardBg.drawRoundedRect(-hw + 1, -hh + 1, cardW - 2, cardH - 2, cornerR);
      } else {
        cardBg.beginFill(0xa7baa6, 1);
        cardBg.lineStyle(1.8, 0x455947, 0.9);
        cardBg.drawRoundedRect(-hw + 1, -hh + 1, cardW - 2, cardH - 2, cornerR);
        cardBg.endFill();
      }
      body.addChild(cardBg);
    }

    // 目标水果柔和日光内晕（藏在水果下方，散发出温暖的日光透亮感，彻底告别生硬平面矩形框！）
    let targetAura: PIXI.Sprite | null = null;
    if (isTarget) {
      targetAura = createSoftWarmAuraSprite(Math.round(cardW * 0.96), 0xffd54f, 0.48);
      targetAura.position.set(0, -5);
      targetAura.blendMode = PIXI.BLEND_MODES.ADD;
      body.addChild(targetAura);
    }

    if (clickable) {
      // 超大饱满完整水果图标（居中落在 3D 陶瓷牌上半釉面，避开下方立体厚度边！）
      const iconSize = Math.min(60, Math.round(Math.min(cardW, cardH) * 0.78));
      const icon = this.createFruitIcon(card.fruitId, iconSize);
      icon.position.set(0, -Math.round(cardH * 0.06));
      icon.alpha = isFrozen ? 0.68 : 1;
      body.addChild(icon);
    }

    // 冰霜壳视觉（微冰特调词条）
    if (isFrozen) {
      const frost = new PIXI.Graphics();
      frost.beginFill(0xdcf5ff, 0.34);
      frost.drawRoundedRect(-hw + 4, -hh + 3, cardW - 8, cardH - 15, cornerR - 3);
      frost.endFill();
      frost.lineStyle(2.5, 0xffffff, 0.78);
      frost.moveTo(-hw + 12, -hh + 16);
      frost.lineTo(-hw + 26, -hh + 6);
      frost.moveTo(-hw + 16, -hh + 26);
      frost.lineTo(-hw + 38, -hh + 8);
      body.addChild(frost);

      const snowBadge = new PIXI.Graphics();
      snowBadge.beginFill(0x45a3d6, 1);
      snowBadge.lineStyle(2, 0xffffff, 1);
      snowBadge.drawCircle(hw - 10, -hh + 10, 10);
      snowBadge.endFill();
      const snowTxt = new PIXI.Text('❄', {
        fontFamily: FONT,
        fontSize: 13,
        fill: 0xffffff,
        fontWeight: '900',
      });
      snowTxt.anchor.set(0.5);
      snowTxt.resolution = 2;
      snowTxt.position.set(hw - 10, -hh + 10);
      body.addChild(snowBadge, snowTxt);
    }

    // 目标水果高定手绘提醒：斜向瓷釉流光扫光 + 眨眼四角星芒 + 右上角手绘立体蜜金星徽！
    if (isTarget && targetAura) {
      const sheen = new PIXI.Sprite(getCardSheenTexture());
      sheen.anchor.set(0.5);
      sheen.width = cardW - 10;
      sheen.height = cardH - 16;
      sheen.position.set(0, -5);
      sheen.blendMode = PIXI.BLEND_MODES.ADD;
      sheen.alpha = 0;
      body.addChild(sheen);

      const sparkleTex = getSparkleTexture();
      const sp1 = new PIXI.Sprite(sparkleTex);
      sp1.anchor.set(0.5);
      sp1.position.set(-hw + 12, hh - 17);
      sp1.blendMode = PIXI.BLEND_MODES.ADD;
      sp1.tint = 0xfff3a0;

      const sp2 = new PIXI.Sprite(sparkleTex);
      sp2.anchor.set(0.5);
      sp2.position.set(-hw + 13, -hh + 13);
      sp2.blendMode = PIXI.BLEND_MODES.ADD;
      sp2.tint = 0xffdf78;
      body.addChild(sp1, sp2);

      const starBadge = new PIXI.Container();
      // 严守单卡右边界以内，确保相邻两列都是目标牌时金星尖角绝不被右列遮挡裁切
      starBadge.position.set(hw - 12, -hh + 10);
      const badgesSheet = TextureCache.get(DAILY_TARGET_BADGES_TEXTURE_KEY);
      if (badgesSheet && badgesSheet.width >= 4 && badgesSheet.height >= 4) {
        const halfW = Math.floor(badgesSheet.width / 2);
        const starTex = new PIXI.Texture(
          badgesSheet.baseTexture,
          new PIXI.Rectangle(0, 0, halfW, badgesSheet.height),
        );
        const starShadow = createSoftWarmAuraSprite(25, 0x5c2708, 0.36);
        starShadow.position.set(0.5, 2.5);
        const starSp = new PIXI.Sprite(starTex);
        starSp.anchor.set(0.5);
        starSp.scale.set(24 / Math.max(halfW, badgesSheet.height));
        starBadge.addChild(starShadow, starSp);
      } else {
        const fallback = new PIXI.Graphics();
        fallback.beginFill(0xffc938, 1);
        fallback.lineStyle(2, 0x5c2708, 1);
        fallback.drawCircle(0, 0, 9);
        fallback.endFill();
        starBadge.addChild(fallback);
      }
      body.addChild(starBadge);

      this.attachTargetCardHint({
        aura: targetAura,
        sheen,
        starBadge,
        sparkles: [sp1, sp2],
        sheenSpan: Math.round(cardW * 0.24),
        phase: this.targetHintRoots.size * 0.85,
      });
    }

    if (clickable) {
      root.eventMode = 'static';
      root.cursor = 'pointer';
      root.hitArea = new PIXI.Rectangle(0, 0, cardW, cardH);
      root.on('pointerdown', () => {
        body.scale.set(0.92);
      });
      const resetScale = () => {
        if (!body.destroyed) {
          body.scale.set(1);
        }
      };
      root.on('pointerup', resetScale);
      root.on('pointerupoutside', resetScale);
      root.on('pointercancel', resetScale);
      root.on('pointertap', () => {
        if (isFrozen) {
          AudioManager.playButtonSound();
          Haptics.light();
          this.shakeDisplayObject(body);
          this.toast('薄冰封住啦！消 1 次三消或捞 2 颗目标果即可破冰~');
          return;
        }
        AudioManager.playButtonSound();
        this.onCardTap(card.id);
      });
    }

    return root;
  }

  private shakeDisplayObject(target: PIXI.DisplayObject): void {
    const originX = target.x;
    const start = performance.now();
    const duration = 200;
    const tick = () => {
      if (target.destroyed || !this.container.parent) {
        this.removeTransientTicker(tick);
        return;
      }
      const p = Math.min(1, (performance.now() - start) / duration);
      target.x = originX + Math.sin(p * Math.PI * 5) * 4.5 * (1 - p);
      if (p >= 1) {
        target.x = originX;
        this.removeTransientTicker(tick);
      }
    };
    this.addTransientTicker(tick);
  }

  private attachTargetCardHint(entry: {
    aura: PIXI.Sprite;
    sheen: PIXI.Sprite;
    starBadge: PIXI.Container;
    sparkles: readonly PIXI.Sprite[];
    sheenSpan: number;
    phase: number;
  }): void {
    this.targetHintRoots.add(entry);
    if (this.targetHintMasterTicker) {
      return;
    }
    const startedAt = performance.now();
    const tick = () => {
      if (!this.container.parent) {
        if (this.targetHintMasterTicker === tick) {
          PIXI.Ticker.shared.remove(tick);
          this.targetHintMasterTicker = null;
        }
        this.targetHintRoots.clear();
        return;
      }
      const elapsedSec = (performance.now() - startedAt) / 1000;
      let toRemove: Array<typeof entry> | null = null;
      for (const item of this.targetHintRoots) {
        if (item.aura.destroyed || !item.aura.parent || item.starBadge.destroyed) {
          (toRemove ??= []).push(item);
          continue;
        }
        const t = elapsedSec + item.phase;
        const breathe = (Math.sin(t * 2.8) + 1) * 0.5;
        item.aura.alpha = 0.34 + breathe * 0.32;

        // 温柔摇曳呼吸的手绘立体金星
        item.starBadge.rotation = Math.sin(t * 2.4) * 0.11;
        item.starBadge.scale.set(0.96 + breathe * 0.11);

        // 周期性斜向瓷釉高光扫光（2.6s 节拍，0.65s 丝滑掠过牌面）
        const cycle = (t % 2.6) / 2.6;
        if (cycle < 0.28) {
          const p = cycle / 0.28;
          item.sheen.alpha = Math.sin(p * Math.PI) * 0.68;
          const offset = (p - 0.5) * item.sheenSpan;
          item.sheen.position.set(offset, -3 + offset * 0.65);
        } else {
          item.sheen.alpha = 0;
        }

        // 两颗错相眨眼的四角星芒
        for (let i = 0; i < item.sparkles.length; i += 1) {
          const sp = item.sparkles[i]!;
          if (sp.destroyed) continue;
          const tw = 0.5 + 0.5 * Math.sin(t * 3.6 + i * 2.3);
          sp.alpha = 0.18 + tw * 0.82;
          sp.scale.set(0.32 + tw * 0.30);
          sp.rotation = Math.sin(t * 1.4 + i) * 0.35;
        }
      }
      if (toRemove) {
        for (const item of toRemove) {
          this.targetHintRoots.delete(item);
        }
      }
      if (this.targetHintRoots.size === 0 && this.targetHintMasterTicker === tick) {
        PIXI.Ticker.shared.remove(tick);
        this.targetHintMasterTicker = null;
      }
    };
    this.targetHintMasterTicker = tick;
    PIXI.Ticker.shared.add(tick);
  }

  // ==================== 野餐布上一体雕刻 8 槽暖木长托盘（差异化果茶野餐主题，7+1 格同类归并） ====================

  private renderBuffer(): void {
    const W = Game.logicWidth;
    const slotSize = this.layout.bufferSlotSize;
    const gap = this.layout.bufferGap;
    const totalSlots = this.level.bufferSize + 1;
    const totalW = totalSlots * slotSize + (totalSlots - 1) * gap;
    const startX = Math.round((W - totalW) / 2);
    const y = this.layout.bufferTopY;
    const activeSize = this.activeBufferSize();
    const trayTex = TextureCache.get(DAILY_WOOD_TRAY_TEXTURE_KEY);

    const staticSig = `${totalSlots}|${activeSize}|${y}|${trayTex ? 1 : 0}`;
    if (this.bufferStaticSignature !== staticSig || !this.bufferStaticView) {
      if (this.bufferStaticView && !this.bufferStaticView.destroyed) {
        this.bufferStaticView.destroy({ children: true });
      }
      const staticRoot = new PIXI.Container();

      // 野餐布上的暖红棕实木托盘投影 + 一体双耳暖胡桃木手绘长托盘
      const shadow = new PIXI.Graphics();
      shadow.beginFill(0x591c12, 0.30);
      shadow.drawRoundedRect(
        Math.round((W - this.layout.troughWidth) / 2) + 14,
        Math.round(this.layout.troughCenterY - this.layout.troughHeight / 2 + 8),
        this.layout.troughWidth - 28,
        this.layout.troughHeight - 4,
        24,
      );
      shadow.endFill();
      staticRoot.addChild(shadow);

      if (trayTex) {
        const traySp = new PIXI.Sprite(trayTex);
        traySp.anchor.set(0.5);
        traySp.width = this.layout.troughWidth;
        traySp.height = this.layout.troughHeight;
        traySp.position.set(Math.round(W / 2), this.layout.troughCenterY);
        staticRoot.addChild(traySp);
      } else {
        const fallback = new PIXI.Graphics();
        fallback.beginFill(0x8a4b1f, 1);
        fallback.lineStyle(5, 0x46220e, 1);
        fallback.drawRoundedRect(startX - 24, y - 16, totalW + 48, slotSize + 32, 22);
        fallback.endFill();
        staticRoot.addChild(fallback);
      }

      // 木托盘内一体精雕的 8 个圆角方形凹槽（精确亚像素对齐，上暗下亮真实木刻内倒角！）
      for (let i = 0; i < totalSlots; i += 1) {
        const sx = startX + i * (slotSize + gap);
        const locked = i >= activeSize;
        if (!locked) {
          const pocket = new PIXI.Graphics();
          // 凹槽底色
          pocket.beginFill(0x4f230b, 0.48);
          pocket.lineStyle(1.8, 0x3b1806, 0.65);
          pocket.drawRoundedRect(sx + 2, y + 2, slotSize - 4, slotSize - 4, 11);
          pocket.endFill();
          // 凹槽顶内檐暗影
          pocket.lineStyle(0);
          pocket.beginFill(0x2e1103, 0.32);
          pocket.drawRoundedRect(sx + 4, y + 3, slotSize - 8, 8, 6);
          pocket.endFill();
          // 凹槽底内檐受光暖木高光
          pocket.lineStyle(1.6, 0xdf9c58, 0.56);
          pocket.moveTo(sx + 10, y + slotSize - 2.5);
          pocket.lineTo(sx + slotSize - 10, y + slotSize - 2.5);
          staticRoot.addChild(pocket);
        }
      }

      this.bufferLayer.addChildAt(staticRoot, 0);
      this.bufferStaticView = staticRoot;
      this.bufferStaticSignature = staticSig;
    }

    if (!this.bufferDynamicLayer || this.bufferDynamicLayer.destroyed) {
      const dyn = new PIXI.Container();
      this.bufferLayer.addChild(dyn);
      this.bufferDynamicLayer = dyn;
      this.mountedBufferContents.clear();
    } else {
      this.bufferLayer.setChildIndex(this.bufferDynamicLayer, this.bufferLayer.children.length - 1);
    }

    const dynamic = this.bufferDynamicLayer;
    const validSlotIndexes = new Set<number>();
    const bufTileTex = this.getCardTileTexture(0);

    for (let i = 0; i < totalSlots; i += 1) {
      const x = startX + i * (slotSize + gap);
      const locked = i >= activeSize;
      const fruitId = this.buffer[i];
      const isMatching = this.animatingBufferMatchIndexes.includes(i);
      const isIncoming = (this.bufferIncomingHidden.get(i) ?? 0) > 0;
      const showFruit = !!fruitId && !isMatching && !isIncoming;

      let key: string;
      if (locked) {
        key = `lock|${this.unlockBufferAdBusy ? 1 : 0}`;
      } else if (showFruit && fruitId) {
        key = `fruit|${fruitId}|${bufTileTex ? 1 : 0}`;
      } else {
        key = 'empty';
      }

      validSlotIndexes.add(i);
      const existing = this.mountedBufferContents.get(i);
      if (existing && existing.key === key && !existing.view.destroyed) {
        continue;
      }
      if (existing && !existing.view.destroyed) {
        existing.view.destroy({ children: true });
      }

      let view: PIXI.Container;
      if (locked) {
        view = this.createLockedBufferSlot(x, y, slotSize);
      } else if (showFruit && fruitId) {
        view = new PIXI.Container();
        view.position.set(x + slotSize / 2, y + slotSize / 2);
        if (bufTileTex) {
          const sp = new PIXI.Sprite(bufTileTex);
          sp.anchor.set(0.5);
          const inner = slotSize - 4;
          sp.width = Math.round(inner * (160 / 152));
          sp.height = Math.round(inner * (176 / 162));
          sp.position.set(0, 1.5);
          view.addChild(sp);
        } else {
          const hs = slotSize / 2 - 2;
          const tile = new PIXI.Graphics();
          tile.beginFill(0x7ab834, 1);
          tile.drawRoundedRect(-hs, -hs, hs * 2, hs * 2, 9);
          tile.endFill();
          tile.beginFill(0xfdfce8, 1);
          tile.drawRoundedRect(-hs, -hs, hs * 2, hs * 2 - 9, 8);
          tile.endFill();
          tile.lineStyle(2.1, 0x3b2c14, 1);
          tile.drawRoundedRect(-hs, -hs, hs * 2, hs * 2, 9);
          view.addChild(tile);
        }

        const icon = this.createFruitIcon(fruitId, Math.round(slotSize * 0.72));
        icon.position.set(0, -4);
        view.addChild(icon);
      } else {
        view = new PIXI.Container();
      }
      dynamic.addChild(view);
      this.mountedBufferContents.set(i, { view, key });
    }

    for (const [slotIndex, entry] of this.mountedBufferContents) {
      if (validSlotIndexes.has(slotIndex)) {
        continue;
      }
      if (!entry.view.destroyed) {
        entry.view.destroy({ children: true });
      }
      this.mountedBufferContents.delete(slotIndex);
    }

    this.renderBufferStatusBanner();
  }

  /** 分层暂存与僵局预警条：仅剩 1 格 / 已满 / 真实死局（仅提醒与脉冲引导已有道具，绝不送免费道具） */
  private renderBufferStatusBanner(): void {
    destroyContainerChildren(this.bufferStatusPill);

    const activeSize = this.activeBufferSize();
    const remain = activeSize - this.buffer.length;
    const severity = this.currentDeadlock.severity;
    if (this.roundEnded || (remain > 1 && severity === 'none')) {
      this.bufferStatusPill.visible = false;
      return;
    }

    this.bufferStatusPill.visible = true;
    const isCritical = severity === 'critical_deadlock' || remain <= 0;
    const toolLabelMap: Record<DailyToolKind, string> = {
      lift: '上移',
      shuffle: '洗牌',
      undo: '撤销',
    };
    const recNames = this.currentDeadlock.recommendedTools.map((k) => toolLabelMap[k]).join('/');
    let msg: string;
    if (severity === 'critical_deadlock') {
      const hintParts: string[] = [];
      if (recNames) hintParts.push(`「${recNames}」`);
      if (this.currentDeadlock.canUnlockExtraSlot) hintParts.push('解锁第8格');
      msg = hintParts.length > 0
        ? `⚠ 死局预警！再点即失败，建议先用 ${hintParts.join(' 或 ')}`
        : '⚠ 死局预警！暂存已满且无解，本局无可用道具';
    } else if (severity === 'warning_tight') {
      msg = recNames
        ? `⚠ 局面紧张！仅剩1格且无凑3，可用「${recNames}」破局`
        : '⚠ 仅剩 1 格且暂无直接凑 3，请谨慎选择';
    } else if (remain <= 0) {
      msg = '暂存已满！快点目标果或凑齐 3 个同类绝杀！';
    } else {
      msg = '仅剩 1 格空位，优先点目标果或凑 3 消除哦~';
    }

    const txt = new PIXI.Text(msg, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 19,
      fill: isCritical ? 0xffe48a : 0xfff8dc,
      fontWeight: '900',
      stroke: isCritical ? 0x7d100a : 0x6b2c08,
      strokeThickness: 5.5,
      lineJoin: 'round',
      dropShadow: true,
      dropShadowColor: 0x260804,
      dropShadowAlpha: 0.55,
      dropShadowBlur: 5,
      dropShadowDistance: 2,
    });
    txt.anchor.set(0.5);
    txt.resolution = 2;
    if (txt.width > Game.logicWidth - 44) {
      txt.scale.set((Game.logicWidth - 44) / txt.width);
    }
    const halo = createSoftWarmAuraSprite(
      Math.min(Game.logicWidth - 20, Math.ceil(txt.width * 1.18) + 34),
      isCritical ? 0x5c0c06 : 0x3b1606,
      0.56,
    );
    halo.scale.y *= 0.28;

    this.bufferStatusPill.addChild(halo, txt);
    const trayTop = this.layout.troughCenterY - Math.round(this.layout.troughHeight / 2);
    this.bufferStatusPill.position.set(Math.round(Game.logicWidth / 2), trayTop - 10);
  }

  private createLockedBufferSlot(x: number, y: number, size: number): PIXI.Container {
    const root = new PIXI.Container();
    root.position.set(x + size / 2, y + size / 2);
    root.eventMode = this.unlockBufferAdBusy ? 'none' : 'static';
    root.cursor = 'pointer';
    root.hitArea = new PIXI.Rectangle(-size / 2, -size / 2, size, size);
    attachStorybookPressScale(root, 1);
    root.on('pointertap', () => {
      AudioManager.playButtonSound();
      void this.unlockExtraBufferSlotByAd();
    });

    const mask = new PIXI.Graphics();
    mask.beginFill(0x52260c, 0.86);
    mask.lineStyle(2.5, 0xf5bc47, 0.95);
    mask.drawRoundedRect(-size / 2 + 2, -size / 2 + 2, size - 4, size - 4, 12);
    mask.endFill();
    root.addChild(mask);

    const label = new PIXI.Text(this.unlockBufferAdBusy ? '广告中' : '解锁', {
      fontFamily: FONT,
      fontSize: 19,
      fill: 0xfffef6,
      fontWeight: '900',
      stroke: 0x522810,
      strokeThickness: 4,
    });
    label.anchor.set(0.5);
    label.resolution = 2;
    label.position.set(0, -11);
    root.addChild(label);

    const videoIc = createStorybookVideoIcon(0.76);
    videoIc.position.set(0, 14);
    root.addChild(videoIc);
    return root;
  }

  private evaluateBufferPanic(): void {
    if (this.roundEnded) {
      this.currentDeadlock = { severity: 'none', recommendedTools: [], canUnlockExtraSlot: false };
      this.stopDeadlockGuidance();
      this.exitBufferPanic();
      return;
    }
    const isFull = this.buffer.length > 0 && this.buffer.length >= this.activeBufferSize();
    if (isFull && !this.bufferPanicLayer) {
      this.enterBufferPanic();
    } else if (!isFull && this.bufferPanicLayer) {
      this.exitBufferPanic();
    }

    // 实时僵局检测：扫描全部当前可点击的非冰冻明牌
    const exposedFruitIds: FruitId[] = [];
    for (let slot = 0; slot < DAILY_STACK_SLOTS; slot += 1) {
      const topId = this.topStackIdBySlot[slot];
      if (!topId) continue;
      const c = this.cards.find((item) => item.id === topId);
      if (c && !c.removed) exposedFruitIds.push(c.fruitId);
    }
    for (const c of this.cards) {
      if (c.zone === 'lift' && !c.removed && !c.frozen) {
        exposedFruitIds.push(c.fruitId);
      }
    }

    const usable = (kind: DailyToolKind): boolean =>
      this.toolCounts[kind] > 0 && !this.getToolUnavailableReason(kind);
    this.currentDeadlock = assessDailyDeadlock({
      buffer: this.buffer,
      activeBufferSize: this.activeBufferSize(),
      exposedFruitIds,
      targetFruitSet: this.targetFruitSet,
      usableTools: {
        lift: usable('lift'),
        shuffle: usable('shuffle'),
        undo: usable('undo'),
      },
      canUnlockExtraSlot: !this.extraBufferSlotUnlocked,
    });

    this.renderBufferStatusBanner();
    this.applyDeadlockGuidance();
  }

  /**
   * 死局/紧张局面脉冲提醒：高亮推荐可用的已有道具按钮并浮现「推荐破局」气泡，
   * 严格保持原有金币/广告消耗规则，绝不赠送免费道具。
   */
  private applyDeadlockGuidance(): void {
    this.stopDeadlockGuidance();
    if (this.roundEnded || this.currentDeadlock.severity === 'none') {
      return;
    }
    const primaryKind = this.currentDeadlock.recommendedTools[0];
    if (!primaryKind) {
      return;
    }
    const view = this.toolViews.get(primaryKind);
    if (!view || view.root.destroyed) {
      return;
    }

    // 在推荐道具上方挂载小巧的「推荐破局」手绘提示签（位于独立 statusBadgeLayer，永不随 toolLayer 重建销毁）
    destroyContainerChildren(this.toolRescueCallout);
    const isCritical = this.currentDeadlock.severity === 'critical_deadlock';
    const badge = createStorybookRibbonBadge(isCritical ? '推荐破局' : '建议破局', 106, 30, 13.5);
    this.toolRescueCallout.addChild(badge);
    const baseCalloutY = view.root.y - this.layout.toolButtonH / 2 - 20;
    this.toolRescueCallout.position.set(view.root.x, baseCalloutY);
    this.toolRescueCallout.visible = true;

    const startedAt = performance.now();
    const tick = () => {
      if (!this.container.parent || view.root.destroyed || this.currentDeadlock.severity === 'none') {
        this.stopDeadlockGuidance();
        return;
      }
      const wave = Math.sin((performance.now() - startedAt) / 210);
      view.root.scale.set(1 + wave * 0.06);
      this.toolRescueCallout.y = baseCalloutY - Math.abs(wave) * 5;
    };
    this.deadlockPulseTicker = tick;
    this.addTransientTicker(tick);
  }

  private stopDeadlockGuidance(): void {
    if (this.deadlockPulseTicker) {
      this.removeTransientTicker(this.deadlockPulseTicker);
      this.deadlockPulseTicker = null;
    }
    for (const view of this.toolViews.values()) {
      if (!view.root.destroyed) {
        view.root.scale.set(1);
      }
    }
    destroyContainerChildren(this.toolRescueCallout);
    this.toolRescueCallout.visible = false;
  }

  private enterBufferPanic(): void {
    if (this.bufferPanicLayer) {
      return;
    }
    const layer = new PIXI.Container();
    layer.eventMode = 'none';
    this.bufferPanicLayer = layer;
    this.bufferPanicElapsedMs = 0;
    this.bufferPanicSfxPlayed = 0;
    this.bufferPanicNextSfxAtMs = 0;

    const W = Game.logicWidth;
    const slotSize = this.layout.bufferSlotSize;
    const gap = this.layout.bufferGap;
    const totalSlots = this.level.bufferSize + 1;
    const totalW = totalSlots * slotSize + (totalSlots - 1) * gap;
    const startX = Math.round((W - totalW) / 2);
    const y = this.layout.bufferTopY;
    const activeSize = this.activeBufferSize();

    for (let i = 0; i < Math.min(activeSize, this.buffer.length); i += 1) {
      const x = startX + i * (slotSize + gap);
      const g = new PIXI.Graphics();
      g.beginFill(0xef4336, 0.26);
      g.lineStyle(3, 0xe63c2e, 0.88);
      g.drawRoundedRect(x + 2, y + 2, slotSize - 4, slotSize - 4, 12);
      g.endFill();
      layer.addChild(g);
    }

    this.statusBadgeLayer.addChild(layer);

    const tick = () => {
      if (!this.bufferPanicLayer || layer.destroyed || !this.container.parent) {
        this.removeTransientTicker(tick);
        return;
      }
      this.bufferPanicElapsedMs += PIXI.Ticker.shared.deltaMS;
      if (this.bufferPanicSfxPlayed < 3 && this.bufferPanicElapsedMs >= this.bufferPanicNextSfxAtMs) {
        AudioManager.playBufferPanicSound();
        this.bufferPanicSfxPlayed += 1;
        this.bufferPanicNextSfxAtMs = this.bufferPanicElapsedMs + 720;
      }
      if (this.bufferPanicSfxPlayed >= 3) {
        this.removeTransientTicker(tick);
        this.bufferPanicTicker = null;
      }
    };
    this.bufferPanicTicker = tick;
    this.addTransientTicker(tick);
  }

  private exitBufferPanic(): void {
    if (this.bufferPanicTicker) {
      this.removeTransientTicker(this.bufferPanicTicker);
      this.bufferPanicTicker = null;
    }
    if (this.bufferPanicLayer) {
      if (!this.bufferPanicLayer.destroyed) {
        if (this.bufferPanicLayer.parent) {
          this.bufferPanicLayer.parent.removeChild(this.bufferPanicLayer);
        }
        this.bufferPanicLayer.destroy({ children: true });
      }
      this.bufferPanicLayer = null;
    }
    this.bufferPanicElapsedMs = 0;
    this.bufferPanicSfxPlayed = 0;
    this.bufferPanicNextSfxAtMs = 0;
  }

  // ==================== 几何坐标换算 ====================

  private stackCardY(boardTop: number, card: CardState): number {
    const maxDepth = this.currentMaxStackDepth();
    const bandH = maxDepth * this.layout.stackStepY + this.layout.cardH;
    const bandOffset = card.stackBand >= 1 ? bandH + this.layout.stackBandGap : 0;
    return boardTop + this.layout.boardPadTop + bandOffset + card.depthIndex * this.layout.stackStepY;
  }

  private currentMaxStackDepth(): number {
    let maxD = 7;
    for (const c of this.cards) {
      if (c.zone === 'stack' && c.depthIndex > maxD) {
        maxD = c.depthIndex;
      }
    }
    return Math.min(9, maxD);
  }

  private stackTotalWidth(): number {
    return DAILY_CARD_COLS * this.layout.cardW + (DAILY_CARD_COLS - 1) * this.layout.cardGap + DAILY_STACK_BLOCK_GAP_X;
  }

  private stackStartX(): number {
    return Math.round((Game.logicWidth - this.stackTotalWidth()) / 2);
  }

  private stackCardX(startX: number, columnIndex: number): number {
    const blockGap = columnIndex >= DAILY_STACK_BLOCK_COLS ? DAILY_STACK_BLOCK_GAP_X : 0;
    return startX + columnIndex * (this.layout.cardW + this.layout.cardGap) + blockGap;
  }

  private cardWorldCenter(card: CardState): { x: number; y: number } {
    const { cardW, cardH, cardGap, flatRowGap, flatAreaY, boardTop } = this.layout;
    if (card.zone === 'stack') {
      const startX = this.stackStartX();
      return {
        x: this.stackCardX(startX, card.columnIndex) + cardW / 2,
        y: this.stackCardY(boardTop, card) + cardH / 2,
      };
    }
    const totalW = DAILY_FLAT_COLS * cardW + (DAILY_FLAT_COLS - 1) * cardGap;
    const startX = Math.round((Game.logicWidth - totalW) / 2);
    return {
      x: startX + card.columnIndex * (cardW + cardGap) + cardW / 2,
      y: flatAreaY + card.depthIndex * (cardH + flatRowGap) + cardH / 2,
    };
  }

  private findBowlSlotIndexForCollected(fruitId: FruitId, _collectedForFruit: number): number {
    const bowlSlots = this.getBowlSlots();
    const idx = bowlSlots.findIndex((slot) => slot.fruitId === fruitId);
    return idx >= 0 ? idx : 0;
  }

  private findLastBowlSlotIndexForFruit(fruitId: FruitId): number {
    const bowlSlots = this.getBowlSlots();
    const idx = bowlSlots.findIndex((slot) => slot.fruitId === fruitId);
    return idx >= 0 ? idx : 0;
  }

  private bowlSlotCenterByIndex(slotIndex: number): { x: number; y: number } {
    const bowlSlots = this.getBowlSlots();
    const { plateSize, plateGap, plateCenterY } = this.layout;
    const totalW = bowlSlots.length * plateSize + Math.max(0, bowlSlots.length - 1) * plateGap;
    const startX = Math.round((Game.logicWidth - totalW) / 2);
    return {
      x: Math.round(startX + slotIndex * (plateSize + plateGap) + plateSize / 2),
      y: plateCenterY,
    };
  }

  private bufferSlotCenter(index: number): { x: number; y: number } {
    const W = Game.logicWidth;
    const slotSize = this.layout.bufferSlotSize;
    const gap = this.layout.bufferGap;
    const totalSlots = this.level.bufferSize + 1;
    const totalW = totalSlots * slotSize + (totalSlots - 1) * gap;
    const startX = Math.round((W - totalW) / 2);
    return {
      x: startX + index * (slotSize + gap) + slotSize / 2,
      y: this.layout.bufferTopY + slotSize / 2,
    };
  }

  // ==================== 飞行动画与清透麻将牌/瓷盘反馈 ====================

  private spawnTileSparkle(x: number, y: number, color: number, count = 3, spread = 28): void {
    if (!this.container.parent) {
      return;
    }
    spawnCrispSparkleBurst(
      this.fxLayer,
      x,
      y,
      color,
      count,
      spread,
      (fn) => this.addTransientTicker(fn),
      (fn) => this.removeTransientTicker(fn),
    );
  }

  private flyFruitTo(
    fruitId: FruitId,
    from: { x: number; y: number },
    to: { x: number; y: number },
    onLand: () => void,
  ): void {
    if (!this.container.parent) {
      onLand();
      return;
    }
    const sprite = this.createFruitIcon(fruitId, 56);
    sprite.position.set(from.x, from.y);
    this.flyingLayer.addChild(sprite);

    const start = performance.now();
    const duration = 175;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const arcHeight = Math.min(58, Math.max(20, Math.sqrt(dx * dx + dy * dy) * 0.09));

    let landed = false;
    let trailCount = 0;
    const fruitColor = FRUIT_MAP[fruitId]?.color ?? 0xffe885;
    const tick = () => {
      if (sprite.destroyed || !this.container.parent) {
        this.removeTransientTicker(tick);
        if (!sprite.destroyed) {
          sprite.parent?.removeChild(sprite);
          sprite.destroy({ children: true });
        }
        if (!landed) {
          landed = true;
          onLand();
        }
        return;
      }
      const t = Math.min(1, (performance.now() - start) / duration);
      const ease = 1 - (1 - t) * (1 - t) * (1 - t);
      sprite.position.x = from.x + dx * ease;
      sprite.position.y = from.y + dy * ease - Math.sin(t * Math.PI) * arcHeight;
      sprite.scale.set(1 + Math.sin(t * Math.PI) * 0.14);
      if (t >= 0.32 + trailCount * 0.3 && trailCount < 2) {
        trailCount += 1;
        spawnSparkleTrailGlint(
          this.fxLayer,
          sprite.position.x,
          sprite.position.y,
          0xfff6cc,
          20,
          (fn) => this.addTransientTicker(fn),
          (fn) => this.removeTransientTicker(fn),
        );
      }
      if (t >= 1) {
        this.removeTransientTicker(tick);
        sprite.parent?.removeChild(sprite);
        sprite.destroy({ children: true });
        if (!landed) {
          landed = true;
          onLand();
        }
      }
    };
    this.addTransientTicker(tick);
  }

  private createFruitIcon(fruitId: FruitId, size: number): PIXI.Container {
    const root = new PIXI.Container();
    const tex = TextureCache.get(textureKey(fruitId));
    if (tex) {
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5);
      sp.scale.set(size / Math.max(tex.width, tex.height));
      root.addChild(sp);
      return root;
    }

    const fallback = new PIXI.Graphics();
    fallback.beginFill(FRUIT_MAP[fruitId].color);
    fallback.lineStyle(2, 0x522d18, 1);
    fallback.drawCircle(0, 0, size / 2);
    fallback.endFill();
    root.addChild(fallback);
    const label = new PIXI.Text(FRUIT_MAP[fruitId].label.slice(0, 1), {
      fontFamily: FONT,
      fontSize: Math.round(size * 0.42),
      fill: 0xffffff,
      fontWeight: '900',
    });
    label.anchor.set(0.5);
    label.resolution = 2;
    root.addChild(label);
    return root;
  }

  // ==================== 核心交互：点击、同类归并、绝杀三消 ====================

  private onCardTap(cardId: string): void {
    if (this.roundEnded) {
      return;
    }
    const card = this.cards.find((item) => item.id === cardId);
    if (!card || card.removed) {
      return;
    }
    if (card.frozen) {
      AudioManager.playSoftBumpSound();
      return;
    }
    if (card.zone === 'stack' && this.topStackCard(card.columnIndex, card.stackBand)?.id !== card.id) {
      AudioManager.playSoftBumpSound();
      return;
    }

    const fruitId = card.fruitId;
    const isTarget = this.isTargetFruit(fruitId);
    // 目标水果直飞顶部圆碟，不再被暂存栏三消动画误阻塞！
    if (this.bufferMatchResolving && !isTarget) {
      return;
    }

    Haptics.light();
    AudioManager.playTileTapSound();
    this.cardClicksThisRound += 1;
    const fromPos = this.cardWorldCenter(card);
    // 立体果牌起飞：绝不爆果汁！仅目标牌轻闪 2 颗清亮星芒，由上方目标瓷盘和下层翻牌提供真实交互细节
    if (isTarget) {
      this.spawnTileSparkle(fromPos.x, fromPos.y, 0xfff4b0, 3, 24);
    }

    this.history.push({
      cardId,
      prevCollected: this.collected,
      prevCollectedByFruit: { ...this.collectedByFruit },
      prevBuffer: this.buffer.slice(),
    });
    card.removed = true;

    if (isTarget) {
      this.handleTargetCardTap(card, fromPos);
      return;
    }

    // 满格绝杀判定：若暂存栏已满但已有 2 张同款，直接触发绝杀三消清出 2 格！
    if (this.buffer.length >= this.activeBufferSize()) {
      const clutchPair = findClutchPairIndexes(this.buffer, fruitId);
      if (clutchPair) {
        this.handleClutchTripleSave(card, fromPos, clutchPair);
        return;
      }
      this.failedBufferCardId = cardId;
      this.finishRound(false, 'buffer_full');
      return;
    }

    // 同类水果自动紧邻归并入暂存栏
    const insertIndex = insertFruitClustered(this.buffer, fruitId);
    this.bufferAddsThisRound += 1;
    this.maxBufferSizeThisRound = Math.max(this.maxBufferSizeThisRound, this.buffer.length);
    this.bufferIncomingHidden.set(
      insertIndex,
      (this.bufferIncomingHidden.get(insertIndex) ?? 0) + 1,
    );
    const matchIndexes = this.findBufferMatchIndexes();

    // 同步刷新牌层与暂存槽
    this.refreshGameStateCaches();
    this.renderCards();
    this.renderLiftCards();
    this.renderBuffer();
    this.updateToolButtons();
    if (!matchIndexes) {
      this.evaluateBufferPanic();
    }

    this.flyFruitTo(fruitId, fromPos, this.bufferSlotCenter(insertIndex), () => {
      const cur = this.bufferIncomingHidden.get(insertIndex) ?? 0;
      if (cur <= 1) {
        this.bufferIncomingHidden.delete(insertIndex);
      } else {
        this.bufferIncomingHidden.set(insertIndex, cur - 1);
      }
      if (this.roundEnded) {
        return;
      }
      this.renderBuffer();
      const landedSlot = this.mountedBufferContents.get(insertIndex)?.view;
      if (landedSlot && !landedSlot.destroyed) {
        playSettleSinkBounce(
          landedSlot,
          4,
          1.12,
          0.89,
          0.18,
          (fn) => this.addTransientTicker(fn),
          (fn) => this.removeTransientTicker(fn),
        );
      }
      AudioManager.playTrayDropSound();
      if (matchIndexes) {
        this.scheduleBufferMatchResolve(matchIndexes);
      } else {
        this.evaluateBufferPanic();
      }
    });
  }

  private handleTargetCardTap(card: CardState, fromPos: { x: number; y: number }): void {
    const fruitId = card.fruitId;
    this.targetHitsThisRound += 1;
    const now = performance.now();
    if (now - this.lastTargetHitAtMs <= 2200) {
      this.targetComboCount += 1;
    } else {
      this.targetComboCount = 1;
    }
    this.lastTargetHitAtMs = now;
    const comboAtHit = this.targetComboCount;

    const requiredForFruit = this.targetRequiredCount(fruitId);
    const prevCollectedForFruit = this.collectedByFruit[fruitId] ?? 0;
    const canCountForGoal = prevCollectedForFruit < requiredForFruit;
    const collectedForFruit = canCountForGoal
      ? prevCollectedForFruit + 1
      : Math.max(1, requiredForFruit);
    if (canCountForGoal) {
      this.collected += 1;
      this.collectedByFruit[fruitId] = collectedForFruit;
    }
    const bowlSlotIndex = canCountForGoal
      ? this.findBowlSlotIndexForCollected(fruitId, collectedForFruit)
      : this.findLastBowlSlotIndexForFruit(fruitId);
    if (canCountForGoal) {
      this.bowlIncomingHidden.set(
        bowlSlotIndex,
        (this.bowlIncomingHidden.get(bowlSlotIndex) ?? 0) + 1,
      );
    }

    this.refreshGameStateCaches();
    if (card.zone === 'lift') {
      this.renderLiftCards();
    } else {
      this.renderCards();
    }
    this.renderOrderPlates();
    this.updateToolButtons();
    if (!this.hasMetAllTargetCounts()) {
      this.evaluateBufferPanic();
    }

    const reachedGoal = this.hasMetAllTargetCounts();
    const targetCenter = this.bowlSlotCenterByIndex(bowlSlotIndex);
    // 目标果刚从牌堆飞出瞬间：上方对应目标白瓷盘的水果与釉光同步放大闪亮呼应！
    this.orderPlateViews.get(bowlSlotIndex)?.playTargetAnticipation();
    this.flyFruitTo(fruitId, fromPos, targetCenter, () => {
      if (canCountForGoal) {
        const cur = this.bowlIncomingHidden.get(bowlSlotIndex) ?? 0;
        if (cur <= 1) {
          this.bowlIncomingHidden.delete(bowlSlotIndex);
        } else {
          this.bowlIncomingHidden.set(bowlSlotIndex, cur - 1);
        }
      }
      if (this.roundEnded && !reachedGoal) {
        return;
      }
      const justCompletedPlate = canCountForGoal && collectedForFruit === requiredForFruit;
      AudioManager.playPlateClinkSound();
      if (justCompletedPlate && !reachedGoal) {
        AudioManager.playOrderCompleteSound();
        spawnEmeraldCheckPop(
          this.fxLayer,
          targetCenter.x + 38,
          targetCenter.y - 36,
          50,
          (fn) => this.addTransientTicker(fn),
          (fn) => this.removeTransientTicker(fn),
        );
        spawnArtCalloutBanner(
          this.fxLayer,
          targetCenter.x,
          targetCenter.y - 48,
          'calloutPerfectClear',
          { targetWidth: 192, withConfetti: false, auraColor: 0xffb830, durationSec: 0.94 },
          (fn) => this.addTransientTicker(fn),
          (fn) => this.removeTransientTicker(fn),
        );
      }
      this.renderOrderPlates();
      this.bounceOrderPlate(bowlSlotIndex, justCompletedPlate);
      // 保留白瓷盘本身的高雅瓷釉扫光、金弧与弹性挤压，仅在盘面点缀极纤细微星（零爆汁/爆炸图）
      this.spawnTileSparkle(targetCenter.x, targetCenter.y, 0xfff4b0, justCompletedPlate ? 5 : 2, justCompletedPlate ? 44 : 24);
      if (canCountForGoal) {
        this.showTargetCollectEncouragement(targetCenter.x, targetCenter.y, comboAtHit);
      }
      this.renderProgressBar();
      this.checkAndThawFrozenCards();
      this.evaluateBufferPanic();
      if (reachedGoal && !this.roundEnded) {
        this.finishRound(true);
      }
    });
  }

  /** 满格绝杀三消：第 3 颗飞到已有两颗同类中央直接触发聚合消除 */
  private handleClutchTripleSave(
    card: CardState,
    fromPos: { x: number; y: number },
    pairIndexes: readonly number[],
  ): void {
    this.bufferMatchResolving = true;
    const fruitId = card.fruitId;
    const targetIdx = pairIndexes[0]!;
    const targetCenter = this.bufferSlotCenter(targetIdx);

    this.refreshGameStateCaches();
    this.renderCards();
    this.renderLiftCards();
    this.updateToolButtons();

    this.flyFruitTo(fruitId, fromPos, targetCenter, () => {
      if (this.roundEnded) {
        this.bufferMatchResolving = false;
        return;
      }
      this.playBufferMatchAnimation(pairIndexes, '绝杀三消！');
    });
  }

  private findBufferMatchIndexes(): number[] | null {
    const counts = new Map<FruitId, number>();
    for (const fruitId of this.buffer) {
      counts.set(fruitId, (counts.get(fruitId) ?? 0) + 1);
    }
    for (const [fruitId, count] of counts) {
      if (count >= 3) {
        const indexes: number[] = [];
        for (let i = this.buffer.length - 1; i >= 0; i -= 1) {
          if (this.buffer[i] === fruitId) {
            indexes.push(i);
          }
          if (indexes.length >= 3) {
            break;
          }
        }
        return indexes;
      }
    }
    return null;
  }

  private scheduleBufferMatchResolve(matchIndexes: readonly number[]): void {
    this.bufferMatchResolving = true;
    this.bufferMatchTimer = setTimeout(() => {
      this.bufferMatchTimer = null;
      this.playBufferMatchAnimation(matchIndexes);
    }, 55);
  }

  private playBufferMatchAnimation(matchIndexes: readonly number[], floatingCaption?: string): void {
    this.animatingBufferMatchIndexes = matchIndexes;
    this.renderBuffer();

    const fxRoot = new PIXI.Container();
    this.fxLayer.addChild(fxRoot);

    const centers = matchIndexes.map((idx) => this.bufferSlotCenter(idx));
    const avgX = centers.reduce((s, c) => s + c.x, 0) / Math.max(1, centers.length);
    const avgY = centers.reduce((s, c) => s + c.y, 0) / Math.max(1, centers.length);

    const items = matchIndexes.map((bufferIndex, i) => {
      const center = centers[i]!;
      const fruitId = this.buffer[bufferIndex];
      const holder = new PIXI.Container();
      holder.position.set(center.x, center.y);
      if (fruitId) {
        holder.addChild(this.createFruitIcon(fruitId, 56));
      }
      fxRoot.addChild(holder);
      return {
        holder,
        startX: center.x,
        startY: center.y,
        tiltDir: center.x < avgX - 2 ? 1 : center.x > avgX + 2 ? -1 : 0,
      };
    });

    AudioManager.playBufferMatchSound(this.bufferClearsThisRound + 1);
    if (floatingCaption) {
      spawnArtCalloutBanner(
        this.fxLayer,
        avgX,
        avgY - 52,
        'calloutSuperNice',
        { subText: floatingCaption, targetWidth: 184, withConfetti: true, auraColor: 0xffb830, durationSec: 0.92 },
        (fn) => this.addTransientTicker(fn),
        (fn) => this.removeTransientTicker(fn),
      );
    }

    // 麻将式三合碰消：1. 齐齐轻跳微倾蓄力 -> 2. 磁吸啪哒碰合于中心并绽放洁净星芒 -> 3. 利落消散
    let snapSparked = false;
    const duration = 300;
    const start = performance.now();
    const tick = () => {
      if (!this.container.parent) {
        this.removeTransientTicker(tick);
        fxRoot.parent?.removeChild(fxRoot);
        fxRoot.destroy({ children: true });
        this.animatingBufferMatchIndexes = [];
        this.bufferMatchResolving = false;
        return;
      }
      const p = Math.min(1, (performance.now() - start) / duration);
      if (p < 0.28) {
        const liftT = p / 0.28;
        const hop = Math.sin(liftT * Math.PI * 0.5) * 14;
        for (const item of items) {
          item.holder.position.set(item.startX, item.startY - hop);
          item.holder.rotation = item.tiltDir * 0.12 * liftT;
          item.holder.scale.set(1 + 0.12 * liftT);
        }
      } else {
        const mergeT = Math.min(1, (p - 0.28) / 0.34);
        const easeMerge = 1 - (1 - mergeT) * (1 - mergeT);
        const fadeT = Math.max(0, (p - 0.56) / 0.44);
        if (!snapSparked && mergeT >= 0.72) {
          snapSparked = true;
          this.spawnTileSparkle(avgX, avgY - 6, 0xffe985, 5, 42);
        }
        for (const item of items) {
          item.holder.position.set(
            item.startX + (avgX - item.startX) * easeMerge * 0.88,
            item.startY - 14 * (1 - easeMerge) + (avgY - item.startY) * easeMerge * 0.5,
          );
          item.holder.rotation = item.tiltDir * 0.12 * (1 - easeMerge);
          item.holder.scale.set(1.12 + Math.sin(mergeT * Math.PI) * 0.24 - fadeT * 0.45);
          item.holder.alpha = 1 - fadeT;
        }
      }

      if (p >= 1) {
        this.removeTransientTicker(tick);
        fxRoot.parent?.removeChild(fxRoot);
        fxRoot.destroy({ children: true });

        const sortedIndexes = [...matchIndexes].sort((a, b) => b - a);
        for (const index of sortedIndexes) {
          if (index >= 0 && index < this.buffer.length) {
            this.buffer.splice(index, 1);
          }
        }
        this.animatingBufferMatchIndexes = [];
        this.bufferMatchResolving = false;
        this.bufferClearsThisRound += 1;
        this.checkAndThawFrozenCards();
        this.renderAll();
        this.evaluateBufferPanic();
      }
    };
    this.addTransientTicker(tick);
  }

  /** 微冰特调破冰判定：完成任意 1 次三消或累计收集 >= 2 颗目标果，即刻融化全部薄冰牌 */
  private checkAndThawFrozenCards(): void {
    if (!this.frozenCardsActive) {
      return;
    }
    if (this.bufferClearsThisRound < 1 && this.collected < 2) {
      this.renderFrostHintPill();
      return;
    }
    this.frozenCardsActive = false;
    let thawedIds: string[] = [];
    for (const card of this.cards) {
      if (card.frozen) {
        card.frozen = false;
        thawedIds.push(card.id);
        const pos = this.cardWorldCenter(card);
        spawnIceShatterFx(
          this.fxLayer,
          pos.x,
          pos.y,
          132,
          (fn) => this.addTransientTicker(fn),
          (fn) => this.removeTransientTicker(fn),
        );
      }
    }
    if (thawedIds.length > 0) {
      AudioManager.playIceCrackSound();
      spawnArtCalloutBanner(
        this.fxLayer,
        Math.round(Game.logicWidth / 2),
        this.layout.flatPanelTop + 34,
        'calloutIceBreak',
        { targetWidth: 204, withConfetti: true, auraColor: 0x56d8ff, durationSec: 0.95 },
        (fn) => this.addTransientTicker(fn),
        (fn) => this.removeTransientTicker(fn),
      );
      this.renderLiftCards();
      for (const id of thawedIds) {
        const v = this.mountedLiftCardViews.get(id)?.view;
        if (v && !v.destroyed) {
          playElasticSquashPop(
            v,
            1.18,
            0.85,
            0.26,
            (fn) => this.addTransientTicker(fn),
            (fn) => this.removeTransientTicker(fn),
          );
        }
      }
    }
  }

  private showTargetCollectEncouragement(cx: number, cy: number, combo: number): void {
    if (this.activeComboBanner && !this.activeComboBanner.destroyed) {
      this.activeComboBanner.parent?.removeChild(this.activeComboBanner);
      this.activeComboBanner.destroy();
    }
    if (combo >= 2) {
      AudioManager.playComboStepSound(combo);
      spawnArtCalloutBanner(
        this.fxLayer,
        cx,
        cy - 44,
        combo >= 4 ? 'calloutComboBurst' : combo >= 3 ? 'calloutSuperNice' : 'calloutComboFresh',
        {
          suffixText: `×${combo}!`,
          targetWidth: combo >= 4 ? 196 : 178,
          withConfetti: combo >= 3,
          auraColor: combo >= 4 ? 0xff8a2b : 0x45d1b8,
          durationSec: 0.88,
        },
        (fn) => this.addTransientTicker(fn),
        (fn) => this.removeTransientTicker(fn),
      );
      return;
    }
    spawnSparkleTrailGlint(
      this.fxLayer,
      cx,
      cy - 20,
      0xffe885,
      48,
      (fn) => this.addTransientTicker(fn),
      (fn) => this.removeTransientTicker(fn),
    );
  }

  private spawnFloatingBanner(x: number, y: number, label: string, fill: number, stroke: number): PIXI.Text {
    const clampedX = Math.max(138, Math.min(Game.logicWidth - 138, x));
    const text = new PIXI.Text(label, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 30,
      fill,
      fontWeight: '900',
      stroke,
      strokeThickness: 6.5,
      lineJoin: 'round',
      dropShadow: true,
      dropShadowColor: 0x260d04,
      dropShadowAlpha: 0.48,
      dropShadowBlur: 4,
      dropShadowDistance: 3,
    });
    text.anchor.set(0.5);
    text.rotation = -0.05;
    text.resolution = 2;
    text.position.set(clampedX, y);
    text.scale.set(0.76);
    this.fxLayer.addChild(text);

    const duration = 740;
    const start = performance.now();
    const startY = text.y;
    const tick = () => {
      if (!this.container.parent || text.destroyed) {
        this.removeTransientTicker(tick);
        if (!text.destroyed) {
          text.parent?.removeChild(text);
          text.destroy();
        }
        return;
      }
      const p = Math.min(1, (performance.now() - start) / duration);
      const easeOut = 1 - (1 - p) * (1 - p);
      text.y = startY - easeOut * 52;
      text.scale.set(0.82 + Math.sin(Math.min(1, p / 0.28) * Math.PI) * 0.22);
      text.alpha = p < 0.55 ? 1 : Math.max(0, 1 - (p - 0.55) / 0.45);
      if (p >= 1) {
        this.removeTransientTicker(tick);
        text.parent?.removeChild(text);
        text.destroy();
      }
    };
    this.addTransientTicker(tick);
    return text;
  }

  // ==================== 底部三枚高饱和天蓝手绘立体道具按钮（参考《羊了个羊》/《砖了个砖》强视觉锚点） ====================

  private mountToolButtons(): void {
    destroyContainerChildren(this.toolLayer);
    this.toolViews.clear();
    const buttons: Array<{ kind: DailyToolKind; label: string }> = [
      { kind: 'shuffle', label: '洗牌' },
      { kind: 'undo', label: '撤销' },
      { kind: 'lift', label: '上移' },
    ];
    const sheet = TextureCache.get(DAILY_TOOL_BUTTONS_TEXTURE_KEY);
    const btnW = this.layout.toolButtonW;
    const btnH = this.layout.toolButtonH;
    const gap = 36;
    const totalW = buttons.length * btnW + (buttons.length - 1) * gap;
    const startX = Math.round((Game.logicWidth - totalW) / 2);

    buttons.forEach((button, index) => {
      const root = new PIXI.Container();
      root.position.set(startX + index * (btnW + gap) + btnW / 2, this.layout.toolsY);
      root.eventMode = 'static';
      root.cursor = 'pointer';
      root.hitArea = new PIXI.Rectangle(-btnW / 2 - 4, -btnH / 2 - 4, btnW + 8, btnH + 8);
      attachStorybookPressScale(root, 1);
      root.on('pointertap', () => {
        AudioManager.playButtonSound();
        this.useTool(button.kind);
      });

      // 草坪接地投影
      const shadow = new PIXI.Graphics();
      shadow.beginFill(0x134f2b, 0.30);
      shadow.drawRoundedRect(-btnW * 0.44, btnH * 0.22, btnW * 0.88, btnH * 0.28, 18);
      shadow.endFill();
      root.addChild(shadow);

      let iconSprite: PIXI.Sprite | undefined;
      if (sheet) {
        const colW = Math.floor(sheet.width / 3);
        const x0 = index * colW;
        const w = index === 2 ? sheet.width - colW * 2 : colW;
        const sub = new PIXI.Texture(sheet.baseTexture, new PIXI.Rectangle(x0, 0, w, sheet.height));
        const sp = new PIXI.Sprite(sub);
        sp.anchor.set(0.5);
        const scale = Math.min(btnW / w, btnH / sheet.height);
        sp.scale.set(scale);
        sp.position.set(0, -5);
        root.addChild(sp);
        iconSprite = sp;
      } else {
        const bg = new PIXI.Graphics();
        bg.beginFill(0x2d9ef0, 1);
        bg.lineStyle(5, 0x3b210e, 1);
        bg.drawRoundedRect(-btnW / 2 + 4, -btnH / 2 + 4, btnW - 8, btnH - 8, 22);
        bg.endFill();
        root.addChild(bg);
      }

      // 清晰高对比中文操作标签（参考《羊了个羊》贴紧蓝钮底沿，绝不遮挡金色图标主体！）
      const lbl = new PIXI.Text(button.label, {
        fontFamily: FONT,
        fontSize: this.layout.compact ? 22 : 24,
        fill: 0xfffef8,
        fontWeight: '900',
        stroke: 0x164275,
        strokeThickness: 5.5,
        lineJoin: 'round',
      });
      lbl.anchor.set(0.5);
      lbl.resolution = 2;
      lbl.position.set(0, Math.round(btnH * 0.36));
      root.addChild(lbl);

      // 右上角珊瑚红圆数字徽章（一眼看清本局剩余可用次数）
      const badgeX = Math.round(btnW * 0.41);
      const badgeY = Math.round(-btnH * 0.41);
      const badgeBg = new PIXI.Graphics();
      badgeBg.position.set(badgeX, badgeY);
      const badgeText = new PIXI.Text('3', {
        fontFamily: FONT,
        fontSize: 20,
        fill: 0xffffff,
        fontWeight: '900',
        stroke: 0x5a1c12,
        strokeThickness: 3,
      });
      badgeText.anchor.set(0.5);
      badgeText.resolution = 2;
      badgeText.position.set(badgeX, badgeY - 0.5);
      root.addChild(badgeBg, badgeText);

      this.toolViews.set(button.kind, { root, iconSprite, badgeBg, badgeText, kind: button.kind });
      this.toolLayer.addChild(root);
    });
    this.updateToolButtons();
  }

  private updateToolButtons(): void {
    for (const view of this.toolViews.values()) {
      const count = this.toolCounts[view.kind];
      const available = count > 0 && !this.getToolUnavailableReason(view.kind);
      // 保持清爽立体不发脏：暂不可用时仅柔和降饱和微暗，不再糊成发灰死色
      view.root.alpha = available ? 1 : 0.80;
      if (view.iconSprite && !view.iconSprite.destroyed) {
        view.iconSprite.tint = available ? 0xffffff : 0xcad9e8;
      }
      view.badgeBg.clear();
      view.badgeBg.beginFill(count > 0 ? 0xeb4c3b : 0x7c8a96, 1);
      view.badgeBg.lineStyle(3, 0xfffdf8, 1);
      view.badgeBg.drawCircle(0, 0, 18);
      view.badgeBg.endFill();
      view.badgeText.text = String(count);
    }
  }

  // ==================== 道具执行 & 复活 ====================

  private useTool(kind: DailyToolKind): void {
    if (this.roundEnded || this.bufferMatchResolving || this.toolCounts[kind] <= 0 || this.toolRewardedAdBusy) {
      if (this.toolCounts[kind] <= 0) {
        this.toast('本局使用次数已用完');
      }
      return;
    }
    const unavailableReason = this.getToolUnavailableReason(kind);
    if (unavailableReason) {
      this.toast(unavailableReason);
      return;
    }
    this.showToolHelpPanel(kind);
  }

  private async useToolWithRewardedAd(kind: DailyToolKind): Promise<void> {
    if (this.roundEnded || this.bufferMatchResolving || this.toolCounts[kind] <= 0 || this.toolRewardedAdBusy) {
      return;
    }
    const unavailableReason = this.getToolUnavailableReason(kind);
    if (unavailableReason) {
      this.toast(unavailableReason);
      return;
    }
    this.toolRewardedAdBusy = true;
    try {
      const result = await showRewardedAd({
        scene: `daily_limited_tool_${kind}`,
        levelId: this.level.themeId,
      }, DAILY_LIMITED_REWARDED_AD_UNIT_ID);
      if (result !== 'completed' && result !== 'unavailable') {
        this.toast(result === 'skipped' ? '看完广告才能使用道具' : '广告加载失败，请稍后再试');
        return;
      }
      if (result === 'unavailable') {
        recordDailyAdMilestoneView();
      }
      this.executeTool(kind, 'ad');
    } finally {
      this.toolRewardedAdBusy = false;
    }
  }

  private useToolWithTicket(kind: DailyToolKind): boolean {
    if (this.roundEnded || this.bufferMatchResolving || this.toolCounts[kind] <= 0 || this.toolRewardedAdBusy) {
      if (this.toolCounts[kind] <= 0) {
        this.toast('本局使用次数已用完');
      }
      return false;
    }
    const unavailableReason = this.getToolUnavailableReason(kind);
    if (unavailableReason) {
      this.toast(unavailableReason);
      return false;
    }
    const res = consumeUniversalToolTicket(1);
    if (!res.consumed) {
      this.toast('万能道具券不足');
      return false;
    }
    this.toast(`已用 1 张万能道具券（余 ${res.count}）`);
    this.executeTool(kind, 'ticket');
    return true;
  }

  private executeTool(kind: DailyToolKind, source: 'coin' | 'ad' | 'ticket'): void {
    if (kind === 'shuffle') {
      this.shuffleRemainingCards();
    } else if (kind === 'undo') {
      this.undoLastClick();
    } else {
      this.liftBufferCards();
    }
    this.toolUsesThisRound[kind] += 1;
    analytics.track('daily_limited_tool_use', {
      mode: 'daily_limited',
      level_id: this.level.dayOfMonth,
      theme_id: this.level.themeId,
      tool_kind: kind,
      source,
      remaining_count: this.toolCounts[kind],
      collected_count: this.collected,
      buffer_size: this.buffer.length,
    });
  }

  private shuffleRemainingCards(source: DailyShuffleSource = 'tool'): void {
    const remaining = this.cards.filter((card) => !card.removed);
    if (remaining.length < 2) {
      return;
    }
    const fruitIds = shuffleWithSeed(
      remaining.map((card) => card.fruitId),
      Date.now() % 100000,
    );
    remaining.forEach((card, index) => {
      card.fruitId = fruitIds[index]!;
    });
    this.compactRemainingStackCards();
    if (source === 'tool') {
      this.toolCounts.shuffle -= 1;
      AudioManager.playToolShuffleSound();
    }
    destroyContainerChildren(this.cardLayer);
    this.clearStackRenderCache();
    this.renderAll();
    this.evaluateBufferPanic();
  }

  private compactRemainingStackCards(): void {
    for (let band = 0; band < DAILY_STACK_BANDS; band += 1) {
      for (let col = 0; col < DAILY_CARD_COLS; col += 1) {
        const stackCards = this.cards
          .filter((card) => card.zone === 'stack' && !card.removed && card.columnIndex === col && card.stackBand === band)
          .sort((a, b) => a.depthIndex - b.depthIndex);
        stackCards.forEach((card, depthIndex) => {
          card.depthIndex = depthIndex;
        });
      }
    }
  }

  private undoLastClick(): void {
    const last = this.history.pop();
    if (!last) {
      return;
    }
    const card = this.cards.find((item) => item.id === last.cardId);
    if (!card) {
      return;
    }
    card.removed = false;
    this.collected = last.prevCollected;
    this.collectedByFruit = { ...last.prevCollectedByFruit };
    this.buffer.splice(0, this.buffer.length, ...last.prevBuffer);
    this.toolCounts.undo -= 1;
    this.roundEnded = false;
    AudioManager.playToolMagicSound();
    this.renderAll();
    this.evaluateBufferPanic();
  }

  private liftBufferCards(): void {
    if (this.buffer.length <= 0) {
      return;
    }
    const emptySlots = this.findFlatEmptySlots();
    if (emptySlots.length <= 0) {
      return;
    }
    const liftCount = Math.min(3, this.buffer.length, emptySlots.length);
    const lifted = this.buffer.splice(this.buffer.length - liftCount);
    lifted.forEach((fruitId, index) => {
      const slot = emptySlots[index]!;
      this.cards.push({
        id: `lift_${this.nextLiftCardId}`,
        fruitId,
        columnIndex: slot.columnIndex,
        stackBand: 0,
        depthIndex: slot.depthIndex,
        zone: 'lift',
        removed: false,
      });
      this.nextLiftCardId += 1;
    });
    this.toolCounts.lift -= 1;
    AudioManager.playToolMagicSound();
    this.renderAll();
    this.evaluateBufferPanic();
  }

  private reviveMoveAllBufferCardsUp(): number {
    if (this.buffer.length <= 0) {
      return 0;
    }
    const lifted = this.buffer.splice(0, this.buffer.length);
    const emptySlots = this.findFlatEmptySlots();
    const stackDepthBySlot = new Array<number>(DAILY_STACK_SLOTS).fill(-1);
    for (const card of this.cards) {
      if (card.zone === 'stack' && !card.removed) {
        const slot = card.columnIndex + card.stackBand * DAILY_CARD_COLS;
        stackDepthBySlot[slot] = Math.max(stackDepthBySlot[slot] ?? -1, card.depthIndex);
      }
    }
    lifted.forEach((fruitId, index) => {
      const flatSlot = emptySlots[index];
      if (flatSlot) {
        this.cards.push({
          id: `lift_${this.nextLiftCardId}`,
          fruitId,
          columnIndex: flatSlot.columnIndex,
          stackBand: 0,
          depthIndex: flatSlot.depthIndex,
          zone: 'lift',
          removed: false,
        });
      } else {
        const slot = index % DAILY_STACK_SLOTS;
        const columnIndex = slot % DAILY_CARD_COLS;
        const stackBand = Math.floor(slot / DAILY_CARD_COLS);
        const depthIndex = (stackDepthBySlot[slot] ?? -1) + 1;
        stackDepthBySlot[slot] = depthIndex;
        this.cards.push({
          id: `lift_${this.nextLiftCardId}`,
          fruitId,
          columnIndex,
          stackBand,
          depthIndex,
          zone: 'stack',
          removed: false,
        });
      }
      this.nextLiftCardId += 1;
    });
    return lifted.length;
  }

  private restoreFailedBufferCardForRevive(): void {
    const failedCardId = this.failedBufferCardId;
    if (!failedCardId) {
      return;
    }
    const card = this.cards.find((item) => item.id === failedCardId);
    if (card?.removed) {
      card.removed = false;
    }
    const lastHistory = this.history[this.history.length - 1];
    if (lastHistory?.cardId === failedCardId) {
      this.history.pop();
    }
    this.failedBufferCardId = null;
  }

  private async reviveFromFailByAd(): Promise<void> {
    if (!this.roundEnded || this.failReviveAdBusy) {
      return;
    }
    this.failReviveAdBusy = true;
    try {
      const result = await showRewardedAd({
        scene: 'daily_limited_fail_revive',
        levelId: this.level.themeId,
        extra: {
          level_id: this.level.dayOfMonth,
          collected_count: this.collected,
          target_count: this.targetCount(),
          buffer_size: this.buffer.length,
        },
      }, DAILY_LIMITED_REWARDED_AD_UNIT_ID);
      if (result !== 'completed' && result !== 'unavailable') {
        this.toast(result === 'skipped' ? '看完广告才能复活' : '广告加载失败，请稍后再试');
        return;
      }
      if (result === 'unavailable') {
        recordDailyAdMilestoneView();
      }

      this.restoreFailedBufferCardForRevive();
      const liftedCount = this.reviveMoveAllBufferCardsUp();
      this.roundEnded = false;
      this.exitBufferPanic();
      destroyContainerChildren(this.overlayLayer);
      this.bufferIncomingHidden.clear();
      this.clearBufferRenderCache();
      this.shuffleRemainingCards('revive');
      AudioManager.playReviveComebackSound();
      this.renderAll();
      this.evaluateBufferPanic();
      analytics.track('daily_limited_fail_revive', {
        mode: 'daily_limited',
        level_id: this.level.dayOfMonth,
        theme_id: this.level.themeId,
        result,
        lifted_count: liftedCount,
        collected_count: this.collected,
        target_count: this.targetCount(),
      });
      this.toast(liftedCount > 0 ? '复活成功，暂存盘已上移洗牌' : '复活成功，已重新洗牌');
    } finally {
      this.failReviveAdBusy = false;
    }
  }

  private async unlockExtraBufferSlotByAd(): Promise<void> {
    if (this.extraBufferSlotUnlocked || this.unlockBufferAdBusy) {
      return;
    }
    this.unlockBufferAdBusy = true;
    this.renderBuffer();
    try {
      const result = await showRewardedAd({
        scene: 'daily_limited_unlock_buffer_slot',
        levelId: this.level.themeId,
      }, DAILY_LIMITED_REWARDED_AD_UNIT_ID);
      if (result === 'completed' || result === 'unavailable') {
        if (result === 'unavailable') {
          recordDailyAdMilestoneView();
        }
        this.extraBufferSlotUnlocked = true;
        AudioManager.playToolMagicSound();
        analytics.track('daily_limited_buffer_unlock', {
          mode: 'daily_limited',
          level_id: this.level.dayOfMonth,
          theme_id: this.level.themeId,
          result,
          collected_count: this.collected,
          buffer_size: this.buffer.length,
        });
        this.toast(result === 'completed' ? '已解锁额外格子' : '广告不可用，已临时解锁');
      } else if (result === 'skipped') {
        this.toast('看完广告才能解锁');
      } else {
        this.toast('广告加载失败，请稍后再试');
      }
    } finally {
      this.unlockBufferAdBusy = false;
      this.renderBuffer();
      this.evaluateBufferPanic();
    }
  }

  // ==================== 全部 4 类弹窗（100% 统一暖橡木手绘风） ====================

  private showDailyRuleIntroIfNeeded(): void {
    if (this.roundEnded) {
      return;
    }
    // 首次体验每日限定（或今日首次挑战新主题特调）自动打开图文玩法说明面板！
    if (isDailyLimitedTutorialDone() && this.hasSeenDailyRuleIntroToday()) {
      return;
    }
    this.showDailyRuleIntroPanel(false);
  }

  /** 首局关闭说明面板后：精准对齐 1 张暴露可点目标果牌（精确卡心坐标）+ 小手持续轻点，直到玩家实际点中首颗目标果才隐退 */
  private pulseExposedTargetCardsHint(): void {
    const startX = this.stackStartX();
    const boardTop = this.layout.boardTop;
    const cardW = this.layout.cardW;
    const cardH = this.layout.cardH;
    let targetCenter: { x: number; y: number } | null = null;
    for (let slot = 0; slot < DAILY_STACK_SLOTS; slot += 1) {
      const topId = this.topStackIdBySlot[slot];
      if (!topId) continue;
      const card = this.cards.find((c) => c.id === topId && !c.removed);
      if (!card || !this.isTargetFruit(card.fruitId)) continue;
      const col = slot % DAILY_CARD_COLS;
      // 注意：stackCardX / stackCardY 返回卡牌左上角，必须加 cardW/2 与 cardH/2 对齐卡心！
      targetCenter = {
        x: this.stackCardX(startX, col) + cardW / 2,
        y: this.stackCardY(boardTop, card) + cardH / 2,
      };
      break;
    }
    if (!targetCenter) return;

    const hintLayer = new PIXI.Container();
    hintLayer.eventMode = 'none';
    const ring = new PIXI.Graphics();
    ring.position.set(targetCenter.x, targetCenter.y);
    hintLayer.addChild(ring);

    const ripple = new PIXI.Graphics();
    ripple.position.set(targetCenter.x, targetCenter.y);
    hintLayer.addChild(ripple);

    const handTex = TextureCache.get(BOWL_TUTORIAL_HAND_TEXTURE_KEY);
    let hand: PIXI.Sprite | null = null;
    let handBaseScale = 1;
    if (handTex && handTex !== PIXI.Texture.EMPTY) {
      hand = new PIXI.Sprite(handTex);
      hand.anchor.set(0.18, 0.72);
      handBaseScale = 96 / Math.max(1, Math.max(handTex.width, handTex.height));
      hand.scale.set(handBaseScale);
      hand.position.set(targetCenter.x + 12, targetCenter.y + 10);
      hintLayer.addChild(hand);
    }

    const captionY = Math.min(this.layout.troughCenterY - 76, targetCenter.y + cardH / 2 + 54);
    const caption = new PIXI.Text('点带 ★ 的目标果，装进下方果盘！', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 23,
      fill: 0xfff8d6,
      fontWeight: '900',
      stroke: 0x451e08,
      strokeThickness: 6,
      lineJoin: 'round',
      dropShadow: true,
      dropShadowColor: 0x1d0903,
      dropShadowAlpha: 0.6,
      dropShadowBlur: 6,
      dropShadowDistance: 3,
    });
    caption.anchor.set(0.5);
    caption.resolution = 2;
    caption.position.set(Math.round(Game.logicWidth / 2), Math.round(captionY));
    const aura = createSoftWarmAuraSprite(Math.min(Game.logicWidth - 28, Math.ceil(caption.width * 1.18) + 40), 0x200c04, 0.56);
    aura.scale.y *= 0.34;
    aura.position.set(Math.round(Game.logicWidth / 2), Math.round(captionY + 2));
    hintLayer.addChild(aura, caption);

    this.overlayLayer.addChild(hintLayer);

    let elapsed = 0;
    const startCollected = this.collected;
    const tick = (): void => {
      // 玩家点中第 1 颗目标果或本局结束时自动消失，绝不闪一下就跑！
      if (hintLayer.destroyed || !hintLayer.parent || this.collected > startCollected || this.roundEnded) {
        Game.ticker.remove(tick);
        if (hintLayer.parent) hintLayer.parent.removeChild(hintLayer);
        if (!hintLayer.destroyed) hintLayer.destroy({ children: true });
        return;
      }
      elapsed += Math.min(0.05, Game.ticker.deltaMS / 1000);
      const pulse = (Math.sin(elapsed * 5.2) + 1) * 0.5;
      ring.clear();
      const pad = 3 + pulse * 4;
      ring.lineStyle(6.5, 0x5c2b0a, 0.72);
      ring.drawRoundedRect(-cardW / 2 - pad, -cardH / 2 - pad, cardW + pad * 2, cardH + pad * 2, 14);
      ring.lineStyle(3.5, 0xffe054, 0.96);
      ring.drawRoundedRect(-cardW / 2 - pad, -cardH / 2 - pad, cardW + pad * 2, cardH + pad * 2, 14);

      const tapPhase = (elapsed * 1.15) % 1;
      const press = tapPhase < 0.28 ? Math.sin((tapPhase / 0.28) * Math.PI) : 0;
      if (hand) {
        hand.scale.set(handBaseScale * (1 - press * 0.12));
        hand.position.set(targetCenter!.x + 12, targetCenter!.y + 10 + press * 8);
      }
      ripple.clear();
      const rp = Math.max(0, Math.min(1, (tapPhase - 0.12) / 0.62));
      if (rp > 0 && rp < 1) {
        ripple.lineStyle(3.2 * (1 - rp * 0.4), 0xffe97d, (1 - rp) * 0.8);
        ripple.drawCircle(0, 0, 12 + rp * 34);
      }
    };
    Game.ticker.add(tick);
  }

  private showDailyRuleIntroPanel(fromHelpButton: boolean): void {
    destroyContainerChildren(this.overlayLayer);

    const closeModal = () => {
      AudioManager.playButtonSound();
      const wasFirstEver = !isDailyLimitedTutorialDone();
      markDailyLimitedTutorialDone();
      this.markDailyRuleIntroSeenToday();
      destroyContainerChildren(this.overlayLayer);
      if (!fromHelpButton && (wasFirstEver || this.collected === 0)) {
        this.pulseExposedTargetCardsHint();
      }
    };

    // 一体化绘本「玩法说明」看板（零程序椭圆框：目标果大卡 + 3 条极简数字序号规则 + 首通奖励）
    const { root, stage } = createCompactStorybookBoardShell(
      '每日限定 · 玩法说明',
      closeModal,
      true,
      fromHelpButton,
    );
    this.overlayLayer.addChild(root);

    // 1. 今日特调名称 + 词条微标
    const drinkBanner = new PIXI.Text(`今日特调「${this.level.drinkName}」`, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 25,
      fill: 0x5c2c10,
      fontWeight: '900',
    });
    drinkBanner.anchor.set(0.5);
    drinkBanner.resolution = 2;
    drinkBanner.position.set(0, -162);
    stage.addChild(drinkBanner);

    // 2. 目标鲜果核心主视觉（大果 + 金星 + ×N）
    const targetRow = this.createRuleTargetFruitRow(456);
    targetRow.scale.set(0.84);
    targetRow.position.set(0, -78);
    stage.addChild(targetRow);

    // 3. 三条清晰明了的 1 行玩法规则（序号金圆标 + 无框高对比短句，一眼学会！）
    const rules = [
      { num: '1', text: '点带 ★ 的目标鲜果，直接装进下方果盘', accent: 0xd96b14 },
      { num: '2', text: '点其他鲜果进暂存槽，凑满 3 个自动消除', accent: 0x268256 },
      { num: '3', text: '暂存槽最多 7 格，集齐全部目标果即通关', accent: 0x2a6fb3 },
    ];
    rules.forEach((item, idx) => {
      const ry = 22 + idx * 38;
      const numCircle = new PIXI.Graphics();
      numCircle.beginFill(item.accent, 1);
      numCircle.lineStyle(2.5, 0xfff8e6, 1);
      numCircle.drawCircle(-206, ry, 13);
      numCircle.endFill();
      const numTxt = new PIXI.Text(item.num, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 16,
        fill: 0xffffff,
        fontWeight: '900',
      });
      numTxt.anchor.set(0.5);
      numTxt.resolution = 2;
      numTxt.position.set(-206, ry);

      const ruleTxt = new PIXI.Text(item.text, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 19,
        fill: 0x572a0e,
        fontWeight: '900',
      });
      ruleTxt.anchor.set(0, 0.5);
      ruleTxt.resolution = 2;
      if (ruleTxt.width > 406) ruleTxt.scale.set(406 / ruleTxt.width);
      ruleTxt.position.set(-184, ry);
      stage.addChild(numCircle, numTxt, ruleTxt);
    });

    // 4. 轻量无框底行：今日词条缎带 + 首通赏金图标（金币 ×50 + 秘制配方瓶）
    const rewardY = 148;
    const modBadge = createStorybookRibbonBadge(this.currentModifier.badge, 126, 32, 13);
    modBadge.position.set(-154, rewardY);
    stage.addChild(modBadge);

    const coinIc = createCoinIcon(19);
    coinIc.position.set(16, rewardY);
    const coinQty = new PIXI.Text('+50', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 20,
      fill: 0xffe45c,
      fontWeight: '900',
      stroke: 0x6e310a,
      strokeThickness: 4.5,
      lineJoin: 'round',
    });
    coinQty.anchor.set(0, 0.5);
    coinQty.resolution = 2;
    coinQty.position.set(38, rewardY);
    stage.addChild(coinIc, coinQty);

    const jarTex = getStorybookModalV2Tex('recipeJar');
    if (jarTex) {
      const jar = new PIXI.Sprite(jarTex);
      jar.anchor.set(0.5);
      jar.scale.set(38 / Math.max(jarTex.width, jarTex.height));
      jar.position.set(116, rewardY - 2);
      stage.addChild(jar);
    }
    const jarTag = new PIXI.Text('秘制配方', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 18,
      fill: 0xb84814,
      fontWeight: '900',
    });
    jarTag.anchor.set(0, 0.5);
    jarTag.resolution = 2;
    jarTag.position.set(138, rewardY);
    stage.addChild(jarTag);

    // 5. 底部超大高光苹果绿主行动钮
    const startBtn = createStorybookCtaPill(
      fromHelpButton ? '我知道了' : '开始挑战',
      316,
      82,
      'green',
      closeModal,
      { fontSize: 30 },
    );
    startBtn.position.set(0, 218);
    stage.addChild(startBtn);
  }

  private createRuleTargetFruitRow(maxWidth: number): PIXI.Container {
    const root = new PIXI.Container();
    const n = this.level.targets.length;
    const gap = 16;
    const cardW = n === 1 ? 176 : n === 2 ? 158 : Math.min(144, Math.floor((maxWidth - (n - 1) * gap) / n));
    const cardH = 154;
    const totalW = n * cardW + (n - 1) * gap;
    const startX = -totalW / 2;
    const cardTex = getStorybookModalV2Tex('cardActive');

    this.level.targets.forEach((target, index) => {
      const fruit = FRUIT_MAP[target.fruitId];
      const card = new PIXI.Container();
      card.position.set(startX + index * (cardW + gap) + cardW / 2, 0);

      const aura = createSoftWarmAuraSprite(cardW * 1.12, 0xffd24a, 0.45);
      card.addChild(aura);

      if (cardTex) {
        const sp = new PIXI.Sprite(cardTex);
        sp.anchor.set(0.5);
        sp.width = cardW;
        sp.height = cardH;
        card.addChild(sp);
      } else {
        const bg = createStorybookNineSlice(
          'cardHighlight',
          cardW,
          cardH,
          { left: 28, top: 28, right: 28, bottom: 28 },
          { fill: 0xfff2c7, stroke: 0xc75d16, radius: 18 },
        );
        card.addChild(bg);
      }

      // 顶带清晰标出水果名（绝不挤压底部边框！）
      const nameTop = new PIXI.Text(fruit.label, {
        fontFamily: FONT,
        fontSize: 19,
        fill: 0xfffef6,
        fontWeight: '900',
        stroke: 0x7a2e08,
        strokeThickness: 3.5,
        lineJoin: 'round',
      });
      nameTop.anchor.set(0.5);
      nameTop.resolution = 2;
      nameTop.position.set(0, -cardH / 2 + 20);
      card.addChild(nameTop);

      // 中央大号饱满目标鲜果（无多余圆框！）
      const icon = this.createFruitIcon(target.fruitId, 68);
      icon.position.set(0, 2);
      card.addChild(icon);

      // 底部粗体数量焦点（进行中则展示 进度/目标）
      const collected = this.collectedByFruit[target.fruitId] ?? 0;
      const qtyStr = collected > 0 ? `${collected}/${target.requiredCount}` : `×${target.requiredCount}`;
      const qty = new PIXI.Text(qtyStr, {
        fontFamily: FONT,
        fontSize: 26,
        fill: collected >= target.requiredCount ? 0x3b8c3b : 0xfffef6,
        fontWeight: '900',
        stroke: collected >= target.requiredCount ? 0xfffef6 : 0x6b2f0b,
        strokeThickness: 5.5,
        lineJoin: 'round',
      });
      qty.anchor.set(0.5);
      qty.resolution = 2;
      qty.position.set(0, cardH / 2 - 26);
      card.addChild(qty);

      root.addChild(card);
    });

    return root;
  }

  private showToolHelpPanel(kind: DailyToolKind): void {
    const sheet = TextureCache.get(DAILY_TOOL_PANELS_TEXTURE_KEY);
    if (!sheet) {
      void this.useToolWithRewardedAd(kind);
      return;
    }

    const panelIndex = DAILY_TOOL_KINDS.indexOf(kind);
    if (panelIndex < 0) {
      return;
    }

    const W = Game.logicWidth;
    const H = Game.logicHeight;
    const overlay = new PIXI.Container();
    overlay.eventMode = 'static';

    const closePanel = () => {
      AudioManager.playButtonSound();
      if (overlay.parent) {
        this.overlayLayer.removeChild(overlay);
      }
      if (!overlay.destroyed) {
        overlay.destroy({ children: true });
      }
    };

    const dim = createFullBleedDim(0.58, 0x24140a, closePanel);
    overlay.addChild(dim);

    const colW = Math.floor(sheet.width / 3);
    const x0 = panelIndex * colW;
    const frameW = panelIndex === 2 ? sheet.width - colW * 2 : colW;
    const frame = new PIXI.Texture(sheet.baseTexture, new PIXI.Rectangle(x0, 0, frameW, sheet.height));
    const panel = new PIXI.Container();
    panel.position.set(Math.round(W / 2), Math.round(H * 0.47));
    panel.eventMode = 'static';
    panel.on('pointertap', (e: PIXI.FederatedPointerEvent) => e.stopPropagation());
    overlay.addChild(panel);

    const sprite = new PIXI.Sprite(frame);
    sprite.anchor.set(0.5);
    const sc = Math.min((W * 0.86) / frameW, (H * 0.64) / sheet.height, 1.2);
    sprite.scale.set(sc);
    panel.addChild(sprite);

    const panelHalfW = (frameW * sc) / 2;
    const panelHalfH = (sheet.height * sc) / 2;

    // 右上角手绘珊瑚红陶瓷关闭按钮
    const closeBtn = createStorybookCloseButton(56, closePanel);
    closeBtn.position.set(panelHalfW - 22, -panelHalfH + 54);
    panel.addChild(closeBtn);

    // 优先展示万能道具券直用钮；无券时统一展示「看广告免费用」（保护核心激励视频 IAA 入口）
    const ownedTickets = getUniversalToolTicketCount();
    if (ownedTickets > 0) {
      const ticketAction = createStorybookCtaPill(
        `用万能道具券（余 ${ownedTickets}）`,
        296,
        68,
        'blue',
        () => {
          AudioManager.playButtonSound();
          const used = this.useToolWithTicket(kind);
          if (used) {
            if (overlay.parent) {
              this.overlayLayer.removeChild(overlay);
            }
            if (!overlay.destroyed) {
              overlay.destroy({ children: true });
            }
          }
        },
        { fontSize: 22 },
      );
      ticketAction.position.set(0, panelHalfH - 130);
      panel.addChild(ticketAction);
    } else {
      const adAction = createStorybookCtaPill(
        '看广告免费用',
        304,
        72,
        'green',
        () => {
          AudioManager.playButtonSound();
          if (overlay.parent) {
            this.overlayLayer.removeChild(overlay);
          }
          if (!overlay.destroyed) {
            overlay.destroy({ children: true });
          }
          void this.useToolWithRewardedAd(kind);
        },
        { fontSize: 24, leftIcon: createStorybookVideoIcon(0.95) },
      );
      adAction.position.set(0, panelHalfH - 130);
      panel.addChild(adAction);
    }

    // 剩余次数暖奶白胶囊签
    const limit = this.level.toolCounts[kind];
    const remain = this.toolCounts[kind];
    const usageStrip = getStorybookModalV2Tex('tabInactive');
    if (usageStrip) {
      const usp = new PIXI.Sprite(usageStrip);
      usp.anchor.set(0.5);
      usp.width = 316;
      usp.height = 46;
      usp.position.set(0, panelHalfH + 35);
      panel.addChild(usp);
    }
    const usageText = new PIXI.Text(`本局剩余可用：${remain} / ${limit} 次`, {
      fontFamily: FONT,
      fontSize: 19,
      fill: remain <= 0 ? 0xd94b33 : 0x5c3214,
      fontWeight: '900',
    });
    usageText.anchor.set(0.5);
    usageText.resolution = 2;
    usageText.position.set(0, panelHalfH + 34);
    panel.addChild(usageText);

    this.overlayLayer.addChild(overlay);
  }

  private showResultOverlay(success: boolean): void {
    destroyContainerChildren(this.overlayLayer);

    if (success) {
      if (this.lastClearRewardWasFirstToday) {
        this.showDailyClearRewardOverlay();
      } else {
        this.showDailyRepeatClearOverlay();
      }
      return;
    }

    // 挑战失败 / 复活弹窗：全游统一阴雨冷灰低落氛围 + 萌宠冷汗 + 高对比跳脱暖金救场卡 & 翡翠绿呼吸复活主钮
    const remainingTargets = Math.max(0, this.targetCount() - this.collected);
    const total = Math.max(1, this.targetCount());
    const ratio = Math.min(1, this.collected / total);
    const isUrgentClose = remainingTargets > 0 && (remainingTargets <= 3 || ratio >= 0.45);
    const progressText = isUrgentClose
      ? `太可惜啦！差 ${remainingTargets} 颗解锁「${this.level.drinkName}」`
      : `暂存碟已满 · 还差 ${remainingTargets} 颗完成今日特调`;

    trackAdEntryShow(
      {
        scene: 'daily_limited_fail_revive',
        levelId: this.level.themeId,
        extra: { remaining_targets: remainingTargets },
      },
      DAILY_LIMITED_REWARDED_AD_UNIT_ID,
    );

    const failModal = createSomberFailReviveShell({
      titleText: '暂存碟满啦',
      progressText,
      progressRatio: ratio,
      isUrgentClose,
      rescueCard: {
        headerText: '✦ 复活立刻获双倍救场增益 ✦',
        perks: [
          { iconKind: 'clear', title: '上移暂存果', sub: '瞬间腾空暂存槽' },
          { iconKind: 'shuffle', title: '全盘重洗', sub: '立刻露出目标果' },
        ],
      },
      reviveBtn: {
        label: '免费复活 · 立刻翻盘',
        badgeText: '超值救场',
        onTap: () => {
          AudioManager.playButtonSound();
          void this.reviveFromFailByAd();
        },
      },
      secondaryButtons: [
        {
          label: '再来一局',
          onTap: () => {
            AudioManager.playButtonSound();
            this.startRound();
          },
        },
        {
          label: '返回首页',
          onTap: () => {
            AudioManager.playButtonSound();
            SceneManager.switchTo('home');
            void tryShowGentleInterstitial({ scene: 'daily_limited_back_home' });
          },
        },
      ],
    });
    this.overlayLayer.addChild(failModal);
  }

  private showDailyClearRewardOverlay(): void {
    const { root, contentLayer, panelW, panelH, isCompact } = createCelebrationResultShell({
      titleText: '特调完成',
      ribbonText: `✦ ${this.level.drinkName} ✦`,
      tallBoard: true,
      showStars: true,
      celebrateBurst: true,
      showMascot: true,
    });
    this.overlayLayer.addChild(root);

    const innerW = Math.round(panelW * 0.78);
    const cardScale = Math.min(1, (innerW - 14) / 446);
    const cardY = Math.round(-panelH * 0.068);
    const cardOffsetX = Math.round(115 * cardScale);

    // 双奖励发光手绘陶瓷卡：通关金币 + 秘制配方卡（带 NEW 惊喜徽标）
    const coinCard = this.createStorybookRewardCard(
      '通关金币',
      `+${DAILY_LIMITED_CLEAR_REWARD_COINS}`,
      createCoinIcon(50),
      null,
    );
    coinCard.scale.set(cardScale);
    coinCard.position.set(-cardOffsetX, cardY);
    contentLayer.addChild(coinCard);

    const recipeIcon = new PIXI.Container();
    const tex = TextureCache.get(this.level.recipeCard.textureKey);
    if (tex) {
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5);
      sp.scale.set(106 / Math.max(tex.width, tex.height));
      recipeIcon.addChild(sp);
    } else {
      recipeIcon.addChild(this.createFruitIcon(this.level.targets[0]?.fruitId ?? 'pineapple', 68));
    }
    const recipeCard = this.createStorybookRewardCard(
      this.level.drinkName,
      '点击查看配方',
      recipeIcon,
      () => this.showRecipeCardPreview(),
    );
    const newTex = getStorybookModalV2Tex('badgeNew');
    if (newTex) {
      const nbWrap = new PIXI.Container();
      const nb = new PIXI.Sprite(newTex);
      nb.anchor.set(0.5);
      nb.scale.set(56 / Math.max(newTex.width, newTex.height));
      const nt = new PIXI.Text('NEW', {
        fontFamily: FONT,
        fontSize: 12,
        fill: 0xfffef4,
        fontWeight: '900',
        stroke: 0x992312,
        strokeThickness: 3,
      });
      nt.anchor.set(0.5);
      nt.resolution = 2;
      nbWrap.addChild(nb, nt);
      nbWrap.position.set(76, -86);
      recipeCard.addChild(nbWrap);
    }
    recipeCard.scale.set(cardScale);
    recipeCard.position.set(cardOffsetX, cardY);
    contentLayer.addChild(recipeCard);

    // 主焦：看广告双倍领赏（纯金币 2×，全游共享每日 4 次上限）
    const firstDoubleStatus = getDailyClearDoubleStatus();
    if (firstDoubleStatus.remaining > 0) {
      const extraCoins = DAILY_LIMITED_CLEAR_REWARD_COINS;
      const doubleTotal = DAILY_LIMITED_CLEAR_REWARD_COINS * 2;
      trackAdEntryShow(
        {
          scene: 'daily_limited_clear_double',
          levelId: this.level.themeId,
          extra: { first_clear: true, base_coins: DAILY_LIMITED_CLEAR_REWARD_COINS, cap_remaining: firstDoubleStatus.remaining },
        },
        DAILY_LIMITED_REWARDED_AD_UNIT_ID,
      );
      let tripleClaimed = false;
      let tripleBusy = false;
      const tripleY = Math.round(panelH * 0.212);
      const tripleBtn = createStorybookCtaPill(
        `双倍领赏 +${doubleTotal}金币`,
        Math.min(innerW - 8, 396),
        isCompact ? 62 : 68,
        'orange',
        () => {
          if (tripleClaimed || tripleBusy) return;
          if (getDailyClearDoubleStatus().remaining <= 0) {
            this.toast('今日双倍领赏次数已用完');
            return;
          }
          tripleBusy = true;
          AudioManager.playButtonSound();
          void (async () => {
            try {
              const adRes = await showRewardedAd(
                {
                  scene: 'daily_limited_clear_double',
                  levelId: this.level.themeId,
                  extra: { first_clear: true, extra_coins: extraCoins },
                },
                DAILY_LIMITED_REWARDED_AD_UNIT_ID,
              );
              if (adRes === 'completed' || adRes === 'unavailable') {
                if (adRes === 'unavailable') {
                  recordDailyAdMilestoneView();
                }
                const quota = consumeDailyClearDoubleUse();
                if (!quota.ok) {
                  this.toast('今日双倍领赏次数已用完');
                  return;
                }
                tripleClaimed = true;
                addCoins(extraCoins);
                AudioManager.playCoinSparkleSound();
                this.coinBar.refresh();
                this.coinBar.bump();
                this.coinBar.showGainPopup(extraCoins);
                if (!tripleBtn.destroyed) tripleBtn.visible = false;
                const doneTxt = new PIXI.Text(`✦ 已领双倍赏金（+${doubleTotal}金币）✦`, {
                  fontFamily: FONT,
                  fontSize: 16.5,
                  fill: 0x3b8c2a,
                  fontWeight: '900',
                });
                doneTxt.anchor.set(0.5);
                doneTxt.resolution = 2;
                if (doneTxt.width > innerW - 12) doneTxt.scale.set((innerW - 12) / doneTxt.width);
                doneTxt.position.set(0, tripleY);
                if (!contentLayer.destroyed) contentLayer.addChild(doneTxt);
                this.toast(`双倍赏金到账！额外 +${extraCoins} 金币`);
              } else if (adRes === 'skipped') {
                this.toast('看完视频即可领双倍赏金');
              } else {
                this.toast('广告暂不可用，请稍后再试');
              }
            } finally {
              tripleBusy = false;
            }
          })();
        },
        { fontSize: isCompact ? 20 : 22, leftIcon: createStorybookVideoIcon(0.84) },
      );
      tripleBtn.position.set(0, tripleY);
      contentLayer.addChild(tripleBtn);
    } else {
      const doneNote = new PIXI.Text('✦ 秘制配方已收入手账图鉴 ✦', {
        fontFamily: FONT,
        fontSize: isCompact ? 17 : 19,
        fill: 0x7a4822,
        fontWeight: '900',
      });
      doneNote.anchor.set(0.5);
      doneNote.resolution = 2;
      doneNote.position.set(0, Math.round(panelH * 0.212));
      contentLayer.addChild(doneNote);
    }

    const secGap = 10;
    const totalSecW = Math.min(innerW - 6, 408);
    const secW = Math.floor((totalSecW - secGap * 2) / 3);
    const secH = isCompact ? 52 : 58;
    const secY = Math.round(panelH * 0.348);

    const shareBtn = createStorybookCtaPill(
      '分享配方',
      secW,
      secH,
      'cream',
      () => {
        AudioManager.playButtonSound();
        const ok = shareGame({
          title: this.level.recipeCard.shareTitle,
          imageUrl: this.level.recipeCard.path,
          query: `from=share&entry=daily_limited_recipe&theme=${this.level.themeId}`,
        });
        analytics.track('daily_limited_recipe_share', {
          mode: 'daily_limited',
          level_id: this.level.dayOfMonth,
          theme_id: this.level.themeId,
          drink_name: this.level.drinkName,
          ok,
        });
        if (!ok) {
          this.toast('请在微信小游戏中分享');
        }
      },
      { fontSize: 18 },
    );
    shareBtn.position.set(-secW - secGap, secY);
    contentLayer.addChild(shareBtn);

    const replayBtn = createStorybookCtaPill(
      '再来一局',
      secW,
      secH,
      'green',
      () => {
        AudioManager.playButtonSound();
        this.startRound();
      },
      { fontSize: 19 },
    );
    replayBtn.position.set(0, secY);
    contentLayer.addChild(replayBtn);

    const homeBtn = createStorybookCtaPill(
      '返回首页',
      secW,
      secH,
      'cream',
      () => {
        AudioManager.playButtonSound();
        SceneManager.switchTo('home');
        void tryShowGentleInterstitial({ scene: 'daily_limited_back_home' });
      },
      { fontSize: 18 },
    );
    homeBtn.position.set(secW + secGap, secY);
    contentLayer.addChild(homeBtn);
  }

  private showDailyRepeatClearOverlay(): void {
    const repeatDoubleStatus = getDailyClearDoubleStatus();
    const hasTripleOffer = this.lastClearRewardCoins > 0 && repeatDoubleStatus.remaining > 0;
    const { root, contentLayer, panelW, panelH, isCompact } = createCelebrationResultShell({
      titleText: '重温通关',
      ribbonText: `✦ 今日配方已收入图鉴 ✦`,
      tallBoard: hasTripleOffer,
      showStars: true,
      celebrateBurst: true,
      showMascot: true,
    });
    this.overlayLayer.addChild(root);

    const innerW = Math.round(panelW * 0.78);
    const coinCard = this.createStorybookRewardCard(
      '复刷奖励金币',
      `+${this.lastClearRewardCoins}`,
      createCoinIcon(52),
      null,
    );
    coinCard.scale.set(isCompact ? 0.84 : 0.92);
    coinCard.position.set(0, Math.round(-panelH * (hasTripleOffer ? 0.08 : 0.035)));
    contentLayer.addChild(coinCard);

    if (hasTripleOffer) {
      const extraCoins = this.lastClearRewardCoins;
      const doubleTotal = this.lastClearRewardCoins * 2;
      trackAdEntryShow(
        {
          scene: 'daily_limited_clear_double',
          levelId: this.level.themeId,
          extra: { first_clear: false, base_coins: this.lastClearRewardCoins, cap_remaining: repeatDoubleStatus.remaining },
        },
        DAILY_LIMITED_REWARDED_AD_UNIT_ID,
      );
      let tripleClaimed = false;
      let tripleBusy = false;
      const tripleY = Math.round(panelH * 0.195);
      const tripleBtn = createStorybookCtaPill(
        `双倍领赏 +${doubleTotal}金币`,
        Math.min(innerW - 8, 396),
        isCompact ? 62 : 68,
        'orange',
        () => {
          if (tripleClaimed || tripleBusy) return;
          if (getDailyClearDoubleStatus().remaining <= 0) {
            this.toast('今日双倍领赏次数已用完');
            return;
          }
          tripleBusy = true;
          AudioManager.playButtonSound();
          void (async () => {
            try {
              const adRes = await showRewardedAd(
                {
                  scene: 'daily_limited_clear_double',
                  levelId: this.level.themeId,
                  extra: { first_clear: false, extra_coins: extraCoins },
                },
                DAILY_LIMITED_REWARDED_AD_UNIT_ID,
              );
              if (adRes === 'completed' || adRes === 'unavailable') {
                if (adRes === 'unavailable') {
                  recordDailyAdMilestoneView();
                }
                const quota = consumeDailyClearDoubleUse();
                if (!quota.ok) {
                  this.toast('今日双倍领赏次数已用完');
                  return;
                }
                tripleClaimed = true;
                addCoins(extraCoins);
                AudioManager.playCoinSparkleSound();
                this.coinBar.refresh();
                this.coinBar.bump();
                this.coinBar.showGainPopup(extraCoins);
                if (!tripleBtn.destroyed) tripleBtn.visible = false;
                const doneTxt = new PIXI.Text(`✦ 已领双倍赏金（+${doubleTotal}金币）✦`, {
                  fontFamily: FONT,
                  fontSize: 16.5,
                  fill: 0x3b8c2a,
                  fontWeight: '900',
                });
                doneTxt.anchor.set(0.5);
                doneTxt.resolution = 2;
                if (doneTxt.width > innerW - 12) doneTxt.scale.set((innerW - 12) / doneTxt.width);
                doneTxt.position.set(0, tripleY);
                if (!contentLayer.destroyed) contentLayer.addChild(doneTxt);
                this.toast(`双倍赏金到账！额外 +${extraCoins} 金币`);
              } else if (adRes === 'skipped') {
                this.toast('看完视频即可领双倍赏金');
              } else {
                this.toast('广告暂不可用，请稍后再试');
              }
            } finally {
              tripleBusy = false;
            }
          })();
        },
        { fontSize: isCompact ? 20 : 22, leftIcon: createStorybookVideoIcon(0.84) },
      );
      tripleBtn.position.set(0, tripleY);
      contentLayer.addChild(tripleBtn);
    } else {
      const msg = new PIXI.Text('今日秘制配方已收藏，明日再来解锁全新饮品！', {
        fontFamily: FONT,
        fontSize: isCompact ? 16 : 18,
        fill: 0x7a4822,
        fontWeight: '800',
        align: 'center',
      });
      msg.anchor.set(0.5);
      msg.resolution = 2;
      if (msg.width > innerW - 14) msg.scale.set((innerW - 14) / msg.width);
      msg.position.set(0, Math.round(panelH * 0.178));
      contentLayer.addChild(msg);
    }

    const secGap = 14;
    const secW = Math.floor((Math.min(innerW - 10, 386) - secGap) / 2);
    const secH = isCompact ? 54 : 60;
    const secY = Math.round(panelH * (hasTripleOffer ? 0.345 : 0.305));
    const replayBtn = createStorybookCtaPill(
      '再来一局',
      secW,
      secH,
      'green',
      () => {
        AudioManager.playButtonSound();
        this.startRound();
      },
      { fontSize: 22 },
    );
    replayBtn.position.set(-Math.round(secW / 2 + secGap / 2), secY);
    contentLayer.addChild(replayBtn);

    const homeBtn = createStorybookCtaPill(
      '返回首页',
      secW,
      secH,
      'cream',
      () => {
        AudioManager.playButtonSound();
        SceneManager.switchTo('home');
        void tryShowGentleInterstitial({ scene: 'daily_limited_back_home' });
      },
      { fontSize: 22 },
    );
    homeBtn.position.set(Math.round(secW / 2 + secGap / 2), secY);
    contentLayer.addChild(homeBtn);
  }

  private createStorybookRewardCard(
    title: string,
    subtitle: string,
    icon: PIXI.Container,
    onTap: (() => void) | null,
  ): PIXI.Container {
    const root = new PIXI.Container();
    const w = 216;
    const h = 210;

    const cardTex = getStorybookModalV2Tex('cardActive');
    if (cardTex) {
      const sp = new PIXI.Sprite(cardTex);
      sp.anchor.set(0.5);
      sp.width = w;
      sp.height = h;
      root.addChild(sp);
    } else {
      const bg = new PIXI.Graphics();
      bg.beginFill(0xfff3c8);
      bg.lineStyle(3, 0xc75d16, 1);
      bg.drawRoundedRect(-w / 2, -h / 2, w, h, 20);
      bg.endFill();
      root.addChild(bg);
    }

    const aura = createSoftWarmAuraSprite(136, 0xffe478, 0.6);
    aura.position.set(0, -24);
    root.addChild(aura);

    icon.position.set(0, -24);
    root.addChild(icon);

    const t = new PIXI.Text(title, {
      fontFamily: FONT,
      fontSize: 20,
      fill: 0x5c2e12,
      fontWeight: '900',
    });
    t.anchor.set(0.5);
    t.resolution = 2;
    if (t.width > w - 24) t.scale.set((w - 24) / t.width);
    t.position.set(0, 52);
    root.addChild(t);

    const s = new PIXI.Text(subtitle, {
      fontFamily: FONT,
      fontSize: 18,
      fill: 0xd45a10,
      fontWeight: '900',
    });
    s.anchor.set(0.5);
    s.resolution = 2;
    s.position.set(0, 78);
    root.addChild(s);

    if (onTap) {
      root.eventMode = 'static';
      root.cursor = 'pointer';
      root.hitArea = new PIXI.Rectangle(-w / 2, -h / 2, w, h);
      attachStorybookPressScale(root, 1);
      root.on('pointertap', (e: PIXI.FederatedPointerEvent) => {
        e.stopPropagation();
        AudioManager.playButtonSound();
        onTap();
      });
    }
    return root;
  }

  private showRecipeCardPreview(targetLevel: DailyThemeLevelDef = this.level): void {
    const tex = TextureCache.get(targetLevel.recipeCard.textureKey);
    if (!tex) {
      return;
    }
    const W = Game.logicWidth;
    const H = Game.logicHeight;
    const preview = new PIXI.Container();
    preview.eventMode = 'static';
    preview.cursor = 'pointer';

    preview.addChild(createFullBleedDim(0.78, 0x160d07));

    const sp = new PIXI.Sprite(tex);
    sp.anchor.set(0.5);
    const sc = Math.min((W * 0.84) / tex.width, (H * 0.7) / tex.height);
    sp.scale.set(sc);
    sp.position.set(W / 2, H / 2 - 14);
    preview.addChild(sp);

    const note = new PIXI.Text('已收入图鉴 · 点击任意处关闭', {
      fontFamily: FONT,
      fontSize: 22,
      fill: 0xfff5d8,
      fontWeight: '900',
      stroke: 0x3b1d0c,
      strokeThickness: 4,
    });
    note.anchor.set(0.5);
    note.resolution = 2;
    note.position.set(W / 2, Math.min(H - 64, H / 2 + (tex.height * sc) / 2 + 36));
    preview.addChild(note);

    preview.on('pointertap', () => {
      AudioManager.playButtonSound();
      if (preview.parent) {
        this.overlayLayer.removeChild(preview);
      }
      if (!preview.destroyed) {
        preview.destroy({ children: true });
      }
    });
    this.overlayLayer.addChild(preview);
  }

  private showGmPanel(): void {
    const W = Game.logicWidth;
    const H = Game.logicHeight;
    destroyContainerChildren(this.overlayLayer);

    const dim = createFullBleedDim(0.58, 0x1e120a, () => destroyContainerChildren(this.overlayLayer));
    this.overlayLayer.addChild(dim);

    const panelW = Math.min(600, W - 70);
    const panelH = Math.min(720, 220 + DAILY_LIMITED_LEVELS.length * 64);
    const modal = new PIXI.Container();
    modal.position.set(Math.round(W / 2), Math.round(H / 2));
    this.overlayLayer.addChild(modal);

    const frame = createStorybookNineSlice(
      'panelWoodFrame',
      panelW,
      panelH,
      { left: 64, top: 64, right: 64, bottom: 64 },
      { fill: 0xfff8ea, stroke: 0x522d18, radius: 30, strokeWidth: 6 },
    );
    modal.addChild(frame);

    const clear = createStorybookButton('一键通关', 210, 56, 'orange', 22);
    clear.position.set(0, -panelH / 2 + 64);
    clear.on('pointertap', (event: PIXI.FederatedPointerEvent) => {
      event.stopPropagation();
      AudioManager.playButtonSound();
      destroyContainerChildren(this.overlayLayer);
      this.completeRoundByGm();
    });
    modal.addChild(clear);

    DAILY_LIMITED_LEVELS.forEach((level, index) => {
      const y = -panelH / 2 + 136 + index * 60;
      if (y > panelH / 2 - 42) {
        return;
      }
      const selected = level.themeId === this.level.themeId;
      const btn = createStorybookButton(
        `${level.dayOfMonth}日 ${level.drinkName}${selected ? '（当前）' : ''}`,
        panelW - 96,
        48,
        selected ? 'green' : 'orange',
        20,
      );
      btn.position.set(0, y);
      btn.on('pointertap', (event: PIXI.FederatedPointerEvent) => {
        event.stopPropagation();
        AudioManager.playButtonSound();
        void this.switchThemeByGm(level);
      });
      modal.addChild(btn);
    });
  }

  // ==================== 结算、持久化与工具辅助 ====================

  private finishRound(success: boolean, reason: DailyLimitedEndReason = success ? 'complete' : 'buffer_full'): void {
    this.roundEnded = true;
    this.stopDeadlockGuidance();
    this.clearStatusBadges();
    this.activeComboBanner = null;
    this.exitBufferPanic();
    if (reason !== 'back_home') {
      recordDailySideModePlay();
      const ticketRes = recordCrossModeClearForWorldTicket('daily_limited');
      if (ticketRes.grantedTicket) {
        this.toast('跨玩法满3局，获赠「环球机票」×1！');
      }
    }
    if (success) {
      if (!this.clearRewardGranted) {
        this.clearRewardGranted = true;
        const firstToday = recordDailyThemeClear(this.level);
        const rewardCoins = firstToday
          ? (this.playingCatchupDay ? DAILY_LIMITED_CATCHUP_CLEAR_REWARD_COINS : DAILY_LIMITED_CLEAR_REWARD_COINS)
          : DAILY_LIMITED_REPEAT_CLEAR_REWARD_COINS;
        this.lastClearRewardWasFirstToday = firstToday;
        this.lastClearRewardCoins = rewardCoins;
        addCoins(rewardCoins);
        this.coinBar.refresh();
        this.coinBar.bump();
        this.refreshCalendarButton();
      }
      if (this.lastClearRewardWasFirstToday) {
        AudioManager.playGrandVictorySound();
      } else {
        AudioManager.playLevelWinSound();
      }
    } else {
      AudioManager.playLevelFailSound();
    }
    this.trackDailyLimitedEnd(success, reason);
    this.showResultOverlay(success);
  }

  private trackDailyLimitedEnd(success: boolean, reason: DailyLimitedEndReason): void {
    analytics.track('daily_limited_end', {
      mode: 'daily_limited',
      level_id: this.level.dayOfMonth,
      theme_id: this.level.themeId,
      drink_name: this.level.drinkName,
      success,
      end_reason: reason,
      duration_ms: this.roundStartTs > 0 ? Date.now() - this.roundStartTs : 0,
      collected_count: this.collected,
      target_count: this.targetCount(),
      card_clicks: this.cardClicksThisRound,
      target_hits: this.targetHitsThisRound,
      buffer_adds: this.bufferAddsThisRound,
      max_buffer_size: this.maxBufferSizeThisRound,
      extra_buffer_unlocked: this.extraBufferSlotUnlocked,
      shuffle_tool_count: this.toolUsesThisRound.shuffle,
      undo_tool_count: this.toolUsesThisRound.undo,
      lift_tool_count: this.toolUsesThisRound.lift,
      reward_coins: success ? this.lastClearRewardCoins : 0,
      first_clear_today: success ? this.lastClearRewardWasFirstToday : false,
    });
  }

  private completeRoundByGm(): void {
    if (this.roundEnded) {
      return;
    }
    this.bufferMatchResolving = false;
    this.animatingBufferMatchIndexes = [];
    this.collected = this.targetCount();
    this.collectedByFruit = {};
    this.level.targets.forEach((target) => {
      this.collectedByFruit[target.fruitId] = target.requiredCount;
    });
    this.renderAll();
    this.finishRound(true, 'gm_complete');
  }

  private topStackCard(columnIndex: number, stackBand: number): CardState | null {
    let top: CardState | null = null;
    for (const card of this.cards) {
      if (card.zone !== 'stack' || card.columnIndex !== columnIndex || card.stackBand !== stackBand || card.removed) {
        continue;
      }
      if (!top || card.depthIndex > top.depthIndex) {
        top = card;
      }
    }
    return top;
  }

  private isTargetFruit(fruitId: FruitId): boolean {
    if (this.targetFruitSet.size === 0) {
      this.refreshGameStateCaches();
    }
    return this.targetFruitSet.has(fruitId);
  }

  private targetCount(): number {
    return getDailyLimitedTargetCount(this.level);
  }

  private targetRequiredCount(fruitId: FruitId): number {
    return this.level.targets.find((target) => target.fruitId === fruitId)?.requiredCount ?? 0;
  }

  private hasMetAllTargetCounts(): boolean {
    return this.level.targets.every((target) => (
      (this.collectedByFruit[target.fruitId] ?? 0) >= target.requiredCount
    ));
  }

  private activeBufferSize(): number {
    return this.level.bufferSize + (this.extraBufferSlotUnlocked ? 1 : 0);
  }

  private getToolUnavailableReason(kind: DailyToolKind): string | null {
    if (kind === 'undo') {
      return this.history.length <= 0 ? '还没有可撤销的操作' : null;
    }
    if (kind === 'lift') {
      if (this.buffer.length <= 0) {
        return '暂存栏没有水果可上移';
      }
      if (this.findFlatEmptySlots().length <= 0) {
        return '上方平铺区已满，先消除几张再上移';
      }
      return null;
    }
    const remaining = this.cards.filter((card) => !card.removed);
    return remaining.length < 2 ? '当前没有可洗牌的卡片' : null;
  }

  private findFlatEmptySlots(): Array<{ columnIndex: number; depthIndex: number }> {
    const occupied = new Set(
      this.cards
        .filter((card) => card.zone === 'lift' && !card.removed)
        .map((card) => `${card.depthIndex}:${card.columnIndex}`),
    );
    const slots: Array<{ columnIndex: number; depthIndex: number }> = [];
    for (let row = 0; row < DAILY_FLAT_ROWS; row += 1) {
      for (let col = 0; col < DAILY_FLAT_COLS; col += 1) {
        const key = `${row}:${col}`;
        if (!occupied.has(key)) {
          slots.push({ columnIndex: col, depthIndex: row });
        }
      }
    }
    return slots;
  }

  private getBowlSlots(): DailyBowlSlot[] {
    return this.level.targets.map((target) => ({
      fruitId: target.fruitId,
      start: 0,
      capacity: target.requiredCount,
    }));
  }

  private toast(title: string): void {
    const api = typeof wx !== 'undefined' ? wx : null;
    api?.showToast?.({ title, icon: 'none', duration: 1200 });
  }
}
