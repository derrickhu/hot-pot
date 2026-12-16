import {
  DAILY_FIRST_FRUIT_SLICE_COINS,
  DAILY_FIRST_FRUIT_SLICE_MIN_SCORE,
  DAILY_FIRST_FRUIT_SLICE_STAR_TOKENS,
  FRUIT_SLICE_DAILY_COIN_CAP,
  fruitSliceCoinsForScore,
} from '@/config/economy';
import { FRUIT_SLICE_REWARD_KEY } from '@/config/CloudConfig';
import { PersistService } from '@/core/PersistService';
import { addStarTokens } from '@/game/CosmeticCollectionState';
import { addCoins, getCoinBalance } from '@/game/Wallet';

export interface FruitSliceCoinRewardState {
  lastFirstRunRewardDate: string;
  rewardedRuns: number;
  totalScoreCoins: number;
  totalFirstRunCoins: number;
  dailyCoinDate: string;
  dailyCoinsEarned: number;
}

export interface FruitSliceCoinRewardResult {
  firstRunCoins: number;
  firstRunStarTokens: number;
  scoreCoins: number;
  totalCoins: number;
  firstRunTicketGranted: boolean;
  dailyCoinsEarnedAfter: number;
  dailyCoinCap: number;
  dailyCapReached: boolean;
  balance: number;
  tierLabel: string;
  scoreTierMinScore: number;
}

const DEFAULT_STATE: FruitSliceCoinRewardState = {
  lastFirstRunRewardDate: '',
  rewardedRuns: 0,
  totalScoreCoins: 0,
  totalFirstRunCoins: 0,
  dailyCoinDate: '',
  dailyCoinsEarned: 0,
};

/** 查询今日果切剩余可获取金币额度（每日总池 80 币，含局内金果与结算分档，防无限印钞） */
export function getRemainingFruitSliceDailyCoins(): number {
  const state = readFruitSliceCoinRewardState();
  const today = todayKey();
  const earnedToday = state.dailyCoinDate === today ? state.dailyCoinsEarned : 0;
  return Math.max(0, FRUIT_SLICE_DAILY_COIN_CAP - earnedToday);
}

/** 局内切中鎏金果实时记账并扣减今日果切金币池 */
export function grantFruitSliceInRoundGoldCoins(requested: number): number {
  const want = normalizeScore(requested);
  if (want <= 0) return 0;
  const state = readFruitSliceCoinRewardState();
  const today = todayKey();
  const earnedToday = state.dailyCoinDate === today ? state.dailyCoinsEarned : 0;
  const remaining = Math.max(0, FRUIT_SLICE_DAILY_COIN_CAP - earnedToday);
  const granted = Math.min(want, remaining);
  if (granted <= 0) return 0;
  writeFruitSliceCoinRewardState({
    ...state,
    dailyCoinDate: today,
    dailyCoinsEarned: earnedToday + granted,
  });
  addCoins(granted);
  return granted;
}

/**
 * 结算果切单局金币：
 * - 按本局净增分（netScore = totalScore - startScore）计分档，杜绝 1500 分起跑白嫖挂机刷币；
 * - 严格受每日 80 金币上限调控，满额后仍可冲榜刷新纪录；
 * - 金币统一回流局外扭蛋与装扮系统（不再额外白送每日免费道具券，保护局内激励广告收益）。
 */
export function settleFruitSliceCoinReward(
  score: number,
  startScore = 0,
): FruitSliceCoinRewardResult {
  const netScore = Math.max(0, normalizeScore(score) - normalizeScore(startScore));
  const state = readFruitSliceCoinRewardState();
  const today = todayKey();
  const earnedToday = state.dailyCoinDate === today ? state.dailyCoinsEarned : 0;
  const remainingCap = Math.max(0, FRUIT_SLICE_DAILY_COIN_CAP - earnedToday);

  const isDailyFirstRun =
    state.lastFirstRunRewardDate !== today && netScore >= DAILY_FIRST_FRUIT_SLICE_MIN_SCORE;
  const rawFirstRunCoins = isDailyFirstRun ? DAILY_FIRST_FRUIT_SLICE_COINS : 0;
  const firstRunStarTokens = isDailyFirstRun ? DAILY_FIRST_FRUIT_SLICE_STAR_TOKENS : 0;
  const tier = fruitSliceCoinsForScore(netScore);
  const rawScoreCoins = tier?.coins ?? 0;

  const firstRunCoins = Math.min(rawFirstRunCoins, remainingCap);
  const scoreCoins = Math.min(rawScoreCoins, Math.max(0, remainingCap - firstRunCoins));
  const totalCoins = firstRunCoins + scoreCoins;
  const dailyCoinsEarnedAfter = earnedToday + totalCoins;

  const nextState: FruitSliceCoinRewardState = {
    lastFirstRunRewardDate: state.lastFirstRunRewardDate !== today ? today : state.lastFirstRunRewardDate,
    rewardedRuns: state.rewardedRuns + (totalCoins > 0 ? 1 : 0),
    totalScoreCoins: state.totalScoreCoins + scoreCoins,
    totalFirstRunCoins: state.totalFirstRunCoins + firstRunCoins,
    dailyCoinDate: today,
    dailyCoinsEarned: dailyCoinsEarnedAfter,
  };
  writeFruitSliceCoinRewardState(nextState);
  const wallet = totalCoins > 0 ? addCoins(totalCoins) : { coins: getCoinBalance() };
  if (firstRunStarTokens > 0) {
    addStarTokens(firstRunStarTokens);
  }
  return {
    firstRunCoins,
    firstRunStarTokens,
    scoreCoins,
    totalCoins,
    firstRunTicketGranted: false,
    dailyCoinsEarnedAfter,
    dailyCoinCap: FRUIT_SLICE_DAILY_COIN_CAP,
    dailyCapReached: dailyCoinsEarnedAfter >= FRUIT_SLICE_DAILY_COIN_CAP,
    balance: wallet.coins,
    tierLabel: tier?.label ?? (dailyCoinsEarnedAfter >= FRUIT_SLICE_DAILY_COIN_CAP ? '今日已满额' : '暂无奖励'),
    scoreTierMinScore: tier?.minScore ?? 0,
  };
}

export function readFruitSliceCoinRewardState(): FruitSliceCoinRewardState {
  return normalizeState(PersistService.readJSON<Partial<FruitSliceCoinRewardState>>(FRUIT_SLICE_REWARD_KEY) || {});
}

function writeFruitSliceCoinRewardState(next: FruitSliceCoinRewardState): void {
  PersistService.writeJSON(FRUIT_SLICE_REWARD_KEY, normalizeState(next));
}

function normalizeState(input: Partial<FruitSliceCoinRewardState>): FruitSliceCoinRewardState {
  return {
    lastFirstRunRewardDate: typeof input.lastFirstRunRewardDate === 'string' ? input.lastFirstRunRewardDate : '',
    rewardedRuns: normalizeScore(input.rewardedRuns),
    totalScoreCoins: normalizeScore(input.totalScoreCoins),
    totalFirstRunCoins: normalizeScore(input.totalFirstRunCoins),
    dailyCoinDate: typeof input.dailyCoinDate === 'string' ? input.dailyCoinDate : '',
    dailyCoinsEarned: normalizeScore(input.dailyCoinsEarned),
  };
}

function normalizeScore(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0;
}

function todayKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
