import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { loadGachaAssetsSubpackage } from '@/utils/loadBowlSubpackage';
import {
  attachStorybookPressScale,
  createStorybookCloseButton,
  preloadStorybookUiKit,
  STORYBOOK_FONT_FAMILY,
} from '@/utils/storybookUiKit';
import { TextureCache } from '@/utils/TextureCache';

const MODAL_BOARDS_DIR = 'subpackages/gacha_assets/assets/images/daily_activity_v2';

export const STORYBOOK_MODAL_V2_ASSETS = {
  compactBoard: `${MODAL_BOARDS_DIR}/storybook_board_compact_v2.png`,
  giftBoard: `${MODAL_BOARDS_DIR}/home_gift_board_v6.png`,
  dailyBoard: `${MODAL_BOARDS_DIR}/daily_board_bg_v2.png`,
  cardNormal: `${MODAL_BOARDS_DIR}/daily_card_normal_v2.png`,
  cardActive: `${MODAL_BOARDS_DIR}/daily_card_active_v2.png`,
  cardClaimed: `${MODAL_BOARDS_DIR}/daily_card_claimed_v2.png`,
  day7Banner: `${MODAL_BOARDS_DIR}/daily_day7_banner_v2.png`,
  tabActive: `${MODAL_BOARDS_DIR}/daily_tab_active_v2.png`,
  tabInactive: `${MODAL_BOARDS_DIR}/daily_tab_inactive_v2.png`,
  ctaGreen: `${MODAL_BOARDS_DIR}/daily_cta_green_v2.png`,
  ctaOrange: `${MODAL_BOARDS_DIR}/daily_cta_orange_v2.png`,
  sealCheck: `${MODAL_BOARDS_DIR}/daily_seal_check_v2.png`,
  questStrip: `${MODAL_BOARDS_DIR}/daily_quest_strip_v2.png`,
  trophy: `${MODAL_BOARDS_DIR}/modal_trophy_v2.png`,
  recipeJar: `${MODAL_BOARDS_DIR}/modal_recipe_jar_v2.png`,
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

/** 统一大号手绘果冻主行动钮（苹果绿 / 芒果橙 / 柔和暖奶次级胶囊） */
export function createStorybookCtaPill(
  label: string,
  w: number,
  h: number,
  variant: 'green' | 'orange' | 'cream',
  onTap: () => void,
  options?: { fontSize?: number; leftIcon?: PIXI.Container },
): PIXI.Container {
  const wrap = new PIXI.Container();
  const key: StorybookModalV2Key =
    variant === 'green' ? 'ctaGreen' : variant === 'orange' ? 'ctaOrange' : 'tabInactive';
  const tex = getStorybookModalV2Tex(key);
  if (tex) {
    const sp = new PIXI.Sprite(tex);
    sp.anchor.set(0.5);
    sp.width = w;
    sp.height = h;
    wrap.addChild(sp);
  } else {
    const g = new PIXI.Graphics();
    g.beginFill(variant === 'green' ? 0x48be2e : variant === 'orange' ? 0xf78c20 : 0xead5b2, 1);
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
    stroke: variant === 'green' ? 0x1e5c10 : variant === 'orange' ? 0x732d0a : 0xfff8e6,
    strokeThickness: variant === 'cream' ? 0 : 6,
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
    const maxTxtW = w - 44;
    if (txt.width > maxTxtW) txt.scale.set(maxTxtW / txt.width);
    txt.position.set(0, variant === 'cream' ? -1 : -3);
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
