import { analytics, EVENT_NAMES } from '@/analytics';
import { recordDailyAdMilestoneView, type DailyAdMilestoneRecordResult } from '@/game/DailyAdMilestoneState';
import { isWxDevtoolsSimulator } from '@/utils/wxMinigameEnv';

export const GAMEPLAY_REWARDED_AD_UNIT_ID = 'adunit-baadf000b7626d29';
export const FRUIT_SLICE_REWARDED_AD_UNIT_ID = 'adunit-1e675e21c04200f3';
export const MILK_TEA_SHOP_REWARDED_AD_UNIT_ID = 'adunit-8a5eb3fed1b1007c';

export type RewardedAdResult = 'completed' | 'skipped' | 'unavailable' | 'error';

export interface RewardedAdContext {
  /** 业务场景，作为广告收益估算的核心维度，例 'level_fail_revive' / 'tool_help_free' */
  scene: string;
  /** 关卡 id，用于经分按关卡聚合 */
  levelId?: number | string;
  /** 额外业务字段，会扁平合入 params */
  extra?: Record<string, string | number | boolean>;
}

type RewardedVideoAd = ReturnType<NonNullable<typeof wx.createRewardedVideoAd>>;

interface RewardedAdSlot {
  readonly ad: RewardedVideoAd;
  readonly unitId: string;
  /** WeChat createRewardedVideoAd 创建时已自动触发首次拉取；仅播完/出错后才标脏重拉，避免双倍请求浪费 */
  needsReload: boolean;
  loadingPromise: Promise<void> | null;
  listenersReady: boolean;
}

const rewardedAdSlots = new Map<string, RewardedAdSlot>();
const rewardedCompleteListeners = new Set<(scene: string, milestone: DailyAdMilestoneRecordResult) => void>();

let pendingResolve: ((result: RewardedAdResult) => void) | null = null;
let pendingContext: RewardedAdContext | null = null;
let pendingAdUnitId: string | null = null;
let pendingShowResolved = false;
let lastRewardedAdFinishTs = 0;

/**
 * 单次播放周期内是否已上报过 ad_error。
 *
 * wx 在 ad.show() 失败时会同时触发 onError 与 show().catch() 两条通路，
 * 任由它们各自上报会导致 ad_error 被重复计数（实测今日 level_fail_revive 单次 cgi fail 被记成 144×2=288）。
 * 用一个 cycle 标志保证「同一次失败只上报一次」，谁先到谁负责。
 */
let errorReportedThisCycle = false;

const AD_TYPE = 'reward';

/**
 * SDK 自定义错误码，与 wx 真实 errCode 共存于同一个 err_code 字段。
 * - SDK 自定义码用负数（-100 段），方便后端按 err_code < 0 区分「我们自己生成的」vs「微信抛的」
 * - wx 真实码透传（常见：-1 cgi fail、1004 no advertisement、1005 ad init failed 等），不再包装成 -102
 */
const SDK_ERR_UNAVAILABLE = -100;
const SDK_ERR_BUSY = -101;

function buildAdParams(
  adUnitId: string,
  context: RewardedAdContext | null,
  extras?: Record<string, string | number | boolean>,
): Record<string, string | number | boolean | null> {
  const base: Record<string, string | number | boolean | null> = {
    ad_unit_id: adUnitId,
    ad_type: AD_TYPE,
    scene: context?.scene || 'unknown',
  };
  if (context?.levelId !== undefined && context?.levelId !== null) {
    base.level_id = context.levelId as string | number;
  }
  if (context?.extra) {
    Object.assign(base, context.extra);
  }
  if (extras) {
    Object.assign(base, extras);
  }
  return base;
}

function trackAd(
  eventName: string,
  adUnitId: string,
  context: RewardedAdContext | null,
  extras?: Record<string, string | number | boolean>,
): void {
  try {
    analytics.track(eventName, buildAdParams(adUnitId, context, extras));
  } catch {
    // 埋点失败不能影响业务
  }
}

/**
 * 统一上报广告入口曝光（ad_entry_show），用于经分计算每个广告位的「入口曝光 → 点击率（CTR）」。
 * 严禁漏传 scene。
 */
export function trackAdEntryShow(
  context: RewardedAdContext,
  adUnitId = GAMEPLAY_REWARDED_AD_UNIT_ID,
): void {
  trackAd(EVENT_NAMES.AD_ENTRY_SHOW, adUnitId, context);
}

/** 获取最近一次激励视频关闭时间戳（供插屏广告执行 60s 激励后免打扰保护期） */
export function getLastRewardedAdFinishTs(): number {
  return lastRewardedAdFinishTs;
}

/** 订阅任意激励视频完播事件（用于实时刷新首页/福利红点与观影里程碑） */
export function subscribeRewardedAdComplete(
  listener: (scene: string, milestone: DailyAdMilestoneRecordResult) => void,
): () => void {
  rewardedCompleteListeners.add(listener);
  return () => {
    rewardedCompleteListeners.delete(listener);
  };
}

function notifyRewardedAdCompleted(scene: string): void {
  const milestone = recordDailyAdMilestoneView();
  for (const listener of rewardedCompleteListeners) {
    try {
      listener(scene, milestone);
    } catch {
      // ignore listener errors
    }
  }
  // 若玩家在局内/结算页看视频刚好解锁观影豪礼新档位，给出温和喜报（已在观影面板内则由面板自身刷新）
  if (
    milestone.newlyUnlockedTier &&
    scene !== 'home_ad_milestone_watch' &&
    scene !== 'welfare_ad_milestone_watch'
  ) {
    try {
      const api = typeof wx !== 'undefined' ? wx : null;
      api?.showToast?.({
        title: `观影豪礼解锁：${milestone.newlyUnlockedTier.title}待领`,
        icon: 'none',
        duration: 2200,
      });
    } catch {
      // ignore toast errors
    }
  }
}

/**
 * 同一次播放周期内只允许打一次 ad_error。
 *
 * 还有一个并行约束：context 为空时不上报。
 * wx 的激励广告对象在没有业务调用 show() 的间歇也会做后台 prefetch / 自动重试，prefetch 失败也会
 * 触发 onError，这种与业务无关的「无主错误」如果上报，会让 scene 落到 unknown 桶污染统计。
 */
function reportAdErrorOnce(
  context: RewardedAdContext | null,
  adUnitId: string,
  errCode: number,
  errMsg: string,
): void {
  if (errorReportedThisCycle) return;
  if (!context) return;
  errorReportedThisCycle = true;
  trackAd(EVENT_NAMES.AD_ERROR, adUnitId, context, { err_code: errCode, err_msg: errMsg || 'unknown' });
}

function reloadSlotOnce(slot: RewardedAdSlot): Promise<void> {
  if (slot.loadingPromise) {
    return slot.loadingPromise;
  }
  const p = slot.ad
    .load()
    .then(() => {
      slot.needsReload = false;
    })
    .catch((err: { errMsg?: string; errCode?: number } | Error | undefined) => {
      slot.needsReload = true;
      console.warn('Rewarded video ad load failed', slot.unitId, err);
      throw err;
    })
    .finally(() => {
      if (slot.loadingPromise === p) {
        slot.loadingPromise = null;
      }
    });
  slot.loadingPromise = p;
  return p;
}

function finishPendingRewardedAd(adUnitId: string, result: RewardedAdResult): void {
  if (pendingAdUnitId !== adUnitId) {
    return;
  }
  const resolve = pendingResolve;
  const context = pendingContext;
  if (!resolve) {
    return;
  }
  pendingResolve = null;
  pendingContext = null;
  pendingAdUnitId = null;
  pendingShowResolved = false;

  if (result === 'completed' || result === 'skipped') {
    lastRewardedAdFinishTs = Date.now();
  }

  trackAd(EVENT_NAMES.AD_CLOSE, adUnitId, context, {
    completed: result === 'completed',
    result,
  });

  if (result === 'completed') {
    notifyRewardedAdCompleted(context?.scene || 'unknown');
  }

  resolve(result);

  const slot = rewardedAdSlots.get(adUnitId);
  if (slot) {
    slot.needsReload = true;
    // 仅在真正播放关闭后静默补拉一次；error 态由下次 show 或 warmup 按需单次拉取，避免连续失败重试
    if (result === 'completed' || result === 'skipped') {
      reloadSlotOnce(slot).catch(() => {});
    }
  }
}

function bindRewardedAdListeners(slot: RewardedAdSlot): void {
  if (slot.listenersReady) {
    return;
  }
  slot.listenersReady = true;
  slot.ad.onLoad?.(() => {
    slot.needsReload = false;
  });
  slot.ad.onClose((res?: { isEnded?: boolean }) => {
    finishPendingRewardedAd(slot.unitId, res?.isEnded === false ? 'skipped' : 'completed');
  });
  slot.ad.onError((err: { errMsg?: string; errCode?: number }) => {
    console.warn('Rewarded video ad error', slot.unitId, err);
    slot.needsReload = true;
    if (pendingAdUnitId !== slot.unitId) {
      return;
    }
    // wx 真实 errCode 透传；onError 与 show().catch() 谁先到谁负责，cycle 标志去重。
    reportAdErrorOnce(pendingContext, slot.unitId, Number(err?.errCode ?? -1), String(err?.errMsg || 'unknown'));
    if (pendingShowResolved) {
      finishPendingRewardedAd(slot.unitId, 'error');
    }
  });
}

function getOrCreateSlot(adUnitId: string): { slot: RewardedAdSlot; created: boolean } | null {
  if (typeof wx === 'undefined' || !wx.createRewardedVideoAd) {
    return null;
  }
  const existing = rewardedAdSlots.get(adUnitId);
  if (existing) {
    bindRewardedAdListeners(existing);
    return { slot: existing, created: false };
  }
  try {
    // 小游戏端默认全局单例：不传 multiton 时多次 create 返回同一实例，收益只记到首个 adUnitId。
    // 微信底层 createRewardedVideoAd 创建后自动发起首次预拉取，此时 needsReload=false，严禁同帧再调 load() 造成双倍请求浪费！
    const ad = wx.createRewardedVideoAd({ adUnitId, multiton: true });
    const slot: RewardedAdSlot = {
      ad,
      unitId: adUnitId,
      needsReload: false,
      loadingPromise: null,
      listenersReady: false,
    };
    rewardedAdSlots.set(adUnitId, slot);
    bindRewardedAdListeners(slot);
    return { slot, created: true };
  } catch {
    return null;
  }
}

/**
 * 轻量预热激励视频广告（防双倍请求版）：
 * - 首次创建实例时微信底层已自动发起第 1 次拉取，不再立刻二次调 ad.load()；
 * - 切场景重复调用时若缓冲未标脏，零额外请求，守住微信流量主请求曝光率 ≥ 85%。
 */
export function warmupRewardedAd(adUnitId = GAMEPLAY_REWARDED_AD_UNIT_ID): void {
  if (isWxDevtoolsSimulator()) {
    return;
  }
  const found = getOrCreateSlot(adUnitId);
  if (!found) {
    return;
  }
  if (found.created || !found.slot.needsReload) {
    return;
  }
  reloadSlotOnce(found.slot).catch(() => {});
}

/**
 * 播放激励视频广告。
 * 自动上报 ad_request / ad_show / ad_close / ad_error 四种事件，业务方只需传 scene 上下文。
 * scene 不能为空，否则经分聚合时会落到 unknown 桶。
 */
export async function showGameplayRewardedAd(context: RewardedAdContext): Promise<RewardedAdResult> {
  return showRewardedAd(context, GAMEPLAY_REWARDED_AD_UNIT_ID);
}

export async function showRewardedAd(
  context: RewardedAdContext,
  adUnitId = GAMEPLAY_REWARDED_AD_UNIT_ID,
): Promise<RewardedAdResult> {
  // 开发者工具里激励广告也常走 operateWXDataForAd 并报 system apperror；
  // 真机不受影响，模拟器直接降级，避免广告 SDK 错误干扰玩法调试。
  if (isWxDevtoolsSimulator()) {
    return 'unavailable';
  }

  trackAd(EVENT_NAMES.AD_REQUEST, adUnitId, context);

  if (pendingResolve) {
    trackAd(EVENT_NAMES.AD_ERROR, adUnitId, context, { err_code: SDK_ERR_BUSY, err_msg: 'busy' });
    return 'error';
  }

  const found = getOrCreateSlot(adUnitId);
  if (!found) {
    // SDK 不可用走自定义码（不会被 wx 真实码覆盖）
    trackAd(EVENT_NAMES.AD_ERROR, adUnitId, context, { err_code: SDK_ERR_UNAVAILABLE, err_msg: 'unavailable' });
    return 'unavailable';
  }
  const { slot } = found;

  pendingAdUnitId = adUnitId;
  pendingContext = context;
  pendingShowResolved = false;
  errorReportedThisCycle = false;

  return new Promise<RewardedAdResult>((resolve) => {
    pendingResolve = resolve;

    const markShown = (): void => {
      if (pendingAdUnitId === adUnitId) {
        pendingShowResolved = true;
        trackAd(EVENT_NAMES.AD_SHOW, adUnitId, context);
      }
    };

    const runShowSequence = async (): Promise<void> => {
      if (slot.loadingPromise) {
        await slot.loadingPromise.catch(() => {});
      }
      if (slot.needsReload) {
        await reloadSlotOnce(slot);
        await slot.ad.show();
        markShown();
        return;
      }
      try {
        await slot.ad.show();
        markShown();
      } catch {
        // 仅在 show 确实因未就绪失败时才触发单次补拉，杜绝无意义双拉
        await reloadSlotOnce(slot);
        await slot.ad.show();
        markShown();
      }
    };

    runShowSequence().catch((err: { errMsg?: string; errCode?: number } | Error | undefined) => {
      if (pendingAdUnitId !== adUnitId) {
        return;
      }
      const e = err as { errMsg?: string; errCode?: number } | undefined;
      reportAdErrorOnce(
        pendingContext,
        adUnitId,
        Number(e?.errCode ?? -1),
        String(e?.errMsg || (err as Error)?.message || 'unknown'),
      );
      finishPendingRewardedAd(adUnitId, 'error');
    });
  });
}

/** 仅用于单元测试重置模块内存态 */
export function resetRewardedAdStateForTest(): void {
  rewardedAdSlots.clear();
  rewardedCompleteListeners.clear();
  pendingResolve = null;
  pendingContext = null;
  pendingAdUnitId = null;
  pendingShowResolved = false;
  errorReportedThisCycle = false;
  lastRewardedAdFinishTs = 0;
}
