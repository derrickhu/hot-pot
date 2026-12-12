import {
  addUniversalToolTickets,
  canClaimDailyShareTicketReward,
  claimDailyShareTicketReward,
  consumeUniversalToolTicket,
  getUniversalToolTicketCount,
  readUniversalToolTicketsState,
} from '@/game/UniversalToolTickets';

export type ToolKind = 'addDish' | 'remove' | 'shuffle';

export interface ToolInventoryState {
  addDish: number;
  remove: number;
  shuffle: number;
  lastShareRewardDate: string;
}

const DAILY_SHARE_REWARD_KIND: ToolKind = 'remove';

/**
 * 兼容代理层：全游道具库存已统一收口至 UniversalToolTickets（万能道具券），
 * 保留既有导出签名，确保捞水果主线及历史调用方零破坏、100% 共享同一张万能券池。
 */
export function readToolInventory(): ToolInventoryState {
  const state = readUniversalToolTicketsState();
  return {
    addDish: state.tickets,
    remove: state.tickets,
    shuffle: state.tickets,
    lastShareRewardDate: state.lastShareRewardDate,
  };
}

export function canClaimDailyShareToolReward(): boolean {
  return canClaimDailyShareTicketReward();
}

export function claimDailyShareCleanupReward(): { kind: ToolKind; count: number } | null {
  const res = claimDailyShareTicketReward();
  if (!res.granted) return null;
  return { kind: DAILY_SHARE_REWARD_KIND, count: res.count };
}

export function getToolCount(_kind: ToolKind): number {
  return getUniversalToolTicketCount();
}

export function consumeTool(_kind: ToolKind): { consumed: boolean; count: number } {
  return consumeUniversalToolTicket(1);
}

export function addTool(_kind: ToolKind, count: number): ToolInventoryState {
  addUniversalToolTickets(count);
  return readToolInventory();
}

export function addTools(counts: Partial<Record<ToolKind, number>>): ToolInventoryState {
  const total =
    Math.max(0, Math.floor(Number(counts.addDish) || 0))
    + Math.max(0, Math.floor(Number(counts.remove) || 0))
    + Math.max(0, Math.floor(Number(counts.shuffle) || 0));
  if (total > 0) {
    addUniversalToolTickets(total);
  }
  return readToolInventory();
}

export function toolKindForIndex(index: number): ToolKind {
  if (index === 0) return 'addDish';
  if (index === 1) return 'remove';
  return 'shuffle';
}

export function toolLabel(kind: ToolKind): string {
  if (kind === 'addDish') return '加菜碟';
  if (kind === 'remove') return '移除';
  return '打乱';
}
