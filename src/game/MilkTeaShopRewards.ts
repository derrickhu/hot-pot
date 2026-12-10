import { getMilkTeaShopLevelDef } from '@/config/milkTeaShopLevels';
import { getMilkTeaShopMenuSynergy } from '@/game/CrossModeSynergy';
import { recordDailyComboOrShopProgress } from '@/game/DailyActivityState';
import { addCoins } from '@/game/Wallet';
import { applyMilkTeaShopClear, type MilkTeaShopProgressState } from '@/game/MilkTeaShopProgress';

export interface MilkTeaShopRoundRewardInput {
  readonly shopLevel: number;
  readonly orderBagCount: number;
  readonly fiveOrderBagCount: number;
  readonly drinkTypeCount: number;
}

export interface MilkTeaShopRoundRewardResult {
  readonly coins: number;
  readonly baseCoins: number;
  readonly synergyBonusCoins: number;
  readonly balance: number;
  readonly previousLevel: number;
  readonly levelUps: number;
  readonly state: MilkTeaShopProgressState;
}

export function settleMilkTeaShopRound(input: MilkTeaShopRoundRewardInput): MilkTeaShopRoundRewardResult {
  const levelDef = getMilkTeaShopLevelDef(input.shopLevel);
  const synergy = getMilkTeaShopMenuSynergy();
  const baseCoins = levelDef.roundCoins;
  const synergyBonusCoins = synergy.totalBonusCoins;
  const coins = baseCoins + synergyBonusCoins;
  const progress = applyMilkTeaShopClear();
  const wallet = addCoins(coins);
  // 通关 1 局果茶店直接完成今日「金牌店长」轻任务（3/3）
  recordDailyComboOrShopProgress(3);
  return {
    coins,
    baseCoins,
    synergyBonusCoins,
    balance: wallet.coins,
    previousLevel: progress.previousLevel,
    levelUps: progress.levelUps,
    state: progress.state,
  };
}
