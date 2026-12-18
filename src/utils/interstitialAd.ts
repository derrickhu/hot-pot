import { analytics, EVENT_NAMES } from '@/analytics';
import { getMaxUnlockedBowlBadgeLevelNumber } from '@/game/BowlProgress';
import { getLastRewardedAdFinishTs } from '@/utils/rewardedAd';
import { isWxDevtoolsSimulator } from '@/utils/wxMinigameEnv';

export const CATALOG_INTERSTITIAL_AD_UNIT_ID = 'adunit-feb828f4fbe9298f';

/** 新手保护：前 3 关（L1~L3）零插屏，通关第 3 关后才在自然停顿点温和展示 */
export const INTERSTITIAL_MIN_CLEARED_LEVEL = 3;
/** 客户端插屏最小间隔：90 秒 */
export const INTERSTITIAL_COOLDOWN_MS = 90_000;
/** 插屏拉取/频控失败后的静默退避窗：30 秒，避免玩家连续切页时重复撞 2002 频控 */
export const INTERSTITIAL_ERROR_BACKOFF_MS = 30_000;
/** 刚看完激励视频后的免插屏保护窗：60 秒，绝不惩罚主动看视频的玩家 */
export const INTERSTITIAL_POST_REWARDED_GRACE_MS = 60_000;

export type InterstitialAdResult = 'shown' | 'unavailable' | 'error';
export type GentleInterstitialResult = InterstitialAdResult | 'throttled';

export interface InterstitialAdContext {
  /** 业务场景，用于经分聚合，例：'bowl_level_clear_next' / 'catalog_back_home' */
  scene: string;
  /** 额外业务字段，会扁平合入 params */
  extra?: Record<string, string | number | boolean>;
}

type InterstitialAd = ReturnType<NonNullable<typeof wx.createInterstitialAd>>;

const AD_TYPE = 'interstitial';

/**
 * SDK 自定义错误码（与激励广告保持同一套语义）：
 * - 负数 -100 段为 SDK 自定义码（unavailable / busy 等业务侧场景）
 * - wx 真实 errCode 透传（-1 cgi fail / 1004 no advertisement / 2001~2005 频控等）
 */
const SDK_ERR_UNAVAILABLE = -100;

/** 微信插屏频控/无填充错误码：命中时严禁再调 load()+show() 二次空拉浪费请求 */
const NON_RETRYABLE_INTERSTITIAL_ERR_CODES = new Set<number>([1004, 2001, 2002, 2003]);

interface InterstitialAdEntry {
  ad: InterstitialAd;
  unitId: string;
  pendingContext: InterstitialAdContext | null;
  errorReportedThisCycle: boolean;
  listenersReady: boolean;
  loaded: boolean;
  autoLoading: boolean;
  loadWaiters: Array<() => void>;
}

function flushInterstitialWaiters(entry: InterstitialAdEntry): void {
  if (entry.loadWaiters.length === 0) return;
  const list = entry.loadWaiters.splice(0, entry.loadWaiters.length);
  for (const fn of list) {
    try {
      fn();
    } catch {
      // ignore
    }
  }
}

function waitForInterstitialAutoLoad(entry: InterstitialAdEntry, timeoutMs = 2500): Promise<boolean> {
  if (entry.loaded) return Promise.resolve(true);
  return new Promise<boolean>((resolve) => {
    let settled = false;
    const done = (ok: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(ok);
    };
    const timer = setTimeout(() => done(entry.loaded), timeoutMs);
    entry.loadWaiters.push(() => done(true));
  });
}

const entries = new Map<string, InterstitialAdEntry>();
let lastInterstitialShownTs = 0;
let lastInterstitialErrorTs = 0;

function buildAdParams(
  unitId: string,
  context: InterstitialAdContext | null,
  extras?: Record<string, string | number | boolean>,
): Record<string, string | number | boolean | null> {
  const base: Record<string, string | number | boolean | null> = {
    ad_unit_id: unitId,
    ad_type: AD_TYPE,
    scene: context?.scene || 'unknown',
  };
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
  unitId: string,
  context: InterstitialAdContext | null,
  extras?: Record<string, string | number | boolean>,
): void {
  try {
    analytics.track(eventName, buildAdParams(unitId, context, extras));
  } catch {
    // 埋点失败不能影响业务
  }
}

function reportAdErrorOnce(
  entry: InterstitialAdEntry,
  errCode: number,
  errMsg: string,
): void {
  if (entry.errorReportedThisCycle) return;
  if (!entry.pendingContext) return;
  entry.errorReportedThisCycle = true;
  trackAd(EVENT_NAMES.AD_ERROR, entry.unitId, entry.pendingContext, {
    err_code: errCode,
    err_msg: errMsg || 'unknown',
  });
}

function bindListeners(entry: InterstitialAdEntry): void {
  if (entry.listenersReady) {
    return;
  }
  entry.listenersReady = true;
  entry.ad.onLoad?.(() => {
    entry.loaded = true;
    entry.autoLoading = false;
    flushInterstitialWaiters(entry);
  });
  entry.ad.onClose(() => {
    entry.loaded = false;
    entry.autoLoading = false;
    trackAd(EVENT_NAMES.AD_CLOSE, entry.unitId, entry.pendingContext);
  });
  entry.ad.onError((err: { errMsg?: string; errCode?: number }) => {
    console.warn('Interstitial ad error', err);
    entry.loaded = false;
    entry.autoLoading = false;
    flushInterstitialWaiters(entry);
    reportAdErrorOnce(entry, Number(err?.errCode ?? -1), String(err?.errMsg || 'unknown'));
  });
}

function getEntry(unitId: string): InterstitialAdEntry | null {
  if (typeof wx === 'undefined' || !wx.createInterstitialAd) {
    return null;
  }
  let entry = entries.get(unitId) ?? null;
  if (!entry) {
    try {
      const ad = wx.createInterstitialAd({ adUnitId: unitId });
      entry = {
        ad,
        unitId,
        pendingContext: null,
        errorReportedThisCycle: false,
        listenersReady: false,
        loaded: false,
        autoLoading: true,
        loadWaiters: [],
      };
      entries.set(unitId, entry);
    } catch {
      return null;
    }
  }
  bindListeners(entry);
  return entry;
}

/**
 * 温和受控插屏入口（P0 标准守卫）：
 * 1. 新手前 3 关（L1~L3）零插屏；
 * 2. 两次插屏间隔 ≥ 90 秒；
 * 3. 刚看完激励视频 60 秒内免插屏；
 * 4. 仅在自然停顿点调用（过关切下一关 / 返回首页 / 关闭图鉴或榜单）。
 */
export async function tryShowGentleInterstitial(
  context: InterstitialAdContext,
  opts?: {
    unitId?: string;
    nowMs?: number;
    clearedLevel?: number;
    lastRewardedFinishTs?: number;
  },
): Promise<GentleInterstitialResult> {
  if (isWxDevtoolsSimulator()) {
    return 'unavailable';
  }
  const nowMs = opts?.nowMs ?? Date.now();
  const clearedLevel = opts?.clearedLevel ?? getMaxUnlockedBowlBadgeLevelNumber();
  if (clearedLevel < INTERSTITIAL_MIN_CLEARED_LEVEL) {
    return 'throttled';
  }
  if (lastInterstitialShownTs > 0 && nowMs - lastInterstitialShownTs < INTERSTITIAL_COOLDOWN_MS) {
    return 'throttled';
  }
  if (lastInterstitialErrorTs > 0 && nowMs - lastInterstitialErrorTs < INTERSTITIAL_ERROR_BACKOFF_MS) {
    return 'throttled';
  }
  const lastRewardTs = opts?.lastRewardedFinishTs ?? getLastRewardedAdFinishTs();
  if (lastRewardTs > 0 && nowMs - lastRewardTs < INTERSTITIAL_POST_REWARDED_GRACE_MS) {
    return 'throttled';
  }
  const unitId = opts?.unitId ?? CATALOG_INTERSTITIAL_AD_UNIT_ID;
  const result = await showInterstitialAd(context, unitId);
  if (result === 'shown') {
    lastInterstitialShownTs = nowMs;
  } else if (result === 'error') {
    lastInterstitialErrorTs = nowMs;
  }
  return result;
}

/**
 * 展示插屏广告。
 * 上报 ad_entry_show / ad_request / ad_show / ad_close / ad_error，便于经分按 scene 聚合。
 */
export async function showInterstitialAd(
  context: InterstitialAdContext,
  unitId: string = CATALOG_INTERSTITIAL_AD_UNIT_ID,
): Promise<InterstitialAdResult> {
  if (isWxDevtoolsSimulator()) {
    return 'unavailable';
  }

  trackAd(EVENT_NAMES.AD_ENTRY_SHOW, unitId, context);
  trackAd(EVENT_NAMES.AD_REQUEST, unitId, context);

  const entry = getEntry(unitId);
  if (!entry) {
    trackAd(EVENT_NAMES.AD_ERROR, unitId, context, { err_code: SDK_ERR_UNAVAILABLE, err_msg: 'unavailable' });
    return 'unavailable';
  }

  entry.pendingContext = context;
  entry.errorReportedThisCycle = false;

  if (!entry.loaded && entry.autoLoading) {
    await waitForInterstitialAutoLoad(entry, 2500);
  }

  try {
    await entry.ad.show();
    entry.loaded = false;
    trackAd(EVENT_NAMES.AD_SHOW, unitId, context);
    return 'shown';
  } catch (err) {
    const firstErr = err as { errMsg?: string; errCode?: number } | undefined;
    const firstCode = Number(firstErr?.errCode ?? -1);
    if (NON_RETRYABLE_INTERSTITIAL_ERR_CODES.has(firstCode)) {
      reportAdErrorOnce(entry, firstCode, String(firstErr?.errMsg || 'throttled'));
      return 'error';
    }
    try {
      await entry.ad.load();
      await entry.ad.show();
      trackAd(EVENT_NAMES.AD_SHOW, unitId, context);
      return 'shown';
    } catch (err2) {
      const e = (err2 ?? err) as { errMsg?: string; errCode?: number } | undefined;
      reportAdErrorOnce(entry, Number(e?.errCode ?? -1), String(e?.errMsg || 'unknown'));
      return 'error';
    }
  }
}

/** 仅用于单元测试重置模块内存态 */
export function resetInterstitialGuardForTest(): void {
  entries.clear();
  lastInterstitialShownTs = 0;
  lastInterstitialErrorTs = 0;
}
