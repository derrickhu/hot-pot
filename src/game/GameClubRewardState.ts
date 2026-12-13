import { GAME_CLUB_REWARD_KEY } from '@/config/CloudConfig';
import { PersistService } from '@/core/PersistService';
import { addStarTokens } from '@/game/CosmeticCollectionState';
import { addUniversalToolTickets } from '@/game/UniversalToolTickets';
import { addCoins } from '@/game/Wallet';
import type { GameClubMetricsStatus } from '@/services/GameClubService';

export type GameClubTaskId = 'join' | 'like' | 'comment' | 'post';

export interface GameClubTaskDef {
  id: GameClubTaskId;
  title: string;
  subtitle: string;
  coins: number;
  starTokens: number;
  tickets: number;
  target: number;
  once?: boolean;
}

export interface GameClubRewardState {
  /** 兼容历史键名（对应每日发帖领奖日） */
  lastClaimDate: string;
  joinedRewardClaimed: boolean;
  lastLikeClaimDate: string;
  lastCommentClaimDate: string;
}

export interface GameClubTopicPrompt {
  tag: string;
  headline: string;
  copyText: string;
}

/**
 * 梯度互动任务定义（微信官方 wx.getGameClubData 真校验）：
 * - 奖励全部收口为「金币 + 星光果徽」（零免费道具券，保护局内激励广告收益，同时高效助力扭蛋收集！）
 * - 首入圈一次大礼（join）→ 领完后自动升级为每日点赞（like）
 * - 每日热帖留言（comment）→ 轻度互动破冰
 * - 每日发帖晒图（post）→ 高价值「60 金币 + 6 星光果徽」拉满 UGC 晒图动力
 */
export const GAME_CLUB_TASK_DEFS: Record<GameClubTaskId, GameClubTaskDef> = {
  join: {
    id: 'join',
    title: '首次加入游戏圈',
    subtitle: '点下方进圈即达成',
    coins: 80,
    starTokens: 8,
    tickets: 0,
    target: 1,
    once: true,
  },
  like: {
    id: 'like',
    title: '每日点赞 1 篇帖子',
    subtitle: '给圈友随手点个赞',
    coins: 25,
    starTokens: 0,
    tickets: 0,
    target: 1,
  },
  comment: {
    id: 'comment',
    title: '每日留言评论 1 条',
    subtitle: '晒攻略或夸夸店长',
    coins: 40,
    starTokens: 0,
    tickets: 0,
    target: 1,
  },
  post: {
    id: 'post',
    title: '每日发帖晒图 1 篇',
    subtitle: '可复制上方话题速发',
    coins: 60,
    starTokens: 6,
    tickets: 0,
    target: 1,
  },
};

export function readGameClubRewardState(): GameClubRewardState {
  return normalizeState(PersistService.readJSON<Partial<GameClubRewardState>>(GAME_CLUB_REWARD_KEY) || {});
}

/** 面板固定展示清爽的 3 条任务：首入圈未领时第 1 条为「首入圈大礼」，领完后自动切换为「每日点赞」 */
export function getVisibleGameClubTaskDefs(): GameClubTaskDef[] {
  const state = readGameClubRewardState();
  const firstTask = state.joinedRewardClaimed ? GAME_CLUB_TASK_DEFS.like : GAME_CLUB_TASK_DEFS.join;
  return [firstTask, GAME_CLUB_TASK_DEFS.comment, GAME_CLUB_TASK_DEFS.post];
}

export function isGameClubTaskClaimed(taskId: GameClubTaskId): boolean {
  const state = readGameClubRewardState();
  const today = todayKey();
  if (taskId === 'join') return state.joinedRewardClaimed;
  if (taskId === 'like') return state.lastLikeClaimDate === today;
  if (taskId === 'comment') return state.lastCommentClaimDate === today;
  return state.lastClaimDate === today;
}

export function getGameClubTaskProgress(taskId: GameClubTaskId, metrics: GameClubMetricsStatus): number {
  if (taskId === 'join') return metrics.joined ? 1 : 0;
  if (taskId === 'like') return Math.min(1, metrics.likeCount);
  if (taskId === 'comment') return Math.min(1, metrics.commentCount);
  return Math.min(1, metrics.postCount);
}

export function canClaimGameClubTask(taskId: GameClubTaskId, metrics: GameClubMetricsStatus): boolean {
  if (isGameClubTaskClaimed(taskId)) return false;
  const def = GAME_CLUB_TASK_DEFS[taskId];
  return getGameClubTaskProgress(taskId, metrics) >= def.target;
}

export function claimGameClubTaskReward(
  taskId: GameClubTaskId,
  metrics: GameClubMetricsStatus,
): { ok: boolean; coins: number; starTokens: number; tickets: number; balance: number } {
  if (!canClaimGameClubTask(taskId, metrics)) {
    return { ok: false, coins: 0, starTokens: 0, tickets: 0, balance: addCoins(0).coins };
  }
  const def = GAME_CLUB_TASK_DEFS[taskId];
  const state = readGameClubRewardState();
  const today = todayKey();
  const next: GameClubRewardState = {
    ...state,
    joinedRewardClaimed: taskId === 'join' ? true : state.joinedRewardClaimed,
    lastLikeClaimDate: taskId === 'like' ? today : state.lastLikeClaimDate,
    lastCommentClaimDate: taskId === 'comment' ? today : state.lastCommentClaimDate,
    lastClaimDate: taskId === 'post' ? today : state.lastClaimDate,
  };
  writeGameClubRewardState(next);
  const wallet = def.coins > 0 ? addCoins(def.coins) : addCoins(0);
  if (def.starTokens > 0) {
    addStarTokens(def.starTokens);
  }
  if (def.tickets > 0) {
    addUniversalToolTickets(def.tickets);
  }
  return { ok: true, coins: def.coins, starTokens: def.starTokens, tickets: def.tickets, balance: wallet.coins };
}

/** 每日轮换 7 套接地气互动话题（结合玩家当前真实关卡与果切高分，一键复制进圈直接发！） */
export function getTodayGameClubTopic(ctx: {
  bowlLevel: number;
  fruitBest: number;
  shopkeeperName: string;
}): GameClubTopicPrompt {
  const lv = Math.max(1, Math.floor(ctx.bowlLevel || 1));
  const best = Math.max(0, Math.floor(ctx.fruitBest || 0));
  const keeper = ctx.shopkeeperName || '卡皮巴拉';
  const topics: GameClubTopicPrompt[] = [
    {
      tag: '晒店长装扮',
      headline: `晒出你的「${keeper}」穿搭，看看谁的店长最丑萌！`,
      copyText: `#晒晒我的水果店长# 我的「${keeper}」今天上线营业啦！大家抽到最搞笑的动物店长是哪个？`,
    },
    {
      tag: '闯关打卡求助',
      headline: `你打到第 ${lv} 关啦！来聊聊哪一关最让你上头？`,
      copyText: `#别捞水果闯关打卡# 刚推进到第 ${lv} 关！大家卡过最久的是哪一关，有啥捞果秘诀求分享~`,
    },
    {
      tag: '果切高分擂台',
      headline: best > 0 ? `你果切打到了 ${best} 分！进圈晒战绩约战吧！` : '进圈晒你的果切最高分，看看谁是快刀手！',
      copyText: best > 0
        ? `#果切挑战晒分# 我的果切最高分已经打到 ${best} 分啦！有能超过我的快刀手吗？`
        : '#果切挑战晒分# 刚解锁果切挑战，连续 5 刀必杀横斩也太解压了吧！大家最高都切了多少分？',
    },
    {
      tag: '许愿新动物',
      headline: '下个版本最想抽到什么奇葩丑萌店长？策划天天看！',
      copyText: '#许愿新动物店长# 下个版本我最想看到的新店长是：___（比如大嘴鹈鹕/呆萌企鹅/圆滚滚熊猫），策划快安排！',
    },
    {
      tag: '今日特调打卡',
      headline: '今天的每日限定果茶，你用道具还是纯手速通关的？',
      copyText: '#今日特调打卡# 今天的每日限定果茶顺利拿下啦！大家今天剩了几个暂存格通关的？',
    },
    {
      tag: '果茶店连合王',
      headline: '晒出你的果茶店大连锁，谁一次打包出餐最多？',
      copyText: '#果茶店连合打卡# 托盘贴紧后哗啦啦自动互换打包太治愈了！大家果茶店升到几级啦？',
    },
    {
      tag: '策划听劝专帖',
      headline: '留一句你最想优化的地方，策划在圈里逐条翻牌！',
      copyText: '#策划听劝# 玩了《别捞水果》好上头，提一个小建议希望能优化：___',
    },
  ];
  const daySeed = Math.floor(Date.now() / 86400000);
  return topics[Math.abs(daySeed) % topics.length]!;
}

/** 向下兼容旧导出 */
export function hasClaimedGameClubRewardToday(): boolean {
  return isGameClubTaskClaimed('post');
}

export function canClaimGameClubDailyPostReward(postCount: number): boolean {
  return postCount >= 1 && !hasClaimedGameClubRewardToday();
}

export function claimGameClubDailyPostReward(postCount: number): { ok: boolean; coins: number; balance: number } {
  const res = claimGameClubTaskReward('post', {
    joined: postCount >= 1,
    likeCount: 0,
    commentCount: 0,
    postCount,
    supported: true,
  });
  return { ok: res.ok, coins: res.coins, balance: res.balance };
}

function writeGameClubRewardState(next: GameClubRewardState): void {
  PersistService.writeJSON(GAME_CLUB_REWARD_KEY, normalizeState(next));
}

function normalizeState(input: Partial<GameClubRewardState>): GameClubRewardState {
  return {
    lastClaimDate: typeof input.lastClaimDate === 'string' ? input.lastClaimDate : '',
    joinedRewardClaimed: Boolean(input.joinedRewardClaimed),
    lastLikeClaimDate: typeof input.lastLikeClaimDate === 'string' ? input.lastLikeClaimDate : '',
    lastCommentClaimDate: typeof input.lastCommentClaimDate === 'string' ? input.lastCommentClaimDate : '',
  };
}

function todayKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
