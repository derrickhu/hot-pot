import type { FruitId } from '@/config/fruits';

export type FruitSliceSpecialKind = 'gold' | 'bomb' | 'ice';

export interface FruitSliceSpecialMeta {
  kind: FruitSliceSpecialKind;
  label: string;
  shortTag: string;
  glowColor: number;
  ringColor: number;
  unlockScore: number;
}

export const FRUIT_SLICE_SPECIAL_META: Record<FruitSliceSpecialKind, FruitSliceSpecialMeta> = {
  gold: {
    kind: 'gold',
    label: '鎏金果',
    shortTag: '双倍+金币',
    glowColor: 0xffd54a,
    ringColor: 0xff9d1a,
    unlockScore: 300,
  },
  bomb: {
    kind: 'bomb',
    label: '爆汁果',
    shortTag: '炸消邻果',
    glowColor: 0xff6e40,
    ringColor: 0xe63926,
    unlockScore: 600,
  },
  ice: {
    kind: 'ice',
    label: '冰爽果',
    shortTag: '刀气+2',
    glowColor: 0x6ce5ff,
    ringColor: 0x24a5e8,
    unlockScore: 1000,
  },
};

/** 5 连切自动触发底部主厨横刀「必杀月牙横斩」 */
export const FRUIT_SLICE_FEVER_CHARGE_MAX = 5;
/** 鎏金果单次消除直爆金币数与单局上限（防止刷币失衡） */
export const FRUIT_SLICE_GOLD_COINS_PER_SLICE = 2;
export const FRUIT_SLICE_GOLD_COIN_CAP_PER_ROUND = 20;

/**
 * 按当前分数阶段抽取特色鲜果（300分起逐步解锁鎏金/爆汁/冰爽，保持清晰辨识与爽点节奏）。
 */
export function rollSpecialFruitKind(score: number): FruitSliceSpecialKind | undefined {
  const pool: FruitSliceSpecialKind[] = [];
  if (score >= FRUIT_SLICE_SPECIAL_META.gold.unlockScore) {
    pool.push('gold');
  }
  if (score >= FRUIT_SLICE_SPECIAL_META.bomb.unlockScore) {
    pool.push('bomb');
  }
  if (score >= FRUIT_SLICE_SPECIAL_META.ice.unlockScore) {
    pool.push('ice');
  }
  if (pool.length === 0) {
    return undefined;
  }
  const chance = score >= 1500 ? 0.11 : score >= 600 ? 0.085 : 0.065;
  if (Math.random() > chance) {
    return undefined;
  }
  return pool[Math.floor(Math.random() * pool.length)];
}

export interface PhysicsFruitBody {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
}

export interface GapCollisionResult<T extends PhysicsFruitBody> {
  blocked: boolean;
  blockers: T[];
}

/**
 * 检查某个候选横向避让点 (probeX, probeY) 是否存在足够空隙让下落水果自然滑过。
 */
function hasPassableGapAt<T extends PhysicsFruitBody>(
  probeX: number,
  probeY: number,
  radius: number,
  minX: number,
  maxX: number,
  ignoreA: T,
  ignoreB: T,
  staticBodies: readonly T[],
): boolean {
  if (probeX < minX - 2 || probeX > maxX + 2) {
    return false;
  }
  for (let i = 0; i < staticBodies.length; i += 1) {
    const third = staticBodies[i]!;
    if (third === ignoreA || third === ignoreB) {
      continue;
    }
    const dx = probeX - third.x;
    const dy = probeY - third.y;
    // 允许圆果顺着边缘微微挤过（0.82 系数 = 视觉留有缝隙即可顺畅滑落）
    const clearance = (radius + third.radius) * 0.82;
    if (dx * dx + dy * dy < clearance * clearance) {
      return false;
    }
  }
  return true;
}

/**
 * 结合型物理碰撞解析：
 * - 若下方存在空隙（单侧肩部可绕开、或两果间距足够容身），施加自然滚落推力顺缝滑落；
 * - 若下方两果夹托或左右均被邻果封死无空隙，则真实卡住停稳，并返回阻挡者列表供反馈提示。
 */
export function resolveGapAwareFruitCollisions<T extends PhysicsFruitBody>(
  node: T,
  staticBodies: readonly T[],
  minX: number,
  maxX: number,
  bounce: number,
): GapCollisionResult<T> {
  // 第一遍：基于当前位置完整采集所有下方接触果，避免推离第一颗后漏判对称托槽的第二颗！
  const lowerContacts: Array<{ body: T; dx: number; dy: number; nx: number; ny: number; overlap: number }> = [];
  const sidePushes: Array<{ nx: number; ny: number; overlap: number }> = [];

  for (let i = 0; i < staticBodies.length; i += 1) {
    const other = staticBodies[i]!;
    if (other === node) {
      continue;
    }
    const dx = node.x - other.x;
    const dy = node.y - other.y;
    const contactDist = (node.radius + other.radius) * 0.97;
    const distSq = dx * dx + dy * dy;
    if (distSq <= 0.0001 || distSq >= contactDist * contactDist) {
      continue;
    }
    const dist = Math.sqrt(distSq);
    const overlap = Math.max(0, (node.radius + other.radius) * 0.94 - dist);
    const nx = dx / dist;
    const ny = dy / dist;

    if (node.y < other.y + other.radius * 0.25 && ny < -0.22) {
      lowerContacts.push({ body: other, dx, dy, nx, ny, overlap });
    } else if (overlap > 0) {
      sidePushes.push({ nx, ny, overlap });
    }
  }

  for (const push of sidePushes) {
    node.x = Math.max(minX, Math.min(maxX, node.x + push.nx * push.overlap));
    node.y += push.ny * push.overlap;
    node.vx += push.nx * 135;
  }

  if (lowerContacts.length === 0) {
    return { blocked: false, blockers: [] };
  }

  // 柔和分离重叠，保持在左右边界内
  let pushX = 0;
  let pushY = 0;
  for (const c of lowerContacts) {
    if (c.overlap > 0) {
      pushX += c.nx * c.overlap;
      pushY += c.ny * c.overlap;
    }
  }
  if (lowerContacts.length > 1) {
    pushX /= lowerContacts.length;
    pushY /= lowerContacts.length;
  }
  node.x = Math.max(minX, Math.min(maxX, node.x + pushX));
  node.y += pushY;

  // 1) 若同时接触到左右两颗下方水果形成托槽，判断两者净缝隙能否塞过本果
  if (lowerContacts.length >= 2) {
    let leftMost = lowerContacts[0]!.body;
    let rightMost = lowerContacts[0]!.body;
    for (let i = 1; i < lowerContacts.length; i += 1) {
      const b = lowerContacts[i]!.body;
      if (b.x < leftMost.x) leftMost = b;
      if (b.x > rightMost.x) rightMost = b;
    }
    if (leftMost !== rightMost) {
      const clearGap = (rightMost.x - rightMost.radius) - (leftMost.x + leftMost.radius);
      // 缝隙窄于果径 78% 即判定为真实夹卡，必须先移走下方阻挡果
      if (clearGap < node.radius * 1.56) {
        node.vx = 0;
        node.vy = 0;
        return { blocked: true, blockers: [leftMost, rightMost] };
      }
      // 缝隙足够宽，引导果心向缝隙中央顺滑穿过
      const gapCenterX = ((leftMost.x + leftMost.radius) + (rightMost.x - rightMost.radius)) * 0.5;
      node.vx += (gapCenterX - node.x) * 8;
      node.vy = Math.max(node.vy, 190);
      return { blocked: false, blockers: [] };
    }
  }

  // 2) 单颗下方阻挡：探测其左肩 / 右肩是否有空隙可自然滑落
  const contact = lowerContacts[0]!;
  const other = contact.body;
  const probeOffset = other.radius + node.radius * 0.92;
  const probeY = other.y - node.radius * 0.08;
  const leftOpen = hasPassableGapAt(
    other.x - probeOffset,
    probeY,
    node.radius,
    minX,
    maxX,
    node,
    other,
    staticBodies,
  );
  const rightOpen = hasPassableGapAt(
    other.x + probeOffset,
    probeY,
    node.radius,
    minX,
    maxX,
    node,
    other,
    staticBodies,
  );

  // 左右两侧都被邻果或边界封死 -> 真实卡住！
  if (!leftOpen && !rightOpen) {
    const centerBlockLimit = (node.radius + other.radius) * 0.62;
    if (Math.abs(contact.dx) <= centerBlockLimit && contact.ny <= -0.52) {
      node.vx *= 0.2;
      node.vy = -Math.abs(node.vy) * bounce;
      return { blocked: true, blockers: [other] };
    }
  }

  // 存在空隙：决定向有空隙的一侧自然肩滚滑落
  let slideDir = 0;
  if (leftOpen && rightOpen) {
    slideDir = contact.dx >= 0 ? 1 : -1;
  } else if (leftOpen) {
    // 只有左侧有空隙：只要没有严重卡在右侧盲区，顺势向左滑出
    if (contact.dx <= other.radius * 0.42) {
      slideDir = -1;
    } else {
      return { blocked: true, blockers: [other] };
    }
  } else if (rightOpen) {
    if (contact.dx >= -other.radius * 0.42) {
      slideDir = 1;
    } else {
      return { blocked: true, blockers: [other] };
    }
  }

  if (slideDir !== 0) {
    const targetSpeed = Math.max(245, Math.min(460, Math.abs(node.vx) + 190));
    node.vx = slideDir * targetSpeed;
    node.vy = Math.max(node.vy * 0.72, 165);
    return { blocked: false, blockers: [] };
  }

  node.vx *= 0.25;
  node.vy = 0;
  return { blocked: true, blockers: [other] };
}

/**
 * 静态探测：点击前即时预判这颗水果正下方是否已被无缝封死（无任何可滑出空隙）。
 * 用于当玩家点击一颗下方完全没有移动空间的水果时，给出清晰的阻挡果轻震反馈而非莫名停在原地。
 */
export function findImmediateBlockers<T extends PhysicsFruitBody>(
  node: T,
  staticBodies: readonly T[],
  minX: number,
  maxX: number,
): T[] {
  const probeY = node.y + 12;
  const nearLower: T[] = [];
  for (let i = 0; i < staticBodies.length; i += 1) {
    const other = staticBodies[i]!;
    if (other === node || other.y <= node.y + 4) {
      continue;
    }
    const dx = node.x - other.x;
    const dy = probeY - other.y;
    const hitR = (node.radius + other.radius) * 0.96;
    if (dx * dx + dy * dy < hitR * hitR) {
      nearLower.push(other);
    }
  }
  if (nearLower.length === 0) {
    return [];
  }
  // 模拟一步极短位移交由同一套空隙判定函数裁决
  const sim = { ...node, y: probeY, vx: 0, vy: 220 } as T;
  const res = resolveGapAwareFruitCollisions(sim, staticBodies, minX, maxX, 0.1);
  return res.blocked ? res.blockers : [];
}

/**
 * 软保底配对池选择：确保每次补料/洗牌时底层至少保留与当前通道顶果或底层自身可凑对的水果，
 * 不剧透任何提示位置，但彻底杜绝纯随机死局。
 */
export function pickBalancedRefillIds(
  count: number,
  activeIds: readonly FruitId[],
  pipeTopId: FruitId | null,
  existingBottomIds: readonly FruitId[],
): FruitId[] {
  if (count <= 0 || activeIds.length === 0) {
    return [];
  }
  const out: FruitId[] = [];
  for (let i = 0; i < count; i += 1) {
    out.push(activeIds[Math.floor(Math.random() * activeIds.length)]!);
  }
  // 若通道顶果在活跃池内，且底层 + 本次补料中都缺少它，则保证注入 1 颗
  if (pipeTopId && activeIds.includes(pipeTopId)) {
    const hasExisting = existingBottomIds.includes(pipeTopId);
    const hasNew = out.includes(pipeTopId);
    if (!hasExisting && !hasNew && out.length > 0) {
      out[out.length - 1] = pipeTopId;
    }
  }
  // 确保本次补料中至少包含一对同果（count >= 2 时）
  if (out.length >= 2) {
    const counts = new Map<FruitId, number>();
    let hasPair = false;
    for (const id of out) {
      const next = (counts.get(id) ?? 0) + 1;
      counts.set(id, next);
      if (next >= 2) {
        hasPair = true;
        break;
      }
    }
    if (!hasPair) {
      out[1] = out[0]!;
    }
  }
  return out;
}
