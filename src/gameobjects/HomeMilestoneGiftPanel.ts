import * as PIXI from 'pixi.js';
import { AudioManager } from '@/core/AudioManager';
import { Game } from '@/core/Game';
import {
  getDailyAdMilestoneSummary,
  type DailyAdMilestoneSummary,
  type DailyAdMilestoneTierView,
} from '@/game/DailyAdMilestoneState';
import { createCoinIcon } from '@/gameobjects/CoinBar';
import { createStorybookVideoIcon } from '@/gameobjects/FruitSliceModals';
import {
  createRewardIconNode,
  preloadGachaRewardIconTextures,
} from '@/utils/gachaRewardIcons';
import {
  createFullBleedDim,
  createStorybookCtaPill,
  getStorybookModalV2Tex,
  preloadStorybookModalBoardsV2,
} from '@/utils/storybookModalBoards';
import {
  createSoftWarmAuraSprite,
  createStorybookButton,
  createStorybookCloseButton,
  STORYBOOK_FONT_FAMILY,
} from '@/utils/storybookUiKit';

export interface HomeMilestoneGiftPanelHandlers {
  readonly onWatchAd: () => void | Promise<void>;
  readonly onClaimTier: (tier: DailyAdMilestoneTierView) => void;
  readonly onClose?: () => void;
}

/**
 * 首页「观影豪礼（1 / 3 / 6 / 10 次四档宝箱）」一体化手绘面板（v7）：
 * - 淘汰旧版「一次性硬看 3 次视频才给领」的 0% 转化死局，升级为全游任意看视频均自动累加的 4 档每日宝箱；
 * - 看满 1 次即可立刻开箱（+60币 +5果徽），100% 复用手绘珊瑚缎带暖木看板与暖奶横带，零程序套娃框。
 */
export class HomeMilestoneGiftPanel {
  readonly root = new PIXI.Container();

  private readonly panelRoot = new PIXI.Container();
  private readonly bodyRoot = new PIXI.Container();
  private readonly actionButtonRoot = new PIXI.Container();
  private handlers: HomeMilestoneGiftPanelHandlers | null = null;
  private summary: DailyAdMilestoneSummary | null = null;

  constructor() {
    this.root.visible = false;
    this.root.eventMode = 'static';
    this.root.zIndex = 19990;
  }

  static async preload(): Promise<void> {
    await Promise.all([
      preloadStorybookModalBoardsV2(),
      preloadGachaRewardIconTextures(),
    ]);
  }

  show(handlers: HomeMilestoneGiftPanelHandlers): void {
    this.hide();
    this.handlers = handlers;
    this.summary = getDailyAdMilestoneSummary();
    this.root.visible = true;

    this.renderPanel();
    void HomeMilestoneGiftPanel.preload().then(() => {
      if (this.root.visible) {
        this.summary = getDailyAdMilestoneSummary();
        this.renderPanel();
      }
    });
  }

  refresh(): void {
    if (!this.root.visible) return;
    this.summary = getDailyAdMilestoneSummary();
    this.renderPanel();
  }

  hide(): void {
    this.handlers = null;
    this.summary = null;
    this.panelRoot.removeAllListeners();
    this.root.removeAllListeners();
    destroyContainerChildren(this.bodyRoot);
    destroyContainerChildren(this.actionButtonRoot);
    for (const child of [...this.panelRoot.children]) {
      if (child === this.bodyRoot || child === this.actionButtonRoot) continue;
      this.panelRoot.removeChild(child);
      child.destroy({ children: true });
    }
    for (const child of [...this.root.children]) {
      if (child === this.panelRoot) continue;
      this.root.removeChild(child);
      child.destroy({ children: true });
    }
    if (this.panelRoot.parent) {
      this.panelRoot.parent.removeChild(this.panelRoot);
    }
    this.root.visible = false;
  }

  private renderPanel(): void {
    const summary = this.summary ?? getDailyAdMilestoneSummary();
    const W = Game.logicWidth;
    const H = Game.logicHeight;

    for (const child of [...this.root.children]) {
      if (child === this.panelRoot) continue;
      this.root.removeChild(child);
      child.destroy({ children: true });
    }
    for (const child of [...this.panelRoot.children]) {
      if (child === this.bodyRoot || child === this.actionButtonRoot) continue;
      this.panelRoot.removeChild(child);
      child.destroy({ children: true });
    }
    destroyContainerChildren(this.bodyRoot);
    destroyContainerChildren(this.actionButtonRoot);

    const dim = createFullBleedDim(0.6, 0x241309, () => this.close());
    this.root.addChildAt(dim, 0);

    const boardW = 680;
    const boardH = 826;
    const maxW = W - 20;
    const maxH = H - Math.max(132, Game.safeTop + 80);
    const fitScale = Math.min(1, maxW / boardW, maxH / boardH);

    this.panelRoot.position.set(Math.round(W / 2), Math.round(H / 2 + 12));
    this.panelRoot.scale.set(fitScale);
    this.panelRoot.eventMode = 'static';
    this.panelRoot.removeAllListeners();
    this.panelRoot.on('pointertap', (e: PIXI.FederatedPointerEvent) => e.stopPropagation());
    if (!this.panelRoot.parent) {
      this.root.addChild(this.panelRoot);
    } else {
      this.root.setChildIndex(this.panelRoot, this.root.children.length - 1);
    }

    // 1. 统一手绘珊瑚缎带木质大看板
    const boardTex = getStorybookModalV2Tex('giftBoard');
    if (boardTex) {
      const sp = new PIXI.Sprite(boardTex);
      sp.anchor.set(0.5);
      sp.width = boardW;
      sp.height = boardH;
      this.panelRoot.addChild(sp);
    } else {
      const fb = new PIXI.Graphics();
      fb.beginFill(0xfff9ec, 1);
      fb.lineStyle(12, 0xb86d35, 1);
      fb.drawRoundedRect(-260, -320, 520, 660, 32);
      fb.endFill();
      this.panelRoot.addChild(fb);
    }

    // 2. 顶部手绘招牌主标题
    const title = new PIXI.Text('观影豪礼', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 38,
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
    title.position.set(0, -286);
    this.panelRoot.addChild(title);

    // 3. 右上角手绘珊瑚红陶瓷关闭钮
    const closeBtn = createStorybookCloseButton(56, () => this.close());
    closeBtn.position.set(256, -244);
    this.panelRoot.addChild(closeBtn);

    // 4. 极简无框顶部说明 + 今日已看计数
    const sub = new PIXI.Text(`全游看视频均累计 · 今日已看 ${summary.viewsToday}/${summary.maxViews} 次`, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 18,
      fill: 0x874c1e,
      fontWeight: '900',
    });
    sub.anchor.set(0.5);
    sub.resolution = 2;
    sub.position.set(0, -206);
    this.bodyRoot.addChild(sub);

    // 5. 四档手绘暖奶横带（1 / 3 / 6 / 10 次）
    const rowW = 456;
    const rowH = 84;
    const rowGap = 10;
    const firstRowY = -132;
    summary.tiers.forEach((tier, idx) => {
      const row = this.createTierRow(tier, summary.viewsToday, rowW, rowH);
      row.position.set(0, firstRowY + idx * (rowH + rowGap));
      this.bodyRoot.addChild(row);
    });

    // 6. 底部单一强焦点主行动钮
    this.actionButtonRoot.position.set(0, 250);
    if (summary.firstClaimableTier) {
      const claimTier = summary.firstClaimableTier;
      const cta = createStorybookCtaPill(
        `开启${claimTier.title}`,
        352,
        82,
        'green',
        () => {
          AudioManager.playButtonSound();
          this.handlers?.onClaimTier(claimTier);
        },
        { fontSize: 27 },
      );
      this.actionButtonRoot.addChild(cta);
    } else if (summary.nextLockedTier) {
      const rem = Math.max(1, summary.nextLockedTier.requiredViews - summary.viewsToday);
      const label =
        rem === 1
          ? `看 1 次视频 · 立刻开箱`
          : `看视频 +1 (${summary.viewsToday}/${summary.nextLockedTier.requiredViews})`;
      const cta = createStorybookCtaPill(
        label,
        366,
        82,
        'orange',
        () => {
          AudioManager.playButtonSound();
          void this.handlers?.onWatchAd();
        },
        { fontSize: 24, leftIcon: createStorybookVideoIcon(0.9) },
      );
      this.actionButtonRoot.addChild(cta);
    } else {
      const doneTxt = new PIXI.Text('今日 4 档观影豪礼已全部领完 · 明日重置', {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 19,
        fill: 0x3b8c2a,
        fontWeight: '900',
      });
      doneTxt.anchor.set(0.5);
      doneTxt.resolution = 2;
      this.actionButtonRoot.addChild(doneTxt);
    }

    this.panelRoot.addChild(this.bodyRoot, this.actionButtonRoot);
  }

  private createTierRow(
    tier: DailyAdMilestoneTierView,
    viewsToday: number,
    w: number,
    h: number,
  ): PIXI.Container {
    const row = new PIXI.Container();
    const stripTex = getStorybookModalV2Tex('questStrip');
    if (stripTex) {
      const sp = new PIXI.Sprite(stripTex);
      sp.anchor.set(0.5);
      sp.width = w;
      sp.height = h;
      if (tier.status === 'claimable') {
        sp.tint = 0xfff0b2;
      } else if (tier.status === 'claimed') {
        sp.alpha = 0.7;
      }
      row.addChild(sp);
    }

    // 左侧：档位标识 + 迷你进度条
    const leftX = -w / 2 + 20;
    const goal = new PIXI.Text(`看满 ${tier.requiredViews} 次`, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 20,
      fill: tier.status === 'claimed' ? 0x7c6a58 : 0x5c2b10,
      fontWeight: '900',
    });
    goal.anchor.set(0, 0.5);
    goal.resolution = 2;
    goal.position.set(leftX, -15);
    row.addChild(goal);

    const cur = Math.min(tier.requiredViews, viewsToday);
    const barW = 92;
    const barH = 12;
    const barY = 14;
    const bar = new PIXI.Graphics();
    bar.beginFill(0xe5cfa7, 1);
    bar.drawRoundedRect(leftX, barY - barH / 2, barW, barH, barH / 2);
    bar.endFill();
    if (cur > 0) {
      const fw = Math.max(barH, (barW - 2) * (cur / tier.requiredViews));
      bar.beginFill(tier.status === 'locked' ? 0xf59d22 : 0x4dbf3b, 1);
      bar.drawRoundedRect(leftX + 1, barY - barH / 2 + 1, fw, barH - 2, (barH - 2) / 2);
      bar.endFill();
    }
    row.addChild(bar);

    const prog = new PIXI.Text(`${cur}/${tier.requiredViews}`, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 14,
      fill: 0x855028,
      fontWeight: '900',
    });
    prog.anchor.set(0, 0.5);
    prog.resolution = 2;
    prog.position.set(leftX + barW + 6, barY);
    row.addChild(prog);

    // 中间：纯图形化奖励大图标 + 粗体 ×N（零冗长描述）
    const items: Array<
      | { kind: 'coins'; count: number }
      | { kind: 'starTokens'; count: number }
      | { kind: 'universalTicket'; count: number }
    > = [];
    if (tier.coins > 0) items.push({ kind: 'coins', count: tier.coins });
    if (tier.starTokens > 0) items.push({ kind: 'starTokens', count: tier.starTokens });
    if (tier.tickets > 0) items.push({ kind: 'universalTicket', count: tier.tickets });

    const centerStart = items.length >= 3 ? -22 : -2;
    const stepX = items.length >= 3 ? 50 : 62;
    items.forEach((item, i) => {
      const ix = centerStart + i * stepX;
      const icSz = items.length >= 3 ? 38 : 44;
      const ic = createRewardIconNode(item, icSz, () => createCoinIcon(Math.round(icSz * 0.48)));
      ic.position.set(ix, -10);
      ic.alpha = tier.status === 'claimed' ? 0.55 : 1;
      const qty = new PIXI.Text(`×${item.count}`, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: items.length >= 3 ? 16 : 18,
        fill: item.kind === 'coins' ? 0xffe45c : 0xfffef6,
        fontWeight: '900',
        stroke: item.kind === 'coins' ? 0x6e310a : 0x522a12,
        strokeThickness: 4,
        lineJoin: 'round',
      });
      qty.anchor.set(0.5);
      qty.resolution = 2;
      qty.position.set(ix, 22);
      qty.alpha = tier.status === 'claimed' ? 0.6 : 1;
      row.addChild(ic, qty);
    });

    // 右侧：可领出橙钮 / 已领盖手绘翡翠章 / 未满展示差几次
    const rightX = w / 2 - 58;
    if (tier.status === 'claimable') {
      const aura = createSoftWarmAuraSprite(92, 0xffd54a, 0.55);
      aura.position.set(rightX, 0);
      const btn = createStorybookButton('领宝箱', 98, 46, 'orange', 19);
      btn.position.set(rightX, 0);
      btn.on('pointertap', () => {
        AudioManager.playButtonSound();
        this.handlers?.onClaimTier(tier);
      });
      row.addChild(aura, btn);
    } else if (tier.status === 'claimed') {
      const sealTex = getStorybookModalV2Tex('sealCheck');
      if (sealTex) {
        const sp = new PIXI.Sprite(sealTex);
        sp.anchor.set(0.5);
        sp.width = 50;
        sp.height = 50;
        sp.position.set(rightX, 0);
        sp.rotation = -0.14;
        row.addChild(sp);
      } else {
        const ck = new PIXI.Text('已领', {
          fontFamily: STORYBOOK_FONT_FAMILY,
          fontSize: 18,
          fill: 0x3b8c2a,
          fontWeight: '900',
        });
        ck.anchor.set(0.5);
        ck.resolution = 2;
        ck.position.set(rightX, 0);
        row.addChild(ck);
      }
    } else {
      const rem = Math.max(1, tier.requiredViews - viewsToday);
      const tag = new PIXI.Text(`差 ${rem} 次`, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 17,
        fill: 0x9c6533,
        fontWeight: '900',
      });
      tag.anchor.set(0.5);
      tag.resolution = 2;
      tag.position.set(rightX, 0);
      row.addChild(tag);
    }

    return row;
  }

  private close(): void {
    AudioManager.playButtonSound();
    this.handlers?.onClose?.();
    this.hide();
  }
}

function destroyContainerChildren(container: PIXI.Container): void {
  const children = container.removeChildren();
  for (const child of children) {
    if (!child.destroyed) {
      child.destroy({ children: true });
    }
  }
}
