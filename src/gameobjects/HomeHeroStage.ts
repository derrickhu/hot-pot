import * as PIXI from 'pixi.js';
import { AudioManager } from '@/core/AudioManager';
import {
  BOWL_RIM_ASSETS,
  BOWL_SOUP_ASSETS,
  type BowlRimKey,
  type BowlSoupKey,
} from '@/config/bowlSkins';
import {
  DEFAULT_SHOPKEEPER_ID,
  getBearHatCosmeticDef,
  getShopkeeperMascotDef,
  type BearHatSkinId,
  type ShopkeeperMascotDef,
} from '@/config/cosmetics';
import { getBowlLevelIndex } from '@/game/BowlProgress';
import { resolveEffectiveBowlRimKey, resolveEffectiveBowlSoupKey } from '@/game/BowlSkinState';
import {
  getBowlCosmeticStar,
  getEquippedBearHatId,
  getEquippedBearHatStar,
  getEquippedShopkeeperId,
  getEquippedShopkeeperStar,
} from '@/game/CosmeticCollectionState';
import { CosmeticStarAura } from '@/gameobjects/CosmeticStarAura';
import { createBowlSkinPreviewNode } from '@/utils/bowlSkinPreview';
import {
  loadBowlSubpackage,
  loadCatalogAssetsSubpackage,
  loadGachaAssetsSubpackage,
} from '@/utils/loadBowlSubpackage';
import { getStorybookModalV2Tex } from '@/utils/storybookModalBoards';
import { attachStorybookPressScale, STORYBOOK_FONT_FAMILY } from '@/utils/storybookUiKit';
import { TextureCache } from '@/utils/TextureCache';

const FRUIT_BOOK_DIR = 'subpackages/catalog_assets/assets/images/fruit_book';

const HERO_BOWL_FRUITS: ReadonlyArray<{
  key: string;
  path: string;
  nx: number;
  ny: number;
  sizeRatio: number;
  baseRot: number;
  phase: number;
}> = [
  { key: 'home_hero_fruit_strawberry', path: `${FRUIT_BOOK_DIR}/fruit_v5_strawberry_whole.png`, nx: -0.22, ny: -0.14, sizeRatio: 0.225, baseRot: -0.24, phase: 0.0 },
  { key: 'home_hero_fruit_peach', path: `${FRUIT_BOOK_DIR}/fruit_peach_a.png`, nx: 0.01, ny: -0.23, sizeRatio: 0.215, baseRot: 0.06, phase: 1.1 },
  { key: 'home_hero_fruit_lemon', path: `${FRUIT_BOOK_DIR}/fruit_lemon_a.png`, nx: 0.22, ny: -0.13, sizeRatio: 0.215, baseRot: 0.22, phase: 2.2 },
  { key: 'home_hero_fruit_kiwi', path: `${FRUIT_BOOK_DIR}/fruit_kiwi_a.png`, nx: -0.20, ny: 0.16, sizeRatio: 0.215, baseRot: 0.18, phase: 3.3 },
  { key: 'home_hero_fruit_orange', path: `${FRUIT_BOOK_DIR}/fruit_orange_a.png`, nx: 0.20, ny: 0.15, sizeRatio: 0.215, baseRot: -0.16, phase: 4.4 },
  { key: 'home_hero_fruit_blueberry', path: `${FRUIT_BOOK_DIR}/fruit_blueberry_a.png`, nx: 0.00, ny: 0.09, sizeRatio: 0.195, baseRot: -0.05, phase: 5.2 },
];

const SOUP_FALLBACK_COLORS: Record<BowlSoupKey, { base: number; swirl: number; highlight: number }> = {
  milk: { base: 0xfff3dd, swirl: 0xf7e1be, highlight: 0xffffff },
  berry_tomato: { base: 0xffd0d6, swirl: 0xf4a5b2, highlight: 0xfff0f2 },
  matcha: { base: 0xcde8b5, swirl: 0xa4cf82, highlight: 0xebf8dc },
  mango_coconut: { base: 0xffe08a, swirl: 0xf7b944, highlight: 0xfff4cf },
  taro_purple: { base: 0xe3cff5, swirl: 0xc5a3e6, highlight: 0xf6eeff },
  cocoa: { base: 0xd9b394, swirl: 0xb88965, highlight: 0xf0dac8 },
  avocado_yogurt: { base: 0xd8edc1, swirl: 0xb0d689, highlight: 0xf0fae5 },
  pomegranate_soda: { base: 0xffb8c2, swirl: 0xe87b8c, highlight: 0xffe4e8 },
  starry_berry: { base: 0xb9b0e8, swirl: 0x8a7dd4, highlight: 0xe3deff },
  peach_sparkle: { base: 0xffd9cf, swirl: 0xf5a998, highlight: 0xfff2ee },
};

interface FloatingFruitNode {
  sprite: PIXI.Sprite;
  baseX: number;
  baseY: number;
  baseRot: number;
  phase: number;
}

interface SparkleBurstParticle {
  gfx: PIXI.Graphics;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
}

export interface HomeHeroStageCallbacks {
  readonly onOpenWardrobe: () => void;
}

/**
 * 方案 B 旗舰首页「活态果坊主舞台」：
 * - 上层：手绘主厨小熊（带实时呼吸摇摆 + 穿戴玩家真实抽到的皇冠/主厨帽/草帽/贝雷帽 + 点击欢快互动气泡）；
 * - 前景吧台：实时展示玩家装备甜碗 & 汤底的立体鲜果大碗（6 颗真实手绘鲜果在碗中轻柔浮沉 + 点击 Q 弹果冻回弹与果汁星光 + 快捷「换装」直达衣橱）；
 * - 零首屏阻塞：首帧立即可呈现高质感立体瓷碗与实时鲜果，后台静默加载真实 bowl_game 碗/汤贴图后原地无缝热替换。
 */
export class HomeHeroStage extends PIXI.Container {
  private readonly callbacks: HomeHeroStageCallbacks;
  private readonly bearWrap = new PIXI.Container();
  private readonly bearShadow = new PIXI.Graphics();
  private readonly bearStarAura = new CosmeticStarAura();
  private readonly bearSprite = new PIXI.Sprite(PIXI.Texture.EMPTY);
  private readonly bearHatLayer = new PIXI.Container();
  private readonly speechBubble = new PIXI.Container();

  private readonly bowlRoot = new PIXI.Container();
  private readonly bowlHalo = new PIXI.Container();
  private readonly bowlShadow = new PIXI.Graphics();
  private readonly bowlBodyWrap = new PIXI.Container();
  private readonly bowlBaseLayer = new PIXI.Container();
  private readonly bowlFruitsLayer = new PIXI.Container();
  private readonly bowlRimOverlayLayer = new PIXI.Container();
  private readonly bowlStarAura = new CosmeticStarAura();
  private readonly bowlGlintLayer = new PIXI.Graphics();
  private readonly wardrobePill = new PIXI.Container();
  private readonly burstLayer = new PIXI.Container();

  private readonly floatingFruits: FloatingFruitNode[] = [];
  private readonly burstParticles: SparkleBurstParticle[] = [];

  private stageCenterX = 375;
  private bearBottomY = 730;
  private bearDisplayH = 268;
  private bearHatExtraTop = 0;
  private bowlDiameter = 240;
  private clock = 0;
  private bearJumpVel = 0;
  private bearJumpY = 0;
  private bowlSquash = 0;
  private speechTimer = 0;
  private greetingIndex = 0;
  private bowlSkinLoadRequested = false;
  private lastSignature = '';

  constructor(callbacks: HomeHeroStageCallbacks) {
    super();
    this.callbacks = callbacks;

    // 1. 前台萌宠店长（锚定底部中心，稳稳坐落木窗台齐平零悬空；2★/3★星级光效轻盈衬底零遮挡）
    this.bearSprite.anchor.set(0.5, 1);
    this.bearWrap.addChild(this.bearShadow, this.bearStarAura, this.bearSprite, this.bearHatLayer);
    this.bearWrap.eventMode = 'static';
    this.bearWrap.cursor = 'pointer';
    this.bearWrap.on('pointertap', (e: PIXI.FederatedPointerEvent) => {
      e.stopPropagation();
      this.triggerBearTap();
    });
    this.addChild(this.bearWrap);

    // 2. 暖心小熊互动气泡
    this.speechBubble.visible = false;
    this.speechBubble.eventMode = 'none';
    this.addChild(this.speechBubble);

    // 3. 前景活态鲜果大碗（位于橡木吧台中央，小熊双爪正前方）
    this.bowlBodyWrap.addChild(
      this.bowlBaseLayer,
      this.bowlFruitsLayer,
      this.bowlRimOverlayLayer,
      this.bowlStarAura,
      this.bowlGlintLayer,
    );
    this.bowlRoot.addChild(this.bowlHalo, this.bowlShadow, this.bowlBodyWrap);
    this.bowlRoot.eventMode = 'static';
    this.bowlRoot.cursor = 'pointer';
    this.bowlRoot.on('pointertap', (e: PIXI.FederatedPointerEvent) => {
      e.stopPropagation();
      this.triggerBowlTap();
    });
    this.addChild(this.bowlRoot);

    // 4. 碗旁轻巧手绘「换装」小木牌（一键直达图鉴·碗汤换装）
    this.wardrobePill.eventMode = 'static';
    this.wardrobePill.cursor = 'pointer';
    attachStorybookPressScale(this.wardrobePill, 1);
    this.wardrobePill.on('pointertap', (e: PIXI.FederatedPointerEvent) => {
      e.stopPropagation();
      AudioManager.playButtonSound();
      this.callbacks.onOpenWardrobe();
    });
    this.addChild(this.wardrobePill);

    // 5. 交互果汁星光微粒层
    this.burstLayer.eventMode = 'none';
    this.addChild(this.burstLayer);
  }

  /** 预加载轻量化首页主舞台资产（仅走 gacha_assets 与 catalog_assets，不阻塞首屏下载 6MB bowl_game） */
  static async preloadLightweightAssets(): Promise<void> {
    await Promise.all([
      loadGachaAssetsSubpackage(),
      loadCatalogAssetsSubpackage(),
    ]);
    const shopkeeperId = getEquippedShopkeeperId();
    const mascotDef = getShopkeeperMascotDef(shopkeeperId);
    const defaultDef = getShopkeeperMascotDef(DEFAULT_SHOPKEEPER_ID);
    const hatId = getEquippedBearHatId();
    const hatDef = getBearHatCosmeticDef(hatId);
    const jobs: Array<Promise<unknown>> = [
      TextureCache.load(mascotDef.textureKey, mascotDef.imagePath),
      ...HERO_BOWL_FRUITS.map((f) => TextureCache.load(f.key, f.path)),
    ];
    if (mascotDef.id !== defaultDef.id) {
      jobs.push(TextureCache.load(defaultDef.textureKey, defaultDef.imagePath));
    }
    if (hatDef?.imagePath) {
      jobs.push(TextureCache.load(hatDef.textureKey ?? `home_bear_hat_${hatDef.targetKey}`, hatDef.imagePath));
    }
    await Promise.all(jobs).catch(() => {});
  }

  /** 布局主舞台：精确将小熊双爪对齐窗台 y、将鲜果大碗落于吧台中央 */
  layoutStage(centerX: number, bearBottomY: number, bearH: number, bowlY: number, bowlSize: number): void {
    this.stageCenterX = centerX;
    this.bearBottomY = bearBottomY;
    this.bearDisplayH = bearH;
    this.bowlDiameter = bowlSize;

    this.bearWrap.position.set(centerX, bearBottomY);
    this.bowlRoot.position.set(centerX, bowlY);
    this.wardrobePill.position.set(
      Math.round(centerX + bowlSize * 0.50 + 56),
      Math.round(bowlY + bowlSize * 0.25),
    );
    this.burstLayer.position.set(centerX, bowlY);

    this.refreshVisuals(true);
  }

  /** 刷新前台萌宠店长、帽子、实时装备碗汤与鲜果；支持切回首页即时反映玩家新换装扮 */
  refreshVisuals(force = false): void {
    const levelNumber = getBowlLevelIndex() + 1;
    const rimKey = resolveEffectiveBowlRimKey(levelNumber);
    const soupKey = resolveEffectiveBowlSoupKey(levelNumber);
    const shopkeeperId = getEquippedShopkeeperId();
    const mascotDef = getShopkeeperMascotDef(shopkeeperId);
    const hatId = getEquippedBearHatId();

    const rimTexKey = `home_bowl_rim_${rimKey}`;
    const soupTexKey = `home_bowl_soup_${soupKey}`;
    const rimTex = TextureCache.get(rimTexKey) ?? TextureCache.get(`catalog_rim_${rimKey}`);
    const soupTex = TextureCache.get(soupTexKey) ?? TextureCache.get(`catalog_soup_${soupKey}`);
    const mascotTex =
      TextureCache.get(mascotDef.textureKey)
      ?? TextureCache.get(`catalog_shopkeeper_${mascotDef.id}`);
    const hatDef = getBearHatCosmeticDef(hatId);
    const hatTexKey = hatDef ? (hatDef.textureKey ?? `home_bear_hat_${hatDef.targetKey}`) : '';
    const hatTex = hatTexKey ? TextureCache.get(hatTexKey) : null;

    const mascotStar = Math.max(getEquippedShopkeeperStar(), getEquippedBearHatStar());
    const bowlStar = getBowlCosmeticStar(rimKey, soupKey);

    const sig = [
      this.bearDisplayH,
      this.bowlDiameter,
      shopkeeperId,
      rimKey,
      soupKey,
      hatId ?? 'none',
      mascotStar,
      bowlStar,
      mascotTex ? 1 : 0,
      hatTex ? 1 : 0,
      rimTex ? 1 : 0,
      soupTex ? 1 : 0,
    ].join('|');

    if (!force && sig === this.lastSignature) {
      return;
    }
    this.lastSignature = sig;

    this.rebuildBear(mascotDef, mascotTex, hatId, hatTex, mascotStar);
    this.rebuildBowl(rimKey, soupKey, rimTex, soupTex, bowlStar);
    this.rebuildWardrobePill();

    // 若玩家刚抽中/切换新前台动物店长且贴图尚未载入，异步补载后原地无闪热替换
    if (!mascotTex) {
      void loadGachaAssetsSubpackage()
        .then(() => TextureCache.load(mascotDef.textureKey, mascotDef.imagePath))
        .then((tex) => {
          if (tex && !this.destroyed) {
            this.refreshVisuals(true);
          }
        })
        .catch(() => {});
    }

    // 若玩家装备了新帽子且贴图尚未载入，异步补载后自动重绘
    if (hatDef?.imagePath && !hatTex) {
      const hatPath = hatDef.imagePath;
      void loadGachaAssetsSubpackage()
        .then(() => TextureCache.load(hatTexKey, hatPath))
        .then((tex) => {
          if (tex && !this.destroyed) {
            this.refreshVisuals(true);
          }
        })
        .catch(() => {});
    }

    // 后台静默预载当前装备的真实碗沿/汤底贴图，就绪后无缝热替换
    if ((!rimTex || !soupTex) && !this.bowlSkinLoadRequested) {
      this.bowlSkinLoadRequested = true;
      void loadBowlSubpackage()
        .then(() =>
          Promise.all([
            TextureCache.load(rimTexKey, BOWL_RIM_ASSETS[rimKey]),
            TextureCache.load(soupTexKey, BOWL_SOUP_ASSETS[soupKey]),
          ]),
        )
        .then(([loadedRim, loadedSoup]) => {
          this.bowlSkinLoadRequested = false;
          if ((loadedRim || loadedSoup) && !this.destroyed) {
            this.refreshVisuals(true);
          }
        })
        .catch(() => {
          this.bowlSkinLoadRequested = false;
        });
    }
  }

  private rebuildBear(
    mascotDef: ShopkeeperMascotDef,
    bearTex: PIXI.Texture | null | undefined,
    hatId: BearHatSkinId | null,
    hatTex: PIXI.Texture | null | undefined,
    mascotStar: number,
  ): void {
    const h = Math.round(this.bearDisplayH * mascotDef.displayHeightMul);
    let w = Math.round(h * 0.85);
    if (bearTex && bearTex !== PIXI.Texture.EMPTY && bearTex.height > 4) {
      const sc = h / bearTex.height;
      this.bearSprite.texture = bearTex;
      this.bearSprite.scale.set(sc);
      this.bearSprite.visible = true;
      w = Math.round(bearTex.width * sc);
    } else {
      this.bearSprite.visible = false;
    }
    this.bearWrap.hitArea = new PIXI.Rectangle(-w * 0.5, -h, w, h);
    this.bearShadow.clear();
    this.bearShadow.beginFill(0x5c3012, 0.20);
    this.bearShadow.drawEllipse(0, -6, w * 0.42, 11);
    this.bearShadow.endFill();

    // 实时头饰挂载（支持侧脸卡皮巴拉、右偏头鹈鹕、两眼间呆呆蛙、歪脖长颈鹿、大方脸藏狐的精准贴合！）
    this.clearContainer(this.bearHatLayer);
    this.bearHatExtraTop = 0;
    if (hatId && hatTex && hatTex !== PIXI.Texture.EMPTY && hatTex.width > 4) {
      const hatSp = new PIXI.Sprite(hatTex);
      hatSp.anchor.set(0.5, 0.72);
      const baseWidthRatio = hatId === 'bear_straw_hat'
        ? 0.74
        : hatId === 'bear_chef_hat'
          ? 0.56
          : hatId === 'bear_beret'
            ? 0.58
            : 0.52; // bear_fruit_crown
      const targetW = w * baseWidthRatio * mascotDef.hatWidthMul;
      const sc = targetW / hatTex.width;
      hatSp.scale.set(sc);
      const yRatio = mascotDef.hatYRatioByHat[hatId] ?? -0.875;
      const hatX = Math.round(w * mascotDef.hatXRatio + (hatId === 'bear_beret' ? -w * 0.025 : 0));
      const hatY = Math.round(h * yRatio);
      hatSp.position.set(hatX, hatY);
      hatSp.rotation = mascotDef.hatRotOffset + (hatId === 'bear_beret' ? -0.09 : 0);
      this.bearHatLayer.addChild(hatSp);

      const hatTopRelBear = hatY - Math.round(hatTex.height * sc * 0.72);
      this.bearHatExtraTop = Math.max(0, -hatTopRelBear - h);
    }

    // 2★ 微光星点 / 3★ 流金典藏光晕（零每帧分配、不遮挡五官）
    this.bearStarAura.configure({
      mode: 'mascot',
      star: mascotStar,
      width: w,
      height: h,
      centerY: -h * 0.5,
    });

    // 气泡永远悬浮于店长头顶/帽顶之上的晴空区域（预留跳跃峰值余量），绝不遮挡耳朵、高帽或招牌 Logo
    const bubbleY = Math.max(
      352,
      this.bearBottomY - h - this.bearHatExtraTop - (this.bearHatExtraTop > 0 ? 36 : 50),
    );
    this.speechBubble.position.set(this.stageCenterX, bubbleY);
  }

  private rebuildBowl(
    rimKey: BowlRimKey,
    soupKey: BowlSoupKey,
    rimTex: PIXI.Texture | null | undefined,
    soupTex: PIXI.Texture | null | undefined,
    bowlStar: number,
  ): void {
    const size = this.bowlDiameter;
    const r = size * 0.5;
    this.bowlRoot.hitArea = new PIXI.Circle(0, 0, r + 14);

    // 1. 暖阳水彩背光光轮（柔光慢转）
    this.clearContainer(this.bowlHalo);
    const raysTex = getStorybookModalV2Tex('stageRaysGold');
    if (raysTex) {
      const rsp = new PIXI.Sprite(raysTex);
      rsp.anchor.set(0.5);
      rsp.width = size * 1.56;
      rsp.height = size * 1.56;
      rsp.alpha = 0.34;
      rsp.blendMode = PIXI.BLEND_MODES.ADD;
      this.bowlHalo.addChild(rsp);
    }

    // 2. 橡木台面真实接地接触影（AO）
    this.bowlShadow.clear();
    this.bowlShadow.beginFill(0x4a2208, 0.24);
    this.bowlShadow.drawEllipse(0, r * 0.16, r * 1.04, r * 0.92);
    this.bowlShadow.endFill();
    this.bowlShadow.beginFill(0x4a2208, 0.12);
    this.bowlShadow.drawEllipse(0, r * 0.22, r * 1.12, r * 0.98);
    this.bowlShadow.endFill();

    // 3. 瓷碗底层 + 汤底
    this.clearContainer(this.bowlBaseLayer);
    this.clearContainer(this.bowlRimOverlayLayer);
    if (rimTex && rimTex !== PIXI.Texture.EMPTY && rimTex.width > 4) {
      // 完整立体瓷碗底 + 玩家真实汤底 + 顶层真实碗沿（让鲜果真实浸在碗内！）
      const bodyNode = createBowlSkinPreviewNode('rim', null, size, rimKey);
      this.bowlBaseLayer.addChild(bodyNode);

      if (soupTex && soupTex !== PIXI.Texture.EMPTY && soupTex.width > 4) {
        const soupSp = new PIXI.Sprite(soupTex);
        soupSp.anchor.set(0.5);
        const soupSz = size * 0.80;
        soupSp.scale.set(soupSz / Math.max(soupTex.width, soupTex.height));
        const mask = new PIXI.Graphics();
        mask.beginFill(0xffffff);
        mask.drawCircle(0, 0, soupSz * 0.49);
        mask.endFill();
        soupSp.mask = mask;
        this.bowlBaseLayer.addChild(mask, soupSp);
      } else {
        this.drawStyledSoupFallback(this.bowlBaseLayer, size * 0.39, soupKey);
      }

      const rimSp = new PIXI.Sprite(rimTex);
      rimSp.anchor.set(0.5);
      rimSp.scale.set(size / Math.max(rimTex.width, rimTex.height));
      this.bowlRimOverlayLayer.addChild(rimSp);
    } else {
      // 首帧即时手绘立体奶瓷碗（带暖棕粗墨线瓷碗沿）+ 玩家真实汤底色（零空白闪烁）
      const preview = createBowlSkinPreviewNode('soup', null, size, rimKey);
      this.bowlBaseLayer.addChild(preview);
      this.drawStyledSoupFallback(this.bowlBaseLayer, size * 0.40, soupKey);
    }

    // 4. 碗内 6 颗饱满手绘鲜果（带柔和汤面漂浮投影，留出汤底涡纹透亮呼吸感）
    this.clearContainer(this.bowlFruitsLayer);
    this.floatingFruits.length = 0;
    for (const def of HERO_BOWL_FRUITS) {
      const tex = TextureCache.get(def.key);
      if (!tex || tex === PIXI.Texture.EMPTY || tex.width <= 4) continue;
      const targetSz = size * def.sizeRatio;
      const bx = Math.round(def.nx * size);
      const by = Math.round(def.ny * size);
      const shadow = new PIXI.Graphics();
      shadow.beginFill(0x5c2b10, 0.16);
      shadow.drawEllipse(bx + 1, by + targetSz * 0.34, targetSz * 0.36, targetSz * 0.18);
      shadow.endFill();
      this.bowlFruitsLayer.addChild(shadow);

      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5);
      sp.scale.set(targetSz / Math.max(tex.width, tex.height));
      sp.position.set(bx, by);
      sp.rotation = def.baseRot;
      this.bowlFruitsLayer.addChild(sp);
      this.floatingFruits.push({
        sprite: sp,
        baseX: bx,
        baseY: by,
        baseRot: def.baseRot,
        phase: def.phase,
      });
    }

    // 5. 保持手绘果汤原始水润光泽，不额外叠加程序绘制白线弧；仅 2★/3★ 典藏碗沿外缘点缀星辉
    this.bowlGlintLayer.clear();
    this.bowlStarAura.configure({
      mode: 'bowl',
      star: bowlStar,
      width: size,
      height: size,
      centerY: 0,
    });
  }

  private drawStyledSoupFallback(parent: PIXI.Container, radius: number, soupKey: BowlSoupKey): void {
    const pal = SOUP_FALLBACK_COLORS[soupKey] ?? SOUP_FALLBACK_COLORS.milk;
    const g = new PIXI.Graphics();
    g.beginFill(pal.base, 0.96);
    g.drawCircle(0, 0, radius);
    g.endFill();
    g.lineStyle(5, pal.swirl, 0.52);
    g.arc(0, 0, radius * 0.68, -0.4, 2.2);
    g.lineStyle(4, pal.highlight, 0.45);
    g.arc(0, 0, radius * 0.44, 2.4, 4.9);
    parent.addChild(g);
  }

  private rebuildWardrobePill(): void {
    this.clearContainer(this.wardrobePill);
    const w = 104;
    const h = 40;
    const shadow = new PIXI.Graphics();
    shadow.beginFill(0x4a2208, 0.22);
    shadow.drawRoundedRect(-w / 2 + 1, -h / 2 + 3, w, h, h / 2);
    shadow.endFill();
    this.wardrobePill.addChild(shadow);

    const tex = getStorybookModalV2Tex('tabInactive');
    if (tex) {
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5);
      sp.width = w;
      sp.height = h;
      this.wardrobePill.addChild(sp);
    } else {
      const g = new PIXI.Graphics();
      g.beginFill(0xfff5de, 0.98);
      g.lineStyle(2.5, 0x6b3a16, 1);
      g.drawRoundedRect(-w / 2, -h / 2, w, h, h / 2);
      g.endFill();
      this.wardrobePill.addChild(g);
    }

    const sheen = new PIXI.Graphics();
    sheen.beginFill(0xffffff, 0.34);
    sheen.drawRoundedRect(-w / 2 + 12, -h / 2 + 4, w - 24, 6, 3);
    sheen.endFill();
    this.wardrobePill.addChild(sheen);

    const lbl = new PIXI.Text('换装 ✦', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 17,
      fill: 0x663310,
      fontWeight: '900',
    });
    lbl.anchor.set(0.5);
    lbl.resolution = 2;
    lbl.position.set(0, -0.5);
    this.wardrobePill.addChild(lbl);
    this.wardrobePill.hitArea = new PIXI.Rectangle(-w / 2 - 8, -h / 2 - 8, w + 16, h + 16);
  }

  private triggerBearTap(): void {
    AudioManager.playPetBoopSound();
    this.bearJumpVel = -148;
    this.spawnSparkles(0, -this.bearDisplayH * 0.65, 8);
    const mascotDef = getShopkeeperMascotDef(getEquippedShopkeeperId());
    const hasHat = Boolean(getEquippedBearHatId());
    const pool = hasHat ? mascotDef.greetingsWithHat : mascotDef.greetingsDefault;
    const msg = pool[this.greetingIndex % pool.length]!;
    this.greetingIndex += 1;
    this.showSpeechBubble(msg);
  }

  private triggerBowlTap(): void {
    AudioManager.playScoopSound();
    this.bowlSquash = 1;
    this.spawnSparkles(0, 0, 10);
  }

  private showSpeechBubble(text: string): void {
    this.clearContainer(this.speechBubble);
    const lbl = new PIXI.Text(text, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 17,
      fill: 0x5c2b10,
      fontWeight: '900',
    });
    lbl.anchor.set(0.5);
    lbl.resolution = 2;
    const bw = Math.ceil(lbl.width + 32);
    const bh = 38;
    const g = new PIXI.Graphics();
    g.beginFill(0x4a240e, 0.18);
    g.drawRoundedRect(-bw / 2 + 2, -bh / 2 + 3, bw, bh, bh / 2);
    g.endFill();
    g.beginFill(0xfffaf0, 0.98);
    g.lineStyle(2.8, 0x6b3a16, 1);
    g.drawRoundedRect(-bw / 2, -bh / 2, bw, bh, bh / 2);
    g.endFill();
    // 指向小熊的小气泡三角尾
    g.lineStyle(0);
    g.beginFill(0xfffaf0, 0.98);
    g.drawPolygon([-7, bh / 2 - 2, 7, bh / 2 - 2, 0, bh / 2 + 8]);
    g.endFill();
    this.speechBubble.addChild(g, lbl);
    this.speechBubble.visible = true;
    this.speechBubble.alpha = 1;
    this.speechBubble.scale.set(0.85);
    this.speechTimer = 2.3;
  }

  private spawnSparkles(ox: number, oy: number, count: number): void {
    const colors = [0xffe45c, 0xff9b54, 0xfff8df, 0x8be26b];
    for (let i = 0; i < count; i += 1) {
      const g = new PIXI.Graphics();
      const r = 4 + Math.random() * 4.5;
      g.beginFill(colors[i % colors.length]!, 0.95);
      g.drawPolygon([0, -r * 1.4, r * 0.5, -r * 0.4, r * 1.3, 0, r * 0.5, r * 0.4, 0, r * 1.4, -r * 0.5, r * 0.4, -r * 1.3, 0, -r * 0.5, -r * 0.4]);
      g.endFill();
      g.position.set(ox + (Math.random() - 0.5) * 32, oy + (Math.random() - 0.5) * 20);
      this.burstLayer.addChild(g);
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const spd = 65 + Math.random() * 85;
      this.burstParticles.push({
        gfx: g,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd - 36,
        life: 0,
        maxLife: 0.48 + Math.random() * 0.22,
      });
    }
  }

  update(dt: number): void {
    const safeDt = Math.min(0.05, Math.max(0.001, dt));
    this.clock += safeDt;

    // 1. 小熊软萌呼吸 + 点击欢快弹跳
    if (this.bearJumpY < 0 || this.bearJumpVel !== 0) {
      this.bearJumpVel += 780 * safeDt;
      this.bearJumpY += this.bearJumpVel * safeDt;
      if (this.bearJumpY >= 0) {
        this.bearJumpY = 0;
        this.bearJumpVel = 0;
      }
    }
    const breath = Math.sin(this.clock * 2.3);
    const jumpStretch = this.bearJumpY < 0 ? 0.04 : 0;
    this.bearWrap.scale.set(1 - breath * 0.012 - jumpStretch * 0.5, 1 + breath * 0.022 + jumpStretch);
    this.bearWrap.rotation = Math.sin(this.clock * 1.25) * 0.018;
    this.bearWrap.pivot.y = -this.bearJumpY;
    this.bearStarAura.update(safeDt);
    this.bowlStarAura.update(safeDt);

    // 2. 气泡柔和弹出与渐隐
    if (this.speechTimer > 0) {
      this.speechTimer -= safeDt;
      const s = this.speechBubble.scale.x + (1 - this.speechBubble.scale.x) * Math.min(1, safeDt * 14);
      this.speechBubble.scale.set(s);
      if (this.speechTimer < 0.35) {
        this.speechBubble.alpha = Math.max(0, this.speechTimer / 0.35);
      }
      if (this.speechTimer <= 0) {
        this.speechBubble.visible = false;
      }
    }

    // 3. 大果碗背光缓慢旋转 + 点击果冻回弹 + 碗内鲜果水波轻晃
    this.bowlHalo.rotation += safeDt * 0.14;
    if (this.bowlSquash > 0.001) {
      this.bowlSquash = Math.max(0, this.bowlSquash - safeDt * 3.2);
      const osc = Math.sin(this.bowlSquash * Math.PI * 2.5) * this.bowlSquash;
      this.bowlBodyWrap.scale.set(1 + osc * 0.085, 1 - osc * 0.07);
    } else {
      const idleBowl = Math.sin(this.clock * 1.8) * 0.008;
      this.bowlBodyWrap.scale.set(1 + idleBowl, 1 - idleBowl * 0.6);
    }
    // 保持果碗静雅自然，不再旋转程序白线弧

    const hopLift = this.bowlSquash * 10;
    for (const f of this.floatingFruits) {
      f.sprite.x = f.baseX + Math.sin(this.clock * 1.35 + f.phase) * 2.2;
      f.sprite.y = f.baseY + Math.sin(this.clock * 2.15 + f.phase) * 3.0 - hopLift;
      f.sprite.rotation = f.baseRot + Math.sin(this.clock * 1.5 + f.phase) * 0.06;
    }

    // 4. 交互果汁星光微粒更新
    for (let i = this.burstParticles.length - 1; i >= 0; i -= 1) {
      const p = this.burstParticles[i]!;
      p.life += safeDt;
      if (p.life >= p.maxLife) {
        if (p.gfx.parent) p.gfx.parent.removeChild(p.gfx);
        p.gfx.destroy();
        this.burstParticles.splice(i, 1);
        continue;
      }
      p.vy += 220 * safeDt;
      p.gfx.x += p.vx * safeDt;
      p.gfx.y += p.vy * safeDt;
      p.gfx.rotation += safeDt * 5;
      p.gfx.alpha = 1 - p.life / p.maxLife;
    }
  }

  private clearContainer(target: PIXI.Container): void {
    const kids = target.removeChildren();
    for (const c of kids) {
      if (!c.destroyed) {
        c.destroy({ children: true });
      }
    }
  }
}
