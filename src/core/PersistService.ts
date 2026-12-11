import { DualSlotStorage, isValidJsonObject, type PublishStorageAdapter } from '@gp/publish-sdk';
import {
  CLOUD_SYNC_ALLOWLIST,
  CLOUD_SYNC_META_KEY,
  CLOUD_SYNC_SCHEMA_VERSION,
} from '@/config/CloudConfig';
import { Platform } from '@/core/PlatformService';

export interface CloudSyncMeta {
  updatedAt: number;
  dirty: boolean;
  lastSyncAt: number;
  remoteUpdatedAt: number;
  wipeEpoch: number;
  forceOverwrite?: boolean;
}

export interface PersistSnapshot {
  schemaVersion: number;
  updatedAt: number;
  baseRemoteUpdatedAt: number;
  wipeEpoch: number;
  forceOverwrite: boolean;
  payload: Record<string, string>;
  payloadKeys: string[];
  sizeBytes: number;
}

type DirtyListener = (changedKeys: string[]) => void;
export type CloudImportReason = 'startup' | 'startup-late' | 'stale-update' | 'manual' | 'wipe';

export interface CloudImportInfo {
  reason: CloudImportReason;
  updatedAt: number;
  changedKeys: string[];
  payloadKeys: string[];
}

type CloudImportListener = (info: CloudImportInfo) => void;

interface WriteOptions {
  markDirty?: boolean;
}

function backupKeyFor(key: string): string {
  return `${key}_bak`;
}

function isValidJsonAny(raw: string): boolean {
  if (isValidJsonObject(raw)) return true;
  if (!raw || typeof raw !== 'string') return false;
  try {
    JSON.parse(raw);
    return true;
  } catch {
    return false;
  }
}

export const platformStorageAdapter: PublishStorageAdapter = {
  get: (key: string) => Platform.getStorageSync(key),
  set: (key: string, value: string) => Platform.setStorageSync(key, value),
  remove: (key: string) => Platform.removeStorageSync(key),
};

class PersistServiceClass {
  private readonly allowlist = new Set<string>(CLOUD_SYNC_ALLOWLIST);
  private readonly dirtyListeners = new Set<DirtyListener>();
  private readonly importListeners = new Set<CloudImportListener>();
  private dirtyTrackingSuspended = 0;

  isCloudSyncKey(key: string): boolean {
    return this.allowlist.has(key);
  }

  readRaw(key: string): string | null {
    return DualSlotStorage.readWithBackupFallback(
      platformStorageAdapter,
      key,
      backupKeyFor(key),
      (raw) => Boolean(raw && raw.length > 0),
    );
  }

  readJSON<T>(key: string): T | null {
    const raw = DualSlotStorage.readWithBackupFallback(
      platformStorageAdapter,
      key,
      backupKeyFor(key),
      isValidJsonAny,
    );
    if (!raw) {
      return null;
    }
    try {
      return JSON.parse(raw) as T;
    } catch (error) {
      console.warn(`[Persist] JSON parse failed key=${key}`, error);
      return null;
    }
  }

  writeRaw(key: string, value: string, options: WriteOptions = {}): void {
    DualSlotStorage.writeWithBackupRotation(
      platformStorageAdapter,
      key,
      backupKeyFor(key),
      value,
      isValidJsonAny,
    );
    if (options.markDirty !== false) {
      this.onDataChanged([key]);
    }
  }

  writeJSON(key: string, value: unknown, options: WriteOptions = {}): void {
    this.writeRaw(key, JSON.stringify(value), options);
  }

  remove(key: string, options: WriteOptions = {}): void {
    DualSlotStorage.removeBoth(platformStorageAdapter, key, backupKeyFor(key));
    if (options.markDirty !== false) {
      this.onDataChanged([key]);
    }
  }

  subscribe(listener: DirtyListener): () => void {
    this.dirtyListeners.add(listener);
    return () => this.dirtyListeners.delete(listener);
  }

  subscribeCloudImport(listener: CloudImportListener): () => void {
    this.importListeners.add(listener);
    return () => this.importListeners.delete(listener);
  }

  withSuppressedDirtyTracking<T>(runner: () => T): T {
    this.dirtyTrackingSuspended += 1;
    try {
      return runner();
    } finally {
      this.dirtyTrackingSuspended = Math.max(0, this.dirtyTrackingSuspended - 1);
    }
  }

  getCloudSyncMeta(): CloudSyncMeta {
    const parsed = this.readJSON<Partial<CloudSyncMeta>>(CLOUD_SYNC_META_KEY);
    if (parsed && typeof parsed.updatedAt === 'number') {
      return {
        updatedAt: parsed.updatedAt,
        dirty: !!parsed.dirty,
        lastSyncAt: typeof parsed.lastSyncAt === 'number' ? parsed.lastSyncAt : 0,
        remoteUpdatedAt: typeof parsed.remoteUpdatedAt === 'number' ? parsed.remoteUpdatedAt : 0,
        wipeEpoch: typeof parsed.wipeEpoch === 'number' && Number.isFinite(parsed.wipeEpoch)
          ? Math.max(0, Math.floor(parsed.wipeEpoch))
          : 0,
        forceOverwrite: parsed.forceOverwrite === true,
      };
    }
    return {
      updatedAt: 0,
      dirty: false,
      lastSyncAt: 0,
      remoteUpdatedAt: 0,
      wipeEpoch: 0,
      forceOverwrite: false,
    };
  }

  isCloudDirty(): boolean {
    return this.getCloudSyncMeta().dirty;
  }

  touchCloudMeta(updatedAt = Date.now()): CloudSyncMeta {
    const prev = this.getCloudSyncMeta();
    const next: CloudSyncMeta = {
      updatedAt,
      dirty: true,
      lastSyncAt: prev.lastSyncAt,
      remoteUpdatedAt: prev.remoteUpdatedAt,
      wipeEpoch: prev.wipeEpoch,
      forceOverwrite: prev.forceOverwrite,
    };
    this.writeMeta(next);
    return next;
  }

  markCloudSynced(updatedAt: number, wipeEpoch?: number): void {
    const prev = this.getCloudSyncMeta();
    this.writeMeta({
      updatedAt: updatedAt > 0 ? updatedAt : prev.updatedAt,
      dirty: false,
      lastSyncAt: Date.now(),
      remoteUpdatedAt: updatedAt > 0 ? updatedAt : prev.remoteUpdatedAt,
      wipeEpoch: typeof wipeEpoch === 'number' && Number.isFinite(wipeEpoch)
        ? Math.max(prev.wipeEpoch, Math.floor(wipeEpoch))
        : prev.wipeEpoch,
      forceOverwrite: false,
    });
  }

  setWipeMeta(opts: { wipeEpoch: number; updatedAt?: number; forceOverwrite?: boolean; dirty?: boolean }): void {
    const prev = this.getCloudSyncMeta();
    const ts = opts.updatedAt && opts.updatedAt > 0 ? opts.updatedAt : Date.now();
    this.writeMeta({
      updatedAt: ts,
      dirty: opts.dirty ?? false,
      lastSyncAt: Date.now(),
      remoteUpdatedAt: ts,
      wipeEpoch: Math.max(prev.wipeEpoch, Math.max(0, Math.floor(opts.wipeEpoch))),
      forceOverwrite: opts.forceOverwrite === true,
    });
  }

  hasAnyLocalCloudData(): boolean {
    return CLOUD_SYNC_ALLOWLIST.some((key) => this.readRaw(key) !== null);
  }

  exportCloudSnapshot(): PersistSnapshot {
    const meta = this.getCloudSyncMeta();
    const payload: Record<string, string> = {};
    let sizeBytes = 0;
    for (const key of CLOUD_SYNC_ALLOWLIST) {
      const raw = this.readRaw(key);
      if (raw === null) {
        continue;
      }
      payload[key] = raw;
      sizeBytes += raw.length;
    }
    const payloadKeys = Object.keys(payload);
    return {
      schemaVersion: CLOUD_SYNC_SCHEMA_VERSION,
      updatedAt: meta.updatedAt,
      baseRemoteUpdatedAt: meta.remoteUpdatedAt,
      wipeEpoch: meta.wipeEpoch,
      forceOverwrite: !!meta.forceOverwrite,
      payload,
      payloadKeys,
      sizeBytes,
    };
  }

  importCloudSnapshot(snapshot: {
    updatedAt?: number;
    wipeEpoch?: number;
    payload?: Record<string, unknown>;
    reason?: CloudImportReason;
  }): void {
    const payload = snapshot.payload || {};
    const updatedAt = typeof snapshot.updatedAt === 'number' ? snapshot.updatedAt : Date.now();
    const prevMeta = this.getCloudSyncMeta();
    const nextEpoch = typeof snapshot.wipeEpoch === 'number' && Number.isFinite(snapshot.wipeEpoch)
      ? Math.max(prevMeta.wipeEpoch, Math.floor(snapshot.wipeEpoch))
      : prevMeta.wipeEpoch;
    const changedKeys: string[] = [];

    this.withSuppressedDirtyTracking(() => {
      for (const key of CLOUD_SYNC_ALLOWLIST) {
        if (Object.prototype.hasOwnProperty.call(payload, key)) {
          const value = payload[key];
          if (value === undefined || value === null) {
            if (this.readRaw(key) !== null) {
              changedKeys.push(key);
            }
            DualSlotStorage.removeBoth(platformStorageAdapter, key, backupKeyFor(key));
          } else {
            const raw = typeof value === 'string' ? value : JSON.stringify(value);
            if (this.readRaw(key) !== raw) {
              changedKeys.push(key);
            }
            DualSlotStorage.writeWithBackupRotation(
              platformStorageAdapter,
              key,
              backupKeyFor(key),
              raw,
              isValidJsonAny,
            );
          }
        } else {
          if (this.readRaw(key) !== null) {
            changedKeys.push(key);
          }
          DualSlotStorage.removeBoth(platformStorageAdapter, key, backupKeyFor(key));
        }
      }
      this.writeMeta({
        updatedAt,
        dirty: false,
        lastSyncAt: Date.now(),
        remoteUpdatedAt: updatedAt,
        wipeEpoch: nextEpoch,
        forceOverwrite: false,
      });
    });

    const payloadKeys = Object.keys(payload);
    this.notifyImportListeners({
      reason: snapshot.reason || 'manual',
      updatedAt,
      changedKeys,
      payloadKeys,
    });
  }

  /**
   * 彻底清空所有本地业务键的主备双槽并通知各内存模块重置回全新新手态。
   */
  wipeAllLocalDualSlots(extraKeys: readonly string[] = []): void {
    const changedKeys: string[] = [];
    this.withSuppressedDirtyTracking(() => {
      for (const key of CLOUD_SYNC_ALLOWLIST) {
        if (this.readRaw(key) !== null) {
          changedKeys.push(key);
        }
        DualSlotStorage.removeBoth(platformStorageAdapter, key, backupKeyFor(key));
      }
      for (const key of extraKeys) {
        if (key) {
          DualSlotStorage.removeBoth(platformStorageAdapter, key, backupKeyFor(key));
        }
      }
      DualSlotStorage.removeBoth(platformStorageAdapter, CLOUD_SYNC_META_KEY, backupKeyFor(CLOUD_SYNC_META_KEY));
    });

    this.notifyImportListeners({
      reason: 'wipe',
      updatedAt: Date.now(),
      changedKeys,
      payloadKeys: [],
    });
  }

  private notifyImportListeners(info: CloudImportInfo): void {
    for (const listener of this.importListeners) {
      try {
        listener(info);
      } catch (error) {
        console.warn('[Persist] cloud import listener failed', error);
      }
    }
  }

  private onDataChanged(changedKeys: string[]): void {
    if (this.dirtyTrackingSuspended > 0) {
      return;
    }
    const syncKeys = changedKeys.filter((key) => this.isCloudSyncKey(key));
    if (syncKeys.length === 0) {
      return;
    }
    const updatedAt = Date.now();
    const prev = this.getCloudSyncMeta();
    this.writeMeta({
      updatedAt,
      dirty: true,
      lastSyncAt: prev.lastSyncAt,
      remoteUpdatedAt: prev.remoteUpdatedAt,
      wipeEpoch: prev.wipeEpoch,
      forceOverwrite: prev.forceOverwrite,
    });
    for (const listener of this.dirtyListeners) {
      try {
        listener(syncKeys);
      } catch (error) {
        console.warn('[Persist] dirty listener failed', error);
      }
    }
  }

  private writeMeta(meta: CloudSyncMeta): void {
    this.withSuppressedDirtyTracking(() => {
      DualSlotStorage.writeWithBackupRotation(
        platformStorageAdapter,
        CLOUD_SYNC_META_KEY,
        backupKeyFor(CLOUD_SYNC_META_KEY),
        JSON.stringify(meta),
        isValidJsonAny,
      );
    });
  }
}

export const PersistService = new PersistServiceClass();
