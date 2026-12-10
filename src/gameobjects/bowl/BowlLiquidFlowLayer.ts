import * as PIXI from 'pixi.js';

export interface BowlLiquidFlowPalette {
  /** 深汤底流云高光色（暖金/清青/冰蓝等透明折射光） */
  currentLightHex: number;
  /** 深汤底暗流色（柔化暗部深度） */
  currentDeepHex: number;
  /** 水面焦散流光色（ADD 叠加在深层/中层水果上方的透亮水光网） */
  causticHex: number;
  /** 碗内沿液面张力高光色 */
  meniscusHex: number;
  /** 深流层基础不透明度 */
  currentAlpha: number;
  /** 焦散网基础不透明度 */
  causticAlpha: number;
}

const TAU = Math.PI * 2;

let cachedCausticTexture: PIXI.Texture | null = null;
let cachedCurrentTexture: PIXI.Texture | null = null;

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
 * 2π 严格周期的清透水波焦散网贴图（零接缝平铺，纯透明底 + 柔亮折射丝光）：
 * 配合 BLEND_MODES.ADD 跨方向平移时，像真实阳光透过清透果茶/清汤在水底晃动的晶莹光网。
 */
function getCausticWebTexture(): PIXI.Texture | null {
  if (cachedCausticTexture) {
    return cachedCausticTexture;
  }
  const size = 256;
  const canvas = createOffscreenCanvas(size);
  const ctx = canvas?.getContext('2d');
  if (!canvas || !ctx) {
    return null;
  }
  const img = ctx.createImageData(size, size);
  const d = img.data;

  for (let y = 0; y < size; y += 1) {
    const ny = (y / size) * TAU;
    for (let x = 0; x < size; x += 1) {
      const nx = (x / size) * TAU;
      // 周期域扭曲：形成有机液面折射网格，杜绝机械棋盘格
      const wx = nx + 0.52 * Math.sin(ny * 2 + 0.6) + 0.28 * Math.cos(nx - ny * 2);
      const wy = ny + 0.52 * Math.cos(nx * 2 - 0.4) + 0.28 * Math.sin(ny + nx * 2);

      const ridgeA = 1 - Math.abs(Math.sin(wx * 2.0 + wy * 1.0));
      const ridgeB = 1 - Math.abs(Math.sin(wx * 1.0 - wy * 2.0 + 1.15));
      const ridgeC = 1 - Math.abs(Math.cos(wx * 2.0 + wy * 2.0 - 0.7));

      // 锐化亮脊、保持大部分区域 100% 全透明，确保叠加后只增清透水光、绝不糊浊汤色
      const caust =
        Math.pow(ridgeA * ridgeB, 2.2) * 0.72 +
        Math.pow(ridgeB * ridgeC, 2.8) * 0.42;
      const intensity = Math.max(0, Math.min(1, (caust - 0.14) * 1.55));
      const a = Math.round(intensity * 235);

      const idx = (y * size + x) * 4;
      d[idx] = 255;
      d[idx + 1] = 255;
      d[idx + 2] = 255;
      d[idx + 3] = a;
    }
  }
  ctx.putImageData(img, 0, 0);
  const baseTex = PIXI.BaseTexture.from(canvas as unknown as PIXI.ImageSource);
  baseTex.wrapMode = PIXI.WRAP_MODES.REPEAT;
  cachedCausticTexture = new PIXI.Texture(baseTex);
  return cachedCausticTexture;
}

/**
 * 2π 严格周期的清透热对流/柔波云纹贴图（宽阔柔和的半透液流带，零接缝滚动）
 */
function getCurrentCloudTexture(): PIXI.Texture | null {
  if (cachedCurrentTexture) {
    return cachedCurrentTexture;
  }
  const size = 256;
  const canvas = createOffscreenCanvas(size);
  const ctx = canvas?.getContext('2d');
  if (!canvas || !ctx) {
    return null;
  }
  const img = ctx.createImageData(size, size);
  const d = img.data;

  for (let y = 0; y < size; y += 1) {
    const ny = (y / size) * TAU;
    for (let x = 0; x < size; x += 1) {
      const nx = (x / size) * TAU;
      const dx = 0.65 * Math.sin(ny + Math.cos(nx));
      const dy = 0.65 * Math.cos(nx - Math.sin(ny));
      // 严格整数倍 2π 谐波（杜绝任何平铺横纵接缝！）
      const w1 = Math.sin(nx + dx + ny) * 0.5 + 0.5;
      const w2 = Math.cos(ny * 2 - dy - nx) * 0.5 + 0.5;
      const w3 = Math.sin(nx * 2 - ny + dx * 0.8) * 0.5 + 0.5;
      const cloud = Math.pow(w1 * 0.52 + w2 * 0.30 + w3 * 0.18, 1.85);
      const a = Math.round(Math.max(0, Math.min(1, (cloud - 0.22) * 1.45)) * 200);

      const idx = (y * size + x) * 4;
      d[idx] = 255;
      d[idx + 1] = 255;
      d[idx + 2] = 255;
      d[idx + 3] = a;
    }
  }
  ctx.putImageData(img, 0, 0);
  const baseTex = PIXI.BaseTexture.from(canvas as unknown as PIXI.ImageSource);
  baseTex.wrapMode = PIXI.WRAP_MODES.REPEAT;
  cachedCurrentTexture = new PIXI.Texture(baseTex);
  return cachedCurrentTexture;
}

/**
 * 绘制两头尖的细腻液面张力高光弯月（模拟清透汤面贴近陶瓷碗沿时的反光液膜）
 */
function drawMeniscusArc(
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
  const steps = 18;
  const outer: number[] = [];
  const inner: number[] = [];
  for (let s = 0; s <= steps; s += 1) {
    const u = s / steps;
    const a = a0 + (a1 - a0) * u;
    const hw = Math.pow(Math.sin(u * Math.PI), 0.78) * (maxWidth * 0.5);
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    outer.push(cx + ca * (rx + hw), cy + sa * (ry + hw));
    inner.push(cx + ca * Math.max(2, rx - hw), cy + sa * Math.max(2, ry - hw));
  }
  g.lineStyle(0);
  g.beginFill(color, alpha);
  g.moveTo(outer[0]!, outer[1]!);
  for (let i = 2; i < outer.length; i += 2) {
    g.lineTo(outer[i]!, outer[i + 1]!);
  }
  for (let i = inner.length - 2; i >= 0; i -= 2) {
    g.lineTo(inner[i]!, inner[i + 1]!);
  }
  g.closePath();
  g.endFill();
}

/**
 * 实时清透活水流动引擎（双层解耦：深汤对流层 + 水下焦散高光层，零自定义 Shader 兼容风险，60fps 零 GC）：
 * - deepFlowLayer：挂在 soupSprite 上方、底层水果下方，驱动两层无接缝对流柔波云纹持续平流漂移，
 *   让露出的清透汤底真正“在流动”，彻底告别静态旋转唱片感；
 * - surfaceCausticLayer：挂在中/底层水果上方、表层浮果下方，以 ADD 叠加双层跨向滚动的阳光水波焦散网 +
 *   沿碗内壁微微呼吸游动的玻璃液面张力高光弧，一眼立出“清透、晶莹、水下有光影流动”的顶级质感！
 */
export class BowlLiquidFlowController {
  readonly deepFlowLayer = new PIXI.Container();
  readonly surfaceCausticLayer = new PIXI.Container();

  private readonly deepMask = new PIXI.Graphics();
  private readonly causticMask = new PIXI.Graphics();
  private readonly meniscusGfx = new PIXI.Graphics();

  private currentTileA: PIXI.TilingSprite | null = null;
  private currentTileB: PIXI.TilingSprite | null = null;
  private causticTileA: PIXI.TilingSprite | null = null;
  private causticTileB: PIXI.TilingSprite | null = null;

  private centerX = 0;
  private centerY = 0;
  private rx = 300;
  private ry = 280;
  private elapsedSec = 0;
  private flowSurge = 0;
  private palette: BowlLiquidFlowPalette = {
    currentLightHex: 0xffd27a,
    currentDeepHex: 0xc93018,
    causticHex: 0xffe8b0,
    meniscusHex: 0xfff8e6,
    currentAlpha: 0.24,
    causticAlpha: 0.24,
  };

  constructor() {
    this.deepFlowLayer.eventMode = 'none';
    this.surfaceCausticLayer.eventMode = 'none';
    this.deepMask.eventMode = 'none';
    this.deepMask.renderable = false;
    this.causticMask.eventMode = 'none';
    this.causticMask.renderable = false;
    this.meniscusGfx.eventMode = 'none';

    const currentTex = getCurrentCloudTexture();
    if (currentTex) {
      const deepContent = new PIXI.Container();
      deepContent.eventMode = 'none';

      this.currentTileA = new PIXI.TilingSprite(currentTex, 640, 640);
      this.currentTileA.anchor.set(0.5);
      this.currentTileA.tileScale.set(1.35, 1.18);
      this.currentTileA.blendMode = PIXI.BLEND_MODES.ADD;
      this.currentTileA.eventMode = 'none';

      this.currentTileB = new PIXI.TilingSprite(currentTex, 640, 640);
      this.currentTileB.anchor.set(0.5);
      this.currentTileB.tileScale.set(1.05, 1.28);
      this.currentTileB.rotation = 0.72;
      this.currentTileB.eventMode = 'none';

      deepContent.addChild(this.currentTileB, this.currentTileA);
      deepContent.mask = this.deepMask;
      this.deepFlowLayer.addChild(deepContent, this.deepMask);
    }

    const causticTex = getCausticWebTexture();
    if (causticTex) {
      const causticContent = new PIXI.Container();
      causticContent.eventMode = 'none';

      this.causticTileA = new PIXI.TilingSprite(causticTex, 640, 640);
      this.causticTileA.anchor.set(0.5);
      this.causticTileA.tileScale.set(1.18, 1.06);
      this.causticTileA.blendMode = PIXI.BLEND_MODES.ADD;
      this.causticTileA.eventMode = 'none';

      this.causticTileB = new PIXI.TilingSprite(causticTex, 640, 640);
      this.causticTileB.anchor.set(0.5);
      this.causticTileB.tileScale.set(0.92, 1.08);
      this.causticTileB.rotation = -0.58;
      this.causticTileB.blendMode = PIXI.BLEND_MODES.ADD;
      this.causticTileB.eventMode = 'none';

      causticContent.addChild(this.causticTileA, this.causticTileB);
      causticContent.mask = this.causticMask;
      this.surfaceCausticLayer.addChild(causticContent, this.causticMask);
    }
    this.surfaceCausticLayer.addChild(this.meniscusGfx);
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

    const spanW = Math.ceil(this.rx * 2.24);
    const spanH = Math.ceil(this.ry * 2.24);

    for (const tile of [this.currentTileA, this.currentTileB, this.causticTileA, this.causticTileB]) {
      if (!tile) continue;
      tile.width = spanW;
      tile.height = spanH;
      tile.position.set(centerX, centerY);
    }

    if (this.currentTileA) {
      this.currentTileA.tint = palette.currentLightHex;
      this.currentTileA.alpha = palette.currentAlpha;
    }
    if (this.currentTileB) {
      this.currentTileB.tint = palette.currentDeepHex;
      this.currentTileB.alpha = palette.currentAlpha * 0.42;
    }
    if (this.causticTileA) {
      this.causticTileA.tint = palette.causticHex;
      this.causticTileA.alpha = palette.causticAlpha;
    }
    if (this.causticTileB) {
      this.causticTileB.tint = palette.causticHex;
      this.causticTileB.alpha = palette.causticAlpha * 0.68;
    }

    // 圆形裁切边界严格落在碗内汤面范围（留 1.5% 内缩防止高光溢到锅边外）
    this.deepMask.clear();
    this.deepMask.beginFill(0xffffff, 1);
    this.deepMask.drawEllipse(centerX, centerY, this.rx * 0.985, this.ry * 0.985);
    this.deepMask.endFill();

    this.causticMask.clear();
    this.causticMask.beginFill(0xffffff, 1);
    this.causticMask.drawEllipse(centerX, centerY, this.rx * 0.975, this.ry * 0.975);
    this.causticMask.endFill();

    this.redrawMeniscus(0);
  }

  triggerSurge(strength = 1.0): void {
    this.flowSurge = Math.min(2.2, Math.max(this.flowSurge, strength));
  }

  update(dtSec: number, isShuffling = false): void {
    const dt = Math.min(0.05, Math.max(0, dtSec));
    this.elapsedSec += dt;
    this.flowSurge = Math.max(0, this.flowSurge - dt * 1.45);

    const speedMul = 1 + this.flowSurge * 1.35 + (isShuffling ? 2.4 : 0);
    const t = this.elapsedSec;

    // 1. 深汤对流柔波：持续斜向流动 + 柔和尺度起伏变形（模拟真实清汤内部流动折射，彻底告别静态贴图感！）
    if (this.currentTileA) {
      this.currentTileA.tilePosition.x += (38 + Math.sin(t * 0.92) * 11) * dt * speedMul;
      this.currentTileA.tilePosition.y += (20 + Math.cos(t * 0.78) * 8) * dt * speedMul;
      this.currentTileA.tileScale.set(
        1.32 + Math.sin(t * 0.85) * 0.08,
        1.16 + Math.cos(t * 0.74) * 0.07,
      );
      this.currentTileA.alpha =
        this.palette.currentAlpha * (0.86 + Math.sin(t * 1.15) * 0.16 + this.flowSurge * 0.18);
    }
    if (this.currentTileB) {
      this.currentTileB.tilePosition.x -= (25 + Math.cos(t * 0.72) * 8) * dt * speedMul;
      this.currentTileB.tilePosition.y += (28 + Math.sin(t * 0.96) * 7) * dt * speedMul;
      this.currentTileB.tileScale.set(
        1.04 + Math.cos(t * 0.68) * 0.07,
        1.26 + Math.sin(t * 0.82) * 0.08,
      );
      this.currentTileB.alpha =
        this.palette.currentAlpha * 0.44 * (0.82 + Math.cos(t * 0.95) * 0.18);
    }

    // 2. 阳光焦散水光网：双层交叉平移 + 呼吸拉伸变形，在清透汤面与水下水果表面流动闪烁
    if (this.causticTileA) {
      this.causticTileA.tilePosition.x += (50 + Math.sin(t * 1.15) * 12) * dt * speedMul;
      this.causticTileA.tilePosition.y -= (22 + Math.cos(t * 0.95) * 9) * dt * speedMul;
      this.causticTileA.tileScale.set(
        1.16 + Math.sin(t * 0.95) * 0.08,
        1.05 + Math.cos(t * 0.82) * 0.07,
      );
      this.causticTileA.alpha =
        this.palette.causticAlpha * (0.84 + Math.sin(t * 1.45) * 0.18 + this.flowSurge * 0.22);
    }
    if (this.causticTileB) {
      this.causticTileB.tilePosition.x -= (34 + Math.cos(t * 1.08) * 10) * dt * speedMul;
      this.causticTileB.tilePosition.y += (38 + Math.sin(t * 0.88) * 9) * dt * speedMul;
      this.causticTileB.tileScale.set(
        0.92 + Math.cos(t * 0.86) * 0.07,
        1.08 + Math.sin(t * 0.92) * 0.07,
      );
      this.causticTileB.alpha =
        this.palette.causticAlpha * 0.72 * (0.80 + Math.cos(t * 1.25 + 1.1) * 0.20 + this.flowSurge * 0.16);
    }

    this.redrawMeniscus(t);
  }

  private redrawMeniscus(t: number): void {
    const g = this.meniscusGfx;
    g.clear();
    if (this.rx < 40 || this.ry < 40) {
      return;
    }
    const rx = this.rx * 0.938;
    const ry = this.ry * 0.938;
    const drift1 = Math.sin(t * 1.05) * 0.08;
    const drift2 = Math.cos(t * 0.88 + 0.8) * 0.07;
    const pulse1 = 0.28 + Math.sin(t * 1.35) * 0.08;
    const pulse2 = 0.20 + Math.cos(t * 1.12 + 1.4) * 0.07;

    // 左上与右上内壁玻璃液面张力高光弧（轻轻游动呼吸，瞬间建立清透润湿液面质感）
    drawMeniscusArc(
      g,
      this.centerX,
      this.centerY,
      rx,
      ry,
      -Math.PI * 0.86 + drift1,
      -Math.PI * 0.42 + drift1,
      6.4,
      this.palette.meniscusHex,
      pulse1,
    );
    drawMeniscusArc(
      g,
      this.centerX,
      this.centerY,
      rx,
      ry,
      -Math.PI * 0.30 + drift2,
      -Math.PI * 0.04 + drift2,
      5.0,
      this.palette.meniscusHex,
      pulse2,
    );
    // 左下极轻柔的二次折射弧
    drawMeniscusArc(
      g,
      this.centerX,
      this.centerY,
      rx * 0.99,
      ry * 0.99,
      Math.PI * 0.62 - drift1 * 0.7,
      Math.PI * 0.86 - drift1 * 0.7,
      4.2,
      this.palette.meniscusHex,
      pulse2 * 0.72,
    );
  }

  destroy(): void {
    this.deepFlowLayer.destroy({ children: true });
    this.surfaceCausticLayer.destroy({ children: true });
  }
}
