import { getMilkTeaShopLevelDef } from '@/config/milkTeaShopLevels';
import { getMilkTeaShopMenuSynergy } from '@/game/CrossModeSynergy';
import { recordDailyComboOrShopProgress } from '@/game/DailyActivityState';
import { recordCrossModeClearForWorldTicket } from '@/game/WorldFoodTourState';
import { addCoins } from '@/game/Wallet';
import { applyMilkTeaShopClear, type MilkTeaShopProgressState } from '@/game/MilkTeaShopProgress';

export const MILK_TEA_DAILY_FULL_YIELD_ROUNDS = 3;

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
  readonly fullYieldRound: boolean;
  readonly shopStarLevel: number;
  readonly balance: number;
  readonly previousLevel: number;
  readonly levelUps: number;
  readonly state: MilkTeaShopProgressState;
}

export function settleMilkTeaShopRound(input: MilkTeaShopRoundRewardInput): MilkTeaShopRoundRewardResult {
  const levelDef = getMilkTeaShopLevelDef(input.shopLevel);
  const synergy = getMilkTeaShopMenuSynergy();
  const progress = applyMilkTeaShopClear();
  // 每日营业前 3 局享 100% 满额收益 + 果坊星级加成，第 4 局起基础收益折半防无脑刷低级关通胀
  const fullYieldRound = progress.state.dailyClears <= MILK_TEA_DAILY_FULL_YIELD_ROUNDS;
  const rawBaseCoins = levelDef.roundCoins;
  const baseCoins = fullYieldRound ? rawBaseCoins : Math.max(8, Math.round(rawBaseCoins * 0.5));
  const synergyBonusCoins = Math.round(baseCoins * synergy.shopBonusRate) + (fullYieldRound ? Math.min(6, Math.floor(synergy.totalBonusCoins * 0.4)) : 0);
  const coins = baseCoins + synergyBonusCoins;
  const wallet = addCoins(coins);
  // 通关 1 局果茶店直接完成今日「金牌店长」轻任务（3/3），并累计吃遍世界跨玩法赚机票进度
  recordDailyComboOrShopProgress(3);
  const worldTicket = recordCrossModeClearForWorldTicket('milk_tea');
  if (worldTicket.grantedTicket) {
    const api = (globalThis as { wx?: { showToast?: (opts: { title: string; icon?: string }) => void } }).wx;
    api?.showToast?.({ title: '跨玩法满3局，获赠「环球机票」×1！', icon: 'none' });
  }
  return {
    coins,
    baseCoins,
    synergyBonusCoins,
    fullYieldRound,
    shopStarLevel: synergy.starLevel,
    balance: wallet.coins,
    previousLevel: progress.previousLevel,
    levelUps: progress.levelUps,
    state: progress.state,
  };
}
