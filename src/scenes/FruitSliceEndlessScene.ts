import * as PIXI from 'pixi.js';
import {
  FRUIT_SLICE_BASE_SCORE,
  FRUIT_SLICE_COMBO_BONUS_MAX,
  FRUIT_SLICE_COMBO_BONUS_STEP,
  FRUIT_SLICE_COMBO_WINDOW_MS,
  FRUIT_SLICE_MILESTONES,
  FRUIT_SLICE_PHYSICS,
  FRUIT_SLICE_STAGES,
  FRUIT_SLICE_UNLOCKED_BONUS,
  getFruitSliceActiveFruitIds,
  getFruitSliceStageBonus,
  getFruitSliceStageIndex,
} from '@/config/fruitSliceEndless';
import { FRUIT_SLICE_COIN_TIERS, fruitSliceCoinsForScore, nextFruitSliceCoinTier } from '@/config/economy';
import { getUnlockedFruitIds } from '@/config/fruitCatalog';
import { FRUIT_CONFIGS, FRUIT_MAP, type FruitId } from '@/config/fruits';
import { FRUIT_SLICE_IDS, FRUIT_SLICE_WHOLE_PATH } from '@/config/fruitSliceWhole';
import { analytics } from '@/analytics';
import { BOWL_IMAGES_ROOT } from '@/config/bowlAssets';
import { AudioManager } from '@/core/AudioManager';
import { Game } from '@/core/Game';
import { Haptics } from '@/core/Haptics';
import {
  playElasticSquashPop,
  playHappyWobble,
  playSettleSinkBounce,
  spawnArtCalloutBanner,
  spawnConfettiCelebration,
  spawnCrispSparkleBurst,
  spawnFlyingCoinsToTarget,
  spawnIceShatterFx,
  spawnWoodCrateSmashFx,
} from '@/utils/JuicyVfxKit';
import type { Scene } from '@/core/SceneManager';
import { SceneManager } from '@/core/SceneManager';
import { BowlTutorialOverlay } from '@/gameobjects/BowlTutorialOverlay';
import { recordDailySideModePlay } from '@/game/DailyActivityState';
import { recordCrossModeClearForWorldTicket } from '@/game/WorldFoodTourState';
import {
  getRemainingFruitSliceDailyCoins,
  grantFruitSliceInRoundGoldCoins,
  settleFruitSliceCoinReward,
  type FruitSliceCoinRewardResult,
} from '@/game/FruitSliceCoinRewards';
import { getFruitBladePalette } from '@/config/cosmetics';
import { getEquippedFruitBladeId, getEquippedFruitBladeStar } from '@/game/CosmeticCollectionState';
import {
  computeFruitSliceLayout,
  getSkyFruitMaxYAtX,
  type FruitSliceLayout,
} from '@/game/FruitSliceLayout';
import {
  FRUIT_SLICE_FEVER_CHARGE_MAX,
  FRUIT_SLICE_GOLD_COIN_CAP_PER_ROUND,
  FRUIT_SLICE_GOLD_COINS_PER_SLICE,
  FRUIT_SLICE_SPECIAL_META,
  pickBalancedRefillIds,
  rollSpecialFruitKind,
  stepCircleFruitPhysics,
  type FruitSliceSpecialKind,
} from '@/game/FruitSliceMechanics';
import { getFruitSliceBestScore, recordFruitSliceRun } from '@/game/FruitSliceProgress';
import { consumeFruitSliceTool, getFruitSliceToolCount } from '@/game/FruitSliceToolInventory';
import { submitFruitBestRankIfNeeded } from '@/game/RankUpload';
import { addCoins, getCoinBalance } from '@/game/Wallet';
import {
  COIN_ICON_TEXTURE_KEY,
  COIN_ICON_TEXTURE_PATH,
  createCoinIcon,
  createDarkHudPill,
} from '@/gameobjects/CoinBar';
import {
  buildReviveModal,
  buildSettlementModal,
  buildStartChoiceModal,
  createActionBtn,
  createParchmentCard,
  createStorybookModalShell,
  createStorybookVideoIcon,
} from '@/gameobjects/FruitSliceModals';
import {
  disposeVfxFrames,
  sliceVfxSheetFrames,
  spawnFeverSweepWave,
  spawnHalfSplitFruit,
  spawnPainterlySliceVfx,
  type FruitSliceVfxFrames,
} from '@/gameobjects/FruitSliceVfx';
import { openLeaderboard } from '@/scenes/LeaderboardScene';
import { RANK_BOARD_FRUIT } from '@/services/RankService';
import {
  loadBowlCoreSubpackage,
  loadBowlSubpackage,
  loadCatalogAssetsSubpackage,
  loadDailyLimitedSubpackage,
  loadFruitSliceSubpackage,
  loadGachaAssetsSubpackage,
} from '@/utils/loadBowlSubpackage';
import {
  attachStorybookPressScale,
  createSoftWarmAuraSprite,
  createStorybookNineSlice,
  preloadStorybookUiKit,
  STORYBOOK_FONT_FAMILY,
} from '@/utils/storybookUiKit';
import { preloadStorybookModalBoardsV2 } from '@/utils/storybookModalBoards';
import { TextureCache } from '@/utils/TextureCache';
import { createFullBleedDim, getStorybookModalV2Tex } from '@/utils/storybookModalBoards';
import {
  consumeDailyClearDoubleUse,
  getDailyClearDoubleStatus,
  recordDailyAdMilestoneView,
} from '@/game/DailyAdMilestoneState';
import { tryShowGentleInterstitial } from '@/utils/interstitialAd';
import {
  FRUIT_SLICE_REWARDED_AD_UNIT_ID,
  showRewardedAd,
  trackAdEntryShow,
  warmupRewardedAd,
} from '@/utils/rewardedAd';
import { isFruitSliceTutorialDone, markFruitSliceTutorialDone } from '@/utils/tutorialState';
import { shareGame } from '@/utils/wechatShare';
import { sampleEdgeAt, sampleTextureTopEdge, type TextureTopEdge } from '@/utils/textureTopEdge';

type FruitPhysicsState = 'fixed' | 'falling' | 'settled' | 'enteringPipe' | 'pipe';
type FruitSliceToolKind = 'eliminate' | 'shuffle';
type FruitSliceStartChoiceSource = 'entry' | 'retry' | 'checkpoint';
type FruitSliceFailReason = 'pipe_overflow' | 'grid_overflow' | 'pipe_capacity' | 'abandon_revive';
type FruitSliceTutorialStep = 'idle' | 'first' | 'second' | 'waitingMatch' | 'score' | 'done';

type GoalCelebrationJob =
  | { kind: 'milestone'; points: number }
  | { kind: 'newFruits'; stageLabel: string; fruitIds: FruitId[] };

type FruitSliceNode = PIXI.Container & {
  fruitId: FruitId;
  radius: number;
  vx: number;
  vy: number;
  state: FruitPhysicsState;
  stableFrames: number;
  specialKind?: FruitSliceSpecialKind;
  specialAura?: PIXI.Container;
  fruitSprite?: PIXI.Sprite;
  __pipeSlot?: { x: number; y: number; rotation: number };
  __slideTo?: number;
};

interface PipeEntry {
  node: FruitSliceNode;
  fruitId: FruitId;
  specialKind?: FruitSliceSpecialKind;
}

interface CliffGeometry {
  leftOuterX: number;
  leftInnerX: number;
  rightInnerX: number;
  rightOuterX: number;
  baseY: number;
  leftW: number;
  rightW: number;
  cliffH: number;
  surfaceOuterY: number;
  surfaceInnerY: number;
}

const FRUIT_SLICE_ID_SET = new Set<FruitId>(FRUIT_SLICE_IDS);
const WALL_PADDING = 6;
const BOARD_ROLL_ACCEL = 3600;
const BOARD_ROLL_MAX_SPEED = 1720;
const WARNING_OVERFLOW_GRACE_SECONDS = 0.8;
const WARNING_OVERFLOW_TOLERANCE = 4;
const GRID_OVERFLOW_TOLERANCE = 32;
const WARNING_SFX_MAX_COUNT = 3;
const WARNING_SFX_INTERVAL_SECONDS = 0.85;
const REFILL_MIN_ACTIVE_FRUITS = 22;
const GOAL_MILESTONE_AUTO_SECONDS = 1.8;
const GOAL_NEW_FRUIT_AUTO_SECONDS = 2.3;
const FRUIT_SLICE_TOOL_ROUND_LIMIT = 2;

const FRUIT_SLICE_VISUAL_SCALE: Partial<Record<FruitId, number>> = {
  pineapple: 1.07,
  starfruit: 1.1,
};

/** 优先复用每日限定刚重绘的高饱和手绘整果（25/35 零额外体积），其余回退图鉴整果 */
const DAILY_VIBRANT_WHOLE_ROOT = 'subpackages/daily_limited/assets/images/daily_limited/fruits';
const DAILY_VIBRANT_WHOLE_IDS: ReadonlySet<FruitId> = new Set<FruitId>([
  'apple', 'avocado', 'banana', 'bayberry', 'blueberry', 'cantaloupe',
  'cucumber', 'dragonfruit', 'grape', 'grapefruit', 'guava', 'kiwi',
  'lemon', 'lychee', 'mango', 'orange', 'papaya', 'passionfruit',
  'peach', 'pear', 'pineapple', 'pomegranate', 'strawberry', 'watermelon',
  'young_coconut',
]);

function fruitSliceV2TextureKey(id: FruitId): string {
  return `fruit_slice_v2_whole_${id}`;
}

function fruitSliceV2WholePath(id: FruitId): string {
  if (DAILY_VIBRANT_WHOLE_IDS.has(id)) {
    return `${DAILY_VIBRANT_WHOLE_ROOT}/${id}.png`;
  }
  return FRUIT_SLICE_WHOLE_PATH[id as keyof typeof FRUIT_SLICE_WHOLE_PATH] ?? FRUIT_MAP[id].asset;
}

const FRUIT_SLICE_UI_DIR = 'subpackages/fruit_slice/assets/images/fruit_slice';
const FRUIT_SLICE_V4_ASSETS = {
  bg: `${FRUIT_SLICE_UI_DIR}/fruit_slice_kitchen_bg_v4.jpg`,
  cliffLeft: `${FRUIT_SLICE_UI_DIR}/fruit_slice_counter_left_v4.png`,
  cliffRight: `${FRUIT_SLICE_UI_DIR}/fruit_slice_counter_right_v4.png`,
  basket: `${FRUIT_SLICE_UI_DIR}/fruit_slice_bowl_v4.png`,
  basketFront: `${FRUIT_SLICE_UI_DIR}/fruit_slice_bowl_front_v4.png`,
  plank: `${FRUIT_SLICE_UI_DIR}/fruit_slice_stopper_v4.png`,
  greenBtns: `${FRUIT_SLICE_UI_DIR}/fruit_slice_kitchen_btns_v4.png`,
  vfxSheet: `${FRUIT_SLICE_UI_DIR}/fruit_slice_vfx_sheet_v1.png`,
  backButton: 'assets/images/gameplay_back_button.png',
  tutorialHand: `${BOWL_IMAGES_ROOT}/tutorial_hand.png`,
} as const;

/**
 * 果切无尽 v3（深度对标《消个水果》）：
 * - 全屏零边框通透晴空 + 满屏饱满有机鲜果云 + 青草藤蔓石砖悬崖峡谷 + 横卡解锁木板 + 编织野餐果篮
 * - 左草坡零框浮雕分数/最高，右草坡下个新果暗剪影实时充能 0%→100%，左右石墙底端大号亮绿胶囊钮（切消/打乱）
 * - 真 2D 4 子步圆球物理碰撞滚落与凹槽卡位 + 移走阻挡自动滑落 + 5 连切自动必杀横斩（篮沿 5 微星）+ 极简三特果光效
 */
export class FruitSliceEndlessScene implements Scene {
  readonly name = 'fruitSlice';
  readonly container = new PIXI.Container();

  private loaded = false;
  private loadingPromise: Promise<void> | null = null;
  private layout: FruitSliceLayout = computeFruitSliceLayout(
    Game.logicWidth,
    Game.logicHeight,
    Game.safeTop,
  );

  // 分层容器（worldRoot 承接轻微屏震，HUD 与弹窗保持稳固）
  private readonly bgLayer = new PIXI.Container();
  private readonly worldRoot = new PIXI.Container();
  private readonly fruitLayer = new PIXI.Container();
  private readonly bowlBackLayer = new PIXI.Container();
  private readonly stopperLayer = new PIXI.Container();
  private readonly pipeStackLayer = new PIXI.Container();
  private readonly cliffLayer = new PIXI.Container();
  private readonly bowlFrontLayer = new PIXI.Container();
  private readonly cliffHudLayer = new PIXI.Container();
  private readonly effectLayer = new PIXI.Container();
  private readonly hudLayer = new PIXI.Container();
  private readonly textEffectLayer = new PIXI.Container();
  private readonly overlayLayer = new PIXI.Container();

  // 核心实景精灵（陶瓷碗采用后壁+前唇双层夹心，解锁后水果稳坐碗内绝不穿帮！）
  private readonly bgSprite = new PIXI.Sprite();
  private readonly cliffLeftSprite = new PIXI.Sprite();
  private readonly cliffRightSprite = new PIXI.Sprite();
  private readonly plankRoot = new PIXI.Container();
  private readonly plankSprite = new PIXI.Sprite();
  private readonly plankLabelGroup = new PIXI.Container();
  private readonly basketAuraSprite = createSoftWarmAuraSprite(210, 0xffd54a, 0);
  private readonly basketSprite = new PIXI.Sprite();
  private readonly basketFrontSprite = new PIXI.Sprite();
  private readonly feverStarsGraphics = new PIXI.Graphics();

  // 顶部极简左上悬浮操控（零大框，远离右上微信胶囊与「更多游戏」）
  private readonly backButtonSprite = new PIXI.Sprite();
  private readonly topCoinRoot = new PIXI.Container();
  private readonly topCoinText = new PIXI.Text('0', {
    fontFamily: STORYBOOK_FONT_FAMILY,
    fontSize: 23,
    fill: 0xffffff,
    fontWeight: '900',
    stroke: 0x120d09,
    strokeThickness: 2,
    lineJoin: 'round',
  });
  private readonly topStageText = new PIXI.Text('果切无尽 · 鲜果开局', {
    fontFamily: STORYBOOK_FONT_FAMILY,
    fontSize: 21,
    fill: 0xfffef6,
    fontWeight: '900',
    stroke: 0x264b6e,
    strokeThickness: 5,
    lineJoin: 'round',
  });
  /** 复活 5 秒狂热双倍分倒计时无框手绘描边字 */
  private readonly reviveFeverHudText = new PIXI.Text('', {
    fontFamily: STORYBOOK_FONT_FAMILY,
    fontSize: 24,
    fill: 0xffe44d,
    fontWeight: '900',
    stroke: 0x7a2408,
    strokeThickness: 6,
    lineJoin: 'round',
    dropShadow: true,
    dropShadowColor: 0x3b1204,
    dropShadowAlpha: 0.45,
    dropShadowDistance: 2.5,
    dropShadowBlur: 3,
  });

  // 左草坡零框融景浮雕分数（对标图二「剩余 174」）
  private readonly scoreTitleText = new PIXI.Text('分数', {
    fontFamily: STORYBOOK_FONT_FAMILY,
    fontSize: 24,
    fill: 0xffe45c,
    fontWeight: '900',
    stroke: 0x38200c,
    strokeThickness: 5.5,
    lineJoin: 'round',
  });
  private readonly scoreLabel = new PIXI.Text('0', {
    fontFamily: STORYBOOK_FONT_FAMILY,
    fontSize: 38,
    fill: 0xffffff,
    fontWeight: '900',
    stroke: 0x2d1b0a,
    strokeThickness: 6.5,
    lineJoin: 'round',
  });
  private readonly bestLabel = new PIXI.Text('最高 0', {
    fontFamily: STORYBOOK_FONT_FAMILY,
    fontSize: 18,
    fill: 0xfff4d0,
    fontWeight: '900',
    stroke: 0x38200c,
    strokeThickness: 4.2,
    lineJoin: 'round',
  });

  // 右草坡融景「下个解锁水果暗剪影 + 自下而上着色填充 + XX%」（对标图二右上瓜剪影 0%）
  private readonly rightProgressRoot = new PIXI.Container();
  private readonly silhouetteBackSprite = new PIXI.Sprite();
  private readonly silhouetteFillSprite = new PIXI.Sprite();
  private silhouetteFillSubTex: PIXI.Texture | null = null;
  private readonly rightPercentText = new PIXI.Text('0%', {
    fontFamily: STORYBOOK_FONT_FAMILY,
    fontSize: 26,
    fill: 0xffffff,
    fontWeight: '900',
    stroke: 0x2d1b0a,
    strokeThickness: 5.5,
    lineJoin: 'round',
  });
  private readonly rightUnlockNameText = new PIXI.Text('', {
    fontFamily: STORYBOOK_FONT_FAMILY,
    fontSize: 16,
    fill: 0xfff4c8,
    fontWeight: '900',
    stroke: 0x38200c,
    strokeThickness: 3.8,
    lineJoin: 'round',
  });

  // 底部左右大号亮绿立体胶囊道具钮（直接嵌入左右石墙底端，零多余托盘）
  private readonly toolElimRoot = new PIXI.Container();
  private readonly toolShuffleRoot = new PIXI.Container();
  private readonly toolElimSprite = new PIXI.Sprite();
  private readonly toolShuffleSprite = new PIXI.Sprite();
  private readonly fruitToolBadges: PIXI.Container[] = [];
  private readonly fruitToolBadgeTexts: PIXI.Text[] = [];
  private readonly fruitToolVideoIcons: PIXI.Container[] = [];
  private cachedToolSubTextures: { base: PIXI.BaseTexture; elim: PIXI.Texture; shuffle: PIXI.Texture } | null = null;
  private vfxFrames: FruitSliceVfxFrames | null = null;

  // 核心运行态数据
  private readonly fruits: FruitSliceNode[] = [];
  private readonly pipeStack: PipeEntry[] = [];
  private pendingPipeSlots = 0;
  private displayedScore = 0;
  private scoreLabelPulseT = 0;
  private scoreLabelPulseDur = 0;
  private score = 0;
  private bestScore = 0;
  private combo = 0;
  private lastComboAt = 0;
  private feverCharge = 0;
  private feverTriggerBusy = false;
  /** 复活后激活的 5 秒狂热双倍分剩余时长（秒） */
  private reviveFeverRemainingSec = 0;
  private goldCoinsEarnedThisRound = 0;
  private nextMilestoneIndex = 0;
  private currentStageIndex = 0;
  private gameOver = false;
  private reviveUsed = false;
  private reviveAdBusy = false;
  private resumeStartAdBusy = false;
  private pipeBlockRemoved = false;
  private pipeBlockAdBusy = false;
  private toolRewardedAdBusy = false;
  private fruitToolUsesThisRound: Record<FruitSliceToolKind, number> = { eliminate: 0, shuffle: 0 };
  private roundStartTs = 0;
  private roundStartSource: FruitSliceStartChoiceSource = 'entry';
  private roundInitialScore = 0;
  private maxComboThisRound = 0;
  private matchCountThisRound = 0;
  private maxMilestoneThisRound = 0;
  private lastCoinReward: FruitSliceCoinRewardResult | null = null;

  // 悬崖几何 & 警戒线
  private cliffGeometry: CliffGeometry | null = null;
  private cliffLeftEdge: TextureTopEdge | null = null;
  private cliffRightEdge: TextureTopEdge | null = null;
  private readonly warningLine = new PIXI.Graphics();
  private readonly gridWarningLine = new PIXI.Graphics();
  private warningPulseT = 0;
  private warningOverflowT = 0;
  private gridWarningPulseT = 0;
  private gridWarningOverflowT = 0;
  private gridWarningArmed = false;
  private warningSfxCount = 0;
  private warningSfxCooldown = 0;
  private warningSfxActive = false;

  // 手感 Juice
  private hitStopRemaining = 0;
  private shakeTime = 0;
  private shakeIntensity = 0;
  private ambientClock = 0;

  // 弹窗 & 引导 & Ticker 管理
  private toolHelpOverlay: PIXI.Container | null = null;
  private endOverlay: PIXI.Container | null = null;
  private goalCelebrationQueue: GoalCelebrationJob[] = [];
  private goalCelebrateBanner: PIXI.Container | null = null;
  private goalCelebrateAutoTimer: ReturnType<typeof setTimeout> | null = null;
  private goalCelebrateIntroTicker: (() => void) | null = null;
  private readonly fruitRadiusById = new Map<FruitId, number>();
  private readonly tutorialGuideOverlay = new BowlTutorialOverlay(Game.logicWidth, Game.logicHeight);
  private tutorialStep: FruitSliceTutorialStep = 'idle';
  private tutorialTargets: FruitSliceNode[] = [];
  private tutorialTarget: FruitSliceNode | null = null;
  private readonly tutorialTimers: ReturnType<typeof setTimeout>[] = [];
  private readonly transientTickers = new Set<(delta: number) => void>();
  private readonly transientTimers = new Set<ReturnType<typeof setTimeout>>();
  private scorePulseTicker: ((delta: number) => void) | null = null;
  private readonly updateScratch: FruitSliceNode[] = [];
  private readonly staticBodiesScratch: FruitSliceNode[] = [];

  constructor() {
    this.build();
  }

  async prepare(): Promise<void> {
    await this.preloadAssets();
  }

  onEnter(): void {
    AudioManager.useFruitSliceBackgroundMusic();
    warmupRewardedAd(FRUIT_SLICE_REWARDED_AD_UNIT_ID);
    this.refreshLayoutForViewport();
    void this.preloadAssets().then(() => {
      this.refreshFruitToolInventoryBadges();
      this.refreshTopCoinText();
      if (this.gameOver || (this.fruits.length === 0 && this.pipeStack.length === 0)) {
        this.showStartChoiceOrStartRound('entry');
      } else {
        this.startTutorialIfNeeded();
      }
    });
  }

  onExit(): void {
    AudioManager.useDefaultBackgroundMusic();
    this.hideEndOverlay();
    this.hideToolHelpPanel();
    this.dismissGoalCelebration(true);
    this.hideTutorialOverlay();
    this.stopAllTransientTickers();
    this.clearAllTransientTimers();
    this.worldRoot.position.set(0, 0);
    this.hitStopRemaining = 0;
    this.shakeTime = 0;
  }

  private disposeCachedSubTextures(): void {
    if (this.cachedToolSubTextures) {
      try { this.cachedToolSubTextures.elim.destroy(false); } catch (_err) {}
      try { this.cachedToolSubTextures.shuffle.destroy(false); } catch (_err) {}
      this.cachedToolSubTextures = null;
    }
    if (this.silhouetteFillSubTex) {
      try { this.silhouetteFillSubTex.destroy(false); } catch (_err) {}
      this.silhouetteFillSubTex = null;
    }
    disposeVfxFrames(this.vfxFrames);
    this.vfxFrames = null;
  }

  private addTransientTicker(tick: (delta: number) => void): void {
    this.transientTickers.add(tick);
    Game.ticker.add(tick);
  }

  private removeTransientTicker(tick: (delta: number) => void): void {
    Game.ticker.remove(tick);
    this.transientTickers.delete(tick);
  }

  private stopAllTransientTickers(): void {
    for (const tick of this.transientTickers) {
      Game.ticker.remove(tick);
    }
    this.transientTickers.clear();
    this.scorePulseTicker = null;
  }

  private trackTimer(timer: ReturnType<typeof setTimeout>): ReturnType<typeof setTimeout> {
    this.transientTimers.add(timer);
    return timer;
  }

  private finishTimer(timer: ReturnType<typeof setTimeout>): void {
    this.transientTimers.delete(timer);
  }

  private clearAllTransientTimers(): void {
    for (const timer of this.transientTimers) {
      clearTimeout(timer);
    }
    this.transientTimers.clear();
  }

  update(dt: number): void {
    if (!this.loaded || this.gameOver || this.toolHelpOverlay !== null) {
      return;
    }
    const clampedDt = Math.min(dt, 1 / 30);
    this.ambientClock += clampedDt;
    this.updateScreenShake(clampedDt);
    this.updateAmbientVisuals(clampedDt);

    if (this.hitStopRemaining > 0) {
      this.hitStopRemaining = Math.max(0, this.hitStopRemaining - clampedDt);
      return;
    }

    this.tutorialGuideOverlay.update(dt);

    if (this.reviveFeverRemainingSec > 0) {
      this.reviveFeverRemainingSec = Math.max(0, this.reviveFeverRemainingSec - clampedDt);
      if (this.reviveFeverRemainingSec > 0) {
        this.reviveFeverHudText.visible = true;
        this.reviveFeverHudText.text = `⚡ 狂热双倍分 ${this.reviveFeverRemainingSec.toFixed(1)}s`;
        const pulse = 1 + Math.sin(this.ambientClock * 12) * 0.055;
        this.reviveFeverHudText.scale.set(pulse);
      } else {
        this.reviveFeverHudText.visible = false;
      }
    } else if (this.reviveFeverHudText.visible) {
      this.reviveFeverHudText.visible = false;
    }

    if (this.combo > 0 && Date.now() - this.lastComboAt > FRUIT_SLICE_COMBO_WINDOW_MS + 400) {
      this.combo = 0;
    }

    let changed = false;
    const snapshot = this.updateScratch;
    snapshot.length = 0;
    for (let i = 0; i < this.fruits.length; i += 1) {
      snapshot.push(this.fruits[i]!);
    }
    for (let i = 0; i < snapshot.length; i += 1) {
      const node = snapshot[i]!;
      if (node.destroyed) continue;
      if (node.state === 'falling') {
        this.updateFallingFruit(node, clampedDt);
        changed = true;
      } else if ((node.state === 'fixed' || node.state === 'settled') && node.__slideTo !== undefined) {
        this.updateSlidingFruit(node, clampedDt);
        changed = true;
      }
    }
    snapshot.length = 0;
    if (changed) {
      this.refreshFruitDepth();
    }
    this.updateWarningLine(clampedDt);
  }

  private updateScreenShake(dt: number): void {
    if (this.shakeTime <= 0) {
      if (this.worldRoot.x !== 0 || this.worldRoot.y !== 0) {
        this.worldRoot.position.set(0, 0);
      }
      return;
    }
    this.shakeTime = Math.max(0, this.shakeTime - dt);
    const amp = this.shakeIntensity * (this.shakeTime / 0.16);
    this.worldRoot.position.set(
      (Math.random() - 0.5) * 2 * amp,
      (Math.random() - 0.5) * 2 * amp,
    );
  }

  private triggerScreenShake(intensity: number, duration = 0.14): void {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeTime = Math.max(this.shakeTime, duration);
  }

  private updateAmbientVisuals(dt: number): void {
    const t = this.ambientClock;
    for (let i = 0; i < this.fruits.length; i += 1) {
      const aura = this.fruits[i]!.specialAura;
      if (aura && !aura.destroyed) {
        aura.rotation += dt * 1.15;
        aura.scale.set(0.94 + Math.sin(t * 4.2 + i) * 0.08);
      }
    }
    for (let i = 0; i < this.pipeStack.length; i += 1) {
      const aura = this.pipeStack[i]!.node.specialAura;
      if (aura && !aura.destroyed) {
        aura.rotation += dt * 1.4;
      }
    }
    // 编织果篮金光随 5 连切必杀蓄力或复活 5 秒双倍狂热渐亮
    if (this.reviveFeverRemainingSec > 0) {
      const pulse = 0.8 + Math.sin(t * 14) * 0.2;
      this.basketAuraSprite.alpha = Math.min(0.95, 0.88 * pulse);
      this.basketAuraSprite.scale.set(1.16 + Math.sin(t * 10) * 0.08);
      return;
    }
    const ratio = this.feverCharge / FRUIT_SLICE_FEVER_CHARGE_MAX;
    if (ratio > 0) {
      const pulse = 0.78 + Math.sin(t * (4 + ratio * 6)) * 0.22;
      this.basketAuraSprite.alpha = Math.min(0.88, (0.18 + ratio * 0.65) * pulse);
      this.basketAuraSprite.scale.set(0.88 + ratio * 0.34);
    } else {
      this.basketAuraSprite.alpha = 0;
    }
  }

  private async preloadAssets(): Promise<void> {
    if (this.loaded) return;
    if (this.loadingPromise) {
      await this.loadingPromise;
      return;
    }
    this.loadingPromise = this.doPreloadAssets();
    await this.loadingPromise;
  }

  private async doPreloadAssets(): Promise<void> {
    try {
      await Promise.all([
        loadBowlSubpackage(),
        loadBowlCoreSubpackage(),
        loadCatalogAssetsSubpackage(),
        loadDailyLimitedSubpackage(),
        loadFruitSliceSubpackage(),
        loadGachaAssetsSubpackage(),
        preloadStorybookUiKit(),
        preloadStorybookModalBoardsV2(),
      ]);
      const sliceIds = FRUIT_CONFIGS.filter((fruit) => FRUIT_SLICE_ID_SET.has(fruit.id));
      await Promise.all([
        TextureCache.load('fruit_slice_v4_bg', FRUIT_SLICE_V4_ASSETS.bg),
        TextureCache.load('fruit_slice_v4_counter_left', FRUIT_SLICE_V4_ASSETS.cliffLeft),
        TextureCache.load('fruit_slice_v4_counter_right', FRUIT_SLICE_V4_ASSETS.cliffRight),
        TextureCache.load('fruit_slice_v4_bowl', FRUIT_SLICE_V4_ASSETS.basket),
        TextureCache.load('fruit_slice_v4_bowl_front', FRUIT_SLICE_V4_ASSETS.basketFront),
        TextureCache.load('fruit_slice_v4_stopper', FRUIT_SLICE_V4_ASSETS.plank),
        TextureCache.load('fruit_slice_v4_green_btns', FRUIT_SLICE_V4_ASSETS.greenBtns),
        TextureCache.load('fruit_slice_v2_vfx_sheet', FRUIT_SLICE_V4_ASSETS.vfxSheet),
        TextureCache.load('fruit_slice_ui_back_button', FRUIT_SLICE_V4_ASSETS.backButton),
        TextureCache.load('fruit_slice_ui_tutorial_hand', FRUIT_SLICE_V4_ASSETS.tutorialHand),
        TextureCache.load(COIN_ICON_TEXTURE_KEY, COIN_ICON_TEXTURE_PATH),
        ...FRUIT_SLICE_IDS.map((id) =>
          TextureCache.load(fruitSliceV2TextureKey(id), fruitSliceV2WholePath(id)),
        ),
        ...sliceIds.map((fruit) => TextureCache.load(fruit.id, fruit.asset)),
      ]);
    } catch (error) {
      console.warn('[FruitSliceEndlessScene] preload failed', error);
    } finally {
      this.loaded = true;
      this.applyUiTextures();
    }
  }

  private applyUiTextures(): void {
    const bg = TextureCache.get('fruit_slice_v4_bg');
    if (bg) {
      this.bgSprite.texture = bg;
      this.layoutBackground();
    }
    const cliffL = TextureCache.get('fruit_slice_v4_counter_left');
    if (cliffL) {
      this.cliffLeftSprite.texture = cliffL;
      this.cliffLeftEdge = sampleTextureTopEdge(cliffL);
    }
    const cliffR = TextureCache.get('fruit_slice_v4_counter_right');
    if (cliffR) {
      this.cliffRightSprite.texture = cliffR;
      this.cliffRightEdge = sampleTextureTopEdge(cliffR);
    }
    const basket = TextureCache.get('fruit_slice_v4_bowl');
    if (basket) {
      this.basketSprite.texture = basket;
    }
    const basketFront = TextureCache.get('fruit_slice_v4_bowl_front');
    if (basketFront) {
      this.basketFrontSprite.texture = basketFront;
    }
    const plank = TextureCache.get('fruit_slice_v4_stopper');
    if (plank) {
      this.plankSprite.texture = plank;
    }
    const btnsSheet = TextureCache.get('fruit_slice_v4_green_btns');
    if (btnsSheet && btnsSheet.width > 4) {
      if (!this.cachedToolSubTextures || this.cachedToolSubTextures.base !== btnsSheet.baseTexture) {
        if (this.cachedToolSubTextures) {
          try { this.cachedToolSubTextures.elim.destroy(false); } catch (_err) {}
          try { this.cachedToolSubTextures.shuffle.destroy(false); } catch (_err) {}
        }
        const tw = btnsSheet.width;
        const th = btnsSheet.height;
        const half = Math.floor(tw / 2);
        this.cachedToolSubTextures = {
          base: btnsSheet.baseTexture,
          elim: new PIXI.Texture(btnsSheet.baseTexture, new PIXI.Rectangle(0, 0, half, th)),
          shuffle: new PIXI.Texture(btnsSheet.baseTexture, new PIXI.Rectangle(half, 0, tw - half, th)),
        };
      }
      this.toolElimSprite.texture = this.cachedToolSubTextures.elim;
      this.toolShuffleSprite.texture = this.cachedToolSubTextures.shuffle;
    }
    const vfxSheet = TextureCache.get('fruit_slice_v2_vfx_sheet');
    if (vfxSheet && (!this.vfxFrames || this.vfxFrames.base !== vfxSheet.baseTexture)) {
      disposeVfxFrames(this.vfxFrames);
      this.vfxFrames = sliceVfxSheetFrames(vfxSheet);
    }
    const backBtn = TextureCache.get('fruit_slice_ui_back_button');
    if (backBtn) {
      this.backButtonSprite.texture = backBtn;
      this.layoutBackButton();
    }
    this.rebuildTopCoinIcon();
    this.tutorialGuideOverlay.setHandTexture(TextureCache.get('fruit_slice_ui_tutorial_hand'));
    this.refreshLayoutForViewport();
  }

  private build(): void {
    this.layout = computeFruitSliceLayout(Game.logicWidth, Game.logicHeight, Game.safeTop);

    this.container.addChild(
      this.bgLayer,
      this.worldRoot,
      this.hudLayer,
      this.textEffectLayer,
      this.overlayLayer,
    );

    this.bgLayer.addChild(this.bgSprite);

    this.fruitLayer.sortableChildren = true;
    this.pipeStackLayer.sortableChildren = true;
    // 严格双层陶瓷碗夹心层级：
    // 上屏水果 -> 陶瓷碗后壁与内腔 -> 1:1 正方形木箱解锁块 -> 槽内水果（坐落木箱上方或解锁后直接稳坐碗内！）
    // -> 左右橡木橱柜侧壁 -> 陶瓷碗前唇与 5 星充能（严密托住碗底水果前下缘，零穿帮！）-> 融景 HUD 与按钮 -> 刀光爆汁 VFX
    this.worldRoot.addChild(
      this.fruitLayer,
      this.bowlBackLayer,
      this.stopperLayer,
      this.pipeStackLayer,
      this.cliffLayer,
      this.bowlFrontLayer,
      this.cliffHudLayer,
      this.effectLayer,
      this.warningLine,
      this.gridWarningLine,
    );

    // 左右手绘厨房料理台与暖木橱柜
    this.cliffLeftSprite.anchor.set(0, 1);
    this.cliffRightSprite.anchor.set(1, 1);
    this.cliffLayer.addChild(this.cliffLeftSprite, this.cliffRightSprite);

    // 1:1 大正方形深核桃木解锁箱（稳坐碗口，解锁抽走后实打实释放 +3 格救命空间！）
    this.plankSprite.anchor.set(0.5);
    this.plankRoot.eventMode = 'static';
    this.plankRoot.cursor = 'pointer';
    this.plankRoot.addChild(this.plankSprite, this.plankLabelGroup);
    attachStorybookPressScale(this.plankRoot, 1);
    this.plankRoot.on('pointertap', () => {
      void this.tryRemovePipeBlockByAd();
    });
    this.stopperLayer.addChild(this.plankRoot);

    // 双层陶瓷大碗：后壁/内腔在水果后方，前唇/5星在水果前方
    this.basketAuraSprite.anchor.set(0.5);
    this.basketAuraSprite.blendMode = PIXI.BLEND_MODES.ADD;
    this.basketSprite.anchor.set(0.5);
    this.bowlBackLayer.addChild(this.basketAuraSprite, this.basketSprite);

    this.basketFrontSprite.anchor.set(0.5);
    this.bowlFrontLayer.addChild(this.basketFrontSprite, this.feverStarsGraphics);

    this.buildDiegeticHud();
    this.buildGreenPillToolButtons();

    this.overlayLayer.addChild(this.tutorialGuideOverlay);
    this.refreshLayoutForViewport();
  }

  private buildDiegeticHud(): void {
    // 1. 顶部左上极简返回钮 + 纯浮雕金币（彻底零大框、远离右上微信胶囊与「更多游戏」）
    this.backButtonSprite.anchor.set(0.5);
    this.backButtonSprite.eventMode = 'static';
    this.backButtonSprite.cursor = 'pointer';
    this.backButtonSprite.on('pointertap', () => {
      if (this.endOverlay || this.toolHelpOverlay) return;
      if (this.isTutorialActive()) {
        this.pulseTutorialTarget();
        return;
      }
      AudioManager.playButtonSound();
      SceneManager.switchTo('home');
      void tryShowGentleInterstitial({ scene: 'fruit_slice_back_home', extra: { score: this.score } });
    });
    this.hudLayer.addChild(this.backButtonSprite);

    this.topCoinText.anchor.set(0.5, 0.5);
    this.topCoinText.resolution = 2;
    this.topCoinRoot.addChild(this.topCoinText);
    this.hudLayer.addChild(this.topCoinRoot);

    this.topStageText.anchor.set(0.5);
    this.topStageText.resolution = 2;
    this.hudLayer.addChild(this.topStageText);

    this.reviveFeverHudText.anchor.set(0.5);
    this.reviveFeverHudText.resolution = 2;
    this.reviveFeverHudText.visible = false;
    this.hudLayer.addChild(this.reviveFeverHudText);

    // 2. 左草坡零框浮雕分数（直接浮在翠绿草坡上，对标图二「剩余 174」）
    this.scoreTitleText.anchor.set(0.5);
    this.scoreTitleText.resolution = 2;
    this.scoreLabel.anchor.set(0.5);
    this.scoreLabel.resolution = 2;
    this.bestLabel.anchor.set(0.5);
    this.bestLabel.resolution = 2;
    this.cliffHudLayer.addChild(this.scoreTitleText, this.scoreLabel, this.bestLabel);

    // 3. 右草坡零框融景「下个解锁水果暗剪影 + 自下而上充能 + 百分比」（对标图二右上瓜剪影 0%）
    this.silhouetteBackSprite.anchor.set(0.5);
    this.silhouetteBackSprite.tint = 0x173216;
    this.silhouetteBackSprite.alpha = 0.84;
    this.silhouetteFillSprite.anchor.set(0.5, 1); // 底对齐，随进度向上增长
    this.rightPercentText.anchor.set(0.5);
    this.rightPercentText.resolution = 2;
    this.rightUnlockNameText.anchor.set(0.5);
    this.rightUnlockNameText.resolution = 2;
    this.rightProgressRoot.addChild(
      this.silhouetteBackSprite,
      this.silhouetteFillSprite,
      this.rightPercentText,
      this.rightUnlockNameText,
    );
    this.cliffHudLayer.addChild(this.rightProgressRoot);
  }

  private rebuildTopCoinIcon(): void {
    const oldBg = this.topCoinRoot.getChildByName('coinPillBg');
    if (oldBg) {
      this.topCoinRoot.removeChild(oldBg);
      oldBg.destroy({ children: true });
    }
    const old = this.topCoinRoot.getChildByName('coinIcon');
    if (old) {
      this.topCoinRoot.removeChild(old);
      old.destroy({ children: true });
    }
    const pillBg = createDarkHudPill(126, 38, 0);
    pillBg.name = 'coinPillBg';
    this.topCoinRoot.addChildAt(pillBg, 0);

    const icon = createCoinIcon(24);
    icon.name = 'coinIcon';
    icon.position.set(2, 0);
    this.topCoinRoot.addChildAt(icon, 1);
    this.topCoinText.position.set(74, -0.5);
    this.refreshTopCoinText();
  }

  private refreshTopCoinText(): void {
    this.topCoinText.text = String(getCoinBalance());
    this.topCoinText.scale.set(1);
    if (this.topCoinText.width > 82) {
      this.topCoinText.scale.set(82 / this.topCoinText.width);
    }
  }

  private bumpTopCoin(): void {
    this.refreshTopCoinText();
    let t = 0;
    const tick = (): void => {
      t += Game.ticker.deltaMS / 1000;
      const p = Math.min(1, t / 0.28);
      this.topCoinRoot.scale.set(1 + Math.sin(p * Math.PI) * 0.25);
      if (p >= 1) {
        this.topCoinRoot.scale.set(1);
        this.removeTransientTicker(tick);
      }
    };
    this.addTransientTicker(tick);
  }

  /** 顶部金币处弹出「+N」浮雕数字（与全游戏 CoinBar.showGainPopup 统一视觉语言） */
  private showTopCoinGainPopup(amount: number): void {
    if (amount <= 0 || this.topCoinRoot.destroyed) return;
    const txt = new PIXI.Text(`+${amount}`, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 28,
      fill: [0xfff8b5, 0xffd23f],
      fontWeight: '900',
      stroke: 0x5c2408,
      strokeThickness: 6,
      lineJoin: 'round',
      dropShadow: true,
      dropShadowColor: 0x2b1004,
      dropShadowAlpha: 0.45,
      dropShadowBlur: 4,
      dropShadowDistance: 2,
    });
    txt.anchor.set(0.5);
    txt.resolution = 2;
    const startY = 34;
    txt.position.set(44, startY);
    txt.scale.set(0.5);
    this.topCoinRoot.addChild(txt);

    let elapsed = 0;
    const duration = 0.94;
    const tick = (): void => {
      if (txt.destroyed || this.topCoinRoot.destroyed) {
        this.removeTransientTicker(tick);
        return;
      }
      elapsed += Math.min(0.05, Game.ticker.deltaMS / 1000);
      const t = Math.min(1, elapsed / duration);
      const pop =
        t < 0.22
          ? 0.5 + (t / 0.22) * 0.72
          : t < 0.36
            ? 1.22 - ((t - 0.22) / 0.14) * 0.22
            : 1;
      txt.scale.set(pop);
      txt.y = startY + (1 - Math.pow(1 - t, 2)) * 14;
      txt.alpha = t < 0.65 ? 1 : Math.max(0, 1 - (t - 0.65) / 0.35);
      if (t >= 1) {
        this.removeTransientTicker(tick);
        txt.parent?.removeChild(txt);
        txt.destroy();
      }
    };
    this.addTransientTicker(tick);
  }

  /** 底部左右两颗大号亮绿立体胶囊道具钮（直接落在左右石墙草丛上，复刻图二消除/打乱） */
  private buildGreenPillToolButtons(): void {
    const setup = (
      root: PIXI.Container,
      sprite: PIXI.Sprite,
      kind: FruitSliceToolKind,
      label: string,
      idx: number,
    ) => {
      sprite.anchor.set(0.5);
      root.addChild(sprite);

      const txt = new PIXI.Text(label, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 24,
        fill: 0xffffff,
        fontWeight: '900',
        stroke: 0x1c5c14,
        strokeThickness: 5.5,
        lineJoin: 'round',
      });
      txt.name = 'toolLabel';
      txt.anchor.set(0.5);
      txt.resolution = 2;
      root.addChild(txt);

      // 库存角标（红底白字，有库存一键秒放！）
      const badge = new PIXI.Container();
      badge.eventMode = 'none';
      const bBg = new PIXI.Graphics();
      bBg.beginFill(0xed4438, 1);
      bBg.lineStyle(2.8, 0xffffff, 1);
      bBg.drawCircle(0, 0, 16);
      bBg.endFill();
      const bTxt = new PIXI.Text('0', {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 16,
        fill: 0xffffff,
        fontWeight: '900',
      });
      bTxt.anchor.set(0.5);
      bTxt.resolution = 2;
      badge.addChild(bBg, bTxt);
      badge.visible = false;
      this.fruitToolBadges[idx] = badge;
      this.fruitToolBadgeTexts[idx] = bTxt;
      root.addChild(badge);

      // 零库存小视频角标
      const vidWrap = new PIXI.Container();
      vidWrap.eventMode = 'none';
      const vPill = new PIXI.Graphics();
      vPill.beginFill(0xff9b21, 1);
      vPill.lineStyle(2.4, 0x4b220c, 1);
      vPill.drawCircle(0, 0, 15);
      vPill.endFill();
      const vid = createStorybookVideoIcon(0.48);
      vidWrap.addChild(vPill, vid);
      this.fruitToolVideoIcons[idx] = vidWrap;
      root.addChild(vidWrap);

      root.eventMode = 'static';
      root.cursor = 'pointer';
      attachStorybookPressScale(root, 1);
      root.on('pointertap', () => {
        if (this.gameOver || this.endOverlay || this.toolHelpOverlay) return;
        if (this.isTutorialActive()) {
          this.pulseTutorialTarget();
          return;
        }
        AudioManager.playButtonSound();
        this.onToolButtonTap(kind);
      });
      this.cliffHudLayer.addChild(root);
    };

    setup(this.toolElimRoot, this.toolElimSprite, 'eliminate', '切消', 0);
    setup(this.toolShuffleRoot, this.toolShuffleSprite, 'shuffle', '打乱', 1);
  }

  private refreshLayoutForViewport(): void {
    this.layout = computeFruitSliceLayout(Game.logicWidth, Game.logicHeight, Game.safeTop);
    this.fruitRadiusById.clear();
    this.layoutBackground();
    this.layoutCliffs();
    this.layoutCanyonProps();
    this.layoutHud();
    this.layoutToolButtons();
    this.redrawWarningLine();
    this.redrawGridWarningLine();
    this.updateHud();
  }

  private layoutBackground(): void {
    const W = Game.logicWidth;
    const H = Game.logicHeight;
    // 兼容 9:16 宽屏 letterbox（stageOffsetX > 0）：向外出血铺满整个物理屏幕，彻底消灭左右米色竖边！
    const bleedX = Math.ceil(Math.max(0, Game.stageOffsetX) / Math.max(0.01, Game.scale)) + 6;
    const fullW = W + bleedX * 2;
    const tex = this.bgSprite.texture;
    if (tex && tex !== PIXI.Texture.EMPTY && tex.width > 4) {
      const scale = Math.max(fullW / tex.width, H / tex.height);
      this.bgSprite.scale.set(scale);
      this.bgSprite.position.set(
        Math.round((W - tex.width * scale) / 2),
        Math.round(H - tex.height * scale),
      );
    } else {
      this.bgSprite.width = fullW;
      this.bgSprite.height = H;
      this.bgSprite.position.set(-bleedX, 0);
    }
  }

  private layoutCliffs(): void {
    const L = this.layout;
    const W = L.width;
    const H = L.height;
    const tl = this.cliffLeftSprite.texture;
    const tr = this.cliffRightSprite.texture;
    const bleedX = Math.ceil(Math.max(0, Game.stageOffsetX) / Math.max(0.01, Game.scale)) + 4;

    // 外缘同步向左/右屏幕外出血（9:16 全宽石砖直抵屏边，内缘精准贴合峡谷口）
    const leftW = L.leftCliffW + bleedX + 2;
    const rightW = L.rightCliffW + bleedX + 2;
    const cliffH = L.cliffHeight + 6;

    if (tl && tl !== PIXI.Texture.EMPTY && tl.width > 2) {
      this.cliffLeftSprite.width = leftW;
      this.cliffLeftSprite.height = cliffH;
      this.cliffLeftSprite.position.set(-bleedX, H + 4);
    }
    if (tr && tr !== PIXI.Texture.EMPTY && tr.width > 2) {
      this.cliffRightSprite.width = rightW;
      this.cliffRightSprite.height = cliffH;
      this.cliffRightSprite.position.set(W + bleedX, H + 4);
    }

    const sampledOuterL = this.computeEdgeWorldY('left', 0.05, cliffH, H + 4);
    const sampledInnerL = this.computeEdgeWorldY('left', 0.94, cliffH, H + 4);
    const sampledInnerR = this.computeEdgeWorldY('right', 0.94, cliffH, H + 4);
    const surfaceInnerY = sampledInnerL !== null && sampledInnerR !== null
      ? Math.min(sampledInnerL, sampledInnerR)
      : (sampledInnerL ?? sampledInnerR ?? L.cliffInnerTopY);

    this.cliffGeometry = {
      leftOuterX: -bleedX,
      leftInnerX: L.leftCliffInnerX,
      rightInnerX: L.rightCliffInnerX,
      rightOuterX: W + bleedX,
      baseY: H + 4,
      leftW,
      rightW,
      cliffH,
      surfaceOuterY: sampledOuterL ?? L.cliffOuterTopY,
      surfaceInnerY,
    };
  }

  private layoutCanyonProps(): void {
    const L = this.layout;
    const cx = L.canyonCenterX;

    // 1. 大号 1:1 正方形核桃木解锁箱（稳坐陶瓷碗口，解锁直增 +3 格救命槽深）
    const pTex = this.plankSprite.texture;
    if (pTex && pTex !== PIXI.Texture.EMPTY && pTex.width > 2) {
      this.plankSprite.width = L.plankW;
      this.plankSprite.height = L.plankH;
    }
    this.plankRoot.position.set(cx, L.plankCenterY);
    this.plankRoot.hitArea = new PIXI.Rectangle(-L.plankW * 0.56, -L.plankH * 0.56, L.plankW * 1.12, L.plankH * 1.12);
    this.plankRoot.visible = !this.pipeBlockRemoved;

    this.plankLabelGroup.removeChildren().forEach((c) => c.destroy({ children: true }));
    const vid = createStorybookVideoIcon(0.64);
    vid.position.set(-31, -16);
    const txt = new PIXI.Text('解锁', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 22,
      fill: 0xfffdf2,
      fontWeight: '900',
      stroke: 0x3b1a08,
      strokeThickness: 4.5,
      lineJoin: 'round',
    });
    txt.anchor.set(0, 0.5);
    txt.position.set(-10, -17);
    txt.resolution = 2;
    const subTxt = new PIXI.Text('+2格空间', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 17,
      fill: 0xffe46b,
      fontWeight: '900',
      stroke: 0x3b1a08,
      strokeThickness: 3.8,
      lineJoin: 'round',
    });
    subTxt.anchor.set(0.5);
    subTxt.position.set(0, 19);
    subTxt.resolution = 2;
    this.plankLabelGroup.addChild(vid, txt, subTxt);

    // 2. 切果槽最底端双层陶瓷切果碗（后壁 + 前唇像素对齐）+ 碗沿 5 颗微光必杀星
    this.basketAuraSprite.position.set(cx, L.basketCenterY - 8);
    const bTex = this.basketSprite.texture;
    let displayBowlH = L.basketH;
    if (bTex && bTex !== PIXI.Texture.EMPTY && bTex.width > 2) {
      const ar = bTex.width / bTex.height;
      displayBowlH = L.basketW / Math.max(0.2, ar);
      this.basketSprite.width = L.basketW;
      this.basketSprite.height = displayBowlH;
    }
    this.basketSprite.position.set(cx, L.basketCenterY);

    const bfTex = this.basketFrontSprite.texture;
    if (bfTex && bfTex !== PIXI.Texture.EMPTY && bfTex.width > 2) {
      this.basketFrontSprite.width = L.basketW;
      this.basketFrontSprite.height = displayBowlH;
    }
    this.basketFrontSprite.position.set(cx, L.basketCenterY);
    this.renderBasketFeverStars();
  }

  /** 在编织果篮前沿轻盈点缀 5 颗微光必杀充能星（零文本框，连切满 5 自动挥出必杀月牙横斩！） */
  private renderBasketFeverStars(): void {
    const L = this.layout;
    const g = this.feverStarsGraphics;
    g.clear();
    const count = FRUIT_SLICE_FEVER_CHARGE_MAX;
    const spacing = 19;
    const startX = L.canyonCenterX - ((count - 1) * spacing) / 2;
    const baseY = L.basketCenterY + 5;

    for (let i = 0; i < count; i += 1) {
      const sx = startX + i * spacing;
      const sy = baseY + Math.abs(i - 2) * 2.2;
      const lit = i < this.feverCharge;
      if (lit) {
        g.beginFill(0xffe14a, 0.42);
        g.drawCircle(sx, sy, 10.5);
        g.endFill();
      }
      g.beginFill(lit ? 0xffd738 : 0x5c361a, lit ? 1 : 0.55);
      g.lineStyle(1.8, lit ? 0x6b2c06 : 0x3b1e0a, 0.9);
      const rOut = lit ? 7.5 : 5.5;
      const rIn = rOut * 0.44;
      for (let p = 0; p < 10; p += 1) {
        const a = -Math.PI / 2 + (p * Math.PI) / 5;
        const r = p % 2 === 0 ? rOut : rIn;
        const px = sx + Math.cos(a) * r;
        const py = sy + Math.sin(a) * r;
        if (p === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      g.closePath();
      g.endFill();
    }
  }

  private layoutHud(): void {
    const L = this.layout;
    this.layoutBackButton();
    this.topCoinRoot.position.set(L.coinX, L.coinY);
    this.topStageText.position.set(L.stageBadgeX, L.stageBadgeY);
    this.reviveFeverHudText.position.set(L.stageBadgeX, L.stageBadgeY + 36);

    // 左草坡零框浮雕分数
    this.scoreTitleText.position.set(L.leftHudX, L.leftHudY - 22);
    this.scoreLabel.position.set(L.leftHudX, L.leftHudY + 14);
    this.bestLabel.position.set(L.leftHudX, L.leftHudY + 48);

    // 右草坡暗水果剪影 + 百分比
    this.rightProgressRoot.position.set(L.rightHudX, L.rightHudY + 6);
    this.rightPercentText.position.set(0, 44);
    this.rightUnlockNameText.position.set(0, 70);
  }

  private layoutBackButton(): void {
    const L = this.layout;
    const tex = this.backButtonSprite.texture;
    this.backButtonSprite.position.set(L.backBtnX, L.backBtnY);
    if (!tex || tex === PIXI.Texture.EMPTY) return;
    const scale = 62 / Math.max(1, Math.max(tex.width, tex.height));
    this.backButtonSprite.scale.set(scale);
    this.backButtonSprite.hitArea = new PIXI.Circle(0, 0, 36 / Math.max(0.01, scale));
  }

  private layoutToolButtons(): void {
    const L = this.layout;
    const place = (root: PIXI.Container, sp: PIXI.Sprite, x: number, idx: number) => {
      root.position.set(x, L.toolBtnY);
      root.hitArea = new PIXI.Rectangle(-L.toolBtnW * 0.56, -L.toolBtnH * 0.62, L.toolBtnW * 1.12, L.toolBtnH * 1.24);
      if (sp.texture && sp.texture !== PIXI.Texture.EMPTY && sp.texture.width > 2) {
        const s = Math.min(L.toolBtnW / sp.texture.width, (L.toolBtnH * 1.26) / sp.texture.height);
        sp.scale.set(s);
      }
      const lbl = root.getChildByName('toolLabel') as PIXI.Text | null;
      if (lbl) {
        lbl.position.set(0, L.toolBtnH * 0.22);
      }
      const badge = this.fruitToolBadges[idx];
      if (badge) badge.position.set(L.toolBtnW * 0.38, -L.toolBtnH * 0.26);
      const vid = this.fruitToolVideoIcons[idx];
      if (vid) vid.position.set(L.toolBtnW * 0.38, -L.toolBtnH * 0.26);
    };
    place(this.toolElimRoot, this.toolElimSprite, L.toolElimX, 0);
    place(this.toolShuffleRoot, this.toolShuffleSprite, L.toolShuffleX, 1);
    this.refreshFruitToolInventoryBadges();
  }

  /** 更新右草坡「下一解锁水果暗剪影自下而上液体着色 + 百分比」（纯 UV 裁切，零 Mask 开销） */
  private refreshRightSilhouetteProgress(): void {
    const nextStage = FRUIT_SLICE_STAGES[this.currentStageIndex + 1];
    const prevScore = FRUIT_SLICE_STAGES[this.currentStageIndex]?.minScore ?? 0;
    const nextCoin = nextFruitSliceCoinTier(this.score);

    const targetScore = nextStage?.minScore ?? nextCoin?.minScore ?? Math.max(15000, this.score);
    const floorScore = nextStage ? prevScore : 0;
    const ratio = Math.max(0, Math.min(1, (this.score - floorScore) / Math.max(1, targetScore - floorScore)));
    const pct = Math.min(99, Math.floor(ratio * 100));

    this.rightPercentText.text = nextStage || nextCoin ? `${pct}%` : 'MAX';
    const previewFruitId = nextStage?.fruitIds[0] ?? 'watermelon';
    this.rightUnlockNameText.text = nextStage
      ? `解锁${FRUIT_MAP[previewFruitId]?.label ?? '新果'}`
      : (nextCoin ? `+${nextCoin.coins}金币` : '全图鉴解锁');

    const tex = TextureCache.get(fruitSliceV2TextureKey(previewFruitId));
    if (!tex || tex === PIXI.Texture.EMPTY || tex.width < 4) return;

    const targetSize = this.layout.compact ? 58 : 66;
    const scale = targetSize / Math.max(1, Math.max(tex.width, tex.height));
    const displayH = tex.height * scale;

    this.silhouetteBackSprite.texture = tex;
    this.silhouetteBackSprite.scale.set(scale);
    this.silhouetteBackSprite.position.set(0, -4);

    if (this.silhouetteFillSubTex) {
      try { this.silhouetteFillSubTex.destroy(false); } catch (_err) {}
      this.silhouetteFillSubTex = null;
    }

    if (ratio > 0.02) {
      const f = tex.frame;
      const visH = Math.max(2, Math.round(f.height * ratio));
      const cutTop = f.height - visH;
      this.silhouetteFillSubTex = new PIXI.Texture(
        tex.baseTexture,
        new PIXI.Rectangle(f.x, f.y + cutTop, f.width, visH),
      );
      this.silhouetteFillSprite.texture = this.silhouetteFillSubTex;
      this.silhouetteFillSprite.scale.set(scale);
      this.silhouetteFillSprite.position.set(0, -4 + displayH * 0.5);
      this.silhouetteFillSprite.visible = true;
    } else {
      this.silhouetteFillSprite.visible = false;
    }
  }

  private refreshFruitToolInventoryBadges(): void {
    const kinds: FruitSliceToolKind[] = ['eliminate', 'shuffle'];
    for (let i = 0; i < kinds.length; i += 1) {
      const badge = this.fruitToolBadges[i];
      const text = this.fruitToolBadgeTexts[i];
      const vid = this.fruitToolVideoIcons[i];
      const count = getFruitSliceToolCount(kinds[i]!);
      if (badge && text) {
        badge.visible = count > 0;
        text.text = count > 9 ? '9+' : String(count);
      }
      if (vid) {
        vid.visible = count <= 0;
      }
    }
  }

  /** 库存 > 0 直接一键释放，零库存弹统一暖木 9-Slice 获取窗 */
  private onToolButtonTap(kind: FruitSliceToolKind): void {
    if (this.gameOver || this.toolRewardedAdBusy) return;
    if (this.isFruitSliceToolLimitReached(kind)) {
      this.spawnCenterBanner(`本局${kind === 'eliminate' ? '切消' : '打乱'}已用完`);
      return;
    }
    if (!this.canApplyFruitSliceTool(kind)) return;
    const owned = getFruitSliceToolCount(kind);
    if (owned > 0) {
      const res = consumeFruitSliceTool(kind);
      if (res.consumed) {
        this.refreshFruitToolInventoryBadges();
        this.applyFruitSliceTool(kind);
        return;
      }
    }
    this.showToolHelpPanel(kind);
  }

  private showToolHelpPanel(kind: FruitSliceToolKind): void {
    this.hideToolHelpPanel();
    const title = kind === 'eliminate' ? '主厨切消' : '打乱重排';
    const descText = kind === 'eliminate'
      ? '主厨快刀斩碎切果槽最顶端的阻挡鲜果\n（若台上有同类鲜果也会一并切消）'
      : '重新拌匀台上所有鲜果分布，\n并保底留出与槽顶鲜果可配对的机会！';
    const used = this.getFruitSliceToolUseCount(kind);
    const limitReached = this.isFruitSliceToolLimitReached(kind);

    const { root, panel } = createStorybookModalShell(title, 492, 404, () => {
      AudioManager.playButtonSound();
      this.hideToolHelpPanel();
    }, true);

    const card = createParchmentCard(406, 140);
    card.position.set(0, -68);
    panel.addChild(card);

    const iconTex = kind === 'eliminate' ? this.toolElimSprite.texture : this.toolShuffleSprite.texture;
    if (iconTex && iconTex !== PIXI.Texture.EMPTY) {
      const icon = new PIXI.Sprite(iconTex);
      icon.anchor.set(0.5);
      icon.scale.set(86 / Math.max(1, iconTex.width));
      icon.position.set(0, -102);
      panel.addChild(icon);
    }

    const desc = new PIXI.Text(descText, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 20,
      fill: 0x5c3418,
      fontWeight: '800',
      align: 'center',
      lineHeight: 28,
      wordWrap: true,
      breakWords: true,
      wordWrapWidth: 360,
    });
    desc.anchor.set(0.5);
    desc.position.set(0, -36);
    desc.resolution = 2;
    panel.addChild(desc);

    const actionBtn = createActionBtn(
      limitReached ? '本局已达上限' : '看广告免费用',
      336,
      72,
      'green',
      () => {
        AudioManager.playButtonSound();
        void this.confirmToolByAd(kind);
      },
      { showAdIcon: !limitReached, disabled: limitReached, fontSize: 26 },
    );
    actionBtn.position.set(0, 68);
    panel.addChild(actionBtn);

    const usage = new PIXI.Text(`每局限用 ${FRUIT_SLICE_TOOL_ROUND_LIMIT} 次（已用 ${used}/${FRUIT_SLICE_TOOL_ROUND_LIMIT}）`, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 17,
      fill: limitReached ? 0xd9452c : 0x7c4922,
      fontWeight: '900',
    });
    usage.anchor.set(0.5);
    usage.position.set(0, 134);
    usage.resolution = 2;
    panel.addChild(usage);

    this.overlayLayer.addChild(root);
    this.toolHelpOverlay = root;
    this.fruitLayer.eventMode = 'none';
  }

  private hideToolHelpPanel(): void {
    if (this.toolHelpOverlay) {
      this.toolHelpOverlay.parent?.removeChild(this.toolHelpOverlay);
      this.toolHelpOverlay.destroy({ children: true });
      this.toolHelpOverlay = null;
    }
    this.fruitLayer.eventMode = 'static';
  }

  private async confirmToolByAd(kind: FruitSliceToolKind): Promise<void> {
    if (this.toolRewardedAdBusy || this.isFruitSliceToolLimitReached(kind) || !this.canApplyFruitSliceTool(kind)) return;
    this.toolRewardedAdBusy = true;
    try {
      const result = await showRewardedAd({
        scene: `fruit_slice_tool_${kind}`,
        extra: { score: this.score },
      }, FRUIT_SLICE_REWARDED_AD_UNIT_ID);
      if (result === 'completed' || result === 'unavailable') {
        if (result === 'unavailable') {
          recordDailyAdMilestoneView();
        }
        if (this.isFruitSliceToolLimitReached(kind) || !this.canApplyFruitSliceTool(kind)) return;
        this.hideToolHelpPanel();
        this.applyFruitSliceTool(kind);
      } else if (result === 'skipped') {
        this.spawnCenterBanner('看完视频后即可使用');
      } else {
        this.spawnCenterBanner('视频暂不可用');
      }
    } finally {
      this.toolRewardedAdBusy = false;
    }
  }

  private getFruitSliceToolUseCount(kind: FruitSliceToolKind): number {
    return this.fruitToolUsesThisRound[kind] ?? 0;
  }

  private isFruitSliceToolLimitReached(kind: FruitSliceToolKind): boolean {
    return this.getFruitSliceToolUseCount(kind) >= FRUIT_SLICE_TOOL_ROUND_LIMIT;
  }

  private canApplyFruitSliceTool(kind: FruitSliceToolKind): boolean {
    if (this.gameOver) return false;
    if (kind === 'eliminate') {
      if (this.pipeStack.length === 0) {
        this.spawnCenterBanner('切果槽目前为空');
        return false;
      }
      return true;
    }
    const hasTargets = this.fruits.some((n) => n.state === 'fixed' || n.state === 'settled');
    if (!hasTargets) {
      this.spawnCenterBanner('暂无可打乱鲜果');
      return false;
    }
    return true;
  }

  private applyFruitSliceTool(kind: FruitSliceToolKind): void {
    if (kind === 'eliminate') {
      this.eliminatePipeTopPair();
    } else {
      this.shuffleFruits();
    }
    this.fruitToolUsesThisRound[kind] = this.getFruitSliceToolUseCount(kind) + 1;
    analytics.track('fruit_slice_tool_use', {
      mode: 'fruit_slice',
      tool_kind: kind,
      score: this.score,
      round_used_count: this.getFruitSliceToolUseCount(kind),
      pipe_count: this.pipeStack.length,
    });
  }

  private async tryRemovePipeBlockByAd(): Promise<void> {
    if (this.gameOver || this.pipeBlockRemoved || this.pipeBlockAdBusy) return;
    this.pipeBlockAdBusy = true;
    try {
      const result = await showRewardedAd({
        scene: 'fruit_slice_remove_pipe_block',
        extra: { score: this.score },
      }, FRUIT_SLICE_REWARDED_AD_UNIT_ID);
      if (result === 'completed' || result === 'unavailable') {
        if (result === 'unavailable') {
          recordDailyAdMilestoneView();
        }
        this.pipeBlockRemoved = true;
        this.plankRoot.visible = false;
        this.spawnShockwave(this.layout.canyonCenterX, this.layout.plankCenterY, 0xffd76a, 24, 136, 0.45);
        this.relayoutPipeStackAfterBlockChange();
        this.spawnCenterBanner('解锁成功 · 槽深 +2 格!');
        AudioManager.playBadgeUnlockSound();
      } else {
        this.spawnCenterBanner('看完视频即可解锁 +2 格空间');
      }
    } finally {
      this.pipeBlockAdBusy = false;
    }
  }

  private relayoutPipeStackAfterBlockChange(): void {
    for (let i = 0; i < this.pipeStack.length; i += 1) {
      const entry = this.pipeStack[i]!;
      const targetY = this.pipeStackY(i);
      const startY = entry.node.y;
      entry.node.__pipeSlot = {
        x: entry.node.__pipeSlot?.x ?? entry.node.x,
        y: targetY,
        rotation: entry.node.__pipeSlot?.rotation ?? entry.node.rotation,
      };
      let elapsed = 0;
      const dur = 0.24;
      const tick = (): void => {
        if (entry.node.destroyed) {
          this.removeTransientTicker(tick);
          return;
        }
        elapsed += Game.ticker.deltaMS / 1000;
        const p = Math.min(1, elapsed / dur);
        const e = 1 - Math.pow(1 - p, 3);
        entry.node.y = startY + (targetY - startY) * e;
        if (p >= 1) this.removeTransientTicker(tick);
      };
      this.addTransientTicker(tick);
    }
  }

  private warningLineY(): number {
    return (this.cliffGeometry?.surfaceInnerY ?? this.layout.cliffInnerTopY) - 10;
  }

  private redrawWarningLine(): void {
    const L = this.layout;
    const lineY = this.warningLineY();
    const x0 = L.leftCliffInnerX - 6;
    const w = L.canyonW + 12;
    const g = this.warningLine;
    g.clear();
    g.beginFill(0xff3a3a, 0.26);
    g.drawRoundedRect(x0, lineY - 7, w, 14, 7);
    g.endFill();
    g.beginFill(0xff3a3a, 1);
    g.drawRoundedRect(x0, lineY - 2.5, w, 5, 2.5);
    g.endFill();
    let x = x0 + 8;
    while (x + 10 < x0 + w - 8) {
      g.beginFill(0xffffff, 0.9);
      g.drawRoundedRect(x, lineY - 1.5, 10, 3, 1.5);
      g.endFill();
      x += 18;
    }
    g.alpha = 0;
  }

  private gridWarningLineY(): number {
    return (this.cliffGeometry?.surfaceOuterY ?? this.layout.cliffOuterTopY) + 8;
  }

  private redrawGridWarningLine(): void {
    const y = this.gridWarningLineY();
    const x0 = 24;
    const w = Game.logicWidth - 48;
    const g = this.gridWarningLine;
    g.clear();
    g.beginFill(0xff3a3a, 0.2);
    g.drawRoundedRect(x0, y - 6, w, 12, 6);
    g.endFill();
    g.beginFill(0xff3a3a, 0.92);
    g.drawRoundedRect(x0, y - 2, w, 4, 2);
    g.endFill();
    g.alpha = 0;
  }

  private updateWarningLine(dt: number): void {
    const gridActive = this.updateGridWarningLine(dt);
    const pipeActive = this.updatePipeWarningLine(dt, gridActive);
    this.updateWarningSfx(dt, gridActive || pipeActive);
  }

  private updatePipeWarningLine(dt: number, suppressApproach = false): boolean {
    if (this.gameOver) return false;
    const lineY = this.warningLineY();
    let pipeTop = Infinity;
    for (const entry of this.pipeStack) {
      const top = entry.node.y - this.layout.pipeFruitRadius;
      if (top < pipeTop) pipeTop = top;
    }
    const distPipe = pipeTop - lineY;
    const pipeOverflow = pipeTop <= lineY - WARNING_OVERFLOW_TOLERANCE;
    const approachStart = 90;
    if (pipeOverflow) {
      this.warningLine.alpha = 1;
      this.warningOverflowT += dt;
      if (this.warningOverflowT >= WARNING_OVERFLOW_GRACE_SECONDS) {
        this.failByOverflow('pipe');
      }
      return true;
    }
    this.warningOverflowT = 0;
    if (suppressApproach || !Number.isFinite(distPipe) || distPipe >= approachStart) {
      this.warningLine.alpha = 0;
      this.warningPulseT = 0;
      return false;
    }
    const intensity = 1 - distPipe / approachStart;
    this.warningPulseT += dt * (5 + intensity * 8);
    this.warningLine.alpha = Math.min(1, 0.35 + intensity * 0.65) * (0.35 + 0.65 * (0.5 + 0.5 * Math.sin(this.warningPulseT)));
    return true;
  }

  private updateGridWarningLine(dt: number): boolean {
    if (this.gameOver || !this.gridWarningArmed) {
      this.gridWarningLine.alpha = 0;
      this.gridWarningPulseT = 0;
      this.gridWarningOverflowT = 0;
      return false;
    }
    const lineY = this.gridWarningLineY();
    let visualBottom = -Infinity;
    for (const node of this.fruits) {
      if (node.state !== 'fixed' && node.state !== 'settled') continue;
      if (node.y + node.radius > visualBottom) visualBottom = node.y + node.radius;
    }
    if (!Number.isFinite(visualBottom)) {
      this.gridWarningLine.alpha = 0;
      this.gridWarningOverflowT = 0;
      return false;
    }
    const dist = lineY - visualBottom;
    const overflow = visualBottom >= lineY + GRID_OVERFLOW_TOLERANCE;
    if (overflow) {
      this.gridWarningLine.alpha = 1;
      this.gridWarningOverflowT += dt;
      if (this.gridWarningOverflowT >= WARNING_OVERFLOW_GRACE_SECONDS) {
        this.failByOverflow('grid');
      }
      return true;
    }
    this.gridWarningOverflowT = 0;
    if (dist >= 76) {
      this.gridWarningLine.alpha = 0;
      this.gridWarningPulseT = 0;
      return false;
    }
    const intensity = 1 - Math.max(0, dist) / 76;
    this.gridWarningPulseT += dt * (5 + intensity * 8);
    this.gridWarningLine.alpha = Math.min(1, 0.35 + intensity * 0.65) * (0.35 + 0.65 * (0.5 + 0.5 * Math.sin(this.gridWarningPulseT)));
    return true;
  }

  private updateWarningSfx(dt: number, active: boolean): void {
    if (!active) {
      this.warningSfxActive = false;
      this.warningSfxCount = 0;
      this.warningSfxCooldown = 0;
      return;
    }
    if (!this.warningSfxActive) {
      this.warningSfxActive = true;
      this.warningSfxCount = 0;
      this.warningSfxCooldown = 0;
    }
    if (this.warningSfxCount >= WARNING_SFX_MAX_COUNT) return;
    this.warningSfxCooldown -= dt;
    if (this.warningSfxCooldown > 0) return;
    AudioManager.playBufferPanicSound();
    this.warningSfxCount += 1;
    this.warningSfxCooldown = WARNING_SFX_INTERVAL_SECONDS;
  }

  private failByOverflow(source: 'pipe' | 'grid' = 'pipe'): void {
    if (this.gameOver) return;
    this.warningLine.alpha = source === 'pipe' ? 1 : 0;
    this.gridWarningLine.alpha = source === 'grid' ? 1 : 0;
    this.finishRound(source === 'grid' ? 'grid_overflow' : 'pipe_overflow');
  }

  /** 把左/右青草悬崖的归一化位置 t in [0,1] (0=外缘高点, 1=内缘峡谷口) 映射为世界 Y */
  private computeEdgeWorldY(
    side: 'left' | 'right',
    t: number,
    cliffH: number,
    baseY: number,
  ): number | null {
    const edge = side === 'left' ? this.cliffLeftEdge : this.cliffRightEdge;
    if (!edge) return null;
    // 左崖：列0=外缘高点，列W-1=内缘低点；右崖相反：列0=内缘低点，列W-1=外缘高点
    const sampleT = side === 'left' ? t : 1 - t;
    const texY = sampleEdgeAt(edge, sampleT);
    // 略向下压 14px 让水果饱满球底自然嵌入蓬松草皮表面，而不是浮在草尖上！
    return baseY - cliffH + (texY * cliffH) / Math.max(1, edge.texH) + 14;
  }

  private getBestResumeCheckpoint(): number | null {
    const best = getFruitSliceBestScore();
    let checkpoint = 0;
    for (const tier of FRUIT_SLICE_COIN_TIERS) {
      if (best >= tier.minScore && tier.minScore > checkpoint) checkpoint = tier.minScore;
    }
    return checkpoint > 0 ? checkpoint : null;
  }

  private showStartChoiceOrStartRound(source: FruitSliceStartChoiceSource): void {
    const checkpoint = this.getBestResumeCheckpoint();
    if (!checkpoint) {
      this.startRound(0, source);
      return;
    }
    this.hideEndOverlay();
    trackAdEntryShow(
      {
        scene: 'fruit_slice_checkpoint_start',
        extra: { checkpoint, best_score: getFruitSliceBestScore(), source },
      },
      FRUIT_SLICE_REWARDED_AD_UNIT_ID,
    );
    const modal = buildStartChoiceModal({
      bestScore: getFruitSliceBestScore(),
      checkpoint,
      stageLabel: this.getFruitSliceStageLabelForScore(checkpoint),
      onStartFresh: () => {
        if (this.resumeStartAdBusy) return;
        AudioManager.playButtonSound();
        this.startRound(0, source);
      },
      onStartCheckpoint: () => {
        AudioManager.playButtonSound();
        void this.startRoundFromCheckpointByAd(checkpoint, source);
      },
      onBackHome: () => {
        if (this.resumeStartAdBusy) return;
        AudioManager.playButtonSound();
        this.hideEndOverlay();
        SceneManager.switchTo('home');
      },
    });
    this.overlayLayer.addChild(modal);
    this.endOverlay = modal;
  }

  private getFruitSliceStageLabelForScore(score: number): string {
    const idx = getFruitSliceStageIndex(score);
    return FRUIT_SLICE_STAGES[idx]?.label ?? FRUIT_SLICE_STAGES[0]!.label;
  }

  private async startRoundFromCheckpointByAd(checkpoint: number, source: FruitSliceStartChoiceSource): Promise<void> {
    if (this.resumeStartAdBusy) return;
    this.resumeStartAdBusy = true;
    const best = getFruitSliceBestScore();
    try {
      const result = await showRewardedAd({
        scene: 'fruit_slice_checkpoint_start',
        extra: { checkpoint, bestScore: best, source },
      }, FRUIT_SLICE_REWARDED_AD_UNIT_ID);
      if (result === 'completed') {
        analytics.track('fruit_slice_checkpoint_start', { mode: 'fruit_slice', checkpoint, best_score: best, source });
        this.startRound(checkpoint, 'checkpoint');
        this.spawnCenterBanner(`已从 ${checkpoint} 分起跑!`);
        return;
      }
      this.spawnCenterBanner(result === 'skipped' ? '看完视频后才能从档位继续' : '视频暂不可用，请从 0 分开局');
    } finally {
      this.resumeStartAdBusy = false;
    }
  }

  private startRound(initialScore = 0, source: FruitSliceStartChoiceSource = 'entry'): void {
    const normalizedInitialScore = Number.isFinite(initialScore) ? Math.max(0, Math.floor(initialScore)) : 0;
    this.dismissGoalCelebration(true);
    this.clearRound();
    this.score = normalizedInitialScore;
    this.lastCoinReward = null;
    this.combo = 0;
    this.lastComboAt = 0;
    this.feverCharge = 0;
    this.feverTriggerBusy = false;
    this.reviveFeverRemainingSec = 0;
    this.reviveFeverHudText.visible = false;
    this.goldCoinsEarnedThisRound = 0;
    this.hitStopRemaining = 0;
    this.shakeTime = 0;
    this.nextMilestoneIndex = 0;
    while (
      this.nextMilestoneIndex < FRUIT_SLICE_MILESTONES.length
      && normalizedInitialScore >= FRUIT_SLICE_MILESTONES[this.nextMilestoneIndex]!
    ) {
      this.nextMilestoneIndex += 1;
    }
    this.currentStageIndex = getFruitSliceStageIndex(normalizedInitialScore);
    this.gameOver = false;
    this.reviveUsed = false;
    this.reviveAdBusy = false;
    this.resumeStartAdBusy = false;
    this.fruitToolUsesThisRound = { eliminate: 0, shuffle: 0 };
    this.roundStartTs = Date.now();
    this.roundStartSource = source;
    this.roundInitialScore = normalizedInitialScore;
    this.maxComboThisRound = 0;
    this.matchCountThisRound = 0;
    this.maxMilestoneThisRound = normalizedInitialScore;
    this.pipeBlockRemoved = false;
    this.plankRoot.visible = true;
    this.layoutCanyonProps();
    this.warningLine.alpha = 0;
    this.gridWarningLine.alpha = 0;
    this.warningPulseT = 0;
    this.warningOverflowT = 0;
    this.gridWarningPulseT = 0;
    this.gridWarningOverflowT = 0;
    this.gridWarningArmed = false;
    this.warningSfxCount = 0;
    this.warningSfxCooldown = 0;
    this.warningSfxActive = false;
    this.displayedScore = normalizedInitialScore;
    this.scoreLabelPulseT = 0;
    this.scoreLabelPulseDur = 0;
    this.scoreLabel.scale.set(1);
    this.bestScore = getFruitSliceBestScore();
    this.generateOrganicSkyFruits();
    this.playFruitWallEntranceChoreography();
    this.updateHud();
    if (normalizedInitialScore <= 0) {
      this.startTutorialIfNeeded();
    }
    analytics.track('fruit_slice_start', {
      mode: 'fruit_slice',
      start_source: source,
      initial_score: normalizedInitialScore,
      best_score: this.bestScore,
    });
  }

  private clearRound(): void {
    for (const node of this.fruits) {
      node.parent?.removeChild(node);
      node.destroy({ children: true });
    }
    this.fruits.length = 0;
    for (const entry of this.pipeStack) {
      entry.node.parent?.removeChild(entry.node);
      entry.node.destroy({ children: true });
    }
    this.pipeStack.length = 0;
    this.pendingPipeSlots = 0;
    this.effectLayer.removeChildren().forEach((child) => child.destroy({ children: true }));
    this.textEffectLayer.removeChildren().forEach((child) => child.destroy({ children: true }));
    this.hideToolHelpPanel();
    this.hideEndOverlay();
    this.hideTutorialOverlay();
  }

  /**
   * 满屏晴空有机错落水果云（复刻图二《消个水果》饱满紧密、自然留缝、底部 V 形贴合草坡的视觉魅力！）
   */
  private generateOrganicSkyFruits(): void {
    const L = this.layout;
    const W = L.width;
    const activeIds = getFruitSliceActiveFruitIds(this.score);
    const targetCount = L.fruitTargetCount;
    const balancedIds = pickBalancedRefillIds(targetCount, activeIds, null, []);
    const placed: FruitSliceNode[] = [];

    // 采用大果饱满 7 列蜂窝错位 + 中心向外对称填格，满屏铺满丰盈大鲜果且左右 V 形完全对称！
    const cols = 7;
    const rows = L.compact ? 8 : 9;
    const padX = L.fruitSidePad;
    const spanX = W - padX * 2;
    const cellW = spanX / (cols - 1);
    const maxBottom = L.cliffInnerTopY - 38;
    const cellH = (maxBottom - L.fruitTopY) / Math.max(1, rows - 1);

    const colOrder = [3, 2, 4, 1, 5, 0, 6];
    let created = 0;
    for (let r = 0; r < rows && created < targetCount; r += 1) {
      const stagger = r % 2 === 1 ? cellW * 0.42 : 0;
      for (let ci = 0; ci < cols && created < targetCount; ci += 1) {
        const c = colOrder[ci]!;
        const fruitId = balancedIds[created] ?? activeIds[Math.floor(Math.random() * activeIds.length)]!;
        const radius = this.getFruitRadius(fruitId);
        let spot: { x: number; y: number } | null = null;
        for (let attempt = 0; attempt < 28; attempt += 1) {
          const rawX = padX + c * cellW + stagger + (Math.random() - 0.5) * 28;
          const x = Math.max(padX, Math.min(W - padX, rawX));
          const maxYAtX = getSkyFruitMaxYAtX(L, x);
          const minY = Math.max(L.fruitTopY, L.backBtnY + radius + 28);
          const rawY = Math.max(minY, L.fruitTopY + r * cellH + (Math.random() - 0.5) * 18);
          if (rawY > maxYAtX) continue;
          if (this.isSkySpotFree(x, rawY, radius, placed)) {
            spot = { x, y: rawY };
            break;
          }
        }
        if (!spot) continue;
        const specialKind = rollSpecialFruitKind(this.score);
        const node = this.createFruitNode(fruitId, radius, specialKind);
        node.position.set(spot.x, spot.y);
        node.rotation = (Math.random() - 0.5) * 0.45;
        this.fruitLayer.addChild(node);
        this.fruits.push(node);
        placed.push(node);
        created += 1;
      }
    }
    this.refreshFruitDepth();
  }

  /** 开局果墙由下而上逐排弹跳落位演出（不改动逻辑坐标，100% 兼容首帧新手引导高亮与秒点） */
  private playFruitWallEntranceChoreography(): void {
    if (this.fruits.length === 0) return;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const f of this.fruits) {
      if (f.y < minY) minY = f.y;
      if (f.y > maxY) maxY = f.y;
    }
    const spanY = Math.max(1, maxY - minY);
    const items = this.fruits.map((node, i) => {
      const fromBottomNorm = (maxY - node.y) / spanY;
      return {
        node,
        delay: 0.02 + fromBottomNorm * 0.22 + (i % 4) * 0.012,
        dur: 0.26,
      };
    });
    for (const it of items) {
      it.node.alpha = 0;
      it.node.scale.set(0.35);
    }

    let elapsed = 0;
    const totalDur = 0.56;
    const tick = (): void => {
      if (!this.container.parent || this.container.destroyed) {
        this.removeTransientTicker(tick);
        return;
      }
      elapsed += Math.min(0.05, Game.ticker.deltaMS / 1000);
      for (const it of items) {
        if (it.node.destroyed || it.node.state !== 'fixed') continue;
        const p = Math.max(0, Math.min(1, (elapsed - it.delay) / it.dur));
        if (p <= 0) continue;
        it.node.alpha = Math.min(1, p * 2.2);
        const pop = p < 0.72
          ? 0.35 + (p / 0.72) * 0.78
          : 1.13 - ((p - 0.72) / 0.28) * 0.13;
        it.node.scale.set(pop);
      }
      if (elapsed >= totalDur) {
        for (const it of items) {
          if (!it.node.destroyed && it.node.state === 'fixed') {
            it.node.alpha = 1;
            it.node.scale.set(1);
          }
        }
        this.removeTransientTicker(tick);
      }
    };
    this.addTransientTicker(tick);
  }

  private isSkySpotFree(x: number, y: number, radius: number, placed: FruitSliceNode[]): boolean {
    for (const other of [...this.fruits, ...placed]) {
      if (other.state !== 'fixed' && other.state !== 'settled') continue;
      const otherY = other.__slideTo ?? other.y;
      const dx = x - other.x;
      const dy = y - otherY;
      // 0.89 饱满紧密堆叠系数，塑造图二满天鲜果的丰盈感与真实穿缝解谜感
      const need = (radius + other.radius) * 0.89;
      if (dx * dx + dy * dy < need * need) return false;
    }
    return true;
  }

  private createFruitNode(
    fruitId: FruitId,
    radius: number,
    specialKind?: FruitSliceSpecialKind,
  ): FruitSliceNode {
    const fruit = FRUIT_MAP[fruitId];
    const wrap = new PIXI.Container() as FruitSliceNode;
    wrap.fruitId = fruitId;
    wrap.radius = radius;
    wrap.vx = 0;
    wrap.vy = 0;
    wrap.state = 'fixed';
    wrap.stableFrames = 0;
    wrap.specialKind = specialKind;

    // 极简融景特色鲜果光效（纯微光环 + 细微星芒，零文字标签、零水果背影圆斑！）
    if (specialKind) {
      const aura = this.buildMinimalSpecialAura(specialKind, radius);
      wrap.specialAura = aura;
      wrap.addChild(aura);
    }

    const tex = TextureCache.get(fruitSliceV2TextureKey(fruitId));
    if (tex && tex !== PIXI.Texture.EMPTY) {
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5);
      sp.scale.set(this.getFruitSpriteScale(fruitId, radius, tex));
      wrap.fruitSprite = sp;
      wrap.addChild(sp);
    } else {
      const g = new PIXI.Graphics();
      g.beginFill(fruit?.color ?? 0xffcc66);
      g.drawCircle(0, 0, radius);
      g.endFill();
      wrap.addChild(g);
    }

    wrap.eventMode = 'static';
    wrap.cursor = 'pointer';
    wrap.hitArea = new PIXI.Circle(0, 0, radius * 1.08);
    wrap.on('pointertap', () => this.onFruitTap(wrap));
    return wrap;
  }

  /** 极简特色鲜果微光环（无文字角标，靠柔和暖金/橘红/冰蓝光晕与 2 颗微星辨识） */
  private buildMinimalSpecialAura(kind: FruitSliceSpecialKind, radius: number): PIXI.Container {
    const meta = FRUIT_SLICE_SPECIAL_META[kind];
    const aura = new PIXI.Container();
    const glow = createSoftWarmAuraSprite(radius * 2.55, meta.glowColor, 0.52);
    aura.addChild(glow);

    const g = new PIXI.Graphics();
    g.lineStyle(2.4, meta.ringColor, 0.76);
    for (let i = 0; i < 4; i += 1) {
      const a0 = (Math.PI * 2 * i) / 4;
      const a1 = a0 + 0.72;
      g.moveTo(Math.cos(a0) * (radius + 3), Math.sin(a0) * (radius + 3));
      g.arc(0, 0, radius + 3, a0, a1);
    }
    // 两颗极小四角闪光星芒点缀
    g.lineStyle(0);
    g.beginFill(0xffffff, 0.94);
    for (const ang of [-Math.PI * 0.25, Math.PI * 0.75]) {
      const sx = Math.cos(ang) * (radius + 4);
      const sy = Math.sin(ang) * (radius + 4);
      const rO = 6.5;
      const rI = 2.1;
      g.moveTo(sx, sy - rO);
      g.lineTo(sx + rI, sy - rI);
      g.lineTo(sx + rO, sy);
      g.lineTo(sx + rI, sy + rI);
      g.lineTo(sx, sy + rO);
      g.lineTo(sx - rI, sy + rI);
      g.lineTo(sx - rO, sy);
      g.lineTo(sx - rI, sy - rI);
      g.closePath();
    }
    g.endFill();
    aura.addChild(g);
    return aura;
  }

  private collectStaticFruitBodies(exclude?: FruitSliceNode): FruitSliceNode[] {
    const out = this.staticBodiesScratch;
    out.length = 0;
    for (let i = 0; i < this.fruits.length; i += 1) {
      const f = this.fruits[i]!;
      if (f === exclude || f.destroyed) continue;
      if (f.state === 'fixed' || f.state === 'settled') out.push(f);
    }
    return out;
  }

  /**
   * 还原《消个水果》真实点击掉落手感：
   * - 点击任何 fixed 水果立即解除定身进入真 2D 物理下落（有空隙顺肩滚落草坡进峡谷，被挡则真实碰撞轻弹后卡在凹槽里！）
   * - 点击已卡住的 settled 水果给一次轻巧物理小跳，若下方已腾空则滑走，仍被挡则再轻弹并轻闪下方阻挡果！
   */
  private onFruitTap(node: FruitSliceNode): void {
    if (this.gameOver || node.state === 'enteringPipe' || node.state === 'pipe') return;
    // 仅在第 1/2 步引导高亮点击阶段接管，waitingMatch 期间绝不锁死玩家操作！
    if (this.tutorialStep === 'first' || this.tutorialStep === 'second') {
      this.handleTutorialFruitTap(node);
      return;
    }

    Haptics.light();
    AudioManager.playTileTapSound();
    playElasticSquashPop(
      node,
      1.18,
      0.85,
      0.16,
      (fn) => this.addTransientTicker(fn),
      (fn) => this.removeTransientTicker(fn),
    );
    // 双向配对预告：若点中的水果正匹配管顶水果，管顶那颗鲜果立即欢快轻晃+闪亮呼应「马上双刀连切！」
    const pipeTop = this.pipeStack.length > 0 ? this.pipeStack[this.pipeStack.length - 1] : null;
    if (pipeTop && pipeTop.fruitId === node.fruitId && !pipeTop.node.destroyed) {
      playHappyWobble(
        pipeTop.node,
        0.11,
        0.13,
        0.28,
        (fn) => this.addTransientTicker(fn),
        (fn) => this.removeTransientTicker(fn),
      );
      spawnCrispSparkleBurst(
        this.effectLayer,
        pipeTop.node.x,
        pipeTop.node.y - pipeTop.node.radius * 0.45,
        0xfff4b0,
        3,
        24,
        (fn) => this.addTransientTicker(fn),
        (fn) => this.removeTransientTicker(fn),
      );
    }
    const wasSettled = node.state === 'settled';
    const originX = node.x;
    const originY = node.y;
    const originR = node.radius;

    this.releaseFruit(
      node,
      (Math.random() - 0.5) * 48,
      wasSettled ? -145 : 120,
    );
    // 移走这颗水果后，立即唤醒上方曾经被卡停的 settled 水果，产生顺缝连锁滑落！
    this.wakeSettledFruitsAbove(originX, originY, originR);
  }

  private wakeSettledFruitsAbove(vacatedX: number, vacatedY: number, vacatedR: number): void {
    for (let i = 0; i < this.fruits.length; i += 1) {
      const cand = this.fruits[i]!;
      if (cand.destroyed || cand.state !== 'settled') continue;
      if (cand.y >= vacatedY + 12) continue;
      const dx = Math.abs(cand.x - vacatedX);
      const dy = vacatedY - cand.y;
      if (dx <= (cand.radius + vacatedR) * 2.2 && dy <= (cand.radius + vacatedR) * 4.2) {
        const pullDir = vacatedX >= cand.x ? 1 : -1;
        this.releaseFruit(cand, pullDir * 64, 90);
      }
    }
  }

  private releaseFruit(node: FruitSliceNode, vx = 0, vy = 120): void {
    node.state = 'falling';
    node.vx = vx;
    node.vy = vy;
    node.stableFrames = 0;
    node.eventMode = 'none';
    node.cursor = 'default';
    node.zIndex = 100000 + Math.round(node.y);
  }

  private updateFallingFruit(node: FruitSliceNode, dt: number): void {
    const minX = WALL_PADDING + node.radius;
    const maxX = Game.logicWidth - WALL_PADDING - node.radius;
    const staticBodies = this.collectStaticFruitBodies(node);

    const stepRes = stepCircleFruitPhysics(node, dt, staticBodies, {
      gravity: FRUIT_SLICE_PHYSICS.gravity,
      maxFallSpeed: FRUIT_SLICE_PHYSICS.maxFallSpeed,
      bounce: FRUIT_SLICE_PHYSICS.bounce,
      minX,
      maxX,
      canyonCenterX: this.layout.canyonCenterX,
      rollAccel: BOARD_ROLL_ACCEL,
      rollMaxSpeed: BOARD_ROLL_MAX_SPEED,
      getSlopeYAt: (x) => this.boardSurfaceYAt(x),
    });

    if (this.tryEnterPipe(node)) {
      return;
    }

    if (stepRes.settled) {
      this.settleFruit(node);
      // 柔和脉冲提示下方阻挡它的水果（玩家立刻明白先移走下面就能滚下去！）
      for (const b of stepRes.blockers) {
        this.spawnBlockerHintRing(b.x, b.y, b.radius + 3);
      }
      return;
    }

    // 兜底防穿底
    const geom = this.cliffGeometry;
    const fallThroughY = geom ? geom.surfaceInnerY + node.radius * 2.2 : this.layout.cliffInnerTopY + 120;
    if (node.y + node.radius >= fallThroughY) {
      const dir = node.x < this.layout.canyonCenterX ? 1 : -1;
      node.y = this.boardSurfaceYAt(node.x) ?? ((geom?.surfaceInnerY ?? this.layout.cliffInnerTopY) - node.radius);
      node.vx = dir * BOARD_ROLL_MAX_SPEED * 0.85;
      node.vy = 0;
    }
  }

  private spawnBlockerHintRing(x: number, y: number, radius: number): void {
    const ring = new PIXI.Graphics();
    ring.lineStyle(3.5, 0xfff099, 0.88);
    ring.drawCircle(0, 0, radius);
    ring.position.set(x, y);
    this.effectLayer.addChild(ring);
    let elapsed = 0;
    const tick = (): void => {
      if (ring.destroyed) {
        this.removeTransientTicker(tick);
        return;
      }
      elapsed += Game.ticker.deltaMS / 1000;
      const p = Math.min(1, elapsed / 0.3);
      ring.scale.set(1 + p * 0.18);
      ring.alpha = 1 - p;
      if (p >= 1) {
        this.removeTransientTicker(tick);
        ring.parent?.removeChild(ring);
        ring.destroy();
      }
    };
    this.addTransientTicker(tick);
  }

  private tryEnterPipe(node: FruitSliceNode): boolean {
    const geom = this.cliffGeometry;
    if (!geom) return false;
    const enterPad = node.radius * 0.36;
    const withinGap = node.x > geom.leftInnerX - enterPad && node.x < geom.rightInnerX + enterPad;
    if (!withinGap || node.y + node.radius < geom.surfaceInnerY - node.radius * 0.25) {
      return false;
    }
    this.animateFruitIntoPipe(node, () => {
      this.onFruitLandedInPipe(node, node.fruitId);
    });
    return true;
  }

  private settleFruit(node: FruitSliceNode): void {
    node.state = 'settled';
    node.vx = 0;
    node.vy = 0;
    node.eventMode = 'static';
    node.cursor = 'pointer';
    node.zIndex = Math.round(node.y);
  }

  private animateFruitIntoPipe(node: FruitSliceNode, done: () => void): void {
    node.state = 'enteringPipe';
    node.eventMode = 'none';
    node.cursor = 'default';
    const idx = this.fruits.indexOf(node);
    if (idx >= 0) this.fruits.splice(idx, 1);

    const startX = node.x;
    const startY = node.y;
    const startScale = node.scale.x;
    // 1:1 保持鲜果原尺寸入槽，绝不缩小
    const targetScale = 1;
    const slotIndex = this.pipeStack.length + this.pendingPipeSlots;
    this.pendingPipeSlots += 1;
    const slot = this.pipeSlot(slotIndex);
    node.__pipeSlot = slot;
    const startRot = node.rotation;
    const entryDist = Math.hypot(slot.x - startX, slot.y - startY);
    let elapsed = 0;
    // 随落差动态计算极速顺滑弧线落槽时长（0.10~0.16s），承接斜坡冲量自然坠入槽底
    const duration = Math.max(0.1, Math.min(0.17, entryDist / 2350));
    node.zIndex = 200000;

    const tick = (): void => {
      if (node.destroyed) {
        this.removeTransientTicker(tick);
        this.pendingPipeSlots = Math.max(0, this.pendingPipeSlots - 1);
        return;
      }
      elapsed += Game.ticker.deltaMS / 1000;
      const p = Math.min(elapsed / duration, 1);
      // X 先柔和收束至槽中心，Y 按真实重力加速坠落（告别机械匀速感！）
      const ex = 1 - Math.pow(1 - p, 2.2);
      const ey = p * p * (2.2 - 1.2 * p);
      node.x = startX + (slot.x - startX) * ex;
      node.y = startY + (slot.y - startY) * ey;
      node.scale.set(startScale + (targetScale - startScale) * ex);
      node.rotation = startRot + (slot.rotation - startRot) * ex;
      if (p >= 1) {
        this.removeTransientTicker(tick);
        this.pendingPipeSlots = Math.max(0, this.pendingPipeSlots - 1);
        done();
      }
    };
    this.addTransientTicker(tick);
  }

  private onFruitLandedInPipe(node: FruitSliceNode, fruitId: FruitId): void {
    node.parent?.removeChild(node);
    const top = this.pipeStack.length > 0 ? this.pipeStack[this.pipeStack.length - 1] : null;
    if (top && top.fruitId === fruitId) {
      this.pipeStack.pop();
      const sliceY = top.node.y;
      const sliceX = this.layout.canyonCenterX;
      const specialA = top.specialKind;
      const specialB = node.specialKind;

      top.node.parent?.removeChild(top.node);
      top.node.destroy({ children: true });
      node.destroy({ children: true });

      this.hitStopRemaining = 0.028;
      this.triggerScreenShake(4.2, 0.14);
      this.spawnSliceBurst(fruitId, sliceX, sliceY, false);

      const isGold = specialA === 'gold' || specialB === 'gold';
      const isBomb = specialA === 'bomb' || specialB === 'bomb';
      const isIce = specialA === 'ice' || specialB === 'ice';

      this.addScore(fruitId, { multiplier: isGold ? 2 : 1, tag: isGold ? '鎏金双倍' : undefined });
      AudioManager.playFruitSliceComboSound(this.combo);

      if (isGold) this.triggerGoldFruitBonus(sliceX, sliceY);
      if (isBomb) this.triggerBombFruitBlast(sliceX, sliceY);
      this.advanceFeverCharge(isIce ? 3 : 1, isIce, sliceX, sliceY);

      this.refillIfNeeded();
      this.updateHud();
      return;
    }

    this.pipeStackLayer.addChild(node);
    node.state = 'pipe';
    const stackIndex = this.pipeStack.length;
    const slot = this.pipeSlot(stackIndex);
    // 1:1 保持原始大果尺寸，杜绝入槽变小；落槽瞬时 Q 弹挤压 + 清脆轻响
    node.scale.set(1);
    node.position.set(slot.x, slot.y);
    node.rotation = slot.rotation;
    node.__pipeSlot = slot;
    node.zIndex = 10000 + stackIndex;
    this.pipeStack.push({ node, fruitId, specialKind: node.specialKind });
    // 干爽玻璃管真实落墩重力感：当前水果承重压扁回弹 + 下方紧贴的那颗水果同步受压微颤（零水波纹！）
    playSettleSinkBounce(
      node,
      5,
      1.15,
      0.85,
      0.2,
      (fn) => this.addTransientTicker(fn),
      (fn) => this.removeTransientTicker(fn),
    );
    if (stackIndex > 0) {
      const below = this.pipeStack[stackIndex - 1]?.node;
      if (below && !below.destroyed) {
        playElasticSquashPop(
          below,
          1.09,
          0.91,
          0.18,
          (fn) => this.addTransientTicker(fn),
          (fn) => this.removeTransientTicker(fn),
        );
      }
    }
    AudioManager.playTrayDropSound();
    this.updateHud();

    if (this.pipeStack.length >= FRUIT_SLICE_PHYSICS.pipeCapacity) {
      this.finishRound('pipe_capacity');
    } else {
      this.refillIfNeeded();
    }
  }

  private triggerGoldFruitBonus(x: number, y: number): void {
    if (this.goldCoinsEarnedThisRound >= FRUIT_SLICE_GOLD_COIN_CAP_PER_ROUND) return;
    const want = Math.min(
      FRUIT_SLICE_GOLD_COINS_PER_SLICE,
      FRUIT_SLICE_GOLD_COIN_CAP_PER_ROUND - this.goldCoinsEarnedThisRound,
    );
    const grant = grantFruitSliceInRoundGoldCoins(want);
    if (grant <= 0) return;
    this.goldCoinsEarnedThisRound += grant;
    spawnCrispSparkleBurst(
      this.effectLayer,
      x,
      y,
      0xffe46b,
      5,
      46,
      (fn) => this.addTransientTicker(fn),
      (fn) => this.removeTransientTicker(fn),
    );
    spawnFlyingCoinsToTarget(
      this.textEffectLayer,
      x,
      y,
      this.layout.coinX,
      this.layout.coinY,
      Math.min(4, Math.max(2, grant)),
      (idx) => {
        if (idx === 0) {
          AudioManager.playCoinSparkleSound();
          this.showTopCoinGainPopup(grant);
        }
        this.bumpTopCoin();
      },
      (fn) => this.addTransientTicker(fn),
      (fn) => this.removeTransientTicker(fn),
    );
  }

  private triggerBombFruitBlast(x: number, y: number): void {
    // 炸弹果复用果切专属手绘高质感橘金刀气波 + 清透星芒，不叠加脏边泥浆贴图
    spawnPainterlySliceVfx(
      this.effectLayer,
      this.vfxFrames,
      x,
      y,
      0xff6b35,
      6,
      true,
      (fn) => this.addTransientTicker(fn),
      (fn) => this.removeTransientTicker(fn),
    );
    spawnCrispSparkleBurst(
      this.effectLayer,
      x,
      y,
      0xffc45c,
      6,
      64,
      (fn) => this.addTransientTicker(fn),
      (fn) => this.removeTransientTicker(fn),
    );
    AudioManager.playCrateSmashSound();
    this.triggerScreenShake(7.2, 0.18);
    const victim = this.pipeStack.pop();
    if (!victim) return;
    const vx = victim.node.x;
    const vy = victim.node.y;
    victim.node.parent?.removeChild(victim.node);
    victim.node.destroy({ children: true });
    this.spawnSliceBurst(victim.fruitId, vx, vy, false);
    this.addScore(victim.fruitId, { multiplier: 1, tag: '爆汁连消', countCombo: false });
  }

  private advanceFeverCharge(amount: number, isIceBoost: boolean, fxX: number, fxY: number): void {
    if (isIceBoost) {
      spawnIceShatterFx(
        this.effectLayer,
        fxX,
        fxY,
        152,
        (fn) => this.addTransientTicker(fn),
        (fn) => this.removeTransientTicker(fn),
      );
      AudioManager.playIceCrackSound();
      spawnArtCalloutBanner(
        this.textEffectLayer,
        fxX,
        Math.max(196, fxY - 56),
        'calloutIceBreak',
        { subText: '必杀蓄力 +3!', targetWidth: 186, auraColor: 0x62e6ff, durationSec: 0.9 },
        (fn) => this.addTransientTicker(fn),
        (fn) => this.removeTransientTicker(fn),
      );
    }
    this.feverCharge = Math.min(FRUIT_SLICE_FEVER_CHARGE_MAX, this.feverCharge + amount);
    this.renderBasketFeverStars();
    if (this.feverCharge >= FRUIT_SLICE_FEVER_CHARGE_MAX && !this.feverTriggerBusy) {
      this.feverTriggerBusy = true;
      const t = this.trackTimer(setTimeout(() => {
        this.finishTimer(t);
        this.triggerAutoFeverMegaSlash();
      }, 170));
    }
  }

  private triggerAutoFeverMegaSlash(): void {
    this.feverTriggerBusy = false;
    if (this.gameOver) return;
    this.feverCharge = 0;
    this.renderBasketFeverStars();

    const L = this.layout;
    this.hitStopRemaining = 0.048;
    this.triggerScreenShake(8.5, 0.22);
    Haptics.medium();
    AudioManager.playFeverSlashSound();
    spawnArtCalloutBanner(
      this.textEffectLayer,
      Game.logicWidth / 2,
      this.layout.cliffOuterTopY - 82,
      'calloutFeverSlash',
      { targetWidth: 286, withConfetti: true, auraColor: 0xff8b24, durationSec: 1.05 },
      (fn) => this.addTransientTicker(fn),
      (fn) => this.removeTransientTicker(fn),
    );

    spawnFeverSweepWave(
      this.effectLayer,
      this.vfxFrames,
      L.canyonCenterX,
      L.basketCenterY - 24,
      L.cliffInnerTopY - 30,
      (fn) => this.addTransientTicker(fn),
      (fn) => this.removeTransientTicker(fn),
    );

    let cleared = 0;
    while (cleared < 2 && this.pipeStack.length > 0) {
      const victim = this.pipeStack.pop()!;
      const vx = victim.node.x;
      const vy = victim.node.y;
      victim.node.parent?.removeChild(victim.node);
      victim.node.destroy({ children: true });
      this.spawnSliceBurst(victim.fruitId, vx, vy, true);
      this.addScore(victim.fruitId, { multiplier: 2, tag: '必杀横斩', countCombo: false });
      cleared += 1;
    }

    if (cleared < 2) {
      const bottomTargets = this.fruits
        .filter((n) => n.state === 'fixed' || n.state === 'settled')
        .sort((a, b) => b.y - a.y);
      for (const target of bottomTargets) {
        if (cleared >= 2) break;
        const idx = this.fruits.indexOf(target);
        if (idx >= 0) this.fruits.splice(idx, 1);
        const tx = target.x;
        const ty = target.y;
        const tr = target.radius;
        target.parent?.removeChild(target);
        target.destroy({ children: true });
        this.spawnSliceBurst(target.fruitId, tx, ty, true);
        this.addScore(target.fruitId, { multiplier: 2, tag: '必杀横斩', countCombo: false });
        this.wakeSettledFruitsAbove(tx, ty, tr);
        cleared += 1;
      }
    }

    this.refillIfNeeded();
    this.updateHud();
  }

  private addScore(
    fruitId: FruitId,
    opts?: { multiplier?: number; tag?: string; countCombo?: boolean },
  ): void {
    const countCombo = opts?.countCombo ?? true;
    const multiplier = opts?.multiplier ?? 1;
    if (countCombo) {
      const now = Date.now();
      if (now - this.lastComboAt <= FRUIT_SLICE_COMBO_WINDOW_MS) {
        this.combo += 1;
      } else {
        this.combo = 1;
      }
      this.lastComboAt = now;
      this.matchCountThisRound += 1;
      this.maxComboThisRound = Math.max(this.maxComboThisRound, this.combo);
    }

    const unlocked = getUnlockedFruitIds().has(fruitId);
    const comboBonus = Math.min(
      FRUIT_SLICE_COMBO_BONUS_MAX,
      Math.max(0, this.combo - 1) * FRUIT_SLICE_COMBO_BONUS_STEP,
    );
    const baseGain = FRUIT_SLICE_BASE_SCORE
      + (unlocked ? FRUIT_SLICE_UNLOCKED_BONUS : 0)
      + getFruitSliceStageBonus(fruitId, this.score)
      + comboBonus;
    const reviveFeverActive = this.reviveFeverRemainingSec > 0;
    const effectiveMul = multiplier * (reviveFeverActive ? 2 : 1);
    const gain = Math.round(baseGain * effectiveMul);
    this.score += gain;

    const popupX = this.layout.canyonCenterX;
    const popupY = this.pipeStackY(Math.max(0, this.pipeStack.length)) - 26;
    const tagText = reviveFeverActive
      ? (opts?.tag?.includes('鎏金') ? '鎏金四倍!' : '狂热双倍!')
      : (opts?.tag ?? (unlocked ? '图鉴加成' : undefined));
    this.spawnScoreGain(gain, popupX, popupY, tagText);
    if (countCombo && this.combo >= 2) {
      this.spawnComboBanner(this.combo, Math.max(120, popupX - 154), popupY - 12);
    }
    this.checkStageChange();
    this.checkMilestones();
    this.onTutorialScoreAdded();
  }

  private checkStageChange(): void {
    const nextStage = getFruitSliceStageIndex(this.score);
    if (nextStage > this.currentStageIndex) {
      const prevIndex = this.currentStageIndex;
      this.currentStageIndex = nextStage;
      const stage = FRUIT_SLICE_STAGES[nextStage]!;
      const prevUnion = new Set(FRUIT_SLICE_STAGES.slice(0, prevIndex + 1).flatMap((s) => s.fruitIds));
      const newFruitIds = stage.fruitIds.filter((id) => !prevUnion.has(id));
      this.enqueueGoalCelebration({ kind: 'newFruits', stageLabel: stage.label, fruitIds: newFruitIds });
      this.refillIfNeeded(true);
    }
  }

  private checkMilestones(): void {
    while (
      this.nextMilestoneIndex < FRUIT_SLICE_MILESTONES.length
      && this.score >= FRUIT_SLICE_MILESTONES[this.nextMilestoneIndex]!
    ) {
      const milestone = FRUIT_SLICE_MILESTONES[this.nextMilestoneIndex]!;
      this.nextMilestoneIndex += 1;
      this.maxMilestoneThisRound = Math.max(this.maxMilestoneThisRound, milestone);
      analytics.track('fruit_slice_milestone', {
        mode: 'fruit_slice',
        milestone_score: milestone,
        score: this.score,
        duration_ms: this.roundStartTs > 0 ? Date.now() - this.roundStartTs : 0,
      });
      this.enqueueGoalCelebration({ kind: 'milestone', points: milestone });
      AudioManager.playBadgeUnlockSound();
    }
  }

  private refillIfNeeded(force = false): void {
    const activeNodes = this.fruits.filter((node) => node.state === 'fixed' || node.state === 'settled');
    const activeCount = activeNodes.length;
    const targetCount = this.layout.fruitTargetCount;
    if (!force && activeCount > targetCount * 0.72) return;

    const L = this.layout;
    const shouldForceDrop = activeCount < REFILL_MIN_ACTIVE_FRUITS;
    const shiftRows = this.compactFruitsDown(shouldForceDrop ? 1 : 0);
    if (shiftRows > 0) this.gridWarningArmed = true;

    const need = Math.min(Math.max(0, targetCount - this.fruits.length), Math.max(10, shiftRows * 7));
    if (need <= 0) return;

    const activeIds = getFruitSliceActiveFruitIds(this.score);
    const pipeTopId = this.pipeStack.length > 0 ? this.pipeStack[this.pipeStack.length - 1]!.fruitId : null;
    const bottomIds = this.getBottomFruitRow(activeNodes).map((n) => n.fruitId);
    const refillIds = pickBalancedRefillIds(need, activeIds, pipeTopId, bottomIds);

    const W = L.width;
    const padX = L.fruitSidePad;
    const placedNodes: FruitSliceNode[] = [];
    for (let i = 0; i < need; i += 1) {
      const fruitId = refillIds[i] ?? activeIds[Math.floor(Math.random() * activeIds.length)]!;
      const radius = this.getFruitRadius(fruitId);
      let spot: { x: number; y: number } | null = null;
      for (let attempt = 0; attempt < 30; attempt += 1) {
        const x = padX + Math.random() * (W - padX * 2);
        const minY = Math.max(L.fruitTopY, L.backBtnY + radius + 22);
        const maxY = Math.min(getSkyFruitMaxYAtX(L, x), minY + 250);
        if (maxY < minY) continue;
        const y = minY + Math.random() * Math.max(24, maxY - minY);
        if (this.isSkySpotFree(x, y, radius, placedNodes)) {
          spot = { x, y };
          break;
        }
      }
      if (!spot) continue;
      const specialKind = rollSpecialFruitKind(this.score);
      const node = this.createFruitNode(fruitId, radius, specialKind);
      node.position.set(spot.x, spot.y - 36);
      node.__slideTo = spot.y;
      node.rotation = (Math.random() - 0.5) * 0.45;
      this.fruitLayer.addChild(node);
      this.fruits.push(node);
      placedNodes.push(node);
    }
    this.refreshFruitDepth();
  }

  private compactFruitsDown(minRows = 0): number {
    if (this.fruits.length === 0) return 0;
    const L = this.layout;
    let lowestBottom = -Infinity;
    for (const node of this.fruits) {
      if (node.state !== 'fixed' && node.state !== 'settled') continue;
      const bottom = (node.__slideTo ?? node.y) + node.radius;
      if (bottom > lowestBottom) lowestBottom = bottom;
    }
    if (!Number.isFinite(lowestBottom)) return 0;
    const step = 76;
    const roomRows = Math.max(0, Math.floor((L.cliffOuterTopY - 40 - lowestBottom) / step));
    const rows = Math.max(roomRows, minRows);
    if (rows <= 0) return 0;
    const shift = rows * step;
    for (const node of this.fruits) {
      if (node.state !== 'fixed' && node.state !== 'settled') continue;
      node.__slideTo = (node.__slideTo ?? node.y) + shift;
    }
    return rows;
  }

  private updateSlidingFruit(node: FruitSliceNode, dt: number): void {
    const target = node.__slideTo;
    if (target === undefined) return;
    const dy = target - node.y;
    if (Math.abs(dy) < 0.6) {
      node.y = target;
      node.__slideTo = undefined;
      return;
    }
    node.y += dy * Math.min(1, dt * 10);
  }

  private getFruitRadius(fruitId: FruitId): number {
    const cached = this.fruitRadiusById.get(fruitId);
    if (cached !== undefined) return cached;
    let hash = 0;
    for (let i = 0; i < fruitId.length; i += 1) {
      hash = (hash * 31 + fruitId.charCodeAt(i)) >>> 0;
    }
    const span = this.layout.fruitMaxRadius - this.layout.fruitMinRadius;
    const radius = this.layout.fruitMinRadius + (hash % Math.max(1, span + 1));
    this.fruitRadiusById.set(fruitId, radius);
    return radius;
  }

  private getFruitSpriteScale(fruitId: FruitId, radius: number, tex: PIXI.Texture): number {
    const base = (radius * 2.24) / Math.max(1, Math.max(tex.width, tex.height));
    return base * (FRUIT_SLICE_VISUAL_SCALE[fruitId] ?? 1);
  }

  private setFruitNodeVisual(node: FruitSliceNode, fruitId: FruitId): void {
    node.fruitId = fruitId;
    node.radius = this.getFruitRadius(fruitId);
    node.hitArea = new PIXI.Circle(0, 0, node.radius * 1.08);
    const tex = TextureCache.get(fruitSliceV2TextureKey(fruitId));
    if (tex && tex !== PIXI.Texture.EMPTY && node.fruitSprite) {
      node.fruitSprite.texture = tex;
      node.fruitSprite.scale.set(this.getFruitSpriteScale(fruitId, node.radius, tex));
    }
  }

  private isTutorialActive(): boolean {
    return this.tutorialStep !== 'idle' && this.tutorialStep !== 'done';
  }

  /** 物理几何校验：判断这颗水果正下方及下落通道是否无任何其他静止水果阻挡（杜绝引导指到卡死果！） */
  private isFruitClearBelow(node: FruitSliceNode, ignore?: FruitSliceNode): boolean {
    if (node.destroyed || node.state !== 'fixed') return false;
    for (let i = 0; i < this.fruits.length; i += 1) {
      const other = this.fruits[i]!;
      if (other === node || other === ignore || other.destroyed) continue;
      if (other.state !== 'fixed' && other.state !== 'settled') continue;
      if (other.y <= node.y - 6) continue;
      // 严苛碰撞通道检测（0.98 倍双半径之和），确保垂直下落绝不会擦肩卡死
      const minClearDx = (node.radius + other.radius) * 0.98;
      if (Math.abs(other.x - node.x) < minClearDx) {
        return false;
      }
    }
    return true;
  }

  private handleTutorialFruitTap(node: FruitSliceNode): void {
    if (node !== this.tutorialTarget || (this.tutorialStep !== 'first' && this.tutorialStep !== 'second')) {
      this.pulseTutorialTarget();
      return;
    }
    Haptics.light();
    AudioManager.playScoopSound();
    const pullVx = (this.layout.canyonCenterX - node.x) * 0.14;
    this.releaseFruit(node, pullVx, 180);
    if (this.tutorialStep === 'first') {
      const firstFruitId = node.fruitId;
      this.tutorialStep = 'second';
      let second = this.tutorialTargets[1] ?? null;
      // 二次校验：第 2 颗目标果在当前局面下必须依旧无遮挡可自由掉落；否则现场从底排露面果里挑 1 颗替换！
      if (!second || second.destroyed || second.state !== 'fixed' || !this.isFruitClearBelow(second, node)) {
        const clearCandidates = this.fruits
          .filter((n) => n !== node && this.isFruitClearBelow(n, node))
          .sort((a, b) => b.y - a.y);
        second = clearCandidates.find((n) => n.fruitId === firstFruitId) ?? clearCandidates[0] ?? null;
        if (second && second.fruitId !== firstFruitId) {
          this.setFruitNodeVisual(second, firstFruitId);
        }
      }
      if (!second) {
        // 兜底防死锁：极端局面找不到可落第 2 果直接放行
        this.completeTutorial();
        return;
      }
      this.tutorialTarget = second;
      this.scheduleTutorial(() => {
        if (this.tutorialStep === 'second' && this.tutorialTarget && this.tutorialTarget.state === 'fixed') {
          this.showTutorialFruitStep(this.tutorialTarget, '再点同款鲜果，相撞即切消！');
        } else if (this.tutorialStep === 'second') {
          this.completeTutorial();
        }
      }, 280);
      return;
    }
    // 两颗底排可掉落同款鲜果均已派出：立刻撤去暗罩并加 3.2s 防卡死看门狗！
    this.tutorialStep = 'waitingMatch';
    this.tutorialTarget = null;
    this.tutorialGuideOverlay.hide();
    this.scheduleTutorial(() => {
      if (this.tutorialStep === 'waitingMatch') {
        this.completeTutorial();
      }
    }, 3200);
  }

  private startTutorialIfNeeded(): void {
    if (this.isTutorialActive() || this.tutorialStep === 'done' || isFruitSliceTutorialDone()) return;
    // 严格只从「下方完全无阻挡、点击必能顺坡滚进切果槽」的底排露面鲜果中挑选 2 颗！
    const clearBottomFruits = this.fruits
      .filter((n) => this.isFruitClearBelow(n))
      .sort((a, b) => b.y - a.y);
    if (clearBottomFruits.length < 2) return;

    const groups = new Map<FruitId, FruitSliceNode[]>();
    for (const n of clearBottomFruits) {
      const g = groups.get(n.fruitId) ?? [];
      g.push(n);
      groups.set(n.fruitId, g);
    }
    let pair: [FruitSliceNode, FruitSliceNode] | null = null;
    for (const g of groups.values()) {
      if (g.length >= 2) {
        pair = [g[0]!, g[1]!];
        break;
      }
    }
    if (!pair) {
      // 若底排露面果恰好无重样，自动把第 2 颗底排露面果换为与第 1 颗同款，100% 保证首局 2 下必成对切消！
      pair = [clearBottomFruits[0]!, clearBottomFruits[1]!];
      this.setFruitNodeVisual(pair[1], pair[0].fruitId);
    }
    this.tutorialTargets = pair;
    this.tutorialStep = 'first';
    this.tutorialTarget = pair[0];
    this.showTutorialFruitStep(pair[0], '点下方鲜果，滑进切果槽');
  }

  private showTutorialFruitStep(target: FruitSliceNode, message: string): void {
    if (target.destroyed || !target.parent) return;
    this.tutorialTarget = target;
    this.tutorialGuideOverlay.setCaption(message);
    this.tutorialGuideOverlay.setHandFacing('down');
    this.tutorialGuideOverlay.enableTapCatcher(null);
    this.tutorialGuideOverlay.setHighlight({ kind: 'circle', cx: target.x, cy: target.y, r: target.radius + 14 });
    this.tutorialGuideOverlay.setHandTexture(TextureCache.get('fruit_slice_ui_tutorial_hand'));
    this.tutorialGuideOverlay.show();
  }

  private pulseTutorialTarget(): void {
    if (!this.tutorialTarget) return;
    this.showTutorialFruitStep(
      this.tutorialTarget,
      this.tutorialStep === 'second' ? '点高亮的同款鲜果' : '先点高亮的下方鲜果',
    );
  }

  private onTutorialScoreAdded(): void {
    if (this.tutorialStep !== 'waitingMatch') return;
    this.completeTutorial();
    // 非阻塞轻提示：不锁屏，立刻让玩家继续连切！
    this.spawnCenterBanner('连切满 5 次，自动触发必杀横斩！');
  }

  private completeTutorial(): void {
    if (this.tutorialStep === 'done' || this.tutorialStep === 'idle') return;
    markFruitSliceTutorialDone();
    this.tutorialStep = 'done';
    this.tutorialTargets = [];
    this.tutorialTarget = null;
    this.hideTutorialOverlay();
  }

  private scheduleTutorial(callback: () => void, delayMs: number): void {
    const timer = setTimeout(() => {
      const idx = this.tutorialTimers.indexOf(timer);
      if (idx >= 0) this.tutorialTimers.splice(idx, 1);
      callback();
    }, delayMs);
    this.tutorialTimers.push(timer);
  }

  private hideTutorialOverlay(): void {
    while (this.tutorialTimers.length > 0) {
      const timer = this.tutorialTimers.pop();
      if (timer !== undefined) clearTimeout(timer);
    }
    this.tutorialGuideOverlay.hide();
    this.tutorialTargets = [];
    this.tutorialTarget = null;
    if (this.tutorialStep !== 'done') this.tutorialStep = 'idle';
  }

  private finishRound(failReason: FruitSliceFailReason): void {
    if (this.gameOver) return;
    this.dismissGoalCelebration(true);
    this.gameOver = true;
    this.displayedScore = this.score;
    this.updateHud();
    if (!this.reviveUsed) {
      this.showReviveChoiceOverlay();
      return;
    }
    this.showFinalEndOverlay(false, failReason);
  }

  private showFinalEndOverlay(markReviveUnavailable = false, failReason: FruitSliceFailReason = 'pipe_capacity'): void {
    if (markReviveUnavailable) {
      this.reviveUsed = true;
      failReason = 'abandon_revive';
    }
    if (this.score > 0) recordDailySideModePlay();
    if (this.score >= 80) {
      const ticketRes = recordCrossModeClearForWorldTicket('fruit_slice');
      if (ticketRes.grantedTicket) {
        this.spawnCenterBanner('跨玩法满3局 · 获赠「环球机票」×1！');
      }
    }
    this.lastCoinReward = settleFruitSliceCoinReward(this.score, this.roundInitialScore);
    const isNewBest = this.score > 0 ? recordFruitSliceRun(this.score) : false;
    this.bestScore = getFruitSliceBestScore();
    this.updateHud();
    if (this.lastCoinReward.firstRunStarTokens > 0) {
      this.spawnCenterBanner(`每日首局果切 · 额外获赠 +${this.lastCoinReward.firstRunCoins}币 +${this.lastCoinReward.firstRunStarTokens}星光果徽！`);
    }
    analytics.track('fruit_slice_end', {
      mode: 'fruit_slice',
      score: this.score,
      duration_ms: this.roundStartTs > 0 ? Date.now() - this.roundStartTs : 0,
      fail_reason: failReason,
      start_source: this.roundStartSource,
      initial_score: this.roundInitialScore,
      match_count: this.matchCountThisRound,
      max_combo: this.maxComboThisRound,
      revive_used: this.reviveUsed,
      eliminate_tool_count: this.fruitToolUsesThisRound.eliminate,
      shuffle_tool_count: this.fruitToolUsesThisRound.shuffle,
      max_milestone_score: this.maxMilestoneThisRound,
      coin_reward: this.lastCoinReward.totalCoins,
      is_new_best: isNewBest,
    });
    submitFruitBestRankIfNeeded(isNewBest);
    if (isNewBest) {
      AudioManager.playGrandVictorySound();
    } else if (this.lastCoinReward.totalCoins > 0) {
      AudioManager.playLevelWinSound();
    } else if (!markReviveUnavailable) {
      AudioManager.playLevelFailSound();
    }
    if (this.lastCoinReward.totalCoins > 0) {
      this.showCoinRewardOverlay(this.lastCoinReward, isNewBest);
      return;
    }
    this.showEndOverlay(isNewBest);
  }

  private showReviveChoiceOverlay(): void {
    this.hideEndOverlay();
    AudioManager.playLevelFailSound();
    const netScore = Math.max(0, this.score - this.roundInitialScore);
    trackAdEntryShow(
      { scene: 'fruit_slice_revive', extra: { score: this.score } },
      FRUIT_SLICE_REWARDED_AD_UNIT_ID,
    );
    const modal = buildReviveModal({
      score: this.score,
      coinProgressHint: this.getFruitSliceCoinProgressHint(netScore),
      onRevive: () => {
        AudioManager.playButtonSound();
        void this.reviveFromFailByAd();
      },
      onAbandon: () => {
        AudioManager.playButtonSound();
        this.showFinalEndOverlay(true);
      },
    });
    this.overlayLayer.addChild(modal);
    this.endOverlay = modal;
  }

  private showEndOverlay(isNewBest: boolean): void {
    this.hideEndOverlay();
    const baseCoins = this.lastCoinReward?.totalCoins ?? 0;
    const clearDoubleStatus = getDailyClearDoubleStatus();
    const allowDouble = baseCoins > 0 && clearDoubleStatus.remaining > 0;
    if (allowDouble) {
      trackAdEntryShow(
        {
          scene: 'fruit_slice_clear_double',
          extra: { score: this.score, base_coins: baseCoins, cap_remaining: clearDoubleStatus.remaining },
        },
        FRUIT_SLICE_REWARDED_AD_UNIT_ID,
      );
    }
    const modal = buildSettlementModal({
      isNewBest,
      score: this.score,
      bestScore: this.bestScore,
      maxCombo: this.maxComboThisRound,
      matchCount: this.matchCountThisRound,
      coinsEarned: baseCoins,
      doubleCoinsOffer: allowDouble
        ? {
            baseCoins,
            extraCoins: baseCoins,
            bonusStarTokens: 0,
            onWatchDouble: async () => {
              if (this.reviveAdBusy) return false;
              if (getDailyClearDoubleStatus().remaining <= 0) {
                this.spawnCenterBanner('今日双倍领赏次数已用完');
                return false;
              }
              this.reviveAdBusy = true;
              try {
                const res = await showRewardedAd(
                  {
                    scene: 'fruit_slice_clear_double',
                    extra: { score: this.score, extra_coins: baseCoins },
                  },
                  FRUIT_SLICE_REWARDED_AD_UNIT_ID,
                );
                if (res === 'completed' || res === 'unavailable') {
                  if (res === 'unavailable') {
                    recordDailyAdMilestoneView();
                  }
                  const quota = consumeDailyClearDoubleUse();
                  if (!quota.ok) {
                    this.spawnCenterBanner('今日双倍领赏次数已用完');
                    return false;
                  }
                  addCoins(baseCoins);
                  AudioManager.playCoinSparkleSound();
                  this.bumpTopCoin();
                  this.showTopCoinGainPopup(baseCoins);
                  this.spawnCenterBanner(`双倍赏金！额外 +${baseCoins} 金币`);
                  return true;
                }
                if (res === 'skipped') {
                  this.spawnCenterBanner('看完视频即可领双倍赏金');
                } else {
                  this.spawnCenterBanner('视频暂不可用，请稍后再试');
                }
                return false;
              } finally {
                this.reviveAdBusy = false;
              }
            },
          }
        : null,
      onRetry: () => {
        AudioManager.playButtonSound();
        this.showStartChoiceOrStartRound('retry');
      },
      onHome: () => {
        AudioManager.playButtonSound();
        SceneManager.switchTo('home');
        void tryShowGentleInterstitial({ scene: 'fruit_slice_back_home', extra: { score: this.score } });
      },
      onLeaderboard: () => {
        AudioManager.playButtonSound();
        this.hideEndOverlay();
        openLeaderboard(RANK_BOARD_FRUIT);
      },
      onShare: isNewBest
        ? () => {
            AudioManager.playButtonSound();
            if (!shareGame({
              title: `夜师傅化身切果大厨！我刚一刀连切 ${this.score} 分，谁敢来破纪录？`,
              imageUrl: 'subpackages/fruit_slice/assets/images/fruit_slice/fruit_slice_share_card.jpg',
              query: 'from=share&entry=fruit_slice_record',
            })) {
              this.spawnCenterBanner('请在微信中分享战绩');
            }
          }
        : undefined,
    });
    this.overlayLayer.addChild(modal);
    this.endOverlay = modal;
  }

  private showCoinRewardOverlay(reward: FruitSliceCoinRewardResult, isNewBest: boolean): void {
    this.hideEndOverlay();
    const W = Game.logicWidth;
    const H = Game.logicHeight;
    const centerX = W / 2;
    const centerY = H * 0.42;

    const root = new PIXI.Container();
    root.eventMode = 'static';
    root.cursor = 'pointer';
    const bleedX = Math.ceil(Math.max(0, Game.stageOffsetX) / Math.max(0.01, Game.scale)) + 24;
    root.hitArea = new PIXI.Rectangle(-bleedX, 0, W + bleedX * 2, H);

    root.addChild(createFullBleedDim(0.74, 0x160d06));

    const burstRoot = new PIXI.Container();
    burstRoot.position.set(centerX, centerY);
    root.addChild(burstRoot);
    const rays = new PIXI.Container();
    const raysTex = getStorybookModalV2Tex('stageRaysGold');
    if (raysTex) {
      const rsp = new PIXI.Sprite(raysTex);
      rsp.anchor.set(0.5);
      rsp.width = 480;
      rsp.height = 480;
      rsp.alpha = 0.78;
      rsp.blendMode = PIXI.BLEND_MODES.ADD;
      rays.addChild(rsp);
    }
    const softAura = createSoftWarmAuraSprite(340, 0xffe066, 0.56);
    burstRoot.addChild(softAura, rays);

    const ribbonTex = getStorybookModalV2Tex('ribbonV3');
    if (ribbonTex) {
      const rib = new PIXI.Sprite(ribbonTex);
      rib.anchor.set(0.5);
      rib.scale.set(Math.min(460, W * 0.72) / Math.max(1, ribbonTex.width));
      rib.position.set(centerX, centerY - 190);
      root.addChild(rib);
    }

    const title = new PIXI.Text('战绩金币入账', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 40,
      fill: 0xfff06a,
      fontWeight: '900',
      stroke: 0x6d2a10,
      strokeThickness: 7.5,
      lineJoin: 'round',
    });
    title.anchor.set(0.5);
    title.position.set(centerX, centerY - 196);
    title.resolution = 2;
    root.addChild(title);

    const coin = createCoinIcon(100);
    coin.position.set(centerX, centerY);
    root.addChild(coin);

    const amount = new PIXI.Text(`+${reward.totalCoins}`, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 72,
      fill: 0xffd84a,
      fontWeight: '900',
      stroke: 0x6d2a10,
      strokeThickness: 9,
      lineJoin: 'round',
    });
    amount.anchor.set(0.5);
    amount.position.set(centerX, centerY + 136);
    amount.resolution = 2;
    root.addChild(amount);

    if (reward.firstRunStarTokens > 0) {
      const tokenNote = new PIXI.Text(`每日首局额外赠 +${reward.firstRunStarTokens} 星光果徽`, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 22,
        fill: 0xffe88c,
        fontWeight: '900',
        stroke: 0x5c2410,
        strokeThickness: 5,
        lineJoin: 'round',
      });
      tokenNote.anchor.set(0.5);
      tokenNote.position.set(centerX, centerY + 194);
      tokenNote.resolution = 2;
      root.addChild(tokenNote);
    }

    const closeHint = new PIXI.Text('点击任意处查看战绩', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 23,
      fill: 0xfdf1d4,
      fontWeight: '800',
      stroke: 0x3b2316,
      strokeThickness: 4,
    });
    closeHint.anchor.set(0.5);
    closeHint.position.set(centerX, H * 0.76);
    closeHint.resolution = 2;
    root.addChild(closeHint);

    let elapsed = 0;
    let closing = false;
    coin.scale.set(0);
    const tick = (delta: number): void => {
      if (closing || root.destroyed) {
        this.removeTransientTicker(tick);
        return;
      }
      elapsed += delta / 60;
      rays.rotation += delta * 0.012;
      const settle = 1 - Math.pow(1 - Math.min(1, elapsed * 4), 3);
      coin.scale.set(0.82 * settle + Math.sin(elapsed * 4.6) * 0.05 * settle);
      closeHint.alpha = 0.6 + Math.sin(elapsed * 4.2) * 0.4;
    };
    this.addTransientTicker(tick);

    root.on('pointertap', () => {
      if (closing) return;
      closing = true;
      this.removeTransientTicker(tick);
      AudioManager.playButtonSound();
      this.bumpTopCoin();
      this.hideEndOverlay();
      this.showEndOverlay(isNewBest);
    });

    this.overlayLayer.addChild(root);
    this.endOverlay = root;
  }

  private getFruitSliceCoinProgressHint(netScore: number): string {
    const remainingCap = getRemainingFruitSliceDailyCoins();
    if (remainingCap <= 0) {
      return '5秒双倍狂热 · 冲刺历史最高纪录！';
    }
    const current = fruitSliceCoinsForScore(netScore);
    const next = nextFruitSliceCoinTier(netScore);
    if (!current && next) {
      const gap = Math.max(1, next.minScore - netScore);
      const gain = Math.min(next.coins, remainingCap);
      return `只差 ${gap} 分即可升档领 +${gain} 金币！`;
    }
    if (current && next) {
      const curCoins = Math.min(current.coins, remainingCap);
      const nextCoins = Math.min(next.coins, remainingCap);
      if (nextCoins <= curCoins) {
        return `已锁定今日全部 ${curCoins} 金币 · 5秒双倍冲新纪录！`;
      }
      const gap = Math.max(1, next.minScore - netScore);
      const deltaCoins = nextCoins - curCoins;
      return `只差 ${gap} 分即可升档多拿 +${deltaCoins} 金币！`;
    }
    if (current) {
      return `已锁定最高档 ${Math.min(current.coins, remainingCap)} 金币 · 5秒双倍冲榜！`;
    }
    return '只差 300 分即可解锁金币档位！';
  }

  private async reviveFromFailByAd(): Promise<void> {
    if (this.reviveUsed || this.reviveAdBusy) return;
    this.reviveAdBusy = true;
    try {
      const result = await showRewardedAd({
        scene: 'fruit_slice_revive',
        extra: { score: this.score },
      }, FRUIT_SLICE_REWARDED_AD_UNIT_ID);
      if (result !== 'completed' && result !== 'unavailable') {
        this.spawnCenterBanner(result === 'skipped' ? '看完视频后才能复活' : '视频暂不可用');
        return;
      }
      if (result === 'unavailable') {
        recordDailyAdMilestoneView();
      }
      analytics.track('fruit_slice_revive', { mode: 'fruit_slice', score: this.score, result });
      this.reviveUsed = true;
      this.gameOver = false;
      this.warningLine.alpha = 0;
      this.gridWarningLine.alpha = 0;
      this.warningOverflowT = 0;
      this.gridWarningOverflowT = 0;
      this.hideEndOverlay();
      for (const entry of this.pipeStack) {
        this.spawnSliceBurst(entry.fruitId, entry.node.x, entry.node.y, true);
        entry.node.parent?.removeChild(entry.node);
        entry.node.destroy({ children: true });
      }
      this.pipeStack.length = 0;
      // 复活双倍救场核心爽点：清空管道 + 5 秒狂热双倍分！
      this.reviveFeverRemainingSec = 5.0;
      this.reviveFeverHudText.visible = true;
      this.reviveFeverHudText.text = '⚡ 狂热双倍分 5.0s';
      AudioManager.playReviveComebackSound();
      this.updateHud();
      this.spawnCenterBanner('满血复活 · 5秒双倍狂热!');
    } finally {
      this.reviveAdBusy = false;
    }
  }

  private hideEndOverlay(): void {
    if (!this.endOverlay) return;
    this.endOverlay.parent?.removeChild(this.endOverlay);
    this.endOverlay.destroy({ children: true });
    this.endOverlay = null;
  }

  private spawnSliceBurst(fruitId: FruitId, x: number, y: number, isMegaFever = false): void {
    const fruitColor = FRUIT_MAP[fruitId]?.color ?? 0xffcc66;
    Haptics.medium();

    // 编织果篮弹性接果小弹跳！
    this.pulseBasketBounce(isMegaFever ? 0.18 : 0.1);

    const wholeTex = TextureCache.get(fruitSliceV2TextureKey(fruitId));
    spawnHalfSplitFruit(
      this.effectLayer,
      wholeTex,
      fruitColor,
      x,
      y,
      this.layout.pipeFruitRadius * 2.15,
      (fn) => this.addTransientTicker(fn),
      (fn) => this.removeTransientTicker(fn),
    );

    const bladePalette = getFruitBladePalette(getEquippedFruitBladeId());
    const bladeStar = getEquippedFruitBladeStar();
    spawnPainterlySliceVfx(
      this.effectLayer,
      this.vfxFrames,
      x,
      y,
      fruitColor,
      this.combo,
      isMegaFever,
      (fn) => this.addTransientTicker(fn),
      (fn) => this.removeTransientTicker(fn),
      bladePalette,
      bladeStar,
    );

    const tex = TextureCache.get(fruitId);
    const pieceCount = isMegaFever ? 8 : 5;
    for (let i = 0; i < pieceCount; i += 1) {
      if (!tex || tex === PIXI.Texture.EMPTY) continue;
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5);
      sp.scale.set(((isMegaFever ? 40 : 32) + Math.random() * 14) / Math.max(1, Math.max(tex.width, tex.height)));
      sp.position.set(x, y);
      this.effectLayer.addChild(sp);
      const angle = -Math.PI / 2 + ((i / pieceCount) - 0.5) * Math.PI * 1.5 + (Math.random() - 0.5) * 0.3;
      const speed = (isMegaFever ? 165 : 130) + Math.random() * 75;
      this.animateEffect(sp, Math.cos(angle) * speed, Math.sin(angle) * speed - 48, 0.72 + Math.random() * 0.2, 0.19);
    }

    // 保留果切专属的「真·对半切开 + 手绘弯月刀气 + 切碎小果粒」洁净层次，绝不叠脏边泥浆/爆炸图
    if (isMegaFever || this.combo >= 4) {
      spawnConfettiCelebration(
        this.effectLayer,
        x,
        y - 16,
        isMegaFever ? 196 : 156,
        (fn) => this.addTransientTicker(fn),
        (fn) => this.removeTransientTicker(fn),
      );
    }
  }

  private pulseBasketBounce(strength: number): void {
    const baseW = this.layout.basketW;
    const bTex = this.basketSprite.texture;
    if (!bTex || bTex === PIXI.Texture.EMPTY) return;
    const baseH = baseW / Math.max(0.2, bTex.width / bTex.height);
    let t = 0;
    const tick = (): void => {
      if (this.basketSprite.destroyed) {
        this.removeTransientTicker(tick);
        return;
      }
      t += Game.ticker.deltaMS / 1000;
      const p = Math.min(1, t / 0.24);
      const wave = Math.sin(p * Math.PI) * strength;
      this.basketSprite.width = baseW * (1 + wave);
      this.basketSprite.height = baseH * (1 - wave * 0.6);
      if (p >= 1) {
        this.basketSprite.width = baseW;
        this.basketSprite.height = baseH;
        this.removeTransientTicker(tick);
      }
    };
    this.addTransientTicker(tick);
  }

  /** 切果槽木挡板解锁碎裂：手绘木屑飞溅 + 暖金微星（符合木板物理，零水波纹） */
  private spawnShockwave(x: number, y: number, color: number, _startRadius: number, endRadius: number, _duration: number): void {
    spawnWoodCrateSmashFx(
      this.effectLayer,
      x,
      y,
      Math.round(endRadius * 1.18),
      (fn) => this.addTransientTicker(fn),
      (fn) => this.removeTransientTicker(fn),
    );
    spawnCrispSparkleBurst(
      this.effectLayer,
      x,
      y,
      color,
      5,
      52,
      (fn) => this.addTransientTicker(fn),
      (fn) => this.removeTransientTicker(fn),
    );
    AudioManager.playCrateSmashSound();
  }

  private spawnScoreGain(gain: number, x: number, y: number, tagText?: string): void {
    const root = new PIXI.Container();
    const scoreX = Math.min(Game.logicWidth - 120, Math.max(120, x + 118));
    const scoreY = y - 16;

    const main = new PIXI.Text(`+${gain}`, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 52,
      fill: [0xffffff, 0xfff07a, 0xff8b00],
      fontWeight: '900',
      stroke: 0x6b2208,
      strokeThickness: 8,
      lineJoin: 'round',
      dropShadow: true,
      dropShadowColor: 0x3a1202,
      dropShadowDistance: 3,
      dropShadowAlpha: 0.5,
      dropShadowAngle: Math.PI * 0.5,
    });
    main.anchor.set(0.5);
    main.position.set(0, tagText ? -10 : 0);
    main.resolution = 2;
    root.addChild(main);

    if (tagText) {
      const bonus = new PIXI.Text(tagText, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 18,
        fill: 0xfff7c2,
        fontWeight: '900',
        stroke: 0x7a2b0a,
        strokeThickness: 4.5,
        lineJoin: 'round',
      });
      bonus.anchor.set(0.5);
      bonus.position.set(8, 24);
      bonus.resolution = 2;
      root.addChild(bonus);
    }

    root.position.set(scoreX, scoreY);
    root.scale.set(0);
    this.textEffectLayer.addChild(root);

    const targetGlobal = this.scoreLabel.parent?.toGlobal(this.scoreLabel.position) ?? new PIXI.Point(76, 1080);
    const targetLocal = this.textEffectLayer.toLocal(targetGlobal);

    const popDur = 0.28;
    const holdDur = 0.34;
    const flyDur = 0.42;
    const total = popDur + holdDur + flyDur;
    const peakY = scoreY - 28;
    let elapsed = 0;
    let scored = false;

    const tick = (): void => {
      if (root.destroyed) {
        this.removeTransientTicker(tick);
        if (!scored) this.applyDisplayedScoreGain(gain);
        return;
      }
      elapsed += Game.ticker.deltaMS / 1000;
      if (elapsed < popDur) {
        const p = elapsed / popDur;
        root.scale.set(p < 0.6 ? (p / 0.6) * 1.45 : 1.45 - ((p - 0.6) / 0.4) * 0.35);
        root.alpha = Math.min(1, p * 3);
        root.y = scoreY - 28 * (p * p);
      } else if (elapsed < popDur + holdDur) {
        const p = (elapsed - popDur) / holdDur;
        root.scale.set(1.1 + Math.sin(p * Math.PI) * 0.06);
        root.y = peakY - Math.sin(p * Math.PI) * 5;
      } else {
        const fp = Math.min(1, (elapsed - popDur - holdDur) / flyDur);
        const ep = fp * fp;
        root.x = scoreX + (targetLocal.x - scoreX) * ep;
        root.y = peakY + (targetLocal.y - peakY) * ep;
        root.scale.set(1.1 - 0.85 * fp);
        root.alpha = 1 - 0.65 * fp;
        if (!scored && fp >= 0.9) {
          scored = true;
          this.applyDisplayedScoreGain(gain);
        }
      }
      if (elapsed >= total) {
        this.removeTransientTicker(tick);
        root.parent?.removeChild(root);
        root.destroy({ children: true });
        if (!scored) this.applyDisplayedScoreGain(gain);
      }
    };
    this.addTransientTicker(tick);
  }

  private applyDisplayedScoreGain(gain: number): void {
    this.displayedScore = Math.min(this.score, this.displayedScore + gain);
    this.updateHud();
    this.pulseScoreLabel();
  }

  private pulseScoreLabel(): void {
    this.scoreLabelPulseT = 0;
    this.scoreLabelPulseDur = 0.38;
    const lbl = this.scoreLabel;
    if (this.scorePulseTicker) return;
    const tick = (): void => {
      this.scoreLabelPulseT += Game.ticker.deltaMS / 1000;
      const p = Math.min(1, this.scoreLabelPulseT / this.scoreLabelPulseDur);
      lbl.scale.set(p < 0.4 ? 1 + (p / 0.4) * 0.38 : 1.38 - ((p - 0.4) / 0.6) * 0.38);
      if (p >= 1) {
        lbl.scale.set(1);
        this.removeTransientTicker(tick);
        this.scorePulseTicker = null;
      }
    };
    this.scorePulseTicker = tick;
    this.addTransientTicker(tick);
  }

  private spawnComboBanner(combo: number, x: number, y: number): void {
    const artKey =
      combo >= 6
        ? 'calloutComboGod'
        : combo >= 4
          ? 'calloutComboBurst'
          : combo >= 3
            ? 'calloutSuperNice'
            : 'calloutComboFresh';
    const auraColor = combo >= 5 ? 0xff70b8 : combo >= 3 ? 0xffa630 : 0x4ad8c4;
    spawnArtCalloutBanner(
      this.textEffectLayer,
      x,
      y,
      artKey,
      {
        suffixText: `×${combo}!`,
        targetWidth: combo >= 5 ? 206 : 182,
        withConfetti: combo >= 4,
        auraColor,
        durationSec: 0.96,
      },
      (fn) => this.addTransientTicker(fn),
      (fn) => this.removeTransientTicker(fn),
    );
  }

  private spawnCenterBanner(text: string): void {
    const root = new PIXI.Container();
    root.position.set(Game.logicWidth / 2, this.layout.cliffOuterTopY - 96);
    root.scale.set(0.72);
    this.textEffectLayer.addChild(root);

    // 必杀横斩优先使用专属手绘艺术字贴图；其余轻快提示采用无框绘本立体字（零程序椭圆框！）
    const feverTex = text.includes('必杀') ? getStorybookModalV2Tex('calloutFeverSlash') : null;
    if (feverTex && feverTex.width > 16) {
      const aura = createSoftWarmAuraSprite(390, 0xff8b24, 0.48);
      aura.scale.y *= 0.54;
      const sp = new PIXI.Sprite(feverTex);
      sp.anchor.set(0.5);
      sp.scale.set(316 / feverTex.width);
      root.addChild(aura, sp);
    } else {
      const label = new PIXI.Text(text, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 28,
        fill: 0xfff8d8,
        fontWeight: '900',
        stroke: 0x4c1d08,
        strokeThickness: 7,
        lineJoin: 'round',
        dropShadow: true,
        dropShadowColor: 0x1d0903,
        dropShadowAlpha: 0.58,
        dropShadowBlur: 6,
        dropShadowDistance: 3,
      });
      label.anchor.set(0.5);
      label.resolution = 2;
      if (label.width > Game.logicWidth - 52) {
        label.scale.set((Game.logicWidth - 52) / label.width);
      }
      const aura = createSoftWarmAuraSprite(
        Math.min(Game.logicWidth - 20, Math.ceil(label.width * 1.18) + 48),
        0x220c04,
        0.56,
      );
      aura.scale.y *= 0.34;
      root.addChild(aura, label);
    }

    let elapsed = 0;
    const duration = feverTex ? 1.35 : 1.65;
    const startY = root.y;
    const tick = (): void => {
      if (root.destroyed) {
        this.removeTransientTicker(tick);
        return;
      }
      elapsed += Game.ticker.deltaMS / 1000;
      const p = Math.min(elapsed / duration, 1);
      const pop = p < 0.18 ? 0.72 + (p / 0.18) * 0.36 : p < 0.3 ? 1.08 - ((p - 0.18) / 0.12) * 0.08 : 1;
      root.scale.set(pop);
      root.alpha = p < 0.74 ? 1 : 1 - (p - 0.74) / 0.26;
      if (p > 0.74) {
        root.y = startY - ((p - 0.74) / 0.26) * 24;
      }
      if (p >= 1) {
        this.removeTransientTicker(tick);
        root.parent?.removeChild(root);
        root.destroy({ children: true });
      }
    };
    this.addTransientTicker(tick);
  }

  private enqueueGoalCelebration(job: GoalCelebrationJob): void {
    this.goalCelebrationQueue.push(job);
    this.pumpGoalCelebrationQueue();
  }

  private pumpGoalCelebrationQueue(): void {
    if (this.goalCelebrateBanner || this.goalCelebrationQueue.length === 0) return;
    const job = this.goalCelebrationQueue.shift()!;
    if (job.kind === 'milestone') {
      this.presentMilestoneGoalCelebration(job.points);
    } else {
      this.presentNewFruitsGoalCelebration(job.stageLabel, job.fruitIds);
    }
  }

  private dismissGoalCelebration(clearQueue = false): void {
    if (this.goalCelebrateAutoTimer !== null) {
      clearTimeout(this.goalCelebrateAutoTimer);
      this.goalCelebrateAutoTimer = null;
    }
    if (this.goalCelebrateIntroTicker) {
      Game.ticker.remove(this.goalCelebrateIntroTicker);
      this.goalCelebrateIntroTicker = null;
    }
    const wasOpen = !!this.goalCelebrateBanner;
    if (wasOpen) {
      this.goalCelebrateBanner?.parent?.removeChild(this.goalCelebrateBanner);
      this.goalCelebrateBanner?.destroy({ children: true });
      this.goalCelebrateBanner = null;
    }
    if (clearQueue) this.goalCelebrationQueue.length = 0;
    else if (wasOpen) this.pumpGoalCelebrationQueue();
  }

  private createGoalBanner(): PIXI.Container {
    const root = new PIXI.Container();
    const card = createStorybookNineSlice(
      'cardHighlight',
      400,
      82,
      { left: 28, top: 24, right: 28, bottom: 24 },
      { fill: 0xfff5d4, stroke: 0x7c3e16, radius: 24, strokeWidth: 4 },
    );
    root.addChild(card);
    return root;
  }

  private presentMilestoneGoalCelebration(points: number): void {
    const banner = this.createGoalBanner();
    const title = new PIXI.Text('里程碑达成!', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 24,
      fill: 0x7a3812,
      fontWeight: '900',
    });
    title.anchor.set(0, 0.5);
    title.position.set(-166, 0);
    title.resolution = 2;

    const score = new PIXI.Text(`${points} 分`, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 34,
      fill: 0xe85a14,
      fontWeight: '900',
      stroke: 0xfff9e2,
      strokeThickness: 5,
      lineJoin: 'round',
    });
    score.anchor.set(1, 0.5);
    score.position.set(164, 0);
    score.resolution = 2;
    banner.addChild(title, score);
    this.showGoalBanner(banner, GOAL_MILESTONE_AUTO_SECONDS);
  }

  private presentNewFruitsGoalCelebration(stageLabel: string, fruitIds: FruitId[]): void {
    const id = fruitIds[0];
    if (!id) {
      this.presentMilestoneGoalCelebration(this.score);
      return;
    }
    const inCatalog = getUnlockedFruitIds().has(id);
    const banner = this.createGoalBanner();
    const tex = TextureCache.get(fruitSliceV2TextureKey(id)) ?? TextureCache.get(id);
    if (tex && tex !== PIXI.Texture.EMPTY) {
      const icon = new PIXI.Sprite(tex);
      icon.anchor.set(0.5);
      icon.scale.set(Math.min(54 / Math.max(1, tex.width), 54 / Math.max(1, tex.height)));
      icon.position.set(-148, 0);
      banner.addChild(icon);
    }

    const name = new PIXI.Text(`解锁新果 · ${FRUIT_MAP[id]?.label ?? id}`, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 24,
      fill: 0x703410,
      fontWeight: '900',
    });
    name.anchor.set(0, 0.5);
    name.position.set(-106, -12);
    name.resolution = 2;

    const sub = new PIXI.Text(`${stageLabel} · ${inCatalog ? '图鉴加成生效' : '新鲜入场'}`, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 16,
      fill: inCatalog ? 0x2e7d34 : 0x8f5b30,
      fontWeight: '800',
    });
    sub.anchor.set(0, 0.5);
    sub.position.set(-106, 15);
    sub.resolution = 2;
    banner.addChild(name, sub);

    this.showGoalBanner(banner, GOAL_NEW_FRUIT_AUTO_SECONDS);
    AudioManager.playBadgeUnlockSound();
  }

  private showGoalBanner(banner: PIXI.Container, staySeconds: number): void {
    banner.position.set(Game.logicWidth + 240, this.layout.cliffOuterTopY - 110);
    banner.eventMode = 'none';
    this.textEffectLayer.addChild(banner);
    this.goalCelebrateBanner = banner;

    const startX = banner.x;
    const targetX = Game.logicWidth / 2;
    let t = 0;
    this.goalCelebrateIntroTicker = (): void => {
      t += Game.ticker.deltaMS / 1000;
      const p = Math.min(t / 0.38, 1);
      banner.x = startX + (targetX - startX) * (1 - Math.pow(1 - p, 3));
      if (p >= 1 && this.goalCelebrateIntroTicker) {
        Game.ticker.remove(this.goalCelebrateIntroTicker);
        this.goalCelebrateIntroTicker = null;
      }
    };
    Game.ticker.add(this.goalCelebrateIntroTicker);

    this.goalCelebrateAutoTimer = setTimeout(() => {
      this.goalCelebrateAutoTimer = null;
      this.dismissGoalCelebration();
    }, Math.round(staySeconds * 1000));
  }

  private animateEffect(node: PIXI.DisplayObject, dx: number, dy: number, duration: number, spinSpeed = 0.16): void {
    const startX = node.x;
    const startY = node.y;
    let elapsed = 0;
    const tick = (): void => {
      if (node.destroyed) {
        this.removeTransientTicker(tick);
        return;
      }
      elapsed += Game.ticker.deltaMS / 1000;
      const p = Math.min(elapsed / duration, 1);
      node.x = startX + dx * p;
      node.y = startY + dy * p + 210 * p * p;
      node.alpha = p < 0.65 ? 1 : 1 - (p - 0.65) / 0.35;
      if ('rotation' in node && spinSpeed !== 0) node.rotation += spinSpeed;
      if (p >= 1) {
        this.removeTransientTicker(tick);
        node.parent?.removeChild(node);
        node.destroy();
      }
    };
    this.addTransientTicker(tick);
  }

  private updateHud(): void {
    this.scoreLabel.text = String(this.displayedScore);
    this.bestLabel.text = `最高 ${Math.max(this.bestScore, this.displayedScore)}`;
    const stage = FRUIT_SLICE_STAGES[this.currentStageIndex] ?? FRUIT_SLICE_STAGES[0]!;
    this.topStageText.text = `果切无尽 · ${stage.label}`;
    this.refreshRightSilhouetteProgress();
    this.renderBasketFeverStars();
  }

  private refreshFruitDepth(): void {
    for (const node of this.fruits) {
      node.zIndex = node.state === 'falling' ? 100000 + Math.round(node.y) : Math.round(node.y);
    }
  }

  private pipeStackY(stackIndex: number): number {
    const L = this.layout;
    const base = this.pipeBlockRemoved
      ? L.canyonFloorY - L.pipeFruitRadius - 2
      : L.plankTopY - L.pipeFruitRadius - 2;
    return base - stackIndex * L.pipeSlotStep;
  }

  private pipeSlot(stackIndex: number): { x: number; y: number; rotation: number } {
    const altSign = stackIndex % 2 === 0 ? 1 : -1;
    // 紧致切果槽（126px 宽 vs ~102px 饱满大果）：微幅自然错位 ±4px 紧贴槽壁，彻底消灭左右空荡感！
    const lateral = altSign * 3.5 + (Math.random() - 0.5) * 3;
    const rotation = altSign * 0.14 + (Math.random() - 0.5) * 0.12;
    return {
      x: this.layout.canyonCenterX + lateral,
      y: this.pipeStackY(stackIndex),
      rotation,
    };
  }

  /** 光滑解析线性斜坡表面（彻底消除位图边缘 1–2px 锯齿抖动，让鲜果如陶瓷滑梯般丝滑滚入槽口！） */
  private boardSurfaceYAt(x: number): number | null {
    const geom = this.cliffGeometry;
    if (!geom) return null;
    if (x > geom.leftInnerX && x < geom.rightInnerX) return null;
    if (x <= geom.leftInnerX) {
      const t = Math.max(0, Math.min(1, (x - geom.leftOuterX) / Math.max(1, geom.leftW)));
      return geom.surfaceOuterY + (geom.surfaceInnerY - geom.surfaceOuterY) * t;
    }
    const t = Math.max(0, Math.min(1, (geom.rightOuterX - x) / Math.max(1, geom.rightW)));
    return geom.surfaceOuterY + (geom.surfaceInnerY - geom.surfaceOuterY) * t;
  }

  private shuffleFruits(): void {
    if (this.gameOver) return;
    AudioManager.playToolShuffleSound();
    const activeIds = getFruitSliceActiveFruitIds(this.score);
    const targets = this.fruits.filter((n) => n.state === 'fixed' || n.state === 'settled');
    const pipeTop = this.pipeStack[this.pipeStack.length - 1];
    const nextIds = pickBalancedRefillIds(targets.length, activeIds, pipeTop?.fruitId ?? null, []);

    for (let i = 0; i < targets.length; i += 1) {
      const node = targets[i]!;
      this.setFruitNodeVisual(node, nextIds[i] ?? activeIds[Math.floor(Math.random() * activeIds.length)]!);
      node.rotation = (Math.random() - 0.5) * 0.45;
      node.scale.set(0.45);
      let t = 0;
      const delay = (i % 7) * 0.018;
      const tick = (): void => {
        if (node.destroyed) {
          this.removeTransientTicker(tick);
          return;
        }
        t += Game.ticker.deltaMS / 1000;
        const p = Math.max(0, Math.min(1, (t - delay) / 0.24));
        node.scale.set(0.45 + 0.55 * (1 - Math.pow(1 - p, 3)) + Math.sin(p * Math.PI) * 0.14);
        if (p >= 1) {
          node.scale.set(1);
          this.removeTransientTicker(tick);
        }
      };
      this.addTransientTicker(tick);
    }

    if (pipeTop && targets.length > 0) {
      const bottomRow = this.getBottomFruitRow(targets);
      if (bottomRow.length > 0 && !bottomRow.some((n) => n.fruitId === pipeTop.fruitId)) {
        const pick = bottomRow[Math.floor(Math.random() * bottomRow.length)]!;
        this.setFruitNodeVisual(pick, pipeTop.fruitId);
      }
    }
    this.spawnCenterBanner('旋风洗牌完成!');
  }

  private getBottomFruitRow(nodes: FruitSliceNode[]): FruitSliceNode[] {
    let bottomY = -Infinity;
    for (const node of nodes) {
      const y = node.__slideTo ?? node.y;
      if (y > bottomY) bottomY = y;
    }
    if (!Number.isFinite(bottomY)) return [];
    return nodes.filter((node) => bottomY - (node.__slideTo ?? node.y) <= 92);
  }

  private eliminatePipeTopPair(): void {
    if (this.gameOver) return;
    const top = this.pipeStack[this.pipeStack.length - 1];
    if (!top) {
      AudioManager.playSoftBumpSound();
      this.spawnCenterBanner('切果槽目前为空');
      return;
    }
    AudioManager.playToolMagicSound();
    const candidates = this.fruits.filter((n) =>
      (n.state === 'fixed' || n.state === 'settled') && n.fruitId === top.fruitId);
    const fruitId = top.fruitId;
    const pipeX = top.node.x;
    const pipeY = top.node.y;

    this.pipeStack.pop();
    top.node.parent?.removeChild(top.node);
    top.node.destroy({ children: true });

    this.triggerScreenShake(5, 0.14);
    this.spawnSliceBurst(fruitId, pipeX, pipeY, false);
    if (candidates.length > 0) {
      const node = candidates[Math.floor(Math.random() * candidates.length)]!;
      const bx = node.x;
      const by = node.y;
      const br = node.radius;
      const idx = this.fruits.indexOf(node);
      if (idx >= 0) this.fruits.splice(idx, 1);
      node.parent?.removeChild(node);
      node.destroy({ children: true });
      this.spawnSliceBurst(fruitId, bx, by, false);
      this.wakeSettledFruitsAbove(bx, by, br);
    }
    this.spawnCenterBanner('主厨快刀切消!');
    AudioManager.playOrderCompleteSound();
    this.refillIfNeeded();
    this.updateHud();
  }
}
