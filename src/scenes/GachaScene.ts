import * as PIXI from 'pixi.js';
import {
  COSMETIC_CATALOG,
  GACHA_V2_IMAGES_ROOT,
  TICKET_EXCHANGE_STAR_TOKENS,
  type BearHatSkinId,
  type CosmeticDef,
  type FruitBladeSkinId,
  type ShopkeeperSkinId,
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
  buyDailyShardOffer,
  exchangeUniversalTicketWithStarTokens,
  getCosmeticProgress,
  getCosmeticStar,
  getDailyShardShopState,
  getEquippedBearHatId,
  getEquippedFruitBladeId,
  getEquippedShopkeeperId,
  getStarTokenBalance,
  getSynthesizableCosmeticCount,
  getTotalOwnedCosmetics,
  isCosmeticOwned,
  refreshDailyShardShopByAd,
  synthesizeOrUpgradeCosmetic,
  toggleEquippedBearHatId,
  toggleEquippedFruitBladeId,
  toggleEquippedShopkeeperId,
  type DailyShardOfferView,
} from '@/game/CosmeticCollectionState';
import { getFruitShopStarSummary } from '@/game/CrossModeSynergy';
import {
  claimGachaAdCoinGrant,
  GACHA_AD_COIN_GRANT_AMOUNT,
  getGachaDailyAdStatus,
  getGachaPullsUntilRare,
  pullGachaOnce,
  pullGachaOnceByAd,
  pullGachaTen,
  type GachaBatchPullResult,
  type GachaPullResult,
  type GachaResolvedDrop,
} from '@/game/GachaState';
import { recordDailyAdMilestoneView } from '@/game/DailyAdMilestoneState';
import { getUniversalToolTicketCount } from '@/game/UniversalToolTickets';
import { addCoins, getCoinBalance } from '@/game/Wallet';
import {
  CoinBar,
  COIN_ICON_TEXTURE_KEY,
  COIN_ICON_TEXTURE_PATH,
  createCenteredDarkHudPill,
  createCoinIcon,
} from '@/gameobjects/CoinBar';
import { createStorybookVideoIcon } from '@/gameobjects/FruitSliceModals';
import {
  GAMEPLAY_REWARDED_AD_UNIT_ID,
  showRewardedAd,
  trackAdEntryShow,
  warmupRewardedAd,
} from '@/utils/rewardedAd';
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
  createCompactStorybookBoardShell,
  createFullBleedDim,
  createStorybookCtaPill,
  createStorybookRibbonBadge,
  getStorybookModalV2Tex,
  preloadStorybookModalBoardsV2,
} from '@/utils/storybookModalBoards';
import {
  attachStorybookPressScale,
  createSoftWarmAuraSprite,
  createStorybookCloseButton,
  getStorybookTexture,
  STORYBOOK_FONT_FAMILY,
} from '@/utils/storybookUiKit';
import { createBowlSkinPreviewNode } from '@/utils/bowlSkinPreview';
import { TextureCache } from '@/utils/TextureCache';
import { isWxDevtoolsSimulator } from '@/utils/wxMinigameEnv';

const GACHA_BG_V4_KEY = 'gacha_v4_fruit_garden_bg';
const GACHA_BG_V4_PATH = `${GACHA_V2_IMAGES_ROOT}/gacha_bg_fruit_garden_v4.jpg`;
const GACHA_MACHINE_V4_KEY = 'gacha_v4_machine_fruit';
const GACHA_MACHINE_V4_PATH = `${GACHA_V2_IMAGES_ROOT}/gacha_machine_fruit_v4.png`;
const GACHA_KNOB_V4_KEY = 'gacha_v4_knob_orange';
const GACHA_KNOB_V4_PATH = `${GACHA_V2_IMAGES_ROOT}/gacha_knob_orange_v4.png`;
const GACHA_PRIZE_TRAY_V4_KEY = 'gacha_v4_prize_tray';
const GACHA_PRIZE_TRAY_V4_PATH = `${GACHA_V2_IMAGES_ROOT}/gacha_prize_tray_v4.png`;
const GACHA_RIBBON_V3_KEY = 'gacha_v3_ribbon';
const GACHA_RIBBON_V3_PATH = `${GACHA_V2_IMAGES_ROOT}/gacha_ribbon_v3.png`;
const GACHA_VFX_HALO_R_KEY = 'gacha_v4_vfx_halo_r';
const GACHA_VFX_HALO_R_PATH = `${GACHA_V2_IMAGES_ROOT}/vfx_halo_r.png`;
const GACHA_VFX_HALO_SR_KEY = 'gacha_v4_vfx_halo_sr';
const GACHA_VFX_HALO_SR_PATH = `${GACHA_V2_IMAGES_ROOT}/vfx_halo_sr.png`;
const GACHA_VFX_HALO_SSR_KEY = 'gacha_v4_vfx_halo_ssr';
const GACHA_VFX_HALO_SSR_PATH = `${GACHA_V2_IMAGES_ROOT}/vfx_halo_ssr.png`;
const GACHA_VFX_STAGE_RAYS_KEY = 'gacha_v4_vfx_stage_rays';
const GACHA_VFX_STAGE_RAYS_PATH = `${GACHA_V2_IMAGES_ROOT}/vfx_stage_rays_gold.png`;
const GACHA_UI_BTN_BLUE_KEY = 'gacha_v4_ui_btn_blue';
const GACHA_UI_BTN_BLUE_PATH = `${GACHA_V2_IMAGES_ROOT}/ui_btn_blue_v4.png`;
const GACHA_UI_BTN_STONE_KEY = 'gacha_v4_ui_btn_stone';
const GACHA_UI_BTN_STONE_PATH = `${GACHA_V2_IMAGES_ROOT}/ui_btn_stone_v4.png`;
const GACHA_UI_STAR_LIT_KEY = 'gacha_v4_ui_star_lit';
const GACHA_UI_STAR_LIT_PATH = `${GACHA_V2_IMAGES_ROOT}/ui_star_lit_v4.png`;
const GACHA_UI_STAR_DIM_KEY = 'gacha_v4_ui_star_dim';
const GACHA_UI_STAR_DIM_PATH = `${GACHA_V2_IMAGES_ROOT}/ui_star_dim_v4.png`;
const GACHA_UI_PEDESTAL_SR_KEY = 'gacha_v4_ui_pedestal_sr';
const GACHA_UI_PEDESTAL_SR_PATH = `${GACHA_V2_IMAGES_ROOT}/ui_pedestal_sr_v4.png`;
const GACHA_UI_PEDESTAL_SSR_KEY = 'gacha_v4_ui_pedestal_ssr';
const GACHA_UI_PEDESTAL_SSR_PATH = `${GACHA_V2_IMAGES_ROOT}/ui_pedestal_ssr_v4.png`;
const GACHA_UI_BADGE_NEW_KEY = 'gacha_v4_ui_badge_new';
const GACHA_UI_BADGE_NEW_PATH = `${GACHA_V2_IMAGES_ROOT}/ui_badge_new_v4.png`;
const GACHA_UI_BADGE_WHOLE_KEY = 'gacha_v5_ui_badge_whole';
const GACHA_UI_BADGE_WHOLE_PATH = `${GACHA_V2_IMAGES_ROOT}/ui_badge_whole_v5.png`;
const GACHA_UI_BADGE_SHARD_KEY = 'gacha_v5_ui_badge_shard';
const GACHA_UI_BADGE_SHARD_PATH = `${GACHA_V2_IMAGES_ROOT}/ui_badge_shard_v5.png`;
const GACHA_UI_TOKEN_STRIP_KEY = 'gacha_v4_ui_token_strip';
const GACHA_UI_TOKEN_STRIP_PATH = `${GACHA_V2_IMAGES_ROOT}/ui_token_strip_v4.png`;
const GACHA_BACK_BTN_KEY = 'gacha_back_btn';
const GACHA_BACK_BTN_PATH = 'assets/images/gameplay_back_button.png';

/** 薄荷奶油底座右侧柑橘星光旋钮相对机身中心的精确归一化坐标（实测校准自 gacha_machine_fruit_v4.png） */
const MACHINE_KNOB_DX = 0.165;
const MACHINE_KNOB_DY = 0.306;
const MACHINE_KNOB_DIAMETER_RATIO = 0.252;
/** 左侧珊瑚花边梅红出蛋口相对机身中心的归一化偏移 */
const MACHINE_CHUTE_DX = -0.220;
const MACHINE_CHUTE_DY = 0.345;
/** 透明玻璃圆肚球舱相对机身中心的归一化中心与半轴（严格位于上下金边箍环之间） */
const DOME_CENTER_DY = -0.025;
const DOME_RX_RATIO = 0.422;
const DOME_RY_RATIO = 0.155;
const DOME_BALL_COUNT = 22;

const GM_ADD_COINS_AMOUNT = 500;

interface DomeBall {
  readonly sprite: PIXI.Sprite;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  angle: number;
  omega: number;
}

interface RarityTheme {
  readonly label: string;
  readonly glow: number;
  readonly textColor: number;
  readonly strokeColor: number;
  readonly capsuleKey: string;
}

const RARITY_THEMES: Record<GachaRarity, RarityTheme> = {
  R: {
    label: '翡翠',
    glow: 0x62e88a,
    textColor: 0x1e6b38,
    strokeColor: 0xfffef8,
    capsuleKey: GACHA_CAPSULE_R_ICON_KEY,
  },
  SR: {
    label: '典藏 SR',
    glow: 0xc280ff,
    textColor: 0x5b21a8,
    strokeColor: 0xfff8ff,
    capsuleKey: GACHA_CAPSULE_SR_ICON_KEY,
  },
  SSR: {
    label: '传说 SSR',
    glow: 0xffd84a,
    textColor: 0x8a3a08,
    strokeColor: 0xfff8d8,
    capsuleKey: GACHA_CAPSULE_SSR_ICON_KEY,
  },
};

function destroyContainerChildren(c: PIXI.Container): void {
  const list = c.removeChildren();
  for (const child of list) {
    if (!child.destroyed) child.destroy({ children: true });
  }
}

/**
 * 「夏日鲜果扭蛋工坊」v3（全手绘美术载体 + 真物理球舱翻滚掉落 + 五幕惊喜仪式）：
 * - 空球舱扭蛋机内实装 22 颗真物理碰撞彩蛋，拉杆瞬间狂暴翻滚碰撞，随后从出蛋口连发弹射掉落；
 * - 彻底摒弃程序画的白底大弹窗与枯燥文字矩形框：全屏深邃星幕舞台 + 手绘节庆飘带 + R/SR/SSR 三阶手绘雕花收集卡；
 * - 彩蛋落阵后逐颗爆裂 3D 翻牌显露超大赏品图标与极简图标化数量（支持紫变金逆袭反转与新藏品全屏聚光一键穿戴）。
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
  private readonly domeBallsLayer = new PIXI.Container();
  private readonly domeMask = new PIXI.Graphics();
  private readonly domeGlassOverlay = new PIXI.Graphics();
  private readonly leverSprite = new PIXI.Sprite();
  private readonly chuteGlow = new PIXI.Graphics();

  private readonly headerRoot = new PIXI.Container();
  private readonly backButtonRoot = new PIXI.Container();
  private readonly backButtonSprite = new PIXI.Sprite();
  private readonly coinBar = new CoinBar();
  private readonly ticketPillRoot = new PIXI.Container();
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
  private readonly domeBalls: DomeBall[] = [];
  private readonly transientTickers = new Set<(dt: number) => void>();
  private readonly mainTick = (): void => this.onUpdate();

  private texturesPromise: Promise<void> | null = null;
  private active = false;
  private animTime = 0;
  private domeChurnPower = 0;
  private domeChurnSwirlDir = 1;
  private leverBaseRotation = 0;
  private machineBaseY = 0;
  private machineDispW = 340;
  private machineDispH = 560;
  private ceremonyActive = false;
  private skipCeremonyHandler: (() => void) | null = null;
  private exchangeTab: 'daily' | 'shopkeeper' | 'bear' | 'bowl' | 'blade' = 'daily';
  private exchangeScrollY = 0;
  private exchangeDragging = false;
  private shopRefreshAdBusy = false;
  private gachaAdBusy = false;

  constructor() {
    this.container.sortableChildren = true;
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
      TextureCache.load(GACHA_BG_V4_KEY, GACHA_BG_V4_PATH),
      TextureCache.load(GACHA_MACHINE_V4_KEY, GACHA_MACHINE_V4_PATH),
      TextureCache.load(GACHA_KNOB_V4_KEY, GACHA_KNOB_V4_PATH),
      TextureCache.load(GACHA_PRIZE_TRAY_V4_KEY, GACHA_PRIZE_TRAY_V4_PATH),
      TextureCache.load(GACHA_RIBBON_V3_KEY, GACHA_RIBBON_V3_PATH),
      TextureCache.load(GACHA_VFX_HALO_R_KEY, GACHA_VFX_HALO_R_PATH),
      TextureCache.load(GACHA_VFX_HALO_SR_KEY, GACHA_VFX_HALO_SR_PATH),
      TextureCache.load(GACHA_VFX_HALO_SSR_KEY, GACHA_VFX_HALO_SSR_PATH),
      TextureCache.load(GACHA_VFX_STAGE_RAYS_KEY, GACHA_VFX_STAGE_RAYS_PATH),
      TextureCache.load(GACHA_UI_BTN_BLUE_KEY, GACHA_UI_BTN_BLUE_PATH),
      TextureCache.load(GACHA_UI_BTN_STONE_KEY, GACHA_UI_BTN_STONE_PATH),
      TextureCache.load(GACHA_UI_STAR_LIT_KEY, GACHA_UI_STAR_LIT_PATH),
      TextureCache.load(GACHA_UI_STAR_DIM_KEY, GACHA_UI_STAR_DIM_PATH),
      TextureCache.load(GACHA_UI_PEDESTAL_SR_KEY, GACHA_UI_PEDESTAL_SR_PATH),
      TextureCache.load(GACHA_UI_PEDESTAL_SSR_KEY, GACHA_UI_PEDESTAL_SSR_PATH),
      TextureCache.load(GACHA_UI_BADGE_NEW_KEY, GACHA_UI_BADGE_NEW_PATH),
      TextureCache.load(GACHA_UI_BADGE_WHOLE_KEY, GACHA_UI_BADGE_WHOLE_PATH),
      TextureCache.load(GACHA_UI_BADGE_SHARD_KEY, GACHA_UI_BADGE_SHARD_PATH),
      TextureCache.load(GACHA_UI_TOKEN_STRIP_KEY, GACHA_UI_TOKEN_STRIP_PATH),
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
    this.domeChurnPower = 0;
    this.skipCeremonyHandler = null;
    this.clearCeremony();
    this.closeModal();
    void this.prepare().then(() => {
      if (!this.active) return;
      this.applyLoadedTextures();
      this.refreshAllUi();
    });
    this.refreshAllUi();
    warmupRewardedAd(GAMEPLAY_REWARDED_AD_UNIT_ID);
    const dailyAd = getGachaDailyAdStatus();
    if (dailyAd.freePullsRemaining > 0) {
      trackAdEntryShow({
        scene: 'gacha_free_ad_pull',
        extra: { remaining: dailyAd.freePullsRemaining },
      });
    }
    Game.ticker.add(this.mainTick);
  }

  onExit(): void {
    this.active = false;
    this.ceremonyActive = false;
    this.domeChurnPower = 0;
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

    // 1. 全出血晴空樱花草坪背景与柔光
    const fallbackBg = new PIXI.Graphics();
    fallbackBg.beginFill(0xbfe8ff, 1);
    fallbackBg.drawRect(-200, 0, W + 400, H * 0.78);
    fallbackBg.endFill();
    fallbackBg.beginFill(0xc6eb78, 1);
    fallbackBg.drawRect(-200, H * 0.78, W + 400, H * 0.24);
    fallbackBg.endFill();
    this.bgRoot.addChild(fallbackBg, this.bgSprite);

    this.buildAmbientRays();
    this.bgRays.position.set(W / 2, Math.round(H * (isCompact ? 0.42 : 0.43)));
    this.bgRoot.addChild(this.bgRays, this.ambientLayer);
    this.buildAmbientMotes(W, H);
    this.bgRoot.zIndex = 0;
    this.container.addChild(this.bgRoot);

    // 2. 顶栏与标题区（先定顶栏，再将奖池兑换栏与保底条优雅上移至顶部晴空，机身稳稳坐落底部草坪！）
    this.headerRoot.zIndex = 10;
    this.buildHeader(W, H, top, isCompact);
    this.container.addChild(this.headerRoot);

    // 3. 控制台与上下分层：奖池兑换栏 + 保底进度条置顶，双抽按钮坐落草坪前沿
    this.controlsRoot.zIndex = 12;
    const dockBottom = H - (isCompact ? 18 : 30);
    this.buttonsRoot.position.set(W / 2, dockBottom - (isCompact ? 40 : 44));
    this.previewDockRoot.position.set(W / 2, this.shopStarPillRoot.y + (isCompact ? 92 : 102));
    this.pityRoot.position.set(W / 2, this.previewDockRoot.y + (isCompact ? 76 : 84));
    this.controlsRoot.addChild(this.previewDockRoot, this.pityRoot, this.buttonsRoot);
    this.container.addChild(this.controlsRoot);

    // 4. 居中「夏日鲜果彩蛋机」舞台：木圆脚稳稳踩在晴空雏菊草坪上，零悬空！
    const machineFeetY = this.buttonsRoot.y - (isCompact ? 86 : 102);
    const targetMachineH = isCompact ? 760 : 884;
    this.machineBaseY = Math.round(machineFeetY - targetMachineH * 0.49);
    this.machineStageRoot.position.set(W / 2, this.machineBaseY);
    this.machineStageRoot.zIndex = 4;

    this.bgRays.position.set(W / 2, this.machineBaseY - 40);

    const shadow = new PIXI.Graphics();
    shadow.beginFill(0x3f751d, 0.28);
    shadow.drawEllipse(0, Math.round(targetMachineH * 0.48), isCompact ? 204 : 238, isCompact ? 24 : 30);
    shadow.endFill();
    this.machineStageRoot.addChild(shadow);

    this.machineAuraSprite.blendMode = PIXI.BLEND_MODES.ADD;
    this.machineAuraSprite.position.set(0, -48);
    this.machineStageRoot.addChild(this.machineAuraSprite);

    this.machineSprite.anchor.set(0.5);
    this.leverSprite.anchor.set(0.5);
    this.leverSprite.eventMode = 'static';
    this.leverSprite.cursor = 'pointer';
    this.leverSprite.on('pointertap', () => {
      if (this.ceremonyActive) return;
      this.triggerSinglePull();
    });
    this.chuteGlow.blendMode = PIXI.BLEND_MODES.ADD;
    this.domeBallsLayer.mask = this.domeMask;

    this.machineBodyRoot.addChild(
      this.machineSprite,
      this.domeMask,
      this.domeBallsLayer,
      this.domeGlassOverlay,
      this.leverSprite,
      this.chuteGlow,
    );
    this.machineStageRoot.addChild(this.machineBodyRoot);
    this.container.addChild(this.machineStageRoot);

    // 5. 五幕星光演出层 / 弹窗层 / Toast 层
    this.ceremonyLayer.zIndex = 50;
    this.modalLayer.zIndex = 80;
    this.toastLayer.zIndex = 100;
    this.container.addChild(this.ceremonyLayer, this.modalLayer, this.toastLayer);
  }

  private buildAmbientRays(): void {
    // 贴图加载完成后由 refreshAmbientRaysSprite() 挂入手绘圣光射线（零代码硬边三角形）
  }

  private buildAmbientMotes(W: number, H: number): void {
    for (let i = 0; i < 14; i += 1) {
      const mote = new PIXI.Graphics();
      const kind = i % 3;
      if (kind === 0) {
        // 飘落的清新薄荷小叶
        mote.beginFill(0x88d48b, 0.82);
        mote.drawEllipse(0, 0, 7.5, 4.2);
        mote.endFill();
        mote.rotation = (i * 0.7) % Math.PI;
      } else if (kind === 1) {
        // 奶白柑橘小花瓣
        mote.beginFill(0xfff9e6, 0.88);
        mote.drawEllipse(0, 0, 5.5, 4);
        mote.endFill();
      } else {
        // 暖阳金色微光点
        mote.beginFill(0xffe785, 0.84);
        mote.drawCircle(0, 0, 3.2 + (i % 3) * 1.2);
        mote.endFill();
      }
      const bx = 54 + ((i * 119) % (W - 108));
      const by = Math.round(H * 0.12) + ((i * 83) % Math.round(H * 0.56));
      mote.position.set(bx, by);
      this.ambientLayer.addChild(mote);
      this.ambientMotes.push({
        node: mote,
        baseX: bx,
        baseY: by,
        speed: 0.65 + (i % 4) * 0.2,
        phase: i * 0.85,
      });
    }
  }

  private buildHeader(W: number, _H: number, top: number, isCompact: boolean): void {
    const barY = gameTopBarY(top);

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

    this.coinBar.position.set(GAME_TOP_BAR_COIN_X, barY);
    this.headerRoot.addChild(this.coinBar);

    this.ticketPillRoot.position.set(GAME_TOP_BAR_COIN_X + 226, barY);
    this.ticketPillRoot.eventMode = 'static';
    this.ticketPillRoot.cursor = 'pointer';
    this.ticketPillRoot.on('pointertap', () => {
      AudioManager.playButtonSound();
      this.showToast('万能道具券：4 大玩法全部道具通用，点击道具即刻免费释放！');
    });
    this.headerRoot.addChild(this.ticketPillRoot);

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

    const titleY = barY + (isCompact ? 50 : 62);
    const title = new PIXI.Text('鲜果彩蛋机', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: isCompact ? 38 : 44,
      fill: 0xffe96b,
      fontWeight: '900',
      stroke: 0x5c2b10,
      strokeThickness: 8,
      lineJoin: 'round',
      dropShadow: true,
      dropShadowColor: 0x451d08,
      dropShadowAlpha: 0.26,
      dropShadowDistance: 4,
      dropShadowBlur: 2,
    });
    title.anchor.set(0.5);
    title.resolution = 2;
    title.position.set(W / 2, titleY);
    this.headerRoot.addChild(title);

    this.shopStarPillRoot.position.set(W / 2, titleY + (isCompact ? 38 : 44));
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

    const bgTex = TextureCache.get(GACHA_BG_V4_KEY);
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
      this.backButtonSprite.scale.set(64 / Math.max(backTex.width, backTex.height));
    }

    const mTex = TextureCache.get(GACHA_MACHINE_V4_KEY);
    if (mTex && mTex.width > 2) {
      this.machineSprite.texture = mTex;
      const maxH = isCompact ? 760 : 884;
      const maxW = isCompact ? 480 : 560;
      const sc = Math.min(maxW / mTex.width, maxH / mTex.height);
      this.machineSprite.scale.set(sc);
      this.machineDispW = mTex.width * sc;
      this.machineDispH = mTex.height * sc;

      // 更新夏日鲜果彩蛋机透明玻璃圆肚遮罩 + 柔和玻璃高光反光层
      const domeCy = this.machineDispH * DOME_CENTER_DY;
      const domeRx = this.machineDispW * DOME_RX_RATIO;
      const domeRy = this.machineDispH * DOME_RY_RATIO;
      this.domeMask.clear();
      this.domeMask.beginFill(0xffffff, 1);
      this.domeMask.drawEllipse(0, domeCy, domeRx, domeRy);
      this.domeMask.endFill();

      this.domeGlassOverlay.clear();
      this.domeGlassOverlay.lineStyle(7, 0xffffff, 0.45);
      this.domeGlassOverlay.arc(0, domeCy, Math.min(domeRx, domeRy) * 0.92, -2.65, -1.98);
      this.domeGlassOverlay.lineStyle(3.5, 0xffffff, 0.30);
      this.domeGlassOverlay.arc(0, domeCy, Math.min(domeRx, domeRy) * 0.94, 0.35, 0.95);
      this.domeGlassOverlay.lineStyle(0);
      this.domeGlassOverlay.beginFill(0xffffff, 0.38);
      this.domeGlassOverlay.drawEllipse(-domeRx * 0.62, domeCy - domeRy * 0.44, 16, 8);
      this.domeGlassOverlay.endFill();

      this.initDomeBallsIfNeeded(domeCy, domeRx, domeRy);
    }

    const kTex = TextureCache.get(GACHA_KNOB_V4_KEY);
    if (kTex && kTex.width > 2) {
      this.leverSprite.texture = kTex;
      const targetKnobD = this.machineDispW * MACHINE_KNOB_DIAMETER_RATIO;
      const ksc = targetKnobD / Math.max(kTex.width, kTex.height);
      this.leverSprite.scale.set(ksc);
      this.leverSprite.position.set(
        this.machineDispW * MACHINE_KNOB_DX,
        this.machineDispH * MACHINE_KNOB_DY,
      );
      this.leverBaseRotation = 0;
      this.leverSprite.rotation = this.leverBaseRotation;
    }

    this.coinBar.refreshIcon();
    this.refreshAmbientRaysSprite();
  }

  private refreshAmbientRaysSprite(): void {
    destroyContainerChildren(this.bgRays);
    const tex = TextureCache.get(GACHA_VFX_STAGE_RAYS_KEY);
    if (tex && tex.width > 2) {
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5);
      sp.scale.set(760 / Math.max(tex.width, tex.height));
      sp.blendMode = PIXI.BLEND_MODES.ADD;
      sp.tint = 0xfff0b8;
      sp.alpha = 0.28;
      this.bgRays.addChild(sp);
    }
  }

  /** 在空玻璃球舱中装入 22 颗缤纷鲜果扭蛋球（实景重力堆叠 + 拉杆时剧烈翻滚碰撞！） */
  private initDomeBallsIfNeeded(domeCy: number, domeRx: number, domeRy: number): void {
    const texR = TextureCache.get(GACHA_CAPSULE_R_ICON_KEY);
    const texSR = TextureCache.get(GACHA_CAPSULE_SR_ICON_KEY);
    const texSSR = TextureCache.get(GACHA_CAPSULE_SSR_ICON_KEY);
    if (!texR || !texSR || !texSSR) return;
    if (this.domeBalls.length > 0) return;

    // 缤纷果色变体（用 R/SR/SSR 三枚精致原球 + 清透糖果色微调，色彩丰富饱满）
    const styles: Array<{ tex: PIXI.Texture; tint: number; sizeMul: number }> = [
      { tex: texR, tint: 0xffffff, sizeMul: 1.0 },
      { tex: texSR, tint: 0xffffff, sizeMul: 1.02 },
      { tex: texSSR, tint: 0xffffff, sizeMul: 1.04 },
      { tex: texR, tint: 0xffb8c6, sizeMul: 0.96 }, // 草莓粉
      { tex: texR, tint: 0x99e0ff, sizeMul: 0.98 }, // 蓝莓天蓝
      { tex: texR, tint: 0xffe48a, sizeMul: 0.97 }, // 芒果暖黄
      { tex: texSR, tint: 0xffd0ea, sizeMul: 0.96 }, // 蜜桃粉紫
    ];

    const baseR = Math.max(16, Math.round(this.machineDispW * 0.077));
    for (let i = 0; i < DOME_BALL_COUNT; i += 1) {
      const st = styles[i % styles.length]!;
      const sp = new PIXI.Sprite(st.tex);
      sp.anchor.set(0.5);
      sp.tint = st.tint;
      const radius = baseR * st.sizeMul;
      const diameter = radius * 2.12;
      sp.scale.set(diameter / Math.max(st.tex.width, st.tex.height));

      // 错落排在球舱中下半部自然重力成堆（上方留出通透玻璃空气隙，翻滚时一飞冲天！）
      const row = Math.floor(i / 5);
      const col = i % 5;
      const spreadX = (col - 2) * radius * 1.5 + (row % 2 === 0 ? -radius * 0.32 : radius * 0.32);
      const x = Math.max(-domeRx * 0.72, Math.min(domeRx * 0.72, spreadX));
      const y = domeCy + domeRy * 0.68 - row * radius * 1.05;
      const angle = ((i * 53) % 360) * (Math.PI / 180) - Math.PI;

      sp.position.set(x, y);
      sp.rotation = angle * 0.35;
      this.domeBallsLayer.addChild(sp);

      this.domeBalls.push({
        sprite: sp,
        x,
        y,
        vx: 0,
        vy: 0,
        radius,
        angle: sp.rotation,
        omega: 0,
      });
    }
    // 预热 32 步让球体在首帧就呈现紧密真实的重力堆叠
    for (let step = 0; step < 32; step += 1) {
      this.stepDomeBallPhysics(0.016, 0);
    }
  }

  /** 给球舱内全部 22 颗彩蛋施加一次猛烈翻滚涡流冲量 */
  private kickDomeBallsTumbler(strength: number): void {
    const domeCy = this.machineDispH * DOME_CENTER_DY;
    this.domeChurnSwirlDir = -this.domeChurnSwirlDir;
    for (const ball of this.domeBalls) {
      const dx = ball.x;
      const dy = ball.y - domeCy;
      const len = Math.max(12, Math.hypot(dx, dy));
      // 切向涡流 + 向上喷涌 + 随机扰动
      const tx = (-dy / len) * this.domeChurnSwirlDir;
      const ty = (dx / len) * this.domeChurnSwirlDir;
      ball.vx += tx * strength * 460 + (Math.random() - 0.5) * strength * 360;
      ball.vy += ty * strength * 340 - (300 + Math.random() * 320) * strength;
      ball.omega += (Math.random() - 0.5) * 16 * strength;
    }
  }

  private stepDomeBallPhysics(dt: number, churnPower: number): void {
    if (this.domeBalls.length === 0) return;
    const domeCy = this.machineDispH * DOME_CENTER_DY;
    const domeRx = this.machineDispW * DOME_RX_RATIO;
    const domeRy = this.machineDispH * DOME_RY_RATIO;
    const gravity = churnPower > 0.15 ? 460 : 1180;
    const damp = churnPower > 0.15 ? 0.992 : 0.92;

    for (const b of this.domeBalls) {
      b.vy += gravity * dt;
      if (churnPower > 0.05) {
        // 持续旋转搅拌力场 + 底部中央上顶喷流，让所有彩蛋满舱翻飞！
        const dx = b.x;
        const dy = b.y - domeCy;
        const dist = Math.max(10, Math.hypot(dx, dy));
        const swirl = 760 * churnPower * this.domeChurnSwirlDir;
        b.vx += (-dy / dist) * swirl * dt;
        b.vy += (dx / dist) * swirl * 0.75 * dt;
        if (b.y > domeCy + domeRy * 0.25 && Math.abs(b.x) < domeRx * 0.45) {
          b.vy -= 1350 * churnPower * dt;
          b.vx += (Math.random() - 0.5) * 480 * churnPower * dt;
        }
      }

      b.vx *= damp;
      b.vy *= damp;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.angle += b.omega * dt;
      b.omega *= churnPower > 0.1 ? 0.985 : 0.92;

      // 椭圆球舱内壁约束与弹性反弹
      const effRx = Math.max(20, domeRx - b.radius * 0.92);
      const effRy = Math.max(20, domeRy - b.radius * 0.92);
      const nx = b.x / effRx;
      const ny = (b.y - domeCy) / effRy;
      const ellSq = nx * nx + ny * ny;
      if (ellSq > 1) {
        const ell = Math.sqrt(ellSq);
        b.x = (nx / ell) * effRx;
        b.y = domeCy + (ny / ell) * effRy;
        // 沿法向反射速度
        const gx = nx / effRx;
        const gy = ny / effRy;
        const gLen = Math.max(0.0001, Math.hypot(gx, gy));
        const unx = gx / gLen;
        const uny = gy / gLen;
        const vn = b.vx * unx + b.vy * uny;
        if (vn > 0) {
          const bounce = churnPower > 0.1 ? 0.72 : 0.32;
          b.vx -= (1 + bounce) * vn * unx;
          b.vy -= (1 + bounce) * vn * uny;
          b.omega += (b.vx * -uny + b.vy * unx) * 0.015;
        }
      }
    }

    // 球与球之间弹性分离碰撞（22 颗仅 231 对，微秒级零 GC）
    const n = this.domeBalls.length;
    for (let i = 0; i < n; i += 1) {
      const a = this.domeBalls[i]!;
      for (let j = i + 1; j < n; j += 1) {
        const b = this.domeBalls[j]!;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const minDist = (a.radius + b.radius) * 0.92;
        const dSq = dx * dx + dy * dy;
        if (dSq >= minDist * minDist || dSq < 0.0001) continue;
        const dist = Math.sqrt(dSq);
        const overlap = (minDist - dist) * 0.5;
        const ux = dx / dist;
        const uy = dy / dist;
        a.x -= ux * overlap;
        a.y -= uy * overlap;
        b.x += ux * overlap;
        b.y += uy * overlap;

        const rvx = b.vx - a.vx;
        const rvy = b.vy - a.vy;
        const vn = rvx * ux + rvy * uy;
        if (vn < 0) {
          const imp = -(1 + (churnPower > 0.1 ? 0.65 : 0.25)) * vn * 0.5;
          a.vx -= imp * ux;
          a.vy -= imp * uy;
          b.vx += imp * ux;
          b.vy += imp * uy;
        }
      }
    }

    // 同步渲染节点
    for (const b of this.domeBalls) {
      b.sprite.position.set(b.x, b.y);
      b.sprite.rotation = b.angle;
    }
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
    const w = 132;
    const h = 42;
    this.ticketPillRoot.addChild(createCenteredDarkHudPill(w, h));

    const tTex = TextureCache.get(GACHA_UNIVERSAL_TICKET_ICON_KEY);
    if (tTex && tTex.width > 2) {
      const sp = new PIXI.Sprite(tTex);
      sp.anchor.set(0.5);
      sp.scale.set(42 / Math.max(tTex.width, tTex.height));
      sp.position.set(-w / 2 + 16, 0);
      this.ticketPillRoot.addChild(sp);
    }

    const lbl = new PIXI.Text(`券 ${tickets}`, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 22,
      fill: 0xffffff,
      fontWeight: '900',
      stroke: 0x120d09,
      strokeThickness: 2,
      lineJoin: 'round',
    });
    lbl.anchor.set(0.5, 0.5);
    lbl.resolution = 2;
    lbl.position.set(14, -0.5);
    this.ticketPillRoot.addChild(lbl);
    this.ticketPillRoot.hitArea = new PIXI.Rectangle(-w / 2, -h / 2, w, h);
  }

  private refreshShopStarPill(): void {
    destroyContainerChildren(this.shopStarPillRoot);
    const star = getFruitShopStarSummary();
    const owned = getTotalOwnedCosmetics();
    const tokens = getStarTokenBalance();
    const labelStr = `${star.starLevel}星 ${star.title}  ·  藏品 ${owned}/${COSMETIC_CATALOG.length}  ·  果徽 ${tokens}`;
    const txt = new PIXI.Text(labelStr, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 18,
      fill: 0x5c2b10,
      fontWeight: '900',
    });
    txt.anchor.set(0, 0.5);
    txt.resolution = 2;

    const starIcSz = 24;
    const contentW = starIcSz + 6 + txt.width;
    const pw = Math.min(Game.logicWidth - 32, Math.max(464, Math.ceil(contentW + 110)));
    const ph = 46;
    const stripTex = TextureCache.get(GACHA_UI_TOKEN_STRIP_KEY);
    if (stripTex && stripTex.width > 2) {
      const sp = new PIXI.Sprite(stripTex);
      sp.anchor.set(0.5);
      sp.width = pw;
      sp.height = ph;
      this.shopStarPillRoot.addChild(sp);
    } else {
      const bg = new PIXI.Graphics();
      bg.beginFill(0xfff6e3, 0.94);
      bg.lineStyle(2.5, 0x7a4722, 0.92);
      bg.drawRoundedRect(-pw / 2, -ph / 2, pw, ph, ph / 2);
      bg.endFill();
      this.shopStarPillRoot.addChild(bg);
    }

    const row = new PIXI.Container();
    const sTex = TextureCache.get(GACHA_UI_STAR_LIT_KEY);
    if (sTex && sTex.width > 2) {
      const ssp = new PIXI.Sprite(sTex);
      ssp.anchor.set(0.5);
      ssp.scale.set(starIcSz / Math.max(sTex.width, sTex.height));
      ssp.position.set(-contentW / 2 + starIcSz / 2, -1);
      row.addChild(ssp);
    }
    txt.position.set(-contentW / 2 + starIcSz + 6, 0);
    row.addChild(txt);
    const maxInner = pw - 96;
    if (contentW > maxInner) row.scale.set(maxInner / contentW);
    this.shopStarPillRoot.addChild(row);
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
    bg.beginFill(0xfff9ea, 0.94);
    bg.lineStyle(3, 0x6b3f1c, 0.92);
    bg.drawRoundedRect(-pw / 2, -ph / 2, pw, ph, ph / 2);
    bg.endFill();

    if (ratio > 0) {
      const innerW = Math.max(ph - 8, (pw - 8) * ratio);
      bg.lineStyle(0);
      bg.beginFill(remain <= 2 ? 0xffb31c : 0x5cd675, 0.96);
      bg.drawRoundedRect(-pw / 2 + 4, -ph / 2 + 4, innerW, ph - 8, (ph - 8) / 2);
      bg.endFill();
    }
    this.pityRoot.addChild(bg);

    const text = new PIXI.Text(
      remain === 1
        ? '✦ 下一发必出传说金蛋 SSR！ ✦'
        : `再抽 ${remain} 次必出传说金蛋`,
      {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 18,
        fill: remain <= 2 ? 0xd9480f : 0x5c2b10,
        fontWeight: '900',
        stroke: 0xffffff,
        strokeThickness: 3.5,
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
    const dailyAd = getGachaDailyAdStatus();
    const isCompact = Game.logicHeight < 1420;
    const btnH = isCompact ? 76 : 84;

    if (dailyAd.freePullsRemaining > 0) {
      const freeBtn = this.createFreeAdPullButton(
        266,
        btnH,
        dailyAd.freePullsRemaining,
        dailyAd.freePullCap,
        () => {
          void this.triggerFreeAdPull();
        },
      );
      freeBtn.position.set(-184, 0);
      this.buttonsRoot.addChild(freeBtn);
    } else {
      const singleBtn = this.createPullActionButton({
        width: 266,
        height: btnH,
        title: '抽 1 次',
        cost: GACHA_PULL_COST,
        affordable: balance >= GACHA_PULL_COST,
        variant: 'blue',
        onTap: () => this.triggerSinglePull(),
      });
      singleBtn.position.set(-184, 0);
      this.buttonsRoot.addChild(singleBtn);
    }

    const tenBtn = this.createPullActionButton({
      width: 356,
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

  private createFreeAdPullButton(
    w: number,
    h: number,
    remaining: number,
    cap: number,
    onTap: () => void,
  ): PIXI.Container {
    const root = new PIXI.Container();
    const greenTex = getStorybookModalV2Tex('ctaGreen');
    if (greenTex && greenTex.width > 2) {
      const bsp = new PIXI.Sprite(greenTex);
      bsp.anchor.set(0.5);
      bsp.width = w;
      bsp.height = h;
      root.addChild(bsp);
    } else {
      const g = new PIXI.Graphics();
      g.beginFill(0x47bd33, 1);
      g.drawRoundedRect(-w / 2, -h / 2, w, h, h / 2);
      g.endFill();
      root.addChild(g);
    }

    const videoIc = createStorybookVideoIcon(0.84);
    const title = new PIXI.Text('免费抽 1 次', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 26,
      fill: 0xffffff,
      fontWeight: '900',
      stroke: 0x1a5912,
      strokeThickness: 6,
      lineJoin: 'round',
    });
    title.anchor.set(0, 0.5);
    title.resolution = 2;

    const totalW = 30 + 10 + title.width;
    videoIc.position.set(-totalW / 2 + 15, -1);
    title.position.set(-totalW / 2 + 40, -2);
    root.addChild(videoIc, title);

    const ribWrap = this.createPaintedRibbonTag(`今日免费 ${remaining}/${cap}`, 152, 36, 13.5);
    ribWrap.position.set(w / 2 - 74, -h / 2 - 4);
    root.addChild(ribWrap);

    root.eventMode = 'static';
    root.cursor = 'pointer';
    root.hitArea = new PIXI.Rectangle(-w / 2, -h / 2, w, h);
    attachStorybookPressScale(root, 1);
    root.on('pointertap', () => {
      if (this.ceremonyActive) return;
      onTap();
    });
    return root;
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
    const textStroke = variant === 'gold' ? 0x6b2806 : 0x144070;

    // 100% 手绘果冻立体主抽钮贴图（ui_btn_blue_v4 / daily_cta_orange_v2，零程序圆角矩形！）
    const btnTex =
      variant === 'gold'
        ? getStorybookModalV2Tex('ctaOrange')
        : TextureCache.get(GACHA_UI_BTN_BLUE_KEY);
    if (btnTex && btnTex.width > 2) {
      const bsp = new PIXI.Sprite(btnTex);
      bsp.anchor.set(0.5);
      bsp.width = w;
      bsp.height = h;
      root.addChild(bsp);
    }

    const title = new PIXI.Text(opts.title, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: variant === 'gold' ? 30 : 27,
      fill: 0xffffff,
      fontWeight: '900',
      stroke: textStroke,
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
      stroke: textStroke,
      strokeThickness: 5,
      lineJoin: 'round',
    });
    costTxt.anchor.set(0, 0.5);
    costTxt.resolution = 2;

    const costSpan = 34 + costTxt.width;
    const totalW = title.width + 16 + costSpan;
    const leftX = -totalW / 2;
    title.position.set(leftX + title.width / 2, -3);

    coinIc.position.set(leftX + title.width + 28, -1);
    costTxt.position.set(leftX + title.width + 48, -1);
    root.addChild(title, coinIc, costTxt);

    if (opts.ribbonTag) {
      const ribWrap = this.createPaintedRibbonTag(opts.ribbonTag, 174, 38, 14);
      ribWrap.position.set(w / 2 - 86, -h / 2 - 4);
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
    const dockW = Game.logicWidth - 20;
    const dockH = isCompact ? 114 : 126;

    // 100% 等比九宫格手绘薄荷奶油莓果展槽（NineSlicePlane 等比缩放：左右草莓耳边严格 1:1 零拉伸变形！）
    const trayTex = TextureCache.get(GACHA_PRIZE_TRAY_V4_KEY);
    if (trayTex && trayTex.width > 2 && trayTex.height > 2) {
      const uScale = dockH / trayTex.height;
      const nine = new PIXI.NineSlicePlane(trayTex, 140, 44, 140, 44);
      nine.height = trayTex.height;
      nine.width = Math.max(trayTex.width, Math.round(dockW / uScale));
      nine.scale.set(uScale);
      nine.position.set(-dockW / 2, -dockH / 2);
      this.previewDockRoot.addChild(nine);
    } else {
      const fb = new PIXI.Graphics();
      fb.beginFill(0xfff9ea, 0.96);
      fb.lineStyle(3.5, 0x5c2b10, 1);
      fb.drawRoundedRect(-dockW / 2, -dockH / 2, dockW, dockH, 28);
      fb.endFill();
      this.previewDockRoot.addChild(fb);
    }

    // 顶部居中偏左：本游统一风格手绘珊瑚丝带标「萌宠彩蛋池」
    const poolRibbon = createStorybookRibbonBadge('萌宠彩蛋池', 142, 28, 13.5);
    poolRibbon.position.set(-dockW / 2 + 150, -dockH / 2 + 1);
    this.previewDockRoot.addChild(poolRibbon);

    const featured: Array<{ kind: 'ticket' | 'cosmetic'; cosmeticId?: string; label: string }> = [
      { kind: 'cosmetic', cosmeticId: 'cos_shopkeeper_night_heron', label: '缩脖夜师傅' },
      { kind: 'cosmetic', cosmeticId: 'cos_shopkeeper_axolotl', label: '六角恐龙' },
      { kind: 'cosmetic', cosmeticId: 'cos_shopkeeper_alpaca', label: '爆炸羊驼' },
      { kind: 'cosmetic', cosmeticId: 'cos_shopkeeper_tibetan_fox', label: '方脸藏狐' },
    ];
    const slotW = 96;
    const startX = -dockW / 2 + 132;
    const cardH = isCompact ? 56 : 62;
    const labelY = isCompact ? 31 : 34;
    featured.forEach((f, idx) => {
      const cx = startX + idx * slotW;
      const cell = new PIXI.Container();
      cell.position.set(cx, 3);

      // 薄荷奶油果店质感小窗，融入展槽内腔不突兀
      const card = new PIXI.Graphics();
      card.beginFill(0xfffef8, 0.95);
      card.lineStyle(2.5, 0x76bfa2, 0.92);
      card.drawRoundedRect(-41, -cardH / 2 - 7, 82, cardH, 14);
      card.endFill();
      cell.addChild(card);

      if (f.cosmeticId) {
        const def = COSMETIC_CATALOG.find((c) => c.id === f.cosmeticId);
        if (def) {
          const ic = this.createCosmeticThumbNode(def, isCompact ? 46 : 50);
          ic.position.set(0, -7);
          cell.addChild(ic);
        }
      }

      const lb = new PIXI.Text(f.label, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: isCompact ? 13 : 14,
        fill: 0x5c2b10,
        fontWeight: '900',
        stroke: 0xfffaf0,
        strokeThickness: 2.5,
      });
      lb.anchor.set(0.5);
      lb.resolution = 2;
      lb.position.set(0, labelY);
      cell.addChild(lb);
      this.previewDockRoot.addChild(cell);
    });

    // 右侧手绘浆果紫立体果冻钮「藏品兑换亭」（严格居于等比耳边内侧，绝不挤压草莓装饰）
    const exBtnW = 166;
    const exBtnH = dockH - 42;
    const exBtn = new PIXI.Container();
    exBtn.position.set(dockW / 2 - exBtnW / 2 - 84, 2);
    const purpTex = getStorybookModalV2Tex('ctaPurple');
    if (purpTex) {
      const psp = new PIXI.Sprite(purpTex);
      psp.anchor.set(0.5);
      psp.width = exBtnW;
      psp.height = exBtnH;
      exBtn.addChild(psp);
    }

    const exTitle = new PIXI.Text('藏品兑换亭', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 20,
      fill: 0xffffff,
      fontWeight: '900',
      stroke: 0x3b126e,
      strokeThickness: 4.5,
    });
    exTitle.anchor.set(0.5);
    exTitle.resolution = 2;
    exTitle.position.set(0, -11);
    exBtn.addChild(exTitle);

    const tokens = getStarTokenBalance();
    const subRow = new PIXI.Container();
    const stTex = TextureCache.get(GACHA_STAR_TOKEN_ICON_KEY);
    const exSub = new PIXI.Text(`果徽 ${tokens}`, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 16,
      fill: 0xffe885,
      fontWeight: '900',
      stroke: 0x3b126e,
      strokeThickness: 3,
    });
    exSub.anchor.set(0, 0.5);
    exSub.resolution = 2;
    const icSz = 22;
    const rowW = icSz + 5 + exSub.width;
    if (stTex) {
      const stSp = new PIXI.Sprite(stTex);
      stSp.anchor.set(0.5);
      stSp.scale.set(icSz / Math.max(stTex.width, stTex.height));
      stSp.position.set(-rowW / 2 + icSz / 2, 0);
      subRow.addChild(stSp);
    }
    exSub.position.set(-rowW / 2 + icSz + 5, 0);
    subRow.addChild(exSub);
    subRow.position.set(0, 14);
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
    const synthReadyCount = getSynthesizableCosmeticCount();
    if (synthReadyCount > 0) {
      const dot = new PIXI.Container();
      dot.position.set(exBtnW / 2 - 10, -exBtnH / 2 + 8);
      const dg = new PIXI.Graphics();
      dg.beginFill(0xff4238, 1);
      dg.lineStyle(2.5, 0xfffef8, 1);
      dg.drawCircle(0, 0, 14);
      dg.endFill();
      const dt = new PIXI.Text(synthReadyCount > 9 ? '9+' : String(synthReadyCount), {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 14,
        fill: 0xffffff,
        fontWeight: '900',
      });
      dt.anchor.set(0.5);
      dt.resolution = 2;
      dot.addChild(dg, dt);
      exBtn.addChild(dot);
    }
    this.previewDockRoot.addChild(exBtn);
  }

  // ==================== 五幕真物理翻滚 + 掉落爆蛋 + 全屏星幕手绘卡演出 ====================

  private triggerSinglePull(): void {
    const res: GachaPullResult = pullGachaOnce();
    if (!res.ok || !res.drop) {
      AudioManager.playSoftBumpSound();
      if (getGachaDailyAdStatus().coinGrantsRemaining > 0) {
        this.openCoinRefillModal(GACHA_PULL_COST);
      } else {
        this.showToast(`金币不足，单抽需要 ${GACHA_PULL_COST} 金币`);
      }
      return;
    }
    this.refreshAllUi();
    this.playDramaticDropCeremony([res.drop], false);
  }

  private async triggerFreeAdPull(): Promise<void> {
    if (this.ceremonyActive || this.gachaAdBusy) return;
    const status = getGachaDailyAdStatus();
    if (status.freePullsRemaining <= 0) {
      this.refreshButtons();
      return;
    }
    AudioManager.playButtonSound();
    this.gachaAdBusy = true;
    try {
      const adRes = await showRewardedAd({
        scene: 'gacha_free_ad_pull',
        extra: { used_after: status.freePullsUsed + 1 },
      });
      if (adRes !== 'completed' && adRes !== 'unavailable') {
        this.showToast(adRes === 'skipped' ? '看完视频即可免费抽 1 次彩蛋' : '视频暂不可用，请稍后再试');
        return;
      }
      if (adRes === 'unavailable') {
        recordDailyAdMilestoneView();
      }
      const res = pullGachaOnceByAd();
      if (!res.ok || !res.drop) {
        this.refreshAllUi();
        return;
      }
      this.refreshAllUi();
      this.playDramaticDropCeremony([res.drop], false);
    } finally {
      this.gachaAdBusy = false;
    }
  }

  private triggerTenPull(): void {
    const res: GachaBatchPullResult = pullGachaTen();
    if (!res.ok || res.drops.length === 0) {
      AudioManager.playSoftBumpSound();
      if (getGachaDailyAdStatus().coinGrantsRemaining > 0) {
        this.openCoinRefillModal(GACHA_TEN_PULL_COST);
      } else {
        this.showToast(`金币不足，十连需要 ${GACHA_TEN_PULL_COST} 金币`);
      }
      return;
    }
    this.refreshAllUi();
    this.playDramaticDropCeremony(res.drops, true);
  }

  /** 金币不足一键看广告领 80 金币（恰好够单抽 1 次 · 每日限 2 次 · 一体化手绘看板） */
  private openCoinRefillModal(neededCoins: number): void {
    this.closeModal();
    const status = getGachaDailyAdStatus();
    if (status.coinGrantsRemaining <= 0) {
      this.showToast(`金币不足，需要 ${neededCoins} 金币`);
      return;
    }
    trackAdEntryShow({
      scene: 'gacha_coin_refill_ad',
      extra: { needed_coins: neededCoins, remaining: status.coinGrantsRemaining },
    });

    const { root, stage } = createCompactStorybookBoardShell(
      '金币补给',
      () => {
        AudioManager.playButtonSound();
        this.closeModal();
      },
      true,
      true,
    );

    const aura = createSoftWarmAuraSprite(216, 0xffd75e, 0.58);
    aura.position.set(0, -86);
    stage.addChild(aura);

    const coinIc = createCoinIcon(56);
    coinIc.position.set(0, -96);
    stage.addChild(coinIc);

    const amountTxt = new PIXI.Text(`+${GACHA_AD_COIN_GRANT_AMOUNT} 金币`, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 40,
      fill: 0xe66212,
      fontWeight: '900',
      stroke: 0xfff8e2,
      strokeThickness: 6.5,
      lineJoin: 'round',
    });
    amountTxt.anchor.set(0.5);
    amountTxt.resolution = 2;
    amountTxt.position.set(0, -14);
    stage.addChild(amountTxt);

    const sub = new PIXI.Text(`立刻够抽 1 次彩蛋 · 今日余 ${status.coinGrantsRemaining}/${status.coinGrantCap} 次`, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 19,
      fill: 0x7c4a22,
      fontWeight: '900',
    });
    sub.anchor.set(0.5);
    sub.resolution = 2;
    sub.position.set(0, 38);
    stage.addChild(sub);

    const claimBtn = createStorybookCtaPill(
      `免费领 +${GACHA_AD_COIN_GRANT_AMOUNT} 金币`,
      360,
      82,
      'orange',
      () => {
        void this.handleClaimGachaCoinRefillByAd();
      },
      { fontSize: 26, leftIcon: createStorybookVideoIcon(0.92) },
    );
    claimBtn.position.set(0, 130);
    stage.addChild(claimBtn);

    const skipTxt = new PIXI.Text('去闯关赚金币 ›', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 19,
      fill: 0x855028,
      fontWeight: '900',
    });
    skipTxt.anchor.set(0.5);
    skipTxt.resolution = 2;
    skipTxt.position.set(0, 198);
    skipTxt.eventMode = 'static';
    skipTxt.cursor = 'pointer';
    skipTxt.hitArea = new PIXI.Rectangle(-110, -22, 220, 44);
    skipTxt.on('pointertap', () => {
      AudioManager.playButtonSound();
      this.closeModal();
    });
    stage.addChild(skipTxt);

    this.modalLayer.addChild(root);
  }

  private async handleClaimGachaCoinRefillByAd(): Promise<void> {
    if (this.gachaAdBusy) return;
    const status = getGachaDailyAdStatus();
    if (status.coinGrantsRemaining <= 0) {
      this.closeModal();
      return;
    }
    AudioManager.playButtonSound();
    this.gachaAdBusy = true;
    try {
      const adRes = await showRewardedAd({
        scene: 'gacha_coin_refill_ad',
        extra: { used_after: status.coinGrantsUsed + 1 },
      });
      if (adRes !== 'completed' && adRes !== 'unavailable') {
        this.showToast(adRes === 'skipped' ? `看完视频即可立领 ${GACHA_AD_COIN_GRANT_AMOUNT} 金币` : '视频暂不可用，请稍后再试');
        return;
      }
      if (adRes === 'unavailable') {
        recordDailyAdMilestoneView();
      }
      const grant = claimGachaAdCoinGrant();
      if (grant.ok) {
        AudioManager.playCoinSparkleSound();
        this.closeModal();
        this.refreshAllUi();
        this.coinBar.showGainPopup(grant.coinsGranted);
        this.showToast(`已领 +${grant.coinsGranted} 金币，快来抽彩蛋！`);
      }
    } finally {
      this.gachaAdBusy = false;
    }
  }

  /**
   * Act I（球舱 22 颗彩蛋狂暴翻滚）→ Act II（出蛋口物理连发掉落 + 弹跳飞阵）→ Act III/IV/V（手绘雕花品阶卡星幕爆开）
   */
  private playDramaticDropCeremony(drops: readonly GachaResolvedDrop[], isTenPull: boolean): void {
    this.clearCeremony();
    this.ceremonyActive = true;
    this.gmButtonRoot.visible = false;
    const W = Game.logicWidth;
    const H = Game.logicHeight;
    const highest: GachaRarity = drops.some((d) => d.rarity === 'SSR')
      ? 'SSR'
      : drops.some((d) => d.rarity === 'SR')
        ? 'SR'
        : 'R';
    const hasFakeOut = drops.some((d) => d.fakeOut);

    const dim = createFullBleedDim(0.0);
    dim.eventMode = 'static';
    this.ceremonyLayer.addChild(dim);

    const dropFxLayer = new PIXI.Container();
    this.ceremonyLayer.addChild(dropFxLayer);

    const skipBtn = this.createSkipButton(() => {
      this.skipCeremonyHandler?.();
    });
    skipBtn.position.set(W - 86, gameTopBarY() + 68);
    this.ceremonyLayer.addChild(skipBtn);

    const chuteX = this.machineStageRoot.x + this.machineDispW * MACHINE_CHUTE_DX;
    const chuteY = this.machineStageRoot.y + this.machineDispH * MACHINE_CHUTE_DY;
    const counterY = this.machineStageRoot.y + this.machineDispH * 0.48;

    // 启动球舱内 22 颗彩蛋狂暴翻滚！
    this.domeChurnPower = isTenPull ? 1.25 : 0.95;
    this.kickDomeBallsTumbler(isTenPull ? 1.35 : 1.0);
    Haptics.medium();
    AudioManager.playGachaPullSound();

    // 准备从出蛋口逐颗掉落的真实彩蛋节点（单抽 1 颗、十连 10 颗连发！）
    interface FallingEgg {
      readonly drop: GachaResolvedDrop;
      readonly node: PIXI.Sprite;
      readonly glow: PIXI.Sprite;
      readonly targetX: number;
      readonly targetY: number;
      readonly delay: number;
      launched: boolean;
      landed: boolean;
      elapsed: number;
    }

    const targets = this.computeStageCardPositions(isTenPull);
    const eggs: FallingEgg[] = drops.map((drop, idx) => {
      const showRarity: GachaRarity = drop.fakeOut ? 'SR' : drop.rarity;
      const sp = new PIXI.Sprite(this.getCapsuleTexture(showRarity));
      sp.anchor.set(0.5);
      sp.position.set(chuteX, chuteY);
      sp.scale.set(0.01);
      sp.visible = false;

      const glow = createSoftWarmAuraSprite(isTenPull ? 118 : 220, RARITY_THEMES[showRarity].glow, 0.72);
      glow.blendMode = PIXI.BLEND_MODES.ADD;
      glow.position.set(chuteX, chuteY);
      glow.visible = false;

      dropFxLayer.addChild(glow, sp);
      return {
        drop,
        node: sp,
        glow,
        targetX: targets[idx]?.x ?? W / 2,
        targetY: targets[idx]?.y ?? Math.round(H * 0.48),
        delay: isTenPull ? idx * 0.065 : 0,
        launched: false,
        landed: false,
        elapsed: 0,
      };
    });

    const flash = new PIXI.Graphics();
    flash.beginFill(0xfff8d2, 1);
    flash.drawRect(-200, 0, W + 400, H);
    flash.endFill();
    flash.alpha = 0;

    const fakeoutBanner = new PIXI.Text('✦ 传说逆袭 · 紫变金！ ✦', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 38,
      fill: 0xffe44d,
      fontWeight: '900',
      stroke: 0x6b2204,
      strokeThickness: 8,
      lineJoin: 'round',
    });
    fakeoutBanner.anchor.set(0.5);
    fakeoutBanner.resolution = 2;
    fakeoutBanner.position.set(W / 2, Math.round(H * 0.24));
    fakeoutBanner.visible = false;

    dropFxLayer.addChild(fakeoutBanner, flash);

    let done = false;
    let t = 0;
    let secondKickDone = false;
    let fakeoutTriggered = false;

    const act1Dur = 0.72; // 摇杆下压 + 球舱 22 颗彩蛋激烈翻滚！
    const eggFlightDur = isTenPull ? 0.56 : 0.62;
    const act2End = act1Dur + (isTenPull ? 0.65 + eggFlightDur : eggFlightDur);
    const suspenseDur = hasFakeOut ? 0.78 : 0.28;
    const totalDur = act2End + suspenseDur;

    const finishToReveal = (instantAll: boolean): void => {
      if (done) return;
      done = true;
      this.removeTransientTicker(tick);
      this.domeChurnPower = 0;
      this.resetMachineTransform();
      if (instantAll) {
        this.showStarryCardStage(drops, isTenPull, true);
      } else {
        this.showNewCosmeticSpotlightsThenStage(drops, isTenPull);
      }
    };
    this.skipCeremonyHandler = () => finishToReveal(true);

    const tick = (dt: number): void => {
      if (done) return;
      t += dt;

      // Act I: 圆形白旋钮顺时针畅快旋转 360° + 机身震颤 + 球舱内 22 颗彩蛋猛烈翻滚碰撞！
      if (t <= act1Dur) {
        const p = t / act1Dur;
        this.leverSprite.rotation = this.leverBaseRotation + p * Math.PI * 2;
        const shake = 2 + Math.sin(p * Math.PI) * 9;
        this.machineBodyRoot.position.set(
          Math.sin(t * 62) * shake,
          Math.cos(t * 48) * shake * 0.4,
        );
        const sq = 1 + Math.sin(p * Math.PI) * 0.055;
        this.machineBodyRoot.scale.set(sq, 1 / sq);
        this.bgRays.rotation += dt * 3.0;
        if (!secondKickDone && p > 0.38) {
          secondKickDone = true;
          this.kickDomeBallsTumbler(isTenPull ? 1.4 : 1.0);
          Haptics.medium();
        }
        return;
      }

      // Act II: 彩蛋从出蛋口物理掉出、在木桌弹跳一下后优雅弧线飞向星光阵位！
      this.domeChurnPower = Math.max(0, this.domeChurnPower - dt * 1.4);
      this.resetMachineTransform();
      const t2 = t - act1Dur;
      dim.alpha = Math.min(0.84, (t2 / 0.45) * 0.84);
      this.bgRays.rotation += dt * 3.4;

      for (const egg of eggs) {
        if (t2 < egg.delay) continue;
        if (!egg.launched) {
          egg.launched = true;
          egg.node.visible = true;
          egg.glow.visible = true;
          this.drawChuteGlow(egg.drop.fakeOut ? 'SR' : egg.drop.rarity, 1);
          Haptics.light();
          AudioManager.playGachaCapsulePopSound();
          this.spawnConfettiBurst(dropFxLayer, chuteX, chuteY + 12, RARITY_THEMES[egg.drop.rarity].glow, isTenPull ? 5 : 14);
        }
        egg.elapsed += dt;
        const u = Math.min(1, egg.elapsed / eggFlightDur);
        if (u < 0.28) {
          // 阶段 A：从出蛋口重力掉到胡桃木台面并弹起（真实掉落感！）
          const d = u / 0.28;
          const dropY = chuteY + (counterY - chuteY) * (d * d);
          const sc = (isTenPull ? 0.56 : 0.92) * (0.38 + 0.62 * d);
          egg.node.position.set(chuteX + (egg.targetX - chuteX) * 0.08 * d, dropY);
          egg.glow.position.copyFrom(egg.node.position);
          egg.node.scale.set(sc * (1 + d * 0.12), sc * (1 - d * 0.1));
          egg.node.rotation = d * 1.6;
        } else {
          // 阶段 B：触台面后弹跳腾空，拖着星芒弧线落向舞台卡位！
          const f = (u - 0.28) / 0.72;
          const ease = 1 - Math.pow(1 - f, 3);
          const sx = chuteX + (egg.targetX - chuteX) * 0.08;
          const sy = counterY;
          const x = sx + (egg.targetX - sx) * ease;
          const y = sy + (egg.targetY - sy) * ease - Math.sin(f * Math.PI) * (isTenPull ? 130 : 160);
          const finalSc = isTenPull ? 0.64 : 1.18;
          egg.node.position.set(x, y);
          egg.glow.position.set(x, y);
          egg.node.scale.set(finalSc * (0.85 + 0.15 * ease));
          egg.node.rotation = (1 - ease) * 3.8 + Math.sin(t * 18) * 0.12;
        }
        if (u >= 1 && !egg.landed) {
          egg.landed = true;
          egg.node.rotation = 0;
          this.spawnConfettiBurst(dropFxLayer, egg.targetX, egg.targetY, RARITY_THEMES[egg.drop.rarity].glow, isTenPull ? 6 : 16);
        }
      }

      // Act II.5: 全部彩蛋落阵后抖动蓄力 + 传说金蛋「紫变金」惊喜雷闪反转！
      if (t >= act2End) {
        this.chuteGlow.clear();
        const su = (t - act2End) / suspenseDur;
        for (const egg of eggs) {
          egg.node.rotation = Math.sin(t * 54) * (0.14 + su * 0.14);
          const baseSc = isTenPull ? 0.64 : 1.18;
          egg.node.scale.set(baseSc * (1 + Math.sin(su * Math.PI) * 0.12));
        }

        if (hasFakeOut && su >= 0.42 && !fakeoutTriggered) {
          fakeoutTriggered = true;
          fakeoutBanner.visible = true;
          flash.alpha = 0.88;
          Haptics.heavy();
          AudioManager.playGachaJackpotSound();
          for (const egg of eggs) {
            if (egg.drop.fakeOut) {
              egg.node.texture = this.getCapsuleTexture('SSR');
              egg.glow.tint = RARITY_THEMES.SSR.glow;
              this.spawnConfettiBurst(dropFxLayer, egg.targetX, egg.targetY, 0xffd84a, 28);
            }
          }
        }
        flash.alpha = Math.max(0, flash.alpha - dt * 2.8);
      }

      if (t >= totalDur) {
        Haptics.heavy();
        if (!fakeoutTriggered) {
          const hasJackpot = drops.some((d) => d.rarity === 'SSR' || Boolean(d.cosmetic));
          if (hasJackpot) {
            AudioManager.playGachaJackpotSound();
          } else {
            AudioManager.playGachaRewardRevealSound();
          }
        }
        finishToReveal(false);
      }
    };

    this.addTransientTicker(tick);
  }

  private computeStageCardPositions(isTenPull: boolean): Array<{ x: number; y: number }> {
    const W = Game.logicWidth;
    const H = Game.logicHeight;
    const isCompact = H < 1420;
    if (!isTenPull) {
      return [{ x: W / 2, y: Math.round(H * 0.48) }];
    }
    const cardW = 134;
    const cardH = isCompact ? 196 : 216;
    const gapX = 12;
    const gapY = isCompact ? 30 : 44;
    const totalW = 5 * cardW + 4 * gapX;
    const startX = W / 2 - totalW / 2 + cardW / 2;
    const row0Y = Math.round(H * (isCompact ? 0.37 : 0.39));
    const list: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < 10; i += 1) {
      const r = Math.floor(i / 5);
      const c = i % 5;
      list.push({
        x: startX + c * (cardW + gapX),
        y: row0Y + r * (cardH + gapY),
      });
    }
    return list;
  }

  private showNewCosmeticSpotlightsThenStage(
    drops: readonly GachaResolvedDrop[],
    isTenPull: boolean,
  ): void {
    const newDrops = drops.filter((d) => d.cosmetic && d.cosmeticGrant?.isNew).slice(0, 2);
    const nextSpotlight = (idx: number): void => {
      if (idx >= newDrops.length) {
        this.showStarryCardStage(drops, isTenPull, false);
        return;
      }
      this.showCosmeticSpotlight(newDrops[idx]!, () => nextSpotlight(idx + 1));
    };
    nextSpotlight(0);
  }

  /**
   * Act IV/V：全屏星光舞台 + 手绘节庆飘带 + 3D 翻牌手绘雕花品阶卡（彻底告别白底丑文字框！）
   */
  private showStarryCardStage(
    drops: readonly GachaResolvedDrop[],
    isTenPull: boolean,
    instantFlip: boolean,
  ): void {
    this.clearCeremony();
    this.ceremonyActive = true;
    this.gmButtonRoot.visible = false;
    const W = Game.logicWidth;
    const H = Game.logicHeight;
    const isCompact = H < 1420;

    // 1. 深邃星光夜幕（零白色丑大框！）+ 旋转金色庆典光束 + 闪烁星粒
    const dim = createFullBleedDim(0.84);
    dim.eventMode = 'static';
    this.ceremonyLayer.addChild(dim);

    const stageRays = new PIXI.Container();
    stageRays.position.set(W / 2, Math.round(H * 0.48));
    const highest: GachaRarity = drops.some((d) => d.rarity === 'SSR')
      ? 'SSR'
      : drops.some((d) => d.rarity === 'SR')
        ? 'SR'
        : 'R';
    stageRays.addChild(this.createStageGodRaysSprite(highest, 980));
    this.ceremonyLayer.addChild(stageRays);

    const stageFxLayer = new PIXI.Container();
    this.ceremonyLayer.addChild(stageFxLayer);

    // 手绘立体小金星点缀深邃星幕（替代粗糙代码菱形！）
    const starTex = TextureCache.get(GACHA_UI_STAR_LIT_KEY);
    if (starTex && starTex.width > 2) {
      const starSeeds = [
        { x: 0.10, y: 0.14, sz: 22, a: 0.85, rot: -0.2 },
        { x: 0.89, y: 0.16, sz: 19, a: 0.80, rot: 0.3 },
        { x: 0.12, y: 0.72, sz: 20, a: 0.75, rot: 0.15 },
        { x: 0.88, y: 0.71, sz: 22, a: 0.82, rot: -0.25 },
        { x: 0.24, y: 0.81, sz: 15, a: 0.65, rot: 0.4 },
        { x: 0.76, y: 0.82, sz: 16, a: 0.70, rot: -0.35 },
      ];
      for (const s of starSeeds) {
        const sp = new PIXI.Sprite(starTex);
        sp.anchor.set(0.5);
        sp.scale.set(s.sz / Math.max(starTex.width, starTex.height));
        sp.alpha = s.a;
        sp.rotation = s.rot;
        sp.position.set(Math.round(W * s.x), Math.round(H * s.y));
        stageFxLayer.addChild(sp);
      }
    }

    // 2. 顶部手绘珊瑚鎏金节庆飘带（gacha_ribbon_v3.png，纯美术横幅零丑字框！）
    const ribbonY = Math.round(H * (isCompact ? 0.13 : 0.145));
    const ribbonWrap = new PIXI.Container();
    ribbonWrap.position.set(W / 2, ribbonY);
    const rTex = TextureCache.get(GACHA_RIBBON_V3_KEY);
    if (rTex && rTex.width > 2) {
      const rsp = new PIXI.Sprite(rTex);
      rsp.anchor.set(0.5);
      rsp.scale.set((isTenPull ? 560 : 480) / rTex.width);
      ribbonWrap.addChild(rsp);
    }
    const headerTitle = new PIXI.Text(isTenPull ? '十连大丰收' : '恭喜获得', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: isTenPull ? 36 : 38,
      fill: 0xfff8cf,
      fontWeight: '900',
      stroke: 0x6e1f08,
      strokeThickness: 7,
      lineJoin: 'round',
    });
    headerTitle.anchor.set(0.5);
    headerTitle.resolution = 2;
    headerTitle.position.set(0, -6);
    ribbonWrap.addChild(headerTitle);
    this.ceremonyLayer.addChild(ribbonWrap);

    // 3. 极简纯图标化收获统计条（[券图]+13  [果徽图]+35  [皇冠]×2 — 零废话文字！）
    const tallyBar = this.buildVisualTallyBar(drops);
    tallyBar.position.set(W / 2, ribbonY + (isCompact ? 78 : 88));
    this.ceremonyLayer.addChild(tallyBar);

    // 4. 零卡片底牌 · 纯光晕悬浮赏品阵列（直接炸裂浮现超大实体物品！）
    const positions = this.computeStageCardPositions(isTenPull);
    const cardW = isTenPull ? 136 : 320;
    const cardH = isTenPull ? (isCompact ? 196 : 216) : 380;
    const flipEntries: Array<{ card: PIXI.Container; drop: GachaResolvedDrop; x: number; y: number; delay: number; burstDone: boolean }> = [];

    drops.slice(0, isTenPull ? 10 : 1).forEach((drop, idx) => {
      const pos = positions[idx] ?? { x: W / 2, y: Math.round(H * 0.48) };
      const card = this.createIllustratedDropCard(drop, cardW, cardH, isTenPull);
      card.position.set(pos.x, pos.y);
      if (!instantFlip) {
        card.scale.set(0.12);
        card.alpha = 0;
      }
      this.ceremonyLayer.addChild(card);
      flipEntries.push({
        card,
        drop,
        x: pos.x,
        y: pos.y,
        delay: instantFlip ? 0 : idx * 0.065,
        burstDone: instantFlip,
      });
    });

    if (instantFlip) {
      this.spawnConfettiBurst(stageFxLayer, W * 0.22, ribbonY + 30, RARITY_THEMES[highest].glow, 14);
      this.spawnConfettiBurst(stageFxLayer, W * 0.78, ribbonY + 30, RARITY_THEMES[highest].glow, 14);
    }

    // 5. 底部悬浮高光 3D 行动钮（直接悬浮在深邃星幕下沿，清爽通透！）
    const btnY = H - (isCompact ? 86 : 122);
    const closeBtn = createStorybookCtaPill(
      '开心收下',
      236,
      78,
      'green',
      () => {
        AudioManager.playButtonSound();
        this.clearCeremony();
        this.ceremonyActive = false;
        this.refreshAllUi();
      },
      { fontSize: 26 },
    );
    closeBtn.position.set(W / 2 - 154, btnY);

    const dailyAdAfter = getGachaDailyAdStatus();
    const canFreeAgain = !isTenPull && dailyAdAfter.freePullsRemaining > 0;
    const againCost = isTenPull ? GACHA_TEN_PULL_COST : GACHA_PULL_COST;
    const againBtn = createStorybookCtaPill(
      canFreeAgain
        ? `免费再抽 (${dailyAdAfter.freePullsRemaining}/${dailyAdAfter.freePullCap})`
        : isTenPull
          ? `再十连 · ${againCost}`
          : `再抽1次 · ${againCost}`,
      284,
      78,
      'orange',
      () => {
        AudioManager.playButtonSound();
        this.clearCeremony();
        this.ceremonyActive = false;
        if (canFreeAgain) void this.triggerFreeAdPull();
        else if (isTenPull) this.triggerTenPull();
        else this.triggerSinglePull();
      },
      {
        fontSize: canFreeAgain ? 23 : 25,
        leftIcon: canFreeAgain ? createStorybookVideoIcon(0.84) : undefined,
      },
    );
    againBtn.position.set(W / 2 + 138, btnY);
    this.ceremonyLayer.addChild(closeBtn, againBtn);

    // 单抽抽中藏品时，在卡片下方额外加一个直接「立即上岗 / 立即穿戴」快捷钮
    if (!isTenPull && drops[0]?.cosmetic) {
      const cos = drops[0].cosmetic;
      const eq = this.isCosmeticEquipped(cos);
      const isShopkeeper = cos.category === 'shopkeeper';
      const eqBtn = createStorybookCtaPill(
        eq ? (isShopkeeper ? '营业中 ✓' : '已穿戴 ✓') : (isShopkeeper ? '立即上岗' : '立即穿戴'),
        210,
        58,
        'green',
        () => {
          AudioManager.playButtonSound();
          if (!this.isCosmeticEquipped(cos)) {
            this.toggleCosmeticEquip(cos);
            this.showToast(
              isShopkeeper
                ? `已安排「${cos.name}」到首页前台营业！`
                : `已穿戴「${cos.name}」，进${cos.modeLabel}即可看到！`,
            );
            this.showStarryCardStage(drops, false, true);
          }
        },
        { fontSize: 22 },
      );
      eqBtn.position.set(W / 2, Math.round(H * 0.48) + cardH / 2 + 44);
      this.ceremonyLayer.addChild(eqBtn);
    }

    // 持续驱动星幕旋光 + 3D 翻牌弹跳 + SSR 微呼吸
    let elapsed = 0;
    const stageTick = (dt: number): void => {
      if (stageRays.destroyed) {
        this.removeTransientTicker(stageTick);
        return;
      }
      elapsed += dt;
      stageRays.rotation += dt * 0.35;

      for (const entry of flipEntries) {
        if (entry.card.destroyed) continue;
        if (!instantFlip) {
          const ft = elapsed - entry.delay;
          if (ft <= 0) continue;
          const dur = 0.28;
          if (ft < dur) {
            const p = ft / dur;
            const ease = 1 - Math.pow(1 - p, 3);
            // 彩蛋炸开后的弹跳绽放过冲弹出！
            const sc = p < 0.7 ? 0.12 + ease * 1.04 : 1.16 - ((p - 0.7) / 0.3) * 0.16;
            entry.card.alpha = Math.min(1, p * 3.5);
            entry.card.scale.set(sc);
          } else {
            entry.card.alpha = 1;
            const breathe = entry.drop.rarity === 'SSR' ? 1.03 + Math.sin(elapsed * 4.2) * 0.025 : 1;
            entry.card.scale.set(breathe);
          }
          if (!entry.burstDone && ft >= 0.08) {
            entry.burstDone = true;
            this.spawnConfettiBurst(
              stageFxLayer,
              entry.x,
              entry.y,
              RARITY_THEMES[entry.drop.rarity].glow,
              entry.drop.rarity === 'SSR' ? 20 : entry.drop.rarity === 'SR' ? 12 : 6,
            );
          }
        } else if (entry.drop.rarity === 'SSR') {
          const breathe = 1.03 + Math.sin(elapsed * 4.2) * 0.022;
          entry.card.scale.set(breathe);
        }
      }
    };
    this.addTransientTicker(stageTick);
  }

  /** 纯图标化紧凑收获统计条（零长句子，一眼扫清本次总收获） */
  private buildVisualTallyBar(drops: readonly GachaResolvedDrop[]): PIXI.Container {
    const root = new PIXI.Container();
    const totalShards = drops.reduce((s, d) => s + (d.shardCountGranted ?? 0), 0);
    const totalTickets = drops.reduce((s, d) => s + d.ticketsGranted, 0);
    const totalTokens = drops.reduce((s, d) => s + d.starTokensGranted, 0);
    const newCount = drops.filter((d) => d.cosmeticGrant?.isNew).length;

    const chips: Array<{ texKey: string; text: string; color: number }> = [];
    if (totalShards > 0) {
      chips.push({ texKey: GACHA_CAPSULE_SR_ICON_KEY, text: `碎片+${totalShards}`, color: 0xffd6f6 });
    }
    if (totalTokens > 0) {
      chips.push({ texKey: GACHA_STAR_TOKEN_ICON_KEY, text: `+${totalTokens}`, color: 0xe6b8ff });
    }
    if (totalTickets > 0) {
      chips.push({ texKey: GACHA_UNIVERSAL_TICKET_ICON_KEY, text: `+${totalTickets}`, color: 0x8be2ff });
    }
    if (newCount > 0) {
      chips.push({ texKey: GACHA_CAPSULE_SSR_ICON_KEY, text: `整件×${newCount}`, color: 0xffe45e });
    }
    if (chips.length === 0) return root;

    const chipW = chips.length >= 4 ? 116 : 132;
    const gap = chips.length >= 4 ? 10 : 16;
    const totalW = chips.length * chipW + (chips.length - 1) * gap;
    const startX = -totalW / 2 + chipW / 2;

    chips.forEach((ch, idx) => {
      const cRoot = new PIXI.Container();
      cRoot.position.set(startX + idx * (chipW + gap), 0);

      const tex = TextureCache.get(ch.texKey);
      const txt = new PIXI.Text(ch.text, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 22,
        fill: ch.color,
        fontWeight: '900',
        stroke: 0x2a1004,
        strokeThickness: 5,
        lineJoin: 'round',
      });
      txt.anchor.set(0, 0.5);
      txt.resolution = 2;

      const iconW = tex && tex.width > 2 ? 32 : 0;
      const span = iconW + (iconW > 0 ? 6 : 0) + txt.width;
      if (tex && tex.width > 2) {
        const sp = new PIXI.Sprite(tex);
        sp.anchor.set(0.5);
        sp.scale.set(32 / Math.max(tex.width, tex.height));
        sp.position.set(-span / 2 + 16, 0);
        cRoot.addChild(sp);
      }
      txt.position.set(-span / 2 + iconW + (iconW > 0 ? 6 : 0), 0);
      cRoot.addChild(txt);
      root.addChild(cRoot);

      if (idx < chips.length - 1) {
        const dot = new PIXI.Graphics();
        dot.beginFill(0xffe08a, 0.65);
        dot.drawCircle(startX + idx * (chipW + gap) + chipW / 2 + gap / 2, 0, 3);
        dot.endFill();
        root.addChild(dot);
      }
    });
    return root;
  }

  /**
   * 光学反预乘手绘光环 VFX（彻底替代程序细线圆圈与简陋几何菱形！）：
   * - 主层 AlphaBlend 保留 100% 笔触与饱和花瓣/金芒质感；
   * - 辅层反向慢旋 Additive 流光赋予梦幻呼吸辉光。
   */
  private createRarityVfxHaloNode(
    rarity: GachaRarity,
    diameter: number,
  ): { root: PIXI.Container; primary: PIXI.Sprite | null; glow: PIXI.Sprite | null } {
    const root = new PIXI.Container();
    const texKey =
      rarity === 'SSR'
        ? GACHA_VFX_HALO_SSR_KEY
        : rarity === 'SR'
          ? GACHA_VFX_HALO_SR_KEY
          : GACHA_VFX_HALO_R_KEY;
    const tex = TextureCache.get(texKey);
    if (!tex || tex.width <= 2) {
      return { root, primary: null, glow: null };
    }
    const baseSc = diameter / Math.max(tex.width, tex.height);

    // 核心柔和光晕衬底
    const softGlow = createSoftWarmAuraSprite(
      Math.round(diameter * 0.92),
      RARITY_THEMES[rarity].glow,
      rarity === 'SSR' ? 0.54 : rarity === 'SR' ? 0.42 : 0.24,
    );
    softGlow.blendMode = PIXI.BLEND_MODES.ADD;
    root.addChild(softGlow);

    // 主层手绘光学特效（Standard AlphaBlend 保饱满笔触与花瓣星尘细节）
    const primary = new PIXI.Sprite(tex);
    primary.anchor.set(0.5);
    primary.scale.set(baseSc);
    primary.alpha = rarity === 'SSR' ? 0.98 : rarity === 'SR' ? 0.95 : 0.52;
    root.addChild(primary);

    // 辅层反向叠加流光（Additive 提亮星芒与能量丝，非 R 高阶品阶独享）
    let glow: PIXI.Sprite | null = null;
    if (rarity !== 'R') {
      glow = new PIXI.Sprite(tex);
      glow.anchor.set(0.5);
      glow.scale.set(baseSc * 1.07);
      glow.rotation = 0.65;
      glow.blendMode = PIXI.BLEND_MODES.ADD;
      glow.alpha = rarity === 'SSR' ? 0.58 : 0.45;
      root.addChild(glow);
    }

    return { root, primary, glow };
  }

  /** 手绘全向庆典圣光射线（替换代码画的硬边扇形多边形！） */
  private createStageGodRaysSprite(rarity: GachaRarity, size: number): PIXI.Container {
    const wrap = new PIXI.Container();
    const tex = TextureCache.get(GACHA_VFX_STAGE_RAYS_KEY);
    if (tex && tex.width > 2) {
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5);
      sp.scale.set(size / Math.max(tex.width, tex.height));
      sp.blendMode = PIXI.BLEND_MODES.ADD;
      sp.tint = rarity === 'SR' ? 0xdfa8ff : rarity === 'R' ? 0x9cf5be : 0xffeeb0;
      sp.alpha = rarity === 'SSR' ? 0.68 : rarity === 'SR' ? 0.56 : 0.42;
      wrap.addChild(sp);
    }
    return wrap;
  }

  /** 整件大奖专属：超大鎏金皇冠红丝带角标（带草莓蓝莓皇冠，与普通碎片小签一眼拉开尊贵层次！） */
  private createWholeJackpotBadge(label: string, width: number, fontSize: number): PIXI.Container {
    const badge = new PIXI.Container();
    const tex = TextureCache.get(GACHA_UI_BADGE_WHOLE_KEY) ?? TextureCache.get(GACHA_UI_BADGE_NEW_KEY);
    let h = Math.round(width * 0.5);
    if (tex && tex.width > 2) {
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5);
      const scale = width / tex.width;
      sp.scale.set(scale);
      h = Math.round(tex.height * scale);
      badge.addChild(sp);
    }
    const txt = new PIXI.Text(label, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize,
      fill: 0xfff59e,
      fontWeight: '900',
      stroke: 0x6b1408,
      strokeThickness: Math.max(3.5, Math.round(fontSize * 0.24)),
      lineJoin: 'round',
      dropShadow: true,
      dropShadowColor: 0x3b0a04,
      dropShadowBlur: 2,
      dropShadowDistance: 1.5,
    });
    txt.anchor.set(0.5);
    txt.resolution = 2;
    if (txt.width > width * 0.62) txt.scale.set((width * 0.62) / txt.width);
    // 丝带主体位于皇冠下方约 +14% 处，精准落稳在红丝带正中
    txt.position.set(0, Math.round(h * 0.14));
    badge.addChild(txt);
    return badge;
  }

  /** 碎片专属：清透天蓝水彩小签（更小、更清爽冷色调，绝不抢「鎏金皇冠整件大丝带」风头！） */
  private createShardMiniTag(label: string, width: number, height: number, fontSize: number): PIXI.Container {
    const badge = new PIXI.Container();
    const tex = TextureCache.get(GACHA_UI_BADGE_SHARD_KEY) ?? TextureCache.get(GACHA_UI_BADGE_NEW_KEY);
    if (tex && tex.width > 2) {
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5);
      sp.width = width;
      sp.height = height;
      badge.addChild(sp);
    }
    const txt = new PIXI.Text(label, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize,
      fill: 0x164a66,
      fontWeight: '900',
      stroke: 0xf4fcff,
      strokeThickness: Math.max(2.5, Math.round(fontSize * 0.22)),
      lineJoin: 'round',
    });
    txt.anchor.set(0.5);
    txt.resolution = 2;
    if (txt.width > width * 0.66) txt.scale.set((width * 0.66) / txt.width);
    txt.position.set(0, -0.5);
    badge.addChild(txt);
    return badge;
  }

  /** 手绘珊瑚鎏金缎带角标（用于藏品品阶徽标，零程序红框！） */
  private createPaintedRibbonTag(label: string, width: number, height: number, fontSize: number): PIXI.Container {
    const badge = new PIXI.Container();
    const tex = TextureCache.get(GACHA_UI_BADGE_NEW_KEY);
    if (tex && tex.width > 2) {
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5);
      sp.width = width;
      sp.height = height;
      badge.addChild(sp);
    }
    const txt = new PIXI.Text(label, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize,
      fill: 0xfff8d6,
      fontWeight: '900',
      stroke: 0x7a1a0e,
      strokeThickness: Math.max(2.5, Math.round(fontSize * 0.22)),
      lineJoin: 'round',
    });
    txt.anchor.set(0.5);
    txt.resolution = 2;
    if (txt.width > width * 0.64) txt.scale.set((width * 0.64) / txt.width);
    badge.addChild(txt);
    return badge;
  }

  /**
   * 零卡片底牌 · 手绘光学光环悬浮赏品单元：
   * - 直接在深邃星幕上呈现超大实体物品 + 真手绘光学流光环（SR 紫晶花瓣环 / SSR 鎏金星辉环 / R 翡翠微光环），
   * - 彻底告别劣质代码画细圆圈与菱形！
   */
  private createIllustratedDropCard(
    drop: GachaResolvedDrop,
    w: number,
    h: number,
    compact: boolean,
  ): PIXI.Container {
    const root = new PIXI.Container();

    const iconY = compact ? -16 : -28;
    const iconSize = compact ? (drop.rarity === 'SSR' ? 98 : drop.rarity === 'SR' ? 94 : 88) : 224;

    // 1. 商业级光学手绘流光环（SR/SSR 双层反向缓缓旋转，流光溢彩！）
    const haloDiam = Math.round(iconSize * (drop.rarity === 'SSR' ? 1.56 : drop.rarity === 'SR' ? 1.50 : 1.32));
    const halo = this.createRarityVfxHaloNode(drop.rarity, haloDiam);
    halo.root.position.set(0, iconY);
    root.addChild(halo.root);

    if (halo.primary && drop.rarity !== 'R') {
      const spinHalo = (dt: number): void => {
        if (root.destroyed) {
          this.removeTransientTicker(spinHalo);
          return;
        }
        if (halo.primary) halo.primary.rotation += dt * (drop.rarity === 'SSR' ? 0.42 : 0.30);
        if (halo.glow) halo.glow.rotation -= dt * 0.24;
      };
      this.addTransientTicker(spinHalo);
    }

    // 2. 直接悬浮展示超大实体物品原图（视觉绝对主角！）
    const isShardDrop = Boolean(drop.shardCosmetic);
    const isPureTokens = Boolean(
      !isShardDrop
      && (drop.isPureStarTokens || (!drop.cosmetic && !drop.isSuperBundle && drop.ticketsGranted <= 0 && drop.starTokensGranted > 0)),
    );
    if (drop.cosmetic) {
      const th = this.createCosmeticThumbNode(drop.cosmetic, iconSize);
      th.position.set(0, iconY);
      root.addChild(th);
    } else if (drop.shardCosmetic) {
      const th = this.createCosmeticThumbNode(drop.shardCosmetic, Math.round(iconSize * 0.94));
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
    } else if (isPureTokens) {
      const tex = TextureCache.get(GACHA_STAR_TOKEN_ICON_KEY);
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

    // 3. 物品正下方清晰立体雕刻文字（品名或 ×N，直接悬浮于星幕之上）
    const labelY = compact ? iconY + iconSize * 0.58 + 16 : iconY + iconSize * 0.58 + 28;
    const primaryStr = drop.cosmetic
      ? drop.cosmetic.name
      : drop.shardCosmetic
        ? drop.shardCosmetic.name
        : drop.isSuperBundle
          ? '星光珍藏盒'
          : isPureTokens
            ? `×${drop.starTokensGranted}`
            : `×${drop.ticketsGranted}`;
    const isNameTitle = Boolean(drop.cosmetic || drop.shardCosmetic || drop.isSuperBundle);
    const primaryTxt = new PIXI.Text(primaryStr, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: isNameTitle ? (compact ? 17 : 34) : (compact ? 26 : 44),
      fill: drop.rarity === 'SSR' ? 0xffe44d : drop.rarity === 'SR' ? 0xf3d4ff : isPureTokens ? 0xfff0b8 : 0xffffff,
      fontWeight: '900',
      stroke: drop.rarity === 'SSR' ? 0x5c2004 : drop.rarity === 'SR' ? 0x3b126e : isPureTokens ? 0x5c2b10 : 0x164a28,
      strokeThickness: compact ? 5 : 7,
      lineJoin: 'round',
    });
    primaryTxt.anchor.set(0.5);
    primaryTxt.resolution = 2;
    const maxLblW = compact ? w * 0.96 : w * 0.95;
    if (primaryTxt.width > maxLblW) primaryTxt.scale.set(maxLblW / primaryTxt.width);
    primaryTxt.position.set(0, labelY);
    root.addChild(primaryTxt);

    // 4. 强区分度手绘角标：欧皇整件用超大「鎏金皇冠红丝带」高悬于物品正上方零遮挡，碎片用清爽小巧「天蓝水彩小签」居右上光环外缘
    const subY = labelY + (compact ? 25 : 42);
    if (drop.cosmetic) {
      const wholeBadge = this.createWholeJackpotBadge(
        drop.cosmeticGrant?.isNew ? '整件!' : '整件',
        compact ? 106 : 184,
        compact ? 15.5 : 26,
      );
      wholeBadge.position.set(0, iconY - iconSize * (compact ? 0.84 : 0.80));
      root.addChild(wholeBadge);
      let bt = 0;
      const pulseWhole = (dt: number): void => {
        if (wholeBadge.destroyed) {
          this.removeTransientTicker(pulseWhole);
          return;
        }
        bt += dt;
        wholeBadge.scale.set(1 + Math.sin(bt * 4.5) * 0.055);
      };
      this.addTransientTicker(pulseWhole);
    } else if (drop.shardCosmetic && (drop.shardCountGranted ?? 0) > 0) {
      const shardBadge = this.createShardMiniTag(
        `碎片×${drop.shardCountGranted}`,
        compact ? 72 : 124,
        compact ? 23 : 38,
        compact ? 11 : 18,
      );
      shardBadge.position.set(iconSize * 0.22, iconY - iconSize * 0.58);
      root.addChild(shardBadge);
    }

    if (drop.shardCosmetic) {
      const readySynth = Boolean(drop.readyToSynthesize);
      const readyStar = Boolean(drop.readyToStarUp);
      const ready = readySynth || readyStar;
      const req = drop.shardRequired ?? 0;
      const cur = drop.shardProgressAfter ?? 0;
      const subText = readySynth
        ? `可合成 ${cur}/${req}`
        : readyStar
          ? `可升星 ${cur}/${req}`
          : (drop.shardCountGranted ?? 0) > 0 && req > 0
            ? `${cur}/${req}` + (drop.starTokensGranted > 0 ? ` · +${drop.starTokensGranted}徽` : '')
            : drop.starTokensGranted > 0
              ? `满星 +${drop.starTokensGranted}徽`
              : '';
      if (subText) {
        const st = new PIXI.Text(subText, {
          fontFamily: STORYBOOK_FONT_FAMILY,
          fontSize: compact ? 14 : 22,
          fill: ready ? 0x7bff8f : 0xf4dcff,
          fontWeight: '900',
          stroke: ready ? 0x154d1e : 0x361458,
          strokeThickness: compact ? 3.5 : 4.5,
        });
        st.anchor.set(0.5);
        st.resolution = 2;
        if (st.width > w * 0.96) st.scale.set((w * 0.96) / st.width);
        st.position.set(0, subY);
        root.addChild(st);
      }
    } else if (drop.cosmetic && (drop.cosmeticGrant?.duplicateShards ?? 0) > 0) {
      const dupTxt = new PIXI.Text(`转碎片 +${drop.cosmeticGrant!.duplicateShards}`, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: compact ? 14 : 22,
        fill: 0xffe48a,
        fontWeight: '900',
        stroke: 0x4a2008,
        strokeThickness: compact ? 3.5 : 4.5,
      });
      dupTxt.anchor.set(0.5);
      dupTxt.resolution = 2;
      dupTxt.position.set(0, subY);
      root.addChild(dupTxt);
    } else if (drop.cosmetic && drop.cosmeticGrant?.isNew && (drop.cosmeticGrant.preservedShards ?? 0) > 0) {
      const preserved = drop.cosmeticGrant.preservedShards;
      const keepTxt = new PIXI.Text(
        compact ? `余${preserved}片留升星` : `已有 ${preserved} 碎片自动留作升星`,
        {
          fontFamily: STORYBOOK_FONT_FAMILY,
          fontSize: compact ? 13 : 20,
          fill: 0x9bffa8,
          fontWeight: '900',
          stroke: 0x154d1e,
          strokeThickness: compact ? 3.5 : 4.5,
        },
      );
      keepTxt.anchor.set(0.5);
      keepTxt.resolution = 2;
      if (keepTxt.width > w * 0.96) keepTxt.scale.set((w * 0.96) / keepTxt.width);
      keepTxt.position.set(0, subY);
      root.addChild(keepTxt);
    } else if (isPureTokens) {
      const tokenName = new PIXI.Text('星光果徽', {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: compact ? 14 : 22,
        fill: 0xf4dcff,
        fontWeight: '900',
        stroke: 0x361458,
        strokeThickness: compact ? 3.5 : 4.5,
      });
      tokenName.anchor.set(0.5);
      tokenName.resolution = 2;
      tokenName.position.set(0, subY);
      root.addChild(tokenName);
    } else if (drop.isSuperBundle) {
      const bonusRow = new PIXI.Container();
      bonusRow.position.set(0, subY);
      const stTex = TextureCache.get(GACHA_STAR_TOKEN_ICON_KEY);
      const tTex = TextureCache.get(GACHA_UNIVERSAL_TICKET_ICON_KEY);
      const icSz = compact ? 18 : 28;
      const stTxt = new PIXI.Text(`+${drop.starTokensGranted}`, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: compact ? 15 : 22,
        fill: 0xffe48a,
        fontWeight: '900',
        stroke: 0x4a2008,
        strokeThickness: compact ? 3.5 : 4.5,
      });
      stTxt.anchor.set(0, 0.5);
      stTxt.resolution = 2;
      const tkTxt = new PIXI.Text(`+${drop.ticketsGranted}`, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: compact ? 15 : 22,
        fill: 0x8be2ff,
        fontWeight: '900',
        stroke: 0x0f3b5c,
        strokeThickness: compact ? 3.5 : 4.5,
      });
      tkTxt.anchor.set(0, 0.5);
      tkTxt.resolution = 2;
      const gap = compact ? 8 : 14;
      const total = icSz + 3 + stTxt.width + gap + icSz + 3 + tkTxt.width;
      let cx = -total / 2;
      if (stTex) {
        const sp = new PIXI.Sprite(stTex);
        sp.anchor.set(0.5);
        sp.scale.set(icSz / Math.max(stTex.width, stTex.height));
        sp.position.set(cx + icSz / 2, 0);
        bonusRow.addChild(sp);
      }
      stTxt.position.set(cx + icSz + 3, 0);
      bonusRow.addChild(stTxt);
      cx += icSz + 3 + stTxt.width + gap;
      if (tTex) {
        const sp = new PIXI.Sprite(tTex);
        sp.anchor.set(0.5);
        sp.scale.set(icSz / Math.max(tTex.width, tTex.height));
        sp.position.set(cx + icSz / 2, 0);
        bonusRow.addChild(sp);
      }
      tkTxt.position.set(cx + icSz + 3, 0);
      bonusRow.addChild(tkTxt);
      root.addChild(bonusRow);
    } else if (drop.starTokensGranted > 0) {
      const bonusRow = new PIXI.Container();
      bonusRow.position.set(0, subY);
      const stTex = TextureCache.get(GACHA_STAR_TOKEN_ICON_KEY);
      const bTxt = new PIXI.Text(`+${drop.starTokensGranted}`, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: compact ? 16 : 24,
        fill: 0xe8b8ff,
        fontWeight: '900',
        stroke: 0x2b0e4a,
        strokeThickness: compact ? 4 : 5,
      });
      bTxt.anchor.set(0, 0.5);
      bTxt.resolution = 2;
      const icSz = compact ? 21 : 32;
      const total = icSz + 4 + bTxt.width;
      if (stTex) {
        const sp = new PIXI.Sprite(stTex);
        sp.anchor.set(0.5);
        sp.scale.set(icSz / Math.max(stTex.width, stTex.height));
        sp.position.set(-total / 2 + icSz / 2, 0);
        bonusRow.addChild(sp);
      }
      bTxt.position.set(-total / 2 + icSz + 4, 0);
      bonusRow.addChild(bTxt);
      root.addChild(bonusRow);
    } else if (drop.cosmetic && drop.ticketsGranted > 0) {
      const bonusRow = new PIXI.Container();
      bonusRow.position.set(0, subY);
      const tTex = TextureCache.get(GACHA_UNIVERSAL_TICKET_ICON_KEY);
      const bTxt = new PIXI.Text(`+${drop.ticketsGranted}`, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: compact ? 16 : 24,
        fill: 0x8be2ff,
        fontWeight: '900',
        stroke: 0x0f3b5c,
        strokeThickness: compact ? 4 : 5,
      });
      bTxt.anchor.set(0, 0.5);
      bTxt.resolution = 2;
      const icSz = compact ? 23 : 34;
      const total = icSz + 4 + bTxt.width;
      if (tTex) {
        const sp = new PIXI.Sprite(tTex);
        sp.anchor.set(0.5);
        sp.scale.set(icSz / Math.max(tTex.width, tTex.height));
        sp.position.set(-total / 2 + icSz / 2, 0);
        bonusRow.addChild(sp);
      }
      bTxt.position.set(-total / 2 + icSz + 4, 0);
      bonusRow.addChild(bTxt);
      root.addChild(bonusRow);
    }

    // 藏品支持点击快捷穿戴 / 卸下
    if (drop.cosmetic) {
      const cos = drop.cosmetic;
      root.eventMode = 'static';
      root.cursor = 'pointer';
      root.hitArea = new PIXI.Rectangle(-w / 2, -h / 2, w, h);
      attachStorybookPressScale(root, 1);
      root.on('pointertap', () => {
        AudioManager.playButtonSound();
        this.toggleCosmeticEquip(cos);
        this.showToast(
          this.isCosmeticEquipped(cos)
            ? `已穿戴「${cos.name}」，进${cos.modeLabel}即可看到！`
            : `已卸下「${cos.name}」`,
        );
      });
    }

    return root;
  }

  /** Act IV: 新解锁跨玩法藏品全屏聚光大特写（零卡片底牌 · 纯光晕直接悬浮超大物品 + 清晰换装指引！） */
  private showCosmeticSpotlight(drop: GachaResolvedDrop, onContinue: () => void): void {
    this.clearCeremony();
    this.gmButtonRoot.visible = false;
    const cos = drop.cosmetic!;
    const theme = RARITY_THEMES[cos.rarity];
    const W = Game.logicWidth;
    const H = Game.logicHeight;

    const dim = createFullBleedDim(0.86);
    dim.eventMode = 'static';
    this.ceremonyLayer.addChild(dim);

    const stage = new PIXI.Container();
    stage.position.set(W / 2, Math.round(H * 0.48));
    this.ceremonyLayer.addChild(stage);

    const rays = new PIXI.Container();
    rays.position.set(0, -34);
    rays.addChild(this.createStageGodRaysSprite(cos.rarity, 860));
    stage.addChild(rays);

    // 顶部手绘节庆飘带
    const rTex = TextureCache.get(GACHA_RIBBON_V3_KEY);
    if (rTex && rTex.width > 2) {
      const rsp = new PIXI.Sprite(rTex);
      rsp.anchor.set(0.5);
      rsp.scale.set(470 / rTex.width);
      rsp.position.set(0, -258);
      stage.addChild(rsp);
    }
    const banner = new PIXI.Text(`新解锁 · ${theme.label}`, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 32,
      fill: 0xfff8cf,
      fontWeight: '900',
      stroke: 0x6b2006,
      strokeThickness: 7,
      lineJoin: 'round',
    });
    banner.anchor.set(0.5);
    banner.resolution = 2;
    banner.position.set(0, -264);
    stage.addChild(banner);

    // 零卡片底牌 · 光学反预乘手绘魔法流光环直接托起超大实体藏品！
    const spotHalo = this.createRarityVfxHaloNode(cos.rarity, 368);
    spotHalo.root.position.set(0, -34);
    stage.addChild(spotHalo.root);

    const thumb = this.createCosmeticThumbNode(cos, 232);
    thumb.position.set(0, -34);
    stage.addChild(thumb);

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
    nameTxt.position.set(0, 140);
    stage.addChild(nameTxt);

    const swapTip =
      cos.category === 'bowlRim' || cos.category === 'bowlSoup'
        ? '捞水果闯关生效 · 图鉴「碗汤换装」/ 藏品亭随时切换'
        : cos.category === 'fruitBlade'
          ? '果切无尽切果生效 · 藏品亭随时切换'
          : '果茶店小熊佩戴生效 · 藏品亭随时切换';
    const modeBadge = new PIXI.Text(swapTip, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 20,
      fill: 0xffe885,
      fontWeight: '900',
      stroke: 0x451e08,
      strokeThickness: 4,
    });
    modeBadge.anchor.set(0.5);
    modeBadge.resolution = 2;
    if (modeBadge.width > W - 80) modeBadge.scale.set((W - 80) / modeBadge.width);
    modeBadge.position.set(0, 188);
    stage.addChild(modeBadge);

    let equippedNow = this.isCosmeticEquipped(cos);
    const isShopkeeper = cos.category === 'shopkeeper';
    const equipBtn = createStorybookCtaPill(
      equippedNow ? (isShopkeeper ? '营业中 ✓' : '已穿戴 ✓') : (isShopkeeper ? '立即上岗' : '立即穿戴'),
      248,
      76,
      'green',
      () => {
        AudioManager.playButtonSound();
        if (!equippedNow) {
          this.toggleCosmeticEquip(cos);
          equippedNow = true;
          this.showToast(
            isShopkeeper
              ? `已安排「${cos.name}」到首页前台营业！`
              : `已穿戴「${cos.name}」，进${cos.modeLabel}即可看到！`,
          );
          onContinue();
        }
      },
      { fontSize: 26 },
    );
    equipBtn.position.set(-140, 272);

    const contBtn = createStorybookCtaPill(
      '继续',
      220,
      76,
      'orange',
      () => {
        AudioManager.playButtonSound();
        onContinue();
      },
      { fontSize: 26 },
    );
    contBtn.position.set(140, 272);
    stage.addChild(equipBtn, contBtn);

    this.spawnConfettiBurst(stage, 0, -40, theme.glow, 30);

    let t = 0;
    const spin = (dt: number): void => {
      if (stage.destroyed) {
        this.removeTransientTicker(spin);
        return;
      }
      t += dt;
      rays.rotation += dt * 0.28;
      if (spotHalo.primary) spotHalo.primary.rotation += dt * 0.36;
      if (spotHalo.glow) spotHalo.glow.rotation -= dt * 0.22;
      const pop = t < 0.25 ? 0.55 + 0.49 * (1 - Math.pow(1 - t / 0.25, 3)) : 1 + Math.sin(t * 3.2) * 0.03;
      thumb.scale.set(pop);
    };
    this.addTransientTicker(spin);
    this.skipCeremonyHandler = () => {
      this.removeTransientTicker(spin);
      onContinue();
    };
  }

  // ==================== 藏品图鉴与星光果徽兑换亭（100% 纯手绘美术面板·标签·按钮·星星·瓷盘） ====================

  private openCollectionExchangeModal(): void {
    this.closeModal();
    const W = Game.logicWidth;
    const H = Game.logicHeight;

    const dim = createFullBleedDim(0.76);
    dim.eventMode = 'static';
    dim.on('pointertap', () => this.closeModal());
    this.modalLayer.addChild(dim);

    // 复用一体化手绘夏日果店暖木看板（680×859 原画等比缩放，零代码矩形框！）
    const baseBoardW = 720;
    const baseBoardH = 910;
    const maxW = W - 14;
    const maxH = H - Math.max(124, Game.safeTop + 72);
    const fitScale = Math.min(1, maxW / baseBoardW, maxH / baseBoardH);

    const panel = new PIXI.Container();
    panel.position.set(Math.round(W / 2), Math.round(H * 0.51));
    panel.scale.set(fitScale);
    panel.eventMode = 'static';
    panel.on('pointertap', (e) => e.stopPropagation());
    this.modalLayer.addChild(panel);

    const boardTex = getStorybookModalV2Tex('dailyBoard');
    if (boardTex) {
      const boardSp = new PIXI.Sprite(boardTex);
      boardSp.anchor.set(0.5);
      boardSp.width = baseBoardW;
      boardSp.height = baseBoardH;
      panel.addChild(boardSp);
    }

    // 顶部拱形暖木匾大标题（贴合看板木匾正中）
    const title = new PIXI.Text('藏品兑换亭', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 34,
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
    title.position.set(0, -378);
    panel.addChild(title);

    const closeBtn = createStorybookCloseButton(56, () => {
      AudioManager.playButtonSound();
      this.closeModal();
    });
    closeBtn.position.set(272, -334);
    panel.addChild(closeBtn);

    // 1. 手绘羊皮卷果徽余额横幅（ui_token_strip_v4.png，零程序紫框！）
    const tokens = getStarTokenBalance();
    const dailyShop = getDailyShardShopState();
    const topStrip = new PIXI.Container();
    topStrip.position.set(0, -280);
    const stripTex = TextureCache.get(GACHA_UI_TOKEN_STRIP_KEY);
    if (stripTex && stripTex.width > 2) {
      const ssp = new PIXI.Sprite(stripTex);
      ssp.anchor.set(0.5);
      ssp.width = 524;
      ssp.height = 72;
      topStrip.addChild(ssp);
    }

    const stTex = TextureCache.get(GACHA_STAR_TOKEN_ICON_KEY);
    if (stTex) {
      const sp = new PIXI.Sprite(stTex);
      sp.anchor.set(0.5);
      sp.scale.set(40 / Math.max(stTex.width, stTex.height));
      sp.position.set(-208, 0);
      topStrip.addChild(sp);
    }
    const tokTxt = new PIXI.Text(`${tokens}`, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 28,
      fill: 0x5c249c,
      fontWeight: '900',
      stroke: 0xffffff,
      strokeThickness: 4,
    });
    tokTxt.anchor.set(0, 0.5);
    tokTxt.resolution = 2;
    tokTxt.position.set(-180, 0);
    topStrip.addChild(tokTxt);

    const canBuyTicket = dailyShop.canBuyTicketToday && tokens >= TICKET_EXCHANGE_STAR_TOKENS;
    const ticketBtnLabel = dailyShop.canBuyTicketToday
      ? `${TICKET_EXCHANGE_STAR_TOKENS}果徽 换 1券 (${dailyShop.ticketBought}/${dailyShop.ticketLimit})`
      : '今日万能券已换完';
    const buyTicketBtn = createStorybookCtaPill(
      ticketBtnLabel,
      250,
      48,
      canBuyTicket ? 'green' : 'cream',
      () => {
        AudioManager.playButtonSound();
        const res = exchangeUniversalTicketWithStarTokens(1);
        if (!res.ok) {
          this.showToast(
            res.reason === 'dailyLimit'
              ? '今日限购 1 张万能券，明日 0 点重置'
              : `星光果徽不足，需要 ${TICKET_EXCHANGE_STAR_TOKENS} 果徽`,
          );
          return;
        }
        this.showToast('兑换成功：获得全游万能道具券 ×1！');
        this.refreshAllUi();
        this.openCollectionExchangeModal();
      },
      { fontSize: 17 },
    );
    if (!dailyShop.canBuyTicketToday) buyTicketBtn.alpha = 0.72;
    buyTicketBtn.position.set(110, 0);
    topStrip.addChild(buyTicketBtn);
    panel.addChild(topStrip);

    // 2. 5 枚手绘暖木果冻页签（今日特惠轮换店 + 店长 / 头饰 / 碗汤 / 刀光图鉴合成）
    const tabs: Array<{ id: 'daily' | 'shopkeeper' | 'bear' | 'bowl' | 'blade'; label: string }> = [
      { id: 'daily', label: '今日特惠' },
      { id: 'shopkeeper', label: '店长' },
      { id: 'bear', label: '头饰' },
      { id: 'bowl', label: '碗汤' },
      { id: 'blade', label: '刀光' },
    ];
    const tabY = -214;
    const tabW = 100;
    const tabH = 42;
    const tabGap = 5;
    const tabStartX = -((tabs.length * tabW + (tabs.length - 1) * tabGap) / 2) + tabW / 2;
    const tabActiveTex = getStorybookModalV2Tex('tabActive');
    const tabInactiveTex = getStorybookModalV2Tex('tabInactive');
    tabs.forEach((tb, idx) => {
      const active = this.exchangeTab === tb.id;
      const tRoot = new PIXI.Container();
      tRoot.position.set(tabStartX + idx * (tabW + tabGap), tabY);
      const tTex = active ? tabActiveTex : tabInactiveTex;
      if (tTex) {
        const tsp = new PIXI.Sprite(tTex);
        tsp.anchor.set(0.5);
        tsp.width = tabW;
        tsp.height = tabH;
        tRoot.addChild(tsp);
      }
      const tt = new PIXI.Text(tb.label, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: tb.id === 'daily' ? 16.5 : 17.5,
        fill: active ? 0xffffff : 0x6b3f1c,
        fontWeight: '900',
        stroke: active ? 0x7a3408 : 0xfff8e6,
        strokeThickness: active ? 3.8 : 2.5,
        lineJoin: 'round',
      });
      tt.anchor.set(0.5);
      tt.resolution = 2;
      tt.position.set(0, -1);
      tRoot.addChild(tt);

      // 若该分类存在可立即合成/升星的藏品，右上角亮精致小红点
      if (tb.id !== 'daily') {
        const hasReady = COSMETIC_CATALOG.some((c) => {
          const match =
            (tb.id === 'shopkeeper' && c.category === 'shopkeeper')
            || (tb.id === 'bowl' && (c.category === 'bowlSoup' || c.category === 'bowlRim'))
            || (tb.id === 'blade' && c.category === 'fruitBlade')
            || (tb.id === 'bear' && c.category === 'bearHat');
          if (!match) return false;
          const p = getCosmeticProgress(c.id);
          return Boolean(p && (p.canSynthesize || p.canStarUp));
        });
        if (hasReady) {
          const rd = new PIXI.Graphics();
          rd.beginFill(0xff4238, 1);
          rd.lineStyle(2, 0xfffef8, 1);
          rd.drawCircle(tabW / 2 - 8, -tabH / 2 + 7, 6.5);
          rd.endFill();
          tRoot.addChild(rd);
        }
      }

      tRoot.eventMode = 'static';
      tRoot.cursor = 'pointer';
      tRoot.hitArea = new PIXI.Rectangle(-tabW / 2, -tabH / 2, tabW, tabH);
      attachStorybookPressScale(tRoot, 1);
      tRoot.on('pointertap', () => {
        AudioManager.playButtonSound();
        if (this.exchangeTab !== tb.id) {
          this.exchangeScrollY = 0;
        }
        this.exchangeTab = tb.id;
        this.openCollectionExchangeModal();
      });
      panel.addChild(tRoot);
    });

    // 3. 内容区：今日轮换碎片店（2×2 货架 + 看广告刷新）或 4 分类藏品合成/穿戴图鉴
    if (this.exchangeTab === 'daily') {
      const cellW = 248;
      const cellH = 222;
      const gapX = 18;
      const gapY = 12;
      const gx0 = -(cellW + gapX) / 2;
      const gy0 = -64;

      dailyShop.offers.slice(0, 4).forEach((offer, idx) => {
        const r = Math.floor(idx / 2);
        const c = idx % 2;
        const cell = this.createDailyShardShopCard(offer, cellW);
        cell.position.set(gx0 + c * (cellW + gapX), gy0 + r * (cellH + gapY));
        panel.addChild(cell);
      });

      // 底部：每日 00:00 轮换提示 + 「看广告换一批（0/2）」高转化激励视频位
      const footerY = 316;
      const resetHint = new PIXI.Text('每日 00:00 轮换货架', {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 17,
        fill: 0x87542b,
        fontWeight: '900',
      });
      resetHint.anchor.set(0, 0.5);
      resetHint.resolution = 2;
      resetHint.position.set(-246, footerY);
      panel.addChild(resetHint);

      if (dailyShop.canRefreshByAd) {
        trackAdEntryShow({
          scene: 'gacha_daily_shop_refresh',
          extra: { refresh_count: dailyShop.refreshCount },
        });
      }
      const refreshLabel = dailyShop.canRefreshByAd
        ? `看广告换一批 (${dailyShop.refreshCount}/${dailyShop.maxRefreshes})`
        : '今日刷新已用完';
      const refreshBtn = createStorybookCtaPill(
        refreshLabel,
        252,
        52,
        dailyShop.canRefreshByAd ? 'green' : 'cream',
        () => {
          void this.handleRefreshDailyShopByAd();
        },
        {
          fontSize: 18.5,
          leftIcon: dailyShop.canRefreshByAd ? createStorybookVideoIcon(0.76) : undefined,
        },
      );
      if (!dailyShop.canRefreshByAd) refreshBtn.alpha = 0.72;
      refreshBtn.position.set(122, footerY);
      panel.addChild(refreshBtn);
      return;
    }

    const filtered = COSMETIC_CATALOG.filter((c) => {
      if (this.exchangeTab === 'shopkeeper') return c.category === 'shopkeeper';
      if (this.exchangeTab === 'bowl') return c.category === 'bowlSoup' || c.category === 'bowlRim';
      if (this.exchangeTab === 'blade') return c.category === 'fruitBlade';
      return c.category === 'bearHat';
    });

    // 无框精简一行星级微光说明（直击玩家「升星有什么用」疑问）
    const starPerkHint = new PIXI.Text(
      filtered.length > 4
        ? '2★微光特效 · 3★流金光环 · 上下滑动查看全部'
        : '2★解锁微光特效 · 3★流金光环 · 满星溢出转果徽',
      {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 15,
        fill: 0x87542b,
        fontWeight: '900',
      },
    );
    starPerkHint.anchor.set(0.5);
    starPerkHint.resolution = 2;
    starPerkHint.position.set(0, -174);
    panel.addChild(starPerkHint);

    const cellW = 248;
    const cellH = 242;
    const gapX = 18;
    const gapY = 14;
    const gx0 = -(cellW + gapX) / 2;

    const viewTop = -156;
    const viewH = 514;
    const rows = Math.ceil(filtered.length / 2);
    const contentH = rows * cellH + Math.max(0, rows - 1) * gapY + 12;
    const maxScroll = Math.max(0, contentH - viewH);
    this.exchangeScrollY = Math.max(0, Math.min(maxScroll, this.exchangeScrollY));
    this.exchangeDragging = false;

    const viewport = new PIXI.Container();
    viewport.position.set(0, viewTop);
    const mask = new PIXI.Graphics();
    mask.beginFill(0xffffff);
    mask.drawRect(-274, 0, 548, viewH);
    mask.endFill();
    viewport.addChild(mask);

    const listWrap = new PIXI.Container();
    listWrap.mask = mask;
    viewport.addChild(listWrap);

    filtered.forEach((cos, idx) => {
      const r = Math.floor(idx / 2);
      const c = idx % 2;
      const cell = this.createCollectionCard(cos, cellW, cellH);
      cell.position.set(gx0 + c * (cellW + gapX), 116 + r * (cellH + gapY));
      listWrap.addChild(cell);
    });

    listWrap.y = -this.exchangeScrollY;

    // 当该分类超过 4 件（如 7 位动物店长）时，启用丝滑纵向拖拽滚动 + 精致暖木滚动条
    if (maxScroll > 0) {
      const trackH = viewH - 28;
      const trackY = 14;
      const thumbH = Math.max(48, Math.round(trackH * (viewH / contentH)));
      const scrollTrack = new PIXI.Graphics();
      scrollTrack.beginFill(0xdcc39c, 0.55);
      scrollTrack.drawRoundedRect(263, trackY, 6, trackH, 3);
      scrollTrack.endFill();
      viewport.addChild(scrollTrack);

      const scrollThumb = new PIXI.Graphics();
      const redrawThumb = (): void => {
        const ratio = maxScroll > 0 ? this.exchangeScrollY / maxScroll : 0;
        const ty = trackY + Math.round((trackH - thumbH) * ratio);
        scrollThumb.clear();
        scrollThumb.beginFill(0xb07036, 0.9);
        scrollThumb.drawRoundedRect(262.5, ty, 7, thumbH, 3.5);
        scrollThumb.endFill();
      };
      redrawThumb();
      viewport.addChild(scrollThumb);

      viewport.eventMode = 'static';
      viewport.hitArea = new PIXI.Rectangle(-274, 0, 548, viewH);
      let pointerDown = false;
      let startGlobalY = 0;
      let startScrollY = 0;
      let movedDist = 0;

      viewport.on('pointerdown', (e: PIXI.FederatedPointerEvent) => {
        pointerDown = true;
        startGlobalY = e.global.y;
        startScrollY = this.exchangeScrollY;
        movedDist = 0;
        this.exchangeDragging = false;
      });
      viewport.on('globalpointermove', (e: PIXI.FederatedPointerEvent) => {
        if (!pointerDown) return;
        const dy = (e.global.y - startGlobalY) / Math.max(0.2, fitScale);
        movedDist = Math.max(movedDist, Math.abs(dy));
        if (movedDist > 8) {
          this.exchangeDragging = true;
        }
        this.exchangeScrollY = Math.max(0, Math.min(maxScroll, startScrollY - dy));
        listWrap.y = -this.exchangeScrollY;
        redrawThumb();
      });
      const endDrag = (): void => {
        if (!pointerDown) return;
        pointerDown = false;
        if (movedDist > 8) {
          setTimeout(() => {
            this.exchangeDragging = false;
          }, 60);
        } else {
          this.exchangeDragging = false;
        }
      };
      viewport.on('pointerup', endDrag);
      viewport.on('pointerupoutside', endDrag);
    }

    panel.addChild(viewport);
  }

  private async handleRefreshDailyShopByAd(): Promise<void> {
    if (this.shopRefreshAdBusy) return;
    const shop = getDailyShardShopState();
    if (!shop.canRefreshByAd) {
      this.showToast('今日广告刷新次数已用完，明日 0 点自动上新');
      return;
    }
    AudioManager.playButtonSound();
    this.shopRefreshAdBusy = true;
    try {
      const res = await showRewardedAd({
        scene: 'gacha_daily_shop_refresh',
        extra: { refresh_count: shop.refreshCount },
      });
      if (res !== 'completed' && res !== 'unavailable') {
        this.showToast(res === 'skipped' ? '看完视频即可换一批碎片货架' : '视频暂不可用，请稍后再试');
        return;
      }
      if (res === 'unavailable') {
        recordDailyAdMilestoneView();
      }
      const next = refreshDailyShardShopByAd();
      if (next.ok) {
        AudioManager.playBadgeUnlockSound();
        this.showToast('已为你换上一批全新藏品碎片！');
        this.openCollectionExchangeModal();
      }
    } finally {
      this.shopRefreshAdBusy = false;
    }
  }

  /** 通用紧凑碎片进度条（零笨重外框，一眼看清离合成/升星还差几片！） */
  private createShardProgressRow(
    shards: number,
    required: number,
    readyLabel: string | null,
    isMaxStar: boolean,
  ): PIXI.Container {
    const row = new PIXI.Container();
    if (isMaxStar) {
      const maxTxt = new PIXI.Text('3★流金满星 · 溢出转果徽', {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 13.5,
        fill: 0xb86812,
        fontWeight: '900',
      });
      maxTxt.anchor.set(0.5);
      maxTxt.resolution = 2;
      row.addChild(maxTxt);
      return row;
    }
    const ready = Boolean(readyLabel);
    const barW = 114;
    const barH = 12;
    const ratio = required > 0 ? Math.min(1, shards / required) : 0;
    const g = new PIXI.Graphics();
    g.beginFill(0xe5cfa8, 1);
    g.lineStyle(1.5, 0x8c5626, 0.55);
    g.drawRoundedRect(-barW / 2 - 24, -barH / 2, barW, barH, barH / 2);
    g.endFill();
    if (ratio > 0) {
      const fw = Math.max(barH - 2, (barW - 2) * ratio);
      g.beginFill(ready ? 0x45c438 : 0xff9a24, 1);
      g.drawRoundedRect(-barW / 2 - 23, -barH / 2 + 1, fw, barH - 2, (barH - 2) / 2);
      g.endFill();
    }
    row.addChild(g);

    const lbl = new PIXI.Text(readyLabel ?? `${shards}/${required}`, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 14,
      fill: ready ? 0x268a1c : 0x7a461c,
      fontWeight: '900',
    });
    lbl.anchor.set(0, 0.5);
    lbl.resolution = 2;
    lbl.position.set(barW / 2 - 18, 0);
    row.addChild(lbl);
    return row;
  }

  /** 今日轮换碎片店单格展台（限购碎片 + 当前碎片进度 + 一键买碎/就地合成！） */
  private createDailyShardShopCard(offer: DailyShardOfferView, w: number): PIXI.Container {
    const { cosmetic: cos, progress } = offer;
    const root = new PIXI.Container();
    const discY = -28;

    const pedTex = TextureCache.get(
      cos.rarity === 'SSR' ? GACHA_UI_PEDESTAL_SSR_KEY : GACHA_UI_PEDESTAL_SR_KEY,
    );
    if (pedTex && pedTex.width > 2) {
      const psp = new PIXI.Sprite(pedTex);
      psp.anchor.set(0.5);
      psp.scale.set(126 / Math.max(pedTex.width, pedTex.height));
      psp.position.set(0, discY);
      psp.alpha = offer.soldOut ? 0.65 : 1;
      root.addChild(psp);
    }

    const thumb = this.createCosmeticThumbNode(cos, 84);
    thumb.position.set(0, discY);
    thumb.alpha = offer.soldOut ? 0.72 : 1;
    root.addChild(thumb);

    // 左上无框限购字标 + 右上手绘缎带「碎片×2」
    const limTxt = new PIXI.Text(
      offer.soldOut ? '已售罄' : `限 ${offer.remaining}/${offer.maxBuy}`,
      {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 14,
        fill: offer.soldOut ? 0x8f7a68 : 0x8c3a0e,
        fontWeight: '900',
        stroke: 0xfff8e6,
        strokeThickness: 3,
      },
    );
    limTxt.anchor.set(0.5);
    limTxt.resolution = 2;
    limTxt.position.set(-66, -74);
    root.addChild(limTxt);

    const shardRibbon = this.createShardMiniTag(`碎片×${offer.shardCount}`, 86, 26, 12.5);
    shardRibbon.position.set(56, -74);
    root.addChild(shardRibbon);

    // 藏品名 + 碎片进度条
    const nameTxt = new PIXI.Text(cos.name, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 18,
      fill: 0x542a0e,
      fontWeight: '900',
    });
    nameTxt.anchor.set(0.5);
    nameTxt.resolution = 2;
    if (nameTxt.width > w * 0.92) nameTxt.scale.set((w * 0.92) / nameTxt.width);
    nameTxt.position.set(0, 40);
    root.addChild(nameTxt);

    const progRow = this.createShardProgressRow(
      progress.shards,
      progress.requiredShards,
      progress.canSynthesize ? '可合成!' : progress.canStarUp ? '可升星!' : null,
      progress.isMaxStar,
    );
    progRow.position.set(0, 62);
    root.addChild(progRow);

    // 底部行动钮：若已凑满直接允许就地「立即合成 / 升星」，否则显示果徽购买价
    const bw = 158;
    const bh = 42;
    const btnY = 94;
    const readyAction = progress.canSynthesize || progress.canStarUp;
    const canBuy = !offer.soldOut && getStarTokenBalance() >= offer.tokenCost;
    const btnTex = readyAction
      ? getStorybookModalV2Tex('ctaGreen')
      : offer.soldOut
        ? TextureCache.get(GACHA_UI_BTN_STONE_KEY)
        : canBuy
          ? getStorybookModalV2Tex('ctaOrange')
          : TextureCache.get(GACHA_UI_BTN_STONE_KEY);

    const btn = new PIXI.Container();
    btn.position.set(0, btnY);
    if (btnTex && btnTex.width > 2) {
      const bsp = new PIXI.Sprite(btnTex);
      bsp.anchor.set(0.5);
      bsp.width = bw;
      bsp.height = bh;
      btn.addChild(bsp);
    }

    if (readyAction) {
      const lbl = new PIXI.Text(progress.canSynthesize ? '立即合成' : `升至 ${progress.star + 1}★`, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 19,
        fill: 0xffffff,
        fontWeight: '900',
        stroke: 0x1c6918,
        strokeThickness: 4,
      });
      lbl.anchor.set(0.5);
      lbl.resolution = 2;
      lbl.position.set(0, -1);
      btn.addChild(lbl);
    } else if (offer.soldOut) {
      const lbl = new PIXI.Text('今日已售罄', {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 17,
        fill: 0xf7eee0,
        fontWeight: '900',
        stroke: 0x5c4734,
        strokeThickness: 3.5,
      });
      lbl.anchor.set(0.5);
      lbl.resolution = 2;
      lbl.position.set(0, -1);
      btn.addChild(lbl);
    } else {
      const iconTex = TextureCache.get(GACHA_STAR_TOKEN_ICON_KEY);
      const bt = new PIXI.Text(`${offer.tokenCost}`, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 20,
        fill: 0xffffff,
        fontWeight: '900',
        stroke: canBuy ? 0x7d3608 : 0x5c4734,
        strokeThickness: 4,
      });
      bt.anchor.set(0, 0.5);
      bt.resolution = 2;
      const icSz = 24;
      const rowW = icSz + 6 + bt.width;
      if (iconTex && iconTex.width > 2) {
        const isp = new PIXI.Sprite(iconTex);
        isp.anchor.set(0.5);
        isp.scale.set(icSz / Math.max(iconTex.width, iconTex.height));
        isp.position.set(-rowW / 2 + icSz / 2, -1);
        btn.addChild(isp);
      }
      bt.position.set(-rowW / 2 + icSz + 6, -1);
      btn.addChild(bt);
    }

    btn.eventMode = 'static';
    btn.cursor = 'pointer';
    btn.hitArea = new PIXI.Rectangle(-bw / 2 - 4, -bh / 2 - 4, bw + 8, bh + 8);
    attachStorybookPressScale(btn, 1);
    btn.on('pointertap', () => {
      if (this.exchangeDragging) return;
      AudioManager.playButtonSound();
      if (readyAction) {
        this.handleSynthesizeOrStarUp(cos);
        return;
      }
      const res = buyDailyShardOffer(cos.id);
      if (!res.ok) {
        if (res.reason === 'soldOut') {
          this.showToast('本档今日限购已满，可看广告换一批！');
        } else {
          this.showToast(`还差 ${offer.tokenCost - res.starTokens} 星光果徽，抽扭蛋或签到可得`);
        }
        return;
      }
      AudioManager.playBadgeUnlockSound();
      if (res.overflowStarTokens > 0) {
        this.showToast(`「${cos.name}」已满星，碎片自动转化为 +${res.overflowStarTokens} 星光果徽`);
      } else if (res.readyToSynthesize) {
        this.showToast(`集齐「${cos.name}」全部碎片，快点「立即合成」解锁！`);
      } else if (res.readyToStarUp) {
        this.showToast(`「${cos.name}」碎片已集满，可立即升星！`);
      } else {
        this.showToast(`购得「${cos.name}」碎片 ×${res.shardsAdded}（${res.shardsAfter}/${res.requiredShards}）`);
      }
      this.refreshAllUi();
      this.openCollectionExchangeModal();
    });
    root.addChild(btn);
    return root;
  }

  private handleSynthesizeOrStarUp(cos: CosmeticDef): void {
    const res = synthesizeOrUpgradeCosmetic(cos.id);
    if (!res.ok) {
      this.showToast('碎片尚未集满，抽扭蛋或在今日特惠继续收集~');
      return;
    }
    AudioManager.playBadgeUnlockSound();
    const isShopkeeper = cos.category === 'shopkeeper';
    if (res.action === 'unlocked') {
      if (!this.isCosmeticEquipped(cos)) {
        this.toggleCosmeticEquip(cos);
      }
      this.showToast(
        isShopkeeper
          ? `合成解锁！「${cos.name}」已派往首页前台营业！`
          : `合成解锁并穿戴「${cos.name}」成功！`,
      );
    } else {
      const extra = res.overflowTokens > 0 ? `（溢出转 +${res.overflowTokens} 果徽）` : '';
      this.showToast(`「${cos.name}」升至 ${res.newStar}★！${extra}`);
    }
    this.refreshAllUi();
    this.openCollectionExchangeModal();
  }

  /** 单格手绘藏品展台（支持碎片进度合成解锁 / 升星 / 点击瓷盘一键穿戴，零代码椭圆框！） */
  private createCollectionCard(
    cos: CosmeticDef,
    w: number,
    _h: number,
  ): PIXI.Container {
    const progress = getCosmeticProgress(cos.id)!;
    const { owned, star, canSynthesize, canStarUp, isMaxStar } = progress;
    const equipped = owned && this.isCosmeticEquipped(cos);

    const root = new PIXI.Container();
    const discY = -22;

    // 1. 手绘花边展示瓷盘底托（已拥有时点击瓷盘即可快捷切换穿戴/营业！）
    const discWrap = new PIXI.Container();
    discWrap.position.set(0, discY);
    const pedTex = TextureCache.get(
      cos.rarity === 'SSR' ? GACHA_UI_PEDESTAL_SSR_KEY : GACHA_UI_PEDESTAL_SR_KEY,
    );
    if (pedTex && pedTex.width > 2) {
      const psp = new PIXI.Sprite(pedTex);
      psp.anchor.set(0.5);
      psp.scale.set(132 / Math.max(pedTex.width, pedTex.height));
      psp.alpha = owned ? 1 : 0.86;
      discWrap.addChild(psp);
    }
    const thumb = this.createCosmeticThumbNode(cos, 88);
    thumb.alpha = owned ? 1 : 0.82;
    discWrap.addChild(thumb);
    if (owned) {
      discWrap.eventMode = 'static';
      discWrap.cursor = 'pointer';
      discWrap.hitArea = new PIXI.Circle(0, 0, 62);
      discWrap.on('pointertap', () => {
        if (this.exchangeDragging) return;
        AudioManager.playButtonSound();
        this.toggleCosmeticEquip(cos);
        const nowEq = this.isCosmeticEquipped(cos);
        const isShopkeeper = cos.category === 'shopkeeper';
        this.showToast(
          isShopkeeper
            ? nowEq
              ? `已安排「${cos.name}」到首页前台营业！`
              : '已切回默认「呆呆卡皮巴拉」前台营业'
            : nowEq
              ? `已穿戴「${cos.name}」`
              : `已卸下「${cos.name}」`,
        );
        this.openCollectionExchangeModal();
      });
    }
    root.addChild(discWrap);

    // 2. 顶部：已拥有 → 3 枚手绘立体金星；未拥有 → 手绘珊瑚鎏金品阶丝带标
    if (owned) {
      const starLitTex = TextureCache.get(GACHA_UI_STAR_LIT_KEY);
      const starDimTex = TextureCache.get(GACHA_UI_STAR_DIM_KEY);
      const starRow = new PIXI.Container();
      starRow.position.set(0, -100);
      for (let i = 0; i < 3; i += 1) {
        const sTex = i < star ? starLitTex : starDimTex;
        if (!sTex || sTex.width <= 2) continue;
        const sp = new PIXI.Sprite(sTex);
        sp.anchor.set(0.5);
        const sSize = i === 1 ? 28 : 23;
        sp.scale.set(sSize / Math.max(sTex.width, sTex.height));
        sp.position.set((i - 1) * 28, i === 1 ? -4 : 1);
        starRow.addChild(sp);
      }
      root.addChild(starRow);
    } else {
      const rarBadge = this.createPaintedRibbonTag(
        cos.rarity === 'SSR' ? '传说 SSR' : '典藏 SR',
        112,
        32,
        14,
      );
      rarBadge.position.set(0, -98);
      root.addChild(rarBadge);
    }

    // 3. 藏品名称 + 碎片进度条
    const nameTxt = new PIXI.Text(cos.name, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 19,
      fill: 0x542a0e,
      fontWeight: '900',
    });
    nameTxt.anchor.set(0.5);
    nameTxt.resolution = 2;
    if (nameTxt.width > w * 0.92) nameTxt.scale.set((w * 0.92) / nameTxt.width);
    nameTxt.position.set(0, 50);
    root.addChild(nameTxt);

    const progRow = this.createShardProgressRow(
      progress.shards,
      progress.requiredShards,
      canSynthesize ? '可合成!' : canStarUp ? '可升星!' : null,
      isMaxStar,
    );
    progRow.position.set(0, 72);
    root.addChild(progRow);

    // 4. 底部行动钮（合成 / 升星 / 穿戴 / 去特惠集碎）
    const bw = 160;
    const bh = 44;
    const btnY = 106;
    const isShopkeeper = cos.category === 'shopkeeper';
    const btnTex = canSynthesize
      ? getStorybookModalV2Tex('ctaGreen')
      : canStarUp
        ? getStorybookModalV2Tex('ctaOrange')
        : equipped
          ? getStorybookModalV2Tex('ctaGreen')
          : owned
            ? TextureCache.get(GACHA_UI_BTN_BLUE_KEY)
            : TextureCache.get(GACHA_UI_BTN_STONE_KEY);
    const btnLabel = canSynthesize
      ? '立即合成'
      : canStarUp
        ? `升至 ${star + 1}★`
        : equipped
          ? (isShopkeeper ? '营业中 ✓' : '已穿戴 ✓')
          : owned
            ? (isShopkeeper ? '派去营业' : '立即穿戴')
            : '去特惠集碎';
    const txtStroke = canSynthesize || equipped ? 0x1c6918 : canStarUp ? 0x7d3608 : owned ? 0x154f85 : 0x5c4734;

    const btn = new PIXI.Container();
    btn.position.set(0, btnY);
    if (btnTex && btnTex.width > 2) {
      const bsp = new PIXI.Sprite(btnTex);
      bsp.anchor.set(0.5);
      bsp.width = bw;
      bsp.height = bh;
      btn.addChild(bsp);
    }

    const bt = new PIXI.Text(btnLabel, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 19,
      fill: 0xffffff,
      fontWeight: '900',
      stroke: txtStroke,
      strokeThickness: 4,
      lineJoin: 'round',
    });
    bt.anchor.set(0.5);
    bt.resolution = 2;
    bt.position.set(0, -1);
    btn.addChild(bt);

    btn.eventMode = 'static';
    btn.cursor = 'pointer';
    btn.hitArea = new PIXI.Rectangle(-bw / 2 - 4, -bh / 2 - 4, bw + 8, bh + 8);
    attachStorybookPressScale(btn, 1);
    btn.on('pointertap', () => {
      if (this.exchangeDragging) return;
      AudioManager.playButtonSound();
      if (canSynthesize || canStarUp) {
        this.handleSynthesizeOrStarUp(cos);
        return;
      }
      if (owned) {
        this.toggleCosmeticEquip(cos);
        const nowEq = this.isCosmeticEquipped(cos);
        this.showToast(
          isShopkeeper
            ? nowEq
              ? `已安排「${cos.name}」到首页前台营业！`
              : '已切回默认「呆呆卡皮巴拉」前台营业'
            : nowEq
              ? `已穿戴「${cos.name}」`
              : `已卸下「${cos.name}」`,
        );
        this.openCollectionExchangeModal();
        return;
      }
      this.exchangeTab = 'daily';
      this.showToast(`「${cos.name}」还差 ${Math.max(0, progress.requiredShards - progress.shards)} 碎片，可抽扭蛋或逛今日特惠`);
      this.openCollectionExchangeModal();
    });
    root.addChild(btn);

    return root;
  }

  private createCosmeticThumbNode(cos: CosmeticDef, size: number): PIXI.Container {
    if (cos.category === 'bowlRim' || cos.category === 'bowlSoup') {
      const tex = cos.textureKey ? TextureCache.get(cos.textureKey) : undefined;
      return createBowlSkinPreviewNode(
        cos.category === 'bowlRim' ? 'rim' : 'soup',
        tex,
        size,
        cos.targetKey,
      );
    }
    const root = new PIXI.Container();
    if (cos.textureKey) {
      const tex = TextureCache.get(cos.textureKey);
      if (tex && tex.width > 2) {
        const sp = new PIXI.Sprite(tex);
        sp.anchor.set(0.5);
        const fitSize = cos.category === 'shopkeeper' || cos.category === 'fruitBlade' ? size * 1.12 : size;
        sp.scale.set(fitSize / Math.max(tex.width, tex.height));
        if (cos.category === 'shopkeeper') {
          sp.y = -2;
        }
        root.addChild(sp);
        return root;
      }
    }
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
    g.lineStyle(0);
    g.beginFill(pal?.sparkColor ?? 0xffffff, 1);
    g.drawCircle(r * 0.34, -r * 0.34, Math.max(3, size * 0.068));
    g.drawCircle(-r * 0.28, r * 0.32, Math.max(2.5, size * 0.048));
    g.endFill();
    root.addChild(g);
    return root;
  }

  private isCosmeticEquipped(cos: CosmeticDef): boolean {
    if (cos.category === 'shopkeeper') return getEquippedShopkeeperId() === cos.targetKey;
    if (cos.category === 'bowlSoup') return getEquippedBowlSoupKey() === cos.targetKey;
    if (cos.category === 'bowlRim') return getEquippedBowlRimKey() === cos.targetKey;
    if (cos.category === 'fruitBlade') return getEquippedFruitBladeId() === cos.targetKey;
    if (cos.category === 'bearHat') return getEquippedBearHatId() === cos.targetKey;
    return false;
  }

  private toggleCosmeticEquip(cos: CosmeticDef): void {
    if (cos.category === 'shopkeeper') {
      toggleEquippedShopkeeperId(cos.targetKey as ShopkeeperSkinId);
    } else if (cos.category === 'bowlSoup') {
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
    return TextureCache.get(RARITY_THEMES[rarity].capsuleKey) ?? PIXI.Texture.EMPTY;
  }

  private drawChuteGlow(rarity: GachaRarity, alpha: number): void {
    this.chuteGlow.clear();
    const theme = RARITY_THEMES[rarity];
    const cx = this.machineDispW * MACHINE_CHUTE_DX;
    const cy = this.machineDispH * MACHINE_CHUTE_DY;
    this.chuteGlow.beginFill(theme.glow, 0.56 * alpha);
    this.chuteGlow.drawCircle(cx, cy, 68);
    this.chuteGlow.endFill();
    this.chuteGlow.beginFill(0xffffff, 0.5 * alpha);
    this.chuteGlow.drawCircle(cx, cy, 32);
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
      p.beginFill(colors[i % colors.length]!, 0.96);
      p.drawRoundedRect(-5, -3, 10, 6, 2);
      p.endFill();
      p.position.set(cx, cy);
      parent.addChild(p);
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
      const spd = 200 + Math.random() * 260;
      const vx = Math.cos(angle) * spd;
      let vy = Math.sin(angle) * spd - 140;
      let life = 0;
      const dur = 0.6 + Math.random() * 0.3;
      const tick = (dt: number): void => {
        if (p.destroyed) {
          this.removeTransientTicker(tick);
          return;
        }
        life += dt;
        vy += 580 * dt;
        p.x += vx * dt;
        p.y += vy * dt;
        p.rotation += 7.5 * dt;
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
    const txt = new PIXI.Text('跳过 ▸', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 22,
      fill: 0xfff5d4,
      fontWeight: '900',
      stroke: 0x2e1406,
      strokeThickness: 5,
      lineJoin: 'round',
    });
    txt.anchor.set(0.5);
    txt.resolution = 2;
    root.addChild(txt);
    root.eventMode = 'static';
    root.cursor = 'pointer';
    root.hitArea = new PIXI.Rectangle(-w / 2 - 8, -h / 2 - 8, w + 16, h + 16);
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
    this.gmButtonRoot.visible = true;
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
      fontSize: 24,
      fill: 0xfff8dc,
      fontWeight: '900',
      stroke: 0x451d08,
      strokeThickness: 6.5,
      lineJoin: 'round',
      align: 'center',
      wordWrap: true,
      wordWrapWidth: W - 96,
      dropShadow: true,
      dropShadowColor: 0x1c0903,
      dropShadowAlpha: 0.56,
      dropShadowBlur: 6,
      dropShadowDistance: 3,
    });
    txt.anchor.set(0.5);
    txt.resolution = 2;
    const halo = createSoftWarmAuraSprite(
      Math.min(W - 24, Math.ceil(txt.width * 1.18) + 48),
      0x200c04,
      0.56,
    );
    halo.scale.y *= 0.36;
    root.addChild(halo, txt);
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

    // 活态待机舞台 + 22 颗物理彩蛋持续运行
    this.bgRays.rotation += dt * 0.18;
    const auraPulse = 1 + Math.sin(this.animTime * 2.1) * 0.05;
    this.machineAuraSprite.scale.set(auraPulse);
    if (!this.ceremonyActive) {
      // 彩蛋机木脚稳踩草地，机身做柔和果冻呼吸微弹（绝不悬空飘离草坪）
      this.machineStageRoot.y = this.machineBaseY;
      const breath = Math.sin(this.animTime * 2.0);
      this.machineBodyRoot.scale.set(1 - breath * 0.005, 1 + breath * 0.007);
    }
    this.stepDomeBallPhysics(dt, this.domeChurnPower);

    for (const m of this.ambientMotes) {
      m.node.y = m.baseY + Math.sin(this.animTime * m.speed + m.phase) * 14;
      m.node.alpha = 0.45 + 0.45 * Math.sin(this.animTime * m.speed * 1.4 + m.phase);
    }

    for (const fn of [...this.transientTickers]) {
      fn(dt);
    }
  }
}
