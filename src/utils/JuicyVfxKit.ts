import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { loadGachaAssetsSubpackage } from '@/utils/loadBowlSubpackage';
import { getStorybookModalV2Tex } from '@/utils/storybookModalBoards';
import { createSoftWarmAuraSprite, STORYBOOK_FONT_FAMILY } from '@/utils/storybookUiKit';
import { TextureCache } from '@/utils/TextureCache';

const JUICE_VFX_DIR = 'subpackages/gacha_assets/assets/images/fx_juice_v2';
const CALLOUTS_DIR = 'subpackages/gacha_assets/assets/images/fx_callouts';

export const JUICY_VFX_ASSETS = {
  juiceSplash: `${JUICE_VFX_DIR}/fx_juice_splash_white.png`,
  starburst: `${JUICE_VFX_DIR}/fx_starburst_gold.png`,
  waterRipple: `${JUICE_VFX_DIR}/fx_water_ripple_ring.png`,
  iceShatter: `${JUICE_VFX_DIR}/fx_ice_shatter_burst.png`,
  confetti: `${JUICE_VFX_DIR}/fx_confetti_cluster.png`,
  woodSplinters: `${JUICE_VFX_DIR}/fx_wood_splinters.png`,
  emeraldCheck: `${JUICE_VFX_DIR}/fx_emerald_check.png`,
  coinFly: `${JUICE_VFX_DIR}/fx_golden_coin_fly.png`,
  calloutSuperNice: `${CALLOUTS_DIR}/callout_super_nice.png`,
  calloutChainRush: `${CALLOUTS_DIR}/callout_chain_rush.png`,
  calloutIceBreak: `${CALLOUTS_DIR}/callout_ice_break.png`,
  calloutPerfectClear: `${CALLOUTS_DIR}/callout_perfect_clear.png`,
} as const;

export type JuicyVfxAssetKey = keyof typeof JUICY_VFX_ASSETS;

export type JuicyCalloutArtKey =
  | 'calloutComboFresh'
  | 'calloutComboBurst'
  | 'calloutComboGod'
  | 'calloutFeverSlash'
  | 'calloutSuperNice'
  | 'calloutChainRush'
  | 'calloutIceBreak'
  | 'calloutPerfectClear';

function vfxKey(key: JuicyVfxAssetKey): string {
  return `juicy_vfx_v2_${key}`;
}

export function getJuicyVfxTex(key: JuicyVfxAssetKey): PIXI.Texture | null {
  const tex = TextureCache.get(vfxKey(key));
  return tex && tex !== PIXI.Texture.EMPTY && tex.width > 4 ? tex : null;
}

export function getCalloutArtTex(key: JuicyCalloutArtKey): PIXI.Texture | null {
  if (
    key === 'calloutSuperNice' ||
    key === 'calloutChainRush' ||
    key === 'calloutIceBreak' ||
    key === 'calloutPerfectClear'
  ) {
    return getJuicyVfxTex(key);
  }
  return getStorybookModalV2Tex(key);
}

let preloadPromise: Promise<void> | null = null;

/** 预加载全游统一的高饱和手绘操作反馈 VFX 与艺术字套件（全量落于 gacha_assets 分包，0 KB 主包增量） */
export function preloadJuicyVfxKit(): Promise<void> {
  if (!preloadPromise) {
    preloadPromise = (async () => {
      await loadGachaAssetsSubpackage();
      await Promise.all(
        (Object.keys(JUICY_VFX_ASSETS) as JuicyVfxAssetKey[]).map((key) =>
          TextureCache.load(vfxKey(key), JUICY_VFX_ASSETS[key]),
        ),
      );
    })().catch(() => {
      preloadPromise = null;
    });
  }
  return preloadPromise;
}

export type VfxTickerFn = () => void;
export type VfxTickerRegistrar = (fn: VfxTickerFn) => void;

function defaultAddTicker(fn: VfxTickerFn): void {
  Game.ticker.add(fn);
}

function defaultRemoveTicker(fn: VfxTickerFn): void {
  Game.ticker.remove(fn);
}

function easeOutCubic(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return 1 - (1 - x) * (1 - x) * (1 - x);
}

function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const x = Math.max(0, Math.min(1, t));
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function darkenHex(hex: number, factor = 0.56): number {
  const r = Math.max(0, Math.min(255, Math.round(((hex >> 16) & 0xff) * factor)));
  const g = Math.max(0, Math.min(255, Math.round(((hex >> 8) & 0xff) * factor)));
  const b = Math.max(0, Math.min(255, Math.round((hex & 0xff) * factor)));
  return (r << 16) | (g << 8) | b;
}

function brightenHex(hex: number, mix = 0.42): number {
  const r = Math.min(255, Math.round(((hex >> 16) & 0xff) + (255 - ((hex >> 16) & 0xff)) * mix));
  const g = Math.min(255, Math.round(((hex >> 8) & 0xff) + (255 - ((hex >> 8) & 0xff)) * mix));
  const b = Math.min(255, Math.round((hex & 0xff) + (255 - (hex & 0xff)) * mix));
  return (r << 16) | (g << 8) | b;
}

function runAnim(
  durationSec: number,
  onStep: (t: number, dt: number) => boolean | void,
  onDone: () => void,
  addTicker: VfxTickerRegistrar = defaultAddTicker,
  removeTicker: VfxTickerRegistrar = defaultRemoveTicker,
): void {
  let elapsed = 0;
  const tick: VfxTickerFn = () => {
    const dt = Math.min(0.05, Game.ticker.deltaMS / 1000);
    elapsed += dt;
    const t = Math.min(1, elapsed / Math.max(0.01, durationSec));
    const keep = onStep(t, dt);
    if (keep === false || t >= 1) {
      removeTicker(tick);
      onDone();
    }
  };
  addTicker(tick);
}

/** 面积守恒的弹性挤压拉伸动画（Squash & Stretch：点击、落盘、翻牌、果盘命中通用） */
export function playElasticSquashPop(
  node: PIXI.DisplayObject,
  stretchX = 1.15,
  squashY = 0.87,
  durationSec = 0.24,
  addTicker: VfxTickerRegistrar = defaultAddTicker,
  removeTicker: VfxTickerRegistrar = defaultRemoveTicker,
): void {
  if (!node || node.destroyed) return;
  const baseX = node.scale.x || 1;
  const baseY = node.scale.y || 1;
  runAnim(
    durationSec,
    (t) => {
      if (node.destroyed) return false;
      if (t < 0.35) {
        const k = easeOutCubic(t / 0.35);
        node.scale.set(
          baseX * (1 + (stretchX - 1) * k),
          baseY * (1 + (squashY - 1) * k),
        );
      } else if (t < 0.72) {
        const k = (t - 0.35) / 0.37;
        const reboundX = 1 - (stretchX - 1) * 0.32;
        const reboundY = 1 + (1 - squashY) * 0.36;
        node.scale.set(
          baseX * (stretchX + (reboundX - stretchX) * k),
          baseY * (squashY + (reboundY - squashY) * k),
        );
      } else {
        const k = easeOutCubic((t - 0.72) / 0.28);
        const reboundX = 1 - (stretchX - 1) * 0.32;
        const reboundY = 1 + (1 - squashY) * 0.36;
        node.scale.set(
          baseX * (reboundX + (1 - reboundX) * k),
          baseY * (reboundY + (1 - reboundY) * k),
        );
      }
      return true;
    },
    () => {
      if (!node.destroyed) {
        node.scale.set(baseX, baseY);
      }
    },
    addTicker,
    removeTicker,
  );
}

/**
 * 亮底双 Pass 手绘鲜果汁水径向飞溅：
 * 底层深色浓缩果浆衬影（AlphaBlend 保饱和度）+ 顶层鲜亮主色果汁 + 高光微闪核心，零黑边零程序圆圈！
 */
export function spawnJuiceSplashBurst(
  layer: PIXI.Container,
  x: number,
  y: number,
  fruitColor: number,
  targetSize = 112,
  addTicker: VfxTickerRegistrar = defaultAddTicker,
  removeTicker: VfxTickerRegistrar = defaultRemoveTicker,
): void {
  const tex = getJuicyVfxTex('juiceSplash');
  if (!tex || layer.destroyed) return;

  const wrap = new PIXI.Container();
  wrap.position.set(x, y);
  wrap.rotation = Math.random() * Math.PI * 2;
  wrap.zIndex = 62;

  const under = new PIXI.Sprite(tex);
  under.anchor.set(0.5);
  under.tint = darkenHex(fruitColor, 0.48);
  under.scale.set(1.07);
  under.position.set(2, 3);
  under.alpha = 0.88;

  const core = new PIXI.Sprite(tex);
  core.anchor.set(0.5);
  core.tint = fruitColor;
  core.alpha = 1;

  const gloss = new PIXI.Sprite(tex);
  gloss.anchor.set(0.5);
  gloss.tint = brightenHex(fruitColor, 0.65);
  gloss.scale.set(0.76);
  gloss.blendMode = PIXI.BLEND_MODES.ADD;
  gloss.alpha = 0.36;

  wrap.addChild(under, core, gloss);
  const baseScale = targetSize / Math.max(tex.width, tex.height);
  wrap.scale.set(baseScale * 0.28);
  layer.addChild(wrap);

  runAnim(
    0.42,
    (t) => {
      if (wrap.destroyed) return false;
      const grow = easeOutCubic(t);
      wrap.scale.set(baseScale * (0.28 + 0.86 * grow));
      wrap.alpha = t < 0.45 ? 1 : 1 - (t - 0.45) / 0.55;
      gloss.alpha = 0.45 * (1 - t);
      return true;
    },
    () => {
      if (!wrap.destroyed) {
        wrap.parent?.removeChild(wrap);
        wrap.destroy({ children: true });
      }
    },
    addTicker,
    removeTicker,
  );
}

/**
 * 亮底双 Pass 手绘八芒鎏金星爆（用于订单完成、三消、托盘打包、目标收集高潮）
 */
export function spawnStarburstImpact(
  layer: PIXI.Container,
  x: number,
  y: number,
  targetSize = 148,
  tintColor = 0xffffff,
  addTicker: VfxTickerRegistrar = defaultAddTicker,
  removeTicker: VfxTickerRegistrar = defaultRemoveTicker,
): void {
  const tex = getJuicyVfxTex('starburst');
  if (!tex || layer.destroyed) return;

  const wrap = new PIXI.Container();
  wrap.position.set(x, y);
  wrap.zIndex = 68;

  const under = new PIXI.Sprite(tex);
  under.anchor.set(0.5);
  under.tint = tintColor === 0xffffff ? 0xf29f24 : darkenHex(tintColor, 0.72);
  under.scale.set(1.08);
  under.alpha = 0.86;

  const core = new PIXI.Sprite(tex);
  core.anchor.set(0.5);
  core.tint = tintColor;
  core.alpha = 1;

  const glow = new PIXI.Sprite(tex);
  glow.anchor.set(0.5);
  glow.tint = 0xfff8d6;
  glow.scale.set(0.84);
  glow.blendMode = PIXI.BLEND_MODES.ADD;
  glow.alpha = 0.5;

  wrap.addChild(under, core, glow);
  const baseScale = targetSize / Math.max(tex.width, tex.height);
  const startRot = (Math.random() - 0.5) * 0.5;
  wrap.rotation = startRot;
  wrap.scale.set(baseScale * 0.2);
  layer.addChild(wrap);

  runAnim(
    0.48,
    (t) => {
      if (wrap.destroyed) return false;
      const pop = t < 0.28 ? easeOutBack(t / 0.28) : 1 + (t - 0.28) * 0.22;
      wrap.scale.set(baseScale * pop);
      wrap.rotation = startRot + t * 0.42;
      wrap.alpha = t < 0.42 ? 1 : 1 - (t - 0.42) / 0.58;
      return true;
    },
    () => {
      if (!wrap.destroyed) {
        wrap.parent?.removeChild(wrap);
        wrap.destroy({ children: true });
      }
    },
    addTicker,
    removeTicker,
  );
}

/** 手绘破水清透水花涟漪环（替代程序每帧 clear + drawCircle 假波纹） */
export function spawnWaterRippleFx(
  layer: PIXI.Container,
  x: number,
  y: number,
  targetSize = 110,
  tintColor = 0xffffff,
  addTicker: VfxTickerRegistrar = defaultAddTicker,
  removeTicker: VfxTickerRegistrar = defaultRemoveTicker,
): void {
  const tex = getJuicyVfxTex('waterRipple');
  if (!tex || layer.destroyed) return;

  const wrap = new PIXI.Container();
  wrap.position.set(x, y);
  wrap.zIndex = 56;

  const sp = new PIXI.Sprite(tex);
  sp.anchor.set(0.5);
  sp.tint = tintColor;
  wrap.addChild(sp);

  const baseScale = targetSize / Math.max(tex.width, tex.height);
  wrap.scale.set(baseScale * 0.34);
  layer.addChild(wrap);

  runAnim(
    0.38,
    (t) => {
      if (wrap.destroyed) return false;
      const e = easeOutCubic(t);
      wrap.scale.set(baseScale * (0.34 + 0.82 * e));
      wrap.alpha = t < 0.3 ? 0.96 : (1 - (t - 0.3) / 0.7) * 0.96;
      return true;
    },
    () => {
      if (!wrap.destroyed) {
        wrap.parent?.removeChild(wrap);
        wrap.destroy({ children: true });
      }
    },
    addTicker,
    removeTicker,
  );
}

/** 手绘晶透冰晶爆碎特效（冻果破冰 / 冰爽果 / 每日微冰破冰） */
export function spawnIceShatterFx(
  layer: PIXI.Container,
  x: number,
  y: number,
  targetSize = 136,
  addTicker: VfxTickerRegistrar = defaultAddTicker,
  removeTicker: VfxTickerRegistrar = defaultRemoveTicker,
): void {
  const tex = getJuicyVfxTex('iceShatter');
  if (!tex || layer.destroyed) return;

  const wrap = new PIXI.Container();
  wrap.position.set(x, y);
  wrap.zIndex = 70;

  const under = new PIXI.Sprite(tex);
  under.anchor.set(0.5);
  under.tint = 0x2a88c8;
  under.scale.set(1.05);
  under.position.set(0, 2);
  under.alpha = 0.72;

  const core = new PIXI.Sprite(tex);
  core.anchor.set(0.5);
  core.alpha = 1;

  const glint = new PIXI.Sprite(tex);
  glint.anchor.set(0.5);
  glint.blendMode = PIXI.BLEND_MODES.ADD;
  glint.alpha = 0.45;

  wrap.addChild(under, core, glint);
  const baseScale = targetSize / Math.max(tex.width, tex.height);
  wrap.scale.set(baseScale * 0.25);
  layer.addChild(wrap);

  runAnim(
    0.5,
    (t) => {
      if (wrap.destroyed) return false;
      const e = easeOutCubic(t);
      wrap.scale.set(baseScale * (0.25 + 0.95 * e));
      wrap.rotation = t * 0.28;
      wrap.y = y - Math.sin(t * Math.PI) * 10 + t * 14;
      wrap.alpha = t < 0.46 ? 1 : 1 - (t - 0.46) / 0.54;
      return true;
    },
    () => {
      if (!wrap.destroyed) {
        wrap.parent?.removeChild(wrap);
        wrap.destroy({ children: true });
      }
    },
    addTicker,
    removeTicker,
  );
}

/** 手绘暖橡木箱爆裂飞屑（果茶店障碍木箱破碎） */
export function spawnWoodCrateSmashFx(
  layer: PIXI.Container,
  x: number,
  y: number,
  targetSize = 144,
  addTicker: VfxTickerRegistrar = defaultAddTicker,
  removeTicker: VfxTickerRegistrar = defaultRemoveTicker,
): void {
  const tex = getJuicyVfxTex('woodSplinters');
  if (!tex || layer.destroyed) return;

  const sp = new PIXI.Sprite(tex);
  sp.anchor.set(0.5);
  sp.position.set(x, y);
  sp.zIndex = 68;
  const baseScale = targetSize / Math.max(tex.width, tex.height);
  sp.scale.set(baseScale * 0.35);
  layer.addChild(sp);

  runAnim(
    0.46,
    (t) => {
      if (sp.destroyed) return false;
      const e = easeOutCubic(t);
      sp.scale.set(baseScale * (0.35 + 0.85 * e));
      sp.y = y - Math.sin(t * Math.PI) * 14 + t * 18;
      sp.alpha = t < 0.5 ? 1 : 1 - (t - 0.5) / 0.5;
      return true;
    },
    () => {
      if (!sp.destroyed) {
        sp.parent?.removeChild(sp);
        sp.destroy();
      }
    },
    addTicker,
    removeTicker,
  );
}

/** 手绘绘本彩带欢庆喷射（订单完成、满袋爆单、高连击高潮） */
export function spawnConfettiCelebration(
  layer: PIXI.Container,
  x: number,
  y: number,
  targetSize = 186,
  addTicker: VfxTickerRegistrar = defaultAddTicker,
  removeTicker: VfxTickerRegistrar = defaultRemoveTicker,
): void {
  const tex = getJuicyVfxTex('confetti');
  if (!tex || layer.destroyed) return;

  const sp = new PIXI.Sprite(tex);
  sp.anchor.set(0.5);
  sp.position.set(x, y);
  sp.zIndex = 74;
  const baseScale = targetSize / Math.max(tex.width, tex.height);
  const startRot = (Math.random() - 0.5) * 0.35;
  sp.rotation = startRot;
  sp.scale.set(baseScale * 0.26);
  layer.addChild(sp);

  runAnim(
    0.72,
    (t) => {
      if (sp.destroyed) return false;
      const pop = t < 0.26 ? easeOutBack(t / 0.26) : 1 + (t - 0.26) * 0.18;
      sp.scale.set(baseScale * pop);
      sp.y = y - Math.sin(Math.min(1, t * 1.4) * Math.PI * 0.5) * 28 + t * t * 34;
      sp.rotation = startRot + Math.sin(t * Math.PI * 2) * 0.08;
      sp.alpha = t < 0.58 ? 1 : 1 - (t - 0.58) / 0.42;
      return true;
    },
    () => {
      if (!sp.destroyed) {
        sp.parent?.removeChild(sp);
        sp.destroy();
      }
    },
    addTicker,
    removeTicker,
  );
}

/** 手绘翡翠高光打勾印章弹出（替代程序绿线对勾） */
export function spawnEmeraldCheckPop(
  layer: PIXI.Container,
  x: number,
  y: number,
  targetSize = 62,
  addTicker: VfxTickerRegistrar = defaultAddTicker,
  removeTicker: VfxTickerRegistrar = defaultRemoveTicker,
): void {
  const tex = getJuicyVfxTex('emeraldCheck');
  if (!tex || layer.destroyed) return;

  const sp = new PIXI.Sprite(tex);
  sp.anchor.set(0.5);
  sp.position.set(x, y);
  sp.zIndex = 72;
  const baseScale = targetSize / Math.max(tex.width, tex.height);
  sp.scale.set(baseScale * 0.2);
  layer.addChild(sp);

  runAnim(
    0.46,
    (t) => {
      if (sp.destroyed) return false;
      const pop = t < 0.32 ? easeOutBack(t / 0.32) : 1;
      sp.scale.set(baseScale * pop);
      sp.y = y - easeOutCubic(t) * 14;
      sp.alpha = t < 0.62 ? 1 : 1 - (t - 0.62) / 0.38;
      return true;
    },
    () => {
      if (!sp.destroyed) {
        sp.parent?.removeChild(sp);
        sp.destroy();
      }
    },
    addTicker,
    removeTicker,
  );
}

/** 轻量级手绘星芒飞行尾迹点（替代飞行拖尾程序小星星） */
export function spawnSparkleTrailGlint(
  layer: PIXI.Container,
  x: number,
  y: number,
  tintColor = 0xfff0a0,
  targetSize = 26,
  addTicker: VfxTickerRegistrar = defaultAddTicker,
  removeTicker: VfxTickerRegistrar = defaultRemoveTicker,
): void {
  const tex = getJuicyVfxTex('starburst');
  if (!tex || layer.destroyed) return;

  const sp = new PIXI.Sprite(tex);
  sp.anchor.set(0.5);
  sp.tint = tintColor;
  sp.position.set(x, y);
  sp.rotation = Math.random() * Math.PI;
  sp.zIndex = 58;
  const baseScale = targetSize / Math.max(tex.width, tex.height);
  sp.scale.set(baseScale);
  layer.addChild(sp);

  runAnim(
    0.26,
    (t) => {
      if (sp.destroyed) return false;
      sp.scale.set(baseScale * (1 - 0.65 * t));
      sp.alpha = (1 - t) * 0.92;
      return true;
    },
    () => {
      if (!sp.destroyed) {
        sp.parent?.removeChild(sp);
        sp.destroy();
      }
    },
    addTicker,
    removeTicker,
  );
}

/**
 * 手绘 3D 金币沿弧线连串飞向顶部金币栏（用于鎏金果、招牌外带、连击赏金）
 */
export function spawnFlyingCoinsToTarget(
  layer: PIXI.Container,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  count = 3,
  onEachArrive?: (index: number) => void,
  addTicker: VfxTickerRegistrar = defaultAddTicker,
  removeTicker: VfxTickerRegistrar = defaultRemoveTicker,
): void {
  const tex = getJuicyVfxTex('coinFly');
  if (!tex || layer.destroyed) {
    for (let i = 0; i < count; i += 1) onEachArrive?.(i);
    return;
  }

  const safeCount = Math.max(1, Math.min(6, count));
  for (let i = 0; i < safeCount; i += 1) {
    const delay = i * 0.065;
    const sp = new PIXI.Sprite(tex);
    sp.anchor.set(0.5);
    const baseScale = 40 / Math.max(tex.width, tex.height);
    sp.scale.set(baseScale * 0.4);
    sp.position.set(fromX, fromY);
    sp.alpha = 0;
    sp.zIndex = 92;
    layer.addChild(sp);

    const spreadX = (i - (safeCount - 1) / 2) * 38 + (Math.random() - 0.5) * 18;
    const spreadY = -28 - Math.random() * 26;
    const midX = (fromX + toX) * 0.5 + spreadX * 1.1;
    const midY = Math.min(fromY, toY) - 60 + spreadY;
    const dur = 0.56;
    let totalElapsed = 0;

    const tick: VfxTickerFn = () => {
      if (sp.destroyed) {
        removeTicker(tick);
        return;
      }
      const dt = Math.min(0.05, Game.ticker.deltaMS / 1000);
      totalElapsed += dt;
      if (totalElapsed < delay) return;

      const t = Math.min(1, (totalElapsed - delay) / dur);
      const u = easeOutCubic(t);
      const inv = 1 - u;
      sp.x = inv * inv * fromX + 2 * inv * u * midX + u * u * toX;
      sp.y = inv * inv * fromY + 2 * inv * u * midY + u * u * toY;
      sp.alpha = t < 0.12 ? t / 0.12 : t > 0.88 ? (1 - t) / 0.12 : 1;
      const sc = t < 0.2 ? baseScale * (0.4 + 0.72 * (t / 0.2)) : baseScale * (1.12 - 0.34 * t);
      sp.scale.set(sc);
      sp.rotation = Math.sin(t * Math.PI * 3) * 0.28;

      if (t >= 1) {
        removeTicker(tick);
        if (!sp.destroyed) {
          sp.parent?.removeChild(sp);
          sp.destroy();
        }
        spawnStarburstImpact(layer, toX, toY, 64, 0xffe478, addTicker, removeTicker);
        onEachArrive?.(i);
      }
    };
    addTicker(tick);
  }
}

export interface ArtCalloutOptions {
  suffixText?: string;
  subText?: string;
  targetWidth?: number;
  withConfetti?: boolean;
  auraColor?: number;
  durationSec?: number;
}

/**
 * 全游统一高饱和手绘艺术字称赞横幅（严格四边屏幕数学夹紧，零程序椭圆框！）
 */
export function spawnArtCalloutBanner(
  layer: PIXI.Container,
  x: number,
  y: number,
  artKey: JuicyCalloutArtKey,
  options: ArtCalloutOptions = {},
  addTicker: VfxTickerRegistrar = defaultAddTicker,
  removeTicker: VfxTickerRegistrar = defaultRemoveTicker,
): void {
  if (layer.destroyed) return;
  const targetW = options.targetWidth ?? 214;
  const hasSuffix = Boolean(options.suffixText);
  const safePadX = Math.round(targetW * 0.56 + (hasSuffix ? 56 : 16));
  const safeX = Math.max(safePadX, Math.min(Game.logicWidth - safePadX, x));
  const safeY = Math.max(152, Math.min(Game.logicHeight - 230, y));

  // 先在底层绽放星芒与彩带，确保无论父容器是否开启 sortableChildren，手绘艺术字都稳居最顶层清晰可读！
  if (options.withConfetti) {
    spawnConfettiCelebration(layer, safeX, safeY - 8, targetW * 1.04, addTicker, removeTicker);
  }
  spawnStarburstImpact(layer, safeX, safeY, targetW * 0.62, 0xffe885, addTicker, removeTicker);

  const root = new PIXI.Container();
  root.position.set(safeX, safeY);
  root.zIndex = 96;
  layer.addChild(root);

  const auraColor = options.auraColor ?? 0xffb830;
  const aura = createSoftWarmAuraSprite(targetW * 1.48, auraColor, 0.44);
  aura.scale.y *= 0.56;
  root.addChild(aura);

  const artTex = getCalloutArtTex(artKey);
  if (artTex && artTex.width > 16) {
    const sp = new PIXI.Sprite(artTex);
    sp.anchor.set(0.5);
    const sc = targetW / artTex.width;
    sp.scale.set(sc);
    sp.position.set(hasSuffix ? -36 : 0, 0);
    root.addChild(sp);

    if (options.suffixText) {
      const mult = new PIXI.Text(options.suffixText, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 44,
        fill: 0xfff082,
        fontWeight: '900',
        stroke: 0x5c1f06,
        strokeThickness: 8,
        lineJoin: 'round',
        dropShadow: true,
        dropShadowColor: 0x2b1004,
        dropShadowAlpha: 0.48,
        dropShadowBlur: 4,
        dropShadowDistance: 3,
      });
      mult.anchor.set(0, 0.5);
      mult.resolution = 2;
      mult.rotation = -0.09;
      mult.position.set(targetW * 0.5 - 20, -2);
      root.addChild(mult);
    }
  } else {
    const fallbackMap: Record<JuicyCalloutArtKey, string> = {
      calloutComboFresh: '清爽连击',
      calloutComboBurst: '暴爽连击',
      calloutComboGod: '神勺连捞',
      calloutFeverSlash: '必杀横斩',
      calloutSuperNice: '太棒啦!',
      calloutChainRush: '连合暴走!',
      calloutIceBreak: '破冰爽消!',
      calloutPerfectClear: '全清大吉!',
    };
    const txt = new PIXI.Text(
      `${fallbackMap[artKey]}${options.suffixText ? ` ${options.suffixText}` : ''}`,
      {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 38,
        fill: 0xfff078,
        fontWeight: '900',
        stroke: 0x5c1f06,
        strokeThickness: 8,
        lineJoin: 'round',
      },
    );
    txt.anchor.set(0.5);
    txt.resolution = 2;
    root.addChild(txt);
  }

  if (options.subText) {
    const sub = new PIXI.Text(options.subText, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 22,
      fill: 0xfff59d,
      fontWeight: '900',
      stroke: 0x5a2308,
      strokeThickness: 6,
      lineJoin: 'round',
      dropShadow: true,
      dropShadowColor: 0x240d03,
      dropShadowAlpha: 0.45,
      dropShadowBlur: 4,
      dropShadowDistance: 2,
    });
    sub.anchor.set(0.5);
    sub.resolution = 2;
    sub.position.set(0, 62);
    root.addChild(sub);
  }

  const dur = options.durationSec ?? 0.96;
  runAnim(
    dur,
    (t) => {
      if (root.destroyed) return false;
      const pop =
        t < 0.2
          ? easeOutBack(t / 0.2) * 1.08
          : t < 0.34
            ? 1.08 - ((t - 0.2) / 0.14) * 0.08
            : 1;
      root.scale.set(pop);
      root.y = safeY - easeOutCubic(t) * 36;
      root.alpha = t < 0.72 ? 1 : 1 - (t - 0.72) / 0.28;
      return true;
    },
    () => {
      if (!root.destroyed) {
        root.parent?.removeChild(root);
        root.destroy({ children: true });
      }
    },
    addTicker,
    removeTicker,
  );
}
