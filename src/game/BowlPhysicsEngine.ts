import type { FruitId } from '@/config/fruits';
import { keepPointInsideContainer, type BowlContainerShape } from '@/game/BowlContainerGeometry';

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
  /** 所在堆叠层（0=深汤底，1=中层半浸，2=顶层浮面）；旧 boolean 仍兼容 */
  layerIndex?: 0 | 1 | 2;
  /** 本帧是否处于表层（surfaceFruitLayer） */
  isSurface: boolean;
  /** 实测碰撞半宽（设计像素，含当前 scale） */
  radius: number;
  /** 是否为狭长/偏大异形食材 */
  elongated: boolean;
  /** 鸳鸯/分区器皿归属池索引（0=左池 1=右池），约束物理不跨隔断墙 */
  containerZone?: number;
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
  /** 器皿几何形态（默认经典圆碗，支持方形/鸳鸯/八角/四宫格真实物理边界） */
  containerShape?: BowlContainerShape;
}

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
  'yellow_dragonfruit',
  'finger_lime',
  'belgian_waffle',
  'mango_crepe',
  'taiyaki',
]);

export function isElongatedBowlFruit(fruitId: FruitId): boolean {
  return ELONGATED_FRUIT_IDS.has(fruitId);
}

/**
 * 60fps 沉稳满锅堆叠浮力求解器（对标顶级日系汤锅堆叠感）：
 * - 允许同层水果 30%~45% 自然靠拢叠放（packFactor=0.38），彻底打破“隔老远一颗颗离散点阵”；
 * - 取消跨层排斥，让深层、中层半浸、顶层食材真正在锅中层层叠压；
 * - 极轻缓聚拢 + 高粘滞阻尼，常态沉稳呼吸绝不乱窜；仅在捞起/打乱时自然轻晃回涌。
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

  const linearDrag = Math.exp((cfg.isShuffling ? -2.2 : -5.2) * dt);
  const angularDrag = Math.exp((cfg.isShuffling ? -2.6 : -3.4) * dt);
  const maxSpeed = cfg.isShuffling ? 112 : 16;
  const maxAngSpeed = cfg.isShuffling ? 2.1 : 0.38;

  for (let i = 0; i < n; i += 1) {
    const b = bodies[i]!;
    const dx = b.x - cx;
    const dy = b.y - cy;
    const dist = Math.hypot(dx, dy) || 1;
    const normR = Math.min(1.2, Math.hypot(dx / hx, dy / hy));

    if (cfg.isShuffling) {
      const swirlBase = (1 - cfg.shuffleProgress) * 175 + 20;
      const tx = -dy / dist;
      const ty = dx / dist;
      const depthFlowScale = b.isSurface ? 1.0 : 0.72;
      b.velocityX += tx * swirlBase * depthFlowScale * dt;
      b.velocityY += ty * swirlBase * depthFlowScale * dt;
      b.angularVel += Math.sin(t * 2.4 + b.bobSeed) * 0.65 * dt;
    } else {
      // 顺着碗内活水流向产生轻盈微漂与柔摇，让水果看起来真正浮在流动的冰茶/奶汤里
      const slowDriftX = (2.2 + Math.sin(t * 0.78 + b.bobSeed * 1.3 + dy * 0.01) * 4.8);
      const slowDriftY = (0.7 + Math.cos(t * 0.66 + b.bobSeed * 0.9 - dx * 0.01) * 4.0);
      const depthScale = b.isSurface ? 1.0 : 0.55;
      b.velocityX += slowDriftX * depthScale * dt;
      b.velocityY += slowDriftY * depthScale * dt;

      // 柔和的碗壁回弹流引导（防止水果全堆在右侧，形成优雅缓慢的碗内环流）
      if (normR > 0.74) {
        const inward = (normR - 0.74) * 9.5;
        const swirlTx = -dy / dist;
        const swirlTy = dx / dist;
        b.velocityX += (-(dx / dist) * inward + swirlTx * 4.5) * dt;
        b.velocityY += (-(dy / dist) * inward + swirlTy * 4.5) * dt;
      }

      // 随水波柔和原地摇摆（±2.5°~3.2° 缓慢轻晃，整体看起来像真在微沸/冰镇轻荡的水里）
      const gentleRock = Math.sin(t * 1.45 + b.bobSeed * 1.2) * (b.elongated ? 0.085 : 0.125);
      b.angularVel += gentleRock * dt;
    }

    b.velocityX *= linearDrag;
    b.velocityY *= linearDrag;
    b.angularVel *= angularDrag;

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

  // 2. 仅同层防“完全死叠盖住”的宽松松弛（packFactor=0.38 允许自然靠拢重叠堆叠，跨层 0 排斥真叠层！）
  const iterations = 2;
  for (let iter = 0; iter < iterations; iter += 1) {
    for (let i = 0; i < n; i += 1) {
      const a = bodies[i]!;
      const layerA = a.layerIndex ?? (a.isSurface ? 2 : 0);
      for (let j = i + 1; j < n; j += 1) {
        const b = bodies[j]!;
        const layerB = b.layerIndex ?? (b.isSurface ? 2 : 0);
        // 跨层完全不排斥：中层、底层食材自然叠压在表层食材正下方，形成真实满锅多层纵深！
        if (layerA !== layerB) {
          continue;
        }
        // 表层水果留出舒适的水面呼吸缝隙(0.92，按真实显示半径约 60px 计算)，既饱满又清晰露出流动光泽浓汤与水果周边水波；下层自然叠放(0.60)
        const packFactor = layerA === 2 ? 0.92 : 0.6;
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
        const stiffness = 0.14;
        const massA = a.radius * a.radius * (a.elongated ? 1.25 : 1);
        const massB = b.radius * b.radius * (b.elongated ? 1.25 : 1);
        const invSum = 1 / (massA + massB);
        const ratioA = massB * invSum;
        const ratioB = massA * invSum;

        const sep = Math.min(4.0, overlap * stiffness);
        a.x -= nx * sep * ratioA;
        a.y -= ny * sep * ratioA;
        b.x += nx * sep * ratioB;
        b.y += ny * sep * ratioB;

        if (iter === 0) {
          const rvx = b.velocityX - a.velocityX;
          const rvy = b.velocityY - a.velocityY;
          const velAlongNormal = rvx * nx + rvy * ny;
          if (velAlongNormal < -1.5) {
            const restitution = 0.04;
            const impulse = -(1 + restitution) * velAlongNormal;
            a.velocityX -= nx * impulse * ratioA;
            a.velocityY -= ny * impulse * ratioA;
            b.velocityX += nx * impulse * ratioB;
            b.velocityY += ny * impulse * ratioB;
          }
        }
      }
    }

    // 3. 器皿几何边缘柔和约束（圆碗 / 方盒 / 鸳鸯 / 八角 / 四宫格统一防穿帮）
    const shape = cfg.containerShape ?? 'circle';
    for (let i = 0; i < n; i += 1) {
      const b = bodies[i]!;
      const inset = b.radius * 0.76;
      const res = keepPointInsideContainer({
        x: b.x,
        y: b.y,
        halfW: inset,
        halfH: inset,
        shape,
        cx,
        cy,
        hx,
        hy,
        rimClearance: cfg.rimClearance,
        preferredZone: b.containerZone,
      });
      if (!res.clamped) {
        continue;
      }
      b.x = res.x;
      b.y = res.y;
      // hitNormal 指向器皿内部，若速度朝向外部（dot < 0）则反射阻尼
      const dotIn = b.velocityX * res.hitNormalX + b.velocityY * res.hitNormalY;
      if (dotIn < 0) {
        b.velocityX -= 1.05 * dotIn * res.hitNormalX;
        b.velocityY -= 1.05 * dotIn * res.hitNormalY;
      }
    }
  }
}

/**
 * 捞起水果瞬间的“液面空位回涌 + 邻近轻晃”脉冲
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
      b.angularVel += spinSign * 0.22;
    } else {
      b.soupDepthVel += 0.24 * falloff;
      if (d > 6) {
        b.velocityX -= (dx / d) * falloff * 8;
        b.velocityY -= (dy / d) * falloff * 8;
      }
    }
  }
}
