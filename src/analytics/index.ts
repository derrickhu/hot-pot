import {
  PublishAnalyticsClient,
  type MiniGameLaunchOptionsSnapshot,
} from '@gp/publish-sdk';
import {
  APP_BUILD_VERSION,
  BACKEND_BASE_URL,
  BACKEND_FALLBACK_URL,
  GAME_KEY,
} from '@/config/CloudConfig';
import { Platform } from '@/core/PlatformService';

export type EventParamValue = string | number | boolean | null | undefined;
export type AnalyticsParams = Record<string, EventParamValue>;

export const EVENT_NAMES = {
  SESSION_START: 'session_start',
  SESSION_END: 'session_end',
  APP_SHOW: 'app_show',
  LOGIN: 'login',
  BOOT_MILESTONE: 'boot_milestone',
  LEVEL_START: 'level_start',
  LEVEL_CLEAR: 'level_clear',
  LEVEL_FAIL: 'level_fail',
  TUTORIAL_STEP: 'tutorial_step',
  AD_ENTRY_SHOW: 'ad_entry_show',
  AD_REQUEST: 'ad_request',
  AD_SHOW: 'ad_show',
  AD_CLOSE: 'ad_close',
  AD_ERROR: 'ad_error',
  SHARE_APP_MESSAGE: 'share_app_message',
  SHARE_TIMELINE: 'share_timeline',
  ATTRIBUTION_TOUCHPOINT: 'attribution_touchpoint',
  ATTRIBUTION_RESOLVED: 'attribution_resolved',
  CURRENCY_CHANGE: 'currency_change',
  PURCHASE_COMPLETE: 'purchase_complete',
} as const;

const FLUSH_INTERVAL_MS = 15_000;
const client = new PublishAnalyticsClient();
let inited = false;
let commonParams: Record<string, unknown> = {};
let flushTimer: ReturnType<typeof setInterval> | null = null;
let lastHideTs = 0;

function sanitizeParams(raw?: AnalyticsParams): Record<string, unknown> {
  const out: Record<string, unknown> = { ...commonParams };
  if (!raw) return out;
  for (const [k, v] of Object.entries(raw)) {
    if (v !== undefined) {
      out[k] = v;
    }
  }
  return out;
}

function mapPlatform(): string {
  if (Platform.isDouyin) return 'douyin';
  if (Platform.isWechat) return 'wechat';
  if (Platform.isMinigame) return 'unknown';
  return 'h5';
}

/** hot-pot 统一经分埋点入口：全面接入 @gp/publish-sdk PublishAnalyticsClient */
export function initAnalytics(opts?: { userId?: string; debug?: boolean }): void {
  if (inited) return;

  const sys = Platform.getSystemInfoSync() || {};
  client.init({
    gameKey: GAME_KEY,
    platform: mapPlatform(),
    appVersion: APP_BUILD_VERSION,
    primaryOrigin: BACKEND_BASE_URL,
    fallbackOrigin: BACKEND_FALLBACK_URL,
    autoCaptureAttribution: true,
    autoRefreshNetwork: true,
    storage: {
      get: (k) => Platform.getStorageSync(k),
      set: (k, v) => Platform.setStorageSync(k, v),
      remove: (k) => Platform.removeStorageSync(k),
    },
    transport: {
      request: (req) =>
        Platform.request({
          url: req.url,
          method: (req.method || 'POST') as 'GET' | 'POST' | 'PUT' | 'DELETE',
          data: req.data,
          headers: req.headers,
          timeoutMs: req.timeoutMs,
        }),
    },
    device: {
      brand: String(sys.brand || sys.deviceBrand || ''),
      model: String(sys.model || sys.deviceModel || ''),
      system: String(sys.system || ''),
      sdk_version: String(sys.SDKVersion || sys.sdkVersion || ''),
      screen_w: Number(sys.screenWidth) || 0,
      screen_h: Number(sys.screenHeight) || 0,
    },
  });

  client.installGlobalErrorHook();
  if (opts?.userId) {
    client.setUserId(opts.userId);
  }

  Platform.onHide(() => {
    lastHideTs = Date.now();
    client.trackSessionEnd('app-hide');
    void client.flush();
  });

  Platform.onShow((showOpts) => {
    if (lastHideTs > 0) {
      const bgMs = Math.max(0, Date.now() - lastHideTs);
      lastHideTs = 0;
      client.trackAppShow(bgMs, (showOpts || null) as MiniGameLaunchOptionsSnapshot | null);
    }
  });

  if (!flushTimer) {
    flushTimer = setInterval(() => {
      if (client.getPendingCount() > 0) {
        void client.flush();
      }
    }, FLUSH_INTERVAL_MS);
  }

  inited = true;
}

/** 业务登录拿到 openid 后调用，确保后续事件（含 session_start）全部带上 user_id */
export function setAnalyticsUserId(userId: string): void {
  if (!inited) return;
  client.setUserId(userId || '');
  if (userId) {
    void client.flush();
  }
}

export const analytics = {
  track(eventName: string, params?: AnalyticsParams): void {
    if (!inited) return;
    client.track(eventName, sanitizeParams(params));
  },

  trackSessionStart(entry = 'main', cloudSyncStatus = 'unknown', extra?: AnalyticsParams): void {
    if (!inited) return;
    if (extra && Object.keys(extra).length > 0) {
      client.track(EVENT_NAMES.SESSION_START, {
        ...sanitizeParams(extra),
        entry,
        cloud_sync_status: cloudSyncStatus,
      });
    } else {
      client.trackSessionStart(entry, cloudSyncStatus);
    }
    void client.flush();
  },

  trackSessionEnd(reason = 'app-hide', durationMs?: number): void {
    if (!inited) return;
    client.trackSessionEnd(reason, durationMs);
    void client.flush();
  },

  trackBootMilestone(stage: string, elapsedMs?: number, extra?: AnalyticsParams): void {
    if (!inited) return;
    client.trackBootMilestone(stage, elapsedMs, sanitizeParams(extra));
  },

  trackTutorialStep(stepId: string, extra?: AnalyticsParams): void {
    if (!inited) return;
    client.trackTutorialStep(stepId, sanitizeParams(extra), true);
  },

  trackCurrencyChange(currency: string, delta: number, balanceAfter: number, reason: string, extra?: AnalyticsParams): void {
    if (!inited) return;
    client.trackCurrencyChange(currency, delta, balanceAfter, reason, sanitizeParams(extra));
  },

  trackAttributionCodeRedeem(code: string, rewardSummary = '', extra?: AnalyticsParams): void {
    if (!inited) return;
    client.trackAttributionCodeRedeem(code, rewardSummary, sanitizeParams(extra));
  },

  trackCrossPromoEvent(action: 'expose' | 'click', targetGame: string, slotId: string, creativeId = '', extra?: AnalyticsParams): void {
    if (!inited) return;
    client.trackCrossPromoEvent(action, targetGame, slotId, creativeId, sanitizeParams(extra));
  },

  setCommonParams(params: AnalyticsParams): void {
    commonParams = sanitizeParams(params);
  },

  flush(_reason?: string): Promise<boolean> {
    if (!inited) return Promise.resolve(false);
    return client.flush();
  },

  getRawClient(): PublishAnalyticsClient {
    return client;
  },
};
