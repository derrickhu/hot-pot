import { BOWL_IMAGES_ROOT } from '@/config/bowlAssets';

export type CosmeticRarity = 'SR' | 'SSR';
export type CosmeticCategory = 'bowlSoup' | 'bowlRim' | 'fruitBlade' | 'bearHat';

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

export const SR_EXCHANGE_STAR_TOKENS = 65;
export const SSR_EXCHANGE_STAR_TOKENS = 160;
export const TICKET_EXCHANGE_STAR_TOKENS = 25;
export const SR_DUPLICATE_STAR_TOKENS = 18;
export const SSR_DUPLICATE_STAR_TOKENS = 45;
export const MAX_COSMETIC_STAR = 3;

/**
 * 全游 12 款跨玩法真实穿戴藏品（6 SR 紫蛋 + 6 SSR 金蛋）：
 * - 4 款「捞水果」典藏碗与汤底（直接进 BowlScene / CatalogScene 换装生效）
 * - 4 款「果切无尽」炫彩刀光特效（直接改变切果刀痕与爆汁星芒）
 * - 4 款「果茶店」小熊店长头饰（直接戴在果茶店小熊店长头上实时展示）
 */
export const COSMETIC_CATALOG: readonly CosmeticDef[] = [
  // ---- SR 紫蛋藏品（6 款）----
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
    modeLabel: '果茶店',
    desc: '薄荷丝带鲜柠草帽，果茶店小熊店长实时佩戴',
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
    modeLabel: '果茶店',
    desc: '蓬松奶油主厨高帽配草莓徽章，小熊店长佩戴',
    exchangeCost: SR_EXCHANGE_STAR_TOKENS,
    targetKey: 'bear_chef_hat',
    imagePath: `${GACHA_V2_IMAGES_ROOT}/bear_chef_hat.png`,
    textureKey: 'cos_bear_chef_hat',
    accentColor: 0xe85a62,
  },

  // ---- SSR 金蛋藏品（6 款）----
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
    modeLabel: '果茶店',
    desc: '宝石草莓鎏金皇冠，果茶店小熊店长尊享佩戴',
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
    modeLabel: '果茶店',
    desc: '丝绒莓红画家贝雷帽配金星别针，小熊店长佩戴',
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
