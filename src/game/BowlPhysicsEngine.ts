import type { FruitId } from '@/config/fruits';

export interface BowlPhysicsBody {
  x: number;
  y: number;
  velocityX: number;
  velocityY: number;
  rotation: number;
  angularVel: number;
  bobSeed: number;
  soupDepth: number;
  soupDepthVel: number;
  fruitId: FruitId;
  /** 本帧是否处于表层（surfaceFruitLayer） */
  isSurface: boolean;
  /** 实测碰撞半宽（设计像素，含当前 scale） */
  radius: number;
  /** 是否为狭长/偏大异形食材（影响转动惯量与碰撞微调） */
  elongated: boolean;
}

export interface BowlPhysicsConfig {
  centerX: number;
  centerY: number;
  ellipseHx: number;
  ellipseHy: number;
  rimClearance: number;
  timeSec: number;
  dtSec: number;
  isShuffling: boolean;
  shuffleProgress: number;
}

/** 明显狭长/弯月轮廓的食材集合：转动惯量更大，推挤旋转更有“整鱼/对虾”的质感 */
const ELONGATED_FRUIT_IDS = new Set<FruitId>([
  'banana',
  'watermelon',
  'mango',
  'pineapple',
  'cucumber',
  'cantaloupe',
  'honeydew',
  'papaya',
  'yangjiaomi_melon',
  'starfruit',
]);

export function isElongatedBowlFruit(fruitId: FruitId): boolean {
  return ELONGATED_FRUIT_IDS.has(fruitId);
}

/**
 * 60fps 真 2D 刚体浮力与流体推挤求解器：
 * - 连续旋流 + 局部微涡流驱动所有食材同频随波摇曳
 * - 表层与表层真刚体防穿模推挤 + 切向摩擦生力矩自转（0°~360° 自然朝向）
 * - 沉底与沉底独立分布，表层与沉底之间柔和耦合不互相弹飞
 * - 碗沿椭圆柔性阻尼反弹 + 贴边切向滑行
 */
export function stepBowlFluidRigidPhysics(
  bodies: readonly BowlPhysicsBody[],
  cfg: BowlPhysicsConfig,
): void {
  const n = bodies.length;
  if (n === 0) {
    return;
  }

  const dt = Math.min(0.035, Math.max(0.001, cfg.dtSec));
  const t = cfg.timeSec;
  const cx = cfg.centerX;
  const cy = cfg.centerY;
  const hx = Math.max(80, cfg.ellipseHx);
  const hy = Math.max(80, cfg.ellipseHy);

  // 1. 流体平流场 + 阻尼 + 速度/角速度积分
  const linearDrag = Math.exp(-2.35 * dt);
  const angularDrag = Math.exp(-2.9 * dt);
  const maxSpeed = cfg.isShuffling ? 118 : 42;
  const maxAngSpeed = cfg.isShuffling ? 2.4 : 0.72;

  for (let i = 0; i < n; i += 1) {
    const b = bodies[i]!;
    const dx = b.x - cx;
    const dy = b.y - cy;
    const dist = Math.hypot(dx, dy) || 1;
    const normR = Math.min(1.15, Math.hypot(dx / hx, dy / hy));

    // 平滑汤锅缓慢旋流 + 双涡流空间噪声（让相邻水果呈现一致的“水体裹挟流动”而非乱抖）
    const swirlBase = cfg.isShuffling
      ? (1 - cfg.shuffleProgress) * 195 + 24
      : 10.5 * (0.35 + normR * 0.65);
    const tx = -dy / dist;
    const ty = dx / dist;

    const sx = dx / hx;
    const sy = dy / hy;
    const eddyX = Math.sin(sy * 3.1 + t * 0.68 + b.bobSeed * 0.15) * 9.5;
    const eddyY = Math.cos(sx * 3.1 - t * 0.58 + b.bobSeed * 0.15) * 8.2;

    const depthFlowScale = b.isSurface ? 1.0 : 0.68;
    b.velocityX += (tx * swirlBase + eddyX) * depthFlowScale * dt;
    b.velocityY += (ty * swirlBase + eddyY) * depthFlowScale * dt;

    // 柔和液面角摆力矩（轻微左右晃荡）
    const waveTorque = Math.sin(t * 1.05 + b.bobSeed) * (b.elongated ? 0.14 : 0.22);
    b.angularVel += waveTorque * dt;

    // 液体粘滞阻尼
    b.velocityX *= linearDrag;
    b.velocityY *= linearDrag;
    b.angularVel *= angularDrag;

    // 限速防爆
    const spd = Math.hypot(b.velocityX, b.velocityY);
    if (spd > maxSpeed) {
      const k = maxSpeed / spd;
      b.velocityX *= k;
      b.velocityY *= k;
    }
    if (b.angularVel > maxAngSpeed) {
      b.angularVel = maxAngSpeed;
    } else if (b.angularVel < -maxAngSpeed) {
      b.angularVel = -maxAngSpeed;
    }

    b.x += b.velocityX * dt;
    b.y += b.velocityY * dt;
    b.rotation += b.angularVel * dt;
  }

  // 2. 两轮刚体碰撞松弛求解（防穿模 + 切向摩擦生旋转力矩）
  const iterations = 2;
  for (let iter = 0; iter < iterations; iter += 1) {
    for (let i = 0; i < n; i += 1) {
      const a = bodies[i]!;
      for (let j = i + 1; j < n; j += 1) {
        const b = bodies[j]!;
        const sameLayer = a.isSurface === b.isSurface;
        // 同层刚体紧贴不穿模（0.82 留微弱自然搭接边缘）；跨层允许上下叠放但略微错开露脸
        const packFactor = sameLayer ? 0.80 : 0.42;
        const minDist = (a.radius + b.radius) * packFactor;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d2 = dx * dx + dy * dy;
        if (d2 >= minDist * minDist) {
          continue;
        }

        let d = Math.sqrt(d2);
        let nx = 1;
        let ny = 0;
        if (d > 0.001) {
          nx = dx / d;
          ny = dy / d;
        } else {
          const ang = a.bobSeed + j * 1.1;
          nx = Math.cos(ang);
          ny = Math.sin(ang);
          d = 0.001;
        }

        const overlap = minDist - d;
        const stiffness = sameLayer ? 0.34 : 0.06;
        const massA = a.radius * a.radius * (a.elongated ? 1.25 : 1);
        const massB = b.radius * b.radius * (b.elongated ? 1.25 : 1);
        const invSum = 1 / (massA + massB);
        const ratioA = massB * invSum;
        const ratioB = massA * invSum;

        const sep = overlap * stiffness;
        a.x -= nx * sep * ratioA;
        a.y -= ny * sep * ratioA;
        b.x += nx * sep * ratioB;
        b.y += ny * sep * ratioB;

        if (sameLayer && iter === 0) {
          // 法向弹性动量交换 + 切向滑动转矩（碰撞时自然微微转动，像真浮在水里的实体）
          const rvx = b.velocityX - a.velocityX;
          const rvy = b.velocityY - a.velocityY;
          const velAlongNormal = rvx * nx + rvy * ny;
          if (velAlongNormal < 0) {
            const restitution = 0.22;
            const impulse = -(1 + restitution) * velAlongNormal;
            a.velocityX -= nx * impulse * ratioA;
            a.velocityY -= ny * impulse * ratioA;
            b.velocityX += nx * impulse * ratioB;
            b.velocityY += ny * impulse * ratioB;

            // 切向速度差产生柔和自转力矩
            const tx = -ny;
            const ty = nx;
            const relTan = rvx * tx + rvy * ty;
            const torqueImpulse = Math.max(-0.35, Math.min(0.35, relTan * 0.0045));
            a.angularVel += torqueImpulse * ratioA;
            b.angularVel -= torqueImpulse * ratioB;
          } else if (overlap > 2) {
            // 静态挤压时也给极轻微的向外滑移速度，防止静止重叠
            const nudge = Math.min(8, overlap * 0.25);
            a.velocityX -= nx * nudge * ratioA * dt * 8;
            a.velocityY -= ny * nudge * ratioA * dt * 8;
            b.velocityX += nx * nudge * ratioB * dt * 8;
            b.velocityY += ny * nudge * ratioB * dt * 8;
          }
        }
      }
    }

    // 3. 碗沿椭圆柔性约束
    for (let i = 0; i < n; i += 1) {
      const b = bodies[i]!;
      const inset = b.radius * 0.56 + cfg.rimClearance;
      const effHx = Math.max(48, hx - inset);
      const effHy = Math.max(44, hy - inset);
      const dx = b.x - cx;
      const dy = b.y - cy;
      const ex = dx / effHx;
      const ey = dy / effHy;
      const e2 = ex * ex + ey * ey;
      if (e2 <= 1) {
        continue;
      }
      const e = Math.sqrt(e2);
      const scaleBack = 0.992 / e;
      b.x = cx + dx * scaleBack;
      b.y = cy + dy * scaleBack;

      const gx = dx / (effHx * effHx);
      const gy = dy / (effHy * effHy);
      const gl = Math.hypot(gx, gy) || 1;
      const ux = gx / gl;
      const uy = gy / gl;
      const dot = b.velocityX * ux + b.velocityY * uy;
      if (dot > 0) {
        b.velocityX -= 1.45 * dot * ux;
        b.velocityY -= 1.45 * dot * uy;
        // 撞碗边带一点贴壁切向自转
        const tan = -uy * b.velocityX + ux * b.velocityY;
        b.angularVel += Math.max(-0.22, Math.min(0.22, tan * 0.003));
      }
    }
  }
}

/**
 * 捞起水果瞬间的“液面空位回涌 + 邻近水波晃动”脉冲：
 * 周边表层水果会被水波轻轻推晃并偏转，同时正下方沉底水果获得浮力上顶填补空位。
 */
export function applyBowlScoopImpulse(
  bodies: readonly BowlPhysicsBody[],
  originX: number,
  originY: number,
  maxRadius = 210,
): void {
  const maxR2 = maxRadius * maxRadius;
  for (let i = 0; i < bodies.length; i += 1) {
    const b = bodies[i]!;
    const dx = b.x - originX;
    const dy = b.y - originY;
    const d2 = dx * dx + dy * dy;
    if (d2 >= maxR2) {
      continue;
    }
    const d = Math.sqrt(d2);
    const falloff = 1 - d / maxRadius;
    if (b.isSurface) {
      // 表层邻近水果先受微弱吸水向心牵引 + 轻微偏转，产生“空位回流补位”活感
      if (d > 8) {
        const pull = -falloff * 24;
        b.velocityX += (dx / d) * pull;
        b.velocityY += (dy / d) * pull;
      }
      const spinSign = (i % 2 === 0 ? 1 : -1) * (0.45 + falloff * 0.55);
      b.angularVel += spinSign * 0.42;
    } else {
      // 沉底水果获得明显向上浮力推升，自然浮出填补刚被捞走的空洞
      b.soupDepthVel += 0.24 * falloff;
      if (d > 6) {
        b.velocityX -= (dx / d) * falloff * 12;
        b.velocityY -= (dy / d) * falloff * 12;
      }
    }
  }
}
