import { BOWL_IMAGES_ROOT } from '@/config/bowlAssets';

export type CosmeticRarity = 'SR' | 'SSR';
export type CosmeticCategory = 'bowlSoup' | 'bowlRim' | 'fruitBlade' | 'bearHat' | 'shopkeeper';

export type ShopkeeperSkinId =
  | 'capybara'
  | 'pelican'
  | 'derpy_frog'
  | 'giraffe'
  | 'tibetan_fox'
  | 'night_heron'
  | 'axolotl'
  | 'alpaca';

export interface ShopkeeperMascotDef {
  readonly id: ShopkeeperSkinId;
  /** 免费默认首发（呆呆卡皮巴拉）无 cosmeticId；其余 4 只为扭蛋 SR/SSR 丑萌搞笑藏品店长 */
  readonly cosmeticId?: string;
  readonly name: string;
  readonly shortTitle: string;
  readonly imagePath: string;
  readonly textureKey: string;
  /** 各动物视觉缩放微调（如长颈鹿伸长脖子略高） */
  readonly displayHeightMul: number;
  /** 按各动物头型位置与倾斜角度定制的头饰锚点比例 */
  readonly hatXRatio: number;
  readonly hatYRatioByHat: Record<BearHatSkinId, number>;
  readonly hatWidthMul: number;
  readonly hatRotOffset: number;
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
 * 5 位「丑萌搞笑神兽」夏日果坊前台营业动物天团：
 * - 首发默认免费：呆呆卡皮巴拉（3/4 呆萌侧脸水豚，松弛感天花板）
 * - 扭蛋 SR 紫蛋：大嘴鹈鹕（干饭王巨型黄大嘴）、大眼呆呆蛙（凸眼斗鸡显眼包）
 * - 扭蛋 SSR 金蛋：歪脖长颈鹿（长脖斜探吃瓜群众）、方脸藏狐（无语菩萨被迫营业）
 * 全部动物均兼容 4 款扭蛋头饰自由搞笑混搭佩戴，点击触发爆笑专属台词！
 */
export const SHOPKEEPER_MASCOT_CATALOG: readonly ShopkeeperMascotDef[] = [
  {
    id: 'capybara',
    name: '呆呆卡皮巴拉',
    shortTitle: '松弛水豚',
    imagePath: `${HOME_V2_IMAGES_ROOT}/shopkeeper_capybara.png`,
    textureKey: 'shopkeeper_capybara',
    displayHeightMul: 0.96,
    hatXRatio: -0.02,
    hatYRatioByHat: {
      bear_fruit_crown: -0.88,
      bear_straw_hat: -0.87,
      bear_chef_hat: -0.87,
      bear_beret: -0.88,
    },
    hatWidthMul: 0.72,
    hatRotOffset: 0.05,
    greetingsWithHat: [
      'Okiiii~ 戴着新帽，情绪依然很稳定…',
      '世界很吵，先慢慢捞碗冰果吧~',
      '头顶这么重也不耽误本豚发呆！',
    ],
    greetingsDefault: [
      'Okiiii~ 情绪稳定，来碗冰镇水果吗？',
      '天塌了？先跟本豚一起发呆三秒…',
      '去扭蛋机喊几个显眼包来轮班吧！',
    ],
  },
  {
    id: 'pelican',
    cosmeticId: 'cos_shopkeeper_pelican',
    name: '大嘴鹈鹕',
    shortTitle: '干饭王阿鹈',
    imagePath: `${HOME_V2_IMAGES_ROOT}/shopkeeper_pelican.png`,
    textureKey: 'shopkeeper_pelican',
    displayHeightMul: 1.0,
    hatXRatio: 0.22,
    hatYRatioByHat: {
      bear_fruit_crown: -0.89,
      bear_straw_hat: -0.88,
      bear_chef_hat: -0.88,
      bear_beret: -0.89,
    },
    hatWidthMul: 0.56,
    hatRotOffset: 0.10,
    greetingsWithHat: [
      '戴上帽子也是干饭王，啥都能炫嘴里！',
      '反手就是一个么么哒（其实是吞掉）',
      '这碗鲜果太大？我张嘴试试就知道了！',
    ],
    greetingsDefault: [
      '大嘴一张，整碗水果全是我的！',
      '啥？这也不能吞吗？让我量量尺寸！',
      '别捞水果了，直接全倒我嘴里吧！',
    ],
  },
  {
    id: 'derpy_frog',
    cosmeticId: 'cos_shopkeeper_derpy_frog',
    name: '大眼呆呆蛙',
    shortTitle: '显眼包呱总',
    imagePath: `${HOME_V2_IMAGES_ROOT}/shopkeeper_derpy_frog.png`,
    textureKey: 'shopkeeper_derpy_frog',
    displayHeightMul: 0.94,
    hatXRatio: 0,
    hatYRatioByHat: {
      bear_fruit_crown: -0.82,
      bear_straw_hat: -0.86,
      bear_chef_hat: -0.835,
      bear_beret: -0.845,
    },
    hatWidthMul: 0.60,
    hatRotOffset: 0,
    greetingsWithHat: [
      '啊对对对，戴上这顶我就是全场显眼包！',
      '精神状态非常美丽，呱呱冲鸭！',
      '眼睛这么大，帮你一眼盯住目标水果！',
    ],
    greetingsDefault: [
      '啊对对对，这关绝对一把过，呱！',
      '精神状态非常美丽，快来捞水果~',
      '再不开工我就要在吧台咸鱼躺啦！',
    ],
  },
  {
    id: 'giraffe',
    cosmeticId: 'cos_shopkeeper_giraffe',
    name: '歪脖长颈鹿',
    shortTitle: '吃瓜阿鹿',
    imagePath: `${HOME_V2_IMAGES_ROOT}/shopkeeper_giraffe.png`,
    textureKey: 'shopkeeper_giraffe',
    displayHeightMul: 1.07,
    hatXRatio: -0.155,
    hatYRatioByHat: {
      bear_fruit_crown: -0.86,
      bear_straw_hat: -0.855,
      bear_chef_hat: -0.855,
      bear_beret: -0.86,
    },
    hatWidthMul: 0.56,
    hatRotOffset: -0.20,
    greetingsWithHat: [
      '脖子太长戴帽显高，外面发生啥事了？',
      '我反射弧长…刚刚那局你是不是赢了？',
      '天塌下来有本高个子顶着，放心捞！',
    ],
    greetingsDefault: [
      '外面发生什么事了？让我伸头吃个瓜！',
      '嚼嚼嚼…你这碗鲜果闻着真香啊~',
      '高处视野好，我看你今天必连胜！',
    ],
  },
  {
    id: 'tibetan_fox',
    cosmeticId: 'cos_shopkeeper_tibetan_fox',
    name: '方脸藏狐',
    shortTitle: '无语菩萨',
    imagePath: `${HOME_V2_IMAGES_ROOT}/shopkeeper_tibetan_fox.png`,
    textureKey: 'shopkeeper_tibetan_fox',
    displayHeightMul: 0.96,
    hatXRatio: 0,
    hatYRatioByHat: {
      bear_fruit_crown: -0.87,
      bear_straw_hat: -0.86,
      bear_chef_hat: -0.86,
      bear_beret: -0.87,
    },
    hatWidthMul: 0.68,
    hatRotOffset: 0,
    greetingsWithHat: [
      '被迫营业还要戴帽子…你最好有事。',
      '脸这么方戴啥都稳，行吧继续捞。',
      '这手操作…充满了清澈的愚蠢。',
    ],
    greetingsDefault: [
      '你最好是真的来捞水果的。',
      '本狐被迫营业中，别逼我翻白眼。',
      '看透红尘了，就等你通关发工资。',
    ],
  },
  {
    id: 'night_heron',
    cosmeticId: 'cos_shopkeeper_night_heron',
    name: '缩脖夜师傅',
    shortTitle: '企鹅代餐夜鹭',
    imagePath: `${HOME_V2_IMAGES_ROOT}/shopkeeper_night_heron.png`,
    textureKey: 'shopkeeper_night_heron',
    displayHeightMul: 0.96,
    hatXRatio: 0.08,
    hatYRatioByHat: {
      bear_fruit_crown: -0.90,
      bear_straw_hat: -0.89,
      bear_chef_hat: -0.89,
      bear_beret: -0.90,
    },
    hatWidthMul: 0.62,
    hatRotOffset: 0.06,
    greetingsWithHat: [
      '戴帽也改变不了本师傅缩脖摸鱼的气质。',
      '盯——帽子挺暖和，继续捞你的鲜果吧。',
      '企鹅戴帽你见过没？今天算让你见着了。',
    ],
    greetingsDefault: [
      '别问，问就是企鹅代餐，站桩勿扰。',
      '脖子？上班不配长脖子，先捞水果吧。',
      '盯——我就站这看你连胜，一动不动。',
    ],
  },
  {
    id: 'axolotl',
    cosmeticId: 'cos_shopkeeper_axolotl',
    name: '呆呆六角恐龙',
    shortTitle: '傻乐美西螈',
    imagePath: `${HOME_V2_IMAGES_ROOT}/shopkeeper_axolotl.png`,
    textureKey: 'shopkeeper_axolotl',
    displayHeightMul: 0.92,
    hatXRatio: 0,
    hatYRatioByHat: {
      bear_fruit_crown: -0.84,
      bear_straw_hat: -0.835,
      bear_chef_hat: -0.835,
      bear_beret: -0.845,
    },
    hatWidthMul: 0.44,
    hatRotOffset: 0,
    greetingsWithHat: [
      '戴上帽子感觉智商涨了 0.5，嘿嘿！',
      '头顶暖呼呼的，鳃毛都跟着晃起来啦~',
      '虽然没想明白，但戴新帽必须夸你厉害！',
    ],
    greetingsDefault: [
      '嘿嘿…大脑正在缓冲，先捞颗水果压压惊~',
      '脑干离家出走中，但祝你今天一把过！',
      '微笑就完事了，烦恼追不上空脑袋~',
    ],
  },
  {
    id: 'alpaca',
    cosmeticId: 'cos_shopkeeper_alpaca',
    name: '爆炸头羊驼',
    shortTitle: '傲娇卷毛驼',
    imagePath: `${HOME_V2_IMAGES_ROOT}/shopkeeper_alpaca.png`,
    textureKey: 'shopkeeper_alpaca',
    displayHeightMul: 1.0,
    hatXRatio: -0.01,
    hatYRatioByHat: {
      bear_fruit_crown: -0.90,
      bear_straw_hat: -0.885,
      bear_chef_hat: -0.89,
      bear_beret: -0.90,
    },
    hatWidthMul: 0.64,
    hatRotOffset: -0.04,
    greetingsWithHat: [
      '发型可贵，帽子价更高，不许弄乱我卷毛！',
      '嚼嚼嚼…戴着顶帽子我就是全场最拽的驼。',
      '看在送我新帽子的份上，今天绝不呸你！',
    ],
    greetingsDefault: [
      '嚼嚼嚼…你这手速，本驼勉强给个好评。',
      '别惹我，再点我可要对你“呸”了啊！',
      '吃着薄荷叶看你捞水果，挺下饭的。',
    ],
  },
];

export function getShopkeeperMascotDef(id: ShopkeeperSkinId): ShopkeeperMascotDef {
  return SHOPKEEPER_MASCOT_CATALOG.find((m) => m.id === id) ?? SHOPKEEPER_MASCOT_CATALOG[0]!;
}

export const SR_EXCHANGE_STAR_TOKENS = 65;
export const SSR_EXCHANGE_STAR_TOKENS = 160;
export const TICKET_EXCHANGE_STAR_TOKENS = 50;
export const SR_DUPLICATE_STAR_TOKENS = 18;
export const SSR_DUPLICATE_STAR_TOKENS = 45;
export const MAX_COSMETIC_STAR = 3;

/** 碎片合成与升星门槛（SR: 10解锁 / 15升2★ / 25升3★；SSR: 20解锁 / 25升2★ / 40升3★） */
export const SR_UNLOCK_SHARDS = 10;
export const SR_STAR2_SHARDS = 15;
export const SR_STAR3_SHARDS = 25;
export const SSR_UNLOCK_SHARDS = 20;
export const SSR_STAR2_SHARDS = 25;
export const SSR_STAR3_SHARDS = 40;

/** 欧皇抽中已拥有整件藏品时（未满 3★）自动折算为对应大量碎片 */
export const SR_DUPLICATE_WHOLE_SHARDS = 6;
export const SSR_DUPLICATE_WHOLE_SHARDS = 12;

/** 满 3★ 藏品继续获得碎片时，自动转化为星光果徽（绝不浪费） */
export const SR_OVERFLOW_SHARD_TOKENS = 3;
export const SSR_OVERFLOW_SHARD_TOKENS = 5;

/** 每日轮换碎片店配置（每日 00:00 自动轮换 2 款 SR + 2 款 SSR；支持看激励广告换一批，每日限 2 次） */
export const DAILY_SHOP_SR_SHARD_PACK = 2;
export const DAILY_SHOP_SR_SHARD_COST = 16;
export const DAILY_SHOP_SR_LIMIT = 2;
export const DAILY_SHOP_SSR_SHARD_PACK = 2;
export const DAILY_SHOP_SSR_SHARD_COST = 24;
export const DAILY_SHOP_SSR_LIMIT = 1;
export const DAILY_SHOP_AD_REFRESH_LIMIT = 2;
export const DAILY_SHOP_TICKET_LIMIT = 1;

export function getRequiredShardsForNextStage(rarity: CosmeticRarity, currentStar: number): number {
  if (currentStar <= 0) {
    return rarity === 'SSR' ? SSR_UNLOCK_SHARDS : SR_UNLOCK_SHARDS;
  }
  if (currentStar === 1) {
    return rarity === 'SSR' ? SSR_STAR2_SHARDS : SR_STAR2_SHARDS;
  }
  if (currentStar === 2) {
    return rarity === 'SSR' ? SSR_STAR3_SHARDS : SR_STAR3_SHARDS;
  }
  return 0;
}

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
    id: 'cos_shopkeeper_pelican',
    name: '大嘴鹈鹕',
    rarity: 'SR',
    category: 'shopkeeper',
    modeLabel: '首页前台',
    desc: '巨型芒果黄大嘴干饭王，抽中即可派往首页前台搞笑营业',
    exchangeCost: SR_EXCHANGE_STAR_TOKENS,
    targetKey: 'pelican',
    imagePath: `${HOME_V2_IMAGES_ROOT}/shopkeeper_pelican.png`,
    textureKey: 'shopkeeper_pelican',
    accentColor: 0xffa629,
  },
  {
    id: 'cos_shopkeeper_derpy_frog',
    name: '大眼呆呆蛙',
    rarity: 'SR',
    category: 'shopkeeper',
    modeLabel: '首页前台',
    desc: '牛油果绿凸眼波点显眼包，精神状态超美丽的前台店长',
    exchangeCost: SR_EXCHANGE_STAR_TOKENS,
    targetKey: 'derpy_frog',
    imagePath: `${HOME_V2_IMAGES_ROOT}/shopkeeper_derpy_frog.png`,
    textureKey: 'shopkeeper_derpy_frog',
    accentColor: 0x5dc43d,
  },
  {
    id: 'cos_shopkeeper_axolotl',
    name: '呆呆六角恐龙',
    rarity: 'SR',
    category: 'shopkeeper',
    modeLabel: '首页前台',
    desc: '樱花粉六根羽毛腮须傻乐萌宠，脑干缺失级治愈前台店长',
    exchangeCost: SR_EXCHANGE_STAR_TOKENS,
    targetKey: 'axolotl',
    imagePath: `${HOME_V2_IMAGES_ROOT}/shopkeeper_axolotl.png`,
    textureKey: 'shopkeeper_axolotl',
    accentColor: 0xf47da0,
  },
  {
    id: 'cos_shopkeeper_alpaca',
    name: '爆炸头羊驼',
    rarity: 'SR',
    category: 'shopkeeper',
    modeLabel: '首页前台',
    desc: '蓬松卷毛斜眼叼薄荷叶，随时准备开呸的傲娇戏精店长',
    exchangeCost: SR_EXCHANGE_STAR_TOKENS,
    targetKey: 'alpaca',
    imagePath: `${HOME_V2_IMAGES_ROOT}/shopkeeper_alpaca.png`,
    textureKey: 'shopkeeper_alpaca',
    accentColor: 0x4caea4,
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
    imagePath: `${GACHA_V2_IMAGES_ROOT}/blade_sakura.png`,
    textureKey: 'cos_blade_sakura',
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
    imagePath: `${GACHA_V2_IMAGES_ROOT}/blade_mint_frost.png`,
    textureKey: 'cos_blade_mint_frost',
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
    id: 'cos_shopkeeper_giraffe',
    name: '歪脖长颈鹿',
    rarity: 'SSR',
    category: 'shopkeeper',
    modeLabel: '首页前台',
    desc: '斜探吃瓜长脖围巾长颈鹿，SSR 典藏级搞笑前台店长',
    exchangeCost: SSR_EXCHANGE_STAR_TOKENS,
    targetKey: 'giraffe',
    imagePath: `${HOME_V2_IMAGES_ROOT}/shopkeeper_giraffe.png`,
    textureKey: 'shopkeeper_giraffe',
    accentColor: 0xf0b829,
  },
  {
    id: 'cos_shopkeeper_tibetan_fox',
    name: '方脸藏狐',
    rarity: 'SSR',
    category: 'shopkeeper',
    modeLabel: '首页前台',
    desc: '超方吐司脸红领带无语菩萨，SSR 典藏级被迫营业店长',
    exchangeCost: SSR_EXCHANGE_STAR_TOKENS,
    targetKey: 'tibetan_fox',
    imagePath: `${HOME_V2_IMAGES_ROOT}/shopkeeper_tibetan_fox.png`,
    textureKey: 'shopkeeper_tibetan_fox',
    accentColor: 0xc93d46,
  },
  {
    id: 'cos_shopkeeper_night_heron',
    name: '缩脖夜师傅',
    rarity: 'SSR',
    category: 'shopkeeper',
    modeLabel: '首页前台',
    desc: '人气爆棚黑冠夜鹭企鹅代餐，红眼缩脖站桩镇店之宝',
    exchangeCost: SSR_EXCHANGE_STAR_TOKENS,
    targetKey: 'night_heron',
    imagePath: `${HOME_V2_IMAGES_ROOT}/shopkeeper_night_heron.png`,
    textureKey: 'shopkeeper_night_heron',
    accentColor: 0x3b5878,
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
    imagePath: `${GACHA_V2_IMAGES_ROOT}/blade_solar_gold.png`,
    textureKey: 'cos_blade_solar_gold',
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
    imagePath: `${GACHA_V2_IMAGES_ROOT}/blade_starlight.png`,
    textureKey: 'cos_blade_starlight',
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
