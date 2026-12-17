import * as PIXI from 'pixi.js';
import {
  CADPA_AGE_LABELS,
  HEALTH_GAME_NOTICE,
  hideWxLoadingPage,
  resolveAppVersion,
} from '@gp/publish-sdk';
import {
  APP_BUILD_VERSION,
  COPYRIGHT_OWNER,
  GAME_DISPLAY_NAME,
} from '@/config/CloudConfig';
import { Game } from '@/core/Game';
import { TextureCache } from '@/utils/TextureCache';

const LOADING_COVER_KEY = 'loading_v2_cover';
const LOADING_COVER_PATH = 'assets/images/loading/loading_cover.jpg';
const LOADING_BAR_FILL_KEY = 'loading_v2_bar_fill';
const LOADING_BAR_FILL_PATH = 'assets/images/loading/bar_fill.png';
const LOADING_BAR_HEAD_KEY = 'loading_v2_bar_head';
const LOADING_BAR_HEAD_PATH = 'assets/images/loading/bar_head_glow.png';

/** 严格对齐 compose_loading_cover.py（theme="custom" 暖木手绘果坊主题）画幅（720×1280 × 1.5 = 1080×1920） */
const ART_W = 1080;
const ART_H = 1920;
const BAR_W = 588;
const BAR_H = 39;
const BAR_BOTTOM = 342;
const TEXT_BOTTOM = 400;
const TEXT_H = 39;
const VERSION_CENTER_BOTTOM = 40;
const HEAD_SCALE = 2.08;
const COMPLETE_TEXT = '开始捞水果';

const BACKDROP_COLOR = 0x52341e;
const BAR_FALLBACK_COLOR = 0xff9a4e;
const STATUS_TEXT_COLOR = 0xfffaeb;
const STATUS_STROKE_COLOR = 0x4c2610;
const VERSION_TEXT_COLOR = 0xf6ecda;
const WARM_SHADOW_COLOR = 0x341a0c;

export interface LoadingOverlayOptions {
  boot?: boolean;
  completeText?: string;
}

/**
 * 果坊手绘定制启动 Loading 界面（v3.0 PixiJS 实现）：
 * - 复用 loading-cover.json（theme="custom"）与 compose_loading_cover.py 合成底图：
 *   卡皮巴拉海滨果坊水彩主视觉 + 官方绿 8+ CADPA + 暖焦糖柔雾底衬 + 蜂蜜木框进度槽 +
 *   站酷快乐体《健康游戏忠告》标题与霞鹜文楷 48 字正文；
 * - 采用 1080×1920 noBorder 全物理视口等比铺满（消除 9:16 / iPad 留边，与 19.5:9 / 21:9 零裁切对齐）；
 * - 使用 PIXI.Graphics 圆角胶囊遮罩展开果汁渐变 bar_fill.png + 轻盈晃动呼吸的小草莓 bar_head_glow.png；
 * - 底部正中安全区 y=1880 实时叠印统一包动态版本号 resolveAppVersion().display；
 * - 首帧落屏后调用统一包 hideWxLoadingPage()，预留 setProgressForInspect / hideImmediate 审计与软著定帧契约。
 */
export class LoadingOverlay {
  readonly container = new PIXI.Container();
  readonly copyrightOwner = COPYRIGHT_OWNER;
  readonly ageRatingLabel = CADPA_AGE_LABELS.AGE_8;
  readonly healthGameNotice = HEALTH_GAME_NOTICE;

  private readonly isBoot: boolean;
  private readonly completeText: string;
  private readonly originX: number;
  private readonly originY: number;
  private readonly fullW: number;
  private readonly fullH: number;

  private readonly artStage = new PIXI.Container();
  private readonly coverLayer = new PIXI.Container();
  private readonly fallbackComplianceLayer = new PIXI.Container();
  private readonly barRoot = new PIXI.Container();
  private readonly barFillMask = new PIXI.Graphics();
  private readonly barFillFallback = new PIXI.Graphics();
  private barFillSprite: PIXI.Sprite | null = null;
  private readonly barHeadRoot = new PIXI.Container();
  private barHeadSprite: PIXI.Sprite | null = null;
  private readonly statusText: PIXI.Text;
  private readonly versionText: PIXI.Text;

  private progress = 0;
  private phaseLabel = '正在备齐鲜果...';
  private wxCoverHidden = false;
  private destroyed = false;
  private pulsePhase = 0;
  private pulseFrozen = false;
  private pulseTicker: ((delta: number) => void) | null = null;

  constructor(width: number, height: number, _safeTop: number, options: LoadingOverlayOptions = {}) {
    this.isBoot = options.boot !== false;
    this.completeText = options.completeText || COMPLETE_TEXT;

    // 铺满完整物理屏幕（抵消 9:16 / iPad 下 Game.stage 的 letterbox 偏移，确保 Loading 零留边）
    const safeScale = Game.scale > 0 ? Game.scale : 1;
    const rawW = Game.screenWidth > 0 && Game.dpr > 0 ? (Game.screenWidth * Game.dpr) / safeScale : width;
    const rawH = Game.screenHeight > 0 && Game.dpr > 0 ? (Game.screenHeight * Game.dpr) / safeScale : height;
    this.fullW = Math.max(width, rawW);
    this.fullH = Math.max(height, rawH);
    this.originX = -(Game.stageOffsetX || 0) / safeScale;
    this.originY = -(Game.stageOffsetY || 0) / safeScale;

    this.container.sortableChildren = true;
    this.container.zIndex = 99990;
    this.container.eventMode = 'static';
    this.container.hitArea = new PIXI.Rectangle(this.originX, this.originY, this.fullW, this.fullH);

    // 1. 全屏暖可可木色底板（与底部柔雾渐变无缝衔接，零黑边）
    const backdrop = new PIXI.Graphics();
    backdrop.beginFill(BACKDROP_COLOR, 1);
    backdrop.drawRect(this.originX, this.originY, this.fullW, this.fullH);
    backdrop.endFill();
    this.container.addChild(backdrop);

    // 2. 1080×1920 统一舞台（noBorder 等比铺满，与 compose_loading_cover.py 像素级对齐）
    const k = Math.max(this.fullW / ART_W, this.fullH / ART_H);
    this.artStage.pivot.set(ART_W / 2, ART_H / 2);
    this.artStage.position.set(this.originX + this.fullW / 2, this.originY + this.fullH / 2);
    this.artStage.scale.set(k);
    this.container.addChild(this.artStage);

    this.artStage.addChild(this.coverLayer);
    this.artStage.addChild(this.fallbackComplianceLayer);
    this.buildFallbackCompliance();

    // 3. 精准对齐蜂蜜木槽窗的果昔渐变进度条
    this.buildProgressBar();

    // 4. 槽上方一行暖描边绘本风状态文案
    this.statusText = new PIXI.Text('', {
      fontFamily: 'Yuanti SC, Hiragino Maru Gothic ProN, PingFang SC, Microsoft YaHei, sans-serif',
      fontSize: 28,
      fill: STATUS_TEXT_COLOR,
      fontWeight: '800',
      stroke: STATUS_STROKE_COLOR,
      strokeThickness: 6,
      lineJoin: 'round',
      dropShadow: true,
      dropShadowColor: WARM_SHADOW_COLOR,
      dropShadowAlpha: 0.6,
      dropShadowBlur: 4,
      dropShadowDistance: 2,
    });
    this.statusText.anchor.set(0.5);
    this.statusText.resolution = 2;
    this.statusText.position.set(ART_W / 2, ART_H - TEXT_BOTTOM - TEXT_H / 2);
    this.artStage.addChild(this.statusText);

    // 5. 底部正中安全区实时动态版本号（与微信封面 y=1880 逐像素对齐）
    const verSnap = resolveAppVersion(APP_BUILD_VERSION);
    this.versionText = new PIXI.Text(verSnap.display, {
      fontFamily: 'PingFang SC, Hiragino Sans GB, Helvetica, sans-serif',
      fontSize: 20,
      fill: VERSION_TEXT_COLOR,
      fontWeight: '600',
      dropShadow: true,
      dropShadowColor: WARM_SHADOW_COLOR,
      dropShadowAlpha: 0.6,
      dropShadowBlur: 3,
      dropShadowDistance: 1.5,
    });
    this.versionText.anchor.set(0.5);
    this.versionText.alpha = 0.84;
    this.versionText.resolution = 2;
    this.versionText.position.set(ART_W / 2, ART_H - VERSION_CENTER_BOTTOM);
    this.versionText.visible = this.isBoot;
    this.artStage.addChild(this.versionText);

    // 若贴图已在缓存中（例如局间切换），首帧即直接贴上零闪屏
    this.applyTexturesIfReady();
    this.renderProgress();
    this.startHeadPulse();
  }

  async loadAssets(): Promise<void> {
    await Promise.all([
      TextureCache.load(LOADING_COVER_KEY, LOADING_COVER_PATH),
      TextureCache.load(LOADING_BAR_FILL_KEY, LOADING_BAR_FILL_PATH),
      TextureCache.load(LOADING_BAR_HEAD_KEY, LOADING_BAR_HEAD_PATH),
    ]);
    if (this.destroyed) {
      return;
    }
    this.applyTexturesIfReady();
    if (this.isBoot && !this.wxCoverHidden) {
      this.wxCoverHidden = true;
      hideWxLoadingPage();
    }
  }

  setProgress(value: number, phaseLabel?: string): void {
    this.progress = Math.max(0, Math.min(1, value));
    if (typeof phaseLabel === 'string' && phaseLabel.trim()) {
      this.phaseLabel = phaseLabel.trim();
    }
    this.renderProgress();
  }

  /** v2.0 自动化审美审计与软著截屏定帧检视接口 */
  setProgressForInspect(progress: number, phaseLabel = '正在备齐鲜果...'): void {
    this.pulseFrozen = true;
    this.container.visible = true;
    this.container.alpha = 1;
    this.container.eventMode = 'static';
    this.barHeadRoot.y = BAR_H / 2;
    this.barHeadRoot.rotation = 0;
    this.barHeadRoot.scale.set(1);
    this.setProgress(progress, phaseLabel);
  }

  /** 0.28s 顺滑淡出；开始瞬间立刻释放点击穿透，绝不吞掉玩家首击 */
  fadeOut(durationMs = 280): Promise<void> {
    if (this.destroyed) {
      return Promise.resolve();
    }
    this.container.eventMode = 'none';
    if (!this.wxCoverHidden) {
      this.wxCoverHidden = true;
      hideWxLoadingPage();
    }
    const dur = Math.max(60, durationMs);
    const start = Date.now();
    return new Promise((resolve) => {
      const step = (): void => {
        if (this.destroyed) {
          Game.ticker.remove(step);
          resolve();
          return;
        }
        const t = Math.min(1, (Date.now() - start) / dur);
        this.container.alpha = 1 - t;
        if (t >= 1) {
          Game.ticker.remove(step);
          this.hideImmediate();
          resolve();
        }
      };
      Game.ticker.add(step);
    });
  }

  hideImmediate(): void {
    if (!this.wxCoverHidden) {
      this.wxCoverHidden = true;
      hideWxLoadingPage();
    }
    if (this.container.parent) {
      this.container.parent.removeChild(this.container);
    }
    this.destroy();
  }

  destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;
    if (this.pulseTicker) {
      Game.ticker.remove(this.pulseTicker);
      this.pulseTicker = null;
    }
    this.container.removeChildren();
    this.container.destroy({ children: true });
  }

  private buildFallbackCompliance(): void {
    // 防御性合规文字兜底：仅当 loading_cover.jpg 尚未就绪时显示，贴图就绪后自动隐藏
    const block = new PIXI.Text(
      `${GAME_DISPLAY_NAME}  ·  适龄提示 ${this.ageRatingLabel}\n《健康游戏忠告》\n${this.healthGameNotice}\n著作权人：${this.copyrightOwner}`,
      {
        fontFamily: 'PingFang SC, Microsoft YaHei, sans-serif',
        fontSize: 22,
        fill: 0xede6d5,
        align: 'center',
        lineHeight: 34,
      },
    );
    block.anchor.set(0.5, 1);
    block.resolution = 2;
    block.position.set(ART_W / 2, ART_H - 96);
    this.fallbackComplianceLayer.addChild(block);
  }

  private buildProgressBar(): void {
    const bx = (ART_W - BAR_W) / 2;
    const by = ART_H - BAR_BOTTOM - BAR_H;
    this.barRoot.position.set(bx, by);
    this.artStage.addChild(this.barRoot);

    this.barFillFallback.beginFill(BAR_FALLBACK_COLOR, 1);
    this.barFillFallback.drawRoundedRect(0, 0, BAR_W, BAR_H, BAR_H / 2);
    this.barFillFallback.endFill();
    this.barFillFallback.mask = this.barFillMask;
    this.barRoot.addChild(this.barFillFallback);
    this.barRoot.addChild(this.barFillMask);

    // 流光前端星芒（不挂 mask，确保外发光柔边完整呈现）
    const headFallback = new PIXI.Graphics();
    headFallback.beginFill(0xffe7a8, 0.85);
    headFallback.drawCircle(0, 0, 12);
    headFallback.endFill();
    this.barHeadRoot.addChild(headFallback);
    this.barHeadRoot.position.set(BAR_H, BAR_H / 2);
    this.barRoot.addChild(this.barHeadRoot);
  }

  private applyTexturesIfReady(): void {
    const coverTex = TextureCache.get(LOADING_COVER_KEY);
    if (coverTex && coverTex !== PIXI.Texture.EMPTY && coverTex.width > 128) {
      this.coverLayer.removeChildren();
      const sp = new PIXI.Sprite(coverTex);
      sp.width = ART_W;
      sp.height = ART_H;
      this.coverLayer.addChild(sp);
      this.fallbackComplianceLayer.visible = false;
    }

    const fillTex = TextureCache.get(LOADING_BAR_FILL_KEY);
    if (fillTex && fillTex !== PIXI.Texture.EMPTY && fillTex.width > 16 && !this.barFillSprite) {
      const sp = new PIXI.Sprite(fillTex);
      sp.width = BAR_W;
      sp.height = BAR_H;
      sp.mask = this.barFillMask;
      this.barFillSprite = sp;
      this.barFillFallback.visible = false;
      this.barRoot.addChildAt(sp, 1);
    }

    const headTex = TextureCache.get(LOADING_BAR_HEAD_KEY);
    if (headTex && headTex !== PIXI.Texture.EMPTY && headTex.width > 16 && !this.barHeadSprite) {
      this.barHeadRoot.removeChildren();
      const sp = new PIXI.Sprite(headTex);
      sp.anchor.set(0.5);
      const hs = Math.round(BAR_H * HEAD_SCALE);
      sp.width = hs;
      sp.height = hs;
      this.barHeadSprite = sp;
      this.barHeadRoot.addChild(sp);
    }
  }

  private renderProgress(): void {
    const p = Math.max(0, Math.min(1, this.progress));
    const fillW = p <= 0.004 ? 0 : Math.max(BAR_H, Math.round(BAR_W * p));

    this.barFillMask.clear();
    if (fillW > 0) {
      this.barFillMask.beginFill(0xffffff, 1);
      this.barFillMask.drawRoundedRect(0, 0, fillW, BAR_H, BAR_H / 2);
      this.barFillMask.endFill();
    }

    const headX = Math.max(BAR_H / 2, Math.min(BAR_W - BAR_H / 2, fillW));
    this.barHeadRoot.x = headX;
    if (this.pulseFrozen) {
      this.barHeadRoot.y = BAR_H / 2;
    }
    this.barHeadRoot.visible = p > 0.01;

    const pct = Math.round(p * 100);
    if (this.isBoot && pct >= 100) {
      this.statusText.text = this.completeText;
    } else {
      this.statusText.text = `${this.phaseLabel}  ${pct}%`;
    }

    if (this.isBoot) {
      const ver = resolveAppVersion(APP_BUILD_VERSION).display;
      if (this.versionText.text !== ver) {
        this.versionText.text = ver;
      }
    }
  }

  private startHeadPulse(): void {
    this.pulseTicker = (delta: number): void => {
      if (this.destroyed || !this.barHeadRoot.visible || this.pulseFrozen) {
        return;
      }
      this.pulsePhase += delta / 60;
      const bob = Math.sin(this.pulsePhase * 4.6) * 3.5;
      const sway = Math.sin(this.pulsePhase * 3.1) * 0.085;
      const breath = 1 + 0.045 * Math.sin(this.pulsePhase * 4.6);
      this.barHeadRoot.y = BAR_H / 2 + bob;
      this.barHeadRoot.rotation = sway;
      this.barHeadRoot.scale.set(breath);
    };
    Game.ticker.add(this.pulseTicker);
  }
}
