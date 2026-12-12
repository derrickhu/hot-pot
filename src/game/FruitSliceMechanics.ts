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
    glowColor: 0xffdf5c,
    ringColor: 0xffa81a,
    unlockScore: 300,
  },
  bomb: {
    kind: 'bomb',
    label: '爆汁果',
    shortTag: '炸消邻果',
    glowColor: 0xff6b3d,
    ringColor: 0xff3d2e,
    unlockScore: 600,
  },
  ice: {
    kind: 'ice',
    label: '冰爽果',
    shortTag: '刀气+3',
    glowColor: 0x70ecff,
    ringColor: 0x22b2f0,
    unlockScore: 1000,
  },
};

/** 5 连切自动触发「必杀月牙横斩」 */
export const FRUIT_SLICE_FEVER_CHARGE_MAX = 5;
/** 鎏金果单次消除直爆金币数与单局上限 */
export const FRUIT_SLICE_GOLD_COINS_PER_SLICE = 2;
export const FRUIT_SLICE_GOLD_COIN_CAP_PER_ROUND = 12;

export function rollSpecialFruitKind(score: number): FruitSliceSpecialKind | undefined {
  const pool: FruitSliceSpecialKind[] = [];
  if (score >= FRUIT_SLICE_SPECIAL_META.gold.unlockScore) pool.push('gold');
  if (score >= FRUIT_SLICE_SPECIAL_META.bomb.unlockScore) pool.push('bomb');
  if (score >= FRUIT_SLICE_SPECIAL_META.ice.unlockScore) pool.push('ice');
  if (pool.length === 0) return undefined;
  const chance = score >= 1500 ? 0.095 : score >= 600 ? 0.075 : 0.055;
  if (Math.random() > chance) return undefined;
  return pool[Math.floor(Math.random() * pool.length)];
}

export interface PhysicsFruitBody {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  rotation: number;
  stableFrames: number;
}

export interface PhysicsStepResult<T extends PhysicsFruitBody> {
  settled: boolean;
  blockers: T[];
  onSlope: boolean;
}

/**
 * 真 2D 多子步圆球物理步进器（还原《消个水果》真实滚滑与卡槽手感）：
 * - 每帧分 4 个子步做连续重力、圆球弹性碰撞、切向肩滚与草坡滚动；
 * - 若下方存在空隙（≥ ~0.78 倍果径或单侧肩部无阻挡），水果真实沿弧面滴溜溜滚过空隙滑上青草斜坡；
 * - 若落入下方两颗水果的紧窄托槽或满排阻挡中，真实轻弹后稳定卡停（返回 blockers 列表），
 *   一旦下方阻挡果被移走，调用方唤醒该水果后即可立刻顺缝滑落！
 */
export function stepCircleFruitPhysics<T extends PhysicsFruitBody>(
  node: T,
  dt: number,
  staticBodies: readonly T[],
  params: {
    gravity: number;
    maxFallSpeed: number;
    bounce: number;
    minX: number;
    maxX: number;
    canyonCenterX: number;
    rollAccel: number;
    rollMaxSpeed: number;
    getSlopeYAt: (x: number) => number | null;
  },
): PhysicsStepResult<T> {
  const substeps = 4;
  const subDt = dt / substeps;
  const startX = node.x;
  const startY = node.y;
  let lastBlockers: T[] = [];
  let hasLowerSupport = false;
  let touchedSlope = false;

  for (let step = 0; step < substeps; step += 1) {
    node.vy = Math.min(params.maxFallSpeed, node.vy + params.gravity * subDt);
    node.x += node.vx * subDt;
    node.y += node.vy * subDt;
    node.rotation += (node.vx / Math.max(24, node.radius)) * subDt * 0.85;

    // 屏幕左右墙轻弹
    if (node.x < params.minX) {
      node.x = params.minX;
      node.vx = Math.abs(node.vx) * 0.35;
    } else if (node.x > params.maxX) {
      node.x = params.maxX;
      node.vx = -Math.abs(node.vx) * 0.35;
    }

    // 采集当前子步所有接触的静态水果
    const lowerContacts: Array<{ body: T; nx: number; ny: number; overlap: number }> = [];
    for (let i = 0; i < staticBodies.length; i += 1) {
      const other = staticBodies[i]!;
      if (other === node) continue;
      const dx = node.x - other.x;
      const dy = node.y - other.y;
      // 使用 0.91 视觉贴合半径，保证圆润水果之间视觉留有缝隙时能够真实滑过
      const minDist = (node.radius + other.radius) * 0.91;
      const distSq = dx * dx + dy * dy;
      if (distSq <= 0.0001 || distSq >= minDist * minDist) continue;

      const dist = Math.sqrt(distSq);
      const overlap = minDist - dist;
      const nx = dx / dist;
      const ny = dy / dist;

      // 位置分离（柔和夹紧到屏幕边界内）
      node.x = Math.max(params.minX, Math.min(params.maxX, node.x + nx * overlap));
      node.y += ny * overlap;

      // 沿法向做软弹反射，同时保留切向速度让水果顺着弧面自然滚动！
      const vn = node.vx * nx + node.vy * ny;
      if (vn < 0) {
        const restitution = vn < -180 ? params.bounce : 0.04;
        const impulse = -(1 + restitution) * vn;
        node.vx += nx * impulse;
        node.vy += ny * impulse;
        // 切向阻尼极轻，确保圆球滚滑丝滑流畅
        const tx = -ny;
        const ty = nx;
        const vt = node.vx * tx + node.vy * ty;
        node.vx -= tx * vt * 0.03;
        node.vy -= ty * vt * 0.03;
      }

      if (ny < -0.35) {
        lowerContacts.push({ body: other, nx, ny, overlap });
      }
    }

    if (lowerContacts.length > 0) {
      hasLowerSupport = true;
      lastBlockers = lowerContacts.map((c) => c.body);

      if (lowerContacts.length === 1) {
        // 单颗支撑：若偏离圆心或侧方有空隙，施加自然圆球肩滚力滑向空隙！
        const c = lowerContacts[0]!;
        const other = c.body;
        const dx = node.x - other.x;
        const probeOffset = (other.radius + node.radius) * 0.92;
        const leftOpen = isShoulderGapOpen(other.x - probeOffset, other.y, node.radius, params.minX, params.maxX, node, other, staticBodies);
        const rightOpen = isShoulderGapOpen(other.x + probeOffset, other.y, node.radius, params.minX, params.maxX, node, other, staticBodies);
        if (leftOpen || rightOpen) {
          let rollDir = 0;
          if (leftOpen && rightOpen) {
            rollDir = Math.abs(dx) > 2 ? (dx > 0 ? 1 : -1) : (node.x < params.canyonCenterX ? 1 : -1);
          } else if (leftOpen && dx <= other.radius * 0.52) {
            rollDir = -1;
          } else if (rightOpen && dx >= -other.radius * 0.52) {
            rollDir = 1;
          }
          if (rollDir !== 0) {
            node.vx += rollDir * 1150 * subDt;
          }
        } else {
          // 左右都封死：强阻尼帮助迅速在槽内卡稳
          node.vx *= 0.82;
        }
      } else {
        // 两颗及以上支撑：检查左右最外两颗之间的净缝隙能否钻过
        let leftMost = lowerContacts[0]!.body;
        let rightMost = lowerContacts[0]!.body;
        for (let k = 1; k < lowerContacts.length; k += 1) {
          const b = lowerContacts[k]!.body;
          if (b.x < leftMost.x) leftMost = b;
          if (b.x > rightMost.x) rightMost = b;
        }
        const clearGap = (rightMost.x - rightMost.radius * 0.9) - (leftMost.x + leftMost.radius * 0.9);
        if (leftMost !== rightMost && clearGap >= node.radius * 1.62) {
          // 缝隙足够宽，引导果心向缝隙中央顺滑穿过
          const gapCx = ((leftMost.x + leftMost.radius) + (rightMost.x - rightMost.radius)) * 0.5;
          node.vx += (gapCx - node.x) * 24 * subDt;
        } else {
          // 真实双果卡槽：快速消能卡稳在凹槽里！
          node.vx *= 0.72;
          if (Math.abs(node.vy) < 110) {
            node.vy *= 0.6;
          }
        }
      }
    }

    // 光滑斜坡切向无跳动真滚动物理：
    // 1) 命中斜坡（或已贴坡滚滑在 12px 贴合包络内）直接沿精确斜坡切向量 (tx, ty) 投影并转化下落冲量为起步滚速，绝不零速卡顿或微跳离坡！
    // 2) 全程贴坡持续高加速度滚向中槽，且角速度 ω = v / r 严格无滑滚动，手感极度顺滑爽快！
    const slopeY = params.getSlopeYAt(node.x);
    if (slopeY !== null && node.y + node.radius >= slopeY - 12 && node.vy >= -60) {
      const hitSurface = node.y + node.radius >= slopeY - 2;
      const alreadyRolling = touchedSlope || Math.abs(node.vx) >= 180;
      if (hitSurface || alreadyRolling) {
        touchedSlope = true;
        const dir = node.x < params.canyonCenterX ? 1 : -1;
        // 采样前方 10px 精确斜坡梯度计算单位切向量 (tx, ty)
        const probeX = node.x + dir * 10;
        const probeY = params.getSlopeYAt(probeX);
        const rawDy = probeY !== null ? Math.max(0, probeY - slopeY) : 3.4;
        const segLen = Math.hypot(10, rawDy);
        const tx = (dir * 10) / segLen;
        const ty = rawDy / segLen;

        // 严格贴合光滑斜坡表面（零阶梯抖动、零离坡弹跳）
        node.y = slopeY - node.radius;

        // 将当前速度（含垂直下落动能）无损转为沿斜坡向下的滚动切向速度
        const currentVt = node.vx * tx + node.vy * ty;
        const fallToRoll = Math.max(0, node.vy) * 0.55;
        let rollSpeed = Math.max(currentVt, fallToRoll, 520);
        rollSpeed = Math.min(params.rollMaxSpeed, rollSpeed + params.rollAccel * subDt);

        node.vx = tx * rollSpeed;
        node.vy = ty * rollSpeed;
        // 真实纯滚动角速度 ω = v / r（抵消顶部步进旋转后精准叠加，视觉滚动极其丝滑！）
        node.rotation += dir * (rollSpeed / Math.max(24, node.radius)) * subDt * 0.35;
      }
    }
  }

  // 稳定卡停判定：仅在被静态水果托住（不在青草斜坡上）且整帧几乎不再移动时才进入 settled
  const frameMove = Math.hypot(node.x - startX, node.y - startY);
  const speed = Math.hypot(node.vx, node.vy);
  if (hasLowerSupport && !touchedSlope && frameMove < 1.35 && speed < 72) {
    node.stableFrames += 1;
    if (node.stableFrames >= 6) {
      node.vx = 0;
      node.vy = 0;
      return { settled: true, blockers: lastBlockers, onSlope: false };
    }
  } else {
    node.stableFrames = 0;
  }

  return { settled: false, blockers: lastBlockers, onSlope: touchedSlope };
}

function isShoulderGapOpen<T extends PhysicsFruitBody>(
  probeX: number,
  probeY: number,
  radius: number,
  minX: number,
  maxX: number,
  ignoreA: T,
  ignoreB: T,
  staticBodies: readonly T[],
): boolean {
  if (probeX < minX - 2 || probeX > maxX + 2) return false;
  for (let i = 0; i < staticBodies.length; i += 1) {
    const third = staticBodies[i]!;
    if (third === ignoreA || third === ignoreB) continue;
    const dx = probeX - third.x;
    const dy = probeY - third.y;
    const clearance = (radius + third.radius) * 0.80;
    if (dx * dx + dy * dy < clearance * clearance) return false;
  }
  return true;
}

/** 软保底补料池选择（无剧透提示，但保证可解不坑人） */
export function pickBalancedRefillIds(
  count: number,
  activeIds: readonly FruitId[],
  pipeTopId: FruitId | null,
  existingBottomIds: readonly FruitId[],
): FruitId[] {
  if (count <= 0 || activeIds.length === 0) return [];
  const out: FruitId[] = [];
  for (let i = 0; i < count; i += 1) {
    out.push(activeIds[Math.floor(Math.random() * activeIds.length)]!);
  }
  if (pipeTopId && activeIds.includes(pipeTopId)) {
    if (!existingBottomIds.includes(pipeTopId) && !out.includes(pipeTopId) && out.length > 0) {
      out[out.length - 1] = pipeTopId;
    }
  }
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
