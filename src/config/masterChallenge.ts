import { BOWL_LEVEL_COUNT, BOWL_UNLOCKABLE_FRUIT_IDS, type BowlLevelDef } from '@/config/bowlLevels';
import { BOWL_RIM_KEYS, BOWL_SOUP_KEYS, type BowlRimKey, type BowlSoupKey } from '@/config/bowlSkins';
import { BOWL_THEME_KEYS, type BowlThemeKey } from '@/config/bowlThemes';
import { MASTER_TOUR_STATE_KEY } from '@/config/CloudConfig';
import type { BowlPaceTag } from '@/config/economy';
import type { FruitId } from '@/config/fruits';
import { PersistService } from '@/core/PersistService';
import { getMaxUnlockedBowlBadgeLevelNumber } from '@/game/BowlProgress';

export type MasterAffixId =
  | 'four_plates_feast'
  | 'frost_storm'
  | 'vibrant_rush'
  | 'chilled_six_tray'
  | 'golden_festival';

export interface MasterAffixDef {
  readonly id: MasterAffixId;
  readonly name: string;
  readonly desc: string;
  readonly paceTag: BowlPaceTag;
  readonly fruitCount: number;
  readonly copiesPerFruit: number;
  readonly bufferSize: 5 | 6;
  readonly plateLanesInitial: 3 | 4;
  readonly iceCount: number;
  readonly frozenCount: number;
  readonly initialVisibleCount: number;
  readonly revealPerOrderComplete: number;
  readonly vibrantOnly?: boolean;
  readonly bonusCoins: number;
}

export interface MasterChallengeLevelDef extends BowlLevelDef {
  readonly isMasterChallenge: true;
  readonly masterStage: number;
  readonly affixId: MasterAffixId;
  readonly affixName: string;
  readonly affixDesc: string;
  readonly affixBonusCoins: number;
}

const MASTER_VIBRANT_FRUITS: readonly FruitId[] = [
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
  'apricot',
  // L41–L70 珍稀鲜果与烘焙甜品全系加入大师巡回池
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

const MASTER_AFFIX_CYCLE: readonly MasterAffixDef[] = [
  {
    id: 'four_plates_feast',
    name: '缤纷四盘',
    desc: '开局直开4路餐盘，爽快连消',
    paceTag: 'relief',
    fruitCount: 15,
    copiesPerFruit: 6,
    bufferSize: 5,
    plateLanesInitial: 4,
    iceCount: 3,
    frozenCount: 3,
    initialVisibleCount: 34,
    revealPerOrderComplete: 4,
    bonusCoins: 12,
  },
  {
    id: 'frost_storm',
    name: '急冻破冰',
    desc: '冻果增多，连成订单加速破冰',
    paceTag: 'hard',
    fruitCount: 16,
    copiesPerFruit: 6,
    bufferSize: 5,
    plateLanesInitial: 3,
    iceCount: 4,
    frozenCount: 7,
    initialVisibleCount: 32,
    revealPerOrderComplete: 3,
    bonusCoins: 18,
  },
  {
    id: 'vibrant_rush',
    name: '鲜果疾风',
    desc: '纯高饱和鲜果入碗，手速冲刺',
    paceTag: 'normal',
    fruitCount: 14,
    copiesPerFruit: 6,
    bufferSize: 5,
    plateLanesInitial: 3,
    iceCount: 5,
    frozenCount: 2,
    initialVisibleCount: 34,
    revealPerOrderComplete: 4,
    vibrantOnly: true,
    bonusCoins: 15,
  },
  {
    id: 'chilled_six_tray',
    name: '冰镇满席',
    desc: '冰块加倍，特批扩容至6格暂存槽',
    paceTag: 'hard',
    fruitCount: 17,
    copiesPerFruit: 6,
    bufferSize: 6,
    plateLanesInitial: 3,
    iceCount: 5,
    frozenCount: 4,
    initialVisibleCount: 34,
    revealPerOrderComplete: 3,
    bonusCoins: 20,
  },
  {
    id: 'golden_festival',
    name: '黄金盛典',
    desc: '4盘齐开+6格暂存，通关享盛典重赏',
    paceTag: 'boss',
    fruitCount: 18,
    copiesPerFruit: 6,
    bufferSize: 6,
    plateLanesInitial: 4,
    iceCount: 5,
    frozenCount: 5,
    initialVisibleCount: 36,
    revealPerOrderComplete: 4,
    bonusCoins: 35,
  },
];

interface MasterTourPersisted {
  currentStage: number;
  totalClears: number;
}

function readPersisted(): MasterTourPersisted {
  const raw = PersistService.readJSON<Partial<MasterTourPersisted>>(MASTER_TOUR_STATE_KEY) || {};
  const stage = Number(raw.currentStage);
  const clears = Number(raw.totalClears);
  return {
    currentStage: Number.isFinite(stage) && stage >= 1 ? Math.floor(stage) : 1,
    totalClears: Number.isFinite(clears) && clears >= 0 ? Math.floor(clears) : 0,
  };
}

let masterState: MasterTourPersisted = readPersisted();

PersistService.subscribeCloudImport(() => {
  masterState = readPersisted();
});

function writePersisted(): void {
  PersistService.writeJSON(MASTER_TOUR_STATE_KEY, masterState);
}

/** 旧版 40 关已通关老玩家常驻大师巡回快捷入口阈值（扩关后不剥夺老玩家大师巡回权益） */
export const LEGACY_MASTER_TOUR_UNLOCK_LEVEL = 40;

let pendingMasterTourOverride = false;

export function setPendingMasterTourOverride(active: boolean): void {
  pendingMasterTourOverride = active;
}

export function isPendingMasterTourOverride(): boolean {
  return pendingMasterTourOverride;
}

export function isMasterTourUnlocked(): boolean {
  return getMaxUnlockedBowlBadgeLevelNumber() >= BOWL_LEVEL_COUNT;
}

/** 已通关过 L40 或已有大师巡回通关记录的老玩家，在推进 L41–L70 期间仍可从首页快捷入口切入大师巡回 */
export function hasVeteranMasterTourShortcut(): boolean {
  if (isMasterTourUnlocked()) return false;
  return (
    getMaxUnlockedBowlBadgeLevelNumber() >= LEGACY_MASTER_TOUR_UNLOCK_LEVEL ||
    masterState.totalClears > 0
  );
}

export function getMasterTourStage(): number {
  return masterState.currentStage;
}

export function getMasterTourTotalClears(): number {
  return masterState.totalClears;
}

export function advanceMasterTourStage(): {
  clearedStage: number;
  nextStage: number;
  totalClears: number;
} {
  const clearedStage = masterState.currentStage;
  masterState = {
    currentStage: clearedStage + 1,
    totalClears: masterState.totalClears + 1,
  };
  writePersisted();
  return {
    clearedStage,
    nextStage: masterState.currentStage,
    totalClears: masterState.totalClears,
  };
}

function createSeededRng(seed: number): () => number {
  let a = (seed >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function deterministicPick<T>(pool: readonly T[], count: number, rng: () => number): T[] {
  const copy = pool.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = tmp;
  }
  return copy.slice(0, Math.min(count, copy.length));
}

const MASTER_HERO_LARGE_FRUITS: readonly FruitId[] = [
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
];

const MASTER_PETITE_BRIGHT_FRUITS: readonly FruitId[] = [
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
];

/** 经审校零冲突的大师赛（汤底 × 碗沿）高食欲搭配池 */
const MASTER_HARMONIOUS_SKIN_PAIRS: ReadonlyArray<readonly [BowlSoupKey, BowlRimKey]> = [
  ['mango_coconut', 'mint_glass'],
  ['berry_tomato', 'crystal'],
  ['pomegranate_soda', 'gold_porcelain'],
  ['mango_coconut', 'pink_ceramic'],
  ['cocoa', 'coral_shell'],
  ['taro_purple', 'honey_amber_glass'],
  ['matcha', 'star_glass'],
  ['avocado_yogurt', 'sesame_clay'],
  ['berry_tomato', 'mint_glass'],
  ['milk', 'gold_porcelain'],
];

export function getMasterChallengeDef(stageInput: number): MasterChallengeLevelDef {
  const stage = Math.max(1, Math.floor(stageInput));
  const affix = MASTER_AFFIX_CYCLE[(stage - 1) % MASTER_AFFIX_CYCLE.length]!;
  const rng = createSeededRng(stage * 2654435761 + 1013904223);

  // 统一全玩法体量标准：大师巡回赛每战保底 3 种巨无霸主角大果 + 3 种鲜亮小果，避免全同尺寸或灰暗杂料
  const heroPicked = deterministicPick(MASTER_HERO_LARGE_FRUITS, 3, rng);
  const petitePicked = deterministicPick(MASTER_PETITE_BRIGHT_FRUITS, 3, rng);
  const chosenSet = new Set<FruitId>([...heroPicked, ...petitePicked]);

  const vibrantPool = MASTER_VIBRANT_FRUITS.filter((id) => !chosenSet.has(id));
  const targetVibrantTotal = affix.vibrantOnly
    ? affix.fruitCount
    : Math.ceil(affix.fruitCount * 0.78);
  for (const id of deterministicPick(vibrantPool, Math.max(0, targetVibrantTotal - chosenSet.size), rng)) {
    chosenSet.add(id);
  }
  if (chosenSet.size < affix.fruitCount) {
    const restPool = BOWL_UNLOCKABLE_FRUIT_IDS.filter((id) => !chosenSet.has(id));
    for (const id of deterministicPick(restPool, affix.fruitCount - chosenSet.size, rng)) {
      chosenSet.add(id);
    }
  }
  const selectedFruits = Array.from(chosenSet).slice(0, affix.fruitCount);

  const themeKey: BowlThemeKey = BOWL_THEME_KEYS[(stage * 3) % BOWL_THEME_KEYS.length]!;
  const [soupKey, bowlKey] =
    MASTER_HARMONIOUS_SKIN_PAIRS[(stage - 1) % MASTER_HARMONIOUS_SKIN_PAIRS.length]!;

  // 随巡回赛深入小幅微调同种拷贝（第 15 战起盛典关单种 9 颗），始终为 3 的整数倍且单局控制在 90~135 颗以内
  const extraCopies = stage >= 15 && affix.id === 'golden_festival' ? 9 : affix.copiesPerFruit;
  const masterShapes = ['circle', 'rounded_square', 'dual_split'] as const;
  const containerShape = masterShapes[(stage - 1) % masterShapes.length]!;
  const creamLidCount = stage % 2 === 0 ? 3 : 0;
  const linkedPairCount = stage % 3 === 0 ? 3 : 0;

  return {
    isMasterChallenge: true,
    masterStage: stage,
    affixId: affix.id,
    affixName: affix.name,
    affixDesc: affix.desc,
    affixBonusCoins: affix.bonusCoins,
    levelNumber: BOWL_LEVEL_COUNT,
    displayName: `大师${stage}战·${affix.name}`,
    paceTag: affix.paceTag,
    fruitIds: selectedFruits,
    copiesPerFruit: extraCopies,
    orderTarget: 3,
    bufferSize: affix.bufferSize,
    iceCount: affix.iceCount,
    frozenCount: affix.frozenCount,
    initialVisibleCount: affix.initialVisibleCount,
    revealPerOrderComplete: affix.revealPerOrderComplete,
    plateLanesInitial: affix.plateLanesInitial,
    allowAddDish: true,
    allowRemove: true,
    allowShuffle: true,
    themeKey,
    soupKey,
    bowlKey,
    containerShape,
    creamLidCount: creamLidCount > 0 ? creamLidCount : undefined,
    linkedPairCount: linkedPairCount > 0 ? linkedPairCount : undefined,
  };
}
