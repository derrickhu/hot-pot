import * as PIXI from 'pixi.js';
import {
  COSMETIC_CATALOG,
  GACHA_V2_IMAGES_ROOT,
  TICKET_EXCHANGE_STAR_TOKENS,
  type BearHatSkinId,
  type CosmeticCategory,
  type CosmeticDef,
  type FruitBladeSkinId,
} from '@/config/cosmetics';
import type { BowlRimKey, BowlSoupKey } from '@/config/bowlSkins';
import {
  GACHA_PITY_THRESHOLD,
  GACHA_PULL_COST,
  GACHA_TEN_PULL_COST,
  type GachaRarity,
} from '@/config/economy';
import { AudioManager } from '@/core/AudioManager';
import { Game } from '@/core/Game';
import { Haptics } from '@/core/Haptics';
import { PublishHub } from '@/core/PublishHub';
import type { Scene } from '@/core/SceneManager';
import { SceneManager } from '@/core/SceneManager';
import {
  getEquippedBowlRimKey,
  getEquippedBowlSoupKey,
  toggleEquippedBowlRimKey,
  toggleEquippedBowlSoupKey,
} from '@/game/BowlSkinState';
import {
  exchangeCosmeticWithStarTokens,
  exchangeUniversalTicketWithStarTokens,
  getCosmeticStar,
  getEquippedBearHatId,
  getEquippedFruitBladeId,
  getStarTokenBalance,
  getTotalOwnedCosmetics,
  isCosmeticOwned,
  toggleEquippedBearHatId,
  toggleEquippedFruitBladeId,
} from '@/game/CosmeticCollectionState';
import { getFruitShopStarSummary } from '@/game/CrossModeSynergy';
import {
  getGachaPullsUntilRare,
  pullGachaOnce,
  pullGachaTen,
  type GachaBatchPullResult,
  type GachaPullResult,
  type GachaResolvedDrop,
} from '@/game/GachaState';
import { getUniversalToolTicketCount } from '@/game/UniversalToolTickets';
import { addCoins, getCoinBalance } from '@/game/Wallet';
import {
  CoinBar,
  COIN_ICON_TEXTURE_KEY,
  COIN_ICON_TEXTURE_PATH,
  createCoinIcon,
} from '@/gameobjects/CoinBar';
import {
  GACHA_CAPSULE_R_ICON_KEY,
  GACHA_CAPSULE_R_ICON_PATH,
  GACHA_CAPSULE_SR_ICON_KEY,
  GACHA_CAPSULE_SR_ICON_PATH,
  GACHA_CAPSULE_SSR_ICON_KEY,
  GACHA_CAPSULE_SSR_ICON_PATH,
  GACHA_STAR_TOKEN_ICON_KEY,
  GACHA_STAR_TOKEN_ICON_PATH,
  GACHA_SUPER_BUNDLE_ICON_KEY,
  GACHA_SUPER_BUNDLE_ICON_PATH,
  GACHA_UNIVERSAL_TICKET_ICON_KEY,
  GACHA_UNIVERSAL_TICKET_ICON_PATH,
} from '@/utils/gachaRewardIcons';
import { gameTopBarY, GAME_TOP_BAR_BACK_X, GAME_TOP_BAR_COIN_X } from '@/utils/gameTopBarLayout';
import { loadBowlSubpackage, loadGachaAssetsSubpackage } from '@/utils/loadBowlSubpackage';
import {
  createFullBleedDim,
  createStorybookCtaPill,
  preloadStorybookModalBoardsV2,
} from '@/utils/storybookModalBoards';
import {
  attachStorybookPressScale,
  createSoftWarmAuraSprite,
  createStorybookCloseButton,
  STORYBOOK_FONT_FAMILY,
} from '@/utils/storybookUiKit';
import { TextureCache } from '@/utils/TextureCache';
import { isWxDevtoolsSimulator } from '@/utils/wxMinigameEnv';

const GACHA_BG_V2_KEY = 'gacha_v2_workshop_bg';
const GACHA_BG_V2_PATH = `${GACHA_V2_IMAGES_ROOT}/gacha_workshop_bg_v2.jpg`;
const GACHA_MACHINE_V2_KEY = 'gacha_v2_machine';
const GACHA_MACHINE_V2_PATH = `${GACHA_V2_IMAGES_ROOT}/gacha_machine_v2.png`;
const GACHA_LEVER_V2_KEY = 'gacha_v2_lever';
const GACHA_LEVER_V2_PATH = `${GACHA_V2_IMAGES_ROOT}/gacha_lever_v2.png`;
const GACHA_BACK_BTN_KEY = 'gacha_back_btn';
const GACHA_BACK_BTN_PATH = 'assets/images/gameplay_back_button.png';

/** 独立黄铜摇杆相对自身贴图的旋转轴心（实测 0.188, 0.786） */
const LEVER_PIVOT_NX = 0.188;
const LEVER_PIVOT_NY = 0.786;
/** 摇杆在扭蛋机贴图上的安装孔相对中心偏移（精确覆盖右侧黄铜插座） */
const MACHINE_SOCKET_DX = 0.405;
const MACHINE_SOCKET_DY = 0.268;
/** 出蛋口相对机身中心的纵向偏移 */
const MACHINE_CHUTE_DY = 0.285;

const GM_ADD_COINS_AMOUNT = 500;

interface RarityTheme {
  readonly label: string;
  readonly bgFill: number;
  readonly border: number;
  readonly glow: number;
  readonly badgeFill: number;
  readonly textColor: number;
}

const RARITY_THEMES: Record<GachaRarity, RarityTheme> = {
  R: {
    label: '翡翠',
    bgFill: 0xf0fbf2,
    border: 0x3eb368,
    glow: 0x62e88a,
    badgeFill: 0x329c57,
    textColor: 0x1e6b38,
  },
  SR: {
    label: '典藏 SR',
    bgFill: 0xf7f0ff,
    border: 0x914de8,
    glow: 0xc280ff,
    badgeFill: 0x823ad9,
    textColor: 0x5b21a8,
  },
  SSR: {
    label: '传说 SSR',
    bgFill: 0xfff8df,
    border: 0xf09d18,
    glow: 0xffd84a,
    badgeFill: 0xe67e12,
    textColor: 0x8a3a08,
  },
};

function destroyContainerChildren(c: PIXI.Container): void {
  const list = c.removeChildren();
  for (const child of list) {
    if (!child.destroyed) child.destroy({ children: true });
  }
}

/**
 * 全新「夏日鲜果扭蛋工坊」v2：
 * - 100% 统一暖木手绘水果绘本风格（全出血果坊吧台背景 + 鲜果玻璃球扭蛋机 + 独立可动黄铜摇杆）
 * - 彻底消灭价格倒挂与单抽低效：单抽 50 币 / 十连 450 币（9折·必出金蛋）+ 10 抽硬保底进度条
 * - 五幕式抽卡仪式（拉杆蓄力 → 紫变金惊喜假动作反转 → 出蛋彗星落阵 → 新藏品全屏聚光一键穿戴 → 2×5 庆典结算）
 * - 内置「藏品图鉴与星光果徽兑换亭」：12 款跨玩法真实穿戴藏品（捞水果典藏碗/汤 + 果切炫彩刀光 + 果茶店小熊头饰）+ 25果徽换万能券零死货币出口
 */
export class GachaScene implements Scene {
  readonly name = 'gacha';
  readonly container = new PIXI.Container();

  private readonly bgRoot = new PIXI.Container();
  private readonly bgSprite = new PIXI.Sprite();
  private readonly bgRays = new PIXI.Container();
  private readonly ambientLayer = new PIXI.Container();
  private readonly machineStageRoot = new PIXI.Container();
  private readonly machineBodyRoot = new PIXI.Container();
  private readonly machineAuraSprite = createSoftWarmAuraSprite(460, 0xffe07a, 0.55);
  private readonly machineSprite = new PIXI.Sprite();
  private readonly leverSprite = new PIXI.Sprite();
  private readonly chuteGlow = new PIXI.Graphics();

  private readonly headerRoot = new PIXI.Container();
  private readonly backButtonRoot = new PIXI.Container();
  private readonly backButtonSprite = new PIXI.Sprite();
  private readonly coinBar = new CoinBar();
  private readonly ticketPillRoot = new PIXI.Container();
  private readonly ticketPillText: PIXI.Text;
  private readonly shopStarPillRoot = new PIXI.Container();
  private readonly gmButtonRoot = new PIXI.Container();

  private readonly controlsRoot = new PIXI.Container();
  private readonly pityRoot = new PIXI.Container();
  private readonly buttonsRoot = new PIXI.Container();
  private readonly previewDockRoot = new PIXI.Container();

  private readonly ceremonyLayer = new PIXI.Container();
  private readonly modalLayer = new PIXI.Container();
  private readonly toastLayer = new PIXI.Container();

  private readonly ambientMotes: Array<{ node: PIXI.Graphics; baseX: number; baseY: number; speed: number; phase: number }> = [];
  private readonly transientTickers = new Set<(dt: number) => void>();
  private readonly mainTick = (): void => this.onUpdate();

  private texturesPromise: Promise<void> | null = null;
  private active = false;
  private animTime = 0;
  private leverBaseRotation = 0;
  private machineBaseY = 0;
  private machineDispW = 340;
  private machineDispH = 560;
  private ceremonyActive = false;
  private skipCeremonyHandler: (() => void) | null = null;
  private exchangeTab: 'all' | 'bowl' | 'blade' | 'bear' = 'all';

  constructor() {
    this.container.sortableChildren = true;
    this.ticketPillText = new PIXI.Text('0', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 22,
      fill: 0x5c2b10,
      fontWeight: '900',
    });
    this.ticketPillText.anchor.set(0, 0.5);
    this.ticketPillText.resolution = 2;

    this.buildSkeleton();
  }

  async prepare(): Promise<void> {
    if (!this.texturesPromise) {
      this.texturesPromise = this.preloadTextures().catch((err) => {
        this.texturesPromise = null;
        console.warn('[GachaScene] preload failed', err);
      });
    }
    await this.texturesPromise;
  }

  private async preloadTextures(): Promise<void> {
    await Promise.all([
      loadGachaAssetsSubpackage(),
      loadBowlSubpackage(),
      preloadStorybookModalBoardsV2(),
    ]);
    const jobs: Array<Promise<unknown>> = [
      TextureCache.load(GACHA_BG_V2_KEY, GACHA_BG_V2_PATH),
      TextureCache.load(GACHA_MACHINE_V2_KEY, GACHA_MACHINE_V2_PATH),
      TextureCache.load(GACHA_LEVER_V2_KEY, GACHA_LEVER_V2_PATH),
      TextureCache.load(GACHA_BACK_BTN_KEY, GACHA_BACK_BTN_PATH),
      TextureCache.load(COIN_ICON_TEXTURE_KEY, COIN_ICON_TEXTURE_PATH),
      TextureCache.load(GACHA_CAPSULE_R_ICON_KEY, GACHA_CAPSULE_R_ICON_PATH),
      TextureCache.load(GACHA_CAPSULE_SR_ICON_KEY, GACHA_CAPSULE_SR_ICON_PATH),
      TextureCache.load(GACHA_CAPSULE_SSR_ICON_KEY, GACHA_CAPSULE_SSR_ICON_PATH),
      TextureCache.load(GACHA_UNIVERSAL_TICKET_ICON_KEY, GACHA_UNIVERSAL_TICKET_ICON_PATH),
      TextureCache.load(GACHA_STAR_TOKEN_ICON_KEY, GACHA_STAR_TOKEN_ICON_PATH),
      TextureCache.load(GACHA_SUPER_BUNDLE_ICON_KEY, GACHA_SUPER_BUNDLE_ICON_PATH),
      ...COSMETIC_CATALOG.filter((c) => c.imagePath && c.textureKey).map((c) =>
        TextureCache.load(c.textureKey!, c.imagePath!),
      ),
    ];
    await Promise.all(jobs);
    this.applyLoadedTextures();
  }

  onEnter(): void {
    this.active = true;
    this.ceremonyActive = false;
    this.skipCeremonyHandler = null;
    this.clearCeremony();
    this.closeModal();
    void this.prepare().then(() => {
      if (!this.active) return;
      this.applyLoadedTextures();
      this.refreshAllUi();
    });
    this.refreshAllUi();
    Game.ticker.add(this.mainTick);
  }

  onExit(): void {
    this.active = false;
    this.ceremonyActive = false;
    this.skipCeremonyHandler = null;
    Game.ticker.remove(this.mainTick);
    this.clearTransientTickers();
    this.clearCeremony();
    this.closeModal();
    destroyContainerChildren(this.toastLayer);
  }

  private addTransientTicker(fn: (dt: number) => void): void {
    this.transientTickers.add(fn);
  }

  private removeTransientTicker(fn: (dt: number) => void): void {
    this.transientTickers.delete(fn);
  }

  private clearTransientTickers(): void {
    this.transientTickers.clear();
  }

  private buildSkeleton(): void {
    const W = Game.logicWidth;
    const H = Game.logicHeight;
    const isCompact = H < 1420;
    const top = Game.safeTop;

    // 1. 全出血暖阳背景与缓慢旋转阳光射线
    const fallbackBg = new PIXI.Graphics();
    fallbackBg.beginFill(0xfbf0db, 1);
    fallbackBg.drawRect(-200, 0, W + 400, H);
    fallbackBg.endFill();
    this.bgRoot.addChild(fallbackBg, this.bgSprite);

    this.buildAmbientRays();
    this.bgRays.position.set(W / 2, Math.round(H * (isCompact ? 0.41 : 0.43)));
    this.bgRoot.addChild(this.bgRays, this.ambientLayer);
    this.buildAmbientMotes(W, H);
    this.bgRoot.zIndex = 0;
    this.container.addChild(this.bgRoot);

    // 2. 居中扭蛋机舞台（稳稳坐在胡桃木工坊展台台面上，扎实有分量）
    this.machineBaseY = Math.round(H * (isCompact ? 0.48 : 0.495));
    this.machineStageRoot.position.set(W / 2, this.machineBaseY);
    this.machineStageRoot.zIndex = 4;

    const shadow = new PIXI.Graphics();
    shadow.beginFill(0x4a2409, 0.32);
    shadow.drawEllipse(0, isCompact ? 198 : 254, isCompact ? 156 : 196, isCompact ? 24 : 30);
    shadow.endFill();
    this.machineStageRoot.addChild(shadow);

    this.machineAuraSprite.blendMode = PIXI.BLEND_MODES.ADD;
    this.machineAuraSprite.position.set(0, -48);
    this.machineStageRoot.addChild(this.machineAuraSprite);

    this.machineSprite.anchor.set(0.5);
    this.leverSprite.anchor.set(LEVER_PIVOT_NX, LEVER_PIVOT_NY);
    this.chuteGlow.blendMode = PIXI.BLEND_MODES.ADD;
    // 摇杆叠放在机身插座正前方，黄铜轴心严丝合缝盖住安装圆孔！
    this.machineBodyRoot.addChild(this.machineSprite, this.leverSprite, this.chuteGlow);
    this.machineStageRoot.addChild(this.machineBodyRoot);
    this.container.addChild(this.machineStageRoot);

    // 3. 顶栏与标题区（严格安全区避让，GM 严禁压金币）
    this.headerRoot.zIndex = 10;
    this.buildHeader(W, H, top, isCompact);
    this.container.addChild(this.headerRoot);

    // 4. 底部控制台：保底条 + 双抽钮（单抽50 / 十连450）+ 精选藏品与兑换亭入口
    this.controlsRoot.zIndex = 12;
    const dockBottom = H - (isCompact ? 22 : 40);
    this.previewDockRoot.position.set(W / 2, dockBottom - (isCompact ? 50 : 58));
    this.buttonsRoot.position.set(W / 2, this.previewDockRoot.y - (isCompact ? 104 : 122));
    this.pityRoot.position.set(W / 2, this.buttonsRoot.y - (isCompact ? 62 : 70));
    this.controlsRoot.addChild(this.pityRoot, this.buttonsRoot, this.previewDockRoot);
    this.container.addChild(this.controlsRoot);

    // 5. 五幕抽卡演出层 / 弹窗层 / Toast 层
    this.ceremonyLayer.zIndex = 50;
    this.modalLayer.zIndex = 80;
    this.toastLayer.zIndex = 100;
    this.container.addChild(this.ceremonyLayer, this.modalLayer, this.toastLayer);
  }

  private buildAmbientRays(): void {
    const g = new PIXI.Graphics();
    const count = 12;
    for (let i = 0; i < count; i += 1) {
      const a0 = (i / count) * Math.PI * 2;
      const a1 = a0 + Math.PI / count * 0.55;
      g.beginFill(0xfff1b0, 0.16);
      g.moveTo(0, 0);
      g.lineTo(Math.cos(a0) * 440, Math.sin(a0) * 440);
      g.lineTo(Math.cos(a1) * 440, Math.sin(a1) * 440);
      g.closePath();
      g.endFill();
    }
    this.bgRays.addChild(g);
  }

  private buildAmbientMotes(W: number, H: number): void {
    for (let i = 0; i < 12; i += 1) {
      const mote = new PIXI.Graphics();
      const col = i % 3 === 0 ? 0xffe478 : i % 3 === 1 ? 0xffffff : 0xffc4e1;
      const r = 3 + (i % 3) * 1.6;
      mote.beginFill(col, 0.8);
      mote.drawCircle(0, 0, r);
      mote.endFill();
      const bx = 90 + ((i * 113) % (W - 180));
      const by = Math.round(H * 0.22) + ((i * 79) % Math.round(H * 0.42));
      mote.position.set(bx, by);
      this.ambientLayer.addChild(mote);
      this.ambientMotes.push({
        node: mote,
        baseX: bx,
        baseY: by,
        speed: 0.7 + (i % 4) * 0.22,
        phase: i * 0.85,
      });
    }
  }

  private buildHeader(W: number, H: number, top: number, isCompact: boolean): void {
    const barY = gameTopBarY(top);

    // 返回按钮
    this.backButtonRoot.position.set(GAME_TOP_BAR_BACK_X, barY);
    this.backButtonRoot.eventMode = 'static';
    this.backButtonRoot.cursor = 'pointer';
    this.backButtonRoot.hitArea = new PIXI.Circle(0, 0, 38);
    attachStorybookPressScale(this.backButtonRoot, 1);
    this.backButtonSprite.anchor.set(0.5);
    this.backButtonRoot.addChild(this.backButtonSprite);
    this.backButtonRoot.on('pointertap', () => {
      if (this.ceremonyActive) return;
      AudioManager.playButtonSound();
      SceneManager.switchTo('home');
    });
    this.headerRoot.addChild(this.backButtonRoot);

    // 金币条
    this.coinBar.position.set(GAME_TOP_BAR_COIN_X, barY);
    this.headerRoot.addChild(this.coinBar);

    // 万能道具券紧凑胶囊（与金币条留足清晰呼吸间距，安全避让微信胶囊！）
    this.ticketPillRoot.position.set(GAME_TOP_BAR_COIN_X + 226, barY);
    this.ticketPillRoot.eventMode = 'static';
    this.ticketPillRoot.cursor = 'pointer';
    this.ticketPillRoot.on('pointertap', () => {
      AudioManager.playButtonSound();
      this.showToast('万能道具券：4 大玩法全部道具通用，点击道具即刻免费释放！');
    });
    this.headerRoot.addChild(this.ticketPillRoot);

    // GM 仅在开发者工具可见，放在右侧胶囊下方绝不与金币重叠！
    if (isWxDevtoolsSimulator() || PublishHub.isGmAllowed()) {
      const gmBtn = new PIXI.Container();
      const gw = 104;
      const gh = 36;
      const bg = new PIXI.Graphics();
      bg.beginFill(0x475569, 0.92);
      bg.lineStyle(2, 0xffe599, 0.9);
      bg.drawRoundedRect(-gw / 2, -gh / 2, gw, gh, gh / 2);
      bg.endFill();
      const txt = new PIXI.Text(`GM +${GM_ADD_COINS_AMOUNT}`, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 16,
        fill: 0xfff5cc,
        fontWeight: '900',
      });
      txt.anchor.set(0.5);
      txt.resolution = 2;
      gmBtn.addChild(bg, txt);
      gmBtn.eventMode = 'static';
      gmBtn.cursor = 'pointer';
      gmBtn.hitArea = new PIXI.Rectangle(-gw / 2 - 4, -gh / 2 - 4, gw + 8, gh + 8);
      attachStorybookPressScale(gmBtn, 1);
      gmBtn.on('pointertap', () => {
        AudioManager.playButtonSound();
        addCoins(GM_ADD_COINS_AMOUNT);
        this.coinBar.refresh();
        this.coinBar.bump();
        this.refreshButtons();
        this.showToast(`GM 已补充 +${GM_ADD_COINS_AMOUNT} 金币`);
      });
      this.gmButtonRoot.addChild(gmBtn);
      this.gmButtonRoot.position.set(W - 68, barY + 72);
      this.headerRoot.addChild(this.gmButtonRoot);
    }

    // 居中绘本主标题「鲜果扭蛋工坊」
    const titleY = barY + (isCompact ? 62 : 76);
    const title = new PIXI.Text('鲜果扭蛋工坊', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: isCompact ? 40 : 46,
      fill: 0xffe454,
      fontWeight: '900',
      stroke: 0x5c2b10,
      strokeThickness: 8,
      lineJoin: 'round',
      dropShadow: true,
      dropShadowColor: 0x421a06,
      dropShadowAlpha: 0.35,
      dropShadowDistance: 4,
      dropShadowBlur: 3,
    });
    title.anchor.set(0.5);
    title.resolution = 2;
    title.position.set(W / 2, titleY);
    this.headerRoot.addChild(title);

    // 标题下方「果坊星级 × 藏品 × 星光果徽」互动胶囊
    this.shopStarPillRoot.position.set(W / 2, titleY + (isCompact ? 42 : 48));
    this.shopStarPillRoot.eventMode = 'static';
    this.shopStarPillRoot.cursor = 'pointer';
    attachStorybookPressScale(this.shopStarPillRoot, 1);
    this.shopStarPillRoot.on('pointertap', () => {
      if (this.ceremonyActive) return;
      AudioManager.playButtonSound();
      this.openCollectionExchangeModal();
    });
    this.headerRoot.addChild(this.shopStarPillRoot);
  }

  private applyLoadedTextures(): void {
    const W = Game.logicWidth;
    const H = Game.logicHeight;
    const isCompact = H < 1420;

    // 背景 cover 全出血铺满（兼容 19.5:9 与 9:16，零两侧白边！）
    const bgTex = TextureCache.get(GACHA_BG_V2_KEY);
    if (bgTex && bgTex.width > 2) {
      this.bgSprite.texture = bgTex;
      this.bgSprite.anchor.set(0.5);
      const bleedX = Math.ceil(Math.max(0, Game.stageOffsetX) / Math.max(0.01, Game.scale)) + 20;
      const targetW = W + bleedX * 2;
      const sc = Math.max(targetW / bgTex.width, H / bgTex.height);
      this.bgSprite.scale.set(sc);
      this.bgSprite.position.set(W / 2, H / 2);
    }

    const backTex = TextureCache.get(GACHA_BACK_BTN_KEY);
    if (backTex && backTex.width > 2) {
      this.backButtonSprite.texture = backTex;
      this.backButtonSprite.scale.set(54 / Math.max(backTex.width, backTex.height));
    }

    // 居中鲜果扭蛋机主体（放大饱满坐实台面）+ 独立黄铜摇杆精准挂接
    const mTex = TextureCache.get(GACHA_MACHINE_V2_KEY);
    if (mTex && mTex.width > 2) {
      this.machineSprite.texture = mTex;
      const maxH = isCompact ? 446 : 566;
      const maxW = isCompact ? 372 : 454;
      const sc = Math.min(maxW / mTex.width, maxH / mTex.height);
      this.machineSprite.scale.set(sc);
      this.machineDispW = mTex.width * sc;
      this.machineDispH = mTex.height * sc;
    }

    const lTex = TextureCache.get(GACHA_LEVER_V2_KEY);
    if (lTex && lTex.width > 2) {
      this.leverSprite.texture = lTex;
      const targetLeverW = this.machineDispW * 0.42;
      const lsc = targetLeverW / lTex.width;
      this.leverSprite.scale.set(lsc);
      this.leverSprite.position.set(
        this.machineDispW * MACHINE_SOCKET_DX,
        this.machineDispH * MACHINE_SOCKET_DY,
      );
      this.leverBaseRotation = 0;
      this.leverSprite.rotation = this.leverBaseRotation;
    }

    this.coinBar.refreshIcon();
  }

  private refreshAllUi(): void {
    this.coinBar.refresh();
    this.refreshTicketPill();
    this.refreshShopStarPill();
    this.refreshPityBar();
    this.refreshButtons();
    this.refreshPreviewDock();
  }

  private refreshTicketPill(): void {
    destroyContainerChildren(this.ticketPillRoot);
    const tickets = getUniversalToolTicketCount();
    const w = 138;
    const h = 44;
    const bg = new PIXI.Graphics();
    bg.beginFill(0x4a2208, 0.22);
    bg.drawRoundedRect(-w / 2 + 1, -h / 2 + 3, w, h, h / 2);
    bg.endFill();
    bg.beginFill(0xfff9ea, 0.96);
    bg.lineStyle(3, 0x5c3012, 1);
    bg.drawRoundedRect(-w / 2, -h / 2, w, h, h / 2);
    bg.endFill();
    this.ticketPillRoot.addChild(bg);

    const tTex = TextureCache.get(GACHA_UNIVERSAL_TICKET_ICON_KEY);
    if (tTex && tTex.width > 2) {
      const sp = new PIXI.Sprite(tTex);
      sp.anchor.set(0.5);
      sp.scale.set(36 / Math.max(tTex.width, tTex.height));
      sp.position.set(-w / 2 + 24, 0);
      this.ticketPillRoot.addChild(sp);
    }

    const lbl = new PIXI.Text(`券 ${tickets}`, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 20,
      fill: 0x22689c,
      fontWeight: '900',
    });
    lbl.anchor.set(0, 0.5);
    lbl.resolution = 2;
    lbl.position.set(-w / 2 + 46, 0);
    this.ticketPillRoot.addChild(lbl);
    this.ticketPillRoot.hitArea = new PIXI.Rectangle(-w / 2, -h / 2, w, h);
  }

  private refreshShopStarPill(): void {
    destroyContainerChildren(this.shopStarPillRoot);
    const star = getFruitShopStarSummary();
    const owned = getTotalOwnedCosmetics();
    const tokens = getStarTokenBalance();
    const labelStr = `★${star.starLevel} ${star.title}  ·  藏品 ${owned}/${COSMETIC_CATALOG.length}  ·  果徽 ${tokens}`;
    const txt = new PIXI.Text(labelStr, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 18,
      fill: 0xfff8df,
      fontWeight: '900',
      stroke: 0x4c240c,
      strokeThickness: 3.5,
      lineJoin: 'round',
    });
    txt.anchor.set(0.5);
    txt.resolution = 2;
    const pw = Math.min(Game.logicWidth - 48, Math.max(380, Math.ceil(txt.width + 44)));
    const ph = 36;
    const bg = new PIXI.Graphics();
    bg.beginFill(0x5c3216, 0.88);
    bg.lineStyle(2.5, 0xf2c97d, 0.92);
    bg.drawRoundedRect(-pw / 2, -ph / 2, pw, ph, ph / 2);
    bg.endFill();
    if (txt.width > pw - 24) txt.scale.set((pw - 24) / txt.width);
    this.shopStarPillRoot.addChild(bg, txt);
    this.shopStarPillRoot.hitArea = new PIXI.Rectangle(-pw / 2, -ph / 2, pw, ph);
  }

  private refreshPityBar(): void {
    destroyContainerChildren(this.pityRoot);
    const remain = getGachaPullsUntilRare();
    const filled = GACHA_PITY_THRESHOLD - remain;
    const ratio = Math.max(0, Math.min(1, filled / GACHA_PITY_THRESHOLD));
    const pw = 490;
    const ph = 34;

    const bg = new PIXI.Graphics();
    bg.beginFill(0x3b1c08, 0.72);
    bg.lineStyle(2.5, 0xf3cb7e, 0.92);
    bg.drawRoundedRect(-pw / 2, -ph / 2, pw, ph, ph / 2);
    bg.endFill();

    if (ratio > 0) {
      const innerW = Math.max(ph - 8, (pw - 8) * ratio);
      bg.lineStyle(0);
      bg.beginFill(remain <= 2 ? 0xffb31c : 0x56c96c, 0.95);
      bg.drawRoundedRect(-pw / 2 + 4, -ph / 2 + 4, innerW, ph - 8, (ph - 8) / 2);
      bg.endFill();
    }
    this.pityRoot.addChild(bg);

    const text = new PIXI.Text(
      remain === 1
        ? '★ 下一发必出传说金蛋 SSR！ ★'
        : `再抽 ${remain} 次必出传说金蛋 · 4玩法道具全通用`,
      {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 18,
        fill: remain <= 2 ? 0xfff58a : 0xfffaf0,
        fontWeight: '900',
        stroke: 0x451f08,
        strokeThickness: 4,
        lineJoin: 'round',
      },
    );
    text.anchor.set(0.5);
    text.resolution = 2;
    this.pityRoot.addChild(text);
  }

  private refreshButtons(): void {
    destroyContainerChildren(this.buttonsRoot);
    const balance = getCoinBalance();
    const isCompact = Game.logicHeight < 1420;
    const btnH = isCompact ? 76 : 84;

    // 左：单抽 50 金币（亮蓝立体胶囊）
    const singleW = 266;
    const singleBtn = this.createPullActionButton({
      width: singleW,
      height: btnH,
      title: '抽 1 次',
      cost: GACHA_PULL_COST,
      affordable: balance >= GACHA_PULL_COST,
      variant: 'blue',
      onTap: () => this.triggerSinglePull(),
    });
    singleBtn.position.set(-184, 0);
    this.buttonsRoot.addChild(singleBtn);

    // 右：十连抽 450 金币（流金橙主焦点大钮 + 9折必出金蛋丝带标）
    const tenW = 356;
    const tenBtn = this.createPullActionButton({
      width: tenW,
      height: btnH + 4,
      title: '十连抽',
      cost: GACHA_TEN_PULL_COST,
      affordable: balance >= GACHA_TEN_PULL_COST,
      variant: 'gold',
      ribbonTag: '9折 · 必出金蛋',
      onTap: () => this.triggerTenPull(),
    });
    tenBtn.position.set(148, 0);
    this.buttonsRoot.addChild(tenBtn);
  }

  private createPullActionButton(opts: {
    width: number;
    height: number;
    title: string;
    cost: number;
    affordable: boolean;
    variant: 'blue' | 'gold';
    ribbonTag?: string;
    onTap: () => void;
  }): PIXI.Container {
    const root = new PIXI.Container();
    const { width: w, height: h, variant } = opts;
    const r = h / 2;

    const pal = variant === 'gold'
      ? { shadow: 0x5c2204, lip: 0xc95d0a, fill: 0xff9b1a, hi: 0xffd56b, stroke: 0x4d1e06, textStroke: 0x6b2806 }
      : { shadow: 0x103459, lip: 0x186bb5, fill: 0x34a6f7, hi: 0x8ad5ff, stroke: 0x163d66, textStroke: 0x144070 };

    const bg = new PIXI.Graphics();
    bg.beginFill(pal.shadow, 0.38);
    bg.drawRoundedRect(-w / 2, -h / 2 + 7, w, h, r);
    bg.endFill();
    bg.beginFill(pal.lip, 1);
    bg.lineStyle(4, pal.stroke, 1);
    bg.drawRoundedRect(-w / 2, -h / 2, w, h, r);
    bg.endFill();
    bg.lineStyle(0);
    bg.beginFill(pal.fill, 1);
    bg.drawRoundedRect(-w / 2 + 3, -h / 2 + 2, w - 6, h - 10, r - 2);
    bg.endFill();
    bg.beginFill(pal.hi, 0.48);
    bg.drawRoundedRect(-w / 2 + 16, -h / 2 + 6, w - 32, h * 0.34, r * 0.45);
    bg.endFill();
    root.addChild(bg);

    const title = new PIXI.Text(opts.title, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: variant === 'gold' ? 30 : 27,
      fill: 0xffffff,
      fontWeight: '900',
      stroke: pal.textStroke,
      strokeThickness: 6,
      lineJoin: 'round',
    });
    title.anchor.set(0.5);
    title.resolution = 2;

    const coinIc = createCoinIcon(15);
    const costTxt = new PIXI.Text(`${opts.cost}`, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 25,
      fill: opts.affordable ? 0xfff7b8 : 0xffc2b8,
      fontWeight: '900',
      stroke: pal.textStroke,
      strokeThickness: 5,
      lineJoin: 'round',
    });
    costTxt.anchor.set(0, 0.5);
    costTxt.resolution = 2;

    const pillW = 36 + costTxt.width + 14;
    const totalW = title.width + 14 + pillW;
    const leftX = -totalW / 2;
    title.position.set(leftX + title.width / 2, -3);

    const costPill = new PIXI.Graphics();
    costPill.beginFill(0x3a1804, 0.36);
    costPill.drawRoundedRect(leftX + title.width + 12, -20, pillW, 38, 19);
    costPill.endFill();
    coinIc.position.set(leftX + title.width + 32, -1);
    costTxt.position.set(leftX + title.width + 50, -1);
    root.addChild(costPill, title, coinIc, costTxt);

    if (opts.ribbonTag) {
      const tagTxt = new PIXI.Text(opts.ribbonTag, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 15,
        fill: 0xfff9d6,
        fontWeight: '900',
        stroke: 0x8c1d14,
        strokeThickness: 3,
      });
      tagTxt.anchor.set(0.5);
      tagTxt.resolution = 2;
      const rw = Math.ceil(tagTxt.width + 20);
      const rh = 26;
      const rib = new PIXI.Graphics();
      rib.beginFill(0xe6392e, 1);
      rib.lineStyle(2.2, 0xffe484, 1);
      rib.drawRoundedRect(-rw / 2, -rh / 2, rw, rh, rh / 2);
      rib.endFill();
      const ribWrap = new PIXI.Container();
      ribWrap.addChild(rib, tagTxt);
      ribWrap.position.set(w / 2 - rw / 2 - 12, -h / 2 - 4);
      root.addChild(ribWrap);
    }

    root.eventMode = 'static';
    root.cursor = 'pointer';
    root.hitArea = new PIXI.Rectangle(-w / 2, -h / 2, w, h);
    attachStorybookPressScale(root, 1);
    root.on('pointertap', () => {
      if (this.ceremonyActive) return;
      opts.onTap();
    });
    return root;
  }

  private refreshPreviewDock(): void {
    destroyContainerChildren(this.previewDockRoot);
    const isCompact = Game.logicHeight < 1420;
    const dockW = Game.logicWidth - 36;
    const dockH = isCompact ? 92 : 104;

    const bg = new PIXI.Graphics();
    bg.beginFill(0xfff7e6, 0.94);
    bg.lineStyle(3.5, 0x7a4722, 1);
    bg.drawRoundedRect(-dockW / 2, -dockH / 2, dockW, dockH, 22);
    bg.endFill();
    this.previewDockRoot.addChild(bg);

    // 左侧 4 个当期精选图标：万能券 + 鎏金皇冠 + 皇冠鎏金碗 + 鎏金烈阳刀光
    const featured: Array<{ kind: 'ticket' | 'cosmetic'; cosmeticId?: string; label: string }> = [
      { kind: 'ticket', label: '万能券' },
      { kind: 'cosmetic', cosmeticId: 'cos_bear_fruit_crown', label: '小熊皇冠' },
      { kind: 'cosmetic', cosmeticId: 'cos_rim_royal_honey', label: '鎏金甜碗' },
      { kind: 'cosmetic', cosmeticId: 'cos_blade_solar_gold', label: '烈阳刀光' },
    ];
    const slotW = 114;
    const startX = -dockW / 2 + 68;
    featured.forEach((f, idx) => {
      const cx = startX + idx * slotW;
      const cell = new PIXI.Container();
      cell.position.set(cx, 0);

      const chip = new PIXI.Graphics();
      chip.beginFill(idx === 0 ? 0xe8f6ff : 0xfff0cc, 1);
      chip.lineStyle(2, idx === 0 ? 0x4ca3e0 : 0xe0a23b, 0.85);
      chip.drawRoundedRect(-32, -36, 64, 56, 14);
      chip.endFill();
      cell.addChild(chip);

      if (f.kind === 'ticket') {
        const tex = TextureCache.get(GACHA_UNIVERSAL_TICKET_ICON_KEY);
        if (tex) {
          const sp = new PIXI.Sprite(tex);
          sp.anchor.set(0.5);
          sp.scale.set(50 / Math.max(tex.width, tex.height));
          sp.position.set(0, -8);
          cell.addChild(sp);
        }
      } else if (f.cosmeticId) {
        const def = COSMETIC_CATALOG.find((c) => c.id === f.cosmeticId);
        if (def) {
          const ic = this.createCosmeticThumbNode(def, 48);
          ic.position.set(0, -8);
          cell.addChild(ic);
        }
      }

      const lb = new PIXI.Text(f.label, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 15,
        fill: 0x6b3a16,
        fontWeight: '900',
      });
      lb.anchor.set(0.5);
      lb.resolution = 2;
      lb.position.set(0, 32);
      cell.addChild(lb);
      this.previewDockRoot.addChild(cell);
    });

    // 右侧醒目「图鉴与兑换亭」入口按钮
    const exBtnW = 190;
    const exBtnH = dockH - 22;
    const exBtn = new PIXI.Container();
    exBtn.position.set(dockW / 2 - exBtnW / 2 - 14, 0);
    const eb = new PIXI.Graphics();
    eb.beginFill(0x7e3ad4, 1);
    eb.lineStyle(3, 0x481a82, 1);
    eb.drawRoundedRect(-exBtnW / 2, -exBtnH / 2, exBtnW, exBtnH, 16);
    eb.endFill();
    eb.lineStyle(0);
    eb.beginFill(0xa76ef0, 0.45);
    eb.drawRoundedRect(-exBtnW / 2 + 8, -exBtnH / 2 + 4, exBtnW - 16, exBtnH * 0.36, 10);
    eb.endFill();
    exBtn.addChild(eb);

    const exTitle = new PIXI.Text('藏品 / 兑换亭', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 20,
      fill: 0xffffff,
      fontWeight: '900',
      stroke: 0x3b126e,
      strokeThickness: 4,
    });
    exTitle.anchor.set(0.5);
    exTitle.resolution = 2;
    exTitle.position.set(0, -12);
    exBtn.addChild(exTitle);

    const tokens = getStarTokenBalance();
    const subRow = new PIXI.Container();
    const stTex = TextureCache.get(GACHA_STAR_TOKEN_ICON_KEY);
    if (stTex) {
      const stSp = new PIXI.Sprite(stTex);
      stSp.anchor.set(0.5);
      stSp.scale.set(22 / Math.max(stTex.width, stTex.height));
      stSp.position.set(-40, 0);
      subRow.addChild(stSp);
    }
    const exSub = new PIXI.Text(`果徽 ${tokens} ▸`, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 16,
      fill: 0xffe885,
      fontWeight: '900',
    });
    exSub.anchor.set(0, 0.5);
    exSub.resolution = 2;
    exSub.position.set(-24, 0);
    subRow.addChild(exSub);
    subRow.position.set(0, 16);
    exBtn.addChild(subRow);

    exBtn.eventMode = 'static';
    exBtn.cursor = 'pointer';
    exBtn.hitArea = new PIXI.Rectangle(-exBtnW / 2, -exBtnH / 2, exBtnW, exBtnH);
    attachStorybookPressScale(exBtn, 1);
    exBtn.on('pointertap', () => {
      if (this.ceremonyActive) return;
      AudioManager.playButtonSound();
      this.openCollectionExchangeModal();
    });
    this.previewDockRoot.addChild(exBtn);
  }

  // ==================== 五幕扭蛋仪式（单抽 & 十连） ====================

  private triggerSinglePull(): void {
    const res: GachaPullResult = pullGachaOnce();
    if (!res.ok || !res.drop) {
      this.showToast(`金币不足，单抽需要 ${GACHA_PULL_COST} 金币（4个玩法均可赚金币）`);
      return;
    }
    this.coinBar.refresh();
    this.refreshTicketPill();
    this.refreshShopStarPill();
    this.refreshPityBar();
    this.refreshButtons();
    this.refreshPreviewDock();
    this.playFiveActCeremony([res.drop], false);
  }

  private triggerTenPull(): void {
    const res: GachaBatchPullResult = pullGachaTen();
    if (!res.ok || res.drops.length === 0) {
      this.showToast(`金币不足，十连特惠需要 ${GACHA_TEN_PULL_COST} 金币`);
      return;
    }
    this.coinBar.refresh();
    this.refreshTicketPill();
    this.refreshShopStarPill();
    this.refreshPityBar();
    this.refreshButtons();
    this.refreshPreviewDock();
    this.playFiveActCeremony(res.drops, true);
  }

  private playFiveActCeremony(drops: readonly GachaResolvedDrop[], isTenPull: boolean): void {
    this.clearCeremony();
    this.ceremonyActive = true;
    const W = Game.logicWidth;
    const H = Game.logicHeight;
    const highest: GachaRarity = drops.some((d) => d.rarity === 'SSR')
      ? 'SSR'
      : drops.some((d) => d.rarity === 'SR')
        ? 'SR'
        : 'R';
    const hasFakeOut = drops.some((d) => d.fakeOut);

    // 拦截背景点击，右上角提供常驻「跳过」按钮直达 Act V 结算屏
    const blocker = createFullBleedDim(0.18);
    blocker.eventMode = 'static';
    this.ceremonyLayer.addChild(blocker);

    const fxRoot = new PIXI.Container();
    this.ceremonyLayer.addChild(fxRoot);

    const skipBtn = this.createSkipButton(() => {
      this.skipCeremonyHandler?.();
    });
    skipBtn.position.set(W - 86, gameTopBarY() + 58);
    this.ceremonyLayer.addChild(skipBtn);

    let finished = false;
    let elapsed = 0;
    let act2Started = false;
    let fakeoutFlipped = false;
    let act3Started = false;

    const chuteWorldX = this.machineStageRoot.x;
    const chuteWorldY = this.machineStageRoot.y + this.machineDispH * MACHINE_CHUTE_DY;

    // 预告主胶囊
    const heroCap = new PIXI.Sprite(this.getCapsuleTexture(hasFakeOut ? 'SR' : highest));
    heroCap.anchor.set(0.5);
    heroCap.position.set(chuteWorldX, chuteWorldY);
    heroCap.scale.set(0.01);
    heroCap.visible = false;

    const fakeoutBanner = new PIXI.Text('★ 传说逆袭 · 紫变金！ ★', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 34,
      fill: 0xffe44d,
      fontWeight: '900',
      stroke: 0x732605,
      strokeThickness: 7,
      lineJoin: 'round',
    });
    fakeoutBanner.anchor.set(0.5);
    fakeoutBanner.resolution = 2;
    fakeoutBanner.position.set(W / 2, Math.round(H * 0.28));
    fakeoutBanner.visible = false;

    const flash = new PIXI.Graphics();
    flash.beginFill(0xfff9d6, 1);
    flash.drawRect(-200, 0, W + 400, H);
    flash.endFill();
    flash.alpha = 0;

    fxRoot.addChild(heroCap, fakeoutBanner, flash);

    const finishToSummary = (): void => {
      if (finished) return;
      finished = true;
      this.removeTransientTicker(tick);
      this.resetMachineTransform();
      this.showNewCosmeticSpotlightsThenSummary(drops, isTenPull);
    };
    this.skipCeremonyHandler = finishToSummary;

    Haptics.light();
    AudioManager.playButtonSound();

    const act1End = 0.52;
    const act2End = hasFakeOut ? 1.38 : 0.96;
    const act3End = act2End + 0.44;

    const tick = (dt: number): void => {
      if (finished) return;
      elapsed += dt;

      // Act I: 黄铜摇杆下压蓄力 + 机身蓄力震颤 + 光环加速
      if (elapsed <= act1End) {
        const p = elapsed / act1End;
        const crank = p < 0.65 ? Math.sin((p / 0.65) * Math.PI * 0.5) : 1 - ((p - 0.65) / 0.35) * 0.8;
        this.leverSprite.rotation = this.leverBaseRotation + crank * 1.18;
        const shake = 2 + p * 8;
        this.machineBodyRoot.position.set(
          Math.sin(elapsed * 58) * shake,
          Math.cos(elapsed * 46) * shake * 0.4,
        );
        const sq = 1 + Math.sin(p * Math.PI) * 0.06;
        this.machineBodyRoot.scale.set(sq, 1 / sq);
        this.bgRays.rotation += dt * 2.4;
        blocker.alpha = 0.18 + p * 0.42;
        return;
      }

      // Act II: 出蛋口喷射品阶光束 + 蛋体弹出（含 SSR 紫变金假动作反转！）
      if (!act2Started) {
        act2Started = true;
        this.resetMachineTransform();
        heroCap.visible = true;
        Haptics.medium();
        AudioManager.playOrderCompleteSound();
        this.drawChuteGlow(hasFakeOut ? 'SR' : highest, 1);
      }

      if (elapsed <= act2End) {
        const t2 = (elapsed - act1End) / (act2End - act1End);
        const targetY = Math.round(H * 0.47);
        const popT = Math.min(1, t2 / 0.45);
        const ease = 1 - Math.pow(1 - popT, 3);
        heroCap.x = chuteWorldX + (W / 2 - chuteWorldX) * ease;
        heroCap.y = chuteWorldY + (targetY - chuteWorldY) * ease - Math.sin(popT * Math.PI) * 110;
        const targetSc = 1.05;
        heroCap.scale.set(0.25 + (targetSc - 0.25) * ease);

        if (hasFakeOut && t2 >= 0.48) {
          if (t2 < 0.60) {
            // 剧烈抖动蓄势 + 65ms 凝固反转
            heroCap.rotation = Math.sin(elapsed * 75) * 0.24;
            heroCap.scale.set(1.08 + Math.sin(elapsed * 60) * 0.08);
          } else if (!fakeoutFlipped) {
            fakeoutFlipped = true;
            heroCap.texture = this.getCapsuleTexture('SSR');
            heroCap.rotation = 0;
            this.drawChuteGlow('SSR', 1);
            fakeoutBanner.visible = true;
            flash.alpha = 0.88;
            Haptics.heavy();
            AudioManager.playBadgeUnlockSound();
            this.spawnConfettiBurst(fxRoot, W / 2, targetY, 0xffd84a, 24);
          } else {
            flash.alpha = Math.max(0, flash.alpha - dt * 3.2);
            heroCap.scale.set(1.22 + Math.sin((t2 - 0.6) * 20) * 0.06);
          }
        } else {
          heroCap.rotation = Math.sin(elapsed * 22) * 0.14;
        }
        this.bgRays.rotation += dt * 3.8;
        return;
      }

      // Act III: 破壳爆发彩带闪光 → 进入 Act IV/V
      if (!act3Started) {
        act3Started = true;
        this.chuteGlow.clear();
        flash.alpha = 0.92;
        heroCap.visible = false;
        fakeoutBanner.visible = false;
        Haptics.heavy();
        AudioManager.playGachaRewardRevealSound();
        this.spawnConfettiBurst(fxRoot, W / 2, Math.round(H * 0.47), RARITY_THEMES[highest].glow, isTenPull ? 36 : 22);
      }

      const t3 = (elapsed - act2End) / (act3End - act2End);
      flash.alpha = Math.max(0, 0.92 * (1 - t3 * 1.4));
      if (elapsed >= act3End) {
        finishToSummary();
      }
    };

    this.addTransientTicker(tick);
  }

  private showNewCosmeticSpotlightsThenSummary(
    drops: readonly GachaResolvedDrop[],
    isTenPull: boolean,
  ): void {
    // 筛选首次解锁的新藏品（十连最多特写 2 件防冗余）
    const newDrops = drops.filter((d) => d.cosmetic && d.cosmeticGrant?.isNew).slice(0, 2);
    const showNextSpotlight = (idx: number): void => {
      if (idx >= newDrops.length) {
        this.showSummaryResultOverlay(drops, isTenPull);
        return;
      }
      this.showCosmeticSpotlight(newDrops[idx]!, () => showNextSpotlight(idx + 1));
    };
    showNextSpotlight(0);
  }

  /** Act IV: 新解锁跨玩法藏品全屏聚光大特写（支持当场一键「立即穿戴」！） */
  private showCosmeticSpotlight(drop: GachaResolvedDrop, onContinue: () => void): void {
    this.clearCeremony();
    const cos = drop.cosmetic!;
    const theme = RARITY_THEMES[cos.rarity];
    const W = Game.logicWidth;
    const H = Game.logicHeight;

    const dim = createFullBleedDim(0.84);
    dim.eventMode = 'static';
    this.ceremonyLayer.addChild(dim);

    const stage = new PIXI.Container();
    stage.position.set(W / 2, Math.round(H * 0.48));
    this.ceremonyLayer.addChild(stage);

    const rays = new PIXI.Container();
    const rg = new PIXI.Graphics();
    for (let i = 0; i < 18; i += 1) {
      const a0 = (i / 18) * Math.PI * 2;
      const a1 = a0 + 0.09;
      rg.beginFill(theme.glow, 0.13);
      rg.moveTo(0, 0);
      rg.lineTo(Math.cos(a0) * 460, Math.sin(a0) * 460);
      rg.lineTo(Math.cos(a1) * 460, Math.sin(a1) * 460);
      rg.closePath();
      rg.endFill();
    }
    rays.addChild(rg);
    stage.addChild(rays);

    const aura = createSoftWarmAuraSprite(440, theme.glow, 0.82);
    aura.blendMode = PIXI.BLEND_MODES.ADD;
    stage.addChild(aura);

    // 顶部品阶金匾
    const banner = new PIXI.Text(`★ 新解锁 · ${theme.label} ★`, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 36,
      fill: cos.rarity === 'SSR' ? 0xffe454 : 0xe4b8ff,
      fontWeight: '900',
      stroke: 0x3b1808,
      strokeThickness: 7,
      lineJoin: 'round',
    });
    banner.anchor.set(0.5);
    banner.resolution = 2;
    banner.position.set(0, -252);
    stage.addChild(banner);

    // 超大藏品展示图
    const thumb = this.createCosmeticThumbNode(cos, 224);
    thumb.position.set(0, -48);
    stage.addChild(thumb);

    // 名称 + 玩法标签 + 说明
    const nameTxt = new PIXI.Text(cos.name, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 38,
      fill: 0xffffff,
      fontWeight: '900',
      stroke: 0x451e08,
      strokeThickness: 7,
    });
    nameTxt.anchor.set(0.5);
    nameTxt.resolution = 2;
    nameTxt.position.set(0, 108);
    stage.addChild(nameTxt);

    const modeBadge = new PIXI.Text(`【${cos.modeLabel} 专属装扮】 · ${cos.desc}`, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 20,
      fill: 0xfff3cc,
      fontWeight: '800',
      align: 'center',
      wordWrap: true,
      wordWrapWidth: 540,
    });
    modeBadge.anchor.set(0.5);
    modeBadge.resolution = 2;
    modeBadge.position.set(0, 160);
    stage.addChild(modeBadge);

    // 双按钮：立即穿戴 + 继续
    let equippedNow = this.isCosmeticEquipped(cos);
    const equipBtn = createStorybookCtaPill(
      equippedNow ? '已穿戴 ✓' : '立即穿戴',
      248,
      74,
      'green',
      () => {
        AudioManager.playButtonSound();
        if (!equippedNow) {
          this.toggleCosmeticEquip(cos);
          equippedNow = true;
          this.showToast(`已穿戴「${cos.name}」，进${cos.modeLabel}即可看到！`);
          onContinue();
        }
      },
      { fontSize: 26 },
    );
    equipBtn.position.set(-140, 260);

    const contBtn = createStorybookCtaPill(
      '继续',
      220,
      74,
      'orange',
      () => {
        AudioManager.playButtonSound();
        onContinue();
      },
      { fontSize: 26 },
    );
    contBtn.position.set(140, 260);
    stage.addChild(equipBtn, contBtn);

    let t = 0;
    const spin = (dt: number): void => {
      if (stage.destroyed) {
        this.removeTransientTicker(spin);
        return;
      }
      t += dt;
      rays.rotation += dt * 0.45;
      const pop = t < 0.25 ? 0.6 + 0.44 * (1 - Math.pow(1 - t / 0.25, 3)) : 1 + Math.sin(t * 3.2) * 0.03;
      thumb.scale.set(pop);
    };
    this.addTransientTicker(spin);
    this.skipCeremonyHandler = () => {
      this.removeTransientTicker(spin);
      onContinue();
    };
  }

  /** Act V: 单抽 / 十连 统一品阶框庆典结算屏（2×5 清晰阵列 + 汇总统计 + 一键再抽） */
  private showSummaryResultOverlay(drops: readonly GachaResolvedDrop[], isTenPull: boolean): void {
    this.clearCeremony();
    this.ceremonyActive = true;
    const W = Game.logicWidth;
    const H = Game.logicHeight;
    const isCompact = H < 1420;

    const dim = createFullBleedDim(0.8);
    dim.eventMode = 'static';
    this.ceremonyLayer.addChild(dim);

    const stage = new PIXI.Container();
    stage.position.set(W / 2, Math.round(H * 0.5));
    this.ceremonyLayer.addChild(stage);

    const panelW = isTenPull ? 706 : 540;
    const panelH = isTenPull ? (isCompact ? 780 : 840) : 640;

    const board = new PIXI.Graphics();
    board.beginFill(0x4a2208, 0.35);
    board.drawRoundedRect(-panelW / 2 + 4, -panelH / 2 + 8, panelW, panelH, 34);
    board.endFill();
    board.beginFill(0xfff7e6, 0.98);
    board.lineStyle(6, 0x8c5224, 1);
    board.drawRoundedRect(-panelW / 2, -panelH / 2, panelW, panelH, 32);
    board.endFill();
    stage.addChild(board);

    const headerTitle = new PIXI.Text(isTenPull ? '十连扭蛋大丰收！' : '扭蛋收获！', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 38,
      fill: 0xffe454,
      fontWeight: '900',
      stroke: 0x5c2b10,
      strokeThickness: 7.5,
      lineJoin: 'round',
    });
    headerTitle.anchor.set(0.5);
    headerTitle.resolution = 2;
    headerTitle.position.set(0, -panelH / 2 + 44);
    stage.addChild(headerTitle);

    // 汇总条
    const totalTickets = drops.reduce((s, d) => s + d.ticketsGranted, 0);
    const totalTokens = drops.reduce((s, d) => s + d.starTokensGranted, 0);
    const newCount = drops.filter((d) => d.cosmeticGrant?.isNew).length;
    const parts: string[] = [];
    if (totalTickets > 0) parts.push(`万能券 +${totalTickets}`);
    if (totalTokens > 0) parts.push(`星光果徽 +${totalTokens}`);
    if (newCount > 0) parts.push(`新藏品 ×${newCount}`);
    const sumTxt = new PIXI.Text(parts.join('  ·  ') || '已收入背包', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 20,
      fill: 0x803e14,
      fontWeight: '900',
    });
    sumTxt.anchor.set(0.5);
    sumTxt.resolution = 2;
    sumTxt.position.set(0, -panelH / 2 + 94);
    stage.addChild(sumTxt);

    if (isTenPull) {
      // 2 行 × 5 列 统一品阶框卡片阵列
      const cardW = 122;
      const cardH = isCompact ? 186 : 204;
      const gapX = 12;
      const gapY = 18;
      const totalGridW = 5 * cardW + 4 * gapX;
      const startX = -totalGridW / 2 + cardW / 2;
      const rowY0 = -panelH / 2 + 226;
      drops.slice(0, 10).forEach((drop, idx) => {
        const r = Math.floor(idx / 5);
        const c = idx % 5;
        const card = this.createDropResultCard(drop, cardW, cardH, true);
        card.position.set(startX + c * (cardW + gapX), rowY0 + r * (cardH + gapY));
        stage.addChild(card);
      });
    } else if (drops[0]) {
      // 单抽同系品阶大卡（严格统一品阶色系与大视觉展示）
      const card = this.createDropResultCard(drops[0], 290, 320, false);
      card.position.set(0, -10);
      stage.addChild(card);
    }

    // 底部双行动钮：确定 + 再来一次 / 再来十连
    const btnY = panelH / 2 - 72;
    const closeBtn = createStorybookCtaPill(
      '开心收下',
      220,
      74,
      'green',
      () => {
        AudioManager.playButtonSound();
        this.clearCeremony();
        this.ceremonyActive = false;
        this.refreshAllUi();
      },
      { fontSize: 25 },
    );
    closeBtn.position.set(-148, btnY);

    const againCost = isTenPull ? GACHA_TEN_PULL_COST : GACHA_PULL_COST;
    const againBtn = createStorybookCtaPill(
      isTenPull ? `再十连 (${againCost})` : `再抽1次 (${againCost})`,
      268,
      74,
      'orange',
      () => {
        AudioManager.playButtonSound();
        this.clearCeremony();
        this.ceremonyActive = false;
        if (isTenPull) this.triggerTenPull();
        else this.triggerSinglePull();
      },
      { fontSize: 24 },
    );
    againBtn.position.set(132, btnY);
    stage.addChild(closeBtn, againBtn);
  }

  private createDropResultCard(
    drop: GachaResolvedDrop,
    w: number,
    h: number,
    compact: boolean,
  ): PIXI.Container {
    const theme = RARITY_THEMES[drop.rarity];
    const root = new PIXI.Container();

    const bg = new PIXI.Graphics();
    if (drop.rarity !== 'R') {
      bg.beginFill(theme.glow, 0.24);
      bg.drawRoundedRect(-w / 2 - 4, -h / 2 - 4, w + 8, h + 8, 20);
      bg.endFill();
    }
    bg.beginFill(theme.bgFill, 1);
    bg.lineStyle(drop.rarity === 'SSR' ? 4 : 3, theme.border, 1);
    bg.drawRoundedRect(-w / 2, -h / 2, w, h, 16);
    bg.endFill();
    root.addChild(bg);

    // 顶部品阶条
    const pillW = Math.min(w - 14, compact ? 86 : 140);
    const pillH = compact ? 22 : 30;
    const pill = new PIXI.Graphics();
    pill.beginFill(theme.badgeFill, 1);
    pill.drawRoundedRect(-pillW / 2, -h / 2 + 8, pillW, pillH, pillH / 2);
    pill.endFill();
    const pillTxt = new PIXI.Text(drop.rarity, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: compact ? 13 : 18,
      fill: 0xffffff,
      fontWeight: '900',
    });
    pillTxt.anchor.set(0.5);
    pillTxt.resolution = 2;
    pillTxt.position.set(0, -h / 2 + 8 + pillH / 2);
    root.addChild(pill, pillTxt);

    // 主视觉图标
    const iconY = compact ? -10 : -14;
    const iconSize = compact ? 74 : 138;
    if (drop.cosmetic) {
      const th = this.createCosmeticThumbNode(drop.cosmetic, iconSize);
      th.position.set(0, iconY);
      root.addChild(th);
    } else if (drop.isSuperBundle) {
      const tex = TextureCache.get(GACHA_SUPER_BUNDLE_ICON_KEY);
      if (tex) {
        const sp = new PIXI.Sprite(tex);
        sp.anchor.set(0.5);
        sp.scale.set(iconSize / Math.max(tex.width, tex.height));
        sp.position.set(0, iconY);
        root.addChild(sp);
      }
    } else {
      const tex = TextureCache.get(GACHA_UNIVERSAL_TICKET_ICON_KEY);
      if (tex) {
        const sp = new PIXI.Sprite(tex);
        sp.anchor.set(0.5);
        sp.scale.set(iconSize / Math.max(tex.width, tex.height));
        sp.position.set(0, iconY);
        root.addChild(sp);
      }
    }

    // 名称与数量胶囊
    let mainText = '';
    let subText = '';
    if (drop.cosmetic) {
      mainText = drop.cosmetic.name;
      if (drop.cosmeticGrant?.isNew) {
        subText = drop.ticketsGranted > 0 ? `NEW! +${drop.ticketsGranted}券` : 'NEW 新解锁!';
      } else if (drop.cosmeticGrant?.upgradedStar) {
        subText = `升至${drop.cosmeticGrant.newStar}★ +${drop.starTokensGranted}徽`;
      } else {
        subText = `+${drop.starTokensGranted}果徽 +${drop.ticketsGranted}券`;
      }
    } else if (drop.isSuperBundle) {
      mainText = '超级礼盒';
      subText = `${drop.ticketsGranted}券 + ${drop.starTokensGranted}果徽`;
    } else {
      mainText = `万能券 ×${drop.ticketsGranted}`;
      subText = drop.starTokensGranted > 0 ? `+${drop.starTokensGranted} 星光果徽` : '4玩法通用';
    }

    const nameLabel = new PIXI.Text(mainText, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: compact ? 15 : 24,
      fill: theme.textColor,
      fontWeight: '900',
    });
    nameLabel.anchor.set(0.5);
    nameLabel.resolution = 2;
    if (nameLabel.width > w - 12) nameLabel.scale.set((w - 12) / nameLabel.width);
    nameLabel.position.set(0, h / 2 - (compact ? 42 : 64));
    root.addChild(nameLabel);

    const subLabel = new PIXI.Text(subText, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: compact ? 12 : 18,
      fill: drop.cosmeticGrant?.isNew ? 0xd9431f : 0x7c4a20,
      fontWeight: '800',
    });
    subLabel.anchor.set(0.5);
    subLabel.resolution = 2;
    if (subLabel.width > w - 10) subLabel.scale.set((w - 10) / subLabel.width);
    subLabel.position.set(0, h / 2 - (compact ? 19 : 30));
    root.addChild(subLabel);

    // 藏品卡支持点击直接穿戴
    if (drop.cosmetic) {
      const cos = drop.cosmetic;
      root.eventMode = 'static';
      root.cursor = 'pointer';
      root.hitArea = new PIXI.Rectangle(-w / 2, -h / 2, w, h);
      attachStorybookPressScale(root, 1);
      root.on('pointertap', () => {
        AudioManager.playButtonSound();
        this.toggleCosmeticEquip(cos);
        this.showToast(`已切换「${cos.name}」穿戴状态`);
      });
    }

    return root;
  }

  // ==================== 藏品图鉴与星光果徽兑换亭 ====================

  private openCollectionExchangeModal(): void {
    this.closeModal();
    const W = Game.logicWidth;
    const H = Game.logicHeight;
    const isCompact = H < 1420;

    const dim = createFullBleedDim(0.76);
    dim.eventMode = 'static';
    dim.on('pointertap', () => this.closeModal());
    this.modalLayer.addChild(dim);

    const panelW = 690;
    const panelH = isCompact ? 980 : 1100;
    const panel = new PIXI.Container();
    panel.position.set(W / 2, Math.round(H * 0.51));
    panel.eventMode = 'static';
    panel.on('pointertap', (e) => e.stopPropagation());
    this.modalLayer.addChild(panel);

    const bg = new PIXI.Graphics();
    bg.beginFill(0x4a2208, 0.34);
    bg.drawRoundedRect(-panelW / 2 + 4, -panelH / 2 + 8, panelW, panelH, 32);
    bg.endFill();
    bg.beginFill(0xfff8ea, 0.99);
    bg.lineStyle(6, 0x8a5122, 1);
    bg.drawRoundedRect(-panelW / 2, -panelH / 2, panelW, panelH, 30);
    bg.endFill();
    panel.addChild(bg);

    const closeBtn = createStorybookCloseButton(54, () => {
      AudioManager.playButtonSound();
      this.closeModal();
    });
    closeBtn.position.set(panelW / 2 - 22, -panelH / 2 + 22);
    panel.addChild(closeBtn);

    const title = new PIXI.Text('跨玩法藏品与兑换亭', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 34,
      fill: 0xffe454,
      fontWeight: '900',
      stroke: 0x5c2b10,
      strokeThickness: 7,
      lineJoin: 'round',
    });
    title.anchor.set(0.5);
    title.resolution = 2;
    title.position.set(0, -panelH / 2 + 42);
    panel.addChild(title);

    // 星光果徽余额 + 无限换万能券快捷条（零死货币出口！）
    const tokens = getStarTokenBalance();
    const topStrip = new PIXI.Container();
    topStrip.position.set(0, -panelH / 2 + 104);
    const sbg = new PIXI.Graphics();
    sbg.beginFill(0xf4e8ff, 1);
    sbg.lineStyle(2.5, 0x9b66db, 0.85);
    sbg.drawRoundedRect(-panelW / 2 + 24, -28, panelW - 48, 56, 20);
    sbg.endFill();
    topStrip.addChild(sbg);

    const stTex = TextureCache.get(GACHA_STAR_TOKEN_ICON_KEY);
    if (stTex) {
      const sp = new PIXI.Sprite(stTex);
      sp.anchor.set(0.5);
      sp.scale.set(36 / Math.max(stTex.width, stTex.height));
      sp.position.set(-panelW / 2 + 56, 0);
      topStrip.addChild(sp);
    }
    const tokTxt = new PIXI.Text(`星光果徽：${tokens}`, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 22,
      fill: 0x5c249c,
      fontWeight: '900',
    });
    tokTxt.anchor.set(0, 0.5);
    tokTxt.resolution = 2;
    tokTxt.position.set(-panelW / 2 + 80, 0);
    topStrip.addChild(tokTxt);

    const buyTicketBtn = createStorybookCtaPill(
      `${TICKET_EXCHANGE_STAR_TOKENS}果徽 换 万能券×1`,
      244,
      44,
      tokens >= TICKET_EXCHANGE_STAR_TOKENS ? 'green' : 'cream',
      () => {
        AudioManager.playButtonSound();
        const res = exchangeUniversalTicketWithStarTokens(1);
        if (!res.ok) {
          this.showToast(`星光果徽不足，需要 ${TICKET_EXCHANGE_STAR_TOKENS} 果徽`);
          return;
        }
        this.showToast('兑换成功：获得全游万能道具券 ×1！');
        this.refreshAllUi();
        this.openCollectionExchangeModal();
      },
      { fontSize: 18 },
    );
    buyTicketBtn.position.set(panelW / 2 - 156, 0);
    topStrip.addChild(buyTicketBtn);
    panel.addChild(topStrip);

    // 4 分类筛选标签（全部 / 捞水果 / 果切刀光 / 小熊店长）
    const tabs: Array<{ id: 'all' | 'bowl' | 'blade' | 'bear'; label: string }> = [
      { id: 'all', label: '全部 (12)' },
      { id: 'bowl', label: '捞水果 (4)' },
      { id: 'blade', label: '果切刀光 (4)' },
      { id: 'bear', label: '小熊头饰 (4)' },
    ];
    const tabY = -panelH / 2 + 168;
    const tabW = 152;
    const tabGap = 10;
    const tabStartX = -((tabs.length * tabW + (tabs.length - 1) * tabGap) / 2) + tabW / 2;
    tabs.forEach((tb, idx) => {
      const active = this.exchangeTab === tb.id;
      const tRoot = new PIXI.Container();
      tRoot.position.set(tabStartX + idx * (tabW + tabGap), tabY);
      const tg = new PIXI.Graphics();
      tg.beginFill(active ? 0xe87b1a : 0xefe2c6, 1);
      tg.lineStyle(2.5, active ? 0x6b2c06 : 0xb58e5e, 1);
      tg.drawRoundedRect(-tabW / 2, -21, tabW, 42, 21);
      tg.endFill();
      const tt = new PIXI.Text(tb.label, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 17,
        fill: active ? 0xffffff : 0x6b3f1c,
        fontWeight: '900',
      });
      tt.anchor.set(0.5);
      tt.resolution = 2;
      tRoot.addChild(tg, tt);
      tRoot.eventMode = 'static';
      tRoot.cursor = 'pointer';
      tRoot.hitArea = new PIXI.Rectangle(-tabW / 2, -21, tabW, 42);
      tRoot.on('pointertap', () => {
        AudioManager.playButtonSound();
        this.exchangeTab = tb.id;
        this.openCollectionExchangeModal();
      });
      panel.addChild(tRoot);
    });

    // 筛选后的藏品网格（3列布局，最多 4×3 = 12 格全展示无需滚动！）
    const filtered = COSMETIC_CATALOG.filter((c) => {
      if (this.exchangeTab === 'all') return true;
      if (this.exchangeTab === 'bowl') return c.category === 'bowlSoup' || c.category === 'bowlRim';
      if (this.exchangeTab === 'blade') return c.category === 'fruitBlade';
      return c.category === 'bearHat';
    });

    const cols = filtered.length <= 4 ? 2 : 3;
    const cardW = cols === 2 ? 296 : 204;
    const cardH = cols === 2 ? 268 : (isCompact ? 182 : 204);
    const gapX = cols === 2 ? 24 : 14;
    const gapY = cols === 2 ? 22 : 14;
    const totalW = cols * cardW + (cols - 1) * gapX;
    const gx0 = -totalW / 2 + cardW / 2;
    const gy0 = tabY + 46 + cardH / 2;

    filtered.forEach((cos, idx) => {
      const r = Math.floor(idx / cols);
      const c = idx % cols;
      const card = this.createCollectionCard(cos, cardW, cardH, cols === 2);
      card.position.set(gx0 + c * (cardW + gapX), gy0 + r * (cardH + gapY));
      panel.addChild(card);
    });
  }

  private createCollectionCard(
    cos: CosmeticDef,
    w: number,
    h: number,
    large: boolean,
  ): PIXI.Container {
    const owned = isCosmeticOwned(cos.id);
    const star = getCosmeticStar(cos.id);
    const equipped = owned && this.isCosmeticEquipped(cos);
    const theme = RARITY_THEMES[cos.rarity];

    const root = new PIXI.Container();
    const bg = new PIXI.Graphics();
    bg.beginFill(owned ? theme.bgFill : 0xf4eee2, 1);
    bg.lineStyle(equipped ? 4 : 2.8, equipped ? 0x32a852 : owned ? theme.border : 0xc4b092, 1);
    bg.drawRoundedRect(-w / 2, -h / 2, w, h, 18);
    bg.endFill();
    root.addChild(bg);

    // 左上品阶 + 右上玩法标
    const tagL = new PIXI.Text(cos.rarity, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: large ? 15 : 13,
      fill: theme.badgeFill,
      fontWeight: '900',
    });
    tagL.position.set(-w / 2 + 10, -h / 2 + 8);
    tagL.resolution = 2;

    const tagR = new PIXI.Text(owned ? '★'.repeat(star) + '☆'.repeat(3 - star) : cos.modeLabel, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: large ? 15 : 13,
      fill: owned ? 0xe08a0c : 0x8f6642,
      fontWeight: '900',
    });
    tagR.anchor.set(1, 0);
    tagR.position.set(w / 2 - 10, -h / 2 + 8);
    tagR.resolution = 2;
    root.addChild(tagL, tagR);

    // 藏品视觉图
    const thumbSize = large ? 112 : 76;
    const thumb = this.createCosmeticThumbNode(cos, thumbSize);
    thumb.position.set(0, large ? -32 : -24);
    thumb.alpha = owned ? 1 : 0.65;
    root.addChild(thumb);

    // 名称
    const nameTxt = new PIXI.Text(cos.name, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: large ? 22 : 16,
      fill: 0x542a0e,
      fontWeight: '900',
    });
    nameTxt.anchor.set(0.5);
    nameTxt.resolution = 2;
    if (nameTxt.width > w - 16) nameTxt.scale.set((w - 16) / nameTxt.width);
    nameTxt.position.set(0, large ? 46 : 32);
    root.addChild(nameTxt);

    // 底部按钮：已拥有 → 穿戴/已穿戴；未拥有 → 星光果徽保底自选兑换
    const bw = w - 26;
    const bh = large ? 44 : 34;
    const btnY = h / 2 - bh / 2 - 10;
    const canBuy = !owned && getStarTokenBalance() >= cos.exchangeCost;
    const btnLabel = equipped
      ? '已穿戴 ✓'
      : owned
        ? '立即穿戴'
        : `${cos.exchangeCost} 果徽兑换`;
    const btnColor = equipped ? 0x38a852 : owned ? 0x2e95e8 : canBuy ? 0xe87b1a : 0xb8a38a;

    const btn = new PIXI.Container();
    btn.position.set(0, btnY);
    const bb = new PIXI.Graphics();
    bb.beginFill(btnColor, 1);
    bb.drawRoundedRect(-bw / 2, -bh / 2, bw, bh, bh / 2);
    bb.endFill();
    const bt = new PIXI.Text(btnLabel, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: large ? 18 : 14,
      fill: 0xffffff,
      fontWeight: '900',
    });
    bt.anchor.set(0.5);
    bt.resolution = 2;
    btn.addChild(bb, bt);
    btn.eventMode = 'static';
    btn.cursor = 'pointer';
    btn.hitArea = new PIXI.Rectangle(-bw / 2, -bh / 2, bw, bh);
    attachStorybookPressScale(btn, 1);
    btn.on('pointertap', () => {
      AudioManager.playButtonSound();
      if (owned) {
        this.toggleCosmeticEquip(cos);
        this.showToast(this.isCosmeticEquipped(cos) ? `已穿戴「${cos.name}」` : `已卸下「${cos.name}」`);
        this.openCollectionExchangeModal();
        return;
      }
      const res = exchangeCosmeticWithStarTokens(cos.id);
      if (!res.ok) {
        this.showToast(`还差 ${cos.exchangeCost - res.starTokens} 星光果徽，抽扭蛋可得`);
        return;
      }
      this.toggleCosmeticEquip(cos);
      this.showToast(`兑换并穿戴「${cos.name}」成功！`);
      this.refreshAllUi();
      this.openCollectionExchangeModal();
    });
    root.addChild(btn);

    return root;
  }

  private createCosmeticThumbNode(cos: CosmeticDef, size: number): PIXI.Container {
    const root = new PIXI.Container();
    if (cos.textureKey) {
      const tex = TextureCache.get(cos.textureKey);
      if (tex && tex.width > 2) {
        const sp = new PIXI.Sprite(tex);
        sp.anchor.set(0.5);
        sp.scale.set(size / Math.max(tex.width, tex.height));
        root.addChild(sp);
        return root;
      }
    }
    // 果切炫彩刀光：精致双色流光弯月斩击徽章（moveTo 起点防闭合弦线！）
    const pal = cos.bladePalette;
    const g = new PIXI.Graphics();
    const r = size * 0.44;
    g.beginFill(0x281a3d, 0.92);
    g.lineStyle(3, pal?.primaryColor ?? 0xffb81c, 1);
    g.drawCircle(0, 0, r);
    g.endFill();
    const arcR = r * 0.64;
    const aStart = -Math.PI * 0.85;
    const aEnd = Math.PI * 0.22;
    g.lineStyle(Math.max(4.5, size * 0.095), pal?.primaryColor ?? 0xffb81c, 0.96);
    g.moveTo(Math.cos(aStart) * arcR, Math.sin(aStart) * arcR);
    g.arc(0, 0, arcR, aStart, aEnd);
    const innerR = r * 0.60;
    const bStart = -Math.PI * 0.78;
    const bEnd = Math.PI * 0.14;
    g.lineStyle(Math.max(2.5, size * 0.05), pal?.secondaryColor ?? 0xffffff, 1);
    g.moveTo(Math.cos(bStart) * innerR, Math.sin(bStart) * innerR);
    g.arc(0, 0, innerR, bStart, bEnd);
    // 星芒亮点
    g.lineStyle(0);
    g.beginFill(pal?.sparkColor ?? 0xffffff, 1);
    g.drawCircle(r * 0.34, -r * 0.34, Math.max(3, size * 0.068));
    g.drawCircle(-r * 0.28, r * 0.32, Math.max(2.5, size * 0.048));
    g.endFill();
    root.addChild(g);
    return root;
  }

  private isCosmeticEquipped(cos: CosmeticDef): boolean {
    if (cos.category === 'bowlSoup') return getEquippedBowlSoupKey() === cos.targetKey;
    if (cos.category === 'bowlRim') return getEquippedBowlRimKey() === cos.targetKey;
    if (cos.category === 'fruitBlade') return getEquippedFruitBladeId() === cos.targetKey;
    if (cos.category === 'bearHat') return getEquippedBearHatId() === cos.targetKey;
    return false;
  }

  private toggleCosmeticEquip(cos: CosmeticDef): void {
    if (cos.category === 'bowlSoup') {
      toggleEquippedBowlSoupKey(cos.targetKey as BowlSoupKey);
    } else if (cos.category === 'bowlRim') {
      toggleEquippedBowlRimKey(cos.targetKey as BowlRimKey);
    } else if (cos.category === 'fruitBlade') {
      toggleEquippedFruitBladeId(cos.targetKey as FruitBladeSkinId);
    } else if (cos.category === 'bearHat') {
      toggleEquippedBearHatId(cos.targetKey as BearHatSkinId);
    }
  }

  private getCapsuleTexture(rarity: GachaRarity): PIXI.Texture {
    const key =
      rarity === 'SSR'
        ? GACHA_CAPSULE_SSR_ICON_KEY
        : rarity === 'SR'
          ? GACHA_CAPSULE_SR_ICON_KEY
          : GACHA_CAPSULE_R_ICON_KEY;
    return TextureCache.get(key) ?? PIXI.Texture.EMPTY;
  }

  private drawChuteGlow(rarity: GachaRarity, alpha: number): void {
    this.chuteGlow.clear();
    const theme = RARITY_THEMES[rarity];
    this.chuteGlow.beginFill(theme.glow, 0.52 * alpha);
    this.chuteGlow.drawCircle(0, this.machineDispH * MACHINE_CHUTE_DY, 72);
    this.chuteGlow.endFill();
    this.chuteGlow.beginFill(0xffffff, 0.48 * alpha);
    this.chuteGlow.drawCircle(0, this.machineDispH * MACHINE_CHUTE_DY, 36);
    this.chuteGlow.endFill();
  }

  private spawnConfettiBurst(
    parent: PIXI.Container,
    cx: number,
    cy: number,
    accent: number,
    count: number,
  ): void {
    const colors = [accent, 0xffe454, 0xff7597, 0x5be38c, 0x5cc4ff, 0xffffff];
    for (let i = 0; i < count; i += 1) {
      const p = new PIXI.Graphics();
      p.beginFill(colors[i % colors.length]!, 0.95);
      p.drawRoundedRect(-5, -3, 10, 6, 2);
      p.endFill();
      p.position.set(cx, cy);
      parent.addChild(p);
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
      const spd = 220 + Math.random() * 260;
      let vx = Math.cos(angle) * spd;
      let vy = Math.sin(angle) * spd - 140;
      let life = 0;
      const dur = 0.65 + Math.random() * 0.28;
      const tick = (dt: number): void => {
        if (p.destroyed) {
          this.removeTransientTicker(tick);
          return;
        }
        life += dt;
        vy += 580 * dt;
        p.x += vx * dt;
        p.y += vy * dt;
        p.rotation += 7 * dt;
        p.alpha = Math.max(0, 1 - life / dur);
        if (life >= dur) {
          this.removeTransientTicker(tick);
          p.parent?.removeChild(p);
          p.destroy();
        }
      };
      this.addTransientTicker(tick);
    }
  }

  private createSkipButton(onSkip: () => void): PIXI.Container {
    const root = new PIXI.Container();
    const w = 112;
    const h = 44;
    const bg = new PIXI.Graphics();
    bg.beginFill(0x2a1406, 0.72);
    bg.lineStyle(2.5, 0xffe59c, 0.9);
    bg.drawRoundedRect(-w / 2, -h / 2, w, h, h / 2);
    bg.endFill();
    const txt = new PIXI.Text('跳过 ▸', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 20,
      fill: 0xfff8dc,
      fontWeight: '900',
    });
    txt.anchor.set(0.5);
    txt.resolution = 2;
    root.addChild(bg, txt);
    root.eventMode = 'static';
    root.cursor = 'pointer';
    root.hitArea = new PIXI.Rectangle(-w / 2 - 6, -h / 2 - 6, w + 12, h + 12);
    attachStorybookPressScale(root, 1);
    root.on('pointertap', onSkip);
    return root;
  }

  private resetMachineTransform(): void {
    this.machineBodyRoot.position.set(0, 0);
    this.machineBodyRoot.scale.set(1, 1);
    this.leverSprite.rotation = this.leverBaseRotation;
    this.chuteGlow.clear();
  }

  private clearCeremony(): void {
    this.skipCeremonyHandler = null;
    this.resetMachineTransform();
    destroyContainerChildren(this.ceremonyLayer);
  }

  private closeModal(): void {
    destroyContainerChildren(this.modalLayer);
  }

  private showToast(message: string): void {
    destroyContainerChildren(this.toastLayer);
    const W = Game.logicWidth;
    const H = Game.logicHeight;
    const root = new PIXI.Container();
    const txt = new PIXI.Text(message, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 21,
      fill: 0xfffaf0,
      fontWeight: '900',
      align: 'center',
      wordWrap: true,
      wordWrapWidth: W - 120,
    });
    txt.anchor.set(0.5);
    txt.resolution = 2;
    const pw = Math.min(W - 64, Math.ceil(txt.width + 44));
    const ph = Math.max(48, Math.ceil(txt.height + 20));
    const bg = new PIXI.Graphics();
    bg.beginFill(0x3a1c0a, 0.92);
    bg.lineStyle(2.5, 0xf3cc7d, 0.9);
    bg.drawRoundedRect(-pw / 2, -ph / 2, pw, ph, ph / 2);
    bg.endFill();
    root.addChild(bg, txt);
    root.position.set(W / 2, Math.round(H * 0.25));
    this.toastLayer.addChild(root);

    let t = 0;
    const tick = (dt: number): void => {
      if (root.destroyed) {
        this.removeTransientTicker(tick);
        return;
      }
      t += dt;
      if (t > 1.7) {
        root.alpha = Math.max(0, 1 - (t - 1.7) / 0.45);
        root.y -= 18 * dt;
      }
      if (t >= 2.15) {
        this.removeTransientTicker(tick);
        root.parent?.removeChild(root);
        root.destroy({ children: true });
      }
    };
    this.addTransientTicker(tick);
  }

  private onUpdate(): void {
    const dt = Math.min(0.05, Game.ticker.deltaMS / 1000);
    this.animTime += dt;

    // 活态待机舞台：缓慢暖阳射线 + 机身呼吸感 + 轻飘星尘
    this.bgRays.rotation += dt * 0.18;
    const auraPulse = 1 + Math.sin(this.animTime * 2.1) * 0.05;
    this.machineAuraSprite.scale.set(auraPulse);
    if (!this.ceremonyActive) {
      this.machineStageRoot.y = this.machineBaseY + Math.sin(this.animTime * 2.0) * 3.2;
    }
    for (const m of this.ambientMotes) {
      m.node.y = m.baseY + Math.sin(this.animTime * m.speed + m.phase) * 14;
      m.node.alpha = 0.45 + 0.45 * Math.sin(this.animTime * m.speed * 1.4 + m.phase);
    }

    for (const fn of [...this.transientTickers]) {
      fn(dt);
    }
  }
}
