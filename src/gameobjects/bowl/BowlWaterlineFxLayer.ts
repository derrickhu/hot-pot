import * as PIXI from 'pixi.js';

interface TaperedCrescentSegment {
  startAngle: number;
  span: number;
  maxWidth: number;
  radiusJitter: number;
}

interface ActiveWaterlineEffect {
  gfx: PIXI.Graphics;
  x: number;
  y: number;
  baseRx: number;
  baseRy: number;
  expandRx: number;
  expandRy: number;
  rotation: number;
  elapsed: number;
  duration: number;
  baseAlpha: number;
  color: number;
  segments: TaperedCrescentSegment[];
}

export interface PersistentSurfaceFruitAnchor {
  x: number;
  y: number;
  radius: number;
  bobSeed: number;
  soupDepth: number;
  isMid?: boolean;
}

const MAX_ACTIVE_WATERLINES = 14;

/**
 * 绘制极细腻的「双层柔边两头尖」微水线（外层极淡柔光晕 + 内层细笔触）：
 * 彻底告别厚重发白的矢量月牙贴纸，仅呈现食材轻贴液面时的温润微浸水痕。
 */
function drawSoftFeatheredMeniscusArc(
  g: PIXI.Graphics,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  a0: number,
  a1: number,
  maxWidth: number,
  color: number,
  alpha: number,
): void {
  if (alpha <= 0.01 || maxWidth <= 0.35) {
    return;
  }
  const drawLayer = (widthScale: number, alphaScale: number): void => {
    const steps = 10;
    const outerPts: number[] = [];
    const innerPts: number[] = [];
    const w = maxWidth * widthScale;
    for (let s = 0; s <= steps; s += 1) {
      const u = s / steps;
      const a = a0 + (a1 - a0) * u;
      const halfW = Math.pow(Math.sin(u * Math.PI), 0.92) * (w * 0.5);
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      outerPts.push(cx + ca * (rx + halfW), cy + sa * (ry + halfW));
      innerPts.push(cx + ca * Math.max(2, rx - halfW), cy + sa * Math.max(2, ry - halfW));
    }
    g.lineStyle(0);
    g.beginFill(color, alpha * alphaScale);
    g.moveTo(outerPts[0]!, outerPts[1]!);
    for (let i = 2; i < outerPts.length; i += 2) {
      g.lineTo(outerPts[i]!, outerPts[i + 1]!);
    }
    for (let i = innerPts.length - 2; i >= 0; i -= 2) {
      g.lineTo(innerPts[i]!, innerPts[i + 1]!);
    }
    g.closePath();
    g.endFill();
  };

  // 外层柔边过渡晕 + 内层纤细液面反光，柔和融入水粉画面
  drawLayer(1.85, 0.34);
  drawLayer(0.85, 0.78);
}

/**
 * 克制温润的手绘贴边液面水痕层（对象池复用，零 GC）：
 * - 彻底取消每隔 0.26s 在汤面乱刷的假几何圆圈与悬空小白点；
 * - 浮果露汤边缘仅点缀极纤细柔和的半透微水线（alpha ≤ 0.28），自然呈现湿润贴液感；
 * - 仅在真实交互（捞果破水 / 水果上浮）时产生短促轻柔的水痕涟漪。
 */
export class BowlWaterlineFxLayer extends PIXI.Container {
  private readonly persistentGfx = new PIXI.Graphics();
  private readonly active: ActiveWaterlineEffect[] = [];
  private readonly pool: PIXI.Graphics[] = [];

  constructor() {
    super();
    this.eventMode = 'none';
    this.persistentGfx.eventMode = 'none';
    this.addChild(this.persistentGfx);
  }

  clearAll(): void {
    this.persistentGfx.clear();
    for (const item of this.active) {
      item.gfx.clear();
      item.gfx.visible = false;
      this.pool.push(item.gfx);
    }
    this.active.length = 0;
  }

  destroy(options?: Parameters<PIXI.Container['destroy']>[0]): void {
    this.clearAll();
    this.pool.length = 0;
    super.destroy(options);
  }

  /**
   * 仅在真正露出开阔汤面的水果外缘绘制极克制的湿润贴边微水线（细、柔、低透明度，绝不抢戏、绝不显假）
   */
  renderPersistentSurfaceWaterlines(
    fruits: readonly PersistentSurfaceFruitAnchor[],
    timeSec: number,
    arcColor: number,
    shadowColor: number,
  ): void {
    const g = this.persistentGfx;
    g.clear();
    const count = fruits.length;
    if (count === 0) {
      return;
    }

    const sparsityBoost = Math.max(0, Math.min(1, (22 - count) / 16));

    for (let i = 0; i < count; i += 1) {
      const f = fruits[i]!;
      const r = Math.max(22, f.radius);

      let crowd = 0;
      let repelX = 0;
      let repelY = 0;
      for (let j = 0; j < count; j += 1) {
        if (i === j) {
          continue;
        }
        const o = fruits[j]!;
        const dx = f.x - o.x;
        const dy = f.y - o.y;
        const reach = (r + Math.max(22, o.radius)) * 1.42;
        const distSq = dx * dx + dy * dy;
        if (distSq >= reach * reach || distSq < 0.01) {
          continue;
        }
        const dist = Math.sqrt(distSq);
        const w = 1 - dist / reach;
        crowd += w;
        repelX += (dx / dist) * w;
        repelY += (dy / dist) * w;
      }

      const openness = Math.max(0, Math.min(1, 1 - crowd * 0.48 + sparsityBoost * 0.36));
      if (openness < 0.36) {
        continue;
      }

      const hasRepel = repelX * repelX + repelY * repelY > 0.025;
      const openAngle = hasRepel
        ? Math.atan2(repelY, repelX)
        : Math.PI * 0.5 + Math.sin(f.bobSeed * 3.1) * 0.55;

      const phase = timeSec * 1.55 + f.bobSeed * 2.1;
      const breathe = Math.sin(phase);
      const breathe2 = Math.cos(phase * 0.78 + 1.0);
      const radiusMul = 0.965 + openness * 0.035 + breathe * 0.014;
      const rx = r * radiusMul;
      const ry = r * radiusMul * 0.97;

      // 极克制透明度和笔宽：让人感觉食材“湿润地漂在汤里”，绝无厚白塑料弧感
      const baseAlpha = (f.isMid ? 0.16 : 0.24) * (0.45 + openness * 0.55) * (0.88 + breathe * 0.12);
      const primaryWidth = (1.5 + openness * 1.05) * (0.92 + breathe * 0.08);
      const primarySpan = 0.46 + openness * 0.24 + breathe2 * 0.04;
      const sway = breathe2 * 0.06;

      const isAngleClearOfNeighbors = (testAngle: number, distX: number, distY: number): boolean => {
        const px = f.x + Math.cos(testAngle) * distX;
        const py = f.y + 1.0 + Math.sin(testAngle) * distY;
        for (let j = 0; j < count; j += 1) {
          if (i === j) {
            continue;
          }
          const o = fruits[j]!;
          const clearR = Math.max(20, o.radius) * 0.98;
          const ddx = px - o.x;
          const ddy = py - o.y;
          if (ddx * ddx + ddy * ddy < clearR * clearR) {
            return false;
          }
        }
        return true;
      };

      const primaryMid = openAngle + sway;
      if (isAngleClearOfNeighbors(primaryMid, rx, ry)) {
        // 先在紧贴果缘外 1.5px 处画极淡液面接触微暗影，让水果自然吃进汤里
        drawSoftFeatheredMeniscusArc(
          g,
          f.x,
          f.y + 1.5,
          rx * 0.985,
          ry * 0.985,
          primaryMid - primarySpan * 0.48,
          primaryMid + primarySpan * 0.48,
          primaryWidth * 1.15,
          shadowColor,
          Math.min(0.16, baseAlpha * 0.52),
        );
        // 再点一笔极柔淡的受光液膜张力微亮线
        drawSoftFeatheredMeniscusArc(
          g,
          f.x,
          f.y + 1.0,
          rx * 1.02,
          ry * 1.02,
          primaryMid - primarySpan * 0.44,
          primaryMid + primarySpan * 0.44,
          primaryWidth,
          arcColor,
          Math.min(0.28, baseAlpha),
        );
      }
    }
  }

  private acquireGraphics(): PIXI.Graphics {
    const reused = this.pool.pop();
    if (reused) {
      reused.visible = true;
      return reused;
    }
    const g = new PIXI.Graphics();
    g.eventMode = 'none';
    this.addChild(g);
    return g;
  }

  private releaseAt(index: number): void {
    const item = this.active[index];
    if (!item) {
      return;
    }
    item.gfx.clear();
    item.gfx.visible = false;
    this.pool.push(item.gfx);
    this.active.splice(index, 1);
  }

  /**
   * 仅在捞起破水(scoop)或水果浮出液面(surface)时产生极柔和纤细的水痕微弧（零粗硬白框）
   */
  spawnFruitWaterline(
    x: number,
    y: number,
    radius: number,
    color = 0xfff8ee,
    intensity: 'ambient' | 'surface' | 'scoop' = 'scoop',
  ): void {
    if (intensity === 'ambient') {
      // 不再随机在静止水面刷假波纹
      return;
    }
    while (this.active.length >= MAX_ACTIVE_WATERLINES) {
      this.releaseAt(0);
    }

    const segCount = intensity === 'scoop' ? 3 : 2;
    const segments: TaperedCrescentSegment[] = [];
    const baseOffset = Math.random() * Math.PI * 2;
    const sector = (Math.PI * 2) / segCount;
    for (let i = 0; i < segCount; i += 1) {
      const startAngle = baseOffset + i * sector + (Math.random() - 0.5) * 0.45;
      const span = intensity === 'scoop' ? 0.48 + Math.random() * 0.28 : 0.42 + Math.random() * 0.24;
      const maxWidth = intensity === 'scoop' ? 2.6 + Math.random() * 0.9 : 2.0 + Math.random() * 0.7;
      segments.push({
        startAngle,
        span,
        maxWidth,
        radiusJitter: 0.94 + Math.random() * 0.12,
      });
    }

    const r = Math.max(18, radius);
    const gfx = this.acquireGraphics();
    gfx.position.set(x, y);
    gfx.rotation = (Math.random() - 0.5) * 0.35;

    const item: ActiveWaterlineEffect = {
      gfx,
      x,
      y,
      baseRx: r * (intensity === 'scoop' ? 0.58 : 0.72),
      baseRy: r * (intensity === 'scoop' ? 0.58 : 0.72),
      expandRx: r * (intensity === 'scoop' ? 0.72 : 0.42),
      expandRy: r * (intensity === 'scoop' ? 0.72 : 0.42),
      rotation: gfx.rotation,
      elapsed: 0,
      duration: intensity === 'scoop' ? 0.46 : 0.58,
      baseAlpha: intensity === 'scoop' ? 0.36 : 0.24,
      color,
      segments,
    };

    this.active.push(item);
    this.redrawItem(item, 0);
  }

  /** 已停用高频假波纹圈刷屏，保留空方法以维持接口兼容 */
  spawnOpenSoupRipple(_x: number, _y: number, _color = 0xfff8ee): void {
    // 故意留空：真实食物汤底静置时不该每 0.26s 凭空刷出硬白圆圈
  }

  /** 已停用生硬矢量冒泡圈，保留空方法以维持接口兼容 */
  spawnSimmerBubbleBurst(_x: number, _y: number, _color = 0xfff8ee): void {
    // 故意留空
  }

  update(dtSec: number): void {
    if (this.active.length === 0) {
      return;
    }
    const step = Math.min(0.05, Math.max(0, dtSec));
    for (let i = this.active.length - 1; i >= 0; i -= 1) {
      const item = this.active[i]!;
      item.elapsed += step;
      const t = item.elapsed / item.duration;
      if (t >= 1) {
        this.releaseAt(i);
        continue;
      }
      this.redrawItem(item, t);
    }
  }

  private redrawItem(item: ActiveWaterlineEffect, t: number): void {
    const g = item.gfx;
    g.clear();
    const ease = 1 - Math.pow(1 - t, 2.8);
    const fadeIn = Math.min(1, t / 0.18);
    const fadeOut = Math.pow(1 - Math.max(0, (t - 0.18) / 0.82), 1.4);
    const alpha = item.baseAlpha * fadeIn * fadeOut;
    if (alpha <= 0.01) {
      return;
    }

    const rx = item.baseRx + item.expandRx * ease;
    const ry = item.baseRy + item.expandRy * ease;
    const widthScale = 1 - ease * 0.48;

    for (const seg of item.segments) {
      const srX = rx * seg.radiusJitter;
      const srY = ry * seg.radiusJitter;
      const w = seg.maxWidth * widthScale;
      const drift = ease * 0.1;
      drawSoftFeatheredMeniscusArc(
        g,
        0,
        0,
        srX,
        srY,
        seg.startAngle + drift,
        seg.startAngle + seg.span - drift * 0.5,
        w,
        item.color,
        alpha,
      );
    }
  }
}
