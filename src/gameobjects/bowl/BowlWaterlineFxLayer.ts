import * as PIXI from 'pixi.js';

interface TaperedCrescentSegment {
  startAngle: number;
  span: number;
  maxWidth: number;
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
  color: number;
  segments: TaperedCrescentSegment[];
  beads: WaterlineBead[];
}

export interface PersistentSurfaceFruitAnchor {
  x: number;
  y: number;
  radius: number;
  bobSeed: number;
  soupDepth: number;
}

const MAX_ACTIVE_WATERLINES = 26;

/**
 * 绘制真正的「两头尖、中间饱满」手绘水彩月牙笔触弧（纯 beginFill 多边形，彻底告别死板等宽矢量线条！）：
 * 100% 复刻日系美食动画里肉丸/食材冒出水面与汤面微沸时的柔和笔触波纹。
 */
function drawTaperedCrescentArc(
  g: PIXI.Graphics,
  rx: number,
  ry: number,
  a0: number,
  a1: number,
  maxWidth: number,
  color: number,
  alpha: number,
): void {
  if (alpha <= 0.01 || maxWidth <= 0.4) {
    return;
  }
  const steps = 10;
  const outerPts: number[] = [];
  const innerPts: number[] = [];
  for (let s = 0; s <= steps; s += 1) {
    const u = s / steps;
    const a = a0 + (a1 - a0) * u;
    // 两头尖锐收束成 0，中段饱满圆润（sin^0.85 让笔肚厚实自然）
    const halfW = Math.pow(Math.sin(u * Math.PI), 0.85) * (maxWidth * 0.5);
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    outerPts.push(ca * (rx + halfW), sa * (ry + halfW));
    innerPts.push(ca * Math.max(2, rx - halfW), sa * Math.max(2, ry - halfW));
  }

  g.lineStyle(0);
  g.beginFill(color, alpha);
  g.moveTo(outerPts[0]!, outerPts[1]!);
  for (let i = 2; i < outerPts.length; i += 2) {
    g.lineTo(outerPts[i]!, outerPts[i + 1]!);
  }
  for (let i = innerPts.length - 2; i >= 0; i -= 2) {
    g.lineTo(innerPts[i]!, innerPts[i + 1]!);
  }
  g.closePath();
  g.endFill();
}

/**
 * 日系手绘笔触水波纹与微沸气泡特效层（对象池复用，零 GC）：
 * - 全程使用两头收尖的月牙形手绘笔触多边形（零 lineStyle 死板铁丝圈）；
 * - 持续在食材缝隙与液面泛起柔和扩开的手绘水波与微沸小泡，捞起与破水时绽放饱满水花弧。
 */
export class BowlWaterlineFxLayer extends PIXI.Container {
  private readonly active: ActiveWaterlineEffect[] = [];
  private readonly pool: PIXI.Graphics[] = [];

  constructor() {
    super();
    this.eventMode = 'none';
  }

  clearAll(): void {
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

  renderPersistentSurfaceWaterlines(
    _fruits: readonly PersistentSurfaceFruitAnchor[],
    _timeSec: number,
    _arcColor: number,
    _shadowColor: number,
  ): void {
    // 不绘制围绕水果的静态整圈，改为动态绽放的两头尖手绘笔触水波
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
   * 产生一组有机手绘月牙笔触水波（ambient=缝隙轻漾 / surface=破水上浮 / scoop=捞起水花）
   */
  spawnFruitWaterline(
    x: number,
    y: number,
    radius: number,
    color = 0xffe8ec,
    intensity: 'ambient' | 'surface' | 'scoop' = 'ambient',
  ): void {
    while (this.active.length >= MAX_ACTIVE_WATERLINES) {
      this.releaseAt(0);
    }

    const segCount = intensity === 'scoop' ? 4 : intensity === 'surface' ? 3 : 2;
    const segments: TaperedCrescentSegment[] = [];
    const baseOffset = Math.random() * Math.PI * 2;
    const sector = (Math.PI * 2) / segCount;
    for (let i = 0; i < segCount; i += 1) {
      const startAngle = baseOffset + i * sector + (Math.random() - 0.5) * 0.52;
      const span =
        intensity === 'scoop'
          ? 0.52 + Math.random() * 0.42
          : intensity === 'surface'
            ? 0.44 + Math.random() * 0.36
            : 0.42 + Math.random() * 0.38;
      const maxWidth =
        intensity === 'scoop'
          ? 7.2 + Math.random() * 2.2
          : intensity === 'surface'
            ? 5.8 + Math.random() * 1.8
            : 4.4 + Math.random() * 1.6;
      segments.push({
        startAngle,
        span,
        maxWidth,
        radiusJitter: 0.92 + Math.random() * 0.16,
      });
    }

    const beadCount = intensity === 'scoop' ? 4 : intensity === 'surface' ? 3 : 1;
    const beads: WaterlineBead[] = [];
    for (let i = 0; i < beadCount; i += 1) {
      beads.push({
        angle: baseOffset + Math.random() * Math.PI * 2,
        radiusMul: 1.02 + Math.random() * 0.24,
        size: intensity === 'scoop' ? 3.2 + Math.random() * 2.2 : 2.2 + Math.random() * 1.4,
      });
    }

    const r = Math.max(18, radius);
    const gfx = this.acquireGraphics();
    gfx.position.set(x, y);
    gfx.rotation = (Math.random() - 0.5) * 0.4;

    const item: ActiveWaterlineEffect = {
      gfx,
      x,
      y,
      baseRx: r * (intensity === 'scoop' ? 0.52 : intensity === 'surface' ? 0.68 : 0.78),
      baseRy: r * (intensity === 'scoop' ? 0.48 : intensity === 'surface' ? 0.64 : 0.74),
      expandRx: r * (intensity === 'scoop' ? 0.88 : intensity === 'surface' ? 0.52 : 0.34),
      expandRy: r * (intensity === 'scoop' ? 0.82 : intensity === 'surface' ? 0.48 : 0.31),
      rotation: gfx.rotation,
      elapsed: 0,
      duration: intensity === 'scoop' ? 0.56 : intensity === 'surface' ? 0.76 : 1.05 + Math.random() * 0.35,
      baseAlpha: intensity === 'scoop' ? 0.86 : intensity === 'surface' ? 0.76 : 0.56,
      color,
      segments,
      beads,
    };

    this.active.push(item);
    this.redrawItem(item, 0);
  }

  /**
   * 汤面缝隙里自然冒起并柔和扩开的“小沸泡 + 两瓣月牙水波”
   */
  spawnSimmerBubbleBurst(x: number, y: number, color = 0xffe8ec): void {
    while (this.active.length >= MAX_ACTIVE_WATERLINES) {
      this.releaseAt(0);
    }
    const baseAngle = Math.random() * Math.PI * 2;
    const segments: TaperedCrescentSegment[] = [
      { startAngle: baseAngle, span: 1.05, maxWidth: 4.8, radiusJitter: 1.0 },
      { startAngle: baseAngle + 2.6, span: 0.78, maxWidth: 3.6, radiusJitter: 1.06 },
    ];
    const beads: WaterlineBead[] = [
      { angle: baseAngle + 1.8, radiusMul: 0.95, size: 2.6 },
    ];
    const r = 10 + Math.random() * 9;
    const gfx = this.acquireGraphics();
    gfx.position.set(x, y);
    const item: ActiveWaterlineEffect = {
      gfx,
      x,
      y,
      baseRx: r * 0.48,
      baseRy: r * 0.44,
      expandRx: r * 1.35,
      expandRy: r * 1.25,
      rotation: 0,
      elapsed: 0,
      duration: 0.82 + Math.random() * 0.38,
      baseAlpha: 0.64,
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
    const ease = 1 - Math.pow(1 - t, 2.6);
    // 前 22% 柔滑淡入，后 78% 随扩散自然变细消散
    const fadeIn = Math.min(1, t / 0.22);
    const fadeOut = Math.pow(1 - Math.max(0, (t - 0.22) / 0.78), 1.25);
    const alpha = item.baseAlpha * fadeIn * fadeOut;
    if (alpha <= 0.01) {
      return;
    }

    const rx = item.baseRx + item.expandRx * ease;
    const ry = item.baseRy + item.expandRy * ease;
    const widthScale = 1 - ease * 0.56;

    for (const seg of item.segments) {
      const srX = rx * seg.radiusJitter;
      const srY = ry * seg.radiusJitter;
      const w = seg.maxWidth * widthScale;
      const drift = ease * 0.14;
      drawTaperedCrescentArc(
        g,
        srX,
        srY,
        seg.startAngle + drift,
        seg.startAngle + seg.span - drift * 0.6,
        w,
        item.color,
        alpha,
      );
    }

    g.lineStyle(0);
    for (const bead of item.beads) {
      const distX = rx * bead.radiusMul * (0.9 + ease * 0.22);
      const distY = ry * bead.radiusMul * (0.9 + ease * 0.22);
      const bx = Math.cos(bead.angle) * distX;
      const by = Math.sin(bead.angle) * distY;
      const br = Math.max(0.8, bead.size * (1 - ease * 0.5));
      g.beginFill(item.color, alpha * 0.9);
      g.drawCircle(bx, by, br);
      g.endFill();
    }
  }
}
