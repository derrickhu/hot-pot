import { analytics } from '@/analytics';
import { DAILY_AD_MILESTONE_KEY } from '@/config/CloudConfig';
import type { LevelMilestoneGiftDef } from '@/config/levelMilestoneGifts';
import { PersistService } from '@/core/PersistService';
import { addStarTokens } from '@/game/CosmeticCollectionState';
import { addUniversalToolTickets } from '@/game/UniversalToolTickets';
import { addCoins, getCoinBalance } from '@/game/Wallet';

export interface DailyAdMilestoneTierDef {
  readonly id: string;
  readonly requiredViews: number;
  readonly title: string;
  readonly coins: number;
  readonly starTokens: number;
  readonly tickets: number;
  readonly shortReward: string;
}

export interface DailyAdMilestoneTierView extends DailyAdMilestoneTierDef {
  readonly status: 'locked' | 'claimable' | 'claimed';
}

export interface DailyAdMilestoneSummary {
  readonly dateKey: string;
  readonly viewsToday: number;
  readonly maxViews: number;
  readonly tiers: readonly DailyAdMilestoneTierView[];
  readonly claimableCount: number;
  readonly firstClaimableTier: DailyAdMilestoneTierView | null;
  readonly nextLockedTier: DailyAdMilestoneTierView | null;
  readonly allClaimed: boolean;
}

export interface DailyAdMilestoneRecordResult {
  readonly viewsToday: number;
  readonly newlyUnlockedTier: DailyAdMilestoneTierDef | null;
}

export interface DailyAdMilestoneClaimResult {
  readonly ok: boolean;
  readonly tier?: DailyAdMilestoneTierDef;
  readonly coinsGranted: number;
  readonly starTokensGranted: number;
  readonly ticketsGranted: number;
  readonly summaryLabel: string;
  readonly balance: number;
}

/**
 * 全游每日观影豪礼（1 / 3 / 6 / 10 次四档宝箱，每日 00:00 重置）：
 * - 任意玩法（过关 3 倍 / 复活 / 道具 / 扭蛋免费抽 / 签到双倍 / 首页主动观影）完整看完 1 次视频即自动累计；
 * - 1 次即可立刻破冰开箱（+60币 +5果徽），彻底解决旧版一次性 3 广告礼包 0% 转化死局；
 * - 红点单一口径：仅在「已达档可立即开箱」时点亮，严禁对未观看的可选视频挂红点骚扰。
 */
export const DAILY_AD_MILESTONE_TIERS: readonly DailyAdMilestoneTierDef[] = [
  {
    id: 'ad_tier_1',
    requiredViews: 1,
    title: '首曝破冰箱',
    coins: 30,
    starTokens: 3,
    tickets: 0,
    shortReward: '30币+3果徽',
  },
  {
    id: 'ad_tier_3',
    requiredViews: 3,
    title: '元气加码箱',
    coins: 45,
    starTokens: 5,
    tickets: 0,
    shortReward: '45币+5果徽',
  },
  {
    id: 'ad_tier_6',
    requiredViews: 6,
    title: '破局大礼箱',
    coins: 60,
    starTokens: 8,
    tickets: 0,
    shortReward: '60币+8果徽',
  },
  {
    id: 'ad_tier_10',
    requiredViews: 10,
    title: '传说满额箱',
    coins: 90,
    starTokens: 12,
    tickets: 1,
    shortReward: '90币+12果徽+1券',
  },
];

export const DAILY_AD_MILESTONE_MAX_VIEWS =
  DAILY_AD_MILESTONE_TIERS[DAILY_AD_MILESTONE_TIERS.length - 1]!.requiredViews;

/** 全游 4 玩法共享的每日「过关/结算双倍领赏」总次数上限（防无上限刷币通胀） */
export const DAILY_CLEAR_DOUBLE_AD_CAP = 4;

export interface DailyClearDoubleStatus {
  readonly dateKey: string;
  readonly used: number;
  readonly remaining: number;
  readonly cap: number;
}

interface DailyAdMilestonePersisted {
  dateKey: string;
  viewsToday: number;
  claimedTierIds: string[];
  clearDoubleUsedToday?: number;
}

function formatDateKey(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function sanitizeCount(v: unknown): number {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(999, Math.floor(n));
}

function readNormalizedState(now: Date = new Date()): DailyAdMilestonePersisted {
  const today = formatDateKey(now);
  const raw = PersistService.readJSON<Partial<DailyAdMilestonePersisted>>(DAILY_AD_MILESTONE_KEY);
  if (!raw || raw.dateKey !== today) {
    return {
      dateKey: today,
      viewsToday: 0,
      claimedTierIds: [],
      clearDoubleUsedToday: 0,
    };
  }
  const claimed = Array.isArray(raw.claimedTierIds)
    ? Array.from(new Set(raw.claimedTierIds.filter((id): id is string => typeof id === 'string' && id.length > 0)))
    : [];
  return {
    dateKey: today,
    viewsToday: sanitizeCount(raw.viewsToday),
    claimedTierIds: claimed,
    clearDoubleUsedToday: Math.min(DAILY_CLEAR_DOUBLE_AD_CAP, sanitizeCount(raw.clearDoubleUsedToday)),
  };
}

function writeState(next: DailyAdMilestonePersisted): void {
  PersistService.writeJSON(DAILY_AD_MILESTONE_KEY, next);
}

export function getDailyAdMilestoneSummary(now: Date = new Date()): DailyAdMilestoneSummary {
  const state = readNormalizedState(now);
  const claimedSet = new Set(state.claimedTierIds);
  const tiers: DailyAdMilestoneTierView[] = DAILY_AD_MILESTONE_TIERS.map((def) => {
    let status: DailyAdMilestoneTierView['status'] = 'locked';
    if (claimedSet.has(def.id)) {
      status = 'claimed';
    } else if (state.viewsToday >= def.requiredViews) {
      status = 'claimable';
    }
    return { ...def, status };
  });

  const claimableTiers = tiers.filter((t) => t.status === 'claimable');
  const nextLockedTier = tiers.find((t) => t.status === 'locked') ?? null;
  const allClaimed = tiers.every((t) => t.status === 'claimed');

  return {
    dateKey: state.dateKey,
    viewsToday: state.viewsToday,
    maxViews: DAILY_AD_MILESTONE_MAX_VIEWS,
    tiers,
    claimableCount: claimableTiers.length,
    firstClaimableTier: claimableTiers[0] ?? null,
    nextLockedTier,
    allClaimed,
  };
}

/** 红点严格单一口径：仅在存在「已达档待开启」宝箱时返回 true */
export function hasClaimableDailyAdMilestone(now: Date = new Date()): boolean {
  return getDailyAdMilestoneSummary(now).claimableCount > 0;
}

/** 全游任意激励视频完整播放后自动累加，并返回是否刚刚跨档解锁新宝箱 */
export function recordDailyAdMilestoneView(now: Date = new Date()): DailyAdMilestoneRecordResult {
  const state = readNormalizedState(now);
  const prev = state.viewsToday;
  const nextViews = Math.min(999, prev + 1);
  writeState({
    ...state,
    viewsToday: nextViews,
  });

  const claimedSet = new Set(state.claimedTierIds);
  const newlyUnlockedTier =
    DAILY_AD_MILESTONE_TIERS.find(
      (t) => t.requiredViews > prev && t.requiredViews <= nextViews && !claimedSet.has(t.id),
    ) ?? null;

  return {
    viewsToday: nextViews,
    newlyUnlockedTier,
  };
}

export function claimDailyAdMilestoneTier(
  tierId: string,
  now: Date = new Date(),
): DailyAdMilestoneClaimResult {
  const def = DAILY_AD_MILESTONE_TIERS.find((t) => t.id === tierId);
  if (!def) {
    return {
      ok: false,
      coinsGranted: 0,
      starTokensGranted: 0,
      ticketsGranted: 0,
      summaryLabel: '',
      balance: getCoinBalance(),
    };
  }
  const state = readNormalizedState(now);
  if (state.viewsToday < def.requiredViews || state.claimedTierIds.includes(def.id)) {
    return {
      ok: false,
      coinsGranted: 0,
      starTokensGranted: 0,
      ticketsGranted: 0,
      summaryLabel: '',
      balance: getCoinBalance(),
    };
  }

  writeState({
    ...state,
    claimedTierIds: [...state.claimedTierIds, def.id],
  });

  if (def.coins > 0) addCoins(def.coins);
  if (def.starTokens > 0) addStarTokens(def.starTokens);
  if (def.tickets > 0) addUniversalToolTickets(def.tickets);

  analytics.track('daily_ad_milestone_claim', {
    tier_id: def.id,
    required_views: def.requiredViews,
    views_today: state.viewsToday,
    coins: def.coins,
    star_tokens: def.starTokens,
    tickets: def.tickets,
  });

  return {
    ok: true,
    tier: def,
    coinsGranted: def.coins,
    starTokensGranted: def.starTokens,
    ticketsGranted: def.tickets,
    summaryLabel: `${def.title}：${def.shortReward}`,
    balance: getCoinBalance(),
  };
}

/** 转为 MilestoneGiftRewardOverlay 兼容结构，复用开箱庆典弹层 */
export function toMilestoneGiftOverlayDef(tier: DailyAdMilestoneTierDef): LevelMilestoneGiftDef {
  return {
    id: tier.id,
    requiredAdViews: tier.requiredViews,
    previewTitle: '观影豪礼',
    overlayTitle: '恭喜开启宝箱！',
    overlayLabel: `${tier.title}（今日第${tier.requiredViews}次）`,
    coins: tier.coins,
    starTokens: tier.starTokens > 0 ? tier.starTokens : undefined,
    toolRewards: tier.tickets > 0 ? [{ kind: 'universalTicket', count: tier.tickets }] : [],
  };
}

/**
 * 供局内/结算决策卡底部挂载的超精简无框联动徽标文案（≤ 18 字），
 * 温和提示本次观影同步推进全游观影宝箱。
 */
export function formatDailyAdMilestoneMicroHint(now: Date = new Date()): string | null {
  const s = getDailyAdMilestoneSummary(now);
  if (s.claimableCount > 0 && s.firstClaimableTier) {
    return `观影豪礼可领：${s.firstClaimableTier.shortReward}`;
  }
  if (s.nextLockedTier) {
    const rem = Math.max(1, s.nextLockedTier.requiredViews - s.viewsToday);
    return rem === 1
      ? `观影豪礼 ${s.viewsToday}/${s.nextLockedTier.requiredViews} · 看完即开${s.nextLockedTier.title}`
      : `观影豪礼 ${s.viewsToday}/${s.nextLockedTier.requiredViews} · 同步累计宝箱`;
  }
  return null;
}

/** 查询今日全游共享的「过关/结算双倍领赏」剩余次数（4 玩法共享每日 4 次，00:00 重置） */
export function getDailyClearDoubleStatus(now: Date = new Date()): DailyClearDoubleStatus {
  const state = readNormalizedState(now);
  const used = Math.min(DAILY_CLEAR_DOUBLE_AD_CAP, sanitizeCount(state.clearDoubleUsedToday));
  return {
    dateKey: state.dateKey,
    used,
    remaining: Math.max(0, DAILY_CLEAR_DOUBLE_AD_CAP - used),
    cap: DAILY_CLEAR_DOUBLE_AD_CAP,
  };
}

/** 消耗 1 次今日「过关/结算双倍领赏」额度（超额返回 ok=false） */
export function consumeDailyClearDoubleUse(
  now: Date = new Date(),
): DailyClearDoubleStatus & { readonly ok: boolean } {
  const state = readNormalizedState(now);
  const used = Math.min(DAILY_CLEAR_DOUBLE_AD_CAP, sanitizeCount(state.clearDoubleUsedToday));
  if (used >= DAILY_CLEAR_DOUBLE_AD_CAP) {
    return {
      ok: false,
      dateKey: state.dateKey,
      used,
      remaining: 0,
      cap: DAILY_CLEAR_DOUBLE_AD_CAP,
    };
  }
  const nextUsed = used + 1;
  writeState({
    ...state,
    clearDoubleUsedToday: nextUsed,
  });
  return {
    ok: true,
    dateKey: state.dateKey,
    used: nextUsed,
    remaining: Math.max(0, DAILY_CLEAR_DOUBLE_AD_CAP - nextUsed),
    cap: DAILY_CLEAR_DOUBLE_AD_CAP,
  };
}
