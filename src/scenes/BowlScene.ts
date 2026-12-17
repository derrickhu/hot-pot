import * as PIXI from 'pixi.js';
import { AudioManager } from '@/core/AudioManager';
import { Game } from '@/core/Game';
import { Haptics } from '@/core/Haptics';
import { PersistService } from '@/core/PersistService';
import {
  playElasticSquashPop,
  playPorcelainSheenSweep,
  playSettleSinkBounce,
  playTargetMatchFlash,
} from '@/utils/JuicyVfxKit';
import type { Scene } from '@/core/SceneManager';
import { SceneManager } from '@/core/SceneManager';
import { BOWL_BADGES, findBowlBadgeDef, getBowlBadgeDef } from '@/config/bowlBadges';
import { BOWL_LEVEL_COUNT, getBowlLevelDef, getNewFruitsIntroducedInLevel, type BowlLevelDef } from '@/config/bowlLevels';
import {
  advanceMasterTourStage,
  getMasterChallengeDef,
  getMasterTourStage,
  isMasterTourUnlocked,
  isPendingMasterTourOverride,
  setPendingMasterTourOverride,
  type MasterChallengeLevelDef,
} from '@/config/masterChallenge';
import {
  BOWL_RIM_ASSETS,
  BOWL_SOUP_ASSETS,
  DEFAULT_BOWL_RIM_KEY,
  DEFAULT_BOWL_SOUP_KEY,
  type BowlRimKey,
  type BowlSoupKey,
  getBowlSkinUnlocksInLevel,
} from '@/config/bowlSkins';
import {
  resolveEffectiveBowlRimKey,
  resolveEffectiveBowlSoupKey,
} from '@/game/BowlSkinState';
import { getBowlCosmeticStar } from '@/game/CosmeticCollectionState';
import { CosmeticStarAura } from '@/gameobjects/CosmeticStarAura';
import { computeBowlClearCoinReward } from '@/config/economy';
import {
  BOWL_THEMES,
  DEFAULT_BOWL_THEME_KEY,
  getBowlTheme,
  getBowlThemeKeyForLevel,
  type BowlThemeDef,
} from '@/config/bowlThemes';
import {
  BOWL_CONTAINER_DUAL_SPLIT_ASSET,
  BOWL_CONTAINER_SQUARE_HINOKI_ASSET,
  BOWL_IMAGES_ROOT,
  BOWL_PROP_CREAM_CLOUD_ASSET,
} from '@/config/bowlAssets';
import { FRUIT_MAP, type FruitConfig, type FruitId } from '@/config/fruits';
import {
  UNLOCK_LEVEL_WORLD_FOOD_TOUR,
  WORLD_FOOD_PROP_BOARDING_PASS,
  WORLD_FOOD_PROP_CHEESE_LID,
  WORLD_FOOD_PROP_STEAM_CLOUD,
  WORLD_FOOD_PROP_WAX_SEAL,
  type WorldCountryId,
} from '@/config/worldFoodTour';
import {
  drawContainerShapePath,
  keepPointInsideContainer,
  randomContainerPoint,
  sampleContainerPoints,
  type BowlContainerShape,
  type ContainerPoint,
} from '@/game/BowlContainerGeometry';
import {
  consumeWorldBoardingPass,
  isCountryUnlocked,
  recordCrossModeClearForWorldTicket,
  recordWorldStageClear,
} from '@/game/WorldFoodTourState';
import {
  buildWorldPotRoundContext,
  getPendingWorldPotSession,
  setPendingWorldPotSession,
  WorldFlavorMechanicController,
  type WorldPotRoundContext,
} from '@/game/WorldPotRuntimeHelper';
import {
  getNextWorldPotSessionTarget,
  WorldPotVictoryOverlay,
} from '@/gameobjects/WorldPotVictoryOverlay';
import { WorldTicketRefillOverlay } from '@/gameobjects/WorldTicketRefillOverlay';
import {
  getBowlLevelIndex,
  getMaxUnlockedBowlBadgeLevelNumber,
  incrementBowlClearStreak,
  recordBowlBadgeUnlocked,
  resetBowlClearStreak,
  setBowlLevelIndex,
} from '@/game/BowlProgress';
import {
  consumeDailyClearDoubleUse,
  formatDailyAdMilestoneMicroHint,
  getDailyClearDoubleStatus,
  recordDailyAdMilestoneView,
} from '@/game/DailyAdMilestoneState';
import { addCoins } from '@/game/Wallet';
import {
  recordDailyBowlOrders,
  recordDailyComboOrShopProgress,
} from '@/game/DailyActivityState';
import {
  CoinBar,
  COIN_ICON_TEXTURE_KEY,
  COIN_ICON_TEXTURE_PATH,
} from '@/gameobjects/CoinBar';
import { submitCurrentBowlProgressRank } from '@/game/RankUpload';
import { analytics, EVENT_NAMES } from '@/analytics';
import { LevelPassRateService } from '@/core/LevelPassRateService';
import {
  consumeTool,
  getToolCount,
  toolKindForIndex,
} from '@/game/ToolInventory';
import {
  canClaimDailyShareTicketReward,
  claimDailyShareTicketReward,
  getUniversalToolTicketCount,
} from '@/game/UniversalToolTickets';
import {
  GACHA_UNIVERSAL_TICKET_ICON_KEY,
  preloadGachaRewardIconTextures,
} from '@/utils/gachaRewardIcons';
import {
  loadBowlSubpackage,
  loadBowlCoreSubpackage,
  loadBowlThemesSubpackage,
  loadBowlBadgesSubpackage,
} from '@/utils/loadBowlSubpackage';
import { TextureCache } from '@/utils/TextureCache';
import {
  createCompactStorybookBoardShell,
  createFullBleedDim,
  createStorybookCtaPill,
  getStorybookModalV2Tex,
  preloadStorybookModalBoardsV2,
} from '@/utils/storybookModalBoards';
import {
  createSoftWarmAuraSprite,
  createStorybookCloseButton,
  STORYBOOK_FONT_FAMILY,
} from '@/utils/storybookUiKit';
import { createStorybookVideoIcon } from '@/gameobjects/FruitSliceModals';
import { PublishHub } from '@/core/PublishHub';
import { createBadgeShareCard } from '@/utils/badgeShareCard';
import {
  loadSettingsButtonTexture,
  mountPauseEntryButtonSprite,
  PAUSE_ENTRY_BTN_TEXTURE_KEY,
} from '@/utils/settingsButtonSprite';
import { shareGame, shareGameForReward } from '@/utils/wechatShare';
import { tryShowGentleInterstitial } from '@/utils/interstitialAd';
import {
  showGameplayRewardedAd,
  trackAdEntryShow,
  warmupRewardedAd,
} from '@/utils/rewardedAd';
import { FruitItem } from '@/gameobjects/FruitItem';
import { BowlVfxLayer, type BowlTapFeedbackKind } from '@/gameobjects/bowl/BowlVfxLayer';
import {
  BowlSoupWaterFilter,
  createSafeBowlSoupWaterFilter,
} from '@/gameobjects/bowl/BowlSoupWaterFilter';
import { BowlWaterlineFxLayer } from '@/gameobjects/bowl/BowlWaterlineFxLayer';
import {
  BowlLiquidFlowController,
  type BowlLiquidFlowPalette,
} from '@/gameobjects/bowl/BowlLiquidFlowLayer';
import {
  applyBowlScoopImpulse,
  isElongatedBowlFruit,
  stepBowlFluidRigidPhysics,
  type BowlPhysicsBody,
} from '@/game/BowlPhysicsEngine';
import { BowlFailSettlementOverlay } from '@/gameobjects/BowlFailSettlementOverlay';
import { BowlBadgeUnlockOverlay } from '@/gameobjects/BowlBadgeUnlockOverlay';
import { mountBowlBadgeIcon } from '@/gameobjects/BowlBadgeIcon';
import {
  BOWL_FAIL_REVIVE_PANEL_ASSET,
  BOWL_FAIL_REVIVE_PANEL_TEXTURE_KEY,
  BowlReviveOverlay,
} from '@/gameobjects/BowlReviveOverlay';
import {
  BowlLevelClearOverlay,
} from '@/gameobjects/BowlLevelClearOverlay';
import {
  SettingsPauseOverlay,
} from '@/gameobjects/SettingsPauseOverlay';
import {
  BOWL_TUTORIAL_HAND_ASSET,
  BOWL_TUTORIAL_HAND_TEXTURE_KEY,
  BowlTutorialOverlay,
} from '@/gameobjects/BowlTutorialOverlay';
import {
  BOWL_COMMON_MODAL_PANEL_ASSET,
  BOWL_COMMON_MODAL_PANEL_TEXTURE_KEY,
  BowlMechanicIntroOverlay,
  buildIntroIcon,
  type BowlMechanicIntroContent,
} from '@/gameobjects/BowlMechanicIntroOverlay';
import {
  isBowlBufferHintDone,
  isFirstLevelTutorialDone,
  isMechanicIntroSeen,
  isSecondLevelOrderPlatesTutorialDone,
  markBowlBufferHintDone,
  markFirstLevelTutorialDone,
  markMechanicIntroSeen,
  markSecondLevelOrderPlatesTutorialDone,
  type MechanicIntroKind,
} from '@/utils/tutorialState';

const BOWL_TOOL_SHEET_TEXTURE = `${BOWL_IMAGES_ROOT}/bowl_tool_buttons.png`;
const BOWL_HUD_TITLE_PLAQUE_KEY = 'bowl_hud_title_plaque';
const BOWL_HUD_TITLE_PLAQUE_ASSET = `${BOWL_IMAGES_ROOT}/bowl_hud_title_plaque.png`;
const BOWL_HUD_PROGRESS_TRACK_KEY = 'bowl_hud_progress_track';
const BOWL_HUD_PROGRESS_TRACK_ASSET = `${BOWL_IMAGES_ROOT}/bowl_hud_progress_track.png`;
const BOWL_HUD_PROGRESS_FILL_KEY = 'bowl_hud_progress_fill';
const BOWL_HUD_PROGRESS_FILL_ASSET = `${BOWL_IMAGES_ROOT}/bowl_hud_progress_fill.png`;
const BOWL_HUD_BADGE_FRAME_KEY = 'bowl_hud_badge_frame';
const BOWL_HUD_BADGE_FRAME_ASSET = `${BOWL_IMAGES_ROOT}/bowl_hud_badge_frame.png`;
const BOWL_TOOL_PANELS_TEXTURE = `${BOWL_IMAGES_ROOT}/bowl_tool_panels.png`;
const UI_PANEL_FREE_BTN_TEXTURE = `${BOWL_IMAGES_ROOT}/ui_panel_free_btn.png`;
const BOWL_PLATES_TEXTURE = `${BOWL_IMAGES_ROOT}/bowl_plates.png`;
const BOWL_ORDER_BUBBLE_TEXTURE_KEY = 'bowl_order_bubble';
const BOWL_ORDER_BUBBLE_ASSET = `${BOWL_IMAGES_ROOT}/bowl_order_bubble.png`;
const BOWL_ORDER_BUBBLE_HOT_TEXTURE_KEY = 'bowl_order_bubble_hot';
const BOWL_ORDER_BUBBLE_HOT_ASSET = `${BOWL_IMAGES_ROOT}/bowl_order_bubble_hot.png`;
const ICE_CUBE_ID: FruitId = 'ice_cube';
const NON_ORDER_FRUIT_IDS = new Set<FruitId>([ICE_CUBE_ID]);

/**
 * 冻果倒计时（毫秒）：进入 buffer 后 10s 自动融化，且每完成 1 盘任意订单加速破冰 5s（2 单立融）。
 * 玩家也可主动 Shuffle 立即解冻全部冻果，或 Remove 清空槽位。
 */
const FROZEN_FRUIT_THAW_MS = 10000;
const FROZEN_ORDER_CLEAR_REDUCE_MS = 5000;
const IDLE_ORDER_HINT_INTERVAL_SEC = 4.5;
const BOWL_ORDER_COMBO_WINDOW_MS = 9500;
const SHUFFLE_DEPTH_SWAP_SEC = 2.85;
const SHUFFLE_MOVE_PHASE_RATIO = 0.38;
const SHUFFLE_DEPTH_MAX_SPEED = 0.62;
const SHUFFLE_DEPTH_TARGET_PULL = 1.45;
const SHUFFLE_SINK_TARGET_DEPTH = 0.05;
const SHUFFLE_FLOAT_TARGET_DEPTH = 0.95;
const SHUFFLE_SOUP_DISTURBANCE_SEC = 2.85;
const SHUFFLE_SOUP_EDGE_BOOST_SEC = 2.85;
const SHUFFLE_ICE_RESURFACE_SEC = 22;
const SHUFFLE_ICE_HOLD_SUBMERGED_RATIO = 0.9;
const LEVEL_PASS_RATE_HINT_MS = 2800;

/** 菜碟暂存槽：开局数量与上限（加菜碟工具每次 +1，至多多 2 格） */
const BUFFER_SLOTS_MAX = 7;
const BUFFER_SLOTS_INITIAL = 5;
const BUFFER_SLOT_HEIGHT_RATIO = 0.74;
const ORDER_BUBBLE_W = 154;
const ORDER_BUBBLE_H = 72;
/** 手绘气泡图含底部小尾巴的完整展示高度（320x178 等比映射：主体 72px + 尾巴 14px） */
const ORDER_BUBBLE_ART_H = 86;
const ORDER_BUBBLE_ICON_SIDE = 56;
const ORDER_PLATE_ROW_OFFSET = 148;
const ORDER_BUBBLE_EXTRA_Y = 36;
const ORDER_PLATE_RADIUS = 80;
const ORDER_LOCK_PLATE_RADIUS = 82;
const BUFFER_STRIP_ROW_OFFSET = 238;
const ORDER_PROGRESS_GAP = 10;
const FRUIT_BOB_SPEED = 0.0022;
const FRUIT_ROTATION_SPEED = 0.00058;
const FRUIT_DRIFT_PULSE_SEC = 2.35;
const FRUIT_DRIFT_MAX_X = 19;
const FRUIT_DRIFT_MAX_Y = 13;
/** 碗内水果初始摆放网格（更宽敞疏朗，留出流动水面的呼吸空间） */
const BOWL_SPAWN_GRID_COLS = 5;
const BOWL_SPAWN_GRID_ROWS = 4;
/** 开局网格/随机点占活动椭圆的比例（0.82 留出清爽流动碗沿水沫带与水光呼吸区） */
const BOWL_SPAWN_EDGE_RADIUS = 0.82;
/** 与 applyBowlArtTextures 中 soupToRimScale 一致，将实心漩涡浓汤严密压入极薄粗墨锅唇下方 3px，彻底杜绝任何 1px 细缝 */
const BOWL_SOUP_TO_RIM_SCALE = 0.922;
/** 贴边时按水果半宽再内缩的比例（勿用 1.0，否则与全局椭圆双重收紧） */
const FRUIT_BOWL_SPRITE_EDGE_FACTOR = 0.42;
/** 中心点贴椭圆边时的额外像素留白 */
const FRUIT_BOWL_RIM_CLEARANCE = 10;
/** 汤内浮沉：目标深度拉力、浮力/重力、层切换滞回（偏小 = 更慢更柔） */
const FRUIT_SOUP_DEPTH_TARGET_PULL = 0.62;
/** 配额目标深度每秒向 desired 靠拢的速度 */
const FRUIT_SOUP_DEPTH_TARGET_LERP = 0.32;
const FRUIT_SOUP_DEPTH_BUOYANCY = 0.11;
const FRUIT_SOUP_DEPTH_GRAVITY = 0.09;
const FRUIT_SOUP_DEPTH_COLLISION_PUSH = 1.25;
const FRUIT_SOUP_DEPTH_DAMPING = 6.2;
const FRUIT_SOUP_DEPTH_MAX_SPEED = 0.18;
const FRUIT_SOUP_DEPTH_SURFACE_ENTER = 0.66;
const FRUIT_SOUP_DEPTH_SUBMERGE_ENTER = 0.3;
const FRUIT_SOUP_DEPTH_COLLISION_DIST = 118;
/**
 * 轻盈疏朗三层配额：同屏约 15~18 颗饱满大果浮于水面（露出清晰流动水面）
 * + ~14~18 颗水下/半浸水果透过清透汤面清晰可见，彻底恢复丰富的上下多层立体纵深感！
 */
const MAX_SIMULTANEOUS_BOWL_VISIBLE = 36;
const SURFACE_FILL_TARGET_COUNT = 16;
const SURFACE_FILL_TARGET_RATIO = 0.48;
const SURFACE_FILL_TARGET_MAX = 18;
/** 保障丰富的水下水果层（占当前可见果 ~48%，上限 16 颗），水底绝不空荡 */
const SURFACE_FILL_MIN_SUBMERGED = 16;
const SURFACE_FILL_GRID_COLS = 5;
const SURFACE_FILL_GRID_ROWS = 4;
const HIDDEN_RESERVE_REBALANCE_RATIO = 0.55;
const HIDDEN_RESERVE_REBALANCE_MIN_VISIBLE = 30;
const HIDDEN_RESERVE_REBALANCE_MAX_BATCH = 8;
const BOWL_FRUIT_SCALE_MIN = 1.42;
const BOWL_FRUIT_SCALE_MAX = 1.52;
const HIDDEN_RESERVE_ALPHA = 0;
/** 极克制汤面罩层加成：绝不把水下食材糊成暗泥，确保底层与中层半浸水果一眼认清 */
const SOUP_OVERLAY_WASH_ALPHA_BOOST = 0.0;
const SOUP_OVERLAY_TEXTURE_ALPHA_BOOST = 0.0;
const SOUP_DEPTH_VEIL_ALPHA_BOOST = 0.0;
const TAP_SOUP_RIPPLE_MAX = 12;
/**
 * 5 档真实食材体量阶梯（让碗内呈现鲜明的大/中/小视觉节奏，同时最小果仍保持 >=46pt 舒适可点区）：
 * - Tier 1 巨无霸主角大果 (1.32~1.48)：西瓜、榴莲、菠萝、蜜瓜、哈密瓜、椰青、木瓜、火龙果、芒果、西柚
 * - Tier 2 饱满中大果 (1.16~1.22)：苹果、雪梨、牛油果、香蕉、桃子、石榴、橙子、油桃、柿子、番石榴、杨桃、黄瓜、银耳、藕片
 * - Tier 3 标准中果 (1.00~1.08)：猕猴桃、柠檬、山竹、莲雾、砂糖橘、百香果、无花果、杏、李子、青柠等
 * - Tier 4 精致浆果/小块 (0.78~0.90)：草莓、荔枝、车厘子、圣女果、葡萄、黑莓、树莓、蓝莓、冰块等（西瓜直径约蓝莓 1.9 倍）
 * - Tier 5 迷你小料 (0.72~0.76)：珍珠、爆爆珠、红豆、西米、兰香子、巧克力豆等
 */
const BOWL_FRUIT_SIZE_MULTIPLIER: Partial<Record<FruitId, number>> = {
  // Tier 1: Hero Large (1.32 ~ 1.48)
  watermelon: 1.48,
  durian: 1.44,
  pineapple: 1.4,
  cantaloupe: 1.38,
  honeydew: 1.38,
  yangjiaomi_melon: 1.36,
  young_coconut: 1.36,
  papaya: 1.34,
  dragonfruit: 1.34,
  mango: 1.34,
  grapefruit: 1.32,
  yellow_dragonfruit: 1.38,
  belgian_waffle: 1.38,
  taiyaki: 1.36,
  dorayaki: 1.34,
  shine_muscat: 1.34,

  // Tier 2: Medium-Large (1.16 ~ 1.24)
  apple: 1.22,
  pear: 1.22,
  avocado: 1.22,
  banana: 1.22,
  peach: 1.2,
  pomegranate: 1.2,
  snow_fungus: 1.2,
  orange: 1.18,
  nectarine: 1.18,
  persimmon: 1.18,
  guava: 1.18,
  starfruit: 1.18,
  cucumber: 1.16,
  lotus_root: 1.16,
  blood_orange: 1.24,
  sugar_apple: 1.22,
  mango_crepe: 1.22,
  glazed_donut: 1.20,
  matcha_roll: 1.18,

  // Tier 3: Standard Medium (1.00 ~ 1.12)
  kiwi: 1.08,
  lemon: 1.06,
  mangosteen: 1.06,
  wax_apple: 1.06,
  mandarin: 1.04,
  passionfruit: 1.04,
  fig: 1.04,
  pudding_cube: 1.04,
  pumpkin_cube: 1.04,
  sweet_potato: 1.04,
  apricot: 1.02,
  plum: 1.02,
  radish_heart: 1.02,
  lime: 1.0,
  taro_dice: 1.0,
  grass_jelly: 1.0,
  golden_kiwi: 1.10,
  rambutan: 1.08,
  black_plum: 1.06,
  strawberry_daifuku: 1.08,
  creme_brulee: 1.10,

  // Tier 4: Petite Berries & Bite-size (0.78 ~ 0.94)
  white_strawberry: 0.94,
  macaron: 0.92,
  bear_cookie: 0.92,
  finger_lime: 0.88,
  jabuticaba: 0.86,
  strawberry: 0.9,
  lychee: 0.88,
  lily_bulb: 0.88,
  cherry_tomato: 0.86,
  grape: 0.86,
  grape_green: 0.86,
  red_date: 0.86,
  water_chestnut: 0.86,
  chestnut: 0.86,
  peach_gum: 0.86,
  marshmallow: 0.86,
  cherry: 0.84,
  hawthorn: 0.84,
  bayberry: 0.84,
  kumquat: 0.84,
  longan: 0.84,
  sour_plum: 0.84,
  emblic: 0.84,
  walnut_piece: 0.84,
  taro_ball: 0.84,
  blackberry: 0.82,
  mulberry: 0.82,
  dried_longan: 0.82,
  mini_mochi: 0.82,
  coconut_jelly: 0.82,
  crystal_jelly: 0.82,
  mint: 0.82,
  ice_cube: 0.76,
  raspberry: 0.8,
  gooseberry: 0.8,
  almond_slice: 0.8,
  blueberry: 0.78,
  cranberry: 0.78,
  blackcurrant: 0.78,
  peanut: 0.78,
  foxnut: 0.78,
  lotus_seed: 0.78,

  // Tier 5: Mini Toppings (0.72 ~ 0.76)
  cookie_crumb: 0.76,
  pop_boba: 0.75,
  boba_pearl: 0.74,
  red_bean: 0.74,
  black_rice: 0.74,
  chocolate_chip: 0.74,
  oat_flake: 0.74,
  osmanthus: 0.74,
  sago: 0.72,
  basil_seed: 0.72,
};

/** 与开局 5 格一致的左右留白与槽间距（用于固定「基准槽宽高」） */
const BUFFER_STRIP_PAD = 10;
const BUFFER_STRIP_GAP_BASE = 6;
const ORDER_PROGRESS_TICK_COUNT = 6;
const ORDER_PROGRESS_TRACK_W = 520;
const ORDER_PROGRESS_TRACK_H = 56;
const ORDER_PROGRESS_BADGE_SIZE = 74;
const ORDER_PROGRESS_BADGE_GAP = 16;

function orderProgressRootX(logicWidth: number): number {
  return Math.round((logicWidth - (ORDER_PROGRESS_TRACK_W + ORDER_PROGRESS_BADGE_GAP + ORDER_PROGRESS_BADGE_SIZE)) / 2);
}

function bufferStripBaseSlotSize(logicWidth: number): { pad: number; slotW: number; slotH: number } {
  const n0 = BUFFER_SLOTS_INITIAL;
  const slotW = Math.floor(
    (logicWidth - 2 * BUFFER_STRIP_PAD - (n0 - 1) * BUFFER_STRIP_GAP_BASE) / n0,
  );
  const slotH = Math.round(slotW * BUFFER_SLOT_HEIGHT_RATIO);
  return { pad: BUFFER_STRIP_PAD, slotW, slotH };
}

/** 菜碟始终排在可用横向空间内；加格时缩短单个盘子，保持正间距，避免互相叠住。 */
function computeBufferStripLayout(activeCount: number, logicWidth: number) {
  const n = Math.max(1, Math.min(activeCount, BUFFER_SLOTS_MAX));
  const { pad, slotW: baseW, slotH: baseH } = bufferStripBaseSlotSize(logicWidth);
  const space = logicWidth - 2 * pad;

  let slotW: number;
  let slotH: number;
  let gap: number;

  if (n <= 1) {
    slotW = Math.min(baseW, space);
    slotH = Math.round(slotW * BUFFER_SLOT_HEIGHT_RATIO);
    gap = 0;
  } else {
    gap = BUFFER_STRIP_GAP_BASE;
    slotW = Math.floor((space - (n - 1) * gap) / n);
    slotH = n <= BUFFER_SLOTS_INITIAL ? baseH : Math.round(slotW * BUFFER_SLOT_HEIGHT_RATIO);
  }

  const totalW = n * slotW + (n - 1) * gap;
  const startX = Math.round((logicWidth - totalW) / 2);
  const cornerR = Math.max(5, Math.round(7 * (slotW / 58)));
  return { n, slotW, slotH, gap, startX, cornerR };
}

type PlateIdx = 0 | 1 | 2 | 3;

type FlowSprite = PIXI.Sprite & {
  flowBaseAlpha?: number;
  flowBaseScale?: number;
  flowSpeed?: number;
  flowFlipX?: number;
  flowFlipY?: number;
};

type SoupSurfaceSprite = PIXI.Sprite & {
  flowBaseRotation?: number;
  flowBaseScaleX?: number;
  flowBaseScaleY?: number;
  flowSpeed?: number;
};

type SoupLightStreak = PIXI.Graphics & {
  baseX?: number;
  baseY?: number;
  baseRot?: number;
  baseAlpha?: number;
  driftX?: number;
  driftY?: number;
  phase?: number;
  spin?: number;
};

type SoupDisplacementSprite = PIXI.Sprite & {
  flowVX?: number;
  flowVY?: number;
};

type SoupBubble = PIXI.Graphics & {
  baseX?: number;
  baseY?: number;
  radius?: number;
  phase?: number;
  driftX?: number;
  driftY?: number;
  baseAlpha?: number;
};

type SoupRollPatch = PIXI.Graphics & {
  baseX?: number;
  baseY?: number;
  baseRot?: number;
  baseScaleX?: number;
  baseScaleY?: number;
  baseAlpha?: number;
  driftX?: number;
  driftY?: number;
  phase?: number;
  spin?: number;
};

type SoupTapRipple = PIXI.Graphics & {
  elapsedSec?: number;
  delaySec?: number;
  durationSec?: number;
  baseRx?: number;
  baseRy?: number;
  baseAlpha?: number;
  color?: number;
  lineWidth?: number;
  spin?: number;
};

type ShuffleStirPlan = {
  fromDepth: number;
  toDepth: number;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  depthStagger: number;
};

/** 四枚圆盘（左起两单 + 两格解锁）圆心 X，与 ORDER_PLATE_RADIUS=80/82 严格对齐、零横向挤压 */
function computeOrderPlateCenters(logicWidth: number): [number, number, number, number] {
  const radii = [80, 80, 82, 82] as const;
  const gap = 12;
  const xc: number[] = [];
  let c = radii[0];
  xc.push(c);
  for (let i = 1; i < 4; i += 1) {
    c += radii[i - 1] + gap + radii[i];
    xc.push(c);
  }
  const leftEdge = xc[0]! - radii[0];
  const rightEdge = xc[3]! + radii[3];
  const span = rightEdge - leftEdge;
  const offset = (logicWidth - span) / 2 - leftEdge;
  return [
    xc[0]! + offset,
    xc[1]! + offset,
    xc[2]! + offset,
    xc[3]! + offset,
  ];
}

const TOOL_SLOT_XS = [132, 375, 618] as const;
const TOOL_SLOT_Y = () => Game.logicHeight - 118;

/** 碗口整体相对原比例再上移（像素），与底栏三钮拉开 */
const BOWL_CENTER_Y_SHIFT = -80;
const TOOL_LABELS = ['加菜碟', '移除', '打乱'] as const;
const TOOL_FALLBACK_COLORS = [0xd85e4d, 0xde6b3f, 0x73ac4a] as const;

/** 底部三钮较长边在逻辑坐标下的目标长度（与暖木瓷碟手绘方形钮黄金比例对齐） */
function toolButtonDisplayTarget(): number {
  return Math.round(Game.logicWidth * 0.208);
}

interface OrderBubbleView {
  container: PIXI.Container;
  /** 手绘水彩订单气泡柔和底影 */
  bubbleShadow: PIXI.Sprite;
  /** 手绘水彩订单气泡主体（常规奶油瓷 / 差1颗暖金高光态） */
  bubbleSprite: PIXI.Sprite;
  /** 未加载完成时的矢量兜底背景 */
  iconBg: PIXI.Graphics;
  /** 未加载完成时的矢量兜底小三角 */
  tailBg: PIXI.Graphics;
  /** 订单水果/菜品高清缩略图 */
  iconSprite: PIXI.Sprite;
  /** 无下一单 / 未加载时用 */
  iconPlaceholder: PIXI.Text;
  countText: PIXI.Text;
}

function shuffle<T>(items: T[]): T[] {
  const next = items.slice();
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }
  return next;
}

export class BowlScene implements Scene {
  readonly name: string;
  readonly container = new PIXI.Container();
  private readonly isWorldPotMode: boolean;
  private activeContainerShape: BowlContainerShape = 'circle';
  private activeWorldCtx: WorldPotRoundContext | null = null;
  private readonly worldFlavorCtrl = new WorldFlavorMechanicController();
  private readonly worldVictoryOverlay = new WorldPotVictoryOverlay();
  private readonly worldTicketRefillOverlay = new WorldTicketRefillOverlay();

  private readonly failSettlementOverlay = new BowlFailSettlementOverlay(Game.logicWidth, Game.logicHeight);
  private readonly badgeUnlockOverlay = new BowlBadgeUnlockOverlay(Game.logicWidth, Game.logicHeight);
  private readonly reviveOverlay = new BowlReviveOverlay(Game.logicWidth, Game.logicHeight);
  private readonly levelClearOverlay = new BowlLevelClearOverlay(Game.logicWidth, Game.logicHeight);
  private readonly settingsOverlay: SettingsPauseOverlay;
  private readonly tutorialOverlay = new BowlTutorialOverlay(Game.logicWidth, Game.logicHeight);
  private readonly mechanicIntroOverlay = new BowlMechanicIntroOverlay(Game.logicWidth, Game.logicHeight);
  /** 待进游戏前依次弹出的「机制说明」队列（每弹一项确认后弹下一项） */
  private pendingMechanicIntros: MechanicIntroKind[] = [];
  /**
   * 第一关引导：分两个阶段
   * - 'order'：先指首单气泡，告诉玩家任务（点击任意处继续）；
   * - 'fruit'：依次指引点击对应水果，直至本单完成。
   */
  private tutorialActive = false;
  private tutorialStep: 'order' | 'fruit' | 'orderPlates' | null = null;
  private tutorialTargetFruit: FruitItem | null = null;
  /** 引导期间锁定的目标订单盘索引，用于在交付完成时判断是否结束引导 */
  private tutorialPlateIdx: PlateIdx | null = null;
  private readonly bowlCenter = new PIXI.Point(
    Game.logicWidth / 2,
    Game.logicHeight * 0.66 + BOWL_CENTER_Y_SHIFT,
  );
  /** 顶部进度条下方与底部三钮上方之间的净空高度（用于自动放大并居中对齐目标大碗比例） */
  private bowlAvailHeight = 820;
  /** 与贴图横向溢屏放大后的可视碗口大致一致 */
  private readonly bowlRadiusX = 418;
  private readonly bowlRadiusY = 398;
  private readonly fruitLayer = new PIXI.Container();
  private readonly submergedFruitLayer = new PIXI.Container();
  /** 深汤与中层半浸食材之间的柔和半透液层 #1 */
  private readonly deepBrothGlazeLayer = new PIXI.Container();
  private readonly deepBrothGlaze = new PIXI.Graphics();
  /** 中层半浸食材（半个在水里、半个露水面，与底层和顶层构成真实三层堆叠） */
  private readonly midFruitLayer = new PIXI.Container();
  private readonly surfaceFruitLayer = new PIXI.Container();
  private readonly flyingFruitLayer = new PIXI.Container();
  private readonly bowlVfxLayer = new BowlVfxLayer();
  private readonly uiVfxLayer = new BowlVfxLayer();
  private readonly soupOverlayLayer = new PIXI.Container();
  private readonly soupDetailLayer = new PIXI.Container();
  private readonly soupDepthVeilLayer = new PIXI.Container();
  private readonly soupDepthVeil = new PIXI.Graphics();
  private readonly soupRollLayer = new PIXI.Container();
  private readonly soupShimmerLayer = new PIXI.Container();
  private readonly soupEdgeWave = new PIXI.Graphics();
  private readonly soupRippleLayer = new PIXI.Container();
  private readonly soupTapRippleLayer = new PIXI.Container();
  private readonly soupBubbleLayer = new PIXI.Container();
  private readonly soupEdgeBubbleLayer = new PIXI.Container();
  private readonly soupFlowLayer = new PIXI.Container();
  private readonly soupSurfaceOverlaySprite = new PIXI.Sprite(PIXI.Texture.EMPTY);
  private readonly soupFlowSprites: PIXI.Sprite[] = [];
  private readonly soupLightStreakItems: SoupLightStreak[] = [];
  private readonly soupRollItems: SoupRollPatch[] = [];
  private readonly soupBubbleItems: SoupBubble[] = [];
  private readonly soupEdgeBubbleItems: SoupBubble[] = [];
  private readonly soupDetailItems: PIXI.Container[] = [];
  private readonly soupTapRippleItems: SoupTapRipple[] = [];
  private readonly soupDisplacementSprite = new PIXI.Sprite(PIXI.Texture.EMPTY) as SoupDisplacementSprite;
  private soupDisplacementFilter: PIXI.DisplacementFilter | null = null;
  private submergedDisplacementFilter: PIXI.DisplacementFilter | null = null;
  private soupWaterFilter: BowlSoupWaterFilter | null = null;
  private submergedWaterFilter: BowlSoupWaterFilter | null = null;
  private readonly bowlWaterlineFxLayer = new BowlWaterlineFxLayer();
  private readonly liquidFlow = new BowlLiquidFlowController();
  private readonly bowlContentMask = new PIXI.Graphics();
  private soupRippleTime = 0;
  private soupDisturbanceSec = 0;
  private soupEdgeWaveBoostSec = 0;
  private ambientWaterlineAccumSec = 0;
  private ambientSimmerAccumSec = 0;
  private currentSoupKey: BowlSoupKey = DEFAULT_BOWL_SOUP_KEY;
  /** 碗内叠放顺序（自下而上）：水晶碗沿 → 汤 → 程序兜底汤 */
  private readonly bowlStack = new PIXI.Container();
  private readonly bowlStarAura = new CosmeticStarAura();
  private readonly plateOrderRefPoint = new PIXI.Point(98, Game.safeTop + 150);
  private readonly orderProgressRoot = new PIXI.Container();
  private readonly orderProgressTrack = new PIXI.Graphics();
  private readonly orderProgressFill = new PIXI.Graphics();
  private readonly orderProgressTrackSprite = new PIXI.Sprite(PIXI.Texture.EMPTY);
  private readonly orderProgressFillSprite = new PIXI.Sprite(PIXI.Texture.EMPTY);
  private readonly orderProgressFillMask = new PIXI.Graphics();
  private readonly orderProgressBadgeFrameSprite = new PIXI.Sprite(PIXI.Texture.EMPTY);
  private readonly orderProgressTicks: PIXI.Graphics[] = [];
  private readonly orderProgressBadgeRoot = new PIXI.Container();
  private readonly orderProgressText = new PIXI.Text('', {
    fontFamily: STORYBOOK_FONT_FAMILY,
    fontSize: 18.5,
    fill: 0x4d250d,
    fontWeight: '900',
    stroke: 0xfffaf0,
    strokeThickness: 4.5,
    lineJoin: 'round',
  });
  private readonly orderViews: OrderBubbleView[] = [];
  /** 底部暂存槽：子节点 [背景, 水果挂载点] */
  private readonly slotStripHolders: PIXI.Container[] = [];
  /** 与 slotStripHolders 一一对应，水果 parent 到此节点（中心对齐槽） */
  private readonly bufferSlotAnchors: PIXI.Container[] = [];
  /** 暂存槽内的水果；与关卡 bufferSize 等长 */
  private bufferSlots: (FruitItem | null)[] = [];
  /** 水果飞向暂存槽期间先预占槽位，避免快速点击把多颗水果分配到同一槽 */
  private readonly pendingBufferSlotIndexes = new Set<number>();
  private bufferFlightBusy = false;
  /** 订单圆盘：用于贴图替换 */
  private readonly plateVisualHolders: Array<{
    holder: PIXI.Container;
    radius: number;
    locked: boolean;
    iconLayer: PIXI.Container;
  }> = [];
  /** 旧版全局图标层保留为空；盘上图标实际挂在各 plate holder 内，避免新解锁盘被遮挡 */
  private readonly plateIconLayer = new PIXI.Container();
  /** 与 createPlate 圆心 X 一致，用于订单气泡、盘上收集图标；四枚盘整体居中 */
  private orderPlateCenterX: [number, number, number, number] = [0, 0, 0, 0];
  /** 与 createPlate(…, panelTop+118, …) 圆心 Y 一致 */
  private orderPlateRowY = 0;

  /** 底部菜碟行 Y（逻辑坐标） */
  private bufferStripRowY = 0;
  /** 第三只圆盘（原「解锁」位）上的锁提示，复活后隐藏 */
  private thirdPlateLockDecor!: PIXI.Container;
  private fourthPlateLockDecor!: PIXI.Container;

  private fruits: FruitItem[] = [];
  private hiddenReserveFruits: FruitItem[] = [];
  /** 并行订单：广告/复活可逐步解锁更多订单入口 */
  private parallelPlateCount: 2 | 3 | 4 = 2;
  /** 订单盘飞行动画中的预占进度，防止快速点击把同一订单投超 */
  private pendingOrderPlateCounts: [number, number, number, number] = [0, 0, 0, 0];
  private parallelOrders: [
    { fruitId: FruitId; progress: number } | null,
    { fruitId: FruitId; progress: number } | null,
    { fruitId: FruitId; progress: number } | null,
    { fruitId: FruitId; progress: number } | null,
  ] = [null, null, null, null];
  private remainingCounts = {} as Record<FruitId, number>;
  private loaded = false;
  /** 当前关卡：订单目标数、暂存槽位数、可出现水果种类 */
  private levelDef!: BowlLevelDef;
  private activeMasterChallenge: MasterChallengeLevelDef | null = null;
  private levelFruitIds: FruitId[] = [];
  /** 可进入订单的食材；冰块/干扰物只生成在碗里，不进入订单池。 */
  private orderFruitIds: FruitId[] = [];
  /** 每个订单需要的个数（来自关卡 orderTarget） */
  private orderSize = 3;
  /** 当前可用菜碟槽数 5～7 */
  private bufferSize = BUFFER_SLOTS_INITIAL;
  private driftAccumSec = 0;
  /** Shuffle 后短暂锁住上下层互换结果，增强搅拌反馈 */
  private shuffleDepthSwapSec = 0;
  /** 搅拌动画：每颗水果的起止深度与位移，用缓动驱动而非瞬间换位 */
  private readonly shuffleStirPlans = new Map<FruitItem, ShuffleStirPlan>();
  /** Shuffle 后让冰块先沉底，再逐步浮回上层 */
  private shuffleIceResurfaceSec = 0;
  /** 本关仍需完成的订单数（每完成一盘 xN 订单 −1） */
  private ordersRemaining = 0;
  private totalOrdersForProgress = 0;
  private hasShownClearForRound = false;
  /** 本关开始时间戳（毫秒），通关 / 失败时计算时长上报 analytics */
  private roundStartTs = 0;
  /** 正在执行「满盘庆贺 → 退场 → 新盘入座」单盘动画的盘位集合（仅锁对应单盘，绝不阻塞全锅连续点击！） */
  private readonly transitioningPlates = new Set<PlateIdx>();
  /** 仍处于旧盘退场中、尚未派发新订单的盘位集合（防止满槽瞬间误判失败） */
  private readonly awaitingRefillPlates = new Set<PlateIdx>();
  private readonly activePlateTransitionCleanups = new Map<PlateIdx, () => void>();
  private currentTheme: BowlThemeDef = getBowlTheme(DEFAULT_BOWL_THEME_KEY);
  private readonly themeBg = new PIXI.Graphics();
  private readonly themeBackdropSprite = new PIXI.Sprite(PIXI.Texture.EMPTY);
  private readonly themeHeaderDecor = new PIXI.Graphics();
  private readonly themeBoard = new PIXI.Graphics();
  private hudPillBg!: PIXI.Graphics;
  private readonly hudTitlePlaqueSprite = new PIXI.Sprite(PIXI.Texture.EMPTY);
  private hudLevelText!: PIXI.Text;
  /** 餐盖图标，与参考图一致放在关卡与剩余订单数之间 */
  private hudCloche = new PIXI.Container();
  private hudRemainderText!: PIXI.Text;
  private readonly levelPassRateHintRoot = new PIXI.Container();
  private levelPassRateHintTimer: ReturnType<typeof setTimeout> | null = null;

  /** 底部三工具槽（手绘暖木瓷碟按钮 + 清晰中文木牌标 + 单一智能角标） */
  private readonly toolSlots: PIXI.Container[] = [];
  private readonly toolInventoryBadges: PIXI.Container[] = [];
  private readonly toolInventoryBadgeBgs: PIXI.Graphics[] = [];
  private readonly toolInventoryBadgeTexts: PIXI.Text[] = [];

  /**
   * 暂存盘全满（占用 === bufferSize）时进入"紧迫态"：
   *   - 每个菜碟槽单独红色圆角描边 + 外圈柔光，整排同步「呼吸」缩放提醒
   *   - 底部"加菜碟 / 移除"按钮自身脉冲 + 救场气泡
   *   - 警告音节奏重播
   * 任意一格变空立即退出。`tutorialActive` 期间一律不触发，避免抢戏。
   */
  private bufferPanicActive = false;
  private bufferPanicElapsedSec = 0;
  private bufferPanicNextSfxAt = 0;
  private bufferPanicSfxCount = 0;
  private readonly bufferPanicFxLayer = new PIXI.Container();
  /** 每槽一组：复制菜碟 sprite 并染红放在原盘后方，用贴图 alpha 轮廓生成真实盘形描边 */
  private readonly bufferPanicSlotRings: Array<{
    root: PIXI.Container;
    glow: PIXI.Sprite;
    edge: PIXI.Sprite;
    plateSprite: PIXI.Sprite | null;
    fruitAnchor: PIXI.Container | null;
    baseScaleX: number;
    baseScaleY: number;
    anchorBaseScaleX: number;
    anchorBaseScaleY: number;
  }> = [];
  /** 与 toolSlots 同长度；仅 0=加菜碟、1=移除 启用，2=打乱保持 null */
  private readonly toolPanicHints: Array<{
    halo: PIXI.Graphics;
    bubble: PIXI.Container;
    bubbleBaseY: number;
    slotBaseScale: number;
  } | null> = [null, null, null];

  /** 底栏三钮说明弹层（剪贴板式面板雪碧图） */
  private readonly toolHelpOverlay = new PIXI.Container();
  private unlockPlateConfirmOverlay: PIXI.Container | null = null;
  /** L4+ 暂存槽达 4/5 危急态时的零暗幕快捷解锁决策浮条（8s 自动淡出，每日最多 1 次） */
  private quickUnlockBarRoot: PIXI.Container | null = null;
  private quickUnlockBarRemainSec = 0;
  private quickUnlockBarShownThisRound = false;
  private readonly toolHelpPanelRoot = new PIXI.Container();
  private readonly toolHelpSprite = new PIXI.Sprite();
  private readonly toolHelpCloseBtn = new PIXI.Container();
  private readonly toolHelpFreeBtn = new PIXI.Sprite();
  private readonly toolHelpInventoryBtn = new PIXI.Container();
  private readonly toolHelpInventoryText = new PIXI.Text('', {
    fontFamily: STORYBOOK_FONT_FAMILY,
    fontSize: 30,
    fill: 0xfffef8,
    fontWeight: '900',
    stroke: 0x154f85,
    strokeThickness: 5.5,
    lineJoin: 'round',
  });
  /** 仅在 Shuffle 面板叠加的「冻果可解冻」补充说明（图片面板已烘焙文案，这里小字补丁） */
  private readonly toolHelpExtraNote = new PIXI.Text('', {
    fontSize: 22,
    fill: 0xfff7d6,
    fontWeight: '700',
    stroke: 0x2a1a08,
    strokeThickness: 4,
    align: 'center',
    wordWrap: true,
    wordWrapWidth: Game.logicWidth * 0.78,
  });
  private pendingToolIndex: number | null = null;
  private rewardedAdBusy = false;

  private readonly settingsBtnRoot = new PIXI.Container();
  private readonly coinBar = new CoinBar();
  private readonly gmClearBtnRoot = new PIXI.Container();

  private readonly soupSprite = new PIXI.Sprite(PIXI.Texture.EMPTY);
  private readonly rimSprite = new PIXI.Sprite(PIXI.Texture.EMPTY);
  private readonly soupInnerRimShadow = new PIXI.Graphics();
  private readonly soupProcedural = new PIXI.Container();
  private bowlShadowLayer!: PIXI.Graphics;
  private bowlOuterLayer!: PIXI.Graphics;
  private idleOrderHintSec = 0;
  private orderComboCount = 0;
  private lastOrderCompleteAtMs = 0;
  private texturePreloadPromise: Promise<void> | null = null;
  private returningHome = false;
  private roundEntranceTicker: (() => void) | null = null;

  constructor(sceneName: 'bowl' | 'world_pot' = 'bowl') {
    this.name = sceneName;
    this.isWorldPotMode = sceneName === 'world_pot';
    this.settingsOverlay = new SettingsPauseOverlay(Game.logicWidth, Game.logicHeight, {
      onReplay: () => {
        this.hideToolHelpPanel();
        if (this.isWorldPotMode && this.activeWorldCtx) {
          this.launchAnotherWorldPotWithTicket(
            this.activeWorldCtx.country.id,
            this.activeWorldCtx.stage.stageNumber,
            'pause_replay',
            () => {
              this.fruitLayer.eventMode = 'static';
            },
          );
          return;
        }
        resetBowlClearStreak();
        this.fruitLayer.eventMode = 'static';
        this.startRound();
      },
      onHome: () => {
        this.hideToolHelpPanel();
        this.fruitLayer.eventMode = 'static';
        this.navigateToHome();
      },
      onContinue: () => {
        this.hideToolHelpPanel();
        this.fruitLayer.eventMode = 'static';
        this.evaluateBufferPanicState();
      },
    });
    this.buildScene();
    if (!this.isWorldPotMode) {
      // 构造时的预热失败不致命：onEnter 时还会再 ensureTexturesPreloaded 一次，
      // 这里 warn 即可，避免日志面板被 Error 栈刷爆。
      void this.ensureTexturesPreloaded().catch((err) => {
        console.warn('[BowlScene] preload textures failed (will retry on enter):', err?.errMsg || err);
      });
    }
  }

  private getIngredientConfig(id: FruitId): FruitConfig {
    return this.activeWorldCtx?.dishConfigMap.get(id) ?? FRUIT_MAP[id];
  }

  /** 需暂停操作与计时的顶层弹层（不含暂停设置内的 continue 状态） */
  private isBowlInteractionBlocked(): boolean {
    return (
      this.failSettlementOverlay.visible ||
      this.badgeUnlockOverlay.visible ||
      this.reviveOverlay.visible ||
      this.levelClearOverlay.visible ||
      this.worldVictoryOverlay.visible ||
      this.worldTicketRefillOverlay.visible ||
      this.settingsOverlay.visible ||
      this.mechanicIntroOverlay.visible ||
      Boolean(this.unlockPlateConfirmOverlay)
    );
  }

  onEnter(): void {
    this.returningHome = false;
    this.worldVictoryOverlay.hide();
    this.worldTicketRefillOverlay.close();
    warmupRewardedAd();
    void preloadStorybookModalBoardsV2();
    this.syncGmButtonVisibility();
    if (!this.loaded) {
      this.ensureTexturesPreloaded()
        .then(() => {
          this.startRound();
        })
        .catch((err) => {
          console.error('Failed to enter bowl scene', err);
        });
      return;
    }

    this.ensureTexturesForLevel(getBowlLevelIndex())
      .then(() => {
        this.startRound();
      })
      .catch((err) => {
        console.error('Failed to load bowl level textures', err);
      });
  }

  onExit(): void {
    this.cancelAllPlateTransitions();
    this.worldFlavorCtrl.clear();
    this.worldVictoryOverlay.hide();
    this.worldTicketRefillOverlay.close();
    if (this.isWorldPotMode) {
      this.activeWorldCtx = null;
    } else {
      setPendingMasterTourOverride(false);
    }
  }

  /** 主线 / 大师巡回是否处于新器皿（日式方木盒 / 抹茶×草莓鸳鸯双拼碗）模式 */
  private isMainCustomContainer(): boolean {
    return (
      !this.activeWorldCtx
      && (this.activeContainerShape === 'rounded_square' || this.activeContainerShape === 'dual_split')
    );
  }

  /** 当前是否应进入大师巡回赛（已通全主线，或老玩家从首页快捷木牌主动进入） */
  private isUsingMasterMode(): boolean {
    return isMasterTourUnlocked() || isPendingMasterTourOverride();
  }

  private cancelAllPlateTransitions(): void {
    const cleanups = Array.from(this.activePlateTransitionCleanups.values());
    this.activePlateTransitionCleanups.clear();
    for (const cleanup of cleanups) {
      cleanup();
    }
    this.transitioningPlates.clear();
    this.awaitingRefillPlates.clear();
  }

  prepare(): Promise<void> {
    if (this.isWorldPotMode) {
      return this.ensureTexturesPreloaded().then(() => this.ensureWorldTexturesForPending());
    }
    return this.ensureTexturesPreloaded();
  }

  /** 安全返回主城（或吃遍世界地图）：若由纯新号冷启直进第 1 关，先确保主城纹理准备完毕再切场 */
  private navigateToHome(): void {
    if (this.returningHome) return;
    this.hideUnlockPlateConfirmOverlay();
    this.hideQuickUnlockBar();
    this.returningHome = true;
    if (this.isWorldPotMode) {
      void SceneManager.prepare('world_food_map')
        .catch((err) => {
          console.warn('[BowlScene] prepare world_food_map before switch failed', err);
        })
        .finally(() => {
          this.returningHome = false;
          SceneManager.switchTo('world_food_map');
        });
      return;
    }
    const leavingLevel = this.levelDef?.levelNumber ?? 1;
    void SceneManager.prepare('home')
      .catch((err) => {
        console.warn('[BowlScene] prepare home before switch failed', err);
      })
      .finally(() => {
        this.returningHome = false;
        SceneManager.switchTo('home');
        void tryShowGentleInterstitial({
          scene: 'bowl_back_home',
          extra: { level_id: leavingLevel },
        });
      });
  }

  private ensureTexturesPreloaded(): Promise<void> {
    if (!this.texturePreloadPromise) {
      this.texturePreloadPromise = this.preloadTextures()
        .then(() => {
          this.loaded = true;
        })
        .catch((err) => {
          this.texturePreloadPromise = null;
          throw err;
        });
    }
    return this.texturePreloadPromise;
  }

  update(dt: number): void {
    if (this.isBowlInteractionBlocked()) {
      return;
    }
    this.driftAccumSec += dt;
    const driftPulse = this.driftAccumSec >= FRUIT_DRIFT_PULSE_SEC;
    if (driftPulse) {
      this.driftAccumSec = 0;
    }
    const wasShuffling = this.shuffleDepthSwapSec > 0;
    this.shuffleDepthSwapSec = Math.max(0, this.shuffleDepthSwapSec - dt);
    if (wasShuffling && this.shuffleDepthSwapSec <= 0) {
      this.shuffleStirPlans.clear();
    }
    this.shuffleIceResurfaceSec = Math.max(0, this.shuffleIceResurfaceSec - dt);
    this.updateSoupAnimation(dt);

    const now = Date.now();
    const { hx, hy } = this.getFruitSoupHalfExtents();
    const shuffleProgress =
      this.shuffleDepthSwapSec > 0 ? 1 - this.shuffleDepthSwapSec / SHUFFLE_DEPTH_SWAP_SEC : 0;

    // 1. 收集当前在碗内可交互的水果，送入 60fps 真 2D 刚体流体求解器（自由 360° 朝向 + 碰撞推挤 + 切向旋转力矩）
    const activeFruits: FruitItem[] = [];
    const physicsBodies: BowlPhysicsBody[] = [];
    for (const fruit of this.fruits) {
      if (fruit.phase !== 'bowl' || fruit.picked) {
        continue;
      }
      if (fruit.hiddenReserve) {
        const bob = Math.sin(now * FRUIT_BOB_SPEED + fruit.bobSeed);
        fruit.display.y = bob * 1.2;
        fruit.zIndex = Math.round(-10000 + fruit.y + fruit.depthJitter * 1000);
        continue;
      }
      activeFruits.push(fruit);
      physicsBodies.push({
        x: fruit.x,
        y: fruit.y,
        velocityX: fruit.velocityX,
        velocityY: fruit.velocityY,
        rotation: fruit.rotation,
        angularVel: fruit.angularVel,
        bobSeed: fruit.bobSeed,
        soupDepth: fruit.soupDepth,
        soupDepthVel: fruit.soupDepthVel,
        fruitId: fruit.fruitId,
        layerIndex:
          fruit.parent === this.surfaceFruitLayer
            ? 2
            : fruit.parent === this.midFruitLayer
              ? 1
              : 0,
        isSurface: fruit.parent === this.surfaceFruitLayer,
        radius: this.getFruitCollisionRadius(fruit),
        elongated: isElongatedBowlFruit(fruit.fruitId),
        containerZone: fruit.containerZone,
      });
    }

    stepBowlFluidRigidPhysics(physicsBodies, {
      centerX: this.bowlCenter.x,
      centerY: this.bowlCenter.y,
      ellipseHx: hx,
      ellipseHy: hy,
      rimClearance: FRUIT_BOWL_RIM_CLEARANCE,
      timeSec: this.soupRippleTime,
      dtSec: dt,
      isShuffling: this.shuffleDepthSwapSec > 0,
      shuffleProgress,
      containerShape: this.activeContainerShape,
    });
    if (this.worldFlavorCtrl.hasActiveMechanics()) {
      this.worldFlavorCtrl.update(dt, this.fruits, this.bowlCenter, hx, hy);
    }

    // 2. 写回刚体状态，并叠加液面呼吸起伏（~3.1s 自然周期 + 轻微浮沉透视缩放 + 直立倒计时校正）
    for (let i = 0; i < activeFruits.length; i += 1) {
      const fruit = activeFruits[i]!;
      const body = physicsBodies[i]!;
      fruit.x = body.x;
      fruit.y = body.y;
      fruit.velocityX = body.velocityX;
      fruit.velocityY = body.velocityY;
      fruit.rotation = body.rotation;
      fruit.angularVel = body.angularVel;
      fruit.soupDepthVel = body.soupDepthVel;
      fruit.syncUprightAttachments();
      fruit.waterlineCooldownSec = Math.max(0, fruit.waterlineCooldownSec - dt);

      const bob = Math.sin(now * FRUIT_BOB_SPEED + fruit.bobSeed);
      fruit.display.y = bob * 3.2;

      if (
        this.tutorialActive &&
        this.tutorialStep === 'fruit' &&
        this.tutorialTargetFruit === fruit
      ) {
        /** 引导目标水果强制贴在 surface 层最上方，不允许下沉被其他水果挡住 */
        if (fruit.parent !== this.surfaceFruitLayer) {
          const world = fruit.toGlobal(new PIXI.Point(0, 0));
          fruit.position.copyFrom(this.surfaceFruitLayer.toLocal(world));
          this.surfaceFruitLayer.addChild(fruit);
          this.applyFruitSoupVisual(fruit);
        }
        fruit.zIndex = 1_000_000;
      } else if (fruit.fruitId === ICE_CUBE_ID) {
        if (this.shuffleIceResurfaceSec > 0) {
          this.updateShuffleIceDepth(fruit);
          fruit.zIndex = Math.round(fruit.y * 10 - 3200 + fruit.depthJitter * 300);
          continue;
        }
        if (fruit.parent !== this.surfaceFruitLayer) {
          const world = fruit.toGlobal(new PIXI.Point(0, 0));
          fruit.position.copyFrom(this.surfaceFruitLayer.toLocal(world));
          this.surfaceFruitLayer.addChild(fruit);
          this.applyFruitSoupVisual(fruit);
        }
        const iceWobble = Math.sin(now * 0.0008 + fruit.bobSeed * 1.7);
        fruit.zIndex = Math.round(fruit.y * 10 + 1000 + iceWobble * 2000);
        const iceScale = fruit.baseBowlScale * (1 + bob * 0.02);
        fruit.scale.set(iceScale);
      } else if (this.shuffleDepthSwapSec > 0) {
        /** 搅拌反馈：按 depth 排序，上浮压下沉，形成交叉换位感 */
        this.applyFruitSoupVisual(fruit);
        fruit.zIndex = Math.round(
          fruit.y * 10 + fruit.soupDepth * 2200 + fruit.depthJitter * 800,
        );
      } else {
        fruit.zIndex = Math.round(
          fruit.y * 10 + fruit.depthJitter * 1000 + fruit.soupDepth * 120,
        );
      }
    }

    this.rebalanceSurfaceFruitFill(dt);
    if (this.shuffleDepthSwapSec > 0) {
      this.applyShuffleStirAnimation(dt);
    } else {
      this.applyFruitSoupDepthPhysics(dt);
    }
    this.emitAmbientWaterlineArcs(dt, activeFruits);
    this.submergedFruitLayer.sortChildren();
    this.midFruitLayer.sortChildren();
    this.surfaceFruitLayer.sortChildren();
    this.flyingFruitLayer.sortChildren();

    this.advanceFrozenBufferTimers(dt);
    this.updateBufferPanicFrame(dt);
    this.updateQuickUnlockBar(dt);
    this.updateIdleOrderHint(dt);

    if (this.tutorialActive) {
      this.refreshTutorialHighlight();
      this.tutorialOverlay.update(dt);
    }
  }

  private updateIdleOrderHint(dtSec: number): void {
    if (
      this.tutorialActive ||
      this.toolHelpOverlay.visible ||
      this.shuffleDepthSwapSec > 0 ||
      this.transitioningPlates.size >= this.parallelPlateCount
    ) {
      this.idleOrderHintSec = 0;
      return;
    }
    this.idleOrderHintSec += dtSec;
    if (this.idleOrderHintSec < IDLE_ORDER_HINT_INTERVAL_SEC) {
      return;
    }
    this.idleOrderHintSec = 0;
    const candidates = this.fruits.filter(
      (f) =>
        f.phase === 'bowl' &&
        !f.picked &&
        !f.hiddenReserve &&
        !f.frozen &&
        f.parent === this.surfaceFruitLayer &&
        this.resolvePlateForFruitId(f.fruitId) !== null,
    );
    if (candidates.length > 0) {
      const target = candidates[Math.floor(Math.random() * candidates.length)]!;
      target.pulseOrderHint();
    }
  }

  /**
   * 推进 buffer 内冻果的解冻倒计时；归零的冻果原地解冻、隐藏冰块并
   * 刷新一次匹配（让符合订单的水果立即飞盘）。
   */
  private advanceFrozenBufferTimers(dtSec: number): void {
    if (this.bufferSize <= 0) {
      return;
    }
    const dtMs = dtSec * 1000;
    let anyThawed = false;
    for (let i = 0; i < this.bufferSize; i += 1) {
      const f = this.bufferSlots[i];
      if (!f || !f.frozen || f.frostRemainingMs <= 0) {
        continue;
      }
      f.frostRemainingMs = Math.max(0, f.frostRemainingMs - dtMs);
      if (f.frostRemainingMs <= 0) {
        f.setFrozen(false);
        this.playBufferFrozenThawBurst(i, !anyThawed);
        anyThawed = true;
      } else {
        f.refreshFrostTimerLabel();
      }
    }
    if (anyThawed && !this.isBowlInteractionBlocked()) {
      this.tryConsumeOrderFromBuffer();
    }
  }

  private buildScene(): void {
    const headerHeight = Game.safeTop + 78;
    const panelTop = headerHeight;

    this.container.eventMode = 'static';
    this.container.hitArea = new PIXI.Rectangle(0, 0, Game.logicWidth, Game.logicHeight);
    this.container.on('pointerdown', () => {
      this.hideLevelPassRateHint();
    });

    this.themeBackdropSprite.visible = false;
    this.container.addChild(this.themeBg, this.themeBackdropSprite, this.themeHeaderDecor);
    this.paintSceneTheme(this.currentTheme);

    this.settingsBtnRoot.position.set(52, Game.safeTop + 42);
    this.settingsBtnRoot.eventMode = 'static';
    this.settingsBtnRoot.cursor = 'pointer';
    this.mountGameplaySettingsButton();
    this.settingsBtnRoot.on('pointertap', () => {
      if (
        this.failSettlementOverlay.visible ||
        this.badgeUnlockOverlay.visible ||
        this.reviveOverlay.visible ||
        this.levelClearOverlay.visible
      ) {
        return;
      }
      AudioManager.playButtonSound();
      this.hideToolHelpPanel();
      this.hideQuickUnlockBar();
      this.exitBufferPanic();
      this.settingsOverlay.visible = true;
      this.fruitLayer.eventMode = 'none';
    });
    this.container.addChild(this.settingsBtnRoot);

    this.coinBar.scale.set(0.86);
    this.coinBar.position.set(120, Game.safeTop + 42);
    this.container.addChild(this.coinBar);

    this.syncGmButtonVisibility();

    this.hudPillBg = new PIXI.Graphics();
    this.hudTitlePlaqueSprite.anchor.set(0.5);
    this.hudTitlePlaqueSprite.visible = false;
    this.container.addChild(this.hudPillBg, this.hudTitlePlaqueSprite);

    const levelText = new PIXI.Text('第1关', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 23,
      fill: 0x4d250d,
      fontWeight: '900',
      letterSpacing: 1,
      stroke: 0xfffaf0,
      strokeThickness: 3.5,
      lineJoin: 'round',
      // 真机 Canvas 对 PIXI.Text 阴影合成不稳定，容易把按钮文字染出黑边。
      dropShadow: false,
    });
    levelText.anchor.set(0.5);
    levelText.resolution = 2;
    this.container.addChild(levelText);
    this.hudLevelText = levelText;

    this.buildHudClocheIcon();
    this.hudCloche.visible = false;
    this.container.addChild(this.hudCloche);

    const countText = new PIXI.Text('0', {
      fontSize: 24,
      fill: 0xf7f0de,
      fontWeight: '700',
    });
    countText.visible = false;
    this.container.addChild(countText);
    this.hudRemainderText = countText;

    this.container.addChild(this.themeBoard);

    this.orderPlateCenterX = computeOrderPlateCenters(Game.logicWidth);
    const pc = this.orderPlateCenterX;
    const bubbleW = ORDER_BUBBLE_W;
    const bubbleLeft = (i: number) => Math.round(pc[i]! - bubbleW / 2);
    const orderPlateY = panelTop + ORDER_PLATE_ROW_OFFSET;

    /** 气泡主体 + 尾巴轻吻白瓷盘上沿，不压挡放大后的盘内已集食材，并与顶部关卡胶囊留出呼吸空隙 */
    const orderBubbleY = orderPlateY - ORDER_PLATE_RADIUS - ORDER_BUBBLE_H - 20 + ORDER_BUBBLE_EXTRA_Y;

    const orderOne = this.createOrderBubble(bubbleLeft(0), orderBubbleY);
    const orderTwo = this.createOrderBubble(bubbleLeft(1), orderBubbleY);
    const orderThree = this.createOrderBubble(bubbleLeft(2), orderBubbleY);
    const orderFour = this.createOrderBubble(bubbleLeft(3), orderBubbleY);
    orderThree.container.visible = false;
    orderFour.container.visible = false;
    this.orderViews.push(orderOne, orderTwo, orderThree, orderFour);

    this.createPlate(pc[0]!, orderPlateY, ORDER_PLATE_RADIUS, false);
    this.createPlate(pc[1]!, orderPlateY, ORDER_PLATE_RADIUS, false);
    this.orderPlateRowY = orderPlateY;
    this.container.addChild(this.plateIconLayer);

    this.createPlate(pc[2]!, orderPlateY, ORDER_LOCK_PLATE_RADIUS, true);
    this.createPlate(pc[3]!, orderPlateY, ORDER_LOCK_PLATE_RADIUS, true);

    this.thirdPlateLockDecor = new PIXI.Container();
    this.thirdPlateLockDecor.position.set(pc[2]!, orderPlateY);
    const lockText1 = this.createCenterText('解锁', 38, 0xf7edcc);
    lockText1.position.set(0, 0);
    this.thirdPlateLockDecor.addChild(lockText1);
    const lockPlay1 = this.createLockPlayTriangle(0xf7edcc);
    lockPlay1.position.set(-40, 0);
    this.thirdPlateLockDecor.addChild(lockPlay1);
    this.container.addChild(this.thirdPlateLockDecor);

    const lockText2 = this.createCenterText('解锁', 38, 0xf7edcc);
    this.fourthPlateLockDecor = new PIXI.Container();
    this.fourthPlateLockDecor.position.set(pc[3]!, orderPlateY);
    lockText2.position.set(0, 0);
    this.fourthPlateLockDecor.addChild(lockText2);
    const lockPlay2 = this.createLockPlayTriangle(0xf7edcc);
    lockPlay2.position.set(-40, 0);
    this.fourthPlateLockDecor.addChild(lockPlay2);
    this.container.addChild(this.fourthPlateLockDecor);

    /** 订单气泡：排在所有圆盘、盘上水果图标与解锁装饰之上，避免被遮挡 */
    this.container.addChild(orderOne.container, orderTwo.container, orderThree.container, orderFour.container);

    this.bufferStripRowY = panelTop + BUFFER_STRIP_ROW_OFFSET;
    for (let i = 0; i < BUFFER_SLOTS_MAX; i += 1) {
      const holder = new PIXI.Container();
      const slot = new PIXI.Graphics();
      const anchor = new PIXI.Container();
      anchor.sortableChildren = true;
      holder.addChild(slot, anchor);
      this.slotStripHolders.push(holder);
      this.bufferSlotAnchors.push(anchor);
      this.container.addChild(holder);
    }

    const lay0 = computeBufferStripLayout(BUFFER_SLOTS_INITIAL, Game.logicWidth);
    this.mountOrderProgressDisplay();
    this.orderProgressRoot.position.set(orderProgressRootX(Game.logicWidth), this.bufferStripRowY + lay0.slotH + ORDER_PROGRESS_GAP);
    this.container.addChild(this.orderProgressRoot);

    // 对齐目标大碗构图：动态吃满进度条下方到三工具钮上方的垂直净空，居中摆放大碗（19.5:9 屏左右自然微溢屏边，压场感对齐目标）
    const bowlTopLimit = this.orderProgressRoot.y + 38;
    const bowlBottomLimit = TOOL_SLOT_Y() - toolButtonDisplayTarget() * 0.5 - 2;
    this.bowlAvailHeight = Math.max(580, bowlBottomLimit - bowlTopLimit);
    this.bowlCenter.set(
      Game.logicWidth / 2,
      Math.round((bowlTopLimit + bowlBottomLimit) * 0.5),
    );

    const bowlShadow = new PIXI.Graphics();
    bowlShadow.beginFill(0x553823, 0.18);
    bowlShadow.drawEllipse(
      this.bowlCenter.x,
      this.bowlCenter.y + 24,
      this.bowlRadiusX * 1.04,
      this.bowlRadiusY * 1.04,
    );
    bowlShadow.endFill();
    bowlShadow.visible = false;
    this.bowlShadowLayer = bowlShadow;
    this.container.addChild(bowlShadow);

    const bowlOuter = new PIXI.Graphics();
    bowlOuter.lineStyle(18, 0x4f3425, 1);
    bowlOuter.beginFill(0xeee4da);
    bowlOuter.drawEllipse(
      this.bowlCenter.x,
      this.bowlCenter.y,
      this.bowlRadiusX + 26,
      this.bowlRadiusY + 35,
    );
    bowlOuter.endFill();
    bowlOuter.visible = false;
    this.bowlOuterLayer = bowlOuter;
    this.container.addChild(bowlOuter);

    const soupRed = new PIXI.Graphics();
    soupRed.beginFill(0xb92f17, 0.94);
    soupRed.drawEllipse(
      this.bowlCenter.x,
      this.bowlCenter.y + 16,
      this.bowlRadiusX - 4,
      this.bowlRadiusY - 7,
    );
    soupRed.endFill();

    const soupGlow = new PIXI.Graphics();
    soupGlow.beginFill(0xff7d2d, 0.18);
    soupGlow.drawEllipse(
      this.bowlCenter.x - 30,
      this.bowlCenter.y - 12,
      this.bowlRadiusX * 0.76,
      this.bowlRadiusY * 0.59,
    );
    soupGlow.endFill();

    const bowlGloss = new PIXI.Graphics();
    bowlGloss.beginFill(0xffffff, 0.16);
    bowlGloss.drawEllipse(this.bowlCenter.x - 92, this.bowlCenter.y - 84, 128, 60);
    bowlGloss.endFill();

    this.soupProcedural.addChild(soupRed, soupGlow, bowlGloss);
    this.soupProcedural.visible = false;

    this.fruitLayer.sortableChildren = false;
    this.submergedFruitLayer.sortableChildren = true;
    this.deepBrothGlazeLayer.eventMode = 'none';
    this.deepBrothGlaze.eventMode = 'none';
    this.deepBrothGlazeLayer.addChild(this.deepBrothGlaze);
    this.midFruitLayer.sortableChildren = true;
    this.surfaceFruitLayer.sortableChildren = true;
    this.flyingFruitLayer.sortableChildren = true;
    this.soupOverlayLayer.eventMode = 'none';
    this.soupDetailLayer.eventMode = 'none';
    this.soupDepthVeilLayer.eventMode = 'none';
    this.soupDepthVeil.eventMode = 'none';
    this.soupRollLayer.eventMode = 'none';
    this.soupShimmerLayer.eventMode = 'none';
    this.soupEdgeWave.eventMode = 'none';
    this.soupRippleLayer.eventMode = 'none';
    this.soupTapRippleLayer.eventMode = 'none';
    this.soupBubbleLayer.eventMode = 'none';
    this.soupEdgeBubbleLayer.eventMode = 'none';
    this.soupOverlayLayer.addChild(this.soupRippleLayer);
    this.bowlContentMask.eventMode = 'none';
    this.bowlContentMask.renderable = false;
    this.submergedFruitLayer.mask = this.bowlContentMask;
    this.deepBrothGlazeLayer.mask = this.bowlContentMask;
    this.midFruitLayer.mask = this.bowlContentMask;
    this.soupOverlayLayer.mask = this.bowlContentMask;
    this.soupDepthVeilLayer.mask = this.bowlContentMask;
    this.bowlWaterlineFxLayer.mask = this.bowlContentMask;
    this.surfaceFruitLayer.mask = this.bowlContentMask;
    this.soupDetailLayer.mask = this.bowlContentMask;
    this.bowlVfxLayer.mask = this.bowlContentMask;
    this.bowlVfxLayer.interactiveChildren = false;
    this.uiVfxLayer.eventMode = 'none';
    this.uiVfxLayer.interactiveChildren = false;

    this.rimSprite.anchor.set(0.5);
    this.rimSprite.position.set(this.bowlCenter.x, this.bowlCenter.y);
    this.rimSprite.visible = false;
    this.soupSprite.anchor.set(0.5);
    this.soupSprite.position.set(this.bowlCenter.x, this.bowlCenter.y);
    this.soupSprite.visible = false;
    this.soupFlowLayer.eventMode = 'none';
    this.soupFlowLayer.visible = false;

    // 自底向上：晶透逆光汤底 → 实时对流平流液流层 → 碗内壁柔暗影 → 极薄粗墨线碗沿
    this.bowlStack.addChild(this.soupSprite);
    this.bowlStack.addChild(this.liquidFlow.deepFlowLayer);
    this.bowlStack.addChild(this.soupFlowLayer);
    this.soupInnerRimShadow.eventMode = 'none';
    this.bowlStack.addChild(this.soupInnerRimShadow);
    this.bowlStack.addChild(this.rimSprite);
    this.bowlStarAura.position.set(this.bowlCenter.x, this.bowlCenter.y);
    this.bowlStack.addChild(this.bowlStarAura);
    this.bowlStack.addChild(this.soupProcedural);
    this.prepareSoupDisplacement();
    this.bowlStack.addChild(this.soupDisplacementSprite);
    this.bowlStack.visible = false;
    this.container.addChild(this.bowlStack);

    this.worldFlavorCtrl.bubbleLayer.mask = this.bowlContentMask;
    this.worldFlavorCtrl.skewerLayer.mask = this.bowlContentMask;
    this.worldFlavorCtrl.coverLayer.mask = this.bowlContentMask;
    // 碗内食材与水光分层：深层果 → 极轻汤釉 → 半浸中层果 → 实时移动水波焦散网与液面张力高光 → 鲜亮表层果 → 吃遍世界风味覆盖层 → 手绘水花月牙弧
    this.fruitLayer.addChild(
      this.submergedFruitLayer,
      this.deepBrothGlazeLayer,
      this.midFruitLayer,
      this.soupOverlayLayer,
      this.liquidFlow.surfaceCausticLayer,
      this.soupDepthVeilLayer,
      this.worldFlavorCtrl.bubbleLayer,
      this.worldFlavorCtrl.skewerLayer,
      this.surfaceFruitLayer,
      this.worldFlavorCtrl.coverLayer,
      this.bowlWaterlineFxLayer,
      this.soupDetailLayer,
      this.flyingFruitLayer,
      this.bowlVfxLayer,
    );
    this.fruitLayer.addChild(this.bowlContentMask);
    this.container.addChild(this.fruitLayer);

    this.bufferPanicFxLayer.eventMode = 'none';
    this.bufferPanicFxLayer.visible = false;
    this.container.addChild(this.bufferPanicFxLayer);

    const toolY = TOOL_SLOT_Y();
    for (let i = 0; i < 3; i += 1) {
      const slot = new PIXI.Container();
      slot.position.set(TOOL_SLOT_XS[i], toolY);
      slot.addChild(this.createToolButtonFallback(TOOL_LABELS[i], TOOL_FALLBACK_COLORS[i]));
      const inventoryBadge = this.createToolInventoryBadge();
      inventoryBadge.visible = false;
      this.toolInventoryBadges.push(inventoryBadge);
      this.toolInventoryBadgeBgs.push(inventoryBadge.getChildAt(0) as PIXI.Graphics);
      this.toolInventoryBadgeTexts.push(inventoryBadge.getChildAt(1) as PIXI.Text);
      slot.visible = false;
      this.toolSlots.push(slot);
      slot.eventMode = 'static';
      slot.cursor = 'pointer';
      const slotIndex = i;
      let helpTimer: ReturnType<typeof setTimeout> | null = null;
      let longHelpShown = false;
      slot.on('pointerdown', () => {
        if (this.isBowlInteractionBlocked()) {
          return;
        }
        longHelpShown = false;
        helpTimer = setTimeout(() => {
          helpTimer = null;
          longHelpShown = true;
          this.showToolHelpPanel(slotIndex);
        }, 480);
      });
      const clearToolTimer = () => {
        if (helpTimer !== null) {
          clearTimeout(helpTimer);
          helpTimer = null;
        }
      };
      /** 微信/部分 WebView 触控常以 pointercancel 结束，仅监听 pointerup 会漏掉短按 */
      const onToolSlotRelease = (): void => {
        if (this.isBowlInteractionBlocked()) {
          clearToolTimer();
          return;
        }
        const wasTimer = helpTimer !== null;
        clearToolTimer();
        if (!longHelpShown && wasTimer) {
          AudioManager.playButtonSound();
          this.showToolHelpPanel(slotIndex);
        }
      };
      slot.on('pointerup', onToolSlotRelease);
      slot.on('pointercancel', onToolSlotRelease);
      slot.on('pointerupoutside', () => {
        clearToolTimer();
      });
      slot.addChild(inventoryBadge);
      this.container.addChild(slot);
    }
    this.container.addChild(this.uiVfxLayer);
    this.container.addChild(this.tutorialOverlay);
    this.container.addChild(this.failSettlementOverlay);
    this.container.addChild(this.badgeUnlockOverlay);
    this.container.addChild(this.reviveOverlay);
    this.container.addChild(this.levelClearOverlay);
    this.container.addChild(this.worldVictoryOverlay);
    this.container.addChild(this.worldTicketRefillOverlay);
    this.buildToolHelpOverlay();
    this.levelPassRateHintRoot.visible = false;
    this.levelPassRateHintRoot.eventMode = 'none';
    this.container.addChild(this.levelPassRateHintRoot);
    this.container.addChild(this.settingsOverlay);
    /** 机制说明面板需要盖住所有玩法层，但低于 settings 暂停面板（暂停优先级最高） */
    this.container.addChild(this.mechanicIntroOverlay);

    this.applyBufferStripLayout();

    const p0 = this.getPlateSlotWorld(0, 0);
    this.plateOrderRefPoint.set(p0.x, p0.y);
  }

  private applySceneThemeForLevel(): void {
    const themeKey = this.levelDef.themeKey ?? getBowlThemeKeyForLevel(this.levelDef.levelNumber);
    this.currentTheme = getBowlTheme(themeKey);
    this.paintSceneTheme(this.currentTheme);
    // 顶部暖木奶油手绘招牌配深焦糖巧克力墨字，跨所有关卡主题保持高对比统一质感
    this.hudLevelText.style.fill = 0x4d250d;
    this.hudLevelText.style.stroke = 0xfffaf0;
    this.hudRemainderText.style.fill = 0x4d250d;
  }

  private paintSceneTheme(theme: BowlThemeDef): void {
    const W = Game.logicWidth;
    const H = Game.logicHeight;
    const headerHeight = Game.safeTop + 78;
    const panelTop = headerHeight;
    const tex = this.activeWorldCtx
      ? (TextureCache.get(`wf_bg_${this.activeWorldCtx.country.id}`) ?? TextureCache.get(`bowl_theme_${theme.key}`))
      : TextureCache.get(`bowl_theme_${theme.key}`);

    this.themeBackdropSprite.visible = false;
    if (tex) {
      this.themeBackdropSprite.texture = tex;
      this.themeBackdropSprite.position.set(0, 0);
      const coverScale = Math.max(W / tex.width, H / tex.height);
      this.themeBackdropSprite.scale.set(coverScale);
      this.themeBackdropSprite.x = Math.round((W - tex.width * coverScale) / 2);
      this.themeBackdropSprite.y = Math.round((H - tex.height * coverScale) / 2);
      this.themeBackdropSprite.visible = true;
      this.themeBg.clear();
      this.themeHeaderDecor.clear();
      this.themeBoard.clear();
      return;
    }

    this.themeBg.clear();
    this.themeBg.beginFill(theme.bgTop);
    this.themeBg.drawRect(0, 0, W, H * 0.48);
    this.themeBg.endFill();
    this.themeBg.beginFill(theme.bgBottom);
    this.themeBg.drawRect(0, H * 0.38, W, H * 0.62);
    this.themeBg.endFill();
    this.themeBg.beginFill(0xffffff, 0.18);
    this.themeBg.drawCircle(W * 0.18, H * 0.31, 92);
    this.themeBg.drawCircle(W * 0.82, H * 0.57, 118);
    this.themeBg.endFill();
    this.themeBg.lineStyle(4, theme.headerAccent, 0.18);
    for (let y = panelTop + 36; y < H - 130; y += 92) {
      this.themeBg.moveTo(-20, y);
      this.themeBg.bezierCurveTo(W * 0.25, y - 20, W * 0.45, y + 24, W + 20, y - 8);
    }

    this.themeHeaderDecor.clear();
    this.themeHeaderDecor.beginFill(theme.header, 0.98);
    this.themeHeaderDecor.drawRect(0, 0, W, headerHeight);
    this.themeHeaderDecor.endFill();
    this.themeHeaderDecor.beginFill(theme.headerAccent, 0.18);
    this.themeHeaderDecor.drawRoundedRect(-24, Game.safeTop + 6, W + 48, 48, 22);
    this.themeHeaderDecor.endFill();
    this.themeHeaderDecor.lineStyle(3, theme.headerAccent, 0.36);
    for (let x = 18; x < W; x += 78) {
      this.themeHeaderDecor.moveTo(x, 0);
      this.themeHeaderDecor.lineTo(x + 18, headerHeight);
    }
    this.themeHeaderDecor.beginFill(0xffffff, 0.22);
    for (let x = 32; x < W; x += 104) {
      this.themeHeaderDecor.drawCircle(x, headerHeight - 18, 8);
    }
    this.themeHeaderDecor.endFill();

    this.themeBoard.clear();
    this.themeBoard.beginFill(theme.board, 0.96);
    this.themeBoard.drawRect(0, panelTop, W, 308);
    this.themeBoard.endFill();
    this.themeBoard.beginFill(theme.boardAccent, 0.2);
    this.themeBoard.drawRoundedRect(18, panelTop + 14, W - 36, 126, 28);
    this.themeBoard.endFill();
    this.themeBoard.lineStyle(4, 0xffffff, 0.24);
    this.themeBoard.moveTo(0, panelTop + 308);
    this.themeBoard.lineTo(W, panelTop + 308);
    this.themeBoard.lineStyle(3, theme.boardAccent, 0.32);
    this.themeBoard.moveTo(0, panelTop + 16);
    this.themeBoard.lineTo(W, panelTop + 16);
  }

  private mountOrderProgressDisplay(): void {
    this.orderProgressRoot.removeChildren();
    this.orderProgressTicks.length = 0;

    this.orderProgressTrackSprite.anchor.set(0, 0.5);
    this.orderProgressFillSprite.anchor.set(0, 0.5);
    this.orderProgressFillSprite.mask = this.orderProgressFillMask;
    this.orderProgressBadgeFrameSprite.anchor.set(0.5);
    this.orderProgressText.anchor.set(0.5);
    this.orderProgressText.resolution = 2;

    this.orderProgressRoot.addChild(
      this.orderProgressTrack,
      this.orderProgressFill,
      this.orderProgressTrackSprite,
      this.orderProgressFillSprite,
      this.orderProgressFillMask,
      this.orderProgressBadgeFrameSprite,
      this.orderProgressBadgeRoot,
      this.orderProgressText,
    );
  }

  private refreshOrderProgressDisplay(): void {
    const total = Math.max(1, this.totalOrdersForProgress);
    const completed = Math.max(0, Math.min(total, total - this.ordersRemaining));
    const ratio = this.totalOrdersForProgress > 0 ? completed / total : this.totalRemainingInLevel() <= 0 ? 1 : 0;
    const trackW = ORDER_PROGRESS_TRACK_W;
    const trackH = ORDER_PROGRESS_TRACK_H;
    const centerY = 24;

    const trackTex = TextureCache.get(BOWL_HUD_PROGRESS_TRACK_KEY);
    const fillTex = TextureCache.get(BOWL_HUD_PROGRESS_FILL_KEY);
    const frameTex = TextureCache.get(BOWL_HUD_BADGE_FRAME_KEY);

    this.orderProgressTrack.clear();
    this.orderProgressFill.clear();
    this.orderProgressFillMask.clear();

    if (trackTex && trackTex !== PIXI.Texture.EMPTY && trackTex.width > 16) {
      this.orderProgressTrackSprite.visible = true;
      this.orderProgressTrackSprite.texture = trackTex;
      this.orderProgressTrackSprite.width = trackW;
      this.orderProgressTrackSprite.height = trackH;
      this.orderProgressTrackSprite.position.set(0, centerY);

      // 精确对齐木质进度槽内腔（实测 580x89 内凹槽 x=[0.069..0.931], y=[0.337..0.719]）
      const innerX = Math.round(trackW * 0.069);
      const innerW = Math.round(trackW * 0.862);
      const innerH = Math.round(trackH * 0.42);
      const innerCenterY = centerY + Math.round(trackH * 0.025);

      if (fillTex && fillTex !== PIXI.Texture.EMPTY && fillTex.width > 16 && completed > 0) {
        this.orderProgressFillSprite.visible = true;
        this.orderProgressFillSprite.texture = fillTex;
        this.orderProgressFillSprite.width = innerW;
        this.orderProgressFillSprite.height = innerH;
        this.orderProgressFillSprite.position.set(innerX, innerCenterY);

        const fillW = Math.max(innerH, Math.min(innerW, Math.round(innerW * ratio)));
        this.orderProgressFillMask.beginFill(0xffffff, 1);
        this.orderProgressFillMask.drawRoundedRect(
          innerX,
          innerCenterY - innerH / 2,
          fillW,
          innerH,
          innerH / 2,
        );
        this.orderProgressFillMask.endFill();
      } else {
        this.orderProgressFillSprite.visible = false;
      }
    } else {
      // 极简兜底（贴图尚未就绪前）
      this.orderProgressTrackSprite.visible = false;
      this.orderProgressFillSprite.visible = false;
      this.orderProgressTrack.beginFill(0xf6ebd6, 1);
      this.orderProgressTrack.lineStyle(3, 0x6b3d1e, 1);
      this.orderProgressTrack.drawRoundedRect(0, centerY - 13, trackW, 26, 13);
      this.orderProgressTrack.endFill();
      if (completed > 0) {
        const fw = Math.max(22, Math.round((trackW - 8) * ratio));
        this.orderProgressFill.beginFill(0x52c468, 1);
        this.orderProgressFill.drawRoundedRect(4, centerY - 9, fw, 18, 9);
        this.orderProgressFill.endFill();
      }
    }

    const badgeCenterX = trackW + ORDER_PROGRESS_BADGE_GAP + ORDER_PROGRESS_BADGE_SIZE / 2;
    const badgeCenterY = centerY;
    if (frameTex && frameTex !== PIXI.Texture.EMPTY && frameTex.width > 8) {
      this.orderProgressBadgeFrameSprite.visible = true;
      this.orderProgressBadgeFrameSprite.texture = frameTex;
      const frameScale = (ORDER_PROGRESS_BADGE_SIZE + 4) / Math.max(frameTex.width, frameTex.height);
      this.orderProgressBadgeFrameSprite.scale.set(frameScale);
      this.orderProgressBadgeFrameSprite.position.set(badgeCenterX, badgeCenterY);
    } else {
      this.orderProgressBadgeFrameSprite.visible = false;
    }

    const innerBadgeSize = 50;
    this.orderProgressBadgeRoot.position.set(
      Math.round(badgeCenterX - innerBadgeSize / 2),
      Math.round(badgeCenterY - innerBadgeSize / 2),
    );
    if (this.activeWorldCtx) {
      this.orderProgressBadgeRoot.removeChildren();
      const pinTex = TextureCache.get(`wf_pin_${this.activeWorldCtx.country.id}`);
      if (pinTex && pinTex.width > 4) {
        const sp = new PIXI.Sprite(pinTex);
        sp.anchor.set(0.5);
        const sc = (innerBadgeSize * 1.06) / Math.max(pinTex.width, pinTex.height);
        sp.scale.set(sc);
        sp.position.set(innerBadgeSize / 2, innerBadgeSize / 2);
        this.orderProgressBadgeRoot.addChild(sp);
      }
    } else {
      const badge = getBowlBadgeDef(this.levelDef?.levelNumber ?? 1);
      const tex = TextureCache.get(`bowl_badge_${badge.levelNumber}`);
      mountBowlBadgeIcon(this.orderProgressBadgeRoot, badge, tex, innerBadgeSize, { locked: true });
    }

    this.orderProgressText.text = `${completed}/${total}`;
    this.orderProgressText.position.set(Math.round(trackW / 2), centerY + 1);
  }

  private async preloadTextures(): Promise<void> {
    await Promise.all([
      loadBowlSubpackage(),
      loadBowlCoreSubpackage(),
      loadBowlThemesSubpackage(),
      loadBowlBadgesSubpackage(),
    ]);
    const jobs: Promise<unknown>[] = [];
    jobs.push(TextureCache.load('bowl_tool_sheet', BOWL_TOOL_SHEET_TEXTURE));
    jobs.push(TextureCache.load(BOWL_HUD_TITLE_PLAQUE_KEY, BOWL_HUD_TITLE_PLAQUE_ASSET));
    jobs.push(TextureCache.load(BOWL_HUD_PROGRESS_TRACK_KEY, BOWL_HUD_PROGRESS_TRACK_ASSET));
    jobs.push(TextureCache.load(BOWL_HUD_PROGRESS_FILL_KEY, BOWL_HUD_PROGRESS_FILL_ASSET));
    jobs.push(TextureCache.load(BOWL_HUD_BADGE_FRAME_KEY, BOWL_HUD_BADGE_FRAME_ASSET));
    jobs.push(TextureCache.load('bowl_tool_panels', BOWL_TOOL_PANELS_TEXTURE));
    jobs.push(TextureCache.load('ui_panel_free_btn', UI_PANEL_FREE_BTN_TEXTURE));
    jobs.push(TextureCache.load('bowl_plates', BOWL_PLATES_TEXTURE));
    jobs.push(TextureCache.load(BOWL_ORDER_BUBBLE_TEXTURE_KEY, BOWL_ORDER_BUBBLE_ASSET));
    jobs.push(TextureCache.load(BOWL_ORDER_BUBBLE_HOT_TEXTURE_KEY, BOWL_ORDER_BUBBLE_HOT_ASSET));
    jobs.push(TextureCache.load(BOWL_TUTORIAL_HAND_TEXTURE_KEY, BOWL_TUTORIAL_HAND_ASSET));
    jobs.push(TextureCache.load(BOWL_COMMON_MODAL_PANEL_TEXTURE_KEY, BOWL_COMMON_MODAL_PANEL_ASSET));
    jobs.push(TextureCache.load(BOWL_FAIL_REVIVE_PANEL_TEXTURE_KEY, BOWL_FAIL_REVIVE_PANEL_ASSET));
    jobs.push(TextureCache.load(COIN_ICON_TEXTURE_KEY, COIN_ICON_TEXTURE_PATH));
    jobs.push(loadSettingsButtonTexture());
    jobs.push(preloadStorybookModalBoardsV2());
    await Promise.all(jobs);
    this.coinBar.refreshIcon();
    this.coinBar.refresh();
    if (this.isWorldPotMode) {
      await this.ensureWorldTexturesForPending();
    } else {
      await this.ensureTexturesForLevel(getBowlLevelIndex());
    }
    this.mountGameplaySettingsButton();
    this.applyBowlArtTextures();
    this.mountToolButtons();
    this.mountBoardPlateArt();
    this.tutorialOverlay.setHandTexture(TextureCache.get(BOWL_TUTORIAL_HAND_TEXTURE_KEY));
    this.settingsOverlay.refreshStorybookArt();
    this.reviveOverlay.setPanelTexture(TextureCache.get(BOWL_FAIL_REVIVE_PANEL_TEXTURE_KEY));
    this.mechanicIntroOverlay.setSkinTextures(
      TextureCache.get(BOWL_COMMON_MODAL_PANEL_TEXTURE_KEY),
    );
  }

  private async ensureWorldTexturesForPending(): Promise<void> {
    const target = getPendingWorldPotSession();
    const ctx = buildWorldPotRoundContext(target.countryId, target.stageNumber);
    const { country } = ctx;
    const jobs: Promise<unknown>[] = [
      TextureCache.load(`wf_pot_${country.id}`, country.potAsset),
      TextureCache.load(`wf_bg_${country.id}`, country.bgAsset),
      TextureCache.load(`wf_pin_${country.id}`, country.pinAsset),
      TextureCache.load('wf_prop_wax_seal', WORLD_FOOD_PROP_WAX_SEAL),
      TextureCache.load('wf_prop_boarding_pass', WORLD_FOOD_PROP_BOARDING_PASS),
      TextureCache.load(ICE_CUBE_ID, FRUIT_MAP[ICE_CUBE_ID].asset),
    ];
    if (country.flavorMechanic === 'cheese_lid') {
      jobs.push(TextureCache.load('wf_prop_cheese_lid', WORLD_FOOD_PROP_CHEESE_LID));
    } else if (country.flavorMechanic === 'steam_cloud') {
      jobs.push(TextureCache.load('wf_prop_steam_cloud', WORLD_FOOD_PROP_STEAM_CLOUD));
    }
    for (const d of country.dishes) {
      jobs.push(TextureCache.load(d.id, d.asset));
    }
    await Promise.all(jobs);
  }

  private async ensureTexturesForLevel(levelIndex: number): Promise<void> {
    if (this.isWorldPotMode) {
      await this.ensureWorldTexturesForPending();
      return;
    }
    const jobs: Promise<unknown>[] = [];
    const addByDef = (def: BowlLevelDef, extraFruitIds: readonly FruitId[] = []): void => {
      const levelNumber = def.levelNumber;
      const soupKey = resolveEffectiveBowlSoupKey(levelNumber, def.soupKey);
      const rimKey = resolveEffectiveBowlRimKey(levelNumber, def.bowlKey);
      const themeKey = def.themeKey ?? getBowlThemeKeyForLevel(levelNumber);
      const theme = BOWL_THEMES[themeKey];
      jobs.push(TextureCache.load(`bowl_soup_${soupKey}`, BOWL_SOUP_ASSETS[soupKey]));
      jobs.push(TextureCache.load(`bowl_rim_${rimKey}`, BOWL_RIM_ASSETS[rimKey]));
      jobs.push(TextureCache.load(`bowl_theme_${theme.key}`, theme.backdropAsset));

      // 主线 L41+ / 大师巡回：按需从 CDN 拉取异形器皿与厚奶盖云贴图
      if (def.containerShape === 'rounded_square') {
        jobs.push(TextureCache.load('bowl_container_square_hinoki', BOWL_CONTAINER_SQUARE_HINOKI_ASSET));
      } else if (def.containerShape === 'dual_split') {
        jobs.push(TextureCache.load('bowl_container_dual_split', BOWL_CONTAINER_DUAL_SPLIT_ASSET));
      }
      if ((def.creamLidCount ?? 0) > 0) {
        jobs.push(TextureCache.load('bowl_prop_cream_cloud', BOWL_PROP_CREAM_CLOUD_ASSET));
      }

      const progressBadge = getBowlBadgeDef(levelNumber);
      jobs.push(TextureCache.load(`bowl_badge_${progressBadge.levelNumber}`, progressBadge.asset));
      for (const unlock of getBowlSkinUnlocksInLevel(levelNumber + 1)) {
        if (unlock.kind === 'soup') {
          const key = unlock.key as BowlSoupKey;
          jobs.push(TextureCache.load(`bowl_soup_${key}`, BOWL_SOUP_ASSETS[key]));
        } else {
          const key = unlock.key as BowlRimKey;
          jobs.push(TextureCache.load(`bowl_rim_${key}`, BOWL_RIM_ASSETS[key]));
        }
      }

      const fruitIds = new Set<FruitId>([
        ...def.fruitIds,
        ...extraFruitIds,
        ICE_CUBE_ID,
      ]);
      for (const fruitId of fruitIds) {
        const fruit = FRUIT_MAP[fruitId];
        if (!fruit) {
          continue;
        }
        jobs.push(TextureCache.load(fruit.id, fruit.asset));
      }
    };

    const addLevel = (index: number): void => {
      const def = getBowlLevelDef(index);
      const nextNew = getNewFruitsIntroducedInLevel(Math.min(index + 1, BOWL_LEVEL_COUNT - 1));
      addByDef(def, nextNew);
    };

    if (this.isUsingMasterMode()) {
      const stage = getMasterTourStage();
      addByDef(getMasterChallengeDef(stage));
      addByDef(getMasterChallengeDef(stage + 1));
    } else {
      addLevel(levelIndex);
      if (levelIndex + 1 < BOWL_LEVEL_COUNT) {
        addLevel(levelIndex + 1);
      } else {
        addByDef(getMasterChallengeDef(1));
      }
    }
    await Promise.all(jobs);
  }

  private mountGameplaySettingsButton(): void {
    mountPauseEntryButtonSprite(this.settingsBtnRoot, TextureCache.get(PAUSE_ENTRY_BTN_TEXTURE_KEY), 68);
  }

  private applyBowlArtTextures(): void {
    if (this.activeWorldCtx) {
      const { country } = this.activeWorldCtx;
      const potTex = TextureCache.get(`wf_pot_${country.id}`);
      // 按各锅具真实像素纵横有效占比放大至尽量铺满屏幕（双耳锅允许耳柄轻触屏边，令真实锅体霸气占满主舞台！）
      const bodyFillH =
        country.id === 'tokyo'
          ? 0.957
          : country.id === 'bangkok'
            ? 0.825
            : country.id === 'sichuan'
              ? 0.799
              : country.id === 'italy'
                ? 0.790
                : 0.781;
      this.rimSprite.visible = false;
      if (potTex && potTex.width > 16) {
        this.soupSprite.texture = potTex;
        if (country.id === 'tokyo') {
          const targetW = Game.logicWidth * 1.07;
          const targetH = Math.min(targetW * 1.04, (this.bowlAvailHeight * 0.935) / bodyFillH);
          const scaleX = targetW / potTex.width;
          const scaleY = targetH / potTex.height;
          this.soupSprite.scale.set(scaleX, scaleY);
          this.mountSoupFlowFrames(potTex, Math.max(scaleX, scaleY));
        } else {
          const targetPotSize = Math.min(
            Game.logicWidth * 1.32,
            (this.bowlAvailHeight * 0.99) / bodyFillH,
          );
          const scale = targetPotSize / Math.max(potTex.width, potTex.height);
          this.soupSprite.scale.set(scale);
          this.mountSoupFlowFrames(potTex, scale);
        }
        this.soupSprite.visible = true;
        this.bowlStack.visible = true;
        this.soupProcedural.visible = false;
        this.bowlOuterLayer.visible = false;
        const { hx, hy } = this.getSoupVisualHalfExtents();
        this.redrawBowlGroundingShadow(hx * 1.18, hy * 1.18);
        this.redrawSoupInnerRimShadow(hx, hy);
        this.bowlStarAura.position.set(this.bowlCenter.x, this.bowlCenter.y);
        this.bowlStarAura.configure({ mode: 'bowl', star: 0, width: hx * 2, height: hy * 2, centerY: 0 });
      }
      this.redrawSoupOverlay();
      return;
    }

    // 主线 L41+ / 大师巡回一体手绘异形器皿（日式桧木方冰盒 / 抹茶×草莓鸳鸯双拼碗）
    if (this.isMainCustomContainer()) {
      const levelNumber = this.levelDef?.levelNumber ?? 41;
      const soupKey = resolveEffectiveBowlSoupKey(levelNumber, this.levelDef?.soupKey);
      const rimKey = resolveEffectiveBowlRimKey(levelNumber, this.levelDef?.bowlKey);
      this.currentSoupKey = soupKey;
      const isSquare = this.activeContainerShape === 'rounded_square';
      const customTex = TextureCache.get(
        isSquare ? 'bowl_container_square_hinoki' : 'bowl_container_dual_split',
      );
      if (customTex && customTex.width > 16) {
        this.rimSprite.visible = false;
        this.soupSprite.texture = customTex;
        if (isSquare) {
          // 桧木方盒：外框紧贴屏宽全铺（四角铜包角完整可见），长屏自动纵向舒展吃满净空，同时严守顶部 0/30 进度字不遮挡！
          const bodyFill = 0.981;
          const maxH = (this.bowlAvailHeight * 0.938) / bodyFill;
          const targetW = Game.logicWidth * 1.00;
          const targetH = Math.min(targetW * 1.09, maxH);
          const scaleX = targetW / customTex.width;
          const scaleY = targetH / customTex.height;
          this.soupSprite.scale.set(scaleX, scaleY);
          this.mountSoupFlowFrames(customTex, Math.max(scaleX, scaleY));
        } else {
          // 抹茶×草莓鸳鸯碗：与经典大圆碗同级压场比例（长屏 116% 屏宽，圆碗外沿自然微溢屏边，双池超大不拥挤！）
          const bodyFill = 0.950;
          const targetSize = Math.min(
            Game.logicWidth * 1.16,
            (this.bowlAvailHeight * 1.01) / bodyFill,
          );
          const scale = targetSize / Math.max(customTex.width, customTex.height);
          this.soupSprite.scale.set(scale);
          this.mountSoupFlowFrames(customTex, scale);
        }
        this.soupSprite.visible = true;
        this.bowlStack.visible = true;
        this.soupProcedural.visible = false;
        this.bowlOuterLayer.visible = false;
        const { hx, hy } = this.getSoupVisualHalfExtents();
        this.redrawBowlGroundingShadow(hx * (isSquare ? 1.16 : 1.14), hy * (isSquare ? 1.16 : 1.14));
        this.redrawSoupInnerRimShadow(hx, hy);
        this.bowlStarAura.position.set(this.bowlCenter.x, this.bowlCenter.y);
        this.bowlStarAura.configure({
          mode: 'bowl',
          star: getBowlCosmeticStar(rimKey, soupKey),
          width: hx * 2.18,
          height: hy * 2.18,
          centerY: 0,
        });
        this.redrawSoupOverlay();
        return;
      }
    }

    const levelNumber = this.levelDef?.levelNumber ?? 1;
    const soupKey = resolveEffectiveBowlSoupKey(levelNumber, this.levelDef?.soupKey);
    const rimKey = resolveEffectiveBowlRimKey(levelNumber, this.levelDef?.bowlKey);
    this.currentSoupKey = soupKey;
    const soupTex =
      TextureCache.get(`bowl_soup_${soupKey}`) ??
      TextureCache.get(`bowl_soup_${DEFAULT_BOWL_SOUP_KEY}`);
    const rimTex =
      TextureCache.get(`bowl_rim_${rimKey}`) ??
      TextureCache.get(`bowl_rim_${DEFAULT_BOWL_RIM_KEY}`);
    const margin = 1.02;
    const bowlW = this.bowlRadiusX * 2 * margin;
    const bowlH = this.bowlRadiusY * 2 * margin;
    /** 对齐目标游戏大碗比例：垂直吃满进度条与底部三钮间净空，长屏下达 112%~116% 屏宽（左右碗沿自然微溢屏边，压场沉浸感拉满） */
    const rimTargetW = Math.min(
      Game.logicWidth * 1.18,
      Math.max(Game.logicWidth * 1.03, this.bowlAvailHeight * 1.015),
    );
    /** 相对碗沿缩放：100% 实心满圆浓汤按极薄内径略压入 1.6% 碗唇下方，杜绝漏底与水波折射漏缝。 */
    const soupToRimScale = BOWL_SOUP_TO_RIM_SCALE;

    let rimScale = 0;
    if (rimTex) {
      this.rimSprite.texture = rimTex;
      rimScale = rimTargetW / Math.max(rimTex.width, rimTex.height);
      this.rimSprite.scale.set(rimScale);
      this.rimSprite.visible = true;
    } else {
      this.rimSprite.visible = false;
    }

    if (soupTex) {
      this.soupSprite.texture = soupTex;
      const sx = bowlW / soupTex.width;
      const sy = bowlH / soupTex.height;
      const sFit = Math.min(sx, sy) * 0.96;
      const soupWide = (Game.logicWidth * 0.93) / Math.max(soupTex.width, soupTex.height);
      let sSoup = Math.max(sFit, soupWide);
      if (rimScale > 0) {
        sSoup = rimScale * soupToRimScale;
      }
      this.soupSprite.scale.set(sSoup);
      this.soupSprite.visible = true;
      this.mountSoupFlowFrames(soupTex, sSoup);
      this.bowlStack.visible = true;
      this.soupProcedural.visible = false;
      this.bowlOuterLayer.visible = false;
      const rimHalfW = this.rimSprite.visible ? this.rimSprite.width / 2 : this.bowlRadiusX;
      const rimHalfH = this.rimSprite.visible ? this.rimSprite.height / 2 : this.bowlRadiusY;
      this.redrawBowlGroundingShadow(rimHalfW, rimHalfH);
      this.redrawSoupInnerRimShadow(this.soupSprite.width / 2, this.soupSprite.height / 2);
      this.bowlStarAura.position.set(this.bowlCenter.x, this.bowlCenter.y);
      this.bowlStarAura.configure({
        mode: 'bowl',
        star: getBowlCosmeticStar(rimKey, soupKey),
        width: rimHalfW * 2,
        height: rimHalfH * 2,
        centerY: 0,
      });
    } else {
      this.soupSprite.visible = false;
      this.soupFlowLayer.visible = false;
      this.soupInnerRimShadow.clear();
      this.bowlStack.visible = false;
      this.soupProcedural.visible = false;
      this.bowlOuterLayer.visible = false;
      this.bowlShadowLayer.visible = false;
    }
    this.redrawSoupOverlay();
  }

  /** 绘制轻盈通透的浅冷灰陶瓷碗底接影（彻底消除发黑发沉的暗棕重影） */
  private redrawBowlGroundingShadow(rimRx: number, rimRy: number): void {
    const g = this.bowlShadowLayer;
    g.clear();
    const cx = this.bowlCenter.x;
    const cy = this.bowlCenter.y;

    g.beginFill(0x6b7e84, 0.055);
    drawContainerShapePath(g, this.activeContainerShape, cx + 2, cy + 20, rimRx * 1.01, rimRy * 1.01);
    g.endFill();
    g.beginFill(0x55686e, 0.08);
    drawContainerShapePath(g, this.activeContainerShape, cx + 1, cy + 12, rimRx * 0.975, rimRy * 0.975);
    g.endFill();
    g.beginFill(0x46585e, 0.11);
    drawContainerShapePath(g, this.activeContainerShape, cx, cy + 5, rimRx * 0.94, rimRy * 0.94);
    g.endFill();

    g.visible = true;
  }

  /** 碗内壁柔暗影已交由 BowlLiquidFlowController 的高斯渐变贴图呈现，彻底移除生硬矢量圆线 */
  private redrawSoupInnerRimShadow(_soupRx: number, _soupRy: number): void {
    this.soupInnerRimShadow.clear();
  }

  private mountSoupFlowFrames(_texture: PIXI.Texture, _baseScale: number): void {
    // 禁用旧版“旋转副本贴图”：反向旋转静态汤图会把清透逆光梯度糊成死板旋转唱片；
    // 液面流动改由 BowlLiquidFlowController 的双层无接缝平流柔波 + 跨向移动阳光焦散网全权驱动！
    this.soupFlowLayer.removeChildren();
    this.soupFlowSprites.length = 0;
    this.soupFlowLayer.visible = false;
  }

  private prepareSoupDisplacement(): void {
    const style = this.getSoupOverlayStyle();
    this.soupWaterFilter = createSafeBowlSoupWaterFilter({
      waveStrength: 0.0064,
      causticAlpha: 0.12,
      causticColorHex: style.rollLightColor,
      edgeTintColorHex: style.rollShadowColor,
      edgeTintAlpha: 0.16,
    });
    this.submergedWaterFilter = createSafeBowlSoupWaterFilter({
      waveStrength: 0.0026,
      causticAlpha: 0,
      causticColorHex: 0xffffff,
      edgeTintColorHex: style.rollShadowColor,
      edgeTintAlpha: 0,
    });

    if (this.soupWaterFilter) {
      // 安全分层：实心浓汤底(soupSprite)与水下水果层(submergedFruitLayer)绝不挂自定义 Filter，
      // 100% 杜绝真机 WebGL Filter+Mask 冲突导致的透底或底层消失；
      // 仅在无遮罩的 soupFlowLayer 流动层挂高精度折射/焦散着色器提供真实液面波光。
      this.soupSprite.filters = null;
      this.submergedFruitLayer.filters = null;
      this.soupFlowLayer.filters = [this.soupWaterFilter];
      return;
    }

    // 兜底：若极少数设备 WebGL 自定义着色器编译失败，退回原生 DisplacementFilter
    const texture = this.createSoupDisplacementTexture(192);
    if (!texture) {
      return;
    }
    texture.baseTexture.wrapMode = PIXI.WRAP_MODES.REPEAT;
    this.soupDisplacementSprite.texture = texture;
    this.soupDisplacementSprite.anchor.set(0.5);
    this.soupDisplacementSprite.position.set(this.bowlCenter.x, this.bowlCenter.y);
    this.soupDisplacementSprite.scale.set(2.45);
    this.soupDisplacementSprite.flowVX = 18;
    this.soupDisplacementSprite.flowVY = 11;
    this.soupDisplacementSprite.eventMode = 'none';
    this.soupDisplacementSprite.renderable = false;

    this.soupDisplacementFilter = new PIXI.DisplacementFilter(this.soupDisplacementSprite, 7);
    this.submergedDisplacementFilter = new PIXI.DisplacementFilter(this.soupDisplacementSprite, 4.2);
    this.soupSprite.filters = [this.soupDisplacementFilter];
    this.soupFlowLayer.filters = [this.soupDisplacementFilter];
    this.submergedFruitLayer.filters = [this.submergedDisplacementFilter];
  }

  private createSoupDisplacementTexture(size: number): PIXI.Texture | null {
    const api = typeof wx !== 'undefined' ? wx : null;
    const canvas = api?.createCanvas
      ? api.createCanvas()
      : typeof document !== 'undefined'
        ? document.createElement('canvas')
        : null;
    if (!canvas) {
      return null;
    }
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return null;
    }
    const image = ctx.createImageData(size, size);
    const data = image.data;
    const rand = (x: number, y: number): number => {
      const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
      return n - Math.floor(n);
    };
    const smooth = (x: number, y: number): number => {
      const x0 = Math.floor(x);
      const y0 = Math.floor(y);
      const xf = x - x0;
      const yf = y - y0;
      const u = xf * xf * (3 - 2 * xf);
      const v = yf * yf * (3 - 2 * yf);
      const a = rand(x0, y0);
      const b = rand(x0 + 1, y0);
      const c = rand(x0, y0 + 1);
      const d = rand(x0 + 1, y0 + 1);
      return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
    };
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const nx = x / size;
        const ny = y / size;
        const swirl = Math.sin((nx * 3.2 + ny * 1.7) * Math.PI * 2) * 0.24;
        const n1 = smooth(nx * 7.5 + swirl, ny * 7.5);
        const n2 = smooth(nx * 14.0 - swirl, ny * 14.0 + 5.3);
        const vx = Math.max(0, Math.min(255, 128 + (n1 - 0.5) * 92 + (n2 - 0.5) * 34));
        const vy = Math.max(0, Math.min(255, 128 + (n2 - 0.5) * 84 - (n1 - 0.5) * 28));
        const i = (y * size + x) * 4;
        data[i] = vx;
        data[i + 1] = vy;
        data[i + 2] = 128;
        data[i + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
    return new PIXI.Texture(PIXI.BaseTexture.from(canvas as PIXI.ImageSource));
  }

  private redrawSoupOverlay(): void {
    this.soupOverlayLayer.removeChildren();
    this.soupDepthVeilLayer.removeChildren();
    this.soupDepthVeil.clear();
    this.soupRollLayer.removeChildren();
    this.soupRollItems.length = 0;
    this.soupShimmerLayer.removeChildren();
    this.soupLightStreakItems.length = 0;
    this.soupEdgeWave.clear();
    this.soupDetailLayer.removeChildren();
    this.soupBubbleLayer.removeChildren();
    this.soupBubbleItems.length = 0;
    this.soupEdgeBubbleLayer.removeChildren();
    this.soupEdgeBubbleItems.length = 0;
    this.soupTapRippleLayer.removeChildren();
    this.soupTapRippleItems.length = 0;
    const { hx, hy } = this.getSoupVisualHalfExtents();
    const overlay = this.boostSoupOverlayStyle(this.getSoupOverlayStyle());
    const soupTexture =
      TextureCache.get(`bowl_soup_${this.currentSoupKey}`) ??
      TextureCache.get(`bowl_soup_${DEFAULT_BOWL_SOUP_KEY}`);

    this.bowlContentMask.clear();
    this.bowlContentMask.beginFill(0xffffff, 1);
    drawContainerShapePath(
      this.bowlContentMask,
      this.activeContainerShape,
      this.bowlCenter.x,
      this.bowlCenter.y,
      hx * 0.975,
      hy * 0.975,
    );
    this.bowlContentMask.endFill();

    // 全模式统一启用多形态活态浓汤引擎：圆碗、方木盒、鸳鸯双拼碗与吃遍世界 5 国锅均呈现真实流动汤纹 + 起伏岸浪
    this.liquidFlow.deepFlowLayer.visible = true;
    this.liquidFlow.surfaceCausticLayer.visible = true;
    const isCustomMain = this.isMainCustomContainer();
    const activeSoupTexture = this.activeWorldCtx
      ? (TextureCache.get(`wf_pot_${this.activeWorldCtx.country.id}`) ?? null)
      : isCustomMain
        ? (this.soupSprite.texture !== PIXI.Texture.EMPTY ? this.soupSprite.texture : soupTexture)
        : soupTexture;
    const worldRatios = this.activeWorldCtx ? this.getWorldPotBrothRatios() : null;
    const customMainUvRect: [number, number, number, number] =
      this.activeContainerShape === 'rounded_square'
        ? [0.078, 0.078, 0.844, 0.844]
        : [0.085, 0.085, 0.83, 0.83];
    this.liquidFlow.configure(
      this.bowlCenter.x,
      this.bowlCenter.y,
      hx,
      hy,
      this.getLiquidFlowPalette(),
      activeSoupTexture,
      {
        shape: this.activeContainerShape === 'dual_split' ? 'circle' : this.activeContainerShape,
        worldOverlay: Boolean(this.activeWorldCtx) || isCustomMain,
        soupUvRect: worldRatios
          ? [0.5 - worldRatios.rx, 0.5 - worldRatios.ry, worldRatios.rx * 2, worldRatios.ry * 2]
          : isCustomMain
            ? customMainUvRect
            : [0, 0, 1, 1],
        warpScale: this.activeWorldCtx
          ? this.activeWorldCtx.country.id === 'sichuan'
            ? 0.0046
            : 0.0115
          : isCustomMain
            ? this.activeContainerShape === 'rounded_square'
              ? 0.0105
              : 0.0052
            : 0.0155,
      },
    );

    // 第一层丰润汤釉（夹在深汤底层与中层之间；主线异形器皿保持极轻透明釉以保留原画双色/桧木质感）
    const flowPalette = this.getLiquidFlowPalette();
    this.deepBrothGlaze.clear();
    this.deepBrothGlaze.beginFill(
      this.activeWorldCtx ? this.activeWorldCtx.country.brothTint : flowPalette.midHex,
      this.activeWorldCtx ? 0.11 : isCustomMain ? 0.045 : 0.14,
    );
    drawContainerShapePath(this.deepBrothGlaze, this.activeContainerShape, this.bowlCenter.x, this.bowlCenter.y, hx, hy);
    this.deepBrothGlaze.endFill();

    // 不再叠加旋转静态汤图（避免糊浊清透感），仅留一层极轻的呼吸色罩 + 活水游动焦散
    void soupTexture;

    const wash = new PIXI.Graphics();
    wash.beginFill(
      this.activeWorldCtx ? this.activeWorldCtx.country.brothTint : isCustomMain ? flowPalette.midHex : overlay.washColor,
      this.activeWorldCtx ? 0.05 : isCustomMain ? 0.02 : overlay.washAlpha,
    );
    drawContainerShapePath(wash, this.activeContainerShape, this.bowlCenter.x, this.bowlCenter.y, hx, hy);
    wash.endFill();
    this.soupOverlayLayer.addChild(wash);

    this.redrawSoupDepthVeil(hx, hy, overlay);
    this.soupDepthVeilLayer.addChild(this.soupDepthVeil);

    this.redrawSoupRollPatches(hx, hy, overlay);
    this.redrawSoupShimmerLayer(hx, hy, overlay);
    this.soupOverlayLayer.addChild(this.soupShimmerLayer, this.soupRollLayer, this.soupEdgeWave);

    this.redrawSoupBubbles(hx, hy, overlay);
    this.redrawSoupEdgeBubbles(hx, hy, overlay);
    this.soupOverlayLayer.addChild(this.soupBubbleLayer, this.soupEdgeBubbleLayer);

    this.soupRippleLayer.removeChildren();
    this.soupOverlayLayer.addChild(this.soupRippleLayer);
    this.soupOverlayLayer.addChild(this.soupTapRippleLayer);
    this.redrawSoupSurfaceDetails(hx, hy, overlay);
    this.soupWaterFilter?.setStyleColors(
      overlay.rollLightColor,
      overlay.rollShadowColor,
      this.currentSoupKey === 'milk' ? 0.095 : 0.12,
      this.currentSoupKey === 'milk' ? 0.12 : 0.18,
    );
  }

  private redrawSoupDepthVeil(
    hx: number,
    hy: number,
    overlay: ReturnType<BowlScene['getSoupOverlayStyle']>,
  ): void {
    const g = this.soupDepthVeil;
    g.clear();
    const isCustomMain = this.isMainCustomContainer();
    g.beginFill(
      this.activeWorldCtx
        ? this.activeWorldCtx.country.brothTint
        : isCustomMain
          ? this.getLiquidFlowPalette().midHex
          : overlay.depthVeilColor,
      this.activeWorldCtx ? 0.045 : isCustomMain ? 0.025 : overlay.depthVeilAlpha,
    );
    drawContainerShapePath(g, this.activeContainerShape, this.bowlCenter.x, this.bowlCenter.y, hx * 0.98, hy * 0.98);
    g.endFill();
  }

  /** 取消 5 块生硬几何椭圆光斑，由 BowlLiquidFlowController 单层柔和窗光漫反射自然承接 */
  private redrawSoupShimmerLayer(
    _hx: number,
    _hy: number,
    _overlay: ReturnType<BowlScene['getSoupOverlayStyle']>,
  ): void {
    this.soupShimmerLayer.removeChildren();
    this.soupLightStreakItems.length = 0;
  }

  private redrawSoupRollPatches(
    _hx: number,
    _hy: number,
    _overlay: ReturnType<BowlScene['getSoupOverlayStyle']>,
  ): void {
    // 汤面卷纹线已去掉，与光泽条同理
  }

  /** 取消死板边缘矢量圈线，让手绘光泽汤底与流动折射自然呼吸 */
  private drawSoupEdgeWave(_hx: number, _hy: number, _overlay: ReturnType<BowlScene['getSoupOverlayStyle']>): void {
    this.soupEdgeWave.clear();
  }

  /** 真实手绘汤底已自带自然微气泡与奶泡肌理，不再叠加程序化纯圆点 */
  private redrawSoupBubbles(
    _hx: number,
    _hy: number,
    _overlay: ReturnType<BowlScene['getSoupOverlayStyle']>,
  ): void {
    this.soupBubbleLayer.removeChildren();
    this.soupBubbleItems.length = 0;
  }

  private redrawSoupEdgeBubbles(
    _hx: number,
    _hy: number,
    _overlay: ReturnType<BowlScene['getSoupOverlayStyle']>,
  ): void {
    // 取消沿锅边密集排布的空心矢量气泡圈，保持锅缘干净自然
  }

  private redrawSoupSurfaceDetails(
    _hx: number,
    _hy: number,
    _overlay: ReturnType<BowlScene['getSoupOverlayStyle']>,
  ): void {
    this.soupDetailLayer.removeChildren();
    this.soupDetailItems.length = 0;
  }

  private boostSoupOverlayStyle<T extends { washAlpha: number; textureAlpha: number; depthVeilAlpha: number }>(
    style: T,
  ): T {
    return {
      ...style,
      washAlpha: Math.min(0.28, style.washAlpha + SOUP_OVERLAY_WASH_ALPHA_BOOST),
      textureAlpha: Math.min(0.62, style.textureAlpha + SOUP_OVERLAY_TEXTURE_ALPHA_BOOST),
      depthVeilAlpha: Math.min(0.2, style.depthVeilAlpha + SOUP_DEPTH_VEIL_ALPHA_BOOST),
    };
  }

  private getLiquidFlowPalette(): BowlLiquidFlowPalette {
    if (this.isMainCustomContainer()) {
      if (this.activeContainerShape === 'rounded_square') {
        return {
          deepHex: 0xd99b88,
          midHex: 0xf7d8cf,
          swirlHex: 0xfff2ec,
          glowHex: 0xfffcf8,
          waveletHex: 0xffffff,
          swirlAlpha: 0.56,
          fruitSoftShadowHex: 0xc28a7c,
        };
      }
      return {
        deepHex: 0xc8c0b4,
        midHex: 0xebe4da,
        swirlHex: 0xfffaf2,
        glowHex: 0xffffff,
        waveletHex: 0xffffff,
        swirlAlpha: 0.46,
        fruitSoftShadowHex: 0x8f8278,
      };
    }
    if (this.activeWorldCtx) {
      switch (this.activeWorldCtx.country.id) {
        case 'sichuan':
          return {
            deepHex: 0x8f1a0a,
            midHex: 0xd14b1c,
            swirlHex: 0xff9f3c,
            glowHex: 0xffe4a0,
            waveletHex: 0xfff3cf,
            swirlAlpha: 0.72,
            fruitSoftShadowHex: 0x7d1a0a,
          };
        case 'tokyo':
          return {
            deepHex: 0x9c742e,
            midHex: 0xd9b86c,
            swirlHex: 0xf7df94,
            glowHex: 0xfff8de,
            waveletHex: 0xfffdf2,
            swirlAlpha: 0.70,
            fruitSoftShadowHex: 0x8c6828,
          };
        case 'bangkok':
          return {
            deepHex: 0xa83610,
            midHex: 0xe36b24,
            swirlHex: 0xffa64a,
            glowHex: 0xffe9ae,
            waveletHex: 0xfff7dc,
            swirlAlpha: 0.72,
            fruitSoftShadowHex: 0x943010,
          };
        case 'seoul':
          return {
            deepHex: 0xa62c12,
            midHex: 0xde5c22,
            swirlHex: 0xff9d3d,
            glowHex: 0xffeab8,
            waveletHex: 0xfff6dc,
            swirlAlpha: 0.72,
            fruitSoftShadowHex: 0x8f240e,
          };
        case 'italy':
        default:
          return {
            deepHex: 0x9c2818,
            midHex: 0xd95b3c,
            swirlHex: 0xf79968,
            glowHex: 0xffe7bd,
            waveletHex: 0xfff7e2,
            swirlAlpha: 0.72,
            fruitSoftShadowHex: 0x852214,
          };
      }
    }
    switch (this.currentSoupKey) {
      case 'berry_tomato':
        return {
          deepHex: 0xb02820,
          midHex: 0xe34836,
          swirlHex: 0xff945e,
          glowHex: 0xffdbb0,
          waveletHex: 0xfffef6,
          swirlAlpha: 0.76,
          fruitSoftShadowHex: 0x962c22,
        };
      case 'matcha':
        return {
          deepHex: 0x8cc268,
          midHex: 0xbce090,
          swirlHex: 0xf0f8dc,
          glowHex: 0xfffef6,
          waveletHex: 0xfffef6,
          swirlAlpha: 0.78,
          fruitSoftShadowHex: 0x90ba6e,
        };
      case 'mango_coconut':
        return {
          deepHex: 0xd47814,
          midHex: 0xf7ae2c,
          swirlHex: 0xffe07d,
          glowHex: 0xfff8d6,
          waveletHex: 0xfffef4,
          swirlAlpha: 0.76,
          fruitSoftShadowHex: 0xc27a1c,
        };
      case 'taro_purple':
        return {
          deepHex: 0x997aae,
          midHex: 0xc6aed6,
          swirlHex: 0xede2f4,
          glowHex: 0xfdfaff,
          waveletHex: 0xfffdff,
          swirlAlpha: 0.72,
          fruitSoftShadowHex: 0x967ba8,
        };
      case 'cocoa':
        return {
          deepHex: 0x854e28,
          midHex: 0xc08252,
          swirlHex: 0xedd0a6,
          glowHex: 0xfff4e0,
          waveletHex: 0xfffaf2,
          swirlAlpha: 0.72,
          fruitSoftShadowHex: 0x8a5832,
        };
      case 'avocado_yogurt':
        return {
          deepHex: 0x9ec878,
          midHex: 0xcce6a4,
          swirlHex: 0xf4fae4,
          glowHex: 0xfffef8,
          waveletHex: 0xfdfff6,
          swirlAlpha: 0.76,
          fruitSoftShadowHex: 0x9dc278,
        };
      case 'pomegranate_soda':
        return {
          deepHex: 0x992038,
          midHex: 0xd4445a,
          swirlHex: 0xf59094,
          glowHex: 0xffdad4,
          waveletHex: 0xfff8f7,
          swirlAlpha: 0.74,
          fruitSoftShadowHex: 0x962a3e,
        };
      case 'milk':
      default:
        return {
          deepHex: 0xd6c2a6,
          midHex: 0xf3e7d4,
          swirlHex: 0xfdf7ee,
          glowHex: 0xffffff,
          waveletHex: 0xffffff,
          swirlAlpha: 0.68,
          fruitSoftShadowHex: 0xc2ae92,
        };
    }
  }

  private getSoupOverlayStyle(): {
    washColor: number;
    washAlpha: number;
    highlightColor: number;
    highlightAlpha: number;
    rippleAlpha: number;
    textureAlpha: number;
    detailColor: number;
    bubbleColor: number;
    bubbleAlpha: number;
    rollLightColor: number;
    rollShadowColor: number;
    edgeWaveAlpha: number;
    depthVeilColor: number;
    depthVeilAlpha: number;
  } {
    switch (this.currentSoupKey) {
      case 'berry_tomato':
        return { washColor: 0xe6684c, washAlpha: 0.015, highlightColor: 0xfffcf6, highlightAlpha: 0.1, rippleAlpha: 0.08, textureAlpha: 0.0, detailColor: 0xfffcf6, bubbleColor: 0xfffdf6, bubbleAlpha: 0.88, rollLightColor: 0xffd28c, rollShadowColor: 0xa6261c, edgeWaveAlpha: 0.12, depthVeilColor: 0xd94b34, depthVeilAlpha: 0.012 };
      case 'matcha':
        return { washColor: 0x84ad52, washAlpha: 0.015, highlightColor: 0xfffef6, highlightAlpha: 0.1, rippleAlpha: 0.08, textureAlpha: 0.0, detailColor: 0xfffef6, bubbleColor: 0xfffdf6, bubbleAlpha: 0.88, rollLightColor: 0xe6f2b4, rollShadowColor: 0x456b2a, edgeWaveAlpha: 0.12, depthVeilColor: 0x739e42, depthVeilAlpha: 0.012 };
      case 'mango_coconut':
        return { washColor: 0xf2ad38, washAlpha: 0.015, highlightColor: 0xfffef6, highlightAlpha: 0.1, rippleAlpha: 0.08, textureAlpha: 0.0, detailColor: 0xfffef6, bubbleColor: 0xfffdf6, bubbleAlpha: 0.88, rollLightColor: 0xfff1b8, rollShadowColor: 0xbf6812, edgeWaveAlpha: 0.12, depthVeilColor: 0xee9f24, depthVeilAlpha: 0.012 };
      case 'taro_purple':
        return { washColor: 0xb494c6, washAlpha: 0.015, highlightColor: 0xfffdff, highlightAlpha: 0.1, rippleAlpha: 0.08, textureAlpha: 0.0, detailColor: 0xfffdff, bubbleColor: 0xfffdff, bubbleAlpha: 0.88, rollLightColor: 0xf4eaf9, rollShadowColor: 0x725285, edgeWaveAlpha: 0.12, depthVeilColor: 0xa482b5, depthVeilAlpha: 0.012 };
      case 'cocoa':
        return { washColor: 0xb2784e, washAlpha: 0.015, highlightColor: 0xfffcf5, highlightAlpha: 0.1, rippleAlpha: 0.08, textureAlpha: 0.0, detailColor: 0xfffcf5, bubbleColor: 0xfffcf5, bubbleAlpha: 0.88, rollLightColor: 0xf6dfc2, rollShadowColor: 0x5c3018, edgeWaveAlpha: 0.12, depthVeilColor: 0x9c5f38, depthVeilAlpha: 0.012 };
      case 'avocado_yogurt':
        return { washColor: 0x9ec066, washAlpha: 0.015, highlightColor: 0xfdfff6, highlightAlpha: 0.1, rippleAlpha: 0.08, textureAlpha: 0.0, detailColor: 0xfdfff6, bubbleColor: 0xfffef6, bubbleAlpha: 0.88, rollLightColor: 0xeff6d0, rollShadowColor: 0x5a7834, edgeWaveAlpha: 0.12, depthVeilColor: 0x90b256, depthVeilAlpha: 0.012 };
      case 'pomegranate_soda':
        return { washColor: 0xd25264, washAlpha: 0.015, highlightColor: 0xfff8f7, highlightAlpha: 0.1, rippleAlpha: 0.08, textureAlpha: 0.0, detailColor: 0xfff8f7, bubbleColor: 0xfffaf8, bubbleAlpha: 0.88, rollLightColor: 0xffccc6, rollShadowColor: 0x82192d, edgeWaveAlpha: 0.12, depthVeilColor: 0xc03a4e, depthVeilAlpha: 0.012 };
      case 'milk':
      default:
        return { washColor: 0xe9d8bc, washAlpha: 0.015, highlightColor: 0xffffff, highlightAlpha: 0.1, rippleAlpha: 0.08, textureAlpha: 0.0, detailColor: 0xffffff, bubbleColor: 0xffffff, bubbleAlpha: 0.88, rollLightColor: 0xfffcf5, rollShadowColor: 0xc2a882, edgeWaveAlpha: 0.12, depthVeilColor: 0xe2cfb0, depthVeilAlpha: 0.012 };
    }
  }

  private updateSoupAnimation(dt: number): void {
    if (!this.soupOverlayLayer.visible) {
      return;
    }
    this.soupRippleTime += dt;
    this.soupDisturbanceSec = Math.max(0, this.soupDisturbanceSec - dt);
    this.soupEdgeWaveBoostSec = Math.max(0, this.soupEdgeWaveBoostSec - dt);

    const shuffleRatio =
      this.shuffleDepthSwapSec > 0 ? this.shuffleDepthSwapSec / SHUFFLE_DEPTH_SWAP_SEC : 0;
    const tapBoostRatio = this.soupDisturbanceSec > 0 ? this.soupDisturbanceSec / 0.46 : 0;
    const waveBoost = Math.max(tapBoostRatio * 0.0032, shuffleRatio * 0.0085);

    this.soupWaterFilter?.step(dt, 0.0064 + waveBoost);
    this.submergedWaterFilter?.step(dt, 0.003 + waveBoost * 0.6);
    this.liquidFlow.update(dt, this.shuffleDepthSwapSec > 0);
    this.bowlWaterlineFxLayer.update(dt);
    this.bowlStarAura.update(dt);

    const overlaySprite = this.soupSurfaceOverlaySprite as SoupSurfaceSprite;
    if (this.soupSurfaceOverlaySprite.parent) {
      const phase = this.soupRippleTime * 0.62;
      this.soupSurfaceOverlaySprite.rotation =
        (overlaySprite.flowBaseRotation ?? 0) +
        Math.sin(phase) * 0.045 +
        this.soupRippleTime * (overlaySprite.flowSpeed ?? 0);
      const baseX = overlaySprite.flowBaseScaleX ?? this.soupSurfaceOverlaySprite.scale.x;
      const baseY = overlaySprite.flowBaseScaleY ?? this.soupSurfaceOverlaySprite.scale.y;
      this.soupSurfaceOverlaySprite.scale.set(
        baseX * (1 + Math.sin(phase * 1.27) * 0.018),
        baseY * (1 - Math.sin(phase * 0.9) * 0.012),
      );
    }
    if (this.soupDisplacementFilter) {
      const phase = this.soupRippleTime * 1.1;
      const shuffleBoost = shuffleRatio * 24;
      const tapBoost = Math.max(tapBoostRatio * 7.2, shuffleBoost);
      const shuffleSpin = this.shuffleDepthSwapSec > 0 ? 0.42 : 0.13;
      this.soupDisplacementSprite.x += (this.soupDisplacementSprite.flowVX ?? 10) * dt;
      this.soupDisplacementSprite.y += (this.soupDisplacementSprite.flowVY ?? 6) * dt;
      this.soupDisplacementSprite.rotation = Math.sin(phase * 0.48) * shuffleSpin;
      this.soupDisplacementFilter.scale.set(
        5.4 + tapBoost + Math.sin(phase) * 1.35,
        3.8 + tapBoost * 0.72 + Math.cos(phase * 0.8) * 0.95,
      );
      this.submergedDisplacementFilter?.scale.set(
        2.3 + tapBoost * 0.42 + Math.sin(phase + 0.7) * 0.62,
        1.7 + tapBoost * 0.3 + Math.cos(phase * 0.7) * 0.42,
      );
    }
    this.soupDepthVeil.alpha =
      0.76 +
      Math.sin(this.soupRippleTime * 0.82) * 0.08 +
      shuffleRatio * 0.14;
    for (let i = 0; i < this.soupFlowSprites.length; i += 1) {
      const sp = this.soupFlowSprites[i] as FlowSprite;
      const phase = this.soupRippleTime * (0.72 + i * 0.16) + i * 1.53;
      const baseScale = sp.flowBaseScale ?? sp.scale.x;
      const pulse = 1 + Math.sin(phase) * 0.026;
      const flipX = sp.flowFlipX ?? 1;
      const flipY = sp.flowFlipY ?? 1;
      sp.scale.set(baseScale * pulse * flipX, (baseScale / pulse) * flipY);
      sp.rotation += dt * (sp.flowSpeed ?? 0.03);
      sp.alpha = (sp.flowBaseAlpha ?? 0.12) * (0.66 + Math.sin(phase + 0.6) * 0.26);
    }
    for (let i = 0; i < this.soupLightStreakItems.length; i += 1) {
      const sheen = this.soupLightStreakItems[i] as PIXI.Graphics & {
        baseX?: number;
        baseY?: number;
        phase?: number;
        baseRot?: number;
      };
      const ph = this.soupRippleTime * 0.78 + (sheen.phase ?? i);
      sheen.x = (sheen.baseX ?? sheen.x) + Math.sin(ph) * 14;
      sheen.y = (sheen.baseY ?? sheen.y) + Math.cos(ph * 0.85) * 10;
      sheen.rotation = (sheen.baseRot ?? 0) + Math.sin(ph * 0.65) * 0.14;
      sheen.scale.set(1 + Math.sin(ph * 1.1) * 0.12, 1 + Math.cos(ph * 0.9) * 0.1);
      sheen.alpha = 0.62 + Math.sin(ph * 0.95 + 0.4) * 0.34;
    }
    const { hx, hy } = this.getSoupVisualHalfExtents();
    this.drawSoupEdgeWave(hx, hy, this.getSoupOverlayStyle());
    for (let i = 0; i < this.soupBubbleItems.length; i += 1) {
      const bubble = this.soupBubbleItems[i]!;
      const phase = this.soupRippleTime * (0.58 + i * 0.018) + (bubble.phase ?? 0);
      bubble.x = (bubble.baseX ?? bubble.x) + Math.sin(phase) * (bubble.driftX ?? 0);
      bubble.y = (bubble.baseY ?? bubble.y) + Math.cos(phase * 0.84) * (bubble.driftY ?? 0) - Math.sin(phase * 0.28) * 1.6;
      const pop = 1 + Math.sin(phase * 1.12) * 0.16;
      bubble.scale.set(pop);
      bubble.alpha = (bubble.baseAlpha ?? 0.12) * (0.66 + Math.sin(phase + 0.8) * 0.24);
    }
    for (let i = 0; i < this.soupEdgeBubbleItems.length; i += 1) {
      const bubble = this.soupEdgeBubbleItems[i]!;
      const phase = this.soupRippleTime * (0.46 + i * 0.01) + (bubble.phase ?? 0);
      bubble.x = (bubble.baseX ?? bubble.x) + Math.sin(phase) * (bubble.driftX ?? 0);
      bubble.y = (bubble.baseY ?? bubble.y) + Math.cos(phase * 0.76) * (bubble.driftY ?? 0);
      const pop = 1 + Math.sin(phase * 1.35) * 0.14;
      bubble.scale.set(pop);
      bubble.alpha = (bubble.baseAlpha ?? 0.16) * (0.72 + Math.sin(phase + 0.5) * 0.22);
    }
    for (let i = 0; i < this.soupDetailItems.length; i += 1) {
      const item = this.soupDetailItems[i] as PIXI.Container & {
        flowSpeed?: number;
        driftPhase?: number;
        driftX?: number;
        driftY?: number;
      };
      const phase = this.soupRippleTime * (0.6 + i * 0.012) + (item.driftPhase ?? 0);
      item.rotation += dt * (item.flowSpeed ?? 0.02);
      item.x += Math.sin(phase) * (item.driftX ?? 0.4) * dt;
      item.y += Math.cos(phase * 0.87) * (item.driftY ?? 0.3) * dt;
      item.alpha = 0.75 + Math.sin(phase + 0.3) * 0.16;
    }
    this.updateTapSoupRipples(dt);
  }

  /** 为锅内浮果与水下果实时绘制对标目标图的「日系手绘水滴破水弧 + 空/实心微泡」 */
  private emitAmbientWaterlineArcs(_dt: number, activeFruits: readonly FruitItem[]): void {
    const overlay = this.getSoupOverlayStyle();
    const surfaceAnchors: Array<{
      x: number;
      y: number;
      radius: number;
      bobSeed: number;
      soupDepth: number;
      isMid?: boolean;
      isSubmerged?: boolean;
    }> = [];
    for (let i = 0; i < activeFruits.length; i += 1) {
      const f = activeFruits[i]!;
      if (
        f.parent === this.surfaceFruitLayer ||
        f.parent === this.midFruitLayer ||
        f.parent === this.submergedFruitLayer
      ) {
        surfaceAnchors.push({
          x: f.x,
          y: f.y,
          radius: this.getFruitCollisionRadius(f),
          bobSeed: f.bobSeed,
          soupDepth: f.soupDepth,
          isMid: f.parent === this.midFruitLayer,
          isSubmerged: f.parent === this.submergedFruitLayer,
        });
      }
    }
    this.bowlWaterlineFxLayer.renderPersistentSurfaceWaterlines(
      surfaceAnchors,
      this.soupRippleTime,
      overlay.bubbleColor,
      overlay.rollShadowColor,
    );
  }

  private spawnTapSoupRipples(x: number, y: number, kind: BowlTapFeedbackKind): void {
    const tintHex =
      kind === 'frozen'
        ? 0xdff5ff
        : kind === 'invalid'
          ? 0xffded6
          : this.getLiquidFlowPalette().waveletHex;
    this.liquidFlow.spawnSoftRipple(x, y, {
      startRadius: kind === 'order' ? 24 : 20,
      endRadius: kind === 'order' ? 88 : kind === 'invalid' ? 56 : 74,
      durationSec: kind === 'order' ? 0.78 : 0.62,
      alpha: kind === 'order' ? 0.42 : kind === 'invalid' ? 0.24 : 0.34,
      count: kind === 'invalid' ? 1 : 2,
      tintHex,
    });
  }

  private updateTapSoupRipples(_dt: number): void {
    // 已由 BowlLiquidFlowController 统一驱动真俯视柔和羽化波纹，不再绘制扁椭圆矢量线框
  }

  private syncGmButtonVisibility(): void {
    const allowed = PublishHub.isGmAllowed();
    if (!allowed) {
      this.gmClearBtnRoot.visible = false;
      this.gmClearBtnRoot.eventMode = 'none';
      if (this.gmClearBtnRoot.parent) {
        this.gmClearBtnRoot.parent.removeChild(this.gmClearBtnRoot);
      }
      return;
    }
    if (this.gmClearBtnRoot.children.length === 0) {
      this.mountGmClearButton();
    }
    this.gmClearBtnRoot.visible = true;
    this.gmClearBtnRoot.eventMode = 'static';
    if (!this.gmClearBtnRoot.parent) {
      this.container.addChild(this.gmClearBtnRoot);
    }
  }

  private mountGmClearButton(): void {
    this.gmClearBtnRoot.position.set(Game.logicWidth - 84, Game.safeTop + 74);
    this.gmClearBtnRoot.eventMode = 'static';
    this.gmClearBtnRoot.cursor = 'pointer';
    this.gmClearBtnRoot.hitArea = new PIXI.Rectangle(-58, -22, 116, 44);
    const bg = new PIXI.Graphics();
    bg.beginFill(0x2f2119, 0.76);
    bg.lineStyle(2, 0xffe4a3, 0.85);
    bg.drawRoundedRect(-58, -22, 116, 44, 16);
    bg.endFill();
    const text = new PIXI.Text('GM通关', {
      fontSize: 20,
      fill: 0xfff1c7,
      fontWeight: '800',
    });
    text.anchor.set(0.5);
    this.gmClearBtnRoot.addChild(bg, text);
    this.gmClearBtnRoot.on('pointertap', () => {
      if (!PublishHub.isGmAllowed()) return;
      AudioManager.playButtonSound();
      this.gmClearCurrentLevel();
    });
  }

  private gmClearCurrentLevel(): void {
    if (!PublishHub.isGmAllowed()) {
      return;
    }
    if (!this.loaded || this.badgeUnlockOverlay.visible || this.levelClearOverlay.visible) {
      return;
    }
    this.hideToolHelpPanel();
    this.failSettlementOverlay.hide();
    this.reviveOverlay.hide();
    this.cancelAllPlateTransitions();
    this.bufferFlightBusy = false;
    for (const id of this.orderFruitIds) {
      this.remainingCounts[id] = 0;
    }
    this.ordersRemaining = 0;
    this.refreshHud();
    this.showWinOverlay();
  }

  /** 雪碧条三列（全游戏统一高辨识亮天蓝 3D 果冻方形钮，对标每日限定/果茶店）：左加菜碟、中移除、右打乱；深海蓝描边白字贴紧底沿 + 右上角单一智能角标 */
  private mountToolButtons(): void {
    const sheet = TextureCache.get('bowl_tool_sheet');
    const target = toolButtonDisplayTarget();
    for (let i = 0; i < 3; i += 1) {
      const slot = this.toolSlots[i];
      slot.removeChildren();
      if (sheet) {
        slot.visible = true;
        // 暖木桌面接地柔和投影，与每日限定/果茶店保持一致的立体落地层次
        const shadow = new PIXI.Graphics();
        shadow.beginFill(0x241004, 0.3);
        shadow.drawRoundedRect(-target * 0.43, target * 0.24, target * 0.86, target * 0.25, 18);
        shadow.endFill();
        shadow.eventMode = 'none';
        slot.addChild(shadow);

        const colW = Math.floor(sheet.width / 3);
        const x0 = i * colW;
        const w = i === 2 ? sheet.width - colW * 2 : colW;
        const rect = new PIXI.Rectangle(x0, 0, w, sheet.height);
        const sub = new PIXI.Texture(sheet.baseTexture, rect);
        const sp = new PIXI.Sprite(sub);
        sp.eventMode = 'none';
        sp.anchor.set(0.5);
        const sc = target / Math.max(w, sheet.height);
        sp.scale.set(sc);
        sp.position.set(0, -4);
        slot.addChild(sp);

        // 统一每日限定/果茶店高对比深海蓝粗描边白字，贴紧蓝钮底沿、绝不遮挡金色/瓷盘图标主体
        const labelTxt = new PIXI.Text(TOOL_LABELS[i], {
          fontFamily: STORYBOOK_FONT_FAMILY,
          fontSize: Math.round(target * 0.165),
          fill: 0xfffef8,
          fontWeight: '900',
          stroke: 0x164275,
          strokeThickness: 5.5,
          lineJoin: 'round',
        });
        labelTxt.anchor.set(0.5);
        labelTxt.resolution = 2;
        labelTxt.eventMode = 'none';
        labelTxt.position.set(0, Math.round(target * 0.34));
        slot.addChild(labelTxt);

        const dw = w * sc;
        const dh = sheet.height * sc;
        slot.hitArea = new PIXI.Rectangle(-dw / 2, -dh / 2, dw, dh);
      } else {
        slot.visible = false;
        slot.addChild(this.createToolButtonFallback(TOOL_LABELS[i], TOOL_FALLBACK_COLORS[i]));
        const r = target * 0.58;
        slot.hitArea = new PIXI.Circle(0, 8, r);
      }
      const badge = this.toolInventoryBadges[i]!;
      badge.position.set(Math.round(target * 0.4), -Math.round(target * 0.4));
      slot.addChild(badge);
    }
    this.refreshToolInventoryBadges();
  }

  private buildToolHelpOverlay(): void {
    const W = Game.logicWidth;
    const H = Game.logicHeight;
    const dim = createFullBleedDim(0.58, 0x1a1510, () => {
      AudioManager.playButtonSound();
      this.hideToolHelpPanel();
    });
    this.toolHelpOverlay.addChild(dim);

    this.toolHelpPanelRoot.position.set(W / 2, H * 0.46);
    this.toolHelpPanelRoot.eventMode = 'static';
    this.toolHelpSprite.anchor.set(0.5);
    this.toolHelpSprite.eventMode = 'static';
    this.toolHelpSprite.on('pointertap', (e: PIXI.FederatedPointerEvent) => {
      e.stopPropagation();
    });
    this.toolHelpPanelRoot.addChild(this.toolHelpSprite);

    this.toolHelpCloseBtn.eventMode = 'static';
    this.toolHelpCloseBtn.cursor = 'pointer';
    this.toolHelpCloseBtn.hitArea = new PIXI.Rectangle(-40, -40, 80, 80);
    this.toolHelpCloseBtn.on('pointertap', (e: PIXI.FederatedPointerEvent) => {
      e.stopPropagation();
      AudioManager.playButtonSound();
      this.hideToolHelpPanel();
    });
    this.toolHelpPanelRoot.addChild(this.toolHelpCloseBtn);

    this.toolHelpExtraNote.anchor.set(0.5);
    this.toolHelpExtraNote.visible = false;
    this.toolHelpExtraNote.eventMode = 'none';
    this.toolHelpPanelRoot.addChild(this.toolHelpExtraNote);

    this.toolHelpFreeBtn.anchor.set(0.5);
    this.toolHelpFreeBtn.eventMode = 'static';
    this.toolHelpFreeBtn.cursor = 'pointer';
    this.toolHelpFreeBtn.visible = false;
    this.toolHelpFreeBtn.on('pointertap', (e: PIXI.FederatedPointerEvent) => {
      e.stopPropagation();
      AudioManager.playButtonSound();
      const toolIndex = this.pendingToolIndex;
      if (toolIndex === null) {
        return;
      }
      this.hideToolHelpPanel();
      void this.runRewardedGameplayAction('tool_help_free', () => {
        this.useTool(toolIndex);
      });
    });
    this.toolHelpPanelRoot.addChild(this.toolHelpFreeBtn);

    this.toolHelpInventoryBtn.eventMode = 'static';
    this.toolHelpInventoryBtn.cursor = 'pointer';
    this.toolHelpInventoryBtn.visible = false;
    this.toolHelpInventoryBtn.on('pointertap', (e: PIXI.FederatedPointerEvent) => {
      e.stopPropagation();
      AudioManager.playButtonSound();
      const toolIndex = this.pendingToolIndex;
      if (toolIndex === null) {
        return;
      }
      this.tryUseInventoryTool(toolIndex);
    });
    this.toolHelpInventoryText.anchor.set(0.5);
    this.toolHelpInventoryBtn.addChild(this.createInventoryUseButtonBg(), this.toolHelpInventoryText);
    this.toolHelpPanelRoot.addChild(this.toolHelpInventoryBtn);

    this.toolHelpOverlay.visible = false;
    this.toolHelpOverlay.eventMode = 'static';
    this.toolHelpOverlay.addChild(this.toolHelpPanelRoot);
    this.container.addChild(this.toolHelpOverlay);
  }

  private showToolHelpPanel(panelIndex: number): void {
    if (this.isBowlInteractionBlocked()) {
      return;
    }
    this.hideQuickUnlockBar();
    const sheet = TextureCache.get('bowl_tool_panels');
    if (!sheet) {
      return;
    }
    const colW = Math.floor(sheet.width / 3);
    const x0 = panelIndex * colW;
    const w = panelIndex === 2 ? sheet.width - colW * 2 : colW;
    const rect = new PIXI.Rectangle(x0, 0, w, sheet.height);
    this.toolHelpSprite.texture = new PIXI.Texture(sheet.baseTexture, rect);
    this.pendingToolIndex = panelIndex;
    const maxW = Game.logicWidth * 0.88;
    const maxH = Game.logicHeight * 0.76;
    const sc = Math.min(maxW / w, maxH / sheet.height, 1.25);
    this.toolHelpSprite.scale.set(sc);
    this.toolHelpCloseBtn.position.set(w * sc * 0.5 - 74, (-sheet.height * sc) / 2 + 72);

    const freeTex = TextureCache.get('ui_panel_free_btn');
    const panelHalfH = (sheet.height * sc) / 2;
    let extraNoteBottom = panelHalfH;
    /** Shuffle 面板（panelIndex===2）补充冻果说明，贴在「打乱所有食材」主文案下方留白处 */
    if (panelIndex === 2) {
      this.toolHelpExtraNote.text = '立即解冻所有冻果';
      this.toolHelpExtraNote.visible = true;
      this.toolHelpExtraNote.style.fontSize = 26;
      this.toolHelpExtraNote.style.fontWeight = '800';
      this.toolHelpExtraNote.style.fill = 0xff9a38;
      this.toolHelpExtraNote.style.stroke = 0x6b3510;
      this.toolHelpExtraNote.style.strokeThickness = 5;
      const shuffleNoteY = panelHalfH * 0.46 + 80;
      this.toolHelpExtraNote.position.set(0, shuffleNoteY);
      extraNoteBottom = panelHalfH;
    } else {
      this.toolHelpExtraNote.visible = false;
    }
    const toolKind = toolKindForIndex(panelIndex);
    const ownedCount = getToolCount(toolKind);
    if (ownedCount > 0) {
      const panelHalfW = (w * sc) / 2;
      const btnW = Math.min(Game.logicWidth * 0.76, panelHalfW * 1.6);
      const btnH = 104;
      const btnHalfH = btnH / 2;
      const gap = 14;
      this.redrawInventoryUseButtonBg(btnW, btnH);
      this.toolHelpInventoryText.text = `用万能券（余 ${ownedCount}）`;
      this.toolHelpInventoryBtn.position.set(0, extraNoteBottom + gap + btnHalfH);
      this.toolHelpInventoryBtn.hitArea = new PIXI.Rectangle(-btnW / 2, -btnH / 2, btnW, btnH);
      this.toolHelpInventoryBtn.visible = true;
      this.toolHelpFreeBtn.visible = false;
    } else if (freeTex) {
      trackAdEntryShow({
        scene: 'tool_help_free',
        levelId: this.levelDef?.levelNumber,
        extra: { tool_kind: toolKind },
      });
      this.toolHelpFreeBtn.texture = freeTex;
      const maxBw = Game.logicWidth * 0.72;
      const targetH = Game.logicHeight * 0.11;
      const bs = Math.min(1, maxBw / freeTex.width, targetH / freeTex.height);
      this.toolHelpFreeBtn.scale.set(bs);
      const gap = 14;
      const btnHalfH = (freeTex.height * bs) / 2;
      const freeBtnY = extraNoteBottom + gap + btnHalfH;
      this.toolHelpFreeBtn.position.set(0, freeBtnY);
      this.toolHelpFreeBtn.visible = true;
      this.toolHelpInventoryBtn.visible = false;
    } else {
      this.toolHelpFreeBtn.visible = false;
      this.toolHelpInventoryBtn.visible = false;
    }

    this.toolHelpOverlay.visible = true;
    this.fruitLayer.eventMode = 'none';
  }

  private hideToolHelpPanel(): void {
    if (!this.toolHelpOverlay.visible) {
      return;
    }
    this.pendingToolIndex = null;
    this.toolHelpOverlay.visible = false;
    if (!this.isBowlInteractionBlocked()) {
      this.fruitLayer.eventMode = 'static';
    }
  }

  /**
   * 锁定订单盘手绘轻量确认弹层（消除误触直拉广告导致的 33% 低完播折损）：
   * 0.5 秒看清「+1 订单盘」收益 + 主焦金色解锁钮 + 体面「暂不需要」次级退路。
   */
  private showUnlockPlateConfirmOverlay(): void {
    if (this.unlockPlateConfirmOverlay || this.isBowlInteractionBlocked()) {
      return;
    }
    this.hideToolHelpPanel();
    this.hideQuickUnlockBar();
    const levelId = this.activeMasterChallenge
      ? BOWL_LEVEL_COUNT + this.activeMasterChallenge.masterStage
      : this.levelDef?.levelNumber;
    trackAdEntryShow({
      scene: 'unlock_next_order_plate',
      levelId,
    });

    const { root, stage } = createCompactStorybookBoardShell(
      '解锁订单盘',
      () => {
        AudioManager.playButtonSound();
        this.hideUnlockPlateConfirmOverlay();
      },
      true,
      true,
    );

    const aura = createSoftWarmAuraSprite(200, 0xffd75e, 0.54);
    aura.position.set(0, -86);
    stage.addChild(aura);

    // 真实手绘白瓷盘图标 + 醒目 +1 徽标
    const plateSheet = TextureCache.get('bowl_plates');
    if (plateSheet && plateSheet.width > 2) {
      const halfW = Math.floor(plateSheet.width / 2);
      const plateTex = new PIXI.Texture(plateSheet.baseTexture, new PIXI.Rectangle(0, 0, halfW, plateSheet.height));
      const plateSp = new PIXI.Sprite(plateTex);
      plateSp.anchor.set(0.5);
      plateSp.scale.set(116 / Math.max(plateTex.width, plateTex.height));
      plateSp.position.set(0, -88);
      stage.addChild(plateSp);
    } else {
      const g = new PIXI.Graphics();
      g.beginFill(0xfffaf2, 1);
      g.lineStyle(5, 0x7a4e2a, 1);
      g.drawCircle(0, -88, 52);
      g.endFill();
      stage.addChild(g);
    }

    const plusBadge = new PIXI.Text('+1', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 34,
      fill: 0xffe454,
      fontWeight: '900',
      stroke: 0x6b2806,
      strokeThickness: 6.5,
      lineJoin: 'round',
    });
    plusBadge.anchor.set(0.5);
    plusBadge.resolution = 2;
    plusBadge.position.set(42, -52);
    stage.addChild(plusBadge);

    const headline = new PIXI.Text('多开 1 路并行订单盘', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 28,
      fill: 0x5c2b10,
      fontWeight: '900',
    });
    headline.anchor.set(0.5);
    headline.resolution = 2;
    headline.position.set(0, 12);
    stage.addChild(headline);

    const sub = new PIXI.Text('同时接单更快清场，轻松破局！', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 19,
      fill: 0x8a5226,
      fontWeight: '800',
    });
    sub.anchor.set(0.5);
    sub.resolution = 2;
    sub.position.set(0, 48);
    stage.addChild(sub);

    const unlockBtn = createStorybookCtaPill(
      '免费解锁 +1 订单盘',
      364,
      82,
      'green',
      () => {
        AudioManager.playButtonSound();
        this.hideUnlockPlateConfirmOverlay();
        void this.runRewardedGameplayAction('unlock_next_order_plate', () => {
          this.unlockNextOrderPlateReward();
        });
      },
      { fontSize: 25, leftIcon: createStorybookVideoIcon(0.92) },
    );
    unlockBtn.position.set(0, 122);
    stage.addChild(unlockBtn);

    const mHint = formatDailyAdMilestoneMicroHint();
    if (mHint) {
      const mTxt = new PIXI.Text(`✦ ${mHint}`, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 14.5,
        fill: 0x9c5a20,
        fontWeight: '900',
      });
      mTxt.anchor.set(0.5);
      mTxt.resolution = 2;
      if (mTxt.width > 420) mTxt.scale.set(420 / mTxt.width);
      mTxt.position.set(0, 174);
      stage.addChild(mTxt);
    }

    const dismiss = new PIXI.Text('暂不需要', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 18,
      fill: 0x855532,
      fontWeight: '900',
    });
    dismiss.anchor.set(0.5);
    dismiss.resolution = 2;
    dismiss.position.set(0, mHint ? 204 : 190);
    dismiss.eventMode = 'static';
    dismiss.cursor = 'pointer';
    dismiss.hitArea = new PIXI.Rectangle(-100, -20, 200, 40);
    dismiss.on('pointertap', () => {
      AudioManager.playButtonSound();
      this.hideUnlockPlateConfirmOverlay();
    });
    stage.addChild(dismiss);

    this.unlockPlateConfirmOverlay = root;
    this.fruitLayer.eventMode = 'none';
    this.container.addChild(root);
  }

  private hideUnlockPlateConfirmOverlay(): void {
    if (!this.unlockPlateConfirmOverlay) {
      return;
    }
    const overlay = this.unlockPlateConfirmOverlay;
    this.unlockPlateConfirmOverlay = null;
    overlay.parent?.removeChild(overlay);
    if (!overlay.destroyed) {
      overlay.destroy({ children: true });
    }
    if (!this.isBowlInteractionBlocked()) {
      this.fruitLayer.eventMode = 'static';
    }
  }

  private createInventoryUseButtonBg(): PIXI.Graphics {
    const bg = new PIXI.Graphics();
    bg.name = 'inventoryUseButtonBg';
    return bg;
  }

  private redrawInventoryUseButtonBg(w: number, h: number): void {
    const bg = this.toolHelpInventoryBtn.getChildByName('inventoryUseButtonBg') as PIXI.Graphics | null;
    const oldSp = this.toolHelpInventoryBtn.getChildByName('inventoryUseButtonSprite');
    if (oldSp) this.toolHelpInventoryBtn.removeChild(oldSp);
    if (bg) bg.clear();

    const blueTex = getStorybookModalV2Tex('ctaBlue');
    if (blueTex) {
      const sp = new PIXI.Sprite(blueTex);
      sp.name = 'inventoryUseButtonSprite';
      sp.anchor.set(0.5);
      sp.width = w;
      sp.height = h;
      this.toolHelpInventoryBtn.addChildAt(sp, 0);
      this.toolHelpInventoryText.position.set(0, -3);
      return;
    }
    if (!bg) return;
    const r = h / 2;
    bg.lineStyle(5, 0x154f85, 1);
    bg.beginFill(0x36a4f0, 1);
    bg.drawRoundedRect(-w / 2, -h / 2, w, h, r);
    bg.endFill();
  }

  private useTool(slotIndex: number): void {
    if (!this.loaded) {
      return;
    }
    if (this.toolHelpOverlay.visible) {
      this.hideToolHelpPanel();
    }
    if (this.isBowlInteractionBlocked()) {
      return;
    }
    if (slotIndex === 0) {
      this.toolAddDish();
    } else if (slotIndex === 1) {
      this.toolRemoveAllBuffer();
    } else {
      this.toolShuffleBowl();
    }
  }

  private tryUseInventoryTool(slotIndex: number): void {
    if (!this.loaded || this.isBowlInteractionBlocked()) {
      return;
    }
    const kind = toolKindForIndex(slotIndex);
    const available = this.getToolAvailability(slotIndex);
    if (!available.ok) {
      this.toast(available.message);
      return;
    }
    const result = consumeTool(kind);
    if (!result.consumed) {
      this.toast('道具数量不足');
      this.showToolHelpPanel(slotIndex);
      return;
    }
    analytics.track('tool_inventory_use', {
      tool_kind: kind,
      level_id: this.levelDef?.levelNumber,
      count_after: result.count,
      source: 'inventory',
    });
    this.hideToolHelpPanel();
    this.useTool(slotIndex);
    this.refreshToolInventoryBadges();
  }

  private getToolAvailability(slotIndex: number): { ok: boolean; message: string } {
    if (slotIndex === 0) {
      if (!this.levelDef.allowAddDish) {
        return { ok: false, message: '本关不可用' };
      }
      if (this.bufferSize >= BUFFER_SLOTS_MAX) {
        return { ok: false, message: '菜碟已满（最多7个）' };
      }
      return { ok: true, message: '' };
    }
    if (slotIndex === 1) {
      if (!this.levelDef.allowRemove) {
        return { ok: false, message: '本关不可用' };
      }
      const hasBufferFruit = this.bufferSlots.slice(0, this.bufferSize).some(Boolean);
      if (!hasBufferFruit) {
        return { ok: false, message: '暂存区是空的' };
      }
      return { ok: true, message: '' };
    }
    if (!this.levelDef.allowShuffle) {
      return { ok: false, message: '本关不可用' };
    }
    return { ok: true, message: '' };
  }

  private toast(title: string): void {
    const api = typeof wx !== 'undefined' ? wx : null;
    api?.showToast?.({ title, icon: 'none' });
  }

  private showLevelPassRateHint(levelId: number): void {
    const cached = LevelPassRateService.getLevel(levelId);
    if (cached) {
      this.renderLevelPassRateHint(cached);
    }
    void LevelPassRateService.refreshIfNeeded().then(() => {
      if (cached) {
        return;
      }
      const latest = LevelPassRateService.getLevel(levelId);
      if (latest) {
        this.renderLevelPassRateHint(latest);
      }
    });
  }

  private hideLevelPassRateHint(): void {
    if (this.levelPassRateHintTimer) {
      clearTimeout(this.levelPassRateHintTimer);
      this.levelPassRateHintTimer = null;
    }
    this.levelPassRateHintRoot.visible = false;
    this.levelPassRateHintRoot.removeChildren();
  }

  private renderLevelPassRateHint(rate: {
    pass_rate: number;
    start_users: number;
    clear_users: number;
  }): void {
    if (this.levelPassRateHintTimer) {
      clearTimeout(this.levelPassRateHintTimer);
      this.levelPassRateHintTimer = null;
    }
    this.levelPassRateHintRoot.removeChildren();

    const root = this.levelPassRateHintRoot;
    root.visible = true;
    root.alpha = 1;
    root.position.set(190, Game.logicHeight * 0.41);

    const cardW = 250;
    const cardH = 96;
    const bg = new PIXI.Graphics();
    bg.beginFill(0x4d2b18, 0.92);
    bg.lineStyle(4, 0xf3d38a, 0.95);
    bg.drawRoundedRect(-cardW / 2, -cardH / 2, cardW, cardH, 18);
    bg.endFill();
    bg.beginFill(0x2d170d, 0.22);
    bg.drawRoundedRect(-cardW / 2 + 8, -cardH / 2 + 8, cardW - 16, cardH - 16, 14);
    bg.endFill();
    root.addChild(bg);

    const title = new PIXI.Text('全国通关数据', {
      fontFamily: 'PingFang SC, Microsoft YaHei, Arial, sans-serif',
      fontSize: 18,
      fill: 0xfff0b8,
      fontWeight: '900',
      stroke: 0x2b1b12,
      strokeThickness: 3,
      lineJoin: 'round',
    });
    title.anchor.set(0, 0.5);
    title.position.set(-cardW / 2 + 54, -26);
    root.addChild(title);

    const isRareClear = rate.clear_users < 10;
    const percent = Math.max(0, Math.min(100, Math.round(rate.pass_rate * 100)));
    const mainText = isRareClear ? '通关少于10人' : `通关率 ${percent}%`;
    const detailText = isRareClear ? '过去30天' : `${rate.clear_users.toLocaleString()}人通关`;
    const sourceText = '过去30天计算 · 每日更新';

    const icon = new PIXI.Text('🏆', {
      fontFamily: 'PingFang SC, Microsoft YaHei, Arial, sans-serif',
      fontSize: 28,
      fill: 0xffd66b,
      stroke: 0x2b1b12,
      strokeThickness: 3,
    });
    icon.anchor.set(0.5);
    icon.position.set(-cardW / 2 + 30, -2);
    root.addChild(icon);

    const main = new PIXI.Text(mainText, {
      fontFamily: 'PingFang SC, Microsoft YaHei, Arial, sans-serif',
      fontSize: 24,
      fill: 0xffffff,
      fontWeight: '900',
      stroke: 0x2b1b12,
      strokeThickness: 5,
      lineJoin: 'round',
    });
    main.anchor.set(0, 0.5);
    main.position.set(-cardW / 2 + 54, 2);
    root.addChild(main);

    const detail = new PIXI.Text(detailText, {
      fontFamily: 'PingFang SC, Microsoft YaHei, Arial, sans-serif',
      fontSize: 17,
      fill: 0xfff2c8,
      fontWeight: '800',
      stroke: 0x2b1b12,
      strokeThickness: 3,
      lineJoin: 'round',
    });
    detail.anchor.set(0, 0.5);
    detail.position.set(-cardW / 2 + 54, 28);
    root.addChild(detail);

    const source = new PIXI.Text(sourceText, {
      fontFamily: 'PingFang SC, Microsoft YaHei, Arial, sans-serif',
      fontSize: 13,
      fill: 0xe9cfa0,
      fontWeight: '700',
      stroke: 0x2b1b12,
      strokeThickness: 2,
      lineJoin: 'round',
    });
    source.anchor.set(0, 0.5);
    source.alpha = 0.86;
    source.position.set(-cardW / 2 + 12, 44);
    root.addChild(source);

    this.levelPassRateHintTimer = setTimeout(() => {
      root.visible = false;
      root.removeChildren();
      this.levelPassRateHintTimer = null;
    }, LEVEL_PASS_RATE_HINT_MS);
  }

  private renderMasterAffixHint(masterDef: MasterChallengeLevelDef): void {
    if (this.levelPassRateHintTimer) {
      clearTimeout(this.levelPassRateHintTimer);
      this.levelPassRateHintTimer = null;
    }
    this.levelPassRateHintRoot.removeChildren();

    const root = this.levelPassRateHintRoot;
    root.visible = true;
    root.alpha = 1;
    root.position.set(206, Game.logicHeight * 0.41);

    const cardW = 284;
    const cardH = 98;
    const bg = new PIXI.Graphics();
    bg.beginFill(0x4d2b18, 0.94);
    bg.lineStyle(4, 0xffd56a, 0.98);
    bg.drawRoundedRect(-cardW / 2, -cardH / 2, cardW, cardH, 18);
    bg.endFill();
    root.addChild(bg);

    const icon = new PIXI.Text('👑', {
      fontFamily: 'PingFang SC, Microsoft YaHei, Arial, sans-serif',
      fontSize: 28,
    });
    icon.anchor.set(0.5);
    icon.position.set(-cardW / 2 + 28, -4);
    root.addChild(icon);

    const title = new PIXI.Text(`大师巡回 · 第${masterDef.masterStage}战`, {
      fontFamily: 'PingFang SC, Microsoft YaHei, Arial, sans-serif',
      fontSize: 16,
      fill: 0xffe494,
      fontWeight: '900',
      stroke: 0x2b1b12,
      strokeThickness: 3,
    });
    title.anchor.set(0, 0.5);
    title.position.set(-cardW / 2 + 52, -26);
    root.addChild(title);

    const main = new PIXI.Text(`词条：${masterDef.affixName}`, {
      fontFamily: 'PingFang SC, Microsoft YaHei, Arial, sans-serif',
      fontSize: 22,
      fill: 0xffffff,
      fontWeight: '900',
      stroke: 0x2b1b12,
      strokeThickness: 4,
    });
    main.anchor.set(0, 0.5);
    main.position.set(-cardW / 2 + 52, 2);
    root.addChild(main);

    const desc = new PIXI.Text(`${masterDef.affixDesc} (+${masterDef.affixBonusCoins}币)`, {
      fontFamily: 'PingFang SC, Microsoft YaHei, Arial, sans-serif',
      fontSize: 13,
      fill: 0xfff2c8,
      fontWeight: '800',
      stroke: 0x2b1b12,
      strokeThickness: 2,
    });
    desc.anchor.set(0, 0.5);
    if (desc.width > cardW - 24) {
      desc.scale.set((cardW - 24) / desc.width);
    }
    desc.position.set(-cardW / 2 + 12, 31);
    root.addChild(desc);

    this.levelPassRateHintTimer = setTimeout(() => {
      root.visible = false;
      root.removeChildren();
      this.levelPassRateHintTimer = null;
    }, LEVEL_PASS_RATE_HINT_MS);
  }

  private async runRewardedGameplayAction(scene: string, action: () => void): Promise<void> {
    if (this.rewardedAdBusy) {
      this.toast('广告加载中');
      return;
    }
    this.rewardedAdBusy = true;
    try {
      const result = await showGameplayRewardedAd({
        scene,
        levelId: this.levelDef?.levelNumber,
      });
      if (result === 'completed' || result === 'unavailable') {
        if (result === 'unavailable') {
          recordDailyAdMilestoneView();
        }
        this.hideToolHelpPanel();
        action();
      } else if (result === 'skipped') {
        this.toast('看完广告后才能使用');
      } else {
        this.toast('广告暂不可用，请稍后再试');
      }
    } finally {
      this.rewardedAdBusy = false;
    }
  }

  /** 加菜碟：增加 1 个菜碟位（至多 7 个） */
  private toolAddDish(): void {
    if (!this.levelDef.allowAddDish) {
      this.toast('本关不可用');
      return;
    }
    if (this.bufferSize >= BUFFER_SLOTS_MAX) {
      this.toast('菜碟已满（最多7个）');
      return;
    }
    this.bufferSize += 1;
    this.applyBufferStripLayout();
    this.mountBufferStripTextures();
    this.evaluateBufferPanicState();
    this.toast('已增加1个菜碟');
  }

  /** 移除：把暂存区所有水果扫回碗内 */
  private toolRemoveAllBuffer(): void {
    if (!this.levelDef.allowRemove) {
      this.toast('本关不可用');
      return;
    }
    const occupied: number[] = [];
    for (let i = 0; i < this.bufferSize; i += 1) {
      if (this.bufferSlots[i]) {
        occupied.push(i);
      }
    }
    if (occupied.length === 0) {
      this.toast('暂存区是空的');
      return;
    }
    for (let i = 0; i < occupied.length; i += 1) {
      this.returnBufferFruitToBowl(occupied[i]!, i);
    }
    this.toast('已移除暂存区全部水果');
  }

  private returnBufferFruitToBowl(idx: number, scatterIndex = 0): void {
    const fruit = this.bufferSlots[idx];
    if (!fruit) {
      return;
    }
    this.bufferSlots[idx] = null;
    this.evaluateBufferPanicState();
    const anchor = this.bufferSlotAnchors[idx]!;
    const worldStart = anchor.toGlobal(new PIXI.Point(fruit.x, fruit.y));
    anchor.removeChild(fruit);
    const lp = this.fruitLayer.toLocal(worldStart);
    fruit.position.copyFrom(lp);
    fruit.setBowlBaseScale(this.randomBowlFruitScale(fruit.fruitId));
    fruit.rotation = Math.random() * Math.PI * 2;
    fruit.angularVel = this.randomInRange(-0.32, 0.32);
    this.mountFruitInBowlLayer(fruit, true);
    fruit.phase = 'bowl';
    fruit.bufferSlotIndex = null;
    fruit.picked = false;
    fruit.eventMode = 'static';
    fruit.cursor = 'pointer';
    /** Remove 把冻果送回碗里时一并解冻：避免「碗里还飘着冰块水果」误导玩家 */
    if (fruit.frozen) {
      fruit.setFrozen(false);
    }
    const p = this.randomBowlPoint();
    const duration = 0.26;
    let elapsed = 0;
    const fromX = fruit.x;
    const fromY = fruit.y;
    const arc = 18 + (scatterIndex % 3) * 8;
    const ticker = () => {
      elapsed += Game.ticker.deltaMS / 1000;
      const t = Math.min(elapsed / duration, 1);
      const eased = 1 - (1 - t) * (1 - t);
      fruit.x = fromX + (p.x - fromX) * eased;
      fruit.y = fromY + (p.y - fromY) * eased - Math.sin(t * Math.PI) * arc;
      if (t >= 1) {
        Game.ticker.remove(ticker);
        fruit.velocityX = this.randomInRange(-10, 10);
        fruit.velocityY = this.randomInRange(-7, 7);
      }
    };
    Game.ticker.add(ticker);
  }

  /** 打乱：先解冻所有冻果，再随机换位并驱动上下层交叉浮沉动画 */
  private toolShuffleBowl(): void {
    if (!this.levelDef.allowShuffle) {
      this.toast('本关不可用');
      return;
    }
    this.unfreezeAllFrozenFruits();
    this.shuffleStirPlans.clear();
    this.shuffleDepthSwapSec = SHUFFLE_DEPTH_SWAP_SEC;
    this.shuffleIceResurfaceSec = SHUFFLE_ICE_RESURFACE_SEC;
    this.soupDisturbanceSec = Math.max(this.soupDisturbanceSec, SHUFFLE_SOUP_DISTURBANCE_SEC);
    this.liquidFlow.triggerSurge(2.0);
    this.soupEdgeWaveBoostSec = Math.max(this.soupEdgeWaveBoostSec, SHUFFLE_SOUP_EDGE_BOOST_SEC);
    Haptics.medium();
    const { hx, hy } = this.getSoupVisualHalfExtents();
    this.bowlVfxLayer.playShuffleStir(this.bowlCenter.x, this.bowlCenter.y + 6, hx, hy);
    this.spawnShuffleStirRipples();
    const shuffleTargets = this.fruits.filter(
      (fruit) => fruit.phase === 'bowl' && !fruit.picked && !fruit.hiddenReserve,
    );
    const shufflePoints = this.spreadBowlPoints(shuffleTargets.length);
    shuffleTargets.forEach((fruit, index) => {
      const p = shufflePoints[index] ?? this.randomBowlPoint();
      fruit.containerZone = p.zone;
      fruit.velocityX = this.randomInRange(-8, 8);
      fruit.velocityY = this.randomInRange(-6, 6);
      const depthJitter = (fruit.depthJitter - 0.0005) * 0.06;
      const depthStagger = (index % 7) * 0.045;
      if (fruit.fruitId === ICE_CUBE_ID) {
        this.moveFruitToSoupLayer(fruit, this.submergedFruitLayer);
        fruit.soupDepth = 0.12;
        fruit.soupDepthVel = 0;
        fruit.targetSoupDepth = 0.12;
      } else if (fruit.parent === this.surfaceFruitLayer) {
        const fromDepth = Math.max(fruit.soupDepth, 0.78 + depthJitter);
        fruit.soupDepth = fromDepth;
        fruit.soupDepthVel = 0;
        fruit.targetSoupDepth = SHUFFLE_SINK_TARGET_DEPTH + depthJitter;
        this.shuffleStirPlans.set(fruit, {
          fromDepth,
          toDepth: SHUFFLE_SINK_TARGET_DEPTH + depthJitter,
          fromX: fruit.x,
          fromY: fruit.y,
          toX: p.x,
          toY: p.y,
          depthStagger,
        });
      } else if (fruit.parent === this.submergedFruitLayer || fruit.parent === this.midFruitLayer) {
        const fromDepth = Math.min(fruit.soupDepth, 0.22 - depthJitter);
        fruit.soupDepth = fromDepth;
        fruit.soupDepthVel = 0;
        fruit.targetSoupDepth = SHUFFLE_FLOAT_TARGET_DEPTH - depthJitter;
        this.shuffleStirPlans.set(fruit, {
          fromDepth,
          toDepth: SHUFFLE_FLOAT_TARGET_DEPTH - depthJitter,
          fromX: fruit.x,
          fromY: fruit.y,
          toX: p.x,
          toY: p.y,
          depthStagger,
        });
      }
    });
  }

  private easeInOutCubic(t: number): number {
    const x = Math.max(0, Math.min(1, t));
    return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
  }

  /** 搅拌专用：缓动位移 + 上下浮沉，与汤面特效同频 */
  private applyShuffleStirAnimation(_dt: number): void {
    if (this.shuffleStirPlans.size <= 0) {
      return;
    }
    const progress = 1 - this.shuffleDepthSwapSec / SHUFFLE_DEPTH_SWAP_SEC;
    const moveT = this.easeOutCubic(Math.min(1, progress / SHUFFLE_MOVE_PHASE_RATIO));

    for (const [fruit, plan] of this.shuffleStirPlans) {
      if (fruit.phase !== 'bowl' || fruit.picked || fruit.hiddenReserve) {
        continue;
      }
      fruit.x = plan.fromX + (plan.toX - plan.fromX) * moveT;
      fruit.y = plan.fromY + (plan.toY - plan.fromY) * moveT;

      const depthSpan = Math.max(0.08, 1 - plan.depthStagger * 0.85);
      const depthRaw = Math.max(0, Math.min(1, (progress - plan.depthStagger) / depthSpan));
      const depthT = this.easeInOutCubic(depthRaw);
      fruit.soupDepth = plan.fromDepth + (plan.toDepth - plan.fromDepth) * depthT;
      fruit.soupDepthVel = 0;
      fruit.targetSoupDepth = plan.toDepth;
      this.syncFruitLayerFromSoupDepth(fruit);
      this.applyFruitSoupVisual(fruit, progress, plan);
    }
  }

  private spawnShuffleStirRipples(): void {
    const { hx, hy } = this.getSoupVisualHalfExtents();
    const cx = this.bowlCenter.x;
    const cy = this.bowlCenter.y + 4;
    const waves = [
      { delay: 0, rx: hx * 0.14, ry: hy * 0.06, duration: 0.92, width: 6.5, alpha: 0.72 },
      { delay: 0.18, rx: hx * 0.24, ry: hy * 0.1, duration: 1.08, width: 5.2, alpha: 0.64 },
      { delay: 0.36, rx: hx * 0.34, ry: hy * 0.14, duration: 1.22, width: 4.2, alpha: 0.56 },
      { delay: 0.54, rx: hx * 0.44, ry: hy * 0.18, duration: 1.36, width: 3.4, alpha: 0.48 },
      { delay: 0.72, rx: hx * 0.52, ry: hy * 0.21, duration: 1.48, width: 2.8, alpha: 0.4 },
    ] as const;

    for (const wave of waves) {
      while (this.soupTapRippleItems.length >= TAP_SOUP_RIPPLE_MAX) {
        const oldest = this.soupTapRippleItems.shift();
        oldest?.parent?.removeChild(oldest);
      }
      const ripple = new PIXI.Graphics() as SoupTapRipple;
      ripple.position.set(cx, cy);
      ripple.rotation = (Math.random() - 0.5) * 0.5;
      ripple.elapsedSec = 0;
      ripple.delaySec = wave.delay;
      ripple.durationSec = wave.duration;
      ripple.baseRx = wave.rx;
      ripple.baseRy = wave.ry;
      ripple.baseAlpha = wave.alpha;
      ripple.color = 0xe8fbff;
      ripple.lineWidth = wave.width;
      ripple.spin = (Math.random() < 0.5 ? -1 : 1) * (0.32 + Math.random() * 0.18);
      ripple.eventMode = 'none';
      this.soupTapRippleLayer.addChild(ripple);
      this.soupTapRippleItems.push(ripple);
    }
  }

  private bowlTextureKey(fruitId: FruitId): string {
    return fruitId;
  }

  private pickInitialVisibleIndexes(ids: FruitId[]): Set<number> {
    const visible = new Set<number>();

    /**
     * 冰块是纯阻挡道具：必须全部可见、强制浮在上层（详见 update 中的 ICE 抬层逻辑）。
     * 藏在底层的冰块无法对玩家形成阻挡，违背设计意图。
     */
    let iceVisibleCount = 0;
    ids.forEach((id, index) => {
      if (id === ICE_CUBE_ID) {
        visible.add(index);
        iceVisibleCount += 1;
      }
    });

    const configured = Math.min(
      this.levelDef.initialVisibleCount ?? ids.length,
      MAX_SIMULTANEOUS_BOWL_VISIBLE,
    );
    /** visibleTarget 是「普通水果」总可见数（上限 26 颗，确保饱满大果间露出 35%+ 轻盈流动水面）；冰块独立不挤占该名额 */
    const visibleTarget = Math.min(
      ids.length,
      Math.max(configured, this.parallelPlateCount * this.orderSize + 4) + iceVisibleCount,
    );

    const activeNeeds: Partial<Record<FruitId, number>> = {};
    for (let p = 0; p < this.parallelPlateCount; p += 1) {
      const order = this.parallelOrders[p as PlateIdx];
      if (!order) {
        continue;
      }
      activeNeeds[order.fruitId] = (activeNeeds[order.fruitId] ?? 0) + Math.max(1, this.orderSize - order.progress);
    }

    ids.forEach((id, index) => {
      if (visible.has(index)) {
        return;
      }
      const need = activeNeeds[id] ?? 0;
      if (need <= 0 || visible.size >= visibleTarget) {
        return;
      }
      visible.add(index);
      activeNeeds[id] = need - 1;
    });

    for (const index of shuffle(ids.map((_, i) => i))) {
      if (visible.size >= visibleTarget) {
        break;
      }
      visible.add(index);
    }
    return visible;
  }

  private markFruitAsHiddenReserve(fruit: FruitItem): void {
    fruit.hiddenReserve = true;
    fruit.visible = false;
    fruit.eventMode = 'none';
    fruit.cursor = 'default';
    fruit.scale.set(fruit.scale.x * 0.68);
    fruit.velocityX = this.randomInRange(-2.4, 2.4);
    fruit.velocityY = this.randomInRange(-1.8, 1.8);
    this.hiddenReserveFruits.push(fruit);
  }

  /**
   * 从本关订单库存里挑 N 颗标记为冻果。
   * 冻果仍然占用订单库存，必须点击进 buffer 并解冻后才能交付，不能作为通关后的多余水果。
   */
  private pickFrozenFruitIndexes(ids: FruitId[]): Set<number> {
    const count = Math.max(0, this.levelDef.frozenCount ?? 0);
    if (count <= 0) {
      return new Set();
    }
    const candidates = ids
      .map((id, index) => ({ id, index }))
      .filter(({ id }) => !NON_ORDER_FRUIT_IDS.has(id));
    return new Set(shuffle(candidates).slice(0, count).map(({ index }) => index));
  }

  /**
   * 解冻本关所有冻果：暂存碟与碗内冻果都清除 frozen 标记并隐藏冰块层。
   * 随后立即触发一次 tryConsumeOrderFromBuffer，让解冻后的暂存水果按常规规则匹配订单飞盘。
   */
  private unfreezeAllFrozenFruits(): void {
    let any = false;
    for (let i = 0; i < this.bufferSize; i += 1) {
      const slot = this.bufferSlots[i];
      if (slot && slot.frozen) {
        slot.setFrozen(false);
        any = true;
      }
    }
    for (const fruit of this.fruits) {
      if (fruit.frozen) {
        fruit.setFrozen(false);
        any = true;
      }
    }
    if (any && !this.isBowlInteractionBlocked()) {
      this.tryConsumeOrderFromBuffer();
    }
  }

  private startRound(): void {
    this.hideToolHelpPanel();
    this.hideUnlockPlateConfirmOverlay();
    this.hideQuickUnlockBar();
    this.quickUnlockBarShownThisRound = false;
    this.hideLevelPassRateHint();
    this.failSettlementOverlay.hide();
    this.badgeUnlockOverlay.hide();
    this.reviveOverlay.hide();
    this.levelClearOverlay.hide();
    this.bufferFlightBusy = false;
    this.cancelAllPlateTransitions();
    this.submergedFruitLayer.removeChildren();
    this.midFruitLayer.removeChildren();
    this.surfaceFruitLayer.removeChildren();
    this.flyingFruitLayer.removeChildren();
    this.bowlWaterlineFxLayer.clearAll();
    this.liquidFlow.clearRipples();
    this.ambientWaterlineAccumSec = 0;
    this.ambientSimmerAccumSec = 0;
    this.fruits = [];
    this.hiddenReserveFruits = [];
    this.pendingBufferSlotIndexes.clear();
    this.pendingOrderPlateCounts = [0, 0, 0, 0];
    this.driftAccumSec = 0;
    this.shuffleDepthSwapSec = 0;
    this.shuffleIceResurfaceSec = 0;
    this.shuffleStirPlans.clear();

    for (const anchor of this.bufferSlotAnchors) {
      anchor.removeChildren();
    }
    this.exitBufferPanic();

    this.worldFlavorCtrl.clear();
    this.worldVictoryOverlay.hide();
    if (this.isWorldPotMode) {
      const target = getPendingWorldPotSession();
      this.activeWorldCtx = buildWorldPotRoundContext(target.countryId, target.stageNumber);
      this.activeMasterChallenge = null;
      this.levelDef = this.activeWorldCtx.levelDef;
      this.activeContainerShape = this.activeWorldCtx.country.containerShape;
    } else if (this.isUsingMasterMode()) {
      this.activeWorldCtx = null;
      this.activeMasterChallenge = getMasterChallengeDef(getMasterTourStage());
      this.levelDef = this.activeMasterChallenge;
      this.activeContainerShape = this.levelDef.containerShape ?? 'circle';
    } else {
      this.activeWorldCtx = null;
      this.activeMasterChallenge = null;
      this.levelDef = getBowlLevelDef(getBowlLevelIndex());
      this.activeContainerShape = this.levelDef.containerShape ?? 'circle';
    }
    this.applySceneThemeForLevel();
    this.applyBowlArtTextures();
    this.hasShownClearForRound = false;
    this.idleOrderHintSec = 0;
    this.orderComboCount = 0;
    this.lastOrderCompleteAtMs = 0;
    this.coinBar.refresh();
    // 关卡进入打点：每次 startRound 都算一次新的尝试（失败重试也会重新打）
    this.roundStartTs = Date.now();
    analytics.track(EVENT_NAMES.LEVEL_START, {
      level_id: this.activeMasterChallenge
        ? BOWL_LEVEL_COUNT + this.activeMasterChallenge.masterStage
        : getBowlLevelIndex() + 1,
      level_name: this.levelDef.displayName,
    });
    if (this.activeMasterChallenge) {
      this.renderMasterAffixHint(this.activeMasterChallenge);
    } else {
      // 保持局内果碗画面与新手引导 100% 清爽聚焦，不再弹出突兀的深棕「全国通关数据」悬浮框
      this.hideLevelPassRateHint();
    }
    this.levelFruitIds = this.levelDef.fruitIds.slice();
    this.orderFruitIds = this.levelFruitIds.filter((id) => !NON_ORDER_FRUIT_IDS.has(id));
    this.orderSize = this.levelDef.orderTarget;
    this.bufferSize = Math.max(1, Math.min(this.levelDef.bufferSize, BUFFER_SLOTS_MAX));
    this.bufferSlots = Array.from({ length: BUFFER_SLOTS_MAX }, () => null);
    this.resetThirdPlateForRound();

    this.remainingCounts = {} as Record<FruitId, number>;
    for (const id of this.orderFruitIds) {
      this.remainingCounts[id] = this.levelDef.copiesPerFruit;
    }

    this.ordersRemaining = this.getInitialOrderCountForLevel();
    this.totalOrdersForProgress = this.ordersRemaining;
    this.initParallelOrders();

    const ids = shuffle(
      [
        ...this.levelFruitIds.flatMap((id) =>
          Array.from({ length: this.levelDef.copiesPerFruit }, () => id),
        ),
        ...Array.from({ length: this.levelDef.iceCount ?? 0 }, () => ICE_CUBE_ID),
      ],
    );
    const frozenIndexes = this.pickFrozenFruitIndexes(ids);
    const frostTexture = TextureCache.get(ICE_CUBE_ID);
    const visibleIndexes = this.pickInitialVisibleIndexes(ids);
    const spawnPoints = this.spreadBowlPoints(ids.length);

    ids.forEach((fruitId, index) => {
      const config = this.getIngredientConfig(fruitId);
      const key = this.bowlTextureKey(fruitId);
      const texture = TextureCache.get(key) ?? TextureCache.get(fruitId);
      const fruit = new FruitItem(config, texture);
      const point = spawnPoints[index] ?? this.randomBowlPoint();
      fruit.position.set(point.x, point.y);
      fruit.containerZone = point.zone;
      fruit.setBowlBaseScale(this.randomBowlFruitScale(fruit.fruitId));
      fruit.rotation = Math.random() * Math.PI * 2;
      fruit.angularVel = this.randomInRange(-0.18, 0.18);
      fruit.velocityX = this.randomInRange(-10, 10);
      fruit.velocityY = this.randomInRange(-7, 7);
      fruit.zIndex = index;
      fruit.phase = 'bowl';
      fruit.bufferSlotIndex = null;
      if (frozenIndexes.has(index)) {
        fruit.setFrostTexture(frostTexture);
        fruit.setFrozen(true);
      }
      fruit.on('pointertap', () => {
        this.pickFruit(fruit);
      });
      this.fruits.push(fruit);
      if (!visibleIndexes.has(index)) {
        this.markFruitAsHiddenReserve(fruit);
      }
      this.mountFruitInBowlLayer(fruit);
    });
    this.revealHiddenReserveForActiveOrders();

    this.hudLevelText.text = this.levelDef.displayName;
    this.applyBufferStripLayout();
    this.mountBufferStripTextures();
    this.refreshHud();
    this.fruitLayer.eventMode = 'static';
    this.refreshToolInventoryBadges();

    if (this.activeWorldCtx) {
      const { hx, hy } = this.getFruitSoupHalfExtents();
      this.worldFlavorCtrl.setupForRound(
        this.activeWorldCtx,
        this.fruits,
        this.bowlCenter,
        hx,
        hy,
        (px, py) => {
          this.bowlVfxLayer.playTapRipple(px, py, 'order', 0xffe49c);
        },
      );
      this.endTutorial();
      const bodyFillH =
        this.activeWorldCtx.country.id === 'tokyo'
          ? 0.958
          : this.activeWorldCtx.country.id === 'bangkok'
            ? 0.825
            : this.activeWorldCtx.country.id === 'sichuan'
              ? 0.799
              : this.activeWorldCtx.country.id === 'italy'
                ? 0.792
                : 0.781;
      const potOuterHalfH = this.soupSprite.visible && this.soupSprite.height > 16
        ? this.soupSprite.height * bodyFillH * 0.5
        : this.getSoupVisualHalfExtents().hy + 44;
      const hintY = Math.max(
        Math.round(this.orderProgressRoot.y + 34),
        Math.round(this.bowlCenter.y - potOuterHalfH - 18),
      );
      this.spawnNonBlockingGuideHint(
        `${this.activeWorldCtx.country.potTitle} · ${this.activeWorldCtx.country.mechanicName}`,
        hintY,
        2.6,
      );
    } else {
      const creamLidCount = this.levelDef.creamLidCount ?? 0;
      const linkedPairCount = this.levelDef.linkedPairCount ?? 0;
      if (creamLidCount > 0 || linkedPairCount > 0) {
        const { hx, hy } = this.getFruitSoupHalfExtents();
        this.worldFlavorCtrl.setupForMainBowlRound(
          {
            creamLidCount,
            linkedPairCount,
            containerShape: this.activeContainerShape,
          },
          this.fruits,
          this.bowlCenter,
          hx,
          hy,
          (px, py) => {
            this.bowlVfxLayer.playTapRipple(px, py, 'order', 0xfff5e4);
          },
        );
      }
      this.queueMechanicIntrosForLevel();
      this.runNextMechanicIntroOrTutorial();
    }
    this.playRoundEntranceChoreography();
  }

  /** 开局分层灵动入场演出：订单气泡左→右弹现 + 鲜果分批扑通落碗激起酸奶涟漪 + 道具栏上弹（100% 非阻塞） */
  private playRoundEntranceChoreography(): void {
    if (this.roundEntranceTicker) {
      Game.ticker.remove(this.roundEntranceTicker);
      this.roundEntranceTicker = null;
    }

    const visibleFruits = this.fruits.filter((f) => !f.hiddenReserve && f.phase === 'bowl');
    const fruitEntries = visibleFruits.map((f, idx) => ({
      fruit: f,
      delay: 0.05 + (idx % 12) * 0.022 + Math.floor(idx / 12) * 0.04,
      dur: 0.28,
      rippled: false,
    }));
    for (const fe of fruitEntries) {
      fe.fruit.alpha = 0;
    }

    const bubbleEntries = this.orderViews
      .filter((v) => v.container.visible)
      .map((v, idx) => ({
        node: v.container,
        baseY: v.container.y,
        delay: 0.02 + idx * 0.045,
        dur: 0.24,
      }));
    for (const be of bubbleEntries) {
      be.node.alpha = 0;
      be.node.y = be.baseY - 18;
    }

    const toolEntries = this.toolSlots.map((slot, idx) => ({
      node: slot,
      baseY: slot.y,
      delay: 0.1 + idx * 0.055,
      dur: 0.26,
    }));
    for (const te of toolEntries) {
      te.node.alpha = 0;
      te.node.y = te.baseY + 34;
    }

    let elapsed = 0;
    const maxDur = 0.62;
    const tick = (): void => {
      if (!this.container.parent || this.container.destroyed) {
        Game.ticker.remove(tick);
        this.roundEntranceTicker = null;
        return;
      }
      elapsed += Math.min(0.05, Game.ticker.deltaMS / 1000);

      for (const be of bubbleEntries) {
        if (be.node.destroyed) continue;
        const p = Math.max(0, Math.min(1, (elapsed - be.delay) / be.dur));
        const ease = 1 - Math.pow(1 - p, 3);
        be.node.alpha = p;
        be.node.y = be.baseY - (1 - ease) * 18;
      }

      for (const fe of fruitEntries) {
        if (fe.fruit.destroyed || fe.fruit.phase !== 'bowl' || fe.fruit.picked) continue;
        const p = Math.max(0, Math.min(1, (elapsed - fe.delay) / fe.dur));
        if (p <= 0) {
          fe.fruit.alpha = 0;
          continue;
        }
        fe.fruit.alpha = Math.min(1, p * 1.8);
        const pop = p < 0.72
          ? 0.45 + (p / 0.72) * 0.68
          : 1.13 - ((p - 0.72) / 0.28) * 0.13;
        fe.fruit.scale.set(fe.fruit.baseBowlScale * pop);
        if (!fe.rippled && p >= 0.68) {
          fe.rippled = true;
          this.liquidFlow.spawnSoftRipple(fe.fruit.x, fe.fruit.y, {
            startRadius: 16,
            endRadius: 56,
            durationSec: 0.52,
            alpha: 0.28,
            count: 1,
            tintHex: this.getLiquidFlowPalette().waveletHex,
          });
        }
      }

      for (const te of toolEntries) {
        if (te.node.destroyed) continue;
        const p = Math.max(0, Math.min(1, (elapsed - te.delay) / te.dur));
        const ease = 1 - Math.pow(1 - p, 3);
        te.node.alpha = p;
        te.node.y = te.baseY + (1 - ease) * 34;
      }

      if (elapsed >= maxDur) {
        for (const be of bubbleEntries) {
          if (!be.node.destroyed) {
            be.node.alpha = 1;
            be.node.y = be.baseY;
          }
        }
        for (const fe of fruitEntries) {
          if (!fe.fruit.destroyed && fe.fruit.phase === 'bowl' && !fe.fruit.picked) {
            fe.fruit.alpha = 1;
            fe.fruit.scale.set(fe.fruit.baseBowlScale);
          }
        }
        for (const te of toolEntries) {
          if (!te.node.destroyed) {
            te.node.alpha = 1;
            te.node.y = te.baseY;
          }
        }
        Game.ticker.remove(tick);
        this.roundEntranceTicker = null;
      }
    };
    this.roundEntranceTicker = tick;
    Game.ticker.add(tick);
  }

  /**
   * 把当前关该解锁的机制名压入队列：
   *   - 关卡含此机制（ice/frozenCount>0）；
   *   - 玩家本机尚未看过对应说明面板。
   * 设计上首关命中点是 BOWL_LEVELS 里第一关含该机制的关卡（默认 ice 在 L3、frozen 在 L5），
   * 但即便玩家跳关或后端重排，只要进到含该机制的关卡而未看过，就会补弹一次。
   */
  private queueMechanicIntrosForLevel(): void {
    this.pendingMechanicIntros = [];
    if (!this.levelDef) {
      return;
    }
    if ((this.levelDef.iceCount ?? 0) > 0 && !isMechanicIntroSeen('ice')) {
      this.pendingMechanicIntros.push('ice');
    }
    if ((this.levelDef.frozenCount ?? 0) > 0 && !isMechanicIntroSeen('frozen')) {
      this.pendingMechanicIntros.push('frozen');
    }
    if ((this.levelDef.creamLidCount ?? 0) > 0 && !isMechanicIntroSeen('cream_lid')) {
      this.pendingMechanicIntros.push('cream_lid');
    }
    if ((this.levelDef.linkedPairCount ?? 0) > 0 && !isMechanicIntroSeen('linked_pair')) {
      this.pendingMechanicIntros.push('linked_pair');
    }
  }

  /**
   * 从队列里弹出下一个机制说明：弹完所有再去触发新手引导。
   * 期间通过 mechanicIntroOverlay 接管点击，玩法层冻结。
   */
  private runNextMechanicIntroOrTutorial(): void {
    const next = this.pendingMechanicIntros.shift();
    if (!next) {
      this.tryStartFirstLevelTutorial();
      this.tryStartSecondLevelOrderPlatesTutorial();
      return;
    }
    const content = this.buildMechanicIntroContent(next);
    if (!content) {
      markMechanicIntroSeen(next);
      this.runNextMechanicIntroOrTutorial();
      return;
    }
    this.fruitLayer.eventMode = 'none';
    this.exitBufferPanic();
    this.mechanicIntroOverlay.show(content, () => {
      markMechanicIntroSeen(next);
      this.fruitLayer.eventMode = 'static';
      this.runNextMechanicIntroOrTutorial();
      this.evaluateBufferPanicState();
    });
  }

  private buildMechanicIntroContent(kind: MechanicIntroKind): BowlMechanicIntroContent | null {
    if (kind === 'ice') {
      const iceTexture = TextureCache.get(ICE_CUBE_ID);
      return {
        title: '新机制：冰块',
        body: '冰块不能交付订单。\n注意不要不小心放入暂存碟哦。',
        iconBuilder: () =>
          buildIntroIcon({ texture: iceTexture, fallbackFill: 0xa9d8ff }),
      };
    }
    if (kind === 'frozen') {
      const sampleFruitId = this.orderFruitIds[0];
      const fruitTexture = sampleFruitId
        ? TextureCache.get(sampleFruitId) ?? null
        : null;
      const frostTexture = TextureCache.get(ICE_CUBE_ID);
      return {
        title: '新机制：冻果',
        body:
          `被冻住的水果叫「冻果」。\n` +
          `放进暂存碟 10 秒融化，每完成 1 盘订单还能加速破冰哦！`,
        iconBuilder: () =>
          buildIntroIcon({
            texture: fruitTexture,
            withFrost: true,
            frostTexture,
            fallbackFill: 0xffd1a1,
          }),
      };
    }
    if (kind === 'cream_lid') {
      const cloudTexture = TextureCache.get('bowl_prop_cream_cloud') ?? null;
      return {
        title: '新机制：厚奶盖云',
        body: '蓬松奶盖云会盖住碗面视野。\n轻点啵唧撇开，每交 1 盘订单也会自动吹散 1 朵！',
        iconBuilder: () =>
          buildIntroIcon({
            texture: cloudTexture,
            fallbackFill: 0xfff3de,
          }),
      };
    }
    if (kind === 'linked_pair') {
      const idA = this.orderFruitIds[0];
      const idB = this.orderFruitIds[1] ?? idA;
      const texA = idA ? TextureCache.get(idA) ?? null : null;
      const texB = idB ? TextureCache.get(idB) ?? null : null;
      return {
        title: '新机制：糖葫芦双拼串',
        body: '同一根竹签串着两颗鲜果甜品。\n轻点任意一颗即可双连捞起，巧配订单效率翻倍！',
        iconBuilder: () => {
          const wrap = new PIXI.Container();
          const stick = new PIXI.Graphics();
          stick.lineStyle(9, 0x5c3214, 0.95);
          stick.moveTo(-54, 46);
          stick.lineTo(54, -46);
          stick.lineStyle(5, 0xf2cb7c, 1);
          stick.moveTo(-52, 44);
          stick.lineTo(52, -44);
          wrap.addChild(stick);
          const mountBall = (tex: PIXI.Texture | null, x: number, y: number, tint: number): void => {
            if (tex && tex !== PIXI.Texture.EMPTY && tex.width > 4) {
              const sp = new PIXI.Sprite(tex);
              sp.anchor.set(0.5);
              sp.scale.set(66 / Math.max(tex.width, tex.height));
              sp.position.set(x, y);
              wrap.addChild(sp);
            } else {
              const g = new PIXI.Graphics();
              g.beginFill(tint);
              g.lineStyle(3, 0x4a2210, 1);
              g.drawCircle(x, y, 24);
              g.endFill();
              wrap.addChild(g);
            }
          };
          mountBall(texA, -22, 18, 0xf7798e);
          mountBall(texB, 22, -18, 0xffbe55);
          return wrap;
        },
      };
    }
    return null;
  }

  /**
   * 第一关引导 v2（零锁屏废话，开局第 1 根手指下去即飞果给正反馈）：
   * - 同时双洞高亮「上方第 1 份订单气泡」+「碗内第 1 颗匹配鲜果」，手指直指鲜果；
   * - 玩家依次点完本单 3 颗鲜果完成首单交餐后，立刻结束引导自由畅玩。
   */
  private tryStartFirstLevelTutorial(): void {
    this.endTutorial();
    if (!this.levelDef || this.levelDef.levelNumber !== 1) {
      return;
    }
    if (isFirstLevelTutorialDone()) {
      return;
    }
    const firstOrder = this.parallelOrders[0];
    if (!firstOrder) {
      return;
    }
    const matchExists = this.fruits.some(
      (f) =>
        f.fruitId === firstOrder.fruitId &&
        f.phase === 'bowl' &&
        !f.picked &&
        !f.hiddenReserve,
    );
    if (!matchExists) {
      return;
    }
    this.tutorialActive = true;
    this.tutorialPlateIdx = 0;
    this.tutorialOverlay.show();
    this.advanceTutorialToFruitStep();
  }

  /**
   * 第二关：改为非阻塞金光轻提示（绝不黑屏锁住玩家操作！），
   * 突出 4 个并行订单盘同时开单，让玩家立刻开捞。
   */
  private tryStartSecondLevelOrderPlatesTutorial(): void {
    if (this.tutorialActive) {
      return;
    }
    if (!this.levelDef || this.levelDef.levelNumber !== 2) {
      return;
    }
    if (isSecondLevelOrderPlatesTutorialDone()) {
      return;
    }
    if (this.parallelPlateCount < 4) {
      return;
    }
    markSecondLevelOrderPlatesTutorialDone();
    this.spawnNonBlockingGuideHint('4 盘同时开单，出餐翻倍！', this.orderPlateRowY, 2.5);
  }

  /** 非阻塞无框绘本轻提示（用于首次暂存提醒、L2 多盘提示等，零程序椭圆框、不打断操作！） */
  private spawnNonBlockingGuideHint(text: string, y: number, durationSec = 2.6): void {
    const W = Game.logicWidth;
    const wrap = new PIXI.Container();
    wrap.position.set(Math.round(W / 2), Math.round(y));
    wrap.eventMode = 'none';
    wrap.zIndex = 9500;

    const txt = new PIXI.Text(text, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 25,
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

    const halo = createSoftWarmAuraSprite(Math.min(W - 24, Math.ceil(txt.width * 1.15) + 40), 0x1d0c05, 0.52);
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
      } else if (elapsed < durationSec - 0.38) {
        wrap.alpha = 1;
        wrap.scale.set(1);
      } else if (elapsed < durationSec) {
        const p = (elapsed - (durationSec - 0.38)) / 0.38;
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

  /** 第一步即直点：双洞同亮订单气泡与碗内匹配鲜果，玩家第 1 下就飞果交单 */
  private advanceTutorialToFruitStep(): void {
    if (!this.tutorialActive) {
      return;
    }
    const order = this.parallelOrders[0];
    if (!order) {
      this.endTutorial(true);
      return;
    }
    const fruitName = this.getIngredientConfig(order.fruitId)?.label ?? '对应食材';
    this.tutorialStep = 'fruit';
    this.tutorialOverlay.enableTapCatcher(null);
    this.tutorialOverlay.setHandFacing('down');
    this.tutorialOverlay.setCaption(`点「${fruitName}」凑齐 ${this.orderSize} 份交单`);
    this.pickNextTutorialFruitTarget();
  }

  /** 在剩余水果里挑下一个引导目标；找不到则结束引导 */
  private pickNextTutorialFruitTarget(): void {
    if (!this.tutorialActive || this.tutorialStep !== 'fruit') {
      return;
    }
    const order = this.parallelOrders[0];
    if (!order) {
      this.endTutorial(true);
      return;
    }
    const target = this.fruits.find(
      (f) =>
        f.fruitId === order.fruitId &&
        f.phase === 'bowl' &&
        !f.picked &&
        !f.hiddenReserve,
    );
    if (!target) {
      this.endTutorial(true);
      return;
    }
    this.tutorialTargetFruit = target;
    this.refreshTutorialHighlight();
  }

  /** 在 finishOrderCommitForFruit 末尾调用：推进到下一颗或结束引导 */
  private onTutorialFruitDelivered(plateIdx: PlateIdx): void {
    if (!this.tutorialActive || this.tutorialStep !== 'fruit') {
      return;
    }
    if (this.tutorialPlateIdx !== null && plateIdx !== this.tutorialPlateIdx) {
      return;
    }
    /** 当前订单已交付到位（finishOrderCommitForFruit 增量后再触发本回调） */
    const order = this.parallelOrders[plateIdx];
    if (!order || order.progress >= this.orderSize) {
      this.endTutorial(true);
      return;
    }
    this.pickNextTutorialFruitTarget();
  }

  /** 引导结束：清状态 + 隐藏 overlay；可选标记为已完成 */
  private endTutorial(persistDone = false): void {
    if (persistDone) {
      markFirstLevelTutorialDone();
    }
    this.tutorialActive = false;
    this.tutorialStep = null;
    this.tutorialTargetFruit = null;
    this.tutorialPlateIdx = null;
    this.tutorialOverlay.hide();
  }

  /** 把高亮 / 手指同步到当前目标（订单气泡或目标水果） */
  private refreshTutorialHighlight(): void {
    if (!this.tutorialActive) {
      return;
    }
    if (this.tutorialStep === 'order') {
      const view = this.orderViews[0];
      if (!view) {
        return;
      }
      const local = this.container.toLocal(
        view.container.toGlobal(new PIXI.Point(ORDER_BUBBLE_W / 2, ORDER_BUBBLE_H / 2)),
      );
      this.tutorialOverlay.setHighlight({
        kind: 'rect',
        cx: local.x,
        cy: local.y,
        w: ORDER_BUBBLE_W + 22,
        h: ORDER_BUBBLE_H + 22,
        cornerR: 22,
      });
      return;
    }
    if (this.tutorialStep === 'fruit') {
      const target = this.tutorialTargetFruit;
      if (!target || !target.parent || target.picked || target.phase !== 'bowl') {
        this.pickNextTutorialFruitTarget();
        return;
      }
      const world = target.toGlobal(new PIXI.Point(0, 0));
      const local = this.container.toLocal(world);
      const radius = Math.max(54, Math.min(92, 48 * Math.max(target.scale.x, 0.9)));
      const fruitHole = {
        kind: 'circle' as const,
        cx: local.x,
        cy: local.y,
        r: radius,
      };
      const view = this.orderViews[0];
      if (view) {
        const orderLocal = this.container.toLocal(
          view.container.toGlobal(new PIXI.Point(ORDER_BUBBLE_W / 2, ORDER_BUBBLE_H / 2)),
        );
        const orderHole = {
          kind: 'rect' as const,
          cx: orderLocal.x,
          cy: orderLocal.y,
          w: ORDER_BUBBLE_W + 20,
          h: ORDER_BUBBLE_H + 20,
          cornerR: 20,
        };
        // 双洞同时照亮上方第 1 份订单与碗内匹配水果，手指直指可点击水果
        this.tutorialOverlay.setHighlights([orderHole, fruitHole], 1);
      } else {
        this.tutorialOverlay.setHighlight(fruitHole);
      }
      return;
    }
    if (this.tutorialStep === 'orderPlates') {
      const left = this.orderPlateCenterX[2] ?? Game.logicWidth * 0.62;
      const right = this.orderPlateCenterX[3] ?? Game.logicWidth * 0.82;
      const cx = (left + right) / 2;
      /** 第二关只框住后两个订单盘本体，避免把上方订单气泡也纳入高亮范围。 */
      const plateR = ORDER_LOCK_PLATE_RADIUS * 0.82;
      const w = Math.abs(right - left) + plateR * 2 + 14;
      this.tutorialOverlay.setHighlight({
        kind: 'rect',
        cx,
        cy: this.orderPlateRowY + 2,
        w,
        h: plateR * 2 + 16,
        cornerR: 24,
      });
    }
  }

  private applyBufferStripLayout(): void {
    const lay = computeBufferStripLayout(this.bufferSize, Game.logicWidth);
    const hasPlateSheet = !!TextureCache.get('bowl_plates');
    for (let i = 0; i < BUFFER_SLOTS_MAX; i += 1) {
      const holder = this.slotStripHolders[i]!;
      if (i >= this.bufferSize || !hasPlateSheet) {
        holder.visible = false;
        continue;
      }
      holder.visible = true;
      holder.position.set(lay.startX + i * (lay.slotW + lay.gap), this.bufferStripRowY);
      const first = holder.getChildAt(0);
      if (first instanceof PIXI.Graphics) {
        first.clear();
        first.lineStyle(4, 0xffffff, 0.92);
        first.beginFill(this.currentTheme.slotTint, 0.96);
        first.drawRoundedRect(0, 0, lay.slotW, lay.slotH, lay.cornerR);
        first.endFill();
      }
      const anchor = this.bufferSlotAnchors[i]!;
      anchor.position.set(lay.slotW / 2, lay.slotH / 2);
    }
    this.orderProgressRoot.position.set(orderProgressRootX(Game.logicWidth), this.bufferStripRowY + lay.slotH + ORDER_PROGRESS_GAP);
  }

  private refreshBufferStripLayout(): void {
    this.applyBufferStripLayout();
    this.mountBufferStripTextures();
  }

  private findFirstEmptyBufferSlot(): number {
    for (let i = 0; i < this.bufferSize; i += 1) {
      if (
        (this.bufferSlots[i] === null || this.bufferSlots[i] === undefined) &&
        !this.pendingBufferSlotIndexes.has(i)
      ) {
        return i;
      }
    }
    return -1;
  }

  private findLeftmostBufferPlateMatch(): { bufIdx: number; plateIdx: PlateIdx } | null {
    for (let i = 0; i < this.bufferSize; i += 1) {
      const f = this.bufferSlots[i];
      if (!f || f.frozen) {
        continue;
      }
      const plateIdx = this.resolvePlateForFruitId(f.fruitId);
      if (plateIdx !== null) {
        return { bufIdx: i, plateIdx };
      }
    }
    return null;
  }

  private findRightmostBufferOccupied(): number {
    for (let i = this.bufferSize - 1; i >= 0; i -= 1) {
      if (this.bufferSlots[i]) {
        return i;
      }
    }
    return -1;
  }

  private getOrderReservedProgress(plateIdx: PlateIdx): number {
    const order = this.parallelOrders[plateIdx];
    return (order?.progress ?? 0) + this.pendingOrderPlateCounts[plateIdx];
  }

  private totalRemainingInLevel(): number {
    return this.orderFruitIds.reduce((sum, id) => sum + (this.remainingCounts[id] ?? 0), 0);
  }

  private getInitialOrderCountForLevel(): number {
    const totalPieces = this.totalRemainingInLevel();
    if (totalPieces % this.orderSize !== 0) {
      console.error(
        `[BowlScene] 关卡配置错误：${this.levelDef.displayName} 的订单水果总数 ${totalPieces} ` +
          `不能被 orderTarget=${this.orderSize} 整除。请把每种水果数量配置成 ${this.orderSize} 的倍数。`,
      );
    }
    return Math.floor(totalPieces / this.orderSize);
  }

  private checkLevelClear(): void {
    if (this.totalRemainingInLevel() <= 0) {
      this.showWinOverlay();
    }
  }

  /** 新盘订单：尽量与其它并行盘种类不同（仍有库存时） */
  private pickFruitIdForPlateSlot(plateIdx: PlateIdx): FruitId | null {
    if (!this.hasCapacityForNewOrder(plateIdx)) {
      return null;
    }
    const reserved: Partial<Record<FruitId, number>> = {};
    for (let p = 0; p < this.parallelPlateCount; p += 1) {
      if (p === plateIdx) {
        continue;
      }
      const order = this.parallelOrders[p as PlateIdx];
      if (!order) {
        continue;
      }
      reserved[order.fruitId] = (reserved[order.fruitId] ?? 0) + Math.max(0, this.orderSize - order.progress);
    }

    const pool = this.orderFruitIds.filter(
      (id) => (this.remainingCounts[id] ?? 0) - (reserved[id] ?? 0) >= this.orderSize,
    );
    if (pool.length === 0) {
      return null;
    }
    const busyOthers = new Set<FruitId>();
    for (let p = 0; p < this.parallelPlateCount; p += 1) {
      if (p === plateIdx) {
        continue;
      }
      const o = this.parallelOrders[p as PlateIdx];
      if (o && o.progress < this.orderSize) {
        busyOthers.add(o.fruitId);
      }
    }
    let cand = pool.filter((id) => !busyOthers.has(id));
    if (cand.length === 0) {
      cand = pool.slice();
    }
    const picked = shuffle(cand)[0];
    return picked ?? null;
  }

  private hasCapacityForNewOrder(plateIdx: PlateIdx): boolean {
    const reserved: Partial<Record<FruitId, number>> = {};
    for (let p = 0; p < this.parallelPlateCount; p += 1) {
      if (p === plateIdx) {
        continue;
      }
      const order = this.parallelOrders[p as PlateIdx];
      if (!order) {
        continue;
      }
      reserved[order.fruitId] = (reserved[order.fruitId] ?? 0) + Math.max(0, this.orderSize - order.progress);
    }
    return this.orderFruitIds.some((id) => (this.remainingCounts[id] ?? 0) - (reserved[id] ?? 0) >= this.orderSize);
  }

  private assignOrderToPlate(plateIdx: PlateIdx): void {
    const id = this.pickFruitIdForPlateSlot(plateIdx);
    if (!id) {
      this.parallelOrders[plateIdx] = null;
      return;
    }
    this.parallelOrders[plateIdx] = { fruitId: id, progress: 0 };
  }

  private initParallelOrders(): void {
    const totalLeft = this.totalRemainingInLevel();
    if (totalLeft <= 0) {
      this.showWinOverlay();
      return;
    }
    const hasAny = this.orderFruitIds.some((id) => (this.remainingCounts[id] ?? 0) >= this.orderSize);
    if (!hasAny) {
      console.error(
        `[BowlScene] 关卡配置错误：${this.levelDef.displayName} 仍剩 ${totalLeft} 个订单水果，` +
          `但没有任何水果数量达到 orderTarget=${this.orderSize}。`,
      );
      return;
    }
    this.parallelOrders = [null, null, null, null];
    for (let p = 0; p < this.parallelPlateCount; p += 1) {
      this.assignOrderToPlate(p as PlateIdx);
    }
    for (let p = this.parallelPlateCount; p < 4; p += 1) {
      this.parallelOrders[p as PlateIdx] = null;
    }
    this.renderOrders();
    this.refreshHud();
    this.tryConsumeOrderFromBuffer();
  }

  /** 可接收该水果的盘子；多盘同单时优先进度少的盘（再比左），跳过旧盘正在退场的盘位 */
  private resolvePlateForFruitId(fruitId: FruitId): PlateIdx | null {
    const candidates: PlateIdx[] = [];
    for (let p = 0; p < this.parallelPlateCount; p += 1) {
      const plateIdx = p as PlateIdx;
      if (this.awaitingRefillPlates.has(plateIdx)) {
        continue;
      }
      const o = this.parallelOrders[plateIdx];
      if (o && o.fruitId === fruitId && this.getOrderReservedProgress(plateIdx) < this.orderSize) {
        candidates.push(plateIdx);
      }
    }
    if (candidates.length === 0) {
      return null;
    }
    if (candidates.length === 1) {
      return candidates[0]!;
    }
    candidates.sort((a, b) => {
      const pa = this.getOrderReservedProgress(a);
      const pb = this.getOrderReservedProgress(b);
      if (pa !== pb) {
        return pa - pb;
      }
      return a - b;
    });
    return candidates[0]!;
  }

  private resetThirdPlateForRound(): void {
    /**
     * 关卡可在 levelDef.plateLanesInitial 配置初始解锁的订单盘数（2/3/4），
     * 默认 2。L8+ 用 3 路开局，让中阶节奏更紧。
     */
    const desired = this.levelDef.plateLanesInitial ?? 2;
    const initial = Math.max(2, Math.min(4, desired)) as 2 | 3 | 4;
    this.parallelPlateCount = initial;
    this.parallelOrders[2] = null;
    this.parallelOrders[3] = null;
    const lock3 = initial < 3;
    const lock4 = initial < 4;
    this.thirdPlateLockDecor.visible = lock3;
    this.thirdPlateLockDecor.position.set(this.orderPlateCenterX[2]!, this.orderPlateRowY);
    this.refreshThirdPlateLockDecorLabel();
    this.fourthPlateLockDecor.visible = lock4;
    this.fourthPlateLockDecor.position.set(this.orderPlateCenterX[3]!, this.orderPlateRowY);
    this.orderViews[2]!.container.visible = !lock3;
    this.orderViews[3]!.container.visible = !lock4;
    for (const plateIdx of [2, 3] as const) {
      const pv = this.plateVisualHolders[plateIdx];
      if (pv) {
        pv.locked = plateIdx === 2 ? lock3 : lock4;
        this.remountPlateDisc(pv);
      }
    }
  }

  private unlockNextParallelPlateForRound(): boolean {
    if (this.parallelPlateCount >= 4) {
      return false;
    }
    const plateIdx = this.parallelPlateCount as PlateIdx;
    this.parallelPlateCount = (this.parallelPlateCount + 1) as 3 | 4;
    this.parallelOrders[plateIdx] = null;
    if (plateIdx === 2) {
      this.thirdPlateLockDecor.visible = false;
    } else {
      this.fourthPlateLockDecor.visible = false;
    }
    this.orderViews[plateIdx]!.container.visible = true;
    const pv = this.plateVisualHolders[plateIdx];
    if (pv) {
      pv.locked = false;
      this.remountPlateDisc(pv);
    }
    this.assignOrderToPlate(plateIdx);
    this.revealHiddenReserveForActiveOrders();
    this.renderOrders();
    this.refreshHud();
    this.tryConsumeOrderFromBuffer();
    return true;
  }

  private unlockNextOrderPlateReward(): void {
    this.hideQuickUnlockBar();
    if (this.unlockNextParallelPlateForRound()) {
      this.refreshThirdPlateLockDecorLabel();
      this.toast('已解锁1路订单盘');
      return;
    }
    this.toast('订单盘已解锁');
  }

  /** 第 3 路订单盘锁面：统一展示看激励广告解锁（保护 IAA 核心广告位，不提供金币绕过） */
  private refreshThirdPlateLockDecorLabel(): void {
    if (!this.thirdPlateLockDecor) {
      return;
    }
    this.thirdPlateLockDecor.removeChildren();
    const lockText = this.createCenterText('解锁', 38, 0xf7edcc);
    lockText.position.set(0, 0);
    const lockPlay = this.createLockPlayTriangle(0xf7edcc);
    lockPlay.position.set(-40, 0);
    this.thirdPlateLockDecor.addChild(lockText, lockPlay);
  }

  private remountPlateDisc(pv: (typeof this.plateVisualHolders)[number]): void {
    const sheet = TextureCache.get('bowl_plates');
    if (!sheet) {
      return;
    }
    const colW = Math.floor(sheet.width / 2);
    const discRect = new PIXI.Rectangle(0, 0, colW, sheet.height);
    pv.holder.removeChildren();
    const sub = new PIXI.Texture(sheet.baseTexture, discRect);
    const sp = new PIXI.Sprite(sub);
    sp.anchor.set(0.5);
    const diam = pv.radius * 2;
    const sc = diam / Math.max(colW, sheet.height);
    sp.scale.set(sc);
    if (pv.locked) {
      sp.tint = 0x9a9590;
    }
    pv.holder.addChild(sp, pv.iconLayer);
    pv.holder.visible = true;
  }

  private mountBufferStripTextures(): void {
    const sheet = TextureCache.get('bowl_plates');
    if (!sheet) {
      return;
    }
    const colW = Math.floor(sheet.width / 2);
    const wRight = sheet.width - colW;
    const slotRect = new PIXI.Rectangle(colW, 0, wRight, sheet.height);
    const lay = computeBufferStripLayout(this.bufferSize, Game.logicWidth);
    for (let i = 0; i < BUFFER_SLOTS_MAX; i += 1) {
      const holder = this.slotStripHolders[i]!;
      const anchor = this.bufferSlotAnchors[i]!;
      if (i >= this.bufferSize) {
        holder.removeChildren();
        holder.addChild(anchor);
        continue;
      }
      holder.removeChildren();
      const sub = new PIXI.Texture(sheet.baseTexture, slotRect);
      const sp = new PIXI.Sprite(sub);
      sp.anchor.set(0.5);
      sp.position.set(lay.slotW / 2, lay.slotH / 2);
      sp.width = lay.slotW;
      sp.height = lay.slotH;
      holder.addChild(sp, anchor);
    }
    if (this.bufferPanicActive) {
      this.rebuildBufferPanicSlotRings();
    }
  }

  private getUniversalTicketIconTexture(): PIXI.Texture | null {
    const tex = TextureCache.get(GACHA_UNIVERSAL_TICKET_ICON_KEY);
    return tex && tex !== PIXI.Texture.EMPTY && tex.width > 4 ? tex : null;
  }

  private releaseBufferSlotToBowl(bufIdx: number): void {
    const fruit = this.bufferSlots[bufIdx];
    if (!fruit) {
      return;
    }
    this.bufferSlots[bufIdx] = null;
    this.evaluateBufferPanicState();
    const anchor = this.bufferSlotAnchors[bufIdx]!;
    const worldStart = anchor.toGlobal(new PIXI.Point(fruit.x, fruit.y));
    anchor.removeChild(fruit);
    const lp = this.fruitLayer.toLocal(worldStart);
    fruit.position.copyFrom(lp);
    fruit.setBowlBaseScale(this.randomBowlFruitScale(fruit.fruitId));
    fruit.rotation = Math.random() * Math.PI * 2;
    fruit.angularVel = this.randomInRange(-0.28, 0.28);
    this.mountFruitInBowlLayer(fruit, true);
    fruit.phase = 'bowl';
    fruit.bufferSlotIndex = null;
    fruit.picked = false;
    fruit.eventMode = 'static';
    fruit.cursor = 'pointer';
    /** 复活清空 buffer 时也一并解冻冻果，回到碗里就是普通水果 */
    if (fruit.frozen) {
      fruit.setFrozen(false);
    }
    const p = this.randomBowlPoint();
    fruit.position.set(p.x, p.y);
    fruit.velocityX = this.randomInRange(-10, 10);
    fruit.velocityY = this.randomInRange(-7, 7);
  }

  private performRevive(): void {
    for (let i = 0; i < this.bufferSize; i += 1) {
      if (this.bufferSlots[i]) {
        this.releaseBufferSlotToBowl(i);
      }
    }
    const unlocked = this.unlockNextParallelPlateForRound();
    this.toast(unlocked ? '已清空菜碟并解锁订单盘' : '已清空菜碟');
    this.renderOrders();
    this.refreshHud();
    this.tryConsumeOrderFromBuffer();
  }

  private showLoseGiveUpOverlay(): void {
    resetBowlClearStreak();
    this.hideToolHelpPanel();
    this.exitBufferPanic();
    this.fruitLayer.eventMode = 'none';
    // 关卡失败打点：玩家主动放弃这一关，记下还剩多少订单未完成 + 本关耗时
    analytics.track(EVENT_NAMES.LEVEL_FAIL, {
      level_id: getBowlLevelIndex() + 1,
      level_name: this.levelDef.displayName,
      orders_remaining: this.ordersRemaining,
      duration_ms: this.roundStartTs > 0 ? Date.now() - this.roundStartTs : 0,
      reason: 'give_up',
    });
    this.failSettlementOverlay.show({
      levelLabel: this.levelDef.displayName,
      ordersRemaining: this.ordersRemaining,
      onRetry: () => {
        this.failSettlementOverlay.hide();
        if (this.isWorldPotMode && this.activeWorldCtx) {
          this.launchAnotherWorldPotWithTicket(
            this.activeWorldCtx.country.id,
            this.activeWorldCtx.stage.stageNumber,
            'retry',
            () => {
              this.navigateToHome();
            },
          );
          return;
        }
        this.fruitLayer.eventMode = 'static';
        this.startRound();
      },
      onHome: () => {
        this.failSettlementOverlay.hide();
        this.fruitLayer.eventMode = 'static';
        this.navigateToHome();
      },
    });
  }

  private refillPlateAfterComplete(plateIdx: PlateIdx): void {
    this.ordersRemaining = Math.max(0, this.ordersRemaining - 1);
    recordDailyBowlOrders(1);
    AudioManager.playOrderCompleteSound();
    this.playOrderCompleteFeedback(plateIdx);
    this.chipFrozenBufferOnOrderComplete();
    if (this.worldFlavorCtrl.hasActiveMechanics()) {
      this.worldFlavorCtrl.blowAwayOneCoverOnOrderComplete();
    }
    this.playOrderPlateCompleteTransition(plateIdx, () => {
      this.assignOrderToPlate(plateIdx);
      this.revealHiddenReserveForActiveOrders();
      this.revealHiddenReserveBatch(this.levelDef.revealPerOrderComplete ?? 0);
      this.rebalanceHiddenReserveVisibility();
      this.renderOrders();
      this.refreshHud();
      this.checkLevelClear();
      if (!this.isBowlInteractionBlocked()) {
        this.tryConsumeOrderFromBuffer();
      }
    });
    if (!this.isBowlInteractionBlocked()) {
      this.tryConsumeOrderFromBuffer();
    }
  }

  /** 行动驱动破冰：每完成 1 盘订单，暂存碟内所有冻果立即削减 5 秒冰封时间 */
  private chipFrozenBufferOnOrderComplete(): void {
    let anyBroke = false;
    for (let i = 0; i < this.bufferSize; i += 1) {
      const f = this.bufferSlots[i];
      if (!f || !f.frozen || f.frostRemainingMs <= 0) {
        continue;
      }
      f.frostRemainingMs = Math.max(0, f.frostRemainingMs - FROZEN_ORDER_CLEAR_REDUCE_MS);
      f.playFrostCrackStep();
      if (f.frostRemainingMs <= 0) {
        f.setFrozen(false);
        this.playBufferFrozenThawBurst(i, !anyBroke);
        anyBroke = true;
      } else {
        f.refreshFrostTimerLabel();
      }
    }
  }

  private playBufferFrozenThawBurst(slotIndex: number, showCallout: boolean): void {
    const holder = this.slotStripHolders[slotIndex];
    if (!holder) return;
    const lay = computeBufferStripLayout(this.bufferSize, Game.logicWidth);
    const world = holder.toGlobal(new PIXI.Point(lay.slotW / 2, lay.slotH / 2));
    const local = this.uiVfxLayer.toLocal(world);
    this.uiVfxLayer.playFrozenBreak(local.x, local.y, showCallout);
    const thawedFruit = this.bufferSlots[slotIndex];
    if (thawedFruit && !thawedFruit.destroyed) {
      playElasticSquashPop(thawedFruit, 1.22, 0.82, 0.26);
    }
    AudioManager.playIceCrackSound();
    Haptics.light();
  }

  /**
   * 订单盘 3/3 凑满专属三段式上菜剧场（仅锁定该单盘，彻底零阻塞全锅连点与其余盘位！）：
   * 1. 满盘轻晃喜悦（0.20s）：瓷盘连同 3 颗鲜果左右轻晃 + 金瓷扫光 + 盘内水果同步轻跳；
   * 2. 端盘优雅退场（0.18s）：微抬轻倾同列顺滑撤走；
   * 3. 新盘轻盈入场（0.22s）：新订单立刻派发并从上方轻落入座，玩家见到新图标即可秒点，全程不断连！
   */
  private playOrderPlateCompleteTransition(plateIdx: PlateIdx, onDone: () => void): void {
    const prevCleanup = this.activePlateTransitionCleanups.get(plateIdx);
    if (prevCleanup) {
      prevCleanup();
    }
    this.transitioningPlates.add(plateIdx);
    this.awaitingRefillPlates.add(plateIdx);

    const pv = this.plateVisualHolders[plateIdx];
    const bubble = this.orderViews[plateIdx]?.container;
    // 只驱动盘子容器与气泡容器（pv.iconLayer 本身就是 pv.holder 子节点，避免二次叠加位移）
    const targets: PIXI.Container[] = [pv?.holder, bubble].filter((v): v is PIXI.Container => !!v);
    const original = targets.map((node) => ({
      node,
      x: node.x,
      y: node.y,
      rotation: node.rotation,
      alpha: 1,
      scaleX: node.scale.x,
      scaleY: node.scale.y,
    }));

    const iconLayer = pv?.iconLayer ?? null;
    const iconBaseY = iconLayer ? iconLayer.y : 0;
    if (pv?.holder && !pv.holder.destroyed) {
      playPorcelainSheenSweep(pv.holder, pv.radius * 1.9, 0, 0, 0xfff5bd, 0.30);
    }

    let elapsed = 0;
    let assigned = false;
    let finished = false;
    const celebrateDur = 0.20;
    const outDur = 0.18;
    const gapDur = 0.03;
    const inDur = 0.22;
    const outEnd = celebrateDur + outDur;
    const inStart = outEnd + gapDur;
    const total = inStart + inDur;

    const easeOutBackSoft = (p: number): number => {
      const c1 = 1.25;
      const c3 = c1 + 1;
      const u = Math.max(0, Math.min(1, p));
      return 1 + c3 * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2);
    };

    const cleanup = () => {
      if (finished) return;
      finished = true;
      Game.ticker.remove(ticker);
      this.activePlateTransitionCleanups.delete(plateIdx);
      this.transitioningPlates.delete(plateIdx);
      this.awaitingRefillPlates.delete(plateIdx);
      if (iconLayer && !iconLayer.destroyed) {
        iconLayer.y = iconBaseY;
      }
      const hasOrder = Boolean(this.parallelOrders[plateIdx]);
      for (const item of original) {
        if (item.node.destroyed) continue;
        item.node.x = item.x;
        item.node.y = item.y;
        item.node.rotation = item.rotation;
        item.node.alpha = item.node === bubble ? (hasOrder ? 1 : 0.55) : 1;
        item.node.scale.set(item.scaleX, item.scaleY);
      }
    };

    const ticker = () => {
      if (this.container.destroyed) {
        cleanup();
        return;
      }
      elapsed += Math.min(0.05, Game.ticker.deltaMS / 1000);

      // Phase 1: 满盘喜悦轻晃 + 盘内三果微跳
      if (elapsed <= celebrateDur) {
        const p = elapsed / celebrateDur;
        const env = Math.sin(p * Math.PI);
        const wobble = Math.sin(p * Math.PI * 3.0) * 0.11 * env;
        const swell = 1 + env * 0.11;
        for (const item of original) {
          if (item.node.destroyed) continue;
          item.node.x = item.x;
          item.node.y = item.y - env * 5;
          item.node.rotation = item.rotation + wobble;
          item.node.scale.set(item.scaleX * swell, item.scaleY * swell);
        }
        if (iconLayer && !iconLayer.destroyed) {
          iconLayer.y = iconBaseY - env * 7;
        }
        return;
      }

      // Phase 2: 同列轻抬上菜退场（绝不横滑压盖旁边盘子！）
      if (elapsed <= outEnd) {
        const p = Math.min(1, (elapsed - celebrateDur) / outDur);
        const accel = p * p * (2.2 - 1.2 * p);
        if (iconLayer && !iconLayer.destroyed) {
          iconLayer.y = iconBaseY;
        }
        for (const item of original) {
          if (item.node.destroyed) continue;
          item.node.x = item.x;
          item.node.y = item.y - 54 * accel;
          item.node.rotation = item.rotation - 0.06 * accel;
          item.node.alpha = item.alpha * Math.max(0, 1 - p * 1.18);
          const sc = 1.04 - 0.24 * accel;
          item.node.scale.set(item.scaleX * sc, item.scaleY * sc);
        }
        return;
      }

      // 切换新订单数据并解除 awaitingRefillPlates，让新订单出现瞬间即可点击秒接单！
      if (!assigned) {
        assigned = true;
        this.awaitingRefillPlates.delete(plateIdx);
        if (iconLayer && !iconLayer.destroyed) {
          iconLayer.y = iconBaseY;
        }
        onDone();
        for (const item of original) {
          if (item.node.destroyed) continue;
          item.node.x = item.x;
          item.node.y = item.y - 24;
          item.node.rotation = item.rotation + 0.05;
          item.node.alpha = 0;
          item.node.scale.set(item.scaleX * 0.80, item.scaleY * 0.80);
        }
      }

      if (elapsed < inStart) {
        return;
      }

      // Phase 3: 新盘本列轻盈落座入场
      const p = Math.min(1, (elapsed - inStart) / inDur);
      const slideT = easeOutBackSoft(p);
      const fadeT = Math.min(1, p / 0.42);
      const targetAlpha = this.parallelOrders[plateIdx] ? 1 : 0.55;
      for (const item of original) {
        if (item.node.destroyed) continue;
        item.node.x = item.x;
        item.node.y = item.y - 24 * (1 - slideT);
        item.node.rotation = item.rotation + 0.05 * (1 - this.easeOutCubic(p));
        item.node.alpha = (item.node === bubble ? targetAlpha : 1) * fadeT;
        const pop = 0.80 + 0.20 * slideT;
        item.node.scale.set(item.scaleX * pop, item.scaleY * pop);
      }

      if (elapsed >= total) {
        cleanup();
        // 新盘到位瞬间：轻瓷落桌 + 釉面扫光 + 新订单水果图标闪亮提醒
        if (this.parallelOrders[plateIdx]) {
          AudioManager.playPlateClinkSound();
          if (pv?.holder && !pv.holder.destroyed) {
            playPorcelainSheenSweep(pv.holder, pv.radius * 1.72, 0, 0, 0xfffef2, 0.26);
          }
          this.playOrderTargetAnticipation(plateIdx);
        }
        if (!this.isBowlInteractionBlocked()) {
          this.tryConsumeOrderFromBuffer();
        }
        this.evaluateBufferPanicState();
      }
    };

    this.activePlateTransitionCleanups.set(plateIdx, cleanup);
    Game.ticker.add(ticker);
  }

  /** 目标水果被捞起或新单入场时：对应订单盘气泡上的目标水果图标同步放大闪亮呼应 */
  private playOrderTargetAnticipation(plateIdx: PlateIdx): void {
    const view = this.orderViews[plateIdx];
    const pv = this.plateVisualHolders[plateIdx];
    if (view && view.container.visible && view.iconSprite.visible && !view.iconSprite.destroyed) {
      const world = view.iconSprite.toGlobal(new PIXI.Point(0, 0));
      const local = this.uiVfxLayer.toLocal(world);
      playTargetMatchFlash(view.iconSprite, this.uiVfxLayer, local.x, local.y, 0xfff4b0);
    }
    if (pv?.holder && !pv.holder.destroyed && !this.transitioningPlates.has(plateIdx)) {
      playElasticSquashPop(pv.holder, 1.05, 0.96, 0.18);
    }
  }

  private playFruitTapFeedback(fruit: FruitItem, kind: BowlTapFeedbackKind): void {
    const fruitColor = this.getIngredientConfig(fruit.fruitId)?.color ?? 0xffe28a;
    fruit.playTapPop(kind === 'frozen' ? 'frozen' : kind === 'order' ? 'order' : 'buffer');
    this.bowlVfxLayer.playTapRipple(fruit.x, fruit.y + 6, kind, fruitColor);
    this.bowlVfxLayer.playSpoonScoop(fruit.x, fruit.y, kind, fruitColor);
    this.spawnTapSoupRipples(fruit.x, fruit.y + 6, kind);

    // 触发 WebGL 液面光学水波折射 + 手绘破水弧 + 周边水果刚体空位回流脉冲
    const { hx, hy } = this.getSoupVisualHalfExtents();
    const normX = 0.5 + (fruit.x - this.bowlCenter.x) / Math.max(1, hx * 2);
    const normY = 0.5 + (fruit.y - this.bowlCenter.y) / Math.max(1, hy * 2);
    this.soupWaterFilter?.triggerRipple(normX, normY, kind === 'order' ? 0.015 : 0.011);
    this.submergedWaterFilter?.triggerRipple(normX, normY, 0.008);
    this.bowlWaterlineFxLayer.spawnFruitWaterline(
      fruit.x,
      fruit.y,
      this.getFruitCollisionRadius(fruit),
      kind === 'frozen' ? 0xdff8ff : 0xfff8ee,
      'scoop',
    );
    this.applyScoopFluidRippleImpulse(fruit);

    this.soupDisturbanceSec = Math.max(this.soupDisturbanceSec, kind === 'order' ? 0.46 : 0.34);
    this.liquidFlow.triggerSurge(kind === 'order' ? 1.15 : 0.85);
    this.soupEdgeWaveBoostSec = Math.max(this.soupEdgeWaveBoostSec, kind === 'order' ? 0.58 : 0.44);
    if (kind === 'order') {
      Haptics.medium();
    } else {
      Haptics.light();
    }
  }

  private applyScoopFluidRippleImpulse(pickedFruit: FruitItem): void {
    const neighbors: FruitItem[] = [];
    const bodies: BowlPhysicsBody[] = [];
    for (const f of this.fruits) {
      if (f === pickedFruit || f.phase !== 'bowl' || f.picked || f.hiddenReserve) {
        continue;
      }
      neighbors.push(f);
      bodies.push({
        x: f.x,
        y: f.y,
        velocityX: f.velocityX,
        velocityY: f.velocityY,
        rotation: f.rotation,
        angularVel: f.angularVel,
        bobSeed: f.bobSeed,
        soupDepth: f.soupDepth,
        soupDepthVel: f.soupDepthVel,
        fruitId: f.fruitId,
        layerIndex:
          f.parent === this.surfaceFruitLayer
            ? 2
            : f.parent === this.midFruitLayer
              ? 1
              : 0,
        isSurface: f.parent === this.surfaceFruitLayer,
        radius: this.getFruitCollisionRadius(f),
        elongated: isElongatedBowlFruit(f.fruitId),
      });
    }
    applyBowlScoopImpulse(bodies, pickedFruit.x, pickedFruit.y, 220);
    for (let i = 0; i < neighbors.length; i += 1) {
      const f = neighbors[i]!;
      const b = bodies[i]!;
      f.velocityX = b.velocityX;
      f.velocityY = b.velocityY;
      f.angularVel = b.angularVel;
      f.soupDepthVel = b.soupDepthVel;
    }
  }

  private playBufferSlotLandFeedback(slotIndex: number): void {
    const holder = this.slotStripHolders[slotIndex];
    if (!holder) {
      return;
    }
    const lay = computeBufferStripLayout(this.bufferSize, Game.logicWidth);
    const world = holder.toGlobal(new PIXI.Point(lay.slotW / 2, lay.slotH / 2));
    const local = this.uiVfxLayer.toLocal(world);
    const landedFruit = this.bufferSlots[slotIndex];
    const color = landedFruit ? (this.getIngredientConfig(landedFruit.fruitId)?.color ?? 0xfffef0) : 0xfffef0;
    this.uiVfxLayer.playBufferLand(local.x, local.y, color);
    // 干爽暂存小碟：承重微沉回弹 + 瓷釉轻扫 + 落碟水果自身 Q 弹
    playSettleSinkBounce(holder, 3.5, 1.07, 0.94, 0.2);
    playPorcelainSheenSweep(holder, lay.slotW * 0.86, lay.slotW / 2, lay.slotH / 2, 0xfffef4, 0.28);
    if (landedFruit && !landedFruit.destroyed) {
      playElasticSquashPop(landedFruit, 1.15, 0.87, 0.2);
    }
    AudioManager.playPlateClinkSound();
  }

  private playOrderPlateHitFeedback(plateIdx: PlateIdx, slotIndex: number, isCompletingOrder = false): void {
    const target = this.getPlateSlotWorld(plateIdx, slotIndex);
    const order = this.parallelOrders[plateIdx];
    const fruitId = order?.fruitId;
    const color = fruitId ? (this.getIngredientConfig(fruitId)?.color ?? 0xfff5c0) : 0xfff5c0;
    this.uiVfxLayer.playPlateHit(target.x, target.y, color);
    AudioManager.playPlateClinkSound();

    const pv = this.plateVisualHolders[plateIdx];
    if (pv?.holder && !pv.holder.destroyed) {
      // 刚落盘的那颗水果本体 Q 弹落座
      const landedIcon = pv.iconLayer.children[slotIndex];
      if (landedIcon && !landedIcon.destroyed) {
        playElasticSquashPop(landedIcon, 1.34, 0.78, 0.24);
      }
      if (!isCompletingOrder) {
        // 白瓷盘承重微沉弹性回弹 + 斜向洁净瓷釉扫光（3/3 凑满时交由三段式上菜剧场统一接管，避免双动画打架）
        playSettleSinkBounce(pv.holder, 4.5, 1.08, 0.93, 0.24);
        const almostDone = Boolean(order && order.progress === this.orderSize - 1);
        playPorcelainSheenSweep(
          pv.holder,
          pv.radius * 1.76,
          0,
          0,
          almostDone ? 0xfff3b0 : 0xfffef2,
          0.34,
        );
      }
    }

    const view = this.orderViews[plateIdx];
    if (view && !isCompletingOrder) {
      this.pulseContainer(view.container, 0.1, 0.18);
      if (view.countText && !view.countText.destroyed) {
        playElasticSquashPop(view.countText, 1.24, 0.84, 0.2);
      }
      if (view.iconSprite.visible && !view.iconSprite.destroyed) {
        playElasticSquashPop(view.iconSprite, 1.22, 0.86, 0.22);
      }
    }
  }

  private playOrderCompleteFeedback(plateIdx: PlateIdx): void {
    const cx = this.orderPlateCenterX[plateIdx] ?? Game.logicWidth * 0.5;
    const cy = this.orderPlateRowY;
    this.uiVfxLayer.playOrderCompleteBurst(cx, cy);

    const now = Date.now();
    if (this.lastOrderCompleteAtMs > 0 && now - this.lastOrderCompleteAtMs <= BOWL_ORDER_COMBO_WINDOW_MS) {
      this.orderComboCount += 1;
    } else {
      this.orderComboCount = 1;
    }
    this.lastOrderCompleteAtMs = now;
    if (this.orderComboCount >= 2) {
      AudioManager.playComboStepSound(this.orderComboCount);
    }

    if (this.orderComboCount >= 2) {
      recordDailyComboOrShopProgress(1);
      const bonusCoins = this.orderComboCount % 3 === 0 ? 2 : 0;
      const bannerX = Math.max(176, Math.min(Game.logicWidth - 176, cx));
      // 避开上方订单气泡（不再撞脸 x3 气泡），落在果碗上沿视觉焦点区华丽弹出
      const bannerY = Math.round(this.bowlCenter.y - this.bowlRadiusY * 0.48);
      if (bonusCoins > 0) {
        addCoins(bonusCoins);
        this.refreshThirdPlateLockDecorLabel();
        const coinTarget = this.uiVfxLayer.toLocal(this.coinBar.getCoinIconGlobalPos());
        this.uiVfxLayer.playComboBonusCoins(cx, cy, coinTarget.x, coinTarget.y, bonusCoins, (i) => {
          if (i === 0) {
            AudioManager.playCoinSparkleSound();
            this.coinBar.showGainPopup(bonusCoins);
          }
          this.coinBar.refresh();
          this.coinBar.bump();
        });
      }
      this.uiVfxLayer.playComboBanner(bannerX, bannerY, this.orderComboCount);
    }

    Haptics.medium();
  }

  private pulseContainer(node: PIXI.Container, amount: number, durationSec: number): void {
    const baseX = node.scale.x;
    const baseY = node.scale.y;
    let elapsed = 0;
    const ticker = () => {
      elapsed += Game.ticker.deltaMS / 1000;
      const t = Math.min(1, elapsed / durationSec);
      const pop = 1 + Math.sin(t * Math.PI) * amount;
      node.scale.set(baseX * pop, baseY * pop);
      if (t >= 1) {
        Game.ticker.remove(ticker);
        node.scale.set(baseX, baseY);
      }
    };
    Game.ticker.add(ticker);
  }

  private easeOutCubic(t: number): number {
    const x = Math.max(0, Math.min(1, t));
    return 1 - (1 - x) * (1 - x) * (1 - x);
  }

  private showWinOverlay(): void {
    if (this.hasShownClearForRound) {
      return;
    }
    this.hasShownClearForRound = true;
    this.hideToolHelpPanel();
    this.hideUnlockPlateConfirmOverlay();
    this.hideQuickUnlockBar();
    this.exitBufferPanic();
    this.fruitLayer.eventMode = 'none';
    const idx = getBowlLevelIndex();
    const masterRound = this.activeMasterChallenge;
    // 关卡通关打点：在解锁徽章 / 切下一关之前先把成功事件上报
    analytics.track(EVENT_NAMES.LEVEL_CLEAR, {
      level_id: masterRound ? BOWL_LEVEL_COUNT + masterRound.masterStage : idx + 1,
      level_name: this.levelDef.displayName,
      duration_ms: this.roundStartTs > 0 ? Date.now() - this.roundStartTs : 0,
    });

    if (this.activeWorldCtx) {
      const { country, stage } = this.activeWorldCtx;
      const worldRes = recordWorldStageClear(country.id, stage.stageNumber);
      this.coinBar.refresh();
      this.coinBar.bump();
      const canDoubleToday = getDailyClearDoubleStatus().remaining > 0;
      const nextTarget = getNextWorldPotSessionTarget(
        country.id,
        stage.stageNumber,
        worldRes.newlyUnlockedCountryId,
      );
      this.worldVictoryOverlay.show({
        result: worldRes,
        doubleOffer: canDoubleToday
          ? {
              totalCoinsDisplay: worldRes.coinsGranted * 2,
              onWatchDouble: async () => {
                const res = await showGameplayRewardedAd({
                  scene: 'world_food_clear_double',
                  extra: { country_id: country.id, stage: stage.stageNumber },
                });
                if (res !== 'completed' && res !== 'unavailable') {
                  this.toast(res === 'skipped' ? '看完视频即可双倍领取赏金' : '视频暂不可用，请稍后再试');
                  return false;
                }
                if (res === 'unavailable') {
                  recordDailyAdMilestoneView();
                }
                consumeDailyClearDoubleUse();
                addCoins(worldRes.coinsGranted);
                this.coinBar.refresh();
                this.coinBar.bump();
                AudioManager.playBadgeUnlockSound();
                this.toast(`双倍赏金到手！+${worldRes.coinsGranted * 2} 金币`);
                return true;
              },
            }
          : undefined,
        adMilestoneHint: formatDailyAdMilestoneMicroHint(),
        onBackMap: () => {
          this.navigateToHome();
        },
        onNext: () => {
          if (!isCountryUnlocked(country.id)) {
            this.navigateToHome();
            return;
          }
          this.launchAnotherWorldPotWithTicket(
            nextTarget.countryId,
            nextTarget.stageNumber,
            'next',
            () => {
              this.navigateToHome();
            },
          );
        },
        onSharePassport: () => {
          if (
            shareGame({
              title: country.shareTitle,
              query: `from=share&entry=world_food_stamp&country=${country.id}`,
            })
          ) {
            this.toast('美食护照已分享给好友');
          } else {
            this.toast('请在微信中分享美食护照');
          }
        },
      });
      return;
    }

    if (masterRound) {
      const tourRes = advanceMasterTourStage();
      // 大师巡回每突破一战即同步上报世界榜与微信好友榜（口径 40 + 大师总通关数）
      submitCurrentBowlProgressRank();
      const nextMasterDef = getMasterChallengeDef(tourRes.nextStage);
      const streak = incrementBowlClearStreak();
      const baseBreakdown = computeBowlClearCoinReward({
        levelNumber: BOWL_LEVEL_COUNT,
        paceTag: masterRound.paceTag,
        isFirstClear: false,
        clearStreak: streak,
      });
      const coinReward = {
        ...baseBreakdown,
        baseCoins: baseBreakdown.baseCoins + masterRound.affixBonusCoins,
        totalCoins: baseBreakdown.totalCoins + masterRound.affixBonusCoins,
      };
      addCoins(coinReward.totalCoins);
      this.coinBar.refresh();
      this.coinBar.bump();
      const masterTicket = recordCrossModeClearForWorldTicket('bowl');
      if (masterTicket.grantedTicket) {
        this.toast('跨玩法满3局，获赠「环球机票」×1！');
      }

      const masterLevelId = BOWL_LEVEL_COUNT + masterRound.masterStage;
      const masterDoubleStatus = getDailyClearDoubleStatus();
      const allowMasterDoubleAd = coinReward.totalCoins > 0 && masterDoubleStatus.remaining > 0;
      const masterExtraCoins = coinReward.totalCoins;
      if (allowMasterDoubleAd) {
        trackAdEntryShow({
          scene: 'bowl_level_clear_double',
          levelId: masterLevelId,
          extra: { is_master: true, base_coins: coinReward.totalCoins, cap_remaining: masterDoubleStatus.remaining },
        });
      }
      this.levelClearOverlay.show({
        newFruitIds: [],
        newSkinUnlocks: [],
        coinReward,
        passRate: null,
        clearStreak: streak,
        masterClearInfo: {
          clearedStage: tourRes.clearedStage,
          clearedAffixName: masterRound.affixName,
          affixBonusCoins: masterRound.affixBonusCoins,
          nextStage: tourRes.nextStage,
          nextAffixName: nextMasterDef.affixName,
          nextAffixDesc: nextMasterDef.affixDesc,
        },
        tripleRewardOffer: allowMasterDoubleAd
          ? {
              totalCoinsDisplay: coinReward.totalCoins * 2,
              bonusStarTokens: 0,
              onWatchTriple: () =>
                this.watchClearDoubleRewardAd(masterLevelId, masterExtraCoins, true),
            }
          : null,
        adMilestoneHint: allowMasterDoubleAd ? formatDailyAdMilestoneMicroHint() : null,
        isLastLevel: false,
        isAllClear: false,
        onHome: () => {
          this.levelClearOverlay.hide();
          this.navigateToHome();
        },
        onNextLevel: () => {
          this.levelClearOverlay.hide();
          void tryShowGentleInterstitial({
            scene: 'bowl_level_clear_next',
            extra: { level_id: masterLevelId, is_master: true },
          });
          void this.ensureTexturesForLevel(getBowlLevelIndex())
            .then(() => {
              this.startRound();
            })
            .catch((err) => {
              console.error('Failed to load next master challenge textures', err);
            });
        },
        onShare: () => {
          if (shareGame({
            title: `夜师傅都惊呆！我刚拿下大师巡回第${tourRes.clearedStage}战「${masterRound.affixName}」，敢来超我吗`,
            imageUrl: 'assets/images/share_rand_yellow_frame.jpg',
            query: 'from=share&entry=bowl_master_tour',
          })) {
            this.toast('转发成功');
          } else {
            this.toast('转发请在微信小游戏中使用');
          }
        },
      });
      return;
    }

    const isLast = idx >= BOWL_LEVEL_COUNT - 1;
    const introduced = isLast ? [] : getNewFruitsIntroducedInLevel(idx + 1);
    const skinUnlocks = isLast ? [] : getBowlSkinUnlocksInLevel(idx + 2);
    const passRate = LevelPassRateService.getLevel(idx + 1);
    const isFirstClear = this.levelDef.levelNumber > getMaxUnlockedBowlBadgeLevelNumber();
    const streak = incrementBowlClearStreak();
    const coinReward = computeBowlClearCoinReward({
      levelNumber: this.levelDef.levelNumber,
      paceTag: this.levelDef.paceTag,
      isFirstClear,
      clearStreak: streak,
    });
    addCoins(coinReward.totalCoins);
    this.coinBar.refresh();
    this.coinBar.bump();
    const bowlTicket = recordCrossModeClearForWorldTicket('bowl');
    if (bowlTicket.grantedTicket) {
      this.toast('跨玩法满3局，获赠「环球机票」×1！');
    }

    const clearedLevelNum = this.levelDef.levelNumber;
    const clearDoubleStatus = getDailyClearDoubleStatus();
    const allowDoubleClearAd =
      clearedLevelNum >= 2 && coinReward.totalCoins > 0 && !isLast && clearDoubleStatus.remaining > 0;
    const clearExtraCoins = coinReward.totalCoins;

    const showLevelClear = (): void => {
      if (allowDoubleClearAd) {
        trackAdEntryShow({
          scene: 'bowl_level_clear_double',
          levelId: clearedLevelNum,
          extra: { is_master: false, base_coins: coinReward.totalCoins, cap_remaining: clearDoubleStatus.remaining },
        });
      }
      const unlockedWorldJustNow = isFirstClear && clearedLevelNum === UNLOCK_LEVEL_WORLD_FOOD_TOUR;
      if (unlockedWorldJustNow) {
        this.toast('恭喜解锁「吃遍世界」，回首页开启环球美食之旅！');
      }
      this.levelClearOverlay.show({
        newFruitIds: introduced,
        newSkinUnlocks: skinUnlocks,
        coinReward,
        passRate: null,
        clearedLevelNumber: clearedLevelNum,
        clearStreak: streak,
        tripleRewardOffer: allowDoubleClearAd
          ? {
              totalCoinsDisplay: coinReward.totalCoins * 2,
              bonusStarTokens: 0,
              onWatchTriple: () =>
                this.watchClearDoubleRewardAd(clearedLevelNum, clearExtraCoins, false),
            }
          : null,
        adMilestoneHint: allowDoubleClearAd ? formatDailyAdMilestoneMicroHint() : null,
        isLastLevel: isLast,
        isAllClear: isLast,
        onHome: () => {
          this.levelClearOverlay.hide();
          this.navigateToHome();
        },
        onNextLevel: () => {
          this.levelClearOverlay.hide();
          if (!isLast) {
            setBowlLevelIndex(idx + 1);
          }
          void tryShowGentleInterstitial({
            scene: 'bowl_level_clear_next',
            extra: { level_id: clearedLevelNum },
          });
          void this.ensureTexturesForLevel(getBowlLevelIndex())
            .then(() => {
              this.startRound();
            })
            .catch((err) => {
              console.error('Failed to load next bowl level textures', err);
            });
        },
        onShare: () => {
          if (shareGame({
            title: `${BOWL_LEVEL_COUNT}关全清！卡皮巴拉亲授捞果王冠，来挑战我的手速`,
            imageUrl: 'assets/images/share_card.jpg',
            query: 'from=share&entry=bowl_all_clear',
          })) {
            this.toast('转发成功');
          } else {
            this.toast('转发请在微信小游戏中使用');
          }
        },
      });
    };
    const clearedBadgeLevel = this.levelDef.levelNumber;
    const milestoneBadge = findBowlBadgeDef(clearedBadgeLevel);
    if (!isLast) {
      setBowlLevelIndex(idx + 1);
    }
    recordBowlBadgeUnlocked(clearedBadgeLevel);
    // 通关一次就上报最新进度；服务端按 (level, badgeLevel) 去重，已存在更高进度则会自动跳过
    submitCurrentBowlProgressRank();
    void preloadGachaRewardIconTextures();
    if (!milestoneBadge) {
      showLevelClear();
      return;
    }
    this.badgeUnlockOverlay.show({
      badge: milestoneBadge,
      texture: TextureCache.get(`bowl_badge_${milestoneBadge.levelNumber}`),
      shareReward: {
        rewardLabel: '万能道具券',
        iconTexture: this.getUniversalTicketIconTexture(),
        canClaim: canClaimDailyShareTicketReward(),
        ownedCount: getUniversalToolTicketCount(),
        onShare: async () => {
          const cardImageUrl = await createBadgeShareCard({ badge: milestoneBadge });
          const shareResult = await shareGameForReward({
            title: `欧气拉满！刚解锁「${milestoneBadge.title}」勋章，卡皮巴拉邀你来炫一碗`,
            imageUrl: cardImageUrl ?? undefined,
          });
          if (shareResult === 'unavailable') {
            return { status: 'unavailable' };
          }
          if (shareResult === 'failed') {
            return { status: 'failed' };
          }
          const reward = claimDailyShareTicketReward();
          if (!reward.granted) {
            return { status: 'already_claimed', count: reward.count };
          }
          analytics.track('tool_reward_claim', {
            level_id: this.levelDef?.levelNumber,
            tool_kind: 'universal_ticket',
            count_after: reward.count,
            source: 'daily_share',
          });
          this.refreshToolInventoryBadges();
          return { status: 'claimed', count: reward.count };
        },
      },
      onClose: showLevelClear,
    });
  }

  private async watchClearDoubleRewardAd(
    levelId: number,
    extraCoins: number,
    isMaster: boolean,
  ): Promise<boolean> {
    if (this.rewardedAdBusy) {
      this.toast('广告加载中');
      return false;
    }
    if (getDailyClearDoubleStatus().remaining <= 0) {
      this.toast('今日双倍领赏次数已用完');
      return false;
    }
    this.rewardedAdBusy = true;
    try {
      const result = await showGameplayRewardedAd({
        scene: 'bowl_level_clear_double',
        levelId,
        extra: { is_master: isMaster, extra_coins: extraCoins },
      });
      if (result === 'completed' || result === 'unavailable') {
        if (result === 'unavailable') {
          recordDailyAdMilestoneView();
        }
        const quota = consumeDailyClearDoubleUse();
        if (!quota.ok) {
          this.toast('今日双倍领赏次数已用完');
          return false;
        }
        addCoins(extraCoins);
        AudioManager.playCoinSparkleSound();
        this.coinBar.refresh();
        this.coinBar.bump();
        this.coinBar.showGainPopup(extraCoins);
        this.toast(`双倍赏金到账！额外 +${extraCoins} 金币`);
        return true;
      }
      if (result === 'skipped') {
        this.toast('看完视频即可领双倍赏金');
      } else {
        this.toast('广告暂不可用，请稍后再试');
      }
      return false;
    } finally {
      this.rewardedAdBusy = false;
    }
  }

  private showLoseOverlay(): void {
    this.hideToolHelpPanel();
    this.hideUnlockPlateConfirmOverlay();
    this.hideQuickUnlockBar();
    this.exitBufferPanic();
    this.fruitLayer.eventMode = 'none';
    const failLevelId = this.activeMasterChallenge
      ? BOWL_LEVEL_COUNT + this.activeMasterChallenge.masterStage
      : this.levelDef.levelNumber;
    // 补齐真实失败漏斗埋点：暂存碟爆满触发复活弹层即记一次 buffer_full 失败，彻底消除经分 total_fails=0 盲区
    analytics.track(EVENT_NAMES.LEVEL_FAIL, {
      level_id: failLevelId,
      level_name: this.levelDef.displayName,
      orders_remaining: this.ordersRemaining,
      total_orders: this.totalOrdersForProgress,
      duration_ms: this.roundStartTs > 0 ? Date.now() - this.roundStartTs : 0,
      reason: 'buffer_full',
      is_master: Boolean(this.activeMasterChallenge),
    });
    trackAdEntryShow({
      scene: 'level_fail_revive',
      levelId: failLevelId,
      extra: { orders_remaining: this.ordersRemaining },
    });
    this.reviveOverlay.show({
      totalOrders: this.totalOrdersForProgress,
      ordersRemaining: this.ordersRemaining,
      onRevive: () => {
        void this.runRewardedGameplayAction('level_fail_revive', () => {
          this.performRevive();
          this.reviveOverlay.hide();
          this.fruitLayer.eventMode = 'static';
        });
      },
      onRetry: () => {
        this.reviveOverlay.hide();
        if (this.isWorldPotMode && this.activeWorldCtx) {
          this.launchAnotherWorldPotWithTicket(
            this.activeWorldCtx.country.id,
            this.activeWorldCtx.stage.stageNumber,
            'retry',
            () => {
              this.navigateToHome();
            },
          );
          return;
        }
        resetBowlClearStreak();
        this.fruitLayer.eventMode = 'static';
        this.startRound();
      },
      onHome: () => {
        resetBowlClearStreak();
        this.reviveOverlay.hide();
        this.fruitLayer.eventMode = 'static';
        this.navigateToHome();
      },
    });
  }

  private pickFruit(fruit: FruitItem): void {
    if (
      fruit.picked ||
      fruit.hiddenReserve ||
      fruit.phase !== 'bowl' ||
      this.isBowlInteractionBlocked()
    ) {
      return;
    }
    this.idleOrderHintSec = 0;
    /** 新手引导期间，订单步阶段忽略所有水果点击；水果步仅放行当前高亮目标 */
    if (this.tutorialActive) {
      if (this.tutorialStep !== 'fruit') {
        return;
      }
      if (fruit !== this.tutorialTargetFruit) {
        return;
      }
    }

    /** 冻果：跳过订单飞盘路径，强制走 buffer。解冻完成后才按普通水果交付 */
    const plateIdx = !fruit.frozen ? this.resolvePlateForFruitId(fruit.fruitId) : null;
    if (plateIdx !== null) {
      const slot = this.parallelOrders[plateIdx];
      if (!slot) {
        return;
      }
      this.playFruitTapFeedback(fruit, 'order');
      // 捞起目标水果瞬间，上方对应订单盘的目标水果同步放大闪亮呼应！
      this.playOrderTargetAnticipation(plateIdx);
      AudioManager.playScoopSound();
      fruit.picked = true;
      fruit.phase = 'flying';
      fruit.eventMode = 'none';
      this.liftFruitToFlyingLayer(fruit);
      const fromX = fruit.x;
      const fromY = fruit.y;
      const reservedProgress = this.getOrderReservedProgress(plateIdx);
      this.pendingOrderPlateCounts[plateIdx] += 1;
      const world = this.getPlateSlotWorld(plateIdx, reservedProgress);
      this.runFlightToPlate(fruit, fromX, fromY, world.x, world.y, () => {
        this.pendingOrderPlateCounts[plateIdx] = Math.max(0, this.pendingOrderPlateCounts[plateIdx] - 1);
        this.finishOrderCommitForFruit(fruit, plateIdx);
      });
      this.tryScoopLinkedWorldPartner(fruit);
      return;
    }

    const emptyIdx = this.findFirstEmptyBufferSlot();
    if (emptyIdx < 0) {
      fruit.playInvalidShake();
      this.bowlVfxLayer.playTapRipple(fruit.x, fruit.y, 'invalid');
      this.spawnTapSoupRipples(fruit.x, fruit.y, 'invalid');
      this.soupDisturbanceSec = Math.max(this.soupDisturbanceSec, 0.3);
      this.soupEdgeWaveBoostSec = Math.max(this.soupEdgeWaveBoostSec, 0.38);
      // 若此时有盘位刚完单正在换新单、或暂存果正在自动飞盘，宽容拒点而不误判满槽失败！
      if (this.awaitingRefillPlates.size > 0 || this.bufferFlightBusy) {
        Haptics.light();
        return;
      }
      Haptics.heavy();
      this.showLoseOverlay();
      return;
    }

    fruit.picked = true;
    this.playFruitTapFeedback(fruit, fruit.frozen ? 'frozen' : 'buffer');
    AudioManager.playScoopSound();
    fruit.phase = 'flying';
    fruit.eventMode = 'none';
    this.pendingBufferSlotIndexes.add(emptyIdx);
    // 必须先提升到无遮罩的 flyingFruitLayer（与飞订单盘路径一致），避免飞出碗口瞬间被 bowlContentMask 裁切隐身！
    this.liftFruitToFlyingLayer(fruit);
    this.tryScoopLinkedWorldPartner(fruit);

    const holder = this.slotStripHolders[emptyIdx]!;
    const lay = computeBufferStripLayout(this.bufferSize, Game.logicWidth);
    const endGlobal = holder.toGlobal(new PIXI.Point(lay.slotW / 2, lay.slotH / 2));
    const parent = this.flyingFruitLayer;
    const endLocal = parent.toLocal(endGlobal);
    const fromX = fruit.x;
    const fromY = fruit.y;
    const startScale = fruit.scale.x || 1;
    const startRot = ((fruit.rotation + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
    const duration = 0.28;
    let elapsed = 0;

    const ticker = () => {
      elapsed += Game.ticker.deltaMS / 1000;
      const progress = Math.min(elapsed / duration, 1);
      const eased = 1 - (1 - progress) * (1 - progress);
      fruit.x = fromX + (endLocal.x - fromX) * eased;
      fruit.y = fromY + (endLocal.y - fromY) * eased - Math.sin(progress * Math.PI) * 44;
      // 破水拎起先放大再优雅落入暂存槽，并摆正角度
      const liftPop = progress < 0.38
        ? startScale * (1 + Math.sin((progress / 0.38) * Math.PI * 0.5) * 0.22)
        : startScale * 1.22 + (0.88 - startScale * 1.22) * ((progress - 0.38) / 0.62);
      fruit.scale.set(liftPop);
      fruit.rotation = startRot * (1 - eased);
      fruit.syncUprightAttachments();

      if (progress >= 1) {
        Game.ticker.remove(ticker);
        const anchor = this.bufferSlotAnchors[emptyIdx]!;
        this.pendingBufferSlotIndexes.delete(emptyIdx);
        fruit.picked = false;
        fruit.phase = 'buffer';
        fruit.bufferSlotIndex = emptyIdx;
        parent.removeChild(fruit);
        fruit.position.set(0, 0);
        fruit.rotation = 0;
        fruit.angularVel = 0;
        fruit.scale.set(0.88);
        fruit.syncUprightAttachments();
        this.resetFruitStandaloneVisual(fruit);
        anchor.addChild(fruit);
        this.bufferSlots[emptyIdx] = fruit;
        this.playBufferSlotLandFeedback(emptyIdx);
        // 触发式按需教学：新手首次把非订单果点进暂存碟时，不锁屏轻提醒「满5格会失败」
        if (!isBowlBufferHintDone() && !fruit.frozen && !this.tutorialActive) {
          markBowlBufferHintDone();
          const lay = computeBufferStripLayout(this.bufferSize, Game.logicWidth);
          this.spawnNonBlockingGuideHint(
            `非订单果会暂存，满 ${this.bufferSize} 格会失败哦`,
            this.bufferStripRowY + lay.slotH + 28,
            2.8,
          );
        }
        if (fruit.frozen) {
          /** 冻果落槽即启动倒计时；归零后由 BowlScene.update 自动解冻 */
          fruit.frostRemainingMs = FROZEN_FRUIT_THAW_MS;
          fruit.refreshFrostTimerLabel();
        }
        this.tryConsumeOrderFromBuffer();
        /**
         * tryConsumeOrderFromBuffer 命中即时清空槽位 + 自评 panic；
         * 没命中时走这里兜底再评一次，保证"全占满 + 没匹配"必然进入危险态。
         */
        this.evaluateBufferPanicState();
      }
    };

    Game.ticker.add(ticker);
  }

  private runFlightToPlate(
    fruit: FruitItem,
    fromX: number,
    fromY: number,
    targetX: number,
    targetY: number,
    onDone: () => void,
  ): void {
    const startScale = fruit.scale.x || 1;
    const startRot = ((fruit.rotation + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
    const fruitColor = this.getIngredientConfig(fruit.fruitId)?.color ?? 0xffe885;
    const duration = 0.26;
    let elapsed = 0;
    let trailMark = 0;
    const ticker = () => {
      elapsed += Game.ticker.deltaMS / 1000;
      const progress = Math.min(elapsed / duration, 1);
      if (progress >= 0.28 + trailMark * 0.24 && trailMark < 3) {
        trailMark += 1;
        this.uiVfxLayer.playFlightSparkle(fruit.x, fruit.y, fruitColor);
      }
      const eased = 1 - (1 - progress) * (1 - progress);
      fruit.x = fromX + (targetX - fromX) * eased;
      fruit.y = fromY + (targetY - fromY) * eased - Math.sin(progress * Math.PI) * 58;
      // 参考标杆动效：拎出水面先向镜头明显放大（1.25x），再轻盈收束落盘并摆正（适配放大后的 58px 盘内成品图）
      const liftScale = progress < 0.36
        ? startScale * (1 + Math.sin((progress / 0.36) * Math.PI * 0.5) * 0.25)
        : startScale * 1.25 + (0.78 - startScale * 1.25) * ((progress - 0.36) / 0.64);
      fruit.scale.set(liftScale);
      fruit.rotation = startRot * (1 - eased);
      fruit.syncUprightAttachments();

      if (progress >= 1) {
        Game.ticker.remove(ticker);
        fruit.rotation = 0;
        onDone();
      }
    };
    Game.ticker.add(ticker);
  }

  private tryConsumeOrderFromBuffer(): void {
    if (this.isBowlInteractionBlocked()) {
      return;
    }
    if (this.bufferFlightBusy) {
      return;
    }

    const match = this.findLeftmostBufferPlateMatch();
    if (!match) {
      return;
    }

    const { bufIdx, plateIdx } = match;
    const slotState = this.parallelOrders[plateIdx];
    if (!slotState || this.getOrderReservedProgress(plateIdx) >= this.orderSize) {
      return;
    }

    const fruit = this.bufferSlots[bufIdx];
    if (!fruit || fruit.fruitId !== slotState.fruitId) {
      return;
    }

    this.bufferFlightBusy = true;
    this.bufferSlots[bufIdx] = null;
    this.evaluateBufferPanicState();
    const srcHolder = this.slotStripHolders[bufIdx];
    if (srcHolder && !srcHolder.destroyed) {
      // 暂存碟卸重轻弹一下
      playSettleSinkBounce(srcHolder, -3, 0.96, 1.05, 0.18);
    }
    this.playOrderTargetAnticipation(plateIdx);
    AudioManager.playScoopSound();
    Haptics.light();

    const anchor = this.bufferSlotAnchors[bufIdx]!;
    const worldStart = anchor.toGlobal(new PIXI.Point(fruit.x, fruit.y));
    anchor.removeChild(fruit);
    const lp = this.fruitLayer.toLocal(worldStart);
    fruit.position.copyFrom(lp);
    fruit.scale.set(this.randomInRange(1.24, 1.46));
    this.resetFruitStandaloneVisual(fruit);
    this.flyingFruitLayer.addChild(fruit);
    fruit.phase = 'flying';
    fruit.picked = true;
    fruit.eventMode = 'none';
    fruit.bufferSlotIndex = null;

    const reservedProgress = this.getOrderReservedProgress(plateIdx);
    this.pendingOrderPlateCounts[plateIdx] += 1;
    const world = this.getPlateSlotWorld(plateIdx, reservedProgress);
    const fromX = fruit.x;
    const fromY = fruit.y;
    this.runFlightToPlate(fruit, fromX, fromY, world.x, world.y, () => {
      this.pendingOrderPlateCounts[plateIdx] = Math.max(0, this.pendingOrderPlateCounts[plateIdx] - 1);
      this.bufferFlightBusy = false;
      this.finishOrderCommitForFruit(fruit, plateIdx);
    });
  }

  private finishOrderCommitForFruit(fruit: FruitItem, plateIdx: PlateIdx): void {
    const slot = this.parallelOrders[plateIdx];
    if (!slot || slot.fruitId !== fruit.fruitId || slot.progress >= this.orderSize) {
      console.error(
        `[BowlScene] 订单提交异常：${fruit.fruitId} 无法提交到盘 ${plateIdx}。` +
          `当前盘=${slot ? `${slot.fruitId} ${slot.progress}/${this.orderSize}` : 'empty'}`,
      );
      fruit.removeFromParent();
      const fi = this.fruits.indexOf(fruit);
      if (fi >= 0) {
        this.fruits.splice(fi, 1);
      }
      fruit.destroy({ children: true });
      this.renderOrders();
      this.refreshHud();
      this.checkLevelClear();
      if (!this.isBowlInteractionBlocked()) {
        this.tryConsumeOrderFromBuffer();
      }
      return;
    }

    this.remainingCounts[fruit.fruitId] = Math.max(0, (this.remainingCounts[fruit.fruitId] ?? 0) - 1);
    const committedSlotIndex = slot.progress;
    slot.progress += 1;
    fruit.removeFromParent();
    const fi = this.fruits.indexOf(fruit);
    if (fi >= 0) {
      this.fruits.splice(fi, 1);
    }
    fruit.destroy({ children: true });
    const order = this.parallelOrders[plateIdx];
    const isCompletingOrder = Boolean(order && order.progress >= this.orderSize);
    this.renderOrders();
    this.playOrderPlateHitFeedback(plateIdx, committedSlotIndex, isCompletingOrder);
    this.refreshHud();
    this.rebalanceHiddenReserveVisibility();

    /** 先让引导决定下一步（结束 or 指下一颗），再走通用补盘 / 关卡判定 */
    this.onTutorialFruitDelivered(plateIdx);
    if (isCompletingOrder) {
      if (this.orderProgressBadgeRoot && !this.orderProgressBadgeRoot.destroyed) {
        playElasticSquashPop(this.orderProgressBadgeRoot, 1.24, 0.84, 0.26);
      }
      this.refillPlateAfterComplete(plateIdx);
    } else {
      this.checkLevelClear();
      if (!this.isBowlInteractionBlocked()) {
        this.tryConsumeOrderFromBuffer();
      }
    }
  }

  private renderOrders(): void {
    for (let i = 0; i < 4; i += 1) {
      const view = this.orderViews[i]!;
      if (i >= this.parallelPlateCount) {
        view.container.visible = false;
        continue;
      }
      view.container.visible = true;
      const o = this.parallelOrders[i as PlateIdx];
      const isTransitioning = this.transitioningPlates.has(i as PlateIdx);
      if (o) {
        const almostDone = this.orderSize - o.progress === 1 && o.progress > 0;
        const label = o.progress > 0 ? `${o.progress}/${this.orderSize}` : `x${this.orderSize}`;
        this.paintOrderBubble(view, o.fruitId, label, almostDone);
        if (!isTransitioning) {
          view.container.alpha = 1;
        }
      } else {
        this.paintOrderBubble(view, null, '—', false);
        if (!isTransitioning) {
          view.container.alpha = 0.55;
        }
      }
    }
    this.refreshOrderPlateIcons();
  }

  /**
   * `plateIndex` 对应四枚圆盘圆心；`slotIndex` 为盘上三角槽位（整体下移 8px、半径扩至 30px，
   * 让 58px 饱满食材错落稳放于白瓷盘心且不与上方气泡小尾巴打架）。
   */
  private getPlateSlotWorld(plateIndex: PlateIdx, slotIndex: number): PIXI.Point {
    const raw = this.orderPlateCenterX[plateIndex];
    const cx = raw > 0 ? raw : Game.logicWidth * (plateIndex === 0 ? 0.22 : plateIndex === 1 ? 0.5 : 0.78);
    const cy = this.orderPlateRowY + 8;
    const R = 30;
    const n = Math.max(1, Math.min(this.orderSize, 8));
    const idx = Math.min(Math.max(0, slotIndex), n - 1);
    const step = (Math.PI * 2) / n;
    const offset = -Math.PI / 2;
    const a = offset + idx * step;
    return new PIXI.Point(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
  }

  /** 解锁盘上已收集的订单水果/菜品（58px 大图饱满呈盘，一眼清晰） */
  private refreshOrderPlateIcons(): void {
    this.plateIconLayer.removeChildren();
    for (const pv of this.plateVisualHolders) {
      pv.iconLayer.removeChildren();
    }
    if (this.orderPlateRowY <= 0) {
      return;
    }
    const side = 58;
    for (let plateIdx = 0; plateIdx < this.parallelPlateCount; plateIdx += 1) {
      const o = this.parallelOrders[plateIdx as PlateIdx];
      if (!o) {
        continue;
      }
      const tex = TextureCache.get(o.fruitId);
      if (!tex) {
        continue;
      }
      for (let i = 0; i < o.progress; i += 1) {
        const sp = new PIXI.Sprite(tex);
        sp.anchor.set(0.5);
        const tw = tex.width;
        const th = tex.height;
        if (tw > 0 && th > 0) {
          if (tw >= th) {
            sp.width = side;
            sp.height = (th / tw) * side;
          } else {
            sp.height = side;
            sp.width = (tw / th) * side;
          }
        }
        const p = this.getPlateSlotWorld(plateIdx as PlateIdx, i);
        const pv = this.plateVisualHolders[plateIdx];
        if (!pv) {
          continue;
        }
        sp.position.set(p.x - pv.holder.x, p.y - pv.holder.y);
        pv.iconLayer.addChild(sp);
      }
    }
  }

  private refreshHud(): void {
    const totalLeft = this.orderFruitIds.reduce((sum, id) => sum + (this.remainingCounts[id] ?? 0), 0);
    if (totalLeft <= 0) {
      this.ordersRemaining = 0;
    }
    this.hudRemainderText.text = String(this.ordersRemaining);
    this.refreshOrderProgressDisplay();
    this.layoutHudHeaderPill();
  }

  private layoutHudHeaderPill(): void {
    const pillCenterY = Game.safeTop + 42;
    const pillCenterX = Game.logicWidth / 2 + 22;
    this.hudCloche.visible = false;
    this.hudRemainderText.visible = false;

    const plaqueTex = TextureCache.get(BOWL_HUD_TITLE_PLAQUE_KEY);
    if (plaqueTex && plaqueTex !== PIXI.Texture.EMPTY && plaqueTex.width > 16) {
      this.hudPillBg.clear();
      this.hudTitlePlaqueSprite.visible = true;
      this.hudTitlePlaqueSprite.texture = plaqueTex;
      const targetW = 282;
      const targetH = Math.round(targetW * (plaqueTex.height / plaqueTex.width));
      this.hudTitlePlaqueSprite.width = targetW;
      this.hudTitlePlaqueSprite.height = targetH;
      this.hudTitlePlaqueSprite.position.set(pillCenterX, pillCenterY);

      const maxTextW = 216;
      this.hudLevelText.scale.set(1);
      if (this.hudLevelText.width > maxTextW) {
        this.hudLevelText.scale.set(maxTextW / this.hudLevelText.width);
      }
      this.hudLevelText.position.set(pillCenterX, pillCenterY + 1);
      return;
    }

    // 贴图加载前的柔和暖木兜底
    this.hudTitlePlaqueSprite.visible = false;
    const pillTop = Game.safeTop + 17;
    const pillH = 50;
    const maxTextW = 230;
    this.hudLevelText.scale.set(1);
    if (this.hudLevelText.width > maxTextW) {
      this.hudLevelText.scale.set(maxTextW / this.hudLevelText.width);
    }
    this.hudLevelText.position.set(pillCenterX, pillCenterY);

    const pillW = Math.max(236, Math.min(278, this.hudLevelText.width + 52));
    const pillLeft = Math.round(pillCenterX - pillW / 2);
    this.hudPillBg.clear();
    this.hudPillBg.beginFill(0xfff6e2, 0.96);
    this.hudPillBg.lineStyle(3.5, 0x6b3d1e, 1);
    this.hudPillBg.drawRoundedRect(pillLeft, pillTop, pillW, pillH, 16);
    this.hudPillBg.endFill();
  }

  private buildHudClocheIcon(): void {
    this.hudCloche.removeChildren();
    const g = new PIXI.Graphics();
    const gold = 0xf5dc73;
    g.lineStyle(2.2, gold, 1);
    g.beginFill(0xfffef8, 0.24);
    g.moveTo(-8, 6);
    g.quadraticCurveTo(-8, -6, 0, -8);
    g.quadraticCurveTo(8, -6, 8, 6);
    g.lineTo(8, 9);
    g.lineTo(-8, 9);
    g.closePath();
    g.endFill();
    g.lineStyle(2, gold, 0.92);
    g.beginFill(0xfffef8, 0.14);
    g.drawEllipse(0, 11.5, 9.5, 3.2);
    g.endFill();
    this.hudCloche.addChild(g);
  }

  private paintOrderBubble(
    view: OrderBubbleView,
    fruitId: FruitId | null,
    count: string,
    almostDone = false,
  ): void {
    const normalTex = TextureCache.get(BOWL_ORDER_BUBBLE_TEXTURE_KEY);
    const hotTex = TextureCache.get(BOWL_ORDER_BUBBLE_HOT_TEXTURE_KEY);
    const artTex = almostDone ? (hotTex ?? normalTex) : normalTex;

    if (artTex && artTex !== PIXI.Texture.EMPTY && artTex.width > 16) {
      view.iconBg.visible = false;
      view.tailBg.visible = false;
      view.bubbleShadow.texture = artTex;
      view.bubbleShadow.width = ORDER_BUBBLE_W;
      view.bubbleShadow.height = ORDER_BUBBLE_ART_H;
      view.bubbleShadow.position.set(2, 5);
      view.bubbleShadow.tint = 0x452b16;
      view.bubbleShadow.alpha = 0.16;
      view.bubbleShadow.visible = true;

      view.bubbleSprite.texture = artTex;
      view.bubbleSprite.width = ORDER_BUBBLE_W;
      view.bubbleSprite.height = ORDER_BUBBLE_ART_H;
      view.bubbleSprite.position.set(0, 0);
      view.bubbleSprite.tint = 0xffffff;
      view.bubbleSprite.visible = true;
    } else {
      view.bubbleShadow.visible = false;
      view.bubbleSprite.visible = false;
      view.iconBg.visible = true;
      view.tailBg.visible = true;
      const fill = almostDone ? 0xfff8dc : 0xfffaf0;
      const stroke = almostDone ? 0x9b4d18 : 0x4b3222;
      view.iconBg.clear();
      view.iconBg.beginFill(0x3a2414, 0.14);
      view.iconBg.drawRoundedRect(2, 4, ORDER_BUBBLE_W, ORDER_BUBBLE_H, 24);
      view.iconBg.endFill();
      view.iconBg.beginFill(fill);
      view.iconBg.lineStyle(3.2, stroke, 1);
      view.iconBg.drawRoundedRect(0, 0, ORDER_BUBBLE_W, ORDER_BUBBLE_H, 24);
      view.iconBg.endFill();
      view.iconBg.removeChildren();

      view.tailBg.clear();
      view.tailBg.beginFill(fill);
      view.tailBg.lineStyle(3.2, stroke, 1);
      view.tailBg.moveTo(ORDER_BUBBLE_W * 0.44, ORDER_BUBBLE_H);
      view.tailBg.lineTo(ORDER_BUBBLE_W * 0.5, ORDER_BUBBLE_H + 12);
      view.tailBg.lineTo(ORDER_BUBBLE_W * 0.56, ORDER_BUBBLE_H);
      view.tailBg.closePath();
      view.tailBg.endFill();
    }

    if (fruitId) {
      const tex = TextureCache.get(fruitId);
      if (tex) {
        view.iconSprite.texture = tex;
        view.iconSprite.visible = true;
        view.iconPlaceholder.visible = false;
        const side = ORDER_BUBBLE_ICON_SIDE;
        const tw = tex.width;
        const th = tex.height;
        if (tw > 0 && th > 0) {
          if (tw >= th) {
            view.iconSprite.width = side;
            view.iconSprite.height = (th / tw) * side;
          } else {
            view.iconSprite.height = side;
            view.iconSprite.width = (tw / th) * side;
          }
        }
      } else {
        view.iconSprite.visible = false;
        view.iconPlaceholder.visible = true;
        view.iconPlaceholder.text = '…';
      }
    } else {
      view.iconSprite.visible = false;
      view.iconPlaceholder.visible = true;
      view.iconPlaceholder.text = '—';
    }

    view.countText.style.fill = almostDone ? 0xd04b0a : 0x452819;
    view.countText.style.fontWeight = '900';
    view.countText.style.fontSize = count.includes('/') ? 26 : 30;
    view.countText.position.set(109, ORDER_BUBBLE_H * 0.5 + 1);
    view.countText.text = count;
  }

  private createOrderBubble(x: number, y: number): OrderBubbleView {
    const container = new PIXI.Container();
    container.position.set(x, y);

    const bubbleShadow = new PIXI.Sprite(PIXI.Texture.EMPTY);
    bubbleShadow.visible = false;
    container.addChild(bubbleShadow);

    const bubbleSprite = new PIXI.Sprite(PIXI.Texture.EMPTY);
    bubbleSprite.visible = false;
    container.addChild(bubbleSprite);

    const bubble = new PIXI.Graphics();
    container.addChild(bubble);

    const tail = new PIXI.Graphics();
    container.addChild(tail);

    const iconSprite = new PIXI.Sprite(PIXI.Texture.EMPTY);
    iconSprite.anchor.set(0.5);
    iconSprite.position.set(47, ORDER_BUBBLE_H * 0.5);
    container.addChild(iconSprite);

    const iconPlaceholder = new PIXI.Text('?', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 22,
      fill: 0x5a3d2b,
      fontWeight: '700',
    });
    iconPlaceholder.anchor.set(0.5);
    iconPlaceholder.position.set(47, ORDER_BUBBLE_H * 0.5);
    iconPlaceholder.visible = false;
    container.addChild(iconPlaceholder);

    const countText = new PIXI.Text('', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 30,
      fill: 0x452819,
      fontWeight: '900',
    });
    countText.anchor.set(0.5);
    countText.position.set(109, ORDER_BUBBLE_H * 0.5 + 1);
    countText.resolution = 2;
    container.addChild(countText);

    return {
      container,
      bubbleShadow,
      bubbleSprite,
      iconBg: bubble,
      tailBg: tail,
      iconSprite,
      iconPlaceholder,
      countText,
    };
  }

  private createPlate(x: number, y: number, radius: number, locked: boolean): void {
    const holder = new PIXI.Container();
    const plateIndex = this.plateVisualHolders.length;
    holder.position.set(x, y);
    holder.visible = false;
    if (locked) {
      holder.eventMode = 'static';
      holder.cursor = 'pointer';
      holder.hitArea = new PIXI.Circle(0, 0, radius);
      holder.on('pointertap', () => {
        if (this.isBowlInteractionBlocked() || !this.plateVisualHolders[plateIndex]?.locked) {
          return;
        }
        AudioManager.playButtonSound();
        this.showUnlockPlateConfirmOverlay();
      });
    }
    const iconLayer = new PIXI.Container();
    const plate = new PIXI.Graphics();
    plate.lineStyle(6, locked ? 0x4f433b : 0x6a4c34, 0.95);
    plate.beginFill(locked ? 0x504843 : 0xfffaf2);
    plate.drawCircle(0, 0, radius);
    plate.endFill();
    holder.addChild(plate);

    const plateInner = new PIXI.Graphics();
    plateInner.beginFill(locked ? 0x66615a : 0xfffdfa, locked ? 0.35 : 0.95);
    plateInner.drawCircle(0, 0, radius - 11);
    plateInner.endFill();
    holder.addChild(plateInner);
    holder.addChild(iconLayer);
    this.container.addChild(holder);
    this.plateVisualHolders.push({ holder, radius, locked, iconLayer });
  }

  /** 雪碧左列圆盘、右列横槽替换矢量 */
  private mountBoardPlateArt(): void {
    for (const pv of this.plateVisualHolders) {
      this.remountPlateDisc(pv);
    }
    this.mountBufferStripTextures();
  }

  private randomInRange(min: number, max: number): number {
    return min + Math.random() * (max - min);
  }

  private randomBowlFruitScale(fruitId: FruitId): number {
    if (this.activeWorldCtx) {
      const worldMult = this.activeWorldCtx.dishSizeMultiplierMap.get(fruitId) ?? 1.06;
      return this.randomInRange(BOWL_FRUIT_SCALE_MIN, BOWL_FRUIT_SCALE_MAX) * worldMult;
    }
    const multiplier = BOWL_FRUIT_SIZE_MULTIPLIER[fruitId] ?? 1;
    return this.randomInRange(BOWL_FRUIT_SCALE_MIN, BOWL_FRUIT_SCALE_MAX) * multiplier;
  }

  private moveFruitToSoupLayer(fruit: FruitItem, target: PIXI.Container): void {
    if (fruit.parent === target) {
      this.applyFruitSoupVisual(fruit);
      return;
    }
    const wasSubmerged = fruit.parent === this.submergedFruitLayer;
    const parent = fruit.parent;
    if (parent) {
      const world = parent.toGlobal(new PIXI.Point(fruit.x, fruit.y));
      parent.removeChild(fruit);
      fruit.position.copyFrom(target.toLocal(world));
    }
    target.addChild(fruit);
    this.applyFruitSoupVisual(fruit);
    // 破水而出瞬间：释放一道轻柔羽化圆涟漪 + 极淡手绘微水线
    if (wasSubmerged && target === this.surfaceFruitLayer && !fruit.hiddenReserve && !fruit.picked) {
      const overlay = this.getSoupOverlayStyle();
      const radius = this.getFruitCollisionRadius(fruit);
      this.liquidFlow.spawnSoftRipple(fruit.x, fruit.y, {
        startRadius: radius * 0.65,
        endRadius: radius * 1.45,
        durationSec: 0.58,
        alpha: 0.24,
        count: 1,
      });
      this.bowlWaterlineFxLayer.spawnFruitWaterline(
        fruit.x,
        fruit.y,
        radius * 0.94,
        overlay.bubbleColor,
        'surface',
      );
    }
  }

  private mountFruitInBowlLayer(fruit: FruitItem, rerollDepth = false): void {
    if (rerollDepth) {
      fruit.bobSeed = Math.random() * Math.PI * 2;
      // 均匀铺开三层纵深（底层深浸 0.10~0.34 / 中层半浸 0.34~0.66 / 顶层浮面 0.66~0.95），开局第一帧即满满有层次
      fruit.soupDepth = 0.10 + Math.random() * 0.85;
      fruit.soupDepthVel = 0;
    }
    if (fruit.hiddenReserve) {
      fruit.targetSoupDepth = 0.08;
      fruit.soupDepth = 0.06;
      this.submergedFruitLayer.addChild(fruit);
    } else {
      const layer =
        fruit.soupDepth >= 0.66
          ? this.surfaceFruitLayer
          : fruit.soupDepth >= 0.34
            ? this.midFruitLayer
            : this.submergedFruitLayer;
      layer.addChild(fruit);
    }
    this.applyFruitSoupVisual(fruit);
  }

  private updateShuffleIceDepth(fruit: FruitItem): void {
    const progress = 1 - this.shuffleIceResurfaceSec / SHUFFLE_ICE_RESURFACE_SEC;
    const stagger = ((Math.sin(fruit.bobSeed * 1.37) + 1) / 2) * 0.42;
    const shouldFloat = progress >= SHUFFLE_ICE_HOLD_SUBMERGED_RATIO + stagger;
    this.moveFruitToSoupLayer(fruit, shouldFloat ? this.surfaceFruitLayer : this.submergedFruitLayer);
  }

  private isFruitSoupDepthSimulated(fruit: FruitItem): boolean {
    return (
      fruit.phase === 'bowl' &&
      !fruit.picked &&
      !fruit.hiddenReserve &&
      fruit.fruitId !== ICE_CUBE_ID
    );
  }

  private getFruitCollisionRadius(fruit: FruitItem): number {
    const bounds = fruit.display.getLocalBounds();
    const displayScale = Math.max(
      Math.abs(fruit.display.scale.x) || 1,
      Math.abs(fruit.display.scale.y) || 1,
    );
    const sx = Math.abs(fruit.scale.x) || 1;
    return Math.max(28, Math.max(bounds.width, bounds.height) * 0.5 * displayScale * sx * 0.88);
  }

  /** 浮沉积分：目标深度 + 浮力/重力 + 叠放挤压，再按深度滞回切换上下层 */
  private applyFruitSoupDepthPhysics(dt: number): void {
    const active = this.fruits.filter((fruit) => this.isFruitSoupDepthSimulated(fruit));
    if (active.length <= 0) {
      return;
    }

    const step = Math.min(dt, 0.05);
    const damp = Math.exp(-FRUIT_SOUP_DEPTH_DAMPING * step);
    const maxDistSq = FRUIT_SOUP_DEPTH_COLLISION_DIST * FRUIT_SOUP_DEPTH_COLLISION_DIST;
    const inShuffleAnim = this.shuffleDepthSwapSec > 0;
    const targetPull = inShuffleAnim ? SHUFFLE_DEPTH_TARGET_PULL : FRUIT_SOUP_DEPTH_TARGET_PULL;
    const maxSpeed = inShuffleAnim ? SHUFFLE_DEPTH_MAX_SPEED : FRUIT_SOUP_DEPTH_MAX_SPEED;

    for (const fruit of active) {
      let force =
        (fruit.targetSoupDepth - fruit.soupDepth) * targetPull +
        (1 - fruit.soupDepth) * FRUIT_SOUP_DEPTH_BUOYANCY -
        fruit.soupDepth * FRUIT_SOUP_DEPTH_GRAVITY;
      const radius = this.getFruitCollisionRadius(fruit);

      for (const other of active) {
        if (other === fruit) {
          continue;
        }
        const dx = other.x - fruit.x;
        const dy = other.y - fruit.y;
        const distSq = dx * dx + dy * dy;
        if (distSq >= maxDistSq || distSq < 1) {
          continue;
        }
        const dist = Math.sqrt(distSq);
        const minDist = radius + this.getFruitCollisionRadius(other);
        if (dist >= minDist) {
          continue;
        }
        const overlap = 1 - dist / minDist;
        const push = overlap * FRUIT_SOUP_DEPTH_COLLISION_PUSH * step;
        if (dy > 6) {
          force += push;
        } else if (dy < -6) {
          force -= push * 0.92;
        }
      }

      fruit.soupDepthVel += force * step;
      fruit.soupDepthVel *= damp;
      fruit.soupDepthVel = Math.max(-maxSpeed, Math.min(maxSpeed, fruit.soupDepthVel));
      fruit.soupDepth = Math.max(0, Math.min(1, fruit.soupDepth + fruit.soupDepthVel * step));
      this.syncFruitLayerFromSoupDepth(fruit);
      this.applyFruitSoupVisual(fruit);
    }
  }

  private syncFruitLayerFromSoupDepth(fruit: FruitItem): void {
    if (!this.isFruitSoupDepthSimulated(fruit)) {
      return;
    }
    let target: PIXI.Container;
    if (fruit.soupDepth >= 0.66) {
      target = this.surfaceFruitLayer;
    } else if (fruit.soupDepth >= 0.34) {
      target = this.midFruitLayer;
    } else {
      target = this.submergedFruitLayer;
    }
    if (fruit.parent !== target) {
      this.moveFruitToSoupLayer(fruit, target);
    }
  }

  private rebalanceSurfaceFruitFill(dt: number): void {
    /** 搅拌动画期间不抢写 targetSoupDepth，避免上下层交叉被配额系统拉回 */
    if (this.shuffleDepthSwapSec > 0) {
      return;
    }
    const visibleFruits = this.fruits.filter(
      (fruit) =>
        fruit.phase === 'bowl' &&
        !fruit.picked &&
        !fruit.hiddenReserve &&
        !NON_ORDER_FRUIT_IDS.has(fruit.fruitId),
    );
    if (visibleFruits.length <= 0) {
      return;
    }

    const ratioSurface = Math.ceil(visibleFruits.length * SURFACE_FILL_TARGET_RATIO);
    const denseBowlTarget = Math.min(
      SURFACE_FILL_TARGET_MAX,
      Math.max(SURFACE_FILL_TARGET_COUNT, ratioSurface),
    );
    let targetSurfaceCount =
      visibleFruits.length > SURFACE_FILL_TARGET_COUNT
        ? Math.min(visibleFruits.length, denseBowlTarget)
        : ratioSurface;
    if (visibleFruits.length >= 2) {
      const minSub = Math.min(SURFACE_FILL_MIN_SUBMERGED, Math.max(1, Math.floor(visibleFruits.length * 0.48)));
      targetSurfaceCount = Math.min(
        targetSurfaceCount,
        visibleFruits.length - minSub,
      );
    }
    targetSurfaceCount = Math.max(1, Math.min(visibleFruits.length, targetSurfaceCount));
    const { hx, hy } = this.getFruitSoupHalfExtents();
    const buckets: FruitItem[][] = Array.from(
      { length: SURFACE_FILL_GRID_COLS * SURFACE_FILL_GRID_ROWS },
      () => [],
    );

    const cellIndexFor = (fruit: FruitItem): number => {
      const nx = Math.max(0, Math.min(0.999, (fruit.x - this.bowlCenter.x + hx) / (hx * 2)));
      const ny = Math.max(0, Math.min(0.999, (fruit.y - this.bowlCenter.y + hy) / (hy * 2)));
      const col = Math.floor(nx * SURFACE_FILL_GRID_COLS);
      const row = Math.floor(ny * SURFACE_FILL_GRID_ROWS);
      return row * SURFACE_FILL_GRID_COLS + col;
    };

    for (const fruit of visibleFruits) {
      buckets[cellIndexFor(fruit)]!.push(fruit);
    }

    const selected = new Set<FruitItem>();
    const sortBySurfaceStability = (a: FruitItem, b: FruitItem): number => {
      if (a === this.tutorialTargetFruit) return -1;
      if (b === this.tutorialTargetFruit) return 1;
      const aSurface = a.parent === this.surfaceFruitLayer ? 0 : 1;
      const bSurface = b.parent === this.surfaceFruitLayer ? 0 : 1;
      return aSurface - bSurface || a.y - b.y || a.depthJitter - b.depthJitter;
    };

    // 第一轮：每个有水果的区域至少挑一颗在上层，避免局部空洞下面却有半透明水果。
    for (const bucket of buckets) {
      if (bucket.length <= 0 || selected.size >= targetSurfaceCount) {
        continue;
      }
      bucket.sort(sortBySurfaceStability);
      selected.add(bucket[0]!);
    }

    // 第二轮：剩余上层名额按区域轮询补齐，让密集区域也能有足够的上层水果但不集中爆堆。
    let progressed = true;
    while (selected.size < targetSurfaceCount && progressed) {
      progressed = false;
      for (const bucket of buckets) {
        if (selected.size >= targetSurfaceCount) {
          break;
        }
        const next = bucket.find((fruit) => !selected.has(fruit));
        if (next) {
          selected.add(next);
          progressed = true;
        }
      }
    }

    const targetBlend = 1 - Math.exp(-FRUIT_SOUP_DEPTH_TARGET_LERP * Math.min(dt, 0.05));
    let subOrder = 0;
    for (const fruit of visibleFruits) {
      const jitter = (fruit.depthJitter - 0.0005) * 40;
      let desired: number;
      if (selected.has(fruit)) {
        desired = Math.min(0.95, 0.84 + jitter);
      } else {
        // 约 2/3 水下果放进深汤底层(0.10~0.26)、约 1/3 放进半浸中层(0.38~0.50)，让水底清晰铺满多层水果！
        const isMidLayer = (subOrder % 3) === 0;
        subOrder += 1;
        desired = isMidLayer
          ? Math.max(0.36, Math.min(0.52, 0.43 + jitter * 0.4))
          : Math.max(0.08, Math.min(0.26, 0.16 + jitter * 0.35));
      }
      fruit.targetSoupDepth += (desired - fruit.targetSoupDepth) * targetBlend;
    }
  }

  private applyFruitSoupVisual(
    fruit: FruitItem,
    shuffleProgress = 0,
    shufflePlan: ShuffleStirPlan | null = null,
  ): void {
    const display = fruit.display as PIXI.DisplayObject & { tint?: number };
    if (fruit.hiddenReserve) {
      fruit.alpha = HIDDEN_RESERVE_ALPHA;
      fruit.setSoupDepthVisual('hidden');
      if (typeof display.tint === 'number') {
        display.tint = this.getSubmergedFruitTint();
      }
      return;
    }
    if (this.isFruitSoupDepthSimulated(fruit)) {
      const d = fruit.soupDepth;
      const bobWave = Math.sin(Date.now() * FRUIT_BOB_SPEED + fruit.bobSeed);
      const bob = bobWave * 3.2;
      const isSurface = fruit.parent === this.surfaceFruitLayer;
      const isMid = fruit.parent === this.midFruitLayer;
      const overlayStyle = this.getSoupOverlayStyle();
      const flowPalette = this.getLiquidFlowPalette();
      fruit.setSoftShadowTint(flowPalette.fruitSoftShadowHex);

      // 清晰三层水中层次：表层 100% 鲜亮干爽；中层半浸 0.88 柔和吃水；深层水下 0.70 染汤温润（对齐目标图水下西兰花浸汤质感）
      fruit.alpha = isSurface ? 1 : isMid ? 0.88 : 0.7;
      if (typeof display.tint === 'number') {
        if (isSurface) {
          display.tint = 0xffffff;
        } else if (isMid) {
          display.tint = this.lerpHexColor(flowPalette.glowHex, 0xffffff, 0.78);
        } else {
          display.tint = this.lerpHexColor(flowPalette.midHex, 0xffffff, 0.44);
        }
      }

      const depthScaleMul = isSurface
        ? 1 + bobWave * 0.022
        : isMid
          ? 0.97 + bobWave * 0.015
          : 0.92 + bobWave * 0.01;
      if (fruit.baseBowlScale > 0) {
        fruit.scale.set(fruit.baseBowlScale * depthScaleMul);
      }

      const inShuffleAnim = shuffleProgress > 0 || this.shuffleDepthSwapSec > 0;
      const plan = shufflePlan ?? (inShuffleAnim ? this.shuffleStirPlans.get(fruit) ?? null : null);
      const progress =
        shuffleProgress > 0 ? shuffleProgress : 1 - this.shuffleDepthSwapSec / SHUFFLE_DEPTH_SWAP_SEC;

      if (inShuffleAnim && plan) {
        fruit.applySoupDepthTransition(d);
        const rising = plan.toDepth > plan.fromDepth;
        const arc = Math.sin(progress * Math.PI);
        const lift = rising ? arc * -34 : arc * 26;
        fruit.display.y = bob + (1 - d) * 8 + lift;
      } else if (inShuffleAnim) {
        fruit.applySoupDepthTransition(d);
        fruit.display.y = bob + (1 - d) * 8;
      } else if (isSurface) {
        fruit.setSoupDepthVisual('surface');
        fruit.display.y = bob + (1 - d) * 2;
      } else if (isMid) {
        fruit.applySoupDepthTransition(0.5);
        fruit.display.y = bob + 3.5;
      } else {
        fruit.setSoupDepthVisual('submerged');
        fruit.display.y = bob + 5.5;
      }

      // 同步半浸汤汁渐变罩垂直位置与强度（必须在 display.y 更新后调用，保证丝毫不差贴合轮廓）
      if (isMid) {
        const dipStrength = Math.max(0.35, Math.min(0.85, 0.95 - (d - 0.34) * 1.15));
        fruit.setHalfDipVisual(dipStrength, overlayStyle.washColor);
      } else {
        fruit.setHalfDipVisual(0, overlayStyle.washColor);
      }
      return;
    }
    if (fruit.parent === this.submergedFruitLayer) {
      fruit.alpha = 1;
      fruit.setSoupDepthVisual('submerged');
      if (typeof display.tint === 'number') {
        display.tint = 0xffffff;
      }
      return;
    }
    if (fruit.parent === this.surfaceFruitLayer) {
      fruit.alpha = 1;
      fruit.setSoupDepthVisual('surface');
      if (typeof display.tint === 'number') {
        display.tint = 0xffffff;
      }
      return;
    }
    fruit.alpha = 1;
    fruit.setSoupDepthVisual('standalone');
    if (typeof display.tint === 'number') {
      display.tint = 0xffffff;
    }
  }

  private resetFruitStandaloneVisual(fruit: FruitItem): void {
    const display = fruit.display as PIXI.DisplayObject & { tint?: number };
    fruit.alpha = 1;
    fruit.setSoupDepthVisual('standalone');
    if (typeof display.tint === 'number') {
      display.tint = 0xffffff;
    }
  }

  private countVisibleOrderPieces(fruitId: FruitId): number {
    let count = 0;
    for (const fruit of this.fruits) {
      if (fruit.fruitId === fruitId && fruit.phase === 'bowl' && !fruit.picked && !fruit.hiddenReserve) {
        count += 1;
      }
    }
    for (let i = 0; i < this.bufferSize; i += 1) {
      if (this.bufferSlots[i]?.fruitId === fruitId) {
        count += 1;
      }
    }
    return count;
  }

  private revealHiddenReserveForActiveOrders(): void {
    const needs: Partial<Record<FruitId, number>> = {};
    for (let p = 0; p < this.parallelPlateCount; p += 1) {
      const order = this.parallelOrders[p as PlateIdx];
      if (!order) {
        continue;
      }
      const need = Math.max(0, this.orderSize - order.progress - this.countVisibleOrderPieces(order.fruitId));
      if (need > 0) {
        needs[order.fruitId] = (needs[order.fruitId] ?? 0) + need;
      }
    }

    for (const [fruitId, need] of Object.entries(needs) as Array<[FruitId, number]>) {
      const candidates = this.hiddenReserveFruits.filter((fruit) => fruit.fruitId === fruitId);
      for (const fruit of candidates.slice(0, need)) {
        this.revealHiddenReserveFruit(fruit);
      }
    }
  }

  private revealHiddenReserveBatch(count: number): void {
    if (count <= 0 || this.hiddenReserveFruits.length === 0) {
      return;
    }
    const batch = shuffle(this.hiddenReserveFruits.slice()).slice(0, count);
    batch.forEach((fruit, index) => {
      this.revealHiddenReserveFruit(fruit, index);
    });
  }

  private countVisibleOrderPiecesInBowl(): number {
    let count = 0;
    for (const fruit of this.fruits) {
      if (
        fruit.phase === 'bowl' &&
        !fruit.picked &&
        !fruit.hiddenReserve &&
        !NON_ORDER_FRUIT_IDS.has(fruit.fruitId)
      ) {
        count += 1;
      }
    }
    return count;
  }

  private rebalanceHiddenReserveVisibility(): void {
    if (this.hiddenReserveFruits.length === 0) {
      return;
    }
    const remainingOrderPieces = this.totalRemainingInLevel();
    if (remainingOrderPieces <= 0) {
      return;
    }
    const visibleOrderPieces = this.countVisibleOrderPiecesInBowl();
    const targetVisible = Math.min(
      remainingOrderPieces,
      Math.max(
        HIDDEN_RESERVE_REBALANCE_MIN_VISIBLE,
        Math.ceil(remainingOrderPieces * HIDDEN_RESERVE_REBALANCE_RATIO),
      ),
    );
    const need = Math.min(
      HIDDEN_RESERVE_REBALANCE_MAX_BATCH,
      targetVisible - visibleOrderPieces,
    );
    if (need <= 0) {
      return;
    }
    this.revealHiddenReserveBatch(need);
  }

  private revealHiddenReserveFruit(fruit: FruitItem, scatterIndex = 0): void {
    if (!fruit.hiddenReserve || fruit.phase !== 'bowl') {
      return;
    }
    this.hiddenReserveFruits = this.hiddenReserveFruits.filter((item) => item !== fruit);
    fruit.hiddenReserve = false;
    fruit.visible = true;
    fruit.eventMode = 'static';
    fruit.cursor = 'pointer';

    const parent = fruit.parent;
    if (parent && parent !== this.surfaceFruitLayer) {
      const world = parent.toGlobal(new PIXI.Point(fruit.x, fruit.y));
      parent.removeChild(fruit);
      fruit.position.copyFrom(this.surfaceFruitLayer.toLocal(world));
      this.surfaceFruitLayer.addChild(fruit);
    } else if (!parent) {
      this.surfaceFruitLayer.addChild(fruit);
    }

    const target = this.randomBowlPoint();
    const fromX = fruit.x;
    const fromY = fruit.y;
    const fromScale = fruit.scale.x;
    const toScale = this.randomBowlFruitScale(fruit.fruitId);
    const duration = 0.42 + (scatterIndex % 3) * 0.05;
    let elapsed = 0;
    this.resetFruitStandaloneVisual(fruit);
    fruit.alpha = 0.08;

    const ticker = () => {
      elapsed += Game.ticker.deltaMS / 1000;
      const t = Math.min(elapsed / duration, 1);
      const eased = 1 - (1 - t) * (1 - t);
      fruit.x = fromX + (target.x - fromX) * eased;
      fruit.y = fromY + (target.y - fromY) * eased - Math.sin(t * Math.PI) * 16;
      fruit.alpha = 0.08 + 0.92 * eased;
      fruit.scale.set(fromScale + (toScale - fromScale) * eased);
      if (t >= 1) {
        Game.ticker.remove(ticker);
        fruit.setBowlBaseScale(toScale);
        fruit.rotation = Math.random() * Math.PI * 2;
        fruit.angularVel = this.randomInRange(-0.24, 0.24);
        fruit.velocityX = this.randomInRange(-8, 8);
        fruit.velocityY = this.randomInRange(-5, 5);
        this.mountFruitInBowlLayer(fruit, true);
      }
    };
    Game.ticker.add(ticker);
  }

  private lerpHexColor(fromHex: number, toHex: number, t: number): number {
    const k = Math.max(0, Math.min(1, t));
    const r0 = (fromHex >> 16) & 0xff;
    const g0 = (fromHex >> 8) & 0xff;
    const b0 = fromHex & 0xff;
    const r1 = (toHex >> 16) & 0xff;
    const g1 = (toHex >> 8) & 0xff;
    const b1 = toHex & 0xff;
    const r = Math.round(r0 + (r1 - r0) * k);
    const g = Math.round(g0 + (g1 - g0) * k);
    const b = Math.round(b0 + (b1 - b0) * k);
    return (r << 16) | (g << 8) | b;
  }

  private getSubmergedFruitTint(): number {
    return this.lerpHexColor(this.getLiquidFlowPalette().midHex, 0xffffff, 0.42);
  }

  private liftFruitToFlyingLayer(fruit: FruitItem): void {
    const parent = fruit.parent;
    if (!parent || parent === this.flyingFruitLayer) {
      this.resetFruitStandaloneVisual(fruit);
      this.flyingFruitLayer.addChild(fruit);
      return;
    }
    const world = parent.toGlobal(new PIXI.Point(fruit.x, fruit.y));
    parent.removeChild(fruit);
    const local = this.flyingFruitLayer.toLocal(world);
    fruit.position.copyFrom(local);
    this.resetFruitStandaloneVisual(fruit);
    this.flyingFruitLayer.addChild(fruit);
  }

  /** 吃遍世界开启新一局（下一关 / 重挑 / 暂停重开）时统一扣 1 张机票；无票时直弹补票框，失败看视频复活绝不走此方法 */
  private launchAnotherWorldPotWithTicket(
    countryId: WorldCountryId,
    stageNumber: 1 | 2 | 3,
    source: 'next' | 'retry' | 'pause_replay',
    onCancelFallback: () => void,
  ): void {
    if (!isCountryUnlocked(countryId)) {
      this.toast('临时签证试吃已结束，返回世界地图继续旅程');
      this.navigateToHome();
      return;
    }
    const pass = consumeWorldBoardingPass({ countryId, stageNumber, source });
    if (pass.ok) {
      this.fruitLayer.eventMode = 'static';
      setPendingWorldPotSession(countryId, stageNumber);
      void this.ensureWorldTexturesForPending()
        .then(() => {
          this.startRound();
        })
        .catch((err) => {
          console.error('Failed to load world pot textures', err);
          this.navigateToHome();
        });
      return;
    }
    this.worldTicketRefillOverlay.open({
      promptReason: '机票用完啦！补 1 张即可继续开锅',
      onToast: (msg) => this.toast(msg),
      onTicketGained: () => {
        this.coinBar.refresh();
        this.worldTicketRefillOverlay.close();
        this.launchAnotherWorldPotWithTicket(countryId, stageNumber, source, onCancelFallback);
      },
      onGoMainBowl: () => {
        void SceneManager.prepare('bowl').finally(() => {
          SceneManager.switchTo('bowl');
        });
      },
      onClose: () => {
        onCancelFallback();
      },
    });
  }

  /** 吃遍世界（东京关东煮双拼串）与主线 L65+（糖葫芦双拼串）：捞起竹签一端时，顺带把另一端搭档也丝滑捞起 */
  private tryScoopLinkedWorldPartner(pickedFruit: FruitItem): void {
    if (!this.worldFlavorCtrl.hasActiveMechanics()) return;
    const partner = this.worldFlavorCtrl.takeLinkedPartner(pickedFruit);
    if (!partner) return;
    setTimeout(() => {
      if (partner.picked || partner.phase !== 'bowl' || partner.hiddenReserve || this.isBowlInteractionBlocked()) {
        return;
      }
      const matchesOrder = !partner.frozen && this.resolvePlateForFruitId(partner.fruitId) !== null;
      const hasBuffer = this.findFirstEmptyBufferSlot() >= 0;
      if (matchesOrder || hasBuffer) {
        this.pickFruit(partner);
      } else {
        partner.playInvalidShake();
      }
    }, 85);
  }

  /** 开局 / 打乱：按当前器皿形态均匀撒点（圆碗 / 方形木盒 / 鸳鸯双拼 / 八角 / 四宫格） */
  private spreadBowlPoints(count: number): ContainerPoint[] {
    const { hx, hy } = this.getFruitSoupHalfExtents();
    return sampleContainerPoints({
      shape: this.activeContainerShape,
      cx: this.bowlCenter.x,
      cy: this.bowlCenter.y,
      hx,
      hy,
      count,
      rows: BOWL_SPAWN_GRID_ROWS,
      cols: BOWL_SPAWN_GRID_COLS,
      edgeRatio: BOWL_SPAWN_EDGE_RADIUS,
    });
  }

  private randomBowlPoint(): ContainerPoint {
    const { hx, hy } = this.getFruitSoupHalfExtents();
    return randomContainerPoint({
      shape: this.activeContainerShape,
      cx: this.bowlCenter.x,
      cy: this.bowlCenter.y,
      hx,
      hy,
      edgeRatio: BOWL_SPAWN_EDGE_RADIUS,
    });
  }

  /** 漂移脉冲时轻推过近的水果，防止长时间堆成一坨 */
  private applyBowlFruitSeparation(): void {
    const active = this.fruits.filter(
      (fruit) => fruit.phase === 'bowl' && !fruit.picked && !fruit.hiddenReserve,
    );
    if (active.length < 2) {
      return;
    }
    const { hx, hy } = this.getFruitSoupHalfExtents();
    const minDist = Math.max(34, Math.min(hx, hy) * 0.14);
    const minDistSq = minDist * minDist;
    for (let i = 0; i < active.length; i += 1) {
      const a = active[i]!;
      for (let j = i + 1; j < active.length; j += 1) {
        const b = active[j]!;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d2 = dx * dx + dy * dy;
        if (d2 >= minDistSq || d2 < 0.25) {
          continue;
        }
        const d = Math.sqrt(d2);
        const push = (minDist - d) * 0.28;
        const nx = dx / d;
        const ny = dy / d;
        a.x -= nx * push * 0.5;
        a.y -= ny * push * 0.5;
        b.x += nx * push * 0.5;
        b.y += ny * push * 0.5;
      }
    }
    for (const fruit of active) {
      this.keepFruitInsideBowlEllipse(fruit, hx, hy);
    }
  }

  /** 约束用：水果贴图半宽/半高（包含 display.scale 归一化，仅取一部分参与贴边内缩，避免把水果全挤在碗心） */
  private getFruitHalfSizeForBounds(fruit: FruitItem): { halfW: number; halfH: number } {
    const bounds = fruit.display.getLocalBounds();
    const dsx = Math.abs(fruit.display.scale.x) || 1;
    const dsy = Math.abs(fruit.display.scale.y) || 1;
    const sx = Math.abs(fruit.scale.x) || 1;
    const sy = Math.abs(fruit.scale.y) || 1;
    const halfW = bounds.width * 0.5 * dsx * sx * FRUIT_BOWL_SPRITE_EDGE_FACTOR;
    const halfH = bounds.height * 0.5 * dsy * sy * FRUIT_BOWL_SPRITE_EDGE_FACTOR;
    return {
      halfW: Math.max(14, halfW),
      halfH: Math.max(12, halfH),
    };
  }

  private keepFruitInsideBowlEllipse(fruit: FruitItem, hx: number, hy: number): void {
    const { halfW, halfH } = this.getFruitHalfSizeForBounds(fruit);
    const res = keepPointInsideContainer({
      x: fruit.x,
      y: fruit.y,
      halfW,
      halfH,
      shape: this.activeContainerShape,
      cx: this.bowlCenter.x,
      cy: this.bowlCenter.y,
      hx,
      hy,
      rimClearance: FRUIT_BOWL_RIM_CLEARANCE,
    });
    if (!res.clamped) {
      return;
    }
    fruit.x = res.x;
    fruit.y = res.y;
    const dotIn = fruit.velocityX * res.hitNormalX + fruit.velocityY * res.hitNormalY;
    if (dotIn < 0) {
      fruit.velocityX -= 2 * dotIn * res.hitNormalX;
      fruit.velocityY -= 2 * dotIn * res.hitNormalY;
    }
  }

  /**
   * 水果中心活动椭圆：贴合薄壁陶瓷碗内壁，仅留细小液面张力内缩，
   * 贴边时再按单颗贴图尺寸做少量内缩，避免穿碗沿。
   */
  private getFruitSoupHalfExtents(): { hx: number; hy: number } {
    const visual = this.getSoupVisualHalfExtents();
    const isTightWall = this.isMainCustomContainer() || Boolean(this.activeWorldCtx);
    const rimBandX = isTightWall
      ? Math.max(8, visual.hx * 0.032 + 3)
      : Math.max(10, visual.hx * 0.055 + 4);
    const rimBandY = isTightWall
      ? Math.max(8, visual.hy * 0.032 + 3)
      : Math.max(9, visual.hy * 0.055 + 4);
    // 大碗左右锅沿贴屏微溢以对齐目标压场比例，但水果活动半宽严格收在屏内，确保每颗水果完整可点
    const screenSafeHx = Game.logicWidth * 0.5 - (isTightWall ? 38 : 46);
    return {
      hx: Math.max(48, Math.min(visual.hx - rimBandX, screenSafeHx)),
      hy: Math.max(44, visual.hy - rimBandY),
    };
  }

  /** 吃遍世界 5 国实绘锅具内汤腔半宽/半高占比（逐张实测至锅壁内沿，确保起伏水岸紧贴真实铜/木/瓷壁不溢出） */
  private getWorldPotBrothRatios(): { rx: number; ry: number } {
    switch (this.activeWorldCtx?.country.id) {
      case 'sichuan':
        return { rx: 0.312, ry: 0.312 };
      case 'tokyo':
        return { rx: 0.354, ry: 0.354 };
      case 'bangkok':
        return { rx: 0.304, ry: 0.304 };
      case 'seoul':
        return { rx: 0.315, ry: 0.315 };
      case 'italy':
        return { rx: 0.304, ry: 0.304 };
      default:
        return { rx: 0.315, ry: 0.315 };
    }
  }

  /** 汤面遮罩范围：经典圆碗贴合汤贴图，主线异形器皿与吃遍世界锅具按实测净汤腔精准对齐内壁。 */
  private getSoupVisualHalfExtents(): { hx: number; hy: number } {
    if (this.soupSprite.visible && this.soupSprite.width > 16 && this.soupSprite.height > 16) {
      if (this.activeWorldCtx) {
        const { rx, ry } = this.getWorldPotBrothRatios();
        return {
          hx: this.soupSprite.width * rx,
          hy: this.soupSprite.height * ry,
        };
      }
      if (this.isMainCustomContainer()) {
        const ratio = this.activeContainerShape === 'rounded_square' ? 0.422 : 0.415;
        return {
          hx: this.soupSprite.width * ratio,
          hy: this.soupSprite.height * ratio,
        };
      }
      return {
        hx: this.soupSprite.width / 2,
        hy: this.soupSprite.height / 2,
      };
    }
    return { hx: this.bowlRadiusX - 4, hy: this.bowlRadiusY - 7 };
  }

  /** 贴图未加载时的矢量圆钮（子节点置于槽位 0,0） */
  private createToolButtonFallback(label: string, color: number): PIXI.Container {
    const container = new PIXI.Container();
    container.eventMode = 'none';

    const outer = new PIXI.Graphics();
    outer.beginFill(0x3f3026);
    outer.drawCircle(0, 0, 48);
    outer.endFill();
    container.addChild(outer);

    const icon = new PIXI.Graphics();
    icon.beginFill(color);
    icon.drawCircle(0, -8, 20);
    icon.endFill();
    container.addChild(icon);

    const text = new PIXI.Text(label, {
      fontSize: 22,
      fill: 0xf6ead0,
      fontWeight: '700',
    });
    text.anchor.set(0.5);
    text.position.set(0, 30);
    container.addChild(text);

    const legacyTarget = 100;
    container.scale.set(toolButtonDisplayTarget() / legacyTarget);
    return container;
  }

  private createToolInventoryBadge(): PIXI.Container {
    const root = new PIXI.Container();
    root.eventMode = 'none';
    root.position.set(58, -58);
    const bg = new PIXI.Graphics();
    const text = new PIXI.Text('', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 19,
      fill: 0xfffef8,
      fontWeight: '900',
      stroke: 0x3b1f0d,
      strokeThickness: 3.5,
      lineJoin: 'round',
    });
    text.anchor.set(0.5);
    text.resolution = 2;
    root.addChild(bg, text);
    return root;
  }

  private refreshToolInventoryBadges(): void {
    for (let i = 0; i < this.toolInventoryBadges.length; i += 1) {
      const kind = toolKindForIndex(i);
      const count = getToolCount(kind);
      const badge = this.toolInventoryBadges[i]!;
      const bg = this.toolInventoryBadgeBgs[i]!;
      const text = this.toolInventoryBadgeTexts[i]!;
      badge.visible = true;

      bg.clear();
      const r = 19;
      // 轻盈接触底影
      bg.beginFill(0x3b1e0c, 0.24);
      bg.drawCircle(0, 2.5, r + 1);
      bg.endFill();
      if (count > 0) {
        // 持有库存：清新翡翠绿手绘角标（取代旧版刺眼双红点）
        bg.beginFill(0x3ab859, 1);
        bg.lineStyle(3, 0xfff8e6, 1);
        bg.drawCircle(0, 0, r);
        bg.endFill();
        bg.lineStyle(2, 0x255e30, 0.95);
        bg.drawCircle(0, 0, r + 1.5);
        text.text = count > 9 ? '9+' : String(count);
        text.position.set(0, -0.5);
      } else {
        // 库存为 0：暖蜂蜜橙「+」补给提示（清晰区分可用广告/券补领）
        bg.beginFill(0xf0902b, 1);
        bg.lineStyle(3, 0xfff8e6, 1);
        bg.drawCircle(0, 0, r);
        bg.endFill();
        bg.lineStyle(2, 0x6b320b, 0.95);
        bg.drawCircle(0, 0, r + 1.5);
        text.text = '+';
        text.position.set(0, -1.5);
      }
    }
  }

  private createCenterText(text: string, fontSize: number, fill: number): PIXI.Text {
    const node = new PIXI.Text(text, {
      fontSize,
      fill,
      fontWeight: '700',
    });
    node.anchor.set(0.5);
    return node;
  }

  /**
   * 解锁按钮左侧小三角。勿用 Unicode「▶」(U+25B6)：真机系统字体会把它画成彩色 emoji，
   * 与模拟器上的几何字形不一致。
   */
  private createLockPlayTriangle(fill: number): PIXI.Graphics {
    const g = new PIXI.Graphics();
    const halfH = 8;
    const halfW = 6;
    const tipX = 10;
    g.beginFill(fill);
    g.drawPolygon(-halfW, -halfH, tipX, 0, -halfW, halfH);
    g.endFill();
    const cx = (tipX - 2 * halfW) / 3;
    g.pivot.set(cx, 0);
    return g;
  }

  // ===========================================================================
  // 暂存盘紧迫态（Buffer Panic）
  // ===========================================================================

  /**
   * 检查并切换 panic 态。占位 === bufferSize 即触发；任意一格变空即退出。
   * 教学引导期间一律不触发，避免抢戏；本关 bufferSize <= 0 也跳过。
   */
  private evaluateBufferPanicState(): void {
    if (this.tutorialActive || this.bufferSize <= 0) {
      if (this.bufferPanicActive) {
        this.exitBufferPanic();
      }
      return;
    }
    let occupied = 0;
    for (let i = 0; i < this.bufferSize; i += 1) {
      if (this.bufferSlots[i] || this.pendingBufferSlotIndexes.has(i)) {
        occupied += 1;
      }
    }
    const isFull = occupied >= this.bufferSize;
    if (isFull && !this.bufferPanicActive) {
      this.enterBufferPanic();
    } else if (!isFull && this.bufferPanicActive) {
      this.exitBufferPanic();
    }

    // L4+ 首次暂存槽达到 4/5 危急态且仍有未解锁订单盘时，弹出零暗幕精简直达浮条（≤12字，8s淡出，1次/日）
    const isNearFull = occupied >= Math.max(1, this.bufferSize - 1);
    if (isNearFull) {
      this.tryShowQuickUnlockFloatingBar();
    } else if (this.quickUnlockBarRoot) {
      this.hideQuickUnlockBar();
    }
  }

  private getQuickUnlockTodayKey(): string {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  private tryShowQuickUnlockFloatingBar(forceForPreview = false): void {
    if (this.quickUnlockBarRoot) return;
    if (!forceForPreview) {
      if (this.quickUnlockBarShownThisRound || this.tutorialActive || this.isBowlInteractionBlocked()) {
        return;
      }
      if (this.parallelPlateCount >= 4) return;
      const effectiveLevel = this.activeMasterChallenge ? 99 : (this.levelDef?.levelNumber ?? 1);
      if (effectiveLevel < 4) return;
      const today = this.getQuickUnlockTodayKey();
      if (PersistService.readRaw('hot_pot_bowl_quick_unlock_nudge_date_v1') === today) {
        return;
      }
      PersistService.writeRaw('hot_pot_bowl_quick_unlock_nudge_date_v1', today, { markDirty: false });
      this.quickUnlockBarShownThisRound = true;
    }

    const levelId = this.activeMasterChallenge
      ? BOWL_LEVEL_COUNT + this.activeMasterChallenge.masterStage
      : this.levelDef?.levelNumber;
    trackAdEntryShow({
      scene: 'unlock_plate_quick_bar',
      levelId,
    });

    const barW = 476;
    const barH = 74;
    const root = new PIXI.Container();
    root.eventMode = 'static';
    root.zIndex = 18500;
    root.on('pointertap', (e: PIXI.FederatedPointerEvent) => e.stopPropagation());

    // 偏右对齐首个锁定订单盘，位于进度条附近，零暗幕、不遮挡暂存槽与大碗主操作区
    const lockedHolder = this.plateVisualHolders[Math.min(3, this.parallelPlateCount)];
    const anchorX = lockedHolder ? lockedHolder.holder.x - 36 : Game.logicWidth * 0.56;
    const cx = Math.max(barW / 2 + 12, Math.min(Game.logicWidth - barW / 2 - 12, Math.round(anchorX)));
    const cy = Math.round(this.orderProgressRoot.y + 18);
    root.position.set(cx, cy);

    // 100% 手绘暖奶横带底图（questStrip，零程序椭圆框！）
    const stripTex = getStorybookModalV2Tex('questStrip');
    if (stripTex && stripTex.width > 4) {
      const sp = new PIXI.Sprite(stripTex);
      sp.anchor.set(0.5);
      sp.width = barW;
      sp.height = barH;
      sp.tint = 0xfff3cc;
      root.addChild(sp);
    } else {
      const g = new PIXI.Graphics();
      g.beginFill(0xfff6dd, 0.98);
      g.lineStyle(3.5, 0xc97b2b, 1);
      g.drawRoundedRect(-barW / 2, -barH / 2, barW, barH, 22);
      g.endFill();
      root.addChild(g);
    }

    // 左侧：迷你真实手绘白瓷盘 + +1 标
    const iconX = -barW / 2 + 38;
    const plateSheet = TextureCache.get('bowl_plates');
    if (plateSheet && plateSheet.width > 2) {
      const halfW = Math.floor(plateSheet.width / 2);
      const plateTex = new PIXI.Texture(plateSheet.baseTexture, new PIXI.Rectangle(0, 0, halfW, plateSheet.height));
      const plateSp = new PIXI.Sprite(plateTex);
      plateSp.anchor.set(0.5);
      plateSp.scale.set(44 / Math.max(plateTex.width, plateTex.height));
      plateSp.position.set(iconX, 0);
      root.addChild(plateSp);
    }
    const plusTag = new PIXI.Text('+1', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 16,
      fill: 0xffe454,
      fontWeight: '900',
      stroke: 0x6b2806,
      strokeThickness: 4,
      lineJoin: 'round',
    });
    plusTag.anchor.set(0.5);
    plusTag.resolution = 2;
    plusTag.position.set(iconX + 16, 12);
    root.addChild(plusTag);

    // 中部：≤12 字精简直觉收益（8 字！）
    const label = new PIXI.Text('多开1盘 · 瞬间解围', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 20,
      fill: 0x5c2b10,
      fontWeight: '900',
    });
    label.anchor.set(0, 0.5);
    label.resolution = 2;
    label.position.set(-barW / 2 + 68, -1);
    root.addChild(label);

    // 右侧：一指直达手绘芒果橙行动钮 [▶ 解锁]
    const ctaBtn = createStorybookCtaPill(
      '解锁',
      116,
      46,
      'orange',
      () => {
        AudioManager.playButtonSound();
        this.hideQuickUnlockBar();
        void this.runRewardedGameplayAction('unlock_next_order_plate', () => {
          this.unlockNextOrderPlateReward();
        });
      },
      { fontSize: 19, leftIcon: createStorybookVideoIcon(0.68) },
    );
    ctaBtn.position.set(barW / 2 - 110, 0);
    root.addChild(ctaBtn);

    // 清晰体面关闭钮 ×
    const closeBtn = createStorybookCloseButton(34, () => {
      AudioManager.playButtonSound();
      this.hideQuickUnlockBar();
    });
    closeBtn.position.set(barW / 2 - 26, 0);
    root.addChild(closeBtn);

    this.quickUnlockBarRoot = root;
    this.quickUnlockBarRemainSec = 8.0;
    this.container.addChild(root);
  }

  private updateQuickUnlockBar(dt: number): void {
    if (!this.quickUnlockBarRoot) return;
    this.quickUnlockBarRemainSec -= dt;
    if (this.quickUnlockBarRemainSec <= 0) {
      this.hideQuickUnlockBar();
      return;
    }
    if (this.quickUnlockBarRemainSec < 0.6) {
      this.quickUnlockBarRoot.alpha = Math.max(0, this.quickUnlockBarRemainSec / 0.6);
    } else {
      this.quickUnlockBarRoot.alpha = 1;
    }
  }

  private hideQuickUnlockBar(): void {
    if (!this.quickUnlockBarRoot) return;
    const bar = this.quickUnlockBarRoot;
    this.quickUnlockBarRoot = null;
    this.quickUnlockBarRemainSec = 0;
    bar.parent?.removeChild(bar);
    if (!bar.destroyed) {
      bar.destroy({ children: true });
    }
  }

  private enterBufferPanic(): void {
    if (this.bufferPanicActive) {
      return;
    }
    this.bufferPanicActive = true;
    this.bufferPanicElapsedSec = 0;
    this.bufferPanicNextSfxAt = 0;
    this.bufferPanicSfxCount = 0;

    this.rebuildBufferPanicSlotRings();
    this.mountToolPanicHints();

    this.bufferPanicFxLayer.visible = true;
  }

  private exitBufferPanic(): void {
    if (!this.bufferPanicActive && this.bufferPanicSlotRings.length === 0 && !this.toolPanicHints.some((h) => h !== null)) {
      this.bufferPanicFxLayer.visible = false;
      return;
    }
    this.bufferPanicActive = false;
    this.bufferPanicElapsedSec = 0;
    this.bufferPanicNextSfxAt = 0;
    this.bufferPanicSfxCount = 0;

    for (const ring of this.bufferPanicSlotRings) {
      if (ring.plateSprite) {
        ring.plateSprite.scale.set(ring.baseScaleX, ring.baseScaleY);
      }
      if (ring.fruitAnchor) {
        ring.fruitAnchor.scale.set(ring.anchorBaseScaleX, ring.anchorBaseScaleY);
      }
      ring.root.removeFromParent();
      ring.root.destroy({ children: true });
    }
    this.bufferPanicSlotRings.length = 0;

    this.unmountToolPanicHints();

    this.bufferPanicFxLayer.visible = false;
  }

  /** 按当前 buffer 布局为每个菜碟复制一层红色贴图轮廓，红边严格跟随盘子 alpha 形状。 */
  private rebuildBufferPanicSlotRings(): void {
    for (const ring of this.bufferPanicSlotRings) {
      if (ring.plateSprite) {
        ring.plateSprite.scale.set(ring.baseScaleX, ring.baseScaleY);
      }
      if (ring.fruitAnchor) {
        ring.fruitAnchor.scale.set(ring.anchorBaseScaleX, ring.anchorBaseScaleY);
      }
      ring.root.removeFromParent();
      ring.root.destroy({ children: true });
    }
    this.bufferPanicSlotRings.length = 0;
    if (this.bufferSize <= 0) {
      return;
    }
    const lay = computeBufferStripLayout(this.bufferSize, Game.logicWidth);
    for (let i = 0; i < this.bufferSize; i += 1) {
      const holder = this.slotStripHolders[i];
      if (!holder || !holder.visible) {
        continue;
      }
      const plateSprite = holder.children.find((child): child is PIXI.Sprite => child instanceof PIXI.Sprite) ?? null;
      if (!plateSprite) {
        continue;
      }
      const root = new PIXI.Container();
      root.position.set(lay.slotW / 2, lay.slotH / 2);
      root.eventMode = 'none';

      const glow = new PIXI.Sprite(plateSprite.texture);
      glow.anchor.set(0.5);
      glow.width = lay.slotW * 1.12;
      glow.height = lay.slotH * 1.12;
      glow.tint = 0xff3a26;
      glow.alpha = 0.42;
      glow.eventMode = 'none';

      const edge = new PIXI.Sprite(plateSprite.texture);
      edge.anchor.set(0.5);
      edge.width = lay.slotW * 1.055;
      edge.height = lay.slotH * 1.055;
      edge.tint = 0xff210c;
      edge.alpha = 0.9;
      edge.eventMode = 'none';

      root.addChild(glow, edge);
      this.bufferPanicSlotRings.push({
        root,
        glow,
        edge,
        plateSprite,
        fruitAnchor: this.bufferSlotAnchors[i] ?? null,
        baseScaleX: plateSprite?.scale.x ?? 1,
        baseScaleY: plateSprite?.scale.y ?? 1,
        anchorBaseScaleX: this.bufferSlotAnchors[i]?.scale.x ?? 1,
        anchorBaseScaleY: this.bufferSlotAnchors[i]?.scale.y ?? 1,
      });
      const plateIndex = holder.getChildIndex(plateSprite);
      holder.addChildAt(root, Math.max(0, plateIndex));
    }
  }

  /** 在底部加菜碟 / 移除按钮上挂"用我救场"高亮气泡，遵循本关 allowAddDish/allowRemove */
  private mountToolPanicHints(): void {
    const labels: Record<number, string> = { 0: '加菜碟！', 1: '点这里救场！' };
    const allows: Record<number, boolean> = {
      0: !!this.levelDef?.allowAddDish && this.bufferSize < BUFFER_SLOTS_MAX,
      1: !!this.levelDef?.allowRemove,
    };
    for (const idx of [0, 1] as const) {
      if (!allows[idx]) {
        continue;
      }
      const slot = this.toolSlots[idx];
      if (!slot || !slot.visible) {
        continue;
      }
      const haloRadius = toolButtonDisplayTarget() * 0.56;
      const halo = new PIXI.Graphics();
      halo.beginFill(0xfff1a0, 0.55);
      halo.drawCircle(0, 0, haloRadius);
      halo.endFill();
      halo.lineStyle(3, 0xff8c1a, 0.85);
      halo.drawCircle(0, 0, haloRadius);
      halo.eventMode = 'none';
      slot.addChildAt(halo, 0);

      const bubble = new PIXI.Container();
      const text = new PIXI.Text(labels[idx]!, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 21,
        fill: 0xfff5b0,
        fontWeight: '900',
        stroke: 0x5c2208,
        strokeThickness: 5.5,
        lineJoin: 'round',
        dropShadow: true,
        dropShadowColor: 0x240c03,
        dropShadowAlpha: 0.52,
        dropShadowBlur: 4,
        dropShadowDistance: 2,
      });
      text.anchor.set(0.5);
      text.resolution = 2;
      const textHalo = createSoftWarmAuraSprite(Math.ceil(text.width * 1.35) + 28, 0x260e04, 0.5);
      textHalo.scale.y *= 0.34;
      bubble.addChild(textHalo, text);
      const bubbleBaseY = -toolButtonDisplayTarget() * 0.52 - 18;
      bubble.position.set(0, bubbleBaseY);
      bubble.eventMode = 'none';
      slot.addChild(bubble);

      this.toolPanicHints[idx] = {
        halo,
        bubble,
        bubbleBaseY,
        slotBaseScale: slot.scale.x,
      };
    }
  }

  private unmountToolPanicHints(): void {
    for (let i = 0; i < this.toolPanicHints.length; i += 1) {
      const hint = this.toolPanicHints[i];
      if (!hint) {
        continue;
      }
      const slot = this.toolSlots[i];
      if (slot) {
        slot.scale.set(hint.slotBaseScale);
      }
      hint.halo.removeFromParent();
      hint.halo.destroy();
      hint.bubble.removeFromParent();
      hint.bubble.destroy({ children: true });
      this.toolPanicHints[i] = null;
    }
  }

  /** 由 update(dt) 每帧驱动：菜碟贴图和红色盘形描边一起呼吸 + 工具钮提示 + 警告音 */
  private updateBufferPanicFrame(dt: number): void {
    if (!this.bufferPanicActive) {
      return;
    }
    this.bufferPanicElapsedSec += dt;

    const period = 1.15;
    const breath = Math.sin((this.bufferPanicElapsedSec * Math.PI * 2) / period) * 0.5 + 0.5;
    const scale = 0.965 + breath * 0.07;

    for (const {
      root,
      glow,
      edge,
      plateSprite,
      fruitAnchor,
      baseScaleX,
      baseScaleY,
      anchorBaseScaleX,
      anchorBaseScaleY,
    } of this.bufferPanicSlotRings) {
      root.scale.set(scale);
      if (plateSprite) {
        plateSprite.scale.set(baseScaleX * scale, baseScaleY * scale);
      }
      if (fruitAnchor) {
        fruitAnchor.scale.set(anchorBaseScaleX * scale, anchorBaseScaleY * scale);
      }
      edge.alpha = 0.68 + breath * 0.32;
      glow.alpha = 0.42 + breath * 0.38;
    }

    const heartbeat = breath;
    for (let i = 0; i < this.toolPanicHints.length; i += 1) {
      const hint = this.toolPanicHints[i];
      if (!hint) {
        continue;
      }
      const slot = this.toolSlots[i];
      if (slot) {
        slot.scale.set(hint.slotBaseScale * (1 + heartbeat * 0.06));
      }
      hint.halo.scale.set(1 + heartbeat * 0.18);
      hint.halo.alpha = 0.32 + heartbeat * 0.5;
      hint.bubble.position.y = hint.bubbleBaseY + Math.sin((this.bufferPanicElapsedSec * Math.PI * 2) / period) * 3;
      hint.bubble.alpha = 0.85 + heartbeat * 0.15;
    }

    if (this.bufferPanicSfxCount < 3 && this.bufferPanicElapsedSec >= this.bufferPanicNextSfxAt) {
      AudioManager.playBufferPanicSound();
      this.bufferPanicSfxCount += 1;
      this.bufferPanicNextSfxAt = this.bufferPanicElapsedSec + 0.72;
    }
  }
}
