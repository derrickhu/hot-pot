import {
  CLOUD_SYNC_BASE_DELAY_MS,
  CLOUD_SYNC_DEBOUNCE_MS,
  CLOUD_SYNC_LOG_THRESHOLD,
  CLOUD_SYNC_MAX_BACKOFF_MS,
  CLOUD_SYNC_MAX_FAIL_COUNT,
  CLOUD_SYNC_RETRY_INTERVAL_MS,
  CLOUD_SYNC_SCHEMA_VERSION,
  CLOUD_SYNC_STARTUP_TIMEOUT_MS,
} from '@/config/CloudConfig';
import { BackendError, BackendService } from '@/core/BackendService';
import { PersistService } from '@/core/PersistService';
import { Platform } from '@/core/PlatformService';

export type CloudAuthorityState = 'disabled' | 'unknown' | 'confirmedRemote' | 'cacheOnly';

export interface CloudStartupSyncResult {
  status: 'disabled' | 'confirmed' | 'remote-applied' | 'cache-only';
  reason: string;
}

export interface CloudRemoteWipeOutcome {
  available: boolean;
  success: boolean;
  wipeEpoch?: number;
  error?: string;
}

class CloudSyncManagerClass {
  private initPromise: Promise<void> | null = null;
  private startupPromise: Promise<void> | null = null;
  private cloudReady = false;
  private initDone = false;
  private syncTimer: ReturnType<typeof setTimeout> | null = null;
  private retryTimer: ReturnType<typeof setInterval> | null = null;
  private syncFailCount = 0;
  private syncDisabled = false;
  private syncing = false;
  private syncPending = false;
  private wiping = false;
  private authorityState: CloudAuthorityState = this.enabled ? 'unknown' : 'disabled';
  private lastStartupRemoteApplied = false;

  constructor() {
    PersistService.subscribe((changedKeys) => {
      if (this.wiping) {
        return;
      }
      if (changedKeys.length > 0) {
        this.scheduleSync(`dirty:${changedKeys.length}`);
      }
    });
  }

  get enabled(): boolean {
    return BackendService.available;
  }

  get ready(): boolean {
    return this.cloudReady;
  }

  get userId(): string {
    return BackendService.userId;
  }

  get openId(): string {
    return BackendService.openId;
  }

  get unionId(): string {
    return BackendService.unionId;
  }

  get statusSummary(): string {
    if (!this.enabled || this.authorityState === 'disabled') return '本地模式';
    if (this.wiping) return '正在清档重置';
    if (this.authorityState === 'cacheOnly') return '离线缓存（待重连）';
    if (this.authorityState === 'confirmedRemote') {
      return PersistService.isCloudDirty() ? '云端已连（待同步）' : '云端已同步';
    }
    return '连接中';
  }

  /** 置竞态熔断锁并取消所有待发防抖上行，防止 GM 清档瞬间旧内存态被异步推回云端 */
  beginWipe(): void {
    this.wiping = true;
    this.syncPending = false;
    if (this.syncTimer) {
      clearTimeout(this.syncTimer);
      this.syncTimer = null;
    }
  }

  endWipe(): void {
    this.wiping = false;
  }

  prewarm(): void {
    if (!this.enabled) {
      return;
    }
    if (!this.startupPromise) {
      this.startupPromise = this.initialize();
    }
  }

  async awaitStartupSync(timeoutMs = CLOUD_SYNC_STARTUP_TIMEOUT_MS): Promise<CloudStartupSyncResult> {
    if (!this.enabled) {
      this.authorityState = 'disabled';
      return { status: 'disabled', reason: 'backend-disabled' };
    }
    this.prewarm();
    if (!this.startupPromise) {
      return { status: 'disabled', reason: 'startup-missing' };
    }
    let timer: ReturnType<typeof setTimeout> | null = null;
    const result = await Promise.race([
      this.startupPromise.then(() => 'done' as const).catch(() => 'done' as const),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, timeoutMs);
      }).then(() => 'timeout' as const),
    ]);
    if (timer) {
      clearTimeout(timer);
    }
    if (result === 'timeout') {
      return { status: 'cache-only', reason: 'startup-timeout' };
    }
    if (this.authorityState === 'cacheOnly') {
      return { status: 'cache-only', reason: 'startup-pull-failed' };
    }
    return {
      status: this.lastStartupRemoteApplied ? 'remote-applied' : 'confirmed',
      reason: this.lastStartupRemoteApplied ? 'remote-imported' : 'cloud-confirmed',
    };
  }

  async awaitAuthoritativeStartup(): Promise<CloudStartupSyncResult> {
    return this.awaitStartupSync(CLOUD_SYNC_STARTUP_TIMEOUT_MS);
  }

  scheduleSync(reason = 'debounce'): void {
    if (!this.enabled || this.wiping) {
      return;
    }
    this.prewarm();
    if (this.authorityState === 'cacheOnly') {
      this.syncPending = true;
      return;
    }
    if (!this.initDone) {
      this.syncPending = true;
      return;
    }
    if (!this.cloudReady || this.syncDisabled) {
      return;
    }
    if (this.syncTimer) {
      clearTimeout(this.syncTimer);
    }
    const delay = this.syncFailCount > 0
      ? Math.min(CLOUD_SYNC_BASE_DELAY_MS * Math.pow(2, this.syncFailCount - 1), CLOUD_SYNC_MAX_BACKOFF_MS)
      : CLOUD_SYNC_DEBOUNCE_MS;
    this.syncTimer = setTimeout(() => {
      this.syncTimer = null;
      void this.syncToCloud(reason);
    }, delay);
  }

  async flushNow(reason = 'manual'): Promise<void> {
    if (!this.enabled || this.wiping) {
      return;
    }
    this.prewarm();
    if (this.startupPromise) {
      try {
        await this.startupPromise;
      } catch {
        // Initialization failures already fall back to local cache.
      }
    }
    if (this.wiping || this.authorityState === 'cacheOnly' || !this.cloudReady) {
      return;
    }
    if (this.syncTimer) {
      clearTimeout(this.syncTimer);
      this.syncTimer = null;
    }
    await this.syncToCloud(reason, true);
  }

  /**
   * 远端全量清档（GM 一键清档专用）：
   * - 优先调用 POST /hotpot-api/save/wipe 写入单调递增 wipeEpoch 墓碑（彻底阻断多端旧档复活）；
   * - 兼容兜底：若旧版云函数尚未注册 /save/wipe（404），降级以 forceOverwrite/forceWipe 覆写空档；
   * - 断网兜底：本地持久化 forceOverwrite=true，下次联网冷启强制清云防复活。
   */
  async wipeRemoteSave(): Promise<CloudRemoteWipeOutcome> {
    if (!this.enabled) {
      return { available: false, success: true };
    }
    const fp = this.buildClientFingerprint();
    try {
      await BackendService.ensureToken();
      this.cloudReady = !!BackendService.userId;
      if (!this.cloudReady) {
        PersistService.setWipeMeta({
          wipeEpoch: PersistService.getCloudSyncMeta().wipeEpoch + 1,
          forceOverwrite: true,
          dirty: true,
        });
        return { available: true, success: false, error: '未获取到登录身份' };
      }
      try {
        const res = await BackendService.wipeSave({
          schemaVersion: CLOUD_SYNC_SCHEMA_VERSION,
          clientFingerprint: fp,
          payload: {},
        });
        const nextEpoch = Number(res.wipeEpoch || 1);
        PersistService.setWipeMeta({
          wipeEpoch: nextEpoch,
          updatedAt: res.updatedAt || Date.now(),
          forceOverwrite: false,
          dirty: false,
        });
        this.confirmRemoteBaseline(res.updatedAt || Date.now(), `remote-wipe:epoch=${nextEpoch}`);
        return { available: true, success: true, wipeEpoch: nextEpoch };
      } catch (err) {
        if (err instanceof BackendError && err.status === 404) {
          const now = Date.now();
          const pushRes = await BackendService.pushSave({
            schemaVersion: CLOUD_SYNC_SCHEMA_VERSION,
            updatedAt: now,
            baseRemoteUpdatedAt: 0,
            wipeEpoch: PersistService.getCloudSyncMeta().wipeEpoch + 1,
            forceOverwrite: true,
            forceWipe: true,
            clientFingerprint: fp,
            payload: {},
          });
          const nextEpoch = Number(pushRes.wipeEpoch || PersistService.getCloudSyncMeta().wipeEpoch + 1);
          PersistService.setWipeMeta({
            wipeEpoch: nextEpoch,
            updatedAt: pushRes.updatedAt || now,
            forceOverwrite: false,
            dirty: false,
          });
          this.confirmRemoteBaseline(pushRes.updatedAt || now, 'remote-wipe-force-push');
          return { available: true, success: true, wipeEpoch: nextEpoch };
        }
        throw err;
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      console.warn('[CloudSync] wipeRemoteSave failed, persisting forceOverwrite marker:', msg);
      PersistService.setWipeMeta({
        wipeEpoch: PersistService.getCloudSyncMeta().wipeEpoch + 1,
        forceOverwrite: true,
        dirty: true,
      });
      return { available: true, success: false, error: msg };
    }
  }

  private async initialize(): Promise<void> {
    if (this.initPromise) {
      return this.initPromise;
    }
    this.initPromise = (async () => {
      try {
        await BackendService.ensureToken();
        this.cloudReady = !!BackendService.userId;
        if (!this.cloudReady) {
          this.enterCacheOnly('no-user-id');
          return;
        }
        await this.pullFromCloudOnStartup();
      } catch (error) {
        console.warn('[CloudSync] init failed, using local cache', error);
        this.enterCacheOnly('init-failed');
      } finally {
        this.initDone = true;
        if (this.syncPending && this.cloudReady && !this.wiping) {
          this.syncPending = false;
          this.scheduleSync('pending-after-init');
        }
      }
    })();
    return this.initPromise;
  }

  private async pullFromCloudOnStartup(): Promise<void> {
    let remote;
    try {
      remote = await BackendService.pullSave();
    } catch (error) {
      console.warn('[CloudSync] startup pull failed, keeping local cache', error);
      this.enterCacheOnly('startup-pull-failed');
      return;
    }

    const localSnapshot = PersistService.exportCloudSnapshot();
    const localMeta = PersistService.getCloudSyncMeta();
    const hasLocalData = localSnapshot.payloadKeys.length > 0;
    const remoteEpoch = Number(remote.wipeEpoch || 0);
    const remoteUpdatedAt = Number(remote.updatedAt) || 0;

    // 1. 离线清档强制覆写恢复：上次断网清档留下 forceOverwrite 标记时，主动覆写远端防复活
    if (localMeta.forceOverwrite) {
      this.confirmRemoteBaseline(remoteUpdatedAt, 'startup-offline-wipe-pending');
      void this.wipeRemoteSave();
      return;
    }

    // 2. 多端清档防复活铁律：远端存在更高代际 wipeEpoch（其它设备已执行 GM 清档），权威覆写本地
    if (remoteEpoch > localMeta.wipeEpoch) {
      PersistService.importCloudSnapshot({
        updatedAt: remoteUpdatedAt || Date.now(),
        wipeEpoch: remoteEpoch,
        payload: remote.wiped ? {} : (remote.payload || {}),
        reason: remote.wiped ? 'wipe' : 'startup',
      });
      this.confirmRemoteBaseline(remoteUpdatedAt, `startup-remote-wipe-epoch=${remoteEpoch}`);
      this.lastStartupRemoteApplied = true;
      return;
    }

    // 3. 空云档保护（对齐工作室红线）：云端为空时绝不清空本地进度，保留本地并标脏待上行
    if (!remote.exists || Object.keys(remote.payload || {}).length === 0) {
      this.confirmRemoteBaseline(remoteUpdatedAt, remote.exists ? 'startup-empty-remote-keep-local' : 'startup-no-remote-keep-local');
      if (hasLocalData) {
        PersistService.touchCloudMeta();
        this.scheduleSync('startup-empty-remote-push-local');
      }
      this.lastStartupRemoteApplied = false;
      return;
    }

    const hasKnownRemoteBaseline = localMeta.remoteUpdatedAt > 0;
    const shouldApplyRemote = !hasLocalData || !hasKnownRemoteBaseline || remoteUpdatedAt > localMeta.remoteUpdatedAt;
    if (shouldApplyRemote) {
      PersistService.importCloudSnapshot({
        updatedAt: remoteUpdatedAt,
        wipeEpoch: remoteEpoch,
        payload: remote.payload || {},
        reason: 'startup',
      });
      this.confirmRemoteBaseline(remoteUpdatedAt, 'startup-remote-imported');
      this.lastStartupRemoteApplied = true;
      return;
    }

    this.confirmRemoteBaseline(remoteUpdatedAt, 'startup-remote-confirmed');
    if (PersistService.isCloudDirty()) {
      this.scheduleSync('startup-local-dirty');
    }
  }

  private async syncToCloud(reason: string, force = false): Promise<void> {
    if (this.wiping || !this.cloudReady || (!force && this.syncDisabled) || this.authorityState === 'cacheOnly') {
      return;
    }
    if (this.syncing) {
      this.syncPending = true;
      return;
    }
    this.syncing = true;
    try {
      const snapshot = PersistService.exportCloudSnapshot();
      if ((!PersistService.isCloudDirty() && !snapshot.forceOverwrite) || (snapshot.payloadKeys.length === 0 && !snapshot.forceOverwrite)) {
        return;
      }
      if (snapshot.updatedAt <= 0) {
        PersistService.touchCloudMeta();
      }
      const finalSnapshot = PersistService.exportCloudSnapshot();
      try {
        const res = await BackendService.pushSave({
          schemaVersion: finalSnapshot.schemaVersion,
          updatedAt: finalSnapshot.updatedAt,
          baseRemoteUpdatedAt: finalSnapshot.baseRemoteUpdatedAt,
          wipeEpoch: finalSnapshot.wipeEpoch,
          forceOverwrite: finalSnapshot.forceOverwrite || undefined,
          clientFingerprint: this.buildClientFingerprint(),
          payload: finalSnapshot.payload,
        });
        PersistService.markCloudSynced(res.updatedAt || finalSnapshot.updatedAt, res.wipeEpoch);
        this.confirmRemoteBaseline(res.updatedAt || finalSnapshot.updatedAt, `push-ok:${reason}`);
        this.syncFailCount = 0;
        this.syncDisabled = false;
        if (this.retryTimer) {
          clearInterval(this.retryTimer);
          this.retryTimer = null;
        }
      } catch (error) {
        if (error instanceof BackendError && error.code === 'WIPED_BY_OTHER_CLIENT' && error.data?.remote) {
          const remote = error.data.remote as { updatedAt?: number; wipeEpoch?: number; wiped?: boolean; payload?: Record<string, string> };
          const nextEpoch = Number(remote.wipeEpoch ?? error.data?.wipeEpoch ?? 0);
          PersistService.importCloudSnapshot({
            updatedAt: Number(remote.updatedAt) || Date.now(),
            wipeEpoch: nextEpoch,
            payload: remote.wiped ? {} : (remote.payload || {}),
            reason: 'wipe',
          });
          this.confirmRemoteBaseline(Number(remote.updatedAt) || Date.now(), `wiped-by-other-client:epoch=${nextEpoch}`);
          this.syncFailCount = 0;
          this.syncDisabled = false;
          return;
        }
        if (error instanceof BackendError && error.code === 'STALE_UPDATE' && error.data?.remote) {
          const remote = error.data.remote as { updatedAt?: number; wipeEpoch?: number; payload?: Record<string, string> };
          const remotePayload = remote.payload || {};
          // 空档 STALE 不覆盖本地
          if (Object.keys(remotePayload).length > 0) {
            PersistService.importCloudSnapshot({
              updatedAt: Number(remote.updatedAt) || Date.now(),
              wipeEpoch: Number(remote.wipeEpoch ?? error.data?.wipeEpoch ?? 0),
              payload: remotePayload,
              reason: 'stale-update',
            });
          }
          this.confirmRemoteBaseline(Number(remote.updatedAt) || Date.now(), 'stale-update');
          this.syncFailCount = 0;
          this.syncDisabled = false;
          return;
        }
        throw error;
      }
    } catch (error: any) {
      this.syncFailCount += 1;
      if (this.syncFailCount <= CLOUD_SYNC_LOG_THRESHOLD) {
        console.warn(`[CloudSync] push failed (${this.syncFailCount}/${CLOUD_SYNC_MAX_FAIL_COUNT})`, error?.message || error);
      }
      if (this.syncFailCount >= CLOUD_SYNC_MAX_FAIL_COUNT) {
        this.syncDisabled = true;
        if (!this.retryTimer) {
          this.retryTimer = setInterval(() => {
            if (!this.wiping && !this.syncing && PersistService.isCloudDirty()) {
              void this.syncToCloud('retry-interval', true);
            }
          }, CLOUD_SYNC_RETRY_INTERVAL_MS);
        }
      } else if (PersistService.isCloudDirty()) {
        this.scheduleSync(`retry-after-fail:${reason}`);
      }
    } finally {
      this.syncing = false;
      if (this.syncPending && !this.syncDisabled && !this.wiping) {
        this.syncPending = false;
        this.scheduleSync('pending-resume');
      }
    }
  }

  private buildClientFingerprint(): string {
    const info = Platform.getSystemInfoSync() || {};
    return [
      Platform.name,
      info.brand,
      info.model,
      info.platform,
      info.version,
    ].filter(Boolean).join('|').slice(0, 160);
  }

  private enterCacheOnly(reason: string): void {
    if (this.authorityState === 'cacheOnly') {
      return;
    }
    this.authorityState = 'cacheOnly';
    console.warn(`[CloudSync] cacheOnly reason=${reason}`);
  }

  private confirmRemoteBaseline(remoteUpdatedAt: number, reason: string): void {
    this.authorityState = 'confirmedRemote';
    console.log(`[CloudSync] remote baseline confirmed reason=${reason}, remoteUpdatedAt=${remoteUpdatedAt}`);
  }
}

export const CloudSyncManager = new CloudSyncManagerClass();
