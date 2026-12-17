import { analytics } from '@/analytics';
import { WORLD_FOOD_TOUR_KEY } from '@/config/CloudConfig';
import {
  getWorldCountryDef,
  WORLD_FOOD_COUNTRIES,
  WORLD_PASSPORT_MILESTONES,
  type WorldCountryId,
  type WorldPassportMilestoneDef,
} from '@/config/worldFoodTour';
import { PersistService } from '@/core/PersistService';
import { addStarTokens } from '@/game/CosmeticCollectionState';
import { addUniversalToolTickets } from '@/game/UniversalToolTickets';
import { addCoins } from '@/game/Wallet';

interface PersistedWorldFoodTourState {
  /** 每个国家已通关的最高关卡数（0..3），单调递增防回档 */
  clearedStagesByCountry: Partial<Record<WorldCountryId, number>>;
  /** 已领取的护照里程碑 ID */
  claimedMilestoneIds: string[];
  /** 当前通过看激励视频获得的「临时旅游签证」目标国家（允许抢先试玩 1 局） */
  tempVisaCountryId: WorldCountryId | null;
  /** 累计环球通关次数 */
  totalWorldClears: number;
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

function readState(): PersistedWorldFoodTourState {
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

  return {
    clearedStagesByCountry,
    claimedMilestoneIds,
    tempVisaCountryId,
    totalWorldClears,
  };
}

function writeState(state: PersistedWorldFoodTourState): void {
  PersistService.writeJSON(WORLD_FOOD_TOUR_KEY, state);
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
