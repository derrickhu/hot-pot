import * as PIXI from 'pixi.js';
import { AudioManager } from '@/core/AudioManager';
import type { BowlClearCoinRewardBreakdown } from '@/config/economy';
import { FRUIT_MAP, type FruitId } from '@/config/fruits';
import type { BowlSkinUnlock } from '@/config/bowlSkins';
import { BOWL_IMAGES_ROOT } from '@/config/bowlAssets';
import { createCoinIcon } from '@/gameobjects/CoinBar';
import { createBowlSkinPreviewNode } from '@/utils/bowlSkinPreview';
import {
  createFullBleedDim,
  createStorybookRibbonBadge,
  getStorybookModalV2Tex,
  preloadStorybookModalBoardsV2,
} from '@/utils/storybookModalBoards';
import { STORYBOOK_FONT_FAMILY } from '@/utils/storybookUiKit';
import { TextureCache } from '@/utils/TextureCache';

export interface BowlMasterClearInfo {
  readonly clearedStage: number;
  readonly clearedAffixName: string;
  readonly affixBonusCoins: number;
  readonly nextStage: number;
  readonly nextAffixName: string;
  readonly nextAffixDesc: string;
}

export interface BowlLevelClearOverlayOptions {
  newFruitIds: FruitId[];
  newSkinUnlocks?: BowlSkinUnlock[];
  coinReward?: BowlClearCoinRewardBreakdown | null;
  passRate?: BowlLevelClearPassRate | null;
  masterClearInfo?: BowlMasterClearInfo | null;
  /** 是否已是最后一关（文案区分「下一关」） */
  isLastLevel: boolean;
  /** 全部关卡已通关：显示全清庆典横幅，同时支持直接开启大师巡回赛 */
  isAllClear?: boolean;
  onHome: () => void;
  onNextLevel: () => void;
  onShare: () => void;
}

export interface BowlLevelClearPassRate {
  pass_rate: number;
  start_users: number;
  clear_users: number;
}

const COLS = 3;
const COLOR_CREAM = 0xfff9f0;
const COLOR_CREAM_DEEP = 0xffecd4;
const COLOR_GOLD_LINE = 0xc9a06b;
const COLOR_GOLD_DARK = 0x8b5a2b;
const COLOR_BLUE = 0x3d8dd4;
const COLOR_BLUE_DEEP = 0x2a6bb0;
export const LEVEL_CLEAR_ACTION_ICONS_TEXTURE_KEY = 'level_clear_action_icons';
export const LEVEL_CLEAR_ACTION_ICONS_ASSET = `${BOWL_IMAGES_ROOT}/level_clear_home_share_icons.png`;
export const BOWL_UNLOCK_PANEL_TEXTURE_KEY = 'bowl_unlock_panel';
export const BOWL_UNLOCK_PANEL_ASSET = `${BOWL_IMAGES_ROOT}/bowl_unlock_panel.png`;
export const BOWL_NEXT_LEVEL_BUTTON_TEXTURE_KEY = 'bowl_next_level_button';
export const BOWL_NEXT_LEVEL_BUTTON_ASSET = `${BOWL_IMAGES_ROOT}/bowl_next_level_button.png`;
export const BOWL_LEVEL_CLEAR_HOME_BUTTON_TEXTURE_KEY = 'bowl_level_clear_home_button';
export const BOWL_LEVEL_CLEAR_HOME_BUTTON_ASSET = `${BOWL_IMAGES_ROOT}/bowl_level_clear_home_button.png`;
export const BOWL_LEVEL_CLEAR_SIDE_ACTION_BUTTON_TEXTURE_KEY = 'bowl_level_clear_side_action_button';
export const BOWL_LEVEL_CLEAR_SIDE_ACTION_BUTTON_ASSET = `${BOWL_IMAGES_ROOT}/bowl_level_clear_side_action_button.png`;

export function mountLevelClearActionIconSprite(
  target: PIXI.Container,
  index: 0 | 1,
  targetSize: number,
): boolean {
  const sheet = TextureCache.get(LEVEL_CLEAR_ACTION_ICONS_TEXTURE_KEY);
  if (!sheet) {
    return false;
  }
  target.removeChildren();
  const cellW = Math.floor(sheet.width / 2);
  const tex = new PIXI.Texture(sheet.baseTexture, new PIXI.Rectangle(cellW * index, 0, cellW, sheet.height));
  const sp = new PIXI.Sprite(tex);
  sp.anchor.set(0.5);
  const sc = targetSize / Math.max(tex.width, tex.height);
  sp.scale.set(sc);
  target.addChild(sp);
  const hitSide = targetSize + 8;
  target.hitArea = new PIXI.Rectangle(-hitSide / 2, -hitSide / 2, hitSide, hitSide);
  return true;
}

/**
 * 过关弹层：参考「解锁新食材」休闲消除类竖版卡片 — 分层圆角面板、标题星光、
 * 食材白边卡片、羊皮纸奖励区、底部房子 / 下一关 / 分享三钮（矢量图标）。
 */
export class BowlLevelClearOverlay extends PIXI.Container {
  private readonly maskGfx: PIXI.Graphics;
  private readonly panelRoot: PIXI.Container;
  private readonly panelShadow: PIXI.Graphics;
  private readonly panelSprite: PIXI.Sprite;
  private readonly panelBody: PIXI.Graphics;
  private readonly panelInner: PIXI.Graphics;
  private readonly titleRoot: PIXI.Container;
  private readonly titleText: PIXI.Text;
  private readonly sparkleLayer: PIXI.Graphics;
  private readonly gridRoot: PIXI.Container;
  private readonly rewardRoot: PIXI.Container;
  private readonly rewardParchment: PIXI.Graphics;
  private readonly rewardTitle: PIXI.Text;
  private readonly rewardMain: PIXI.Text;
  private readonly passRateRoot: PIXI.Container;
  private readonly passRateBg: PIXI.Graphics;
  private readonly passRateTitle: PIXI.Text;
  private readonly passRateMain: PIXI.Text;
  private readonly passRateDetail: PIXI.Text;
  private readonly homeBtn: PIXI.Container;
  private readonly homeActionBg = new PIXI.Sprite(PIXI.Texture.EMPTY);
  private readonly homeIconHost = new PIXI.Container();
  private readonly homeWideSprite = new PIXI.Sprite(PIXI.Texture.EMPTY);
  private readonly homeWideBg = new PIXI.Graphics();
  private readonly homeWideLabel: PIXI.Text;
  private readonly nextBtn: PIXI.Container;
  private readonly nextSprite: PIXI.Sprite;
  private readonly nextLabel: PIXI.Text;
  private readonly nextSub: PIXI.Text;
  private readonly shareBtn: PIXI.Container;
  private readonly shareActionBg = new PIXI.Sprite(PIXI.Texture.EMPTY);
  private readonly shareIconHost = new PIXI.Container();
  private readonly homeHint: PIXI.Text;
  private readonly shareHint: PIXI.Text;
  private readonly allClearRoot: PIXI.Container;
  private readonly allClearTitleSprite: PIXI.Sprite;
  private readonly allClearFallbackTitle: PIXI.Text;
  private readonly allClearSubtitle: PIXI.Text;
  private readonly allClearShareBtn: PIXI.Container;
  private readonly allClearShareSprite: PIXI.Sprite;
  private readonly allClearShareBg: PIXI.Graphics;
  private readonly allClearShareLabel: PIXI.Text;
  private allClearTitleTexture: PIXI.Texture | null = null;
  private allClearShareButtonTexture: PIXI.Texture | null = null;

  private panelW = 480;
  private panelH = 520;
  private panelX = 0;
  private panelY = 0;
  private usePanelSpriteForCurrentShow = true;

  private readonly screenW: number;
  private readonly screenH: number;

  private onHome: () => void = () => {};
  private onNextLevel: () => void = () => {};
  private onShare: () => void = () => {};

  constructor(w: number, h: number) {
    super();
    this.screenW = w;
    this.screenH = h;
    this.visible = false;
    this.eventMode = 'static';

    this.maskGfx = createFullBleedDim(0.62, 0x231812, () => {});
    this.addChild(this.maskGfx);
    void preloadStorybookModalBoardsV2();

    this.panelRoot = new PIXI.Container();
    this.addChild(this.panelRoot);

    this.panelShadow = new PIXI.Graphics();
    this.panelRoot.addChild(this.panelShadow);

    this.panelSprite = new PIXI.Sprite(PIXI.Texture.EMPTY);
    this.panelSprite.anchor.set(0.5);
    this.panelSprite.visible = false;
    this.panelRoot.addChild(this.panelSprite);

    this.panelBody = new PIXI.Graphics();
    this.panelRoot.addChild(this.panelBody);

    this.panelInner = new PIXI.Graphics();
    this.panelRoot.addChild(this.panelInner);

    this.titleRoot = new PIXI.Container();
    this.addChild(this.titleRoot);

    this.sparkleLayer = new PIXI.Graphics();
    this.titleRoot.addChild(this.sparkleLayer);

    this.titleText = new PIXI.Text('解锁新食材', {
      fontSize: 34,
      fill: 0xfff2a8,
      fontWeight: '900',
      stroke: 0xb8732c,
      strokeThickness: 5,
      dropShadow: true,
      dropShadowBlur: 4,
      dropShadowDistance: 2,
      dropShadowColor: 0x5c3010,
      lineJoin: 'round',
    });
    this.titleText.anchor.set(0.5);
    this.titleRoot.addChild(this.titleText);

    this.gridRoot = new PIXI.Container();
    this.addChild(this.gridRoot);

    this.rewardRoot = new PIXI.Container();
    this.addChild(this.rewardRoot);

    this.rewardParchment = new PIXI.Graphics();
    this.rewardRoot.addChild(this.rewardParchment);

    this.rewardTitle = new PIXI.Text('获得奖励', {
      fontSize: 18,
      fill: 0xc45c14,
      fontWeight: '800',
      letterSpacing: 2,
    });
    this.rewardTitle.anchor.set(0.5, 0);
    this.rewardRoot.addChild(this.rewardTitle);

    this.rewardMain = new PIXI.Text('通关成功！', {
      fontSize: 24,
      fill: 0x6b3d2c,
      fontWeight: '800',
    });
    this.rewardMain.anchor.set(0.5, 0);
    this.rewardRoot.addChild(this.rewardMain);

    this.passRateRoot = new PIXI.Container();
    this.addChild(this.passRateRoot);

    this.passRateBg = new PIXI.Graphics();
    this.passRateRoot.addChild(this.passRateBg);

    this.passRateTitle = new PIXI.Text('近30天通关数据', {
      fontSize: 15,
      fill: 0x9b6a35,
      fontWeight: '800',
      stroke: 0xffffff,
      strokeThickness: 2,
      lineJoin: 'round',
    });
    this.passRateTitle.anchor.set(0.5, 0);
    this.passRateTitle.position.set(0, 9);
    this.passRateRoot.addChild(this.passRateTitle);

    this.passRateMain = new PIXI.Text('', {
      fontSize: 29,
      fill: 0xc45c14,
      fontWeight: '900',
      stroke: 0xfff5de,
      strokeThickness: 3,
      lineJoin: 'round',
    });
    this.passRateMain.anchor.set(0.5, 0);
    this.passRateMain.position.set(0, 27);
    this.passRateRoot.addChild(this.passRateMain);

    this.passRateDetail = new PIXI.Text('', {
      fontSize: 15,
      fill: 0x7a5c4e,
      fontWeight: '700',
      stroke: 0xffffff,
      strokeThickness: 2,
      lineJoin: 'round',
    });
    this.passRateDetail.anchor.set(0.5, 0);
    this.passRateDetail.position.set(0, 60);
    this.passRateRoot.addChild(this.passRateDetail);

    this.homeBtn = BowlLevelClearOverlay.makeSquareActionBtn();
    this.homeActionBg.anchor.set(0.5);
    this.homeActionBg.visible = false;
    this.homeBtn.addChild(this.homeActionBg);
    this.homeBtn.addChild(this.homeIconHost);
    BowlLevelClearOverlay.drawHouseIcon(this.homeIconHost.addChild(new PIXI.Graphics()));
    this.homeWideSprite.anchor.set(0.5);
    this.homeWideSprite.visible = false;
    this.homeBtn.addChild(this.homeWideSprite);
    this.homeBtn.addChild(this.homeWideBg);
    this.homeWideLabel = new PIXI.Text('回到首页', {
      fontSize: 26,
      fill: 0xffffff,
      fontWeight: '900',
      dropShadow: true,
      dropShadowBlur: 2,
      dropShadowDistance: 1,
      dropShadowColor: 0x7d4312,
      lineJoin: 'round',
    });
    this.homeWideLabel.anchor.set(0.5);
    this.homeBtn.addChild(this.homeWideLabel);
    this.homeBtn.on('pointertap', () => {
      AudioManager.playButtonSound();
      this.onHome();
    });
    this.addChild(this.homeBtn);

    this.homeHint = new PIXI.Text('返回', {
      fontSize: 20,
      fill: 0xffffff,
      fontWeight: '900',
      stroke: 0x087f82,
      strokeThickness: 4,
    });
    this.homeHint.anchor.set(0.5, 0);
    this.addChild(this.homeHint);

    this.nextBtn = new PIXI.Container();
    this.nextBtn.eventMode = 'static';
    this.nextBtn.cursor = 'pointer';
    const nextBg = new PIXI.Graphics();
    this.nextBtn.addChild(nextBg);
    this.nextSprite = new PIXI.Sprite(PIXI.Texture.EMPTY);
    this.nextSprite.anchor.set(0.5);
    this.nextSprite.visible = false;
    this.nextBtn.addChild(this.nextSprite);
    this.nextLabel = new PIXI.Text('下一关', {
      fontSize: 26,
      fill: 0xffffff,
      fontWeight: '900',
      dropShadow: true,
      dropShadowBlur: 2,
      dropShadowDistance: 1,
      dropShadowColor: 0x1a4480,
    });
    this.nextLabel.anchor.set(0.5, 0);
    this.nextBtn.addChild(this.nextLabel);
    this.nextSub = new PIXI.Text('继续闯关', {
      fontSize: 15,
      fill: 0xd9ecff,
      fontWeight: '600',
    });
    this.nextSub.anchor.set(0.5, 0);
    this.nextBtn.addChild(this.nextSub);
    this.nextBtn.on('pointertap', () => {
      AudioManager.playButtonSound();
      this.onNextLevel();
    });
    this.addChild(this.nextBtn);

    this.shareBtn = BowlLevelClearOverlay.makeSquareActionBtn();
    this.shareActionBg.anchor.set(0.5);
    this.shareActionBg.visible = false;
    this.shareBtn.addChild(this.shareActionBg);
    this.shareBtn.addChild(this.shareIconHost);
    BowlLevelClearOverlay.drawShareIcon(this.shareIconHost.addChild(new PIXI.Graphics()));
    this.shareBtn.on('pointertap', () => {
      AudioManager.playButtonSound();
      this.onShare();
    });
    this.addChild(this.shareBtn);

    this.shareHint = new PIXI.Text('分享', {
      fontSize: 20,
      fill: 0xffffff,
      fontWeight: '900',
      stroke: 0x087f82,
      strokeThickness: 4,
    });
    this.shareHint.anchor.set(0.5, 0);
    this.addChild(this.shareHint);

    this.allClearRoot = new PIXI.Container();
    this.allClearRoot.visible = false;
    this.addChild(this.allClearRoot);

    this.allClearTitleSprite = new PIXI.Sprite(PIXI.Texture.EMPTY);
    this.allClearTitleSprite.anchor.set(0.5);
    this.allClearTitleSprite.visible = false;
    this.allClearRoot.addChild(this.allClearTitleSprite);

    this.allClearFallbackTitle = new PIXI.Text('恭喜通关', {
      fontSize: 54,
      fill: 0xffef65,
      fontWeight: '900',
      stroke: 0x7b3518,
      strokeThickness: 8,
      dropShadow: true,
      dropShadowBlur: 4,
      dropShadowDistance: 3,
      dropShadowColor: 0x2c1208,
      lineJoin: 'round',
    });
    this.allClearFallbackTitle.anchor.set(0.5);
    this.allClearRoot.addChild(this.allClearFallbackTitle);

    this.allClearSubtitle = new PIXI.Text('40关全清达成！快晒出你的满分通关战绩', {
      fontSize: 25,
      fill: 0xfff6d8,
      fontWeight: '900',
      stroke: 0x5a2b16,
      strokeThickness: 5,
      lineJoin: 'round',
      align: 'center',
    });
    this.allClearSubtitle.anchor.set(0.5);
    this.allClearRoot.addChild(this.allClearSubtitle);

    this.allClearShareBtn = new PIXI.Container();
    this.allClearShareBtn.eventMode = 'static';
    this.allClearShareBtn.cursor = 'pointer';
    this.allClearShareBtn.hitArea = new PIXI.Rectangle(-140, -42, 280, 84);
    this.allClearShareBtn.on('pointertap', () => {
      AudioManager.playButtonSound();
      this.onShare();
    });
    this.allClearRoot.addChild(this.allClearShareBtn);

    this.allClearShareBg = new PIXI.Graphics();
    this.allClearShareBtn.addChild(this.allClearShareBg);

    this.allClearShareSprite = new PIXI.Sprite(PIXI.Texture.EMPTY);
    this.allClearShareSprite.anchor.set(0.5);
    this.allClearShareSprite.visible = false;
    this.allClearShareBtn.addChild(this.allClearShareSprite);

    this.allClearShareLabel = new PIXI.Text('分享', {
      fontSize: 34,
      fill: 0xffffff,
      fontWeight: '900',
      stroke: 0x5b3a32,
      strokeThickness: 6,
      lineJoin: 'round',
    });
    this.allClearShareLabel.anchor.set(0.5);
    this.allClearShareBtn.addChild(this.allClearShareLabel);

    this.redrawSparkles();
  }

  setSkinTextures(
    panelTexture?: PIXI.Texture | null,
    nextButtonTexture?: PIXI.Texture | null,
    sideActionButtonTexture?: PIXI.Texture | null,
    homeButtonTexture?: PIXI.Texture | null,
    allClearTitleTexture?: PIXI.Texture | null,
    allClearShareButtonTexture?: PIXI.Texture | null,
  ): void {
    if (panelTexture) {
      this.panelSprite.texture = panelTexture;
      this.panelSprite.visible = true;
    }
    if (nextButtonTexture) {
      this.nextSprite.texture = nextButtonTexture;
      this.nextSprite.visible = true;
    }
    if (sideActionButtonTexture) {
      for (const sprite of [this.homeActionBg, this.shareActionBg]) {
        sprite.texture = sideActionButtonTexture;
        sprite.visible = true;
      }
    }
    if (homeButtonTexture) {
      this.homeWideSprite.texture = homeButtonTexture;
      this.homeWideSprite.visible = true;
    }
    if (allClearTitleTexture) {
      this.allClearTitleTexture = allClearTitleTexture;
    }
    if (allClearShareButtonTexture) {
      this.allClearShareButtonTexture = allClearShareButtonTexture;
    }
  }

  private static makeSquareActionBtn(): PIXI.Container {
    const c = new PIXI.Container();
    c.eventMode = 'static';
    c.cursor = 'pointer';
    const shadow = new PIXI.Graphics();
    shadow.beginFill(0x3d2818, 0.35);
    shadow.drawRoundedRect(-37, -33, 74, 74, 18);
    shadow.endFill();
    c.addChild(shadow);
    const face = new PIXI.Graphics();
    c.addChild(face);
    BowlLevelClearOverlay.drawYellowTile(face);
    return c;
  }

  private mountActionIconSprites(): void {
    mountLevelClearActionIconSprite(this.homeIconHost, 0, 66);
    mountLevelClearActionIconSprite(this.shareIconHost, 1, 66);
  }

  private redrawHomeWideButton(): void {
    this.homeWideBg.clear();
    if (this.homeWideSprite.visible && this.homeWideSprite.texture.width > 0 && this.homeWideSprite.texture.height > 0) {
      this.homeWideSprite.width = 212;
      this.homeWideSprite.height = 72;
      this.homeWideBg.visible = false;
      this.homeWideLabel.visible = false;
      this.homeBtn.hitArea = new PIXI.Rectangle(-106, -36, 212, 72);
      return;
    }

    this.homeWideBg.visible = true;
    this.homeWideLabel.visible = true;
    this.homeWideBg.beginFill(0x9b5b18, 0.32);
    this.homeWideBg.drawRoundedRect(-106, -30, 212, 70, 35);
    this.homeWideBg.endFill();
    this.homeWideBg.beginFill(0xb96522);
    this.homeWideBg.drawRoundedRect(-106, -36, 212, 72, 36);
    this.homeWideBg.endFill();
    this.homeWideBg.lineStyle(4, 0xffffff, 0.35);
    this.homeWideBg.drawRoundedRect(-102, -32, 204, 64, 32);
    this.homeWideBg.lineStyle(0);
    this.homeWideBg.beginFill(0xe79835);
    this.homeWideBg.drawRoundedRect(-98, -28, 196, 56, 28);
    this.homeWideBg.endFill();
    this.homeWideBg.beginFill(0xffc45d, 0.42);
    this.homeWideBg.drawRoundedRect(-86, -24, 172, 18, 9);
    this.homeWideBg.endFill();
    this.homeWideLabel.position.set(0, 0);
    this.homeBtn.hitArea = new PIXI.Rectangle(-106, -36, 212, 72);
  }

  private static drawYellowTile(g: PIXI.Graphics): void {
    g.clear();
    g.lineStyle(4, COLOR_GOLD_DARK, 1);
    g.beginFill(0xffd24a);
    g.drawRoundedRect(-36, -36, 72, 72, 16);
    g.endFill();
    g.lineStyle(0);
    g.beginFill(0xfff4a8, 0.55);
    g.drawRoundedRect(-30, -30, 44, 26, 10);
    g.endFill();
  }

  private static drawHouseIcon(g: PIXI.Graphics): void {
    g.clear();
    g.lineStyle(3.2, COLOR_GOLD_DARK, 1);
    g.beginFill(0xfff6dd);
    g.moveTo(0, -14);
    g.lineTo(-16, 2);
    g.lineTo(16, 2);
    g.closePath();
    g.endFill();
    g.beginFill(0xfff0c8);
    g.drawRoundedRect(-12, 2, 24, 16, 3);
    g.endFill();
    g.lineStyle(2.5, COLOR_GOLD_DARK, 1);
    g.beginFill(0xd4a574);
    g.drawRoundedRect(-3, 8, 6, 10, 1);
    g.endFill();
  }

  private static drawShareIcon(g: PIXI.Graphics): void {
    g.clear();
    g.lineStyle(3, COLOR_GOLD_DARK, 1);
    g.beginFill(0xfff6dd);
    g.drawRoundedRect(-10, -10, 20, 16, 3);
    g.endFill();
    g.lineStyle(3, COLOR_GOLD_DARK, 1);
    g.beginFill(0xffd24a);
    g.moveTo(6, -2);
    g.lineTo(16, -2);
    g.lineTo(12, -10);
    g.closePath();
    g.endFill();
    /** Pixi v7 Graphics 无 stroke()，线段需在 lineStyle 下用 moveTo/lineTo 直接描出 */
    g.lineStyle(2.8, COLOR_GOLD_DARK, 1);
    g.moveTo(-4, -8);
    g.lineTo(-14, -8);
    g.lineTo(-14, 2);
    g.moveTo(4, 8);
    g.lineTo(14, 8);
    g.lineTo(14, -2);
  }

  private redrawSparkles(): void {
    if (this.usePanelSpriteForCurrentShow && this.panelSprite.visible) {
      this.titleRoot.visible = false;
      return;
    }
    this.titleRoot.visible = true;
    const s = this.sparkleLayer;
    s.clear();
    const diamond = (x: number, y: number, r: number, a: number) => {
      s.lineStyle(0);
      s.beginFill(0xfff6c6, a);
      s.drawPolygon([x, y - r, x + r * 0.55, y, x, y + r, x - r * 0.55, y]);
      s.endFill();
    };
    diamond(-148, -8, 10, 0.95);
    diamond(138, 6, 8, 0.88);
    diamond(-118, 14, 6, 0.72);
    diamond(122, -14, 7, 0.78);
    s.lineStyle(0);
    s.beginFill(0xffffff, 0.5);
    s.drawCircle(-162, 4, 2.5);
    s.drawCircle(154, -6, 2);
    s.endFill();
  }

  private redrawPanelSize(pw: number, ph: number): void {
    this.panelW = pw;
    this.panelH = ph;

    this.panelShadow.clear();
    this.panelBody.clear();
    this.panelInner.clear();
    this.panelSprite.renderable = this.usePanelSpriteForCurrentShow;

    if (
      this.usePanelSpriteForCurrentShow &&
      this.panelSprite.visible &&
      this.panelSprite.texture.width > 0 &&
      this.panelSprite.texture.height > 0
    ) {
      this.panelSprite.position.set(pw / 2, ph / 2);
      this.panelSprite.width = pw;
      this.panelSprite.height = ph;
      this.panelBody.visible = false;
      this.panelInner.visible = false;
    } else {
      this.panelBody.visible = true;
      this.panelInner.visible = true;
      this.panelShadow.beginFill(0x1a0f08, 0.45);
      this.panelShadow.drawRoundedRect(10, 14, pw, ph, 28);
      this.panelShadow.endFill();

      this.panelBody.lineStyle(5, COLOR_GOLD_LINE, 1);
      this.panelBody.beginFill(COLOR_CREAM);
      this.panelBody.drawRoundedRect(0, 0, pw, ph, 26);
      this.panelBody.endFill();

      const inset = 10;
      this.panelInner.lineStyle(2, 0xffffff, 0.55);
      this.panelInner.beginFill(COLOR_CREAM_DEEP, 0.35);
      this.panelInner.drawRoundedRect(inset, inset, pw - inset * 2, ph - inset * 2, 18);
      this.panelInner.endFill();
    }

    const nextBg = this.nextBtn.getChildAt(0) as PIXI.Graphics;
    nextBg.clear();
    if (this.nextSprite.visible && this.nextSprite.texture.width > 0 && this.nextSprite.texture.height > 0) {
      this.nextSprite.width = 212;
      this.nextSprite.height = 72;
      this.nextLabel.visible = false;
      this.nextSub.visible = false;
      this.nextBtn.hitArea = new PIXI.Rectangle(-106, -36, 212, 72);
    } else {
      this.nextLabel.visible = true;
      this.nextSub.visible = true;
      nextBg.beginFill(COLOR_BLUE_DEEP);
      nextBg.drawRoundedRect(-128, -36, 256, 72, 36);
      nextBg.endFill();
      nextBg.lineStyle(4, 0xffffff, 0.35);
      nextBg.drawRoundedRect(-124, -32, 248, 64, 32);
      nextBg.lineStyle(0);
      nextBg.beginFill(COLOR_BLUE);
      nextBg.drawRoundedRect(-120, -28, 240, 56, 28);
      nextBg.endFill();
    }

    const applySideSkin = (btn: PIXI.Container, sprite: PIXI.Sprite) => {
      if (!sprite.visible || sprite.texture.width <= 0 || sprite.texture.height <= 0) {
        return;
      }
      sprite.width = 66;
      sprite.height = 66;
      btn.getChildAt(0).visible = false;
      btn.getChildAt(1).visible = false;
      btn.hitArea = new PIXI.Rectangle(-38, -38, 76, 76);
    };
    this.homeActionBg.visible = false;
    this.homeIconHost.visible = false;
    this.homeBtn.getChildAt(0).visible = false;
    this.homeBtn.getChildAt(1).visible = false;
    this.redrawHomeWideButton();
    applySideSkin(this.shareBtn, this.shareActionBg);
  }

  private redrawRewardParchment(rw: number, rh: number): void {
    const g = this.rewardParchment;
    g.clear();
    g.lineStyle(3, 0x9a7348, 0.85);
    g.beginFill(0xf2dfbd);
    g.drawRoundedRect(0, 0, rw, rh, 14);
    g.endFill();
    g.lineStyle(2, 0xfff2d6, 0.9);
    g.drawRoundedRect(4, 4, rw - 8, rh - 8, 10);
    g.lineStyle(0);
    g.beginFill(0xe8d2a8, 0.45);
    g.drawRect(10, rh - 16, rw - 20, 6);
    g.endFill();
  }

  private mountAllClearTitle(): void {
    const tex = this.allClearTitleTexture;
    if (tex && tex.width > 0 && tex.height > 0) {
      this.allClearTitleSprite.texture = tex;
      const maxW = Math.min(660, this.screenW * 0.92);
      const maxH = 270;
      const scale = Math.min(maxW / tex.width, maxH / tex.height);
      this.allClearTitleSprite.scale.set(scale);
      this.allClearTitleSprite.visible = true;
      this.allClearFallbackTitle.visible = false;
      return;
    }
    this.allClearTitleSprite.visible = false;
    this.allClearFallbackTitle.visible = true;
  }

  private redrawAllClearShareButton(): void {
    this.allClearShareBg.clear();
    const tex = this.allClearShareButtonTexture;
    const hasTexture = !!tex && tex.width > 0 && tex.height > 0;
    this.allClearShareSprite.visible = hasTexture;
    this.allClearShareLabel.visible = !hasTexture;
    if (hasTexture && tex) {
      this.allClearShareSprite.texture = tex;
      const targetW = 260;
      this.allClearShareSprite.scale.set(targetW / tex.width);
      this.allClearShareBtn.hitArea = new PIXI.Rectangle(-130, -54, 260, 108);
      return;
    }

    const g = this.allClearShareBg;
    g.beginFill(0x2e2018, 0.28);
    g.drawRoundedRect(-132, -38, 264, 76, 22);
    g.endFill();
    g.lineStyle(5, 0x6b4b42, 1);
    g.beginFill(0xc9f6a6);
    g.drawRoundedRect(-136, -44, 272, 78, 20);
    g.endFill();
    g.lineStyle(2, 0xffffff, 0.55);
    g.beginFill(0xe3ffc7, 0.7);
    g.drawRoundedRect(-124, -36, 248, 42, 16);
    g.endFill();
    this.allClearShareBtn.hitArea = new PIXI.Rectangle(-136, -44, 272, 78);
  }

  private showAllClear(options: BowlLevelClearOverlayOptions): void {
    const w = this.screenW;
    const h = this.screenH;

    this.panelRoot.visible = false;
    this.titleRoot.visible = false;
    this.gridRoot.visible = false;
    this.rewardRoot.visible = false;
    this.passRateRoot.visible = false;
    this.nextBtn.visible = false;
    this.nextBtn.eventMode = 'none';
    this.shareBtn.visible = false;
    this.shareBtn.eventMode = 'none';
    this.shareHint.visible = false;
    this.homeHint.visible = false;
    this.allClearRoot.visible = true;

    this.mountAllClearTitle();
    this.redrawAllClearShareButton();
    this.homeActionBg.visible = false;
    this.homeIconHost.visible = false;
    this.homeBtn.getChildAt(0).visible = false;
    this.homeBtn.getChildAt(1).visible = false;
    this.redrawHomeWideButton();

    this.allClearRoot.position.set(w / 2, 0);
    this.allClearTitleSprite.position.set(0, Math.round(h * 0.25));
    this.allClearFallbackTitle.position.set(0, Math.round(h * 0.25));
    const rewardBonus = options.coinReward?.totalCoins ?? 0;
    this.allClearSubtitle.text =
      rewardBonus > 0
        ? `40关全清达成！本关获得 +${rewardBonus} 金币\n「大师巡回赛」现已解锁，挑战无限词条赢重赏`
        : '40关全清达成！「大师巡回赛」现已解锁';
    this.allClearSubtitle.position.set(0, Math.round(h * 0.47));
    const shareBtnY = Math.round(h * 0.61);
    const actionBtnY = Math.round(h * 0.73);
    this.allClearShareBtn.position.set(0, shareBtnY);

    const nextBg = this.nextBtn.getChildAt(0) as PIXI.Graphics;
    nextBg.clear();
    if (this.nextSprite.visible && this.nextSprite.texture.width > 0 && this.nextSprite.texture.height > 0) {
      this.nextSprite.width = 212;
      this.nextSprite.height = 72;
      this.nextLabel.visible = false;
      this.nextSub.visible = false;
      this.nextBtn.hitArea = new PIXI.Rectangle(-106, -36, 212, 72);
    } else {
      this.nextLabel.visible = true;
      this.nextSub.visible = true;
      this.nextLabel.text = '开启大师赛';
      this.nextSub.text = '无限词条挑战';
      this.nextLabel.position.set(0, -18);
      this.nextSub.position.set(0, 10);
      nextBg.beginFill(COLOR_BLUE_DEEP);
      nextBg.drawRoundedRect(-106, -36, 212, 72, 36);
      nextBg.endFill();
      nextBg.lineStyle(4, 0xffffff, 0.35);
      nextBg.drawRoundedRect(-102, -32, 204, 64, 32);
      nextBg.lineStyle(0);
      nextBg.beginFill(COLOR_BLUE);
      nextBg.drawRoundedRect(-98, -28, 196, 56, 28);
      nextBg.endFill();
      this.nextBtn.hitArea = new PIXI.Rectangle(-106, -36, 212, 72);
    }

    this.homeBtn.position.set(w / 2 - 116, actionBtnY);
    this.homeBtn.visible = true;
    this.homeBtn.eventMode = 'static';
    this.nextBtn.position.set(w / 2 + 116, actionBtnY);
    this.nextBtn.visible = true;
    this.nextBtn.eventMode = 'static';

    this.onHome = options.onHome;
    this.onNextLevel = options.onNextLevel;
    this.onShare = options.onShare;
    this.visible = true;
  }

  show(options: BowlLevelClearOverlayOptions): void {
    this.onHome = options.onHome;
    this.onNextLevel = options.onNextLevel;
    this.onShare = options.onShare;

    const w = this.screenW;
    const h = this.screenH;

    if (options.isAllClear) {
      this.showAllClear(options);
      return;
    }

    this.panelRoot.visible = true;
    this.gridRoot.visible = true;
    this.allClearRoot.visible = false;

    const ids = options.newFruitIds;
    const skinUnlocks = options.newSkinUnlocks ?? [];
    const masterInfo = options.masterClearInfo ?? null;
    const isAllClear = !!options.isAllClear;
    const unlockCount = ids.length + skinUnlocks.length;
    this.usePanelSpriteForCurrentShow = !isAllClear;
    const hasPanelSkin =
      this.usePanelSpriteForCurrentShow && this.panelSprite.visible && this.panelSprite.texture.width > 0;
    const panelMaxW = Math.min(hasPanelSkin ? 540 : 520, Math.floor(w * 0.88));
    const innerW = panelMaxW - (hasPanelSkin ? 72 : 40);

    const gridGap = hasPanelSkin ? 10 : 12;
    let rows: number;
    if (isAllClear) {
      rows = 2;
    } else if (unlockCount === 0) {
      rows = 1;
    } else {
      rows = Math.ceil(unlockCount / COLS);
    }

    const cellW = Math.floor((innerW - gridGap * (COLS - 1)) / COLS);
    const iconBoxH = Math.round(cellW * 0.78);
    const labelH = 26;
    const cellH = iconBoxH + labelH;
    const gridH = rows * cellH + (rows > 0 ? (rows - 1) * 10 : 0);
    const emptyOrMasterBoxH = masterInfo ? 146 : 48;

    const headerH = hasPanelSkin ? 0 : 52;
    const topPad = hasPanelSkin ? 148 : 56;
    const gridTopGap = hasPanelSkin ? 8 : 12;
    const hasPassRate = !!options.passRate;
    const coinReward = !isAllClear && (options.coinReward?.totalCoins ?? 0) > 0 ? options.coinReward! : null;
    const rewardBarH = coinReward ? 56 : 0;
    /** 面板内：解锁网格底边距「下一关」按钮可视顶部的留白 */
    const footerH = 176 + (hasPassRate ? 104 : 0) + (coinReward ? 68 : 0);
    const bottomPad = 28;

    const contentDrivenH =
      topPad +
      headerH +
      gridTopGap +
      (isAllClear ? 160 : unlockCount === 0 ? emptyOrMasterBoxH : gridH) +
      footerH +
      bottomPad;
    const ph = hasPanelSkin
      ? Math.min(Math.floor(h * 0.86), Math.max(contentDrivenH, Math.round(panelMaxW * (994 / 832))))
      : contentDrivenH;

    const pw = panelMaxW;
    this.panelX = Math.round((w - pw) / 2);
    this.panelY = Math.round(h * 0.46 - ph / 2);

    this.panelRoot.position.set(this.panelX, this.panelY);
    this.redrawPanelSize(pw, ph);
    this.redrawSparkles();

    this.titleRoot.position.set(w / 2, this.panelY + topPad + 8);
    this.titleText.text = isAllClear
      ? '全部通关'
      : masterInfo
        ? '大师巡回突破'
        : skinUnlocks.length > 0 || hasPanelSkin
          ? '解锁新内容'
          : '解锁新食材';

    this.gridRoot.position.set(this.panelX + (hasPanelSkin ? 46 : 20), this.panelY + topPad + headerH + gridTopGap + (hasPanelSkin ? 28 : 0));

    this.nextLabel.text = masterInfo ? '下一战' : options.isLastLevel ? '再来一次' : '下一关';
    this.nextSub.text = masterInfo ? `第${masterInfo.nextStage}战·${masterInfo.nextAffixName}` : options.isLastLevel ? '重温本关' : '继续闯关';
    this.mountActionIconSprites();

    this.renderCoinRewardBanner(coinReward, masterInfo?.affixBonusCoins ?? 0);
    this.renderPassRate(isAllClear ? null : options.passRate ?? null);

    const footY = this.panelY + ph - (hasPanelSkin ? 78 : bottomPad + 40);
    this.homeBtn.position.set(w / 2 - 112, footY);
    this.nextBtn.position.set(w / 2 + 112, footY);
    if (isAllClear) {
      this.homeBtn.position.set(w / 2, footY);
      this.nextBtn.visible = false;
      this.nextBtn.eventMode = 'none';
    } else {
      this.nextBtn.visible = true;
      this.nextBtn.eventMode = 'static';
    }
    this.shareBtn.visible = false;
    this.shareBtn.eventMode = 'none';
    this.shareHint.visible = false;

    this.homeHint.visible = false;
    this.homeHint.position.set(this.homeBtn.x, this.homeBtn.y + 21);
    this.shareHint.position.set(this.shareBtn.x, this.shareBtn.y + 21);
    const gridBottomY = this.gridRoot.y + (isAllClear ? 160 : unlockCount === 0 ? emptyOrMasterBoxH : gridH);
    const nextButtonTopY = footY - 38;
    const passRateCardH = hasPassRate ? 92 : 0;
    const totalMidContentH =
      rewardBarH + (coinReward && hasPassRate ? 12 : 0) + passRateCardH;
    const startMidY = gridBottomY + Math.max(12, Math.round((nextButtonTopY - gridBottomY - totalMidContentH) / 2));
    if (coinReward) {
      this.rewardRoot.position.set(w / 2, startMidY);
      this.passRateRoot.position.set(w / 2, startMidY + rewardBarH + 12);
    } else {
      this.passRateRoot.position.set(w / 2, startMidY);
    }

    this.nextLabel.position.set(0, -18);
    this.nextSub.position.set(0, 10);

    this.gridRoot.removeChildren();

    if (isAllClear) {
      const empty = new PIXI.Text('恭喜通关全部关卡！\n更多水果关卡正在准备中\n敬请期待后续更新', {
        fontSize: 23,
        fill: 0x7a5c4e,
        fontWeight: '800',
        align: 'center',
        lineHeight: 36,
      });
      empty.resolution = 2;
      empty.position.set(innerW / 2 - empty.width / 2, 18);
      this.gridRoot.addChild(empty);
    } else if (unlockCount === 0 && masterInfo) {
      const card = new PIXI.Graphics();
      card.beginFill(0xfff4d6, 0.96);
      card.lineStyle(3, 0xe4a53d, 0.95);
      card.drawRoundedRect(0, 0, innerW, 138, 18);
      card.endFill();
      this.gridRoot.addChild(card);

      const head = new PIXI.Text(
        `大师第 ${masterInfo.clearedStage} 战「${masterInfo.clearedAffixName}」突破！`,
        {
          fontSize: 21,
          fill: 0x8b4012,
          fontWeight: '900',
        },
      );
      head.anchor.set(0.5, 0);
      head.resolution = 2;
      if (head.width > innerW - 24) {
        head.scale.set((innerW - 24) / head.width);
      }
      head.position.set(innerW / 2, 18);
      this.gridRoot.addChild(head);

      const nextHead = new PIXI.Text(
        `下战预告：第 ${masterInfo.nextStage} 战 · ${masterInfo.nextAffixName}`,
        {
          fontSize: 18,
          fill: 0xd46214,
          fontWeight: '900',
        },
      );
      nextHead.anchor.set(0.5, 0);
      nextHead.resolution = 2;
      nextHead.position.set(innerW / 2, 62);
      this.gridRoot.addChild(nextHead);

      const nextDesc = new PIXI.Text(masterInfo.nextAffixDesc, {
        fontSize: 16,
        fill: 0x7c5332,
        fontWeight: '700',
      });
      nextDesc.anchor.set(0.5, 0);
      nextDesc.resolution = 2;
      nextDesc.position.set(innerW / 2, 96);
      this.gridRoot.addChild(nextDesc);
    } else if (unlockCount === 0) {
      const empty = new PIXI.Text('本关无新内容', {
        fontSize: 20,
        fill: 0x7a5c4e,
        fontWeight: '700',
      });
      empty.position.set(innerW / 2 - empty.width / 2, 8);
      this.gridRoot.addChild(empty);
    } else {
      const entries: Array<
        | { type: 'fruit'; id: FruitId; label: string; textureKey: string }
        | { type: 'skin'; kind: BowlSkinUnlock['kind']; skinKey: string; label: string; textureKey: string }
      > = [
        ...ids.map((id) => ({
          type: 'fruit' as const,
          id,
          label: FRUIT_MAP[id]?.label ?? id,
          textureKey: id,
        })),
        ...skinUnlocks.map((unlock) => ({
          type: 'skin' as const,
          kind: unlock.kind,
          skinKey: unlock.key,
          label: unlock.label,
          textureKey: unlock.textureKey,
        })),
      ];

      const cardTileTex = getStorybookModalV2Tex('cardNormal');
      entries.forEach((entry, i) => {
        const row = Math.floor(i / COLS);
        const ci = i % COLS;
        const card = new PIXI.Container();
        card.position.set(ci * (cellW + gridGap), row * (cellH + 10));

        if (cardTileTex) {
          const tileSp = new PIXI.Sprite(cardTileTex);
          tileSp.anchor.set(0.5);
          tileSp.width = cellW;
          tileSp.height = iconBoxH;
          tileSp.position.set(cellW / 2, iconBoxH / 2);
          card.addChild(tileSp);
        } else {
          const bg = new PIXI.Graphics();
          bg.lineStyle(3, 0xdcb98a, 1);
          bg.beginFill(0xfffaf0);
          bg.drawRoundedRect(0, 0, cellW, iconBoxH, 14);
          bg.endFill();
          card.addChild(bg);
        }

        const tex = TextureCache.get(entry.textureKey);
        if (entry.type === 'skin') {
          const maxS = Math.min(cellW, iconBoxH) * 0.78;
          const preview = createBowlSkinPreviewNode(
            entry.kind === 'soup' ? 'soup' : 'rim',
            tex,
            maxS,
            entry.skinKey,
          );
          preview.position.set(cellW / 2, iconBoxH / 2 + 2);
          card.addChild(preview);

          const tagBadge = createStorybookRibbonBadge(entry.kind === 'soup' ? '汤底' : '新碗', 64, 24, 12);
          tagBadge.position.set(34, 14);
          card.addChild(tagBadge);
        } else if (tex) {
          const sp = new PIXI.Sprite(tex);
          sp.anchor.set(0.5);
          const maxS = Math.min(cellW, iconBoxH) * 0.68;
          if (tex.width >= tex.height) {
            sp.width = maxS;
            sp.height = (tex.height / tex.width) * maxS;
          } else {
            sp.height = maxS;
            sp.width = (tex.width / tex.height) * maxS;
          }
          sp.position.set(cellW / 2, iconBoxH / 2 - 2);
          card.addChild(sp);
        }

        const lab = new PIXI.Text(entry.label, {
          fontFamily: STORYBOOK_FONT_FAMILY,
          fontSize: 16,
          fill: 0x5a2e20,
          fontWeight: '900',
        });
        lab.anchor.set(0.5, 0);
        lab.resolution = 2;
        if (lab.width > cellW + 4) {
          lab.scale.set((cellW + 4) / lab.width);
        }
        lab.position.set(cellW / 2, iconBoxH + 5);
        card.addChild(lab);

        this.gridRoot.addChild(card);
      });
    }

    this.visible = true;
  }

  private renderCoinRewardBanner(coinReward: BowlClearCoinRewardBreakdown | null, affixBonusCoins = 0): void {
    this.rewardRoot.removeChildren();
    if (!coinReward || coinReward.totalCoins <= 0) {
      this.rewardRoot.visible = false;
      return;
    }
    this.rewardRoot.visible = true;
    const barW = 408;
    const barH = 58;
    const stripTex = getStorybookModalV2Tex('questStrip');
    if (stripTex) {
      const sp = new PIXI.Sprite(stripTex);
      sp.anchor.set(0.5);
      sp.width = barW;
      sp.height = barH;
      sp.position.set(0, barH / 2);
      this.rewardRoot.addChild(sp);
    } else {
      const bg = new PIXI.Graphics();
      bg.lineStyle(3, 0xe8a838, 0.95);
      bg.beginFill(0xfff6dc, 0.98);
      bg.drawRoundedRect(-barW / 2, 0, barW, barH, 27);
      bg.endFill();
      this.rewardRoot.addChild(bg);
    }

    const tagLabel = affixBonusCoins > 0 ? `大师赏金` : coinReward.isFirstClear ? '首通赏金' : '通关奖励';
    const affixNote = affixBonusCoins > 0 ? ` · 词条+${affixBonusCoins}` : '';
    const streakNote =
      coinReward.streakBonusCoins > 0
        ? ` · ${coinReward.clearStreak}连胜+${coinReward.streakBonusCoins}`
        : '';
    const leftText = new PIXI.Text(`${tagLabel}${affixNote}${streakNote}`, {
      fontSize: 17,
      fill: 0x8b4c16,
      fontWeight: '800',
    });
    leftText.anchor.set(0, 0.5);
    leftText.position.set(-barW / 2 + 22, barH / 2);
    this.rewardRoot.addChild(leftText);

    const amountText = new PIXI.Text(`+${coinReward.totalCoins}`, {
      fontSize: 28,
      fill: 0xd96b12,
      fontWeight: '900',
      stroke: 0xffffff,
      strokeThickness: 3,
      lineJoin: 'round',
    });
    amountText.anchor.set(1, 0.5);
    amountText.position.set(barW / 2 - 22, barH / 2);
    this.rewardRoot.addChild(amountText);

    const coinIcon = createCoinIcon(16);
    coinIcon.position.set(barW / 2 - 28 - amountText.width - 14, barH / 2);
    this.rewardRoot.addChild(coinIcon);
  }

  private renderPassRate(passRate: BowlLevelClearPassRate | null): void {
    if (!passRate) {
      this.passRateRoot.visible = false;
      return;
    }

    this.passRateRoot.visible = true;
    this.passRateBg.clear();
    const oldStrip = this.passRateRoot.getChildByName('passRateStripSprite');
    if (oldStrip) this.passRateRoot.removeChild(oldStrip);

    const stripTex = getStorybookModalV2Tex('questStrip');
    if (stripTex) {
      const sp = new PIXI.Sprite(stripTex);
      sp.name = 'passRateStripSprite';
      sp.anchor.set(0.5);
      sp.width = 408;
      sp.height = 90;
      sp.position.set(0, 45);
      this.passRateRoot.addChildAt(sp, 0);
    } else {
      this.passRateBg.lineStyle(3, 0xe5b86c, 0.9);
      this.passRateBg.beginFill(0xfff1d5, 0.96);
      this.passRateBg.drawRoundedRect(-198, 0, 396, 86, 20);
      this.passRateBg.endFill();
    }

    const isRareClear = passRate.clear_users < 10;
    if (isRareClear) {
      this.passRateMain.text = '稀有通关达成';
      this.passRateDetail.text = '近30天通关玩家少于10位';
      return;
    }

    const percent = Math.max(0, Math.min(100, Math.round(passRate.pass_rate * 100)));
    this.passRateMain.text = `通关率 ${percent}%`;
    this.passRateDetail.text = `${passRate.clear_users.toLocaleString()}位玩家通关，你也是其中一位`;
  }

  hide(): void {
    this.visible = false;
  }
}
