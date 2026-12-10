import * as PIXI from 'pixi.js';
import type { FruitConfig, FruitId } from '@/config/fruits';
import { Game } from '@/core/Game';

export type FruitPhase = 'bowl' | 'buffer' | 'flying';

export class FruitItem extends PIXI.Container {
  readonly fruitId: FruitId;
  readonly display: PIXI.DisplayObject;
  private readonly contactShadow: PIXI.Graphics;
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
  /** 汤内浮沉深度 0=浸没 1=浮面，由 BowlScene 平滑积分 */
  soupDepth = 0.28 + Math.random() * 0.44;
  soupDepthVel = 0;
  /** 配额/洗牌给出的目标浮沉深度 */
  targetSoupDepth = 0.5;
  private readonly activeTickers = new Set<() => void>();

  constructor(config: FruitConfig, texture?: PIXI.Texture | null) {
    super();
    this.fruitId = config.id;

    if (texture) {
      const sprite = new PIXI.Sprite(texture);
      sprite.anchor.set(0.5);
      const ratio = 88 / Math.max(sprite.texture.width || 88, sprite.texture.height || 88);
      sprite.scale.set(ratio);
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

    // 柔和贴底的水下漫射影（去掉原先偏下硬边深棕椭圆，消除“贴纸浮在白纸上”的假感）
    this.contactShadow = new PIXI.Graphics();
    this.contactShadow.beginFill(0x2a1408, 0.09);
    this.contactShadow.drawCircle(2, 5, 36);
    this.contactShadow.endFill();
    this.contactShadow.beginFill(0x2a1408, 0.12);
    this.contactShadow.drawCircle(1, 3, 27);
    this.contactShadow.endFill();
    this.contactShadow.eventMode = 'none';
    this.addChild(this.contactShadow);

    this.addChild(this.display);

    this.wetHighlight = new PIXI.Graphics();
    this.wetHighlight.eventMode = 'none';
    this.wetHighlight.visible = false;
    this.addChild(this.wetHighlight);

    this.highlightRing = new PIXI.Graphics();
    this.highlightRing.eventMode = 'none';
    this.highlightRing.visible = false;
    this.addChild(this.highlightRing);

    /** 冻果表现为冰块资源包住水果，默认隐藏，由 BowlScene 在标记冻果时显示。 */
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
   * 标记 / 取消「冻果」状态。
   * - 传 durationMs > 0 时同时启动倒计时（覆盖之前的剩余时间）；
   * - 解冻时清零倒计时并隐藏文字。
   */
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

  /** 同步刷新倒计时数字显示（按整秒向上取整；剩余 0 时隐藏） */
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

  /** 保持冻果倒计时文字始终直立，不随水果 360° 漂浮旋转倒置 */
  syncUprightAttachments(): void {
    if (this.frostTimerText.visible) {
      this.frostTimerText.rotation = -this.rotation;
    }
  }

  setBowlBaseScale(scale: number): void {
    this.baseBowlScale = Math.max(0.4, scale);
    this.scale.set(this.baseBowlScale);
  }

  /** 按连续深度 0~1 过渡阴影与汤汁染色（取消生硬静态椭圆线框，改由动态水线弧表现） */
  applySoupDepthTransition(depth: number): void {
    const d = Math.max(0, Math.min(1, depth));
    if (d < 0.32) {
      this.setSoupDepthVisual('submerged');
      return;
    }
    if (d > 0.68) {
      this.setSoupDepthVisual('surface');
      return;
    }
    this.setSoupDepthVisual('submerged');
    this.contactShadow.alpha = 0.04 + d * 0.16;
    this.contactShadow.scale.set(0.86 + d * 0.12);
  }

  setSoupDepthVisual(mode: 'surface' | 'submerged' | 'hidden' | 'standalone'): void {
    this.wetHighlight.visible = false;
    if (mode === 'hidden') {
      this.contactShadow.alpha = 0;
      return;
    }
    if (mode === 'submerged') {
      this.contactShadow.alpha = 0.04;
      this.contactShadow.scale.set(0.84);
      return;
    }
    if (mode === 'standalone') {
      this.contactShadow.alpha = 0.14;
      this.contactShadow.scale.set(0.92);
      return;
    }
    this.contactShadow.alpha = 0.24;
    this.contactShadow.scale.set(1.0);
  }

  playTapPop(kind: 'order' | 'buffer' | 'frozen' = 'order'): void {
    const display = this.display;
    const frost = this.frostOverlay;
    const baseDisplayScaleX = display.scale.x;
    const baseDisplayScaleY = display.scale.y;
    const baseFrostScaleX = frost.scale.x;
    const baseFrostScaleY = frost.scale.y;
    const color = kind === 'order' ? 0xffe07a : kind === 'frozen' ? 0xbde9ff : 0xdff8ff;
    this.highlightRing.visible = true;
    this.animate(0.18, (t) => {
      const pop = t < 0.42 ? 1 - 0.1 * (t / 0.42) : 0.9 + Math.sin(((t - 0.42) / 0.58) * Math.PI) * 0.18;
      display.scale.set(baseDisplayScaleX * pop, baseDisplayScaleY * pop);
      frost.scale.set(baseFrostScaleX * pop, baseFrostScaleY * pop);
      const fade = 1 - t;
      this.highlightRing.clear();
      this.highlightRing.lineStyle(5 * fade, color, 0.82 * fade);
      this.highlightRing.drawEllipse(0, 3, 38 + t * 16, 28 + t * 10);
    }, () => {
      display.scale.set(baseDisplayScaleX, baseDisplayScaleY);
      frost.scale.set(baseFrostScaleX, baseFrostScaleY);
      this.highlightRing.clear();
      this.highlightRing.visible = false;
    });
  }

  /** 闲置目标轻提示：柔和暖金光晕呼吸一次，引导视线找到表层可交付水果 */
  pulseOrderHint(): void {
    if (this.picked || this.hiddenReserve || this.frozen) {
      return;
    }
    this.highlightRing.visible = true;
    this.animate(0.92, (t) => {
      const wave = Math.sin(t * Math.PI);
      this.highlightRing.clear();
      this.highlightRing.beginFill(0xfff6b8, 0.18 * wave);
      this.highlightRing.drawEllipse(0, 2, 42 + wave * 8, 32 + wave * 6);
      this.highlightRing.endFill();
      this.highlightRing.lineStyle(4.2, 0xffe46b, 0.82 * wave);
      this.highlightRing.drawEllipse(0, 2, 40 + wave * 10, 30 + wave * 7);
    }, () => {
      this.highlightRing.clear();
      this.highlightRing.visible = false;
    });
  }

  /** 完成订单加速冻果破冰时的清脆反馈 */
  playFrostCrackStep(): void {
    const frost = this.frostOverlay;
    const baseX = frost.scale.x;
    const baseY = frost.scale.y;
    this.highlightRing.visible = true;
    this.animate(0.24, (t) => {
      const fade = 1 - t;
      const pop = 1 + Math.sin(t * Math.PI) * 0.16;
      frost.scale.set(baseX * pop, baseY * pop);
      this.highlightRing.clear();
      this.highlightRing.lineStyle(4.5 * fade, 0x9be7ff, 0.9 * fade);
      this.highlightRing.drawEllipse(0, 0, 36 + t * 18, 28 + t * 14);
    }, () => {
      frost.scale.set(baseX, baseY);
      this.highlightRing.clear();
      this.highlightRing.visible = false;
    });
  }

  playInvalidShake(): void {
    const baseDisplayX = this.display.x;
    const baseFrostX = this.frostOverlay.x;
    const baseTimerX = this.frostTimerText.x;
    this.highlightRing.visible = true;
    this.animate(0.24, (t) => {
      const fade = 1 - t;
      const offset = Math.sin(t * Math.PI * 6) * 7 * fade;
      this.display.x = baseDisplayX + offset;
      this.frostOverlay.x = baseFrostX + offset;
      this.frostTimerText.x = baseTimerX + offset;
      this.highlightRing.clear();
      this.highlightRing.lineStyle(4 * fade, 0xff7f6e, 0.76 * fade);
      this.highlightRing.drawEllipse(0, 3, 40 + t * 8, 30 + t * 6);
    }, () => {
      this.display.x = baseDisplayX;
      this.frostOverlay.x = baseFrostX;
      this.frostTimerText.x = baseTimerX;
      this.highlightRing.clear();
      this.highlightRing.visible = false;
    });
  }

  private animate(durationSec: number, onFrame: (t: number) => void, onDone: () => void): void {
    let elapsed = 0;
    const ticker = () => {
      elapsed += Game.ticker.deltaMS / 1000;
      const t = Math.min(1, elapsed / durationSec);
      onFrame(t);
      if (t >= 1) {
        Game.ticker.remove(ticker);
        this.activeTickers.delete(ticker);
        onDone();
      }
    };
    this.activeTickers.add(ticker);
    Game.ticker.add(ticker);
  }
}
