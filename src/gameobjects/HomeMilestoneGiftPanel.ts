import * as PIXI from 'pixi.js';
import type { LevelMilestoneGiftDef } from '@/config/levelMilestoneGifts';
import { AudioManager } from '@/core/AudioManager';
import { Game } from '@/core/Game';
import { createCoinIcon } from '@/gameobjects/CoinBar';
import { createStorybookVideoIcon } from '@/gameobjects/FruitSliceModals';
import {
  createRewardIconNode,
  getRewardItemShortLabel,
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
  createStorybookCloseButton,
  STORYBOOK_FONT_FAMILY,
} from '@/utils/storybookUiKit';

export interface HomeMilestoneGiftPanelHandlers {
  readonly onWatchAd: () => void | Promise<void>;
  readonly onClaim: () => void;
  readonly onClose?: () => void;
}

/**
 * 首页超值礼包 v6（100% 统一夏日果店绘本水彩风格）：
 * - 淘汰与整游画风冲突的赌场灯泡红框整图，升级为暖木珊瑚缎带果店礼包看板（分包承载，零主包增量）；
 * - 零烤死促销废字，直接以「2×3 居中发光大图标 + 粗体 ×N」清透呈现全部 6 项好礼，底部单一强焦点大按钮。
 */
export class HomeMilestoneGiftPanel {
  readonly root = new PIXI.Container();

  private readonly panelRoot = new PIXI.Container();
  private readonly actionButtonRoot = new PIXI.Container();
  private readonly progressRoot = new PIXI.Container();
  private gift: LevelMilestoneGiftDef | null = null;
  private handlers: HomeMilestoneGiftPanelHandlers | null = null;
  private currentAdViews = 0;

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

  show(
    gift: LevelMilestoneGiftDef,
    adViews: number,
    handlers: HomeMilestoneGiftPanelHandlers,
  ): void {
    this.hide();
    this.gift = gift;
    this.handlers = handlers;
    this.currentAdViews = adViews;
    this.root.visible = true;

    this.renderPanel();
    void HomeMilestoneGiftPanel.preload().then(() => {
      if (this.root.visible && this.gift) {
        this.renderPanel();
      }
    });
  }

  refreshActionButton(adViews: number, requiredAds: number): void {
    if (!this.gift) return;
    const max = Math.max(1, requiredAds);
    const current = Math.min(Math.max(0, adViews), max);
    this.currentAdViews = current;
    const ready = current >= max;

    destroyContainerChildren(this.progressRoot);
    destroyContainerChildren(this.actionButtonRoot);

    // 1. 极简视觉进度珠（2 枚大号圆珠一目了然）
    const pipW = 54;
    const pipH = 12;
    const gap = 12;
    const totalW = max * pipW + (max - 1) * gap;
    const pipsG = new PIXI.Graphics();
    for (let i = 0; i < max; i += 1) {
      const px = -totalW / 2 + i * (pipW + gap);
      const done = i < current;
      pipsG.beginFill(done ? 0x52c23e : 0xe4cda4, 1);
      pipsG.lineStyle(2, 0x7a4820, 0.55);
      pipsG.drawRoundedRect(px, -pipH / 2, pipW, pipH, pipH / 2);
      pipsG.endFill();
    }
    this.progressRoot.addChild(pipsG);

    const remaining = Math.max(0, max - current);
    const statusHint = new PIXI.Text(
      ready
        ? '已集满，立即拆开！'
        : remaining === 1
          ? '再看 1 次视频即可全拿'
          : `看 ${max} 次视频免费全拿`,
      {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 18,
        fill: ready ? 0x3b8c2a : 0x8a5428,
        fontWeight: '900',
      },
    );
    statusHint.anchor.set(0.5);
    statusHint.resolution = 2;
    statusHint.position.set(0, -24);
    this.progressRoot.addChild(statusHint);

    // 2. 底部单一超大主行动钮（待看视频：高光芒果橙+视频标；已满：高光苹果绿「立即领取」）
    const label = ready ? '立即领取' : `免费领取 (${current}/${max})`;
    const cta = createStorybookCtaPill(
      label,
      348,
      86,
      ready ? 'green' : 'orange',
      () => {
        void this.onActionTap();
      },
      {
        fontSize: ready ? 30 : 26,
        leftIcon: ready ? undefined : createStorybookVideoIcon(0.92),
      },
    );
    this.actionButtonRoot.addChild(cta);
  }

  hide(): void {
    this.gift = null;
    this.handlers = null;
    this.panelRoot.removeAllListeners();
    this.root.removeAllListeners();
    destroyContainerChildren(this.progressRoot);
    destroyContainerChildren(this.actionButtonRoot);
    for (const child of [...this.panelRoot.children]) {
      if (child === this.progressRoot || child === this.actionButtonRoot) continue;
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
    if (!this.gift) return;
    const gift = this.gift;
    const W = Game.logicWidth;
    const H = Game.logicHeight;

    for (const child of [...this.root.children]) {
      if (child === this.panelRoot) continue;
      this.root.removeChild(child);
      child.destroy({ children: true });
    }
    for (const child of [...this.panelRoot.children]) {
      if (child === this.progressRoot || child === this.actionButtonRoot) continue;
      this.panelRoot.removeChild(child);
      child.destroy({ children: true });
    }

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

    // 1. 统一夏日果店珊瑚缎带木质大看板（680×826，内区 476×556，顶匾中心 y=-304）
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

    // 2. 顶部手绘暖木招牌主标题（居中嵌在珊瑚蝴蝶结下方的拱形牌匾正中）
    const title = new PIXI.Text(gift.previewTitle || '超值礼包', {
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

    // 3. 右上角统一珊瑚红陶瓷关闭钮
    const closeBtn = createStorybookCloseButton(56, () => this.close());
    closeBtn.position.set(256, -244);
    this.panelRoot.addChild(closeBtn);

    // 4. 居中对称发光大图标好礼陈列（零内框、零促销杂字，适配 3 项大礼或 2×3 六格）
    const allRewards: Array<
      | { kind: 'universalTicket'; count: number; shortName: string }
      | { kind: 'starTokens'; count: number; shortName: string }
      | { kind: 'bowlTool'; tool: 'addDish' | 'remove' | 'shuffle'; count: number; shortName: string }
      | { kind: 'fruitSliceTool'; tool: 'eliminate' | 'shuffle'; count: number; shortName: string }
      | { kind: 'coins'; count: number; shortName: string }
    > = [
      ...gift.toolRewards.map((item) => ({
        ...item,
        shortName:
          item.kind === 'fruitSliceTool'
            ? item.tool === 'eliminate'
              ? '切消'
              : '果切打乱'
            : getRewardItemShortLabel(item),
      })),
      ...(gift.starTokens && gift.starTokens > 0
        ? [{ kind: 'starTokens' as const, count: gift.starTokens, shortName: '星光果徽' }]
        : []),
      { kind: 'coins' as const, count: gift.coins, shortName: '金币' },
    ];

    const list = allRewards.slice(0, 6);
    const singleRow = list.length <= 3;
    const cols = singleRow ? list.length : 3;
    const colSpacing = singleRow ? 162 : 148;
    const rowY = singleRow ? [-48] : [-134, 34];
    list.forEach((item, idx) => {
      const c = idx % cols;
      const r = Math.floor(idx / cols);
      const cx = (c - (cols - 1) / 2) * colSpacing;
      const cy = rowY[r] ?? -48;
      const isCoins = item.kind === 'coins';

      // 柔和日光暖晕托底（无硬框，与手账水彩纸自然融为一体）
      const auraSize = singleRow ? 156 : isCoins ? 138 : 128;
      const aura = createSoftWarmAuraSprite(auraSize, isCoins ? 0xffd242 : 0xffe49e, isCoins ? 0.68 : 0.56);
      aura.position.set(cx, cy - 10);
      this.panelRoot.addChild(aura);

      const iconSize = singleRow ? (isCoins ? 94 : 116) : isCoins ? 80 : 104;
      const ic = createRewardIconNode(item, iconSize, () => createCoinIcon(Math.round(iconSize * 0.48)));
      ic.position.set(cx, cy - 10);
      this.panelRoot.addChild(ic);

      const qty = new PIXI.Text(`×${item.count}`, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: singleRow ? 28 : isCoins ? 26 : 24,
        fill: isCoins ? 0xffe85c : 0xfffef6,
        fontWeight: '900',
        stroke: isCoins ? 0x732d08 : 0x522a12,
        strokeThickness: 5.5,
        lineJoin: 'round',
      });
      qty.anchor.set(0.5);
      qty.resolution = 2;
      qty.position.set(cx, cy + (singleRow ? 54 : 42));
      this.panelRoot.addChild(qty);

      const name = new PIXI.Text(item.shortName, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: singleRow ? 18 : 16,
        fill: 0x8c562c,
        fontWeight: '800',
      });
      name.anchor.set(0.5);
      name.resolution = 2;
      name.position.set(cx, cy + (singleRow ? 82 : 68));
      this.panelRoot.addChild(name);
    });

    // 5. 进度珠 & 底部大行动钮
    this.progressRoot.position.set(0, 174);
    this.actionButtonRoot.position.set(0, 250);
    this.panelRoot.addChild(this.progressRoot, this.actionButtonRoot);

    this.refreshActionButton(this.currentAdViews, gift.requiredAdViews);
  }

  private async onActionTap(): Promise<void> {
    if (!this.gift || !this.handlers) return;
    AudioManager.playButtonSound();
    const ready = this.currentAdViews >= this.gift.requiredAdViews;
    if (ready) {
      this.handlers.onClaim();
      return;
    }
    await this.handlers.onWatchAd();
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
