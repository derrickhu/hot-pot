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
  isMid?: boolean;
}

const MAX_ACTIVE_WATERLINES = 26;

/**
 * 绘制真正的「两头尖、中间饱满」手绘水彩月牙笔触弧（纯 beginFill 多边形，彻底告别死板等宽矢量线条！）：
 * 100% 复刻日系美食动画里食材浮于浓汤时的手绘奶油白破水月牙弧。
 */
function drawTaperedCrescentArcAt(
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
  if (alpha <= 0.01 || maxWidth <= 0.4) {
    return;
  }
  const steps = 10;
  const outerPts: number[] = [];
  const innerPts: number[] = [];
  for (let s = 0; s <= steps; s += 1) {
    const u = s / steps;
    const a = a0 + (a1 - a0) * u;
    // 两头尖锐收束成 0，中段饱满圆润（sin^0.82 让手绘笔肚厚实自然）
    const halfW = Math.pow(Math.sin(u * Math.PI), 0.82) * (maxWidth * 0.5);
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    outerPts.push(cx + ca * (rx + halfW), cy + sa * (ry + halfW));
    innerPts.push(cx + ca * Math.max(2, rx - halfW), cy + sa * Math.max(2, ry - halfW));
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
  drawTaperedCrescentArcAt(g, 0, 0, rx, ry, a0, a1, maxWidth, color, alpha);
}

/**
 * 日系手绘笔触水波纹与微沸气泡特效层（对象池复用，零 GC）：
 * - 全程使用两头收尖的月牙形手绘笔触多边形（零 lineStyle 死板铁丝圈）；
 * - 贴着浮果露汤一侧绘制柔和呼吸的「奶油白手绘破水月牙弧 + 小水珠」（满锅自动克制、稀疏空汤区饱满绽放）；
 * - 持续在食材缝隙与液面泛起柔和扩开的手绘水波与微沸小泡，捞起与破水时绽放饱满水花弧。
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
   * 复刻顶级日系汤锅实机的「贴边手绘奶油白水花月牙弧 + 小水珠」：
   * - 自动感知每颗水果周围的空汤开阔度（openness）与露汤朝向（openAngle）；
   * - 满锅密集堆叠时，仅在面向空汤缝隙/锅边的一侧点缀短巧轻灵的月牙水痕，画面干净高对比绝不杂乱；
   * - 随着食材被捞走、汤面开阔，浮在浓汤上的每颗食材四周自动绽放饱满呼吸的手绘白弧与泡沫水珠！
   */
  renderPersistentSurfaceWaterlines(
    fruits: readonly PersistentSurfaceFruitAnchor[],
    timeSec: number,
    arcColor: number,
    _shadowColor: number,
  ): void {
    const g = this.persistentGfx;
    g.clear();
    const count = fruits.length;
    if (count === 0) {
      return;
    }

    // 锅内越稀疏（如中后盘剩余 4~16 颗），水花月牙越饱满醒目；满锅 35+ 颗时更克制清爽
    const sparsityBoost = Math.max(0, Math.min(1, (26 - count) / 18));

    for (let i = 0; i < count; i += 1) {
      const f = fruits[i]!;
      const r = Math.max(22, f.radius);

      // 计算近邻拥挤度与背离邻居（指向开阔汤面）的最佳朝向角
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
        const reach = (r + Math.max(22, o.radius)) * 1.48;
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

      const openness = Math.max(0, Math.min(1, 1 - crowd * 0.42 + sparsityBoost * 0.45));
      if (openness < 0.24) {
        continue;
      }

      // 默认偏下侧（模拟俯视微微前倾的重力落水感），若有近邻则自动转向露汤开阔一侧
      const hasRepel = repelX * repelX + repelY * repelY > 0.02;
      const openAngle = hasRepel
        ? Math.atan2(repelY, repelX)
        : Math.PI * 0.5 + Math.sin(f.bobSeed * 3.1) * 0.65;

      const phase = timeSec * 2.45 + f.bobSeed * 2.3;
      const breathe = Math.sin(phase);
      const breathe2 = Math.cos(phase * 0.84 + 1.1);
      const radiusMul = 0.95 + openness * 0.07 + breathe * 0.036;
      const rx = r * radiusMul;
      const ry = r * radiusMul * 0.95;

      const baseAlpha = (f.isMid ? 0.44 : 0.60) * (0.44 + openness * 0.56) * (0.84 + breathe * 0.16);
      const primaryWidth = (3.6 + openness * 2.8) * (0.88 + breathe * 0.14);
      const primarySpan = 0.56 + openness * 0.34 + breathe2 * 0.07;
      const sway = breathe2 * 0.12;

      const isAngleClearOfNeighbors = (testAngle: number, distX: number, distY: number): boolean => {
        const px = f.x + Math.cos(testAngle) * distX;
        const py = f.y + 1.5 + Math.sin(testAngle) * distY;
        for (let j = 0; j < count; j += 1) {
          if (i === j) {
            continue;
          }
          const o = fruits[j]!;
          const clearR = Math.max(20, o.radius) * 0.94;
          const ddx = px - o.x;
          const ddy = py - o.y;
          if (ddx * ddx + ddy * ddy < clearR * clearR) {
            return false;
          }
        }
        return true;
      };

      // 主手绘奶油白水花月牙弧（紧贴露汤一侧，绝不横穿邻果果面）
      const primaryMid = openAngle + sway;
      if (isAngleClearOfNeighbors(primaryMid, rx, ry)) {
        drawTaperedCrescentArcAt(
          g,
          f.x,
          f.y + 1.5,
          rx,
          ry,
          primaryMid - primarySpan * 0.5,
          primaryMid + primarySpan * 0.5,
          primaryWidth,
          arcColor,
          Math.min(0.9, baseAlpha),
        );
      }

      // 较开阔时补第二道侧翼短月牙 + 2 颗呼吸泡沫小水珠（100% 复刻参考图稀疏水面漂浮质感）
      if (openness >= 0.46) {
        const sideDir = f.bobSeed % 2 > 1 ? 1 : -1;
        const oppAngle =
          openAngle +
          sideDir * Math.PI * (openness > 0.78 ? 0.82 : 0.56) -
          sway;
        const subSpan = 0.42 + openness * 0.26;
        const subWidth = (3.4 + openness * 2.4) * (0.9 - breathe * 0.1);
        if (isAngleClearOfNeighbors(oppAngle, rx * 1.03, ry * 1.03)) {
          drawTaperedCrescentArcAt(
            g,
            f.x,
            f.y + 1.5,
            rx * 1.03,
            ry * 1.03,
            oppAngle - subSpan * 0.5,
            oppAngle + subSpan * 0.5,
            subWidth,
            arcColor,
            Math.min(0.78, baseAlpha * 0.82),
          );
        }

        // 2 颗轻巧白泡点，随水波轻晃（同样避开邻果）
        g.lineStyle(0);
        const beadA1 = primaryMid + primarySpan * 0.62;
        const beadDist1 = rx * (1.08 + breathe * 0.04);
        if (isAngleClearOfNeighbors(beadA1, beadDist1, beadDist1 * 0.95)) {
          g.beginFill(arcColor, Math.min(0.86, baseAlpha * 0.92));
          g.drawCircle(
            f.x + Math.cos(beadA1) * beadDist1,
            f.y + 1.5 + Math.sin(beadA1) * beadDist1 * 0.95,
            2.1 + openness * 1.25,
          );
          g.endFill();
        }

        if (openness >= 0.64) {
          const beadA2 = primaryMid - primarySpan * 0.68;
          const beadDist2 = rx * (1.12 - breathe2 * 0.04);
          if (isAngleClearOfNeighbors(beadA2, beadDist2, beadDist2 * 0.95)) {
            g.beginFill(arcColor, Math.min(0.78, baseAlpha * 0.82));
            g.drawCircle(
              f.x + Math.cos(beadA2) * beadDist2,
              f.y + 1.5 + Math.sin(beadA2) * beadDist2 * 0.95,
              1.6 + openness * 1.0,
            );
            g.endFill();
          }
        }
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
   * 汤面空旷处持续冒起并扩开的“清透微沸水波圈 + 小气泡”（复刻参考视频里活水不断荡开的感觉）
   */
  spawnOpenSoupRipple(x: number, y: number, color = 0xfff8ee): void {
    while (this.active.length >= MAX_ACTIVE_WATERLINES) {
      this.releaseAt(0);
    }
    const baseAngle = Math.random() * Math.PI * 2;
    const segments: TaperedCrescentSegment[] = [
      { startAngle: baseAngle, span: 1.35, maxWidth: 4.0, radiusJitter: 1.0 },
      { startAngle: baseAngle + 2.1, span: 1.15, maxWidth: 3.4, radiusJitter: 1.04 },
      { startAngle: baseAngle + 4.3, span: 0.95, maxWidth: 3.0, radiusJitter: 0.96 },
      { startAngle: baseAngle + 0.9, span: 1.05, maxWidth: 2.6, radiusJitter: 0.62 },
    ];
    const beads: WaterlineBead[] = [
      { angle: baseAngle + 1.7, radiusMul: 0.92, size: 2.6 },
      { angle: baseAngle + 3.8, radiusMul: 0.72, size: 1.8 },
    ];
    const r = 11 + Math.random() * 8;
    const gfx = this.acquireGraphics();
    gfx.position.set(x, y);
    const item: ActiveWaterlineEffect = {
      gfx,
      x,
      y,
      baseRx: r * 0.55,
      baseRy: r * 0.50,
      expandRx: r * 2.15,
      expandRy: r * 1.98,
      rotation: 0,
      elapsed: 0,
      duration: 1.05 + Math.random() * 0.4,
      baseAlpha: 0.62,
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
