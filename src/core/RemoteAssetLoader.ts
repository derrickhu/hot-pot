import { CDN_CONFIG } from '@/config/CdnConfig';

export interface CdnManifestEntry {
  readonly hash?: string;
  readonly size?: number;
}

export interface CdnManifest {
  readonly version?: number;
  readonly updated?: string;
  readonly files: Record<string, CdnManifestEntry>;
}

type WxFileSystemManager = {
  accessSync?: (path: string) => void;
  mkdirSync?: (dirPath: string, recursive?: boolean) => void;
  readFileSync?: (filePath: string, encoding?: string) => string;
  writeFileSync?: (filePath: string, data: string, encoding?: string) => void;
  unlinkSync?: (filePath: string) => void;
};

type WxCdnApi = {
  env?: { USER_DATA_PATH?: string };
  getFileSystemManager?: () => WxFileSystemManager;
  downloadFile?: (opts: {
    url: string;
    filePath?: string;
    timeout?: number;
    success?: (res: { statusCode?: number; tempFilePath?: string; filePath?: string }) => void;
    fail?: (err: unknown) => void;
  }) => void;
  request?: (opts: {
    url: string;
    method?: string;
    dataType?: string;
    responseType?: string;
    timeout?: number;
    success?: (res: { statusCode?: number; data?: unknown }) => void;
    fail?: (err: unknown) => void;
  }) => void;
};

/**
 * 全局并发限流下载与本地磁盘缓存加载器（PixiJS + 微信小游戏通用）：
 * - 微信真机 / 开发者工具：将 `cdn_assets/...` 下载到 `wx.env.USER_DATA_PATH/hotpot_cdn_cache_v1/` 并按 manifest hash 校验持久化缓存；
 * - 并发严格限制 <= 6 路，绝不打爆微信 10 并发网络上限；
 * - 本地浏览器 / Headless QA（127.0.0.1 / localhost）自动直接读取本地 `/cdn_assets/...`，无需部署即可离线调试。
 */
class RemoteAssetLoaderClass {
  private readonly cdnPrefixes = CDN_CONFIG.cdnDirs.map((d) => `${this.normalize(d)}/`);
  private manifest: CdnManifest | null = null;
  private manifestPromise: Promise<boolean> | null = null;
  private inflightDownloads = new Map<string, Promise<string | null>>();
  private validCacheKeys = new Set<string>();
  private activeDownloads = 0;
  private waitQueue: Array<() => void> = [];

  private normalize(rawPath: string): string {
    return rawPath.replace(/^\/+/, '').replace(/\\/g, '/');
  }

  private getWxApi(): WxCdnApi | null {
    const g = globalThis as { wx?: WxCdnApi };
    return g.wx ?? null;
  }

  private isLocalDevBrowser(): boolean {
    if (typeof window === 'undefined' || !window.location) {
      return false;
    }
    const host = window.location.hostname;
    return host === '127.0.0.1' || host === 'localhost' || host === '0.0.0.0';
  }

  private getFs(): WxFileSystemManager | null {
    try {
      return this.getWxApi()?.getFileSystemManager?.() ?? null;
    } catch {
      return null;
    }
  }

  private getUserDataPath(): string {
    return this.getWxApi()?.env?.USER_DATA_PATH ?? '';
  }

  get canCacheLocally(): boolean {
    if (this.isLocalDevBrowser()) {
      return false;
    }
    return Boolean(this.getFs() && this.getUserDataPath());
  }

  isCdnPath(rawPath: string): boolean {
    if (!CDN_CONFIG.enabled) {
      return false;
    }
    const norm = this.normalize(rawPath);
    return this.cdnPrefixes.some((prefix) => norm.startsWith(prefix));
  }

  getCdnUrl(rawPath: string): string {
    const norm = this.normalize(rawPath);
    const base = CDN_CONFIG.baseUrl.replace(/\/+$/, '');
    const prefix = CDN_CONFIG.filePrefix.replace(/^\/+|\/+$/g, '');
    const encoded = norm.split('/').map((seg) => encodeURIComponent(seg)).join('/');
    return `${base}/${prefix}/${encoded}`;
  }

  private getCachePath(logicalPath: string): string {
    const root = this.getUserDataPath().replace(/\/+$/, '');
    return `${root}/${CDN_CONFIG.cacheRootName}/${this.normalize(logicalPath)}`;
  }

  private ensureParentDir(filePath: string): void {
    const fs = this.getFs();
    if (!fs?.mkdirSync) return;
    const idx = filePath.lastIndexOf('/');
    if (idx <= 0) return;
    const dir = filePath.slice(0, idx);
    try {
      fs.accessSync?.(dir);
    } catch {
      try {
        fs.mkdirSync(dir, true);
      } catch {
        // 并发建目录冲突可安全忽略
      }
    }
  }

  private isDiskCacheValid(logicalPath: string): boolean {
    if (!this.canCacheLocally) return false;
    const norm = this.normalize(logicalPath);
    const cachePath = this.getCachePath(norm);
    const expectedHash = this.manifest?.files?.[norm]?.hash;

    if (this.validCacheKeys.has(norm) && !expectedHash) {
      return true;
    }

    const fs = this.getFs();
    if (!fs?.accessSync) return false;
    try {
      fs.accessSync(cachePath);
    } catch {
      this.validCacheKeys.delete(norm);
      return false;
    }

    if (expectedHash && fs.readFileSync) {
      try {
        const storedHash = String(fs.readFileSync(`${cachePath}.meta`, 'utf-8') || '').trim();
        if (storedHash !== expectedHash) {
          this.validCacheKeys.delete(norm);
          return false;
        }
      } catch {
        this.validCacheKeys.delete(norm);
        return false;
      }
    }

    this.validCacheKeys.add(norm);
    return true;
  }

  /** 拉取云端 manifest.json（强制走 wx.request 文本，规避 CloudBase downloadFile JSON 解析坑） */
  async fetchManifest(): Promise<boolean> {
    if (!CDN_CONFIG.enabled || this.isLocalDevBrowser()) {
      return false;
    }
    if (this.manifestPromise) {
      return this.manifestPromise;
    }

    this.manifestPromise = (async (): Promise<boolean> => {
      const url = `${this.getCdnUrl('manifest.json')}?_t=${Date.now()}`;
      try {
        const text = await this.requestText(url);
        if (text) {
          const parsed = JSON.parse(text) as CdnManifest;
          if (parsed && parsed.files) {
            this.manifest = parsed;
            if (this.canCacheLocally) {
              const mp = this.getCachePath('manifest.json');
              this.ensureParentDir(mp);
              try {
                this.getFs()?.writeFileSync?.(mp, text, 'utf-8');
              } catch {
                // ignore
              }
            }
            return true;
          }
        }
      } catch (err) {
        console.warn('[RemoteAssetLoader] fetchManifest failed, fallback to cached manifest', err);
      }
      this.loadCachedManifest();
      return Boolean(this.manifest);
    })();

    return this.manifestPromise;
  }

  private loadCachedManifest(): void {
    if (!this.canCacheLocally) return;
    try {
      const raw = this.getFs()?.readFileSync?.(this.getCachePath('manifest.json'), 'utf-8');
      if (raw) {
        const parsed = JSON.parse(raw) as CdnManifest;
        if (parsed && parsed.files) {
          this.manifest = parsed;
        }
      }
    } catch {
      // ignore
    }
  }

  private requestText(url: string): Promise<string | null> {
    const api = this.getWxApi();
    if (api?.request) {
      return new Promise((resolve) => {
        api.request!({
          url,
          method: 'GET',
          dataType: 'text',
          responseType: 'text',
          timeout: 8000,
          success: (res) => {
            if (res.statusCode === 200 && res.data != null) {
              resolve(typeof res.data === 'string' ? res.data : JSON.stringify(res.data));
            } else {
              resolve(null);
            }
          },
          fail: () => resolve(null),
        });
      });
    }
    if (typeof fetch === 'function') {
      return fetch(url)
        .then((r) => (r.ok ? r.text() : null))
        .catch(() => null);
    }
    return Promise.resolve(null);
  }

  private acquireSlot(): Promise<void> {
    if (this.activeDownloads < CDN_CONFIG.maxConcurrentDownloads) {
      this.activeDownloads += 1;
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      this.waitQueue.push(() => {
        this.activeDownloads += 1;
        resolve();
      });
    });
  }

  private releaseSlot(): void {
    this.activeDownloads = Math.max(0, this.activeDownloads - 1);
    const next = this.waitQueue.shift();
    if (next) {
      next();
    }
  }

  /**
   * 将逻辑路径解析为可直接喂给 `Image.src` 的路径：
   * - 非 CDN 路径原样返回；
   * - 本地开发浏览器直接返回原路径（由本地静态服务提供）；
   * - 微信环境命中本地缓存直接返回本地磁盘路径，未命中则限流下载后落盘返回。
   */
  async resolveOrDownload(rawPath: string): Promise<string> {
    const norm = this.normalize(rawPath);
    if (!this.isCdnPath(norm)) {
      return rawPath;
    }

    if (this.isLocalDevBrowser()) {
      return norm;
    }

    if (!this.canCacheLocally) {
      return this.getCdnUrl(norm);
    }

    if (this.isDiskCacheValid(norm)) {
      return this.getCachePath(norm);
    }

    const existing = this.inflightDownloads.get(norm);
    if (existing) {
      return (await existing) ?? this.getCdnUrl(norm);
    }

    const job = this.downloadWithRetry(norm).finally(() => {
      this.inflightDownloads.delete(norm);
    });
    this.inflightDownloads.set(norm, job);
    return (await job) ?? this.getCdnUrl(norm);
  }

  /** 批量静默预热（带进度回调，受全局 <= 6 并发限制保护） */
  async preloadPaths(
    paths: readonly string[],
    onProgress?: (loaded: number, total: number) => void,
  ): Promise<void> {
    const unique = Array.from(new Set(paths.map((p) => this.normalize(p)))).filter((p) =>
      this.isCdnPath(p),
    );
    const total = unique.length;
    if (total === 0) {
      onProgress?.(1, 1);
      return;
    }
    if (!this.manifest && !this.isLocalDevBrowser()) {
      await Promise.race([
        this.fetchManifest(),
        new Promise<void>((r) => setTimeout(r, 2500)),
      ]);
    }
    let done = 0;
    await Promise.all(
      unique.map(async (p) => {
        try {
          await this.resolveOrDownload(p);
        } finally {
          done += 1;
          onProgress?.(done, total);
        }
      }),
    );
  }

  private async downloadWithRetry(logicalPath: string): Promise<string | null> {
    const api = this.getWxApi();
    if (!api?.downloadFile) {
      return this.getCdnUrl(logicalPath);
    }

    const cachePath = this.getCachePath(logicalPath);
    const entryHash = this.manifest?.files?.[logicalPath]?.hash;
    const url = entryHash
      ? `${this.getCdnUrl(logicalPath)}?h=${entryHash.slice(0, 8)}`
      : this.getCdnUrl(logicalPath);

    for (let attempt = 0; attempt <= CDN_CONFIG.downloadRetry; attempt += 1) {
      await this.acquireSlot();
      try {
        this.ensureParentDir(cachePath);
        const ok = await new Promise<boolean>((resolve) => {
          let settled = false;
          const finish = (val: boolean) => {
            if (settled) return;
            settled = true;
            resolve(val);
          };
          const timer = setTimeout(() => finish(false), CDN_CONFIG.downloadTimeoutMs);
          api.downloadFile!({
            url,
            filePath: cachePath,
            timeout: CDN_CONFIG.downloadTimeoutMs,
            success: (res) => {
              clearTimeout(timer);
              finish(res.statusCode === 200);
            },
            fail: () => {
              clearTimeout(timer);
              finish(false);
            },
          });
        });

        if (ok) {
          if (entryHash) {
            try {
              this.getFs()?.writeFileSync?.(`${cachePath}.meta`, entryHash, 'utf-8');
            } catch {
              // ignore
            }
          }
          this.validCacheKeys.add(logicalPath);
          return cachePath;
        }
      } finally {
        this.releaseSlot();
      }
      if (attempt < CDN_CONFIG.downloadRetry) {
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
      }
    }

    console.warn('[RemoteAssetLoader] download failed after retries, fallback to https:', logicalPath);
    return null;
  }
}

export const RemoteAssetLoader = new RemoteAssetLoaderClass();
