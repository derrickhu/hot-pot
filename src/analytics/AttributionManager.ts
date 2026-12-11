import { resolveAttributionFromLaunch, type MiniGameLaunchOptionsSnapshot } from '@gp/publish-sdk';
import { analytics, EVENT_NAMES, type EventParamValue } from '@/analytics';
import { GAME_KEY } from '@/config/CloudConfig';
import { Platform } from '@/core/PlatformService';

interface LaunchTouchpoint {
  touch_id: string;
  touch_ts: number;
  source: 'launch' | 'show' | 'manual';
  platform: string;
  launch_scene: string;
  provider: string;
  channel_group: string;
  channel: string;
  campaign_id: string;
  adgroup_id: string;
  creative_id: string;
  click_id: string;
  gdt_vid: string;
  match_source: string;
}

interface StoredAttribution {
  first?: LaunchTouchpoint;
  latest?: LaunchTouchpoint;
  resolved_user_id?: string;
  updated_at: number;
}

const STORAGE_KEY = `${GAME_KEY}_attribution_v1`;

function safeJson(value: unknown): string {
  try {
    return JSON.stringify(value ?? {});
  } catch {
    return '{}';
  }
}

function readString(value: unknown): string {
  if (value === undefined || value === null) return '';
  return String(value).trim();
}

function randomTouchId(): string {
  return `attr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function toCommonParams(touch?: LaunchTouchpoint): Record<string, EventParamValue> {
  if (!touch) return {};
  return {
    attr_provider: touch.provider,
    attr_channel_group: touch.channel_group,
    attr_channel: touch.channel,
    attr_campaign_id: touch.campaign_id,
    attr_adgroup_id: touch.adgroup_id,
    attr_creative_id: touch.creative_id,
    attr_click_id: touch.click_id,
    attr_gdt_vid: touch.gdt_vid,
    attr_launch_scene: touch.launch_scene,
    attr_match_source: touch.match_source,
  };
}

/**
 * 归因管理薄适配层：
 * - 启动/回流触点采集已由 @gp/publish-sdk PublishAnalyticsClient 自动驱动（四轨归因 + 微信场景语义）；
 * - 本模块维护本地 first/latest 触点摘要、公共归因参数注入与用户绑定后的 attribution_resolved 闭环。
 */
class AttributionManagerClass {
  private inited = false;
  private store: StoredAttribution = { updated_at: 0 };

  init(): void {
    if (this.inited) return;
    this.inited = true;
    this.store = this.readStore();

    const launchOptions = Platform.getLaunchOptionsSync?.() || Platform.getEnterOptionsSync?.();
    this.captureOptions('launch', launchOptions);
    Platform.onShow((options) => this.captureOptions('show', options));
    this.applyCommonParams();
  }

  sessionParams(): Record<string, EventParamValue> {
    const first = this.store.first;
    const latest = this.store.latest;
    return {
      attribution_first_provider: first?.provider || 'organic',
      attribution_first_match_source: first?.match_source || 'organic',
      attribution_first_launch_scene: first?.launch_scene || '',
      attribution_latest_provider: latest?.provider || 'organic',
      attribution_latest_match_source: latest?.match_source || 'organic',
      attribution_latest_launch_scene: latest?.launch_scene || '',
      attribution_has_click_id: !!(latest?.click_id || latest?.gdt_vid),
    };
  }

  bindUser(userId: string): void {
    const normalized = readString(userId);
    if (!normalized || this.store.resolved_user_id === normalized) return;
    this.store.resolved_user_id = normalized;
    this.persist();
    const first = this.store.first;
    analytics.track(EVENT_NAMES.ATTRIBUTION_RESOLVED, {
      resolved_user_id: normalized,
      provider: first?.provider || 'organic',
      channel_group: first?.channel_group || 'organic_other',
      channel: first?.channel || '',
      campaign_id: first?.campaign_id || '',
      adgroup_id: first?.adgroup_id || '',
      creative_id: first?.creative_id || '',
      click_id_present: !!(first?.click_id || first?.gdt_vid),
      match_source: first?.match_source || 'organic',
      rule: 'client_first_touch',
    });
  }

  private captureOptions(source: LaunchTouchpoint['source'], options: unknown): void {
    if (!options || typeof options !== 'object') return;
    const isFirst = !this.store.first;
    const resolved = resolveAttributionFromLaunch(options as MiniGameLaunchOptionsSnapshot, isFirst);
    const hasUsefulSignal =
      resolved.provider !== 'organic' ||
      Boolean(resolved.launch_scene) ||
      Boolean(resolved.referrer_app_id);
    if (!hasUsefulSignal) return;

    const touch: LaunchTouchpoint = {
      touch_id: randomTouchId(),
      touch_ts: Date.now(),
      source,
      platform: Platform.name,
      launch_scene: resolved.launch_scene,
      provider: resolved.provider,
      channel_group: resolved.channel_group,
      channel: resolved.channel,
      campaign_id: resolved.campaign_id,
      adgroup_id: resolved.adgroup_id,
      creative_id: resolved.creative_id,
      click_id: resolved.click_id,
      gdt_vid: resolved.gdt_vid,
      match_source: resolved.match_source,
    };

    if (!this.store.first) {
      this.store.first = touch;
    }
    this.store.latest = touch;
    this.persist();
    this.applyCommonParams();
  }

  private applyCommonParams(): void {
    analytics.setCommonParams(toCommonParams(this.store.first || this.store.latest));
  }

  private readStore(): StoredAttribution {
    const raw = Platform.getStorageSync(STORAGE_KEY);
    if (!raw) return { updated_at: 0 };
    try {
      const parsed = JSON.parse(raw) as StoredAttribution;
      return parsed && typeof parsed === 'object' ? parsed : { updated_at: 0 };
    } catch {
      return { updated_at: 0 };
    }
  }

  private persist(): void {
    this.store.updated_at = Date.now();
    Platform.setStorageAsync(STORAGE_KEY, safeJson(this.store));
  }
}

export const AttributionManager = new AttributionManagerClass();
