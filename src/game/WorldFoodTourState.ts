import { analytics } from '@/analytics';
import { WORLD_FOOD_TOUR_KEY } from '@/config/CloudConfig';
import {
  getWorldCountryDef,
  UNLOCK_LEVEL_WORLD_FOOD_TOUR,
  WORLD_COIN_TICKET_PRICE,
  WORLD_CROSS_MODE_CLEARS_PER_TICKET,
  WORLD_DAILY_AD_TICKET_CAP,
  WORLD_DAILY_COIN_TICKET_CAP,
  WORLD_DAILY_CROSS_MODE_TICKET_CAP,
  WORLD_DAILY_FREE_TICKETS,
  WORLD_FOOD_COUNTRIES,
  WORLD_PASSPORT_MILESTONES,
  type WorldCountryId,
  type WorldPassportMilestoneDef,
} from '@/config/worldFoodTour';
import { PersistService } from '@/core/PersistService';
import {
  getMaxUnlockedBowlBadgeLevelNumber,
  getMaxUnlockedBowlLevelIndex,
} from '@/game/BowlProgress';
import { addStarTokens } from '@/game/CosmeticCollectionState';
import { addUniversalToolTickets } from '@/game/UniversalToolTickets';
import { addCoins, spendCoins } from '@/game/Wallet';

interface PersistedWorldFoodTourState {
  /** 每个国家已通关的最高关卡数（0..3），单调递增防回档 */
  clearedStagesByCountry: Partial<Record<WorldCountryId, number>>;
  /** 已领取的护照里程碑 ID */
  claimedMilestoneIds: string[];
  /** 当前通过看激励视频获得的「临时旅游签证」目标国家（允许抢先试玩 1 局） */
  tempVisaCountryId: WorldCountryId | null;
  /** 累计环球通关次数 */
  totalWorldClears: number;
  /** 环球机票每日刷新日期键 (YYYY-MM-DD) */
  ticketDateKey: string;
  /** 今日剩余免费机票（0..WORLD_DAILY_FREE_TICKETS，每日 0 点刷新为 2，不跨日叠加） */
  dailyFreeTickets: number;
  /** 额外获得的机票（跨玩法送票/激励视频/金币购票，跨日保留永不吞票） */
  bonusTickets: number;
  /** 今日主线/副玩法累计通关数（每满 3 局送 1 张，每日最多送 2 张） */
  crossModeClearsToday: number;
  /** 今日已通过跨玩法获得的机票张数 */
  dailyCrossModeTicketsEarned: number;
  /** 今日已通过看激励视频补充的机票张数 */
  dailyAdTicketsClaimed: number;
  /** 今日已通过金币购买的加急机票张数 */
  dailyCoinTicketsBought: number;
}

export interface WorldTicketSummary {
  readonly dateKey: string;
  readonly totalTickets: number;
  readonly dailyFreeTickets: number;
  readonly dailyFreeMax: number;
  readonly bonusTickets: number;
  readonly crossModeClearsToday: number;
  readonly clearsInCurrentCycle: number;
  readonly clearsPerTicket: number;
  readonly dailyCrossModeEarned: number;
  readonly dailyCrossModeCap: number;
  readonly adClaimedToday: number;
  readonly adCap: number;
  readonly adRemaining: number;
  readonly coinBoughtToday: number;
  readonly coinCap: number;
  readonly coinRemaining: number;
  readonly coinPrice: number;
}

export type WorldCrossModeSource = 'bowl' | 'daily_limited' | 'milk_tea' | 'fruit_slice';

export interface CrossModeTicketProgressResult {
  readonly grantedTicket: boolean;
  readonly totalTickets: number;
  readonly clearsInCycle: number;
  readonly clearsPerTicket: number;
  readonly cappedToday: boolean;
}

export interface WorldCountryProgressView {
  readonly id: WorldCountryId;
  readonly unlocked: boolean;
  readonly hasTempVisa: boolean;
  readonly clearedStages: number;
  readonly stamped: boolean;
  readonly nextStageNumber: 1 | 2 | 3;
}

export interface WorldStageClearResult {
  readonly countryId: WorldCountryId;
  readonly stageNumber: 1 | 2 | 3;
  readonly isFirstClear: boolean;
  readonly newlyStamped: boolean;
  readonly newlyUnlockedCountryId: WorldCountryId | null;
  readonly coinsGranted: number;
  readonly starTokensGranted: number;
  readonly consumedTempVisa: boolean;
}

export interface WorldMilestoneClaimResult {
  readonly ok: boolean;
  readonly milestone?: WorldPassportMilestoneDef;
  readonly coinsGranted: number;
  readonly starTokensGranted: number;
  readonly ticketsGranted: number;
  readonly summaryLabel: string;
}

const VALID_COUNTRY_IDS = new Set<string>(WORLD_FOOD_COUNTRIES.map((c) => c.id));

function getLocalDateKey(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function readState(now: Date = new Date()): PersistedWorldFoodTourState {
  const raw = PersistService.readJSON<Partial<PersistedWorldFoodTourState>>(WORLD_FOOD_TOUR_KEY);
  const clearedStagesByCountry: Partial<Record<WorldCountryId, number>> = {};
  if (raw?.clearedStagesByCountry && typeof raw.clearedStagesByCountry === 'object') {
    for (const [k, v] of Object.entries(raw.clearedStagesByCountry)) {
      if (VALID_COUNTRY_IDS.has(k) && typeof v === 'number' && Number.isFinite(v)) {
        clearedStagesByCountry[k as WorldCountryId] = Math.max(0, Math.min(3, Math.floor(v)));
      }
    }
  }
  const claimedMilestoneIds = Array.isArray(raw?.claimedMilestoneIds)
    ? Array.from(new Set(raw.claimedMilestoneIds.filter((x): x is string => typeof x === 'string')))
    : [];
  const tempVisaCountryId =
    typeof raw?.tempVisaCountryId === 'string' && VALID_COUNTRY_IDS.has(raw.tempVisaCountryId)
      ? (raw.tempVisaCountryId as WorldCountryId)
      : null;
  const totalWorldClears =
    typeof raw?.totalWorldClears === 'number' && Number.isFinite(raw.totalWorldClears)
      ? Math.max(0, Math.floor(raw.totalWorldClears))
      : 0;

  const todayKey = getLocalDateKey(now);
  const isSameDay = typeof raw?.ticketDateKey === 'string' && raw.ticketDateKey === todayKey;

  const bonusTickets =
    typeof raw?.bonusTickets === 'number' && Number.isFinite(raw.bonusTickets)
      ? Math.max(0, Math.floor(raw.bonusTickets))
      : 0;
  const dailyFreeTickets = isSameDay && typeof raw?.dailyFreeTickets === 'number' && Number.isFinite(raw.dailyFreeTickets)
    ? Math.max(0, Math.min(WORLD_DAILY_FREE_TICKETS, Math.floor(raw.dailyFreeTickets)))
    : WORLD_DAILY_FREE_TICKETS;
  const crossModeClearsToday = isSameDay && typeof raw?.crossModeClearsToday === 'number' && Number.isFinite(raw.crossModeClearsToday)
    ? Math.max(0, Math.floor(raw.crossModeClearsToday))
    : 0;
  const dailyCrossModeTicketsEarned =
    isSameDay && typeof raw?.dailyCrossModeTicketsEarned === 'number' && Number.isFinite(raw.dailyCrossModeTicketsEarned)
      ? Math.max(0, Math.min(WORLD_DAILY_CROSS_MODE_TICKET_CAP, Math.floor(raw.dailyCrossModeTicketsEarned)))
      : 0;
  const dailyAdTicketsClaimed =
    isSameDay && typeof raw?.dailyAdTicketsClaimed === 'number' && Number.isFinite(raw.dailyAdTicketsClaimed)
      ? Math.max(0, Math.min(WORLD_DAILY_AD_TICKET_CAP, Math.floor(raw.dailyAdTicketsClaimed)))
      : 0;
  const dailyCoinTicketsBought =
    isSameDay && typeof raw?.dailyCoinTicketsBought === 'number' && Number.isFinite(raw.dailyCoinTicketsBought)
      ? Math.max(0, Math.min(WORLD_DAILY_COIN_TICKET_CAP, Math.floor(raw.dailyCoinTicketsBought)))
      : 0;

  return {
    clearedStagesByCountry,
    claimedMilestoneIds,
    tempVisaCountryId,
    totalWorldClears,
    ticketDateKey: todayKey,
    dailyFreeTickets,
    bonusTickets,
    crossModeClearsToday,
    dailyCrossModeTicketsEarned,
    dailyAdTicketsClaimed,
    dailyCoinTicketsBought,
  };
}

function writeState(state: PersistedWorldFoodTourState): void {
  PersistService.writeJSON(WORLD_FOOD_TOUR_KEY, state);
}

/** 返回主线已通关关数（用于判断「通关关卡10解锁」等副玩法准入） */
export function getWorldFoodUnlockClearedCount(): number {
  return Math.max(0, getMaxUnlockedBowlBadgeLevelNumber(), getMaxUnlockedBowlLevelIndex());
}

/** 严格准入：必须真实通关闯关模式第 10 关（cleared >= 10）才开放「吃遍世界」 */
export function isWorldFoodTourUnlocked(): boolean {
  return getWorldFoodUnlockClearedCount() >= UNLOCK_LEVEL_WORLD_FOOD_TOUR;
}

export function getCountryClearedStages(countryId: WorldCountryId): number {
  return readState().clearedStagesByCountry[countryId] ?? 0;
}

export function isCountryStamped(countryId: WorldCountryId): boolean {
  return getCountryClearedStages(countryId) >= 3;
}

/** 顺序解锁：第 1 国（川渝）默认免费解锁；后续国家在上一国通完 3 关盖章后自动免费解锁 */
export function isCountryUnlocked(countryId: WorldCountryId): boolean {
  const def = getWorldCountryDef(countryId);
  if (def.orderIndex === 0) {
    return true;
  }
  const prev = WORLD_FOOD_COUNTRIES[def.orderIndex - 1];
  if (!prev) return true;
  // 严格遵守「上一国 3 关通关盖章才免费永久解锁」；临时签证试吃第 1 关的通关进度会持久保存，待永久解锁后直接从第 2 关续推！
  return isCountryStamped(prev.id);
}

export function hasActiveTempVisa(countryId: WorldCountryId): boolean {
  return readState().tempVisaCountryId === countryId;
}

/** 看激励视频领取「临时旅游签证」：允许抢先体验任意未解锁国家 1 局 */
export function grantTempVisaForCountry(countryId: WorldCountryId): void {
  const state = readState();
  state.tempVisaCountryId = countryId;
  writeState(state);
  analytics.track('world_food_temp_visa_grant', { country_id: countryId });
}

export function consumeTempVisaIfMatching(countryId: WorldCountryId): boolean {
  const state = readState();
  if (state.tempVisaCountryId !== countryId) {
    return false;
  }
  state.tempVisaCountryId = null;
  writeState(state);
  return true;
}

export function getStampedCountryCount(): number {
  const state = readState();
  let count = 0;
  for (const c of WORLD_FOOD_COUNTRIES) {
    if ((state.clearedStagesByCountry[c.id] ?? 0) >= 3) {
      count += 1;
    }
  }
  return count;
}

export function getTotalWorldClears(): number {
  return readState().totalWorldClears;
}

export function getCountryProgressList(): WorldCountryProgressView[] {
  const state = readState();
  return WORLD_FOOD_COUNTRIES.map((c) => {
    const clearedStages = state.clearedStagesByCountry[c.id] ?? 0;
    const unlocked = isCountryUnlocked(c.id);
    const hasTempVisa = state.tempVisaCountryId === c.id;
    const stamped = clearedStages >= 3;
    const nextStageNumber = Math.min(3, clearedStages + 1) as 1 | 2 | 3;
    return {
      id: c.id,
      unlocked,
      hasTempVisa,
      clearedStages,
      stamped,
      nextStageNumber,
    };
  });
}

/** 返回当前动物店长小飞机应停靠的国家（最新已解锁且尚未盖章的第一站，全通则停在最后一站） */
export function getCurrentActiveWorldCountryId(): WorldCountryId {
  const list = getCountryProgressList();
  for (const item of list) {
    if (item.unlocked && !item.stamped) {
      return item.id;
    }
  }
  return WORLD_FOOD_COUNTRIES[WORLD_FOOD_COUNTRIES.length - 1]!.id;
}

export function getWorldHomeStatusHint(): string {
  const stamps = getStampedCountryCount();
  if (stamps >= WORLD_FOOD_COUNTRIES.length) {
    return `五国全通 ${stamps}/${WORLD_FOOD_COUNTRIES.length}`;
  }
  const activeId = getCurrentActiveWorldCountryId();
  const def = getWorldCountryDef(activeId);
  const cleared = getCountryClearedStages(activeId);
  return `${def.shortBadge} ${cleared}/3`;
}

export function recordWorldStageClear(
  countryId: WorldCountryId,
  stageNumber: 1 | 2 | 3,
): WorldStageClearResult {
  const state = readState();
  const country = getWorldCountryDef(countryId);
  const stageDef = country.stages[stageNumber - 1]!;
  const prevCleared = state.clearedStagesByCountry[countryId] ?? 0;
  const isFirstClear = stageNumber > prevCleared;
  const wasStamped = prevCleared >= 3;

  const consumedTempVisa = state.tempVisaCountryId === countryId;
  if (consumedTempVisa) {
    state.tempVisaCountryId = null;
  }

  if (isFirstClear) {
    state.clearedStagesByCountry[countryId] = Math.max(prevCleared, stageNumber);
  }
  state.totalWorldClears += 1;
  writeState(state);

  const coinsGranted = isFirstClear ? stageDef.firstClearCoins : stageDef.repeatCoins;
  const starTokensGranted = isFirstClear ? stageDef.firstClearStarTokens : 0;
  if (coinsGranted > 0) {
    addCoins(coinsGranted);
  }
  if (starTokensGranted > 0) {
    addStarTokens(starTokensGranted);
  }

  const nowStamped = (state.clearedStagesByCountry[countryId] ?? 0) >= 3;
  const newlyStamped = !wasStamped && nowStamped;
  let newlyUnlockedCountryId: WorldCountryId | null = null;
  if (newlyStamped) {
    const nextCountry = WORLD_FOOD_COUNTRIES[country.orderIndex + 1];
    if (nextCountry) {
      newlyUnlockedCountryId = nextCountry.id;
    }
  }

  analytics.track('world_food_stage_clear', {
    country_id: countryId,
    stage_number: stageNumber,
    first_clear: isFirstClear,
    newly_stamped: newlyStamped,
    coins_granted: coinsGranted,
    star_tokens_granted: starTokensGranted,
    consumed_temp_visa: consumedTempVisa,
  });

  return {
    countryId,
    stageNumber,
    isFirstClear,
    newlyStamped,
    newlyUnlockedCountryId,
    coinsGranted,
    starTokensGranted,
    consumedTempVisa,
  };
}

export function getWorldPassportMilestonesView(): Array<{
  def: WorldPassportMilestoneDef;
  status: 'locked' | 'claimable' | 'claimed';
}> {
  const state = readState();
  const stamps = getStampedCountryCount();
  const claimedSet = new Set(state.claimedMilestoneIds);
  return WORLD_PASSPORT_MILESTONES.map((def) => {
    if (claimedSet.has(def.id)) return { def, status: 'claimed' as const };
    if (stamps >= def.requiredStamps) return { def, status: 'claimable' as const };
    return { def, status: 'locked' as const };
  });
}

export function hasClaimableWorldMilestone(): boolean {
  return getWorldPassportMilestonesView().some((m) => m.status === 'claimable');
}

export function claimWorldPassportMilestone(milestoneId: string): WorldMilestoneClaimResult {
  const state = readState();
  const def = WORLD_PASSPORT_MILESTONES.find((m) => m.id === milestoneId);
  if (!def) {
    return { ok: false, coinsGranted: 0, starTokensGranted: 0, ticketsGranted: 0, summaryLabel: '' };
  }
  if (state.claimedMilestoneIds.includes(def.id)) {
    return { ok: false, coinsGranted: 0, starTokensGranted: 0, ticketsGranted: 0, summaryLabel: '' };
  }
  if (getStampedCountryCount() < def.requiredStamps) {
    return { ok: false, coinsGranted: 0, starTokensGranted: 0, ticketsGranted: 0, summaryLabel: '' };
  }

  state.claimedMilestoneIds.push(def.id);
  writeState(state);

  if (def.coins > 0) addCoins(def.coins);
  if (def.starTokens > 0) addStarTokens(def.starTokens);
  if (def.universalTickets > 0) addUniversalToolTickets(def.universalTickets);

  const parts: string[] = [];
  if (def.coins > 0) parts.push(`+${def.coins}金币`);
  if (def.starTokens > 0) parts.push(`+${def.starTokens}果徽`);
  if (def.universalTickets > 0) parts.push(`+${def.universalTickets}万能券`);

  analytics.track('world_food_milestone_claim', {
    milestone_id: def.id,
    coins: def.coins,
    star_tokens: def.starTokens,
    tickets: def.universalTickets,
  });

  return {
    ok: true,
    milestone: def,
    coinsGranted: def.coins,
    starTokensGranted: def.starTokens,
    ticketsGranted: def.universalTickets,
    summaryLabel: `${def.title}：${parts.join(' · ')}`,
  };
}

// ==================== 方案 A：环球机票（登机牌）限次与跨玩法联动体系 ====================

export function getWorldTicketSummary(now: Date = new Date()): WorldTicketSummary {
  const s = readState(now);
  const totalTickets = s.dailyFreeTickets + s.bonusTickets;
  const capped = s.dailyCrossModeTicketsEarned >= WORLD_DAILY_CROSS_MODE_TICKET_CAP;
  const clearsInCurrentCycle = capped
    ? WORLD_CROSS_MODE_CLEARS_PER_TICKET
    : s.crossModeClearsToday % WORLD_CROSS_MODE_CLEARS_PER_TICKET;
  return {
    dateKey: s.ticketDateKey,
    totalTickets,
    dailyFreeTickets: s.dailyFreeTickets,
    dailyFreeMax: WORLD_DAILY_FREE_TICKETS,
    bonusTickets: s.bonusTickets,
    crossModeClearsToday: s.crossModeClearsToday,
    clearsInCurrentCycle,
    clearsPerTicket: WORLD_CROSS_MODE_CLEARS_PER_TICKET,
    dailyCrossModeEarned: s.dailyCrossModeTicketsEarned,
    dailyCrossModeCap: WORLD_DAILY_CROSS_MODE_TICKET_CAP,
    adClaimedToday: s.dailyAdTicketsClaimed,
    adCap: WORLD_DAILY_AD_TICKET_CAP,
    adRemaining: Math.max(0, WORLD_DAILY_AD_TICKET_CAP - s.dailyAdTicketsClaimed),
    coinBoughtToday: s.dailyCoinTicketsBought,
    coinCap: WORLD_DAILY_COIN_TICKET_CAP,
    coinRemaining: Math.max(0, WORLD_DAILY_COIN_TICKET_CAP - s.dailyCoinTicketsBought),
    coinPrice: WORLD_COIN_TICKET_PRICE,
  };
}

/** 进局即扣 1 张环球机票（优先扣今日免费票，再扣额外机票；失败看广告复活绝不再次扣票） */
export function consumeWorldBoardingPass(
  meta?: { countryId?: WorldCountryId; stageNumber?: number; source?: string },
  now: Date = new Date(),
): { ok: boolean; remaining: number; usedFree: boolean } {
  const s = readState(now);
  let usedFree = false;
  if (s.dailyFreeTickets > 0) {
    s.dailyFreeTickets -= 1;
    usedFree = true;
  } else if (s.bonusTickets > 0) {
    s.bonusTickets -= 1;
  } else {
    return { ok: false, remaining: 0, usedFree: false };
  }
  writeState(s);
  const remaining = s.dailyFreeTickets + s.bonusTickets;
  analytics.track('world_food_ticket_consume', {
    country_id: meta?.countryId ?? 'unknown',
    stage_number: meta?.stageNumber ?? 0,
    source: meta?.source ?? 'enter',
    used_free: usedFree,
    remaining,
  });
  return { ok: true, remaining, usedFree };
}

/** 看激励视频补领 1 张机票（每日限 2 次） */
export function grantWorldTicketByRewardedAd(
  now: Date = new Date(),
): { ok: boolean; remaining: number; adRemaining: number } {
  const s = readState(now);
  if (s.dailyAdTicketsClaimed >= WORLD_DAILY_AD_TICKET_CAP) {
    return { ok: false, remaining: s.dailyFreeTickets + s.bonusTickets, adRemaining: 0 };
  }
  s.dailyAdTicketsClaimed += 1;
  s.bonusTickets += 1;
  writeState(s);
  const remaining = s.dailyFreeTickets + s.bonusTickets;
  const adRemaining = Math.max(0, WORLD_DAILY_AD_TICKET_CAP - s.dailyAdTicketsClaimed);
  analytics.track('world_food_ticket_refill_ad', { remaining, ad_remaining: adRemaining });
  return { ok: true, remaining, adRemaining };
}

/** 花 80 金币购 1 张加急机票（每日限购 1 张） */
export function buyWorldTicketWithCoins(
  now: Date = new Date(),
): {
  ok: boolean;
  reason?: 'cap_reached' | 'insufficient_coins';
  remaining: number;
  coinRemaining: number;
} {
  const s = readState(now);
  if (s.dailyCoinTicketsBought >= WORLD_DAILY_COIN_TICKET_CAP) {
    return {
      ok: false,
      reason: 'cap_reached',
      remaining: s.dailyFreeTickets + s.bonusTickets,
      coinRemaining: 0,
    };
  }
  const spend = spendCoins(WORLD_COIN_TICKET_PRICE);
  if (!spend.ok) {
    return {
      ok: false,
      reason: 'insufficient_coins',
      remaining: s.dailyFreeTickets + s.bonusTickets,
      coinRemaining: Math.max(0, WORLD_DAILY_COIN_TICKET_CAP - s.dailyCoinTicketsBought),
    };
  }
  s.dailyCoinTicketsBought += 1;
  s.bonusTickets += 1;
  writeState(s);
  const remaining = s.dailyFreeTickets + s.bonusTickets;
  const coinRemaining = Math.max(0, WORLD_DAILY_COIN_TICKET_CAP - s.dailyCoinTicketsBought);
  analytics.track('world_food_ticket_buy_coin', {
    price: WORLD_COIN_TICKET_PRICE,
    remaining,
    coin_remaining: coinRemaining,
  });
  return { ok: true, remaining, coinRemaining };
}

/** 跨玩法联动赚机票：仅在解锁「吃遍世界」后生效，每完成 3 局自动送 1 张机票（每日上限 2 张） */
export function recordCrossModeClearForWorldTicket(
  source: WorldCrossModeSource,
  now: Date = new Date(),
): CrossModeTicketProgressResult {
  if (!isWorldFoodTourUnlocked()) {
    return {
      grantedTicket: false,
      totalTickets: 0,
      clearsInCycle: 0,
      clearsPerTicket: WORLD_CROSS_MODE_CLEARS_PER_TICKET,
      cappedToday: false,
    };
  }
  const s = readState(now);
  if (s.dailyCrossModeTicketsEarned >= WORLD_DAILY_CROSS_MODE_TICKET_CAP) {
    return {
      grantedTicket: false,
      totalTickets: s.dailyFreeTickets + s.bonusTickets,
      clearsInCycle: WORLD_CROSS_MODE_CLEARS_PER_TICKET,
      clearsPerTicket: WORLD_CROSS_MODE_CLEARS_PER_TICKET,
      cappedToday: true,
    };
  }
  s.crossModeClearsToday += 1;
  let grantedTicket = false;
  if (s.crossModeClearsToday % WORLD_CROSS_MODE_CLEARS_PER_TICKET === 0) {
    s.dailyCrossModeTicketsEarned += 1;
    s.bonusTickets += 1;
    grantedTicket = true;
  }
  writeState(s);
  const totalTickets = s.dailyFreeTickets + s.bonusTickets;
  const cappedToday = s.dailyCrossModeTicketsEarned >= WORLD_DAILY_CROSS_MODE_TICKET_CAP;
  if (grantedTicket) {
    analytics.track('world_food_ticket_cross_mode_grant', {
      source,
      earned_today: s.dailyCrossModeTicketsEarned,
      total_tickets: totalTickets,
    });
  }
  return {
    grantedTicket,
    totalTickets,
    clearsInCycle: cappedToday
      ? WORLD_CROSS_MODE_CLEARS_PER_TICKET
      : s.crossModeClearsToday % WORLD_CROSS_MODE_CLEARS_PER_TICKET,
    clearsPerTicket: WORLD_CROSS_MODE_CLEARS_PER_TICKET,
    cappedToday,
  };
}
