import {
  FRUIT_SLICE_TOOL_INVENTORY_KEY,
  TOOL_INVENTORY_KEY,
  UNIVERSAL_TOOL_TICKETS_KEY,
} from '@/config/CloudConfig';
import { PersistService } from '@/core/PersistService';

/**
 * 全游唯一通用道具资产【万能道具券】：
 * - 捞水果（加菜碟/移除/打乱）、每日限定（洗牌/撤销/上移）、果切无尽（切消/打乱）、果茶店（移盘/换批/清列）
 *   全部 4 个玩法 11 个道具统一消耗 1 张万能道具券；
 * - 首次读取自动把老玩家旧版分散道具库存 1:1 零损合并为万能道具券。
 */
export interface UniversalToolTicketsState {
  tickets: number;
  totalEarned: number;
  totalSpent: number;
  migratedLegacy: boolean;
  migratedLegacyCount: number;
  migrationNoticeShown: boolean;
  lastShareRewardDate: string;
  lastFruitSliceDailyTicketDate: string;
}

const DEFAULT_STATE: UniversalToolTicketsState = {
  tickets: 0,
  totalEarned: 0,
  totalSpent: 0,
  migratedLegacy: false,
  migratedLegacyCount: 0,
  migrationNoticeShown: false,
  lastShareRewardDate: '',
  lastFruitSliceDailyTicketDate: '',
};

function normalizeCount(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.floor(n);
}

function todayKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function normalizeState(input: Partial<UniversalToolTicketsState>): UniversalToolTicketsState {
  return {
    tickets: normalizeCount(input.tickets),
    totalEarned: normalizeCount(input.totalEarned),
    totalSpent: normalizeCount(input.totalSpent),
    migratedLegacy: Boolean(input.migratedLegacy),
    migratedLegacyCount: normalizeCount(input.migratedLegacyCount),
    migrationNoticeShown: Boolean(input.migrationNoticeShown),
    lastShareRewardDate: typeof input.lastShareRewardDate === 'string' ? input.lastShareRewardDate : '',
    lastFruitSliceDailyTicketDate:
      typeof input.lastFruitSliceDailyTicketDate === 'string' ? input.lastFruitSliceDailyTicketDate : '',
  };
}

function writeState(next: UniversalToolTicketsState): void {
  PersistService.writeJSON(UNIVERSAL_TOOL_TICKETS_KEY, normalizeState(next));
}

function migrateLegacyInventoriesIfNeeded(state: UniversalToolTicketsState): UniversalToolTicketsState {
  if (state.migratedLegacy) {
    return state;
  }

  const legacyBowl = PersistService.readJSON<{
    addDish?: number;
    remove?: number;
    shuffle?: number;
    lastShareRewardDate?: string;
  }>(TOOL_INVENTORY_KEY);
  const legacySlice = PersistService.readJSON<{
    eliminate?: number;
    shuffle?: number;
  }>(FRUIT_SLICE_TOOL_INVENTORY_KEY);

  const bowlSum =
    normalizeCount(legacyBowl?.addDish)
    + normalizeCount(legacyBowl?.remove)
    + normalizeCount(legacyBowl?.shuffle);
  const sliceSum =
    normalizeCount(legacySlice?.eliminate)
    + normalizeCount(legacySlice?.shuffle);
  const migratedCount = bowlSum + sliceSum;

  const next: UniversalToolTicketsState = {
    ...state,
    tickets: state.tickets + migratedCount,
    totalEarned: state.totalEarned + migratedCount,
    migratedLegacy: true,
    migratedLegacyCount: migratedCount,
    migrationNoticeShown: migratedCount <= 0,
    lastShareRewardDate: state.lastShareRewardDate || (typeof legacyBowl?.lastShareRewardDate === 'string' ? legacyBowl.lastShareRewardDate : ''),
  };
  writeState(next);

  // 清零旧版独立库存，避免换设备/再次同步造成重复累加
  if (bowlSum > 0) {
    PersistService.writeJSON(TOOL_INVENTORY_KEY, {
      addDish: 0,
      remove: 0,
      shuffle: 0,
      lastShareRewardDate: next.lastShareRewardDate,
    });
  }
  if (sliceSum > 0) {
    PersistService.writeJSON(FRUIT_SLICE_TOOL_INVENTORY_KEY, {
      eliminate: 0,
      shuffle: 0,
    });
  }
  return next;
}

export function readUniversalToolTicketsState(): UniversalToolTicketsState {
  const raw = PersistService.readJSON<Partial<UniversalToolTicketsState>>(UNIVERSAL_TOOL_TICKETS_KEY) || DEFAULT_STATE;
  const normalized = normalizeState(raw);
  return migrateLegacyInventoriesIfNeeded(normalized);
}

export function getUniversalToolTicketCount(): number {
  return readUniversalToolTicketsState().tickets;
}

export function addUniversalToolTickets(count: number): UniversalToolTicketsState {
  const delta = normalizeCount(count);
  const state = readUniversalToolTicketsState();
  if (delta <= 0) return state;
  const next: UniversalToolTicketsState = {
    ...state,
    tickets: state.tickets + delta,
    totalEarned: state.totalEarned + delta,
  };
  writeState(next);
  return next;
}

export function consumeUniversalToolTicket(count = 1): { consumed: boolean; count: number } {
  const cost = Math.max(1, normalizeCount(count));
  const state = readUniversalToolTicketsState();
  if (state.tickets < cost) {
    return { consumed: false, count: state.tickets };
  }
  const next: UniversalToolTicketsState = {
    ...state,
    tickets: state.tickets - cost,
    totalSpent: state.totalSpent + cost,
  };
  writeState(next);
  return { consumed: true, count: next.tickets };
}

export function canClaimDailyShareTicketReward(): boolean {
  return readUniversalToolTicketsState().lastShareRewardDate !== todayKey();
}

export function claimDailyShareTicketReward(): { granted: boolean; count: number } {
  const state = readUniversalToolTicketsState();
  const today = todayKey();
  if (state.lastShareRewardDate === today) {
    return { granted: false, count: state.tickets };
  }
  const next: UniversalToolTicketsState = {
    ...state,
    tickets: state.tickets + 1,
    totalEarned: state.totalEarned + 1,
    lastShareRewardDate: today,
  };
  writeState(next);
  return { granted: true, count: next.tickets };
}

/** 每日果切首局必送 1 张万能道具券，强关联果切与其它 3 个玩法 */
export function claimDailyFruitSliceFirstRunTicket(): { granted: boolean; count: number } {
  const state = readUniversalToolTicketsState();
  const today = todayKey();
  if (state.lastFruitSliceDailyTicketDate === today) {
    return { granted: false, count: state.tickets };
  }
  const next: UniversalToolTicketsState = {
    ...state,
    tickets: state.tickets + 1,
    totalEarned: state.totalEarned + 1,
    lastFruitSliceDailyTicketDate: today,
  };
  writeState(next);
  return { granted: true, count: next.tickets };
}

/** 消费一次老库存合并温馨提示（老玩家合并 > 0 张时返回提示文案） */
export function consumeLegacyTicketMigrationNotice(): string | null {
  const state = readUniversalToolTicketsState();
  if (state.migrationNoticeShown || state.migratedLegacyCount <= 0) {
    return null;
  }
  writeState({ ...state, migrationNoticeShown: true });
  return `旧道具已自动升级为 ${state.migratedLegacyCount} 张全玩法万能道具券！`;
}
