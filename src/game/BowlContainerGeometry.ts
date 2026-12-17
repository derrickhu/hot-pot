import * as PIXI from 'pixi.js';

/**
 * 通用器皿几何形态：
 * - `circle`: 经典椭圆/圆碗（L1–L40、泰式冬阴功炭锅、韩式部队锅、意式海鲜烩锅）
 * - `rounded_square`: 圆角方形器皿（日式原木关东煮锅、主线 L41+ 方形冰盒）
 * - `dual_split`: 鸳鸯双拼器皿（中央隔断分成左右两池，食材物理互不越界）
 * - `octagon_box`: 八角攒盒/彩绘瓦锅
 * - `quad_grid`: 九宫格/四宫格方锅（川渝九宫格红油锅、主线 L86+ 四宫格冰盘）
 */
export type BowlContainerShape =
  | 'circle'
  | 'rounded_square'
  | 'dual_split'
  | 'octagon_box'
  | 'quad_grid';

export interface ContainerPoint {
  x: number;
  y: number;
  /** 可选所属分区（如鸳鸯锅 0=左池 1=右池） */
  zone?: number;
}

export interface ContainerClampResult {
  x: number;
  y: number;
  clamped: boolean;
  hitNormalX: number;
  hitNormalY: number;
}

const DEFAULT_SQUARE_CORNER_RATIO = 0.2;
const DUAL_SPLIT_DIVIDER_HALF_W = 18;

/**
 * 在指定器皿形态内部均匀撒点，避免开局与打乱时扎堆或越出异形角。
 */
export function sampleContainerPoints(params: {
  shape: BowlContainerShape;
  cx: number;
  cy: number;
  hx: number;
  hy: number;
  count: number;
  rows?: number;
  cols?: number;
  edgeRatio?: number;
  rand?: () => number;
}): ContainerPoint[] {
  const {
    shape,
    cx,
    cy,
    hx,
    hy,
    count,
    rows = 7,
    cols = 8,
    edgeRatio = 0.88,
    rand = Math.random,
  } = params;

  const slots: ContainerPoint[] = [];

  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const nx = (col + 0.5) / cols;
      const ny = (row + 0.5) / rows;
      const ux = (nx - 0.5) * 2 * edgeRatio;
      const uy = (ny - 0.5) * 2 * edgeRatio;

      if (!isNormalizedPointInside(shape, ux, uy, edgeRatio)) {
        continue;
      }

      let zone: number | undefined;
      if (shape === 'dual_split') {
        const dividerNorm = (DUAL_SPLIT_DIVIDER_HALF_W + 18) / Math.max(40, hx);
        if (Math.abs(ux) < dividerNorm) {
          continue;
        }
        zone = ux < 0 ? 0 : 1;
      } else if (shape === 'quad_grid') {
        zone = (uy < 0 ? 0 : 2) + (ux < 0 ? 0 : 1);
      }

      const jitterX = (rand() - 0.5) * (hx / cols) * 0.48;
      const jitterY = (rand() - 0.5) * (hy / rows) * 0.48;
      const px = cx + ux * hx + jitterX;
      const py = cy + uy * hy + jitterY;
      const clamped = keepPointInsideContainer({
        x: px,
        y: py,
        halfW: 22,
        halfH: 22,
        shape,
        cx,
        cy,
        hx,
        hy,
        rimClearance: 10,
        preferredZone: zone,
      });
      slots.push({ x: clamped.x, y: clamped.y, zone });
    }
  }

  // Fisher-Yates 洗牌
  for (let i = slots.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = slots[i]!;
    slots[i] = slots[j]!;
    slots[j] = tmp;
  }

  const out: ContainerPoint[] = [];
  for (let i = 0; i < count; i += 1) {
    if (slots.length > 0) {
      out.push(slots[i % slots.length]!);
    } else {
      out.push(randomContainerPoint({ shape, cx, cy, hx, hy, edgeRatio, rand }));
    }
  }
  return out;
}

export function randomContainerPoint(params: {
  shape: BowlContainerShape;
  cx: number;
  cy: number;
  hx: number;
  hy: number;
  edgeRatio?: number;
  preferredZone?: number;
  rand?: () => number;
}): ContainerPoint {
  const { shape, cx, cy, hx, hy, edgeRatio = 0.86, preferredZone, rand = Math.random } = params;

  if (shape === 'rounded_square' || shape === 'quad_grid') {
    const ux = (rand() * 2 - 1) * edgeRatio;
    const uy = (rand() * 2 - 1) * edgeRatio;
    const res = keepPointInsideContainer({
      x: cx + ux * hx,
      y: cy + uy * hy,
      halfW: 20,
      halfH: 20,
      shape,
      cx,
      cy,
      hx,
      hy,
      rimClearance: 8,
      preferredZone,
    });
    return { x: res.x, y: res.y, zone: preferredZone };
  }

  const angle = rand() * Math.PI * 2;
  const r = (0.28 + 0.68 * Math.sqrt(rand())) * edgeRatio;
  let px = cx + Math.cos(angle) * r * hx;
  const py = cy + Math.sin(angle) * r * hy;
  if (shape === 'dual_split' && preferredZone !== undefined) {
    const sign = preferredZone === 0 ? -1 : 1;
    px = cx + sign * (DUAL_SPLIT_DIVIDER_HALF_W + 24 + rand() * Math.max(40, hx * edgeRatio - 56));
  }
  const res = keepPointInsideContainer({
    x: px,
    y: py,
    halfW: 20,
    halfH: 20,
    shape,
    cx,
    cy,
    hx,
    hy,
    rimClearance: 8,
    preferredZone,
  });
  return { x: res.x, y: res.y, zone: preferredZone };
}

function isNormalizedPointInside(
  shape: BowlContainerShape,
  ux: number,
  uy: number,
  limit: number,
): boolean {
  if (shape === 'rounded_square' || shape === 'quad_grid') {
    const ax = Math.abs(ux);
    const ay = Math.abs(uy);
    if (ax > limit || ay > limit) return false;
    const cr = limit * DEFAULT_SQUARE_CORNER_RATIO;
    const inner = limit - cr;
    if (ax > inner && ay > inner) {
      const dx = ax - inner;
      const dy = ay - inner;
      return dx * dx + dy * dy <= cr * cr;
    }
    return true;
  }

  if (shape === 'octagon_box') {
    const ax = Math.abs(ux);
    const ay = Math.abs(uy);
    return ax <= limit && ay <= limit && ax + ay <= limit * 1.42;
  }

  // circle & dual_split outer contour
  return ux * ux + uy * uy <= limit * limit;
}

/**
 * 将单个食材坐标严格限制在目标器皿内（含圆角矩形四角弧约束、八角切角、鸳鸯隔断阻挡），
 * 并返回碰撞法向量以便漂移速度自然回弹。
 */
export function keepPointInsideContainer(params: {
  x: number;
  y: number;
  halfW: number;
  halfH: number;
  shape: BowlContainerShape;
  cx: number;
  cy: number;
  hx: number;
  hy: number;
  rimClearance: number;
  preferredZone?: number;
}): ContainerClampResult {
  const { shape, cx, cy, hx, hy, halfW, halfH, rimClearance, preferredZone } = params;
  const effHx = Math.max(44, hx - halfW - rimClearance);
  const effHy = Math.max(40, hy - halfH - rimClearance);
  let dx = params.x - cx;
  let dy = params.y - cy;
  let clamped = false;
  let hitNormalX = 0;
  let hitNormalY = 0;

  if (shape === 'rounded_square' || shape === 'quad_grid') {
    const cr = Math.min(effHx, effHy) * DEFAULT_SQUARE_CORNER_RATIO;
    const innerX = Math.max(12, effHx - cr);
    const innerY = Math.max(12, effHy - cr);

    if (dx > effHx) {
      dx = effHx;
      clamped = true;
      hitNormalX = -1;
    } else if (dx < -effHx) {
      dx = -effHx;
      clamped = true;
      hitNormalX = 1;
    }
    if (dy > effHy) {
      dy = effHy;
      clamped = true;
      hitNormalY = -1;
    } else if (dy < -effHy) {
      dy = -effHy;
      clamped = true;
      hitNormalY = 1;
    }

    const ax = Math.abs(dx);
    const ay = Math.abs(dy);
    if (ax > innerX && ay > innerY) {
      const cdx = ax - innerX;
      const cdy = ay - innerY;
      const dist = Math.hypot(cdx, cdy);
      if (dist > cr && dist > 0.001) {
        const scale = (cr * 0.985) / dist;
        dx = Math.sign(dx) * (innerX + cdx * scale);
        dy = Math.sign(dy) * (innerY + cdy * scale);
        clamped = true;
        hitNormalX = -Math.sign(dx) * (cdx / dist);
        hitNormalY = -Math.sign(dy) * (cdy / dist);
      }
    }

    return { x: cx + dx, y: cy + dy, clamped, hitNormalX, hitNormalY };
  }

  if (shape === 'octagon_box') {
    if (dx > effHx) {
      dx = effHx;
      clamped = true;
      hitNormalX = -1;
    } else if (dx < -effHx) {
      dx = -effHx;
      clamped = true;
      hitNormalX = 1;
    }
    if (dy > effHy) {
      dy = effHy;
      clamped = true;
      hitNormalY = -1;
    } else if (dy < -effHy) {
      dy = -effHy;
      clamped = true;
      hitNormalY = 1;
    }
    const nx = Math.abs(dx) / effHx;
    const ny = Math.abs(dy) / effHy;
    const octLimit = 1.42;
    if (nx + ny > octLimit) {
      const excess = (nx + ny - octLimit) * 0.52;
      dx = Math.sign(dx || 1) * Math.max(0, nx - excess) * effHx;
      dy = Math.sign(dy || 1) * Math.max(0, ny - excess) * effHy;
      clamped = true;
      hitNormalX = -Math.sign(dx || 1) * 0.707;
      hitNormalY = -Math.sign(dy || 1) * 0.707;
    }
    return { x: cx + dx, y: cy + dy, clamped, hitNormalX, hitNormalY };
  }

  // circle & dual_split outer ellipse
  const nx = dx / effHx;
  const ny = dy / effHy;
  const d2 = nx * nx + ny * ny;
  if (d2 > 1) {
    const d = Math.sqrt(d2);
    const safe = 0.985 / d;
    dx *= safe;
    dy *= safe;
    clamped = true;
    hitNormalX = -nx / d;
    hitNormalY = -ny / d;
  }

  // 鸳鸯锅中间物理隔断：将食材锁定在所属半池
  if (shape === 'dual_split') {
    const minSep = DUAL_SPLIT_DIVIDER_HALF_W + halfW * 0.75;
    const side = preferredZone === 0 ? -1 : preferredZone === 1 ? 1 : (dx < 0 ? -1 : 1);
    if (side < 0 && dx > -minSep) {
      dx = -minSep;
      clamped = true;
      hitNormalX = -1;
    } else if (side > 0 && dx < minSep) {
      dx = minSep;
      clamped = true;
      hitNormalX = 1;
    }
  }

  return { x: cx + dx, y: cy + dy, clamped, hitNormalX, hitNormalY };
}

/**
 * 统一绘制器皿形状路径（供汤面裁切遮罩、深汤压暗层、落影层共享）。
 */
export function drawContainerShapePath(
  g: PIXI.Graphics,
  shape: BowlContainerShape,
  cx: number,
  cy: number,
  hx: number,
  hy: number,
): void {
  if (shape === 'rounded_square' || shape === 'quad_grid') {
    const radius = Math.round(Math.min(hx, hy) * DEFAULT_SQUARE_CORNER_RATIO * 1.15);
    g.drawRoundedRect(cx - hx, cy - hy, hx * 2, hy * 2, radius);
    return;
  }

  if (shape === 'octagon_box') {
    const cutX = hx * 0.42;
    const cutY = hy * 0.42;
    g.drawPolygon([
      cx - hx + cutX, cy - hy,
      cx + hx - cutX, cy - hy,
      cx + hx, cy - hy + cutY,
      cx + hx, cy + hy - cutY,
      cx + hx - cutX, cy + hy,
      cx - hx + cutX, cy + hy,
      cx - hx, cy + hy - cutY,
      cx - hx, cy - hy + cutY,
    ]);
    return;
  }

  g.drawEllipse(cx, cy, hx, hy);
}
