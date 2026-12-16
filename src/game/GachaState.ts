import {
  GACHA_PITY_THRESHOLD,
  GACHA_PULL_COST,
  GACHA_REWARD_POOL,
  GACHA_TEN_PULL_COST,
  type GachaRarity,
  type GachaReward,
} from '@/config/economy';
import { GACHA_STATE_KEY } from '@/config/CloudConfig';
import { getRequiredShardsForNextStage, SR_COSMETICS, SSR_COSMETICS, type CosmeticDef } from '@/config/cosmetics';
import { PersistService } from '@/core/PersistService';
import {
  addStarTokens,
  grantCosmeticFromGacha,
  grantCosmeticShardsFromGacha,
  type CosmeticGrantResult,
} from '@/game/CosmeticCollectionState';
import { addUniversalToolTickets } from '@/game/UniversalToolTickets';
import { addCoins, getCoinBalance, spendCoins } from '@/game/Wallet';

export const GACHA_DAILY_FREE_AD_PULL_CAP = 2;
export const GACHA_DAILY_AD_COIN_GRANT_CAP = 3;
export const GACHA_AD_COIN_GRANT_AMOUNT = 60;

export interface GachaState {
  totalPulls: number;
  pullsSinceRare: number;
  lastRewardId: string;
  lastRewardAt: number;
  dailyAdDate?: string;
  dailyFreeAdPullsUsed?: number;
  dailyAdCoinGrantsUsed?: number;
}

export interface GachaDailyAdStatus {
  readonly dateKey: string;
  readonly freePullsUsed: number;
  readonly freePullsRemaining: number;
  readonly freePullCap: number;
  readonly coinGrantsUsed: number;
  readonly coinGrantsRemaining: number;
  readonly coinGrantCap: number;
  readonly coinGrantAmount: number;
}

export interface GachaAdCoinGrantResult {
  readonly ok: boolean;
  readonly coinsGranted: number;
  readonly balance: number;
  readonly remaining: number;
}

export interface GachaResolvedDrop {
  readonly rewardId: string;
  readonly rarity: GachaRarity;
  readonly label: string;
  readonly ticketsGranted: number;
  readonly starTokensGranted: number;
  readonly cosmetic?: CosmeticDef;
  readonly cosmeticGrant?: CosmeticGrantResult;
  readonly shardCosmetic?: CosmeticDef;
  readonly shardCountGranted?: number;
  readonly shardProgressAfter?: number;
  readonly shardRequired?: number;
  readonly readyToSynthesize?: boolean;
  readonly readyToStarUp?: boolean;
  readonly isSuperBundle?: boolean;
  readonly isPureStarTokens?: boolean;
  readonly pityTriggered: boolean;
  /** SSR 金蛋是否触发「紫变金」惊喜假动作反转 */
  readonly fakeOut: boolean;
}

export interface GachaPullResult {
  ok: boolean;
  reason?: 'notEnoughCoins' | 'dailyFreeAdLimitReached';
  reward?: GachaReward;
  drop?: GachaResolvedDrop;
  pityTriggered?: boolean;
  pullsUntilRare: number;
  balance: number;
  totalPulls: number;
}

export interface GachaBatchPullResult {
  ok: boolean;
  reason?: 'notEnoughCoins';
  drops: GachaResolvedDrop[];
  totalTicketsGranted: number;
  totalStarTokensGranted: number;
  newCosmetics: CosmeticDef[];
  highestRarity: GachaRarity;
  hasFakeOut: boolean;
  pullsUntilRare: number;
  balance: number;
  totalPulls: number;
}

const DEFAULT_STATE: GachaState = {
  totalPulls: 0,
  pullsSinceRare: 0,
  lastRewardId: '',
  lastRewardAt: 0,
  dailyAdDate: '',
  dailyFreeAdPullsUsed: 0,
  dailyAdCoinGrantsUsed: 0,
};

function formatGachaDateKey(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getGachaDailyAdStatus(now: Date = new Date()): GachaDailyAdStatus {
  const today = formatGachaDateKey(now);
  const state = readGachaState();
  const sameDay = state.dailyAdDate === today;
  const freePullsUsed = sameDay ? Math.min(GACHA_DAILY_FREE_AD_PULL_CAP, normalizeCount(state.dailyFreeAdPullsUsed)) : 0;
  const coinGrantsUsed = sameDay
    ? Math.min(GACHA_DAILY_AD_COIN_GRANT_CAP, normalizeCount(state.dailyAdCoinGrantsUsed))
    : 0;
  return {
    dateKey: today,
    freePullsUsed,
    freePullsRemaining: Math.max(0, GACHA_DAILY_FREE_AD_PULL_CAP - freePullsUsed),
    freePullCap: GACHA_DAILY_FREE_AD_PULL_CAP,
    coinGrantsUsed,
    coinGrantsRemaining: Math.max(0, GACHA_DAILY_AD_COIN_GRANT_CAP - coinGrantsUsed),
    coinGrantCap: GACHA_DAILY_AD_COIN_GRANT_CAP,
    coinGrantAmount: GACHA_AD_COIN_GRANT_AMOUNT,
  };
}

/** 看广告每日免费单抽（每日限 2 次，与付费抽共享 10 抽 SSR 硬保底！） */
export function pullGachaOnceByAd(now: Date = new Date()): GachaPullResult {
  const status = getGachaDailyAdStatus(now);
  const current = readGachaState();
  if (status.freePullsRemaining <= 0) {
    return {
      ok: false,
      reason: 'dailyFreeAdLimitReached',
      pullsUntilRare: Math.max(1, GACHA_PITY_THRESHOLD - current.pullsSinceRare),
      balance: getCoinBalance(),
      totalPulls: current.totalPulls,
    };
  }
  const forceSSR = current.pullsSinceRare + 1 >= GACHA_PITY_THRESHOLD;
  const { reward, drop } = executeSingleRoll(forceSSR, current.totalPulls + 1);
  const hitSSR = drop.rarity === 'SSR';
  const nextPullsSinceRare = hitSSR ? 0 : current.pullsSinceRare + 1;
  const next: GachaState = {
    ...current,
    totalPulls: current.totalPulls + 1,
    pullsSinceRare: nextPullsSinceRare,
    lastRewardId: drop.rewardId,
    lastRewardAt: Date.now(),
    dailyAdDate: status.dateKey,
    dailyFreeAdPullsUsed: status.freePullsUsed + 1,
    dailyAdCoinGrantsUsed: status.coinGrantsUsed,
  };
  writeGachaState(next);
  return {
    ok: true,
    reward,
    drop,
    pityTriggered: drop.pityTriggered,
    pullsUntilRare: Math.max(1, GACHA_PITY_THRESHOLD - nextPullsSinceRare),
    balance: getCoinBalance(),
    totalPulls: next.totalPulls,
  };
}

/** 金币不足一键看广告补给 60 金币（恰好够单抽 1 次，每日限 3 次） */
export function claimGachaAdCoinGrant(now: Date = new Date()): GachaAdCoinGrantResult {
  const status = getGachaDailyAdStatus(now);
  if (status.coinGrantsRemaining <= 0) {
    return {
      ok: false,
      coinsGranted: 0,
      balance: getCoinBalance(),
      remaining: 0,
    };
  }
  const current = readGachaState();
  const nextUsed = status.coinGrantsUsed + 1;
  writeGachaState({
    ...current,
    dailyAdDate: status.dateKey,
    dailyFreeAdPullsUsed: status.freePullsUsed,
    dailyAdCoinGrantsUsed: nextUsed,
  });
  const wallet = addCoins(GACHA_AD_COIN_GRANT_AMOUNT);
  return {
    ok: true,
    coinsGranted: GACHA_AD_COIN_GRANT_AMOUNT,
    balance: wallet.coins,
    remaining: Math.max(0, GACHA_DAILY_AD_COIN_GRANT_CAP - nextUsed),
  };
}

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
  const forceSSR = current.pullsSinceRare + 1 >= GACHA_PITY_THRESHOLD;
  const { reward, drop } = executeSingleRoll(forceSSR, current.totalPulls + 1);
  const hitSSR = drop.rarity === 'SSR';
  const nextPullsSinceRare = hitSSR ? 0 : current.pullsSinceRare + 1;
  const next: GachaState = {
    ...current,
    totalPulls: current.totalPulls + 1,
    pullsSinceRare: nextPullsSinceRare,
    lastRewardId: drop.rewardId,
    lastRewardAt: Date.now(),
  };
  writeGachaState(next);
  return {
    ok: true,
    reward,
    drop,
    pityTriggered: drop.pityTriggered,
    pullsUntilRare: Math.max(1, GACHA_PITY_THRESHOLD - nextPullsSinceRare),
    balance: spent.state.coins,
    totalPulls: next.totalPulls,
  };
}

/** 十连抽（540 金币，9 折优惠 + 保底必出 ≥1 颗 SSR 传说金蛋！） */
export function pullGachaTen(): GachaBatchPullResult {
  const current = readGachaState();
  const spent = spendCoins(GACHA_TEN_PULL_COST);
  if (!spent.ok) {
    return {
      ok: false,
      reason: 'notEnoughCoins',
      drops: [],
      totalTicketsGranted: 0,
      totalStarTokensGranted: 0,
      newCosmetics: [],
      highestRarity: 'R',
      hasFakeOut: false,
      pullsUntilRare: Math.max(1, GACHA_PITY_THRESHOLD - current.pullsSinceRare),
      balance: spent.state.coins,
      totalPulls: current.totalPulls,
    };
  }

  let pullsSinceRare = current.pullsSinceRare;
  let totalPulls = current.totalPulls;
  let hitSSRInBatch = false;
  const drops: GachaResolvedDrop[] = [];
  let totalTicketsGranted = 0;
  let totalStarTokensGranted = 0;
  const newCosmetics: CosmeticDef[] = [];

  for (let i = 0; i < 10; i += 1) {
    const forceSSR =
      pullsSinceRare + 1 >= GACHA_PITY_THRESHOLD
      || (i === 9 && !hitSSRInBatch);
    totalPulls += 1;
    const { drop } = executeSingleRoll(forceSSR, totalPulls);
    drops.push(drop);
    totalTicketsGranted += drop.ticketsGranted;
    totalStarTokensGranted += drop.starTokensGranted;
    if (drop.cosmetic && drop.cosmeticGrant?.isNew) {
      newCosmetics.push(drop.cosmetic);
    }
    if (drop.rarity === 'SSR') {
      pullsSinceRare = 0;
      hitSSRInBatch = true;
    } else {
      pullsSinceRare += 1;
    }
  }

  // 若同一轮十连中先抽到某藏品碎片、后又直出该藏品整件解锁 1★，统一刷新前序碎片卡的目标门槛为 2★（避免显示过期「可合成 10/10」）
  const newlyUnlockedIds = new Set<string>(newCosmetics.map((c) => c.id));
  if (newlyUnlockedIds.size > 0) {
    for (let i = 0; i < drops.length; i += 1) {
      const d = drops[i]!;
      if (d.shardCosmetic && newlyUnlockedIds.has(d.shardCosmetic.id)) {
        const nextReq = getRequiredShardsForNextStage(d.shardCosmetic.rarity, 1);
        const curShards = d.shardProgressAfter ?? 0;
        drops[i] = {
          ...d,
          shardRequired: nextReq,
          readyToSynthesize: false,
          readyToStarUp: nextReq > 0 && curShards >= nextReq,
        };
      }
    }
  }

  const next: GachaState = {
    ...current,
    totalPulls,
    pullsSinceRare,
    lastRewardId: drops[drops.length - 1]?.rewardId ?? current.lastRewardId,
    lastRewardAt: Date.now(),
  };
  writeGachaState(next);

  const highestRarity: GachaRarity = drops.some((d) => d.rarity === 'SSR')
    ? 'SSR'
    : drops.some((d) => d.rarity === 'SR')
      ? 'SR'
      : 'R';

  return {
    ok: true,
    drops,
    totalTicketsGranted,
    totalStarTokensGranted,
    newCosmetics,
    highestRarity,
    hasFakeOut: drops.some((d) => d.fakeOut),
    pullsUntilRare: Math.max(1, GACHA_PITY_THRESHOLD - pullsSinceRare),
    balance: spent.state.coins,
    totalPulls,
  };
}

export function readGachaState(): GachaState {
  return normalizeState(PersistService.readJSON<Partial<GachaState>>(GACHA_STATE_KEY) || DEFAULT_STATE);
}

function writeGachaState(next: GachaState): void {
  PersistService.writeJSON(GACHA_STATE_KEY, normalizeState(next));
}

function executeSingleRoll(
  forceSSR: boolean,
  pullSeq: number,
): { reward: GachaReward; drop: GachaResolvedDrop } {
  const candidates = forceSSR
    ? GACHA_REWARD_POOL.filter((r) => r.rarity === 'SSR')
    : GACHA_REWARD_POOL;
  const pool = candidates.length > 0 ? candidates : GACHA_REWARD_POOL;
  const totalWeight = pool.reduce((sum, reward) => sum + Math.max(0, reward.weight), 0);
  let ticket = Math.random() * Math.max(1, totalWeight);
  let chosen = pool[pool.length - 1]!;
  for (const reward of pool) {
    ticket -= Math.max(0, reward.weight);
    if (ticket <= 0) {
      chosen = reward;
      break;
    }
  }

  if (chosen.kind === 'cosmeticShard') {
    const list = chosen.cosmeticRarity === 'SSR' ? SSR_COSMETICS : SR_COSMETICS;
    const picked = list[Math.floor(Math.random() * list.length)]!;
    const grant = grantCosmeticShardsFromGacha(picked.id, chosen.shardCount);
    const bonusTokens = Math.max(0, chosen.starTokens ?? 0);
    if (bonusTokens > 0) addStarTokens(bonusTokens);
    const totalTokens = bonusTokens + (grant?.overflowStarTokens ?? 0);
    const isSSRDrop = chosen.rarity === 'SSR';
    const label = grant && grant.shardsAdded > 0
      ? `${picked.name}碎片 ×${grant.shardsAdded}`
      : `${picked.name}（满星转果徽 +${grant?.overflowStarTokens ?? 0}）`;
    return {
      reward: chosen,
      drop: {
        rewardId: `${chosen.id}:${picked.id}`,
        rarity: chosen.rarity,
        label,
        ticketsGranted: 0,
        starTokensGranted: totalTokens,
        shardCosmetic: picked,
        shardCountGranted: grant?.shardsAdded ?? 0,
        shardProgressAfter: grant?.shardsAfter ?? 0,
        shardRequired: grant?.requiredShards ?? 0,
        readyToSynthesize: Boolean(grant?.readyToSynthesize),
        readyToStarUp: Boolean(grant?.readyToStarUp),
        pityTriggered: forceSSR && isSSRDrop,
        fakeOut: isSSRDrop && pullSeq % 2 === 1,
      },
    };
  }

  if (chosen.kind === 'starTokens') {
    const starTokensGranted = Math.max(1, chosen.count);
    addStarTokens(starTokensGranted);
    return {
      reward: chosen,
      drop: {
        rewardId: chosen.id,
        rarity: chosen.rarity,
        label: chosen.label,
        ticketsGranted: 0,
        starTokensGranted,
        isPureStarTokens: true,
        pityTriggered: false,
        fakeOut: false,
      },
    };
  }

  if (chosen.kind === 'universalTicket') {
    const ticketsGranted = Math.max(1, chosen.count);
    const starTokensGranted = Math.max(0, chosen.starTokens ?? 0);
    addUniversalToolTickets(ticketsGranted);
    if (starTokensGranted > 0) addStarTokens(starTokensGranted);
    return {
      reward: chosen,
      drop: {
        rewardId: chosen.id,
        rarity: chosen.rarity,
        label: chosen.label,
        ticketsGranted,
        starTokensGranted,
        pityTriggered: false,
        fakeOut: false,
      },
    };
  }

  if (chosen.kind === 'cosmeticRoll') {
    const list = chosen.cosmeticRarity === 'SSR' ? SSR_COSMETICS : SR_COSMETICS;
    const picked = list[Math.floor(Math.random() * list.length)]!;
    const grant = grantCosmeticFromGacha(picked.id);
    const isSSR = chosen.cosmeticRarity === 'SSR';
    const ticketsGranted = grant?.bonusTickets ?? 0;
    const starTokensGranted = grant?.duplicateStarTokens ?? 0;
    const duplicateShards = grant?.duplicateShards ?? 0;
    const fakeOut = isSSR && pullSeq % 2 === 1;
    const label = grant?.isNew
      ? `${picked.name}（欧皇整件！）`
      : duplicateShards > 0
        ? `${picked.name}（转碎片 +${duplicateShards}）`
        : `${picked.name}（满星转果徽 +${starTokensGranted}）`;
    return {
      reward: chosen,
      drop: {
        rewardId: picked.id,
        rarity: chosen.cosmeticRarity,
        label,
        ticketsGranted,
        starTokensGranted,
        cosmetic: picked,
        cosmeticGrant: grant ?? undefined,
        shardCountGranted: duplicateShards > 0 ? duplicateShards : undefined,
        pityTriggered: forceSSR && isSSR,
        fakeOut,
      },
    };
  }

  if (chosen.kind === 'superBundle') {
    addUniversalToolTickets(chosen.tickets);
    addStarTokens(chosen.starTokens);
    return {
      reward: chosen,
      drop: {
        rewardId: chosen.id,
        rarity: 'SSR',
        label: `星光珍藏礼盒（${chosen.starTokens}果徽+${chosen.tickets}券）`,
        ticketsGranted: chosen.tickets,
        starTokensGranted: chosen.starTokens,
        isSuperBundle: true,
        pityTriggered: forceSSR,
        fakeOut: pullSeq % 2 === 1,
      },
    };
  }

  // Fallback for any legacy shape
  addUniversalToolTickets(1);
  return {
    reward: chosen,
    drop: {
      rewardId: chosen.id,
      rarity: 'R',
      label: '万能道具券 ×1',
      ticketsGranted: 1,
      starTokensGranted: 0,
      pityTriggered: false,
      fakeOut: false,
    },
  };
}

function normalizeState(input: Partial<GachaState>): GachaState {
  return {
    totalPulls: normalizeCount(input.totalPulls),
    pullsSinceRare: Math.min(GACHA_PITY_THRESHOLD - 1, normalizeCount(input.pullsSinceRare)),
    lastRewardId: typeof input.lastRewardId === 'string' ? input.lastRewardId : '',
    lastRewardAt: normalizeCount(input.lastRewardAt),
    dailyAdDate: typeof input.dailyAdDate === 'string' ? input.dailyAdDate : '',
    dailyFreeAdPullsUsed: normalizeCount(input.dailyFreeAdPullsUsed),
    dailyAdCoinGrantsUsed: normalizeCount(input.dailyAdCoinGrantsUsed),
  };
}

function normalizeCount(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.floor(n);
}
