import * as PIXI from 'pixi.js';

export type CosmeticStarAuraMode = 'mascot' | 'bowl';

export interface CosmeticStarAuraConfig {
  readonly mode: CosmeticStarAuraMode;
  /** 0/1★ 隐藏零开销；2★ 柔光星点；3★ 温润流金光晕 + 四角星芒 */
  readonly star: number;
  readonly width: number;
  readonly height: number;
  readonly centerY?: number;
}

interface TwinkleStarNode {
  readonly gfx: PIXI.Graphics;
  readonly baseX: number;
  readonly baseY: number;
  readonly phase: number;
  readonly speed: number;
  readonly minScale: number;
  readonly maxScale: number;
  readonly floatAmp: number;
}

function drawFourPointStar(
  g: PIXI.Graphics,
  outerR: number,
  innerR: number,
  fill: number,
  outline: number,
): void {
  g.lineStyle(1.4, outline, 0.72);
  g.beginFill(fill, 0.96);
  g.drawPolygon([
    0, -outerR,
    innerR, -innerR,
    outerR, 0,
    innerR, innerR,
    0, outerR,
    -innerR, innerR,
    -outerR, 0,
    -innerR, -innerR,
  ]);
  g.endFill();
}

/**
 * 藏品星级超轻量视觉光效组件（零每帧分配、零 Filter/Shader、极低绘制开销）：
 * - 1★ 及以下：完全隐藏（visible = false），零额外开销；
 * - 2★ 微光特效：3 枚柔和奶油星点在轮廓外缘轻缓呼吸闪烁，绝不遮挡五官与果盘；
 * - 3★ 流金典藏：外缘温润暖金柔光晕 + 5 枚错落金芒星辉，手感高级且帧率零波动。
 */
export class CosmeticStarAura extends PIXI.Container {
  private readonly backHalo = new PIXI.Graphics();
  private readonly starNodes: TwinkleStarNode[] = [];
  private activeStar = 0;
  private clock = 0;
  private lastSig = '';

  constructor() {
    super();
    this.eventMode = 'none';
    this.interactiveChildren = false;
    this.visible = false;
    this.addChild(this.backHalo);
  }

  configure(cfg: CosmeticStarAuraConfig): void {
    const star = Math.max(0, Math.min(3, Math.floor(cfg.star)));
    const w = Math.max(40, Math.round(cfg.width));
    const h = Math.max(40, Math.round(cfg.height));
    const cy = Math.round(cfg.centerY ?? 0);
    const sig = `${cfg.mode}|${star}|${w}|${h}|${cy}`;
    if (sig === this.lastSig) return;
    this.lastSig = sig;
    this.activeStar = star;

    this.clearStars();
    this.backHalo.clear();

    if (star < 2) {
      this.visible = false;
      return;
    }

    this.visible = true;
    const isMax = star >= 3;

    // 1. 仅 3★ 铺一层极轻量温润暖金光圈（静态预绘一次，无滤镜无重绘）
    if (isMax) {
      if (cfg.mode === 'mascot') {
        const rx = w * 0.56;
        const ry = h * 0.48;
        this.backHalo.beginFill(0xffe694, 0.14);
        this.backHalo.drawEllipse(0, cy, rx * 1.12, ry * 1.08);
        this.backHalo.endFill();
        this.backHalo.beginFill(0xfff5c7, 0.18);
        this.backHalo.drawEllipse(0, cy, rx * 0.86, ry * 0.84);
        this.backHalo.endFill();
      } else {
        const rx = w * 0.525;
        const ry = h * 0.525;
        this.backHalo.lineStyle(Math.max(4, Math.round(w * 0.018)), 0xffe078, 0.34);
        this.backHalo.drawEllipse(0, cy, rx, ry);
        this.backHalo.lineStyle(Math.max(2, Math.round(w * 0.009)), 0xfff8d6, 0.52);
        this.backHalo.drawEllipse(0, cy, rx * 0.985, ry * 0.985);
      }
    }

    // 2. 预分配 3~5 枚轻巧四角星芒，仅在轮廓外缘轻呼吸（零遮挡、零 GC）
    const specs: ReadonlyArray<{
      nx: number;
      ny: number;
      r: number;
      phase: number;
      speed: number;
      gold: boolean;
    }> = cfg.mode === 'mascot'
      ? isMax
        ? [
            { nx: -0.46, ny: -0.34, r: 9.5, phase: 0.0, speed: 2.3, gold: true },
            { nx: 0.47, ny: -0.28, r: 8.5, phase: 1.4, speed: 2.6, gold: false },
            { nx: -0.49, ny: 0.14, r: 7.0, phase: 2.8, speed: 2.1, gold: false },
            { nx: 0.48, ny: 0.16, r: 9.0, phase: 4.1, speed: 2.4, gold: true },
            { nx: 0.0, ny: -0.52, r: 8.0, phase: 5.2, speed: 2.8, gold: true },
          ]
        : [
            { nx: -0.45, ny: -0.28, r: 7.5, phase: 0.2, speed: 2.1, gold: false },
            { nx: 0.46, ny: -0.20, r: 7.0, phase: 2.2, speed: 2.4, gold: false },
            { nx: -0.44, ny: 0.16, r: 6.2, phase: 4.3, speed: 1.9, gold: false },
          ]
      : isMax
        ? [
            { nx: -0.46, ny: -0.24, r: 10.5, phase: 0.0, speed: 2.2, gold: true },
            { nx: 0.45, ny: -0.26, r: 9.5, phase: 1.3, speed: 2.5, gold: false },
            { nx: -0.47, ny: 0.24, r: 8.5, phase: 2.6, speed: 2.0, gold: false },
            { nx: 0.46, ny: 0.25, r: 10.0, phase: 3.9, speed: 2.4, gold: true },
            { nx: 0.02, ny: -0.49, r: 9.0, phase: 5.0, speed: 2.7, gold: true },
          ]
        : [
            { nx: -0.46, ny: -0.22, r: 8.0, phase: 0.3, speed: 2.0, gold: false },
            { nx: 0.46, ny: -0.22, r: 7.5, phase: 2.4, speed: 2.3, gold: false },
            { nx: 0.44, ny: 0.24, r: 7.0, phase: 4.4, speed: 2.1, gold: false },
          ];

    const sizeScale = Math.max(0.72, Math.min(1.28, Math.min(w, h) / 260));
    for (const sp of specs) {
      const g = new PIXI.Graphics();
      const outer = sp.r * sizeScale;
      drawFourPointStar(
        g,
        outer,
        outer * 0.34,
        sp.gold ? 0xffe46b : 0xfffaf0,
        sp.gold ? 0xd98416 : 0xe5b84b,
      );
      const bx = Math.round(sp.nx * w);
      const by = Math.round(cy + sp.ny * h);
      g.position.set(bx, by);
      this.addChild(g);
      this.starNodes.push({
        gfx: g,
        baseX: bx,
        baseY: by,
        phase: sp.phase,
        speed: sp.speed,
        minScale: isMax ? 0.52 : 0.45,
        maxScale: isMax ? 1.08 : 0.92,
        floatAmp: isMax ? 3.2 : 2.2,
      });
    }

    this.update(0.016);
  }

  update(dt: number): void {
    if (!this.visible || this.activeStar < 2) return;
    const safeDt = Math.min(0.05, Math.max(0, dt));
    this.clock += safeDt;

    if (this.activeStar >= 3) {
      this.backHalo.alpha = 0.78 + Math.sin(this.clock * 1.9) * 0.22;
    }

    for (let i = 0; i < this.starNodes.length; i += 1) {
      const n = this.starNodes[i]!;
      const wave = 0.5 + 0.5 * Math.sin(this.clock * n.speed + n.phase);
      const sc = n.minScale + (n.maxScale - n.minScale) * wave;
      n.gfx.scale.set(sc);
      n.gfx.alpha = 0.34 + wave * 0.64;
      n.gfx.x = n.baseX;
      n.gfx.y = n.baseY - Math.sin(this.clock * (n.speed * 0.7) + n.phase) * n.floatAmp;
      n.gfx.rotation = Math.sin(this.clock * 1.1 + n.phase) * 0.18;
    }
  }

  private clearStars(): void {
    for (const n of this.starNodes) {
      if (n.gfx.parent) n.gfx.parent.removeChild(n.gfx);
      if (!n.gfx.destroyed) n.gfx.destroy();
    }
    this.starNodes.length = 0;
  }

  override destroy(options?: boolean | PIXI.IDestroyOptions): void {
    this.clearStars();
    super.destroy(options);
  }
}
