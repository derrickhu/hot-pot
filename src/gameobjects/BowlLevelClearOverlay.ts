import * as PIXI from 'pixi.js';
import { AudioManager } from '@/core/AudioManager';
import { Game } from '@/core/Game';
import type { BowlClearCoinRewardBreakdown } from '@/config/economy';
import {
  DEFAULT_SHOPKEEPER_ID,
  getBearHatCosmeticDef,
  getShopkeeperMascotDef,
} from '@/config/cosmetics';
import { FRUIT_MAP, type FruitId } from '@/config/fruits';
import type { BowlSkinUnlock } from '@/config/bowlSkins';
import { BOWL_IMAGES_ROOT } from '@/config/bowlAssets';
import { getEquippedBearHatId, getEquippedShopkeeperId } from '@/game/CosmeticCollectionState';
import { createCoinIcon } from '@/gameobjects/CoinBar';
import { createStorybookVideoIcon } from '@/gameobjects/FruitSliceModals';
import { createBowlSkinPreviewNode } from '@/utils/bowlSkinPreview';
import { loadGachaAssetsSubpackage } from '@/utils/loadBowlSubpackage';
import {
  createFullBleedDim,
  createStorybookCtaPill,
  createStorybookRibbonBadge,
  getStorybookModalV2Tex,
  preloadStorybookModalBoardsV2,
} from '@/utils/storybookModalBoards';
import { attachStorybookPressScale, createSoftWarmAuraSprite, STORYBOOK_FONT_FAMILY } from '@/utils/storybookUiKit';
import { TextureCache } from '@/utils/TextureCache';

export interface BowlMasterClearInfo {
  readonly clearedStage: number;
  readonly clearedAffixName: string;
  readonly affixBonusCoins: number;
  readonly nextStage: number;
  readonly nextAffixName: string;
  readonly nextAffixDesc: string;
}

export interface BowlLevelClearPassRate {
  pass_rate: number;
  start_users: number;
  clear_users: number;
}

export interface BowlClearTripleRewardOffer {
  /** 3 倍后的总展示金币数（基础 1× + 额外 2×） */
  readonly totalCoinsDisplay: number;
  /** 看广告额外赠送的星光果徽数 */
  readonly bonusStarTokens: number;
  /** 观看广告并发放额外 2× 金币 + 果徽；成功返回 true */
  readonly onWatchTriple: () => Promise<boolean>;
}

export interface BowlLevelClearOverlayOptions {
  newFruitIds: FruitId[];
  newSkinUnlocks?: BowlSkinUnlock[];
  coinReward?: BowlClearCoinRewardBreakdown | null;
  passRate?: BowlLevelClearPassRate | null;
  masterClearInfo?: BowlMasterClearInfo | null;
  /** 本局刚刚通关的常规关卡编号（用于顶部荣誉标题「第 X 关通关！」） */
  clearedLevelNumber?: number;
  /** 当前连胜数（>=2 时展示火焰连胜荣誉标签） */
  clearStreak?: number;
  /** 是否已是最后一关（文案区分「下一关」） */
  isLastLevel: boolean;
  /** 全部关卡已通关：显示全清庆典横幅，同时支持直接开启大师巡回赛 */
  isAllClear?: boolean;
  /** 看广告 3 倍赏金 + 星光果徽主焦方案（L2+ 与大师赛展示，L1 新手零打扰） */
  tripleRewardOffer?: BowlClearTripleRewardOffer | null;
  /** 观影豪礼轻量无框联动提示（≤ 18 字） */
  adMilestoneHint?: string | null;
  onHome: () => void;
  onNextLevel: () => void;
  onShare: () => void;
}

// 兼容既有 BowlScene 预加载与导出契约（不再依赖旧版滴蜜黄框做主视觉）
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

interface ConfettiPiece {
  gfx: PIXI.Graphics;
  vx: number;
  vy: number;
  rotSpeed: number;
  swayPhase: number;
  life: number;
  maxLife: number;
}

interface PopItemAnim {
  node: PIXI.Container;
  delay: number;
  targetScale: number;
}

const CONFETTI_PALETTE = [0xff5e78, 0xffd23f, 0x5bd464, 0x4db5ff, 0xff9442, 0xd478ff, 0xfff6d4];

function backOutEase(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const x = Math.max(0, Math.min(1, t));
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

/**
 * 旗舰版「过关庆典与新解锁展台」弹窗：
 * - 彻底替换旧版廉价滴蜜黄框与杂乱通关率小框，统一全游暖木鲜果绘本画风（daily_board_bg_v2.png）；
 * - 顶部旋转金光圣芒 + 当前营业萌宠店长欢呼探头 + 3颗金星依序弹跳 + 五彩彩带漫天喷发，拉满过关成就感；
 * - 对称居中瓷盘奖章展台展示新解锁水果/碗汤（绝不留 3+1 孤零零空格），附带金币滚动跳字与主次分明的翡翠绿「下一关 ▸」按钮。
 */
export class BowlLevelClearOverlay extends PIXI.Container {
  private readonly screenW: number;
  private readonly screenH: number;

  private readonly maskGfx: PIXI.Graphics;
  private readonly raysRoot = new PIXI.Container();
  private readonly confettiLayer = new PIXI.Container();
  private readonly stageRoot = new PIXI.Container();
  private readonly mascotLayer = new PIXI.Container();
  private readonly boardLayer = new PIXI.Container();
  private readonly headerLayer = new PIXI.Container();
  private readonly contentLayer = new PIXI.Container();
  private readonly footerLayer = new PIXI.Container();

  private readonly confettiPieces: ConfettiPiece[] = [];
  private readonly popAnims: PopItemAnim[] = [];
  private starNodes: PIXI.Container[] = [];
  private coinValueText: PIXI.Text | null = null;
  private coinTargetAmount = 0;

  private elapsed = 0;
  private tickerAttached = false;
  private mascotBaseY = 0;
  private activeOptions: BowlLevelClearOverlayOptions | null = null;
  private tripleClaimed = false;
  private tripleBusy = false;
  private tripleHeroWrap: PIXI.Container | null = null;

  private onHome: () => void = () => {};
  private onNextLevel: () => void = () => {};
  private onShare: () => void = () => {};

  constructor(w: number, h: number) {
    super();
    this.screenW = w;
    this.screenH = h;
    this.visible = false;
    this.eventMode = 'static';

    this.maskGfx = createFullBleedDim(0.68, 0x1e1008, () => {});
    this.addChild(this.maskGfx);

    this.raysRoot.eventMode = 'none';
    this.confettiLayer.eventMode = 'none';
    this.stageRoot.addChild(this.mascotLayer, this.boardLayer, this.headerLayer, this.contentLayer, this.footerLayer);
    this.addChild(this.raysRoot, this.stageRoot, this.confettiLayer);

    void preloadStorybookModalBoardsV2();
  }

  /** 保持与 BowlScene 旧调用点 100% 兼容 */
  setSkinTextures(
    _panelTex?: PIXI.Texture | null,
    _nextTex?: PIXI.Texture | null,
    _sideActionTex?: PIXI.Texture | null,
    _homeWideTex?: PIXI.Texture | null,
    _allClearTitleTex?: PIXI.Texture | null,
    _allClearShareBtnTex?: PIXI.Texture | null,
  ): void {
    // 旗舰庆典面板统一使用 storybookModalBoardsV2（dailyBoard / ribbonV3 / starLit / ctaGreen 等）
  }

  show(options: BowlLevelClearOverlayOptions): void {
    this.activeOptions = options;
    this.onHome = options.onHome;
    this.onNextLevel = options.onNextLevel;
    this.onShare = options.onShare;
    this.tripleClaimed = false;
    this.tripleBusy = false;
    this.tripleHeroWrap = null;

    this.visible = true;
    this.elapsed = 0;
    this.rebuildVisuals(options);
    this.spawnCelebrationConfetti();
    this.attachTicker();

    // 若模态图集或当前店长贴图尚未完全就绪，后台加载完毕后原地无闪刷新
    void this.ensureCelebrationAssetsReady(options);
  }

  hide(): void {
    this.visible = false;
    this.activeOptions = null;
    this.detachTicker();
    this.clearConfetti();
  }

  /** 供自动化验收脚本快进庆典入场动画至稳定呈现态 */
  fastForwardEntrance(sec = 0.85): void {
    const steps = Math.max(1, Math.round(sec / (1 / 60)));
    for (let i = 0; i < steps; i += 1) {
      this.stepAnimation(1 / 60);
    }
  }

  private async ensureCelebrationAssetsReady(options: BowlLevelClearOverlayOptions): Promise<void> {
    const shopkeeperId = getEquippedShopkeeperId();
    const mascotDef = getShopkeeperMascotDef(shopkeeperId);
    const defaultDef = getShopkeeperMascotDef(DEFAULT_SHOPKEEPER_ID);
    const hatId = getEquippedBearHatId();
    const hatDef = getBearHatCosmeticDef(hatId);

    const needModal = !getStorybookModalV2Tex('dailyBoard') || !getStorybookModalV2Tex('ctaGreen');
    const needMascot = !TextureCache.get(mascotDef.textureKey);
    const hatKey = hatDef?.textureKey ?? (hatDef ? `home_bear_hat_${hatDef.targetKey}` : '');
    const needHat = Boolean(hatDef?.imagePath && hatKey && !TextureCache.get(hatKey));

    const needFruitJobs: Array<Promise<unknown>> = [];
    for (const fid of options.newFruitIds) {
      if (!TextureCache.get(fid)) {
        const cfg = FRUIT_MAP[fid];
        if (cfg?.asset) {
          needFruitJobs.push(TextureCache.load(fid, cfg.asset));
        }
      }
    }

    if (!needModal && !needMascot && !needHat && needFruitJobs.length === 0) return;

    await Promise.all([
      preloadStorybookModalBoardsV2(),
      loadGachaAssetsSubpackage(),
      ...needFruitJobs,
    ]).catch(() => {});

    const jobs: Array<Promise<unknown>> = [];
    if (needMascot) {
      jobs.push(TextureCache.load(mascotDef.textureKey, mascotDef.imagePath));
      if (mascotDef.id !== defaultDef.id) {
        jobs.push(TextureCache.load(defaultDef.textureKey, defaultDef.imagePath));
      }
    }
    if (needHat && hatDef?.imagePath && hatKey) {
      jobs.push(TextureCache.load(hatKey, hatDef.imagePath));
    }
    await Promise.all(jobs).catch(() => {});

    if (this.visible && this.activeOptions === options && !this.destroyed) {
      this.rebuildVisuals(options, true);
    }
  }

  private rebuildVisuals(options: BowlLevelClearOverlayOptions, skipResetAnim = false): void {
    this.clearChildren(this.raysRoot);
    this.clearChildren(this.mascotLayer);
    this.clearChildren(this.boardLayer);
    this.clearChildren(this.headerLayer);
    this.clearChildren(this.contentLayer);
    this.clearChildren(this.footerLayer);
    this.popAnims.length = 0;
    this.starNodes = [];
    this.coinValueText = null;
    this.coinTargetAmount = 0;
    this.tripleHeroWrap = null;

    const W = this.screenW;
    const H = this.screenH;
    const isCompact = H < 1420;
    const isAllClear = Boolean(options.isAllClear);
    const masterInfo = options.masterClearInfo ?? null;
    const newFruits = isAllClear ? [] : options.newFruitIds;
    const newSkins = isAllClear ? [] : (options.newSkinUnlocks ?? []);
    const unlockCount = newFruits.length + newSkins.length;
    const coinReward = (options.coinReward?.totalCoins ?? 0) > 0 ? options.coinReward! : null;
    const streak = options.clearStreak ?? 0;
    const hasTripleOffer = Boolean(options.tripleRewardOffer && !isAllClear);

    // 1. 面板尺寸计算：根据内容精巧自适应，杜绝空洞大白板
    const boardW = Math.min(620, Math.round(W * 0.88));
    let contentH = 140;
    if (isAllClear) {
      contentH = 228;
    } else if (unlockCount > 0) {
      const rows = unlockCount <= 3 ? 1 : 2;
      const rowH = unlockCount === 1
        ? (hasTripleOffer ? 156 : 186)
        : unlockCount <= 3
          ? (hasTripleOffer ? 142 : 168)
          : (hasTripleOffer ? 124 : 154);
      contentH = 38 + rows * rowH + (rows > 1 ? 8 : 0);
    } else if (masterInfo) {
      contentH = hasTripleOffer ? 146 : 166;
    } else {
      contentH = hasTripleOffer ? 82 : 104;
    }

    const coinBandH = coinReward ? 72 : 0;
    const streakBandH = streak >= 2 && !isAllClear ? 32 : 0;
    const topBandH = 100;
    const footerBandH = isAllClear
      ? 164
      : hasTripleOffer
        ? (this.tripleClaimed ? 168 : (options.adMilestoneHint ? 214 : 196))
        : 112;
    const boardH = Math.min(
      Math.round(H * (isCompact ? 0.82 : 0.77)),
      Math.max(460, topBandH + streakBandH + coinBandH + contentH + footerBandH),
    );
    const centerX = Math.round(W / 2);
    const centerY = Math.round(H * (isCompact ? 0.535 : 0.525));

    this.stageRoot.position.set(centerX, centerY);
    if (!skipResetAnim) {
      this.stageRoot.scale.set(0.76);
      this.stageRoot.alpha = 0;
    } else {
      this.stageRoot.scale.set(1);
      this.stageRoot.alpha = 1;
    }

    // 2. 背后旋转金色庆典圣芒（营造顶级的通关荣耀氛围）
    this.raysRoot.position.set(centerX, centerY - boardH * 0.34);
    const raysTex = getStorybookModalV2Tex('stageRaysGold');
    if (raysTex) {
      const sp = new PIXI.Sprite(raysTex);
      sp.anchor.set(0.5);
      sp.scale.set((boardW * 1.48) / Math.max(raysTex.width, raysTex.height));
      sp.blendMode = PIXI.BLEND_MODES.ADD;
      sp.tint = 0xffe484;
      sp.alpha = 0.42;
      this.raysRoot.addChild(sp);
    }
    const softGlow = createSoftWarmAuraSprite(Math.round(boardW * 0.92), 0xffe17a, 0.55);
    this.raysRoot.addChild(softGlow);

    // 3. 顶部欢呼探头的当前营业萌宠店长（戴着玩家真实装备的帽子，和你一起庆祝过关！）
    this.mascotBaseY = Math.round(-boardH / 2 + 12);
    this.mountCheeringMascot(this.mascotBaseY, isCompact);

    // 4. 统一手绘暖木鲜果主面板（daily_board_bg_v2.png）
    const boardTex = getStorybookModalV2Tex('dailyBoard');
    if (boardTex) {
      const sp = new PIXI.Sprite(boardTex);
      sp.anchor.set(0.5);
      sp.width = boardW;
      sp.height = boardH;
      this.boardLayer.addChild(sp);
    } else {
      const fb = new PIXI.Graphics();
      fb.beginFill(0x2d1608, 0.35);
      fb.drawRoundedRect(-boardW / 2 + 6, -boardH / 2 + 10, boardW, boardH, 34);
      fb.endFill();
      fb.beginFill(0xfff7e6, 0.98);
      fb.lineStyle(8, 0xa86934, 1);
      fb.drawRoundedRect(-boardW / 2, -boardH / 2, boardW, boardH, 32);
      fb.endFill();
      this.boardLayer.addChild(fb);
    }

    // 5. 顶部 3 颗闪耀金星拱弧 + 手绘绯红鎏金缎带标题
    const headerTopY = Math.round(-boardH / 2 + 24);
    const starPositions = [
      { x: -102, y: headerTopY - 26, size: 54, rot: -0.22, delay: 0.08 },
      { x: 0, y: headerTopY - 40, size: 70, rot: 0, delay: 0.17 },
      { x: 102, y: headerTopY - 26, size: 54, rot: 0.22, delay: 0.26 },
    ];
    const starTex = getStorybookModalV2Tex('starLit');
    for (const st of starPositions) {
      const wrap = new PIXI.Container();
      wrap.position.set(st.x, st.y);
      wrap.rotation = st.rot;
      if (starTex) {
        const sp = new PIXI.Sprite(starTex);
        sp.anchor.set(0.5);
        sp.scale.set(st.size / Math.max(starTex.width, starTex.height));
        wrap.addChild(sp);
      } else {
        const g = new PIXI.Graphics();
        g.beginFill(0xffd23f, 1);
        g.lineStyle(3, 0x8b4408, 1);
        g.drawCircle(0, 0, st.size * 0.42);
        g.endFill();
        wrap.addChild(g);
      }
      this.headerLayer.addChild(wrap);
      this.starNodes.push(wrap);
      if (!skipResetAnim) {
        wrap.scale.set(0.01);
        this.popAnims.push({ node: wrap, delay: st.delay, targetScale: 1 });
      }
    }

    const titleLabel = isAllClear
      ? '40关全清达成！'
      : masterInfo
        ? `大师第 ${masterInfo.clearedStage} 战告捷！`
        : options.clearedLevelNumber && options.clearedLevelNumber > 0
          ? `第 ${options.clearedLevelNumber} 关通关！`
          : '闯关成功！';

    const ribbonW = Math.min(boardW - 64, 412);
    const ribbonH = 66;
    const ribbon = createStorybookRibbonBadge(titleLabel, ribbonW, ribbonH, isAllClear || masterInfo ? 28 : 30);
    ribbon.position.set(0, headerTopY + 26);
    this.headerLayer.addChild(ribbon);

    let cursorY = headerTopY + 72;

    // 可选连胜荣誉标签（清爽单行暖金胶囊，无多余大框）
    if (streak >= 2 && !isAllClear) {
      const streakWrap = new PIXI.Container();
      streakWrap.position.set(0, cursorY + 6);
      const stTxt = new PIXI.Text(`✦ ${streak} 连胜手感火热 ✦`, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 19,
        fill: 0xd1550b,
        fontWeight: '900',
        stroke: 0xfff8e4,
        strokeThickness: 4,
        lineJoin: 'round',
      });
      stTxt.anchor.set(0.5);
      stTxt.resolution = 2;
      streakWrap.addChild(stTxt);
      this.contentLayer.addChild(streakWrap);
      cursorY += streakBandH;
    }

    // 6. 丰厚赏金手绘卷轴条（大金币 + 动态滚动数字 + 清晰的赏金标签）
    if (coinReward) {
      const stripW = Math.min(boardW - 96, 444);
      const stripH = 58;
      const stripY = cursorY + Math.round(stripH / 2) + 4;
      const rewardWrap = new PIXI.Container();
      rewardWrap.position.set(0, stripY);

      const stripTex = getStorybookModalV2Tex('tokenStrip');
      if (stripTex) {
        const sp = new PIXI.Sprite(stripTex);
        sp.anchor.set(0.5);
        sp.width = stripW;
        sp.height = stripH;
        rewardWrap.addChild(sp);
      } else {
        const bg = new PIXI.Graphics();
        bg.beginFill(0xfff1cc, 0.96);
        bg.lineStyle(3, 0xd49642, 1);
        bg.drawRoundedRect(-stripW / 2, -stripH / 2, stripW, stripH, stripH / 2);
        bg.endFill();
        rewardWrap.addChild(bg);
      }

      const tagStr = this.tripleClaimed
        ? '3倍赏金'
        : masterInfo
          ? '大师赏金'
          : coinReward.isFirstClear
            ? '首通赏金'
            : coinReward.streakBonusCoins > 0
              ? '连胜赏金'
              : '通关赏金';

      const tagTxt = new PIXI.Text(tagStr, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 20,
        fill: 0x7a4218,
        fontWeight: '900',
      });
      tagTxt.anchor.set(0, 0.5);
      tagTxt.resolution = 2;

      const displayCoinTarget =
        this.tripleClaimed && options.tripleRewardOffer
          ? options.tripleRewardOffer.totalCoinsDisplay
          : coinReward.totalCoins;
      const coinIc = createCoinIcon(20);
      this.coinTargetAmount = displayCoinTarget;
      const valTxt = new PIXI.Text(`+${skipResetAnim ? displayCoinTarget : 0}`, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 32,
        fill: 0xd96008,
        fontWeight: '900',
        stroke: 0xfff8e2,
        strokeThickness: 4,
        lineJoin: 'round',
      });
      valTxt.anchor.set(0, 0.5);
      valTxt.resolution = 2;
      this.coinValueText = valTxt;

      const subParts: string[] = [];
      if (coinReward.streakBonusCoins > 0) subParts.push(`连胜+${coinReward.streakBonusCoins}`);
      if (masterInfo && masterInfo.affixBonusCoins > 0) subParts.push(`词条+${masterInfo.affixBonusCoins}`);
      const bonusStr = subParts.length > 0 ? `(${subParts.join(' · ')})` : '';
      const bonusTxt = bonusStr
        ? new PIXI.Text(bonusStr, {
            fontFamily: STORYBOOK_FONT_FAMILY,
            fontSize: 15,
            fill: 0x9c5a20,
            fontWeight: '800',
          })
        : null;
      if (bonusTxt) {
        bonusTxt.anchor.set(0, 0.5);
        bonusTxt.resolution = 2;
      }

      // 用目标终值宽度居中排布（含 3 倍后 3 位数），避免数字滚动或 3 倍放大后重叠
      const probeW = Math.max(70, valTxt.width, `+${displayCoinTarget}`.length * 21);
      const totalRowW = tagTxt.width + 18 + 38 + 6 + probeW + (bonusTxt ? 10 + bonusTxt.width : 0);
      let rx = -totalRowW / 2;
      tagTxt.position.set(rx, 0);
      rx += tagTxt.width + 18;
      coinIc.position.set(rx + 18, 0);
      rx += 42;
      valTxt.position.set(rx, -1);
      rx += probeW + 10;
      rewardWrap.addChild(tagTxt, coinIc, valTxt);
      if (bonusTxt) {
        bonusTxt.position.set(rx, 1);
        rewardWrap.addChild(bonusTxt);
      }

      this.contentLayer.addChild(rewardWrap);
      if (!skipResetAnim) {
        rewardWrap.scale.set(0.75);
        this.popAnims.push({ node: rewardWrap, delay: 0.12, targetScale: 1 });
      }
      cursorY += coinBandH;
    }

    // 7. 主体内容区：对称瓷盘新解锁展示 / 大师巡回下战预告 / 40关全清荣耀勋章
    const footerTopY = Math.round(boardH / 2 - footerBandH);
    const bodyCenterY = Math.round((cursorY + footerTopY) / 2);

    if (isAllClear) {
      this.buildAllClearBody(boardW, bodyCenterY, skipResetAnim);
    } else if (unlockCount > 0) {
      this.buildUnlockShowcaseBody(boardW, cursorY, footerTopY, newFruits, newSkins, skipResetAnim);
    } else if (masterInfo) {
      this.buildMasterPreviewBody(boardW, bodyCenterY, masterInfo);
    } else {
      const cheer = new PIXI.Text('手法超稳，继续向下一碗鲜果进发！', {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 22,
        fill: 0x7b4922,
        fontWeight: '900',
      });
      cheer.anchor.set(0.5);
      cheer.resolution = 2;
      cheer.position.set(0, bodyCenterY);
      this.contentLayer.addChild(cheer);
    }

    // 8. 底部手绘立体按钮区（主次清晰：左侧暖奶油「回到首页」，右侧超大翡翠绿「下一关 ▸」）
    this.buildFooterButtons(boardW, boardH, options, isAllClear, masterInfo);
  }

  private mountCheeringMascot(baseY: number, isCompact: boolean): void {
    const shopkeeperId = getEquippedShopkeeperId();
    const mascotDef = getShopkeeperMascotDef(shopkeeperId);
    const defaultDef = getShopkeeperMascotDef(DEFAULT_SHOPKEEPER_ID);
    const mascotTex = TextureCache.get(mascotDef.textureKey) ?? TextureCache.get(defaultDef.textureKey);
    if (!mascotTex || mascotTex === PIXI.Texture.EMPTY || mascotTex.height <= 4) {
      return;
    }

    const wrap = new PIXI.Container();
    const displayH = Math.round((isCompact ? 132 : 148) * mascotDef.displayHeightMul);
    const sc = displayH / mascotTex.height;
    const sp = new PIXI.Sprite(mascotTex);
    sp.anchor.set(0.5, 1);
    sp.scale.set(sc);
    wrap.addChild(sp);

    const w = Math.round(mascotTex.width * sc);
    const hatId = getEquippedBearHatId();
    const hatDef = getBearHatCosmeticDef(hatId);
    const hatKey = hatDef?.textureKey ?? (hatDef ? `home_bear_hat_${hatDef.targetKey}` : '');
    const hatTex = hatKey ? TextureCache.get(hatKey) : undefined;
    if (hatId && hatTex && hatTex !== PIXI.Texture.EMPTY && hatTex.width > 4) {
      const hatSp = new PIXI.Sprite(hatTex);
      hatSp.anchor.set(0.5, 0.72);
      const baseWidthRatio =
        hatId === 'bear_straw_hat'
          ? 0.74
          : hatId === 'bear_chef_hat'
            ? 0.56
            : hatId === 'bear_beret'
              ? 0.58
              : 0.52;
      const targetW = w * baseWidthRatio * mascotDef.hatWidthMul;
      hatSp.scale.set(targetW / hatTex.width);
      const yRatio = mascotDef.hatYRatioByHat[hatId] ?? -0.875;
      hatSp.position.set(
        Math.round(w * mascotDef.hatXRatio + (hatId === 'bear_beret' ? -w * 0.025 : 0)),
        Math.round(displayH * yRatio),
      );
      hatSp.rotation = mascotDef.hatRotOffset + (hatId === 'bear_beret' ? -0.09 : 0);
      wrap.addChild(hatSp);
    }

    wrap.position.set(0, baseY);
    this.mascotLayer.addChild(wrap);
  }

  private buildUnlockShowcaseBody(
    boardW: number,
    topY: number,
    bottomY: number,
    fruitIds: FruitId[],
    skinUnlocks: BowlSkinUnlock[],
    skipResetAnim: boolean,
  ): void {
    type UnlockItem =
      | { kind: 'fruit'; id: FruitId; name: string }
      | { kind: 'skin'; unlock: BowlSkinUnlock; name: string };

    const items: UnlockItem[] = [
      ...fruitIds.map((id) => ({ kind: 'fruit' as const, id, name: FRUIT_MAP[id]?.label ?? id })),
      ...skinUnlocks.map((unlock) => ({ kind: 'skin' as const, unlock, name: unlock.label })),
    ];

    // 精致小节标题（柔和分隔短线 + 手绘色字，不画突兀边框）
    const sectionTitleStr =
      skinUnlocks.length > 0 && fruitIds.length > 0
        ? '新解锁食材与装扮'
        : skinUnlocks.length > 0
          ? '新解锁果坊装扮'
          : '下关新解锁美味食材';
    const secY = topY + 20;
    const secTxt = new PIXI.Text(sectionTitleStr, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 20,
      fill: 0x8b4c1d,
      fontWeight: '900',
    });
    secTxt.anchor.set(0.5);
    secTxt.resolution = 2;
    secTxt.position.set(0, secY);

    const lineW = Math.max(46, Math.round((boardW - 140 - secTxt.width) / 2));
    const divider = new PIXI.Graphics();
    divider.beginFill(0xd8a86a, 0.72);
    divider.drawRoundedRect(-secTxt.width / 2 - 14 - lineW, secY - 1.5, lineW, 3, 2);
    divider.drawRoundedRect(secTxt.width / 2 + 14, secY - 1.5, lineW, 3, 2);
    divider.endFill();
    this.contentLayer.addChild(divider, secTxt);

    // 100% 对称居中分行策略：4个→2×2居中，绝不出现 3+1 孤立残行！
    const rows: UnlockItem[][] = [];
    if (items.length <= 3) {
      rows.push(items);
    } else if (items.length === 4) {
      rows.push(items.slice(0, 2), items.slice(2, 4));
    } else {
      const firstRowCount = Math.ceil(items.length / 2);
      rows.push(items.slice(0, firstRowCount), items.slice(firstRowCount));
    }

    const availTop = secY + 22;
    const availH = Math.max(120, bottomY - availTop - 8);
    const isSingleHero = items.length === 1;
    const rawMedalD = isSingleHero ? 124 : rows.length === 1 ? 108 : 98;
    const medalD =
      rows.length === 2
        ? Math.max(76, Math.min(rawMedalD, Math.floor((availH - 10) / 2) - 38))
        : Math.max(84, Math.min(rawMedalD, availH - 38));
    const colGap = isSingleHero ? 0 : rows[0]!.length === 2 ? 42 : 24;
    const rowH = medalD + 38;
    const totalGridH = rows.length * rowH + (rows.length - 1) * 10;
    const gridStartY = availTop + Math.max(4, Math.round((availH - totalGridH) / 2));
    const newBadgeTex = getStorybookModalV2Tex('badgeNew');

    let seqIndex = 0;
    rows.forEach((rowItems, rIdx) => {
      const rowStep = medalD + colGap;
      const rowStartX = -((rowItems.length - 1) * rowStep) / 2;
      const cy = gridStartY + rIdx * (rowH + 10) + Math.round(medalD / 2);

      rowItems.forEach((item, cIdx) => {
        const cx = Math.round(rowStartX + cIdx * rowStep);
        const card = new PIXI.Container();
        card.position.set(cx, cy);

        // 暖光晕 + 手绘瓷盘奖章底座（零廉价矩形框！）
        const aura = createSoftWarmAuraSprite(Math.round(medalD * 1.38), 0xffe07a, 0.45);
        card.addChild(aura);

        const saucer = new PIXI.Graphics();
        const r = medalD / 2;
        saucer.beginFill(0x8c5522, 0.16);
        saucer.drawCircle(0, 5, r);
        saucer.endFill();
        saucer.beginFill(0xfffdf6, 0.98);
        saucer.lineStyle(3.5, 0xdca55a, 0.95);
        saucer.drawCircle(0, 0, r);
        saucer.endFill();
        saucer.lineStyle(2, 0xf5dfb4, 0.85);
        saucer.drawCircle(0, 0, r - 6);
        card.addChild(saucer);

        const iconMax = Math.round(medalD * 0.72);
        if (item.kind === 'fruit') {
          const tex =
            TextureCache.get(item.id) ??
            TextureCache.get(`${item.id}_2`) ??
            TextureCache.get(`fruit_${item.id}_0`);
          if (tex && tex !== PIXI.Texture.EMPTY && tex.width > 2) {
            const sp = new PIXI.Sprite(tex);
            sp.anchor.set(0.5);
            sp.scale.set(iconMax / Math.max(tex.width, tex.height));
            card.addChild(sp);
          }
        } else {
          const previewKind = item.unlock.kind === 'soup' ? 'soup' : 'rim';
          const skinTex = TextureCache.get(item.unlock.textureKey);
          const preview = createBowlSkinPreviewNode(previewKind, skinTex, iconMax, item.unlock.key);
          card.addChild(preview);
        }

        // 右上角精致手绘 NEW 徽章（贴图底带 + 清晰白色 NEW 描边字）
        if (newBadgeTex) {
          const badgeWrap = new PIXI.Container();
          const nb = new PIXI.Sprite(newBadgeTex);
          nb.anchor.set(0.5);
          nb.scale.set(52 / Math.max(newBadgeTex.width, newBadgeTex.height));
          const newTxt = new PIXI.Text('NEW', {
            fontFamily: STORYBOOK_FONT_FAMILY,
            fontSize: 11,
            fill: 0xfffef4,
            fontWeight: '900',
            stroke: 0x992312,
            strokeThickness: 3,
          });
          newTxt.anchor.set(0.5);
          newTxt.resolution = 2;
          newTxt.position.set(0, -0.5);
          badgeWrap.addChild(nb, newTxt);
          badgeWrap.position.set(r * 0.68, -r * 0.74);
          card.addChild(badgeWrap);
        }

        const lbl = new PIXI.Text(item.name, {
          fontFamily: STORYBOOK_FONT_FAMILY,
          fontSize: isSingleHero ? 22 : 18,
          fill: 0x5c2b10,
          fontWeight: '900',
          stroke: 0xfffaf0,
          strokeThickness: 3,
        });
        lbl.anchor.set(0.5, 0);
        lbl.resolution = 2;
        lbl.position.set(0, r + 7);
        if (lbl.width > medalD + 26) {
          lbl.scale.set((medalD + 26) / lbl.width);
        }
        card.addChild(lbl);

        this.contentLayer.addChild(card);
        if (!skipResetAnim) {
          card.scale.set(0.01);
          this.popAnims.push({ node: card, delay: 0.22 + seqIndex * 0.08, targetScale: 1 });
        }
        seqIndex += 1;
      });
    });
  }

  private buildMasterPreviewBody(boardW: number, centerY: number, masterInfo: BowlMasterClearInfo): void {
    const cardW = boardW - 144;
    const cardH = 126;
    const wrap = new PIXI.Container();
    wrap.position.set(0, centerY - 6);

    const stripTex = getStorybookModalV2Tex('questStrip');
    if (stripTex) {
      const sp = new PIXI.Sprite(stripTex);
      sp.anchor.set(0.5);
      sp.width = cardW;
      sp.height = cardH;
      wrap.addChild(sp);
    } else {
      const div = new PIXI.Graphics();
      div.lineStyle(1.6, 0xd8a862, 0.55);
      div.moveTo(-cardW * 0.44, -cardH / 2 + 4);
      div.lineTo(cardW * 0.44, -cardH / 2 + 4);
      div.moveTo(-cardW * 0.44, cardH / 2 - 4);
      div.lineTo(cardW * 0.44, cardH / 2 - 4);
      wrap.addChild(div);
    }

    const head = new PIXI.Text(`已攻克词条「${masterInfo.clearedAffixName}」· 排行榜已同步更新！`, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 18,
      fill: 0x8b4212,
      fontWeight: '900',
    });
    head.anchor.set(0.5);
    head.resolution = 2;
    head.position.set(0, -34);
    if (head.width > cardW - 28) head.scale.set((cardW - 28) / head.width);

    const nextHead = new PIXI.Text(`下战预告：大师第 ${masterInfo.nextStage} 战 · ${masterInfo.nextAffixName}`, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 20,
      fill: 0xd1520c,
      fontWeight: '900',
    });
    nextHead.anchor.set(0.5);
    nextHead.resolution = 2;
    nextHead.position.set(0, 4);
    if (nextHead.width > cardW - 28) nextHead.scale.set((cardW - 28) / nextHead.width);

    const nextDesc = new PIXI.Text(masterInfo.nextAffixDesc, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 16,
      fill: 0x7c5332,
      fontWeight: '800',
    });
    nextDesc.anchor.set(0.5);
    nextDesc.resolution = 2;
    nextDesc.position.set(0, 38);
    if (nextDesc.width > cardW - 30) nextDesc.scale.set((cardW - 30) / nextDesc.width);

    wrap.addChild(head, nextHead, nextDesc);
    this.contentLayer.addChild(wrap);
  }

  private buildAllClearBody(boardW: number, centerY: number, skipResetAnim: boolean): void {
    const wrap = new PIXI.Container();
    wrap.position.set(0, centerY);

    const trophyTex = getStorybookModalV2Tex('trophy');
    if (trophyTex) {
      const aura = createSoftWarmAuraSprite(186, 0xffdf72, 0.65);
      aura.position.set(0, -36);
      const sp = new PIXI.Sprite(trophyTex);
      sp.anchor.set(0.5);
      sp.scale.set(112 / Math.max(trophyTex.width, trophyTex.height));
      sp.position.set(0, -36);
      wrap.addChild(aura, sp);
    }

    const desc = new PIXI.Text('全部 40 关满分征服！\n「大师巡回赛」现已解锁，挑战无限词条冲击榜首！', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 20,
      fill: 0x6b3a18,
      fontWeight: '900',
      align: 'center',
      lineHeight: 32,
      wordWrap: true,
      wordWrapWidth: boardW - 108,
    });
    desc.anchor.set(0.5);
    desc.resolution = 2;
    desc.position.set(0, 56);
    wrap.addChild(desc);

    this.contentLayer.addChild(wrap);
    if (!skipResetAnim) {
      wrap.scale.set(0.5);
      this.popAnims.push({ node: wrap, delay: 0.2, targetScale: 1 });
    }
  }

  private buildFooterButtons(
    boardW: number,
    boardH: number,
    options: BowlLevelClearOverlayOptions,
    isAllClear: boolean,
    masterInfo: BowlMasterClearInfo | null,
  ): void {
    const bottomBtnY = Math.round(boardH / 2 - 84);

    if (isAllClear) {
      const shareBtn = createStorybookCtaPill('炫耀全通战绩', 276, 60, 'orange', () => {
        AudioManager.playButtonSound();
        this.onShare();
      }, { fontSize: 24 });
      shareBtn.position.set(0, bottomBtnY - 70);
      this.footerLayer.addChild(shareBtn);

      const homeBtn = this.createSecondaryHomePill(184, 60);
      homeBtn.position.set(-118, bottomBtnY + 4);
      const masterBtn = createStorybookCtaPill('开启大师赛 ▸', 238, 64, 'green', () => {
        AudioManager.playButtonSound();
        this.onNextLevel();
      }, { fontSize: 24 });
      masterBtn.position.set(98, bottomBtnY + 4);
      this.footerLayer.addChild(homeBtn, masterBtn);
      return;
    }

    const innerSpan = Math.min(boardW - 120, 476);
    const homeW = Math.round(innerSpan * 0.40);
    const nextW = Math.round(innerSpan * 0.56);
    const gap = innerSpan - homeW - nextW;

    const offer = options.tripleRewardOffer ?? null;
    if (offer) {
      const secRowY = Math.round(boardH / 2 - 88);
      if (!this.tripleClaimed) {
        const tripleW = Math.min(boardW - 128, 444);
        const tripleH = 64;
        const tripleY = secRowY - (options.adMilestoneHint ? 84 : 70);
        const tripleLabel =
          offer.bonusStarTokens > 0
            ? `3倍领取 +${offer.totalCoinsDisplay}币 +${offer.bonusStarTokens}果徽`
            : `3倍领取 +${offer.totalCoinsDisplay}金币`;
        const tripleBtn = createStorybookCtaPill(
          tripleLabel,
          tripleW,
          tripleH,
          'orange',
          () => {
            if (this.tripleBusy || this.tripleClaimed) return;
            this.tripleBusy = true;
            AudioManager.playButtonSound();
            void offer
              .onWatchTriple()
              .then((ok) => {
                this.tripleBusy = false;
                if (ok && this.visible && this.activeOptions === options && !this.destroyed) {
                  this.tripleClaimed = true;
                  this.rebuildVisuals(options, true);
                  this.spawnCelebrationConfetti();
                }
              })
              .catch(() => {
                this.tripleBusy = false;
              });
          },
          { fontSize: 21, leftIcon: createStorybookVideoIcon(0.82) },
        );
        tripleBtn.position.set(0, tripleY);
        this.tripleHeroWrap = tripleBtn;
        this.footerLayer.addChild(tripleBtn);

        if (options.adMilestoneHint) {
          const mHint = new PIXI.Text(`✦ ${options.adMilestoneHint}`, {
            fontFamily: STORYBOOK_FONT_FAMILY,
            fontSize: 14.5,
            fill: 0x9c5a20,
            fontWeight: '900',
          });
          mHint.anchor.set(0.5);
          mHint.resolution = 2;
          if (mHint.width > tripleW) mHint.scale.set(tripleW / mHint.width);
          mHint.position.set(0, tripleY + 43);
          this.footerLayer.addChild(mHint);
        }
      } else {
        const claimedTxt = new PIXI.Text(
          `✦ 已领取 3 倍赏金（+${offer.totalCoinsDisplay}币${offer.bonusStarTokens > 0 ? ` · +${offer.bonusStarTokens}果徽` : ''}） ✦`,
          {
            fontFamily: STORYBOOK_FONT_FAMILY,
            fontSize: 17,
            fill: 0x3b8c2a,
            fontWeight: '900',
          },
        );
        claimedTxt.anchor.set(0.5);
        claimedTxt.resolution = 2;
        if (claimedTxt.width > innerSpan) claimedTxt.scale.set(innerSpan / claimedTxt.width);
        claimedTxt.position.set(0, secRowY - 54);
        this.footerLayer.addChild(claimedTxt);
      }

      const secSpan = Math.min(boardW - 128, 444);
      const secHomeW = Math.round(secSpan * 0.40);
      const secNextW = Math.round(secSpan * 0.56);
      const secGap = secSpan - secHomeW - secNextW;
      const homeBtn = this.createSecondaryHomePill(secHomeW, 54);
      homeBtn.position.set(Math.round(-secSpan / 2 + secHomeW / 2), secRowY);
      const nextText = masterInfo
        ? `大师第${masterInfo.nextStage}战 ▸`
        : options.isLastLevel
          ? '再来一次 ▸'
          : '下一关 ▸';
      const nextBtn = createStorybookCtaPill(
        nextText,
        secNextW,
        56,
        'green',
        () => {
          AudioManager.playButtonSound();
          this.onNextLevel();
        },
        { fontSize: masterInfo ? 20 : 24 },
      );
      nextBtn.position.set(Math.round(-secSpan / 2 + secHomeW + secGap + secNextW / 2), secRowY);
      this.footerLayer.addChild(homeBtn, nextBtn);
      return;
    }

    const homeBtn = this.createSecondaryHomePill(homeW, 64);
    homeBtn.position.set(Math.round(-innerSpan / 2 + homeW / 2), bottomBtnY);

    const nextText = masterInfo
      ? `大师第${masterInfo.nextStage}战 ▸`
      : options.isLastLevel
        ? '再来一次 ▸'
        : '下一关 ▸';
    const nextBtn = createStorybookCtaPill(nextText, nextW, 68, 'green', () => {
      AudioManager.playButtonSound();
      this.onNextLevel();
    }, { fontSize: masterInfo ? 23 : 27 });
    nextBtn.position.set(Math.round(-innerSpan / 2 + homeW + gap + nextW / 2), bottomBtnY);

    this.footerLayer.addChild(homeBtn, nextBtn);
  }

  private createSecondaryHomePill(w: number, h: number): PIXI.Container {
    const btn = new PIXI.Container();
    const tex = getStorybookModalV2Tex('tabInactive');
    if (tex) {
      const sp = new PIXI.Sprite(tex);
      sp.anchor.set(0.5);
      sp.width = w;
      sp.height = h;
      btn.addChild(sp);
    } else {
      const g = new PIXI.Graphics();
      g.beginFill(0xf4e3c2, 1);
      g.lineStyle(3.5, 0x9c6532, 1);
      g.drawRoundedRect(-w / 2, -h / 2, w, h, h / 2);
      g.endFill();
      btn.addChild(g);
    }

    const lbl = new PIXI.Text('回到首页', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 23,
      fill: 0x6b3a18,
      fontWeight: '900',
    });
    lbl.anchor.set(0.5);
    lbl.resolution = 2;
    lbl.position.set(0, -1);
    btn.addChild(lbl);

    btn.eventMode = 'static';
    btn.cursor = 'pointer';
    btn.hitArea = new PIXI.Rectangle(-w / 2, -h / 2, w, h);
    attachStorybookPressScale(btn, 1);
    btn.on('pointertap', () => {
      AudioManager.playButtonSound();
      this.onHome();
    });
    return btn;
  }

  private spawnCelebrationConfetti(): void {
    this.clearConfetti();
    const cx = this.screenW / 2;
    const cy = this.screenH * 0.34;
    for (let i = 0; i < 34; i += 1) {
      const g = new PIXI.Graphics();
      const col = CONFETTI_PALETTE[i % CONFETTI_PALETTE.length]!;
      g.beginFill(col, 0.96);
      if (i % 3 === 0) {
        g.drawCircle(0, 0, 5 + (i % 3));
      } else {
        g.drawRoundedRect(-6, -3.5, 12 + (i % 5), 7, 2);
      }
      g.endFill();
      const angle = -Math.PI * 0.92 + (Math.random() * Math.PI * 0.84);
      const speed = 260 + Math.random() * 340;
      g.position.set(cx + (Math.random() - 0.5) * 90, cy + (Math.random() - 0.5) * 30);
      g.rotation = Math.random() * Math.PI * 2;
      this.confettiLayer.addChild(g);
      this.confettiPieces.push({
        gfx: g,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 90,
        rotSpeed: (Math.random() - 0.5) * 9,
        swayPhase: Math.random() * Math.PI * 2,
        life: 0,
        maxLife: 1.8 + Math.random() * 1.1,
      });
    }
  }

  private clearConfetti(): void {
    for (const p of this.confettiPieces) {
      if (!p.gfx.destroyed) {
        p.gfx.parent?.removeChild(p.gfx);
        p.gfx.destroy();
      }
    }
    this.confettiPieces.length = 0;
  }

  private readonly onTick = (): void => {
    if (!this.visible) return;
    const dt = Math.min(0.05, Game.ticker.deltaMS / 1000);
    this.stepAnimation(dt);
  };

  private stepAnimation(dt: number): void {
    this.elapsed += dt;

    // 1. 面板 Q 弹果冻入场
    const panelProgress = Math.min(1, this.elapsed / 0.30);
    if (panelProgress < 1) {
      const eased = backOutEase(panelProgress);
      this.stageRoot.scale.set(0.76 + 0.24 * eased);
      this.stageRoot.alpha = Math.min(1, panelProgress * 2.2);
    } else {
      this.stageRoot.scale.set(1);
      this.stageRoot.alpha = 1;
    }

    // 2. 金光圣芒柔和旋转 + 探头店长欢呼微弹
    this.raysRoot.rotation += dt * 0.24;
    if (this.mascotLayer.children.length > 0) {
      const mascot = this.mascotLayer.children[0]!;
      const cheerBounce = Math.abs(Math.sin(this.elapsed * 3.6)) * 6;
      mascot.y = this.mascotBaseY - cheerBounce;
      mascot.rotation = Math.sin(this.elapsed * 3.6) * 0.045;
    }

    // 3. 3颗金星 + 新解锁瓷盘奖章依次弹跳亮相
    for (const anim of this.popAnims) {
      const localT = (this.elapsed - anim.delay) / 0.28;
      if (localT <= 0) {
        anim.node.scale.set(0.01);
      } else if (localT < 1) {
        anim.node.scale.set(Math.max(0.01, backOutEase(localT) * anim.targetScale));
      } else {
        anim.node.scale.set(anim.targetScale);
      }
    }

    // 4. 赏金金币数字顺滑滚动跳字
    if (this.coinValueText && this.coinTargetAmount > 0) {
      const rollP = Math.min(1, Math.max(0, (this.elapsed - 0.14) / 0.42));
      const shown = Math.max(1, Math.round(this.coinTargetAmount * (1 - Math.pow(1 - rollP, 3))));
      const nextStr = `+${rollP >= 1 ? this.coinTargetAmount : shown}`;
      if (this.coinValueText.text !== nextStr) {
        this.coinValueText.text = nextStr;
      }
    }

    // 4.5 3倍赏金主焦呼吸微脉动（温和不刺眼）
    if (this.tripleHeroWrap && !this.tripleHeroWrap.destroyed && panelProgress >= 1) {
      const pulse = 1 + Math.sin(this.elapsed * 3.8) * 0.024;
      this.tripleHeroWrap.scale.set(pulse);
    }

    // 5. 漫天庆祝彩带物理飘落
    for (let i = this.confettiPieces.length - 1; i >= 0; i -= 1) {
      const p = this.confettiPieces[i]!;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.gfx.parent?.removeChild(p.gfx);
        p.gfx.destroy();
        this.confettiPieces.splice(i, 1);
        continue;
      }
      p.vy += 520 * dt;
      p.vx *= 0.985;
      p.gfx.x += (p.vx + Math.sin(p.life * 6 + p.swayPhase) * 32) * dt;
      p.gfx.y += p.vy * dt;
      p.gfx.rotation += p.rotSpeed * dt;
      const fadeStart = p.maxLife * 0.65;
      if (p.life > fadeStart) {
        p.gfx.alpha = Math.max(0, 1 - (p.life - fadeStart) / (p.maxLife - fadeStart));
      }
    }
  }

  private attachTicker(): void {
    if (this.tickerAttached) return;
    this.tickerAttached = true;
    Game.ticker.add(this.onTick);
  }

  private detachTicker(): void {
    if (!this.tickerAttached) return;
    this.tickerAttached = false;
    Game.ticker.remove(this.onTick);
  }

  private clearChildren(container: PIXI.Container): void {
    const list = container.removeChildren();
    for (const child of list) {
      if (!child.destroyed) {
        child.destroy({ children: true });
      }
    }
  }

  override destroy(options?: boolean | PIXI.IDestroyOptions): void {
    this.detachTicker();
    this.clearConfetti();
    super.destroy(options);
  }
}
