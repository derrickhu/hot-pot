export type MilkTeaShopBlockerKind = 'crate' | 'coin' | 'ad' | 'share';
export type MilkTeaShopCrateSeal = 'full' | 'half';
export type MilkTeaShopLevelRole = 'ftue' | 'flow' | 'peak' | 'fiesta';

export interface MilkTeaShopCellBlockerDef {
  readonly row: number;
  readonly col: number;
  readonly kind: MilkTeaShopBlockerKind;
  readonly seal?: MilkTeaShopCrateSeal;
  readonly cost?: number;
}

export interface MilkTeaShopLevelDef {
  readonly level: number;
  /** 锯齿节拍角色：新手钩子 / 心流展开 / 高峰挑战 / 畅饮狂欢解压 */
  readonly role: MilkTeaShopLevelRole;
  /** 本级主题吧台名称（简洁 4~5 字，用于轻提示与店铺详情） */
  readonly themeTitle: string;
  /** 升至下一级需通关局数（Lv.1~11 合计 28 局，告别旧版 77 局刷子疲劳） */
  readonly clearsToNext: number;
  /** 当前店铺已解锁的招牌果茶数（共 12 款高辨识饮品） */
  readonly unlockedDrinkCount: number;
  /** 单局同时出现的果茶种数范围 */
  readonly roundDrinkTypeRange: readonly [number, number];
  /** 当前店铺等级下，每局需要完成的订单袋数量（控制单局 1.5~3 分钟） */
  readonly orderBagCount: number;
  /** 每个订单袋内需要的满盘数范围 */
  readonly ordersPerBagRange: readonly [number, number];
  /** 待放托盘混色权重：[纯1色, 2色混装, 3色混装]，按锯齿曲线动态调配 */
  readonly trayColorMixWeights: readonly [number, number, number];
  /** 待放托盘单盘初始杯数范围 */
  readonly trayFillRange: readonly [number, number];
  /** 占盘率达到该阈值时触发软保底（给 1 盘贴合场上高进度色的低混色救援盘） */
  readonly pityThreshold: number;
  /** 非当前袋的 6 杯满盘转为「招牌外带」奖励的金币数 */
  readonly overflowBonusCoins: number;
  /** 棋盘木箱阻挡（严格满足：零孤岛、全空格单连通、所有木箱可达） */
  readonly blockers: readonly MilkTeaShopCellBlockerDef[];
  /** 外缘待解锁格（收敛至 2~4 格，仅置底角/外缘，绝不切割主游玩区） */
  readonly unlockCells: readonly MilkTeaShopCellBlockerDef[];
  /** 每局过关奖励金币（狂欢局附带双倍小费福利） */
  readonly roundCoins: number;
}

/** 单局金币格解锁成本（提高至 40 币防廉价绕过广告；Lv.1 新手格单独给 20 币） */
const UNLOCK_COIN_COST = 40;

const crate = (row: number, col: number, seal: MilkTeaShopCrateSeal = 'full'): MilkTeaShopCellBlockerDef => ({
  row,
  col,
  kind: 'crate',
  seal,
});

const coinUnlock = (row: number, col: number, cost = UNLOCK_COIN_COST): MilkTeaShopCellBlockerDef => ({
  row,
  col,
  kind: 'coin',
  cost,
});

const adUnlock = (row: number, col: number): MilkTeaShopCellBlockerDef => ({
  row,
  col,
  kind: 'ad',
});

const shareUnlock = (row: number, col: number): MilkTeaShopCellBlockerDef => ({
  row,
  col,
  kind: 'share',
});

/**
 * 果茶店 1~12 级锯齿关卡表（100% 兼容老存档等级，遵循 0 孤岛单连通 + 锯齿心跳 + 4 档 Bot 门禁）：
 * - 锯齿三幕：
 *   第 1 幕：Lv.1(FTUE) → Lv.2(Flow) → Lv.3(Flow+) → Lv.4(Peak Ⅰ) → Lv.5(Fiesta Ⅰ 畅饮狂欢)
 *   第 2 幕：Lv.6(Flow) → Lv.7(Flow+) → Lv.8(Peak Ⅱ) → Lv.9(Fiesta Ⅱ 双倍小费)
 *   第 3 幕：Lv.10(Master Flow) → Lv.11(Hard) → Lv.12(Crown Finale)
 */
export const MILK_TEA_SHOP_LEVELS: readonly MilkTeaShopLevelDef[] = [
  {
    level: 1,
    role: 'ftue',
    themeTitle: '开张热身',
    clearsToNext: 1,
    unlockedDrinkCount: 4,
    roundDrinkTypeRange: [3, 3],
    orderBagCount: 2,
    ordersPerBagRange: [3, 3],
    trayColorMixWeights: [0.58, 0.42, 0.0],
    trayFillRange: [2, 4],
    pityThreshold: 0.65,
    overflowBonusCoins: 3,
    blockers: [crate(1, 1, 'half')],
    unlockCells: [coinUnlock(5, 0, 20), adUnlock(5, 3)],
    roundCoins: 14,
  },
  {
    level: 2,
    role: 'flow',
    themeTitle: '午后鲜果',
    clearsToNext: 2,
    unlockedDrinkCount: 5,
    roundDrinkTypeRange: [4, 4],
    orderBagCount: 2,
    ordersPerBagRange: [3, 4],
    trayColorMixWeights: [0.22, 0.72, 0.06],
    trayFillRange: [3, 4],
    pityThreshold: 0.74,
    overflowBonusCoins: 3,
    blockers: [crate(0, 0, 'half'), crate(0, 3, 'full'), crate(2, 1, 'half')],
    unlockCells: [adUnlock(5, 0), shareUnlock(5, 3), adUnlock(4, 3)],
    roundCoins: 16,
  },
  {
    level: 3,
    role: 'flow',
    themeTitle: '中岛吧台',
    clearsToNext: 2,
    unlockedDrinkCount: 6,
    roundDrinkTypeRange: [5, 5],
    orderBagCount: 2,
    ordersPerBagRange: [4, 4],
    trayColorMixWeights: [0.14, 0.7, 0.16],
    trayFillRange: [3, 4],
    pityThreshold: 0.76,
    overflowBonusCoins: 3,
    blockers: [crate(1, 1, 'half'), crate(1, 2, 'half'), crate(2, 1, 'full'), crate(3, 2, 'half')],
    unlockCells: [adUnlock(5, 0), shareUnlock(4, 3), adUnlock(5, 3)],
    roundCoins: 18,
  },
  {
    level: 4,
    role: 'peak',
    themeTitle: '午高峰挑战',
    clearsToNext: 3,
    unlockedDrinkCount: 7,
    roundDrinkTypeRange: [5, 6],
    orderBagCount: 3,
    ordersPerBagRange: [4, 4],
    trayColorMixWeights: [0.06, 0.56, 0.38],
    trayFillRange: [3, 5],
    pityThreshold: 0.82,
    overflowBonusCoins: 4,
    blockers: [
      crate(0, 1, 'full'),
      crate(0, 2, 'half'),
      crate(2, 0, 'half'),
      crate(2, 3, 'full'),
      crate(3, 1, 'full'),
    ],
    unlockCells: [coinUnlock(5, 0), shareUnlock(5, 1), adUnlock(5, 2), adUnlock(5, 3)],
    roundCoins: 24,
  },
  {
    level: 5,
    role: 'fiesta',
    themeTitle: '畅饮狂欢局',
    clearsToNext: 1,
    unlockedDrinkCount: 8,
    roundDrinkTypeRange: [4, 4],
    orderBagCount: 3,
    ordersPerBagRange: [3, 4],
    trayColorMixWeights: [0.56, 0.44, 0.0],
    trayFillRange: [3, 4],
    pityThreshold: 0.62,
    overflowBonusCoins: 5,
    blockers: [crate(2, 1, 'half'), crate(2, 2, 'half')],
    unlockCells: [adUnlock(5, 0), adUnlock(5, 3)],
    roundCoins: 28,
  },
  {
    level: 6,
    role: 'flow',
    themeTitle: '斜廊茶吧',
    clearsToNext: 3,
    unlockedDrinkCount: 9,
    roundDrinkTypeRange: [5, 5],
    orderBagCount: 3,
    ordersPerBagRange: [4, 4],
    trayColorMixWeights: [0.14, 0.68, 0.18],
    trayFillRange: [3, 4],
    pityThreshold: 0.76,
    overflowBonusCoins: 3,
    // 保留中部通道，斜廊造型且 100% 单连通零孤岛
    blockers: [crate(0, 3, 'half'), crate(1, 2, 'full'), crate(3, 1, 'half'), crate(3, 0, 'full')],
    unlockCells: [adUnlock(4, 0), shareUnlock(5, 0), adUnlock(5, 3)],
    roundCoins: 24,
  },
  {
    level: 7,
    role: 'flow',
    themeTitle: '围岛茶座',
    clearsToNext: 3,
    unlockedDrinkCount: 10,
    roundDrinkTypeRange: [5, 6],
    orderBagCount: 3,
    ordersPerBagRange: [4, 4],
    trayColorMixWeights: [0.12, 0.64, 0.24],
    trayFillRange: [3, 5],
    pityThreshold: 0.76,
    overflowBonusCoins: 3,
    blockers: [crate(1, 1, 'full'), crate(1, 2, 'half'), crate(2, 1, 'half'), crate(2, 2, 'full')],
    unlockCells: [adUnlock(5, 0), shareUnlock(4, 3), adUnlock(5, 3)],
    roundCoins: 26,
  },
  {
    level: 8,
    role: 'peak',
    themeTitle: '晚高峰爆单',
    clearsToNext: 3,
    unlockedDrinkCount: 11,
    roundDrinkTypeRange: [6, 6],
    orderBagCount: 3,
    ordersPerBagRange: [4, 5],
    trayColorMixWeights: [0.08, 0.6, 0.32],
    trayFillRange: [3, 5],
    pityThreshold: 0.78,
    overflowBonusCoins: 4,
    // 双翼吧台：左右内缩但四周贯通，100% 单连通零孤岛
    blockers: [
      crate(0, 1, 'full'),
      crate(0, 2, 'full'),
      crate(2, 1, 'half'),
      crate(2, 2, 'half'),
      crate(3, 1, 'full'),
    ],
    unlockCells: [coinUnlock(5, 0), shareUnlock(5, 1), adUnlock(5, 2), adUnlock(5, 3)],
    roundCoins: 30,
  },
  {
    level: 9,
    role: 'fiesta',
    themeTitle: '双倍小费夜',
    clearsToNext: 1,
    unlockedDrinkCount: 12,
    roundDrinkTypeRange: [5, 5],
    orderBagCount: 3,
    ordersPerBagRange: [4, 4],
    trayColorMixWeights: [0.5, 0.5, 0.0],
    trayFillRange: [3, 4],
    pityThreshold: 0.64,
    overflowBonusCoins: 6,
    blockers: [crate(1, 1, 'half'), crate(3, 2, 'half')],
    unlockCells: [adUnlock(5, 0), adUnlock(5, 3)],
    roundCoins: 36,
  },
  {
    level: 10,
    role: 'flow',
    themeTitle: '十字吧台',
    clearsToNext: 4,
    unlockedDrinkCount: 12,
    roundDrinkTypeRange: [6, 6],
    orderBagCount: 4,
    ordersPerBagRange: [4, 4],
    trayColorMixWeights: [0.18, 0.68, 0.14],
    trayFillRange: [3, 4],
    pityThreshold: 0.72,
    overflowBonusCoins: 4,
    // 十字中心柱：上下左右四侧环通，100% 单连通零孤岛
    blockers: [
      crate(1, 1, 'full'),
      crate(2, 1, 'half'),
      crate(2, 2, 'full'),
      crate(3, 2, 'half'),
    ],
    unlockCells: [coinUnlock(4, 0), adUnlock(5, 0), shareUnlock(5, 2), adUnlock(5, 3)],
    roundCoins: 32,
  },
  {
    level: 11,
    role: 'peak',
    themeTitle: '双廊大师局',
    clearsToNext: 5,
    unlockedDrinkCount: 12,
    roundDrinkTypeRange: [6, 6],
    orderBagCount: 4,
    ordersPerBagRange: [4, 4],
    trayColorMixWeights: [0.16, 0.66, 0.18],
    trayFillRange: [3, 4],
    pityThreshold: 0.72,
    overflowBonusCoins: 4,
    // 双廊内岛：左右中柱留通廊，100% 单连通零孤岛
    blockers: [
      crate(0, 0, 'full'),
      crate(0, 3, 'full'),
      crate(2, 1, 'half'),
      crate(2, 2, 'full'),
      crate(3, 1, 'half'),
    ],
    unlockCells: [adUnlock(5, 0), shareUnlock(5, 1), adUnlock(5, 3)],
    roundCoins: 35,
  },
  {
    level: 12,
    role: 'peak',
    themeTitle: '皇冠旗舰店',
    clearsToNext: 0,
    unlockedDrinkCount: 12,
    roundDrinkTypeRange: [6, 7],
    orderBagCount: 4,
    ordersPerBagRange: [4, 4],
    trayColorMixWeights: [0.16, 0.64, 0.2],
    trayFillRange: [3, 4],
    pityThreshold: 0.68,
    overflowBonusCoins: 5,
    // 皇冠中岛：6 箱聚中形成外环主干道，100% 单连通零孤岛
    blockers: [
      crate(0, 1, 'full'),
      crate(0, 2, 'full'),
      crate(1, 1, 'half'),
      crate(2, 2, 'full'),
      crate(3, 1, 'full'),
      crate(3, 2, 'half'),
    ],
    unlockCells: [adUnlock(5, 0), shareUnlock(5, 1), adUnlock(5, 3)],
    roundCoins: 40,
  },
];

export const MILK_TEA_SHOP_MAX_LEVEL = MILK_TEA_SHOP_LEVELS[MILK_TEA_SHOP_LEVELS.length - 1]!.level;

export function getMilkTeaShopLevelDef(level: number): MilkTeaShopLevelDef {
  const normalized = Math.max(1, Math.floor(Number(level) || 1));
  return MILK_TEA_SHOP_LEVELS.find((def) => def.level === normalized)
    ?? MILK_TEA_SHOP_LEVELS[MILK_TEA_SHOP_LEVELS.length - 1]!;
}
