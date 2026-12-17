import type { BowlPaceTag } from '@/config/economy';
import type { FruitId } from '@/config/fruits';
import type { BowlRimKey, BowlSoupKey } from '@/config/bowlSkins';
import type { BowlThemeKey } from '@/config/bowlThemes';
import type { BowlContainerShape } from '@/game/BowlContainerGeometry';

export interface BowlLevelDef {
  /** 关卡序号（从 1 起，与 UI「第 N 关」一致） */
  levelNumber: number;
  displayName: string;
  /** 关卡节奏定位：普通 / 难关(高赏金) / 爽快解压(4盘齐开) / 章节Boss(高赏金) */
  paceTag?: BowlPaceTag;
  /** 本关出现的可下单食材种类 */
  fruitIds: FruitId[];
  /** 每种可下单食材在碗内出现的个数 */
  copiesPerFruit: number;
  /** 每个订单需要的个数 */
  orderTarget: number;
  /** 底部暂存槽位数 */
  bufferSize: number;
  /** 冰块障碍件数：不进订单，但会占碗与暂存压力 */
  iceCount?: number;
  /**
   * 冻果件数：从本关订单库存中挑 N 颗盖上冰块。
   * 点击进入暂存槽后开始解冻（完成订单可加速破冰）；解冻后按普通水果交付。
   */
  frozenCount?: number;
  /** 开局浮在上层、可点击的物品上限；其余先藏在下层，随订单推进冒泡浮出 */
  initialVisibleCount?: number;
  /** 每完成一盘订单后，从下层释放的物品数量 */
  revealPerOrderComplete?: number;
  /** 开局并行订单路数：前期 2 路，L11+ 常驻 3 路，爽快解压关直开 4 路 */
  plateLanesInitial?: 2 | 3 | 4;
  allowAddDish: boolean;
  allowRemove: boolean;
  allowShuffle: boolean;
  soupKey?: BowlSoupKey;
  bowlKey?: BowlRimKey;
  /** 玩法页主题；未配置时按关卡区间自动切换 */
  themeKey?: BowlThemeKey;
  /** 器皿几何形态（默认经典圆碗，主线 L41+ 与吃遍世界可配置方盒/鸳鸯/八角/四宫格） */
  containerShape?: BowlContainerShape;
  /** 厚奶盖云件数（L45 首发）：碗面漂浮奶盖半遮食材，点一下“啵唧”撇开，任意交单自动吹散 1 朵 */
  creamLidCount?: number;
  /** 糖葫芦双拼串对数（L65 首发）：竹签串联两颗食材，点一颗两颗同时入碟 */
  linkedPairCount?: number;
}

const allTools = { allowAddDish: true, allowRemove: true, allowShuffle: true } as const;

/**
 * 每关新解锁的食材（共 40 组，与 40 关一一对应）。
 * 关卡通关弹窗的「下一关解锁」及图鉴解锁均严格对齐该表。
 */
const UNLOCK_GROUPS = [
  ['blueberry', 'lemon', 'orange', 'strawberry'],
  ['apple', 'banana', 'grape', 'kiwi'],
  ['cucumber', 'peach', 'pineapple', 'watermelon'],
  ['mango', 'cherry', 'cherry_tomato'],
  ['grape_green', 'lime', 'mandarin'],
  ['cantaloupe', 'honeydew', 'young_coconut'],
  ['lychee', 'longan'],
  ['dried_longan', 'bayberry'],
  ['blackberry', 'cranberry'],
  ['raspberry', 'mulberry'],
  ['passionfruit', 'grapefruit'],
  ['kumquat', 'starfruit'],
  ['plum', 'nectarine'],
  ['persimmon', 'almond_slice'],
  ['peanut', 'walnut_piece'],
  ['chestnut', 'oat_flake'],
  ['red_date', 'sour_plum', 'mint'],
  ['blackcurrant', 'gooseberry', 'osmanthus'],
  ['basil_seed', 'crystal_jelly'],
  ['lotus_root', 'water_chestnut', 'radish_heart'],
  ['black_rice', 'red_bean'],
  ['foxnut', 'lotus_seed'],
  ['lily_bulb', 'snow_fungus', 'peach_gum'],
  ['boba_pearl', 'pudding_cube', 'mini_mochi'],
  ['chocolate_chip', 'cookie_crumb', 'marshmallow'],
  ['pumpkin_cube', 'sweet_potato', 'durian'],
  ['coconut_jelly', 'sago'],
  ['grass_jelly', 'taro_ball', 'taro_dice'],
  ['pop_boba'],
  ['dragonfruit'],
  ['mangosteen', 'pear'],
  ['avocado'],
  ['pomegranate'],
  ['yangjiaomi_melon', 'hawthorn'],
  ['wax_apple'],
  ['emblic'],
  ['guava'],
  ['papaya'],
  ['fig'],
  ['apricot'],
  // 第 9 章（L41–L45）方盒初雪篇：珍稀鲜果首发
  ['white_strawberry', 'blood_orange'],
  ['golden_kiwi'],
  [],
  ['rambutan'],
  [],
  // 第 10 章（L46–L50）珍果秘境篇
  ['sugar_apple'],
  [],
  ['yellow_dragonfruit'],
  [],
  ['finger_lime'],
  // 第 11 章（L51–L55）晶露盛筵篇
  ['black_plum'],
  [],
  ['shine_muscat'],
  [],
  ['jabuticaba'],
  // 第 12 章（L56–L60）鸳鸯甜品屋：甜品烘焙系列首发
  ['macaron', 'strawberry_daifuku'],
  [],
  ['glazed_donut'],
  [],
  ['creme_brulee'],
  // 第 13 章（L61–L65）烘焙茶歇篇
  ['belgian_waffle'],
  [],
  ['matcha_roll'],
  ['mango_crepe'],
  [],
  // 第 14 章（L66–L70）双拼狂想终章
  ['bear_cookie'],
  [],
  ['taiyaki'],
  [],
  ['dorayaki'],
] as const satisfies readonly (readonly FruitId[])[];

/** 图鉴只展示关卡体系内真正可获得的食材，避免通关后仍出现永远无法解锁的占位。 */
export const BOWL_UNLOCKABLE_FRUIT_IDS = Array.from(new Set<FruitId>(UNLOCK_GROUPS.flat()));

/** 高饱和度、轮廓鲜明的色彩主力水果：优先回填进碗，避免中后期全是灰褐色小料导致汤面显脏 */
const VIBRANT_ANCHOR_FRUITS: readonly FruitId[] = [
  'strawberry',
  'lemon',
  'blueberry',
  'kiwi',
  'orange',
  'watermelon',
  'pineapple',
  'mango',
  'cherry',
  'peach',
  'grape_green',
  'lime',
  'passionfruit',
  'grapefruit',
  'starfruit',
  'bayberry',
  'cranberry',
  'plum',
  'persimmon',
  'dragonfruit',
  'pomegranate',
  'mangosteen',
  'avocado',
  'guava',
  'papaya',
  'wax_apple',
  // L41–L70 珍稀鲜果与烘焙甜品全系进入高饱和主力池
  'white_strawberry',
  'blood_orange',
  'golden_kiwi',
  'rambutan',
  'sugar_apple',
  'yellow_dragonfruit',
  'finger_lime',
  'black_plum',
  'shine_muscat',
  'jabuticaba',
  'macaron',
  'strawberry_daifuku',
  'glazed_donut',
  'creme_brulee',
  'belgian_waffle',
  'matcha_roll',
  'mango_crepe',
  'bear_cookie',
  'taiyaki',
  'dorayaki',
];

/** L41–L70 新章节主打食材池（确保新章节每碗都浓郁呈现珍果/烘焙新品，而非混回老果盘） */
const EXPANSION_FEATURED_FRUITS: readonly FruitId[] = [
  'white_strawberry',
  'blood_orange',
  'golden_kiwi',
  'rambutan',
  'sugar_apple',
  'yellow_dragonfruit',
  'finger_lime',
  'black_plum',
  'shine_muscat',
  'jabuticaba',
  'macaron',
  'strawberry_daifuku',
  'glazed_donut',
  'creme_brulee',
  'belgian_waffle',
  'matcha_roll',
  'mango_crepe',
  'bear_cookie',
  'taiyaki',
  'dorayaki',
];

/** 灰褐/米白低饱和小料集合：非本关/上关新解锁时限制同场数量，保持汤面清爽诱人 */
const MUTED_TOPPING_SET = new Set<FruitId>([
  'dried_longan',
  'almond_slice',
  'peanut',
  'walnut_piece',
  'chestnut',
  'oat_flake',
  'basil_seed',
  'lotus_root',
  'water_chestnut',
  'black_rice',
  'red_bean',
  'foxnut',
  'lotus_seed',
  'lily_bulb',
  'snow_fungus',
  'cookie_crumb',
  'sago',
  'grass_jelly',
  'taro_dice',
]);

function uniqueFruitIds(ids: readonly FruitId[]): FruitId[] {
  return Array.from(new Set<FruitId>(ids));
}

/** 主角大果池（Tier 1 巨无霸大块水果，确保第 3 关起每碗都有鲜明的大果视觉主角） */
const HERO_LARGE_FRUITS: readonly FruitId[] = [
  'watermelon',
  'pineapple',
  'mango',
  'cantaloupe',
  'honeydew',
  'young_coconut',
  'durian',
  'dragonfruit',
  'papaya',
  'grapefruit',
  'yangjiaomi_melon',
  'yellow_dragonfruit',
  'belgian_waffle',
  'taiyaki',
  'dorayaki',
  'shine_muscat',
  'blood_orange',
];

/** 精致鲜亮小果池（Tier 4 娇俏浆果，和大果形成大/中/小层次节奏） */
const PETITE_BRIGHT_FRUITS: readonly FruitId[] = [
  'strawberry',
  'blueberry',
  'cherry',
  'cherry_tomato',
  'grape',
  'grape_green',
  'lychee',
  'bayberry',
  'blackberry',
  'cranberry',
  'raspberry',
  'kumquat',
  'hawthorn',
  'white_strawberry',
  'macaron',
  'jabuticaba',
  'bear_cookie',
  'finger_lime',
];

/** 同场视觉易混淆食材对（回填非本关受保护食材时自动避开冲突，降低误点挫败） */
const CONFUSING_FRUIT_PAIRS: ReadonlyArray<readonly [FruitId, FruitId]> = [
  ['lemon', 'lime'],
  ['cantaloupe', 'honeydew'],
  ['blackberry', 'mulberry'],
  ['bayberry', 'raspberry'],
  ['blackcurrant', 'blueberry'],
  ['almond_slice', 'peanut'],
  ['lotus_seed', 'foxnut'],
  ['boba_pearl', 'chocolate_chip'],
  ['taro_ball', 'taro_dice'],
  ['coconut_jelly', 'taro_dice'],
  ['cucumber', 'yangjiaomi_melon'],
  ['apple', 'hawthorn'],
  ['orange', 'mandarin'],
  ['black_rice', 'blackberry'],
  ['white_strawberry', 'strawberry'],
  ['blood_orange', 'orange'],
  ['golden_kiwi', 'kiwi'],
  ['shine_muscat', 'grape_green'],
  ['black_plum', 'plum'],
  ['jabuticaba', 'blueberry'],
  ['yellow_dragonfruit', 'dragonfruit'],
  ['finger_lime', 'lime'],
];

const HERO_LARGE_SET = new Set<FruitId>(HERO_LARGE_FRUITS);
const PETITE_BRIGHT_SET = new Set<FruitId>(PETITE_BRIGHT_FRUITS);

function hasConfusingConflict(candidate: FruitId, selected: ReadonlySet<FruitId>): boolean {
  for (const [a, b] of CONFUSING_FRUIT_PAIRS) {
    if ((candidate === a && selected.has(b)) || (candidate === b && selected.has(a))) {
      return true;
    }
  }
  return false;
}

/**
 * 为第 levelNumber 关挑选恰好 targetTypes 种食材（全 40 关统一视觉与体验标准）：
 * 1. 优先 100% 锁定本关新解锁组 UNLOCK_GROUPS[idx]（绝不截断！修复旧版 L3 漏掉西瓜/菠萝缺陷）；
 * 2. 其次延续上一关新解锁组 UNLOCK_GROUPS[idx-1]（仅在不与已选产生混淆冲突且留出主角大果配额时纳入）；
 * 3. L3 起强制保底 >=2~3 种 Tier 1 主角大果 + >=2 种鲜亮小果，让每一关都有饱满的大/中/小视觉节奏；
 * 4. 其余空位优先从高饱和鲜果池按关卡轮换补齐，严格拦截易混淆食材同场并限制灰褐小料数量。
 */
function buildCuratedLevelFruits(levelNumber: number, targetTypes: number): FruitId[] {
  const idx = Math.max(0, Math.min(levelNumber - 1, UNLOCK_GROUPS.length - 1));
  const unlockedSoFar = uniqueFruitIds(UNLOCK_GROUPS.slice(0, idx + 1).flat());
  if (unlockedSoFar.length <= targetTypes) {
    return unlockedSoFar;
  }

  const unlockedSet = new Set<FruitId>(unlockedSoFar);
  const selected = new Set<FruitId>();

  // 1. 100% 优先放入本关新解锁组（绝不被截断）
  for (const id of UNLOCK_GROUPS[idx]!) {
    if (selected.size < targetTypes) {
      selected.add(id);
    }
  }

  // 1b. L41+ 扩展章节优先纳入已解锁的新珍果 / 甜品烘焙主角，让新章节每一关视觉焕然一新
  if (levelNumber >= 41) {
    const unlockedExp = EXPANSION_FEATURED_FRUITS.filter((id) => unlockedSet.has(id) && !selected.has(id));
    // L56+ 甜品章节优先展示已解锁的烘焙甜品，让甜品屋氛围一眼拉满
    const orderedExp = levelNumber >= 56
      ? [...unlockedExp.slice().reverse()]
      : unlockedExp;
    const expQuota = Math.min(orderedExp.length, levelNumber >= 56 ? 9 : 7);
    let addedExp = 0;
    for (const id of orderedExp) {
      if (selected.size >= targetTypes || addedExp >= expQuota) {
        break;
      }
      if (hasConfusingConflict(id, selected)) {
        continue;
      }
      selected.add(id);
      addedExp += 1;
    }
  }

  // 2. L3 起保底补足主角大果（B >= 2，10 种以上保底 B >= 3）与鲜亮小果（S >= 2），保证大/中/小层次
  const countIn = (setRef: ReadonlySet<FruitId>): number => {
    let n = 0;
    for (const id of selected) {
      if (setRef.has(id)) n += 1;
    }
    return n;
  };

  if (levelNumber >= 3) {
    const targetHeroLarge = targetTypes >= 10 ? 3 : 2;
    const heroOff = (levelNumber * 3) % HERO_LARGE_FRUITS.length;
    const rotatedHero = [
      ...HERO_LARGE_FRUITS.slice(heroOff),
      ...HERO_LARGE_FRUITS.slice(0, heroOff),
    ].filter((id) => unlockedSet.has(id) && !selected.has(id));
    for (const id of rotatedHero) {
      if (selected.size >= targetTypes || countIn(HERO_LARGE_SET) >= targetHeroLarge) {
        break;
      }
      if (hasConfusingConflict(id, selected)) {
        continue;
      }
      selected.add(id);
    }

    const targetPetite = 2;
    const petiteOff = (levelNumber * 5) % PETITE_BRIGHT_FRUITS.length;
    const rotatedPetite = [
      ...PETITE_BRIGHT_FRUITS.slice(petiteOff),
      ...PETITE_BRIGHT_FRUITS.slice(0, petiteOff),
    ].filter((id) => unlockedSet.has(id) && !selected.has(id));
    for (const id of rotatedPetite) {
      if (selected.size >= targetTypes || countIn(PETITE_BRIGHT_SET) >= targetPetite) {
        break;
      }
      if (hasConfusingConflict(id, selected)) {
        continue;
      }
      selected.add(id);
    }
  }

  // 3. 保留上一关新解锁组（避开混淆冲突，且当本关已含 >=2 种灰褐小料时不再叠加灰褐小料）
  if (idx >= 2) {
    for (const id of UNLOCK_GROUPS[idx - 1]!) {
      if (selected.size >= targetTypes) {
        break;
      }
      if (selected.has(id) || hasConfusingConflict(id, selected)) {
        continue;
      }
      if (MUTED_TOPPING_SET.has(id) && countIn(MUTED_TOPPING_SET) >= 2) {
        continue;
      }
      selected.add(id);
    }
  }

  // 4. 用高饱和主力鲜果轮换补齐，严格避开混淆对
  const offset = (levelNumber * 3) % VIBRANT_ANCHOR_FRUITS.length;
  const rotatedVibrant = [
    ...VIBRANT_ANCHOR_FRUITS.slice(offset),
    ...VIBRANT_ANCHOR_FRUITS.slice(0, offset),
  ].filter((id) => unlockedSet.has(id) && !selected.has(id));

  for (const id of rotatedVibrant) {
    if (selected.size >= targetTypes) {
      break;
    }
    if (hasConfusingConflict(id, selected)) {
      continue;
    }
    selected.add(id);
  }

  // 5. 仍不足时从近期已解锁池向前补齐，严格控制灰褐小料数量且避开混淆对
  let extraMutedCount = 0;
  for (let i = unlockedSoFar.length - 1; i >= 0 && selected.size < targetTypes; i -= 1) {
    const id = unlockedSoFar[i]!;
    if (selected.has(id) || hasConfusingConflict(id, selected)) {
      continue;
    }
    if (MUTED_TOPPING_SET.has(id)) {
      if (extraMutedCount >= 1) {
        continue;
      }
      extraMutedCount += 1;
    }
    selected.add(id);
  }

  // 6. 极端兜底：允许放宽混淆限制补满目标种类数（仍优先鲜果）
  for (const id of rotatedVibrant) {
    if (selected.size >= targetTypes) {
      break;
    }
    selected.add(id);
  }
  for (let i = unlockedSoFar.length - 1; i >= 0 && selected.size < targetTypes; i -= 1) {
    selected.add(unlockedSoFar[i]!);
  }

  return unlockedSoFar.filter((id) => selected.has(id));
}

interface LevelBlueprint {
  name: string;
  paceTag: BowlPaceTag;
  types: number;
  copies: 3 | 6;
  lanes: 2 | 3 | 4;
  ice: number;
  frozen: number;
  visible: number;
  reveal: number;
  containerShape?: BowlContainerShape;
  creamLids?: number;
  linkedPairs?: number;
}

/**
 * 40 关锯齿形（Sawtooth）节奏蓝图（v9 P0 调优版）：
 * - 彻底砍掉 200~320 颗的疲劳膀胱局，全线单局控制在 4 ~ 42 单（单局黄金时长 60s ~ 150s）；
 * - 每 5 关构成「普通 → 进阶 → 难关(2盘策略卡点+双倍赏金) → 爽快解压关(4盘全开爽消) → 章节Boss」呼吸波；
 * - L11 起普通/进阶/Boss 常驻开放 3 路订单盘，显著提高中后期汤面有效命中率。
 */
const LEVEL_BLUEPRINTS: readonly LevelBlueprint[] = [
  // 第 1 章（L1-L5）：上手(L1) → 四盘甜头(L2) → 2盘落差+冰块(L3) → 首个策略卡点+冻果(L4 Hard) → 章节 Boss(L5)
  { name: '第1关 酸奶初醒', paceTag: 'normal', types: 4, copies: 3, lanes: 2, ice: 0, frozen: 0, visible: 12, reveal: 4 },
  { name: '第2关 鲜果开张', paceTag: 'relief', types: 6, copies: 6, lanes: 4, ice: 0, frozen: 0, visible: 36, reveal: 6 },
  { name: '第3关 热带开席', paceTag: 'normal', types: 6, copies: 6, lanes: 2, ice: 2, frozen: 0, visible: 36, reveal: 6 },
  { name: '第4关 星果长廊', paceTag: 'hard', types: 8, copies: 6, lanes: 2, ice: 3, frozen: 1, visible: 44, reveal: 6 },
  { name: '第5关 薄冰试饮', paceTag: 'boss', types: 9, copies: 6, lanes: 2, ice: 4, frozen: 2, visible: 48, reveal: 6 },

  // 第 2 章（L6-L10）：锯齿泄压回血(L6 4盘爽消) → 正常升温(L7) → 难关高峰(L8) → 爽消(L9) → 章节 Boss(L10)
  { name: '第6关 坚果蜜语', paceTag: 'relief', types: 8, copies: 6, lanes: 4, ice: 1, frozen: 0, visible: 48, reveal: 7 },
  { name: '第7关 暖盅小宴', paceTag: 'normal', types: 9, copies: 6, lanes: 2, ice: 3, frozen: 1, visible: 52, reveal: 6 },
  { name: '第8关 满席小酌', paceTag: 'hard', types: 11, copies: 6, lanes: 2, ice: 5, frozen: 3, visible: 58, reveal: 6 },
  { name: '第9关 甜脆交锋', paceTag: 'relief', types: 9, copies: 6, lanes: 4, ice: 1, frozen: 0, visible: 54, reveal: 7 },
  { name: '第10关 深汤追单', paceTag: 'boss', types: 11, copies: 6, lanes: 3, ice: 5, frozen: 3, visible: 58, reveal: 6 },

  // 第 3 章（L11-L15）：正式进入 3 路订单盘时代
  { name: '第11关 鲜果巡礼', paceTag: 'normal', types: 11, copies: 6, lanes: 3, ice: 4, frozen: 2, visible: 58, reveal: 6 },
  { name: '第12关 果香续宴', paceTag: 'normal', types: 12, copies: 6, lanes: 3, ice: 5, frozen: 3, visible: 60, reveal: 6 },
  { name: '第13关 东方蜜径', paceTag: 'hard', types: 13, copies: 6, lanes: 2, ice: 6, frozen: 4, visible: 62, reveal: 6 },
  { name: '第14关 缤纷拼盘', paceTag: 'relief', types: 10, copies: 6, lanes: 4, ice: 2, frozen: 1, visible: 56, reveal: 8 },
  { name: '第15关 百味协奏', paceTag: 'boss', types: 13, copies: 6, lanes: 3, ice: 6, frozen: 4, visible: 62, reveal: 7 },

  // 第 4 章（L16-L20）：茶寮清露与花果新篇（中后期冰块控制在 1~6 块清爽区间，避免冰墙遮挡大中小水果层次）
  { name: '第16关 十五星上席', paceTag: 'normal', types: 13, copies: 6, lanes: 3, ice: 3, frozen: 3, visible: 52, reveal: 7 },
  { name: '第17关 十五星收束', paceTag: 'normal', types: 14, copies: 6, lanes: 3, ice: 4, frozen: 4, visible: 54, reveal: 7 },
  { name: '第18关 杂味圆舞', paceTag: 'hard', types: 15, copies: 6, lanes: 2, ice: 5, frozen: 5, visible: 56, reveal: 7 },
  { name: '第19关 薄冰试炼', paceTag: 'relief', types: 12, copies: 6, lanes: 4, ice: 1, frozen: 1, visible: 52, reveal: 8 },
  { name: '第20关 四味重奏', paceTag: 'boss', types: 15, copies: 6, lanes: 3, ice: 5, frozen: 5, visible: 56, reveal: 7 },

  // 第 5 章（L21-L25）：滋补甜品精选
  { name: '第21关 果阵初章', paceTag: 'normal', types: 15, copies: 6, lanes: 3, ice: 4, frozen: 4, visible: 56, reveal: 7 },
  { name: '第22关 果阵回环', paceTag: 'normal', types: 16, copies: 6, lanes: 3, ice: 4, frozen: 5, visible: 58, reveal: 7 },
  { name: '第23关 滋补雅集', paceTag: 'hard', types: 17, copies: 6, lanes: 2, ice: 5, frozen: 6, visible: 60, reveal: 7 },
  { name: '第24关 小料满仓', paceTag: 'relief', types: 13, copies: 6, lanes: 4, ice: 2, frozen: 2, visible: 54, reveal: 8 },
  { name: '第25关 重味温习', paceTag: 'boss', types: 17, copies: 6, lanes: 3, ice: 5, frozen: 6, visible: 60, reveal: 8 },

  // 第 6 章（L26-L30）：浓醇可可与星空终宴
  { name: '第26关 果阵再开', paceTag: 'normal', types: 16, copies: 6, lanes: 3, ice: 4, frozen: 5, visible: 58, reveal: 8 },
  { name: '第27关 滋补再炖', paceTag: 'normal', types: 17, copies: 6, lanes: 3, ice: 4, frozen: 5, visible: 60, reveal: 8 },
  { name: '第28关 小料再添', paceTag: 'hard', types: 18, copies: 6, lanes: 2, ice: 5, frozen: 6, visible: 62, reveal: 8 },
  { name: '第29关 廿星连珠', paceTag: 'relief', types: 14, copies: 6, lanes: 4, ice: 2, frozen: 2, visible: 56, reveal: 9 },
  { name: '第30关 廿四终宴', paceTag: 'boss', types: 18, copies: 6, lanes: 3, ice: 5, frozen: 6, visible: 62, reveal: 8 },

  // 第 7 章（L31-L35）：奇珍鲜果回归
  { name: '第31关 紫冠初席', paceTag: 'normal', types: 17, copies: 6, lanes: 3, ice: 4, frozen: 5, visible: 60, reveal: 8 },
  { name: '第32关 油绿奶香', paceTag: 'normal', types: 18, copies: 6, lanes: 3, ice: 4, frozen: 6, visible: 62, reveal: 8 },
  { name: '第33关 红宝石雨', paceTag: 'hard', types: 19, copies: 6, lanes: 2, ice: 6, frozen: 7, visible: 64, reveal: 8 },
  { name: '第34关 蜜瓜弯月', paceTag: 'relief', types: 15, copies: 6, lanes: 4, ice: 2, frozen: 2, visible: 58, reveal: 9 },
  { name: '第35关 莲雾粉雾', paceTag: 'boss', types: 19, copies: 6, lanes: 3, ice: 6, frozen: 7, visible: 64, reveal: 9 },

  // 第 8 章（L36-L40）：热带盛筵收官
  { name: '第36关 回甘青果', paceTag: 'normal', types: 18, copies: 6, lanes: 3, ice: 4, frozen: 6, visible: 62, reveal: 9 },
  { name: '第37关 芭乐餐车', paceTag: 'normal', types: 19, copies: 6, lanes: 3, ice: 4, frozen: 7, visible: 64, reveal: 9 },
  { name: '第38关 木瓜暖盅', paceTag: 'hard', types: 20, copies: 6, lanes: 2, ice: 6, frozen: 8, visible: 66, reveal: 9 },
  { name: '第39关 无花蜜宴', paceTag: 'relief', types: 16, copies: 6, lanes: 4, ice: 2, frozen: 2, visible: 60, reveal: 10 },
  { name: '第40关 杏光终宴', paceTag: 'boss', types: 21, copies: 6, lanes: 3, ice: 6, frozen: 8, visible: 68, reveal: 10 },

  // 第 9 章（L41–L45）：方盒初雪篇（L41 日式方木盒首发 + 白草莓/血橙/金心奇异果；L45 厚奶盖云首发）
  { name: '第41关 方盒初雪', paceTag: 'normal', types: 15, copies: 6, lanes: 3, ice: 2, frozen: 2, visible: 58, reveal: 8, containerShape: 'rounded_square' },
  { name: '第42关 金心果匣', paceTag: 'normal', types: 16, copies: 6, lanes: 3, ice: 3, frozen: 3, visible: 60, reveal: 8, containerShape: 'rounded_square' },
  { name: '第43关 血橙冰格', paceTag: 'hard', types: 17, copies: 6, lanes: 2, ice: 4, frozen: 5, visible: 62, reveal: 8, containerShape: 'rounded_square' },
  { name: '第44关 红毛甜盏', paceTag: 'relief', types: 14, copies: 6, lanes: 4, ice: 1, frozen: 1, visible: 56, reveal: 9, containerShape: 'circle' },
  { name: '第45关 云顶奶盖宴', paceTag: 'boss', types: 17, copies: 6, lanes: 3, ice: 3, frozen: 4, visible: 62, reveal: 9, containerShape: 'rounded_square', creamLids: 3 },

  // 第 10 章（L46–L50）：珍果秘境篇（释迦果 / 黄龙果 / 手指柠檬 + 方盒与圆碗交错 + 厚奶盖云）
  { name: '第46关 释迦雪盒', paceTag: 'normal', types: 16, copies: 6, lanes: 3, ice: 3, frozen: 3, visible: 60, reveal: 8, containerShape: 'rounded_square', creamLids: 2 },
  { name: '第47关 密林果露', paceTag: 'normal', types: 17, copies: 6, lanes: 3, ice: 3, frozen: 4, visible: 62, reveal: 8, containerShape: 'circle', creamLids: 2 },
  { name: '第48关 黄龙晶匣', paceTag: 'hard', types: 18, copies: 6, lanes: 2, ice: 4, frozen: 5, visible: 64, reveal: 8, containerShape: 'rounded_square', creamLids: 3 },
  { name: '第49关 爆珠青柠宴', paceTag: 'relief', types: 15, copies: 6, lanes: 4, ice: 1, frozen: 2, visible: 58, reveal: 9, containerShape: 'circle', creamLids: 2 },
  { name: '第50关 珍果秘境王', paceTag: 'boss', types: 18, copies: 6, lanes: 3, ice: 4, frozen: 5, visible: 64, reveal: 9, containerShape: 'rounded_square', creamLids: 3 },

  // 第 11 章（L51–L55）：晶露盛筵篇（黑布林 / 阳光玫瑰 / 嘉宝果）
  { name: '第51关 紫露方盒', paceTag: 'normal', types: 17, copies: 6, lanes: 3, ice: 3, frozen: 4, visible: 62, reveal: 9, containerShape: 'rounded_square', creamLids: 2 },
  { name: '第52关 冰霜果廊', paceTag: 'normal', types: 17, copies: 6, lanes: 3, ice: 4, frozen: 5, visible: 62, reveal: 9, containerShape: 'circle', creamLids: 3 },
  { name: '第53关 翡翠青提阵', paceTag: 'hard', types: 19, copies: 6, lanes: 2, ice: 5, frozen: 6, visible: 64, reveal: 9, containerShape: 'rounded_square', creamLids: 3 },
  { name: '第54关 晴空鲜果席', paceTag: 'relief', types: 15, copies: 6, lanes: 4, ice: 2, frozen: 2, visible: 58, reveal: 10, containerShape: 'rounded_square', creamLids: 2 },
  { name: '第55关 嘉宝晶露宴', paceTag: 'boss', types: 19, copies: 6, lanes: 3, ice: 4, frozen: 6, visible: 66, reveal: 9, containerShape: 'rounded_square', creamLids: 4 },

  // 第 12 章（L56–L60）：鸳鸯甜品屋（L56 鸳鸯双拼碗 + 甜品烘焙系列重磅首发！）
  { name: '第56关 鸳鸯甜品屋', paceTag: 'normal', types: 15, copies: 6, lanes: 3, ice: 2, frozen: 2, visible: 58, reveal: 8, containerShape: 'dual_split' },
  { name: '第57关 粉樱马卡龙', paceTag: 'normal', types: 16, copies: 6, lanes: 3, ice: 3, frozen: 3, visible: 60, reveal: 8, containerShape: 'dual_split', creamLids: 2 },
  { name: '第58关 甜甜圈双拼', paceTag: 'hard', types: 18, copies: 6, lanes: 2, ice: 4, frozen: 5, visible: 62, reveal: 8, containerShape: 'dual_split', creamLids: 2 },
  { name: '第59关 大福茶歇席', paceTag: 'relief', types: 15, copies: 6, lanes: 4, ice: 1, frozen: 1, visible: 58, reveal: 9, containerShape: 'rounded_square', creamLids: 2 },
  { name: '第60关 焦糖布蕾宴', paceTag: 'boss', types: 18, copies: 6, lanes: 3, ice: 4, frozen: 5, visible: 64, reveal: 9, containerShape: 'dual_split', creamLids: 3 },

  // 第 13 章（L61–L65）：烘焙茶歇篇（华夫饼 / 抹茶卷 / 芒果班戟；L65 糖葫芦双拼串首发！）
  { name: '第61关 蜂蜜华夫盒', paceTag: 'normal', types: 17, copies: 6, lanes: 3, ice: 3, frozen: 4, visible: 62, reveal: 9, containerShape: 'rounded_square', creamLids: 2 },
  { name: '第62关 抹茶双拼盅', paceTag: 'normal', types: 18, copies: 6, lanes: 3, ice: 3, frozen: 4, visible: 64, reveal: 9, containerShape: 'dual_split', creamLids: 2 },
  { name: '第63关 抹茶瑞士卷', paceTag: 'hard', types: 19, copies: 6, lanes: 2, ice: 5, frozen: 6, visible: 64, reveal: 9, containerShape: 'dual_split', creamLids: 3 },
  { name: '第64关 芒果班戟席', paceTag: 'relief', types: 15, copies: 6, lanes: 4, ice: 1, frozen: 2, visible: 58, reveal: 10, containerShape: 'circle', creamLids: 2 },
  { name: '第65关 糖葫芦双拼宴', paceTag: 'boss', types: 18, copies: 6, lanes: 3, ice: 3, frozen: 4, visible: 64, reveal: 9, containerShape: 'rounded_square', linkedPairs: 3 },

  // 第 14 章（L66–L70）：双拼狂想终章（小熊曲奇 / 鲷鱼烧 / 铜锣烧，方盒+鸳鸯+奶盖+双拼串集大成！）
  { name: '第66关 小熊曲奇盒', paceTag: 'normal', types: 18, copies: 6, lanes: 3, ice: 3, frozen: 4, visible: 64, reveal: 9, containerShape: 'rounded_square', linkedPairs: 2, creamLids: 2 },
  { name: '第67关 抹茶粉莓拼', paceTag: 'normal', types: 18, copies: 6, lanes: 3, ice: 4, frozen: 5, visible: 64, reveal: 9, containerShape: 'dual_split', linkedPairs: 2, creamLids: 2 },
  { name: '第68关 鲷鱼烧挑战', paceTag: 'hard', types: 20, copies: 6, lanes: 2, ice: 5, frozen: 6, visible: 66, reveal: 9, containerShape: 'dual_split', linkedPairs: 3, creamLids: 3 },
  { name: '第69关 甜品狂欢夜', paceTag: 'relief', types: 16, copies: 6, lanes: 4, ice: 2, frozen: 2, visible: 60, reveal: 10, containerShape: 'rounded_square', linkedPairs: 3 },
  { name: '第70关 皇家双拼终宴', paceTag: 'boss', types: 21, copies: 6, lanes: 3, ice: 4, frozen: 6, visible: 68, reveal: 10, containerShape: 'dual_split', linkedPairs: 3, creamLids: 3 },
];

export const BOWL_LEVELS: BowlLevelDef[] = LEVEL_BLUEPRINTS.map((bp, idx) => {
  const levelNumber = idx + 1;
  return {
    levelNumber,
    displayName: bp.name,
    paceTag: bp.paceTag,
    fruitIds: buildCuratedLevelFruits(levelNumber, bp.types),
    copiesPerFruit: bp.copies,
    orderTarget: 3,
    bufferSize: 5,
    iceCount: bp.ice > 0 ? bp.ice : undefined,
    frozenCount: bp.frozen > 0 ? bp.frozen : undefined,
    initialVisibleCount: bp.visible,
    revealPerOrderComplete: bp.reveal,
    plateLanesInitial: bp.lanes,
    containerShape: bp.containerShape,
    creamLidCount: bp.creamLids && bp.creamLids > 0 ? bp.creamLids : undefined,
    linkedPairCount: bp.linkedPairs && bp.linkedPairs > 0 ? bp.linkedPairs : undefined,
    ...allTools,
  };
});

export const BOWL_LEVEL_COUNT = BOWL_LEVELS.length;

export function getBowlLevelDef(index: number): BowlLevelDef {
  const clamped = Math.max(0, Math.min(index, BOWL_LEVELS.length - 1));
  return BOWL_LEVELS[clamped]!;
}

/** 相对所有前序关卡新出现的食材（用于过关「解锁食材」展示；第 1 关为全部本关食材） */
export function getNewFruitsIntroducedInLevel(levelIndex: number): FruitId[] {
  const def = getBowlLevelDef(levelIndex);
  if (levelIndex <= 0) {
    return def.fruitIds.slice();
  }
  const seen = new Set<FruitId>();
  for (let i = 0; i < levelIndex; i += 1) {
    for (const id of getBowlLevelDef(i).fruitIds) {
      seen.add(id);
    }
  }
  return def.fruitIds.filter((id) => !seen.has(id));
}
