import * as PIXI from 'pixi.js';

interface WaterlineArcSegment {
  startAngle: number;
  span: number;
  widthScale: number;
  radiusJitter: number;
}

interface WaterlineBead {
  angle: number;
  radiusMul: number;
  size: number;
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
  lineWidth: number;
  color: number;
  segments: WaterlineArcSegment[];
  beads: WaterlineBead[];
}

export interface PersistentSurfaceFruitAnchor {
  x: number;
  y: number;
  radius: number;
  bobSeed: number;
  soupDepth: number;
}

const MAX_ACTIVE_WATERLINES = 34;

/**
 * 日系手绘感“常驻贴边水线弧 + 动态破水波纹 + 小沸泡”特效层：
 * 1. persistentHaloGfx（单张复用 Graphics，零额外 DrawCall）：为当前漂浮在水面的每一颗水果
 *    实时绘制 2~3 段柔和呼吸的手绘暖乳白/冰青白弯月水线弧，让每颗食材真正“坐进汤里”而非干贴在表面；
 * 2. active 池化层：处理破水浮出、被捞起与沸泡的动态扩散涟漪。
 */
export class BowlWaterlineFxLayer extends PIXI.Container {
  private readonly persistentHaloGfx = new PIXI.Graphics();
  private readonly active: ActiveWaterlineEffect[] = [];
  private readonly pool: PIXI.Graphics[] = [];

  constructor() {
    super();
    this.eventMode = 'none';
    this.persistentHaloGfx.eventMode = 'none';
    this.addChild(this.persistentHaloGfx);
  }

  clearAll(): void {
    this.persistentHaloGfx.clear();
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
   * 每帧用单张 Graphics 轻绘所有表层浮果的“贴边手绘弯月水线”（对标参考视频里鱼/肉丸/香菇边缘的粉白弧线）：
   * 随 timeSec 缓慢呼吸扩张与明暗交替，开销极低且 100% 稳定。
   */
  renderPersistentSurfaceWaterlines(
    fruits: readonly PersistentSurfaceFruitAnchor[],
    timeSec: number,
    arcColor: number,
    shadowColor: number,
  ): void {
    const g = this.persistentHaloGfx;
    g.clear();
    if (fruits.length === 0) {
      return;
    }

    for (let i = 0; i < fruits.length; i += 1) {
      const f = fruits[i]!;
      const seed = f.bobSeed;
      const rBase = Math.max(22, f.radius * 0.96);
      const pulse = Math.sin(timeSec * 1.55 + seed * 1.7);
      const r = rBase * (1.03 + pulse * 0.045);
      const baseAlpha = 0.56 + pulse * 0.16;

      // 1. 食材正下方极柔和的浸润暗影圈（让水果沉稳压在水面上）
      g.lineStyle(0);
      g.beginFill(shadowColor, 0.24);
      g.drawEllipse(f.x + 2, f.y + 4, rBase * 0.92, rBase * 0.84);
      g.endFill();

      // 2. 2~3 段错落的手绘粗笔触弯月水线弧 + 1~2 颗圆润小水花点
      const arcCount = (i % 3 === 0) ? 3 : 2;
      const rotBase = seed * 1.9 + Math.sin(timeSec * 0.45 + seed) * 0.22;
      for (let k = 0; k < arcCount; k += 1) {
        const a0 = rotBase + k * ((Math.PI * 2) / arcCount) + (k === 1 ? 0.35 : 0);
        const span = 0.52 + ((i + k) % 3) * 0.18;
        const lw = k === 0 ? 4.2 : 3.2;
        const alpha = Math.max(0.25, Math.min(0.82, baseAlpha * (k === 0 ? 1.0 : 0.78)));
        g.lineStyle({
          width: lw,
          color: arcColor,
          alpha,
          cap: PIXI.LINE_CAP.ROUND,
        });
        const steps = 6;
        for (let s = 0; s <= steps; s += 1) {
          const a = a0 + (span * s) / steps;
          const px = f.x + Math.cos(a) * r;
          const py = f.y + 2 + Math.sin(a) * r * 0.92;
          if (s === 0) {
            g.moveTo(px, py);
          } else {
            g.lineTo(px, py);
          }
        }
      }

      // 边角 1 颗手绘小水珠点
      const dotAng = rotBase + 2.35;
      g.lineStyle(0);
      g.beginFill(arcColor, Math.min(0.75, baseAlpha));
      g.drawCircle(
        f.x + Math.cos(dotAng) * (r + 3.5),
        f.y + 2 + Math.sin(dotAng) * (r + 3.5) * 0.92,
        2.3,
      );
      g.endFill();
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
   * 在漂浮水果轮廓周围产生一圈动态扩散的“手绘断续水线弧”
   */
  spawnFruitWaterline(
    x: number,
    y: number,
    radius: number,
    color = 0xfff8ee,
    intensity: 'ambient' | 'surface' | 'scoop' = 'ambient',
  ): void {
    while (this.active.length >= MAX_ACTIVE_WATERLINES) {
      this.releaseAt(0);
    }

    const segCount = intensity === 'scoop' ? 4 : intensity === 'surface' ? 3 : 2 + (Math.random() < 0.45 ? 1 : 0);
    const segments: WaterlineArcSegment[] = [];
    const baseOffset = Math.random() * Math.PI * 2;
    const sector = (Math.PI * 2) / segCount;
    for (let i = 0; i < segCount; i += 1) {
      const startAngle = baseOffset + i * sector + (Math.random() - 0.5) * 0.42;
      const span =
        intensity === 'scoop'
          ? 0.65 + Math.random() * 0.55
          : 0.48 + Math.random() * 0.58;
      segments.push({
        startAngle,
        span,
        widthScale: 0.78 + Math.random() * 0.42,
        radiusJitter: 0.94 + Math.random() * 0.14,
      });
    }

    const beadCount = intensity === 'scoop' ? 4 : intensity === 'surface' ? 3 : 2;
    const beads: WaterlineBead[] = [];
    for (let i = 0; i < beadCount; i += 1) {
      beads.push({
        angle: baseOffset + Math.random() * Math.PI * 2,
        radiusMul: 1.05 + Math.random() * 0.22,
        size: intensity === 'scoop' ? 2.6 + Math.random() * 2.2 : 1.8 + Math.random() * 1.6,
      });
    }

    const r = Math.max(20, radius);
    const gfx = this.acquireGraphics();
    gfx.position.set(x, y);
    gfx.rotation = (Math.random() - 0.5) * 0.35;

    const item: ActiveWaterlineEffect = {
      gfx,
      x,
      y,
      baseRx: r * (intensity === 'scoop' ? 0.62 : 0.92),
      baseRy: r * (intensity === 'scoop' ? 0.58 : 0.88),
      expandRx: r * (intensity === 'scoop' ? 0.92 : intensity === 'surface' ? 0.48 : 0.32),
      expandRy: r * (intensity === 'scoop' ? 0.86 : intensity === 'surface' ? 0.44 : 0.28),
      rotation: gfx.rotation,
      elapsed: 0,
      duration: intensity === 'scoop' ? 0.58 : intensity === 'surface' ? 0.82 : 1.05 + Math.random() * 0.4,
      baseAlpha: intensity === 'scoop' ? 0.94 : intensity === 'surface' ? 0.84 : 0.68,
      lineWidth: intensity === 'scoop' ? 5.2 : intensity === 'surface' ? 4.2 : 3.5,
      color,
      segments,
      beads,
    };

    this.active.push(item);
    this.redrawItem(item, 0);
  }

  /**
   * 汤面自然冒起的小沸泡/油花破灭弧
   */
  spawnSimmerBubbleBurst(x: number, y: number, color = 0xfff7e6): void {
    while (this.active.length >= MAX_ACTIVE_WATERLINES) {
      this.releaseAt(0);
    }
    const baseAngle = Math.random() * Math.PI * 2;
    const segments: WaterlineArcSegment[] = [
      { startAngle: baseAngle, span: 1.45, widthScale: 1, radiusJitter: 1 },
      { startAngle: baseAngle + 2.4, span: 1.05, widthScale: 0.78, radiusJitter: 1.04 },
    ];
    const beads: WaterlineBead[] = [
      { angle: baseAngle + 1.85, radiusMul: 1.06, size: 1.8 },
    ];
    const r = 7 + Math.random() * 7;
    const gfx = this.acquireGraphics();
    gfx.position.set(x, y);
    const item: ActiveWaterlineEffect = {
      gfx,
      x,
      y,
      baseRx: r * 0.55,
      baseRy: r * 0.52,
      expandRx: r * 1.15,
      expandRy: r * 1.08,
      rotation: 0,
      elapsed: 0,
      duration: 0.68 + Math.random() * 0.35,
      baseAlpha: 0.62,
      lineWidth: 2.3,
      color,
      segments,
      beads,
    };
    this.active.push(item);
    this.redrawItem(item, 0);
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
    const ease = 1 - Math.pow(1 - t, 3);
    const fadeIn = Math.min(1, t / 0.18);
    const fadeOut = 1 - Math.max(0, (t - 0.18) / 0.82);
    const alpha = item.baseAlpha * fadeIn * fadeOut;
    if (alpha <= 0.01) {
      return;
    }

    const rx = item.baseRx + item.expandRx * ease;
    const ry = item.baseRy + item.expandRy * ease;
    const aspect = ry / Math.max(1, rx);
    const widthFade = 1 - ease * 0.52;

    for (const seg of item.segments) {
      const r = rx * seg.radiusJitter;
      const lw = Math.max(1.1, item.lineWidth * seg.widthScale * widthFade);
      g.lineStyle({
        width: lw,
        color: item.color,
        alpha,
        cap: PIXI.LINE_CAP.ROUND,
      });
      const shrink = ease * 0.18;
      const a0 = seg.startAngle + shrink;
      const a1 = seg.startAngle + Math.max(0.18, seg.span - shrink * 2);
      const steps = 8;
      for (let s = 0; s <= steps; s += 1) {
        const a = a0 + ((a1 - a0) * s) / steps;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r * aspect;
        if (s === 0) {
          g.moveTo(px, py);
        } else {
          g.lineTo(px, py);
        }
      }
    }

    g.lineStyle(0);
    for (const bead of item.beads) {
      const dist = rx * bead.radiusMul * (0.94 + ease * 0.18);
      const bx = Math.cos(bead.angle) * dist;
      const by = Math.sin(bead.angle) * dist * aspect;
      const br = Math.max(0.9, bead.size * (1 - ease * 0.48));
      g.beginFill(item.color, alpha * 0.92);
      g.drawCircle(bx, by, br);
      g.endFill();
    }
  }
}
