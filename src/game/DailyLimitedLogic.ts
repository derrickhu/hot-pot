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
export const DAILY_STACK_BLOCK_GAP_X = 16;
export const DAILY_FLAT_COLS = DAILY_CARD_COLS;
export const DAILY_FLAT_ROWS = 3;
export const DAILY_FLAT_CARD_COUNT = DAILY_FLAT_COLS * DAILY_FLAT_ROWS; // 24 = 8 exact triples
export const DAILY_ICE_BOWL_CAPACITY = 3;

export interface DailyLimitedDeal {
  readonly flat: readonly FruitId[];
  readonly stack: readonly FruitId[];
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
  readonly stackStepY: number;
  readonly stackBandGap: number;
  readonly boardTop: number;
  readonly boardHeight: number;
  readonly boardPadTop: number;
  readonly flatRowGap: number;
  readonly flatPanelTop: number;
  readonly flatPanelHeight: number;
  readonly flatAreaY: number;
  readonly bufferSlotSize: number;
  readonly bufferGap: number;
  readonly bufferCenterY: number;
  readonly bufferTopY: number;
  readonly toolsY: number;
  readonly toolButtonSize: number;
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
 * 每日限定发牌器（修复旧版 flatPool.slice(0, 24) 破坏非目标水果 3 倍数约束的隐患）：
 * - flat 区严格由 8 组完整三连（24 张）洗牌而成，绝无无法三消的孤牌；
 * - stack 区所有非目标水果严格成 3 的倍数，目标水果额外提供 +6 容错；
 * - 开局保底顶部 16 张明牌中至少露出 2 张目标水果，前 5 秒即有清晰正反馈。
 */
export function generateDailyLimitedDeal(level: DailyThemeLevelDef, seed: number): DailyLimitedDeal {
  const targetSet = new Set<FruitId>(level.targets.map((t) => t.fruitId));
  const playableFruitIds = getDailyLimitedPlayableFruitIds(level);
  const distractors = playableFruitIds.filter((fruitId) => !targetSet.has(fruitId));

  // 1. 平铺区：严格挑选 8 组非目标水果三连（共 24 张），杜绝切尾巴产生孤牌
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

  // 2. 堆叠区：目标水果 + 严格 3 倍数干扰水果
  const stackCards: FruitId[] = [];
  for (const target of level.targets) {
    const effectiveCopies = Math.max(target.cardCopies, target.requiredCount + 6);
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

  // 3. 开局顶牌露出保底：stack 最后 DAILY_STACK_SLOTS 张即各列顶牌（depthIndex 最大）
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
  const minExposedTargets = Math.min(3, targetCardCount);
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
      const topIdx = topNonTargetIndexes[(k * 5 + 2) % topNonTargetIndexes.length]!;
      [stack[buriedIdx], stack[topIdx]] = [stack[topIdx]!, stack[buriedIdx]!];
      // 防止重复交换同一顶位
      topNonTargetIndexes.splice((k * 5 + 2) % topNonTargetIndexes.length, 1);
      if (topNonTargetIndexes.length === 0) break;
    }
  }

  return { flat, stack };
}

/**
 * 暂存栏同类自动相邻归并：
 * 若暂存栏里已存在同种水果，则直接插到它的右侧紧邻位置（羊了个羊/高分三消标准体验）；
 * 否则追加到队尾。返回实际插入的槽位索引。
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
 * 满格绝杀判定：当暂存栏已满（例如 7/7），但新点的非目标水果在暂存栏里已有 >= 2 张同类，
 * 则允许直接触发「绝杀三消」清出 2 格，而不是冤枉判负！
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
 * 响应式双屏排版（19.5:9 全面屏与 16:9 紧凑屏均严格零重叠、零死区）
 */
export function computeDailyLimitedLayout(
  _W: number,
  H: number,
  safeTop: number,
  bowlCount: number,
  maxStackDepth = 8,
): DailyLimitedLayout {
  const compact = H < 1460;
  const hudY = Math.round(safeTop + (compact ? 34 : 42));

  const plateSize = bowlCount <= 4 ? (compact ? 102 : 112) : (compact ? 92 : 104);
  const plateGap = bowlCount <= 4 ? 22 : 16;
  const plateCenterY = Math.round(hudY + (compact ? 100 : 120));

  const progressY = Math.round(plateCenterY + plateSize / 2 + (compact ? 22 : 28));

  const cardW = compact ? 70 : 72;
  const cardH = compact ? 68 : 76;
  const cardGap = 8;
  const stackStepY = compact ? 11 : 15;
  const stackBandGap = compact ? 20 : 30;
  const boardPadTop = compact ? 26 : 34;
  const boardPadBottom = compact ? 24 : 32;

  const bandHeight = Math.max(1, maxStackDepth) * stackStepY + cardH;
  const boardTop = Math.round(progressY + (compact ? 22 : 26));
  const boardHeight = Math.round(boardPadTop + bandHeight * 2 + stackBandGap + boardPadBottom);

  const flatRowGap = compact ? 6 : 10;
  const flatPadY = compact ? 14 : 18;
  const flatPanelTop = Math.round(boardTop + boardHeight + (compact ? 14 : 20));
  const flatPanelHeight = DAILY_FLAT_ROWS * cardH + (DAILY_FLAT_ROWS - 1) * flatRowGap + flatPadY * 2;
  const flatAreaY = flatPanelTop + flatPadY;

  const bufferSlotSize = 76;
  const bufferGap = 8;
  const toolButtonSize = compact ? 124 : 136;
  const toolsY = Math.round(H - (compact ? 84 : 104));

  // 将暂存栏均匀安放在平铺区底部与道具圆钮顶部之间的黄金居中位
  const flatBottom = flatPanelTop + flatPanelHeight;
  const toolsTop = toolsY - toolButtonSize / 2 - 14;
  const idealBufferCenter = Math.round((flatBottom + toolsTop) / 2);
  const minBufferCenter = flatBottom + bufferSlotSize / 2 + 24;
  const maxBufferCenter = toolsTop - bufferSlotSize / 2 - 20;
  const bufferCenterY = Math.max(minBufferCenter, Math.min(maxBufferCenter, idealBufferCenter));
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
    flatRowGap,
    flatPanelTop,
    flatPanelHeight,
    flatAreaY,
    bufferSlotSize,
    bufferGap,
    bufferCenterY,
    bufferTopY,
    toolsY,
    toolButtonSize,
  };
}
