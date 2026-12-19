import * as PIXI from 'pixi.js';
import { pickMilkTeaShopCellUnlockShareTitle, pickMilkTeaShopClearShareTitle } from '@/config/milkTeaShopShare';
import {
  MILK_TEA_DEMO_PRELOAD_PATHS,
  MILK_TEA_DEMO_TEXTURE_KEYS,
  MILK_TEA_SHOP_CLEAR_SHARE_CARD_PATH,
  MILK_TEA_SHOP_DRINKS_V2,
  MILK_TEA_SHOP_JIANGHU_RESCUE_SHARE_CARD_PATH,
  milkTeaShopDrinkTextureKey,
  type MilkTeaShopDrinkDef,
} from '@/config/milkTeaTrayAssets';
import {
  DEFAULT_SHOPKEEPER_ID,
  getBearHatCosmeticDef,
  getShopkeeperMascotDef,
  type BearHatSkinId,
  type ShopkeeperMascotDef,
} from '@/config/cosmetics';
import { getMilkTeaShopLevelDef, type MilkTeaShopLevelDef } from '@/config/milkTeaShopLevels';
import { AudioManager } from '@/core/AudioManager';
import { Game } from '@/core/Game';
import { Haptics } from '@/core/Haptics';
import {
  playElasticSquashPop,
  playHappyWobble,
  playPorcelainSheenSweep,
  playRigidRejectShake,
  playSettleSinkBounce,
  playTargetMatchFlash,
  spawnArtCalloutBanner,
  spawnConfettiCelebration,
  spawnCrispSparkleBurst,
  spawnEmeraldCheckPop,
  spawnFlyingCoinsToTarget,
  spawnSparkleTrailGlint,
  spawnWoodCrateSmashFx,
} from '@/utils/JuicyVfxKit';
import type { Scene } from '@/core/SceneManager';
import { SceneManager } from '@/core/SceneManager';
import { analytics } from '@/analytics';
import {
  getEquippedBearHatId,
  getEquippedBearHatStar,
  getEquippedShopkeeperId,
  getEquippedShopkeeperStar,
} from '@/game/CosmeticCollectionState';
import { CosmeticStarAura } from '@/gameobjects/CosmeticStarAura';
import {
  consumeUniversalToolTicket,
  getUniversalToolTicketCount,
} from '@/game/UniversalToolTickets';
import {
  buildCascadeMergeWave,
  buildPrimarySwapMoves,
  generateSmartPendingDrinks,
  pickDistinctRoundDrinks,
} from '@/game/MilkTeaShopEngine';
import {
  canClaimMilkTeaShopDailyShareReward,
  claimMilkTeaShopDailyShareReward,
  MILK_TEA_SHOP_DAILY_SHARE_REWARD_COINS,
  readMilkTeaShopProgress,
} from '@/game/MilkTeaShopProgress';
import {
  consumeDailyClearDoubleUse,
  getDailyClearDoubleStatus,
  recordDailyAdMilestoneView,
} from '@/game/DailyAdMilestoneState';
import { getMilkTeaShopMenuSynergy } from '@/game/CrossModeSynergy';
import { settleMilkTeaShopRound, type MilkTeaShopRoundRewardResult } from '@/game/MilkTeaShopRewards';
import { addCoins, getCoinBalance, spendCoins } from '@/game/Wallet';
import { CoinBar, COIN_ICON_TEXTURE_KEY, COIN_ICON_TEXTURE_PATH, createCoinIcon } from '@/gameobjects/CoinBar';
import { createStorybookVideoIcon } from '@/gameobjects/FruitSliceModals';
import { SettingsPauseOverlay } from '@/gameobjects/SettingsPauseOverlay';
import {
  BOWL_TUTORIAL_HAND_ASSET,
  BOWL_TUTORIAL_HAND_TEXTURE_KEY,
  BowlTutorialOverlay,
} from '@/gameobjects/BowlTutorialOverlay';
import {
  isMilkTeaMergeHintDone,
  isMilkTeaTutorialDone,
  markMilkTeaMergeHintDone,
  markMilkTeaTutorialDone,
} from '@/utils/tutorialState';
import { loadBowlSubpackage, loadGachaAssetsSubpackage, loadMilkTeaDemoSubpackage } from '@/utils/loadBowlSubpackage';
import { tryShowGentleInterstitial } from '@/utils/interstitialAd';
import {
  MILK_TEA_SHOP_REWARDED_AD_UNIT_ID,
  showRewardedAd,
  trackAdEntryShow,
  warmupRewardedAd,
} from '@/utils/rewardedAd';
import {
  createCompactStorybookBoardShell,
  createStorybookCtaPill,
  preloadStorybookModalBoardsV2,
} from '@/utils/storybookModalBoards';
import {
  createCelebrationResultShell,
  createSomberFailReviveShell,
} from '@/utils/storybookResultKits';
import {
  attachStorybookPressScale,
  createSoftWarmAuraSprite,
  STORYBOOK_FONT_FAMILY,
} from '@/utils/storybookUiKit';
import { TextureCache } from '@/utils/TextureCache';
import { shareGameForReward } from '@/utils/wechatShare';
import { gameTopBarY, GAME_TOP_BAR_BACK_X, GAME_TOP_BAR_COIN_X } from '@/utils/gameTopBarLayout';
import { isWxDevtoolsSimulator } from '@/utils/wxMinigameEnv';

type DrinkId = string;
type ToolMode = 'removeTray' | 'clearCol';
type MilkTeaToolId = 'removeTray' | 'reshuffle' | 'clearCol';
type CrateSealState = 'full' | 'half';
type CellBlocker =
  | { kind: 'crate'; seal: CrateSealState }
  | { readonly kind: 'coin'; readonly cost: number }
  | { readonly kind: 'ad' }
  | { readonly kind: 'share' };

interface PixiEventsHost {
  domElement?: HTMLElement;
  mapPositionToPoint?: (point: PIXI.Point, x: number, y: number) => void;
}

interface DrinkDef {
  readonly id: DrinkId;
  readonly name: string;
  readonly liquidColor: number;
  readonly toppingColor: number;
  readonly accentColor: number;
  readonly baseAnchorX: number;
  readonly pattern: number;
}

interface Tray {
  readonly id: number;
  drinks: DrinkId[];
}

interface BoardCell {
  readonly index: number;
  readonly row: number;
  readonly col: number;
  tray: Tray | null;
  blocker: CellBlocker | null;
}

interface FlyAnimation {
  readonly node: PIXI.Container;
  readonly fromX: number;
  readonly fromY: number;
  toX: number;
  toY: number;
  readonly baseScaleX: number;
  readonly baseScaleY: number;
  elapsed: number;
  readonly duration: number;
  delay: number;
  started?: boolean;
  readonly onStart?: () => void;
  readonly onLand?: () => void;
  readonly sourceCellIndex?: number;
  readonly targetCellIndex?: number;
  readonly drinkId?: DrinkId;
  readonly sourceSlot?: number;
  readonly flyKind?: 'merge' | 'delivery';
}

interface MergeMove {
  readonly sourceCell: BoardCell;
  readonly targetCell: BoardCell;
  readonly drinkId: DrinkId;
  readonly sourceSlot: number;
  readonly targetSlot: number;
  readonly staggerIndex: number;
}

interface MergeTargetCandidate {
  readonly neighbor: BoardCell;
  readonly sharedDrinkId: DrinkId;
  readonly targetSharedCount: number;
  readonly targetFillCount: number;
  readonly sharedToMoveCount: number;
  readonly otherToMoveCount: number;
}

interface PendingDelivery {
  readonly drinkId: DrinkId;
  readonly orderIndex: number;
}

interface PulseEffect {
  readonly node: PIXI.Container;
  elapsed: number;
  readonly duration: number;
  readonly baseScale: number;
  readonly maxScale: number;
  readonly alphaStart: number;
  readonly onComplete?: () => void;
}

interface DeliveryAnimation {
  readonly node: PIXI.Container;
  readonly fromX: number;
  readonly fromY: number;
  readonly toX: number;
  readonly toY: number;
  elapsed: number;
  readonly duration: number;
  readonly slideOnly?: boolean;
  readonly onUpdate?: (t: number, x: number, y: number) => void;
  readonly onComplete?: () => void;
}

interface DragState {
  readonly tray: Tray;
  readonly pendingIndex: number;
  readonly node: PIXI.Container;
  snap: DragSnapState | null;
  lastLocalX: number;
  lastLocalY: number;
}

interface DragSnapState {
  readonly kind: 'place' | 'cancel';
  readonly cellIndex: number;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  elapsed: number;
  readonly duration: number;
}

interface MilkTeaRoundConfig {
  readonly shopLevel: number;
  readonly orderBagCount: number;
  readonly ordersPerBag: number[];
  readonly drinkTypeCount: number;
}

const BOARD_COLS = 4;
const BOARD_ROWS = 6;
const TRAY_CAPACITY = 6;
const BOTTOM_TRAY_COUNT = 3;

const BOARD_CELL_W = 176;
const BOARD_CELL_H = 124;
const BOARD_GAP = 6;
const TOOL_FX_GREEN_GLOW = 0x7ae856;
const TOOL_FX_GREEN_FILL = 0x6fdc52;
const BOARD_TRAY_W = 174;
const BOARD_TRAY_H = 120;
const PENDING_TRAY_W = 220;
const PENDING_TRAY_H = 142;
/** 粗描边招牌果茶杯相对托盘实际渲染尺寸的比例：杯底精准严丝合缝落进 6 个凹槽圆孔 */
const TRAY_CUP_HEIGHT_RATIO = 0.72;
const TRAY_CUP_WIDTH_RATIO = 0.34;
const TRAY_CUP_ANCHOR_Y = 0.985;
/** empty_tray_v2 适度纵向舒展系数，拉大前后排圆孔间距，杯体更舒展不压底边 */
const TRAY_VERTICAL_STRETCH = 1.12;
/** 顶部暖奶订单轨大号饮品杯 */
const ORDER_CUP_HEIGHT = 82;
const ORDER_CUP_MAX_WIDTH = 86;
const ORDER_BAG_W = 112;
const ORDER_BAG_H = 98;
const ORDER_BAG_X = 268;
const ORDER_BAG_Y = -92;
const ORDER_BAG_EXIT_X = -120;
const SHOP_INFO_PANEL_TARGET_W = 340;

function getOrderCupStep(orderCount: number): number {
  if (orderCount >= 6) {
    return 96;
  }
  if (orderCount >= 5) {
    return 112;
  }
  return 132;
}
const PENDING_TRAY_SLOT_START_X = -234;
const PENDING_TRAY_SLOT_STEP = 234;
const DRAG_LIFT_OFFSET_Y = -12;
const DRAG_SNAP_DURATION = 0.26;
const DROP_SNAP_RADIUS = 92;
const MERGE_FLY_DURATION = 0.42;
const MERGE_FLY_STAGGER = 0.075;
const MERGE_FLY_ARC = 58;
const DELIVERY_CONFIRM_ARC = 36;
const MILK_TEA_BACK_BUTTON_TEXTURE_KEY = 'milk_tea_demo_back_button';
const MILK_TEA_BACK_BUTTON_PATH = 'assets/images/gameplay_back_button.png';

const DRINK_PALETTE = [
  { liquid: 0xffd25f, topping: 0xfff0a6, accent: 0xf58c2b },
  { liquid: 0x8f58c7, topping: 0xd8b4ff, accent: 0x6d3fa3 },
  { liquid: 0xff8fba, topping: 0xffd2e3, accent: 0xd94f84 },
  { liquid: 0x78d47f, topping: 0xd8ffd8, accent: 0x329f54 },
  { liquid: 0xff6f61, topping: 0xffccb8, accent: 0xd94a3d },
  { liquid: 0x4fb1ff, topping: 0xbde8ff, accent: 0x2577bd },
  { liquid: 0xf3bd6b, topping: 0xffedc2, accent: 0xb97024 },
  { liquid: 0xc7654a, topping: 0xf3cfb4, accent: 0x8c3a28 },
  { liquid: 0xffdf8f, topping: 0xffffff, accent: 0xce8e30 },
  { liquid: 0xb5d96b, topping: 0xf3ffd2, accent: 0x789b2f },
] as const;

function destroyContainerChildren(container: PIXI.Container): void {
  const children = container.removeChildren();
  for (const child of children) {
    if (!child.destroyed) {
      child.destroy({ children: true });
    }
  }
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function makeDrinkDefs(): DrinkDef[] {
  return MILK_TEA_SHOP_DRINKS_V2.map((drink, index) => ({
    id: drink.id,
    name: drink.name,
    liquidColor: drink.liquidColor,
    toppingColor: drink.toppingColor,
    accentColor: drink.accentColor,
    baseAnchorX: drink.baseAnchorX,
    pattern: index % 4,
  }));
}

function seededNext(seed: number): number {
  return (Math.imul(1664525, seed >>> 0) + 1013904223) >>> 0;
}

export class MilkTeaTrayDemoScene implements Scene {
  readonly name = 'milkTeaTrayDemo';
  readonly container = new PIXI.Container();

  private readonly bg = new PIXI.Graphics();
  private bgSprite: PIXI.Sprite | null = null;
  private readonly shopkeeperWrap = new PIXI.Container();
  private readonly shopkeeperInner = new PIXI.Container();
  private readonly shopkeeperStarAura = new CosmeticStarAura();
  private readonly shopkeeperSprite = new PIXI.Sprite(PIXI.Texture.EMPTY);
  private readonly shopkeeperHatLayer = new PIXI.Container();
  private shopkeeperPhase = 0;
  private shopkeeperBaseY = 0;
  private shopkeeperSyncSeq = 0;
  private overflowCoinsEarnedThisRound = 0;
  private readonly toolsRoot = new PIXI.Container();
  private readonly orderRoot = new PIXI.Container();
  private readonly boardRoot = new PIXI.Container();
  private readonly boardToolHighlightRoot = new PIXI.Container();
  private readonly trayRoot = new PIXI.Container();
  private readonly hudRoot = new PIXI.Container();
  private readonly shopStatusRoot = new PIXI.Container();
  private readonly roundProgressRoot = new PIXI.Container();
  private readonly overlayRoot = new PIXI.Container();
  private readonly tutorialOverlay = new BowlTutorialOverlay(Game.logicWidth, Game.logicHeight);
  private milkTeaTutorialStep: 'idle' | 'drag1' | 'drag2' | 'explainOrder' | 'done' = 'idle';
  private tutorialFirstPlacedCellIdx = -1;
  private milkTeaTutorialTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly backButtonSprite = new PIXI.Sprite();
  private readonly pauseOverlay: SettingsPauseOverlay;
  private readonly coinBar = new CoinBar();
  private readonly drinkDefs = makeDrinkDefs();
  private readonly drinkMap = new Map<DrinkId, DrinkDef>(this.drinkDefs.map((drink) => [drink.id, drink]));

  private readonly boardCellNodes = new Map<number, PIXI.Container>();
  private readonly orderCupNodes: PIXI.Container[] = [];
  private activeDrinks: DrinkDef[] = [];
  private board: BoardCell[] = [];
  private pendingTrays: Tray[] = [];
  private orders: DrinkId[] = [];
  private orderCompleted: boolean[] = [];
  private currentRound: MilkTeaRoundConfig = {
    shopLevel: 1,
    orderBagCount: 1,
    ordersPerBag: [3],
    drinkTypeCount: 3,
  };
  private selectedTrayIndex = 0;
  private delivered = 0;
  private nextTrayId = 1;
  private randomState = 20260526;
  private messageText!: PIXI.Text;
  private roundSettled = false;
  private orderBagExiting = false;
  private orderBagEntering = false;
  private roundStartBannerOpen = false;
  private roundStartBannerNode: PIXI.Container | null = null;
  private roundStartBannerTicker: (() => void) | null = null;
  private shopInfoPopupRoot: PIXI.Container | null = null;
  private failOverlayOpen = false;
  private deliveryAnimations: DeliveryAnimation[] = [];
  private flyAnimations: FlyAnimation[] = [];
  private pulseEffects: PulseEffect[] = [];
  private dragState: DragState | null = null;
  private dragCancelMessage = '';
  private dragListenerCleanup: (() => void) | null = null;
  private dragUsesDom = false;
  private activeToolMode: ToolMode | null = null;
  private toolFxPhase = 0;
  private toolActiveHighlight: PIXI.Container | null = null;
  private boardToolHighlightNodes: PIXI.Container[] = [];
  private dropHighlightIndex = -1;
  private blockedDropIndex = -1;
  private rewardedAdBusy = false;
  /** 饮品飞完后再收起的空格（cell index） */
  private pendingEmptyTrayCells = new Set<number>();
  /** 满盘订单：杯子飞完后再提交托盘（cell index → 饮品） */
  private pendingDeliveries = new Map<number, PendingDelivery>();
  private submittingDeliveryCells = new Set<number>();
  private vanishingEmptyTrayCells = new Set<number>();
  private cascadeFrontier: number[] = [];
  private cascadeUsedStepKeys = new Set<string>();
  private cascadeChainCount = 0;
  private dragWobblePhase = 0;
  private texturesReady = false;
  private boardScale = 1;

  constructor() {
    this.pauseOverlay = new SettingsPauseOverlay(Game.logicWidth, Game.logicHeight, {
      onReplay: () => {
        this.endDrag(false);
        this.startRound();
      },
      onHome: () => {
        this.endDrag(false);
        SceneManager.switchTo('home');
        void tryShowGentleInterstitial({ scene: 'milk_tea_back_home' });
      },
      onContinue: () => {},
    });
    this.build();
  }

  async prepare(): Promise<void> {
    if (this.texturesReady) {
      return;
    }
    await Promise.all([
      loadMilkTeaDemoSubpackage(),
      loadBowlSubpackage(),
      preloadStorybookModalBoardsV2(),
    ]);
    await Promise.all(
      [
        ...MILK_TEA_DEMO_PRELOAD_PATHS,
        { key: COIN_ICON_TEXTURE_KEY, path: COIN_ICON_TEXTURE_PATH },
        { key: MILK_TEA_BACK_BUTTON_TEXTURE_KEY, path: MILK_TEA_BACK_BUTTON_PATH },
        { key: BOWL_TUTORIAL_HAND_TEXTURE_KEY, path: BOWL_TUTORIAL_HAND_ASSET },
      ].map(({ key, path }) => TextureCache.load(key, path)),
    );
    this.texturesReady = true;
    this.tutorialOverlay.setHandTexture(TextureCache.get(BOWL_TUTORIAL_HAND_TEXTURE_KEY));
    const backTexture = TextureCache.get(MILK_TEA_BACK_BUTTON_TEXTURE_KEY);
    if (backTexture) {
      this.backButtonSprite.texture = backTexture;
      this.layoutBackButton();
    }
    this.coinBar.refreshIcon();
    this.coinBar.refresh();
    this.pauseOverlay.refreshStorybookArt();
    this.applyPageBackground();
  }

  onEnter(): void {
    AudioManager.useMilkTeaShopBackgroundMusic();
    warmupRewardedAd(MILK_TEA_SHOP_REWARDED_AD_UNIT_ID);
    this.applyPageBackground();
    void this.syncEquippedBearHatVisual();
    this.coinBar.refresh();
    this.startRound();
  }

  onExit(): void {
    this.clearMilkTeaTutorialTimer();
    this.tutorialOverlay.hide();
    this.milkTeaTutorialStep = 'idle';
    this.dismissRoundStartBanner();
    this.hideShopInfoPopup();
    AudioManager.useDefaultBackgroundMusic();
  }

  update(dt: number): void {
    this.tutorialOverlay.update(dt);
    this.updateFlyAnimations(dt);
    this.updatePulseEffects(dt);
    this.updateDeliveryAnimations(dt);
    this.updateDragSnap(dt);
    if (this.activeToolMode || this.toolActiveHighlight) {
      this.updateToolFxPulse(dt);
    }
    if (this.shopkeeperWrap.visible && this.shopkeeperSprite.visible) {
      this.shopkeeperPhase += dt;
      const breath = Math.sin(this.shopkeeperPhase * 2.1);
      this.shopkeeperWrap.y = this.shopkeeperBaseY + breath * 1.8;
      this.shopkeeperWrap.rotation = Math.sin(this.shopkeeperPhase * 1.45) * 0.016;
      this.shopkeeperWrap.scale.set(1 - breath * 0.008, 1 + breath * 0.012);
      this.shopkeeperStarAura.update(dt);
    }
    if (this.dragState && !this.dragState.snap) {
      this.dragWobblePhase += dt;
      this.dragState.node.rotation = Math.sin(this.dragWobblePhase * 8) * 0.04;
      this.dragState.node.scale.set(1.08 + Math.sin(this.dragWobblePhase * 10) * 0.02);
    }
  }

  private build(): void {
    const W = Game.logicWidth;
    const H = Game.logicHeight;
    const top = Game.safeTop;

    this.container.eventMode = 'static';
    this.container.hitArea = new PIXI.Rectangle(0, 0, W, H);
    this.container.sortableChildren = true;

    this.bg.beginFill(0xffefd4);
    this.bg.drawRect(0, 0, W, H);
    this.bg.endFill();
    this.bg.beginFill(0xf7c982, 0.42);
    this.bg.drawRoundedRect(28, top + 96, W - 56, H - top - 190, 36);
    this.bg.endFill();
    this.container.addChild(this.bg);

    this.backButtonSprite.anchor.set(0.5);
    this.backButtonSprite.eventMode = 'static';
    this.backButtonSprite.cursor = 'pointer';
    this.layoutBackButton();
    this.backButtonSprite.on('pointertap', () => {
      AudioManager.playButtonSound();
      this.pauseOverlay.visible = true;
    });
    this.container.addChild(this.backButtonSprite);
    this.coinBar.scale.set(0.86);
    this.coinBar.position.set(GAME_TOP_BAR_COIN_X, gameTopBarY(top));
    this.container.addChild(this.coinBar);
    this.shopStatusRoot.position.set(W / 2, gameTopBarY(top));
    this.shopStatusRoot.zIndex = 10;
    this.container.addChild(this.shopStatusRoot);

    // 同步复用首页 5 只丑萌店长 + 20 组已校准帽饰，稳坐于果茶店窗口后方、点单木吧台之后
    this.shopkeeperSprite.anchor.set(0.5, 1);
    this.shopkeeperInner.addChild(this.shopkeeperStarAura, this.shopkeeperSprite, this.shopkeeperHatLayer);
    this.shopkeeperWrap.addChild(this.shopkeeperInner);
    this.shopkeeperWrap.zIndex = 1;
    this.shopkeeperWrap.visible = false;
    this.container.addChild(this.shopkeeperWrap);
    // 合并旧版冗余双纸袋 HUD，roundProgressRoot 仅保留空容器占位
    this.roundProgressRoot.visible = false;
    this.container.addChild(this.roundProgressRoot);

    if (isWxDevtoolsSimulator()) {
      const gmButton = this.createPillButton('GM', 72, 40, 0xfff8e8, 0xb97a30, 20);
      gmButton.position.set(W - 64, top + 104);
      gmButton.on('pointertap', () => {
        AudioManager.playButtonSound();
        this.completeRoundByGm();
      });
      this.container.addChild(gmButton);
    }

    this.messageText = new PIXI.Text('', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 18,
      fill: 0x7b4b23,
      fontWeight: '900',
      align: 'center',
      wordWrap: true,
      wordWrapWidth: W - 88,
    });
    this.messageText.anchor.set(0.5);
    this.messageText.resolution = 2;
    this.messageText.visible = false;
    this.messageText.position.set(W / 2, top + 92);

    // 响应式纵深排布：底部亮蓝大道具钮抬高避让全面屏底条，兼顾 19.5:9 满尺寸与 9:16 紧凑屏
    const isCompact = H < 1420;
    const orderY = isCompact ? Math.round(H * 0.242) : Math.max(top + 258, Math.round(H * 0.238));
    const toolsY = H - (isCompact ? 70 : 94);
    const trayY = toolsY - (isCompact ? 126 : 146);
    const availBoardH = Math.max(500, trayY - 76 - (orderY + 66));
    const rawBoardH = BOARD_ROWS * BOARD_CELL_H + (BOARD_ROWS - 1) * BOARD_GAP;
    this.boardScale = Math.min(1, availBoardH / rawBoardH);
    const boardY = Math.round((orderY + 68 + (trayY - 76)) / 2);

    this.orderRoot.position.set(W / 2, orderY);
    this.orderRoot.zIndex = 3;
    this.boardRoot.position.set(W / 2, boardY);
    this.boardRoot.scale.set(this.boardScale);
    this.boardRoot.zIndex = 4;
    this.boardToolHighlightRoot.position.set(W / 2, boardY);
    this.boardToolHighlightRoot.scale.set(this.boardScale);
    this.boardToolHighlightRoot.zIndex = 5;
    this.trayRoot.position.set(W / 2, trayY);
    this.trayRoot.zIndex = 6;
    this.hudRoot.position.set(W / 2, H - 94);
    this.hudRoot.zIndex = 7;
    this.toolsRoot.position.set(W / 2, toolsY);
    this.toolsRoot.zIndex = 8;
    this.overlayRoot.zIndex = 10000;
    this.tutorialOverlay.zIndex = 12000;
    this.container.addChild(
      this.orderRoot,
      this.boardRoot,
      this.boardToolHighlightRoot,
      this.trayRoot,
      this.toolsRoot,
      this.hudRoot,
      this.overlayRoot,
      this.tutorialOverlay,
    );
    this.pauseOverlay.zIndex = 20000;
    this.container.addChild(this.pauseOverlay);
  }

  private applyPageBackground(): void {
    const tex = TextureCache.get(MILK_TEA_DEMO_TEXTURE_KEYS.pageBg);
    if (!tex) {
      return;
    }
    if (!this.bgSprite) {
      this.bgSprite = new PIXI.Sprite(tex);
      this.bgSprite.anchor.set(0.5);
      this.container.addChildAt(this.bgSprite, 0);
      if (this.bg.parent) {
        this.container.removeChild(this.bg);
      }
    } else {
      this.bgSprite.texture = tex;
      this.bgSprite.anchor.set(0.5);
    }
    // 兼容 9:16 宽屏/折叠屏全出血铺满，杜绝左右两侧出现米色竖条
    const bleedX = Math.ceil(Math.max(0, Game.stageOffsetX) / Math.max(0.01, Game.scale)) + 16;
    const targetW = Game.logicWidth + bleedX * 2;
    const targetH = Game.logicHeight;
    this.bgSprite.width = targetW;
    this.bgSprite.height = targetH;
    this.bgSprite.position.set(Game.logicWidth / 2, targetH / 2);
    this.layoutShopkeeperVisual();
  }

  /** 同步复用首页当前营业店长 + 已穿戴帽饰（20组解剖校准锚点），稳坐于果茶店开放木窗内！ */
  private async syncEquippedBearHatVisual(): Promise<void> {
    const seq = ++this.shopkeeperSyncSeq;
    const shopkeeperId = getEquippedShopkeeperId();
    const mascotDef = getShopkeeperMascotDef(shopkeeperId);
    const defaultDef = getShopkeeperMascotDef(DEFAULT_SHOPKEEPER_ID);
    const hatId = getEquippedBearHatId();
    const hatDef = getBearHatCosmeticDef(hatId);

    await loadGachaAssetsSubpackage();
    if (seq !== this.shopkeeperSyncSeq) return;

    const jobs: Array<Promise<unknown>> = [
      TextureCache.load(mascotDef.textureKey, mascotDef.imagePath),
    ];
    if (mascotDef.id !== defaultDef.id) {
      jobs.push(TextureCache.load(defaultDef.textureKey, defaultDef.imagePath));
    }
    const hatTexKey = hatDef?.textureKey ?? (hatDef ? `home_bear_hat_${hatDef.targetKey}` : '');
    if (hatDef?.imagePath && hatTexKey) {
      jobs.push(TextureCache.load(hatTexKey, hatDef.imagePath));
    }
    await Promise.all(jobs).catch(() => {});
    if (seq !== this.shopkeeperSyncSeq) return;

    const mascotTex =
      TextureCache.get(mascotDef.textureKey) ??
      TextureCache.get(defaultDef.textureKey);
    const hatTex = hatTexKey ? TextureCache.get(hatTexKey) : undefined;
    this.renderShopkeeperVisual(mascotDef, mascotTex, hatId, hatTex);
  }

  private renderShopkeeperVisual(
    mascotDef: ShopkeeperMascotDef,
    mascotTex: PIXI.Texture | null | undefined,
    hatId: BearHatSkinId | null,
    hatTex: PIXI.Texture | null | undefined,
  ): void {
    const H = Game.logicHeight;
    const isCompact = H < 1420;
    const baseH = isCompact ? 172 : 204;
    const h = Math.round(baseH * mascotDef.displayHeightMul);
    let w = Math.round(h * 0.85);

    if (mascotTex && mascotTex !== PIXI.Texture.EMPTY && mascotTex.height > 4) {
      const sc = h / mascotTex.height;
      this.shopkeeperSprite.texture = mascotTex;
      this.shopkeeperSprite.scale.set(sc);
      this.shopkeeperSprite.visible = true;
      w = Math.round(mascotTex.width * sc);
    } else {
      this.shopkeeperSprite.visible = false;
      this.shopkeeperWrap.visible = false;
      return;
    }

    destroyContainerChildren(this.shopkeeperHatLayer);
    let hatExtraTop = 0;
    if (hatId && hatTex && hatTex !== PIXI.Texture.EMPTY && hatTex.width > 4) {
      const hatSp = new PIXI.Sprite(hatTex);
      hatSp.anchor.set(0.5, 0.72);
      const baseWidthRatio =
        hatId === 'bear_straw_hat'
          ? 0.74
          : hatId === 'bear_chef_hat'
            ? 0.56
            : hatId === 'bear_beret'
              ? 0.58
              : 0.52;
      const targetW = w * baseWidthRatio * mascotDef.hatWidthMul;
      const sc = targetW / hatTex.width;
      hatSp.scale.set(sc);
      const yRatio = mascotDef.hatYRatioByHat[hatId] ?? -0.875;
      const hatX = Math.round(w * mascotDef.hatXRatio + (hatId === 'bear_beret' ? -w * 0.025 : 0));
      const hatY = Math.round(h * yRatio);
      hatSp.position.set(hatX, hatY);
      hatSp.rotation = mascotDef.hatRotOffset + (hatId === 'bear_beret' ? -0.09 : 0);
      this.shopkeeperHatLayer.addChild(hatSp);

      const hatTopRelBear = hatY - Math.round(hatTex.height * sc * 0.72);
      hatExtraTop = Math.max(0, -hatTopRelBear - h);
    }

    this.shopkeeperStarAura.configure({
      mode: 'mascot',
      star: Math.max(getEquippedShopkeeperStar(), getEquippedBearHatStar()),
      width: w,
      height: h,
      centerY: -h * 0.5,
    });

    // 自适应窗口净空限高：确保店长与高帽都完整落于「果茶店 Lv.X」胶囊下方与木点单吧台之间，绝不越界遮挡
    const availTopY = gameTopBarY(Game.safeTop) + 34;
    const counterTopY = this.orderRoot.y - 68;
    this.shopkeeperBaseY = Math.round(counterTopY + (isCompact ? 34 : 40));
    const maxVisualH = Math.max(120, this.shopkeeperBaseY - availTopY);
    const totalVisualH = h + hatExtraTop;
    const fitScale = totalVisualH > maxVisualH ? maxVisualH / totalVisualH : 1;
    this.shopkeeperInner.scale.set(fitScale);

    this.shopkeeperWrap.position.set(Math.round(Game.logicWidth / 2), this.shopkeeperBaseY);
    this.shopkeeperWrap.visible = true;
  }

  private layoutShopkeeperVisual(): void {
    if (!this.shopkeeperWrap.visible || !this.shopkeeperSprite.visible) return;
    const isCompact = Game.logicHeight < 1420;
    const counterTopY = this.orderRoot.y - 68;
    this.shopkeeperBaseY = Math.round(counterTopY + (isCompact ? 34 : 40));
    this.shopkeeperWrap.position.set(Math.round(Game.logicWidth / 2), this.shopkeeperBaseY);
  }

  private layoutBackButton(): void {
    const tex = this.backButtonSprite.texture;
    if (!tex || tex === PIXI.Texture.EMPTY) {
      this.backButtonSprite.position.set(GAME_TOP_BAR_BACK_X, gameTopBarY());
      this.backButtonSprite.hitArea = new PIXI.Circle(0, 0, 38);
      return;
    }
    const target = 64;
    const scale = target / Math.max(1, Math.max(tex.width, tex.height));
    this.backButtonSprite.scale.set(scale);
    this.backButtonSprite.position.set(GAME_TOP_BAR_BACK_X, gameTopBarY());
    this.backButtonSprite.hitArea = new PIXI.Circle(0, 0, 38 / Math.max(0.01, scale));
  }

  private startRound(): void {
    this.dismissRoundStartBanner();
    this.hideShopInfoPopup();
    const todayIndex = Math.max(0, new Date().getDate() - 1);
    const progress = readMilkTeaShopProgress();
    const levelDef = getMilkTeaShopLevelDef(progress.shopLevel);
    this.randomState = 20260526 + todayIndex * 97 + progress.totalClears * 131 + progress.shopLevel * 997;
    this.currentRound = this.createRoundConfig(levelDef);
    this.nextTrayId = 1;
    this.delivered = 0;
    this.overflowCoinsEarnedThisRound = 0;
    this.roundSettled = false;
    this.orderBagExiting = false;
    this.orderBagEntering = false;
    this.failOverlayOpen = false;
    this.selectedTrayIndex = 0;
    this.activeDrinks = this.pickRoundDrinks(levelDef, this.currentRound.drinkTypeCount);

    this.board = [];
    for (let row = 0; row < BOARD_ROWS; row += 1) {
      for (let col = 0; col < BOARD_COLS; col += 1) {
        this.board.push({
          index: row * BOARD_COLS + col,
          row,
          col,
          tray: null,
          blocker: this.createInitialCellBlocker(levelDef, row, col),
        });
      }
    }

    this.refreshOrderBatch();
    this.refillPendingBatch();
    this.endDrag(false);
    this.clearOverlayAnimations();
    this.pendingEmptyTrayCells.clear();
    this.pendingDeliveries.clear();
    this.submittingDeliveryCells.clear();
    this.vanishingEmptyTrayCells.clear();
    this.cascadeFrontier = [];
    this.cascadeUsedStepKeys.clear();
    this.cascadeChainCount = 0;
    this.activeToolMode = null;
    this.dropHighlightIndex = -1;
    this.blockedDropIndex = -1;
    this.setMessage(`果茶店 Lv.${progress.shopLevel}：本局 ${this.currentRound.orderBagCount} 个订单袋，出现 ${this.currentRound.drinkTypeCount} 种果茶。`);
    this.renderShopStatus();
    this.renderRoundProgress();
    this.renderBoard();
    this.renderPendingTrays();
    this.renderTools();
    this.renderHud();
    this.playRoundEntranceChoreography();
    this.showRoundStartBanner(() => {
      this.spawnOrderBagEnterEffect();
      this.tryStartDragTutorial();
    });
    const adCellCount = levelDef.unlockCells.filter((u) => u.kind === 'ad').length;
    if (adCellCount > 0) {
      trackAdEntryShow(
        { scene: 'milk_tea_cell_unlock_ad', extra: { shop_level: this.currentRound.shopLevel, ad_cells: adCellCount } },
        MILK_TEA_SHOP_REWARDED_AD_UNIT_ID,
      );
    }
    analytics.track('milk_tea_shop_start', {
      shop_level: this.currentRound.shopLevel,
      order_bag_count: this.currentRound.orderBagCount,
      drink_type_count: this.currentRound.drinkTypeCount,
      total_clears: progress.totalClears,
    });
  }

  private getOrderBagWorldPos(): { x: number; y: number } {
    return {
      x: this.orderRoot.x + ORDER_BAG_X,
      y: this.orderRoot.y + ORDER_BAG_Y,
    };
  }

  /** 开局柜台托盘自底端弹跳上桌 + 道具按钮灵动上浮演出（100% 非阻塞，不干扰首秒拖拽） */
  private playRoundEntranceChoreography(): void {
    const trayNodes = (this.trayRoot.children as PIXI.Container[]).map((node, idx) => ({
      node,
      baseY: node.y,
      delay: 0.05 + idx * 0.065,
      dur: 0.28,
    }));
    for (const tr of trayNodes) {
      tr.node.alpha = 0;
      tr.node.y = tr.baseY + 62;
    }

    const toolNodes = (this.toolsRoot.children as PIXI.Container[]).map((node, idx) => ({
      node,
      baseY: node.y,
      delay: 0.14 + idx * 0.05,
      dur: 0.24,
    }));
    for (const tl of toolNodes) {
      tl.node.alpha = 0;
      tl.node.y = tl.baseY + 28;
    }

    let elapsed = 0;
    const totalDur = 0.54;
    const tick = (): void => {
      if (!this.container.parent || this.container.destroyed || this.dragState) {
        for (const tr of trayNodes) {
          if (!tr.node.destroyed) {
            tr.node.alpha = 1;
            tr.node.y = tr.baseY;
          }
        }
        for (const tl of toolNodes) {
          if (!tl.node.destroyed) {
            tl.node.alpha = 1;
            tl.node.y = tl.baseY;
          }
        }
        Game.ticker.remove(tick);
        return;
      }
      elapsed += Math.min(0.05, Game.ticker.deltaMS / 1000);
      for (const tr of trayNodes) {
        if (tr.node.destroyed) continue;
        const p = Math.max(0, Math.min(1, (elapsed - tr.delay) / tr.dur));
        if (p <= 0) continue;
        // easeOutBack 轻弹上桌
        const c1 = 1.45;
        const c3 = c1 + 1;
        const back = 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2);
        tr.node.alpha = Math.min(1, p * 1.9);
        tr.node.y = tr.baseY + (1 - back) * 62;
      }
      for (const tl of toolNodes) {
        if (tl.node.destroyed) continue;
        const p = Math.max(0, Math.min(1, (elapsed - tl.delay) / tl.dur));
        const ease = 1 - Math.pow(1 - p, 3);
        tl.node.alpha = p;
        tl.node.y = tl.baseY + (1 - ease) * 28;
      }
      if (elapsed >= totalDur) {
        for (const tr of trayNodes) {
          if (!tr.node.destroyed) {
            tr.node.alpha = 1;
            tr.node.y = tr.baseY;
          }
        }
        for (const tl of toolNodes) {
          if (!tl.node.destroyed) {
            tl.node.alpha = 1;
            tl.node.y = tl.baseY;
          }
        }
        Game.ticker.remove(tick);
      }
    };
    Game.ticker.add(tick);
  }

  private createRoundConfig(levelDef: MilkTeaShopLevelDef): MilkTeaRoundConfig {
    const orderBagCount = Math.max(1, Math.floor(Number(levelDef.orderBagCount) || 1));
    const drinkTypeCount = this.randomInRange(levelDef.roundDrinkTypeRange);
    const ordersPerBag: number[] = [];
    for (let i = 0; i < orderBagCount; i += 1) {
      ordersPerBag.push(this.randomInRange(levelDef.ordersPerBagRange));
    }
    return {
      shopLevel: levelDef.level,
      orderBagCount,
      ordersPerBag,
      drinkTypeCount,
    };
  }

  private randomInRange(range: readonly [number, number]): number {
    const min = Math.min(range[0], range[1]);
    const max = Math.max(range[0], range[1]);
    return min + (this.nextRandom() % (max - min + 1));
  }

  private pickRoundDrinks(levelDef: MilkTeaShopLevelDef, drinkTypeCount: number): DrinkDef[] {
    const picked: MilkTeaShopDrinkDef[] = pickDistinctRoundDrinks(
      MILK_TEA_SHOP_DRINKS_V2,
      levelDef,
      drinkTypeCount,
      () => this.nextRandom(),
    );
    return picked.map((d) => this.drinkMap.get(d.id)!).filter(Boolean);
  }

  private createNextTray(slotInBatch = 0): Tray {
    const levelDef = getMilkTeaShopLevelDef(this.currentRound.shopLevel);
    const openOrders = this.orders.filter((_, index) => !this.orderCompleted[index]);
    const drinks = generateSmartPendingDrinks({
      levelDef,
      activeDrinkIds: this.activeDrinks.map((d) => d.id),
      openOrderDrinkIds: openOrders,
      board: this.board,
      traySeq: this.nextTrayId,
      slotInBatch,
      nextRandom: () => this.nextRandom(),
    });
    return {
      id: this.nextTrayId++,
      drinks,
    };
  }

  private nextRandom(): number {
    this.randomState = seededNext(this.randomState);
    return this.randomState;
  }

  private pickDrinkId(): DrinkId {
    return this.activeDrinks[this.nextRandom() % this.activeDrinks.length].id;
  }

  private pickDifferentDrinkId(excluded: DrinkId): DrinkId {
    if (this.activeDrinks.length <= 1) {
      return excluded;
    }
    for (let i = 0; i < this.activeDrinks.length * 2; i += 1) {
      const drinkId = this.pickDrinkId();
      if (drinkId !== excluded) {
        return drinkId;
      }
    }
    return this.activeDrinks.find((drink) => drink.id !== excluded)?.id ?? excluded;
  }

  private shuffleDrinks(drinks: DrinkId[]): DrinkId[] {
    const result = [...drinks];
    for (let i = result.length - 1; i > 0; i -= 1) {
      const j = this.nextRandom() % (i + 1);
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }

  private createInitialCellBlocker(levelDef: MilkTeaShopLevelDef, row: number, col: number): CellBlocker | null {
    const unlock = levelDef.unlockCells.find((cell) => cell.row === row && cell.col === col);
    if (unlock?.kind === 'coin') {
      return { kind: 'coin', cost: unlock.cost ?? 40 };
    }
    if (unlock?.kind === 'ad') {
      return { kind: 'ad' };
    }
    if (unlock?.kind === 'share') {
      return { kind: 'share' };
    }
    const def = levelDef.blockers.find((blocker) => blocker.row === row && blocker.col === col);
    if (!def) {
      return null;
    }
    if (def.kind === 'crate') {
      return { kind: 'crate', seal: def.seal ?? 'full' };
    }
    return null;
  }

  private renderAll(): void {
    this.renderShopStatus();
    this.renderRoundProgress();
    this.renderOrders();
    this.renderBoard();
    this.renderPendingTrays();
    this.renderTools();
    this.renderHud();
    this.syncToolModeInputLock();
  }

  private syncToolModeInputLock(): void {
    const locked = this.activeToolMode != null;
    this.toolsRoot.eventMode = locked ? 'none' : 'passive';
  }

  private cancelActiveToolMode(): void {
    if (!this.activeToolMode) {
      return;
    }
    this.activeToolMode = null;
    this.setMessage('已取消道具选择。');
    this.renderAll();
  }

  private renderShopStatus(): void {
    destroyContainerChildren(this.shopStatusRoot);
    const progress = readMilkTeaShopProgress();
    const levelDef = getMilkTeaShopLevelDef(progress.shopLevel);
    const top = Game.safeTop;
    const y = gameTopBarY(top);

    // 精准避让左侧金币条 (x≈262) 与右侧微信真机「游戏圈手柄+胶囊」(capsuleLeft-76)，零碰撞！
    const pillLeft = 264;
    const capsule = typeof wx !== 'undefined'
      ? (wx.getMenuButtonBoundingClientRect?.() as { left?: number } | undefined)
      : undefined;
    const capsuleLeft = capsule?.left ?? 0;
    const capsuleLeftDesign = capsuleLeft > 0
      ? Math.floor((capsuleLeft * Game.dpr - Game.stageOffsetX) / Game.scale)
      : 556;
    const pillRight = Math.min(486, Math.max(442, capsuleLeftDesign - 76));
    const pillCx = Math.round((pillLeft + pillRight) / 2);
    const rootW = Math.min(218, Math.max(176, pillRight - pillLeft));
    const rootH = 46;
    this.shopStatusRoot.position.set(pillCx, y);

    // 温暖深焙木质轻胶囊（与每日限定/果切顶栏视觉语言 100% 统一，高对比易读）
    const isFiesta = levelDef.role === 'fiesta';
    const isPeak = levelDef.role === 'peak';
    const fillCol = isFiesta ? 0xc75c18 : isPeak ? 0x6d3518 : 0x5c361a;
    const rimCol = isFiesta ? 0xffe478 : 0xe9be7c;

    const bg = new PIXI.Graphics();
    bg.beginFill(0x2e1709, 0.25);
    bg.drawRoundedRect(-rootW / 2 + 1, -rootH / 2 + 4, rootW, rootH, rootH / 2);
    bg.endFill();
    bg.beginFill(fillCol, 0.96);
    bg.lineStyle(3.5, 0x3b1f0d, 1);
    bg.drawRoundedRect(-rootW / 2, -rootH / 2, rootW, rootH, rootH / 2);
    bg.endFill();
    bg.lineStyle(1.6, rimCol, 0.65);
    bg.drawRoundedRect(-rootW / 2 + 4, -rootH / 2 + 4, rootW - 8, rootH - 8, (rootH - 8) / 2);
    this.shopStatusRoot.addChild(bg);

    this.shopStatusRoot.eventMode = 'static';
    this.shopStatusRoot.cursor = 'pointer';
    this.shopStatusRoot.hitArea = new PIXI.RoundedRectangle(-rootW / 2, -rootH / 2, rootW, rootH, rootH / 2);
    this.shopStatusRoot.removeAllListeners('pointertap');
    this.shopStatusRoot.on('pointertap', () => {
      AudioManager.playButtonSound();
      this.showShopInfoPopup();
    });

    const label = new PIXI.Text(`果茶店 Lv.${progress.shopLevel} ▾`, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 22,
      fill: 0xfff8e2,
      fontWeight: '900',
      stroke: 0x3b1e0c,
      strokeThickness: 4,
      lineJoin: 'round',
    });
    label.anchor.set(0.5);
    label.resolution = 2;
    if (label.width > rootW - 26) {
      label.scale.set((rootW - 26) / label.width);
    }
    label.position.set(0, -1);
    this.shopStatusRoot.addChild(label);
  }

  private showShopInfoPopup(): void {
    this.hideShopInfoPopup();

    const progress = readMilkTeaShopProgress();
    const levelDef = getMilkTeaShopLevelDef(progress.shopLevel);
    const clearsToNext = Math.max(0, levelDef.clearsToNext);
    const done = Math.min(progress.clearsInLevel, Math.max(0, clearsToNext - 1));
    const remaining = Math.max(0, clearsToNext - progress.clearsInLevel);
    const isMaxLevel = clearsToNext <= 0;

    const { root, stage } = createCompactStorybookBoardShell(
      `果茶店 Lv.${progress.shopLevel}`,
      () => this.hideShopInfoPopup(),
      true,
      true,
    );

    const roleTag = levelDef.role === 'fiesta'
      ? `✦ ${levelDef.themeTitle} · 狂欢双倍小费`
      : levelDef.role === 'peak'
        ? `✦ ${levelDef.themeTitle} · 高峰挑战`
        : `✦ ${levelDef.themeTitle}`;
    const sub = new PIXI.Text(roleTag, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 22,
      fill: levelDef.role === 'fiesta' ? 0xd05810 : 0x8a4b1f,
      fontWeight: '900',
    });
    sub.anchor.set(0.5);
    sub.resolution = 2;
    sub.position.set(0, -140);
    stage.addChild(sub);

    const upgradeText = new PIXI.Text(
      isMaxLevel ? '已达最高皇冠店级！' : `再通关 ${remaining} 局升至 Lv.${progress.shopLevel + 1}`,
      {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 24,
        fill: 0x5c2c10,
        fontWeight: '900',
      },
    );
    upgradeText.anchor.set(0.5);
    upgradeText.resolution = 2;
    upgradeText.position.set(0, -82);
    stage.addChild(upgradeText);

    // 清晰暖木进度条
    const barW = 360;
    const barH = 26;
    const ratio = isMaxLevel || clearsToNext <= 0 ? 1 : Math.min(1, Math.max(0, done / clearsToNext));
    const bar = new PIXI.Graphics();
    bar.beginFill(0xe5cfa7, 1);
    bar.lineStyle(2.5, 0x8c5628, 0.7);
    bar.drawRoundedRect(-barW / 2, -barH / 2, barW, barH, barH / 2);
    bar.endFill();
    if (ratio > 0) {
      bar.lineStyle(0);
      bar.beginFill(0xf5a623, 1);
      bar.drawRoundedRect(-barW / 2 + 3, -barH / 2 + 3, Math.max(barH - 6, (barW - 6) * ratio), barH - 6, (barH - 6) / 2);
      bar.endFill();
    }
    bar.position.set(0, -28);
    stage.addChild(bar);

    const barLabel = new PIXI.Text(isMaxLevel ? 'MAX' : `${done} / ${clearsToNext}`, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 16,
      fill: 0x5c2c10,
      fontWeight: '900',
    });
    barLabel.anchor.set(0.5);
    barLabel.resolution = 2;
    barLabel.position.set(0, -28);
    stage.addChild(barLabel);

    // 收益摘要（展示全游果坊星级分红联动）
    const synergy = getMilkTeaShopMenuSynergy();
    const bonusPct = Math.round(synergy.shopBonusRate * 100);
    const totalCoins = levelDef.roundCoins + Math.round(levelDef.roundCoins * synergy.shopBonusRate);
    const coinRow = new PIXI.Container();
    coinRow.position.set(0, 44);
    const coinIc = createCoinIcon(26);
    const rewardLabel = bonusPct > 0
      ? `过关 +${totalCoins} 币（${synergy.starLevel}星果坊+${bonusPct}%）`
      : `过关奖励 +${totalCoins} 金币（${synergy.starLevel}星${synergy.starTitle}）`;
    const rTxt = new PIXI.Text(rewardLabel, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 21,
      fill: 0xc95e10,
      fontWeight: '900',
    });
    rTxt.anchor.set(0, 0.5);
    rTxt.resolution = 2;
    const rowW = 48 + rTxt.width;
    coinIc.position.set(-rowW / 2 + 20, 0);
    rTxt.position.set(-rowW / 2 + 48, 0);
    coinRow.addChild(coinIc, rTxt);
    stage.addChild(coinRow);

    const unlockHint = new PIXI.Text(`已解锁招牌果茶：${levelDef.unlockedDrinkCount}/12 款`, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 18,
      fill: 0x946238,
      fontWeight: '800',
    });
    unlockHint.anchor.set(0.5);
    unlockHint.resolution = 2;
    unlockHint.position.set(0, 96);
    stage.addChild(unlockHint);

    const okBtn = createStorybookCtaPill('继续营业', 284, 76, 'green', () => this.hideShopInfoPopup(), { fontSize: 28 });
    okBtn.position.set(0, 186);
    stage.addChild(okBtn);

    this.overlayRoot.addChild(root);
    this.shopInfoPopupRoot = root;
  }

  private mountShopInfoProgress(
    card: PIXI.Container,
    done: number,
    total: number,
    isMaxLevel: boolean,
    cardH: number,
  ): void {
    const barW = cardH * 1.18;
    const barH = 16;
    const progress = isMaxLevel || total <= 0 ? 1 : Math.min(1, Math.max(0, done / total));
    const bar = new PIXI.Graphics();
    bar.beginFill(0x8f5a2a, 0.14);
    bar.drawRoundedRect(-barW / 2, -barH / 2, barW, barH, barH / 2);
    bar.endFill();
    bar.beginFill(0xffcf5a, 1);
    bar.drawRoundedRect(-barW / 2, -barH / 2, barW * progress, barH, barH / 2);
    bar.endFill();
    bar.lineStyle(2, 0xffffff, 0.72);
    bar.drawRoundedRect(-barW / 2, -barH / 2, barW, barH, barH / 2);
    bar.position.set(0, -cardH * 0.02);
    card.addChild(bar);

    const label = new PIXI.Text(isMaxLevel ? '满级' : `${done}/${total}`, {
      fontFamily: 'PingFang SC, Microsoft YaHei, Arial, sans-serif',
      fontSize: 13,
      fill: 0x7b3612,
      fontWeight: '900',
    });
    label.anchor.set(0.5);
    label.resolution = 2;
    label.position.set(0, -cardH * 0.02);
    card.addChild(label);
  }

  private mountShopInfoReward(card: PIXI.Container, coins: number, cardH: number): void {
    const synergy = getMilkTeaShopMenuSynergy();
    const totalCoins = coins + synergy.totalBonusCoins;
    const row = new PIXI.Container();
    row.position.set(0, cardH * 0.22);
    card.addChild(row);

    const rewardLabel = synergy.totalBonusCoins > 0
      ? `单局收益 +${totalCoins} (图鉴加成+${synergy.totalBonusCoins})`
      : `本级奖励  +${coins}`;
    const reward = new PIXI.Text(rewardLabel, {
      fontFamily: 'PingFang SC, Microsoft YaHei, Arial, sans-serif',
      fontSize: synergy.totalBonusCoins > 0 ? 15 : 18,
      fill: 0x7b4b23,
      fontWeight: '900',
      stroke: 0xffffff,
      strokeThickness: 3,
      lineJoin: 'round',
    });
    reward.anchor.set(0.5, 0.5);
    reward.resolution = 2;
    reward.position.set(12, 0);
    row.addChild(reward);

    const coin = createCoinIcon(15);
    coin.position.set(-reward.width / 2 - 4, 0);
    row.addChild(coin);
  }

  private hideShopInfoPopup(): void {
    if (!this.shopInfoPopupRoot) {
      return;
    }
    if (this.shopInfoPopupRoot.parent) {
      this.shopInfoPopupRoot.parent.removeChild(this.shopInfoPopupRoot);
    }
    this.shopInfoPopupRoot.destroy({ children: true });
    this.shopInfoPopupRoot = null;
  }

  private renderRoundProgress(): void {
    // 已整合进订单区单一外带袋进度卡，消除旧版左右两个纸袋的语义混淆
    destroyContainerChildren(this.roundProgressRoot);
  }

  private renderOrders(): void {
    destroyContainerChildren(this.orderRoot);
    const levelDef = getMilkTeaShopLevelDef(this.currentRound.shopLevel);

    // 左侧轻便本局主题无框标语（零程序椭圆框，直接裸排粗描边绘本小字）
    const themePill = new PIXI.Container();
    themePill.position.set(-246, -78);
    const isFiesta = levelDef.role === 'fiesta';
    const isPeak = levelDef.role === 'peak';
    const tagTxt = new PIXI.Text(
      isFiesta ? `✦ ${levelDef.themeTitle}` : isPeak ? `✦ ${levelDef.themeTitle}` : levelDef.themeTitle,
      {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 19,
        fill: isFiesta ? 0xffe97a : 0xfff8e6,
        fontWeight: '900',
        stroke: isFiesta ? 0x803208 : isPeak ? 0x731d10 : 0x4c240c,
        strokeThickness: 5,
        lineJoin: 'round',
        dropShadow: true,
        dropShadowColor: 0x240c03,
        dropShadowAlpha: 0.48,
        dropShadowBlur: 4,
        dropShadowDistance: 2,
      },
    );
    tagTxt.anchor.set(0.5);
    tagTxt.resolution = 2;
    themePill.addChild(tagTxt);
    this.orderRoot.addChild(themePill);

    if (!this.orderBagEntering) {
      const panelTex = TextureCache.get(MILK_TEA_DEMO_TEXTURE_KEYS.orderPanel);
      if (panelTex) {
        const panel = new PIXI.Sprite(panelTex);
        panel.anchor.set(0.5);
        const targetW = Math.min(686, Game.logicWidth - 36);
        panel.scale.set(targetW / panelTex.width);
        panel.position.set(0, 0);
        this.orderRoot.addChild(panel);
      } else {
        const panel = new PIXI.Graphics();
        panel.beginFill(0xfff8ea, 0.96);
        panel.lineStyle(5, 0xb87338, 1);
        panel.drawRoundedRect(-334, -58, 668, 116, 24);
        panel.endFill();
        this.orderRoot.addChild(panel);
      }

      const orderCount = Math.max(1, this.orders.length);
      const step = getOrderCupStep(orderCount);
      const startX = -((orderCount - 1) * step) / 2;
      this.orderCupNodes.length = 0;
      this.orders.forEach((drinkId, index) => {
        const root = new PIXI.Container();
        root.position.set(startX + index * step, 1);
        // 暖奶浅色圆杯垫：让红/蓝/黄/绿/紫/棕/白全部 12 款饮品 100% 立体托起
        const coaster = new PIXI.Graphics();
        coaster.beginFill(this.orderCompleted[index] ? 0xd9efcf : 0xf2e3c6, 0.9);
        coaster.lineStyle(1.8, this.orderCompleted[index] ? 0x6ab852 : 0xd6b482, 0.65);
        coaster.drawCircle(0, 2, 43);
        coaster.endFill();
        root.addChild(coaster);

        root.addChild(this.createDrinkVisual(drinkId, ORDER_CUP_HEIGHT, ORDER_CUP_MAX_WIDTH));
        if (this.orderCompleted[index]) {
          root.alpha = 0.78;
          const check = this.createOrderCheckVisual(44);
          check.position.set(22, 16);
          root.addChild(check);
        }
        this.orderRoot.addChild(root);
        this.orderCupNodes.push(root);
      });
    }

    if (!this.orderBagEntering && !this.orderBagExiting) {
      this.renderOrderProgressBox();
    }
  }

  private renderOrderProgressBox(): void {
    if (this.orderBagExiting) {
      return;
    }
    const done = this.countCompletedOrderSlots();
    const total = Math.max(1, this.orders.length);
    const bagNum = Math.min(this.delivered + 1, this.currentRound.orderBagCount);
    const totalBags = Math.max(1, this.currentRound.orderBagCount);
    const x = ORDER_BAG_X;
    const y = ORDER_BAG_Y;
    const box = this.createOrderBagVisual(ORDER_BAG_W, ORDER_BAG_H);
    box.position.set(x, y);
    this.orderRoot.addChild(box);

    // 顶部焦点袋次徽章：「第 1/3 袋」彻底合并双纸袋语义！
    const bagPill = new PIXI.Graphics();
    bagPill.beginFill(0x6b3a19, 0.94);
    bagPill.lineStyle(2, 0xffe49e, 0.9);
    bagPill.drawRoundedRect(x - 42, y - 48, 84, 24, 12);
    bagPill.endFill();
    this.orderRoot.addChild(bagPill);

    const bagTxt = new PIXI.Text(`第${bagNum}/${totalBags}袋`, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 15,
      fill: 0xfff8de,
      fontWeight: '900',
    });
    bagTxt.anchor.set(0.5);
    bagTxt.resolution = 2;
    bagTxt.position.set(x, y - 36);
    this.orderRoot.addChild(bagTxt);

    const label = new PIXI.Text(`${done}/${total}`, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 20,
      fill: 0xffffff,
      fontWeight: '900',
      stroke: 0x6e3a16,
      strokeThickness: 4,
    });
    label.anchor.set(0.5);
    label.resolution = 2;
    label.position.set(x, y + 10);
    this.orderRoot.addChild(label);

    const barW = 84;
    const bar = new PIXI.Graphics();
    bar.beginFill(0x5c3012, 0.35);
    bar.drawRoundedRect(-barW / 2, 0, barW, 10, 5);
    bar.endFill();
    if (done > 0) {
      bar.beginFill(0xffe066, 1);
      bar.drawRoundedRect(-barW / 2, 0, Math.max(10, barW * (done / total)), 10, 5);
      bar.endFill();
    }
    bar.position.set(x, y + 28);
    this.orderRoot.addChild(bar);
  }

  private createOrderCheckVisual(targetW: number): PIXI.Container {
    const tex = TextureCache.get(MILK_TEA_DEMO_TEXTURE_KEYS.orderCheck);
    if (tex) {
      const sprite = new PIXI.Sprite(tex);
      sprite.anchor.set(0.5);
      sprite.scale.set(targetW / tex.width);
      return sprite;
    }
    const check = new PIXI.Graphics();
    check.lineStyle(7, 0x4fc65a, 1);
    check.moveTo(-22, 12);
    check.lineTo(-7, 27);
    check.lineTo(26, -16);
    return check;
  }

  private createOrderBagVisual(targetW: number, targetH: number): PIXI.Container {
    const tex = TextureCache.get(MILK_TEA_DEMO_TEXTURE_KEYS.orderBag);
    if (tex) {
      const sprite = new PIXI.Sprite(tex);
      sprite.anchor.set(0.5);
      sprite.scale.set(Math.min(targetW / tex.width, targetH / tex.height));
      return sprite;
    }
    const box = new PIXI.Graphics();
    box.beginFill(0xd89145, 0.98);
    box.lineStyle(4, 0x8f5a2a, 1);
    box.drawRoundedRect(-44, -42, 88, 84, 10);
    box.endFill();
    box.beginFill(0xf1b25d, 1);
    box.drawRoundedRect(-24, -30, 48, 12, 4);
    box.endFill();
    return box;
  }

  private renderBoard(): void {
    destroyContainerChildren(this.boardRoot);
    this.boardCellNodes.clear();
    const boardW = BOARD_COLS * BOARD_CELL_W + (BOARD_COLS - 1) * BOARD_GAP;
    const boardH = BOARD_ROWS * BOARD_CELL_H + (BOARD_ROWS - 1) * BOARD_GAP;

    for (const cell of this.board) {
      const local = this.getCellLocalCenter(cell);
      const cellRoot = new PIXI.Container();
      cellRoot.position.set(local.x, local.y);
      cellRoot.hitArea = new PIXI.Rectangle(-BOARD_CELL_W / 2, -BOARD_CELL_H / 2, BOARD_CELL_W, BOARD_CELL_H);
      const toolMode = this.activeToolMode;
      if (toolMode === 'removeTray' && cell.tray && !this.isCellLocked(cell.index)) {
        cellRoot.eventMode = 'static';
        cellRoot.cursor = 'pointer';
        cellRoot.on('pointertap', () => this.applyRemoveToolToCell(cell.index));
      } else if (toolMode === 'clearCol' && cell.tray && !this.isColumnLocked(cell.col)) {
        cellRoot.eventMode = 'static';
        cellRoot.cursor = 'pointer';
        cellRoot.on('pointertap', () => this.applyClearColumnTool(cell.col));
      } else if (toolMode != null) {
        cellRoot.eventMode = 'static';
        cellRoot.on('pointertap', () => this.cancelActiveToolMode());
      } else if (cell.blocker && cell.blocker.kind !== 'crate' && !this.isCellLocked(cell.index)) {
        cellRoot.eventMode = 'static';
        cellRoot.cursor = 'pointer';
        cellRoot.on('pointertap', () => this.unlockPaidCell(cell.index));
      }

      if (!cell.tray) {
        const isDropTarget = this.dragState && cell.index === this.dropHighlightIndex;
        const slot = new PIXI.Graphics();
        // 温暖浅木凹刻杯托槽（贴合亚麻桌布，告别生硬半透明灰矩形）
        slot.beginFill(isDropTarget ? 0xfff0b2 : 0xc8a47a, cell.blocker ? 0.14 : isDropTarget ? 0.56 : 0.24);
        slot.lineStyle(
          isDropTarget ? 3.5 : 1.5,
          isDropTarget ? 0xf5b832 : 0xb58958,
          isDropTarget ? 0.95 : cell.blocker ? 0.18 : 0.36,
        );
        slot.drawRoundedRect(-BOARD_CELL_W / 2 + 2, -BOARD_CELL_H / 2 + 2, BOARD_CELL_W - 4, BOARD_CELL_H - 4, 16);
        slot.endFill();
        if (!cell.blocker && !isDropTarget) {
          slot.lineStyle(0);
          slot.beginFill(0xfff9ea, 0.32);
          slot.drawRoundedRect(-BOARD_CELL_W / 2 + 6, BOARD_CELL_H / 2 - 10, BOARD_CELL_W - 12, 5, 3);
          slot.endFill();
        }
        cellRoot.addChild(slot);
        if (isDropTarget) {
          const glow = new PIXI.Graphics();
          glow.beginFill(0xfff8c8, 0.24);
          glow.drawRoundedRect(-BOARD_CELL_W / 2 - 6, -BOARD_CELL_H / 2 - 6, BOARD_CELL_W + 12, BOARD_CELL_H + 12, 20);
          glow.endFill();
          cellRoot.addChildAt(glow, 0);
        }
        if (cell.blocker) {
          cellRoot.addChild(this.createCellBlockerVisual(cell.blocker));
        }
      }

      if (cell.tray && !this.submittingDeliveryCells.has(cell.index)) {
        const isBlockedTarget = this.dragState && cell.index === this.blockedDropIndex;
        const drinkSlots = this.getDisplayDrinkSlots(cell);
        const trayNode = this.createTrayVisual(cell.tray, BOARD_TRAY_W, BOARD_TRAY_H, false, drinkSlots);
        if (isBlockedTarget) {
          trayNode.x = Math.sin(this.dragWobblePhase * 18) * 3;
        }
        cellRoot.addChild(trayNode);
        if (isBlockedTarget) {
          const warn = new PIXI.Graphics();
          warn.lineStyle(4, 0xff5a4f, 0.82);
          warn.drawRoundedRect(-BOARD_CELL_W / 2 + 3, -BOARD_CELL_H / 2 + 3, BOARD_CELL_W - 6, BOARD_CELL_H - 6, 18);
          cellRoot.addChild(warn);
        }
      }
      this.boardRoot.addChild(cellRoot);
      this.boardCellNodes.set(cell.index, cellRoot);
    }
    this.renderToolBoardHighlights();
  }

  private renderPendingTrays(): void {
    destroyContainerChildren(this.trayRoot);
    this.pendingTrays.forEach((tray, index) => {
      const slotX = PENDING_TRAY_SLOT_START_X + index * PENDING_TRAY_SLOT_STEP;
      if (this.dragState?.pendingIndex === index) {
        const placeholder = this.createPendingSlotPlaceholder();
        placeholder.position.set(slotX, 0);
        this.trayRoot.addChild(placeholder);
        return;
      }
      const root = new PIXI.Container();
      root.position.set(slotX, 0);
      root.eventMode = this.canDragPendingTrays() ? 'static' : 'none';
      root.cursor = 'grab';
      root.alpha = this.canDragPendingTrays() ? 1 : 0.72;
      root.hitArea = new PIXI.Rectangle(-114, -76, 228, 152);
      root.on('pointerdown', (event) => this.startDragTray(event, index));
      root.addChild(this.createTrayVisual(tray, PENDING_TRAY_W, PENDING_TRAY_H, false));
      this.trayRoot.addChild(root);
    });
  }

  private createPendingSlotPlaceholder(): PIXI.Container {
    const root = new PIXI.Container();
    const slot = new PIXI.Graphics();
    slot.lineStyle(2, 0xc8782f, 0.32);
    slot.beginFill(0xfff0d0, 0.18);
    slot.drawRoundedRect(-PENDING_TRAY_W / 2, -PENDING_TRAY_H / 2, PENDING_TRAY_W, PENDING_TRAY_H, 14);
    slot.endFill();
    root.addChild(slot);
    root.eventMode = 'none';
    return root;
  }

  private createCellBlockerVisual(blocker: CellBlocker): PIXI.Container {
    const root = new PIXI.Container();
    if (blocker.kind === 'crate') {
      const stateTex = TextureCache.get(MILK_TEA_DEMO_TEXTURE_KEYS.boardCrateStates);
      const tex = stateTex ? this.createSheetFrameTexture(stateTex, blocker.seal === 'full' ? 0 : 1, 2) : null;
      if (tex) {
        const sprite = new PIXI.Sprite(tex);
        sprite.anchor.set(0.5);
        sprite.scale.set(Math.min(154 / tex.width, 108 / tex.height));
        root.addChild(sprite);
        return root;
      }
      const box = new PIXI.Graphics();
      box.beginFill(0xc88745, 0.96);
      box.lineStyle(4, 0x8a5a2c, 1);
      box.drawRoundedRect(-72, -48, 144, 96, 10);
      box.endFill();
      root.addChild(box);
      return root;
    }

    // 统一夏日果茶吧台场景化解锁盖板（放大适配 176×124 格子，清晰大气！）
    const coverKey = blocker.kind === 'coin'
      ? MILK_TEA_DEMO_TEXTURE_KEYS.lockCoin
      : blocker.kind === 'share'
        ? MILK_TEA_DEMO_TEXTURE_KEYS.lockShare
        : MILK_TEA_DEMO_TEXTURE_KEYS.lockAd;
    const coverTex = TextureCache.get(coverKey);
    if (coverTex) {
      const sp = new PIXI.Sprite(coverTex);
      sp.anchor.set(0.5);
      sp.scale.set(Math.min(164 / coverTex.width, 116 / coverTex.height));
      root.addChild(sp);
    } else {
      const fb = new PIXI.Graphics();
      fb.beginFill(0xf7e7cc, 0.96);
      fb.lineStyle(3, 0xb87a42, 1);
      fb.drawRoundedRect(-76, -52, 152, 104, 16);
      fb.endFill();
      root.addChild(fb);
    }

    if (blocker.kind === 'coin') {
      const icon = createCoinIcon(17);
      icon.position.set(-22, 4);
      root.addChild(icon);
      const text = new PIXI.Text(`${blocker.cost}`, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 28,
        fill: 0x733a14,
        fontWeight: '900',
        stroke: 0xfff9ea,
        strokeThickness: 4.5,
        lineJoin: 'round',
      });
      text.anchor.set(0, 0.5);
      text.resolution = 2;
      text.position.set(-1, 4);
      root.addChild(text);
    } else if (blocker.kind === 'share') {
      const text = new PIXI.Text('分享解锁', {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 24,
        fill: 0x2d6a3c,
        fontWeight: '900',
        stroke: 0xf7fff4,
        strokeThickness: 5,
        lineJoin: 'round',
      });
      text.anchor.set(0.5);
      text.resolution = 2;
      text.position.set(-4, 10);
      root.addChild(text);
    } else {
      const vid = createStorybookVideoIcon(0.84);
      const text = new PIXI.Text('解锁', {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 25,
        fill: 0x8f3a1c,
        fontWeight: '900',
        stroke: 0xfff9ee,
        strokeThickness: 5,
        lineJoin: 'round',
      });
      text.anchor.set(0, 0.5);
      text.resolution = 2;
      const totalW = 28 + 6 + text.width;
      vid.position.set(-totalW / 2 + 14, 12);
      text.position.set(-totalW / 2 + 34, 11);
      root.addChild(vid, text);
    }
    return root;
  }

  private createSheetFrameTexture(texture: PIXI.Texture, frameIndex: number, frameCount: number): PIXI.Texture {
    const frameW = texture.width / frameCount;
    const frameH = texture.height;
    return new PIXI.Texture(
      texture.baseTexture,
      new PIXI.Rectangle(frameW * frameIndex, 0, frameW, frameH),
    );
  }

  private mountCoinUnlockLabel(root: PIXI.Container, cost: number): void {
    const icon = createCoinIcon(14);
    icon.position.set(-22, 0);
    root.addChild(icon);
    const text = this.createSmallLabel(`${cost}`, 23, 0xffffff, 0x4f4a50);
    text.anchor.set(0, 0.5);
    text.position.set(-4, 0);
    root.addChild(text);
  }

  private renderTools(): void {
    destroyContainerChildren(this.toolsRoot);
    this.toolActiveHighlight = null;
    const isCompact = Game.logicHeight < 1420;
    const target = isCompact ? 96 : 108;
    const specs = [
      { id: 'removeTray' as const, key: MILK_TEA_DEMO_TEXTURE_KEYS.toolRemove, label: '移盘', x: -206 },
      { id: 'reshuffle' as const, key: MILK_TEA_DEMO_TEXTURE_KEYS.toolReshuffle, label: '换批', x: 0 },
      { id: 'clearCol' as const, key: MILK_TEA_DEMO_TEXTURE_KEYS.toolClearRow, label: '清列', x: 206 },
    ];
    for (const spec of specs) {
      const slot = new PIXI.Container();
      slot.position.set(spec.x, 0);
      const canTapTool = this.canUseTools() && this.activeToolMode == null;
      slot.eventMode = canTapTool ? 'static' : 'none';
      slot.cursor = 'pointer';
      slot.alpha = canTapTool ? 1 : 0.55;
      slot.hitArea = new PIXI.Rectangle(-target / 2 - 6, -target / 2 - 6, target + 12, target + 16);
      attachStorybookPressScale(slot, 1);

      // 吧台胡桃木层板接地投影（与每日限定草坪道具钮同一立体落地层次）
      const shadow = new PIXI.Graphics();
      shadow.beginFill(0x241004, 0.34);
      shadow.drawRoundedRect(-target * 0.43, target * 0.24, target * 0.86, target * 0.27, 18);
      shadow.endFill();
      slot.addChild(shadow);

      const tex = TextureCache.get(spec.key);
      const btn = tex
        ? new PIXI.Sprite(tex)
        : this.createToolFallbackButton(spec.label);
      if (tex) {
        (btn as PIXI.Sprite).anchor.set(0.5);
        btn.scale.set(target / Math.max(tex.width, tex.height));
        btn.position.set(0, -4);
      }
      btn.eventMode = 'none';
      slot.addChild(btn);

      // 统一每日限定/果切高对比深海蓝粗描边白字，贴紧蓝钮底沿、绝不遮挡金色图标主体
      const cap = new PIXI.Text(spec.label, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: isCompact ? 22 : 24,
        fill: 0xfffef8,
        fontWeight: '900',
        stroke: 0x164275,
        strokeThickness: 5.5,
        lineJoin: 'round',
      });
      cap.anchor.set(0.5);
      cap.resolution = 2;
      cap.position.set(0, Math.round(target * 0.36));
      slot.addChild(cap);

      // 右上角动态角标：有万能道具券时亮翠绿数字徽章，无券时显示珊瑚红视频角标
      const ownedTickets = getUniversalToolTicketCount();
      const badge = new PIXI.Container();
      const badgeRadius = isCompact ? 15 : 17;
      const bbg = new PIXI.Graphics();
      bbg.beginFill(ownedTickets > 0 ? 0x36b54a : 0xe8453c, 1);
      bbg.lineStyle(2.6, 0xfff8eb, 1);
      bbg.drawCircle(0, 0, badgeRadius);
      bbg.endFill();
      badge.addChild(bbg);
      if (ownedTickets > 0) {
        const cntText = new PIXI.Text(ownedTickets > 99 ? '99+' : String(ownedTickets), {
          fontFamily: STORYBOOK_FONT_FAMILY,
          fontSize: ownedTickets > 9 ? 15 : 18,
          fill: 0xffffff,
          fontWeight: '900',
          stroke: 0x165922,
          strokeThickness: 3,
        });
        cntText.anchor.set(0.5);
        cntText.resolution = 2;
        badge.addChild(cntText);
      } else {
        const vid = createStorybookVideoIcon(isCompact ? 0.56 : 0.62);
        badge.addChild(vid);
      }
      badge.position.set(Math.round(target * 0.41), Math.round(-target * 0.41));
      slot.addChild(badge);

      const isActiveTool = (spec.key === MILK_TEA_DEMO_TEXTURE_KEYS.toolRemove && this.activeToolMode === 'removeTray')
        || (spec.key === MILK_TEA_DEMO_TEXTURE_KEYS.toolClearRow && this.activeToolMode === 'clearCol');
      if (isActiveTool) {
        const active = this.createGreenToolButtonHighlight(target * 0.58);
        slot.addChildAt(active, 0);
        this.toolActiveHighlight = active;
      }
      slot.on('pointertap', () => {
        if (!canTapTool) {
          return;
        }
        AudioManager.playButtonSound();
        this.showToolIntroOverlay(spec.id);
      });
      this.toolsRoot.addChild(slot);
    }
  }

  private renderToolBoardHighlights(): void {
    destroyContainerChildren(this.boardToolHighlightRoot);
    this.boardToolHighlightNodes = [];
    if (!this.activeToolMode) {
      return;
    }
    for (const cell of this.board) {
      if (this.activeToolMode === 'removeTray' && cell.tray && !this.isCellLocked(cell.index)) {
        const local = this.getCellLocalCenter(cell);
        const highlight = this.createGreenBoardTrayHighlight();
        highlight.position.set(local.x, local.y);
        this.boardToolHighlightRoot.addChild(highlight);
        this.boardToolHighlightNodes.push(highlight);
      } else if (this.activeToolMode === 'clearCol' && cell.tray && !this.isColumnLocked(cell.col)) {
        const local = this.getCellLocalCenter(cell);
        const highlight = this.createGreenBoardColumnHighlight();
        highlight.position.set(local.x, local.y);
        this.boardToolHighlightRoot.addChild(highlight);
        this.boardToolHighlightNodes.push(highlight);
      }
    }
  }

  private createGreenToolButtonHighlight(radius: number): PIXI.Container {
    const root = new PIXI.Container();
    root.eventMode = 'none';

    const glow = new PIXI.Graphics();
    glow.beginFill(TOOL_FX_GREEN_GLOW, 0.24);
    glow.drawCircle(0, 0, radius * 1.08);
    glow.endFill();
    root.addChild(glow);

    const fill = new PIXI.Graphics();
    fill.beginFill(TOOL_FX_GREEN_FILL, 0.18);
    fill.drawCircle(0, 0, radius * 0.92);
    fill.endFill();
    root.addChild(fill);

    return root;
  }

  private createGreenBoardTrayHighlight(): PIXI.Container {
    const root = new PIXI.Container();
    root.eventMode = 'none';
    const hw = BOARD_CELL_W / 2 - 4;
    const hh = BOARD_CELL_H / 2 - 4;
    const cr = 17;

    const outerGlow = new PIXI.Graphics();
    outerGlow.beginFill(TOOL_FX_GREEN_GLOW, 0.14);
    outerGlow.drawRoundedRect(-hw - 8, -hh - 8, (hw + 8) * 2, (hh + 8) * 2, cr + 4);
    outerGlow.endFill();
    root.addChild(outerGlow);

    const fill = new PIXI.Graphics();
    fill.beginFill(TOOL_FX_GREEN_FILL, 0.2);
    fill.drawRoundedRect(-hw + 2, -hh + 2, (hw - 2) * 2, (hh - 2) * 2, cr - 1);
    fill.endFill();
    root.addChild(fill);

    return root;
  }

  private createGreenBoardColumnHighlight(): PIXI.Container {
    const root = new PIXI.Container();
    root.eventMode = 'none';
    const hw = BOARD_CELL_W / 2 - 3;
    const hh = BOARD_CELL_H / 2 - 3;
    const cr = 16;

    const glow = new PIXI.Graphics();
    glow.beginFill(TOOL_FX_GREEN_GLOW, 0.12);
    glow.drawRoundedRect(-hw - 6, -hh - 6, (hw + 6) * 2, (hh + 6) * 2, cr + 3);
    glow.endFill();
    root.addChild(glow);

    const fill = new PIXI.Graphics();
    fill.beginFill(TOOL_FX_GREEN_FILL, 0.24);
    fill.drawRoundedRect(-hw, -hh, hw * 2, hh * 2, cr);
    fill.endFill();
    root.addChild(fill);

    return root;
  }

  private updateToolFxPulse(dt: number): void {
    this.toolFxPhase += dt;
    const breath = 0.5 + 0.5 * Math.sin(this.toolFxPhase * 5.5);
    const buttonScale = 0.96 + breath * 0.06;
    const buttonAlpha = 0.78 + breath * 0.22;
    const boardScale = 0.98 + breath * 0.04;
    const boardAlpha = 0.84 + breath * 0.16;

    if (this.toolActiveHighlight) {
      this.toolActiveHighlight.scale.set(buttonScale);
      this.toolActiveHighlight.alpha = buttonAlpha;
    }
    for (const node of this.boardToolHighlightNodes) {
      node.scale.set(boardScale);
      node.alpha = boardAlpha;
    }
  }

  private createToolFallbackButton(label: string): PIXI.Container {
    const root = new PIXI.Container();
    const bg = new PIXI.Graphics();
    bg.beginFill(0xffb04a, 0.96);
    bg.lineStyle(3, 0xc8782f, 1);
    bg.drawCircle(0, 0, 40);
    bg.endFill();
    root.addChild(bg);
    const text = new PIXI.Text(label, {
      fontSize: 28,
      fill: 0xffffff,
      fontWeight: '900',
      stroke: 0xc8782f,
      strokeThickness: 4,
    });
    text.anchor.set(0.5);
    text.resolution = 2;
    root.addChild(text);
    return root;
  }

  private createSmallLabel(label: string, fontSize: number, fill: number, stroke: number): PIXI.Text {
    const text = new PIXI.Text(label, {
      fontSize,
      fill,
      fontWeight: '900',
      stroke,
      strokeThickness: 4,
    });
    text.anchor.set(0.5);
    text.resolution = 2;
    return text;
  }

  private renderHud(): void {
    destroyContainerChildren(this.hudRoot);
  }

  private canUseTools(): boolean {
    return !this.dragState
      && !this.hasActiveBoardMotion()
      && !this.isRoundComplete()
      && !this.roundStartBannerOpen;
  }

  private canDragPendingTrays(): boolean {
    return this.canUseTools() && this.activeToolMode == null;
  }

  private hasActiveBoardMotion(): boolean {
    return this.flyAnimations.length > 0
      || this.deliveryAnimations.length > 0
      || this.pendingEmptyTrayCells.size > 0
      || this.pendingDeliveries.size > 0
      || this.submittingDeliveryCells.size > 0
      || this.vanishingEmptyTrayCells.size > 0;
  }

  private isCellLocked(cellIndex: number): boolean {
    return this.pendingEmptyTrayCells.has(cellIndex)
      || this.pendingDeliveries.has(cellIndex)
      || this.submittingDeliveryCells.has(cellIndex)
      || this.vanishingEmptyTrayCells.has(cellIndex)
      || this.flyAnimations.some(
        (anim) => anim.sourceCellIndex === cellIndex || anim.targetCellIndex === cellIndex,
      )
      || this.deliveryAnimations.some((anim) => {
        const cell = this.board[cellIndex];
        if (!cell) {
          return false;
        }
        const world = this.getBoardCellWorldPos(cell.index);
        return Math.abs(anim.fromX - world.x) < 1
          && Math.abs(anim.fromY - world.y) < 1;
      });
  }

  private isColumnLocked(col: number): boolean {
    return this.board.some((cell) => cell.col === col && this.isCellLocked(cell.index));
  }

  private columnHasTray(col: number): boolean {
    return this.board.some((cell) => cell.col === col && cell.tray);
  }

  private unlockPaidCell(cellIndex: number): void {
    if (this.activeToolMode || this.roundStartBannerOpen || this.hasActiveBoardMotion()) {
      return;
    }
    const cell = this.board[cellIndex];
    if (!cell?.blocker || cell.blocker.kind === 'crate') {
      return;
    }
    if (cell.blocker.kind === 'ad') {
      void this.unlockAdCellByRewardedVideo(cellIndex);
      return;
    }
    if (cell.blocker.kind === 'share') {
      void this.unlockShareCell(cellIndex);
      return;
    }
    if (cell.blocker.kind === 'coin') {
      const cost = cell.blocker.cost;
      const balance = getCoinBalance();
      if (balance < cost) {
        this.showToolToast(`金币不足，还差 ${cost - balance} 金币`);
        return;
      }
      const spent = spendCoins(cost);
      if (!spent.ok) {
        this.showToolToast(`金币不足，还差 ${cost - getCoinBalance()} 金币`);
        return;
      }
      this.coinBar.refresh();
      this.applyCellUnlock(cellIndex, `已花费 ${cell.blocker.cost} 金币解锁格子。`);
    }
  }

  private applyCellUnlock(cellIndex: number, message: string): void {
    const cell = this.board[cellIndex];
    if (!cell?.blocker) {
      return;
    }
    this.spawnCellUnlockEffect(cell);
    cell.blocker = null;
    this.setMessage(message);
    this.renderBoard();
  }

  private async unlockShareCell(cellIndex: number): Promise<void> {
    if (this.activeToolMode || this.roundStartBannerOpen || this.hasActiveBoardMotion()) {
      return;
    }
    const cell = this.board[cellIndex];
    if (!cell?.blocker || cell.blocker.kind !== 'share') {
      return;
    }
    const shareResult = await shareGameForReward({
      title: pickMilkTeaShopCellUnlockShareTitle(),
      imageUrl: MILK_TEA_SHOP_JIANGHU_RESCUE_SHARE_CARD_PATH,
      query: 'from=share&entry=milk_tea_shop_cell_unlock',
    });
    if (shareResult === 'shared' || shareResult === 'unavailable') {
      this.applyCellUnlock(cellIndex, '江湖好友已接单，格子解锁！');
      analytics.track('milk_tea_shop_cell_unlock_share', {
        cell_index: cellIndex,
        shop_level: this.currentRound.shopLevel,
        share_result: shareResult,
      });
      return;
    }
    if (shareResult === 'failed') {
      this.showToolToast('分享失败，请稍后再试');
    }
  }

  private async unlockAdCellByRewardedVideo(cellIndex: number): Promise<void> {
    if (this.activeToolMode || this.roundStartBannerOpen || this.hasActiveBoardMotion()) {
      return;
    }
    const cell = this.board[cellIndex];
    if (!cell?.blocker || cell.blocker.kind !== 'ad') {
      return;
    }
    if (this.rewardedAdBusy) {
      this.showToolToast('广告加载中');
      return;
    }
    this.rewardedAdBusy = true;
    try {
      const result = await showRewardedAd({
        scene: 'milk_tea_cell_unlock_ad',
        extra: { cell_index: cellIndex, shop_level: this.currentRound.shopLevel },
      }, MILK_TEA_SHOP_REWARDED_AD_UNIT_ID);
      if (result === 'completed' || result === 'unavailable') {
        if (result === 'unavailable') {
          recordDailyAdMilestoneView();
        }
        this.applyCellUnlock(cellIndex, '已观看广告，格子解锁。');
        analytics.track('milk_tea_shop_cell_unlock_ad', {
          cell_index: cellIndex,
          shop_level: this.currentRound.shopLevel,
          ad_result: result,
        });
        return;
      }
      if (result === 'skipped') {
        this.showToolToast('看完广告后才能解锁');
        return;
      }
      this.showToolToast('广告暂不可用，请稍后再试');
    } finally {
      this.rewardedAdBusy = false;
    }
  }

  private isRoundComplete(): boolean {
    return this.delivered >= this.currentRound.orderBagCount;
  }

  private completeRoundByGm(): void {
    if (this.roundSettled) {
      return;
    }
    this.endDrag(false);
    this.clearOverlayAnimations();
    this.pendingEmptyTrayCells.clear();
    this.pendingDeliveries.clear();
    this.submittingDeliveryCells.clear();
    this.vanishingEmptyTrayCells.clear();
    this.cascadeFrontier = [];
    this.cascadeUsedStepKeys.clear();
    this.cascadeChainCount = 0;
    this.orderBagExiting = false;
    this.orderBagEntering = false;
    this.delivered = this.currentRound.orderBagCount;
    this.orderCompleted = this.orderCompleted.map(() => true);
    this.activeToolMode = null;
    this.dropHighlightIndex = -1;
    this.blockedDropIndex = -1;
    this.setMessage('GM：已完成本局订单，直接进入结算。');
    this.renderRoundProgress();
    this.renderOrders();
    this.renderBoard();
    this.renderTools();
    this.renderPendingTrays();
    this.settleRoundIfNeeded();
  }

  private showToolIntroOverlay(toolId: MilkTeaToolId): void {
    const availability = this.getToolAvailability(toolId);
    if (!availability.ok) {
      this.showToolToast(availability.message);
      return;
    }

    const meta: Record<MilkTeaToolId, { title: string; desc: string; key: string }> = {
      removeTray: {
        title: '移除托盘',
        desc: '任选棋盘 1 盘果茶直接清走，立即腾出空位',
        key: MILK_TEA_DEMO_TEXTURE_KEYS.toolRemove,
      },
      reshuffle: {
        title: '重发托盘',
        desc: '立即更换底部 3 盘待放果茶，棋盘保持不变',
        key: MILK_TEA_DEMO_TEXTURE_KEYS.toolReshuffle,
      },
      clearCol: {
        title: '清空一列',
        desc: '任选棋盘 1 整列果茶托盘全部清除，强势救场',
        key: MILK_TEA_DEMO_TEXTURE_KEYS.toolClearRow,
      },
    };
    const info = meta[toolId];
    const { root, stage } = createCompactStorybookBoardShell(
      info.title,
      () => {
        AudioManager.playButtonSound();
        this.dismissOverlay(root);
      },
      true,
      true,
    );

    const aura = createSoftWarmAuraSprite(190, 0xffd75e, 0.52);
    aura.position.set(0, -82);
    stage.addChild(aura);

    const tex = TextureCache.get(info.key);
    if (tex) {
      const icon = new PIXI.Sprite(tex);
      icon.anchor.set(0.5);
      icon.scale.set(112 / Math.max(tex.width, tex.height));
      icon.position.set(0, -82);
      stage.addChild(icon);
    }

    const desc = new PIXI.Text(info.desc, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 22,
      fill: 0x6b3a18,
      fontWeight: '900',
      align: 'center',
      wordWrap: true,
      wordWrapWidth: 380,
      lineHeight: 32,
    });
    desc.anchor.set(0.5);
    desc.resolution = 2;
    desc.position.set(0, 32);
    stage.addChild(desc);

    const ownedTickets = getUniversalToolTicketCount();
    if (ownedTickets > 0) {
      const ticketBtn = createStorybookCtaPill(
        `用万能道具券（余 ${ownedTickets}）`,
        356,
        84,
        'green',
        () => {
          AudioManager.playButtonSound();
          const res = consumeUniversalToolTicket(1);
          if (!res.consumed) {
            this.showToolToast('万能道具券不足');
            return;
          }
          this.dismissOverlay(root);
          this.showToolToast(`已用 1 张万能道具券（余 ${res.count}）`);
          this.activateToolAfterReward(toolId);
        },
        { fontSize: 25 },
      );
      ticketBtn.position.set(0, 152);
      stage.addChild(ticketBtn);
    } else {
      trackAdEntryShow(
        { scene: 'milk_tea_tool_use', extra: { tool_id: toolId, shop_level: this.currentRound.shopLevel } },
        MILK_TEA_SHOP_REWARDED_AD_UNIT_ID,
      );
      const adBtn = createStorybookCtaPill(
        '看广告免费用',
        356,
        84,
        'green',
        () => {
          AudioManager.playButtonSound();
          void this.runToolRewardedAction(toolId, root);
        },
        { fontSize: 27, leftIcon: createStorybookVideoIcon(0.95) },
      );
      adBtn.position.set(0, 152);
      stage.addChild(adBtn);
    }

    this.overlayRoot.addChild(root);
  }

  private createCloseButton(): PIXI.Container {
    const root = new PIXI.Container();
    root.eventMode = 'static';
    root.cursor = 'pointer';
    root.hitArea = new PIXI.Circle(0, 0, 34);
    const bg = new PIXI.Graphics();
    bg.beginFill(0xf3635d, 1);
    bg.lineStyle(4, 0xb13d36, 1);
    bg.drawCircle(0, 0, 26);
    bg.endFill();
    root.addChild(bg);
    const mark = new PIXI.Text('×', {
      fontSize: 34,
      fill: 0xffffff,
      fontWeight: '900',
      stroke: 0xb13d36,
      strokeThickness: 2,
    });
    mark.anchor.set(0.5);
    mark.position.set(0, -2);
    mark.resolution = 2;
    root.addChild(mark);
    return root;
  }

  private getToolAvailability(toolId: MilkTeaToolId): { ok: boolean; message: string } {
    if (!this.canUseTools()) {
      return { ok: false, message: '当前还不能使用道具' };
    }
    if (toolId === 'removeTray' && !this.board.some((cell) => cell.tray && !this.isCellLocked(cell.index))) {
      return { ok: false, message: '棋盘上还没有托盘可移除' };
    }
    if (toolId === 'clearCol' && !this.board.some((cell) => this.columnHasTray(cell.col) && !this.isColumnLocked(cell.col))) {
      return { ok: false, message: '棋盘上没有可消除的列' };
    }
    return { ok: true, message: '' };
  }

  private async runToolRewardedAction(toolId: MilkTeaToolId, panelRoot: PIXI.Container): Promise<void> {
    if (this.rewardedAdBusy) {
      this.showToolToast('广告加载中');
      return;
    }
    this.rewardedAdBusy = true;
    try {
      const result = await showRewardedAd({
        scene: 'milk_tea_tool_use',
        extra: { tool_id: toolId, shop_level: this.currentRound.shopLevel },
      }, MILK_TEA_SHOP_REWARDED_AD_UNIT_ID);
      if (result === 'completed' || result === 'unavailable') {
        if (result === 'unavailable') {
          recordDailyAdMilestoneView();
        }
        this.dismissOverlay(panelRoot);
        this.activateToolAfterReward(toolId);
        analytics.track('milk_tea_shop_tool_use', {
          tool_id: toolId,
          shop_level: this.currentRound.shopLevel,
          ad_result: result,
        });
        return;
      }
      if (result === 'skipped') {
        this.showToolToast('看完广告后才能使用');
        return;
      }
      this.showToolToast('广告暂不可用，请稍后再试');
    } finally {
      this.rewardedAdBusy = false;
    }
  }

  private activateToolAfterReward(toolId: MilkTeaToolId): void {
    if (toolId === 'removeTray') {
      this.useToolRemove();
      return;
    }
    if (toolId === 'reshuffle') {
      this.useToolReshuffle();
      return;
    }
    this.useToolClearRow();
  }

  private showToolToast(message: string): void {
    const api = typeof wx !== 'undefined' ? wx : null;
    api?.showToast?.({ title: message, icon: 'none' });
    this.setMessage(message);
  }

  private useToolRemove(): void {
    if (!this.canUseTools()) {
      return;
    }
    if (!this.board.some((cell) => cell.tray && !this.isCellLocked(cell.index))) {
      this.setMessage('棋盘上还没有托盘可移除。');
      return;
    }
    this.activeToolMode = this.activeToolMode === 'removeTray' ? null : 'removeTray';
    this.setMessage(this.activeToolMode === 'removeTray'
      ? '请选择棋盘上的一个托盘，直接消除。'
      : '已取消移除道具。');
    this.renderAll();
  }

  private useToolReshuffle(): void {
    if (!this.canUseTools()) {
      return;
    }
    AudioManager.playToolShuffleSound();
    this.activeToolMode = null;
    this.refillPendingBatch();
    this.selectedTrayIndex = 0;
    this.setMessage('已重新发放底部 3 个待放托盘。');
    this.renderAll();
  }

  private useToolClearRow(): void {
    if (!this.canUseTools()) {
      return;
    }
    for (let col = 0; col < BOARD_COLS; col += 1) {
      if (this.columnHasTray(col) && !this.isColumnLocked(col)) {
        this.activeToolMode = this.activeToolMode === 'clearCol' ? null : 'clearCol';
        this.setMessage(this.activeToolMode === 'clearCol'
          ? '请选择棋盘上的一列，整列托盘都会消除。'
          : '已取消消除一列道具。');
        this.renderAll();
      return;
      }
    }
    this.setMessage('棋盘上没有可消除的列。');
  }

  private applyRemoveToolToCell(cellIndex: number): void {
    if (this.activeToolMode !== 'removeTray' || !this.canUseTools()) {
      return;
    }
    const cell = this.board[cellIndex];
    if (!cell?.tray || this.isCellLocked(cellIndex)) {
      return;
    }
    this.activeToolMode = null;
    AudioManager.playToolMagicSound();
    this.spawnTrayRemoveEffect(cell);
    cell.tray = null;
    this.setMessage('已消除选中的托盘。');
    this.checkRoundState();
    this.renderAll();
  }

  private applyClearColumnTool(col: number): void {
    if (this.activeToolMode !== 'clearCol' || !this.canUseTools()) {
      return;
    }
    if (this.isColumnLocked(col)) {
      return;
    }
    const cells = this.board.filter((cell) => cell.col === col && cell.tray);
    if (cells.length === 0) {
      this.setMessage('这一列没有可消除的托盘。');
      return;
    }
    this.activeToolMode = null;
    AudioManager.playToolMagicSound();
    for (const cell of cells) {
      this.spawnTrayRemoveEffect(cell);
      cell.tray = null;
    }
    this.setMessage(`已消除第 ${col + 1} 列的托盘。`);
    this.checkRoundState();
    this.renderAll();
  }

  private placeSelectedTray(cellIndex: number): void {
    this.placePendingTrayAtCell(this.selectedTrayIndex, cellIndex);
  }

  private placePendingTrayAtCell(pendingIndex: number, cellIndex: number): boolean {
    if (this.hasActiveBoardMotion()) {
      this.setMessage('饮品还在移动，等动画结束后再放下托盘。');
      return false;
    }
    if (this.isRoundComplete()) {
      this.setMessage('本局已完成，继续营业会开启下一局。');
      return false;
    }
    const cell = this.board[cellIndex];
    const tray = this.pendingTrays[pendingIndex];
    if (!tray) {
      this.setMessage('没有可放置的托盘了。');
      return false;
    }
    if (!cell || cell.tray) {
      AudioManager.playSoftBumpSound();
      this.setMessage('中间区域只能放到空格里。');
      return false;
    }
    if (cell.blocker) {
      AudioManager.playSoftBumpSound();
      this.setMessage('这个格子还没解锁，先解锁后才能放托盘。');
      return false;
    }

    cell.tray = tray;
    this.pendingTrays.splice(pendingIndex, 1);
    this.selectedTrayIndex = Math.min(pendingIndex, Math.max(0, this.pendingTrays.length - 1));
    if (this.pendingTrays.length === 0) {
      this.refillPendingBatch();
    }

    this.spawnPlaceEffect(cell);

    const moved = this.mergeFromPlacedTray(cellIndex);
    if (moved > 0) {
      AudioManager.playTrayDropSound();
      AudioManager.playMilkTeaTraySwapSound(1);
      if (isMilkTeaTutorialDone() && !isMilkTeaMergeHintDone()) {
        markMilkTeaMergeHintDone();
        this.spawnNonBlockingGuideHint(
          '相邻同款自动聚拢，满 6 杯打包出餐！',
          Math.round(this.boardRoot.y - 216 * this.boardScale),
          2.8,
        );
      }
    } else {
      AudioManager.playTrayDropSound();
    }
    this.advanceMilkTeaTutorialAfterPlace(cellIndex, moved);
    Haptics.light();
    const willEmptyTray = this.pendingEmptyTrayCells.has(cellIndex);
    const delivering = this.tryDeliverCompletedTrays();
    if (delivering > 0) {
      this.setMessage(`同色满盘！${delivering} 盘饮品准备提交，随后整盘飞向订单栏。`);
    } else if (moved > 0 && willEmptyTray) {
      this.setMessage('相邻托盘正在交换整理同色饮品，飞完后空盘会收起。');
    } else if (moved > 0) {
      this.setMessage('相邻托盘已交换整理：同色集中到已有托盘，其它饮品换回新托盘。');
    } else {
      this.setMessage('已放下托盘。继续让同款饮品相邻，凑满 6 杯后交付订单。');
    }
    this.checkRoundState();
    this.renderAll();
    // 落盘真实物体物理微沉 + 弹性回弹（在 renderAll 重建完真实格节点后直接驱动该格，零鬼影打架）
    const placedNode = this.boardCellNodes.get(cellIndex);
    if (placedNode && !placedNode.destroyed) {
      playSettleSinkBounce(placedNode, 5.5, 1.09, 0.91, 0.23);
    }
    return true;
  }

  private startDragTray(event: PIXI.FederatedPointerEvent, pendingIndex: number): void {
    if (!this.canDragPendingTrays()) {
      return;
    }
    if (this.tutorialOverlay.visible) {
      this.tutorialOverlay.hide();
    }
    const tray = this.pendingTrays[pendingIndex];
    if (!tray) {
      return;
    }
    AudioManager.playButtonSound();
    this.selectedTrayIndex = pendingIndex;
    this.endDrag(false);
    const node = this.createTrayVisual(tray, PENDING_TRAY_W, PENDING_TRAY_H, false);
    node.alpha = 0.96;
    node.scale.set(1.08);
    node.eventMode = 'none';
    this.overlayRoot.addChild(node);
    this.dragState = { tray, pendingIndex, node, snap: null, lastLocalX: 0, lastLocalY: 0 };
    const local = event.getLocalPosition(this.container);
    this.updateDragAtLocal(local.x, local.y);
    this.dropHighlightIndex = -1;
    this.blockedDropIndex = -1;
    this.attachDragPointerBridge();
    this.renderPendingTrays();
    this.renderBoard();
  }

  private getPixiEvents(): PixiEventsHost | null {
    try {
      const renderer = Game.app?.renderer as PIXI.Renderer & { events?: PixiEventsHost };
      return renderer?.events ?? null;
    } catch {
      return null;
    }
  }

  private mapClientToGlobal(clientX: number, clientY: number): PIXI.Point {
    const point = new PIXI.Point();
    const events = this.getPixiEvents();
    if (events?.mapPositionToPoint) {
      events.mapPositionToPoint(point, clientX, clientY);
    }
    return point;
  }

  /** 微信等环境下 Pixi 小块命中区跟丢 pointermove，需 global + DOM 双通道跟踪 */
  private attachDragPointerBridge(): void {
    this.detachDragPointerBridge();

    const onMove = (event: PIXI.FederatedPointerEvent) => {
      if (this.dragUsesDom || !this.dragState || this.dragState.snap) {
        return;
      }
      const local = event.getLocalPosition(this.container);
      this.updateDragAtLocal(local.x, local.y);
    };

    const onUp = (event: PIXI.FederatedPointerEvent) => {
      if (!this.dragState || this.dragState.snap) {
        return;
      }
      const local = event.getLocalPosition(this.container);
      this.releaseDragAtLocal(local.x, local.y);
    };

    this.container.on('globalpointermove', onMove);
    this.container.on('pointerup', onUp);
    this.container.on('pointerupoutside', onUp);
    this.container.on('pointercancel', onUp);

    const cleanups: Array<() => void> = [
      () => this.container.off('globalpointermove', onMove),
      () => this.container.off('pointerup', onUp),
      () => this.container.off('pointerupoutside', onUp),
      () => this.container.off('pointercancel', onUp),
    ];

    const el = this.getPixiEvents()?.domElement;
    if (el?.addEventListener) {
      const onDomMove = (ev: PointerEvent | TouchEvent) => {
        if (!this.dragState || this.dragState.snap) {
          return;
        }
        let clientX = 0;
        let clientY = 0;
        if (ev.type === 'touchmove' && 'touches' in ev) {
          if (ev.touches.length === 0) {
            return;
          }
          clientX = ev.touches[0]!.clientX;
          clientY = ev.touches[0]!.clientY;
        } else if ('clientY' in ev) {
          clientX = (ev as PointerEvent).clientX;
          clientY = (ev as PointerEvent).clientY;
        } else {
          return;
        }
        const global = this.mapClientToGlobal(clientX, clientY);
        const local = this.container.toLocal(global);
        this.updateDragAtLocal(local.x, local.y);
        if (ev.type === 'touchmove') {
          (ev as TouchEvent).preventDefault();
        }
      };

      const onDomEnd = () => {
        if (!this.dragState || this.dragState.snap) {
          return;
        }
        this.releaseDragAtLocal(this.dragState.lastLocalX, this.dragState.lastLocalY);
      };

      el.addEventListener('pointermove', onDomMove as EventListener, true);
      el.addEventListener('touchmove', onDomMove as EventListener, { capture: true, passive: false });
      el.addEventListener('pointerup', onDomEnd, true);
      el.addEventListener('pointercancel', onDomEnd, true);
      el.addEventListener('touchend', onDomEnd, true);
      el.addEventListener('touchcancel', onDomEnd, true);
      cleanups.push(() => {
        el.removeEventListener('pointermove', onDomMove as EventListener, true);
        el.removeEventListener('touchmove', onDomMove as EventListener, { capture: true } as AddEventListenerOptions);
        el.removeEventListener('pointerup', onDomEnd, true);
        el.removeEventListener('pointercancel', onDomEnd, true);
        el.removeEventListener('touchend', onDomEnd, true);
        el.removeEventListener('touchcancel', onDomEnd, true);
      });
      this.dragUsesDom = true;
    }

    this.trayRoot.eventMode = 'none';
    this.toolsRoot.eventMode = 'none';

    this.dragListenerCleanup = () => {
      for (const cleanup of cleanups) {
        cleanup();
      }
      this.trayRoot.eventMode = 'passive';
      this.toolsRoot.eventMode = 'passive';
      this.dragUsesDom = false;
    };
  }

  private detachDragPointerBridge(): void {
    this.dragListenerCleanup?.();
    this.dragListenerCleanup = null;
    this.dragUsesDom = false;
  }

  private updateDragAtLocal(localX: number, localY: number): void {
    if (!this.dragState || this.dragState.snap) {
      return;
    }
    this.dragState.lastLocalX = localX;
    this.dragState.lastLocalY = localY;
    this.dragState.node.position.set(localX, localY + DRAG_LIFT_OFFSET_Y);
    const nextHighlight = this.resolveDropCellIndex(localX, localY);
    const hoveredCell = this.getAnyBoardCellIndexAt(localX, localY);
    const nextBlocked = nextHighlight < 0
      && hoveredCell >= 0
      && (this.board[hoveredCell]?.tray || this.board[hoveredCell]?.blocker)
      && !this.isCellLocked(hoveredCell)
      ? hoveredCell
      : -1;
    if (nextHighlight !== this.dropHighlightIndex || nextBlocked !== this.blockedDropIndex) {
      this.dropHighlightIndex = nextHighlight;
      this.blockedDropIndex = nextBlocked;
      this.renderBoard();
    }
  }

  private releaseDragAtLocal(localX: number, localY: number): void {
    if (!this.dragState || this.dragState.snap) {
      return;
    }
    this.detachDragPointerBridge();
    const cellIndex = this.resolveDropCellIndex(localX, localY);
    if (cellIndex >= 0) {
      this.dragCancelMessage = '';
      this.startDragSnap('place', cellIndex, this.getBoardCellWorldPos(cellIndex));
      return;
    }
    const direct = this.getAnyBoardCellIndexAt(localX, localY);
    if (direct >= 0 && (this.board[direct]?.tray || this.board[direct]?.blocker)) {
      this.spawnInvalidDropEffect(direct);
    }
    this.dragCancelMessage = direct >= 0 && this.board[direct]?.blocker
      ? '这个格子还没解锁，不能放托盘。'
      : direct >= 0 && this.board[direct]?.tray
        ? '这里已经有托盘了，只能放到空格里。'
      : '拖到中间阴影格里再松手放置。';
    this.startDragSnap('cancel', -1, this.getPendingTrayWorldPos(this.dragState.pendingIndex));
  }

  private getPendingTrayWorldPos(index: number): { x: number; y: number } {
    return {
      x: this.trayRoot.x + PENDING_TRAY_SLOT_START_X + index * PENDING_TRAY_SLOT_STEP,
      y: this.trayRoot.y,
    };
  }

  private getBoardCellWorldPos(cellIndex: number): { x: number; y: number } {
    const cell = this.board[cellIndex];
    if (!cell) {
      return { x: this.boardRoot.x, y: this.boardRoot.y };
    }
    const local = this.getCellLocalCenter(cell);
    return {
      x: this.boardRoot.x + local.x * this.boardScale,
      y: this.boardRoot.y + local.y * this.boardScale,
    };
  }

  private resolveDropCellIndex(stageX: number, stageY: number): number {
    const direct = this.getBoardCellIndexAt(stageX, stageY);
    if (direct >= 0 && !this.board[direct]?.tray) {
      return direct;
    }
    let best = -1;
    let bestDist = Number.POSITIVE_INFINITY;
    for (const cell of this.board) {
      if (cell.tray || cell.blocker || this.isCellLocked(cell.index)) {
        continue;
      }
      const world = this.getBoardCellWorldPos(cell.index);
      const dist = Math.hypot(stageX - world.x, stageY - world.y);
      if (dist <= DROP_SNAP_RADIUS && dist < bestDist) {
        bestDist = dist;
        best = cell.index;
      }
    }
    return best;
  }

  private startDragSnap(
    kind: 'place' | 'cancel',
    cellIndex: number,
    target: { x: number; y: number },
  ): void {
    if (!this.dragState) {
      return;
    }
    const node = this.dragState.node;
    this.dragState.snap = {
      kind,
      cellIndex,
      fromX: node.x,
      fromY: node.y,
      toX: target.x,
      toY: target.y,
      elapsed: 0,
      duration: DRAG_SNAP_DURATION,
    };
    node.rotation = 0;
    this.dropHighlightIndex = kind === 'place' ? cellIndex : -1;
    this.blockedDropIndex = -1;
    this.renderBoard();
  }

  private updateDragSnap(dt: number): void {
    if (!this.dragState?.snap) {
      return;
    }
    const snap = this.dragState.snap;
    snap.elapsed += dt;
    const t = Math.min(1, snap.elapsed / snap.duration);
    const eased = 1 - (1 - t) ** 3;
    const node = this.dragState.node;
    node.position.set(
      snap.fromX + (snap.toX - snap.fromX) * eased,
      snap.fromY + (snap.toY - snap.fromY) * eased,
    );
    if (snap.kind === 'place') {
      const lift = DRAG_LIFT_OFFSET_Y * (1 - eased);
      node.position.y += lift;
      node.scale.set(1.08 - 0.08 * eased);
    } else {
      node.scale.set(1.08 - 0.04 * eased);
    }
    if (t >= 1) {
      this.finishDragSnap();
    }
  }

  private finishDragSnap(): void {
    if (!this.dragState?.snap) {
      return;
    }
    const { kind, cellIndex } = this.dragState.snap;
    const pendingIndex = this.dragState.pendingIndex;
    if (kind === 'place' && cellIndex >= 0) {
      this.placePendingTrayAtCell(pendingIndex, cellIndex);
    } else if (this.dragCancelMessage) {
      this.setMessage(this.dragCancelMessage);
      this.dragCancelMessage = '';
    }
    this.endDrag(false);
    this.dropHighlightIndex = -1;
    this.blockedDropIndex = -1;
    this.renderAll();
    if (kind !== 'place' && (this.milkTeaTutorialStep === 'drag1' || this.milkTeaTutorialStep === 'drag2')) {
      this.showCurrentMilkTeaDragTutorialStep();
    }
  }

  private endDrag(render = true): void {
    this.detachDragPointerBridge();
    if (!this.dragState) {
      return;
    }
    if (this.dragState.node.parent) {
      this.dragState.node.parent.removeChild(this.dragState.node);
    }
    this.dragState.node.destroy({ children: true });
    this.dragState = null;
    this.dragCancelMessage = '';
    this.dropHighlightIndex = -1;
    this.blockedDropIndex = -1;
    if (render) {
      this.renderAll();
    }
  }

  private getBoardCellIndexAt(stageX: number, stageY: number): number {
    const index = this.getAnyBoardCellIndexAt(stageX, stageY);
    if (index >= 0 && !this.board[index]?.tray && !this.board[index]?.blocker && !this.isCellLocked(index)) {
      return index;
    }
    return -1;
  }

  private getAnyBoardCellIndexAt(stageX: number, stageY: number): number {
    const inv = 1 / Math.max(0.01, this.boardScale);
    const x = (stageX - this.boardRoot.x) * inv;
    const y = (stageY - this.boardRoot.y) * inv;
    for (const cell of this.board) {
      const local = this.getCellLocalCenter(cell);
      if (
        x >= local.x - BOARD_CELL_W / 2
        && x <= local.x + BOARD_CELL_W / 2
        && y >= local.y - BOARD_CELL_H / 2
        && y <= local.y + BOARD_CELL_H / 2
      ) {
        return cell.index;
      }
    }
    return -1;
  }

  /** 第一跳落盘交换整理（并记录连锁前沿，待第一跳落地后自动评估多跳连锁！） */
  private mergeFromPlacedTray(placedCellIndex: number): number {
    const placedCell = this.board[placedCellIndex];
    const placedTray = placedCell?.tray;
    if (!placedTray) {
      return 0;
    }

    const { moves, touchedCells, willEmptyPlaced } = buildPrimarySwapMoves(this.board, placedCellIndex);
    this.cascadeFrontier = touchedCells;
    this.cascadeUsedStepKeys.clear();
    this.cascadeChainCount = moves.length > 0 ? 1 : 0;

    for (const move of moves) {
      const src = this.board[move.sourceCellIndex];
      const dst = this.board[move.targetCellIndex];
      if (!src || !dst) continue;
      this.spawnDrinkFlyAnimation(
        src,
        dst,
        move.drinkId,
        move.sourceSlot,
        move.targetSlot,
        move.staggerIndex,
      );
    }

    if (willEmptyPlaced) {
      this.pendingEmptyTrayCells.add(placedCellIndex);
    }

    return moves.length;
  }

  /** 多跳连锁合成：上一波落杯后，自动检测周边受影响托盘是否能继续严格纯化或凑满 6 杯 */
  private tryTriggerCascadeMergeWave(): boolean {
    if (this.cascadeFrontier.length === 0 || this.cascadeChainCount >= 4 || this.isRoundComplete()) {
      this.cascadeFrontier = [];
      return false;
    }
    const { moves, touchedCells, emptiedCells } = buildCascadeMergeWave(
      this.board,
      this.cascadeFrontier,
      this.cascadeUsedStepKeys,
    );
    if (moves.length === 0) {
      this.cascadeFrontier = [];
      return false;
    }
    this.cascadeChainCount += 1;
    this.cascadeFrontier = touchedCells;

    for (const move of moves) {
      const src = this.board[move.sourceCellIndex];
      const dst = this.board[move.targetCellIndex];
      if (!src || !dst) continue;
      this.spawnDrinkFlyAnimation(
        src,
        dst,
        move.drinkId,
        move.sourceSlot,
        move.targetSlot,
        move.staggerIndex,
      );
    }
    for (const emptyIdx of emptiedCells) {
      this.pendingEmptyTrayCells.add(emptyIdx);
    }

    AudioManager.playMilkTeaTraySwapSound(this.cascadeChainCount);
    Haptics.light();
    const anchorIdx = moves[0]?.targetCellIndex ?? touchedCells[0] ?? 0;
    const anchorPos = this.getBoardCellWorldPos(anchorIdx);
    spawnArtCalloutBanner(
      this.overlayRoot,
      anchorPos.x,
      anchorPos.y - 42,
      this.cascadeChainCount >= 3 ? 'calloutChainRush' : 'calloutSuperNice',
      {
        suffixText: `×${this.cascadeChainCount}!`,
        targetWidth: this.cascadeChainCount >= 3 ? 204 : 184,
        withConfetti: this.cascadeChainCount >= 3,
        auraColor: this.cascadeChainCount >= 3 ? 0xff70b8 : 0xffb830,
        durationSec: 0.92,
      },
    );
    return true;
  }

  private spawnFloatingBannerAtCell(
    cellIndex: number,
    textStr: string,
    fill = 0xffe85c,
    stroke = 0x5e2308,
  ): void {
    const pos = this.getBoardCellWorldPos(cellIndex);
    const clampedX = Math.max(128, Math.min(Game.logicWidth - 128, pos.x));
    const wrap = new PIXI.Container();
    wrap.position.set(clampedX, pos.y - 36);
    const label = new PIXI.Text(textStr, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 31,
      fill,
      fontWeight: '900',
      stroke,
      strokeThickness: 7,
      lineJoin: 'round',
      dropShadow: true,
      dropShadowBlur: 4,
      dropShadowDistance: 3,
      dropShadowAlpha: 0.5,
      dropShadowColor: 0x2b1004,
    });
    label.anchor.set(0.5);
    label.rotation = -0.06;
    label.resolution = 2;
    const aura = createSoftWarmAuraSprite(Math.ceil(label.width * 1.25) + 32, fill, 0.32);
    aura.scale.y *= 0.48;
    wrap.addChild(aura, label);
    this.overlayRoot.addChild(wrap);
    this.pulseEffects.push({
      node: wrap,
      elapsed: 0,
      duration: 0.78,
      baseScale: 0.72,
      maxScale: 1.2,
      alphaStart: 1,
    });
  }

  private buildMergeMoves(placedCell: BoardCell): MergeMove[] {
    const placedTray = placedCell.tray;
    if (!placedTray) {
      return [];
    }

    const moves: MergeMove[] = [];
    let stagger = 0;
    const simulatedPlaced = [...placedTray.drinks];
    const neighbors = this.getNeighbors(placedCell).filter((neighbor) => neighbor.tray);
    const simulatedTargets = new Map<number, DrinkId[]>();
    for (const neighbor of neighbors) {
      if (neighbor.tray) {
        simulatedTargets.set(neighbor.index, [...neighbor.tray.drinks]);
      }
    }

    const pendingNeighborIndexes = new Set(neighbors.map((neighbor) => neighbor.index));
    while (pendingNeighborIndexes.size > 0) {
      const candidate = this.pickBestMergeTargetCandidate(
        simulatedPlaced,
        neighbors.filter((neighbor) => pendingNeighborIndexes.has(neighbor.index)),
        simulatedTargets,
      );
      if (!candidate || simulatedPlaced.length === 0) {
        break;
      }
      pendingNeighborIndexes.delete(candidate.neighbor.index);

      const neighbor = candidate.neighbor;
      const targetDrinks = simulatedTargets.get(neighbor.index);
      if (!targetDrinks) {
        continue;
      }
      const sharedDrinkId = candidate.sharedDrinkId;

      const placedSharedSlots = this.getDrinkSlots(simulatedPlaced, sharedDrinkId);
      const targetOtherSlots = targetDrinks
        .map((drinkId, index) => ({ drinkId, index }))
        .filter((entry) => entry.drinkId !== sharedDrinkId);

      const targetSharedCount = this.countDrinkIds(targetDrinks, sharedDrinkId);
      const maxSharedToTarget = Math.max(0, TRAY_CAPACITY - targetSharedCount);
      const sharedToMove = placedSharedSlots.slice(0, maxSharedToTarget);
      const placedCapacityAfterSharedLeaves = TRAY_CAPACITY - (simulatedPlaced.length - sharedToMove.length);
      const otherToMove = targetOtherSlots.slice(0, Math.max(0, placedCapacityAfterSharedLeaves));

      for (let i = otherToMove.length - 1; i >= 0; i -= 1) {
        const entry = otherToMove[i]!;
        moves.push({
          sourceCell: neighbor,
          targetCell: placedCell,
          drinkId: entry.drinkId,
          sourceSlot: entry.index,
          targetSlot: simulatedPlaced.length - sharedToMove.length + (otherToMove.length - 1 - i),
          staggerIndex: stagger,
        });
        stagger += 1;
      }

      for (let i = sharedToMove.length - 1; i >= 0; i -= 1) {
        const sourceSlot = sharedToMove[i]!;
        moves.push({
          sourceCell: placedCell,
          targetCell: neighbor,
          drinkId: sharedDrinkId,
          sourceSlot,
          targetSlot: targetSharedCount + (sharedToMove.length - 1 - i),
          staggerIndex: stagger,
        });
        stagger += 1;
      }

      for (let i = sharedToMove.length - 1; i >= 0; i -= 1) {
        simulatedPlaced.splice(sharedToMove[i]!, 1);
      }
      for (let i = otherToMove.length - 1; i >= 0; i -= 1) {
        targetDrinks.splice(otherToMove[i]!.index, 1);
      }
      simulatedPlaced.push(...otherToMove.map((entry) => entry.drinkId));
      targetDrinks.push(...sharedToMove.map(() => sharedDrinkId));
      targetDrinks.splice(0, targetDrinks.length, ...this.compactDrinkIds(targetDrinks, sharedDrinkId));
    }

    return moves;
  }

  private pickBestMergeTargetCandidate(
    placedDrinks: DrinkId[],
    neighbors: BoardCell[],
    simulatedTargets: Map<number, DrinkId[]>,
  ): MergeTargetCandidate | null {
    let best: MergeTargetCandidate | null = null;
    for (const neighbor of neighbors) {
      const targetDrinks = simulatedTargets.get(neighbor.index);
      if (!targetDrinks) {
        continue;
      }
      const candidate = this.createMergeTargetCandidate(placedDrinks, neighbor, targetDrinks);
      if (!candidate) {
        continue;
      }
      if (!best || this.compareMergeTargetCandidate(candidate, best) < 0) {
        best = candidate;
      }
    }
    return best;
  }

  private createMergeTargetCandidate(
    placedDrinks: DrinkId[],
    neighbor: BoardCell,
    targetDrinks: DrinkId[],
  ): MergeTargetCandidate | null {
    let bestDrinkId: DrinkId | null = null;
    let bestSharedCount = 0;
    let bestSharedToMoveCount = 0;
    let bestOtherToMoveCount = 0;
    for (const drinkId of new Set(placedDrinks)) {
      const targetSharedCount = this.countDrinkIds(targetDrinks, drinkId);
      if (targetSharedCount <= 0) {
        continue;
      }
      const placedSharedCount = this.countDrinkIds(placedDrinks, drinkId);
      const sharedToMoveCount = Math.min(placedSharedCount, Math.max(0, TRAY_CAPACITY - targetSharedCount));
      if (sharedToMoveCount <= 0) {
        continue;
      }
      const targetOtherCount = targetDrinks.length - targetSharedCount;
      const placedCapacityAfterSharedLeaves = TRAY_CAPACITY - (placedDrinks.length - sharedToMoveCount);
      const otherToMoveCount = Math.min(targetOtherCount, Math.max(0, placedCapacityAfterSharedLeaves));
      if (
        !bestDrinkId
        || targetSharedCount > bestSharedCount
        || (targetSharedCount === bestSharedCount && sharedToMoveCount > bestSharedToMoveCount)
        || (targetSharedCount === bestSharedCount
          && sharedToMoveCount === bestSharedToMoveCount
          && otherToMoveCount > bestOtherToMoveCount)
      ) {
        bestDrinkId = drinkId;
        bestSharedCount = targetSharedCount;
        bestSharedToMoveCount = sharedToMoveCount;
        bestOtherToMoveCount = otherToMoveCount;
      }
    }
    if (!bestDrinkId) {
      return null;
    }
    return {
      neighbor,
      sharedDrinkId: bestDrinkId,
      targetSharedCount: bestSharedCount,
      targetFillCount: targetDrinks.length,
      sharedToMoveCount: bestSharedToMoveCount,
      otherToMoveCount: bestOtherToMoveCount,
    };
  }

  private compareMergeTargetCandidate(a: MergeTargetCandidate, b: MergeTargetCandidate): number {
    const aMissingForFullColor = TRAY_CAPACITY - a.targetSharedCount;
    const bMissingForFullColor = TRAY_CAPACITY - b.targetSharedCount;
    if (aMissingForFullColor !== bMissingForFullColor) {
      return aMissingForFullColor - bMissingForFullColor;
    }
    if (a.targetFillCount !== b.targetFillCount) {
      return b.targetFillCount - a.targetFillCount;
    }
    if (a.sharedToMoveCount !== b.sharedToMoveCount) {
      return b.sharedToMoveCount - a.sharedToMoveCount;
    }
    if (a.otherToMoveCount !== b.otherToMoveCount) {
      return b.otherToMoveCount - a.otherToMoveCount;
    }
    return a.neighbor.index - b.neighbor.index;
  }

  private getDrinkSlots(drinks: DrinkId[], drinkId: DrinkId): number[] {
    const slots: number[] = [];
    drinks.forEach((id, index) => {
      if (id === drinkId) {
        slots.push(index);
      }
    });
    return slots;
  }

  private findLastDrinkSlot(tray: Tray, drinkId: DrinkId): number {
    return this.findLastDrinkSlotInList(tray.drinks, drinkId);
  }

  private findLastDrinkSlotInList(drinks: DrinkId[], drinkId: DrinkId): number {
    for (let i = drinks.length - 1; i >= 0; i -= 1) {
      if (drinks[i] === drinkId) {
        return i;
      }
    }
    return Math.max(0, drinks.length - 1);
  }

  private refillPendingBatch(): void {
    this.pendingTrays = [];
    for (let i = 0; i < BOTTOM_TRAY_COUNT; i += 1) {
      this.pendingTrays.push(this.createNextTray(i));
    }
  }

  private refreshOrderBatch(): void {
    const pool = this.activeDrinks.map((drink) => drink.id);
    this.orders = [];
    const orderCount = this.currentRound.ordersPerBag[this.delivered] ?? this.currentRound.ordersPerBag[0] ?? 3;
    for (let i = 0; i < orderCount; i += 1) {
      this.orders.push(pool[this.nextRandom() % pool.length]!);
    }
    this.orderCompleted = Array.from({ length: orderCount }, () => false);
  }

  private countCompletedOrderSlots(): number {
    return this.orderCompleted.reduce((count, done) => count + (done ? 1 : 0), 0);
  }

  private findOpenOrderIndex(drinkId: DrinkId): number {
    return this.orders.findIndex((id, index) => id === drinkId && !this.orderCompleted[index]);
  }

  private countDrink(tray: Tray, drinkId: DrinkId): number {
    return this.countDrinkIds(tray.drinks, drinkId);
  }

  private countDrinkIds(drinks: DrinkId[], drinkId: DrinkId): number {
    return drinks.reduce((count, id) => count + (id === drinkId ? 1 : 0), 0);
  }

  private removeDrinkAtSlot(tray: Tray | null, drinkId: DrinkId, slot: number): void {
    if (!tray) {
      return;
    }
    if (tray.drinks[slot] === drinkId) {
      tray.drinks.splice(slot, 1);
      return;
    }
    const fallback = this.findLastDrinkSlot(tray, drinkId);
    if (tray.drinks[fallback] === drinkId) {
      tray.drinks.splice(fallback, 1);
    }
  }

  private compactDrinkInTray(tray: Tray, drinkId: DrinkId): void {
    tray.drinks = this.compactDrinkIds(tray.drinks, drinkId);
  }

  private compactDrinkIds(drinks: DrinkId[], drinkId: DrinkId): DrinkId[] {
    const same = drinks.filter((id) => id === drinkId);
    const other = drinks.filter((id) => id !== drinkId);
    return [...same, ...other];
  }

  private getNeighbors(cell: BoardCell): BoardCell[] {
    const result: BoardCell[] = [];
    const offsets = [
      { row: -1, col: 0 },
      { row: 1, col: 0 },
      { row: 0, col: -1 },
      { row: 0, col: 1 },
    ];
    for (const offset of offsets) {
      const row = cell.row + offset.row;
      const col = cell.col + offset.col;
      if (row < 0 || row >= BOARD_ROWS || col < 0 || col >= BOARD_COLS) {
        continue;
      }
      result.push(this.board[row * BOARD_COLS + col]);
    }
    return result;
  }

  private weakenAdjacentCrates(cell: BoardCell): { weakened: number; opened: number } {
    let weakened = 0;
    let opened = 0;
    for (const neighbor of this.getNeighbors(cell)) {
      if (neighbor.blocker?.kind !== 'crate') {
        continue;
      }
      const nPos = this.getBoardCellWorldPos(neighbor.index);
      if (neighbor.blocker.seal === 'full') {
        neighbor.blocker.seal = 'half';
        weakened += 1;
        spawnWoodCrateSmashFx(this.overlayRoot, nPos.x, nPos.y, 118 * this.boardScale);
        continue;
      }
      neighbor.blocker = null;
      spawnWoodCrateSmashFx(this.overlayRoot, nPos.x, nPos.y, 148 * this.boardScale);
      this.spawnCellUnlockEffect(neighbor);
      opened += 1;
    }
    if (weakened > 0 || opened > 0) {
      AudioManager.playCrateSmashSound();
      Haptics.medium();
    }
    return { weakened, opened };
  }

  private formatCrateChangeMessage(change: { weakened: number; opened: number }): string {
    const parts: string[] = [];
    if (change.opened > 0) {
      parts.push(`${change.opened} 个木板已打开`);
    }
    if (change.weakened > 0) {
      parts.push(`${change.weakened} 个木板已变半封`);
    }
    return parts.length > 0 ? `旁边 ${parts.join('，')}。` : '';
  }

  private tryDeliverCompletedTrays(): number {
    let scheduled = 0;
    for (const cell of this.board) {
      if (!cell.tray || this.pendingDeliveries.has(cell.index) || this.isCellLocked(cell.index)) {
        continue;
      }
      const drinkId = this.getCompleteTrayDrink(cell.tray);
      if (!drinkId) {
        continue;
      }
      const orderIndex = this.findOpenOrderIndex(drinkId);
      if (orderIndex < 0) {
        this.spawnOverflowTrayExit(cell, drinkId);
        scheduled += 1;
        continue;
      }
      this.pendingDeliveries.set(cell.index, { drinkId, orderIndex });
      this.spawnDeliveryReadyEffect(cell, orderIndex);
      Haptics.light();
      this.spawnOrderDeliveryCupFlights(cell, drinkId);
      scheduled += 1;
    }
    if (scheduled > 0) {
      this.renderBoard();
    }
    return scheduled;
  }

  private getCompleteTrayDrink(tray: Tray): DrinkId | null {
    if (tray.drinks.length !== TRAY_CAPACITY) {
      return null;
    }
    const drinkId = tray.drinks[0];
    return drinkId && tray.drinks.every((id) => id === drinkId) ? drinkId : null;
  }

  private nextOrderDrinkId(): DrinkId {
    const openOrder = this.orders.find((_, index) => !this.orderCompleted[index]);
    if (openOrder) {
      return openOrder;
    }
    return this.activeDrinks[this.nextRandom() % this.activeDrinks.length].id;
  }

  private checkRoundState(): void {
    if (this.isRoundComplete()) {
      this.setMessage('本局订单全部完成，可以继续下一局。');
      return;
    }
    const hasEmptyCell = this.board.some((cell) => !cell.tray && !cell.blocker);
    if (!hasEmptyCell && !this.hasActiveBoardMotion()) {
      const scheduled = this.tryDeliverCompletedTrays();
      if (scheduled > 0 || this.hasActiveBoardMotion()) {
        return;
      }
      this.showRoundFailOverlay();
    }
  }

  private settleRoundIfNeeded(): void {
    if (this.roundSettled) {
      return;
    }
    this.roundSettled = true;
    const fiveOrderBagCount = this.currentRound.ordersPerBag.filter((count) => count >= 5).length;
    const result = settleMilkTeaShopRound({
      shopLevel: this.currentRound.shopLevel,
      orderBagCount: this.currentRound.orderBagCount,
      fiveOrderBagCount,
      drinkTypeCount: this.currentRound.drinkTypeCount,
    });
    this.coinBar.refresh();
    this.coinBar.bump();
    this.renderShopStatus();
    analytics.track('milk_tea_shop_end', {
      result: 'clear',
      shop_level: this.currentRound.shopLevel,
      order_bag_count: this.currentRound.orderBagCount,
      drink_type_count: this.currentRound.drinkTypeCount,
      coins: result.coins,
      level_ups: result.levelUps,
      total_clears: result.state.totalClears,
      next_shop_level: result.state.shopLevel,
    });
    this.showRoundClearOverlay(result);
  }

  private playOrderBagBatchCompleteFeedback(isFinalBag: boolean): void {
    if (isFinalBag) {
      Haptics.medium();
    } else {
      Haptics.light();
    }
    AudioManager.playOrderCompleteSound();
  }

  private spawnOrderBagExitEffect(onComplete?: () => void): void {
    const { x: fromX, y: fromY } = this.getOrderBagWorldPos();
    this.orderBagExiting = true;
    this.renderOrders();
    this.spawnOrderBagCompleteBurst(fromX, fromY);
    const bag = this.createOrderBagVisual(ORDER_BAG_W, ORDER_BAG_H);
    bag.position.set(fromX, fromY);
    this.overlayRoot.addChild(bag);
    // 先原地封袋喜悦轻晃 0.24s，再优雅滑出左屏外（避免瞬间飞走缺少打包成就感）
    playHappyWobble(bag, 0.13, 0.14, 0.24);
    let waited = 0;
    const waitTick = (): void => {
      if (bag.destroyed || !bag.parent) {
        Game.ticker.remove(waitTick);
        this.orderBagExiting = false;
        onComplete?.();
        return;
      }
      waited += Math.min(0.05, Game.ticker.deltaMS / 1000);
      if (waited < 0.24) return;
      Game.ticker.remove(waitTick);
      let nextTrailAt = 0.12;
      this.deliveryAnimations.push({
        node: bag,
        fromX,
        fromY,
        toX: ORDER_BAG_EXIT_X,
        toY: fromY,
        elapsed: 0,
        duration: 0.42,
        slideOnly: true,
        onUpdate: (t, x, y) => {
          if (t >= nextTrailAt) {
            this.spawnOrderBagTrailSpark(x + 18, y - 10 + Math.sin(t * Math.PI * 5) * 18);
            nextTrailAt += 0.13;
          }
        },
        onComplete: () => {
          this.orderBagExiting = false;
          onComplete?.();
        },
      });
    };
    Game.ticker.add(waitTick);
  }

  private clearRoundStartBannerTicker(): void {
    if (this.roundStartBannerTicker) {
      Game.ticker.remove(this.roundStartBannerTicker);
      this.roundStartBannerTicker = null;
    }
  }

  private dismissRoundStartBanner(): void {
    this.clearRoundStartBannerTicker();
    if (this.roundStartBannerNode) {
      if (this.roundStartBannerNode.parent) {
        this.roundStartBannerNode.parent.removeChild(this.roundStartBannerNode);
      }
      this.roundStartBannerNode.destroy({ children: true });
      this.roundStartBannerNode = null;
    }
    this.roundStartBannerOpen = false;
  }

  /** 轻快非阻塞开局主题横幅（0.75s 飘过，绝不锁死玩家首步操作！） */
  private showRoundStartBanner(onComplete: () => void): void {
    this.dismissRoundStartBanner();
    this.roundStartBannerOpen = false;
    onComplete();

    const W = Game.logicWidth;
    const levelDef = getMilkTeaShopLevelDef(this.currentRound.shopLevel);
    const isFiesta = levelDef.role === 'fiesta';
    const isPeak = levelDef.role === 'peak';
    const bannerY = Math.round(this.boardRoot.y - 110);

    const root = new PIXI.Container();
    root.eventMode = 'none';
    const caption = isFiesta
      ? `✦ ${levelDef.themeTitle} · 双倍小费 ✦`
      : isPeak
        ? `✦ Lv.${levelDef.level} · ${levelDef.themeTitle} ✦`
        : `Lv.${levelDef.level} · ${levelDef.themeTitle}`;
    const title = new PIXI.Text(caption, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 32,
      fill: isFiesta ? 0xffe978 : 0xfff8dc,
      fontWeight: '900',
      stroke: isPeak ? 0x6b180c : 0x4a200a,
      strokeThickness: 7.5,
      lineJoin: 'round',
      dropShadow: true,
      dropShadowColor: 0x210c04,
      dropShadowAlpha: 0.56,
      dropShadowBlur: 6,
      dropShadowDistance: 3,
    });
    title.anchor.set(0.5);
    title.resolution = 2;
    if (title.width > W - 64) title.scale.set((W - 64) / title.width);
    // 零程序椭圆框：柔和暖暗光晕托起无框手绘立体标题
    const aura = createSoftWarmAuraSprite(
      Math.min(W - 24, Math.ceil(title.width * 1.2) + 48),
      isFiesta ? 0x803208 : 0x220d05,
      0.56,
    );
    aura.scale.y *= 0.36;
    root.addChild(aura, title);

    root.position.set(W / 2, bannerY);
    root.alpha = 0;
    root.scale.set(0.84);
    this.overlayRoot.addChild(root);
    this.roundStartBannerNode = root;

    let elapsed = 0;
    const totalDur = 0.85;
    this.roundStartBannerTicker = (): void => {
      const banner = this.roundStartBannerNode;
      if (!banner || banner.destroyed) {
        this.clearRoundStartBannerTicker();
        return;
      }
      elapsed += Game.ticker.deltaMS / 1000;
      if (elapsed < 0.18) {
        const p = elapsed / 0.18;
        const e = 1 - (1 - p) ** 3;
        banner.alpha = e;
        banner.scale.set(0.84 + 0.18 * e);
      } else if (elapsed < 0.6) {
        banner.alpha = 1;
        banner.scale.set(1.0);
      } else {
        const p = Math.min(1, (elapsed - 0.6) / (totalDur - 0.6));
        banner.alpha = 1 - p;
        banner.y = bannerY - p * 26;
      }
      if (elapsed >= totalDur) {
        this.dismissRoundStartBanner();
      }
    };
    Game.ticker.add(this.roundStartBannerTicker);
  }

  private spawnOrderBagEnterEffect(onComplete?: () => void): void {
    const { x: toX, y: toY } = this.getOrderBagWorldPos();
    this.orderBagEntering = true;
    this.renderOrders();
    const bleedX = Math.ceil(Math.max(0, Game.stageOffsetX) / Math.max(0.01, Game.scale)) + 24;
    const fromX = Game.logicWidth + bleedX + 100;
    const bag = this.createOrderBagVisual(ORDER_BAG_W, ORDER_BAG_H);
    bag.position.set(fromX, toY);
    this.overlayRoot.addChild(bag);
    this.deliveryAnimations.push({
      node: bag,
      fromX,
      fromY: toY,
      toX,
      toY,
      elapsed: 0,
      duration: 0.3,
      slideOnly: true,
      onComplete: () => {
        this.orderBagEntering = false;
        this.renderOrders();
        // 新外带袋就位后，新一批顾客订单杯依次俏皮弹现，明确提示新单！
        this.orderCupNodes.forEach((cupNode, idx) => {
          let delay = idx * 0.065;
          const popTick = (): void => {
            if (cupNode.destroyed) {
              Game.ticker.remove(popTick);
              return;
            }
            delay -= Math.min(0.05, Game.ticker.deltaMS / 1000);
            if (delay > 0) return;
            Game.ticker.remove(popTick);
            playElasticSquashPop(cupNode, 1.18, 0.86, 0.24);
          };
          Game.ticker.add(popTick);
        });
        onComplete?.();
      },
    });
  }

  /** 旗舰绘本风营业过关 / 店铺升级新品庆典弹窗（旋转金光圣芒 + 五彩礼花 + 欢呼店长 + 3金星 + 双倍赏金主焦） */
  private showRoundClearOverlay(result: MilkTeaShopRoundRewardResult): void {
    const isLevelUp = result.levelUps > 0;
    if (isLevelUp) {
      AudioManager.playGrandVictorySound();
    } else {
      AudioManager.playLevelWinSound();
    }
    const clearDoubleStatus = getDailyClearDoubleStatus();
    const hasTripleOffer = result.coins > 0 && clearDoubleStatus.remaining > 0;
    const { root, contentLayer, panelW, panelH, isCompact, addSpotlightStage } = createCelebrationResultShell({
      titleText: isLevelUp ? '店铺升级' : '营业过关',
      ribbonText: isLevelUp
        ? `✦ Lv.${result.previousLevel} → Lv.${result.state.shopLevel} 晋级 ✦`
        : `✦ 果茶店 Lv.${result.state.shopLevel} ✦`,
      tallBoard: isLevelUp || hasTripleOffer,
      showStars: true,
      celebrateBurst: true,
      showMascot: true,
    });

    const innerW = Math.round(panelW * 0.78);
    let coinTextRef: PIXI.Text | null = null;

    if (isLevelUp) {
      const previousDef = getMilkTeaShopLevelDef(result.previousLevel);
      const currentDef = getMilkTeaShopLevelDef(result.state.shopLevel);
      const unlocked = this.drinkDefs.slice(previousDef.unlockedDrinkCount, currentDef.unlockedDrinkCount);
      const heroDrink = unlocked[0] ?? this.activeDrinks[0];
      if (heroDrink) {
        const cup = this.createDrinkVisual(heroDrink.id, isCompact ? 88 : 98, isCompact ? 84 : 94);
        addSpotlightStage(cup, isCompact ? 56 : 64, Math.round(-panelH * 0.125), {
          showNewBadge: true,
          tintHex: 0xffdf72,
        });

        const tag = new PIXI.Text(`解锁招牌新品 · ${heroDrink.name}`, {
          fontFamily: STORYBOOK_FONT_FAMILY,
          fontSize: isCompact ? 20 : 22,
          fill: 0x5c2c10,
          fontWeight: '900',
        });
        tag.anchor.set(0.5);
        tag.resolution = 2;
        if (tag.width > innerW - 14) tag.scale.set((innerW - 14) / tag.width);
        tag.position.set(0, Math.round(panelH * 0.028));
        contentLayer.addChild(tag);
      }

      // 升级金币奖励行
      const coinRow = new PIXI.Container();
      coinRow.position.set(0, Math.round(panelH * 0.09));
      const cIcon = createCoinIcon(15);
      const cText = new PIXI.Text(
        result.synergyBonusCoins > 0
          ? `+${result.coins} 金币（含口碑 +${result.synergyBonusCoins}）`
          : `营业金币 +${result.coins}`,
        {
          fontFamily: STORYBOOK_FONT_FAMILY,
          fontSize: isCompact ? 18 : 20,
          fill: 0xd05b10,
          fontWeight: '900',
        },
      );
      cText.anchor.set(0, 0.5);
      cText.resolution = 2;
      const cw = 38 + cText.width;
      cIcon.position.set(-cw / 2 + 15, 0);
      cText.position.set(-cw / 2 + 38, 0);
      coinRow.addChild(cIcon, cText);
      contentLayer.addChild(coinRow);
      coinTextRef = cText;
    } else {
      const heroY = Math.round(-panelH * 0.145);
      const aura = createSoftWarmAuraSprite(190, 0xffd75e, 0.55);
      aura.position.set(0, heroY);
      contentLayer.addChild(aura);

      const coinRow = new PIXI.Container();
      coinRow.position.set(0, heroY);
      const coinRadius = isCompact ? 26 : 30;
      const coinIcon = createCoinIcon(coinRadius);
      const coinVal = new PIXI.Text(`+${result.coins}`, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: isCompact ? 46 : 52,
        fill: 0xe86114,
        fontWeight: '900',
        stroke: 0xfff8e4,
        strokeThickness: 7,
        lineJoin: 'round',
      });
      coinVal.anchor.set(0, 0.5);
      coinVal.resolution = 2;
      const iconGap = coinRadius * 2 + 10;
      const span = iconGap + coinVal.width;
      coinIcon.position.set(-span / 2 + coinRadius, 0);
      coinVal.position.set(-span / 2 + iconGap, 0);
      coinRow.addChild(coinIcon, coinVal);
      contentLayer.addChild(coinRow);
      coinTextRef = coinVal;

      if (result.synergyBonusCoins > 0) {
        const syn = new PIXI.Text(`含全游果坊口碑分红 +${result.synergyBonusCoins} 币`, {
          fontFamily: STORYBOOK_FONT_FAMILY,
          fontSize: 16,
          fill: 0x9b5a22,
          fontWeight: '800',
        });
        syn.anchor.set(0.5);
        syn.resolution = 2;
        syn.position.set(0, heroY + 46);
        contentLayer.addChild(syn);
      }

      // 清晰升店进度条
      const nextLevelDef = getMilkTeaShopLevelDef(result.state.shopLevel);
      const isMax = nextLevelDef.clearsToNext <= 0;
      const remaining = Math.max(0, nextLevelDef.clearsToNext - result.state.clearsInLevel);
      const hintStr = isMax
        ? '已达最高皇冠店级！'
        : `再通 ${remaining} 局升至 Lv.${result.state.shopLevel + 1}`;
      const barY = Math.round(panelH * 0.012);
      const hint = new PIXI.Text(hintStr, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: isCompact ? 18 : 20,
        fill: 0x6e3d1a,
        fontWeight: '900',
      });
      hint.anchor.set(0.5);
      hint.resolution = 2;
      hint.position.set(0, barY - 16);
      contentLayer.addChild(hint);

      const barW = Math.min(innerW - 44, 336);
      const barH = 14;
      const ratio = isMax ? 1 : Math.min(1, result.state.clearsInLevel / Math.max(1, nextLevelDef.clearsToNext));
      const bar = new PIXI.Graphics();
      bar.beginFill(0xe5cfa7, 1);
      bar.lineStyle(2, 0x9c6533, 0.8);
      bar.drawRoundedRect(-barW / 2, barY + 4, barW, barH, barH / 2);
      bar.endFill();
      if (ratio > 0.02) {
        bar.lineStyle(0);
        bar.beginFill(0xf59d22, 1);
        bar.drawRoundedRect(-barW / 2 + 2, barY + 6, Math.max(barH - 4, (barW - 4) * ratio), barH - 4, (barH - 4) / 2);
        bar.endFill();
      }
      contentLayer.addChild(bar);
    }

    // 主焦金色按钮：看广告双倍领赏（纯金币 2×，全游共享每日 4 次上限）
    if (hasTripleOffer) {
      const extraCoins = result.coins;
      const doubleTotal = result.coins * 2;
      trackAdEntryShow(
        {
          scene: 'milk_tea_clear_double',
          extra: { shop_level: result.state.shopLevel, base_coins: result.coins, cap_remaining: clearDoubleStatus.remaining },
        },
        MILK_TEA_SHOP_REWARDED_AD_UNIT_ID,
      );
      let tripleClaimed = false;
      const tripleY = Math.round(panelH * 0.195);
      const tripleBtn = createStorybookCtaPill(
        `双倍领赏 +${doubleTotal}金币`,
        Math.min(innerW - 6, 396),
        isCompact ? 62 : 68,
        'orange',
        () => {
          if (tripleClaimed || this.rewardedAdBusy) return;
          if (getDailyClearDoubleStatus().remaining <= 0) {
            this.showToolToast('今日双倍领赏次数已用完');
            return;
          }
          AudioManager.playButtonSound();
          this.rewardedAdBusy = true;
          void (async () => {
            try {
              const adRes = await showRewardedAd(
                {
                  scene: 'milk_tea_clear_double',
                  extra: { shop_level: result.state.shopLevel, extra_coins: extraCoins },
                },
                MILK_TEA_SHOP_REWARDED_AD_UNIT_ID,
              );
              if (adRes === 'completed' || adRes === 'unavailable') {
                if (adRes === 'unavailable') {
                  recordDailyAdMilestoneView();
                }
                const quota = consumeDailyClearDoubleUse();
                if (!quota.ok) {
                  this.showToolToast('今日双倍领赏次数已用完');
                  return;
                }
                tripleClaimed = true;
                addCoins(extraCoins);
                if (coinTextRef && !coinTextRef.destroyed) {
                  coinTextRef.text = isLevelUp ? `营业金币 +${doubleTotal}（已双倍）` : `+${doubleTotal}`;
                }
                if (!tripleBtn.destroyed) {
                  tripleBtn.visible = false;
                }
                const doneTxt = new PIXI.Text(`✦ 已领双倍赏金（+${doubleTotal}金币）✦`, {
                  fontFamily: STORYBOOK_FONT_FAMILY,
                  fontSize: 17,
                  fill: 0x3b8c2a,
                  fontWeight: '900',
                });
                doneTxt.anchor.set(0.5);
                doneTxt.resolution = 2;
                if (doneTxt.width > innerW - 12) doneTxt.scale.set((innerW - 12) / doneTxt.width);
                doneTxt.position.set(0, tripleY);
                if (!contentLayer.destroyed) contentLayer.addChild(doneTxt);
                const target = this.overlayRoot.toLocal(this.coinBar.getCoinIconGlobalPos());
                spawnFlyingCoinsToTarget(
                  this.overlayRoot,
                  Game.logicWidth * 0.5,
                  Game.logicHeight * 0.55,
                  target.x,
                  target.y,
                  Math.min(7, Math.max(4, Math.ceil(extraCoins / 6))),
                  (idx) => {
                    if (idx === 0) {
                      AudioManager.playCoinSparkleSound();
                      this.coinBar.showGainPopup(extraCoins);
                    }
                    this.coinBar.refresh();
                    this.coinBar.bump();
                  },
                );
              } else if (adRes === 'skipped') {
                this.showToolToast('看完视频即可领双倍赏金');
              } else {
                this.showToolToast('广告暂不可用，请稍后再试');
              }
            } finally {
              this.rewardedAdBusy = false;
            }
          })();
        },
        { fontSize: isCompact ? 20 : 22, leftIcon: createStorybookVideoIcon(0.84) },
      );
      tripleBtn.position.set(0, tripleY);
      contentLayer.addChild(tripleBtn);
    }

    // 底部清晰双钮：分享领金币（左） + 继续营业（右）
    const secY = Math.round(panelH * 0.34);
    const secGap = 12;
    const spanW = Math.min(innerW - 6, 396);
    const shareW = Math.round((spanW - secGap) * 0.48);
    const nextW = spanW - secGap - shareW;
    const secH = isCompact ? 54 : 60;

    let canClaim = canClaimMilkTeaShopDailyShareReward();
    let busy = false;
    const shareLabel = canClaim
      ? `分享 +${MILK_TEA_SHOP_DAILY_SHARE_REWARD_COINS}币`
      : '炫耀给好友';
    const shareBtn = createStorybookCtaPill(
      shareLabel,
      shareW,
      secH,
      'cream',
      () => {
        if (busy) return;
        busy = true;
        AudioManager.playButtonSound();
        void (async () => {
          const shareResult = await shareGameForReward({
            title: pickMilkTeaShopClearShareTitle(result.levelUps),
            imageUrl: MILK_TEA_SHOP_CLEAR_SHARE_CARD_PATH,
            query: 'from=share&entry=milk_tea_shop_clear',
          });
          if (shareResult === 'unavailable') {
            this.showToolToast('请在微信小游戏中分享');
          } else if (shareResult === 'failed') {
            this.showToolToast('分享未完成，请稍后再试');
          } else if (canClaim) {
            const coins = claimMilkTeaShopDailyShareReward();
            if (coins) {
              canClaim = false;
              const target = this.overlayRoot.toLocal(this.coinBar.getCoinIconGlobalPos());
              spawnFlyingCoinsToTarget(
                this.overlayRoot,
                Game.logicWidth * 0.5,
                Game.logicHeight * 0.62,
                target.x,
                target.y,
                Math.min(5, Math.max(3, Math.ceil(coins / 5))),
                (idx) => {
                  if (idx === 0) {
                    AudioManager.playCoinSparkleSound();
                    this.coinBar.showGainPopup(coins);
                  }
                  this.coinBar.refresh();
                  this.coinBar.bump();
                },
              );
              analytics.track('milk_tea_shop_clear_share', {
                shop_level: this.currentRound.shopLevel,
                coins,
                claimed: true,
              });
            }
          }
          busy = false;
        })();
      },
      { fontSize: 19 },
    );
    shareBtn.position.set(Math.round(-spanW / 2 + shareW / 2), secY);
    contentLayer.addChild(shareBtn);

    const nextBtn = createStorybookCtaPill(
      isLevelUp ? '去尝新杯 ▸' : '继续营业 ▸',
      nextW,
      secH,
      'green',
      () => {
        AudioManager.playButtonSound();
        this.dismissOverlay(root);
        this.startRound();
      },
      { fontSize: isCompact ? 22 : 24 },
    );
    nextBtn.position.set(Math.round(spanW / 2 - nextW / 2), secY);
    contentLayer.addChild(nextBtn);

    this.overlayRoot.addChild(root);
  }

  /** 全游统一阴雨冷灰失败复活页（萌宠冷汗 + 惜败进度条 + 暖金救场卡 + 呼吸扫光翡翠绿复活主钮） */
  private showRoundFailOverlay(): void {
    if (this.failOverlayOpen || this.roundSettled || this.isRoundComplete()) {
      return;
    }
    this.failOverlayOpen = true;
    AudioManager.playLevelFailSound();
    trackAdEntryShow(
      {
        scene: 'milk_tea_fail_revive',
        extra: { shop_level: this.currentRound.shopLevel, delivered: this.delivered },
      },
      MILK_TEA_SHOP_REWARDED_AD_UNIT_ID,
    );
    analytics.track('milk_tea_shop_end', {
      result: 'fail',
      shop_level: this.currentRound.shopLevel,
      delivered: this.delivered,
      order_bag_count: this.currentRound.orderBagCount,
      drink_type_count: this.currentRound.drinkTypeCount,
    });
    this.endDrag(false);

    const totalBags = Math.max(1, this.currentRound.orderBagCount);
    const remaining = Math.max(0, totalBags - this.delivered);
    const ratio = Math.min(1, this.delivered / totalBags);
    const isUrgentClose = remaining > 0 && (remaining <= 2 || ratio >= 0.45);
    const progressText = isUrgentClose
      ? `太可惜啦！只差 ${remaining} 袋订单就过关`
      : `吧台已满 · 已完成 ${this.delivered}/${totalBags} 袋订单`;

    let failRoot!: PIXI.Container;
    failRoot = createSomberFailReviveShell({
      titleText: '吧台满啦',
      progressText,
      progressRatio: ratio,
      isUrgentClose,
      rescueCard: {
        headerText: '✦ 复活立刻获双倍救场增益 ✦',
        perks: [
          { iconKind: 'tray', title: '清空吧台', sub: '瞬间腾空全格子' },
          { iconKind: 'clear', title: '保留进度', sub: `已交 ${this.delivered} 袋不归零` },
        ],
      },
      reviveBtn: {
        label: '免费复活 · 清台翻盘',
        badgeText: '超值救场',
        onTap: () => {
          AudioManager.playButtonSound();
          void this.runReviveRewardedAction(failRoot);
        },
      },
      secondaryButtons: [
        {
          label: '重开本局',
          onTap: () => {
            AudioManager.playButtonSound();
            this.dismissOverlay(failRoot);
            this.failOverlayOpen = false;
            this.startRound();
          },
        },
        {
          label: '返回首页',
          onTap: () => {
            AudioManager.playButtonSound();
            this.dismissOverlay(failRoot);
            this.failOverlayOpen = false;
            SceneManager.switchTo('home');
            void tryShowGentleInterstitial({ scene: 'milk_tea_back_home' });
          },
        },
      ],
    });

    this.overlayRoot.addChild(failRoot);
  }

  private async runReviveRewardedAction(panelRoot: PIXI.Container): Promise<void> {
    if (this.rewardedAdBusy) {
      this.showToolToast('广告加载中');
      return;
    }
    this.rewardedAdBusy = true;
    try {
      const result = await showRewardedAd({
        scene: 'milk_tea_fail_revive',
        extra: {
          shop_level: this.currentRound.shopLevel,
          delivered: this.delivered,
        },
      }, MILK_TEA_SHOP_REWARDED_AD_UNIT_ID);
      if (result === 'completed' || result === 'unavailable') {
        if (result === 'unavailable') {
          recordDailyAdMilestoneView();
        }
        this.dismissOverlay(panelRoot);
        this.reviveByClearingBoard();
        analytics.track('milk_tea_shop_fail_revive', {
          shop_level: this.currentRound.shopLevel,
          delivered: this.delivered,
          ad_result: result,
        });
        return;
      }
      if (result === 'skipped') {
        this.showToolToast('看完广告后才能复活');
        return;
      }
      this.showToolToast('广告暂不可用，请稍后再试');
    } finally {
      this.rewardedAdBusy = false;
    }
  }

  private reviveByClearingBoard(): void {
    this.failOverlayOpen = false;
    AudioManager.playReviveComebackSound();
    for (const cell of this.board) {
      if (!cell.blocker) {
        cell.tray = null;
      }
    }
    this.pendingEmptyTrayCells.clear();
    this.pendingDeliveries.clear();
    this.submittingDeliveryCells.clear();
    this.vanishingEmptyTrayCells.clear();
    this.cascadeFrontier = [];
    this.cascadeUsedStepKeys.clear();
    this.cascadeChainCount = 0;
    this.activeToolMode = null;
    this.dropHighlightIndex = -1;
    this.blockedDropIndex = -1;
    this.refillPendingBatch();
    this.setMessage('已清空棋盘托盘，继续完成本局订单。');
    this.renderAll();
  }

  private mountResultPanelSprite(root: PIXI.Container, textureKey: string, targetW: number): { width: number; height: number } {
    const tex = TextureCache.get(textureKey);
    if (!tex) {
      const fallbackH = targetW * 1.18;
      const bg = new PIXI.Graphics();
      bg.beginFill(0xfff5df, 0.98);
      bg.lineStyle(5, 0xd88a38, 1);
      bg.drawRoundedRect(-targetW / 2, -fallbackH / 2, targetW, fallbackH, 30);
      bg.endFill();
      root.addChild(bg);
      return { width: targetW, height: fallbackH };
    }
    const sprite = new PIXI.Sprite(tex);
    sprite.anchor.set(0.5);
    const scale = targetW / tex.width;
    sprite.scale.set(scale);
    root.addChild(sprite);
    return { width: targetW, height: tex.height * scale };
  }

  private createResultText(label: string, fontSize: number, fill: number, strokeThickness = 4): PIXI.Text {
    const text = new PIXI.Text(label, {
      fontFamily: 'PingFang SC, Microsoft YaHei, Arial, sans-serif',
      fontSize,
      fill,
      fontWeight: '900',
      stroke: 0xffffff,
      strokeThickness,
      lineJoin: 'round',
    });
    text.anchor.set(0.5);
    text.resolution = 2;
    return text;
  }

  private createEmphasizedResultLine(parts: Array<{ text: string; fontSize: number; fill: number }>): PIXI.Container {
    const root = new PIXI.Container();
    let cursorX = 0;
    const nodes = parts.map((part) => {
      const text = this.createResultText(part.text, part.fontSize, part.fill, 4);
      text.anchor.set(0, 0.5);
      text.position.set(cursorX, 0);
      cursorX += text.width;
      root.addChild(text);
      return text;
    });
    const totalW = nodes.reduce((width, node) => width + node.width, 0);
    root.pivot.set(totalW / 2, 0);
    return root;
  }

  private dismissOverlay(root: PIXI.Container): void {
    if (root.parent) {
      root.parent.removeChild(root);
    }
    root.destroy({ children: true });
  }

  private getTrayRenderDims(
    width: number,
    height: number,
  ): { sw: number; sh: number; scaleX: number; scaleY: number } {
    const trayTex = TextureCache.get(MILK_TEA_DEMO_TEXTURE_KEYS.emptyTray);
    if (trayTex && trayTex.width > 2 && trayTex.height > 2) {
      const baseScale = Math.min(width / trayTex.width, height / trayTex.height);
      const scaleX = baseScale;
      const scaleY = Math.min(height / trayTex.height, baseScale * TRAY_VERTICAL_STRETCH);
      return {
        sw: trayTex.width * scaleX,
        sh: trayTex.height * scaleY,
        scaleX,
        scaleY,
      };
    }
    return { sw: width, sh: height, scaleX: 1, scaleY: 1 };
  }

  private getTrayCupMetrics(width: number, height: number): { cupHeight: number; cupMaxW: number } {
    const { sw, sh } = this.getTrayRenderDims(width, height);
    return {
      cupHeight: sh * TRAY_CUP_HEIGHT_RATIO,
      cupMaxW: sw * TRAY_CUP_WIDTH_RATIO,
    };
  }

  private getBoardCupHeight(): number {
    return this.getTrayCupMetrics(BOARD_TRAY_W, BOARD_TRAY_H).cupHeight;
  }

  /** 合并 / 交付飞行期间：源盘保留飞出中的杯子，目标盘暂不显示未落地的杯子 */
  private getDisplayDrinkSlots(cell: BoardCell): Array<DrinkId | null> {
    const slots: Array<DrinkId | null> = Array.from({ length: TRAY_CAPACITY }, () => null);
    if (!cell.tray) {
      return slots;
    }
    if (this.pendingDeliveries.has(cell.index)) {
      cell.tray.drinks.slice(0, TRAY_CAPACITY).forEach((drinkId, index) => {
        slots[index] = drinkId;
      });
      for (const anim of this.flyAnimations) {
        if (
          anim.flyKind === 'delivery'
          && anim.sourceCellIndex === cell.index
          && anim.sourceSlot != null
          && anim.started
        ) {
          slots[anim.sourceSlot] = null;
        }
      }
      return slots;
    }
    cell.tray.drinks.slice(0, TRAY_CAPACITY).forEach((drinkId, index) => {
      slots[index] = drinkId;
    });
    return slots;
  }

  /** 容器本地坐标（与拖拽、托盘 snap、静态摆杯共用同一套精确孔位，零起飞/落杯跳变） */
  private getDrinkWorldPos(cell: BoardCell, slotIndex: number): { x: number; y: number } {
    const local = this.getCellLocalCenter(cell);
    const holes = this.trayHolePositions(BOARD_TRAY_W, BOARD_TRAY_H);
    const hole = holes[Math.min(slotIndex, holes.length - 1)] ?? { x: 0, y: 0 };
    return {
      x: this.boardRoot.x + (local.x + hole.x) * this.boardScale,
      y: this.boardRoot.y + (local.y + hole.y) * this.boardScale,
    };
  }

  private spawnDrinkFlyAnimation(
    sourceCell: BoardCell,
    targetCell: BoardCell,
    drinkId: DrinkId,
    sourceSlot: number,
    targetSlot: number,
    staggerIndex = 0,
  ): void {
    const from = this.getDrinkWorldPos(sourceCell, sourceSlot);
    const to = this.getDrinkWorldPos(targetCell, targetSlot);
    const metrics = this.getTrayCupMetrics(BOARD_TRAY_W, BOARD_TRAY_H);
    const cupHeight = metrics.cupHeight * this.boardScale;
    const cupMaxW = metrics.cupMaxW * this.boardScale;
    const cup = this.createDrinkVisual(drinkId, cupHeight, cupMaxW, TRAY_CUP_ANCHOR_Y, true);
    cup.position.set(from.x, from.y);
    cup.visible = false;
    this.overlayRoot.addChild(cup);
    this.flyAnimations.push({
      node: cup,
      fromX: from.x,
      fromY: from.y,
      toX: to.x,
      toY: to.y,
      baseScaleX: cup.scale.x,
      baseScaleY: cup.scale.y,
      elapsed: 0,
      duration: MERGE_FLY_DURATION,
      delay: staggerIndex * MERGE_FLY_STAGGER,
      sourceCellIndex: sourceCell.index,
      targetCellIndex: targetCell.index,
      drinkId,
      sourceSlot,
      flyKind: 'merge',
      onStart: () => {
        this.removeDrinkAtSlot(sourceCell.tray, drinkId, sourceSlot);
        this.spawnMergeLaunchSpark(from.x, from.y);
        this.renderBoard();
      },
      onLand: () => {
        if (targetCell.tray) {
          targetCell.tray.drinks.push(drinkId);
          this.compactDrinkInTray(targetCell.tray, drinkId);
        }
        this.spawnLandingSpark(to.x, to.y);
        AudioManager.playPlateClinkSound();
        this.renderBoard();
        const dstNode = this.boardCellNodes.get(targetCell.index);
        if (dstNode && !dstNode.destroyed) {
          playSettleSinkBounce(dstNode, 2.8, 1.05, 0.96, 0.17);
        }
      },
    });
  }

  private getOrderCupWorldPos(orderIndex: number): { x: number; y: number } {
    const orderCount = Math.max(1, this.orders.length);
    const step = getOrderCupStep(orderCount);
    const orderLocalX = -((orderCount - 1) * step) / 2 + orderIndex * step;
    return {
      x: this.orderRoot.x + orderLocalX,
      y: this.orderRoot.y + 4,
    };
  }

  private spawnOrderDeliveryCupFlights(cell: BoardCell, drinkId: DrinkId): void {
    for (let slot = 0; slot < TRAY_CAPACITY; slot += 1) {
      this.spawnOrderDeliveryCupHop(cell, drinkId, slot, slot);
    }
  }

  /** 非当前订单袋的 6 杯满盘转化为「招牌外带」金币小费福利，不再白做！ */
  private spawnOverflowTrayExit(cell: BoardCell, drinkId: DrinkId): void {
    const pos = this.getBoardCellWorldPos(cell.index);
    const fromX = pos.x;
    const fromY = pos.y;
    const ghost = this.createTrayVisual(
      { id: -1, drinks: Array.from({ length: TRAY_CAPACITY }, () => drinkId) },
      BOARD_TRAY_W,
      BOARD_TRAY_H,
      false,
    );
    ghost.scale.set(this.boardScale);
    ghost.position.set(fromX, fromY);
    this.overlayRoot.addChild(ghost);
    cell.tray = null;
    const crateChangeMessage = this.formatCrateChangeMessage(this.weakenAdjacentCrates(cell));
    const rawOverflow = getMilkTeaShopLevelDef(this.currentRound.shopLevel).overflowBonusCoins;
    const bonusCoins = Math.min(rawOverflow, Math.max(0, 12 - this.overflowCoinsEarnedThisRound));
    if (bonusCoins > 0) {
      this.overflowCoinsEarnedThisRound += bonusCoins;
      addCoins(bonusCoins);
      const coinTarget = this.overlayRoot.toLocal(this.coinBar.getCoinIconGlobalPos());
      spawnFlyingCoinsToTarget(
        this.overlayRoot,
        fromX,
        fromY,
        coinTarget.x,
        coinTarget.y,
        Math.min(4, Math.max(2, Math.ceil(bonusCoins / 2))),
        (idx) => {
          if (idx === 0) {
            AudioManager.playCoinSparkleSound();
            this.coinBar.showGainPopup(bonusCoins);
          }
          this.coinBar.refresh();
          this.coinBar.bump();
        },
      );
    }
    AudioManager.playOrderCompleteSound();
    this.deliveryAnimations.push({
      node: ghost,
      fromX,
      fromY,
      toX: -140,
      toY: fromY,
      elapsed: 0,
      duration: 0.38,
      onComplete: () => {
        this.renderTools();
        this.renderPendingTrays();
      },
    });
    if (crateChangeMessage) {
      this.setMessage(crateChangeMessage);
    }
    this.renderBoard();
  }

  /** 交付前：杯子在盘上依次起跳，全部落地后再整盘带杯飞向订单 */
  private spawnOrderDeliveryCupHop(
    sourceCell: BoardCell,
    drinkId: DrinkId,
    sourceSlot: number,
    staggerIndex: number,
  ): void {
    const from = this.getDrinkWorldPos(sourceCell, sourceSlot);
    const metrics = this.getTrayCupMetrics(BOARD_TRAY_W, BOARD_TRAY_H);
    const cupHeight = metrics.cupHeight * this.boardScale;
    const cupMaxW = metrics.cupMaxW * this.boardScale;
    const cup = this.createDrinkVisual(drinkId, cupHeight, cupMaxW, TRAY_CUP_ANCHOR_Y, true);
    cup.position.set(from.x, from.y);
    cup.visible = false;
    this.overlayRoot.addChild(cup);
    this.flyAnimations.push({
      node: cup,
      fromX: from.x,
      fromY: from.y,
      toX: from.x,
      toY: from.y,
      baseScaleX: cup.scale.x,
      baseScaleY: cup.scale.y,
      elapsed: 0,
      duration: MERGE_FLY_DURATION,
      delay: staggerIndex * MERGE_FLY_STAGGER,
      sourceCellIndex: sourceCell.index,
      drinkId,
      sourceSlot,
      flyKind: 'delivery',
      onStart: () => {
        this.spawnMergeLaunchSpark(from.x, from.y);
        this.renderBoard();
      },
      onLand: () => {
        this.spawnLandingSpark(from.x, from.y);
        this.renderBoard();
      },
    });
  }

  private hasActiveMergeFlightsFrom(cellIndex: number): boolean {
    return this.flyAnimations.some(
      (anim) => anim.sourceCellIndex === cellIndex && anim.flyKind !== 'delivery',
    );
  }

  private hasActiveDeliveryFlightsFrom(cellIndex: number): boolean {
    return this.flyAnimations.some(
      (anim) => anim.flyKind === 'delivery' && anim.sourceCellIndex === cellIndex,
    );
  }

  private tryCompletePendingDelivery(cellIndex: number): void {
    if (!this.pendingDeliveries.has(cellIndex)) {
      return;
    }
    if (this.hasActiveDeliveryFlightsFrom(cellIndex)) {
      return;
    }
    const pending = this.pendingDeliveries.get(cellIndex)!;
    const cell = this.board[cellIndex];
    if (!cell?.tray) {
      this.pendingDeliveries.delete(cellIndex);
      return;
    }
    this.submittingDeliveryCells.add(cellIndex);
    this.spawnDeliveryTraySubmitAnimation(cell, pending.drinkId, () => {
      this.pendingDeliveries.delete(cellIndex);
      this.submittingDeliveryCells.delete(cellIndex);
      cell.tray = null;
      const crateChangeMessage = this.formatCrateChangeMessage(this.weakenAdjacentCrates(cell));
      if (this.orders[pending.orderIndex] === pending.drinkId) {
        this.orderCompleted[pending.orderIndex] = true;
      }
      const orderFinished = this.orderCompleted.every(Boolean);
      if (orderFinished) {
        this.delivered += 1;
        this.renderRoundProgress();
        const isFinalBag = this.isRoundComplete();
        this.playOrderBagBatchCompleteFeedback(isFinalBag);
        if (isFinalBag) {
          this.spawnOrderBagExitEffect(() => this.settleRoundIfNeeded());
          this.setMessage(`最后一个订单袋完成！${crateChangeMessage}准备结算。`);
        } else {
          this.spawnOrderBagExitEffect(() => {
            this.refreshOrderBatch();
            this.spawnOrderBagEnterEffect(() => {
              this.renderTools();
              this.renderPendingTrays();
            });
          });
          this.setMessage(
            `完整订单袋完成！${crateChangeMessage}进度 ${this.delivered}/${this.currentRound.orderBagCount}，已换下一袋订单。`,
          );
        }
      } else {
        this.setMessage(
          `订单杯已完成 ${this.countCompletedOrderSlots()}/${this.orders.length}，继续完成这一袋订单。${crateChangeMessage}`,
        );
        this.renderOrders();
      }
      this.renderBoard();
      this.renderHud();
      this.renderTools();
      this.renderPendingTrays();
      this.checkRoundState();
    });
  }

  private tryRemovePendingEmptyTray(cellIndex: number): void {
    if (!this.pendingEmptyTrayCells.has(cellIndex)) {
      return;
    }
    if (this.hasActiveMergeFlightsFrom(cellIndex)) {
      return;
    }
    const cell = this.board[cellIndex];
    if (!cell?.tray) {
      this.pendingEmptyTrayCells.delete(cellIndex);
      return;
    }
    this.pendingEmptyTrayCells.delete(cellIndex);
    this.spawnEmptyTrayVanishEffect(cell);
    cell.tray = null;
    this.renderBoard();
    this.checkRoundState();
  }

  private spawnEmptyTrayVanishEffect(cell: BoardCell): void {
    const { x, y } = this.getBoardCellWorldPos(cell.index);
    this.vanishingEmptyTrayCells.add(cell.index);
    const ghost = this.createTrayVisual({ id: -1, drinks: [] }, BOARD_TRAY_W, BOARD_TRAY_H, false);
    ghost.position.set(x, y - 6);
    this.overlayRoot.addChild(ghost);
    this.pulseEffects.push({
      node: ghost,
      elapsed: 0,
      duration: 0.3,
      baseScale: this.boardScale,
      maxScale: 0.42 * this.boardScale,
      alphaStart: 0.94,
      onComplete: () => {
        this.vanishingEmptyTrayCells.delete(cell.index);
        this.renderTools();
        this.renderPendingTrays();
        this.renderBoard();
      },
    });
  }

  private spawnTrayRemoveEffect(cell: BoardCell): void {
    if (!cell.tray) {
      return;
    }
    const { x, y } = this.getBoardCellWorldPos(cell.index);
    this.vanishingEmptyTrayCells.add(cell.index);
    const ghost = this.createTrayVisual(cell.tray, BOARD_TRAY_W, BOARD_TRAY_H, false);
    ghost.position.set(x, y);
    this.overlayRoot.addChild(ghost);
    this.pulseEffects.push({
      node: ghost,
      elapsed: 0,
      duration: 0.28,
      baseScale: this.boardScale,
      maxScale: 0.56 * this.boardScale,
      alphaStart: 0.96,
      onComplete: () => {
        this.vanishingEmptyTrayCells.delete(cell.index);
        this.renderTools();
        this.renderPendingTrays();
        this.renderBoard();
      },
    });
  }

  private spawnCellUnlockEffect(cell: BoardCell): void {
    const { x, y } = this.getBoardCellWorldPos(cell.index);
    spawnCrispSparkleBurst(this.overlayRoot, x, y, 0xffe882, 5, Math.round(48 * this.boardScale));
    spawnConfettiCelebration(this.overlayRoot, x, y - 6, 138 * this.boardScale);
  }

  private spawnMergeLaunchSpark(x: number, y: number): void {
    spawnSparkleTrailGlint(this.overlayRoot, x, y - 8, 0xfff4c0, 22);
  }

  /** 木托盘干爽落吧台：无水波纹，仅给轻巧木光微闪（主戏由真实 boardCellNodes 承重微沉回弹完成） */
  private spawnPlaceEffect(cell: BoardCell): void {
    const { x, y } = this.getBoardCellWorldPos(cell.index);
    spawnCrispSparkleBurst(this.overlayRoot, x, y + 4, 0xfff2c2, 3, Math.round(32 * this.boardScale));
  }

  private spawnTraySettleEffect(cell: BoardCell): void {
    const dstNode = this.boardCellNodes.get(cell.index);
    if (dstNode && !dstNode.destroyed) {
      playSettleSinkBounce(dstNode, 2.5, 1.04, 0.96, 0.16);
    }
  }

  /**
   * 同色 6 杯满盘就绪：
   * 彻底告别爆果汁与橘黄爆炸！改为：托盘划过洁净暖金扫光 + 上方匹配的顾客订单杯立刻放大闪亮呼应！
   */
  private spawnDeliveryReadyEffect(cell: BoardCell, orderIndex = -1): void {
    const { x, y } = this.getBoardCellWorldPos(cell.index);
    playPorcelainSheenSweep(this.overlayRoot, Math.round(146 * this.boardScale), x, y, 0xfff5c0, 0.36);
    spawnCrispSparkleBurst(this.overlayRoot, x, y, 0xffe985, 4, Math.round(44 * this.boardScale));
    if (orderIndex >= 0) {
      const orderCup = this.orderCupNodes[orderIndex];
      const orderPos = this.getOrderCupWorldPos(orderIndex);
      if (orderCup && !orderCup.destroyed) {
        playTargetMatchFlash(orderCup, this.overlayRoot, orderPos.x, orderPos.y, 0xfff3b0);
      }
    }
  }

  /** 无效放盘：干木桌绝不放红水波纹，直接让受阻格实体左右摇头拒绝 */
  private spawnInvalidDropEffect(cellIndex: number): void {
    const blockedNode = this.boardCellNodes.get(cellIndex);
    if (blockedNode && !blockedNode.destroyed) {
      playRigidRejectShake(blockedNode, 7, 0.24);
    }
  }

  private spawnLandingSpark(x: number, y: number): void {
    spawnCrispSparkleBurst(this.overlayRoot, x, y - 4, 0xfff6c8, 2, 18);
  }

  private spawnOrderBagCompleteBurst(x: number, y: number): void {
    AudioManager.playComboPeakSound();
    spawnCrispSparkleBurst(this.overlayRoot, x, y, 0xffe985, 6, 58);
    spawnConfettiCelebration(this.overlayRoot, x, y - 12, 208);
    spawnArtCalloutBanner(
      this.overlayRoot,
      x,
      Math.max(196, y + 66),
      'calloutPerfectClear',
      {
        targetWidth: 204,
        withConfetti: false,
        auraColor: 0xffb830,
        durationSec: 1.0,
      },
    );
  }

  private spawnOrderBagTrailSpark(x: number, y: number): void {
    spawnSparkleTrailGlint(this.overlayRoot, x, y, 0xfff099, 24);
  }

  private spawnOrderSlotBurst(orderIndex: number): void {
    const pos = this.getOrderCupWorldPos(orderIndex);
    const x = pos.x;
    const y = pos.y;
    const orderCup = this.orderCupNodes[orderIndex];
    if (orderCup && !orderCup.destroyed) {
      playHappyWobble(orderCup, 0.12, 0.16, 0.3);
    }
    spawnCrispSparkleBurst(this.overlayRoot, x, y, 0xfff4b0, 4, 34);
    spawnEmeraldCheckPop(this.overlayRoot, x, y, 58);
  }

  private spawnDeliveryTraySubmitAnimation(
    cell: BoardCell,
    drinkId: DrinkId,
    onComplete: () => void,
  ): void {
    const { x: fromX, y: fromY } = this.getBoardCellWorldPos(cell.index);
    const orderIndex = this.findOpenOrderIndex(drinkId);
    const orderPos = orderIndex >= 0 ? this.getOrderCupWorldPos(orderIndex) : { x: fromX, y: fromY - 120 };
    const node = this.createTrayVisual(
      { id: -1, drinks: Array.from({ length: TRAY_CAPACITY }, () => drinkId) },
      BOARD_TRAY_W,
      BOARD_TRAY_H,
      false,
    );
    node.scale.set(this.boardScale);
    node.position.set(fromX, fromY);
    this.overlayRoot.addChild(node);
    playPorcelainSheenSweep(node, Math.round(BOARD_TRAY_W * 0.9), 0, 0, 0xfff6c4, 0.32);
    this.renderBoard();
    this.deliveryAnimations.push({
      node,
      fromX,
      fromY,
      toX: orderPos.x,
      toY: orderPos.y,
      elapsed: 0,
      duration: 0.56,
      onComplete: () => {
        AudioManager.playOrderCompleteSound();
        const burstIndex = this.orderCompleted[orderIndex] ? orderIndex : this.findOpenOrderIndex(drinkId);
        if (burstIndex >= 0) {
          this.spawnOrderSlotBurst(burstIndex);
        }
        onComplete();
      },
    });
  }

  private updateFlyAnimations(dt: number): void {
    for (let i = this.flyAnimations.length - 1; i >= 0; i -= 1) {
      const anim = this.flyAnimations[i];
      if (!anim.started && anim.delay > 0) {
        anim.delay -= dt;
        if (anim.delay <= 0) {
          anim.delay = 0;
        } else {
          continue;
        }
      }
      if (!anim.started) {
        anim.started = true;
        anim.node.visible = true;
        anim.onStart?.();
      }
      anim.elapsed += dt;
      const t = Math.min(1, anim.elapsed / anim.duration);
      const isDeliveryConfirm = anim.flyKind === 'delivery';
      const eased = isDeliveryConfirm ? 1 - (1 - t) ** 3 : t * t * (3 - 2 * t);
      // 互换飞杯也有轻快跃起抛物弧线 + 随飞行方向微倾，像咖啡师端杯轻跳归位
      const arc = isDeliveryConfirm ? Math.sin(t * Math.PI) * DELIVERY_CONFIRM_ARC : Math.sin(t * Math.PI) * 26;
      const toX = anim.toX;
      const toY = anim.toY;
      anim.node.position.set(
        anim.fromX + (toX - anim.fromX) * eased,
        anim.fromY + (toY - anim.fromY) * eased - arc,
      );
      if (isDeliveryConfirm) {
        const pop = 1 + 0.22 * Math.sin(t * Math.PI);
        anim.node.scale.set(anim.baseScaleX * pop, anim.baseScaleY * pop);
        anim.node.rotation = Math.sin(t * Math.PI) * 0.12 * (anim.fromX < anim.toX ? 1 : -1);
      } else {
        const dir = anim.fromX <= anim.toX ? 1 : -1;
        const hopPop = 1 + 0.09 * Math.sin(t * Math.PI);
        anim.node.scale.set(anim.baseScaleX * hopPop, anim.baseScaleY * hopPop);
        anim.node.rotation = Math.sin(t * Math.PI) * 0.13 * dir;
      }
      if (t >= 1) {
        const sourceCellIndex = anim.sourceCellIndex;
        if (anim.node.parent) {
          anim.node.parent.removeChild(anim.node);
        }
        anim.node.destroy({ children: true });
        this.flyAnimations.splice(i, 1);
        anim.onLand?.();
        if (sourceCellIndex != null) {
          this.tryRemovePendingEmptyTray(sourceCellIndex);
          this.tryCompletePendingDelivery(sourceCellIndex);
        }
        if (anim.targetCellIndex != null) {
          this.tryDeliverCompletedTrays();
        }
        // 本波飞杯全部落地后，自动评估下一跳连锁合成！
        if (this.flyAnimations.length === 0 && !this.hasActiveBoardMotion()) {
          if (this.tryTriggerCascadeMergeWave()) {
            this.renderBoard();
            continue;
          }
          this.renderTools();
          this.renderPendingTrays();
          this.checkRoundState();
        }
      }
    }
  }

  private updatePulseEffects(dt: number): void {
    for (let i = this.pulseEffects.length - 1; i >= 0; i -= 1) {
      const effect = this.pulseEffects[i];
      effect.elapsed += dt;
      const t = Math.min(1, effect.elapsed / effect.duration);
      const scale = effect.baseScale + (effect.maxScale - effect.baseScale) * t;
      effect.node.scale.set(scale);
      effect.node.alpha = effect.alphaStart * (1 - t);
      if (t >= 1) {
        if (effect.node.parent) {
          effect.node.parent.removeChild(effect.node);
        }
        effect.node.destroy({ children: true });
        this.pulseEffects.splice(i, 1);
        effect.onComplete?.();
        if (!this.hasActiveBoardMotion()) {
          this.checkRoundState();
        }
      }
    }
  }

  private getCellLocalCenter(cell: BoardCell): { x: number; y: number } {
    const boardW = BOARD_COLS * BOARD_CELL_W + (BOARD_COLS - 1) * BOARD_GAP;
    const boardH = BOARD_ROWS * BOARD_CELL_H + (BOARD_ROWS - 1) * BOARD_GAP;
    return {
      x: -boardW / 2 + cell.col * (BOARD_CELL_W + BOARD_GAP) + BOARD_CELL_W / 2,
      y: -boardH / 2 + cell.row * (BOARD_CELL_H + BOARD_GAP) + BOARD_CELL_H / 2,
    };
  }

  private updateDeliveryAnimations(dt: number): void {
    for (let i = this.deliveryAnimations.length - 1; i >= 0; i -= 1) {
      const anim = this.deliveryAnimations[i];
      anim.elapsed += dt;
      const t = Math.min(1, anim.elapsed / anim.duration);
      const eased = 1 - (1 - t) * (1 - t);
      const arc = anim.slideOnly ? 0 : Math.sin(t * Math.PI) * 56;
      anim.node.position.set(
        anim.fromX + (anim.toX - anim.fromX) * eased,
        anim.fromY + (anim.toY - anim.fromY) * eased - arc,
      );
      anim.onUpdate?.(t, anim.node.x, anim.node.y);
      if (!anim.slideOnly) {
        const spin = 1 + 0.22 * Math.sin(t * Math.PI);
        anim.node.scale.set(spin * (1 - t * 0.35));
        anim.node.rotation = (1 - t) * 0.12;
        anim.node.alpha = 1 - Math.max(0, t - 0.68) / 0.32;
      }
      if (t >= 1) {
        this.overlayRoot.removeChild(anim.node);
        anim.node.destroy({ children: true });
        this.deliveryAnimations.splice(i, 1);
        anim.onComplete?.();
        if (!this.hasActiveBoardMotion()) {
          this.checkRoundState();
        }
      }
    }
  }

  private clearMilkTeaTutorialTimer(): void {
    if (this.milkTeaTutorialTimer !== null) {
      clearTimeout(this.milkTeaTutorialTimer);
      this.milkTeaTutorialTimer = null;
    }
  }

  /**
   * 果茶店首局完整 3 步新手引导：
   *   Step 1 (drag1)        : 拖第 1 个托盘放进空位
   *   Step 2 (drag2)        : 再拖第 2 个托盘紧贴第 1 盘相邻空位，亲眼看同色饮品自动互换聚拢
   *   Step 3 (explainOrder) : 高亮顶部顾客订单栏，点明「相邻互换凑满 6 杯自动打包，完成上方全部订单即通关」（点任意处继续）
   */
  private tryStartDragTutorial(): void {
    this.clearMilkTeaTutorialTimer();
    if (isMilkTeaTutorialDone() || this.roundSettled || this.failOverlayOpen) {
      this.milkTeaTutorialStep = 'done';
      return;
    }
    if (this.pendingTrays.length === 0) {
      return;
    }
    this.tutorialFirstPlacedCellIdx = -1;
    this.milkTeaTutorialStep = 'drag1';
    this.showCurrentMilkTeaDragTutorialStep();
  }

  private showCurrentMilkTeaDragTutorialStep(): void {
    if (this.roundSettled || this.failOverlayOpen || this.pendingTrays.length === 0) {
      this.tutorialOverlay.hide();
      return;
    }

    const targetW = Math.round(BOARD_CELL_W * this.boardScale);
    const targetH = Math.round(BOARD_CELL_H * this.boardScale);
    const handTex = TextureCache.get(BOWL_TUTORIAL_HAND_TEXTURE_KEY);
    if (handTex) {
      this.tutorialOverlay.setHandTexture(handTex);
    }

    if (this.milkTeaTutorialStep === 'drag1') {
      const preferredCoords: Array<[number, number]> = [
        [3, 1],
        [3, 2],
        [4, 1],
        [4, 2],
        [2, 1],
        [2, 2],
      ];
      let targetCell: BoardCell | null = null;
      for (const [r, c] of preferredCoords) {
        const cell = this.board[r * BOARD_COLS + c];
        if (cell && !cell.blocker && !cell.tray) {
          targetCell = cell;
          break;
        }
      }
      targetCell = targetCell ?? this.board.find((c) => !c.blocker && !c.tray) ?? null;
      if (!targetCell) return;

      const traySlotIdx = this.pendingTrays.length >= 2 && this.pendingTrays[1] ? 1 : 0;
      const from = this.getPendingTrayWorldPos(traySlotIdx);
      const to = this.getBoardCellWorldPos(targetCell.index);
      this.tutorialOverlay.setDragDemo(
        {
          fromX: from.x,
          fromY: from.y,
          toX: to.x,
          toY: to.y,
          targetW,
          targetH,
          captionY: Math.round(to.y - targetH * 1.04),
        },
        '第 1 步：拖动托盘放进空位',
      );
      this.tutorialOverlay.show();
      return;
    }

    if (this.milkTeaTutorialStep === 'drag2') {
      // 优先紧贴第 1 个已放托盘的上下左右空邻格（右 → 左 → 下 → 上），让玩家立刻看到同色互换！
      const anchor = this.board[this.tutorialFirstPlacedCellIdx]
        ?? this.board.find((c) => !!c.tray)
        ?? null;
      let targetCell: BoardCell | null = null;
      if (anchor) {
        const dirs: Array<[number, number]> = [[0, 1], [0, -1], [1, 0], [-1, 0]];
        for (const [dr, dc] of dirs) {
          const nr = anchor.row + dr;
          const nc = anchor.col + dc;
          if (nr < 0 || nr >= BOARD_ROWS || nc < 0 || nc >= BOARD_COLS) continue;
          const cand = this.board[nr * BOARD_COLS + nc];
          if (cand && !cand.blocker && !cand.tray) {
            targetCell = cand;
            break;
          }
        }
      }
      targetCell = targetCell ?? this.board.find((c) => !c.blocker && !c.tray) ?? null;
      if (!targetCell) {
        this.showMilkTeaOrderRuleStep();
        return;
      }

      // 优先选与第 1 盘共享同款饮品的待放托盘，保证贴邻即触发自动互换聚拢！
      const anchorDrinks = new Set(anchor?.tray?.drinks ?? []);
      let traySlotIdx = 0;
      for (let i = 0; i < this.pendingTrays.length; i += 1) {
        if (this.pendingTrays[i]?.drinks.some((d) => anchorDrinks.has(d))) {
          traySlotIdx = i;
          break;
        }
      }
      const from = this.getPendingTrayWorldPos(traySlotIdx);
      const to = this.getBoardCellWorldPos(targetCell.index);
      const captionY = to.y - targetH * 1.04 > this.orderRoot.y + 110
        ? Math.round(to.y - targetH * 1.04)
        : Math.round(to.y + targetH * 1.08);
      this.tutorialOverlay.setDragDemo(
        {
          fromX: from.x,
          fromY: from.y,
          toX: to.x,
          toY: to.y,
          targetW,
          targetH,
          captionY,
        },
        '第 2 步：再拖 1 盘贴紧旁边\n同色饮品会自动互换！',
      );
      this.tutorialOverlay.show();
    }
  }

  private advanceMilkTeaTutorialAfterPlace(placedCellIdx: number, movedCount: number): void {
    if (isMilkTeaTutorialDone() || this.milkTeaTutorialStep === 'done' || this.milkTeaTutorialStep === 'idle') {
      return;
    }
    this.tutorialOverlay.hide();
    if (this.milkTeaTutorialStep === 'drag1') {
      this.tutorialFirstPlacedCellIdx = placedCellIdx;
      this.milkTeaTutorialStep = 'drag2';
      this.clearMilkTeaTutorialTimer();
      this.milkTeaTutorialTimer = setTimeout(() => {
        this.milkTeaTutorialTimer = null;
        if (this.milkTeaTutorialStep === 'drag2' && this.container.parent && !this.roundSettled) {
          this.showCurrentMilkTeaDragTutorialStep();
        }
      }, 260);
      return;
    }
    if (this.milkTeaTutorialStep === 'drag2') {
      this.milkTeaTutorialStep = 'explainOrder';
      this.clearMilkTeaTutorialTimer();
      // 等相邻饮品飞入互换的动效播完，再亮起顶部订单栏做终局目标收口说明
      const waitMs = movedCount > 0 ? 780 : 320;
      this.milkTeaTutorialTimer = setTimeout(() => {
        this.milkTeaTutorialTimer = null;
        if (this.milkTeaTutorialStep === 'explainOrder' && this.container.parent && !this.roundSettled) {
          this.showMilkTeaOrderRuleStep();
        }
      }, waitMs);
    }
  }

  /** 第 3 步：照亮顶部顾客订单栏与外带袋，一口气讲清「相邻同色互换凑满 6 杯自动打包 + 完成上方全部订单即通关」 */
  private showMilkTeaOrderRuleStep(): void {
    if (this.roundSettled || this.failOverlayOpen) {
      this.finishMilkTeaTutorial();
      return;
    }
    const orderPanelW = Math.min(700, Game.logicWidth - 22);
    const orderPanelH = 188;
    const cx = Math.round(Game.logicWidth / 2);
    const cy = Math.round(this.orderRoot.y - 24);
    this.tutorialOverlay.setHighlight(
      {
        kind: 'rect',
        cx,
        cy,
        w: orderPanelW,
        h: orderPanelH,
        cornerR: 26,
      },
      0.54,
    );
    this.tutorialOverlay.setShowHand(false);
    this.tutorialOverlay.setCaption(
      '相邻同款自动互换，满 6 杯打包出餐！\n完成上方全部订单即通关 · 点任意处继续',
      Math.round(cy + orderPanelH / 2 + 78),
    );
    this.tutorialOverlay.enableTapCatcher(() => {
      AudioManager.playButtonSound();
      this.finishMilkTeaTutorial();
    });
    this.tutorialOverlay.show();
  }

  private finishMilkTeaTutorial(): void {
    this.clearMilkTeaTutorialTimer();
    this.milkTeaTutorialStep = 'done';
    markMilkTeaTutorialDone();
    markMilkTeaMergeHintDone();
    this.tutorialOverlay.hide();
  }

  /** 非阻塞无框绘本轻提示（零程序椭圆框，用于首次触发相邻交换规则提示） */
  private spawnNonBlockingGuideHint(text: string, y: number, durationSec = 2.8): void {
    const W = Game.logicWidth;
    const wrap = new PIXI.Container();
    wrap.position.set(Math.round(W / 2), Math.round(y));
    wrap.eventMode = 'none';
    wrap.zIndex = 12500;

    const txt = new PIXI.Text(text, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 24,
      fill: 0xfff8d6,
      fontWeight: '900',
      stroke: 0x45200b,
      strokeThickness: 6.5,
      lineJoin: 'round',
      dropShadow: true,
      dropShadowColor: 0x1a0b04,
      dropShadowAlpha: 0.6,
      dropShadowBlur: 6,
      dropShadowDistance: 3,
    });
    txt.anchor.set(0.5);
    txt.resolution = 2;
    if (txt.width > W - 56) txt.scale.set((W - 56) / txt.width);

    const halo = createSoftWarmAuraSprite(Math.min(W - 24, Math.ceil(txt.width * 1.15) + 40), 0x1d0c05, 0.54);
    halo.scale.y *= 0.34;
    wrap.addChild(halo, txt);
    wrap.alpha = 0;
    wrap.scale.set(0.92);
    this.container.addChild(wrap);

    let elapsed = 0;
    const tick = (): void => {
      if (wrap.destroyed || !wrap.parent) {
        Game.ticker.remove(tick);
        return;
      }
      elapsed += Math.min(0.05, Game.ticker.deltaMS / 1000);
      if (elapsed < 0.24) {
        const p = elapsed / 0.24;
        wrap.alpha = p;
        wrap.scale.set(0.92 + 0.08 * p);
      } else if (elapsed < durationSec - 0.4) {
        wrap.alpha = 1;
        wrap.scale.set(1);
      } else if (elapsed < durationSec) {
        const p = (elapsed - (durationSec - 0.4)) / 0.4;
        wrap.alpha = Math.max(0, 1 - p);
        wrap.y -= 0.4;
      } else {
        Game.ticker.remove(tick);
        wrap.parent?.removeChild(wrap);
        wrap.destroy({ children: true });
      }
    };
    Game.ticker.add(tick);
  }

  private clearOverlayAnimations(): void {
    this.dismissRoundStartBanner();
    for (const anim of this.deliveryAnimations) {
      if (anim.node.parent) {
        anim.node.parent.removeChild(anim.node);
      }
      anim.node.destroy({ children: true });
    }
    this.deliveryAnimations = [];
    for (const anim of this.flyAnimations) {
      if (anim.node.parent) {
        anim.node.parent.removeChild(anim.node);
      }
      anim.node.destroy({ children: true });
    }
    this.flyAnimations = [];
    for (const effect of this.pulseEffects) {
      if (effect.node.parent) {
        effect.node.parent.removeChild(effect.node);
      }
      effect.node.destroy({ children: true });
    }
    this.pulseEffects = [];
    destroyContainerChildren(this.overlayRoot);
    this.shopInfoPopupRoot = null;
  }

  private setMessage(message: string): void {
    if (this.messageText) {
      this.messageText.text = message;
      this.messageText.visible = false;
    }
  }

  private createTrayVisual(
    tray: Tray,
    width: number,
    height: number,
    showId: boolean,
    drinkSlots?: Array<DrinkId | null>,
  ): PIXI.Container {
    const root = new PIXI.Container();
    const dims = this.getTrayRenderDims(width, height);
    const holes = this.trayHolePositions(width, height);
    const trayTex = TextureCache.get(MILK_TEA_DEMO_TEXTURE_KEYS.emptyTray);
    if (trayTex) {
      const traySprite = new PIXI.Sprite(trayTex);
      traySprite.anchor.set(0.5);
      traySprite.scale.set(dims.scaleX, dims.scaleY);
      root.addChild(traySprite);
    } else {
      const bg = new PIXI.Graphics();
      bg.beginFill(0xfff5df, 1);
      bg.lineStyle(3, 0xb88b5a, 1);
      bg.drawRoundedRect(-width / 2, -height / 2, width, height, 14);
      bg.endFill();
      root.addChild(bg);
    }

    const { cupHeight, cupMaxW } = this.getTrayCupMetrics(width, height);
    holes.forEach((pos, index) => {
      const drinkId = drinkSlots?.[index] ?? tray.drinks[index];
      if (!drinkId) {
        return;
      }
      const cup = this.createDrinkVisual(drinkId, cupHeight, cupMaxW, TRAY_CUP_ANCHOR_Y, true);
      cup.position.set(pos.x, pos.y);
      root.addChild(cup);
    });

    if (showId) {
      const label = new PIXI.Text(`${tray.drinks.length}/6`, {
        fontSize: 17,
        fill: 0x8b5b2b,
        fontWeight: '900',
        stroke: 0xffffff,
        strokeThickness: 3,
      });
      label.anchor.set(1, 1);
      label.resolution = 2;
      label.position.set(dims.sw / 2 - 8, dims.sh / 2 - 7);
      root.addChild(label);
    }
    return root;
  }

  /**
   * 精确映射 empty_tray_v2.png 梯形透视 6 孔位（按实际渲染宽高 sw/sh 计算杯底落点）：
   * - 后排圆孔中心 relX = [-0.256, 0, +0.250], relY = -0.214 → 杯底落点 -0.108 * sh（稳坐上排圆孔内缘）
   * - 前排圆孔中心 relX = [-0.281, 0, +0.275], relY = +0.152 → 杯底落点 +0.264 * sh（稳坐下排圆孔内缘，绝不探出盘底木框）
   */
  private trayHolePositions(width: number, height: number): Array<{ x: number; y: number }> {
    const { sw, sh } = this.getTrayRenderDims(width, height);
    const topY = -0.108 * sh;
    const botY = 0.264 * sh;
    return [
      { x: -0.256 * sw, y: topY },
      { x: 0, y: topY },
      { x: 0.250 * sw, y: topY },
      { x: -0.281 * sw, y: botY },
      { x: 0, y: botY },
      { x: 0.275 * sw, y: botY },
    ];
  }

  private createDrinkVisual(
    drinkId: DrinkId,
    targetHeight: number,
    maxWidth?: number,
    anchorY = 0.5,
    useBaseAnchorX = false,
  ): PIXI.Container {
    const tex = TextureCache.get(milkTeaShopDrinkTextureKey(drinkId));
    const drink = this.drinkMap.get(drinkId);
    if (tex && tex.height > 2) {
      const sprite = new PIXI.Sprite(tex);
      const anchorX = useBaseAnchorX ? (drink?.baseAnchorX ?? 0.5) : 0.5;
      sprite.anchor.set(anchorX, anchorY);
      const scale = this.uniformDrinkScale(tex, targetHeight, maxWidth);
      sprite.scale.set(scale);
      return sprite;
    }
    if (!drink) {
      return new PIXI.Container();
    }
    return this.createDrinkCup(drink, targetHeight * 0.55, targetHeight);
  }

  /** 等比缩放：先按目标高度，仅在超出 maxWidth 时整体缩小，不单独压扁宽/高 */
  private uniformDrinkScale(tex: PIXI.Texture, targetHeight: number, maxWidth?: number): number {
    let scale = targetHeight / tex.height;
    if (maxWidth != null && tex.width * scale > maxWidth) {
      scale = maxWidth / tex.width;
    }
    return scale;
  }

  private createPillButton(label: string, width: number, height: number, fill: number, stroke: number, fontSize: number): PIXI.Container {
    const root = new PIXI.Container();
    root.eventMode = 'static';
    root.cursor = 'pointer';
    root.hitArea = new PIXI.Rectangle(-width / 2, -height / 2, width, height);
    const bg = new PIXI.Graphics();
    bg.beginFill(fill, 0.96);
    bg.lineStyle(4, stroke, 1);
    bg.drawRoundedRect(-width / 2, -height / 2, width, height, height / 2);
    bg.endFill();
    root.addChild(bg);
    const text = new PIXI.Text(label, {
      fontSize,
      fill: 0x7a421d,
      fontWeight: '900',
    });
    text.anchor.set(0.5);
    text.resolution = 2;
    root.addChild(text);
    return root;
  }

  private createDrinkCup(drink: DrinkDef, width: number, height: number): PIXI.Container {
    const root = new PIXI.Container();
    const g = new PIXI.Graphics();
    const topW = width * 0.86;
    const bottomW = width * 0.62;
    const bodyH = height * 0.7;
    const topY = -height * 0.28;
    const bottomY = topY + bodyH;

    g.lineStyle(3, 0x7d4c2a, 0.9);
    g.beginFill(0xffffff, 0.86);
    g.drawRoundedRect(-topW / 2, topY - 10, topW, 14, 7);
    g.endFill();
    g.beginFill(drink.toppingColor, 1);
    g.drawEllipse(0, topY + 2, topW / 2, 9);
    g.endFill();
    g.beginFill(drink.liquidColor, 0.95);
    g.moveTo(-topW / 2 + 4, topY + 4);
    g.lineTo(topW / 2 - 4, topY + 4);
    g.lineTo(bottomW / 2, bottomY);
    g.lineTo(-bottomW / 2, bottomY);
    g.closePath();
    g.endFill();
    g.lineStyle(2, 0xffffff, 0.65);
    g.moveTo(-topW * 0.24, topY + 7);
    g.lineTo(-bottomW * 0.18, bottomY - 4);
    g.moveTo(topW * 0.25, topY + 7);
    g.lineTo(bottomW * 0.18, bottomY - 4);
    g.lineStyle(3, drink.accentColor, 0.95);
    g.moveTo(width * 0.2, topY - 20);
    g.lineTo(width * 0.32, topY + 8);

    if (drink.pattern === 0) {
      g.lineStyle(3, 0xffffff, 0.7);
      g.moveTo(-bottomW * 0.36, bottomY - 14);
      g.lineTo(bottomW * 0.36, bottomY - 14);
    } else if (drink.pattern === 1) {
      g.beginFill(0xffffff, 0.65);
      g.drawCircle(-width * 0.13, topY + bodyH * 0.52, 4);
      g.drawCircle(width * 0.11, topY + bodyH * 0.62, 3);
      g.endFill();
    } else if (drink.pattern === 2) {
      g.lineStyle(3, drink.accentColor, 0.75);
      g.moveTo(-bottomW * 0.22, topY + bodyH * 0.48);
      g.lineTo(bottomW * 0.22, topY + bodyH * 0.34);
    } else {
      g.beginFill(0xffffff, 0.72);
      g.drawRoundedRect(-width * 0.18, topY + bodyH * 0.42, width * 0.36, 10, 5);
      g.endFill();
    }

    g.beginFill(0x6a3d24, 0.28);
    g.drawEllipse(0, bottomY + 5, bottomW / 2, 5);
    g.endFill();
    root.addChild(g);
    return root;
  }
}
