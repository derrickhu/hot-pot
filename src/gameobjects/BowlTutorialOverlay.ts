import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { BOWL_IMAGES_ROOT } from '@/config/bowlAssets';
import { createSoftWarmAuraSprite, STORYBOOK_FONT_FAMILY } from '@/utils/storybookUiKit';

export const BOWL_TUTORIAL_HAND_TEXTURE_KEY = 'bowl_tutorial_hand';
export const BOWL_TUTORIAL_HAND_ASSET = `${BOWL_IMAGES_ROOT}/tutorial_hand.png`;

/** 高亮目标形状：圆（用于碗内水果/切果）或圆角矩形（用于订单气泡/盘位）。 */
export type TutorialHighlight =
  | { kind: 'circle'; cx: number; cy: number; r: number }
  | { kind: 'rect'; cx: number; cy: number; w: number; h: number; cornerR: number };

/** 手指接近方向：'down' 从右上指入目标（默认），'up' 轻斜指向上方目标（绝不倒转 180° 导致手腕倒挂）。 */
export type TutorialHandFacing = 'down' | 'up';

export interface TutorialDragDemoConfig {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  targetW?: number;
  targetH?: number;
  /** 可选：文案纵坐标（不传时自动放在弧线正上方安全区） */
  captionY?: number;
}

/**
 * 新手引导遮罩与手势演示层 v2：
 * - 严格遵守 minigame-ui-ux v1.28「零程序椭圆文字框」规范：删除旧版黑底程序椭圆 `captionBg`，改用无框高对比粗描边圆体大字 + 柔光底晕；
 * - 暗罩按 `Game.stageOffsetX / Game.scale` 左右宽屏出血，彻底杜绝 `9:16` / iPad 两侧亮边；
 * - 支持「双洞同亮」（如第 1 关同时照亮上方订单气泡与碗内目标鲜果，开局第 1 次点击立刻直出水果零阻断）；
 * - 新增柔和点击水波涟漪 + 非阻塞「动态拖拽弧线演示」模式（供果茶店首局零门槛拖拽教学）。
 */
export class BowlTutorialOverlay extends PIXI.Container {
  private readonly stageW: number;
  private readonly stageH: number;
  private readonly tapCatcher: PIXI.Graphics;
  private readonly dimMask: PIXI.Graphics;
  private readonly highlightRing: PIXI.Graphics;
  private readonly dragPathGfx: PIXI.Graphics;
  private readonly rippleRing: PIXI.Graphics;
  private readonly hand: PIXI.Sprite;
  private readonly captionGlowHost = new PIXI.Container();
  private readonly captionText: PIXI.Text;

  private highlights: TutorialHighlight[] = [{ kind: 'circle', cx: 0, cy: 0, r: 56 }];
  /** 手指停靠的目标索引（默认指向最后一个高亮洞，便于双洞同亮时[0]=参考订单、[1]=操作水果） */
  private handAnchorIndex = 0;
  private facing: TutorialHandFacing = 'down';
  private showHand = true;
  private dimAlpha = 0.56;
  private dragDemo: TutorialDragDemoConfig | null = null;
  private animTime = 0;
  private dirty = true;
  private handBaseScale = 1;
  private tapHandler: (() => void) | null = null;
  private captionAnchorY: number | null = null;

  constructor(width: number, height: number, handTexture?: PIXI.Texture | null) {
    super();
    this.stageW = width;
    this.stageH = height;
    this.visible = false;
    this.eventMode = 'passive';

    this.tapCatcher = new PIXI.Graphics();
    this.tapCatcher.eventMode = 'none';
    this.tapCatcher.cursor = 'pointer';
    this.tapCatcher.on('pointertap', () => {
      const handler = this.tapHandler;
      if (handler) handler();
    });
    this.addChild(this.tapCatcher);

    this.dimMask = new PIXI.Graphics();
    this.dimMask.eventMode = 'none';
    this.addChild(this.dimMask);

    this.highlightRing = new PIXI.Graphics();
    this.highlightRing.eventMode = 'none';
    this.addChild(this.highlightRing);

    this.dragPathGfx = new PIXI.Graphics();
    this.dragPathGfx.eventMode = 'none';
    this.addChild(this.dragPathGfx);

    this.rippleRing = new PIXI.Graphics();
    this.rippleRing.eventMode = 'none';
    this.addChild(this.rippleRing);

    this.hand = new PIXI.Sprite(handTexture ?? PIXI.Texture.EMPTY);
    // 指尖位于贴图左下（0.18, 0.72），精确贴住点击/拖拽落点
    this.hand.anchor.set(0.18, 0.72);
    this.hand.eventMode = 'none';
    this.applyHandTextureScale();
    this.addChild(this.hand);

    this.captionGlowHost.eventMode = 'none';
    this.addChild(this.captionGlowHost);

    // 零程序椭圆框！无框高对比粗描边大字 + 软投影 + resolution = 2 清晰锐利
    this.captionText = new PIXI.Text('', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 27,
      lineHeight: 38,
      fill: 0xfff8d6,
      fontWeight: '900',
      align: 'center',
      stroke: 0x3b1d0b,
      strokeThickness: 6.5,
      lineJoin: 'round',
      dropShadow: true,
      dropShadowColor: 0x1a0b04,
      dropShadowAlpha: 0.65,
      dropShadowBlur: 6,
      dropShadowDistance: 3,
      wordWrap: true,
      wordWrapWidth: Math.min(width - 72, 520),
    });
    this.captionText.anchor.set(0.5);
    this.captionText.resolution = 2;
    this.captionText.eventMode = 'none';
    this.addChild(this.captionText);
  }

  /** 资源延迟加载完成后写入手指贴图，并按目标尺寸适配 */
  setHandTexture(texture: PIXI.Texture | null | undefined): void {
    if (!texture || texture === PIXI.Texture.EMPTY) {
      return;
    }
    this.hand.texture = texture;
    this.applyHandTextureScale();
  }

  private applyHandTextureScale(): void {
    const tex = this.hand.texture;
    if (!tex || tex.width <= 0 || tex.height <= 0) {
      return;
    }
    const targetSide = 114;
    this.handBaseScale = targetSide / Math.max(tex.width, tex.height);
    this.hand.scale.set(this.handBaseScale);
  }

  /** 设置简洁文案（零椭圆框裸排大字）；为空时隐藏 */
  setCaption(text: string, customY?: number): void {
    this.captionAnchorY = typeof customY === 'number' ? customY : null;
    if (!text) {
      this.captionText.visible = false;
      this.captionGlowHost.visible = false;
      return;
    }
    this.captionText.visible = true;
    this.captionGlowHost.visible = true;
    if (this.captionText.text !== text) {
      this.captionText.text = text;
    }
    this.dirty = true;
  }

  /** 设置单个高亮洞（退出拖拽模式） */
  setHighlight(highlight: TutorialHighlight, dimAlpha = 0.56): void {
    this.dragDemo = null;
    this.highlights = [highlight];
    this.handAnchorIndex = 0;
    this.dimAlpha = dimAlpha;
    this.showHand = true;
    this.dirty = true;
  }

  /** 设置多个高亮洞同时照亮（如订单气泡 + 碗内匹配水果），handIndex 指定手指点向哪个洞 */
  setHighlights(highlights: TutorialHighlight[], handIndex = highlights.length - 1, dimAlpha = 0.56): void {
    if (highlights.length === 0) return;
    this.dragDemo = null;
    this.highlights = highlights;
    this.handAnchorIndex = Math.max(0, Math.min(highlights.length - 1, handIndex));
    this.dimAlpha = dimAlpha;
    this.showHand = true;
    this.dirty = true;
  }

  /** 开启非阻塞动态拖拽手势演示（用于果茶店首局：虚线弧光 + 小手循环拖动，不黑屏锁死操作） */
  setDragDemo(config: TutorialDragDemoConfig, caption: string): void {
    this.dragDemo = config;
    this.highlights = [];
    this.dimAlpha = 0;
    this.showHand = true;
    this.setCaption(caption, config.captionY);
    this.enableTapCatcher(null);
    this.hand.rotation = 0;
    this.dirty = true;
  }

  /** 显式开关手指显示（如纯区域说明步骤隐藏手指避免挡住订单饮品） */
  setShowHand(show: boolean): void {
    this.showHand = show;
    this.hand.visible = show;
    if (!show) {
      this.rippleRing.clear();
    }
  }

  /** 切换手指朝向；禁止倒转 180° 导致手腕倒挂，'up' 采用自然微仰角 */
  setHandFacing(facing: TutorialHandFacing): void {
    if (this.facing === facing) return;
    this.facing = facing;
    this.hand.rotation = facing === 'up' ? -0.58 : 0;
    this.dirty = true;
  }

  /** 开 / 关「点击任意处继续」捕获层；handler=null 关闭并恢复非阻挡 */
  enableTapCatcher(handler: (() => void) | null): void {
    this.tapHandler = handler;
    const bleedX = this.computeBleedX();
    this.tapCatcher.clear();
    if (handler) {
      this.tapCatcher.beginFill(0x000000, 0.001);
      this.tapCatcher.drawRect(-bleedX, 0, this.stageW + bleedX * 2, this.stageH);
      this.tapCatcher.endFill();
      this.tapCatcher.eventMode = 'static';
      this.tapCatcher.hitArea = new PIXI.Rectangle(-bleedX, 0, this.stageW + bleedX * 2, this.stageH);
    } else {
      this.tapCatcher.eventMode = 'none';
      this.tapCatcher.hitArea = null as unknown as PIXI.IHitArea;
    }
  }

  show(): void {
    this.visible = true;
    this.animTime = 0;
    this.dirty = true;
    this.redraw();
  }

  hide(): void {
    this.visible = false;
    this.dragDemo = null;
    this.enableTapCatcher(null);
  }

  update(dt: number): void {
    if (!this.visible) return;
    this.animTime += Math.min(0.05, dt);
    if (this.dirty) {
      this.redraw();
    }

    if (this.dragDemo) {
      this.updateDragDemoAnimation();
      return;
    }

    const tapPhase = (this.animTime * 1.15) % 1;
    // 自然的「悬停 → 轻按下去 → 回弹」节奏
    const pressDown = tapPhase < 0.28 ? Math.sin((tapPhase / 0.28) * Math.PI) : 0;
    const targetScale = this.handBaseScale * (1 - pressDown * 0.11);
    this.hand.scale.set(targetScale);
    this.hand.visible = this.showHand;
    this.layoutHand(pressDown);

    // 指尖点击柔光涟漪
    const anchor = this.primaryHighlight();
    this.rippleRing.clear();
    if (this.showHand && anchor) {
      const rippleP = Math.max(0, Math.min(1, (tapPhase - 0.12) / 0.62));
      if (rippleP > 0 && rippleP < 1) {
        const r = 14 + rippleP * 44;
        const alpha = (1 - rippleP) * 0.72;
        this.rippleRing.lineStyle(3.2 * (1 - rippleP * 0.4), 0xffe97d, alpha);
        this.rippleRing.drawCircle(anchor.cx, anchor.cy, r);
      }
    }

    const breath = (Math.sin(this.animTime * 3.4) + 1) * 0.5;
    this.highlightRing.alpha = 0.62 + breath * 0.36;
  }

  private updateDragDemoAnimation(): void {
    const d = this.dragDemo;
    if (!d) return;

    const cycle = (this.animTime / 2.05) % 1;
    // 0.00–0.16 按下抓起；0.16–0.68 沿弧线平滑滑向空格；0.68–0.88 松手涟漪；0.88–1.00 淡出复位
    const curveSide = d.toX >= d.fromX ? -38 : 38;
    const ctrlX = (d.fromX + d.toX) * 0.5 + curveSide;
    const ctrlY = (d.fromY + d.toY) * 0.5 - 32;

    let hx = d.fromX;
    let hy = d.fromY;
    let hScale = this.handBaseScale;
    let hAlpha = 1;

    this.rippleRing.clear();
    if (cycle < 0.16) {
      const p = cycle / 0.16;
      hScale = this.handBaseScale * (1.04 - p * 0.14);
      hAlpha = Math.min(1, p * 2.5);
    } else if (cycle < 0.68) {
      const raw = (cycle - 0.16) / 0.52;
      const t = raw < 0.5 ? 2 * raw * raw : 1 - Math.pow(-2 * raw + 2, 2) / 2;
      const inv = 1 - t;
      hx = inv * inv * d.fromX + 2 * inv * t * ctrlX + t * t * d.toX;
      hy = inv * inv * d.fromY + 2 * inv * t * ctrlY + t * t * d.toY;
      hScale = this.handBaseScale * 0.9;
    } else if (cycle < 0.88) {
      const p = (cycle - 0.68) / 0.2;
      hx = d.toX;
      hy = d.toY;
      hScale = this.handBaseScale * (0.9 + p * 0.14);
      const r = 18 + p * 44;
      this.rippleRing.lineStyle(5.5 * (1 - p * 0.35), 0x6b3510, (1 - p) * 0.55);
      this.rippleRing.drawCircle(d.toX, d.toY, r);
      this.rippleRing.lineStyle(3.2 * (1 - p * 0.35), 0xffd24d, (1 - p) * 0.92);
      this.rippleRing.drawCircle(d.toX, d.toY, r);
    } else {
      const p = (cycle - 0.88) / 0.12;
      hx = d.toX;
      hy = d.toY;
      hAlpha = 1 - p;
    }

    this.hand.visible = true;
    this.hand.position.set(hx + 8, hy + 8);
    this.hand.scale.set(hScale);
    this.hand.alpha = hAlpha;

    // 高对比暖焦糖描边 + 明亮琥珀金流动弧线 + 目标空格柔光框（在浅米色棋盘上也清晰醒目）
    this.dragPathGfx.clear();
    const tw = d.targetW ?? 128;
    const th = d.targetH ?? 94;
    const pulse = (Math.sin(this.animTime * 4.8) + 1) * 0.5;
    this.dragPathGfx.beginFill(0xffb830, 0.14 + pulse * 0.12);
    this.dragPathGfx.drawRoundedRect(d.toX - tw / 2, d.toY - th / 2, tw, th, 16);
    this.dragPathGfx.endFill();
    this.dragPathGfx.lineStyle(7.5, 0x6b3510, 0.65 + pulse * 0.22);
    this.dragPathGfx.drawRoundedRect(d.toX - tw / 2, d.toY - th / 2, tw, th, 16);
    this.dragPathGfx.lineStyle(3.8, 0xffd24d, 0.96);
    this.dragPathGfx.drawRoundedRect(d.toX - tw / 2, d.toY - th / 2, tw, th, 16);

    const steps = 10;
    for (let i = 1; i < steps; i += 1) {
      const t = i / steps;
      const inv = 1 - t;
      const px = inv * inv * d.fromX + 2 * inv * t * ctrlX + t * t * d.toX;
      const py = inv * inv * d.fromY + 2 * inv * t * ctrlY + t * t * d.toY;
      const wave = (Math.sin(this.animTime * 6.2 - i * 0.65) + 1) * 0.5;
      const outerR = 6.0 + wave * 2.2;
      const innerR = 3.8 + wave * 1.6;
      this.dragPathGfx.lineStyle(0);
      this.dragPathGfx.beginFill(0x5c2b0a, 0.58 + wave * 0.3);
      this.dragPathGfx.drawCircle(px, py, outerR);
      this.dragPathGfx.endFill();
      this.dragPathGfx.beginFill(0xffcf48, 0.92 + wave * 0.08);
      this.dragPathGfx.drawCircle(px, py, innerR);
      this.dragPathGfx.endFill();
    }

    // 末端指向箭头（切线方向指向目标格中心）
    const tx = 2 * (d.toX - ctrlX);
    const ty = 2 * (d.toY - ctrlY);
    const tLen = Math.hypot(tx, ty) || 1;
    const ux = tx / tLen;
    const uy = ty / tLen;
    const nx = -uy;
    const ny = ux;
    const tipX = d.toX - ux * 16;
    const tipY = d.toY - uy * 16;
    const baseX = tipX - ux * 14;
    const baseY = tipY - uy * 14;
    this.dragPathGfx.lineStyle(6.5, 0x5c2b0a, 0.78);
    this.dragPathGfx.moveTo(baseX + nx * 11, baseY + ny * 11);
    this.dragPathGfx.lineTo(tipX, tipY);
    this.dragPathGfx.lineTo(baseX - nx * 11, baseY - ny * 11);
    this.dragPathGfx.lineStyle(3.2, 0xffde66, 0.98);
    this.dragPathGfx.moveTo(baseX + nx * 11, baseY + ny * 11);
    this.dragPathGfx.lineTo(tipX, tipY);
    this.dragPathGfx.lineTo(baseX - nx * 11, baseY - ny * 11);
  }

  private primaryHighlight(): TutorialHighlight | null {
    return this.highlights[this.handAnchorIndex] ?? this.highlights[0] ?? null;
  }

  private computeBleedX(): number {
    return Math.ceil(Math.max(0, Game.stageOffsetX) / Math.max(0.01, Game.scale)) + 28;
  }

  private layoutHand(pressDown: number): void {
    const h = this.primaryHighlight();
    if (!h) return;
    let targetX = h.cx;
    let targetY = h.cy;
    const dip = pressDown * 7;
    if (h.kind === 'circle') {
      targetX = h.cx + h.r * 0.14;
      targetY = h.cy + h.r * 0.12 + dip;
    } else {
      targetX = h.cx + h.w * 0.24;
      targetY = h.cy + h.h * 0.34 + dip;
    }
    this.hand.position.set(targetX, targetY);
    this.hand.alpha = 1;
  }

  private redraw(): void {
    this.dirty = false;
    this.dragPathGfx.clear();
    this.rippleRing.clear();

    // 1. 全屏宽屏出血暗罩（兼容 9:16 & 平板零亮边！）
    this.dimMask.clear();
    if (!this.dragDemo && this.dimAlpha > 0.01) {
      const bleedX = this.computeBleedX();
      this.dimMask.beginFill(0x140b06, this.dimAlpha);
      this.dimMask.drawRect(-bleedX, 0, this.stageW + bleedX * 2, this.stageH);
      for (const h of this.highlights) {
        this.dimMask.beginHole();
        if (h.kind === 'circle') {
          this.dimMask.drawCircle(h.cx, h.cy, h.r * 0.96);
        } else {
          this.dimMask.drawRoundedRect(h.cx - h.w / 2, h.cy - h.h / 2, h.w, h.h, h.cornerR);
        }
        this.dimMask.endHole();
      }
      this.dimMask.endFill();
    }

    // 2. 柔和暖金聚光环
    this.highlightRing.clear();
    if (!this.dragDemo) {
      this.highlights.forEach((h, idx) => {
        const isPrimary = idx === this.handAnchorIndex;
        const mainColor = isPrimary ? 0xffe67a : 0xfff4c2;
        if (h.kind === 'circle') {
          this.highlightRing.lineStyle(isPrimary ? 4.5 : 3.2, mainColor, 0.95);
          this.highlightRing.drawCircle(h.cx, h.cy, h.r * 1.03);
          if (isPrimary) {
            this.highlightRing.lineStyle(2, 0xffffff, 0.55);
            this.highlightRing.drawCircle(h.cx, h.cy, h.r * 1.15);
          }
        } else {
          const x = h.cx - h.w / 2;
          const y = h.cy - h.h / 2;
          this.highlightRing.lineStyle(isPrimary ? 4.2 : 3.2, mainColor, 0.95);
          this.highlightRing.drawRoundedRect(x - 2, y - 2, h.w + 4, h.h + 4, h.cornerR + 2);
        }
      });
    }

    if (!this.dragDemo) {
      this.layoutHand(0);
    }
    this.layoutCaption();
  }

  private layoutCaption(): void {
    this.captionGlowHost.removeChildren();
    if (!this.captionText.visible) return;

    const cx = Math.round(this.stageW / 2);
    let cy: number;
    if (this.captionAnchorY !== null) {
      cy = this.captionAnchorY;
    } else if (this.dragDemo) {
      cy = Math.max(170, Math.min(this.dragDemo.fromY, this.dragDemo.toY) - 110);
    } else {
      const h = this.primaryHighlight();
      if (h) {
        const halfH = h.kind === 'circle' ? h.r : h.h / 2;
        const below = h.cy + halfH + 108;
        const above = h.cy - halfH - 74;
        cy = below + 40 < this.stageH - 80 ? below : Math.max(120, above);
      } else {
        cy = Math.round(this.stageH * 0.42);
      }
    }

    this.captionText.position.set(cx, Math.round(cy));
    // 零程序椭圆框！用一层极柔和的暗暖径向柔晕衬托高对比粗描边圆体大字
    const halo = createSoftWarmAuraSprite(
      Math.max(240, Math.min(this.stageW - 24, Math.ceil(this.captionText.width * 1.15))),
      0x1a0b04,
      0.56,
    );
    const lineFactor = Math.max(1, this.captionText.height / 38);
    halo.scale.y *= Math.min(0.74, 0.34 * lineFactor);
    halo.position.set(cx, Math.round(cy + 2));
    this.captionGlowHost.addChild(halo);
  }
}
