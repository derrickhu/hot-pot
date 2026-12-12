import { BOWL_IMAGES_ROOT } from '@/config/bowlAssets';

export const BOWL_SOUP_KEYS = [
  'milk',
  'berry_tomato',
  'matcha',
  'mango_coconut',
  'taro_purple',
  'cocoa',
  'avocado_yogurt',
  'pomegranate_soda',
  'starry_berry',
  'peach_sparkle',
] as const;

export const BOWL_RIM_KEYS = [
  'crystal',
  'pink_ceramic',
  'mint_glass',
  'sesame_clay',
  'gold_porcelain',
  'star_glass',
  'coral_shell',
  'honey_amber_glass',
  'sakura_crystal',
  'royal_honey',
] as const;

export type BowlSoupKey = (typeof BOWL_SOUP_KEYS)[number];
export type BowlRimKey = (typeof BOWL_RIM_KEYS)[number];

export const DEFAULT_BOWL_SOUP_KEY: BowlSoupKey = 'milk';
export const DEFAULT_BOWL_RIM_KEY: BowlRimKey = 'crystal';

export const BOWL_SOUP_ASSETS: Record<BowlSoupKey, string> = {
  milk: `${BOWL_IMAGES_ROOT}/bowl_soup_milk.png`,
  berry_tomato: `${BOWL_IMAGES_ROOT}/bowl_soup_berry_tomato.png`,
  matcha: `${BOWL_IMAGES_ROOT}/bowl_soup_matcha.png`,
  mango_coconut: `${BOWL_IMAGES_ROOT}/bowl_soup_mango_coconut.png`,
  taro_purple: `${BOWL_IMAGES_ROOT}/bowl_soup_taro_purple.png`,
  cocoa: `${BOWL_IMAGES_ROOT}/bowl_soup_cocoa.png`,
  avocado_yogurt: `${BOWL_IMAGES_ROOT}/bowl_soup_avocado_yogurt.png`,
  pomegranate_soda: `${BOWL_IMAGES_ROOT}/bowl_soup_pomegranate_soda.png`,
  starry_berry: `${BOWL_IMAGES_ROOT}/bowl_soup_starry_berry.png`,
  peach_sparkle: `${BOWL_IMAGES_ROOT}/bowl_soup_peach_sparkle.png`,
};

export const BOWL_RIM_ASSETS: Record<BowlRimKey, string> = {
  crystal: `${BOWL_IMAGES_ROOT}/bowl_crystal_rim.png`,
  pink_ceramic: `${BOWL_IMAGES_ROOT}/bowl_rim_pink_ceramic.png`,
  mint_glass: `${BOWL_IMAGES_ROOT}/bowl_rim_mint_glass.png`,
  sesame_clay: `${BOWL_IMAGES_ROOT}/bowl_rim_sesame_clay.png`,
  gold_porcelain: `${BOWL_IMAGES_ROOT}/bowl_rim_gold_porcelain.png`,
  star_glass: `${BOWL_IMAGES_ROOT}/bowl_rim_star_glass.png`,
  coral_shell: `${BOWL_IMAGES_ROOT}/bowl_rim_coral_shell.png`,
  honey_amber_glass: `${BOWL_IMAGES_ROOT}/bowl_rim_honey_amber_glass.png`,
  sakura_crystal: `${BOWL_IMAGES_ROOT}/bowl_rim_sakura_crystal.png`,
  royal_honey: `${BOWL_IMAGES_ROOT}/bowl_rim_royal_honey.png`,
};

/** 扭蛋典藏专属汤底与果碗（通过扭蛋或星光果徽兑换解锁，直接支持图鉴与局内穿戴） */
export const GACHA_BOWL_SOUP_UNLOCKS: Array<{ key: BowlSoupKey; label: string; cosmeticId: string }> = [
  { key: 'starry_berry', label: '星河蓝莓露', cosmeticId: 'cos_soup_starry_berry' },
  { key: 'peach_sparkle', label: '蜜桃气泡乳', cosmeticId: 'cos_soup_peach_sparkle' },
];

export const GACHA_BOWL_RIM_UNLOCKS: Array<{ key: BowlRimKey; label: string; cosmeticId: string }> = [
  { key: 'sakura_crystal', label: '樱花冰晶碗', cosmeticId: 'cos_rim_sakura_crystal' },
  { key: 'royal_honey', label: '皇冠鎏金碗', cosmeticId: 'cos_rim_royal_honey' },
];

export const BOWL_SOUP_UNLOCKS: Array<{ levelNumber: number; key: BowlSoupKey; label: string }> = [
  { levelNumber: 1, key: 'milk', label: '香草椰奶冰乳' },
  { levelNumber: 4, key: 'berry_tomato', label: '蜜桃草莓红茶' },
  { levelNumber: 9, key: 'mango_coconut', label: '杨枝甘露金芒' },
  { levelNumber: 14, key: 'pomegranate_soda', label: '洛神石榴红茶' },
  { levelNumber: 20, key: 'cocoa', label: '焦糖琥珀烤奶' },
  { levelNumber: 26, key: 'taro_purple', label: '轻盈香芋牛乳' },
  { levelNumber: 32, key: 'matcha', label: '宇治抹茶奶盖' },
  { levelNumber: 36, key: 'avocado_yogurt', label: '蜂蜜青提奶露' },
];

export const BOWL_RIM_UNLOCKS: Array<{ levelNumber: number; key: BowlRimKey; label: string }> = [
  { levelNumber: 1, key: 'crystal', label: '青瓷奶白碗' },
  { levelNumber: 6, key: 'mint_glass', label: '青釉陶瓷碗' },
  { levelNumber: 11, key: 'pink_ceramic', label: '樱粉陶瓷碗' },
  { levelNumber: 14, key: 'gold_porcelain', label: '金边白瓷碗' },
  { levelNumber: 20, key: 'coral_shell', label: '珊瑚贝壳碗' },
  { levelNumber: 26, key: 'honey_amber_glass', label: '蜂蜜琥珀碗' },
  { levelNumber: 32, key: 'star_glass', label: '星光霁蓝碗' },
  { levelNumber: 36, key: 'sesame_clay', label: '芝麻奶陶碗' },
];

export interface BowlSkinUnlock {
  kind: 'soup' | 'bowl';
  key: BowlSoupKey | BowlRimKey;
  label: string;
  textureKey: string;
}

export function getBowlSoupKeyForLevel(levelNumber: number): BowlSoupKey {
  let key = DEFAULT_BOWL_SOUP_KEY;
  for (const unlock of BOWL_SOUP_UNLOCKS) {
    if (levelNumber >= unlock.levelNumber) {
      key = unlock.key;
    }
  }
  return key;
}

export function getBowlRimKeyForLevel(levelNumber: number): BowlRimKey {
  let key = DEFAULT_BOWL_RIM_KEY;
  for (const unlock of BOWL_RIM_UNLOCKS) {
    if (levelNumber >= unlock.levelNumber) {
      key = unlock.key;
    }
  }
  return key;
}

export function getBowlSkinUnlocksInLevel(levelNumber: number): BowlSkinUnlock[] {
  return [
    ...BOWL_SOUP_UNLOCKS.filter((unlock) => unlock.levelNumber === levelNumber).map((unlock) => ({
      kind: 'soup' as const,
      key: unlock.key,
      label: unlock.label,
      textureKey: `bowl_soup_${unlock.key}`,
    })),
    ...BOWL_RIM_UNLOCKS.filter((unlock) => unlock.levelNumber === levelNumber).map((unlock) => ({
      kind: 'bowl' as const,
      key: unlock.key,
      label: unlock.label,
      textureKey: `bowl_rim_${unlock.key}`,
    })),
  ];
}
