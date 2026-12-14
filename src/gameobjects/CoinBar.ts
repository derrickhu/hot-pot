import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { TextureCache } from '@/utils/TextureCache';
import { getCoinBalance } from '@/game/Wallet';
import {
  createStorybookNineSlice,
  preloadStorybookUiKit,
  STORYBOOK_FONT_FAMILY,
} from '@/utils/storybookUiKit';

/**
 * 通用金币显示资源路径，所有场景共用同一张贴图与同一套布局，
 * 避免不同入口分别维护尺寸/绘制兜底。
 */
export const COIN_ICON_TEXTURE_KEY = 'game_coin_icon';
export const COIN_ICON_TEXTURE_PATH = 'assets/images/coin_icon.png';

/** 标准金币条尺寸：左对齐，与首页/局内手绘粗墨线暖木风格统一。 */
const COIN_BAR_HEIGHT = 50;
const COIN_BAR_WIDTH = 164;
const COIN_ICON_TARGET = 52;
const COIN_ICON_CENTER_X = 6;
const COIN_LABEL_OFFSET_X = 42;

/**
 * 通用金币条：日系手绘暖奶白粗墨线胶囊条，带金币图标 + 暖巧克力数字。
 * 外部传入「左中点」坐标，需要刷新数字时调用 refresh()。
 */
export class CoinBar extends PIXI.Container {
  private readonly bgRoot = new PIXI.Container();
  private readonly iconRoot = new PIXI.Container();
  private readonly label: PIXI.Text;

  constructor() {
    super();
    this.eventMode = 'none';

    this.addChild(this.bgRoot);
    this.mountCapsuleBg();

    this.iconRoot.position.set(COIN_ICON_CENTER_X, 0);
    this.addChild(this.iconRoot);

    this.label = new PIXI.Text('0', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 25,
      fill: 0x5c2e12,
      fontWeight: '900',
      stroke: 0xfffaf0,
      strokeThickness: 3,
      lineJoin: 'round',
    });
    this.label.anchor.set(0, 0.5);
    this.label.position.set(COIN_LABEL_OFFSET_X, -1);
    this.label.resolution = 2;
    this.addChild(this.label);

    this.refreshIcon();
    this.refresh();
    void preloadStorybookUiKit().then(() => {
      if (!this.destroyed) {
        this.mountCapsuleBg();
      }
    });
  }

  private mountCapsuleBg(): void {
    const old = this.bgRoot.removeChildren();
    for (const c of old) {
      if (!c.destroyed) {
        c.destroy({ children: true });
      }
    }
    const capsule = createStorybookNineSlice(
      'coinCapsule',
      COIN_BAR_WIDTH,
      COIN_BAR_HEIGHT,
      { left: 36, top: 18, right: 36, bottom: 18 },
      { fill: 0xfff6e2, stroke: 0x522d18, radius: COIN_BAR_HEIGHT / 2, strokeWidth: 4 },
    );
    capsule.position.set(COIN_BAR_WIDTH / 2 - 6, 0);
    this.bgRoot.addChild(capsule);
  }

  refresh(): void {
    this.label.text = String(getCoinBalance());
  }

  /** 贴图加载完成后调用一次以替换绘制兜底。 */
  refreshIcon(): void {
    this.mountCapsuleBg();
    this.iconRoot.removeChildren();
    this.iconRoot.addChild(createCoinIcon(COIN_ICON_TARGET / 2));
  }

  /** 返回金币图标中心的世界坐标，方便各场景金币飞入动画精准落点 */
  getCoinIconGlobalPos(): PIXI.Point {
    return this.iconRoot.toGlobal(new PIXI.Point(0, 0));
  }

  /**
   * 顶部金币栏原地弹出「+N」浮雕加数动画（替代局内冗长文字提醒）：
   * 紧贴金币条正下方弹现、微幅上浮后平滑淡出，绝不顶撞状态栏或遮挡返回键/关卡标题。
   */
  showGainPopup(amount: number): void {
    if (amount <= 0 || this.destroyed) return;
    const txt = new PIXI.Text(`+${amount}`, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 29,
      fill: [0xfff8b5, 0xffd23f],
      fontWeight: '900',
      stroke: 0x5c2408,
      strokeThickness: 6,
      lineJoin: 'round',
      dropShadow: true,
      dropShadowColor: 0x2b1004,
      dropShadowAlpha: 0.45,
      dropShadowBlur: 4,
      dropShadowDistance: 2,
    });
    txt.anchor.set(0.5);
    txt.resolution = 2;
    const baseX = COIN_LABEL_OFFSET_X + 34;
    const startY = 38;
    txt.position.set(baseX, startY);
    txt.scale.set(0.5);
    this.addChild(txt);

    let elapsed = 0;
    const duration = 0.96;
    const tick = (): void => {
      if (txt.destroyed || this.destroyed) {
        Game.ticker.remove(tick);
        return;
      }
      elapsed += Math.min(0.05, Game.ticker.deltaMS / 1000);
      const t = Math.min(1, elapsed / duration);
      const pop =
        t < 0.22
          ? 0.5 + (t / 0.22) * 0.72
          : t < 0.36
            ? 1.22 - ((t - 0.22) / 0.14) * 0.22
            : 1;
      txt.scale.set(pop);
      txt.y = startY + (1 - Math.pow(1 - t, 2)) * 14;
      txt.alpha = t < 0.65 ? 1 : Math.max(0, 1 - (t - 0.65) / 0.35);
      if (t >= 1) {
        Game.ticker.remove(tick);
        txt.parent?.removeChild(txt);
        txt.destroy();
      }
    };
    Game.ticker.add(tick);
  }

  /** 数字刷新后的反馈：金币图标弹动 + 数字短暂放大高亮。 */
  bump(): void {
    let elapsed = 0;
    const duration = 0.36;
    const baseLabelScale = 1;
    const tick = (): void => {
      elapsed += Game.ticker.deltaMS / 1000;
      const p = Math.min(elapsed / duration, 1);
      const bump = 1 + Math.sin(p * Math.PI) * 0.32;
      this.iconRoot.scale.set(bump);
      this.label.scale.set(baseLabelScale + Math.sin(p * Math.PI) * 0.18);
      if (p >= 1) {
        this.iconRoot.scale.set(1);
        this.label.scale.set(baseLabelScale);
        Game.ticker.remove(tick);
      }
    };
    Game.ticker.add(tick);
  }
}

/**
 * 通用金币图标：优先使用 TextureCache 内的统一贴图；尚未加载时回退绘制版。
 * 用于结算弹层等需要更大尺寸的金币插画。
 */
export function createCoinIcon(radius: number): PIXI.Container {
  const root = new PIXI.Container();
  const tex = TextureCache.get(COIN_ICON_TEXTURE_KEY);
  if (tex) {
    const sp = new PIXI.Sprite(tex);
    sp.anchor.set(0.5);
    const sc = (radius * 2) / Math.max(tex.width, tex.height);
    sp.scale.set(sc);
    root.addChild(sp);
    return root;
  }
  const coin = new PIXI.Graphics();
  coin.beginFill(0xffb82e);
  coin.lineStyle(Math.max(3, radius * 0.12), 0x5c2f10, 1);
  coin.drawCircle(0, 0, radius);
  coin.endFill();
  coin.beginFill(0xffe48a);
  coin.drawCircle(0, 0, radius * 0.68);
  coin.endFill();
  coin.beginFill(0xfff3b2);
  drawStar(coin, 0, 0, 5, radius * 0.45, radius * 0.2);
  coin.endFill();
  root.addChild(coin);
  return root;
}

function drawStar(g: PIXI.Graphics, cx: number, cy: number, n: number, outer: number, inner: number): void {
  const step = Math.PI / n;
  const pts: number[] = [];
  for (let i = 0; i < n * 2; i += 1) {
    const r = i % 2 === 0 ? outer : inner;
    const a = -Math.PI / 2 + i * step;
    pts.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  g.drawPolygon(pts);
}
