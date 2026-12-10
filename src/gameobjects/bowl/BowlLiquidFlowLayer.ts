import * as PIXI from 'pixi.js';

export interface BowlLiquidFlowPalette {
  /** 碗内壁柔和液面阴影色（真实食物汤底深色，营造碗内液面自然下沉感） */
  innerShadowHex: number;
  /** 窗边自然日光柔反光色（暖白/淡奶白，严禁荧光叠色） */
  sheenHex: number;
  /** 交互扩散柔波纹高光色（细腻奶油白/淡汤色） */
  rippleHex: number;
  /** 交互柔波纹内侧微暗谷影色（增加液面张力立体感） */
  rippleTroughHex: number;
  /** 碗内壁柔暗影基础强度 */
  innerShadowAlpha: number;
  /** 自然窗光柔反光强度（极克制，保留手绘水粉质感） */
  sheenAlpha: number;
}

interface ActiveSoftRipple {
  sprite: PIXI.Sprite;
  troughSprite: PIXI.Sprite;
  elapsed: number;
  delay: number;
  duration: number;
  startScale: number;
  endScale: number;
  baseAlpha: number;
  troughAlpha: number;
  aspectX: number;
  aspectY: number;
}

const MAX_ACTIVE_RIPPLES = 16;

let cachedInnerShadowTex: PIXI.Texture | null = null;
let cachedWindowSheenTex: PIXI.Texture | null = null;
let cachedSoftRingCrestTex: PIXI.Texture | null = null;
let cachedSoftRingTroughTex: PIXI.Texture | null = null;

function createOffscreenCanvas(size: number): HTMLCanvasElement | null {
  const api = typeof wx !== 'undefined' ? wx : null;
  const canvas = api?.createCanvas
    ? (api.createCanvas() as unknown as HTMLCanvasElement)
    : typeof document !== 'undefined'
      ? document.createElement('canvas')
      : null;
  if (!canvas) {
    return null;
  }
  canvas.width = size;
  canvas.height = size;
  return canvas;
}

/**
 * 柔和渐变碗内壁阴影贴图（纯白通道 + 径向平滑 alpha，运行时按汤底深色 tint）：
 * 彻底取代生硬的 lineStyle(12) 矢量圆环，让手绘汤面自然贴合陶瓷碗内沿。
 */
function getInnerShadowTexture(): PIXI.Texture | null {
  if (cachedInnerShadowTex) {
    return cachedInnerShadowTex;
  }
  const size = 256;
  const canvas = createOffscreenCanvas(size);
  const ctx = canvas?.getContext('2d');
  if (!canvas || !ctx) {
    return null;
  }
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const half = (size - 1) * 0.5;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = (x - half) / half;
      const dy = (y - half) / half;
      // 轻微模拟左上自然窗光：左上内壁影略深、右下略轻，增强真实碗内深度
      const dist = Math.hypot(dx, dy);
      const lightBias = 1 - (dx * 0.22 + dy * 0.22);
      let a = 0;
      if (dist <= 1.0 && dist > 0.72) {
        const t = (dist - 0.72) / 0.28;
        const rimRamp = Math.pow(t, 2.35);
        const outerFeather = dist > 0.96 ? Math.max(0, (1.0 - dist) / 0.04) : 1;
        a = Math.max(0, Math.min(1, rimRamp * outerFeather * lightBias));
      }
      const idx = (y * size + x) * 4;
      d[idx] = 255;
      d[idx + 1] = 255;
      d[idx + 2] = 255;
      d[idx + 3] = Math.round(a * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  cachedInnerShadowTex = new PIXI.Texture(PIXI.BaseTexture.from(canvas as unknown as PIXI.ImageSource));
  return cachedInnerShadowTex;
}

/**
 * 极柔和的自然窗光液面漫反射贴图（零硬边、零塑料感，像咖啡馆窗边柔光落在温润奶汤/茶面）
 */
function getWindowSheenTexture(): PIXI.Texture | null {
  if (cachedWindowSheenTex) {
    return cachedWindowSheenTex;
  }
  const size = 256;
  const canvas = createOffscreenCanvas(size);
  const ctx = canvas?.getContext('2d');
  if (!canvas || !ctx) {
    return null;
  }
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const half = (size - 1) * 0.5;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const nx = (x - half) / half;
      const ny = (y - half) / half;
      const dist = Math.hypot(nx, ny);
      if (dist >= 0.98) {
        continue;
      }
      // 柔和的左上斜向自然光晕（宽大高斯衰减，无任何生硬轮廓或几何边）
      const gx = (nx + 0.34) * 1.12;
      const gy = (ny + 0.36) * 1.38;
      // 顺时针微旋让光晕呈柔和自然窗影弧
      const rx = gx * 0.82 + gy * 0.57;
      const ry = -gx * 0.57 + gy * 0.82;
      const mainGlow = Math.exp(-(rx * rx * 2.1 + ry * ry * 4.6));

      // 右下极弱的碗壁反射柔光
      const bx = nx - 0.38;
      const by = ny - 0.36;
      const bounceGlow = Math.exp(-(bx * bx * 5.2 + by * by * 5.2)) * 0.28;

      const edgeFade = dist > 0.8 ? Math.max(0, (0.98 - dist) / 0.18) : 1;
      const a = Math.max(0, Math.min(1, (mainGlow + bounceGlow) * edgeFade));

      const idx = (y * size + x) * 4;
      d[idx] = 255;
      d[idx + 1] = 255;
      d[idx + 2] = 255;
      d[idx + 3] = Math.round(a * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  cachedWindowSheenTex = new PIXI.Texture(PIXI.BaseTexture.from(canvas as unknown as PIXI.ImageSource));
  return cachedWindowSheenTex;
}

/**
 * 柔和羽化的真实液面波峰环贴图（192×192）：
 * - 非生硬矢量圆线：采用宽柔高斯环 + 受光方向强弱过渡 + 极轻微有机起伏，
 *   扩散时呈现真实的温润液面张力涟漪，完全融入日系水粉手绘汤面！
 */
function getSoftRingCrestTexture(): PIXI.Texture | null {
  if (cachedSoftRingCrestTex) {
    return cachedSoftRingCrestTex;
  }
  const size = 192;
  const canvas = createOffscreenCanvas(size);
  const ctx = canvas?.getContext('2d');
  if (!canvas || !ctx) {
    return null;
  }
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const half = (size - 1) * 0.5;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const nx = (x - half) / half;
      const ny = (y - half) / half;
      const angle = Math.atan2(ny, nx);
      // 极轻有机半径微扰（让波纹更像真实液体而非圆规画出的铁丝圈）
      const wobble =
        Math.sin(angle * 3 + 0.6) * 0.018 +
        Math.cos(angle * 5 - 1.1) * 0.011;
      const r = Math.hypot(nx, ny) + wobble;

      // 主柔和波峰（峰值在 r=0.76，宽柔高斯羽化）
      const crest = Math.exp(-Math.pow((r - 0.76) / 0.075, 2));
      // 次级极柔和尾波（r=0.58，弱 38%）
      const trail = Math.exp(-Math.pow((r - 0.57) / 0.09, 2)) * 0.34;
      // 自然定向光：受光一侧（左上）波峰柔亮、背光一侧自然变淡，避免呆板等亮整圆
      const dirLight = 0.52 + 0.48 * Math.cos(angle + Math.PI * 0.72);
      const outerClip = r > 0.92 ? Math.max(0, (1.0 - r) / 0.08) : 1;
      const a = Math.max(0, Math.min(1, (crest * dirLight + trail * (0.6 + 0.4 * dirLight)) * outerClip));

      const idx = (y * size + x) * 4;
      d[idx] = 255;
      d[idx + 1] = 255;
      d[idx + 2] = 255;
      d[idx + 3] = Math.round(a * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  cachedSoftRingCrestTex = new PIXI.Texture(PIXI.BaseTexture.from(canvas as unknown as PIXI.ImageSource));
  return cachedSoftRingCrestTex;
}

/**
 * 配套的柔和液面波谷暗影环贴图（位于波峰内侧偏背光面，给水波真实液面起伏感而非纯白贴纸）
 */
function getSoftRingTroughTexture(): PIXI.Texture | null {
  if (cachedSoftRingTroughTex) {
    return cachedSoftRingTroughTex;
  }
  const size = 192;
  const canvas = createOffscreenCanvas(size);
  const ctx = canvas?.getContext('2d');
  if (!canvas || !ctx) {
    return null;
  }
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const half = (size - 1) * 0.5;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const nx = (x - half) / half;
      const ny = (y - half) / half;
      const angle = Math.atan2(ny, nx);
      const wobble =
        Math.sin(angle * 3 + 0.6) * 0.018 +
        Math.cos(angle * 5 - 1.1) * 0.011;
      const r = Math.hypot(nx, ny) + wobble;

      const trough = Math.exp(-Math.pow((r - 0.69) / 0.075, 2));
      const shadowSide = 0.42 + 0.58 * Math.cos(angle - Math.PI * 0.28);
      const outerClip = r > 0.9 ? Math.max(0, (1.0 - r) / 0.1) : 1;
      const a = Math.max(0, Math.min(1, trough * shadowSide * outerClip));

      const idx = (y * size + x) * 4;
      d[idx] = 255;
      d[idx + 1] = 255;
      d[idx + 2] = 255;
      d[idx + 3] = Math.round(a * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  cachedSoftRingTroughTex = new PIXI.Texture(PIXI.BaseTexture.from(canvas as unknown as PIXI.ImageSource));
  return cachedSoftRingTroughTex;
}

/**
 * 真实美食汤面渲染控制器（彻底摒弃假泳池焦散平铺网、荧光 ADD 叠色与生硬矢量圆圈）：
 * - deepFlowLayer：挂载平滑高斯羽化的碗内沿接触阴影 + 极克制自然窗光柔反光，保护手绘汤底原本的食物质感；
 * - surfaceCausticLayer：仅在真实交互（捞果、破水上浮、搅拌）时播放真 1:1 俯视柔和羽化波峰/波谷涟漪。
 */
export class BowlLiquidFlowController {
  readonly deepFlowLayer = new PIXI.Container();
  readonly surfaceCausticLayer = new PIXI.Container();

  private readonly rippleMask = new PIXI.Graphics();
  private readonly rippleContainer = new PIXI.Container();
  private innerShadowSprite: PIXI.Sprite | null = null;
  private windowSheenSprite: PIXI.Sprite | null = null;

  private readonly activeRipples: ActiveSoftRipple[] = [];
  private readonly spritePool: PIXI.Sprite[] = [];

  private centerX = 0;
  private centerY = 0;
  private rx = 300;
  private ry = 280;
  private elapsedSec = 0;
  private flowSurge = 0;
  private stirRippleAccumSec = 0;

  private palette: BowlLiquidFlowPalette = {
    innerShadowHex: 0x4c5d2c,
    sheenHex: 0xfffdf7,
    rippleHex: 0xfffaf0,
    rippleTroughHex: 0x5c6d3a,
    innerShadowAlpha: 0.22,
    sheenAlpha: 0.1,
  };

  constructor() {
    this.deepFlowLayer.eventMode = 'none';
    this.surfaceCausticLayer.eventMode = 'none';
    this.rippleContainer.eventMode = 'none';
    this.rippleMask.eventMode = 'none';
    this.rippleMask.renderable = false;

    const shadowTex = getInnerShadowTexture();
    if (shadowTex) {
      this.innerShadowSprite = new PIXI.Sprite(shadowTex);
      this.innerShadowSprite.anchor.set(0.5);
      this.innerShadowSprite.eventMode = 'none';
      this.deepFlowLayer.addChild(this.innerShadowSprite);
    }

    const sheenTex = getWindowSheenTexture();
    if (sheenTex) {
      this.windowSheenSprite = new PIXI.Sprite(sheenTex);
      this.windowSheenSprite.anchor.set(0.5);
      this.windowSheenSprite.eventMode = 'none';
      this.deepFlowLayer.addChild(this.windowSheenSprite);
    }

    this.rippleContainer.mask = this.rippleMask;
    this.surfaceCausticLayer.addChild(this.rippleContainer, this.rippleMask);
  }

  configure(
    centerX: number,
    centerY: number,
    rx: number,
    ry: number,
    palette: BowlLiquidFlowPalette,
  ): void {
    this.centerX = centerX;
    this.centerY = centerY;
    this.rx = Math.max(40, rx);
    this.ry = Math.max(40, ry);
    this.palette = { ...palette };

    if (this.innerShadowSprite) {
      this.innerShadowSprite.position.set(centerX, centerY);
      this.innerShadowSprite.width = this.rx * 2.02;
      this.innerShadowSprite.height = this.ry * 2.02;
      this.innerShadowSprite.tint = palette.innerShadowHex;
      this.innerShadowSprite.alpha = palette.innerShadowAlpha;
    }

    if (this.windowSheenSprite) {
      this.windowSheenSprite.position.set(centerX, centerY);
      this.windowSheenSprite.width = this.rx * 1.94;
      this.windowSheenSprite.height = this.ry * 1.94;
      this.windowSheenSprite.tint = palette.sheenHex;
      this.windowSheenSprite.alpha = palette.sheenAlpha;
    }

    this.rippleMask.clear();
    this.rippleMask.beginFill(0xffffff, 1);
    this.rippleMask.drawEllipse(centerX, centerY, this.rx * 0.975, this.ry * 0.975);
    this.rippleMask.endFill();
  }

  triggerSurge(strength = 1.0): void {
    this.flowSurge = Math.min(1.6, Math.max(this.flowSurge, strength));
  }

  /**
   * 产生一组柔和羽化的真实俯视圆形涟漪（波峰 + 极轻波谷影，零生硬矢量线框）：
   * 仅在玩家捞果、水果破水上浮、搅拌打乱时触发。
   */
  spawnSoftRipple(
    x: number,
    y: number,
    options?: {
      startRadius?: number;
      endRadius?: number;
      durationSec?: number;
      alpha?: number;
      count?: number;
      tintHex?: number;
    },
  ): void {
    const crestTex = getSoftRingCrestTexture();
    const troughTex = getSoftRingTroughTexture();
    if (!crestTex || !troughTex) {
      return;
    }
    const count = Math.max(1, Math.min(2, options?.count ?? 2));
    const startRadius = Math.max(12, options?.startRadius ?? 22);
    const endRadius = Math.max(startRadius + 18, options?.endRadius ?? 78);
    const baseDuration = options?.durationSec ?? 0.62;
    const baseAlpha = options?.alpha ?? 0.34;
    const crestTint = options?.tintHex ?? this.palette.rippleHex;
    const troughTint = this.palette.rippleTroughHex;

    // 纹理峰值在 r=0.76 * (192/2) = 73px 处
    const refPeakPx = 73;

    for (let i = 0; i < count; i += 1) {
      while (this.activeRipples.length >= MAX_ACTIVE_RIPPLES) {
        this.releaseRippleAt(0);
      }
      const spCrest = this.acquireSprite(crestTex);
      const spTrough = this.acquireSprite(troughTex);
      const rot = Math.random() * Math.PI * 2;
      spCrest.position.set(x, y);
      spCrest.rotation = rot;
      spCrest.tint = crestTint;
      spCrest.alpha = 0;

      spTrough.position.set(x, y);
      spTrough.rotation = rot;
      spTrough.tint = troughTint;
      spTrough.alpha = 0;

      const scaleMul = i === 0 ? 1 : 1.18;
      const aspectX = 0.96 + Math.random() * 0.08;
      const aspectY = 0.96 + Math.random() * 0.08;

      this.activeRipples.push({
        sprite: spCrest,
        troughSprite: spTrough,
        elapsed: 0,
        delay: i * 0.095,
        duration: baseDuration + i * 0.14,
        startScale: (startRadius / refPeakPx) * (i === 0 ? 1 : 0.85),
        endScale: (endRadius / refPeakPx) * scaleMul,
        baseAlpha: baseAlpha * (i === 0 ? 1 : 0.62),
        troughAlpha: baseAlpha * (i === 0 ? 0.36 : 0.22),
        aspectX,
        aspectY,
      });
    }
  }

  clearRipples(): void {
    while (this.activeRipples.length > 0) {
      this.releaseRippleAt(this.activeRipples.length - 1);
    }
  }

  update(dtSec: number, isShuffling = false): void {
    const dt = Math.min(0.05, Math.max(0, dtSec));
    this.elapsedSec += dt;
    this.flowSurge = Math.max(0, this.flowSurge - dt * 1.4);
    const t = this.elapsedSec;

    // 极轻柔的窗光自然呼吸（几乎不察觉的温润微动，保留手绘汤面高级感）
    if (this.windowSheenSprite) {
      const surge = this.flowSurge * 0.03 + (isShuffling ? 0.04 : 0);
      this.windowSheenSprite.position.set(
        this.centerX + Math.sin(t * 0.55) * 4,
        this.centerY + Math.cos(t * 0.48) * 3,
      );
      this.windowSheenSprite.rotation = Math.sin(t * 0.36) * 0.04;
      this.windowSheenSprite.alpha =
        (this.palette.sheenAlpha + surge) * (0.88 + Math.sin(t * 0.82) * 0.12);
    }

    // 搅拌打乱时才在碗内释放柔和羽化圆涟漪（平时静止绝不刷假波纹）
    if (isShuffling) {
      this.stirRippleAccumSec += dt;
      if (this.stirRippleAccumSec >= 0.24) {
        this.stirRippleAccumSec = 0;
        const a = Math.random() * Math.PI * 2;
        const d = Math.sqrt(Math.random()) * 0.56;
        this.spawnSoftRipple(
          this.centerX + Math.cos(a) * this.rx * d,
          this.centerY + Math.sin(a) * this.ry * d,
          { startRadius: 18, endRadius: 84, durationSec: 0.68, alpha: 0.28, count: 1 },
        );
      }
    } else {
      this.stirRippleAccumSec = 0;
    }

    for (let i = this.activeRipples.length - 1; i >= 0; i -= 1) {
      const r = this.activeRipples[i]!;
      r.elapsed += dt;
      if (r.elapsed < r.delay) {
        continue;
      }
      const u = (r.elapsed - r.delay) / r.duration;
      if (u >= 1) {
        this.releaseRippleAt(i);
        continue;
      }
      // 平滑减速扩散（easeOutQuart），前 16% 柔滑淡入、后 84% 自然消散
      const ease = 1 - Math.pow(1 - u, 3.2);
      const fadeIn = Math.min(1, u / 0.16);
      const fadeOut = Math.pow(1 - Math.max(0, (u - 0.16) / 0.84), 1.45);
      const env = fadeIn * fadeOut;

      const scale = r.startScale + (r.endScale - r.startScale) * ease;
      r.sprite.visible = true;
      r.sprite.scale.set(scale * r.aspectX, scale * r.aspectY);
      r.sprite.alpha = r.baseAlpha * env;

      r.troughSprite.visible = true;
      r.troughSprite.scale.set(scale * r.aspectX, scale * r.aspectY);
      r.troughSprite.alpha = r.troughAlpha * env;
    }
  }

  private acquireSprite(tex: PIXI.Texture): PIXI.Sprite {
    const reused = this.spritePool.pop();
    if (reused) {
      reused.texture = tex;
      reused.visible = false;
      reused.alpha = 0;
      return reused;
    }
    const sp = new PIXI.Sprite(tex);
    sp.anchor.set(0.5);
    sp.eventMode = 'none';
    sp.visible = false;
    this.rippleContainer.addChild(sp);
    return sp;
  }

  private releaseRippleAt(index: number): void {
    const r = this.activeRipples[index];
    if (!r) {
      return;
    }
    r.sprite.visible = false;
    r.sprite.alpha = 0;
    r.troughSprite.visible = false;
    r.troughSprite.alpha = 0;
    this.spritePool.push(r.sprite, r.troughSprite);
    this.activeRipples.splice(index, 1);
  }

  destroy(): void {
    this.clearRipples();
    this.spritePool.length = 0;
    this.deepFlowLayer.destroy({ children: true });
    this.surfaceCausticLayer.destroy({ children: true });
  }
}
