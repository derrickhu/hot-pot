import * as PIXI from 'pixi.js';

interface AnimeTeardropSegment {
  startAngle: number;
  span: number;
  bulbWidth: number;
  radiusJitter: number;
  /** 1 = 起点饱满水滴头向终点拉尖；-1 = 反向 */
  direction: 1 | -1;
}

interface ActiveSplashEffect {
  gfx: PIXI.Graphics;
  x: number;
  y: number;
  baseR: number;
  expandR: number;
  elapsed: number;
  duration: number;
  baseAlpha: number;
  color: number;
  segments: AnimeTeardropSegment[];
  beads: Array<{ angle: number; distMul: number; size: number; hollow: boolean }>;
}

export interface PersistentSurfaceFruitAnchor {
  x: number;
  y: number;
  radius: number;
  bobSeed: number;
  soupDepth: number;
  isMid?: boolean;
  isSubmerged?: boolean;
}

const MAX_ACTIVE_SPLASHES = 18;

/**
 * 100% 复刻目标参考图中午餐肉 / 豆腐 / 螃蟹周围的「日系美食动画水滴尾翼破水弧」：
 * - 一端是饱满圆润的水滴圆肚（6~10px），沿食材轮廓优雅弯曲并向另一端锐利收尖成 0；
 * - 干净利落的奶油白实色填充（纯 beginFill 多边形，零锯齿、零死板等宽线框），一眼立出“食材正漂浮在丰润沸汤/果茶里”！
 */
function drawAnimeTeardropSplashArc(
  g: PIXI.Graphics,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  a0: number,
  a1: number,
  bulbWidth: number,
  direction: 1 | -1,
  color: number,
  alpha: number,
): void {
  if (alpha <= 0.02 || bulbWidth <= 0.5) {
    return;
  }
  const steps = 12;
  const outerPts: number[] = [];
  const innerPts: number[] = [];

  for (let s = 0; s <= steps; s += 1) {
    const rawU = s / steps;
    const u = direction > 0 ? rawU : 1 - rawU;
    const a = a0 + (a1 - a0) * rawU;
    // 对标目标参考图更饱满肥润的日系手绘水滴破水弧：在 u≈0.26 处形成圆润饱满大波肚，向尾端顺滑拉尖收锋
    const headRound = Math.pow(Math.sin(Math.min(1, u / 0.32) * Math.PI * 0.5), 0.65);
    const tailTaper = Math.pow(Math.max(0, 1 - u), 1.15);
    const profile = u < 0.32 ? headRound * (0.72 + 0.28 * tailTaper) : tailTaper * 1.32;
    const halfW = Math.min(1, profile) * (bulbWidth * 0.5);

    // 饱满波肚端略微向外翻卷，像真实沸汤在食材边缘掀起的饱满浪花
    const radialKick = u < 0.38 ? Math.sin((u / 0.38) * Math.PI) * bulbWidth * 0.18 : 0;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    outerPts.push(cx + ca * (rx + radialKick + halfW), cy + sa * (ry + radialKick + halfW));
    innerPts.push(cx + ca * Math.max(2, rx + radialKick - halfW), cy + sa * Math.max(2, ry + radialKick - halfW));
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
 * 绘制目标参考图同款精致小水珠 / 空心微泡（点缀在水滴破水弧两端）
 */
function drawAnimeWaterBead(
  g: PIXI.Graphics,
  x: number,
  y: number,
  radius: number,
  hollow: boolean,
  color: number,
  alpha: number,
): void {
  if (alpha <= 0.02 || radius < 0.8) {
    return;
  }
  if (hollow && radius >= 2.2) {
    g.lineStyle(1.9, color, alpha * 0.95);
    g.beginFill(color, alpha * 0.26);
    g.drawCircle(x, y, radius);
    g.endFill();
    g.lineStyle(0);
  } else {
    g.lineStyle(0);
    g.beginFill(color, alpha);
    g.drawCircle(x, y, radius);
    g.endFill();
  }
}

/**
 * 对标目标参考图的「食材贴边手绘水滴破水波 + 微泡」特效层（对象池复用，60fps 零 GC）：
 * - 每颗浮在水面的水果外缘都有 2~3 道饱满利落的日系奶油白水滴弯弧 + 精致空/实心微泡，随浮沉轻快呼吸；
 * - 半浸/水下水果周围自带轻盈半透明小水泡与柔波（对齐参考图中水下西兰花的细腻气泡感）；
 * - 捞起破水与浮出瞬间绽放明快水滴浪花。
 */
export class BowlWaterlineFxLayer extends PIXI.Container {
  private readonly persistentGfx = new PIXI.Graphics();
  private readonly active: ActiveSplashEffect[] = [];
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
   * 为锅内每颗浮果与半浸/水下果实时绘制对标目标图的「饱满水滴破水弧 + 小水泡」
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

    const isPointClearOfOtherFruits = (
      selfIdx: number,
      px: number,
      py: number,
      clearanceRatio: number,
    ): boolean => {
      for (let j = 0; j < count; j += 1) {
        if (j === selfIdx) continue;
        const o = fruits[j]!;
        // 仅避开其他表层水果的中心区（允许水波自然贴近半浸/水下水果，杜绝密碗时水波全消失！）
        if (o.isSubmerged) continue;
        const clearR = Math.max(20, o.radius) * clearanceRatio;
        const dx = px - o.x;
        const dy = py - o.y;
        if (dx * dx + dy * dy < clearR * clearR) {
          return false;
        }
      }
      return true;
    };

    for (let i = 0; i < count; i += 1) {
      const f = fruits[i]!;
      const r = Math.max(24, f.radius);
      const phase = timeSec * 2.15 + f.bobSeed * 2.4;
      const breathe = Math.sin(phase);
      const sway = Math.cos(phase * 0.78 + 0.9) * 0.14;

      // 1. 深层水下果（对齐目标图水下西兰花）：1 道半透柔和下浸水波弧 + 2~3 颗精致空心/实心小泡
      if (f.isSubmerged) {
        const baseA = f.bobSeed * 1.9 + sway * 0.6;
        const dist = r * (1.06 + breathe * 0.035);
        const arcMx = f.x + Math.cos(baseA + 1.1) * dist;
        const arcMy = f.y + Math.sin(baseA + 1.1) * dist;
        if (isPointClearOfOtherFruits(i, arcMx, arcMy, 0.95)) {
          drawAnimeTeardropSplashArc(
            g,
            f.x,
            f.y,
            dist,
            dist * 0.98,
            baseA + 0.72,
            baseA + 1.48,
            5.8,
            1,
            arcColor,
            0.52,
          );
        }
        const bx1 = f.x + Math.cos(baseA) * dist;
        const by1 = f.y + Math.sin(baseA) * dist;
        if (isPointClearOfOtherFruits(i, bx1, by1, 0.95)) {
          drawAnimeWaterBead(g, bx1, by1, 3.6 + breathe * 0.4, true, arcColor, 0.72);
        }
        const bx2 = f.x + Math.cos(baseA + 2.35) * (dist * 1.07);
        const by2 = f.y + Math.sin(baseA + 2.35) * (dist * 1.07);
        if (isPointClearOfOtherFruits(i, bx2, by2, 0.95)) {
          drawAnimeWaterBead(g, bx2, by2, 2.5, false, arcColor, 0.64);
        }
        const bx3 = f.x + Math.cos(baseA - 1.95) * (dist * 1.02);
        const by3 = f.y + Math.sin(baseA - 1.95) * (dist * 1.02);
        if (isPointClearOfOtherFruits(i, bx3, by3, 0.95)) {
          drawAnimeWaterBead(g, bx3, by3, 2.8, true, arcColor, 0.6);
        }
        continue;
      }

      // 2. 表层 & 中层浮果：100% 对标目标图午餐肉/豆腐，紧贴水果外墨线（1.07x 零浮空断层）绘制 2 道饱满厚润奶油白水滴破水弧 + 外层小尾波 + 空/实心微泡，且粗细随大果/小果半径自适应缩放！
      const isMid = Boolean(f.isMid);
      const sizeScale = Math.max(0.76, Math.min(1.24, r / 58));
      const baseAlpha = (isMid ? 0.74 : 0.96) * (0.92 + breathe * 0.08);
      const rx = r * (1.07 + breathe * 0.026);
      const ry = r * (1.05 + breathe * 0.026);

      // 优先选择背离邻果、露汤最开阔的方向作为主破水弧，同时对侧补第二道呼应弧
      let repelX = 0;
      let repelY = 0;
      for (let j = 0; j < count; j += 1) {
        if (i === j) continue;
        const o = fruits[j]!;
        if (o.isSubmerged) continue;
        const dx = f.x - o.x;
        const dy = f.y - o.y;
        const reach = (r + o.radius) * 1.55;
        const d2 = dx * dx + dy * dy;
        if (d2 >= reach * reach || d2 < 1) continue;
        const d = Math.sqrt(d2);
        const w = 1 - d / reach;
        repelX += (dx / d) * w;
        repelY += (dy / d) * w;
      }

      const primaryBase =
        repelX * repelX + repelY * repelY > 0.02
          ? Math.atan2(repelY, repelX)
          : Math.PI * 0.62 + Math.sin(f.bobSeed * 2.7) * 0.6;

      // 三组候选方位：主露汤侧、对侧偏下、侧翼短弧（每颗浮果稳稳呈现 2 道主水滴弧 + 2~3 颗小水泡！）
      const arcSpecs: Array<{
        angle: number;
        span: number;
        width: number;
        dir: 1 | -1;
        alphaMul: number;
        rMul: number;
      }> = [
        {
          angle: primaryBase + sway,
          span: 0.84 + Math.sin(phase * 0.6) * 0.08,
          width: (isMid ? 8.2 : 12.4) * sizeScale * (0.92 + breathe * 0.1),
          dir: f.bobSeed % 2 > 1 ? 1 : -1,
          alphaMul: 1.0,
          rMul: 1.01,
        },
        {
          angle: primaryBase + Math.PI * 0.82 - sway * 0.85,
          span: 0.68 + Math.cos(phase * 0.7) * 0.07,
          width: (isMid ? 6.4 : 9.6) * sizeScale * (0.92 - breathe * 0.08),
          dir: f.bobSeed % 2 > 1 ? -1 : 1,
          alphaMul: 0.9,
          rMul: 1.03,
        },
        {
          angle: primaryBase - Math.PI * 0.74 + sway * 0.6,
          span: 0.52,
          width: (isMid ? 5.2 : 7.6) * sizeScale,
          dir: 1,
          alphaMul: 0.78,
          rMul: 1.04,
        },
      ];

      let drawnArcs = 0;
      for (const spec of arcSpecs) {
        if (drawnArcs >= 2) break;
        const mx = f.x + Math.cos(spec.angle) * rx * spec.rMul;
        const my = f.y + 1.5 + Math.sin(spec.angle) * ry * spec.rMul;
        if (!isPointClearOfOtherFruits(i, mx, my, 0.86)) {
          continue;
        }
        drawAnimeTeardropSplashArc(
          g,
          f.x,
          f.y + 1.5,
          rx * spec.rMul,
          ry * spec.rMul,
          spec.angle - spec.span * 0.5,
          spec.angle + spec.span * 0.5,
          spec.width,
          spec.dir,
          arcColor,
          Math.min(0.96, baseAlpha * spec.alphaMul),
        );
        drawnArcs += 1;

        // 主破水弧外侧补 1 道纤细跟随外涟漪（还原目标图午餐肉/豆腐外圈的双层水波层次！）
        if (drawnArcs === 1 && !isMid) {
          const outerA = spec.angle + (spec.dir > 0 ? 0.16 : -0.16);
          const ox = f.x + Math.cos(outerA) * rx * 1.15;
          const oy = f.y + 1.5 + Math.sin(outerA) * ry * 1.15;
          if (isPointClearOfOtherFruits(i, ox, oy, 0.92)) {
            drawAnimeTeardropSplashArc(
              g,
              f.x,
              f.y + 1.5,
              rx * 1.14,
              ry * 1.14,
              outerA - 0.28,
              outerA + 0.28,
              4.8,
              spec.dir,
              arcColor,
              baseAlpha * 0.74,
            );
          }
        }

        // 紧跟每道水滴弧尾尖点缀 1 颗精致空心微泡 + 1 颗小水珠（100% 还原参考图气泡灵动感！）
        const tipSign = spec.dir > 0 ? 1 : -1;
        const beadA1 = spec.angle + tipSign * (spec.span * 0.62);
        const beadD1 = rx * (spec.rMul + 0.11 + breathe * 0.025);
        const b1x = f.x + Math.cos(beadA1) * beadD1;
        const b1y = f.y + 1.5 + Math.sin(beadA1) * beadD1 * 0.98;
        if (isPointClearOfOtherFruits(i, b1x, b1y, 0.9)) {
          drawAnimeWaterBead(g, b1x, b1y, isMid ? 3.2 : 4.2, true, arcColor, baseAlpha * 0.9);
        }

        const beadA2 = spec.angle - tipSign * (spec.span * 0.66);
        const beadD2 = rx * (spec.rMul + 0.14 - breathe * 0.02);
        const b2x = f.x + Math.cos(beadA2) * beadD2;
        const b2y = f.y + 1.5 + Math.sin(beadA2) * beadD2 * 0.98;
        if (isPointClearOfOtherFruits(i, b2x, b2y, 0.9)) {
          drawAnimeWaterBead(g, b2x, b2y, isMid ? 2.2 : 2.9, false, arcColor, baseAlpha * 0.88);
        }
      }

      // 密碗兜底：即便位于碗心的表层浮果也被邻果紧挨，仍在最开阔方位保底绘制 1 道短促湿润破水弧，杜绝“干贴纸感”
      if (drawnArcs === 0 && !isMid) {
        const fb = arcSpecs[0]!;
        const fmx = f.x + Math.cos(fb.angle) * rx * 0.96;
        const fmy = f.y + 1.5 + Math.sin(fb.angle) * ry * 0.96;
        if (isPointClearOfOtherFruits(i, fmx, fmy, 0.6)) {
          drawAnimeTeardropSplashArc(
            g,
            f.x,
            f.y + 1.5,
            rx * 0.98,
            ry * 0.98,
            fb.angle - 0.36,
            fb.angle + 0.36,
            8.4,
            fb.dir,
            arcColor,
            Math.min(0.9, baseAlpha * 0.92),
          );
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
   * 捞起(scoop)与破水上浮(surface)瞬间绽放 2~3 道明快水滴浪花弧 + 精致气泡
   */
  spawnFruitWaterline(
    x: number,
    y: number,
    radius: number,
    color = 0xfffdf6,
    intensity: 'ambient' | 'surface' | 'scoop' = 'scoop',
  ): void {
    if (intensity === 'ambient') {
      return;
    }
    while (this.active.length >= MAX_ACTIVE_SPLASHES) {
      this.releaseAt(0);
    }

    const isScoop = intensity === 'scoop';
    const segCount = isScoop ? 3 : 2;
    const segments: AnimeTeardropSegment[] = [];
    const baseOffset = Math.random() * Math.PI * 2;
    const sector = (Math.PI * 2) / segCount;
    for (let i = 0; i < segCount; i += 1) {
      segments.push({
        startAngle: baseOffset + i * sector + (Math.random() - 0.5) * 0.4,
        span: isScoop ? 0.62 + Math.random() * 0.28 : 0.52 + Math.random() * 0.24,
        bulbWidth: isScoop ? 7.8 + Math.random() * 2.2 : 5.4 + Math.random() * 1.4,
        radiusJitter: 0.94 + Math.random() * 0.12,
        direction: i % 2 === 0 ? 1 : -1,
      });
    }

    const beadCount = isScoop ? 4 : 2;
    const beads: Array<{ angle: number; distMul: number; size: number; hollow: boolean }> = [];
    for (let i = 0; i < beadCount; i += 1) {
      beads.push({
        angle: baseOffset + (Math.PI * 2 * i) / beadCount + Math.random() * 0.4,
        distMul: 1.06 + Math.random() * 0.22,
        size: isScoop ? 2.4 + Math.random() * 1.8 : 2.0 + Math.random() * 1.2,
        hollow: i % 2 === 0,
      });
    }

    const r = Math.max(20, radius);
    const gfx = this.acquireGraphics();
    gfx.position.set(x, y);

    const item: ActiveSplashEffect = {
      gfx,
      x,
      y,
      baseR: r * (isScoop ? 0.68 : 0.78),
      expandR: r * (isScoop ? 0.72 : 0.36),
      elapsed: 0,
      duration: isScoop ? 0.48 : 0.58,
      baseAlpha: isScoop ? 0.9 : 0.66,
      color,
      segments,
      beads,
    };

    this.active.push(item);
    this.redrawItem(item, 0);
  }

  spawnOpenSoupRipple(_x: number, _y: number, _color = 0xfffdf6): void {}

  spawnSimmerBubbleBurst(_x: number, _y: number, _color = 0xfffdf6): void {}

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

  private redrawItem(item: ActiveSplashEffect, t: number): void {
    const g = item.gfx;
    g.clear();
    const ease = 1 - Math.pow(1 - t, 2.8);
    const fadeIn = Math.min(1, t / 0.14);
    const fadeOut = Math.pow(1 - Math.max(0, (t - 0.14) / 0.86), 1.35);
    const alpha = item.baseAlpha * fadeIn * fadeOut;
    if (alpha <= 0.02) {
      return;
    }

    const rad = item.baseR + item.expandR * ease;
    const widthScale = 1 - ease * 0.45;

    for (const seg of item.segments) {
      const sr = rad * seg.radiusJitter;
      const drift = ease * 0.12 * seg.direction;
      drawAnimeTeardropSplashArc(
        g,
        0,
        0,
        sr,
        sr,
        seg.startAngle + drift,
        seg.startAngle + seg.span + drift,
        seg.bulbWidth * widthScale,
        seg.direction,
        item.color,
        alpha,
      );
    }

    for (const b of item.beads) {
      const dist = rad * b.distMul * (0.92 + ease * 0.24);
      const bx = Math.cos(b.angle) * dist;
      const by = Math.sin(b.angle) * dist;
      drawAnimeWaterBead(g, bx, by, Math.max(1.0, b.size * (1 - ease * 0.35)), b.hollow, item.color, alpha * 0.9);
    }
  }
}
