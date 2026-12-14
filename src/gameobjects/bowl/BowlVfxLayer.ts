import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import {
  spawnArtCalloutBanner,
  spawnConfettiCelebration,
  spawnCrispSparkleBurst,
  spawnEmeraldCheckPop,
  spawnFlyingCoinsToTarget,
  spawnIceShatterFx,
  spawnSparkleTrailGlint,
  spawnWaterDropletSpray,
  spawnWaterRippleFx,
} from '@/utils/JuicyVfxKit';

export type BowlTapFeedbackKind = 'order' | 'buffer' | 'frozen' | 'invalid';

export class BowlVfxLayer extends PIXI.Container {
  private readonly activeTickers = new Set<() => void>();

  constructor() {
    super();
    this.eventMode = 'none';
    this.sortableChildren = true;
  }

  destroy(options?: Parameters<PIXI.Container['destroy']>[0]): void {
    for (const ticker of this.activeTickers) {
      Game.ticker.remove(ticker);
    }
    this.activeTickers.clear();
    super.destroy(options);
  }

  private readonly addTicker = (fn: () => void): void => {
    this.activeTickers.add(fn);
    Game.ticker.add(fn);
  };

  private readonly removeTicker = (fn: () => void): void => {
    this.activeTickers.delete(fn);
    Game.ticker.remove(fn);
  };

  /**
   * 捞水果破水反馈（100% 尊重汤碗物理，绝不乱爆彩色泥汁！）：
   * - 普通果/目标果：清透纯白水花涟漪 + 3~4 颗随破水扬起的晶莹无色小水珠
   * - 冻果：冰晶碎裂冷雾
   * - 无效点选：极轻水面涟漪
   */
  playTapRipple(x: number, y: number, kind: BowlTapFeedbackKind, _fruitColor = 0xfffdf8): void {
    if (kind === 'invalid') {
      spawnWaterRippleFx(this, x, y, 74, 0xfff5f0, this.addTicker, this.removeTicker);
      return;
    }
    if (kind === 'frozen') {
      spawnIceShatterFx(this, x, y, 92, this.addTicker, this.removeTicker);
      spawnWaterRippleFx(this, x, y + 4, 96, 0xe8f9ff, this.addTicker, this.removeTicker);
      return;
    }
    spawnWaterRippleFx(
      this,
      x,
      y + 4,
      kind === 'order' ? 112 : 92,
      0xfffdf8,
      this.addTicker,
      this.removeTicker,
    );
    spawnWaterDropletSpray(
      this,
      x,
      y - 2,
      kind === 'order' ? 4 : 3,
      this.addTicker,
      this.removeTicker,
    );
  }

  /** 破水捞起后的延迟第二圈轻柔扩散涟漪（让水面有真实荡漾层次） */
  playSpoonScoop(x: number, y: number, kind: BowlTapFeedbackKind, _fruitColor = 0xfffdf8): void {
    if (kind === 'invalid') {
      return;
    }
    const rippleTint = kind === 'frozen' ? 0xe0f6ff : 0xfffef8;
    let waited = 0;
    const delaySec = 0.095;
    const timer = (): void => {
      waited += Math.min(0.05, Game.ticker.deltaMS / 1000);
      if (waited < delaySec) return;
      this.removeTicker(timer);
      if (this.destroyed) return;
      spawnWaterRippleFx(
        this,
        x,
        y + 5,
        kind === 'order' ? 132 : 108,
        rippleTint,
        this.addTicker,
        this.removeTicker,
      );
    };
    this.addTicker(timer);
  }

  /** 鲜果飞往订单盘的极纤细清亮星光尾迹 */
  playFlightSparkle(x: number, y: number, _fruitColor = 0xfff8dc): void {
    spawnSparkleTrailGlint(this, x, y, 0xfff8dc, 20, this.addTicker, this.removeTicker);
  }

  /** 连续完成订单时的多巴胺手绘艺术字演出 */
  playComboBanner(x: number, y: number, combo: number, bonusCoins = 0): void {
    const artKey =
      combo >= 5
        ? 'calloutComboGod'
        : combo >= 3
          ? 'calloutComboBurst'
          : combo === 2
            ? 'calloutSuperNice'
            : 'calloutComboFresh';
    const auraColor = combo >= 5 ? 0xffb830 : combo >= 3 ? 0xff7b29 : 0x45d1b8;
    spawnArtCalloutBanner(
      this,
      x,
      y,
      artKey,
      {
        suffixText: `×${combo}!`,
        subText: bonusCoins > 0 ? `连击赏金 +${bonusCoins} 金币` : undefined,
        targetWidth: combo >= 5 ? 212 : combo >= 3 ? 198 : 182,
        withConfetti: combo >= 3,
        auraColor,
        durationSec: 1.0,
      },
      this.addTicker,
      this.removeTicker,
    );
  }

  /**
   * 鲜果落入白瓷订单盘：绝不糊橘黄爆炸图或爆汁！
   * 仅释放 3 颗纤细清透的高光微星点缀瓷面（主戏交给盘子承重微沉、瓷釉扫光与水果 Q 弹落座）。
   */
  playPlateHit(x: number, y: number, _color = 0xfff5c0): void {
    spawnCrispSparkleBurst(this, x, y, 0xfff6c2, 3, 28, this.addTicker, this.removeTicker);
  }

  /** 订单盘 3/3 凑满庆贺：右上角清爽翡翠对勾印章 + 盘沿上方轻盈彩带 + 细密金光微闪（不遮挡盘内水果，无爆炸图） */
  playOrderCompleteBurst(x: number, y: number): void {
    spawnEmeraldCheckPop(this, x + 50, y - 42, 50, this.addTicker, this.removeTicker);
    spawnCrispSparkleBurst(this, x, y - 10, 0xffe985, 5, 58, this.addTicker, this.removeTicker);
    spawnConfettiCelebration(this, x, y - 42, 134, this.addTicker, this.removeTicker);
  }

  /** 冻果破冰解冻：手绘冰晶爆裂 + 「破冰爽消!」手绘艺术字 */
  playFrozenBreak(x: number, y: number, showCallout = true): void {
    spawnIceShatterFx(this, x, y, 134, this.addTicker, this.removeTicker);
    if (showCallout) {
      spawnArtCalloutBanner(
        this,
        x,
        Math.max(180, y - 72),
        'calloutIceBreak',
        { targetWidth: 184, auraColor: 0x56d8ff, durationSec: 0.88 },
        this.addTicker,
        this.removeTicker,
      );
    }
  }

  /** 暂存小碟落位：干爽瓷面绝不放水波纹，仅给 2 颗极轻柔瓷光微闪 */
  playBufferLand(x: number, y: number, _fruitColor = 0xfffef0): void {
    spawnCrispSparkleBurst(this, x, y - 4, 0xfffef0, 2, 18, this.addTicker, this.removeTicker);
  }

  /** 连击赏金金币飞入顶栏动画 */
  playComboBonusCoins(
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    count: number,
    onEachArrive?: (idx: number) => void,
  ): void {
    spawnFlyingCoinsToTarget(
      this,
      fromX,
      fromY,
      toX,
      toY,
      count,
      onEachArrive,
      this.addTicker,
      this.removeTicker,
    );
  }

  /** 搅拌道具：多层纯白清透水花涟漪环旋动扩散 + 飞扬水珠（彻底去除橘黄爆炸星芒） */
  playShuffleStir(x: number, y: number, halfW: number, halfH: number): void {
    const radiusBase = Math.min(halfW, halfH);
    const waves = [0, 0.24, 0.52, 0.82];
    for (let i = 0; i < waves.length; i += 1) {
      const delay = waves[i]!;
      let waited = 0;
      const timer = (): void => {
        waited += Math.min(0.05, Game.ticker.deltaMS / 1000);
        if (waited < delay) return;
        this.removeTicker(timer);
        if (this.destroyed) return;
        const size = radiusBase * (0.92 + i * 0.22);
        spawnWaterRippleFx(this, x, y, size, 0xfffdf8, this.addTicker, this.removeTicker);
        spawnWaterDropletSpray(
          this,
          x + (i - 1.5) * 46,
          y + (i % 2 === 0 ? -24 : 24),
          3,
          this.addTicker,
          this.removeTicker,
        );
      };
      this.addTicker(timer);
    }
  }
}
