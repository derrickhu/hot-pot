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
import type { Scene } from '@/core/SceneManager';
import { SceneManager } from '@/core/SceneManager';
import { BowlTutorialOverlay } from '@/gameobjects/BowlTutorialOverlay';
import { recordDailySideModePlay } from '@/game/DailyActivityState';
import { settleFruitSliceCoinReward, type FruitSliceCoinRewardResult } from '@/game/FruitSliceCoinRewards';
import { computeFruitSliceLayout, type FruitSliceLayout } from '@/game/FruitSliceLayout';
import {
  FRUIT_SLICE_FEVER_CHARGE_MAX,
  FRUIT_SLICE_GOLD_COIN_CAP_PER_ROUND,
  FRUIT_SLICE_GOLD_COINS_PER_SLICE,
  FRUIT_SLICE_SPECIAL_META,
  findImmediateBlockers,
  pickBalancedRefillIds,
  resolveGapAwareFruitCollisions,
  rollSpecialFruitKind,
  type FruitSliceSpecialKind,
} from '@/game/FruitSliceMechanics';
import { getFruitSliceBestScore, recordFruitSliceRun } from '@/game/FruitSliceProgress';
import { consumeFruitSliceTool, getFruitSliceToolCount } from '@/game/FruitSliceToolInventory';
import { submitFruitBestRankIfNeeded } from '@/game/RankUpload';
import { addCoins } from '@/game/Wallet';
import {
  CoinBar,
  COIN_ICON_TEXTURE_KEY,
  COIN_ICON_TEXTURE_PATH,
  createCoinIcon,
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
} from '@/utils/loadBowlSubpackage';
import {
  attachStorybookPressScale,
  createSoftWarmAuraSprite,
  createStorybookNineSlice,
  preloadStorybookUiKit,
  STORYBOOK_FONT_FAMILY,
} from '@/utils/storybookUiKit';
import { TextureCache } from '@/utils/TextureCache';
import { FRUIT_SLICE_REWARDED_AD_UNIT_ID, showRewardedAd, warmupRewardedAd } from '@/utils/rewardedAd';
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
  releaseX?: number;
  releaseY?: number;
  __pipeSlot?: { x: number; y: number; rotation: number };
  __slideTo?: number;
  __wiggleT?: number;
  __wiggleOriginX?: number;
};

interface PipeEntry {
  node: FruitSliceNode;
  fruitId: FruitId;
  specialKind?: FruitSliceSpecialKind;
}

interface BoardGeometry {
  leftOuterX: number;
  leftInnerX: number;
  rightInnerX: number;
  rightOuterX: number;
  baseY: number;
  boardW: number;
  boardH: number;
  surfaceOuterY: number;
  surfaceInnerY: number;
}

const FRUIT_SLICE_ID_SET = new Set<FruitId>(FRUIT_SLICE_IDS);
const WALL_PADDING = 22;
const BOARD_ROLL_ACCEL = 1520;
const BOARD_ROLL_MAX_SPEED = 1040;
const WARNING_OVERFLOW_GRACE_SECONDS = 0.78;
const WARNING_OVERFLOW_TOLERANCE = 14;
const GRID_OVERFLOW_TOLERANCE = 28;
const WARNING_SFX_MAX_COUNT = 3;
const WARNING_SFX_INTERVAL_SECONDS = 0.85;
const REFILL_MIN_ACTIVE_FRUITS = 18;
const GOAL_MILESTONE_AUTO_SECONDS = 1.85;
const GOAL_NEW_FRUIT_AUTO_SECONDS = 2.4;
const FRUIT_SLICE_TOOL_ROUND_LIMIT = 2;

const FRUIT_SLICE_VISUAL_SCALE: Partial<Record<FruitId, number>> = {
  pineapple: 1.06,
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
const FRUIT_SLICE_V2_ASSETS = {
  bg: `${FRUIT_SLICE_UI_DIR}/fruit_slice_bg_v2.jpg`,
  chuteLeft: `${FRUIT_SLICE_UI_DIR}/fruit_slice_chute_left_v2.png`,
  knife: `${FRUIT_SLICE_UI_DIR}/fruit_slice_knife_v2.png`,
  woodPlug: `${FRUIT_SLICE_UI_DIR}/fruit_slice_wood_plug_v2.png`,
  toolButtons: `${FRUIT_SLICE_UI_DIR}/fruit_slice_tool_buttons_v2.png`,
  vfxSheet: `${FRUIT_SLICE_UI_DIR}/fruit_slice_vfx_sheet_v1.png`,
  backButton: 'assets/images/gameplay_back_button.png',
  tutorialHand: `${BOWL_IMAGES_ROOT}/tutorial_hand.png`,
} as const;

/** 无尽果切 v2：暖木果园工坊 + 空隙自然滑落/阻挡真实卡住 + 8格透明切果筒 + 5连切自动必杀横斩 + 3种特色鲜果。 */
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

  // 分层容器：worldRoot 承载屏震，hud/overlay 保持稳固不动
  private readonly bgLayer = new PIXI.Container();
  private readonly worldRoot = new PIXI.Container();
  private readonly rackFrameLayer = new PIXI.Container();
  private readonly tubeBackLayer = new PIXI.Container();
  private readonly fruitLayer = new PIXI.Container();
  private readonly boardLayer = new PIXI.Container();
  private readonly pipeStackLayer = new PIXI.Container();
  private readonly tubeFrontLayer = new PIXI.Container();
  private readonly alcoveLayer = new PIXI.Container();
  private readonly effectLayer = new PIXI.Container();
  private readonly hudLayer = new PIXI.Container();
  private readonly dockLayer = new PIXI.Container();
  private readonly textEffectLayer = new PIXI.Container();
  private readonly overlayLayer = new PIXI.Container();

  // 背景 & 案板 & 管道主体精灵
  private readonly bgSprite = new PIXI.Sprite();
  private readonly boardLeftSprite = new PIXI.Sprite();
  private readonly boardRightSprite = new PIXI.Sprite();
  private readonly knifeAuraSprite = createSoftWarmAuraSprite(220, 0xffd65c, 0);
  private readonly pipeKnifeSprite = new PIXI.Sprite();
  private readonly pipePlugRoot = new PIXI.Container();
  private readonly pipePlugSprite = new PIXI.Sprite();
  private readonly pipePlugBadge = new PIXI.Container();

  // 顶部 HUD 组件
  private readonly backButtonSprite = new PIXI.Sprite();
  private readonly coinBar = new CoinBar();
  private readonly hudTitlePill = new PIXI.Graphics();
  private readonly hudTitleText = new PIXI.Text('· 果切无尽 · 鲜果开局 ·', {
    fontFamily: STORYBOOK_FONT_FAMILY,
    fontSize: 22,
    fill: 0xfffef6,
    fontWeight: '900',
    stroke: 0x24140a,
    strokeThickness: 3.5,
    lineJoin: 'round',
  });
  private scoreLabel!: PIXI.Text;
  private bestLabel!: PIXI.Text;
  private readonly progressBarTrack = new PIXI.Graphics();
  private readonly progressBarFill = new PIXI.Graphics();
  private readonly progressLeftText = new PIXI.Text('', {
    fontFamily: STORYBOOK_FONT_FAMILY,
    fontSize: 17,
    fill: 0xfffef6,
    fontWeight: '900',
    stroke: 0x45220d,
    strokeThickness: 4,
    lineJoin: 'round',
  });
  private readonly progressNextBadge = new PIXI.Container();

  // 左右工坊仪表槽（左：5连切自动必杀充能；右：连切状态 / 特果提示）
  private readonly feverGaugeGraphics = new PIXI.Graphics();
  private readonly feverStatusText = new PIXI.Text('满5自动横斩', {
    fontFamily: STORYBOOK_FONT_FAMILY,
    fontSize: 16,
    fill: 0x6b3a16,
    fontWeight: '900',
  });
  private readonly comboAlcoveRoot = new PIXI.Container();
  private readonly comboAlcoveMainText = new PIXI.Text('空隙顺滑', {
    fontFamily: STORYBOOK_FONT_FAMILY,
    fontSize: 22,
    fill: 0x7a421a,
    fontWeight: '900',
  });
  private readonly comboAlcoveSubText = new PIXI.Text('同果落筒切消', {
    fontFamily: STORYBOOK_FONT_FAMILY,
    fontSize: 15,
    fill: 0x8f5b34,
    fontWeight: '800',
  });

  // 底部黄金拇指道具栏
  private readonly toolElimRoot = new PIXI.Container();
  private readonly toolShuffleRoot = new PIXI.Container();
  private readonly toolElimSprite = new PIXI.Sprite();
  private readonly toolShuffleSprite = new PIXI.Sprite();
  private readonly fruitToolBadges: PIXI.Container[] = [];
  private readonly fruitToolBadgeTexts: PIXI.Text[] = [];
  private readonly fruitToolVideoIcons: PIXI.Container[] = [];
  private cachedToolSubTextures: { base: PIXI.BaseTexture; elim: PIXI.Texture; shuffle: PIXI.Texture } | null = null;
  private vfxFrames: FruitSliceVfxFrames | null = null;

  // 游戏状态与物理数据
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

  // 几何与警戒状态
  private fruitTopY = 0;
  private fruitBottomY = 0;
  private initialFruitTopY = 0;
  private initialFruitBottomY = 0;
  private boardGeometry: BoardGeometry | null = null;
  private boardLeftEdge: TextureTopEdge | null = null;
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

  // 手感 Juice：微顿帧 & 屏震 & 环境呼吸计时
  private hitStopRemaining = 0;
  private shakeTime = 0;
  private shakeIntensity = 0;
  private ambientClock = 0;

  // 弹窗与引导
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

    // 切果瞬间极短暂顿帧（28ms–48ms）强化刀斩打击感，不卡动画
    if (this.hitStopRemaining > 0) {
      this.hitStopRemaining = Math.max(0, this.hitStopRemaining - clampedDt);
      return;
    }

    this.tutorialGuideOverlay.update(dt);

    // 连切超时自然回落仪表盘展示（保留必杀刀气充能，仅清空连切倍率显示）
    if (this.combo > 0 && Date.now() - this.lastComboAt > FRUIT_SLICE_COMBO_WINDOW_MS + 400) {
      this.combo = 0;
      this.refreshComboAlcove();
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
      if (node.__wiggleT && node.__wiggleT > 0) {
        this.updateFruitWiggle(node, clampedDt);
      }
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

  private triggerScreenShake(intensity: number, duration = 0.15): void {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeTime = Math.max(this.shakeTime, duration);
  }

  private updateAmbientVisuals(dt: number): void {
    const t = this.ambientClock;
    // 特色鲜果柔和呼吸光环
    for (let i = 0; i < this.fruits.length; i += 1) {
      const aura = this.fruits[i]!.specialAura;
      if (aura && !aura.destroyed) {
        aura.rotation += dt * 1.1;
        const pulse = 0.92 + Math.sin(t * 4.2 + i) * 0.1;
        aura.scale.set(pulse);
      }
    }
    for (let i = 0; i < this.pipeStack.length; i += 1) {
      const aura = this.pipeStack[i]!.node.specialAura;
      if (aura && !aura.destroyed) {
        aura.rotation += dt * 1.4;
      }
    }
    // 主厨横刀必杀充能光晕随连切数升温
    const ratio = this.feverCharge / FRUIT_SLICE_FEVER_CHARGE_MAX;
    if (ratio > 0) {
      const pulse = 0.78 + Math.sin(t * (4 + ratio * 6)) * 0.22;
      this.knifeAuraSprite.alpha = Math.min(0.92, (0.2 + ratio * 0.65) * pulse);
      this.knifeAuraSprite.scale.set(0.88 + ratio * 0.36 + Math.sin(t * 5) * 0.04);
    } else {
      this.knifeAuraSprite.alpha = 0;
    }
  }

  private updateFruitWiggle(node: FruitSliceNode, dt: number): void {
    const rem = Math.max(0, (node.__wiggleT ?? 0) - dt);
    node.__wiggleT = rem;
    const ox = node.__wiggleOriginX ?? node.x;
    if (rem <= 0) {
      node.x = ox;
      node.scale.set(1);
      node.__wiggleOriginX = undefined;
      return;
    }
    const p = rem / 0.24;
    node.x = ox + Math.sin(p * Math.PI * 5) * 7 * p;
    node.scale.set(1 + 0.06 * Math.sin(p * Math.PI), 1 - 0.05 * Math.sin(p * Math.PI));
  }

  private triggerBlockedWiggle(node: FruitSliceNode, blockers: FruitSliceNode[]): void {
    if (node.__wiggleOriginX === undefined) {
      node.__wiggleOriginX = node.x;
    }
    node.__wiggleT = 0.24;
    // 轻震并给下方真实阻挡果一个短暂暖色轮廓脉冲，一眼看懂「需先移走下面腾出空位」
    for (const blocker of blockers) {
      if (blocker.destroyed) continue;
      if (blocker.__wiggleOriginX === undefined) {
        blocker.__wiggleOriginX = blocker.x;
      }
      blocker.__wiggleT = 0.2;
      this.spawnBlockerHintRing(blocker.x, blocker.y, blocker.radius + 5);
    }
  }

  private spawnBlockerHintRing(x: number, y: number, radius: number): void {
    const ring = new PIXI.Graphics();
    ring.lineStyle(4, 0xffa834, 0.92);
    ring.drawCircle(0, 0, radius);
    ring.position.set(x, y);
    this.effectLayer.addChild(ring);
    let elapsed = 0;
    const dur = 0.34;
    const tick = (): void => {
      if (ring.destroyed) {
        this.removeTransientTicker(tick);
        return;
      }
      elapsed += Game.ticker.deltaMS / 1000;
      const p = Math.min(1, elapsed / dur);
      ring.scale.set(1 + p * 0.22);
      ring.alpha = 1 - p;
      if (p >= 1) {
        this.removeTransientTicker(tick);
        ring.parent?.removeChild(ring);
        ring.destroy();
      }
    };
    this.addTransientTicker(tick);
  }

  private async preloadAssets(): Promise<void> {
    if (this.loaded) {
      return;
    }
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
        preloadStorybookUiKit(),
      ]);
      const sliceIds = FRUIT_CONFIGS.filter((fruit) => FRUIT_SLICE_ID_SET.has(fruit.id));
      await Promise.all([
        TextureCache.load('fruit_slice_v2_bg', FRUIT_SLICE_V2_ASSETS.bg),
        TextureCache.load('fruit_slice_v2_chute_left', FRUIT_SLICE_V2_ASSETS.chuteLeft),
        TextureCache.load('fruit_slice_v2_knife', FRUIT_SLICE_V2_ASSETS.knife),
        TextureCache.load('fruit_slice_v2_wood_plug', FRUIT_SLICE_V2_ASSETS.woodPlug),
        TextureCache.load('fruit_slice_v2_tool_buttons', FRUIT_SLICE_V2_ASSETS.toolButtons),
        TextureCache.load('fruit_slice_v2_vfx_sheet', FRUIT_SLICE_V2_ASSETS.vfxSheet),
        TextureCache.load('fruit_slice_ui_back_button', FRUIT_SLICE_V2_ASSETS.backButton),
        TextureCache.load('fruit_slice_ui_tutorial_hand', FRUIT_SLICE_V2_ASSETS.tutorialHand),
        TextureCache.load(COIN_ICON_TEXTURE_KEY, COIN_ICON_TEXTURE_PATH),
        ...FRUIT_SLICE_IDS.map((id) =>
          TextureCache.load(fruitSliceV2TextureKey(id), fruitSliceV2WholePath(id)),
        ),
        ...sliceIds.flatMap((fruit) => [
          TextureCache.load(fruit.id, fruit.asset),
          TextureCache.load(`${fruit.id}__b2`, fruit.bowlAsset2),
        ]),
      ]);
    } catch (error) {
      console.warn('[FruitSliceEndlessScene] preload failed', error);
    } finally {
      this.loaded = true;
      this.applyUiTextures();
    }
  }

  private applyUiTextures(): void {
    const bg = TextureCache.get('fruit_slice_v2_bg');
    if (bg) {
      this.bgSprite.texture = bg;
      this.layoutBackground();
    }
    const chuteLeft = TextureCache.get('fruit_slice_v2_chute_left');
    if (chuteLeft) {
      this.boardLeftSprite.texture = chuteLeft;
      this.boardRightSprite.texture = chuteLeft;
      this.boardLeftEdge = sampleTextureTopEdge(chuteLeft);
    }
    const toolSheet = TextureCache.get('fruit_slice_v2_tool_buttons');
    if (toolSheet && toolSheet.width > 4) {
      if (!this.cachedToolSubTextures || this.cachedToolSubTextures.base !== toolSheet.baseTexture) {
        this.disposeCachedSubTextures();
        const tw = toolSheet.width;
        const th = toolSheet.height;
        const half = Math.floor(tw / 2);
        this.cachedToolSubTextures = {
          base: toolSheet.baseTexture,
          elim: new PIXI.Texture(toolSheet.baseTexture, new PIXI.Rectangle(0, 0, half, th)),
          shuffle: new PIXI.Texture(toolSheet.baseTexture, new PIXI.Rectangle(half, 0, tw - half, th)),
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
    const knife = TextureCache.get('fruit_slice_v2_knife');
    if (knife) {
      this.pipeKnifeSprite.texture = knife;
    }
    const plug = TextureCache.get('fruit_slice_v2_wood_plug');
    if (plug) {
      this.pipePlugSprite.texture = plug;
    }
    const backButton = TextureCache.get('fruit_slice_ui_back_button');
    if (backButton) {
      this.backButtonSprite.texture = backButton;
      this.layoutBackButton();
    }
    this.tutorialGuideOverlay.setHandTexture(TextureCache.get('fruit_slice_ui_tutorial_hand'));
    this.coinBar.refreshIcon();
    this.coinBar.refresh();
    this.refreshLayoutForViewport();
  }

  private build(): void {
    this.layout = computeFruitSliceLayout(Game.logicWidth, Game.logicHeight, Game.safeTop);
    this.fruitTopY = this.layout.fruitTopY;
    this.fruitBottomY = this.layout.fruitBottomY;
    this.initialFruitTopY = this.fruitTopY;
    this.initialFruitBottomY = this.fruitBottomY;

    this.container.addChild(
      this.bgLayer,
      this.worldRoot,
      this.hudLayer,
      this.dockLayer,
      this.textEffectLayer,
      this.overlayLayer,
    );

    this.bgLayer.addChild(this.bgSprite);

    this.fruitLayer.sortableChildren = true;
    this.pipeStackLayer.sortableChildren = true;
    this.worldRoot.addChild(
      this.rackFrameLayer,
      this.tubeBackLayer,
      this.fruitLayer,
      this.boardLayer,
      this.pipeStackLayer,
      this.tubeFrontLayer,
      this.alcoveLayer,
      this.effectLayer,
      this.warningLine,
      this.gridWarningLine,
    );

    // 左右斜滑道（右板水平镜像复用左板贴图，100% 几何对称）
    this.boardLeftSprite.anchor.set(1, 1);
    this.boardRightSprite.anchor.set(1, 1);
    this.boardLayer.addChild(this.boardLeftSprite, this.boardRightSprite);

    // 主厨横刀 & 单格精致绳结木塞
    this.knifeAuraSprite.anchor.set(0.5);
    this.knifeAuraSprite.blendMode = PIXI.BLEND_MODES.ADD;
    this.pipeKnifeSprite.anchor.set(0.5);
    this.pipePlugSprite.anchor.set(0.5);
    this.pipePlugRoot.eventMode = 'static';
    this.pipePlugRoot.cursor = 'pointer';
    this.pipePlugRoot.addChild(this.pipePlugSprite, this.pipePlugBadge);
    attachStorybookPressScale(this.pipePlugRoot, 1);
    this.pipePlugRoot.on('pointertap', () => {
      void this.tryRemovePipeBlockByAd();
    });
    this.tubeFrontLayer.addChild(this.knifeAuraSprite, this.pipeKnifeSprite, this.pipePlugRoot);

    this.buildHud();
    this.buildAlcoves();
    this.buildBottomToolDock();

    this.overlayLayer.addChild(this.tutorialGuideOverlay);
    this.refreshLayoutForViewport();
  }

  private refreshLayoutForViewport(): void {
    this.layout = computeFruitSliceLayout(Game.logicWidth, Game.logicHeight, Game.safeTop);
    this.fruitRadiusById.clear();
    this.initialFruitTopY = this.layout.fruitTopY;
    this.initialFruitBottomY = this.layout.fruitBottomY;
    if (this.fruits.length === 0) {
      this.fruitTopY = this.initialFruitTopY;
      this.fruitBottomY = this.initialFruitBottomY;
    }
    this.layoutBackground();
    this.renderRackFrame();
    this.refreshSlantedBoardLayout();
    this.renderCrystalTube();
    this.layoutPipeProps();
    this.layoutHud();
    this.renderAlcoves();
    this.layoutBottomToolDock();
    this.redrawWarningLine();
    this.redrawGridWarningLine();
    this.updateHud();
  }

  private layoutBackground(): void {
    const W = Game.logicWidth;
    const H = Game.logicHeight;
    const tex = this.bgSprite.texture;
    if (tex && tex !== PIXI.Texture.EMPTY && tex.width > 4) {
      const scale = Math.max(W / tex.width, H / tex.height);
      this.bgSprite.scale.set(scale);
      // 顶对齐 y=0，确保手绘雨棚木梁稳稳承托顶栏 HUD，9:16 与 19.5:9 零留边
      this.bgSprite.position.set(Math.round((W - tex.width * scale) / 2), 0);
    } else {
      this.bgSprite.width = W;
      this.bgSprite.height = H;
      this.bgSprite.position.set(0, 0);
    }
  }

  /** 上半区暖焦糖橡木鲜果备料架（与每日限定棋盘同款材质，底口开放衔接斜滑道） */
  private renderRackFrame(): void {
    this.rackFrameLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    const L = this.layout;
    const x = L.rackX;
    const y = L.rackTop;
    const w = L.rackW;
    const h = L.rackBottom - L.rackTop;
    const r = 24;
    const rim = 12;

    const g = new PIXI.Graphics();
    // 柔和草坪投影
    g.beginFill(0x164a28, 0.24);
    g.drawRoundedRect(x + 3, y + 7, w, h, r);
    g.endFill();

    // 暖焦糖橡木外框（底部厚唇 + 主木框 + 深巧克力墨线）
    g.beginFill(0x8c4b1a, 1);
    g.lineStyle(4.2, 0x46220e, 1);
    g.drawRoundedRect(x, y + 3, w, h, r);
    g.endFill();

    g.beginFill(0xc97b32, 1);
    g.lineStyle(4.2, 0x46220e, 1);
    g.drawRoundedRect(x, y, w, h - 4, r);
    g.endFill();

    // 顶部木缘日光高光
    g.lineStyle(0);
    g.beginFill(0xebb063, 0.52);
    g.drawRoundedRect(x + 16, y + 4, w - 32, 5.5, 3);
    g.endFill();

    // 内凹清凉浅薄荷亚麻底板（冷底衬暖果，高对比不脏乱）
    const ix = x + rim;
    const iy = y + rim;
    const iw = w - rim * 2;
    const ih = h - rim * 2 - 2;
    g.beginFill(0xdbeed7, 1);
    g.lineStyle(2.8, 0x6b3b18, 1);
    g.drawRoundedRect(ix, iy, iw, ih, r - 8);
    g.endFill();

    // 顶部柔和木檐内影
    g.lineStyle(0);
    g.beginFill(0x9fc2a0, 0.34);
    g.drawRoundedRect(ix + 2, iy + 2, iw - 4, 11, 7);
    g.endFill();

    // 底部保持完整橡木围边衔接左右斜导流板，绝不露出突兀的裸色缺口
    // 四角铜铆钉小细节
    const rivets = [
      [x + 14, y + 14],
      [x + w - 14, y + 14],
    ] as const;
    for (const [rx, ry] of rivets) {
      g.beginFill(0xf2ca6b, 1);
      g.lineStyle(1.8, 0x5c3012, 1);
      g.drawCircle(rx, ry, 4.5);
      g.endFill();
    }

    this.rackFrameLayer.addChild(g);
  }

  /** 中央透明切果玻璃筒：含 8 格真实刻度线、左右橡木立柱、柔和玻璃反光与顶口警戒沿 */
  private renderCrystalTube(): void {
    this.tubeBackLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    // tubeFrontLayer 保留 knifeAuraSprite / pipeKnifeSprite / pipePlugRoot，仅重绘玻璃高光盖层
    const existingGlass = this.tubeFrontLayer.getChildByName('tubeGlassOverlay');
    if (existingGlass) {
      this.tubeFrontLayer.removeChild(existingGlass);
      existingGlass.destroy({ children: true });
    }

    const L = this.layout;
    const tx = Math.round(L.tubeCenterX - L.tubeW / 2);
    const ty = L.tubeTopY;
    const tw = L.tubeW;
    const th = L.tubeHeight;

    // 1. 筒身背面（透明磨砂玻璃背板 + 8 格容量刻度线）
    const back = new PIXI.Graphics();
    // 轻柔落影
    back.beginFill(0x1b4528, 0.22);
    back.drawRoundedRect(tx - 6, ty + 6, tw + 12, th + 10, 18);
    back.endFill();

    // 筒身半透玻璃底色
    back.beginFill(0xf7fcf4, 0.72);
    back.lineStyle(3.5, 0x5e3418, 1);
    back.drawRoundedRect(tx, ty, tw, th, 14);
    back.endFill();

    // 内部柔和阴影竖条（营造圆筒立体感）
    back.lineStyle(0);
    back.beginFill(0xbfd8c4, 0.32);
    back.drawRoundedRect(tx + 3, ty + 4, 14, th - 8, 6);
    back.drawRoundedRect(tx + tw - 17, ty + 4, 14, th - 8, 6);
    back.endFill();

    // 8 格精准刻度线（对应 pipeCapacity = 8，右侧附微弱刻度点）
    for (let i = 0; i < FRUIT_SLICE_PHYSICS.pipeCapacity; i += 1) {
      const slotY = L.tubeBottomY - L.pipeFruitRadius - 6 - i * L.pipeSlotStep;
      if (slotY <= ty + 8 || slotY >= L.tubeBottomY - 6) continue;
      const isDangerTick = i >= FRUIT_SLICE_PHYSICS.pipeCapacity - 2;
      back.lineStyle(1.6, isDangerTick ? 0xd95338 : 0x7e9d85, isDangerTick ? 0.55 : 0.4);
      back.moveTo(tx + 8, slotY);
      back.lineTo(tx + 22, slotY);
      back.moveTo(tx + tw - 22, slotY);
      back.lineTo(tx + tw - 8, slotY);
    }

    // 顶部红白微警戒刻度环（清晰标示满筒红线位置）
    back.lineStyle(0);
    back.beginFill(0xf05848, 0.22);
    back.drawRoundedRect(tx + 4, ty + 4, tw - 8, 16, 6);
    back.endFill();

    this.tubeBackLayer.addChild(back);

    // 2. 筒身前景玻璃高光与左右暖木立柱镶边（叠在管道水果之前，产生真实入筒立体感！）
    const front = new PIXI.Graphics();
    front.name = 'tubeGlassOverlay';
    // 左侧玻璃柔光高光带
    front.beginFill(0xffffff, 0.42);
    front.drawRoundedRect(tx + 10, ty + 14, 9, th - 28, 4.5);
    front.endFill();
    front.beginFill(0xffffff, 0.22);
    front.drawRoundedRect(tx + 23, ty + 24, 4, th - 56, 2);
    front.endFill();

    // 左右暖橡木立柱边框
    front.beginFill(0xb86d2a, 1);
    front.lineStyle(3, 0x46220e, 1);
    front.drawRoundedRect(tx - 6, ty - 2, 11, th + 6, 5);
    front.drawRoundedRect(tx + tw - 5, ty - 2, 11, th + 6, 5);
    front.endFill();

    // 筒顶金属/木质喇叭口压边（突出筒口引导视觉）
    front.beginFill(0xd99242, 1);
    front.lineStyle(3, 0x46220e, 1);
    front.drawRoundedRect(tx - 10, ty - 6, tw + 20, 12, 6);
    front.endFill();

    this.tubeFrontLayer.addChildAt(front, 0);
  }

  private refreshSlantedBoardLayout(): void {
    const L = this.layout;
    const tl = this.boardLeftSprite.texture;
    const boardW = L.chuteW;
    const boardH = L.chuteHeight;
    const baseY = L.chuteBaseY;

    if (tl && tl !== PIXI.Texture.EMPTY && tl.width > 2) {
      const scaleX = boardW / tl.width;
      const scaleY = boardH / tl.height;
      // 左板：anchor=(1,1) -> 右下角贴在 (chuteLeftInnerX, baseY)
      this.boardLeftSprite.scale.set(scaleX, scaleY);
      this.boardLeftSprite.position.set(L.chuteLeftInnerX + 2, baseY);

      // 右板：水平镜像 scale.x = -scaleX，anchor=(1,1) 时其左内缘恰在 x = chuteRightInnerX!
      this.boardRightSprite.scale.set(-scaleX, scaleY);
      this.boardRightSprite.position.set(L.chuteRightInnerX - 2, baseY);
    }

    const fallbackOuter = L.chuteSurfaceOuterY;
    const fallbackInner = L.chuteSurfaceInnerY;
    const sampledOuter = this.computeEdgeWorldY('left', 0.04, boardH, baseY);
    const sampledInner = this.computeEdgeWorldY('left', 0.96, boardH, baseY);

    this.boardGeometry = {
      leftOuterX: L.chuteLeftOuterX,
      leftInnerX: L.chuteLeftInnerX,
      rightInnerX: L.chuteRightInnerX,
      rightOuterX: L.chuteRightOuterX,
      baseY,
      boardW,
      boardH,
      surfaceOuterY: sampledOuter ?? fallbackOuter,
      surfaceInnerY: sampledInner ?? fallbackInner,
    };
  }

  private layoutPipeProps(): void {
    const L = this.layout;
    const centerX = L.tubeCenterX;

    // 主厨横刀（刀刃本身朝上，直接等比放大居中展示！）
    this.knifeAuraSprite.position.set(centerX, L.knifeY - 2);
    const kTex = this.pipeKnifeSprite.texture;
    if (kTex && kTex !== PIXI.Texture.EMPTY && kTex.width > 2) {
      const scale = L.knifeW / kTex.width;
      this.pipeKnifeSprite.scale.set(scale);
    }
    this.pipeKnifeSprite.position.set(centerX, L.knifeY);

    // 单格精致绳结橡木塞 + 下沿小视频解锁徽章
    const pTex = this.pipePlugSprite.texture;
    if (pTex && pTex !== PIXI.Texture.EMPTY && pTex.width > 2) {
      const s = Math.min(L.plugW / pTex.width, L.plugH / pTex.height);
      this.pipePlugSprite.scale.set(s);
    }
    this.pipePlugRoot.position.set(centerX, L.plugCenterY);
    this.pipePlugRoot.hitArea = new PIXI.Rectangle(-L.plugW * 0.62, -L.plugH * 0.62, L.plugW * 1.24, L.plugH * 1.24);
    this.pipePlugRoot.visible = !this.pipeBlockRemoved;

    // 精致小胶囊角标（零脏黑遮罩！）
    this.pipePlugBadge.removeChildren().forEach((c) => c.destroy({ children: true }));
    const pillW = Math.min(L.tubeW + 8, 114);
    const pillH = 26;
    const bg = new PIXI.Graphics();
    bg.beginFill(0xff9c24, 1);
    bg.lineStyle(2.4, 0x4d240b, 1);
    bg.drawRoundedRect(-pillW / 2, -pillH / 2, pillW, pillH, pillH / 2);
    bg.endFill();
    const vid = createStorybookVideoIcon(0.5);
    vid.position.set(-pillW / 2 + 17, 0);
    const lbl = new PIXI.Text('解锁+2格', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 14,
      fill: 0xfffef8,
      fontWeight: '900',
      stroke: 0x5c270b,
      strokeThickness: 3,
      lineJoin: 'round',
    });
    lbl.anchor.set(0, 0.5);
    lbl.position.set(-pillW / 2 + 30, -0.5);
    lbl.resolution = 2;
    this.pipePlugBadge.addChild(bg, vid, lbl);
    this.pipePlugBadge.position.set(0, L.plugH * 0.42);
  }

  private buildHud(): void {
    // 1. 返回按钮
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
    });
    this.hudLayer.addChild(this.backButtonSprite);

    // 2. 金币条
    this.coinBar.scale.set(0.86);
    this.hudLayer.addChild(this.coinBar);

    // 3. 避胶囊深森暖木标题胶囊
    this.hudTitleText.anchor.set(0.5);
    this.hudTitleText.resolution = 2;
    this.hudLayer.addChild(this.hudTitlePill, this.hudTitleText);

    // 4. 分数 / 最高 暖木双铭牌（在 layoutHud 中绘制与定位）
    const scorePair = this.createWarmWoodScorePlaque('本局分数', 0xe45a1c);
    this.scoreLabel = scorePair.value;
    scorePair.root.name = 'scorePlaque';
    this.hudLayer.addChild(scorePair.root);

    const bestPair = this.createWarmWoodScorePlaque('历史最高', 0x2f7d3a);
    this.bestLabel = bestPair.value;
    bestPair.root.name = 'bestPlaque';
    this.hudLayer.addChild(bestPair.root);

    // 5. 阶段 & 金币里程碑实时进度条
    this.progressLeftText.anchor.set(0, 0.5);
    this.progressLeftText.resolution = 2;
    this.hudLayer.addChild(
      this.progressBarTrack,
      this.progressBarFill,
      this.progressLeftText,
      this.progressNextBadge,
    );
  }

  private createWarmWoodScorePlaque(label: string, valueColor: number): { root: PIXI.Container; value: PIXI.Text } {
    const root = new PIXI.Container();
    const bg = new PIXI.Graphics();
    bg.name = 'bg';
    root.addChild(bg);

    const title = new PIXI.Text(label, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 18,
      fill: 0x6e3b17,
      fontWeight: '900',
    });
    title.name = 'title';
    title.anchor.set(0, 0.5);
    title.resolution = 2;
    root.addChild(title);

    const value = new PIXI.Text('0', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 27,
      fill: valueColor,
      fontWeight: '900',
      stroke: 0xfff8e6,
      strokeThickness: 4,
      lineJoin: 'round',
    });
    value.name = 'value';
    value.anchor.set(1, 0.5);
    value.resolution = 2;
    root.addChild(value);

    return { root, value };
  }

  private layoutHud(): void {
    const L = this.layout;
    const W = L.width;
    this.layoutBackButton();
    this.coinBar.position.set(100, L.hudY);
    this.coinBar.refresh();

    // 标题深森胶囊（精准避让右上微信胶囊与「更多游戏」浮标）
    this.renderHudTitlePill();

    // 分数 / 最高 暖木双铭牌
    const drawPlaque = (name: string, cx: number) => {
      const root = this.hudLayer.getChildByName(name) as PIXI.Container | null;
      if (!root) return;
      const w = L.scorePillW;
      const h = L.scorePillH;
      root.position.set(cx, L.scoreRowY);
      const bg = root.getChildByName('bg') as PIXI.Graphics;
      bg.clear();
      // 轻投影
      bg.beginFill(0x1b4528, 0.22);
      bg.drawRoundedRect(-w / 2 + 1, -h / 2 + 4, w, h, h / 2);
      bg.endFill();
      // 暖木外圈
      bg.beginFill(0xc97b32, 1);
      bg.lineStyle(3.2, 0x4d250d, 1);
      bg.drawRoundedRect(-w / 2, -h / 2, w, h, h / 2);
      bg.endFill();
      // 暖奶白内嵌槽
      bg.lineStyle(0);
      bg.beginFill(0xfff6df, 1);
      bg.drawRoundedRect(-w / 2 + 5, -h / 2 + 4, w - 10, h - 8, (h - 8) / 2);
      bg.endFill();
      // 顶部柔光
      bg.beginFill(0xffffff, 0.55);
      bg.drawRoundedRect(-w / 2 + 14, -h / 2 + 6, w - 28, 6, 3);
      bg.endFill();

      const title = root.getChildByName('title') as PIXI.Text;
      const value = root.getChildByName('value') as PIXI.Text;
      title.position.set(-w / 2 + 18, 0);
      value.position.set(w / 2 - 18, -1);
    };

    const plaqueSpread = L.scorePillW * 0.5 + 14;
    drawPlaque('scorePlaque', W / 2 - plaqueSpread);
    drawPlaque('bestPlaque', W / 2 + plaqueSpread);

    this.renderMilestoneProgressBar();
  }

  private renderHudTitlePill(): void {
    const L = this.layout;
    const stage = FRUIT_SLICE_STAGES[this.currentStageIndex] ?? FRUIT_SLICE_STAGES[0]!;
    this.hudTitleText.text = `· 果切无尽 · ${stage.label} ·`;
    this.hudTitleText.scale.set(1);

    const pillLeft = 248;
    const capsule = typeof wx !== 'undefined'
      ? (wx.getMenuButtonBoundingClientRect?.() as { left?: number; top?: number } | undefined)
      : undefined;
    const capsuleLeft = capsule?.left ?? 0;
    const capsuleLeftDesign = capsuleLeft > 0
      ? Math.floor((capsuleLeft * Game.dpr - Game.stageOffsetX) / Game.scale)
      : 548;
    const pillRight = Math.min(548, Math.max(460, capsuleLeftDesign - 14));
    const maxPillW = Math.max(180, pillRight - pillLeft);
    const pillCx = Math.round((pillLeft + pillRight) / 2);
    const pillH = L.compact ? 42 : 46;
    const desiredW = Math.min(maxPillW, Math.max(210, Math.ceil(this.hudTitleText.width + 36)));

    if (this.hudTitleText.width > desiredW - 24) {
      this.hudTitleText.scale.set((desiredW - 24) / this.hudTitleText.width);
    }
    this.hudTitleText.position.set(pillCx, L.hudY - 1);

    const g = this.hudTitlePill;
    g.clear();
    g.beginFill(0x1b3d28, 0.25);
    g.drawRoundedRect(pillCx - desiredW / 2 + 1, L.hudY - pillH / 2 + 4, desiredW, pillH, pillH / 2);
    g.endFill();
    g.beginFill(0x25573a, 0.98);
    g.lineStyle(3.6, 0x3b2110, 1);
    g.drawRoundedRect(pillCx - desiredW / 2, L.hudY - pillH / 2, desiredW, pillH, pillH / 2);
    g.endFill();
    g.lineStyle(0);
    g.beginFill(0xffffff, 0.2);
    g.drawRoundedRect(pillCx - desiredW / 2 + 16, L.hudY - pillH / 2 + 5, desiredW - 32, 8, 4);
    g.endFill();
  }

  /** 实时阶段解锁 / 金币档位目标进度条 */
  private renderMilestoneProgressBar(): void {
    const L = this.layout;
    const y = L.progressRowY;
    const nextStage = FRUIT_SLICE_STAGES[this.currentStageIndex + 1];
    const prevStageScore = FRUIT_SLICE_STAGES[this.currentStageIndex]?.minScore ?? 0;
    const nextCoin = nextFruitSliceCoinTier(this.score);

    // 优先展示下一个新水果解锁进度；已全部解锁则展示下一档金币目标
    const targetScore = nextStage?.minScore ?? nextCoin?.minScore ?? Math.max(15000, this.score);
    const floorScore = nextStage ? prevStageScore : 0;
    const denom = Math.max(1, targetScore - floorScore);
    const ratio = Math.max(0, Math.min(1, (this.score - floorScore) / denom));

    this.progressLeftText.text = `${this.score}/${targetScore}`;
    this.progressLeftText.position.set(L.progressTrackLeft, y);

    const badgeW = 148;
    const trackX = L.progressTrackLeft + Math.max(82, Math.ceil(this.progressLeftText.width) + 12);
    const trackRight = L.progressTrackRight - badgeW - 10;
    const trackW = Math.max(160, trackRight - trackX);
    const trackH = L.progressTrackH;

    this.progressBarTrack.clear();
    this.progressBarTrack.beginFill(0x164a28, 0.22);
    this.progressBarTrack.drawRoundedRect(trackX, y - trackH / 2 + 3, trackW, trackH, trackH / 2);
    this.progressBarTrack.endFill();
    this.progressBarTrack.beginFill(0x3f2312, 0.96);
    this.progressBarTrack.lineStyle(2.6, 0x261208, 1);
    this.progressBarTrack.drawRoundedRect(trackX, y - trackH / 2, trackW, trackH, trackH / 2);
    this.progressBarTrack.endFill();

    this.progressBarFill.clear();
    if (ratio > 0) {
      const fillW = Math.max(trackH, Math.round((trackW - 4) * ratio));
      this.progressBarFill.beginFill(0xffbd2e, 1);
      this.progressBarFill.drawRoundedRect(trackX + 2, y - trackH / 2 + 2, fillW, trackH - 4, (trackH - 4) / 2);
      this.progressBarFill.endFill();
      this.progressBarFill.beginFill(0xfff4a8, 0.85);
      this.progressBarFill.drawRoundedRect(trackX + 6, y - trackH / 2 + 4, Math.max(8, fillW - 10), 5, 3);
      this.progressBarFill.endFill();
    }

    // 右侧目标小徽章（新水果图标预览或金币档位奖励预览）
    this.progressNextBadge.removeChildren().forEach((c) => c.destroy({ children: true }));
    const badgeCx = trackRight + 10 + badgeW / 2;
    this.progressNextBadge.position.set(badgeCx, y);
    const bBg = new PIXI.Graphics();
    bBg.beginFill(0xfff5dc, 0.98);
    bBg.lineStyle(2.4, 0x5c3014, 1);
    bBg.drawRoundedRect(-badgeW / 2, -14, badgeW, 28, 14);
    bBg.endFill();
    this.progressNextBadge.addChild(bBg);

    const previewFruitId = nextStage?.fruitIds[0];
    if (previewFruitId) {
      const tex = TextureCache.get(fruitSliceV2TextureKey(previewFruitId));
      if (tex && tex !== PIXI.Texture.EMPTY) {
        const sp = new PIXI.Sprite(tex);
        sp.anchor.set(0.5);
        sp.scale.set(22 / Math.max(1, Math.max(tex.width, tex.height)));
        sp.position.set(-badgeW / 2 + 18, 0);
        this.progressNextBadge.addChild(sp);
      }
      const fLabel = FRUIT_MAP[previewFruitId]?.label ?? '新果';
      const txt = new PIXI.Text(`解锁 ${fLabel}`, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 15,
        fill: 0x703912,
        fontWeight: '900',
      });
      txt.anchor.set(0, 0.5);
      txt.position.set(-badgeW / 2 + 34, 0);
      txt.resolution = 2;
      if (txt.width > badgeW - 42) {
        txt.scale.set((badgeW - 42) / txt.width);
      }
      this.progressNextBadge.addChild(txt);
    } else if (nextCoin) {
      const coinIcon = createCoinIcon(18);
      coinIcon.position.set(-badgeW / 2 + 18, 0);
      this.progressNextBadge.addChild(coinIcon);
      const txt = new PIXI.Text(`+${nextCoin.coins}金币`, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 15,
        fill: 0xc95210,
        fontWeight: '900',
      });
      txt.anchor.set(0, 0.5);
      txt.position.set(-badgeW / 2 + 34, 0);
      txt.resolution = 2;
      this.progressNextBadge.addChild(txt);
    } else {
      const txt = new PIXI.Text('全果解锁!', {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 15,
        fill: 0x2f7d3a,
        fontWeight: '900',
      });
      txt.anchor.set(0.5);
      txt.resolution = 2;
      this.progressNextBadge.addChild(txt);
    }
  }

  private layoutBackButton(): void {
    const tex = this.backButtonSprite.texture;
    const target = 54;
    this.backButtonSprite.position.set(50, this.layout.hudY);
    if (!tex || tex === PIXI.Texture.EMPTY) {
      return;
    }
    const scale = target / Math.max(1, Math.max(tex.width, tex.height));
    this.backButtonSprite.scale.set(scale);
    this.backButtonSprite.hitArea = new PIXI.Circle(0, 0, 38 / Math.max(0.01, scale));
  }

  /** 构建斜滑道下方左右对称工坊铭牌（左：5连切必杀充能；右：连切/特果提示） */
  private buildAlcoves(): void {
    this.feverStatusText.anchor.set(0.5);
    this.feverStatusText.resolution = 2;
    this.comboAlcoveMainText.anchor.set(0.5);
    this.comboAlcoveMainText.resolution = 2;
    this.comboAlcoveSubText.anchor.set(0.5);
    this.comboAlcoveSubText.resolution = 2;
    this.comboAlcoveRoot.addChild(this.comboAlcoveMainText, this.comboAlcoveSubText);
    this.alcoveLayer.addChild(this.feverGaugeGraphics, this.feverStatusText, this.comboAlcoveRoot);
  }

  private renderAlcoves(): void {
    const L = this.layout;
    // 清理旧底板再重绘
    const oldBg = this.alcoveLayer.getChildByName('alcovePlaqueBg');
    if (oldBg) {
      this.alcoveLayer.removeChild(oldBg);
      oldBg.destroy({ children: true });
    }
    const bgWrap = new PIXI.Container();
    bgWrap.name = 'alcovePlaqueBg';

    const cardW = Math.min(242, L.alcoveW);
    const cardH = Math.min(102, L.alcoveH - 8);

    // 手绘雕刻暖焦糖木牌（与上方橡木备料架、斜滑道浑然一体，告别突兀白底平面文本框！）
    const drawCarvedWoodPlaque = (cx: number, cy: number): void => {
      const g = new PIXI.Graphics();
      // 柔和草坪投影
      g.beginFill(0x184727, 0.24);
      g.drawRoundedRect(cx - cardW / 2 + 2, cy - cardH / 2 + 6, cardW, cardH, 20);
      g.endFill();
      // 深焦糖底厚唇
      g.beginFill(0x8c4b1a, 1);
      g.lineStyle(3.4, 0x46220e, 1);
      g.drawRoundedRect(cx - cardW / 2, cy - cardH / 2 + 3, cardW, cardH, 20);
      g.endFill();
      // 暖蜜色橡木主体
      g.beginFill(0xc97b32, 1);
      g.lineStyle(3.4, 0x46220e, 1);
      g.drawRoundedRect(cx - cardW / 2, cy - cardH / 2, cardW, cardH - 3, 20);
      g.endFill();
      // 暖木顶缘高光
      g.lineStyle(0);
      g.beginFill(0xebb063, 0.5);
      g.drawRoundedRect(cx - cardW / 2 + 14, cy - cardH / 2 + 3.5, cardW - 28, 4.5, 2.2);
      g.endFill();
      // 内凹暖蜂蜜木槽（与奶油白说再见，保留极佳文字对比度）
      g.beginFill(0xf8e9c8, 0.96);
      g.lineStyle(2.2, 0x733f1a, 0.85);
      g.drawRoundedRect(cx - cardW / 2 + 8, cy - cardH / 2 + 8, cardW - 16, cardH - 19, 13);
      g.endFill();
      // 两侧微小黄铜铆钉
      for (const sx of [-1, 1] as const) {
        g.beginFill(0xf2ca6b, 1);
        g.lineStyle(1.6, 0x5c3012, 1);
        g.drawCircle(cx + sx * (cardW / 2 - 14), cy - cardH / 2 + 14, 3.2);
        g.endFill();
      }
      bgWrap.addChild(g);
    };

    drawCarvedWoodPlaque(L.alcoveLeftX, L.alcoveY);
    drawCarvedWoodPlaque(L.alcoveRightX, L.alcoveY);

    const leftTitle = new PIXI.Text('连切刀气', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 17,
      fill: 0x6b3814,
      fontWeight: '900',
    });
    leftTitle.anchor.set(0.5);
    leftTitle.position.set(L.alcoveLeftX, L.alcoveY - cardH * 0.28);
    leftTitle.resolution = 2;
    bgWrap.addChild(leftTitle);

    this.alcoveLayer.addChildAt(bgWrap, 0);

    this.feverStatusText.position.set(L.alcoveLeftX, L.alcoveY + cardH * 0.27);
    this.comboAlcoveRoot.position.set(L.alcoveRightX, L.alcoveY - 2);
    this.comboAlcoveMainText.position.set(0, -13);
    this.comboAlcoveSubText.position.set(0, 17);

    this.refreshFeverGauge();
    this.refreshComboAlcove();
  }

  private refreshFeverGauge(): void {
    const L = this.layout;
    const g = this.feverGaugeGraphics;
    g.clear();
    const cx = L.alcoveLeftX;
    const cy = L.alcoveY + 2;
    const count = FRUIT_SLICE_FEVER_CHARGE_MAX;
    const spacing = 34;
    const startX = cx - ((count - 1) * spacing) / 2;

    for (let i = 0; i < count; i += 1) {
      const px = startX + i * spacing;
      const lit = i < this.feverCharge;
      if (lit) {
        g.beginFill(0xffd24a, 0.36);
        g.drawCircle(px, cy, 14);
        g.endFill();
      }
      g.beginFill(lit ? 0xffa61a : 0xdcc7a4, 1);
      g.lineStyle(2.4, lit ? 0x733208 : 0x8f6b48, 1);
      g.drawCircle(px, cy, 10.5);
      g.endFill();
      if (lit) {
        g.lineStyle(0);
        g.beginFill(0xfff8c2, 0.9);
        g.drawCircle(px - 3, cy - 3, 3.2);
        g.endFill();
      }
    }

    if (this.feverCharge >= FRUIT_SLICE_FEVER_CHARGE_MAX) {
      this.feverStatusText.text = '必杀横斩蓄满!';
      this.feverStatusText.style.fill = 0xd9480f;
    } else if (this.feverCharge >= 3) {
      this.feverStatusText.text = `再切 ${FRUIT_SLICE_FEVER_CHARGE_MAX - this.feverCharge} 对触发必杀`;
      this.feverStatusText.style.fill = 0xc95c10;
    } else {
      this.feverStatusText.text = '满5自动必杀横斩';
      this.feverStatusText.style.fill = 0x7a4a24;
    }
  }

  private refreshComboAlcove(): void {
    if (this.combo >= 2) {
      this.comboAlcoveMainText.text = `x${this.combo} 连切!`;
      this.comboAlcoveMainText.style.fill = this.combo >= 5 ? 0xe03d14 : 0xe86e14;
      const bonus = Math.min(
        FRUIT_SLICE_COMBO_BONUS_MAX,
        Math.max(0, this.combo - 1) * FRUIT_SLICE_COMBO_BONUS_STEP,
      );
      this.comboAlcoveSubText.text = `连切加分 +${bonus}`;
      this.comboAlcoveSubText.style.fill = 0xa34212;
      return;
    }
    if (this.score >= FRUIT_SLICE_SPECIAL_META.ice.unlockScore) {
      this.comboAlcoveMainText.text = '三特果已解锁';
      this.comboAlcoveMainText.style.fill = 0x2c7840;
      this.comboAlcoveSubText.text = '鎏金 · 爆汁 · 冰爽';
      this.comboAlcoveSubText.style.fill = 0x7d4c24;
    } else if (this.score >= FRUIT_SLICE_SPECIAL_META.gold.unlockScore) {
      this.comboAlcoveMainText.text = '特色鲜果登场';
      this.comboAlcoveMainText.style.fill = 0xc96c14;
      this.comboAlcoveSubText.text = this.score >= FRUIT_SLICE_SPECIAL_META.bomb.unlockScore
        ? '鎏金双倍 · 爆汁炸邻'
        : '鎏金果双倍分+金币';
      this.comboAlcoveSubText.style.fill = 0x7d4c24;
    } else {
      this.comboAlcoveMainText.text = '空隙顺滑下落';
      this.comboAlcoveMainText.style.fill = 0x6b3a16;
      this.comboAlcoveSubText.text = '先移阻挡 · 同果切消';
      this.comboAlcoveSubText.style.fill = 0x8c5a32;
    }
  }

  /** 底部黄金拇指道具栏（与每日限定同款 3D 蓝釉大按钮，有库存一键直用！） */
  private buildBottomToolDock(): void {
    const setupTool = (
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
        fontSize: 20,
        fill: 0xfffef8,
        fontWeight: '900',
        stroke: 0x3b200e,
        strokeThickness: 4.5,
        lineJoin: 'round',
      });
      txt.name = 'toolLabel';
      txt.anchor.set(0.5);
      txt.resolution = 2;
      root.addChild(txt);

      // 库存红标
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
      vPill.beginFill(0xff9a1f, 1);
      vPill.lineStyle(2.4, 0x4b220c, 1);
      vPill.drawCircle(0, 0, 16);
      vPill.endFill();
      const vid = createStorybookVideoIcon(0.52);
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
      this.dockLayer.addChild(root);
    };

    setupTool(this.toolElimRoot, this.toolElimSprite, 'eliminate', '切消', 0);
    setupTool(this.toolShuffleRoot, this.toolShuffleSprite, 'shuffle', '打乱', 1);
  }

  private layoutBottomToolDock(): void {
    const L = this.layout;
    // 底部雕刻暖木双钮托盘（收紧宽度消除中间空档，呼应全游暖木手绘语言）
    const oldBg = this.dockLayer.getChildByName('dockTrayBg');
    if (oldBg) {
      this.dockLayer.removeChild(oldBg);
      oldBg.destroy({ children: true });
    }
    const dockW = L.compact ? 336 : 368;
    const dockH = L.dockHeight;
    const dockBg = new PIXI.Graphics();
    dockBg.name = 'dockTrayBg';
    dockBg.beginFill(0x184727, 0.28);
    dockBg.drawRoundedRect(-dockW / 2 + 2, -dockH / 2 + 6, dockW, dockH, dockH / 2);
    dockBg.endFill();
    dockBg.beginFill(0x8c4b1a, 1);
    dockBg.lineStyle(3.6, 0x46220e, 1);
    dockBg.drawRoundedRect(-dockW / 2, -dockH / 2 + 3, dockW, dockH, dockH / 2);
    dockBg.endFill();
    dockBg.beginFill(0xc97b32, 1);
    dockBg.lineStyle(3.6, 0x46220e, 1);
    dockBg.drawRoundedRect(-dockW / 2, -dockH / 2, dockW, dockH - 3, dockH / 2);
    dockBg.endFill();
    dockBg.lineStyle(0);
    dockBg.beginFill(0xf8e9c8, 0.94);
    dockBg.drawRoundedRect(-dockW / 2 + 8, -dockH / 2 + 7, dockW - 16, dockH - 18, (dockH - 18) / 2);
    dockBg.endFill();
    dockBg.position.set(L.tubeCenterX, L.dockCenterY);
    this.dockLayer.addChildAt(dockBg, 0);

    const size = L.toolBtnSize;
    const placeBtn = (root: PIXI.Container, sp: PIXI.Sprite, x: number, idx: number) => {
      root.position.set(x, L.dockCenterY - 2);
      root.hitArea = new PIXI.Rectangle(-size * 0.62, -size * 0.62, size * 1.24, size * 1.24);
      if (sp.texture && sp.texture !== PIXI.Texture.EMPTY && sp.texture.width > 2) {
        const s = size / Math.max(sp.texture.width, sp.texture.height);
        sp.scale.set(s);
      }
      const lbl = root.getChildByName('toolLabel') as PIXI.Text | null;
      if (lbl) {
        lbl.position.set(0, size * 0.28);
      }
      const badge = this.fruitToolBadges[idx];
      if (badge) badge.position.set(size * 0.38, -size * 0.38);
      const vid = this.fruitToolVideoIcons[idx];
      if (vid) vid.position.set(size * 0.38, -size * 0.38);
    };

    placeBtn(this.toolElimRoot, this.toolElimSprite, L.toolElimX, 0);
    placeBtn(this.toolShuffleRoot, this.toolShuffleSprite, L.toolShuffleX, 1);
    this.refreshFruitToolInventoryBadges();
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

  /** 库存 > 0 直接一键秒放（零弹窗打断）；零库存或满次才弹暖木 9-Slice 获取窗 */
  private onToolButtonTap(kind: FruitSliceToolKind): void {
    if (this.gameOver || this.toolRewardedAdBusy) {
      return;
    }
    if (this.isFruitSliceToolLimitReached(kind)) {
      this.spawnCenterBanner(`本局${kind === 'eliminate' ? '切消' : '打乱'}已达 ${FRUIT_SLICE_TOOL_ROUND_LIMIT} 次上限`);
      return;
    }
    if (!this.canApplyFruitSliceTool(kind)) {
      return;
    }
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
    const title = kind === 'eliminate' ? '切消道具' : '打乱道具';
    const descText = kind === 'eliminate'
      ? '直接斩碎切果筒最顶端的阻挡孤果\n（若架上有同果则一并清掉，本刀不计分）'
      : '用旋风重新排布架上鲜果，\n并为你留出与筒顶可凑对的新机会！';
    const used = this.getFruitSliceToolUseCount(kind);
    const limitReached = this.isFruitSliceToolLimitReached(kind);

    const { root, panel } = createStorybookModalShell(title, 496, 404, () => {
      AudioManager.playButtonSound();
      this.hideToolHelpPanel();
    }, true);

    const card = createParchmentCard(410, 150);
    card.position.set(0, -68);
    panel.addChild(card);

    // 道具图标预览
    const iconTex = kind === 'eliminate' ? this.toolElimSprite.texture : this.toolShuffleSprite.texture;
    if (iconTex && iconTex !== PIXI.Texture.EMPTY) {
      const icon = new PIXI.Sprite(iconTex);
      icon.anchor.set(0.5);
      icon.scale.set(66 / Math.max(1, Math.max(iconTex.width, iconTex.height)));
      icon.position.set(0, -104);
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
      wordWrapWidth: 368,
    });
    desc.anchor.set(0.5);
    desc.position.set(0, -34);
    desc.resolution = 2;
    panel.addChild(desc);

    const actionBtn = createActionBtn(
      limitReached ? '本局已达上限' : '免费使用一次',
      320,
      62,
      'green',
      () => {
        AudioManager.playButtonSound();
        void this.confirmToolByAd(kind);
      },
      { showAdIcon: !limitReached, disabled: limitReached, fontSize: 24 },
    );
    actionBtn.position.set(0, 74);
    panel.addChild(actionBtn);

    const usage = new PIXI.Text(`每局限使用 ${FRUIT_SLICE_TOOL_ROUND_LIMIT} 次（已用 ${used}/${FRUIT_SLICE_TOOL_ROUND_LIMIT}）`, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 18,
      fill: limitReached ? 0xd9452c : 0x7c4922,
      fontWeight: '900',
    });
    usage.anchor.set(0.5);
    usage.position.set(0, 136);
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
    if (this.toolRewardedAdBusy || this.isFruitSliceToolLimitReached(kind) || !this.canApplyFruitSliceTool(kind)) {
      return;
    }
    this.toolRewardedAdBusy = true;
    try {
      const result = await showRewardedAd({
        scene: `fruit_slice_tool_${kind}`,
        extra: { score: this.score },
      }, FRUIT_SLICE_REWARDED_AD_UNIT_ID);
      if (result === 'completed' || result === 'unavailable') {
        if (this.isFruitSliceToolLimitReached(kind) || !this.canApplyFruitSliceTool(kind)) {
          return;
        }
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
        this.spawnCenterBanner('切果筒现在是空的哦');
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
    if (this.gameOver || this.pipeBlockRemoved || this.pipeBlockAdBusy) {
      return;
    }
    this.pipeBlockAdBusy = true;
    try {
      const result = await showRewardedAd({
        scene: 'fruit_slice_remove_pipe_block',
        extra: { score: this.score },
      }, FRUIT_SLICE_REWARDED_AD_UNIT_ID);
      if (result === 'completed' || result === 'unavailable') {
        this.pipeBlockRemoved = true;
        this.pipePlugRoot.visible = false;
        this.spawnShockwave(this.layout.tubeCenterX, this.layout.plugCenterY, 0xffd76a, 24, 128, 0.45);
        this.relayoutPipeStackAfterBlockChange();
        this.spawnCenterBanner('木塞解锁 · 筒容 +2 格!');
        AudioManager.playBadgeUnlockSound();
      } else {
        this.spawnCenterBanner('看完视频即可移除木塞');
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
      const dur = 0.22;
      const tick = (): void => {
        if (entry.node.destroyed) {
          this.removeTransientTicker(tick);
          return;
        }
        elapsed += Game.ticker.deltaMS / 1000;
        const p = Math.min(1, elapsed / dur);
        const e = 1 - Math.pow(1 - p, 3);
        entry.node.y = startY + (targetY - startY) * e;
        if (p >= 1) {
          this.removeTransientTicker(tick);
        }
      };
      this.addTransientTicker(tick);
    }
  }

  /** 警戒线：精准落在透明玻璃筒口红沿处 */
  private redrawWarningLine(): void {
    const L = this.layout;
    const lineY = this.warningLineY();
    const x0 = L.tubeCenterX - L.tubeW * 0.52;
    const w = L.tubeW * 1.04;
    const g = this.warningLine;
    g.clear();
    g.beginFill(0xff3a3a, 0.26);
    g.drawRoundedRect(x0, lineY - 7, w, 14, 7);
    g.endFill();
    g.beginFill(0xff3a3a, 1);
    g.drawRoundedRect(x0, lineY - 2.5, w, 5, 2.5);
    g.endFill();
    let x = x0 + 6;
    while (x + 10 < x0 + w - 6) {
      g.beginFill(0xffffff, 0.88);
      g.drawRoundedRect(x, lineY - 1.5, 10, 3, 1.5);
      g.endFill();
      x += 18;
    }
    g.alpha = 0;
  }

  private warningLineY(): number {
    return this.layout.tubeTopY + 12;
  }

  private gridWarningLineY(): number {
    return this.layout.rackBottom + 24;
  }

  private redrawGridWarningLine(): void {
    const L = this.layout;
    const y = this.gridWarningLineY();
    const x0 = L.rackX + 14;
    const w = L.rackW - 28;
    const g = this.gridWarningLine;
    g.clear();
    g.beginFill(0xff3a3a, 0.18);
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
    const approachStart = 96;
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
    const pulse = 0.5 + 0.5 * Math.sin(this.warningPulseT);
    this.warningLine.alpha = Math.min(1, 0.35 + intensity * 0.65) * (0.35 + 0.65 * pulse);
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
    let targetBottom = -Infinity;
    for (const node of this.fruits) {
      if (node.state !== 'fixed' && node.state !== 'settled') continue;
      const bottom = node.y + node.radius;
      const projectedBottom = (node.__slideTo ?? node.y) + node.radius;
      if (bottom > visualBottom) visualBottom = bottom;
      if (projectedBottom > targetBottom) targetBottom = projectedBottom;
    }
    if (!Number.isFinite(visualBottom)) {
      this.gridWarningLine.alpha = 0;
      this.gridWarningOverflowT = 0;
      return false;
    }
    const dist = lineY - Math.max(visualBottom, targetBottom);
    const overflow = visualBottom >= lineY + GRID_OVERFLOW_TOLERANCE;
    const approachStart = 76;
    if (overflow) {
      this.gridWarningLine.alpha = 1;
      this.gridWarningOverflowT += dt;
      if (this.gridWarningOverflowT >= WARNING_OVERFLOW_GRACE_SECONDS) {
        this.failByOverflow('grid');
      }
      return true;
    }
    this.gridWarningOverflowT = 0;
    if (dist >= approachStart) {
      this.gridWarningLine.alpha = 0;
      this.gridWarningPulseT = 0;
      return false;
    }
    const intensity = 1 - Math.max(0, dist) / approachStart;
    this.gridWarningPulseT += dt * (5 + intensity * 8);
    const pulse = 0.5 + 0.5 * Math.sin(this.gridWarningPulseT);
    this.gridWarningLine.alpha = Math.min(1, 0.35 + intensity * 0.65) * (0.35 + 0.65 * pulse);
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

  private gridRowStep(): number {
    const rows = this.layout.fruitRows;
    const span = this.fruitBottomY - this.fruitTopY;
    return Math.max(54, span / Math.max(1, rows - 1));
  }

  private gridFruitX(
    col: number,
    row: number,
    cols: number,
    padX: number,
    cellW: number,
    W: number,
    jitter = 16,
  ): number {
    const rowStagger = row % 2 === 0 ? 0 : cellW * 0.32;
    const minX = padX + 8;
    const maxX = W - padX - 8;
    if (col === 0) {
      return Math.min(maxX, padX + cellW * (0.12 + Math.random() * 0.42));
    }
    if (col === cols - 1) {
      return Math.max(minX, W - padX - cellW * (0.12 + Math.random() * 0.42));
    }
    const base = padX + col * cellW + rowStagger;
    return Math.min(maxX, Math.max(minX, base + (Math.random() - 0.5) * jitter));
  }

  private isFruitGridSpotFree(x: number, y: number, radius: number, placed: FruitSliceNode[]): boolean {
    for (const other of [...this.fruits, ...placed]) {
      if (other.state !== 'fixed' && other.state !== 'settled') continue;
      const otherY = other.__slideTo ?? other.y;
      const dx = x - other.x;
      const dy = y - otherY;
      const need = (radius + other.radius) * 0.98;
      if (dx * dx + dy * dy < need * need) return false;
    }
    return true;
  }

  private findFruitGridSpot(
    col: number,
    row: number,
    cols: number,
    padX: number,
    cellW: number,
    W: number,
    baseY: number,
    radius: number,
    placed: FruitSliceNode[],
  ): { x: number; y: number } | null {
    for (let i = 0; i < 24; i += 1) {
      const candidate = {
        x: this.gridFruitX(col, row, cols, padX, cellW, W, col === 0 || col === cols - 1 ? 12 : 18),
        y: baseY + (Math.random() - 0.5) * 14,
      };
      if (this.isFruitGridSpotFree(candidate.x, candidate.y, radius, placed)) {
        return candidate;
      }
    }
    return null;
  }

  private compactFruitsDownByRows(minRows = 0): number {
    if (this.fruits.length === 0) return 0;
    let lowestBottom = -Infinity;
    for (const node of this.fruits) {
      if (node.state !== 'fixed' && node.state !== 'settled') continue;
      const targetY = node.__slideTo ?? node.y;
      if (targetY + node.radius > lowestBottom) {
        lowestBottom = targetY + node.radius;
      }
    }
    if (lowestBottom === -Infinity) return 0;
    const rowStep = this.gridRowStep();
    const roomRows = Math.max(0, Math.floor((this.fruitBottomY - lowestBottom) / rowStep));
    const rows = Math.max(roomRows, minRows);
    if (rows <= 0) return 0;
    const shift = rows * rowStep;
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

  /** 把左侧（或镜像右侧）导流板归一化位置 t in [0,1] (0=外缘, 1=内缘) 映射为世界 Y */
  private computeEdgeWorldY(
    _side: 'left' | 'right',
    t: number,
    boardH: number,
    baseY: number,
  ): number | null {
    const edge = this.boardLeftEdge;
    if (!edge) return null;
    // 左右板完全镜像共用同一条采样曲线：t=0 恒为外缘高点，t=1 恒为内缘低点
    const texY = sampleEdgeAt(edge, t);
    return baseY - boardH + (texY * boardH) / Math.max(1, edge.texH);
  }

  private getBestResumeCheckpoint(): number | null {
    const best = getFruitSliceBestScore();
    let checkpoint = 0;
    for (const tier of FRUIT_SLICE_COIN_TIERS) {
      if (best >= tier.minScore && tier.minScore > checkpoint) {
        checkpoint = tier.minScore;
      }
    }
    return checkpoint > 0 ? checkpoint : null;
  }

  private showStartChoiceOrStartRound(source: FruitSliceStartChoiceSource): void {
    const checkpoint = this.getBestResumeCheckpoint();
    if (!checkpoint) {
      this.startRound(0, source);
      return;
    }
    this.showFruitSliceStartChoiceOverlay(checkpoint, source);
  }

  private getFruitSliceStageLabelForScore(score: number): string {
    const stageIndex = getFruitSliceStageIndex(score);
    return FRUIT_SLICE_STAGES[stageIndex]?.label ?? FRUIT_SLICE_STAGES[0]!.label;
  }

  private showFruitSliceStartChoiceOverlay(checkpoint: number, source: FruitSliceStartChoiceSource): void {
    this.hideEndOverlay();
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
        analytics.track('fruit_slice_checkpoint_start', {
          mode: 'fruit_slice',
          checkpoint,
          best_score: best,
          source,
        });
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
    this.resetFruitSpawnBounds();
    this.score = normalizedInitialScore;
    this.lastCoinReward = null;
    this.combo = 0;
    this.lastComboAt = 0;
    this.feverCharge = 0;
    this.feverTriggerBusy = false;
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
    this.pipePlugRoot.visible = true;
    this.layoutPipeProps();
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
    this.generateInitialFruits();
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

  private resetFruitSpawnBounds(): void {
    this.fruitTopY = this.initialFruitTopY;
    this.fruitBottomY = this.initialFruitBottomY;
    this.redrawGridWarningLine();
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

  private generateInitialFruits(): void {
    const L = this.layout;
    const W = L.width;
    const rows = L.fruitRows;
    const cols = L.fruitCols;
    const padX = L.rackX + 54;
    const cellW = (W - padX * 2) / Math.max(1, cols - 1);
    const cellH = (this.fruitBottomY - this.fruitTopY) / Math.max(1, rows - 1);
    const activeIds = getFruitSliceActiveFruitIds(this.score);
    const targetCount = Math.min(FRUIT_SLICE_PHYSICS.fruitCount, rows * cols);
    const balancedIds = pickBalancedRefillIds(targetCount, activeIds, null, []);
    let created = 0;
    const placed: FruitSliceNode[] = [];

    for (let r = 0; r < rows && created < targetCount; r += 1) {
      for (let c = 0; c < cols && created < targetCount; c += 1) {
        const fruitId = balancedIds[created] ?? activeIds[Math.floor(Math.random() * activeIds.length)]!;
        const radius = this.getFruitRadius(fruitId);
        const baseY = this.fruitTopY + r * cellH;
        const spot = this.findFruitGridSpot(c, r, cols, padX, cellW, W, baseY, radius, placed);
        if (!spot) continue;
        const specialKind = rollSpecialFruitKind(this.score);
        const node = this.createFruitNode(fruitId, radius, specialKind);
        node.position.set(spot.x, spot.y);
        node.rotation = (Math.random() - 0.5) * 0.28;
        this.fruitLayer.addChild(node);
        this.fruits.push(node);
        placed.push(node);
        created += 1;
      }
    }
    this.refreshFruitDepth();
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

    // 柔和壁面落地影（让整果从浅薄荷底板立体浮出）
    const shadow = new PIXI.Graphics();
    shadow.beginFill(0x28452a, 0.17);
    shadow.drawEllipse(2, 5, radius * 0.88, radius * 0.78);
    shadow.endFill();
    wrap.addChild(shadow);

    // 若为特色鲜果，挂一层轻柔旋转光环
    if (specialKind) {
      const aura = this.buildSpecialFruitAura(specialKind, radius);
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

    if (specialKind) {
      wrap.addChild(this.buildSpecialCornerChip(specialKind, radius));
    }

    wrap.eventMode = 'static';
    wrap.cursor = 'pointer';
    wrap.hitArea = new PIXI.Circle(0, 0, radius * 1.12);
    wrap.on('pointertap', () => this.onFruitTap(wrap));
    return wrap;
  }

  private buildSpecialFruitAura(kind: FruitSliceSpecialKind, radius: number): PIXI.Container {
    const meta = FRUIT_SLICE_SPECIAL_META[kind];
    const aura = new PIXI.Container();
    const glow = createSoftWarmAuraSprite(radius * 2.55, meta.glowColor, 0.56);
    aura.addChild(glow);

    const ring = new PIXI.Graphics();
    ring.lineStyle(2.6, meta.ringColor, 0.85);
    const segs = 6;
    for (let i = 0; i < segs; i += 1) {
      const a0 = (Math.PI * 2 * i) / segs;
      const a1 = a0 + 0.55;
      ring.moveTo(Math.cos(a0) * (radius + 3), Math.sin(a0) * (radius + 3));
      ring.arc(0, 0, radius + 3, a0, a1);
    }
    aura.addChild(ring);
    return aura;
  }

  private buildSpecialCornerChip(kind: FruitSliceSpecialKind, radius: number): PIXI.Container {
    const meta = FRUIT_SLICE_SPECIAL_META[kind];
    const chip = new PIXI.Container();
    chip.position.set(radius * 0.62, -radius * 0.62);
    const bg = new PIXI.Graphics();
    bg.beginFill(meta.ringColor, 1);
    bg.lineStyle(2.2, 0xfffef4, 1);
    bg.drawCircle(0, 0, 12);
    bg.endFill();
    const sym = kind === 'gold' ? '金' : kind === 'bomb' ? '爆' : '冰';
    const txt = new PIXI.Text(sym, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 13,
      fill: 0xfffef8,
      fontWeight: '900',
    });
    txt.anchor.set(0.5);
    txt.resolution = 2;
    chip.addChild(bg, txt);
    return chip;
  }

  private collectStaticFruitBodies(exclude?: FruitSliceNode): FruitSliceNode[] {
    const out = this.staticBodiesScratch;
    out.length = 0;
    for (let i = 0; i < this.fruits.length; i += 1) {
      const f = this.fruits[i]!;
      if (f === exclude || f.destroyed) continue;
      if (f.state === 'fixed' || f.state === 'settled') {
        out.push(f);
      }
    }
    return out;
  }

  private onFruitTap(node: FruitSliceNode): void {
    if (this.gameOver || node.state === 'enteringPipe' || node.state === 'pipe') {
      return;
    }
    if (this.isTutorialActive()) {
      this.handleTutorialFruitTap(node);
      return;
    }

    const minX = WALL_PADDING + node.radius;
    const maxX = Game.logicWidth - WALL_PADDING - node.radius;
    const staticBodies = this.collectStaticFruitBodies(node);
    const immediateBlockers = findImmediateBlockers(node, staticBodies, minX, maxX);

    // 结合型物理：若正下方完全被下排水果封死无空隙，先轻震阻挡果提示「移走下面腾空位」
    if (immediateBlockers.length > 0) {
      Haptics.light();
      AudioManager.playButtonSound();
      this.triggerBlockedWiggle(node, immediateBlockers);
      return;
    }

    Haptics.light();
    AudioManager.playScoopSound();
    node.releaseX = node.x;
    node.releaseY = node.y;
    const originX = node.x;
    const originY = node.y;
    const originR = node.radius;
    this.releaseFruit(node, (Math.random() - 0.5) * 44);
    // 移走下方阻挡后，立刻唤醒上方曾被卡住的 settled 水果让它们顺缝自然滑落！
    this.wakeSettledFruitsAbove(originX, originY, originR);
  }

  /** 当某颗阻挡果被移走腾出空位时，自动唤醒正上方曾经被卡停的 settled 水果顺着新空隙滑落 */
  private wakeSettledFruitsAbove(vacatedX: number, vacatedY: number, vacatedR: number): void {
    for (let i = 0; i < this.fruits.length; i += 1) {
      const candidate = this.fruits[i]!;
      if (candidate.destroyed || candidate.state !== 'settled') continue;
      if (candidate.y >= vacatedY + 8) continue;
      const dx = Math.abs(candidate.x - vacatedX);
      const dy = vacatedY - candidate.y;
      if (dx <= (candidate.radius + vacatedR) * 1.45 && dy <= (candidate.radius + vacatedR) * 3.2) {
        const pullDir = vacatedX >= candidate.x ? 1 : -1;
        this.releaseFruit(candidate, pullDir * 72);
      }
    }
  }

  private isTutorialActive(): boolean {
    return this.tutorialStep !== 'idle' && this.tutorialStep !== 'done';
  }

  private handleTutorialFruitTap(node: FruitSliceNode): void {
    if (node !== this.tutorialTarget || (this.tutorialStep !== 'first' && this.tutorialStep !== 'second')) {
      this.pulseTutorialTarget();
      return;
    }
    Haptics.light();
    AudioManager.playScoopSound();
    node.releaseX = node.x;
    node.releaseY = node.y;
    this.releaseFruit(node, (Math.random() - 0.5) * 40);
    if (this.tutorialStep === 'first') {
      this.tutorialStep = 'second';
      this.tutorialTarget = this.tutorialTargets[1] ?? null;
      this.scheduleTutorial(() => {
        if (this.tutorialStep === 'second' && this.tutorialTarget) {
          this.showTutorialFruitStep(this.tutorialTarget, '再点一颗相同鲜果，落入切果筒即刻切开!');
        }
      }, 360);
      return;
    }
    this.tutorialStep = 'waitingMatch';
    this.tutorialTarget = null;
    this.showTutorialMessage('有空隙会自然滑落，被挡住需先移走下方腾空位');
  }

  private startTutorialIfNeeded(): void {
    if (this.isTutorialActive() || this.tutorialStep === 'done' || isFruitSliceTutorialDone()) {
      return;
    }
    const pair = this.findTutorialPair();
    if (!pair) return;
    this.tutorialTargets = pair;
    this.tutorialStep = 'first';
    this.tutorialTarget = pair[0];
    this.showTutorialFruitStep(pair[0], '先点最下排鲜果，让它顺滑道滚进切果筒');
  }

  private findTutorialPair(): [FruitSliceNode, FruitSliceNode] | null {
    const fixedFruits = this.fruits
      .filter((node) => node.state === 'fixed')
      .sort((a, b) => b.y - a.y);
    if (fixedFruits.length < 2) return null;
    const bottomY = fixedFruits[0]!.y;
    const bottomRow = fixedFruits.filter((node) => node.y >= bottomY - 76);
    const pairInBottomRow = this.findSameFruitPair(bottomRow);
    if (pairInBottomRow) return pairInBottomRow;
    const nearbyPair = this.findSameFruitPair(fixedFruits.slice(0, Math.min(12, fixedFruits.length)));
    if (nearbyPair) return nearbyPair;
    const fallback: [FruitSliceNode, FruitSliceNode] = [fixedFruits[0]!, fixedFruits[1]!];
    this.setFruitNodeVisual(fallback[1], fallback[0].fruitId);
    return fallback;
  }

  private findSameFruitPair(nodes: FruitSliceNode[]): [FruitSliceNode, FruitSliceNode] | null {
    const groups = new Map<FruitId, FruitSliceNode[]>();
    for (const node of nodes) {
      const group = groups.get(node.fruitId) || [];
      group.push(node);
      groups.set(node.fruitId, group);
    }
    const candidates = [...groups.values()]
      .filter((group) => group.length >= 2)
      .map((group) => group.sort((a, b) => b.y - a.y).slice(0, 2) as [FruitSliceNode, FruitSliceNode])
      .sort((a, b) => b[0].y + b[1].y - (a[0].y + a[1].y));
    return candidates[0] || null;
  }

  private setFruitNodeVisual(node: FruitSliceNode, fruitId: FruitId): void {
    node.fruitId = fruitId;
    node.radius = this.getFruitRadius(fruitId);
    node.hitArea = new PIXI.Circle(0, 0, node.radius * 1.12);
    const tex = TextureCache.get(fruitSliceV2TextureKey(fruitId));
    if (tex && tex !== PIXI.Texture.EMPTY && node.fruitSprite) {
      node.fruitSprite.texture = tex;
      node.fruitSprite.scale.set(this.getFruitSpriteScale(fruitId, node.radius, tex));
    }
  }

  private ensureTutorialOverlay(): void {
    this.tutorialGuideOverlay.setHandTexture(TextureCache.get('fruit_slice_ui_tutorial_hand'));
    this.tutorialGuideOverlay.show();
  }

  private showTutorialFruitStep(target: FruitSliceNode, message: string): void {
    if (target.destroyed || !target.parent) return;
    this.tutorialTarget = target;
    this.tutorialGuideOverlay.setCaption(message);
    this.tutorialGuideOverlay.setHandFacing('down');
    this.tutorialGuideOverlay.enableTapCatcher(null);
    this.tutorialGuideOverlay.setHighlight({
      kind: 'circle',
      cx: target.x,
      cy: target.y,
      r: target.radius + 14,
    });
    this.ensureTutorialOverlay();
  }

  private showTutorialMessage(message: string, x = Game.logicWidth / 2, y = Game.logicHeight * 0.45): void {
    const safeX = Math.min(Game.logicWidth - 180, Math.max(180, x));
    const safeY = Math.min(Game.logicHeight - 120, Math.max(120, y));
    this.tutorialGuideOverlay.setCaption(message);
    this.tutorialGuideOverlay.setHandFacing(safeY < Game.logicHeight * 0.34 ? 'up' : 'down');
    this.tutorialGuideOverlay.enableTapCatcher(null);
    this.tutorialGuideOverlay.setHighlight({
      kind: 'rect',
      cx: safeX,
      cy: safeY,
      w: Math.min(370, Game.logicWidth - 84),
      h: 84,
      cornerR: 28,
    });
    this.ensureTutorialOverlay();
  }

  private pulseTutorialTarget(): void {
    const target = this.tutorialTarget;
    if (!target) return;
    this.showTutorialFruitStep(target, this.tutorialStep === 'second'
      ? '请点击高亮的相同鲜果'
      : '先点击高亮的下排鲜果');
  }

  private onTutorialScoreAdded(): void {
    if (this.tutorialStep !== 'waitingMatch') return;
    this.tutorialStep = 'score';
    this.tutorialTarget = null;
    this.showTutorialMessage('连切满 5 次自动触发「必杀横斩」清空筒顶孤果!', this.layout.alcoveLeftX, this.layout.alcoveY);
    this.scheduleTutorial(() => this.completeTutorial(), 2600);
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
      const index = this.tutorialTimers.indexOf(timer);
      if (index >= 0) this.tutorialTimers.splice(index, 1);
      callback();
    }, delayMs);
    this.tutorialTimers.push(timer);
  }

  private clearTutorialTimers(): void {
    while (this.tutorialTimers.length > 0) {
      const timer = this.tutorialTimers.pop();
      if (timer !== undefined) clearTimeout(timer);
    }
  }

  private hideTutorialOverlay(): void {
    this.clearTutorialTimers();
    this.tutorialGuideOverlay.hide();
    this.tutorialTargets = [];
    this.tutorialTarget = null;
    if (this.tutorialStep !== 'done') {
      this.tutorialStep = 'idle';
    }
  }

  private releaseFruit(node: FruitSliceNode, vx = 0): void {
    node.state = 'falling';
    node.vx = vx;
    node.vy = Math.max(node.vy, 140);
    node.stableFrames = 0;
    node.eventMode = 'none';
    node.cursor = 'default';
    node.zIndex = 100000 + Math.round(node.y);
  }

  private updateFallingFruit(node: FruitSliceNode, dt: number): void {
    node.vy = Math.min(FRUIT_SLICE_PHYSICS.maxFallSpeed, node.vy + FRUIT_SLICE_PHYSICS.gravity * dt);
    node.x += node.vx * dt;
    node.y += node.vy * dt;
    node.rotation += (node.vx * 0.0014 + 0.8) * dt;

    const minX = WALL_PADDING + node.radius;
    const maxX = Game.logicWidth - WALL_PADDING - node.radius;
    if (node.x < minX) {
      node.x = minX;
      node.vx = Math.abs(node.vx) * FRUIT_SLICE_PHYSICS.bounce;
    } else if (node.x > maxX) {
      node.x = maxX;
      node.vx = -Math.abs(node.vx) * FRUIT_SLICE_PHYSICS.bounce;
    }

    if (this.tryEnterPipe(node)) {
      return;
    }

    // 结合型空隙判定：有缝则顺肩自然滑落，被下方两果/满排挡死则真实卡停
    const staticBodies = this.collectStaticFruitBodies(node);
    const col = resolveGapAwareFruitCollisions(node, staticBodies, minX, maxX, FRUIT_SLICE_PHYSICS.bounce);
    if (col.blocked) {
      this.settleFruit(node);
      this.triggerBlockedWiggle(node, col.blockers);
      return;
    }

    if (this.resolveBoardRoll(node, dt)) {
      return;
    }

    const geometry = this.boardGeometry;
    const fallThroughY = geometry ? geometry.surfaceInnerY + node.radius * 1.8 : this.layout.tubeTopY + 80;
    if (node.y + node.radius >= fallThroughY) {
      node.y = this.boardSurfaceYAt(node.x) ?? ((geometry?.surfaceInnerY ?? this.layout.tubeTopY) - node.radius);
      this.releaseFruit(node, node.x < this.pipeStackCenterX() ? BOARD_ROLL_MAX_SPEED : -BOARD_ROLL_MAX_SPEED);
    }
  }

  private resolveBoardRoll(node: FruitSliceNode, dt: number): boolean {
    const surfaceY = this.boardSurfaceYAt(node.x);
    if (surfaceY === null || node.y + node.radius < surfaceY) {
      return false;
    }
    const centerX = this.pipeStackCenterX();
    const dir = node.x < centerX ? 1 : -1;
    node.y = surfaceY - node.radius;
    node.vy = Math.max(0, Math.min(70, node.vy * FRUIT_SLICE_PHYSICS.bounce));
    node.vx = Math.max(
      -BOARD_ROLL_MAX_SPEED,
      Math.min(BOARD_ROLL_MAX_SPEED, node.vx + dir * BOARD_ROLL_ACCEL * dt),
    );
    node.rotation += dir * Math.max(0.08, Math.abs(node.vx) * 0.0036) * dt * 60;
    return true;
  }

  private tryEnterPipe(node: FruitSliceNode): boolean {
    const geometry = this.boardGeometry;
    if (!geometry) return false;
    const enterPad = node.radius * 0.42;
    const withinGap = node.x > geometry.leftInnerX - enterPad && node.x < geometry.rightInnerX + enterPad;
    if (!withinGap || node.y + node.radius < geometry.surfaceInnerY - node.radius * 0.35) {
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
    node.stableFrames += 1;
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
    const targetScale = this.layout.pipeFruitRadius / Math.max(1, node.radius);
    const slotIndex = this.pipeStack.length + this.pendingPipeSlots;
    this.pendingPipeSlots += 1;
    const slot = this.pipeSlot(slotIndex);
    node.__pipeSlot = slot;
    const startRot = node.rotation;
    let elapsed = 0;
    const duration = 0.16;
    node.zIndex = 200000;

    const tick = (): void => {
      if (node.destroyed) {
        this.removeTransientTicker(tick);
        this.pendingPipeSlots = Math.max(0, this.pendingPipeSlots - 1);
        return;
      }
      elapsed += Game.ticker.deltaMS / 1000;
      const p = Math.min(elapsed / duration, 1);
      const e = 1 - (1 - p) * (1 - p);
      node.x = startX + (slot.x - startX) * e;
      node.y = startY + (slot.y - startY) * e + Math.sin(p * Math.PI) * 10;
      node.scale.set(startScale + (targetScale - startScale) * e);
      node.rotation = startRot + (slot.rotation - startRot) * e;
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
      const sliceX = this.pipeStackCenterX();
      const specialA = top.specialKind;
      const specialB = node.specialKind;

      top.node.parent?.removeChild(top.node);
      top.node.destroy({ children: true });
      node.destroy({ children: true });

      this.hitStopRemaining = 0.028;
      this.triggerScreenShake(3.8, 0.13);
      this.spawnSliceBurst(fruitId, sliceX, sliceY, false);

      const isGold = specialA === 'gold' || specialB === 'gold';
      const isBomb = specialA === 'bomb' || specialB === 'bomb';
      const isIce = specialA === 'ice' || specialB === 'ice';

      this.addScore(fruitId, { multiplier: isGold ? 2 : 1, tag: isGold ? '鎏金双倍' : undefined });
      AudioManager.playOrderCompleteSound();

      // 特色鲜果触发效果
      if (isGold) {
        this.triggerGoldFruitBonus(sliceX, sliceY);
      }
      if (isBomb) {
        this.triggerBombFruitBlast(sliceX, sliceY);
      }

      // 连切刀气充能（普通 +1，冰爽果额外 +2！）
      this.advanceFeverCharge(isIce ? 3 : 1, isIce, sliceX, sliceY);

      this.refillIfNeeded();
      this.updateHud();
      return;
    }

    this.pipeStackLayer.addChild(node);
    node.state = 'pipe';
    const stackIndex = this.pipeStack.length;
    const slot = this.pipeSlot(stackIndex);
    const pipeScale = this.layout.pipeFruitRadius / Math.max(1, node.radius);
    node.scale.set(pipeScale);
    node.position.set(slot.x, slot.y);
    node.rotation = slot.rotation;
    node.__pipeSlot = slot;
    node.zIndex = 10000 + stackIndex;
    this.pipeStack.push({ node, fruitId, specialKind: node.specialKind });
    this.updateHud();

    if (this.pipeStack.length >= FRUIT_SLICE_PHYSICS.pipeCapacity) {
      this.finishRound('pipe_capacity');
    } else {
      this.refillIfNeeded();
    }
  }

  private triggerGoldFruitBonus(x: number, y: number): void {
    if (this.goldCoinsEarnedThisRound >= FRUIT_SLICE_GOLD_COIN_CAP_PER_ROUND) {
      return;
    }
    const grant = Math.min(
      FRUIT_SLICE_GOLD_COINS_PER_SLICE,
      FRUIT_SLICE_GOLD_COIN_CAP_PER_ROUND - this.goldCoinsEarnedThisRound,
    );
    this.goldCoinsEarnedThisRound += grant;
    addCoins(grant);
    this.spawnFloatingMiniCoin(x, y, grant);
  }

  private spawnFloatingMiniCoin(fromX: number, fromY: number, amount: number): void {
    const wrap = new PIXI.Container();
    const icon = createCoinIcon(26);
    const txt = new PIXI.Text(`+${amount}`, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 20,
      fill: 0xffe44d,
      fontWeight: '900',
      stroke: 0x6e2c0a,
      strokeThickness: 4,
    });
    txt.anchor.set(0, 0.5);
    txt.position.set(16, 0);
    wrap.addChild(icon, txt);
    wrap.position.set(fromX, fromY);
    this.textEffectLayer.addChild(wrap);

    const targetX = this.coinBar.x + 24;
    const targetY = this.coinBar.y;
    let elapsed = 0;
    const dur = 0.65;
    const tick = (): void => {
      if (wrap.destroyed) {
        this.removeTransientTicker(tick);
        return;
      }
      elapsed += Game.ticker.deltaMS / 1000;
      const p = Math.min(1, elapsed / dur);
      const e = p * p;
      wrap.x = fromX + (targetX - fromX) * e;
      wrap.y = fromY + (targetY - fromY) * e - Math.sin(p * Math.PI) * 72;
      wrap.scale.set(1.1 - 0.35 * p);
      if (p >= 1) {
        this.removeTransientTicker(tick);
        wrap.parent?.removeChild(wrap);
        wrap.destroy({ children: true });
        this.coinBar.refresh();
        this.coinBar.bump();
      }
    };
    this.addTransientTicker(tick);
  }

  /** 爆汁炸弹果：顺带炸消通道内最顶端的 1 颗异类孤果！ */
  private triggerBombFruitBlast(x: number, y: number): void {
    this.spawnShockwave(x, y, 0xff6b35, 24, 152, 0.42);
    this.triggerScreenShake(6.5, 0.16);
    const victim = this.pipeStack.pop();
    if (!victim) return;
    const vx = victim.node.x;
    const vy = victim.node.y;
    victim.node.parent?.removeChild(victim.node);
    victim.node.destroy({ children: true });
    this.spawnSliceBurst(victim.fruitId, vx, vy, false);
    this.addScore(victim.fruitId, { multiplier: 1, tag: '爆汁连消', countCombo: false });
  }

  /** 连切刀气充能（满 5 自动释放主厨横刀「必杀月牙横斩」！） */
  private advanceFeverCharge(amount: number, isIceBoost: boolean, fxX: number, fxY: number): void {
    if (isIceBoost) {
      this.spawnShockwave(fxX, fxY, 0x62e6ff, 18, 126, 0.36);
      this.spawnCenterBanner('冰爽急充 · 刀气 +3!');
    }
    this.feverCharge = Math.min(FRUIT_SLICE_FEVER_CHARGE_MAX, this.feverCharge + amount);
    this.refreshFeverGauge();
    if (this.feverCharge >= FRUIT_SLICE_FEVER_CHARGE_MAX && !this.feverTriggerBusy) {
      this.feverTriggerBusy = true;
      const t = this.trackTimer(setTimeout(() => {
        this.finishTimer(t);
        this.triggerAutoFeverMegaSlash();
      }, 170));
    }
  }

  /** 自动必杀月牙横斩：主厨横刀蓄满金焰自动挥斩，清掉通道顶层最多 2 颗孤果（无孤果则斩架底鲜果）+ 双倍分！ */
  private triggerAutoFeverMegaSlash(): void {
    this.feverTriggerBusy = false;
    if (this.gameOver) return;
    this.feverCharge = 0;
    this.refreshFeverGauge();

    const L = this.layout;
    this.hitStopRemaining = 0.048;
    this.triggerScreenShake(8.5, 0.22);
    Haptics.medium();
    AudioManager.playBadgeUnlockSound();
    this.spawnCenterBanner('必杀月牙横斩!');

    // 底部主厨横刀金焰挥扫 + 巨型金色月牙刀气波直冲切果筒顶！
    this.playPipeKnifeSlash(L.tubeCenterX, L.tubeTopY + 60, 0xffc838, true);
    spawnFeverSweepWave(
      this.effectLayer,
      this.vfxFrames,
      L.tubeCenterX,
      L.knifeY - 24,
      L.tubeTopY - 20,
      (fn) => this.addTransientTicker(fn),
      (fn) => this.removeTransientTicker(fn),
    );

    let cleared = 0;
    // 1. 优先斩碎切果筒内顶层最多 2 颗孤果解围！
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

    // 2. 若筒内原本不足 2 颗，顺势斩碎备料架最底排鲜果，保证必杀永不落空！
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
    const gain = Math.round(baseGain * multiplier);
    this.score += gain;

    const popupX = this.pipeStackCenterX();
    const popupY = this.pipeStackY(Math.max(0, this.pipeStack.length)) - 30;
    const tagText = opts?.tag ?? (unlocked ? '图鉴加成' : undefined);
    // 得分固定在切果筒右侧，连击固定在切果筒左侧，左右分列绝不互叠！
    this.spawnScoreGain(gain, popupX, popupY, tagText);
    if (countCombo && this.combo >= 2) {
      const comboX = Math.max(122, popupX - 154);
      this.spawnComboBanner(this.combo, comboX, popupY - 12);
    }
    this.refreshComboAlcove();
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
      const prevUnion = new Set(
        FRUIT_SLICE_STAGES.slice(0, prevIndex + 1).flatMap((s) => s.fruitIds),
      );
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
    if (!force && activeCount > FRUIT_SLICE_PHYSICS.fruitCount * 0.72) {
      return;
    }
    const shouldForceDrop = activeCount < REFILL_MIN_ACTIVE_FRUITS;
    const rowsCompacted = this.compactFruitsDownByRows(shouldForceDrop ? 1 : 0);
    if (rowsCompacted > 0) {
      this.gridWarningArmed = true;
    }
    const L = this.layout;
    const W = L.width;
    const cols = L.fruitCols;
    const padX = L.rackX + 54;
    const cellW = (W - padX * 2) / Math.max(1, cols - 1);
    const rowStep = this.gridRowStep();

    let topMostY = Infinity;
    for (const node of activeNodes) {
      const y = node.__slideTo ?? node.y;
      if (y < topMostY) topMostY = y;
    }
    if (!Number.isFinite(topMostY)) topMostY = this.fruitBottomY;

    const remainingCapacity = Math.max(0, FRUIT_SLICE_PHYSICS.fruitCount - this.fruits.length);
    const lowStockNeed = shouldForceDrop ? REFILL_MIN_ACTIVE_FRUITS - activeCount : 0;
    const need = force
      ? Math.min(remainingCapacity, Math.max(rowsCompacted, 1) * cols)
      : Math.min(remainingCapacity, Math.max(rowsCompacted * cols, lowStockNeed));
    if (need <= 0) return;

    const activeIds = getFruitSliceActiveFruitIds(this.score);
    const pipeTopId = this.pipeStack.length > 0 ? this.pipeStack[this.pipeStack.length - 1]!.fruitId : null;
    const bottomIds = this.getBottomFruitRow(activeNodes).map((n) => n.fruitId);
    const refillIds = pickBalancedRefillIds(need, activeIds, pipeTopId, bottomIds);

    let placed = 0;
    const placedNodes: FruitSliceNode[] = [];
    let row = 0;
    while (placed < need && row < 12) {
      const yBase = lowStockNeed > 0 && rowsCompacted === 0
        ? this.fruitTopY + row * rowStep
        : topMostY - (row + 1) * rowStep;
      if (yBase < this.fruitTopY - rowStep * 0.4 || yBase > this.fruitBottomY - rowStep * 0.35) {
        break;
      }
      const rowStaggerSign = row % 2 === 0 ? 1 : -1;
      for (let c = 0; c < cols && placed < need; c += 1) {
        const fruitId = refillIds[placed] ?? activeIds[Math.floor(Math.random() * activeIds.length)]!;
        const radius = this.getFruitRadius(fruitId);
        const baseY = yBase + rowStaggerSign * (c % 2 === 0 ? 0 : 5);
        const spot = this.findFruitGridSpot(c, row, cols, padX, cellW, W, baseY, radius, placedNodes);
        if (!spot) continue;
        const specialKind = rollSpecialFruitKind(this.score);
        const node = this.createFruitNode(fruitId, radius, specialKind);
        node.position.set(spot.x, spot.y);
        node.rotation = (Math.random() - 0.5) * 0.4;
        this.fruitLayer.addChild(node);
        this.fruits.push(node);
        placedNodes.push(node);
        placed += 1;
      }
      row += 1;
    }
    this.refreshFruitDepth();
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
    const base = (radius * 2.04) / Math.max(1, Math.max(tex.width, tex.height));
    return base * (FRUIT_SLICE_VISUAL_SCALE[fruitId] ?? 1);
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
    if (this.score > 0) {
      recordDailySideModePlay();
    }
    this.lastCoinReward = settleFruitSliceCoinReward(this.score);
    const isNewBest = this.score > 0 ? recordFruitSliceRun(this.score) : false;
    this.bestScore = getFruitSliceBestScore();
    this.updateHud();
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
    if (this.lastCoinReward.totalCoins > 0) {
      this.showCoinRewardOverlay(this.lastCoinReward, isNewBest);
      return;
    }
    this.showEndOverlay(isNewBest);
  }

  private showReviveChoiceOverlay(): void {
    this.hideEndOverlay();
    const modal = buildReviveModal({
      score: this.score,
      coinProgressHint: this.getFruitSliceCoinProgressHint(this.score),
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
    const modal = buildSettlementModal({
      isNewBest,
      score: this.score,
      bestScore: this.bestScore,
      maxCombo: this.maxComboThisRound,
      matchCount: this.matchCountThisRound,
      onRetry: () => {
        AudioManager.playButtonSound();
        this.showStartChoiceOrStartRound('retry');
      },
      onHome: () => {
        AudioManager.playButtonSound();
        SceneManager.switchTo('home');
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
              title: `我在果切无尽切出 ${this.score} 分新纪录，来比比眼力!`,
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
    root.hitArea = new PIXI.Rectangle(0, 0, W, H);

    const dim = new PIXI.Graphics();
    dim.beginFill(0x160d06, 0.74);
    dim.drawRect(0, 0, W, H);
    dim.endFill();
    root.addChild(dim);

    const burstRoot = new PIXI.Container();
    burstRoot.position.set(centerX, centerY);
    root.addChild(burstRoot);

    const rays = this.buildRewardRays(20, 84, 220, 0xffe27a, 0.42);
    const ringRays = this.buildRewardRays(14, 110, 178, 0xffffff, 0.22);
    ringRays.rotation = Math.PI / 14;
    burstRoot.addChild(rays, ringRays);

    const title = new PIXI.Text('获得金币', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 50,
      fill: 0xfff06a,
      fontWeight: '900',
      stroke: 0x6d2a10,
      strokeThickness: 8,
      lineJoin: 'round',
    });
    title.anchor.set(0.5);
    title.position.set(centerX, centerY - 196);
    title.resolution = 2;
    root.addChild(title);

    const coin = createCoinIcon(96);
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
    amount.position.set(centerX, centerY + 134);
    amount.resolution = 2;
    root.addChild(amount);

    const lines: string[] = [];
    if (reward.firstRunCoins > 0) lines.push(`每日首局挑战 +${reward.firstRunCoins}`);
    if (reward.scoreCoins > 0) lines.push(`达到 ${reward.scoreTierMinScore} 分档位奖励 +${reward.scoreCoins}`);
    if (lines.length === 0) lines.push('果切挑战奖励');
    const detail = new PIXI.Text(lines.join('\n'), {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 23,
      fill: 0xfff1d0,
      fontWeight: '900',
      stroke: 0x3b2316,
      strokeThickness: 4,
      align: 'center',
      lineHeight: 32,
    });
    detail.anchor.set(0.5);
    detail.position.set(centerX, centerY + 206);
    detail.resolution = 2;
    root.addChild(detail);

    const closeHint = new PIXI.Text('点击任意处入账', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 23,
      fill: 0xfdf1d4,
      fontWeight: '800',
      stroke: 0x3b2316,
      strokeThickness: 4,
    });
    closeHint.anchor.set(0.5);
    closeHint.position.set(centerX, H * 0.78);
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
      const t = elapsed;
      rays.rotation += delta * 0.012;
      ringRays.rotation -= delta * 0.0065;
      const settle = 1 - Math.pow(1 - Math.min(1, t * 4), 3);
      coin.scale.set(0.75 * settle + Math.sin(t * 4.6) * 0.05 * settle);
      closeHint.alpha = 0.6 + Math.sin(t * 4.2) * 0.4;
    };
    this.addTransientTicker(tick);

    root.on('pointertap', () => {
      if (closing) return;
      closing = true;
      this.removeTransientTicker(tick);
      AudioManager.playButtonSound();
      title.visible = amount.visible = detail.visible = closeHint.visible = burstRoot.visible = coin.visible = false;
      this.playCoinDepositEffect(centerX, centerY, () => {
        this.hideEndOverlay();
        this.showEndOverlay(isNewBest);
      });
    });

    this.overlayLayer.addChild(root);
    this.endOverlay = root;
  }

  private buildRewardRays(count: number, innerR: number, outerR: number, color: number, alpha: number): PIXI.Container {
    const root = new PIXI.Container();
    const g = new PIXI.Graphics();
    for (let i = 0; i < count; i += 1) {
      const a = (Math.PI * 2 * i) / count;
      const spread = i % 2 === 0 ? 0.06 : 0.036;
      const out = i % 2 === 0 ? outerR : outerR * 0.78;
      g.beginFill(color, i % 2 === 0 ? alpha : alpha * 0.6);
      g.moveTo(Math.cos(a - spread) * innerR, Math.sin(a - spread) * innerR);
      g.lineTo(Math.cos(a) * out, Math.sin(a) * out);
      g.lineTo(Math.cos(a + spread) * innerR, Math.sin(a + spread) * innerR);
      g.closePath();
      g.endFill();
    }
    g.blendMode = PIXI.BLEND_MODES.ADD;
    root.addChild(g);
    return root;
  }

  private getFruitSliceCoinProgressHint(score: number): string {
    const current = fruitSliceCoinsForScore(score);
    const next = nextFruitSliceCoinTier(score);
    if (!current && next) return `距离 ${next.minScore} 分（+${next.coins} 金币）还差 ${next.minScore - score} 分`;
    if (current && next) return `已锁定 ${current.coins} 金币 · ${next.minScore} 分升级 ${next.coins} 金币`;
    if (current) return `已锁定最高档 ${current.coins} 金币奖励!`;
    return '1000 分起每局结算领金币';
  }

  private playCoinDepositEffect(fromX: number, fromY: number, done: () => void): void {
    const targetX = this.coinBar.x + 8;
    const targetY = this.coinBar.y;
    const coin = createCoinIcon(28);
    coin.position.set(fromX, fromY);
    coin.scale.set(1.4);
    this.overlayLayer.addChild(coin);

    let elapsed = 0;
    const duration = 0.68;
    const tick = (): void => {
      if (coin.destroyed) {
        this.removeTransientTicker(tick);
        return;
      }
      elapsed += Game.ticker.deltaMS / 1000;
      const p = Math.min(elapsed / duration, 1);
      const ease = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      coin.x = fromX + (targetX - fromX) * ease;
      coin.y = fromY + (targetY - fromY) * ease - Math.sin(p * Math.PI) * 86;
      coin.scale.set(1.4 - 0.7 * p);
      coin.rotation += 0.18;
      if (p >= 1) {
        this.removeTransientTicker(tick);
        coin.parent?.removeChild(coin);
        coin.destroy({ children: true });
        this.coinBar.refresh();
        this.coinBar.bump();
        this.spawnCenterBanner('金币已入账!');
        const t = this.trackTimer(setTimeout(() => {
          this.finishTimer(t);
          done();
        }, 260));
      }
    };
    this.addTransientTicker(tick);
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
      this.clearGridOverflowFruitsForRevive();
      this.updateHud();
      this.spawnCenterBanner('满血复活 · 继续冲分!');
    } finally {
      this.reviveAdBusy = false;
    }
  }

  private clearGridOverflowFruitsForRevive(): void {
    const lineY = this.gridWarningLineY();
    const overflowNodes = this.fruits.filter((node) => {
      if (node.state !== 'fixed' && node.state !== 'settled') return false;
      return Math.max(node.y + node.radius, (node.__slideTo ?? node.y) + node.radius) >= lineY;
    });
    for (const node of overflowNodes) {
      const idx = this.fruits.indexOf(node);
      if (idx >= 0) this.fruits.splice(idx, 1);
      this.spawnSliceBurst(node.fruitId, node.x, node.y, false);
      node.parent?.removeChild(node);
      node.destroy({ children: true });
    }
    this.refreshFruitDepth();
  }

  private hideEndOverlay(): void {
    if (!this.endOverlay) return;
    this.endOverlay.parent?.removeChild(this.endOverlay);
    this.endOverlay.destroy({ children: true });
    this.endOverlay = null;
  }

  /** 底部主厨横刀上挑挥斩动效 */
  private playPipeKnifeSlash(targetX: number, targetY: number, _fruitColor: number, isMega = false): void {
    const baseKnifeX = this.layout.tubeCenterX;
    const baseKnifeY = this.layout.knifeY;
    const dir = this.matchCountThisRound % 2 === 0 ? 1 : -1;
    let elapsed = 0;
    const duration = isMega ? 0.34 : 0.22;

    const tick = (): void => {
      elapsed += Game.ticker.deltaMS / 1000;
      const t = Math.min(1, elapsed / duration);
      const sweep = Math.sin(t * Math.PI);
      if (!this.pipeKnifeSprite.destroyed) {
        this.pipeKnifeSprite.x = baseKnifeX + dir * sweep * (isMega ? 46 : 30);
        this.pipeKnifeSprite.y = baseKnifeY - sweep * (isMega ? 72 : Math.min(48, Math.max(18, baseKnifeY - targetY) * 0.22));
        this.pipeKnifeSprite.rotation = dir * sweep * (isMega ? 0.32 : 0.2);
      }
      if (t >= 1) {
        this.removeTransientTicker(tick);
        if (!this.pipeKnifeSprite.destroyed) {
          this.pipeKnifeSprite.position.set(baseKnifeX, baseKnifeY);
          this.pipeKnifeSprite.rotation = 0;
        }
      }
    };
    this.addTransientTicker(tick);
  }

  /** 手绘弯月刀气 + 水彩果汁泼溅 + 真实果肉对半切开飞散！ */
  private spawnSliceBurst(fruitId: FruitId, x: number, y: number, isMegaFever = false): void {
    const fruitColor = FRUIT_MAP[fruitId]?.color ?? 0xffcc66;
    this.playPipeKnifeSlash(x, y, fruitColor, isMegaFever);
    Haptics.medium();

    // 1. 真实对半切开整果飞散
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

    // 2. 手绘弯月刀气 + 可着色水彩果汁渍 + 四角星芒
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
    );

    // 3. 轻盈果肉切片飞溅（复用已加载切片贴图）
    const keys = [fruitId, `${fruitId}__b2`];
    const pieceCount = isMegaFever ? 8 : 5;
    for (let i = 0; i < pieceCount; i += 1) {
      const tex = TextureCache.get(keys[i % keys.length]!);
      if (!tex || tex === PIXI.Texture.EMPTY) continue;
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5);
      const sizeBase = (isMegaFever ? 38 : 30) + Math.random() * 14;
      sp.scale.set(sizeBase / Math.max(1, Math.max(tex.width, tex.height)));
      sp.position.set(x, y);
      this.effectLayer.addChild(sp);
      const angle = -Math.PI / 2 + ((i / pieceCount) - 0.5) * Math.PI * 1.5 + (Math.random() - 0.5) * 0.3;
      const speed = (isMegaFever ? 165 : 125) + Math.random() * 75;
      this.animateEffect(sp, Math.cos(angle) * speed, Math.sin(angle) * speed - 48, 0.72 + Math.random() * 0.2, 0.19);
    }

    // 4. 少量晶莹果汁液滴
    for (let i = 0; i < (isMegaFever ? 14 : 9); i += 1) {
      const drop = new PIXI.Graphics();
      drop.beginFill(isMegaFever ? 0xffd54a : fruitColor, 0.9);
      drop.drawEllipse(0, 0, 3.5 + Math.random() * 3, 6 + Math.random() * 4);
      drop.endFill();
      drop.position.set(x, y);
      drop.rotation = Math.random() * Math.PI * 2;
      this.effectLayer.addChild(drop);
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.65;
      const speed = 110 + Math.random() * 110;
      this.animateEffect(drop, Math.cos(angle) * speed, Math.sin(angle) * speed - 35, 0.58 + Math.random() * 0.2, 0.26);
    }
  }

  private spawnShockwave(x: number, y: number, color: number, startRadius: number, endRadius: number, duration: number): void {
    const ring = new PIXI.Graphics();
    ring.lineStyle(4, color, 1);
    ring.drawCircle(0, 0, startRadius);
    ring.position.set(x, y);
    this.effectLayer.addChild(ring);
    let elapsed = 0;
    const tick = (): void => {
      if (ring.destroyed) {
        this.removeTransientTicker(tick);
        return;
      }
      elapsed += Game.ticker.deltaMS / 1000;
      const p = Math.min(1, elapsed / duration);
      ring.scale.set((startRadius + (endRadius - startRadius) * p) / Math.max(1, startRadius));
      ring.alpha = 1 - p;
      if (p >= 1) {
        this.removeTransientTicker(tick);
        ring.parent?.removeChild(ring);
        ring.destroy();
      }
    };
    this.addTransientTicker(tick);
  }

  /** 暖金手绘飘分（去除旧版丑黑方框，清爽高对比字体直飘入计分牌！） */
  private spawnScoreGain(gain: number, x: number, y: number, tagText?: string): void {
    const root = new PIXI.Container();
    const scoreX = Math.min(Game.logicWidth - 126, Math.max(126, x + 116));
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
      const badge = new PIXI.Container();
      const bBg = new PIXI.Graphics();
      const bw = Math.max(96, tagText.length * 19 + 24);
      bBg.beginFill(0xfff4d4, 0.96);
      bBg.lineStyle(2.4, 0x7a3812, 1);
      bBg.drawRoundedRect(-bw / 2, -13, bw, 26, 13);
      bBg.endFill();
      const bonus = new PIXI.Text(tagText, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 16,
        fill: 0xb83c0c,
        fontWeight: '900',
      });
      bonus.anchor.set(0.5);
      bonus.resolution = 2;
      badge.addChild(bBg, bonus);
      badge.position.set(12, 26);
      badge.rotation = -0.05;
      root.addChild(badge);
    }

    root.position.set(scoreX, scoreY);
    root.scale.set(0);
    this.textEffectLayer.addChild(root);

    const targetGlobal = this.scoreLabel.parent?.toGlobal(this.scoreLabel.position) ?? new PIXI.Point(180, 120);
    const targetLocal = this.textEffectLayer.toLocal(targetGlobal);

    const popDur = 0.3;
    const holdDur = 0.36;
    const flyDur = 0.44;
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
        const s = p < 0.6 ? (p / 0.6) * 1.45 : 1.45 - ((p - 0.6) / 0.4) * 0.35;
        root.scale.set(s);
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
    this.scoreLabelPulseDur = 0.42;
    const lbl = this.scoreLabel;
    if (this.scorePulseTicker) return;
    const tick = (): void => {
      this.scoreLabelPulseT += Game.ticker.deltaMS / 1000;
      const p = Math.min(1, this.scoreLabelPulseT / this.scoreLabelPulseDur);
      const s = p < 0.4 ? 1 + (p / 0.4) * 0.42 : 1.42 - ((p - 0.4) / 0.6) * 0.42;
      lbl.scale.set(s);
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
    const colors = [0xff7733, 0xff981a, 0xffca00, 0x2ec4f6, 0xa864ff, 0xff3b9a];
    const fillColor = colors[Math.min(colors.length - 1, Math.max(0, combo - 2))]!;
    const label = new PIXI.Text(combo >= 5 ? `x${combo} 狂切!` : `x${combo} 连切!`, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: combo >= 5 ? 38 : 32,
      fill: fillColor,
      fontWeight: '900',
      stroke: 0xffffff,
      strokeThickness: 6.5,
      lineJoin: 'round',
      dropShadow: true,
      dropShadowColor: 0x451806,
      dropShadowDistance: 3,
      dropShadowAlpha: 0.45,
      dropShadowAngle: Math.PI * 0.5,
    });
    label.anchor.set(0.5);
    label.position.set(x, y);
    label.scale.set(0);
    label.resolution = 2;
    this.textEffectLayer.addChild(label);

    let elapsed = 0;
    const total = 1.25;
    const tick = (): void => {
      if (label.destroyed) {
        this.removeTransientTicker(tick);
        return;
      }
      elapsed += Game.ticker.deltaMS / 1000;
      const p = Math.min(1, elapsed / total);
      if (p < 0.25) {
        const e = p / 0.25;
        label.scale.set(e * 1.32);
      } else if (p < 0.7) {
        label.scale.set(1.16 + Math.sin(p * Math.PI * 4) * 0.06);
      } else {
        const fp = (p - 0.7) / 0.3;
        label.y = y - fp * 34;
        label.alpha = 1 - fp;
      }
      if (p >= 1) {
        this.removeTransientTicker(tick);
        label.parent?.removeChild(label);
        label.destroy();
      }
    };
    this.addTransientTicker(tick);
  }

  /** 暖木羊皮纸丝带居中横幅（取代旧版黑底生硬框） */
  private spawnCenterBanner(text: string): void {
    const root = new PIXI.Container();
    root.position.set(Game.logicWidth / 2, this.layout.rackTop + 56);
    root.scale.set(0.75);
    this.textEffectLayer.addChild(root);

    const label = new PIXI.Text(text, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 27,
      fill: 0xfffef4,
      fontWeight: '900',
      stroke: 0x5c260a,
      strokeThickness: 5,
      lineJoin: 'round',
    });
    label.anchor.set(0.5);
    label.resolution = 2;

    const w = Math.max(240, Math.min(Game.logicWidth - 64, Math.ceil(label.width) + 64));
    const h = 58;
    const bg = createStorybookNineSlice(
      'titlePlaque',
      w,
      h,
      { left: 48, top: 16, right: 48, bottom: 16 },
      { fill: 0xd67422, stroke: 0x4b230b, radius: h / 2, strokeWidth: 4 },
    );
    root.addChild(bg, label);

    let elapsed = 0;
    const duration = 1.65;
    const tick = (): void => {
      if (root.destroyed) {
        this.removeTransientTicker(tick);
        return;
      }
      elapsed += Game.ticker.deltaMS / 1000;
      const p = Math.min(elapsed / duration, 1);
      root.alpha = p < 0.76 ? 1 : 1 - (p - 0.76) / 0.24;
      root.scale.set(0.75 + Math.sin(Math.min(1, p * 3.5) * Math.PI * 0.5) * 0.25);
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
    if (clearQueue) {
      this.goalCelebrationQueue.length = 0;
    } else if (wasOpen) {
      this.pumpGoalCelebrationQueue();
    }
  }

  private createGoalBanner(): PIXI.Container {
    const root = new PIXI.Container();
    const card = createStorybookNineSlice(
      'cardHighlight',
      412,
      86,
      { left: 28, top: 24, right: 28, bottom: 24 },
      { fill: 0xfff5d4, stroke: 0x7c3e16, radius: 24, strokeWidth: 4 },
    );
    root.addChild(card);
    return root;
  }

  private presentMilestoneGoalCelebration(points: number): void {
    const banner = this.createGoalBanner();
    const title = new PIXI.Text('阶段里程碑达成!', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 24,
      fill: 0x7a3812,
      fontWeight: '900',
    });
    title.anchor.set(0, 0.5);
    title.position.set(-174, 0);
    title.resolution = 2;

    const score = new PIXI.Text(`${points} 分`, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 36,
      fill: 0xe85a14,
      fontWeight: '900',
      stroke: 0xfff9e2,
      strokeThickness: 5,
      lineJoin: 'round',
    });
    score.anchor.set(1, 0.5);
    score.position.set(172, 0);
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
      icon.position.set(-154, 0);
      banner.addChild(icon);
    }

    const name = new PIXI.Text(`解锁新果 · ${FRUIT_MAP[id]?.label ?? id}`, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 25,
      fill: 0x703410,
      fontWeight: '900',
    });
    name.anchor.set(0, 0.5);
    name.position.set(-112, -13);
    name.resolution = 2;

    const sub = new PIXI.Text(`${stageLabel}  ·  ${inCatalog ? '图鉴加成生效中' : '新鲜上桌'}`, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 16,
      fill: inCatalog ? 0x2e7d34 : 0x8f5b30,
      fontWeight: '800',
    });
    sub.anchor.set(0, 0.5);
    sub.position.set(-112, 16);
    sub.resolution = 2;
    banner.addChild(name, sub);

    this.showGoalBanner(banner, GOAL_NEW_FRUIT_AUTO_SECONDS);
    AudioManager.playBadgeUnlockSound();
  }

  private showGoalBanner(banner: PIXI.Container, staySeconds: number): void {
    banner.position.set(Game.logicWidth + 240, this.layout.rackTop + 62);
    banner.eventMode = 'none';
    this.textEffectLayer.addChild(banner);
    this.goalCelebrateBanner = banner;

    const startX = banner.x;
    const targetX = Game.logicWidth / 2;
    let t = 0;
    const dur = 0.4;
    this.goalCelebrateIntroTicker = (): void => {
      t += Game.ticker.deltaMS / 1000;
      const p = Math.min(t / dur, 1);
      const e = 1 - Math.pow(1 - p, 3);
      banner.x = startX + (targetX - startX) * e;
      if (p >= 1) {
        if (this.goalCelebrateIntroTicker) {
          Game.ticker.remove(this.goalCelebrateIntroTicker);
          this.goalCelebrateIntroTicker = null;
        }
      }
    };
    Game.ticker.add(this.goalCelebrateIntroTicker);

    this.goalCelebrateAutoTimer = setTimeout(() => {
      this.goalCelebrateAutoTimer = null;
      this.animateGoalBannerOut();
    }, Math.round(staySeconds * 1000));
  }

  private animateGoalBannerOut(): void {
    const root = this.goalCelebrateBanner;
    if (!root) {
      this.pumpGoalCelebrationQueue();
      return;
    }
    const startX = root.x;
    const targetX = -260;
    let t = 0;
    const dur = 0.36;
    this.goalCelebrateIntroTicker = (): void => {
      t += Game.ticker.deltaMS / 1000;
      const p = Math.min(t / dur, 1);
      root.x = startX + (targetX - startX) * (p * p);
      root.alpha = 1 - Math.max(0, p - 0.5) / 0.5;
      if (p >= 1) {
        if (this.goalCelebrateIntroTicker) {
          Game.ticker.remove(this.goalCelebrateIntroTicker);
          this.goalCelebrateIntroTicker = null;
        }
        this.dismissGoalCelebration();
      }
    };
    Game.ticker.add(this.goalCelebrateIntroTicker);
  }

  private animateEffect(
    node: PIXI.DisplayObject,
    dx: number,
    dy: number,
    duration: number,
    spinSpeed = 0.16,
  ): void {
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
      node.y = startY + dy * p + 185 * p * p;
      node.alpha = p < 0.65 ? 1 : 1 - (p - 0.65) / 0.35;
      if ('rotation' in node && spinSpeed !== 0) {
        node.rotation += spinSpeed;
      }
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
    this.bestLabel.text = String(Math.max(this.bestScore, this.displayedScore));
    this.renderHudTitlePill();
    this.renderMilestoneProgressBar();
    this.refreshFeverGauge();
    this.refreshComboAlcove();
  }

  private refreshFruitDepth(): void {
    for (const node of this.fruits) {
      node.zIndex = node.state === 'falling' ? 100000 + Math.round(node.y) : Math.round(node.y);
    }
  }

  private pipeStackCenterX(): number {
    return this.layout.tubeCenterX;
  }

  private pipeStackY(stackIndex: number): number {
    const L = this.layout;
    const base = this.pipeBlockRemoved
      ? L.tubeBottomY - L.pipeFruitRadius - 6
      : L.plugTopY - L.pipeFruitRadius - 2;
    return base - stackIndex * L.pipeSlotStep;
  }

  private pipeSlot(stackIndex: number): { x: number; y: number; rotation: number } {
    const r = this.layout.pipeFruitRadius;
    const altSign = stackIndex % 2 === 0 ? 1 : -1;
    const lateral = altSign * r * 0.14 + (Math.random() - 0.5) * r * 0.12;
    const rotation = altSign * 0.18 + (Math.random() - 0.5) * 0.14;
    return {
      x: this.pipeStackCenterX() + lateral,
      y: this.pipeStackY(stackIndex),
      rotation,
    };
  }

  private boardSurfaceYAt(x: number): number | null {
    const geometry = this.boardGeometry;
    if (!geometry) return null;
    if (x < geometry.leftOuterX || x > geometry.rightOuterX) return null;
    if (x > geometry.leftInnerX && x < geometry.rightInnerX) return null;
    if (x <= geometry.leftInnerX) {
      const t = Math.max(0, Math.min(1, (x - geometry.leftOuterX) / Math.max(1, geometry.boardW)));
      const fromEdge = this.computeEdgeWorldY('left', t, geometry.boardH, geometry.baseY);
      return fromEdge ?? (geometry.surfaceOuterY + (geometry.surfaceInnerY - geometry.surfaceOuterY) * t);
    }
    const t = Math.max(0, Math.min(1, (geometry.rightOuterX - x) / Math.max(1, geometry.boardW)));
    const fromEdge = this.computeEdgeWorldY('right', t, geometry.boardH, geometry.baseY);
    return fromEdge ?? (geometry.surfaceOuterY + (geometry.surfaceInnerY - geometry.surfaceOuterY) * t);
  }

  /** 旋风打乱道具：刷新所有静态水果并保底与筒顶凑对，附带跳跃洗牌手感 */
  private shuffleFruits(): void {
    if (this.gameOver) return;
    const activeIds = getFruitSliceActiveFruitIds(this.score);
    const shuffleTargets = this.fruits.filter((node) => node.state === 'fixed' || node.state === 'settled');
    const pipeTop = this.pipeStack[this.pipeStack.length - 1];
    const nextIds = pickBalancedRefillIds(shuffleTargets.length, activeIds, pipeTop?.fruitId ?? null, []);

    for (let i = 0; i < shuffleTargets.length; i += 1) {
      const node = shuffleTargets[i]!;
      this.setFruitNodeVisual(node, nextIds[i] ?? activeIds[Math.floor(Math.random() * activeIds.length)]!);
      node.rotation = (Math.random() - 0.5) * 0.35;
      // 轻巧弹跳洗牌动画
      node.scale.set(0.45);
      let t = 0;
      const delay = (i % 7) * 0.02;
      const tick = (): void => {
        if (node.destroyed) {
          this.removeTransientTicker(tick);
          return;
        }
        t += Game.ticker.deltaMS / 1000;
        const p = Math.max(0, Math.min(1, (t - delay) / 0.24));
        const s = 0.45 + 0.55 * (1 - Math.pow(1 - p, 3)) + Math.sin(p * Math.PI) * 0.14;
        node.scale.set(s);
        if (p >= 1) {
          node.scale.set(1);
          this.removeTransientTicker(tick);
        }
      };
      this.addTransientTicker(tick);
    }

    // 保证最底行也有与筒顶匹配的鲜果
    if (pipeTop && shuffleTargets.length > 0) {
      const bottomRow = this.getBottomFruitRow(shuffleTargets);
      if (bottomRow.length > 0 && !bottomRow.some((n) => n.fruitId === pipeTop.fruitId)) {
        const target = bottomRow[Math.floor(Math.random() * bottomRow.length)]!;
        this.setFruitNodeVisual(target, pipeTop.fruitId);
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
    const rowThreshold = Math.max(46, this.gridRowStep() * 0.65);
    return nodes.filter((node) => bottomY - (node.__slideTo ?? node.y) <= rowThreshold);
  }

  /** 切消道具：利落一刀斩碎切果筒最顶端孤果（并顺带消除场上 1 颗同果，本刀不计分） */
  private eliminatePipeTopPair(): void {
    if (this.gameOver) return;
    const top = this.pipeStack[this.pipeStack.length - 1];
    if (!top) {
      this.spawnCenterBanner('切果筒现在是空的哦');
      return;
    }
    const candidates = this.fruits.filter((node) =>
      (node.state === 'fixed' || node.state === 'settled') && node.fruitId === top.fruitId);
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
    this.spawnCenterBanner('一刀切消!');
    AudioManager.playOrderCompleteSound();
    this.refillIfNeeded();
    this.updateHud();
  }
}
