import { COSMETIC_COLLECTION_KEY } from '@/config/CloudConfig';
import {
  COSMETIC_CATALOG,
  DAILY_SHOP_AD_REFRESH_LIMIT,
  DAILY_SHOP_SR_LIMIT,
  DAILY_SHOP_SR_SHARD_COST,
  DAILY_SHOP_SR_SHARD_PACK,
  DAILY_SHOP_SSR_LIMIT,
  DAILY_SHOP_SSR_SHARD_COST,
  DAILY_SHOP_SSR_SHARD_PACK,
  DAILY_SHOP_TICKET_LIMIT,
  DEFAULT_SHOPKEEPER_ID,
  getCosmeticDef,
  getRequiredShardsForNextStage,
  getShopkeeperMascotDef,
  MAX_COSMETIC_STAR,
  SR_COSMETICS,
  SR_DUPLICATE_STAR_TOKENS,
  SR_DUPLICATE_WHOLE_SHARDS,
  SR_OVERFLOW_SHARD_TOKENS,
  SSR_COSMETICS,
  SSR_DUPLICATE_STAR_TOKENS,
  SSR_DUPLICATE_WHOLE_SHARDS,
  SSR_OVERFLOW_SHARD_TOKENS,
  TICKET_EXCHANGE_STAR_TOKENS,
  type BearHatSkinId,
  type CosmeticDef,
  type FruitBladeSkinId,
  type ShopkeeperSkinId,
} from '@/config/cosmetics';
import { PersistService } from '@/core/PersistService';
import { addUniversalToolTickets } from '@/game/UniversalToolTickets';

export interface DailyShardShopPersisted {
  dateKey: string;
  refreshCount: number;
  slotIds: string[];
  boughtByCosmeticId: Record<string, number>;
  ticketBought: number;
}

export interface CosmeticCollectionPersisted {
  /** 每款藏品的星级（1..3，未拥有不入表） */
  starsById: Record<string, number>;
  /** 每款藏品当前已积攒碎片数（攒够门槛可在兑换亭合成解锁或升星） */
  shardsById?: Record<string, number>;
  /** 星光果徽（每日轮换碎片店核心货币，支持买碎片与限购换万能券） */
  starTokens: number;
  /** 每日轮换碎片店存档（按日期自动重置，支持看广告换一批） */
  dailyShop?: DailyShardShopPersisted;
  equippedBladeId: FruitBladeSkinId | null;
  equippedBearHatId: BearHatSkinId | null;
  /** 当前首页前台营业的抽卡动物店长；null 表示默认首发「呆呆卡皮巴拉」 */
  equippedShopkeeperId?: ShopkeeperSkinId | null;
}

export interface CosmeticProgressView {
  readonly cosmetic: CosmeticDef;
  readonly owned: boolean;
  readonly star: number;
  readonly shards: number;
  readonly requiredShards: number;
  readonly canSynthesize: boolean;
  readonly canStarUp: boolean;
  readonly isMaxStar: boolean;
}

export interface CosmeticShardGrantResult {
  readonly cosmetic: CosmeticDef;
  readonly shardsAdded: number;
  readonly shardsAfter: number;
  readonly requiredShards: number;
  readonly readyToSynthesize: boolean;
  readonly readyToStarUp: boolean;
  readonly overflowStarTokens: number;
}

export interface CosmeticGrantResult {
  readonly cosmetic: CosmeticDef;
  readonly isNew: boolean;
  readonly prevStar: number;
  readonly newStar: number;
  readonly upgradedStar: boolean;
  readonly preservedShards: number;
  readonly duplicateShards: number;
  readonly duplicateStarTokens: number;
  readonly bonusTickets: number;
}

export interface DailyShardOfferView {
  readonly cosmetic: CosmeticDef;
  readonly shardCount: number;
  readonly tokenCost: number;
  readonly boughtCount: number;
  readonly maxBuy: number;
  readonly remaining: number;
  readonly soldOut: boolean;
  readonly progress: CosmeticProgressView;
}

export interface DailyShardShopSummary {
  readonly dateKey: string;
  readonly refreshCount: number;
  readonly maxRefreshes: number;
  readonly canRefreshByAd: boolean;
  readonly offers: readonly DailyShardOfferView[];
  readonly ticketBought: number;
  readonly ticketLimit: number;
  readonly canBuyTicketToday: boolean;
}

const VALID_IDS = new Set<string>(COSMETIC_CATALOG.map((c) => c.id));
const VALID_BLADES = new Set<string>(
  COSMETIC_CATALOG.filter((c) => c.category === 'fruitBlade').map((c) => c.targetKey),
);
const VALID_HATS = new Set<string>(
  COSMETIC_CATALOG.filter((c) => c.category === 'bearHat').map((c) => c.targetKey),
);
const VALID_GACHA_SHOPKEEPERS = new Set<string>(
  COSMETIC_CATALOG.filter((c) => c.category === 'shopkeeper').map((c) => c.targetKey),
);

function normalizeCount(v: unknown, max = 999999): number {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(max, Math.floor(n));
}

function todayDateKey(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function pickRotatingCosmeticIds(
  pool: readonly CosmeticDef[],
  count: number,
  seed: number,
  starsById: Record<string, number>,
  excludeIds: ReadonlySet<string>,
): string[] {
  const nonMax = pool.filter((c) => (starsById[c.id] ?? 0) < MAX_COSMETIC_STAR);
  const basePool = nonMax.length >= count ? nonMax : pool;
  const freshPool = basePool.filter((c) => !excludeIds.has(c.id));
  const primary = freshPool.length >= count ? freshPool : basePool;

  const list = [...primary];
  let s = seed || 1337;
  const nextRand = (): number => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(nextRand() * (i + 1));
    const tmp = list[i]!;
    list[i] = list[j]!;
    list[j] = tmp;
  }
  return list.slice(0, count).map((c) => c.id);
}

function buildDailyShopSlotIds(
  dateKey: string,
  refreshCount: number,
  starsById: Record<string, number>,
  excludeIds: ReadonlySet<string> = new Set(),
): string[] {
  const seedSR = hashSeed(`${dateKey}:SR:${refreshCount}`);
  const seedSSR = hashSeed(`${dateKey}:SSR:${refreshCount}`);
  const srPicks = pickRotatingCosmeticIds(SR_COSMETICS, 2, seedSR, starsById, excludeIds);
  const ssrPicks = pickRotatingCosmeticIds(SSR_COSMETICS, 2, seedSSR, starsById, excludeIds);
  return [...srPicks, ...ssrPicks];
}

function normalizeDailyShop(
  raw: Partial<DailyShardShopPersisted> | undefined,
  starsById: Record<string, number>,
  now = new Date(),
): DailyShardShopPersisted {
  const today = todayDateKey(now);
  if (!raw || raw.dateKey !== today) {
    return {
      dateKey: today,
      refreshCount: 0,
      slotIds: buildDailyShopSlotIds(today, 0, starsById),
      boughtByCosmeticId: {},
      ticketBought: 0,
    };
  }
  const refreshCount = normalizeCount(raw.refreshCount, DAILY_SHOP_AD_REFRESH_LIMIT);
  const validSlots = Array.isArray(raw.slotIds)
    ? raw.slotIds.filter((id): id is string => typeof id === 'string' && VALID_IDS.has(id))
    : [];
  const slotIds = validSlots.length === 4 ? validSlots : buildDailyShopSlotIds(today, refreshCount, starsById);
  const boughtByCosmeticId: Record<string, number> = {};
  if (raw.boughtByCosmeticId && typeof raw.boughtByCosmeticId === 'object') {
    for (const [id, cnt] of Object.entries(raw.boughtByCosmeticId)) {
      if (!VALID_IDS.has(id)) continue;
      const n = normalizeCount(cnt, 99);
      if (n > 0) boughtByCosmeticId[id] = n;
    }
  }
  return {
    dateKey: today,
    refreshCount,
    slotIds,
    boughtByCosmeticId,
    ticketBought: normalizeCount(raw.ticketBought, DAILY_SHOP_TICKET_LIMIT),
  };
}

export function readCosmeticCollectionState(): CosmeticCollectionPersisted {
  const raw = PersistService.readJSON<Partial<CosmeticCollectionPersisted>>(COSMETIC_COLLECTION_KEY) || {};
  const starsById: Record<string, number> = {};
  if (raw.starsById && typeof raw.starsById === 'object') {
    for (const [id, star] of Object.entries(raw.starsById)) {
      if (!VALID_IDS.has(id)) continue;
      const n = normalizeCount(star, MAX_COSMETIC_STAR);
      if (n >= 1) starsById[id] = n;
    }
  }
  const shardsById: Record<string, number> = {};
  if (raw.shardsById && typeof raw.shardsById === 'object') {
    for (const [id, count] of Object.entries(raw.shardsById)) {
      if (!VALID_IDS.has(id)) continue;
      const n = normalizeCount(count, 9999);
      if (n > 0) shardsById[id] = n;
    }
  }
  const equippedBladeId =
    typeof raw.equippedBladeId === 'string' && VALID_BLADES.has(raw.equippedBladeId)
      ? (raw.equippedBladeId as FruitBladeSkinId)
      : null;
  const equippedBearHatId =
    typeof raw.equippedBearHatId === 'string' && VALID_HATS.has(raw.equippedBearHatId)
      ? (raw.equippedBearHatId as BearHatSkinId)
      : null;
  const equippedShopkeeperId =
    typeof raw.equippedShopkeeperId === 'string' && VALID_GACHA_SHOPKEEPERS.has(raw.equippedShopkeeperId)
      ? (raw.equippedShopkeeperId as ShopkeeperSkinId)
      : null;

  return {
    starsById,
    shardsById,
    starTokens: normalizeCount(raw.starTokens),
    dailyShop: raw.dailyShop ? normalizeDailyShop(raw.dailyShop, starsById) : undefined,
    equippedBladeId,
    equippedBearHatId,
    equippedShopkeeperId,
  };
}

function writeState(next: CosmeticCollectionPersisted): void {
  PersistService.writeJSON(COSMETIC_COLLECTION_KEY, next);
}

export function getCosmeticStar(cosmeticId: string): number {
  return readCosmeticCollectionState().starsById[cosmeticId] ?? 0;
}

export function isCosmeticOwned(cosmeticId: string): boolean {
  return getCosmeticStar(cosmeticId) >= 1;
}

export function getTotalOwnedCosmetics(): number {
  return Object.keys(readCosmeticCollectionState().starsById).length;
}

export function getTotalCosmeticStars(): number {
  const stars = readCosmeticCollectionState().starsById;
  return Object.values(stars).reduce((sum, s) => sum + s, 0);
}

export function getMaxCosmeticStars(): number {
  return COSMETIC_CATALOG.length * MAX_COSMETIC_STAR;
}

export function getStarTokenBalance(): number {
  return readCosmeticCollectionState().starTokens;
}

export function addStarTokens(amount: number): number {
  const delta = normalizeCount(amount);
  const state = readCosmeticCollectionState();
  if (delta <= 0) return state.starTokens;
  const next: CosmeticCollectionPersisted = {
    ...state,
    starTokens: state.starTokens + delta,
  };
  writeState(next);
  return next.starTokens;
}

export function getCosmeticShards(cosmeticId: string): number {
  return readCosmeticCollectionState().shardsById?.[cosmeticId] ?? 0;
}

export function getCosmeticProgress(cosmeticId: string, stateInput?: CosmeticCollectionPersisted): CosmeticProgressView | null {
  const cosmetic = getCosmeticDef(cosmeticId);
  if (!cosmetic) return null;
  const state = stateInput ?? readCosmeticCollectionState();
  const star = state.starsById[cosmetic.id] ?? 0;
  const owned = star >= 1;
  const isMaxStar = star >= MAX_COSMETIC_STAR;
  const shards = state.shardsById?.[cosmetic.id] ?? 0;
  const requiredShards = getRequiredShardsForNextStage(cosmetic.rarity, star);
  const canSynthesize = !owned && requiredShards > 0 && shards >= requiredShards;
  const canStarUp = owned && !isMaxStar && requiredShards > 0 && shards >= requiredShards;
  return {
    cosmetic,
    owned,
    star,
    shards,
    requiredShards,
    canSynthesize,
    canStarUp,
    isMaxStar,
  };
}

/** 统计当前可立即合成或升星的藏品数量（用于兑换亭小红点提醒） */
export function getSynthesizableCosmeticCount(): number {
  const state = readCosmeticCollectionState();
  let count = 0;
  for (const cos of COSMETIC_CATALOG) {
    const p = getCosmeticProgress(cos.id, state);
    if (p && (p.canSynthesize || p.canStarUp)) {
      count += 1;
    }
  }
  return count;
}

/**
 * 发放藏品碎片（来自扭蛋或每日轮换碎片店）：
 * - 未满 3★：累加进 shardsById，达门槛后玩家可在兑换亭点「立即合成 / 升星」；
 * - 已满 3★：自动折算为星光果徽（SR 每片 +3 / SSR 每片 +5），永不浪费。
 */
export function grantCosmeticShardsFromGacha(
  cosmeticId: string,
  amount: number,
): CosmeticShardGrantResult | null {
  const cosmetic = getCosmeticDef(cosmeticId);
  const qty = normalizeCount(amount, 999);
  if (!cosmetic || qty <= 0) return null;

  const state = readCosmeticCollectionState();
  const star = state.starsById[cosmetic.id] ?? 0;
  const shardsMap = { ...(state.shardsById ?? {}) };

  if (star >= MAX_COSMETIC_STAR) {
    const perShard = cosmetic.rarity === 'SSR' ? SSR_OVERFLOW_SHARD_TOKENS : SR_OVERFLOW_SHARD_TOKENS;
    const overflowStarTokens = qty * perShard;
    writeState({
      ...state,
      shardsById: shardsMap,
      starTokens: state.starTokens + overflowStarTokens,
    });
    return {
      cosmetic,
      shardsAdded: 0,
      shardsAfter: 0,
      requiredShards: 0,
      readyToSynthesize: false,
      readyToStarUp: false,
      overflowStarTokens,
    };
  }

  const prevShards = shardsMap[cosmetic.id] ?? 0;
  const shardsAfter = prevShards + qty;
  shardsMap[cosmetic.id] = shardsAfter;
  writeState({
    ...state,
    shardsById: shardsMap,
  });
  const requiredShards = getRequiredShardsForNextStage(cosmetic.rarity, star);
  return {
    cosmetic,
    shardsAdded: qty,
    shardsAfter,
    requiredShards,
    readyToSynthesize: star <= 0 && shardsAfter >= requiredShards,
    readyToStarUp: star >= 1 && star < MAX_COSMETIC_STAR && shardsAfter >= requiredShards,
    overflowStarTokens: 0,
  };
}

/**
 * 发放扭蛋欧皇直出的整件跨玩法藏品：
 * - 首次获得：直接解锁 1★（保留之前已攒碎片用于后续升 2★，零损失）；
 * - 已有但未满 3★：转化为大量碎片（SR +6 片 / SSR +12 片）；
 * - 已满 3★：转化为星光果徽（SR +18 / SSR +45）。
 */
export function grantCosmeticFromGacha(cosmeticId: string): CosmeticGrantResult | null {
  const cosmetic = getCosmeticDef(cosmeticId);
  if (!cosmetic) return null;
  const state = readCosmeticCollectionState();
  const prevStar = state.starsById[cosmetic.id] ?? 0;
  const isNew = prevStar <= 0;
  const shardsMap = { ...(state.shardsById ?? {}) };

  let newStar = prevStar;
  let duplicateShards = 0;
  let duplicateStarTokens = 0;

  if (isNew) {
    newStar = 1;
  } else if (prevStar < MAX_COSMETIC_STAR) {
    duplicateShards = cosmetic.rarity === 'SSR' ? SSR_DUPLICATE_WHOLE_SHARDS : SR_DUPLICATE_WHOLE_SHARDS;
    shardsMap[cosmetic.id] = (shardsMap[cosmetic.id] ?? 0) + duplicateShards;
  } else {
    duplicateStarTokens = cosmetic.rarity === 'SSR' ? SSR_DUPLICATE_STAR_TOKENS : SR_DUPLICATE_STAR_TOKENS;
  }

  const next: CosmeticCollectionPersisted = {
    ...state,
    starsById: {
      ...state.starsById,
      [cosmetic.id]: newStar,
    },
    shardsById: shardsMap,
    starTokens: state.starTokens + duplicateStarTokens,
  };
  writeState(next);
  const preservedShards = isNew ? (shardsMap[cosmetic.id] ?? 0) : 0;

  return {
    cosmetic,
    isNew,
    prevStar,
    newStar,
    upgradedStar: false,
    preservedShards,
    duplicateShards,
    duplicateStarTokens,
    bonusTickets: 0,
  };
}

/** 玩家消耗已攒满的碎片，手动点击合成解锁（0★→1★）或升星（1★→2★→3★） */
export function synthesizeOrUpgradeCosmetic(cosmeticId: string): {
  ok: boolean;
  reason?: 'notFound' | 'maxStar' | 'notEnoughShards';
  action?: 'unlocked' | 'starUp';
  newStar: number;
  shardsLeft: number;
  overflowTokens: number;
  cosmetic?: CosmeticDef;
} {
  const cosmetic = getCosmeticDef(cosmeticId);
  if (!cosmetic) {
    return { ok: false, reason: 'notFound', newStar: 0, shardsLeft: 0, overflowTokens: 0 };
  }
  const state = readCosmeticCollectionState();
  const prevStar = state.starsById[cosmetic.id] ?? 0;
  if (prevStar >= MAX_COSMETIC_STAR) {
    return { ok: false, reason: 'maxStar', newStar: prevStar, shardsLeft: 0, overflowTokens: 0, cosmetic };
  }
  const required = getRequiredShardsForNextStage(cosmetic.rarity, prevStar);
  const shardsMap = { ...(state.shardsById ?? {}) };
  const currentShards = shardsMap[cosmetic.id] ?? 0;
  if (currentShards < required) {
    return { ok: false, reason: 'notEnoughShards', newStar: prevStar, shardsLeft: currentShards, overflowTokens: 0, cosmetic };
  }

  const newStar = prevStar + 1;
  let shardsLeft = currentShards - required;
  let overflowTokens = 0;
  if (newStar >= MAX_COSMETIC_STAR && shardsLeft > 0) {
    const perShard = cosmetic.rarity === 'SSR' ? SSR_OVERFLOW_SHARD_TOKENS : SR_OVERFLOW_SHARD_TOKENS;
    overflowTokens = shardsLeft * perShard;
    shardsLeft = 0;
  }
  if (shardsLeft > 0) {
    shardsMap[cosmetic.id] = shardsLeft;
  } else {
    delete shardsMap[cosmetic.id];
  }

  writeState({
    ...state,
    starsById: {
      ...state.starsById,
      [cosmetic.id]: newStar,
    },
    shardsById: shardsMap,
    starTokens: state.starTokens + overflowTokens,
  });

  return {
    ok: true,
    action: prevStar === 0 ? 'unlocked' : 'starUp',
    newStar,
    shardsLeft,
    overflowTokens,
    cosmetic,
  };
}

/** 读取当日轮换碎片店货架（自动跨日重置并持久化） */
export function getDailyShardShopState(now = new Date()): DailyShardShopSummary {
  const state = readCosmeticCollectionState();
  const shop = normalizeDailyShop(state.dailyShop, state.starsById, now);
  if (!state.dailyShop || state.dailyShop.dateKey !== shop.dateKey) {
    writeState({ ...state, dailyShop: shop });
  }
  const offers: DailyShardOfferView[] = [];
  for (const id of shop.slotIds) {
    const cos = getCosmeticDef(id);
    if (!cos) continue;
    const isSSR = cos.rarity === 'SSR';
    const shardCount = isSSR ? DAILY_SHOP_SSR_SHARD_PACK : DAILY_SHOP_SR_SHARD_PACK;
    const tokenCost = isSSR ? DAILY_SHOP_SSR_SHARD_COST : DAILY_SHOP_SR_SHARD_COST;
    const maxBuy = isSSR ? DAILY_SHOP_SSR_LIMIT : DAILY_SHOP_SR_LIMIT;
    const boughtCount = Math.min(maxBuy, shop.boughtByCosmeticId[id] ?? 0);
    const remaining = Math.max(0, maxBuy - boughtCount);
    const progress = getCosmeticProgress(id, state)!;
    offers.push({
      cosmetic: cos,
      shardCount,
      tokenCost,
      boughtCount,
      maxBuy,
      remaining,
      soldOut: remaining <= 0,
      progress,
    });
  }
  return {
    dateKey: shop.dateKey,
    refreshCount: shop.refreshCount,
    maxRefreshes: DAILY_SHOP_AD_REFRESH_LIMIT,
    canRefreshByAd: shop.refreshCount < DAILY_SHOP_AD_REFRESH_LIMIT,
    offers,
    ticketBought: shop.ticketBought,
    ticketLimit: DAILY_SHOP_TICKET_LIMIT,
    canBuyTicketToday: shop.ticketBought < DAILY_SHOP_TICKET_LIMIT,
  };
}

/** 在每日轮换碎片店用星光果徽购买限购碎片 */
export function buyDailyShardOffer(
  cosmeticId: string,
  now = new Date(),
): {
  ok: boolean;
  reason?: 'notFound' | 'soldOut' | 'notEnoughTokens';
  starTokens: number;
  shardsAdded: number;
  shardsAfter: number;
  requiredShards: number;
  readyToSynthesize: boolean;
  readyToStarUp: boolean;
  overflowStarTokens: number;
  cosmetic?: CosmeticDef;
} {
  const summary = getDailyShardShopState(now);
  const offer = summary.offers.find((o) => o.cosmetic.id === cosmeticId);
  const state = readCosmeticCollectionState();
  if (!offer) {
    return {
      ok: false,
      reason: 'notFound',
      starTokens: state.starTokens,
      shardsAdded: 0,
      shardsAfter: 0,
      requiredShards: 0,
      readyToSynthesize: false,
      readyToStarUp: false,
      overflowStarTokens: 0,
    };
  }
  if (offer.soldOut) {
    return {
      ok: false,
      reason: 'soldOut',
      starTokens: state.starTokens,
      shardsAdded: 0,
      shardsAfter: offer.progress.shards,
      requiredShards: offer.progress.requiredShards,
      readyToSynthesize: offer.progress.canSynthesize,
      readyToStarUp: offer.progress.canStarUp,
      overflowStarTokens: 0,
      cosmetic: offer.cosmetic,
    };
  }
  if (state.starTokens < offer.tokenCost) {
    return {
      ok: false,
      reason: 'notEnoughTokens',
      starTokens: state.starTokens,
      shardsAdded: 0,
      shardsAfter: offer.progress.shards,
      requiredShards: offer.progress.requiredShards,
      readyToSynthesize: offer.progress.canSynthesize,
      readyToStarUp: offer.progress.canStarUp,
      overflowStarTokens: 0,
      cosmetic: offer.cosmetic,
    };
  }

  const shop = normalizeDailyShop(state.dailyShop, state.starsById, now);
  const nextShop: DailyShardShopPersisted = {
    ...shop,
    boughtByCosmeticId: {
      ...shop.boughtByCosmeticId,
      [cosmeticId]: (shop.boughtByCosmeticId[cosmeticId] ?? 0) + 1,
    },
  };
  writeState({
    ...state,
    starTokens: state.starTokens - offer.tokenCost,
    dailyShop: nextShop,
  });

  const grant = grantCosmeticShardsFromGacha(cosmeticId, offer.shardCount)!;
  return {
    ok: true,
    starTokens: getStarTokenBalance(),
    shardsAdded: grant.shardsAdded,
    shardsAfter: grant.shardsAfter,
    requiredShards: grant.requiredShards,
    readyToSynthesize: grant.readyToSynthesize,
    readyToStarUp: grant.readyToStarUp,
    overflowStarTokens: grant.overflowStarTokens,
    cosmetic: offer.cosmetic,
  };
}

/** 看激励视频刷新今日轮换碎片店（每日限 2 次，换出新一轮 2 SR + 2 SSR 货架并重置本轮限购） */
export function refreshDailyShardShopByAd(now = new Date()): {
  ok: boolean;
  refreshCount: number;
  maxRefreshes: number;
} {
  const state = readCosmeticCollectionState();
  const shop = normalizeDailyShop(state.dailyShop, state.starsById, now);
  if (shop.refreshCount >= DAILY_SHOP_AD_REFRESH_LIMIT) {
    return { ok: false, refreshCount: shop.refreshCount, maxRefreshes: DAILY_SHOP_AD_REFRESH_LIMIT };
  }
  const nextRefreshCount = shop.refreshCount + 1;
  const exclude = new Set(shop.slotIds);
  const nextSlots = buildDailyShopSlotIds(shop.dateKey, nextRefreshCount, state.starsById, exclude);
  const nextShop: DailyShardShopPersisted = {
    ...shop,
    refreshCount: nextRefreshCount,
    slotIds: nextSlots,
    boughtByCosmeticId: {},
  };
  writeState({
    ...state,
    dailyShop: nextShop,
  });
  return { ok: true, refreshCount: nextRefreshCount, maxRefreshes: DAILY_SHOP_AD_REFRESH_LIMIT };
}

/** 兼容旧导出：当前已升级为碎片合成制，保留签名防外部报错 */
export function exchangeCosmeticWithStarTokens(
  cosmeticId: string,
): { ok: boolean; reason?: 'notFound' | 'alreadyOwned' | 'notEnoughTokens'; starTokens: number } {
  const res = synthesizeOrUpgradeCosmetic(cosmeticId);
  return {
    ok: res.ok,
    reason: res.ok ? undefined : 'notEnoughTokens',
    starTokens: getStarTokenBalance(),
  };
}

/** 星光果徽每日限购兑换万能道具券（每日限 1 张，防止囤果徽集中换券冲击广告收益） */
export function exchangeUniversalTicketWithStarTokens(
  count = 1,
  now = new Date(),
): { ok: boolean; reason?: 'dailyLimit' | 'notEnoughTokens'; starTokens: number; ticketsGranted: number } {
  const state = readCosmeticCollectionState();
  const shop = normalizeDailyShop(state.dailyShop, state.starsById, now);
  const remainToday = Math.max(0, DAILY_SHOP_TICKET_LIMIT - shop.ticketBought);
  if (remainToday <= 0) {
    return { ok: false, reason: 'dailyLimit', starTokens: state.starTokens, ticketsGranted: 0 };
  }
  const qty = Math.min(remainToday, Math.max(1, normalizeCount(count, remainToday)));
  const totalCost = qty * TICKET_EXCHANGE_STAR_TOKENS;
  if (state.starTokens < totalCost) {
    return { ok: false, reason: 'notEnoughTokens', starTokens: state.starTokens, ticketsGranted: 0 };
  }
  const nextShop: DailyShardShopPersisted = {
    ...shop,
    ticketBought: shop.ticketBought + qty,
  };
  const next: CosmeticCollectionPersisted = {
    ...state,
    starTokens: state.starTokens - totalCost,
    dailyShop: nextShop,
  };
  writeState(next);
  addUniversalToolTickets(qty);
  return { ok: true, starTokens: next.starTokens, ticketsGranted: qty };
}

export function getEquippedFruitBladeId(): FruitBladeSkinId | null {
  const state = readCosmeticCollectionState();
  if (!state.equippedBladeId) return null;
  const def = COSMETIC_CATALOG.find(
    (c) => c.category === 'fruitBlade' && c.targetKey === state.equippedBladeId,
  );
  return def && (state.starsById[def.id] ?? 0) >= 1 ? state.equippedBladeId : null;
}

export function toggleEquippedFruitBladeId(bladeId: FruitBladeSkinId | null): FruitBladeSkinId | null {
  const state = readCosmeticCollectionState();
  if (!bladeId) {
    writeState({ ...state, equippedBladeId: null });
    return null;
  }
  const def = COSMETIC_CATALOG.find((c) => c.category === 'fruitBlade' && c.targetKey === bladeId);
  if (!def || (state.starsById[def.id] ?? 0) < 1) {
    return getEquippedFruitBladeId();
  }
  const nextId = state.equippedBladeId === bladeId ? null : bladeId;
  writeState({ ...state, equippedBladeId: nextId });
  return nextId;
}

export function getEquippedBearHatId(): BearHatSkinId | null {
  const state = readCosmeticCollectionState();
  if (!state.equippedBearHatId) return null;
  const def = COSMETIC_CATALOG.find(
    (c) => c.category === 'bearHat' && c.targetKey === state.equippedBearHatId,
  );
  return def && (state.starsById[def.id] ?? 0) >= 1 ? state.equippedBearHatId : null;
}

export function toggleEquippedBearHatId(hatId: BearHatSkinId | null): BearHatSkinId | null {
  const state = readCosmeticCollectionState();
  if (!hatId) {
    writeState({ ...state, equippedBearHatId: null });
    return null;
  }
  const def = COSMETIC_CATALOG.find((c) => c.category === 'bearHat' && c.targetKey === hatId);
  if (!def || (state.starsById[def.id] ?? 0) < 1) {
    return getEquippedBearHatId();
  }
  const nextId = state.equippedBearHatId === hatId ? null : hatId;
  writeState({ ...state, equippedBearHatId: nextId });
  return nextId;
}

/** 玩家是否已拥有指定前台动物店长（默认首发「佛系卡皮巴拉」永久免费拥有） */
export function isShopkeeperOwned(shopkeeperId: ShopkeeperSkinId): boolean {
  if (shopkeeperId === DEFAULT_SHOPKEEPER_ID) return true;
  const def = getShopkeeperMascotDef(shopkeeperId);
  return def.cosmeticId ? isCosmeticOwned(def.cosmeticId) : false;
}

/** 获取当前实际在首页前台营业的动物店长（默认返回佛系卡皮巴拉） */
export function getEquippedShopkeeperId(): ShopkeeperSkinId {
  const state = readCosmeticCollectionState();
  const id = state.equippedShopkeeperId;
  if (!id || id === DEFAULT_SHOPKEEPER_ID) return DEFAULT_SHOPKEEPER_ID;
  const def = COSMETIC_CATALOG.find((c) => c.category === 'shopkeeper' && c.targetKey === id);
  return def && (state.starsById[def.id] ?? 0) >= 1 ? id : DEFAULT_SHOPKEEPER_ID;
}

/** 切换首页前台营业动物店长；传入默认卡皮巴拉或再次点击当前已上岗动物时恢复为卡皮巴拉 */
export function setEquippedShopkeeperId(shopkeeperId: ShopkeeperSkinId): ShopkeeperSkinId {
  const state = readCosmeticCollectionState();
  if (shopkeeperId === DEFAULT_SHOPKEEPER_ID) {
    writeState({ ...state, equippedShopkeeperId: null });
    return DEFAULT_SHOPKEEPER_ID;
  }
  const def = COSMETIC_CATALOG.find(
    (c) => c.category === 'shopkeeper' && c.targetKey === shopkeeperId,
  );
  if (!def || (state.starsById[def.id] ?? 0) < 1) {
    return getEquippedShopkeeperId();
  }
  writeState({ ...state, equippedShopkeeperId: shopkeeperId });
  return shopkeeperId;
}

export function toggleEquippedShopkeeperId(shopkeeperId: ShopkeeperSkinId): ShopkeeperSkinId {
  const current = getEquippedShopkeeperId();
  if (shopkeeperId === DEFAULT_SHOPKEEPER_ID || current === shopkeeperId) {
    return setEquippedShopkeeperId(DEFAULT_SHOPKEEPER_ID);
  }
  return setEquippedShopkeeperId(shopkeeperId);
}

/** 读取当前前台店长藏品星级（默认免费卡皮巴拉返回 0，不触发扭蛋星光） */
export function getEquippedShopkeeperStar(): number {
  const id = getEquippedShopkeeperId();
  if (id === DEFAULT_SHOPKEEPER_ID) return 0;
  const def = getShopkeeperMascotDef(id);
  return def.cosmeticId ? getCosmeticStar(def.cosmeticId) : 0;
}

/** 读取当前穿戴店长头饰的藏品星级（未戴返回 0） */
export function getEquippedBearHatStar(): number {
  const hatId = getEquippedBearHatId();
  if (!hatId) return 0;
  const def = COSMETIC_CATALOG.find((c) => c.category === 'bearHat' && c.targetKey === hatId);
  return def ? getCosmeticStar(def.id) : 0;
}

/** 读取当前装备果切刀光的藏品星级（未装返回 0） */
export function getEquippedFruitBladeStar(): number {
  const bladeId = getEquippedFruitBladeId();
  if (!bladeId) return 0;
  const def = COSMETIC_CATALOG.find((c) => c.category === 'fruitBlade' && c.targetKey === bladeId);
  return def ? getCosmeticStar(def.id) : 0;
}

/** 读取指定碗沿/汤底组合对应的最高扭蛋藏品星级（非扭蛋基础碗返回 0） */
export function getBowlCosmeticStar(rimKey: string, soupKey: string): number {
  const state = readCosmeticCollectionState();
  let maxStar = 0;
  for (const cos of COSMETIC_CATALOG) {
    if (
      (cos.category === 'bowlRim' && cos.targetKey === rimKey)
      || (cos.category === 'bowlSoup' && cos.targetKey === soupKey)
    ) {
      maxStar = Math.max(maxStar, state.starsById[cos.id] ?? 0);
    }
  }
  return maxStar;
}
