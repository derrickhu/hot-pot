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
 * 60fps 沉稳浮力与流体轻推求解器（对标顶级日系汤锅手感）：
 * - 常态：极慢、极沉稳的原地微漂呼吸（无旋转涡流乱窜），玩家可从容扫视与点选
 * - 拥挤处理：允许食材柔和自然搭接（packFactor=0.58），仅对深度中心重合做轻柔缓离，零弹球乱抖
 * - 捞起/搅拌：点击捞走时邻近食材受微弱吸水向心轻晃 6~12px 并微旋，沉底食材柔和浮起补位；
 *   仅在点击「打乱」时才启动强旋流翻涌洗锅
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

  // 1. 浓汤粘滞阻尼 + 极缓微漂（常态零旋流乱跑，仅打乱时搅拌翻涌）
  const linearDrag = Math.exp((cfg.isShuffling ? -2.2 : -5.4) * dt);
  const angularDrag = Math.exp((cfg.isShuffling ? -2.6 : -5.2) * dt);
  const maxSpeed = cfg.isShuffling ? 112 : 16;
  const maxAngSpeed = cfg.isShuffling ? 2.1 : 0.34;

  for (let i = 0; i < n; i += 1) {
    const b = bodies[i]!;
    const dx = b.x - cx;
    const dy = b.y - cy;
    const dist = Math.hypot(dx, dy) || 1;
    const normR = Math.min(1.15, Math.hypot(dx / hx, dy / hy));

    if (cfg.isShuffling) {
      const swirlBase = (1 - cfg.shuffleProgress) * 175 + 20;
      const tx = -dy / dist;
      const ty = dx / dist;
      const depthFlowScale = b.isSurface ? 1.0 : 0.72;
      b.velocityX += tx * swirlBase * depthFlowScale * dt;
      b.velocityY += ty * swirlBase * depthFlowScale * dt;
      b.angularVel += Math.sin(t * 2.4 + b.bobSeed) * 0.65 * dt;
    } else {
      // 常态：极缓慢的汤面温热微呼吸（周期 ~7s，每秒微摆 0.8~1.5px，生动且绝不乱跑）
      const slowDriftX = Math.sin(t * 0.45 + b.bobSeed * 1.3 + dy * 0.008) * 3.6;
      const slowDriftY = Math.cos(t * 0.38 + b.bobSeed * 0.9 - dx * 0.008) * 3.0;
      const depthScale = b.isSurface ? 1.0 : 0.55;
      b.velocityX += slowDriftX * depthScale * dt;
      b.velocityY += slowDriftY * depthScale * dt;

      // 轻微原地摇曳（像真浮在浓汤里的沉稳食材）
      const gentleRock = Math.sin(t * 0.55 + b.bobSeed) * (b.elongated ? 0.028 : 0.042);
      b.angularVel += gentleRock * dt;
    }

    // 浓汤粘滞阻尼（捞起脉冲后 0.4s 内自然平息）
    b.velocityX *= linearDrag;
    b.velocityY *= linearDrag;
    b.angularVel *= angularDrag;

    // 柔和限速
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

    // 防止 normR 贴边卡死（仅在非打乱极缓慢微调时起效）
    if (!cfg.isShuffling && normR > 1.02) {
      b.velocityX *= 0.85;
      b.velocityY *= 0.85;
    }

    b.x += b.velocityX * dt;
    b.y += b.velocityY * dt;
    b.rotation += b.angularVel * dt;
  }

  // 2. 轻柔分层防深度重叠（允许同层自然边缘搭接，彻底杜绝过挤弹球乱抖）
  const iterations = 2;
  for (let iter = 0; iter < iterations; iter += 1) {
    for (let i = 0; i < n; i += 1) {
      const a = bodies[i]!;
      for (let j = i + 1; j < n; j += 1) {
        const b = bodies[j]!;
        const sameLayer = a.isSurface === b.isSurface;
        // 同层 0.58 允许像真实火锅食材那样自然边缘微搭接；跨层 0.34 柔和错开露脸
        const packFactor = sameLayer ? 0.58 : 0.34;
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
        // 柔性缓冲分离，单帧最大位移受限，彻底消除弹射抖动
        const stiffness = sameLayer ? 0.14 : 0.04;
        const massA = a.radius * a.radius * (a.elongated ? 1.25 : 1);
        const massB = b.radius * b.radius * (b.elongated ? 1.25 : 1);
        const invSum = 1 / (massA + massB);
        const ratioA = massB * invSum;
        const ratioB = massA * invSum;

        const sep = Math.min(4.5, overlap * stiffness);
        a.x -= nx * sep * ratioA;
        a.y -= ny * sep * ratioA;
        b.x += nx * sep * ratioB;
        b.y += ny * sep * ratioB;

        if (sameLayer && iter === 0) {
          const rvx = b.velocityX - a.velocityX;
          const rvy = b.velocityY - a.velocityY;
          const velAlongNormal = rvx * nx + rvy * ny;
          if (velAlongNormal < -1.5) {
            const restitution = 0.05;
            const impulse = -(1 + restitution) * velAlongNormal;
            a.velocityX -= nx * impulse * ratioA;
            a.velocityY -= ny * impulse * ratioA;
            b.velocityX += nx * impulse * ratioB;
            b.velocityY += ny * impulse * ratioB;

            const tx = -ny;
            const ty = nx;
            const relTan = rvx * tx + rvy * ty;
            const torqueImpulse = Math.max(-0.14, Math.min(0.14, relTan * 0.0022));
            a.angularVel += torqueImpulse * ratioA;
            b.angularVel -= torqueImpulse * ratioB;
          }
        }
      }
    }

    // 3. 碗沿椭圆柔和贴边约束（无弹性反震）
    for (let i = 0; i < n; i += 1) {
      const b = bodies[i]!;
      const inset = b.radius * 0.52 + cfg.rimClearance;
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
      const scaleBack = 0.995 / e;
      b.x = cx + dx * scaleBack;
      b.y = cy + dy * scaleBack;

      const gx = dx / (effHx * effHx);
      const gy = dy / (effHy * effHy);
      const gl = Math.hypot(gx, gy) || 1;
      const ux = gx / gl;
      const uy = gy / gl;
      const dot = b.velocityX * ux + b.velocityY * uy;
      if (dot > 0) {
        b.velocityX -= 1.08 * dot * ux;
        b.velocityY -= 1.08 * dot * uy;
      }
    }
  }
}

/**
 * 捞起水果瞬间的“液面空位回涌 + 邻近轻晃”脉冲：
 * 周边表层水果轻柔晃动 6~12px 并微转，同时正下方沉底水果获得浮力上顶填补空位。
 */
export function applyBowlScoopImpulse(
  bodies: readonly BowlPhysicsBody[],
  originX: number,
  originY: number,
  maxRadius = 185,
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
      if (d > 8) {
        const pull = -falloff * 14;
        b.velocityX += (dx / d) * pull;
        b.velocityY += (dy / d) * pull;
      }
      const spinSign = (i % 2 === 0 ? 1 : -1) * (0.35 + falloff * 0.55);
      b.angularVel += spinSign * 0.24;
    } else {
      b.soupDepthVel += 0.22 * falloff;
      if (d > 6) {
        b.velocityX -= (dx / d) * falloff * 8;
        b.velocityY -= (dy / d) * falloff * 8;
      }
    }
  }
}
