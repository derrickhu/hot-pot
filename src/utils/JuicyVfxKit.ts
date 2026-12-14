import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { loadGachaAssetsSubpackage } from '@/utils/loadBowlSubpackage';
import { getStorybookModalV2Tex } from '@/utils/storybookModalBoards';
import { createSoftWarmAuraSprite, STORYBOOK_FONT_FAMILY } from '@/utils/storybookUiKit';
import { TextureCache } from '@/utils/TextureCache';

const JUICE_VFX_DIR = 'subpackages/gacha_assets/assets/images/fx_juice_v2';
const CALLOUTS_DIR = 'subpackages/gacha_assets/assets/images/fx_callouts';

/**
 * 场景强绑定手绘特效资源（全部置于常驻 gacha_assets 分包，0 KB 主包增量）：
 * - waterRipple   : 仅限捞水果汤碗破水/搅拌液面涟漪（纯珍珠白汤沫）
 * - iceShatter    : 仅限真实冰块/冻果/冰霜果/薄冰牌破冰
 * - woodSplinters : 仅限果茶店障碍木箱与果切木挡板敲裂/碎裂
 * - emeraldCheck  : 仅限订单完成打勾印章
 * - coinFly       : 仅限 3D 赏金金币飞向金币栏
 */
export const JUICY_VFX_ASSETS = {
  waterRipple: `${JUICE_VFX_DIR}/fx_water_ripple_ring.png`,
  iceShatter: `${JUICE_VFX_DIR}/fx_ice_shatter_burst.png`,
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

/** 预加载手绘材质特效与艺术字套件（全量落于 gacha_assets 分包，0 KB 主包增量） */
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

// ==================== 纤细清透光学微纹理缓存（零脏边、零廉价爆炸块） ====================

let cachedCrispSparkleTex: PIXI.Texture | null = null;
let cachedPorcelainSheenTex: PIXI.Texture | null = null;
let cachedWaterBeadTex: PIXI.Texture | null = null;

/** 纤细通透 4 角星光微闪（用于瓷面反光、目标高亮、卡牌轻闪、金币到达微芒，彻底替代粗苯爆炸图） */
export function getCrispSparkleTex(): PIXI.Texture {
  if (cachedCrispSparkleTex) return cachedCrispSparkleTex;
  const size = 48;
  const rgba = new Uint8Array(size * size * 4);
  const half = (size - 1) * 0.5;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const nx = (x - half) / half;
      const ny = (y - half) / half;
      const ax = Math.abs(nx);
      const ay = Math.abs(ny);
      const r = Math.sqrt(nx * nx + ny * ny);
      const core = Math.max(0, 1 - r / 0.34);
      const starH = Math.exp(-ay * 10.5) * Math.max(0, 1 - ax * 1.02);
      const starV = Math.exp(-ax * 10.5) * Math.max(0, 1 - ay * 1.02);
      const val = Math.min(1, core * core * 1.35 + Math.max(starH, starV) * 0.96);
      const alpha = r >= 1 ? 0 : Math.pow(val, 1.12);
      const o = (y * size + x) * 4;
      rgba[o] = 255;
      rgba[o + 1] = 253;
      rgba[o + 2] = 236;
      rgba[o + 3] = Math.round(alpha * 255);
    }
  }
  const bt = PIXI.BaseTexture.fromBuffer(rgba, size, size, {
    scaleMode: PIXI.SCALE_MODES.LINEAR,
    mipmap: PIXI.MIPMAP_MODES.OFF,
  });
  cachedCrispSparkleTex = new PIXI.Texture(bt);
  return cachedCrispSparkleTex;
}

/** 柔和 45° 斜向白瓷釉面扫光纹理（用于盘面/杯身落位高光一闪而过） */
export function getPorcelainSheenTex(): PIXI.Texture {
  if (cachedPorcelainSheenTex) return cachedPorcelainSheenTex;
  const size = 128;
  const rgba = new Uint8Array(size * size * 4);
  const half = (size - 1) * 0.5;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = (x - half) / half;
      const dy = (y - half) / half;
      const r = Math.sqrt(dx * dx + dy * dy);
      if (r >= 0.96) continue;
      const diag = Math.abs(dx + dy) * 0.7071;
      const band = Math.exp(-diag * diag * 28);
      const circleFade = Math.max(0, 1 - Math.pow(r / 0.96, 4));
      const alpha = Math.min(1, band * circleFade * 0.88);
      const o = (y * size + x) * 4;
      rgba[o] = 255;
      rgba[o + 1] = 254;
      rgba[o + 2] = 244;
      rgba[o + 3] = Math.round(alpha * 255);
    }
  }
  const bt = PIXI.BaseTexture.fromBuffer(rgba, size, size, {
    scaleMode: PIXI.SCALE_MODES.LINEAR,
    mipmap: PIXI.MIPMAP_MODES.OFF,
  });
  cachedPorcelainSheenTex = new PIXI.Texture(bt);
  return cachedPorcelainSheenTex;
}

/** 晶莹剔透的无色小水珠微纹理（仅用于捞水果破水起飞时轻扬的清透水滴，不染泥色） */
export function getClearWaterBeadTex(): PIXI.Texture {
  if (cachedWaterBeadTex) return cachedWaterBeadTex;
  const size = 32;
  const rgba = new Uint8Array(size * size * 4);
  const half = (size - 1) * 0.5;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = (x - half) / half;
      const dy = (y - half) / half;
      const r = Math.sqrt(dx * dx + dy * dy);
      if (r >= 0.96) continue;
      const edgeRim = Math.pow(Math.max(0, 1 - Math.abs(r - 0.72) / 0.24), 1.6) * 0.72;
      const spec = Math.exp(-((dx + 0.28) * (dx + 0.28) + (dy + 0.3) * (dy + 0.3)) * 12) * 0.95;
      const body = Math.max(0, 1 - r * r) * 0.28;
      const alpha = Math.min(1, (body + edgeRim + spec) * (1 - Math.pow(r / 0.96, 5)));
      const o = (y * size + x) * 4;
      rgba[o] = 255;
      rgba[o + 1] = 254;
      rgba[o + 2] = 250;
      rgba[o + 3] = Math.round(alpha * 255);
    }
  }
  const bt = PIXI.BaseTexture.fromBuffer(rgba, size, size, {
    scaleMode: PIXI.SCALE_MODES.LINEAR,
    mipmap: PIXI.MIPMAP_MODES.OFF,
  });
  cachedWaterBeadTex = new PIXI.Texture(bt);
  return cachedWaterBeadTex;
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

// ==================== 场景物体原生微交互（按真实物理驱动物体本身，而非糊特效图） ====================

const activeNodeAnims = new WeakMap<PIXI.DisplayObject, () => void>();

function registerNodeAnim(node: PIXI.DisplayObject, cancel: () => void): void {
  const prev = activeNodeAnims.get(node);
  if (prev) prev();
  activeNodeAnims.set(node, cancel);
}

function clearNodeAnim(node: PIXI.DisplayObject, cancel: () => void): void {
  if (activeNodeAnims.get(node) === cancel) {
    activeNodeAnims.delete(node);
  }
}

/** 面积守恒弹性挤压拉伸（Squash & Stretch：自动打断叠加态避免连点时缩放漂移） */
export function playElasticSquashPop(
  node: PIXI.DisplayObject,
  stretchX = 1.13,
  squashY = 0.89,
  durationSec = 0.22,
  addTicker: VfxTickerRegistrar = defaultAddTicker,
  removeTicker: VfxTickerRegistrar = defaultRemoveTicker,
): void {
  if (!node || node.destroyed) return;
  const baseX = node.scale.x || 1;
  const baseY = node.scale.y || 1;
  let cancelled = false;
  const cancel = () => {
    cancelled = true;
    if (!node.destroyed) node.scale.set(baseX, baseY);
  };
  registerNodeAnim(node, cancel);

  runAnim(
    durationSec,
    (t) => {
      if (cancelled || node.destroyed) return false;
      if (t < 0.34) {
        const k = easeOutCubic(t / 0.34);
        node.scale.set(
          baseX * (1 + (stretchX - 1) * k),
          baseY * (1 + (squashY - 1) * k),
        );
      } else if (t < 0.72) {
        const k = (t - 0.34) / 0.38;
        const reboundX = 1 - (stretchX - 1) * 0.3;
        const reboundY = 1 + (1 - squashY) * 0.34;
        node.scale.set(
          baseX * (stretchX + (reboundX - stretchX) * k),
          baseY * (squashY + (reboundY - squashY) * k),
        );
      } else {
        const k = easeOutCubic((t - 0.72) / 0.28);
        const reboundX = 1 - (stretchX - 1) * 0.3;
        const reboundY = 1 + (1 - squashY) * 0.34;
        node.scale.set(
          baseX * (reboundX + (1 - reboundX) * k),
          baseY * (reboundY + (1 - reboundY) * k),
        );
      }
      return true;
    },
    () => {
      clearNodeAnim(node, cancel);
      if (!cancelled && !node.destroyed) {
        node.scale.set(baseX, baseY);
      }
    },
    addTicker,
    removeTicker,
  );
}

/** 承重微沉 + 弹性回弹（水果落盘、木托盘落吧台、立体牌卡入槽位，呈现真实的重量落座触感） */
export function playSettleSinkBounce(
  node: PIXI.DisplayObject,
  sinkPx = 4,
  stretchX = 1.09,
  squashY = 0.92,
  durationSec = 0.24,
  addTicker: VfxTickerRegistrar = defaultAddTicker,
  removeTicker: VfxTickerRegistrar = defaultRemoveTicker,
): void {
  if (!node || node.destroyed) return;
  const baseYPos = node.y;
  const baseSX = node.scale.x || 1;
  const baseSY = node.scale.y || 1;
  let cancelled = false;
  const cancel = () => {
    cancelled = true;
    if (!node.destroyed) {
      node.y = baseYPos;
      node.scale.set(baseSX, baseSY);
    }
  };
  registerNodeAnim(node, cancel);

  runAnim(
    durationSec,
    (t) => {
      if (cancelled || node.destroyed) return false;
      const damper = Math.pow(1 - t, 1.35);
      const wave = Math.sin(t * Math.PI * 1.9) * damper;
      const sink = Math.sin(Math.min(1, t * 1.65) * Math.PI) * sinkPx * (1 - t * 0.4);
      node.y = baseYPos + sink;
      node.scale.set(
        baseSX * (1 + (stretchX - 1) * wave),
        baseSY * (1 - (1 - squashY) * wave),
      );
      return true;
    },
    () => {
      clearNodeAnim(node, cancel);
      if (!cancelled && !node.destroyed) {
        node.y = baseYPos;
        node.scale.set(baseSX, baseSY);
      }
    },
    addTicker,
    removeTicker,
  );
}

/** 喜悦轻晃演出（订单满盘、外带纸袋封口、目标果呼应时的生动摇摆与轻弹） */
export function playHappyWobble(
  node: PIXI.DisplayObject,
  tiltRad = 0.1,
  scaleBump = 0.12,
  durationSec = 0.34,
  addTicker: VfxTickerRegistrar = defaultAddTicker,
  removeTicker: VfxTickerRegistrar = defaultRemoveTicker,
): void {
  if (!node || node.destroyed) return;
  const baseRot = node.rotation;
  const baseSX = node.scale.x || 1;
  const baseSY = node.scale.y || 1;
  let cancelled = false;
  const cancel = () => {
    cancelled = true;
    if (!node.destroyed) {
      node.rotation = baseRot;
      node.scale.set(baseSX, baseSY);
    }
  };
  registerNodeAnim(node, cancel);

  runAnim(
    durationSec,
    (t) => {
      if (cancelled || node.destroyed) return false;
      const env = Math.sin(t * Math.PI);
      const sway = Math.sin(t * Math.PI * 3.5) * tiltRad * env;
      const pop = 1 + env * scaleBump;
      node.rotation = baseRot + sway;
      node.scale.set(baseSX * pop, baseSY * pop);
      return true;
    },
    () => {
      clearNodeAnim(node, cancel);
      if (!cancelled && !node.destroyed) {
        node.rotation = baseRot;
        node.scale.set(baseSX, baseSY);
      }
    },
    addTicker,
    removeTicker,
  );
}

/** 物理拒绝左右摇头（无效落位/不可点物体，干脆利落不滥用红圈） */
export function playRigidRejectShake(
  node: PIXI.DisplayObject,
  ampPx = 7,
  durationSec = 0.24,
  addTicker: VfxTickerRegistrar = defaultAddTicker,
  removeTicker: VfxTickerRegistrar = defaultRemoveTicker,
): void {
  if (!node || node.destroyed) return;
  const baseX = node.x;
  let cancelled = false;
  const cancel = () => {
    cancelled = true;
    if (!node.destroyed) node.x = baseX;
  };
  registerNodeAnim(node, cancel);

  runAnim(
    durationSec,
    (t) => {
      if (cancelled || node.destroyed) return false;
      node.x = baseX + Math.sin(t * Math.PI * 5.5) * ampPx * (1 - t);
      return true;
    },
    () => {
      clearNodeAnim(node, cancel);
      if (!cancelled && !node.destroyed) {
        node.x = baseX;
      }
    },
    addTicker,
    removeTicker,
  );
}

/** 目标图标同步放大闪亮一下（捞中目标水果 / 点中目标牌时，上方对应订单目标立刻放大闪耀呼应！） */
export function playTargetMatchFlash(
  iconNode: PIXI.DisplayObject,
  sparkleLayer?: PIXI.Container | null,
  worldX?: number,
  worldY?: number,
  tintColor = 0xfff6c4,
  addTicker: VfxTickerRegistrar = defaultAddTicker,
  removeTicker: VfxTickerRegistrar = defaultRemoveTicker,
): void {
  if (!iconNode || iconNode.destroyed) return;
  const baseSX = iconNode.scale.x || 1;
  const baseSY = iconNode.scale.y || 1;
  const baseRot = iconNode.rotation;
  let cancelled = false;
  const cancel = () => {
    cancelled = true;
    if (!iconNode.destroyed) {
      iconNode.scale.set(baseSX, baseSY);
      iconNode.rotation = baseRot;
    }
  };
  registerNodeAnim(iconNode, cancel);

  if (sparkleLayer && !sparkleLayer.destroyed && typeof worldX === 'number' && typeof worldY === 'number') {
    spawnCrispSparkleBurst(sparkleLayer, worldX, worldY, tintColor, 3, 24, addTicker, removeTicker);
  }

  runAnim(
    0.34,
    (t) => {
      if (cancelled || iconNode.destroyed) return false;
      const pop =
        t < 0.35
          ? 1 + easeOutCubic(t / 0.35) * 0.38
          : 1.38 - easeOutCubic((t - 0.35) / 0.65) * 0.38;
      const tilt = Math.sin(t * Math.PI * 2) * 0.14 * (1 - t);
      iconNode.scale.set(baseSX * pop, baseSY * pop);
      iconNode.rotation = baseRot + tilt;
      return true;
    },
    () => {
      clearNodeAnim(iconNode, cancel);
      if (!cancelled && !iconNode.destroyed) {
        iconNode.scale.set(baseSX, baseSY);
        iconNode.rotation = baseRot;
      }
    },
    addTicker,
    removeTicker,
  );
}

/** 洁净斜向瓷釉高光扫过（用于白瓷盘/订单杯入位、满盘提亮，优雅通透无爆炸感） */
export function playPorcelainSheenSweep(
  parent: PIXI.Container,
  diameter: number,
  x = 0,
  y = 0,
  tintColor = 0xfffef2,
  durationSec = 0.36,
  addTicker: VfxTickerRegistrar = defaultAddTicker,
  removeTicker: VfxTickerRegistrar = defaultRemoveTicker,
): void {
  if (!parent || parent.destroyed) return;
  const sp = new PIXI.Sprite(getPorcelainSheenTex());
  sp.anchor.set(0.5);
  sp.width = diameter;
  sp.height = diameter;
  sp.tint = tintColor;
  sp.blendMode = PIXI.BLEND_MODES.ADD;
  sp.alpha = 0;
  sp.position.set(x, y);
  sp.zIndex = 60;
  parent.addChild(sp);

  runAnim(
    durationSec,
    (t) => {
      if (sp.destroyed) return false;
      sp.alpha = Math.sin(t * Math.PI) * 0.72;
      const shift = (t - 0.5) * diameter * 0.38;
      sp.position.set(x + shift, y + shift * 0.52);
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

/** 纤细精致的 4 角星光微芒绽放（清亮轻盈，点缀瓷面/牌面/金币到达，绝不糊脸！） */
export function spawnCrispSparkleBurst(
  layer: PIXI.Container,
  x: number,
  y: number,
  tintColor = 0xfff3b0,
  count = 4,
  spread = 38,
  addTicker: VfxTickerRegistrar = defaultAddTicker,
  removeTicker: VfxTickerRegistrar = defaultRemoveTicker,
): void {
  if (!layer || layer.destroyed) return;
  const tex = getCrispSparkleTex();
  const safeCount = Math.max(1, Math.min(7, count));

  for (let i = 0; i < safeCount; i += 1) {
    const sp = new PIXI.Sprite(tex);
    sp.anchor.set(0.5);
    sp.tint = i % 2 === 0 ? 0xfffef2 : tintColor;
    sp.blendMode = PIXI.BLEND_MODES.ADD;
    sp.zIndex = 70;
    const angle = (Math.PI * 2 * i) / safeCount + (Math.random() - 0.5) * 0.55;
    const dist = spread * (0.55 + Math.random() * 0.55);
    const maxScale = 0.42 + Math.random() * 0.34;
    sp.position.set(x + Math.cos(angle) * 6, y + Math.sin(angle) * 6);
    sp.scale.set(0.1);
    layer.addChild(sp);

    const dur = 0.32 + Math.random() * 0.14;
    runAnim(
      dur,
      (t) => {
        if (sp.destroyed) return false;
        const e = easeOutCubic(t);
        sp.x = x + Math.cos(angle) * (6 + dist * e);
        sp.y = y + Math.sin(angle) * (6 + dist * e) - Math.sin(t * Math.PI) * 8;
        const pop = Math.sin(t * Math.PI);
        sp.scale.set(maxScale * (0.25 + 0.85 * pop));
        sp.rotation = t * 0.65;
        sp.alpha = pop * 0.95;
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
}

/** 捞果破水扬起的几颗清透晶莹无色小水珠（真实液态细节，零染色泥点！） */
export function spawnWaterDropletSpray(
  layer: PIXI.Container,
  x: number,
  y: number,
  count = 4,
  addTicker: VfxTickerRegistrar = defaultAddTicker,
  removeTicker: VfxTickerRegistrar = defaultRemoveTicker,
): void {
  if (!layer || layer.destroyed) return;
  const tex = getClearWaterBeadTex();
  const safeCount = Math.max(2, Math.min(6, count));

  for (let i = 0; i < safeCount; i += 1) {
    const sp = new PIXI.Sprite(tex);
    sp.anchor.set(0.5);
    sp.zIndex = 62;
    const angle = -Math.PI * 0.5 + ((i / (safeCount - 1)) - 0.5) * 1.9 + (Math.random() - 0.5) * 0.35;
    const vx = Math.cos(angle) * (46 + Math.random() * 44);
    const vy0 = -(56 + Math.random() * 48);
    const baseScale = 0.24 + Math.random() * 0.2;
    sp.position.set(x + (Math.random() - 0.5) * 16, y + (Math.random() - 0.5) * 10);
    sp.scale.set(baseScale);
    layer.addChild(sp);

    const dur = 0.36 + Math.random() * 0.1;
    let elapsed = 0;
    runAnim(
      dur,
      (t, dt) => {
        if (sp.destroyed) return false;
        elapsed += dt;
        sp.x += vx * dt;
        sp.y += (vy0 + 260 * elapsed) * dt;
        sp.alpha = t < 0.45 ? 0.88 : (1 - (t - 0.45) / 0.55) * 0.88;
        sp.scale.set(baseScale * (1 - 0.35 * t));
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
}

/** 手绘破水清透水花涟漪环（仅限汤面/水面使用，保持纯白微暖清透，绝不染脏色） */
export function spawnWaterRippleFx(
  layer: PIXI.Container,
  x: number,
  y: number,
  targetSize = 110,
  tintColor = 0xfffdf8,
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
  wrap.scale.set(baseScale * 0.38);
  layer.addChild(wrap);

  runAnim(
    0.44,
    (t) => {
      if (wrap.destroyed) return false;
      const e = easeOutCubic(t);
      wrap.scale.set(baseScale * (0.38 + 0.78 * e));
      wrap.alpha = t < 0.25 ? 0.84 : (1 - (t - 0.25) / 0.75) * 0.84;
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

/** 手绘晶透冰晶爆碎特效（仅限真实冻果 / 冰霜果 / 每日微冰破冰） */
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
  under.tint = 0x3b9ad9;
  under.scale.set(1.04);
  under.position.set(0, 2);
  under.alpha = 0.62;

  const core = new PIXI.Sprite(tex);
  core.anchor.set(0.5);
  core.alpha = 1;

  const glint = new PIXI.Sprite(tex);
  glint.anchor.set(0.5);
  glint.blendMode = PIXI.BLEND_MODES.ADD;
  glint.alpha = 0.42;

  wrap.addChild(under, core, glint);
  const baseScale = targetSize / Math.max(tex.width, tex.height);
  wrap.scale.set(baseScale * 0.28);
  layer.addChild(wrap);

  runAnim(
    0.48,
    (t) => {
      if (wrap.destroyed) return false;
      const e = easeOutCubic(t);
      wrap.scale.set(baseScale * (0.28 + 0.88 * e));
      wrap.rotation = t * 0.24;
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

/** 手绘暖橡木箱爆裂飞屑（仅限果茶店木箱障碍破碎） */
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

/**
 * 轻盈通透的独立微光星屑庆贺（彻底告别一大坨静态彩带贴纸挡盘糊脸！）：
 * 仅 6 枚纤细星芒沿外缘优雅散开上扬并自然眨眼淡出，不遮挡中心任何水果或文字。
 */
export function spawnConfettiCelebration(
  layer: PIXI.Container,
  x: number,
  y: number,
  targetSize = 156,
  addTicker: VfxTickerRegistrar = defaultAddTicker,
  removeTicker: VfxTickerRegistrar = defaultRemoveTicker,
): void {
  if (!layer || layer.destroyed) return;
  const tex = getCrispSparkleTex();
  const palette = [0xfff4a8, 0xffd26a, 0xff9ec6, 0x9ef0d6, 0xfffef2, 0xffc078];
  const radius = Math.max(32, Math.min(82, targetSize * 0.38));

  for (let i = 0; i < 6; i += 1) {
    const sp = new PIXI.Sprite(tex);
    sp.anchor.set(0.5);
    sp.tint = palette[i % palette.length]!;
    sp.blendMode = PIXI.BLEND_MODES.ADD;
    sp.zIndex = 72;
    const angle = -Math.PI * 0.92 + (i / 5) * Math.PI * 0.84 + (Math.random() - 0.5) * 0.16;
    const startR = radius * 0.42;
    const endR = radius * (0.95 + Math.random() * 0.35);
    const maxScale = 0.36 + (i % 3) * 0.12;
    sp.position.set(x + Math.cos(angle) * startR, y + Math.sin(angle) * startR);
    sp.scale.set(0.1);
    layer.addChild(sp);

    const dur = 0.48 + (i % 3) * 0.08;
    runAnim(
      dur,
      (t) => {
        if (sp.destroyed) return false;
        const e = easeOutCubic(t);
        const r = startR + (endR - startR) * e;
        sp.x = x + Math.cos(angle) * r;
        sp.y = y + Math.sin(angle) * r - Math.sin(t * Math.PI) * 14;
        const env = Math.sin(t * Math.PI);
        sp.scale.set(maxScale * (0.3 + 0.85 * env));
        sp.rotation = t * 0.9;
        sp.alpha = env * 0.92;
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
}

/** 手绘翡翠高光打勾印章弹出（用于订单完成瞬间清爽盖章确认） */
export function spawnEmeraldCheckPop(
  layer: PIXI.Container,
  x: number,
  y: number,
  targetSize = 58,
  addTicker: VfxTickerRegistrar = defaultAddTicker,
  removeTicker: VfxTickerRegistrar = defaultRemoveTicker,
): void {
  const tex = getJuicyVfxTex('emeraldCheck');
  if (!tex || layer.destroyed) return;

  const sp = new PIXI.Sprite(tex);
  sp.anchor.set(0.5);
  sp.position.set(x, y);
  sp.zIndex = 76;
  const baseScale = targetSize / Math.max(tex.width, tex.height);
  sp.scale.set(baseScale * 0.2);
  layer.addChild(sp);

  runAnim(
    0.5,
    (t) => {
      if (sp.destroyed) return false;
      const pop = t < 0.32 ? easeOutBack(t / 0.32) : 1;
      sp.scale.set(baseScale * pop);
      sp.y = y - easeOutCubic(t) * 12;
      sp.alpha = t < 0.65 ? 1 : 1 - (t - 0.65) / 0.35;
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

/** 轻盈通透的 4 角星尘飞行尾迹点（零脏边爆炸图） */
export function spawnSparkleTrailGlint(
  layer: PIXI.Container,
  x: number,
  y: number,
  tintColor = 0xfff5c0,
  targetSize = 24,
  addTicker: VfxTickerRegistrar = defaultAddTicker,
  removeTicker: VfxTickerRegistrar = defaultRemoveTicker,
): void {
  if (!layer || layer.destroyed) return;
  const tex = getCrispSparkleTex();

  const sp = new PIXI.Sprite(tex);
  sp.anchor.set(0.5);
  sp.tint = tintColor;
  sp.blendMode = PIXI.BLEND_MODES.ADD;
  sp.position.set(x, y);
  sp.rotation = Math.random() * Math.PI * 0.5;
  sp.zIndex = 58;
  const baseScale = targetSize / Math.max(tex.width, tex.height);
  sp.scale.set(baseScale);
  layer.addChild(sp);

  runAnim(
    0.26,
    (t) => {
      if (sp.destroyed) return false;
      sp.scale.set(baseScale * (1 - 0.62 * t));
      sp.alpha = (1 - t) * 0.88;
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

/** 手绘 3D 金币沿弧线连串飞向顶部金币栏（到达时仅绽放清透星芒，无橘黄爆炸） */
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
    const baseScale = 38 / Math.max(tex.width, tex.height);
    sp.scale.set(baseScale * 0.4);
    sp.position.set(fromX, fromY);
    sp.alpha = 0;
    sp.zIndex = 92;
    layer.addChild(sp);

    const spreadX = (i - (safeCount - 1) / 2) * 34 + (Math.random() - 0.5) * 16;
    const spreadY = -26 - Math.random() * 24;
    const midX = (fromX + toX) * 0.5 + spreadX * 1.1;
    const midY = Math.min(fromY, toY) - 56 + spreadY;
    const dur = 0.54;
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
      const sc = t < 0.2 ? baseScale * (0.4 + 0.7 * (t / 0.2)) : baseScale * (1.1 - 0.34 * t);
      sp.scale.set(sc);
      sp.rotation = Math.sin(t * Math.PI * 3) * 0.26;

      if (t >= 1) {
        removeTicker(tick);
        if (!sp.destroyed) {
          sp.parent?.removeChild(sp);
          sp.destroy();
        }
        spawnCrispSparkleBurst(layer, toX, toY, 0xffe985, 3, 22, addTicker, removeTicker);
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

/** 高饱和手绘艺术字称赞横幅（清爽柔光+纤细星芒衬底，严格四边屏幕夹紧，零脏边爆炸图！） */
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
  const targetW = options.targetWidth ?? 206;
  const hasSuffix = Boolean(options.suffixText);
  const safePadX = Math.round(targetW * 0.56 + (hasSuffix ? 56 : 16));
  const safeX = Math.max(safePadX, Math.min(Game.logicWidth - safePadX, x));
  const safeY = Math.max(152, Math.min(Game.logicHeight - 230, y));

  if (options.withConfetti) {
    spawnConfettiCelebration(layer, safeX, safeY - 8, targetW * 0.98, addTicker, removeTicker);
  }
  spawnCrispSparkleBurst(layer, safeX, safeY, 0xffe98a, 5, Math.round(targetW * 0.42), addTicker, removeTicker);

  const root = new PIXI.Container();
  root.position.set(safeX, safeY);
  root.zIndex = 96;
  layer.addChild(root);

  const auraColor = options.auraColor ?? 0xffb830;
  const aura = createSoftWarmAuraSprite(targetW * 1.42, auraColor, 0.4);
  aura.scale.y *= 0.54;
  root.addChild(aura);

  const artTex = getCalloutArtTex(artKey);
  if (artTex && artTex.width > 16) {
    const sp = new PIXI.Sprite(artTex);
    sp.anchor.set(0.5);
    const sc = targetW / artTex.width;
    sp.scale.set(sc);
    sp.position.set(hasSuffix ? -34 : 0, 0);
    root.addChild(sp);

    if (options.suffixText) {
      const mult = new PIXI.Text(options.suffixText, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 42,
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
    sub.position.set(0, 60);
    root.addChild(sub);
  }

  const dur = options.durationSec ?? 0.94;
  runAnim(
    dur,
    (t) => {
      if (root.destroyed) return false;
      const pop =
        t < 0.2
          ? easeOutBack(t / 0.2) * 1.07
          : t < 0.34
            ? 1.07 - ((t - 0.2) / 0.14) * 0.07
            : 1;
      root.scale.set(pop);
      root.y = safeY - easeOutCubic(t) * 34;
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
