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

export type GachaReward =
  | {
      id: string;
      label: string;
      weight: number;
      isRare?: boolean;
      kind: 'bowlTool';
      tool: 'addDish' | 'remove' | 'shuffle';
      count: number;
    }
  | {
      id: string;
      label: string;
      weight: number;
      isRare?: boolean;
      kind: 'fruitSliceTool';
      tool: 'eliminate' | 'shuffle';
      count: number;
    }
  | {
      id: string;
      label: string;
      weight: number;
      isRare?: boolean;
      kind: 'bundle';
      rewards: Array<
        | { kind: 'bowlTool'; tool: 'addDish' | 'remove' | 'shuffle'; count: number }
        | { kind: 'fruitSliceTool'; tool: 'eliminate' | 'shuffle'; count: number }
      >;
    };

export const DAILY_FIRST_FRUIT_SLICE_COINS = 8;
export const DAILY_FIRST_FRUIT_SLICE_MIN_SCORE = 0;
export const GAME_CLUB_DAILY_POST_COINS = 50;
export const GACHA_PULL_COST = 20;
export const GACHA_FIVE_PULL_COST = 90;
export const GACHA_PITY_THRESHOLD = 10;

/** 主线闯关局内金币消耗定价 */
export const BOWL_TOOL_COIN_COST = 12;
export const BOWL_THIRD_PLATE_COIN_COST = 15;

/**
 * 计算主线闯关结算金币：
 * - 首通普通/爽快关：15 + 章节(每5关) × 5（15 ~ 50 金币）
 * - 首通难关 / Boss 关：保底 50 金币（高章节取更高值）
 * - 复刷已通关关卡：普通 5 金币，难关/Boss 8 金币
 * - 连胜加成：2 连胜起每多 1 连胜 +3 金币（上限 +15 金币）
 */
export function computeBowlClearCoinReward(
  input: BowlClearCoinRewardInput,
): BowlClearCoinRewardBreakdown {
  const level = Math.max(1, Math.floor(input.levelNumber || 1));
  const chapter = Math.floor((level - 1) / 5);
  const isHighChallenge = input.paceTag === 'hard' || input.paceTag === 'boss';

  let baseCoins: number;
  if (input.isFirstClear) {
    const chapterBase = 15 + chapter * 5;
    baseCoins = isHighChallenge ? Math.max(50, chapterBase + 10) : chapterBase;
  } else {
    baseCoins = isHighChallenge ? 8 : 5;
  }

  const streak = Math.max(1, Math.floor(input.clearStreak || 1));
  const streakBonusCoins = streak >= 2 ? Math.min(15, (streak - 1) * 3) : 0;

  return {
    baseCoins,
    streakBonusCoins,
    totalCoins: baseCoins + streakBonusCoins,
    isFirstClear: input.isFirstClear,
    clearStreak: streak,
  };
}

/** 果切结算金币：大幅改善新手低分段正反馈，300 分起即可获得金币，2000 分抽一发扭蛋 */
export const FRUIT_SLICE_COIN_TIERS: FruitSliceCoinTier[] = [
  { minScore: 15000, coins: 160, label: '羊角至尊' },
  { minScore: 14000, coins: 148, label: '莲雾臻客' },
  { minScore: 13000, coins: 136, label: '山楂达人' },
  { minScore: 12000, coins: 125, label: '杏香宗师' },
  { minScore: 11000, coins: 115, label: '清梨大师' },
  { minScore: 10000, coins: 105, label: '传奇果切' },
  { minScore: 9000, coins: 95, label: '番香宗师' },
  { minScore: 8000, coins: 85, label: '木瓜大师' },
  { minScore: 7000, coins: 75, label: '红晶达人' },
  { minScore: 6000, coins: 65, label: '绿野高手' },
  { minScore: 5000, coins: 55, label: '异域宗师' },
  { minScore: 4000, coins: 45, label: '龙果过关' },
  { minScore: 3500, coins: 38, label: '高分冲刺' },
  { minScore: 3000, coins: 32, label: '熟练挑战' },
  { minScore: 2500, coins: 26, label: '进阶挑战' },
  { minScore: 2000, coins: 20, label: '稳定发挥' },
  { minScore: 1500, coins: 15, label: '渐入佳境' },
  { minScore: 1000, coins: 11, label: '入门奖励' },
  { minScore: 600, coins: 8, label: '小试牛刀' },
  { minScore: 300, coins: 5, label: '初试奖励' },
];

/** 扭蛋奖池：提高主线闯关道具占比，加入大礼包保底标记（isRare） */
export const GACHA_REWARD_POOL: GachaReward[] = [
  { id: 'bowl_remove_1', label: '移除道具 x1', weight: 25, kind: 'bowlTool', tool: 'remove', count: 1 },
  { id: 'bowl_shuffle_1', label: '打乱道具 x1', weight: 22, kind: 'bowlTool', tool: 'shuffle', count: 1 },
  { id: 'bowl_add_dish_1', label: '加菜碟道具 x1', weight: 19, kind: 'bowlTool', tool: 'addDish', count: 1 },
  { id: 'fruit_eliminate_1', label: '消除道具 x1', weight: 9, kind: 'fruitSliceTool', tool: 'eliminate', count: 1 },
  { id: 'fruit_shuffle_1', label: '打乱道具 x1', weight: 8, kind: 'fruitSliceTool', tool: 'shuffle', count: 1 },
  {
    id: 'bowl_small_bundle',
    label: '闯关超值礼包',
    weight: 11,
    isRare: true,
    kind: 'bundle',
    rewards: [
      { kind: 'bowlTool', tool: 'remove', count: 1 },
      { kind: 'bowlTool', tool: 'shuffle', count: 1 },
      { kind: 'bowlTool', tool: 'addDish', count: 1 },
    ],
  },
  {
    id: 'fruit_small_bundle',
    label: '全能豪华大礼包',
    weight: 6,
    isRare: true,
    kind: 'bundle',
    rewards: [
      { kind: 'bowlTool', tool: 'remove', count: 1 },
      { kind: 'bowlTool', tool: 'shuffle', count: 1 },
      { kind: 'fruitSliceTool', tool: 'eliminate', count: 1 },
      { kind: 'fruitSliceTool', tool: 'shuffle', count: 1 },
    ],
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
