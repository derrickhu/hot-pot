import { BOWL_IMAGES_ROOT } from '@/config/bowlAssets';

export type CosmeticRarity = 'SR' | 'SSR';
export type CosmeticCategory = 'bowlSoup' | 'bowlRim' | 'fruitBlade' | 'bearHat' | 'shopkeeper';

export type ShopkeeperSkinId =
  | 'capybara'
  | 'shiba'
  | 'calico_cat'
  | 'red_panda'
  | 'giant_panda';

export interface ShopkeeperMascotDef {
  readonly id: ShopkeeperSkinId;
  /** 免费默认首发（佛系卡皮巴拉）无 cosmeticId；其余 4 只为扭蛋 SR/SSR 藏品店长 */
  readonly cosmeticId?: string;
  readonly name: string;
  readonly shortTitle: string;
  readonly imagePath: string;
  readonly textureKey: string;
  /** 按各动物头型与耳朵高度定制的头饰锚点比例（相对小动物总显示高度） */
  readonly hatYRatioByHat: Record<BearHatSkinId, number>;
  readonly hatWidthMul: number;
  readonly greetingsWithHat: readonly string[];
  readonly greetingsDefault: readonly string[];
}

export type FruitBladeSkinId =
  | 'blade_sakura'
  | 'blade_mint_frost'
  | 'blade_solar_gold'
  | 'blade_starlight';

export type BearHatSkinId =
  | 'bear_straw_hat'
  | 'bear_chef_hat'
  | 'bear_fruit_crown'
  | 'bear_beret';

export type GachaBowlSoupSkinId = 'starry_berry' | 'peach_sparkle';
export type GachaBowlRimSkinId = 'sakura_crystal' | 'royal_honey';

export interface FruitBladeStylePalette {
  readonly primaryColor: number;
  readonly secondaryColor: number;
  readonly sparkColor: number;
  readonly badgeLabel: string;
}

export interface CosmeticDef {
  readonly id: string;
  readonly name: string;
  readonly rarity: CosmeticRarity;
  readonly category: CosmeticCategory;
  readonly modeLabel: string;
  readonly desc: string;
  readonly exchangeCost: number;
  /** 对应细分资产键（碗/汤底键、刀光键或小熊帽键） */
  readonly targetKey: string;
  /** 贴图路径（刀光为程序多色流光，展示徽章由色盘绘制） */
  readonly imagePath?: string;
  readonly textureKey?: string;
  readonly bladePalette?: FruitBladeStylePalette;
  /** 卡片展示主题色 */
  readonly accentColor: number;
}

export const GACHA_V2_IMAGES_ROOT = 'subpackages/gacha_assets/assets/images/gacha_v2';
export const HOME_V2_IMAGES_ROOT = 'subpackages/gacha_assets/assets/images/home_v2';

export const DEFAULT_SHOPKEEPER_ID: ShopkeeperSkinId = 'capybara';

/**
 * 5 位手绘夏日果坊前台营业动物店长天团：
 * - 首发默认免费：佛系卡皮巴拉（情绪最稳水豚主理人）
 * - 扭蛋 SR 紫蛋：元气柴犬、招财三花猫
 * - 扭蛋 SSR 金蛋：甜酷小熊猫、团子大熊猫
 * 全部动物均兼容 4 款扭蛋头饰实时混搭佩戴，点击前台店长触发专属个性台词！
 */
export const SHOPKEEPER_MASCOT_CATALOG: readonly ShopkeeperMascotDef[] = [
  {
    id: 'capybara',
    name: '佛系卡皮巴拉',
    shortTitle: '水豚主理人',
    imagePath: `${HOME_V2_IMAGES_ROOT}/shopkeeper_capybara.png`,
    textureKey: 'shopkeeper_capybara',
    hatYRatioByHat: {
      bear_fruit_crown: -0.905,
      bear_straw_hat: -0.885,
      bear_chef_hat: -0.89,
      bear_beret: -0.895,
    },
    hatWidthMul: 0.90,
    greetingsWithHat: [
      '顶着新帽子，情绪依然很稳定~',
      '世界很吵，先慢慢捞碗冰果吧…',
      '今日佛系营业，祝你稳稳连胜~',
    ],
    greetingsDefault: [
      '情绪稳定，来碗冰镇鲜果吗？',
      '卡皮巴拉值班中，摸摸头有好运~',
      '去扭蛋工坊喊新伙伴来轮班吧！',
    ],
  },
  {
    id: 'shiba',
    cosmeticId: 'cos_shopkeeper_shiba',
    name: '元气柴犬',
    shortTitle: '柴宝店长',
    imagePath: `${HOME_V2_IMAGES_ROOT}/shopkeeper_shiba.png`,
    textureKey: 'shopkeeper_shiba',
    hatYRatioByHat: {
      bear_fruit_crown: -0.845,
      bear_straw_hat: -0.835,
      bear_chef_hat: -0.835,
      bear_beret: -0.845,
    },
    hatWidthMul: 0.94,
    greetingsWithHat: [
      '汪！戴上新帽干劲翻倍，开捞！',
      '柴宝全速营业，今天必破纪录汪~',
      '老板眼光太好了，这顶超显帅！',
    ],
    greetingsDefault: [
      '汪！欢迎光临，今天也要元气满满！',
      '老板，摸头算不算双倍加班费汪~',
      '柴宝值班中，鲜果冰碗火速上菜！',
    ],
  },
  {
    id: 'calico_cat',
    cosmeticId: 'cos_shopkeeper_calico_cat',
    name: '招财三花猫',
    shortTitle: '喵掌柜',
    imagePath: `${HOME_V2_IMAGES_ROOT}/shopkeeper_calico_cat.png`,
    textureKey: 'shopkeeper_calico_cat',
    hatYRatioByHat: {
      bear_fruit_crown: -0.825,
      bear_straw_hat: -0.815,
      bear_chef_hat: -0.815,
      bear_beret: -0.825,
    },
    hatWidthMul: 0.94,
    greetingsWithHat: [
      '本喵戴上这顶，整条街最靓~',
      '哼，看在你挺会打扮，赏你颗草莓！',
      '招财喵全副武装，金币滚滚来~',
    ],
    greetingsDefault: [
      '本喵亲自坐镇，今天财源广进~',
      '叮铃铃~摸一下招财猫手气加倍！',
      '别发呆啦，快去给本喵多赚金币！',
    ],
  },
  {
    id: 'red_panda',
    cosmeticId: 'cos_shopkeeper_red_panda',
    name: '甜酷小熊猫',
    shortTitle: '浣小果主厨',
    imagePath: `${HOME_V2_IMAGES_ROOT}/shopkeeper_red_panda.png`,
    textureKey: 'shopkeeper_red_panda',
    hatYRatioByHat: {
      bear_fruit_crown: -0.855,
      bear_straw_hat: -0.84,
      bear_chef_hat: -0.845,
      bear_beret: -0.85,
    },
    hatWidthMul: 0.92,
    greetingsWithHat: [
      '星星围裙配新帽，甜酷主厨上线！',
      '举起小爪子！不许抢我的鲜果碗！',
      '小熊猫限定特调，祝你连胜不停~',
    ],
    greetingsDefault: [
      '举起小爪子！快来尝尝今日特调~',
      '浣小果值班中，鲜果甜度拉满！',
      '给我挑顶帽子吧，本主厨超爱美~',
    ],
  },
  {
    id: 'giant_panda',
    cosmeticId: 'cos_shopkeeper_giant_panda',
    name: '团子大熊猫',
    shortTitle: '国宝大厨',
    imagePath: `${HOME_V2_IMAGES_ROOT}/shopkeeper_giant_panda.png`,
    textureKey: 'shopkeeper_giant_panda',
    hatYRatioByHat: {
      bear_fruit_crown: -0.895,
      bear_straw_hat: -0.875,
      bear_chef_hat: -0.88,
      bear_beret: -0.885,
    },
    hatWidthMul: 0.90,
    greetingsWithHat: [
      '国宝戴新帽亲自营业，手气爆棚！',
      '圆滚滚坐镇前台，烦恼全都消掉啦~',
      '啃完竹子就来帮你捞满一碗大果！',
    ],
    greetingsDefault: [
      '国宝团子值班中，快来摸摸大肚皮~',
      '今天的冰碗超甜，不信你捞一口！',
      '团子大厨坐镇，轻松通关没烦恼~',
    ],
  },
];

export function getShopkeeperMascotDef(id: ShopkeeperSkinId): ShopkeeperMascotDef {
  return SHOPKEEPER_MASCOT_CATALOG.find((m) => m.id === id) ?? SHOPKEEPER_MASCOT_CATALOG[0]!;
}

export const SR_EXCHANGE_STAR_TOKENS = 65;
export const SSR_EXCHANGE_STAR_TOKENS = 160;
export const TICKET_EXCHANGE_STAR_TOKENS = 25;
export const SR_DUPLICATE_STAR_TOKENS = 18;
export const SSR_DUPLICATE_STAR_TOKENS = 45;
export const MAX_COSMETIC_STAR = 3;

/**
 * 全游 16 款跨玩法真实穿戴/上岗藏品（8 SR 紫蛋 + 8 SSR 金蛋，4 大分类各 4 件）：
 * - 4 位「前台店长」萌宠营业员（抽中即可换到首页阳光水果店前台营业，与头饰自由混搭）
 * - 4 款「店长头饰」可爱帽饰（首页前台萌宠与果茶店实时佩戴）
 * - 4 款「捞水果」典藏碗与汤底（直接进 BowlScene / 首页大碗 / 图鉴换装生效）
 * - 4 款「果切无尽」炫彩刀光特效（直接改变切果刀痕与爆汁星芒）
 */
export const COSMETIC_CATALOG: readonly CosmeticDef[] = [
  // ---- SR 紫蛋藏品（8 款）----
  {
    id: 'cos_shopkeeper_shiba',
    name: '元气柴犬',
    rarity: 'SR',
    category: 'shopkeeper',
    modeLabel: '首页前台',
    desc: '笑眼豆豆眉赤柴店长，抽中可派往首页前台元气营业',
    exchangeCost: SR_EXCHANGE_STAR_TOKENS,
    targetKey: 'shiba',
    imagePath: `${HOME_V2_IMAGES_ROOT}/shopkeeper_shiba.png`,
    textureKey: 'shopkeeper_shiba',
    accentColor: 0xf09338,
  },
  {
    id: 'cos_shopkeeper_calico_cat',
    name: '招财三花猫',
    rarity: 'SR',
    category: 'shopkeeper',
    modeLabel: '首页前台',
    desc: '金铃红结招财三花喵掌柜，抽中可坐镇首页前台营业',
    exchangeCost: SR_EXCHANGE_STAR_TOKENS,
    targetKey: 'calico_cat',
    imagePath: `${HOME_V2_IMAGES_ROOT}/shopkeeper_calico_cat.png`,
    textureKey: 'shopkeeper_calico_cat',
    accentColor: 0xe66a4c,
  },
  {
    id: 'cos_soup_starry_berry',
    name: '星河蓝莓露',
    rarity: 'SR',
    category: 'bowlSoup',
    modeLabel: '捞水果',
    desc: '梦幻蓝莓星河冰乳汤底，捞水果全关卡可穿戴',
    exchangeCost: SR_EXCHANGE_STAR_TOKENS,
    targetKey: 'starry_berry',
    imagePath: `${BOWL_IMAGES_ROOT}/bowl_soup_starry_berry.png`,
    textureKey: 'bowl_soup_starry_berry',
    accentColor: 0x5c6be8,
  },
  {
    id: 'cos_rim_sakura_crystal',
    name: '樱花冰晶碗',
    rarity: 'SR',
    category: 'bowlRim',
    modeLabel: '捞水果',
    desc: '透亮樱粉冰晶描金果碗，捞水果全关卡可穿戴',
    exchangeCost: SR_EXCHANGE_STAR_TOKENS,
    targetKey: 'sakura_crystal',
    imagePath: `${BOWL_IMAGES_ROOT}/bowl_rim_sakura_crystal.png`,
    textureKey: 'bowl_rim_sakura_crystal',
    accentColor: 0xf48fb1,
  },
  {
    id: 'cos_blade_sakura',
    name: '樱花绯刃',
    rarity: 'SR',
    category: 'fruitBlade',
    modeLabel: '果切无尽',
    desc: '樱粉落瓣流光刀痕，切果爆发粉樱星雨',
    exchangeCost: SR_EXCHANGE_STAR_TOKENS,
    targetKey: 'blade_sakura',
    bladePalette: {
      primaryColor: 0xff6fa8,
      secondaryColor: 0xffd1e8,
      sparkColor: 0xfff0f6,
      badgeLabel: '樱刃',
    },
    accentColor: 0xff6fa8,
  },
  {
    id: 'cos_blade_mint_frost',
    name: '薄荷冰霜',
    rarity: 'SR',
    category: 'fruitBlade',
    modeLabel: '果切无尽',
    desc: '清凉薄荷冰蓝斩击，切果迸溅冰晶雪芒',
    exchangeCost: SR_EXCHANGE_STAR_TOKENS,
    targetKey: 'blade_mint_frost',
    bladePalette: {
      primaryColor: 0x35d6c6,
      secondaryColor: 0x9ef4ff,
      sparkColor: 0xe6ffff,
      badgeLabel: '冰刃',
    },
    accentColor: 0x2ec7b8,
  },
  {
    id: 'cos_bear_straw_hat',
    name: '夏日柠檬草帽',
    rarity: 'SR',
    category: 'bearHat',
    modeLabel: '店长头饰',
    desc: '薄荷丝带鲜柠草帽，首页前台萌宠与果茶店实时佩戴',
    exchangeCost: SR_EXCHANGE_STAR_TOKENS,
    targetKey: 'bear_straw_hat',
    imagePath: `${GACHA_V2_IMAGES_ROOT}/bear_straw_hat.png`,
    textureKey: 'cos_bear_straw_hat',
    accentColor: 0xf0b840,
  },
  {
    id: 'cos_bear_chef_hat',
    name: '草莓主厨高帽',
    rarity: 'SR',
    category: 'bearHat',
    modeLabel: '店长头饰',
    desc: '蓬松奶油主厨高帽配草莓徽章，首页前台萌宠实时佩戴',
    exchangeCost: SR_EXCHANGE_STAR_TOKENS,
    targetKey: 'bear_chef_hat',
    imagePath: `${GACHA_V2_IMAGES_ROOT}/bear_chef_hat.png`,
    textureKey: 'cos_bear_chef_hat',
    accentColor: 0xe85a62,
  },

  // ---- SSR 金蛋藏品（8 款）----
  {
    id: 'cos_shopkeeper_red_panda',
    name: '甜酷小熊猫',
    rarity: 'SSR',
    category: 'shopkeeper',
    modeLabel: '首页前台',
    desc: '星星围裙甜酷小熊猫主厨，典藏 SSR 前台萌宠营业员',
    exchangeCost: SSR_EXCHANGE_STAR_TOKENS,
    targetKey: 'red_panda',
    imagePath: `${HOME_V2_IMAGES_ROOT}/shopkeeper_red_panda.png`,
    textureKey: 'shopkeeper_red_panda',
    accentColor: 0xd96126,
  },
  {
    id: 'cos_shopkeeper_giant_panda',
    name: '团子大熊猫',
    rarity: 'SSR',
    category: 'shopkeeper',
    modeLabel: '首页前台',
    desc: '竹叶围裙国宝团子大厨，典藏 SSR 前台萌宠营业员',
    exchangeCost: SSR_EXCHANGE_STAR_TOKENS,
    targetKey: 'giant_panda',
    imagePath: `${HOME_V2_IMAGES_ROOT}/shopkeeper_giant_panda.png`,
    textureKey: 'shopkeeper_giant_panda',
    accentColor: 0x3b8f5e,
  },
  {
    id: 'cos_soup_peach_sparkle',
    name: '蜜桃气泡乳',
    rarity: 'SSR',
    category: 'bowlSoup',
    modeLabel: '捞水果',
    desc: '丝滑蜜桃气泡特调汤底，捞水果专属鎏金收藏',
    exchangeCost: SSR_EXCHANGE_STAR_TOKENS,
    targetKey: 'peach_sparkle',
    imagePath: `${BOWL_IMAGES_ROOT}/bowl_soup_peach_sparkle.png`,
    textureKey: 'bowl_soup_peach_sparkle',
    accentColor: 0xff8c72,
  },
  {
    id: 'cos_rim_royal_honey',
    name: '皇冠鎏金碗',
    rarity: 'SSR',
    category: 'bowlRim',
    modeLabel: '捞水果',
    desc: '象牙白瓷嵌鎏金珍珠边，捞水果典藏级果碗',
    exchangeCost: SSR_EXCHANGE_STAR_TOKENS,
    targetKey: 'royal_honey',
    imagePath: `${BOWL_IMAGES_ROOT}/bowl_rim_royal_honey.png`,
    textureKey: 'bowl_rim_royal_honey',
    accentColor: 0xf2ad2e,
  },
  {
    id: 'cos_blade_solar_gold',
    name: '鎏金烈阳',
    rarity: 'SSR',
    category: 'fruitBlade',
    modeLabel: '果切无尽',
    desc: '炽金烈阳虹光巨刃，切果触发金色星爆波纹',
    exchangeCost: SSR_EXCHANGE_STAR_TOKENS,
    targetKey: 'blade_solar_gold',
    bladePalette: {
      primaryColor: 0xffb81c,
      secondaryColor: 0xfff08a,
      sparkColor: 0xff6b2b,
      badgeLabel: '金阳',
    },
    accentColor: 0xffa818,
  },
  {
    id: 'cos_blade_starlight',
    name: '星河霓虹',
    rarity: 'SSR',
    category: 'fruitBlade',
    modeLabel: '果切无尽',
    desc: '紫蓝幻彩星河斩击，切果漫天星屑飞溅',
    exchangeCost: SSR_EXCHANGE_STAR_TOKENS,
    targetKey: 'blade_starlight',
    bladePalette: {
      primaryColor: 0x9c4dff,
      secondaryColor: 0x4de6ff,
      sparkColor: 0xff7be5,
      badgeLabel: '星河',
    },
    accentColor: 0x9c4dff,
  },
  {
    id: 'cos_bear_fruit_crown',
    name: '鎏金鲜果皇冠',
    rarity: 'SSR',
    category: 'bearHat',
    modeLabel: '店长头饰',
    desc: '宝石草莓鎏金皇冠，首页前台萌宠与果茶店尊享佩戴',
    exchangeCost: SSR_EXCHANGE_STAR_TOKENS,
    targetKey: 'bear_fruit_crown',
    imagePath: `${GACHA_V2_IMAGES_ROOT}/bear_fruit_crown.png`,
    textureKey: 'cos_bear_fruit_crown',
    accentColor: 0xf5b31a,
  },
  {
    id: 'cos_bear_beret',
    name: '甜莓金星贝雷帽',
    rarity: 'SSR',
    category: 'bearHat',
    modeLabel: '店长头饰',
    desc: '丝绒莓红画家贝雷帽配金星别针，首页前台萌宠佩戴',
    exchangeCost: SSR_EXCHANGE_STAR_TOKENS,
    targetKey: 'bear_beret',
    imagePath: `${GACHA_V2_IMAGES_ROOT}/bear_beret.png`,
    textureKey: 'cos_bear_beret',
    accentColor: 0xd93654,
  },
];

export const SR_COSMETICS: readonly CosmeticDef[] = COSMETIC_CATALOG.filter((c) => c.rarity === 'SR');
export const SSR_COSMETICS: readonly CosmeticDef[] = COSMETIC_CATALOG.filter((c) => c.rarity === 'SSR');

export function getCosmeticDef(id: string): CosmeticDef | undefined {
  return COSMETIC_CATALOG.find((c) => c.id === id);
}

export function getCosmeticDefByTarget(category: CosmeticCategory, targetKey: string): CosmeticDef | undefined {
  return COSMETIC_CATALOG.find((c) => c.category === category && c.targetKey === targetKey);
}

export function getFruitBladePalette(bladeId: FruitBladeSkinId | null): FruitBladeStylePalette | null {
  if (!bladeId) return null;
  const def = getCosmeticDefByTarget('fruitBlade', bladeId);
  return def?.bladePalette ?? null;
}

export function getBearHatCosmeticDef(hatId: BearHatSkinId | null): CosmeticDef | null {
  if (!hatId) return null;
  return getCosmeticDefByTarget('bearHat', hatId) ?? null;
}
