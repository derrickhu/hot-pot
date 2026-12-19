import * as PIXI from 'pixi.js';
import { AudioManager } from '@/core/AudioManager';
import { Game } from '@/core/Game';
import { PersistService } from '@/core/PersistService';
import type { Scene } from '@/core/SceneManager';
import { SceneManager } from '@/core/SceneManager';
import { BOWL_BADGES, type BowlBadgeDef } from '@/config/bowlBadges';
import {
  BOWL_RIM_ASSETS,
  BOWL_RIM_UNLOCKS,
  BOWL_SOUP_ASSETS,
  BOWL_SOUP_UNLOCKS,
  GACHA_BOWL_RIM_UNLOCKS,
  GACHA_BOWL_SOUP_UNLOCKS,
  type BowlRimKey,
  type BowlSoupKey,
} from '@/config/bowlSkins';
import {
  COSMETIC_CATALOG,
  SHOPKEEPER_MASCOT_CATALOG,
  type BearHatSkinId,
  type FruitBladeSkinId,
  type ShopkeeperSkinId,
} from '@/config/cosmetics';
import { DAILY_LIMITED_LEVELS } from '@/config/dailyLimitedLevels';
import { getCatalogSlots, type CatalogSlot } from '@/config/fruitCatalog';
import { getMaxUnlockedBowlBadgeLevelNumber } from '@/game/BowlProgress';
import {
  getEquippedBowlRimKey,
  getEquippedBowlSoupKey,
  isBowlRimUnlocked,
  isBowlSoupUnlocked,
  toggleEquippedBowlRimKey,
  toggleEquippedBowlSoupKey,
} from '@/game/BowlSkinState';
import {
  CATALOG_MILESTONE_STEP,
  claimNextCatalogMilestone,
  getCatalogMilestoneSummary,
} from '@/game/CatalogRewardState';
import {
  getCosmeticProgress,
  getEquippedBearHatId,
  getEquippedFruitBladeId,
  getEquippedShopkeeperId,
  isCosmeticOwned,
  isShopkeeperOwned,
  setEquippedShopkeeperId,
  toggleEquippedBearHatId,
  toggleEquippedFruitBladeId,
} from '@/game/CosmeticCollectionState';
import { mountBowlBadgeIcon } from '@/gameobjects/BowlBadgeIcon';
import {
  CoinBar,
  COIN_ICON_TEXTURE_KEY,
  COIN_ICON_TEXTURE_PATH,
  createCoinIcon,
} from '@/gameobjects/CoinBar';
import { createBowlSkinPreviewNode } from '@/utils/bowlSkinPreview';
import { gameTopBarY, GAME_TOP_BAR_BACK_X } from '@/utils/gameTopBarLayout';
import { tryShowGentleInterstitial } from '@/utils/interstitialAd';
import { spawnFlyingCoinsToTarget } from '@/utils/JuicyVfxKit';
import {
  loadBowlBadgesSubpackage,
  loadBowlCoreSubpackage,
  loadBowlSubpackage,
  loadCatalogAssetsSubpackage,
  loadDailyRecipesSubpackage,
  loadGachaAssetsSubpackage,
} from '@/utils/loadBowlSubpackage';
import {
  createFullBleedDim,
  createStorybookPillSurface,
  getStorybookModalV2Tex,
  preloadStorybookModalBoardsV2,
} from '@/utils/storybookModalBoards';
import { attachStorybookPressScale, STORYBOOK_FONT_FAMILY } from '@/utils/storybookUiKit';
import { TextureCache } from '@/utils/TextureCache';

type CatalogTab = 'fruit' | 'badge' | 'skin' | 'drink';
type SkinSubCategory = 'shopkeeper' | 'hat' | 'blade' | 'rim' | 'soup';

interface BadgeCatalogSlot {
  badge: BowlBadgeDef;
  textureKey: string;
  unlocked: boolean;
}

interface DailyLimitedRewardState {
  claimedRecipeDateByTheme?: Record<string, string>;
}

interface DrinkRecipeCatalogSlot {
  themeId: string;
  title: string;
  subtitle: string;
  textureKey: string;
  asset: string;
  unlocked: boolean;
}

interface SkinWardrobeEntry {
  kind: SkinSubCategory;
  key: string;
  cosmeticId?: string;
  label: string;
  levelNumber: number;
  isGachaExclusive?: boolean;
  textureKey: string;
  assetPath: string;
  unlocked: boolean;
  equipped: boolean;
}

interface SkinCardView {
  entry: SkinWardrobeEntry;
  cell: PIXI.Container;
  bgRoot: PIXI.Container;
  artRoot: PIXI.Container;
  statusRoot: PIXI.Container;
  cellW: number;
  cardH: number;
  iconCenterY: number;
  iconMaxSide: number;
  pillY: number;
}

interface HydrateJob {
  y: number;
  textureKey: string;
  assetCandidates: readonly string[];
  onLoaded: (tex: PIXI.Texture) => void;
}

const BACK_BTN_KEY = 'gameplay_back_button';
const BACK_BTN_PATH = 'assets/images/gameplay_back_button.png';
const HOME_BG_KEY = '__home_bg';
const HOME_BG_PATH = 'assets/images/home_bg_summer.jpg';
const DAILY_LIMITED_REWARD_STATE_KEY = 'hot_pot_daily_limited_reward_v1';

const TAB_ITEMS: ReadonlyArray<{ tab: CatalogTab; label: string }> = [
  { tab: 'fruit', label: '水果' },
  { tab: 'badge', label: '徽章' },
  { tab: 'skin', label: '换装' },
  { tab: 'drink', label: '冰饮' },
];

const SKIN_SUB_TABS: ReadonlyArray<{ kind: SkinSubCategory; label: string }> = [
  { kind: 'shopkeeper', label: '店长' },
  { kind: 'hat', label: '头饰' },
  { kind: 'blade', label: '刀光' },
  { kind: 'rim', label: '甜碗' },
  { kind: 'soup', label: '汤底' },
];

const GRID_PAD_X = 24;
const GRID_GAP = 14;
const GRID_COLS = 3;
const ROW_GAP_Y = 16;
const GRID_CULL_PAD = 80;
const HYDRATE_BATCH_SIZE = 6;
const DRAG_START_THRESHOLD = 10;

function destroyContainerChildren(container: PIXI.Container): void {
  const children = container.removeChildren();
  for (const child of children) {
    if (!child.destroyed) {
      child.destroy({ children: true });
    }
  }
}

let nextCatalogInitialTab: CatalogTab | null = null;

export function setNextCatalogInitialTab(tab: CatalogTab): void {
  nextCatalogInitialTab = tab;
}

/**
 * 现代手绘果坊图鉴（水果 / 徽章 / 换装 / 冰饮）：
 * - 全游戏统一亮蓝返回钮 + 极简黑色半透明金币栏 + 等比 9-Slice 果冻标签页 + 轻量集齐进度条；
 * - 换装页按「店长 / 头饰 / 刀光 / 甜碗 / 汤底」清晰分栏 + 原地刷新装备状态（零整表重建卡顿）；
 * - 原生触摸通道（wx.onTouchStart/Move/End）+ 帧同步惯性滚动 + 拖拽/点击精准分离，
 *   彻底解决点击卡片吞掉下滑手势以及全量同步解码导致的卡顿问题。
 */
export class CatalogScene implements Scene {
  readonly name = 'catalog';
  readonly container = new PIXI.Container();

  private readonly bgLayer = new PIXI.Container();
  private readonly headerRoot = new PIXI.Container();
  private readonly backBtnWrap = new PIXI.Container();
  private readonly backBtnSprite = new PIXI.Sprite(PIXI.Texture.EMPTY);
  private readonly coinBar = new CoinBar();
  private readonly titleText: PIXI.Text;

  private readonly tabsRoot = new PIXI.Container();
  private readonly milestoneRoot = new PIXI.Container();
  private readonly subTabsRoot = new PIXI.Container();

  private readonly gridRoot = new PIXI.Container();
  private readonly gridMask = new PIXI.Graphics();
  private readonly scrollBarGfx = new PIXI.Graphics();

  private activeTab: CatalogTab = 'fruit';
  private activeSkinSub: SkinSubCategory = 'shopkeeper';
  private active = false;
  private hydrateGen = 0;

  // 动态布局锚点
  private headerY = 64;
  private tabsY = 128;
  private milestoneY = 186;
  private subTabsY = 236;
  private gridTop = 224;
  private gridBottom = 1280;

  // 帧同步 + 惯性动量滚动状态
  private scrollY = 0;
  private maxScrollY = 0;
  private dragging = false;
  private dragMoved = false;
  private dragStartY = 0;
  private dragStartScrollY = 0;
  private pendingDragY: number | null = null;
  private lastSampleY = 0;
  private lastSampleMs = 0;
  private scrollVelocity = 0;
  private lastDragEndMs = 0;
  private scrollBarAlpha = 0;
  private nativeTouchInstalled = false;

  private readonly gridCells: Array<{ container: PIXI.Container; y: number; h: number }> = [];
  private readonly skinCardViews: SkinCardView[] = [];
  private readonly loadedContentTextureKeys = new Set<string>();
  private recipePreview: PIXI.Container | null = null;

  constructor() {
    this.titleText = new PIXI.Text('图鉴', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 32,
      fill: 0xffe970,
      fontWeight: '900',
      stroke: 0x5c2b10,
      strokeThickness: 7,
      lineJoin: 'round',
      letterSpacing: 4,
      dropShadow: true,
      dropShadowColor: 0x45200b,
      dropShadowAlpha: 0.34,
      dropShadowDistance: 2.5,
    });
    this.titleText.anchor.set(0.5);
    this.titleText.resolution = 2;

    this.container.eventMode = 'static';
    this.container.hitArea = new PIXI.Rectangle(0, 0, Game.logicWidth, Game.logicHeight);

    this.buildStaticChrome();
    this.installScrollHandlers();

    this.container.addChild(
      this.bgLayer,
      this.gridMask,
      this.gridRoot,
      this.scrollBarGfx,
      this.headerRoot,
      this.tabsRoot,
      this.milestoneRoot,
      this.subTabsRoot,
    );
    this.gridRoot.mask = this.gridMask;
    this.gridRoot.eventMode = 'passive';
    this.scrollBarGfx.eventMode = 'none';
  }

  onEnter(): void {
    this.active = true;
    this.scrollVelocity = 0;
    this.dragging = false;
    this.dragMoved = false;
    this.pendingDragY = null;

    if (nextCatalogInitialTab) {
      this.activeTab = nextCatalogInitialTab;
      nextCatalogInitialTab = null;
      this.scrollY = 0;
    }

    this.computeLayout();
    this.drawBackdrop();
    this.layoutHeader();
    this.renderTabs();
    this.renderMilestoneBar();
    this.renderSubTabs();
    this.updateGridViewportMask();
    this.coinBar.refresh();

    // 先按现有缓存瞬时渲染，再异步补齐贴图，杜绝进页白屏或卡顿
    void this.loadBaseChromeAndBuild();
  }

  onExit(): void {
    this.active = false;
    this.hydrateGen += 1;
    this.dragging = false;
    this.dragMoved = false;
    this.pendingDragY = null;
    this.scrollVelocity = 0;
    this.destroyRecipePreview();
    destroyContainerChildren(this.gridRoot);
    this.gridCells.length = 0;
    this.skinCardViews.length = 0;
    TextureCache.unloadMany(this.loadedContentTextureKeys);
    this.loadedContentTextureKeys.clear();
  }

  update(dt: number): void {
    if (!this.active) return;
    const clampedDt = Math.min(0.05, Math.max(0.001, dt));

    // 1. 帧同步提交拖拽位移（60/120Hz 触控每帧只计算一次，丝滑不掉帧）
    if (this.dragging && this.pendingDragY !== null) {
      const curY = this.pendingDragY;
      this.pendingDragY = null;
      const dy = curY - this.dragStartY;
      if (Math.abs(dy) >= DRAG_START_THRESHOLD) {
        this.dragMoved = true;
      }
      if (this.dragMoved) {
        const now = performance.now();
        const dtMs = Math.max(8, now - this.lastSampleMs);
        const instantVel = -((curY - this.lastSampleY) / (dtMs / 1000));
        this.scrollVelocity = this.scrollVelocity * 0.45 + instantVel * 0.55;
        this.lastSampleY = curY;
        this.lastSampleMs = now;
        this.setScrollY(this.dragStartScrollY - dy);
        this.scrollBarAlpha = 0.85;
      }
    } else if (!this.dragging && Math.abs(this.scrollVelocity) > 8) {
      // 2. 抬手惯性滑行（原生 App 级阻尼手感）
      const next = this.scrollY + this.scrollVelocity * clampedDt;
      if (next <= 0 || next >= this.maxScrollY) {
        this.setScrollY(next);
        this.scrollVelocity = 0;
      } else {
        this.setScrollY(next);
        this.scrollVelocity *= Math.pow(0.91, clampedDt * 60);
        this.scrollBarAlpha = 0.72;
      }
    } else if (!this.dragging && this.scrollBarAlpha > 0) {
      this.scrollBarAlpha = Math.max(0, this.scrollBarAlpha - clampedDt * 1.8);
      this.drawScrollBar();
    }
  }

  // ==================== 静态顶栏与布局 ====================

  private buildStaticChrome(): void {
    this.backBtnWrap.eventMode = 'static';
    this.backBtnWrap.cursor = 'pointer';
    this.backBtnWrap.hitArea = new PIXI.Circle(0, 0, 38);
    this.backBtnSprite.anchor.set(0.5);
    this.backBtnWrap.addChild(this.backBtnSprite);
    attachStorybookPressScale(this.backBtnWrap, 1);
    this.backBtnWrap.on('pointertap', () => {
      AudioManager.playButtonSound();
      SceneManager.switchTo('home');
      void tryShowGentleInterstitial({ scene: 'catalog_back_home' });
    });

    this.coinBar.scale.set(0.86);
    this.headerRoot.addChild(this.backBtnWrap, this.coinBar, this.titleText);
  }

  private computeLayout(): void {
    const H = Game.logicHeight;
    this.headerY = gameTopBarY(Game.safeTop) + 10;
    this.tabsY = this.headerY + 66;
    this.milestoneY = this.tabsY + 54;
    this.subTabsY = this.milestoneY + 48;
    this.gridTop = this.activeTab === 'skin' ? this.subTabsY + 30 : this.milestoneY + 32;
    this.gridBottom = H - 16;
  }

  private layoutHeader(): void {
    const W = Game.logicWidth;
    this.backBtnWrap.position.set(GAME_TOP_BAR_BACK_X, this.headerY);
    this.coinBar.position.set(120, this.headerY);
    this.titleText.position.set(Math.min(Math.round(W * 0.52), W - 268), this.headerY);

    const backTex = TextureCache.get(BACK_BTN_KEY);
    if (backTex && backTex.width > 4) {
      this.backBtnSprite.texture = backTex;
      this.backBtnSprite.scale.set(64 / Math.max(backTex.width, backTex.height));
    }
  }

  private drawBackdrop(): void {
    destroyContainerChildren(this.bgLayer);
    const W = Game.logicWidth;
    const H = Game.logicHeight;
    const bleedX = Math.ceil(Math.max(0, Game.stageOffsetX) / Math.max(0.01, Game.scale)) + 24;

    const base = new PIXI.Graphics();
    base.beginFill(0xfbf1dc, 1);
    base.drawRect(-bleedX, 0, W + bleedX * 2, H);
    base.endFill();
    this.bgLayer.addChild(base);

    const homeBgTex = TextureCache.get(HOME_BG_KEY);
    if (homeBgTex && homeBgTex.width > 4) {
      const sp = new PIXI.Sprite(homeBgTex);
      sp.anchor.set(0.5);
      const sc = Math.max((W + bleedX * 2) / homeBgTex.width, H / homeBgTex.height);
      sp.scale.set(sc);
      sp.position.set(W / 2, H / 2);
      sp.alpha = 0.22;
      this.bgLayer.addChild(sp);
    }

    // 顶部柔和暖木咖啡头带（衬托亮蓝返回钮、黑半透金币栏与金字标题，干净不压抑）
    const headerBandH = this.headerY + 36;
    const headBg = new PIXI.Graphics();
    headBg.beginFill(0x7c4a26, 0.20);
    headBg.drawRect(-bleedX, 0, W + bleedX * 2, headerBandH);
    headBg.endFill();
    headBg.lineStyle(2, 0xd4ae7c, 0.45);
    headBg.moveTo(-bleedX, headerBandH);
    headBg.lineTo(W + bleedX, headerBandH);
    this.bgLayer.addChild(headBg);
  }

  private updateGridViewportMask(): void {
    const W = Game.logicWidth;
    const viewH = Math.max(120, this.gridBottom - this.gridTop);
    this.gridMask.clear();
    this.gridMask.beginFill(0xffffff, 1);
    this.gridMask.drawRect(0, this.gridTop, W, viewH);
    this.gridMask.endFill();
    this.gridRoot.y = this.gridTop - this.scrollY;
  }

  private async loadBaseChromeAndBuild(): Promise<void> {
    await Promise.all([
      preloadStorybookModalBoardsV2(),
      TextureCache.load(BACK_BTN_KEY, BACK_BTN_PATH),
      TextureCache.load(COIN_ICON_TEXTURE_KEY, COIN_ICON_TEXTURE_PATH),
      TextureCache.load(HOME_BG_KEY, HOME_BG_PATH),
    ]).catch(() => {});

    if (!this.active) return;
    this.coinBar.refreshIcon();
    this.coinBar.refresh();
    this.drawBackdrop();
    this.layoutHeader();
    this.renderTabs();
    this.renderMilestoneBar();
    this.renderSubTabs();
    await this.switchAndBuildTab(this.activeTab);
  }

  // ==================== 一级标签页 + 轻量集齐进度条 + 换装分栏 ====================

  private renderTabs(): void {
    destroyContainerChildren(this.tabsRoot);
    const W = Game.logicWidth;
    const tabW = 164;
    const tabH = 52;
    const gap = 12;
    const totalW = TAB_ITEMS.length * tabW + (TAB_ITEMS.length - 1) * gap;
    const startX = Math.round((W - totalW) / 2 + tabW / 2);

    const anySynthesizable = COSMETIC_CATALOG.some((c) => getCosmeticProgress(c.id)?.canSynthesize);

    TAB_ITEMS.forEach((item, idx) => {
      const isActive = this.activeTab === item.tab;
      const btn = new PIXI.Container();
      btn.position.set(startX + idx * (tabW + gap), this.tabsY);
      btn.eventMode = 'static';
      btn.cursor = 'pointer';
      btn.hitArea = new PIXI.Rectangle(-tabW / 2, -tabH / 2, tabW, tabH);
      attachStorybookPressScale(btn, 1);

      const texKey = isActive ? 'ctaOrange' : 'tabInactive';
      const tex = getStorybookModalV2Tex(texKey);
      if (tex) {
        btn.addChild(createStorybookPillSurface(tex, texKey, tabW, tabH));
      } else {
        const g = new PIXI.Graphics();
        g.beginFill(isActive ? 0xf28d22 : 0xefe2ca, 1);
        g.lineStyle(2.5, isActive ? 0x7c340b : 0xc9a87c, 1);
        g.drawRoundedRect(-tabW / 2, -tabH / 2, tabW, tabH, tabH / 2);
        g.endFill();
        btn.addChild(g);
      }

      const txt = new PIXI.Text(item.label, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 23,
        fill: isActive ? 0xfffef8 : 0x7a4b24,
        fontWeight: '900',
        stroke: isActive ? 0x732d0a : 0xfff8eb,
        strokeThickness: isActive ? 4.5 : 0,
        lineJoin: 'round',
      });
      txt.anchor.set(0.5);
      txt.resolution = 2;
      txt.position.set(0, -1.5);
      btn.addChild(txt);

      if (item.tab === 'skin' && anySynthesizable && !isActive) {
        const dot = new PIXI.Graphics();
        dot.beginFill(0xe8453c, 1);
        dot.lineStyle(2.5, 0xfff8eb, 1);
        dot.drawCircle(tabW / 2 - 12, -tabH / 2 + 8, 7);
        dot.endFill();
        btn.addChild(dot);
      }

      btn.on('pointertap', () => {
        if (this.activeTab === item.tab) return;
        AudioManager.playButtonSound();
        this.activeTab = item.tab;
        this.scrollY = 0;
        this.scrollVelocity = 0;
        this.computeLayout();
        this.renderTabs();
        this.renderSubTabs();
        this.updateGridViewportMask();
        void this.switchAndBuildTab(item.tab);
      });

      this.tabsRoot.addChild(btn);
    });
  }

  /** 轻量级收集里程碑细条（去重框、少废字，与局内轻量进度条保持同一轻盈质感） */
  private renderMilestoneBar(): void {
    destroyContainerChildren(this.milestoneRoot);
    const W = Game.logicWidth;
    const summary = getCatalogMilestoneSummary();
    const canClaim = summary.claimableCount > 0;
    const progressInTier = canClaim
      ? CATALOG_MILESTONE_STEP
      : summary.unlockedTotal % CATALOG_MILESTONE_STEP;
    const ratio = Math.max(0, Math.min(1, progressInTier / CATALOG_MILESTONE_STEP));

    this.milestoneRoot.position.set(0, this.milestoneY);

    const leftX = GRID_PAD_X;
    const btnW = canClaim ? 168 : 138;
    const btnH = 40;
    const btnCx = W - GRID_PAD_X - btnW / 2;

    const countTxt = new PIXI.Text(`${summary.unlockedTotal}/${summary.maxTotal}`, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 19,
      fill: 0x5c3416,
      fontWeight: '900',
    });
    countTxt.anchor.set(0, 0.5);
    countTxt.resolution = 2;
    countTxt.position.set(leftX, 0);
    this.milestoneRoot.addChild(countTxt);

    const trackX = leftX + Math.max(82, Math.ceil(countTxt.width) + 12);
    const trackW = Math.max(120, btnCx - btnW / 2 - 16 - trackX);
    const trackH = 14;
    const r = trackH / 2;

    const track = new PIXI.Graphics();
    track.beginFill(0x4a2a12, 0.18);
    track.drawRoundedRect(trackX, -r, trackW, trackH, r);
    track.endFill();
    if (ratio > 0) {
      const fw = Math.max(trackH, Math.round(trackW * ratio));
      track.beginFill(canClaim ? 0xf59a23 : 0x45c466, 1);
      track.drawRoundedRect(trackX + 1.5, -r + 1.5, fw - 3, trackH - 3, (trackH - 3) / 2);
      track.endFill();
      if (fw > trackH + 6) {
        track.beginFill(0xffffff, 0.36);
        track.drawRoundedRect(trackX + 5, -r + 3, fw - 10, 3.5, 2);
        track.endFill();
      }
    }
    this.milestoneRoot.addChild(track);

    const btn = new PIXI.Container();
    btn.position.set(btnCx, 0);
    const pillKey = canClaim ? 'ctaOrange' : 'tabInactive';
    const pillTex = getStorybookModalV2Tex(pillKey);
    if (pillTex) {
      btn.addChild(createStorybookPillSurface(pillTex, pillKey, btnW, btnH));
    } else {
      const bg = new PIXI.Graphics();
      bg.beginFill(canClaim ? 0xf59420 : 0xe9dbc4, 1);
      bg.drawRoundedRect(-btnW / 2, -btnH / 2, btnW, btnH, btnH / 2);
      bg.endFill();
      btn.addChild(bg);
    }

    if (canClaim) {
      btn.eventMode = 'static';
      btn.cursor = 'pointer';
      btn.hitArea = new PIXI.Rectangle(-btnW / 2, -btnH / 2, btnW, btnH);
      attachStorybookPressScale(btn, 1);

      const coin = createCoinIcon(12);
      coin.position.set(-btnW / 2 + 24, 0);
      const lblStr =
        summary.claimableCount > 1
          ? `领+${summary.rewardCoinsPerTier}×${summary.claimableCount}`
          : `领 +${summary.rewardCoinsPerTier}`;
      const label = new PIXI.Text(lblStr, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 18,
        fill: 0xffffff,
        fontWeight: '900',
        stroke: 0x732d0a,
        strokeThickness: 4,
        lineJoin: 'round',
      });
      label.anchor.set(0, 0.5);
      label.resolution = 2;
      label.position.set(-btnW / 2 + 42, -0.5);
      if (label.width > btnW - 52) label.scale.set((btnW - 52) / label.width);
      btn.addChild(coin, label);

      btn.on('pointertap', () => {
        AudioManager.playBadgeUnlockSound();
        const res = claimNextCatalogMilestone();
        if (res.ok) {
          const fromPos = this.container.toLocal(btn.toGlobal(new PIXI.Point(0, 0)));
          const targetPos = this.container.toLocal(this.coinBar.getCoinIconGlobalPos());
          this.renderMilestoneBar();
          spawnFlyingCoinsToTarget(
            this.container,
            fromPos.x,
            fromPos.y,
            targetPos.x,
            targetPos.y,
            Math.min(5, Math.max(3, Math.ceil(res.coinsGranted / 8))),
            (idx) => {
              if (idx === 0) {
                AudioManager.playCoinSparkleSound();
                this.coinBar.showGainPopup(res.coinsGranted);
              }
              this.coinBar.refresh();
              this.coinBar.bump();
            },
          );
        }
      });
    } else {
      const remain = Math.max(1, CATALOG_MILESTONE_STEP - progressInTier);
      const label = new PIXI.Text(`差 ${remain} 项领奖`, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 16,
        fill: 0x8a6544,
        fontWeight: '900',
      });
      label.anchor.set(0.5);
      label.resolution = 2;
      btn.addChild(label);
    }

    this.milestoneRoot.addChild(btn);
  }

  /** 果坊换装二级分类条（店长 / 头饰 / 刀光 / 甜碗 / 汤底）：按类分池彻底消除长列表卡顿与重复红丝带杂乱感 */
  private renderSubTabs(): void {
    destroyContainerChildren(this.subTabsRoot);
    if (this.activeTab !== 'skin') {
      this.subTabsRoot.visible = false;
      return;
    }
    this.subTabsRoot.visible = true;
    const W = Game.logicWidth;
    const chipW = 128;
    const chipH = 38;
    const gap = 12;
    const totalW = SKIN_SUB_TABS.length * chipW + (SKIN_SUB_TABS.length - 1) * gap;
    const startX = Math.round((W - totalW) / 2 + chipW / 2);

    SKIN_SUB_TABS.forEach((sub, idx) => {
      const active = this.activeSkinSub === sub.kind;
      const chip = new PIXI.Container();
      chip.position.set(startX + idx * (chipW + gap), this.subTabsY);
      chip.eventMode = 'static';
      chip.cursor = 'pointer';
      chip.hitArea = new PIXI.Rectangle(-chipW / 2, -chipH / 2, chipW, chipH);
      attachStorybookPressScale(chip, 1);

      const bg = new PIXI.Graphics();
      if (active) {
        bg.beginFill(0x3cb657, 1);
        bg.lineStyle(2, 0x1d6b2e, 0.9);
      } else {
        bg.beginFill(0xefe2ca, 0.95);
        bg.lineStyle(1.8, 0xcfae82, 0.85);
      }
      bg.drawRoundedRect(-chipW / 2, -chipH / 2, chipW, chipH, chipH / 2);
      bg.endFill();
      chip.addChild(bg);

      const txt = new PIXI.Text(sub.label, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 18,
        fill: active ? 0xffffff : 0x6f4520,
        fontWeight: '900',
        stroke: active ? 0x1a5928 : 0xfff8eb,
        strokeThickness: active ? 3 : 0,
      });
      txt.anchor.set(0.5);
      txt.resolution = 2;
      chip.addChild(txt);

      chip.on('pointertap', () => {
        if (this.activeSkinSub === sub.kind) return;
        AudioManager.playButtonSound();
        this.activeSkinSub = sub.kind;
        this.scrollY = 0;
        this.scrollVelocity = 0;
        this.renderSubTabs();
        void this.switchAndBuildTab('skin');
      });

      this.subTabsRoot.addChild(chip);
    });
  }

  // ==================== 原生丝滑触控 + 鼠标滚轮引擎（零卡片吞手势！） ====================

  private installScrollHandlers(): void {
    const wxApi = typeof wx !== 'undefined' ? (wx as any) : null;
    if (wxApi?.onTouchStart && wxApi?.onTouchMove && wxApi?.onTouchEnd) {
      this.nativeTouchInstalled = true;
      const pickTouch = (e: any): { clientX: number; clientY: number } | null => {
        const list = e?.touches?.length ? e.touches : e?.changedTouches;
        const t = list?.[0];
        if (!t) return null;
        return { clientX: t.clientX ?? t.x ?? 0, clientY: t.clientY ?? t.y ?? 0 };
      };
      const toDesign = (t: { clientX: number; clientY: number }) => {
        const dpr = Math.max(1, Game.dpr || 1);
        const sc = Math.max(0.0001, Game.scale || 1);
        return {
          x: (t.clientX * dpr - Game.stageOffsetX) / sc,
          y: (t.clientY * dpr - Game.stageOffsetY) / sc,
        };
      };
      wxApi.onTouchStart((e: any) => {
        if (!this.active || this.recipePreview) return;
        const t = pickTouch(e);
        if (!t) return;
        const p = toDesign(t);
        if (p.y < this.gridTop || p.y > this.gridBottom) return;
        this.beginScrollDrag(p.y);
      });
      wxApi.onTouchMove((e: any) => {
        if (!this.active || !this.dragging) return;
        const t = pickTouch(e);
        if (!t) return;
        this.pendingDragY = toDesign(t).y;
      });
      const onEnd = () => {
        if (!this.active || !this.dragging) return;
        this.endScrollDrag();
      };
      wxApi.onTouchEnd(onEnd);
      wxApi.onTouchCancel?.(onEnd);
      return;
    }

    // 浏览器 / 模拟器兜底：挂在顶层 container 捕获全部冒泡，无论手指落在卡片上还是缝隙里都能秒滑！
    const designY = (ev: PIXI.FederatedPointerEvent): number => {
      const sc = Math.max(0.0001, Game.scale || 1);
      return (ev.global.y - Game.stageOffsetY) / sc;
    };

    this.container.on('pointerdown', (ev: PIXI.FederatedPointerEvent) => {
      if (!this.active || this.recipePreview) return;
      const y = designY(ev);
      if (y < this.gridTop || y > this.gridBottom) return;
      this.beginScrollDrag(y);
    });
    this.container.on('globalpointermove', (ev: PIXI.FederatedPointerEvent) => {
      if (!this.active || !this.dragging) return;
      this.pendingDragY = designY(ev);
    });
    const finishPointer = () => {
      if (!this.dragging) return;
      this.endScrollDrag();
    };
    this.container.on('pointerup', finishPointer);
    this.container.on('pointerupoutside', finishPointer);
    this.container.on('pointercancel', finishPointer);

    this.container.on('wheel', (ev: PIXI.FederatedWheelEvent) => {
      if (!this.active || this.recipePreview || this.maxScrollY <= 0) return;
      ev.preventDefault?.();
      this.scrollVelocity = 0;
      this.setScrollY(this.scrollY + ev.deltaY);
      this.scrollBarAlpha = 0.78;
    });
  }

  private beginScrollDrag(y: number): void {
    this.dragging = true;
    this.dragMoved = false;
    this.dragStartY = y;
    this.dragStartScrollY = this.scrollY;
    this.lastSampleY = y;
    this.lastSampleMs = performance.now();
    this.pendingDragY = null;
    this.scrollVelocity = 0;
  }

  private endScrollDrag(): void {
    if (this.dragMoved) {
      this.lastDragEndMs = performance.now();
    }
    this.dragging = false;
    this.pendingDragY = null;
    // 限幅最大惯性初速，防止甩飞
    this.scrollVelocity = Math.max(-2400, Math.min(2400, this.scrollVelocity));
    if (!this.dragMoved) {
      this.scrollVelocity = 0;
    }
  }

  /** 判断当前 pointertap 是否属于刚结束的滑动手势，防止滑列表时误触换装或弹窗 */
  private isTapBlockedByScroll(): boolean {
    return this.dragMoved || performance.now() - this.lastDragEndMs < 150;
  }

  private setScrollY(value: number): void {
    this.scrollY = Math.max(0, Math.min(this.maxScrollY, value));
    this.gridRoot.y = this.gridTop - this.scrollY;
    this.updateGridVisibility();
    this.drawScrollBar();
  }

  private updateGridVisibility(): void {
    if (this.gridCells.length === 0) return;
    const viewTop = this.scrollY;
    const viewBottom = this.scrollY + (this.gridBottom - this.gridTop);
    for (const { container, y, h } of this.gridCells) {
      container.visible = y + h >= viewTop - GRID_CULL_PAD && y <= viewBottom + GRID_CULL_PAD;
    }
  }

  private drawScrollBar(): void {
    this.scrollBarGfx.clear();
    if (this.maxScrollY <= 4 || this.scrollBarAlpha <= 0.02) return;
    const viewH = Math.max(120, this.gridBottom - this.gridTop);
    const totalH = viewH + this.maxScrollY;
    const thumbH = Math.max(44, Math.round((viewH / totalH) * (viewH - 16)));
    const ratio = this.scrollY / this.maxScrollY;
    const thumbY = this.gridTop + 8 + Math.round((viewH - 16 - thumbH) * ratio);
    this.scrollBarGfx.beginFill(0x7c4f28, 0.38 * this.scrollBarAlpha);
    this.scrollBarGfx.drawRoundedRect(Game.logicWidth - 10, thumbY, 5, thumbH, 2.5);
    this.scrollBarGfx.endFill();
  }

  // ==================== 瞬时构建 + 视口优先分批懒加载贴图 ====================

  private async switchAndBuildTab(tab: CatalogTab): Promise<void> {
    const gen = ++this.hydrateGen;

    // 先确保分包就绪（分包已载入时为 0ms）
    if (tab === 'fruit') {
      await Promise.all([loadBowlCoreSubpackage(), loadCatalogAssetsSubpackage()]).catch(() => {});
    } else if (tab === 'badge') {
      await loadBowlBadgesSubpackage().catch(() => {});
    } else if (tab === 'skin') {
      await Promise.all([loadBowlSubpackage(), loadGachaAssetsSubpackage()]).catch(() => {});
    } else {
      await loadDailyRecipesSubpackage().catch(() => {});
    }
    if (!this.active || gen !== this.hydrateGen || tab !== this.activeTab) return;

    let jobs: HydrateJob[] = [];
    if (tab === 'fruit') {
      jobs = this.buildFruitGrid(getCatalogSlots());
    } else if (tab === 'badge') {
      jobs = this.buildBadgeGrid(this.getBadgeSlots());
    } else if (tab === 'skin') {
      jobs = this.buildSkinWardrobeGrid(this.activeSkinSub);
    } else {
      jobs = this.buildDrinkRecipeGrid(this.getDrinkRecipeSlots().filter((s) => s.unlocked));
    }

    if (jobs.length > 0) {
      void this.runPrioritizedHydration(jobs, gen);
    }
  }

  /** 视口优先分批解码贴图：当前屏幕可见行最先出图，每批 6 张让出渲染帧，杜绝切页卡死 */
  private async runPrioritizedHydration(jobs: HydrateJob[], gen: number): Promise<void> {
    const pending = [...jobs];
    while (pending.length > 0) {
      if (!this.active || gen !== this.hydrateGen) return;

      // 每批动态按距离当前视口中心排序，用户立刻往下滑也能优先加载当前看到的图！
      const viewCenter = this.scrollY + (this.gridBottom - this.gridTop) * 0.45;
      pending.sort((a, b) => Math.abs(a.y - viewCenter) - Math.abs(b.y - viewCenter));
      const batch = pending.splice(0, HYDRATE_BATCH_SIZE);

      await Promise.all(
        batch.map(async (job) => {
          let tex = TextureCache.get(job.textureKey);
          if (!tex) {
            for (const path of job.assetCandidates) {
              const loaded = await TextureCache.load(job.textureKey, path);
              if (loaded && loaded.width > 2) {
                this.loadedContentTextureKeys.add(job.textureKey);
                tex = loaded;
                break;
              }
            }
          }
          if (tex && this.active && gen === this.hydrateGen) {
            job.onLoaded(tex);
          }
        }),
      );

      // 让出一帧给滚动与渲染
      await new Promise<void>((r) => setTimeout(r, 12));
    }
  }

  // ==================== 通用现代清爽卡片底板 ====================

  private drawModernCardBg(
    target: PIXI.Container,
    w: number,
    h: number,
    style: 'normal' | 'equipped' | 'locked',
  ): void {
    destroyContainerChildren(target);
    const texKey = style === 'equipped' ? 'cardActive' : 'cardNormal';
    const cardTex = getStorybookModalV2Tex(texKey);
    if (cardTex) {
      const sp = new PIXI.Sprite(cardTex);
      sp.anchor.set(0.5, 0);
      sp.width = w;
      sp.height = h;
      if (style === 'locked') {
        sp.alpha = 0.78;
        sp.tint = 0xf2e8d8;
      }
      target.addChild(sp);
      if (style === 'equipped') {
        const glowBorder = new PIXI.Graphics();
        glowBorder.lineStyle(3.5, 0x3eb858, 0.95);
        glowBorder.drawRoundedRect(-w / 2 + 3, 3, w - 6, h - 6, 18);
        target.addChild(glowBorder);
      }
      return;
    }

    const g = new PIXI.Graphics();
    g.beginFill(0x5a3418, 0.08);
    g.drawRoundedRect(-w / 2 + 2, 4, w - 4, h - 2, 18);
    g.endFill();
    g.beginFill(style === 'equipped' ? 0xfff8e2 : style === 'locked' ? 0xf2e7d5 : 0xfffbf2, 1);
    g.lineStyle(
      style === 'equipped' ? 3 : 2,
      style === 'equipped' ? 0x3eb858 : style === 'locked' ? 0xd9c7ad : 0xdcb98a,
      1,
    );
    g.drawRoundedRect(-w / 2, 0, w, h, 18);
    g.endFill();
    target.addChild(g);
  }

  // ==================== 1. 水果图鉴 ====================

  private buildFruitGrid(slots: CatalogSlot[]): HydrateJob[] {
    destroyContainerChildren(this.gridRoot);
    this.gridCells.length = 0;
    this.skinCardViews.length = 0;

    const W = Game.logicWidth;
    const cellW = Math.floor((W - GRID_PAD_X * 2 - GRID_GAP * (GRID_COLS - 1)) / GRID_COLS);
    const cardH = Math.round(cellW * 1.04);
    const rowH = cardH + ROW_GAP_Y;
    const rowCount = Math.ceil(slots.length / GRID_COLS);
    const viewH = Math.max(120, this.gridBottom - this.gridTop);
    this.maxScrollY = Math.max(0, rowCount * rowH + ROW_GAP_Y - viewH);
    this.setScrollY(Math.min(this.scrollY, this.maxScrollY));

    const jobs: HydrateJob[] = [];

    slots.forEach((slot, i) => {
      const col = i % GRID_COLS;
      const row = Math.floor(i / GRID_COLS);
      const x = GRID_PAD_X + col * (cellW + GRID_GAP);
      const y = ROW_GAP_Y + row * rowH;

      const cell = new PIXI.Container();
      cell.position.set(x + cellW / 2, y);

      const bgRoot = new PIXI.Container();
      this.drawModernCardBg(bgRoot, cellW, cardH, slot.unlocked ? 'normal' : 'locked');
      cell.addChild(bgRoot);

      const iconCenterY = Math.round(cardH * 0.49);
      const iconMaxSide = Math.round(cellW * 0.58);

      if (!slot.unlocked) {
        const q = new PIXI.Text('?', {
          fontFamily: STORYBOOK_FONT_FAMILY,
          fontSize: 64,
          fill: 0xc2ab8e,
          fontWeight: '900',
        });
        q.anchor.set(0.5);
        q.resolution = 2;
        q.position.set(0, iconCenterY);
        cell.addChild(q);

        const lb = this.createCellLabel('未解锁', false, 18);
        lb.position.set(0, cardH - 36);
        cell.addChild(lb);
      } else {
        const artRoot = new PIXI.Container();
        artRoot.position.set(0, iconCenterY);
        cell.addChild(artRoot);

        const mountFruit = (tex: PIXI.Texture): void => {
          if (artRoot.destroyed) return;
          destroyContainerChildren(artRoot);
          const sp = new PIXI.Sprite(tex);
          sp.anchor.set(0.5);
          sp.scale.set(iconMaxSide / Math.max(tex.width, tex.height));
          artRoot.addChild(sp);
        };

        const texKey = `catalog_fruit_${slot.textureKey}`;
        const cached = TextureCache.get(texKey);
        if (cached && cached.width > 2) {
          mountFruit(cached);
        } else {
          jobs.push({
            y,
            textureKey: texKey,
            assetCandidates: slot.assetCandidates,
            onLoaded: mountFruit,
          });
        }

        const lb = this.createCellLabel(slot.label, true, 19);
        lb.position.set(0, cardH - 36);
        cell.addChild(lb);
      }

      this.gridCells.push({ container: cell, y, h: rowH });
      this.gridRoot.addChild(cell);
    });

    this.updateGridVisibility();
    return jobs;
  }

  // ==================== 2. 果坊换装（分栏 + 原地刷新零卡顿！） ====================

  private collectSkinEntries(kind: SkinSubCategory): SkinWardrobeEntry[] {
    const equippedShopkeeper = getEquippedShopkeeperId();
    const equippedHat = getEquippedBearHatId();
    const equippedBlade = getEquippedFruitBladeId();
    const equippedRim = getEquippedBowlRimKey();
    const equippedSoup = getEquippedBowlSoupKey();

    if (kind === 'shopkeeper') {
      return SHOPKEEPER_MASCOT_CATALOG.map((m) => ({
        kind: 'shopkeeper',
        key: m.id,
        cosmeticId: m.cosmeticId,
        label: m.name,
        levelNumber: 0,
        isGachaExclusive: Boolean(m.cosmeticId),
        textureKey: `catalog_shopkeeper_${m.id}`,
        assetPath: m.imagePath,
        unlocked: isShopkeeperOwned(m.id),
        equipped: equippedShopkeeper === m.id,
      }));
    }
    if (kind === 'hat') {
      return COSMETIC_CATALOG.filter((c) => c.category === 'bearHat' && c.imagePath).map((h) => ({
        kind: 'hat',
        key: h.targetKey,
        cosmeticId: h.id,
        label: h.name,
        levelNumber: 0,
        isGachaExclusive: true,
        textureKey: `catalog_hat_${h.targetKey}`,
        assetPath: h.imagePath!,
        unlocked: isCosmeticOwned(h.id),
        equipped: equippedHat === h.targetKey,
      }));
    }
    if (kind === 'blade') {
      return COSMETIC_CATALOG.filter((c) => c.category === 'fruitBlade' && c.imagePath).map((b) => ({
        kind: 'blade',
        key: b.targetKey,
        cosmeticId: b.id,
        label: b.name,
        levelNumber: 0,
        isGachaExclusive: true,
        textureKey: `catalog_blade_${b.targetKey}`,
        assetPath: b.imagePath!,
        unlocked: isCosmeticOwned(b.id),
        equipped: equippedBlade === b.targetKey,
      }));
    }
    if (kind === 'rim') {
      return [
        ...GACHA_BOWL_RIM_UNLOCKS.map((u) => ({
          kind: 'rim' as const,
          key: u.key,
          cosmeticId: `cos_rim_${u.key}`,
          label: u.label,
          levelNumber: 0,
          isGachaExclusive: true,
          textureKey: `catalog_rim_${u.key}`,
          assetPath: BOWL_RIM_ASSETS[u.key],
          unlocked: isBowlRimUnlocked(u.key),
          equipped: equippedRim === u.key,
        })),
        ...BOWL_RIM_UNLOCKS.map((u) => ({
          kind: 'rim' as const,
          key: u.key,
          label: u.label,
          levelNumber: u.levelNumber,
          textureKey: `catalog_rim_${u.key}`,
          assetPath: BOWL_RIM_ASSETS[u.key],
          unlocked: isBowlRimUnlocked(u.key),
          equipped: equippedRim === u.key,
        })),
      ];
    }
    return [
      ...GACHA_BOWL_SOUP_UNLOCKS.map((u) => ({
        kind: 'soup' as const,
        key: u.key,
        cosmeticId: `cos_soup_${u.key}`,
        label: u.label,
        levelNumber: 0,
        isGachaExclusive: true,
        textureKey: `catalog_soup_${u.key}`,
        assetPath: BOWL_SOUP_ASSETS[u.key],
        unlocked: isBowlSoupUnlocked(u.key),
        equipped: equippedSoup === u.key,
      })),
      ...BOWL_SOUP_UNLOCKS.map((u) => ({
        kind: 'soup' as const,
        key: u.key,
        label: u.label,
        levelNumber: u.levelNumber,
        textureKey: `catalog_soup_${u.key}`,
        assetPath: BOWL_SOUP_ASSETS[u.key],
        unlocked: isBowlSoupUnlocked(u.key),
        equipped: equippedSoup === u.key,
      })),
    ];
  }

  private buildSkinWardrobeGrid(subKind: SkinSubCategory): HydrateJob[] {
    destroyContainerChildren(this.gridRoot);
    this.gridCells.length = 0;
    this.skinCardViews.length = 0;

    const entries = this.collectSkinEntries(subKind);
    const W = Game.logicWidth;
    const cellW = Math.floor((W - GRID_PAD_X * 2 - GRID_GAP * (GRID_COLS - 1)) / GRID_COLS);
    const cardH = Math.round(cellW * 1.18);
    const rowH = cardH + ROW_GAP_Y;
    const rowCount = Math.ceil(entries.length / GRID_COLS);
    const viewH = Math.max(120, this.gridBottom - this.gridTop);
    this.maxScrollY = Math.max(0, rowCount * rowH + ROW_GAP_Y - viewH);
    this.setScrollY(Math.min(this.scrollY, this.maxScrollY));

    const jobs: HydrateJob[] = [];
    const starTex = getStorybookModalV2Tex('starLit');

    entries.forEach((entry, i) => {
      const col = i % GRID_COLS;
      const row = Math.floor(i / GRID_COLS);
      const x = GRID_PAD_X + col * (cellW + GRID_GAP);
      const y = ROW_GAP_Y + row * rowH;

      const cell = new PIXI.Container();
      cell.position.set(x + cellW / 2, y);

      const bgRoot = new PIXI.Container();
      const artRoot = new PIXI.Container();
      const statusRoot = new PIXI.Container();
      cell.addChild(bgRoot, artRoot, statusRoot);

      const iconCenterY = Math.round(cardH * 0.425);
      const iconMaxSide = Math.round(cellW * 0.58);
      const pillY = cardH - 28;

      const view: SkinCardView = {
        entry,
        cell,
        bgRoot,
        artRoot,
        statusRoot,
        cellW,
        cardH,
        iconCenterY,
        iconMaxSide,
        pillY,
      };
      this.skinCardViews.push(view);

      this.refreshSkinCardChrome(view);

      // 名称标签
      const nameLb = this.createCellLabel(entry.label, entry.unlocked, 17);
      nameLb.position.set(0, cardH - 72);
      if (nameLb.width > cellW - 24) {
        nameLb.scale.set((cellW - 24) / nameLb.width);
      }
      cell.addChild(nameLb);

      // 扭蛋藏品星级（右上角小金星，清爽无框）
      if (entry.unlocked && entry.cosmeticId) {
        const prog = getCosmeticProgress(entry.cosmeticId);
        if (prog && prog.star >= 1 && starTex) {
          const starsWrap = new PIXI.Container();
          for (let sIdx = 0; sIdx < prog.star; sIdx += 1) {
            const st = new PIXI.Sprite(starTex);
            st.anchor.set(0.5);
            st.scale.set(17 / Math.max(starTex.width, starTex.height));
            st.position.set(-sIdx * 16, 0);
            starsWrap.addChild(st);
          }
          starsWrap.position.set(cellW / 2 - 20, 22);
          cell.addChild(starsWrap);
        }
      }

      // 立绘/碗汤预览图（懒加载）
      const mountArt = (tex: PIXI.Texture | null): void => {
        if (artRoot.destroyed) return;
        destroyContainerChildren(artRoot);
        if (entry.kind === 'shopkeeper' || entry.kind === 'hat' || entry.kind === 'blade') {
          if (tex && tex.width > 2) {
            const sp = new PIXI.Sprite(tex);
            sp.anchor.set(0.5);
            sp.scale.set(iconMaxSide / Math.max(tex.width, tex.height));
            sp.position.set(0, iconCenterY);
            if (!entry.unlocked) sp.alpha = 0.45;
            artRoot.addChild(sp);
          }
        } else if (entry.unlocked) {
          const bowlNode = createBowlSkinPreviewNode(entry.kind, tex ?? undefined, iconMaxSide, entry.key);
          bowlNode.position.set(0, iconCenterY);
          artRoot.addChild(bowlNode);
        } else if (tex && tex.width > 2) {
          const bowlNode = createBowlSkinPreviewNode(entry.kind, tex, iconMaxSide, entry.key);
          bowlNode.position.set(0, iconCenterY);
          bowlNode.alpha = 0.42;
          artRoot.addChild(bowlNode);
        }
      };

      const cached = TextureCache.get(entry.textureKey);
      if (cached && cached.width > 2) {
        mountArt(cached);
      } else {
        jobs.push({
          y,
          textureKey: entry.textureKey,
          assetCandidates: [entry.assetPath],
          onLoaded: (tex) => mountArt(tex),
        });
      }

      // 卡片点击（严格拦截滑动结束瞬间，绝不阻挡滑动！）
      cell.eventMode = 'static';
      cell.cursor = 'pointer';
      cell.hitArea = new PIXI.Rectangle(-cellW / 2, 0, cellW, cardH);
      cell.on('pointertap', () => {
        if (this.isTapBlockedByScroll()) return;
        this.handleSkinCardTap(view);
      });

      this.gridCells.push({ container: cell, y, h: rowH });
      this.gridRoot.addChild(cell);
    });

    this.updateGridVisibility();
    return jobs;
  }

  /** 原地刷新单张换装卡片的底框与底部状态钮（< 0.5ms，零全屏重绘！） */
  private refreshSkinCardChrome(view: SkinCardView): void {
    const { entry, bgRoot, statusRoot, cellW, cardH, pillY } = view;
    this.drawModernCardBg(
      bgRoot,
      cellW,
      cardH,
      entry.equipped ? 'equipped' : entry.unlocked ? 'normal' : 'locked',
    );
    destroyContainerChildren(statusRoot);

    if (!entry.unlocked) {
      const prog = entry.cosmeticId ? getCosmeticProgress(entry.cosmeticId) : null;
      if (prog && prog.canSynthesize) {
        const pillW = cellW - 44;
        const pillH = 30;
        const tex = getStorybookModalV2Tex('ctaOrange');
        if (tex) {
          const sp = createStorybookPillSurface(tex, 'ctaOrange', pillW, pillH);
          sp.position.set(0, pillY);
          statusRoot.addChild(sp);
        }
        const lb = new PIXI.Text('可合成!', {
          fontFamily: STORYBOOK_FONT_FAMILY,
          fontSize: 14,
          fill: 0xffffff,
          fontWeight: '900',
          stroke: 0x732d0a,
          strokeThickness: 3,
        });
        lb.anchor.set(0.5);
        lb.resolution = 2;
        lb.position.set(0, pillY - 0.5);
        statusRoot.addChild(lb);
        return;
      }

      if (prog && prog.requiredShards > 0) {
        // 精致碎片进度细条 + 简洁数值（6/10）
        const barW = cellW - 56;
        const barH = 10;
        const ratio = Math.min(1, prog.shards / prog.requiredShards);
        const g = new PIXI.Graphics();
        g.beginFill(0xd8c3a5, 0.85);
        g.drawRoundedRect(-barW / 2, pillY - 12, barW, barH, barH / 2);
        g.endFill();
        if (ratio > 0) {
          g.beginFill(0xf29324, 1);
          g.drawRoundedRect(-barW / 2, pillY - 12, Math.max(barH, Math.round(barW * ratio)), barH, barH / 2);
          g.endFill();
        }
        const lb = new PIXI.Text(`碎片 ${prog.shards}/${prog.requiredShards}`, {
          fontFamily: STORYBOOK_FONT_FAMILY,
          fontSize: 13.5,
          fill: 0x856648,
          fontWeight: '900',
        });
        lb.anchor.set(0.5);
        lb.resolution = 2;
        lb.position.set(0, pillY + 7);
        statusRoot.addChild(g, lb);
        return;
      }

      const lockStr = entry.isGachaExclusive ? '扭蛋获取' : `第${entry.levelNumber}关解锁`;
      const lb = new PIXI.Text(lockStr, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 14.5,
        fill: 0x8d7258,
        fontWeight: '800',
      });
      lb.anchor.set(0.5);
      lb.resolution = 2;
      lb.position.set(0, pillY);
      statusRoot.addChild(lb);
      return;
    }

    // 已拥有：等比 9-Slice 防拉伸胶囊钮
    const pillW = cellW - 42;
    const pillH = 32;
    const pillKey = entry.equipped ? 'ctaGreen' : 'tabInactive';
    const tex = getStorybookModalV2Tex(pillKey);
    if (tex) {
      const sp = createStorybookPillSurface(tex, pillKey, pillW, pillH);
      sp.position.set(0, pillY);
      statusRoot.addChild(sp);
    } else {
      const g = new PIXI.Graphics();
      g.beginFill(entry.equipped ? 0x3cb657 : 0xeadbc2, 1);
      g.drawRoundedRect(-pillW / 2, pillY - pillH / 2, pillW, pillH, pillH / 2);
      g.endFill();
      statusRoot.addChild(g);
    }

    const labelStr = entry.equipped
      ? entry.kind === 'shopkeeper'
        ? '✓ 营业中'
        : '✓ 已装备'
      : entry.kind === 'shopkeeper'
        ? '派去营业'
        : '点击换装';
    const txt = new PIXI.Text(labelStr, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 14.5,
      fill: entry.equipped ? 0xffffff : 0x6f4520,
      fontWeight: '900',
      stroke: entry.equipped ? 0x1a5928 : 0xfff8eb,
      strokeThickness: entry.equipped ? 3 : 0,
      lineJoin: 'round',
    });
    txt.anchor.set(0.5);
    txt.resolution = 2;
    txt.position.set(0, pillY - 0.5);
    statusRoot.addChild(txt);
  }

  private handleSkinCardTap(view: SkinCardView): void {
    const { entry } = view;
    const api = typeof wx !== 'undefined' ? wx : null;

    if (!entry.unlocked) {
      AudioManager.playSoftBumpSound();
      const prog = entry.cosmeticId ? getCosmeticProgress(entry.cosmeticId) : null;
      const msg = prog?.canSynthesize
        ? `「${entry.label}」碎片已集满，前往首页「扭蛋 → 藏品兑换亭」即可合成！`
        : entry.isGachaExclusive
          ? `前往首页「扭蛋」抽碎片即可解锁「${entry.label}」！`
          : `通关主线第 ${entry.levelNumber} 关即可解锁「${entry.label}」`;
      api?.showToast?.({ title: msg, icon: 'none' });
      return;
    }

    if (entry.kind === 'shopkeeper') {
      AudioManager.playPetBoopSound();
      setEquippedShopkeeperId(entry.key as ShopkeeperSkinId);
      api?.showToast?.({ title: `已安排「${entry.label}」前台营业！`, icon: 'none' });
    } else if (entry.kind === 'hat') {
      AudioManager.playToolMagicSound();
      const next = toggleEquippedBearHatId(entry.key as BearHatSkinId);
      api?.showToast?.({ title: next ? `已戴上「${entry.label}」` : '已卸下头饰', icon: 'none' });
    } else if (entry.kind === 'blade') {
      AudioManager.playToolMagicSound();
      const next = toggleEquippedFruitBladeId(entry.key as FruitBladeSkinId);
      api?.showToast?.({ title: next ? `已装备刀光「${entry.label}」` : '刀光已恢复默认', icon: 'none' });
    } else if (entry.kind === 'rim') {
      AudioManager.playToolMagicSound();
      const next = toggleEquippedBowlRimKey(entry.key as BowlRimKey);
      api?.showToast?.({ title: next ? `已装备「${entry.label}」` : '甜碗恢复随关切换', icon: 'none' });
    } else {
      AudioManager.playToolMagicSound();
      const next = toggleEquippedBowlSoupKey(entry.key as BowlSoupKey);
      api?.showToast?.({ title: next ? `已装备「${entry.label}」` : '汤底恢复随关切换', icon: 'none' });
    }

    // 仅原地刷新受影响的卡片，零销毁重建卡顿！
    const eqShopkeeper = getEquippedShopkeeperId();
    const eqHat = getEquippedBearHatId();
    const eqBlade = getEquippedFruitBladeId();
    const eqRim = getEquippedBowlRimKey();
    const eqSoup = getEquippedBowlSoupKey();

    for (const v of this.skinCardViews) {
      const nowEq =
        v.entry.kind === 'shopkeeper'
          ? eqShopkeeper === v.entry.key
          : v.entry.kind === 'hat'
            ? eqHat === v.entry.key
            : v.entry.kind === 'blade'
              ? eqBlade === v.entry.key
              : v.entry.kind === 'rim'
                ? eqRim === v.entry.key
                : eqSoup === v.entry.key;
      if (v.entry.equipped !== nowEq) {
        v.entry.equipped = nowEq;
        this.refreshSkinCardChrome(v);
      }
    }
  }

  // ==================== 3. 徽章图鉴 ====================

  private getBadgeSlots(): BadgeCatalogSlot[] {
    const maxUnlockedBadge = getMaxUnlockedBowlBadgeLevelNumber();
    return BOWL_BADGES.map((badge) => ({
      badge,
      textureKey: `catalog_bowl_badge_${badge.levelNumber}`,
      unlocked: badge.levelNumber <= maxUnlockedBadge,
    }));
  }

  private buildBadgeGrid(slots: BadgeCatalogSlot[]): HydrateJob[] {
    destroyContainerChildren(this.gridRoot);
    this.gridCells.length = 0;
    this.skinCardViews.length = 0;

    const W = Game.logicWidth;
    const cellW = Math.floor((W - GRID_PAD_X * 2 - GRID_GAP * (GRID_COLS - 1)) / GRID_COLS);
    const cardH = Math.round(cellW * 1.12);
    const rowH = cardH + ROW_GAP_Y;
    const rowCount = Math.ceil(slots.length / GRID_COLS);
    const viewH = Math.max(120, this.gridBottom - this.gridTop);
    this.maxScrollY = Math.max(0, rowCount * rowH + ROW_GAP_Y - viewH);
    this.setScrollY(Math.min(this.scrollY, this.maxScrollY));

    const jobs: HydrateJob[] = [];

    slots.forEach((slot, i) => {
      const col = i % GRID_COLS;
      const row = Math.floor(i / GRID_COLS);
      const x = GRID_PAD_X + col * (cellW + GRID_GAP);
      const y = ROW_GAP_Y + row * rowH;

      const cell = new PIXI.Container();
      cell.position.set(x + cellW / 2, y);

      const bgRoot = new PIXI.Container();
      this.drawModernCardBg(bgRoot, cellW, cardH, slot.unlocked ? 'normal' : 'locked');
      cell.addChild(bgRoot);

      const badgeSize = Math.round(cellW * 0.66);
      const badgeMount = new PIXI.Container();
      badgeMount.position.set(-badgeSize / 2, 26);
      cell.addChild(badgeMount);

      const mountBadge = (tex: PIXI.Texture | null): void => {
        if (badgeMount.destroyed) return;
        mountBowlBadgeIcon(badgeMount, slot.badge, tex, badgeSize, {
          locked: !slot.unlocked,
          spriteScale: 0.9,
          spriteOffsetY: -2,
        });
      };

      const cached = TextureCache.get(slot.textureKey) ?? null;
      mountBadge(cached);
      if (!cached) {
        jobs.push({
          y,
          textureKey: slot.textureKey,
          assetCandidates: [slot.badge.asset],
          onLoaded: (tex) => mountBadge(tex),
        });
      }

      const levelLabel = new PIXI.Text(`第${slot.badge.levelNumber}关`, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 15,
        fill: slot.unlocked ? 0x9c6533 : 0x9b8670,
        fontWeight: '800',
      });
      levelLabel.anchor.set(0.5);
      levelLabel.resolution = 2;
      levelLabel.position.set(0, cardH - 50);
      cell.addChild(levelLabel);

      const title = this.createCellLabel(slot.unlocked ? slot.badge.title : '未获得', slot.unlocked, 17);
      title.position.set(0, cardH - 32);
      if (title.width > cellW - 22) title.scale.set((cellW - 22) / title.width);
      cell.addChild(title);

      this.gridCells.push({ container: cell, y, h: rowH });
      this.gridRoot.addChild(cell);
    });

    this.updateGridVisibility();
    return jobs;
  }

  // ==================== 4. 冰饮制作 ====================

  private getDrinkRecipeSlots(): DrinkRecipeCatalogSlot[] {
    const state = PersistService.readJSON<DailyLimitedRewardState>(DAILY_LIMITED_REWARD_STATE_KEY);
    const claimed = state?.claimedRecipeDateByTheme ?? {};
    return DAILY_LIMITED_LEVELS.map((level) => ({
      themeId: level.themeId,
      title: level.recipeCard.catalogTitle,
      subtitle: level.recipeCard.catalogSubtitle,
      textureKey: level.recipeCard.textureKey,
      asset: level.recipeCard.path,
      unlocked: !!claimed[level.themeId],
    }));
  }

  private buildDrinkRecipeGrid(slots: DrinkRecipeCatalogSlot[]): HydrateJob[] {
    destroyContainerChildren(this.gridRoot);
    this.gridCells.length = 0;
    this.skinCardViews.length = 0;

    if (slots.length === 0) {
      this.maxScrollY = 0;
      this.setScrollY(0);
      const empty = new PIXI.Text('通关「每日限定」即可收入专属冰饮配方', {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 22,
        fill: 0x8a5b32,
        fontWeight: '800',
        align: 'center',
      });
      empty.anchor.set(0.5, 0);
      empty.resolution = 2;
      empty.position.set(Game.logicWidth / 2, 120);
      this.gridRoot.addChild(empty);
      return [];
    }

    const W = Game.logicWidth;
    const cellW = Math.floor((W - GRID_PAD_X * 2 - GRID_GAP * (GRID_COLS - 1)) / GRID_COLS);
    const cardH = Math.round(cellW * 1.24);
    const rowH = cardH + ROW_GAP_Y;
    const rowCount = Math.ceil(slots.length / GRID_COLS);
    const viewH = Math.max(120, this.gridBottom - this.gridTop);
    this.maxScrollY = Math.max(0, rowCount * rowH + ROW_GAP_Y - viewH);
    this.setScrollY(Math.min(this.scrollY, this.maxScrollY));

    const jobs: HydrateJob[] = [];

    slots.forEach((slot, i) => {
      const col = i % GRID_COLS;
      const row = Math.floor(i / GRID_COLS);
      const x = GRID_PAD_X + col * (cellW + GRID_GAP);
      const y = ROW_GAP_Y + row * rowH;

      const cell = new PIXI.Container();
      cell.position.set(x + cellW / 2, y);

      const bgRoot = new PIXI.Container();
      this.drawModernCardBg(bgRoot, cellW, cardH, 'normal');
      cell.addChild(bgRoot);

      const thumbRoot = new PIXI.Container();
      const thumbAreaH = Math.round(cardH * 0.72);
      cell.addChild(thumbRoot);

      const mountThumb = (tex: PIXI.Texture): void => {
        if (thumbRoot.destroyed) return;
        destroyContainerChildren(thumbRoot);
        const sp = new PIXI.Sprite(tex);
        sp.anchor.set(0.5);
        const sc = Math.min((cellW - 26) / tex.width, (thumbAreaH - 16) / tex.height);
        sp.scale.set(sc);
        sp.position.set(0, Math.round(thumbAreaH * 0.5 + 8));
        thumbRoot.addChild(sp);
      };

      const cached = TextureCache.get(slot.textureKey);
      if (cached && cached.width > 2) {
        mountThumb(cached);
      } else {
        jobs.push({
          y,
          textureKey: slot.textureKey,
          assetCandidates: [slot.asset],
          onLoaded: mountThumb,
        });
      }

      const title = this.createCellLabel(slot.title, true, 17);
      title.position.set(0, cardH - 54);
      if (title.width > cellW - 20) title.scale.set((cellW - 20) / title.width);
      cell.addChild(title);

      const sub = new PIXI.Text(slot.subtitle, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 14,
        fill: 0x8f6236,
        fontWeight: '700',
      });
      sub.anchor.set(0.5);
      sub.resolution = 2;
      sub.position.set(0, cardH - 28);
      if (sub.width > cellW - 20) sub.scale.set((cellW - 20) / sub.width);
      cell.addChild(sub);

      cell.eventMode = 'static';
      cell.cursor = 'pointer';
      cell.hitArea = new PIXI.Rectangle(-cellW / 2, 0, cellW, cardH);
      cell.on('pointertap', () => {
        if (this.isTapBlockedByScroll()) return;
        AudioManager.playButtonSound();
        void this.showRecipePreview(slot);
      });

      this.gridCells.push({ container: cell, y, h: rowH });
      this.gridRoot.addChild(cell);
    });

    this.updateGridVisibility();
    return jobs;
  }

  private async showRecipePreview(slot: DrinkRecipeCatalogSlot): Promise<void> {
    await loadDailyRecipesSubpackage();
    let tex: PIXI.Texture | null = TextureCache.get(slot.textureKey) ?? null;
    if (!tex) {
      tex = (await TextureCache.load(slot.textureKey, slot.asset)) ?? null;
      if (tex) this.loadedContentTextureKeys.add(slot.textureKey);
    }
    if (!tex || !this.active) return;

    const W = Game.logicWidth;
    const H = Game.logicHeight;
    this.destroyRecipePreview();

    const preview = new PIXI.Container();
    this.recipePreview = preview;
    preview.eventMode = 'static';
    preview.cursor = 'pointer';
    preview.addChild(createFullBleedDim(0.76, 0x080808));

    const sp = new PIXI.Sprite(tex);
    sp.anchor.set(0.5);
    const sc = Math.min((W * 0.84) / tex.width, (H * 0.72) / tex.height);
    sp.scale.set(sc);
    sp.position.set(W / 2, H / 2);
    preview.addChild(sp);

    const close = new PIXI.Text('点击任意处关闭', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 22,
      fill: 0xfff8e6,
      fontWeight: '900',
      stroke: 0x2d1a12,
      strokeThickness: 4,
    });
    close.anchor.set(0.5);
    close.resolution = 2;
    close.position.set(W / 2, Math.min(H * 0.9, H / 2 + (tex.height * sc) / 2 + 42));
    preview.addChild(close);

    preview.on('pointertap', () => this.destroyRecipePreview());
    this.container.addChild(preview);
  }

  private destroyRecipePreview(): void {
    if (!this.recipePreview) return;
    this.recipePreview.parent?.removeChild(this.recipePreview);
    this.recipePreview.destroy({ children: true });
    this.recipePreview = null;
  }

  private createCellLabel(text: string, unlocked: boolean, fontSize = 18): PIXI.Text {
    const lb = new PIXI.Text(text, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize,
      fill: unlocked ? 0x4d2810 : 0x8f7962,
      fontWeight: '900',
    });
    lb.anchor.set(0.5);
    lb.resolution = 2;
    return lb;
  }
}
