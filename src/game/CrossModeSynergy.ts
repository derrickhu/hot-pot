import { BOWL_RIM_UNLOCKS, BOWL_SOUP_UNLOCKS } from '@/config/bowlSkins';
import { DAILY_LIMITED_LEVELS } from '@/config/dailyLimitedLevels';
import { getUnlockedFruitIds } from '@/config/fruitCatalog';
import { PersistService } from '@/core/PersistService';
import { getMaxUnlockedBowlBadgeLevelNumber } from '@/game/BowlProgress';
import { getTotalCosmeticStars, getTotalOwnedCosmetics } from '@/game/CosmeticCollectionState';
import { getFruitSliceBestScore } from '@/game/FruitSliceProgress';
import { readMilkTeaShopProgress } from '@/game/MilkTeaShopProgress';

const DAILY_LIMITED_REWARD_STATE_KEY = 'hot_pot_daily_limited_reward_v1';

export interface FruitShopStarSummary {
  /** 果坊总星分 */
  readonly totalPoints: number;
  /** 当前果坊星级（1★ ~ 15★） */
  readonly starLevel: number;
  readonly maxStarLevel: number;
  /** 当前称号 */
  readonly title: string;
  /** 距离下一星还差星分（满级为 0） */
  readonly pointsToNextStar: number;
  /** 当前星级段内进度（0..1） */
  readonly progressRatio: number;
  /** 果茶店营业分红加成比例（0.00 ~ 0.40） */
  readonly shopBonusRate: number;
  /** 四玩法 + 藏品明细 */
  readonly unlockedFruitCount: number;
  readonly unlockedRecipeCount: number;
  readonly fruitSliceBestScore: number;
  readonly milkTeaShopLevel: number;
  readonly ownedCosmeticsCount: number;
  readonly totalCosmeticStars: number;
}

export interface MilkTeaShopMenuSynergy {
  readonly unlockedFruitCount: number;
  readonly unlockedRecipeCount: number;
  readonly unlockedSkinCount: number;
  readonly fruitBonusCoins: number;
  readonly recipeBonusCoins: number;
  readonly skinBonusCoins: number;
  readonly totalBonusCoins: number;
  /** 新增：果坊星级联动信息 */
  readonly starLevel: number;
  readonly starTitle: string;
  readonly shopBonusRate: number;
}

const STAR_THRESHOLDS = [0, 8, 18, 30, 44, 60, 78, 98, 120, 145, 172, 202, 235, 272, 312] as const;
const STAR_TITLES = [
  '见习果摊',
  '清新果铺',
  '街角甜品屋',
  '元气鲜果坊',
  '人气果茶店',
  '金牌调饮馆',
  '夏日明星店',
  '匠心水果坊',
  '典藏果茶屋',
  '皇家甜品阁',
  '璀璨鲜果城',
  '大师水果殿',
  '星光果坊',
  '传说果茶宗师',
  '至尊鲜果王国',
] as const;

function countUnlockedDailyRecipes(): number {
  const stored = PersistService.readJSON<{ claimedRecipeDateByTheme?: Record<string, string> }>(
    DAILY_LIMITED_REWARD_STATE_KEY,
  );
  const map = stored?.claimedRecipeDateByTheme;
  if (!map) return 0;
  let count = 0;
  for (const level of DAILY_LIMITED_LEVELS) {
    if (Boolean(map[level.themeId])) count += 1;
  }
  return count;
}

/**
 * 全游跨玩法统一荣誉中枢【夏日果坊星级（1★ ~ 15★）】：
 * 汇聚「捞水果鲜果收集 + 每日限定特调配方 + 果切无尽最高分 + 果茶店等级 + 扭蛋跨玩法典藏外观星级」，
 * 驱动果茶店营业分红（最高 +40%）与全游统一身份荣誉，让 4 个玩法紧密联动！
 */
export function getFruitShopStarSummary(): FruitShopStarSummary {
  const unlockedFruitCount = getUnlockedFruitIds().size;
  const unlockedRecipeCount = countUnlockedDailyRecipes();
  const fruitSliceBestScore = getFruitSliceBestScore();
  const milkTeaShopLevel = readMilkTeaShopProgress().shopLevel;
  const ownedCosmeticsCount = getTotalOwnedCosmetics();
  const totalCosmeticStars = getTotalCosmeticStars();

  const fruitPts = Math.floor(unlockedFruitCount / 3); // 最高 ~30
  const recipePts = unlockedRecipeCount * 2; // 最高 62
  const slicePts = Math.min(30, Math.floor(fruitSliceBestScore / 1000) * 2); // 最高 30
  const shopPts = Math.max(0, milkTeaShopLevel - 1) * 4; // 最高 44
  const cosmeticPts = ownedCosmeticsCount * 5 + totalCosmeticStars * 3; // 最高 168

  const totalPoints = fruitPts + recipePts + slicePts + shopPts + cosmeticPts;

  let starIdx = 0;
  for (let i = STAR_THRESHOLDS.length - 1; i >= 0; i -= 1) {
    if (totalPoints >= STAR_THRESHOLDS[i]!) {
      starIdx = i;
      break;
    }
  }
  const starLevel = starIdx + 1;
  const maxStarLevel = STAR_THRESHOLDS.length;
  const curMin = STAR_THRESHOLDS[starIdx]!;
  const nextMin = starIdx + 1 < STAR_THRESHOLDS.length ? STAR_THRESHOLDS[starIdx + 1]! : curMin;
  const pointsToNextStar = starIdx + 1 < STAR_THRESHOLDS.length ? Math.max(0, nextMin - totalPoints) : 0;
  const progressRatio =
    starIdx + 1 < STAR_THRESHOLDS.length
      ? Math.max(0, Math.min(1, (totalPoints - curMin) / Math.max(1, nextMin - curMin)))
      : 1;

  // 1★=+0%, 每升1星约+2.85%, 15★封顶 +40%
  const shopBonusRate = Math.min(0.4, Math.round(((starLevel - 1) / (maxStarLevel - 1)) * 40) / 100);

  return {
    totalPoints,
    starLevel,
    maxStarLevel,
    title: STAR_TITLES[starIdx] ?? '见习果摊',
    pointsToNextStar,
    progressRatio,
    shopBonusRate,
    unlockedFruitCount,
    unlockedRecipeCount,
    fruitSliceBestScore,
    milkTeaShopLevel,
    ownedCosmeticsCount,
    totalCosmeticStars,
  };
}

/**
 * 跨玩法世界观联动（供果茶店结算与首页入口展示）：
 * 基于全游果坊星级（含 4 玩法 + 扭蛋藏品）统一给出营业分红加成。
 */
export function getMilkTeaShopMenuSynergy(): MilkTeaShopMenuSynergy {
  const star = getFruitShopStarSummary();
  const effectiveLevel = Math.max(1, getMaxUnlockedBowlBadgeLevelNumber() + 1);
  const unlockedSoups = BOWL_SOUP_UNLOCKS.filter((u) => u.levelNumber <= effectiveLevel).length;
  const unlockedRims = BOWL_RIM_UNLOCKS.filter((u) => u.levelNumber <= effectiveLevel).length;
  const unlockedSkinCount = unlockedSoups + unlockedRims + star.ownedCosmeticsCount;

  const fruitBonusCoins = Math.floor(star.unlockedFruitCount / 12);
  const recipeBonusCoins = Math.floor(star.unlockedRecipeCount / 3);
  const skinBonusCoins = Math.floor(star.ownedCosmeticsCount / 2);
  const totalBonusCoins = Math.min(14, Math.round(star.shopBonusRate * 30) + Math.floor(skinBonusCoins / 2));

  return {
    unlockedFruitCount: star.unlockedFruitCount,
    unlockedRecipeCount: star.unlockedRecipeCount,
    unlockedSkinCount,
    fruitBonusCoins,
    recipeBonusCoins,
    skinBonusCoins,
    totalBonusCoins,
    starLevel: star.starLevel,
    starTitle: star.title,
    shopBonusRate: star.shopBonusRate,
  };
}
