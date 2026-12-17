import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import {
  DEFAULT_SHOPKEEPER_ID,
  getBearHatCosmeticDef,
  getShopkeeperMascotDef,
} from '@/config/cosmetics';
import { getEquippedBearHatId, getEquippedShopkeeperId } from '@/game/CosmeticCollectionState';
import { formatDailyAdMilestoneMicroHint } from '@/game/DailyAdMilestoneState';
import { loadGachaAssetsSubpackage } from '@/utils/loadBowlSubpackage';
import {
  createFullBleedDim,
  createStorybookCtaPill,
  createStorybookPillSurface,
  createStorybookRibbonBadge,
  createStorybookVideoIcon,
  getStorybookModalV2Tex,
  preloadStorybookModalBoardsV2,
} from '@/utils/storybookModalBoards';
import {
  attachStorybookPressScale,
  createSoftWarmAuraSprite,
  STORYBOOK_FONT_FAMILY,
} from '@/utils/storybookUiKit';
import { TextureCache } from '@/utils/TextureCache';

const CONFETTI_PALETTE = [0xff5e78, 0xffd23f, 0x5bd464, 0x4db5ff, 0xff9442, 0xd478ff, 0xfff6d4];

function backOutEase(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const x = Math.max(0, Math.min(1, t));
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

export function drawFourPointStar(g: PIXI.Graphics, outerR: number, innerR: number): void {
  const pts: number[] = [];
  for (let i = 0; i < 8; i += 1) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = (i * Math.PI) / 4 - Math.PI / 2;
    pts.push(Math.cos(a) * r, Math.sin(a) * r);
  }
  g.drawPolygon(pts);
}

/** 确保当前营业萌宠店长、帽子与全游共享绘本板均已加载就绪 */
export async function ensureResultMascotAndBoardsReady(): Promise<void> {
  const shopkeeperId = getEquippedShopkeeperId();
  const mascotDef = getShopkeeperMascotDef(shopkeeperId);
  const defaultDef = getShopkeeperMascotDef(DEFAULT_SHOPKEEPER_ID);
  const hatId = getEquippedBearHatId();
  const hatDef = getBearHatCosmeticDef(hatId);

  await Promise.all([
    preloadStorybookModalBoardsV2(),
    loadGachaAssetsSubpackage(),
  ]).catch(() => {});

  const jobs: Array<Promise<unknown>> = [];
  if (!TextureCache.get(mascotDef.textureKey)) {
    jobs.push(TextureCache.load(mascotDef.textureKey, mascotDef.imagePath).catch(() => {}));
  }
  if (mascotDef.id !== defaultDef.id && !TextureCache.get(defaultDef.textureKey)) {
    jobs.push(TextureCache.load(defaultDef.textureKey, defaultDef.imagePath).catch(() => {}));
  }
  const hatKey = hatDef?.textureKey ?? (hatDef ? `home_bear_hat_${hatDef.targetKey}` : '');
  if (hatDef?.imagePath && hatKey && !TextureCache.get(hatKey)) {
    jobs.push(TextureCache.load(hatKey, hatDef.imagePath).catch(() => {}));
  }
  if (jobs.length > 0) {
    await Promise.all(jobs);
  }
}

export interface ShopkeeperHeadMount {
  wrap: PIXI.Container;
  sweatDrop: PIXI.Graphics | null;
  sweatBaseY: number;
}

/** 构造当前营业萌宠店长探头（支持失败冷灰滴冷汗 / 过关明亮欢呼两种情绪态） */
export function buildEquippedShopkeeperHead(
  mood: 'droopy' | 'cheer',
  displayBaseH: number,
): ShopkeeperHeadMount | null {
  const shopkeeperId = getEquippedShopkeeperId();
  const mascotDef = getShopkeeperMascotDef(shopkeeperId);
  const defaultDef = getShopkeeperMascotDef(DEFAULT_SHOPKEEPER_ID);
  const mascotTex = TextureCache.get(mascotDef.textureKey) ?? TextureCache.get(defaultDef.textureKey);
  if (!mascotTex || mascotTex === PIXI.Texture.EMPTY || mascotTex.height <= 4) {
    return null;
  }

  const wrap = new PIXI.Container();
  const displayH = Math.round(displayBaseH * mascotDef.displayHeightMul);
  const sc = displayH / mascotTex.height;
  const sp = new PIXI.Sprite(mascotTex);
  sp.anchor.set(0.5, 1);
  sp.scale.set(sc);
  if (mood === 'droopy') {
    sp.tint = 0xd6deea;
  }
  wrap.addChild(sp);

  const w = Math.round(mascotTex.width * sc);
  const hatId = getEquippedBearHatId();
  const hatDef = getBearHatCosmeticDef(hatId);
  const hatKey = hatDef?.textureKey ?? (hatDef ? `home_bear_hat_${hatDef.targetKey}` : '');
  const hatTex = hatKey ? TextureCache.get(hatKey) : undefined;
  if (hatId && hatTex && hatTex !== PIXI.Texture.EMPTY && hatTex.width > 4) {
    const hatSp = new PIXI.Sprite(hatTex);
    hatSp.anchor.set(0.5, 0.72);
    if (mood === 'droopy') {
      hatSp.tint = 0xd6deea;
    }
    const baseWidthRatio =
      hatId === 'bear_straw_hat'
        ? 0.74
        : hatId === 'bear_chef_hat'
          ? 0.56
          : hatId === 'bear_beret'
            ? 0.58
            : 0.52;
    hatSp.scale.set((w * baseWidthRatio * mascotDef.hatWidthMul) / hatTex.width);
    const yRatio = mascotDef.hatYRatioByHat[hatId] ?? -0.875;
    hatSp.position.set(
      Math.round(w * mascotDef.hatXRatio + (hatId === 'bear_beret' ? -w * 0.025 : 0)),
      Math.round(displayH * yRatio),
    );
    hatSp.rotation = mascotDef.hatRotOffset + (hatId === 'bear_beret' ? -0.09 : 0);
    wrap.addChild(hatSp);
  }

  let sweatDrop: PIXI.Graphics | null = null;
  let sweatBaseY = 0;
  if (mood === 'droopy') {
    const drop = new PIXI.Graphics();
    drop.beginFill(0x7cc8ff, 0.96);
    drop.lineStyle(2.2, 0x325e8a, 1);
    drop.moveTo(0, -11);
    drop.bezierCurveTo(8, -2, 8, 9, 0, 10);
    drop.bezierCurveTo(-8, 9, -8, -2, 0, -11);
    drop.endFill();
    drop.lineStyle(0);
    drop.beginFill(0xffffff, 0.85);
    drop.drawCircle(-2.5, 2, 2.2);
    drop.endFill();
    sweatBaseY = -Math.round(displayH * 0.78);
    drop.position.set(-Math.round(w * 0.34), sweatBaseY);
    drop.rotation = -0.1;
    wrap.addChild(drop);
    sweatDrop = drop;
    wrap.rotation = -0.05;
  }

  return { wrap, sweatDrop, sweatBaseY };
}

export interface PulsingReviveCtaParts {
  wrap: PIXI.Container;
  sheen: PIXI.Graphics;
  badge: PIXI.Container | null;
  btnW: number;
}

/** 构造在阴雨暗灰板上视觉反差爆表的「翡翠绿呼吸扫光看广告复活主钮」 */
export function buildPulsingReviveCta(
  label: string,
  w: number,
  h: number,
  onTap: () => void,
  options?: { badgeText?: string; fontSize?: number },
): PulsingReviveCtaParts {
  const wrap = new PIXI.Container();

  const btnGlow = createSoftWarmAuraSprite(Math.round(w * 0.96), 0x52eb74, 0.44);
  wrap.addChild(btnGlow);

  const btn = new PIXI.Container();
  const greenTex = getStorybookModalV2Tex('ctaGreen');
  if (greenTex) {
    btn.addChild(createStorybookPillSurface(greenTex, 'ctaGreen', w, h));
  } else {
    const g = new PIXI.Graphics();
    g.beginFill(0x32bd3e, 1);
    g.lineStyle(4, 0x165e1c, 1);
    g.drawRoundedRect(-w / 2, -h / 2, w, h, h / 2);
    g.endFill();
    btn.addChild(g);
  }

  // 对角白色扫光条（带胶囊圆角遮罩，不溢出按钮外框）
  const sheenMask = new PIXI.Graphics();
  sheenMask.beginFill(0xffffff, 1);
  sheenMask.drawRoundedRect(-w / 2 + 6, -h / 2 + 5, w - 12, h - 10, (h - 10) / 2);
  sheenMask.endFill();
  const sheen = new PIXI.Graphics();
  sheen.beginFill(0xffffff, 0.34);
  sheen.drawPolygon([-18, -h / 2 - 4, 16, -h / 2 - 4, -8, h / 2 + 4, -42, h / 2 + 4]);
  sheen.endFill();
  sheen.mask = sheenMask;
  sheen.position.set(-w * 0.65, 0);
  btn.addChild(sheenMask, sheen);

  const vIcon = createStorybookVideoIcon(0.95);
  const fontSize = options?.fontSize ?? 25;
  const txt = new PIXI.Text(label, {
    fontFamily: STORYBOOK_FONT_FAMILY,
    fontSize,
    fill: 0xfffef8,
    fontWeight: '900',
    stroke: 0x135217,
    strokeThickness: 6,
    lineJoin: 'round',
  });
  txt.anchor.set(0, 0.5);
  txt.resolution = 2;
  const maxTxtW = w - 82;
  if (txt.width > maxTxtW) txt.scale.set(maxTxtW / txt.width);
  const totalSpan = 34 + 10 + txt.width;
  vIcon.position.set(-totalSpan / 2 + 16, -1);
  txt.position.set(-totalSpan / 2 + 44, -1.5);
  btn.addChild(vIcon, txt);

  btn.eventMode = 'static';
  btn.cursor = 'pointer';
  btn.hitArea = new PIXI.Rectangle(-w / 2, -h / 2, w, h);
  btn.on('pointerdown', () => btn.scale.set(0.95));
  btn.on('pointerup', () => btn.scale.set(1));
  btn.on('pointerupoutside', () => btn.scale.set(1));
  btn.on('pointertap', (e: PIXI.FederatedPointerEvent) => {
    e.stopPropagation();
    onTap();
  });
  wrap.addChild(btn);

  let badge: PIXI.Container | null = null;
  const badgeText = options?.badgeText ?? '超值救场';
  if (badgeText) {
    badge = createStorybookRibbonBadge(badgeText, 108, 30, 14);
    badge.position.set(Math.round(w * 0.34), -Math.round(h * 0.48));
    wrap.addChild(badge);
  }

  return { wrap, sheen, badge, btnW: w };
}

/** 构造低对比手绘石质次级按钮（使用真实美术图 ctaStone，零程序椭圆框！） */
export function buildMutedSlatePill(
  label: string,
  w: number,
  h: number,
  onTap: () => void,
  fontSize = 20,
): PIXI.Container {
  const btn = new PIXI.Container();
  const stoneTex = getStorybookModalV2Tex('ctaStone');
  if (stoneTex) {
    const sp = createStorybookPillSurface(stoneTex, 'ctaStone', w, h);
    if ('tint' in sp) {
      (sp as PIXI.NineSlicePlane).tint = 0xdce4f2;
    }
    sp.alpha = 0.92;
    btn.addChild(sp);
  } else {
    const g = new PIXI.Graphics();
    g.beginFill(0xd4dce8, 0.92);
    g.drawRoundedRect(-w / 2, -h / 2, w, h, 14);
    g.endFill();
    btn.addChild(g);
  }

  const txt = new PIXI.Text(label, {
    fontFamily: STORYBOOK_FONT_FAMILY,
    fontSize,
    fill: 0x3f4a5e,
    fontWeight: '900',
  });
  txt.anchor.set(0.5);
  txt.resolution = 2;
  if (txt.width > w - 26) txt.scale.set((w - 26) / txt.width);
  txt.position.set(0, -1);
  btn.addChild(txt);

  btn.eventMode = 'static';
  btn.cursor = 'pointer';
  btn.hitArea = new PIXI.Rectangle(-w / 2, -h / 2, w, h);
  attachStorybookPressScale(btn, 1);
  btn.on('pointertap', (e: PIXI.FederatedPointerEvent) => {
    e.stopPropagation();
    onTap();
  });
  return btn;
}

export type RescuePerkIconKind = 'clear' | 'shuffle' | 'plate' | 'slice' | 'tray';

function drawRescueMiniIcon(kind: RescuePerkIconKind): PIXI.Graphics {
  const ic = new PIXI.Graphics();
  if (kind === 'plate' || kind === 'tray') {
    ic.beginFill(0xffe092, 0.48);
    ic.drawCircle(0, 0, 20);
    ic.endFill();
    ic.beginFill(0xfffef8, 1);
    ic.lineStyle(2.4, 0xc27b2b, 1);
    if (kind === 'tray') {
      ic.drawRoundedRect(-14, -10, 28, 20, 6);
    } else {
      ic.drawCircle(0, 1, 14);
    }
    ic.endFill();
    ic.lineStyle(0);
    ic.beginFill(0x2fb344, 1);
    ic.drawCircle(11, -9, 8);
    ic.endFill();
    ic.beginFill(0xffffff, 1);
    ic.drawRect(7, -10.3, 8, 2.5);
    ic.drawRect(9.7, -13, 2.5, 8);
    ic.endFill();
  } else if (kind === 'shuffle') {
    ic.beginFill(0xc6f1ff, 0.65);
    ic.drawCircle(0, 0, 20);
    ic.endFill();
    ic.lineStyle(3.2, 0x1e88c7, 1);
    ic.arc(0, 0, 11, -Math.PI * 0.8, Math.PI * 0.35);
    ic.lineStyle(0);
    ic.beginFill(0x1e88c7, 1);
    ic.drawPolygon([11, 2, 16, 10, 5, 10]);
    ic.endFill();
    ic.lineStyle(3.2, 0xf28c24, 1);
    ic.arc(0, 0, 11, Math.PI * 0.2, Math.PI * 1.35);
    ic.lineStyle(0);
    ic.beginFill(0xf28c24, 1);
    ic.drawPolygon([-11, -2, -16, -10, -5, -10]);
    ic.endFill();
  } else if (kind === 'slice') {
    ic.beginFill(0xffe3b3, 0.68);
    ic.drawCircle(0, 0, 20);
    ic.endFill();
    ic.beginFill(0xff8e2b, 1);
    ic.lineStyle(2.2, 0x8c390c, 1);
    ic.drawPolygon([-13, 8, 12, -12, 15, -6, -6, 12]);
    ic.endFill();
    ic.lineStyle(0);
    ic.beginFill(0xfff9d6, 0.95);
    ic.drawCircle(8, -8, 3);
    ic.endFill();
  } else {
    ic.beginFill(0xc6f6d5, 0.68);
    ic.drawCircle(0, 0, 20);
    ic.endFill();
    ic.beginFill(0xffd23f, 1);
    ic.lineStyle(2.2, 0xb86614, 1);
    drawFourPointStar(ic, 14, 5.5);
    ic.endFill();
    ic.lineStyle(0);
    ic.beginFill(0x38c958, 1);
    ic.drawCircle(11, -9, 4.2);
    ic.drawCircle(-10, 9, 3);
    ic.endFill();
  }
  return ic;
}

/** 暖金手绘羊皮「逆风救场」增益展区（使用真实美术条带 questStrip + 裸排大图标高亮字，零程序嵌套框！） */
export function buildGoldenRescueCard(opts: {
  width: number;
  height: number;
  headerText: string;
  perks: Array<{ iconKind: RescuePerkIconKind; title: string; sub: string }>;
}): PIXI.Container {
  const { width: perkW, height: perkH, headerText, perks } = opts;
  const perkWrap = new PIXI.Container();

  // 柔和暖金背光在冷灰木板上形成强烈温暖视觉反差
  const warmAura = createSoftWarmAuraSprite(Math.round(perkW * 1.06), 0xffd252, 0.42);
  perkWrap.addChild(warmAura);

  // 顶部裸排暖橙高光小标题（零程序顶条框）
  const perkHead = new PIXI.Text(headerText, {
    fontFamily: STORYBOOK_FONT_FAMILY,
    fontSize: 17.5,
    fill: 0xb84a08,
    fontWeight: '900',
  });
  perkHead.anchor.set(0.5);
  perkHead.resolution = 2;
  if (perkHead.width > perkW - 16) perkHead.scale.set((perkW - 16) / perkHead.width);
  perkHead.position.set(0, -perkH / 2 + 12);
  perkWrap.addChild(perkHead);

  // 下方承载区：直接复用真实手绘羊皮卷条美术图 questStrip（零 drawRoundedRect 套娃！）
  const stripH = perkH - 36;
  const stripY = 14;
  const stripTex = getStorybookModalV2Tex('questStrip');
  if (stripTex) {
    const sp = new PIXI.Sprite(stripTex);
    sp.anchor.set(0.5);
    sp.width = perkW;
    sp.height = stripH;
    sp.position.set(0, stripY);
    perkWrap.addChild(sp);
  }

  const count = Math.max(1, Math.min(2, perks.length));
  const colW = count === 2 ? Math.floor((perkW - 36) / 2) : perkW - 36;

  perks.slice(0, 2).forEach((p, idx) => {
    const tile = new PIXI.Container();
    const ic = drawRescueMiniIcon(p.iconKind);
    ic.position.set(-colW / 2 + 24, 0);
    tile.addChild(ic);

    const t = new PIXI.Text(p.title, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: count === 1 ? 21 : 18.5,
      fill: 0xd94f0e,
      fontWeight: '900',
    });
    t.anchor.set(0, 0.5);
    t.resolution = 2;
    t.position.set(-colW / 2 + 50, -11);
    if (t.width > colW - 54) t.scale.set((colW - 54) / t.width);

    const s = new PIXI.Text(p.sub, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: count === 1 ? 15 : 13.5,
      fill: 0x6b4a2e,
      fontWeight: '800',
    });
    s.anchor.set(0, 0.5);
    s.resolution = 2;
    s.position.set(-colW / 2 + 50, 12);
    if (s.width > colW - 54) s.scale.set((colW - 54) / s.width);

    tile.addChild(t, s);
    const tx = count === 2 ? (idx === 0 ? -(colW / 2 + 8) : colW / 2 + 8) : 0;
    tile.position.set(Math.round(tx), stripY);
    perkWrap.addChild(tile);
  });

  if (count === 2) {
    const vSep = new PIXI.Graphics();
    vSep.lineStyle(1.6, 0xd8a862, 0.55);
    vSep.moveTo(0, stripY - stripH * 0.26);
    vSep.lineTo(0, stripY + stripH * 0.26);
    perkWrap.addChild(vSep);
  }

  return perkWrap;
}

export interface SomberFailShellOptions {
  titleText: string;
  /** 可选：进度文案与比例（用于惜败条） */
  progressText?: string;
  progressRatio?: number;
  isUrgentClose?: boolean;
  /** 可选：高分展示块（如无尽果切的本局分数） */
  heroMetric?: { label: string; value: string; subHint?: string };
  rescueCard: {
    headerText: string;
    perks: Array<{ iconKind: RescuePerkIconKind; title: string; sub: string }>;
  };
  reviveBtn: { label: string; badgeText?: string; onTap: () => void };
  secondaryButtons: Array<{ label: string; onTap: () => void }>;
}

/**
 * 全游统一「阴雨暗灰失败 + 跳脱金绿复活」壳：
 * - 严格 1:1 等比渲染 storybook_fail_board_v2.png（646×900），支持 19.5:9 & 9:16 紧凑屏零裁切；
 * - 自动挂载当前营业萌宠店长（冷灰暗调 + 额侧动画冷汗滴）+ 呼吸扫光翡翠绿看广告复活主钮 + 弱化浅灰次级钮；
 * - 内置自清理 Ticker（容器移除/销毁时自动解绑），杜绝内存泄漏。
 */
export function createSomberFailReviveShell(opts: SomberFailShellOptions): PIXI.Container {
  const W = Game.logicWidth;
  const H = Game.logicHeight;
  const isCompact = H < 1420;

  const root = new PIXI.Container();
  root.eventMode = 'static';

  const dim = createFullBleedDim(0.78, 0x111722);
  root.addChild(dim);

  const stageRoot = new PIXI.Container();
  stageRoot.eventMode = 'static';
  stageRoot.on('pointertap', (e: PIXI.FederatedPointerEvent) => e.stopPropagation());
  stageRoot.position.set(Math.round(W / 2), Math.round(H * (isCompact ? 0.54 : 0.525)));
  stageRoot.scale.set(0.84);
  stageRoot.alpha = 0;
  root.addChild(stageRoot);

  const mascotLayer = new PIXI.Container();
  const boardLayer = new PIXI.Container();
  const contentLayer = new PIXI.Container();
  stageRoot.addChild(mascotLayer, boardLayer, contentLayer);

  const tex = getStorybookModalV2Tex('failBoard');
  const natW = tex && tex.width > 4 ? tex.width : 646;
  const natH = tex && tex.height > 4 ? tex.height : 900;
  const maxH = isCompact ? Math.round(H * 0.64) : Math.round(H * 0.56);
  const maxW = Math.round(W * 0.84);
  const sc = Math.min(maxW / natW, maxH / natH);
  const panelW = Math.round(natW * sc);
  const panelH = Math.round(natH * sc);

  if (tex && tex !== PIXI.Texture.EMPTY && tex.width > 4) {
    const sp = new PIXI.Sprite(tex);
    sp.anchor.set(0.5);
    sp.width = panelW;
    sp.height = panelH;
    boardLayer.addChild(sp);
  } else {
    const fb = new PIXI.Graphics();
    fb.beginFill(0xe1e6ee, 0.98);
    fb.lineStyle(8, 0x566072, 1);
    fb.drawRoundedRect(-panelW / 2, -panelH / 2, panelW, panelH, 28);
    fb.endFill();
    boardLayer.addChild(fb);
  }

  // 1. 顶部冷灰低落营业萌宠店长 + 额侧动画蓝冷汗
  const mascotBaseY = Math.round(-panelH * 0.44);
  let mascotMount = buildEquippedShopkeeperHead('droopy', isCompact ? 114 : 128);
  const attachMascot = (m: ShopkeeperHeadMount | null): void => {
    mascotLayer.removeChildren();
    if (!m) return;
    m.wrap.position.set(0, mascotBaseY);
    mascotLayer.addChild(m.wrap);
    mascotMount = m;
  };
  attachMascot(mascotMount);
  if (!mascotMount) {
    void ensureResultMascotAndBoardsReady().then(() => {
      if (!root.destroyed) {
        attachMascot(buildEquippedShopkeeperHead('droopy', isCompact ? 114 : 128));
      }
    });
  }

  // 2. 顶部冷灰木匾标题
  const title = new PIXI.Text(opts.titleText, {
    fontFamily: STORYBOOK_FONT_FAMILY,
    fontSize: isCompact ? 29 : 33,
    fill: 0xf0f4fa,
    fontWeight: '900',
    stroke: 0x313847,
    strokeThickness: 6,
    lineJoin: 'round',
    letterSpacing: 2,
    dropShadow: true,
    dropShadowColor: 0x1e2430,
    dropShadowAlpha: 0.45,
    dropShadowDistance: 2,
  });
  title.anchor.set(0.5);
  title.resolution = 2;
  if (title.width > panelW * 0.44) title.scale.set((panelW * 0.44) / title.width);
  title.position.set(0, Math.round(-panelH * 0.402));
  contentLayer.addChild(title);

  const innerW = Math.round(panelW * 0.78);

  // 3. 惜败情绪区：进度条或高分惋惜展示
  if (opts.heroMetric) {
    const metricY = Math.round(-panelH * 0.215);
    const lbl = new PIXI.Text(opts.heroMetric.label, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: isCompact ? 15 : 16.5,
      fill: 0x5c667a,
      fontWeight: '800',
    });
    lbl.anchor.set(0.5);
    lbl.resolution = 2;
    lbl.position.set(0, metricY - 30);

    const val = new PIXI.Text(opts.heroMetric.value, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: isCompact ? 42 : 48,
      fill: 0xd95614,
      fontWeight: '900',
      stroke: 0xffffff,
      strokeThickness: 6,
      lineJoin: 'round',
    });
    val.anchor.set(0.5);
    val.resolution = 2;
    val.position.set(0, metricY + 4);
    contentLayer.addChild(lbl, val);

    if (opts.heroMetric.subHint) {
      const sub = new PIXI.Text(opts.heroMetric.subHint, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: isCompact ? 14.5 : 16,
        fill: 0xb84814,
        fontWeight: '900',
      });
      sub.anchor.set(0.5);
      sub.resolution = 2;
      if (sub.width > innerW - 14) sub.scale.set((innerW - 14) / sub.width);
      sub.position.set(0, metricY + 38);
      contentLayer.addChild(sub);
    }
  } else if (opts.progressText) {
    const progY = Math.round(-panelH * 0.218);
    const progTxt = new PIXI.Text(opts.progressText, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: isCompact ? 17 : 19,
      fill: opts.isUrgentClose ? 0xb84814 : 0x4b5568,
      fontWeight: '900',
    });
    progTxt.anchor.set(0.5);
    progTxt.resolution = 2;
    if (progTxt.width > innerW - 14) progTxt.scale.set((innerW - 14) / progTxt.width);
    progTxt.position.set(0, progY - 14);
    contentLayer.addChild(progTxt);

    const barW = Math.min(innerW - 28, 360);
    const barH = 14;
    const ratio = Math.max(0, Math.min(1, opts.progressRatio ?? 0));
    const bar = new PIXI.Graphics();
    bar.beginFill(0xc5cddb, 1);
    bar.lineStyle(2, 0x8e99ad, 0.9);
    bar.drawRoundedRect(-barW / 2, progY + 6, barW, barH, barH / 2);
    bar.endFill();
    if (ratio > 0.02) {
      const fillW = Math.max(14, Math.round(barW * ratio));
      bar.lineStyle(0);
      bar.beginFill(opts.isUrgentClose ? 0xf2932e : 0x6f7f99, 1);
      bar.drawRoundedRect(-barW / 2 + 1, progY + 7, fillW - 2, barH - 2, (barH - 2) / 2);
      bar.endFill();
    }
    contentLayer.addChild(bar);
  }

  // 4. 暖金光晕「逆风救场增益卡」
  const perkW = Math.min(innerW - 4, 412);
  const perkH = isCompact ? 128 : 142;
  const perkCard = buildGoldenRescueCard({
    width: perkW,
    height: perkH,
    headerText: opts.rescueCard.headerText,
    perks: opts.rescueCard.perks,
  });
  perkCard.position.set(0, Math.round(-panelH * 0.032));
  contentLayer.addChild(perkCard);

  // 5. 高对比跳脱主钮：大号翡翠绿呼吸扫光看广告复活按钮
  const adMilestoneHint = formatDailyAdMilestoneMicroHint();
  const reviveW = Math.min(innerW - 6, 392);
  const reviveH = isCompact ? 66 : 74;
  const reviveParts = buildPulsingReviveCta(
    opts.reviveBtn.label,
    reviveW,
    reviveH,
    opts.reviveBtn.onTap,
    { badgeText: opts.reviveBtn.badgeText ?? '超值救场', fontSize: isCompact ? 22 : 25 },
  );
  const reviveY = Math.round(panelH * (adMilestoneHint ? 0.156 : 0.172));
  reviveParts.wrap.position.set(0, reviveY);
  contentLayer.addChild(reviveParts.wrap);

  if (adMilestoneHint) {
    const mHint = new PIXI.Text(`✦ ${adMilestoneHint}`, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: isCompact ? 13.5 : 14.5,
      fill: 0x9c5a20,
      fontWeight: '900',
    });
    mHint.anchor.set(0.5);
    mHint.resolution = 2;
    if (mHint.width > innerW - 14) mHint.scale.set((innerW - 14) / mHint.width);
    mHint.position.set(0, reviveY + Math.round(reviveH / 2) + 17);
    contentLayer.addChild(mHint);
  }

  // 6. 底部低对比浅灰次级按钮行
  const secY = Math.round(panelH * (adMilestoneHint ? 0.332 : 0.315));
  const secCount = opts.secondaryButtons.length;
  const secH = isCompact ? 46 : 50;
  if (secCount === 1) {
    const b = buildMutedSlatePill(
      opts.secondaryButtons[0]!.label,
      Math.min(innerW - 76, 250),
      secH,
      opts.secondaryButtons[0]!.onTap,
      19,
    );
    b.position.set(0, secY);
    contentLayer.addChild(b);
  } else if (secCount >= 2) {
    const gap = 16;
    const eachW = Math.floor((Math.min(innerW - 14, 386) - gap) / 2);
    const b1 = buildMutedSlatePill(opts.secondaryButtons[0]!.label, eachW, secH, opts.secondaryButtons[0]!.onTap, 19);
    const b2 = buildMutedSlatePill(opts.secondaryButtons[1]!.label, eachW, secH, opts.secondaryButtons[1]!.onTap, 19);
    b1.position.set(-Math.round(eachW / 2 + gap / 2), secY);
    b2.position.set(Math.round(eachW / 2 + gap / 2), secY);
    contentLayer.addChild(b1, b2);
  }

  // 7. 自清理 Ticker 驱动实时呼吸/冷汗/扫光动效
  let elapsed = 0;
  const step = (dt: number): void => {
    elapsed += dt;
    const t = elapsed;
    const enterP = Math.min(1, t / 0.36);
    const ease = backOutEase(enterP);
    stageRoot.scale.set(0.84 + 0.16 * ease);
    stageRoot.alpha = Math.min(1, t / 0.22);

    if (mascotMount) {
      mascotMount.wrap.y = mascotBaseY + Math.sin(t * 2.1) * 2.2;
      if (mascotMount.sweatDrop) {
        const dropCycle = (t * 0.65) % 1;
        mascotMount.sweatDrop.y = mascotMount.sweatBaseY + dropCycle * 14;
        mascotMount.sweatDrop.alpha =
          dropCycle < 0.15 ? dropCycle / 0.15 : dropCycle > 0.78 ? (1 - dropCycle) / 0.22 : 1;
      }
    }

    const pulse = 1 + Math.sin(t * 3.8) * 0.032;
    reviveParts.wrap.scale.set(pulse);

    const sheenCycle = (t % 2.6) / 2.6;
    if (sheenCycle < 0.36) {
      const p = sheenCycle / 0.36;
      reviveParts.sheen.x = -reviveParts.btnW * 0.65 + p * reviveParts.btnW * 1.3;
      reviveParts.sheen.alpha = Math.sin(p * Math.PI) * 0.85;
    } else {
      reviveParts.sheen.alpha = 0;
    }

    if (reviveParts.badge) {
      reviveParts.badge.rotation = Math.sin(t * 4.5) * 0.08;
      reviveParts.badge.scale.set(1 + Math.sin(t * 4.5) * 0.05);
    }
  };

  const onTick = (): void => {
    if (root.destroyed || !root.parent) {
      Game.ticker.remove(onTick);
      return;
    }
    step(Math.min(0.05, Game.ticker.deltaMS / 1000));
  };
  Game.ticker.add(onTick);
  root.on('destroyed', () => Game.ticker.remove(onTick));
  (root as unknown as { fastForward?: (sec: number) => void }).fastForward = (sec: number) => {
    const steps = Math.max(1, Math.round(sec / (1 / 60)));
    for (let i = 0; i < steps; i += 1) step(1 / 60);
  };

  return root;
}

export interface CelebrationShellOptions {
  /** 顶部大标题（如「营业过关」「店铺升级」「特调完成」「刷新纪录!」） */
  titleText: string;
  /** 可选顶部红金荣誉丝带文案（如「✦ 刷新历史新纪录 ✦」「✦ 今日特调达成 ✦」） */
  ribbonText?: string;
  /** 是否使用大号庆典木板 dailyBoard（默认 false 使用 compactBoard，true 用于丰富多奖励页） */
  tallBoard?: boolean;
  /** 是否展示 3 颗依次弹跳金星（过关/破纪录开，普通战绩可关） */
  showStars?: boolean;
  /** 是否展示旋转金光圣芒 + 五彩礼花迸发 */
  celebrateBurst?: boolean;
  /** 顶部是否探出欢呼萌宠店长 */
  showMascot?: boolean;
}

export interface CelebrationShellResult {
  root: PIXI.Container;
  stage: PIXI.Container;
  contentLayer: PIXI.Container;
  panelW: number;
  panelH: number;
  isCompact: boolean;
  /** 注册一个悬浮发光展台（自动获得轻微悬浮 + 环绕闪烁四角星动效） */
  addSpotlightStage: (
    iconNode: PIXI.DisplayObject,
    radius: number,
    y: number,
    opts?: { x?: number; showNewBadge?: boolean; tintHex?: number },
  ) => PIXI.Container;
}

/**
 * 全游统一「金星圣芒礼花庆典」结算壳：
 * - 旋转水彩金光圣芒 + 五彩礼花喷发 + 欢呼探头当前营业萌宠店长 + 3 颗依次弹跳手绘金星 + 1:1 暖木手绘看板；
 * - 彻底统一「每日限定」「果茶店」「果切挑战」的过关 / 店铺升级 / 破纪录成就感，与主玩法旗舰庆典一脉相承！
 */
export function createCelebrationResultShell(opts: CelebrationShellOptions): CelebrationShellResult {
  const W = Game.logicWidth;
  const H = Game.logicHeight;
  const isCompact = H < 1420;
  const useTall = Boolean(opts.tallBoard);
  const celebrateBurst = opts.celebrateBurst !== false;
  const showStars = opts.showStars !== false;
  const showMascot = opts.showMascot !== false;

  const root = new PIXI.Container();
  root.eventMode = 'static';
  root.addChild(createFullBleedDim(0.72, 0x1e1008));

  const cx = Math.round(W / 2);
  const cy = Math.round(H * (isCompact ? 0.535 : 0.525));

  const raysRoot = new PIXI.Container();
  raysRoot.eventMode = 'none';
  raysRoot.position.set(cx, cy - Math.round(H * 0.08));
  const confettiLayer = new PIXI.Container();
  confettiLayer.eventMode = 'none';

  const stage = new PIXI.Container();
  stage.eventMode = 'static';
  stage.on('pointertap', (e: PIXI.FederatedPointerEvent) => e.stopPropagation());
  stage.position.set(cx, cy);
  stage.scale.set(0.84);
  stage.alpha = 0;

  const mascotLayer = new PIXI.Container();
  const boardLayer = new PIXI.Container();
  const headerLayer = new PIXI.Container();
  const contentLayer = new PIXI.Container();
  stage.addChild(mascotLayer, boardLayer, headerLayer, contentLayer);
  root.addChild(raysRoot, stage, confettiLayer);

  const tex = getStorybookModalV2Tex(useTall ? 'dailyBoard' : 'compactBoard');
  const natW = tex && tex.width > 4 ? tex.width : useTall ? 640 : 660;
  const natH = tex && tex.height > 4 ? tex.height : useTall ? 836 : 674;
  const maxW = Math.round(W * 0.88);
  const maxH = isCompact
    ? Math.round(H * (useTall ? 0.68 : 0.62))
    : Math.round(H * (useTall ? 0.58 : 0.51));
  const sc = Math.min(maxW / natW, maxH / natH);
  const panelW = Math.round(natW * sc);
  const panelH = Math.round(natH * sc);

  // 1. 背后旋转金光圣芒
  if (celebrateBurst) {
    const raysTex = getStorybookModalV2Tex('stageRaysGold');
    if (raysTex) {
      const rsp = new PIXI.Sprite(raysTex);
      rsp.anchor.set(0.5);
      rsp.scale.set((panelW * 1.56) / Math.max(raysTex.width, raysTex.height));
      rsp.blendMode = PIXI.BLEND_MODES.ADD;
      rsp.alpha = 0.52;
      raysRoot.addChild(rsp);
    }
    const warmGlow = createSoftWarmAuraSprite(Math.round(panelW * 0.94), 0xffdb6e, 0.55);
    raysRoot.addChild(warmGlow);
  } else {
    const softGlow = createSoftWarmAuraSprite(Math.round(panelW * 0.86), 0xffe494, 0.34);
    raysRoot.addChild(softGlow);
  }

  // 2. 严格 1:1 手绘暖木板
  if (tex && tex !== PIXI.Texture.EMPTY && tex.width > 4) {
    const sp = new PIXI.Sprite(tex);
    sp.anchor.set(0.5);
    sp.width = panelW;
    sp.height = panelH;
    boardLayer.addChild(sp);
  } else {
    const fb = new PIXI.Graphics();
    fb.beginFill(0xfff9ec, 1);
    fb.lineStyle(10, 0xb86d35, 1);
    fb.drawRoundedRect(-panelW / 2, -panelH / 2, panelW, panelH, 30);
    fb.endFill();
    boardLayer.addChild(fb);
  }

  // 3. 顶部欢呼萌宠店长探头
  const mascotBaseY = Math.round(-panelH * (useTall ? 0.455 : 0.418));
  let mascotMount: ShopkeeperHeadMount | null = null;
  if (showMascot) {
    const attachCheer = (m: ShopkeeperHeadMount | null): void => {
      mascotLayer.removeChildren();
      if (!m) return;
      m.wrap.position.set(0, mascotBaseY);
      mascotLayer.addChild(m.wrap);
      mascotMount = m;
    };
    attachCheer(buildEquippedShopkeeperHead('cheer', isCompact ? 112 : 128));
    if (!mascotMount) {
      void ensureResultMascotAndBoardsReady().then(() => {
        if (!root.destroyed) {
          attachCheer(buildEquippedShopkeeperHead('cheer', isCompact ? 112 : 128));
        }
      });
    }
  }

  // 4. 顶部 3 颗依次弹跳手绘金星
  const starNodes: PIXI.Container[] = [];
  if (showStars) {
    const starTex = getStorybookModalV2Tex('starLit');
    const starOffsets: Array<[number, number, number]> = [
      [-Math.round(panelW * 0.255), Math.round(-panelH * (useTall ? 0.46 : 0.445)), 0.82],
      [0, Math.round(-panelH * (useTall ? 0.50 : 0.49)), 1.05],
      [Math.round(panelW * 0.255), Math.round(-panelH * (useTall ? 0.46 : 0.445)), 0.82],
    ];
    for (const [sx, sy, sMul] of starOffsets) {
      const sWrap = new PIXI.Container();
      sWrap.position.set(sx, sy);
      if (starTex) {
        const sp = new PIXI.Sprite(starTex);
        sp.anchor.set(0.5);
        sp.scale.set(((isCompact ? 42 : 48) * sMul) / Math.max(starTex.width, starTex.height));
        sWrap.addChild(sp);
      } else {
        const sg = new PIXI.Graphics();
        sg.beginFill(0xffd740, 1);
        sg.lineStyle(2.5, 0x8a4208, 1);
        drawFourPointStar(sg, 22 * sMul, 9 * sMul);
        sg.endFill();
        sWrap.addChild(sg);
      }
      sWrap.scale.set(0.01);
      headerLayer.addChild(sWrap);
      starNodes.push(sWrap);
    }
  }

  // 5. 顶部手绘木匾标题 + 可选红金荣誉丝带
  const titleY = Math.round(-panelH * (useTall ? 0.41 : 0.392));
  const title = new PIXI.Text(opts.titleText, {
    fontFamily: STORYBOOK_FONT_FAMILY,
    fontSize: isCompact ? 30 : 34,
    fill: 0xffe454,
    fontWeight: '900',
    stroke: 0x5c2b10,
    strokeThickness: 7,
    lineJoin: 'round',
    dropShadow: true,
    dropShadowColor: 0x4a200a,
    dropShadowAlpha: 0.32,
    dropShadowDistance: 2.5,
  });
  title.anchor.set(0.5);
  title.resolution = 2;
  if (title.width > panelW * 0.42) title.scale.set((panelW * 0.42) / title.width);
  title.position.set(0, titleY);
  headerLayer.addChild(title);

  if (opts.ribbonText) {
    const rib = createStorybookRibbonBadge(
      opts.ribbonText,
      Math.min(panelW * 0.56, 286),
      38,
      isCompact ? 15.5 : 17,
    );
    rib.position.set(0, Math.round(-panelH * (useTall ? 0.322 : 0.275)));
    headerLayer.addChild(rib);
  }

  // 6. 五彩礼花迸发粒子
  interface ConfettiPiece {
    gfx: PIXI.Graphics;
    vx: number;
    vy: number;
    rotSpeed: number;
    swayPhase: number;
    life: number;
    maxLife: number;
  }
  const confettiPieces: ConfettiPiece[] = [];
  if (celebrateBurst) {
    for (let i = 0; i < 36; i += 1) {
      const g = new PIXI.Graphics();
      const col = CONFETTI_PALETTE[i % CONFETTI_PALETTE.length]!;
      g.beginFill(col, 0.96);
      if (i % 3 === 0) {
        g.drawCircle(0, 0, 5 + (i % 3));
      } else {
        g.drawRoundedRect(-6, -3.5, 12 + (i % 4), 7, 2);
      }
      g.endFill();
      const spread = (i / 36 - 0.5) * Math.PI * 1.1;
      const speed = 260 + (i % 5) * 75;
      g.position.set(cx + (Math.random() - 0.5) * 90, cy - panelH * 0.34);
      confettiLayer.addChild(g);
      confettiPieces.push({
        gfx: g,
        vx: Math.sin(spread) * speed * 0.9,
        vy: -Math.abs(Math.cos(spread)) * speed - 120,
        rotSpeed: (Math.random() - 0.5) * 8,
        swayPhase: Math.random() * Math.PI * 2,
        life: 0,
        maxLife: 2.2 + Math.random() * 1.1,
      });
    }
  }

  // 7. 悬浮发光展台工具（带环绕闪烁星屑 + 手绘 NEW 徽章）
  const floatTargets: Array<{ node: PIXI.DisplayObject; baseY: number }> = [];
  const orbitSparkles: Array<{
    gfx: PIXI.Graphics;
    radius: number;
    angle: number;
    speed: number;
    phase: number;
  }> = [];

  const addSpotlightStage = (
    iconNode: PIXI.DisplayObject,
    radius: number,
    y: number,
    stageOpts?: { x?: number; showNewBadge?: boolean; tintHex?: number },
  ): PIXI.Container => {
    const spot = new PIXI.Container();
    spot.position.set(stageOpts?.x ?? 0, y);

    const glowHex = stageOpts?.tintHex ?? 0xffdf72;
    spot.addChild(createSoftWarmAuraSprite(Math.round(radius * 2.9), glowHex, 0.54));

    const ring = new PIXI.Graphics();
    ring.beginFill(0xfff9e2, 0.86);
    ring.lineStyle(3.2, 0xf2a72b, 0.92);
    ring.drawCircle(0, 0, radius);
    ring.endFill();
    ring.lineStyle(1.8, 0xffffff, 0.92);
    ring.drawCircle(0, 0, radius - 6);
    spot.addChild(ring);

    for (let i = 0; i < 6; i += 1) {
      const sp = new PIXI.Graphics();
      sp.beginFill(i % 2 === 0 ? 0xffffff : 0xffe46b, 0.96);
      drawFourPointStar(sp, i % 2 === 0 ? 8 : 6, i % 2 === 0 ? 2.6 : 2.2);
      sp.endFill();
      spot.addChild(sp);
      orbitSparkles.push({
        gfx: sp,
        radius: radius + 10 + (i % 2) * 7,
        angle: (i * Math.PI * 2) / 6,
        speed: 0.55 + (i % 3) * 0.14,
        phase: i * 1.05,
      });
    }

    const iconWrap = new PIXI.Container();
    iconWrap.addChild(iconNode);
    spot.addChild(iconWrap);
    floatTargets.push({ node: iconWrap, baseY: 0 });

    if (stageOpts?.showNewBadge) {
      const nbTex = getStorybookModalV2Tex('badgeNew');
      if (nbTex) {
        const nbWrap = new PIXI.Container();
        const nb = new PIXI.Sprite(nbTex);
        nb.anchor.set(0.5);
        nb.scale.set(62 / Math.max(nbTex.width, nbTex.height));
        const newTxt = new PIXI.Text('NEW', {
          fontFamily: STORYBOOK_FONT_FAMILY,
          fontSize: 13,
          fill: 0xfffef4,
          fontWeight: '900',
          stroke: 0x992312,
          strokeThickness: 3.5,
        });
        newTxt.anchor.set(0.5);
        newTxt.resolution = 2;
        newTxt.position.set(0, -1);
        nbWrap.addChild(nb, newTxt);
        nbWrap.position.set(Math.round(radius * 0.72), -Math.round(radius * 0.74));
        spot.addChild(nbWrap);
      }
    }

    contentLayer.addChild(spot);
    return spot;
  };

  // 8. 自清理 Ticker 动画驱动
  let elapsed = 0;
  const step = (dt: number): void => {
    elapsed += dt;
    const t = elapsed;

    const enterP = Math.min(1, t / 0.36);
    stage.scale.set(0.84 + 0.16 * backOutEase(enterP));
    stage.alpha = Math.min(1, t / 0.22);

    raysRoot.rotation += dt * 0.24;

    if (mascotMount) {
      mascotMount.wrap.y = mascotBaseY - Math.abs(Math.sin(t * 4.2)) * 5;
      mascotMount.wrap.rotation = Math.sin(t * 3.1) * 0.04;
    }

    starNodes.forEach((s, idx) => {
      const delay = 0.14 + idx * 0.11;
      const p = Math.max(0, Math.min(1, (t - delay) / 0.32));
      const base = p <= 0 ? 0.01 : backOutEase(p);
      const bob = p >= 1 ? 1 + Math.sin(t * 3.6 + idx) * 0.05 : 1;
      s.scale.set(base * bob);
    });

    for (const ft of floatTargets) {
      ft.node.y = ft.baseY + Math.sin(t * 3.0) * 4.5;
    }
    for (const sp of orbitSparkles) {
      const a = sp.angle + t * sp.speed;
      sp.gfx.position.set(Math.cos(a) * sp.radius, Math.sin(a) * sp.radius);
      const pulse = 0.45 + 0.55 * ((Math.sin(t * 4.5 + sp.phase) + 1) / 2);
      sp.gfx.alpha = pulse;
      sp.gfx.scale.set(0.65 + pulse * 0.45);
    }

    for (const c of confettiPieces) {
      if (c.life >= c.maxLife) {
        c.gfx.visible = false;
        continue;
      }
      c.life += dt;
      c.vy += 420 * dt;
      c.gfx.x += (c.vx + Math.sin(t * 5 + c.swayPhase) * 32) * dt;
      c.gfx.y += c.vy * dt;
      c.gfx.rotation += c.rotSpeed * dt;
      c.gfx.alpha = Math.max(0, 1 - Math.max(0, c.life - c.maxLife * 0.65) / (c.maxLife * 0.35));
    }
  };

  const onTick = (): void => {
    if (root.destroyed || !root.parent) {
      Game.ticker.remove(onTick);
      return;
    }
    step(Math.min(0.05, Game.ticker.deltaMS / 1000));
  };
  Game.ticker.add(onTick);
  root.on('destroyed', () => Game.ticker.remove(onTick));
  (root as unknown as { fastForward?: (sec: number) => void }).fastForward = (sec: number) => {
    const steps = Math.max(1, Math.round(sec / (1 / 60)));
    for (let i = 0; i < steps; i += 1) step(1 / 60);
  };

  return { root, stage, contentLayer, panelW, panelH, isCompact, addSpotlightStage };
}

export { createStorybookCtaPill };
