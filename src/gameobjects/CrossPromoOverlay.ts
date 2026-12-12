/**
 * 工作室同厂新作远端热更互推弹层（别捞水果 · 暖木手账风格）。
 * - 零外部贴图依赖：纯矢量圆角 Graphics + Text + pointertap，绝不出现缺图或闪烁；
 * - 跳转按钮严格在 pointertap 同步调用栈内调用 MatrixCrossPromoService.triggerJump。
 */
import * as PIXI from 'pixi.js';
import { analytics } from '@/analytics';
import { AudioManager } from '@/core/AudioManager';
import { Game } from '@/core/Game';
import {
  MatrixCrossPromoService,
  type MatrixCrossPromoRule,
} from '@/services/MatrixCrossPromoService';
import {
  attachStorybookPressScale,
  STORYBOOK_FONT_FAMILY,
} from '@/utils/storybookUiKit';

const FONT_FAMILY = STORYBOOK_FONT_FAMILY;

function destroyContainerChildren(container: PIXI.Container): void {
  const children = container.removeChildren();
  for (const child of children) {
    if (!child.destroyed) {
      child.destroy({ children: true });
    }
  }
}

function drawFivePointStar(
  g: PIXI.Graphics,
  cx: number,
  cy: number,
  outerRadius: number,
  innerRadius: number,
): void {
  const step = Math.PI / 5;
  const pts: number[] = [];
  for (let i = 0; i < 10; i += 1) {
    const r = i % 2 === 0 ? outerRadius : innerRadius;
    const angle = -Math.PI / 2 + i * step;
    pts.push(cx + Math.cos(angle) * r, cy + Math.sin(angle) * r);
  }
  g.drawPolygon(pts);
}

export class CrossPromoOverlay extends PIXI.Container {
  private readonly dimBg = new PIXI.Graphics();
  private readonly cardRoot = new PIXI.Container();
  private readonly contentLayer = new PIXI.Container();

  private screenW: number;
  private screenH: number;
  private activeRule: MatrixCrossPromoRule | null = null;
  private popTicker: (() => void) | null = null;
  private baseCardScale = 1;

  constructor(screenW: number, screenH: number) {
    super();
    this.screenW = screenW;
    this.screenH = screenH;
    this.visible = false;
    this.zIndex = 20080;
    this.eventMode = 'static';

    this.dimBg.eventMode = 'static';
    this.dimBg.on('pointertap', (e) => {
      e.stopPropagation();
      AudioManager.playButtonSound();
      this.close();
    });
    this.addChild(this.dimBg);

    this.cardRoot.eventMode = 'static';
    this.cardRoot.on('pointertap', (e) => {
      e.stopPropagation();
    });
    this.addChild(this.cardRoot);
    this.cardRoot.addChild(this.contentLayer);
  }

  open(rule: MatrixCrossPromoRule): void {
    const wasVisible = this.visible;
    this.activeRule = rule;
    this.screenW = Game.logicWidth;
    this.screenH = Game.logicHeight;
    this.visible = true;
    this.renderModal(rule);
    this.playPopIn();
    if (!wasVisible) {
      analytics.trackCrossPromoEvent('click', rule.target_game_key, rule.slot, rule.creative_id, {
        action: 'open_modal',
      });
    }
  }

  close(): void {
    this.stopPopIn();
    this.activeRule = null;
    this.visible = false;
    destroyContainerChildren(this.contentLayer);
  }

  destroy(options?: PIXI.IDestroyOptions | boolean): void {
    this.close();
    super.destroy(options);
  }

  private playPopIn(): void {
    this.stopPopIn();
    this.cardRoot.scale.set(this.baseCardScale * 0.88);
    this.dimBg.alpha = 0;
    let elapsed = 0;
    const duration = 0.2;
    const tick = (): void => {
      elapsed += Game.ticker.deltaMS / 1000;
      const t = Math.min(1, elapsed / duration);
      const easeOutBack = 1 + 1.6 * Math.pow(t - 1, 3) + 0.6 * Math.pow(t - 1, 2);
      this.cardRoot.scale.set(this.baseCardScale * easeOutBack);
      this.dimBg.alpha = t;
      if (t >= 1) {
        this.stopPopIn();
      }
    };
    this.popTicker = tick;
    Game.ticker.add(tick);
  }

  private stopPopIn(): void {
    if (this.popTicker) {
      Game.ticker.remove(this.popTicker);
      this.popTicker = null;
    }
    this.cardRoot.scale.set(this.baseCardScale);
    this.dimBg.alpha = 1;
  }

  private renderModal(rule: MatrixCrossPromoRule): void {
    const W = this.screenW;
    const H = this.screenH;

    this.dimBg.clear();
    this.dimBg.beginFill(0x28160b, 0.58);
    this.dimBg.drawRect(0, 0, W, H);
    this.dimBg.endFill();
    this.dimBg.hitArea = new PIXI.Rectangle(0, 0, W, H);

    destroyContainerChildren(this.contentLayer);

    const cardW = Math.min(604, W - 64);
    const innerW = cardW - 76;
    const hasGiftCode = Boolean(rule.gift_code);

    // 1. 构建内容流（先排内容再精准算出卡高，杜绝多余空白或文字溢出）
    const body = new PIXI.Container();
    let cursorY = 0;

    // 顶部手绘徽章图标（纯矢量暖金勋章）
    const emblem = this.buildEmblem(hasGiftCode);
    emblem.position.set(0, cursorY + 42);
    body.addChild(emblem);
    cursorY += 98;

    // 游戏主标题
    const titleText = new PIXI.Text(rule.title || '同厂精选新作', {
      fontFamily: FONT_FAMILY,
      fontSize: 34,
      fill: 0x4e2410,
      fontWeight: '900',
      stroke: 0xffffff,
      strokeThickness: 3,
      align: 'center',
      lineJoin: 'round',
    });
    titleText.anchor.set(0.5, 0);
    titleText.resolution = 2;
    if (titleText.width > innerW - 12) {
      titleText.scale.set((innerW - 12) / titleText.width);
    }
    titleText.position.set(0, cursorY);
    body.addChild(titleText);
    cursorY += Math.ceil(titleText.height) + 14;

    // 卖点副标题
    const subtitleText = new PIXI.Text(rule.subtitle || '免下载即点即玩 · 幸运呱同厂精品', {
      fontFamily: FONT_FAMILY,
      fontSize: 23,
      fill: 0x7a4b2a,
      fontWeight: '700',
      wordWrap: true,
      wordWrapWidth: innerW - 20,
      align: 'center',
      lineHeight: 33,
    });
    subtitleText.anchor.set(0.5, 0);
    subtitleText.resolution = 2;
    subtitleText.position.set(0, cursorY);
    body.addChild(subtitleText);
    cursorY += Math.ceil(subtitleText.height) + 22;

    // 暖色分隔线
    const divider = new PIXI.Graphics();
    divider.lineStyle(2.5, 0xdcb989, 0.85);
    divider.moveTo(-innerW / 2 + 12, 0);
    divider.lineTo(innerW / 2 - 12, 0);
    divider.beginFill(0xe5a44b, 1);
    divider.drawCircle(0, 0, 4.5);
    divider.endFill();
    divider.position.set(0, cursorY);
    body.addChild(divider);
    cursorY += 22;

    // 可选专属礼包口令盒
    if (hasGiftCode) {
      const boxW = innerW - 8;
      const boxH = 114;
      const giftBox = this.buildGiftCodeBox(rule.gift_code, boxW, boxH);
      giftBox.position.set(0, cursorY + boxH / 2);
      body.addChild(giftBox);
      cursorY += boxH + 24;
    } else {
      cursorY += 4;
    }

    // 主行动按钮：「立即免费试玩」
    const ctaW = Math.min(444, innerW - 12);
    const ctaH = 78;
    const ctaBtn = this.buildCtaButton('立即免费试玩', ctaW, ctaH, rule);
    ctaBtn.position.set(0, cursorY + ctaH / 2);
    body.addChild(ctaBtn);
    cursorY += ctaH + 18;

    // 底部温馨说明
    const footNote = new PIXI.Text('免下载即点即玩 · 随时可返回继续游玩', {
      fontFamily: FONT_FAMILY,
      fontSize: 18,
      fill: 0x9b7250,
      fontWeight: '600',
      align: 'center',
    });
    footNote.anchor.set(0.5, 0);
    footNote.resolution = 2;
    footNote.position.set(0, cursorY);
    body.addChild(footNote);
    cursorY += Math.ceil(footNote.height);

    // 2. 计算总卡高并适配超矮视口
    const topPad = 58;
    const bottomPad = 32;
    const idealCardH = topPad + cursorY + bottomPad;
    const maxCardH = H - Math.max(140, Game.safeTop + 96);
    this.baseCardScale = idealCardH > maxCardH ? Math.max(0.75, maxCardH / idealCardH) : 1;
    const cardH = idealCardH;

    this.cardRoot.position.set(Math.round(W / 2), Math.round(H / 2 + 12));
    this.cardRoot.hitArea = new PIXI.Rectangle(-cardW / 2, -cardH / 2, cardW, cardH);

    // 3. 绘制暖木外框 + 奶油羊皮纸底板
    const frame = this.buildCardFrame(cardW, cardH);
    this.contentLayer.addChild(frame);

    // 内容容器居中放置
    body.position.set(0, -cardH / 2 + topPad);
    this.contentLayer.addChild(body);

    // 4. 顶部招牌角标（badge_text）
    const plaque = this.buildBadgePlaque(rule.badge_text || '同厂新作', cardW - 150);
    plaque.position.set(0, -cardH / 2 + 2);
    this.contentLayer.addChild(plaque);

    // 5. 右上角珊瑚红圆润关闭按钮（X）
    const closeBtn = this.buildCloseButton(56);
    closeBtn.position.set(cardW / 2 - 14, -cardH / 2 + 12);
    this.contentLayer.addChild(closeBtn);
  }

  private buildCardFrame(cardW: number, cardH: number): PIXI.Graphics {
    const g = new PIXI.Graphics();
    // 底层暖阴影
    g.beginFill(0x2b1206, 0.3);
    g.drawRoundedRect(-cardW / 2 + 2, -cardH / 2 + 10, cardW, cardH, 36);
    g.endFill();

    // 暖木色外框
    g.beginFill(0xd78b40, 1);
    g.lineStyle(6, 0x522d18, 1);
    g.drawRoundedRect(-cardW / 2, -cardH / 2, cardW, cardH, 36);
    g.endFill();

    // 外框顶部柔和亮边
    g.lineStyle(0);
    g.beginFill(0xf5ba6e, 0.65);
    g.drawRoundedRect(-cardW / 2 + 16, -cardH / 2 + 6, cardW - 32, 12, 6);
    g.endFill();

    // 内部奶油羊皮纸主面板
    const inset = 14;
    const innerW = cardW - inset * 2;
    const innerH = cardH - inset * 2;
    g.beginFill(0xfff8e8, 1);
    g.lineStyle(3, 0x8f5124, 0.9);
    g.drawRoundedRect(-innerW / 2, -innerH / 2, innerW, innerH, 26);
    g.endFill();

    // 面板上部淡淡暖蜜光带
    g.lineStyle(0);
    g.beginFill(0xffeec6, 0.55);
    g.drawRoundedRect(-innerW / 2 + 4, -innerH / 2 + 4, innerW - 8, 130, 22);
    g.endFill();

    return g;
  }

  private buildBadgePlaque(badgeText: string, maxW: number): PIXI.Container {
    const root = new PIXI.Container();
    const label = new PIXI.Text(badgeText, {
      fontFamily: FONT_FAMILY,
      fontSize: 28,
      fill: 0xfffef6,
      fontWeight: '900',
      stroke: 0x6b2f0e,
      strokeThickness: 5.5,
      lineJoin: 'round',
    });
    label.anchor.set(0.5);
    label.resolution = 2;

    const pillW = Math.min(maxW, Math.max(256, Math.ceil(label.width + 72)));
    const pillH = 64;
    if (label.width > pillW - 44) {
      label.scale.set((pillW - 44) / label.width);
    }

    const bg = new PIXI.Graphics();
    bg.beginFill(0x4a220c, 0.25);
    bg.drawRoundedRect(-pillW / 2 + 1, -pillH / 2 + 5, pillW, pillH, pillH / 2);
    bg.endFill();

    bg.beginFill(0xffb42e, 1);
    bg.lineStyle(5, 0x522d18, 1);
    bg.drawRoundedRect(-pillW / 2, -pillH / 2, pillW, pillH, pillH / 2);
    bg.endFill();

    bg.lineStyle(0);
    bg.beginFill(0xffe184, 0.65);
    bg.drawRoundedRect(-pillW / 2 + 22, -pillH / 2 + 7, pillW - 44, 14, 7);
    bg.endFill();

    // 两侧装饰小金点
    bg.beginFill(0xfff5cc, 0.95);
    bg.drawCircle(-pillW / 2 + 22, 0, 5);
    bg.drawCircle(pillW / 2 - 22, 0, 5);
    bg.endFill();

    label.position.set(0, -1);
    root.addChild(bg, label);
    return root;
  }

  private buildEmblem(hasGiftCode: boolean): PIXI.Container {
    const root = new PIXI.Container();
    const g = new PIXI.Graphics();

    // 外圈暖阳柔环
    g.beginFill(0xffe7a8, 0.65);
    g.drawCircle(0, 0, 44);
    g.endFill();

    // 居中暖橙徽章圆盘
    g.beginFill(hasGiftCode ? 0xff7b39 : 0xff9b24, 1);
    g.lineStyle(4, 0x522d18, 1);
    g.drawCircle(0, 0, 34);
    g.endFill();

    // 内圈高光环
    g.lineStyle(2.5, 0xffe9a6, 0.85);
    g.drawCircle(0, 0, 27);

    // 中心金色五角星
    g.lineStyle(2.5, 0x7c3610, 1);
    g.beginFill(0xfff1a8, 1);
    drawFivePointStar(g, 0, 1, 17, 8);
    g.endFill();

    // 周围两颗微星点缀
    g.lineStyle(0);
    g.beginFill(0xffb830, 1);
    drawFivePointStar(g, 38, -22, 7, 3);
    drawFivePointStar(g, -38, 18, 6, 2.5);
    g.endFill();

    root.addChild(g);
    return root;
  }

  private buildGiftCodeBox(giftCode: string, boxW: number, boxH: number): PIXI.Container {
    const root = new PIXI.Container();
    const bg = new PIXI.Graphics();
    bg.beginFill(0xfff1cb, 1);
    bg.lineStyle(3, 0xd48b2c, 1);
    bg.drawRoundedRect(-boxW / 2, -boxH / 2, boxW, boxH, 18);
    bg.endFill();

    // 内虚线质感高光框
    bg.lineStyle(1.5, 0xfffaf0, 0.9);
    bg.drawRoundedRect(-boxW / 2 + 5, -boxH / 2 + 5, boxW - 10, boxH - 10, 14);
    root.addChild(bg);

    const caption = new PIXI.Text('老玩家专属礼包码', {
      fontFamily: FONT_FAMILY,
      fontSize: 19,
      fill: 0x8d521e,
      fontWeight: '800',
    });
    caption.anchor.set(0.5, 0);
    caption.resolution = 2;
    caption.position.set(0, -boxH / 2 + 11);
    root.addChild(caption);

    const codeLabel = new PIXI.Text(giftCode, {
      fontFamily: FONT_FAMILY,
      fontSize: 30,
      fill: 0xc93b1a,
      fontWeight: '900',
      stroke: 0xffffff,
      strokeThickness: 4,
      letterSpacing: 2,
      lineJoin: 'round',
    });
    codeLabel.anchor.set(0.5);
    codeLabel.resolution = 2;
    if (codeLabel.width > boxW - 36) {
      codeLabel.scale.set((boxW - 36) / codeLabel.width);
    }
    codeLabel.position.set(0, 4);
    root.addChild(codeLabel);

    const tip = new PIXI.Text('点击下方按钮自动复制口令并直达试玩', {
      fontFamily: FONT_FAMILY,
      fontSize: 17,
      fill: 0x99653a,
      fontWeight: '600',
    });
    tip.anchor.set(0.5, 1);
    tip.resolution = 2;
    if (tip.width > boxW - 24) {
      tip.scale.set((boxW - 24) / tip.width);
    }
    tip.position.set(0, boxH / 2 - 10);
    root.addChild(tip);

    return root;
  }

  private buildCtaButton(
    label: string,
    w: number,
    h: number,
    rule: MatrixCrossPromoRule,
  ): PIXI.Container {
    const btn = new PIXI.Container();
    btn.eventMode = 'static';
    btn.cursor = 'pointer';
    btn.hitArea = new PIXI.Rectangle(-w / 2, -h / 2, w, h);

    const r = h / 2;
    const g = new PIXI.Graphics();
    // 软阴影
    g.beginFill(0x4a220c, 0.28);
    g.drawRoundedRect(-w / 2, -h / 2 + 6, w, h, r);
    g.endFill();

    // 暖橙厚边底唇
    g.beginFill(0xd85e10, 1);
    g.lineStyle(4.5, 0x522d18, 1);
    g.drawRoundedRect(-w / 2, -h / 2, w, h, r);
    g.endFill();

    // 主釉面层
    g.lineStyle(0);
    g.beginFill(0xff8e24, 1);
    g.drawRoundedRect(-w / 2 + 3, -h / 2 + 3, w - 6, h - 10, r - 3);
    g.endFill();

    // 顶部暖亮高光条
    g.beginFill(0xffca6b, 0.55);
    g.drawRoundedRect(-w / 2 + 26, -h / 2 + 9, w - 52, 16, 8);
    g.endFill();

    const txt = new PIXI.Text(label, {
      fontFamily: FONT_FAMILY,
      fontSize: 30,
      fill: 0xfffef8,
      fontWeight: '900',
      stroke: 0x6b2f0e,
      strokeThickness: 5.5,
      lineJoin: 'round',
      letterSpacing: 1,
    });
    txt.anchor.set(0.5);
    txt.resolution = 2;
    txt.position.set(0, -2);
    if (txt.width > w - 36) {
      txt.scale.set((w - 36) / txt.width);
    }

    btn.addChild(g, txt);
    attachStorybookPressScale(btn, 1);
    btn.on('pointertap', (e) => {
      e.stopPropagation();
      AudioManager.playButtonSound();
      // 必须直接在 pointertap 同步调用栈内触发 wx.navigateToMiniProgram
      MatrixCrossPromoService.triggerJump(rule, () => {
        this.close();
      });
    });

    return btn;
  }

  private buildCloseButton(diameter: number): PIXI.Container {
    const btn = new PIXI.Container();
    btn.eventMode = 'static';
    btn.cursor = 'pointer';
    btn.hitArea = new PIXI.Circle(0, 0, Math.max(32, diameter * 0.64));

    const r = diameter / 2;
    const g = new PIXI.Graphics();
    // 外奶油描边圈
    g.beginFill(0xfff8eb, 1);
    g.lineStyle(4.5, 0x522d18, 1);
    g.drawCircle(0, 0, r);
    g.endFill();

    // 珊瑚红陶瓷内圆
    g.lineStyle(0);
    g.beginFill(0xec5b4a, 1);
    g.drawCircle(0, 0, r - 5);
    g.endFill();

    // 矢量居中白叉（无字体基线偏移）
    const cross = r * 0.34;
    g.lineStyle({ width: 5, color: 0xffffff, cap: PIXI.LINE_CAP.ROUND });
    g.moveTo(-cross, -cross);
    g.lineTo(cross, cross);
    g.moveTo(cross, -cross);
    g.lineTo(-cross, cross);

    btn.addChild(g);
    attachStorybookPressScale(btn, 1);
    btn.on('pointertap', (e) => {
      e.stopPropagation();
      AudioManager.playButtonSound();
      this.close();
    });

    return btn;
  }
}
