import { BOWL_RIM_UNLOCKS, BOWL_SOUP_UNLOCKS } from '@/config/bowlSkins';
import { DAILY_LIMITED_LEVELS } from '@/config/dailyLimitedLevels';
import { getUnlockedFruitIds } from '@/config/fruitCatalog';
import { PersistService } from '@/core/PersistService';
import { getMaxUnlockedBowlBadgeLevelNumber } from '@/game/BowlProgress';

const DAILY_LIMITED_REWARD_STATE_KEY = 'hot_pot_daily_limited_reward_v1';

export interface MilkTeaShopMenuSynergy {
  /** 主线已解锁鲜果数 */
  readonly unlockedFruitCount: number;
  /** 每日限定已解锁饮品配方数 */
  readonly unlockedRecipeCount: number;
  /** 已解锁碗汤外观数 */
  readonly unlockedSkinCount: number;
  /** 鲜果研发加成（每 10 种鲜果 +1 金币/局） */
  readonly fruitBonusCoins: number;
  /** 冰饮配方加成（每 2 款配方 +1 金币/局） */
  readonly recipeBonusCoins: number;
  /** 器皿口碑加成（每额外解锁 4 款碗汤 +1 金币/局） */
  readonly skinBonusCoins: number;
  /** 果茶店每局结算额外总金币加成 */
  readonly totalBonusCoins: number;
}

function countUnlockedDailyRecipes(): number {
  const stored = PersistService.readJSON<{ claimedRecipeDateByTheme?: Record<string, string> }>(
    DAILY_LIMITED_REWARD_STATE_KEY,
  );
  const map = stored?.claimedRecipeDateByTheme;
  if (!map) {
    return 0;
  }
  let count = 0;
  for (const level of DAILY_LIMITED_LEVELS) {
    if (Boolean(map[level.themeId])) {
      count += 1;
    }
  }
  return count;
}

/**
 * 跨玩法世界观联动：
 * 玩家在「水果捞主线」收集鲜果与碗汤、在「每日限定」研发特调配方，都会转化为「果茶店」的菜单口碑加成，提升每局营业金币收益。
 */
export function getMilkTeaShopMenuSynergy(): MilkTeaShopMenuSynergy {
  const unlockedFruitCount = getUnlockedFruitIds().size;
  const unlockedRecipeCount = countUnlockedDailyRecipes();
  const effectiveLevel = Math.max(1, getMaxUnlockedBowlBadgeLevelNumber() + 1);
  const unlockedSoups = BOWL_SOUP_UNLOCKS.filter((u) => u.levelNumber <= effectiveLevel).length;
  const unlockedRims = BOWL_RIM_UNLOCKS.filter((u) => u.levelNumber <= effectiveLevel).length;
  const unlockedSkinCount = unlockedSoups + unlockedRims;

  const fruitBonusCoins = Math.floor(unlockedFruitCount / 10);
  const recipeBonusCoins = Math.floor(unlockedRecipeCount / 2);
  const skinBonusCoins = Math.floor(Math.max(0, unlockedSkinCount - 2) / 4);
  const totalBonusCoins = fruitBonusCoins + recipeBonusCoins + skinBonusCoins;

  return {
    unlockedFruitCount,
    unlockedRecipeCount,
    unlockedSkinCount,
    fruitBonusCoins,
    recipeBonusCoins,
    skinBonusCoins,
    totalBonusCoins,
  };
}
