import * as PIXI from 'pixi.js';
import { TextureCache } from '@/utils/TextureCache';

const UI_STORYBOOK_ROOT = 'assets/images/ui_storybook';

export const STORYBOOK_UI_KEYS = {
  panelWoodFrame: 'sb_panel_wood_frame',
  titlePlaque: 'sb_title_plaque',
  closeBtn: 'sb_close_btn',
  cardParchment: 'sb_card_parchment',
  cardHighlight: 'sb_card_highlight',
  cardClaimed: 'sb_card_claimed',
  day7Banner: 'sb_day7_banner',
  btnOrange: 'sb_btn_orange',
  btnGreen: 'sb_btn_green',
  footerDock: 'sb_footer_dock',
  coinCapsule: 'sb_coin_capsule',
  dailyCheckInIcon: 'sb_home_daily_checkin_icon',
  dailyChestIcon: 'sb_daily_chest_icon',
} as const;

export const STORYBOOK_UI_PATHS: Record<keyof typeof STORYBOOK_UI_KEYS, string> = {
  panelWoodFrame: `${UI_STORYBOOK_ROOT}/ui_panel_wood_frame.png`,
  titlePlaque: `${UI_STORYBOOK_ROOT}/ui_title_plaque.png`,
  closeBtn: `${UI_STORYBOOK_ROOT}/ui_close_btn.png`,
  cardParchment: `${UI_STORYBOOK_ROOT}/ui_card_parchment.png`,
  cardHighlight: `${UI_STORYBOOK_ROOT}/ui_card_highlight.png`,
  cardClaimed: `${UI_STORYBOOK_ROOT}/ui_card_claimed.png`,
  day7Banner: `${UI_STORYBOOK_ROOT}/ui_day7_banner.png`,
  btnOrange: `${UI_STORYBOOK_ROOT}/ui_btn_orange.png`,
  btnGreen: `${UI_STORYBOOK_ROOT}/ui_btn_green.png`,
  footerDock: `${UI_STORYBOOK_ROOT}/ui_footer_dock.png`,
  coinCapsule: `${UI_STORYBOOK_ROOT}/ui_coin_capsule.png`,
  dailyCheckInIcon: `${UI_STORYBOOK_ROOT}/home_daily_checkin_icon.png`,
  dailyChestIcon: `${UI_STORYBOOK_ROOT}/ui_daily_chest_icon.png`,
};

export const STORYBOOK_FONT_FAMILY = 'PingFang SC, Microsoft YaHei, Arial, sans-serif';

let preloadPromise: Promise<void> | null = null;
let cachedSoftAuraTex: PIXI.Texture | null = null;

/** 预加载全套日系手绘暖木质 9-Slice UI 套件（总计约 57 KB） */
export function preloadStorybookUiKit(): Promise<void> {
  if (!preloadPromise) {
    const entries = Object.keys(STORYBOOK_UI_KEYS) as Array<keyof typeof STORYBOOK_UI_KEYS>;
    preloadPromise = Promise.all(
      entries.map((k) => TextureCache.load(STORYBOOK_UI_KEYS[k], STORYBOOK_UI_PATHS[k])),
    )
      .then(() => undefined)
      .catch((err) => {
        preloadPromise = null;
        console.warn('[StorybookUiKit] preload partial failure:', err);
      });
  }
  return preloadPromise;
}

export function getStorybookTexture(name: keyof typeof STORYBOOK_UI_KEYS): PIXI.Texture | null {
  const tex = TextureCache.get(STORYBOOK_UI_KEYS[name]);
  return tex && tex !== PIXI.Texture.EMPTY && tex.width > 4 ? tex : null;
}

/**
 * 构建居中锚点的 9-Slice 手绘底板；贴图尚未就绪时自动回退至同色系粗巧克力墨线手绘底板。
 * 遵守 PixiJS 防挤角法则：目标尺寸小于两倍边角切片时改用等比 Sprite，绝不压瘪圆角。
 */
export function createStorybookNineSlice(
  name: keyof typeof STORYBOOK_UI_KEYS,
  w: number,
  h: number,
  slice: { left: number; top: number; right: number; bottom: number },
  fallback: { fill: number; stroke: number; radius: number; strokeWidth?: number },
): PIXI.DisplayObject {
  const tex = getStorybookTexture(name);
  if (tex) {
    const minW = slice.left + slice.right + 4;
    const minH = slice.top + slice.bottom + 4;
    // 若目标高度小于贴图原始高度（如 84px 胶囊缩到 48px 按钮），先等比缩放再 9-Slice，
    // 确保半圆端帽、四角圆弧与铜铆钉 100% 保持正圆，绝不出现尖角挤瘪！
    let s = 1;
    if (h < tex.height) {
      s = Math.min(s, h / tex.height);
    }
    if (w / s < minW) {
      s = Math.min(s, w / minW);
    }
    if (h / s < minH) {
      s = Math.min(s, h / minH);
    }
    const planeW = w / s;
    const planeH = h / s;
    if (planeW >= minW - 1 && planeH >= minH - 1 && s > 0.05) {
      const plane = new PIXI.NineSlicePlane(tex, slice.left, slice.top, slice.right, slice.bottom);
      plane.width = planeW;
      plane.height = planeH;
      plane.pivot.set(planeW / 2, planeH / 2);
      plane.scale.set(s);
      return plane;
    }
    const sp = new PIXI.Sprite(tex);
    sp.anchor.set(0.5);
    sp.width = w;
    sp.height = h;
    return sp;
  }

  const g = new PIXI.Graphics();
  g.beginFill(0x3a1c0c, 0.2);
  g.drawRoundedRect(-w / 2 + 2, -h / 2 + 4, w, h, fallback.radius);
  g.endFill();
  g.beginFill(fallback.fill, 1);
  g.lineStyle(fallback.strokeWidth ?? 4, fallback.stroke, 1);
  g.drawRoundedRect(-w / 2, -h / 2, w, h, fallback.radius);
  g.endFill();
  return g;
}

/** 绑定手绘按钮通用按下缩放手感（0.94 软弹反馈） */
export function attachStorybookPressScale(target: PIXI.Container, baseScale = 1): void {
  const press = (): void => {
    target.scale.set(baseScale * 0.94);
  };
  const release = (): void => {
    target.scale.set(baseScale);
  };
  target.on('pointerdown', press);
  target.on('pointerup', release);
  target.on('pointerupoutside', release);
  target.on('pointercancel', release);
}

/**
 * 日系手绘 3D 釉面行动按钮（粗巧克力墨线 + 暖高光 + 0.94 按下缩放）
 */
export function createStorybookButton(
  label: string,
  w: number,
  h: number,
  variant: 'orange' | 'green',
  fontSize = 21,
): PIXI.Container {
  const btn = new PIXI.Container();
  btn.eventMode = 'static';
  btn.cursor = 'pointer';
  btn.hitArea = new PIXI.Rectangle(-w / 2, -h / 2, w, h);

  const isOrange = variant === 'orange';
  const bg = createStorybookNineSlice(
    isOrange ? 'btnOrange' : 'btnGreen',
    w,
    h,
    { left: 46, top: 20, right: 46, bottom: 20 },
    {
      fill: isOrange ? 0xff9b24 : 0x5ec23c,
      stroke: 0x522d18,
      radius: h / 2,
      strokeWidth: 4.5,
    },
  );
  btn.addChild(bg);

  const txt = new PIXI.Text(label, {
    fontFamily: STORYBOOK_FONT_FAMILY,
    fontSize,
    fill: 0xfffef8,
    fontWeight: '900',
    stroke: isOrange ? 0x6b2f0e : 0x205916,
    strokeThickness: 5,
    lineJoin: 'round',
  });
  txt.anchor.set(0.5);
  txt.position.set(0, -2);
  txt.resolution = 2;
  if (txt.width > w - 22) {
    txt.scale.set((w - 22) / txt.width);
  }
  btn.addChild(txt);
  attachStorybookPressScale(btn, 1);
  return btn;
}

/**
 * 统一手绘珊瑚红陶瓷关闭按钮（与游戏圈福利右上角红叉完全一致）
 */
export function createStorybookCloseButton(diameter = 58, onTap?: () => void): PIXI.Container {
  const btn = new PIXI.Container();
  btn.eventMode = 'static';
  btn.cursor = 'pointer';
  btn.hitArea = new PIXI.Circle(0, 0, Math.max(30, diameter * 0.6));

  const tex = getStorybookTexture('closeBtn');
  if (tex) {
    const sp = new PIXI.Sprite(tex);
    sp.anchor.set(0.5);
    sp.scale.set(diameter / Math.max(tex.width, tex.height));
    btn.addChild(sp);
  } else {
    const r = diameter / 2;
    const g = new PIXI.Graphics();
    g.beginFill(0xfff8eb, 1);
    g.lineStyle(4, 0x522d18, 1);
    g.drawCircle(0, 0, r);
    g.endFill();
    g.lineStyle(0);
    g.beginFill(0xec5b4a, 1);
    g.drawCircle(0, 0, r - 5);
    g.endFill();
    const txt = new PIXI.Text('×', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: Math.round(diameter * 0.62),
      fill: 0xffffff,
      fontWeight: '900',
    });
    txt.anchor.set(0.5);
    txt.position.set(0, -2);
    btn.addChild(g, txt);
  }

  attachStorybookPressScale(btn, 1);
  if (onTap) {
    btn.on('pointertap', (e) => {
      e.stopPropagation();
      onTap();
    });
  }
  return btn;
}

/**
 * 柔和径向高斯暖光晕（替代首页悬浮入口生硬的实心黄圆）
 */
export function createSoftWarmAuraSprite(diameter: number, tintHex = 0xffe478, alpha = 0.72): PIXI.Sprite {
  if (!cachedSoftAuraTex) {
    const size = 64;
    const rgba = new Uint8Array(size * size * 4);
    const half = (size - 1) * 0.5;
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const dx = (x - half) / half;
        const dy = (y - half) / half;
        const r2 = dx * dx + dy * dy;
        const a = r2 >= 1 ? 0 : Math.pow(1 - r2, 2.1);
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
    cachedSoftAuraTex = new PIXI.Texture(bt);
  }
  const sp = new PIXI.Sprite(cachedSoftAuraTex);
  sp.anchor.set(0.5);
  sp.width = diameter;
  sp.height = diameter;
  sp.tint = tintHex;
  sp.alpha = alpha;
  sp.eventMode = 'none';
  return sp;
}
