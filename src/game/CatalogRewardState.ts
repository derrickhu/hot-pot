import { BOWL_BADGES } from '@/config/bowlBadges';
import { BOWL_UNLOCKABLE_FRUIT_IDS } from '@/config/bowlLevels';
import { DAILY_LIMITED_LEVELS } from '@/config/dailyLimitedLevels';
import { getUnlockedFruitIds } from '@/config/fruitCatalog';
import { CATALOG_MILESTONE_KEY } from '@/config/CloudConfig';
import { PersistService } from '@/core/PersistService';
import { getMaxUnlockedBowlBadgeLevelNumber } from '@/game/BowlProgress';
import { addCoins, getCoinBalance } from '@/game/Wallet';

const CATALOG_MILESTONE_STATE_KEY = CATALOG_MILESTONE_KEY;
const DAILY_LIMITED_REWARD_STATE_KEY = 'hot_pot_daily_limited_reward_v1';

export const CATALOG_MILESTONE_STEP = 8;
export const CATALOG_MILESTONE_COINS = 30;

interface CatalogMilestonePersisted {
  claimedTiers: number;
}

export interface CatalogMilestoneSummary {
  unlockedTotal: number;
  maxTotal: number;
  claimedTiers: number;
  claimableCount: number;
  nextTarget: number;
  rewardCoinsPerTier: number;
}

function readClaimedTiers(): number {
  const stored = PersistService.readJSON<Partial<CatalogMilestonePersisted>>(CATALOG_MILESTONE_STATE_KEY);
  const n = Number(stored?.claimedTiers);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

function countUnlockedRecipes(): number {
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

export function getCatalogMilestoneSummary(): CatalogMilestoneSummary {
  const unlockedFruits = getUnlockedFruitIds().size;
  const maxBadgeLevel = getMaxUnlockedBowlBadgeLevelNumber();
  const unlockedBadges = BOWL_BADGES.filter((b) => b.levelNumber <= maxBadgeLevel).length;
  const unlockedRecipes = countUnlockedRecipes();

  const unlockedTotal = unlockedFruits + unlockedBadges + unlockedRecipes;
  const maxTotal = BOWL_UNLOCKABLE_FRUIT_IDS.length + BOWL_BADGES.length + DAILY_LIMITED_LEVELS.length;
  const totalTiersUnlocked = Math.floor(unlockedTotal / CATALOG_MILESTONE_STEP);
  const claimedTiers = Math.min(totalTiersUnlocked, readClaimedTiers());
  const claimableCount = Math.max(0, totalTiersUnlocked - claimedTiers);
  const nextTarget = Math.min(maxTotal, (claimedTiers + 1) * CATALOG_MILESTONE_STEP);

  return {
    unlockedTotal,
    maxTotal,
    claimedTiers,
    claimableCount,
    nextTarget,
    rewardCoinsPerTier: CATALOG_MILESTONE_COINS,
  };
}

export function hasClaimableCatalogMilestone(): boolean {
  return getCatalogMilestoneSummary().claimableCount > 0;
}

export function claimNextCatalogMilestone(): { ok: boolean; coinsGranted: number; balance: number } {
  const summary = getCatalogMilestoneSummary();
  if (summary.claimableCount <= 0) {
    return { ok: false, coinsGranted: 0, balance: getCoinBalance() };
  }
  const nextClaimed = readClaimedTiers() + 1;
  PersistService.writeJSON(CATALOG_MILESTONE_STATE_KEY, { claimedTiers: nextClaimed });
  const wallet = addCoins(CATALOG_MILESTONE_COINS);
  return {
    ok: true,
    coinsGranted: CATALOG_MILESTONE_COINS,
    balance: wallet.coins,
  };
}
