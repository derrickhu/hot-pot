import {
  BOWL_RIM_KEYS,
  BOWL_RIM_UNLOCKS,
  BOWL_SOUP_KEYS,
  BOWL_SOUP_UNLOCKS,
  GACHA_BOWL_RIM_UNLOCKS,
  GACHA_BOWL_SOUP_UNLOCKS,
  getBowlRimKeyForLevel,
  getBowlSoupKeyForLevel,
  type BowlRimKey,
  type BowlSoupKey,
} from '@/config/bowlSkins';
import { BOWL_SKIN_EQUIP_KEY } from '@/config/CloudConfig';
import { PersistService } from '@/core/PersistService';
import { getMaxUnlockedBowlBadgeLevelNumber, getMaxUnlockedBowlLevelIndex } from '@/game/BowlProgress';
import { isCosmeticOwned } from '@/game/CosmeticCollectionState';

const BOWL_SKIN_STATE_KEY = BOWL_SKIN_EQUIP_KEY;

interface BowlSkinEquipState {
  soupKey: BowlSoupKey | null;
  rimKey: BowlRimKey | null;
}

const VALID_SOUPS = new Set<string>(BOWL_SOUP_KEYS);
const VALID_RIMS = new Set<string>(BOWL_RIM_KEYS);

function readState(): BowlSkinEquipState {
  const raw = PersistService.readJSON<Partial<BowlSkinEquipState>>(BOWL_SKIN_STATE_KEY);
  return {
    soupKey: typeof raw?.soupKey === 'string' && VALID_SOUPS.has(raw.soupKey) ? (raw.soupKey as BowlSoupKey) : null,
    rimKey: typeof raw?.rimKey === 'string' && VALID_RIMS.has(raw.rimKey) ? (raw.rimKey as BowlRimKey) : null,
  };
}

function writeState(next: BowlSkinEquipState): void {
  PersistService.writeJSON(BOWL_SKIN_STATE_KEY, next);
}

export function getPlayerHighestReachedLevelNumber(): number {
  return Math.max(1, getMaxUnlockedBowlLevelIndex() + 1, getMaxUnlockedBowlBadgeLevelNumber());
}

export function isBowlSoupUnlocked(key: BowlSoupKey): boolean {
  const gachaUnlock = GACHA_BOWL_SOUP_UNLOCKS.find((item) => item.key === key);
  if (gachaUnlock) {
    return isCosmeticOwned(gachaUnlock.cosmeticId);
  }
  const unlock = BOWL_SOUP_UNLOCKS.find((item) => item.key === key);
  if (!unlock) {
    return key === 'milk';
  }
  return getPlayerHighestReachedLevelNumber() >= unlock.levelNumber;
}

export function isBowlRimUnlocked(key: BowlRimKey): boolean {
  const gachaUnlock = GACHA_BOWL_RIM_UNLOCKS.find((item) => item.key === key);
  if (gachaUnlock) {
    return isCosmeticOwned(gachaUnlock.cosmeticId);
  }
  const unlock = BOWL_RIM_UNLOCKS.find((item) => item.key === key);
  if (!unlock) {
    return key === 'crystal';
  }
  return getPlayerHighestReachedLevelNumber() >= unlock.levelNumber;
}

export function getEquippedBowlSoupKey(): BowlSoupKey | null {
  const { soupKey } = readState();
  return soupKey && isBowlSoupUnlocked(soupKey) ? soupKey : null;
}

export function getEquippedBowlRimKey(): BowlRimKey | null {
  const { rimKey } = readState();
  return rimKey && isBowlRimUnlocked(rimKey) ? rimKey : null;
}

export function toggleEquippedBowlSoupKey(key: BowlSoupKey | null): BowlSoupKey | null {
  const current = readState();
  const nextSoup = key && isBowlSoupUnlocked(key) && current.soupKey !== key ? key : null;
  writeState({ ...current, soupKey: nextSoup });
  return nextSoup;
}

export function toggleEquippedBowlRimKey(key: BowlRimKey | null): BowlRimKey | null {
  const current = readState();
  const nextRim = key && isBowlRimUnlocked(key) && current.rimKey !== key ? key : null;
  writeState({ ...current, rimKey: nextRim });
  return nextRim;
}

export function resolveEffectiveBowlSoupKey(levelNumber: number, explicitKey?: BowlSoupKey): BowlSoupKey {
  const equipped = getEquippedBowlSoupKey();
  if (equipped) {
    return equipped;
  }
  return explicitKey ?? getBowlSoupKeyForLevel(levelNumber);
}

export function resolveEffectiveBowlRimKey(levelNumber: number, explicitKey?: BowlRimKey): BowlRimKey {
  const equipped = getEquippedBowlRimKey();
  if (equipped) {
    return equipped;
  }
  return explicitKey ?? getBowlRimKeyForLevel(levelNumber);
}
