import { analytics, EVENT_NAMES } from '@/analytics';

const SHARE_QUERY = 'from=share';
const SHARE_REWARD_QUERY = 'from=share&entry=badge_reward';

export interface ShareCardBundle {
  readonly imageUrl: string;
  readonly titles: readonly string[];
}

/**
 * 微信转发「图文配对梗包」（5:4 随包手绘水彩丑萌动物图 + 专属玩梗高 CTR 文案）：
 * - 每次默认分享优先抽取整组（连续不重图），保证文案与画面里的丑萌店长动作强呼应；
 * - 若调用方只传自定义 title，仍会按轮换抽一张配图；只传 imageUrl 时则自动匹配对应梗包文案。
 */
export const SHARE_CARD_BUNDLES: readonly ShareCardBundle[] = [
  {
    // 禅定卡皮巴拉顶橘子捞果
    imageUrl: 'assets/images/share_card.jpg',
    titles: [
      '卡皮巴拉都破防了！这碗水果捞到底怎么停下来？',
      '情绪稳定？先陪卡皮巴拉带薪捞完这碗再说🍊',
      '表面风平浪静，背地里已经狂捞 10 碗上头了',
    ],
  },
  {
    // 班味方脸藏狐偷偷捞西瓜
    imageUrl: 'assets/images/share_rand_mint_frame.jpg',
    titles: [
      '老板以为我在做PPT，其实方脸藏狐在教我捞西瓜🍉',
      '带薪摸鱼 3 分钟，这碗冰镇水果捞专治班味重！',
      '藏狐店长斜眼警告：不许卷了，进来捞两勺再走',
    ],
  },
  {
    // 缩脖夜师傅死盯冰冻草莓
    imageUrl: 'assets/images/share_rand_yellow_frame.jpg',
    titles: [
      '夜师傅死盯 5 分钟：这颗冻住的草莓到底怎么捞？！',
      '缩起脖子就能躲过卡关？夜师傅：我不信，你来试',
      '99% 的人第 2 步就手忙脚乱，夜师傅在线蹲大佬',
    ],
  },
  {
    // 大嘴鹈鹕张嘴接彩虹果雨
    imageUrl: 'assets/images/share_rand_combo.jpg',
    titles: [
      '大嘴鹈鹕张嘴等炫！三果连消爆爽一碗根本不够',
      '这手速连鹈鹕都接不住！一口闷一碗太解压了吧',
      '解压天花板！看谁能喂饱我家这只干饭大嘴鹈鹕',
    ],
  },
  {
    // 大眼呆蛙 4/5 满盘呐喊宕机
    imageUrl: 'assets/images/share_rand_table_warm.jpg',
    titles: [
      '救命！盘子只剩最后一个空位，呆蛙大脑已宕机😭',
      '大眼呆蛙看傻了：这残局先捞哪个才不会满盘？',
      '卡在这步 5 分钟了！求聪明好友帮我瞅一眼破局',
    ],
  },
  {
    // 丑萌店长天团扭蛋开金蛋
    imageUrl: 'assets/images/share_rand_collection.jpg',
    titles: [
      '哈哈谁家果铺招的显眼包店长！刚扭出隐藏动物',
      '抽到只翻白眼的羊驼当老板，快来围观我的果铺！',
      '全网最抽象的丑萌动物果铺开张，点进来领店长',
    ],
  },
];

/** 分享抽取序号：避免仅依赖 Math.random() 时出现连续相同；与 Date 混合打散。 */
let sharePickSeq = 0;
/** 上一次分享梗包下标，连续两次不重复。 */
let lastShareBundleIndex = -1;

function pickIndexMixed(len: number): number {
  sharePickSeq = (sharePickSeq + 1) | 0;
  const t = typeof Date !== 'undefined' ? Date.now() : 0;
  // 与序号相乘再取模，连续调用也会有不同偏移
  return ((sharePickSeq * 1103515245 + t) >>> 0) % len;
}

function pickRandomShareBundle(): ShareCardBundle {
  const n = SHARE_CARD_BUNDLES.length;
  let idx = pickIndexMixed(n);
  if (n > 1) {
    let guard = 0;
    while (idx === lastShareBundleIndex && guard < n + 2) {
      idx = (idx + 1) % n;
      guard += 1;
    }
  }
  lastShareBundleIndex = idx;
  return SHARE_CARD_BUNDLES[idx]!;
}

function pickTitleForBundle(bundle: ShareCardBundle): string {
  const arr = bundle.titles;
  return arr[pickIndexMixed(arr.length)]!;
}

function findBundleByImageUrl(imageUrl?: string): ShareCardBundle | undefined {
  if (!imageUrl) {
    return undefined;
  }
  return SHARE_CARD_BUNDLES.find((b) => b.imageUrl === imageUrl);
}

interface WechatSharePayload {
  title: string;
  imageUrl: string;
  query: string;
}

interface SharePayloadOptions {
  title?: string;
  query?: string;
  imageUrl?: string;
}

export function buildSharePayload(options: SharePayloadOptions = {}): WechatSharePayload {
  const matchedBundle = findBundleByImageUrl(options.imageUrl);
  const bundle = matchedBundle ?? pickRandomShareBundle();
  return {
    title: options.title ?? pickTitleForBundle(bundle),
    imageUrl: options.imageUrl ?? bundle.imageUrl,
    query: options.query ?? SHARE_QUERY,
  };
}

function trackShareAppMessage(
  payload: WechatSharePayload,
  entryPoint: string,
  extra?: Record<string, string | number | boolean>,
): void {
  analytics.track(EVENT_NAMES.SHARE_APP_MESSAGE, {
    entry_point: entryPoint,
    title: payload.title,
    image_url: payload.imageUrl || '',
    query: payload.query || '',
    ...(extra ?? {}),
  });
}

export function setupWechatShare(): void {
  const api = typeof wx !== 'undefined' ? wx : null;
  if (!api) {
    return;
  }

  api.showShareMenu?.({
    withShareTicket: true,
    menus: ['shareAppMessage', 'shareTimeline'],
  });
  api.onShareAppMessage?.((res) => {
    const payload = buildSharePayload();
    const from = res?.from;
    const entryPoint =
      from === 'button' ? 'wx_button' : from === 'menu' ? 'wx_menu' : 'wx_other';
    trackShareAppMessage(payload, entryPoint);
    return payload;
  });
  api.onShareTimeline?.(() => {
    const payload = buildSharePayload();
    trackShareAppMessage(payload, 'wx_timeline');
    return payload;
  });
}

export function shareGame(options: SharePayloadOptions = {}): boolean {
  const api = typeof wx !== 'undefined' ? wx : null;
  if (!api?.shareAppMessage) {
    return false;
  }
  const payload = buildSharePayload(options);
  trackShareAppMessage(payload, 'api_share_game');
  api.shareAppMessage(payload);
  return true;
}

export type ShareGameResult = 'shared' | 'unavailable' | 'failed';

export function shareGameForReward(options: SharePayloadOptions = {}): Promise<ShareGameResult> {
  const api = typeof wx !== 'undefined' ? wx : null;
  if (!api?.shareAppMessage) {
    return Promise.resolve('unavailable');
  }

  const query = options.query ?? SHARE_REWARD_QUERY;
  const payload = buildSharePayload({
    title: options.title ?? '欧气拉满！刚解锁新勋章，卡皮巴拉请你吃水果捞🍊',
    imageUrl: options.imageUrl,
    query,
  });
  const entryPoint = query.includes('milk_tea_shop_cell_unlock')
    ? 'milk_tea_shop_cell_unlock_share'
    : query.includes('milk_tea_shop_clear')
      ? 'milk_tea_shop_clear_reward'
      : 'badge_unlock_reward';
  trackShareAppMessage(payload, entryPoint, {
    reward_type: query.includes('milk_tea_shop_clear') ? 'coins' : 'remove',
    daily_claimed: false,
  });

  return new Promise<ShareGameResult>((resolve) => {
    let settled = false;
    const finish = (result: ShareGameResult) => {
      if (settled) {
        return;
      }
      settled = true;
      resolve(result);
    };

    try {
      api.shareAppMessage!({
        ...payload,
        success: () => finish('shared'),
        fail: () => finish('failed'),
        // 部分小游戏运行时不会可靠回调 success；complete 后给一个短延迟兜底。
        complete: () => {
          setTimeout(() => finish('shared'), 1200);
        },
      });
      setTimeout(() => finish('shared'), 1800);
    } catch {
      finish('failed');
    }
  });
}
