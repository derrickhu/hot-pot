import {
  CloudBaseHttpClient,
  DEFAULT_PUBLISH_AUTH_BASE_URL,
  PublishAuth,
  createAutoMiniGameAdapters,
  type PublishPlatform,
  type PublishSession,
} from '@gp/publish-sdk';
import {
  BACKEND_ANON_ID_KEY,
  BACKEND_BASE_URL,
  BACKEND_FALLBACK_URL,
  BACKEND_GAME_CLUB_DECRYPT_PATH,
  BACKEND_LEVEL_PASS_RATES_PATH,
  BACKEND_LOGIN_PATH,
  BACKEND_PULL_PATH,
  BACKEND_PUSH_PATH,
  BACKEND_RANK_LIST_PATH,
  BACKEND_RANK_MINE_PATH,
  BACKEND_RANK_SUBMIT_PATH,
  BACKEND_REQUEST_TIMEOUT_MS,
  BACKEND_TOKEN_KEY,
  BACKEND_WIPE_PATH,
  GAME_KEY,
} from '@/config/CloudConfig';
import { Platform } from '@/core/PlatformService';

export interface BackendPullResult {
  userId: string;
  platform: string;
  exists: boolean;
  wiped?: boolean;
  wipeEpoch?: number;
  wipedAt?: number;
  schemaVersion: number;
  updatedAt: number;
  payload: Record<string, string>;
  payloadKeys: string[];
  clientFingerprint?: string;
}

export interface BackendPushPayload {
  schemaVersion: number;
  updatedAt: number;
  baseRemoteUpdatedAt: number;
  wipeEpoch?: number;
  forceOverwrite?: boolean;
  forceWipe?: boolean;
  clientFingerprint: string;
  payload: Record<string, string>;
}

export interface BackendPushResult {
  userId: string;
  updatedAt: number;
  wipeEpoch?: number;
  savedAt: number;
  mode: 'insert' | 'update';
  sizeBytes: number;
}

export interface BackendWipePayload {
  schemaVersion?: number;
  clientFingerprint?: string;
  payload?: Record<string, string>;
}

export interface BackendWipeResult {
  userId: string;
  platform: string;
  wiped: boolean;
  wipeEpoch: number;
  updatedAt: number;
  wipedAt?: number;
  deletedCount?: number;
  rankDeleted?: number;
}

export type RankBoard = 'bowl_progress' | 'fruit_best';

export interface BackendRankRecord {
  rank: number | null;
  board: RankBoard;
  displayName: string;
  /** 玩家授权后的微信头像 URL；未授权时为空字符串 */
  avatarUrl: string;
  isMe: boolean;
  updatedAt: number;
  level?: number;
  badgeLevel?: number;
  score?: number;
}

export interface BackendRankSubmitPayload {
  board: RankBoard;
  level?: number;
  badgeLevel?: number;
  score?: number;
  displayName?: string;
  /** 玩家授权后的微信头像 URL；后端会做长度 / 协议校验 */
  avatarUrl?: string;
}

export interface BackendRankSubmitResult {
  board: RankBoard;
  updated: boolean;
  mode?: 'insert' | 'update' | 'profile_update';
  reason?: string;
  record: BackendRankRecord | null;
}

export interface BackendRankListPayload {
  board: RankBoard;
  limit?: number;
  offset?: number;
}

export interface BackendRankListResult {
  board: RankBoard;
  limit: number;
  offset: number;
  list: BackendRankRecord[];
  mine: BackendRankRecord | null;
}

export interface BackendRankMineResult {
  board: RankBoard;
  mine: BackendRankRecord | null;
}

export interface LevelPassRateItem {
  level_id: number;
  pass_rate: number;
  start_users: number;
  clear_users: number;
  started_and_cleared_users: number;
  is_sample_low: boolean;
}

export interface GameClubDataItem {
  dataType: number | { type?: number };
  value: number;
}

export interface GameClubDecryptedData {
  dataList: GameClubDataItem[];
}

export interface BackendLevelPassRatesResult {
  game_key: string;
  mode_key: 'bowl';
  window_days: number;
  window_start_date: string;
  window_end_date: string;
  computed_at: number;
  levels: LevelPassRateItem[];
}

interface StoredToken {
  token: string;
  userId: string;
  openId: string;
  unionId: string;
  platform: string;
  expiresAt: number;
}

export class BackendError extends Error {
  readonly status: number;
  readonly code: string;
  readonly data?: any;

  constructor(status: number, code: string, message: string, data?: any) {
    super(message);
    this.name = 'BackendError';
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

function extractOpenId(userId: string, explicitOpenId?: string): string {
  if (explicitOpenId && explicitOpenId.trim()) {
    return explicitOpenId.trim();
  }
  const idx = userId.indexOf(':');
  return idx >= 0 ? userId.slice(idx + 1) : userId;
}

function mapToPublishPlatform(raw: string): PublishPlatform {
  const low = (raw || '').toLowerCase();
  if (low === 'wx' || low === 'wechat') return 'wechat';
  if (low === 'dy' || low === 'douyin' || low === 'tt') return 'douyin';
  if (low === 'ks' || low === 'kuaishou') return 'kuaishou';
  return 'anon';
}

class BackendServiceClass {
  private stored: StoredToken | null = null;
  private loginInflight: Promise<StoredToken> | null = null;
  private publishAuthInited = false;
  private cacheIdentitySynced = false;
  private readonly http = new CloudBaseHttpClient(
    {
      request: (opts) =>
        Platform.request({
          url: opts.url,
          method: (opts.method || 'POST') as 'GET' | 'POST' | 'PUT' | 'DELETE',
          data: opts.data,
          headers: opts.headers,
          timeoutMs: opts.timeoutMs,
        }),
    },
    BACKEND_BASE_URL,
    BACKEND_FALLBACK_URL,
  );

  get available(): boolean {
    return Platform.canUseBackend;
  }

  get userId(): string {
    return this.stored?.userId || PublishAuth.getUserId() || '';
  }

  get openId(): string {
    return this.stored?.openId || PublishAuth.getOpenId() || extractOpenId(this.userId);
  }

  get unionId(): string {
    return this.stored?.unionId || PublishAuth.getUnionId() || '';
  }

  get platform(): PublishPlatform {
    return mapToPublishPlatform(this.stored?.platform || Platform.name);
  }

  private ensurePublishAuthInit(): void {
    if (this.publishAuthInited) return;
    this.publishAuthInited = true;
    const adapters = createAutoMiniGameAdapters();
    PublishAuth.init({
      gameKey: GAME_KEY,
      authBaseUrl: DEFAULT_PUBLISH_AUTH_BASE_URL,
      host: adapters.host,
      storage: adapters.storage,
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

  private syncPublishSession(tok: StoredToken, source: 'login' | 'cache' | 'union_refresh'): void {
    this.ensurePublishAuthInit();
    const session: PublishSession = {
      gameKey: GAME_KEY,
      platform: mapToPublishPlatform(tok.platform),
      userId: tok.userId,
      openId: tok.openId,
      unionId: tok.unionId || '',
      anonymousOpenId: '',
      unionReady: Boolean(tok.unionId),
      token: tok.token,
      expiresAt: tok.expiresAt,
      ttlSec: Math.max(60, Math.floor((tok.expiresAt - Date.now()) / 1000)),
      serverTime: Date.now(),
    };
    PublishAuth.syncSession(session, { persist: true, source, silent: true });
    PublishAuth.logIdentity(source, session);
  }

  async ensureToken(): Promise<StoredToken> {
    this.ensurePublishAuthInit();
    if (this.stored && this.stored.expiresAt - Date.now() > 60_000) {
      if (!this.cacheIdentitySynced) {
        this.cacheIdentitySynced = true;
        this.syncPublishSession(this.stored, 'cache');
      }
      return this.stored;
    }
    const cached = this.loadTokenFromStorage();
    if (cached && cached.expiresAt - Date.now() > 60_000) {
      this.stored = cached;
      this.cacheIdentitySynced = true;
      this.syncPublishSession(cached, 'cache');
      return cached;
    }
    if (this.loginInflight) {
      return this.loginInflight;
    }
    this.loginInflight = this.login('login')
      .finally(() => {
        this.loginInflight = null;
      });
    return this.loginInflight;
  }

  /**
   * 强制走一次 hotpot-api/login 刷新 token 与 unionId（例如 5 连点诊断时发现旧缓存缺 unionId）。
   * 始终由 hotpot-api 唯一调 jscode2session，绝不额外调 publish-auth 冲失效游戏圈 session_key。
   */
  async forceRefreshLogin(source: 'login' | 'union_refresh' = 'union_refresh'): Promise<StoredToken> {
    this.ensurePublishAuthInit();
    if (this.loginInflight) {
      return this.loginInflight;
    }
    this.loginInflight = this.login(source)
      .finally(() => {
        this.loginInflight = null;
      });
    return this.loginInflight;
  }

  pullSave(): Promise<BackendPullResult> {
    return this.callWithAuth<BackendPullResult>(BACKEND_PULL_PATH, {});
  }

  pushSave(snapshot: BackendPushPayload): Promise<BackendPushResult> {
    return this.callWithAuth<BackendPushResult>(BACKEND_PUSH_PATH, snapshot);
  }

  wipeSave(payload: BackendWipePayload = {}): Promise<BackendWipeResult> {
    return this.callWithAuth<BackendWipeResult>(BACKEND_WIPE_PATH, payload);
  }

  submitRank(payload: BackendRankSubmitPayload): Promise<BackendRankSubmitResult> {
    return this.callWithAuth<BackendRankSubmitResult>(BACKEND_RANK_SUBMIT_PATH, payload);
  }

  listRank(payload: BackendRankListPayload): Promise<BackendRankListResult> {
    return this.callWithAuth<BackendRankListResult>(BACKEND_RANK_LIST_PATH, payload);
  }

  mineRank(board: RankBoard): Promise<BackendRankMineResult> {
    return this.callWithAuth<BackendRankMineResult>(BACKEND_RANK_MINE_PATH, { board });
  }

  listLevelPassRates(): Promise<BackendLevelPassRatesResult> {
    return this.callWithAuth<BackendLevelPassRatesResult>(BACKEND_LEVEL_PASS_RATES_PATH, {
      mode_key: 'bowl',
      window_days: 30,
    });
  }

  decryptGameClubData(payload: { encryptedData: string; iv: string }): Promise<GameClubDecryptedData> {
    return this.callWithAuth<GameClubDecryptedData>(BACKEND_GAME_CLUB_DECRYPT_PATH, payload);
  }

  clearToken(): void {
    this.stored = null;
    this.cacheIdentitySynced = false;
    Platform.removeStorageSync(BACKEND_TOKEN_KEY);
    PublishAuth.clearSession();
  }

  private async login(source: 'login' | 'union_refresh'): Promise<StoredToken> {
    const body = await this.buildLoginBody();
    const { status, data } = await this.request(BACKEND_LOGIN_PATH, body, undefined);
    if (status !== 200 || !data || data.ok !== true || !data.data?.token) {
      const code = data?.code || 'LOGIN_FAIL';
      const msg = data?.error || `login failed (status=${status})`;
      throw new BackendError(status, code, msg, data?.data);
    }
    const userId = String(data.data.userId || '');
    const stored: StoredToken = {
      token: String(data.data.token),
      userId,
      openId: extractOpenId(userId, typeof data.data.openId === 'string' ? data.data.openId : ''),
      unionId: typeof data.data.unionId === 'string' ? data.data.unionId.trim() : '',
      platform: String(data.data.platform || body.platform),
      expiresAt: Number(data.data.expiresAt || 0),
    };
    this.stored = stored;
    this.cacheIdentitySynced = true;
    Platform.setStorageSync(BACKEND_TOKEN_KEY, JSON.stringify(stored));
    this.syncPublishSession(stored, source);
    return stored;
  }

  private async buildLoginBody(): Promise<{ platform: string; code?: string; anonId?: string }> {
    if (Platform.isDouyin) {
      const code = await Platform.loginCode();
      if (!code) {
        throw new BackendError(0, 'NO_TT_CODE', 'tt.login did not return code');
      }
      return { platform: 'dy', code };
    }
    if (Platform.isWechat) {
      const code = await Platform.loginCode();
      if (!code) {
        throw new BackendError(0, 'NO_WX_CODE', 'wx.login did not return code');
      }
      return { platform: 'wx', code };
    }
    return { platform: 'anon', anonId: this.getOrCreateAnonId() };
  }

  private getOrCreateAnonId(): string {
    const existing = Platform.getStorageSync(BACKEND_ANON_ID_KEY);
    if (existing) {
      return existing;
    }
    const id = `anon_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    Platform.setStorageSync(BACKEND_ANON_ID_KEY, id);
    return id;
  }

  private async callWithAuth<T>(path: string, body: any): Promise<T> {
    const token = await this.ensureToken();
    const { status, data } = await this.request(path, body, token.token);
    if (status === 401) {
      this.clearToken();
      const retryToken = await this.ensureToken();
      const retry = await this.request(path, body, retryToken.token);
      return this.unwrap<T>(retry.status, retry.data);
    }
    return this.unwrap<T>(status, data);
  }

  private unwrap<T>(status: number, data: any): T {
    if (status === 200 && data?.ok === true) {
      return data.data as T;
    }
    const code = data?.code || `HTTP_${status}`;
    const msg = data?.error || `request failed status=${status}`;
    throw new BackendError(status, code, msg, data?.data);
  }

  private async request(
    path: string,
    body: any,
    token: string | undefined,
  ): Promise<{ status: number; data: any }> {
    const headers: Record<string, string> = {};
    if (token) {
      headers.authorization = `Bearer ${token}`;
    }
    const res = await this.http.postPath(path, body || {}, {
      headers,
      timeoutMs: BACKEND_REQUEST_TIMEOUT_MS,
    });
    return { status: res.statusCode, data: res.data };
  }

  private loadTokenFromStorage(): StoredToken | null {
    const raw = Platform.getStorageSync(BACKEND_TOKEN_KEY);
    if (!raw) {
      return null;
    }
    try {
      const parsed = JSON.parse(raw) as Partial<StoredToken>;
      if (!parsed.token || !parsed.userId) {
        return null;
      }
      return {
        token: parsed.token,
        userId: parsed.userId,
        openId: extractOpenId(parsed.userId, parsed.openId),
        unionId: typeof parsed.unionId === 'string' ? parsed.unionId.trim() : '',
        platform: parsed.platform || '',
        expiresAt: Number(parsed.expiresAt || 0),
      };
    } catch {
      return null;
    }
  }
}

export const BackendService = new BackendServiceClass();
