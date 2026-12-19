import * as PIXI from 'pixi.js';
import { BOWL_IMAGES_ROOT } from '@/config/bowlAssets';
import { AudioManager } from '@/core/AudioManager';
import { Game } from '@/core/Game';
import {
  createFullBleedDim,
  createStorybookCtaPill,
  createStorybookRibbonBadge,
  getStorybookModalV2Tex,
  preloadStorybookModalBoardsV2,
} from '@/utils/storybookModalBoards';
import { createSoftWarmAuraSprite, STORYBOOK_FONT_FAMILY } from '@/utils/storybookUiKit';
import { TextureCache } from '@/utils/TextureCache';

export const BOWL_COMMON_MODAL_PANEL_TEXTURE_KEY = 'bowl_common_modal_panel';
export const BOWL_COMMON_MODAL_PANEL_ASSET = `${BOWL_IMAGES_ROOT}/bowl_common_modal_panel.png`;

export interface BowlMechanicIntroContent {
  /** 顶部标题，例如「新机制：冰块」「新机制：冻果」 */
  title: string;
  /** 主体文本（自动换行，内置冰块/冻果会自动升级为精简双胶囊亮点卡片） */
  body: string;
  /** 中央展示图：自定义 Container；由调用方组装（可叠水果贴图 + 冰/冻视觉） */
  iconBuilder: () => PIXI.Container;
  /** 底部按钮文案，默认「开始体验 ▸」 */
  buttonLabel?: string;
}

interface SparkleBurstNode {
  gfx: PIXI.Graphics;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  rotSpeed: number;
}

interface OrbitSparkle {
  gfx: PIXI.Graphics;
  radius: number;
  angle: number;
  speed: number;
  phase: number;
}

function backOutEase(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const x = Math.max(0, Math.min(1, t));
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function drawFourPointStar(g: PIXI.Graphics, rOuter: number, rInner: number): void {
  const pts: number[] = [];
  for (let i = 0; i < 8; i += 1) {
    const r = i % 2 === 0 ? rOuter : rInner;
    const a = (i * Math.PI) / 4 - Math.PI / 2;
    pts.push(Math.cos(a) * r, Math.sin(a) * r);
  }
  g.drawPolygon(pts);
}

/**
 * 旗舰版「解锁新机制 · 冰爽惊喜发现」弹窗：
 * - 彻底废弃旧版厚重棕框，启用全新手绘冰蓝晴空水晶金边绘本发现卡（bowl_common_modal_panel.png）；
 * - 背后旋转清透冰金圣芒 + 4 角菱星惊喜爆发粒子 + 中央悬浮冰晶聚焦展台（图标轻盈浮空 + 环绕闪烁星屑 + NEW 徽章）；
 * - 将冗长文字拆炼为 2 枚高对比清爽玩法胶囊（如「暂存碟 10 秒融化」「完成订单加速破冰」），一眼秒懂且充满新鲜感！
 */
export class BowlMechanicIntroOverlay extends PIXI.Container {
  private widthLogic: number;
  private heightLogic: number;

  private readonly dim: PIXI.Graphics;
  private readonly raysRoot = new PIXI.Container();
  private readonly stageRoot = new PIXI.Container();
  private readonly boardSprite = new PIXI.Sprite(PIXI.Texture.EMPTY);
  private readonly boardFallback = new PIXI.Graphics();
  private readonly contentLayer = new PIXI.Container();
  private readonly burstLayer = new PIXI.Container();

  private boardTex: PIXI.Texture | null = null;
  private heroIconWrap: PIXI.Container | null = null;
  private heroIconBaseY = 0;
  private readonly orbitSparkles: OrbitSparkle[] = [];
  private readonly burstParticles: SparkleBurstNode[] = [];

  private confirmHandler: (() => void) | null = null;
  private activeContent: BowlMechanicIntroContent | null = null;
  private elapsed = 0;
  private tickerAttached = false;

  constructor(width: number, height: number) {
    super();
    this.widthLogic = width;
    this.heightLogic = height;
    this.eventMode = 'static';
    this.visible = false;

    this.dim = createFullBleedDim(0.64, 0x0e1d2b, () => {});
    this.addChild(this.dim);

    this.raysRoot.eventMode = 'none';
    this.burstLayer.eventMode = 'none';
    this.stageRoot.eventMode = 'static';
    this.stageRoot.on('pointertap', (e: PIXI.FederatedPointerEvent) => e.stopPropagation());
    this.boardSprite.anchor.set(0.5);
    this.boardSprite.eventMode = 'none';

    this.stageRoot.addChild(this.boardFallback, this.boardSprite, this.contentLayer);
    this.addChild(this.raysRoot, this.stageRoot, this.burstLayer);

    void preloadStorybookModalBoardsV2();
  }

  setSkinTextures(panelTexture?: PIXI.Texture | null, _buttonTexture?: PIXI.Texture | null): void {
    if (panelTexture && panelTexture !== PIXI.Texture.EMPTY && panelTexture.width > 4) {
      this.boardTex = panelTexture;
    }
    if (this.visible && this.activeContent) {
      this.rebuildVisuals(this.activeContent, true);
    }
  }

  resize(width: number, height: number): void {
    this.widthLogic = width;
    this.heightLogic = height;
    if (this.visible && this.activeContent) {
      this.rebuildVisuals(this.activeContent, true);
    }
  }

  show(content: BowlMechanicIntroContent, onConfirm: () => void): void {
    this.activeContent = content;
    this.confirmHandler = onConfirm;
    this.elapsed = 0;
    this.visible = true;
    AudioManager.playBadgeUnlockSound();
    this.rebuildVisuals(content, false);
    this.spawnDiscoverySparkleBurst();
    this.attachTicker();
    void this.ensureAssetsReady(content);
  }

  hide(): void {
    this.visible = false;
    this.activeContent = null;
    this.confirmHandler = null;
    this.detachTicker();
    this.clearBurstParticles();
  }

  fastForwardEntrance(sec = 0.72): void {
    const steps = Math.max(1, Math.round(sec / (1 / 60)));
    for (let i = 0; i < steps; i += 1) {
      this.stepAnimation(1 / 60);
    }
  }

  private async ensureAssetsReady(content: BowlMechanicIntroContent): Promise<void> {
    const needModal = !getStorybookModalV2Tex('ctaBlue') || !getStorybookModalV2Tex('stageRaysGold');
    const needBoard = !this.boardTex && !TextureCache.get(BOWL_COMMON_MODAL_PANEL_TEXTURE_KEY);
    if (!needModal && !needBoard) return;

    await preloadStorybookModalBoardsV2().catch(() => {});
    if (needBoard) {
      await TextureCache.load(BOWL_COMMON_MODAL_PANEL_TEXTURE_KEY, BOWL_COMMON_MODAL_PANEL_ASSET).catch(() => {});
    }
    if (this.visible && this.activeContent === content && !this.destroyed) {
      this.rebuildVisuals(content, true);
    }
  }

  private rebuildVisuals(content: BowlMechanicIntroContent, skipResetAnim: boolean): void {
    this.clearChildren(this.raysRoot);
    this.clearChildren(this.contentLayer);
    this.orbitSparkles.length = 0;
    this.heroIconWrap = null;

    const W = this.widthLogic;
    const H = this.heightLogic;
    const isCompact = H < 1420;

    // 1. 严格 1:1 等比展示冰蓝晴空水晶绘本发现卡（660×879），零拉伸变形！
    const tex = this.boardTex ?? TextureCache.get(BOWL_COMMON_MODAL_PANEL_TEXTURE_KEY);
    const natW = tex && tex.width > 4 ? tex.width : 660;
    const natH = tex && tex.height > 4 ? tex.height : 879;
    const maxH = isCompact ? Math.round(H * 0.62) : Math.round(H * 0.54);
    const maxW = Math.round(W * 0.84);
    const sc = Math.min(maxW / natW, maxH / natH);
    const panelW = Math.round(natW * sc);
    const panelH = Math.round(natH * sc);

    const cx = Math.round(W / 2);
    const cy = Math.round(H * 0.50);
    this.stageRoot.position.set(cx, cy);
    if (!skipResetAnim) {
      this.stageRoot.scale.set(0.74);
      this.stageRoot.alpha = 0;
    } else {
      this.stageRoot.scale.set(1);
      this.stageRoot.alpha = 1;
    }

    // 2. 背后旋转清透冰金惊喜圣芒
    this.raysRoot.position.set(cx, cy - Math.round(panelH * 0.14));
    const raysTex = getStorybookModalV2Tex('stageRaysGold');
    if (raysTex) {
      const sp = new PIXI.Sprite(raysTex);
      sp.anchor.set(0.5);
      sp.scale.set((panelW * 1.62) / Math.max(raysTex.width, raysTex.height));
      sp.blendMode = PIXI.BLEND_MODES.ADD;
      sp.tint = 0xa8f2ff;
      sp.alpha = 0.48;
      this.raysRoot.addChild(sp);
    }
    const glow = createSoftWarmAuraSprite(Math.round(panelW * 0.96), 0x8de8ff, 0.5);
    this.raysRoot.addChild(glow);

    this.boardFallback.clear();
    if (tex && tex !== PIXI.Texture.EMPTY && tex.width > 4) {
      this.boardSprite.texture = tex;
      this.boardSprite.width = panelW;
      this.boardSprite.height = panelH;
      this.boardSprite.visible = true;
      this.boardFallback.visible = false;
    } else {
      this.boardSprite.visible = false;
      this.boardFallback.visible = true;
      this.boardFallback.beginFill(0xf4fcff, 0.98);
      this.boardFallback.lineStyle(8, 0x62c5e6, 1);
      this.boardFallback.drawRoundedRect(-panelW / 2, -panelH / 2, panelW, panelH, 30);
      this.boardFallback.endFill();
    }

    // 3. 顶部惊喜丝带「✦ 发现新机制 ✦」 + 大号水润机制名称（冻果 / 冰块 / 厚奶盖云 / 糖葫芦双拼串）
    const rawName = content.title.replace(/^新机制[：:]\s*/, '').trim() || content.title;
    const isFrozen = rawName.includes('冻果');
    const isIce = rawName.includes('冰块');
    const isCreamLid = rawName.includes('奶盖');
    const isLinkedPair = rawName.includes('双拼') || rawName.includes('糖葫芦');

    const ribbon = createStorybookRibbonBadge('✦ 发现新机制 ✦', Math.min(panelW * 0.56, 268), 44, 19);
    ribbon.position.set(0, Math.round(-panelH * 0.355));
    this.contentLayer.addChild(ribbon);

    const titleColor = isCreamLid ? 0xb55b16 : isLinkedPair ? 0xc22b26 : 0x1c75a8;
    const titleShadowColor = isCreamLid ? 0xf5b762 : isLinkedPair ? 0xf58c7a : 0x68c4ea;
    const nameTitle = new PIXI.Text(rawName, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: rawName.length >= 6 ? (isCompact ? 32 : 36) : isCompact ? 38 : 44,
      fill: titleColor,
      fontWeight: '900',
      stroke: 0xffffff,
      strokeThickness: 7,
      lineJoin: 'round',
      letterSpacing: rawName.length >= 6 ? 2 : 4,
      dropShadow: true,
      dropShadowColor: titleShadowColor,
      dropShadowAlpha: 0.45,
      dropShadowDistance: 3,
      dropShadowBlur: 2,
    });
    nameTitle.anchor.set(0.5);
    nameTitle.resolution = 2;
    nameTitle.position.set(0, Math.round(-panelH * 0.255));
    this.contentLayer.addChild(nameTitle);

    // 4. 中央悬浮冰晶聚光展台（冰蓝魔法光环 + 悬浮展示图 + 环绕闪烁四角星 + NEW 徽章）
    const stageY = Math.round(-panelH * 0.045);
    const stageR = isCompact ? 76 : 86;
    const spotlight = new PIXI.Container();
    spotlight.position.set(0, stageY);

    const innerAura = createSoftWarmAuraSprite(Math.round(stageR * 3.0), 0x8ceeff, 0.52);
    spotlight.addChild(innerAura);

    const ring = new PIXI.Graphics();
    ring.beginFill(0xdcf7ff, 0.72);
    ring.lineStyle(3.5, 0x63c8eb, 0.95);
    ring.drawCircle(0, 0, stageR);
    ring.endFill();
    ring.lineStyle(2, 0xffffff, 0.9);
    ring.drawCircle(0, 0, stageR - 7);
    spotlight.addChild(ring);

    // 6 颗环绕冰晶四角星屑
    for (let i = 0; i < 6; i += 1) {
      const sp = new PIXI.Graphics();
      sp.beginFill(i % 2 === 0 ? 0xffffff : 0xffe46b, 0.96);
      drawFourPointStar(sp, i % 2 === 0 ? 9 : 7, i % 2 === 0 ? 3 : 2.5);
      sp.endFill();
      spotlight.addChild(sp);
      this.orbitSparkles.push({
        gfx: sp,
        radius: stageR + 12 + (i % 2) * 8,
        angle: (i * Math.PI * 2) / 6,
        speed: 0.55 + (i % 3) * 0.14,
        phase: i * 1.1,
      });
    }

    // 悬浮的主角机制图标
    const iconWrap = new PIXI.Container();
    const builtIcon = content.iconBuilder();
    const targetScale = isCompact ? 0.96 : 1.08;
    builtIcon.scale.set(targetScale);
    iconWrap.addChild(builtIcon);
    this.heroIconBaseY = 0;
    this.heroIconWrap = iconWrap;
    spotlight.addChild(iconWrap);

    // 右上角手绘 NEW 徽章
    const newBadgeTex = getStorybookModalV2Tex('badgeNew');
    if (newBadgeTex) {
      const nbWrap = new PIXI.Container();
      const nb = new PIXI.Sprite(newBadgeTex);
      nb.anchor.set(0.5);
      nb.scale.set(66 / Math.max(newBadgeTex.width, newBadgeTex.height));
      const newTxt = new PIXI.Text('NEW', {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 13.5,
        fill: 0xfffef4,
        fontWeight: '900',
        stroke: 0x992312,
        strokeThickness: 3.5,
      });
      newTxt.anchor.set(0.5);
      newTxt.resolution = 2;
      newTxt.position.set(0, -1);
      nbWrap.addChild(nb, newTxt);
      nbWrap.position.set(Math.round(stageR * 0.72), -Math.round(stageR * 0.76));
      spotlight.addChild(nbWrap);
    }
    this.contentLayer.addChild(spotlight);

    // 5. 去框高质感玩法要点区（零程序椭圆框！图标 + 字号/字色强对比直接裸排在水晶纸面上）
    const innerW = Math.round(panelW * 0.78);
    const rulesY = Math.round(panelH * 0.176);
    if (isFrozen) {
      this.mountCleanRuleHighlights(
        innerW,
        rulesY,
        '冻住的鲜果放进暂存碟即可解冻',
        { icon: 'frost', lead: '10秒', leadColor: 0xd45b08, tail: '自动融化', tailColor: 0x1b638f },
        { icon: 'bolt', lead: '交单', leadColor: 0x1772ab, tail: '加速破冰', tailColor: 0x6b4624 },
      );
    } else if (isIce) {
      this.mountCleanRuleHighlights(
        innerW,
        rulesY,
        '晶莹冰块会占住暂存空位，注意绕开',
        { icon: 'cube', lead: '不可交单', leadColor: 0x16628c },
        { icon: 'warn', lead: '勿入暂存碟', leadColor: 0xc4361a },
      );
    } else if (isCreamLid) {
      this.mountCleanRuleHighlights(
        innerW,
        rulesY,
        '蓬松奶盖云会盖住碗面鲜果视野',
        { icon: 'cloud', lead: '轻点', leadColor: 0xb55b16, tail: '啵唧撇开', tailColor: 0x5c3c22 },
        { icon: 'bolt', lead: '交单', leadColor: 0x1772ab, tail: '吹散一朵', tailColor: 0x6b4624 },
      );
    } else if (isLinkedPair) {
      this.mountCleanRuleHighlights(
        innerW,
        rulesY,
        '同一根竹签串着两颗鲜果甜品',
        { icon: 'skewer', lead: '点1颗', leadColor: 0xc22b26, tail: '双连捞起', tailColor: 0x5c3c22 },
        { icon: 'bolt', lead: '巧配', leadColor: 0x1772ab, tail: '双倍消单', tailColor: 0x6b4624 },
      );
    } else {
      const bodyTxt = new PIXI.Text(content.body, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: isCompact ? 19 : 21,
        fill: 0x4a3828,
        fontWeight: '800',
        align: 'center',
        wordWrap: true,
        wordWrapWidth: innerW - 16,
        lineHeight: 30,
      });
      bodyTxt.anchor.set(0.5);
      bodyTxt.resolution = 2;
      bodyTxt.position.set(0, rulesY);
      this.contentLayer.addChild(bodyTxt);
    }

    // 6. 底部明快立体手绘按钮（「太棒了，开始体验 ▸」）
    const btnLabel = content.buttonLabel && content.buttonLabel !== '我知道了'
      ? content.buttonLabel
      : '太棒了，开始体验 ▸';
    const btnW = Math.min(innerW - 22, 316);
    const btnH = isCompact ? 64 : 70;
    const confirmBtn = this.buildSkyBlueCta(btnLabel, btnW, btnH, () => {
      AudioManager.playButtonSound();
      const h = this.confirmHandler;
      this.hide();
      h?.();
    });
    confirmBtn.position.set(0, Math.round(panelH * 0.342));
    this.contentLayer.addChild(confirmBtn);
  }

  private drawRuleFeatureIcon(kind: 'frost' | 'bolt' | 'cube' | 'warn' | 'cloud' | 'skewer'): PIXI.Graphics {
    const g = new PIXI.Graphics();
    if (kind === 'frost') {
      g.lineStyle(2.6, 0x1d8bc4, 1);
      for (let i = 0; i < 3; i += 1) {
        const a = (i * Math.PI) / 3;
        g.moveTo(Math.cos(a) * -10, Math.sin(a) * -10);
        g.lineTo(Math.cos(a) * 10, Math.sin(a) * 10);
      }
      g.lineStyle(0);
      g.beginFill(0x52c4f2, 1);
      g.drawCircle(0, 0, 4);
      g.endFill();
      g.beginFill(0xffffff, 0.95);
      g.drawCircle(0, 0, 1.8);
      g.endFill();
    } else if (kind === 'bolt') {
      g.beginFill(0xffbe2e, 1);
      g.lineStyle(2, 0x9c4a0d, 1);
      g.drawPolygon([1.5, -11, -7.5, 1, 0, 1, -2.5, 11, 7.5, -1, 0, -1]);
      g.endFill();
    } else if (kind === 'cube') {
      g.beginFill(0x8ee4ff, 0.95);
      g.lineStyle(2.2, 0x1f7db0, 1);
      g.drawRoundedRect(-9, -9, 18, 18, 4.5);
      g.endFill();
      g.lineStyle(0);
      g.beginFill(0xffffff, 0.88);
      g.drawRoundedRect(-5.8, -6.2, 6.2, 3.2, 1.4);
      g.endFill();
    } else if (kind === 'cloud') {
      g.beginFill(0xfff5e4, 1);
      g.lineStyle(2.2, 0xb8763c, 1);
      g.drawCircle(-5.5, 2, 6);
      g.drawCircle(5.5, 2, 5.5);
      g.drawCircle(0, -3.5, 7);
      g.endFill();
      g.lineStyle(0);
      g.beginFill(0xfff5e4, 1);
      g.drawRoundedRect(-6, -1, 12, 7.5, 3);
      g.endFill();
    } else if (kind === 'skewer') {
      g.lineStyle(2.6, 0x8f5624, 1);
      g.moveTo(-10, 9);
      g.lineTo(10, -9);
      g.lineStyle(1.8, 0x6e1a14, 1);
      g.beginFill(0xf05044, 1);
      g.drawCircle(-3.8, 3.4, 4.6);
      g.drawCircle(3.8, -3.4, 4.6);
      g.endFill();
    } else {
      g.beginFill(0xf26744, 1);
      g.lineStyle(2, 0x94240d, 1);
      g.drawPolygon([0, -10.5, 10.5, 8.5, -10.5, 8.5]);
      g.endFill();
      g.lineStyle(0);
      g.beginFill(0xffffff, 1);
      g.drawRoundedRect(-1.5, -5, 3, 7.5, 1.2);
      g.drawCircle(0, 5.4, 1.6);
      g.endFill();
    }
    return g;
  }

  private mountCleanRuleHighlights(
    innerW: number,
    centerY: number,
    subtitle: string,
    left: { icon: 'frost' | 'bolt' | 'cube' | 'warn' | 'cloud' | 'skewer'; lead: string; leadColor: number; tail?: string; tailColor?: number },
    right: { icon: 'frost' | 'bolt' | 'cube' | 'warn' | 'cloud' | 'skewer'; lead: string; leadColor: number; tail?: string; tailColor?: number },
  ): void {
    // 1. 清晰主短句（直接落在水晶画布上，无冗余边框）
    const sub = new PIXI.Text(subtitle, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 18.5,
      fill: 0x3b4e63,
      fontWeight: '900',
    });
    sub.anchor.set(0.5);
    sub.resolution = 2;
    sub.position.set(0, centerY - 34);
    if (sub.width > innerW - 10) sub.scale.set((innerW - 10) / sub.width);
    this.contentLayer.addChild(sub);

    // 2. 极轻水彩冰晶菱星细分割线（确立视觉分区，零盒子感）
    const divW = Math.min(innerW - 36, 300);
    const divider = new PIXI.Graphics();
    divider.lineStyle(1.6, 0x87cde6, 0.52);
    divider.moveTo(-divW / 2, 0);
    divider.lineTo(-12, 0);
    divider.moveTo(12, 0);
    divider.lineTo(divW / 2, 0);
    divider.lineStyle(0);
    divider.beginFill(0x52bce0, 0.88);
    drawFourPointStar(divider, 6, 2.4);
    divider.endFill();
    divider.position.set(0, centerY - 11);
    this.contentLayer.addChild(divider);

    // 3. 左右双无框高亮要点（靠大图标 + 字号放大 + 暖冷色差形成焦点，零椭圆框！）
    const buildItem = (cfg: typeof left, maxW: number): PIXI.Container => {
      const c = new PIXI.Container();
      const ic = this.drawRuleFeatureIcon(cfg.icon);
      const lead = new PIXI.Text(cfg.lead, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: cfg.tail ? 21 : 20,
        fill: cfg.leadColor,
        fontWeight: '900',
      });
      lead.anchor.set(0, 0.5);
      lead.resolution = 2;

      const tail = cfg.tail
        ? new PIXI.Text(cfg.tail, {
            fontFamily: STORYBOOK_FONT_FAMILY,
            fontSize: 17.5,
            fill: cfg.tailColor ?? 0x5c4632,
            fontWeight: '800',
          })
        : null;
      if (tail) {
        tail.anchor.set(0, 0.5);
        tail.resolution = 2;
      }

      const iconW = 24;
      const gap1 = 6;
      const gap2 = tail ? 3 : 0;
      const contentW = iconW + gap1 + lead.width + gap2 + (tail ? tail.width : 0);
      const scale = contentW > maxW ? maxW / contentW : 1;

      const inner = new PIXI.Container();
      const startX = -contentW / 2;
      ic.position.set(startX + iconW / 2, 0);
      lead.position.set(startX + iconW + gap1, -0.5);
      inner.addChild(ic, lead);
      if (tail) {
        tail.position.set(startX + iconW + gap1 + lead.width + gap2, 0.5);
        inner.addChild(tail);
      }
      inner.scale.set(scale);
      c.addChild(inner);
      return c;
    };

    const eachMaxW = Math.round((innerW - 28) / 2);
    const leftNode = buildItem(left, eachMaxW);
    const rightNode = buildItem(right, eachMaxW);
    const colOffset = Math.round(innerW * 0.255);
    leftNode.position.set(-colOffset, centerY + 19);
    rightNode.position.set(colOffset, centerY + 19);

    // 中央淡冰蓝细竖线轻分隔
    const vSep = new PIXI.Graphics();
    vSep.lineStyle(1.6, 0x87cde6, 0.55);
    vSep.moveTo(0, centerY + 8);
    vSep.lineTo(0, centerY + 30);

    this.contentLayer.addChild(leftNode, vSep, rightNode);
  }

  private buildSkyBlueCta(label: string, w: number, h: number, onTap: () => void): PIXI.Container {
    const tex = getStorybookModalV2Tex('ctaBlue');
    if (!tex) {
      return createStorybookCtaPill(label, w, h, 'green', onTap, { fontSize: 24 });
    }
    const btn = new PIXI.Container();
    const sp = new PIXI.Sprite(tex);
    sp.anchor.set(0.5);
    sp.width = w;
    sp.height = h;
    btn.addChild(sp);

    const txt = new PIXI.Text(label, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 24,
      fill: 0xfffef8,
      fontWeight: '900',
      stroke: 0x104770,
      strokeThickness: 5.5,
      lineJoin: 'round',
    });
    txt.anchor.set(0.5);
    txt.resolution = 2;
    txt.position.set(0, -1.5);
    if (txt.width > w - 34) txt.scale.set((w - 34) / txt.width);
    btn.addChild(txt);

    btn.eventMode = 'static';
    btn.cursor = 'pointer';
    btn.hitArea = new PIXI.Rectangle(-w / 2, -h / 2, w, h);
    btn.on('pointerdown', () => btn.scale.set(0.95));
    btn.on('pointerup', () => btn.scale.set(1));
    btn.on('pointerupoutside', () => btn.scale.set(1));
    btn.on('pointertap', onTap);
    return btn;
  }

  private spawnDiscoverySparkleBurst(): void {
    this.clearBurstParticles();
    const cx = this.widthLogic / 2;
    const cy = this.heightLogic * 0.44;
    const colors = [0x8eeeff, 0xffffff, 0xffe46b, 0x7df2c8];
    for (let i = 0; i < 22; i += 1) {
      const g = new PIXI.Graphics();
      g.beginFill(colors[i % colors.length]!, 0.95);
      drawFourPointStar(g, 7 + (i % 4) * 2.5, 2.5 + (i % 2));
      g.endFill();
      const angle = (i / 22) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
      const speed = 170 + Math.random() * 240;
      g.position.set(cx + Math.cos(angle) * 24, cy + Math.sin(angle) * 24);
      this.burstLayer.addChild(g);
      this.burstParticles.push({
        gfx: g,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0,
        maxLife: 1.0 + Math.random() * 0.65,
        rotSpeed: (Math.random() - 0.5) * 5,
      });
    }
  }

  private clearBurstParticles(): void {
    for (const p of this.burstParticles) {
      if (!p.gfx.destroyed) {
        p.gfx.parent?.removeChild(p.gfx);
        p.gfx.destroy();
      }
    }
    this.burstParticles.length = 0;
  }

  private readonly onTick = (): void => {
    if (!this.visible) return;
    const dt = Math.min(0.05, Game.ticker.deltaMS / 1000);
    this.stepAnimation(dt);
  };

  private stepAnimation(dt: number): void {
    this.elapsed += dt;

    // 1. 惊喜弹性弹出
    const p = Math.min(1, this.elapsed / 0.30);
    if (p < 1) {
      const eased = backOutEase(p);
      this.stageRoot.scale.set(0.74 + 0.26 * eased);
      this.stageRoot.alpha = Math.min(1, p * 2.2);
    } else {
      this.stageRoot.scale.set(1);
      this.stageRoot.alpha = 1;
    }

    // 2. 背后冰金圣芒旋转 + 展台主角轻盈浮空 + 环绕冰星闪烁
    this.raysRoot.rotation += dt * 0.22;
    if (this.heroIconWrap) {
      this.heroIconWrap.y = this.heroIconBaseY + Math.sin(this.elapsed * 2.6) * 5.5;
      this.heroIconWrap.rotation = Math.sin(this.elapsed * 1.8) * 0.04;
    }
    for (const o of this.orbitSparkles) {
      const a = o.angle + this.elapsed * o.speed;
      o.gfx.position.set(Math.cos(a) * o.radius, Math.sin(a) * o.radius);
      const twinkle = 0.55 + 0.45 * Math.sin(this.elapsed * 4.5 + o.phase);
      o.gfx.scale.set(0.65 + twinkle * 0.45);
      o.gfx.alpha = 0.45 + twinkle * 0.55;
    }

    // 3. 惊喜爆发星芒粒子衰减
    for (let i = this.burstParticles.length - 1; i >= 0; i -= 1) {
      const b = this.burstParticles[i]!;
      b.life += dt;
      if (b.life >= b.maxLife) {
        b.gfx.parent?.removeChild(b.gfx);
        b.gfx.destroy();
        this.burstParticles.splice(i, 1);
        continue;
      }
      b.vx *= 0.94;
      b.vy *= 0.94;
      b.gfx.x += b.vx * dt;
      b.gfx.y += b.vy * dt;
      b.gfx.rotation += b.rotSpeed * dt;
      b.gfx.alpha = Math.max(0, 1 - b.life / b.maxLife);
    }
  }

  private attachTicker(): void {
    if (this.tickerAttached) return;
    this.tickerAttached = true;
    Game.ticker.add(this.onTick);
  }

  private detachTicker(): void {
    if (!this.tickerAttached) return;
    this.tickerAttached = false;
    Game.ticker.remove(this.onTick);
  }

  private clearChildren(container: PIXI.Container): void {
    const list = container.removeChildren();
    for (const child of list) {
      if (!child.destroyed) {
        child.destroy({ children: true });
      }
    }
  }

  override destroy(options?: boolean | PIXI.IDestroyOptions): void {
    this.detachTicker();
    this.clearBurstParticles();
    super.destroy(options);
  }
}

/** 在 BowlScene 用：把 PIXI.Texture 包成「图标 Container」，可叠加晶莹冰块贴图与高亮冰霜框模拟冻果 */
export function buildIntroIcon(opts: {
  texture: PIXI.Texture | null | undefined;
  withFrost?: boolean;
  frostTexture?: PIXI.Texture | null | undefined;
  fallbackFill?: number;
}): PIXI.Container {
  const wrap = new PIXI.Container();
  const targetSize = 114;
  if (opts.texture && opts.texture !== PIXI.Texture.EMPTY && opts.texture.width > 2) {
    const sprite = new PIXI.Sprite(opts.texture);
    sprite.anchor.set(0.5);
    const ratio = targetSize / Math.max(sprite.texture.width || targetSize, sprite.texture.height || targetSize);
    sprite.scale.set(ratio);
    wrap.addChild(sprite);
  } else {
    const g = new PIXI.Graphics();
    g.beginFill(opts.fallbackFill ?? 0x88c7ff, 1);
    g.drawCircle(0, 0, targetSize * 0.45);
    g.endFill();
    wrap.addChild(g);
  }

  if (opts.withFrost) {
    const frostTexture = opts.frostTexture;
    if (frostTexture && frostTexture !== PIXI.Texture.EMPTY && frostTexture.width > 2) {
      const frost = new PIXI.Sprite(frostTexture);
      frost.anchor.set(0.5);
      frost.alpha = 0.66;
      const frostSide = targetSize * 1.24;
      const frostMax = Math.max(frost.texture.width || frostSide, frost.texture.height || frostSide);
      frost.scale.set(frostSide / frostMax);
      wrap.addChild(frost);
    }
    // 外缘补一圈冰晶闪烁反光斜线，让「冻果」更晶莹剔透有新鲜感
    const shine = new PIXI.Graphics();
    shine.beginFill(0xffffff, 0.48);
    shine.drawPolygon([-38, -46, -16, -46, -46, -16, -46, -38]);
    shine.endFill();
    wrap.addChild(shine);
  }

  return wrap;
}
