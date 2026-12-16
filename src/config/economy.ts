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
      kind: 'cosmeticShard';
      cosmeticRarity: 'SR' | 'SSR';
      shardCount: number;
      starTokens?: number;
    }
  | {
      id: string;
      rarity: GachaRarity;
      label: string;
      weight: number;
      isRare?: boolean;
      kind: 'starTokens';
      count: number;
    }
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

export const DAILY_FIRST_FRUIT_SLICE_COINS = 15;
export const DAILY_FIRST_FRUIT_SLICE_STAR_TOKENS = 3;
export const DAILY_FIRST_FRUIT_SLICE_MIN_SCORE = 0;
export const FRUIT_SLICE_DAILY_COIN_CAP = 80;
export const GAME_CLUB_DAILY_POST_COINS = 50;

/**
 * 全游统一货币分层（经 60 天三画像 IAA 仿真验证）：
 * - 金币主循环严格锚定「扭蛋抽碎片/欧皇整件 + 每日轮换碎片店 + 手账补挑 + 果茶拓格」；
 * - 局内急救道具与额外订单盘统一走「万能道具券 / 激励视频」，彻底切断金币绕过广告的变现漏口；
 * - 扭蛋单抽 60 金币 / 十连 540 金币（9 折 + 10 抽硬保底 SSR），搭配碎片合成与每日轮换店实现高频抽卡爽感 + 44–90 天健康长尾。
 */
export const UNIVERSAL_TOOL_COIN_COST = 50;
export const BOWL_TOOL_COIN_COST = UNIVERSAL_TOOL_COIN_COST;
export const DAILY_LIMITED_TOOL_COIN_COST = UNIVERSAL_TOOL_COIN_COST;
export const FRUIT_SLICE_TOOL_COIN_COST = UNIVERSAL_TOOL_COIN_COST;
export const MILK_TEA_TOOL_COIN_COST = UNIVERSAL_TOOL_COIN_COST;
export const BOWL_THIRD_PLATE_COIN_COST = 60;

export const GACHA_PULL_COST = 60;
export const GACHA_FIVE_PULL_COST = 285;
export const GACHA_TEN_PULL_COST = 540;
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
 * 扭蛋工坊 v4 奖池（总权重 100 · 「碎片为主 + 6.5% 欧皇整件直出」，经 60 天三画像仿真验证）：
 * - R 翡翠蛋 (56%)：SR碎片×1+4果徽 (24%)、SR碎片×2+2果徽 (14%)、星光果徽×8 (10%)、万能券×1+2果徽 (8%)
 * - SR 星紫蛋 (34%)：SR碎片×3 (16%)、SSR碎片×2 (10%)、欧皇直出整件 SR (4%)、万能券×1+8果徽 (4%)
 * - SSR 传说金蛋 (10%，10抽硬保底 & 十连必中≥1)：SSR碎片×5 (6%)、欧皇直出整件 SSR (2.5%)、星光珍藏盒 30果徽+1券 (1.5%)
 */
export const GACHA_REWARD_POOL: GachaReward[] = [
  {
    id: 'r_sr_shard_1',
    rarity: 'R',
    label: '典藏 SR 碎片 ×1 + 4果徽',
    weight: 24,
    kind: 'cosmeticShard',
    cosmeticRarity: 'SR',
    shardCount: 1,
    starTokens: 4,
  },
  {
    id: 'r_sr_shard_2',
    rarity: 'R',
    label: '典藏 SR 碎片 ×2 + 2果徽',
    weight: 14,
    kind: 'cosmeticShard',
    cosmeticRarity: 'SR',
    shardCount: 2,
    starTokens: 2,
  },
  {
    id: 'r_tokens_8',
    rarity: 'R',
    label: '星光果徽 ×8',
    weight: 10,
    kind: 'starTokens',
    count: 8,
  },
  {
    id: 'r_ticket_1',
    rarity: 'R',
    label: '万能道具券 ×1 + 2果徽',
    weight: 8,
    kind: 'universalTicket',
    count: 1,
    starTokens: 2,
  },
  {
    id: 'sr_shard_3',
    rarity: 'SR',
    label: '典藏 SR 碎片 ×3',
    weight: 16,
    kind: 'cosmeticShard',
    cosmeticRarity: 'SR',
    shardCount: 3,
  },
  {
    id: 'sr_ssr_shard_2',
    rarity: 'SR',
    label: '传说 SSR 碎片 ×2',
    weight: 10,
    kind: 'cosmeticShard',
    cosmeticRarity: 'SSR',
    shardCount: 2,
  },
  {
    id: 'sr_cosmetic',
    rarity: 'SR',
    label: '欧皇直出 · SR 整件装扮',
    weight: 4,
    isRare: true,
    kind: 'cosmeticRoll',
    cosmeticRarity: 'SR',
  },
  {
    id: 'sr_ticket_1_tokens_8',
    rarity: 'SR',
    label: '万能道具券 ×1 + 8果徽',
    weight: 4,
    kind: 'universalTicket',
    count: 1,
    starTokens: 8,
  },
  {
    id: 'ssr_shard_5',
    rarity: 'SSR',
    label: '传说 SSR 碎片 ×5',
    weight: 6,
    isRare: true,
    kind: 'cosmeticShard',
    cosmeticRarity: 'SSR',
    shardCount: 5,
  },
  {
    id: 'ssr_cosmetic',
    rarity: 'SSR',
    label: '欧皇直出 · SSR 传说整件',
    weight: 2.5,
    isRare: true,
    kind: 'cosmeticRoll',
    cosmeticRarity: 'SSR',
  },
  {
    id: 'ssr_super_bundle',
    rarity: 'SSR',
    label: '星光珍藏礼盒（30果徽 + 1券）',
    weight: 1.5,
    isRare: true,
    kind: 'superBundle',
    tickets: 1,
    starTokens: 30,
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
