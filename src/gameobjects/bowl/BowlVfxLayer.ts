import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import {
  spawnArtCalloutBanner,
  spawnConfettiCelebration,
  spawnFlyingCoinsToTarget,
  spawnIceShatterFx,
  spawnJuiceSplashBurst,
  spawnSparkleTrailGlint,
  spawnStarburstImpact,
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

  /** 手绘高饱和果汁飞溅 / 碎冰反馈（彻底告别程序小圆点） */
  playTapRipple(x: number, y: number, kind: BowlTapFeedbackKind, fruitColor = 0xffe28a): void {
    if (kind === 'invalid') {
      spawnWaterRippleFx(this, x, y, 76, 0xff9b8a, this.addTicker, this.removeTicker);
      return;
    }
    if (kind === 'frozen') {
      spawnIceShatterFx(this, x, y, 96, this.addTicker, this.removeTicker);
      return;
    }
    spawnJuiceSplashBurst(
      this,
      x,
      y,
      fruitColor,
      kind === 'order' ? 114 : 88,
      this.addTicker,
      this.removeTicker,
    );
  }

  /** 破水捞起清透手绘水花涟漪环 + 轻星芒（零每帧 clear + drawCircle） */
  playSpoonScoop(x: number, y: number, kind: BowlTapFeedbackKind, fruitColor = 0xfff0b8): void {
    if (kind === 'invalid') {
      return;
    }
    const rippleTint = kind === 'frozen' ? 0xd0f4ff : kind === 'order' ? 0xfff8e6 : 0xffffff;
    spawnWaterRippleFx(this, x, y + 6, kind === 'order' ? 116 : 94, rippleTint, this.addTicker, this.removeTicker);
    if (kind === 'order') {
      spawnSparkleTrailGlint(this, x, y - 10, fruitColor, 42, this.addTicker, this.removeTicker);
    }
  }

  /** 鲜果飞往订单盘的星芒尾迹 */
  playFlightSparkle(x: number, y: number, fruitColor = 0xffe885): void {
    spawnSparkleTrailGlint(this, x, y, fruitColor, 30, this.addTicker, this.removeTicker);
  }

  /** 连续完成订单时的多巴胺手绘艺术字演出（零程序椭圆框！） */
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
        targetWidth: combo >= 5 ? 216 : combo >= 3 ? 202 : 186,
        withConfetti: combo >= 3,
        auraColor,
        durationSec: 1.02,
      },
      this.addTicker,
      this.removeTicker,
    );
  }

  /** 鲜果精准命中订单盘：手绘八芒金星爆 + 对应果色微溅 */
  playPlateHit(x: number, y: number, color = 0xfff0a6): void {
    spawnStarburstImpact(this, x, y, 92, 0xfff4c2, this.addTicker, this.removeTicker);
    spawnJuiceSplashBurst(this, x, y, color, 74, this.addTicker, this.removeTicker);
  }

  /** 订单盘 3/3 交付高潮：鎏金八芒星爆 + 绘本五彩彩带喷射 */
  playOrderCompleteBurst(x: number, y: number): void {
    spawnStarburstImpact(this, x, y, 168, 0xffe878, this.addTicker, this.removeTicker);
    spawnConfettiCelebration(this, x, y - 10, 194, this.addTicker, this.removeTicker);
  }

  /** 冻果破冰解冻：手绘冰晶爆裂 + 「破冰爽消!」手绘艺术字 */
  playFrozenBreak(x: number, y: number, showCallout = true): void {
    spawnIceShatterFx(this, x, y, 138, this.addTicker, this.removeTicker);
    if (showCallout) {
      spawnArtCalloutBanner(
        this,
        x,
        Math.max(180, y - 72),
        'calloutIceBreak',
        { targetWidth: 186, auraColor: 0x56d8ff, durationSec: 0.88 },
        this.addTicker,
        this.removeTicker,
      );
    }
  }

  /** 暂存碟落位柔和水光涟漪 */
  playBufferLand(x: number, y: number, fruitColor = 0xdff8ff): void {
    spawnWaterRippleFx(this, x, y + 6, 78, fruitColor, this.addTicker, this.removeTicker);
    spawnSparkleTrailGlint(this, x, y - 4, 0xffffff, 34, this.addTicker, this.removeTicker);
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

  /** 搅拌道具：多层手绘水花涟漪环旋动扩散（零程序硬边圆点） */
  playShuffleStir(x: number, y: number, halfW: number, halfH: number): void {
    const radiusBase = Math.min(halfW, halfH);
    const waves = [0, 0.22, 0.48, 0.78];
    for (let i = 0; i < waves.length; i += 1) {
      const delay = waves[i]!;
      let waited = 0;
      const timer = (): void => {
        waited += Math.min(0.05, Game.ticker.deltaMS / 1000);
        if (waited < delay) return;
        this.removeTicker(timer);
        if (this.destroyed) return;
        const size = radiusBase * (0.95 + i * 0.24);
        spawnWaterRippleFx(this, x, y, size, i % 2 === 0 ? 0xfff8eb : 0xdff6ff, this.addTicker, this.removeTicker);
        spawnStarburstImpact(this, x + (i - 1.5) * 44, y + (i % 2 === 0 ? -24 : 22), 78, 0xfff0a8, this.addTicker, this.removeTicker);
      };
      this.addTicker(timer);
    }
  }
}
