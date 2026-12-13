import { BackendError, BackendService } from '@/core/BackendService';
import { PrivacyAuthService } from '@/services/PrivacyAuthService';

export interface GameClubMetricsStatus {
  joined: boolean;
  likeCount: number;
  commentCount: number;
  postCount: number;
  supported: boolean;
  error?: string;
}

export interface GameClubDailyPostStatus {
  postCount: number;
  supported: boolean;
  error?: string;
}

/** 微信官方 wx.getGameClubData 指标枚举 */
const DATA_TYPE_JOIN_TIME = 1;
const DATA_TYPE_DAILY_LIKE = 4;
const DATA_TYPE_DAILY_COMMENT = 5;
const DATA_TYPE_DAILY_POST = 6;

const GAME_CLUB_PRIVACY_ERROR = '需在微信后台隐私协议声明游戏社区数据';

export function isGameClubDataSupported(): boolean {
  return typeof wx !== 'undefined' && typeof wx.getGameClubData === 'function';
}

export function isGameClubButtonSupported(): boolean {
  return typeof wx !== 'undefined' && typeof wx.createGameClubButton === 'function';
}

/**
 * 一次性拉取微信游戏圈 4 项真实互动数据（仅在玩家打开游戏圈面板时按需触发隐私授权）：
 * - type 1: 加入游戏圈时间戳（>0 表示已加入）
 * - type 4: 今日点赞数
 * - type 5: 今日评论数
 * - type 6: 今日发帖数
 * 若老版本基础库不支持多类型数组，自动降级为仅查 type 6，确保零崩溃。
 */
export async function fetchGameClubMetrics(): Promise<GameClubMetricsStatus> {
  const api = typeof wx !== 'undefined' ? wx : null;
  if (!api?.getGameClubData) {
    return {
      joined: false,
      likeCount: 0,
      commentCount: 0,
      postCount: 0,
      supported: false,
      error: '当前环境不支持游戏圈数据',
    };
  }
  if (!BackendService.available) {
    return {
      joined: false,
      likeCount: 0,
      commentCount: 0,
      postCount: 0,
      supported: false,
      error: '需登录后才能同步互动任务',
    };
  }

  const privacy = await PrivacyAuthService.request(true);
  if (privacy.status === 'disagreed') {
    return {
      joined: false,
      likeCount: 0,
      commentCount: 0,
      postCount: 0,
      supported: false,
      error: getPrivacyErrorMessage(privacy.errMsg),
    };
  }

  try {
    await BackendService.ensureToken();
  } catch (error) {
    console.warn('[GameClubService] ensure backend token failed', error);
    return {
      joined: false,
      likeCount: 0,
      commentCount: 0,
      postCount: 0,
      supported: false,
      error: '登录失败，暂时无法同步任务进度',
    };
  }

  const allTypes = [
    { type: DATA_TYPE_JOIN_TIME },
    { type: DATA_TYPE_DAILY_LIKE },
    { type: DATA_TYPE_DAILY_COMMENT },
    { type: DATA_TYPE_DAILY_POST },
  ];
  const full = await requestAndDecryptTypes(api, allTypes);
  if (full.ok) {
    return full.status;
  }
  // 兼容极老基础库：若批量类型报错且非隐私拒绝，降级仅查每日发帖（type 6）
  if (!full.isPrivacyDenied) {
    const fallback = await requestAndDecryptTypes(api, [{ type: DATA_TYPE_DAILY_POST }]);
    if (fallback.ok) {
      return fallback.status;
    }
  }
  return full.status;
}

/** 兼容旧调用方的薄包装 */
export async function fetchDailyPostCount(): Promise<GameClubDailyPostStatus> {
  const res = await fetchGameClubMetrics();
  return {
    postCount: res.postCount,
    supported: res.supported,
    error: res.error,
  };
}

function requestAndDecryptTypes(
  api: NonNullable<typeof wx>,
  dataTypeList: Array<{ type: number }>,
): Promise<{ ok: boolean; isPrivacyDenied: boolean; status: GameClubMetricsStatus }> {
  return new Promise((resolve) => {
    api.getGameClubData!({
      dataTypeList,
      success: (res) => {
        void (async () => {
          try {
            const decrypted = await decryptGameClubDataWithSessionRetry({
              encryptedData: String(res.encryptedData || ''),
              iv: String(res.iv || ''),
            });
            const byType = new Map<number, number>();
            for (const entry of decrypted.dataList) {
              const t = getDataTypeValue(entry.dataType);
              byType.set(t, normalizeCount(entry.value));
            }
            const joinTime = byType.get(DATA_TYPE_JOIN_TIME) ?? 0;
            const likeCount = byType.get(DATA_TYPE_DAILY_LIKE) ?? 0;
            const commentCount = byType.get(DATA_TYPE_DAILY_COMMENT) ?? 0;
            const postCount = byType.get(DATA_TYPE_DAILY_POST) ?? 0;
            resolve({
              ok: true,
              isPrivacyDenied: false,
              status: {
                joined: joinTime > 0 || likeCount > 0 || commentCount > 0 || postCount > 0,
                likeCount,
                commentCount,
                postCount,
                supported: true,
              },
            });
          } catch (error) {
            console.warn('[GameClubService] decrypt game club metrics failed', error);
            resolve({
              ok: false,
              isPrivacyDenied: false,
              status: {
                joined: false,
                likeCount: 0,
                commentCount: 0,
                postCount: 0,
                supported: true,
                error: error instanceof Error ? error.message : '读取游戏圈数据失败',
              },
            });
          }
        })();
      },
      fail: (error) => {
        console.warn('[GameClubService] getGameClubData failed', error);
        const errCode = error?.errno ?? error?.errNo ?? error?.err_code;
        const errMsg = error?.errMsg;
        const isPrivacyDenied = errCode === 112
          || Boolean(errMsg?.includes('privacy'))
          || Boolean(errMsg?.includes('deny'))
          || Boolean(errMsg?.includes('disagree'));
        resolve({
          ok: false,
          isPrivacyDenied,
          status: {
            joined: false,
            likeCount: 0,
            commentCount: 0,
            postCount: 0,
            supported: true,
            error: getPrivacyErrorMessage(errMsg, errCode),
          },
        });
      },
    });
  });
}

function normalizeCount(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) {
    return 0;
  }
  return Math.floor(n);
}

function getDataTypeValue(dataType: number | { type?: number }): number {
  if (typeof dataType === 'number') {
    return dataType;
  }
  return Number(dataType?.type || 0);
}

async function decryptGameClubDataWithSessionRetry(payload: { encryptedData: string; iv: string }) {
  try {
    return await BackendService.decryptGameClubData(payload);
  } catch (error) {
    if (error instanceof BackendError && shouldRefreshWxSession(error.code)) {
      BackendService.clearToken();
      await BackendService.ensureToken();
      return BackendService.decryptGameClubData(payload);
    }
    throw error;
  }
}

function shouldRefreshWxSession(code: string): boolean {
  return code === 'DECRYPT_FAIL' || code === 'NO_WX_SESSION' || code === 'BAD_GAME_CLUB_PAYLOAD';
}

function getPrivacyErrorMessage(errMsg?: string, errCode?: number): string {
  if (errCode === 112 || errMsg?.includes('privacy agreement') || errMsg?.includes('privacy api permission')) {
    return GAME_CLUB_PRIVACY_ERROR;
  }
  if (errMsg?.includes('deny') || errMsg?.includes('disagree')) {
    return '需同意隐私协议后同步游戏圈进度';
  }
  return errMsg ? `游戏圈数据暂不可用：${errMsg}` : '游戏圈数据暂不可用';
}
