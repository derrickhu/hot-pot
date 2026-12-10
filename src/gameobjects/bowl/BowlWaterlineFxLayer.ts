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

const MAX_ACTIVE_WATERLINES = 20;

/**
 * 干净克制的液面互动涟漪层（彻底去除死板常驻圆环线）：
 * - 仅在玩家捞起水果、水果破水上浮、或偶发微小沸泡时触发柔和短弧涟漪；
 * - 平时保持汤面干净透亮，不画任何绕在水果外圈的死板矢量圆弧线。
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

  /** 兼容接口：已主动取消死板常驻圆圈线，不再每帧在水果外画硬线条 */
  renderPersistentSurfaceWaterlines(
    _fruits: readonly PersistentSurfaceFruitAnchor[],
    _timeSec: number,
    _arcColor: number,
    _shadowColor: number,
  ): void {
    // 故意留空：绝不在非圆形水果外缘画死板矢量圆弧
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
   * 仅在捞起/破水时产生柔和短促的手绘小水花弧
   */
  spawnFruitWaterline(
    x: number,
    y: number,
    radius: number,
    color = 0xfff4ea,
    intensity: 'ambient' | 'surface' | 'scoop' = 'scoop',
  ): void {
    if (intensity === 'ambient') {
      // 取消随机常态画圈，避免画面出现莫名其妙的孤立线条
      return;
    }
    while (this.active.length >= MAX_ACTIVE_WATERLINES) {
      this.releaseAt(0);
    }

    const segCount = intensity === 'scoop' ? 3 : 2;
    const segments: WaterlineArcSegment[] = [];
    const baseOffset = Math.random() * Math.PI * 2;
    const sector = (Math.PI * 2) / segCount;
    for (let i = 0; i < segCount; i += 1) {
      const startAngle = baseOffset + i * sector + (Math.random() - 0.5) * 0.55;
      const span = intensity === 'scoop' ? 0.45 + Math.random() * 0.35 : 0.32 + Math.random() * 0.25;
      segments.push({
        startAngle,
        span,
        widthScale: 0.8 + Math.random() * 0.35,
        radiusJitter: 0.94 + Math.random() * 0.12,
      });
    }

    const beadCount = intensity === 'scoop' ? 3 : 2;
    const beads: WaterlineBead[] = [];
    for (let i = 0; i < beadCount; i += 1) {
      beads.push({
        angle: baseOffset + Math.random() * Math.PI * 2,
        radiusMul: 1.04 + Math.random() * 0.18,
        size: intensity === 'scoop' ? 2.8 + Math.random() * 1.8 : 2.0 + Math.random() * 1.2,
      });
    }

    const r = Math.max(18, radius * 0.82);
    const gfx = this.acquireGraphics();
    gfx.position.set(x, y);
    gfx.rotation = (Math.random() - 0.5) * 0.35;

    const item: ActiveWaterlineEffect = {
      gfx,
      x,
      y,
      baseRx: r * 0.65,
      baseRy: r * 0.62,
      expandRx: r * (intensity === 'scoop' ? 0.68 : 0.36),
      expandRy: r * (intensity === 'scoop' ? 0.64 : 0.34),
      rotation: gfx.rotation,
      elapsed: 0,
      duration: intensity === 'scoop' ? 0.48 : 0.55,
      baseAlpha: intensity === 'scoop' ? 0.72 : 0.52,
      lineWidth: intensity === 'scoop' ? 4.4 : 3.2,
      color,
      segments,
      beads,
    };

    this.active.push(item);
    this.redrawItem(item, 0);
  }

  /** 柔和极小的液面微泡点（实心柔和点，零硬边空心圈） */
  spawnSimmerBubbleBurst(x: number, y: number, color = 0xfff4ea): void {
    while (this.active.length >= MAX_ACTIVE_WATERLINES) {
      this.releaseAt(0);
    }
    const baseAngle = Math.random() * Math.PI * 2;
    const beads: WaterlineBead[] = [
      { angle: baseAngle, radiusMul: 0.55, size: 3.2 },
      { angle: baseAngle + 2.1, radiusMul: 1.05, size: 2.0 },
    ];
    const r = 6 + Math.random() * 5;
    const gfx = this.acquireGraphics();
    gfx.position.set(x, y);
    const item: ActiveWaterlineEffect = {
      gfx,
      x,
      y,
      baseRx: r * 0.4,
      baseRy: r * 0.4,
      expandRx: r * 0.9,
      expandRy: r * 0.85,
      rotation: 0,
      elapsed: 0,
      duration: 0.62 + Math.random() * 0.3,
      baseAlpha: 0.46,
      lineWidth: 0,
      color,
      segments: [],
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
    const fadeIn = Math.min(1, t / 0.16);
    const fadeOut = 1 - Math.max(0, (t - 0.16) / 0.84);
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
      const lw = Math.max(1.2, item.lineWidth * seg.widthScale * widthFade);
      g.lineStyle({
        width: lw,
        color: item.color,
        alpha,
        cap: PIXI.LINE_CAP.ROUND,
      });
      const shrink = ease * 0.2;
      const a0 = seg.startAngle + shrink;
      const a1 = seg.startAngle + Math.max(0.14, seg.span - shrink * 2);
      const steps = 6;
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
      const br = Math.max(0.9, bead.size * (1 - ease * 0.5));
      g.beginFill(item.color, alpha * 0.88);
      g.drawCircle(bx, by, br);
      g.endFill();
    }
  }
}
