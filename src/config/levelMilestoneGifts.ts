import type { LegacyOrUniversalToolRewardItem } from '@/config/economy';

/** 首页常驻大礼包：看满指定次数激励广告后可领取一次。 */
export interface LevelMilestoneGiftDef {
  readonly id: string;
  /** 需完整观看的激励广告次数。 */
  readonly requiredAdViews: number;
  readonly previewTitle: string;
  readonly overlayTitle: string;
  readonly overlayLabel: string;
  readonly coins: number;
  readonly starTokens?: number;
  readonly toolRewards: LegacyOrUniversalToolRewardItem[];
}

/** 首页超值礼包：看 3 次广告可领，200 金币 + 20 星光果徽 + 万能道具券 ×1（净增广告收益，且直助 2.5 次扭蛋收集）。 */
export const HOME_STARTER_GIFT_PACK: LevelMilestoneGiftDef = {
  id: 'home_starter_pack',
  requiredAdViews: 3,
  previewTitle: '超值礼包',
  overlayTitle: '恭喜获得！',
  overlayLabel: '全游超值礼包',
  coins: 200,
  starTokens: 20,
  toolRewards: [
    { kind: 'universalTicket', count: 1 },
  ],
};

export const LEVEL_MILESTONE_GIFTS: readonly LevelMilestoneGiftDef[] = [
  HOME_STARTER_GIFT_PACK,
];
