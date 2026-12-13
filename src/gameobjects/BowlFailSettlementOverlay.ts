import * as PIXI from 'pixi.js';
import { AudioManager } from '@/core/AudioManager';
import { BOWL_FAIL_REVIVE_PANEL_TEXTURE_KEY } from '@/gameobjects/BowlReviveOverlay';
import {
  createFullBleedDim,
  createStorybookCtaPill,
  getStorybookModalV2Tex,
  preloadStorybookModalBoardsV2,
} from '@/utils/storybookModalBoards';
import { attachStorybookPressScale, STORYBOOK_FONT_FAMILY } from '@/utils/storybookUiKit';
import { TextureCache } from '@/utils/TextureCache';

export interface BowlFailSettlementOptions {
  /** 如「第2关」 */
  levelLabel: string;
  /** 结算时剩余订单数 */
  ordersRemaining: number;
  onRetry: () => void;
  onHome: () => void;
}

/**
 * 放弃复活后的最终失败结算：与失败复活页统一使用暗灰阴雨木板画风，
 * 给出清晰本关总结与醒目「再来一局」入口。
 */
export class BowlFailSettlementOverlay extends PIXI.Container {
  private readonly screenW: number;
  private readonly screenH: number;
  private readonly maskGfx: PIXI.Graphics;
  private readonly stageRoot = new PIXI.Container();
  private readonly boardSprite = new PIXI.Sprite(PIXI.Texture.EMPTY);
  private readonly boardFallback = new PIXI.Graphics();
  private readonly contentLayer = new PIXI.Container();

  private onRetry: () => void = () => {};
  private onHome: () => void = () => {};

  constructor(w: number, h: number) {
    super();
    this.screenW = w;
    this.screenH = h;
    this.visible = false;
    this.eventMode = 'static';

    this.maskGfx = createFullBleedDim(0.72, 0x111622, () => {});
    this.addChild(this.maskGfx);

    this.stageRoot.eventMode = 'static';
    this.stageRoot.on('pointertap', (e) => e.stopPropagation());
    this.boardSprite.anchor.set(0.5);
    this.boardSprite.eventMode = 'none';
    this.stageRoot.addChild(this.boardFallback, this.boardSprite, this.contentLayer);
    this.addChild(this.stageRoot);

    void preloadStorybookModalBoardsV2();
  }

  show(options: BowlFailSettlementOptions): void {
    this.onRetry = options.onRetry;
    this.onHome = options.onHome;
    this.rebuildVisuals(options);
    this.visible = true;
  }

  hide(): void {
    this.visible = false;
  }

  private rebuildVisuals(options: BowlFailSettlementOptions): void {
    const old = this.contentLayer.removeChildren();
    for (const c of old) {
      if (!c.destroyed) c.destroy({ children: true });
    }

    const W = this.screenW;
    const H = this.screenH;
    const isCompact = H < 1420;
    const tex =
      getStorybookModalV2Tex('failBoard') ??
      TextureCache.get(BOWL_FAIL_REVIVE_PANEL_TEXTURE_KEY);
    const natW = tex && tex.width > 4 ? tex.width : 646;
    const natH = tex && tex.height > 4 ? tex.height : 900;
    const sc = Math.min((W * 0.80) / natW, (H * (isCompact ? 0.56 : 0.48)) / natH);
    const panelW = Math.round(natW * sc);
    const panelH = Math.round(natH * sc);

    this.stageRoot.position.set(Math.round(W / 2), Math.round(H * 0.49));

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
      this.boardFallback.beginFill(0xe1e6ee, 0.98);
      this.boardFallback.lineStyle(8, 0x566072, 1);
      this.boardFallback.drawRoundedRect(-panelW / 2, -panelH / 2, panelW, panelH, 28);
      this.boardFallback.endFill();
    }

    const title = new PIXI.Text('挑战失败', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 32,
      fill: 0xf0f4fa,
      fontWeight: '900',
      stroke: 0x313847,
      strokeThickness: 6,
      letterSpacing: 3,
    });
    title.anchor.set(0.5);
    title.resolution = 2;
    title.position.set(0, Math.round(-panelH * 0.402));
    this.contentLayer.addChild(title);

    const reason = new PIXI.Text('暂存菜碟已满', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 22,
      fill: 0x4b5568,
      fontWeight: '900',
    });
    reason.anchor.set(0.5);
    reason.resolution = 2;
    reason.position.set(0, Math.round(-panelH * 0.18));
    this.contentLayer.addChild(reason);

    const cardW = Math.round(panelW * 0.72);
    const statY = Math.round(-panelH * 0.01);
    const divLine = new PIXI.Graphics();
    divLine.lineStyle(1.6, 0x9aa6ba, 0.55);
    divLine.moveTo(-cardW * 0.42, statY - 46);
    divLine.lineTo(cardW * 0.42, statY - 46);
    divLine.moveTo(-cardW * 0.42, statY + 46);
    divLine.lineTo(cardW * 0.42, statY + 46);
    this.contentLayer.addChild(divLine);

    const statLine1 = new PIXI.Text(`${options.levelLabel}`, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 24,
      fill: 0x354054,
      fontWeight: '900',
    });
    statLine1.anchor.set(0.5);
    statLine1.resolution = 2;
    statLine1.position.set(0, statY - 16);

    const statLine2 = new PIXI.Text(`距离过关仅剩 ${options.ordersRemaining} 盘订单`, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 19.5,
      fill: 0xc25418,
      fontWeight: '900',
    });
    statLine2.anchor.set(0.5);
    statLine2.resolution = 2;
    statLine2.position.set(0, statY + 18);
    this.contentLayer.addChild(statLine1, statLine2);

    const retryBtn = createStorybookCtaPill('再来一局 ▸', Math.min(cardW, 312), 68, 'orange', () => {
      AudioManager.playButtonSound();
      this.onRetry();
    }, { fontSize: 26 });
    retryBtn.position.set(0, Math.round(panelH * 0.185));
    this.contentLayer.addChild(retryBtn);

    const homeW = Math.min(cardW - 44, 232);
    const homeH = 50;
    const homeBtn = new PIXI.Container();
    const stoneTex = getStorybookModalV2Tex('ctaStone');
    if (stoneTex) {
      const sp = new PIXI.Sprite(stoneTex);
      sp.anchor.set(0.5);
      sp.width = homeW;
      sp.height = homeH;
      sp.tint = 0xdce4f2;
      sp.alpha = 0.92;
      homeBtn.addChild(sp);
    } else {
      const hb = new PIXI.Graphics();
      hb.beginFill(0xd4dce8, 0.92);
      hb.drawRoundedRect(-homeW / 2, -homeH / 2, homeW, homeH, 14);
      hb.endFill();
      homeBtn.addChild(hb);
    }
    const ht = new PIXI.Text('返回首页', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 20,
      fill: 0x3f4a5e,
      fontWeight: '900',
    });
    ht.anchor.set(0.5);
    ht.resolution = 2;
    ht.position.set(0, -1);
    homeBtn.addChild(ht);
    homeBtn.position.set(0, Math.round(panelH * 0.318));
    homeBtn.eventMode = 'static';
    homeBtn.cursor = 'pointer';
    homeBtn.hitArea = new PIXI.Rectangle(-homeW / 2, -homeH / 2, homeW, homeH);
    attachStorybookPressScale(homeBtn, 1);
    homeBtn.on('pointertap', () => {
      AudioManager.playButtonSound();
      this.onHome();
    });
    this.contentLayer.addChild(homeBtn);
  }
}
