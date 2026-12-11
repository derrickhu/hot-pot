import {
  GameManageClient,
  STANDARD_WIPE_CONFIRM_BODY,
  STANDARD_WIPE_CONFIRM_TITLE,
  copyToClipboard,
  executeStandardGmWipe,
  formatVersionFooter,
  resolveAppVersion,
  type AppVersionSnapshot,
  type ClaimCodeReply,
  type GameManageState,
  type GmStandardWipeResult,
  type VersionGateStatus,
} from '@gp/publish-sdk';
import {
  APP_BUILD_VERSION,
  BACKEND_BASE_URL,
  BACKEND_FALLBACK_URL,
  BOWL_PROGRESS_KEY,
  CLOUD_SYNC_ALLOWLIST,
  CLOUD_SYNC_META_KEY,
  GAME_DISPLAY_NAME,
  GAME_KEY,
  USER_PROFILE_KEY,
} from '@/config/CloudConfig';
import { BackendService } from '@/core/BackendService';
import { PersistService, platformStorageAdapter } from '@/core/PersistService';
import { Platform } from '@/core/PlatformService';
import { DAILY_LIMITED_REWARD_STATE_KEY } from '@/game/DailyJournalState';
import { CloudSyncManager } from '@/managers/CloudSyncManager';
import { UserProfileService } from '@/services/UserProfileService';
import { ALL_TUTORIAL_STORAGE_KEYS, resetAllTutorialAndIntroFlags } from '@/utils/tutorialState';
import { isWxDevtoolsSimulator } from '@/utils/wxMinigameEnv';

export { STANDARD_WIPE_CONFIRM_TITLE, STANDARD_WIPE_CONFIRM_BODY };

const DAILY_LIMITED_RULE_INTRO_STATE_KEY = 'hot_pot_daily_limited_rule_intro_v1';

type ManageChangeListener = (state: GameManageState) => void;

/**
 * 工作室统一发行底座游戏侧极薄门面（PublishHub）：
 * - 统一承载旁路 GameManageClient（远程 GM 白名单 + 8 位短码 + 6 位认领码 + 版本门控，fail-closed）；
 * - 提供全游统一的双轨 GM 门控（isGmAllowed = 开发者工具 || 经分远程授权）；
 * - 提供全游标配 GM「本地双槽 + 远程云端 wipeEpoch 全量一键清档」闭环；
 * - 提供动态真实版本号、合规剪贴板复制等统一包能力。
 */
class PublishHubClass {
  readonly manage: GameManageClient;
  private readonly listeners = new Set<ManageChangeListener>();
  private syncInflight: Promise<boolean> | null = null;
  private onShowBound = false;

  constructor() {
    this.manage = new GameManageClient({
      gameKey: GAME_KEY,
      primaryOrigin: BACKEND_BASE_URL,
      fallbackOrigin: BACKEND_FALLBACK_URL,
      storage: platformStorageAdapter,
      isDevtools: () => isWxDevtoolsSimulator(),
      transport: {
        request: (opts) =>
          Platform.request({
            url: opts.url,
            method: (opts.method || 'POST') as 'GET' | 'POST' | 'PUT' | 'DELETE',
            data: opts.data,
            headers: opts.headers,
            timeoutMs: opts.timeoutMs,
          }),
      },
    });
  }

  /** 启动后挂载切前台自动静默刷新旁路配置（不阻塞主流程） */
  initLifecycle(): void {
    if (this.onShowBound) return;
    this.onShowBound = true;
    Platform.onShow(() => {
      if (BackendService.userId) {
        void this.syncRemoteManageConfig();
      }
    });
  }

  getManageState(): GameManageState {
    return this.manage.getState();
  }

  /** 真机门控固定为 IsDevEnv || RemoteGmEnabled（fail-closed）；广告跳过兜底仍仅看 isWxDevtoolsSimulator() */
  isGmAllowed(): boolean {
    return this.manage.isGmAllowed();
  }

  hasGmPermission(perm: string): boolean {
    return this.manage.hasPermission(perm);
  }

  onManageStateChange(listener: ManageChangeListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  getVersionSnapshot(): AppVersionSnapshot {
    return resolveAppVersion(APP_BUILD_VERSION);
  }

  getVersionFooter(): string {
    return formatVersionFooter(GAME_DISPLAY_NAME, APP_BUILD_VERSION);
  }

  evaluateVersionGate(): VersionGateStatus {
    return this.manage.evaluateVersionGate(this.getVersionSnapshot().rawVersion);
  }

  /** 对普通玩家展示的中性玩家 ID（优先 8 位短码，严禁暴露 OpenID/UnionID/wx: 等研发术语） */
  getNeutralPlayerId(): string {
    const state = this.manage.getState();
    if (state.playerCode) {
      return state.playerCode;
    }
    const uid = BackendService.userId;
    if (uid) {
      const clean = uid.includes(':') ? uid.slice(uid.indexOf(':') + 1) : uid;
      if (clean.length >= 8) {
        return `${clean.slice(0, 4).toUpperCase()}-${clean.slice(-4).toUpperCase()}`;
      }
      return clean;
    }
    return '本地旅人';
  }

  copyText(text: string): boolean {
    return copyToClipboard(text);
  }

  /**
   * 旁路异步拉取经分 GameManage 配置（GM 白名单、8 位短码、版本发布控制）。
   * 失败一律 fail-closed，绝不阻塞进游戏。
   */
  async syncRemoteManageConfig(): Promise<boolean> {
    if (!BackendService.userId) {
      return false;
    }
    if (this.syncInflight) {
      return this.syncInflight;
    }
    const identity = {
      platform: BackendService.platform,
      userId: BackendService.userId,
      openId: BackendService.openId,
      unionId: BackendService.unionId,
      appVersion: this.getVersionSnapshot().rawVersion,
    };
    this.syncInflight = this.manage
      .fetchGameConfig(identity)
      .then((ok) => {
        this.emitState();
        return ok;
      })
      .catch(() => {
        this.emitState();
        return false;
      })
      .finally(() => {
        this.syncInflight = null;
      });
    return this.syncInflight;
  }

  /**
   * 5 连点账号诊断窗触发的 6 位一次性认领码申请：
   * 若微信真机命中历史 7 天缓存且 UnionID 为空，主动走 hotpot-api/login 刷新一次身份以拿到最新 UnionID。
   */
  async requestClaimCode(): Promise<ClaimCodeReply> {
    try {
      if (!BackendService.userId) {
        await BackendService.ensureToken();
      } else if (Platform.isWechat && !BackendService.unionId) {
        await BackendService.forceRefreshLogin('union_refresh').catch(() => undefined);
      }
    } catch {
      // ignore login refresh error; continue with current identity if available
    }
    if (!BackendService.userId) {
      return { ok: false, error: '账号尚未初始化，请联网后重试' };
    }
    const reply = await this.manage.requestClaimCode({
      platform: BackendService.platform,
      userId: BackendService.userId,
      openId: BackendService.openId,
      unionId: BackendService.unionId,
      appVersion: this.getVersionSnapshot().rawVersion,
    });
    if (reply.ok) {
      void this.syncRemoteManageConfig();
    }
    return reply;
  }

  /**
   * 全工作室标配 GM「本地主备双槽 + 远程云端 wipeEpoch 全量一键清档」闭环。
   * 调用前 UI 层必须经过二次防误触确认弹窗。
   */
  async gmWipeAllSave(onReloadHome?: () => void): Promise<GmStandardWipeResult> {
    const extraLocalKeys: string[] = [];
    for (const key of CLOUD_SYNC_ALLOWLIST) {
      if (key !== BOWL_PROGRESS_KEY) {
        extraLocalKeys.push(key, `${key}_bak`);
      }
    }
    extraLocalKeys.push(
      CLOUD_SYNC_META_KEY,
      `${CLOUD_SYNC_META_KEY}_bak`,
      DAILY_LIMITED_REWARD_STATE_KEY,
      `${DAILY_LIMITED_REWARD_STATE_KEY}_bak`,
      DAILY_LIMITED_RULE_INTRO_STATE_KEY,
      `${DAILY_LIMITED_RULE_INTRO_STATE_KEY}_bak`,
      USER_PROFILE_KEY,
      ...ALL_TUTORIAL_STORAGE_KEYS,
    );

    CloudSyncManager.beginWipe();
    try {
      return await executeStandardGmWipe({
        manage: this.manage,
        storage: platformStorageAdapter,
        savePrimaryKey: BOWL_PROGRESS_KEY,
        saveBackupKey: `${BOWL_PROGRESS_KEY}_bak`,
        extraLocalKeys,
        resetMemoryAndInitFresh: () => {
          resetAllTutorialAndIntroFlags();
          UserProfileService.clear();
          PersistService.wipeAllLocalDualSlots(extraLocalKeys);
        },
        wipeRemote: async () => {
          const outcome = await CloudSyncManager.wipeRemoteSave();
          return {
            available: outcome.available,
            success: outcome.success,
            error: outcome.error,
          };
        },
        reloadToFreshEntry: () => {
          onReloadHome?.();
        },
      });
    } finally {
      CloudSyncManager.endWipe();
    }
  }

  private emitState(): void {
    const snap = this.manage.getState();
    for (const fn of this.listeners) {
      try {
        fn(snap);
      } catch {
        // isolate listener failure
      }
    }
  }
}

export const PublishHub = new PublishHubClass();
