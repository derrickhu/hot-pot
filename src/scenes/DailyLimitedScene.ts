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
import { PersistService } from '@/core/PersistService';
import type { Scene } from '@/core/SceneManager';
import { SceneManager } from '@/core/SceneManager';
import { analytics } from '@/analytics';
import { recordDailySideModePlay } from '@/game/DailyActivityState';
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
  getPairReadyFruitSet,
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
import { addCoins, spendCoins } from '@/game/Wallet';
import { CoinBar, COIN_ICON_TEXTURE_KEY, COIN_ICON_TEXTURE_PATH, createCoinIcon } from '@/gameobjects/CoinBar';
import { DailyJournalCalendarOverlay } from '@/gameobjects/DailyJournalCalendarOverlay';
import {
  loadBowlCoreSubpackage,
  loadBowlSubpackage,
  loadBowlThemesSubpackage,
  loadDailyLimitedSubpackage,
  loadDailyRecipesSubpackage,
} from '@/utils/loadBowlSubpackage';
import { showRewardedAd, warmupRewardedAd } from '@/utils/rewardedAd';
import {
  attachStorybookPressScale,
  createSoftWarmAuraSprite,
  createStorybookButton,
  createStorybookCloseButton,
  createStorybookNineSlice,
  preloadStorybookUiKit,
  STORYBOOK_FONT_FAMILY,
} from '@/utils/storybookUiKit';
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

interface OrderPlateSlotView {
  root: PIXI.Container;
  plateBody: PIXI.Container;
  fruitsLayer: PIXI.Container;
  cardBg: PIXI.Graphics;
  barFill: PIXI.Graphics;
  countText: PIXI.Text;
  subText: PIXI.Text;
  doneGlow: PIXI.Container;
  plateOffsetX: number;
  stationW: number;
  stationH: number;
  barX: number;
  barY: number;
  barW: number;
  signature: string;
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

const DAILY_LIMITED_CLEAR_REWARD_COINS = 50;
const DAILY_LIMITED_REPEAT_CLEAR_REWARD_COINS = 5;
const DAILY_LIMITED_TOOL_COIN_COST = 10;
const DAILY_LIMITED_RULE_INTRO_STATE_KEY = 'hot_pot_daily_limited_rule_intro_v1';
const DAILY_TEXTURE_PREFIX = 'daily_limited_fruit_';
const DAILY_LIMITED_REWARDED_AD_UNIT_ID = 'adunit-bf1f15914de547fc';
const DAILY_BACK_BUTTON_TEXTURE_KEY = 'daily_limited_back_button';
const DAILY_BACK_BUTTON_PATH = 'assets/images/gameplay_back_button.png';
const DAILY_PLATES_TEXTURE_KEY = 'bowl_plates';
const DAILY_PLATES_TEXTURE_PATH = 'subpackages/bowl_game/assets/images/bowl_plates.png';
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
const DAILY_CLEAR_BANNER_TEXTURE_KEY = 'daily_limited_clear_banner';
const DAILY_CLEAR_BANNER_PATH = 'subpackages/daily_limited/assets/images/daily_limited/daily_limited_clear_banner_v1.png';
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
  private readonly orderPlateViews = new Map<number, OrderPlateSlotView>();
  private orderPlatesSignature = '';
  private targetFruitSet: ReadonlySet<FruitId> = new Set();
  private pairReadyFruitSet: ReadonlySet<FruitId> = new Set();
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

  // 目标卡呼吸光圈（严格不动卡片本体坐标与缩放，杜绝堆叠露出条高低不齐）
  private readonly targetHintRoots = new Set<{ glow: PIXI.Graphics; phase: number }>();
  private targetHintMasterTicker: (() => void) | null = null;
  private readonly transientTickers = new Set<() => void>();
  private readonly loadedTextureKeys = new Set<string>();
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
    TextureCache.unloadMany(this.loadedTextureKeys);
    this.loadedTextureKeys.clear();
    this.loaded = false;
    this.loadingPromise = null;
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
    this.coinBar.position.set(102, this.layout.hudY);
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
      preloadStorybookUiKit(),
    ]);
    await Promise.all([
      this.loadSceneTexture(DAILY_MEADOW_BG_TEXTURE_KEY, DAILY_MEADOW_BG_PATH),
      this.loadSceneTexture(DAILY_PICNIC_CLOTH_TEXTURE_KEY, DAILY_PICNIC_CLOTH_PATH),
      this.loadSceneTexture(DAILY_WOOD_TRAY_TEXTURE_KEY, DAILY_WOOD_TRAY_PATH),
      TextureCache.load(DAILY_PLATES_TEXTURE_KEY, DAILY_PLATES_TEXTURE_PATH),
      this.loadSceneTexture(DAILY_BACK_BUTTON_TEXTURE_KEY, DAILY_BACK_BUTTON_PATH),
      this.loadSceneTexture(DAILY_TOOL_BUTTONS_TEXTURE_KEY, DAILY_TOOL_BUTTONS_PATH),
      this.loadSceneTexture(DAILY_TOOL_PANELS_TEXTURE_KEY, DAILY_TOOL_PANELS_PATH),
      this.loadSceneTexture(this.level.recipeCard.textureKey, this.level.recipeCard.path),
      this.loadSceneTexture(DAILY_CLEAR_BANNER_TEXTURE_KEY, DAILY_CLEAR_BANNER_PATH),
      TextureCache.load(COIN_ICON_TEXTURE_KEY, COIN_ICON_TEXTURE_PATH),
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
    });
    this.hudLayer.addChild(this.backButtonRoot);

    // 通用暖木手绘金币条
    this.coinBar.scale.set(0.86);
    this.coinBar.position.set(102, this.layout.hudY);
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

    // GM 测试按钮（仅微信开发者工具可见）
    if (isWxDevtoolsSimulator()) {
      const gmBtn = createStorybookButton('GM测试', 112, 42, 'orange', 18);
      gmBtn.position.set(Game.logicWidth - 78, this.layout.hudY + 52);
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
    const target = 56;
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

    // 精准位于金币条（右侧 ~248）与微信胶囊（左侧 ~583）之间
    const pillLeft = 262;
    const pillRight = 562;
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

  private refreshGameStateCaches(): void {
    if (this.targetFruitSet.size !== this.level.targets.length) {
      this.targetFruitSet = new Set(this.level.targets.map((target) => target.fruitId));
    }
    this.pairReadyFruitSet = getPairReadyFruitSet(this.buffer);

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

  // ==================== 野餐布大尺寸目标订单盘（显眼任务标 + 超大白瓷盘 + 清晰订单小票） ====================

  private renderOrderPlates(): void {
    const W = Game.logicWidth;
    const bowlSlots = this.getBowlSlots();
    const plateSize = this.layout.plateSize;
    const cy = this.layout.plateCenterY;
    const { stationW, stationH, gap, plateOffsetX } = this.getOrderStationMetrics(bowlSlots.length);
    const totalW = bowlSlots.length * stationW + Math.max(0, bowlSlots.length - 1) * gap;
    const startX = Math.round((W - totalW) / 2);

    const layoutSig = `${this.level.themeId}|${plateSize}|${cy}|${this.layout.orderHeaderY}|`
      + bowlSlots.map((s) => `${s.fruitId}|${s.capacity}`).join(',');
    if (this.orderPlatesSignature !== layoutSig) {
      destroyContainerChildren(this.orderPlateLayer);
      this.orderPlateViews.clear();
      this.orderPlatesSignature = layoutSig;

      // 野餐布顶部显眼订单任务条（玩家 0.2 秒看懂目标：收集什么、做哪杯特调！）
      const headerRoot = new PIXI.Container();
      headerRoot.position.set(Math.round(W / 2), this.layout.orderHeaderY);
      const headerTxt = new PIXI.Text(`★ 收集目标鲜果 · 特调「${this.level.drinkName}」★`, {
        fontFamily: FONT,
        fontSize: this.layout.compact ? 19 : 21,
        fill: 0xfff8de,
        fontWeight: '900',
        stroke: 0x3b1808,
        strokeThickness: 3,
      });
      headerTxt.anchor.set(0.5);
      headerTxt.resolution = 2;
      const hw = Math.min(W - 86, Math.ceil(headerTxt.width + 38));
      if (headerTxt.width > hw - 24) {
        headerTxt.scale.set((hw - 24) / headerTxt.width);
      }
      const hh = this.layout.compact ? 32 : 36;
      const hBg = new PIXI.Graphics();
      hBg.beginFill(0x5c1a12, 0.26);
      hBg.drawRoundedRect(-hw / 2, -hh / 2 + 3, hw, hh, hh / 2);
      hBg.endFill();
      hBg.beginFill(0x4a2210, 0.96);
      hBg.lineStyle(2.5, 0xffd570, 0.95);
      hBg.drawRoundedRect(-hw / 2, -hh / 2, hw, hh, hh / 2);
      hBg.endFill();
      headerRoot.addChild(hBg, headerTxt);
      this.orderPlateLayer.addChild(headerRoot);
    }

    for (let i = 0; i < bowlSlots.length; i += 1) {
      const slot = bowlSlots[i]!;
      const stationCx = startX + i * (stationW + gap) + stationW / 2;
      const targetCollected = this.collectedByFruit[slot.fruitId] ?? 0;
      const filled = Math.max(0, Math.min(slot.capacity, targetCollected - slot.start));
      const hiding = this.bowlIncomingHidden.get(i) ?? 0;
      const visibleFilled = Math.max(0, filled - hiding);
      const fillSig = `${visibleFilled}/${slot.capacity}`;

      let view = this.orderPlateViews.get(i);
      if (!view) {
        view = this.buildOrderPlateSlotView(stationCx, cy, plateSize, stationW, stationH, plateOffsetX, slot, bowlSlots.length);
        this.orderPlateLayer.addChild(view.root);
        this.orderPlateViews.set(i, view);
      }
      if (view.signature !== fillSig) {
        this.updateOrderPlateView(view, slot, visibleFilled, plateSize);
        view.signature = fillSig;
      }
    }
  }

  private buildOrderPlateSlotView(
    cx: number,
    cy: number,
    plateSize: number,
    stationW: number,
    stationH: number,
    plateOffsetX: number,
    slot: DailyBowlSlot,
    slotCount: number,
  ): OrderPlateSlotView {
    const root = new PIXI.Container();
    root.position.set(cx, cy);

    // 1. 野餐布上的大号手绘订单底卡（承托右侧订单数字与进度条，与红白格布形成高反差奶白前景！）
    const cardBg = new PIXI.Graphics();
    root.addChild(cardBg);

    // 2. 左侧超大亮白陶瓷盘主体（自带暖布投影 + 集满暖金光环 + 鲜明粗描边轮廓）
    const plateAnchor = new PIXI.Container();
    plateAnchor.position.set(plateOffsetX, 0);
    root.addChild(plateAnchor);

    const groundShadow = new PIXI.Graphics();
    groundShadow.beginFill(0x5e1c14, 0.28);
    groundShadow.drawCircle(2, 5, plateSize * 0.49);
    groundShadow.endFill();
    plateAnchor.addChild(groundShadow);

    const doneGlow = new PIXI.Container();
    doneGlow.addChild(createSoftWarmAuraSprite(plateSize + 40, 0xffe478, 0.85));
    doneGlow.visible = false;
    plateAnchor.addChild(doneGlow);

    const plateBody = new PIXI.Container();
    const plateSheet = TextureCache.get(DAILY_PLATES_TEXTURE_KEY);
    if (plateSheet) {
      const colW = Math.floor(plateSheet.width / 2);
      const discTex = new PIXI.Texture(plateSheet.baseTexture, new PIXI.Rectangle(0, 0, colW, plateSheet.height));
      const sp = new PIXI.Sprite(discTex);
      sp.anchor.set(0.5);
      sp.scale.set(plateSize / Math.max(colW, plateSheet.height));
      plateBody.addChild(sp);
    } else {
      const g = new PIXI.Graphics();
      g.beginFill(0xfffff8, 1);
      g.lineStyle(4, 0x46220e, 1);
      g.drawCircle(0, 0, plateSize / 2 - 2);
      g.endFill();
      g.lineStyle(2.2, 0xd8c3a0, 0.78);
      g.drawCircle(0, 0, plateSize * 0.36);
      plateBody.addChild(g);
    }
    // 给白瓷盘补一圈干净细巧克力墨线，确保在白格子上轮廓同样锐利突出
    const rimRing = new PIXI.Graphics();
    rimRing.lineStyle(3, 0x46220e, 0.92);
    rimRing.drawCircle(0, 0, plateSize / 2 - 3);
    plateBody.addChild(rimRing);

    const fruitsLayer = new PIXI.Container();
    plateBody.addChild(fruitsLayer);
    plateAnchor.addChild(plateBody);

    // 3. 右侧清晰醒目订单信息（果名 + 大号进度数字 0/9 + 还差几颗 + 实时进度条）
    const plateRightEdge = plateOffsetX + plateSize / 2;
    const textLeft = plateRightEdge + (slotCount >= 3 ? 6 : 12);
    const textRight = stationW / 2 - (slotCount >= 3 ? 10 : 14);
    const textCx = Math.round((textLeft + textRight) / 2);
    const barW = Math.max(76, textRight - textLeft - 4);
    const barX = Math.round(textCx - barW / 2);
    const barY = Math.round(stationH * 0.20);

    const fruitName = FRUIT_MAP[slot.fruitId].label;
    const titleLabel = slotCount === 1 ? `主料 · ${fruitName}` : fruitName;
    const nameText = new PIXI.Text(titleLabel, {
      fontFamily: FONT,
      fontSize: slotCount >= 3 ? 19 : (this.layout.compact ? 21 : 23),
      fill: 0x46220e,
      fontWeight: '900',
    });
    nameText.anchor.set(0.5);
    nameText.resolution = 2;
    if (nameText.width > barW + 8) {
      nameText.scale.set((barW + 8) / nameText.width);
    }
    nameText.position.set(textCx, Math.round(-stationH * 0.30));
    root.addChild(nameText);

    const countText = new PIXI.Text(`0/${slot.capacity}`, {
      fontFamily: FONT,
      fontSize: slotCount >= 3 ? 24 : (slotCount === 1 ? 34 : (this.layout.compact ? 28 : 31)),
      fill: 0xd94f14,
      fontWeight: '900',
      stroke: 0xfffef8,
      strokeThickness: 4,
    });
    countText.anchor.set(0.5);
    countText.resolution = 2;
    countText.position.set(textCx, Math.round(-stationH * 0.03));
    root.addChild(countText);

    const subText = new PIXI.Text(`还差 ${slot.capacity} 颗`, {
      fontFamily: FONT,
      fontSize: slotCount >= 3 ? 13 : 15,
      fill: 0x85491e,
      fontWeight: '800',
    });
    subText.anchor.set(0.5);
    subText.resolution = 2;
    subText.position.set(textCx, Math.round(stationH * 0.34));
    root.addChild(subText);

    const barFill = new PIXI.Graphics();
    root.addChild(barFill);

    return {
      root,
      plateBody,
      fruitsLayer,
      cardBg,
      barFill,
      countText,
      subText,
      doneGlow,
      plateOffsetX,
      stationW,
      stationH,
      barX,
      barY,
      barW,
      signature: '',
    };
  }

  private updateOrderPlateView(
    view: OrderPlateSlotView,
    slot: DailyBowlSlot,
    filled: number,
    plateSize: number,
  ): void {
    const isFull = filled >= slot.capacity;
    const isActive = filled > 0 && !isFull;
    const remain = Math.max(0, slot.capacity - filled);
    const { stationW, stationH, barX, barY, barW } = view;

    // 重绘大号订单卡底板（未开始：亮奶白+深棕粗线；收集中：暖金亮边；集齐：清新嫩绿）
    const g = view.cardBg;
    g.clear();
    g.beginFill(0x5c1a12, 0.24);
    g.drawRoundedRect(-stationW / 2 + 2, -stationH / 2 + 6, stationW, stationH - 4, 24);
    g.endFill();

    const fillCol = isFull ? 0xe7fad6 : isActive ? 0xfff7dc : 0xfffff6;
    const borderCol = isFull ? 0x2c8c38 : isActive ? 0xe67b14 : 0x4a2410;
    g.beginFill(fillCol, 0.98);
    g.lineStyle(3.2, borderCol, 1);
    g.drawRoundedRect(-stationW / 2, -stationH / 2 + 2, stationW, stationH - 4, 24);
    g.endFill();

    // 卡片内小进度条
    const barH = 12;
    const ratio = Math.min(1, filled / Math.max(1, slot.capacity));
    const bf = view.barFill;
    bf.clear();
    bf.beginFill(0xe8d9be, 1);
    bf.lineStyle(1.8, 0x6b3e1a, 0.8);
    bf.drawRoundedRect(barX, barY - barH / 2, barW, barH, barH / 2);
    bf.endFill();
    if (ratio > 0) {
      const fw = Math.max(barH, Math.round((barW - 2) * ratio));
      bf.lineStyle(0);
      bf.beginFill(isFull ? 0x3ec442 : 0xffaa1c, 1);
      bf.drawRoundedRect(barX + 1, barY - barH / 2 + 1, fw, barH - 2, (barH - 2) / 2);
      bf.endFill();
    }

    if (isFull) {
      view.countText.text = '✓ 集齐';
      view.countText.style.fill = 0x268a32;
      view.subText.text = `${slot.capacity}/${slot.capacity} 完成`;
      view.subText.style.fill = 0x2a7d34;
    } else {
      view.countText.text = `${filled}/${slot.capacity}`;
      view.countText.style.fill = isActive ? 0xd9560e : 0xc44314;
      view.subText.text = `还差 ${remain} 颗`;
      view.subText.style.fill = 0x7d461d;
    }
    view.doneGlow.visible = isFull;

    // 超大白瓷盘内核心目标鲜果（即使 0 颗也清晰展示大图标目标剪影，集满亮起翠绿对勾章！）
    destroyContainerChildren(view.fruitsLayer);
    const bigIconSize = Math.round(plateSize * 0.64);
    const icon = this.createFruitIcon(slot.fruitId, bigIconSize);
    icon.position.set(0, -1);
    icon.alpha = filled > 0 ? 1 : 0.86;
    view.fruitsLayer.addChild(icon);

    if (isFull) {
      const checkBg = new PIXI.Graphics();
      checkBg.beginFill(0x36b540, 1);
      checkBg.lineStyle(2.5, 0xfffef8, 1);
      checkBg.drawCircle(plateSize * 0.28, plateSize * 0.26, 15);
      checkBg.endFill();
      const checkTxt = new PIXI.Text('✓', {
        fontFamily: FONT,
        fontSize: 19,
        fill: 0xffffff,
        fontWeight: '900',
      });
      checkTxt.anchor.set(0.5);
      checkTxt.resolution = 2;
      checkTxt.position.set(plateSize * 0.28, plateSize * 0.25);
      view.fruitsLayer.addChild(checkBg, checkTxt);
    } else {
      const starBadge = new PIXI.Graphics();
      starBadge.beginFill(0xf27618, 1);
      starBadge.lineStyle(2, 0xfff9e0, 1);
      starBadge.drawCircle(plateSize * 0.29, -plateSize * 0.27, 13);
      starBadge.endFill();
      const starTxt = new PIXI.Text('★', {
        fontFamily: FONT,
        fontSize: 15,
        fill: 0xfff7b8,
        fontWeight: '900',
      });
      starTxt.anchor.set(0.5);
      starTxt.resolution = 2;
      starTxt.position.set(plateSize * 0.29, -plateSize * 0.275);
      view.fruitsLayer.addChild(starBadge, starTxt);
    }
  }

  private bounceOrderPlate(slotIndex: number): void {
    const view = this.orderPlateViews.get(slotIndex);
    if (!view || view.plateBody.destroyed) {
      return;
    }
    const target = view.plateBody;
    const start = performance.now();
    const duration = 260;
    const tick = () => {
      if (target.destroyed || !this.container.parent) {
        this.removeTransientTicker(tick);
        return;
      }
      const t = Math.min(1, (performance.now() - start) / duration);
      const scale = 1 + Math.sin(t * Math.PI) * 0.16 * (1 - t * 0.35);
      target.scale.set(scale);
      if (t >= 1) {
        target.scale.set(1);
        this.removeTransientTicker(tick);
      }
    };
    this.addTransientTicker(tick);
  }

  // ==================== 牌堆与 3×8 平铺区（暖木陶瓷手绘牌面） ====================

  private renderCards(): void {
    const boardTop = this.layout.boardTop;
    const startX = this.stackStartX();
    const visibleIds = new Set<string>();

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
        const isPairReady = clickable && !isTarget && this.pairReadyFruitSet.has(card.fruitId);
        // 去掉次层偷看提示：所有被遮挡牌保持完全盲盒牌背，还原真实策略挑战感
        const key = clickable
          ? `${card.fruitId}|1|${isTarget ? 1 : 0}|${isPairReady ? 1 : 0}|${card.depthIndex}`
          : `back|0|${card.depthIndex}`;
        visibleIds.add(card.id);
        const existing = this.mountedStackCardViews.get(card.id);
        if (existing && existing.key === key && !existing.view.destroyed) {
          existing.view.position.set(x, y);
          existing.view.zIndex = band * 100 + card.depthIndex;
          continue;
        }
        if (existing && !existing.view.destroyed) {
          existing.view.destroy({ children: true });
        }
        const view = this.createCardView(card, clickable, isTarget, isPairReady, false, false);
        view.position.set(x, y);
        view.zIndex = band * 100 + card.depthIndex;
        this.cardLayer.addChild(view);
        this.mountedStackCardViews.set(card.id, { view, key });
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
    for (const card of this.cards) {
      if (card.zone !== 'lift' || card.removed) {
        continue;
      }
      const x = startX + card.columnIndex * (cardW + cardGap);
      const yPos = flatAreaY + card.depthIndex * (cardH + flatRowGap);
      const isFrozen = Boolean(card.frozen);
      const isTarget = !isFrozen && this.isTargetFruit(card.fruitId);
      const isPairReady = !isFrozen && !isTarget && this.pairReadyFruitSet.has(card.fruitId);
      const key = `${card.fruitId}|1|${isTarget ? 1 : 0}|${isPairReady ? 1 : 0}|${isFrozen ? 1 : 0}`;
      visibleIds.add(card.id);
      const existing = this.mountedLiftCardViews.get(card.id);
      if (existing && existing.key === key && !existing.view.destroyed) {
        existing.view.position.set(x, yPos);
        continue;
      }
      if (existing && !existing.view.destroyed) {
        existing.view.destroy({ children: true });
      }
      const view = this.createCardView(card, true, isTarget, isPairReady, false, isFrozen);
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
    const txt = new PIXI.Text(`❄ 微冰特调：消1次三消或再捞${needTargets}颗目标果破冰`, {
      fontFamily: FONT,
      fontSize: 15,
      fill: 0x1e5c82,
      fontWeight: '900',
    });
    txt.anchor.set(0.5);
    txt.resolution = 2;
    const pw = Math.ceil(txt.width + 26);
    const ph = 26;
    const bg = new PIXI.Graphics();
    bg.beginFill(0xe5f7ff, 0.96);
    bg.lineStyle(2, 0x4b99c4, 1);
    bg.drawRoundedRect(-pw / 2, -ph / 2, pw, ph, ph / 2);
    bg.endFill();
    this.frostHintPill.addChild(bg, txt);
    this.frostHintPill.position.set(Math.round(Game.logicWidth / 2), this.layout.dividerY);
  }

  private createCardView(
    card: CardState,
    clickable: boolean,
    isTarget: boolean,
    isPairReady: boolean,
    _isNextBelowTop = false,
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

    const cardBg = new PIXI.Graphics();
    if (clickable) {
      // 对标《砖了个砖》瓷砖质感：干净温润乳白釉面 + 利落清爽果绿薄底边 + 超大鲜艳完整水果主体！
      cardBg.beginFill(0x1f4528, 0.22);
      cardBg.drawRoundedRect(-hw + 1, -hh + 5, cardW - 2, cardH - 2, cornerR);
      cardBg.endFill();

      const lipColor = isFrozen
        ? 0x62bae3
        : isTarget
          ? 0xf07a14
          : isPairReady
            ? 0x26b584
            : 0x8ad150;
      const borderColor = isFrozen
        ? 0x266a94
        : isTarget
          ? 0xa33f06
          : isPairReady
            ? 0x156e4d
            : 0x452612;
      const faceColor = isFrozen
        ? 0xe8f8ff
        : isTarget
          ? 0xfff3a3
          : isPairReady
            ? 0xe8fff5
            : 0xfffff4;

      // 利落 5.5px 3D 底边，留足大面积亮白牌面给高饱和完整水果！
      cardBg.beginFill(lipColor, 1);
      cardBg.lineStyle(2.2, borderColor, 1);
      cardBg.drawRoundedRect(-hw + 1, -hh + 1, cardW - 2, cardH - 1, cornerR);
      cardBg.endFill();

      cardBg.beginFill(faceColor, 1);
      cardBg.lineStyle(isTarget || isPairReady || isFrozen ? 2.6 : 2.1, borderColor, 1);
      cardBg.drawRoundedRect(-hw + 1, -hh, cardW - 2, cardH - 6, cornerR);
      cardBg.endFill();

      // 柔和温润左上釉光（干净通透、不抢水果颜色）
      cardBg.lineStyle(0);
      cardBg.beginFill(0xffffff, 0.9);
      cardBg.drawRoundedRect(-hw + 7, -hh + 3, cardW - 14, 7, 3.5);
      cardBg.endFill();
    } else {
      // 被遮挡堆叠牌：纯牌背阶梯厚度（完全隐藏下方水果与目标，保留真实消除悬念与挑战感）
      const shade = card.depthIndex % 2 === 0 ? 0x91a392 : 0x849685;
      cardBg.beginFill(shade, 1);
      cardBg.lineStyle(1.6, 0x4e6150, 0.86);
      cardBg.drawRoundedRect(-hw + 1, -hh + 1, cardW - 2, cardH - 2, cornerR);
      cardBg.endFill();
      cardBg.lineStyle(0);
      cardBg.beginFill(0xb0c2b1, 0.42);
      cardBg.drawRoundedRect(-hw + 6, -hh + 3, cardW - 12, 4, 2);
      cardBg.endFill();
    }
    body.addChild(cardBg);

    let hintGlow: PIXI.Graphics | null = null;
    if (isTarget) {
      const glow = new PIXI.Graphics();
      glow.lineStyle(3, 0xffb81c, 0.96);
      glow.drawRoundedRect(-hw + 3.5, -hh + 2.5, cardW - 7, cardH - 11, cornerR - 2.5);
      body.addChild(glow);
      hintGlow = glow;
    } else if (isPairReady) {
      const glow = new PIXI.Graphics();
      glow.lineStyle(2.6, 0x2ad18e, 0.94);
      glow.drawRoundedRect(-hw + 3.5, -hh + 2.5, cardW - 7, cardH - 11, cornerR - 2.5);
      body.addChild(glow);
      hintGlow = glow;
    }

    if (clickable) {
      // 超大饱满完整水果图标（占牌面 ~84%，对标《砖了个砖》一眼秒认！）
      const iconSize = Math.min(64, Math.round(Math.min(cardW, cardH) * 0.84));
      const icon = this.createFruitIcon(card.fruitId, iconSize);
      icon.position.set(0, -2.5);
      icon.alpha = isFrozen ? 0.68 : 1;
      body.addChild(icon);
    }

    // 冰霜壳视觉（微冰特调词条）
    if (isFrozen) {
      const frost = new PIXI.Graphics();
      frost.beginFill(0xccefff, 0.42);
      frost.drawRoundedRect(-hw + 3, -hh + 2, cardW - 6, cardH - 10, cornerR - 2);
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

    // 目标水果右上角暖金星章 / 凑3救命左上角翠绿角标
    if (isTarget) {
      const starBadge = new PIXI.Graphics();
      starBadge.beginFill(0xf27a24, 1);
      starBadge.lineStyle(2, 0xfff8e2, 1);
      starBadge.drawCircle(hw - 10, -hh + 10, 10);
      starBadge.endFill();
      const starTxt = new PIXI.Text('★', {
        fontFamily: FONT,
        fontSize: 13,
        fill: 0xfff7b8,
        fontWeight: '900',
      });
      starTxt.anchor.set(0.5);
      starTxt.resolution = 2;
      starTxt.position.set(hw - 10, -hh + 9.5);
      body.addChild(starBadge, starTxt);
    } else if (isPairReady) {
      const pill = new PIXI.Graphics();
      pill.beginFill(0x3ba842, 1);
      pill.lineStyle(2, 0xfffef8, 1);
      pill.drawRoundedRect(-hw + 3, -hh + 2, 34, 18, 9);
      pill.endFill();
      const pillTxt = new PIXI.Text('凑3', {
        fontFamily: FONT,
        fontSize: 11,
        fill: 0xfffef8,
        fontWeight: '900',
      });
      pillTxt.anchor.set(0.5);
      pillTxt.resolution = 2;
      pillTxt.position.set(-hw + 20, -hh + 11);
      body.addChild(pill, pillTxt);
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

    if (hintGlow) {
      this.attachTargetCardHint(hintGlow);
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

  private attachTargetCardHint(glow: PIXI.Graphics): void {
    const entry = { glow, phase: this.targetHintRoots.size * 0.55 };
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
      const baseTime = (performance.now() - startedAt) / 240;
      let toRemove: typeof entry[] | null = null;
      for (const item of this.targetHintRoots) {
        const g = item.glow;
        if (g.destroyed || !g.parent) {
          (toRemove ??= []).push(item);
          continue;
        }
        const wave = (Math.sin(baseTime + item.phase) + 1) * 0.5;
        g.alpha = 0.45 + wave * 0.55;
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
    const pairReadySet = getPairReadyFruitSet(this.buffer);

    for (let i = 0; i < totalSlots; i += 1) {
      const x = startX + i * (slotSize + gap);
      const locked = i >= activeSize;
      const fruitId = this.buffer[i];
      const isMatching = this.animatingBufferMatchIndexes.includes(i);
      const isIncoming = (this.bufferIncomingHidden.get(i) ?? 0) > 0;
      const showFruit = !!fruitId && !isMatching && !isIncoming;
      const isPairSlot = showFruit && !!fruitId && pairReadySet.has(fruitId);

      let key: string;
      if (locked) {
        key = `lock|${this.unlockBufferAdBusy ? 1 : 0}`;
      } else if (showFruit && fruitId) {
        key = `fruit|${fruitId}|${isPairSlot ? 1 : 0}`;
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
        const hs = slotSize / 2 - 2;
        const tile = new PIXI.Graphics();
        // 与主棋盘 1:1 同源的乳白瓷砖 + 清爽果绿薄底边，完整鲜果在深胡桃木凹槽中格外清透！
        tile.beginFill(isPairSlot ? 0xf07a14 : 0x8ad150, 1);
        tile.lineStyle(2.1, isPairSlot ? 0x993c06 : 0x452612, 1);
        tile.drawRoundedRect(-hs, -hs + 1, hs * 2, hs * 2 - 1, 10);
        tile.endFill();
        tile.beginFill(isPairSlot ? 0xfff3a3 : 0xfffff4, 1);
        tile.lineStyle(2.1, isPairSlot ? 0xd96e14 : 0x452612, 1);
        tile.drawRoundedRect(-hs, -hs, hs * 2, hs * 2 - 5, 10);
        tile.endFill();
        view.addChild(tile);

        const icon = this.createFruitIcon(fruitId, Math.round(slotSize * 0.80));
        icon.position.set(0, -2);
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
      msg = '暂存已满！快点目标果 ★ 或绿标「凑3」绝杀！';
    } else {
      msg = '仅剩 1 格空位，优先点目标果或凑 3 消除哦~';
    }

    const txt = new PIXI.Text(msg, {
      fontFamily: FONT,
      fontSize: 16,
      fill: 0xfffef8,
      fontWeight: '900',
      stroke: isCritical ? 0x7a1c12 : 0x783c0c,
      strokeThickness: 3,
    });
    txt.anchor.set(0.5);
    txt.resolution = 2;

    const pw = Math.min(Game.logicWidth - 44, Math.ceil(txt.width + 30));
    if (txt.width > pw - 22) {
      txt.scale.set((pw - 22) / txt.width);
    }
    const ph = 30;
    const bg = new PIXI.Graphics();
    // 在复古红白野餐布上用深绛红/深焙橙 + 奶白外晕双边，确保 100% 醒目不融底
    bg.beginFill(0x3a140c, 0.30);
    bg.drawRoundedRect(-pw / 2, -ph / 2 + 3, pw, ph, ph / 2);
    bg.endFill();
    bg.beginFill(isCritical ? 0xb81c18 : 0xd97314, 0.98);
    bg.lineStyle(3, 0xfff7e2, 1);
    bg.drawRoundedRect(-pw / 2, -ph / 2, pw, ph, ph / 2);
    bg.endFill();

    this.bufferStatusPill.addChild(bg, txt);
    const stationBottom = this.layout.plateCenterY + Math.round((this.layout.plateSize + 8) / 2);
    const trayTop = this.layout.troughCenterY - Math.round(this.layout.troughHeight / 2);
    const pillY = Math.round((stationBottom + trayTop) / 2);
    this.bufferStatusPill.position.set(Math.round(Game.logicWidth / 2), pillY);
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

    const playPill = new PIXI.Graphics();
    playPill.beginFill(0xffb836, 1);
    playPill.lineStyle(2, 0x522810, 1);
    playPill.drawRoundedRect(-18, 4, 36, 20, 10);
    playPill.endFill();
    const video = new PIXI.Text('▶', {
      fontFamily: FONT,
      fontSize: 13,
      fill: 0x522810,
      fontWeight: '900',
    });
    video.anchor.set(0.5);
    video.resolution = 2;
    video.position.set(1, 14);
    root.addChild(playPill, video);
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
    const tagTxt = new PIXI.Text(isCritical ? '推荐破局' : '建议破局', {
      fontFamily: FONT,
      fontSize: 15,
      fill: 0xfffef8,
      fontWeight: '900',
      stroke: 0x5c2010,
      strokeThickness: 3,
    });
    tagTxt.anchor.set(0.5);
    tagTxt.resolution = 2;
    const tw = Math.ceil(tagTxt.width + 22);
    const th = 26;
    const tagBg = new PIXI.Graphics();
    tagBg.beginFill(isCritical ? 0xeb4c3b : 0xf08c28, 1);
    tagBg.lineStyle(2.5, 0x522210, 1);
    tagBg.drawRoundedRect(-tw / 2, -th / 2, tw, th, th / 2);
    tagBg.endFill();
    tagBg.lineStyle(0);
    tagBg.beginFill(isCritical ? 0xeb4c3b : 0xf08c28, 1);
    tagBg.moveTo(-5, th / 2 - 2);
    tagBg.lineTo(0, th / 2 + 5);
    tagBg.lineTo(5, th / 2 - 2);
    tagBg.closePath();
    tagBg.endFill();
    this.toolRescueCallout.addChild(tagBg, tagTxt);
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

  private getOrderStationMetrics(slotCount: number): { stationW: number; stationH: number; gap: number; plateOffsetX: number } {
    const { plateSize, compact } = this.layout;
    if (slotCount <= 1) {
      return {
        stationW: compact ? 444 : 472,
        stationH: plateSize + 8,
        gap: 0,
        plateOffsetX: compact ? -120 : -130,
      };
    }
    if (slotCount === 2) {
      return {
        stationW: compact ? 318 : 330,
        stationH: plateSize + 8,
        gap: 16,
        plateOffsetX: compact ? -88 : -94,
      };
    }
    return {
      stationW: compact ? 214 : 220,
      stationH: plateSize + 8,
      gap: 10,
      plateOffsetX: compact ? -52 : -55,
    };
  }

  private bowlSlotCenterByIndex(slotIndex: number): { x: number; y: number } {
    const bowlSlots = this.getBowlSlots();
    const { stationW, gap, plateOffsetX } = this.getOrderStationMetrics(bowlSlots.length);
    const totalW = bowlSlots.length * stationW + Math.max(0, bowlSlots.length - 1) * gap;
    const startX = Math.round((Game.logicWidth - totalW) / 2);
    const stationCx = startX + slotIndex * (stationW + gap) + stationW / 2;
    return {
      x: stationCx + plateOffsetX,
      y: this.layout.plateCenterY,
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

  // ==================== 飞行动画与果汁粒子反馈 ====================

  private spawnJuiceBurst(x: number, y: number, color: number, count = 7): void {
    if (!this.container.parent) {
      return;
    }
    const particles: Array<{ g: PIXI.Graphics; vx: number; vy: number }> = [];
    for (let i = 0; i < count; i += 1) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
      const speed = 1.6 + Math.random() * 2.4;
      const g = new PIXI.Graphics();
      const radius = 3.5 + Math.random() * 3.5;
      g.beginFill(i % 2 === 0 ? color : 0xfff5c2, 0.95);
      g.lineStyle(1.4, 0x522d18, 0.7);
      g.drawCircle(0, 0, radius);
      g.endFill();
      g.position.set(x, y);
      this.fxLayer.addChild(g);
      particles.push({ g, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 0.8 });
    }

    const start = performance.now();
    const duration = 260;
    const tick = () => {
      const progress = Math.min(1, (performance.now() - start) / duration);
      if (!this.container.parent || progress >= 1) {
        this.removeTransientTicker(tick);
        particles.forEach(({ g }) => {
          if (!g.destroyed) {
            g.parent?.removeChild(g);
            g.destroy();
          }
        });
        return;
      }
      for (const p of particles) {
        if (p.g.destroyed) continue;
        p.g.x += p.vx * (1 - progress * 0.55) * 2.2;
        p.g.y += p.vy * (1 - progress * 0.45) * 2.2 + progress * 1.4;
        p.g.alpha = 1 - progress;
        p.g.scale.set(1 - progress * 0.45);
      }
    };
    this.addTransientTicker(tick);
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
    if (!card || card.removed || card.frozen) {
      return;
    }
    if (card.zone === 'stack' && this.topStackCard(card.columnIndex, card.stackBand)?.id !== card.id) {
      return;
    }

    const fruitId = card.fruitId;
    const isTarget = this.isTargetFruit(fruitId);
    // 目标水果直飞顶部圆碟，不再被暂存栏三消动画误阻塞！
    if (this.bufferMatchResolving && !isTarget) {
      return;
    }

    Haptics.light();
    this.cardClicksThisRound += 1;
    const fromPos = this.cardWorldCenter(card);
    this.spawnJuiceBurst(fromPos.x, fromPos.y, FRUIT_MAP[fruitId].color, isTarget ? 8 : 5);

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

    // 若触发凑齐2连变化，同步刷新两块牌层的「凑3」高亮标识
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
      AudioManager.playScoopSound();
      this.bounceOrderPlate(bowlSlotIndex);
      this.spawnJuiceBurst(targetCenter.x, targetCenter.y, FRUIT_MAP[fruitId].color, 8);
      if (canCountForGoal) {
        this.showTargetCollectEncouragement(targetCenter.x, targetCenter.y, comboAtHit);
      }
      this.renderOrderPlates();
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
    const sampleFruit = this.buffer[matchIndexes[0]!] ?? 'orange';

    const ring = new PIXI.Graphics();
    ring.lineStyle(5, 0xffd75e, 0.95);
    ring.drawCircle(0, 0, 26);
    ring.position.set(avgX, avgY);
    ring.scale.set(0.4);
    fxRoot.addChild(ring);

    const items = matchIndexes.map((bufferIndex, i) => {
      const center = centers[i]!;
      const fruitId = this.buffer[bufferIndex];
      const holder = new PIXI.Container();
      holder.position.set(center.x, center.y);
      if (fruitId) {
        holder.addChild(this.createFruitIcon(fruitId, 56));
      }
      fxRoot.addChild(holder);
      return { holder, startX: center.x, startY: center.y };
    });

    AudioManager.playBufferMatchSound();
    this.spawnJuiceBurst(avgX, avgY, FRUIT_MAP[sampleFruit].color, 10);
    if (floatingCaption) {
      this.spawnFloatingBanner(avgX, avgY - 46, floatingCaption, 0xffef78, 0x7c2a0c);
    }

    const duration = 270;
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
      const mergeT = Math.min(1, p / 0.48);
      const easeMerge = 1 - (1 - mergeT) * (1 - mergeT);
      const fadeT = Math.max(0, (p - 0.42) / 0.58);

      for (const item of items) {
        item.holder.position.set(
          item.startX + (avgX - item.startX) * easeMerge * 0.72,
          item.startY + (avgY - item.startY) * easeMerge * 0.72,
        );
        item.holder.scale.set(1 + Math.sin(p * Math.PI) * 0.35);
        item.holder.alpha = 1 - fadeT;
      }

      ring.scale.set(0.4 + p * 1.9);
      ring.alpha = Math.max(0, 1 - p);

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
    let thawedCount = 0;
    for (const card of this.cards) {
      if (card.frozen) {
        card.frozen = false;
        thawedCount += 1;
        const pos = this.cardWorldCenter(card);
        this.spawnJuiceBurst(pos.x, pos.y, 0x8ce2ff, 9);
      }
    }
    if (thawedCount > 0) {
      AudioManager.playOrderCompleteSound();
      this.spawnFloatingBanner(
        Math.round(Game.logicWidth / 2),
        this.layout.flatPanelTop + 26,
        '❄ 薄冰全部融化！',
        0xe3f8ff,
        0x1d5d82,
      );
      this.renderLiftCards();
    }
  }

  private showTargetCollectEncouragement(cx: number, cy: number, combo: number): void {
    if (this.activeComboBanner && !this.activeComboBanner.destroyed) {
      this.activeComboBanner.parent?.removeChild(this.activeComboBanner);
      this.activeComboBanner.destroy();
    }
    const randomIndex = Math.floor(Math.random() * DAILY_TARGET_ENCOURAGEMENTS.length);
    const label = combo >= 2
      ? `连捞 ×${combo} · ${DAILY_TARGET_ENCOURAGEMENTS[randomIndex]!}`
      : DAILY_TARGET_ENCOURAGEMENTS[randomIndex]!;
    this.activeComboBanner = this.spawnFloatingBanner(cx + (Math.random() - 0.5) * 20, cy - 36, label, 0xfff59c, 0x6b2f0e);
  }

  private spawnFloatingBanner(x: number, y: number, label: string, fill: number, stroke: number): PIXI.Text {
    const clampedX = Math.max(130, Math.min(Game.logicWidth - 130, x));
    const text = new PIXI.Text(label, {
      fontFamily: FONT,
      fontSize: 27,
      fill,
      fontWeight: '900',
      stroke,
      strokeThickness: 5,
      lineJoin: 'round',
    });
    text.anchor.set(0.5);
    text.resolution = 2;
    text.position.set(clampedX, y);
    text.scale.set(0.8);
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
      this.executeTool(kind, 'ad');
    } finally {
      this.toolRewardedAdBusy = false;
    }
  }

  private useToolWithCoins(kind: DailyToolKind): boolean {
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
    const paid = spendCoins(DAILY_LIMITED_TOOL_COIN_COST);
    if (!paid.ok) {
      this.toast(`金币不足，需要${DAILY_LIMITED_TOOL_COIN_COST}金币`);
      return false;
    }
    this.coinBar.refresh();
    this.coinBar.bump();
    this.executeTool(kind, 'coin');
    return true;
  }

  private executeTool(kind: DailyToolKind, source: 'coin' | 'ad'): void {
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
    }
    AudioManager.playOrderCompleteSound();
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
    AudioManager.playOrderCompleteSound();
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
    AudioManager.playOrderCompleteSound();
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

      this.restoreFailedBufferCardForRevive();
      const liftedCount = this.reviveMoveAllBufferCardsUp();
      this.roundEnded = false;
      this.exitBufferPanic();
      destroyContainerChildren(this.overlayLayer);
      this.bufferIncomingHidden.clear();
      this.clearBufferRenderCache();
      this.shuffleRemainingCards('revive');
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
        this.extraBufferSlotUnlocked = true;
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
    if (this.roundEnded || this.hasSeenDailyRuleIntroToday()) {
      return;
    }
    this.showDailyRuleIntroPanel(false);
  }

  private showDailyRuleIntroPanel(fromHelpButton: boolean): void {
    const W = Game.logicWidth;
    const H = Game.logicHeight;
    destroyContainerChildren(this.overlayLayer);

    const dim = new PIXI.Graphics();
    dim.beginFill(0x24140a, 0.58);
    dim.drawRect(0, 0, W, H);
    dim.endFill();
    dim.eventMode = 'static';
    if (fromHelpButton) {
      dim.on('pointertap', () => {
        AudioManager.playButtonSound();
        destroyContainerChildren(this.overlayLayer);
      });
    }
    this.overlayLayer.addChild(dim);

    const panelW = Math.min(620, W - 56);
    const panelH = 656;
    const modal = new PIXI.Container();
    modal.position.set(Math.round(W / 2), Math.round(H / 2 + 8));
    modal.eventMode = 'static';
    modal.on('pointertap', (e: PIXI.FederatedPointerEvent) => e.stopPropagation());
    this.overlayLayer.addChild(modal);

    const frame = createStorybookNineSlice(
      'panelWoodFrame',
      panelW,
      panelH,
      { left: 64, top: 64, right: 64, bottom: 64 },
      { fill: 0xfff8ea, stroke: 0x522d18, radius: 34, strokeWidth: 6 },
    );
    modal.addChild(frame);

    // 顶部暖木招牌匾额
    const plaqueW = Math.min(410, panelW - 96);
    const plaqueH = 82;
    const plaqueY = -panelH / 2 + 8;
    const plaque = createStorybookNineSlice(
      'titlePlaque',
      plaqueW,
      plaqueH,
      { left: 64, top: 24, right: 64, bottom: 24 },
      { fill: 0xfff5db, stroke: 0x522d18, radius: 24, strokeWidth: 6 },
    );
    plaque.position.set(0, plaqueY);
    modal.addChild(plaque);

    const title = new PIXI.Text('今日限定特调', {
      fontFamily: FONT,
      fontSize: 32,
      fill: 0xffe45c,
      fontWeight: '900',
      stroke: 0x592c14,
      strokeThickness: 6.5,
      lineJoin: 'round',
    });
    title.anchor.set(0.5);
    title.resolution = 2;
    title.position.set(0, plaqueY - 1);
    modal.addChild(title);

    const closeModal = () => {
      AudioManager.playButtonSound();
      this.markDailyRuleIntroSeenToday();
      destroyContainerChildren(this.overlayLayer);
    };
    const closeBtn = createStorybookCloseButton(58, closeModal);
    closeBtn.position.set(panelW / 2 - 14, -panelH / 2 + 12);
    modal.addChild(closeBtn);

    // 饮品主题副标题
    const drinkBanner = new PIXI.Text(`收集目标水果，特调「${this.level.drinkName}」`, {
      fontFamily: FONT,
      fontSize: 23,
      fill: 0x6b3818,
      fontWeight: '900',
    });
    drinkBanner.anchor.set(0.5);
    drinkBanner.resolution = 2;
    drinkBanner.position.set(0, -panelH / 2 + 90);
    modal.addChild(drinkBanner);

    // 目标水果展示手账卡片行
    const targetRow = this.createRuleTargetFruitRow(panelW - 88);
    targetRow.position.set(0, -panelH / 2 + 196);
    modal.addChild(targetRow);

    // 今日特调词条高亮条
    const modBoxW = panelW - 84;
    const modBoxH = 54;
    const modY = 6;
    const modBg = new PIXI.Graphics();
    modBg.beginFill(0xfff1cf, 1);
    modBg.lineStyle(2.5, this.currentModifier.accentColor, 0.92);
    modBg.drawRoundedRect(-modBoxW / 2, modY - modBoxH / 2, modBoxW, modBoxH, 16);
    modBg.endFill();
    modal.addChild(modBg);

    const modBadge = new PIXI.Graphics();
    modBadge.beginFill(this.currentModifier.accentColor, 1);
    modBadge.lineStyle(2, 0x522d18, 1);
    modBadge.drawRoundedRect(-modBoxW / 2 + 12, modY - 15, 108, 30, 15);
    modBadge.endFill();
    const modBadgeTxt = new PIXI.Text(`✦ ${this.currentModifier.badge}`, {
      fontFamily: FONT,
      fontSize: 15,
      fill: 0xfffef8,
      fontWeight: '900',
    });
    modBadgeTxt.anchor.set(0.5);
    modBadgeTxt.resolution = 2;
    modBadgeTxt.position.set(-modBoxW / 2 + 66, modY);

    const modDescTxt = new PIXI.Text(this.currentModifier.shortDesc, {
      fontFamily: FONT,
      fontSize: 17,
      fill: 0x5c3014,
      fontWeight: '900',
    });
    modDescTxt.anchor.set(0, 0.5);
    modDescTxt.resolution = 2;
    const maxDescW = modBoxW - 144;
    if (modDescTxt.width > maxDescW) {
      modDescTxt.scale.set(maxDescW / modDescTxt.width);
    }
    modDescTxt.position.set(-modBoxW / 2 + 130, modY);
    modal.addChild(modBadge, modBadgeTxt, modDescTxt);

    // 简明手账规则框
    const tipBoxW = panelW - 84;
    const tipBoxH = 140;
    const tipBoxY = 118;
    const tipCard = createStorybookNineSlice(
      'cardParchment',
      tipBoxW,
      tipBoxH,
      { left: 28, top: 24, right: 28, bottom: 24 },
      { fill: 0xfffcf4, stroke: 0x7a4a24, radius: 18 },
    );
    tipCard.position.set(0, tipBoxY);
    modal.addChild(tipCard);

    const tipText = new PIXI.Text(
      '★ 点击带金星的目标水果，直飞下方白瓷订单盘\n✦ 其余水果点入木托盘，凑满 3 个相同自动消除\n◆ 每日首通必得 50 金币 + 秘制配方，手账可补挑往日',
      {
        fontFamily: FONT,
        fontSize: 18,
        fill: 0x5c3416,
        fontWeight: '800',
        lineHeight: 34,
      },
    );
    tipText.anchor.set(0.5);
    tipText.resolution = 2;
    tipText.position.set(0, tipBoxY);
    modal.addChild(tipText);

    const startBtn = createStorybookButton(fromHelpButton ? '继续挑战' : '开始挑战', 252, 68, 'green', 26);
    startBtn.position.set(0, panelH / 2 - 66);
    startBtn.on('pointertap', (e: PIXI.FederatedPointerEvent) => {
      e.stopPropagation();
      closeModal();
    });
    modal.addChild(startBtn);
  }

  private createRuleTargetFruitRow(maxWidth: number): PIXI.Container {
    const root = new PIXI.Container();
    const n = this.level.targets.length;
    const gap = 18;
    const cardW = Math.min(200, Math.max(138, Math.floor((maxWidth - (n - 1) * gap) / n)));
    const cardH = 148;
    const totalW = n * cardW + (n - 1) * gap;
    const startX = -totalW / 2;

    this.level.targets.forEach((target, index) => {
      const fruit = FRUIT_MAP[target.fruitId];
      const card = new PIXI.Container();
      card.position.set(startX + index * (cardW + gap) + cardW / 2, 0);

      const bg = createStorybookNineSlice(
        'cardHighlight',
        cardW,
        cardH,
        { left: 28, top: 28, right: 28, bottom: 28 },
        { fill: 0xfff2c7, stroke: 0xc75d16, radius: 18 },
      );
      card.addChild(bg);

      const dish = new PIXI.Graphics();
      dish.beginFill(0xfffef5, 0.92);
      dish.lineStyle(2, 0xe8a43e, 0.72);
      dish.drawCircle(0, -18, 34);
      dish.endFill();
      card.addChild(dish);

      const icon = this.createFruitIcon(target.fruitId, 60);
      icon.position.set(0, -18);
      card.addChild(icon);

      const label = new PIXI.Text(`${fruit.label} ×${target.requiredCount}`, {
        fontFamily: FONT,
        fontSize: 20,
        fill: 0x5c2d10,
        fontWeight: '900',
      });
      label.anchor.set(0.5);
      label.resolution = 2;
      label.position.set(0, 38);
      card.addChild(label);

      const collected = this.collectedByFruit[target.fruitId] ?? 0;
      const sub = new PIXI.Text(collected > 0 ? `已收集 ${collected}/${target.requiredCount}` : '今日必备主料', {
        fontFamily: FONT,
        fontSize: 15,
        fill: collected >= target.requiredCount ? 0x3b8c3b : 0xb35518,
        fontWeight: '800',
      });
      sub.anchor.set(0.5);
      sub.resolution = 2;
      sub.position.set(0, 58);
      card.addChild(sub);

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

    const dim = new PIXI.Graphics();
    dim.beginFill(0x24140a, 0.58);
    dim.drawRect(0, 0, W, H);
    dim.endFill();
    dim.eventMode = 'static';
    dim.cursor = 'pointer';
    dim.on('pointertap', closePanel);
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

    // 3D 暖橙金币购买胶囊按钮（左侧留足金币图标与数字呼吸间距）
    const coinAction = createStorybookButton(`    ${DAILY_LIMITED_TOOL_COIN_COST} 金币使用`, 256, 62, 'orange', 23);
    const coinMini = createCoinIcon(20);
    coinMini.position.set(-84, -1);
    coinAction.addChild(coinMini);
    coinAction.position.set(0, panelHalfH - 166);
    coinAction.on('pointertap', (e: PIXI.FederatedPointerEvent) => {
      e.stopPropagation();
      AudioManager.playButtonSound();
      const used = this.useToolWithCoins(kind);
      if (used) {
        if (overlay.parent) {
          this.overlayLayer.removeChild(overlay);
        }
        if (!overlay.destroyed) {
          overlay.destroy({ children: true });
        }
      }
    });
    panel.addChild(coinAction);

    // 3D 翠绿看广告获得胶囊按钮
    const adAction = createStorybookButton('▶ 看广告免费用', 256, 62, 'green', 23);
    adAction.position.set(0, panelHalfH - 92);
    adAction.on('pointertap', (e: PIXI.FederatedPointerEvent) => {
      e.stopPropagation();
      AudioManager.playButtonSound();
      if (overlay.parent) {
        this.overlayLayer.removeChild(overlay);
      }
      if (!overlay.destroyed) {
        overlay.destroy({ children: true });
      }
      void this.useToolWithRewardedAd(kind);
    });
    panel.addChild(adAction);

    // 剩余次数暖奶白胶囊签
    const limit = this.level.toolCounts[kind];
    const remain = this.toolCounts[kind];
    const usagePill = new PIXI.Graphics();
    usagePill.beginFill(0xfff7e4, 0.96);
    usagePill.lineStyle(3, 0x5c3318, 1);
    usagePill.drawRoundedRect(-156, panelHalfH + 14, 312, 42, 21);
    usagePill.endFill();
    const usageText = new PIXI.Text(`本局剩余可用：${remain} / ${limit} 次`, {
      fontFamily: FONT,
      fontSize: 20,
      fill: remain <= 0 ? 0xd94b33 : 0x5c3214,
      fontWeight: '900',
    });
    usageText.anchor.set(0.5);
    usageText.resolution = 2;
    usageText.position.set(0, panelHalfH + 35);
    panel.addChild(usagePill, usageText);

    this.overlayLayer.addChild(overlay);
  }

  private showResultOverlay(success: boolean): void {
    const W = Game.logicWidth;
    const H = Game.logicHeight;
    destroyContainerChildren(this.overlayLayer);

    const dim = new PIXI.Graphics();
    dim.beginFill(0x24140a, 0.64);
    dim.drawRect(0, 0, W, H);
    dim.endFill();
    dim.eventMode = 'static';
    this.overlayLayer.addChild(dim);

    if (success) {
      if (this.lastClearRewardWasFirstToday) {
        this.showDailyClearRewardOverlay(W, H);
      } else {
        this.showDailyRepeatClearOverlay(W, H);
      }
      return;
    }

    // 挑战失败 / 复活弹窗（暖橡木手绘风）
    const panelW = Math.min(600, W - 60);
    const panelH = 446;
    const modal = new PIXI.Container();
    modal.position.set(Math.round(W / 2), Math.round(H / 2));
    this.overlayLayer.addChild(modal);

    const frame = createStorybookNineSlice(
      'panelWoodFrame',
      panelW,
      panelH,
      { left: 64, top: 64, right: 64, bottom: 64 },
      { fill: 0xfff8ea, stroke: 0x522d18, radius: 34, strokeWidth: 6 },
    );
    modal.addChild(frame);

    const plaque = createStorybookNineSlice(
      'titlePlaque',
      330,
      82,
      { left: 64, top: 24, right: 64, bottom: 24 },
      { fill: 0xfff5db, stroke: 0x522d18, radius: 24, strokeWidth: 6 },
    );
    plaque.position.set(0, -panelH / 2 + 8);
    modal.addChild(plaque);

    const title = new PIXI.Text('暂存碟满啦', {
      fontFamily: FONT,
      fontSize: 32,
      fill: 0xffe45c,
      fontWeight: '900',
      stroke: 0x592c14,
      strokeThickness: 6.5,
      lineJoin: 'round',
    });
    title.anchor.set(0.5);
    title.resolution = 2;
    title.position.set(0, -panelH / 2 + 7);
    modal.addChild(title);

    // 进度卡片
    const infoW = panelW - 84;
    const infoH = 152;
    const infoY = -44;
    const infoCard = createStorybookNineSlice(
      'cardParchment',
      infoW,
      infoH,
      { left: 28, top: 24, right: 28, bottom: 24 },
      { fill: 0xfffcf4, stroke: 0x7a4a24, radius: 18 },
    );
    infoCard.position.set(0, infoY);
    modal.addChild(infoCard);

    const remainingTargets = Math.max(0, this.targetCount() - this.collected);
    const total = Math.max(1, this.targetCount());
    const progressText = new PIXI.Text(`还差 ${remainingTargets} 个目标水果就能解锁「${this.level.drinkName}」！`, {
      fontFamily: FONT,
      fontSize: 21,
      fill: 0x5c2e12,
      fontWeight: '900',
      align: 'center',
      wordWrap: true,
      wordWrapWidth: infoW - 36,
    });
    progressText.anchor.set(0.5);
    progressText.resolution = 2;
    progressText.position.set(0, infoY - 30);
    modal.addChild(progressText);

    // 内嵌手绘进度条
    const barW = infoW - 96;
    const barH = 20;
    const barY = infoY + 18;
    const ratio = Math.min(1, this.collected / total);
    const barG = new PIXI.Graphics();
    barG.beginFill(0xe8d7b8, 1);
    barG.lineStyle(2.5, 0x6b4322, 0.9);
    barG.drawRoundedRect(-barW / 2, barY - barH / 2, barW, barH, barH / 2);
    barG.endFill();
    if (ratio > 0) {
      barG.lineStyle(0);
      barG.beginFill(0x63c73e, 1);
      barG.drawRoundedRect(-barW / 2 + 2, barY - barH / 2 + 2, Math.max(barH, (barW - 4) * ratio), barH - 4, (barH - 4) / 2);
      barG.endFill();
    }
    modal.addChild(barG);

    const reviveHint = new PIXI.Text('复活立刻将暂存水果全部上移并重新洗牌', {
      fontFamily: FONT,
      fontSize: 18,
      fill: 0xb85212,
      fontWeight: '800',
    });
    reviveHint.anchor.set(0.5);
    reviveHint.resolution = 2;
    reviveHint.position.set(0, infoY + 52);
    modal.addChild(reviveHint);

    // 主按钮：看广告复活
    const reviveBtn = createStorybookButton('▶ 看广告复活继续', 320, 66, 'orange', 24);
    reviveBtn.position.set(0, 82);
    reviveBtn.on('pointertap', () => {
      AudioManager.playButtonSound();
      void this.reviveFromFailByAd();
    });
    modal.addChild(reviveBtn);

    // 次按钮行：再来一局 + 返回首页
    const retryBtn = createStorybookButton('再来一局', 196, 56, 'green', 21);
    retryBtn.position.set(-108, 158);
    retryBtn.on('pointertap', () => {
      AudioManager.playButtonSound();
      this.startRound();
    });
    modal.addChild(retryBtn);

    const homeBtn = this.createCreamPillButton('返回首页', 196, 56);
    homeBtn.position.set(108, 158);
    homeBtn.on('pointertap', () => {
      AudioManager.playButtonSound();
      SceneManager.switchTo('home');
    });
    modal.addChild(homeBtn);
  }

  private showDailyClearRewardOverlay(W: number, H: number): void {
    const cx = Math.round(W / 2);
    const bannerY = Math.round(H * 0.21);
    const bannerTex = TextureCache.get(DAILY_CLEAR_BANNER_TEXTURE_KEY);
    if (bannerTex) {
      const banner = new PIXI.Sprite(bannerTex);
      banner.anchor.set(0.5);
      banner.scale.set(Math.min((W * 0.9) / bannerTex.width, 186 / bannerTex.height));
      banner.position.set(cx, bannerY);
      this.overlayLayer.addChild(banner);
    }

    const panelW = Math.min(610, W - 56);
    const panelH = 540;
    const modal = new PIXI.Container();
    modal.position.set(cx, Math.round(H * 0.56));
    this.overlayLayer.addChild(modal);

    const frame = createStorybookNineSlice(
      'panelWoodFrame',
      panelW,
      panelH,
      { left: 64, top: 64, right: 64, bottom: 64 },
      { fill: 0xfff8ea, stroke: 0x522d18, radius: 34, strokeWidth: 6 },
    );
    modal.addChild(frame);

    const sub = new PIXI.Text(`今日特调「${this.level.drinkName}」制作完成！`, {
      fontFamily: FONT,
      fontSize: 24,
      fill: 0x5c2e12,
      fontWeight: '900',
    });
    sub.anchor.set(0.5);
    sub.resolution = 2;
    sub.position.set(0, -panelH / 2 + 54);
    modal.addChild(sub);

    // 双奖励手账卡片：金币 + 秘制配方卡
    const coinCard = this.createStorybookRewardCard(
      '通关金币',
      `+${DAILY_LIMITED_CLEAR_REWARD_COINS}`,
      createCoinIcon(52),
      null,
    );
    coinCard.position.set(-124, -46);
    modal.addChild(coinCard);

    const recipeIcon = new PIXI.Container();
    const tex = TextureCache.get(this.level.recipeCard.textureKey);
    if (tex) {
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5);
      sp.scale.set(112 / Math.max(tex.width, tex.height));
      recipeIcon.addChild(sp);
    } else {
      recipeIcon.addChild(this.createFruitIcon(this.level.targets[0]?.fruitId ?? 'pineapple', 72));
    }
    const recipeCard = this.createStorybookRewardCard(
      this.level.drinkName,
      '点击查看配方',
      recipeIcon,
      () => this.showRecipeCardPreview(),
    );
    recipeCard.position.set(124, -46);
    modal.addChild(recipeCard);

    // 分享秘制配方主 CTA
    const shareBtn = createStorybookButton('分享秘制配方给好友', 340, 64, 'orange', 23);
    shareBtn.position.set(0, 126);
    shareBtn.on('pointertap', () => {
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
    });
    modal.addChild(shareBtn);

    // 底部操作：再来一局 / 返回首页
    const replayBtn = createStorybookButton('再来一局', 196, 56, 'green', 21);
    replayBtn.position.set(-108, 204);
    replayBtn.on('pointertap', () => {
      AudioManager.playButtonSound();
      this.startRound();
    });
    modal.addChild(replayBtn);

    const homeBtn = this.createCreamPillButton('返回首页', 196, 56);
    homeBtn.position.set(108, 204);
    homeBtn.on('pointertap', () => {
      AudioManager.playButtonSound();
      SceneManager.switchTo('home');
    });
    modal.addChild(homeBtn);
  }

  private showDailyRepeatClearOverlay(W: number, H: number): void {
    const cx = Math.round(W / 2);
    const bannerY = Math.round(H * 0.24);
    const bannerTex = TextureCache.get(DAILY_CLEAR_BANNER_TEXTURE_KEY);
    if (bannerTex) {
      const banner = new PIXI.Sprite(bannerTex);
      banner.anchor.set(0.5);
      banner.scale.set(Math.min((W * 0.86) / bannerTex.width, 174 / bannerTex.height));
      banner.position.set(cx, bannerY);
      this.overlayLayer.addChild(banner);
    }

    const panelW = Math.min(560, W - 70);
    const panelH = 440;
    const modal = new PIXI.Container();
    modal.position.set(cx, Math.round(H * 0.56));
    this.overlayLayer.addChild(modal);

    const frame = createStorybookNineSlice(
      'panelWoodFrame',
      panelW,
      panelH,
      { left: 64, top: 64, right: 64, bottom: 64 },
      { fill: 0xfff8ea, stroke: 0x522d18, radius: 34, strokeWidth: 6 },
    );
    modal.addChild(frame);

    const coinCard = this.createStorybookRewardCard(
      '复刷奖励金币',
      `+${this.lastClearRewardCoins}`,
      createCoinIcon(52),
      null,
    );
    coinCard.position.set(0, -64);
    modal.addChild(coinCard);

    const msg = new PIXI.Text('今日秘制配方已收入图鉴，明日再来解锁新饮品！', {
      fontFamily: FONT,
      fontSize: 20,
      fill: 0x6b3a18,
      fontWeight: '800',
      align: 'center',
      wordWrap: true,
      wordWrapWidth: panelW - 84,
    });
    msg.anchor.set(0.5);
    msg.resolution = 2;
    msg.position.set(0, 72);
    modal.addChild(msg);

    const replayBtn = createStorybookButton('再来一局', 196, 58, 'green', 21);
    replayBtn.position.set(-108, 152);
    replayBtn.on('pointertap', () => {
      AudioManager.playButtonSound();
      this.startRound();
    });
    modal.addChild(replayBtn);

    const homeBtn = createStorybookButton('返回首页', 196, 58, 'orange', 21);
    homeBtn.position.set(108, 152);
    homeBtn.on('pointertap', () => {
      AudioManager.playButtonSound();
      SceneManager.switchTo('home');
    });
    modal.addChild(homeBtn);
  }

  private createStorybookRewardCard(
    title: string,
    subtitle: string,
    icon: PIXI.Container,
    onTap: (() => void) | null,
  ): PIXI.Container {
    const root = new PIXI.Container();
    const w = 224;
    const h = 226;

    const bg = createStorybookNineSlice(
      'cardHighlight',
      w,
      h,
      { left: 28, top: 28, right: 28, bottom: 28 },
      { fill: 0xfff3c8, stroke: 0xc75d16, radius: 22 },
    );
    root.addChild(bg);

    const aura = createSoftWarmAuraSprite(146, 0xffe478, 0.65);
    aura.position.set(0, -24);
    root.addChild(aura);

    icon.position.set(0, -24);
    root.addChild(icon);

    const t = new PIXI.Text(title, {
      fontFamily: FONT,
      fontSize: 22,
      fill: 0x5c2e12,
      fontWeight: '900',
    });
    t.anchor.set(0.5);
    t.resolution = 2;
    t.position.set(0, 56);
    root.addChild(t);

    const s = new PIXI.Text(subtitle, {
      fontFamily: FONT,
      fontSize: 19,
      fill: 0xd45a10,
      fontWeight: '900',
    });
    s.anchor.set(0.5);
    s.resolution = 2;
    s.position.set(0, 84);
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

    const dim = new PIXI.Graphics();
    dim.beginFill(0x160d07, 0.78);
    dim.drawRect(0, 0, W, H);
    dim.endFill();
    preview.addChild(dim);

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

    const dim = new PIXI.Graphics();
    dim.beginFill(0x1e120a, 0.58);
    dim.drawRect(0, 0, W, H);
    dim.endFill();
    dim.eventMode = 'static';
    dim.on('pointertap', () => destroyContainerChildren(this.overlayLayer));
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
    }
    if (success) {
      if (!this.clearRewardGranted) {
        this.clearRewardGranted = true;
        const firstToday = recordDailyThemeClear(this.level);
        const rewardCoins = firstToday ? DAILY_LIMITED_CLEAR_REWARD_COINS : DAILY_LIMITED_REPEAT_CLEAR_REWARD_COINS;
        this.lastClearRewardWasFirstToday = firstToday;
        this.lastClearRewardCoins = rewardCoins;
        addCoins(rewardCoins);
        this.coinBar.refresh();
        this.coinBar.bump();
        this.refreshCalendarButton();
      }
      AudioManager.playBadgeUnlockSound();
    } else {
      AudioManager.playBufferPanicSound();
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

  /** 与橙/绿 3D 胶囊按钮外形完全对称的暖奶白手绘次级胶囊钮 */
  private createCreamPillButton(label: string, w: number, h: number): PIXI.Container {
    const btn = new PIXI.Container();
    btn.eventMode = 'static';
    btn.cursor = 'pointer';
    btn.hitArea = new PIXI.Rectangle(-w / 2, -h / 2, w, h);

    const g = new PIXI.Graphics();
    g.beginFill(0x4a2410, 0.2);
    g.drawRoundedRect(-w / 2 + 1, -h / 2 + 4, w, h, h / 2);
    g.endFill();
    g.beginFill(0xd9be93, 1);
    g.lineStyle(4, 0x522d18, 1);
    g.drawRoundedRect(-w / 2, -h / 2 + 2, w, h - 2, h / 2);
    g.endFill();
    g.beginFill(0xfff5de, 1);
    g.lineStyle(4, 0x522d18, 1);
    g.drawRoundedRect(-w / 2, -h / 2, w, h - 5, h / 2);
    g.endFill();
    g.lineStyle(0);
    g.beginFill(0xffffff, 0.65);
    g.drawRoundedRect(-w / 2 + 18, -h / 2 + 5, w - 36, 9, 5);
    g.endFill();
    btn.addChild(g);

    const txt = new PIXI.Text(label, {
      fontFamily: FONT,
      fontSize: 21,
      fill: 0x5c2e12,
      fontWeight: '900',
    });
    txt.anchor.set(0.5);
    txt.resolution = 2;
    txt.position.set(0, -2);
    btn.addChild(txt);

    attachStorybookPressScale(btn, 1);
    return btn;
  }

  private toast(title: string): void {
    const api = typeof wx !== 'undefined' ? wx : null;
    api?.showToast?.({ title, icon: 'none', duration: 1200 });
  }
}
