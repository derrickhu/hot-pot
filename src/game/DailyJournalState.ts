import { DAILY_LIMITED_LEVELS, type DailyThemeLevelDef } from '@/config/dailyLimitedLevels';
import { PersistService } from '@/core/PersistService';
import { addUniversalToolTickets } from '@/game/UniversalToolTickets';
import { addCoins, spendCoins } from '@/game/Wallet';

/**
 * 复用现有持久化键，保持与 CatalogScene / HomeScene / CatalogRewardState / CrossModeSynergy 100% 兼容！
 * 补挑往日特调通关后会自动写入 claimedRecipeDateByTheme，从而同步解锁图鉴配方卡与果茶店跨模式加成。
 */
export const DAILY_LIMITED_REWARD_STATE_KEY = 'hot_pot_daily_limited_reward_v1';
export const DAILY_JOURNAL_CATCHUP_COIN_COST = 40;

export interface MonthlyJournalMilestoneDef {
  readonly targetDays: number;
  readonly rewardCoins: number;
  readonly rewardTickets: number;
  readonly label: string;
}

export const MONTHLY_JOURNAL_MILESTONES: readonly MonthlyJournalMilestoneDef[] = [
  { targetDays: 3, rewardCoins: 60, rewardTickets: 1, label: '3杯' },
  { targetDays: 10, rewardCoins: 150, rewardTickets: 2, label: '10杯' },
  { targetDays: 20, rewardCoins: 300, rewardTickets: 3, label: '20杯' },
];

export interface DailyJournalPersistedState {
  claimedRecipeDateByTheme: Record<string, string>;
  clearedDaysByMonth?: Record<string, number[]>;
  unlockedCatchupByMonth?: Record<string, number[]>;
  claimedMilestonesByMonth?: Record<string, number[]>;
}

export type CalendarDayStatus = 'cleared' | 'today' | 'catchup_unlocked' | 'missed' | 'future';

export interface CalendarDayEntry {
  readonly dayOfMonth: number;
  readonly level: DailyThemeLevelDef;
  readonly status: CalendarDayStatus;
}

export interface MonthlyJournalSummary {
  readonly year: number;
  readonly month: number; // 1..12
  readonly monthKey: string; // YYYY-MM
  readonly todayDay: number;
  readonly daysInMonth: number;
  readonly clearedCount: number;
  readonly days: readonly CalendarDayEntry[];
  readonly milestones: ReadonlyArray<{
    readonly targetDays: number;
    readonly rewardCoins: number;
    readonly rewardTickets: number;
    readonly label: string;
    readonly claimed: boolean;
    readonly claimable: boolean;
  }>;
  readonly hasClaimableMilestone: boolean;
}

export function formatLocalDayKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatMonthKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function getLevelForDayOfMonth(dayOfMonth: number): DailyThemeLevelDef {
  return DAILY_LIMITED_LEVELS.find((l) => l.dayOfMonth === dayOfMonth)
    ?? DAILY_LIMITED_LEVELS[(Math.max(1, dayOfMonth) - 1) % DAILY_LIMITED_LEVELS.length]!;
}

export function readDailyJournalState(): DailyJournalPersistedState {
  const stored = PersistService.readJSON<Partial<DailyJournalPersistedState>>(DAILY_LIMITED_REWARD_STATE_KEY);
  return {
    claimedRecipeDateByTheme: { ...(stored?.claimedRecipeDateByTheme ?? {}) },
    clearedDaysByMonth: { ...(stored?.clearedDaysByMonth ?? {}) },
    unlockedCatchupByMonth: { ...(stored?.unlockedCatchupByMonth ?? {}) },
    claimedMilestonesByMonth: { ...(stored?.claimedMilestonesByMonth ?? {}) },
  };
}

function writeDailyJournalState(state: DailyJournalPersistedState): void {
  PersistService.writeJSON(DAILY_LIMITED_REWARD_STATE_KEY, state);
}

function getClearedDaysSetForMonth(state: DailyJournalPersistedState, monthKey: string): Set<number> {
  const set = new Set<number>(state.clearedDaysByMonth?.[monthKey] ?? []);
  // 兼容旧版本：若玩家本月已在旧版通关某主题，自动回填至本月已解锁日历
  for (const lvl of DAILY_LIMITED_LEVELS) {
    const claimedDate = state.claimedRecipeDateByTheme[lvl.themeId];
    if (claimedDate && claimedDate.startsWith(monthKey)) {
      set.add(lvl.dayOfMonth);
    }
  }
  return set;
}

export function getMonthlyJournalSummary(now = new Date()): MonthlyJournalSummary {
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const monthKey = formatMonthKey(now);
  const todayDay = now.getDate();
  const daysInMonth = new Date(year, month, 0).getDate();

  const state = readDailyJournalState();
  const clearedSet = getClearedDaysSetForMonth(state, monthKey);
  const unlockedSet = new Set<number>(state.unlockedCatchupByMonth?.[monthKey] ?? []);
  const claimedMilestones = new Set<number>(state.claimedMilestonesByMonth?.[monthKey] ?? []);

  const days: CalendarDayEntry[] = [];
  for (let d = 1; d <= daysInMonth; d += 1) {
    const level = getLevelForDayOfMonth(d);
    let status: CalendarDayStatus;
    if (clearedSet.has(d)) {
      status = 'cleared';
    } else if (d === todayDay) {
      status = 'today';
    } else if (d > todayDay) {
      status = 'future';
    } else if (unlockedSet.has(d)) {
      status = 'catchup_unlocked';
    } else {
      status = 'missed';
    }
    days.push({ dayOfMonth: d, level, status });
  }

  const clearedCount = clearedSet.size;
  const milestones = MONTHLY_JOURNAL_MILESTONES.map((m) => {
    const claimed = claimedMilestones.has(m.targetDays);
    const claimable = !claimed && clearedCount >= m.targetDays;
    return {
      ...m,
      claimed,
      claimable,
    };
  });

  return {
    year,
    month,
    monthKey,
    todayDay,
    daysInMonth,
    clearedCount,
    days,
    milestones,
    hasClaimableMilestone: milestones.some((m) => m.claimable),
  };
}

/**
 * 记录指定主题（今日或补挑往日）的通关状态，返回是否为该饮品本月首次通关。
 * 同时写入 claimedRecipeDateByTheme，保持图鉴与果茶店跨模式加成完全同步。
 */
export function recordDailyThemeClear(level: DailyThemeLevelDef, now = new Date()): boolean {
  const monthKey = formatMonthKey(now);
  const todayKey = formatLocalDayKey(now);
  const state = readDailyJournalState();
  const clearedSet = getClearedDaysSetForMonth(state, monthKey);
  const alreadyClearedThisMonth = clearedSet.has(level.dayOfMonth);
  const alreadyClaimedToday = state.claimedRecipeDateByTheme[level.themeId] === todayKey;

  clearedSet.add(level.dayOfMonth);
  state.clearedDaysByMonth = {
    ...(state.clearedDaysByMonth ?? {}),
    [monthKey]: Array.from(clearedSet).sort((a, b) => a - b),
  };
  // 写入真实日期字符串，使图鉴与果茶店立刻识别解锁
  state.claimedRecipeDateByTheme[level.themeId] = `${monthKey}-${String(level.dayOfMonth).padStart(2, '0')}`;
  writeDailyJournalState(state);

  return !alreadyClearedThisMonth && !alreadyClaimedToday;
}

export function unlockCatchupDayWithCoins(dayOfMonth: number, now = new Date()): { ok: boolean; reason?: string } {
  const monthKey = formatMonthKey(now);
  const state = readDailyJournalState();
  const unlocked = new Set<number>(state.unlockedCatchupByMonth?.[monthKey] ?? []);
  if (unlocked.has(dayOfMonth)) {
    return { ok: true };
  }
  const paid = spendCoins(DAILY_JOURNAL_CATCHUP_COIN_COST);
  if (!paid.ok) {
    return { ok: false, reason: `金币不足，补挑需要 ${DAILY_JOURNAL_CATCHUP_COIN_COST} 金币` };
  }
  unlocked.add(dayOfMonth);
  state.unlockedCatchupByMonth = {
    ...(state.unlockedCatchupByMonth ?? {}),
    [monthKey]: Array.from(unlocked).sort((a, b) => a - b),
  };
  writeDailyJournalState(state);
  return { ok: true };
}

export function unlockCatchupDayByAd(dayOfMonth: number, now = new Date()): void {
  const monthKey = formatMonthKey(now);
  const state = readDailyJournalState();
  const unlocked = new Set<number>(state.unlockedCatchupByMonth?.[monthKey] ?? []);
  unlocked.add(dayOfMonth);
  state.unlockedCatchupByMonth = {
    ...(state.unlockedCatchupByMonth ?? {}),
    [monthKey]: Array.from(unlocked).sort((a, b) => a - b),
  };
  writeDailyJournalState(state);
}

export function claimMonthlyJournalMilestone(targetDays: number, now = new Date()): { ok: boolean; coinsGranted: number } {
  const summary = getMonthlyJournalSummary(now);
  const target = summary.milestones.find((m) => m.targetDays === targetDays);
  if (!target || !target.claimable) {
    return { ok: false, coinsGranted: 0 };
  }
  const state = readDailyJournalState();
  const claimed = new Set<number>(state.claimedMilestonesByMonth?.[summary.monthKey] ?? []);
  claimed.add(targetDays);
  state.claimedMilestonesByMonth = {
    ...(state.claimedMilestonesByMonth ?? {}),
    [summary.monthKey]: Array.from(claimed).sort((a, b) => a - b),
  };
  writeDailyJournalState(state);
  addCoins(target.rewardCoins);
  if (target.rewardTickets > 0) {
    addUniversalToolTickets(target.rewardTickets);
  }
  return { ok: true, coinsGranted: target.rewardCoins };
}
