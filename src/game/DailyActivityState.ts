import { DAILY_ACTIVITY_STATE_KEY } from '@/config/CloudConfig';
import { PersistService } from '@/core/PersistService';
import { getMaxUnlockedBowlBadgeLevelNumber } from '@/game/BowlProgress';
import { addStarTokens } from '@/game/CosmeticCollectionState';
import { getDailyAdMilestoneSummary } from '@/game/DailyAdMilestoneState';
import { addFruitSliceTools, type FruitSliceInventoryToolKind } from '@/game/FruitSliceToolInventory';
import { addTools, type ToolKind } from '@/game/ToolInventory';
import { addUniversalToolTickets } from '@/game/UniversalToolTickets';
import { addCoins, getCoinBalance } from '@/game/Wallet';

export type DailyActivityRewardItem =
  | { readonly kind: 'coins'; readonly count: number }
  | { readonly kind: 'starTokens'; readonly count: number }
  | { readonly kind: 'universalTicket'; readonly count: number }
  | { readonly kind: 'bowlTool'; readonly tool: ToolKind; readonly count: number }
  | { readonly kind: 'fruitSliceTool'; readonly tool: FruitSliceInventoryToolKind; readonly count: number };

export interface CheckInDayDef {
  readonly day: number;
  readonly title: string;
  readonly shortRewardLabel: string;
  readonly rewards: readonly DailyActivityRewardItem[];
}

export type DailyQuestId = 'bowl_orders' | 'side_mode' | 'combo_or_shop';
export type DailyQuestJumpTarget = 'bowl' | 'dailyLimited' | 'milkTea';

export interface DailyQuestDef {
  readonly id: DailyQuestId;
  readonly title: string;
  readonly desc: string;
  readonly target: number;
  readonly rewardLabel: string;
  readonly jumpTarget: DailyQuestJumpTarget;
  readonly rewards: readonly DailyActivityRewardItem[];
}

/**
 * 7 日循环打卡（断签不重置，领满第 7 天后次日自动开启新一轮 7 日循环；
 * 主产「金币 + 星光果徽」助力扭蛋收集，仅第 3 / 7 天赠万能道具券，7 日总计 335 币 + 38 果徽 + 2 券，保护 IAA 广告体验）
 */
export const SEVEN_DAY_CHECKIN_DEFS: readonly CheckInDayDef[] = [
  {
    day: 1,
    title: '首日甜礼',
    shortRewardLabel: '金币 ×30',
    rewards: [{ kind: 'coins', count: 30 }],
  },
  {
    day: 2,
    title: '果徽礼遇',
    shortRewardLabel: '35金币 + 5果徽',
    rewards: [
      { kind: 'coins', count: 35 },
      { kind: 'starTokens', count: 5 },
    ],
  },
  {
    day: 3,
    title: '破局帮手',
    shortRewardLabel: '万能券 ×1 + 20币',
    rewards: [
      { kind: 'universalTicket', count: 1 },
      { kind: 'coins', count: 20 },
    ],
  },
  {
    day: 4,
    title: '营业分红',
    shortRewardLabel: '金币 ×50',
    rewards: [{ kind: 'coins', count: 50 }],
  },
  {
    day: 5,
    title: '星光加码',
    shortRewardLabel: '40金币 + 8果徽',
    rewards: [
      { kind: 'coins', count: 40 },
      { kind: 'starTokens', count: 8 },
    ],
  },
  {
    day: 6,
    title: '扭蛋冲刺',
    shortRewardLabel: '60金币 + 10果徽',
    rewards: [
      { kind: 'coins', count: 60 },
      { kind: 'starTokens', count: 10 },
    ],
  },
  {
    day: 7,
    title: '七日大奖',
    shortRewardLabel: '100币 + 15果徽 + 万能券×1',
    rewards: [
      { kind: 'coins', count: 100 },
      { kind: 'starTokens', count: 15 },
      { kind: 'universalTicket', count: 1 },
    ],
  },
];

export const DAILY_QUEST_DEFS: readonly DailyQuestDef[] = [
  {
    id: 'bowl_orders',
    title: '鲜果出餐',
    desc: '在闯关/大师赛累计完成 12 盘订单',
    target: 12,
    rewardLabel: '+25 金币',
    jumpTarget: 'bowl',
    rewards: [{ kind: 'coins', count: 25 }],
  },
  {
    id: 'side_mode',
    title: '换换口味',
    desc: '游玩 1 局每日限定或果切挑战',
    target: 1,
    rewardLabel: '+25币 · 5果徽',
    jumpTarget: 'dailyLimited',
    rewards: [
      { kind: 'coins', count: 25 },
      { kind: 'starTokens', count: 5 },
    ],
  },
  {
    id: 'combo_or_shop',
    title: '金牌店长',
    desc: '达成 3 次连击上菜，或通关 1 局果茶店',
    target: 3,
    rewardLabel: '+25 金币',
    jumpTarget: 'milkTea',
    rewards: [{ kind: 'coins', count: 25 }],
  },
];

export const DAILY_ALL_CLEAR_CHEST_REWARDS: readonly DailyActivityRewardItem[] = [
  { kind: 'coins', count: 30 },
  { kind: 'starTokens', count: 5 },
];
export const DAILY_ALL_CLEAR_CHEST_LABEL = '+30币 · 5果徽';

interface DailyActivityPersisted {
  /** 当前 7 日循环已领取天数（0..7） */
  checkInClaimedDays: number;
  /** 最近一次签到日期 YYYY-MM-DD */
  lastCheckInDate: string;
  /** 最近一次完成今日双倍签到（直领或补领）日期 YYYY-MM-DD */
  lastCheckInDoubleDate: string;
  /** 最近一次首页自动弹出签到面板日期 YYYY-MM-DD */
  lastAutoPopupDate: string;
  /** 每日任务所属日期 YYYY-MM-DD */
  questDate: string;
  questProgress: Partial<Record<DailyQuestId, number>>;
  questClaimed: Partial<Record<DailyQuestId, boolean>>;
  allClearChestClaimed: boolean;
}

export interface CheckInDayView extends CheckInDayDef {
  readonly status: 'claimed' | 'claimable' | 'upcoming';
}

export interface DailyQuestView extends DailyQuestDef {
  readonly progress: number;
  readonly completed: boolean;
  readonly claimed: boolean;
  readonly claimable: boolean;
}

export interface DailyActivitySummary {
  readonly today: string;
  readonly checkInDays: readonly CheckInDayView[];
  readonly canCheckInToday: boolean;
  /** 今日是否可看广告双倍领取（首次双倍直领，或普通签完后当日补领差额） */
  readonly canDoubleTodayCheckIn: boolean;
  readonly currentCycleDay: number;
  readonly quests: readonly DailyQuestView[];
  readonly completedQuestCount: number;
  readonly totalQuestCount: number;
  readonly allClearChestClaimable: boolean;
  readonly allClearChestClaimed: boolean;
  readonly allClearChestLabel: string;
  readonly adMilestoneClaimableCount: number;
  readonly totalClaimableCount: number;
}

export interface DailyRewardGrantResult {
  readonly ok: boolean;
  readonly coinsGranted: number;
  readonly summaryLabel: string;
  readonly balance: number;
}

export function formatDailyDateKey(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function sanitizeNonNegInt(v: unknown, max = 999999): number {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) {
    return 0;
  }
  return Math.min(max, Math.floor(n));
}

function readNormalizedState(now: Date = new Date()): DailyActivityPersisted {
  const today = formatDailyDateKey(now);
  const raw = PersistService.readJSON<Partial<DailyActivityPersisted>>(DAILY_ACTIVITY_STATE_KEY) || {};
  let checkInClaimedDays = sanitizeNonNegInt(raw.checkInClaimedDays, 7);
  const lastCheckInDate = typeof raw.lastCheckInDate === 'string' ? raw.lastCheckInDate : '';
  const lastCheckInDoubleDate = typeof raw.lastCheckInDoubleDate === 'string' ? raw.lastCheckInDoubleDate : '';
  const lastAutoPopupDate = typeof raw.lastAutoPopupDate === 'string' ? raw.lastAutoPopupDate : '';

  // 上一轮第 7 天已在更早日期领完时，新的一天自动开启下一轮 1..7 循环
  if (checkInClaimedDays >= 7 && lastCheckInDate !== '' && lastCheckInDate !== today) {
    checkInClaimedDays = 0;
  }

  const isSameQuestDay = raw.questDate === today;
  const rawProgress = isSameQuestDay && raw.questProgress ? raw.questProgress : {};
  const rawClaimed = isSameQuestDay && raw.questClaimed ? raw.questClaimed : {};

  return {
    checkInClaimedDays,
    lastCheckInDate,
    lastCheckInDoubleDate,
    lastAutoPopupDate,
    questDate: today,
    questProgress: {
      bowl_orders: sanitizeNonNegInt(rawProgress.bowl_orders, 999),
      side_mode: sanitizeNonNegInt(rawProgress.side_mode, 999),
      combo_or_shop: sanitizeNonNegInt(rawProgress.combo_or_shop, 999),
    },
    questClaimed: {
      bowl_orders: Boolean(rawClaimed.bowl_orders),
      side_mode: Boolean(rawClaimed.side_mode),
      combo_or_shop: Boolean(rawClaimed.combo_or_shop),
    },
    allClearChestClaimed: isSameQuestDay ? Boolean(raw.allClearChestClaimed) : false,
  };
}

function writeState(state: DailyActivityPersisted): void {
  PersistService.writeJSON(DAILY_ACTIVITY_STATE_KEY, state);
}

function applyRewardItems(items: readonly DailyActivityRewardItem[]): number {
  let coinsGranted = 0;
  let starTokensGranted = 0;
  let ticketsGranted = 0;
  const bowlTools: Partial<Record<ToolKind, number>> = {};
  const sliceTools: Partial<Record<FruitSliceInventoryToolKind, number>> = {};

  for (const item of items) {
    if (item.kind === 'coins') {
      coinsGranted += item.count;
    } else if (item.kind === 'starTokens') {
      starTokensGranted += item.count;
    } else if (item.kind === 'universalTicket') {
      ticketsGranted += item.count;
    } else if (item.kind === 'bowlTool') {
      bowlTools[item.tool] = (bowlTools[item.tool] ?? 0) + item.count;
    } else if (item.kind === 'fruitSliceTool') {
      sliceTools[item.tool] = (sliceTools[item.tool] ?? 0) + item.count;
    }
  }

  if (coinsGranted > 0) {
    addCoins(coinsGranted);
  }
  if (starTokensGranted > 0) {
    addStarTokens(starTokensGranted);
  }
  if (ticketsGranted > 0) {
    addUniversalToolTickets(ticketsGranted);
  }
  if (Object.keys(bowlTools).length > 0) {
    addTools(bowlTools);
  }
  if (Object.keys(sliceTools).length > 0) {
    addFruitSliceTools(sliceTools);
  }
  return coinsGranted;
}

export function getDailyActivitySummary(now: Date = new Date()): DailyActivitySummary {
  const today = formatDailyDateKey(now);
  const state = readNormalizedState(now);
  const canCheckInToday = state.lastCheckInDate !== today && state.checkInClaimedDays < 7;
  const canDoubleTodayCheckIn =
    canCheckInToday ||
    (state.lastCheckInDate === today && state.lastCheckInDoubleDate !== today && state.checkInClaimedDays >= 1);
  const currentCycleDay = canCheckInToday
    ? state.checkInClaimedDays + 1
    : Math.max(1, Math.min(7, state.checkInClaimedDays));

  const checkInDays: CheckInDayView[] = SEVEN_DAY_CHECKIN_DEFS.map((def) => {
    let status: CheckInDayView['status'] = 'upcoming';
    if (def.day <= state.checkInClaimedDays) {
      status = 'claimed';
    } else if (canCheckInToday && def.day === state.checkInClaimedDays + 1) {
      status = 'claimable';
    }
    return { ...def, status };
  });

  let completedQuestCount = 0;
  let claimableQuestCount = 0;
  const quests: DailyQuestView[] = DAILY_QUEST_DEFS.map((def) => {
    const rawP = state.questProgress[def.id] ?? 0;
    const progress = Math.min(def.target, Math.max(0, rawP));
    const completed = progress >= def.target;
    const claimed = Boolean(state.questClaimed[def.id]);
    const claimable = completed && !claimed;
    if (completed) {
      completedQuestCount += 1;
    }
    if (claimable) {
      claimableQuestCount += 1;
    }
    return {
      ...def,
      progress,
      completed,
      claimed,
      claimable,
    };
  });

  const allClearChestClaimable =
    completedQuestCount >= DAILY_QUEST_DEFS.length && !state.allClearChestClaimed;
  const adMilestoneClaimableCount = getDailyAdMilestoneSummary(now).claimableCount;
  // 红点单一口径：仅统计「免费可领签到 + 已达成任务/全勤宝箱 + 已达档待开的观影宝箱」，严禁为未看视频挂红点
  const totalClaimableCount =
    (canCheckInToday ? 1 : 0) +
    claimableQuestCount +
    (allClearChestClaimable ? 1 : 0) +
    adMilestoneClaimableCount;

  return {
    today,
    checkInDays,
    canCheckInToday,
    canDoubleTodayCheckIn,
    currentCycleDay,
    quests,
    completedQuestCount,
    totalQuestCount: DAILY_QUEST_DEFS.length,
    allClearChestClaimable,
    allClearChestClaimed: state.allClearChestClaimed,
    allClearChestLabel: DAILY_ALL_CLEAR_CHEST_LABEL,
    adMilestoneClaimableCount,
    totalClaimableCount,
  };
}

export function hasAnyClaimableDailyActivity(now: Date = new Date()): boolean {
  return getDailyActivitySummary(now).totalClaimableCount > 0;
}

/**
 * 仅当玩家已通关至少第 1 关（避免首日刚进游戏还没玩就被弹窗打断），且今日尚未签到、尚未自动弹过时，首页自动弹出一次
 */
export function shouldAutoPopupDailyActivityToday(now: Date = new Date()): boolean {
  if (getMaxUnlockedBowlBadgeLevelNumber() < 1) {
    return false;
  }
  const today = formatDailyDateKey(now);
  const state = readNormalizedState(now);
  return state.lastCheckInDate !== today && state.lastAutoPopupDate !== today;
}

export function markDailyActivityAutoPoppedToday(now: Date = new Date()): void {
  const today = formatDailyDateKey(now);
  const state = readNormalizedState(now);
  if (state.lastAutoPopupDate === today) {
    return;
  }
  state.lastAutoPopupDate = today;
  writeState(state);
}

export function claimTodayCheckIn(now: Date = new Date()): DailyRewardGrantResult {
  const today = formatDailyDateKey(now);
  const state = readNormalizedState(now);
  if (state.lastCheckInDate === today || state.checkInClaimedDays >= 7) {
    return { ok: false, coinsGranted: 0, summaryLabel: '', balance: getCoinBalance() };
  }
  const nextDay = state.checkInClaimedDays + 1;
  const def = SEVEN_DAY_CHECKIN_DEFS[nextDay - 1];
  if (!def) {
    return { ok: false, coinsGranted: 0, summaryLabel: '', balance: getCoinBalance() };
  }
  state.checkInClaimedDays = nextDay;
  state.lastCheckInDate = today;
  state.lastAutoPopupDate = today;
  writeState(state);

  const coinsGranted = applyRewardItems(def.rewards);
  return {
    ok: true,
    coinsGranted,
    summaryLabel: `第${def.day}天签到成功：${def.shortRewardLabel}`,
    balance: getCoinBalance(),
  };
}

/**
 * 看广告双倍签到（防万能券膨胀：仅翻倍金币与星光果徽，万能道具券保持 1×）：
 * - 若今日尚未签到：一次性发放当日金币/果徽 2× + 券 1×；
 * - 若今日已普通签到且尚未双倍：补发当日金币/果徽额外 1× 差额。
 */
export function claimTodayCheckInDouble(now: Date = new Date()): DailyRewardGrantResult {
  const today = formatDailyDateKey(now);
  const state = readNormalizedState(now);
  if (state.lastCheckInDoubleDate === today) {
    return { ok: false, coinsGranted: 0, summaryLabel: '', balance: getCoinBalance() };
  }

  const formatRewardParts = (items: readonly DailyActivityRewardItem[]): string => {
    const parts: string[] = [];
    for (const item of items) {
      if (item.kind === 'coins') parts.push(`${item.count}金币`);
      else if (item.kind === 'starTokens') parts.push(`${item.count}果徽`);
      else if (item.kind === 'universalTicket') parts.push(`万能券×${item.count}`);
    }
    return parts.join(' + ');
  };

  // 情况 A：今日首次直接看广告双倍签到
  if (state.lastCheckInDate !== today && state.checkInClaimedDays < 7) {
    const nextDay = state.checkInClaimedDays + 1;
    const def = SEVEN_DAY_CHECKIN_DEFS[nextDay - 1];
    if (!def) {
      return { ok: false, coinsGranted: 0, summaryLabel: '', balance: getCoinBalance() };
    }
    state.checkInClaimedDays = nextDay;
    state.lastCheckInDate = today;
    state.lastCheckInDoubleDate = today;
    state.lastAutoPopupDate = today;
    writeState(state);

    const doubledRewards: DailyActivityRewardItem[] = def.rewards.map((item) => ({
      ...item,
      count: item.kind === 'universalTicket' ? item.count : item.count * 2,
    }));
    const coinsGranted = applyRewardItems(doubledRewards);
    return {
      ok: true,
      coinsGranted,
      summaryLabel: `第${def.day}天双倍签到成功：${formatRewardParts(doubledRewards)}`,
      balance: getCoinBalance(),
    };
  }

  // 情况 B：今日已普通签到，看广告补领金币/果徽 1× 差额
  if (state.lastCheckInDate === today && state.checkInClaimedDays >= 1) {
    const def = SEVEN_DAY_CHECKIN_DEFS[state.checkInClaimedDays - 1];
    if (!def) {
      return { ok: false, coinsGranted: 0, summaryLabel: '', balance: getCoinBalance() };
    }
    state.lastCheckInDoubleDate = today;
    writeState(state);

    const extraRewards: DailyActivityRewardItem[] = def.rewards.filter((item) => item.kind !== 'universalTicket');
    const coinsGranted = applyRewardItems(extraRewards);
    return {
      ok: true,
      coinsGranted,
      summaryLabel: `双倍好礼补领成功：额外 +${formatRewardParts(extraRewards)}`,
      balance: getCoinBalance(),
    };
  }

  return { ok: false, coinsGranted: 0, summaryLabel: '', balance: getCoinBalance() };
}

export function claimDailyQuest(id: DailyQuestId, now: Date = new Date()): DailyRewardGrantResult {
  const state = readNormalizedState(now);
  const def = DAILY_QUEST_DEFS.find((q) => q.id === id);
  if (!def) {
    return { ok: false, coinsGranted: 0, summaryLabel: '', balance: getCoinBalance() };
  }
  const progress = state.questProgress[id] ?? 0;
  if (progress < def.target || state.questClaimed[id]) {
    return { ok: false, coinsGranted: 0, summaryLabel: '', balance: getCoinBalance() };
  }
  state.questClaimed[id] = true;
  writeState(state);

  const coinsGranted = applyRewardItems(def.rewards);
  return {
    ok: true,
    coinsGranted,
    summaryLabel: `任务达成：${def.rewardLabel}`,
    balance: getCoinBalance(),
  };
}

export function claimDailyAllClearChest(now: Date = new Date()): DailyRewardGrantResult {
  const state = readNormalizedState(now);
  const allDone = DAILY_QUEST_DEFS.every((def) => (state.questProgress[def.id] ?? 0) >= def.target);
  if (!allDone || state.allClearChestClaimed) {
    return { ok: false, coinsGranted: 0, summaryLabel: '', balance: getCoinBalance() };
  }
  state.allClearChestClaimed = true;
  writeState(state);

  const coinsGranted = applyRewardItems(DAILY_ALL_CLEAR_CHEST_REWARDS);
  return {
    ok: true,
    coinsGranted,
    summaryLabel: `全勤宝箱开启：${DAILY_ALL_CLEAR_CHEST_LABEL}`,
    balance: getCoinBalance(),
  };
}

function addQuestProgress(id: DailyQuestId, delta: number, now: Date = new Date()): void {
  const step = sanitizeNonNegInt(delta, 999);
  if (step <= 0) {
    return;
  }
  const def = DAILY_QUEST_DEFS.find((q) => q.id === id);
  if (!def) {
    return;
  }
  const state = readNormalizedState(now);
  const prev = state.questProgress[id] ?? 0;
  if (prev >= def.target) {
    // 若跨天后首次写入且旧进度为 0，仍需落盘新日期；已满则无需重复写
    return;
  }
  state.questProgress[id] = Math.min(def.target, prev + step);
  writeState(state);
}

export function recordDailyBowlOrders(count = 1, now?: Date): void {
  addQuestProgress('bowl_orders', count, now);
}

export function recordDailySideModePlay(now?: Date): void {
  addQuestProgress('side_mode', 1, now);
}

export function recordDailyComboOrShopProgress(count = 1, now?: Date): void {
  addQuestProgress('combo_or_shop', count, now);
}
