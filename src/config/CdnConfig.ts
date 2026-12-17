/**
 * 《别捞水果》全局唯一 CDN 资源配置（One-Game-One-CDN，腾讯云 CloudBase 存储桶）
 *
 * 设计原则：
 * - 美术质量优先，主线 L41+ 扩展包与「吃遍世界」各国资源包统一放入 `cdn_assets/`，
 *   通过 `project.config.json` packOptions.ignore 排除出微信 30MB 本地代码包，按需走 CDN 下载并落盘缓存；
 * - 同一份配置同时被客户端 `RemoteAssetLoader` 与 `scripts/upload_cdn.mjs` 消费。
 */
export interface CdnConfig {
  readonly enabled: boolean;
  readonly appId: string;
  readonly cloudEnv: string;
  readonly cloudBucket: string;
  readonly baseUrl: string;
  readonly filePrefix: string;
  readonly cacheRootName: string;
  readonly maxConcurrentDownloads: number;
  readonly downloadRetry: number;
  readonly downloadTimeoutMs: number;
  readonly cdnDirs: readonly string[];
  readonly ignoreFiles: readonly string[];
}

export const CDN_CONFIG: CdnConfig = {
  enabled: true,
  appId: 'wxe56f9e1228fd4b5b',
  cloudEnv: 'rosa-env-d7grf78r5dbd37323',
  cloudBucket: '726f-rosa-env-d7grf78r5dbd37323-1414200063',
  baseUrl: 'https://726f-rosa-env-d7grf78r5dbd37323-1414200063.tcb.qcloud.la',
  filePrefix: 'hotpot_cdn',
  cacheRootName: 'hotpot_cdn_cache_v1',
  maxConcurrentDownloads: 6,
  downloadRetry: 2,
  downloadTimeoutMs: 15000,
  cdnDirs: ['cdn_assets'],
  ignoreFiles: ['.DS_Store', 'Thumbs.db', 'game.js'],
};
