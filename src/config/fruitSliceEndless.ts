import type { FruitId } from '@/config/fruits';

export interface FruitSliceStage {
  minScore: number;
  fruitIds: FruitId[];
  bonus: number;
  label: string;
}

export interface FruitSlicePhysicsConfig {
  fruitCount: number;
  minRadius: number;
  maxRadius: number;
  gravity: number;
  maxFallSpeed: number;
  bounce: number;
  supportScanRadius: number;
  pipeCapacity: number;
}

export const FRUIT_SLICE_BASE_SCORE = 10;
export const FRUIT_SLICE_UNLOCKED_BONUS = 5;
export const FRUIT_SLICE_COMBO_WINDOW_MS = 2100;
export const FRUIT_SLICE_COMBO_BONUS_STEP = 3;
export const FRUIT_SLICE_COMBO_BONUS_MAX = 15;

/** 场上同时活跃的水果种类上限：随阶段轮替旧果，平滑控制在 10 种以内保持节奏与可解性 */
export const FRUIT_SLICE_MAX_ACTIVE_TYPES = 10;

export const FRUIT_SLICE_MILESTONES = [
  300,
  600,
  1000,
  1500,
  2000,
  2500,
  3000,
  3500,
  4000,
  5000,
  6000,
  7000,
  8000,
  9000,
  10000,
  11000,
  12000,
  13000,
  14000,
  15000,
] as const;

export const FRUIT_SLICE_PHYSICS: FruitSlicePhysicsConfig = {
  fruitCount: 56,
  minRadius: 36,
  maxRadius: 41,
  gravity: 2480,
  maxFallSpeed: 1820,
  bounce: 0.16,
  supportScanRadius: 150,
  pipeCapacity: 8,
};

export const FRUIT_SLICE_STAGES: FruitSliceStage[] = [
  {
    minScore: 0,
    fruitIds: ['blueberry', 'lemon', 'orange', 'strawberry', 'apple', 'banana'],
    bonus: 0,
    label: '鲜果开局',
  },
  {
    minScore: 300,
    fruitIds: ['grape'],
    bonus: 0,
    label: '果香升级',
  },
  {
    minScore: 500,
    fruitIds: ['kiwi'],
    bonus: 0,
    label: '果香升级',
  },
  {
    minScore: 700,
    fruitIds: ['cucumber'],
    bonus: 0,
    label: '果香升级',
  },
  {
    minScore: 900,
    fruitIds: ['peach'],
    bonus: 2,
    label: '果香升级',
  },
  {
    minScore: 1000,
    fruitIds: ['pineapple'],
    bonus: 2,
    label: '热带加码',
  },
  {
    minScore: 1250,
    fruitIds: ['mango'],
    bonus: 2,
    label: '热带加码',
  },
  {
    minScore: 1500,
    fruitIds: ['watermelon'],
    bonus: 2,
    label: '清甜果园',
  },
  {
    minScore: 1750,
    fruitIds: ['mandarin'],
    bonus: 2,
    label: '清甜果园',
  },
  {
    minScore: 2000,
    fruitIds: ['cantaloupe'],
    bonus: 2,
    label: '瓜香满园',
  },
  {
    minScore: 2250,
    fruitIds: ['honeydew'],
    bonus: 2,
    label: '瓜香满园',
  },
  {
    minScore: 2500,
    fruitIds: ['young_coconut'],
    bonus: 4,
    label: '岭南丰收',
  },
  {
    minScore: 2670,
    fruitIds: ['lychee'],
    bonus: 4,
    label: '岭南丰收',
  },
  {
    minScore: 2840,
    fruitIds: ['bayberry'],
    bonus: 4,
    label: '岭南丰收',
  },
  {
    minScore: 3000,
    fruitIds: ['passionfruit'],
    bonus: 4,
    label: '酸甜冲刺',
  },
  {
    minScore: 3250,
    fruitIds: ['grapefruit'],
    bonus: 4,
    label: '酸甜冲刺',
  },
  {
    minScore: 3500,
    fruitIds: ['starfruit'],
    bonus: 6,
    label: '星果长廊',
  },
  {
    minScore: 3750,
    fruitIds: ['durian'],
    bonus: 8,
    label: '星果长廊',
  },
  {
    minScore: 4000,
    fruitIds: ['dragonfruit'],
    bonus: 8,
    label: '火龙惊喜',
  },
  {
    minScore: 5000,
    fruitIds: ['mangosteen'],
    bonus: 10,
    label: '紫果秘境',
  },
  {
    minScore: 6000,
    fruitIds: ['avocado'],
    bonus: 10,
    label: '绿野新味',
  },
  {
    minScore: 7000,
    fruitIds: ['pomegranate'],
    bonus: 12,
    label: '红晶满枝',
  },
  {
    minScore: 8000,
    fruitIds: ['papaya'],
    bonus: 12,
    label: '热带深远',
  },
  {
    minScore: 9000,
    fruitIds: ['guava'],
    bonus: 14,
    label: '番香愈浓',
  },
  {
    minScore: 10000,
    fruitIds: ['fig'],
    bonus: 16,
    label: '奇园终章',
  },
  {
    minScore: 11000,
    fruitIds: ['pear'],
    bonus: 18,
    label: '清梨入园',
  },
  {
    minScore: 12000,
    fruitIds: ['apricot'],
    bonus: 18,
    label: '杏染芳华',
  },
  {
    minScore: 13000,
    fruitIds: ['hawthorn'],
    bonus: 20,
    label: '山楂红宴',
  },
  {
    minScore: 14000,
    fruitIds: ['wax_apple'],
    bonus: 20,
    label: '莲雾清泉',
  },
  {
    minScore: 15000,
    fruitIds: ['yangjiaomi_melon'],
    bonus: 22,
    label: '羊角天国',
  },
];

export function getFruitSliceStageIndex(score: number): number {
  let out = 0;
  for (let i = 0; i < FRUIT_SLICE_STAGES.length; i += 1) {
    if (score >= FRUIT_SLICE_STAGES[i]!.minScore) {
      out = i;
    }
  }
  return out;
}

export function getFruitSliceActiveFruitIds(score: number): FruitId[] {
  const stageIndex = getFruitSliceStageIndex(score);
  const all = Array.from(
    new Set(FRUIT_SLICE_STAGES.slice(0, stageIndex + 1).flatMap((stage) => stage.fruitIds)),
  );
  if (all.length <= FRUIT_SLICE_MAX_ACTIVE_TYPES) {
    return all;
  }
  // 保留最近阶段新解锁的水果，再搭配早期高辨识度经典水果，将同场种类锁定在上限内
  const recentCount = Math.min(all.length, Math.max(6, FRUIT_SLICE_MAX_ACTIVE_TYPES - 4));
  const recent = all.slice(-recentCount);
  const anchors = all.slice(0, FRUIT_SLICE_MAX_ACTIVE_TYPES - recent.length);
  return [...anchors, ...recent];
}

export function getFruitSliceStageBonus(fruitId: FruitId, score: number): number {
  const stageIndex = getFruitSliceStageIndex(score);
  for (let i = stageIndex; i >= 0; i -= 1) {
    const stage = FRUIT_SLICE_STAGES[i]!;
    if (stage.fruitIds.includes(fruitId)) {
      return stage.bonus;
    }
  }
  return 0;
}
