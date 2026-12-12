import {
  addUniversalToolTickets,
  consumeUniversalToolTicket,
  getUniversalToolTicketCount,
} from '@/game/UniversalToolTickets';

export type FruitSliceInventoryToolKind = 'eliminate' | 'shuffle';

export interface FruitSliceToolInventoryState {
  eliminate: number;
  shuffle: number;
}

/**
 * 兼容代理层：果切道具已统一收口至全游万能道具券池（UniversalToolTickets），
 * 4 个玩法 11 种道具全面互通，扭蛋与日常送券即领即用。
 */
export function readFruitSliceToolInventory(): FruitSliceToolInventoryState {
  const count = getUniversalToolTicketCount();
  return { eliminate: count, shuffle: count };
}

export function getFruitSliceToolCount(_kind: FruitSliceInventoryToolKind): number {
  return getUniversalToolTicketCount();
}

export function addFruitSliceTool(_kind: FruitSliceInventoryToolKind, count: number): FruitSliceToolInventoryState {
  addUniversalToolTickets(count);
  return readFruitSliceToolInventory();
}

export function addFruitSliceTools(
  counts: Partial<Record<FruitSliceInventoryToolKind, number>>,
): FruitSliceToolInventoryState {
  const total =
    Math.max(0, Math.floor(Number(counts.eliminate) || 0))
    + Math.max(0, Math.floor(Number(counts.shuffle) || 0));
  if (total > 0) {
    addUniversalToolTickets(total);
  }
  return readFruitSliceToolInventory();
}

export function consumeFruitSliceTool(_kind: FruitSliceInventoryToolKind): { consumed: boolean; count: number } {
  return consumeUniversalToolTicket(1);
}

export function fruitSliceToolLabel(kind: FruitSliceInventoryToolKind): string {
  return kind === 'eliminate' ? '果切消除' : '果切打乱';
}
