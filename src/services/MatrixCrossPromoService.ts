/**
 * 工作室 15 游矩阵远端热更互推服务（别捞水果 · hotpot）
 *
 * - 100% 远端热控制：从已加白名单的 CloudBase HTTP 域拉取 GameOS `/game-analysis/api/client/matrix-rules`；
 * - 未来在 GameOS 发行中台一键切换目标游戏、文案、角标、口令或关闭开关，线上快速生效，无需再发游戏包；
 * - 严格非阻塞：网络异常静默降级为不展示，绝不拖慢启动或干扰正常游玩。
 */
import { analytics } from '@/analytics';
import { BACKEND_BASE_URL, GAME_KEY } from '@/config/CloudConfig';
import { Platform } from '@/core/PlatformService';

export interface MatrixCrossPromoRule {
  rule_id: number;
  target_game_key: string;
  target_app_id: string;
  slot: string;
  title: string;
  subtitle: string;
  badge_text: string;
  gift_code: string;
  creative_id: string;
  campaign_id: string;
  utm_query: string;
  weight: number;
  min_cleared_stage: number;
}

const MATRIX_RULES_URL = `${BACKEND_BASE_URL}/game-analysis/api/client/matrix-rules?source_game=${encodeURIComponent(GAME_KEY)}`;
const CACHE_TTL_MS = 5 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 6000;

class MatrixCrossPromoManager {
  private _rules: MatrixCrossPromoRule[] = [];
  private _fetchedAt = 0;
  private _inflight = false;
  private _exposedKeys = new Set<string>();

  /** 非阻塞拉取最新远端互推规则（带 5 分钟内存缓存，6 秒超时，仅微信小游戏生效）。 */
  refresh(onUpdated?: () => void, force = false): void {
    if (!Platform.isWechat) return;
    if (this._inflight) return;
    if (!force && this._fetchedAt > 0 && Date.now() - this._fetchedAt < CACHE_TTL_MS) {
      return;
    }
    this._inflight = true;
    void Platform.request({
      url: MATRIX_RULES_URL,
      method: 'GET',
      timeoutMs: REQUEST_TIMEOUT_MS,
    })
      .then((res) => {
        if (res.statusCode !== 200) return;
        const body = typeof res.data === 'string' ? safeJsonParse(res.data) : res.data;
        if (!body || body.ok === false || !Array.isArray(body.rules)) return;
        const rawList = body.rules;
        const parsed: MatrixCrossPromoRule[] = [];
        for (const item of rawList) {
          if (!item || typeof item !== 'object') continue;
          if (item.enabled === false || item.enabled === 0) continue;
          const appId = String(item.target_app_id || '').trim();
          const targetKey = String(item.target_game_key || '').trim();
          if (!appId || !targetKey || targetKey === GAME_KEY) continue;
          const rawMinStage = item.min_cleared_stage === undefined || item.min_cleared_stage === null
            ? 1
            : Number(item.min_cleared_stage);
          parsed.push({
            rule_id: Number(item.rule_id || 0),
            target_game_key: targetKey,
            target_app_id: appId,
            slot: String(item.slot || 'lobby_float').trim(),
            title: String(item.title || '同厂精选新作').trim(),
            subtitle: String(item.subtitle || '免下载即点即玩 · 幸运呱同厂精品').trim(),
            badge_text: String(item.badge_text || '同厂新作').trim(),
            gift_code: String(item.gift_code || '').trim(),
            creative_id: String(item.creative_id || `${targetKey}_mat_${GAME_KEY}`).trim(),
            campaign_id: String(item.campaign_id || `${targetKey}_matrix`).trim(),
            utm_query: String(item.utm_query || '').trim(),
            weight: Number(item.weight || 100),
            min_cleared_stage: Number.isFinite(rawMinStage) ? Math.max(0, Math.floor(rawMinStage)) : 1,
          });
        }
        parsed.sort((a, b) => b.weight - a.weight);
        this._rules = parsed;
        this._fetchedAt = Date.now();
        onUpdated?.();
      })
      .catch(() => {
        // 静默降级：拉取失败不展示互推入口，绝不阻塞主流程
      })
      .finally(() => {
        this._inflight = false;
      });
  }

  /** 按当前玩家已通关数选出权重最高的一条生效互推规则（未过门槛或中台已关则返回 null）。 */
  pickActiveRule(playerClearedStage: number): MatrixCrossPromoRule | null {
    if (!Platform.isWechat) return null;
    const stage = Number.isFinite(playerClearedStage) ? Math.max(0, Math.floor(playerClearedStage)) : 0;
    for (const rule of this._rules) {
      if (stage >= rule.min_cleared_stage) {
        return rule;
      }
    }
    return null;
  }

  /** 本会话首次曝光上报（每条 target_game_key + creative_id 去重）。 */
  markExposed(rule: MatrixCrossPromoRule): void {
    const key = `${rule.target_game_key}:${rule.creative_id}`;
    if (this._exposedKeys.has(key)) return;
    this._exposedKeys.add(key);
    analytics.trackCrossPromoEvent('expose', rule.target_game_key, rule.slot, rule.creative_id);
  }

  /**
   * 同步触发点击埋点 + 复制口令 + 微信直跳（必须直接在 pointertap 同步调用栈内触发，严禁前置 await）。
   */
  triggerJump(rule: MatrixCrossPromoRule, onAfter?: () => void): void {
    analytics.trackCrossPromoEvent('click', rule.target_game_key, rule.slot, rule.creative_id, {
      action: 'jump',
    });

    if (rule.gift_code) {
      Platform.setClipboard(rule.gift_code);
    }

    const queryPath = rule.utm_query
      ? (rule.utm_query.startsWith('?') ? rule.utm_query : `?${rule.utm_query}`)
      : `?utm_source=studio_matrix&utm_medium=${encodeURIComponent(rule.slot)}&from_game=${encodeURIComponent(GAME_KEY)}`;

    Platform.navigateToMiniProgram({
      appId: rule.target_app_id,
      path: queryPath,
      envVersion: 'release',
      onSuccess: () => {
        onAfter?.();
      },
      onFail: (errMsg) => {
        onAfter?.();
        if (/cancel/i.test(errMsg)) return;
        const tip = rule.gift_code
          ? `已复制口令 ${rule.gift_code}，微信搜目标游戏即可试玩`
          : '微信搜一搜即可免费试玩同厂新作';
        Platform.showToast(tip);
      },
    });
  }
}

function safeJsonParse(raw: string): any {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export const MatrixCrossPromoService = new MatrixCrossPromoManager();
