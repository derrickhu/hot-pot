import type { BowlPaceTag } from '@/config/economy';
import type { BowlContainerShape } from '@/game/BowlContainerGeometry';

export type WorldCountryId = 'sichuan' | 'tokyo' | 'bangkok' | 'seoul' | 'italy';

export type WorldFlavorMechanicId =
  | 'simmer_bubble'
  | 'skewer_pair'
  | 'spicy_frost'
  | 'cheese_lid'
  | 'steam_cloud';

export interface WorldDishDef {
  readonly id: string;
  readonly label: string;
  readonly color: number;
  readonly asset: string;
  /** 锅内真实物理尺寸梯度倍率（0.78~1.42，对齐主线水果 4 档大小层次，告别清一色等大） */
  readonly sizeMultiplier: number;
}

export interface WorldCountryStageDef {
  readonly stageNumber: 1 | 2 | 3;
  readonly title: string;
  readonly subtitle: string;
  readonly paceTag: BowlPaceTag;
  readonly dishCount: number;
  readonly copiesPerDish: 3 | 6 | 9;
  readonly plateLanesInitial: 2 | 3 | 4;
  readonly initialVisibleCount: number;
  readonly revealPerOrderComplete: number;
  readonly frozenCount: number;
  /** 特色覆盖物数量（首尔芝士盖 / 那不勒斯蒸汽云） */
  readonly coverLidCount: number;
  /** 特色双拼竹签组数（东京关东煮双拼串） */
  readonly skewerPairCount: number;
  /** 定时咕嘟冒泡轻震上浮（川渝九宫格） */
  readonly enableSimmerBubble: boolean;
  readonly firstClearCoins: number;
  readonly firstClearStarTokens: number;
  readonly repeatCoins: number;
}

export interface WorldCountryDef {
  readonly id: WorldCountryId;
  readonly orderIndex: number;
  readonly name: string;
  readonly regionName: string;
  readonly shortBadge: string;
  readonly potTitle: string;
  readonly containerShape: BowlContainerShape;
  readonly flavorMechanic: WorldFlavorMechanicId;
  readonly mechanicName: string;
  readonly mechanicDesc: string;
  readonly stampTitle: string;
  readonly stampQuote: string;
  readonly shareTitle: string;
  readonly mapX: number;
  readonly mapY: number;
  readonly accentColor: number;
  readonly brothTint: number;
  readonly potAsset: string;
  readonly bgAsset: string;
  readonly pinAsset: string;
  readonly dishes: readonly WorldDishDef[];
  readonly stages: readonly [WorldCountryStageDef, WorldCountryStageDef, WorldCountryStageDef];
}

export interface WorldTeaserPinDef {
  readonly id: string;
  readonly name: string;
  readonly potHint: string;
  readonly mapX: number;
  readonly mapY: number;
}

export interface WorldPassportMilestoneDef {
  readonly id: string;
  readonly requiredStamps: number;
  readonly title: string;
  readonly coins: number;
  readonly starTokens: number;
  readonly universalTickets: number;
  readonly shortReward: string;
}

export const WORLD_FOOD_CDN_ROOT = 'cdn_assets/world_food';
export const WORLD_FOOD_MAP_BG_PATH = `${WORLD_FOOD_CDN_ROOT}/world_food_map_bg.jpg`;
export const WORLD_FOOD_PROP_CHEESE_LID = `${WORLD_FOOD_CDN_ROOT}/props/prop_cheese_lid.png`;
export const WORLD_FOOD_PROP_STEAM_CLOUD = `${WORLD_FOOD_CDN_ROOT}/props/prop_steam_cloud.png`;
export const WORLD_FOOD_PROP_PAPER_PLANE = `${WORLD_FOOD_CDN_ROOT}/props/prop_paper_plane.png`;
export const WORLD_FOOD_PROP_WAX_SEAL = `${WORLD_FOOD_CDN_ROOT}/props/prop_wax_seal.png`;
export const WORLD_FOOD_PROP_MAP_BANNER = `${WORLD_FOOD_CDN_ROOT}/props/world_map_bottom_banner.png`;
export const WORLD_FOOD_PROP_BOARDING_PASS = `${WORLD_FOOD_CDN_ROOT}/props/prop_boarding_pass.png`;

/** 「吃遍世界」环球机票经济参数（方案 A：每日 2 张免费 + 跨玩法每 3 局送 1 张 + 广告/80金币补票） */
export const WORLD_DAILY_FREE_TICKETS = 2;
export const WORLD_CROSS_MODE_CLEARS_PER_TICKET = 3;
export const WORLD_DAILY_CROSS_MODE_TICKET_CAP = 2;
export const WORLD_DAILY_AD_TICKET_CAP = 2;
export const WORLD_DAILY_COIN_TICKET_CAP = 1;
export const WORLD_COIN_TICKET_PRICE = 80;

export const UNLOCK_LEVEL_WORLD_FOOD_TOUR = 10;
export const WORLD_FOOD_HOME_ICON_PATH =
  'subpackages/gacha_assets/assets/images/home_v2/home_world_food_btn_v1.png';
export const WORLD_FOOD_HOME_ICON_KEY = 'home_v2_world_food_btn';

const dish = (
  country: WorldCountryId,
  id: string,
  label: string,
  color: number,
  sizeMultiplier: number,
): WorldDishDef => ({
  id: `wf_${country}_${id}`,
  label,
  color,
  asset: `${WORLD_FOOD_CDN_ROOT}/dishes/${country}/${id}.png`,
  sizeMultiplier,
});

export const WORLD_FOOD_COUNTRIES: readonly WorldCountryDef[] = [
  {
    id: 'sichuan',
    orderIndex: 0,
    name: '中国·川渝',
    regionName: '川渝红油站',
    shortBadge: '川渝',
    potTitle: '九宫格铜火锅',
    containerShape: 'rounded_square',
    flavorMechanic: 'simmer_bubble',
    mechanicName: '红油翻滚',
    mechanicDesc: '红油咕嘟冒泡，锅底好菜自动上浮',
    stampTitle: '巴适得板',
    stampQuote: '九宫格红油涮毛肚，安逸得很！',
    shareTitle: '卡皮巴拉在川渝炫垮了九宫格红油锅！你吃到第几个国家了？',
    mapX: 0.59,
    mapY: 0.60,
    accentColor: 0xc83728,
    brothTint: 0xe66530,
    potAsset: `${WORLD_FOOD_CDN_ROOT}/pots/pot_sichuan.png`,
    bgAsset: `${WORLD_FOOD_CDN_ROOT}/bg/bg_sichuan.jpg`,
    pinAsset: `${WORLD_FOOD_CDN_ROOT}/props/pin_sichuan.png`,
    dishes: [
      dish('sichuan', 'maodu', '脆毛肚', 0x6b4b38, 1.38),
      dish('sichuan', 'beef_roll', '肥牛卷', 0xd85552, 1.30),
      dish('sichuan', 'shrimp_paste', '鲜虾滑', 0xf27d63, 1.00),
      dish('sichuan', 'lotus_slice', '脆藕片', 0xead8be, 1.34),
      dish('sichuan', 'duck_intestine', '鲜鸭肠', 0xe88b87, 1.18),
      dish('sichuan', 'crispy_pork', '小酥肉', 0xd99034, 1.06),
      dish('sichuan', 'quail_egg', '鹌鹑蛋', 0xf7c53b, 0.78),
      dish('sichuan', 'broad_noodle', '红薯宽粉', 0xe6e0d4, 1.20),
      dish('sichuan', 'tripe_comb', '千层肚', 0xe2d0b4, 1.16),
      dish('sichuan', 'gongcai', '脆贡菜', 0x62ab48, 1.04),
      dish('sichuan', 'tofu_skin', '千张结', 0xe8c070, 0.96),
      dish('sichuan', 'ice_jelly', '红糖冰粉', 0xb85e24, 0.84),
    ],
    stages: [
      {
        stageNumber: 1,
        title: '初入九宫格',
        subtitle: '十味红油 · 20单开涮',
        paceTag: 'normal',
        dishCount: 10,
        copiesPerDish: 6,
        plateLanesInitial: 3,
        initialVisibleCount: 46,
        revealPerOrderComplete: 6,
        frozenCount: 0,
        coverLidCount: 0,
        skewerPairCount: 0,
        enableSimmerBubble: true,
        firstClearCoins: 35,
        firstClearStarTokens: 0,
        repeatCoins: 15,
      },
      {
        stageNumber: 2,
        title: '红油翻滚宴',
        subtitle: '十二味齐下 · 双盘巧算',
        paceTag: 'hard',
        dishCount: 12,
        copiesPerDish: 6,
        plateLanesInitial: 2,
        initialVisibleCount: 54,
        revealPerOrderComplete: 6,
        frozenCount: 2,
        coverLidCount: 0,
        skewerPairCount: 0,
        enableSimmerBubble: true,
        firstClearCoins: 40,
        firstClearStarTokens: 0,
        repeatCoins: 15,
      },
      {
        stageNumber: 3,
        title: '巴适满汉锅',
        subtitle: '川渝36单国宴 · 通关盖邮戳',
        paceTag: 'boss',
        dishCount: 12,
        copiesPerDish: 9,
        plateLanesInitial: 3,
        initialVisibleCount: 58,
        revealPerOrderComplete: 7,
        frozenCount: 4,
        coverLidCount: 0,
        skewerPairCount: 0,
        enableSimmerBubble: true,
        firstClearCoins: 55,
        firstClearStarTokens: 5,
        repeatCoins: 18,
      },
    ],
  },
  {
    id: 'tokyo',
    orderIndex: 1,
    name: '日本·东京',
    regionName: '东京暖灯站',
    shortBadge: '东京',
    potTitle: '原木方格关东煮',
    containerShape: 'rounded_square',
    flavorMechanic: 'skewer_pair',
    mechanicName: '竹签双拼串',
    mechanicDesc: '双拼竹签一捞两件，时机绝妙买一送一',
    stampTitle: '深夜食堂',
    stampQuote: '暖黄灯笼配萝卜竹轮，治愈满分！',
    shareTitle: '夜师傅飞去东京捞关东煮啦！竹签双拼一口气炫两串太爽',
    mapX: 0.87,
    mapY: 0.56,
    accentColor: 0x3a648a,
    brothTint: 0xe6cb8f,
    potAsset: `${WORLD_FOOD_CDN_ROOT}/pots/pot_tokyo.png`,
    bgAsset: `${WORLD_FOOD_CDN_ROOT}/bg/bg_tokyo.jpg`,
    pinAsset: `${WORLD_FOOD_CDN_ROOT}/props/pin_tokyo.png`,
    dishes: [
      dish('tokyo', 'daikon', '白萝卜', 0xebd39c, 1.34),
      dish('tokyo', 'chikuwa', '竹轮卷', 0xc28445, 1.14),
      dish('tokyo', 'narutomaki', '鸣门卷', 0xf28ca4, 0.80),
      dish('tokyo', 'ajitsuke_egg', '溏心蛋', 0xf5a22b, 0.86),
      dish('tokyo', 'konjac', '三角魔芋', 0x8f8a84, 1.04),
      dish('tokyo', 'mochi_pouch', '福袋豆腐', 0xe5b864, 1.28),
      dish('tokyo', 'tamagoyaki', '厚玉子烧', 0xf7cf4a, 1.06),
      dish('tokyo', 'takoyaki', '章鱼烧', 0x9e5628, 0.94),
      dish('tokyo', 'tempura_shrimp', '天妇罗虾', 0xf09c42, 1.40),
      dish('tokyo', 'crab_stick', '鲜蟹柳', 0xe25344, 1.18),
      dish('tokyo', 'beef_skewer', '牛筋串', 0x8a4e2b, 1.24),
      dish('tokyo', 'hanpen', '白鱼饼', 0xf4f0e8, 0.98),
    ],
    stages: [
      {
        stageNumber: 1,
        title: '暖汤初尝',
        subtitle: '十味高汤 · 20单关东煮',
        paceTag: 'normal',
        dishCount: 10,
        copiesPerDish: 6,
        plateLanesInitial: 3,
        initialVisibleCount: 46,
        revealPerOrderComplete: 6,
        frozenCount: 0,
        coverLidCount: 0,
        skewerPairCount: 3,
        enableSimmerBubble: false,
        firstClearCoins: 35,
        firstClearStarTokens: 0,
        repeatCoins: 15,
      },
      {
        stageNumber: 2,
        title: '竹签双拼夜',
        subtitle: '十二味连串 · 双盘控位',
        paceTag: 'hard',
        dishCount: 12,
        copiesPerDish: 6,
        plateLanesInitial: 2,
        initialVisibleCount: 54,
        revealPerOrderComplete: 6,
        frozenCount: 2,
        coverLidCount: 0,
        skewerPairCount: 5,
        enableSimmerBubble: false,
        firstClearCoins: 40,
        firstClearStarTokens: 0,
        repeatCoins: 15,
      },
      {
        stageNumber: 3,
        title: '居酒屋大满贯',
        subtitle: '东京36单国宴 · 通关盖邮戳',
        paceTag: 'boss',
        dishCount: 12,
        copiesPerDish: 9,
        plateLanesInitial: 3,
        initialVisibleCount: 60,
        revealPerOrderComplete: 8,
        frozenCount: 3,
        coverLidCount: 0,
        skewerPairCount: 6,
        enableSimmerBubble: false,
        firstClearCoins: 55,
        firstClearStarTokens: 5,
        repeatCoins: 18,
      },
    ],
  },
  {
    id: 'bangkok',
    orderIndex: 2,
    name: '泰国·曼谷',
    regionName: '曼谷夜市站',
    shortBadge: '曼谷',
    potTitle: '黄铜冬阴功炭锅',
    containerShape: 'circle',
    flavorMechanic: 'spicy_frost',
    mechanicName: '酸辣冰汁膜',
    mechanicDesc: '部分鲜虾裹着酸辣冰膜，交单飞溅加速破膜',
    stampTitle: '萨瓦迪卡',
    stampQuote: '大头虾配香茅青柠，酸辣开胃停不下！',
    shareTitle: '在曼谷夜市炫了一大锅冬阴功罗氏虾！这画风看得我都饿了',
    mapX: 0.55,
    mapY: 0.75,
    accentColor: 0xd97b1e,
    brothTint: 0xf09b54,
    potAsset: `${WORLD_FOOD_CDN_ROOT}/pots/pot_bangkok.png`,
    bgAsset: `${WORLD_FOOD_CDN_ROOT}/bg/bg_bangkok.jpg`,
    pinAsset: `${WORLD_FOOD_CDN_ROOT}/props/pin_bangkok.png`,
    dishes: [
      dish('bangkok', 'river_prawn', '罗氏大虾', 0xe85a38, 1.42),
      dish('bangkok', 'green_mussel', '青口贝', 0x3b7a57, 1.30),
      dish('bangkok', 'squid_flower', '鱿鱼花', 0xf2e4cc, 1.06),
      dish('bangkok', 'straw_mushroom', '鲜草菇', 0xa68968, 0.94),
      dish('bangkok', 'lime_wedge', '青柠角', 0x6ec244, 1.02),
      dish('bangkok', 'lemongrass', '香茅结', 0x98bd58, 1.18),
      dish('bangkok', 'thai_fishball', '泰式鱼丸', 0xf0cf8d, 0.82),
      dish('bangkok', 'pineapple_chunk', '金菠萝', 0xf7c934, 1.14),
      dish('bangkok', 'spring_roll', '脆春卷', 0xd6963e, 1.24),
      dish('bangkok', 'mango_sticky', '芒果糯米', 0xf5b82e, 1.34),
      dish('bangkok', 'coconut_jelly', '斑斓椰冻', 0xeef5ec, 0.86),
      dish('bangkok', 'cherry_tomato', '红小番茄', 0xd93829, 0.78),
    ],
    stages: [
      {
        stageNumber: 1,
        title: '香茅初沸',
        subtitle: '十味冬阴功 · 20单酸辣',
        paceTag: 'normal',
        dishCount: 10,
        copiesPerDish: 6,
        plateLanesInitial: 3,
        initialVisibleCount: 48,
        revealPerOrderComplete: 6,
        frozenCount: 4,
        coverLidCount: 0,
        skewerPairCount: 0,
        enableSimmerBubble: false,
        firstClearCoins: 35,
        firstClearStarTokens: 0,
        repeatCoins: 15,
      },
      {
        stageNumber: 2,
        title: '夜市海鲜潮',
        subtitle: '十二味酸辣冰膜 · 双盘突围',
        paceTag: 'hard',
        dishCount: 12,
        copiesPerDish: 6,
        plateLanesInitial: 2,
        initialVisibleCount: 54,
        revealPerOrderComplete: 6,
        frozenCount: 6,
        coverLidCount: 0,
        skewerPairCount: 0,
        enableSimmerBubble: false,
        firstClearCoins: 40,
        firstClearStarTokens: 0,
        repeatCoins: 15,
      },
      {
        stageNumber: 3,
        title: '暹罗冬阴盛宴',
        subtitle: '曼谷36单国宴 · 通关盖邮戳',
        paceTag: 'boss',
        dishCount: 12,
        copiesPerDish: 9,
        plateLanesInitial: 3,
        initialVisibleCount: 62,
        revealPerOrderComplete: 8,
        frozenCount: 8,
        coverLidCount: 0,
        skewerPairCount: 0,
        enableSimmerBubble: false,
        firstClearCoins: 55,
        firstClearStarTokens: 5,
        repeatCoins: 18,
      },
    ],
  },
  {
    id: 'seoul',
    orderIndex: 3,
    name: '韩国·首尔',
    regionName: '首尔铁锅站',
    shortBadge: '首尔',
    potTitle: '双耳部队拉面锅',
    containerShape: 'circle',
    flavorMechanic: 'cheese_lid',
    mechanicName: '拉丝芝士盖',
    mechanicDesc: '锅面飘着融化芝士片，点一下拉丝掀开捞热菜',
    stampTitle: '思密达开炫',
    stampQuote: '芝士拉面配章鱼香肠，碳水快乐加倍！',
    shareTitle: '首尔部队锅芝士盖掀开那一刻太解压了！来比比谁捞得快',
    mapX: 0.76,
    mapY: 0.44,
    accentColor: 0xd85c2a,
    brothTint: 0xf2a950,
    potAsset: `${WORLD_FOOD_CDN_ROOT}/pots/pot_seoul.png`,
    bgAsset: `${WORLD_FOOD_CDN_ROOT}/bg/bg_seoul.jpg`,
    pinAsset: `${WORLD_FOOD_CDN_ROOT}/props/pin_seoul.png`,
    dishes: [
      dish('seoul', 'ramen_brick', '辛拉面饼', 0xf2be42, 1.40),
      dish('seoul', 'spam_slice', '午餐肉片', 0xd9746f, 1.28),
      dish('seoul', 'rice_cake', '糯年糕条', 0xf7efe0, 0.80),
      dish('seoul', 'cheese_slice', '切达芝士', 0xf9c835, 1.04),
      dish('seoul', 'octopus_sausage', '章鱼香肠', 0xd95638, 0.86),
      dish('seoul', 'kimchi_leaf', '辣白菜', 0xe04828, 1.34),
      dish('seoul', 'fishcake_skewer', '鱼糕串', 0xe0b26c, 1.22),
      dish('seoul', 'tofu_block', '嫩豆腐', 0xf5f2e6, 0.94),
      dish('seoul', 'kimbap_roll', '紫菜包饭', 0x3b4039, 1.04),
      dish('seoul', 'korean_chicken', '甜辣炸鸡', 0xc23822, 1.20),
      dish('seoul', 'hotteok', '蜂蜜糖饼', 0xd9963e, 1.16),
      dish('seoul', 'bean_sprout', '黄豆芽', 0xe8d57a, 1.00),
    ],
    stages: [
      {
        stageNumber: 1,
        title: '芝士初融',
        subtitle: '十一味部队锅 · 22单开炫',
        paceTag: 'normal',
        dishCount: 11,
        copiesPerDish: 6,
        plateLanesInitial: 3,
        initialVisibleCount: 50,
        revealPerOrderComplete: 6,
        frozenCount: 0,
        coverLidCount: 3,
        skewerPairCount: 0,
        enableSimmerBubble: false,
        firstClearCoins: 35,
        firstClearStarTokens: 0,
        repeatCoins: 15,
      },
      {
        stageNumber: 2,
        title: '布帐马车夜',
        subtitle: '十二味浓芝士 · 双盘快捞',
        paceTag: 'hard',
        dishCount: 12,
        copiesPerDish: 6,
        plateLanesInitial: 2,
        initialVisibleCount: 56,
        revealPerOrderComplete: 7,
        frozenCount: 2,
        coverLidCount: 4,
        skewerPairCount: 0,
        enableSimmerBubble: false,
        firstClearCoins: 40,
        firstClearStarTokens: 0,
        repeatCoins: 15,
      },
      {
        stageNumber: 3,
        title: '首尔满锅狂欢',
        subtitle: '首尔36单国宴 · 通关盖邮戳',
        paceTag: 'boss',
        dishCount: 12,
        copiesPerDish: 9,
        plateLanesInitial: 3,
        initialVisibleCount: 62,
        revealPerOrderComplete: 8,
        frozenCount: 4,
        coverLidCount: 5,
        skewerPairCount: 0,
        enableSimmerBubble: false,
        firstClearCoins: 55,
        firstClearStarTokens: 5,
        repeatCoins: 18,
      },
    ],
  },
  {
    id: 'italy',
    orderIndex: 4,
    name: '意大利·那不勒斯',
    regionName: '地中海番茄站',
    shortBadge: '意大利',
    potTitle: '暖陶海鲜烩锅',
    containerShape: 'circle',
    flavorMechanic: 'steam_cloud',
    mechanicName: '热锅蒸汽云',
    mechanicDesc: '浓郁番茄热汽飘浮锅面，戳散蒸汽即可捞出鲜海鲜',
    stampTitle: '地中海星厨',
    stampQuote: '蝴蝶面扇贝配提拉米苏，一口阳光地中海！',
    shareTitle: '一路吃到意大利！集齐五国美食护照邮戳，不服来比比',
    mapX: 0.25,
    mapY: 0.37,
    accentColor: 0xb8472e,
    brothTint: 0xea8b6c,
    potAsset: `${WORLD_FOOD_CDN_ROOT}/pots/pot_italy.png`,
    bgAsset: `${WORLD_FOOD_CDN_ROOT}/bg/bg_italy.jpg`,
    pinAsset: `${WORLD_FOOD_CDN_ROOT}/props/pin_italy.png`,
    dishes: [
      dish('italy', 'farfalle', '蝴蝶意面', 0xf2c95a, 0.96),
      dish('italy', 'meatball', '番茄肉丸', 0xb53c24, 1.04),
      dish('italy', 'scallop', '海湾扇贝', 0xf0cfb0, 1.34),
      dish('italy', 'pizza_slice', '迷你披萨', 0xe87b35, 1.40),
      dish('italy', 'mozzarella', '奶酪球', 0xf7f5ed, 0.92),
      dish('italy', 'clams', '意式花蛤', 0xd6b08c, 1.14),
      dish('italy', 'parma_ham', '帕尔马火腿', 0xe07870, 1.18),
      dish('italy', 'ravioli', '意式饺子', 0xf0ca6e, 1.06),
      dish('italy', 'tiramisu', '提拉米苏', 0x7c4e32, 1.24),
      dish('italy', 'black_olive', '黑橄榄', 0x45374a, 0.78),
      dish('italy', 'basil_leaf', '鲜罗勒叶', 0x4d9942, 0.84),
      dish('italy', 'garlic_crouton', '蒜香法棍', 0xdca04c, 1.30),
    ],
    stages: [
      {
        stageNumber: 1,
        title: '海风慢炖',
        subtitle: '十一味海鲜烩 · 22单热雾',
        paceTag: 'normal',
        dishCount: 11,
        copiesPerDish: 6,
        plateLanesInitial: 3,
        initialVisibleCount: 50,
        revealPerOrderComplete: 6,
        frozenCount: 0,
        coverLidCount: 3,
        skewerPairCount: 0,
        enableSimmerBubble: false,
        firstClearCoins: 35,
        firstClearStarTokens: 0,
        repeatCoins: 15,
      },
      {
        stageNumber: 2,
        title: '番茄罗勒浓汤',
        subtitle: '十二味热雾缭绕 · 双盘激战',
        paceTag: 'hard',
        dishCount: 12,
        copiesPerDish: 6,
        plateLanesInitial: 2,
        initialVisibleCount: 56,
        revealPerOrderComplete: 7,
        frozenCount: 3,
        coverLidCount: 4,
        skewerPairCount: 0,
        enableSimmerBubble: false,
        firstClearCoins: 40,
        firstClearStarTokens: 0,
        repeatCoins: 15,
      },
      {
        stageNumber: 3,
        title: '那不勒斯海鲜宴',
        subtitle: '意式36单终宴 · 通关盖邮戳',
        paceTag: 'boss',
        dishCount: 12,
        copiesPerDish: 9,
        plateLanesInitial: 3,
        initialVisibleCount: 64,
        revealPerOrderComplete: 8,
        frozenCount: 5,
        coverLidCount: 5,
        skewerPairCount: 0,
        enableSimmerBubble: false,
        firstClearCoins: 55,
        firstClearStarTokens: 5,
        repeatCoins: 18,
      },
    ],
  },
];

export const WORLD_COUNTRY_MAP: Record<WorldCountryId, WorldCountryDef> = Object.fromEntries(
  WORLD_FOOD_COUNTRIES.map((c) => [c.id, c]),
) as Record<WorldCountryId, WorldCountryDef>;

/** 地图上预告的下一批航线站点（增强大地图探索期待感，点开提示敬请期待） */
export const WORLD_FOOD_COMING_SOON: readonly WorldTeaserPinDef[] = [
  { id: 'france', name: '法国·巴黎', potHint: '珐琅芝士锅', mapX: 0.16, mapY: 0.27 },
  { id: 'canton', name: '中国·广府', potHint: '鸳鸯打边炉', mapX: 0.72, mapY: 0.67 },
  { id: 'vietnam', name: '越南·河内', potHint: '青花河粉碗', mapX: 0.69, mapY: 0.74 },
];

/** 环球美食护照收集里程碑（克制产出 + 仪式感拉满，严守方案 B 防通胀） */
export const WORLD_PASSPORT_MILESTONES: readonly WorldPassportMilestoneDef[] = [
  {
    id: 'world_stamp_1',
    requiredStamps: 1,
    title: '首站打卡礼',
    coins: 40,
    starTokens: 5,
    universalTickets: 0,
    shortReward: '40币+5果徽',
  },
  {
    id: 'world_stamp_3',
    requiredStamps: 3,
    title: '亚洲食神礼',
    coins: 60,
    starTokens: 12,
    universalTickets: 0,
    shortReward: '60币+12果徽',
  },
  {
    id: 'world_stamp_5',
    requiredStamps: 5,
    title: '五国大满贯',
    coins: 100,
    starTokens: 25,
    universalTickets: 1,
    shortReward: '100币+25果徽+1券',
  },
];

export function getWorldCountryDef(id: WorldCountryId): WorldCountryDef {
  return WORLD_COUNTRY_MAP[id];
}

export function getWorldCountryAssetPaths(countryId: WorldCountryId): string[] {
  const country = WORLD_COUNTRY_MAP[countryId];
  const paths: string[] = [
    country.potAsset,
    country.bgAsset,
    country.pinAsset,
    ...country.dishes.map((d) => d.asset),
  ];
  if (country.flavorMechanic === 'cheese_lid') {
    paths.push(WORLD_FOOD_PROP_CHEESE_LID);
  } else if (country.flavorMechanic === 'steam_cloud') {
    paths.push(WORLD_FOOD_PROP_STEAM_CLOUD);
  }
  return paths;
}

export function getWorldMapPreloadPaths(): string[] {
  return [
    WORLD_FOOD_MAP_BG_PATH,
    WORLD_FOOD_PROP_PAPER_PLANE,
    WORLD_FOOD_PROP_WAX_SEAL,
    WORLD_FOOD_PROP_MAP_BANNER,
    WORLD_FOOD_PROP_BOARDING_PASS,
    ...WORLD_FOOD_COUNTRIES.map((c) => c.pinAsset),
  ];
}
