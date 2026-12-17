import * as PIXI from 'pixi.js';
import { RemoteAssetLoader } from '@/core/RemoteAssetLoader';
import { ensureSubpackageForAssetPath } from '@/utils/loadBowlSubpackage';

/** 失败重试冷却窗口（ms）：防高频空转的同时，杜绝单次瞬时失败/分包未就绪永久拉黑整局贴图 */
const LOAD_FAIL_COOLDOWN_MS = 3000;

class TextureCacheClass {
  private cache = new Map<string, PIXI.Texture>();
  private inflight = new Map<string, Promise<PIXI.Texture | null>>();
  private failedUntil = new Map<string, number>();

  get(key: string): PIXI.Texture | null {
    const tex = this.cache.get(key);
    if (!tex) return null;
    if (tex.baseTexture?.destroyed) {
      this.cache.delete(key);
      return null;
    }
    return tex;
  }

  unload(key: string): void {
    const texture = this.cache.get(key);
    this.inflight.delete(key);
    this.failedUntil.delete(key);
    if (!texture) {
      return;
    }
    this.cache.delete(key);
    try {
      texture.destroy(true);
    } catch (error) {
      console.warn('[TextureCache] destroy texture failed', key, error);
    }
  }

  unloadMany(keys: Iterable<string>): void {
    for (const key of keys) {
      this.unload(key);
    }
  }

  unloadByPrefix(prefix: string): void {
    const keys = [...this.cache.keys()].filter((key) => key.startsWith(prefix));
    this.unloadMany(keys);
  }

  /** 主图 + 可选变体（同一水果不同切图），变体键为 `${fruitId}__v0` … */
  async loadFruitTextures(
    fruitId: string,
    asset: string,
    variantAssets?: string[] | undefined,
  ): Promise<void> {
    const jobs: Array<Promise<PIXI.Texture | null>> = [this.load(fruitId, asset)];
    if (variantAssets?.length) {
      variantAssets.forEach((src, i) => {
        jobs.push(this.load(`${fruitId}__v${i}`, src));
      });
    }
    await Promise.all(jobs);
  }

  /** 从主图与已加载变体中随机取一张（用于碗内视觉多样性） */
  getRandomForFruit(fruitId: string, variantCount: number): PIXI.Texture | null {
    const n = 1 + Math.max(0, variantCount);
    const i = Math.floor(Math.random() * n);
    const key = i === 0 ? fruitId : `${fruitId}__v${i - 1}`;
    return this.get(key) ?? this.get(fruitId);
  }

  async load(key: string, src: string): Promise<PIXI.Texture | null> {
    const cached = this.get(key);
    if (cached) {
      return cached;
    }

    const pending = this.inflight.get(key);
    if (pending) {
      return pending;
    }

    const retryAt = this.failedUntil.get(key) ?? 0;
    if (retryAt > Date.now()) {
      return null;
    }

    const job = (async (): Promise<PIXI.Texture | null> => {
      try {
        // 加载任意分包资源前自动保证对应微信分包已就绪，杜绝冷启动竞态导致贴图加载失败
        await ensureSubpackageForAssetPath(src);
      } catch (err) {
        console.warn('[TextureCache] subpackage not ready for', src, err);
        return null;
      }

      const resolvedSrc = RemoteAssetLoader.isCdnPath(src)
        ? await RemoteAssetLoader.resolveOrDownload(src)
        : src;
      const texture = await this.loadTextureFromSrc(resolvedSrc);
      if (!texture) {
        this.failedUntil.set(key, Date.now() + LOAD_FAIL_COOLDOWN_MS);
        return null;
      }

      this.failedUntil.delete(key);
      this.cache.set(key, texture);
      return texture;
    })().finally(() => {
      if (this.inflight.get(key) === job) {
        this.inflight.delete(key);
      }
    });

    this.inflight.set(key, job);
    return job;
  }

  private loadTextureFromSrc(src: string): Promise<PIXI.Texture | null> {
    const fromImage = (image: HTMLImageElement) =>
      new Promise<PIXI.Texture | null>((resolve) => {
        let settled = false;
        const finish = (tex: PIXI.Texture | null) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve(tex);
        };
        const timer = setTimeout(() => {
          console.warn('[TextureCache] image load timeout:', src);
          finish(null);
        }, 15000);
        image.onload = () => {
          try {
            const baseTexture = PIXI.BaseTexture.from(image as PIXI.ImageSource);
            finish(new PIXI.Texture(baseTexture));
          } catch (error) {
            console.warn('[TextureCache] create texture failed', src, error);
            finish(null);
          }
        };
        image.onerror = () => finish(null);
        try {
          image.src = src;
        } catch (error) {
          console.warn('[TextureCache] load failed', src, error);
          finish(null);
        }
      });

    const api = typeof wx !== 'undefined' ? wx : null;
    if (api && typeof api.createImage === 'function') {
      return fromImage(api.createImage() as HTMLImageElement);
    }

    if (typeof Image === 'function') {
      const image = new Image();
      image.crossOrigin = 'anonymous';
      return fromImage(image);
    }

    return Promise.resolve(null);
  }
}

export const TextureCache = new TextureCacheClass();
