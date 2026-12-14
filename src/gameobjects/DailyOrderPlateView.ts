import * as PIXI from 'pixi.js';
import { FRUIT_MAP, type FruitId } from '@/config/fruits';
import { createSoftWarmAuraSprite, STORYBOOK_FONT_FAMILY } from '@/utils/storybookUiKit';

export interface DailyOrderPlateSlotData {
  readonly fruitId: FruitId;
  readonly start: number;
  readonly capacity: number;
}

export interface DailyOrderPlateDeps {
  readonly plateSheetTexture: PIXI.Texture | null;
  readonly coasterTexture: PIXI.Texture | null;
  readonly badgesSheetTexture: PIXI.Texture | null;
  readonly createFruitIcon: (fruitId: FruitId, size: number) => PIXI.Container;
}

interface OrbitSparkle {
  readonly sprite: PIXI.Sprite;
  readonly baseAngle: number;
  readonly radiusRatio: number;
  readonly phase: number;
  readonly speed: number;
  readonly baseScale: number;
}

const FONT = STORYBOOK_FONT_FAMILY;

let cachedSparkleTex: PIXI.Texture | null = null;
let cachedSunburstTex: PIXI.Texture | null = null;
let cachedSheenTex: PIXI.Texture | null = null;
let cachedCardSheenTex: PIXI.Texture | null = null;

/** 柔和 4 角手绘星芒微纹理（全盘与目标牌共享合批复用，零锯齿、零每帧重绘） */
export function getSparkleTexture(): PIXI.Texture {
  if (cachedSparkleTex) {
    return cachedSparkleTex;
  }
  const size = 40;
  const rgba = new Uint8Array(size * size * 4);
  const half = (size - 1) * 0.5;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const nx = (x - half) / half;
      const ny = (y - half) / half;
      const ax = Math.abs(nx);
      const ay = Math.abs(ny);
      const r = Math.sqrt(nx * nx + ny * ny);
      // 柔和核心光点 + 纤细 4 角星芒尖
      const core = Math.max(0, 1 - r / 0.45);
      const starH = Math.exp(-ay * 9.5) * Math.max(0, 1 - ax * 1.02);
      const starV = Math.exp(-ax * 9.5) * Math.max(0, 1 - ay * 1.02);
      const val = Math.min(1, core * core * 1.2 + Math.max(starH, starV) * 0.95);
      const alpha = r >= 1 ? 0 : Math.pow(val, 1.15);
      const o = (y * size + x) * 4;
      rgba[o] = 255;
      rgba[o + 1] = 252;
      rgba[o + 2] = 224;
      rgba[o + 3] = Math.round(alpha * 255);
    }
  }
  const bt = PIXI.BaseTexture.fromBuffer(rgba, size, size, {
    scaleMode: PIXI.SCALE_MODES.LINEAR,
    mipmap: PIXI.MIPMAP_MODES.OFF,
  });
  cachedSparkleTex = new PIXI.Texture(bt);
  return cachedSparkleTex;
}

/** 柔和 10 束温暖日光放射光晕纹理（纯高斯径向衰减，杜绝多边形硬边与色带） */
function getSunburstTexture(): PIXI.Texture {
  if (cachedSunburstTex) {
    return cachedSunburstTex;
  }
  const size = 192;
  const rgba = new Uint8Array(size * size * 4);
  const half = (size - 1) * 0.5;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = (x - half) / half;
      const dy = (y - half) / half;
      const r = Math.sqrt(dx * dx + dy * dy);
      if (r >= 1 || r < 0.001) {
        continue;
      }
      const angle = Math.atan2(dy, dx);
      // 10 道柔美日光束，中心淡入，边缘自然羽化消失
      const rayWave = 0.5 + 0.5 * Math.cos(angle * 10);
      const rayMask = 0.25 + 0.75 * Math.pow(rayWave, 2.2);
      const innerFade = Math.min(1, Math.max(0, (r - 0.18) / 0.28));
      const outerFade = Math.pow(Math.max(0, 1 - r), 1.85);
      const alpha = Math.min(1, rayMask * innerFade * outerFade * 0.95);
      const o = (y * size + x) * 4;
      rgba[o] = 255;
      rgba[o + 1] = 248;
      rgba[o + 2] = 210;
      rgba[o + 3] = Math.round(alpha * 255);
    }
  }
  const bt = PIXI.BaseTexture.fromBuffer(rgba, size, size, {
    scaleMode: PIXI.SCALE_MODES.LINEAR,
    mipmap: PIXI.MIPMAP_MODES.OFF,
  });
  cachedSunburstTex = new PIXI.Texture(bt);
  return cachedSunburstTex;
}

/** 柔和斜向瓷釉高光扫光带（入盘瞬间划过瓷面） */
function getSheenTexture(): PIXI.Texture {
  if (cachedSheenTex) {
    return cachedSheenTex;
  }
  const size = 128;
  const rgba = new Uint8Array(size * size * 4);
  const half = (size - 1) * 0.5;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = (x - half) / half;
      const dy = (y - half) / half;
      const r = Math.sqrt(dx * dx + dy * dy);
      if (r >= 0.95) {
        continue;
      }
      // 斜向 45° 细柔光带 + 圆形瓷面羽化遮罩
      const diag = Math.abs(dx + dy) * 0.7071;
      const band = Math.exp(-diag * diag * 26);
      const circleFade = Math.max(0, 1 - Math.pow(r / 0.95, 4));
      const alpha = Math.min(1, band * circleFade * 0.82);
      const o = (y * size + x) * 4;
      rgba[o] = 255;
      rgba[o + 1] = 254;
      rgba[o + 2] = 242;
      rgba[o + 3] = Math.round(alpha * 255);
    }
  }
  const bt = PIXI.BaseTexture.fromBuffer(rgba, size, size, {
    scaleMode: PIXI.SCALE_MODES.LINEAR,
    mipmap: PIXI.MIPMAP_MODES.OFF,
  });
  cachedSheenTex = new PIXI.Texture(bt);
  return cachedSheenTex;
}

/** 目标水果牌专用斜向瓷釉高光扫光纹理（像素内建柔和圆角羽化，零 Stencil Mask 开销） */
export function getCardSheenTexture(): PIXI.Texture {
  if (cachedCardSheenTex) {
    return cachedCardSheenTex;
  }
  const size = 64;
  const rgba = new Uint8Array(size * size * 4);
  const half = (size - 1) * 0.5;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = (x - half) / half;
      const dy = (y - half) / half;
      // 柔和圆角矩形边界羽化
      const edge = Math.max(Math.abs(dx), Math.abs(dy));
      const boxFade = edge >= 0.96 ? 0 : Math.min(1, (0.96 - edge) / 0.24);
      // 45° 斜向瓷面主高光 + 一道细辅光
      const d = (dx + dy) * 0.7071;
      const mainBand = Math.exp(-d * d * 24);
      const subBand = 0.42 * Math.exp(-(d - 0.34) * (d - 0.34) * 58);
      const alpha = Math.min(1, (mainBand + subBand) * boxFade * 0.85);
      const o = (y * size + x) * 4;
      rgba[o] = 255;
      rgba[o + 1] = 252;
      rgba[o + 2] = 228;
      rgba[o + 3] = Math.round(alpha * 255);
    }
  }
  const bt = PIXI.BaseTexture.fromBuffer(rgba, size, size, {
    scaleMode: PIXI.SCALE_MODES.LINEAR,
    mipmap: PIXI.MIPMAP_MODES.OFF,
  });
  cachedCardSheenTex = new PIXI.Texture(bt);
  return cachedCardSheenTex;
}

function destroyChildrenSafe(container: PIXI.Container): void {
  const children = container.removeChildren();
  for (const child of children) {
    if (!child.destroyed) {
      child.destroy({ children: true });
    }
  }
}

/**
 * 野餐布上的大尺寸实物目标瓷盘（藤编圆垫 + 放大原版白瓷盘 + 盘内实感鲜果叠放 + 盘沿鎏金弧进度 + 日光/星芒活态特效）
 * 零平面矩形框、零违和文本盒，100% 融入复古野餐桌布手绘场景。
 */
export class DailyOrderPlateView {
  readonly root = new PIXI.Container();
  readonly plateBody = new PIXI.Container();

  private readonly sunburstSprite: PIXI.Sprite;
  private readonly auraSprite: PIXI.Sprite;
  private readonly coasterVisual: PIXI.DisplayObject;
  private readonly fruitsLayer = new PIXI.Container();
  private readonly progressArcGfx = new PIXI.Graphics();
  private readonly arcTipSparkle: PIXI.Sprite;
  private readonly rimEmblem = new PIXI.Container();
  private readonly sheenSprite: PIXI.Sprite;
  private readonly sparklesLayer = new PIXI.Container();
  private readonly rippleLayer = new PIXI.Container();
  private readonly countRoot = new PIXI.Container();
  private readonly countText: PIXI.Text;

  private readonly sparkles: OrbitSparkle[] = [];
  private readonly plateSize: number;
  private readonly slotCount: number;
  private readonly phaseOffset: number;
  private readonly deps: DailyOrderPlateDeps;

  private currentFilled = -1;
  private currentCapacity = 1;
  private isFull = false;
  private isActive = false;
  private fruitAccentColor = 0xffb71c;
  private signature = '';

  // 轻量入盘反馈动画状态（由统一 ticker 驱动，零额外 ticker 分配）
  private bounceElapsed = -1;
  private countPopElapsed = -1;
  private sheenElapsed = -1;
  private anticipateElapsed = -1;
  private completeWobbleElapsed = -1;
  private rippleRings: Array<{ g: PIXI.Graphics; elapsed: number; duration: number; maxScale: number }> = [];

  constructor(
    cx: number,
    cy: number,
    plateSize: number,
    slotIndex: number,
    slotCount: number,
    slot: DailyOrderPlateSlotData,
    deps: DailyOrderPlateDeps,
  ) {
    this.plateSize = plateSize;
    this.slotCount = slotCount;
    this.phaseOffset = slotIndex * 1.45;
    this.deps = deps;
    this.fruitAccentColor = FRUIT_MAP[slot.fruitId]?.color ?? 0xffb71c;

    this.root.position.set(cx, cy);

    const coasterDiam = Math.round(plateSize * 1.19);

    // 1. 野餐布面柔和暖栗色接地影（让藤编垫和瓷盘真实“坐”在格子布上）
    const clothShadow = createSoftWarmAuraSprite(Math.round(coasterDiam * 1.24), 0x45120c, 0.44);
    clothShadow.position.set(3, 11);
    clothShadow.scale.set(clothShadow.scale.x * 1.02, clothShadow.scale.y * 0.96);
    this.root.addChild(clothShadow);

    // 2. 柔美日光放射光束（在藤编垫背后缓缓旋转，凸显核心目标焦点）
    this.sunburstSprite = new PIXI.Sprite(getSunburstTexture());
    this.sunburstSprite.anchor.set(0.5);
    const sunburstDiam = Math.round(plateSize * 1.72);
    this.sunburstSprite.width = sunburstDiam;
    this.sunburstSprite.height = sunburstDiam;
    this.sunburstSprite.blendMode = PIXI.BLEND_MODES.ADD;
    this.sunburstSprite.tint = 0xffe896;
    this.sunburstSprite.alpha = 0.16;
    this.root.addChild(this.sunburstSprite);

    // 3. 平滑径向高斯暖光晕（呼吸脉动，零同心圆色带）
    this.auraSprite = createSoftWarmAuraSprite(Math.round(plateSize * 1.56), 0xffe07d, 0.36);
    this.auraSprite.blendMode = PIXI.BLEND_MODES.ADD;
    this.root.addChild(this.auraSprite);

    // 4. 实物手绘藤编圆垫（自然衬托白瓷盘，彻底解决白瓷盘在白格子布上融底的问题！）
    if (deps.coasterTexture) {
      const sp = new PIXI.Sprite(deps.coasterTexture);
      sp.anchor.set(0.5);
      const sc = coasterDiam / Math.max(1, Math.max(deps.coasterTexture.width, deps.coasterTexture.height));
      sp.scale.set(sc);
      this.coasterVisual = sp;
    } else {
      const g = new PIXI.Graphics();
      const r = coasterDiam / 2;
      g.beginFill(0xdba55a, 1);
      g.lineStyle(3.5, 0x4b2610, 1);
      g.drawCircle(0, 0, r);
      g.endFill();
      g.lineStyle(2, 0xb87c34, 0.72);
      g.drawCircle(0, 0, r - 8);
      this.coasterVisual = g;
    }
    this.root.addChild(this.coasterVisual);

    // 5. 瓷盘压在藤编垫上的局部实体投影
    const plateContactShadow = createSoftWarmAuraSprite(Math.round(plateSize * 1.12), 0x3b1a06, 0.42);
    plateContactShadow.position.set(2, 6);
    this.root.addChild(plateContactShadow);

    // 6. 放大版原版手绘白瓷盘主体（入盘时整体弹性挤压回弹）
    if (deps.plateSheetTexture) {
      const sheet = deps.plateSheetTexture;
      const colW = Math.floor(sheet.width / 2);
      const discTex = new PIXI.Texture(sheet.baseTexture, new PIXI.Rectangle(0, 0, colW, sheet.height));
      const plateSp = new PIXI.Sprite(discTex);
      plateSp.anchor.set(0.5);
      plateSp.scale.set(plateSize / Math.max(1, Math.max(colW, sheet.height)));
      this.plateBody.addChild(plateSp);
    } else {
      const fallback = new PIXI.Graphics();
      fallback.beginFill(0xfffcf2, 1);
      fallback.lineStyle(4, 0x46220e, 1);
      fallback.drawCircle(0, 0, plateSize / 2 - 2);
      fallback.endFill();
      fallback.lineStyle(2.4, 0xc8aa82, 0.78);
      fallback.drawCircle(0, 0, plateSize * 0.36);
      this.plateBody.addChild(fallback);
    }

    // 盘底柔影（让盘内水果有真实的落盘质感）
    const innerShadow = createSoftWarmAuraSprite(Math.round(plateSize * 0.68), 0x7c4e2a, 0.22);
    innerShadow.position.set(0, Math.round(plateSize * 0.05));
    innerShadow.scale.set(innerShadow.scale.x, innerShadow.scale.y * 0.78);
    this.plateBody.addChild(innerShadow);

    this.plateBody.addChild(this.fruitsLayer);

    // 入盘瞬间的斜向陶瓷高光扫光
    this.sheenSprite = new PIXI.Sprite(getSheenTexture());
    this.sheenSprite.anchor.set(0.5);
    const sheenDiam = Math.round(plateSize * 0.92);
    this.sheenSprite.width = sheenDiam;
    this.sheenSprite.height = sheenDiam;
    this.sheenSprite.blendMode = PIXI.BLEND_MODES.ADD;
    this.sheenSprite.alpha = 0;
    this.plateBody.addChild(this.sheenSprite);

    // 紧贴瓷盘圆沿的鎏金弧形进度环（融入圆盘轮廓本身，零平面方框！）
    this.plateBody.addChild(this.progressArcGfx);

    // 弧形进度末端的闪耀光珠
    this.arcTipSparkle = new PIXI.Sprite(getSparkleTexture());
    this.arcTipSparkle.anchor.set(0.5);
    this.arcTipSparkle.blendMode = PIXI.BLEND_MODES.ADD;
    this.arcTipSparkle.visible = false;
    this.plateBody.addChild(this.arcTipSparkle);

    // 盘沿右上角精致圆形徽章（未满为与棋盘目标牌呼应的暖金 ★；集满变为翠绿 ✓）
    this.rimEmblem.position.set(Math.round(plateSize * 0.35), Math.round(-plateSize * 0.34));
    this.plateBody.addChild(this.rimEmblem);

    this.root.addChild(this.plateBody);

    // 7. 盘周手绘四角星芒微粒（轻盈漂浮眨眼，衬托目标主盘的华丽焦点感）
    const sparkleTex = getSparkleTexture();
    const sparkleCount = 6;
    for (let i = 0; i < sparkleCount; i += 1) {
      const sp = new PIXI.Sprite(sparkleTex);
      sp.anchor.set(0.5);
      sp.blendMode = PIXI.BLEND_MODES.ADD;
      this.sparklesLayer.addChild(sp);
      this.sparkles.push({
        sprite: sp,
        baseAngle: (Math.PI * 2 * i) / sparkleCount - 0.55,
        radiusRatio: 0.55 + (i % 2) * 0.10,
        phase: i * 1.15 + this.phaseOffset,
        speed: 1.55 + (i % 3) * 0.38,
        baseScale: 0.54 + (i % 3) * 0.15,
      });
    }
    this.root.addChild(this.sparklesLayer);

    // 8. 入盘扩散波纹层
    this.root.addChild(this.rippleLayer);

    // 9. 无框立体手绘计数（直接稳落于瓷盘下沿，粗巧克力墨线 + 柔投影，彻底告别违和文本框！）
    const fontSize = slotCount >= 3
      ? Math.round(plateSize * 0.21)
      : Math.round(plateSize * 0.215);
    this.countText = new PIXI.Text(`0/${slot.capacity}`, {
      fontFamily: FONT,
      fontSize: Math.max(28, Math.min(38, fontSize)),
      fill: 0xfffef6,
      fontWeight: '900',
      stroke: 0x451d09,
      strokeThickness: 7,
      lineJoin: 'round',
      dropShadow: true,
      dropShadowColor: 0x3b1307,
      dropShadowAlpha: 0.45,
      dropShadowBlur: 4,
      dropShadowAngle: Math.PI / 2,
      dropShadowDistance: 3,
    });
    this.countText.anchor.set(0.5);
    this.countText.resolution = 2;
    this.countRoot.position.set(0, Math.round(plateSize * 0.475));
    this.countRoot.addChild(this.countText);
    this.root.addChild(this.countRoot);
  }

  getSignature(): string {
    return this.signature;
  }

  updateState(slot: DailyOrderPlateSlotData, filled: number): void {
    const nextSig = `${slot.fruitId}|${filled}/${slot.capacity}`;
    if (this.signature === nextSig) {
      return;
    }
    this.signature = nextSig;
    this.currentFilled = filled;
    this.currentCapacity = Math.max(1, slot.capacity);
    this.isFull = filled >= this.currentCapacity;
    this.isActive = filled > 0 && !this.isFull;
    this.fruitAccentColor = FRUIT_MAP[slot.fruitId]?.color ?? 0xffb71c;

    this.rebuildProgressArc();
    this.rebuildFruitsInPlate(slot.fruitId, filled);
    this.rebuildRimEmblem();
    this.updateCountText();
    this.updateGlowPalette();
  }

  /** 玩家刚点中对应目标水果牌瞬间：盘面水果与光晕立即同步放大闪亮呼应！ */
  playTargetAnticipation(): void {
    this.anticipateElapsed = 0;
    this.sheenElapsed = 0;
  }

  /** 目标鲜果入盘瞬间：盘身面积守恒挤压回弹 + 瓷面斜扫光 + 盘沿金波纹 + 计数弹跳 */
  playLandJuice(justCompleted: boolean): void {
    this.bounceElapsed = 0;
    this.countPopElapsed = 0;
    this.sheenElapsed = 0;
    if (justCompleted) {
      this.completeWobbleElapsed = 0;
    }
    this.spawnRippleRing(justCompleted ? 0x5be368 : 0xffd754, justCompleted ? 420 : 300, justCompleted ? 1.46 : 1.32);
    if (justCompleted) {
      this.spawnRippleRing(0xfff49c, 520, 1.58);
    }
  }

  /** 单一共享 ticker 每帧推进全部盘面微动效（零 Graphics.clear、零对象分配） */
  updateAmbient(elapsedSec: number, dtSec: number): void {
    if (this.root.destroyed) {
      return;
    }
    const t = elapsedSec + this.phaseOffset;

    // 1. 柔和日光放射光晕缓慢自转 + 呼吸
    const raySpeed = this.isFull ? 0.34 : this.isActive ? 0.22 : 0.14;
    this.sunburstSprite.rotation += dtSec * raySpeed;
    const baseRayAlpha = this.isFull ? 0.56 : this.isActive ? 0.38 : 0.24;
    const rayPulse = 0.06 * Math.sin(t * 2.1);
    this.sunburstSprite.alpha = baseRayAlpha + rayPulse;

    // 2. 高斯暖光晕柔缓呼吸
    const baseAuraAlpha = this.isFull ? 0.72 : this.isActive ? 0.50 : 0.34;
    const auraWave = Math.sin(t * 2.4);
    this.auraSprite.alpha = baseAuraAlpha + auraWave * 0.10;
    const auraScale = 1 + auraWave * 0.04;
    const auraDiam = Math.round(this.plateSize * 1.58 * auraScale);
    this.auraSprite.width = auraDiam;
    this.auraSprite.height = auraDiam;

    // 3. 盘沿外侧四角星芒微粒眨眼漂浮
    const sparkleGain = this.isFull ? 1.0 : this.isActive ? 0.88 : 0.68;
    for (const s of this.sparkles) {
      const tw = 0.5 + 0.5 * Math.sin(elapsedSec * s.speed + s.phase);
      const angle = s.baseAngle + elapsedSec * (this.isFull ? 0.22 : 0.10);
      const r = this.plateSize * (s.radiusRatio + 0.03 * Math.sin(elapsedSec * 1.4 + s.phase));
      s.sprite.position.set(Math.cos(angle) * r, Math.sin(angle) * r);
      s.sprite.alpha = (0.14 + tw * 0.86) * sparkleGain;
      const sc = s.baseScale * (0.62 + tw * 0.56) * (this.isFull ? 1.15 : 1.0);
      s.sprite.scale.set(sc);
      s.sprite.rotation = Math.sin(elapsedSec * 0.9 + s.phase) * 0.35;
    }

    // 4. 进度弧尖端光珠脉冲 + 右上角手绘金星轻轻呼吸晃动
    if (this.arcTipSparkle.visible) {
      const tipPulse = 0.5 + 0.5 * Math.sin(elapsedSec * 5.2 + this.phaseOffset);
      this.arcTipSparkle.scale.set(0.65 + tipPulse * 0.36);
      this.arcTipSparkle.alpha = 0.72 + tipPulse * 0.28;
      this.arcTipSparkle.rotation += dtSec * 1.6;
    }
    if (!this.isFull) {
      this.rimEmblem.rotation = Math.sin(t * 2.2) * 0.09;
      const starPulse = 1 + Math.sin(t * 2.6) * 0.045;
      this.rimEmblem.scale.set(starPulse);
    } else {
      this.rimEmblem.rotation = 0;
      this.rimEmblem.scale.set(1);
    }

    // 5. 目标预呼应放大闪亮 / 满盘轻晃喜悦 / 入盘挤压回弹 / 空盘柔和呼吸
    if (this.completeWobbleElapsed >= 0) {
      this.completeWobbleElapsed += dtSec;
      const dur = 0.42;
      const p = Math.min(1, this.completeWobbleElapsed / dur);
      const env = Math.sin(p * Math.PI);
      this.plateBody.rotation = Math.sin(p * Math.PI * 3.5) * 0.11 * env;
      const sc = 1 + env * 0.12;
      this.plateBody.scale.set(sc, sc);
      this.fruitsLayer.scale.set(1 + env * 0.14);
      if (p >= 1) {
        this.plateBody.rotation = 0;
        this.plateBody.scale.set(1, 1);
        this.fruitsLayer.scale.set(1);
        this.completeWobbleElapsed = -1;
      }
    } else if (this.bounceElapsed >= 0) {
      this.bounceElapsed += dtSec;
      const dur = 0.30;
      const p = Math.min(1, this.bounceElapsed / dur);
      // 面积守恒弹性挤压拉伸：先胖扁，再微拉长回弹归位
      const damper = Math.pow(1 - p, 1.35);
      const osc = Math.sin(p * Math.PI * 2.2) * damper;
      const sx = 1 + osc * 0.14;
      const sy = 1 / Math.max(0.84, sx);
      this.plateBody.scale.set(sx, sy);
      this.fruitsLayer.scale.set(1 + Math.sin(p * Math.PI) * 0.18 * (1 - p * 0.35));
      if (p >= 1) {
        this.plateBody.scale.set(1, 1);
        this.fruitsLayer.scale.set(1);
        this.bounceElapsed = -1;
      }
    } else if (this.anticipateElapsed >= 0) {
      this.anticipateElapsed += dtSec;
      const dur = 0.28;
      const p = Math.min(1, this.anticipateElapsed / dur);
      const pop = 1 + Math.sin(p * Math.PI) * 0.24;
      this.fruitsLayer.scale.set(pop);
      this.plateBody.scale.set(1 + Math.sin(p * Math.PI) * 0.05);
      if (p >= 1) {
        this.fruitsLayer.scale.set(1);
        this.plateBody.scale.set(1, 1);
        this.anticipateElapsed = -1;
      }
    } else if (this.currentFilled === 0) {
      const idleBreath = 1 + Math.sin(t * 2.5) * 0.025;
      this.fruitsLayer.scale.set(idleBreath);
    } else if (this.fruitsLayer.scale.x !== 1) {
      this.fruitsLayer.scale.set(1);
    }

    // 6. 计数数字弹性弹出
    if (this.countPopElapsed >= 0) {
      this.countPopElapsed += dtSec;
      const dur = 0.26;
      const p = Math.min(1, this.countPopElapsed / dur);
      const pop = 1 + Math.sin(p * Math.PI) * 0.32 * (1 - p * 0.3);
      this.countRoot.scale.set(pop);
      if (p >= 1) {
        this.countRoot.scale.set(1);
        this.countPopElapsed = -1;
      }
    }

    // 7. 陶瓷斜向高光扫光
    if (this.sheenElapsed >= 0) {
      this.sheenElapsed += dtSec;
      const dur = 0.34;
      const p = Math.min(1, this.sheenElapsed / dur);
      this.sheenSprite.alpha = Math.sin(p * Math.PI) * 0.72;
      const shift = (p - 0.5) * this.plateSize * 0.42;
      this.sheenSprite.position.set(shift, shift * 0.55);
      if (p >= 1) {
        this.sheenSprite.alpha = 0;
        this.sheenElapsed = -1;
      }
    }

    // 8. 入盘波纹扩散更新
    if (this.rippleRings.length > 0) {
      for (let i = this.rippleRings.length - 1; i >= 0; i -= 1) {
        const ring = this.rippleRings[i]!;
        ring.elapsed += dtSec * 1000;
        const p = Math.min(1, ring.elapsed / ring.duration);
        const ease = 1 - (1 - p) * (1 - p);
        ring.g.scale.set(1 + (ring.maxScale - 1) * ease);
        ring.g.alpha = (1 - p) * 0.85;
        if (p >= 1) {
          if (!ring.g.destroyed) {
            ring.g.parent?.removeChild(ring.g);
            ring.g.destroy();
          }
          this.rippleRings.splice(i, 1);
        }
      }
    }
  }

  private spawnRippleRing(colorHex: number, durationMs: number, maxScale: number): void {
    const g = new PIXI.Graphics();
    g.lineStyle(5, colorHex, 0.95);
    g.drawCircle(0, 0, this.plateSize * 0.51);
    g.blendMode = PIXI.BLEND_MODES.ADD;
    this.rippleLayer.addChild(g);
    this.rippleRings.push({ g, elapsed: 0, duration: durationMs, maxScale });
  }

  private rebuildProgressArc(): void {
    const g = this.progressArcGfx;
    g.clear();

    const ratio = Math.min(1, Math.max(0, this.currentFilled / this.currentCapacity));
    const arcRadius = this.plateSize * 0.495;
    const startAngle = -Math.PI / 2;

    if (ratio <= 0) {
      this.arcTipSparkle.visible = false;
      return;
    }

    const endAngle = startAngle + Math.PI * 2 * ratio;
    const sx = Math.cos(startAngle) * arcRadius;
    const sy = Math.sin(startAngle) * arcRadius;

    // 柔和深焙底槽，保证鎏金进度弧在浅瓷边和藤编边交界处锐利立体（每次 arc 前必先 moveTo 防 PixiJS 自动连弦线！）
    g.lineStyle({
      width: 10,
      color: this.isFull ? 0x1d6b2b : 0x5c2c0e,
      alpha: 0.72,
      cap: PIXI.LINE_CAP.ROUND,
    });
    g.moveTo(sx, sy);
    g.arc(0, 0, arcRadius, startAngle, endAngle);

    // 主体鎏金 / 集满翡翠釉光弧
    g.lineStyle({
      width: 6.5,
      color: this.isFull ? 0x45d65a : 0xffb824,
      alpha: 0.98,
      cap: PIXI.LINE_CAP.ROUND,
    });
    g.moveTo(sx, sy);
    g.arc(0, 0, arcRadius, startAngle, endAngle);

    // 内芯奶金高光丝，模拟瓷器描金釉泽
    g.lineStyle({
      width: 2.4,
      color: this.isFull ? 0xd9ffd0 : 0xfff5b8,
      alpha: 0.92,
      cap: PIXI.LINE_CAP.ROUND,
    });
    g.moveTo(sx, sy);
    g.arc(0, 0, arcRadius, startAngle, endAngle);

    if (!this.isFull) {
      this.arcTipSparkle.visible = true;
      this.arcTipSparkle.position.set(
        Math.cos(endAngle) * arcRadius,
        Math.sin(endAngle) * arcRadius,
      );
      this.arcTipSparkle.tint = 0xfff3a8;
    } else {
      this.arcTipSparkle.visible = false;
    }
  }

  private rebuildFruitsInPlate(fruitId: FruitId, filled: number): void {
    destroyChildrenSafe(this.fruitsLayer);
    const s = this.plateSize;

    const placeFruit = (oxRatio: number, oyRatio: number, sizeRatio: number, rotRad: number, alpha = 1): void => {
      const icon = this.deps.createFruitIcon(fruitId, Math.round(s * sizeRatio));
      icon.position.set(Math.round(s * oxRatio), Math.round(s * oyRatio));
      icon.rotation = rotRad;
      icon.alpha = alpha;
      this.fruitsLayer.addChild(icon);
    };

    if (filled <= 0) {
      // 未收集：单颗大号明亮鲜果稳居盘心，玩家 0.1 秒锁认目标种类
      placeFruit(0, -0.02, 0.56, 0, 0.92);
      return;
    }

    if (filled === 1) {
      placeFruit(0, -0.02, 0.58, 0, 1);
      return;
    }

    if (filled <= 3 && !this.isFull) {
      // 收集 2~3 颗：两颗鲜果亲密依偎，盘面明显开始丰盈
      placeFruit(-0.13, -0.06, 0.45, -0.20, 0.96);
      placeFruit(0.08, 0.02, 0.54, 0.05, 1);
      return;
    }

    if (!this.isFull) {
      // 收集 4 颗以上：经典三果美味摆盘（左右两颗微微托底，主果饱满居前）
      placeFruit(-0.16, -0.06, 0.44, -0.24, 0.96);
      placeFruit(0.16, -0.05, 0.44, 0.22, 0.96);
      placeFruit(0, 0.04, 0.54, 0, 1);
      return;
    }

    // 集满状态：丰盛 4 果满盘摆盘，视觉成就感拉满！
    placeFruit(0, -0.14, 0.41, 0, 0.94);
    placeFruit(-0.18, -0.01, 0.44, -0.22, 0.97);
    placeFruit(0.18, -0.01, 0.44, 0.22, 0.97);
    placeFruit(0, 0.07, 0.53, 0, 1);
  }

  private rebuildRimEmblem(): void {
    destroyChildrenSafe(this.rimEmblem);
    const size = this.slotCount >= 3 ? 34 : 38;
    const sheet = this.deps.badgesSheetTexture;
    if (sheet && sheet.width >= 4 && sheet.height >= 4) {
      const halfW = Math.floor(sheet.width / 2);
      const rect = this.isFull
        ? new PIXI.Rectangle(halfW, 0, sheet.width - halfW, sheet.height)
        : new PIXI.Rectangle(0, 0, halfW, sheet.height);
      const tex = new PIXI.Texture(sheet.baseTexture, rect);

      const shadow = createSoftWarmAuraSprite(Math.round(size * 1.15), 0x451d08, 0.34);
      shadow.position.set(1, 4);
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5);
      sp.scale.set(size / Math.max(rect.width, rect.height));
      this.rimEmblem.addChild(shadow, sp);
      return;
    }

    const r = this.slotCount >= 3 ? 14 : 16;
    const badge = new PIXI.Graphics();
    badge.beginFill(0x3f1b08, 0.28);
    badge.drawCircle(1, 3, r);
    badge.endFill();

    if (this.isFull) {
      badge.beginFill(0x36bd49, 1);
      badge.lineStyle(2.8, 0xfffef6, 1);
      badge.drawCircle(0, 0, r);
      badge.endFill();

      const check = new PIXI.Text('✓', {
        fontFamily: FONT,
        fontSize: r + 5,
        fill: 0xffffff,
        fontWeight: '900',
        stroke: 0x186124,
        strokeThickness: 2.5,
      });
      check.anchor.set(0.5);
      check.resolution = 2;
      check.position.set(0, -0.5);
      this.rimEmblem.addChild(badge, check);
      return;
    }

    badge.beginFill(0xf27a18, 1);
    badge.lineStyle(2.8, 0xfff9e0, 1);
    badge.drawCircle(0, 0, r);
    badge.endFill();

    const star = new PIXI.Text('★', {
      fontFamily: FONT,
      fontSize: r + 2,
      fill: 0xfff7b8,
      fontWeight: '900',
    });
    star.anchor.set(0.5);
    star.resolution = 2;
    star.position.set(0, -1);
    this.rimEmblem.addChild(badge, star);
  }

  private updateCountText(): void {
    if (this.isFull) {
      this.countText.text = '✓ 集齐';
      this.countText.style.fill = 0xd6ffcb;
      this.countText.style.stroke = 0x165924;
      this.countText.style.dropShadowColor = 0x0d3d18;
      return;
    }
    this.countText.text = `${this.currentFilled}/${this.currentCapacity}`;
    this.countText.style.fill = this.isActive ? 0xffe985 : 0xfffef6;
    this.countText.style.stroke = 0x451d09;
    this.countText.style.dropShadowColor = 0x3b1307;
  }

  private updateGlowPalette(): void {
    if (this.isFull) {
      this.auraSprite.tint = 0x9cf788;
      this.sunburstSprite.tint = 0xfff18c;
      for (const s of this.sparkles) {
        s.sprite.tint = 0xdcffaa;
      }
      return;
    }
    if (this.isActive) {
      this.auraSprite.tint = 0xffd564;
      this.sunburstSprite.tint = 0xffe484;
      for (let i = 0; i < this.sparkles.length; i += 1) {
        this.sparkles[i]!.sprite.tint = i % 2 === 0 ? 0xfff2a6 : this.fruitAccentColor;
      }
      return;
    }
    this.auraSprite.tint = 0xffe89e;
    this.sunburstSprite.tint = 0xffefb0;
    for (const s of this.sparkles) {
      s.sprite.tint = 0xfff4b8;
    }
  }
}
