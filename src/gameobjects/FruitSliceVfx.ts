import * as PIXI from 'pixi.js';
import type { FruitBladeStylePalette } from '@/config/cosmetics';
import { Game } from '@/core/Game';

export interface FruitSliceVfxFrames {
  base: PIXI.BaseTexture;
  silverSlash: PIXI.Texture;
  goldMegaSlash: PIXI.Texture;
  juiceSplash: PIXI.Texture;
  starCluster: PIXI.Texture;
}

export type TickerRegister = (fn: (delta: number) => void) => void;

/** 从 2×2 黑底去背手绘 VFX 图集切片并缓存 4 枚子纹理 */
export function sliceVfxSheetFrames(sheet: PIXI.Texture): FruitSliceVfxFrames | null {
  if (!sheet || sheet === PIXI.Texture.EMPTY || sheet.width < 16 || sheet.height < 16) {
    return null;
  }
  const hw = Math.floor(sheet.width / 2);
  const hh = Math.floor(sheet.height / 2);
  const bt = sheet.baseTexture;
  return {
    base: bt,
    silverSlash: new PIXI.Texture(bt, new PIXI.Rectangle(0, 0, hw, hh)),
    goldMegaSlash: new PIXI.Texture(bt, new PIXI.Rectangle(hw, 0, sheet.width - hw, hh)),
    juiceSplash: new PIXI.Texture(bt, new PIXI.Rectangle(0, hh, hw, sheet.height - hh)),
    starCluster: new PIXI.Texture(bt, new PIXI.Rectangle(hw, hh, sheet.width - hw, sheet.height - hh)),
  };
}

export function disposeVfxFrames(frames: FruitSliceVfxFrames | null): void {
  if (!frames) return;
  for (const t of [frames.silverSlash, frames.goldMegaSlash, frames.juiceSplash, frames.starCluster]) {
    try {
      t.destroy(false);
    } catch (_err) {}
  }
}

/**
 * 真·对半切开果肉分飞动画：
 * 利用当前整果纹理动态裁切左右两半，切口闪白光后向两侧旋飞抛物下落，结束后安全释放子纹理。
 */
export function spawnHalfSplitFruit(
  layer: PIXI.Container,
  fruitTex: PIXI.Texture | null | undefined,
  fruitColor: number,
  x: number,
  y: number,
  displayDiameter: number,
  addTicker: TickerRegister,
  removeTicker: TickerRegister,
): void {
  if (!fruitTex || fruitTex === PIXI.Texture.EMPTY || fruitTex.width < 8 || fruitTex.height < 8) {
    return;
  }
  const frame = fruitTex.frame;
  const halfW = Math.max(2, Math.floor(frame.width / 2));
  const leftTex = new PIXI.Texture(
    fruitTex.baseTexture,
    new PIXI.Rectangle(frame.x, frame.y, halfW, frame.height),
  );
  const rightTex = new PIXI.Texture(
    fruitTex.baseTexture,
    new PIXI.Rectangle(frame.x + halfW, frame.y, Math.max(2, frame.width - halfW), frame.height),
  );

  const scale = displayDiameter / Math.max(1, Math.max(frame.width, frame.height));
  const cutAngle = (Math.random() - 0.5) * 0.48;

  const halves = [
    { tex: leftTex, dir: -1, anchorX: 1 },
    { tex: rightTex, dir: 1, anchorX: 0 },
  ] as const;

  for (const h of halves) {
    const wrap = new PIXI.Container();
    const sp = new PIXI.Sprite(h.tex);
    sp.anchor.set(h.anchorX, 0.5);
    sp.scale.set(scale);
    wrap.addChild(sp);

    // 切口鲜亮果肉高光线
    const rim = new PIXI.Graphics();
    rim.beginFill(0xfffde8, 0.92);
    rim.drawRoundedRect(-2, -displayDiameter * 0.34, 4, displayDiameter * 0.68, 2);
    rim.endFill();
    rim.beginFill(fruitColor, 0.55);
    rim.drawRoundedRect(h.dir > 0 ? 1 : -5, -displayDiameter * 0.3, 4, displayDiameter * 0.6, 2);
    rim.endFill();
    wrap.addChild(rim);

    wrap.position.set(x + h.dir * 3, y);
    wrap.rotation = cutAngle;
    layer.addChild(wrap);

    const vx = h.dir * (145 + Math.random() * 85);
    const vy0 = -(195 + Math.random() * 70);
    const spin = h.dir * (5.2 + Math.random() * 2.4);
    const dur = 0.62;
    let elapsed = 0;

    const tick = (): void => {
      if (wrap.destroyed) {
        removeTicker(tick);
        try { h.tex.destroy(false); } catch (_err) {}
        return;
      }
      elapsed += Game.ticker.deltaMS / 1000;
      const p = Math.min(1, elapsed / dur);
      wrap.x = x + h.dir * 3 + vx * elapsed;
      wrap.y = y + vy0 * elapsed + 560 * elapsed * elapsed;
      wrap.rotation = cutAngle + spin * elapsed;
      wrap.alpha = p < 0.62 ? 1 : 1 - (p - 0.62) / 0.38;
      if (p >= 1) {
        removeTicker(tick);
        wrap.parent?.removeChild(wrap);
        wrap.destroy({ children: true });
        try { h.tex.destroy(false); } catch (_err) {}
      }
    };
    addTicker(tick);
  }
}

/** 降低颜色亮度用于亮底场景下层描色衬托，避免浅白/浅黄刀光在亮色玻璃筒上发虚 */
function darkenColor(hex: number, factor = 0.62): number {
  const r = Math.max(0, Math.min(255, Math.round(((hex >> 16) & 0xff) * factor)));
  const g = Math.max(0, Math.min(255, Math.round(((hex >> 8) & 0xff) * factor)));
  const b = Math.max(0, Math.min(255, Math.round((hex & 0xff) * factor)));
  return (r << 16) | (g << 8) | b;
}

/**
 * 手绘弯月刀气 + 可着色水彩果汁泼溅 + 四角星芒组合特效
 * 遵循亮底双 Pass 显色原则：底层浓彩 Normal 衬影 + 顶层高亮核心，在浅色玻璃筒上照样锋利夺目！
 */
export function spawnPainterlySliceVfx(
  layer: PIXI.Container,
  frames: FruitSliceVfxFrames | null,
  x: number,
  y: number,
  fruitColor: number,
  combo: number,
  isMegaFever: boolean,
  addTicker: TickerRegister,
  removeTicker: TickerRegister,
  bladePalette?: FruitBladeStylePalette | null,
  bladeStar = 1,
): void {
  if (!frames) {
    return;
  }

  // 1. 双层水彩果汁径向飞溅渍（深色果浆衬底 + 鲜亮主色果汁，亮底 100% 清晰可见）
  const splashWrap = new PIXI.Container();
  splashWrap.position.set(x, y);
  splashWrap.rotation = Math.random() * Math.PI * 2;
  const splashShadow = new PIXI.Sprite(frames.juiceSplash);
  splashShadow.anchor.set(0.5);
  splashShadow.tint = darkenColor(fruitColor, 0.58);
  splashShadow.scale.set(1.06);
  splashShadow.position.set(2, 3);
  splashShadow.alpha = 0.72;
  const splash = new PIXI.Sprite(frames.juiceSplash);
  splash.anchor.set(0.5);
  splash.tint = fruitColor;
  splash.alpha = 0.96;
  splashWrap.addChild(splashShadow, splash);

  const splashTargetScale = isMegaFever ? 1.38 : 0.96 + Math.min(0.28, combo * 0.04);
  splashWrap.scale.set(0.32);
  layer.addChild(splashWrap);

  let splashT = 0;
  const splashDur = isMegaFever ? 0.64 : 0.48;
  const splashTick = (): void => {
    if (splashWrap.destroyed) {
      removeTicker(splashTick);
      return;
    }
    splashT += Game.ticker.deltaMS / 1000;
    const p = Math.min(1, splashT / splashDur);
    const ease = 1 - Math.pow(1 - p, 3);
    splashWrap.scale.set(0.32 + (splashTargetScale - 0.32) * ease);
    splashWrap.alpha = p < 0.45 ? 1 : 1 - (p - 0.45) / 0.55;
    if (p >= 1) {
      removeTicker(splashTick);
      splashWrap.parent?.removeChild(splashWrap);
      splashWrap.destroy({ children: true });
    }
  };
  addTicker(splashTick);

  // 2. 双 Pass 手绘弯月刀气（若穿戴扭蛋炫彩刀光，实时映射专属双色刀锋与星芒！）
  const useGold = isMegaFever || combo >= 4 || Boolean(bladePalette);
  const slashTex = useGold ? frames.goldMegaSlash : frames.silverSlash;
  const slashWrap = new PIXI.Container();
  slashWrap.position.set(x, y);
  slashWrap.rotation = isMegaFever ? -0.22 : (combo % 2 === 0 ? -0.32 : 0.32);

  const slashUnder = new PIXI.Sprite(slashTex);
  slashUnder.anchor.set(0.5);
  slashUnder.tint = bladePalette
    ? bladePalette.primaryColor
    : isMegaFever
      ? 0xd9480f
      : darkenColor(fruitColor, 0.72);
  slashUnder.scale.set(1.08, 1.12);
  slashUnder.position.set(2, 4);
  slashUnder.alpha = 0.92;

  const slashCore = new PIXI.Sprite(slashTex);
  slashCore.anchor.set(0.5);
  slashCore.tint = bladePalette
    ? bladePalette.secondaryColor
    : isMegaFever
      ? 0xffe46b
      : 0xffffff;
  slashCore.alpha = 1;
  slashWrap.addChild(slashUnder, slashCore);

  const starBoost = bladePalette && bladeStar >= 3 ? 1.12 : bladePalette && bladeStar >= 2 ? 1.06 : 1;
  const slashBaseScale = (isMegaFever ? 1.56 : 1.12 + Math.min(0.24, combo * 0.04)) * starBoost;
  slashWrap.scale.set(slashBaseScale * 0.58, slashBaseScale * 0.92);
  layer.addChild(slashWrap);

  let slashT = 0;
  const slashDur = isMegaFever ? 0.56 : 0.4;
  const slashTick = (): void => {
    if (slashWrap.destroyed) {
      removeTicker(slashTick);
      return;
    }
    slashT += Game.ticker.deltaMS / 1000;
    const p = Math.min(1, slashT / slashDur);
    const e = 1 - Math.pow(1 - p, 2);
    slashWrap.scale.set(
      slashBaseScale * (0.58 + 0.68 * e),
      slashBaseScale * (0.94 - 0.18 * p),
    );
    slashWrap.y = y - (isMegaFever ? 38 : 16) * e;
    slashWrap.alpha = p < 0.42 ? 1 : 1 - (p - 0.42) / 0.58;
    if (p >= 1) {
      removeTicker(slashTick);
      slashWrap.parent?.removeChild(slashWrap);
      slashWrap.destroy({ children: true });
    }
  };
  addTicker(slashTick);

  // 3. 闪耀四角星芒点缀（浓金描底 + 亮白星心；2★ 刀光星芒轻度提亮，3★ 刀光追加对称流金星辉）
  const starWrap = new PIXI.Container();
  starWrap.position.set(x + (Math.random() - 0.5) * 24, y - 10);
  const starUnder = new PIXI.Sprite(frames.starCluster);
  starUnder.anchor.set(0.5);
  starUnder.tint = bladePalette && bladeStar >= 2 ? bladePalette.primaryColor : 0xe87b12;
  starUnder.scale.set(1.1);
  starUnder.alpha = 0.85;
  const starCore = new PIXI.Sprite(frames.starCluster);
  starCore.anchor.set(0.5);
  starCore.tint = bladePalette && bladeStar >= 3 ? 0xffe46b : bladePalette && bladeStar >= 2 ? bladePalette.sparkColor : 0xfffce0;
  starWrap.addChild(starUnder, starCore);
  if (bladePalette && bladeStar >= 3) {
    const twinStar = new PIXI.Sprite(frames.starCluster);
    twinStar.anchor.set(0.5);
    twinStar.tint = 0xfff8cf;
    twinStar.scale.set(0.62);
    twinStar.position.set(34, -22);
    starWrap.addChild(twinStar);
  }
  starWrap.scale.set(0.22);
  layer.addChild(starWrap);

  const starScaleMul = bladePalette && bladeStar >= 3 ? 1.24 : bladePalette && bladeStar >= 2 ? 1.14 : 1;
  const starTarget = (isMegaFever ? 0.94 : 0.58) * starScaleMul;
  let starT = 0;
  const starDur = isMegaFever ? 0.54 : 0.38;
  const starTick = (): void => {
    if (starWrap.destroyed) {
      removeTicker(starTick);
      return;
    }
    starT += Game.ticker.deltaMS / 1000;
    const p = Math.min(1, starT / starDur);
    starWrap.scale.set(0.22 + starTarget * Math.sin(p * Math.PI * 0.82));
    starWrap.rotation += 0.045;
    starWrap.alpha = p < 0.48 ? 1 : 1 - (p - 0.48) / 0.52;
    if (p >= 1) {
      removeTicker(starTick);
      starWrap.parent?.removeChild(starWrap);
      starWrap.destroy({ children: true });
    }
  };
  addTicker(starTick);
}

/** 必杀月牙横斩专属：从底部主厨横刀向切果筒上方扫出的巨型双层金焰刀气波 */
export function spawnFeverSweepWave(
  layer: PIXI.Container,
  frames: FruitSliceVfxFrames | null,
  centerX: number,
  startY: number,
  endY: number,
  addTicker: TickerRegister,
  removeTicker: TickerRegister,
): void {
  if (!frames) return;
  const wrap = new PIXI.Container();
  wrap.position.set(centerX, startY);
  wrap.rotation = -Math.PI * 0.42;
  const under = new PIXI.Sprite(frames.goldMegaSlash);
  under.anchor.set(0.5);
  under.tint = 0xd9480f;
  under.scale.set(1.08);
  under.position.set(3, 4);
  under.alpha = 0.92;
  const core = new PIXI.Sprite(frames.goldMegaSlash);
  core.anchor.set(0.5);
  core.tint = 0xffeb7a;
  wrap.addChild(under, core);
  wrap.scale.set(1.05, 0.9);
  layer.addChild(wrap);

  let elapsed = 0;
  const dur = 0.5;
  const tick = (): void => {
    if (wrap.destroyed) {
      removeTicker(tick);
      return;
    }
    elapsed += Game.ticker.deltaMS / 1000;
    const p = Math.min(1, elapsed / dur);
    const e = 1 - Math.pow(1 - p, 3);
    wrap.y = startY + (endY - startY) * e;
    wrap.scale.set(1.05 + e * 0.72, 0.9 + Math.sin(p * Math.PI) * 0.35);
    wrap.alpha = p < 0.6 ? 1 : 1 - (p - 0.6) / 0.4;
    if (p >= 1) {
      removeTicker(tick);
      wrap.parent?.removeChild(wrap);
      wrap.destroy({ children: true });
    }
  };
  addTicker(tick);
}
