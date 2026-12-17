import * as PIXI from 'pixi.js';
import { analytics } from '@/analytics';
import {
  getWorldCountryAssetPaths,
  getWorldCountryDef,
  getWorldMapPreloadPaths,
  WORLD_FOOD_COMING_SOON,
  WORLD_FOOD_COUNTRIES,
  WORLD_FOOD_MAP_BG_PATH,
  WORLD_FOOD_PROP_BOARDING_PASS,
  WORLD_FOOD_PROP_MAP_BANNER,
  WORLD_FOOD_PROP_PAPER_PLANE,
  WORLD_FOOD_PROP_WAX_SEAL,
  type WorldCountryDef,
  type WorldCountryId,
} from '@/config/worldFoodTour';
import { AudioManager } from '@/core/AudioManager';
import { Game } from '@/core/Game';
import { RemoteAssetLoader } from '@/core/RemoteAssetLoader';
import type { Scene } from '@/core/SceneManager';
import { SceneManager } from '@/core/SceneManager';
import { recordDailyAdMilestoneView } from '@/game/DailyAdMilestoneState';
import {
  claimWorldPassportMilestone,
  consumeTempVisaIfMatching,
  consumeWorldBoardingPass,
  getCountryProgressList,
  getCurrentActiveWorldCountryId,
  getStampedCountryCount,
  getWorldPassportMilestonesView,
  getWorldTicketSummary,
  grantTempVisaForCountry,
  hasActiveTempVisa,
  hasClaimableWorldMilestone,
  isCountryUnlocked,
  isWorldFoodTourUnlocked,
  type WorldCountryProgressView,
} from '@/game/WorldFoodTourState';
import { setPendingWorldPotSession } from '@/game/WorldPotRuntimeHelper';
import {
  COIN_ICON_TEXTURE_KEY,
  COIN_ICON_TEXTURE_PATH,
  CoinBar,
  createCenteredDarkHudPill,
  createCoinIcon,
} from '@/gameobjects/CoinBar';
import { WorldTicketRefillOverlay } from '@/gameobjects/WorldTicketRefillOverlay';
import { showGameplayRewardedAd, warmupRewardedAd } from '@/utils/rewardedAd';
import { gameTopBarY } from '@/utils/gameTopBarLayout';
import {
  createStorybookCtaPill,
  createStorybookVideoIcon,
  createTallStorybookBoardShell,
  getStorybookModalV2Tex,
  preloadStorybookModalBoardsV2,
} from '@/utils/storybookModalBoards';
import {
  buildEquippedShopkeeperHead,
  ensureResultMascotAndBoardsReady,
} from '@/utils/storybookResultKits';
import {
  attachStorybookPressScale,
  createSoftWarmAuraSprite,
  createStorybookNineSlice,
  getStorybookTexture,
  STORYBOOK_FONT_FAMILY,
} from '@/utils/storybookUiKit';
import { TextureCache } from '@/utils/TextureCache';
import { shareGame } from '@/utils/wechatShare';

const BACK_BTN_KEY = 'gameplay_back_button';
const BACK_BTN_PATH = 'assets/images/gameplay_back_button.png';
const WF_TICKET_ICON_KEY = 'home_v2_universal_ticket';
const WF_TICKET_ICON_PATH = 'subpackages/gacha_assets/assets/images/gacha_v2/universal_ticket_v2.png';

export class WorldFoodMapScene implements Scene {
  readonly name = 'world_food_map';
  readonly container = new PIXI.Container();

  private readonly bgLayer = new PIXI.Container();
  private readonly mapBackdrop = new PIXI.Sprite(PIXI.Texture.EMPTY);
  private readonly routeLayer = new PIXI.Graphics();
  private readonly pinsLayer = new PIXI.Container();
  private readonly planeRoot = new PIXI.Container();
  private readonly hudLayer = new PIXI.Container();
  private readonly backBtnWrap = new PIXI.Container();
  private readonly backBtnIconWrap = new PIXI.Container();
  private readonly passportBtnWrap = new PIXI.Container();
  private readonly ticketBtnWrap = new PIXI.Container();
  private readonly modalLayer = new PIXI.Container();
  private readonly ticketRefillOverlay = new WorldTicketRefillOverlay();
  private readonly toastLayer = new PIXI.Container();
  private readonly coinBar = new CoinBar();

  private readonly bottomBarRoot = new PIXI.Container();
  private selectedCountryId: WorldCountryId = 'sichuan';
  private planeAnchor = new PIXI.Point(0, 0);
  private animElapsed = 0;
  private launchingPot = false;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private preloaded = false;

  constructor() {
    this.buildBaseLayout();
  }

  private buildBaseLayout(): void {
    const W = Game.logicWidth;
    const H = Game.logicHeight;

    // 0ms 暖羊皮纸地图托底，杜绝加载首帧闪屏
    const fallbackBg = new PIXI.Graphics();
    fallbackBg.beginFill(0xf2e7cf);
    fallbackBg.drawRect(0, 0, W, H);
    fallbackBg.endFill();
    this.bgLayer.addChild(fallbackBg, this.mapBackdrop);

    this.routeLayer.eventMode = 'none';
    this.planeRoot.eventMode = 'none';

    this.container.addChild(
      this.bgLayer,
      this.routeLayer,
      this.pinsLayer,
      this.planeRoot,
      this.hudLayer,
      this.bottomBarRoot,
      this.modalLayer,
      this.ticketRefillOverlay,
      this.toastLayer,
    );

    this.buildHud();
  }

  private buildHud(): void {
    const W = Game.logicWidth;
    const safeTop = Game.safeTop;
    const headerY = gameTopBarY(safeTop);

    // 顶部柔和暖纸透光带（不画生硬框，仅轻微提亮顶部可读性）
    const topWash = new PIXI.Graphics();
    topWash.beginFill(0xfff7e6, 0.56);
    topWash.drawRect(0, 0, W, headerY + 42);
    topWash.endFill();
    this.hudLayer.addChild(topWash);

    // 返回首页手绘按钮
    this.backBtnWrap.position.set(48, headerY);
    this.backBtnWrap.eventMode = 'static';
    this.backBtnWrap.cursor = 'pointer';
    this.backBtnWrap.hitArea = new PIXI.Rectangle(-38, -38, 76, 76);
    this.backBtnWrap.addChild(this.backBtnIconWrap);
    attachStorybookPressScale(this.backBtnWrap, 1);
    this.backBtnWrap.on('pointertap', () => {
      AudioManager.playButtonSound();
      this.closeModal();
      void SceneManager.prepare('home').finally(() => {
        SceneManager.switchTo('home');
      });
    });
    this.hudLayer.addChild(this.backBtnWrap);
    this.refreshBackButtonIcon();

    // 金币栏（紧邻返回键右侧，全游戏统一半透明深色遮罩样式）
    this.coinBar.scale.set(0.86);
    this.coinBar.position.set(120, headerY);
    this.hudLayer.addChild(this.coinBar);

    // 场景手绘描边大标题（避让右上微信胶囊）
    const title = new PIXI.Text('吃遍世界', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 32,
      fill: 0xffe970,
      fontWeight: '900',
      stroke: 0x5c2b10,
      strokeThickness: 7,
      lineJoin: 'round',
      dropShadow: true,
      dropShadowColor: 0x45200b,
      dropShadowAlpha: 0.36,
      dropShadowDistance: 2.5,
    });
    title.anchor.set(0.5);
    title.resolution = 2;
    title.position.set(Math.min(W * 0.56, W - 268), headerY);
    this.hudLayer.addChild(title);

    // 左上角副栏（顶条下方，100% 避让胶囊）：手绘《美食护照》浮标 + 手绘「环球机票」胶囊
    this.passportBtnWrap.position.set(114, headerY + 72);
    this.passportBtnWrap.eventMode = 'static';
    this.passportBtnWrap.cursor = 'pointer';
    attachStorybookPressScale(this.passportBtnWrap, 1);
    this.passportBtnWrap.on('pointertap', () => {
      AudioManager.playButtonSound();
      this.openPassportOverlay();
    });
    this.hudLayer.addChild(this.passportBtnWrap);
    this.refreshPassportHud();

    this.ticketBtnWrap.position.set(290, headerY + 72);
    this.ticketBtnWrap.eventMode = 'static';
    this.ticketBtnWrap.cursor = 'pointer';
    attachStorybookPressScale(this.ticketBtnWrap, 1);
    this.ticketBtnWrap.on('pointertap', () => {
      AudioManager.playButtonSound();
      this.openTicketRefillModal();
    });
    this.hudLayer.addChild(this.ticketBtnWrap);
    this.refreshTicketHud();
  }

  private refreshBackButtonIcon(): void {
    this.backBtnIconWrap.removeChildren();
    const backTex = TextureCache.get(BACK_BTN_KEY);
    if (backTex && backTex.width > 4) {
      const sp = new PIXI.Sprite(backTex);
      sp.anchor.set(0.5);
      sp.scale.set(66 / Math.max(backTex.width, backTex.height));
      this.backBtnIconWrap.addChild(sp);
    } else {
      const arrow = new PIXI.Text('◀', {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 32,
        fill: 0x6b3b1e,
        fontWeight: '900',
      });
      arrow.anchor.set(0.5);
      this.backBtnIconWrap.addChild(arrow);
    }
  }

  async prepare(): Promise<void> {
    if (!this.preloaded) {
      await Promise.all([
        preloadStorybookModalBoardsV2(),
        ensureResultMascotAndBoardsReady(),
        TextureCache.load(BACK_BTN_KEY, BACK_BTN_PATH),
        TextureCache.load(COIN_ICON_TEXTURE_KEY, COIN_ICON_TEXTURE_PATH),
        TextureCache.load(WF_TICKET_ICON_KEY, WF_TICKET_ICON_PATH),
        RemoteAssetLoader.preloadPaths(getWorldMapPreloadPaths()),
      ]);
      await Promise.all([
        TextureCache.load('wf_map_bg', WORLD_FOOD_MAP_BG_PATH),
        TextureCache.load('wf_prop_paper_plane', WORLD_FOOD_PROP_PAPER_PLANE),
        TextureCache.load('wf_prop_wax_seal', WORLD_FOOD_PROP_WAX_SEAL),
        TextureCache.load('wf_prop_map_banner', WORLD_FOOD_PROP_MAP_BANNER),
        TextureCache.load('wf_prop_boarding_pass', WORLD_FOOD_PROP_BOARDING_PASS),
        ...WORLD_FOOD_COUNTRIES.map((c) => TextureCache.load(`wf_pin_${c.id}`, c.pinAsset)),
      ]);
      this.preloaded = true;
    }
    this.refreshBackButtonIcon();
    this.applyMapBackdrop();
  }

  onEnter(): void {
    if (!isWorldFoodTourUnlocked()) {
      SceneManager.switchTo('home');
      return;
    }
    this.launchingPot = false;
    this.closeModal();
    warmupRewardedAd();
    this.coinBar.refreshIcon();
    this.coinBar.refresh();
    this.selectedCountryId = getCurrentActiveWorldCountryId();
    analytics.track('world_food_map_enter', {
      stamped_count: getStampedCountryCount(),
      active_country: this.selectedCountryId,
    });
    void this.prepare().then(() => {
      this.renderMapPinsAndRoutes();
      this.renderFlyingShopkeeperPlane();
      this.refreshPassportHud();
      this.refreshTicketHud();
      this.renderBottomCountryBar();
      // 静默预热当前国家的锅具与菜品贴图，点击开锅秒进
      void RemoteAssetLoader.preloadPaths(getWorldCountryAssetPaths(this.selectedCountryId));
    });
  }

  onExit(): void {
    this.closeModal();
    this.ticketRefillOverlay.close();
    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
  }

  update(dt: number): void {
    this.animElapsed += dt;
    if (this.planeRoot.visible) {
      const bobY = Math.sin(this.animElapsed * 2.8) * 7;
      const swayRot = Math.sin(this.animElapsed * 1.9) * 0.06;
      this.planeRoot.position.set(this.planeAnchor.x, this.planeAnchor.y + bobY);
      this.planeRoot.rotation = swayRot;
    }
  }

  private applyMapBackdrop(): void {
    const tex = TextureCache.get('wf_map_bg');
    if (!tex || tex.width <= 4) return;
    const W = Game.logicWidth;
    const H = Game.logicHeight;
    this.mapBackdrop.texture = tex;
    const scale = Math.max(W / tex.width, H / tex.height);
    this.mapBackdrop.scale.set(scale);
    this.mapBackdrop.position.set(
      Math.round((W - tex.width * scale) / 2),
      Math.round((H - tex.height * scale) / 2),
    );
  }

  private getMapPoint(normX: number, normY: number): PIXI.Point {
    const W = Game.logicWidth;
    const H = Game.logicHeight;
    const topPad = gameTopBarY(Game.safeTop) + 148;
    const bottomPad = 216;
    const usableH = Math.max(360, H - topPad - bottomPad);
    const tY = Math.max(0, Math.min(1, (normY - 0.24) / 0.56));
    const px = Math.max(82, Math.min(W - 82, normX * W));
    const py = topPad + tY * usableH;
    return new PIXI.Point(px, py);
  }

  private renderMapPinsAndRoutes(): void {
    this.pinsLayer.removeChildren();
    this.routeLayer.clear();
    const progressList = getCountryProgressList();
    const progMap = new Map<WorldCountryId, WorldCountryProgressView>(
      progressList.map((p) => [p.id, p]),
    );

    // 1. 国家之间弯曲虚线航线
    for (let i = 0; i < WORLD_FOOD_COUNTRIES.length - 1; i += 1) {
      const a = WORLD_FOOD_COUNTRIES[i]!;
      const b = WORLD_FOOD_COUNTRIES[i + 1]!;
      const pa = this.getMapPoint(a.mapX, a.mapY);
      const pb = this.getMapPoint(b.mapX, b.mapY);
      const unlocked = progMap.get(b.id)?.unlocked ?? false;
      this.drawDashedArc(pa.x, pa.y, pb.x, pb.y, unlocked ? 0xd96b27 : 0x8f7458, unlocked ? 0.92 : 0.45);
    }

    // 2. 未来站点预告（轻柔点缀）
    for (const teaser of WORLD_FOOD_COMING_SOON) {
      const pt = this.getMapPoint(teaser.mapX, teaser.mapY);
      const node = new PIXI.Container();
      node.position.copyFrom(pt);
      node.eventMode = 'static';
      node.cursor = 'pointer';

      const dot = new PIXI.Graphics();
      dot.lineStyle(2.5, 0x8a6d4f, 0.72);
      dot.beginFill(0xfaf0d8, 0.88);
      dot.drawCircle(0, 0, 10);
      dot.endFill();
      node.addChild(dot);

      const lbl = new PIXI.Text(`${teaser.name}\n筹备中`, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 14,
        fill: 0x7c6147,
        fontWeight: '800',
        align: 'center',
        stroke: 0xfff8e8,
        strokeThickness: 3.5,
      });
      lbl.anchor.set(0.5, 0);
      lbl.resolution = 2;
      lbl.position.set(0, 12);
      node.addChild(lbl);

      node.on('pointertap', () => {
        AudioManager.playButtonSound();
        this.showToast(`「${teaser.name} · ${teaser.potHint}」航线筹备中，敬请期待！`);
      });
      this.pinsLayer.addChild(node);
    }

    // 3. 5 个可玩国家手绘地标节点
    const sealTex = TextureCache.get('wf_prop_wax_seal');
    const starLitTex = getStorybookModalV2Tex('starLit');
    const starDimTex = getStorybookModalV2Tex('starDim');

    for (const country of WORLD_FOOD_COUNTRIES) {
      const prog = progMap.get(country.id)!;
      const pt = this.getMapPoint(country.mapX, country.mapY);
      const isSelected = country.id === this.selectedCountryId;

      const pin = new PIXI.Container();
      pin.position.copyFrom(pt);
      pin.eventMode = 'static';
      pin.cursor = 'pointer';
      attachStorybookPressScale(pin, 1);

      // 柔光暖晕（取代生硬画框，选中态明显高亮）
      if (isSelected) {
        const aura = createSoftWarmAuraSprite(168, 0xffd252, 0.78);
        aura.position.set(0, -10);
        pin.addChild(aura);
      } else if (prog.unlocked || prog.hasTempVisa) {
        const aura = createSoftWarmAuraSprite(128, 0xfff2ba, 0.48);
        aura.position.set(0, -6);
        pin.addChild(aura);
      }

      // 手绘国家地标图
      const pinTex = TextureCache.get(`wf_pin_${country.id}`);
      if (pinTex && pinTex.width > 4) {
        const sp = new PIXI.Sprite(pinTex);
        sp.anchor.set(0.5, 0.72);
        const target = isSelected ? 128 : 110;
        sp.scale.set(target / Math.max(pinTex.width, pinTex.height));
        if (!prog.unlocked && !prog.hasTempVisa) {
          sp.alpha = 0.78;
          sp.tint = 0xd6c6b0;
        }
        pin.addChild(sp);
      }

      // 状态角标：已盖章红金火漆 / 未解锁签证试吃 / 临时签证中
      if (prog.stamped && sealTex && sealTex.width > 4) {
        const seal = new PIXI.Sprite(sealTex);
        seal.anchor.set(0.5);
        seal.scale.set(44 / Math.max(sealTex.width, sealTex.height));
        seal.position.set(42, -52);
        pin.addChild(seal);
      } else if (!prog.unlocked && !prog.hasTempVisa) {
        const lockLabel = new PIXI.Text('签证试吃', {
          fontFamily: STORYBOOK_FONT_FAMILY,
          fontSize: 15,
          fill: 0xfff7dc,
          fontWeight: '900',
          stroke: 0x8a4416,
          strokeThickness: 4.5,
          lineJoin: 'round',
        });
        lockLabel.anchor.set(0.5);
        lockLabel.resolution = 2;
        lockLabel.position.set(0, -72);
        pin.addChild(lockLabel);
      } else if (prog.hasTempVisa) {
        const visaTag = new PIXI.Text('✦ 临时签证中', {
          fontFamily: STORYBOOK_FONT_FAMILY,
          fontSize: 16,
          fill: 0xffe46b,
          fontWeight: '900',
          stroke: 0x993311,
          strokeThickness: 4.5,
          lineJoin: 'round',
        });
        visaTag.anchor.set(0.5);
        visaTag.resolution = 2;
        visaTag.position.set(0, -74);
        pin.addChild(visaTag);
      }

      // 国家名裸排暖棕厚描边字
      const nameText = new PIXI.Text(country.name, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: isSelected ? 22 : 20,
        fill: prog.unlocked || prog.hasTempVisa ? 0x4f260e : 0x7a624a,
        fontWeight: '900',
        stroke: 0xfff9ea,
        strokeThickness: 5.5,
        lineJoin: 'round',
      });
      nameText.anchor.set(0.5, 0);
      nameText.resolution = 2;
      nameText.position.set(0, 14);
      pin.addChild(nameText);

      // 3 关手绘星标进度
      for (let s = 0; s < 3; s += 1) {
        const dx = (s - 1) * 20;
        const done = s < prog.clearedStages;
        const stTex = done ? starLitTex : starDimTex;
        if (stTex && stTex.width > 4) {
          const sp = new PIXI.Sprite(stTex);
          sp.anchor.set(0.5);
          sp.scale.set(18 / Math.max(stTex.width, stTex.height));
          sp.position.set(dx, 50);
          pin.addChild(sp);
        }
      }

      pin.on('pointertap', () => {
        AudioManager.playButtonSound();
        this.selectedCountryId = country.id;
        this.renderMapPinsAndRoutes();
        this.renderFlyingShopkeeperPlane();
        this.renderBottomCountryBar();
        this.openCountryDetailModal(country);
      });

      this.pinsLayer.addChild(pin);
    }
  }

  private drawDashedArc(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    color: number,
    alpha: number,
  ): void {
    const mx = (x1 + x2) * 0.5;
    const my = (y1 + y2) * 0.5 - 32;
    const steps = 18;
    this.routeLayer.lineStyle(4, color, alpha);
    for (let i = 0; i < steps; i += 2) {
      const t0 = i / steps;
      const t1 = Math.min(1, (i + 1) / steps);
      const p0x = (1 - t0) * (1 - t0) * x1 + 2 * (1 - t0) * t0 * mx + t0 * t0 * x2;
      const p0y = (1 - t0) * (1 - t0) * y1 + 2 * (1 - t0) * t0 * my + t0 * t0 * y2;
      const p1x = (1 - t1) * (1 - t1) * x1 + 2 * (1 - t1) * t1 * mx + t1 * t1 * x2;
      const p1y = (1 - t1) * (1 - t1) * y1 + 2 * (1 - t1) * t1 * my + t1 * t1 * y2;
      this.routeLayer.moveTo(p0x, p0y);
      this.routeLayer.lineTo(p1x, p1y);
    }
  }

  /** 当前装备的丑萌动物店长坐纸飞机停驻在选中站点旁 */
  private renderFlyingShopkeeperPlane(): void {
    this.planeRoot.removeChildren();
    const country = getWorldCountryDef(this.selectedCountryId);
    const pt = this.getMapPoint(country.mapX, country.mapY);
    const offsetX = country.mapX > 0.72 ? -76 : 74;
    this.planeAnchor.set(pt.x + offsetX, pt.y - 54);
    this.planeRoot.position.copyFrom(this.planeAnchor);

    const planeTex = TextureCache.get('wf_prop_paper_plane');
    if (planeTex && planeTex.width > 4) {
      const planeSp = new PIXI.Sprite(planeTex);
      planeSp.anchor.set(0.5);
      planeSp.scale.set(92 / Math.max(planeTex.width, planeTex.height));
      planeSp.position.set(0, 14);
      this.planeRoot.addChild(planeSp);
    }

    const headMount = buildEquippedShopkeeperHead('cheer', 64);
    if (headMount) {
      headMount.wrap.position.set(-4, 8);
      this.planeRoot.addChild(headMount.wrap);
    }
    this.planeRoot.visible = true;
  }

  /** 左上角手绘《美食护照》浮标（用真实火漆印章图 + 手绘暖金按钮底，零生硬矩形框） */
  private refreshPassportHud(): void {
    this.passportBtnWrap.removeChildren();
    const stamps = getStampedCountryCount();
    const claimable = hasClaimableWorldMilestone();

    const w = 186;
    const h = 54;
    const tex = getStorybookModalV2Tex(claimable ? 'ctaOrange' : 'tabActive');
    if (tex && tex.width > 4) {
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5);
      sp.width = w;
      sp.height = h;
      this.passportBtnWrap.addChild(sp);
    }

    const sealTex = TextureCache.get('wf_prop_wax_seal');
    if (sealTex && sealTex.width > 4) {
      const seal = new PIXI.Sprite(sealTex);
      seal.anchor.set(0.5);
      seal.scale.set(36 / Math.max(sealTex.width, sealTex.height));
      seal.position.set(-w / 2 + 24, -1);
      this.passportBtnWrap.addChild(seal);
    }

    const txt = new PIXI.Text(`美食护照 ${stamps}/${WORLD_FOOD_COUNTRIES.length}`, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 19,
      fill: 0xfffef6,
      fontWeight: '900',
      stroke: 0x6b2f0e,
      strokeThickness: 4.5,
      lineJoin: 'round',
    });
    txt.anchor.set(0.5);
    txt.resolution = 2;
    txt.position.set(14, -1);
    this.passportBtnWrap.addChild(txt);

    if (claimable) {
      const dot = new PIXI.Graphics();
      dot.lineStyle(2.5, 0xfff8eb, 1);
      dot.beginFill(0xe83b2e, 1);
      dot.drawCircle(w / 2 - 6, -h / 2 + 6, 10);
      dot.endFill();
      this.passportBtnWrap.addChild(dot);
    }

    this.passportBtnWrap.hitArea = new PIXI.Rectangle(-w / 2 - 4, -h / 2 - 4, w + 8, h + 8);
  }

  /** 左上角副栏「环球机票」极简半透明黑色遮罩胶囊（全游戏统一遮罩语言 + 机票图标 + 绿色补票加号） */
  private refreshTicketHud(): void {
    this.ticketBtnWrap.removeChildren();
    const summary = getWorldTicketSummary();
    const w = 136;
    const h = 42;

    this.ticketBtnWrap.addChild(createCenteredDarkHudPill(w, h));

    const ticketTex = TextureCache.get('wf_prop_boarding_pass');
    if (ticketTex && ticketTex.width > 4) {
      const ic = new PIXI.Sprite(ticketTex);
      ic.anchor.set(0.5);
      ic.scale.set(44 / Math.max(ticketTex.width, ticketTex.height));
      ic.position.set(-w / 2 + 16, 0);
      this.ticketBtnWrap.addChild(ic);
    }

    const val = new PIXI.Text(`${summary.totalTickets}`, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 24,
      fill: summary.totalTickets > 0 ? 0xffffff : 0xff9a85,
      fontWeight: '900',
      stroke: 0x120d09,
      strokeThickness: 2,
      lineJoin: 'round',
    });
    val.anchor.set(0.5);
    val.resolution = 2;
    val.position.set(4, -0.5);
    this.ticketBtnWrap.addChild(val);

    // 右侧小圆「+」按钮提示可点补票
    const plusBg = new PIXI.Graphics();
    plusBg.lineStyle(2.2, 0xfff8eb, 1);
    plusBg.beginFill(summary.totalTickets > 0 ? 0x4db83a : 0xf08524, 1);
    plusBg.drawCircle(w / 2 - 20, 0, 14);
    plusBg.endFill();
    const plusTxt = new PIXI.Text('+', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 20,
      fill: 0xffffff,
      fontWeight: '900',
    });
    plusTxt.anchor.set(0.5);
    plusTxt.resolution = 2;
    plusTxt.position.set(w / 2 - 20, -1);
    this.ticketBtnWrap.addChild(plusBg, plusTxt);

    this.ticketBtnWrap.hitArea = new PIXI.Rectangle(-w / 2 - 6, -h / 2 - 6, w + 12, h + 12);
  }

  private openTicketRefillModal(opts?: {
    promptReason?: string;
    pendingLaunch?: { countryId: WorldCountryId; stageNumber: 1 | 2 | 3 };
  }): void {
    this.ticketRefillOverlay.open({
      promptReason: opts?.promptReason,
      onToast: (msg) => this.showToast(msg),
      onTicketGained: () => {
        this.coinBar.refresh();
        this.refreshTicketHud();
        if (opts?.pendingLaunch) {
          const target = opts.pendingLaunch;
          this.ticketRefillOverlay.close();
          void this.launchWorldPot(target.countryId, target.stageNumber);
        }
      },
      onGoMainBowl: () => {
        this.closeModal();
        void SceneManager.prepare('bowl').finally(() => {
          SceneManager.switchTo('bowl');
        });
      },
    });
  }

  /** 底部专属手绘复古胡桃木铜角航海牌匾（1:1 真实美术资产，零生硬绘制圆框！） */
  private renderBottomCountryBar(): void {
    this.bottomBarRoot.removeChildren();
    const W = Game.logicWidth;
    const H = Game.logicHeight;
    const country = getWorldCountryDef(this.selectedCountryId);
    const unlocked = isCountryUnlocked(country.id);
    const hasVisa = hasActiveTempVisa(country.id);
    const prog = getCountryProgressList().find((p) => p.id === country.id)!;

    const barW = Math.min(710, W - 20);
    const barH = Math.round(barW * (174 / 700));
    const bottomSafe = H <= 1440 ? 18 : 34;
    const barY = H - bottomSafe - Math.round(barH / 2);

    const panel = new PIXI.Container();
    panel.position.set(W / 2, barY);

    const bannerTex = TextureCache.get('wf_prop_map_banner');
    if (bannerTex && bannerTex.width > 4) {
      const sp = new PIXI.Sprite(bannerTex);
      sp.anchor.set(0.5);
      sp.width = barW;
      sp.height = barH;
      panel.addChild(sp);
    } else {
      const dock = createStorybookNineSlice(
        'footerDock',
        barW,
        barH - 28,
        { left: 48, top: 28, right: 48, bottom: 28 },
        { fill: 0xfff5df, stroke: 0x5b331b, radius: 30, strokeWidth: 5 },
      );
      panel.addChild(dock);
    }

    const ctaW = 196;
    const leftPad = 48;
    const maxInfoW = barW - leftPad - ctaW - 58;

    const title = new PIXI.Text(`${country.name} · ${country.potTitle}`, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 22,
      fill: 0x572a10,
      fontWeight: '900',
    });
    title.anchor.set(0, 0.5);
    title.resolution = 2;
    if (title.width > maxInfoW) title.scale.set(maxInfoW / title.width);
    title.position.set(-barW / 2 + leftPad, -19);
    panel.addChild(title);

    const sub = new PIXI.Text(`✦ ${country.mechanicName}：${country.mechanicDesc}`, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 15.5,
      fill: 0x87542b,
      fontWeight: '800',
    });
    sub.anchor.set(0, 0.5);
    sub.resolution = 2;
    if (sub.width > maxInfoW) sub.scale.set(maxInfoW / sub.width);
    sub.position.set(-barW / 2 + leftPad, 20);
    panel.addChild(sub);

    const cta = createStorybookCtaPill(
      unlocked || hasVisa ? `开锅 第${prog.nextStageNumber}关` : '领签证试吃',
      ctaW,
      64,
      unlocked || hasVisa ? 'green' : 'orange',
      () => {
        AudioManager.playButtonSound();
        this.openCountryDetailModal(country);
      },
      {
        fontSize: 20,
        leftIcon: unlocked || hasVisa ? undefined : createStorybookVideoIcon(0.76),
      },
    );
    cta.position.set(barW / 2 - ctaW / 2 - 42, 0);
    panel.addChild(cta);

    this.bottomBarRoot.addChild(panel);
  }

  /** 国家站点详情与 3 关选择手绘木板弹框（极简少字 + 纯图标奖励，去冗余框） */
  private openCountryDetailModal(country: WorldCountryDef): void {
    this.closeModal();
    const unlocked = isCountryUnlocked(country.id);
    const hasVisa = hasActiveTempVisa(country.id);
    const prog = getCountryProgressList().find((p) => p.id === country.id)!;

    const shell = createTallStorybookBoardShell(country.name, () => {
      AudioManager.playButtonSound();
      this.closeModal();
    });
    const body = shell.stage;
    const innerW = 504;

    // 1. 精简单行副标题（省去冗长机制说明句）
    const potHead = new PIXI.Text(`${country.potTitle} · ${country.mechanicName}`, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 21,
      fill: country.accentColor,
      fontWeight: '900',
    });
    potHead.anchor.set(0.5);
    potHead.resolution = 2;
    potHead.position.set(0, -256);
    body.addChild(potHead);

    // 2. 招牌国菜 4 枚裸排手绘展台（去除 4 个白卡片框，菜品直接放大浮展）
    const previewRow = new PIXI.Container();
    previewRow.position.set(0, -172);
    body.addChild(previewRow);
    const previewDishes = country.dishes.slice(0, 4);
    previewDishes.forEach((d, idx) => {
      const px = (idx - 1.5) * 124;
      const slot = new PIXI.Container();
      slot.position.set(px, 0);

      const shadow = new PIXI.Graphics();
      shadow.beginFill(0x5c361a, 0.14);
      shadow.drawEllipse(0, 26, 30, 7);
      shadow.endFill();
      slot.addChild(shadow);

      const dLbl = new PIXI.Text(d.label, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 15,
        fill: 0x6b3f1d,
        fontWeight: '900',
      });
      dLbl.anchor.set(0.5);
      dLbl.resolution = 2;
      dLbl.position.set(0, 44);
      slot.addChild(dLbl);

      void TextureCache.load(d.id, d.asset).then((tex) => {
        if (!tex || slot.destroyed) return;
        const sp = new PIXI.Sprite(tex);
        sp.anchor.set(0.5);
        sp.scale.set(74 / Math.max(tex.width, tex.height));
        sp.position.set(0, -4);
        slot.addChild(sp);
      });
      previewRow.addChild(slot);
    });

    // 柔淡木纹细分隔线
    const divLine = new PIXI.Graphics();
    divLine.lineStyle(1.5, 0xd4b287, 0.55);
    divLine.moveTo(-innerW / 2 + 12, -106);
    divLine.lineTo(innerW / 2 - 12, -106);
    body.addChild(divLine);

    // 3. 3 关极简卡片列表（奖励全面图标化，砍掉冗长副文案）
    const stripTex = getStorybookModalV2Tex('questStrip');
    const starTex = getStorybookModalV2Tex('starLit');
    const sealTex = TextureCache.get('wf_prop_wax_seal');
    const listStartY = -46;
    const rowH = 88;
    const rowGap = 14;

    country.stages.forEach((stage, idx) => {
      const ry = listStartY + idx * (rowH + rowGap);
      const stageCleared = prog.clearedStages >= stage.stageNumber;
      const stagePlayable = unlocked
        ? stage.stageNumber <= prog.clearedStages + 1
        : (hasVisa && stage.stageNumber === 1);

      const row = new PIXI.Container();
      row.position.set(0, ry);

      if (stripTex) {
        const bg = new PIXI.Sprite(stripTex);
        bg.anchor.set(0.5);
        bg.width = innerW;
        bg.height = rowH;
        if (!stagePlayable) bg.tint = 0xe8dfd0;
        row.addChild(bg);
      }

      const stTitle = new PIXI.Text(`第${stage.stageNumber}关 · ${stage.title}`, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 21,
        fill: stagePlayable ? 0x572a10 : 0x8f7a64,
        fontWeight: '900',
      });
      stTitle.anchor.set(0, 0.5);
      stTitle.resolution = 2;
      stTitle.position.set(-innerW / 2 + 24, -15);
      row.addChild(stTitle);

      // 图标化奖励行（金币图 + 数量 / 果徽星图 + 数量 / 邮戳火漆图）
      const rewardRow = new PIXI.Container();
      rewardRow.position.set(-innerW / 2 + 24, 18);
      let cursorX = 0;

      if (stageCleared) {
        const clearedTag = new PIXI.Text('✓ 已通关', {
          fontFamily: STORYBOOK_FONT_FAMILY,
          fontSize: 15.5,
          fill: 0x3b8a2f,
          fontWeight: '900',
        });
        clearedTag.anchor.set(0, 0.5);
        clearedTag.resolution = 2;
        clearedTag.position.set(cursorX, 0);
        rewardRow.addChild(clearedTag);
        cursorX += clearedTag.width + 14;
      }

      const coinAmt = stageCleared ? stage.repeatCoins : stage.firstClearCoins;
      const cIc = createCoinIcon(11);
      cIc.position.set(cursorX + 11, 0);
      const cTxt = new PIXI.Text(`+${coinAmt}`, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 16.5,
        fill: 0x8c5218,
        fontWeight: '900',
      });
      cTxt.anchor.set(0, 0.5);
      cTxt.resolution = 2;
      cTxt.position.set(cursorX + 26, 0);
      rewardRow.addChild(cIc, cTxt);
      cursorX += 26 + cTxt.width + 14;

      if (!stageCleared && stage.firstClearStarTokens > 0 && starTex) {
        const sIc = new PIXI.Sprite(starTex);
        sIc.anchor.set(0.5);
        sIc.scale.set(22 / Math.max(starTex.width, starTex.height));
        sIc.position.set(cursorX + 11, 0);
        const sTxt = new PIXI.Text(`+${stage.firstClearStarTokens}`, {
          fontFamily: STORYBOOK_FONT_FAMILY,
          fontSize: 16.5,
          fill: 0xb05310,
          fontWeight: '900',
        });
        sTxt.anchor.set(0, 0.5);
        sTxt.resolution = 2;
        sTxt.position.set(cursorX + 25, 0);
        rewardRow.addChild(sIc, sTxt);
        cursorX += 25 + sTxt.width + 12;
      }

      if (!stageCleared && stage.stageNumber === 3 && sealTex && sealTex.width > 4) {
        const sealSp = new PIXI.Sprite(sealTex);
        sealSp.anchor.set(0.5);
        sealSp.scale.set(24 / Math.max(sealTex.width, sealTex.height));
        sealSp.position.set(cursorX + 12, 0);
        const sealLbl = new PIXI.Text('邮戳', {
          fontFamily: STORYBOOK_FONT_FAMILY,
          fontSize: 15,
          fill: 0xb8381d,
          fontWeight: '900',
        });
        sealLbl.anchor.set(0, 0.5);
        sealLbl.resolution = 2;
        sealLbl.position.set(cursorX + 27, 0);
        rewardRow.addChild(sealSp, sealLbl);
      }

      row.addChild(rewardRow);

      if (stagePlayable) {
        const btn = createStorybookCtaPill(
          stageCleared ? '再玩' : '开锅',
          112,
          50,
          stageCleared ? 'cream' : 'green',
          () => {
            AudioManager.playButtonSound();
            void this.launchWorldPot(country.id, stage.stageNumber);
          },
          { fontSize: 19 },
        );
        btn.position.set(innerW / 2 - 74, 0);
        row.addChild(btn);
      } else {
        const lockTxt = new PIXI.Text('未解锁', {
          fontFamily: STORYBOOK_FONT_FAMILY,
          fontSize: 16.5,
          fill: 0x9b8770,
          fontWeight: '900',
        });
        lockTxt.anchor.set(0.5);
        lockTxt.resolution = 2;
        lockTxt.position.set(innerW / 2 - 64, 0);
        row.addChild(lockTxt);
      }

      body.addChild(row);
    });

    // 4. 底部极简机票/签证状态条（图标化，一键补票）
    if (!unlocked && !hasVisa) {
      const visaBtn = createStorybookCtaPill(
        `领签证 · 抢先试吃 ${country.shortBadge}`,
        innerW - 56,
        64,
        'orange',
        () => {
          AudioManager.playButtonSound();
          void this.handleClaimTempVisa(country);
        },
        { fontSize: 21, leftIcon: createStorybookVideoIcon(0.82) },
      );
      visaBtn.position.set(0, 272);
      body.addChild(visaBtn);
    } else {
      const tickets = getWorldTicketSummary();
      const foot = new PIXI.Container();
      foot.position.set(0, 274);

      const bpTex = TextureCache.get('wf_prop_boarding_pass');
      if (bpTex && bpTex.width > 4) {
        const bp = new PIXI.Sprite(bpTex);
        bp.anchor.set(0.5);
        bp.scale.set(36 / Math.max(bpTex.width, bpTex.height));
        bp.position.set(unlocked && tickets.totalTickets === 0 ? -96 : -62, 0);
        foot.addChild(bp);
      }

      const tipStr = unlocked ? `机票剩余 ${tickets.totalTickets} 张` : '临时签证 · 免票试吃';
      const tip = new PIXI.Text(tipStr, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 18,
        fill: unlocked && tickets.totalTickets === 0 ? 0xc44324 : 0x6b3f1d,
        fontWeight: '900',
      });
      tip.anchor.set(0, 0.5);
      tip.resolution = 2;
      tip.position.set(unlocked && tickets.totalTickets === 0 ? -72 : -38, 0);
      foot.addChild(tip);

      if (unlocked && tickets.totalTickets === 0) {
        const refillBtn = createStorybookCtaPill(
          '+ 补票',
          94,
          40,
          'orange',
          () => {
            AudioManager.playButtonSound();
            this.openTicketRefillModal();
          },
          { fontSize: 16 },
        );
        refillBtn.position.set(96, 0);
        foot.addChild(refillBtn);
      }

      body.addChild(foot);
    }

    this.modalLayer.addChild(shell.root);
  }

  private async handleClaimTempVisa(country: WorldCountryDef): Promise<void> {
    const res = await showGameplayRewardedAd({
      scene: 'world_food_temp_visa',
      extra: { country_id: country.id },
    });
    if (res !== 'completed' && res !== 'unavailable') {
      this.showToast(res === 'skipped' ? '看完视频即可领取临时旅游签证' : '视频暂不可用，请稍后再试');
      return;
    }
    if (res === 'unavailable') {
      recordDailyAdMilestoneView();
    }
    grantTempVisaForCountry(country.id);
    AudioManager.playBadgeUnlockSound();
    this.showToast(`临时签证到手！直飞「${country.name}」抢先试吃 1 局！`);
    this.renderMapPinsAndRoutes();
    this.renderBottomCountryBar();
    void this.launchWorldPot(country.id, 1);
  }

  private async launchWorldPot(countryId: WorldCountryId, stageNumber: 1 | 2 | 3): Promise<void> {
    if (this.launchingPot) return;
    const unlocked = isCountryUnlocked(countryId);
    const usingTempVisa = !unlocked && hasActiveTempVisa(countryId);

    if (!unlocked && !usingTempVisa) {
      this.openCountryDetailModal(getWorldCountryDef(countryId));
      return;
    }

    // 方案 A：进局即扣 1 张机票（未解锁国用临时旅游签证试吃免机票，进局即核销本次签证防无限白嫖重开；局内看视频复活绝不再扣票）
    if (usingTempVisa) {
      consumeTempVisaIfMatching(countryId);
      this.renderMapPinsAndRoutes();
    } else {
      const pass = consumeWorldBoardingPass({ countryId, stageNumber, source: 'world_map' });
      if (!pass.ok) {
        this.openTicketRefillModal({
          promptReason: '机票用完啦！选一种方式补 1 张即可立即开锅',
          pendingLaunch: { countryId, stageNumber },
        });
        return;
      }
      this.refreshTicketHud();
    }

    this.launchingPot = true;
    this.closeModal();
    const country = getWorldCountryDef(countryId);
    this.showToast(`小飞机飞往${country.shortBadge}，准备${country.potTitle}...`, 4000);
    try {
      setPendingWorldPotSession(countryId, stageNumber);
      await RemoteAssetLoader.preloadPaths(getWorldCountryAssetPaths(countryId));
      await SceneManager.prepare('world_pot');
      SceneManager.switchTo('world_pot');
    } catch (err) {
      console.error('[WorldFoodMapScene] launch world_pot failed', err);
      this.showToast('网络开小差了，请稍后再试');
    } finally {
      this.launchingPot = false;
    }
  }

  /** 《环球美食护照》邮戳收藏 + 图标化 3 档里程碑奖励（少字多图、去重复白框） */
  private openPassportOverlay(): void {
    this.closeModal();
    const stamps = getStampedCountryCount();
    const shell = createTallStorybookBoardShell(`美食护照 ${stamps}/${WORLD_FOOD_COUNTRIES.length}`, () => {
      AudioManager.playButtonSound();
      this.closeModal();
    });
    const body = shell.stage;
    const innerW = 504;
    const sealTex = TextureCache.get('wf_prop_wax_seal');
    const starTex = getStorybookModalV2Tex('starLit');
    const ticketTex = TextureCache.get(WF_TICKET_ICON_KEY);
    const cardActiveTex = getStorybookModalV2Tex('cardActive');
    const cardNormalTex = getStorybookModalV2Tex('cardNormal');

    // 1. 5 国邮戳展示墙（去掉 5 个笨重白框，改为手绘圆形邮戳环 + 大号地标图）
    const progList = getCountryProgressList();
    WORLD_FOOD_COUNTRIES.forEach((country, idx) => {
      const prog = progList[idx]!;
      const col = idx < 3 ? idx : idx - 3;
      const row = idx < 3 ? 0 : 1;
      const countInRow = row === 0 ? 3 : 2;
      const cx = (col - (countInRow - 1) / 2) * 162;
      const cy = -202 + row * 124;

      const stampNode = new PIXI.Container();
      stampNode.position.set(cx, cy);

      // 圆形邮戳印记底环（已集章暖金实环，未集章柔和浅棕圈）
      const ring = new PIXI.Graphics();
      ring.beginFill(prog.stamped ? 0xfff3cc : 0xe9dbc0, prog.stamped ? 0.65 : 0.35);
      ring.lineStyle(prog.stamped ? 3 : 2, prog.stamped ? 0xd98a24 : 0xc7ad86, prog.stamped ? 0.95 : 0.7);
      ring.drawCircle(0, -12, 42);
      ring.endFill();
      stampNode.addChild(ring);

      const pinTex = TextureCache.get(`wf_pin_${country.id}`);
      if (pinTex && pinTex.width > 4) {
        const sp = new PIXI.Sprite(pinTex);
        sp.anchor.set(0.5);
        sp.scale.set(74 / Math.max(pinTex.width, pinTex.height));
        sp.position.set(0, -14);
        if (!prog.stamped) {
          sp.alpha = 0.55;
          sp.tint = 0xc9b69c;
        }
        stampNode.addChild(sp);
      }

      if (prog.stamped && sealTex && sealTex.width > 4) {
        const seal = new PIXI.Sprite(sealTex);
        seal.anchor.set(0.5);
        seal.scale.set(34 / Math.max(sealTex.width, sealTex.height));
        seal.position.set(32, -36);
        stampNode.addChild(seal);
      }

      const lbl = new PIXI.Text(
        prog.stamped ? `${country.shortBadge} ✓` : `${country.shortBadge} ${prog.clearedStages}/3`,
        {
          fontFamily: STORYBOOK_FONT_FAMILY,
          fontSize: 16,
          fill: prog.stamped ? 0xb8381d : 0x7a5c3e,
          fontWeight: '900',
        },
      );
      lbl.anchor.set(0.5);
      lbl.resolution = 2;
      lbl.position.set(0, 40);
      stampNode.addChild(lbl);

      body.addChild(stampNode);
    });

    // 2. 集章进度细横条 + 三列并排纯图标里程碑奖励卡（砍掉所有长段文案！）
    const trackY = 26;
    const trackW = innerW - 60;
    const trackG = new PIXI.Graphics();
    trackG.beginFill(0xd8c3a0, 0.72);
    trackG.drawRoundedRect(-trackW / 2, trackY - 5, trackW, 10, 5);
    trackG.endFill();
    if (stamps > 0) {
      const fillW = Math.max(12, Math.round(trackW * Math.min(1, stamps / WORLD_FOOD_COUNTRIES.length)));
      trackG.beginFill(0x4bc45b, 1);
      trackG.drawRoundedRect(-trackW / 2, trackY - 5, fillW, 10, 5);
      trackG.endFill();
    }
    body.addChild(trackG);

    const cardW = 156;
    const cardH = 172;
    const cardY = 132;
    const milestones = getWorldPassportMilestonesView();
    milestones.forEach(({ def, status }, idx) => {
      const cx = (idx - 1) * (cardW + 14);
      const card = new PIXI.Container();
      card.position.set(cx, cardY);

      const bgTex = status === 'claimable' ? cardActiveTex : cardNormalTex;
      if (bgTex) {
        const bg = new PIXI.Sprite(bgTex);
        bg.anchor.set(0.5);
        bg.width = cardW;
        bg.height = cardH;
        if (status === 'claimed') bg.alpha = 0.72;
        card.addChild(bg);
      }

      // 顶部极简档位标（精准落于卡片顶部暖金头带内：1枚 / 3枚 / 5枚）
      const tierTxt = new PIXI.Text(`${def.requiredStamps} 枚邮戳`, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 16,
        fill: status === 'claimable' ? 0xb8480c : 0x6b3f1d,
        fontWeight: '900',
      });
      tierTxt.anchor.set(0.5);
      tierTxt.resolution = 2;
      tierTxt.position.set(0, -68);
      card.addChild(tierTxt);

      // 纯图标奖励行：金币 + 果徽 + 万能券（用真图直给，告别「40币+5果徽」文字堆砌！）
      const items: Array<{ kind: 'coin' | 'star' | 'ticket'; amount: number }> = [];
      if (def.coins > 0) items.push({ kind: 'coin', amount: def.coins });
      if (def.starTokens > 0) items.push({ kind: 'star', amount: def.starTokens });
      if (def.universalTickets > 0) items.push({ kind: 'ticket', amount: def.universalTickets });

      const itemSpacing = items.length >= 3 ? 46 : 64;
      items.forEach((it, iIdx) => {
        const ix = (iIdx - (items.length - 1) / 2) * itemSpacing;
        const iy = -10;
        if (it.kind === 'coin') {
          const ic = createCoinIcon(15);
          ic.position.set(ix, iy);
          card.addChild(ic);
        } else if (it.kind === 'star' && starTex) {
          const ic = new PIXI.Sprite(starTex);
          ic.anchor.set(0.5);
          ic.scale.set(30 / Math.max(starTex.width, starTex.height));
          ic.position.set(ix, iy);
          card.addChild(ic);
        } else if (it.kind === 'ticket' && ticketTex && ticketTex.width > 4) {
          const ic = new PIXI.Sprite(ticketTex);
          ic.anchor.set(0.5);
          ic.scale.set(32 / Math.max(ticketTex.width, ticketTex.height));
          ic.position.set(ix, iy);
          card.addChild(ic);
        }
        const amt = new PIXI.Text(`${it.amount}`, {
          fontFamily: STORYBOOK_FONT_FAMILY,
          fontSize: 15.5,
          fill: 0x5c2f14,
          fontWeight: '900',
        });
        amt.anchor.set(0.5);
        amt.resolution = 2;
        amt.position.set(ix, iy + 24);
        card.addChild(amt);
      });

      if (status === 'claimable') {
        const claimBtn = createStorybookCtaPill(
          '领取',
          104,
          40,
          'green',
          () => {
            AudioManager.playBadgeUnlockSound();
            const res = claimWorldPassportMilestone(def.id);
            if (res.ok) {
              this.coinBar.refresh();
              this.coinBar.bump();
              this.refreshPassportHud();
              this.showToast(res.summaryLabel);
              this.openPassportOverlay();
            }
          },
          { fontSize: 17 },
        );
        claimBtn.position.set(0, 54);
        card.addChild(claimBtn);
      } else {
        const stTxt = new PIXI.Text(
          status === 'claimed' ? '已领取 ✓' : `差 ${Math.max(0, def.requiredStamps - stamps)} 枚`,
          {
            fontFamily: STORYBOOK_FONT_FAMILY,
            fontSize: 15.5,
            fill: status === 'claimed' ? 0x3b8a2f : 0x9b846d,
            fontWeight: '900',
          },
        );
        stTxt.anchor.set(0.5);
        stTxt.resolution = 2;
        stTxt.position.set(0, 54);
        card.addChild(stTxt);
      }

      body.addChild(card);
    });

    // 3. 底部简洁分享 CTA（等比 9-Slice 防变形）
    const shareBtn = createStorybookCtaPill(
      '晒出美食护照',
      292,
      60,
      'orange',
      () => {
        AudioManager.playButtonSound();
        const title =
          stamps > 0
            ? `我的丑萌店长已集齐 ${stamps}/5 枚环球美食护照邮戳！你吃到第几个国家了？`
            : '带丑萌动物店长坐飞机吃遍世界！川渝九宫格/东京关东煮等你开捞';
        if (shareGame({ title, query: 'from=share&entry=world_food_passport' })) {
          this.showToast('美食护照已分享');
        } else {
          this.showToast('请在微信中分享美食护照');
        }
      },
      { fontSize: 21 },
    );
    shareBtn.position.set(0, 314);
    body.addChild(shareBtn);

    this.modalLayer.addChild(shell.root);
  }

  private closeModal(): void {
    this.modalLayer.removeChildren();
  }

  private showToast(msg: string, durationMs = 2000): void {
    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
    this.toastLayer.removeChildren();
    const W = Game.logicWidth;
    const text = new PIXI.Text(msg, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 22,
      fill: 0xfff8e2,
      fontWeight: '900',
      stroke: 0x5c2e12,
      strokeThickness: 6,
      lineJoin: 'round',
    });
    text.anchor.set(0.5);
    text.resolution = 2;
    text.position.set(W / 2, gameTopBarY(Game.safeTop) + 132);
    this.toastLayer.addChild(text);
    this.toastTimer = setTimeout(() => {
      this.toastLayer.removeChildren();
      this.toastTimer = null;
    }, durationMs);
  }
}
