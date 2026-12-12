export interface FruitSliceCoinTier {
  minScore: number;
  coins: number;
  label: string;
}

export type BowlPaceTag = 'normal' | 'hard' | 'relief' | 'boss';

export interface BowlClearCoinRewardInput {
  levelNumber: number;
  paceTag?: BowlPaceTag;
  isFirstClear: boolean;
  clearStreak: number;
}

export interface BowlClearCoinRewardBreakdown {
  baseCoins: number;
  streakBonusCoins: number;
  totalCoins: number;
  isFirstClear: boolean;
  clearStreak: number;
}

export type GachaRarity = 'R' | 'SR' | 'SSR';

/** 兼容首页礼包与历史奖励渲染的道具/通用券结构 */
export type LegacyOrUniversalToolRewardItem =
  | { kind: 'universalTicket'; count: number }
  | { kind: 'bowlTool'; tool: 'addDish' | 'remove' | 'shuffle'; count: number }
  | { kind: 'fruitSliceTool'; tool: 'eliminate' | 'shuffle'; count: number };

export type GachaReward =
  | {
      id: string;
      rarity: GachaRarity;
      label: string;
      weight: number;
      isRare?: boolean;
      kind: 'universalTicket';
      count: number;
      starTokens?: number;
    }
  | {
      id: string;
      rarity: 'SR' | 'SSR';
      label: string;
      weight: number;
      isRare: true;
      kind: 'cosmeticRoll';
      cosmeticRarity: 'SR' | 'SSR';
    }
  | {
      id: string;
      rarity: 'SSR';
      label: string;
      weight: number;
      isRare: true;
      kind: 'superBundle';
      tickets: number;
      starTokens: number;
    }
  | {
      id: string;
      rarity?: GachaRarity;
      label: string;
      weight: number;
      isRare?: boolean;
      kind: 'bowlTool';
      tool: 'addDish' | 'remove' | 'shuffle';
      count: number;
    }
  | {
      id: string;
      rarity?: GachaRarity;
      label: string;
      weight: number;
      isRare?: boolean;
      kind: 'fruitSliceTool';
      tool: 'eliminate' | 'shuffle';
      count: number;
    }
  | {
      id: string;
      rarity?: GachaRarity;
      label: string;
      weight: number;
      isRare?: boolean;
      kind: 'bundle';
      rewards: LegacyOrUniversalToolRewardItem[];
    };

export const DAILY_FIRST_FRUIT_SLICE_COINS = 8;
export const DAILY_FIRST_FRUIT_SLICE_MIN_SCORE = 0;
export const FRUIT_SLICE_DAILY_COIN_CAP = 80;
export const GAME_CLUB_DAILY_POST_COINS = 50;

/**
 * 全游统一价格阶梯（经 30 天三画像仿真验证，彻底消除倒挂）：
 * - 局内急购任意 4 玩法道具：50 金币（高价应急出口，保护激励视频 IAA 变现）
 * - 扭蛋单抽：50 金币（期望价值 ≈ 95.5 金币 = 1.91×，永远比直购划算）
 * - 扭蛋十连：450 金币（9 折 + 保底必出 1 颗 SSR 传说金蛋，消化囤积金币）
 */
export const UNIVERSAL_TOOL_COIN_COST = 50;
export const BOWL_TOOL_COIN_COST = UNIVERSAL_TOOL_COIN_COST;
export const DAILY_LIMITED_TOOL_COIN_COST = UNIVERSAL_TOOL_COIN_COST;
export const FRUIT_SLICE_TOOL_COIN_COST = UNIVERSAL_TOOL_COIN_COST;
export const MILK_TEA_TOOL_COIN_COST = UNIVERSAL_TOOL_COIN_COST;
export const BOWL_THIRD_PLATE_COIN_COST = 60;

export const GACHA_PULL_COST = 50;
export const GACHA_FIVE_PULL_COST = 235;
export const GACHA_TEN_PULL_COST = 450;
export const GACHA_PITY_THRESHOLD = 10;

/**
 * 计算主线闯关结算金币：
 * - 首通普通/爽快关：20 + 章节(每5关) × 4（20 ~ 45 金币）
 * - 首通难关 / Boss 关：保底 50 金币
 * - 复刷已通关关卡：5 金币
 * - 连胜加成：2 连胜起每多 1 连胜 +3 金币（上限 +12 金币）
 */
export function computeBowlClearCoinReward(
  input: BowlClearCoinRewardInput,
): BowlClearCoinRewardBreakdown {
  const level = Math.max(1, Math.floor(input.levelNumber || 1));
  const chapter = Math.floor((level - 1) / 5);
  const isHighChallenge = input.paceTag === 'hard' || input.paceTag === 'boss';

  let baseCoins: number;
  if (input.isFirstClear) {
    const chapterBase = Math.min(45, 20 + chapter * 4);
    baseCoins = isHighChallenge ? Math.max(50, chapterBase + 8) : chapterBase;
  } else {
    baseCoins = 5;
  }

  const streak = Math.max(1, Math.floor(input.clearStreak || 1));
  const streakBonusCoins = streak >= 2 ? Math.min(12, (streak - 1) * 3) : 0;

  return {
    baseCoins,
    streakBonusCoins,
    totalCoins: baseCoins + streakBonusCoins,
    isFirstClear: input.isFirstClear,
    clearStreak: streak,
  };
}

/**
 * 果切无尽结算金币阶梯（按「本局净增分」计算，并受每日 80 金币上限调控，根治无限印钞通胀）：
 * 300分起即有正反馈，12000净分封顶单局 80 币；满上限后仍可无限冲榜刷历史最高分！
 */
export const FRUIT_SLICE_COIN_TIERS: FruitSliceCoinTier[] = [
  { minScore: 12000, coins: 80, label: '鲜果至尊' },
  { minScore: 8000, coins: 65, label: '果切宗师' },
  { minScore: 5000, coins: 50, label: '异域大师' },
  { minScore: 3000, coins: 35, label: '熟练达人' },
  { minScore: 1500, coins: 20, label: '渐入佳境' },
  { minScore: 800, coins: 12, label: '小试牛刀' },
  { minScore: 300, coins: 5, label: '初试奖励' },
];

/**
 * 扭蛋工坊 v2 奖池（总权重 100）：
 * - R 翡翠蛋 (68%)：万能道具券 ×1 (42%)、万能道具券 ×1 + 4星光果徽 (26%)
 * - SR 星紫蛋 (22%)：万能道具券 ×2 + 6星光果徽 (14%)、随机 SR 跨玩法限定藏品 (8%)
 * - SSR 传说金蛋 (10%，10抽硬保底 & 十连必中≥1)：随机 SSR 跨玩法限定藏品 + 1券 (6%)、全能超级礼盒 3券+15星光果徽 (4%)
 */
export const GACHA_REWARD_POOL: GachaReward[] = [
  {
    id: 'r_ticket_1',
    rarity: 'R',
    label: '万能道具券 ×1',
    weight: 42,
    kind: 'universalTicket',
    count: 1,
  },
  {
    id: 'r_ticket_1_tokens_4',
    rarity: 'R',
    label: '万能道具券 ×1 + 星光果徽 ×4',
    weight: 26,
    kind: 'universalTicket',
    count: 1,
    starTokens: 4,
  },
  {
    id: 'sr_ticket_2_tokens_6',
    rarity: 'SR',
    label: '万能道具券 ×2 + 星光果徽 ×6',
    weight: 14,
    kind: 'universalTicket',
    count: 2,
    starTokens: 6,
  },
  {
    id: 'sr_cosmetic',
    rarity: 'SR',
    label: '典藏 SR 跨玩法装扮',
    weight: 8,
    isRare: true,
    kind: 'cosmeticRoll',
    cosmeticRarity: 'SR',
  },
  {
    id: 'ssr_cosmetic',
    rarity: 'SSR',
    label: '传说 SSR 跨玩法装扮',
    weight: 6,
    isRare: true,
    kind: 'cosmeticRoll',
    cosmeticRarity: 'SSR',
  },
  {
    id: 'ssr_super_bundle',
    rarity: 'SSR',
    label: '全能超级礼盒（3券 + 15果徽）',
    weight: 4,
    isRare: true,
    kind: 'superBundle',
    tickets: 3,
    starTokens: 15,
  },
];

export function fruitSliceCoinsForScore(score: number): FruitSliceCoinTier | null {
  const normalized = Math.max(0, Math.floor(Number(score) || 0));
  return FRUIT_SLICE_COIN_TIERS.find((tier) => normalized >= tier.minScore) ?? null;
}

export function nextFruitSliceCoinTier(score: number): FruitSliceCoinTier | null {
  const normalized = Math.max(0, Math.floor(Number(score) || 0));
  const ascending = FRUIT_SLICE_COIN_TIERS.slice().sort((a, b) => a.minScore - b.minScore);
  return ascending.find((tier) => normalized < tier.minScore) ?? null;
}
