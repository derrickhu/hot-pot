import { GAME_KEY } from '@/config/CloudConfig';
import { Platform } from '@/core/PlatformService';

/**
 * 新手引导完成标记仅保存在本机（不进云存储）：
 * - 仅用于决定下次进玩法是否再次显示，不需要跨端同步；
 * - 不进 CLOUD_SYNC_ALLOWLIST，避免被云端覆盖。
 */
const FIRST_LEVEL_TUTORIAL_KEY = `${GAME_KEY}_tutorial_lvl1`;
const SECOND_LEVEL_ORDER_PLATES_TUTORIAL_KEY = `${GAME_KEY}_tutorial_lvl2_order_plates`;
const BOWL_BUFFER_HINT_KEY = `${GAME_KEY}_tutorial_bowl_buffer_hint`;
const FRUIT_SLICE_TUTORIAL_KEY = `${GAME_KEY}_tutorial_fruit_slice`;
const MILK_TEA_TUTORIAL_KEY = `${GAME_KEY}_tutorial_milk_tea`;
const MILK_TEA_MERGE_HINT_KEY = `${GAME_KEY}_tutorial_milk_tea_merge_hint`;
const DAILY_LIMITED_TUTORIAL_KEY = `${GAME_KEY}_tutorial_daily_limited`;
const TRUE_FLAG = '1';

export function isFirstLevelTutorialDone(): boolean {
  return Platform.getStorageSync(FIRST_LEVEL_TUTORIAL_KEY) === TRUE_FLAG;
}

export function markFirstLevelTutorialDone(): void {
  Platform.setStorageSync(FIRST_LEVEL_TUTORIAL_KEY, TRUE_FLAG);
}

export function isSecondLevelOrderPlatesTutorialDone(): boolean {
  return Platform.getStorageSync(SECOND_LEVEL_ORDER_PLATES_TUTORIAL_KEY) === TRUE_FLAG;
}

export function markSecondLevelOrderPlatesTutorialDone(): void {
  Platform.setStorageSync(SECOND_LEVEL_ORDER_PLATES_TUTORIAL_KEY, TRUE_FLAG);
}

export function isBowlBufferHintDone(): boolean {
  return Platform.getStorageSync(BOWL_BUFFER_HINT_KEY) === TRUE_FLAG;
}

export function markBowlBufferHintDone(): void {
  Platform.setStorageSync(BOWL_BUFFER_HINT_KEY, TRUE_FLAG);
}

export function isFruitSliceTutorialDone(): boolean {
  return Platform.getStorageSync(FRUIT_SLICE_TUTORIAL_KEY) === TRUE_FLAG;
}

export function markFruitSliceTutorialDone(): void {
  Platform.setStorageSync(FRUIT_SLICE_TUTORIAL_KEY, TRUE_FLAG);
}

export function isMilkTeaTutorialDone(): boolean {
  return Platform.getStorageSync(MILK_TEA_TUTORIAL_KEY) === TRUE_FLAG;
}

export function markMilkTeaTutorialDone(): void {
  Platform.setStorageSync(MILK_TEA_TUTORIAL_KEY, TRUE_FLAG);
}

export function isMilkTeaMergeHintDone(): boolean {
  return Platform.getStorageSync(MILK_TEA_MERGE_HINT_KEY) === TRUE_FLAG;
}

export function markMilkTeaMergeHintDone(): void {
  Platform.setStorageSync(MILK_TEA_MERGE_HINT_KEY, TRUE_FLAG);
}

export function isDailyLimitedTutorialDone(): boolean {
  return Platform.getStorageSync(DAILY_LIMITED_TUTORIAL_KEY) === TRUE_FLAG;
}

export function markDailyLimitedTutorialDone(): void {
  Platform.setStorageSync(DAILY_LIMITED_TUTORIAL_KEY, TRUE_FLAG);
}

/** 调试用：清除引导标记，下次进第一关将重新显示。 */
export function resetFirstLevelTutorial(): void {
  Platform.removeStorageSync(FIRST_LEVEL_TUTORIAL_KEY);
}

/**
 * 机制说明面板「已看」标记：
 *   - ice：首次进入有冰块的关卡时弹一次
 *   - frozen：首次进入有冻果的关卡时弹一次
 * 与新手引导一样仅本机存储，不进云存储。
 */
export type MechanicIntroKind = 'ice' | 'frozen' | 'cream_lid' | 'linked_pair';

function mechanicIntroStorageKey(kind: MechanicIntroKind): string {
  return `${GAME_KEY}_intro_${kind}`;
}

export function isMechanicIntroSeen(kind: MechanicIntroKind): boolean {
  return Platform.getStorageSync(mechanicIntroStorageKey(kind)) === TRUE_FLAG;
}

export function markMechanicIntroSeen(kind: MechanicIntroKind): void {
  Platform.setStorageSync(mechanicIntroStorageKey(kind), TRUE_FLAG);
}

/** 调试用：清除某机制说明已看标记 */
export function resetMechanicIntroSeen(kind: MechanicIntroKind): void {
  Platform.removeStorageSync(mechanicIntroStorageKey(kind));
}

export const ALL_TUTORIAL_STORAGE_KEYS: readonly string[] = [
  FIRST_LEVEL_TUTORIAL_KEY,
  SECOND_LEVEL_ORDER_PLATES_TUTORIAL_KEY,
  BOWL_BUFFER_HINT_KEY,
  FRUIT_SLICE_TUTORIAL_KEY,
  MILK_TEA_TUTORIAL_KEY,
  MILK_TEA_MERGE_HINT_KEY,
  DAILY_LIMITED_TUTORIAL_KEY,
  mechanicIntroStorageKey('ice'),
  mechanicIntroStorageKey('frozen'),
  mechanicIntroStorageKey('cream_lid'),
  mechanicIntroStorageKey('linked_pair'),
];

/** GM 清档专用：重置全部本机新手与机制说明引导标记 */
export function resetAllTutorialAndIntroFlags(): void {
  for (const key of ALL_TUTORIAL_STORAGE_KEYS) {
    Platform.removeStorageSync(key);
  }
}
