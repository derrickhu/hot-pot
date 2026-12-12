import {
  getMilkTeaShopLevelDef,
  type MilkTeaShopCrateSeal,
  type MilkTeaShopLevelDef,
} from '@/config/milkTeaShopLevels';
import type { MilkTeaShopDrinkDef } from '@/config/milkTeaTrayAssets';

export const MILK_TEA_BOARD_COLS = 4;
export const MILK_TEA_BOARD_ROWS = 6;
export const MILK_TEA_TRAY_CAPACITY = 6;

export type EngineCellBlocker =
  | { kind: 'crate'; seal: MilkTeaShopCrateSeal }
  | { readonly kind: 'coin'; readonly cost: number }
  | { readonly kind: 'ad' }
  | { readonly kind: 'share' };

export interface EngineTray {
  readonly id: number;
  drinks: string[];
}

export interface EngineBoardCell {
  readonly index: number;
  readonly row: number;
  readonly col: number;
  tray: EngineTray | null;
  blocker: EngineCellBlocker | null;
}

export interface EngineMergeMove {
  readonly sourceCellIndex: number;
  readonly targetCellIndex: number;
  readonly drinkId: string;
  readonly sourceSlot: number;
  readonly targetSlot: number;
  readonly staggerIndex: number;
}

export interface LevelTopologyAudit {
  readonly level: number;
  readonly freeCellCount: number;
  readonly connectedComponentCount: number;
  readonly isolatedFreeCells: ReadonlyArray<{ row: number; col: number }>;
  readonly overlappingCells: ReadonlyArray<{ row: number; col: number }>;
  readonly unreachableCrates: ReadonlyArray<{ row: number; col: number }>;
  readonly ok: boolean;
}

export function getBoardNeighbors(board: readonly EngineBoardCell[], cellIndex: number): EngineBoardCell[] {
  const cell = board[cellIndex];
  if (!cell) return [];
  const res: EngineBoardCell[] = [];
  const dirs = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ] as const;
  for (const [dr, dc] of dirs) {
    const r = cell.row + dr;
    const c = cell.col + dc;
    if (r >= 0 && r < MILK_TEA_BOARD_ROWS && c >= 0 && c < MILK_TEA_BOARD_COLS) {
      const nb = board[r * MILK_TEA_BOARD_COLS + c];
      if (nb) res.push(nb);
    }
  }
  return res;
}

/** 校验关卡棋盘拓扑：严格 0 重叠、0 孤岛死格、初始空格单一四连通、所有木箱沿合法路径可达 */
export function validateMilkTeaLevelTopology(levelDef: MilkTeaShopLevelDef): LevelTopologyAudit {
  const crateKeys = new Set<string>();
  const paidKeys = new Set<string>();
  const overlapping: Array<{ row: number; col: number }> = [];

  for (const b of levelDef.blockers) {
    crateKeys.add(`${b.row},${b.col}`);
  }
  for (const u of levelDef.unlockCells) {
    const k = `${u.row},${u.col}`;
    paidKeys.add(k);
    if (crateKeys.has(k)) {
      overlapping.push({ row: u.row, col: u.col });
    }
  }

  const freeSet = new Set<string>();
  const freeList: Array<{ row: number; col: number }> = [];
  for (let r = 0; r < MILK_TEA_BOARD_ROWS; r += 1) {
    for (let c = 0; c < MILK_TEA_BOARD_COLS; c += 1) {
      const k = `${r},${c}`;
      if (!crateKeys.has(k) && !paidKeys.has(k)) {
        freeSet.add(k);
        freeList.push({ row: r, col: c });
      }
    }
  }

  const dirs = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ] as const;

  const isolated: Array<{ row: number; col: number }> = [];
  for (const cell of freeList) {
    const hasFreeNb = dirs.some(([dr, dc]) => freeSet.has(`${cell.row + dr},${cell.col + dc}`));
    if (!hasFreeNb) {
      isolated.push(cell);
    }
  }

  // BFS count connected components of free cells
  const visited = new Set<string>();
  let compCount = 0;
  for (const start of freeList) {
    const sk = `${start.row},${start.col}`;
    if (visited.has(sk)) continue;
    compCount += 1;
    const q: Array<{ row: number; col: number }> = [start];
    visited.add(sk);
    while (q.length > 0) {
      const cur = q.shift()!;
      for (const [dr, dc] of dirs) {
        const nk = `${cur.row + dr},${cur.col + dc}`;
        if (freeSet.has(nk) && !visited.has(nk)) {
          visited.add(nk);
          q.push({ row: cur.row + dr, col: cur.col + dc });
        }
      }
    }
  }

  // Reachability of crates from free cells (cracking adjacent crates opens them progressively)
  const reachable = new Set<string>(freeSet);
  let expanded = true;
  while (expanded) {
    expanded = false;
    for (const b of levelDef.blockers) {
      const bk = `${b.row},${b.col}`;
      if (reachable.has(bk)) continue;
      if (dirs.some(([dr, dc]) => reachable.has(`${b.row + dr},${b.col + dc}`))) {
        reachable.add(bk);
        expanded = true;
      }
    }
  }
  const unreachableCrates = levelDef.blockers
    .filter((b) => !reachable.has(`${b.row},${b.col}`))
    .map((b) => ({ row: b.row, col: b.col }));

  const ok =
    overlapping.length === 0
    && isolated.length === 0
    && compCount === 1
    && unreachableCrates.length === 0;

  return {
    level: levelDef.level,
    freeCellCount: freeList.length,
    connectedComponentCount: compCount,
    isolatedFreeCells: isolated,
    overlappingCells: overlapping,
    unreachableCrates,
    ok,
  };
}

function circularHueDistance(a: number, b: number): number {
  const diff = Math.abs(a - b) % 360;
  return diff > 180 ? 360 - diff : diff;
}

function drinkPerceptualDistance(a: MilkTeaShopDrinkDef, b: MilkTeaShopDrinkDef): number {
  const hueDist = circularHueDistance(a.hueDeg, b.hueDeg);
  const familyBonus = a.hueFamily === b.hueFamily ? -90 : 35;
  const valueBonus = a.valueTier === b.valueTier ? 0 : 28;
  // Special high-contrast iconic vessels (coconut brown-white, watermelon two-tone, brown sugar boba)
  const specialBonus =
    a.hueFamily === 'coconut' || b.hueFamily === 'coconut'
    || a.hueFamily === 'watermelon' || b.hueFamily === 'watermelon'
    || a.hueFamily === 'brown' || b.hueFamily === 'brown'
      ? 24
      : 0;
  return hueDist + familyBonus + valueBonus + specialBonus;
}

/**
 * 同局色距守卫选杯器：
 * 1. 新解锁饮品必出，给玩家即时的升级新鲜感；
 * 2. 其余名额采用「最大最小感知距离（Max-Min Color Distance）」贪心挑选 + 轻微随机扰动，
 *    确保同屏 3–7 款饮品色相、明度、器皿轮廓极致分明，彻底杜绝红粉/绿绿撞车。
 */
export function pickDistinctRoundDrinks(
  allDrinks: readonly MilkTeaShopDrinkDef[],
  levelDef: MilkTeaShopLevelDef,
  targetCount: number,
  nextRandom: () => number,
): MilkTeaShopDrinkDef[] {
  const unlockedCount = Math.min(levelDef.unlockedDrinkCount, allDrinks.length);
  const count = Math.min(Math.max(1, targetCount), unlockedCount);
  const pool = allDrinks.slice(0, unlockedCount);
  if (count >= pool.length) {
    return shuffleList(pool, nextRandom);
  }

  const prevUnlocked = levelDef.level <= 1
    ? 0
    : Math.min(getMilkTeaShopLevelDef(levelDef.level - 1).unlockedDrinkCount, unlockedCount);

  const selected: MilkTeaShopDrinkDef[] = [];
  const chosenIds = new Set<string>();

  // 1. 新解锁招牌饮品必进本局
  if (levelDef.level > 1 && prevUnlocked < unlockedCount) {
    const newlyUnlocked = shuffleList(allDrinks.slice(prevUnlocked, unlockedCount), nextRandom);
    for (const d of newlyUnlocked) {
      if (selected.length < count) {
        selected.push(d);
        chosenIds.add(d.id);
      }
    }
  }

  // 2. 若尚无起始饮品，随机选 1 个高区分度种子
  if (selected.length === 0) {
    const first = pool[nextRandom() % pool.length]!;
    selected.push(first);
    chosenIds.add(first.id);
  }

  // 3. 贪心最大化与已选集合的最小视觉距离（带极小随机打破平手，保证局局有变化且绝不撞色）
  while (selected.length < count) {
    const remaining = pool.filter((d) => !chosenIds.has(d.id));
    if (remaining.length === 0) break;
    let best: MilkTeaShopDrinkDef = remaining[0]!;
    let bestScore = Number.NEGATIVE_INFINITY;
    for (const cand of remaining) {
      let minDist = Number.POSITIVE_INFINITY;
      let sumDist = 0;
      for (const s of selected) {
        const dist = drinkPerceptualDistance(cand, s);
        if (dist < minDist) minDist = dist;
        sumDist += dist;
      }
      const jitter = (nextRandom() % 17) - 8; // ±8 轻扰动保证重复玩不单调
      const score = minDist * 3 + (sumDist / selected.length) * 0.4 + jitter;
      if (score > bestScore) {
        bestScore = score;
        best = cand;
      }
    }
    selected.push(best);
    chosenIds.add(best.id);
  }

  return shuffleList(selected, nextRandom);
}

function shuffleList<T>(items: readonly T[], nextRandom: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = nextRandom() % (i + 1);
    [arr[i], arr[j]] = [arr[j]!, arr[i]!];
  }
  return arr;
}

function countDrinkIds(drinks: readonly string[], drinkId: string): number {
  let c = 0;
  for (const id of drinks) {
    if (id === drinkId) c += 1;
  }
  return c;
}

function compactDrinkIds(drinks: readonly string[], drinkId: string): string[] {
  const same: string[] = [];
  const other: string[] = [];
  for (const id of drinks) {
    if (id === drinkId) same.push(id);
    else other.push(id);
  }
  return [...same, ...other];
}

function getDrinkSlots(drinks: readonly string[], drinkId: string): number[] {
  const slots: number[] = [];
  for (let i = 0; i < drinks.length; i += 1) {
    if (drinks[i] === drinkId) slots.push(i);
  }
  return slots;
}

interface SwapCandidate {
  readonly neighborIndex: number;
  readonly sharedDrinkId: string;
  readonly targetSharedCount: number;
  readonly targetFillCount: number;
  readonly sharedToMoveCount: number;
  readonly otherToMoveCount: number;
}

/**
 * 第一跳：新落盘与相邻已有托盘交换整理（共有饮品集中到更接近 6/6 的已有盘，杂色换回新落盘）。
 * 返回具体飞杯列表与受影响格子索引（供后续多跳连锁计算）。
 */
export function buildPrimarySwapMoves(
  board: readonly EngineBoardCell[],
  placedCellIndex: number,
): { moves: EngineMergeMove[]; touchedCells: number[]; willEmptyPlaced: boolean } {
  const placedCell = board[placedCellIndex];
  const placedTray = placedCell?.tray;
  if (!placedCell || !placedTray) {
    return { moves: [], touchedCells: [], willEmptyPlaced: false };
  }

  const moves: EngineMergeMove[] = [];
  const touched = new Set<number>([placedCellIndex]);
  let stagger = 0;
  const simulatedPlaced = [...placedTray.drinks];
  const neighbors = getBoardNeighbors(board, placedCellIndex).filter((n) => n.tray !== null);
  const simulatedTargets = new Map<number, string[]>();
  for (const nb of neighbors) {
    if (nb.tray) simulatedTargets.set(nb.index, [...nb.tray.drinks]);
  }

  const pendingNbs = new Set(neighbors.map((n) => n.index));
  while (pendingNbs.size > 0 && simulatedPlaced.length > 0) {
    let best: SwapCandidate | null = null;
    for (const nbIdx of pendingNbs) {
      const targetDrinks = simulatedTargets.get(nbIdx);
      if (!targetDrinks) continue;
      for (const drinkId of new Set(simulatedPlaced)) {
        const targetSharedCount = countDrinkIds(targetDrinks, drinkId);
        if (targetSharedCount <= 0) continue;
        const placedSharedCount = countDrinkIds(simulatedPlaced, drinkId);
        const sharedToMoveCount = Math.min(placedSharedCount, Math.max(0, MILK_TEA_TRAY_CAPACITY - targetSharedCount));
        if (sharedToMoveCount <= 0) continue;
        const targetOtherCount = targetDrinks.length - targetSharedCount;
        const placedCapAfter = MILK_TEA_TRAY_CAPACITY - (simulatedPlaced.length - sharedToMoveCount);
        const otherToMoveCount = Math.min(targetOtherCount, Math.max(0, placedCapAfter));
        const cand: SwapCandidate = {
          neighborIndex: nbIdx,
          sharedDrinkId: drinkId,
          targetSharedCount,
          targetFillCount: targetDrinks.length,
          sharedToMoveCount,
          otherToMoveCount,
        };
        if (!best || compareSwapCandidate(cand, best) < 0) {
          best = cand;
        }
      }
    }
    if (!best) break;
    pendingNbs.delete(best.neighborIndex);
    touched.add(best.neighborIndex);

    const targetDrinks = simulatedTargets.get(best.neighborIndex)!;
    const sharedDrinkId = best.sharedDrinkId;
    const placedSharedSlots = getDrinkSlots(simulatedPlaced, sharedDrinkId);
    const targetOtherSlots = targetDrinks
      .map((drinkId, index) => ({ drinkId, index }))
      .filter((e) => e.drinkId !== sharedDrinkId);

    const targetSharedCount = countDrinkIds(targetDrinks, sharedDrinkId);
    const maxSharedToTarget = Math.max(0, MILK_TEA_TRAY_CAPACITY - targetSharedCount);
    const sharedToMove = placedSharedSlots.slice(0, maxSharedToTarget);
    const placedCapAfter = MILK_TEA_TRAY_CAPACITY - (simulatedPlaced.length - sharedToMove.length);
    const otherToMove = targetOtherSlots.slice(0, Math.max(0, placedCapAfter));

    for (let i = otherToMove.length - 1; i >= 0; i -= 1) {
      const entry = otherToMove[i]!;
      moves.push({
        sourceCellIndex: best.neighborIndex,
        targetCellIndex: placedCellIndex,
        drinkId: entry.drinkId,
        sourceSlot: entry.index,
        targetSlot: simulatedPlaced.length - sharedToMove.length + (otherToMove.length - 1 - i),
        staggerIndex: stagger,
      });
      stagger += 1;
    }

    for (let i = sharedToMove.length - 1; i >= 0; i -= 1) {
      const sourceSlot = sharedToMove[i]!;
      moves.push({
        sourceCellIndex: placedCellIndex,
        targetCellIndex: best.neighborIndex,
        drinkId: sharedDrinkId,
        sourceSlot,
        targetSlot: targetSharedCount + (sharedToMove.length - 1 - i),
        staggerIndex: stagger,
      });
      stagger += 1;
    }

    for (let i = sharedToMove.length - 1; i >= 0; i -= 1) {
      simulatedPlaced.splice(sharedToMove[i]!, 1);
    }
    for (let i = otherToMove.length - 1; i >= 0; i -= 1) {
      targetDrinks.splice(otherToMove[i]!.index, 1);
    }
    simulatedPlaced.push(...otherToMove.map((e) => e.drinkId));
    targetDrinks.push(...sharedToMove.map(() => sharedDrinkId));
    targetDrinks.splice(0, targetDrinks.length, ...compactDrinkIds(targetDrinks, sharedDrinkId));
  }

  const willEmptyPlaced = moves.length > 0 && simulatedPlaced.length === 0;
  return { moves, touchedCells: [...touched], willEmptyPlaced };
}

function compareSwapCandidate(a: SwapCandidate, b: SwapCandidate): number {
  const aFull = a.targetSharedCount + a.sharedToMoveCount >= MILK_TEA_TRAY_CAPACITY ? 0 : 1;
  const bFull = b.targetSharedCount + b.sharedToMoveCount >= MILK_TEA_TRAY_CAPACITY ? 0 : 1;
  if (aFull !== bFull) return aFull - bFull;
  const aMiss = MILK_TEA_TRAY_CAPACITY - a.targetSharedCount;
  const bMiss = MILK_TEA_TRAY_CAPACITY - b.targetSharedCount;
  if (aMiss !== bMiss) return aMiss - bMiss;
  if (a.targetFillCount !== b.targetFillCount) return b.targetFillCount - a.targetFillCount;
  if (a.sharedToMoveCount !== b.sharedToMoveCount) return b.sharedToMoveCount - a.sharedToMoveCount;
  if (a.otherToMoveCount !== b.otherToMoveCount) return b.otherToMoveCount - a.otherToMoveCount;
  return a.neighborIndex - b.neighborIndex;
}

/**
 * 第 2+ 跳多跳连锁合成（Cascade Chain Merge）：
 * 当上一跳落杯后，凡是受影响格子与其相邻托盘之间，只要存在「严格纯化/凑满 6 杯」的同色归并机会，
 * 就自动触发下一波飞杯！严守单向严格进展不变量，绝对杜绝死循环乒乓互换。
 */
export function buildCascadeMergeWave(
  board: readonly EngineBoardCell[],
  frontierCellIndices: readonly number[],
  usedStepKeys: Set<string>,
): { moves: EngineMergeMove[]; touchedCells: number[]; emptiedCells: number[] } {
  const moves: EngineMergeMove[] = [];
  const touched = new Set<number>();
  const emptied: number[] = [];
  const simDrinks = new Map<number, string[]>();
  for (const cell of board) {
    if (cell.tray && cell.tray.drinks.length > 0) {
      simDrinks.set(cell.index, [...cell.tray.drinks]);
    }
  }

  const frontierSet = new Set(frontierCellIndices);
  const busyCells = new Set<number>();
  let stagger = 0;

  interface CascadeOption {
    readonly srcIdx: number;
    readonly dstIdx: number;
    readonly drinkId: string;
    readonly moveCount: number;
    readonly completesSix: boolean;
    readonly emptiesSrcColor: boolean;
    readonly dstNewCount: number;
  }

  // 每波挑选互不冲突的最优连锁对（最多 3 对并行，视觉清晰爽快）
  for (let round = 0; round < 4; round += 1) {
    let best: CascadeOption | null = null;
    for (const cellIdx of frontierSet) {
      if (busyCells.has(cellIdx)) continue;
      const aDrinks = simDrinks.get(cellIdx);
      if (!aDrinks || aDrinks.length === 0) continue;
      for (const nb of getBoardNeighbors(board, cellIdx)) {
        const nbIdx = nb.index;
        if (busyCells.has(nbIdx)) continue;
        const bDrinks = simDrinks.get(nbIdx);
        if (!bDrinks || bDrinks.length === 0) continue;

        // 评估双向 (a->b) 与 (b->a) 的单向纯化转移（不换回杂色，确保严格减熵！）
        const pairs: Array<[number, string[], number, string[]]> = [
          [cellIdx, aDrinks, nbIdx, bDrinks],
          [nbIdx, bDrinks, cellIdx, aDrinks],
        ];
        for (const [srcIdx, srcList, dstIdx, dstList] of pairs) {
          const dstFree = MILK_TEA_TRAY_CAPACITY - dstList.length;
          if (dstFree <= 0) continue;
          const srcDistinct = new Set(srcList).size;
          const dstDistinct = new Set(dstList).size;

          for (const drinkId of new Set(srcList)) {
            const dstCnt = countDrinkIds(dstList, drinkId);
            if (dstCnt <= 0) continue;
            const pairKey = `${Math.min(srcIdx, dstIdx)}-${Math.max(srcIdx, dstIdx)}-${drinkId}`;
            if (usedStepKeys.has(pairKey)) continue;

            const srcCnt = countDrinkIds(srcList, drinkId);
            const moveCount = Math.min(srcCnt, dstFree);
            if (moveCount <= 0) continue;

            const completesSix = dstCnt + moveCount === MILK_TEA_TRAY_CAPACITY && dstDistinct === 1;
            const emptiesSrcColor = moveCount === srcCnt;
            // 严格进展条件：要么直接凑满 6/6 纯盘，要么把 src 的该色全部搬空到「更纯或杯数更多」的 dst
            const dstIsBetterHome =
              dstDistinct === 1 && srcDistinct > 1
              || (dstCnt > srcCnt)
              || (dstCnt === srcCnt && dstList.length > srcList.length)
              || (dstCnt === srcCnt && dstList.length === srcList.length && dstIdx < srcIdx);

            if (!completesSix && !(emptiesSrcColor && dstIsBetterHome)) {
              continue;
            }

            const opt: CascadeOption = {
              srcIdx,
              dstIdx,
              drinkId,
              moveCount,
              completesSix,
              emptiesSrcColor,
              dstNewCount: dstCnt + moveCount,
            };
            if (!best || compareCascadeOption(opt, best) < 0) {
              best = opt;
            }
          }
        }
      }
    }

    if (!best) break;
    const pairKey = `${Math.min(best.srcIdx, best.dstIdx)}-${Math.max(best.srcIdx, best.dstIdx)}-${best.drinkId}`;
    usedStepKeys.add(pairKey);
    busyCells.add(best.srcIdx);
    busyCells.add(best.dstIdx);
    touched.add(best.srcIdx);
    touched.add(best.dstIdx);

    const srcList = simDrinks.get(best.srcIdx)!;
    const dstList = simDrinks.get(best.dstIdx)!;
    const slots = getDrinkSlots(srcList, best.drinkId).slice(0, best.moveCount);

    for (let i = slots.length - 1; i >= 0; i -= 1) {
      const sourceSlot = slots[i]!;
      moves.push({
        sourceCellIndex: best.srcIdx,
        targetCellIndex: best.dstIdx,
        drinkId: best.drinkId,
        sourceSlot,
        targetSlot: dstList.length + (slots.length - 1 - i),
        staggerIndex: stagger,
      });
      stagger += 1;
    }

    for (let i = slots.length - 1; i >= 0; i -= 1) {
      srcList.splice(slots[i]!, 1);
    }
    dstList.push(...slots.map(() => best.drinkId));
    dstList.splice(0, dstList.length, ...compactDrinkIds(dstList, best.drinkId));
    if (srcList.length === 0) {
      emptied.push(best.srcIdx);
    }
  }

  return { moves, touchedCells: [...touched], emptiedCells: emptied };
}

function compareCascadeOption(a: {
  completesSix: boolean;
  emptiesSrcColor: boolean;
  dstNewCount: number;
  moveCount: number;
  dstIdx: number;
}, b: {
  completesSix: boolean;
  emptiesSrcColor: boolean;
  dstNewCount: number;
  moveCount: number;
  dstIdx: number;
}): number {
  if (a.completesSix !== b.completesSix) return a.completesSix ? -1 : 1;
  if (a.emptiesSrcColor !== b.emptiesSrcColor) return a.emptiesSrcColor ? -1 : 1;
  if (a.dstNewCount !== b.dstNewCount) return b.dstNewCount - a.dstNewCount;
  if (a.moveCount !== b.moveCount) return b.moveCount - a.moveCount;
  return a.dstIdx - b.dstIdx;
}

export interface SmartTrayGenContext {
  readonly levelDef: MilkTeaShopLevelDef;
  readonly activeDrinkIds: readonly string[];
  readonly openOrderDrinkIds: readonly string[];
  readonly board: readonly EngineBoardCell[];
  readonly traySeq: number;
  /** 本批次中的第几个待放托盘（0, 1, 2） */
  readonly slotInBatch: number;
  readonly nextRandom: () => number;
}

/**
 * 订单感知 + 反垃圾软保底发盘器：
 * 1. 按关卡锯齿配置决定 1/2/3 色纯度分布（告别 L2 一刀切强混 3 色垃圾盘）；
 * 2. 主色偏向未完成订单 & 场上已蓄积 3~5 杯的半成品色，确保思考就能成盘；
 * 3. 棋盘占用率达到 pityThreshold 时，每批第 1 盘必发贴合场上高频色的救援盘（≤2 色）。
 */
export function generateSmartPendingDrinks(ctx: SmartTrayGenContext): string[] {
  const { levelDef, activeDrinkIds, openOrderDrinkIds, board, traySeq, slotInBatch, nextRandom } = ctx;
  if (activeDrinkIds.length === 0) return [];

  // 统计场上已有半成品颜色分布与占盘率
  let freeCells = 0;
  let occupiedCells = 0;
  const boardColorCount = new Map<string, number>();
  const bestSingleTrayCount = new Map<string, number>();
  for (const cell of board) {
    if (cell.blocker) continue;
    if (!cell.tray) {
      freeCells += 1;
    } else {
      occupiedCells += 1;
      const localCounts = new Map<string, number>();
      for (const id of cell.tray.drinks) {
        boardColorCount.set(id, (boardColorCount.get(id) ?? 0) + 1);
        localCounts.set(id, (localCounts.get(id) ?? 0) + 1);
      }
      for (const [id, c] of localCounts) {
        bestSingleTrayCount.set(id, Math.max(bestSingleTrayCount.get(id) ?? 0, c));
      }
    }
  }
  const totalUsable = Math.max(1, freeCells + occupiedCells);
  const occupancy = occupiedCells / totalUsable;
  const triggerPity =
    boardColorCount.size > 0
    && (
      (occupancy >= levelDef.pityThreshold && slotInBatch === 0)
      || (occupancy >= 0.84 && slotInBatch === 1)
    );

  // 选择主色：软保底优先场上最接近满 6 的半成品色；常规偏向未完成订单
  const orderPool = openOrderDrinkIds.length > 0 ? openOrderDrinkIds : activeDrinkIds;
  let primary: string;
  if (triggerPity) {
    // 找场上单盘杯数最多（优先也在订单内）的饮品，助玩家打通关键一击
    const candidates = [...bestSingleTrayCount.entries()].sort((a, b) => {
      const aInOrder = orderPool.includes(a[0]) ? 1 : 0;
      const bInOrder = orderPool.includes(b[0]) ? 1 : 0;
      if (a[1] !== b[1]) return b[1] - a[1];
      if (aInOrder !== bInOrder) return bInOrder - aInOrder;
      return (boardColorCount.get(b[0]) ?? 0) - (boardColorCount.get(a[0]) ?? 0);
    });
    primary = candidates[0]?.[0] ?? orderPool[0]!;
  } else {
    // 70% 来自当前袋未完成订单，30% 来自场上已有颜色或随机活饮品
    const roll = nextRandom() % 100;
    if (roll < 72 || boardColorCount.size === 0) {
      primary = orderPool[(traySeq + (nextRandom() % orderPool.length)) % orderPool.length]!;
    } else {
      const boardIds = [...boardColorCount.keys()];
      primary = boardIds[nextRandom() % boardIds.length]!;
    }
  }

  // 决定本盘杯数
  const [minFill, maxFill] = levelDef.trayFillRange;
  const fillCount = minFill + (nextRandom() % Math.max(1, maxFill - minFill + 1));

  // 决定本盘混色数（1 / 2 / 3）
  const [w1, w2, w3] = levelDef.trayColorMixWeights;
  const totalW = Math.max(0.001, w1 + w2 + w3);
  const r = (nextRandom() % 1000) / 1000;
  let colorCount = r < w1 / totalW ? 1 : r < (w1 + w2) / totalW ? 2 : 3;
  if (triggerPity) {
    colorCount = Math.min(colorCount, fillCount <= 3 ? 1 : 2);
  }
  colorCount = Math.min(colorCount, activeDrinkIds.length, fillCount);

  // 挑选副色时，优先从「当前订单 ∪ 场上已有色」挑选（减少完全无用的孤儿废色）
  const usefulPool = [...new Set([...orderPool, ...boardColorCount.keys()])].filter((id) =>
    activeDrinkIds.includes(id),
  );
  const pickDistinct = (excluded: Set<string>, preferUseful: boolean): string => {
    const src = preferUseful && usefulPool.length > excluded.size ? usefulPool : activeDrinkIds;
    const cands = src.filter((id) => !excluded.has(id));
    if (cands.length > 0) {
      return cands[nextRandom() % cands.length]!;
    }
    const fallback = activeDrinkIds.filter((id) => !excluded.has(id));
    return fallback[0] ?? primary;
  };

  const drinks: string[] = [];
  if (colorCount === 1) {
    for (let i = 0; i < fillCount; i += 1) drinks.push(primary);
  } else if (colorCount === 2) {
    const sec = pickDistinct(new Set([primary]), true);
    const primaryCount = Math.max(2, Math.ceil(fillCount * 0.6));
    for (let i = 0; i < fillCount; i += 1) {
      drinks.push(i < primaryCount ? primary : sec);
    }
  } else {
    const sec = pickDistinct(new Set([primary]), true);
    const ter = pickDistinct(new Set([primary, sec]), (nextRandom() % 100) < 65);
    for (let i = 0; i < fillCount; i += 1) {
      if (i < 2) drinks.push(primary);
      else if (i % 2 === 0) drinks.push(sec);
      else drinks.push(ter);
    }
  }

  return shuffleList(drinks, nextRandom);
}
