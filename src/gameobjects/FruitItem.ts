import * as PIXI from 'pixi.js';
import type { FruitConfig, FruitId } from '@/config/fruits';
import { Game } from '@/core/Game';

let cachedSoftBuoyancyShadowTex: PIXI.Texture | null = null;

function getSoftBuoyancyShadowTexture(): PIXI.Texture {
  if (cachedSoftBuoyancyShadowTex) {
    return cachedSoftBuoyancyShadowTex;
  }
  const size = 64;
  const rgba = new Uint8Array(size * size * 4);
  const half = (size - 1) * 0.5;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = (x - half) / half;
      const dy = (y - half) / half;
      const r2 = dx * dx + dy * dy;
      const a = r2 >= 1 ? 0 : Math.pow(1 - r2, 2.2);
      const o = (y * size + x) * 4;
      rgba[o] = 255;
      rgba[o + 1] = 255;
      rgba[o + 2] = 255;
      rgba[o + 3] = Math.round(a * 255);
    }
  }
  const bt = PIXI.BaseTexture.fromBuffer(rgba, size, size, {
    scaleMode: PIXI.SCALE_MODES.LINEAR,
    mipmap: PIXI.MIPMAP_MODES.OFF,
  });
  cachedSoftBuoyancyShadowTex = new PIXI.Texture(bt);
  return cachedSoftBuoyancyShadowTex;
}

export type FruitPhase = 'bowl' | 'buffer' | 'flying';

export class FruitItem extends PIXI.Container {
  readonly fruitId: FruitId;
  readonly display: PIXI.DisplayObject;
  private readonly contactShadow: PIXI.Sprite;
  /** 半浸汤汁渐变罩：复用水果自身贴图 Alpha 轮廓，精准覆盖水果下半截（零溢出、零遮罩冲突） */
  private readonly halfDipContainer: PIXI.Container;
  private readonly halfDipSprites: Array<{ sprite: PIXI.Sprite; baseAlpha: number }> = [];
  private readonly wetHighlight: PIXI.Graphics;
  private readonly highlightRing: PIXI.Graphics;
  /** 冻果冰块覆盖层：仅在 frozen=true 时可见；与 display 同生同灭 */
  readonly frostOverlay: PIXI.Container;
  private readonly frostIceSprite: PIXI.Sprite;
  /** 冻果倒计时秒数文本（叠在冰块上）；仅 frozen=true 且 remainingMs>0 时显示 */
  readonly frostTimerText: PIXI.Text;
  /** 飞向盘子或已结算时为 true，避免重复点击 */
  picked = false;
  /** 仅在碗内漂移时参与物理与叠放排序 */
  phase: FruitPhase = 'bowl';
  /** 鸳鸯/分区器皿归属池索引（0=左池 1=右池；防止物理漂移越过隔断墙） */
  containerZone?: number;
  /** 在暂存槽内时为槽索引，否则为 null */
  bufferSlotIndex: number | null = null;
  /** 下层储备：暂时不可点击，随订单推进逐步浮出。 */
  hiddenReserve = false;
  /**
   * 冻果标记：水果被冻在冰块里，点击会强制进 buffer 并启动倒计时；
   * 倒计时到 0 自动解冻，期间也可被 Shuffle 立即解冻 / Remove 移除。
   */
  frozen = false;
  /** 冻果剩余解冻毫秒；仅在 phase==='buffer' 且 frozen=true 时由 BowlScene 推进 */
  frostRemainingMs = 0;
  velocityX = 0;
  velocityY = 0;
  /** 2D 刚体角速度（rad/s），碰撞与水波扰动时自由转动 */
  angularVel = 0;
  /** 碗内基础尺寸基准（由浮沉呼吸与水下透视乘算） */
  baseBowlScale = 1;
  /** 手绘水线弧生成冷却（秒） */
  waterlineCooldownSec = 0.35 + Math.random() * 1.3;
  bobSeed = Math.random() * Math.PI * 2;
  baseY = 0;
  /** 叠放用，与 y 解耦的小偏置，避免同 y 时 z 序抖动 */
  depthJitter = Math.random() * 0.001;
  /** 汤内浮沉深度 0=深沉 0.5=半浸 1=浮面，开局均匀分布在深汤/中层/浮面三层 */
  soupDepth = 0.08 + Math.random() * 0.86;
  soupDepthVel = 0;
  /** 配额/洗牌给出的目标浮沉深度 */
  targetSoupDepth = 0.5;
  private readonly activeTickers = new Set<() => void>();

  constructor(config: FruitConfig, texture?: PIXI.Texture | null) {
    super();
    this.fruitId = config.id;

    let displayRatio = 1;
    if (texture) {
      const sprite = new PIXI.Sprite(texture);
      sprite.anchor.set(0.5);
      displayRatio = 88 / Math.max(sprite.texture.width || 88, sprite.texture.height || 88);
      sprite.scale.set(displayRatio);
      this.display = sprite;
    } else {
      const graphic = new PIXI.Graphics();
      graphic.beginFill(0xffffff, 0.16);
      graphic.drawCircle(0, 6, 30);
      graphic.endFill();
      graphic.beginFill(config.color);
      graphic.drawCircle(0, 0, 28);
      graphic.endFill();

      const shine = new PIXI.Graphics();
      shine.beginFill(0xffffff, 0.28);
      shine.drawEllipse(-8, -10, 8, 12);
      shine.endFill();
      graphic.addChild(shine);

      const text = new PIXI.Text(config.label.slice(0, 1), {
        fontSize: 22,
        fill: 0xffffff,
        fontWeight: '700',
      });
      text.anchor.set(0.5);
      graphic.addChild(text);

      this.display = graphic;
    }

    // 轻盈通透的同色系液面浮力柔晕（彻底消除厚重黑阴影！运行时按汤底清爽浅色动态 tint）
    this.contactShadow = new PIXI.Sprite(getSoftBuoyancyShadowTexture());
    this.contactShadow.anchor.set(0.5);
    this.contactShadow.position.set(1, 3);
    this.contactShadow.width = 76;
    this.contactShadow.height = 72;
    this.contactShadow.tint = 0xb8ccb0;
    this.contactShadow.alpha = 0.16;
    this.contactShadow.eventMode = 'none';
    this.addChild(this.contactShadow);

    this.addChild(this.display);

    // 8 段极细腻无缝“半个在水里”汤汁渐变浸润层（仅轻柔浸润下半截，上半截保持 100% 干爽鲜艳高对比）
    this.halfDipContainer = new PIXI.Container();
    this.halfDipContainer.eventMode = 'none';
    this.halfDipContainer.visible = false;
    if (texture && texture.width > 8 && texture.height > 8) {
      const frame = texture.frame;
      const fw = frame.width;
      const fh = frame.height;
      const bandCount = 8;
      const startRatio = 0.48;
      const bandSpan = (1.0 - startRatio) / bandCount;
      for (let b = 0; b < bandCount; b += 1) {
        const y0 = startRatio + b * bandSpan;
        const y1 = b === bandCount - 1 ? 1.0 : y0 + bandSpan;
        const u = (b + 0.5) / bandCount;
        // 柔和轻透渐变（0.03 → 0.36），既体现下半截入汤感，又绝不把鲜亮水果糊成灰泥
        const alpha = 0.03 + Math.pow(u, 1.45) * 0.33;
        const sy = Math.floor(frame.y + fh * y0);
        const nextSy = Math.floor(frame.y + fh * y1);
        const clampedH = Math.max(1, Math.min(frame.y + fh - sy, Math.max(1, nextSy - sy)));
        const subTex = new PIXI.Texture(
          texture.baseTexture,
          new PIXI.Rectangle(frame.x, sy, fw, clampedH),
        );
        const sp = new PIXI.Sprite(subTex);
        sp.anchor.set(0.5, 0);
        sp.scale.set(displayRatio);
        sp.position.set(0, (sy - (frame.y + fh * 0.5)) * displayRatio);
        sp.alpha = alpha;
        sp.eventMode = 'none';
        this.halfDipContainer.addChild(sp);
        this.halfDipSprites.push({ sprite: sp, baseAlpha: alpha });
      }
    }
    this.addChild(this.halfDipContainer);

    this.wetHighlight = new PIXI.Graphics();
    this.wetHighlight.eventMode = 'none';
    this.wetHighlight.visible = false;
    this.addChild(this.wetHighlight);

    this.highlightRing = new PIXI.Graphics();
    this.highlightRing.eventMode = 'none';
    this.highlightRing.visible = false;
    this.addChild(this.highlightRing);

    /** 冻果表现为 2D 扁平冰晶包住水果，默认隐藏，由 BowlScene 在标记冻果时显示。 */
    this.frostOverlay = new PIXI.Container();
    this.frostOverlay.eventMode = 'none';
    this.frostOverlay.visible = false;
    this.frostIceSprite = new PIXI.Sprite(PIXI.Texture.EMPTY);
    this.frostIceSprite.anchor.set(0.5);
    this.frostIceSprite.alpha = 0.54;
    this.frostIceSprite.tint = 0xeefbff;
    this.frostIceSprite.eventMode = 'none';
    this.frostOverlay.addChild(this.frostIceSprite);
    this.addChild(this.frostOverlay);

    this.frostTimerText = new PIXI.Text('', {
      fontSize: 22,
      fill: 0xffffff,
      fontWeight: '900',
      stroke: 0x1c4d7a,
      strokeThickness: 4,
      align: 'center',
    });
    this.frostTimerText.anchor.set(0.5);
    this.frostTimerText.eventMode = 'none';
    this.frostTimerText.visible = false;
    this.addChild(this.frostTimerText);

    this.eventMode = 'static';
    this.cursor = 'pointer';
  }

  destroy(options?: Parameters<PIXI.Container['destroy']>[0]): void {
    for (const ticker of this.activeTickers) {
      Game.ticker.remove(ticker);
    }
    this.activeTickers.clear();
    super.destroy(options);
  }

  /** 设置冻果覆盖用的 2D 粗墨线冰晶贴图；紧贴单颗水果外圈（98px），绝不糊住邻果。 */
  setFrostTexture(texture: PIXI.Texture | null | undefined): void {
    if (!texture) {
      return;
    }
    this.frostIceSprite.texture = texture;
    const targetSide = 98;
    const max = Math.max(texture.width || targetSide, texture.height || targetSide);
    this.frostIceSprite.scale.set(targetSide / max);
  }

  /**
   * 设置“半个在水里”的汤汁浸润渐变罩：
   * - strength = 0：完全浮在水面或已捞起（隐藏）
   * - strength ∈ (0, 1]：下半截按真实轮廓渐进浸入当前汤色，上半截保持干爽明亮
   */
  setHalfDipVisual(strength: number, soupColorHex: number): void {
    const s = Math.max(0, Math.min(1, strength));
    if (s <= 0.02 || this.halfDipSprites.length === 0) {
      this.halfDipContainer.visible = false;
      return;
    }
    this.halfDipContainer.visible = true;
    this.halfDipContainer.y = this.display.y;
    for (const entry of this.halfDipSprites) {
      entry.sprite.tint = soupColorHex;
      entry.sprite.alpha = entry.baseAlpha * s;
    }
  }

  setFrozen(frozen: boolean, durationMs?: number): void {
    this.frozen = frozen;
    this.frostOverlay.visible = frozen;
    if (!frozen) {
      this.frostRemainingMs = 0;
      this.frostTimerText.visible = false;
      this.frostTimerText.text = '';
    } else if (typeof durationMs === 'number' && durationMs > 0) {
      this.frostRemainingMs = durationMs;
      this.refreshFrostTimerLabel();
    }
  }

  refreshFrostTimerLabel(): void {
    if (!this.frozen || this.frostRemainingMs <= 0) {
      this.frostTimerText.visible = false;
      this.frostTimerText.text = '';
      return;
    }
    const sec = Math.max(1, Math.ceil(this.frostRemainingMs / 1000));
    this.frostTimerText.text = String(sec);
    this.frostTimerText.visible = true;
  }

  syncUprightAttachments(): void {
    if (this.frostTimerText.visible) {
      this.frostTimerText.rotation = -this.rotation;
    }
  }

  setBowlBaseScale(scale: number): void {
    this.baseBowlScale = Math.max(0.4, scale);
    this.scale.set(this.baseBowlScale);
  }

  setSoftShadowTint(hex: number): void {
    this.contactShadow.tint = hex;
  }

  applySoupDepthTransition(depth: number): void {
    const d = Math.max(0, Math.min(1, depth));
    if (d < 0.34) {
      this.setSoupDepthVisual('submerged');
      return;
    }
    if (d > 0.68) {
      this.setSoupDepthVisual('surface');
      return;
    }
    // 中层半浸：极轻柔的同色水下浮晕，绝不压黑
    this.wetHighlight.visible = false;
    this.contactShadow.alpha = 0.08;
    this.contactShadow.width = 72;
    this.contactShadow.height = 68;
  }

  setSoupDepthVisual(mode: 'surface' | 'submerged' | 'hidden' | 'standalone'): void {
    this.wetHighlight.visible = false;
    if (mode === 'hidden' || mode === 'submerged') {
      this.contactShadow.alpha = 0;
      if (mode === 'hidden') {
        this.halfDipContainer.visible = false;
      }
      return;
    }
    if (mode === 'standalone') {
      this.contactShadow.alpha = 0;
      this.halfDipContainer.visible = false;
      return;
    }
    // 表层浮果：极轻盈透亮的同色系浅柔浮力晕（零黑影、零沉重感！）
    this.contactShadow.alpha = 0.15;
    this.contactShadow.width = 78;
    this.contactShadow.height = 74;
  }

  playTapPop(kind: 'order' | 'buffer' | 'frozen' = 'order'): void {
    const display = this.display;
    const frost = this.frostOverlay;
    const baseDisplayScaleX = display.scale.x;
    const baseDisplayScaleY = display.scale.y;
    const baseFrostScaleX = frost.scale.x;
    const baseFrostScaleY = frost.scale.y;
    this.halfDipContainer.visible = false;
    this.animate(0.16, (t) => {
      const pop = t < 0.42 ? 1 - 0.1 * (t / 0.42) : 0.9 + Math.sin(((t - 0.42) / 0.58) * Math.PI) * 0.18;
      display.scale.set(baseDisplayScaleX * pop, baseDisplayScaleY * pop);
      frost.scale.set(baseFrostScaleX * pop, baseFrostScaleY * pop);
    }, () => {
      display.scale.set(baseDisplayScaleX, baseDisplayScaleY);
      frost.scale.set(baseFrostScaleX, baseFrostScaleY);
    });
    void kind;
  }

  /** 温和提示可匹配订单果：取消生硬黄色椭圆矢量圈，改用俏皮弹性轻跳 + 轻摇 */
  pulseOrderHint(): void {
    if (this.picked || this.hiddenReserve || this.frozen) {
      return;
    }
    const display = this.display;
    const baseX = display.scale.x;
    const baseY = display.scale.y;
    const baseRot = display.rotation;
    this.animate(0.68, (t) => {
      const env = Math.sin(t * Math.PI);
      const pop = 1 + env * 0.14;
      const rock = Math.sin(t * Math.PI * 3) * 0.11 * env;
      display.scale.set(baseX * pop, baseY * pop);
      display.rotation = baseRot + rock;
    }, () => {
      display.scale.set(baseX, baseY);
      display.rotation = baseRot;
    });
  }

  /** 完成订单加速冻果破冰时的清脆反馈 */
  playFrostCrackStep(): void {
    const frost = this.frostOverlay;
    const baseX = frost.scale.x;
    const baseY = frost.scale.y;
    this.animate(0.24, (t) => {
      const pop = 1 + Math.sin(t * Math.PI) * 0.16;
      frost.scale.set(baseX * pop, baseY * pop);
    }, () => {
      frost.scale.set(baseX, baseY);
    });
  }

  playInvalidShake(): void {
    const baseDisplayX = this.display.x;
    const baseDipX = this.halfDipContainer.x;
    const baseFrostX = this.frostOverlay.x;
    const baseTimerX = this.frostTimerText.x;
    this.animate(0.24, (t) => {
      const fade = 1 - t;
      const offset = Math.sin(t * Math.PI * 6) * 7 * fade;
      this.display.x = baseDisplayX + offset;
      this.halfDipContainer.x = baseDipX + offset;
      this.frostOverlay.x = baseFrostX + offset;
      this.frostTimerText.x = baseTimerX + offset;
    }, () => {
      this.display.x = baseDisplayX;
      this.halfDipContainer.x = baseDipX;
      this.frostOverlay.x = baseFrostX;
      this.frostTimerText.x = baseTimerX;
    });
  }

  private animate(durationSec: number, onUpdate: (t: number) => void, onDone: () => void): void {
    let elapsed = 0;
    const tick = () => {
      if (this.destroyed) {
        Game.ticker.remove(tick);
        this.activeTickers.delete(tick);
        return;
      }
      elapsed += Game.ticker.deltaMS / 1000;
      const t = Math.min(1, elapsed / durationSec);
      onUpdate(t);
      if (t >= 1) {
        Game.ticker.remove(tick);
        this.activeTickers.delete(tick);
        onDone();
      }
    };
    this.activeTickers.add(tick);
    Game.ticker.add(tick);
  }
}
