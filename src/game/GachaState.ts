import {
  GACHA_PITY_THRESHOLD,
  GACHA_PULL_COST,
  GACHA_REWARD_POOL,
  type GachaReward,
} from '@/config/economy';
import { GACHA_STATE_KEY } from '@/config/CloudConfig';
import { PersistService } from '@/core/PersistService';
import { addFruitSliceTools, type FruitSliceInventoryToolKind } from '@/game/FruitSliceToolInventory';
import { addTools, type ToolKind } from '@/game/ToolInventory';
import { spendCoins } from '@/game/Wallet';

export interface GachaState {
  totalPulls: number;
  pullsSinceRare: number;
  lastRewardId: string;
  lastRewardAt: number;
}

export interface GachaPullResult {
  ok: boolean;
  reason?: 'notEnoughCoins';
  reward?: GachaReward;
  pityTriggered?: boolean;
  pullsUntilRare: number;
  balance: number;
  totalPulls: number;
}

const DEFAULT_STATE: GachaState = {
  totalPulls: 0,
  pullsSinceRare: 0,
  lastRewardId: '',
  lastRewardAt: 0,
};

export function getGachaPullsUntilRare(): number {
  const state = readGachaState();
  return Math.max(1, GACHA_PITY_THRESHOLD - state.pullsSinceRare);
}

export function pullGachaOnce(): GachaPullResult {
  const current = readGachaState();
  const spent = spendCoins(GACHA_PULL_COST);
  if (!spent.ok) {
    return {
      ok: false,
      reason: 'notEnoughCoins',
      pullsUntilRare: Math.max(1, GACHA_PITY_THRESHOLD - current.pullsSinceRare),
      balance: spent.state.coins,
      totalPulls: current.totalPulls,
    };
  }
  const forceRare = current.pullsSinceRare + 1 >= GACHA_PITY_THRESHOLD;
  const reward = rollGachaReward(forceRare);
  grantGachaReward(reward);
  const hitRare = Boolean(reward.isRare || reward.kind === 'bundle');
  const nextPullsSinceRare = hitRare ? 0 : current.pullsSinceRare + 1;
  const next: GachaState = {
    totalPulls: current.totalPulls + 1,
    pullsSinceRare: nextPullsSinceRare,
    lastRewardId: reward.id,
    lastRewardAt: Date.now(),
  };
  writeGachaState(next);
  return {
    ok: true,
    reward,
    pityTriggered: forceRare && hitRare,
    pullsUntilRare: Math.max(1, GACHA_PITY_THRESHOLD - nextPullsSinceRare),
    balance: spent.state.coins,
    totalPulls: next.totalPulls,
  };
}

export function readGachaState(): GachaState {
  return normalizeState(PersistService.readJSON<Partial<GachaState>>(GACHA_STATE_KEY) || DEFAULT_STATE);
}

function writeGachaState(next: GachaState): void {
  PersistService.writeJSON(GACHA_STATE_KEY, normalizeState(next));
}

function rollGachaReward(forceRare = false): GachaReward {
  const candidates = forceRare
    ? GACHA_REWARD_POOL.filter((reward) => reward.isRare || reward.kind === 'bundle')
    : GACHA_REWARD_POOL;
  const pool = candidates.length > 0 ? candidates : GACHA_REWARD_POOL;
  const totalWeight = pool.reduce((sum, reward) => sum + Math.max(0, reward.weight), 0);
  let ticket = Math.random() * Math.max(1, totalWeight);
  for (const reward of pool) {
    ticket -= Math.max(0, reward.weight);
    if (ticket <= 0) {
      return reward;
    }
  }
  return pool[pool.length - 1]!;
}

function grantGachaReward(reward: GachaReward): void {
  const bowlToolCounts: Partial<Record<ToolKind, number>> = {};
  const fruitSliceToolCounts: Partial<Record<FruitSliceInventoryToolKind, number>> = {};
  const addBowlToolReward = (tool: ToolKind, count: number): void => {
    bowlToolCounts[tool] = (bowlToolCounts[tool] ?? 0) + count;
  };
  const addFruitSliceToolReward = (tool: FruitSliceInventoryToolKind, count: number): void => {
    fruitSliceToolCounts[tool] = (fruitSliceToolCounts[tool] ?? 0) + count;
  };

  if (reward.kind === 'bowlTool') {
    addBowlToolReward(reward.tool, reward.count);
    addTools(bowlToolCounts);
    return;
  }
  if (reward.kind === 'fruitSliceTool') {
    addFruitSliceToolReward(reward.tool, reward.count);
    addFruitSliceTools(fruitSliceToolCounts);
    return;
  }
  for (const item of reward.rewards) {
    if (item.kind === 'bowlTool') {
      addBowlToolReward(item.tool, item.count);
    } else if (item.kind === 'fruitSliceTool') {
      addFruitSliceToolReward(item.tool, item.count);
    } else {
      const unexpected: never = item;
      console.warn('[GachaState] unknown bundle reward item', unexpected);
    }
  }
  addTools(bowlToolCounts);
  addFruitSliceTools(fruitSliceToolCounts);
}

function normalizeState(input: Partial<GachaState>): GachaState {
  return {
    totalPulls: normalizeCount(input.totalPulls),
    pullsSinceRare: Math.min(GACHA_PITY_THRESHOLD - 1, normalizeCount(input.pullsSinceRare)),
    lastRewardId: typeof input.lastRewardId === 'string' ? input.lastRewardId : '',
    lastRewardAt: normalizeCount(input.lastRewardAt),
  };
}

function normalizeCount(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) {
    return 0;
  }
  return Math.floor(n);
}
