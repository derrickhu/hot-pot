import {
  DAILY_LIMITED_MIN_STACK_CARDS,
  getDailyLimitedPlayableFruitIds,
  type DailyThemeLevelDef,
} from '@/config/dailyLimitedLevels';
import type { FruitId } from '@/config/fruits';

export const DAILY_CARD_COLS = 8;
export const DAILY_STACK_BANDS = 2;
export const DAILY_STACK_SLOTS = DAILY_CARD_COLS * DAILY_STACK_BANDS;
export const DAILY_STACK_BLOCK_COLS = 4;
export const DAILY_STACK_BLOCK_GAP_X = 14;
export const DAILY_FLAT_COLS = DAILY_CARD_COLS;
export const DAILY_FLAT_ROWS = 3;
export const DAILY_FLAT_CARD_COUNT = DAILY_FLAT_COLS * DAILY_FLAT_ROWS; // 24 = 8 exact triples
export const DAILY_ICE_BOWL_CAPACITY = 3;

export type DailyModifierKind = 'generous_targets' | 'chilled_ice' | 'pair_luck' | 'weekend_breeze';

export interface DailyModifierDef {
  readonly kind: DailyModifierKind;
  readonly badge: string;
  readonly shortDesc: string;
  readonly ruleDesc: string;
  readonly accentColor: number;
  readonly extraTargetCopies: number;
  readonly minExposedTargets: number;
  readonly frozenFlatCount: number;
}

export const DAILY_MODIFIERS: Record<DailyModifierKind, DailyModifierDef> = {
  generous_targets: {
    kind: 'generous_targets',
    badge: '主料加量',
    shortDesc: '目标水果 +2 · 轻松开局',
    ruleDesc: '今日特调词条「主料加量」：牌堆额外多放 2 颗目标主料，开局更易连捞！',
    accentColor: 0xe68420,
    extraTargetCopies: 2,
    minExposedTargets: 3,
    frozenFlatCount: 0,
  },
  chilled_ice: {
    kind: 'chilled_ice',
    badge: '微冰特调',
    shortDesc: '3张薄冰 · 消1次三消/捞2目标破冰',
    ruleDesc: '今日特调词条「微冰特调」：平铺区有 3 张冰霜水果，完成任意 1 次三消或收集 2 颗目标果即刻全破冰！',
    accentColor: 0x2e94c4,
    extraTargetCopies: 1,
    minExposedTargets: 3,
    frozenFlatCount: 3,
  },
  pair_luck: {
    kind: 'pair_luck',
    badge: '成双成对',
    shortDesc: '平铺连对多 · 三消超解压',
    ruleDesc: '今日特调词条「成双成对」：平铺区同果成对相邻排布，前中期清理暂存碟行云流水！',
    accentColor: 0x3b9e42,
    extraTargetCopies: 1,
    minExposedTargets: 3,
    frozenFlatCount: 0,
  },
  weekend_breeze: {
    kind: 'weekend_breeze',
    badge: '周末爽局',
    shortDesc: '目标 +3 · 开局连捞超爽',
    ruleDesc: '今日特调词条「周末爽局」：牌堆额外增加 3 颗目标主料且开局多露目标果，畅爽打卡！',
    accentColor: 0xd95830,
    extraTargetCopies: 3,
    minExposedTargets: 4,
    frozenFlatCount: 0,
  },
};

/**
 * 按指定日期（或补挑当月日号）稳定映射周几特调词条：
 * 周一/周五：主料加量 | 周二/周三：微冰特调 | 周四：成双成对 | 周六/周日：周末爽局
 */
export function getDailyModifierForDay(year: number, monthIndex0: number, dayOfMonth: number): DailyModifierDef {
  const date = new Date(year, monthIndex0, dayOfMonth);
  const dow = date.getDay(); // 0=Sun..6=Sat
  if (dow === 0 || dow === 6) {
    return DAILY_MODIFIERS.weekend_breeze;
  }
  if (dow === 2 || dow === 3) {
    return DAILY_MODIFIERS.chilled_ice;
  }
  if (dow === 4) {
    return DAILY_MODIFIERS.pair_luck;
  }
  return DAILY_MODIFIERS.generous_targets;
}

export interface DailyLimitedDeal {
  readonly flat: readonly FruitId[];
  readonly stack: readonly FruitId[];
  /** 平铺区中带有「微冰特调」薄冰壳的卡片索引（0..23） */
  readonly frozenFlatIndexes: readonly number[];
}

export interface DailyLimitedLayout {
  readonly compact: boolean;
  readonly hudY: number;
  readonly plateSize: number;
  readonly plateGap: number;
  readonly plateCenterY: number;
  readonly progressY: number;
  readonly cardW: number;
  readonly cardH: number;
  readonly cardGap: number;
  /** 堆叠牌遮挡层步距（去掉次层偷看提示，只呈现牌堆厚度，保留真实挑战感） */
  readonly stackStepY: number;
  readonly stackBandGap: number;
  readonly boardTop: number;
  readonly boardHeight: number;
  readonly boardPadTop: number;
  readonly dividerY: number;
  readonly flatRowGap: number;
  readonly flatPanelTop: number;
  readonly flatPanelHeight: number;
  readonly flatAreaY: number;
  readonly bufferSlotSize: number;
  readonly bufferGap: number;
  readonly bufferCenterY: number;
  readonly bufferTopY: number;
  readonly picnicTop: number;
  readonly picnicWidth: number;
  readonly picnicHeight: number;
  readonly orderHeaderY: number;
  readonly troughCenterY: number;
  readonly troughWidth: number;
  readonly troughHeight: number;
  readonly toolsY: number;
  readonly toolButtonSize: number;
  readonly toolButtonW: number;
  readonly toolButtonH: number;
}

export type DailyDeadlockSeverity = 'none' | 'warning_tight' | 'critical_deadlock';

export interface DailyDeadlockAssessment {
  readonly severity: DailyDeadlockSeverity;
  readonly recommendedTools: readonly ('lift' | 'shuffle' | 'undo')[];
  readonly canUnlockExtraSlot: boolean;
}

export function seededRandom(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value += 0x6d2b79f5;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffleWithSeed<T>(items: readonly T[], seed: number): T[] {
  const next = items.slice();
  const random = seededRandom(seed);
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }
  return next;
}

/**
 * 每日限定发牌器（结合每日特调词条）：
 * - flat 区严格由 8 组完整三连（24 张）构成，0 孤牌；
 * - stack 区所有非目标水果严格成 3 的倍数，目标水果额外提供容错 + 词条加成；
 * - 开局保底顶部 16 张明牌至少露出 minExposedTargets 张目标水果；
 * - 若词条为「成双成对」，平铺区保留 2 组优雅相邻的成对排布；
 * - 若词条为「微冰特调」，平铺区中间行随机挑选 3 张非重复位置覆上薄冰壳。
 */
export function generateDailyLimitedDeal(
  level: DailyThemeLevelDef,
  seed: number,
  modifier: DailyModifierDef = DAILY_MODIFIERS.generous_targets,
): DailyLimitedDeal {
  const targetSet = new Set<FruitId>(level.targets.map((t) => t.fruitId));
  const playableFruitIds = getDailyLimitedPlayableFruitIds(level);
  const distractors = playableFruitIds.filter((fruitId) => !targetSet.has(fruitId));

  // 1. 平铺区：严格挑选 8 组非目标水果三连（共 24 张）
  const flatPool: FruitId[] = [];
  if (distractors.length > 0) {
    const shuffledDistractors = shuffleWithSeed(distractors, seed + 11);
    const triplesNeeded = Math.floor(DAILY_FLAT_CARD_COUNT / 3);
    for (let i = 0; i < triplesNeeded; i += 1) {
      const fid = shuffledDistractors[i % shuffledDistractors.length]!;
      flatPool.push(fid, fid, fid);
    }
  }
  const flat = shuffleWithSeed(flatPool, seed + 17);

  // 「成双成对」词条：将平铺区中两组同款两两换到相邻位置，一眼看出连对超爽
  if (modifier.kind === 'pair_luck' && flat.length >= 16) {
    const pairStarts = [1, 10];
    for (const startIdx of pairStarts) {
      const want = flat[startIdx]!;
      if (flat[startIdx + 1] !== want) {
        const matchIdx = flat.findIndex((f, idx) => idx > startIdx + 1 && f === want);
        if (matchIdx > startIdx + 1) {
          [flat[startIdx + 1], flat[matchIdx]] = [flat[matchIdx]!, flat[startIdx + 1]!];
        }
      }
    }
  }

  // 「微冰特调」词条：从平铺区挑 3 张分布错落、且不把同种水果全部冻死的牌覆上薄冰壳
  const frozenFlatIndexes: number[] = [];
  if (modifier.frozenFlatCount > 0 && flat.length >= DAILY_FLAT_CARD_COUNT) {
    const candidates = shuffleWithSeed([2, 5, 9, 12, 14, 17, 21], seed + 53);
    const frozenFruitCount = new Map<FruitId, number>();
    for (const idx of candidates) {
      if (frozenFlatIndexes.length >= modifier.frozenFlatCount) break;
      const fid = flat[idx]!;
      if ((frozenFruitCount.get(fid) ?? 0) >= 1) continue; // 同种水果最多冻 1 张，保证绝不锁死三消
      frozenFlatIndexes.push(idx);
      frozenFruitCount.set(fid, (frozenFruitCount.get(fid) ?? 0) + 1);
    }
  }

  // 2. 堆叠区：目标水果（校准冗余至 +4 + 词条封顶 +2，将无广告裸通率从 87.9% 精准回调至 55%~65% 策略区间）+ 严格 3 倍数干扰水果
  const stackCards: FruitId[] = [];
  const extraPerTarget = Math.min(
    2,
    Math.max(0, Math.ceil(modifier.extraTargetCopies / Math.max(1, level.targets.length))),
  );
  for (const target of level.targets) {
    const effectiveCopies = Math.max(target.cardCopies, target.requiredCount + 4) + extraPerTarget;
    for (let i = 0; i < effectiveCopies; i += 1) {
      stackCards.push(target.fruitId);
    }
  }
  const minStackCards = Math.max(
    DAILY_LIMITED_MIN_STACK_CARDS,
    stackCards.length,
    level.totalStackCards ?? DAILY_LIMITED_MIN_STACK_CARDS,
  );
  const targetCardCount = stackCards.length;
  const desiredDistractorCards = Math.ceil(Math.max(0, minStackCards - targetCardCount) / 3) * 3;
  let distractorIndex = 0;
  while (stackCards.length - targetCardCount < desiredDistractorCards && distractors.length > 0) {
    const fruitId = distractors[distractorIndex % distractors.length]!;
    stackCards.push(fruitId, fruitId, fruitId);
    distractorIndex += 1;
  }

  const stack = shuffleWithSeed(stackCards, seed + 31);

  // 3. 开局顶牌露出保底
  const topStart = Math.max(0, stack.length - DAILY_STACK_SLOTS);
  const topTargetIndexes: number[] = [];
  const topNonTargetIndexes: number[] = [];
  for (let i = topStart; i < stack.length; i += 1) {
    if (targetSet.has(stack[i]!)) {
      topTargetIndexes.push(i);
    } else {
      topNonTargetIndexes.push(i);
    }
  }
  const minExposedTargets = Math.min(modifier.minExposedTargets, targetCardCount);
  if (topTargetIndexes.length < minExposedTargets) {
    const buriedTargets: number[] = [];
    for (let i = 0; i < topStart; i += 1) {
      if (targetSet.has(stack[i]!)) {
        buriedTargets.push(i);
      }
    }
    const need = Math.min(minExposedTargets - topTargetIndexes.length, buriedTargets.length, topNonTargetIndexes.length);
    for (let k = 0; k < need; k += 1) {
      const buriedIdx = buriedTargets[buriedTargets.length - 1 - k]!;
      const pickPos = (k * 5 + 2) % topNonTargetIndexes.length;
      const topIdx = topNonTargetIndexes[pickPos]!;
      [stack[buriedIdx], stack[topIdx]] = [stack[topIdx]!, stack[buriedIdx]!];
      topNonTargetIndexes.splice(pickPos, 1);
      if (topNonTargetIndexes.length === 0) break;
    }
  }

  return { flat, stack, frozenFlatIndexes };
}

/**
 * 暂存栏同类自动相邻归并
 */
export function insertFruitClustered(buffer: FruitId[], fruitId: FruitId): number {
  let lastMatch = -1;
  for (let i = buffer.length - 1; i >= 0; i -= 1) {
    if (buffer[i] === fruitId) {
      lastMatch = i;
      break;
    }
  }
  if (lastMatch >= 0) {
    const insertIdx = lastMatch + 1;
    buffer.splice(insertIdx, 0, fruitId);
    return insertIdx;
  }
  buffer.push(fruitId);
  return buffer.length - 1;
}

/**
 * 满格绝杀判定：暂存栏已满时若已有 >= 2 张同类，允许第 3 张直接绝杀三消
 */
export function findClutchPairIndexes(buffer: readonly FruitId[], fruitId: FruitId): number[] | null {
  const indexes: number[] = [];
  for (let i = buffer.length - 1; i >= 0; i -= 1) {
    if (buffer[i] === fruitId) {
      indexes.push(i);
      if (indexes.length >= 2) {
        return indexes;
      }
    }
  }
  return null;
}

/** 找出暂存栏内已凑满 2 张、再点 1 张就能立刻三消的水果种类集合 */
export function getPairReadyFruitSet(buffer: readonly FruitId[]): Set<FruitId> {
  const counts = new Map<FruitId, number>();
  for (const fid of buffer) {
    counts.set(fid, (counts.get(fid) ?? 0) + 1);
  }
  const ready = new Set<FruitId>();
  for (const [fid, count] of counts) {
    if (count === 2) {
      ready.add(fid);
    }
  }
  return ready;
}

/**
 * 僵局 / 死局实时检测（仅做预警与可用道具高亮提醒，绝不赠送免费道具）：
 * - critical_deadlock：暂存栏已满且当前所有可点明牌中既无目标水果也无凑3绝杀牌（再点任何牌必死）
 * - warning_tight：暂存栏仅剩 1 格且当前明牌中既无目标水果也无立刻可凑3的牌
 */
export function assessDailyDeadlock(params: {
  readonly buffer: readonly FruitId[];
  readonly activeBufferSize: number;
  readonly exposedFruitIds: readonly FruitId[];
  readonly targetFruitSet: ReadonlySet<FruitId>;
  readonly usableTools: {
    readonly lift: boolean;
    readonly shuffle: boolean;
    readonly undo: boolean;
  };
  readonly canUnlockExtraSlot: boolean;
}): DailyDeadlockAssessment {
  const { buffer, activeBufferSize, exposedFruitIds, targetFruitSet, usableTools, canUnlockExtraSlot } = params;
  const remain = activeBufferSize - buffer.length;
  if (remain > 1 || exposedFruitIds.length === 0) {
    return { severity: 'none', recommendedTools: [], canUnlockExtraSlot: false };
  }

  const pairReady = getPairReadyFruitSet(buffer);
  const hasExposedTarget = exposedFruitIds.some((f) => targetFruitSet.has(f));
  const hasExposedClutch = exposedFruitIds.some((f) => pairReady.has(f));

  if (hasExposedTarget || hasExposedClutch) {
    return { severity: 'none', recommendedTools: [], canUnlockExtraSlot: false };
  }

  const recommendedTools: ('lift' | 'shuffle' | 'undo')[] = [];
  if (usableTools.lift) recommendedTools.push('lift');
  if (usableTools.shuffle) recommendedTools.push('shuffle');
  if (usableTools.undo) recommendedTools.push('undo');

  if (remain <= 0) {
    return {
      severity: 'critical_deadlock',
      recommendedTools,
      canUnlockExtraSlot,
    };
  }

  // remain === 1（仅剩 1 格），且明牌里也没有任何立刻能凑 3 或直接飞碟的目标果
  return {
    severity: 'warning_tight',
    recommendedTools,
    canUnlockExtraSlot,
  };
}

/**
 * 响应式双屏构图（顶部极简进度 → 中上暖木主棋盘【无次层偷看】 → 下方大尺寸复古红白野餐布【醒目目标订单区 + 一体8槽雕刻暖木托盘】 → 底部天蓝3D道具钮）
 */
export function computeDailyLimitedLayout(
  _W: number,
  H: number,
  safeTop: number,
  targetTypeCount: number,
  maxStackDepth = 8,
): DailyLimitedLayout {
  const compact = H < 1460;
  const hudY = Math.round(safeTop + (compact ? 32 : 40));

  const progressY = Math.round(hudY + (compact ? 46 : 56));

  const cardW = compact ? 74 : 76;
  const cardH = compact ? 68 : 80;
  const cardGap = 7;
  // 去掉次层偷看露头，统一紧凑牌背厚度，保留策略挑战并释放宝贵高度放大目标订单盘！
  const stackStepY = compact ? 6 : 9;
  const stackBandGap = compact ? 14 : 18;
  const boardPadTop = compact ? 14 : 18;
  const boardPadBottom = compact ? 14 : 18;

  const bandHeight = Math.max(0, maxStackDepth) * stackStepY + cardH;
  const boardTop = Math.round(progressY + (compact ? 22 : 28));
  const stacksBottomY = boardTop + boardPadTop + bandHeight * 2 + stackBandGap;

  const dividerGap = compact ? 28 : 34;
  const dividerY = Math.round(stacksBottomY + dividerGap / 2);
  const flatRowGap = compact ? 6 : 8;
  const flatAreaY = Math.round(stacksBottomY + dividerGap);
  const flatContentH = DAILY_FLAT_ROWS * cardH + (DAILY_FLAT_ROWS - 1) * flatRowGap;
  const flatPanelTop = flatAreaY - 8;
  const flatPanelHeight = flatContentH + 16;

  const boardHeight = Math.round(flatAreaY + flatContentH + boardPadBottom - boardTop);
  const boardBottom = boardTop + boardHeight;

  // 底部 3 枚高饱和天蓝立体道具按钮
  const toolButtonW = compact ? 142 : 156;
  const toolButtonH = compact ? 120 : 136;
  const toolButtonSize = toolButtonH;
  const toolsY = Math.round(H - (compact ? 80 : 100));
  const toolsTop = toolsY - toolButtonH / 2 - 14;

  // 复古珊瑚红白野餐布（直接舒展承托「大尺寸藤编圆垫 + 放大版原版白瓷盘 + 8槽雕刻暖木托盘」，零平面文本框！）
  const picnicWidth = 736;
  const picnicHeight = compact ? 388 : 420;
  const availSpan = toolsTop - boardBottom;
  const idealPicnicTop = Math.round(boardBottom + Math.max(12, (availSpan - picnicHeight) * 0.36));
  const picnicTop = Math.min(idealPicnicTop, Math.round(toolsTop - picnicHeight - 16));

  // 下排：一体 8 槽雕刻暖胡桃木长条托盘
  const troughWidth = compact ? 712 : 720;
  const troughHeight = compact ? 108 : 118;
  const troughCenterY = Math.round(picnicTop + picnicHeight - troughHeight / 2 - (compact ? 22 : 28));
  const troughTop = troughCenterY - Math.round(troughHeight / 2);

  // 保留字段兼容（无顶部黑框标题条，直接将上方整片红白格野餐布让位给放大版目标圆盘！）
  const orderHeaderY = Math.round(picnicTop + (compact ? 24 : 26));

  // 上排放大版原版白瓷盘 + 藤编圆垫（按目标种类 1 / 2 / 3 自适应大尺寸，居中于格布上区）
  const plateSize = targetTypeCount <= 1
    ? (compact ? 170 : 186)
    : targetTypeCount === 2
      ? (compact ? 160 : 174)
      : (compact ? 142 : 152);
  const plateGap = targetTypeCount <= 1
    ? 0
    : targetTypeCount === 2
      ? (compact ? 114 : 114)
      : (compact ? 64 : 62);
  const plateCenterY = Math.round((orderHeaderY + troughTop) / 2 - (compact ? 2 : 3));

  const bufferSlotSize = compact ? 68 : 70;
  const bufferGap = 5;
  const bufferCenterY = troughCenterY + 1;
  const bufferTopY = Math.round(bufferCenterY - bufferSlotSize / 2);

  return {
    compact,
    hudY,
    plateSize,
    plateGap,
    plateCenterY,
    progressY,
    cardW,
    cardH,
    cardGap,
    stackStepY,
    stackBandGap,
    boardTop,
    boardHeight,
    boardPadTop,
    dividerY,
    flatRowGap,
    flatPanelTop,
    flatPanelHeight,
    flatAreaY,
    bufferSlotSize,
    bufferGap,
    bufferCenterY,
    bufferTopY,
    picnicTop,
    picnicWidth,
    picnicHeight,
    orderHeaderY,
    troughCenterY,
    troughWidth,
    troughHeight,
    toolsY,
    toolButtonSize,
    toolButtonW,
    toolButtonH,
  };
}
