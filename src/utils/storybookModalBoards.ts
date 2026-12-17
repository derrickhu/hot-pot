import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { preloadJuicyVfxKit } from '@/utils/JuicyVfxKit';
import { loadGachaAssetsSubpackage } from '@/utils/loadBowlSubpackage';
import {
  attachStorybookPressScale,
  createStorybookCloseButton,
  preloadStorybookUiKit,
  STORYBOOK_FONT_FAMILY,
} from '@/utils/storybookUiKit';
import { TextureCache } from '@/utils/TextureCache';

const MODAL_BOARDS_DIR = 'subpackages/gacha_assets/assets/images/daily_activity_v2';
const GACHA_V2_DIR = 'subpackages/gacha_assets/assets/images/gacha_v2';
const FX_CALLOUTS_DIR = 'subpackages/gacha_assets/assets/images/fx_callouts';

export const STORYBOOK_MODAL_V2_ASSETS = {
  compactBoard: `${MODAL_BOARDS_DIR}/storybook_board_compact_v2.png`,
  giftBoard: `${MODAL_BOARDS_DIR}/home_gift_board_v6.png`,
  dailyBoard: `${MODAL_BOARDS_DIR}/daily_board_bg_v2.png`,
  failBoard: `${MODAL_BOARDS_DIR}/storybook_fail_board_v2.png`,
  cardNormal: `${MODAL_BOARDS_DIR}/daily_card_normal_v2.png`,
  cardActive: `${MODAL_BOARDS_DIR}/daily_card_active_v2.png`,
  cardClaimed: `${MODAL_BOARDS_DIR}/daily_card_claimed_v2.png`,
  day7Banner: `${MODAL_BOARDS_DIR}/daily_day7_banner_v2.png`,
  tabActive: `${MODAL_BOARDS_DIR}/daily_tab_active_v2.png`,
  tabInactive: `${MODAL_BOARDS_DIR}/daily_tab_inactive_v2.png`,
  ctaGreen: `${MODAL_BOARDS_DIR}/daily_cta_green_v2.png`,
  ctaOrange: `${MODAL_BOARDS_DIR}/daily_cta_orange_v2.png`,
  ctaBlue: `${GACHA_V2_DIR}/ui_btn_blue_v4.png`,
  ctaPurple: `${MODAL_BOARDS_DIR}/ui_btn_purple_v5.png`,
  ctaStone: `${GACHA_V2_DIR}/ui_btn_stone_v4.png`,
  woodShelfBar: `${MODAL_BOARDS_DIR}/ui_wood_shelf_bar_v5.png`,
  toggleOn: `${MODAL_BOARDS_DIR}/ui_toggle_on_v5.png`,
  toggleOff: `${MODAL_BOARDS_DIR}/ui_toggle_off_v5.png`,
  iconMusic: `${MODAL_BOARDS_DIR}/ui_icon_music_v5.png`,
  iconSfx: `${MODAL_BOARDS_DIR}/ui_icon_sfx_v5.png`,
  iconVibrate: `${MODAL_BOARDS_DIR}/ui_icon_vibrate_v5.png`,
  iconId: `${MODAL_BOARDS_DIR}/ui_icon_id_v5.png`,
  badgeNew: `${GACHA_V2_DIR}/ui_badge_new_v4.png`,
  starLit: `${GACHA_V2_DIR}/ui_star_lit_v4.png`,
  starDim: `${GACHA_V2_DIR}/ui_star_dim_v4.png`,
  tokenStrip: `${GACHA_V2_DIR}/ui_token_strip_v4.png`,
  ribbonV3: `${GACHA_V2_DIR}/gacha_ribbon_v3.png`,
  stageRaysGold: `${GACHA_V2_DIR}/vfx_stage_rays_gold.png`,
  sealCheck: `${MODAL_BOARDS_DIR}/daily_seal_check_v2.png`,
  questStrip: `${MODAL_BOARDS_DIR}/daily_quest_strip_v2.png`,
  trophy: `${MODAL_BOARDS_DIR}/modal_trophy_v2.png`,
  recipeJar: `${MODAL_BOARDS_DIR}/modal_recipe_jar_v2.png`,
  calloutComboFresh: `${FX_CALLOUTS_DIR}/callout_combo_fresh.png`,
  calloutComboBurst: `${FX_CALLOUTS_DIR}/callout_combo_burst.png`,
  calloutComboGod: `${FX_CALLOUTS_DIR}/callout_combo_god.png`,
  calloutFeverSlash: `${FX_CALLOUTS_DIR}/callout_fever_slash.png`,
} as const;

export type StorybookModalV2Key = keyof typeof STORYBOOK_MODAL_V2_ASSETS;

function texKey(key: StorybookModalV2Key): string {
  return `sb_modal_v2_${key}`;
}

export function getStorybookModalV2Tex(key: StorybookModalV2Key): PIXI.Texture | null {
  const tex = TextureCache.get(texKey(key));
  if (tex && tex !== PIXI.Texture.EMPTY && tex.width > 2) return tex;
  // 兼容 DailyActivityOverlay 已有缓存键
  const alias = TextureCache.get(`daily_v2_${key}`);
  return alias && alias !== PIXI.Texture.EMPTY && alias.width > 2 ? alias : null;
}

let preloadPromise: Promise<void> | null = null;

export function preloadStorybookModalBoardsV2(): Promise<void> {
  if (!preloadPromise) {
    preloadPromise = (async () => {
      await Promise.all([
        loadGachaAssetsSubpackage(),
        preloadStorybookUiKit(),
        preloadJuicyVfxKit(),
      ]);
      await Promise.all(
        (Object.keys(STORYBOOK_MODAL_V2_ASSETS) as StorybookModalV2Key[]).map((key) =>
          TextureCache.load(texKey(key), STORYBOOK_MODAL_V2_ASSETS[key]),
        ),
      );
    })().catch(() => {
      preloadPromise = null;
    });
  }
  return preloadPromise;
}

/** 构造兼容 9:16 宽屏出血的全屏半透遮罩（杜绝左右两侧出现未压暗亮条） */
export function createFullBleedDim(
  alpha = 0.58,
  color = 0x241309,
  onTap?: () => void,
): PIXI.Graphics {
  const W = Game.logicWidth;
  const H = Game.logicHeight;
  const bleedX = Math.ceil(Math.max(0, Game.stageOffsetX) / Math.max(0.01, Game.scale)) + 24;
  const dim = new PIXI.Graphics();
  dim.beginFill(color, alpha);
  dim.drawRect(-bleedX, 0, W + bleedX * 2, H);
  dim.endFill();
  dim.eventMode = 'static';
  if (onTap) {
    dim.cursor = 'pointer';
    dim.on('pointertap', onTap);
  }
  return dim;
}

export interface CompactBoardShellResult {
  root: PIXI.Container;
  stage: PIXI.Container;
  boardW: number;
  boardH: number;
}

/**
 * 统一紧凑型夏日果店手绘看板壳（660×674 原画，内区 508×457 暖奶白水彩画布，零程序框）：
 * 适用于果切起点/复活/结算、今日限定特调等全部中尺寸弹窗。
 */
export function createCompactStorybookBoardShell(
  titleText: string,
  onClose?: () => void,
  showCloseBtn = true,
  allowBackdropClose = true,
): CompactBoardShellResult {
  const W = Game.logicWidth;
  const H = Game.logicHeight;
  const root = new PIXI.Container();
  root.eventMode = 'static';

  const dim = createFullBleedDim(0.58, 0x241309, allowBackdropClose ? onClose : undefined);
  root.addChild(dim);

  const boardW = 660;
  const boardH = 674;
  const maxW = W - 28;
  const maxH = H - Math.max(140, Game.safeTop + 90);
  const fitScale = Math.min(1, maxW / boardW, maxH / boardH);

  const stage = new PIXI.Container();
  stage.position.set(Math.round(W / 2), Math.round(H * 0.49));
  stage.scale.set(fitScale);
  stage.eventMode = 'static';
  stage.on('pointertap', (e: PIXI.FederatedPointerEvent) => e.stopPropagation());
  root.addChild(stage);

  const tex = getStorybookModalV2Tex('compactBoard');
  if (tex) {
    const sp = new PIXI.Sprite(tex);
    sp.anchor.set(0.5);
    sp.width = boardW;
    sp.height = boardH;
    stage.addChild(sp);
  } else {
    const fallback = new PIXI.Graphics();
    fallback.beginFill(0xfff9ec, 1);
    fallback.lineStyle(12, 0xb86d35, 1);
    fallback.drawRoundedRect(-260, -240, 520, 510, 32);
    fallback.endFill();
    stage.addChild(fallback);
  }

  // 顶部手绘拱形木匾大字（4–6 字高辨识焦点）
  const title = new PIXI.Text(titleText, {
    fontFamily: STORYBOOK_FONT_FAMILY,
    fontSize: 34,
    fill: 0xffe454,
    fontWeight: '900',
    stroke: 0x5c2b10,
    strokeThickness: 7,
    lineJoin: 'round',
    dropShadow: true,
    dropShadowColor: 0x4a200a,
    dropShadowAlpha: 0.32,
    dropShadowDistance: 2.5,
    dropShadowBlur: 2,
  });
  title.anchor.set(0.5);
  title.resolution = 2;
  title.position.set(0, -264);
  if (title.width > 236) {
    title.scale.set(236 / title.width);
  }
  stage.addChild(title);

  if (showCloseBtn && onClose) {
    const closeBtn = createStorybookCloseButton(56, onClose);
    closeBtn.position.set(282, -242);
    stage.addChild(closeBtn);
  }

  return { root, stage, boardW, boardH };
}

/** 各手绘果冻胶囊贴图左右圆帽与左上高光保护宽（原生像素），供等比 9-Slice 防拉伸复用 */
const PILL_NINE_SLICE_CAPS: Partial<Record<StorybookModalV2Key, { left: number; right: number }>> = {
  ctaGreen: { left: 142, right: 102 },
  ctaOrange: { left: 112, right: 86 },
  ctaBlue: { left: 96, right: 72 },
  ctaPurple: { left: 98, right: 72 },
  ctaStone: { left: 96, right: 72 },
  tabInactive: { left: 66, right: 56 },
  tabActive: { left: 66, right: 56 },
};

/**
 * 等高零畸变 9-Slice 手绘果冻胶囊底板：
 * 按目标高度做等比缩放（s = h / tex.height），再仅拉伸胶囊中段平直区，
 * 彻底杜绝直接改 Sprite width/height 造成的左右圆帽拉扁、描边左右粗上下细变形。
 */
export function createStorybookPillSurface(
  tex: PIXI.Texture,
  key: StorybookModalV2Key,
  w: number,
  h: number,
): PIXI.DisplayObject {
  const tw = Math.max(1, tex.width);
  const th = Math.max(1, tex.height);
  const caps = PILL_NINE_SLICE_CAPS[key];
  const s = h / th;
  if (caps && s > 0.05) {
    const planeW = w / s;
    const planeH = th;
    // 确保左右切片不超过贴图本身，且目标过窄时按比例收窄切片避免重叠折叠
    const rawL = Math.min(caps.left, Math.floor(tw * 0.45));
    const rawR = Math.min(caps.right, Math.floor(tw * 0.45));
    const maxCapSum = Math.max(8, planeW - 4);
    const capScale = rawL + rawR > maxCapSum ? maxCapSum / (rawL + rawR) : 1;
    const left = Math.max(4, Math.floor(rawL * capScale));
    const right = Math.max(4, Math.floor(rawR * capScale));
    const top = Math.max(4, Math.floor(th * 0.25));
    const bottom = Math.max(4, Math.floor(th * 0.25));
    if (planeW >= left + right + 2 && tw > left + right + 2) {
      const plane = new PIXI.NineSlicePlane(tex, left, top, right, bottom);
      plane.width = planeW;
      plane.height = planeH;
      plane.pivot.set(planeW / 2, planeH / 2);
      plane.scale.set(s);
      return plane;
    }
  }
  const sp = new PIXI.Sprite(tex);
  sp.anchor.set(0.5);
  sp.width = w;
  sp.height = h;
  return sp;
}

/** 统一六色手绘果冻行动钮（苹果绿 / 芒果橙 / 天空蓝 / 浆果紫 / 暖石 / 暖奶次级） */
export type StorybookCtaVariant = 'green' | 'orange' | 'blue' | 'purple' | 'stone' | 'cream';

export function createStorybookCtaPill(
  label: string,
  w: number,
  h: number,
  variant: StorybookCtaVariant,
  onTap: () => void,
  options?: { fontSize?: number; leftIcon?: PIXI.Container },
): PIXI.Container {
  const wrap = new PIXI.Container();
  const keyMap: Record<StorybookCtaVariant, StorybookModalV2Key> = {
    green: 'ctaGreen',
    orange: 'ctaOrange',
    blue: 'ctaBlue',
    purple: 'ctaPurple',
    stone: 'ctaStone',
    cream: 'tabInactive',
  };
  const fallbackFillMap: Record<StorybookCtaVariant, number> = {
    green: 0x48be2e,
    orange: 0xf78c20,
    blue: 0x35a6f2,
    purple: 0x8f45d8,
    stone: 0xb6a288,
    cream: 0xead5b2,
  };
  const strokeMap: Record<StorybookCtaVariant, number> = {
    green: 0x1e5c10,
    orange: 0x732d0a,
    blue: 0x144f88,
    purple: 0x46157a,
    stone: 0x5c4734,
    cream: 0xfff8e6,
  };
  const texKeyId = keyMap[variant];
  const tex = getStorybookModalV2Tex(texKeyId);
  if (tex) {
    wrap.addChild(createStorybookPillSurface(tex, texKeyId, w, h));
  } else {
    const g = new PIXI.Graphics();
    g.beginFill(fallbackFillMap[variant], 1);
    g.drawRoundedRect(-w / 2, -h / 2, w, h, h / 2);
    g.endFill();
    wrap.addChild(g);
  }

  const fontSize = options?.fontSize ?? (variant === 'cream' ? 23 : 28);
  const txt = new PIXI.Text(label, {
    fontFamily: STORYBOOK_FONT_FAMILY,
    fontSize,
    fill: variant === 'cream' ? 0x6b3c1a : 0xfffef8,
    fontWeight: '900',
    stroke: strokeMap[variant],
    strokeThickness: variant === 'cream' ? 0 : Math.min(6, Math.max(4, Math.round(fontSize * 0.22))),
    lineJoin: 'round',
  });
  txt.anchor.set(0.5);
  txt.resolution = 2;

  if (options?.leftIcon) {
    const ic = options.leftIcon;
    const iconW = 30;
    const gap = 8;
    const maxTxtW = w - 68;
    if (txt.width > maxTxtW) txt.scale.set(maxTxtW / txt.width);
    const totalW = iconW + gap + txt.width;
    ic.position.set(-totalW / 2 + iconW / 2, -2);
    txt.anchor.set(0, 0.5);
    txt.position.set(-totalW / 2 + iconW + gap, -3);
    wrap.addChild(ic, txt);
  } else {
    const maxTxtW = w - 36;
    if (txt.width > maxTxtW) txt.scale.set(maxTxtW / txt.width);
    txt.position.set(0, variant === 'cream' ? -1 : -2);
    wrap.addChild(txt);
  }

  wrap.eventMode = 'static';
  wrap.cursor = 'pointer';
  wrap.hitArea = new PIXI.Rectangle(-w / 2, -h / 2, w, h);
  attachStorybookPressScale(wrap, 1);
  wrap.on('pointertap', (e: PIXI.FederatedPointerEvent) => {
    e.stopPropagation();
    onTap();
  });
  return wrap;
}

/** 统一高款手绘鲜果木框看板壳（680×859 原画等比缩放，适用于排行榜、手账日历、藏品亭等中大型面板） */
export function createTallStorybookBoardShell(
  titleText: string,
  onClose?: () => void,
  showCloseBtn = true,
  allowBackdropClose = true,
): CompactBoardShellResult {
  const W = Game.logicWidth;
  const H = Game.logicHeight;
  const root = new PIXI.Container();
  root.eventMode = 'static';

  const dim = createFullBleedDim(0.62, 0x241309, allowBackdropClose ? onClose : undefined);
  root.addChild(dim);

  const boardW = 720;
  const boardH = 910;
  const maxW = W - 14;
  const maxH = H - Math.max(118, Game.safeTop + 68);
  const fitScale = Math.min(1, maxW / boardW, maxH / boardH);

  const stage = new PIXI.Container();
  stage.position.set(Math.round(W / 2), Math.round(H * 0.51));
  stage.scale.set(fitScale);
  stage.eventMode = 'static';
  stage.on('pointertap', (e: PIXI.FederatedPointerEvent) => e.stopPropagation());
  root.addChild(stage);

  const tex = getStorybookModalV2Tex('dailyBoard');
  if (tex) {
    const sp = new PIXI.Sprite(tex);
    sp.anchor.set(0.5);
    sp.width = boardW;
    sp.height = boardH;
    stage.addChild(sp);
  } else {
    const fallback = new PIXI.Graphics();
    fallback.beginFill(0xfff9ec, 1);
    fallback.lineStyle(12, 0xb86d35, 1);
    fallback.drawRoundedRect(-276, -340, 552, 700, 34);
    fallback.endFill();
    stage.addChild(fallback);
  }

  const title = new PIXI.Text(titleText, {
    fontFamily: STORYBOOK_FONT_FAMILY,
    fontSize: 36,
    fill: 0xffe454,
    fontWeight: '900',
    stroke: 0x5c2b10,
    strokeThickness: 7.5,
    lineJoin: 'round',
    dropShadow: true,
    dropShadowColor: 0x4a200a,
    dropShadowAlpha: 0.35,
    dropShadowDistance: 3,
    dropShadowBlur: 2,
  });
  title.anchor.set(0.5);
  title.resolution = 2;
  title.position.set(0, -378);
  if (title.width > 248) title.scale.set(248 / title.width);
  stage.addChild(title);

  if (showCloseBtn && onClose) {
    const closeBtn = createStorybookCloseButton(56, onClose);
    closeBtn.position.set(272, -334);
    stage.addChild(closeBtn);
  }

  return { root, stage, boardW, boardH };
}

/** 统一手绘珊瑚鎏金缎带小标签（替代程序画红框 / 玩法标签胶囊） */
export function createStorybookRibbonBadge(
  label: string,
  width: number,
  height: number,
  fontSize = 14,
): PIXI.Container {
  const wrap = new PIXI.Container();
  const tex = getStorybookModalV2Tex('badgeNew');
  if (tex) {
    const sp = new PIXI.Sprite(tex);
    sp.anchor.set(0.5);
    sp.width = width;
    sp.height = height;
    wrap.addChild(sp);
  } else {
    const g = new PIXI.Graphics();
    g.beginFill(0xe84a36, 1);
    g.drawRoundedRect(-width / 2, -height / 2, width, height, height / 2);
    g.endFill();
    wrap.addChild(g);
  }
  const txt = new PIXI.Text(label, {
    fontFamily: STORYBOOK_FONT_FAMILY,
    fontSize,
    fill: 0xfff8d6,
    fontWeight: '900',
    stroke: 0x7a1a0e,
    strokeThickness: Math.max(2.5, Math.round(fontSize * 0.22)),
    lineJoin: 'round',
  });
  txt.anchor.set(0.5);
  txt.resolution = 2;
  if (txt.width > width * 0.66) txt.scale.set((width * 0.66) / txt.width);
  wrap.addChild(txt);
  return wrap;
}

/** 构造手绘小视频图标（清晰标识激励广告按钮，风格与全游暖木/翡翠按钮统一） */
export function createStorybookVideoIcon(scale = 0.85): PIXI.Container {
  const icon = new PIXI.Container();
  const g = new PIXI.Graphics();
  g.beginFill(0xfffef6, 0.96);
  g.lineStyle(2.6, 0x5a280d, 1);
  g.drawRoundedRect(-15, -10, 22, 20, 5);
  g.endFill();
  g.beginFill(0xffd75e, 1);
  g.lineStyle(2.4, 0x5a280d, 1);
  g.moveTo(9, -6);
  g.lineTo(18, -10);
  g.lineTo(18, 10);
  g.lineTo(9, 6);
  g.closePath();
  g.endFill();
  g.lineStyle(0);
  g.beginFill(0x5a280d, 0.92);
  g.moveTo(-7, -5);
  g.lineTo(2, 0);
  g.lineTo(-7, 5);
  g.closePath();
  g.endFill();
  icon.addChild(g);
  icon.scale.set(scale);
  return icon;
}
