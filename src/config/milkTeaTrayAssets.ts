/** 果茶店托盘分包贴图根路径（与 game.json 中 milk_tea_demo 一致） */
export const MILK_TEA_DEMO_IMAGES_ROOT = 'subpackages/milk_tea_tray_demo/assets/images';

export type MilkTeaDrinkValueTier = 'light' | 'mid' | 'dark';

export interface MilkTeaShopDrinkDef {
  readonly id: string;
  readonly name: string;
  /** 首次解锁该招牌饮品的店铺等级（Lv.1 起步 4 款，Lv.2~9 每升 1 级解锁 1 款，共 12 款零撞脸） */
  readonly unlockLevel: number;
  /** 主视觉色相角（0–360°），用于同局最大视觉区分度挑选 */
  readonly hueDeg: number;
  /** 明度分层（高明度纯白/浅粉 vs 中明度鲜果色 vs 深明度可可/抹茶/深紫） */
  readonly valueTier: MilkTeaDrinkValueTier;
  /** 色系家族标签（同局优先分散不同色系，杜绝红粉/绿绿扎堆） */
  readonly hueFamily: string;
  readonly liquidColor: number;
  readonly toppingColor: number;
  readonly accentColor: number;
  /** 杯底实体水平中心锚点（0–1），用于抵消单侧杯柄/柠檬片造成的不对称偏移，让杯底严丝合缝落进托盘圆孔中心 */
  readonly baseAnchorX: number;
  readonly imagePath: string;
}

/**
 * 果茶店 12 款独立招牌饮品库（「主色相 × 器皿轮廓 × 标志顶饰」三重编码，100% 图文一致）：
 * 摒弃旧版 31 款雷同细长透明塑料杯与图文错位覆写，彻底解决同屏撞脸与纵向穿帮。
 */
export const MILK_TEA_SHOP_DRINKS_V2: readonly MilkTeaShopDrinkDef[] = [
  {
    id: 'strawberry_cream_cup',
    name: '草莓雪顶杯',
    unlockLevel: 1,
    hueDeg: 356,
    valueTier: 'mid',
    hueFamily: 'red',
    liquidColor: 0xe83b45,
    toppingColor: 0xfff8f0,
    accentColor: 0xc92434,
    baseAnchorX: 0.496,
    imagePath: `${MILK_TEA_DEMO_IMAGES_ROOT}/drinks_v2/strawberry_cream_cup.png`,
  },
  {
    id: 'lemon_iced_tea',
    name: '鲜柠冰茶',
    unlockLevel: 1,
    hueDeg: 47,
    valueTier: 'light',
    hueFamily: 'yellow',
    liquidColor: 0xfcd32a,
    toppingColor: 0xfff4a3,
    accentColor: 0xe59417,
    baseAnchorX: 0.595,
    imagePath: `${MILK_TEA_DEMO_IMAGES_ROOT}/drinks_v2/lemon_iced_tea.png`,
  },
  {
    id: 'blueberry_sea_salt_soda',
    name: '海盐蓝莓汽水',
    unlockLevel: 1,
    hueDeg: 208,
    valueTier: 'mid',
    hueFamily: 'blue',
    liquidColor: 0x2b95f0,
    toppingColor: 0xeaf6ff,
    accentColor: 0x1b64b8,
    baseAnchorX: 0.495,
    imagePath: `${MILK_TEA_DEMO_IMAGES_ROOT}/drinks_v2/blueberry_sea_salt_soda.png`,
  },
  {
    id: 'green_grape_mint_bottle',
    name: '青提薄荷饮',
    unlockLevel: 1,
    hueDeg: 98,
    valueTier: 'light',
    hueFamily: 'lime',
    liquidColor: 0x68c738,
    toppingColor: 0xd9f7b8,
    accentColor: 0x3f8f22,
    baseAnchorX: 0.496,
    imagePath: `${MILK_TEA_DEMO_IMAGES_ROOT}/drinks_v2/green_grape_mint_bottle.png`,
  },
  {
    id: 'purple_grape_dome',
    name: '多肉紫葡萄',
    unlockLevel: 2,
    hueDeg: 274,
    valueTier: 'dark',
    hueFamily: 'purple',
    liquidColor: 0x8b3fd1,
    toppingColor: 0xdcc0ff,
    accentColor: 0x5c2094,
    baseAnchorX: 0.496,
    imagePath: `${MILK_TEA_DEMO_IMAGES_ROOT}/drinks_v2/purple_grape_dome.png`,
  },
  {
    id: 'brown_sugar_boba',
    name: '黑糖波霸奶茶',
    unlockLevel: 3,
    hueDeg: 24,
    valueTier: 'dark',
    hueFamily: 'brown',
    liquidColor: 0x6f3d1e,
    toppingColor: 0xf4dec0,
    accentColor: 0x3b1f0e,
    baseAnchorX: 0.492,
    imagePath: `${MILK_TEA_DEMO_IMAGES_ROOT}/drinks_v2/brown_sugar_boba.png`,
  },
  {
    id: 'orange_mason_jar',
    name: '鲜榨甜橙梅森',
    unlockLevel: 4,
    hueDeg: 27,
    valueTier: 'mid',
    hueFamily: 'orange',
    liquidColor: 0xff7b14,
    toppingColor: 0xffd59e,
    accentColor: 0xd45208,
    baseAnchorX: 0.482,
    imagePath: `${MILK_TEA_DEMO_IMAGES_ROOT}/drinks_v2/orange_mason_jar.png`,
  },
  {
    id: 'iced_coconut_milk',
    name: '冰爽生椰乳',
    unlockLevel: 5,
    hueDeg: 40,
    valueTier: 'light',
    hueFamily: 'coconut',
    liquidColor: 0xfaf6ec,
    toppingColor: 0xffffff,
    accentColor: 0x7b4e2b,
    baseAnchorX: 0.479,
    imagePath: `${MILK_TEA_DEMO_IMAGES_ROOT}/drinks_v2/iced_coconut_milk.png`,
  },
  {
    id: 'sakura_peach_jelly',
    name: '蜜桃粉奶冻',
    unlockLevel: 6,
    hueDeg: 336,
    valueTier: 'light',
    hueFamily: 'pink',
    liquidColor: 0xff8ab8,
    toppingColor: 0xffe4ef,
    accentColor: 0xd94c86,
    baseAnchorX: 0.484,
    imagePath: `${MILK_TEA_DEMO_IMAGES_ROOT}/drinks_v2/sakura_peach_jelly.png`,
  },
  {
    id: 'watermelon_bucket',
    name: '冰镇西瓜桶',
    unlockLevel: 7,
    hueDeg: 148,
    valueTier: 'mid',
    hueFamily: 'watermelon',
    liquidColor: 0xe63f46,
    toppingColor: 0x3a9d48,
    accentColor: 0x1d682a,
    baseAnchorX: 0.497,
    imagePath: `${MILK_TEA_DEMO_IMAGES_ROOT}/drinks_v2/watermelon_bucket.png`,
  },
  {
    id: 'dragonfruit_parfait',
    name: '火龙果玫红冰',
    unlockLevel: 8,
    hueDeg: 326,
    valueTier: 'dark',
    hueFamily: 'magenta',
    liquidColor: 0xd91b7e,
    toppingColor: 0xffb3da,
    accentColor: 0x8f0d52,
    baseAnchorX: 0.496,
    imagePath: `${MILK_TEA_DEMO_IMAGES_ROOT}/drinks_v2/dragonfruit_parfait.png`,
  },
  {
    id: 'matcha_cheese_mug',
    name: '抹茶芝士拿铁',
    unlockLevel: 9,
    hueDeg: 132,
    valueTier: 'dark',
    hueFamily: 'matcha',
    liquidColor: 0x2a7b34,
    toppingColor: 0xf7f8ee,
    accentColor: 0x194d20,
    baseAnchorX: 0.381,
    imagePath: `${MILK_TEA_DEMO_IMAGES_ROOT}/drinks_v2/matcha_cheese_mug.png`,
  },
] as const;

export const MILK_TEA_DEMO_TEXTURE_KEYS = {
  pageBg: 'milk_tea_v2_page_bg',
  emptyTray: 'milk_tea_v2_empty_tray',
  orderPanel: 'milk_tea_v2_order_panel',
  lockCoin: 'milk_tea_v2_lock_coin',
  lockAd: 'milk_tea_v2_lock_ad',
  lockShare: 'milk_tea_v2_lock_share',
  toolRemove: 'milk_tea_v2_tool_remove',
  toolReshuffle: 'milk_tea_v2_tool_reshuffle',
  toolClearRow: 'milk_tea_v2_tool_clear_col',
  orderCheck: 'milk_tea_demo_order_check',
  orderBag: 'milk_tea_demo_order_bag',
  boardCrateStates: 'milk_tea_demo_board_crate_states',
  clearShareCard: 'milk_tea_demo_clear_share_card',
  jianghuRescueShareCard: 'milk_tea_demo_jianghu_rescue_share_card',
} as const;

export const MILK_TEA_SHOP_CLEAR_SHARE_CARD_PATH = `${MILK_TEA_DEMO_IMAGES_ROOT}/milk_tea_shop_clear_share_card.jpg`;
export const MILK_TEA_SHOP_JIANGHU_RESCUE_SHARE_CARD_PATH = `${MILK_TEA_DEMO_IMAGES_ROOT}/milk_tea_shop_jianghu_rescue_share_card.jpg`;

export function milkTeaShopDrinkTextureKey(drinkId: string): string {
  return `milk_tea_v2_drink_${drinkId}`;
}

export const MILK_TEA_DEMO_PRELOAD_PATHS: ReadonlyArray<{ key: string; path: string }> = [
  { key: MILK_TEA_DEMO_TEXTURE_KEYS.pageBg, path: `${MILK_TEA_DEMO_IMAGES_ROOT}/ui_v2/page_bg_v2.jpg` },
  { key: MILK_TEA_DEMO_TEXTURE_KEYS.emptyTray, path: `${MILK_TEA_DEMO_IMAGES_ROOT}/ui_v2/empty_tray_v2.png` },
  { key: MILK_TEA_DEMO_TEXTURE_KEYS.orderPanel, path: `${MILK_TEA_DEMO_IMAGES_ROOT}/ui_v2/order_panel_v2.png` },
  { key: MILK_TEA_DEMO_TEXTURE_KEYS.lockCoin, path: `${MILK_TEA_DEMO_IMAGES_ROOT}/ui_v2/lock_coin_v2.png` },
  { key: MILK_TEA_DEMO_TEXTURE_KEYS.lockAd, path: `${MILK_TEA_DEMO_IMAGES_ROOT}/ui_v2/lock_ad_v2.png` },
  { key: MILK_TEA_DEMO_TEXTURE_KEYS.lockShare, path: `${MILK_TEA_DEMO_IMAGES_ROOT}/ui_v2/lock_share_v2.png` },
  { key: MILK_TEA_DEMO_TEXTURE_KEYS.toolRemove, path: `${MILK_TEA_DEMO_IMAGES_ROOT}/ui_v2/tool_remove_v2.png` },
  { key: MILK_TEA_DEMO_TEXTURE_KEYS.toolReshuffle, path: `${MILK_TEA_DEMO_IMAGES_ROOT}/ui_v2/tool_reshuffle_v2.png` },
  { key: MILK_TEA_DEMO_TEXTURE_KEYS.toolClearRow, path: `${MILK_TEA_DEMO_IMAGES_ROOT}/ui_v2/tool_clear_col_v2.png` },
  { key: MILK_TEA_DEMO_TEXTURE_KEYS.orderCheck, path: `${MILK_TEA_DEMO_IMAGES_ROOT}/ui/order_check.png` },
  { key: MILK_TEA_DEMO_TEXTURE_KEYS.orderBag, path: `${MILK_TEA_DEMO_IMAGES_ROOT}/ui/order_bag.png` },
  { key: MILK_TEA_DEMO_TEXTURE_KEYS.boardCrateStates, path: `${MILK_TEA_DEMO_IMAGES_ROOT}/ui/board_crate_states.png` },
  { key: MILK_TEA_DEMO_TEXTURE_KEYS.clearShareCard, path: MILK_TEA_SHOP_CLEAR_SHARE_CARD_PATH },
  { key: MILK_TEA_DEMO_TEXTURE_KEYS.jianghuRescueShareCard, path: MILK_TEA_SHOP_JIANGHU_RESCUE_SHARE_CARD_PATH },
  ...MILK_TEA_SHOP_DRINKS_V2.map((drink) => ({
    key: milkTeaShopDrinkTextureKey(drink.id),
    path: drink.imagePath,
  })),
];
