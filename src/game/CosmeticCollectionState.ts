import { COSMETIC_COLLECTION_KEY } from '@/config/CloudConfig';
import {
  COSMETIC_CATALOG,
  DEFAULT_SHOPKEEPER_ID,
  getCosmeticDef,
  getShopkeeperMascotDef,
  MAX_COSMETIC_STAR,
  SR_DUPLICATE_STAR_TOKENS,
  SSR_DUPLICATE_STAR_TOKENS,
  TICKET_EXCHANGE_STAR_TOKENS,
  type BearHatSkinId,
  type CosmeticDef,
  type FruitBladeSkinId,
  type ShopkeeperSkinId,
} from '@/config/cosmetics';
import { PersistService } from '@/core/PersistService';
import { addUniversalToolTickets } from '@/game/UniversalToolTickets';

export interface CosmeticCollectionPersisted {
  /** 每款藏品的星级（1..3，未拥有不入表） */
  starsById: Record<string, number>;
  /** 星光果徽（重复藏品转化与抽奖副产物，可在扭蛋兑换亭自选保底换藏品或万能券） */
  starTokens: number;
  equippedBladeId: FruitBladeSkinId | null;
  equippedBearHatId: BearHatSkinId | null;
  /** 当前首页前台营业的抽卡动物店长；null 表示默认首发「佛系卡皮巴拉」 */
  equippedShopkeeperId?: ShopkeeperSkinId | null;
}

export interface CosmeticGrantResult {
  readonly cosmetic: CosmeticDef;
  readonly isNew: boolean;
  readonly prevStar: number;
  readonly newStar: number;
  readonly upgradedStar: boolean;
  readonly duplicateStarTokens: number;
  readonly bonusTickets: number;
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
    starTokens: normalizeCount(raw.starTokens),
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

/**
 * 发放扭蛋抽到的跨玩法藏品：
 * - 首次获得：解锁 1★，若为 SSR 额外附赠 1 张万能道具券；
 * - 重复获得：自动升星（最高 3★）并返还星光果徽（SR +18 / SSR +45）+ 万能道具券（SR +1 / SSR +2），永不歪废。
 */
export function grantCosmeticFromGacha(cosmeticId: string): CosmeticGrantResult | null {
  const cosmetic = getCosmeticDef(cosmeticId);
  if (!cosmetic) return null;
  const state = readCosmeticCollectionState();
  const prevStar = state.starsById[cosmetic.id] ?? 0;
  const isNew = prevStar <= 0;
  const newStar = isNew ? 1 : Math.min(MAX_COSMETIC_STAR, prevStar + 1);
  const upgradedStar = !isNew && newStar > prevStar;

  let duplicateStarTokens = 0;
  let bonusTickets = 0;
  if (isNew) {
    bonusTickets = cosmetic.rarity === 'SSR' ? 1 : 0;
  } else {
    duplicateStarTokens = cosmetic.rarity === 'SSR' ? SSR_DUPLICATE_STAR_TOKENS : SR_DUPLICATE_STAR_TOKENS;
    bonusTickets = cosmetic.rarity === 'SSR' ? 2 : 1;
  }

  const next: CosmeticCollectionPersisted = {
    ...state,
    starsById: {
      ...state.starsById,
      [cosmetic.id]: newStar,
    },
    starTokens: state.starTokens + duplicateStarTokens,
  };
  writeState(next);
  if (bonusTickets > 0) {
    addUniversalToolTickets(bonusTickets);
  }
  return {
    cosmetic,
    isNew,
    prevStar,
    newStar,
    upgradedStar,
    duplicateStarTokens,
    bonusTickets,
  };
}

/** 星光果徽自选兑换任意未拥有藏品（保底防歪） */
export function exchangeCosmeticWithStarTokens(
  cosmeticId: string,
): { ok: boolean; reason?: 'notFound' | 'alreadyOwned' | 'notEnoughTokens'; starTokens: number } {
  const cosmetic = getCosmeticDef(cosmeticId);
  const state = readCosmeticCollectionState();
  if (!cosmetic) return { ok: false, reason: 'notFound', starTokens: state.starTokens };
  if ((state.starsById[cosmetic.id] ?? 0) >= 1) {
    return { ok: false, reason: 'alreadyOwned', starTokens: state.starTokens };
  }
  if (state.starTokens < cosmetic.exchangeCost) {
    return { ok: false, reason: 'notEnoughTokens', starTokens: state.starTokens };
  }
  const next: CosmeticCollectionPersisted = {
    ...state,
    starsById: {
      ...state.starsById,
      [cosmetic.id]: 1,
    },
    starTokens: state.starTokens - cosmetic.exchangeCost,
  };
  writeState(next);
  return { ok: true, starTokens: next.starTokens };
}

/** 星光果徽无限兑换万能道具券（零死货币出口） */
export function exchangeUniversalTicketWithStarTokens(
  count = 1,
): { ok: boolean; starTokens: number; ticketsGranted: number } {
  const qty = Math.max(1, normalizeCount(count, 99));
  const totalCost = qty * TICKET_EXCHANGE_STAR_TOKENS;
  const state = readCosmeticCollectionState();
  if (state.starTokens < totalCost) {
    return { ok: false, starTokens: state.starTokens, ticketsGranted: 0 };
  }
  const next: CosmeticCollectionPersisted = {
    ...state,
    starTokens: state.starTokens - totalCost,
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
